/**
 * W3 Question Bank, Versioning, Review, Sharing, Import/Export & Student Preview tests.
 * Runs directly via supertest against disposable local PG17 database `lh_w3`.
 * Never uses or overwrites `forge_db_test`.
 */
import crypto from 'crypto';
import express from 'express';
import 'express-async-errors';
import { SignJWT } from 'jose';
import request from 'supertest';
import { requireUser } from '../auth';
import { requireActiveCollege } from '../collegeStatus';
import { forgetControls, rejectSuspended, requireOrgModule } from '../controls';
import { pool } from '../db';
import { errorHandler } from '../errors';
import { computeContentHash, inspectLatex, questionBankRouter } from '../routes/questionBank';

function createTestApp() {
  const app = express();
  app.use(express.json({ limit: '3mb' }));
  app.use(
    '/campus/v1/orgs/:orgId/question-bank',
    requireUser,
    rejectSuspended,
    requireActiveCollege,
    requireOrgModule('question-bank'),
    questionBankRouter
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

const runTag = crypto.randomBytes(4).toString('hex');
const ORG_A = crypto.randomUUID();
const ORG_B = crypto.randomUUID();
const DEPT_CS = crypto.randomUUID();
const DEPT_MATH = crypto.randomUUID();
const DEPT_B = crypto.randomUUID();
const BATCH_A = crypto.randomUUID();
const TEST_ID = crypto.randomUUID();
const ASSIGN_ID = crypto.randomUUID();
const ATTEMPT_ID = crypto.randomUUID();

const U = {
  adminA: crypto.randomUUID(),
  authorA: crypto.randomUUID(),
  authorOther: crypto.randomUUID(),
  reviewerA: crypto.randomUUID(),
  reportsA: crypto.randomUUID(),
  studentA: crypto.randomUUID(),
  adminB: crypto.randomUUID(),
};

beforeAll(async () => {
  for (const [name, id] of Object.entries(U)) {
    const email = `${name}-${runTag}@w3.edu`;
    await pool.query(
      `insert into auth.users (id, email, email_confirmed_at) values ($1, $2, now())`,
      [id, email]
    );
    await pool.query(
      `insert into public.users (id, email, full_name) values ($1, $2, $3)`,
      [id, email, name]
    );
  }
  await pool.query(
    `insert into campus.organizations (id, slug, name) values
       ($1, $3, 'W3 College A'),
       ($2, $4, 'W3 College B')`,
    [ORG_A, ORG_B, `w3-a-${runTag}`, `w3-b-${runTag}`]
  );
  await pool.query(
    `insert into campus.departments (id, org_id, name, code, kind) values
       ($1, $4, 'Computer Science', $5, 'department'),
       ($2, $4, 'Mathematics', $6, 'department'),
       ($3, $7, 'Physics', $8, 'department')`,
    [DEPT_CS, DEPT_MATH, DEPT_B, ORG_A, `CS${runTag.slice(0, 4).toUpperCase()}`, `MA${runTag.slice(0, 4).toUpperCase()}`, ORG_B, `PH${runTag.slice(0, 4).toUpperCase()}`]
  );
  const reviewerRole = (
    await pool.query<{ id: string }>(
      `insert into campus.custom_roles (org_id, name, permissions) values ($1, $2, array['assessments.create']) returning id`,
      [ORG_A, `Reviewer-${runTag}`]
    )
  ).rows[0].id;
  const reportsRole = (
    await pool.query<{ id: string }>(
      `insert into campus.custom_roles (org_id, name, permissions) values ($1, $2, array['reports.view']) returning id`,
      [ORG_A, `Reports-${runTag}`]
    )
  ).rows[0].id;
  const authorRole = (
    await pool.query<{ id: string }>(
      `insert into campus.custom_roles (org_id, name, permissions) values ($1, $2, array['content.create']) returning id`,
      [ORG_A, `Author-${runTag}`]
    )
  ).rows[0].id;

  await pool.query(
    `insert into campus.org_memberships (org_id, user_id, role, custom_role_id, department_id) values
       ($1, $2, 'owner', null, $10),
       ($1, $3, 'faculty', $13, $10),
       ($1, $4, 'faculty', $13, $11),
       ($1, $5, 'faculty', $14, $10),
       ($1, $6, 'faculty', $15, $10),
       ($1, $7, 'student', null, $10),
       ($8, $9, 'admin', null, $12)`,
    [
      ORG_A,
      U.adminA,
      U.authorA,
      U.authorOther,
      U.reviewerA,
      U.reportsA,
      U.studentA,
      ORG_B,
      U.adminB,
      DEPT_CS,
      DEPT_MATH,
      DEPT_B,
      authorRole,
      reviewerRole,
      reportsRole,
    ]
  );

  await pool.query(`insert into campus.batches (id, org_id, name, department_id) values ($1, $2, $3, $4)`, [
    BATCH_A,
    ORG_A,
    `W3-Batch-${runTag}`,
    DEPT_CS,
  ]);
});

afterEach(() => {
  forgetControls();
});

afterAll(async () => {
  await pool.end();
});

describe('LaTeX safety & content hash helpers', () => {
  it('detects balanced math expressions and rejects unsafe TeX or unbalanced delimiters', () => {
    expect(inspectLatex(['Solve $x^2 + 1 = 0$'])).toEqual({ hasLatex: true, error: null });
    expect(inspectLatex(['Display $$\\frac{a}{b}$$'])).toEqual({ hasLatex: true, error: null });
    expect(inspectLatex(['Costs $50 and $100'])).toEqual({ hasLatex: false, error: null });
    expect(inspectLatex(['Broken $$x^2']).error).toMatch(/Unbalanced/i);
    expect(inspectLatex(['Evil $\\input{/etc/passwd}$']).error).toMatch(/Unsafe/i);
    expect(inspectLatex(['<script>alert(1)</script>']).error).toMatch(/Unsafe/i);
  });

  it('produces identical content_hash for normalized equivalents', () => {
    const h1 = computeContentHash('mcq', 'What is  2 + 2?', ['Four', 'Three']);
    const h2 = computeContentHash('mcq', 'what is 2 + 2', ['three', 'four']);
    expect(h1).toBe(h2);
  });
});

describe('W3 Standalone Question Bank CRUD, Versioning, Immutability & Permissions', () => {
  let mcqId: string;
  let codingId: string;

  it('blocks students and cross-org callers', async () => {
    expect((await request(app).get(`/campus/v1/orgs/${ORG_A}/question-bank`).set(await as(U.studentA))).status).toBe(403);
    expect((await request(app).get(`/campus/v1/orgs/${ORG_A}/question-bank`).set(await as(U.adminB))).status).toBe(403);
  });

  it('creates an MCQ with auto bank_code, hasLatex, contentHash, and v1 snapshot', async () => {
    const res = await request(app)
      .post(`/campus/v1/orgs/${ORG_A}/question-bank`)
      .set(await as(U.authorA))
      .send({
        type: 'mcq',
        title: 'Quadratic root',
        body: 'Find the positive root of $x^2 - 4 = 0$.',
        instructions: 'Select one option.',
        options: ['1', '2', '3', '4'],
        correct: [1],
        marks: 2,
        negativeMarks: 0.5,
        topic: 'Algebra',
        subtopic: 'Quadratics',
        unit: 'Unit 1',
        chapter: 'Polynomials',
        semesterNumber: 2,
        bloomLevel: 'apply',
        difficulty: 'expert',
        expectedTimeSeconds: 60,
        tags: ['algebra', 'roots'],
        keywords: ['quadratic', 'polynomial'],
        explanation: 'Factor as (x-2)(x+2)=0.',
        solutionText: 'x^2 = 4 => x = 2.',
        partialCreditConfig: { mode: 'exact' },
        visibilityScope: 'org',
        language: 'en',
      });
    expect(res.status).toBe(201);
    expect(res.body.bankCode).toBe('Q-00001');
    expect(res.body.difficulty).toBe('expert');
    expect(res.body.bloomLevel).toBe('apply');
    expect(res.body.hasLatex).toBe(true);
    expect(res.body.contentHash).toMatch(/^[0-9a-f]{64}$/);
    expect(res.body.versionNumber).toBe(1);
    mcqId = res.body.id;

    // Unsafe LaTeX rejected
    const bad = await request(app)
      .post(`/campus/v1/orgs/${ORG_A}/question-bank`)
      .set(await as(U.authorA))
      .send({ type: 'nat', body: '$\\write18{rm -rf /}$', natAnswer: 1 });
    expect(bad.status).toBe(400);

    // Negative marks rejected
    const neg = await request(app)
      .post(`/campus/v1/orgs/${ORG_A}/question-bank`)
      .set(await as(U.authorA))
      .send({ type: 'nat', body: 'Positive?', natAnswer: 1, marks: -1 });
    expect(neg.status).toBe(400);
  });

  it('edits atomically creating v2 without mutating S1 test_attempt_questions snapshots', async () => {
    await pool.query(
      `insert into public.tests (id, slug, title, duration_seconds, is_published, owner_org_id, visibility)
       values ($1, $2, 'W3 Preview Test', 1800, true, $3, 'org')`,
      [TEST_ID, `w3-test-${runTag}`, ORG_A]
    );
    await pool.query(
      `insert into public.test_questions (test_id, question_id, sort_order, marks_override) values ($1, $2, 0, 4.00)`,
      [TEST_ID, mcqId]
    );
    await pool.query(
      `insert into campus.assignments (id, org_id, batch_id, test_id, title, opens_at, closes_at, status)
       values ($1, $2, $3, $4, 'W3 Exam', now() - interval '1 hour', now() + interval '1 day', 'published')`,
      [ASSIGN_ID, ORG_A, BATCH_A, TEST_ID]
    );
    await pool.query(
      `insert into public.test_attempts (id, user_id, test_id, org_id, assignment_id, status, started_at, expires_at, total_questions, total_marks)
       values ($1, $2, $3, $4, $5, 'in_progress', now(), now() + interval '30 min', 1, 4.00)`,
      [ATTEMPT_ID, U.studentA, TEST_ID, ORG_A, ASSIGN_ID]
    );
    await pool.query(
      `insert into public.test_attempt_questions (attempt_id, question_id, sort_order, question_type, body, options, correct_options, marks, negative_marks)
       values ($1, $2, 0, 'mcq', 'Find the positive root of $x^2 - 4 = 0$.', '[{"id":"a","text":"1"},{"id":"b","text":"2"}]'::jsonb, '["b"]'::jsonb, 4.00, 0.50)`,
      [ATTEMPT_ID, mcqId]
    );

    const edit = await request(app)
      .patch(`/campus/v1/orgs/${ORG_A}/question-bank/${mcqId}`)
      .set(await as(U.authorA))
      .send({ body: 'Solve $x^2 - 9 = 0$ for $x > 0$.', options: ['1', '2', '3', '4'], correct: [2], marks: 3, changeNote: 'Updated equation' });
    expect(edit.status).toBe(200);
    expect(edit.body.versionNumber).toBe(2);

    const snap = (
      await pool.query<{ body: string; marks: string }>(
        `select body, marks from public.test_attempt_questions where attempt_id = $1 and question_id = $2`,
        [ATTEMPT_ID, mcqId]
      )
    ).rows[0];
    expect(snap.body).toBe('Find the positive root of $x^2 - 4 = 0$.');
    expect(Number(snap.marks)).toBe(4);

    const detail = await request(app).get(`/campus/v1/orgs/${ORG_A}/question-bank/${mcqId}`).set(await as(U.authorA));
    expect(detail.status).toBe(200);
    expect(detail.body.versions).toHaveLength(2);
    expect(detail.body.versions[0].versionNumber).toBe(2);
    expect(detail.body.versions[0].changeNote).toBe('Updated equation');
    expect(detail.body.usage[0]).toMatchObject({
      testId: TEST_ID,
      marksOverride: 4,
      effectiveMarks: 4,
      assignmentCount: 1,
      attemptCount: 1,
    });
  });

  it('supports coding questions and strips ALL answers/hidden tests in student preview (I3.03)', async () => {
    const codeRes = await request(app)
      .post(`/campus/v1/orgs/${ORG_A}/question-bank`)
      .set(await as(U.authorA))
      .send({
        type: 'coding',
        title: 'Double number',
        body: 'Return n * 2',
        marks: 5,
        solutionText: 'SECRET CODE SOLUTION',
        explanation: 'SECRET EXPLANATION',
        starterCode: { python: 'def solve(n): pass' },
        tests: [
          { input: 'n = 2', expected: '4', isSample: true },
          { input: 'n = 99', expected: '198', isSample: false },
        ],
      });
    expect(codeRes.status).toBe(201);
    codingId = codeRes.body.id;

    await pool.query(`insert into public.test_questions (test_id, question_id, sort_order) values ($1, $2, 1)`, [
      TEST_ID,
      codingId,
    ]);

    const preview = await request(app)
      .get(`/campus/v1/orgs/${ORG_A}/question-bank/preview-test/${TEST_ID}`)
      .set(await as(U.reviewerA));
    expect(preview.status).toBe(200);
    expect(preview.body.mode).toBe('student_preview');
    expect(preview.body.test.totalMarks).toBe(9); // 4 (override) + 5
    const serialized = JSON.stringify(preview.body);
    expect(serialized).not.toContain('correctOptions');
    expect(serialized).not.toContain('correct_options');
    expect(serialized).not.toContain('SECRET CODE SOLUTION');
    expect(serialized).not.toContain('SECRET EXPLANATION');
    expect(serialized).not.toContain('solutionText');
    expect(serialized).not.toContain('n = 99'); // hidden test case stripped!
    expect(serialized).not.toContain('Factor as');
    const codeQ = preview.body.questions.find((q: { id: string }) => q.id === codingId);
    expect(codeQ.sampleTests).toEqual([{ input: 'n = 2', expected: '4' }]);
    expect(JSON.stringify(codeQ.sampleTests)).not.toContain('198');
  });

  it('blocks hard-delete and supports archive / restore / duplicate / variants / translations', async () => {
    const delRes = await request(app).delete(`/campus/v1/orgs/${ORG_A}/question-bank/${mcqId}`).set(await as(U.authorA));
    expect(delRes.status).toBe(409);

    const dup = await request(app).post(`/campus/v1/orgs/${ORG_A}/question-bank/${mcqId}/duplicate`).set(await as(U.authorA));
    expect(dup.status).toBe(201);
    expect(dup.body.id).not.toBe(mcqId);
    expect(dup.body.bankCode).not.toBe('Q-00001');

    const arch = await request(app).post(`/campus/v1/orgs/${ORG_A}/question-bank/${dup.body.id}/archive`).set(await as(U.authorA)).send({ reason: 'Obsolete' });
    expect(arch.status).toBe(200);
    expect(arch.body.archived).toBe(true);

    // Archived edit refused
    const editArch = await request(app).patch(`/campus/v1/orgs/${ORG_A}/question-bank/${dup.body.id}`).set(await as(U.authorA)).send({ body: 'Nope' });
    expect(editArch.status).toBe(409);

    const rest = await request(app).post(`/campus/v1/orgs/${ORG_A}/question-bank/${dup.body.id}/restore`).set(await as(U.authorA));
    expect(rest.status).toBe(200);
    expect(rest.body.restored).toBe(true);

    const variant = await request(app)
      .post(`/campus/v1/orgs/${ORG_A}/question-bank/${mcqId}/variants`)
      .set(await as(U.authorA))
      .send({ body: 'Solve $x^2 - 16 = 0$ for $x > 0$.' });
    expect(variant.status).toBe(201);
    expect(variant.body.variantGroupId).toBeTruthy();
    expect(variant.body.difficulty).toBe('expert');

    const translation = await request(app)
      .post(`/campus/v1/orgs/${ORG_A}/question-bank/${mcqId}/translations`)
      .set(await as(U.authorA))
      .send({ language: 'hi', body: '$x > 0$ के लिए $x^2 - 9 = 0$ हल करें।' });
    expect(translation.status).toBe(201);
    expect(translation.body.language).toBe('hi');
    expect(translation.body.translationGroupId).toBeTruthy();

    const detail = await request(app).get(`/campus/v1/orgs/${ORG_A}/question-bank/${mcqId}`).set(await as(U.authorA));
    expect(detail.body.variants).toHaveLength(1);
    expect(detail.body.translations).toHaveLength(1);
  });

  it('enforces review workflow, self-approval protection, and admin override warning', async () => {
    const sub = await request(app)
      .post(`/campus/v1/orgs/${ORG_A}/question-bank/${mcqId}/submit-review`)
      .set(await as(U.authorA))
      .send({ note: 'Ready for review' });
    expect(sub.status).toBe(200);
    expect(sub.body.reviewStatus).toBe('in_review');

    // Reject without notes refused
    const badReject = await request(app)
      .post(`/campus/v1/orgs/${ORG_A}/question-bank/${mcqId}/review`)
      .set(await as(U.reviewerA))
      .send({ decision: 'reject' });
    expect(badReject.status).toBe(400);

    // Reject with notes succeeds
    const rej = await request(app)
      .post(`/campus/v1/orgs/${ORG_A}/question-bank/${mcqId}/review`)
      .set(await as(U.reviewerA))
      .send({ decision: 'reject', notes: 'Clarify domain of x.' });
    expect(rej.status).toBe(200);
    expect(rej.body.reviewStatus).toBe('rejected');

    // Resubmit & approve by reviewer
    await request(app).post(`/campus/v1/orgs/${ORG_A}/question-bank/${mcqId}/submit-review`).set(await as(U.authorA)).send({});
    const appr = await request(app)
      .post(`/campus/v1/orgs/${ORG_A}/question-bank/${mcqId}/review`)
      .set(await as(U.reviewerA))
      .send({ decision: 'approve', notes: 'Looks good.' });
    expect(appr.status).toBe(200);
    expect(appr.body.reviewStatus).toBe('approved');

    // Self-approval blocked for author even if org admin without allowSelfApproval
    const adminQ = (
      await request(app)
        .post(`/campus/v1/orgs/${ORG_A}/question-bank`)
        .set(await as(U.adminA))
        .send({ type: 'nat', body: 'Admin created self-approval test 42', natAnswer: 42 })
    ).body.id;
    await request(app).post(`/campus/v1/orgs/${ORG_A}/question-bank/${adminQ}/submit-review`).set(await as(U.adminA)).send({});
    const blockedSelf = await request(app)
      .post(`/campus/v1/orgs/${ORG_A}/question-bank/${adminQ}/review`)
      .set(await as(U.adminA))
      .send({ decision: 'approve' });
    expect(blockedSelf.status).toBe(409);

    const allowedSelf = await request(app)
      .post(`/campus/v1/orgs/${ORG_A}/question-bank/${adminQ}/review`)
      .set(await as(U.adminA))
      .send({ decision: 'approve', allowSelfApproval: true, notes: 'Emergency override' });
    expect(allowedSelf.status).toBe(200);
    expect(allowedSelf.body.warning).toMatch(/Self-approved/i);
  });

  it('enforces private & department visibility scopes with campus.question_shares', async () => {
    const priv = (
      await request(app)
        .post(`/campus/v1/orgs/${ORG_A}/question-bank`)
        .set(await as(U.authorA))
        .send({ type: 'nat', body: 'Secret private draft 777', natAnswer: 777, visibilityScope: 'private' })
    ).body.id;
    expect((await request(app).get(`/campus/v1/orgs/${ORG_A}/question-bank/${priv}`).set(await as(U.authorOther))).status).toBe(403);
    expect((await request(app).patch(`/campus/v1/orgs/${ORG_A}/question-bank/${priv}`).set(await as(U.authorOther)).send({ body: 'Tamper' })).status).toBe(403);

    const deptQ = (
      await request(app)
        .post(`/campus/v1/orgs/${ORG_A}/question-bank`)
        .set(await as(U.authorA))
        .send({ type: 'nat', body: 'CS department only 888', natAnswer: 888, visibilityScope: 'department', departmentId: DEPT_CS })
    ).body.id;
    expect((await request(app).get(`/campus/v1/orgs/${ORG_A}/question-bank/${deptQ}`).set(await as(U.authorOther))).status).toBe(403);

    // Share with Mathematics department -> authorOther (Math) can now read it!
    const shareRes = await request(app)
      .post(`/campus/v1/orgs/${ORG_A}/question-bank/${deptQ}/shares`)
      .set(await as(U.authorA))
      .send({ departmentId: DEPT_MATH });
    expect(shareRes.status).toBe(201);
    expect((await request(app).get(`/campus/v1/orgs/${ORG_A}/question-bank/${deptQ}`).set(await as(U.authorOther))).status).toBe(200);

    // Unshare revokes access
    expect((await request(app).delete(`/campus/v1/orgs/${ORG_A}/question-bank/${deptQ}/shares/${DEPT_MATH}`).set(await as(U.authorA))).status).toBe(204);
    expect((await request(app).get(`/campus/v1/orgs/${ORG_A}/question-bank/${deptQ}`).set(await as(U.authorOther))).status).toBe(403);
  });

  it('detects exact and near duplicates, manages passages, and imports/exports CSV with expert difficulty & audit', async () => {
    // Duplicate check
    const check = await request(app)
      .post(`/campus/v1/orgs/${ORG_A}/question-bank/check-duplicate`)
      .set(await as(U.authorA))
      .send({ questionType: 'mcq', body: 'Solve $x^2 - 9 = 0$ for $x > 0$.', options: ['1', '2', '3', '4'] });
    expect(check.status).toBe(200);
    expect(check.body.exactMatches.some((m: { id: string }) => m.id === mcqId)).toBe(true);

    const dups = await request(app).get(`/campus/v1/orgs/${ORG_A}/question-bank/duplicates`).set(await as(U.authorA));
    expect(dups.status).toBe(200);
    expect(dups.body.exactGroups.length).toBeGreaterThanOrEqual(1);

    // Passage CRUD
    const group = await request(app)
      .post(`/campus/v1/orgs/${ORG_A}/question-bank/groups`)
      .set(await as(U.authorA))
      .send({ title: 'RC Passage 1', stimulus: 'Read carefully about distributed consensus.' });
    expect(group.status).toBe(201);
    const groupList = await request(app).get(`/campus/v1/orgs/${ORG_A}/question-bank/groups`).set(await as(U.authorA));
    expect(groupList.body.some((g: { id: string }) => g.id === group.body.id)).toBe(true);
    const groupPatch = await request(app)
      .patch(`/campus/v1/orgs/${ORG_A}/question-bank/groups/${group.body.id}`)
      .set(await as(U.authorA))
      .send({ title: 'RC Passage 1 (Rev)' });
    expect(groupPatch.status).toBe(200);
    const groupDel = await request(app)
      .delete(`/campus/v1/orgs/${ORG_A}/question-bank/groups/${group.body.id}`)
      .set(await as(U.authorA));
    expect(groupDel.status).toBe(200);
    expect(groupDel.body.archived).toBe(true);

    // CSV import with expert difficulty + full metadata columns
    const csv = [
      'Type,Title,Question,Option A,Option B,Answer,Marks,Negative marks,Topic,Subtopic,Unit,Chapter,Difficulty,Bloom level,Expected time,Keywords,Explanation,Solution,Language,Case sensitive,Max words',
      'mcq,Heap insert,Time complexity of heap push?,O(log n),O(n),A,2,0.5,Heaps,Binary heap,Unit 2,Trees,expert,evaluate,75,"heap, priority",Binary heap height is log n.,Swim up takes log n swaps.,en,,',
      'fib,Table salt,Formula for salt?, , ,NaCl,1,0,Chem,Salts,Unit 1,Ions,easy,remember,20,salt,Ionic bond.,Na+ Cl- -> NaCl,en,true,',
      'descriptive,Explain CAP,=HYPERLINK("http://evil"), , ,,5,0,Systems,Distributed,Unit 4,CAP,hard,analyze,300,cap,,Tradeoffs essay.,en,,200',
    ].join('\n');

    const prev = await request(app).post(`/campus/v1/orgs/${ORG_A}/question-bank/import/preview`).set(await as(U.authorA)).send({ csv });
    expect(prev.status).toBe(200);
    expect(prev.body.errors).toEqual([]);
    expect(prev.body.sample[0].difficulty).toBe('expert');
    expect(prev.body.sample[0].bloomLevel).toBe('evaluate');
    expect(prev.body.sample[1].caseSensitive).toBe(true);
    expect(prev.body.sample[2].maxWords).toBe(200);

    const imp = await request(app).post(`/campus/v1/orgs/${ORG_A}/question-bank/import`).set(await as(U.authorA)).send({ csv });
    expect(imp.status).toBe(201);
    expect(imp.body.imported).toBe(3);

    // Export CSV with formula neutralization + audit log entry
    const exp = await request(app).get(`/campus/v1/orgs/${ORG_A}/question-bank/export`).set(await as(U.authorA));
    expect(exp.status).toBe(200);
    expect(exp.headers['content-type']).toMatch(/text\/csv/);
    expect(exp.text).toContain("'=HYPERLINK"); // formula injection neutralized by toCsv!

    const audit = (
      await pool.query<{ n: number }>(
        `select count(*)::int as n from campus.audit_log where org_id = $1 and action = 'export' and entity = 'question_bank'`,
        [ORG_A]
      )
    ).rows[0].n;
    expect(audit).toBeGreaterThanOrEqual(1);
  });

  it('respects module toggle for question-bank (503 when disabled)', async () => {
    await pool.query(
      `insert into campus.org_module_settings (org_id, module_id, enabled) values ($1, 'question-bank', false)
       on conflict (org_id, module_id) do update set enabled = excluded.enabled`,
      [ORG_A]
    );
    forgetControls();
    try {
      expect((await request(app).get(`/campus/v1/orgs/${ORG_A}/question-bank`).set(await as(U.authorA))).status).toBe(503);
    } finally {
      await pool.query(`delete from campus.org_module_settings where org_id = $1 and module_id = 'question-bank'`, [ORG_A]);
      forgetControls();
    }
  });
});
