/**
 * W4 Extended Question Types, Parametric Variants, Safe Graders & Coding CSV Import tests.
 * Runs via supertest against disposable local PG17 database `lh_w4`.
 */
import crypto from 'crypto';
import express from 'express';
import 'express-async-errors';
import { SignJWT } from 'jose';
import request from 'supertest';
import { requireUser } from '../auth';
import { requireActiveCollege } from '../collegeStatus';
import { rejectSuspended } from '../controls';
import { pool } from '../db';
import { errorHandler } from '../errors';
import { questionTypesRouter } from '../routes/questionTypes';

function createTestApp() {
  const app = express();
  app.use(express.json({ limit: '3mb' }));
  app.use(
    '/campus/v1/orgs/:orgId/question-types',
    requireUser,
    rejectSuspended,
    requireActiveCollege,
    questionTypesRouter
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
const U = {
  facultyA: crypto.randomUUID(),
  studentA: crypto.randomUUID(),
  facultyB: crypto.randomUUID(),
};

beforeAll(async () => {
  for (const [name, id] of Object.entries(U)) {
    const email = `${name}-${runTag}@w4.edu`;
    await pool.query(`insert into auth.users (id, email, email_confirmed_at) values ($1, $2, now())`, [id, email]);
    await pool.query(`insert into public.users (id, email, full_name) values ($1, $2, $3)`, [id, email, name]);
  }
  await pool.query(
    `insert into campus.organizations (id, slug, name) values ($1, $3, 'W4 Org A'), ($2, $4, 'W4 Org B')`,
    [ORG_A, ORG_B, `w4-a-${runTag}`, `w4-b-${runTag}`]
  );
  await pool.query(
    `insert into campus.org_memberships (org_id, user_id, role) values
       ($1, $3, 'faculty'),
       ($1, $4, 'student'),
       ($2, $5, 'faculty')`,
    [ORG_A, ORG_B, U.facultyA, U.studentA, U.facultyB]
  );
});

afterAll(async () => {
  await pool.query(`delete from campus.extended_question_specs where org_id in ($1, $2)`, [ORG_A, ORG_B]);
  await pool.query(`delete from public.question_test_cases where question_id in (select id from public.testseries_questions where owner_org_id in ($1, $2))`, [ORG_A, ORG_B]);
  await pool.query(`delete from public.testseries_questions where owner_org_id in ($1, $2)`, [ORG_A, ORG_B]);
  await pool.query(`delete from campus.organizations where id in ($1, $2)`, [ORG_A, ORG_B]);
  await pool.query(`delete from public.users where id = any($1::uuid[])`, [Object.values(U)]);
  await pool.query(`delete from auth.users where id = any($1::uuid[])`, [Object.values(U)]);
  await pool.end();
});

describe('W4 Question Types API', () => {
  let createdSpecId = '';

  test('GET /catalog returns all 28 extended types with publishable: false and blocks students', async () => {
    const stuRes = await request(app)
      .get(`/campus/v1/orgs/${ORG_A}/question-types/catalog`)
      .set(await as(U.studentA));
    expect(stuRes.status).toBe(403);

    const facRes = await request(app)
      .get(`/campus/v1/orgs/${ORG_A}/question-types/catalog`)
      .set(await as(U.facultyA));
    expect(facRes.status).toBe(200);
    expect(facRes.body.total).toBe(28);
    expect(facRes.body.types.every((t: { publishable: boolean }) => t.publishable === false)).toBe(true);
  });

  test('POST /specs rejects publishable: true and persists draft spec with backing question', async () => {
    const badPub = await request(app)
      .post(`/campus/v1/orgs/${ORG_A}/question-types/specs`)
      .set(await as(U.facultyA))
      .send({
        createQuestion: { body: 'Test regex question', marks: 4 },
        extendedType: 'regex',
        publishable: true,
        definition: { prompt: 'Match digits' },
        answerKey: { testCases: [{ input: '123', shouldMatch: true }] },
      });
    expect(badPub.status).toBe(400);

    const res = await request(app)
      .post(`/campus/v1/orgs/${ORG_A}/question-types/specs`)
      .set(await as(U.facultyA))
      .send({
        createQuestion: { title: 'Regex digits', body: 'Match 3 digits', marks: 4 },
        extendedType: 'regex',
        definition: { prompt: 'Match exactly 3 digits', fullMatch: true },
        answerKey: {
          testCases: [
            { input: '123', shouldMatch: true, fullMatch: true },
            { input: '12a', shouldMatch: false, fullMatch: true },
          ],
        },
        parametricTemplate: {
          promptTemplate: 'Compute {{a}} * {{b}}',
          variables: [
            { name: 'a', kind: 'int', min: 2, max: 9 },
            { name: 'b', kind: 'int', min: 2, max: 9 },
          ],
          answerExpr: 'a * b',
        },
      });
    expect(res.status).toBe(201);
    expect(res.body.publishable).toBe(false);
    createdSpecId = res.body.id;

    // Cross-org faculty cannot read it
    const otherOrg = await request(app)
      .get(`/campus/v1/orgs/${ORG_B}/question-types/specs/${createdSpecId}`)
      .set(await as(U.facultyB));
    expect(otherOrg.status).toBe(404);
  });

  test('POST /specs/:id/test-score grades regex safely and strips answer_key on view=student', async () => {
    const scoreOk = await request(app)
      .post(`/campus/v1/orgs/${ORG_A}/question-types/specs/${createdSpecId}/test-score`)
      .set(await as(U.facultyA))
      .send({ studentAnswer: { pattern: '^\\d{3}$', flags: '' } });
    expect(scoreOk.status).toBe(200);
    expect(scoreOk.body.score.isCorrect).toBe(true);
    expect(scoreOk.body.score.marksAwarded).toBe(4);

    const scoreRedos = await request(app)
      .post(`/campus/v1/orgs/${ORG_A}/question-types/specs/${createdSpecId}/test-score`)
      .set(await as(U.facultyA))
      .send({ studentAnswer: { pattern: '(a+)+$' } });
    expect(scoreRedos.status).toBe(200);
    expect(scoreRedos.body.score.isCorrect).toBe(false);
    expect(scoreRedos.body.score.marksAwarded).toBe(0);

    const stripped = await request(app)
      .get(`/campus/v1/orgs/${ORG_A}/question-types/specs/${createdSpecId}?view=student`)
      .set(await as(U.facultyA));
    expect(stripped.status).toBe(200);
    expect(stripped.body.answerKey).toBeUndefined();
    expect(stripped.body.parametricTemplate).toBeUndefined();
  });

  test('POST /specs/:id/generate-variant returns identical output for identical seed', async () => {
    const a = await request(app)
      .post(`/campus/v1/orgs/${ORG_A}/question-types/specs/${createdSpecId}/generate-variant`)
      .set(await as(U.facultyA))
      .send({ seed: 'student-seed-99' });
    const b = await request(app)
      .post(`/campus/v1/orgs/${ORG_A}/question-types/specs/${createdSpecId}/generate-variant`)
      .set(await as(U.facultyA))
      .send({ seed: 'student-seed-99' });
    expect(a.status).toBe(200);
    expect(a.body.resolvedPrompt).toBe(b.body.resolvedPrompt);
    expect(a.body.resolvedKey).toEqual(b.body.resolvedKey);
  });

  test('POST /regex/validate rejects nested quantifiers', async () => {
    const bad = await request(app)
      .post(`/campus/v1/orgs/${ORG_A}/question-types/regex/validate`)
      .set(await as(U.facultyA))
      .send({ pattern: '(a+)+$', flags: '', testCases: [{ input: 'aaaa!', shouldMatch: true }] });
    expect(bad.status).toBe(200);
    expect(bad.body.safety.safe).toBe(false);
    expect(bad.body.allPassed).toBe(false);
  });

  test('POST /coding-import imports coding question + test cases atomically', async () => {
    const csv = [
      'title,question,marks,difficulty,starter_python,compare,sample_tests_json,hidden_tests_json',
      '"Double","Double the integer.",5,easy,"n = int(input())\nprint(n * 2)",exact,"[{""input"":""3"",""expected_output"":""6""}]","[{""input"":""10"",""expected_output"":""20""}]"',
    ].join('\n');
    const res = await request(app)
      .post(`/campus/v1/orgs/${ORG_A}/question-types/coding-import`)
      .set(await as(U.facultyA))
      .send({ csv });
    expect(res.status).toBe(201);
    expect(res.body.count).toBe(1);
    expect(res.body.imported[0].testCaseCount).toBe(2);
  });
});
