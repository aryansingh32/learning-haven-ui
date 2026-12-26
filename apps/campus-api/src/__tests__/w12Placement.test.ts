/**
 * Focused W12 integration tests for apps/campus-api/src/routes/placementV2.ts
 * Runs directly against disposable PG17 database lh_w12 (NEVER live/Supabase DBs).
 */
import crypto from 'crypto';
import express from 'express';
import 'express-async-errors';
import { SignJWT } from 'jose';
import request from 'supertest';

const DB_URL = process.env.DATABASE_URL ?? '';
if (!DB_URL.includes('lh_w12') && !DB_URL.includes('forge_db_test')) {
  throw new Error(`w12Placement.test.ts MUST run against a disposable test DB, refusing DATABASE_URL=${DB_URL || '(empty)'}`);
}

import { requireUser } from '../auth';
import { requireActiveCollege } from '../collegeStatus';
import { rejectSuspended } from '../controls';
import { pool } from '../db';
import { errorHandler } from '../errors';
import { placementV2Router } from '../routes/placementV2';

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
api.use('/orgs/:orgId/placement-v2', placementV2Router);
testApp.use('/campus/v1', api);
testApp.use(errorHandler);

const RUN = crypto.randomBytes(4).toString('hex');
const ORG_A = crypto.randomUUID();
const ORG_B = crypto.randomUUID();
const DRIVE_A = crypto.randomUUID();
const TEST_APT = crypto.randomUUID();

const U = {
  officer: crypto.randomUUID(),
  interviewer: crypto.randomUUID(),
  student1: crypto.randomUUID(),
  student2: crypto.randomUUID(),
  adminB: crypto.randomUUID(),
};

let round1Id = '';
let round2Id = '';
let interviewId = '';
let templateId = '';

beforeAll(async () => {
  for (const [name, id] of Object.entries(U)) {
    const email = `${name.toLowerCase()}.${RUN}@w12place.test`;
    await pool.query(`insert into auth.users (id, email, email_confirmed_at) values ($1, $2, now())`, [id, email]);
    await pool.query(`insert into public.users (id, email, full_name) values ($1, $2, $3)`, [id, email, `W12 ${name}`]);
  }
  await pool.query(`insert into campus.organizations (id, slug, name) values ($1, $2, 'W12 Org A'), ($3, $4, 'W12 Org B')`, [
    ORG_A, `w12-a-${RUN}`, ORG_B, `w12-b-${RUN}`,
  ]);
  await pool.query(
    `insert into campus.org_memberships (org_id, user_id, role, status, roll_number) values
     ($1, $2, 'placement_officer', 'active', null),
     ($1, $3, 'faculty',           'active', null),
     ($1, $4, 'student',           'active', 'W12-001'),
     ($1, $5, 'student',           'active', 'W12-002'),
     ($6, $7, 'admin',             'active', null)`,
    [ORG_A, U.officer, U.interviewer, U.student1, U.student2, ORG_B, U.adminB]
  );
  await pool.query(
    `insert into campus.placement_drives (id, org_id, company, role_title, ctc, status, created_by)
     values ($1, $2, 'Helios Labs', 'Associate Engineer', '7.2 LPA', 'open', $3)`,
    [DRIVE_A, ORG_A, U.officer]
  );
  await pool.query(
    `insert into campus.drive_registrations (drive_id, org_id, user_id, status)
     values ($1, $2, $3, 'registered'), ($1, $2, $4, 'registered')`,
    [DRIVE_A, ORG_A, U.student1, U.student2]
  );
  await pool.query(
    `insert into public.tests (id, owner_org_id, slug, title, duration_seconds, is_published)
     values ($1, $2, $3, 'Aptitude Readiness Drill', 1800, true)`,
    [TEST_APT, ORG_A, `w12-apt-${RUN}`]
  );
  const batchApt = crypto.randomUUID();
  const assignApt = crypto.randomUUID();
  await pool.query(`insert into campus.batches (id, org_id, name) values ($1, $2, 'W12 Aptitude Batch')`, [batchApt, ORG_A]);
  await pool.query(
    `insert into campus.assignments (id, org_id, batch_id, test_id, title, opens_at, closes_at, status, results_released_at)
     values ($1, $2, $3, $4, 'Aptitude Readiness Drill', now() - interval '2 hours', now() - interval '15 minutes', 'published', now())`,
    [assignApt, ORG_A, batchApt, TEST_APT]
  );
  await pool.query(
    `insert into public.test_attempts (user_id, test_id, org_id, assignment_id, status, started_at, expires_at, submitted_at, score, total_questions, total_marks)
     values ($1, $2, $3, $4, 'completed', now() - interval '1 hour', now(), now() - interval '30 minutes', 82, 20, 100)`,
    [U.student1, TEST_APT, ORG_A, assignApt]
  );
});

afterAll(async () => {
  await pool.end();
});

describe('W12 Placement Platform API', () => {
  it('lists 8 original platform blueprints with explicit non-official disclaimer', async () => {
    const res = await request(testApp)
      .get(`/campus/v1/orgs/${ORG_A}/placement-v2/templates`)
      .set(await as(U.officer));
    expect(res.status).toBe(200);
    expect(res.body.templates.length).toBeGreaterThanOrEqual(8);
    for (const t of res.body.templates) {
      expect(t.isOfficial).toBe(false);
      expect(String(t.disclaimer)).toContain('NOT official');
    }
    templateId = res.body.templates[0].id;
  });

  it('creates a custom college blueprint and spawns a draft exam with sections', async () => {
    const create = await request(testApp)
      .post(`/campus/v1/orgs/${ORG_A}/placement-v2/templates`)
      .set(await as(U.officer))
      .send({
        name: `Custom Blueprint ${RUN}`,
        styleFamily: 'custom_employer',
        sections: [
          { key: 'quant', label: 'Quant Screen', category: 'quantitative', durationMinutes: 20, questionCount: 15, marksPerQuestion: 1, negativeMarks: 0 },
          { key: 'coding', label: 'Coding Task', category: 'dsa_coding', durationMinutes: 40, questionCount: 2, marksPerQuestion: 20, negativeMarks: 0 },
        ],
      });
    expect(create.status).toBe(201);
    expect(create.body.isOfficial).toBe(false);
    expect(create.body.disclaimer).toContain('NOT official');

    const exam = await request(testApp)
      .post(`/campus/v1/orgs/${ORG_A}/placement-v2/templates/${create.body.id || templateId}/create-exam`)
      .set(await as(U.officer))
      .send({ title: `Draft Drive Exam ${RUN}` });
    expect(exam.status).toBe(201);
    expect(exam.body.test.isPublished).toBe(false);
    expect(exam.body.sections).toHaveLength(2);
  });

  it('creates rounds, saves scores, and auto-shortlists by cutoff', async () => {
    const r1 = await request(testApp)
      .post(`/campus/v1/orgs/${ORG_A}/placement-v2/drives/${DRIVE_A}/rounds`)
      .set(await as(U.officer))
      .send({ name: 'Aptitude Screen', kind: 'aptitude', cutoffPercent: 60 });
    expect(r1.status).toBe(201);
    round1Id = r1.body.id;

    const r2 = await request(testApp)
      .post(`/campus/v1/orgs/${ORG_A}/placement-v2/drives/${DRIVE_A}/rounds`)
      .set(await as(U.officer))
      .send({ name: 'Technical Interview', kind: 'interview' });
    expect(r2.status).toBe(201);
    round2Id = r2.body.id;

    const sc = await request(testApp)
      .post(`/campus/v1/orgs/${ORG_A}/placement-v2/drives/${DRIVE_A}/round-scores`)
      .set(await as(U.officer))
      .send({
        roundId: round1Id,
        entries: [
          { studentId: U.student1, score: 42, maxScore: 50 },
          { studentId: U.student2, score: 24, maxScore: 50 },
        ],
      });
    expect(sc.status).toBe(201);
    expect(sc.body.scores[0].percent).toBe(84);

    const shortlist = await request(testApp)
      .post(`/campus/v1/orgs/${ORG_A}/placement-v2/drives/${DRIVE_A}/rounds/${round1Id}/shortlist`)
      .set(await as(U.officer))
      .send({ cutoffPercent: 60, syncRegistrations: true });
    expect(shortlist.status).toBe(200);
    expect(shortlist.body.shortlisted).toBe(1);
    expect(shortlist.body.rejected).toBe(1);
  });

  it('schedules and updates interviews and records immutable placement history', async () => {
    const create = await request(testApp)
      .post(`/campus/v1/orgs/${ORG_A}/placement-v2/drives/${DRIVE_A}/interviews`)
      .set(await as(U.officer))
      .send({
        roundId: round2Id,
        studentId: U.student1,
        interviewerId: U.interviewer,
        scheduledAt: new Date(Date.now() + 86_400_000).toISOString(),
        durationMinutes: 45,
        locationOrLink: 'Seminar Hall B',
      });
    expect(create.status).toBe(201);
    interviewId = create.body.id;

    const upd = await request(testApp)
      .patch(`/campus/v1/orgs/${ORG_A}/placement-v2/drives/${DRIVE_A}/interviews/${interviewId}`)
      .set(await as(U.officer))
      .send({ outcome: 'selected', score: 88, feedback: 'Clear fundamentals and debugging.' });
    expect(upd.status).toBe(200);
    expect(upd.body.outcome).toBe('selected');

    const hist = await request(testApp)
      .get(`/campus/v1/orgs/${ORG_A}/placement-v2/history?driveId=${DRIVE_A}`)
      .set(await as(U.officer));
    expect(hist.status).toBe(200);
    expect(hist.body.length).toBeGreaterThanOrEqual(4);
  });

  it('computes honest readiness with null for unmeasured dimensions and serves employer reports', async () => {
    const comp = await request(testApp)
      .post(`/campus/v1/orgs/${ORG_A}/placement-v2/readiness/compute`)
      .set(await as(U.officer))
      .send({ studentIds: [U.student1, U.student2] });
    expect(comp.status).toBe(200);
    expect(comp.body.computedCount).toBe(2);

    const stu1 = await request(testApp)
      .get(`/campus/v1/orgs/${ORG_A}/placement-v2/readiness/${U.student1}`)
      .set(await as(U.officer));
    expect(stu1.status).toBe(200);
    expect(stu1.body.profile.aptitudeScore).toBeGreaterThan(0);
    expect(stu1.body.profile.codingScore).toBeNull();
    expect(stu1.body.profile.communicationScore).toBeNull();

    const myRes = await request(testApp)
      .get(`/campus/v1/orgs/${ORG_A}/placement-v2/my/readiness`)
      .set(await as(U.student1));
    expect(myRes.status).toBe(200);
    expect(myRes.body.profile.codingScore).toBeNull();
    expect(myRes.body.recommendations.length).toBeGreaterThan(0);

    const csv = await request(testApp)
      .get(`/campus/v1/orgs/${ORG_A}/placement-v2/drives/${DRIVE_A}/employer-report?format=csv`)
      .set(await as(U.officer));
    expect(csv.status).toBe(200);
    expect(csv.headers['content-type']).toContain('text/csv');
    expect(String(csv.headers['content-disposition'] ?? '')).toMatch(/Helios/i);
    expect(csv.text).toContain('W12-001');
    expect(csv.text).toContain('85.5');
  });

  it('blocks cross-org admin and prevents students from accessing staff routes', async () => {
    const crossOrg = await request(testApp)
      .get(`/campus/v1/orgs/${ORG_A}/placement-v2/templates`)
      .set(await as(U.adminB));
    expect(crossOrg.status).toBe(403);

    const studentStaff = await request(testApp)
      .get(`/campus/v1/orgs/${ORG_A}/placement-v2/history`)
      .set(await as(U.student1));
    expect(studentStaff.status).toBe(403);
  });
});
