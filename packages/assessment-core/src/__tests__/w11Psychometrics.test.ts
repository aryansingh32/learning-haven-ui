import {
  averageResponseTime,
  computeCiaTotal,
  computeCoAttainment,
  cronbachAlpha,
  difficultyIndex,
  discriminationIndex,
  distractorAnalysis,
  facilityIndex,
  kr20,
  omissionRate,
  pearsonCorrelation,
  pointBiserialCorrelation,
} from '../psychometricsV2';

describe('psychometricsV2 item statistics', () => {
  test('difficultyIndex handles valid, clamped, and invalid inputs', () => {
    expect(difficultyIndex(6, 10)).toBe(0.6);
    expect(difficultyIndex(0, 10)).toBe(0);
    expect(difficultyIndex(12, 10)).toBe(1);
    expect(difficultyIndex(5, 0)).toBeNull();
    expect(difficultyIndex(NaN, 10)).toBeNull();
    expect(difficultyIndex(5, Infinity)).toBeNull();
  });

  test('facilityIndex handles partial-credit ratios and guards', () => {
    expect(facilityIndex(3.5, 5)).toBe(0.7);
    expect(facilityIndex(6, 5)).toBe(1);
    expect(facilityIndex(-1, 5)).toBe(0);
    expect(facilityIndex(2, 0)).toBeNull();
    expect(facilityIndex(NaN, 5)).toBeNull();
  });

  test('discriminationIndex compares upper 27% vs lower 27% cleanly', () => {
    // 10 students -> k = round(2.7) = 3 top, 3 bottom
    const records = [
      { score: 1, totalPercent: 98 },
      { score: 1, totalPercent: 92 },
      { score: 1, totalPercent: 85 },
      { score: 1, totalPercent: 70 },
      { score: 0, totalPercent: 60 },
      { score: 1, totalPercent: 55 },
      { score: 0, totalPercent: 45 },
      { score: 0, totalPercent: 30 },
      { score: 0, totalPercent: 20 },
      { score: 0, totalPercent: 10 },
    ];
    expect(discriminationIndex(records)).toBe(1);

    // Inverted item where weak students get it right
    const inverted = records.map((r) => ({ ...r, score: r.totalPercent > 50 ? 0 : 1 }));
    expect(discriminationIndex(inverted)).toBe(-1);

    // Partial-credit normalization via maxScore
    const partial = [
      { score: 4, maxScore: 4, totalPercent: 95 },
      { score: 3, maxScore: 4, totalPercent: 80 },
      { score: 1, maxScore: 4, totalPercent: 40 },
      { score: 0, maxScore: 4, totalPercent: 15 },
    ];
    expect(discriminationIndex(partial)).toBe(1);

    // Fewer than 4 valid entries returns null
    expect(discriminationIndex(records.slice(0, 3))).toBeNull();
    expect(discriminationIndex([
      { score: NaN, totalPercent: 90 },
      { score: 1, totalPercent: Infinity },
      { score: 0, totalPercent: 20 },
    ])).toBeNull();
  });

  test('pointBiserialCorrelation handles valid correlation and zero variance', () => {
    const perfect = [
      { itemScore: 0, totalScore: 10 },
      { itemScore: 0, totalScore: 20 },
      { itemScore: 1, totalScore: 80 },
      { itemScore: 1, totalScore: 90 },
    ];
    const r = pointBiserialCorrelation(perfect);
    expect(r).not.toBeNull();
    expect(r!).toBeGreaterThan(0.95);

    // Constant item score -> zero variance -> null
    expect(pointBiserialCorrelation([
      { itemScore: 1, totalScore: 10 },
      { itemScore: 1, totalScore: 50 },
      { itemScore: 1, totalScore: 90 },
    ])).toBeNull();

    // n < 2 -> null
    expect(pointBiserialCorrelation([{ itemScore: 1, totalScore: 10 }])).toBeNull();
  });

  test('distractorAnalysis computes shares, upper/lower rates, and non-functioning flags', () => {
    const options = [
      { id: 'A', isCorrect: true },
      { id: 'B', isCorrect: false },
      { id: 'C', isCorrect: false },
    ];
    const responses = [
      { selectedOptionIds: ['A'], totalPercent: 95 },
      { selectedOptionIds: ['A'], totalPercent: 90 },
      { selectedOptionIds: ['A'], totalPercent: 85 },
      { selectedOptionIds: ['A'], totalPercent: 75 },
      { selectedOptionIds: ['A'], totalPercent: 70 },
      { selectedOptionIds: ['B'], totalPercent: 55 },
      { selectedOptionIds: ['B'], totalPercent: 45 },
      { selectedOptionIds: ['B'], totalPercent: 35 },
      { selectedOptionIds: ['B'], totalPercent: 25 },
      { selectedOptionIds: ['B'], totalPercent: 15 },
    ];
    const stats = distractorAnalysis(options, responses);
    expect(stats[0]).toMatchObject({ optionId: 'A', isCorrect: true, count: 5, share: 0.5, upperRate: 1, lowerRate: 0, isNonFunctioning: false });
    expect(stats[1]).toMatchObject({ optionId: 'B', isCorrect: false, count: 5, share: 0.5, upperRate: 0, lowerRate: 1, isNonFunctioning: false });
    expect(stats[2]).toMatchObject({ optionId: 'C', isCorrect: false, count: 0, share: 0, isNonFunctioning: true });
  });

  test('omissionRate and averageResponseTime ignore bad values', () => {
    expect(omissionRate(7, 10)).toBe(0.3);
    expect(omissionRate(10, 10)).toBe(0);
    expect(omissionRate(5, 0)).toBeNull();

    expect(averageResponseTime([10, 20, 30, 40, null, undefined, -5, NaN, Infinity])).toEqual({
      count: 4,
      mean: 25,
      median: 25,
      min: 10,
      max: 40,
    });
    expect(averageResponseTime([null, NaN, -1])).toEqual({
      count: 0,
      mean: null,
      median: null,
      min: null,
      max: null,
    });
  });
});

describe('psychometricsV2 reliability and correlation', () => {
  test('kr20 computes internal consistency for binary matrix and rejects invalid inputs', () => {
    // Perfectly consistent binary test: high scorers get all 1s, low scorers get all 0s
    const matrix = [
      [1, 1, 1, 1],
      [1, 1, 1, 1],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ];
    expect(kr20(matrix)).toBe(1);

    // Textbook mixed binary matrix
    const mixed = [
      [1, 1, 1, 1],
      [1, 1, 1, 0],
      [1, 1, 0, 0],
      [1, 0, 0, 0],
      [0, 0, 0, 0],
    ];
    const k = kr20(mixed);
    expect(k).not.toBeNull();
    expect(k!).toBeGreaterThan(0.6);
    expect(k!).toBeLessThanOrEqual(1);

    // Guards: n < 2, k < 2, non-binary, zero variance, NaN
    expect(kr20([[1, 0]])).toBeNull();
    expect(kr20([[1], [0]])).toBeNull();
    expect(kr20([[2, 0], [0, 1]])).toBeNull();
    expect(kr20([[1, 1], [1, 1]])).toBeNull();
    expect(kr20([[1, NaN], [0, 1]])).toBeNull();
  });

  test('cronbachAlpha handles partial-credit matrices and matches KR-20 on binary data', () => {
    const partial = [
      [10, 9, 10],
      [8, 7, 8],
      [5, 5, 6],
      [2, 3, 2],
    ];
    const alpha = cronbachAlpha(partial);
    expect(alpha).not.toBeNull();
    expect(alpha!).toBeGreaterThan(0.95);

    const binary = [
      [1, 1, 1, 1],
      [1, 1, 1, 0],
      [1, 1, 0, 0],
      [1, 0, 0, 0],
      [0, 0, 0, 0],
    ];
    expect(cronbachAlpha(binary)).toBeCloseTo(kr20(binary)!, 4);

    expect(cronbachAlpha([[1, 2]])).toBeNull();
    expect(cronbachAlpha([[1], [2]])).toBeNull();
    expect(cronbachAlpha([[3, 3], [3, 3]])).toBeNull();
    expect(cronbachAlpha([[1, Infinity], [2, 3]])).toBeNull();
  });

  test('pearsonCorrelation computes attendance-score r safely', () => {
    const positive = [
      { x: 50, y: 40 },
      { x: 60, y: 50 },
      { x: 70, y: 60 },
      { x: 80, y: 70 },
      { x: 90, y: 80 },
    ];
    expect(pearsonCorrelation(positive)).toBe(1);

    const negative = positive.map((p) => ({ x: p.x, y: 100 - p.y }));
    expect(pearsonCorrelation(negative)).toBe(-1);

    // Zero variance and n < 2
    expect(pearsonCorrelation([{ x: 80, y: 50 }, { x: 80, y: 90 }])).toBeNull();
    expect(pearsonCorrelation([{ x: 80, y: 50 }])).toBeNull();
    expect(pearsonCorrelation([{ x: NaN, y: 50 }, { x: 80, y: 70 }])).toBeNull();
  });
});

describe('psychometricsV2 CO/PO attainment and CIA totals', () => {
  test('computeCoAttainment rolls up CO targets and weighted PO levels', () => {
    const res = computeCoAttainment({
      outcomes: [
        { id: 'co1', code: 'CO1', description: 'Trees & graphs', targetPercent: 60, poMappings: { PO1: 3, PO2: 2 } },
        { id: 'co2', code: 'CO2', description: 'DP optimization', targetPercent: 60, poMappings: { PO1: 1, PO3: 3 } },
      ],
      questionWeights: [
        { questionId: 'q1', coId: 'co1', weight: 1 },
        { questionId: 'q2', coId: 'co2', weight: 2 },
      ],
      studentItemScores: [
        { studentId: 's1', questionId: 'q1', marksEarned: 8, maxMarks: 10 },
        { studentId: 's2', questionId: 'q1', marksEarned: 7, maxMarks: 10 },
        { studentId: 's3', questionId: 'q1', marksEarned: 6, maxMarks: 10 },
        { studentId: 's4', questionId: 'q1', marksEarned: 4, maxMarks: 10 },
        { studentId: 's1', questionId: 'q2', marksEarned: 9, maxMarks: 10 },
        { studentId: 's2', questionId: 'q2', marksEarned: 5, maxMarks: 10 },
        { studentId: 's3', questionId: 'q2', marksEarned: 4, maxMarks: 10 },
        { studentId: 's4', questionId: 'q2', marksEarned: 2, maxMarks: 10 },
      ],
    });

    const co1 = res.courseOutcomes.find((c) => c.code === 'CO1')!;
    const co2 = res.courseOutcomes.find((c) => c.code === 'CO2')!;
    expect(co1.attainmentPercent).toBe(75);
    expect(co1.level).toBe(3);
    expect(co2.attainmentPercent).toBe(25);
    expect(co2.level).toBe(0);

    const po1 = res.programOutcomes.find((p) => p.poCode === 'PO1')!;
    // (75*3 + 25*1) / 4 = 62.5
    expect(po1.attainmentPercent).toBe(62.5);
    // (3*3 + 0*1) / 4 = 2.25
    expect(po1.weightedLevel).toBe(2.25);

    const po3 = res.programOutcomes.find((p) => p.poCode === 'PO3')!;
    expect(po3.attainmentPercent).toBe(25);
    expect(po3.weightedLevel).toBe(0);
  });

  test('computeCiaTotal weights components accurately and flags non-100 sums', () => {
    const balanced = computeCiaTotal(
      [
        { label: 'Internal 1', weightPercent: 30, maxMarks: 50 },
        { label: 'Internal 2', weightPercent: 30, maxMarks: 50 },
        { label: 'Lab', weightPercent: 40, maxMarks: 25 },
      ],
      { 'Internal 1': 40, 'Internal 2': 25, Lab: 20 },
    );
    expect(balanced.weightsSumTo100).toBe(true);
    // 24 + 15 + 32 = 71
    expect(balanced.totalWeightedScore).toBe(71);
    expect(balanced.normalizedPercent).toBe(71);

    const partialScheme = computeCiaTotal(
      [
        { label: 'Quiz', weightPercent: 20, maxMarks: 20 },
        { label: 'Midterm', weightPercent: 30, maxMarks: 50 },
      ],
      { Quiz: 18, Midterm: null },
    );
    expect(partialScheme.weightsSumTo100).toBe(false);
    expect(partialScheme.configuredWeightPercent).toBe(50);
    expect(partialScheme.totalWeightedScore).toBe(18);
    expect(partialScheme.normalizedPercent).toBe(36);
  });
});
