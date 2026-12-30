/**
 * College email join requests integration tests.
 * Runs against disposable local PG17 with full RLS, triggers, seat limits,
 * batch/section/course assignment, and cross-college tenant isolation.
 */
import crypto from 'crypto';
import { SignJWT } from 'jose';
import request from 'supertest';
import { app } from '../app';
import { pool } from '../db';

const SECRET = new TextEncoder().encode(process.env.SUPABASE_JWT_SECRET!);
const ISSUER = `${(process.env.SUPABASE_URL ?? 'http://supabase.test').replace(/\/+$/, '')}/auth/v1`;

async function token(sub: string) {
  return new SignJWT({ role: 'authenticated' })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(sub)
    .setIssuer(ISSUER)
    .setAudience('authenticated')
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(SECRET);
}

const as = async (who: string) => ({ Authorization: `Bearer ${await token(who)}` });

const RUN = crypto.randomUUID().slice(0, 8);
const U = {
  ownerA: crypto.randomUUID(),
  facultyA: crypto.randomUUID(),
  student1: crypto.randomUUID(),
  student2: crypto.randomUUID(),
  student3: crypto.randomUUID(),
  overflowStudent: crypto.randomUUID(),
  ownerB: crypto.randomUUID(),
};

const ORG_A = crypto.randomUUID();
const ORG_A2 = crypto.randomUUID();
const ORG_B = crypto.randomUUID();
const ORG_PAUSED = crypto.randomUUID();

let deptId: string;
let batchId: string;
let sectionId: string;
let courseId: string;

beforeAll(async () => {
  const people = [
    { id: U.ownerA, email: `ownera.${RUN}@alpha.edu`, name: 'Alpha Owner' },
    { id: U.facultyA, email: `faca.${RUN}@alpha.edu`, name: 'Alpha Faculty' },
    { id: U.student1, email: `stu1.${RUN}@personal.example`, name: 'Sonia Verma' },
    { id: U.student2, email: `stu2.${RUN}@personal.example`, name: 'Rahul Iyer' },
    { id: U.student3, email: `stu3.${RUN}@personal.example`, name: 'Neha Kulkarni' },
    { id: U.overflowStudent, email: `stu4.${RUN}@personal.example`, name: 'Vikram Dev' },
    { id: U.ownerB, email: `ownerb.${RUN}@beta.edu`, name: 'Beta Owner' },
  ];
  for (const u of people) {
    await pool.query(`insert into auth.users (id, email, email_confirmed_at) values ($1, $2, now())`, [u.id, u.email]);
    await pool.query(`insert into public.users (id, email, full_name) values ($1, $2, $3)`, [u.id, u.email, u.name]);
  }

  await pool.query(
    `insert into campus.organizations (id, slug, name, email_domains, status, seat_limit)
     values
       ($1, $5, 'Alpha Engineering College', array['alpha.edu', 'shared.edu'], 'active', 2),
       ($2, $6, 'Alpha South Campus', array['shared.edu'], 'active', 50),
       ($3, $7, 'Beta Institute', array['beta.edu'], 'active', 50),
       ($4, $8, 'Paused College', array['paused.edu'], 'suspended', 50)`,
    [ORG_A, ORG_A2, ORG_B, ORG_PAUSED, `alpha-${RUN}`, `alpha2-${RUN}`, `beta-${RUN}`, `paused-${RUN}`]
  );

  await pool.query(
    `insert into campus.org_memberships (org_id, user_id, role, status)
     values ($1, $2, 'owner', 'active'), ($1, $3, 'faculty', 'active'), ($4, $5, 'owner', 'active')`,
    [ORG_A, U.ownerA, U.facultyA, ORG_B, U.ownerB]
  );

  deptId = (
    await pool.query<{ id: string }>(
      `insert into campus.departments (org_id, name, code) values ($1, 'Computer Science', 'CSE') returning id`,
      [ORG_A]
    )
  ).rows[0].id;

  batchId = (
    await pool.query<{ id: string }>(
      `insert into campus.batches (org_id, department_id, name, graduation_year) values ($1, $2, 'CSE 2027', 2027) returning id`,
      [ORG_A, deptId]
    )
  ).rows[0].id;

  sectionId = (
    await pool.query<{ id: string }>(
      `insert into campus.sections (org_id, batch_id, name) values ($1, $2, 'A') returning id`,
      [ORG_A, batchId]
    )
  ).rows[0].id;

  courseId = crypto.randomUUID();
  await pool.query(
    `insert into public.courses (id, slug, title, description, difficulty_level, is_published, visibility, owner_org_id)
     values ($1, $2, 'DSA Foundation', 'Core algorithms & structures', 'beginner', true, 'org', $3)`,
    [courseId, `dsa-found-${RUN}`, ORG_A]
  );
  await pool.query(
    `insert into public.chapters (id, course_id, chapter_number, title, is_active)
     values (gen_random_uuid(), $1, 1, 'Arrays & Hashing', true)`,
    [courseId]
  );
});

afterAll(async () => {
  await pool.end();
});

describe('College email join requests workflow & security', () => {
  let student1RequestId: string;
  let student2RequestId: string;
  let cancelRequestId: string;

  test('email lookup matches active colleges, hides suspended ones, and supports multi-match disambiguation', async () => {
    const auth = await as(U.student1);

    const alphaMatch = await request(app)
      .get('/campus/v1/my/college-join-requests/lookup')
      .query({ email: 'sonia.cs@alpha.edu' })
      .set(auth);
    expect(alphaMatch.status).toBe(200);
    expect(alphaMatch.body.matches).toHaveLength(1);
    expect(alphaMatch.body.matches[0].orgId).toBe(ORG_A);

    const pausedMatch = await request(app)
      .get('/campus/v1/my/college-join-requests/lookup')
      .query({ email: 'student@paused.edu' })
      .set(auth);
    expect(pausedMatch.status).toBe(200);
    expect(pausedMatch.body.matches).toHaveLength(0);

    const multi = await request(app)
      .post('/campus/v1/my/college-join-requests')
      .set(auth)
      .send({ collegeEmail: 'student@shared.edu' });
    expect(multi.status).toBe(409);
    expect(multi.body.details?.code).toBe('MULTIPLE_COLLEGES');
    expect(multi.body.details?.matches).toHaveLength(2);
  });

  test('rejects unregistered domains with helpful 404', async () => {
    const res = await request(app)
      .post('/campus/v1/my/college-join-requests')
      .set(await as(U.student1))
      .send({ collegeEmail: 'user@notregistered.example' });
    expect(res.status).toBe(404);
  });

  test('student submits join request, duplicate pending fails with 409, and student can cancel own request', async () => {
    const auth = await as(U.student1);
    const created = await request(app)
      .post('/campus/v1/my/college-join-requests')
      .set(auth)
      .send({
        collegeEmail: 'sonia@alpha.edu',
        rollNumber: '23CS010',
        note: 'CSE Sec A incoming 2nd year student',
      });
    expect(created.status).toBe(201);
    expect(created.body.status).toBe('pending');
    expect(created.body.orgId).toBe(ORG_A);
    student1RequestId = created.body.id;

    const dup = await request(app)
      .post('/campus/v1/my/college-join-requests')
      .set(auth)
      .send({ collegeEmail: 'sonia@alpha.edu' });
    expect(dup.status).toBe(409);

    // Cancel workflow using student3
    const auth3 = await as(U.student3);
    const cRes = await request(app)
      .post('/campus/v1/my/college-join-requests')
      .set(auth3)
      .send({ collegeEmail: 'neha@alpha.edu' });
    expect(cRes.status).toBe(201);
    cancelRequestId = cRes.body.id;

    const delRes = await request(app)
      .delete(`/campus/v1/my/college-join-requests/${cancelRequestId}`)
      .set(auth3);
    expect(delRes.status).toBe(200);
    expect(delRes.body.status).toBe('cancelled');
  });

  test('DB trigger blocks student from self-approving request and API blocks faculty / cross-tenant access', async () => {
    // Attempt direct SQL status bump under RLS as student1
    const c = await pool.connect();
    try {
      await c.query('begin');
      await c.query(`set local role authenticated`);
      await c.query(`select set_config('request.jwt.claims', $1, true)`, [
        JSON.stringify({ sub: U.student1, role: 'authenticated' }),
      ]);
      await expect(
        c.query(`update campus.college_join_requests set status = 'approved' where id = $1`, [student1RequestId])
      ).rejects.toThrow();
      await c.query('rollback');
    } finally {
      c.release();
    }

    // Faculty (no members.manage) cannot list or approve
    const facList = await request(app)
      .get(`/campus/v1/orgs/${ORG_A}/join-requests`)
      .set(await as(U.facultyA));
    expect(facList.status).toBe(403);

    // College B owner cannot view or approve College A request
    const crossList = await request(app)
      .get(`/campus/v1/orgs/${ORG_A}/join-requests`)
      .set(await as(U.ownerB));
    expect(crossList.status).toBe(403);

    const crossApprove = await request(app)
      .post(`/campus/v1/orgs/${ORG_A}/join-requests/${student1RequestId}/approve`)
      .set(await as(U.ownerB))
      .send({ role: 'student' });
    expect(crossApprove.status).toBe(403);
  });

  test('admin sees pending count and assignable courses/batches, approves with batch + section + course, and student receives course', async () => {
    const ownerAuth = await as(U.ownerA);

    const listRes = await request(app)
      .get(`/campus/v1/orgs/${ORG_A}/join-requests`)
      .set(ownerAuth);
    expect(listRes.status).toBe(200);
    expect(listRes.body.pendingCount).toBe(1);
    expect(listRes.body.requests[0].id).toBe(student1RequestId);

    const optRes = await request(app)
      .get(`/campus/v1/orgs/${ORG_A}/join-requests/options`)
      .set(ownerAuth);
    expect(optRes.status).toBe(200);
    expect(optRes.body.batches.some((b: { id: string }) => b.id === batchId)).toBe(true);
    expect(optRes.body.courses.some((c: { id: string }) => c.id === courseId)).toBe(true);

    // Assigning course without batch is rejected clearly
    const noBatchRes = await request(app)
      .post(`/campus/v1/orgs/${ORG_A}/join-requests/${student1RequestId}/approve`)
      .set(ownerAuth)
      .send({ role: 'student', courseIds: [courseId] });
    expect(noBatchRes.status).toBe(400);

    const approveRes = await request(app)
      .post(`/campus/v1/orgs/${ORG_A}/join-requests/${student1RequestId}/approve`)
      .set(ownerAuth)
      .send({
        role: 'student',
        rollNumber: '23CS010',
        departmentId: deptId,
        batchId,
        sectionId,
        courseIds: [courseId],
        decisionNote: 'Welcome to Alpha CSE!',
      });
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.status).toBe('approved');

    // Student sees membership in /me and assigned course in /my/courses & /my/college-join-requests
    const stuAuth = await as(U.student1);
    const meRes = await request(app).get('/campus/v1/me').set(stuAuth);
    expect(meRes.status).toBe(200);
    expect(meRes.body.memberships.some((m: { orgId: string; rollNumber: string }) => m.orgId === ORG_A && m.rollNumber === '23CS010')).toBe(true);

    const coursesRes = await request(app).get('/campus/v1/my/course-assignments').set(stuAuth);
    expect(coursesRes.status).toBe(200);
    expect(coursesRes.body.some((ca: { courseId: string }) => ca.courseId === courseId)).toBe(true);

    const myReqRes = await request(app).get('/campus/v1/my/college-join-requests').set(stuAuth);
    expect(myReqRes.status).toBe(200);
    expect(myReqRes.body.requests[0].assignedBatchName).toBe('CSE 2027');
    expect(myReqRes.body.requests[0].assignedSectionName).toBe('A');
    expect(myReqRes.body.requests[0].assignedCourses[0].title).toBe('DSA Foundation');
  });

  test('denying request notifies student without creating membership, and student can submit again later', async () => {
    const auth2 = await as(U.student2);
    const created = await request(app)
      .post('/campus/v1/my/college-join-requests')
      .set(auth2)
      .send({ collegeEmail: 'rahul@alpha.edu' });
    expect(created.status).toBe(201);
    student2RequestId = created.body.id;

    const denyRes = await request(app)
      .post(`/campus/v1/orgs/${ORG_A}/join-requests/${student2RequestId}/deny`)
      .set(await as(U.ownerA))
      .send({ decisionNote: 'Please include your admission roll number.' });
    expect(denyRes.status).toBe(200);
    expect(denyRes.body.status).toBe('denied');

    const meRes = await request(app).get('/campus/v1/me').set(auth2);
    expect(meRes.body.memberships).toHaveLength(0);

    // Resubmit after denial with roll number, then approve
    const retry = await request(app)
      .post('/campus/v1/my/college-join-requests')
      .set(auth2)
      .send({ collegeEmail: 'rahul@alpha.edu', rollNumber: '23CS010' }); // deliberately same roll as student1
    expect(retry.status).toBe(201);

    // Duplicate roll number returns 409 conflict
    const dupRoll = await request(app)
      .post(`/campus/v1/orgs/${ORG_A}/join-requests/${retry.body.id}/approve`)
      .set(await as(U.ownerA))
      .send({ role: 'student', rollNumber: '23CS010' });
    expect(dupRoll.status).toBe(409);

    // Unique roll number fills seat #2
    const okApprove = await request(app)
      .post(`/campus/v1/orgs/${ORG_A}/join-requests/${retry.body.id}/approve`)
      .set(await as(U.ownerA))
      .send({ role: 'student', rollNumber: '23CS011', batchId });
    expect(okApprove.status).toBe(200);

    // Seat #3 respects seat_limit = 2
    const auth4 = await as(U.overflowStudent);
    const overReq = await request(app)
      .post('/campus/v1/my/college-join-requests')
      .set(auth4)
      .send({ collegeEmail: 'vikram@alpha.edu' });
    expect(overReq.status).toBe(201);

    const overApprove = await request(app)
      .post(`/campus/v1/orgs/${ORG_A}/join-requests/${overReq.body.id}/approve`)
      .set(await as(U.ownerA))
      .send({ role: 'student', rollNumber: '23CS099' });
    expect(overApprove.status).toBe(409);
  });
});
