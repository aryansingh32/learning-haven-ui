// Pure ReDoS-safe bounded regex analyzer & test-suite runner.
// Rejects catastrophic backtracking structures (nested quantifiers, overlapping
// quantified alternations, backreferences, excessive repetition bounds) before
// constructing or executing RegExp objects.

export const MAX_REGEX_LENGTH = 256;
export const MAX_REGEX_TEST_CASES = 50;
export const MAX_REGEX_INPUT_LENGTH = 2000;
export const MAX_QUANTIFIER_BOUND = 100;
const ALLOWED_FLAGS = new Set(['i', 'm', 's', 'u']);

export interface RegexSafetyReport {
  safe: boolean;
  riskScore: number; // 0 (safe) .. 100 (high risk)
  reasons: string[];
  normalizedFlags: string;
}

export interface RegexTestCase {
  input: string;
  shouldMatch: boolean;
  /** When true, require the entire input string to match (anchored comparison). */
  fullMatch?: boolean;
  /** Optional captured groups check (index 0 = full match, 1+ = capture groups). */
  expectedGroups?: string[];
  label?: string;
}

export interface RegexCaseResult {
  index: number;
  label?: string;
  input: string;
  shouldMatch: boolean;
  actualMatch: boolean;
  passed: boolean;
  matchedText: string | null;
  groups: string[];
  reason?: string;
}

export interface RegexSuiteResult {
  safety: RegexSafetyReport;
  passedCount: number;
  totalCount: number;
  allPassed: boolean;
  results: RegexCaseResult[];
}

function normalizeFlags(rawFlags = ''): { flags: string; error?: string } {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const ch of rawFlags) {
    if (!ALLOWED_FLAGS.has(ch)) {
      return { flags: '', error: `Disallowed or unsupported regex flag "${ch}". Allowed: i, m, s, u.` };
    }
    if (!seen.has(ch)) {
      seen.add(ch);
      out.push(ch);
    }
  }
  return { flags: out.sort().join('') };
}

interface GroupFrame {
  hasQuantifierInside: boolean;
  hasAlternation: boolean;
  hasWildcardInside: boolean;
  branchStarts: string[];
  currentBranch: string;
}

/**
 * Static linear-time AST-like scanner detecting common ReDoS vulnerabilities:
 * - Nested quantifiers: `(a+)+`, `(a*)*`, `(\w+)+`, `(a{1,5})+`
 * - Quantified overlapping alternations: `(a|a)+`, `(a|ab)+`, `(\w|\d)+`
 * - Excessive repetition counts: `a{1000}`, `(ab){200}`
 * - Backreferences: `\1`, `\k<name>` (NP-complete matching risk)
 * - Nested lookarounds or excessive group nesting
 */
export function analyzeRegexSafety(pattern: string, flags = ''): RegexSafetyReport {
  const reasons: string[] = [];
  let riskScore = 0;

  if (typeof pattern !== 'string' || pattern.length === 0) {
    return { safe: false, riskScore: 100, reasons: ['Pattern must be a non-empty string.'], normalizedFlags: '' };
  }
  if (pattern.length > MAX_REGEX_LENGTH) {
    return {
      safe: false,
      riskScore: 100,
      reasons: [`Pattern exceeds maximum length of ${MAX_REGEX_LENGTH} characters.`],
      normalizedFlags: '',
    };
  }

  const flagRes = normalizeFlags(flags);
  if (flagRes.error) {
    return { safe: false, riskScore: 100, reasons: [flagRes.error], normalizedFlags: '' };
  }

  const stack: GroupFrame[] = [];
  let inCharClass = false;
  let lastAtomWasQuantifiable = false;
  let totalQuantifiers = 0;
  let wildcardQuantifierCount = 0;
  let maxDepth = 0;

  const isQuantifierStart = (
    idx: number
  ): { isQ: boolean; isRepeatingMoreThanOne: boolean; isOptional: boolean; endIdx: number; tooBig: boolean } => {
    const ch = pattern[idx];
    if (ch === '+' || ch === '*') {
      const lazy = pattern[idx + 1] === '?' ? 1 : 0;
      return { isQ: true, isRepeatingMoreThanOne: true, isOptional: false, endIdx: idx + lazy, tooBig: false };
    }
    if (ch === '?') {
      const lazy = pattern[idx + 1] === '?' ? 1 : 0;
      return { isQ: true, isRepeatingMoreThanOne: false, isOptional: true, endIdx: idx + lazy, tooBig: false };
    }
    if (ch === '{') {
      const m = /^\{(\d+)(?:,(\d*))?\}/.exec(pattern.slice(idx));
      if (m) {
        const min = Number(m[1]);
        const maxStr = m[2];
        const max = maxStr === undefined ? min : maxStr === '' ? Infinity : Number(maxStr);
        const tooBig = min > MAX_QUANTIFIER_BOUND || (Number.isFinite(max) && max > MAX_QUANTIFIER_BOUND);
        const endIdx = idx + m[0].length - 1 + (pattern[idx + m[0].length] === '?' ? 1 : 0);
        return {
          isQ: true,
          isRepeatingMoreThanOne: max > 1,
          isOptional: min === 0 && max === 1,
          endIdx,
          tooBig,
        };
      }
    }
    return { isQ: false, isRepeatingMoreThanOne: false, isOptional: false, endIdx: idx, tooBig: false };
  };

  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i];

    if (inCharClass) {
      if (ch === '\\') {
        if (i + 1 >= pattern.length) {
          reasons.push('Trailing backslash in character class.');
          riskScore = 100;
          break;
        }
        i++;
        continue;
      }
      if (ch === ']') {
        inCharClass = false;
        lastAtomWasQuantifiable = true;
      }
      continue;
    }

    if (ch === '\\') {
      const next = pattern[i + 1];
      if (next === undefined) {
        reasons.push('Trailing backslash in pattern.');
        riskScore = 100;
        break;
      }
      // Reject backreferences (\1..\9 and \k<name>)
      if (/[1-9]/.test(next) || next === 'k') {
        reasons.push(`Backreference "\\${next}" is disallowed to prevent catastrophic backtracking.`);
        riskScore = 100;
      }
      const q = isQuantifierStart(i + 2);
      if (q.isQ) {
        totalQuantifiers++;
        if (q.tooBig) {
          reasons.push(`Repetition bound exceeds safe limit (${MAX_QUANTIFIER_BOUND}).`);
          riskScore = 100;
        }
        if ((q.isRepeatingMoreThanOne || q.isOptional) && stack.length > 0) {
          stack[stack.length - 1].hasQuantifierInside = true;
        }
        i = q.endIdx;
      } else {
        i++;
      }
      lastAtomWasQuantifiable = true;
      continue;
    }

    if (ch === '[') {
      inCharClass = true;
      lastAtomWasQuantifiable = false;
      continue;
    }

    if (ch === '(') {
      // Detect lookaround (?= (?! (?<= (?<!
      const ahead = pattern.slice(i, i + 4);
      const isLookaround = ahead.startsWith('(?=') || ahead.startsWith('(?!') || ahead.startsWith('(?<=') || ahead.startsWith('(?<!');
      if (isLookaround && stack.length >= 1) {
        reasons.push('Nested lookaround assertions are disallowed.');
        riskScore = Math.max(riskScore, 85);
      }
      if (stack.length >= 6) {
        reasons.push('Group nesting depth exceeds safe limit (6).');
        riskScore = 100;
      }
      stack.push({
        hasQuantifierInside: false,
        hasAlternation: false,
        hasWildcardInside: false,
        branchStarts: [],
        currentBranch: '',
      });
      maxDepth = Math.max(maxDepth, stack.length);
      if (pattern.slice(i, i + 3) === '(?:') i += 2;
      else if (ahead.startsWith('(?<=') || ahead.startsWith('(?<!')) i += 3;
      else if (ahead.startsWith('(?=') || ahead.startsWith('(?!')) i += 2;
      lastAtomWasQuantifiable = false;
      continue;
    }

    if (ch === '|') {
      if (stack.length > 0) {
        const frame = stack[stack.length - 1];
        frame.hasAlternation = true;
        frame.branchStarts.push(frame.currentBranch.trim());
        frame.currentBranch = '';
      }
      lastAtomWasQuantifiable = false;
      continue;
    }

    if (ch === ')') {
      const closed = stack.pop();
      if (!closed) {
        reasons.push('Unmatched closing parenthesis.');
        riskScore = 100;
        continue;
      }
      closed.branchStarts.push(closed.currentBranch.trim());

      const q = isQuantifierStart(i + 1);
      if (q.isQ) {
        totalQuantifiers++;
        if (q.tooBig) {
          reasons.push(`Repetition bound exceeds safe limit (${MAX_QUANTIFIER_BOUND}).`);
          riskScore = 100;
        }
        if (q.isRepeatingMoreThanOne) {
          if (closed.hasQuantifierInside) {
            reasons.push('Nested quantifier detected (e.g., (a+)+ or (a*)*) — vulnerable to ReDoS.');
            riskScore = 100;
          }
          if (closed.hasAlternation) {
            const branches = closed.branchStarts.filter(Boolean);
            const hasEmpty = closed.branchStarts.some((b) => b === '');
            let overlaps = hasEmpty;
            const caseInsensitive = flagRes.flags.includes('i');
            for (let a = 0; a < branches.length && !overlaps; a++) {
              for (let b = a + 1; b < branches.length; b++) {
                const ba = caseInsensitive ? branches[a].toLowerCase() : branches[a];
                const bb = caseInsensitive ? branches[b].toLowerCase() : branches[b];
                if (ba === bb || ba.startsWith(bb) || bb.startsWith(ba) || ba.includes('.') || bb.includes('.')) {
                  overlaps = true;
                  break;
                }
                // Check identical leading token (e.g. \w|\d or [a-z]|a)
                if (ba[0] === bb[0] && ba[0] !== '\\') {
                  overlaps = true;
                  break;
                }
              }
            }
            if (overlaps) {
              reasons.push('Quantified overlapping alternation detected — vulnerable to ReDoS.');
              riskScore = Math.max(riskScore, 90);
            } else {
              riskScore = Math.max(riskScore, 35);
            }
          }
          if (closed.hasWildcardInside) {
            riskScore = Math.max(riskScore, 45);
          }
          // Propagate quantifier risk outward to enclosing group
          if (stack.length > 0) {
            stack[stack.length - 1].hasQuantifierInside = true;
          }
        }
        i = q.endIdx;
      } else if (closed.hasQuantifierInside && stack.length > 0) {
        stack[stack.length - 1].hasQuantifierInside = true;
      }
      lastAtomWasQuantifiable = true;
      continue;
    }

    const q = isQuantifierStart(i);
    if (q.isQ) {
      if (!lastAtomWasQuantifiable) {
        reasons.push(`Quantifier "${pattern[i]}" has no valid preceding atom.`);
        riskScore = 100;
      }
      if (q.tooBig) {
        reasons.push(`Repetition bound exceeds safe limit (${MAX_QUANTIFIER_BOUND}).`);
        riskScore = 100;
      }
      totalQuantifiers++;
      if (pattern[i - 1] === '.' && q.isRepeatingMoreThanOne) {
        wildcardQuantifierCount++;
      }
      if ((q.isRepeatingMoreThanOne || q.isOptional) && stack.length > 0) {
        stack[stack.length - 1].hasQuantifierInside = true;
      }
      i = q.endIdx;
      lastAtomWasQuantifiable = false;
      continue;
    }

    if (ch === '.' && stack.length > 0) {
      stack[stack.length - 1].hasWildcardInside = true;
    }
    if (stack.length > 0) {
      stack[stack.length - 1].currentBranch += ch;
    }
    lastAtomWasQuantifiable = ch !== '^' && ch !== '$';
  }

  // Detect multiple arbitrary wildcard quantifiers (including anchored ^.*...*$)
  if (wildcardQuantifierCount >= 2) {
    reasons.push('Multiple wildcard quantifiers detected — high backtracking risk.');
    riskScore = Math.max(riskScore, 75);
  }

  if (totalQuantifiers > 16) {
    reasons.push('Pattern contains too many quantifiers (>16).');
    riskScore = Math.max(riskScore, 80);
  }
  if (maxDepth > 6) {
    riskScore = 100;
  }

  // Final compilation verification
  try {
    new RegExp(pattern, flagRes.flags);
  } catch (err) {
    return {
      safe: false,
      riskScore: 100,
      reasons: [err instanceof Error ? `Invalid regular expression: ${err.message}` : 'Invalid regular expression.'],
      normalizedFlags: flagRes.flags,
    };
  }

  const safe = riskScore < 70 && reasons.every((r) => !/disallowed|exceeds|Invalid|Unmatched|Nested|vulnerable|high backtracking/i.test(r));
  return {
    safe,
    riskScore: Math.min(100, riskScore),
    reasons,
    normalizedFlags: flagRes.flags,
  };
}

/** Runs a validated regex safely across bounded test cases. */
export function runRegexTestSuite(
  pattern: string,
  flags: string,
  cases: ReadonlyArray<RegexTestCase>
): RegexSuiteResult {
  const safety = analyzeRegexSafety(pattern, flags);
  if (!safety.safe) {
    return {
      safety,
      passedCount: 0,
      totalCount: Math.min(cases.length, MAX_REGEX_TEST_CASES),
      allPassed: false,
      results: cases.slice(0, MAX_REGEX_TEST_CASES).map((tc, index) => ({
        index,
        label: tc.label,
        input: tc.input.slice(0, MAX_REGEX_INPUT_LENGTH),
        shouldMatch: tc.shouldMatch,
        actualMatch: false,
        passed: false,
        matchedText: null,
        groups: [],
        reason: safety.reasons[0] ?? 'Pattern rejected by ReDoS safety check.',
      })),
    };
  }

  const bounded = cases.slice(0, MAX_REGEX_TEST_CASES);
  const compiled = new RegExp(pattern, safety.normalizedFlags);
  const results: RegexCaseResult[] = bounded.map((tc, index) => {
    const input = typeof tc.input === 'string' ? tc.input : '';
    if (input.length > MAX_REGEX_INPUT_LENGTH) {
      return {
        index,
        label: tc.label,
        input: input.slice(0, MAX_REGEX_INPUT_LENGTH),
        shouldMatch: tc.shouldMatch,
        actualMatch: false,
        passed: false,
        matchedText: null,
        groups: [],
        reason: `Test input exceeds ${MAX_REGEX_INPUT_LENGTH} characters.`,
      };
    }

    const match = compiled.exec(input);
    const actualMatch = tc.fullMatch ? Boolean(match && match[0] === input) : Boolean(match);
    const groups = match ? Array.from(match, (g) => g ?? '') : [];
    let passed = actualMatch === tc.shouldMatch;
    let reason: string | undefined;

    if (!passed) {
      reason = tc.shouldMatch
        ? tc.fullMatch
          ? 'Expected full string match.'
          : 'Expected pattern to match.'
        : 'Expected pattern NOT to match.';
    } else if (tc.shouldMatch && tc.expectedGroups && tc.expectedGroups.length > 0) {
      const okGroups = tc.expectedGroups.every((exp, gi) => groups[gi] === exp);
      if (!okGroups) {
        passed = false;
        reason = 'Capture groups did not match expected values.';
      }
    }

    return {
      index,
      label: tc.label,
      input,
      shouldMatch: tc.shouldMatch,
      actualMatch,
      passed,
      matchedText: match ? match[0] : null,
      groups,
      reason,
    };
  });

  const passedCount = results.filter((r) => r.passed).length;
  return {
    safety,
    passedCount,
    totalCount: results.length,
    allPassed: results.length > 0 && passedCount === results.length,
    results,
  };
}
