/**
 * End-to-end Campus API story against a real Postgres with every migration
 * applied: two colleges, a roster upload, a faculty-authored test, a
 * proctored assignment, a student sitting it, and the results report.
 * Each request is authenticated with a signed JWT, so RLS runs for real.
 */
import { SignJWT } from 'jose';
import request from 'supertest';
import { app } from '../app';
import { pool } from '../db';
import { forgetControls } from '../controls';
import { setPlatformAuthAdminForTest } from '../routes/platform';

const SECRET = new TextEncoder().encode(process.env.SUPABASE_JWT_SECRET!);
const ISSUER = 'http://supabase.test/auth/v1';

async function token(sub: string, opts: { secret?: Uint8Array; expiresAt?: number } = {}) {
  return new SignJWT({ role: 'authenticated' })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(sub)
    .setIssuer(ISSUER)
    .setAudience('authenticated')
    .setIssuedAt()
    .setExpirationTime(opts.expiresAt ?? '1h')
    .sign(opts.secret ?? SECRET);
}

const U = {
  adminA: 'a0000000-0000-0000-0000-000000000001',
  facultyA: 'a0000000-0000-0000-0000-000000000002',
  s1: 'a0000000-0000-0000-0000-000000000011', // verified, will be on the roster
  s2: 'a0000000-0000-0000-0000-000000000012', // verified, never on the roster
  adminB: 'b0000000-0000-0000-0000-000000000001',
  facultyB: 'b0000000-0000-0000-0000-000000000002',
  forgeAdmin: 'f0000000-0000-0000-0000-000000000001',
  invigA: 'a0000000-0000-0000-0000-000000000003',
  evalA: 'a0000000-0000-0000-0000-000000000004',
};
const ORG_A = 'aaaaaaaa-1111-0000-0000-00000000000a';
const ORG_B = 'bbbbbbbb-1111-0000-0000-00000000000b';
const BATCH_A = 'aaaaaaaa-1111-0000-0000-0000000000b1';
const BATCH_B = 'bbbbbbbb-1111-0000-0000-0000000000b1';

const as = async (who: string) => ({ Authorization: `Bearer ${await token(who)}` });
const TEST_DEVICE = 'd'.repeat(64);
// Proctored exams enforce X-Device-Id (W0-B guardDevice fail-closed fix).
const asDevice = async (who: string, device = TEST_DEVICE) => ({ ...(await as(who)), 'X-Device-Id': device });

beforeAll(async () => {
  const users = Object.entries(U).map(([name, id]) => ({ id, email: `${name.toLowerCase()}@${name.endsWith('B') ? 'b' : 'a'}.edu` }));
  for (const u of users) {
    await pool.query(`insert into auth.users (id, email, email_confirmed_at) values ($1, $2, now())`, [u.id, u.email]);
    await pool.query(`insert into public.users (id, email, full_name) values ($1, $2, $3)`, [u.id, u.email, u.email.split('@')[0]]);
  }
  await pool.query(`update public.users set role = 'super_admin' where id = $1`, [U.forgeAdmin]);
  await pool.query(`insert into campus.organizations (id, slug, name) values ($1, 'college-a', 'College A'), ($2, 'college-b', 'College B')`, [ORG_A, ORG_B]);
  await pool.query(`insert into campus.departments (org_id, name, code) values ($1, 'Computer Science', 'CSE')`, [ORG_A]);
  await pool.query(`insert into campus.batches (id, org_id, name) values ($1, $2, 'CSE-2027-A'), ($3, $4, 'B1')`, [BATCH_A, ORG_A, BATCH_B, ORG_B]);
  await pool.query(
    `insert into campus.org_memberships (org_id, user_id, role) values
       ($1, $2, 'admin'), ($1, $3, 'faculty'), ($4, $5, 'admin'), ($4, $6, 'faculty'), ($1, $7, 'invigilator')`,
    [ORG_A, U.adminA, U.facultyA, ORG_B, U.adminB, U.facultyB, U.invigA]
  );
});

afterAll(() => pool.end());

describe('authentication', () => {
  it('rejects missing, forged and expired tokens', async () => {
    expect((await request(app).get('/campus/v1/me')).status).toBe(401);
    const forged = await token(U.s1, { secret: new TextEncoder().encode('wrong-secret') });
    expect((await request(app).get('/campus/v1/me').set('Authorization', `Bearer ${forged}`)).status).toBe(401);
    const expired = await token(U.s1, { expiresAt: Math.floor(Date.now() / 1000) - 60 });
    expect((await request(app).get('/campus/v1/me').set('Authorization', `Bearer ${expired}`)).status).toBe(401);
  });
});

describe('roster upload', () => {
  it('previews problems line by line without writing anything', async () => {
    const csv = 'Email,Name,Roll No,Branch,Section\nunknown-batch@a.edu,X,1,CSE,NoSuchBatch\nnot-an-email,Y,2,,\ns1@a.edu,Student One,21CS001,CSE,CSE-2027-A\n';
    const res = await request(app).post(`/campus/v1/orgs/${ORG_A}/roster/preview`).set(await as(U.adminA)).send({ csv });
    expect(res.status).toBe(200);
    expect(res.body.summary).toMatchObject({ valid: 1, invalid: 2 });
    expect(res.body.errors.map((e: { line: number }) => e.line)).toEqual([2, 3]);
    const { rows } = await pool.query(`select count(*)::int as n from campus.roster_entries where org_id = $1`, [ORG_A]);
    expect(rows[0].n).toBe(0);
  });

  it('refuses the whole file while any line is wrong, then imports a clean one', async () => {
    const bad = await request(app).post(`/campus/v1/orgs/${ORG_A}/roster/import`).set(await as(U.adminA))
      .send({ csv: 'email,batch\ns1@a.edu,NoSuchBatch\n' });
    expect(bad.status).toBe(400);
    expect(bad.body.details).toHaveLength(1);

    const ok = await request(app).post(`/campus/v1/orgs/${ORG_A}/roster/import`).set(await as(U.adminA))
      .send({ csv: 'Email,Name,Roll No,Branch,Section\ns1@a.edu,Student One,21CS001,CSE,CSE-2027-A\n' });
    expect(ok.status).toBe(200);
    expect(ok.body.imported).toBe(1);
  });

  it('keeps the roster away from faculty and other colleges', async () => {
    expect((await request(app).get(`/campus/v1/orgs/${ORG_A}/roster`).set(await as(U.facultyA))).status).toBe(403);
    expect((await request(app).get(`/campus/v1/orgs/${ORG_A}/roster`).set(await as(U.adminB))).status).toBe(403);
    expect((await request(app).post(`/campus/v1/orgs/${ORG_A}/roster/import`).set(await as(U.adminB))
      .send({ csv: 'email\nintruder@b.edu\n' })).status).toBe(403);
  });

  it('attaches the student on first sign-in', async () => {
    const res = await request(app).get('/campus/v1/me').set(await as(U.s1));
    expect(res.body.claimed).toBe(1);
    expect(res.body.memberships).toEqual([expect.objectContaining({ orgId: ORG_A, role: 'student', rollNumber: '21CS001' })]);
    const none = await request(app).get('/campus/v1/me').set(await as(U.s2));
    expect(none.body.memberships).toEqual([]);
  });
});

let testId: string;
let assignmentId: string;

describe('faculty authoring', () => {
  it('builds and publishes a college test', async () => {
    const created = await request(app).post(`/campus/v1/orgs/${ORG_A}/tests`).set(await as(U.facultyA))
      .send({ title: 'Arrays weekly test', durationMinutes: 20 });
    expect(created.status).toBe(201);
    testId = created.body.id;

    const early = await request(app).patch(`/campus/v1/orgs/${ORG_A}/tests/${testId}`).set(await as(U.facultyA)).send({ published: true });
    expect(early.status).toBe(400);

    const questions = [
      { type: 'mcq', body: 'Index of first element?', options: ['0', '1'], correct: [0], marks: 2, negativeMarks: 1 },
      { type: 'msq', body: 'Which are O(1)?', options: ['Index access', 'Linear search', 'Push to end'], correct: [0, 2], marks: 2 },
      { type: 'nat', body: 'Length of [1,2,3]?', natAnswer: 3, marks: 1 },
    ];
    for (const q of questions) {
      const res = await request(app).post(`/campus/v1/orgs/${ORG_A}/tests/${testId}/questions`).set(await as(U.facultyA)).send(q);
      expect(res.status).toBe(201);
    }
    const bad = await request(app).post(`/campus/v1/orgs/${ORG_A}/tests/${testId}/questions`).set(await as(U.facultyA))
      .send({ type: 'mcq', body: 'Two answers?', options: ['a', 'b'], correct: [0, 1] });
    expect(bad.status).toBe(400);

    expect((await request(app).patch(`/campus/v1/orgs/${ORG_A}/tests/${testId}`).set(await as(U.facultyA)).send({ published: true })).status).toBe(200);
    const detail = await request(app).get(`/campus/v1/orgs/${ORG_A}/tests/${testId}`).set(await as(U.facultyA));
    expect(detail.body.questions).toHaveLength(3);
  });

  it('hides the test from other colleges', async () => {
    expect((await request(app).get(`/campus/v1/orgs/${ORG_A}/tests/${testId}`).set(await as(U.facultyB))).status).toBe(403);
    const own = await request(app).get(`/campus/v1/orgs/${ORG_B}/tests/${testId}`).set(await as(U.facultyB));
    expect(own.status).toBe(404);
    const list = await request(app).get(`/campus/v1/orgs/${ORG_B}/tests`).set(await as(U.facultyB));
    expect(list.body.map((t: { id: string }) => t.id)).not.toContain(testId);
  });

  it('refuses to assign another college\'s test', async () => {
    const res = await request(app).post(`/campus/v1/orgs/${ORG_B}/assignments`).set(await as(U.facultyB)).send({
      batchId: BATCH_B, testId, title: 'Borrowed', opensAt: new Date(Date.now() - 60_000), closesAt: new Date(Date.now() + 3_600_000),
    });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('This test is not available to this college');
  });

  it('assigns the test to a batch', async () => {
    const denied = await request(app).post(`/campus/v1/orgs/${ORG_A}/assignments`).set(await as(U.facultyA)).send({
      batchId: BATCH_A, testId, title: 'Week 1 — Arrays', publish: true,
      opensAt: new Date(Date.now() - 60_000), closesAt: new Date(Date.now() + 3_600_000),
      resultRelease: 'immediately', proctoring: { maxViolations: 2, warnFirst: true },
    });
    expect(denied.status).toBe(403);
    const res = await request(app).post(`/campus/v1/orgs/${ORG_A}/assignments`).set(await as(U.adminA)).send({
      batchId: BATCH_A, testId, title: 'Week 1 — Arrays', publish: true,
      opensAt: new Date(Date.now() - 60_000), closesAt: new Date(Date.now() + 3_600_000),
      resultRelease: 'immediately', proctoring: { maxViolations: 2, warnFirst: true },
    });
    expect(res.status).toBe(201);
    assignmentId = res.body.id;
  });
});

describe('a student sits the test', () => {
  let attemptId: string;
  let dealtOrder: string[];

  it('shows the assignment only to the batch', async () => {
    const mine = await request(app).get('/campus/v1/my/assignments').set(await as(U.s1));
    expect(mine.body).toEqual([expect.objectContaining({ id: assignmentId, state: 'open', durationMinutes: 20, attemptsUsed: 0 })]);
    expect(mine.body[0].proctoring).toEqual(expect.objectContaining({ enabled: true, maxViolations: 2, warnFirst: true }));
    expect((await request(app).get('/campus/v1/my/assignments').set(await as(U.s2))).body).toEqual([]);
    expect((await request(app).post(`/campus/v1/my/assignments/${assignmentId}/start`).set(await as(U.s2))).status).toBe(404);
  });

  it('starts without revealing answers', async () => {
    const res = await request(app).post(`/campus/v1/my/assignments/${assignmentId}/start`).set(await asDevice(U.s1));
    expect(res.status).toBe(201);
    attemptId = res.body.attemptId;
    dealtOrder = res.body.questions.map((q: { id: string }) => q.id);
    expect(res.body.questions).toHaveLength(3);
    expect(JSON.stringify(res.body)).not.toMatch(/correct|natAnswer|nat_answer|explanation/i);
    expect(new Date(res.body.expiresAt).getTime() - Date.now()).toBeLessThanOrEqual(20 * 60_000 + 5_000);
    // Starting again resumes the same attempt rather than creating another.
    const again = await request(app).post(`/campus/v1/my/assignments/${assignmentId}/start`).set(await asDevice(U.s1));
    expect(again.body.attemptId).toBe(attemptId);
  });

  it('keeps other people out of the attempt', async () => {
    expect((await request(app).get(`/campus/v1/my/attempts/${attemptId}`).set(await as(U.s2))).status).toBe(404);
    expect((await request(app).post(`/campus/v1/my/attempts/${attemptId}/submit`).set(await as(U.facultyA))).status).toBe(404);
  });

  it('saves answers and rejects options that do not exist', async () => {
    const view = await request(app).get(`/campus/v1/my/attempts/${attemptId}`).set(await asDevice(U.s1));
    const byBody = (b: string) => view.body.questions.find((q: { body: string }) => q.body === b);
    const mcq = byBody('Index of first element?');
    const msq = byBody('Which are O(1)?');
    const nat = byBody('Length of [1,2,3]?');
    const optionId = (q: { options: Array<{ id: string; text: string }> }, text: string) => q.options.find((o) => o.text === text)!.id;

    expect((await request(app).put(`/campus/v1/my/attempts/${attemptId}/answers/${mcq.id}`).set(await asDevice(U.s1))
      .send({ selectedOptions: ['zzz'] })).status).toBe(400);
    for (const [q, body] of [
      [mcq, { selectedOptions: [optionId(mcq, '0')] }],
      [msq, { selectedOptions: [optionId(msq, 'Index access'), optionId(msq, 'Push to end')] }],
      [nat, { natValue: 3 }],
    ] as const) {
      expect((await request(app).put(`/campus/v1/my/attempts/${attemptId}/answers/${q.id}`).set(await asDevice(U.s1)).send(body)).status).toBe(200);
    }
  });

  it('warns first, then counts violations', async () => {
    const first = await request(app).post(`/campus/v1/my/attempts/${attemptId}/events`).set(await asDevice(U.s1)).send({ type: 'tab_switch' });
    expect(first.body).toMatchObject({ severity: 'warning', violationCount: 0, autoSubmitted: false });
    const second = await request(app).post(`/campus/v1/my/attempts/${attemptId}/events`).set(await asDevice(U.s1)).send({ type: 'tab_switch' });
    expect(second.body).toMatchObject({ severity: 'violation', violationCount: 1, autoSubmitted: false });
    const copy = await request(app).post(`/campus/v1/my/attempts/${attemptId}/events`).set(await asDevice(U.s1)).send({ type: 'copy' });
    expect(copy.body).toMatchObject({ severity: 'warning', violationCount: 1 });
  });

  it('scores on submit (on the questions it was dealt) and blocks a second attempt', async () => {
    // Faculty add a question while the student is mid-test; it must not change this attempt's total.
    const added = await request(app).post(`/campus/v1/orgs/${ORG_A}/tests/${testId}/questions`).set(await as(U.facultyA))
      .send({ type: 'nat', body: 'Added mid-test', natAnswer: 1, marks: 10 });
    expect(added.status).toBe(201);
    const res = await request(app).post(`/campus/v1/my/attempts/${attemptId}/submit`).set(await asDevice(U.s1));
    expect(res.body.status).toBe('completed');
    expect(res.body.submitReason).toBe('manual');
    expect(res.body.result).toMatchObject({ released: true, score: 5, totalMarks: 5, correctCount: 3 });
    // The breakdown follows the order this student saw, so "Question 2" means the same thing on both screens.
    expect(res.body.result.perQuestion.map((q: { questionId: string }) => q.questionId)).toEqual(dealtOrder);
    const again = await request(app).post(`/campus/v1/my/assignments/${assignmentId}/start`).set(await asDevice(U.s1));
    expect(again.status).toBe(409);
    const late = await request(app).post(`/campus/v1/my/attempts/${attemptId}/events`).set(await asDevice(U.s1)).send({ type: 'tab_switch' });
    expect(late.body.violationCount).toBe(1);
  });

  it('cannot alter the score directly in the database', async () => {
    const client = await pool.connect();
    try {
      await client.query('begin');
      await client.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: U.s1, role: 'authenticated' })]);
      await client.query('set local role authenticated');
      await expect(client.query(`update public.test_attempts set score = 999 where id = $1`, [attemptId])).rejects.toMatchObject({ code: '42501' });
    } finally {
      await client.query('rollback');
      client.release();
    }
  });
});

describe('results', () => {
  it('reports every student in the batch, with violations', async () => {
    const res = await request(app).get(`/campus/v1/orgs/${ORG_A}/assignments/${assignmentId}/results`).set(await as(U.facultyA));
    expect(res.status).toBe(200);
    expect(res.body.summary).toMatchObject({ assigned: 1, submitted: 1, notAttempted: 0, averagePercent: 100, flagged: 1 });
    expect(res.body.rows[0]).toMatchObject({ rollNumber: '21CS001', status: 'submitted', score: 5, percent: 100, violations: 1 });
  });

  it('exports CSV for admins and blocks other colleges', async () => {
    const csv = await request(app).get(`/campus/v1/orgs/${ORG_A}/assignments/${assignmentId}/results?format=csv`).set(await as(U.adminA));
    expect(csv.status).toBe(200);
    expect(csv.headers['content-type']).toMatch(/text\/csv/);
    expect(csv.text).toContain('"Roll number","Name"');
    expect(csv.text).toContain('"21CS001"');
    // Faculty can view results but not export them (reports.export).
    expect((await request(app).get(`/campus/v1/orgs/${ORG_A}/assignments/${assignmentId}/results?format=csv`).set(await as(U.facultyA))).status).toBe(403);
    expect((await request(app).get(`/campus/v1/orgs/${ORG_A}/assignments/${assignmentId}/results`).set(await as(U.adminB))).status).toBe(403);
  });
});

describe('auto-submit on violations', () => {
  it('submits the attempt when the limit is reached', async () => {
    const created = await request(app).post(`/campus/v1/orgs/${ORG_A}/assignments`).set(await as(U.adminA)).send({
      batchId: BATCH_A, testId, title: 'Strict quiz', publish: true,
      opensAt: new Date(Date.now() - 60_000), closesAt: new Date(Date.now() + 3_600_000),
      proctoring: { maxViolations: 1, warnFirst: false },
    });
    const start = await request(app).post(`/campus/v1/my/assignments/${created.body.id}/start`).set(await asDevice(U.s1));
    expect(start.status).toBe(201);
    const event = await request(app).post(`/campus/v1/my/attempts/${start.body.attemptId}/events`).set(await asDevice(U.s1)).send({ type: 'fullscreen_exit' });
    expect(event.body).toMatchObject({ severity: 'violation', violationCount: 1, autoSubmitted: true });
    const view = await request(app).get(`/campus/v1/my/attempts/${start.body.attemptId}`).set(await asDevice(U.s1));
    expect(view.body).toMatchObject({ status: 'completed', submitReason: 'violations' });
    // Results release after close by default, so no score is shown yet.
    expect(view.body.result).toEqual({ released: false });
  });
});

describe('platform: onboarding a college', () => {
  it('lets Forge staff create a college with an owner', async () => {
    const res = await request(app).post('/campus/v1/platform/colleges').set(await as(U.forgeAdmin))
      .send({ name: 'College C', slug: 'college-c', ownerEmail: 's2@a.edu', seatLimit: 500 });
    expect(res.status).toBe(201);
    const me = await request(app).get('/campus/v1/me').set(await as(U.s2));
    expect(me.body.memberships).toEqual([expect.objectContaining({ orgName: 'College C', role: 'owner' })]);
    const list = await request(app).get('/campus/v1/platform/colleges').set(await as(U.forgeAdmin));
    expect(list.body.map((c: { slug: string }) => c.slug)).toEqual(expect.arrayContaining(['college-a', 'college-b', 'college-c']));
  });

  it('explains when the owner has no account yet', async () => {
    const res = await request(app).post('/campus/v1/platform/colleges').set(await as(U.forgeAdmin))
      .send({ name: 'College D', slug: 'college-d', ownerEmail: 'nobody@nowhere.edu' });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/doesn't have a Forge account/);
  });

  it('refuses addresses that are reserved or not valid subdomains', async () => {
    for (const slug of ['admin', 'www', 'api', 'ends-with-', 'has.dot', 'UPPER_case']) {
      const res = await request(app).post('/campus/v1/platform/colleges').set(await as(U.forgeAdmin))
        .send({ name: 'College X', slug, ownerEmail: 's2@a.edu' });
      expect(res.status).toBe(400);
    }
  });

  it('shows each college with its usage', async () => {
    const one = await request(app).get(`/campus/v1/platform/colleges/${ORG_A}`).set(await as(U.forgeAdmin));
    expect(one.status).toBe(200);
    expect(one.body).toMatchObject({ id: ORG_A, status: 'active', staffMembers: expect.any(Array), batches: expect.any(Array) });
    expect(one.body.staffMembers.map((s: { userId: string }) => s.userId)).toContain(U.adminA);
    expect(typeof one.body.students).toBe('number');
  });

  it('sets seats, but never below the students a college already has', async () => {
    const n = (await request(app).get(`/campus/v1/platform/colleges/${ORG_A}`).set(await as(U.forgeAdmin))).body.students as number;
    const ok = await request(app).patch(`/campus/v1/platform/colleges/${ORG_A}`).set(await as(U.forgeAdmin)).send({ seatLimit: Math.max(n, 1) + 10 });
    expect(ok.status).toBe(200);
    expect(ok.body.seatLimit).toBe(Math.max(n, 1) + 10);
    if (n > 1) {
      const low = await request(app).patch(`/campus/v1/platform/colleges/${ORG_A}`).set(await as(U.forgeAdmin)).send({ seatLimit: n - 1 });
      expect(low.status).toBe(400);
      expect(low.body.error).toMatch(/already has/);
    }
    expect((await request(app).patch(`/campus/v1/platform/colleges/${ORG_A}`).set(await as(U.forgeAdmin)).send({ seatLimit: null })).body.seatLimit).toBeNull();
  });

  it('suspends a college: its staff lose access until Forge reactivates it', async () => {
    expect((await request(app).get(`/campus/v1/orgs/${ORG_A}/batches`).set(await as(U.adminA))).status).toBe(200);
    expect((await request(app).patch(`/campus/v1/platform/colleges/${ORG_A}`).set(await as(U.forgeAdmin)).send({ status: 'suspended' })).body.status).toBe('suspended');
    const me = await request(app).get('/campus/v1/me').set(await as(U.adminA));
    expect(me.body.memberships.find((m: { orgId: string }) => m.orgId === ORG_A)).toBeUndefined();
    expect(me.body.unavailableColleges).toEqual(expect.arrayContaining([expect.objectContaining({ orgName: 'College A', status: 'suspended' })]));
    expect((await request(app).get(`/campus/v1/orgs/${ORG_A}/batches`).set(await as(U.adminA))).status).not.toBe(200);
    expect((await request(app).patch(`/campus/v1/platform/colleges/${ORG_A}`).set(await as(U.forgeAdmin)).send({ status: 'active' })).body.status).toBe('active');
    expect((await request(app).get(`/campus/v1/orgs/${ORG_A}/batches`).set(await as(U.adminA))).status).toBe(200);
  });

  it('keeps the plan out of the college\'s hands', async () => {
    expect((await request(app).patch(`/campus/v1/platform/colleges/${ORG_A}`).set(await as(U.adminA)).send({ seatLimit: 99999 })).status).toBe(403);
    expect((await request(app).get(`/campus/v1/platform/colleges/${ORG_A}`).set(await as(U.adminA))).status).toBe(403);
  });

  it('is closed to college admins', async () => {
    expect((await request(app).get('/campus/v1/platform/colleges').set(await as(U.adminA))).status).toBe(403);
    expect((await request(app).post('/campus/v1/platform/colleges').set(await as(U.adminA))
      .send({ name: 'Rogue', slug: 'rogue', ownerEmail: 'admina@a.edu' })).status).toBe(403);
  });

  it('provisions owner login credentials on create, rejects duplicate slug early, rolls back auth on DB failure, and resets staff passwords with audit', async () => {
    const createdCalls: Array<{ email: string; fullName: string }> = [];
    const deletedCalls: string[] = [];
    const primaryOwnerId = 'f3000000-0000-0000-0000-000000000091';
    const rollbackOwnerId = 'f3000000-0000-0000-0000-000000000092';
    const raceRowId = 'f3000000-0000-0000-0000-000000000093';
    const passwordUpdates: Array<{ userId: string; password: string }> = [];
    const recoveryCalls: string[] = [];

    setPlatformAuthAdminForTest({
      async createUser({ email, fullName }) {
        createdCalls.push({ email, fullName });
        const id = email === 'rollback-race@creds.edu' ? rollbackOwnerId : primaryOwnerId;
        await pool.query(`insert into auth.users (id, email, email_confirmed_at) values ($1, $2, now())`, [id, email]);
        if (email === 'rollback-race@creds.edu') {
          // Simulate a concurrent write on public.users after Auth creation so the DB tx fails and triggers Auth rollback.
          await pool.query(`insert into auth.users (id, email, email_confirmed_at) values ($1, $2, now())`, [raceRowId, `race-${email}`]);
          await pool.query(`insert into public.users (id, email, full_name) values ($1, $2, $3)`, [raceRowId, email, fullName ?? 'Race']);
        }
        return { id };
      },
      async deleteUser(userId) {
        deletedCalls.push(userId);
        await pool.query(`delete from auth.users where id = $1`, [userId]);
      },
      async updatePassword(userId, password) {
        passwordUpdates.push({ userId, password });
      },
      async sendRecovery(email) {
        recoveryCalls.push(email);
      },
    });

    try {
      // Attaching password to an already-existing user must return 409 rather than overwriting.
      const clash = await request(app).post('/campus/v1/platform/colleges').set(await as(U.forgeAdmin))
        .send({ name: 'College E', slug: 'college-e', ownerEmail: 's2@a.edu', ownerPassword: 'InitialPass#99' });
      expect(clash.status).toBe(409);

      // Creating a college with a brand-new owner email + password provisions both auth/public user and college.
      const created = await request(app).post('/campus/v1/platform/colleges').set(await as(U.forgeAdmin))
        .send({
          name: 'College With Creds',
          slug: 'creds-uni',
          ownerEmail: 'dean@creds.edu',
          ownerName: 'Dr Dean',
          ownerPassword: 'TempPass#2026',
          seatLimit: 250,
        });
      expect(created.status).toBe(201);
      expect(created.body).toMatchObject({ slug: 'creds-uni', name: 'College With Creds', ownerAccountCreated: true });
      expect(createdCalls).toEqual([{ email: 'dean@creds.edu', fullName: 'Dr Dean' }]);

      // Duplicate slug fails early (409) without creating an orphan Auth account.
      const dupSlug = await request(app).post('/campus/v1/platform/colleges').set(await as(U.forgeAdmin))
        .send({ name: 'Dup', slug: 'creds-uni', ownerEmail: 'orphan@creds.edu', ownerPassword: 'TempPass#2026' });
      expect(dupSlug.status).toBe(409);
      expect(createdCalls).toHaveLength(1);

      // When DB transaction fails after Auth creation, compensating Auth cleanup deletes the created Auth user.
      const dbFail = await request(app).post('/campus/v1/platform/colleges').set(await as(U.forgeAdmin))
        .send({ name: 'Rollback College', slug: 'rollback-uni', ownerEmail: 'rollback-race@creds.edu', ownerPassword: 'TempPass#2026' });
      expect(dbFail.status).toBeGreaterThanOrEqual(400);
      expect(deletedCalls).toContain(rollbackOwnerId);
      expect((await pool.query(`select 1 from auth.users where id = $1`, [rollbackOwnerId])).rows).toHaveLength(0);

      // Platform admin can reset the owner's password and send recovery emails (logged without storing secrets).
      const resetPw = await request(app)
        .post(`/campus/v1/platform/colleges/${created.body.id}/credentials/reset`)
        .set(await as(U.forgeAdmin))
        .send({ mode: 'set_password', password: 'NewResetPass#2026' });
      expect(resetPw.status).toBe(200);
      expect(resetPw.body).toMatchObject({ ok: true, mode: 'set_password', email: 'dean@creds.edu' });
      expect(passwordUpdates).toEqual([{ userId: primaryOwnerId, password: 'NewResetPass#2026' }]);

      const rec = await request(app)
        .post(`/campus/v1/platform/colleges/${created.body.id}/credentials/reset`)
        .set(await as(U.forgeAdmin))
        .send({ mode: 'send_recovery' });
      expect(rec.status).toBe(200);
      expect(recoveryCalls).toEqual(['dean@creds.edu']);

      // Audit log captured the reset action and NEVER stored any plaintext password.
      const auditRows = await pool.query<{ action: string; entity: string; summary: string }>(
        `select action, entity, summary from campus.audit_log where org_id = $1 and entity = 'user_credentials' order by id desc`,
        [created.body.id]
      );
      expect(auditRows.rows).toHaveLength(2);
      expect(JSON.stringify(auditRows.rows)).not.toContain('NewResetPass#2026');

      // Non-platform admins (college admin) cannot reset credentials; platform admin target is also rejected.
      expect((await request(app)
        .post(`/campus/v1/platform/colleges/${created.body.id}/credentials/reset`)
        .set(await as(U.adminA))
        .send({ mode: 'set_password', password: 'HackPass#2026' })).status).toBe(403);
    } finally {
      await pool.query(`delete from auth.users where id = $1`, [raceRowId]).catch(() => {});
      setPlatformAuthAdminForTest(null);
    }
  });
});

describe('coding questions', () => {
  let codingTestId: string;
  let codingAssignmentId: string;
  let attemptId: string;
  let questionId: string;
  const PY_STARTER = 'class Solution:\n    def double(self, x):\n        pass\n';
  // Passes the sample and one hidden test, fails the negative one.
  const PY_PARTIAL = 'class Solution:\n    def double(self, x):\n        return x * 2 if x > 0 else 0\n';

  it('lets faculty author a coding question with sample and hidden tests', async () => {
    const created = await request(app).post(`/campus/v1/orgs/${ORG_A}/tests`).set(await as(U.facultyA))
      .send({ title: 'Coding round', durationMinutes: 30 });
    codingTestId = created.body.id;
    const url = `/campus/v1/orgs/${ORG_A}/tests/${codingTestId}/questions`;

    const noSample = await request(app).post(url).set(await as(U.facultyA)).send({
      type: 'coding', body: 'Double it', starterCode: { python: PY_STARTER }, tests: [{ input: 'x = 1', expected: '2' }],
    });
    expect(noSample.status).toBe(400);
    const noStarter = await request(app).post(url).set(await as(U.facultyA)).send({
      type: 'coding', body: 'Double it', starterCode: { python: '  ' }, tests: [{ input: 'x = 1', expected: '2', isSample: true }],
    });
    expect(noStarter.status).toBe(400);

    const ok = await request(app).post(url).set(await as(U.facultyA)).send({
      type: 'coding', body: 'Return x doubled.', marks: 6,
      starterCode: { python: PY_STARTER, javascript: 'function double(x) {\n}\n' },
      tests: [
        { input: 'x = 1', expected: '2', isSample: true },
        { input: 'x = 5', expected: '10' },
        { input: 'x = -3', expected: '-6' },
      ],
    });
    expect(ok.status).toBe(201);
    questionId = ok.body.id;

    const detail = await request(app).get(`/campus/v1/orgs/${ORG_A}/tests/${codingTestId}`).set(await as(U.facultyA));
    expect(detail.body.questions[0]).toMatchObject({ type: 'coding', compare: 'exact', marks: 6 });
    expect(detail.body.questions[0].tests).toHaveLength(3);
    expect(Object.keys(detail.body.questions[0].starterCode).sort()).toEqual(['javascript', 'python']);

    await request(app).patch(`/campus/v1/orgs/${ORG_A}/tests/${codingTestId}`).set(await as(U.facultyA)).send({ published: true });
    const assigned = await request(app).post(`/campus/v1/orgs/${ORG_A}/assignments`).set(await as(U.adminA)).send({
      batchId: BATCH_A, testId: codingTestId, title: 'Coding round', publish: true,
      opensAt: new Date(Date.now() - 60_000), closesAt: new Date(Date.now() + 3_600_000), resultRelease: 'immediately',
    });
    expect(assigned.status).toBe(201);
    codingAssignmentId = assigned.body.id;
  });

  it('gives the student starter code and samples, never hidden tests', async () => {
    const res = await request(app).post(`/campus/v1/my/assignments/${codingAssignmentId}/start`).set(await asDevice(U.s1));
    expect(res.status).toBe(201);
    attemptId = res.body.attemptId;
    expect(res.body.questions[0]).toMatchObject({
      type: 'coding', languages: ['javascript', 'python'], samples: [{ input: 'x = 1', expected: '2' }],
    });
    expect(res.body.questions[0].starterCode.python).toBe(PY_STARTER);
    // (Match the quoted value: a bare "-6" also occurs inside random UUIDs.)
    expect(JSON.stringify(res.body)).not.toMatch(/x = 5|x = -3|"-6"/);
  });

  it('runs code on the samples only, with a short cooldown', async () => {
    const run = await request(app).post(`/campus/v1/my/attempts/${attemptId}/questions/${questionId}/run`).set(await asDevice(U.s1))
      .send({ code: PY_PARTIAL, language: 'python' });
    expect(run.status).toBe(200);
    expect(run.body).toMatchObject({ verdict: 'Accepted', passed: 1, total: 1 });
    const again = await request(app).post(`/campus/v1/my/attempts/${attemptId}/questions/${questionId}/run`).set(await asDevice(U.s1))
      .send({ code: PY_PARTIAL, language: 'python' });
    expect(again.status).toBe(429);
    const stranger = await request(app).post(`/campus/v1/my/attempts/${attemptId}/questions/${questionId}/run`).set(await asDevice(U.s2))
      .send({ code: PY_PARTIAL, language: 'python' });
    expect(stranger.status).toBe(404);
  });

  it('saves code only in an allowed language', async () => {
    const url = `/campus/v1/my/attempts/${attemptId}/answers/${questionId}`;
    expect((await request(app).put(url).set(await asDevice(U.s1)).send({ code: 'class Solution {}', language: 'java' })).status).toBe(400);
    expect((await request(app).put(url).set(await asDevice(U.s1)).send({ selectedOptions: ['a'] })).status).toBe(400);
    const saved = await request(app).put(url).set(await asDevice(U.s1)).send({ code: PY_PARTIAL, language: 'python' });
    expect(saved.body).toEqual({ questionId, status: 'answered' });
    // Marking for review keeps the saved code.
    const marked = await request(app).put(url).set(await asDevice(U.s1)).send({ markedForReview: true });
    expect(marked.body.status).toBe('answered_marked');
  });

  it('judges every test on submit and gives partial marks', async () => {
    const res = await request(app).post(`/campus/v1/my/attempts/${attemptId}/submit`).set(await asDevice(U.s1));
    expect(res.body.status).toBe('completed');
    expect(res.body.result).toMatchObject({ released: true, score: 4, totalMarks: 6, correctCount: 0 });
    expect(res.body.result.perQuestion[0]).toMatchObject({ testsPassed: 2, testsTotal: 3, isCorrect: false, marksAwarded: 4 });
  });

  it('lets faculty regrade pending answers, and no one else', async () => {
    // Simulate a submit while the judge was down.
    await pool.query(
      `update public.test_attempts set score = 0,
         answers = (select jsonb_agg(a || '{"grading":"pending","tests_passed":null,"tests_total":null}') from jsonb_array_elements(answers) a)
       where id = $1`, [attemptId]);
    const pending = await request(app).get(`/campus/v1/orgs/${ORG_A}/assignments/${codingAssignmentId}/results`).set(await as(U.facultyA));
    expect(pending.body.summary.gradingPending).toBe(1);
    expect(pending.body.rows[0]).toMatchObject({ score: 0, gradingPending: true });

    expect((await request(app).post(`/campus/v1/orgs/${ORG_A}/assignments/${codingAssignmentId}/regrade`).set(await as(U.facultyB)).send({})).status).toBe(403);
    expect((await request(app).post(`/campus/v1/orgs/${ORG_A}/assignments/${codingAssignmentId}/regrade`).set(await as(U.s1)).send({})).status).toBe(403);

    const regrade = await request(app).post(`/campus/v1/orgs/${ORG_A}/assignments/${codingAssignmentId}/regrade`).set(await as(U.facultyA)).send({});
    expect(regrade.body).toEqual({ attempts: 1, judged: 1, pending: 0 });
    const after = await request(app).get(`/campus/v1/orgs/${ORG_A}/assignments/${codingAssignmentId}/results`).set(await as(U.facultyA));
    expect(after.body.rows[0]).toMatchObject({ score: 4, gradingPending: false });
  });

  it('judges C++ answers the same way', async () => {
    const created = await request(app).post(`/campus/v1/orgs/${ORG_A}/tests`).set(await as(U.facultyA))
      .send({ title: 'C++ round', durationMinutes: 30 });
    const q = await request(app).post(`/campus/v1/orgs/${ORG_A}/tests/${created.body.id}/questions`).set(await as(U.facultyA)).send({
      type: 'coding', body: 'Sum the list.', marks: 4,
      starterCode: { cpp: 'class Solution {\npublic:\n    long long total(vector<int>& nums) {\n    }\n};\n' },
      tests: [
        { input: 'nums = [1,2,3]', expected: '6', isSample: true },
        { input: 'nums = [2000000000,2000000000]', expected: '4000000000' },
      ],
    });
    expect(q.status).toBe(201);
    await request(app).patch(`/campus/v1/orgs/${ORG_A}/tests/${created.body.id}`).set(await as(U.facultyA)).send({ published: true });
    const a = await request(app).post(`/campus/v1/orgs/${ORG_A}/assignments`).set(await as(U.adminA)).send({
      batchId: BATCH_A, testId: created.body.id, title: 'C++ round', publish: true,
      opensAt: new Date(Date.now() - 60_000), closesAt: new Date(Date.now() + 3_600_000), resultRelease: 'immediately',
    });
    const start = await request(app).post(`/campus/v1/my/assignments/${a.body.id}/start`).set(await asDevice(U.s1));
    expect(start.body.questions[0].languages).toEqual(['cpp']);
    // int overflows on the hidden test; long long would not.
    const code = 'class Solution {\npublic:\n    long long total(vector<int>& nums) {\n        int s = 0; for (int x : nums) s += x; return s;\n    }\n};\n';
    await request(app).put(`/campus/v1/my/attempts/${start.body.attemptId}/answers/${q.body.id}`).set(await asDevice(U.s1)).send({ code, language: 'cpp' });
    const res = await request(app).post(`/campus/v1/my/attempts/${start.body.attemptId}/submit`).set(await asDevice(U.s1));
    expect(res.body.result).toMatchObject({ score: 2, totalMarks: 4 });
    expect(res.body.result.perQuestion[0]).toMatchObject({ testsPassed: 1, testsTotal: 2 });
  });

  it('keeps hidden tests away from students in the database', async () => {
    const client = await pool.connect();
    try {
      await client.query('begin');
      await client.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: U.s1, role: 'authenticated' })]);
      await client.query('set local role authenticated');
      const { rows } = await client.query(`select count(*)::int as n from public.question_test_cases`);
      expect(rows[0].n).toBe(0);
    } finally {
      await client.query('rollback');
      client.release();
    }
  });
});

describe('timed sections', () => {
  let tid: string;
  let aid: string;
  let attemptId: string;
  const sec: Record<string, string> = {};
  const qid: Record<string, string> = {};
  const url = () => `/campus/v1/orgs/${ORG_A}/tests/${tid}`;

  it('lets faculty build sections, place questions and lock the timing', async () => {
    tid = (await request(app).post(`/campus/v1/orgs/${ORG_A}/tests`).set(await as(U.facultyA)).send({ title: 'Sectional mock', durationMinutes: 90 })).body.id;
    for (const [name, minutes] of [['Aptitude', 1], ['Technical', 1]] as const) {
      const r = await request(app).post(`${url()}/sections`).set(await as(U.facultyA)).send({ name, durationMinutes: minutes });
      expect(r.status).toBe(201);
      sec[name] = r.body.id;
    }
    expect((await request(app).post(`${url()}/sections`).set(await as(U.facultyB)).send({ name: 'Engineering' })).status).toBe(403);

    for (const [key, section] of [['apt', 'Aptitude'], ['tech', 'Technical']] as const) {
      const r = await request(app).post(`${url()}/questions`).set(await as(U.facultyA))
        .send({ type: 'nat', body: `${key} question`, natAnswer: 1, marks: 1, sectionId: sec[section] });
      qid[key] = r.body.id;
    }
    qid.loose = (await request(app).post(`${url()}/questions`).set(await as(U.facultyA)).send({ type: 'nat', body: 'loose', natAnswer: 1 })).body.id;

    await request(app).patch(url()).set(await as(U.facultyA)).send({ sectionTimeLocked: true });
    const early = await request(app).patch(url()).set(await as(U.facultyA)).send({ published: true });
    expect(early.status).toBe(400);
    expect(early.body.error).toMatch(/every question in a section/);

    expect((await request(app).patch(`${url()}/questions/${qid.loose}`).set(await as(U.facultyA)).send({ sectionId: sec.Technical })).status).toBe(200);
    expect((await request(app).patch(url()).set(await as(U.facultyA)).send({ published: true })).status).toBe(200);
    const detail = await request(app).get(url()).set(await as(U.facultyA));
    expect(detail.body).toMatchObject({ sectionTimeLocked: true });
    expect(detail.body.sections.map((s: { name: string; questionCount: number }) => [s.name, s.questionCount])).toEqual([['Aptitude', 1], ['Technical', 2]]);

    aid = (await request(app).post(`/campus/v1/orgs/${ORG_A}/assignments`).set(await as(U.adminA)).send({
      batchId: BATCH_A, testId: tid, title: 'Sectional mock', publish: true,
      opensAt: new Date(Date.now() - 60_000), closesAt: new Date(Date.now() + 3_600_000), resultRelease: 'immediately',
    })).body.id;
  });

  it('tells the student about the sections before they start', async () => {
    const mine = (await request(app).get('/campus/v1/my/assignments').set(await as(U.s1))).body.find((a: { id: string }) => a.id === aid);
    expect(mine).toMatchObject({ durationMinutes: 2, timedSections: [{ name: 'Aptitude', minutes: 1 }, { name: 'Technical', minutes: 1 }] });
  });

  it('shows only the current section and refuses answers elsewhere', async () => {
    const start = await request(app).post(`/campus/v1/my/assignments/${aid}/start`).set(await asDevice(U.s1));
    attemptId = start.body.attemptId;
    expect(start.body.sections.map((s: { name: string }) => s.name)).toEqual(['Aptitude', 'Technical']);
    expect(start.body.currentSection.index).toBe(0);
    expect(start.body.questions.map((q: { id: string }) => q.id)).toEqual([qid.apt]);
    expect(new Date(start.body.expiresAt).getTime() - Date.now()).toBeLessThanOrEqual(120_000 + 5_000);

    expect((await request(app).put(`/campus/v1/my/attempts/${attemptId}/answers/${qid.tech}`).set(await asDevice(U.s1)).send({ natValue: 1 })).status).toBe(423);
    expect((await request(app).put(`/campus/v1/my/attempts/${attemptId}/answers/${qid.apt}`).set(await asDevice(U.s1)).send({ natValue: 1 })).status).toBe(200);
  });

  it('moves on by itself when the section time is up, and never goes back', async () => {
    await pool.query(`update public.test_attempts set section_started_at = now() - interval '61 seconds' where id = $1`, [attemptId]);
    const view = await request(app).get(`/campus/v1/my/attempts/${attemptId}`).set(await asDevice(U.s1));
    expect(view.body.status).toBe('in_progress');
    expect(view.body.currentSection.index).toBe(1);
    expect(view.body.questions.map((q: { id: string }) => q.id).sort()).toEqual([qid.tech, qid.loose].sort());
    expect((await request(app).put(`/campus/v1/my/attempts/${attemptId}/answers/${qid.apt}`).set(await asDevice(U.s1)).send({ natValue: 5 })).status).toBe(423);
    expect((await request(app).put(`/campus/v1/my/attempts/${attemptId}/answers/${qid.tech}`).set(await asDevice(U.s1)).send({ natValue: 1 })).status).toBe(200);
  });

  it('finishing the last section submits the test, scored on every section', async () => {
    const done = await request(app).post(`/campus/v1/my/attempts/${attemptId}/sections/finish`).set(await asDevice(U.s1));
    expect(done.body).toMatchObject({ status: 'completed', submitReason: 'manual' });
    expect(done.body.result).toMatchObject({ score: 2, totalMarks: 3 });
  });
});

describe('live invigilation', () => {
  let aid: string;
  let attemptId: string;
  const live = async (who = U.invigA) => request(app).get(`/campus/v1/orgs/${ORG_A}/assignments/${aid}/live`).set(await as(who));
  const act = async (path: string, body: object, who = U.invigA) =>
    request(app).post(`/campus/v1/orgs/${ORG_A}/assignments/${aid}/attempts/${attemptId}/${path}`).set(await as(who)).send(body);

  it('shows who is taking the test right now', async () => {
    const t = (await request(app).post(`/campus/v1/orgs/${ORG_A}/tests`).set(await as(U.facultyA)).send({ title: 'Invigilated quiz', durationMinutes: 30 })).body.id;
    await request(app).post(`/campus/v1/orgs/${ORG_A}/tests/${t}/questions`).set(await as(U.facultyA)).send({ type: 'nat', body: 'Two plus two?', natAnswer: 4 });
    await request(app).patch(`/campus/v1/orgs/${ORG_A}/tests/${t}`).set(await as(U.facultyA)).send({ published: true });
    aid = (await request(app).post(`/campus/v1/orgs/${ORG_A}/assignments`).set(await as(U.adminA)).send({
      batchId: BATCH_A, testId: t, title: 'Invigilated quiz', publish: true, resultRelease: 'immediately',
      opensAt: new Date(Date.now() - 60_000), closesAt: new Date(Date.now() + 3_600_000), proctoring: { maxViolations: 5, warnFirst: true },
    })).body.id;

    expect((await live()).body.summary).toMatchObject({ assigned: 1, notStarted: 1, active: 0 });
    attemptId = (await request(app).post(`/campus/v1/my/assignments/${aid}/start`).set(await asDevice(U.s1))).body.attemptId;
    expect((await request(app).post(`/campus/v1/my/attempts/${attemptId}/heartbeat`).set(await asDevice(U.s1))).status).toBe(200);

    const board = await live();
    expect(board.status).toBe(200);
    expect(board.body.summary).toMatchObject({ active: 1, notStarted: 0 });
    expect(board.body.rows[0]).toMatchObject({ rollNumber: '21CS001', status: 'active', answered: 0, total: 1, violations: 0, attemptId });
  });

  it('flags a student who has dropped off', async () => {
    await pool.query(`update public.test_attempts set last_seen_at = now() - interval '3 minutes' where id = $1`, [attemptId]);
    expect((await live()).body.rows[0].status).toBe('offline');
    await request(app).put(`/campus/v1/my/attempts/${attemptId}/answers/${(await request(app).get(`/campus/v1/my/attempts/${attemptId}`).set(await asDevice(U.s1))).body.questions[0].id}`)
      .set(await asDevice(U.s1)).send({ natValue: 4 });
    expect((await live()).body.rows[0]).toMatchObject({ status: 'active', answered: 1 });
  });

  it('counts violations until someone reviews them', async () => {
    for (let i = 0; i < 2; i++) await request(app).post(`/campus/v1/my/attempts/${attemptId}/events`).set(await asDevice(U.s1)).send({ type: 'tab_switch' });
    let board = (await live()).body;
    expect(board.rows[0]).toMatchObject({ violations: 1, lastEvent: { type: 'tab_switch', severity: 'violation' } });
    expect(board.summary.needsReview).toBe(1);

    expect((await act('reviews', { outcome: 'warning', note: 'Switched tabs twice; spoke to the student.' })).status).toBe(201);
    board = (await live()).body;
    expect(board.summary.needsReview).toBe(0);
    expect(board.rows[0].review).toMatchObject({ outcome: 'warning' });
  });

  it('gives a student extra time, on the record', async () => {
    const before = new Date((await request(app).get(`/campus/v1/my/attempts/${attemptId}`).set(await asDevice(U.s1))).body.expiresAt).getTime();
    expect((await act('extend', { minutes: 10, reason: 'x' })).status).toBe(400);
    const r = await act('extend', { minutes: 10, reason: 'Power cut in lab 3' });
    expect(r.status).toBe(200);
    const after = new Date((await request(app).get(`/campus/v1/my/attempts/${attemptId}`).set(await asDevice(U.s1))).body.expiresAt).getTime();
    expect(after - before).toBe(10 * 60_000);
    expect((await live()).body.rows[0].extraMinutes).toBe(10);
  });

  it('keeps the board to the college staff who may watch', async () => {
    expect((await live(U.facultyB)).status).toBe(403);
    expect((await live(U.s1)).status).toBe(403);
    expect((await act('extend', { minutes: 60, reason: 'more time please' }, U.s1)).status).toBe(403);
    expect((await act('reviews', { outcome: 'no_issue' }, U.adminB)).status).toBe(403);
    expect((await live(U.facultyA)).status).toBe(200); // reports.view may watch too
    const list = await request(app).get(`/campus/v1/orgs/${ORG_A}/assignments`).set(await as(U.invigA));
    expect(list.body.map((x: { id: string }) => x.id)).toContain(aid);
  });

  it('lets an invigilator end an attempt; the timeline shows everything in order', async () => {
    expect((await act('force-submit', { reason: 'Phone found on desk' })).status).toBe(200);
    const view = await request(app).get(`/campus/v1/my/attempts/${attemptId}`).set(await as(U.s1));
    expect(view.body).toMatchObject({ status: 'completed', submitReason: 'invigilator' });
    expect((await act('force-submit', { reason: 'again please' })).status).toBe(409);

    const timeline = await request(app).get(`/campus/v1/orgs/${ORG_A}/assignments/${aid}/attempts/${attemptId}/timeline`).set(await as(U.invigA));
    const kinds = timeline.body.items.map((i: { kind: string }) => i.kind);
    expect(kinds[0]).toBe('started');
    expect(kinds.slice(-1)[0]).toBe('submitted');
    expect(kinds).toEqual(expect.arrayContaining(['event', 'review', 'extend', 'force_submit']));
    expect(timeline.body.items.find((i: { kind: string }) => i.kind === 'review')).toMatchObject({ outcome: 'warning', by: 'inviga' });

    const csv = await request(app).get(`/campus/v1/orgs/${ORG_A}/assignments/${aid}/results?format=csv`).set(await as(U.adminA));
    expect(csv.text).toContain('"Warning"');
    expect(csv.text).toContain('"Ended by invigilator"');
  });
});

describe('question pools and accommodations', () => {
  let tid: string;
  let aid: string;
  const url = () => `/campus/v1/orgs/${ORG_A}/tests/${tid}`;

  it('deals N of M questions per pool, with publish rules that keep totals fair', async () => {
    tid = (await request(app).post(`/campus/v1/orgs/${ORG_A}/tests`).set(await as(U.facultyA)).send({ title: 'Pooled quiz', durationMinutes: 20 })).body.id;
    const pool = (await request(app).post(`${url()}/sections`).set(await as(U.facultyA)).send({ name: 'Aptitude pool', drawCount: 2 })).body.id;
    for (let i = 1; i <= 5; i++) {
      await request(app).post(`${url()}/questions`).set(await as(U.facultyA)).send({ type: 'nat', body: `Pool q${i}`, natAnswer: i, marks: 2, sectionId: pool });
    }
    const odd = (await request(app).post(`${url()}/questions`).set(await as(U.facultyA)).send({ type: 'nat', body: 'Odd marks', natAnswer: 1, marks: 5, sectionId: pool })).body.id;
    const refused = await request(app).patch(url()).set(await as(U.facultyA)).send({ published: true });
    expect(refused.status).toBe(400);
    expect(refused.body.error).toMatch(/same marks/);
    await request(app).delete(`${url()}/questions/${odd}`).set(await as(U.facultyA));
    await request(app).patch(`${url()}/sections/${pool}`).set(await as(U.facultyA)).send({ drawCount: 9 });
    expect((await request(app).patch(url()).set(await as(U.facultyA)).send({ published: true })).body.error).toMatch(/only 5/);
    await request(app).patch(`${url()}/sections/${pool}`).set(await as(U.facultyA)).send({ drawCount: 2 });
    expect((await request(app).patch(url()).set(await as(U.facultyA)).send({ published: true })).status).toBe(200);
    expect((await request(app).get(url()).set(await as(U.facultyA))).body.sections[0]).toMatchObject({ drawCount: 2, questionCount: 5 });

    aid = (await request(app).post(`/campus/v1/orgs/${ORG_A}/assignments`).set(await as(U.adminA)).send({
      batchId: BATCH_A, testId: tid, title: 'Pooled quiz', publish: true, resultRelease: 'immediately',
      opensAt: new Date(Date.now() - 60_000), closesAt: new Date(Date.now() + 3_600_000),
    })).body.id;
  });

  it('gives a named student extra time, shown before they start', async () => {
    const put = async (body: object, who = U.facultyA, student = U.s1) =>
      request(app).put(`/campus/v1/orgs/${ORG_A}/assignments/${aid}/accommodations/${student}`).set(await as(who)).send(body);
    expect((await put({ extraPercent: 25, note: 'Scribe' }, U.facultyA, U.s2)).status).toBe(400); // not in the batch
    expect((await put({ extraPercent: 25 }, U.facultyB)).status).toBe(403);
    expect((await put({ extraPercent: 25, note: 'Scribe' })).status).toBe(200);
    const list = await request(app).get(`/campus/v1/orgs/${ORG_A}/assignments/${aid}/accommodations`).set(await as(U.facultyA));
    expect(list.body).toEqual([expect.objectContaining({ userId: U.s1, extraPercent: 25, rollNumber: '21CS001' })]);
    const mine = (await request(app).get('/campus/v1/my/assignments').set(await as(U.s1))).body.find((a: { id: string }) => a.id === aid);
    expect(mine).toMatchObject({ extraPercent: 25, durationMinutes: 25 });
  });

  it('starts the attempt with the drawn questions and the longer clock', async () => {
    const start = await request(app).post(`/campus/v1/my/assignments/${aid}/start`).set(await asDevice(U.s1));
    expect(start.body.questions).toHaveLength(2);
    const minutes = (new Date(start.body.expiresAt).getTime() - new Date(start.body.startedAt).getTime()) / 60_000;
    expect(minutes).toBeCloseTo(25, 0);
    const done = await request(app).post(`/campus/v1/my/attempts/${start.body.attemptId}/submit`).set(await asDevice(U.s1));
    expect(done.body.result).toMatchObject({ totalMarks: 4, totalQuestions: 2 });
  });
});

describe('question import', () => {
  let tid: string;
  const url = () => `/campus/v1/orgs/${ORG_A}/tests/${tid}/questions/import`;
  const SHEET = [
    'Type,Question,Option A,Option B,Option C,Answer,Marks,Negative marks,Section,Topic,Difficulty',
    'mcq,Speed of a train covering 120 km in 2 h?,40,60,80,B,1,0.25,Aptitude,Speed,easy',
    'msq,Which are prime?,2,4,5,"A,C",2,,Aptitude,Numbers,medium',
    'nat,15% of 240?,,,,36,1,,Quant,Percentages,easy',
  ].join('\n');

  it('previews a sheet without writing anything', async () => {
    tid = (await request(app).post(`/campus/v1/orgs/${ORG_A}/tests`).set(await as(U.facultyA)).send({ title: 'Imported bank', durationMinutes: 30 })).body.id;
    const bad = SHEET + '\nmcq,Broken,x,y,,Z,1,,,,';
    const r = await request(app).post(`${url()}/preview`).set(await as(U.facultyA)).send({ csv: bad });
    expect(r.status).toBe(200);
    expect(r.body.summary).toMatchObject({ valid: 3, invalid: 1, byType: { mcq: 1, msq: 1, nat: 1 }, sections: ['Aptitude', 'Quant'] });
    expect(r.body.errors).toEqual([expect.objectContaining({ line: 5 })]);
    expect((await request(app).get(`/campus/v1/orgs/${ORG_A}/tests/${tid}`).set(await as(U.facultyA))).body.questions).toHaveLength(0);
    // The whole file is refused while any line is wrong.
    const refused = await request(app).post(url()).set(await as(U.facultyA)).send({ csv: bad });
    expect(refused.status).toBe(400);
    expect(refused.body.details).toHaveLength(1);
  });

  it('imports every question with its section, answers and marks', async () => {
    const r = await request(app).post(url()).set(await as(U.facultyA)).send({ csv: SHEET });
    expect(r.status).toBe(201);
    expect(r.body).toEqual({ imported: 3, sectionsCreated: 2 });
    const detail = (await request(app).get(`/campus/v1/orgs/${ORG_A}/tests/${tid}`).set(await as(U.facultyA))).body;
    expect(detail.sections.map((s: { name: string; questionCount: number }) => [s.name, s.questionCount])).toEqual([['Aptitude', 2], ['Quant', 1]]);
    expect(detail.questions.find((q: { type: string }) => q.type === 'msq')).toMatchObject({ correctOptions: ['a', 'c'], marks: 2 });
    expect(detail.questions.find((q: { type: string }) => q.type === 'mcq')).toMatchObject({ correctOptions: ['b'], negativeMarks: 0.25 });
    expect(detail.questions.find((q: { type: string }) => q.type === 'nat')).toMatchObject({ natAnswer: 36 });
  });

  it('is limited to the college that owns the test', async () => {
    expect((await request(app).post(`/campus/v1/orgs/${ORG_B}/tests/${tid}/questions/import`).set(await as(U.facultyB)).send({ csv: SHEET })).status).toBe(404);
    expect((await request(app).post(url()).set(await as(U.s1)).send({ csv: SHEET })).status).toBe(403);
  });
});

describe('courses for colleges', () => {
  const FREE = 'cccccccc-0000-0000-0000-000000000001';
  const PREMIUM = 'cccccccc-0000-0000-0000-000000000002';
  const OWN_B = 'cccccccc-0000-0000-0000-000000000003';
  const CH = ['cccccccc-0000-0000-0000-0000000000c1', 'cccccccc-0000-0000-0000-0000000000c2', 'cccccccc-0000-0000-0000-0000000000c3'];
  const PCH = 'cccccccc-0000-0000-0000-0000000000d1';
  let courseAssignmentId: string;

  beforeAll(async () => {
    await pool.query(
      `insert into public.courses (id, title, slug, is_premium, is_published) values
         ($1, 'Python basics', 'py-basics', false, true), ($2, 'System design', 'sys-design', true, true)`, [FREE, PREMIUM]);
    await pool.query(
      `insert into public.courses (id, title, slug, is_published, owner_org_id, visibility) values ($1, 'B only', 'b-only', true, $2, 'org')`,
      [OWN_B, ORG_B]);
    await pool.query(
      `insert into public.chapters (id, course_id, chapter_number, title) values
         ($1, $4, 1, 'Variables'), ($2, $4, 2, 'Loops'), ($3, $4, 3, 'Functions'), ($5, $6, 1, 'Scaling')`,
      [CH[0], CH[1], CH[2], FREE, PCH, PREMIUM]);
  });

  it('shows a college Forge public courses with the premium ones locked', async () => {
    const res = await request(app).get(`/campus/v1/orgs/${ORG_A}/courses`).set(await as(U.facultyA));
    expect(res.status).toBe(200);
    const ids = res.body.map((c: { id: string }) => c.id);
    expect(ids).toEqual(expect.arrayContaining([FREE, PREMIUM]));
    expect(ids).not.toContain(OWN_B);
    expect(res.body.find((c: { id: string }) => c.id === PREMIUM)).toMatchObject({ isPremium: true, licensed: false });
    expect(res.body.find((c: { id: string }) => c.id === FREE)).toMatchObject({ chapters: 3, licensed: true });
    expect((await request(app).get(`/campus/v1/orgs/${ORG_A}/courses/${OWN_B}`).set(await as(U.facultyA))).status).toBe(404);
    expect((await request(app).get(`/campus/v1/orgs/${ORG_A}/courses`).set(await as(U.s1))).status).toBe(403);
  });

  it('assigns two chapters of a course to a batch', async () => {
    const wrong = await request(app).post(`/campus/v1/orgs/${ORG_A}/course-assignments`).set(await as(U.facultyA))
      .send({ batchId: BATCH_A, courseId: FREE, chapterIds: [PCH] });
    expect(wrong.status).toBe(400);
    const otherBatch = await request(app).post(`/campus/v1/orgs/${ORG_A}/course-assignments`).set(await as(U.facultyA))
      .send({ batchId: BATCH_B, courseId: FREE });
    expect(otherBatch.status).toBe(400);
    const res = await request(app).post(`/campus/v1/orgs/${ORG_A}/course-assignments`).set(await as(U.facultyA))
      .send({ batchId: BATCH_A, courseId: FREE, chapterIds: [CH[0], CH[1]], dueAt: new Date(Date.now() + 86_400_000).toISOString(), publish: true });
    expect(res.status).toBe(201);
    expect(res.body.title).toBe('Python basics');
    courseAssignmentId = res.body.id;
  });

  it('needs a Forge licence for a premium course', async () => {
    const send = async () => request(app).post(`/campus/v1/orgs/${ORG_A}/course-assignments`).set(await as(U.facultyA))
      .send({ batchId: BATCH_A, courseId: PREMIUM });
    expect((await send()).status).toBe(400);
    expect((await request(app).post(`/campus/v1/platform/colleges/${ORG_A}/licences`).set(await as(U.adminA))
      .send({ courseId: PREMIUM })).status).toBe(403);
    const lic = await request(app).post(`/campus/v1/platform/colleges/${ORG_A}/licences`).set(await as(U.forgeAdmin))
      .send({ courseId: PREMIUM, note: 'Pilot' });
    expect(lic.status).toBe(201);
    const list = await request(app).get(`/campus/v1/platform/colleges/${ORG_A}/licences`).set(await as(U.forgeAdmin));
    expect(list.body).toEqual([expect.objectContaining({ courseId: PREMIUM, courseTitle: 'System design', active: true })]);
    const draft = await send();
    expect(draft.status).toBe(201);
    expect(draft.body.status).toBe('draft');
    expect((await request(app).delete(`/campus/v1/platform/colleges/${ORG_A}/licences/${lic.body.id}`).set(await as(U.forgeAdmin))).status).toBe(204);
    expect((await send()).status).toBe(400);
  });

  it('shows the student their assigned course and own progress only', async () => {
    await pool.query(
      `insert into public.user_chapter_progress (user_id, chapter_id, status, completed_at) values ($1, $2, 'COMPLETED', now())`,
      [U.s1, CH[0]]);
    const res = await request(app).get('/campus/v1/my/course-assignments').set(await as(U.s1));
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1); // drafts stay hidden
    expect(res.body[0]).toMatchObject({
      courseId: FREE, orgName: 'College A', status: 'in_progress', completedChapters: 1, totalChapters: 2, percent: 50,
    });
    expect(res.body[0].chapters.map((c: { done: boolean }) => c.done)).toEqual([true, false]);
    expect((await request(app).get('/campus/v1/my/course-assignments').set(await as(U.s2))).body).toEqual([]);
  });

  it('gives faculty each student’s chapter progress, and a CSV for exporters', async () => {
    const res = await request(app).get(`/campus/v1/orgs/${ORG_A}/course-assignments/${courseAssignmentId}/progress`).set(await as(U.facultyA));
    expect(res.status).toBe(200);
    expect(res.body.chapters.map((c: { title: string }) => c.title)).toEqual(['Variables', 'Loops']);
    expect(res.body.rows).toEqual([expect.objectContaining({ userId: U.s1, completedChapters: 1, chapters: [true, false] })]);
    expect(res.body.summary).toMatchObject({ assigned: 1, inProgress: 1, completed: 0 });

    await pool.query(`insert into public.user_chapter_progress (user_id, chapter_id, status, completed_at) values ($1, $2, 'COMPLETED', now())`, [U.s1, CH[1]]);
    const list = await request(app).get(`/campus/v1/orgs/${ORG_A}/course-assignments`).set(await as(U.facultyA));
    expect(list.body.find((a: { id: string }) => a.id === courseAssignmentId)).toMatchObject({ assigned: 1, completed: 1, chapters: 2 });

    expect((await request(app).get(`/campus/v1/orgs/${ORG_A}/course-assignments/${courseAssignmentId}/progress?format=csv`)
      .set(await as(U.facultyA))).status).toBe(403); // faculty may view, not export
    const csv = await request(app).get(`/campus/v1/orgs/${ORG_A}/course-assignments/${courseAssignmentId}/progress?format=csv`).set(await as(U.adminA));
    expect(csv.status).toBe(200);
    expect(csv.text).toContain('"Completed"');
    expect(csv.text).toContain('"Ch 2: Loops"');
  });

  it('keeps course assignments inside their college', async () => {
    expect((await request(app).get(`/campus/v1/orgs/${ORG_A}/course-assignments/${courseAssignmentId}/progress`).set(await as(U.adminB))).status).toBe(403);
    expect((await request(app).get(`/campus/v1/orgs/${ORG_B}/course-assignments/${courseAssignmentId}/progress`).set(await as(U.adminB))).status).toBe(404);
    expect((await request(app).patch(`/campus/v1/orgs/${ORG_B}/course-assignments/${courseAssignmentId}`).set(await as(U.adminB))
      .send({ status: 'archived' })).status).toBe(404);
    const archived = await request(app).patch(`/campus/v1/orgs/${ORG_A}/course-assignments/${courseAssignmentId}`).set(await as(U.facultyA))
      .send({ status: 'archived' });
    expect(archived.status).toBe(200);
    expect((await request(app).get('/campus/v1/my/course-assignments').set(await as(U.s1))).body).toEqual([]);
  });
});

describe('college structure (C1)', () => {
  let schoolId: string;
  let sectionA: string;
  let sectionB: string;
  const my = async (who: string) => (await request(app).get('/campus/v1/my/assignments').set(await as(who))).body.map((a: { title: string }) => a.title);

  it('builds a unit tree and refuses loops', async () => {
    const school = await request(app).post(`/campus/v1/orgs/${ORG_A}/departments`).set(await as(U.adminA))
      .send({ name: 'School of Engineering', code: 'SOE', kind: 'school' });
    expect(school.status).toBe(201);
    schoolId = school.body.id;
    const depts = (await request(app).get(`/campus/v1/orgs/${ORG_A}/departments`).set(await as(U.adminA))).body;
    const cse = depts.find((d: { code: string }) => d.code === 'CSE');
    expect((await request(app).patch(`/campus/v1/orgs/${ORG_A}/departments/${cse.id}`).set(await as(U.adminA))
      .send({ parentId: schoolId })).body).toMatchObject({ parentId: schoolId, kind: 'department' });
    const loop = await request(app).patch(`/campus/v1/orgs/${ORG_A}/departments/${schoolId}`).set(await as(U.adminA)).send({ parentId: cse.id });
    expect(loop.status).toBe(400);
    expect(loop.body.error).toMatch(/inside itself/);
    expect((await request(app).patch(`/campus/v1/orgs/${ORG_A}/departments/${schoolId}`).set(await as(U.facultyA))
      .send({ name: 'Engineering' })).status).toBe(403);
  });

  it('splits a batch into sections and places students', async () => {
    sectionA = (await request(app).post(`/campus/v1/orgs/${ORG_A}/batches/${BATCH_A}/sections`).set(await as(U.adminA)).send({ name: 'A' })).body.id;
    sectionB = (await request(app).post(`/campus/v1/orgs/${ORG_A}/batches/${BATCH_A}/sections`).set(await as(U.adminA)).send({ name: 'B' })).body.id;
    expect((await request(app).post(`/campus/v1/orgs/${ORG_A}/batches/${BATCH_A}/sections`).set(await as(U.adminA)).send({ name: 'A' })).status).toBe(409);
    const put = await request(app).patch(`/campus/v1/orgs/${ORG_A}/batches/${BATCH_A}/members`).set(await as(U.adminA))
      .send({ userIds: [U.s1], sectionId: sectionA });
    expect(put.body.updated).toBe(1);
    const batches = (await request(app).get(`/campus/v1/orgs/${ORG_A}/batches`).set(await as(U.facultyA))).body;
    expect(batches.find((b: { id: string }) => b.id === BATCH_A).sections).toEqual([
      { id: sectionA, name: 'A', students: 1 }, { id: sectionB, name: 'B', students: 0 },
    ]);
  });

  it('keeps academic records to record keepers', async () => {
    expect((await request(app).patch(`/campus/v1/orgs/${ORG_A}/members/${U.s1}`).set(await as(U.adminA))
      .send({ record: { cgpa: 6.4, backlogs: 0 } })).status).toBe(200);
    const asAdmin = (await request(app).get(`/campus/v1/orgs/${ORG_A}/members?role=student`).set(await as(U.adminA))).body;
    expect(asAdmin.find((m: { userId: string }) => m.userId === U.s1).record).toEqual({ cgpa: 6.4, backlogs: 0, tenthPercent: null, twelfthPercent: null });
    const asFaculty = (await request(app).get(`/campus/v1/orgs/${ORG_A}/members?role=student`).set(await as(U.facultyA))).body;
    expect(asFaculty.find((m: { userId: string }) => m.userId === U.s1).record).toBeUndefined();
  });

  it('gives tests to a section, or to eligible students only', async () => {
    const make = async (title: string, extra: Record<string, unknown>) => (await request(app).post(`/campus/v1/orgs/${ORG_A}/assignments`).set(await as(U.adminA))
      .send({ batchId: BATCH_A, testId, title, opensAt: new Date(Date.now() - 60_000), closesAt: new Date(Date.now() + 86_400_000), publish: true, ...extra })).body.id;
    await make('Section B quiz', { sectionId: sectionB });
    const drive = await make('Placement drive', { eligibility: { minCgpa: 7, maxBacklogs: 0 } });
    expect(await my(U.s1)).not.toEqual(expect.arrayContaining(['Section B quiz']));
    expect(await my(U.s1)).not.toEqual(expect.arrayContaining(['Placement drive']));
    expect((await request(app).post(`/campus/v1/my/assignments/${drive}/start`).set(await as(U.s1))).status).toBe(404);

    const list = (await request(app).get(`/campus/v1/orgs/${ORG_A}/assignments`).set(await as(U.facultyA))).body;
    expect(list.find((a: { id: string }) => a.id === drive)).toMatchObject({ assigned: 0, eligibility: { minCgpa: 7, maxBacklogs: 0 } });

    await request(app).patch(`/campus/v1/orgs/${ORG_A}/members/${U.s1}`).set(await as(U.adminA)).send({ record: { cgpa: 8.1 } });
    expect(await my(U.s1)).toEqual(expect.arrayContaining(['Placement drive']));
    const results = await request(app).get(`/campus/v1/orgs/${ORG_A}/assignments/${drive}/results`).set(await as(U.facultyA));
    expect(results.body.summary.assigned).toBe(1);

    const bad = await request(app).post(`/campus/v1/orgs/${ORG_A}/assignments`).set(await as(U.facultyA))
      .send({ batchId: BATCH_A, testId, title: 'Bad rule', opensAt: new Date(), closesAt: new Date(Date.now() + 3_600_000), eligibility: { minIq: 100 } });
    expect(bad.status).toBe(400);

    const del = await request(app).delete(`/campus/v1/orgs/${ORG_A}/batches/${BATCH_A}/sections/${sectionB}`).set(await as(U.adminA));
    expect(del.status).toBe(400);
    expect(del.body.error).toMatch(/Archive them first/);
  });

  it('imports sections and marks with the roster; joining places the student', async () => {
    const csv = 'Email,Name,Batch,Section,CGPA,Backlogs,12th %\ns2@a.edu,Student Two,CSE-2027-A,B,7.9,1,81\n';
    const preview = await request(app).post(`/campus/v1/orgs/${ORG_A}/roster/preview`).set(await as(U.adminA)).send({ csv });
    expect(preview.body.rows[0]).toMatchObject({ section: 'B', cgpa: 7.9, backlogs: 1 });
    const wrong = await request(app).post(`/campus/v1/orgs/${ORG_A}/roster/preview`).set(await as(U.adminA))
      .send({ csv: 'Email,Batch,Section\ns2@a.edu,CSE-2027-A,Z\n' });
    expect(wrong.body.errors[0].message).toMatch(/no section "Z"/);
    expect((await request(app).post(`/campus/v1/orgs/${ORG_A}/roster/import`).set(await as(U.adminA)).send({ csv })).body.imported).toBe(1);

    expect((await request(app).get('/campus/v1/me').set(await as(U.s2))).body.claimed).toBe(1);
    const { rows } = await pool.query(
      `select bm.section_id, m.cgpa::float, m.active_backlogs, m.twelfth_percent::float from campus.batch_members bm
         join campus.org_memberships m on m.org_id = bm.org_id and m.user_id = bm.user_id where bm.user_id = $1`, [U.s2]);
    expect(rows).toEqual([{ section_id: sectionB, cgpa: 7.9, active_backlogs: 1, twelfth_percent: 81 }]);
    expect(await my(U.s2)).toEqual(expect.arrayContaining(['Section B quiz']));
    expect(await my(U.s2)).not.toEqual(expect.arrayContaining(['Placement drive'])); // a backlog

    // Re-uploading refreshes the record of someone who already joined.
    const again = await request(app).post(`/campus/v1/orgs/${ORG_A}/roster/import`).set(await as(U.adminA))
      .send({ csv: 'Email,Batch,Section,Backlogs\ns2@a.edu,CSE-2027-A,A,0\n' });
    expect(again.body).toMatchObject({ skippedAlreadyJoined: 1, refreshed: 1 });
    expect(await my(U.s2)).toEqual(expect.arrayContaining(['Placement drive']));
    expect(await my(U.s2)).not.toEqual(expect.arrayContaining(['Section B quiz'])); // moved to section A
  });

  it('a rule naming a school covers the departments inside it', async () => {
    const res = await request(app).post(`/campus/v1/orgs/${ORG_A}/assignments`).set(await as(U.facultyA))
      .send({ batchId: BATCH_A, testId, title: 'School-wide drive', opensAt: new Date(), closesAt: new Date(Date.now() + 3_600_000),
              eligibility: { departmentIds: [schoolId] } });
    expect(res.status).toBe(201);
    const depts = (await request(app).get(`/campus/v1/orgs/${ORG_A}/departments`).set(await as(U.adminA))).body;
    const cse = depts.find((d: { code: string }) => d.code === 'CSE');
    const row = (await request(app).get(`/campus/v1/orgs/${ORG_A}/assignments`).set(await as(U.facultyA))).body
      .find((x: { id: string }) => x.id === res.body.id);
    expect(row.eligibility.departmentIds.sort()).toEqual([schoolId, cse.id].sort());
  });

  it('keeps college-wide defaults for new assignments', async () => {
    expect((await request(app).get(`/campus/v1/orgs/${ORG_A}/settings`).set(await as(U.facultyA))).body.defaults)
      .toMatchObject({ resultRelease: 'after_close', lockdown: true, maxViolations: 3 });
    expect((await request(app).patch(`/campus/v1/orgs/${ORG_A}/settings`).set(await as(U.facultyA)).send({ maxAttempts: 2 })).status).toBe(403);
    const saved = await request(app).patch(`/campus/v1/orgs/${ORG_A}/settings`).set(await as(U.adminA)).send({ resultRelease: 'manual', maxViolations: 5 });
    expect(saved.body.defaults).toMatchObject({ resultRelease: 'manual', maxViolations: 5, shuffle: true });
    expect((await request(app).get(`/campus/v1/orgs/${ORG_B}/settings`).set(await as(U.adminA))).status).toBe(404);
  });
});

describe('question types, marking and sharing (C2a)', () => {
  let qTest: string;
  let qAssign: string;
  const ids: Record<string, string> = {};

  beforeAll(async () => {
    await pool.query(`insert into campus.org_memberships (org_id, user_id, role) values ($1, $2, 'evaluator')`, [ORG_A, U.evalA]);
  });

  it('authors true/false, fill-in-the-blank and written questions with tags', async () => {
    qTest = (await request(app).post(`/campus/v1/orgs/${ORG_A}/tests`).set(await as(U.facultyA)).send({ title: 'Mixed paper', durationMinutes: 30 })).body.id;
    const add = async (q: Record<string, unknown>) => request(app).post(`/campus/v1/orgs/${ORG_A}/tests/${qTest}/questions`).set(await as(U.facultyA)).send(q);
    ids.tf = (await add({ type: 'tf', body: 'A stack is FIFO.', answerTrue: false, marks: 1, negativeMarks: 0.5, tags: ['DS', 'stacks'] })).body.id;
    ids.fib = (await add({ type: 'fib', body: 'Plants make food by ___.', acceptedAnswers: ['photosynthesis'], marks: 2 })).body.id;
    ids.essay = (await add({ type: 'descriptive', body: 'Define recursion.', rubric: 'Base case + step', maxWords: 5, marks: 5 })).body.id;
    expect(Object.values(ids).every(Boolean)).toBe(true);
    expect((await add({ type: 'fib', body: 'No answer ___' })).status).toBe(400);
    expect((await add({ type: 'tf', body: 'Unsure' })).status).toBe(400);
    const detail = (await request(app).get(`/campus/v1/orgs/${ORG_A}/tests/${qTest}`).set(await as(U.facultyA))).body;
    expect(detail.questions.find((q: { id: string }) => q.id === ids.tf)).toMatchObject({ tags: ['ds', 'stacks'], options: [{ id: 'a', text: 'True' }, { id: 'b', text: 'False' }] });
    expect(detail.questions.find((q: { id: string }) => q.id === ids.essay)).toMatchObject({ rubric: 'Base case + step', maxWords: 5 });
    expect((await request(app).patch(`/campus/v1/orgs/${ORG_A}/tests/${qTest}`).set(await as(U.facultyA)).send({ published: true })).status).toBe(200);
  });

  it('deals paper versions A and B to the batch', async () => {
    qAssign = (await request(app).post(`/campus/v1/orgs/${ORG_A}/assignments`).set(await as(U.adminA)).send({
      batchId: BATCH_A, testId: qTest, title: 'Mixed paper', opensAt: new Date(Date.now() - 60_000), closesAt: new Date(Date.now() + 86_400_000),
      publish: true, paperVersions: 2, resultRelease: 'immediately', maxAttempts: 1,
      proctoring: { enabled: false },
    })).body.id;
    const v1 = (await request(app).post(`/campus/v1/my/assignments/${qAssign}/start`).set(await as(U.s1))).body;
    const v2 = (await request(app).post(`/campus/v1/my/assignments/${qAssign}/start`).set(await as(U.s2))).body;
    expect([v1.paperVersion, v2.paperVersion].sort()).toEqual(['A', 'B']);
    ids.attempt = v1.attemptId;
    // Answers never travel to the student.
    const fib = v1.questions.find((q: { id: string }) => q.id === ids.fib);
    expect(fib.acceptedAnswers).toBeUndefined();
    expect(v1.questions.find((q: { id: string }) => q.id === ids.essay).maxWords).toBe(5);
  });

  it('checks typed answers and keeps written ones for an evaluator', async () => {
    const put = async (qid: string, body: Record<string, unknown>) =>
      request(app).put(`/campus/v1/my/attempts/${ids.attempt}/answers/${qid}`).set(await as(U.s1)).send(body);
    expect((await put(ids.tf, { selectedOptions: ['b'] })).status).toBe(200);
    expect((await put(ids.fib, { textValue: '  Photosynthesis. ' })).status).toBe(200);
    expect((await put(ids.fib, { selectedOptions: ['a'] })).status).toBe(400);
    const long = await put(ids.essay, { textValue: 'A function that calls itself again' });
    expect(long.status).toBe(400);
    expect(long.body.error).toMatch(/5 words/);
    expect((await put(ids.essay, { textValue: 'Function calling itself' })).status).toBe(200);
    const done = (await request(app).post(`/campus/v1/my/attempts/${ids.attempt}/submit`).set(await as(U.s1))).body;
    expect(done.result.score).toBe(3); // tf 1 + fib 2; the essay waits
    expect(done.result.perQuestion.find((r: { questionId: string }) => r.questionId === ids.essay)).toMatchObject({ pending: true });
    const results = (await request(app).get(`/campus/v1/orgs/${ORG_A}/assignments/${qAssign}/results`).set(await as(U.facultyA))).body;
    expect(results.summary.markingPending).toBe(1);
    expect(results.rows.find((r: { userId: string }) => r.userId === U.s1)).toMatchObject({ markingPending: true, gradingPending: false });
  });

  it('lets an evaluator mark written answers, blind if they like, on the record', async () => {
    expect((await request(app).get(`/campus/v1/orgs/${ORG_A}/assignments/${qAssign}/marking`).set(await as(U.invigA))).status).toBe(403);
    const blind = (await request(app).get(`/campus/v1/orgs/${ORG_A}/assignments/${qAssign}/marking?blind=1`).set(await as(U.evalA))).body;
    const essay = blind.questions.find((q: { id: string }) => q.id === ids.essay);
    expect(essay).toMatchObject({ rubric: 'Base case + step', pending: 1 });
    expect(essay.answers[0]).toMatchObject({ student: 'Script 1', rollNumber: null, text: 'Function calling itself', marks: null });
    expect(blind.questions.find((q: { id: string }) => q.id === ids.fib).answers[0].autoCorrect).toBe(true);

    const mark = async (body: Record<string, unknown>) =>
      request(app).put(`/campus/v1/orgs/${ORG_A}/assignments/${qAssign}/attempts/${ids.attempt}/marks`).set(await as(U.evalA)).send(body);
    expect((await mark({ questionId: ids.essay, marks: 7 })).status).toBe(400);
    expect((await mark({ questionId: ids.essay, marks: 4, feedback: 'Mention the base case.' })).body).toMatchObject({ score: 7 });
    expect((await request(app).put(`/campus/v1/orgs/${ORG_A}/assignments/${qAssign}/attempts/${ids.attempt}/feedback`).set(await as(U.evalA))
      .send({ feedback: 'Good work overall.' })).status).toBe(200);

    const mine = (await request(app).get(`/campus/v1/my/attempts/${ids.attempt}`).set(await as(U.s1))).body.result;
    expect(mine.score).toBe(7);
    expect(mine.feedback).toBe('Good work overall.');
    expect(mine.perQuestion.find((r: { questionId: string }) => r.questionId === ids.essay)).toMatchObject({ marksAwarded: 4, feedback: 'Mention the base case.' });
    const results = (await request(app).get(`/campus/v1/orgs/${ORG_A}/assignments/${qAssign}/results`).set(await as(U.facultyA))).body;
    expect(results.summary.markingPending).toBe(0);
    const { rows } = await pool.query(`select kind, reason from campus.attempt_adjustments where attempt_id = $1 order by created_at`, [ids.attempt]);
    expect(rows).toEqual([{ kind: 'grade', reason: 'Marked 4/5' }, { kind: 'feedback', reason: 'Overall feedback updated' }]);
  });

  it('shares a test with another college, which may assign or copy it', async () => {
    expect((await request(app).post(`/campus/v1/orgs/${ORG_A}/tests/${qTest}/shares`).set(await as(U.facultyA)).send({ slug: 'nope' })).status).toBe(404);
    const share = await request(app).post(`/campus/v1/orgs/${ORG_A}/tests/${qTest}/shares`).set(await as(U.facultyA)).send({ slug: 'college-b' });
    expect(share.status).toBe(201);
    expect((await request(app).get(`/campus/v1/orgs/${ORG_A}/tests/${qTest}/shares`).set(await as(U.facultyA))).body)
      .toEqual([expect.objectContaining({ orgId: ORG_B, name: 'College B', slug: 'college-b' })]);
    const bList = (await request(app).get(`/campus/v1/orgs/${ORG_B}/tests`).set(await as(U.facultyB))).body;
    expect(bList.find((t: { id: string }) => t.id === qTest)).toMatchObject({ source: 'shared', sharedBy: 'College A', questionCount: 3 });
    // College B can't read the answers of the shared test…
    expect((await request(app).get(`/campus/v1/orgs/${ORG_B}/tests/${qTest}`).set(await as(U.facultyB))).status).toBe(404);
    // …but can assign it, or copy it into its own bank.
    const assign = async () => request(app).post(`/campus/v1/orgs/${ORG_B}/assignments`).set(await as(U.facultyB)).send({
      batchId: BATCH_B, testId: qTest, title: 'Borrowed', opensAt: new Date(), closesAt: new Date(Date.now() + 3_600_000) });
    expect((await assign()).status).toBe(201);
    const copy = await request(app).post(`/campus/v1/orgs/${ORG_B}/tests/${qTest}/copy`).set(await as(U.facultyB));
    expect(copy.status).toBe(201);
    const copied = (await request(app).get(`/campus/v1/orgs/${ORG_B}/tests/${copy.body.id}`).set(await as(U.facultyB))).body;
    expect(copied).toMatchObject({ title: 'Mixed paper (copy)', published: false });
    expect(copied.questions.map((q: { type: string }) => q.type).sort()).toEqual(['descriptive', 'fib', 'tf']);
    expect((await request(app).post(`/campus/v1/orgs/${ORG_A}/tests/${qTest}/copy`).set(await as(U.facultyA))).status).toBe(404);

    expect((await request(app).delete(`/campus/v1/orgs/${ORG_A}/tests/${qTest}/shares/${ORG_B}`).set(await as(U.facultyA))).status).toBe(204);
    expect((await assign()).status).toBe(400);
  });
});

describe('analytics (C2b)', () => {
  let closed: string;

  beforeAll(async () => {
    // A test both students were given; s1 takes it, s2 misses it; then it closes.
    closed = (await request(app).post(`/campus/v1/orgs/${ORG_A}/assignments`).set(await as(U.adminA)).send({
      batchId: BATCH_A, testId, title: 'Closed weekly test', opensAt: new Date(Date.now() - 3_600_000), closesAt: new Date(Date.now() + 3_600_000),
      publish: true, resultRelease: 'immediately', proctoring: { enabled: false },
    })).body.id;
    const view = (await request(app).post(`/campus/v1/my/assignments/${closed}/start`).set(await as(U.s1))).body;
    const mcq = view.questions.find((q: { type: string }) => q.type === 'mcq');
    const correct = (await pool.query(`select correct_options from public.testseries_questions where id = $1`, [mcq.id])).rows[0].correct_options[0];
    await request(app).put(`/campus/v1/my/attempts/${view.attemptId}/answers/${mcq.id}`).set(await as(U.s1)).send({ selectedOptions: [correct] });
    await request(app).post(`/campus/v1/my/attempts/${view.attemptId}/submit`).set(await as(U.s1));
    await pool.query(`update campus.assignments set opens_at = now() - interval '2 hours', closes_at = now() - interval '1 minute' where id = $1`, [closed]);
  });

  it('analyses each question of a test', async () => {
    const res = await request(app).get(`/campus/v1/orgs/${ORG_A}/analytics/assignments/${closed}`).set(await as(U.facultyA));
    expect(res.status).toBe(200);
    expect(res.body.summary).toMatchObject({ assigned: 2, submitted: 1, participation: 50 });
    expect(res.body.questions).toHaveLength(4); // three authored + one added while a test was running
    const mcq = res.body.questions.find((q: { type: string }) => q.type === 'mcq');
    expect(mcq).toMatchObject({ dealt: 1, correct: 1, difficulty: 1 });
    expect(mcq.options.filter((o: { correct: boolean }) => o.correct)).toHaveLength(1);
    expect(res.body.distribution).toHaveLength(10);
    expect((await request(app).get(`/campus/v1/orgs/${ORG_A}/analytics/assignments/${closed}?format=csv`).set(await as(U.facultyA))).status).toBe(403);
    const csv = await request(app).get(`/campus/v1/orgs/${ORG_A}/analytics/assignments/${closed}?format=csv`).set(await as(U.adminA));
    expect(csv.status).toBe(200);
    expect(csv.text).toContain('"Score %"');
  });

  it('lists students with what puts them at risk, and exports for placements', async () => {
    const res = await request(app).get(`/campus/v1/orgs/${ORG_A}/analytics/students?batchId=${BATCH_A}`).set(await as(U.facultyA));
    expect(res.status).toBe(200);
    const s1 = res.body.rows.find((r: { userId: string }) => r.userId === U.s1);
    const s2 = res.body.rows.find((r: { userId: string }) => r.userId === U.s2);
    expect(s1).toMatchObject({ taken: 1 });
    expect(s1.record).toBeUndefined(); // faculty don't see academic records
    expect(s2.missed).toBeGreaterThanOrEqual(1);
    expect(s2.risk.reasons.join(' ')).toMatch(/missed/);
    const csv = await request(app).get(`/campus/v1/orgs/${ORG_A}/analytics/students?format=csv`).set(await as(U.adminA));
    expect(csv.status).toBe(200);
    expect(csv.text).toContain('"CGPA"');
    expect(csv.text).toContain('"s2@a.edu"');
  });

  it("gives one student's report with rank and topics", async () => {
    const res = await request(app).get(`/campus/v1/orgs/${ORG_A}/analytics/students/${U.s1}`).set(await as(U.adminA));
    expect(res.status).toBe(200);
    expect(res.body.student).toMatchObject({ rollNumber: '21CS001' });
    expect(res.body.record).toMatchObject({ cgpa: 8.1 });
    expect(res.body.tests.find((t: { assignmentId: string }) => t.assignmentId === closed)).toMatchObject({ rank: 1, of: 1 });
    expect((await request(app).get(`/campus/v1/orgs/${ORG_A}/analytics/students/${U.facultyA}`).set(await as(U.adminA))).status).toBe(404);
  });

  it('rolls the college up by month, batch and department', async () => {
    const res = await request(app).get(`/campus/v1/orgs/${ORG_A}/analytics/overview?months=3`).set(await as(U.facultyA));
    expect(res.status).toBe(200);
    expect(res.body.months).toHaveLength(3);
    expect(res.body.months.at(-1).tests).toBeGreaterThanOrEqual(1);
    expect(res.body.byBatch.map((b: { name: string }) => b.name)).toContain('CSE-2027-A');
  });

  it('keeps analytics inside the college', async () => {
    expect((await request(app).get(`/campus/v1/orgs/${ORG_A}/analytics/students`).set(await as(U.adminB))).status).toBe(403);
    expect((await request(app).get(`/campus/v1/orgs/${ORG_B}/analytics/assignments/${closed}`).set(await as(U.adminB))).status).toBe(404);
    expect((await request(app).get(`/campus/v1/orgs/${ORG_A}/analytics/overview`).set(await as(U.invigA))).status).toBe(403);
  });
});

describe('custom roles, activity log, consent and bulk actions (C2c)', () => {
  let roleId: string;

  it('lets an admin define a Question setter role that replaces the base permissions', async () => {
    const bad = await request(app).post(`/campus/v1/orgs/${ORG_A}/roles`).set(await as(U.adminA)).send({ name: 'Boss', permissions: ['org.manage'] });
    expect(bad.status).toBe(400);
    expect((await request(app).post(`/campus/v1/orgs/${ORG_A}/roles`).set(await as(U.facultyA)).send({ name: 'Setter', permissions: ['content.create'] })).status).toBe(403);
    roleId = (await request(app).post(`/campus/v1/orgs/${ORG_A}/roles`).set(await as(U.adminA))
      .send({ name: 'Question setter', description: 'Writes questions only', permissions: ['content.create'] })).body.id;
    expect((await request(app).patch(`/campus/v1/orgs/${ORG_A}/members/${U.invigA}`).set(await as(U.adminA)).send({ customRoleId: roleId })).status).toBe(200);
    const me = (await request(app).get('/campus/v1/me').set(await as(U.invigA))).body.memberships.find((m: { orgId: string }) => m.orgId === ORG_A);
    expect(me).toMatchObject({ customRoleName: 'Question setter', permissions: ['content.create'] });
    // Can now write a test, and no longer invigilate.
    expect((await request(app).post(`/campus/v1/orgs/${ORG_A}/tests`).set(await as(U.invigA)).send({ title: 'Setter test', durationMinutes: 10 })).status).toBe(201);
    expect((await request(app).get(`/campus/v1/orgs/${ORG_A}/assignments`).set(await as(U.invigA))).status).toBe(403);
    const roles = (await request(app).get(`/campus/v1/orgs/${ORG_A}/roles`).set(await as(U.adminA))).body;
    expect(roles).toEqual([expect.objectContaining({ name: 'Question setter', members: 1 })]);
    // Removing the role gives the base role back.
    expect((await request(app).delete(`/campus/v1/orgs/${ORG_A}/roles/${roleId}`).set(await as(U.adminA))).status).toBe(204);
    expect((await request(app).get(`/campus/v1/orgs/${ORG_A}/assignments`).set(await as(U.invigA))).status).toBe(200);
  });

  it('keeps an activity log of changes and exports, for admins only', async () => {
    await request(app).get(`/campus/v1/orgs/${ORG_A}/analytics/students?format=csv`).set(await as(U.adminA));
    const log = await request(app).get(`/campus/v1/orgs/${ORG_A}/activity?limit=500`).set(await as(U.adminA));
    expect(log.status).toBe(200);
    const rows = log.body.rows as Array<{ action: string; entity: string; what: string; actor: string; summary: string | null; changes: Record<string, unknown> | null }>;
    expect(rows.find((r) => r.entity === 'students' && r.action === 'export')).toMatchObject({ actor: 'admina' });
    expect(rows.find((r) => r.entity === 'tests' && r.summary === 'Setter test')).toMatchObject({ action: 'create', actor: 'inviga' });
    expect(rows.find((r) => r.entity === 'custom_roles' && r.action === 'delete')).toBeTruthy();
    const memberAudit = rows.find((r) => r.entity === 'org_memberships' && r.action === 'update');
    expect(memberAudit).toBeTruthy();
    expect(memberAudit?.changes?.cgpa).toBeUndefined(); // sensitive academic marks redacted from audit_log
    expect((await request(app).get(`/campus/v1/orgs/${ORG_A}/activity?entity=tests`).set(await as(U.adminA))).body.rows.every((r: { entity: string }) => r.entity === 'tests')).toBe(true);
    expect((await request(app).get(`/campus/v1/orgs/${ORG_A}/activity`).set(await as(U.facultyA))).status).toBe(403);
    expect((await request(app).get(`/campus/v1/orgs/${ORG_A}/activity`).set(await as(U.adminB))).status).toBe(403);
    const csv = await request(app).get(`/campus/v1/orgs/${ORG_A}/activity?format=csv`).set(await as(U.adminA));
    expect(csv.text).toContain('"Student list"');
  });

  it('records the exam rules a student agreed to', async () => {
    const a = (await request(app).post(`/campus/v1/orgs/${ORG_A}/assignments`).set(await as(U.adminA)).send({
      batchId: BATCH_A, testId, title: 'Consent check', opensAt: new Date(Date.now() - 60_000), closesAt: new Date(Date.now() + 3_600_000), publish: true,
    })).body.id;
    const v = (await request(app).post(`/campus/v1/my/assignments/${a}/start`).set(await asDevice(U.s1))
      .send({ consent: { rules: ['Full screen', 'No copy or paste'] } })).body;
    const { rows } = await pool.query(`select consent from public.test_attempts where id = $1`, [v.attemptId]);
    expect(rows[0].consent).toMatchObject({ rules: ['Full screen', 'No copy or paste'] });
    expect(new Date(rows[0].consent.at).getTime()).toBeGreaterThan(Date.now() - 60_000);
  });

  it('applies one action to many members, never to the caller or the owner', async () => {
    const res = await request(app).post(`/campus/v1/orgs/${ORG_A}/members/bulk`).set(await as(U.adminA))
      .send({ action: 'suspend', userIds: [U.s2, U.adminA] });
    expect(res.body).toEqual({ changed: 1, skipped: 1 });
    expect((await request(app).get('/campus/v1/my/assignments').set(await as(U.s2))).body).toEqual([]);
    expect((await request(app).post(`/campus/v1/orgs/${ORG_A}/members/bulk`).set(await as(U.adminA))
      .send({ action: 'activate', userIds: [U.s2] })).body.changed).toBe(1);
    expect((await request(app).post(`/campus/v1/orgs/${ORG_A}/members/bulk`).set(await as(U.facultyA))
      .send({ action: 'suspend', userIds: [U.s2] })).status).toBe(403);
    expect((await request(app).post(`/campus/v1/orgs/${ORG_B}/members/bulk`).set(await as(U.adminB))
      .send({ action: 'suspend', userIds: [U.s1] })).body.changed).toBe(0);
  });
});

describe('notifications and placement drives (C3)', () => {
  // Email goes to Resend; capture the calls instead of sending anything.
  const sent: Array<{ to: string; subject: string }> = [];
  beforeAll(() => {
    jest.spyOn(global, 'fetch').mockImplementation(async (url, init) => {
      if (String(url).startsWith('https://api.resend.com/')) {
        const b = JSON.parse(String((init as RequestInit).body));
        sent.push({ to: b.to, subject: b.subject });
        return new Response('{}', { status: 200 });
      }
      throw new Error(`Unexpected fetch to ${url}`);
    });
  });
  afterAll(() => jest.restoreAllMocks());
  const mine = async (who: string) => (await request(app).get('/campus/v1/me/notifications').set(await as(who))).body;
  const assign = async (title: string, closesInMs: number) => (await request(app).post(`/campus/v1/orgs/${ORG_A}/assignments`).set(await as(U.adminA)).send({
    batchId: BATCH_A, testId, title, opensAt: new Date(Date.now() - 60_000), closesAt: new Date(Date.now() + closesInMs), publish: true,
  })).body.id;

  it('tells students when a test is published, and lets them mark it read', async () => {
    await assign('Notified test', 86_400_000 * 3);
    const n = await mine(U.s1);
    const row = n.rows.find((r: { title: string }) => r.title === 'New test: Notified test');
    expect(row).toMatchObject({ kind: 'test_assigned' });
    expect(row.link).toMatch(/^\/college\/tests\//);
    expect((await mine(U.facultyA)).rows.some((r: { title: string }) => r.title === 'New test: Notified test')).toBe(false);
    const before = n.unread;
    expect((await request(app).post('/campus/v1/me/notifications/read').set(await as(U.s1)).send({ ids: [row.id] })).body.marked).toBe(1);
    expect((await mine(U.s1)).unread).toBe(before - 1);
    expect((await request(app).post('/campus/v1/me/notifications/read').set(await as(U.s2)).send({ ids: [row.id] })).body.marked).toBe(0);
  });

  it('respects muted kinds', async () => {
    const saved = await request(app).put('/campus/v1/me/notification-preferences').set(await as(U.s1)).send({ mutedKinds: ['test_assigned'], dailyDigest: true });
    expect(saved.body).toMatchObject({ emailEnabled: true, dailyDigest: true, mutedKinds: ['test_assigned'] });
    await assign('Muted test', 86_400_000 * 3);
    expect((await mine(U.s1)).rows.some((r: { title: string }) => r.title === 'New test: Muted test')).toBe(false);
    await request(app).put('/campus/v1/me/notification-preferences').set(await as(U.s1)).send({ mutedKinds: [], dailyDigest: false });
  });

  it('sends each reminder once, from a scheduler that needs the secret', async () => {
    await assign('Closing soon', 2 * 3_600_000);
    expect((await request(app).post('/campus/internal/scheduler').set('x-cron-secret', 'wrong')).status).toBe(401);
    const first = await request(app).post('/campus/internal/scheduler').set('x-cron-secret', 'test-cron-secret-0123456789');
    expect(first.status).toBe(200);
    expect(first.body.created).toBeGreaterThan(0);
    expect((await mine(U.s1)).rows.filter((r: { title: string }) => r.title === 'Closing soon closes soon')).toHaveLength(1);
    await request(app).post('/campus/internal/scheduler').set('x-cron-secret', 'test-cron-secret-0123456789');
    expect((await mine(U.s1)).rows.filter((r: { title: string }) => r.title === 'Closing soon closes soon')).toHaveLength(1);
  });

  it('emails each notification once, and never when email is off', async () => {
    expect(sent.some((m) => m.to === 's1@a.edu' && m.subject === 'Closing soon closes soon')).toBe(true); // from the runs above
    await request(app).put('/campus/v1/me/notification-preferences').set(await as(U.s2)).send({ emailEnabled: false });
    await assign('Email check', 86_400_000 * 3);
    sent.length = 0;
    await request(app).post('/campus/internal/scheduler').set('x-cron-secret', 'test-cron-secret-0123456789');
    expect(sent.filter((m) => m.subject === 'New test: Email check').map((m) => m.to)).toEqual(['s1@a.edu']);
    const { rows } = await pool.query(`select count(*)::int as n from public.notifications where user_id = $1 and emailed_at is null`, [U.s2]);
    expect(rows[0].n).toBe(0); // email off: marked done, so they are never sent later
    const before = sent.length;
    await request(app).post('/campus/internal/scheduler').set('x-cron-secret', 'test-cron-secret-0123456789');
    expect(sent.length).toBe(before); // nothing is emailed twice
    await request(app).put('/campus/v1/me/notification-preferences').set(await as(U.s2)).send({ emailEnabled: true });
  });

  let driveId: string;
  it('announces a drive to eligible students only, who then apply', async () => {
    expect((await request(app).post(`/campus/v1/orgs/${ORG_A}/drives`).set(await as(U.facultyA)).send({ company: 'X', roleTitle: 'Y' })).status).toBe(403);
    const d = await request(app).post(`/campus/v1/orgs/${ORG_A}/drives`).set(await as(U.adminA)).send({
      company: 'Acme Systems', roleTitle: 'Graduate Engineer Trainee', ctc: '6.5 LPA', batchIds: [BATCH_A], eligibility: { minCgpa: 8 },
      applyBy: new Date(Date.now() + 2 * 86_400_000), open: true,
    });
    expect(d.status).toBe(201);
    driveId = d.body.id;
    expect((await mine(U.s1)).rows.some((r: { kind: string; title: string }) => r.kind === 'drive_announced' && r.title.includes('Acme'))).toBe(true);
    expect((await mine(U.s2)).rows.some((r: { title: string }) => r.title.includes('Acme'))).toBe(false); // CGPA 7.9
    const list = (await request(app).get('/campus/v1/my/drives').set(await as(U.s1))).body;
    expect(list[0]).toMatchObject({ company: 'Acme Systems', canApply: true, myStatus: null });
    expect((await request(app).get('/campus/v1/my/drives').set(await as(U.s2))).body).toEqual([]);
    expect((await request(app).post(`/campus/v1/my/drives/${driveId}/apply`).set(await as(U.s1))).body).toEqual({ status: 'registered' });
    expect((await request(app).post(`/campus/v1/my/drives/${driveId}/apply`).set(await as(U.s2))).status).toBe(404); // not eligible: the drive is invisible
  });

  it('lets placement staff shortlist; the student hears; exports list applicants', async () => {
    expect((await request(app).post(`/campus/v1/orgs/${ORG_A}/drives/${driveId}/decisions`).set(await as(U.facultyA))
      .send({ userIds: [U.s1], status: 'shortlisted' })).status).toBe(403);
    expect((await request(app).post(`/campus/v1/orgs/${ORG_A}/drives/${driveId}/decisions`).set(await as(U.adminA))
      .send({ userIds: [U.s1], status: 'shortlisted' })).body.changed).toBe(1);
    expect((await mine(U.s1)).rows.some((r: { title: string }) => r.title === 'You are shortlisted: Acme Systems')).toBe(true);
    const students = (await request(app).get(`/campus/v1/orgs/${ORG_A}/drives/${driveId}/students`).set(await as(U.adminA))).body.rows;
    expect(students.find((r: { userId: string }) => r.userId === U.s1)).toMatchObject({ status: 'shortlisted', eligible: true, cgpa: 8.1 });
    const csv = await request(app).get(`/campus/v1/orgs/${ORG_A}/drives/${driveId}/students?format=csv`).set(await as(U.adminA));
    expect(csv.text).toContain('"shortlisted"');
    const drives = (await request(app).get(`/campus/v1/orgs/${ORG_A}/drives`).set(await as(U.facultyA))).body; // reports.view may look
    expect(drives[0]).toMatchObject({ registered: 1, shortlisted: 1 });
    expect((await request(app).post(`/campus/v1/my/drives/${driveId}/withdraw`).set(await as(U.s1))).status).toBe(400); // already shortlisted
    expect((await request(app).get(`/campus/v1/orgs/${ORG_A}/drives`).set(await as(U.adminB))).status).toBe(403);
  });
});

describe('content a college makes for its own students', () => {
  const C = (p: string) => `/campus/v1/orgs/${ORG_A}/content${p}`;
  let courseId = '';

  it('lets faculty build a course with chapters and steps, and publish it', async () => {
    const created = await request(app).post(C('/courses')).set(await as(U.facultyA)).send({ title: 'Data Structures in C', difficulty: 'intermediate' });
    expect(created.status).toBe(201);
    courseId = created.body.id;
    expect((await request(app).patch(C(`/courses/${courseId}`)).set(await as(U.facultyA)).send({ published: true })).status).toBe(400); // no chapters yet
    const ch = await request(app).post(C(`/courses/${courseId}/chapters`)).set(await as(U.facultyA)).send({ title: 'Arrays' });
    expect(ch.body).toMatchObject({ number: 1, title: 'Arrays' });
    const steps = await request(app).put(C(`/chapters/${ch.body.id}/steps`)).set(await as(U.facultyA)).send({ steps: [
      { type: 'doc', content: { doc_md: '# Arrays\nContiguous memory.' } },
      { type: 'quiz', content: { quiz_questions: [{ question: 'Index of the first element?', options: ['0', '1'], correctAnswer: '0' }] } },
    ] });
    expect(steps.body).toEqual({ saved: 2 });
    expect((await request(app).put(C(`/chapters/${ch.body.id}/steps`)).set(await as(U.facultyA))
      .send({ steps: [{ type: 'quiz', content: { quiz_questions: [{ question: 'Q', options: ['a', 'b'], correctAnswer: 'c' }] } }] })).status).toBe(400);
    expect((await request(app).patch(C(`/courses/${courseId}`)).set(await as(U.facultyA)).send({ published: true })).status).toBe(200);
    const row = (await pool.query(`select owner_org_id, visibility, is_published from public.courses where id = $1`, [courseId])).rows[0];
    expect(row).toEqual({ owner_org_id: ORG_A, visibility: 'org', is_published: true });
    const full = await request(app).get(C(`/courses/${courseId}`)).set(await as(U.facultyA));
    expect(full.body.chapters[0].steps.map((s: { type: string }) => s.type)).toEqual(['doc', 'quiz']);
  });

  it('keeps each college to its own content', async () => {
    expect((await request(app).get(C('/courses')).set(await as(U.adminB))).status).toBe(403);
    expect((await request(app).get(`/campus/v1/orgs/${ORG_B}/content/courses/${courseId}`).set(await as(U.adminB))).status).toBe(404);
    expect((await request(app).patch(`/campus/v1/orgs/${ORG_B}/content/courses/${courseId}`).set(await as(U.adminB)).send({ title: 'Mine now' })).status).toBe(404);
    expect((await request(app).post(C('/courses')).set(await as(U.s1)).send({ title: 'Student course' })).status).toBe(403);
  });

  it('lets faculty write a judged practice problem, drafted until published', async () => {
    const p = await request(app).post(C('/problems')).set(await as(U.facultyA)).send({
      title: 'Sum of two', description: 'Return the sum of a and b.', difficulty: 'easy', topic: 'Math',
      starterCode: { python: 'class Solution:\n    def add(self, a, b):\n        pass\n' },
      tests: [{ input: 'a = 1, b = 2', expected: '3', isSample: true }, { input: 'a = -1, b = 1', expected: '0' }],
    });
    expect(p.status).toBe(201);
    expect((await pool.query(`select visibility from public.problems where id = $1`, [p.body.id])).rows[0].visibility).toBe('private');
    await request(app).patch(C(`/problems/${p.body.id}`)).set(await as(U.facultyA)).send({ published: true });
    expect((await pool.query(`select owner_org_id, visibility from public.problems where id = $1`, [p.body.id])).rows[0]).toEqual({ owner_org_id: ORG_A, visibility: 'org' });
    expect((await request(app).get(C(`/problems/${p.body.id}`)).set(await as(U.facultyA))).body.tests).toHaveLength(2);
    expect((await request(app).post(C('/problems')).set(await as(U.facultyA)).send({
      title: 'No samples', description: 'Missing a sample test.', difficulty: 'easy', topic: 'Math',
      starterCode: { python: 'x' }, tests: [{ input: 'a = 1', expected: '1' }] })).status).toBe(400);
  });

  it('builds a practice test series from the college\'s own tests, but never from an exam', async () => {
    const cat = (await pool.query(`insert into public.exam_categories (slug, name, is_active) values ('aptitude-x', 'Aptitude', true) returning id`)).rows[0].id;
    const series = await request(app).post(C('/test-series')).set(await as(U.facultyA)).send({ title: 'Aptitude practice', categoryId: cat });
    expect(series.status).toBe(201);
    const t = await request(app).post(`/campus/v1/orgs/${ORG_A}/tests`).set(await as(U.facultyA)).send({ title: 'Quant set 1', durationMinutes: 20 });
    await request(app).post(`/campus/v1/orgs/${ORG_A}/tests/${t.body.id}/questions`).set(await as(U.facultyA))
      .send({ type: 'nat', body: '12 x 12 = ?', natAnswer: 144 });
    expect((await request(app).patch(C(`/test-series/${series.body.id}`)).set(await as(U.facultyA)).send({ published: true })).status).toBe(400); // no tests yet
    expect((await request(app).post(C(`/test-series/${series.body.id}/tests`)).set(await as(U.facultyA)).send({ testId: t.body.id })).status).toBe(201);
    expect((await request(app).patch(C(`/test-series/${series.body.id}`)).set(await as(U.facultyA)).send({ published: true })).status).toBe(200);
    expect((await pool.query(`select is_published, test_series_id from public.tests where id = $1`, [t.body.id])).rows[0])
      .toEqual({ is_published: true, test_series_id: series.body.id });
    const exam = (await pool.query(`select test_id from campus.assignments where org_id = $1 limit 1`, [ORG_A])).rows[0]?.test_id;
    if (exam) expect((await request(app).post(C(`/test-series/${series.body.id}/tests`)).set(await as(U.facultyA)).send({ testId: exam })).status).toBe(400);
  });

  it('publishes study materials only to the people they are for', async () => {
    const m = await request(app).post(C('/materials')).set(await as(U.facultyA)).send({ title: 'Lab manual', kind: 'link', url: 'https://example.edu/lab.pdf', published: true });
    expect(m.status).toBe(201);
    expect((await request(app).post(C('/materials')).set(await as(U.facultyA)).send({ title: 'Bad', kind: 'note' })).status).toBe(400);
    expect((await request(app).get(C('/materials')).set(await as(U.facultyA))).body.map((x: { title: string }) => x.title)).toContain('Lab manual');
    expect((await request(app).get(C('/materials')).set(await as(U.adminB))).status).toBe(403);
  });
});

describe('students and their college\'s study materials', () => {
  it('shows a student only published materials of their own college', async () => {
    await request(app).post(`/campus/v1/orgs/${ORG_A}/content/materials`).set(await as(U.facultyA)).send({ title: 'Draft only', kind: 'note', body: 'wip' });
    const mine = await request(app).get('/campus/v1/my/materials').set(await as(U.s1));
    expect(mine.status).toBe(200);
    const titles = mine.body.map((m: { title: string }) => m.title);
    expect(titles).toContain('Lab manual');
    expect(titles).not.toContain('Draft only');
    expect(mine.body.find((m: { title: string }) => m.title === 'Lab manual').college).toBe('College A');
    expect((await request(app).get('/campus/v1/my/materials').set(await as(U.facultyB))).body.map((m: { title: string }) => m.title)).not.toContain('Lab manual');
  });
});

describe('college addresses (<slug>.forge.test)', () => {
  it('gives the sign-in page a college\'s name and branding without signing in', async () => {
    const res = await request(app).get('/campus/v1/public/colleges/college-a');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ id: ORG_A, name: 'College A', slug: 'college-a', logoUrl: null, brandColor: null });
    expect((await request(app).get('/campus/v1/public/colleges/no-such-college')).status).toBe(404);
    expect((await request(app).get('/campus/v1/public/colleges/bad.slug')).status).toBe(404);
  });

  it('says nothing about a suspended college', async () => {
    await request(app).patch(`/campus/v1/platform/colleges/${ORG_B}`).set(await as(U.forgeAdmin)).send({ status: 'suspended' });
    expect((await request(app).get('/campus/v1/public/colleges/college-b')).status).toBe(404);
    await request(app).patch(`/campus/v1/platform/colleges/${ORG_B}`).set(await as(U.forgeAdmin)).send({ status: 'active' });
    expect((await request(app).get('/campus/v1/public/colleges/college-b')).status).toBe(200);
  });

  it('lets each college\'s portal call the API, and nothing else', async () => {
    const allowed = async (origin: string) =>
      (await request(app).get('/health').set('Origin', origin)).headers['access-control-allow-origin'] === origin;
    expect(await allowed('https://college-a.forge.test')).toBe(true);
    expect(await allowed('http://localhost:5175')).toBe(true);
    expect(await allowed('http://college-a.forge.test')).toBe(false);
    expect(await allowed('https://a.b.forge.test')).toBe(false);
    expect(await allowed('https://college-a.forge.test.evil.com')).toBe(false);
    expect(await allowed('https://evilforge.test')).toBe(false);
  });
});

describe('college community', () => {
  const C = {
    c1: 'a0000000-0000-0000-0000-0000000000c1',
    c2: 'a0000000-0000-0000-0000-0000000000c2',
    c3: 'a0000000-0000-0000-0000-0000000000c3',
    cb: 'b0000000-0000-0000-0000-0000000000cb',
  };
  const base = `/campus/v1/community/${ORG_A}`;
  let threadId = '';
  let replyId = '';
  let teamId = '';

  beforeAll(async () => {
    for (const [name, id] of Object.entries(C)) {
      await pool.query(`insert into auth.users (id, email, email_confirmed_at) values ($1, $2, now())`, [id, `${name}@community.edu`]);
      await pool.query(`insert into public.users (id, email, full_name) values ($1, $2, $3)`, [id, `${name}@community.edu`, `Student ${name.toUpperCase()}`]);
    }
    await pool.query(`insert into campus.org_memberships (org_id, user_id, role) values ($1, $2, 'student'), ($1, $3, 'student'), ($1, $4, 'student'), ($5, $6, 'student')`,
      [ORG_A, C.c1, C.c2, C.c3, ORG_B, C.cb]);
  });
  const kinds = async (user: string) => (await pool.query<{ kind: string }>(`select kind from public.notifications where user_id = $1`, [user])).rows.map((r) => r.kind);

  it('asks a doubt, gets an answer, and marks it', async () => {
    const t = await request(app).post(`${base}/threads`).set(await as(C.c1)).send({ kind: 'doubt', title: 'Why TLE on two sum?', body: 'Two loops', tags: ['arrays'] });
    expect(t.status).toBe(201);
    threadId = t.body.id;
    const list = await request(app).get(`${base}/threads`).set(await as(C.c2));
    expect(list.body).toEqual([expect.objectContaining({ id: threadId, author: expect.objectContaining({ name: 'Student C1' }), replies: 0, solved: false })]);
    const r = await request(app).post(`${base}/threads/${threadId}/posts`).set(await as(C.c2)).send({ body: 'Use a hash map.' });
    expect(r.status).toBe(201);
    replyId = r.body.id;
    expect(await kinds(C.c1)).toContain('community_reply');
    expect((await request(app).patch(`${base}/threads/${threadId}`).set(await as(C.c2)).send({ title: 'Hijacked' })).status).toBe(403);
    expect((await request(app).patch(`${base}/threads/${threadId}`).set(await as(C.c1)).send({ solvedPostId: replyId })).status).toBe(200);
    const one = await request(app).get(`${base}/threads/${threadId}`).set(await as(C.c3));
    expect(one.body).toMatchObject({ solvedPostId: replyId, posts: [expect.objectContaining({ body: 'Use a hash map.', author: expect.objectContaining({ name: 'Student C2' }) })] });
    expect((await request(app).get(`${base}/threads?unanswered=1`).set(await as(C.c3))).body).toEqual([]);
  });

  it('keeps it all inside the college', async () => {
    expect((await request(app).get(`${base}/threads`).set(await as(C.cb))).status).toBe(404);
    expect((await request(app).get(`${base}/threads/${threadId}`).set(await as(C.cb))).status).toBe(404);
    expect((await request(app).post(`${base}/threads/${threadId}/posts`).set(await as(C.cb)).send({ body: 'hi' })).status).toBe(404);
    expect((await request(app).get(`/campus/v1/community/${ORG_B}/threads`).set(await as(C.cb))).body).toEqual([]);
  });

  it('lists people who joined the directory', async () => {
    expect((await request(app).put(`${base}/people/me`).set(await as(C.c1))
      .send({ headline: 'Backend', skills: ['Java', 'SQL'], lookingForTeam: true, githubUrl: 'http://insecure.example' })).status).toBe(400);
    expect((await request(app).put(`${base}/people/me`).set(await as(C.c1))
      .send({ headline: 'Backend', skills: ['Java', 'SQL'], lookingForTeam: true, githubUrl: 'https://github.com/c1' })).status).toBe(200);
    const found = await request(app).get(`${base}/people?q=java`).set(await as(C.c2));
    expect(found.body).toEqual([expect.objectContaining({ headline: 'Backend', person: expect.objectContaining({ name: 'Student C1' }), lookingForTeam: true })]);
    expect((await request(app).get(`${base}/people`).set(await as(C.cb))).status).toBe(404);
  });

  it('forms a team: ask, accept, and stop at the size limit', async () => {
    const t = await request(app).post(`${base}/teams`).set(await as(C.c1)).send({ name: 'Hostel app', description: 'Mess menu', skillsNeeded: ['React'], maxMembers: 2 });
    expect(t.status).toBe(201);
    teamId = t.body.id;
    expect((await request(app).post(`${base}/teams/${teamId}/join`).set(await as(C.c2)).send({ message: 'I do Android' })).status).toBe(201);
    expect((await request(app).post(`${base}/teams/${teamId}/join`).set(await as(C.c2)).send({})).status).toBe(400);
    expect(await kinds(C.c1)).toContain('team_request');
    expect((await request(app).post(`${base}/teams/${teamId}/join`).set(await as(C.c3)).send({})).status).toBe(201);

    const asLead = await request(app).get(`${base}/teams/${teamId}`).set(await as(C.c1));
    expect(asLead.body).toMatchObject({ myRole: 'lead', members: [expect.objectContaining({ role: 'lead' })] });
    expect(asLead.body.requests).toHaveLength(2);
    const asOther = await request(app).get(`${base}/teams/${teamId}`).set(await as(C.c3));
    expect(asOther.body).toMatchObject({ myRole: null, myRequest: true });
    expect(asOther.body.requests).toHaveLength(1); // only their own

    expect((await request(app).post(`${base}/teams/${teamId}/members/${C.c2}/accept`).set(await as(C.c3))).status).toBe(403);
    expect((await request(app).post(`${base}/teams/${teamId}/members/${C.c2}/accept`).set(await as(C.c1))).status).toBe(200);
    expect(await kinds(C.c2)).toContain('team_update');
    const full = await request(app).post(`${base}/teams/${teamId}/members/${C.c3}/accept`).set(await as(C.c1));
    expect(full.status).toBe(400);
    expect(full.body.error).toMatch(/full/);
    expect((await request(app).get(`${base}/teams`).set(await as(C.cb))).status).toBe(404);
  });

  it('keeps team threads inside the team', async () => {
    const t = await request(app).post(`${base}/threads`).set(await as(C.c2)).send({ kind: 'discussion', title: 'Pick a stack', body: 'RN?', teamId });
    expect(t.status).toBe(201);
    expect((await request(app).post(`${base}/threads`).set(await as(C.c3)).send({ kind: 'discussion', title: 'Sneak in', body: 'x', teamId })).status).toBe(403);
    expect((await request(app).get(`${base}/threads?teamId=${teamId}`).set(await as(C.c1))).body).toHaveLength(1);
    expect((await request(app).get(`${base}/threads?teamId=${teamId}`).set(await as(C.c3))).body).toHaveLength(0);
    expect((await request(app).get(`${base}/threads/${t.body.id}`).set(await as(C.c3))).status).toBe(404);
    // Not in the college-wide feed either.
    expect((await request(app).get(`${base}/threads`).set(await as(C.c1))).body.map((x: { id: string }) => x.id)).toEqual([threadId]);
  });

  it('lets anyone report, and moderators act on reports', async () => {
    expect((await request(app).post(`${base}/reports`).set(await as(C.c3)).send({ postId: replyId, reason: 'Gives away the answer' })).status).toBe(201);
    expect((await request(app).get(`${base}/reports`).set(await as(C.c3))).status).toBe(403);
    expect((await request(app).post(`${base}/posts/${replyId}/moderate`).set(await as(C.c3)).send({ hidden: true })).status).toBe(403);
    const open = await request(app).get(`${base}/reports`).set(await as(U.facultyA));
    expect(open.body).toEqual([expect.objectContaining({ postId: replyId, threadId, author: expect.objectContaining({ name: 'Student C2' }) })]);
    expect((await request(app).post(`${base}/reports/${open.body[0].id}/resolve`).set(await as(U.facultyA)).send({ action: 'hide' })).status).toBe(200);
    expect((await request(app).get(`${base}/threads/${threadId}`).set(await as(C.c3))).body.posts).toEqual([]);
    expect((await request(app).get(`${base}/threads/${threadId}`).set(await as(C.c2))).body.posts).toEqual([expect.objectContaining({ hidden: true, mine: true })]);
    expect((await request(app).get(`${base}/reports`).set(await as(U.facultyA))).body).toEqual([]);
  });
});

describe('Forge admin controls', () => {
  const banned = 'a0000000-0000-0000-0000-0000000000d1';
  beforeAll(async () => {
    await pool.query(`insert into auth.users (id, email, email_confirmed_at) values ($1, 'banned@community.edu', now())`, [banned]);
    await pool.query(`insert into public.users (id, email, full_name, is_banned) values ($1, 'banned@community.edu', 'Banned', true)`, [banned]);
    await pool.query(`insert into campus.org_memberships (org_id, user_id, role) values ($1, $2, 'student')`, [ORG_A, banned]);
  });
  afterEach(() => forgetControls());

  it('refuses a suspended account', async () => {
    const r = await request(app).get('/campus/v1/me').set(await as(banned));
    expect(r.status).toBe(403);
    expect(r.body.error).toMatch(/suspended/);
  });

  it('switches the community off and on again', async () => {
    const url = `/campus/v1/community/${ORG_A}/threads`;
    await pool.query(`update public.feature_flags set enabled = false where key = 'module.community'`);
    try {
      forgetControls();
      expect((await request(app).get(url).set(await as(U.s1))).status).toBe(503);
    } finally {
      await pool.query(`update public.feature_flags set enabled = true where key = 'module.community'`);
    }
    forgetControls();
    expect((await request(app).get(url).set(await as(U.s1))).status).toBe(200);
  });

  it('lists college modules and degrades gracefully when module_usage_events (42P01) is missing', async () => {
    const ok = await request(app)
      .get(`/campus/v1/platform/colleges/${ORG_A}/modules`)
      .set(await as(U.forgeAdmin));
    expect(ok.status).toBe(200);
    expect(ok.body.controlsAvailable).toBe(true);
    expect(Array.isArray(ok.body.modules)).toBe(true);

    const origConnect = pool.connect.bind(pool);
    const connectSpy = jest.spyOn(pool, 'connect').mockImplementation((async () => {
      const client = await origConnect();
      const origQuery = client.query.bind(client);
      const wrapped = (async (sqlOrConfig: unknown, ...rest: unknown[]) => {
        if (typeof sqlOrConfig === 'string' && sqlOrConfig.includes('campus.module_usage_events')) {
          throw Object.assign(new Error('relation "campus.module_usage_events" does not exist'), { code: '42P01' });
        }
        return (origQuery as (...args: unknown[]) => unknown)(sqlOrConfig, ...rest);
      }) as typeof client.query;
      client.query = wrapped;
      return client;
    }) as typeof pool.connect);

    try {
      const degraded = await request(app)
        .get(`/campus/v1/platform/colleges/${ORG_A}/modules`)
        .set(await as(U.forgeAdmin));
      expect(degraded.status).toBe(200);
      expect(degraded.body.controlsAvailable).toBe(false);
      expect(degraded.body.modules.length).toBeGreaterThan(0);
    } finally {
      connectSpy.mockRestore();
    }
  });
});

describe('exam integrity: devices', () => {
  const A = 'a'.repeat(64);
  const B = 'b'.repeat(64);
  const onDevice = async (who: string, device: string) => ({
    ...(await as(who)),
    'X-Device-Id': device,
    'X-Device-Info': JSON.stringify({ platform: 'Windows', screen: '1920x1080', screens: 1, timezone: 'Asia/Kolkata' }),
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36',
  });
  let assignment = '';
  let attempt = '';

  it('ties an attempt to the device it started on', async () => {
    const created = await request(app).post(`/campus/v1/orgs/${ORG_A}/assignments`).set(await as(U.adminA)).send({
      batchId: BATCH_A, testId, title: 'Device-bound quiz', publish: true,
      opensAt: new Date(Date.now() - 60_000), closesAt: new Date(Date.now() + 3_600_000),
      proctoring: { maxViolations: 3, warnFirst: true },
    });
    assignment = created.body.id;
    // Earlier tests leave s1 mid-way through this test elsewhere; one open attempt per test at a time.
    await pool.query(`update public.test_attempts set status = 'completed', submitted_at = now() where user_id = $1 and status = 'in_progress'`, [U.s1]);
    const start = await request(app).post(`/campus/v1/my/assignments/${assignment}/start`).set(await onDevice(U.s1, A));
    expect(start.status).toBe(201);
    attempt = start.body.attemptId;
    const row = (await pool.query(`select device_id, device_info->>'browser' as browser from public.test_attempts where id = $1`, [attempt])).rows[0];
    expect(row).toEqual({ device_id: A, browser: 'Chrome' });
    const seen = (await pool.query(`select os, browser from public.user_devices where user_id = $1 and device_id = $2`, [U.s1, A])).rows[0];
    expect(seen).toEqual({ os: 'Windows', browser: 'Chrome' });
  });

  it('records continuing on another device once, as a violation', async () => {
    expect((await request(app).post(`/campus/v1/my/attempts/${attempt}/heartbeat`).set(await onDevice(U.s1, A))).status).toBe(200);
    await request(app).post(`/campus/v1/my/attempts/${attempt}/heartbeat`).set(await onDevice(U.s1, B));
    await request(app).post(`/campus/v1/my/attempts/${attempt}/heartbeat`).set(await onDevice(U.s1, B));
    const events = (await pool.query(`select event_type, severity from campus.proctoring_events where attempt_id = $1`, [attempt])).rows;
    expect(events).toEqual([{ event_type: 'device_change', severity: 'violation' }]);
    expect((await pool.query(`select violation_count from public.test_attempts where id = $1`, [attempt])).rows[0].violation_count).toBe(1);
  });

  it('only the server records a device change', async () => {
    const res = await request(app).post(`/campus/v1/my/attempts/${attempt}/events`).set(await onDevice(U.s1, A)).send({ type: 'device_change' });
    expect(res.status).toBe(400);
    const screens = await request(app).post(`/campus/v1/my/attempts/${attempt}/events`).set(await onDevice(U.s1, A)).send({ type: 'multiple_screens' });
    expect(screens.body).toMatchObject({ severity: 'warning', violationCount: 1 });
  });

  it('shows staff the device, network and signals', async () => {
    const res = await request(app).get(`/campus/v1/orgs/${ORG_A}/assignments/${assignment}/integrity`).set(await as(U.facultyA));
    expect(res.status).toBe(200);
    expect(res.body.attempts).toEqual([expect.objectContaining({
      userId: U.s1, otherDevices: 1, violations: 1,
      device: expect.objectContaining({ browser: 'Chrome', os: 'Windows', screen: '1920x1080' }),
      events: { device_change: 1, multiple_screens: 1 },
    })]);
    expect(res.body.attempts[0].ip).not.toMatch(/^::ffff:/);
    // Other colleges' staff can't see it.
    expect((await request(app).get(`/campus/v1/orgs/${ORG_A}/assignments/${assignment}/integrity`).set(await as(U.facultyB))).status).toBe(403);
  });
});

describe('exam integrity: similar answers', () => {
  it('flags two students who handed in the same written answer', async () => {
    const test = (await request(app).post(`/campus/v1/orgs/${ORG_A}/tests`).set(await as(U.facultyA)).send({ title: 'Essay paper', durationMinutes: 30 })).body.id;
    const essay = (await request(app).post(`/campus/v1/orgs/${ORG_A}/tests/${test}/questions`).set(await as(U.facultyA))
      .send({ type: 'descriptive', body: 'Explain processes and threads.', rubric: 'Memory, cost', maxWords: 200, marks: 5 })).body.id;
    await request(app).patch(`/campus/v1/orgs/${ORG_A}/tests/${test}`).set(await as(U.facultyA)).send({ published: true });
    const assignment = (await request(app).post(`/campus/v1/orgs/${ORG_A}/assignments`).set(await as(U.adminA)).send({
      batchId: BATCH_A, testId: test, title: 'Essay paper', publish: true,
      opensAt: new Date(Date.now() - 3_600_000), closesAt: new Date(Date.now() + 3_600_000),
    })).body.id;
    const text = 'A process is a program in execution with its own memory space while a thread shares the memory of its process and is cheaper to create and to switch between';
    const answers = (t: string) => JSON.stringify([{ question_id: essay, status: 'answered', selected_options: null, nat_value: null, text_value: t }]);
    for (const [user, t] of [[U.s1, text], [U.s2, text.replace('cheaper', 'much cheaper')], [U.invigA, 'Threads run inside processes and share their address space; processes are isolated by the operating system and cost more to start']] as const) {
      await pool.query(
        `insert into public.test_attempts (user_id, test_id, assignment_id, org_id, attempt_number, status, started_at, expires_at, submitted_at, answers, total_questions, total_marks, score)
         values ($1, $2, $3, $4, 1, 'completed', now() - interval '20 minutes', now() + interval '10 minutes', now(), $5::jsonb, 1, 5, 3)`,
        [user, test, assignment, ORG_A, answers(t)]);
    }
    const res = await request(app).get(`/campus/v1/orgs/${ORG_A}/assignments/${assignment}/integrity`).set(await as(U.facultyA));
    expect(res.status).toBe(200);
    expect(res.body.similarAnswers).toEqual([expect.objectContaining({ kind: 'text', question: 'Explain processes and threads.' })]);
    expect(res.body.similarAnswers[0].students.map((s: { userId: string }) => s.userId).sort()).toEqual([U.s1, U.s2].sort());
    expect(res.body.attempts.find((a: { userId: string }) => a.userId === U.invigA).similarAnswers).toBe(0);
    expect(res.body.fastFinishers).toEqual([]);
  });
});

describe('webcam snapshots', () => {
  const jpeg = (bytes: number) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(bytes - 4, 7)]).toString('base64');
  let assignment = '';
  let attempt = '';

  it('are refused when the test does not use them', async () => {
    await pool.query(`update public.test_attempts set status = 'completed', submitted_at = now() where user_id = $1 and status = 'in_progress'`, [U.s1]);
    const plain = (await request(app).post(`/campus/v1/orgs/${ORG_A}/assignments`).set(await as(U.adminA)).send({
      batchId: BATCH_A, testId, title: 'No camera', publish: true,
      opensAt: new Date(Date.now() - 60_000), closesAt: new Date(Date.now() + 3_600_000), proctoring: { maxViolations: 3 },
    })).body.id;
    const started = (await request(app).post(`/campus/v1/my/assignments/${plain}/start`).set(await asDevice(U.s1))).body.attemptId;
    const res = await request(app).post(`/campus/v1/my/attempts/${started}/snapshots`).set(await asDevice(U.s1)).send({ image: jpeg(2000) });
    expect(res.status).toBe(400);
    await request(app).post(`/campus/v1/my/attempts/${started}/submit`).set(await asDevice(U.s1));
  });

  it('are stored for a test that asks for them, shown to invigilators only', async () => {
    const created = await request(app).post(`/campus/v1/orgs/${ORG_A}/assignments`).set(await as(U.adminA)).send({
      batchId: BATCH_A, testId, title: 'Camera on', publish: true,
      opensAt: new Date(Date.now() - 60_000), closesAt: new Date(Date.now() + 3_600_000),
      proctoring: { maxViolations: 3, webcamSnapshots: true },
    });
    expect(created.status).toBe(201);
    assignment = created.body.id;
    const start = await request(app).post(`/campus/v1/my/assignments/${assignment}/start`).set(await asDevice(U.s1));
    attempt = start.body.attemptId;
    expect((await request(app).get(`/campus/v1/my/attempts/${attempt}`).set(await asDevice(U.s1))).body.proctoring.webcamSnapshots).toBe(true);

    const first = await request(app).post(`/campus/v1/my/attempts/${attempt}/snapshots`).set(await asDevice(U.s1)).send({ image: `data:image/jpeg;base64,${jpeg(3000)}` });
    expect(first.status).toBe(201);
    expect(first.body).toEqual({ saved: true, remaining: 39 });
    // Not a JPEG; too large; too soon after the last one; someone else's attempt.
    expect((await request(app).post(`/campus/v1/my/attempts/${attempt}/snapshots`).set(await asDevice(U.s1))
      .send({ image: Buffer.alloc(2000, 1).toString('base64') })).status).toBe(400);
    expect((await request(app).post(`/campus/v1/my/attempts/${attempt}/snapshots`).set(await asDevice(U.s1)).send({ image: jpeg(46_000) })).status).toBe(413);
    expect((await request(app).post(`/campus/v1/my/attempts/${attempt}/snapshots`).set(await asDevice(U.s1)).send({ image: jpeg(2000) })).status).toBe(429);
    expect((await request(app).post(`/campus/v1/my/attempts/${attempt}/snapshots`).set(await asDevice(U.s2)).send({ image: jpeg(2000) })).status).toBe(404);

    const list = await request(app).get(`/campus/v1/orgs/${ORG_A}/assignments/${assignment}/attempts/${attempt}/snapshots`).set(await as(U.invigA));
    expect(list.status).toBe(200);
    expect(list.body).toHaveLength(1);
    expect(list.body[0].image).toMatch(/^data:image\/jpeg;base64,\/9j\//);
    expect((await request(app).get(`/campus/v1/orgs/${ORG_A}/assignments/${assignment}/attempts/${attempt}/snapshots`).set(await as(U.s1))).status).toBe(403);
    expect((await request(app).get(`/campus/v1/orgs/${ORG_B}/assignments/${assignment}/attempts/${attempt}/snapshots`).set(await as(U.facultyB))).status).not.toBe(200);

    const integrity = await request(app).get(`/campus/v1/orgs/${ORG_A}/assignments/${assignment}/integrity`).set(await as(U.invigA));
    expect(integrity.body.attempts.find((a: { attemptId: string }) => a.attemptId === attempt).snapshots).toBe(1);
  });

  it('notes a refused camera without counting it as a violation', async () => {
    const res = await request(app).post(`/campus/v1/my/attempts/${attempt}/events`).set(await asDevice(U.s1)).send({ type: 'camera_off' });
    expect(res.status).toBe(200);
    expect(res.body.severity).toBe('warning');
    expect(res.body.violationCount).toBe(0);
    await request(app).post(`/campus/v1/my/attempts/${attempt}/submit`).set(await asDevice(U.s1));
    expect((await request(app).post(`/campus/v1/my/attempts/${attempt}/snapshots`).set(await asDevice(U.s1)).send({ image: jpeg(2000) })).status).toBe(400);
  });
});
