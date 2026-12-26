/**
 * Focused W9 tests for apps/campus-api/src/routes/results.ts
 * - Pure unit tests cover grade-band mapping, competition ranking & percentile,
 *   amendment layering over immutable S1 snapshots (correct_key,
 *   withdraw_full_marks, withdraw_drop_total, bonus_marks), SpreadsheetML XML
 *   escaping & formula neutralization, and deterministic PDF 1.4 byte structure.
 * - DB/HTTP integration suite runs strictly against disposable PG17 db lh_w9
 *   (skipped unless DATABASE_URL targets lh_w9).
 */
import crypto from 'crypto';
import express from 'express';
import 'express-async-errors';
import { SignJWT } from 'jose';
import request from 'supertest';
import {
  buildMarksheetPdf,
  buildSpreadsheetXml,
  computeRanksAndPercentiles,
  DEFAULT_CBCS_BANDS,
  mapPercentToBand,
  neutralizeSpreadsheetCell,
  resultsRouter,
  scoreSnapshotWithAmendments,
  xmlEscape,
  type AmendmentRow,
  type SnapshotQuestionRow,
} from '../routes/results';
import { requireUser } from '../auth';
import { requireActiveCollege } from '../collegeStatus';
import { rejectSuspended } from '../controls';
import { pool } from '../db';
import { errorHandler } from '../errors';

describe('W9 pure helpers', () => {
  test('mapPercentToBand resolves exact bands, boundaries, and decimals', () => {
    expect(mapPercentToBand(100, DEFAULT_CBCS_BANDS).grade).toBe('O');
    expect(mapPercentToBand(90, DEFAULT_CBCS_BANDS).grade).toBe('O');
    expect(mapPercentToBand(89.99, DEFAULT_CBCS_BANDS).grade).toBe('A+');
    expect(mapPercentToBand(89.995, DEFAULT_CBCS_BANDS).grade).toBe('A+');
    expect(mapPercentToBand(39.9, DEFAULT_CBCS_BANDS).pass).toBe(false);
    expect(mapPercentToBand(-5, DEFAULT_CBCS_BANDS).grade).toBe('F');
  });

  test('computeRanksAndPercentiles uses standard competition rank and excludes absentees', () => {
    const ranks = computeRanksAndPercentiles([
      { studentId: 's1', totalMarks: 90, isAbsent: false },
      { studentId: 's2', totalMarks: 90, isAbsent: false },
      { studentId: 's3', totalMarks: 70, isAbsent: false },
      { studentId: 's4', totalMarks: 0, isAbsent: true },
    ]);
    expect(ranks.get('s1')).toEqual({ rank: 1, percentile: 100 });
    expect(ranks.get('s2')).toEqual({ rank: 1, percentile: 100 });
    expect(ranks.get('s3')).toEqual({ rank: 3, percentile: 33.33 });
    expect(ranks.get('s4')).toEqual({ rank: null, percentile: null });
  });

  test('scoreSnapshotWithAmendments layers all 4 amendment types without mutating input', () => {
    const snapshot: SnapshotQuestionRow[] = [
      {
        question_id: 'q1',
        question_type: 'mcq',
        body: 'Q1',
        options: [{ id: 'a', text: 'A' }, { id: 'b', text: 'B' }],
        correct_options: ['a'],
        nat_answer: null,
        nat_tolerance: 0,
        marks: 4,
        negative_marks: 1,
        text_answers: null,
        judge_config: null,
        sort_order: 0,
        section_name: 'Sec A',
      },
      {
        question_id: 'q2',
        question_type: 'mcq',
        body: 'Q2',
        options: [{ id: 'a', text: 'A' }, { id: 'b', text: 'B' }],
        correct_options: ['a'],
        nat_answer: null,
        nat_tolerance: 0,
        marks: 4,
        negative_marks: 1,
        text_answers: null,
        judge_config: null,
        sort_order: 1,
        section_name: 'Sec A',
      },
      {
        question_id: 'q3',
        question_type: 'mcq',
        body: 'Q3',
        options: [{ id: 'a', text: 'A' }, { id: 'b', text: 'B' }],
        correct_options: ['a'],
        nat_answer: null,
        nat_tolerance: 0,
        marks: 2,
        negative_marks: 0,
        text_answers: null,
        judge_config: null,
        sort_order: 2,
        section_name: 'Sec A',
      },
    ];

    const amendments: AmendmentRow[] = [
      {
        id: 'am1',
        question_id: 'q1',
        action: 'correct_key',
        amended_key: { correct_options: ['b'] },
        reason: 'Key corrected to B',
        approved_by: null,
        created_at: '2026-12-26T00:00:00Z',
      },
      {
        id: 'am2',
        question_id: 'q2',
        action: 'withdraw_full_marks',
        amended_key: {},
        reason: 'Ambiguous wording',
        approved_by: null,
        created_at: '2026-12-26T00:01:00Z',
      },
      {
        id: 'am3',
        question_id: 'q3',
        action: 'withdraw_drop_total',
        amended_key: {},
        reason: 'Out of syllabus',
        approved_by: null,
        created_at: '2026-12-26T00:02:00Z',
      },
      {
        id: 'am4',
        question_id: 'q1',
        action: 'bonus_marks',
        amended_key: { bonus: 1 },
        reason: 'Typo compensation',
        approved_by: null,
        created_at: '2026-12-26T00:03:00Z',
      },
    ];

    const scored = scoreSnapshotWithAmendments(
      snapshot,
      [{ question_id: 'q1', status: 'answered', selected_options: ['b'], nat_value: null }],
      amendments
    );

    // Original snapshot untouched
    expect(snapshot[0].correct_options).toEqual(['a']);
    // q1: 4 (corrected key) + 1 (bonus) = 5; q2: 4 (withdraw full); q3: dropped from total (max 8)
    expect(scored.finalMarks).toBe(9);
    expect(scored.maxMarks).toBe(8);
    expect(scored.perQuestion[2].dropped).toBe(true);
  });

  test('SpreadsheetML XML escaping and formula injection neutralization', () => {
    expect(neutralizeSpreadsheetCell('=CMD|"/c calc"!A0')).toBe("'=CMD|\"/c calc\"!A0");
    expect(neutralizeSpreadsheetCell('-2.5')).toBe('-2.5');
    expect(xmlEscape('<script>"a"&\'b\'</script>')).toBe('&lt;script&gt;&quot;a&quot;&amp;&apos;b&apos;&lt;/script&gt;');

    const xml = buildSpreadsheetXml('Midsem <1>', ['Name', 'Score'], [['=SUM(A1)', 88]]);
    expect(xml).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(xml).toContain('&apos;=SUM(A1)');
    expect(xml).toContain('<Data ss:Type="Number">88</Data>');
    expect(xml).not.toContain('Midsem <1>');
  });

  test('buildMarksheetPdf emits valid PDF 1.4 bytes with accurate xref offsets', () => {
    const buf = buildMarksheetPdf({
      orgName: 'Forge Institute of Technology (FIT)',
      studentName: 'Aarav Sharma',
      email: 'aarav@fit.edu',
      rollNumber: 'CSE-2026-001',
      registrationNumber: 'REG9988',
      departmentName: 'Computer Science',
      academicYearLabel: '2026-27',
      semesterLabel: 'Semester 1',
      issuedAt: '2026-12-26T12:00:00Z',
      verificationCode: 'MK-ABCDEF1234',
      summary: { totalCredits: 4, earnedCredits: 4, sgpa: 9.0, cgpa: 9.0, backlogs: 0, status: 'pass' },
      records: [
        {
          subjectCode: 'CS101',
          subjectName: 'Data Structures & Algorithms',
          internalMarks: 28,
          finalMarks: 62,
          totalMarks: 90,
          maxMarks: 100,
          percent: 90,
          credits: 4,
          letterGrade: 'O',
          gradePoint: 10,
          statusLabel: 'Pass',
        },
      ],
    });
    const text = buf.toString('latin1');
    expect(text.startsWith('%PDF-1.4\n')).toBe(true);
    expect(text.trimEnd().endsWith('%%EOF')).toBe(true);
    expect(text).toContain('xref');
    expect(text).toContain('Aarav Sharma');
    expect(text).toContain('MK-ABCDEF1234');
    // Verify startxref points directly at 'xref'
    const m = /startxref\n(\d+)\n%%EOF/.exec(text);
    expect(m).not.toBeNull();
    expect(text.slice(Number(m![1]), Number(m![1]) + 4)).toBe('xref');
  });
});

const DB_URL = process.env.DATABASE_URL ?? '';
const describeDb = DB_URL.includes('lh_w9') || DB_URL.includes('forge_db_test') ? describe : describe.skip;

describeDb('W9 resultsRouter integration (disposable test DB)', () => {
  const SECRET = new TextEncoder().encode(process.env.SUPABASE_JWT_SECRET || 'dev-secret-change-me-32-chars-min');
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
  api.use('/my', resultsRouter);
  api.use('/orgs/:orgId', requireActiveCollege);
  api.use('/orgs/:orgId/results', resultsRouter);
  testApp.use('/campus/v1', api);
  testApp.use(errorHandler);

  const RUN = crypto.randomBytes(4).toString('hex');
  const ORG_A = crypto.randomUUID();
  const YEAR_A = crypto.randomUUID();
  const SEM_A = crypto.randomUUID();
  const DEPT_A = crypto.randomUUID();
  const SUBJ_A = crypto.randomUUID();
  const BATCH_A = crypto.randomUUID();
  const TEST_A = crypto.randomUUID();
  const Q_1 = crypto.randomUUID();
  const ASSIGN_A = crypto.randomUUID();
  const ATT_1 = crypto.randomUUID();
  const ATT_2 = crypto.randomUUID();
  const U = {
    admin: crypto.randomUUID(),
    stu1: crypto.randomUUID(),
    stu2: crypto.randomUUID(),
  };

  let scaleId = '';
  let rec2Id = '';
  let objId = '';
  let reevalId = '';

  beforeAll(async () => {
    for (const [k, id] of Object.entries(U)) {
      const email = `${k}.${RUN}@w9.test`;
      await pool.query(`insert into auth.users (id, email, email_confirmed_at) values ($1, $2, now())`, [id, email]);
      await pool.query(`insert into public.users (id, email, full_name) values ($1, $2, $3)`, [id, email, `W9 ${k}`]);
    }
    await pool.query(`insert into campus.organizations (id, slug, name) values ($1, $2, 'W9 Test College')`, [ORG_A, `w9-${RUN}`]);
    await pool.query(
      `insert into campus.org_memberships (org_id, user_id, role, status, roll_number) values
         ($1, $2, 'admin', 'active', null),
         ($1, $3, 'student', 'active', 'R-01'),
         ($1, $4, 'student', 'active', 'R-02')`,
      [ORG_A, U.admin, U.stu1, U.stu2]
    );
    await pool.query(`insert into campus.academic_years (id, org_id, name, starts_on, ends_on, is_current, status) values ($1, $2, '2026-27', '2026-07-01', '2027-06-30', true, 'active')`, [YEAR_A, ORG_A]);
    await pool.query(`insert into campus.semesters (id, org_id, academic_year_id, number, label, starts_on, ends_on, status) values ($1, $2, $3, 1, 'Sem 1', '2026-07-01', '2026-12-31', 'active')`, [SEM_A, ORG_A, YEAR_A]);
    await pool.query(`insert into campus.departments (id, org_id, name, code) values ($1, $2, 'CSE', $3)`, [DEPT_A, ORG_A, `CSE-${RUN.slice(0, 4)}`]);
    await pool.query(`insert into campus.subjects (id, org_id, department_id, code, name, credits) values ($1, $2, $3, $4, 'DSA', 4)`, [SUBJ_A, ORG_A, DEPT_A, `CS-${RUN.slice(0, 4)}`]);
    await pool.query(`insert into campus.batches (id, org_id, department_id, academic_year_id, name) values ($1, $2, $3, $4, 'Batch A')`, [BATCH_A, ORG_A, DEPT_A, YEAR_A]);
    await pool.query(`insert into campus.batch_members (batch_id, org_id, user_id) values ($1, $2, $3), ($1, $2, $4)`, [BATCH_A, ORG_A, U.stu1, U.stu2]);
    await pool.query(`insert into public.tests (id, owner_org_id, slug, title, duration_seconds, is_published) values ($1, $2, $3, 'W9 Paper', 3600, true)`, [TEST_A, ORG_A, `w9-paper-${RUN}`]);
    await pool.query(`insert into public.testseries_questions (id, owner_org_id, question_type, body, options, correct_options, marks, negative_marks) values ($1, $2, 'mcq', 'Pick one', '[{"id":"a","text":"A"},{"id":"b","text":"B"}]'::jsonb, '["a"]'::jsonb, 4, 1)`, [Q_1, ORG_A]);
    await pool.query(`insert into public.test_questions (test_id, question_id, sort_order) values ($1, $2, 0)`, [TEST_A, Q_1]);
    await pool.query(
      `insert into campus.assignments (id, org_id, batch_id, test_id, title, opens_at, closes_at, status, academic_year_id, semester_id, subject_id, department_id, passing_marks)
       values ($1, $2, $3, $4, 'DSA Midsem', now() - interval '2 days', now() - interval '1 day', 'published', $5, $6, $7, $8, 1)`,
      [ASSIGN_A, ORG_A, BATCH_A, TEST_A, YEAR_A, SEM_A, SUBJ_A, DEPT_A]
    );
    await pool.query(
      `insert into public.test_attempts (id, user_id, test_id, assignment_id, org_id, status, started_at, expires_at, submitted_at, answers, score, correct_count, total_questions, total_marks)
       values
         ($1, $2, $3, $4, $5, 'completed', now() - interval '2 days', now() - interval '47 hours', now() - interval '47 hours 10 min', $6::jsonb, 4, 1, 1, 4),
         ($7, $8, $3, $4, $5, 'completed', now() - interval '2 days', now() - interval '47 hours', now() - interval '47 hours 10 min', $9::jsonb, 0, 0, 1, 4)`,
      [
        ATT_1, U.stu1, TEST_A, ASSIGN_A, ORG_A, JSON.stringify([{ question_id: Q_1, status: 'answered', selected_options: ['a'] }]),
        ATT_2, U.stu2, JSON.stringify([{ question_id: Q_1, status: 'answered', selected_options: ['b'] }]),
      ]
    );
    await pool.query(
      `insert into public.test_attempt_questions (attempt_id, question_id, sort_order, question_type, body, options, correct_options, marks, negative_marks)
       values
         ($1, $3, 0, 'mcq', 'Pick one', '[{"id":"a","text":"A"},{"id":"b","text":"B"}]'::jsonb, '["a"]'::jsonb, 4, 1),
         ($2, $3, 0, 'mcq', 'Pick one', '[{"id":"a","text":"A"},{"id":"b","text":"B"}]'::jsonb, '["a"]'::jsonb, 4, 1)`,
      [ATT_1, ATT_2, Q_1]
    );
  });

  afterAll(async () => {
    await pool.query(`delete from campus.organizations where id = $1`, [ORG_A]).catch(() => {});
    await pool.query(`delete from public.users where id = any($1::uuid[])`, [Object.values(U)]).catch(() => {});
    await pool.query(`delete from auth.users where id = any($1::uuid[])`, [Object.values(U)]).catch(() => {});
  });

  test('full W9 workflow: scale -> compute -> withhold -> publish -> key -> amend -> rescore -> objections -> reeval -> exports', async () => {
    const adminH = await as(U.admin);
    const stu1H = await as(U.stu1);
    const stu2H = await as(U.stu2);

    // 1. Create default grade scale
    const sc = await request(testApp)
      .post(`/campus/v1/orgs/${ORG_A}/results/grade-scales`)
      .set(adminH)
      .send({ name: 'CBCS 10', isDefault: true, bands: DEFAULT_CBCS_BANDS });
    expect(sc.status).toBe(201);
    scaleId = sc.body.id;

    // 2. Compute results
    const comp = await request(testApp)
      .post(`/campus/v1/orgs/${ORG_A}/results/assignments/${ASSIGN_A}/compute`)
      .set(adminH)
      .send({ gradeScaleId: scaleId });
    expect(comp.status).toBe(200);
    expect(comp.body.count).toBe(2);
    rec2Id = comp.body.records.find((r: { studentId: string }) => r.studentId === U.stu2).id;

    // 3. Withhold student 2 & publish assignment
    const wh = await request(testApp)
      .post(`/campus/v1/orgs/${ORG_A}/results/records/${rec2Id}/withhold`)
      .set(adminH)
      .send({ withheld: true, reason: 'Pending verification' });
    expect(wh.status).toBe(200);

    const pub = await request(testApp)
      .post(`/campus/v1/orgs/${ORG_A}/results/assignments/${ASSIGN_A}/publish-schedule`)
      .set(adminH)
      .send({ action: 'publish_now', visibilityNote: 'Released by CoE' });
    expect(pub.status).toBe(200);

    // 4. Compute SGPA/CGPA
    const sgpa = await request(testApp)
      .post(`/campus/v1/orgs/${ORG_A}/results/semester-summaries/compute`)
      .set(adminH)
      .send({ semesterId: SEM_A });
    expect(sgpa.status).toBe(200);

    // 5. Student 1 sees published result; Student 2 withheld sees 0
    const ov1 = await request(testApp).get('/campus/v1/my/results-overview').set(stu1H);
    expect(ov1.status).toBe(200);
    expect(ov1.body.records).toHaveLength(1);
    const ov2 = await request(testApp).get('/campus/v1/my/results-overview').set(stu2H);
    expect(ov2.status).toBe(200);
    expect(ov2.body.records).toHaveLength(0);

    // 6. Response sheet blocked before key release
    const preKey = await request(testApp).get(`/campus/v1/my/assignments/${ASSIGN_A}/response-sheet`).set(stu1H);
    expect(preKey.status).toBe(403);

    // 7. Release provisional key, student submits objection & reeval
    const rel = await request(testApp)
      .post(`/campus/v1/orgs/${ORG_A}/results/assignments/${ASSIGN_A}/keys/release`)
      .set(adminH)
      .send({ kind: 'provisional', objectionDeadline: new Date(Date.now() + 86_400_000).toISOString() });
    expect(rel.status).toBe(201);

    const rs = await request(testApp).get(`/campus/v1/my/assignments/${ASSIGN_A}/response-sheet`).set(stu1H);
    expect(rs.status).toBe(200);
    expect(rs.body.items[0].officialKey.correctOptions).toEqual(['a']);

    const obj = await request(testApp)
      .post(`/campus/v1/my/assignments/${ASSIGN_A}/objections`)
      .set(stu1H)
      .send({ questionId: Q_1, claimText: 'Option B should be accepted' });
    expect(obj.status).toBe(201);
    objId = obj.body.id;

    const rev = await request(testApp)
      .patch(`/campus/v1/orgs/${ORG_A}/results/objections/${objId}/review`)
      .set(adminH)
      .send({ status: 'accepted', committeeDecision: 'Award full marks to all' });
    expect(rev.status).toBe(200);

    // 8. Immutable amendment + rescore
    const amend = await request(testApp)
      .post(`/campus/v1/orgs/${ORG_A}/results/assignments/${ASSIGN_A}/keys/amend`)
      .set(adminH)
      .send({ questionId: Q_1, action: 'withdraw_full_marks', reason: 'Objection accepted' });
    expect(amend.status).toBe(201);

    const rescore = await request(testApp)
      .post(`/campus/v1/orgs/${ORG_A}/results/assignments/${ASSIGN_A}/rescore-with-amendments`)
      .set(adminH)
      .send({});
    expect(rescore.status).toBe(200);
    expect(rescore.body.amendmentsApplied).toBe(1);

    // 9. Re-evaluation request & resolve
    const rvReq = await request(testApp)
      .post(`/campus/v1/my/assignments/${ASSIGN_A}/reevaluations`)
      .set(stu1H)
      .send({ attemptId: ATT_1, questionId: Q_1, reason: 'Verify marks after amendment' });
    expect(rvReq.status).toBe(201);
    reevalId = rvReq.body.id;

    const rvRes = await request(testApp)
      .patch(`/campus/v1/orgs/${ORG_A}/results/reevaluations/${reevalId}/resolve`)
      .set(adminH)
      .send({ status: 'completed', newMarks: 4, decisionNote: 'Confirmed full marks' });
    expect(rvRes.status).toBe(200);

    // 10. CSV, XLS, JSON exports & PDF marksheet
    const csvRes = await request(testApp).get(`/campus/v1/orgs/${ORG_A}/results/assignments/${ASSIGN_A}/export?format=csv`).set(adminH);
    expect(csvRes.status).toBe(200);
    expect(csvRes.text).toContain('Roll Number');

    const xlsRes = await request(testApp).get(`/campus/v1/orgs/${ORG_A}/results/assignments/${ASSIGN_A}/export?format=xls`).set(adminH);
    expect(xlsRes.status).toBe(200);
    expect(xlsRes.text).toContain('Workbook');

    const pdfRes = await request(testApp).get(`/campus/v1/my/marksheet/${SEM_A}?format=pdf`).set(stu1H);
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers['content-type']).toContain('application/pdf');
  });
});
