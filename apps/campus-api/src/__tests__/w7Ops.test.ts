/**
 * Focused W7 integration tests for apps/campus-api/src/routes/ops.ts
 * Runs directly against disposable PG17 database lh_w7 (NEVER live/Supabase DBs).
 */
import crypto from 'crypto';
import express from 'express';
import 'express-async-errors';
import { SignJWT } from 'jose';
import request from 'supertest';

const DB_URL = process.env.DATABASE_URL ?? '';
if (!DB_URL.includes('lh_w7') && !DB_URL.includes('forge_db_test')) {
  throw new Error(`w7Ops.test.ts MUST run against a disposable test DB, refusing DATABASE_URL=${DB_URL || '(empty)'}`);
}

import { requireUser } from '../auth';
import { requireActiveCollege } from '../collegeStatus';
import { rejectSuspended } from '../controls';
import { pool } from '../db';
import { errorHandler } from '../errors';
import { opsRouter, runExamOpsTick } from '../routes/ops';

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
api.use('/orgs/:orgId/ops', opsRouter);
testApp.use('/campus/v1', api);
testApp.use(errorHandler);

const RUN = crypto.randomBytes(4).toString('hex');
const ORG_A = crypto.randomUUID();
const ORG_B = crypto.randomUUID();
const CAMPUS_A = crypto.randomUUID();
const BATCH_A = crypto.randomUUID();
const TEST_A = crypto.randomUUID();
const ASSIGN_1 = crypto.randomUUID();
const ASSIGN_2 = crypto.randomUUID();
const ATTEMPT_1 = crypto.randomUUID();

const U = {
  controller: crypto.randomUUID(),
  faculty: crypto.randomUUID(),
  student1: crypto.randomUUID(),
  student2: crypto.randomUUID(),
  student3: crypto.randomUUID(),
  adminB: crypto.randomUUID(),
};

let centreId = '';
let labRoomId = '';
let hallRoomId = '';
let session1Id = '';
let session2Id = '';
let invigilatorRowId = '';

beforeAll(async () => {
  for (const [name, id] of Object.entries(U)) {
    const email = `${name.toLowerCase()}.${RUN}@w7ops.test`;
    await pool.query(`insert into auth.users (id, email, email_confirmed_at) values ($1, $2, now())`, [id, email]);
    await pool.query(`insert into public.users (id, email, full_name) values ($1, $2, $3)`, [id, email, `W7 ${name}`]);
  }

  await pool.query(
    `insert into campus.organizations (id, slug, name) values
       ($1, $2, 'W7 Ops College A'),
       ($3, $4, 'W7 Ops College B')`,
    [ORG_A, `w7-a-${RUN}`, ORG_B, `w7-b-${RUN}`]
  );

  await pool.query(
    `insert into campus.campuses (id, org_id, name, code) values ($1, $2, 'Main Campus', $3)`,
    [CAMPUS_A, ORG_A, `MC-${RUN}`]
  );

  await pool.query(
    `insert into campus.org_memberships (org_id, user_id, role, status, roll_number) values
       ($1, $2, 'exam_controller', 'active', null),
       ($1, $3, 'faculty',         'active', null),
       ($1, $4, 'student',         'active', 'CSE-01'),
       ($1, $5, 'student',         'active', 'CSE-02'),
       ($1, $6, 'student',         'active', 'CSE-03'),
       ($7, $8, 'admin',           'active', null)`,
    [ORG_A, U.controller, U.faculty, U.student1, U.student2, U.student3, ORG_B, U.adminB]
  );

  await pool.query(`insert into campus.batches (id, org_id, name) values ($1, $2, 'CSE 2026')`, [BATCH_A, ORG_A]);
  await pool.query(
    `insert into campus.batch_members (batch_id, org_id, user_id) values
       ($1, $2, $3), ($1, $2, $4), ($1, $2, $5)`,
    [BATCH_A, ORG_A, U.student1, U.student2, U.student3]
  );

  await pool.query(
    `insert into public.tests (id, owner_org_id, slug, title, duration_seconds, is_published)
     values ($1, $2, $3, 'Data Structures Final', 3600, true)`,
    [TEST_A, ORG_A, `w7-ds-${RUN}`]
  );

  await pool.query(
    `insert into campus.assignments (id, org_id, batch_id, test_id, title, opens_at, closes_at, status) values
       ($1, $3, $4, $5, 'DSA Midsem', now() - interval '1 hour', now() + interval '4 hours', 'published'),
       ($2, $3, $4, $5, 'OS Midsem',  now() + interval '1 hour', now() + interval '5 hours', 'published')`,
    [ASSIGN_1, ASSIGN_2, ORG_A, BATCH_A, TEST_A]
  );

  await pool.query(
    `insert into public.test_attempts
       (id, user_id, test_id, org_id, assignment_id, status, started_at, expires_at, submitted_at, submit_reason, total_questions, total_marks)
     values
       ($1, $2, $3, $4, $5, 'completed', now() - interval '45 minutes', now() + interval '15 minutes', now() - interval '10 minutes', 'manual', 10, 100)`,
    [ATTEMPT_1, U.student1, TEST_A, ORG_A, ASSIGN_1]
  );
});

afterAll(async () => {
  await pool.end();
});

const base = `/campus/v1/orgs/${ORG_A}/ops`;

describe('W7 Exam Operations API', () => {
  it('creates centres, rooms, and bulk lab workstations', async () => {
    const auth = await as(U.controller);

    const cRes = await request(testApp)
      .post(`${base}/centres`)
      .set(auth)
      .send({ campusId: CAMPUS_A, name: 'Block A Exam Centre', code: 'BLK-A', address: 'Floor 2' });
    expect(cRes.status).toBe(201);
    centreId = cRes.body.id;

    const labRes = await request(testApp)
      .post(`${base}/rooms`)
      .set(auth)
      .send({
        centreId,
        name: 'Lab 101',
        code: 'L101',
        roomType: 'computer_lab',
        seatingCapacity: 2,
        workstationCount: 2,
      });
    expect(labRes.status).toBe(201);
    labRoomId = labRes.body.id;

    const hallRes = await request(testApp)
      .post(`${base}/rooms`)
      .set(auth)
      .send({
        centreId,
        name: 'Main Hall',
        code: 'MH1',
        roomType: 'hall',
        seatingCapacity: 50,
      });
    expect(hallRes.status).toBe(201);
    hallRoomId = hallRes.body.id;

    const wsRes = await request(testApp)
      .post(`${base}/rooms/${labRoomId}/workstations`)
      .set(auth)
      .send({ prefix: 'PC', count: 2, specs: { ramGb: 16, os: 'Ubuntu 24.04' } });
    expect(wsRes.status).toBe(201);
    expect(wsRes.body).toHaveLength(2);
  });

  it('bulk schedules sessions and detects room, batch, and invigilator conflicts', async () => {
    const auth = await as(U.controller);
    const start1 = new Date(Date.now() + 2 * 60 * 60 * 1000);
    const end1 = new Date(start1.getTime() + 2 * 60 * 60 * 1000);
    const start2 = new Date(start1.getTime() + 3 * 60 * 60 * 1000);
    const end2 = new Date(start2.getTime() + 2 * 60 * 60 * 1000);

    const bulkRes = await request(testApp)
      .post(`${base}/schedule/bulk`)
      .set(auth)
      .send({
        sessions: [
          {
            assignmentId: ASSIGN_1,
            roomId: labRoomId,
            sessionLabel: 'DSA Lab Slot 1',
            startsAt: start1.toISOString(),
            endsAt: end1.toISOString(),
            labPractical: true,
            invigilatorIds: [U.faculty],
          },
          {
            assignmentId: ASSIGN_2,
            roomId: hallRoomId,
            sessionLabel: 'OS Hall Slot 1',
            startsAt: start2.toISOString(),
            endsAt: end2.toISOString(),
            labPractical: false,
          },
        ],
      });
    expect(bulkRes.status).toBe(201);
    expect(bulkRes.body.count).toBe(2);
    session1Id = bulkRes.body.created[0].id;
    session2Id = bulkRes.body.created[1].id;

    // Overlapping room + batch + invigilator conflict check
    const conflictRes = await request(testApp)
      .post(`${base}/schedule/conflicts`)
      .set(auth)
      .send({
        assignmentId: ASSIGN_2,
        roomId: labRoomId,
        invigilatorIds: [U.faculty],
        startsAt: new Date(start1.getTime() + 30 * 60 * 1000).toISOString(),
        endsAt: new Date(end1.getTime() - 15 * 60 * 1000).toISOString(),
      });
    expect(conflictRes.status).toBe(200);
    expect(conflictRes.body.hasConflicts).toBe(true);
    expect(conflictRes.body.roomConflicts.length).toBeGreaterThanOrEqual(1);
    expect(conflictRes.body.batchConflicts.length).toBeGreaterThanOrEqual(1);
    expect(conflictRes.body.invigilatorConflicts.length).toBeGreaterThanOrEqual(1);
  });

  it('enforces capacity on auto-seat and allocates lab workstations', async () => {
    const auth = await as(U.controller);

    // Lab capacity is 2, batch has 3 students -> must return 409
    const failRes = await request(testApp)
      .post(`${base}/sessions/${session1Id}/auto-seat`)
      .set(auth)
      .send({ prefix: 'L' });
    expect(failRes.status).toBe(409);

    // Auto-seating 2 students into lab succeeds with workstations attached
    const okRes = await request(testApp)
      .post(`${base}/sessions/${session1Id}/auto-seat`)
      .set(auth)
      .send({ prefix: 'L', studentIds: [U.student1, U.student2] });
    expect(okRes.status).toBe(201);
    expect(okRes.body.seated).toBe(2);
    expect(okRes.body.seats[0].workstationId).toBeTruthy();

    // Hall capacity is 50, all 3 fit
    const hallSeat = await request(testApp)
      .post(`${base}/sessions/${session2Id}/auto-seat`)
      .set(auth)
      .send({ prefix: 'H' });
    expect(hallSeat.status).toBe(201);
    expect(hallSeat.body.seated).toBe(3);
  });

  it('blocks students as invigilators and allows staff assignment', async () => {
    const auth = await as(U.controller);
    const bad = await request(testApp)
      .post(`${base}/sessions/${session2Id}/invigilators`)
      .set(auth)
      .send({ userId: U.student1 });
    expect(bad.status).toBe(400);

    const ok = await request(testApp)
      .post(`${base}/sessions/${session2Id}/invigilators`)
      .set(auth)
      .send({ userId: U.faculty, roleLabel: 'Room Invigilator' });
    expect(ok.status).toBe(201);
    invigilatorRowId = ok.body.id;

    const del = await request(testApp)
      .delete(`${base}/sessions/${session2Id}/invigilators/${invigilatorRowId}`)
      .set(auth);
    expect(del.status).toBe(204);
  });

  it('handles attendance, identity check gate, start authorisation, and absentees', async () => {
    const auth = await as(U.controller);

    const unverifiedAuth = await request(testApp)
      .post(`${base}/assignments/${ASSIGN_1}/authorize-start`)
      .set(auth)
      .send({ userId: U.student1, authorized: true });
    expect(unverifiedAuth.status).toBe(400);

    const checkIn = await request(testApp)
      .post(`${base}/assignments/${ASSIGN_1}/check-in`)
      .set(auth)
      .send({ userId: U.student1, sessionId: session1Id, status: 'checked_in' });
    expect(checkIn.status).toBe(200);

    const verify = await request(testApp)
      .post(`${base}/assignments/${ASSIGN_1}/verify-identity`)
      .set(auth)
      .send({ userId: U.student1, verified: true, note: 'Checked college ID card' });
    expect(verify.status).toBe(200);
    expect(verify.body.identityVerified).toBe(true);

    const authStart = await request(testApp)
      .post(`${base}/assignments/${ASSIGN_1}/authorize-start`)
      .set(auth)
      .send({ userId: U.student1, authorized: true, sessionId: session1Id });
    expect(authStart.status).toBe(200);
    expect(authStart.body.startAuthorized).toBe(true);

    const abs = await request(testApp)
      .post(`${base}/assignments/${ASSIGN_1}/mark-absentees`)
      .set(auth)
      .send({ sessionId: session1Id });
    expect(abs.status).toBe(200);
    expect(abs.body.markedAbsent).toBe(2);
  });

  it('generates admit cards and restricts my-admit-card to student self access', async () => {
    const ctrlAuth = await as(U.controller);
    const stuAuth = await as(U.student1);

    const gen = await request(testApp)
      .post(`${base}/assignments/${ASSIGN_1}/admit-cards/generate`)
      .set(ctrlAuth)
      .send({ regenerate: true });
    expect(gen.status).toBe(201);
    expect(gen.body.totalEligible).toBe(3);

    const list = await request(testApp)
      .get(`${base}/assignments/${ASSIGN_1}/admit-cards`)
      .set(ctrlAuth);
    expect(list.status).toBe(200);
    expect(list.body).toHaveLength(3);

    const own = await request(testApp)
      .get(`${base}/my-admit-card/${ASSIGN_1}`)
      .set(stuAuth);
    expect(own.status).toBe(200);
    expect(own.body.seatNumber).toBeTruthy();

    // Staff blocked from student-only endpoint
    const staffCall = await request(testApp)
      .get(`${base}/my-admit-card/${ASSIGN_1}`)
      .set(ctrlAuth);
    expect(staffCall.status).toBe(403);
  });

  it('supports delay, pause, resume, audited attempt reopen, and accommodations v2', async () => {
    const auth = await as(U.controller);

    const delay = await request(testApp)
      .post(`${base}/sessions/${session1Id}/delay`)
      .set(auth)
      .send({ delayMinutes: 15, reason: 'Projector calibration delay' });
    expect(delay.status).toBe(200);
    expect(delay.body.session.status).toBe('delayed');

    const pause = await request(testApp)
      .post(`${base}/sessions/${session1Id}/pause`)
      .set(auth)
      .send({ reason: 'Power flicker in Lab 101' });
    expect(pause.status).toBe(200);
    expect(pause.body.session.status).toBe('paused');

    const resume = await request(testApp)
      .post(`${base}/sessions/${session1Id}/resume`)
      .set(auth)
      .send({ extendMinutes: 10, resolutionNote: 'UPS online' });
    expect(resume.status).toBe(200);
    expect(resume.body.session.status).toBe('active');
    expect(resume.body.resolvedInterruptions).toBe(1);

    const reopen = await request(testApp)
      .post(`${base}/attempts/${ATTEMPT_1}/reopen`)
      .set(auth)
      .send({ reason: 'Network outage forced early submit', extraMinutes: 20 });
    expect(reopen.status).toBe(201);
    expect(reopen.body.attempt.status).toBe('in_progress');
    expect(reopen.body.reopening.extraMinutes).toBe(20);

    const acc = await request(testApp)
      .put(`${base}/assignments/${ASSIGN_1}/accommodations-v2/${U.student2}`)
      .set(auth)
      .send({
        extraPercent: 0,
        extraMinutesFixed: 30,
        separateAttemptAllowed: true,
        altArrangementNote: 'Quiet ground-floor cubicle',
      });
    expect(acc.status).toBe(200);
    expect(acc.body.extraMinutesFixed).toBe(30);
    expect(acc.body.separateAttemptAllowed).toBe(true);
  });

  it('runs scheduler tick, centre reports, controller overview, and blocks cross-org access', async () => {
    const auth = await as(U.controller);
    const otherAuth = await as(U.adminB);

    // Move session2 window so tick flags it overdue once active
    await pool.query(
      `update campus.exam_sessions set starts_at = now() - interval '2 hours', ends_at = now() - interval '5 minutes', status = 'active' where id = $1`,
      [session2Id]
    );
    const client = await pool.connect();
    try {
      const tick = await runExamOpsTick(client, ORG_A);
      expect(tick.overdueFlaggedCount).toBeGreaterThanOrEqual(1);
    } finally {
      client.release();
    }

    const centreReport = await request(testApp).get(`${base}/reports/centres`).set(auth);
    expect(centreReport.status).toBe(200);
    expect(centreReport.body.length).toBeGreaterThanOrEqual(1);

    const overview = await request(testApp).get(`${base}/controller/overview`).set(auth);
    expect(overview.status).toBe(200);
    expect(overview.body.interruptions.reopeningsCount).toBe(1);
    expect(overview.body.liveSessions.length).toBeGreaterThanOrEqual(1);

    const crossOrg = await request(testApp).get(`${base}/controller/overview`).set(otherAuth);
    expect(crossOrg.status).toBe(403);
  });
});
