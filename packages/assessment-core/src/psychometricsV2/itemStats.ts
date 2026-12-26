// Pure item-level psychometric statistics (zero dependencies).
// Safe against n < 2, empty inputs, zero variance, and non-finite numbers.

export interface DiscriminationRecord {
  /** Earned score for this item (0/1 for binary items, or raw marks). */
  score: number;
  /** Overall exam score/percent used to rank upper vs lower 27%. */
  totalPercent: number;
  /** Maximum possible marks for the item (defaults to 1). */
  maxScore?: number;
  /** Optional stable identifier used for deterministic tie-breaking. */
  studentId?: string;
}

export interface PointBiserialRecord {
  itemScore: number;
  totalScore: number;
}

export interface DistractorOptionInput {
  id: string;
  isCorrect?: boolean;
}

export interface DistractorResponseInput {
  selectedOptionIds: string[];
  totalPercent: number;
  /** Optional stable identifier used for deterministic tie-breaking. */
  studentId?: string;
}

export interface DistractorOptionStats {
  optionId: string;
  isCorrect: boolean;
  count: number;
  /** Proportion of all responses selecting this option (0..1). */
  share: number;
  /** Selection rate in upper 27% group (0..1), null when group unavailable. */
  upperRate: number | null;
  /** Selection rate in lower 27% group (0..1), null when group unavailable. */
  lowerRate: number | null;
  /** Flagged when a non-correct option draws < 5% of at least 10 respondents. */
  isNonFunctioning: boolean;
}

export interface ResponseTimeStats {
  count: number;
  mean: number | null;
  median: number | null;
  min: number | null;
  max: number | null;
}

const isFiniteNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

export const roundStat = (n: number, decimals = 4): number => {
  const factor = 10 ** decimals;
  return Math.round(n * factor) / factor;
};

/**
 * Classic difficulty index p = correctCount / dealtCount (0..1).
 * Lower values mean harder items. Returns null when dealtCount <= 0 or non-finite.
 */
export function difficultyIndex(correctCount: number, dealtCount: number): number | null {
  if (!isFiniteNumber(correctCount) || !isFiniteNumber(dealtCount) || dealtCount <= 0) return null;
  const clamped = Math.max(0, Math.min(dealtCount, correctCount));
  return roundStat(clamped / dealtCount, 4);
}

/**
 * Facility index for continuous/partial-credit items: mean(marks) / maxMarks (0..1).
 * Returns null when maxMarks <= 0 or inputs are non-finite.
 */
export function facilityIndex(averageMarks: number, maxMarks: number): number | null {
  if (!isFiniteNumber(averageMarks) || !isFiniteNumber(maxMarks) || maxMarks <= 0) return null;
  const ratio = averageMarks / maxMarks;
  if (!Number.isFinite(ratio)) return null;
  return roundStat(Math.max(0, Math.min(1, ratio)), 4);
}

/**
 * Upper/lower 27% discrimination index D = p(upper 27%) - p(lower 27%) in [-1, 1].
 * For partial-credit items each score is normalized by maxScore (defaults to 1).
 * Requires at least 4 finite records so upper and lower groups do not overlap.
 */
export function discriminationIndex(records: DiscriminationRecord[], fraction = 0.27): number | null {
  const valid = records.filter((r) => isFiniteNumber(r.score) && isFiniteNumber(r.totalPercent));
  if (valid.length < 4) return null;
  const safeFrac = isFiniteNumber(fraction) ? Math.max(0.05, Math.min(0.5, fraction)) : 0.27;
  const k = Math.max(1, Math.min(Math.floor(valid.length / 2), Math.round(valid.length * safeFrac)));
  if (k < 1) return null;

  const sorted = valid
    .map((r, idx) => ({ r, idx }))
    .sort((a, b) => {
      const diff = b.r.totalPercent - a.r.totalPercent;
      if (diff !== 0) return diff;
      if (a.r.studentId && b.r.studentId && a.r.studentId !== b.r.studentId) {
        return a.r.studentId < b.r.studentId ? -1 : 1;
      }
      return a.idx - b.idx;
    })
    .map((entry) => entry.r);
  const upper = sorted.slice(0, k);
  const lower = sorted.slice(-k);

  const normScore = (r: DiscriminationRecord): number => {
    const max = isFiniteNumber(r.maxScore) && r.maxScore > 0 ? r.maxScore : 1;
    return Math.max(0, Math.min(1, r.score / max));
  };

  const upperMean = upper.reduce((sum, r) => sum + normScore(r), 0) / upper.length;
  const lowerMean = lower.reduce((sum, r) => sum + normScore(r), 0) / lower.length;
  const d = upperMean - lowerMean;
  return Number.isFinite(d) ? roundStat(d, 4) : null;
}

/**
 * Point-biserial (for binary 0/1 itemScore) / item-total Pearson correlation r_pb in [-1, 1].
 * Returns null when fewer than 2 finite pairs exist or variance of either series is 0.
 */
export function pointBiserialCorrelation(records: PointBiserialRecord[]): number | null {
  const valid = records.filter((r) => isFiniteNumber(r.itemScore) && isFiniteNumber(r.totalScore));
  const n = valid.length;
  if (n < 2) return null;

  const meanX = valid.reduce((s, r) => s + r.itemScore, 0) / n;
  const meanY = valid.reduce((s, r) => s + r.totalScore, 0) / n;
  let num = 0;
  let denX = 0;
  let denY = 0;
  for (const r of valid) {
    const dx = r.itemScore - meanX;
    const dy = r.totalScore - meanY;
    num += dx * dy;
    denX += dx * dx;
    denY += dy * dy;
  }
  if (denX <= 0 || denY <= 0) return null;
  const corr = num / Math.sqrt(denX * denY);
  if (!Number.isFinite(corr)) return null;
  return roundStat(Math.max(-1, Math.min(1, corr)), 4);
}

/**
 * Per-option distractor analysis including overall share, upper/lower 27% pick rates,
 * and non-functioning distractor detection (< 5% picks when n >= 10).
 */
export function distractorAnalysis(
  options: DistractorOptionInput[],
  responses: DistractorResponseInput[],
  fraction = 0.27,
): DistractorOptionStats[] {
  if (options.length === 0) return [];
  const valid = responses.filter((r) => isFiniteNumber(r.totalPercent));
  const n = valid.length;
  const safeFrac = isFiniteNumber(fraction) ? Math.max(0.05, Math.min(0.5, fraction)) : 0.27;
  const hasGroups = n >= 4;
  const k = hasGroups ? Math.max(1, Math.min(Math.floor(n / 2), Math.round(n * safeFrac))) : 0;
  const sorted = hasGroups
    ? valid
        .map((r, idx) => ({ r, idx }))
        .sort((a, b) => {
          const diff = b.r.totalPercent - a.r.totalPercent;
          if (diff !== 0) return diff;
          if (a.r.studentId && b.r.studentId && a.r.studentId !== b.r.studentId) {
            return a.r.studentId < b.r.studentId ? -1 : 1;
          }
          return a.idx - b.idx;
        })
        .map((entry) => entry.r)
    : [];
  const upper = hasGroups ? sorted.slice(0, k) : [];
  const lower = hasGroups ? sorted.slice(-k) : [];

  return options.map((opt) => {
    const isCorrect = Boolean(opt.isCorrect);
    const matches = (r: DistractorResponseInput) =>
      Array.isArray(r.selectedOptionIds) && r.selectedOptionIds.includes(opt.id);
    const count = valid.reduce((sum, r) => sum + (matches(r) ? 1 : 0), 0);
    const share = n > 0 ? roundStat(count / n, 4) : 0;
    const upperRate = hasGroups
      ? roundStat(upper.reduce((sum, r) => sum + (matches(r) ? 1 : 0), 0) / upper.length, 4)
      : null;
    const lowerRate = hasGroups
      ? roundStat(lower.reduce((sum, r) => sum + (matches(r) ? 1 : 0), 0) / lower.length, 4)
      : null;
    return {
      optionId: opt.id,
      isCorrect,
      count,
      share,
      upperRate,
      lowerRate,
      isNonFunctioning: !isCorrect && n >= 10 && share < 0.05,
    };
  });
}

/**
 * Omission rate = (dealtCount - attemptedCount) / dealtCount in [0, 1].
 * Returns null when dealtCount <= 0 or non-finite.
 */
export function omissionRate(attemptedCount: number, dealtCount: number): number | null {
  if (!isFiniteNumber(attemptedCount) || !isFiniteNumber(dealtCount) || dealtCount <= 0) return null;
  const clamped = Math.max(0, Math.min(dealtCount, attemptedCount));
  return roundStat((dealtCount - clamped) / dealtCount, 4);
}

/**
 * Summary stats for question response durations in seconds.
 * Ignores null, undefined, negative, NaN, and Infinity values.
 */
export function averageResponseTime(seconds: Array<number | null | undefined>): ResponseTimeStats {
  const valid = seconds
    .filter((v): v is number => isFiniteNumber(v) && v >= 0)
    .sort((a, b) => a - b);
  const count = valid.length;
  if (count === 0) {
    return { count: 0, mean: null, median: null, min: null, max: null };
  }
  const sum = valid.reduce((acc, v) => acc + v, 0);
  const mid = Math.floor(count / 2);
  const median = count % 2 === 1 ? valid[mid] : (valid[mid - 1] + valid[mid]) / 2;
  return {
    count,
    mean: roundStat(sum / count, 2),
    median: roundStat(median, 2),
    min: roundStat(valid[0], 2),
    max: roundStat(valid[count - 1], 2),
  };
}
