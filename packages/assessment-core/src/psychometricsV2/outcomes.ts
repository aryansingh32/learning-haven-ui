// CO/PO outcome attainment and Continuous Internal Assessment (CIA) weighting calculators.
// Pure math, zero external dependencies.

import { roundStat } from './itemStats';

const isFiniteNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

export interface CoOutcomeInput {
  id: string;
  code: string;
  description?: string;
  /** Target percent of marks a student must reach to attain this CO (e.g. 60). */
  targetPercent: number;
  /** Map of PO code (e.g. "PO1") to correlation level (1, 2, or 3). */
  poMappings: Record<string, number>;
}

export interface CoQuestionWeight {
  questionId: string;
  coId: string;
  /** Relative contribution weight (defaults to 1, must be > 0). */
  weight: number;
}

export interface StudentItemScore {
  studentId: string;
  questionId: string;
  marksEarned: number;
  maxMarks: number;
}

export interface CoLevelThresholds {
  /** % of students attaining target needed for Level 3 (default 70). */
  level3: number;
  /** % of students attaining target needed for Level 2 (default 60). */
  level2: number;
  /** % of students attaining target needed for Level 1 (default 50). */
  level1: number;
}

export interface CoAttainmentResult {
  coId: string;
  code: string;
  description: string;
  targetPercent: number;
  mappedQuestions: number;
  studentsEvaluated: number;
  studentsAttained: number;
  /** Share of evaluated students scoring >= targetPercent (0..100). */
  attainmentPercent: number | null;
  /** Mean CO score percentage across evaluated students (0..100). */
  averageScorePercent: number | null;
  /** NBA/NAAC 0..3 attainment level derived from attainmentPercent. */
  level: 0 | 1 | 2 | 3 | null;
  poMappings: Record<string, number>;
}

export interface PoAttainmentResult {
  poCode: string;
  /** Weighted attainment percent across mapped COs: sum(CO_att * level) / sum(level). */
  attainmentPercent: number | null;
  /** Weighted 0..3 level across mapped COs: sum(CO_level * level) / sum(level). */
  weightedLevel: number | null;
  mappedCos: Array<{ coCode: string; mappingLevel: number; coAttainmentPercent: number | null }>;
}

export interface CoPoAttainmentSummary {
  courseOutcomes: CoAttainmentResult[];
  programOutcomes: PoAttainmentResult[];
  thresholds: CoLevelThresholds;
}

const DEFAULT_THRESHOLDS: CoLevelThresholds = { level3: 70, level2: 60, level1: 50 };

function attainmentLevel(pct: number | null, thresholds: CoLevelThresholds): 0 | 1 | 2 | 3 | null {
  if (pct === null || !isFiniteNumber(pct)) return null;
  if (pct >= thresholds.level3) return 3;
  if (pct >= thresholds.level2) return 2;
  if (pct >= thresholds.level1) return 1;
  return 0;
}

/**
 * Computes direct Course Outcome (CO) attainment and mapped Program Outcome (PO) attainment.
 * Uses only positive finite weights and positive finite maxMarks.
 */
export function computeCoAttainment(input: {
  outcomes: CoOutcomeInput[];
  questionWeights: CoQuestionWeight[];
  studentItemScores: StudentItemScore[];
  thresholds?: Partial<CoLevelThresholds>;
}): CoPoAttainmentSummary {
  const thresholds: CoLevelThresholds = {
    level3: isFiniteNumber(input.thresholds?.level3) ? input.thresholds!.level3 : DEFAULT_THRESHOLDS.level3,
    level2: isFiniteNumber(input.thresholds?.level2) ? input.thresholds!.level2 : DEFAULT_THRESHOLDS.level2,
    level1: isFiniteNumber(input.thresholds?.level1) ? input.thresholds!.level1 : DEFAULT_THRESHOLDS.level1,
  };
  if (
    thresholds.level1 < 0 ||
    thresholds.level3 > 100 ||
    thresholds.level3 < thresholds.level2 ||
    thresholds.level2 < thresholds.level1
  ) {
    throw new RangeError('CO attainment thresholds must satisfy 0 <= level1 <= level2 <= level3 <= 100.');
  }

  // Index mappings by CO.
  const weightsByCo = new Map<string, Map<string, number>>();
  for (const qw of input.questionWeights) {
    if (!isFiniteNumber(qw.weight) || qw.weight <= 0) continue;
    let qMap = weightsByCo.get(qw.coId);
    if (!qMap) {
      qMap = new Map();
      weightsByCo.set(qw.coId, qMap);
    }
    qMap.set(qw.questionId, qw.weight);
  }

  // Group item scores by questionId for fast lookup.
  const scoresByQuestion = new Map<string, StudentItemScore[]>();
  for (const s of input.studentItemScores) {
    if (!isFiniteNumber(s.marksEarned) || !isFiniteNumber(s.maxMarks) || s.maxMarks <= 0) continue;
    const list = scoresByQuestion.get(s.questionId);
    if (list) list.push(s);
    else scoresByQuestion.set(s.questionId, [s]);
  }

  const courseOutcomes: CoAttainmentResult[] = input.outcomes.map((co) => {
    const target = isFiniteNumber(co.targetPercent) ? Math.max(0, Math.min(100, co.targetPercent)) : 60;
    const qMap = weightsByCo.get(co.id) ?? new Map<string, number>();
    const perStudent = new Map<string, { earned: number; possible: number }>();

    for (const [questionId, weight] of qMap.entries()) {
      const items = scoresByQuestion.get(questionId);
      if (!items) continue;
      for (const item of items) {
        const cur = perStudent.get(item.studentId) ?? { earned: 0, possible: 0 };
        cur.earned += Math.max(0, Math.min(item.maxMarks, item.marksEarned)) * weight;
        cur.possible += item.maxMarks * weight;
        perStudent.set(item.studentId, cur);
      }
    }

    const percents: number[] = [];
    let attained = 0;
    for (const totals of perStudent.values()) {
      if (totals.possible <= 0) continue;
      const pct = (totals.earned / totals.possible) * 100;
      percents.push(pct);
      if (pct >= target) attained++;
    }

    const evaluated = percents.length;
    const attainmentPercent = evaluated > 0 ? roundStat((attained / evaluated) * 100, 2) : null;
    const averageScorePercent = evaluated > 0
      ? roundStat(percents.reduce((s, p) => s + p, 0) / evaluated, 2)
      : null;

    return {
      coId: co.id,
      code: co.code,
      description: co.description ?? '',
      targetPercent: target,
      mappedQuestions: qMap.size,
      studentsEvaluated: evaluated,
      studentsAttained: attained,
      attainmentPercent,
      averageScorePercent,
      level: attainmentLevel(attainmentPercent, thresholds),
      poMappings: co.poMappings ?? {},
    };
  });

  // Aggregate PO attainment via weighted mean of mapped CO attainment levels/percentages.
  const poAgg = new Map<string, {
    weightSumPct: number;
    weightedPct: number;
    weightSumLvl: number;
    weightedLvl: number;
    mappedCos: PoAttainmentResult['mappedCos'];
  }>();

  for (const co of courseOutcomes) {
    for (const [rawCode, rawLevel] of Object.entries(co.poMappings)) {
      const poCode = rawCode.trim().toUpperCase();
      if (!poCode || !isFiniteNumber(rawLevel) || rawLevel <= 0) continue;
      const agg = poAgg.get(poCode) ?? {
        weightSumPct: 0,
        weightedPct: 0,
        weightSumLvl: 0,
        weightedLvl: 0,
        mappedCos: [],
      };
      agg.mappedCos.push({ coCode: co.code, mappingLevel: rawLevel, coAttainmentPercent: co.attainmentPercent });
      if (co.attainmentPercent !== null) {
        agg.weightedPct += co.attainmentPercent * rawLevel;
        agg.weightSumPct += rawLevel;
      }
      if (co.level !== null) {
        agg.weightedLvl += co.level * rawLevel;
        agg.weightSumLvl += rawLevel;
      }
      poAgg.set(poCode, agg);
    }
  }

  const programOutcomes: PoAttainmentResult[] = [...poAgg.entries()]
    .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))
    .map(([poCode, agg]) => ({
      poCode,
      attainmentPercent: agg.weightSumPct > 0 ? roundStat(agg.weightedPct / agg.weightSumPct, 2) : null,
      weightedLevel: agg.weightSumLvl > 0 ? roundStat(agg.weightedLvl / agg.weightSumLvl, 2) : null,
      mappedCos: agg.mappedCos,
    }));

  return { courseOutcomes, programOutcomes, thresholds };
}

export interface CiaComponentInput {
  label: string;
  weightPercent: number;
  maxMarks: number;
  assignmentIds?: string[];
}

export interface CiaComponentBreakdown {
  label: string;
  weightPercent: number;
  maxMarks: number;
  earnedMarks: number | null;
  weightedScore: number;
  percent: number | null;
}

export interface CiaTotalResult {
  components: CiaComponentBreakdown[];
  totalWeightedScore: number;
  configuredWeightPercent: number;
  normalizedPercent: number | null;
  weightsSumTo100: boolean;
}

/**
 * Computes weighted Continuous Internal Assessment (CIA) totals for a student.
 * Accepts earned marks keyed by component label. Clamps component ratios to [0, 1]
 * only when positive maxMarks is provided; missing/null marks contribute 0 to weighted score.
 */
export function computeCiaTotal(
  components: CiaComponentInput[],
  earnedByLabel: Record<string, number | null | undefined>,
  decimals = 2,
): CiaTotalResult {
  let totalWeightedScore = 0;
  let configuredWeightPercent = 0;

  const breakdown: CiaComponentBreakdown[] = components.map((comp) => {
    const weight = isFiniteNumber(comp.weightPercent) && comp.weightPercent >= 0 ? comp.weightPercent : 0;
    const maxMarks = isFiniteNumber(comp.maxMarks) && comp.maxMarks > 0 ? comp.maxMarks : 0;
    configuredWeightPercent += weight;

    const rawEarned = earnedByLabel[comp.label];
    const earned = isFiniteNumber(rawEarned) ? Math.max(0, rawEarned) : null;
    if (earned === null || maxMarks <= 0) {
      return {
        label: comp.label,
        weightPercent: roundStat(weight, decimals),
        maxMarks: roundStat(maxMarks, decimals),
        earnedMarks: earned !== null ? roundStat(earned, decimals) : null,
        weightedScore: 0,
        percent: null,
      };
    }

    const ratio = Math.min(1, earned / maxMarks);
    const weightedScore = ratio * weight;
    totalWeightedScore += weightedScore;

    return {
      label: comp.label,
      weightPercent: roundStat(weight, decimals),
      maxMarks: roundStat(maxMarks, decimals),
      earnedMarks: roundStat(earned, decimals),
      weightedScore: roundStat(weightedScore, decimals),
      percent: roundStat(ratio * 100, decimals),
    };
  });

  const roundedWeight = roundStat(configuredWeightPercent, decimals);
  const roundedTotal = roundStat(totalWeightedScore, decimals);
  const normalizedPercent = configuredWeightPercent > 0
    ? roundStat((totalWeightedScore / configuredWeightPercent) * 100, decimals)
    : null;

  return {
    components: breakdown,
    totalWeightedScore: roundedTotal,
    configuredWeightPercent: roundedWeight,
    normalizedPercent,
    weightsSumTo100: Math.abs(configuredWeightPercent - 100) < 0.01,
  };
}
