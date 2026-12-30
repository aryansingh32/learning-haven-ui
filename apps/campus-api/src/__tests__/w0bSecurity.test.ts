/**
 * Focused W0-B security, race-safety, snapshot-read, and module-gating tests
 * for apps/campus-api against a real migrated Postgres database.
 */
import { SignJWT } from 'jose';
import request from 'supertest';
import { app } from '../app';
import { forgetSessionCache } from '../auth';
import { forgetControls } from '../controls';
import { pool } from '../db';
import { deriveCampusModule, redactLogMeta } from '../logger';
import { gradeCodingAnswers, markAnswer } from '../services/attempts';
import * as judgeModule from '../services/judge';

const SECRET = new TextEncoder().encode(process.env.SUPABASE_JWT_SECRET!);
const ISSUER = 'http://supabase.test/auth/v1';

async function makeToken(sub: string, sessionId?: string) {
  const claims: Record<string, unknown> = { role: 'authenticated' };
  if (sessionId !== undefined) claims.session_id = sessionId;
  return new SignJWT(claims)
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(sub)
    .setIssuer(ISSUER)
    .setAudience('authenticated')
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(SECRET);
}

const as = async (who: string, sessionId?: string) => ({ Authorization: `Bearer ${await makeToken(who, sessionId)}` });
const DEVICE_A = '1'.repeat(64);
const asDevice = async (who: string, device = DEVICE_A) => ({ ...(await as(who)), 'X-Device-Id': device });

const U = {
  owner: 'e0b00000-0000-0000-0000-000000000001',
  admin: 'e0b00000-0000-0000-0000-000000000002',
  hrOnly: 'e0b00000-0000-0000-0000-000000000003', // custom role: members.manage only
  setter: 'e0b00000-0000-0000-0000-000000000004', // custom role: content.create only
  faculty: 'e0b00000-0000-0000-0000-000000000005',
  evaluator: 'e0b00000-0000-0000-0000-000000000006',
  invigilator: 'e0b00000-0000-0000-0000-000000000007',
  s1: 'e0b00000-0000-0000-0000-000000000011',
  s2: 'e0b00000-0000-0000-0000-000000000012',
  sEarly: 'e0b00000-0000-0000-0000-000000000013',
  adminB: 'e0b00000-0000-0000-0000-000000000021',
  platform: 'e0b00000-0000-0000-0000-000000000099',
};

const ORG = 'e0b10000-0000-0000-0000-000000000001';
const ORG_B = 'e0b10000-0000-0000-0000-000000000002';
const BATCH = 'e0b20000-0000-0000-0000-000000000001';
const SCHOOL = 'e0b30000-0000-0000-0000-000000000001';
const DEPT = 'e0b30000-0000-0000-0000-000000000002';

let hrRoleId: string;
let setterRoleId: string;
let recordsRoleId: string;

beforeAll(async () => {
  for (const [name, id] of Object.entries(U)) {
    const email = `${name.toLowerCase()}@w0b.edu`;
    await pool.query(`insert into auth.users (id, email, email_confirmed_at) values ($1, $2, now()) on conflict do nothing`, [id, email]);
    await pool.query(`insert into public.users (id, email, full_name) values ($1, $2, $3) on conflict do nothing`, [id, email, name]);
  }
  await pool.query(`update public.users set role = 'super_admin' where id = $1`, [U.platform]);
  await pool.query(`insert into campus.organizations (id, slug, name) values ($1, 'w0b-college', 'W0B College'), ($2, 'w0b-other', 'W0B Other')`, [ORG, ORG_B]);
  await pool.query(`insert into campus.departments (id, org_id, name, code, kind) values ($1, $2, 'Engineering', 'ENG', 'school')`, [SCHOOL, ORG]);
  await pool.query(`insert into campus.departments (id, org_id, name, code, kind, parent_id) values ($1, $2, 'CS Dept', 'CS', 'department', $3)`, [DEPT, ORG, SCHOOL]);
  await pool.query(`insert into campus.batches (id, org_id, name, department_id) values ($1, $2, 'W0B-2027', $3)`, [BATCH, ORG, DEPT]);

  hrRoleId = (await pool.query<{ id: string }>(
    `insert into campus.custom_roles (org_id, name, permissions) values ($1, 'HR Only', array['members.manage']) returning id`,
    [ORG]
  )).rows[0].id;
  setterRoleId = (await pool.query<{ id: string }>(
    `insert into campus.custom_roles (org_id, name, permissions) values ($1, 'W0B Setter', array['content.create']) returning id`,
    [ORG]
  )).rows[0].id;
  recordsRoleId = (await pool.query<{ id: string }>(
    `insert into campus.custom_roles (org_id, name, permissions) values ($1, 'Records Role', array['records.view', 'members.view']) returning id`,
    [ORG]
  )).rows[0].id;

  await pool.query(
    `insert into campus.org_memberships (org_id, user_id, role, custom_role_id, roll_number, department_id, cgpa, active_backlogs) values
       ($1, $2, 'owner', null, null, null, null, null),
       ($1, $3, 'admin', null, null, null, null, null),
       ($1, $4, 'faculty', $12, null, null, null, null),
       ($1, $5, 'faculty', $13, null, null, null, null),
       ($1, $6, 'faculty', null, null, null, null, null),
       ($1, $7, 'evaluator', null, null, null, null, null),
       ($1, $8, 'invigilator', null, null, null, null, null),
       ($1, $9, 'student', null, '21CS001', $14, 8.5, 0),
       ($1, $10, 'student', null, '21CS002', $14, 7.5, 0),
       ($11, $15, 'admin', null, null, null, null, null)`,
    [ORG, U.owner, U.admin, U.hrOnly, U.setter, U.faculty, U.evaluator, U.invigilator, U.s1, U.s2, ORG_B, hrRoleId, setterRoleId, DEPT, U.adminB]
  );
  await pool.query(
    `insert into campus.batch_members (batch_id, org_id, user_id) values ($1, $2, $3), ($1, $2, $4)`,
    [BATCH, ORG, U.s1, U.s2]
  );
});

afterEach(() => {
  forgetSessionCache();
  forgetControls();
});

afterAll(async () => {
  await pool.end();
});

describe('W0-B auth.ts session revocation', () => {
  const activeSid = '55555555-0000-0000-0000-000000000001';
  const revokedSid = '55555555-0000-0000-0000-000000000002';

  it('rejects revoked sessions from public.user_sessions and keeps tokens without session_id working', async () => {
    await pool.query(`create table if not exists public.user_sessions (id uuid primary key, user_id uuid not null, revoked_at timestamptz)`);
    try {
      await pool.query(
        `insert into public.user_sessions (id, user_id, revoked_at) values ($1, $3, null), ($2, $3, now())
         on conflict (id) do update set revoked_at = excluded.revoked_at`,
        [activeSid, revokedSid, U.s1]
      );
      expect((await request(app).get('/campus/v1/me').set(await as(U.s1))).status).toBe(200);
      expect((await request(app).get('/campus/v1/me').set(await as(U.s1, activeSid))).status).toBe(200);
      expect((await request(app).get('/campus/v1/me').set(await as(U.s1, revokedSid))).status).toBe(401);
      // Cached revoked hit continues failing closed even if the DB row is removed.
      await pool.query(`delete from public.user_sessions where id = $1`, [revokedSid]);
      expect((await request(app).get('/campus/v1/me').set(await as(U.s1, revokedSid))).status).toBe(401);
    } finally {
      await pool.query(`drop table if exists public.user_sessions`);
      forgetSessionCache();
    }
  });

  it('rejects missing/expired/mismatched rows when auth.sessions exists', async () => {
    await pool.query(`create table if not exists auth.sessions (id uuid primary key, user_id uuid not null, not_after timestamptz)`);
    try {
      const expiredSid = '55555555-0000-0000-0000-000000000003';
      await pool.query(
        `insert into auth.sessions (id, user_id, not_after) values
           ($1, $3, now() + interval '1 hour'),
           ($2, $3, now() - interval '5 minutes')
         on conflict (id) do nothing`,
        [activeSid, expiredSid, U.s1]
      );
      expect((await request(app).get('/campus/v1/me').set(await as(U.s1, activeSid))).status).toBe(200);
      // Mismatched user_id on a valid session row must be rejected.
      expect((await request(app).get('/campus/v1/me').set(await as(U.s2, activeSid))).status).toBe(401);
      forgetSessionCache();
      // Real expired row (not_after < now()) must be rejected.
      expect((await request(app).get('/campus/v1/me').set(await as(U.s1, expiredSid))).status).toBe(401);
      expect((await request(app).get('/campus/v1/me').set(await as(U.s1, revokedSid))).status).toBe(401);
      await pool.query(`delete from auth.sessions where id = $1`, [activeSid]);
      expect((await request(app).get('/campus/v1/me').set(await as(U.s1, activeSid))).status).toBe(401);
    } finally {
      await pool.query(`drop table if exists auth.sessions`);
      forgetSessionCache();
    }
  });

  it('rejects malformed session_id claims with 401 and fails closed with 503 on PG 42501', async () => {
    expect((await request(app).get('/campus/v1/me').set(await as(U.s1, 'not-a-uuid'))).status).toBe(401);
    expect((await request(app).get('/campus/v1/me').set(await as(U.s1, ''))).status).toBe(401);

    const spy = jest.spyOn(pool, 'query').mockImplementationOnce(async () => {
      throw Object.assign(new Error('permission denied for table user_sessions'), { code: '42501' });
    });
    try {
      const res = await request(app).get('/campus/v1/me').set(await as(U.s1, activeSid));
      expect(res.status).toBe(503);
    } finally {
      spy.mockRestore();
    }
  });
});

describe('W0-B org.ts authorization, batch guards, and audit attribution', () => {
  it('blocks custom-role self-escalation on PATCH /members/:memberId and skips self on bulk', async () => {
    const selfPatch = await request(app)
      .patch(`/campus/v1/orgs/${ORG}/members/${U.hrOnly}`)
      .set(await as(U.hrOnly))
      .send({ customRoleId: null });
    expect(selfPatch.status).toBe(400);

    const selfAssign = await request(app)
      .patch(`/campus/v1/orgs/${ORG}/members/${U.admin}`)
      .set(await as(U.admin))
      .send({ customRoleId: hrRoleId });
    expect(selfAssign.status).toBe(400);

    const bulkSelf = await request(app)
      .post(`/campus/v1/orgs/${ORG}/members/bulk`)
      .set(await as(U.admin))
      .send({ action: 'customRole', userIds: [U.admin], customRoleId: hrRoleId });
    expect(bulkSelf.status).toBe(200);
    expect(bulkSelf.body).toEqual({ changed: 0, skipped: 1 });
  });

  it('enforces permission ceiling on POST /roles, PATCH /roles/:id, and customRole assignment', async () => {
    const createEsc = await request(app)
      .post(`/campus/v1/orgs/${ORG}/roles`)
      .set(await as(U.hrOnly))
      .send({ name: 'Escalated', permissions: ['members.manage', 'records.view'] });
    expect(createEsc.status).toBe(403);

    const patchEsc = await request(app)
      .patch(`/campus/v1/orgs/${ORG}/roles/${hrRoleId}`)
      .set(await as(U.hrOnly))
      .send({ permissions: ['members.manage', 'records.view'] });
    expect(patchEsc.status).toBe(403);

    const assignEsc = await request(app)
      .patch(`/campus/v1/orgs/${ORG}/members/${U.invigilator}`)
      .set(await as(U.hrOnly))
      .send({ customRoleId: recordsRoleId });
    expect(assignEsc.status).toBe(403);

    const bulkEsc = await request(app)
      .post(`/campus/v1/orgs/${ORG}/members/bulk`)
      .set(await as(U.hrOnly))
      .send({ action: 'customRole', userIds: [U.invigilator], customRoleId: recordsRoleId });
    expect(bulkEsc.status).toBe(403);

    const okCreate = await request(app)
      .post(`/campus/v1/orgs/${ORG}/roles`)
      .set(await as(U.owner))
      .send({ name: 'Owner Created', permissions: ['records.view', 'assessments.grade'] });
    expect(okCreate.status).toBe(201);

    // Restricted admin (base role admin, custom role members.manage only) cannot delete own custom role or clear it on another admin.
    const restrictedAdminId = 'e0b00000-0000-0000-0000-000000000031';
    const otherRestrictedAdminId = 'e0b00000-0000-0000-0000-000000000032';
    await pool.query(`insert into auth.users (id, email, email_confirmed_at) values ($1, 'ra1@w0b.edu', now()), ($2, 'ra2@w0b.edu', now()) on conflict do nothing`, [restrictedAdminId, otherRestrictedAdminId]);
    await pool.query(`insert into public.users (id, email, full_name) values ($1, 'ra1@w0b.edu', 'RA1'), ($2, 'ra2@w0b.edu', 'RA2') on conflict do nothing`, [restrictedAdminId, otherRestrictedAdminId]);
    await pool.query(
      `insert into campus.org_memberships (org_id, user_id, role, custom_role_id) values ($1, $2, 'admin', $4), ($1, $3, 'admin', $4) on conflict do nothing`,
      [ORG, restrictedAdminId, otherRestrictedAdminId, hrRoleId]
    );
    expect((await request(app).delete(`/campus/v1/orgs/${ORG}/roles/${hrRoleId}`).set(await as(restrictedAdminId))).status).toBe(400);
    // Even a different custom role held by an admin cannot be deleted by members.manage-only caller.
    const otherHrRoleId = (await pool.query<{ id: string }>(
      `insert into campus.custom_roles (org_id, name, permissions) values ($1, 'HR Copy', array['members.manage']) returning id`,
      [ORG]
    )).rows[0].id;
    await pool.query(`update campus.org_memberships set custom_role_id = $3 where org_id = $1 and user_id = $2`, [ORG, otherRestrictedAdminId, otherHrRoleId]);
    expect((await request(app).delete(`/campus/v1/orgs/${ORG}/roles/${otherHrRoleId}`).set(await as(restrictedAdminId))).status).toBe(403);
    // Cannot promote someone to base role 'admin' without holding admin's permissions.
    expect((await request(app).patch(`/campus/v1/orgs/${ORG}/members/${U.invigilator}`).set(await as(U.hrOnly)).send({ role: 'admin' })).status).toBe(403);
    expect((await request(app).post(`/campus/v1/orgs/${ORG}/members/bulk`).set(await as(U.hrOnly)).send({ action: 'role', userIds: [U.invigilator], role: 'admin' })).status).toBe(403);
    // Cannot clear customRoleId: null on a higher-base-role member (restores admin permissions).
    expect((await request(app).patch(`/campus/v1/orgs/${ORG}/members/${otherRestrictedAdminId}`).set(await as(U.hrOnly)).send({ customRoleId: null })).status).toBe(403);
    expect((await request(app).post(`/campus/v1/orgs/${ORG}/members/bulk`).set(await as(U.hrOnly)).send({ action: 'customRole', userIds: [otherRestrictedAdminId], customRoleId: null })).status).toBe(403);
  });

  it('requires records.view to update academic record fields on PATCH /members/:memberId', async () => {
    const denied = await request(app)
      .patch(`/campus/v1/orgs/${ORG}/members/${U.s1}`)
      .set(await as(U.hrOnly))
      .send({ record: { cgpa: 9.8 } });
    expect(denied.status).toBe(403);

    const allowed = await request(app)
      .patch(`/campus/v1/orgs/${ORG}/members/${U.s1}`)
      .set(await as(U.admin))
      .send({ record: { cgpa: 9.1 } });
    expect(allowed.status).toBe(200);
  });

  it('restricts POST /batches/:batchId/members to student memberships only', async () => {
    const nonStudent = await request(app)
      .post(`/campus/v1/orgs/${ORG}/batches/${BATCH}/members`)
      .set(await as(U.admin))
      .send({ userIds: [U.faculty] });
    expect(nonStudent.status).toBe(200);
    expect(nonStudent.body.added).toBe(0);

    const check = await pool.query(`select 1 from campus.batch_members where batch_id = $1 and user_id = $2`, [BATCH, U.faculty]);
    expect(check.rowCount).toBe(0);
  });

  it('attributes actor_id in campus.audit_log when PATCH /settings updates college defaults', async () => {
    const res = await request(app)
      .patch(`/campus/v1/orgs/${ORG}/settings`)
      .set(await as(U.admin))
      .send({ maxAttempts: 3 });
    expect(res.status).toBe(200);

    const { rows } = await pool.query<{ actor_id: string | null; action: string; entity: string }>(
      `select actor_id, action, entity from campus.audit_log
        where org_id = $1 and entity = 'organizations' and action = 'update'
        order by id desc limit 1`,
      [ORG]
    );
    expect(rows[0]).toEqual({ actor_id: U.admin, action: 'update', entity: 'organizations' });
  });
});

describe('W0-B tests.ts permissions, copy guard, and CSV extra columns', () => {
  it('allows content.create-only Question setter on GET /tests and GET /tests/:testId', async () => {
    const created = await request(app)
      .post(`/campus/v1/orgs/${ORG}/tests`)
      .set(await as(U.setter))
      .send({ title: 'Setter Bank Test', durationMinutes: 15 });
    expect(created.status).toBe(201);

    const list = await request(app).get(`/campus/v1/orgs/${ORG}/tests`).set(await as(U.setter));
    expect(list.status).toBe(200);
    expect(list.body.some((t: { id: string }) => t.id === created.body.id)).toBe(true);

    const detail = await request(app).get(`/campus/v1/orgs/${ORG}/tests/${created.body.id}`).set(await as(U.setter));
    expect(detail.status).toBe(200);
  });

  it('refuses copying an unpublished shared test and allows copying a published one', async () => {
    const draft = (await request(app).post(`/campus/v1/orgs/${ORG}/tests`).set(await as(U.faculty))
      .send({ title: 'Unpublished Share', durationMinutes: 20 })).body.id;
    await request(app).post(`/campus/v1/orgs/${ORG}/tests/${draft}/questions`).set(await as(U.faculty))
      .send({ type: 'nat', body: '1+1?', natAnswer: 2 });
    await request(app).post(`/campus/v1/orgs/${ORG}/tests/${draft}/shares`).set(await as(U.faculty)).send({ slug: 'w0b-other' });

    const refused = await request(app).post(`/campus/v1/orgs/${ORG_B}/tests/${draft}/copy`).set(await as(U.adminB));
    expect(refused.status).toBe(404);

    await request(app).patch(`/campus/v1/orgs/${ORG}/tests/${draft}`).set(await as(U.faculty)).send({ published: true });
    // Suspended/inactive owner org blocks copying shared test.
    await pool.query(`update campus.organizations set status = 'suspended' where id = $1`, [ORG]);
    try {
      const suspendedCopy = await request(app).post(`/campus/v1/orgs/${ORG_B}/tests/${draft}/copy`).set(await as(U.adminB));
      expect(suspendedCopy.status).toBe(404);
    } finally {
      await pool.query(`update campus.organizations set status = 'active' where id = $1`, [ORG]);
    }
    const copied = await request(app).post(`/campus/v1/orgs/${ORG_B}/tests/${draft}/copy`).set(await as(U.adminB));
    expect(copied.status).toBe(201);
  });

  it('imports caseSensitive (fib) and maxWords (descriptive) from CSV and rejects invalid values', async () => {
    const tid = (await request(app).post(`/campus/v1/orgs/${ORG}/tests`).set(await as(U.faculty))
      .send({ title: 'CSV Extras', durationMinutes: 20 })).body.id;
    const csv = [
      'Type,Question,Answer,Marks,Case Sensitive,Max Words',
      'fib,Formula for water is ___.,H2O,2,true,',
      'descriptive,Explain TCP.,Mention handshake,5,,120',
    ].join('\n');

    const preview = await request(app).post(`/campus/v1/orgs/${ORG}/tests/${tid}/questions/import/preview`).set(await as(U.faculty)).send({ csv });
    expect(preview.status).toBe(200);
    expect(preview.body.errors).toEqual([]);
    expect(preview.body.sample[0].caseSensitive).toBe(true);
    expect(preview.body.sample[1].maxWords).toBe(120);

    const imp = await request(app).post(`/campus/v1/orgs/${ORG}/tests/${tid}/questions/import`).set(await as(U.faculty)).send({ csv });
    expect(imp.status).toBe(201);
    const detail = (await request(app).get(`/campus/v1/orgs/${ORG}/tests/${tid}`).set(await as(U.faculty))).body;
    expect(detail.questions.find((q: { type: string }) => q.type === 'fib').caseSensitive).toBe(true);
    expect(detail.questions.find((q: { type: string }) => q.type === 'descriptive').maxWords).toBe(120);

    const bad = await request(app).post(`/campus/v1/orgs/${ORG}/tests/${tid}/questions/import`).set(await as(U.faculty)).send({
      csv: 'Type,Question,Answer,Case Sensitive,Max Words\nfib,Q?,A,maybe,99999\n',
    });
    expect(bad.status).toBe(400);
    expect(bad.body.details).toHaveLength(2);
  });
});

describe('W0-B drives.ts sub-unit eligibility', () => {
  it('expands school departmentIds to child departments via withSubUnits()', async () => {
    const drive = await request(app).post(`/campus/v1/orgs/${ORG}/drives`).set(await as(U.admin)).send({
      company: 'SubUnit Corp',
      roleTitle: 'Engineer',
      batchIds: [BATCH],
      eligibility: { departmentIds: [SCHOOL] },
      open: true,
    });
    expect(drive.status).toBe(201);
    const stored = (await pool.query<{ eligibility: { departmentIds: string[] } }>(
      `select eligibility from campus.placement_drives where id = $1`, [drive.body.id]
    )).rows[0];
    expect(stored.eligibility.departmentIds.sort()).toEqual([SCHOOL, DEPT].sort());

    const students = await request(app).get(`/campus/v1/orgs/${ORG}/drives/${drive.body.id}/students`).set(await as(U.admin));
    expect(students.body.rows.filter((r: { eligible: boolean }) => r.eligible).map((r: { userId: string }) => r.userId).sort())
      .toEqual([U.s1, U.s2].sort());

    // PATCH /drives/:driveId also expands school departmentIds via withSubUnits().
    const cleared = await request(app).patch(`/campus/v1/orgs/${ORG}/drives/${drive.body.id}`).set(await as(U.admin)).send({
      eligibility: {},
    });
    expect(cleared.status).toBe(200);
    const patched = await request(app).patch(`/campus/v1/orgs/${ORG}/drives/${drive.body.id}`).set(await as(U.admin)).send({
      eligibility: { departmentIds: [SCHOOL] },
    });
    expect(patched.status).toBe(200);
    const afterPatch = (await pool.query<{ eligibility: { departmentIds: string[] } }>(
      `select eligibility from campus.placement_drives where id = $1`, [drive.body.id]
    )).rows[0];
    expect(afterPatch.eligibility.departmentIds.sort()).toEqual([SCHOOL, DEPT].sort());
  });
});

describe('W0-B proctoring, device binding, consent, paper versions, and atomic extend', () => {
  let tid: string;
  let proctoredAid: string;
  let openAid: string;

  beforeAll(async () => {
    tid = (await request(app).post(`/campus/v1/orgs/${ORG}/tests`).set(await as(U.faculty))
      .send({ title: 'Proctored W0B', durationMinutes: 30 })).body.id;
    await request(app).post(`/campus/v1/orgs/${ORG}/tests/${tid}/questions`).set(await as(U.faculty))
      .send({ type: 'nat', body: '2+2?', natAnswer: 4, marks: 2 });
    await request(app).patch(`/campus/v1/orgs/${ORG}/tests/${tid}`).set(await as(U.faculty)).send({ published: true });

    proctoredAid = (await request(app).post(`/campus/v1/orgs/${ORG}/assignments`).set(await as(U.admin)).send({
      batchId: BATCH, testId: tid, title: 'Proctored W0B', publish: true,
      opensAt: new Date(Date.now() - 60_000), closesAt: new Date(Date.now() + 3_600_000),
      proctoring: { enabled: true, webcamSnapshots: true, maxViolations: 5 },
    })).body.id;
    openAid = (await request(app).post(`/campus/v1/orgs/${ORG}/assignments`).set(await as(U.admin)).send({
      batchId: BATCH, testId: tid, title: 'Open W0B', publish: true,
      opensAt: new Date(Date.now() - 60_000), closesAt: new Date(Date.now() + 3_600_000),
      proctoring: { enabled: false },
    })).body.id;
  });

  it('rejects missing X-Device-Id on proctored exams while allowing non-proctored calls', async () => {
    expect((await request(app).post(`/campus/v1/my/assignments/${proctoredAid}/start`).set(await as(U.s1))).status).toBe(400);

    const started = await request(app)
      .post(`/campus/v1/my/assignments/${proctoredAid}/start`)
      .set(await asDevice(U.s1))
      .send({ consent: { rules: ['Fullscreen'], webcam: false } });
    expect(started.status).toBe(201);
    const aid = started.body.attemptId;

    expect((await request(app).get(`/campus/v1/my/attempts/${aid}`).set(await as(U.s1))).status).toBe(400);
    expect((await request(app).post(`/campus/v1/my/attempts/${aid}/heartbeat`).set(await as(U.s1))).status).toBe(400);
    expect((await request(app).post(`/campus/v1/my/attempts/${aid}/submit`).set(await as(U.s1))).status).toBe(400);

    // Preserves consent.webcam = false and refuses snapshots accordingly.
    expect(started.body.consent).toMatchObject({ rules: ['Fullscreen'], webcam: false });
    const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(1000, 1)]).toString('base64');
    expect((await request(app).post(`/campus/v1/my/attempts/${aid}/snapshots`).set(await asDevice(U.s1)).send({ image: jpeg })).status).toBe(400);

    // Atomic extend: normal call writes both adjustment and audit_log.
    const ext = await request(app).post(`/campus/v1/orgs/${ORG}/assignments/${proctoredAid}/attempts/${aid}/extend`)
      .set(await as(U.invigilator)).send({ minutes: 5, reason: 'Lab restart' });
    expect(ext.status).toBe(200);
    const auditCnt = (await pool.query<{ n: number }>(
      `select count(*)::int as n from campus.audit_log where org_id = $1 and entity = 'assignments' and entity_id = $2 and changes->>'attemptId' = $3`,
      [ORG, proctoredAid, aid]
    )).rows[0].n;
    expect(auditCnt).toBe(1);

    // Atomic rollback if audit_log insert fails.
    const beforeExp = (await pool.query<{ expires_at: Date }>(`select expires_at from public.test_attempts where id = $1`, [aid])).rows[0].expires_at;
    await pool.query(`
      create function campus.fail_extend_audit() returns trigger language plpgsql as $$
      begin
        if new.entity = 'assignments' and new.summary like 'Extended attempt%' then
          raise exception 'simulated audit failure';
        end if;
        return new;
      end $$;
      create trigger trg_fail_extend_audit before insert on campus.audit_log
        for each row execute function campus.fail_extend_audit();
    `);
    try {
      const failRes = await request(app).post(`/campus/v1/orgs/${ORG}/assignments/${proctoredAid}/attempts/${aid}/extend`)
        .set(await as(U.invigilator)).send({ minutes: 10, reason: 'Should roll back' });
      expect(failRes.status).toBe(500);
      const afterExp = (await pool.query<{ expires_at: Date }>(`select expires_at from public.test_attempts where id = $1`, [aid])).rows[0].expires_at;
      expect(afterExp.getTime()).toBe(beforeExp.getTime());
    } finally {
      await pool.query(`drop trigger if exists trg_fail_extend_audit on campus.audit_log; drop function if exists campus.fail_extend_audit();`);
    }

    const done = await request(app).post(`/campus/v1/my/attempts/${aid}/submit`).set(await asDevice(U.s1));
    expect(done.status).toBe(200);
    expect(done.body.receipt).toEqual(expect.objectContaining({
      code: expect.stringMatching(/^FC-/),
      sha256: expect.stringMatching(/^[0-9a-f]{64}$/),
      totalQuestions: 1,
    }));

    // Non-proctored exam continues working without X-Device-Id.
    const openStart = await request(app).post(`/campus/v1/my/assignments/${openAid}/start`).set(await as(U.s1));
    expect(openStart.status).toBe(201);
    const openDone = await request(app).post(`/campus/v1/my/attempts/${openStart.body.attemptId}/submit`).set(await as(U.s1));
    expect(openDone.status).toBe(200);
  });

  it('keeps paper_versions stable if roster changes mid-exam', async () => {
    const pvAid = (await request(app).post(`/campus/v1/orgs/${ORG}/assignments`).set(await as(U.admin)).send({
      batchId: BATCH, testId: tid, title: 'Stable Paper Versions', publish: true, paperVersions: 2, maxAttempts: 2,
      opensAt: new Date(Date.now() - 60_000), closesAt: new Date(Date.now() + 3_600_000),
      proctoring: { enabled: false },
    })).body.id;

    const s1First = (await request(app).post(`/campus/v1/my/assignments/${pvAid}/start`).set(await as(U.s1))).body;
    await request(app).post(`/campus/v1/my/attempts/${s1First.attemptId}/submit`).set(await as(U.s1));

    // Insert a student with an earlier roll number mid-exam.
    await pool.query(
      `insert into campus.org_memberships (org_id, user_id, role, roll_number, department_id) values ($1, $2, 'student', '21CS000', $3) on conflict do nothing`,
      [ORG, U.sEarly, DEPT]
    );
    await pool.query(`insert into campus.batch_members (batch_id, org_id, user_id) values ($1, $2, $3) on conflict do nothing`, [BATCH, ORG, U.sEarly]);

    const s1Second = (await request(app).post(`/campus/v1/my/assignments/${pvAid}/start`).set(await as(U.s1))).body;
    const s2First = (await request(app).post(`/campus/v1/my/assignments/${pvAid}/start`).set(await as(U.s2))).body;
    expect(s1Second.paperVersion).toBe(s1First.paperVersion);
    expect([s1First.paperVersion, s2First.paperVersion].sort()).toEqual(['A', 'B']);
  });
});

describe('W0-B blind marking, notifyFeedback gating, snapshots, regrade, and concurrent judge merge', () => {
  let mixedTestId: string;
  let fibQ: string;
  let essayQ: string;
  let codingQ: string;
  let aid: string;
  let att1: string;
  let att2: string;

  beforeAll(async () => {
    mixedTestId = (await request(app).post(`/campus/v1/orgs/${ORG}/tests`).set(await as(U.faculty))
      .send({ title: 'Evaluation W0B', durationMinutes: 30 })).body.id;
    fibQ = (await request(app).post(`/campus/v1/orgs/${ORG}/tests/${mixedTestId}/questions`).set(await as(U.faculty)).send({
      type: 'fib', body: 'Original FIB prompt', acceptedAnswers: ['NaCl'], caseSensitive: true, marks: 2, tags: ['chem'],
    })).body.id;
    essayQ = (await request(app).post(`/campus/v1/orgs/${ORG}/tests/${mixedTestId}/questions`).set(await as(U.faculty)).send({
      type: 'descriptive', body: 'Original Essay prompt', rubric: 'Original rubric', marks: 5, tags: ['essay'],
    })).body.id;
    codingQ = (await request(app).post(`/campus/v1/orgs/${ORG}/tests/${mixedTestId}/questions`).set(await as(U.faculty)).send({
      type: 'coding', body: 'Return x*2', marks: 4,
      starterCode: { python: 'class Solution:\n    def f(self, x):\n        pass\n' },
      tests: [{ input: 'x = 2', expected: '4', isSample: true }, { input: 'x = 3', expected: '6' }],
    })).body.id;
    await request(app).patch(`/campus/v1/orgs/${ORG}/tests/${mixedTestId}`).set(await as(U.faculty)).send({ published: true });

    aid = (await request(app).post(`/campus/v1/orgs/${ORG}/assignments`).set(await as(U.admin)).send({
      batchId: BATCH, testId: mixedTestId, title: 'Evaluation W0B', publish: true, resultRelease: 'manual',
      opensAt: new Date(Date.now() - 60_000), closesAt: new Date(Date.now() + 3_600_000),
      proctoring: { enabled: false },
    })).body.id;

    const st1 = (await request(app).post(`/campus/v1/my/assignments/${aid}/start`).set(await as(U.s1))).body;
    att1 = st1.attemptId;
    await request(app).put(`/campus/v1/my/attempts/${att1}/answers/${fibQ}`).set(await as(U.s1)).send({ textValue: 'NaCl' });
    await request(app).put(`/campus/v1/my/attempts/${att1}/answers/${essayQ}`).set(await as(U.s1)).send({ textValue: 'Answer one' });
    await request(app).put(`/campus/v1/my/attempts/${att1}/answers/${codingQ}`).set(await as(U.s1))
      .send({ code: 'class Solution:\n    def f(self, x):\n        return x*2\n', language: 'python' });
    await request(app).post(`/campus/v1/my/attempts/${att1}/submit`).set(await as(U.s1));

    const st2 = (await request(app).post(`/campus/v1/my/assignments/${aid}/start`).set(await as(U.s2))).body;
    att2 = st2.attemptId;
    await request(app).put(`/campus/v1/my/attempts/${att2}/answers/${fibQ}`).set(await as(U.s2)).send({ textValue: 'nacl' });
    await request(app).put(`/campus/v1/my/attempts/${att2}/answers/${essayQ}`).set(await as(U.s2)).send({ textValue: 'Answer two' });
    await request(app).post(`/campus/v1/my/attempts/${att2}/submit`).set(await as(U.s2));

    // Mutate live questions AFTER submission to prove marking + analytics read S1 snapshots.
    await pool.query(
      `update public.testseries_questions set body = 'MUTATED FIB', text_answers = '["WRONG"]'::jsonb, tags = array['mutated'], marks = 99 where id = $1`,
      [fibQ]
    );
    await pool.query(
      `update public.testseries_questions set body = 'MUTATED ESSAY', rubric = 'MUTATED RUBRIC', marks = 88 where id = $1`,
      [essayQ]
    );
  });

  it('hides real attemptIds and submission order in blind marking, resolves blind tokens on writes, and gates notifyFeedback', async () => {
    const blind = await request(app).get(`/campus/v1/orgs/${ORG}/assignments/${aid}/marking?blind=1`).set(await as(U.evaluator));
    expect(blind.status).toBe(200);
    const json = JSON.stringify(blind.body);
    expect(json).not.toContain(att1);
    expect(json).not.toContain(att2);
    expect(blind.body.scripts.map((s: { attemptId: string }) => s.attemptId)).toEqual(
      [...blind.body.scripts.map((s: { attemptId: string }) => s.attemptId)].sort()
    );
    // Snapshot values preserved (not mutated live rows).
    const fib = blind.body.questions.find((q: { id: string }) => q.id === fibQ);
    expect(fib.body).toBe('Original FIB prompt');
    expect(fib.marks).toBe(2);
    const essay = blind.body.questions.find((q: { id: string }) => q.id === essayQ);
    expect(essay.body).toBe('Original Essay prompt');
    expect(essay.rubric).toBe('Original rubric');

    const ans1 = essay.answers.find((a: { text: string }) => a.text === 'Answer one');
    expect(ans1.attemptId).toMatch(/^blind_[0-9a-f]{24}$/);

    // Mark via blind token before results are released -> NO feedback notification created.
    const markRes = await request(app)
      .put(`/campus/v1/orgs/${ORG}/assignments/${aid}/attempts/${ans1.attemptId}/marks`)
      .set(await as(U.evaluator))
      .send({ questionId: essayQ, marks: 4, feedback: 'Solid!' });
    expect(markRes.status).toBe(200);

    const preNotif = await pool.query(`select 1 from public.notifications where user_id = $1 and kind = 'feedback'`, [U.s1]);
    expect(preNotif.rowCount).toBe(0);

    // Release results, then update feedback via blind token -> feedback notification fires.
    await request(app).patch(`/campus/v1/orgs/${ORG}/assignments/${aid}`).set(await as(U.faculty)).send({ releaseResults: true });
    const fbRes = await request(app)
      .put(`/campus/v1/orgs/${ORG}/assignments/${aid}/attempts/${ans1.attemptId}/feedback`)
      .set(await as(U.evaluator))
      .send({ feedback: 'Well done' });
    expect(fbRes.status).toBe(200);
    const postNotif = await pool.query(`select 1 from public.notifications where user_id = $1 and kind = 'feedback'`, [U.s1]);
    expect(postNotif.rowCount).toBeGreaterThanOrEqual(1);
  });

  it('reads S1 immutable snapshots in analytics endpoints', async () => {
    const itemAnalysis = await request(app).get(`/campus/v1/orgs/${ORG}/analytics/assignments/${aid}`).set(await as(U.faculty));
    expect(itemAnalysis.status).toBe(200);
    const fib = itemAnalysis.body.questions.find((q: { questionId: string }) => q.questionId === fibQ);
    expect(fib.body).toBe('Original FIB prompt');
    expect(fib.tags).toEqual(['chem']);
    expect(fib.correct).toBe(1);

    const studentReport = await request(app).get(`/campus/v1/orgs/${ORG}/analytics/students/${U.s1}`).set(await as(U.faculty));
    expect(studentReport.status).toBe(200);
    expect(studentReport.body.topics.map((t: { tag: string }) => t.tag)).toContain('chem');
    expect(studentReport.body.topics.map((t: { tag: string }) => t.tag)).not.toContain('mutated');
  });

  it('allows evaluator on POST /regrade and writes an audit_log entry', async () => {
    await pool.query(
      `update public.test_attempts
          set answers = (select jsonb_agg(case when a->>'question_id' = $2 then a || '{"grading":"pending","tests_passed":null,"tests_total":null}' else a end)
                           from jsonb_array_elements(answers) a)
        where id = $1`,
      [att1, codingQ]
    );
    const regrade = await request(app).post(`/campus/v1/orgs/${ORG}/assignments/${aid}/regrade`).set(await as(U.evaluator)).send({});
    expect(regrade.status).toBe(200);
    expect(regrade.body).toMatchObject({ attempts: 1, judged: 1, pending: 0 });

    const { rows } = await pool.query<{ actor_id: string; entity: string; changes: Record<string, unknown> }>(
      `select actor_id, entity, changes from campus.audit_log
        where org_id = $1 and entity = 'assignments' and entity_id = $2 and summary like 'Regraded coding%'
        order by id desc limit 1`,
      [ORG, aid]
    );
    expect(rows[0]).toMatchObject({
      actor_id: U.evaluator,
      entity: 'assignments',
      changes: expect.objectContaining({ judged: 1, pending: 0 }),
    });
  });

  it('merges only coding verdict fields in gradeCodingAnswers without overwriting concurrent markAnswer edits', async () => {
    await pool.query(
      `update public.test_attempts
          set answers = (select jsonb_agg(case when a->>'question_id' = $2 then a || '{"grading":"pending","tests_passed":null,"tests_total":null}' else a end)
                           from jsonb_array_elements(answers) a)
        where id = $1`,
      [att1, codingQ]
    );

    let judgeEntered!: () => void;
    let releaseJudge!: () => void;
    const enteredPromise = new Promise<void>((resolve) => { judgeEntered = resolve; });
    const releasePromise = new Promise<void>((resolve) => { releaseJudge = resolve; });

    const spy = jest.spyOn(judgeModule, 'judgeCode').mockImplementation(async () => {
      judgeEntered();
      await releasePromise;
      return { passed: 2, total: 2, verdict: 'Accepted', tests: [], timeMs: 1 };
    });

    try {
      const gradingPromise = gradeCodingAnswers(att1, false);
      await enteredPromise;

      // Concurrent evaluator edit while Judge0 is executing outside DB lock.
      await markAnswer(att1, essayQ, { marks: 5, feedback: 'Concurrent essay mark' }, { orgId: ORG, actorId: U.evaluator });
      await markAnswer(att1, codingQ, { feedback: 'Nice algorithm!' }, { orgId: ORG, actorId: U.evaluator });

      releaseJudge();
      const graded = await gradingPromise;
      expect(graded).toEqual({ judged: 1, pending: 0 });

      const { rows } = await pool.query<{ score: string; answers: Array<Record<string, unknown>> }>(
        `select score, answers from public.test_attempts where id = $1`,
        [att1]
      );
      const essayAns = rows[0].answers.find((a) => a.question_id === essayQ);
      const codeAns = rows[0].answers.find((a) => a.question_id === codingQ);
      expect(essayAns).toMatchObject({ manual_marks: 5, feedback: 'Concurrent essay mark' });
      expect(codeAns).toMatchObject({ grading: 'judged', tests_passed: 2, tests_total: 2, feedback: 'Nice algorithm!' });
      // fib (2) + essay (5) + coding (4) = 11
      expect(Number(rows[0].score)).toBe(11);
    } finally {
      spy.mockRestore();
    }
  });
});

describe('W0-B requireOrgModule gating per route on assignments.ts', () => {
  const dummyId = 'e0b90000-0000-0000-0000-000000000001';
  const dummyAttempt = 'e0b90000-0000-0000-0000-000000000002';

  async function setModule(moduleId: string, enabled: boolean) {
    await pool.query(
      `insert into campus.org_module_settings (org_id, module_id, enabled) values ($1, $2, $3)
       on conflict (org_id, module_id) do update set enabled = excluded.enabled`,
      [ORG, moduleId, enabled]
    );
    forgetControls();
  }

  afterAll(async () => {
    await pool.query(`delete from campus.org_module_settings where org_id = $1`, [ORG]);
    forgetControls();
  });

  it('gates exam-builder, proctoring, evaluation, and exam-ops routes independently', async () => {
    await setModule('exam-builder', false);
    expect((await request(app).post(`/campus/v1/orgs/${ORG}/assignments`).set(await as(U.faculty)).send({})).status).toBe(503);
    expect((await request(app).patch(`/campus/v1/orgs/${ORG}/assignments/${dummyId}`).set(await as(U.faculty)).send({})).status).toBe(503);
    await setModule('exam-builder', true);

    await setModule('proctoring', false);
    expect((await request(app).get(`/campus/v1/orgs/${ORG}/assignments/${dummyId}/live`).set(await as(U.invigilator))).status).toBe(503);
    expect((await request(app).get(`/campus/v1/orgs/${ORG}/assignments/${dummyId}/integrity`).set(await as(U.invigilator))).status).toBe(503);
    expect((await request(app).get(`/campus/v1/orgs/${ORG}/assignments/${dummyId}/attempts/${dummyAttempt}/events`).set(await as(U.faculty))).status).toBe(503);
    expect((await request(app).get(`/campus/v1/orgs/${ORG}/assignments/${dummyId}/attempts/${dummyAttempt}/snapshots`).set(await as(U.invigilator))).status).toBe(503);
    expect((await request(app).get(`/campus/v1/orgs/${ORG}/assignments/${dummyId}/attempts/${dummyAttempt}/timeline`).set(await as(U.invigilator))).status).toBe(503);
    expect((await request(app).post(`/campus/v1/orgs/${ORG}/assignments/${dummyId}/attempts/${dummyAttempt}/reviews`).set(await as(U.invigilator)).send({ outcome: 'no_issue' })).status).toBe(503);
    expect((await request(app).post(`/campus/v1/orgs/${ORG}/assignments/${dummyId}/attempts/${dummyAttempt}/force-submit`).set(await as(U.invigilator)).send({ reason: 'stop' })).status).toBe(503);
    await setModule('proctoring', true);

    await setModule('evaluation', false);
    expect((await request(app).post(`/campus/v1/orgs/${ORG}/assignments/${dummyId}/regrade`).set(await as(U.evaluator)).send({})).status).toBe(503);
    expect((await request(app).get(`/campus/v1/orgs/${ORG}/assignments/${dummyId}/marking`).set(await as(U.evaluator))).status).toBe(503);
    expect((await request(app).put(`/campus/v1/orgs/${ORG}/assignments/${dummyId}/attempts/${dummyAttempt}/marks`).set(await as(U.evaluator)).send({})).status).toBe(503);
    expect((await request(app).put(`/campus/v1/orgs/${ORG}/assignments/${dummyId}/attempts/${dummyAttempt}/feedback`).set(await as(U.evaluator)).send({})).status).toBe(503);
    await setModule('evaluation', true);

    await setModule('exam-ops', false);
    expect((await request(app).get(`/campus/v1/orgs/${ORG}/assignments/${dummyId}/accommodations`).set(await as(U.faculty))).status).toBe(503);
    expect((await request(app).put(`/campus/v1/orgs/${ORG}/assignments/${dummyId}/accommodations/${U.s1}`).set(await as(U.faculty)).send({})).status).toBe(503);
    expect((await request(app).delete(`/campus/v1/orgs/${ORG}/assignments/${dummyId}/accommodations/${U.s1}`).set(await as(U.faculty))).status).toBe(503);
    expect((await request(app).post(`/campus/v1/orgs/${ORG}/assignments/${dummyId}/attempts/${dummyAttempt}/extend`).set(await as(U.invigilator)).send({})).status).toBe(503);
    await setModule('exam-ops', true);
  });

  it('never blocks running student exam delivery when optional modules are disabled', async () => {
    for (const m of ['exam-builder', 'proctoring', 'evaluation', 'exam-ops']) {
      await setModule(m, false);
    }
    const mine = await request(app).get('/campus/v1/my/assignments').set(await as(U.s1));
    expect(mine.status).toBe(200);
  });

  it('redacts credentials and connection URLs in structured logger metadata and derives module names', () => {
    const clean = redactLogMeta({
      ownerPassword: 'SecretPassword#123',
      authorization: 'Bearer eyJhbGciOiJIUzI1NiJ9.payload.sig',
      dbUrl: 'postgresql://postgres:supersecret@db.host:5432/postgres',
      nested: { token: 're_live_1234567890abcd', ok: 'visible' },
    }) as Record<string, any>;
    expect(clean.ownerPassword).toBe('[REDACTED]');
    expect(clean.authorization).toBe('[REDACTED]');
    expect(clean.dbUrl).toBe('postgresql://[REDACTED]@db.host:5432/postgres');
    expect(clean.nested.token).toBe('[REDACTED]');
    expect(clean.nested.ok).toBe('visible');

    expect(deriveCampusModule('/campus/v1/platform/colleges')).toBe('platform');
    expect(deriveCampusModule('/campus/v1/orgs/00000000-0000-0000-0000-000000000001/question-bank/items')).toBe('question-bank');
  });
});
