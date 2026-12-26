/**
 * Focused W11 integration tests for apps/campus-api/src/routes/analyticsV2.ts
 * Runs directly against disposable PG17 database lh_w11 (NEVER live/Supabase DBs).
 */
import crypto from 'crypto';
import express from 'express';
import 'express-async-errors';
import { SignJWT } from 'jose';
import request from 'supertest';

const DB_URL = process.env.DATABASE_URL ?? '';
if (!DB_URL.includes('lh_w11') && !DB_URL.includes('forge_db_test')) {
  throw new Error(`w11Analytics.test.ts MUST run against a disposable test DB, refusing DATABASE_URL=${DB_URL || '(empty)'}`);
}

import { requireUser } from '../auth';
import { requireActiveCollege } from '../collegeStatus';
import { rejectSuspended } from '../controls';
import { pool } from '../db';
import { errorHandler } from '../errors';
import { analyticsV2Router } from '../routes/analyticsV2';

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
api.use('/orgs/:orgId/analytics-v2', analyticsV2Router);
testApp.use('/campus/v1', api);
testApp.use(errorHandler);

const RUN = crypto.randomBytes(4).toString('hex');
const ORG_A = crypto.randomUUID();
const ORG_B = crypto.randomUUID();
const DEPT_A = crypto.randomUUID();
const SUBJ_A = crypto.randomUUID();
const YEAR_A = crypto.randomUUID();
const SEM_A = crypto.randomUUID();
const BATCH_A = crypto.randomUUID();
const TEST_A = crypto.randomUUID();
const Q1 = crypto.randomUUID();
const Q2 = crypto.randomUUID();
const ASSIGN_A = crypto.randomUUID();
const CENTRE_A = crypto.randomUUID();
const ROOM_A = crypto.randomUUID();
const SESSION_A = crypto.randomUUID();

const U = {
  adminA: crypto.randomUUID(),
  stu1: crypto.randomUUID(),
  stu2: crypto.randomUUID(),
  stu3: crypto.randomUUID(),
  stu4: crypto.randomUUID(),
  adminB: crypto.randomUUID(),
};

let co1Id = '';
let schemeId = '';
let remedialId = '';

beforeAll(async () => {
  for (const [name, id] of Object.entries(U)) {
    const email = `${name.toLowerCase()}.${RUN}@w11.test`;
    await pool.query(`insert into auth.users (id, email, email_confirmed_at) values ($1, $2, now())`, [id, email]);
    await pool.query(`insert into public.users (id, email, full_name) values ($1, $2, $3)`, [id, email, `W11 ${name}`]);
  }
  await pool.query(`insert into campus.organizations (id, slug, name) values ($1, $2, 'W11 Org A'), ($3, $4, 'W11 Org B')`, [
    ORG_A, `w11-a-${RUN}`, ORG_B, `w11-b-${RUN}`,
  ]);
  await pool.query(
    `insert into campus.org_memberships (org_id, user_id, role, status, roll_number) values
     ($1, $2, 'admin', 'active', null),
     ($1, $3, 'student', 'active', 'CS01'),
     ($1, $4, 'student', 'active', 'CS02'),
     ($1, $5, 'student', 'active', 'CS03'),
     ($1, $6, 'student', 'active', 'CS04'),
     ($7, $8, 'admin', 'active', null)`,
    [ORG_A, U.adminA, U.stu1, U.stu2, U.stu3, U.stu4, ORG_B, U.adminB],
  );
  await pool.query(`insert into campus.departments (id, org_id, name, code) values ($1, $2, 'Computer Science', 'CSE')`, [DEPT_A, ORG_A]);
  await pool.query(`insert into campus.subjects (id, org_id, department_id, code, name, credits) values ($1, $2, $3, 'CS301', 'DSA', 4)`, [SUBJ_A, ORG_A, DEPT_A]);
  await pool.query(`insert into campus.academic_years (id, org_id, name, starts_on, ends_on, is_current) values ($1, $2, '2026-27', '2026-07-01', '2027-06-30', true)`, [YEAR_A, ORG_A]);
  await pool.query(`insert into campus.semesters (id, org_id, academic_year_id, number, label, starts_on, ends_on) values ($1, $2, $3, 1, 'Sem 1', '2026-07-01', '2026-12-31')`, [SEM_A, ORG_A, YEAR_A]);
  await pool.query(`insert into campus.batches (id, org_id, department_id, name) values ($1, $2, $3, 'CSE-2026')`, [BATCH_A, ORG_A, DEPT_A]);
  await pool.query(
    `insert into campus.batch_members (batch_id, org_id, user_id) values ($1,$2,$3),($1,$2,$4),($1,$2,$5),($1,$2,$6)`,
    [BATCH_A, ORG_A, U.stu1, U.stu2, U.stu3, U.stu4],
  );
  await pool.query(`insert into public.tests (id, owner_org_id, slug, title, duration_seconds, is_published) values ($1, $2, $3, 'W11 Test', 1800, true)`, [
    TEST_A, ORG_A, `w11-t-${RUN}`,
  ]);
  await pool.query(
    `insert into public.testseries_questions (id, owner_org_id, question_type, body, options, correct_options, marks, topic, tags, author_id) values
     ($1, $3, 'mcq', 'What is O(log n)?', '[{"id":"a","text":"Binary search"},{"id":"b","text":"Bubble sort"}]'::jsonb, '["a"]'::jsonb, 5, 'complexity', array['algorithms'], $4),
     ($2, $3, 'mcq', 'LIFO structure?', '[{"id":"a","text":"Queue"},{"id":"b","text":"Stack"}]'::jsonb, '["b"]'::jsonb, 5, 'stacks', array['ds'], $4)`,
    [Q1, Q2, ORG_A, U.adminA],
  );
  await pool.query(
    `insert into public.test_questions (test_id, question_id, sort_order) values ($1, $2, 1), ($1, $3, 2)`,
    [TEST_A, Q1, Q2],
  );
  await pool.query(
    `insert into campus.assignments (id, org_id, batch_id, department_id, subject_id, academic_year_id, semester_id, test_id, title, opens_at, closes_at, status, created_by)
     values ($1, $2, $3, $4, $5, $6, $7, $8, 'W11 Midterm', now() - interval '2 days', now() - interval '1 hour', 'published', $9)`,
    [ASSIGN_A, ORG_A, BATCH_A, DEPT_A, SUBJ_A, YEAR_A, SEM_A, TEST_A, U.adminA],
  );

  // Create exam centre/room/session + attendance
  await pool.query(`insert into campus.exam_centres (id, org_id, name, code) values ($1, $2, 'Main Block', 'MAIN')`, [CENTRE_A, ORG_A]);
  await pool.query(`insert into campus.exam_rooms (id, org_id, centre_id, name, code, room_type, seating_capacity) values ($1, $2, $3, 'Hall 1', 'H1', 'hall', 60)`, [ROOM_A, ORG_A, CENTRE_A]);
  await pool.query(
    `insert into campus.exam_sessions (id, org_id, assignment_id, room_id, session_label, starts_at, ends_at, status, delay_minutes)
     values ($1, $2, $3, $4, 'Morning', now() - interval '2 days', now() - interval '1 day', 'completed', 10)`,
    [SESSION_A, ORG_A, ASSIGN_A, ROOM_A],
  );

  const studentScores = [
    { u: U.stu1, score: 10, a1: 'a', a2: 'b', t1: 30, t2: 45, att: 'present' },
    { u: U.stu2, score: 10, a1: 'a', a2: 'b', t1: 35, t2: 50, att: 'present' },
    { u: U.stu3, score: 5, a1: 'a', a2: 'a', t1: 60, t2: 90, att: 'late' },
    { u: U.stu4, score: 0, a1: 'b', a2: 'a', t1: 80, t2: 110, att: 'absent' },
  ];
  for (const s of studentScores) {
    const attId = crypto.randomUUID();
    const answers = [
      { question_id: Q1, status: 'answered', selected_options: [s.a1], nat_value: null },
      { question_id: Q2, status: 'answered', selected_options: [s.a2], nat_value: null },
    ];
    await pool.query(
      `insert into public.test_attempts (id, user_id, test_id, org_id, assignment_id, status, started_at, expires_at, submitted_at, score, total_questions, total_marks, answers)
       values ($1, $2, $3, $4, $5, 'completed', now() - interval '2 hours', now() - interval '1 hour', now() - interval '90 minutes', $6, 2, 10, $7::jsonb)`,
      [attId, s.u, TEST_A, ORG_A, ASSIGN_A, s.score, JSON.stringify(answers)],
    );
    await pool.query(
      `insert into public.test_attempt_questions (attempt_id, question_id, sort_order, question_type, body, options, correct_options, marks, topic, tags) values
       ($1, $2, 1, 'mcq', 'What is O(log n)?', '[{"id":"a","text":"Binary search"},{"id":"b","text":"Bubble sort"}]'::jsonb, '["a"]'::jsonb, 5, 'complexity', array['algorithms']),
       ($1, $3, 2, 'mcq', 'LIFO structure?', '[{"id":"a","text":"Queue"},{"id":"b","text":"Stack"}]'::jsonb, '["b"]'::jsonb, 5, 'stacks', array['ds'])`,
      [attId, Q1, Q2],
    );
    await pool.query(
      `insert into campus.question_response_timings (org_id, attempt_id, question_id, elapsed_seconds) values ($1, $2, $3, $4), ($1, $2, $5, $6)`,
      [ORG_A, attId, Q1, s.t1, Q2, s.t2],
    );
    await pool.query(
      `insert into campus.exam_attendance (org_id, assignment_id, session_id, user_id, status) values ($1, $2, $3, $4, $5)`,
      [ORG_A, ASSIGN_A, SESSION_A, s.u, s.att],
    );
  }
});

afterAll(async () => {
  await pool.end();
});

describe('W11 analyticsV2Router integration', () => {
  test('denies cross-org access and student access', async () => {
    const cross = await request(testApp)
      .get(`/campus/v1/orgs/${ORG_A}/analytics-v2/institution/overview`)
      .set(await as(U.adminB));
    expect(cross.status).toBe(403);

    const stu = await request(testApp)
      .get(`/campus/v1/orgs/${ORG_A}/analytics-v2/institution/overview`)
      .set(await as(U.stu1));
    expect(stu.status).toBe(403);
  });

  test('computes assignment psychometrics over immutable snapshots', async () => {
    const res = await request(testApp)
      .get(`/campus/v1/orgs/${ORG_A}/analytics-v2/assignments/${ASSIGN_A}/psychometrics`)
      .set(await as(U.adminA));
    expect(res.status).toBe(200);
    expect(res.body.summary.submitted).toBe(4);
    expect(res.body.summary.highest).toBe(100);
    expect(res.body.summary.lowest).toBe(0);
    expect(res.body.questions).toHaveLength(2);
    expect(res.body.questions[0].responseTime.count).toBe(4);
  });

  test('returns student deep analytics with attendance correlation and readiness link', async () => {
    const res = await request(testApp)
      .get(`/campus/v1/orgs/${ORG_A}/analytics-v2/students/${U.stu1}/deep`)
      .set(await as(U.adminA));
    expect(res.status).toBe(200);
    expect(res.body.accuracy).toBe(100);
    expect(res.body.placementReadiness.href).toContain(`/orgs/${ORG_A}/placements`);
  });

  test('manages CO/PO attainment and CIA schemes', async () => {
    const createCo = await request(testApp)
      .post(`/campus/v1/orgs/${ORG_A}/analytics-v2/course-outcomes`)
      .set(await as(U.adminA))
      .send({ subjectId: SUBJ_A, code: 'CO1', description: 'Complexity analysis', targetPercent: 60, poMappings: { PO1: 3, PO2: 2 } });
    expect(createCo.status).toBe(201);
    co1Id = createCo.body.id;

    const mapQ = await request(testApp)
      .put(`/campus/v1/orgs/${ORG_A}/analytics-v2/questions/${Q1}/co-mappings`)
      .set(await as(U.adminA))
      .send({ mappings: [{ coId: co1Id, weight: 1 }] });
    expect(mapQ.status).toBe(200);

    const att = await request(testApp)
      .get(`/campus/v1/orgs/${ORG_A}/analytics-v2/co-attainment?subjectId=${SUBJ_A}`)
      .set(await as(U.adminA));
    expect(att.status).toBe(200);
    expect(att.body.courseOutcomes[0].attainmentPercent).toBe(75);
    expect(att.body.programOutcomes[0].poCode).toBe('PO1');

    const createCia = await request(testApp)
      .post(`/campus/v1/orgs/${ORG_A}/analytics-v2/cia-schemes`)
      .set(await as(U.adminA))
      .send({
        subjectId: SUBJ_A,
        academicYearId: YEAR_A,
        semesterId: SEM_A,
        name: 'DSA Internal',
        components: [{ label: 'Midterm', assignmentIds: [ASSIGN_A], weightPercent: 100, maxMarks: 10 }],
      });
    expect(createCia.status).toBe(201);
    schemeId = createCia.body.id;

    const cia = await request(testApp)
      .get(`/campus/v1/orgs/${ORG_A}/analytics-v2/cia-schemes/${schemeId}/compute`)
      .set(await as(U.adminA));
    expect(cia.status).toBe(200);
    expect(cia.body.rows.length).toBeGreaterThanOrEqual(4);
  });

  test('detects weak students and creates/updates remedial plan', async () => {
    const weak = await request(testApp)
      .get(`/campus/v1/orgs/${ORG_A}/analytics-v2/weak-students?threshold=60`)
      .set(await as(U.adminA));
    expect(weak.status).toBe(200);
    expect(weak.body.rows.some((r: { userId: string }) => r.userId === U.stu4)).toBe(true);

    const createPlan = await request(testApp)
      .post(`/campus/v1/orgs/${ORG_A}/analytics-v2/remedial-plans`)
      .set(await as(U.adminA))
      .send({ title: 'DSA Remedial Batch', subjectId: SUBJ_A, sourceAssignmentId: ASSIGN_A, studentIds: [U.stu3, U.stu4], reason: 'Below 60%' });
    expect(createPlan.status).toBe(201);
    remedialId = createPlan.body.id;

    const patchPlan = await request(testApp)
      .patch(`/campus/v1/orgs/${ORG_A}/analytics-v2/remedial-plans/${remedialId}`)
      .set(await as(U.adminA))
      .send({ status: 'completed' });
    expect(patchPlan.status).toBe(200);
    expect(patchPlan.body.status).toBe('completed');
  });

  test('returns institution compare, faculty activity, centre performance, bank stats, and CSV accreditation export', async () => {
    const bank = await request(testApp)
      .get(`/campus/v1/orgs/${ORG_A}/analytics-v2/question-bank-stats`)
      .set(await as(U.adminA));
    expect(bank.status).toBe(200);
    expect(bank.body.rows.length).toBe(2);

    const compare = await request(testApp)
      .get(`/campus/v1/orgs/${ORG_A}/analytics-v2/institution/compare?groupBy=department`)
      .set(await as(U.adminA));
    expect(compare.status).toBe(200);
    expect(compare.body.rows[0].label).toBe('Computer Science');

    const faculty = await request(testApp)
      .get(`/campus/v1/orgs/${ORG_A}/analytics-v2/institution/faculty-activity`)
      .set(await as(U.adminA));
    expect(faculty.status).toBe(200);
    expect(faculty.body.faculty[0].questionsAuthored).toBe(2);

    const centres = await request(testApp)
      .get(`/campus/v1/orgs/${ORG_A}/analytics-v2/centres/performance`)
      .set(await as(U.adminA));
    expect(centres.status).toBe(200);
    expect(centres.body.centres[0].code).toBe('MAIN');

    const csv = await request(testApp)
      .get(`/campus/v1/orgs/${ORG_A}/analytics-v2/accreditation-report?format=csv`)
      .set(await as(U.adminA));
    expect(csv.status).toBe(200);
    expect(csv.headers['content-type']).toContain('text/csv');
    expect(csv.text).toContain('CO Attainment');
    expect(csv.text).toContain('CO1');
  });
});
