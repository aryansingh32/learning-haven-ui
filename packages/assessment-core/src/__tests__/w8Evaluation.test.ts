import {
  buildDeterministicRubricTemplate,
  calculateRubricTotal,
  estimateCodeComplexity,
  parseBulkGradesCsv,
  scoreQuestionV2,
  validateFileMetadata,
  validateSqlMetadata,
} from '../evaluationV2';

describe('W8 Evaluation Engine v2 (pure)', () => {
  describe('scoreQuestionV2 MSQ opt-in modes', () => {
    const q = {
      id: 'q-msq',
      question_type: 'msq' as const,
      correct_options: ['a', 'b'],
      nat_answer: null,
      nat_tolerance: 0,
      marks: 4,
      negative_marks: 1,
    };

    it('defaults to exact matching like scoring.ts', () => {
      const partial = scoreQuestionV2(q, {
        question_id: 'q-msq',
        status: 'answered',
        selected_options: ['a'],
        nat_value: null,
      });
      expect(partial.marksAwarded).toBe(0);
      expect(partial.isCorrect).toBe(false);
    });

    it('supports partial_proportional without penalty when no wrong option is picked', () => {
      const partial = scoreQuestionV2(
        q,
        { question_id: 'q-msq', status: 'answered', selected_options: ['a'], nat_value: null },
        { msqMode: 'partial_proportional' }
      );
      expect(partial.marksAwarded).toBe(2);
      expect(partial.breakdown?.correctSelected).toBe(1);

      const withWrong = scoreQuestionV2(
        q,
        { question_id: 'q-msq', status: 'answered', selected_options: ['a', 'c'], nat_value: null },
        { msqMode: 'partial_proportional' }
      );
      expect(withWrong.marksAwarded).toBe(0);
    });

    it('supports proportional_minus_wrong and avoids -0 or NaN', () => {
      const res = scoreQuestionV2(
        q,
        { question_id: 'q-msq', status: 'answered', selected_options: ['a', 'c'], nat_value: null },
        { msqMode: 'proportional_minus_wrong', msqWrongPenalty: 1 }
      );
      expect(res.marksAwarded).toBe(1);
      expect(res.breakdown?.penaltyApplied).toBe(1);

      const zeroCheck = scoreQuestionV2(
        q,
        { question_id: 'q-msq', status: 'answered', selected_options: ['a', 'c', 'd'], nat_value: null },
        { msqMode: 'proportional_minus_wrong', msqWrongPenalty: 1 }
      );
      expect(Object.is(zeroCheck.marksAwarded, -0)).toBe(false);
      expect(zeroCheck.marksAwarded).toBe(0);
    });

    it('supports all_or_nothing_neg', () => {
      const wrong = scoreQuestionV2(
        q,
        { question_id: 'q-msq', status: 'answered', selected_options: ['a'], nat_value: null },
        { msqMode: 'all_or_nothing_neg', msqWrongPenalty: 2 }
      );
      expect(wrong.marksAwarded).toBe(-2);
    });
  });

  describe('NAT opt-in negative marking & invalid inputs', () => {
    const natQ = {
      id: 'q-nat',
      question_type: 'nat' as const,
      correct_options: null,
      nat_answer: 3.14,
      nat_tolerance: 0.02,
      marks: 4,
      negative_marks: 1,
    };

    it('awards 0 by default when wrong, and negative marks only when opted in', () => {
      const def = scoreQuestionV2(natQ, {
        question_id: 'q-nat',
        status: 'answered',
        selected_options: null,
        nat_value: 2.0,
      });
      expect(def.marksAwarded).toBe(0);

      const optIn = scoreQuestionV2(
        natQ,
        { question_id: 'q-nat', status: 'answered', selected_options: null, nat_value: 2.0 },
        { natNegativeEnabled: true, natNegativeMarks: 1.5 }
      );
      expect(optIn.marksAwarded).toBe(-1.5);
    });

    it('handles NaN / Infinity safely without emitting NaN or Infinity', () => {
      for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
        const res = scoreQuestionV2(
          natQ,
          { question_id: 'q-nat', status: 'answered', selected_options: null, nat_value: bad },
          { natNegativeEnabled: true }
        );
        expect(Number.isFinite(res.marksAwarded)).toBe(true);
        expect(res.attempted).toBe(false);
        expect(res.marksAwarded).toBe(0);
      }
    });
  });

  describe('FIB case-insensitive & keyword scoring', () => {
    it('matches FIB case-insensitively by default', () => {
      const q = {
        id: 'q-fib',
        question_type: 'fib' as const,
        correct_options: null,
        nat_answer: null,
        nat_tolerance: 0,
        marks: 2,
        negative_marks: 0,
        text_answers: ['Binary Search Tree'],
      };
      const res = scoreQuestionV2(q, {
        question_id: 'q-fib',
        status: 'answered',
        selected_options: null,
        nat_value: null,
        text_value: '  binary   search tree. ',
      });
      expect(res.isCorrect).toBe(true);
      expect(res.marksAwarded).toBe(2);
    });

    it('scores short_answer using weighted keywords and minHits', () => {
      const q = {
        id: 'q-sa',
        question_type: 'short_answer' as const,
        correct_options: null,
        nat_answer: null,
        nat_tolerance: 0,
        marks: 10,
        negative_marks: 0,
      };
      const rule = {
        keywordRules: {
          keywords: [
            { term: 'consistency', weight: 2 },
            { term: 'availability', weight: 1 },
            { term: 'partition', weight: 1 },
          ],
          minHits: 2,
          partialCredit: true,
        },
      };
      const belowMin = scoreQuestionV2(
        q,
        { question_id: 'q-sa', status: 'answered', selected_options: null, nat_value: null, text_value: 'Only consistency mentioned.' },
        rule
      );
      expect(belowMin.marksAwarded).toBe(0);

      const partial = scoreQuestionV2(
        q,
        { question_id: 'q-sa', status: 'answered', selected_options: null, nat_value: null, text_value: 'Trade-off between consistency and availability.' },
        rule
      );
      expect(partial.marksAwarded).toBe(7.5);
      expect(partial.breakdown?.matchedKeywords).toEqual(['consistency', 'availability']);
    });
  });

  describe('SQL & File metadata validators', () => {
    it('flags forbidden SQL keywords and keeps executionSupported false', () => {
      const res = validateSqlMetadata(
        { dialect: 'postgresql', queryText: 'DROP TABLE students;' },
        { allowedDialects: ['postgresql'], requiredKeywords: ['SELECT'], forbiddenKeywords: ['DROP'] }
      );
      expect(res.valid).toBe(false);
      expect(res.executionSupported).toBe(false);
      expect(res.blocker).toBe('EXT-SANDBOXES');
    });

    it('validates file metadata and blocks path traversal', () => {
      const bad = validateFileMetadata(
        { name: '../evil.exe', mimeType: 'application/octet-stream', sizeBytes: 100 },
        { allowedExtensions: ['pdf'], maxSizeBytes: 1024 }
      );
      expect(bad.valid).toBe(false);
      expect(bad.blocker).toBe('EXT-OBJECT-STORAGE');
    });
  });

  describe('estimateCodeComplexity', () => {
    it('detects nested loops and ignores comments/strings', () => {
      const code = `
        // for (let x = 0; x < n; x++) { for (let y = 0; y < n; y++) {} }
        const msg = "while (true) if (a) {}";
        function pairSum(arr) {
          for (let i = 0; i < arr.length; i++) {
            for (let j = i + 1; j < arr.length; j++) {
              if (arr[i] + arr[j] === 10) return [i, j];
            }
          }
          return null;
        }
      `;
      const est = estimateCodeComplexity(code, 'javascript');
      expect(est.isHeuristic).toBe(true);
      expect(est.loopCount).toBe(2);
      expect(est.maxLoopNestingDepth).toBe(2);
      expect(est.estimatedBigO).toContain('O(n^2)');
      expect(est.cyclomaticComplexity).toBeGreaterThanOrEqual(4);
    });

    it('handles Python indentation nesting', () => {
      const py = [
        'def count_triples(xs):',
        '    total = 0',
        '    for a in xs:',
        '        for b in xs:',
        '            if a + b > 0:',
        '                total += 1',
        '    return total',
      ].join('\n');
      const est = estimateCodeComplexity(py, 'python');
      expect(est.maxLoopNestingDepth).toBe(2);
      expect(est.branchCount).toBe(1);
      expect(est.estimatedBigO).toContain('O(n^2)');
    });
  });

  describe('Rubric calculator & deterministic template builder', () => {
    it('builds exact-sum deterministic template and computes totals', () => {
      const tpl = buildDeterministicRubricTemplate({ name: 'Capstone', kind: 'project', totalMarks: 25 });
      expect(tpl.generator).toBe('deterministic_template');
      expect(tpl.aiProviderNote).toContain('EXT-AI-PROVIDER');
      const sum = tpl.criteria.reduce((s, c) => s + c.maxMarks, 0);
      expect(Math.round(sum * 100) / 100).toBe(25);

      const calc = calculateRubricTotal(tpl.criteria, [
        { criterionId: tpl.criteria[0].id, score: 999 },
        { criterionId: tpl.criteria[1].id, score: 5 },
      ]);
      expect(calc.errors.length).toBeGreaterThan(0);
      expect(calc.normalized[0].score).toBe(tpl.criteria[0].maxMarks);
    });
  });

  describe('parseBulkGradesCsv', () => {
    it('parses valid rows and reports duplicates/bounds errors', () => {
      const qId = '11111111-1111-4111-8111-111111111111';
      const aId = '22222222-2222-4222-8222-222222222222';
      const csv = [
        'attempt_id,question_id,marks,feedback,reason',
        `${aId},${qId},18,"Good work, clear steps",Manual grading`,
        `${aId},${qId},19,Duplicate row,Regrade`,
        `not-a-uuid,${qId},25,Invalid attempt,Fix`,
      ].join('\n');
      const parsed = parseBulkGradesCsv(csv, { maxMarksByQuestion: { [qId]: 20 } });
      expect(parsed.summary.validRows).toBe(1);
      expect(parsed.summary.duplicateRows).toBe(1);
      expect(parsed.summary.errorRows).toBe(2);
      expect(parsed.rows[0].feedback).toBe('Good work, clear steps');
    });
  });
});
