/**
 * W1 — Academic Structure & Institution Hierarchy router tests.
 * Runs against disposable local PG17 (lh_w1) WITHOUT touching forge_db_test.
 * Mounts academicRouter directly on an Express app using requireUser + errorHandler.
 */
import crypto from 'crypto';
import express from 'express';
import 'express-async-errors';
import { SignJWT } from 'jose';
import request from 'supertest';
import { requireUser } from '../auth';
import { pool } from '../db';
import { errorHandler } from '../errors';
import { academicRouter } from '../routes/academic';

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
testApp.use('/campus/v1/orgs/:orgId/academic', requireUser, academicRouter);
testApp.use(errorHandler);

const RUN = crypto.randomUUID().slice(0, 8);
const U = {
  owner: crypto.randomUUID(),
  admin: crypto.randomUUID(),
  hrOnly: crypto.randomUUID(), // custom role: members.manage only
  faculty: crypto.randomUUID(),
  s1: crypto.randomUUID(),
  s2: crypto.randomUUID(),
  existingNew: crypto.randomUUID(),
  overflowStu: crypto.randomUUID(),
  ownerB: crypto.randomUUID(),
  facB: crypto.randomUUID(),
};
const ORG = crypto.randomUUID();
const ORG_B = crypto.randomUUID();

const base = `/campus/v1/orgs/${ORG}/academic`;

let campusId: string;
let schoolId: string;
let deptId: string;
let year1Id: string;
let year2Id: string;
let sem1Id: string;
let sem2Id: string;
let progId: string;
let subj1Id: string;
let subj2Id: string;
let subjBId: string;
let batchId: string;
let sectionId: string;
let groupId: string;
let rosterEntryId: string;
let hrRoleId: string;

beforeAll(async () => {
  for (const [name, id] of Object.entries(U)) {
    const email = `${name.toLowerCase()}-${RUN}@w1api.test`;
    await pool.query(
      `insert into auth.users (id, email, email_confirmed_at) values ($1, $2, now())`,
      [id, email]
    );
    await pool.query(
      `insert into public.users (id, email, full_name) values ($1, $2, $3)`,
      [id, email, `W1 ${name}`]
    );
  }

  await pool.query(
    `insert into campus.organizations (id, slug, name, seat_limit) values
       ($1, $2, 'W1 API College A', 3),
       ($3, $4, 'W1 API College B', 10)`,
    [ORG, `w1-a-${RUN}`, ORG_B, `w1-b-${RUN}`]
  );

  hrRoleId = (await pool.query<{ id: string }>(
    `insert into campus.custom_roles (org_id, name, permissions) values ($1, $2, array['members.manage']) returning id`,
    [ORG, `HR-${RUN}`]
  )).rows[0].id;

  await pool.query(
    `insert into campus.org_memberships (org_id, user_id, role, custom_role_id, roll_number, registration_number) values
       ($1, $2, 'owner',   null, null,     null),
       ($1, $3, 'admin',   null, null,     null),
       ($1, $4, 'faculty', $9,   null,     null),
       ($1, $5, 'faculty', null, null,     $10),
       ($1, $6, 'student', null, 'R001',   $11),
       ($1, $7, 'student', null, 'R002',   $12),
       ($8, $13, 'owner',  null, null,     null),
       ($8, $14, 'faculty', null, null,    null)`,
    [
      ORG, U.owner, U.admin, U.hrOnly, U.faculty, U.s1, U.s2, ORG_B, hrRoleId,
      `FAC-${RUN}`, `REG1-${RUN}`, `REG2-${RUN}`, U.ownerB, U.facB,
    ]
  );

  subjBId = (await pool.query<{ id: string }>(
    `insert into campus.subjects (org_id, code, name, credits, subject_type) values ($1, $2, 'Org B Subject', 3, 'theory') returning id`,
    [ORG_B, `B${RUN.slice(0, 4)}`.toUpperCase()]
  )).rows[0].id;
});

afterAll(async () => {
  await pool.end();
});

describe('W1 Academic Structure API', () => {
  it('1. institution profile: owner reads/updates, admin reads only, cross-org denied, audited', async () => {
    const readOwner = await request(testApp).get(`${base}/profile`).set(await as(U.owner));
    expect(readOwner.status).toBe(200);
    expect(readOwner.body.name).toBe('W1 API College A');

    const readAdmin = await request(testApp).get(`${base}/profile`).set(await as(U.admin));
    expect(readAdmin.status).toBe(200);

    const denyAdmin = await request(testApp)
      .patch(`${base}/profile`)
      .set(await as(U.admin))
      .send({ address: 'No Access' });
    expect(denyAdmin.status).toBe(403);

    const denyCross = await request(testApp).get(`${base}/profile`).set(await as(U.ownerB));
    expect(denyCross.status).toBe(403);

    const upd = await request(testApp)
      .patch(`${base}/profile`)
      .set(await as(U.owner))
      .send({
        address: '42 Campus Avenue',
        contactEmail: 'registrar@w1api.test',
        contactPhone: '+91-9876543210',
        accreditationCode: 'NAAC-A++',
        affiliation: 'State Tech University',
        academicInfo: { establishedYear: 1998, gradingSystem: '10-point CGPA', maxCreditsPerSemester: 26 },
      });
    expect(upd.status).toBe(200);
    expect(upd.body.accreditationCode).toBe('NAAC-A++');
    expect(upd.body.academicInfo.establishedYear).toBe(1998);

    const audit = await pool.query(
      `select count(*)::int as n from campus.audit_log where org_id = $1 and entity = 'organizations' and action = 'update'`,
      [ORG]
    );
    expect(audit.rows[0].n).toBeGreaterThanOrEqual(1);
  });

  it('2. campuses & departments: multi-campus, dean/head hierarchy, student rejected, soft archive', async () => {
    const camp = await request(testApp)
      .post(`${base}/campuses`)
      .set(await as(U.admin))
      .send({ name: 'Main Campus', code: 'main', address: '1 University Way' });
    expect(camp.status).toBe(201);
    expect(camp.body.code).toBe('MAIN');
    campusId = camp.body.id;

    const sch = await request(testApp)
      .post(`${base}/departments`)
      .set(await as(U.admin))
      .send({ name: 'School of Engineering', code: 'SOE', kind: 'school', campusId, deanUserId: U.owner });
    expect(sch.status).toBe(201);
    schoolId = sch.body.id;

    const badDean = await request(testApp)
      .post(`${base}/departments`)
      .set(await as(U.admin))
      .send({ name: 'Bad School', code: 'BAD', kind: 'school', deanUserId: U.s1 });
    expect(badDean.status).toBe(400);

    const dept = await request(testApp)
      .post(`${base}/departments`)
      .set(await as(U.admin))
      .send({ name: 'Computer Science', code: 'CSE', kind: 'department', parentId: schoolId, campusId, headUserId: U.faculty });
    expect(dept.status).toBe(201);
    deptId = dept.body.id;

    const patched = await request(testApp)
      .patch(`${base}/departments/${deptId}`)
      .set(await as(U.admin))
      .send({ name: 'Computer Science & Engg', status: 'archived' });
    expect(patched.status).toBe(200);
    expect(patched.body.status).toBe('archived');
    expect(patched.body.archivedAt).toBeTruthy();

    // Restore for subsequent operations
    const restored = await request(testApp)
      .patch(`${base}/departments/${deptId}`)
      .set(await as(U.admin))
      .send({ status: 'active' });
    expect(restored.status).toBe(200);
    expect(restored.body.archivedAt).toBeNull();
  });

  it('3. academic years & semesters: single isCurrent, archive freezes, owner-only unarchive', async () => {
    const y1 = await request(testApp)
      .post(`${base}/academic-years`)
      .set(await as(U.admin))
      .send({ name: '2025-26', startsOn: '2025-07-01', endsOn: '2026-06-30', isCurrent: true });
    expect(y1.status).toBe(201);
    year1Id = y1.body.id;

    const y2 = await request(testApp)
      .post(`${base}/academic-years`)
      .set(await as(U.admin))
      .send({ name: '2026-27', startsOn: '2026-07-01', endsOn: '2027-06-30', isCurrent: true });
    expect(y2.status).toBe(201);
    year2Id = y2.body.id;

    const years = await request(testApp).get(`${base}/academic-years`).set(await as(U.admin));
    expect(years.status).toBe(200);
    expect(years.body.filter((y: { isCurrent: boolean }) => y.isCurrent).map((y: { id: string }) => y.id)).toEqual([year2Id]);

    const s1 = await request(testApp)
      .post(`${base}/semesters`)
      .set(await as(U.admin))
      .send({ academicYearId: year1Id, number: 1, label: 'Fall 2025', startsOn: '2025-07-01', endsOn: '2025-12-20' });
    expect(s1.status).toBe(201);

    const s2 = await request(testApp)
      .post(`${base}/semesters`)
      .set(await as(U.admin))
      .send({ academicYearId: year2Id, number: 1, label: 'Fall 2026', startsOn: '2026-07-01', endsOn: '2026-12-20' });
    expect(s2.status).toBe(201);
    sem1Id = s2.body.id;

    const s3 = await request(testApp)
      .post(`${base}/semesters`)
      .set(await as(U.admin))
      .send({ academicYearId: year2Id, number: 2, label: 'Spring 2027', startsOn: '2027-01-05', endsOn: '2027-06-15' });
    expect(s3.status).toBe(201);
    sem2Id = s3.body.id;

    const arch = await request(testApp)
      .post(`${base}/academic-years/${year1Id}/archive`)
      .set(await as(U.admin));
    expect(arch.status).toBe(200);
    expect(arch.body.status).toBe('archived');
    expect(arch.body.archivedSemesters).toBe(1);

    const editFrozen = await request(testApp)
      .patch(`${base}/academic-years/${year1Id}`)
      .set(await as(U.owner))
      .send({ name: 'Frozen Edit' });
    expect(editFrozen.status).toBe(409);

    const addSemFrozen = await request(testApp)
      .post(`${base}/semesters`)
      .set(await as(U.owner))
      .send({ academicYearId: year1Id, number: 2, label: 'Blocked', startsOn: '2026-01-05', endsOn: '2026-06-15' });
    expect(addSemFrozen.status).toBe(400);

    const denyAdminUnarchive = await request(testApp)
      .post(`${base}/academic-years/${year1Id}/unarchive`)
      .set(await as(U.admin))
      .send({});
    expect(denyAdminUnarchive.status).toBe(403);

    const sessions = await request(testApp)
      .get(`${base}/academic-sessions?status=archived`)
      .set(await as(U.admin));
    expect(sessions.status).toBe(200);
    expect(sessions.body.map((x: { id: string }) => x.id)).toEqual([year1Id]);

    const ownerUnarchive = await request(testApp)
      .post(`${base}/academic-years/${year1Id}/unarchive`)
      .set(await as(U.owner))
      .send({ unarchiveSemesters: true });
    expect(ownerUnarchive.status).toBe(200);
    expect(ownerUnarchive.body.status).toBe('active');
    expect(ownerUnarchive.body.restoredSemesters).toBe(1);
  });

  it('4. programs, subjects, and semester mapping enforce bounds & org isolation', async () => {
    const p = await request(testApp)
      .post(`${base}/programs`)
      .set(await as(U.admin))
      .send({ departmentId: deptId, code: 'btech-cs', name: 'B.Tech CS', durationYears: 4, totalSemesters: 8 });
    expect(p.status).toBe(201);
    progId = p.body.id;

    const sub1 = await request(testApp)
      .post(`${base}/subjects`)
      .set(await as(U.admin))
      .send({ departmentId: deptId, code: 'CS101', name: 'Data Structures', credits: 4, subjectType: 'theory' });
    expect(sub1.status).toBe(201);
    subj1Id = sub1.body.id;

    const sub2 = await request(testApp)
      .post(`${base}/subjects`)
      .set(await as(U.admin))
      .send({ departmentId: deptId, code: 'CS102', name: 'DS Lab', credits: 2, subjectType: 'lab' });
    expect(sub2.status).toBe(201);
    subj2Id = sub2.body.id;

    const mapOk = await request(testApp)
      .post(`${base}/subject-semesters`)
      .set(await as(U.admin))
      .send({ programId: progId, semesterNumber: 1, subjectId: subj1Id });
    expect(mapOk.status).toBe(201);

    const mapBounds = await request(testApp)
      .post(`${base}/subject-semesters`)
      .set(await as(U.admin))
      .send({ programId: progId, semesterNumber: 9, subjectId: subj2Id });
    expect(mapBounds.status).toBe(400);

    const mapCross = await request(testApp)
      .post(`${base}/subject-semesters`)
      .set(await as(U.admin))
      .send({ programId: progId, semesterNumber: 1, subjectId: subjBId });
    expect(mapCross.status).toBe(400);

    const mapList = await request(testApp)
      .get(`${base}/subject-semesters?programId=${progId}`)
      .set(await as(U.admin));
    expect(mapList.status).toBe(200);
    expect(mapList.body).toHaveLength(1);
    expect(mapList.body[0].credits).toBe(4);
  });

  it('5. batches edit, transactional promotion, immutable academic history & student scoping', async () => {
    const b = await request(testApp)
      .post(`${base}/batches`)
      .set(await as(U.admin))
      .send({ name: 'CSE-2026', departmentId: deptId, academicYear: '2026-27', academicYearId: year2Id, programId: progId, currentSemester: 1, campusId });
    expect(b.status).toBe(201);
    batchId = b.body.id;

    sectionId = (await pool.query<{ id: string }>(
      `insert into campus.sections (org_id, batch_id, name) values ($1, $2, 'A') returning id`,
      [ORG, batchId]
    )).rows[0].id;
    await pool.query(
      `insert into campus.batch_members (batch_id, org_id, user_id, section_id) values ($1, $2, $3, $5), ($1, $2, $4, $5)`,
      [batchId, ORG, U.s1, U.s2, sectionId]
    );

    const badSem = await request(testApp)
      .patch(`${base}/batches/${batchId}`)
      .set(await as(U.admin))
      .send({ currentSemester: 12 });
    expect(badSem.status).toBe(400);

    const patched = await request(testApp)
      .patch(`${base}/batches/${batchId}`)
      .set(await as(U.admin))
      .send({ name: 'CSE-2026 Renamed', currentSemester: 1 });
    expect(patched.status).toBe(200);
    expect(patched.body.name).toBe('CSE-2026 Renamed');

    // Partial promotion: promotes only s1, does NOT bump batch currentSemester
    const partial = await request(testApp)
      .post(`${base}/batches/${batchId}/promote`)
      .set(await as(U.admin))
      .send({ userIds: [U.s1], toSemester: 2, toAcademicYearId: year2Id, toSemesterId: sem2Id, note: 'Passed Sem 1' });
    expect(partial.status).toBe(201);
    expect(partial.body.count).toBe(1);
    expect(partial.body.batchSemesterUpdated).toBe(false);

    // Whole-batch promotion: bumps batch currentSemester to 2
    const whole = await request(testApp)
      .post(`${base}/batches/${batchId}/promote`)
      .set(await as(U.admin))
      .send({ toSemester: 2, toAcademicYearId: year2Id, toSemesterId: sem2Id, note: 'Cohort promotion' });
    expect(whole.status).toBe(201);
    expect(whole.body.count).toBe(2);
    expect(whole.body.batchSemesterUpdated).toBe(true);

    const hist = await request(testApp).get(`${base}/batches/${batchId}/history`).set(await as(U.admin));
    expect(hist.status).toBe(200);
    expect(hist.body).toHaveLength(3);

    // Student can read own history, NOT another student's
    const selfHist = await request(testApp).get(`${base}/members/${U.s1}/history`).set(await as(U.s1));
    expect(selfHist.status).toBe(200);
    expect(selfHist.body).toHaveLength(2);

    const peerHist = await request(testApp).get(`${base}/members/${U.s2}/history`).set(await as(U.s1));
    expect(peerHist.status).toBe(403);
  });

  it('6. class groups enforce student-only membership', async () => {
    const cg = await request(testApp)
      .post(`${base}/class-groups`)
      .set(await as(U.admin))
      .send({ name: 'DS Group A', subjectId: subj1Id, semesterId: sem1Id, batchId });
    expect(cg.status).toBe(201);
    groupId = cg.body.id;

    const addFac = await request(testApp)
      .post(`${base}/class-groups/${groupId}/members`)
      .set(await as(U.admin))
      .send({ userIds: [U.faculty] });
    expect(addFac.status).toBe(400);

    const addStu = await request(testApp)
      .post(`${base}/class-groups/${groupId}/members`)
      .set(await as(U.admin))
      .send({ userIds: [U.s1] });
    expect(addStu.status).toBe(201);
    expect(addStu.body.added).toBe(1);

    const list = await request(testApp).get(`${base}/class-groups/${groupId}/members`).set(await as(U.admin));
    expect(list.status).toBe(200);
    expect(list.body).toHaveLength(1);

    const del = await request(testApp)
      .delete(`${base}/class-groups/${groupId}/members/${U.s1}`)
      .set(await as(U.admin));
    expect(del.status).toBe(204);
  });

  it('7. individual creation, permission ceiling, seat limit, profile edit, bulk status, roster revoke', async () => {
    // Reject owner role
    const ownerAttempt = await request(testApp)
      .post(`${base}/members/individual`)
      .set(await as(U.owner))
      .send({ email: `nope-${RUN}@w1api.test`, fullName: 'Nope', role: 'owner' });
    expect(ownerAttempt.status).toBe(400);

    // Permission ceiling: hrOnly (members.manage only) cannot create admin
    const escalate = await request(testApp)
      .post(`${base}/members/individual`)
      .set(await as(U.hrOnly))
      .send({ email: `esc-${RUN}@w1api.test`, fullName: 'Escalated', role: 'admin' });
    expect(escalate.status).toBe(403);

    // Unregistered email -> pending roster entry
    const pendingEmail = `invitee-${RUN}@w1api.test`;
    const invite = await request(testApp)
      .post(`${base}/members/individual`)
      .set(await as(U.admin))
      .send({
        email: pendingEmail,
        fullName: 'Pending Faculty',
        role: 'faculty',
        registrationNumber: `PEND-${RUN}`,
        designation: 'Assistant Professor',
        departmentId: deptId,
      });
    expect(invite.status).toBe(201);
    expect(invite.body.kind).toBe('roster');
    expect(invite.body.status).toBe('pending');
    rosterEntryId = invite.body.entryId;

    // Duplicate pending registration number rejected
    const dupReg = await request(testApp)
      .post(`${base}/members/individual`)
      .set(await as(U.admin))
      .send({ email: `dup-${RUN}@w1api.test`, fullName: 'Dup', role: 'faculty', registrationNumber: `pend-${RUN}` });
    expect(dupReg.status).toBe(409);

    // Revoke pending entry & reject double revoke
    const rev = await request(testApp).post(`${base}/roster/revoke/${rosterEntryId}`).set(await as(U.admin));
    expect(rev.status).toBe(200);
    expect(rev.body.status).toBe('revoked');

    const rev2 = await request(testApp).post(`${base}/roster/revoke/${rosterEntryId}`).set(await as(U.admin));
    expect(rev2.status).toBe(409);

    // Re-invite same email after revoke reopens entry
    const reinvite = await request(testApp)
      .post(`${base}/members/individual`)
      .set(await as(U.admin))
      .send({ email: pendingEmail, fullName: 'Pending Faculty 2', role: 'faculty', designation: 'Lecturer' });
    expect(reinvite.status).toBe(201);
    expect(reinvite.body.entryId).toBe(rosterEntryId);

    // Registered user -> queued as pending invite (no Forge-wide email oracle or silent active attach)
    const existingEmail = `existingnew-${RUN}@w1api.test`;
    const activeAdd = await request(testApp)
      .post(`${base}/members/individual`)
      .set(await as(U.admin))
      .send({
        email: existingEmail,
        fullName: 'Existing Student',
        role: 'student',
        rollNumber: 'R003',
        registrationNumber: `REG3-${RUN}`,
        departmentId: deptId,
        batchId,
        sectionId,
      });
    expect(activeAdd.status).toBe(201);
    expect(activeAdd.body.kind).toBe('roster');
    expect(activeAdd.body.status).toBe('pending');

    // Fill the 3rd active seat directly to verify seat_limit enforcement
    await pool.query(
      `insert into campus.org_memberships (org_id, user_id, role, roll_number, registration_number, department_id)
       values ($1, $2, 'student', 'R003', $3, $4)`,
      [ORG, U.existingNew, `REG3-ACT-${RUN}`, deptId]
    );
    // 4th student exceeds seat_limit (3)
    const seatFull = await request(testApp)
      .post(`${base}/members/individual`)
      .set(await as(U.admin))
      .send({ email: `overflowstu-${RUN}@w1api.test`, fullName: 'Overflow', role: 'student' });
    expect(seatFull.status).toBe(400);

    // Profile patch rejects role injection (.strict) and updates allowed metadata
    const badPatch = await request(testApp)
      .patch(`${base}/members/${U.s1}/profile`)
      .set(await as(U.admin))
      .send({ role: 'admin', rollNumber: 'R001-X' });
    expect(badPatch.status).toBe(400);

    const goodPatch = await request(testApp)
      .patch(`${base}/members/${U.s1}/profile`)
      .set(await as(U.admin))
      .send({ rollNumber: 'R001-A', registrationNumber: `REG1A-${RUN}`, departmentId: deptId });
    expect(goodPatch.status).toBe(200);
    expect(goodPatch.body.rollNumber).toBe('R001-A');

    // Bulk status skips self and owner
    const suspend = await request(testApp)
      .post(`${base}/members/bulk-status`)
      .set(await as(U.admin))
      .send({ status: 'suspended', userIds: [U.admin, U.owner, U.s1, U.s2] });
    expect(suspend.status).toBe(200);
    expect(suspend.body.changed).toBe(2);
    expect(suspend.body.skipped).toBe(2);

    const restore = await request(testApp)
      .post(`${base}/members/bulk-status`)
      .set(await as(U.admin))
      .send({ status: 'active', userIds: [U.s1, U.s2] });
    expect(restore.status).toBe(200);
    expect(restore.body.changed).toBe(2);
  });

  it('8. faculty assignments support multi-subject per batch and enforce org/role isolation', async () => {
    const a1 = await request(testApp)
      .post(`${base}/faculty-assignments`)
      .set(await as(U.admin))
      .send({ batchId, userId: U.faculty, subjectId: subj1Id, semesterId: sem1Id, roleLabel: 'Course Lead' });
    expect(a1.status).toBe(201);

    const a2 = await request(testApp)
      .post(`${base}/faculty-assignments`)
      .set(await as(U.admin))
      .send({ batchId, userId: U.faculty, subjectId: subj2Id, semesterId: sem1Id, roleLabel: 'Lab Instructor' });
    expect(a2.status).toBe(201);

    const dup = await request(testApp)
      .post(`${base}/faculty-assignments`)
      .set(await as(U.admin))
      .send({ batchId, userId: U.faculty, subjectId: subj1Id, semesterId: sem1Id });
    expect(dup.status).toBe(409);

    const stuAssign = await request(testApp)
      .post(`${base}/faculty-assignments`)
      .set(await as(U.admin))
      .send({ batchId, userId: U.s1, subjectId: subj1Id });
    expect(stuAssign.status).toBe(400);

    const crossAssign = await request(testApp)
      .post(`${base}/faculty-assignments`)
      .set(await as(U.admin))
      .send({ batchId, userId: U.facB, subjectId: subj1Id });
    expect(crossAssign.status).toBe(400);

    const list = await request(testApp)
      .get(`${base}/faculty-assignments?batchId=${batchId}`)
      .set(await as(U.admin));
    expect(list.status).toBe(200);
    expect(list.body).toHaveLength(2);

    const crossDel = await request(testApp)
      .delete(`${base}/faculty-assignments/${a1.body.id}`)
      .set(await as(U.ownerB));
    expect(crossDel.status).toBe(403);

    const delOk = await request(testApp)
      .delete(`${base}/faculty-assignments/${a1.body.id}`)
      .set(await as(U.admin));
    expect(delOk.status).toBe(204);
  });
});
