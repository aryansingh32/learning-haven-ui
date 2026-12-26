/**
 * Focused W8 integration tests for apps/campus-api/src/routes/evaluation.ts
 * Runs directly against disposable PG17 database lh_w8 (NEVER live/Supabase DBs).
 */
import crypto from 'crypto';
import express from 'express';
import 'express-async-errors';
import { SignJWT } from 'jose';
import request from 'supertest';

const DB_URL = process.env.DATABASE_URL ?? '';
if (!DB_URL.includes('lh_w8') && !DB_URL.includes('forge_db_test')) {
  throw new Error(`w8Evaluation.test.ts MUST run against a disposable test DB, refusing DATABASE_URL=${DB_URL || '(empty)'}`);
}

import { requireUser } from '../auth';
import { requireActiveCollege } from '../collegeStatus';
import { rejectSuspended } from '../controls';
import { pool } from '../db';
import { errorHandler } from '../errors';
import { evaluationRouter } from '../routes/evaluation';

const SECRET = new TextEncoder().encode(process.env.SUPABASE_JWT_SECRET!);
const ISSUER = `${(process.env.SUPABASE_URL ?? 'http://supabase.test').replace(/\/+$/, '')}/auth/v1`;

async function makeToken(sub: string) {
  return new SignJWT({ role: 'authenticated' })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(sub)
    .setIssuer(ISSUER)
    .setAudience('authenticated')
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(SECRET);
}

const as = async (who: string) => ({ Authorization: `Bearer ${await makeToken(who)}` });

const testApp = express();
testApp.use(express.json());
const api = express.Router();
api.use(requireUser, rejectSuspended);
api.use('/orgs/:orgId', requireActiveCollege);
api.use('/orgs/:orgId/evaluation', evaluationRouter);
testApp.use('/campus/v1', api);
testApp.use(errorHandler);

const RUN = crypto.randomBytes(4).toString('hex');
const ORG_A = crypto.randomUUID();
const ORG_B = crypto.randomUUID();
const BATCH_A = crypto.randomUUID();
const TEST_A = crypto.randomUUID();
const Q_DESC = crypto.randomUUID();
const ASSIGN_1 = crypto.randomUUID();
const ATTEMPT_1 = crypto.randomUUID();
const ATTEMPT_2 = crypto.randomUUID();

const U = {
  controller: crypto.randomUUID(),
  eval1: crypto.randomUUID(),
  eval2: crypto.randomUUID(),
  student1: crypto.randomUUID(),
  student2: crypto.randomUUID(),
  adminB: crypto.randomUUID(),
};

let rubricId = '';
let peerReviewId = '';
let scorecardId = '';

beforeAll(async () => {
  for (const [name, id] of Object.entries(U)) {
    const email = `${name.toLowerCase()}.${RUN}@w8eval.test`;
    await pool.query(`insert into auth.users (id, email, email_confirmed_at) values ($1, $2, now())`, [id, email]);
    await pool.query(`insert into public.users (id, email, full_name) values ($1, $2, $3)`, [id, email, `W8 ${name}`]);
  }

  await pool.query(
    `insert into campus.organizations (id, slug, name) values ($1, $2, 'W8 Eval College A'), ($3, $4, 'W8 Eval College B')`,
    [ORG_A, `w8-a-${RUN}`, ORG_B, `w8-b-${RUN}`]
  );

  await pool.query(
    `insert into campus.org_memberships (org_id, user_id, role, status, roll_number) values
       ($1, $2, 'exam_controller', 'active', null),
       ($1, $3, 'evaluator',       'active', null),
       ($1, $4, 'evaluator',       'active', null),
       ($1, $5, 'student',         'active', 'CS-101'),
       ($1, $6, 'student',         'active', 'CS-102'),
       ($7, $8, 'admin',           'active', null)`,
    [ORG_A, U.controller, U.eval1, U.eval2, U.student1, U.student2, ORG_B, U.adminB]
  );

  await pool.query(`insert into campus.batches (id, org_id, name) values ($1, $2, 'CS 2026')`, [BATCH_A, ORG_A]);
  await pool.query(
    `insert into campus.batch_members (batch_id, org_id, user_id) values ($1, $2, $3), ($1, $2, $4)`,
    [BATCH_A, ORG_A, U.student1, U.student2]
  );

  await pool.query(
    `insert into public.tests (id, owner_org_id, slug, title, duration_seconds, is_published)
     values ($1, $2, $3, 'Systems Essay Exam', 3600, true)`,
    [TEST_A, ORG_A, `w8-sys-${RUN}`]
  );

  await pool.query(
    `insert into public.testseries_questions (id, owner_org_id, question_type, body, marks)
     values ($1, $2, 'descriptive', 'Compare Raft and Paxos consensus protocols.', 20)`,
    [Q_DESC, ORG_A]
  );

  await pool.query(
    `insert into public.test_questions (test_id, question_id, sort_order) values ($1, $2, 1)`,
    [TEST_A, Q_DESC]
  );

  await pool.query(
    `insert into campus.assignments (id, org_id, batch_id, test_id, title, opens_at, closes_at, status)
     values ($1, $2, $3, $4, 'Distributed Systems Midsem', now() - interval '2 hours', now() + interval '2 hours', 'published')`,
    [ASSIGN_1, ORG_A, BATCH_A, TEST_A]
  );

  await pool.query(
    `insert into public.test_attempts
       (id, user_id, test_id, org_id, assignment_id, status, started_at, expires_at, submitted_at, submit_reason, total_questions, total_marks, grading_status, answers)
     values
       ($1, $3, $5, $6, $7, 'completed', now() - interval '90 minutes', now() - interval '30 minutes', now() - interval '60 hours', 'manual', 1, 20, 'pending', $8::jsonb),
       ($2, $4, $5, $6, $7, 'completed', now() - interval '90 minutes', now() - interval '30 minutes', now() - interval '10 hours', 'manual', 1, 20, 'pending', $8::jsonb)`,
    [
      ATTEMPT_1,
      ATTEMPT_2,
      U.student1,
      U.student2,
      TEST_A,
      ORG_A,
      ASSIGN_1,
      JSON.stringify([{ question_id: Q_DESC, status: 'answered', selected_options: null, nat_value: null, text_value: 'Raft separates leader election.' }]),
    ]
  );
});

afterAll(async () => {
  await pool.end();
});

const base = `/campus/v1/orgs/${ORG_A}/evaluation`;

describe('W8 Evaluation API', () => {
  it('generates deterministic rubric template and saves it', async () => {
    const auth = await as(U.controller);
    const res = await request(testApp)
      .post(`${base}/rubrics/generate-template`)
      .set(auth)
      .send({ name: 'Consensus Rubric', kind: 'descriptive', totalMarks: 20, save: true });
    expect(res.status).toBe(201);
    expect(res.body.generator).toBe('deterministic_template');
    expect(res.body.totalMarks).toBe(20);
    rubricId = res.body.id;
  });

  it('enforces blind marking server-side regardless of client query params', async () => {
    const auth = await as(U.controller);
    const putPolicy = await request(testApp)
      .put(`${base}/assignments/${ASSIGN_1}/policy`)
      .set(auth)
      .send({ enforceBlind: true, evaluatorsRequired: 2, varianceThreshold: 3, rubricId, slaHours: 24 });
    expect(putPolicy.status).toBe(200);
    expect(putPolicy.body.enforceBlind).toBe(true);

    const scoresRes = await request(testApp)
      .get(`${base}/assignments/${ASSIGN_1}/scores?unblind=true&blind=false`)
      .set(auth);
    expect(scoresRes.status).toBe(200);
    expect(scoresRes.body.enforceBlind).toBe(true);
    for (const att of scoresRes.body.attempts) {
      expect(att.blinded).toBe(true);
      expect(att.studentLabel).toMatch(/^blind_/);
      expect(att.studentEmail).toBeUndefined();
      expect(att.studentId).toBeUndefined();
    }
  });

  it('supports multi-evaluator passes, detects variance, and reconciles', async () => {
    const ctrlAuth = await as(U.controller);
    const e1Auth = await as(U.eval1);
    const e2Auth = await as(U.eval2);

    const assignRes = await request(testApp)
      .post(`${base}/assignments/${ASSIGN_1}/evaluators`)
      .set(ctrlAuth)
      .send({
        assignments: [
          { attemptId: ATTEMPT_1, evaluatorId: U.eval1, passNumber: 1 },
          { attemptId: ATTEMPT_1, evaluatorId: U.eval2, passNumber: 2 },
        ],
      });
    expect(assignRes.status).toBe(201);

    const s1 = await request(testApp)
      .post(`${base}/assignments/${ASSIGN_1}/scores`)
      .set(e1Auth)
      .send({ attemptId: ATTEMPT_1, questionId: Q_DESC, passNumber: 1, marks: 10, feedback: 'Solid overview' });
    expect(s1.status).toBe(201);

    const s2 = await request(testApp)
      .post(`${base}/assignments/${ASSIGN_1}/scores`)
      .set(e2Auth)
      .send({ attemptId: ATTEMPT_1, questionId: Q_DESC, passNumber: 2, marks: 16, feedback: 'Strong protocol comparison' });
    expect(s2.status).toBe(201);

    const listRes = await request(testApp).get(`${base}/assignments/${ASSIGN_1}/scores`).set(ctrlAuth);
    const att1 = listRes.body.attempts.find((a: { variance: number }) => a.variance === 6);
    expect(att1).toBeDefined();
    expect(att1.blinded).toBe(true);
    expect(att1.attemptId).not.toBe(ATTEMPT_1);
    expect(att1.variance).toBe(6);
    expect(att1.varianceExceeded).toBe(true);

    const rec = await request(testApp)
      .post(`${base}/assignments/${ASSIGN_1}/reconcile`)
      .set(ctrlAuth)
      .send({ attemptId: ATTEMPT_1, questionId: Q_DESC, strategy: 'average', reason: 'Resolved 6-mark variance' });
    expect(rec.status).toBe(200);
    expect(rec.body.reconciledMarks).toBe(13);
    expect(rec.body.attemptScore).toBe(13);
  });

  it('previews and applies bulk CSV grades', async () => {
    const auth = await as(U.controller);
    const csv = `attempt_id,question_id,marks,feedback,reason\n${ATTEMPT_2},${Q_DESC},15,"Clear explanation","CSV import"`;
    const prev = await request(testApp)
      .post(`${base}/assignments/${ASSIGN_1}/bulk-grades/preview`)
      .set(auth)
      .send({ csv });
    expect(prev.status).toBe(200);
    expect(prev.body.summary.readyRows).toBe(1);

    const apply = await request(testApp)
      .post(`${base}/assignments/${ASSIGN_1}/bulk-grades`)
      .set(auth)
      .send({ csv, reason: 'Batch evaluation upload' });
    expect(apply.status).toBe(200);
    expect(apply.body.applied).toBe(1);
  });

  it('locks grades, blocks edits (423), and unlocks only with reason by controller', async () => {
    const ctrlAuth = await as(U.controller);
    const e1Auth = await as(U.eval1);

    const lockRes = await request(testApp)
      .post(`${base}/assignments/${ASSIGN_1}/lock`)
      .set(ctrlAuth)
      .send({ reason: 'Exam board approved results' });
    expect(lockRes.status).toBe(200);
    expect(lockRes.body.gradeLocked).toBe(true);

    const blocked = await request(testApp)
      .post(`${base}/attempts/${ATTEMPT_1}/adjust`)
      .set(ctrlAuth)
      .send({ questionId: Q_DESC, newMarks: 14, reason: 'Should fail when locked' });
    expect(blocked.status).toBe(423);

    const evalUnlock = await request(testApp)
      .post(`${base}/assignments/${ASSIGN_1}/unlock`)
      .set(e1Auth)
      .send({ reason: 'Unauthorized attempt' });
    expect(evalUnlock.status).toBe(403);

    const unlockRes = await request(testApp)
      .post(`${base}/assignments/${ASSIGN_1}/unlock`)
      .set(ctrlAuth)
      .send({ reason: 'Senate approved re-check' });
    expect(unlockRes.status).toBe(200);
    expect(unlockRes.body.gradeLocked).toBe(false);
  });

  it('auto-distributes peer reviews without self-review and allows anonymous submit', async () => {
    const ctrlAuth = await as(U.controller);
    const s2Auth = await as(U.student2);

    const assign = await request(testApp)
      .post(`${base}/assignments/${ASSIGN_1}/peer-reviews`)
      .set(ctrlAuth)
      .send({ autoDistribute: true, isAnonymous: true, perSubmission: 1 });
    expect(assign.status).toBe(201);
    expect(assign.body.inserted).toBe(2);

    const stuList = await request(testApp)
      .get(`${base}/assignments/${ASSIGN_1}/peer-reviews`)
      .set(s2Auth);
    expect(stuList.status).toBe(200);
    expect(stuList.body.reviews).toHaveLength(1);
    expect(stuList.body.reviews[0].authorLabel).toMatch(/^blind_/);
    peerReviewId = stuList.body.reviews[0].id;

    const submit = await request(testApp)
      .post(`${base}/assignments/${ASSIGN_1}/peer-reviews/${peerReviewId}/submit`)
      .set(s2Auth)
      .send({ marks: 14, feedback: 'Clear structure, add Paxos failure scenario.' });
    expect(submit.status).toBe(200);
    expect(submit.body.status).toBe('submitted');
  });

  it('manages scorecards, pending SLA queue, and static code complexity', async () => {
    const ctrlAuth = await as(U.controller);

    const sc = await request(testApp)
      .post(`${base}/scorecards`)
      .set(ctrlAuth)
      .send({
        assignmentId: ASSIGN_1,
        studentId: U.student1,
        kind: 'viva',
        title: 'Midsem Viva',
        rubricId,
        scores: [{ criterionId: 'crit-1', score: 4 }],
        remarks: 'Good verbal defense',
      });
    expect(sc.status).toBe(201);
    scorecardId = sc.body.id;

    const patchSc = await request(testApp)
      .patch(`${base}/scorecards/${scorecardId}`)
      .set(ctrlAuth)
      .send({ status: 'approved' });
    expect(patchSc.status).toBe(200);

    const queue = await request(testApp).get(`${base}/pending-queue`).set(ctrlAuth);
    expect(queue.status).toBe(200);
    expect(queue.body.summary).toBeDefined();

    const cx = await request(testApp)
      .post(`${base}/code-complexity`)
      .set(ctrlAuth)
      .send({ language: 'javascript', code: 'function f(a){ for(let i=0;i<a.length;i++){ for(let j=0;j<a.length;j++){} } }' });
    expect(cx.status).toBe(200);
    expect(cx.body.isHeuristic).toBe(true);
    expect(cx.body.maxLoopNestingDepth).toBe(2);
  });

  it('blocks cross-org access from Org B admin', async () => {
    const bAuth = await as(U.adminB);
    const res = await request(testApp).get(`${base}/rubrics`).set(bAuth);
    expect(res.status).toBe(403);
  });
});
