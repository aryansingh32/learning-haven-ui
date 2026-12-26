/**
 * W5 Exam Builder, Audience, Eligibility, Rules, Snapshots & Templates API tests.
 * Runs via supertest against disposable local PG17 database (`lh_w5`).
 */
import crypto from 'crypto';
import express from 'express';
import 'express-async-errors';
import { SignJWT } from 'jose';
import request from 'supertest';
import { requireUser } from '../auth';
import { requireActiveCollege } from '../collegeStatus';
import { rejectSuspended, requireOrgModule } from '../controls';
import { pool } from '../db';
import { errorHandler } from '../errors';
import { examBuilderRouter } from '../routes/examBuilder';

function createTestApp() {
  const app = express();
  app.use(express.json({ limit: '3mb' }));
  app.use(
    '/campus/v1/orgs/:orgId/exam-builder',
    requireUser,
    rejectSuspended,
    requireActiveCollege,
    requireOrgModule('exam-builder'),
    examBuilderRouter
  );
  app.use(errorHandler);
  return app;
}

const app = createTestApp();
const SECRET = new TextEncoder().encode(process.env.SUPABASE_JWT_SECRET!);
const ISSUER = 'http://supabase.test/auth/v1';

async function as(userId: string) {
  const token = await new SignJWT({ role: 'authenticated' })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(userId)
    .setIssuer(ISSUER)
    .setAudience('authenticated')
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(SECRET);
  return { Authorization: `Bearer ${token}` };
}

const tag = crypto.randomBytes(4).toString('hex');
const ORG_A = crypto.randomUUID();
const ORG_B = crypto.randomUUID();
const DEPT_SCHOOL = crypto.randomUUID();
const DEPT_CSE = crypto.randomUUID();
const DEPT_ECE = crypto.randomUUID();
const AY_ID = crypto.randomUUID();
const SEM_ID = crypto.randomUUID();
const SUB_ID = crypto.randomUUID();
const BATCH_ID = crypto.randomUUID();
const SECTION_ID = crypto.randomUUID();
const TEST_ID = crypto.randomUUID();
const SECTION_TEST_ID = crypto.randomUUID();
const GROUP_ID = crypto.randomUUID();
const COURSE_ID = crypto.randomUUID();

const U = {
  owner: crypto.randomUUID(),
  controller: crypto.randomUUID(),
  faculty1: crypto.randomUUID(),
  faculty2: crypto.randomUUID(),
  stuEligible: crypto.randomUUID(),
  stuLowCgpa: crypto.randomUUID(),
  stuExcluded: crypto.randomUUID(),
  adminB: crypto.randomUUID(),
};

let examId = '';
let templateId = '';

beforeAll(async () => {
  for (const [k, id] of Object.entries(U)) {
    const email = `${k}-${tag}@w5.edu`;
    await pool.query(`insert into auth.users (id, email, email_confirmed_at) values ($1, $2, now())`, [id, email]);
    await pool.query(`insert into public.users (id, email, full_name) values ($1, $2, $3)`, [id, email, k]);
  }
  await pool.query(
    `insert into campus.organizations (id, slug, name) values ($1, $3, 'W5 College A'), ($2, $4, 'W5 College B')`,
    [ORG_A, ORG_B, `w5-a-${tag}`, `w5-b-${tag}`]
  );
  await pool.query(
    `insert into campus.departments (id, org_id, name, code, kind) values
       ($1, $3, 'Engineering', $4, 'school'),
       ($2, $3, 'ECE', $5, 'department')`,
    [DEPT_SCHOOL, DEPT_ECE, ORG_A, `EN${tag.slice(0, 4)}`, `EC${tag.slice(0, 4)}`]
  );
  await pool.query(
    `insert into campus.departments (id, org_id, name, code, kind, parent_id) values ($1, $2, 'CSE Branch', $3, 'branch', $4)`,
    [DEPT_CSE, ORG_A, `CS${tag.slice(0, 4)}`, DEPT_SCHOOL]
  );
  await pool.query(
    `insert into campus.academic_years (id, org_id, name, starts_on, ends_on, is_current) values ($1, $2, $3, '2026-07-01', '2027-06-30', true)`,
    [AY_ID, ORG_A, `AY-${tag}`]
  );
  await pool.query(
    `insert into campus.semesters (id, org_id, academic_year_id, number, label, starts_on, ends_on) values ($1, $2, $3, 1, 'Sem 1', '2026-07-01', '2026-12-15')`,
    [SEM_ID, ORG_A, AY_ID]
  );
  await pool.query(
    `insert into campus.subjects (id, org_id, department_id, code, name) values ($1, $2, $3, $4, 'Data Structures')`,
    [SUB_ID, ORG_A, DEPT_CSE, `DS${tag.slice(0, 4)}`]
  );
  await pool.query(
    `insert into campus.batches (id, org_id, department_id, name, academic_year_id, current_semester) values ($1, $2, $3, 'CSE 2026', $4, 1)`,
    [BATCH_ID, ORG_A, DEPT_CSE, AY_ID]
  );
  await pool.query(
    `insert into campus.sections (id, org_id, batch_id, name) values ($1, $2, $3, 'A')`,
    [SECTION_ID, ORG_A, BATCH_ID]
  );
  await pool.query(
    `insert into campus.org_memberships (org_id, user_id, role, department_id, roll_number, registration_number, cgpa, active_backlogs, tenth_percent, twelfth_percent) values
       ($1, $18, 'owner', null, null, null, null, null, null, null),
       ($1, $2, 'exam_controller', $8, null, null, null, null, null, null),
       ($1, $3, 'faculty', $8, null, null, null, null, null, null),
       ($1, $4, 'faculty', $9, null, null, null, null, null, null),
       ($1, $5, 'student', $8, $10, $11, 8.8, 0, 92, 91),
       ($1, $6, 'student', $8, $12, $13, 6.1, 2, 70, 68),
       ($1, $7, 'student', $8, $14, $15, 9.0, 0, 95, 94),
       ($16, $17, 'admin', null, null, null, null, null, null, null)`,
    [
      ORG_A, U.controller, U.faculty1, U.faculty2, U.stuEligible, U.stuLowCgpa, U.stuExcluded,
      DEPT_CSE, DEPT_ECE,
      `R1-${tag}`, `REG1-${tag}`, `R2-${tag}`, `REG2-${tag}`, `R3-${tag}`, `REG3-${tag}`,
      ORG_B, U.adminB, U.owner,
    ]
  );
  await pool.query(
    `insert into campus.batch_members (batch_id, org_id, user_id, section_id) values
       ($1, $2, $3, $6), ($1, $2, $4, $6), ($1, $2, $5, $6)`,
    [BATCH_ID, ORG_A, U.stuEligible, U.stuLowCgpa, U.stuExcluded, SECTION_ID]
  );
  await pool.query(
    `insert into public.courses (id, title, slug, owner_org_id, visibility, is_published) values ($1, 'Prereq Course', $2, $3, 'org', true)`,
    [COURSE_ID, `prereq-${tag}`, ORG_A]
  );
  await pool.query(
    `insert into public.course_enrollments (user_id, course_id, status, progress_percentage, completed_at) values ($1, $2, 'completed', 100, now())`,
    [U.stuEligible, COURSE_ID]
  );
  await pool.query(
    `insert into public.tests (id, slug, title, duration_seconds, owner_org_id, visibility, is_published) values ($1, $2, 'DS Test', 3600, $3, 'org', true)`,
    [TEST_ID, `ds-test-${tag}`, ORG_A]
  );
  await pool.query(
    `insert into public.test_sections (id, test_id, name, sort_order) values ($1, $2, 'Section A', 0)`,
    [SECTION_TEST_ID, TEST_ID]
  );
  await pool.query(
    `insert into public.question_groups (id, title, stimulus, owner_org_id, created_by) values ($1, 'Graph Passage', 'Read the following graph theory passage.', $2, $3)`,
    [GROUP_ID, ORG_A, U.faculty1]
  );
  const qId = crypto.randomUUID();
  await pool.query(
    `insert into public.testseries_questions (id, question_type, body, options, correct_options, marks, owner_org_id, question_group_id)
     values ($1, 'mcq', 'How many edges in K4?', '[{"id":"a","text":"6"},{"id":"b","text":"4"}]'::jsonb, '["a"]'::jsonb, 2, $2, $3)`,
    [qId, ORG_A, GROUP_ID]
  );
  await pool.query(
    `insert into public.test_questions (test_id, question_id, sort_order, section_id) values ($1, $2, 0, $3)`,
    [TEST_ID, qId, SECTION_TEST_ID]
  );
});

describe('W5 Exam Builder API', () => {
  test('returns presets and builder metadata', async () => {
    const auth = await as(U.faculty1);
    const presets = await request(app).get(`/campus/v1/orgs/${ORG_A}/exam-builder/presets`).set(auth);
    expect(presets.status).toBe(200);
    expect(presets.body.map((p: { id: string }) => p.id)).toEqual(
      expect.arrayContaining(['exam', 'homework', 'quiz', 'lab', 'placement'])
    );

    const meta = await request(app).get(`/campus/v1/orgs/${ORG_A}/exam-builder/meta`).set(auth);
    expect(meta.status).toBe(200);
    expect(meta.body.academicYears.length).toBeGreaterThanOrEqual(1);
    expect(meta.body.tests.length).toBeGreaterThanOrEqual(1);
  });

  test('creates exam with academic mapping, group config, rules, and eligibility', async () => {
    const auth = await as(U.faculty1);
    const res = await request(app)
      .post(`/campus/v1/orgs/${ORG_A}/exam-builder/exams`)
      .set(auth)
      .send({
        title: 'DS Mid-Sem Exam',
        preset: 'exam',
        examType: 'mid_sem',
        testId: TEST_ID,
        batchId: BATCH_ID,
        academicYearId: AY_ID,
        semesterId: SEM_ID,
        subjectId: SUB_ID,
        departmentId: DEPT_CSE,
        courseId: COURSE_ID,
        assignedFacultyId: U.faculty1,
        opensAt: new Date(Date.now() + 3_600_000).toISOString(),
        closesAt: new Date(Date.now() + 10_800_000).toISOString(),
        passingMarks: 20,
        isGroupExam: true,
        groupSize: 3,
        groupConfig: { teamSubmission: true, leaderSubmits: true, sharedGrading: true },
        navigationMode: 'sequential',
        allowBacktracking: false,
        timerMode: 'section',
        lateGraceSeconds: 300,
        difficultyDistribution: { easy: 30, medium: 50, hard: 20 },
        eligibility: { minCgpa: 7.0, maxBacklogs: 0, requiredCourseIds: [COURSE_ID], minAttendancePercent: 75 },
      });
    expect(res.status).toBe(201);
    expect(res.body.examState).toBe('draft');
    expect(res.body.isGroupExam).toBe(true);
    expect(res.body.groupSize).toBe(3);
    examId = res.body.id;
  });

  test('updates section configuration and reads linked passages', async () => {
    const auth = await as(U.faculty1);
    const sec = await request(app)
      .patch(`/campus/v1/orgs/${ORG_A}/exam-builder/exams/${examId}/sections/${SECTION_TEST_ID}`)
      .set(auth)
      .send({
        instructions: 'Solve all MCQs carefully.',
        isMandatory: true,
        passMarks: 5,
        negativeMarks: 0.5,
        optionalPickCount: 1,
        navLocked: true,
        sectionMarks: 20,
        difficultyDistribution: { easy: 50, medium: 50 },
      });
    expect(sec.status).toBe(200);
    expect(sec.body.navLocked).toBe(true);
    expect(sec.body.passMarks).toBe(5);

    const passages = await request(app).get(`/campus/v1/orgs/${ORG_A}/exam-builder/exams/${examId}/passages`).set(auth);
    expect(passages.status).toBe(200);
    expect(passages.body.linked.length).toBe(1);
    expect(passages.body.linked[0].title).toBe('Graph Passage');
  });

  test('supports include/exclude audiences, CSV bulk upload, special attempts, and eligible preview', async () => {
    const auth = await as(U.faculty1);

    // Include school (recursive covers DEPT_CSE)
    const inc = await request(app)
      .post(`/campus/v1/orgs/${ORG_A}/exam-builder/exams/${examId}/audiences`)
      .set(auth)
      .send({ targetType: 'department', targetId: DEPT_SCHOOL, include: true });
    expect(inc.status).toBe(201);

    // CSV exclude by rollNumber + registrationNumber
    const csv = `rollNumber\nR3-${tag}\nUNKNOWN-999`;
    const dry = await request(app)
      .post(`/campus/v1/orgs/${ORG_A}/exam-builder/exams/${examId}/audiences/csv`)
      .set(auth)
      .send({ csv, include: false, dryRun: true });
    expect(dry.status).toBe(200);
    expect(dry.body.matched).toBe(1);
    expect(dry.body.unmatched.length).toBe(1);

    const apply = await request(app)
      .post(`/campus/v1/orgs/${ORG_A}/exam-builder/exams/${examId}/audiences/csv`)
      .set(auth)
      .send({ csv, include: false, dryRun: false });
    expect(apply.status).toBe(201);
    expect(apply.body.added).toBe(1);

    // Grant special attempt for absentee
    const sa = await request(app)
      .post(`/campus/v1/orgs/${ORG_A}/exam-builder/exams/${examId}/special-attempts`)
      .set(auth)
      .send({ userId: U.stuLowCgpa, category: 'absentee', reason: 'Medical excuse verified', extraAttempts: 1 });
    expect(sa.status).toBe(201);

    // Preview eligibility
    const prev = await request(app)
      .get(`/campus/v1/orgs/${ORG_A}/exam-builder/exams/${examId}/eligible-preview`)
      .set(auth);
    expect(prev.status).toBe(200);
    expect(prev.body.summary.eligible).toBe(1);
    expect(prev.body.summary.excluded).toBe(1);
    expect(prev.body.summary.ineligible).toBe(1);
    expect(prev.body.unverifiedCriteria.length).toBe(1);
  });

  test('enforces state machine approval workflow and freezes immutable config snapshot', async () => {
    const facAuth = await as(U.faculty1);
    const ctrlAuth = await as(U.controller);

    // Faculty submits for review
    const review = await request(app)
      .post(`/campus/v1/orgs/${ORG_A}/exam-builder/exams/${examId}/state`)
      .set(facAuth)
      .send({ state: 'in_review' });
    expect(review.status).toBe(200);
    expect(review.body.examState).toBe('in_review');

    // Faculty cannot approve/publish
    const denied = await request(app)
      .post(`/campus/v1/orgs/${ORG_A}/exam-builder/exams/${examId}/state`)
      .set(facAuth)
      .send({ state: 'published' });
    expect(denied.status).toBe(403);

    // Exam controller approves & publishes -> auto-snapshots config
    const pub = await request(app)
      .post(`/campus/v1/orgs/${ORG_A}/exam-builder/exams/${examId}/state`)
      .set(ctrlAuth)
      .send({ state: 'published' });
    expect(pub.status).toBe(200);
    expect(pub.body.examState).toBe('published');
    expect(pub.body.approvedBy).toBe(U.controller);
    expect(pub.body.snapshotId).toBeTruthy();

    // Duplicate as linked retest
    const dup = await request(app)
      .post(`/campus/v1/orgs/${ORG_A}/exam-builder/exams/${examId}/duplicate`)
      .set(facAuth)
      .send({ title: 'DS Retest', examType: 'retest', parentExamId: examId });
    expect(dup.status).toBe(201);
    expect(dup.body.parentExamId).toBe(examId);
    expect(dup.body.examState).toBe('draft');
  });

  test('manages versioned templates with visibility permissions and instantiate flow', async () => {
    const fac1 = await as(U.faculty1);
    const fac2 = await as(U.faculty2);
    const orgB = await as(U.adminB);

    // Create private template from exam
    const created = await request(app)
      .post(`/campus/v1/orgs/${ORG_A}/exam-builder/templates`)
      .set(fac1)
      .send({
        name: 'Private Mid-Sem Blueprint',
        category: 'subject',
        visibility: 'private',
        sourceExamId: examId,
      });
    expect(created.status).toBe(201);
    templateId = created.body.id;

    // Faculty 2 cannot see Faculty 1 private template
    const list2 = await request(app).get(`/campus/v1/orgs/${ORG_A}/exam-builder/templates`).set(fac2);
    expect(list2.status).toBe(200);
    expect(list2.body.some((t: { id: string }) => t.id === templateId)).toBe(false);

    // Org B cannot access Org A templates
    const listB = await request(app).get(`/campus/v1/orgs/${ORG_A}/exam-builder/templates`).set(orgB);
    expect(listB.status).toBe(403);

    // Faculty cannot widen private template to org visibility without org.manage
    const deniedWiden = await request(app)
      .patch(`/campus/v1/orgs/${ORG_A}/exam-builder/templates/${templateId}`)
      .set(fac1)
      .send({ visibility: 'org', changeNote: 'Unauthorized widen' });
    expect(deniedWiden.status).toBe(403);

    // Owner (org.manage) widens template -> creates v2 immutable snapshot
    const upd = await request(app)
      .patch(`/campus/v1/orgs/${ORG_A}/exam-builder/templates/${templateId}`)
      .set(await as(U.owner))
      .send({ visibility: 'org', changeNote: 'Share across college' });
    expect(upd.status).toBe(200);
    expect(upd.body.version).toBe(2);

    const vers = await request(app).get(`/campus/v1/orgs/${ORG_A}/exam-builder/templates/${templateId}/versions`).set(fac2);
    expect(vers.status).toBe(200);
    expect(vers.body.length).toBe(2);

    // Instantiate draft exam from template
    const inst = await request(app)
      .post(`/campus/v1/orgs/${ORG_A}/exam-builder/templates/${templateId}/instantiate`)
      .set(fac2)
      .send({
        title: 'From Template Exam',
        testId: TEST_ID,
        batchId: BATCH_ID,
        opensAt: new Date(Date.now() + 7_200_000).toISOString(),
        closesAt: new Date(Date.now() + 14_400_000).toISOString(),
      });
    expect(inst.status).toBe(201);
    expect(inst.body.examState).toBe('draft');
  });
});
