// Written-text n-gram shingle similarity, TF cosine similarity,
// pure SHA-256 duplicate content/file hash grouping, and revision diff summaries.
//
// Zero external plagiarism corpus — strictly internal cross-student, cross-batch,
// and historical comparison. All outputs require human review.

import { fnv1a32, sha256Hex } from './hash';
import { containmentSetSimilarity, jaccardSetSimilarity } from './codeSimilarity';
import type {
  DuplicateHashGroup,
  HashCheckItem,
  RevisionSummary,
  SharedFragment,
  SimilarSubmissionPair,
  SubmissionItem,
  WrittenComparisonOptions,
  WrittenSimilarityResult,
} from './types';

const STOPWORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'for', 'from', 'has', 'have', 'in', 'is',
  'it', 'its', 'of', 'on', 'or', 'that', 'the', 'their', 'this', 'to', 'was', 'were', 'will', 'with',
]);

/** Lowercased unicode word tokens, stripping punctuation. */
export function tokenizeText(text: string): string[] {
  return text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
}

/** Normalized text string for consistent duplicate SHA-256 hashing. */
export function normalizeTextForHash(text: string): string {
  return tokenizeText(text).join(' ');
}

/** Word k-gram shingles hashed via FNV-1a. */
export function buildWordShingles(words: string[], k = 5): Set<number> {
  const out = new Set<number>();
  if (k <= 0 || words.length < k) return out;
  for (let i = 0; i + k <= words.length; i++) {
    out.add(fnv1a32(words.slice(i, i + k).join(' ')));
  }
  return out;
}

/** Term-frequency cosine similarity over word bags (0..1). */
export function computeCosineSimilarity(
  wordsA: string[],
  wordsB: string[],
  excludeStopwords = true,
): number {
  const filter = (ws: string[]) => (excludeStopwords ? ws.filter((w) => !STOPWORDS.has(w)) : ws);
  const a = filter(wordsA);
  const b = filter(wordsB);
  if (a.length === 0 || b.length === 0) return 0;

  const freqA = new Map<string, number>();
  const freqB = new Map<string, number>();
  for (const w of a) freqA.set(w, (freqA.get(w) ?? 0) + 1);
  for (const w of b) freqB.set(w, (freqB.get(w) ?? 0) + 1);

  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (const [word, ca] of freqA) {
    normA += ca * ca;
    const cb = freqB.get(word);
    if (cb) dot += ca * cb;
  }
  for (const cb of freqB.values()) {
    normB += cb * cb;
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

interface WordWithLine {
  word: string;
  line: number;
}

function tokenizeWithLines(text: string): WordWithLine[] {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const out: WordWithLine[] = [];
  for (let i = 0; i < lines.length; i++) {
    for (const m of lines[i].toLowerCase().matchAll(/[\p{L}\p{N}]+/gu)) {
      out.push({ word: m[0], line: i + 1 });
    }
  }
  return out;
}

/** Extract shared contiguous word-phrase spans for side-by-side written review. */
export function extractSharedTextFragments(
  textA: string,
  textB: string,
  options?: { minFragmentWords?: number; maxFragments?: number },
): SharedFragment[] {
  const minLen = options?.minFragmentWords ?? 6;
  const maxFragments = options?.maxFragments ?? 10;
  const wordsA = tokenizeWithLines(textA);
  const wordsB = tokenizeWithLines(textB);
  if (wordsA.length < minLen || wordsB.length < minLen) return [];

  const indexB = new Map<string, number[]>();
  for (let j = 0; j + minLen <= wordsB.length; j++) {
    const key = wordsB.slice(j, j + minLen).map((w) => w.word).join(' ');
    const arr = indexB.get(key);
    if (arr) {
      if (arr.length < 16) arr.push(j);
    } else {
      indexB.set(key, [j]);
    }
  }

  const hits: Array<{ sA: number; eA: number; sB: number; eB: number; len: number }> = [];
  let i = 0;
  while (i + minLen <= wordsA.length) {
    const key = wordsA.slice(i, i + minLen).map((w) => w.word).join(' ');
    const js = indexB.get(key);
    if (!js) {
      i++;
      continue;
    }
    let bestLen = minLen;
    let bestJ = js[0];
    for (const j of js) {
      let ext = minLen;
      while (i + ext < wordsA.length && j + ext < wordsB.length && wordsA[i + ext].word === wordsB[j + ext].word) {
        ext++;
      }
      if (ext > bestLen) {
        bestLen = ext;
        bestJ = j;
      }
    }
    hits.push({ sA: i, eA: i + bestLen - 1, sB: bestJ, eB: bestJ + bestLen - 1, len: bestLen });
    i += Math.max(1, bestLen - Math.floor(minLen / 2));
  }

  hits.sort((x, y) => y.len - x.len);
  const usedA: Array<[number, number]> = [];
  const fragments: SharedFragment[] = [];

  for (const h of hits) {
    if (fragments.length >= maxFragments) break;
    if (usedA.some(([s, e]) => !(h.eA < s || h.sA > e))) continue;
    usedA.push([h.sA, h.eA]);

    const phrase = wordsA.slice(h.sA, h.eA + 1).map((w) => w.word).join(' ');
    const snippet = phrase.length > 400 ? `${phrase.slice(0, 400)}…` : phrase;
    fragments.push({
      lineStartA: wordsA[h.sA].line,
      lineEndA: wordsA[h.eA].line,
      lineStartB: wordsB[h.sB].line,
      lineEndB: wordsB[h.eB].line,
      snippetA: snippet,
      snippetB: snippet,
      tokenCount: h.len,
      matchHash: sha256Hex(phrase).slice(0, 16),
    });
  }

  return fragments;
}

/** Compare two written responses using word k-gram shingles, TF cosine & SHA-256 hash. */
export function compareWrittenSubmissions(
  textA: string,
  textB: string,
  options?: WrittenComparisonOptions,
): WrittenSimilarityResult {
  const k = options?.shingleSize ?? 5;
  const minWords = options?.minWords ?? 20;
  const minShingles = options?.minShingles ?? 6;
  const excludeStopwords = options?.excludeStopwords ?? true;

  const wordsA = tokenizeText(textA);
  const wordsB = tokenizeText(textB);
  const shA = buildWordShingles(wordsA, k);
  const shB = buildWordShingles(wordsB, k);

  const hashA = sha256Hex(wordsA.join(' '));
  const hashB = sha256Hex(wordsB.join(' '));
  const exactHashMatch = wordsA.length >= 5 && hashA === hashB;

  const belowMinimumThreshold =
    !exactHashMatch &&
    (wordsA.length < minWords || wordsB.length < minWords || shA.size < minShingles || shB.size < minShingles);

  const shingleJaccard = jaccardSetSimilarity(shA, shB);
  const shingleContainment = containmentSetSimilarity(shA, shB);
  const cosine = computeCosineSimilarity(wordsA, wordsB, excludeStopwords);

  const rawCombined = exactHashMatch
    ? 1
    : 0.4 * shingleContainment + 0.3 * shingleJaccard + 0.3 * cosine;
  const combinedScore = belowMinimumThreshold ? 0 : Math.round(Math.min(1, rawCombined) * 10000) / 100;

  return {
    shingleJaccard: Math.round(shingleJaccard * 10000) / 10000,
    shingleContainment: Math.round(shingleContainment * 10000) / 10000,
    cosine: Math.round(cosine * 10000) / 10000,
    combinedScore,
    exactHashMatch,
    hashA,
    hashB,
    sharedFragments: belowMinimumThreshold
      ? []
      : extractSharedTextFragments(textA, textB, {
          minFragmentWords: options?.minFragmentWords ?? 6,
          maxFragments: options?.maxFragments ?? 10,
        }),
    wordCountA: wordsA.length,
    wordCountB: wordsB.length,
    belowMinimumThreshold,
    humanReviewRequired: true,
  };
}

/** Pairwise internal written-response similarity scanner (within, cross-batch, historical). */
export function findSimilarWrittenPairs(
  items: SubmissionItem[],
  options?: WrittenComparisonOptions & { threshold?: number; includeSameStudent?: boolean },
): SimilarSubmissionPair[] {
  const threshold = options?.threshold ?? 65;
  const includeSameStudent = options?.includeSameStudent ?? false;
  const k = options?.shingleSize ?? 5;
  const minWords = options?.minWords ?? 20;
  const minShingles = options?.minShingles ?? 6;

  const prepared = items.map((item) => {
    const words = tokenizeText(item.content);
    return {
      item,
      words,
      shingles: buildWordShingles(words, k),
      hash: sha256Hex(words.join(' ')),
    };
  });

  const pairs: SimilarSubmissionPair[] = [];
  for (let i = 0; i < prepared.length; i++) {
    for (let j = i + 1; j < prepared.length; j++) {
      const a = prepared[i];
      const b = prepared[j];
      const sameStudent = Boolean(a.item.studentId && b.item.studentId && a.item.studentId === b.item.studentId);
      if (sameStudent && !includeSameStudent) continue;

      const exactHashMatch = a.words.length >= 5 && a.hash === b.hash;
      if (
        !exactHashMatch &&
        (a.words.length < minWords || b.words.length < minWords || a.shingles.size < minShingles || b.shingles.size < minShingles)
      ) {
        continue;
      }

      const jaccard = jaccardSetSimilarity(a.shingles, b.shingles);
      const containment = containmentSetSimilarity(a.shingles, b.shingles);
      const cosine = computeCosineSimilarity(a.words, b.words, options?.excludeStopwords ?? true);
      const score =
        Math.round(
          Math.min(1, exactHashMatch ? 1 : 0.4 * containment + 0.3 * jaccard + 0.3 * cosine) * 10000,
        ) / 100;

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
        cosine: Math.round(cosine * 10000) / 10000,
        exactHashMatch,
        timingDeltaSeconds,
        sharedFragments: extractSharedTextFragments(a.item.content, b.item.content, {
          minFragmentWords: options?.minFragmentWords ?? 6,
          maxFragments: options?.maxFragments ?? 10,
        }),
        humanReviewRequired: true,
      });
    }
  }

  return pairs.sort((x, y) => y.score - x.score);
}

/**
 * Duplicate SHA-256 hash detector across text answers, code submissions, or uploaded file digests.
 * Groups collisions involving >= 2 distinct students (or >= 2 submissions when studentId omitted).
 */
export function findDuplicateContentHashes(items: HashCheckItem[]): DuplicateHashGroup[] {
  const byHash = new Map<string, DuplicateHashGroup['items']>();
  for (const item of items) {
    let digest: string | null = null;
    if (item.sha256 && /^[a-f0-9]{64}$/i.test(item.sha256.trim())) {
      digest = item.sha256.trim().toLowerCase();
    } else if (item.content && item.content.trim().length > 0) {
      const normalized = normalizeTextForHash(item.content);
      digest = sha256Hex(normalized.length > 0 ? normalized : item.content.trim());
    }
    if (!digest) continue;
    const list = byHash.get(digest) ?? [];
    list.push({ id: item.id, studentId: item.studentId, attemptId: item.attemptId, label: item.label });
    byHash.set(digest, list);
  }

  const groups: DuplicateHashGroup[] = [];
  for (const [sha256, list] of byHash) {
    if (list.length < 2) continue;
    const studentIds = new Set(list.map((x) => x.studentId ?? x.id));
    if (studentIds.size < 2) continue;
    groups.push({ sha256, items: list, distinctStudents: studentIds.size, humanReviewRequired: true });
  }
  return groups.sort((a, b) => b.distinctStudents - a.distinctStudents);
}

/**
 * Honest revision/edit history diff summary between two sequential snapshots (G7.07).
 * Uses multiset line diff + word/char deltas to flag sudden large insertions without claiming intent.
 */
export function summarizeRevisionDiff(
  previousText: string,
  nextText: string,
  options?: { largeInsertCharsThreshold?: number },
): RevisionSummary {
  const largeThreshold = options?.largeInsertCharsThreshold ?? 200;
  const prevNorm = previousText.replace(/\r\n?/g, '\n');
  const nextNorm = nextText.replace(/\r\n?/g, '\n');
  const previousHash = sha256Hex(prevNorm);
  const nextHash = sha256Hex(nextNorm);

  const prevLines = prevNorm.length === 0 ? [] : prevNorm.split('\n');
  const nextLines = nextNorm.length === 0 ? [] : nextNorm.split('\n');
  const prevCounts = new Map<string, number>();
  for (const l of prevLines) prevCounts.set(l, (prevCounts.get(l) ?? 0) + 1);
  let sharedLines = 0;
  for (const l of nextLines) {
    const c = prevCounts.get(l) ?? 0;
    if (c > 0) {
      sharedLines++;
      prevCounts.set(l, c - 1);
    }
  }
  const linesAdded = Math.max(0, nextLines.length - sharedLines);
  const linesRemoved = Math.max(0, prevLines.length - sharedLines);

  // Prefix/suffix trim gives accurate single-paste char additions without quadratic LCS memory.
  let prefix = 0;
  const minChars = Math.min(prevNorm.length, nextNorm.length);
  while (prefix < minChars && prevNorm[prefix] === nextNorm[prefix]) prefix++;
  let suffix = 0;
  while (
    suffix < minChars - prefix &&
    prevNorm[prevNorm.length - 1 - suffix] === nextNorm[nextNorm.length - 1 - suffix]
  ) {
    suffix++;
  }
  const charsRemoved = Math.max(0, prevNorm.length - prefix - suffix);
  const charsAdded = Math.max(0, nextNorm.length - prefix - suffix);

  const previousWords = tokenizeText(prevNorm).length;
  const nextWords = tokenizeText(nextNorm).length;
  const maxLen = Math.max(prevNorm.length, nextNorm.length, 1);
  const changeRatio = Math.round(((charsAdded + charsRemoved) / (maxLen * 2)) * 10000) / 10000;

  return {
    previousHash,
    nextHash,
    changed: previousHash !== nextHash,
    previousChars: prevNorm.length,
    nextChars: nextNorm.length,
    previousWords,
    nextWords,
    charsAdded,
    charsRemoved,
    charDelta: nextNorm.length - prevNorm.length,
    wordDelta: nextWords - previousWords,
    linesAdded,
    linesRemoved,
    changeRatio: Math.min(1, changeRatio),
    largeInsertDetected: charsAdded >= largeThreshold,
    humanReviewRequired: true,
  };
}
