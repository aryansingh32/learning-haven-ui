// Reliability coefficients (KR-20, Cronbach's alpha) and Pearson correlation.
// Pure math, zero external deps. Safe against n < 2, k < 2, zero variance, NaN/Infinity.

import { roundStat } from './itemStats';

const isFiniteNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Sample variance (ddof = 1) or population variance (ddof = 0). */
function variance(values: number[], ddof = 1): number | null {
  const n = values.length;
  if (n <= ddof) return null;
  const mean = values.reduce((s, x) => s + x, 0) / n;
  const sumSq = values.reduce((s, x) => s + (x - mean) ** 2, 0);
  const v = sumSq / (n - ddof);
  return Number.isFinite(v) ? v : null;
}

/** Validate a student × item matrix: >= 2 rows, >= 2 cols, consistent width, all finite. */
function normalizeMatrix(matrix: number[][]): number[][] | null {
  if (!Array.isArray(matrix) || matrix.length < 2) return null;
  const k = Array.isArray(matrix[0]) ? matrix[0].length : 0;
  if (k < 2) return null;
  for (const row of matrix) {
    if (!Array.isArray(row) || row.length !== k) return null;
    for (const cell of row) {
      if (!isFiniteNumber(cell)) return null;
    }
  }
  return matrix;
}

/**
 * Kuder-Richardson Formula 20 (KR-20) internal consistency for binary (0/1) items.
 * Formula: (k / (k - 1)) * (1 - sum(p_i * q_i) / var(total))
 * Uses population variance for both p_i*q_i and total scores so KR-20 equals Cronbach's alpha on 0/1 data.
 * Returns null when n < 2, k < 2, non-finite/non-binary input, or total variance is 0.
 */
export function kr20(matrix: number[][]): number | null {
  const valid = normalizeMatrix(matrix);
  if (!valid) return null;
  const n = valid.length;
  const k = valid[0].length;

  let sumPq = 0;
  for (let j = 0; j < k; j++) {
    let ones = 0;
    for (let i = 0; i < n; i++) {
      const val = valid[i][j];
      if (val !== 0 && val !== 1) return null;
      ones += val;
    }
    const p = ones / n;
    sumPq += p * (1 - p);
  }

  const totals = valid.map((row) => row.reduce((s, x) => s + x, 0));
  const totalVar = variance(totals, 0);
  if (totalVar === null || totalVar <= 0) return null;

  const result = (k / (k - 1)) * (1 - sumPq / totalVar);
  return Number.isFinite(result) ? roundStat(result, 4) : null;
}

/**
 * Cronbach's alpha internal consistency for continuous or partial-credit items.
 * Formula: (k / (k - 1)) * (1 - sum(var(item_j)) / var(total))
 * Returns null when n < 2, k < 2, non-finite input, or total variance is 0.
 */
export function cronbachAlpha(matrix: number[][]): number | null {
  const valid = normalizeMatrix(matrix);
  if (!valid) return null;
  const n = valid.length;
  const k = valid[0].length;

  let sumItemVar = 0;
  for (let j = 0; j < k; j++) {
    const col: number[] = [];
    for (let i = 0; i < n; i++) col.push(valid[i][j]);
    const iv = variance(col, 1);
    if (iv === null) return null;
    sumItemVar += iv;
  }

  const totals = valid.map((row) => row.reduce((s, x) => s + x, 0));
  const totalVar = variance(totals, 1);
  if (totalVar === null || totalVar <= 0) return null;

  const alpha = (k / (k - 1)) * (1 - sumItemVar / totalVar);
  return Number.isFinite(alpha) ? roundStat(alpha, 4) : null;
}

/**
 * Pearson product-moment correlation coefficient r in [-1, 1] (e.g., attendance vs exam score).
 * Ignores pairs where x or y is non-finite. Returns null when < 2 pairs or zero variance.
 */
export function pearsonCorrelation(pairs: Array<{ x: number; y: number }>): number | null {
  const valid = pairs.filter((p) => isFiniteNumber(p.x) && isFiniteNumber(p.y));
  const n = valid.length;
  if (n < 2) return null;

  const meanX = valid.reduce((s, p) => s + p.x, 0) / n;
  const meanY = valid.reduce((s, p) => s + p.y, 0) / n;
  let num = 0;
  let denX = 0;
  let denY = 0;
  for (const p of valid) {
    const dx = p.x - meanX;
    const dy = p.y - meanY;
    num += dx * dy;
    denX += dx * dx;
    denY += dy * dy;
  }
  if (denX <= 0 || denY <= 0) return null;
  const r = num / Math.sqrt(denX * denY);
  if (!Number.isFinite(r)) return null;
  return roundStat(Math.max(-1, Math.min(1, r)), 4);
}
