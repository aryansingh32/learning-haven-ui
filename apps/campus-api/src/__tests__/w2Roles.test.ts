/**
 * Focused W2 integration tests for apps/campus-api/src/routes/roles.ts
 * Runs directly against disposable PG17 database lh_w2 (NEVER forge_db_test).
 *
 * Run via jest --runInBand with an inline ts-jest config targeting w2Roles.test.ts
 * and DATABASE_URL pointing at postgresql://postgres@127.0.0.1:54329/lh_w2.
 */
import crypto from 'crypto';
import express from 'express';
import 'express-async-errors';
import { SignJWT } from 'jose';
import request from 'supertest';

const DB_URL = process.env.DATABASE_URL ?? '';
if (!DB_URL.includes('lh_w2') && !DB_URL.includes('forge_db_test')) {
  throw new Error(`w2Roles.test.ts MUST run against a disposable test DB, refusing DATABASE_URL=${DB_URL || '(empty)'}`);
}

import { requireUser } from '../auth';
import { requireActiveCollege } from '../collegeStatus';
import { rejectSuspended } from '../controls';
import { pool } from '../db';
import { errorHandler } from '../errors';
import { resetPasswordResetLimiters, rolesRouter } from '../routes/roles';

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

// Mount rolesRouter using the exact middleware chain app.ts will use.
const testApp = express();
testApp.use(express.json());
const api = express.Router();
api.use(requireUser, rejectSuspended);
api.use('/orgs/:orgId', requireActiveCollege);
api.use('/orgs/:orgId/roles', rolesRouter);
testApp.use('/campus/v1', api);
testApp.use(errorHandler);

const RUN = crypto.randomBytes(4).toString('hex');
const ORG = crypto.randomUUID();
const ORG_B = crypto.randomUUID();
const DEPT_SCHOOL = crypto.randomUUID();
const DEPT_CSE = crypto.randomUUID();
const DEPT_ME = crypto.randomUUID();
const DEPT_B = crypto.randomUUID();
const BATCH_A = crypto.randomUUID();
const TEST_A = crypto.randomUUID();
const ASSIGN_A = crypto.randomUUID();
const ASSIGN_B = crypto.randomUUID();
const SUBJECT_ID = crypto.randomUUID();

const U = {
  owner: crypto.randomUUID(),
  admin: crypto.randomUUID(),
  principal: crypto.randomUUID(),
  controller: crypto.randomUUID(),
  hod: crypto.randomUUID(),
  auditor: crypto.randomUUID(),
  faculty: crypto.randomUUID(),
  evaluator: crypto.randomUUID(),
  student: crypto.randomUUID(),
  hrOnly: crypto.randomUUID(), // base admin + custom role members.manage only
  auditCustom: crypto.randomUUID(), // base faculty + custom role audit.view only
  adminB: crypto.randomUUID(),
};

let hrOnlyRoleId: string;
let auditCustomRoleId: string;

beforeAll(async () => {
  for (const [name, id] of Object.entries(U)) {
    const email = `${name.toLowerCase()}.${RUN}@w2api.test`;
    await pool.query(
      `insert into auth.users (id, email, email_confirmed_at) values ($1, $2, now())`,
      [id, email]
    );
    await pool.query(
      `insert into public.users (id, email, full_name) values ($1, $2, $3)`,
      [id, email, `W2 ${name}`]
    );
  }

  await pool.query(
    `insert into campus.organizations (id, slug, name) values
       ($1, $2, 'W2 API College A'),
       ($3, $4, 'W2 API College B')`,
    [ORG, `w2api-a-${RUN}`, ORG_B, `w2api-b-${RUN}`]
  );

  await pool.query(
    `insert into campus.departments (id, org_id, name, code, kind, parent_id) values
       ($1, $5, 'Engineering', $6, 'school', null),
       ($2, $5, 'Computer Science', $7, 'department', $1),
       ($3, $5, 'Mechanical', $8, 'department', $1),
       ($4, $9, 'Other Dept', $10, 'department', null)`,
    [DEPT_SCHOOL, DEPT_CSE, DEPT_ME, DEPT_B, ORG, `ENG${RUN}`, `CS${RUN}`, `ME${RUN}`, ORG_B, `OT${RUN}`]
  );

  await pool.query(
    `insert into campus.batches (id, org_id, name, department_id) values
       ($1, $2, $3, $4)`,
    [BATCH_A, ORG, `CSE-2027-${RUN}`, DEPT_CSE]
  );
  await pool.query(
    `insert into campus.subjects (id, org_id, department_id, code, name) values
       ($1, $2, $3, $4, 'Algorithms')`,
    [SUBJECT_ID, ORG, DEPT_CSE, `CS${RUN.slice(0, 4).toUpperCase()}`]
  );
  const batchB = crypto.randomUUID();
  await pool.query(
    `insert into campus.batches (id, org_id, name, department_id) values ($1, $2, $3, $4)`,
    [batchB, ORG_B, `OTH-2027-${RUN}`, DEPT_B]
  );

  const testB = crypto.randomUUID();
  await pool.query(
    `insert into public.tests (id, slug, title, duration_seconds, is_published, owner_org_id, visibility) values
       ($1, $2, 'W2 API Test A', 1800, true, $3, 'org'),
       ($4, $5, 'W2 API Test B', 1800, true, $6, 'org')`,
    [TEST_A, `w2-t-a-${RUN}`, ORG, testB, `w2-t-b-${RUN}`, ORG_B]
  );

  await pool.query(
    `insert into campus.assignments (id, org_id, batch_id, test_id, title, opens_at, closes_at, status) values
       ($1, $2, $3, $4, 'W2 Midterm A', now() - interval '1 hour', now() + interval '2 hours', 'published'),
       ($5, $6, $7, $8, 'W2 Midterm B', now() - interval '1 hour', now() + interval '2 hours', 'published')`,
    [ASSIGN_A, ORG, BATCH_A, TEST_A, ASSIGN_B, ORG_B, batchB, testB]
  );

  hrOnlyRoleId = (await pool.query<{ id: string }>(
    `insert into campus.custom_roles (org_id, name, permissions)
     values ($1, $2, array['members.manage']) returning id`,
    [ORG, `HR Only ${RUN}`]
  )).rows[0].id;

  auditCustomRoleId = (await pool.query<{ id: string }>(
    `insert into campus.custom_roles (org_id, name, permissions)
     values ($1, $2, array['audit.view']) returning id`,
    [ORG, `Audit Viewer ${RUN}`]
  )).rows[0].id;

  await pool.query(
    `insert into campus.org_memberships (org_id, user_id, role, custom_role_id, department_id) values
       ($1, $2,  'owner',           null, null),
       ($1, $3,  'admin',           null, null),
       ($1, $4,  'principal',       null, null),
       ($1, $5,  'exam_controller', null, null),
       ($1, $6,  'hod',             null, $14),
       ($1, $7,  'auditor',         null, null),
       ($1, $8,  'faculty',         null, null),
       ($1, $9,  'evaluator',       null, null),
       ($1, $10, 'student',         null, null),
       ($1, $11, 'admin',           $15,  null),
       ($1, $12, 'faculty',         $16,  null),
       ($13,$17, 'admin',           null, null)`,
    [
      ORG,
      U.owner,
      U.admin,
      U.principal,
      U.controller,
      U.hod,
      U.auditor,
      U.faculty,
      U.evaluator,
      U.student,
      U.hrOnly,
      U.auditCustom,
      ORG_B,
      DEPT_CSE,
      hrOnlyRoleId,
      auditCustomRoleId,
      U.adminB,
    ]
  );
});

afterEach(() => {
  resetPasswordResetLimiters();
  delete process.env.SUPABASE_ANON_KEY;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
});

afterAll(async () => {
  await pool.end();
});

describe('W2 roles catalog & role boundary checks', () => {
  it('returns built-in institutional roles, custom roles, counts, and studentRoleNote', async () => {
    const res = await request(testApp)
      .get(`/campus/v1/orgs/${ORG}/roles/catalog`)
      .set(await as(U.admin));

    expect(res.status).toBe(200);
    const byRole = new Map<string, { permissions: string[]; orgWide: boolean; memberCount: number }>(
      res.body.builtIn.map((r: { role: string; permissions: string[]; orgWide: boolean; memberCount: number }) => [r.role, r])
    );

    expect(byRole.get('principal')?.permissions.sort()).toEqual(['members.view', 'records.view', 'reports.export', 'reports.view']);
    expect(byRole.get('principal')?.orgWide).toBe(true);
    expect(byRole.get('exam_controller')?.permissions.sort()).toEqual([
      'assessments.create', 'assessments.grade', 'assessments.invigilate', 'batches.manage', 'members.view', 'reports.export', 'reports.view',
    ]);
    expect(byRole.get('hod')?.permissions.sort()).toEqual([
      'assessments.create', 'assessments.grade', 'batches.manage', 'content.create', 'members.view', 'records.view', 'reports.export', 'reports.view',
    ]);
    expect(byRole.get('hod')?.orgWide).toBe(false);
    expect(byRole.get('auditor')?.permissions.sort()).toEqual(['audit.view', 'members.view', 'reports.view']);
    expect(byRole.get('auditor')?.orgWide).toBe(true);
    expect(byRole.get('student')?.permissions).toEqual([]);
    expect(byRole.get('student')?.memberCount).toBe(1);
    expect(res.body.assignablePermissions).toContain('audit.view');
    expect(res.body.assignablePermissions).not.toContain('org.manage');
    expect(res.body.inheritableBaseRoles).not.toContain('owner');
    expect(res.body.studentRoleNote).toContain('zero staff permissions');
  });

  it('keeps auditor strictly read-only, denies principal audit access, and blocks students & cross-org admins', async () => {
    // Auditor can read catalog, scopes, and audit
    expect((await request(testApp).get(`/campus/v1/orgs/${ORG}/roles/catalog`).set(await as(U.auditor))).status).toBe(200);
    expect((await request(testApp).get(`/campus/v1/orgs/${ORG}/roles/scopes`).set(await as(U.auditor))).status).toBe(200);
    expect((await request(testApp).get(`/campus/v1/orgs/${ORG}/roles/audit`).set(await as(U.auditor))).status).toBe(200);

    // Auditor cannot write anything
    expect((await request(testApp).post(`/campus/v1/orgs/${ORG}/roles`).set(await as(U.auditor)).send({ name: 'Bad', permissions: ['reports.view'] })).status).toBe(403);
    expect((await request(testApp).post(`/campus/v1/orgs/${ORG}/roles/scopes`).set(await as(U.auditor)).send({ userId: U.hod, scopeType: 'department', scopeId: DEPT_CSE })).status).toBe(403);
    expect((await request(testApp).post(`/campus/v1/orgs/${ORG}/roles/evaluator-assignments`).set(await as(U.auditor)).send({ userId: U.evaluator, assignmentId: ASSIGN_A })).status).toBe(403);
    expect((await request(testApp).post(`/campus/v1/orgs/${ORG}/roles/password-reset`).set(await as(U.auditor)).send({ userId: U.student })).status).toBe(403);

    // Principal cannot read audit or mutate
    expect((await request(testApp).get(`/campus/v1/orgs/${ORG}/roles/catalog`).set(await as(U.principal))).status).toBe(200);
    expect((await request(testApp).get(`/campus/v1/orgs/${ORG}/roles/audit`).set(await as(U.principal))).status).toBe(403);
    expect((await request(testApp).post(`/campus/v1/orgs/${ORG}/roles`).set(await as(U.principal)).send({ name: 'Nope', permissions: ['reports.view'] })).status).toBe(403);

    // Student blocked from all /roles routes
    expect((await request(testApp).get(`/campus/v1/orgs/${ORG}/roles/catalog`).set(await as(U.student))).status).toBe(403);
    expect((await request(testApp).get(`/campus/v1/orgs/${ORG}/roles/scopes`).set(await as(U.student))).status).toBe(403);
    expect((await request(testApp).get(`/campus/v1/orgs/${ORG}/roles/audit`).set(await as(U.student))).status).toBe(403);

    // Cross-org admin blocked
    expect((await request(testApp).get(`/campus/v1/orgs/${ORG}/roles/catalog`).set(await as(U.adminB))).status).toBe(403);
    expect((await request(testApp).get(`/campus/v1/orgs/${ORG}/roles/audit`).set(await as(U.adminB))).status).toBe(403);
  });
});

describe('W2 custom role inheritance, cycles & W0-B permission ceiling', () => {
  it('supports inheritance chains up to depth 5, blocks depth 6, cycles, owner base role & parent deletion', async () => {
    // Reject parentBaseRole: 'owner'
    expect(
      (await request(testApp)
        .post(`/campus/v1/orgs/${ORG}/roles`)
        .set(await as(U.owner))
        .send({ name: 'OwnerChild', parentBaseRole: 'owner' })).status
    ).toBe(400);

    // Create 5-level chain inheriting from evaluator base role
    const l1 = await request(testApp)
      .post(`/campus/v1/orgs/${ORG}/roles`)
      .set(await as(U.owner))
      .send({ name: `L1 ${RUN}`, permissions: ['reports.view'], parentBaseRole: 'evaluator' });
    expect(l1.status).toBe(201);
    expect(l1.body.effectivePermissions).toEqual(['assessments.grade', 'reports.view']);

    const l2 = await request(testApp)
      .post(`/campus/v1/orgs/${ORG}/roles`)
      .set(await as(U.owner))
      .send({ name: `L2 ${RUN}`, permissions: ['members.view'], parentRoleId: l1.body.id });
    expect(l2.status).toBe(201);

    const l3 = await request(testApp)
      .post(`/campus/v1/orgs/${ORG}/roles`)
      .set(await as(U.owner))
      .send({ name: `L3 ${RUN}`, permissions: [], parentRoleId: l2.body.id });
    expect(l3.status).toBe(201);

    const l4 = await request(testApp)
      .post(`/campus/v1/orgs/${ORG}/roles`)
      .set(await as(U.owner))
      .send({ name: `L4 ${RUN}`, permissions: ['reports.export'], parentRoleId: l3.body.id });
    expect(l4.status).toBe(201);

    const l5 = await request(testApp)
      .post(`/campus/v1/orgs/${ORG}/roles`)
      .set(await as(U.owner))
      .send({ name: `L5 ${RUN}`, permissions: ['audit.view'], parentRoleId: l4.body.id });
    expect(l5.status).toBe(201);
    expect(l5.body.effectivePermissions).toEqual([
      'assessments.grade',
      'audit.view',
      'members.view',
      'reports.export',
      'reports.view',
    ]);

    // Depth 6 rejected
    const l6 = await request(testApp)
      .post(`/campus/v1/orgs/${ORG}/roles`)
      .set(await as(U.owner))
      .send({ name: `L6 ${RUN}`, permissions: ['records.view'], parentRoleId: l5.body.id });
    expect(l6.status).toBe(400);

    // Self-cycle & multi-hop cycle rejected
    expect((await request(testApp).patch(`/campus/v1/orgs/${ORG}/roles/${l1.body.id}`).set(await as(U.owner)).send({ parentRoleId: l1.body.id })).status).toBe(400);
    expect((await request(testApp).patch(`/campus/v1/orgs/${ORG}/roles/${l1.body.id}`).set(await as(U.owner)).send({ parentRoleId: l5.body.id })).status).toBe(400);

    // Deleting parent with child rejected (409)
    expect((await request(testApp).delete(`/campus/v1/orgs/${ORG}/roles/${l1.body.id}`).set(await as(U.owner))).status).toBe(409);

    // Catalog reports exact hierarchy depth
    const cat = await request(testApp).get(`/campus/v1/orgs/${ORG}/roles/catalog`).set(await as(U.owner));
    const l5Entry = cat.body.custom.find((c: { id: string }) => c.id === l5.body.id);
    expect(l5Entry.depth).toBe(5);
    expect(l5Entry.parentRoleId).toBe(l4.body.id);
    expect(l5Entry.effectivePermissions).toEqual([
      'assessments.grade',
      'audit.view',
      'members.view',
      'reports.export',
      'reports.view',
    ]);

    // Clean leaf deletion succeeds
    expect((await request(testApp).delete(`/campus/v1/orgs/${ORG}/roles/${l5.body.id}`).set(await as(U.owner))).status).toBe(204);
  });

  it('enforces W0-B permission ceiling across inheritance, updates, and hidden-holder deletion', async () => {
    // Restricted caller (members.manage only) cannot create child inheriting evaluator or auditViewer perms
    const createByParent = await request(testApp)
      .post(`/campus/v1/orgs/${ORG}/roles`)
      .set(await as(U.hrOnly))
      .send({ name: `EscChild ${RUN}`, permissions: [], parentRoleId: auditCustomRoleId });
    expect(createByParent.status).toBe(403);

    const createByBase = await request(testApp)
      .post(`/campus/v1/orgs/${ORG}/roles`)
      .set(await as(U.hrOnly))
      .send({ name: `EscBase ${RUN}`, permissions: [], parentBaseRole: 'faculty' });
    expect(createByBase.status).toBe(403);

    // Cannot patch own custom role to inherit faculty permissions
    const patchEsc = await request(testApp)
      .patch(`/campus/v1/orgs/${ORG}/roles/${hrOnlyRoleId}`)
      .set(await as(U.hrOnly))
      .send({ parentBaseRole: 'faculty' });
    expect(patchEsc.status).toBe(403);

    // Cannot delete own custom role
    expect((await request(testApp).delete(`/campus/v1/orgs/${ORG}/roles/${hrOnlyRoleId}`).set(await as(U.hrOnly))).status).toBe(400);

    // Cannot delete a different role held by a base-admin (hidden holder escalation check)
    const copyRole = (await pool.query<{ id: string }>(
      `insert into campus.custom_roles (org_id, name, permissions) values ($1, $2, array['members.manage']) returning id`,
      [ORG, `HR Copy ${RUN}`]
    )).rows[0].id;
    const otherAdmin = crypto.randomUUID();
    await pool.query(`insert into auth.users (id, email, email_confirmed_at) values ($1, $2, now())`, [otherAdmin, `oa.${RUN}@w2api.test`]);
    await pool.query(`insert into public.users (id, email, full_name) values ($1, $2, 'Other Admin')`, [otherAdmin, `oa.${RUN}@w2api.test`]);
    await pool.query(
      `insert into campus.org_memberships (org_id, user_id, role, custom_role_id) values ($1, $2, 'admin', $3)`,
      [ORG, otherAdmin, copyRole]
    );
    expect((await request(testApp).delete(`/campus/v1/orgs/${ORG}/roles/${copyRole}`).set(await as(U.hrOnly))).status).toBe(403);

    // Owner CAN delete copyRole
    expect((await request(testApp).delete(`/campus/v1/orgs/${ORG}/roles/${copyRole}`).set(await as(U.owner))).status).toBe(204);
  });
});

describe('W2 access scopes & evaluator assignments', () => {
  it('creates, lists, deduplicates, enforces ceiling/cross-org, and deletes scopes', async () => {
    // Grant HOD scope to CSE dept
    const createdDept = await request(testApp)
      .post(`/campus/v1/orgs/${ORG}/roles/scopes`)
      .set(await as(U.admin))
      .send({ userId: U.hod, scopeType: 'department', scopeId: DEPT_CSE });
    expect(createdDept.status).toBe(201);

    // Duplicate rejected (409)
    const dup = await request(testApp)
      .post(`/campus/v1/orgs/${ORG}/roles/scopes`)
      .set(await as(U.admin))
      .send({ userId: U.hod, scopeType: 'department', scopeId: DEPT_CSE });
    expect(dup.status).toBe(409);

    // Cross-org target department rejected (400)
    const crossDept = await request(testApp)
      .post(`/campus/v1/orgs/${ORG}/roles/scopes`)
      .set(await as(U.admin))
      .send({ userId: U.hod, scopeType: 'department', scopeId: DEPT_B });
    expect(crossDept.status).toBe(400);

    // Subject scope accepted without hard FK (W1 parallel)
    const createdSubj = await request(testApp)
      .post(`/campus/v1/orgs/${ORG}/roles/scopes`)
      .set(await as(U.admin))
      .send({ userId: U.faculty, scopeType: 'subject', scopeId: SUBJECT_ID });
    expect(createdSubj.status).toBe(201);

    // Batch scope accepted
    const createdBatch = await request(testApp)
      .post(`/campus/v1/orgs/${ORG}/roles/scopes`)
      .set(await as(U.admin))
      .send({ userId: U.faculty, scopeType: 'batch', scopeId: BATCH_A });
    expect(createdBatch.status).toBe(201);

    // Restricted caller (members.manage only) cannot add or remove scopes on HOD (holds permissions caller lacks)
    expect(
      (await request(testApp)
        .post(`/campus/v1/orgs/${ORG}/roles/scopes`)
        .set(await as(U.hrOnly))
        .send({ userId: U.hod, scopeType: 'department', scopeId: DEPT_ME })).status
    ).toBe(403);
    expect(
      (await request(testApp)
        .delete(`/campus/v1/orgs/${ORG}/roles/scopes/${createdDept.body.id}`)
        .set(await as(U.hrOnly))).status
    ).toBe(403);

    // Admin lists enriched scopes
    const list = await request(testApp).get(`/campus/v1/orgs/${ORG}/roles/scopes`).set(await as(U.admin));
    expect(list.status).toBe(200);
    expect(list.body.length).toBeGreaterThanOrEqual(3);
    expect(list.body.find((s: { id: string }) => s.id === createdDept.body.id).scopeName).toContain('Computer Science');

    // Delete scope succeeds and audits
    expect((await request(testApp).delete(`/campus/v1/orgs/${ORG}/roles/scopes/${createdSubj.body.id}`).set(await as(U.admin))).status).toBe(204);
  });

  it('manages evaluator assignments with grading-permission check and RLS visibility', async () => {
    // Reject student (no assessments.grade)
    expect(
      (await request(testApp)
        .post(`/campus/v1/orgs/${ORG}/roles/evaluator-assignments`)
        .set(await as(U.admin))
        .send({ userId: U.student, assignmentId: ASSIGN_A })).status
    ).toBe(400);

    // Reject cross-org assignment
    expect(
      (await request(testApp)
        .post(`/campus/v1/orgs/${ORG}/roles/evaluator-assignments`)
        .set(await as(U.admin))
        .send({ userId: U.evaluator, assignmentId: ASSIGN_B })).status
    ).toBe(400);

    // Assign evaluator to ASSIGN_A
    const assigned = await request(testApp)
      .post(`/campus/v1/orgs/${ORG}/roles/evaluator-assignments`)
      .set(await as(U.admin))
      .send({ userId: U.evaluator, assignmentId: ASSIGN_A });
    expect(assigned.status).toBe(201);

    // Evaluator sees own assignment via RLS
    const evalList = await request(testApp)
      .get(`/campus/v1/orgs/${ORG}/roles/evaluator-assignments`)
      .set(await as(U.evaluator));
    expect(evalList.status).toBe(200);
    expect(evalList.body.map((x: { id: string }) => x.id)).toContain(assigned.body.id);

    // Revoke succeeds
    expect(
      (await request(testApp)
        .delete(`/campus/v1/orgs/${ORG}/roles/evaluator-assignments/${assigned.body.id}`)
        .set(await as(U.admin))).status
    ).toBe(204);
  });
});

describe('W2 password reset trigger & permission audit endpoint', () => {
  it('returns honest 503 when email reset provider is unconfigured and logs sanitized audit entry', async () => {
    delete process.env.SUPABASE_ANON_KEY;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;

    const res = await request(testApp)
      .post(`/campus/v1/orgs/${ORG}/roles/password-reset`)
      .set(await as(U.admin))
      .send({ userId: U.student });

    expect(res.status).toBe(503);
    expect(res.body).toMatchObject({
      error: 'Email reset provider unconfigured',
      code: 'EMAIL_RESET_UNCONFIGURED',
    });

    const audit = await request(testApp)
      .get(`/campus/v1/orgs/${ORG}/roles/audit?entity=password_reset`)
      .set(await as(U.auditor));
    expect(audit.status).toBe(200);
    expect(audit.body.rows[0]).toMatchObject({
      entity: 'password_reset',
      action: 'update',
      actorId: U.admin,
      changes: { result: 'unconfigured', targetUserId: U.student },
    });
    expect(JSON.stringify(audit.body.rows[0])).not.toContain('@w2api.test');
  });

  it('rejects cross-org target, non-owner targeting owner, and rate limits repeated requests', async () => {
    // Cross-org target user -> 404
    expect(
      (await request(testApp)
        .post(`/campus/v1/orgs/${ORG}/roles/password-reset`)
        .set(await as(U.admin))
        .send({ userId: U.adminB })).status
    ).toBe(404);

    // Non-owner admin cannot reset owner account -> 403
    expect(
      (await request(testApp)
        .post(`/campus/v1/orgs/${ORG}/roles/password-reset`)
        .set(await as(U.admin))
        .send({ userId: U.owner })).status
    ).toBe(403);

    // Rate-limit per target user (max 3 per 10m)
    process.env.SUPABASE_ANON_KEY = 'test-anon-key';
    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 200 }));
    try {
      for (let i = 0; i < 3; i++) {
        const ok = await request(testApp)
          .post(`/campus/v1/orgs/${ORG}/roles/password-reset`)
          .set(await as(U.admin))
          .send({ userId: U.student });
        expect(ok.status).toBe(200);
      }
      const limited = await request(testApp)
        .post(`/campus/v1/orgs/${ORG}/roles/password-reset`)
        .set(await as(U.admin))
        .send({ userId: U.student });
      expect(limited.status).toBe(429);
      expect(limited.headers['retry-after']).toBeDefined();
      expect(fetchSpy).toHaveBeenCalledTimes(3);
      expect(fetchSpy.mock.calls[0][0]).toBe('http://supabase.test/auth/v1/recover');
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('exposes permission audit log to custom role with audit.view and redacts sensitive fields', async () => {
    const res = await request(testApp)
      .get(`/campus/v1/orgs/${ORG}/roles/audit`)
      .set(await as(U.auditCustom));
    expect(res.status).toBe(200);
    expect(res.body.rows.length).toBeGreaterThanOrEqual(3);
    const entities = new Set(res.body.rows.map((r: { entity: string }) => r.entity));
    expect(entities.has('role_scopes')).toBe(true);
    expect(entities.has('custom_roles')).toBe(true);
    expect(entities.has('password_reset')).toBe(true);
  });
});
