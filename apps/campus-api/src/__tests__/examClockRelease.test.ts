/**
 * Regressions for the campus audit: pause, resume, extend and reopen reach the
 * student's clocks (D1-D3), marks stay hidden until released (D4-D6), internal
 * maxima survive a recompute (D7), regrade permission and lock (D8), and the
 * language switch hides locked sections (D9).
 */
import { SignJWT } from 'jose';
import request from 'supertest';
import { app } from '../app';
import { pool } from '../db';
import { runScheduler } from '../services/notify';

const SECRET = new TextEncoder().encode(process.env.SUPABASE_JWT_SECRET!);
const id = (n: number) => `7c000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const ORG = id(1);
const BATCH = id(2);
const ADMIN = id(10);
const OFFICER = id(11); // reads reports, cannot grade
const STUDENT = id(20);
const DEVICE = 'e'.repeat(64);

async function as(sub: string) {
  const token = await new SignJWT({ role: 'authenticated' })
    .setProtectedHeader({ alg: 'HS256' }).setSubject(sub).setIssuer('http://supabase.test/auth/v1')
    .setAudience('authenticated').setIssuedAt().setExpirationTime('1h').sign(SECRET);
  return { Authorization: `Bearer ${token}`, 'X-Device-Id': DEVICE };
}
const org = (p: string) => `/campus/v1/orgs/${ORG}${p}`;
const my = (p: string) => `/campus/v1/my${p}`;
const row = async <T = any>(sql: string, args: unknown[] = []) => (await pool.query(sql, args)).rows[0] as T;
const attemptRow = (a: string) => row<{ expires_at: Date; section_started_at: Date; status: string; paused_at: Date | null }>(
  `select * from public.test_attempts where id = $1`, [a]);

/** A two-section timed test (10 minutes each), assigned and started by the student. */
async function startTimedExam(release: 'immediately' | 'manual', title: string) {
  const testId = (await request(app).post(org('/tests')).set(await as(ADMIN)).send({ title, durationMinutes: 20 })).body.id as string;
  const questions: string[] = [];
  for (const name of ['One', 'Two']) {
    const section = (await request(app).post(org(`/tests/${testId}/sections`)).set(await as(ADMIN)).send({ name, durationMinutes: 10 })).body.id;
    questions.push((await request(app).post(org(`/tests/${testId}/questions`)).set(await as(ADMIN))
      .send({ type: 'nat', body: `${name} question`, natAnswer: 1, marks: 5, sectionId: section })).body.id);
  }
  await request(app).patch(org(`/tests/${testId}`)).set(await as(ADMIN)).send({ sectionTimeLocked: true, published: true });
  const assignment = await request(app).post(org('/assignments')).set(await as(ADMIN)).send({
    batchId: BATCH, testId, title, publish: true, resultRelease: release,
    opensAt: new Date(Date.now() - 60_000), closesAt: new Date(Date.now() + 3_600_000),
  });
  expect(assignment.status).toBe(201);
  const start = await request(app).post(my(`/assignments/${assignment.body.id}/start`)).set(await as(STUDENT));
  expect(start.status).toBe(201);
  return { assignmentId: assignment.body.id as string, attemptId: start.body.attemptId as string, q1: questions[0], q2: questions[1] };
}

beforeAll(async () => {
  for (const [user, name] of [[ADMIN, 'clock-admin'], [OFFICER, 'clock-officer'], [STUDENT, 'clock-student']]) {
    await pool.query(`insert into auth.users (id, email, email_confirmed_at) values ($1, $2, now())`, [user, `${name}@c.edu`]);
    await pool.query(`insert into public.users (id, email, full_name) values ($1, $2, $3)`, [user, `${name}@c.edu`, name]);
  }
  await pool.query(`insert into campus.organizations (id, slug, name) values ($1, 'clock-college', 'Clock College')`, [ORG]);
  await pool.query(`insert into campus.batches (id, org_id, name) values ($1, $2, 'C1')`, [BATCH, ORG]);
  await pool.query(
    `insert into campus.org_memberships (org_id, user_id, role) values ($1, $2, 'admin'), ($1, $3, 'placement_officer'), ($1, $4, 'student')`,
    [ORG, ADMIN, OFFICER, STUDENT]);
  await pool.query(`insert into campus.batch_members (org_id, batch_id, user_id) values ($1, $2, $3)`, [ORG, BATCH, STUDENT]);
});

afterAll(() => pool.end());
// The scheduler also sends email; keep the suite off the network.
beforeAll(() => { jest.spyOn(global, 'fetch').mockResolvedValue(new Response('{}', { status: 200 })); });

describe('pause, resume, extend and reopen', () => {
  let exam: Awaited<ReturnType<typeof startTimedExam>>;
  const view = async () => (await request(app).get(my(`/attempts/${exam.attemptId}`)).set(await as(STUDENT))).body;
  const act = async (action: string) => request(app).post(org(`/security/attempts/${exam.attemptId}/actions`)).set(await as(ADMIN)).send({ action });
  const save = async () => request(app).put(my(`/attempts/${exam.attemptId}/answers/${exam.q1}`)).set(await as(STUDENT)).send({ natValue: 1 });

  beforeAll(async () => { exam = await startTimedExam('manual', 'Clocks'); });

  it('sends only the open section when the language is switched', async () => {
    const res = await request(app).post(my(`/attempts/${exam.attemptId}/language`)).set(await as(STUDENT)).send({ language: 'en' });
    expect(res.status).toBe(200);
    expect(Object.keys(res.body.variants)).toEqual([exam.q1]);
  });

  it('a heartbeat carries extra time to an open page', async () => {
    const before = await view();
    const res = await request(app).post(org(`/assignments/${exam.assignmentId}/attempts/${exam.attemptId}/extend`))
      .set(await as(ADMIN)).send({ minutes: 7, reason: 'Power cut' });
    expect(res.status).toBe(200);
    const beat = await request(app).post(my(`/attempts/${exam.attemptId}/heartbeat`)).set(await as(STUDENT));
    expect(Date.parse(beat.body.expiresAt) - Date.parse(before.expiresAt)).toBe(7 * 60_000);
    expect(Date.parse(beat.body.currentSection.endsAt) - Date.parse(before.currentSection.endsAt)).toBe(7 * 60_000);
    expect(beat.body.pausedAt).toBeNull();
  });

  it('a pause refuses saves with its own code and never submits the attempt', async () => {
    expect((await act('pause')).status).toBeLessThan(300);
    // Far longer than the whole test: paused since an hour ago, deadline since passed.
    await pool.query(`update public.test_attempts set started_at = now() - interval '2 hours', paused_at = now() - interval '1 hour',
      section_started_at = now() - interval '61 minutes', expires_at = now() - interval '40 minutes' where id = $1`, [exam.attemptId]);
    const refused = await save();
    expect([refused.status, refused.body.code]).toEqual([423, 'ATTEMPT_PAUSED']);
    const batch = await request(app).post(my(`/attempts/${exam.attemptId}/sync-batch`)).set(await as(STUDENT))
      .send({ items: [{ questionId: exam.q1, natValue: 1 }] });
    expect([batch.status, batch.body.code]).toEqual([423, 'ATTEMPT_PAUSED']);
    expect((await request(app).post(my(`/attempts/${exam.attemptId}/submit`)).set(await as(STUDENT))).status).toBe(423);
    await runScheduler();
    const paused = await view();
    expect(paused.status).toBe('in_progress');
    expect(paused.pausedAt).toBeTruthy();
    expect(paused.currentSection.index).toBe(0);
  });

  it('resume gives the paused time back to both clocks', async () => {
    const before = await attemptRow(exam.attemptId);
    expect((await act('resume')).status).toBeLessThan(300);
    const after = await attemptRow(exam.attemptId);
    const moved = after.expires_at.getTime() - before.expires_at.getTime();
    expect(moved).toBeGreaterThan(59 * 60_000);
    expect(after.section_started_at.getTime() - before.section_started_at.getTime()).toBe(moved);
    expect((await save()).status).toBe(200);
  });

  it('a session pause and extended resume reach the student', async () => {
    const session = (await row<{ id: string }>(
      `insert into campus.exam_sessions (org_id, assignment_id, session_label, starts_at, ends_at, status)
       values ($1, $2, 'Hall 1', now() - interval '1 minute', now() + interval '1 hour', 'active') returning id`,
      [ORG, exam.assignmentId])).id;
    const paused = await request(app).post(org(`/ops/sessions/${session}/pause`)).set(await as(ADMIN)).send({ reason: 'Fire drill' });
    expect(paused.body.pausedAttempts).toBe(1);
    expect((await save()).body.code).toBe('ATTEMPT_PAUSED');
    const before = await attemptRow(exam.attemptId);
    const resumed = await request(app).post(org(`/ops/sessions/${session}/resume`)).set(await as(ADMIN)).send({ extendMinutes: 5 });
    expect(resumed.body).toMatchObject({ resumedAttempts: 1, extendedAttempts: 1 });
    const after = await attemptRow(exam.attemptId);
    expect(after.paused_at).toBeNull();
    expect(after.expires_at.getTime() - before.expires_at.getTime()).toBeGreaterThanOrEqual(5 * 60_000);
  });

  it('a reopened timed attempt stays open, in the section it was in', async () => {
    await pool.query(`update public.test_attempts set started_at = now() - interval '2 hours',
      section_started_at = now() - interval '1 hour', expires_at = now() - interval '30 minutes' where id = $1`, [exam.attemptId]);
    expect((await view()).status).toBe('completed');
    const res = await request(app).post(org(`/ops/attempts/${exam.attemptId}/reopen`)).set(await as(ADMIN))
      .send({ reason: 'System crashed', extraMinutes: 15 });
    expect(res.status).toBe(201);
    const open = await view();
    expect(open.status).toBe('in_progress');
    expect(Date.parse(open.currentSection.endsAt)).toBeGreaterThan(Date.now() + 60_000);
  });
});

describe('what a student may see', () => {
  let exam: Awaited<ReturnType<typeof startTimedExam>>;
  const results = () => org(`/results/assignments/${exam.assignmentId}`);
  const result = async () => (await request(app).get(my(`/attempts/${exam.attemptId}`)).set(await as(STUDENT))).body.result;
  const listed = async () => (await request(app).get(my('/assignments')).set(await as(STUDENT))).body
    .find((a: { id: string }) => a.id === exam.assignmentId);
  const reeval = async () => request(app).post(my(`/assignments/${exam.assignmentId}/reevaluations`)).set(await as(STUDENT))
    .send({ attemptId: exam.attemptId, reason: 'Please check question one again' });

  beforeAll(async () => {
    exam = await startTimedExam('manual', 'Release');
    await request(app).put(my(`/attempts/${exam.attemptId}/answers/${exam.q1}`)).set(await as(STUDENT)).send({ natValue: 1 });
    await request(app).post(my(`/attempts/${exam.attemptId}/submit`)).set(await as(STUDENT));
  });

  it('refuses a re-evaluation, and so the score, before release', async () => {
    const res = await reeval();
    expect(res.status).toBe(403);
    expect(JSON.stringify(res.body)).not.toContain('oldMarks');
    expect(await result()).toEqual({ released: false });
  });

  it('publishes a scheduled result all the way to the student', async () => {
    const computed = await request(app).post(`${results()}/compute`).set(await as(ADMIN)).send({ internalMaxMarks: 20 });
    expect(computed.status).toBeLessThan(300);
    const scheduled = await request(app).post(`${results()}/publish-schedule`).set(await as(ADMIN))
      .send({ action: 'schedule', scheduledFor: new Date(Date.now() + 60_000).toISOString() });
    expect(scheduled.status).toBe(200);
    await pool.query(`update campus.result_publications set scheduled_for = now() - interval '1 second' where assignment_id = $1`, [exam.assignmentId]);
    await runScheduler();
    expect(await row(`select published_at is not null as published from campus.result_records where assignment_id = $1`, [exam.assignmentId]))
      .toEqual({ published: true });
    expect(await result()).toMatchObject({ released: true, score: 5 });
    expect((await listed()).bestScore).toBe(5);
  });

  it('keeps the internal maximum when a recompute omits it', async () => {
    const max = () => row<{ max_marks: string }>(`select max_marks from campus.result_records where assignment_id = $1`, [exam.assignmentId]);
    const before = await max();
    expect(Number(before.max_marks)).toBe(30);
    expect((await request(app).post(`${results()}/compute`).set(await as(ADMIN)).send({})).status).toBeLessThan(300);
    expect(await max()).toEqual(before);
  });

  it('hides a withheld result everywhere, even with immediate release', async () => {
    await pool.query(`update campus.assignments set result_release = 'immediately' where id = $1`, [exam.assignmentId]);
    await pool.query(`update campus.result_records set withheld = true, withheld_reason = 'Fees due' where assignment_id = $1`, [exam.assignmentId]);
    expect(await result()).toEqual({ released: false });
    expect(await listed()).toMatchObject({ resultsReleased: false, bestScore: null, totalMarks: null });
    expect((await reeval()).status).toBe(403);
  });

  it('hides a revoked publication', async () => {
    await pool.query(`update campus.result_records set withheld = false where assignment_id = $1`, [exam.assignmentId]);
    expect((await request(app).post(`${results()}/publish-schedule`).set(await as(ADMIN)).send({ action: 'revoke' })).status).toBe(200);
    expect(await result()).toEqual({ released: false });
  });

  it('needs grading permission to regrade, and respects the grade lock', async () => {
    const regrade = async (who: string) => request(app).post(org(`/assignments/${exam.assignmentId}/regrade`)).set(await as(who)).send({ rejudge: true });
    expect((await regrade(OFFICER)).status).toBe(403);
    await pool.query(`insert into campus.assignment_eval_policies (org_id, assignment_id, grade_locked) values ($1, $2, true)
      on conflict (assignment_id) do update set grade_locked = true`, [ORG, exam.assignmentId]);
    const locked = await regrade(ADMIN);
    expect([locked.status, locked.body.code]).toEqual([423, 'GRADES_LOCKED']);
  });
});
