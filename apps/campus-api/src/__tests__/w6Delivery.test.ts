/**
 * W6 Exam Delivery, Durable Judge Queue, Scratchpad, Timers, Language Switch,
 * Low-Bandwidth Payload, Adaptive Next & Offline Batch Sync tests.
 */
import crypto from 'crypto';
import express from 'express';
import 'express-async-errors';
import { SignJWT } from 'jose';
import request from 'supertest';
import { requireUser } from '../auth';
import { requireActiveCollege } from '../collegeStatus';
import { rejectSuspended } from '../controls';
import { pool } from '../db';
import { errorHandler } from '../errors';
import { deliveryRouter } from '../routes/delivery';
import { JudgeUnavailableError } from '../services/judge';
import {
  backoffSeconds,
  classifyJudgeError,
  classifyJudgeResult,
  deriveGradingStatus,
  enqueueCodingGradeJob,
  processCodingGradeJobs,
  requeueFailedJob,
} from '../services/judgeQueue';

function createTestApp() {
  const app = express();
  app.use(express.json({ limit: '3mb' }));
  app.use('/campus/v1/my', requireUser, rejectSuspended, deliveryRouter);
  app.use('/campus/v1/orgs/:orgId/delivery', requireUser, rejectSuspended, requireActiveCollege, deliveryRouter);
  app.use(errorHandler);
  return app;
}

const app = createTestApp();
const SECRET = new TextEncoder().encode(process.env.SUPABASE_JWT_SECRET!);
const ISSUER = 'http://supabase.test/auth/v1';

async function as(userId: string) {
  const token = await new SignJWT({ role: 'authenticated' })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(userId)
    .setIssuer(ISSUER)
    .setAudience('authenticated')
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(SECRET);
  return { Authorization: `Bearer ${token}` };
}

const W6_DEVICE_ID = crypto.randomBytes(16).toString('hex');
async function asDevice(userId: string, deviceId = W6_DEVICE_ID) {
  return { ...(await as(userId)), 'X-Device-Id': deviceId };
}

const tag = crypto.randomBytes(4).toString('hex');
const ORG_A = crypto.randomUUID();
const ORG_B = crypto.randomUUID();
const BATCH_A = crypto.randomUUID();
const TEST_ID = crypto.randomUUID();
const ASSIGN_ID = crypto.randomUUID();
const TR_GROUP = crypto.randomUUID();
const Q1 = crypto.randomUUID();
const Q1_HI = crypto.randomUUID();
const Q2 = crypto.randomUUID();
const Q_CODE = crypto.randomUUID();
const ATT_OPEN = crypto.randomUUID();
const ATT_DONE = crypto.randomUUID();

const U = {
  adminA: crypto.randomUUID(),
  student1: crypto.randomUUID(),
  student2: crypto.randomUUID(),
  adminB: crypto.randomUUID(),
};

beforeAll(async () => {
  for (const [name, id] of Object.entries(U)) {
    const email = `${name}-${tag}@w6.edu`;
    await pool.query(`insert into auth.users (id, email, email_confirmed_at) values ($1, $2, now())`, [id, email]);
    await pool.query(`insert into public.users (id, email, full_name) values ($1, $2, $3)`, [id, email, name]);
  }
  await pool.query(
    `insert into campus.organizations (id, slug, name) values ($1, $3, 'W6 Org A'), ($2, $4, 'W6 Org B')`,
    [ORG_A, ORG_B, `w6-a-${tag}`, `w6-b-${tag}`]
  );
  await pool.query(
    `insert into campus.org_memberships (org_id, user_id, role) values
       ($1, $2, 'admin'), ($1, $3, 'student'), ($1, $4, 'student'), ($5, $6, 'admin')`,
    [ORG_A, U.adminA, U.student1, U.student2, ORG_B, U.adminB]
  );
  await pool.query(`insert into campus.batches (id, org_id, name) values ($1, $2, $3)`, [BATCH_A, ORG_A, `Batch-${tag}`]);
  await pool.query(
    `insert into public.tests (id, slug, title, duration_seconds, is_published, owner_org_id, visibility)
     values ($1, $2, 'W6 Delivery Exam', 3600, true, $3, 'org')`,
    [TEST_ID, `w6-test-${tag}`, ORG_A]
  );
  await pool.query(
    `insert into public.testseries_questions
       (id, owner_org_id, question_type, body, options, correct_options, marks, language, translation_group_id, difficulty, expected_time_seconds, review_status)
     values
       ($1, $4, 'mcq', 'What is 2+2?', '[{"id":"a","text":"3"},{"id":"b","text":"4"}]'::jsonb, '["b"]'::jsonb, 2, 'en', $5, 'easy', 60, 'approved'),
       ($2, $4, 'mcq', '2+2 क्या है?', '[{"id":"a","text":"तीन"},{"id":"b","text":"चार"}]'::jsonb, '["b"]'::jsonb, 2, 'hi', $5, 'easy', 60, 'approved'),
       ($3, $4, 'mcq', 'Hard follow-up', '[{"id":"a","text":"10"},{"id":"b","text":"20"}]'::jsonb, '["a"]'::jsonb, 4, 'en', null, 'hard', 120, 'approved')`,
    [Q1, Q1_HI, Q2, ORG_A, TR_GROUP]
  );
  await pool.query(
    `insert into public.testseries_questions
       (id, owner_org_id, question_type, body, marks, starter_code, judge_config, language)
     values
       ($1, $2, 'coding', 'Double n', 10, '{"python":"def solve(n): return n*2"}'::jsonb, '{}'::jsonb, 'en')`,
    [Q_CODE, ORG_A]
  );
  await pool.query(
    `insert into campus.assignments (id, org_id, batch_id, test_id, title, opens_at, closes_at, status)
     values ($1, $2, $3, $4, 'W6 Exam', now() - interval '1 hour', now() + interval '2 hour', 'published')`,
    [ASSIGN_ID, ORG_A, BATCH_A, TEST_ID]
  );
  await pool.query(
    `insert into public.test_attempts
       (id, user_id, test_id, org_id, assignment_id, status, started_at, expires_at, submitted_at, answers, total_questions, total_marks, question_order)
     values
       ($1, $3, $5, $6, $7, 'in_progress', now(), now() + interval '45 min', null, $8::jsonb, 2, 6, $9::jsonb),
       ($2, $4, $5, $6, $7, 'completed', now() - interval '30 min', now() + interval '15 min', now() - interval '5 min', $10::jsonb, 1, 10, $11::jsonb)`,
    [
      ATT_OPEN,
      ATT_DONE,
      U.student1,
      U.student2,
      TEST_ID,
      ORG_A,
      ASSIGN_ID,
      JSON.stringify([
        { question_id: Q1, status: 'not_visited', selected_options: null, nat_value: null },
        { question_id: Q2, status: 'not_visited', selected_options: null, nat_value: null },
      ]),
      JSON.stringify({ questionIds: [Q1, Q2], optionOrder: { [Q1]: ['b', 'a'] } }),
      JSON.stringify([
        { question_id: Q_CODE, status: 'answered', selected_options: null, nat_value: null, code: 'def solve(n): return n*2', language: 'python', grading: 'pending' },
      ]),
      JSON.stringify({ questionIds: [Q_CODE], optionOrder: {} }),
    ]
  );
  await pool.query(
    `insert into public.test_attempt_questions
       (attempt_id, question_id, sort_order, question_type, body, options, correct_options, marks, negative_marks, starter_code, test_cases)
     values
       ($1, $3, 0, 'mcq', 'What is 2+2?', '[{"id":"a","text":"3"},{"id":"b","text":"4"}]'::jsonb, '["b"]'::jsonb, 2, 0, '{}'::jsonb, '[]'::jsonb),
       ($1, $4, 1, 'mcq', 'Hard follow-up', '[{"id":"a","text":"10"},{"id":"b","text":"20"}]'::jsonb, '["a"]'::jsonb, 4, 0, '{}'::jsonb, '[]'::jsonb),
       ($2, $5, 0, 'coding', 'Double n', null, null, 10, 0, '{"python":"def solve(n): return n*2"}'::jsonb,
        '[{"input":"2","expected_output":"4","is_sample":true},{"input":"9","expected_output":"18","is_sample":false}]'::jsonb)`,
    [ATT_OPEN, ATT_DONE, Q1, Q2, Q_CODE]
  );
  await pool.query(
    `insert into campus.exam_adaptive_rules (org_id, assignment_id, source_question_id, condition, next_question_id)
     values ($1, $2, $3, 'correct', $4)`,
    [ORG_A, ASSIGN_ID, Q1, Q2]
  );
});

afterAll(async () => {
  await pool.end();
});

describe('judgeQueue pure helpers', () => {
  it('computes capped exponential backoff', () => {
    expect(backoffSeconds(1)).toBe(15);
    expect(backoffSeconds(2)).toBe(30);
    expect(backoffSeconds(3)).toBe(60);
    expect(backoffSeconds(20)).toBe(3600);
  });

  it('classifies judge_unavailable as retryable and MLE/OLE/TLE/compilation errors as terminal', () => {
    expect(classifyJudgeError(new JudgeUnavailableError())).toMatchObject({ retryable: true, failureClass: 'judge_unavailable' });
    expect(classifyJudgeError(new Error('Judge0 rejected (HTTP 503)'))).toMatchObject({ retryable: true, failureClass: 'judge_unavailable' });
    expect(classifyJudgeError(new Error('std::bad_alloc out of memory'))).toMatchObject({ retryable: false, failureClass: 'MLE' });
    expect(classifyJudgeError(new Error('stdout maxBuffer exceeded'))).toMatchObject({ retryable: false, failureClass: 'OLE' });
    expect(classifyJudgeResult({ verdict: 'Accepted', passed: 2, total: 2, tests: [], timeMs: 6000 }, { cpu_limit_ms: 5000, memory_limit_kb: 262144, output_limit_bytes: 1024 })).toMatchObject({ failureClass: 'TLE' });
    expect(classifyJudgeResult({ verdict: 'Accepted', passed: 2, total: 2, tests: [], timeMs: 100, memoryKb: 500000 }, { cpu_limit_ms: 5000, memory_limit_kb: 262144, output_limit_bytes: 1024 })).toMatchObject({ failureClass: 'MLE' });
  });

  it('derives aggregate grading_status accurately', () => {
    expect(deriveGradingStatus([], { failedJobs: 0, pendingJobs: 0 })).toBe('complete');
    expect(deriveGradingStatus([{ question_id: 'a', status: 'answered', selected_options: null, nat_value: null, grading: 'pending' }], { failedJobs: 0, pendingJobs: 1 })).toBe('pending');
    expect(deriveGradingStatus([{ question_id: 'a', status: 'answered', selected_options: null, nat_value: null, grading: 'judged' }], { failedJobs: 0, pendingJobs: 1 })).toBe('partial');
    expect(deriveGradingStatus([{ question_id: 'a', status: 'answered', selected_options: null, nat_value: null, grading: 'pending' }], { failedJobs: 1, pendingJobs: 0 })).toBe('failed');
  });
});

describe('W6 delivery student endpoints & security', () => {
  it('saves and restores student-only scratchpad and blocks other users', async () => {
    const putRes = await request(app)
      .put(`/campus/v1/my/attempts/${ATT_OPEN}/scratchpad`)
      .set(await asDevice(U.student1))
      .send({ content: 'step 1: factorize' });
    expect(putRes.status).toBe(200);
    expect(putRes.body.content).toBe('step 1: factorize');

    const getRes = await request(app)
      .get(`/campus/v1/my/attempts/${ATT_OPEN}/scratchpad`)
      .set(await asDevice(U.student1));
    expect(getRes.status).toBe(200);
    expect(getRes.body.content).toBe('step 1: factorize');

    expect((await request(app).get(`/campus/v1/my/attempts/${ATT_OPEN}/scratchpad`).set(await as(U.student2))).status).toBe(404);
    expect((await request(app).get(`/campus/v1/my/attempts/${ATT_OPEN}/scratchpad`).set(await as(U.adminA))).status).toBe(404);
  });

  it('enforces idempotent sync-batch replay and deduplicates by clientUpdatedAt', async () => {
    const res = await request(app)
      .post(`/campus/v1/my/attempts/${ATT_OPEN}/sync-batch`)
      .set(await asDevice(U.student1))
      .send({
        items: [
          { questionId: Q1, selectedOptions: ['a'], clientUpdatedAt: '2026-12-26T10:00:00.000Z' },
          { questionId: Q1, selectedOptions: ['b'], clientUpdatedAt: '2026-12-26T10:01:00.000Z' },
        ],
      });
    expect(res.status).toBe(200);
    expect(res.body.synced).toBe(1);
    expect(res.body.results[0]).toMatchObject({ questionId: Q1, status: 'saved', answerStatus: 'answered' });
  });

  it('starts a server-authoritative per-question timer without allowing resets', async () => {
    const first = await request(app)
      .post(`/campus/v1/my/attempts/${ATT_OPEN}/question-timer/${Q1}`)
      .set(await asDevice(U.student1))
      .send({ secondsLimit: 9999 });
    expect(first.status).toBe(200);
    expect(first.body.secondsLimit).toBe(60); // capped by question expected_time_seconds

    const second = await request(app)
      .post(`/campus/v1/my/attempts/${ATT_OPEN}/question-timer/${Q1}`)
      .set(await asDevice(U.student1))
      .send({ secondsLimit: 600 });
    expect(second.status).toBe(200);
    expect(second.body.startedAt).toBe(first.body.startedAt);
    expect(second.body.secondsLimit).toBe(60);
  });

  it('switches language variants preserving snapshot option IDs with zero answer leak', async () => {
    const res = await request(app)
      .post(`/campus/v1/my/attempts/${ATT_OPEN}/language`)
      .set(await asDevice(U.student1))
      .send({ language: 'hi' });
    expect(res.status).toBe(200);
    expect(res.body.availableLanguages).toEqual(expect.arrayContaining(['en', 'hi']));
    expect(res.body.variants[Q1].body).toBe('2+2 क्या है?');
    expect(res.body.variants[Q1].options.map((o: { id: string }) => o.id)).toEqual(['b', 'a']);
    const json = JSON.stringify(res.body);
    expect(json).not.toContain('correct_options');
    expect(json).not.toContain('correctOptions');
  });

  it('serves compact low-bandwidth payload without answer keys', async () => {
    const res = await request(app)
      .get(`/campus/v1/my/attempts/${ATT_OPEN}/payload?lowBandwidth=1`)
      .set(await asDevice(U.student1));
    expect(res.status).toBe(200);
    expect(res.body.lowBandwidth).toBe(true);
    expect(res.body.questions).toHaveLength(2);
    expect(JSON.stringify(res.body)).not.toContain('correct_options');
  });

  it('evaluates adaptive-next server-side without leaking correctness', async () => {
    const res = await request(app)
      .post(`/campus/v1/my/attempts/${ATT_OPEN}/adaptive-next`)
      .set(await asDevice(U.student1))
      .send({ currentQuestionId: Q1 });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ nextQuestionId: Q2, completed: false });
  });
});

describe('Durable coding judge queue & staff recovery endpoints', () => {
  let jobId: string;

  it('enqueues idempotently, retries on judge_unavailable, allows manual recovery, and completes atomically', async () => {
    const j1 = await enqueueCodingGradeJob({
      orgId: ORG_A,
      attemptId: ATT_DONE,
      questionId: Q_CODE,
      userId: U.student2,
      language: 'python',
      maxAttempts: 1,
    });
    const j2 = await enqueueCodingGradeJob({
      orgId: ORG_A,
      attemptId: ATT_DONE,
      questionId: Q_CODE,
      userId: U.student2,
      language: 'python',
    });
    expect(j2.id).toBe(j1.id);
    jobId = j1.id;

    // First run fails with JudgeUnavailableError -> max_attempts=1 marks job 'failed'
    const runFail = await processCodingGradeJobs({
      limit: 5,
      executor: async () => {
        throw new JudgeUnavailableError();
      },
    });
    expect(runFail.failed).toBeGreaterThanOrEqual(1);

    // Staff sees failed job; student & cross-org admin denied
    expect((await request(app).get(`/campus/v1/orgs/${ORG_A}/delivery/jobs`).set(await as(U.student1))).status).toBe(403);
    expect((await request(app).get(`/campus/v1/orgs/${ORG_A}/delivery/jobs`).set(await as(U.adminB))).status).toBe(403);
    const list = await request(app).get(`/campus/v1/orgs/${ORG_A}/delivery/jobs?status=failed`).set(await as(U.adminA));
    expect(list.status).toBe(200);
    expect(list.body.counts.failed).toBeGreaterThanOrEqual(1);

    // Manual recovery requeues the job
    const requeued = await requeueFailedJob(ORG_A, jobId);
    expect(requeued.status).toBe('queued');

    // Second run succeeds and merges score atomically
    const runOk = await processCodingGradeJobs({
      limit: 5,
      executor: async () => ({
        verdict: 'Accepted',
        passed: 2,
        total: 2,
        tests: [],
        timeMs: 42,
        memoryKb: 12000,
      }),
    });
    expect(runOk.completed).toBeGreaterThanOrEqual(1);

    const attRow = (
      await pool.query<{ score: string; grading_status: string }>(
        `select score, grading_status from public.test_attempts where id = $1`,
        [ATT_DONE]
      )
    ).rows[0];
    expect(Number(attRow.score)).toBe(10);
    expect(attRow.grading_status).toBe('complete');
  });
});
