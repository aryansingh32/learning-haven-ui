import {
  ALL_QUESTION_TYPES,
  CSV_IMPORT_TYPES,
  MODULE_MANIFESTS,
  PRACTICE_SERIES_TYPES,
  QUESTION_TYPE_REGISTRY,
  csvCell,
  getModuleDescriptor,
  getQuestionTypeSpec,
  isPublishableQuestionType,
  scoreAttempt,
  scoreQuestion,
  stripQuestionForStudent,
  toCsv,
} from '../index';

describe('question-type registry & module manifests', () => {
  it('registers all 7 current question types with consistent capabilities', () => {
    expect(ALL_QUESTION_TYPES.sort()).toEqual(['coding', 'descriptive', 'fib', 'mcq', 'msq', 'nat', 'tf']);
    expect(PRACTICE_SERIES_TYPES.sort()).toEqual(['mcq', 'msq', 'nat', 'tf']);
    expect(CSV_IMPORT_TYPES.sort()).toEqual(['descriptive', 'fib', 'mcq', 'msq', 'nat', 'tf']);
    expect(isPublishableQuestionType('mcq')).toBe(true);
    expect(isPublishableQuestionType('unknown_type')).toBe(false);
    expect(getQuestionTypeSpec('coding')?.supportsManualMarking).toBe(false);
    expect(QUESTION_TYPE_REGISTRY.msq.supportsPartialCredit).toBe(false);
    expect(QUESTION_TYPE_REGISTRY.msq.supportsNegativeMarks).toBe(false);
    expect(QUESTION_TYPE_REGISTRY.nat.supportsNegativeMarks).toBe(false);
  });

  it('strips answer keys, rubrics, explanations, and judge configs from student views', () => {
    const clean = stripQuestionForStudent({
      id: 'q1',
      body: 'Q?',
      correct_options: ['a'],
      nat_answer: 42,
      nat_tolerance: 0.1,
      text_answers: ['yes'],
      rubric: 'secret rubric',
      explanation: 'secret',
      judge_config: { compare: 'exact' },
    });
    expect(clean).toEqual({ id: 'q1', body: 'Q?' });
  });

  it('defines always-on core modules and unique flags across manifests', () => {
    expect(getModuleDescriptor('core-tenancy')?.alwaysOn).toBe(true);
    expect(getModuleDescriptor('exam-delivery')?.alwaysOn).toBe(true);
    expect(getModuleDescriptor('compliance')?.alwaysOn).toBe(true);
    const flags = MODULE_MANIFESTS.map((m) => m.featureFlag).filter(Boolean);
    expect(new Set(flags).size).toBe(flags.length);
  });
});

describe('scoring edge cases (S2 fixes)', () => {
  it('handles floating-point tolerance, null nat_answer, dedup msq, negative_marks<=0, -0, NaN, and unknown types', () => {
    expect(scoreQuestion(
      { id: 'n1', question_type: 'nat', correct_options: null, nat_answer: 1.1, nat_tolerance: 0.2, marks: 2, negative_marks: 0 },
      { question_id: 'n1', status: 'answered', selected_options: null, nat_value: 1.3 },
    ).isCorrect).toBe(true);

    expect(scoreQuestion(
      { id: 'n2', question_type: 'nat', correct_options: null, nat_answer: null, nat_tolerance: 0, marks: 2, negative_marks: 0 },
      { question_id: 'n2', status: 'answered', selected_options: null, nat_value: 0 },
    ).isCorrect).toBe(false);

    expect(scoreQuestion(
      { id: 'm1', question_type: 'msq', correct_options: ['a', 'b'], nat_answer: null, nat_tolerance: 0, marks: 2, negative_marks: 0 },
      { question_id: 'm1', status: 'answered', selected_options: ['a', 'a', 'b'], nat_value: null },
    ).isCorrect).toBe(true);

    const zeroNeg = scoreQuestion(
      { id: 'q0', question_type: 'mcq', correct_options: ['a'], nat_answer: null, nat_tolerance: 0, marks: 1, negative_marks: 0 },
      { question_id: 'q0', status: 'answered', selected_options: ['b'], nat_value: null },
    );
    expect(Object.is(zeroNeg.marksAwarded, -0)).toBe(false);
    expect(zeroNeg.marksAwarded).toBe(0);

    const negIgnored = scoreQuestion(
      { id: 'qneg', question_type: 'mcq', correct_options: ['a'], nat_answer: null, nat_tolerance: 0, marks: 1, negative_marks: -5 },
      { question_id: 'qneg', status: 'answered', selected_options: ['b'], nat_value: null },
    );
    expect(negIgnored.marksAwarded).toBe(0);

    const unknown = scoreQuestion(
      { id: 'u1', question_type: 'future_type' as never, correct_options: null, nat_answer: null, nat_tolerance: 0, marks: 3, negative_marks: 0 },
      { question_id: 'u1', status: 'answered', selected_options: ['a'], nat_value: null },
    );
    expect(unknown.marksAwarded).toBe(0);
    expect(unknown.isCorrect).toBe(false);

    const unknownNat = scoreQuestion(
      { id: 'u2', question_type: 'future_type' as never, correct_options: null, nat_answer: null, nat_tolerance: 0, marks: 3, negative_marks: 0 },
      { question_id: 'u2', status: 'answered', selected_options: null, nat_value: 0 },
    );
    expect(unknownNat.marksAwarded).toBe(0);

    const sum = scoreAttempt(
      [
        { id: 'a', question_type: 'mcq', correct_options: ['a'], nat_answer: null, nat_tolerance: 0, marks: 1, negative_marks: 0.33 },
        { id: 'b', question_type: 'mcq', correct_options: ['a'], nat_answer: null, nat_tolerance: 0, marks: 1, negative_marks: 0.33 },
        { id: 'c', question_type: 'mcq', correct_options: ['a'], nat_answer: null, nat_tolerance: 0, marks: 1, negative_marks: 0.33 },
      ],
      [
        { question_id: 'a', status: 'answered', selected_options: ['b'], nat_value: null },
        { question_id: 'b', status: 'answered', selected_options: ['b'], nat_value: null },
        { question_id: 'c', status: 'answered', selected_options: ['b'], nat_value: null },
      ],
    );
    expect(sum.totalScore).toBe(-0.99);
  });
});

describe('canonical CSV escaping', () => {
  it('neutralizes formula injection while preserving pure negative numbers', () => {
    expect(csvCell('=SUM(A1:A2)')).toBe('"\'=SUM(A1:A2)"');
    expect(csvCell('-cmd')).toBe('"\'-cmd"');
    expect(csvCell(-0.5)).toBe('"-0.5"');
    expect(csvCell('-12.25')).toBe('"-12.25"');
    expect(csvCell('a, "b"')).toBe('"a, ""b"""');
    expect(toCsv(['Name', 'Score'], [['+Alice', -0.5]])).toBe('"Name","Score"\r\n"\'+Alice","-0.5"');
  });
});
