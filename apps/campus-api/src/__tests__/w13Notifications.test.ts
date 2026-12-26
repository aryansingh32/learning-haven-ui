/**
 * Focused W13 unit + integration tests for apps/campus-api/src/routes/notificationsV2.ts
 * Runs directly against disposable PG17 database lh_w13 (NEVER live/Supabase DBs).
 */
import crypto from 'crypto';
import express from 'express';
import 'express-async-errors';
import { SignJWT } from 'jose';
import request from 'supertest';

const DB_URL = process.env.DATABASE_URL ?? '';
if (!DB_URL.includes('lh_w13')) {
  throw new Error(`w13Notifications.test.ts MUST run against lh_w13, refusing DATABASE_URL=${DB_URL || '(empty)'}`);
}

import { requireUser } from '../auth';
import { requireActiveCollege } from '../collegeStatus';
import { rejectSuspended } from '../controls';
import { asSystem, pool } from '../db';
import { errorHandler } from '../errors';
import {
  computeBackoffSeconds,
  dispatchDueNotificationJobs,
  enqueueExamEventNotification,
  escapeHtml,
  notificationsV2Router,
} from '../routes/notificationsV2';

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
api.use('/orgs/:orgId/notifications', notificationsV2Router);
testApp.use('/campus/v1', api);
testApp.use(errorHandler);

const RUN = crypto.randomBytes(4).toString('hex');
const ORG_A = crypto.randomUUID();
const ORG_B = crypto.randomUUID();
const DEPT_A = crypto.randomUUID();
const BATCH_A = crypto.randomUUID();
const BATCH_EMPTY = crypto.randomUUID();

const U = {
  adminA: crypto.randomUUID(),
  facultyA: crypto.randomUUID(),
  evalA: crypto.randomUUID(),
  student1: crypto.randomUUID(),
  student2: crypto.randomUUID(),
  adminB: crypto.randomUUID(),
};

let announcementId = '';
let failedJobId = '';
let inboxNotifId = '';

beforeAll(async () => {
  for (const [name, id] of Object.entries(U)) {
    const email = `${name.toLowerCase()}.${RUN}@w13notif.test`;
    await pool.query(`insert into auth.users (id, email, email_confirmed_at) values ($1, $2, now())`, [id, email]);
    await pool.query(`insert into public.users (id, email, full_name) values ($1, $2, $3)`, [id, email, `W13 ${name}`]);
  }
  await pool.query(`insert into campus.organizations (id, slug, name) values ($1, $2, 'W13 Org A'), ($3, $4, 'W13 Org B')`, [
    ORG_A,
    `w13-a-${RUN}`,
    ORG_B,
    `w13-b-${RUN}`,
  ]);
  await pool.query(`insert into campus.departments (id, org_id, code, name) values ($1, $2, 'CS', 'Computer Science')`, [
    DEPT_A,
    ORG_A,
  ]);
  await pool.query(
    `insert into campus.org_memberships (org_id, user_id, role, status, department_id, roll_number) values
     ($1, $2, 'admin',     'active', $7, null),
     ($1, $3, 'faculty',   'active', $7, null),
     ($1, $4, 'evaluator', 'active', $7, null),
     ($1, $5, 'student',   'active', $7, 'W13R1'),
     ($1, $6, 'student',   'active', $7, 'W13R2'),
     ($8, $9, 'admin',     'active', null, null)`,
    [ORG_A, U.adminA, U.facultyA, U.evalA, U.student1, U.student2, DEPT_A, ORG_B, U.adminB]
  );
  await pool.query(
    `insert into campus.batches (id, org_id, name, department_id) values ($1, $2, 'W13 Batch', $3), ($4, $2, 'W13 Empty Batch', $3)`,
    [BATCH_A, ORG_A, DEPT_A, BATCH_EMPTY]
  );
  await pool.query(
    `insert into campus.batch_members (batch_id, org_id, user_id) values ($1, $2, $3), ($1, $2, $4)`,
    [BATCH_A, ORG_A, U.student1, U.student2]
  );
});

afterAll(async () => {
  await pool.query(`delete from campus.organizations where id in ($1, $2)`, [ORG_A, ORG_B]);
  await pool.query(`delete from auth.users where id = any($1::uuid[])`, [Object.values(U)]);
  await pool.end();
});

describe('W13 pure helpers', () => {
  it('escapes HTML meta characters to prevent XSS in outbound emails', () => {
    expect(escapeHtml(`<script>alert("x&y'z")</script>`)).toBe(
      '&lt;script&gt;alert(&quot;x&amp;y&#39;z&quot;)&lt;/script&gt;'
    );
  });

  it('computes capped exponential backoff deterministically', () => {
    expect(computeBackoffSeconds(1, 30, 3600)).toBe(30);
    expect(computeBackoffSeconds(2, 30, 3600)).toBe(60);
    expect(computeBackoffSeconds(3, 30, 3600)).toBe(120);
    expect(computeBackoffSeconds(20, 30, 3600)).toBe(3600);
  });
});

describe('W13 announcements, broadcasts, preferences, inbox & retries', () => {
  it('reports config honestly without exposing secrets', async () => {
    const res = await request(testApp)
      .get(`/campus/v1/orgs/${ORG_A}/notifications/config`)
      .set(await as(U.student1))
      .expect(200);
    expect(['resend', 'unconfigured']).toContain(res.body.emailProvider);
    expect(res.body).not.toHaveProperty('resendApiKey');
  });

  it('forbids students and evaluators from managing announcements or delivery logs', async () => {
    await request(testApp)
      .post(`/campus/v1/orgs/${ORG_A}/notifications/announcements`)
      .set(await as(U.student1))
      .send({ title: 'Nope', body: 'Blocked', audienceType: 'all' })
      .expect(403);

    await request(testApp)
      .get(`/campus/v1/orgs/${ORG_A}/notifications/history`)
      .set(await as(U.evalA))
      .expect(403);
  });

  it('supports full announcement CRUD and member-scoped reads', async () => {
    const created = await request(testApp)
      .post(`/campus/v1/orgs/${ORG_A}/notifications/announcements`)
      .set(await as(U.facultyA))
      .send({
        title: 'Midterm Room Allocation',
        body: 'Report 20 minutes early with your ID card.',
        audienceType: 'batch',
        audienceId: BATCH_A,
        pinned: true,
        publishNow: true,
        notifyAudience: true,
        channels: ['in_app'],
      })
      .expect(201);
    announcementId = created.body.announcement.id;
    expect(created.body.fanout.inAppSent).toBe(2);

    const studentFeed = await request(testApp)
      .get(`/campus/v1/orgs/${ORG_A}/notifications/my/announcements`)
      .set(await as(U.student1))
      .expect(200);
    expect(studentFeed.body.items.some((a: { id: string }) => a.id === announcementId)).toBe(true);

    const crossOrg = await request(testApp)
      .get(`/campus/v1/orgs/${ORG_A}/notifications/announcements`)
      .set(await as(U.adminB))
      .expect(403);
    expect(crossOrg.body.error).toBeTruthy();

    await request(testApp)
      .patch(`/campus/v1/orgs/${ORG_A}/notifications/announcements/${announcementId}`)
      .set(await as(U.adminA))
      .send({ title: 'Midterm Room Allocation (Updated)', pinned: false })
      .expect(200);

    await request(testApp)
      .delete(`/campus/v1/orgs/${ORG_A}/notifications/announcements/${announcementId}`)
      .set(await as(U.adminA))
      .expect(204);
  });

  it('updates org-scoped preferences and respects muted categories on broadcast', async () => {
    await request(testApp)
      .put(`/campus/v1/orgs/${ORG_A}/notifications/my/preferences`)
      .set(await as(U.student1))
      .send({ emailEnabled: false, inAppEnabled: true, mutedCategories: ['drive_announcement'] })
      .expect(200);

    const prefs = await request(testApp)
      .get(`/campus/v1/orgs/${ORG_A}/notifications/my/preferences`)
      .set(await as(U.student1))
      .expect(200);
    expect(prefs.body.emailEnabled).toBe(false);
    expect(prefs.body.mutedCategories).toEqual(['drive_announcement']);

    // Empty batch must NOT return fake recipients: 0 success
    await request(testApp)
      .post(`/campus/v1/orgs/${ORG_A}/notifications/broadcast`)
      .set(await as(U.adminA))
      .send({
        title: 'Empty Batch Test',
        body: 'Should fail honestly',
        audienceType: 'batch',
        audienceId: BATCH_EMPTY,
        channels: ['in_app'],
      })
      .expect(400);

    const bcast = await request(testApp)
      .post(`/campus/v1/orgs/${ORG_A}/notifications/broadcast`)
      .set(await as(U.adminA))
      .send({
        title: 'Placement Drive Open',
        body: 'Register before Friday.',
        audienceType: 'batch',
        audienceId: BATCH_A,
        eventKind: 'drive_announcement',
        channels: ['in_app', 'email'],
        link: '/college/drives',
      })
      .expect(201);

    // student1 muted drive_announcement (both channels skipped_preference = 2)
    // student2 receives in_app (1) + email (queued or skipped_unconfigured = 1)
    expect(bcast.body.totalRecipients).toBe(2);
    expect(bcast.body.inAppSent).toBe(1);
    expect(bcast.body.skippedPreference).toBe(2);
  });

  it('reads inbox and marks notifications read individually and in bulk', async () => {
    const inbox = await request(testApp)
      .get(`/campus/v1/orgs/${ORG_A}/notifications/my/inbox?unread=1`)
      .set(await as(U.student2))
      .expect(200);
    expect(inbox.body.unread).toBeGreaterThanOrEqual(1);
    inboxNotifId = inbox.body.items[0].id;

    await request(testApp)
      .post(`/campus/v1/orgs/${ORG_A}/notifications/my/inbox/${inboxNotifId}/read`)
      .set(await as(U.student2))
      .expect(200);

    // student1 cannot mark student2's notification read
    await request(testApp)
      .post(`/campus/v1/orgs/${ORG_A}/notifications/my/inbox/${inboxNotifId}/read`)
      .set(await as(U.student1))
      .expect(404);

    const bulk = await request(testApp)
      .post(`/campus/v1/orgs/${ORG_A}/notifications/my/inbox/read-all`)
      .set(await as(U.student2))
      .expect(200);
    expect(typeof bulk.body.marked).toBe('number');
  });

  it('handles unconfigured email honestly and retries failed jobs with backoff', async () => {
    // Enqueue exam reminder email with RESEND unset -> skipped_unconfigured
    const unconf = await asSystem((db) =>
      enqueueExamEventNotification(db, ORG_A, 'exam_reminder', {
        recipientUserIds: [U.student2],
        subject: 'Exam starts in 1 hour',
        body: 'Check your seating allocation.',
        channels: ['email'],
        resendApiKey: '',
      })
    );
    expect(unconf.skippedUnconfigured).toBe(1);
    expect(unconf.emailConfigured).toBe(false);

    // Retry the skipped_unconfigured job -> queued
    await request(testApp)
      .post(`/campus/v1/orgs/${ORG_A}/notifications/jobs/${unconf.jobIds[0]}/retry`)
      .set(await as(U.facultyA))
      .expect(200);

    // Dispatch with fake failing fetch (500) -> retried (queued with backoff)
    const failingFetch = jest.fn(async () => new Response('Server error', { status: 500 })) as unknown as typeof fetch;
    const retryRes = await dispatchDueNotificationJobs({
      orgId: ORG_A,
      resendApiKey: 're_test_key',
      fetchFn: failingFetch,
    });
    expect(retryRes.retried).toBeGreaterThanOrEqual(1);

    // Force attempts to max_attempts - 1 and fail permanently -> status = failed
    await pool.query(
      `update campus.notification_jobs set attempts = max_attempts - 1, next_run_at = now() - interval '1 minute', status = 'queued' where id = $1`,
      [unconf.jobIds[0]]
    );
    const failRes = await dispatchDueNotificationJobs({
      orgId: ORG_A,
      resendApiKey: 're_test_key',
      fetchFn: failingFetch,
    });
    expect(failRes.failed).toBeGreaterThanOrEqual(1);
    failedJobId = unconf.jobIds[0];

    const history = await request(testApp)
      .get(`/campus/v1/orgs/${ORG_A}/notifications/history?status=failed`)
      .set(await as(U.facultyA))
      .expect(200);
    expect(history.body.items.some((j: { id: string }) => j.id === failedJobId)).toBe(true);

    // Retry failed job and deliver via 200 OK
    await request(testApp)
      .post(`/campus/v1/orgs/${ORG_A}/notifications/jobs/${failedJobId}/retry`)
      .set(await as(U.facultyA))
      .expect(200);

    const okFetch = jest.fn(async () => new Response(JSON.stringify({ id: 'msg_123' }), { status: 200 })) as unknown as typeof fetch;
    const okRes = await dispatchDueNotificationJobs({
      orgId: ORG_A,
      resendApiKey: 're_test_key',
      fetchFn: okFetch,
    });
    expect(okRes.emailSent).toBeGreaterThanOrEqual(1);
  });
});
