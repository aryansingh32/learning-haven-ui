// Durable Postgres-backed coding judge queue (no Redis/BullMQ dependency).
//
// Jobs live in campus.coding_grade_jobs and are claimed with FOR UPDATE SKIP LOCKED
// so multiple API replicas can process safely without double-grading.
// Judge calls always happen outside any DB row lock; verdicts merge atomically
// per question_id without overwriting evaluator manual_marks or feedback.

import { AnswerState, scoreAttempt, ScoringQuestion } from '@repo/assessment-core';
import { asSystem, Db } from '../db';
import { HttpError, notFound } from '../errors';
import { judgeCode, JudgedLanguage, JudgeResult, JudgeUnavailableError, languagesOf, StarterCode } from './judge';

export type GradeJobStatus = 'queued' | 'running' | 'completed' | 'failed' | 'retrying';

export type FailureClass =
  | 'accepted'
  | 'wrong_answer'
  | 'TLE'
  | 'MLE'
  | 'OLE'
  | 'compilation_error'
  | 'runtime_error'
  | 'unsupported_language'
  | 'judge_unavailable';

export interface JobVerdict {
  status: string;
  failureClass: FailureClass;
  passed: number;
  total: number;
  timeMs: number;
  memoryKb?: number;
  outputBytes?: number;
  message?: string;
}

export interface GradeJobRow {
  id: string;
  org_id: string;
  attempt_id: string;
  question_id: string;
  user_id: string;
  language: JudgedLanguage;
  status: GradeJobStatus;
  attempts: number;
  max_attempts: number;
  next_run_at: string;
  last_error: string | null;
  verdict: JobVerdict | null;
  cpu_limit_ms: number;
  memory_limit_kb: number;
  output_limit_bytes: number;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
}

export interface EnqueueGradeJobInput {
  orgId: string;
  attemptId: string;
  questionId: string;
  userId: string;
  language: JudgedLanguage;
  cpuLimitMs?: number;
  memoryLimitKb?: number;
  outputLimitBytes?: number;
  maxAttempts?: number;
}

export interface JudgeExecutionInput {
  job: GradeJobRow;
  code: string;
  language: JudgedLanguage;
  starterCode: StarterCode;
  judgeConfig: { compare?: string; caseSensitive?: boolean };
  tests: Array<{ input: string; expected: string; isSample: boolean }>;
}

export type JudgeExecutor = (input: JudgeExecutionInput) => Promise<JudgeResult>;

export interface QueueOverview {
  counts: Record<GradeJobStatus, number>;
  jobs: Array<{
    id: string;
    orgId: string;
    attemptId: string;
    questionId: string;
    userId: string;
    language: JudgedLanguage;
    status: GradeJobStatus;
    attempts: number;
    maxAttempts: number;
    nextRunAt: string;
    lastError: string | null;
    verdict: JobVerdict | null;
    cpuLimitMs: number;
    memoryLimitKb: number;
    outputLimitBytes: number;
    createdAt: string;
    updatedAt: string;
    completedAt: string | null;
  }>;
}

export interface FailureClassification {
  retryable: boolean;
  failureClass: FailureClass;
  message: string;
}

const DEFAULT_CPU_LIMIT_MS = 5_000;
const DEFAULT_MEMORY_LIMIT_KB = 262_144; // 256 MB
const DEFAULT_OUTPUT_LIMIT_BYTES = 1_048_576; // 1 MB
const DEFAULT_MAX_ATTEMPTS = 5;
const STALE_RUNNING_INTERVAL = '5 minutes';

const RETRYABLE_ERROR_RE = /judge0|econnrefused|econnreset|etimedout|enotfound|fetch failed|timed? ?out|http 429|http 5\d\d|service unavailable|bad gateway|gateway timeout|rate limit/i;
const MLE_RE = /memory limit|out of memory|\boom\b|bad_alloc|outofmemoryerror|memoryerror|enomem/i;
const OLE_RE = /output limit|buffer overflow|stdout.*exceed|too much output|maxbuffer/i;

/** Exponential backoff in seconds: 15s, 30s, 60s, 120s, 240s… capped at 1 hour. */
export function backoffSeconds(attempt: number): number {
  const step = Math.max(0, Math.floor(attempt) - 1);
  return Math.min(3600, 15 * Math.pow(2, step));
}

/** Classifies a thrown judge error into retryable infrastructure failure vs terminal code failure. */
export function classifyJudgeError(err: unknown): FailureClassification {
  const rawMessage = err instanceof Error ? err.message : String(err);
  const causeMsg =
    err instanceof Error && 'cause' in err && (err as { cause?: unknown }).cause instanceof Error
      ? (err as { cause: Error }).cause.message
      : '';
  const combined = `${rawMessage} ${causeMsg}`.trim();

  if (err instanceof JudgeUnavailableError || RETRYABLE_ERROR_RE.test(combined)) {
    return {
      retryable: true,
      failureClass: 'judge_unavailable',
      message: rawMessage.slice(0, 4000) || 'Code judge is temporarily unavailable.',
    };
  }
  if (MLE_RE.test(combined)) {
    return { retryable: false, failureClass: 'MLE', message: rawMessage.slice(0, 4000) || 'Memory Limit Exceeded.' };
  }
  if (OLE_RE.test(combined)) {
    return { retryable: false, failureClass: 'OLE', message: rawMessage.slice(0, 4000) || 'Output Limit Exceeded.' };
  }
  if (/time limit/i.test(combined)) {
    return { retryable: false, failureClass: 'TLE', message: rawMessage.slice(0, 4000) || 'Time Limit Exceeded.' };
  }
  if (/compil|syntaxerror|indentationerror/i.test(combined)) {
    return { retryable: false, failureClass: 'compilation_error', message: rawMessage.slice(0, 4000) || 'Compilation Error.' };
  }
  return {
    retryable: false,
    failureClass: 'runtime_error',
    message: rawMessage.slice(0, 4000) || 'Runtime Error.',
  };
}

/** Converts a JudgeResult plus job resource limits into a structured terminal verdict. */
export function classifyJudgeResult(result: JudgeResult, job: Pick<GradeJobRow, 'cpu_limit_ms' | 'memory_limit_kb' | 'output_limit_bytes'>): JobVerdict {
  const outputBytes = (result.tests ?? []).reduce((sum, t) => sum + Buffer.byteLength(t.actual ?? '', 'utf8'), 0)
    + Buffer.byteLength(result.message ?? '', 'utf8');

  if (result.memoryKb !== undefined && result.memoryKb > job.memory_limit_kb) {
    return {
      status: 'Memory Limit Exceeded',
      failureClass: 'MLE',
      passed: 0,
      total: result.total,
      timeMs: result.timeMs,
      memoryKb: result.memoryKb,
      outputBytes,
      message: `Memory usage (${result.memoryKb} KB) exceeded limit (${job.memory_limit_kb} KB).`,
    };
  }
  if (outputBytes > job.output_limit_bytes) {
    return {
      status: 'Output Limit Exceeded',
      failureClass: 'OLE',
      passed: 0,
      total: result.total,
      timeMs: result.timeMs,
      memoryKb: result.memoryKb,
      outputBytes,
      message: `Program output (${outputBytes} bytes) exceeded limit (${job.output_limit_bytes} bytes).`,
    };
  }
  if (result.verdict === 'Time Limit Exceeded' || result.timeMs > job.cpu_limit_ms) {
    return {
      status: 'Time Limit Exceeded',
      failureClass: 'TLE',
      passed: result.verdict === 'Time Limit Exceeded' ? 0 : result.passed,
      total: result.total,
      timeMs: result.timeMs,
      memoryKb: result.memoryKb,
      outputBytes,
      message: result.message || `Execution exceeded CPU limit (${job.cpu_limit_ms} ms).`,
    };
  }

  const msg = result.message ?? '';
  let failureClass: FailureClass = 'accepted';
  if (result.verdict === 'Compilation Error') failureClass = 'compilation_error';
  else if (result.verdict === 'Runtime Error') {
    failureClass = MLE_RE.test(msg) ? 'MLE' : OLE_RE.test(msg) ? 'OLE' : 'runtime_error';
  } else if (result.verdict === 'Wrong Answer') failureClass = 'wrong_answer';

  return {
    status: failureClass === 'MLE' ? 'Memory Limit Exceeded' : failureClass === 'OLE' ? 'Output Limit Exceeded' : result.verdict,
    failureClass,
    passed: failureClass === 'MLE' || failureClass === 'OLE' ? 0 : result.passed,
    total: result.total,
    timeMs: result.timeMs,
    ...(result.memoryKb !== undefined ? { memoryKb: result.memoryKb } : {}),
    outputBytes,
    ...(result.message ? { message: result.message.slice(0, 4000) } : {}),
  };
}

/** Computes aggregate attempt.grading_status from answer states and job queue state. */
export function deriveGradingStatus(
  answers: AnswerState[],
  counts: { failedJobs: number; pendingJobs: number },
): 'complete' | 'pending' | 'partial' | 'failed' {
  const pendingAnswers = answers.filter((a) => a.grading === 'pending').length;
  const judgedAnswers = answers.filter((a) => a.grading === 'judged').length;

  if (counts.failedJobs > 0) {
    return judgedAnswers > 0 ? 'partial' : 'failed';
  }
  if (counts.pendingJobs > 0 || pendingAnswers > 0) {
    return judgedAnswers > 0 ? 'partial' : 'pending';
  }
  return 'complete';
}

interface SnapshotQuestionRow {
  id: string;
  question_type: ScoringQuestion['question_type'];
  correct_options: string[] | null;
  nat_answer: string | null;
  nat_tolerance: string;
  marks: string;
  negative_marks: string;
  starter_code: StarterCode;
  judge_config: { compare?: string; caseSensitive?: boolean };
  text_answers: string[] | null;
  test_cases?: Array<{ input: string; expected_output: string; is_sample: boolean }>;
}

const toScoring = (q: SnapshotQuestionRow): ScoringQuestion => ({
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

function formatJob(row: GradeJobRow): QueueOverview['jobs'][number] {
  return {
    id: row.id,
    orgId: row.org_id,
    attemptId: row.attempt_id,
    questionId: row.question_id,
    userId: row.user_id,
    language: row.language,
    status: row.status,
    attempts: row.attempts,
    maxAttempts: row.max_attempts,
    nextRunAt: row.next_run_at,
    lastError: row.last_error,
    verdict: row.verdict,
    cpuLimitMs: row.cpu_limit_ms,
    memoryLimitKb: row.memory_limit_kb,
    outputLimitBytes: row.output_limit_bytes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    completedAt: row.completed_at,
  };
}

async function refreshAttemptGradingStatus(db: Db, attemptId: string, answers?: AnswerState[]): Promise<'complete' | 'pending' | 'partial' | 'failed'> {
  const { rows: jobCounts } = await db.query<{ pending_jobs: number; failed_jobs: number }>(
    `select
       count(*) filter (where status in ('queued', 'running', 'retrying'))::int as pending_jobs,
       count(*) filter (where status = 'failed')::int as failed_jobs
       from campus.coding_grade_jobs
      where attempt_id = $1`,
    [attemptId]
  );
  let effectiveAnswers = answers;
  if (!effectiveAnswers) {
    const { rows } = await db.query<{ answers: AnswerState[] }>(`select answers from public.test_attempts where id = $1`, [attemptId]);
    effectiveAnswers = rows[0]?.answers ?? [];
  }
  const gradingStatus = deriveGradingStatus(effectiveAnswers, {
    failedJobs: jobCounts[0]?.failed_jobs ?? 0,
    pendingJobs: jobCounts[0]?.pending_jobs ?? 0,
  });
  await db.query(`update public.test_attempts set grading_status = $2 where id = $1`, [attemptId, gradingStatus]);
  return gradingStatus;
}

/**
 * Enqueues a durable coding grading job idempotently. If an active job already
 * exists for (attemptId, questionId), returns that existing row.
 */
export async function enqueueCodingGradeJob(input: EnqueueGradeJobInput): Promise<GradeJobRow> {
  return asSystem(async (db) => {
    const inserted = await db.query<GradeJobRow>(
      `insert into campus.coding_grade_jobs
         (org_id, attempt_id, question_id, user_id, language, status, max_attempts, cpu_limit_ms, memory_limit_kb, output_limit_bytes)
       values ($1, $2, $3, $4, $5, 'queued', $6, $7, $8, $9)
       on conflict (attempt_id, question_id) where status in ('queued', 'running', 'retrying') do nothing
       returning *`,
      [
        input.orgId,
        input.attemptId,
        input.questionId,
        input.userId,
        input.language,
        input.maxAttempts ?? DEFAULT_MAX_ATTEMPTS,
        input.cpuLimitMs ?? DEFAULT_CPU_LIMIT_MS,
        input.memoryLimitKb ?? DEFAULT_MEMORY_LIMIT_KB,
        input.outputLimitBytes ?? DEFAULT_OUTPUT_LIMIT_BYTES,
      ]
    );
    const job = inserted.rows[0] ?? (
      await db.query<GradeJobRow>(
        `select * from campus.coding_grade_jobs
          where attempt_id = $1 and question_id = $2 and status in ('queued', 'running', 'retrying')
          limit 1`,
        [input.attemptId, input.questionId]
      )
    ).rows[0];
    await refreshAttemptGradingStatus(db, input.attemptId);
    return job;
  });
}

/** Claims runnable jobs using FOR UPDATE SKIP LOCKED (plus stale-running recovery). */
export async function claimNextJobs(limit = 5): Promise<GradeJobRow[]> {
  const safeLimit = Math.max(1, Math.min(50, Math.floor(limit)));
  return asSystem(async (db) => {
    const { rows } = await db.query<GradeJobRow>(
      `with candidates as (
         select id
           from campus.coding_grade_jobs
          where (status in ('queued', 'retrying') and next_run_at <= now())
             or (status = 'running' and updated_at < now() - interval '${STALE_RUNNING_INTERVAL}')
          order by next_run_at asc, created_at asc
          limit $1
          for update skip locked
       )
       update campus.coding_grade_jobs j
          set status = 'running',
              attempts = j.attempts + 1,
              updated_at = now()
         from candidates c
        where j.id = c.id
        returning j.*`,
      [safeLimit]
    );
    return rows;
  });
}

/**
 * Atomically merges one coding verdict into public.test_attempts.answers without
 * ever overwriting manual_marks, feedback, or any other question's answer.
 */
async function mergeVerdictIntoAttempt(
  db: Db,
  job: GradeJobRow,
  verdict: JobVerdict,
  options?: { markJudged?: boolean },
): Promise<void> {
  const markJudged = options?.markJudged ?? true;
  const attempt = (
    await db.query<{ id: string; status: string; answers: AnswerState[]; test_id: string; org_id: string; assignment_id: string | null }>(
      `select id, status, answers, test_id, org_id, assignment_id from public.test_attempts where id = $1 for update`,
      [job.attempt_id]
    )
  ).rows[0];
  if (!attempt || attempt.status !== 'completed') return;
  const locked = (await db.query(
    `select 1 from campus.assignment_eval_policies where org_id = $1 and assignment_id = $2 and grade_locked`,
    [attempt.org_id, attempt.assignment_id]
  )).rowCount;
  if (locked) {
    // The verdict stays on the job; requeue it after unlocking to apply it.
    await db.query(
      `update campus.coding_grade_jobs set status = 'failed', last_error = 'Grades are locked. Unlock them, then retry.' where id = $1`,
      [job.id]
    );
    await refreshAttemptGradingStatus(db, job.attempt_id);
    return;
  }

  const snapRows = (
    await db.query<SnapshotQuestionRow>(
      `select question_id as id, question_type, correct_options, nat_answer, nat_tolerance,
              marks, negative_marks, starter_code, judge_config, text_answers
         from public.test_attempt_questions
        where attempt_id = $1
        order by sort_order, question_id`,
      [job.attempt_id]
    )
  ).rows;
  const questions = snapRows.length > 0
    ? snapRows
    : (
        await db.query<SnapshotQuestionRow>(
          `select q.id, q.question_type, q.correct_options, q.nat_answer, q.nat_tolerance,
                  q.marks, q.negative_marks, q.starter_code, q.judge_config, q.text_answers
             from public.test_questions tq
             join public.testseries_questions q on q.id = tq.question_id
            where tq.test_id = $1`,
          [attempt.test_id]
        )
      ).rows;

  const mergedAnswers: AnswerState[] = (attempt.answers ?? []).map((a) => {
    if (a.question_id !== job.question_id) return a;
    // Never overwrite manual evaluator marks or feedback!
    if (a.manual_marks !== null && a.manual_marks !== undefined) return a;
    return {
      ...a,
      grading: markJudged ? 'judged' : 'pending',
      tests_passed: markJudged ? verdict.passed : null,
      tests_total: markJudged ? verdict.total : a.tests_total ?? null,
    };
  });

  const { totalScore, correctCount, totalMarks } = scoreAttempt(questions.map(toScoring), mergedAnswers);
  await db.query(
    `update public.test_attempts
        set answers = $2::jsonb, score = $3, correct_count = $4, total_marks = $5
      where id = $1 and status = 'completed'`,
    [job.attempt_id, JSON.stringify(mergedAnswers), totalScore, correctCount, totalMarks]
  );
  await refreshAttemptGradingStatus(db, job.attempt_id, mergedAnswers);
}

async function loadJobInputs(job: GradeJobRow): Promise<{
  code: string | null;
  starterCode: StarterCode;
  judgeConfig: { compare?: string; caseSensitive?: boolean };
  tests: Array<{ input: string; expected: string; isSample: boolean }>;
} | null> {
  return asSystem(async (db) => {
    const attempt = (
      await db.query<{ status: string; answers: AnswerState[] }>(
        `select status, answers from public.test_attempts where id = $1 and org_id = $2`,
        [job.attempt_id, job.org_id]
      )
    ).rows[0];
    if (!attempt || attempt.status !== 'completed') return null;

    const answer = (attempt.answers ?? []).find((a) => a.question_id === job.question_id);
    const snap = (
      await db.query<SnapshotQuestionRow>(
        `select question_id as id, question_type, correct_options, nat_answer, nat_tolerance,
                marks, negative_marks, starter_code, judge_config, text_answers, test_cases
           from public.test_attempt_questions
          where attempt_id = $1 and question_id = $2`,
        [job.attempt_id, job.question_id]
      )
    ).rows[0];

    if (snap) {
      return {
        code: answer?.code ?? null,
        starterCode: snap.starter_code ?? {},
        judgeConfig: snap.judge_config ?? {},
        tests: (snap.test_cases ?? []).map((t) => ({ input: t.input, expected: t.expected_output, isSample: Boolean(t.is_sample) })),
      };
    }

    const liveQ = (
      await db.query<{ starter_code: StarterCode; judge_config: { compare?: string; caseSensitive?: boolean } }>(
        `select starter_code, judge_config from public.testseries_questions where id = $1`,
        [job.question_id]
      )
    ).rows[0];
    if (!liveQ) return null;
    const cases = (
      await db.query<{ input: string; expected_output: string; is_sample: boolean }>(
        `select input, expected_output, is_sample from public.question_test_cases
          where question_id = $1 order by sort_order, created_at`,
        [job.question_id]
      )
    ).rows;
    return {
      code: answer?.code ?? null,
      starterCode: liveQ.starter_code ?? {},
      judgeConfig: liveQ.judge_config ?? {},
      tests: cases.map((t) => ({ input: t.input, expected: t.expected_output, isSample: Boolean(t.is_sample) })),
    };
  });
}

const defaultExecutor: JudgeExecutor = (input) =>
  judgeCode({ starterCode: input.starterCode, judgeConfig: input.judgeConfig }, input.code, input.language, input.tests);

/**
 * Claims and executes up to `limit` queued/retrying jobs outside DB locks.
 * Supports dependency-injected `executor` for deterministic unit/integration testing.
 */
export async function processCodingGradeJobs(options?: {
  limit?: number;
  executor?: JudgeExecutor;
}): Promise<{ claimed: number; completed: number; retrying: number; failed: number }> {
  const executor = options?.executor ?? defaultExecutor;
  const jobs = await claimNextJobs(options?.limit ?? 5);
  let completed = 0;
  let retrying = 0;
  let failed = 0;

  for (const job of jobs) {
    try {
      const loaded = await loadJobInputs(job);
      if (!loaded) {
        const verdict: JobVerdict = {
          status: 'Attempt Unavailable',
          failureClass: 'runtime_error',
          passed: 0,
          total: 0,
          timeMs: 0,
          message: 'Completed attempt or coding question snapshot was not found.',
        };
        const won = await asSystem(async (db) => {
          const upd = await db.query(
            `update campus.coding_grade_jobs
                set status = 'failed', last_error = $2, verdict = $3::jsonb, completed_at = now()
              where id = $1 and status = 'running' and attempts = $4`,
            [job.id, verdict.message, JSON.stringify(verdict), job.attempts]
          );
          if (upd.rowCount !== 1) return false;
          await refreshAttemptGradingStatus(db, job.attempt_id);
          return true;
        });
        if (won) failed++;
        continue;
      }

      if (!loaded.code?.trim() || !languagesOf(loaded.starterCode).includes(job.language)) {
        const verdict: JobVerdict = {
          status: loaded.code?.trim() ? 'Unsupported Language' : 'No Submission',
          failureClass: 'unsupported_language',
          passed: 0,
          total: loaded.tests.length,
          timeMs: 0,
          message: loaded.code?.trim()
            ? `Language ${job.language} is not enabled for this question.`
            : 'No code was submitted for this question.',
        };
        const won = await asSystem(async (db) => {
          const upd = await db.query(
            `update campus.coding_grade_jobs
                set status = 'completed', verdict = $2::jsonb, last_error = null, completed_at = now()
              where id = $1 and status = 'running' and attempts = $3`,
            [job.id, JSON.stringify(verdict), job.attempts]
          );
          if (upd.rowCount !== 1) return false;
          await mergeVerdictIntoAttempt(db, job, verdict);
          return true;
        });
        if (won) completed++;
        continue;
      }

      const result = await executor({
        job,
        code: loaded.code,
        language: job.language,
        starterCode: loaded.starterCode,
        judgeConfig: loaded.judgeConfig,
        tests: loaded.tests,
      });

      const verdict = classifyJudgeResult(result, job);
      const won = await asSystem(async (db) => {
        const upd = await db.query(
          `update campus.coding_grade_jobs
              set status = 'completed', verdict = $2::jsonb, last_error = null, completed_at = now()
            where id = $1 and status = 'running' and attempts = $3`,
          [job.id, JSON.stringify(verdict), job.attempts]
        );
        if (upd.rowCount !== 1) return false;
        await mergeVerdictIntoAttempt(db, job, verdict);
        return true;
      });
      if (won) completed++;
    } catch (err) {
      const cls = classifyJudgeError(err);
      if (cls.retryable && job.attempts < job.max_attempts) {
        const delaySec = backoffSeconds(job.attempts);
        const won = await asSystem(async (db) => {
          const upd = await db.query(
            `update campus.coding_grade_jobs
                set status = 'retrying',
                    last_error = $2,
                    next_run_at = now() + make_interval(secs => $3::int)
              where id = $1 and status = 'running' and attempts = $4`,
            [job.id, cls.message, delaySec, job.attempts]
          );
          if (upd.rowCount !== 1) return false;
          await refreshAttemptGradingStatus(db, job.attempt_id);
          return true;
        });
        if (won) retrying++;
      } else {
        const verdict: JobVerdict = {
          status: cls.retryable ? 'Judge Unavailable' : cls.failureClass,
          failureClass: cls.failureClass,
          passed: 0,
          total: 0,
          timeMs: 0,
          message: cls.message,
        };
        const won = await asSystem(async (db) => {
          const upd = await db.query(
            `update campus.coding_grade_jobs
                set status = 'failed',
                    last_error = $2,
                    verdict = $3::jsonb,
                    completed_at = now()
              where id = $1 and status = 'running' and attempts = $4`,
            [job.id, cls.message, JSON.stringify(verdict), job.attempts]
          );
          if (upd.rowCount !== 1) return false;
          if (!cls.retryable) {
            await mergeVerdictIntoAttempt(db, job, verdict, { markJudged: false });
          } else {
            await refreshAttemptGradingStatus(db, job.attempt_id);
          }
          return true;
        });
        if (won) failed++;
      }
    }
  }

  return { claimed: jobs.length, completed, retrying, failed };
}

/** Manual staff recovery of a failed (or stuck retrying/stale running) grading job. */
export async function requeueFailedJob(orgId: string, jobId: string): Promise<QueueOverview['jobs'][number]> {
  return asSystem(async (db) => {
    const existing = (
      await db.query<GradeJobRow>(
        `select * from campus.coding_grade_jobs where id = $1 and org_id = $2 for update`,
        [jobId, orgId]
      )
    ).rows[0];
    if (!existing) throw notFound('Grading job not found.');
    if (existing.status === 'completed') {
      throw new HttpError(409, 'This grading job has already completed.');
    }
    if (existing.status === 'running') {
      const stale = await db.query<{ is_stale: boolean }>(
        `select (updated_at < now() - interval '${STALE_RUNNING_INTERVAL}') as is_stale
           from campus.coding_grade_jobs where id = $1`,
        [jobId]
      );
      if (!stale.rows[0]?.is_stale) {
        throw new HttpError(409, 'This grading job is currently running.');
      }
    }
    const { rows } = await db.query<GradeJobRow>(
      `update campus.coding_grade_jobs
          set status = 'queued',
              attempts = 0,
              next_run_at = now(),
              last_error = null,
              verdict = null,
              completed_at = null
        where id = $1 and org_id = $2
        returning *`,
      [jobId, orgId]
    );
    await refreshAttemptGradingStatus(db, existing.attempt_id);
    return formatJob(rows[0]);
  });
}

/** Returns org-scoped queue depth counts and recent jobs for staff dashboards. */
export async function getQueueOverview(orgId: string, status?: GradeJobStatus, limit = 50): Promise<QueueOverview> {
  const safeLimit = Math.max(1, Math.min(200, Math.floor(limit)));
  return asSystem(async (db) => {
    const countRows = (
      await db.query<{ status: GradeJobStatus; n: number }>(
        `select status, count(*)::int as n
           from campus.coding_grade_jobs
          where org_id = $1
          group by status`,
        [orgId]
      )
    ).rows;
    const counts: Record<GradeJobStatus, number> = {
      queued: 0,
      running: 0,
      completed: 0,
      failed: 0,
      retrying: 0,
    };
    for (const r of countRows) counts[r.status] = r.n;

    const jobRows = (
      await db.query<GradeJobRow>(
        `select * from campus.coding_grade_jobs
          where org_id = $1 and ($2::text is null or status = $2::text)
          order by
            case when status = 'failed' then 0 when status = 'retrying' then 1 when status = 'queued' then 2 when status = 'running' then 3 else 4 end,
            created_at desc
          limit $3`,
        [orgId, status ?? null, safeLimit]
      )
    ).rows;

    return { counts, jobs: jobRows.map(formatJob) };
  });
}
