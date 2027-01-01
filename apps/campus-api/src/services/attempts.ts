// Proctored assignment attempts.
//
// Every entry point first reads the assignment/attempt AS THE STUDENT, so
// RLS decides whether they may act at all (batch membership, published,
// own attempt). Only then do we use system access, by explicit id, for what
// RLS hides from learners: questions with answers and attempt writes.
// Scoring always uses server-saved answers, never a client payload.

import { createHash, randomBytes, randomUUID } from 'crypto';
import {
  AnswerState,
  buildAttemptOrder,
  classifyEvent,
  countsAsLeave,
  normalizePolicy,
  ProctoringEventType,
  ProctoringPolicy,
  scoreAttempt,
  ScoringQuestion,
  sectionClock,
  finishSection,
  drawFromPools,
  shouldAutoSubmit,
  SERVER_ONLY_EVENTS,
  SNAPSHOT_LIMITS,
} from '@repo/assessment-core';
import { asSystem, asUser, Db } from '../db';
import { recordDevice } from '../controls';
import type { DeviceInfo } from '@repo/assessment-core';
import { badRequest, HttpError, notFound } from '../errors';
import { env } from '../env';
import { logger } from '../logger';
import { JudgedLanguage, judgeCode, JudgeUnavailableError, languagesOf, StarterCode } from './judge';
import { enqueueCodingGradeJob } from './judgeQueue';
import { clockNow, extendAttempts } from './clock';
import { releasedToStudent, resultsReleased } from './publication';

interface QuestionRow {
  id: string;
  question_group_id: string | null;
  question_type: 'mcq' | 'msq' | 'nat' | 'coding' | 'tf' | 'fib' | 'descriptive';
  body: string;
  options: Array<{ id: string; text: string }> | null;
  correct_options: string[] | null;
  nat_answer: string | null;
  nat_tolerance: string;
  marks: string;
  negative_marks: string;
  section_id: string | null;
  section_name: string | null;
  stimulus: string | null;
  starter_code: StarterCode;
  judge_config: { compare?: string; caseSensitive?: boolean };
  text_answers: string[] | null;
  rubric?: string | null;
  max_words: number | null;
  tags: string[];
  topic: string | null;
  /** Present when loaded from immutable public.test_attempt_questions snapshot. */
  snapshot_test_cases?: TestCaseRow[];
}

const TEXT_TYPES = new Set(['fib', 'descriptive']);
const MAX_TEXT_ANSWER = 20_000;
const wordCount = (t: string) => t.trim().split(/\s+/).filter(Boolean).length;

interface TestCaseRow {
  question_id: string;
  input: string;
  expected_output: string;
  is_sample: boolean;
}

interface AttemptRow {
  id: string;
  user_id: string;
  test_id: string;
  assignment_id: string;
  org_id: string;
  status: 'in_progress' | 'completed';
  started_at: string;
  expires_at: string;
  submitted_at: string | null;
  answers: AnswerState[];
  score: string | null;
  correct_count: number | null;
  total_questions: number;
  total_marks: string;
  attempt_number: number;
  question_order: {
    questionIds: string[];
    optionOrder: Record<string, string[]>;
    sections?: SnapshotSection[];
    version?: string;
    adaptiveBranches?: Record<string, string | null>;
  } | null;
  current_section: number;
  section_started_at: string | null;
  last_seen_at: string | null;
  paused_at?: string | null;
  violation_count: number;
  device_id?: string | null;
  consent?: { at?: string; rules?: string[]; webcam?: boolean } | null;
  submit_reason: string | null;
  feedback: string | null;
  receipt_code?: string | null;
  receipt_hash?: string | null;
}

/** A timed section as dealt to this attempt (snapshot at start). */
interface SnapshotSection {
  id: string;
  name: string;
  durationSeconds: number;
  questionIds: string[];
}

interface AssignmentRow {
  id: string;
  org_id: string;
  test_id: string;
  title: string;
  instructions: string | null;
  opens_at: string;
  closes_at: string;
  duration_seconds: number | null;
  max_attempts: number;
  shuffle_questions: boolean;
  shuffle_options: boolean;
  result_release: 'immediately' | 'after_close' | 'manual';
  results_released_at: string | null;
  proctoring: Partial<ProctoringPolicy>;
  paper_versions: number;
}

const toScoring = (q: QuestionRow): ScoringQuestion => ({
  id: q.id,
  question_type: q.question_type,
  correct_options: q.correct_options,
  nat_answer: q.nat_answer !== null ? Number(q.nat_answer) : null,
  nat_tolerance: Number(q.nat_tolerance ?? 0),
  marks: Number(q.marks),
  negative_marks: Number(q.negative_marks ?? 0),
  text_answers: q.text_answers,
  case_sensitive: q.judge_config?.caseSensitive === true,
});

export { resultsReleased };

async function loadQuestions(db: Db, testId: string): Promise<QuestionRow[]> {
  const { rows } = await db.query<QuestionRow>(
    `select q.id, q.question_group_id, q.question_type, q.body, q.options, q.correct_options,
            q.nat_answer, q.nat_tolerance, q.marks, q.negative_marks, q.starter_code, q.judge_config,
            q.text_answers, q.rubric, q.max_words, q.tags, q.topic, tq.section_id, s.name as section_name, g.stimulus
       from public.test_questions tq
       join public.testseries_questions q on q.id = tq.question_id
       left join public.test_sections s on s.id = tq.section_id
       left join public.question_groups g on g.id = q.question_group_id
      where tq.test_id = $1
      order by s.sort_order nulls first, tq.sort_order, q.id`,
    [testId]
  );
  return rows;
}

/**
 * Loads the immutable question + key + test-case snapshot captured when the
 * attempt started. Falls back to live test questions ONLY for legacy attempts
 * created before S1 (which have zero snapshot rows).
 */
async function loadAttemptQuestions(db: Db, attempt: AttemptRow): Promise<QuestionRow[]> {
  const { rows } = await db.query<QuestionRow & { test_cases: Array<{ input: string; expected_output: string; is_sample: boolean }> }>(
    `select question_id as id, question_group_id, question_type, body, options, correct_options,
            nat_answer, nat_tolerance, marks, negative_marks, section_id, section_name, stimulus,
            starter_code, judge_config, text_answers, rubric, max_words, tags, topic, test_cases
       from public.test_attempt_questions
      where attempt_id = $1
      order by sort_order, question_id`,
    [attempt.id]
  );
  if (rows.length > 0) {
    return rows.map((r) => ({
      ...r,
      snapshot_test_cases: (r.test_cases ?? []).map((t) => ({
        question_id: r.id,
        input: t.input,
        expected_output: t.expected_output,
        is_sample: Boolean(t.is_sample),
      })),
    }));
  }
  return attemptQuestions(attempt, await loadQuestions(db, attempt.test_id));
}

function receiptFor(attemptId: string, submittedAt: string, answers: AnswerState[]) {
  const canonical = JSON.stringify(
    [...answers]
      .sort((a, b) => a.question_id.localeCompare(b.question_id))
      .map((a) => [a.question_id, a.status, a.selected_options ?? null, a.nat_value ?? null, a.text_value ?? null, a.code ?? null, a.language ?? null])
  );
  const hash = createHash('sha256').update(`${attemptId}|${submittedAt}|${canonical}`).digest('hex');
  const code = `FC-${randomBytes(5).toString('hex').toUpperCase()}`;
  return { code, hash };
}

/** Test cases for coding questions — samples only unless `all`. Server side only. */
async function loadTestCases(db: Db, questionIds: string[], all: boolean): Promise<Map<string, TestCaseRow[]>> {
  const byQuestion = new Map<string, TestCaseRow[]>();
  if (questionIds.length === 0) return byQuestion;
  const { rows } = await db.query<TestCaseRow>(
    `select question_id, input, expected_output, is_sample from public.question_test_cases
      where question_id = any($1::uuid[]) and ($2 or is_sample)
      order by question_id, sort_order, created_at`,
    [questionIds, all]
  );
  for (const r of rows) byQuestion.set(r.question_id, [...(byQuestion.get(r.question_id) ?? []), r]);
  return byQuestion;
}

const toJudgeTests = (rows: TestCaseRow[]) => rows.map((t) => ({ input: t.input, expected: t.expected_output, isSample: t.is_sample }));

/** The student's view of the assignment — null when RLS says they can't see it. */
async function visibleAssignment(userId: string, assignmentId: string): Promise<AssignmentRow | null> {
  return asUser(userId, async (db) => {
    const { rows } = await db.query<AssignmentRow>(
      `select id, org_id, test_id, title, instructions, opens_at, closes_at, duration_seconds, max_attempts,
              shuffle_questions, shuffle_options, result_release, results_released_at, proctoring, paper_versions
         from campus.assignments
        where id = $1 and status = 'published' and campus.is_assignment_target(id)`,
      [assignmentId]
    );
    return rows[0] ?? null;
  });
}

/** The student's own attempt — RLS returns nothing for anyone else's. */
async function ownAttempt(userId: string, attemptId: string): Promise<AttemptRow> {
  const attempt = await asUser(userId, async (db) => {
    const { rows } = await db.query<AttemptRow>(
      `select * from public.test_attempts where id = $1 and user_id = $2 and assignment_id is not null`,
      [attemptId, userId]
    );
    return rows[0];
  });
  if (!attempt) throw notFound('Attempt not found.');
  return attempt;
}

/** Who is calling: the device the browser reports and the IP (see controls.ts clientOf). */
export interface ClientContext { deviceId: string | null; ip: string | null; info: DeviceInfo | null }

/**
 * An attempt belongs to the device it started on. If it carries on from another
 * device (someone else finishing the test, or the paper passed to a second
 * machine), that's recorded once per new device as a 'device_change' violation.
 * Attempts started before devices were tracked adopt the first device seen.
 */
async function guardDevice(attempt: AttemptRow, client?: ClientContext): Promise<AttemptRow> {
  if (attempt.status !== 'in_progress') return attempt;
  if (!client?.deviceId) {
    const assignment = await assignmentFor(attempt);
    const policy = normalizePolicy(assignment?.proctoring);
    if (attempt.device_id || policy.enabled) {
      throw new HttpError(400, 'Device identification (X-Device-Id) is required for this proctored exam.');
    }
    return attempt;
  }
  if (!attempt.device_id) {
    await asSystem((db) => db.query(
      `update public.test_attempts set device_id = $2, start_ip = coalesce(start_ip, $3::inet), device_info = coalesce(device_info, $4::jsonb)
        where id = $1 and device_id is null`, [attempt.id, client.deviceId, client.ip, client.info ? JSON.stringify(client.info) : null]));
    return { ...attempt, device_id: client.deviceId };
  }
  if (attempt.device_id === client.deviceId) return attempt;
  const seen = await asSystem(async (db) => (await db.query(
    `select 1 from campus.proctoring_events where attempt_id = $1 and event_type = 'device_change' and details->>'device_id' = $2`,
    [attempt.id, client.deviceId])).rowCount);
  if (!seen) {
    const r = await recordEventInternal(attempt, 'device_change', client);
    if (r.autoSubmitted) return { ...attempt, status: 'completed' as AttemptRow['status'] };
  }
  return attempt;
}

async function assignmentFor(attempt: AttemptRow): Promise<AssignmentRow> {
  return asSystem(async (db) => {
    const { rows } = await db.query<AssignmentRow>(`select * from campus.assignments where id = $1`, [attempt.assignment_id]);
    return rows[0];
  });
}

/**
 * The questions this attempt was dealt at start. If staff edit the test while
 * students are sitting it, an attempt is still scored on its own question set.
 */
function attemptQuestions(attempt: AttemptRow, questions: QuestionRow[]): QuestionRow[] {
  const dealt = attempt.question_order?.questionIds;
  if (!dealt) return questions;
  const ids = new Set(dealt);
  return questions.filter((q) => ids.has(q.id));
}

const codingIds = (questions: QuestionRow[]) => new Set(questions.filter((q) => q.question_type === 'coding').map((q) => q.id));

function rescore(questions: QuestionRow[], answers: AnswerState[]) {
  return scoreAttempt(questions.map(toScoring), answers);
}

/**
 * Close the attempt and score it from the answers saved in the database.
 * Closing comes first, so no answer can change while code is judged; coding
 * answers count as "grading pending" (0 marks) until the judge has run.
 * Idempotent under races: only the request that closes the attempt grades it.
 */
export function assertNotPaused(attempt: Pick<AttemptRow, 'paused_at'>) {
  // Its own code: the page must keep unsaved answers and wait, not treat this as a closed section.
  if (attempt.paused_at) {
    throw new HttpError(423, 'Exam is paused by invigilator.', undefined, 'ATTEMPT_PAUSED');
  }
}

export async function assertAttemptDevice(userId: string, attemptId: string, client?: ClientContext): Promise<AttemptRow> {
  return guardDevice(await ownAttempt(userId, attemptId), client);
}

export async function assertGradesNotLockedTx(db: Db, orgId: string, assignmentId: string | null | undefined): Promise<void> {
  if (!assignmentId) return;
  const locked = (
    await db.query<{ grade_locked: boolean }>(
      `select grade_locked from campus.assignment_eval_policies where org_id = $1 and assignment_id = $2`,
      [orgId, assignmentId]
    )
  ).rows[0]?.grade_locked === true;
  if (locked) {
    throw new HttpError(
      423,
      'Grades are locked for this assignment. Unlock with a reason before making changes.',
      undefined,
      'GRADES_LOCKED'
    );
  }
}

async function finalize(attempt: AttemptRow, reason: 'manual' | 'timeout' | 'violations' | 'closed' | 'invigilator'): Promise<AttemptRow> {
  const closed = await asSystem(async (db) => {
    if (reason === 'timeout') {
      // The caller read the clock earlier: check again under the row lock, so a
      // pause or extra time granted since then is honoured.
      const now = (await db.query<AttemptRow>(`select * from public.test_attempts where id = $1 for update`, [attempt.id])).rows[0];
      if (now?.status === 'in_progress' && !timeIsUp(now)) {
        return { row: now, closedNow: false, needsJudge: false, codingAnswers: [] as Array<{ questionId: string; language: JudgedLanguage }> };
      }
    }
    const questions = await loadAttemptQuestions(db, attempt);
    const { rows } = await db.query<AttemptRow>(
      `update public.test_attempts
          set status = 'completed', submitted_at = least(now(), expires_at), submit_reason = $2
        where id = $1 and status = 'in_progress'
        returning *`,
      [attempt.id, reason]
    );
    if (!rows[0]) {
      const fresh = await db.query<AttemptRow>(`select * from public.test_attempts where id = $1`, [attempt.id]);
      return { row: fresh.rows[0], closedNow: false, needsJudge: false, codingAnswers: [] as Array<{ questionId: string; language: JudgedLanguage }> };
    }
    const coding = codingIds(questions);
    const written = new Set(questions.filter((q) => q.question_type === 'descriptive').map((q) => q.id));
    let needsJudge = false;
    const codingAnswers: Array<{ questionId: string; language: JudgedLanguage }> = [];
    const answers = (rows[0].answers ?? []).map((a) => {
      // Written answers wait for an evaluator.
      if (written.has(a.question_id) && a.text_value?.trim()) return { ...a, grading: 'pending' as const };
      if (!coding.has(a.question_id) || !a.code?.trim()) return a;
      needsJudge = true;
      if (a.language) {
        codingAnswers.push({ questionId: a.question_id, language: a.language as JudgedLanguage });
      }
      return { ...a, grading: 'pending' as const, tests_passed: null, tests_total: null };
    });
    const { totalScore, correctCount, totalMarks } = rescore(questions, answers);
    const receipt = receiptFor(attempt.id, new Date(rows[0].submitted_at!).toISOString(), answers);
    const updated = await db.query<AttemptRow>(
      `update public.test_attempts
          set answers = $2::jsonb, score = $3, correct_count = $4, total_marks = $5,
              receipt_code = coalesce(receipt_code, $6), receipt_hash = coalesce(receipt_hash, $7)
        where id = $1 returning *`,
      [attempt.id, JSON.stringify(answers), totalScore, correctCount, totalMarks, receipt.code, receipt.hash]
    );
    return { row: updated.rows[0], closedNow: true, needsJudge, codingAnswers };
  });
  if (!closed.closedNow || !closed.needsJudge) return closed.row;
  if (env.JUDGE0_URL && closed.codingAnswers.length > 0) {
    for (const item of closed.codingAnswers) {
      try {
        await enqueueCodingGradeJob({
          orgId: closed.row.org_id,
          attemptId: attempt.id,
          questionId: item.questionId,
          userId: closed.row.user_id,
          language: item.language,
        });
      } catch (err) {
        logger.error('Enqueueing coding grade job failed', { attemptId: attempt.id, questionId: item.questionId, error: err instanceof Error ? err.message : String(err) });
      }
    }
    return asSystem(async (db) => (await db.query<AttemptRow>(`select * from public.test_attempts where id = $1`, [attempt.id])).rows[0]);
  }
  try {
    await gradeCodingAnswers(attempt.id);
  } catch (err) {
    // The attempt is safely closed with coding marks pending; staff can regrade.
    logger.error('Grading coding answers failed', { attemptId: attempt.id, error: err instanceof Error ? err.message : String(err) });
  }
  return asSystem(async (db) => (await db.query<AttemptRow>(`select * from public.test_attempts where id = $1`, [attempt.id])).rows[0]);
}

/**
 * Judge the coding answers of a submitted attempt against every test (sample
 * and hidden) and rescore it. Answers already judged are kept unless `rejudge`.
 * If the judge is unavailable, those answers stay pending.
 * Callers must already have proven access to the attempt.
 */
export async function gradeCodingAnswers(attemptId: string, rejudge = false): Promise<{ judged: number; pending: number }> {
  // Phase 1: briefly lock the completed attempt to read its snapshot inputs safely,
  // then release the row lock before calling the external Judge0 HTTP service.
  const loaded = await asSystem(async (db) => {
    const attempt = (await db.query<AttemptRow>(
      `select * from public.test_attempts where id = $1 and status = 'completed' for update`,
      [attemptId]
    )).rows[0];
    if (!attempt) return null;
    await assertGradesNotLockedTx(db, attempt.org_id, attempt.assignment_id);
    const questions = await loadAttemptQuestions(db, attempt);
    const fromSnapshot = questions.some((q) => q.snapshot_test_cases !== undefined);
    const tests = fromSnapshot
      ? new Map(questions.filter((q) => q.question_type === 'coding').map((q) => [q.id, q.snapshot_test_cases ?? []]))
      : await loadTestCases(db, [...codingIds(questions)], true);
    return { attempt, questions, tests };
  });
  if (!loaded) return { judged: 0, pending: 0 };
  const { attempt, questions, tests } = loaded;
  const byId = new Map(questions.map((q) => [q.id, q]));

  let judged = 0;
  let pending = 0;
  let judgeDown = false;
  const verdicts = new Map<string, { grading: 'judged' | 'pending'; tests_passed?: number | null; tests_total?: number | null }>();

  // Phase 2: run Judge0 outside any DB lock.
  for (const a of attempt.answers ?? []) {
    const q = byId.get(a.question_id);
    if (!q || q.question_type !== 'coding' || !a.code?.trim() || (a.grading === 'judged' && !rejudge)) {
      continue;
    }
    const cases = toJudgeTests(tests.get(q.id) ?? []);
    const language = a.language as JudgedLanguage;
    if (!languagesOf(q.starter_code).includes(language)) {
      verdicts.set(a.question_id, { grading: 'judged', tests_passed: 0, tests_total: cases.length });
      judged++;
      continue;
    }
    if (judgeDown) {
      verdicts.set(a.question_id, { grading: 'pending' });
      pending++;
      continue;
    }
    try {
      const r = await judgeCode({ starterCode: q.starter_code, judgeConfig: q.judge_config }, a.code, language, cases);
      verdicts.set(a.question_id, { grading: 'judged', tests_passed: r.passed, tests_total: r.total });
      judged++;
    } catch (err) {
      if (!(err instanceof JudgeUnavailableError)) throw err;
      judgeDown = true;
      verdicts.set(a.question_id, { grading: 'pending' });
      pending++;
    }
  }

  if (verdicts.size === 0) return { judged, pending };

  // Phase 3: re-lock FOR UPDATE and merge ONLY coding verdict fields per question_id
  // so concurrent markAnswer edits to feedback, manual_marks, or other questions survive.
  await asSystem(async (db) => {
    const fresh = (await db.query<AttemptRow>(
      `select * from public.test_attempts where id = $1 and status = 'completed' for update`,
      [attemptId]
    )).rows[0];
    if (!fresh) return;
    await assertGradesNotLockedTx(db, fresh.org_id, fresh.assignment_id);
    const freshQuestions = await loadAttemptQuestions(db, fresh);
    const codingSet = codingIds(freshQuestions);
    const mergedAnswers: AnswerState[] = (fresh.answers ?? []).map((a) => {
      const v = verdicts.get(a.question_id);
      if (!v || !codingSet.has(a.question_id)) return a;
      if (!rejudge && a.grading === 'judged' && v.grading === 'pending') return a;
      const next: AnswerState = { ...a, grading: v.grading };
      if (v.tests_passed !== undefined) next.tests_passed = v.tests_passed;
      if (v.tests_total !== undefined) next.tests_total = v.tests_total;
      return next;
    });
    const { totalScore, correctCount, totalMarks } = rescore(freshQuestions, mergedAnswers);
    await db.query(
      `update public.test_attempts set answers = $2::jsonb, score = $3, correct_count = $4, total_marks = $5
        where id = $1 and status = 'completed'`,
      [attemptId, JSON.stringify(mergedAnswers), totalScore, correctCount, totalMarks]
    );
  });
  return { judged, pending };
}

/** Whether the test or its last timed section has run out. A pause freezes both clocks. */
function timeIsUp(attempt: AttemptRow) {
  return new Date(attempt.expires_at) <= clockNow(attempt) || Boolean(clockOf(attempt)?.finished);
}

/** The questions a student may currently see: the open section only, in a timed-section test. */
export function visibleQuestionIds(attempt: Pick<AttemptRow, 'question_order' | 'current_section' | 'section_started_at' | 'started_at' | 'expires_at' | 'paused_at'>): Set<string> | null {
  const clock = clockOf(attempt);
  return clock ? new Set(attempt.question_order!.sections![clock.index].questionIds) : null;
}

/** Where a timed-section attempt is now (null for tests without timed sections). */
function clockOf(attempt: Pick<AttemptRow, 'question_order' | 'current_section' | 'section_started_at' | 'started_at' | 'expires_at' | 'paused_at'>, now = clockNow(attempt)) {
  const sections = attempt.question_order?.sections;
  if (!sections?.length) return null;
  return sectionClock(
    sections,
    { index: attempt.current_section, startedAt: new Date(attempt.section_started_at ?? attempt.started_at) },
    new Date(attempt.expires_at),
    now
  );
}

/** Persist a section move. Only one request wins a race; the others re-read. */
async function moveToSection(attempt: AttemptRow, index: number, startedAt: Date): Promise<AttemptRow> {
  return asSystem(async (db) => {
    const { rows } = await db.query<AttemptRow>(
      `update public.test_attempts set current_section = $2, section_started_at = $3
        where id = $1 and status = 'in_progress' and current_section = $4
        returning *`,
      [attempt.id, index, startedAt.toISOString(), attempt.current_section]
    );
    return rows[0] ?? (await db.query<AttemptRow>(`select * from public.test_attempts where id = $1`, [attempt.id])).rows[0];
  });
}

/** Submit attempts whose time is up, and move timed sections on when their clock runs out. */
/** Snapshot the test's timed sections in authored order, each with this attempt's question order. */
async function timedSectionsFor(db: Db, testId: string, questions: QuestionRow[], dealt: string[]): Promise<SnapshotSection[]> {
  const { rows } = await db.query<{ id: string; name: string; duration_seconds: number | null }>(
    `select id, name, duration_seconds from public.test_sections where test_id = $1 order by sort_order, created_at`, [testId]);
  const sectionOf = new Map(questions.map((q) => [q.id, q.section_id]));
  const sections = rows
    .map((s) => ({ id: s.id, name: s.name, durationSeconds: s.duration_seconds ?? 0, questionIds: dealt.filter((id) => sectionOf.get(id) === s.id) }))
    .filter((s) => s.questionIds.length > 0);
  const placed = sections.reduce((n, s) => n + s.questionIds.length, 0);
  if (sections.length === 0 || placed !== dealt.length || sections.some((s) => s.durationSeconds <= 0)) {
    throw badRequest("This test's timed sections aren't set up completely yet. Ask your faculty.");
  }
  return sections;
}

async function closeIfExpired(attempt: AttemptRow): Promise<AttemptRow> {
  if (attempt.status !== 'in_progress') return attempt;
  if (timeIsUp(attempt)) return finalize(attempt, 'timeout');
  const clock = clockOf(attempt);
  if (!clock) return attempt;
  if (clock.index !== attempt.current_section) return moveToSection(attempt, clock.index, clock.startedAt);
  return attempt;
}

/** In a timed-section test, only the current section can be answered. */
function assertInCurrentSection(attempt: AttemptRow, questionId: string) {
  const clock = clockOf(attempt);
  if (!clock) return;
  const current = attempt.question_order!.sections![clock.index];
  // 423 (not 409): the attempt is still open, the student just moves on to the next section.
  if (!current.questionIds.includes(questionId)) throw new HttpError(423, 'That section has closed — its answers can no longer be changed.');
}

export async function startAttempt(
  userId: string,
  assignmentId: string,
  consent?: { rules: string[]; webcam?: boolean },
  client?: ClientContext
) {
  const assignment = await visibleAssignment(userId, assignmentId);
  if (!assignment) throw notFound('Assignment not found.');

  const now = new Date();
  if (now < new Date(assignment.opens_at)) throw badRequest('This test has not opened yet.');
  if (now >= new Date(assignment.closes_at)) throw badRequest('This test has closed.');

  const mine = await asUser(userId, async (db) => {
    const { rows } = await db.query<AttemptRow>(
      `select * from public.test_attempts where assignment_id = $1 and user_id = $2 order by attempt_number desc`,
      [assignmentId, userId]
    );
    return rows;
  });

  const open = mine.find((a) => a.status === 'in_progress');
  if (open) {
    const current = await guardDevice(await closeIfExpired(open), client);
    if (current.status === 'in_progress') return getAttemptView(userId, current.id, client);
  }

  const policy = normalizePolicy(assignment.proctoring);
  if (policy.enabled && !client?.deviceId) {
    throw new HttpError(400, 'Device identification (X-Device-Id) is required for this proctored exam.');
  }

  const accommodationRow = await asSystem(async (db) => (
    await db.query<{ extra_percent: number; extra_minutes_fixed: number; separate_attempt_allowed: boolean }>(
      `select extra_percent, extra_minutes_fixed, separate_attempt_allowed
         from campus.assignment_accommodations
        where assignment_id = $1 and user_id = $2`,
      [assignment.id, userId]
    )
  ).rows[0] ?? null);
  const separateBonus = accommodationRow?.separate_attempt_allowed ? 1 : 0;
  const maxAttemptsAllowed = assignment.max_attempts + separateBonus;

  const used = mine.length;
  if (used >= maxAttemptsAllowed) {
    throw new HttpError(409, maxAttemptsAllowed === 1 ? 'You have already taken this test.' : 'You have used all your attempts.');
  }

  const attemptId = randomUUID();
  await asSystem(async (db) => {
    // Paper versions: persisted per attempt at start and never recomputed from
    // the mutable roster order. Retakes reuse the student's previously assigned
    // version; first starts pick the least-assigned version under an advisory lock
    // so concurrent starts stay balanced without shifting if roster rows change.
    let version: number | null = null;
    if (assignment.paper_versions > 1) {
      await db.query(`select pg_advisory_xact_lock(hashtextextended('paper-version:' || $1, 0))`, [assignment.id]);
      const prev = mine.find((a) => a.question_order?.version);
      if (prev?.question_order?.version) {
        const parsed = prev.question_order.version.charCodeAt(0) - 65;
        if (parsed >= 0 && parsed < assignment.paper_versions) version = parsed;
      }
      if (version === null) {
        const { rows: counts } = await db.query<{ version: string; n: number }>(
          `select question_order->>'version' as version, count(distinct user_id)::int as n
             from public.test_attempts
            where assignment_id = $1 and question_order ? 'version'
            group by 1`,
          [assignment.id]
        );
        const byVer = new Map(counts.map((r) => [r.version, r.n]));
        let best = 0;
        let bestCount = Infinity;
        for (let v = 0; v < assignment.paper_versions; v++) {
          const cnt = byVer.get(String.fromCharCode(65 + v)) ?? 0;
          if (cnt < bestCount) {
            bestCount = cnt;
            best = v;
          }
        }
        version = best;
      }
    }
    const seed = version === null ? attemptId : `${assignment.id}:paper:${version}`;
    const test = await db.query<{ duration_seconds: number; section_time_locked: boolean; draw_count: number | null }>(
      `select duration_seconds, section_time_locked, draw_count from public.tests where id = $1`, [assignment.test_id]);
    const allQuestions = await loadQuestions(db, assignment.test_id);
    if (allQuestions.length === 0) throw badRequest('This test has no questions yet. Ask your faculty.');

    // Pools: deal N of M per section (seeded by this attempt), before ordering.
    const pools = await db.query<{ id: string; draw_count: number }>(
      `select id, draw_count from public.test_sections where test_id = $1 and draw_count is not null`, [assignment.test_id]);
    const drawCounts = new Map<string, number>(pools.rows.map((r) => [r.id, r.draw_count]));
    if (test.rows[0].draw_count) drawCounts.set('', test.rows[0].draw_count);
    const questions = drawFromPools(allQuestions, drawCounts, seed);

    // Accommodation: extra time (% and/or fixed minutes) for this student, on the test and on each timed section.
    const extraPercent = accommodationRow?.extra_percent ?? 0;
    const extraFixedSeconds = (accommodationRow?.extra_minutes_fixed ?? 0) * 60;
    const stretch = (seconds: number) => Math.ceil(seconds * (1 + extraPercent / 100));

    let duration = assignment.duration_seconds ?? test.rows[0].duration_seconds;
    const order: AttemptRow['question_order'] & object = buildAttemptOrder(
      questions,
      { shuffleQuestions: assignment.shuffle_questions, shuffleOptions: assignment.shuffle_options },
      seed
    );
    if (version !== null) order.version = String.fromCharCode(65 + version);
    if (test.rows[0].section_time_locked) {
      const timed = await timedSectionsFor(db, assignment.test_id, questions, order.questionIds);
      const perSectionFixed = timed.length > 0 ? Math.ceil(extraFixedSeconds / timed.length) : 0;
      order.sections = timed.map((x) => ({ ...x, durationSeconds: stretch(x.durationSeconds) + perSectionFixed }));
      // A timed-section test lasts exactly as long as its sections.
      duration = order.sections.reduce((sum, x) => sum + x.durationSeconds, 0);
    } else {
      duration = stretch(duration) + extraFixedSeconds;
    }
    // Extra time may run past the closing time by the same proportion plus fixed accommodation minutes.
    const baseWithoutFixed = Math.max(0, duration - extraFixedSeconds);
    const closesBy = new Date(
      new Date(assignment.closes_at).getTime()
      + (Math.ceil(baseWithoutFixed * extraPercent / (100 + extraPercent)) + extraFixedSeconds) * 1000
    );
    const initialAnswers: AnswerState[] = order.questionIds.map((id) => ({
      question_id: id, status: 'not_visited', selected_options: null, nat_value: null,
    }));
    const totalMarks = questions.reduce((sum, q) => sum + Number(q.marks), 0);

    try {
      await db.query(
        `insert into public.test_attempts
           (id, user_id, test_id, assignment_id, org_id, attempt_number, status, started_at,
            expires_at, answers, total_questions, total_marks, question_order, current_section, section_started_at, consent,
            device_id, start_ip, device_info)
         values ($1, $2, $3, $4, $5, $6, 'in_progress', now(),
                 least(now() + make_interval(secs => $7::int), $8::timestamptz), $9::jsonb, $10, $11, $12::jsonb, 0, now(), $13::jsonb,
                 $14, $15::inet, $16::jsonb)`,
        [attemptId, userId, assignment.test_id, assignment.id, assignment.org_id, used + 1,
         duration, closesBy.toISOString(), JSON.stringify(initialAnswers), questions.length, totalMarks, JSON.stringify(order),
         consent ? JSON.stringify({
           at: new Date().toISOString(),
           rules: consent.rules,
           ...(consent.webcam !== undefined ? { webcam: consent.webcam } : {}),
         }) : null,
         client?.deviceId ?? null, client?.ip ?? null, client?.info ? JSON.stringify(client.info) : null]
      );
    } catch (err) {
      if ((err as { code?: string }).code === '23505') {
        // A parallel request started it first, or a practice attempt of the same test is open.
        throw new HttpError(409, 'This test is already open in another tab. Close it there or finish it first.');
      }
      throw err;
    }

    // Freeze immutable question, answer-key, marks, rubric & test-case snapshots
    // so live test edits or regrades can never alter this attempt's marks.
    const allTestCases = await loadTestCases(db, [...codingIds(questions)], true);
    const byId = new Map(questions.map((q) => [q.id, q]));
    const sectionIndexByQ = new Map<string, number>();
    if (order.sections) {
      order.sections.forEach((sec, si) => sec.questionIds.forEach((qid) => sectionIndexByQ.set(qid, si)));
    }
    for (let i = 0; i < order.questionIds.length; i++) {
      const q = byId.get(order.questionIds[i]);
      if (!q) continue;
      const cases = (allTestCases.get(q.id) ?? []).map((t) => ({
        input: t.input,
        expected_output: t.expected_output,
        is_sample: t.is_sample,
      }));
      await db.query(
        `insert into public.test_attempt_questions
           (attempt_id, question_id, sort_order, section_id, section_name, section_index,
            question_group_id, stimulus, question_type, body, options, correct_options,
            nat_answer, nat_tolerance, marks, negative_marks, starter_code, judge_config,
            text_answers, rubric, max_words, tags, topic, test_cases)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12::jsonb,
                 $13, $14, $15, $16, $17::jsonb, $18::jsonb, $19::jsonb, $20, $21, $22, $23, $24::jsonb)`,
        [attemptId, q.id, i, q.section_id, q.section_name, sectionIndexByQ.get(q.id) ?? null,
         q.question_group_id, q.stimulus, q.question_type, q.body,
         q.options ? JSON.stringify(q.options) : null,
         q.correct_options ? JSON.stringify(q.correct_options) : null,
         q.nat_answer, q.nat_tolerance ?? 0, q.marks, q.negative_marks ?? 0,
         JSON.stringify(q.starter_code ?? {}), JSON.stringify(q.judge_config ?? {}),
         q.text_answers ? JSON.stringify(q.text_answers) : null,
         q.rubric ?? null, q.max_words ?? null, q.tags ?? [], q.topic ?? null,
         JSON.stringify(cases)]
      );
    }
  });

  if (client?.deviceId) {
    try {
      await recordDevice(userId, client);
    } catch (err) {
      logger.warn('Failed to record device on attempt start', { userId, error: err instanceof Error ? err.message : String(err) });
    }
  }

  return getAttemptView(userId, attemptId, client);
}

/** Progress of an attempt for staff views (answered count, current timed section). */
export function attemptProgress(attempt: AttemptRow) {
  const answered = (attempt.answers ?? []).filter((x) => x.status === 'answered' || x.status === 'answered_marked').length;
  const clock = attempt.status === 'in_progress' ? clockOf(attempt) : null;
  const section = clock ? attempt.question_order!.sections![clock.index] : null;
  return {
    answered,
    total: attempt.total_questions,
    section: clock && section ? { index: clock.index, count: attempt.question_order!.sections!.length, name: section.name, endsAt: clock.endsAt.toISOString() } : null,
  };
}

export type { AttemptRow };

/** The student is still here: the live board shows who has dropped off. */
async function touch(attemptId: string) {
  await asSystem((db) => db.query(`update public.test_attempts set last_seen_at = now() where id = $1 and status = 'in_progress'`, [attemptId]));
}

/** The server's clock for an attempt, as the exam page needs it. */
function timingOf(attempt: AttemptRow) {
  const clock = attempt.status === 'in_progress' ? clockOf(attempt) : null;
  return {
    expiresAt: attempt.expires_at,
    currentSection: clock ? { index: clock.index, endsAt: clock.endsAt.toISOString() } : null,
    pausedAt: attempt.status === 'in_progress' ? attempt.paused_at ?? null : null,
    serverNow: new Date().toISOString(),
  };
}

export async function heartbeat(userId: string, attemptId: string, client?: ClientContext) {
  const attempt = await guardDevice(await closeIfExpired(await ownAttempt(userId, attemptId)), client);
  if (attempt.status === 'in_progress') await touch(attemptId);
  return { status: attempt.status, ...timingOf(attempt) };
}

/**
 * Give one student extra time (e.g. after a power cut). Also extends the
 * current timed section, so the minutes land where the student is.
 * Callers must already have proven the invigilator may act on this attempt.
 */
export async function extendAttempt(
  attemptId: string,
  minutes: number,
  audit?: { orgId: string; actorId: string; reason: string }
) {
  return asSystem(async (db) => {
    const extended = await extendAttempts(db, [attemptId], minutes);
    if (extended.length === 0) throw new HttpError(409, 'This attempt has already ended.');
    const { rows } = await db.query<AttemptRow>(`select * from public.test_attempts where id = $1`, [attemptId]);
    if (audit) {
      await db.query(
        `insert into campus.attempt_adjustments (org_id, attempt_id, kind, minutes, reason, actor_id) values ($1, $2, 'extend', $3, $4, $5)`,
        [audit.orgId, attemptId, minutes, audit.reason, audit.actorId]
      );
      await db.query(
        `insert into campus.audit_log (org_id, actor_id, action, entity, entity_id, summary, changes)
         values ($1, $2, 'update', 'assignments', $3, $4, $5::jsonb)`,
        [audit.orgId, audit.actorId, rows[0].assignment_id ?? attemptId, `Extended attempt by ${minutes} min`,
         JSON.stringify({ attemptId, minutes, reason: audit.reason, expiresAt: rows[0].expires_at })]
      );
    }
    return rows[0];
  });
}

/** End an attempt now (e.g. malpractice). Scored on what was saved. Atomic adjustment write when audit supplied. */
export async function forceSubmitAttempt(attemptId: string, audit?: { orgId: string; actorId: string; reason: string }) {
  const locked = await asSystem(async (db) => {
    const attempt = (await db.query<AttemptRow>(
      `select * from public.test_attempts where id = $1 for update`, [attemptId]
    )).rows[0];
    if (!attempt || attempt.status !== 'in_progress') throw new HttpError(409, 'This attempt has already ended.');
    if (audit) {
      await db.query(
        `insert into campus.attempt_adjustments (org_id, attempt_id, kind, reason, actor_id) values ($1, $2, 'force_submit', $3, $4)`,
        [audit.orgId, attemptId, audit.reason, audit.actorId]
      );
    }
    return attempt;
  });
  return finalize(locked, 'invigilator');
}

/** Background sweeper: auto-submits abandoned expired Campus attempts. */
export async function sweepExpiredAttempts(limit = 50): Promise<number> {
  const expired = await asSystem(async (db) => (await db.query<AttemptRow>(
    `select * from public.test_attempts
      where status = 'in_progress' and assignment_id is not null and paused_at is null and expires_at <= now()
      order by expires_at asc
      limit $1`,
    [limit]
  )).rows);
  let closed = 0;
  for (const a of expired) {
    try {
      await finalize(a, 'timeout');
      closed++;
    } catch (err) {
      logger.error('sweepExpiredAttempts failed', { attemptId: a.id, error: err instanceof Error ? err.message : String(err) });
    }
  }
  return closed;
}

export async function getAttemptView(userId: string, attemptId: string, client?: ClientContext) {
  const attempt = await guardDevice(await closeIfExpired(await ownAttempt(userId, attemptId)), client);
  if (attempt.status === 'in_progress') await touch(attemptId);
  const assignment = await assignmentFor(attempt);
  const policy = normalizePolicy(assignment.proctoring);
  const released = (await asSystem((db) => releasedToStudent(db, userId, [assignment]))).has(assignment.id);

  const questions = attempt.status === 'in_progress' || released
    ? await asSystem((db) => loadAttemptQuestions(db, attempt))
    : [];
  const byId = new Map(questions.map((q) => [q.id, q]));
  const order = attempt.question_order ?? { questionIds: questions.map((q) => q.id), optionOrder: {} };

  const samples = attempt.status === 'in_progress'
    ? (questions.some((q) => q.snapshot_test_cases !== undefined)
        ? new Map(questions.filter((q) => q.question_type === 'coding').map((q) => [q.id, (q.snapshot_test_cases ?? []).filter((t) => t.is_sample)]))
        : await asSystem((db) => loadTestCases(db, [...codingIds(questions)], false)))
    : new Map<string, TestCaseRow[]>();

  // Timed sections: only the current section's questions are sent.
  const clock = attempt.status === 'in_progress' ? clockOf(attempt) : null;
  const visible = attempt.status === 'in_progress' ? visibleQuestionIds(attempt) : null;

  const publicQuestions = attempt.status === 'in_progress'
    ? order.questionIds.filter((id) => byId.has(id) && (!visible || visible.has(id))).map((id) => {
        const q = byId.get(id)!;
        const optionIds = order.optionOrder[id];
        const options = q.options && optionIds
          ? optionIds.map((oid) => q.options!.find((o) => o.id === oid)!).filter(Boolean)
          : q.options;
        // Correct answers never leave the server while the attempt is open.
        return {
          id: q.id, type: q.question_type, body: q.body, options,
          marks: Number(q.marks), negativeMarks: Number(q.negative_marks ?? 0),
          section: q.section_name, passage: q.stimulus,
          ...(q.question_type === 'descriptive' && q.max_words ? { maxWords: q.max_words } : {}),
          // Coding: starter code and sample tests only — hidden tests stay on the server.
          ...(q.question_type === 'coding' ? {
            languages: languagesOf(q.starter_code),
            starterCode: q.starter_code,
            samples: (samples.get(q.id) ?? []).map((t) => ({ input: t.input, expected: t.expected_output })),
          } : {}),
        };
      })
    : [];

  return {
    attemptId: attempt.id,
    assignment: { id: assignment.id, title: assignment.title, instructions: assignment.instructions, closesAt: assignment.closes_at },
    status: attempt.status,
    attemptNumber: attempt.attempt_number,
    startedAt: attempt.started_at,
    expiresAt: attempt.expires_at,
    serverNow: new Date().toISOString(),
    pausedAt: attempt.status === 'in_progress' ? attempt.paused_at ?? null : null,
    proctoring: policy,
    consent: attempt.consent ?? null,
    violationCount: attempt.violation_count,
    questions: publicQuestions,
    answers: attempt.status === 'in_progress' ? (attempt.answers ?? []).filter((a) => !visible || visible.has(a.question_id)) : undefined,
    sections: order.sections?.map((x) => ({ id: x.id, name: x.name, durationSeconds: x.durationSeconds, questionCount: x.questionIds.length })) ?? null,
    currentSection: clock ? { index: clock.index, endsAt: clock.endsAt.toISOString() } : null,
    submitReason: attempt.submit_reason,
    paperVersion: order.version ?? null,
    receipt: attempt.status === 'completed' && attempt.receipt_code
      ? {
          code: attempt.receipt_code,
          submittedAt: attempt.submitted_at,
          answeredCount: (attempt.answers ?? []).filter((a) => a.status === 'answered' || a.status === 'answered_marked').length,
          totalQuestions: attempt.total_questions,
          sha256: attempt.receipt_hash ?? null,
        }
      : null,
    result: attempt.status === 'completed' ? resultView(attempt, released, questions, order.questionIds) : undefined,
  };
}

function resultView(attempt: AttemptRow, released: boolean, questions: QuestionRow[], dealtOrder: string[]) {
  if (!released) return { released: false as const };
  // Report questions in the order this student saw them (shuffled per attempt).
  const position = new Map(dealtOrder.map((id, i) => [id, i]));
  const ordered = [...questions].sort((a, b) => (position.get(a.id) ?? Infinity) - (position.get(b.id) ?? Infinity));
  const scored = scoreAttempt(ordered.map(toScoring), attempt.answers ?? []);
  return {
    released: true as const,
    score: Number(attempt.score),
    totalMarks: Number(attempt.total_marks),
    correctCount: attempt.correct_count,
    totalQuestions: attempt.total_questions,
    // Evaluators' comments, per question and on the whole attempt.
    perQuestion: scored.perQuestion.map((r) => {
      const a = (attempt.answers ?? []).find((x) => x.question_id === r.questionId);
      return a?.feedback ? { ...r, feedback: a.feedback } : r;
    }),
    feedback: attempt.feedback ?? null,
  };
}

export async function saveAnswer(
  userId: string,
  attemptId: string,
  questionId: string,
  payload: {
    selectedOptions?: string[] | null; natValue?: number | null; code?: string | null; language?: string | null;
    textValue?: string | null; markedForReview?: boolean;
  },
  client?: ClientContext
) {
  const attempt = await guardDevice(await closeIfExpired(await ownAttempt(userId, attemptId)), client);
  if (attempt.status !== 'in_progress') throw new HttpError(409, 'Time is up — this attempt has been submitted.');
  assertNotPaused(attempt);

  return asSystem(async (db) => {
    const locked = (await db.query<AttemptRow>(
      `select * from public.test_attempts where id = $1 for update`,
      [attemptId]
    )).rows[0];
    if (locked?.status === 'in_progress') assertNotPaused(locked);
    if (!locked || locked.status !== 'in_progress' || new Date(locked.expires_at) <= new Date()) {
      throw new HttpError(409, 'Time is up — this attempt has been submitted.');
    }
    if (
      locked.question_order?.adaptiveBranches
      && Object.prototype.hasOwnProperty.call(locked.question_order.adaptiveBranches, questionId)
    ) {
      throw new HttpError(423, 'This question has already been branched and its answer can no longer be changed.');
    }
    assertInCurrentSection(locked, questionId);

    const answers: AnswerState[] = locked.answers ?? [];
    const idx = answers.findIndex((a) => a.question_id === questionId);
    if (idx < 0) throw badRequest('That question is not part of this test.');

    const snap = (await db.query<Pick<QuestionRow, 'options' | 'question_type' | 'starter_code' | 'max_words'>>(
      `select options, question_type, starter_code, max_words from public.test_attempt_questions where attempt_id = $1 and question_id = $2`,
      [attemptId, questionId]
    )).rows[0];
    const question = snap ?? (await db.query<Pick<QuestionRow, 'options' | 'question_type' | 'starter_code' | 'max_words'>>(
      `select options, question_type, starter_code, max_words from public.testseries_questions where id = $1`, [questionId]
    )).rows[0];
    if (!question) throw badRequest('That question is not part of this test.');

    if (question.question_type === 'coding') {
      if (payload.selectedOptions?.length || (payload.natValue !== undefined && payload.natValue !== null)) {
        throw badRequest('This is a coding question — save code, not an option.');
      }
      const previous = answers[idx];
      const code = payload.code !== undefined ? payload.code : previous.code ?? null;
      const language = payload.language !== undefined ? payload.language : previous.language ?? null;
      if (code && (!language || !languagesOf(question.starter_code).includes(language as JudgedLanguage))) {
        throw badRequest('Pick one of the languages this question allows.');
      }
      const hasCode = Boolean(code?.trim());
      answers[idx] = {
        question_id: questionId,
        status: hasCode ? (payload.markedForReview ? 'answered_marked' : 'answered') : (payload.markedForReview ? 'marked_for_review' : 'visited'),
        selected_options: null,
        nat_value: null,
        code,
        language,
      };
    } else if (TEXT_TYPES.has(question.question_type)) {
      if (payload.code || payload.selectedOptions?.length || (payload.natValue !== undefined && payload.natValue !== null)) {
        throw badRequest('Type your answer for this question.');
      }
      const previous = answers[idx];
      const text = payload.textValue !== undefined ? payload.textValue : previous.text_value ?? null;
      if (text && text.length > MAX_TEXT_ANSWER) throw badRequest('That answer is too long.');
      if (text && question.question_type === 'fib' && text.length > 500) throw badRequest('Keep this answer short — a word or a phrase.');
      if (text && question.max_words && wordCount(text) > question.max_words) {
        throw badRequest(`Keep your answer within ${question.max_words} words.`);
      }
      const hasText = Boolean(text?.trim());
      answers[idx] = {
        question_id: questionId,
        status: hasText ? (payload.markedForReview ? 'answered_marked' : 'answered') : (payload.markedForReview ? 'marked_for_review' : 'visited'),
        selected_options: null,
        nat_value: null,
        text_value: text,
      };
    } else {
      if (payload.code) throw badRequest('Only coding questions take code.');
      if (payload.textValue) throw badRequest('Pick an option for this question.');
      const previous = answers[idx];
      if (question.question_type === 'nat') {
        if (payload.selectedOptions?.length) throw badRequest('Enter a number for this question.');
        const natValue = payload.natValue !== undefined ? payload.natValue : previous.nat_value ?? null;
        const hasAnswer = natValue !== null && natValue !== undefined;
        answers[idx] = {
          question_id: questionId,
          status: hasAnswer
            ? (payload.markedForReview ? 'answered_marked' : 'answered')
            : (payload.markedForReview ? 'marked_for_review' : 'visited'),
          selected_options: null,
          nat_value: natValue,
        };
      } else {
        if (payload.natValue !== undefined && payload.natValue !== null) throw badRequest('Pick an option for this question.');
        const selectedOptions = payload.selectedOptions !== undefined
          ? (payload.selectedOptions?.length ? [...new Set(payload.selectedOptions)] : null)
          : previous.selected_options ?? null;
        if (selectedOptions?.length) {
          const ids = new Set((question.options ?? []).map((o) => o.id));
          const single = question.question_type === 'mcq' || question.question_type === 'tf';
          const valid = selectedOptions.every((o) => ids.has(o)) && (!single || selectedOptions.length === 1);
          if (!valid) throw badRequest('That answer is not one of the options.');
        }
        const hasAnswer = Boolean(selectedOptions?.length);
        answers[idx] = {
          question_id: questionId,
          status: hasAnswer
            ? (payload.markedForReview ? 'answered_marked' : 'answered')
            : (payload.markedForReview ? 'marked_for_review' : 'visited'),
          selected_options: selectedOptions,
          nat_value: null,
        };
      }
    }
    const status = answers[idx].status;

    await db.query(
      `update public.test_attempts set answers = $2::jsonb, last_seen_at = now()
        where id = $1`,
      [attemptId, JSON.stringify(answers)]
    );
    return { questionId, status };
  });
}

// One sample run per attempt at a time, and not more often than this.
const RUN_INTERVAL_MS = 3_000;
const lastRun = new Map<string, number>();

/** Run code on a coding question's SAMPLE tests while the attempt is open. Never scores. */
export async function runSamples(userId: string, attemptId: string, questionId: string, payload: { code: string; language: string }, client?: ClientContext) {
  const attempt = await guardDevice(await closeIfExpired(await ownAttempt(userId, attemptId)), client);
  if (attempt.status !== 'in_progress') throw new HttpError(409, 'Time is up — this attempt has been submitted.');
  assertNotPaused(attempt);
  if (!(attempt.answers ?? []).some((a) => a.question_id === questionId)) throw badRequest('That question is not part of this test.');
  assertInCurrentSection(attempt, questionId);

  const now = Date.now();
  if (now - (lastRun.get(attemptId) ?? 0) < RUN_INTERVAL_MS) throw new HttpError(429, 'Wait a moment before running again.');
  lastRun.set(attemptId, now);
  if (lastRun.size > 10_000) for (const [k, t] of lastRun) if (now - t > 60_000) lastRun.delete(k);

  const { question, samples } = await asSystem(async (db) => {
    const snap = (await db.query<Pick<QuestionRow, 'question_type' | 'starter_code' | 'judge_config'> & { test_cases: Array<{ input: string; expected_output: string; is_sample: boolean }> }>(
      `select question_type, starter_code, judge_config, test_cases from public.test_attempt_questions where attempt_id = $1 and question_id = $2`,
      [attemptId, questionId]
    )).rows[0];
    if (snap) {
      return {
        question: snap,
        samples: (snap.test_cases ?? []).filter((t) => t.is_sample).map((t) => ({ question_id: questionId, ...t })),
      };
    }
    const q = (await db.query<Pick<QuestionRow, 'question_type' | 'starter_code' | 'judge_config'>>(
      `select question_type, starter_code, judge_config from public.testseries_questions where id = $1`, [questionId]
    )).rows[0];
    return { question: q, samples: (await loadTestCases(db, [questionId], false)).get(questionId) ?? [] };
  });
  if (!question || question.question_type !== 'coding') throw badRequest('Only coding questions can be run.');
  if (!languagesOf(question.starter_code).includes(payload.language as JudgedLanguage)) {
    throw badRequest('Pick one of the languages this question allows.');
  }
  if (samples.length === 0) throw badRequest('This question has no sample tests to run.');
  try {
    return await judgeCode({ starterCode: question.starter_code, judgeConfig: question.judge_config }, payload.code, payload.language as JudgedLanguage, toJudgeTests(samples));
  } catch (err) {
    if (err instanceof JudgeUnavailableError) throw new HttpError(503, 'Running code is not available right now. Your code is saved and will be graded after you submit.');
    throw err;
  }
}

export async function recordEvent(userId: string, attemptId: string, type: ProctoringEventType, client?: ClientContext) {
  if (SERVER_ONLY_EVENTS.includes(type)) throw badRequest('That event is recorded by the server.');
  const attempt = await guardDevice(await ownAttempt(userId, attemptId), client);
  return recordEventInternal(attempt, type, client);
}

/** Records a proctoring event (with the IP and device) and applies the policy. */
async function recordEventInternal(attempt: AttemptRow, type: ProctoringEventType, client?: ClientContext) {
  const attemptId = attempt.id;
  const userId = attempt.user_id;
  if (attempt.status !== 'in_progress') return { severity: null, violationCount: attempt.violation_count, autoSubmitted: false };
  const assignment = await assignmentFor(attempt);
  const policy = normalizePolicy(assignment.proctoring);
  if (!policy.enabled) return { severity: null, violationCount: attempt.violation_count, autoSubmitted: false };
  const details = JSON.stringify({ ip: client?.ip ?? null, device_id: client?.deviceId ?? null });

  const result = await asSystem(async (db) => {
    const locked = (await db.query<AttemptRow>(`select * from public.test_attempts where id = $1 for update`, [attemptId])).rows[0];
    if (!locked || locked.status !== 'in_progress') {
      return { severity: null, violationCount: locked?.violation_count ?? attempt.violation_count, alreadyClosed: true };
    }
    const { rows } = await db.query<{ n: string }>(
      `select count(*) as n from campus.proctoring_events
        where attempt_id = $1 and event_type in ('tab_switch', 'window_blur', 'fullscreen_exit')`,
      [attemptId]
    );
    const sev = countsAsLeave(type) ? classifyEvent(type, Number(rows[0].n), policy) : classifyEvent(type, 0, policy);
    await db.query(
      `insert into campus.proctoring_events (org_id, attempt_id, user_id, event_type, severity, details) values ($1, $2, $3, $4, $5, $6::jsonb)`,
      [locked.org_id, attemptId, userId, type, sev, details]
    );
    let violationCount = locked.violation_count;
    if (sev === 'violation') {
      violationCount = (await db.query<{ violation_count: number }>(
        `update public.test_attempts set violation_count = violation_count + 1 where id = $1 returning violation_count`,
        [attemptId]
      )).rows[0].violation_count;
    }
    return { severity: sev, violationCount, alreadyClosed: false };
  });

  if (result.alreadyClosed) {
    return { severity: null, violationCount: result.violationCount, maxViolations: policy.maxViolations, autoSubmitted: false };
  }
  const { severity, violationCount } = result;

  let autoSubmitted = false;
  if (shouldAutoSubmit(violationCount, policy)) {
    await finalize({ ...attempt, violation_count: violationCount }, 'violations');
    autoSubmitted = true;
  }
  return { severity, violationCount, maxViolations: policy.maxViolations, autoSubmitted };
}

/**
 * A webcam photo from the exam page (only when the test's policy asks for them
 * and consent wasn't explicitly refused). JPEG, at most SNAPSHOT_LIMITS.maxBytes,
 * at most perAttempt per attempt and no closer than minGapSeconds apart.
 */
export async function saveSnapshot(userId: string, attemptId: string, image: Buffer, client?: ClientContext) {
  const attempt = await guardDevice(await ownAttempt(userId, attemptId), client);
  if (attempt.status !== 'in_progress') throw badRequest('This attempt has finished.');
  const policy = normalizePolicy((await assignmentFor(attempt)).proctoring);
  if (!policy.webcamSnapshots) throw badRequest('This test does not use webcam snapshots.');
  if (attempt.consent && attempt.consent.webcam === false) throw badRequest('Webcam consent was declined for this attempt.');
  if (image.length > SNAPSHOT_LIMITS.maxBytes) throw new HttpError(413, 'That photo is too large.');
  if (image.length < 500 || image[0] !== 0xff || image[1] !== 0xd8 || image[2] !== 0xff) throw badRequest('Send a JPEG photo.');
  return asSystem(async (db) => {
    const locked = (await db.query<AttemptRow>(`select * from public.test_attempts where id = $1 for update`, [attempt.id])).rows[0];
    if (!locked || locked.status !== 'in_progress') throw badRequest('This attempt has finished.');
    const { rows } = await db.query<{ n: number; last: string | null }>(
      `select count(*)::int as n, max(taken_at) as last from campus.proctoring_snapshots where attempt_id = $1`, [attempt.id]);
    if (rows[0].n >= SNAPSHOT_LIMITS.perAttempt) return { saved: false, remaining: 0 };
    if (rows[0].last && Date.now() - new Date(rows[0].last).getTime() < SNAPSHOT_LIMITS.minGapSeconds * 1000) {
      throw new HttpError(429, 'Too soon after the last photo.');
    }
    await db.query(
      `insert into campus.proctoring_snapshots (org_id, attempt_id, user_id, image, ip, device_id) values ($1, $2, $3, $4, $5::inet, $6)`,
      [attempt.org_id, attempt.id, userId, image, client?.ip ?? null, client?.deviceId ?? null]);
    return { saved: true, remaining: SNAPSHOT_LIMITS.perAttempt - rows[0].n - 1 };
  });
}

/** Finish the current timed section early; the next one starts now (the last one submits the test). */
export async function finishCurrentSection(userId: string, attemptId: string, client?: ClientContext) {
  const attempt = await guardDevice(await closeIfExpired(await ownAttempt(userId, attemptId)), client);
  if (attempt.status !== 'in_progress') return getAttemptView(userId, attemptId, client);
  assertNotPaused(attempt);
  if (!attempt.question_order?.sections?.length) throw badRequest('This test has no timed sections.');
  const now = new Date();
  const next = finishSection(
    attempt.question_order.sections,
    { index: attempt.current_section, startedAt: new Date(attempt.section_started_at ?? attempt.started_at) },
    new Date(attempt.expires_at),
    now
  );
  if (next.finished) await finalize(attempt, 'manual');
  else await moveToSection(attempt, next.index, next.startedAt);
  return getAttemptView(userId, attemptId, client);
}

export async function submitAttempt(userId: string, attemptId: string, client?: ClientContext) {
  const attempt = await guardDevice(await ownAttempt(userId, attemptId), client);
  if (attempt.status === 'in_progress') {
    assertNotPaused(attempt);
    const expired = new Date(attempt.expires_at) <= new Date();
    await finalize(attempt, expired ? 'timeout' : 'manual');
  }
  return getAttemptView(userId, attemptId, client);
}

/**
 * An evaluator's marks and/or comment on one answer of a submitted attempt,
 * then a rescore. `marks: null` clears a manual mark (back to automatic, or
 * pending for written answers). Callers must already have proven access.
 */
export async function markAnswer(
  attemptId: string,
  questionId: string,
  change: { marks?: number | null; feedback?: string | null },
  audit?: { orgId: string; actorId: string }
) {
  return asSystem(async (db) => {
    const attempt = (await db.query<AttemptRow>(`select * from public.test_attempts where id = $1 for update`, [attemptId])).rows[0];
    if (!attempt) throw notFound('Attempt not found.');
    if (attempt.status !== 'completed') throw new HttpError(409, 'Marks can be given once the attempt is submitted.');
    await assertGradesNotLockedTx(db, attempt.org_id, attempt.assignment_id);
    const questions = await loadAttemptQuestions(db, attempt);
    const q = questions.find((x) => x.id === questionId);
    if (!q) throw badRequest('That question is not part of this attempt.');
    if (q.question_type === 'coding' && change.marks !== undefined) throw badRequest('Coding answers are marked by the judge. Use regrade instead.');
    if (change.marks !== undefined && change.marks !== null && (change.marks < 0 || change.marks > Number(q.marks))) {
      throw badRequest(`Give between 0 and ${Number(q.marks)} marks.`);
    }
    const answers = (attempt.answers ?? []).map((a) => {
      if (a.question_id !== questionId) return a;
      const next: AnswerState = { ...a };
      if (change.feedback !== undefined) next.feedback = change.feedback?.trim() || null;
      if (change.marks !== undefined) {
        next.manual_marks = change.marks;
        if (q.question_type === 'descriptive') next.grading = change.marks === null ? 'pending' : 'judged';
      }
      return next;
    });
    if (!answers.some((a) => a.question_id === questionId)) throw badRequest('That question is not part of this attempt.');
    const { totalScore, correctCount, totalMarks } = rescore(questions, answers);
    const { rows } = await db.query<AttemptRow>(
      `update public.test_attempts set answers = $2::jsonb, score = $3, correct_count = $4, total_marks = $5 where id = $1 returning *`,
      [attemptId, JSON.stringify(answers), totalScore, correctCount, totalMarks]);
    if (audit) {
      await db.query(
        `insert into campus.attempt_adjustments (org_id, attempt_id, kind, reason, actor_id, question_id) values ($1, $2, $3, $4, $5, $6)`,
        [audit.orgId, attemptId, change.marks !== undefined ? 'grade' : 'feedback',
         change.marks !== undefined ? `Marked ${change.marks === null ? 'cleared' : `${change.marks}/${Number(q.marks)}`}` : 'Comment added',
         audit.actorId, questionId]
      );
    }
    return { attempt: rows[0], maxMarks: Number(q.marks) };
  });
}

export async function setAttemptFeedback(attemptId: string, feedback: string | null, audit?: { orgId: string; actorId: string }) {
  return asSystem(async (db) => {
    const cur = (await db.query<{ org_id: string; assignment_id: string | null; status: string }>(
      `select org_id, assignment_id, status from public.test_attempts where id = $1 for update`,
      [attemptId]
    )).rows[0];
    if (!cur || cur.status !== 'completed') throw new HttpError(409, 'Feedback can be given once the attempt is submitted.');
    await assertGradesNotLockedTx(db, cur.org_id, cur.assignment_id);
    const { rows } = await db.query<AttemptRow>(
      `update public.test_attempts set feedback = $2 where id = $1 and status = 'completed' returning *`, [attemptId, feedback?.trim() || null]);
    if (!rows[0]) throw new HttpError(409, 'Feedback can be given once the attempt is submitted.');
    if (audit) {
      await db.query(
        `insert into campus.attempt_adjustments (org_id, attempt_id, kind, reason, actor_id) values ($1, $2, 'feedback', 'Overall feedback updated', $3)`,
        [audit.orgId, attemptId, audit.actorId]
      );
    }
    return rows[0];
  });
}

async function loadMarkingQuestions(db: Db, testId: string): Promise<MarkingQuestion[]> {
  return (await db.query<MarkingQuestion>(
    `select * from (
       select q.id, q.question_type as type, q.body, q.marks, q.rubric, q.text_answers, q.max_words, q.judge_config,
              row_number() over (order by s.sort_order nulls first, tq.sort_order, q.id)::int as number
         from public.test_questions tq
         join public.testseries_questions q on q.id = tq.question_id
         left join public.test_sections s on s.id = tq.section_id
        where tq.test_id = $1) x
      where x.type in ('descriptive', 'fib') order by x.number`, [testId])).rows;
}

/** Questions of a test with their marking information, for evaluators (matches loadQuestions order). */
export async function markingQuestions(testId: string) {
  return asSystem((db) => loadMarkingQuestions(db, testId));
}

/** A test's questions in the shape item analysis needs (answers included — staff only). */
export async function analysisQuestions(testId: string) {
  return asSystem(async (db) => (await loadQuestions(db, testId)).map((q, i) => ({
    ...toScoring(q),
    options: q.options, tags: q.tags ?? [], topic: q.topic,
    number: i + 1, body: q.body, section: q.section_name,
  })));
}

/**
 * Snapshot-first question loader for analytics: uses S1 immutable
 * public.test_attempt_questions rows for the given attempts, falling back to
 * live testseries_questions ONLY when there are no attempts or an attempt
 * predates S1 snapshots (zero snapshot rows).
 */
export async function analysisQuestionsForAttempts(testId: string, attemptIds: string[]) {
  return asSystem(async (db) => {
    const snapRows = attemptIds.length === 0 ? [] : (await db.query<QuestionRow & { attempt_id: string; sort_order: number }>(
      `select attempt_id, sort_order, question_id as id, question_group_id, question_type, body, options, correct_options,
              nat_answer, nat_tolerance, marks, negative_marks, section_id, section_name, stimulus,
              starter_code, judge_config, text_answers, rubric, max_words, tags, topic
         from public.test_attempt_questions
        where attempt_id = any($1::uuid[])
        order by created_at desc, sort_order asc, question_id asc`,
      [attemptIds]
    )).rows;

    const attemptsWithSnap = new Set(snapRows.map((r) => r.attempt_id));
    const needsLiveFallback = attemptIds.length === 0 || attemptIds.some((id) => !attemptsWithSnap.has(id));
    const liveRows = needsLiveFallback ? await loadQuestions(db, testId) : [];

    // Order hint only (when authored test order exists) — metadata always prefers immutable snapshots.
    const authoredOrder = liveRows.length > 0
      ? new Map(liveRows.map((q, i) => [q.id, i]))
      : new Map((await db.query<{ question_id: string; idx: number }>(
          `select tq.question_id, row_number() over (order by s.sort_order nulls first, tq.sort_order, q.id)::int - 1 as idx
             from public.test_questions tq
             join public.testseries_questions q on q.id = tq.question_id
             left join public.test_sections s on s.id = tq.section_id
            where tq.test_id = $1`,
          [testId]
        )).rows.map((r) => [r.question_id, r.idx]));

    const byId = new Map<string, QuestionRow>();
    // Seed with live fallback rows ONLY for attempts missing snapshots.
    for (const q of liveRows) byId.set(q.id, q);
    // Override with immutable snapshots (first row per question_id wins due to created_at desc).
    const seenSnap = new Set<string>();
    for (const r of snapRows) {
      if (seenSnap.has(r.id)) continue;
      seenSnap.add(r.id);
      byId.set(r.id, r);
    }

    const ordered = [...byId.values()].sort((a, b) => {
      const oa = authoredOrder.get(a.id) ?? Number.MAX_SAFE_INTEGER;
      const ob = authoredOrder.get(b.id) ?? Number.MAX_SAFE_INTEGER;
      if (oa !== ob) return oa - ob;
      return a.id.localeCompare(b.id);
    });
    return ordered.map((q, i) => ({
      ...toScoring(q),
      options: q.options,
      tags: q.tags ?? [],
      topic: q.topic,
      number: i + 1,
      body: q.body,
      section: q.section_name,
    }));
  });
}

export interface MarkingQuestion {
  id: string;
  type: string;
  body: string;
  marks: string;
  rubric: string | null;
  text_answers: string[] | null;
  max_words: number | null;
  judge_config: { caseSensitive?: boolean };
  number: number;
}

/**
 * Snapshot-first marking question loader: reads descriptive/fib metadata from
 * public.test_attempt_questions for the supplied attempts (plus a per-attempt
 * snapshot lookup so fib auto-checking matches what each student answered),
 * falling back to live testseries_questions only for legacy pre-S1 attempts.
 */
export async function markingQuestionsForAttempts(testId: string, attemptIds: string[]) {
  return asSystem(async (db) => {
    const snapRows = attemptIds.length === 0 ? [] : (await db.query<MarkingQuestion & { attempt_id: string; sort_order: number }>(
      `select attempt_id, sort_order, question_id as id, question_type as type, body, marks, rubric,
              text_answers, max_words, judge_config, 0 as number
         from public.test_attempt_questions
        where attempt_id = any($1::uuid[]) and question_type in ('descriptive', 'fib')
        order by created_at desc, sort_order asc, question_id asc`,
      [attemptIds]
    )).rows;

    const attemptsWithAnySnap = attemptIds.length === 0
      ? new Set<string>()
      : new Set((await db.query<{ attempt_id: string }>(
          `select distinct attempt_id from public.test_attempt_questions where attempt_id = any($1::uuid[])`,
          [attemptIds]
        )).rows.map((r) => r.attempt_id));

    const needsLiveFallback = attemptIds.length === 0 || attemptIds.some((id) => !attemptsWithAnySnap.has(id));
    const live = needsLiveFallback ? await loadMarkingQuestions(db, testId) : [];

    const orderRows = (await db.query<{ question_id: string; number: number }>(
      `select q.id as question_id,
              row_number() over (order by s.sort_order nulls first, tq.sort_order, q.id)::int as number
         from public.test_questions tq
         join public.testseries_questions q on q.id = tq.question_id
         left join public.test_sections s on s.id = tq.section_id
        where tq.test_id = $1`,
      [testId]
    )).rows;
    const orderByQ = new Map(orderRows.map((r) => [r.question_id, r.number]));

    const perAttempt = new Map<string, MarkingQuestion>();
    const byId = new Map<string, MarkingQuestion>();
    for (const q of live) byId.set(q.id, q);
    const seenSnap = new Set<string>();
    for (const r of snapRows) {
      perAttempt.set(`${r.attempt_id}:${r.id}`, { ...r, number: orderByQ.get(r.id) ?? r.sort_order + 1 });
      if (!seenSnap.has(r.id)) {
        seenSnap.add(r.id);
        byId.set(r.id, { ...r, number: orderByQ.get(r.id) ?? r.sort_order + 1 });
      }
    }

    const questions = [...byId.values()].sort((a, b) => a.number - b.number || a.id.localeCompare(b.id));
    return { questions, perAttempt };
  });
}
