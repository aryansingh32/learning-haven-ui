import { Router } from 'express';
import { z } from 'zod';
import { normalizePolicy, PROCTORING_EVENTS } from '@repo/assessment-core';
import { userOf } from '../auth';
import { asSystem, asUser } from '../db';
import { clientOf } from '../controls';
import { finishCurrentSection, getAttemptView, heartbeat, recordEvent, runSamples, saveAnswer, saveSnapshot, startAttempt, submitAttempt } from '../services/attempts';
import { releasedToStudent } from '../services/publication';
import { JUDGED_LANGUAGES } from '../services/judge';
import { myCourseAssignments } from './courses';
import { myDrives, setMyRegistration } from './drives';

export const studentRouter = Router();
const uuid = z.string().uuid();

/** Placement drives I'm eligible for, with my application. */
studentRouter.get('/drives', async (req, res) => {
  res.json(await myDrives(userOf(req)));
});
studentRouter.post('/drives/:id/apply', async (req, res) => {
  res.json(await setMyRegistration(userOf(req), uuid.parse(req.params.id), true));
});
studentRouter.post('/drives/:id/withdraw', async (req, res) => {
  res.json(await setMyRegistration(userOf(req), uuid.parse(req.params.id), false));
});

/** Courses my college gave my batches, with my chapter progress. */
studentRouter.get('/course-assignments', async (req, res) => {
  res.json(await myCourseAssignments(userOf(req)));
});

/** Published assignments for every batch I'm in, with my attempt status. */
/** Study materials the student's colleges published to them (RLS: published, their college, their batch). */
studentRouter.get('/materials', async (req, res) => {
  const userId = userOf(req);
  const rows = await asUser(userId, async (db) => (await db.query(
    `select m.id, m.org_id as "orgId", m.title, m.kind, m.body, m.url, m.tags, m.course_id as "courseId",
            m.batch_id as "batchId", b.name as "batchName", m.updated_at as "updatedAt"
       from campus.study_materials m left join campus.batches b on b.id = m.batch_id
      order by m.updated_at desc limit 200`)).rows);
  // College names (RLS lets members read their own college rows).
  const names = new Map(await asUser(userId, async (db) => (await db.query<{ id: string; name: string }>(
    `select id, name from campus.organizations where id = any($1::uuid[])`, [[...new Set(rows.map((r) => r.orgId))]])).rows.map((r) => [r.id, r.name] as [string, string])));
  res.json(rows.map((r) => ({ ...r, college: names.get(r.orgId) ?? null })));
});

studentRouter.get('/assignments', async (req, res) => {
  const userId = userOf(req);
  const rows = await asUser(userId, async (db) => {
    const { rows } = await db.query(
      `select a.id, a.title, a.instructions, a.opens_at, a.closes_at, a.max_attempts, a.result_release,
              a.results_released_at, a.duration_seconds, a.test_id, a.proctoring,
              o.name as org_name, b.name as batch_name,
              (select count(*) from public.test_attempts x where x.assignment_id = a.id and x.user_id = $1)::int as attempts_used,
              (select x.id from public.test_attempts x where x.assignment_id = a.id and x.user_id = $1
                 order by x.attempt_number desc limit 1) as latest_attempt_id,
              (select x.status from public.test_attempts x where x.assignment_id = a.id and x.user_id = $1
                 order by x.attempt_number desc limit 1) as latest_status,
              (select max(x.score) from public.test_attempts x where x.assignment_id = a.id and x.user_id = $1
                 and x.status = 'completed') as best_score,
              (select max(x.total_marks) from public.test_attempts x where x.assignment_id = a.id and x.user_id = $1) as total_marks,
              (select c.extra_percent from campus.assignment_accommodations c where c.assignment_id = a.id and c.user_id = $1) as extra_percent
         from campus.assignments a
         join campus.organizations o on o.id = a.org_id
         join campus.batches b on b.id = a.batch_id
        where a.status = 'published' and campus.is_assignment_target(a.id)
        order by a.closes_at asc`,
      [userId]
    );
    return rows;
  });

  // College tests aren't readable by students, so durations come from a
  // system lookup restricted to the assignments RLS already showed them.
  const testIds = [...new Set(rows.map((r) => r.test_id))];
  const testInfo = new Map<string, { duration: number; sections: Array<{ name: string; minutes: number }> | null }>(
    testIds.length === 0 ? [] : await asSystem(async (db) => {
      const { rows: tests } = await db.query<{ id: string; duration_seconds: number; section_time_locked: boolean; sections: Array<{ name: string; seconds: number | null }> | null }>(
        `select t.id, t.duration_seconds, t.section_time_locked,
                (select json_agg(json_build_object('name', s.name, 'seconds', s.duration_seconds) order by s.sort_order, s.created_at)
                   from public.test_sections s where s.test_id = t.id
                    and exists (select 1 from public.test_questions tq where tq.section_id = s.id)) as sections
           from public.tests t where t.id = any($1::uuid[])`, [testIds]
      );
      return tests.map((t) => {
        const sections = t.section_time_locked && t.sections
          ? t.sections.map((x) => ({ name: x.name, minutes: Math.round((x.seconds ?? 0) / 60) }))
          : null;
        // Timed-section tests last exactly as long as their sections.
        const duration = sections ? (t.sections ?? []).reduce((sum, x) => sum + (x.seconds ?? 0), 0) : t.duration_seconds;
        return [t.id, { duration, sections }] as [string, { duration: number; sections: Array<{ name: string; minutes: number }> | null }];
      });
    }));

  const now = new Date();
  const releasedIds = await asSystem((db) => releasedToStudent(db, userId, rows));
  res.json(rows.map((r) => {
    const released = releasedIds.has(r.id);
    return {
      id: r.id,
      title: r.title,
      instructions: r.instructions,
      college: r.org_name,
      batch: r.batch_name,
      opensAt: r.opens_at,
      closesAt: r.closes_at,
      durationMinutes: Math.round(((testInfo.get(r.test_id)?.sections ? testInfo.get(r.test_id)!.duration : r.duration_seconds ?? testInfo.get(r.test_id)?.duration) ?? 0) * (1 + (r.extra_percent ?? 0) / 100) / 60),
      // Extra time granted to this student (already included in durationMinutes).
      extraPercent: r.extra_percent ?? 0,
      // So the student knows before starting: one section at a time, no going back.
      timedSections: testInfo.get(r.test_id)?.sections?.map((x) => ({ ...x, minutes: Math.round(x.minutes * (1 + (r.extra_percent ?? 0) / 100)) })) ?? null,
      state: now < new Date(r.opens_at) ? 'upcoming' : now >= new Date(r.closes_at) ? 'closed' : 'open',
      maxAttempts: r.max_attempts,
      attemptsUsed: r.attempts_used,
      latestAttemptId: r.latest_attempt_id,
      latestStatus: r.latest_status,
      resultsReleased: released,
      bestScore: released && r.best_score !== null ? Number(r.best_score) : null,
      totalMarks: released && r.total_marks !== null ? Number(r.total_marks) : null,
      // So the student knows the lockdown rules before pressing Start.
      proctoring: normalizePolicy(r.proctoring),
    };
  }));
});

const startBody = z.object({
  // The rules the student agreed to on the start screen (e.g. "Full screen", "No copy or paste").
  consent: z.object({
    rules: z.array(z.string().max(200)).max(20),
    webcam: z.boolean().optional(),
  }).optional(),
}).default({});

studentRouter.post('/assignments/:id/start', async (req, res) => {
  const userId = userOf(req);
  const body = startBody.parse(req.body ?? {});
  res.status(201).json(await startAttempt(userId, uuid.parse(req.params.id), body.consent, clientOf(req)));
});

studentRouter.get('/attempts/:id', async (req, res) => {
  const userId = userOf(req);
  res.json(await getAttemptView(userId, uuid.parse(req.params.id), clientOf(req)));
});

const answerBody = z.object({
  selectedOptions: z.array(z.string().min(1).max(64)).max(20).nullable().optional(),
  natValue: z.number().finite().nullable().optional(),
  code: z.string().max(50_000, 'Code exceeds the 50 KB limit.').nullable().optional(),
  language: z.enum(JUDGED_LANGUAGES).nullable().optional(),
  textValue: z.string().max(20_000, 'That answer is too long.').nullable().optional(),
  markedForReview: z.boolean().optional(),
});

studentRouter.put('/attempts/:id/answers/:questionId', async (req, res) => {
  const userId = userOf(req);
  res.json(await saveAnswer(userId, uuid.parse(req.params.id), uuid.parse(req.params.questionId), answerBody.parse(req.body), clientOf(req)));
});

const runBody = z.object({
  code: z.string().min(1, 'Write some code first.').max(50_000, 'Code exceeds the 50 KB limit.'),
  language: z.enum(JUDGED_LANGUAGES),
});

/** Run code on the sample tests of a coding question. Doesn't save or score. */
studentRouter.post('/attempts/:id/questions/:questionId/run', async (req, res) => {
  const userId = userOf(req);
  res.json(await runSamples(userId, uuid.parse(req.params.id), uuid.parse(req.params.questionId), runBody.parse(req.body), clientOf(req)));
});

/** "Still here" every 30 s while the exam is open, so invigilators see who dropped off. */
studentRouter.post('/attempts/:id/heartbeat', async (req, res) => {
  const userId = userOf(req);
  res.json(await heartbeat(userId, uuid.parse(req.params.id), clientOf(req)));
});

/** Finish the current timed section early and move on (no going back). */
studentRouter.post('/attempts/:id/sections/finish', async (req, res) => {
  const userId = userOf(req);
  res.json(await finishCurrentSection(userId, uuid.parse(req.params.id), clientOf(req)));
});

const eventBody = z.object({ type: z.enum(PROCTORING_EVENTS) });

studentRouter.post('/attempts/:id/events', async (req, res) => {
  const userId = userOf(req);
  res.json(await recordEvent(userId, uuid.parse(req.params.id), eventBody.parse(req.body).type, clientOf(req)));
});

// base64 of a JPEG of at most 45 KB (≈ 60 000 characters), optionally as a data URL.
const snapshotBody = z.object({ image: z.string().max(62_000).regex(/^(data:image\/jpeg;base64,)?[A-Za-z0-9+/]+={0,2}$/, 'Send a JPEG photo.') });

/** A webcam photo taken at a random moment (tests with webcam snapshots on). */
studentRouter.post('/attempts/:id/snapshots', async (req, res) => {
  const userId = userOf(req);
  const image = Buffer.from(snapshotBody.parse(req.body).image.replace(/^data:image\/jpeg;base64,/, ''), 'base64');
  res.status(201).json(await saveSnapshot(userId, uuid.parse(req.params.id), image, clientOf(req)));
});

studentRouter.post('/attempts/:id/submit', async (req, res) => {
  const userId = userOf(req);
  res.json(await submitAttempt(userId, uuid.parse(req.params.id), clientOf(req)));
});
