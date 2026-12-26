import {
  analyzeRegexSafety,
  canonicalizeEquation,
  CODING_CSV_TEMPLATE,
  evaluateCircuitTruthTable,
  evaluateSafeMath,
  evaluateSpreadsheetCell,
  EXTENDED_QUESTION_TYPE_REGISTRY,
  EXTENDED_QUESTION_TYPES,
  generateParametricVariant,
  getExtendedCatalog,
  parseCodingCsv,
  runRegexTestSuite,
  scoreExtendedQuestion,
  stripExtendedSpecForStudent,
  toCanonicalFibMetadata,
  validateExtendedSpec,
} from '../questionTypes';

describe('W4 extended question types registry', () => {
  test('registers all 28 extended types and keeps every type publishable: false', () => {
    expect(EXTENDED_QUESTION_TYPES.length).toBe(28);
    const catalog = getExtendedCatalog();
    expect(catalog.length).toBe(28);
    for (const item of catalog) {
      expect(item.publishable).toBe(false);
      expect(item.requiresExternalRuntime).toBe(false);
      const spec = EXTENDED_QUESTION_TYPE_REGISTRY[item.type];
      const defCheck = spec.validateDefinition(spec.sampleDefinition, spec.sampleAnswerKey);
      expect(defCheck.valid).toBe(true);
      const ansCheck = spec.validateAnswer(spec.sampleStudentAnswer, spec.sampleDefinition);
      expect(ansCheck.valid).toBe(true);
      const score = spec.scoreAnswer(spec.sampleDefinition, spec.sampleAnswerKey, spec.sampleStudentAnswer, 4, 1);
      expect(score.attempted).toBe(true);
      expect(score.maxMarks).toBe(4);
    }
  });

  test('stripExtendedSpecForStudent removes answer_key, rubric_spec, and parametric_template', () => {
    const stripped = stripExtendedSpecForStudent({
      id: 'spec-1',
      extended_type: 'image_hotspot',
      publishable: true, // forced false
      definition: { prompt: 'Click CPU', imageUrl: 'javascript:alert(1)', secret: 'hidden' },
      answer_key: { targets: [{ id: 'cpu', shape: 'circle', cx: 0.5, cy: 0.5, r: 0.1 }] },
      rubric_spec: { notes: 'internal' },
      parametric_template: { promptTemplate: '{{a}}', variables: [] },
    });
    expect(stripped.publishable).toBe(false);
    expect('answer_key' in stripped).toBe(false);
    expect('rubric_spec' in stripped).toBe(false);
    expect('parametric_template' in stripped).toBe(false);
    expect(stripped.definition.imageUrl).toBe(''); // rejects javascript: URL
  });

  test('objective types support negative marks and partial credit accurately', () => {
    const ynWrong = scoreExtendedQuestion('yes_no', { prompt: 'Q' }, { correct: 'yes' }, { value: 'no' }, 2, 0.5);
    expect(ynWrong.isCorrect).toBe(false);
    expect(ynWrong.marksAwarded).toBe(-0.5);

    const matchPartial = scoreExtendedQuestion(
      'matching',
      { prompt: 'Q', left: [{ id: 'l1' }, { id: 'l2' }], right: [{ id: 'r1' }, { id: 'r2' }], partialCredit: true },
      { pairs: { l1: 'r1', l2: 'r2' } },
      { pairs: { l1: 'r1', l2: 'r1' } },
      4
    );
    expect(matchPartial.marksAwarded).toBe(2);
    expect(matchPartial.isCorrect).toBe(false);

    const orderPairwise = scoreExtendedQuestion(
      'ordering',
      { prompt: 'Q', items: [{ id: 'a' }, { id: 'b' }, { id: 'c' }], scoringMode: 'pairwise' },
      { order: ['a', 'b', 'c'] },
      { order: ['a', 'c', 'b'] },
      3
    );
    expect(orderPairwise.marksAwarded).toBe(2); // 2 of 3 pairs concordant

    const oneWordRejectSpace = validateExtendedSpec('one_word', { prompt: 'Q' }, { accepted: ['atom'] });
    expect(oneWordRejectSpace.valid).toBe(true);
    const spaceAns = EXTENDED_QUESTION_TYPE_REGISTRY.one_word.validateAnswer({ word: 'two words' }, { strictSingleWord: true });
    expect(spaceAns.valid).toBe(false);

    const fibMeta = toCanonicalFibMetadata({ blanks: { b1: { accepted: ['stack', 'lifo'] } } });
    expect(fibMeta.convertible).toBe(true);
    expect(fibMeta.text_answers).toEqual(['stack', 'lifo']);
  });

  test('short_answer keyword scorer, long_answer pending, diagram SVG XSS guard', () => {
    const shortRes = scoreExtendedQuestion(
      'short_answer',
      { prompt: 'Define stack' },
      { keywords: [{ term: 'lifo', weight: 1 }, { term: 'push', weight: 1 }, { term: 'pop', weight: 1 }] },
      { text: 'A stack is LIFO and supports push.' },
      3
    );
    expect(shortRes.marksAwarded).toBe(2);

    const longRes = scoreExtendedQuestion('long_answer', { prompt: 'Essay' }, {}, { text: 'Long answer body' }, 10);
    expect(longRes.pending).toBe(true);
    expect(longRes.marksAwarded).toBe(0);

    const badSvg = EXTENDED_QUESTION_TYPE_REGISTRY.diagram_drawing.validateAnswer({
      elements: [{ type: 'path', d: 'M 0 0; alert(1)' }],
    });
    expect(badSvg.valid).toBe(false);
  });

  test('interactive scorers: hotspot polygon, equation editor, circuit truth table, spreadsheet, graph', () => {
    const polyHit = scoreExtendedQuestion(
      'image_hotspot',
      { prompt: 'Click box', imageUrl: '/img.svg', partialCredit: false },
      {
        targets: [
          {
            id: 'box',
            shape: 'polygon',
            points: [
              { x: 0.2, y: 0.2 },
              { x: 0.8, y: 0.2 },
              { x: 0.8, y: 0.8 },
              { x: 0.2, y: 0.8 },
            ],
          },
        ],
      },
      { points: [{ x: 0.5, y: 0.5 }] },
      5
    );
    expect(polyHit.isCorrect).toBe(true);
    expect(polyHit.marksAwarded).toBe(5);

    expect(canonicalizeEquation('\\frac{2x}{4}')).toBe('((2*x)/(4))');
    const eqOk = scoreExtendedQuestion(
      'equation_editor',
      { prompt: 'Expand', variables: ['x'] },
      { expected: 'x^2 + 2*x + 1', variables: ['x'] },
      { latex: '(x + 1)^2' },
      4
    );
    expect(eqOk.isCorrect).toBe(true);

    const table = evaluateCircuitTruthTable(
      [
        { id: 'nA', type: 'NOT', inputs: ['A'] },
        { id: 'nB', type: 'NOT', inputs: ['B'] },
        { id: 't1', type: 'AND', inputs: ['A', 'nB'] },
        { id: 't2', type: 'AND', inputs: ['nA', 'B'] },
        { id: 'out', type: 'OR', inputs: ['t1', 't2'] },
      ],
      ['A', 'B'],
      'out'
    );
    expect(table.ok).toBe(true);
    expect(table.table?.map((r) => r.output)).toEqual([0, 1, 1, 0]);

    const cycle = evaluateCircuitTruthTable([{ id: 'a', type: 'NOT', inputs: ['a'] }], ['A'], 'a');
    expect(cycle.ok).toBe(false);

    const sheet = evaluateSpreadsheetCell(
      { A1: 10, A2: 20, A3: 30, B1: '=SUM(A1:A3)', B2: '=IF(B1>=60,"PASS","FAIL")' },
      'B2'
    );
    expect(sheet.ok).toBe(true);
    expect(sheet.value).toBe('PASS');

    // Locked cells cannot be overwritten by student
    const sheetScore = scoreExtendedQuestion(
      'spreadsheet_task',
      { prompt: 'Sum', initialCells: { A1: 10, A2: 20 }, lockedCells: ['A1', 'A2'] },
      { expectations: { B1: { expectedValue: 30, requireFormula: true } } },
      { cells: { A1: 999, B1: '=A1+A2' } },
      4
    );
    expect(sheetScore.isCorrect).toBe(true);
    expect(sheetScore.marksAwarded).toBe(4);
  });
});

describe('W4 safeMath, ReDoS regex checker, parametric generator, and coding CSV', () => {
  test('evaluateSafeMath evaluates expressions accurately and blocks unsafe tokens', () => {
    expect(evaluateSafeMath('2 + 3 * (4^2 - 6)').value).toBe(32);
    expect(evaluateSafeMath('gcd(12, 18) + lcm(4, 6)').value).toBe(18);
    expect(evaluateSafeMath('1 / 0').ok).toBe(false);
    expect(evaluateSafeMath('process.exit(1)').ok).toBe(false);
    expect(evaluateSafeMath('2^99999').ok).toBe(false);
  });

  test('analyzeRegexSafety rejects catastrophic backtracking and runs valid suites', () => {
    expect(analyzeRegexSafety('(a+)+$').safe).toBe(false);
    expect(analyzeRegexSafety('(a*)*').safe).toBe(false);
    expect(analyzeRegexSafety('(\\w+)+').safe).toBe(false);
    expect(analyzeRegexSafety('(a|aa)+').safe).toBe(false);
    expect(analyzeRegexSafety('([a-z])\\1+').safe).toBe(false);
    expect(analyzeRegexSafety('a{500}').safe).toBe(false);
    expect(analyzeRegexSafety('^[a-z0-9_]+@[a-z0-9.-]+\\.[a-z]{2,}$', 'i').safe).toBe(true);

    const suite = runRegexTestSuite('^[6-9][0-9]{9}$', '', [
      { input: '9876543210', shouldMatch: true, fullMatch: true },
      { input: '1234567890', shouldMatch: false, fullMatch: true },
    ]);
    expect(suite.allPassed).toBe(true);
    expect(suite.passedCount).toBe(2);
  });

  test('generateParametricVariant is deterministic and enforces constraints without eval', () => {
    const tpl = {
      promptTemplate: 'Compute the area of a rectangle of width {{w}} and height {{h}} (perimeter = {{= 2*(w+h)}}).',
      variables: [
        { name: 'w', kind: 'int' as const, min: 3, max: 12 },
        { name: 'h', kind: 'int' as const, min: 3, max: 12 },
      ],
      derived: [{ name: 'area', expr: 'w * h' }],
      constraints: ['w != h'],
      answerExpr: 'area',
    };
    const v1 = generateParametricVariant(tpl, 'attempt-abc-1');
    const v2 = generateParametricVariant(tpl, 'attempt-abc-1');
    expect(v1.ok).toBe(true);
    expect(v1).toEqual(v2);
    expect(v1.variables.w).not.toBe(v1.variables.h);
    expect(v1.resolvedKey.nat_answer).toBe(Number(v1.variables.w) * Number(v1.variables.h));
  });

  test('parseCodingCsv validates starter CSV template and catches bad inputs', () => {
    const ok = parseCodingCsv(CODING_CSV_TEMPLATE);
    expect(ok.errors).toEqual([]);
    expect(ok.questions.length).toBe(1);
    expect(ok.questions[0].starterCode.python).toBeTruthy();
    expect(ok.questions[0].testCases.length).toBe(3);

    const bad = parseCodingCsv('title,question,starter_python,sample_tests_json\n"Bad","No tests","print(1)","[]"');
    expect(bad.errors.length).toBeGreaterThan(0);
  });
});
