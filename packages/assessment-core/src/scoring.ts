// Pure scoring functions for the standalone CBT test-series engine.
// Kept dependency-free (no DB/network) so scoring correctness -- the
// most trust-critical part of this product -- is exhaustively unit
// testable without mocking anything.

export type QuestionType = 'mcq' | 'msq' | 'nat' | 'coding' | 'tf' | 'fib' | 'descriptive';

/** Types a student answers by picking options. */
export const OPTION_TYPES: readonly QuestionType[] = ['mcq', 'msq', 'tf'];
/** Types a student answers by typing text. */
export const TEXT_TYPES: readonly QuestionType[] = ['fib', 'descriptive'];
export type AnswerStatus = 'not_visited' | 'visited' | 'answered' | 'marked_for_review' | 'answered_marked';

export interface ScoringQuestion {
  id: string;
  question_type: QuestionType;
  correct_options: string[] | null; // option ids, mcq (len 1) / msq (len >= 1)
  nat_answer: number | null;
  nat_tolerance: number;
  marks: number;
  negative_marks: number;
  /** fib: accepted answers; compared ignoring case, spacing and punctuation at the ends unless caseSensitive. */
  text_answers?: string[] | null;
  case_sensitive?: boolean;
}

export interface AnswerState {
  question_id: string;
  status: AnswerStatus;
  selected_options: string[] | null;
  nat_value: number | null;
  // coding only: the saved program, and what the server judge found when the
  // attempt was submitted. Never set by the client.
  code?: string | null;
  language?: string | null;
  tests_passed?: number | null;
  tests_total?: number | null;
  /** 'pending' when the judge was unavailable at submit; staff can regrade. */
  grading?: 'judged' | 'pending' | null;
  /** fib / descriptive: what the student typed. */
  text_value?: string | null;
  /** descriptive (or any question an evaluator overrides): marks given by a person. Never set by the client. */
  manual_marks?: number | null;
  /** An evaluator's comment on this answer. Never set by the client. */
  feedback?: string | null;
}

export interface QuestionScoreResult {
  questionId: string;
  attempted: boolean;
  isCorrect: boolean | null; // null when unattempted
  marksAwarded: number;
  /** coding only: tests passed / total, and whether judging is still pending. */
  testsPassed?: number;
  testsTotal?: number;
  pending?: boolean;
}

export interface AttemptScoreResult {
  totalScore: number;
  correctCount: number;
  totalMarks: number;
  perQuestion: QuestionScoreResult[];
}

// A question only counts as "attempted" if an answer was actually saved.
// "Marked for review" with no saved selection/value is NOT attempted --
// matches GATE's own rule that a mark-only (no answer) review flag scores
// nothing, positive or negative.
const round2 = (n: number) => {
  const r = Math.round(n * 100) / 100;
  return r === 0 ? 0 : r;
};
const safeNeg = (n: number | undefined | null) => (Number.isFinite(n as number) && (n as number) > 0 ? -(n as number) : 0);
const clampMarks = (m: number, max: number) => (Number.isFinite(m) && Number.isFinite(max) ? round2(Math.max(0, Math.min(max, m))) : 0);
const FP_EPS = 1e-9;

function isAttempted(answer: AnswerState | undefined, questionType: QuestionType): boolean {
  if (!answer) return false;
  if (answer.status !== 'answered' && answer.status !== 'answered_marked') return false;
  if (questionType === 'nat') return typeof answer.nat_value === 'number' && Number.isFinite(answer.nat_value);
  if (questionType === 'coding') return typeof answer.code === 'string' && answer.code.trim().length > 0;
  if (TEXT_TYPES.includes(questionType)) return typeof answer.text_value === 'string' && answer.text_value.trim().length > 0;
  return Array.isArray(answer.selected_options) && answer.selected_options.length > 0;
}

/** How a typed answer is compared: trimmed, inner spaces collapsed, trailing full stop dropped, case-folded. */
export function normalizeTextAnswer(text: string, caseSensitive = false): string {
  const t = text.normalize('NFKC').trim().replace(/\s+/g, ' ').replace(/[.。]+$/, '').trim();
  return caseSensitive ? t : t.toLowerCase();
}

export function textAnswerMatches(given: string, accepted: string[], caseSensitive = false): boolean {
  const g = normalizeTextAnswer(given, caseSensitive);
  return g.length > 0 && accepted.some((a) => normalizeTextAnswer(a, caseSensitive) === g);
}

export function scoreQuestion(question: ScoringQuestion, answer: AnswerState | undefined): QuestionScoreResult {
  const attempted = isAttempted(answer, question.question_type);
  if (!attempted) {
    return { questionId: question.id, attempted: false, isCorrect: null, marksAwarded: 0 };
  }

  // An evaluator's marks win for any non-coding question (e.g. accepting a near-miss blank).
  const manual = answer!.manual_marks;
  if (manual !== null && manual !== undefined && Number.isFinite(manual) && question.question_type !== 'coding') {
    const marks = clampMarks(manual, question.marks);
    return { questionId: question.id, attempted: true, isCorrect: marks === question.marks, marksAwarded: marks };
  }

  if (question.question_type === 'descriptive') {
    // Marked by a person; counts 0 (pending) until then.
    return { questionId: question.id, attempted: true, isCorrect: null, marksAwarded: 0, pending: true };
  }

  if (question.question_type === 'fib') {
    const ok = textAnswerMatches(answer!.text_value ?? '', question.text_answers ?? [], question.case_sensitive);
    return { questionId: question.id, attempted: true, isCorrect: ok, marksAwarded: ok ? round2(question.marks) : safeNeg(question.negative_marks) };
  }

  if (question.question_type === 'mcq' || question.question_type === 'tf') {
    const selected = [...new Set(answer!.selected_options ?? [])];
    const correct = [...new Set(question.correct_options ?? [])];
    const isCorrect = selected.length === 1 && correct.length === 1 && selected[0] === correct[0];
    return {
      questionId: question.id,
      attempted: true,
      isCorrect,
      marksAwarded: isCorrect ? round2(question.marks) : safeNeg(question.negative_marks),
    };
  }

  if (question.question_type === 'msq') {
    // Deduplicate both sets; default remains exact-set match (opt-in partial/negative arrives in S6a).
    const selected = [...new Set(answer!.selected_options ?? [])].sort();
    const correct = [...new Set(question.correct_options ?? [])].sort();
    const isCorrect = selected.length === correct.length && selected.every((v, i) => v === correct[i]);
    return {
      questionId: question.id,
      attempted: true,
      isCorrect,
      marksAwarded: isCorrect ? round2(question.marks) : 0,
    };
  }

  if (question.question_type === 'coding') {
    // Partial marks per passed test, no negative marking. Unjudged = 0 until regraded.
    const a = answer!;
    const total = Number.isFinite(a.tests_total as number) && (a.tests_total as number) > 0 ? Math.floor(a.tests_total as number) : 0;
    if (a.grading !== 'judged' || total === 0) {
      return { questionId: question.id, attempted: true, isCorrect: false, marksAwarded: 0, pending: a.grading !== 'judged', testsPassed: 0, testsTotal: total };
    }
    const rawPassed = Number.isFinite(a.tests_passed as number) ? (a.tests_passed as number) : 0;
    const passed = Math.max(0, Math.min(Math.floor(rawPassed), total));
    return {
      questionId: question.id,
      attempted: true,
      isCorrect: passed === total,
      marksAwarded: round2((question.marks * passed) / total),
      testsPassed: passed,
      testsTotal: total,
    };
  }

  if (question.question_type === 'nat') {
    // NAT: exact/tolerance-range numeric grading, no negative marking by default.
    if (question.nat_answer === null || question.nat_answer === undefined || !Number.isFinite(question.nat_answer)) {
      return { questionId: question.id, attempted: true, isCorrect: false, marksAwarded: 0 };
    }
    const value = answer!.nat_value as number;
    const tolerance = Number.isFinite(question.nat_tolerance) && question.nat_tolerance >= 0 ? question.nat_tolerance : 0;
    const isCorrect = Math.abs(value - question.nat_answer) <= tolerance + FP_EPS;
    return {
      questionId: question.id,
      attempted: true,
      isCorrect,
      marksAwarded: isCorrect ? round2(question.marks) : 0,
    };
  }

  // Unknown question types safely score 0 instead of falling into NAT.
  return { questionId: question.id, attempted: true, isCorrect: false, marksAwarded: 0 };
}

export function scoreAttempt(questions: ScoringQuestion[], answers: AnswerState[]): AttemptScoreResult {
  const answerMap = new Map(answers.map((a) => [a.question_id, a]));
  const perQuestion = questions.map((q) => scoreQuestion(q, answerMap.get(q.id)));
  const totalScore = round2(perQuestion.reduce((sum, r) => sum + r.marksAwarded, 0));
  const correctCount = perQuestion.filter((r) => r.isCorrect === true).length;
  const totalMarks = round2(questions.reduce((sum, q) => sum + q.marks, 0));
  return { totalScore, correctCount, totalMarks, perQuestion };
}
