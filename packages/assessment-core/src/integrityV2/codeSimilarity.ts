// AST-lite structural code tokenizer, winnowing k-gram fingerprinting,
// boilerplate stripping, and shared matching-fragment extraction.
//
// All similarity outputs are strictly triage evidence for human review —
// NEVER automatic cheating verdicts.

import { fnv1a32, sha256Hex } from './hash';
import type {
  CodeComparisonOptions,
  CodeSimilarityResult,
  RichCodeFingerprint,
  SharedFragment,
  SimilarSubmissionPair,
  SubmissionItem,
  TokenWithLine,
  WinnowFingerprint,
} from './types';

const STRUCTURAL_KEYWORDS = new Set(
  (
    'if else elif for while do switch case default break continue return function def class interface ' +
    'type enum new this super self public private protected static final abstract override virtual const ' +
    'let var void int long short double float char bool boolean byte string Object String Integer Long ' +
    'Double Float Boolean import from export package include using namespace struct typedef try catch ' +
    'finally except throw throws raise in of as with is None null undefined true false True False ' +
    'lambda yield async await pass print println printf puts console log cout cin endl vector map set ' +
    'list dict tuple array range len push pop append size length Math Array Map Set Object std main ' +
    'System out err Scanner BufferedReader StringBuilder func go defer chan select range ' +
    'SELECT FROM WHERE JOIN LEFT RIGHT INNER OUTER ON GROUP BY ORDER HAVING LIMIT OFFSET INSERT INTO ' +
    'UPDATE DELETE CREATE TABLE ALTER DROP AS AND OR NOT NULL DISTINCT COUNT SUM AVG MIN MAX'
  ).split(' '),
);

const BOILERPLATE_LINE_RE =
  /^\s*(?:#\s*include\b|import\s+|from\s+[\w.]+\s+import\b|using\s+namespace\b|package\s+[\w.]+;?|export\s+\{\s*\};?)/;

/** Replace matched span with equivalent newlines so 1-based line numbers never drift. */
function preserveNewlines(matched: string, replacement = ' '): string {
  const newlines = matched.match(/\n/g);
  return newlines ? replacement + '\n'.repeat(newlines.length) : replacement;
}

/**
 * Single-pass linear scanner that strips comments and replaces string/triple-quoted
 * literals with `"S"` while preserving exact 1-based line numbers (zero ReDoS risk).
 */
function scrubCommentsAndStringsLinear(raw: string): string {
  const src = raw.replace(/\r\n?/g, '\n');
  let out = '';
  let i = 0;
  const n = src.length;
  let atLineStart = true;

  while (i < n) {
    const ch = src[i];
    const next = src[i + 1];

    // Block comment /* ... */
    if (ch === '/' && next === '*') {
      const start = i;
      i += 2;
      while (i < n && !(src[i] === '*' && src[i + 1] === '/')) i++;
      i += i < n ? 2 : 0;
      out += preserveNewlines(src.slice(start, i), ' ');
      atLineStart = false;
      continue;
    }

    // Python triple-quoted strings """...""" / '''...'''
    if ((ch === '"' || ch === "'") && src[i + 1] === ch && src[i + 2] === ch) {
      const quote = src.slice(i, i + 3);
      const start = i;
      i += 3;
      while (i < n && !src.startsWith(quote, i)) {
        if (src[i] === '\\' && i + 1 < n) {
          i += 2;
          continue;
        }
        i++;
      }
      i += i < n ? 3 : 0;
      out += preserveNewlines(src.slice(start, i), ' "S" ');
      atLineStart = false;
      continue;
    }

    // Single-line comment // ...
    if (ch === '/' && next === '/') {
      while (i < n && src[i] !== '\n') i++;
      out += ' ';
      atLineStart = false;
      continue;
    }

    // Hash comment at line start (preserving `#include`)
    if (atLineStart && ch === '#') {
      let k = i + 1;
      while (k < n && (src[k] === ' ' || src[k] === '\t')) k++;
      if (!/^include\b/.test(src.slice(k, k + 8))) {
        while (i < n && src[i] !== '\n') i++;
        out += ' ';
        atLineStart = false;
        continue;
      }
    }

    // Single-line quoted strings or backtick template literals
    if (ch === '"' || ch === "'" || ch === '`') {
      const quote = ch;
      const start = i;
      i++;
      while (i < n) {
        if (src[i] === '\\' && i + 1 < n) {
          i += 2;
          continue;
        }
        if (quote !== '`' && src[i] === '\n') {
          break;
        }
        if (src[i] === quote) {
          i++;
          break;
        }
        i++;
      }
      out += preserveNewlines(src.slice(start, i), ' "S" ');
      atLineStart = false;
      continue;
    }

    out += ch;
    if (ch === '\n') atLineStart = true;
    else if (ch !== ' ' && ch !== '\t') atLineStart = false;
    i++;
  }

  return out;
}

/**
 * Strips comments and boilerplate headers while normalizing identifiers -> 'V',
 * numeric literals -> 'N', string literals -> 'S', and preserving 1-based line numbers.
 */
export function normalizeCodeWithSpans(
  code: string,
  options?: { stripBoilerplate?: boolean },
): { tokens: TokenWithLine[]; boilerplateStrippedCount: number } {
  const stripBoilerplate = options?.stripBoilerplate ?? true;

  // Strip comments and string literals in O(N) while keeping exact line counts.
  const scrubbed = scrubCommentsAndStringsLinear(code);

  const lines = scrubbed.split('\n');
  const tokens: TokenWithLine[] = [];
  let boilerplateStrippedCount = 0;

  const tokenRe =
    /[A-Za-z_$][\w$]*|\d+(?:\.\d+)?|===|!==|==|!=|<=|>=|&&|\|\||\+\+|--|=>|->|::|\+=|-=|\*=|\/=|\*\*|<<|>>|\/\/|[^\s\w]/g;

  for (let i = 0; i < lines.length; i++) {
    const lineText = lines[i];
    if (stripBoilerplate && BOILERPLATE_LINE_RE.test(lineText)) {
      boilerplateStrippedCount++;
      continue;
    }

    const lineNumber = i + 1;
    let match: RegExpExecArray | null;
    tokenRe.lastIndex = 0;
    while ((match = tokenRe.exec(lineText)) !== null) {
      const raw = match[0];
      if (raw === ';') continue; // optional statement terminator across languages
      if (raw === '"S"' || raw === 'S') {
        tokens.push({ token: 'S', line: lineNumber, raw: '""' });
        continue;
      }
      if (/^\d/.test(raw)) {
        tokens.push({ token: 'N', line: lineNumber, raw });
      } else if (/^[A-Za-z_$]/.test(raw)) {
        tokens.push({
          token: STRUCTURAL_KEYWORDS.has(raw) ? raw : 'V',
          line: lineNumber,
          raw,
        });
      } else {
        tokens.push({ token: raw, line: lineNumber, raw });
      }
    }
  }

  return { tokens, boilerplateStrippedCount };
}

/**
 * Rightmost-minimum winnowing over k-gram hashes (Schleimer, Wilkerson & Aiken 2003).
 * Preserves exact token and line spans for downstream shared-fragment review.
 */
export function winnowWithPositions(
  tokens: TokenWithLine[],
  k = 5,
  windowSize = 4,
): WinnowFingerprint[] {
  if (k <= 0 || windowSize <= 0 || tokens.length < k) return [];

  const grams: WinnowFingerprint[] = [];
  for (let i = 0; i + k <= tokens.length; i++) {
    const slice = tokens.slice(i, i + k);
    const key = slice.map((t) => t.token).join(' ');
    grams.push({
      hash: fnv1a32(key),
      startIndex: i,
      endIndex: i + k - 1,
      startLine: slice[0].line,
      endLine: slice[slice.length - 1].line,
    });
  }

  if (grams.length <= windowSize) {
    let minIdx = 0;
    for (let i = 1; i < grams.length; i++) {
      if (grams[i].hash <= grams[minIdx].hash) minIdx = i;
    }
    return [grams[minIdx]];
  }

  const selected: WinnowFingerprint[] = [];
  let lastPickedIdx = -1;
  for (let start = 0; start + windowSize <= grams.length; start++) {
    let minIdx = start;
    for (let j = start + 1; j < start + windowSize; j++) {
      // <= picks the rightmost minimum inside the window per classic winnowing.
      if (grams[j].hash <= grams[minIdx].hash) minIdx = j;
    }
    if (minIdx !== lastPickedIdx) {
      selected.push(grams[minIdx]);
      lastPickedIdx = minIdx;
    }
  }

  return selected;
}

/** Build a rich structural code fingerprint with starter & optional boilerplate subtraction. */
export function computeCodeFingerprint(
  code: string,
  starterCode?: string | null,
  options?: { k?: number; windowSize?: number; extraBoilerplate?: readonly string[] },
): RichCodeFingerprint {
  const k = options?.k ?? 5;
  const w = options?.windowSize ?? 4;
  const { tokens, boilerplateStrippedCount } = normalizeCodeWithSpans(code, { stripBoilerplate: true });
  const rawPrints = winnowWithPositions(tokens, k, w);

  const excludedHashes = new Set<number>();
  if (starterCode && starterCode.trim()) {
    const starter = normalizeCodeWithSpans(starterCode, { stripBoilerplate: true });
    for (const fp of winnowWithPositions(starter.tokens, k, w)) excludedHashes.add(fp.hash);
  }
  for (const bp of options?.extraBoilerplate ?? []) {
    if (!bp.trim()) continue;
    const normBp = normalizeCodeWithSpans(bp, { stripBoilerplate: false });
    for (const fp of winnowWithPositions(normBp.tokens, k, w)) excludedHashes.add(fp.hash);
  }

  const fingerprints = excludedHashes.size > 0
    ? rawPrints.filter((fp) => !excludedHashes.has(fp.hash))
    : rawPrints;
  const uniqueHashes = new Set<number>(fingerprints.map((fp) => fp.hash));
  const normalizedHash = sha256Hex(tokens.map((t) => t.token).join(' '));

  return {
    tokenCount: tokens.length,
    tokens,
    fingerprints,
    uniqueHashes,
    normalizedHash,
    boilerplateStrippedCount,
  };
}

export function jaccardSetSimilarity(a: Set<number>, b: Set<number>): number {
  if (a.size === 0 && b.size === 0) return 0;
  let shared = 0;
  const [small, big] = a.size <= b.size ? [a, b] : [b, a];
  for (const h of small) {
    if (big.has(h)) shared++;
  }
  const union = a.size + b.size - shared;
  return union === 0 ? 0 : shared / union;
}

export function containmentSetSimilarity(a: Set<number>, b: Set<number>): number {
  const [small, big] = a.size <= b.size ? [a, b] : [b, a];
  if (small.size === 0) return 0;
  let shared = 0;
  for (const h of small) {
    if (big.has(h)) shared++;
  }
  return shared / small.size;
}

function sliceLines(lines: string[], startLine: number, endLine: number, maxChars = 600): string {
  const from = Math.max(0, startLine - 1);
  const to = Math.min(lines.length, Math.max(from + 1, endLine));
  const snippet = lines.slice(from, to).join('\n').trim();
  return snippet.length > maxChars ? `${snippet.slice(0, maxChars)}…` : snippet;
}

/**
 * Extracts non-overlapping shared contiguous structural fragments between two code submissions,
 * mapped back to original 1-based line spans for side-by-side human review.
 */
export function extractSharedCodeFragments(
  codeA: string,
  codeB: string,
  options?: { minFragmentTokens?: number; maxFragments?: number; starterCode?: string | null },
): SharedFragment[] {
  const minLen = options?.minFragmentTokens ?? 8;
  const maxFragments = options?.maxFragments ?? 12;
  const linesA = codeA.replace(/\r\n?/g, '\n').split('\n');
  const linesB = codeB.replace(/\r\n?/g, '\n').split('\n');

  const normA = normalizeCodeWithSpans(codeA, { stripBoilerplate: true }).tokens;
  const normB = normalizeCodeWithSpans(codeB, { stripBoilerplate: true }).tokens;
  if (normA.length < minLen || normB.length < minLen) return [];

  const starterGrams = new Set<string>();
  if (options?.starterCode?.trim()) {
    const st = normalizeCodeWithSpans(options.starterCode, { stripBoilerplate: true }).tokens;
    for (let i = 0; i + minLen <= st.length; i++) {
      starterGrams.add(st.slice(i, i + minLen).map((t) => t.token).join(' '));
    }
  }

  const indexB = new Map<string, number[]>();
  for (let j = 0; j + minLen <= normB.length; j++) {
    const key = normB.slice(j, j + minLen).map((t) => t.token).join(' ');
    if (starterGrams.has(key)) continue;
    const arr = indexB.get(key);
    if (arr) {
      if (arr.length < 16) arr.push(j);
    } else {
      indexB.set(key, [j]);
    }
  }

  const candidates: Array<{ startA: number; endA: number; startB: number; endB: number; len: number }> = [];
  let i = 0;
  while (i + minLen <= normA.length) {
    const key = normA.slice(i, i + minLen).map((t) => t.token).join(' ');
    const hits = indexB.get(key);
    if (!hits) {
      i++;
      continue;
    }

    let bestLen = minLen;
    let bestJ = hits[0];
    for (const j of hits) {
      let ext = minLen;
      while (i + ext < normA.length && j + ext < normB.length && normA[i + ext].token === normB[j + ext].token) {
        ext++;
      }
      if (ext > bestLen) {
        bestLen = ext;
        bestJ = j;
      }
    }

    candidates.push({
      startA: i,
      endA: i + bestLen - 1,
      startB: bestJ,
      endB: bestJ + bestLen - 1,
      len: bestLen,
    });
    // Advance past this matched run to avoid emitting heavily overlapping windows.
    i += Math.max(1, bestLen - Math.floor(minLen / 2));
  }

  candidates.sort((x, y) => y.len - x.len);
  const usedA: Array<[number, number]> = [];
  const fragments: SharedFragment[] = [];

  for (const c of candidates) {
    if (fragments.length >= maxFragments) break;
    const overlaps = usedA.some(([s, e]) => !(c.endA < s || c.startA > e));
    if (overlaps) continue;
    usedA.push([c.startA, c.endA]);

    const lineStartA = normA[c.startA].line;
    const lineEndA = normA[c.endA].line;
    const lineStartB = normB[c.startB].line;
    const lineEndB = normB[c.endB].line;
    const canonical = normA.slice(c.startA, c.endA + 1).map((t) => t.token).join(' ');

    fragments.push({
      lineStartA,
      lineEndA,
      lineStartB,
      lineEndB,
      snippetA: sliceLines(linesA, lineStartA, lineEndA),
      snippetB: sliceLines(linesB, lineStartB, lineEndB),
      tokenCount: c.len,
      matchHash: sha256Hex(canonical).slice(0, 16),
    });
  }

  return fragments;
}

/** Compare two code submissions structurally and extract matching spans for review. */
export function compareCodeSubmissions(
  codeA: string,
  codeB: string,
  options?: CodeComparisonOptions,
): CodeSimilarityResult {
  const minTokens = options?.minTokens ?? 30;
  const minFingerprints = options?.minFingerprints ?? 6;
  const fpA = computeCodeFingerprint(codeA, options?.starterCode, options);
  const fpB = computeCodeFingerprint(codeB, options?.starterCode, options);

  const belowMinimumThreshold =
    fpA.tokenCount < minTokens ||
    fpB.tokenCount < minTokens ||
    fpA.uniqueHashes.size < minFingerprints ||
    fpB.uniqueHashes.size < minFingerprints;

  let sharedHashCount = 0;
  const [small, big] = fpA.uniqueHashes.size <= fpB.uniqueHashes.size
    ? [fpA.uniqueHashes, fpB.uniqueHashes]
    : [fpB.uniqueHashes, fpA.uniqueHashes];
  for (const h of small) {
    if (big.has(h)) sharedHashCount++;
  }

  const jaccard = jaccardSetSimilarity(fpA.uniqueHashes, fpB.uniqueHashes);
  const containment = containmentSetSimilarity(fpA.uniqueHashes, fpB.uniqueHashes);
  const exactNormalizedMatch =
    fpA.tokenCount >= minTokens && fpA.normalizedHash === fpB.normalizedHash;

  const combinedScore = belowMinimumThreshold
    ? 0
    : Math.round(Math.min(1, exactNormalizedMatch ? 1 : 0.55 * containment + 0.45 * jaccard) * 10000) / 100;

  const sharedFragments = belowMinimumThreshold
    ? []
    : extractSharedCodeFragments(codeA, codeB, {
        minFragmentTokens: options?.minFragmentTokens ?? 8,
        maxFragments: options?.maxFragments ?? 12,
        starterCode: options?.starterCode,
      });

  return {
    jaccard: Math.round(jaccard * 10000) / 10000,
    containment: Math.round(containment * 10000) / 10000,
    combinedScore,
    exactNormalizedMatch,
    sharedFragments,
    tokenCountA: fpA.tokenCount,
    tokenCountB: fpB.tokenCount,
    sharedHashCount,
    belowMinimumThreshold,
    humanReviewRequired: true,
  };
}

/**
 * Find similar code pairs across within-assignment, cross-batch, or historical submissions.
 * `threshold` is a 0..100 percentage (default 70).
 */
export function findSimilarCodePairs(
  items: SubmissionItem[],
  options?: CodeComparisonOptions & { threshold?: number; includeSameStudent?: boolean },
): SimilarSubmissionPair[] {
  const threshold = options?.threshold ?? 70;
  const includeSameStudent = options?.includeSameStudent ?? false;
  const minTokens = options?.minTokens ?? 30;
  const minFingerprints = options?.minFingerprints ?? 6;

  const prepared = items
    .map((item) => ({
      item,
      fp: computeCodeFingerprint(item.content, item.starterCode ?? options?.starterCode, options),
    }))
    .filter((x) => x.fp.tokenCount >= minTokens && x.fp.uniqueHashes.size >= minFingerprints);

  const pairs: SimilarSubmissionPair[] = [];
  for (let i = 0; i < prepared.length; i++) {
    for (let j = i + 1; j < prepared.length; j++) {
      const a = prepared[i];
      const b = prepared[j];
      const sameStudent = Boolean(a.item.studentId && b.item.studentId && a.item.studentId === b.item.studentId);
      if (sameStudent && !includeSameStudent) continue;

      const jaccard = jaccardSetSimilarity(a.fp.uniqueHashes, b.fp.uniqueHashes);
      const containment = containmentSetSimilarity(a.fp.uniqueHashes, b.fp.uniqueHashes);
      const exactHashMatch = a.fp.normalizedHash === b.fp.normalizedHash;
      const score =
        Math.round(Math.min(1, exactHashMatch ? 1 : 0.55 * containment + 0.45 * jaccard) * 10000) / 100;

      if (score < threshold) continue;

      const tsA = a.item.submittedAt ? Date.parse(a.item.submittedAt) : NaN;
      const tsB = b.item.submittedAt ? Date.parse(b.item.submittedAt) : NaN;
      const timingDeltaSeconds =
        Number.isFinite(tsA) && Number.isFinite(tsB) ? Math.round(Math.abs(tsA - tsB) / 1000) : null;

      pairs.push({
        idA: a.item.id,
        idB: b.item.id,
        attemptA: a.item.attemptId,
        attemptB: b.item.attemptId,
        studentA: a.item.studentId,
        studentB: b.item.studentId,
        sameStudent,
        crossBatch: Boolean(a.item.batchId && b.item.batchId && a.item.batchId !== b.item.batchId),
        crossAssignment: Boolean(a.item.assignmentId && b.item.assignmentId && a.item.assignmentId !== b.item.assignmentId),
        score,
        jaccard: Math.round(jaccard * 10000) / 10000,
        containment: Math.round(containment * 10000) / 10000,
        exactHashMatch,
        timingDeltaSeconds,
        sharedFragments: extractSharedCodeFragments(a.item.content, b.item.content, {
          minFragmentTokens: options?.minFragmentTokens ?? 8,
          maxFragments: options?.maxFragments ?? 10,
          starterCode: a.item.starterCode ?? b.item.starterCode ?? options?.starterCode,
        }),
        humanReviewRequired: true,
      });
    }
  }

  return pairs.sort((x, y) => y.score - x.score);
}
