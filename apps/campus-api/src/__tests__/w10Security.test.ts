/**
 * Focused W10 integration tests for apps/campus-api/src/routes/security.ts
 * Runs directly against disposable PG17 database lh_w10 (NEVER live/Supabase DBs).
 */
import crypto from 'crypto';
import express from 'express';
import 'express-async-errors';
import { SignJWT } from 'jose';
import request from 'supertest';

const DB_URL = process.env.DATABASE_URL ?? '';
if (!DB_URL.includes('lh_w10') && !DB_URL.includes('forge_db_test')) {
  throw new Error(`w10Security.test.ts MUST run against a disposable test DB, refusing DATABASE_URL=${DB_URL || '(empty)'}`);
}

import { requireUser } from '../auth';
import { requireActiveCollege } from '../collegeStatus';
import { rejectSuspended } from '../controls';
import { pool } from '../db';
import { errorHandler } from '../errors';
import { securityRouter } from '../routes/security';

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
api.use('/orgs/:orgId/security', securityRouter);
testApp.use('/campus/v1', api);
testApp.use(errorHandler);

const RUN = crypto.randomBytes(4).toString('hex');
const ORG_A = crypto.randomUUID();
const ORG_B = crypto.randomUUID();
const BATCH_A = crypto.randomUUID();
const TEST_A = crypto.randomUUID();
const Q_CODE = crypto.randomUUID();
const ASSIGN_A = crypto.randomUUID();
const ATT_1 = crypto.randomUUID();
const ATT_2 = crypto.randomUUID();

const U = {
  invig: crypto.randomUUID(),
  student1: crypto.randomUUID(),
  student2: crypto.randomUUID(),
  adminB: crypto.randomUUID(),
};

let incidentId = '';
let appealId = '';
let pairId = '';

beforeAll(async () => {
  for (const [name, id] of Object.entries(U)) {
    const email = `${name.toLowerCase()}.${RUN}@w10sec.test`;
    await pool.query(`insert into auth.users (id, email, email_confirmed_at) values ($1, $2, now())`, [id, email]);
    await pool.query(`insert into public.users (id, email, full_name) values ($1, $2, $3)`, [id, email, `W10 ${name}`]);
  }
  await pool.query(`insert into campus.organizations (id, slug, name) values ($1, $2, 'W10 Org A'), ($3, $4, 'W10 Org B')`, [
    ORG_A, `w10-a-${RUN}`, ORG_B, `w10-b-${RUN}`,
  ]);
  await pool.query(
    `insert into campus.org_memberships (org_id, user_id, role, status, roll_number) values
     ($1, $2, 'faculty', 'active', null),
     ($1, $3, 'student', 'active', 'R001'),
     ($1, $4, 'student', 'active', 'R002'),
     ($5, $6, 'admin',   'active', null)`,
    [ORG_A, U.invig, U.student1, U.student2, ORG_B, U.adminB],
  );
  await pool.query(`insert into campus.batches (id, org_id, name) values ($1, $2, 'W10 Batch')`, [BATCH_A, ORG_A]);
  await pool.query(
    `insert into campus.batch_members (batch_id, org_id, user_id) values ($1, $2, $3), ($1, $2, $4)`,
    [BATCH_A, ORG_A, U.student1, U.student2],
  );
  await pool.query(
    `insert into public.tests (id, owner_org_id, slug, title, duration_seconds, is_published)
     values ($1, $2, $3, 'W10 Exam', 3600, true)`,
    [TEST_A, ORG_A, `w10-test-${RUN}`],
  );
  await pool.query(
    `insert into public.testseries_questions (id, owner_org_id, question_type, body, marks, starter_code)
     values ($1, $2, 'coding', 'Implement twoSum', 10, '{"javascript":"function twoSum(a,b){}"}'::jsonb)`,
    [Q_CODE, ORG_A],
  );
  await pool.query(
    `insert into campus.assignments (id, org_id, batch_id, test_id, title, opens_at, closes_at, status)
     values ($1, $2, $3, $4, 'W10 Security Midterm', now() - interval '1 hour', now() + interval '2 hours', 'published')`,
    [ASSIGN_A, ORG_A, BATCH_A, TEST_A],
  );

  const codeA = `function solve(nums, target) {
    const map = new Map();
    for (let i = 0; i < nums.length; i++) {
      const need = target - nums[i];
      if (map.has(need)) return [map.get(need), i];
      map.set(nums[i], i);
    }
    return [-1, -1];
  }`;
  const codeB = `function solve(arr, goal) {
    const seen = new Map();
    for (let idx = 0; idx < arr.length; idx++) {
      const diff = goal - arr[idx];
      if (seen.has(diff)) return [seen.get(diff), idx];
      seen.set(arr[idx], idx);
    }
    return [-1, -1];
  }`;

  await pool.query(
    `insert into public.test_attempts (id, user_id, test_id, org_id, assignment_id, status, started_at, expires_at, submitted_at, answers, total_questions, total_marks)
     values
       ($1, $3, $5, $6, $7, 'in_progress', now() - interval '25 min', now() + interval '35 min', null, $8::jsonb, 1, 10),
       ($2, $4, $5, $6, $7, 'in_progress', now() - interval '25 min', now() + interval '35 min', null, $9::jsonb, 1, 10)`,
    [
      ATT_1, ATT_2, U.student1, U.student2, TEST_A, ORG_A, ASSIGN_A,
      JSON.stringify([{ question_id: Q_CODE, code: codeA }]),
      JSON.stringify([{ question_id: Q_CODE, code: codeB }]),
    ],
  );
});

afterAll(async () => {
  await pool.end();
});

describe('W10 securityRouter integration', () => {
  it('saves and serves honest delivery mode & disclosure settings', async () => {
    const putRes = await request(testApp)
      .put(`/campus/v1/orgs/${ORG_A}/security/assignments/${ASSIGN_A}/security-settings`)
      .set(await as(U.invig))
      .send({
        deliveryMode: 'seb_pending_ext',
        blockPrint: true,
        detectDevtools: true,
        detectMultiScreen: true,
        requireScreenSharePerm: true,
        singleActiveSession: true,
        webcamDisclosureText: 'Periodic snapshots for human review only.',
        screenDisclosureText: 'Browser screen-share permission signal only.',
      });
    expect(putRes.status).toBe(200);
    expect(putRes.body.deliveryMode).toBe('seb_pending_ext');
    expect(putRes.body.humanReviewRequired).toBe(true);

    const stuRes = await request(testApp)
      .get(`/campus/v1/orgs/${ORG_A}/security/my/assignments/${ASSIGN_A}/security-settings`)
      .set(await as(U.student1));
    expect(stuRes.status).toBe(200);
    expect(stuRes.body.webcamDisclosureText).toContain('human review');
  });

  it('detects concurrent active sessions (G1.11)', async () => {
    const first = await request(testApp)
      .post(`/campus/v1/orgs/${ORG_A}/security/attempts/${ATT_1}/session-check`)
      .set(await as(U.student1))
      .send({ sessionToken: 'session-device-alpha-001' });
    expect(first.status).toBe(200);
    expect(first.body.conflict).toBe(false);

    const clash = await request(testApp)
      .post(`/campus/v1/orgs/${ORG_A}/security/attempts/${ATT_1}/session-check`)
      .set(await as(U.student1))
      .send({ sessionToken: 'session-device-beta-002' });
    expect(clash.status).toBe(409);
    expect(clash.body.multipleActiveSession).toBe(true);
    expect(clash.body.humanReviewRequired).toBe(true);
  });

  it('runs unified incident lifecycle: create -> review -> warn -> student appeal -> overturn', async () => {
    const created = await request(testApp)
      .post(`/campus/v1/orgs/${ORG_A}/security/incidents`)
      .set(await as(U.invig))
      .send({
        assignmentId: ASSIGN_A,
        attemptId: ATT_1,
        studentId: U.student1,
        category: 'invigilator_flag',
        source: 'invigilator',
        note: 'Observed repeated off-screen gaze.',
      });
    expect(created.status).toBe(201);
    incidentId = created.body.id;

    // Cannot jump straight from open -> confirmed_violation
    const badJump = await request(testApp)
      .post(`/campus/v1/orgs/${ORG_A}/security/incidents/${incidentId}/transition`)
      .set(await as(U.invig))
      .send({ toStatus: 'confirmed_violation', decisionNote: 'Skipping review' });
    expect(badJump.status).toBe(409);

    const underReview = await request(testApp)
      .post(`/campus/v1/orgs/${ORG_A}/security/incidents/${incidentId}/transition`)
      .set(await as(U.invig))
      .send({ toStatus: 'under_review', note: 'Checking chat & snapshots' });
    expect(underReview.status).toBe(200);

    const warned = await request(testApp)
      .post(`/campus/v1/orgs/${ORG_A}/security/incidents/${incidentId}/transition`)
      .set(await as(U.invig))
      .send({ toStatus: 'warning_issued', decisionNote: 'First formal warning issued.' });
    expect(warned.status).toBe(200);

    const appeal = await request(testApp)
      .post(`/campus/v1/orgs/${ORG_A}/security/my/incidents/${incidentId}/appeal`)
      .set(await as(U.student1))
      .send({ appealText: 'I was writing rough calculations on permitted blank paper.' });
    expect(appeal.status).toBe(201);
    appealId = appeal.body.id;

    const decided = await request(testApp)
      .post(`/campus/v1/orgs/${ORG_A}/security/incidents/${incidentId}/appeals/${appealId}/decide`)
      .set(await as(U.invig))
      .send({ status: 'overturned', decisionNote: 'Accepted explanation after review.' });
    expect(decided.status).toBe(200);
    expect(decided.body.incidentStatus).toBe('dismissed_false_positive');

    const detail = await request(testApp)
      .get(`/campus/v1/orgs/${ORG_A}/security/incidents/${incidentId}`)
      .set(await as(U.invig));
    expect(detail.status).toBe(200);
    expect(detail.body.history.length).toBeGreaterThanOrEqual(4);
  });

  it('keeps internal invigilator notes hidden from students while allowing proctor chat', async () => {
    const noteRes = await request(testApp)
      .post(`/campus/v1/orgs/${ORG_A}/security/attempts/${ATT_1}/actions`)
      .set(await as(U.invig))
      .send({ action: 'note', message: 'SECRET internal note' });
    expect(noteRes.status).toBe(201);

    const stuActions = await request(testApp)
      .get(`/campus/v1/orgs/${ORG_A}/security/attempts/${ATT_1}/actions`)
      .set(await as(U.student1));
    expect(stuActions.status).toBe(403);

    const scanRes = await request(testApp)
      .post(`/campus/v1/orgs/${ORG_A}/security/attempts/${ATT_1}/actions`)
      .set(await as(U.invig))
      .send({ action: 'room_scan_request', message: 'Please confirm your desk is clear.' });
    expect(scanRes.status).toBe(201);

    const stuMsgs = await request(testApp)
      .get(`/campus/v1/orgs/${ORG_A}/security/attempts/${ATT_1}/messages`)
      .set(await as(U.student1));
    expect(stuMsgs.status).toBe(200);
    expect(stuMsgs.body.messages.some((m: { body: string }) => m.body.includes('SECRET'))).toBe(false);
    expect(stuMsgs.body.messages.some((m: { body: string }) => m.body.includes('desk is clear'))).toBe(true);
  });

  it('runs internal code similarity across attempts with shared fragments and hides from students', async () => {
    const runRes = await request(testApp)
      .post(`/campus/v1/orgs/${ORG_A}/security/assignments/${ASSIGN_A}/similarity/run`)
      .set(await as(U.invig))
      .send({ compareScope: 'within_assignment', kind: 'code', threshold: 45 });
    expect(runRes.status).toBe(201);
    expect(runRes.body.pairsFlagged).toBeGreaterThanOrEqual(1);
    expect(runRes.body.humanReviewRequired).toBe(true);

    const pairsRes = await request(testApp)
      .get(`/campus/v1/orgs/${ORG_A}/security/assignments/${ASSIGN_A}/similarity/pairs`)
      .set(await as(U.invig));
    expect(pairsRes.status).toBe(200);
    expect(pairsRes.body.pairs.length).toBeGreaterThanOrEqual(1);
    expect(pairsRes.body.pairs[0].sharedFragments.length).toBeGreaterThanOrEqual(1);
    pairId = pairsRes.body.pairs[0].id;

    // Student blocked from similarity endpoints
    const stuPairs = await request(testApp)
      .get(`/campus/v1/orgs/${ORG_A}/security/assignments/${ASSIGN_A}/similarity/pairs`)
      .set(await as(U.student1));
    expect(stuPairs.status).toBe(403);

    // Cross-org admin blocked
    const otherOrg = await request(testApp)
      .get(`/campus/v1/orgs/${ORG_A}/security/incidents`)
      .set(await as(U.adminB));
    expect(otherOrg.status).toBe(403);

    // Escalate pair creates linked incident
    const esc = await request(testApp)
      .patch(`/campus/v1/orgs/${ORG_A}/security/similarity/pairs/${pairId}/review`)
      .set(await as(U.invig))
      .send({ reviewStatus: 'escalated', reviewerNote: 'Needs viva check.', createIncident: true });
    expect(esc.status).toBe(200);
    expect(esc.body.incidentId).toBeTruthy();
  });
});
