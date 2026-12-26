import {
  calculateRiskScore,
  canTransitionIncident,
  compareCodeSubmissions,
  compareWrittenSubmissions,
  detectTimingClusters,
  detectWrongAnswerClusters,
  extractSharedCodeFragments,
  findDuplicateContentHashes,
  findSimilarCodePairs,
  findSimilarWrittenPairs,
  incidentTransitionRequiresNote,
  INTEGRITY_REVIEW_DISCLAIMER,
  normalizeCodeWithSpans,
  sha256Hex,
  summarizeRevisionDiff,
} from '../integrityV2';

describe('W10 integrityV2 pure engine', () => {
  describe('sha256Hex', () => {
    it('matches FIPS 180-4 SHA-256 vectors across empty, ASCII, multi-block, and UTF-8 inputs', () => {
      const vectors: Array<[string, string]> = [
        ['', 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'],
        ['abc', 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'],
        ['hello world', 'b94d27b9934d3e08a52e52d7da7dabfac484efe37a5380ee9088f7ace2efcde9'],
        ['a'.repeat(1200), '4d21dde662555b99cb697061c3b5041108dedb8825a4bc5858737afbf640e492'],
        ['Forge Campus — परीक्षा सुरक्षा 🔒 2026', '19c91c500dddc28d9e601127edd5bc7b5d63be2ae98387918d98d260f45dda6e'],
      ];
      for (const [input, expected] of vectors) {
        expect(sha256Hex(input)).toBe(expected);
      }
    });
  });

  describe('codeSimilarity (AST-lite tokenizer, winnowing & fragments)', () => {
    const starter = `
      import java.util.*;
      public class Solution {
        public static int[] twoSum(int[] nums, int target) {
          // TODO: implement
        }
      }
    `;

    const studentA = `
      import java.util.*;
      public class Solution {
        public static int[] twoSum(int[] nums, int target) {
          Map<Integer, Integer> seen = new HashMap<>();
          for (int i = 0; i < nums.length; i++) {
            int need = target - nums[i];
            if (seen.containsKey(need)) {
              return new int[] { seen.get(need), i };
            }
            seen.put(nums[i], i);
          }
          return new int[] { -1, -1 };
        }
      }
    `;

    const studentB = `
      import java.io.*;
      public class Solution {
        // Completely renamed variables and comments
        public static int[] twoSum(int[] arr, int goal) {
          Map<Integer, Integer> lookup = new HashMap<>();
          for (int idx = 0; idx < arr.length; idx++) {
            int diff = goal - arr[idx];
            if (lookup.containsKey(diff)) {
              return new int[] { lookup.get(diff), idx };
            }
            lookup.put(arr[idx], idx);
          }
          return new int[] { -1, -1 };
        }
      }
    `;

    const studentC = `
      import java.util.*;
      public class Solution {
        public static int[] twoSum(int[] nums, int target) {
          int left = 0;
          int right = nums.length - 1;
          int[][] indexed = new int[nums.length][2];
          for (int i = 0; i < nums.length; i++) {
            indexed[i][0] = nums[i];
            indexed[i][1] = i;
          }
          Arrays.sort(indexed, Comparator.comparingInt(a -> a[0]));
          while (left < right) {
            int sum = indexed[left][0] + indexed[right][0];
            if (sum == target) return new int[] { indexed[left][1], indexed[right][1] };
            if (sum < target) left++;
            else right--;
          }
          return new int[] { -1, -1 };
        }
      }
    `;

    it('strips boilerplate imports and preserves 1-based line numbers', () => {
      const { tokens, boilerplateStrippedCount } = normalizeCodeWithSpans(studentA);
      expect(boilerplateStrippedCount).toBeGreaterThanOrEqual(1);
      expect(tokens.some((t) => t.token === 'for' && t.line === 6)).toBe(true);
    });

    it('flags renamed/reformatted copies with shared line-span fragments and ignores starter code', () => {
      const res = compareCodeSubmissions(studentA, studentB, { starterCode: starter, minTokens: 20 });
      expect(res.belowMinimumThreshold).toBe(false);
      expect(res.combinedScore).toBeGreaterThanOrEqual(85);
      expect(res.exactNormalizedMatch).toBe(true);
      expect(res.humanReviewRequired).toBe(true);
      expect(res.sharedFragments.length).toBeGreaterThanOrEqual(1);
      expect(res.sharedFragments[0].lineStartA).toBeGreaterThan(0);
      expect(res.sharedFragments[0].snippetA).toContain('seen');
      expect(res.sharedFragments[0].snippetB).toContain('lookup');
    });

    it('keeps genuinely different algorithms well below copy threshold', () => {
      const res = compareCodeSubmissions(studentA, studentC, { starterCode: starter, minTokens: 20 });
      expect(res.combinedScore).toBeLessThan(40);
      expect(res.humanReviewRequired).toBe(true);
    });

    it('skips very short snippets to avoid false positives', () => {
      const res = compareCodeSubmissions('return a + b;', 'return x + y;');
      expect(res.belowMinimumThreshold).toBe(true);
      expect(res.combinedScore).toBe(0);
      expect(res.sharedFragments).toHaveLength(0);
    });

    it('extracts cross-batch pairs and filters same-student attempts by default', () => {
      const pairs = findSimilarCodePairs(
        [
          {
            id: '1',
            attemptId: 'att-1',
            studentId: 's1',
            batchId: 'b1',
            content: studentA,
            starterCode: starter,
            submittedAt: '2026-12-26T10:00:00Z',
          },
          {
            id: '2',
            attemptId: 'att-2',
            studentId: 's1',
            batchId: 'b1',
            content: studentB,
            starterCode: starter,
            submittedAt: '2026-12-26T10:05:00Z',
          },
          {
            id: '3',
            attemptId: 'att-3',
            studentId: 's2',
            batchId: 'b2',
            content: studentB,
            starterCode: starter,
            submittedAt: '2026-12-26T10:02:00Z',
          },
        ],
        { threshold: 70, minTokens: 20 },
      );
      expect(pairs).toHaveLength(2);
      expect(pairs.every((p) => p.studentA === 's1' && p.studentB === 's2')).toBe(true);
      expect(pairs.every((p) => !p.sameStudent && p.crossBatch && p.humanReviewRequired)).toBe(true);
      expect(pairs.some((p) => p.timingDeltaSeconds === 120)).toBe(true);
    });

    it('excludes starter code fragments from shared fragment extraction', () => {
      const frags = extractSharedCodeFragments(studentA, studentC, { starterCode: starter, minFragmentTokens: 8 });
      for (const f of frags) {
        expect(f.snippetA).not.toContain('TODO: implement');
      }
    });
  });

  describe('writtenSimilarity, duplicate SHA-256 hashes & revision diff', () => {
    const essayA =
      'Database normalization reduces redundancy and prevents update anomalies across relational tables. ' +
      'First normal form enforces atomic values, second normal form removes partial dependencies, ' +
      'and third normal form removes transitive dependencies so every non-key attribute depends on the key.';
    const essayB =
      'Database normalization reduces redundancy and prevents update anomalies across relational tables. ' +
      'First normal form enforces atomic values, second normal form removes partial dependencies, ' +
      'while third normal form eliminates transitive dependencies so non-key fields rely strictly on the key.';
    const essayC =
      'Operating systems schedule CPU tasks using preemptive algorithms such as round robin and shortest remaining time first. ' +
      'Context switching saves register state inside the process control block before dispatching another thread.';

    it('scores paraphrased/copied written answers high with cosine + shingles + fragments', () => {
      const res = compareWrittenSubmissions(essayA, essayB, { minWords: 15 });
      expect(res.combinedScore).toBeGreaterThanOrEqual(55);
      expect(res.cosine).toBeGreaterThan(0.8);
      expect(res.sharedFragments.length).toBeGreaterThanOrEqual(1);
      expect(res.humanReviewRequired).toBe(true);

      const diff = compareWrittenSubmissions(essayA, essayC, { minWords: 15 });
      expect(diff.combinedScore).toBeLessThan(20);
    });

    it('detects duplicate normalized SHA-256 hashes and precomputed file hashes', () => {
      const groups = findDuplicateContentHashes([
        { id: 'w1', studentId: 's1', content: 'Hello,  World! This answer is identical.' },
        { id: 'w2', studentId: 's2', content: 'hello world this answer is identical' },
        { id: 'w3', studentId: 's3', content: 'Completely distinct response.' },
        { id: 'f1', studentId: 's4', sha256: 'ab'.repeat(32), label: 'report-1.pdf' },
        { id: 'f2', studentId: 's5', sha256: 'AB'.repeat(32), label: 'report-2.pdf' },
        { id: 'same', studentId: 's3', content: 'Completely distinct response.' },
      ]);
      expect(groups).toHaveLength(2);
      expect(groups.every((g) => g.distinctStudents === 2 && g.humanReviewRequired)).toBe(true);
    });

    it('finds similar written pairs internally across assignments', () => {
      const pairs = findSimilarWrittenPairs(
        [
          { id: 'a', studentId: 's1', assignmentId: 'ex1', content: essayA },
          { id: 'b', studentId: 's2', assignmentId: 'ex2', content: essayB },
          { id: 'c', studentId: 's3', assignmentId: 'ex1', content: essayC },
        ],
        { threshold: 55, minWords: 15 },
      );
      expect(pairs).toHaveLength(1);
      expect(pairs[0].crossAssignment).toBe(true);
    });

    it('summarizes revision diffs and flags sudden large inserts honestly', () => {
      const small = summarizeRevisionDiff('int x = 1;', 'int x = 2;');
      expect(small.changed).toBe(true);
      expect(small.largeInsertDetected).toBe(false);
      expect(small.humanReviewRequired).toBe(true);

      const pasted = summarizeRevisionDiff('start\n', 'start\n' + 'const line = 42;\n'.repeat(20));
      expect(pasted.largeInsertDetected).toBe(true);
      expect(pasted.linesAdded).toBe(20);
      expect(pasted.charsAdded).toBeGreaterThan(200);
    });
  });

  describe('collusion detectors', () => {
    it('flags rare identical wrong answers while ignoring common distractors and correct answers', () => {
      const subs = [
        { attemptId: 'a1', studentId: 's1', questionId: 'q1', selectedOptions: ['D'], isCorrect: false },
        { attemptId: 'a2', studentId: 's2', questionId: 'q1', selectedOptions: ['D'], isCorrect: false },
        { attemptId: 'a3', studentId: 's3', questionId: 'q1', selectedOptions: ['B'], isCorrect: false },
        { attemptId: 'a4', studentId: 's4', questionId: 'q1', selectedOptions: ['B'], isCorrect: false },
        { attemptId: 'a5', studentId: 's5', questionId: 'q1', selectedOptions: ['B'], isCorrect: false },
        { attemptId: 'a6', studentId: 's6', questionId: 'q1', selectedOptions: ['A'], isCorrect: true },
        { attemptId: 'a7', studentId: 's7', questionId: 'q1', selectedOptions: ['A'], isCorrect: true },
        { attemptId: 'a8', studentId: 's8', questionId: 'q1', selectedOptions: ['A'], isCorrect: true },
        // Rare wrong free-text output
        { attemptId: 'a1', studentId: 's1', questionId: 'q2', answerText: '42_magic_err', isCorrect: false },
        { attemptId: 'a2', studentId: 's2', questionId: 'q2', answerText: '42_magic_err', isCorrect: false },
        { attemptId: 'a3', studentId: 's3', questionId: 'q2', answerText: '19', isCorrect: false },
        { attemptId: 'a4', studentId: 's4', questionId: 'q2', answerText: '100', isCorrect: true },
        { attemptId: 'a5', studentId: 's5', questionId: 'q2', answerText: '100', isCorrect: true },
      ];
      const clusters = detectWrongAnswerClusters(subs, { minCohortSize: 5, maxRareOptionShare: 0.3 });
      expect(clusters.some((c) => c.questionId === 'q1' && c.displayAnswer === 'D')).toBe(true);
      // B is 3/8 = 37.5%, common distractor excluded.
      expect(clusters.some((c) => c.questionId === 'q1' && c.displayAnswer === 'B')).toBe(false);
      // Correct A excluded.
      expect(clusters.some((c) => c.questionId === 'q1' && c.displayAnswer === 'A')).toBe(false);
      expect(clusters.some((c) => c.questionId === 'q2' && c.displayAnswer === '42_magic_err')).toBe(true);
      expect(clusters.every((c) => c.humanReviewRequired)).toBe(true);
    });

    it('detects mid-exam synchronized bursts and excludes normal deadline rushes', () => {
      const clusters = detectTimingClusters(
        [
          { attemptId: 'a1', studentId: 's1', submittedAt: '2026-12-26T10:15:00Z' },
          { attemptId: 'a2', studentId: 's2', submittedAt: '2026-12-26T10:15:20Z' },
          { attemptId: 'a3', studentId: 's3', submittedAt: '2026-12-26T10:15:40Z' },
          // Deadline rush around 11:00:00Z — must be excluded!
          { attemptId: 'a4', studentId: 's4', submittedAt: '2026-12-26T10:59:10Z' },
          { attemptId: 'a5', studentId: 's5', submittedAt: '2026-12-26T10:59:30Z' },
          { attemptId: 'a6', studentId: 's6', submittedAt: '2026-12-26T10:59:55Z' },
        ],
        { windowSeconds: 60, minClusterSize: 3, deadlineIso: '2026-12-26T11:00:00Z', deadlineGraceSeconds: 120 },
      );
      expect(clusters).toHaveLength(1);
      expect(clusters[0].count).toBe(3);
      expect(clusters[0].windowStartIso).toBe('2026-12-26T10:15:00.000Z');
      expect(clusters[0].humanReviewRequired).toBe(true);
    });
  });

  describe('riskScore & incident transitions', () => {
    it('applies diminishing returns, clamps to 100, and ALWAYS requires human review', () => {
      const noisy = calculateRiskScore([{ category: 'tab_switch', count: 50 }]);
      expect(noisy.score).toBeLessThanOrEqual(18);
      expect(noisy.severity).toBe('low');
      expect(noisy.humanReviewRequired).toBe(true);
      expect(noisy.disclaimer).toBe(INTEGRITY_REVIEW_DISCLAIMER);

      const singleHigh = calculateRiskScore([{ category: 'code_similarity', strength: 0.92 }]);
      expect(singleHigh.severity).toBe('review_required');
      expect(singleHigh.confidence).toBe('medium');
      expect(singleHigh.humanReviewRequired).toBe(true);

      const multiVector = calculateRiskScore([
        { category: 'code_similarity', strength: 0.95 },
        { category: 'wrong_answer_cluster', count: 2, strength: 0.9 },
        { category: 'device_change', count: 1 },
        { category: 'timing_cluster', count: 1 },
      ]);
      expect(multiVector.score).toBeLessThanOrEqual(100);
      expect(multiVector.severity).toBe('critical');
      expect(multiVector.confidence).toBe('high');
      expect(multiVector.humanReviewRequired).toBe(true);
    });

    it('enforces human review step before decisions and note requirements', () => {
      expect(canTransitionIncident('open', 'confirmed_violation')).toBe(false);
      expect(canTransitionIncident('open', 'under_review')).toBe(true);
      expect(canTransitionIncident('under_review', 'confirmed_violation')).toBe(true);
      expect(canTransitionIncident('confirmed_violation', 'appealed')).toBe(true);
      expect(canTransitionIncident('resolved', 'open')).toBe(false);
      expect(incidentTransitionRequiresNote('dismissed_false_positive').falsePositiveReason).toBe(true);
      expect(incidentTransitionRequiresNote('confirmed_violation').decisionNote).toBe(true);
    });
  });
});
