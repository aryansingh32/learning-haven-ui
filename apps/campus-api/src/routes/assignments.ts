import { createHash, createHmac, randomBytes, timingSafeEqual } from 'crypto';
import { Router } from 'express';
import { z } from 'zod';
import { codeFingerprint, fastAndHighScoring, normalizePolicy, similarPairs, textAnswerMatches, textFingerprint, toCsv } from '@repo/assessment-core';
import { userOf } from '../auth';
import { requireOrgModule } from '../controls';
import { asSystem, asUser, Db } from '../db';
import { env } from '../env';
import { badRequest, forbidden, HttpError, notFound } from '../errors';
import { requireAnyPermission, requirePermission } from '../permissions';
import { assertGradesNotLockedTx, attemptProgress, AttemptRow, extendAttempt, forceSubmitAttempt, gradeCodingAnswers, markAnswer, markingQuestionsForAttempts, setAttemptFeedback } from '../services/attempts';
import { judgeAvailable } from '../services/judge';
import { logExport } from '../services/audit';
import { logger } from '../logger';
import { notifyAssignmentPublished, notifyFeedback, notifyResultsReleased } from '../services/notify';

const rawBlindSecret = (() => {
  const dedicated = env.BLIND_TOKEN_SECRET?.trim();
  if (dedicated) return dedicated;
  const fallback = env.SUPABASE_JWT_SECRET || env.CRON_SECRET;
  if (fallback) return fallback;
  if (env.NODE_ENV === 'production') {
    throw new Error('BLIND_TOKEN_SECRET (min 32 chars) must be set in production.');
  }
  return randomBytes(32).toString('hex');
})();
const BLIND_SECRET = createHash('sha256').update(rawBlindSecret).digest();
const BLIND_TOKEN_RE = /^blind_[0-9a-f]{24}$/;
const blindTokenOf = (assignmentId: string, attemptId: string) =>
  `blind_${createHmac('sha256', BLIND_SECRET).update(`blind-mark:${assignmentId}:${attemptId}`).digest('hex').slice(0, 24)}`;

export const assignmentsRouter = Router({ mergeParams: true });
const uuid = z.string().uuid();
const orgIdOf = (req: { params: Record<string, string | string[]> }) => uuid.parse(req.params.orgId);

assignmentsRouter.get('/', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  // Authors, invigilators and report viewers all need the list; RLS decides the rows.
  await requireAnyPermission(userId, orgId, ['assessments.create', 'assessments.invigilate', 'reports.view', 'assessments.grade']);
  res.json(await asUser(userId, async (db) => (await db.query(
    `select a.id, a.title, a.status, a.opens_at as "opensAt", a.closes_at as "closesAt", a.max_attempts as "maxAttempts",
            a.result_release as "resultRelease", a.results_released_at as "resultsReleasedAt",
            a.batch_id as "batchId", b.name as "batchName", a.test_id as "testId", t.title as "testTitle",
            a.section_id as "sectionId", (select s.name from campus.sections s where s.id = a.section_id) as "sectionName",
            a.eligibility, a.paper_versions as "paperVersions",
            (select count(*) from campus.assignment_students(a.id))::int as "assigned",
            (select count(distinct x.user_id) from public.test_attempts x where x.assignment_id = a.id)::int as "started",
            (select count(distinct x.user_id) from public.test_attempts x
               where x.assignment_id = a.id and x.status = 'completed')::int as "submitted"
       from campus.assignments a
       join campus.batches b on b.id = a.batch_id
       left join public.tests t on t.id = a.test_id
      where a.org_id = $1 and a.status <> 'archived'
      order by a.opens_at desc`,
    [orgId]
  )).rows));
});

const proctoringBody = z.object({
  enabled: z.boolean(),
  requireFullscreen: z.boolean(),
  blockClipboard: z.boolean(),
  warnFirst: z.boolean(),
  maxViolations: z.number().int().min(1).max(50).nullable(),
  webcamSnapshots: z.boolean(),
}).partial();

/** A rule naming a school or department also covers the units inside it. */
export async function withSubUnits(db: Db, orgId: string, e: z.infer<typeof eligibilityBody>) {
  if (!e.departmentIds?.length) return e;
  const { rows } = await db.query<{ id: string }>(
    `with recursive u as (
       select id from campus.departments where org_id = $1 and id = any($2::uuid[])
       union select d.id from campus.departments d join u on d.parent_id = u.id where d.org_id = $1)
     select id from u`, [orgId, e.departmentIds]);
  return { ...e, departmentIds: rows.map((r) => r.id) };
}

export const eligibilityBody = z.object({
  minCgpa: z.number().min(0).max(10).optional(),
  maxBacklogs: z.number().int().min(0).max(100).optional(),
  minTenth: z.number().min(0).max(100).optional(),
  minTwelfth: z.number().min(0).max(100).optional(),
  departmentIds: z.array(uuid).max(50).optional(),
}).strict();

const assignmentBody = z.object({
  batchId: uuid,
  sectionId: uuid.nullable().optional(),
  eligibility: eligibilityBody.default({}),
  paperVersions: z.number().int().min(1).max(4).default(1),
  testId: uuid,
  title: z.string().trim().min(3).max(200),
  instructions: z.string().trim().max(5000).nullable().optional(),
  opensAt: z.coerce.date(),
  closesAt: z.coerce.date(),
  durationMinutes: z.number().int().min(1).max(1440).nullable().optional(),
  maxAttempts: z.number().int().min(1).max(10).default(1),
  shuffleQuestions: z.boolean().default(true),
  shuffleOptions: z.boolean().default(true),
  resultRelease: z.enum(['immediately', 'after_close', 'manual']).default('after_close'),
  proctoring: proctoringBody.optional(),
  publish: z.boolean().default(false),
}).refine((a) => a.closesAt > a.opensAt, { path: ['closesAt'], message: 'The test must close after it opens.' });

async function canApprovePublish(db: Db, orgId: string, userId: string): Promise<boolean> {
  const { rows } = await db.query<{ ok: boolean }>(
    `select (
       campus.has_org_permission($1, 'org.manage')
       or campus.is_platform_admin()
       or exists (
         select 1 from campus.org_memberships m
          where m.org_id = $1 and m.user_id = $2 and m.status = 'active'
            and m.role in ('owner', 'admin', 'exam_controller')
       )
     ) as ok`,
    [orgId, userId]
  );
  return rows[0]?.ok === true;
}

async function assertNoUnpublishableExtendedQuestions(db: Db, orgId: string, testId: string): Promise<void> {
  const { rows } = await db.query<{ n: number }>(
    `select count(*)::int as n
       from public.test_questions tq
       join campus.extended_question_specs es
         on es.question_id = tq.question_id and es.org_id = $2
      where tq.test_id = $1 and es.publishable = false`,
    [testId, orgId]
  );
  if ((rows[0]?.n ?? 0) > 0) {
    throw badRequest('This test contains draft-only extended question types that cannot be published yet.');
  }
}

async function buildAssignmentConfigSnapshot(db: Db, orgId: string, assignmentId: string): Promise<{ configVersion: number; snapshot: Record<string, unknown> } | null> {
  const row = (await db.query<Record<string, unknown>>(
    `select id, title, status, exam_state as "examState", test_id as "testId", batch_id as "batchId",
            section_id as "sectionId", opens_at as "opensAt", closes_at as "closesAt",
            duration_seconds as "durationSeconds", max_attempts as "maxAttempts",
            shuffle_questions as "shuffleQuestions", shuffle_options as "shuffleOptions",
            result_release as "resultRelease", proctoring, eligibility, paper_versions as "paperVersions",
            config_version as "configVersion"
       from campus.assignments
      where id = $1 and org_id = $2`,
    [assignmentId, orgId]
  )).rows[0];
  if (!row) return null;
  return {
    configVersion: (row.configVersion as number) ?? 1,
    snapshot: { exam: row, capturedAt: new Date().toISOString(), source: 'assignments_publish' },
  };
}

async function persistAssignmentConfigSnapshot(
  orgId: string,
  assignmentId: string,
  actorId: string,
  payload: { configVersion: number; snapshot: Record<string, unknown> } | null
): Promise<void> {
  if (!payload) return;
  await asSystem((db) =>
    db.query(
      `insert into campus.assignment_config_snapshots (org_id, assignment_id, config_version, snapshot, created_by)
       values ($1, $2, $3, $4::jsonb, $5)`,
      [orgId, assignmentId, payload.configVersion, JSON.stringify(payload.snapshot), actorId]
    )
  );
}

async function assertGradesNotLocked(orgId: string, assignmentId: string): Promise<void> {
  const locked = await asSystem(async (db) => (
    await db.query<{ grade_locked: boolean }>(
      `select grade_locked from campus.assignment_eval_policies where org_id = $1 and assignment_id = $2`,
      [orgId, assignmentId]
    )
  ).rows[0]?.grade_locked === true);
  if (locked) {
    throw new HttpError(423, 'Grades are locked for this assignment. Unlock with a reason before making changes.', undefined, 'GRADES_LOCKED');
  }
}

assignmentsRouter.post('/', requireOrgModule('exam-builder'), async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const a = assignmentBody.parse(req.body);
  await requirePermission(userId, orgId, 'assessments.create');
  const created = await asUser(userId, async (db) => {
    if (a.publish) {
      if (!(await canApprovePublish(db, orgId, userId))) {
        throw forbidden('Only an Exam Controller, Admin, or Owner can publish an assignment.');
      }
      await assertNoUnpublishableExtendedQuestions(db, orgId, a.testId);
      await db.query(`select set_config('app.allow_exam_state', 'on', true)`);
    }
    const row = (await db.query(
      `insert into campus.assignments
         (org_id, batch_id, test_id, title, instructions, opens_at, closes_at, duration_seconds, max_attempts,
          shuffle_questions, shuffle_options, result_release, proctoring, status, exam_state,
          approved_by, approved_at, created_by, section_id, eligibility, paper_versions)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13::jsonb, $14, $15,
               $16, case when $17::boolean then now() else null end, $18, $19, $20::jsonb, $21)
       returning id, title, status`,
      [orgId, a.batchId, a.testId, a.title, a.instructions ?? null, a.opensAt, a.closesAt,
       a.durationMinutes ? a.durationMinutes * 60 : null, a.maxAttempts, a.shuffleQuestions, a.shuffleOptions,
       a.resultRelease, JSON.stringify(normalizePolicy(a.proctoring)), a.publish ? 'published' : 'draft',
       a.publish ? 'published' : 'draft', a.publish ? userId : null, a.publish, userId,
       a.sectionId ?? null, JSON.stringify(await withSubUnits(db, orgId, a.eligibility)), a.paperVersions]
    )).rows[0];
    const snapshotPayload = a.publish ? await buildAssignmentConfigSnapshot(db, orgId, row.id) : null;
    return { row, snapshotPayload };
  });
  if (created.snapshotPayload) {
    await persistAssignmentConfigSnapshot(orgId, created.row.id, userId, created.snapshotPayload);
  }
  if (created.row.status === 'published') await notifyAssignmentPublished(created.row.id);
  res.status(201).json(created.row);
});

const assignmentPatch = z.object({
  status: z.enum(['draft', 'published', 'archived']).optional(),
  opensAt: z.coerce.date().optional(),
  closesAt: z.coerce.date().optional(),
  releaseResults: z.literal(true).optional(),
  eligibility: eligibilityBody.optional(),
});

assignmentsRouter.patch('/:assignmentId', requireOrgModule('exam-builder'), async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const body = assignmentPatch.parse(req.body);
  await requirePermission(userId, orgId, 'assessments.create');
  const assignmentId = uuid.parse(req.params.assignmentId);
  const updated = await asUser(userId, async (db) => {
    const existing = (await db.query<{ opens_at: Date; closes_at: Date; test_id: string; status: string }>(
      `select opens_at, closes_at, test_id, status from campus.assignments where id = $1 and org_id = $2`, [assignmentId, orgId])).rows[0];
    if (!existing) return null;
    if (body.opensAt || body.closesAt) {
      const nextOpens = body.opensAt ?? new Date(existing.opens_at);
      const nextCloses = body.closesAt ?? new Date(existing.closes_at);
      if (nextCloses <= nextOpens) throw badRequest('The test must close after it opens.');
    }
    const publishingNow = body.status === 'published' && existing.status !== 'published';
    if (publishingNow) {
      if (!(await canApprovePublish(db, orgId, userId))) {
        throw forbidden('Only an Exam Controller, Admin, or Owner can publish an assignment.');
      }
      await assertNoUnpublishableExtendedQuestions(db, orgId, existing.test_id);
      await db.query(`select set_config('app.allow_exam_state', 'on', true)`);
    } else if (body.status) {
      await db.query(`select set_config('app.allow_exam_state', 'on', true)`);
    }
    const row = (await db.query(
      `update campus.assignments set
          status = coalesce($3, status),
          exam_state = case
            when $8::boolean then 'published'
            when $3 = 'archived' then 'archived'
            when $3 = 'draft' then 'draft'
            else exam_state
          end,
          approved_by = case when $8::boolean then $9 else approved_by end,
          approved_at = case when $8::boolean then now() else approved_at end,
          config_version = case when $8::boolean then config_version + 1 else config_version end,
          opens_at = coalesce($4, opens_at),
          closes_at = coalesce($5, closes_at),
          results_released_at = case when $6::boolean then coalesce(results_released_at, now()) else results_released_at end,
          eligibility = coalesce($7::jsonb, eligibility)
        where id = $1 and org_id = $2
        returning id, status, opens_at as "opensAt", closes_at as "closesAt", results_released_at as "resultsReleasedAt"`,
      [assignmentId, orgId, body.status ?? null, body.opensAt ?? null, body.closesAt ?? null,
       body.releaseResults === true, body.eligibility ? JSON.stringify(await withSubUnits(db, orgId, body.eligibility)) : null,
       publishingNow, userId]
    )).rows[0];
    const snapshotPayload = publishingNow && row ? await buildAssignmentConfigSnapshot(db, orgId, row.id) : null;
    return { row, snapshotPayload };
  });
  if (!updated?.row) throw notFound('Assignment not found in this college.');
  if (updated.snapshotPayload) {
    await persistAssignmentConfigSnapshot(orgId, updated.row.id, userId, updated.snapshotPayload);
  }
  if (body.status === 'published') await notifyAssignmentPublished(updated.row.id);
  if (body.releaseResults) await notifyResultsReleased(updated.row.id);
  res.json(updated.row);
});

const SUBMIT_REASON: Record<string, string> = {
  manual: 'Submitted', timeout: 'Time ran out', violations: 'Auto-submitted (violations)', closed: 'Closed',
  invigilator: 'Ended by invigilator',
};
const REVIEW_OUTCOME: Record<string, string> = { no_issue: 'No issue', warning: 'Warning', malpractice: 'Malpractice' };

/**
 * One row per student in the batch — including those who never started —
 * so averages and completion rates reflect everyone who was assigned.
 */
assignmentsRouter.get('/:assignmentId/results', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const assignmentId = uuid.parse(req.params.assignmentId);
  await requirePermission(userId, orgId, 'reports.view');

  const data = await asUser(userId, async (db) => {
    const assignment = (await db.query(
      `select a.id, a.title, a.batch_id, a.closes_at, b.name as batch_name
         from campus.assignments a join campus.batches b on b.id = a.batch_id
        where a.id = $1 and a.org_id = $2`, [assignmentId, orgId])).rows[0];
    if (!assignment) return null;
    const members = (await db.query<{ user_id: string; roll_number: string | null }>(
      `select user_id, roll_number from campus.assignment_students($1)`, [assignment.id])).rows;
    const attempts = (await db.query<{
      user_id: string; status: string; score: string | null; total_marks: string; submitted_at: string | null;
      violation_count: number; submit_reason: string | null; attempt_number: number; grading_pending: boolean;
      marking_pending: boolean; review_outcome: string | null; version: string | null;
    }>(
      `select t.user_id, t.status, t.score, t.total_marks, t.submitted_at, t.violation_count, t.submit_reason, t.attempt_number,
              exists (select 1 from jsonb_array_elements(t.answers) a where a->>'grading' = 'pending' and coalesce(a->>'code', '') <> '') as grading_pending,
              exists (select 1 from jsonb_array_elements(t.answers) a where a->>'grading' = 'pending' and coalesce(a->>'text_value', '') <> '') as marking_pending,
              t.question_order->>'version' as version,
              (select r.outcome from campus.incident_reviews r where r.attempt_id = t.id order by r.created_at desc limit 1) as review_outcome
         from public.test_attempts t where t.assignment_id = $1`, [assignmentId])).rows;
    return { assignment, members, attempts };
  });
  if (!data) throw notFound('Assignment not found in this college.');

  const names = await asSystem(async (db) => new Map((await db.query<{ id: string; full_name: string | null; email: string }>(
    `select id, full_name, email from public.users where id = any($1::uuid[])`,
    [data.members.map((m) => m.user_id)]
  )).rows.map((r) => [r.id, r])));

  const rows = data.members.map((m) => {
    const mine = data.attempts.filter((a) => a.user_id === m.user_id);
    const done = mine.filter((a) => a.status === 'completed');
    const best = done.sort((x, y) => Number(y.score) - Number(x.score))[0];
    const totalMarks = Number(best?.total_marks ?? mine[0]?.total_marks ?? 0);
    const score = best ? Number(best.score) : null;
    return {
      userId: m.user_id,
      rollNumber: m.roll_number,
      name: names.get(m.user_id)?.full_name ?? null,
      email: names.get(m.user_id)?.email ?? null,
      status: best ? 'submitted' : mine.length ? 'in_progress' : 'not_attempted',
      score,
      totalMarks: totalMarks || null,
      percent: score !== null && totalMarks > 0 ? Math.round((score / totalMarks) * 1000) / 10 : null,
      attempts: mine.length,
      violations: mine.reduce((sum, a) => sum + a.violation_count, 0),
      submitReason: best?.submit_reason ?? null,
      submittedAt: best?.submitted_at ?? null,
      // Coding answers not judged yet (judge was down at submit) — see /regrade.
      gradingPending: done.some((a) => a.grading_pending),
      // Written answers waiting for an evaluator.
      markingPending: done.some((a) => a.marking_pending),
      paperVersion: (best ?? mine[0])?.version ?? null,
      // The invigilator's latest decision on the attempt that counts (or the open one).
      review: (best ?? mine[0])?.review_outcome ?? null,
    };
  }).sort((a, b) => (a.rollNumber ?? '').localeCompare(b.rollNumber ?? '', undefined, { numeric: true }));

  const scored = rows.filter((r) => r.percent !== null).map((r) => r.percent!);
  const summary = {
    assigned: rows.length,
    submitted: rows.filter((r) => r.status === 'submitted').length,
    notAttempted: rows.filter((r) => r.status === 'not_attempted').length,
    averagePercent: scored.length ? Math.round((scored.reduce((s, p) => s + p, 0) / scored.length) * 10) / 10 : null,
    highestPercent: scored.length ? Math.max(...scored) : null,
    lowestPercent: scored.length ? Math.min(...scored) : null,
    flagged: rows.filter((r) => r.violations > 0).length,
    gradingPending: rows.filter((r) => r.gradingPending).length,
    markingPending: rows.filter((r) => r.markingPending).length,
  };

  if (req.query.format === 'csv') {
    await requirePermission(userId, orgId, 'reports.export');
    await logExport(orgId, userId, 'results', `Results of ${data.assignment.title} (${data.assignment.batch_name})`);
    const header = ['Roll number', 'Name', 'Email', 'Status', 'Score', 'Out of', 'Percent', 'Attempts', 'Violations', 'Review', 'How it ended', 'Submitted at'];
    const csvRows = rows.map((r) => [
      r.rollNumber, r.name, r.email,
      r.status === 'submitted' ? 'Submitted' : r.status === 'in_progress' ? 'In progress' : 'Not attempted',
      r.score, r.totalMarks, r.percent, r.attempts, r.violations, r.review ? REVIEW_OUTCOME[r.review] : '',
      r.submitReason ? SUBMIT_REASON[r.submitReason] : '', r.submittedAt ? new Date(r.submittedAt).toISOString() : '',
    ]);
    const filename = `${data.assignment.title}-${data.assignment.batch_name}`.replace(/[^a-z0-9-]+/gi, '_').slice(0, 80);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}.csv"`);
    return res.send('\uFEFF' + toCsv(header, csvRows));
  }

  res.json({ assignment: { id: data.assignment.id, title: data.assignment.title, batch: data.assignment.batch_name }, summary, rows });
});

const regradeBody = z.object({ rejudge: z.boolean().default(false) });

/**
 * Judge coding answers of submitted attempts again: by default only those
 * still pending (judge was down at submit); `rejudge` re-runs every coding
 * answer, e.g. after fixing a question's test cases.
 */
assignmentsRouter.post('/:assignmentId/regrade', requireOrgModule('evaluation'), async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const assignmentId = uuid.parse(req.params.assignmentId);
  const { rejudge } = regradeBody.parse(req.body ?? {});
  // Regrading rewrites scores, so reading reports is not enough.
  await requirePermission(userId, orgId, 'assessments.grade');
  await visibleToStaff(userId, orgId, assignmentId);
  await asSystem((db) => assertGradesNotLockedTx(db, orgId, assignmentId));
  if (!judgeAvailable()) throw new HttpError(503, 'The code judge is not configured yet, so coding answers cannot be graded.');

  // RLS proves this college's staff may see these attempts.
  const attemptIds = await asUser(userId, async (db) => (await db.query<{ id: string }>(
    `select t.id from public.test_attempts t join campus.assignments a on a.id = t.assignment_id
      where t.assignment_id = $1 and a.org_id = $2 and t.status = 'completed'
        and ($3 or exists (select 1 from jsonb_array_elements(t.answers) x where x->>'grading' = 'pending' and coalesce(x->>'code', '') <> ''))`,
    [assignmentId, orgId, rejudge]
  )).rows.map((r) => r.id));

  let processedAttempts = 0;
  let judged = 0;
  let pending = 0;
  let regradeError: string | null = null;
  try {
    for (const id of attemptIds) {
      const r = await gradeCodingAnswers(id, rejudge);
      processedAttempts++;
      judged += r.judged;
      pending += r.pending;
    }
  } catch (err) {
    regradeError = err instanceof Error ? err.message : String(err);
    throw err;
  } finally {
    if (processedAttempts > 0) {
      await asSystem((db) => db.query(
        `insert into campus.audit_log (org_id, actor_id, action, entity, entity_id, summary, changes)
         values ($1, $2, 'update', 'assignments', $3, $4, $5::jsonb)`,
        [
          orgId,
          userId,
          assignmentId,
          regradeError
            ? `Regraded coding answers (partial: ${processedAttempts}/${attemptIds.length} attempts, ${judged} judged, ${pending} pending)`
            : `Regraded coding answers (${judged} judged, ${pending} pending)`,
          JSON.stringify({
            rejudge,
            attempts: attemptIds.length,
            processedAttempts,
            judged,
            pending,
            ...(regradeError ? { partial: true, error: regradeError.slice(0, 200) } : {}),
          }),
        ]
      )).catch((auditErr) => {
        logger.error('Failed to write regrade audit log', { error: auditErr instanceof Error ? auditErr.message : String(auditErr) });
      });
    }
  }
  res.json({ attempts: attemptIds.length, judged, pending });
});

assignmentsRouter.get('/:assignmentId/attempts/:attemptId/events', requireOrgModule('proctoring'), async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requirePermission(userId, orgId, 'reports.view');
  const events = await asUser(userId, async (db) => (await db.query(
    `select e.event_type as type, e.severity, e.occurred_at as "occurredAt", e.details->>'ip' as ip
       from campus.proctoring_events e join public.test_attempts a on a.id = e.attempt_id
      where e.attempt_id = $1 and a.assignment_id = $2 and e.org_id = $3 order by e.occurred_at`,
    [uuid.parse(req.params.attemptId), uuid.parse(req.params.assignmentId), orgId]
  )).rows);
  if (events.length === 0) {
    const exists = await asUser(userId, async (db) => (await db.query(
      `select 1 from public.test_attempts where id = $1 and assignment_id = $2`,
      [uuid.parse(req.params.attemptId), uuid.parse(req.params.assignmentId)])).rowCount);
    if (!exists) throw badRequest('That attempt is not part of this assignment.');
  }
  res.json(events);
});

// ── Live invigilation ────────────────────────────────────────────────────────
const OFFLINE_AFTER_MS = 60_000;
const WATCHERS = ['assessments.invigilate', 'reports.view'] as const;

/** Prove the caller may see this assignment (RLS), returning its basics. */
async function visibleToStaff(userId: string, orgId: string, assignmentId: string) {
  const a = await asUser(userId, async (db) => (await db.query<{ id: string; title: string; batch_id: string; opens_at: string; closes_at: string }>(
    `select id, title, batch_id, opens_at, closes_at from campus.assignments where id = $1 and org_id = $2`, [assignmentId, orgId])).rows[0]);
  if (!a) throw notFound('Assignment not found in this college.');
  return a;
}

/** Prove the caller may see this attempt of this assignment (RLS). */
async function visibleAttempt(userId: string, orgId: string, assignmentId: string, attemptId: string) {
  const row = await asUser(userId, async (db) => (await db.query<{ id: string; org_id: string; user_id: string }>(
    `select id, org_id, user_id from public.test_attempts where id = $1 and assignment_id = $2 and org_id = $3`,
    [attemptId, assignmentId, orgId])).rows[0]);
  if (!row) throw notFound('That attempt is not part of this assignment.');
  return row;
}

/** Everyone in the batch with their attempt's live state. Poll every few seconds. */
assignmentsRouter.get('/:assignmentId/live', requireOrgModule('proctoring'), async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const assignmentId = uuid.parse(req.params.assignmentId);
  await requireAnyPermission(userId, orgId, [...WATCHERS]);
  const assignment = await visibleToStaff(userId, orgId, assignmentId);

  // Access is proven above; the rest is read by explicit ids.
  const data = await asSystem(async (db) => {
    const batch = (await db.query<{ name: string }>(`select name from campus.batches where id = $1`, [assignment.batch_id])).rows[0];
    const members = (await db.query<{ user_id: string; roll_number: string | null; full_name: string | null; email: string }>(
      `select s.user_id, s.roll_number, u.full_name, u.email
         from campus.assignment_students($1) s join public.users u on u.id = s.user_id`, [assignmentId])).rows;
    const attempts = (await db.query<AttemptRow>(
      `select * from public.test_attempts where assignment_id = $1 order by attempt_number desc`, [assignmentId])).rows;
    const ids = attempts.map((a) => a.id);
    const events = new Map((ids.length === 0 ? [] : (await db.query<{ attempt_id: string; violations: number; last_type: string; last_severity: string; last_at: string }>(
      `select attempt_id,
              count(*) filter (where severity = 'violation')::int as violations,
              (array_agg(event_type order by occurred_at desc))[1] as last_type,
              (array_agg(severity order by occurred_at desc))[1] as last_severity,
              max(occurred_at) as last_at
         from campus.proctoring_events where attempt_id = any($1::uuid[]) group by attempt_id`, [ids])).rows).map((e) => [e.attempt_id, e]));
    const reviews = new Map((ids.length === 0 ? [] : (await db.query<{ attempt_id: string; outcome: string; created_at: string }>(
      `select distinct on (attempt_id) attempt_id, outcome, created_at from campus.incident_reviews
        where attempt_id = any($1::uuid[]) order by attempt_id, created_at desc`, [ids])).rows).map((r) => [r.attempt_id, r]));
    const extra = new Map((ids.length === 0 ? [] : (await db.query<{ attempt_id: string; minutes: number }>(
      `select attempt_id, sum(minutes)::int as minutes from campus.attempt_adjustments
        where attempt_id = any($1::uuid[]) and kind = 'extend' group by attempt_id`, [ids])).rows).map((r) => [r.attempt_id, r.minutes]));
    return { batch, members, attempts, events, reviews, extra };
  });

  const now = Date.now();
  const rows = data.members.map((m) => {
    const mine = data.attempts.filter((a) => a.user_id === m.user_id);
    const a = mine.find((x) => x.status === 'in_progress') ?? mine[0];
    const ev = a ? data.events.get(a.id) : undefined;
    const review = a ? data.reviews.get(a.id) : undefined;
    const lastSeen = a?.last_seen_at ?? a?.started_at ?? null;
    const status = !a ? 'not_started' : a.status === 'completed' ? 'submitted'
      : lastSeen && now - new Date(lastSeen).getTime() > OFFLINE_AFTER_MS ? 'offline' : 'active';
    return {
      userId: m.user_id,
      name: m.full_name,
      email: m.email,
      rollNumber: m.roll_number,
      status,
      attemptId: a?.id ?? null,
      startedAt: a?.started_at ?? null,
      expiresAt: a?.expires_at ?? null,
      submittedAt: a?.submitted_at ?? null,
      submitReason: a?.submit_reason ?? null,
      lastSeenAt: lastSeen,
      ...(a ? attemptProgress(a) : { answered: 0, total: 0, section: null }),
      violations: ev?.violations ?? 0,
      lastEvent: ev ? { type: ev.last_type, severity: ev.last_severity, at: ev.last_at } : null,
      review: review ? { outcome: review.outcome, at: review.created_at } : null,
      extraMinutes: a ? data.extra.get(a.id) ?? 0 : 0,
    };
  }).sort((x, y) => (x.rollNumber ?? '').localeCompare(y.rollNumber ?? '', undefined, { numeric: true }));

  res.json({
    assignment: { id: assignment.id, title: assignment.title, batch: data.batch?.name ?? '', opensAt: assignment.opens_at, closesAt: assignment.closes_at },
    serverNow: new Date(now).toISOString(),
    summary: {
      assigned: rows.length,
      notStarted: rows.filter((r) => r.status === 'not_started').length,
      active: rows.filter((r) => r.status === 'active').length,
      offline: rows.filter((r) => r.status === 'offline').length,
      submitted: rows.filter((r) => r.status === 'submitted').length,
      // Flagged and nobody has looked yet.
      needsReview: rows.filter((r) => r.violations > 0 && !r.review).length,
    },
    rows,
  });
});

/**
 * Exam integrity for one assignment: each student's device (OS, browser, screen),
 * IP, device changes and flagged events; and devices or networks shared between
 * students (one device used by two students is the strongest sign of
 * impersonation; a shared IP is often just the college lab, so it is shown
 * apart).
 */
assignmentsRouter.get('/:assignmentId/integrity', requireOrgModule('proctoring'), async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const assignmentId = uuid.parse(req.params.assignmentId);
  await requireAnyPermission(userId, orgId, [...WATCHERS]);
  await visibleToStaff(userId, orgId, assignmentId);

  const rows = await asSystem(async (db) => (await db.query<{
    attempt_id: string; user_id: string; full_name: string | null; email: string; roll_number: string | null; status: string;
    device_id: string | null; start_ip: string | null; device_info: Record<string, unknown> | null; violation_count: number;
    started_at: string; events: Record<string, number> | null; ips: string[] | null; devices: string[] | null;
    submitted_at: string | null; score: number | null; total_marks: number | null;
    answers: Array<{ question_id: string; code?: string | null; text_value?: string | null }> | null;
    snapshots: number;
  }>(
    `select a.id as attempt_id, a.user_id, u.full_name, u.email, m.roll_number, a.status, a.device_id, regexp_replace(host(a.start_ip), '^::ffff:', '') as start_ip,
            a.device_info, a.violation_count, a.started_at, a.submitted_at, a.score, a.total_marks, a.answers,
            (select count(*)::int from campus.proctoring_snapshots s where s.attempt_id = a.id) as snapshots,
            (select jsonb_object_agg(event_type, n) from (select event_type, count(*)::int n from campus.proctoring_events e
               where e.attempt_id = a.id group by event_type) x) as events,
            (select array_agg(distinct regexp_replace(d.ip, '^::ffff:', '')) from (select e.details->>'ip' as ip from campus.proctoring_events e where e.attempt_id = a.id
               union select host(a.start_ip)) d where d.ip is not null) as ips,
            (select array_agg(distinct e.details->>'device_id') from campus.proctoring_events e
               where e.attempt_id = a.id and e.event_type = 'device_change') as devices
       from public.test_attempts a
       join public.users u on u.id = a.user_id
       left join campus.org_memberships m on m.org_id = a.org_id and m.user_id = a.user_id
      where a.assignment_id = $1
      order by m.roll_number nulls last, u.full_name`, [assignmentId])).rows);

  const label = (r: (typeof rows)[number]) => ({ userId: r.user_id, name: r.full_name ?? r.email, rollNumber: r.roll_number });
  const group = (key: (r: (typeof rows)[number]) => string[]) => {
    const by = new Map<string, Map<string, ReturnType<typeof label>>>();
    for (const r of rows) for (const k of key(r)) {
      if (!by.has(k)) by.set(k, new Map());
      by.get(k)!.set(r.user_id, label(r));
    }
    return [...by.entries()].filter(([, users]) => users.size > 1).map(([k, users]) => ({ key: k, students: [...users.values()] }));
  };

  // Similar answers: per coding / written question, every pair of students compared
  // (starter code removed first). Only the latest attempt of each student counts.
  const latest = new Map<string, (typeof rows)[number]>();
  for (const r of rows) if (!latest.has(r.user_id) || new Date(r.started_at) > new Date(latest.get(r.user_id)!.started_at)) latest.set(r.user_id, r);
  const latestAttempts = [...latest.values()];
  const latestAttemptIds = latestAttempts.map((r) => r.attempt_id);
  const questionIds = [...new Set(latestAttempts.flatMap((r) => (r.answers ?? []).filter((x) => x.code || x.text_value).map((x) => x.question_id)))];
  type IntegrityQuestion = { id: string; body: string; question_type: string; starter_code: Record<string, string> | null };
  const { questions, snapByAttemptQ } = questionIds.length === 0
    ? { questions: [] as IntegrityQuestion[], snapByAttemptQ: new Map<string, IntegrityQuestion>() }
    : await asSystem(async (db) => {
        const snapRows = (await db.query<IntegrityQuestion & { attempt_id: string }>(
          `select attempt_id, question_id as id, body, question_type, starter_code
             from public.test_attempt_questions
            where attempt_id = any($1::uuid[]) and question_id = any($2::uuid[])
            order by created_at desc, sort_order asc, attempt_id asc, question_id asc`,
          [latestAttemptIds, questionIds]
        )).rows;
        const attemptsWithAnySnap = new Set((await db.query<{ attempt_id: string }>(
          `select distinct attempt_id from public.test_attempt_questions where attempt_id = any($1::uuid[])`,
          [latestAttemptIds]
        )).rows.map((r) => r.attempt_id));
        const perAttempt = new Map<string, IntegrityQuestion>();
        const byId = new Map<string, IntegrityQuestion>();
        for (const r of snapRows) {
          perAttempt.set(`${r.attempt_id}:${r.id}`, r);
          if (!byId.has(r.id)) byId.set(r.id, r);
        }
        // Fall back to live testseries_questions ONLY for legacy pre-S1 attempts with zero snapshot rows.
        const legacyQuestionIds = [...new Set(
          latestAttempts
            .filter((r) => !attemptsWithAnySnap.has(r.attempt_id))
            .flatMap((r) => (r.answers ?? []).filter((x) => x.code || x.text_value).map((x) => x.question_id))
        )].filter((id) => !byId.has(id));
        if (legacyQuestionIds.length > 0) {
          const liveRows = (await db.query<IntegrityQuestion>(
            `select id, body, question_type, starter_code from public.testseries_questions where id = any($1::uuid[])`,
            [legacyQuestionIds]
          )).rows;
          for (const q of liveRows) byId.set(q.id, q);
        }
        return { questions: [...byId.values()], snapByAttemptQ: perAttempt };
      });
  const similarAnswers: Array<{ question: string; kind: 'code' | 'text'; score: number; students: ReturnType<typeof label>[] }> = [];
  const similarCount = new Map<string, number>();
  for (const q of questions) {
    const kind = q.question_type === 'coding' ? 'code' : q.question_type === 'descriptive' ? 'text' : null;
    if (!kind) continue;
    const items = latestAttempts.flatMap((r) => {
      const ans = (r.answers ?? []).find((x) => x.question_id === q.id);
      const qSnap = snapByAttemptQ.get(`${r.attempt_id}:${q.id}`) ?? q;
      if (kind === 'code' && ans?.code) return [{ id: r.user_id, fingerprint: codeFingerprint(ans.code, Object.values(qSnap.starter_code ?? {}).join('\n')) }];
      if (kind === 'text' && ans?.text_value) return [{ id: r.user_id, fingerprint: textFingerprint(ans.text_value) }];
      return [];
    });
    for (const pair of similarPairs(items, 0.8, kind === 'code' ? 40 : 25, kind === 'code' ? 8 : 10)) {
      similarAnswers.push({ question: q.body.replace(/\s+/g, ' ').slice(0, 90), kind, score: pair.score,
        students: [label(latest.get(pair.a)!), label(latest.get(pair.b)!)] });
      for (const id of [pair.a, pair.b]) similarCount.set(id, (similarCount.get(id) ?? 0) + 1);
    }
  }
  similarAnswers.sort((x, y) => y.score - x.score);

  // Finished far faster than the class with a top score.
  const fast = new Set(fastAndHighScoring([...latest.values()]
    .filter((r) => r.status === 'completed' && r.submitted_at && r.total_marks)
    .map((r) => ({ id: r.user_id, durationSeconds: (new Date(r.submitted_at!).getTime() - new Date(r.started_at).getTime()) / 1000,
      scorePercent: (Number(r.score ?? 0) / Number(r.total_marks)) * 100 }))));

  res.json({
    similarAnswers: similarAnswers.slice(0, 100),
    fastFinishers: [...fast].map((id) => {
      const r = latest.get(id)!;
      return { ...label(r), minutes: Math.round((new Date(r.submitted_at!).getTime() - new Date(r.started_at).getTime()) / 60000),
        scorePercent: Math.round((Number(r.score ?? 0) / Number(r.total_marks)) * 100) };
    }),
    attempts: rows.map((r) => ({
      similarAnswers: similarCount.get(r.user_id) ?? 0,
      fastFinisher: fast.has(r.user_id),
      attemptId: r.attempt_id, ...label(r), status: r.status, startedAt: r.started_at,
      device: r.device_info ? { ...r.device_info, id: r.device_id ? r.device_id.slice(0, 12) : null } : null,
      ip: r.start_ip, ips: r.ips ?? [], otherDevices: (r.devices ?? []).filter(Boolean).length,
      violations: r.violation_count, events: r.events ?? {}, snapshots: r.snapshots,
    })),
    sharedDevices: group((r) => [r.device_id, ...(r.devices ?? [])].filter((x): x is string => Boolean(x)))
      .map((g) => ({ device: g.key.slice(0, 12), students: g.students })),
    sharedIps: group((r) => r.ips ?? []).map((g) => ({ ip: g.key, students: g.students })),
  });
});

/** Webcam photos of one attempt, oldest first, as data URLs (RLS: invigilators and report viewers). */
assignmentsRouter.get('/:assignmentId/attempts/:attemptId/snapshots', requireOrgModule('proctoring'), async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, [...WATCHERS]);
  const attempt = await visibleAttempt(userId, orgId, uuid.parse(req.params.assignmentId), uuid.parse(req.params.attemptId));
  const rows = await asUser(userId, async (db) => (await db.query<{ id: string; taken_at: string; ip: string | null; image: Buffer }>(
    `select id, taken_at, regexp_replace(host(ip), '^::ffff:', '') as ip, image from campus.proctoring_snapshots
      where attempt_id = $1 and org_id = $2 order by taken_at`, [attempt.id, orgId])).rows);
  res.set('Cache-Control', 'private, no-store');
  res.json(rows.map((r) => ({ id: r.id, takenAt: r.taken_at, ip: r.ip, image: `data:image/jpeg;base64,${r.image.toString('base64')}` })));
});

const adjustBody = z.object({ minutes: z.number().int().min(1).max(240), reason: z.string().trim().min(3).max(500) });

assignmentsRouter.post('/:assignmentId/attempts/:attemptId/extend', requireOrgModule('exam-ops'), async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const body = adjustBody.parse(req.body);
  await requirePermission(userId, orgId, 'assessments.invigilate');
  const attempt = await visibleAttempt(userId, orgId, uuid.parse(req.params.assignmentId), uuid.parse(req.params.attemptId));
  const updated = await extendAttempt(attempt.id, body.minutes, { orgId, actorId: userId, reason: body.reason });
  res.json({ expiresAt: updated.expires_at });
});

assignmentsRouter.post('/:assignmentId/attempts/:attemptId/force-submit', requireOrgModule('proctoring'), async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const { reason } = adjustBody.pick({ reason: true }).parse(req.body);
  await requirePermission(userId, orgId, 'assessments.invigilate');
  const attempt = await visibleAttempt(userId, orgId, uuid.parse(req.params.assignmentId), uuid.parse(req.params.attemptId));
  await forceSubmitAttempt(attempt.id, { orgId, actorId: userId, reason });
  res.json({ ok: true });
});

const reviewBody = z.object({
  outcome: z.enum(['no_issue', 'warning', 'malpractice']),
  note: z.string().trim().max(2000).nullable().optional(),
});

assignmentsRouter.post('/:assignmentId/attempts/:attemptId/reviews', requireOrgModule('proctoring'), async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const body = reviewBody.parse(req.body);
  await requirePermission(userId, orgId, 'assessments.invigilate');
  const attempt = await visibleAttempt(userId, orgId, uuid.parse(req.params.assignmentId), uuid.parse(req.params.attemptId));
  // RLS checks the reviewer signs as themselves, for an attempt of their college.
  const created = await asUser(userId, async (db) => (await db.query(
    `insert into campus.incident_reviews (org_id, attempt_id, reviewer_id, outcome, note) values ($1, $2, $3, $4, $5)
     returning id, outcome, note, created_at as "createdAt"`,
    [attempt.org_id, attempt.id, userId, body.outcome, body.note || null])).rows[0]);
  res.status(201).json(created);
});

/** Everything that happened in one attempt, in order: start, proctoring events, staff actions, submit. */
assignmentsRouter.get('/:assignmentId/attempts/:attemptId/timeline', requireOrgModule('proctoring'), async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, [...WATCHERS]);
  const attempt = await visibleAttempt(userId, orgId, uuid.parse(req.params.assignmentId), uuid.parse(req.params.attemptId));
  const data = await asUser(userId, async (db) => ({
    attempt: (await db.query<{ started_at: string; submitted_at: string | null; submit_reason: string | null }>(
      `select started_at, submitted_at, submit_reason from public.test_attempts where id = $1`, [attempt.id])).rows[0],
    events: (await db.query<{ type: string; severity: string; at: string }>(
      `select event_type as type, severity, occurred_at as at from campus.proctoring_events where attempt_id = $1`, [attempt.id])).rows,
    adjustments: (await db.query<{ kind: string; minutes: number | null; reason: string; actor_id: string | null; at: string }>(
      `select kind, minutes, reason, actor_id, created_at as at from campus.attempt_adjustments where attempt_id = $1`, [attempt.id])).rows,
    reviews: (await db.query<{ outcome: string; note: string | null; reviewer_id: string | null; at: string }>(
      `select outcome, note, reviewer_id, created_at as at from campus.incident_reviews where attempt_id = $1`, [attempt.id])).rows,
  }));
  const staffIds = [...new Set([...data.adjustments.map((x) => x.actor_id), ...data.reviews.map((x) => x.reviewer_id)].filter(Boolean))] as string[];
  const names = new Map(staffIds.length === 0 ? [] : await asSystem(async (db) => (await db.query<{ id: string; name: string }>(
    `select id, coalesce(full_name, email) as name from public.users where id = any($1::uuid[])`, [staffIds])).rows.map((r) => [r.id, r.name] as [string, string])));
  const items = [
    { at: data.attempt.started_at, kind: 'started' as const },
    ...data.events.map((e) => ({ at: e.at, kind: 'event' as const, type: e.type, severity: e.severity })),
    ...data.adjustments.map((x) => ({ at: x.at, kind: x.kind as 'extend' | 'force_submit', minutes: x.minutes, reason: x.reason, by: x.actor_id ? names.get(x.actor_id) ?? null : null })),
    ...data.reviews.map((r) => ({ at: r.at, kind: 'review' as const, outcome: r.outcome, note: r.note, by: r.reviewer_id ? names.get(r.reviewer_id) ?? null : null })),
    ...(data.attempt.submitted_at ? [{ at: data.attempt.submitted_at, kind: 'submitted' as const, reason: data.attempt.submit_reason }] : []),
  ].sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());
  res.json({ items });
});

// ── Accommodations (extra time for named students) ─────────────────────────
assignmentsRouter.get('/:assignmentId/accommodations', requireOrgModule('exam-ops'), async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const assignmentId = uuid.parse(req.params.assignmentId);
  await requireAnyPermission(userId, orgId, ['assessments.create', 'reports.view', 'assessments.invigilate']);
  await visibleToStaff(userId, orgId, assignmentId);
  const rows = await asUser(userId, async (db) => (await db.query<{ user_id: string; extra_percent: number; note: string | null }>(
    `select user_id, extra_percent, note from campus.assignment_accommodations where assignment_id = $1 and org_id = $2`,
    [assignmentId, orgId])).rows);
  const people = new Map(rows.length === 0 ? [] : await asSystem(async (db) => (await db.query<{ id: string; name: string; roll_number: string | null }>(
    `select u.id, coalesce(u.full_name, u.email) as name, m.roll_number
       from public.users u left join campus.org_memberships m on m.user_id = u.id and m.org_id = $2
      where u.id = any($1::uuid[])`, [rows.map((r) => r.user_id), orgId])).rows.map((p) => [p.id, p] as const)));
  res.json(rows.map((r) => ({
    userId: r.user_id, name: people.get(r.user_id)?.name ?? null, rollNumber: people.get(r.user_id)?.roll_number ?? null,
    extraPercent: r.extra_percent, note: r.note,
  })));
});

const accommodationBody = z.object({ extraPercent: z.number().int().min(1).max(100), note: z.string().trim().max(500).nullable().optional() });

/** Set a student's extra time. Applies to attempts started after this. */
assignmentsRouter.put('/:assignmentId/accommodations/:studentId', requireOrgModule('exam-ops'), async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const assignmentId = uuid.parse(req.params.assignmentId);
  const studentId = uuid.parse(req.params.studentId);
  const body = accommodationBody.parse(req.body);
  await requirePermission(userId, orgId, 'assessments.create');
  const assignment = await visibleToStaff(userId, orgId, assignmentId);
  const inBatch = await asSystem(async (db) => (await db.query(
    `select 1 from campus.assignment_students($1) where user_id = $2`, [assignmentId, studentId])).rowCount);
  if (!inBatch) throw badRequest('That student is not taking this assignment.');
  await asUser(userId, (db) => db.query(
    `insert into campus.assignment_accommodations (org_id, assignment_id, user_id, extra_percent, note, created_by)
     values ($1, $2, $3, $4, $5, $6)
     on conflict (assignment_id, user_id) do update set extra_percent = excluded.extra_percent, note = excluded.note`,
    [orgId, assignmentId, studentId, body.extraPercent, body.note ?? null, userId]));
  res.json({ ok: true });
});

assignmentsRouter.delete('/:assignmentId/accommodations/:studentId', requireOrgModule('exam-ops'), async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requirePermission(userId, orgId, 'assessments.create');
  await asUser(userId, (db) => db.query(
    `delete from campus.assignment_accommodations where assignment_id = $1 and user_id = $2 and org_id = $3`,
    [uuid.parse(req.params.assignmentId), uuid.parse(req.params.studentId), orgId]));
  res.status(204).end();
});

/** Resolve either a real attempt UUID or an opaque blind token (blind_<24hex>) for marking writes. */
async function resolveMarkingAttempt(userId: string, orgId: string, assignmentId: string, rawAttemptId: string) {
  if (BLIND_TOKEN_RE.test(rawAttemptId)) {
    await visibleToStaff(userId, orgId, assignmentId);
    const candidates = await asUser(userId, async (db) => (await db.query<{ id: string; org_id: string; user_id: string }>(
      `select id, org_id, user_id from public.test_attempts where assignment_id = $1 and org_id = $2 and status = 'completed'`,
      [assignmentId, orgId]
    )).rows);
    const wanted = Buffer.from(rawAttemptId, 'utf8');
    const match = candidates.find((c) => {
      const candidateToken = Buffer.from(blindTokenOf(assignmentId, c.id), 'utf8');
      return candidateToken.length === wanted.length && timingSafeEqual(candidateToken, wanted);
    });
    if (!match) throw notFound('That attempt is not part of this assignment.');
    return match;
  }
  return visibleAttempt(userId, orgId, assignmentId, uuid.parse(rawAttemptId));
}

// ── Marking written answers (evaluators) ────────────────────────────────────
/**
 * Every typed answer (written and fill-in-the-blank) of submitted attempts,
 * grouped by question. With ?blind=1 real attempt UUIDs, identities, and
 * chronological submission order are withheld behind opaque HMAC blind tokens.
 */
assignmentsRouter.get('/:assignmentId/marking', requireOrgModule('evaluation'), async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const assignmentId = uuid.parse(req.params.assignmentId);
  await requirePermission(userId, orgId, 'assessments.grade');
  const policyEnforceBlind = await asSystem(async (db) => (
    await db.query<{ enforce_blind: boolean }>(
      `select enforce_blind from campus.assignment_eval_policies where org_id = $1 and assignment_id = $2`,
      [orgId, assignmentId]
    )
  ).rows[0]?.enforce_blind === true);
  const blind = policyEnforceBlind || req.query.blind === '1';
  const data = await asUser(userId, async (db) => {
    const a = (await db.query<{ id: string; title: string; test_id: string }>(
      `select id, title, test_id from campus.assignments where id = $1 and org_id = $2`, [assignmentId, orgId])).rows[0];
    if (!a) return null;
    const attempts = (await db.query<AttemptRow>(
      `select * from public.test_attempts where assignment_id = $1 and status = 'completed' order by submitted_at`, [assignmentId])).rows;
    return { a, attempts };
  });
  if (!data) throw notFound('Assignment not found in this college.');

  const decorated = data.attempts.map((t) => ({ attempt: t, token: blindTokenOf(assignmentId, t.id) }));
  const ordered = blind
    ? [...decorated].sort((x, y) => x.token.localeCompare(y.token))
    : decorated;

  const { questions, perAttempt } = await markingQuestionsForAttempts(data.a.test_id, ordered.map((d) => d.attempt.id));
  const people = blind ? new Map() : await asSystem(async (db) => new Map((await db.query<{ user_id: string; full_name: string | null; roll_number: string | null }>(
    `select u.id as user_id, u.full_name, m.roll_number from public.users u
       left join campus.org_memberships m on m.user_id = u.id and m.org_id = $2
      where u.id = any($1::uuid[])`, [ordered.map((d) => d.attempt.user_id), orgId])).rows.map((r) => [r.user_id, r])));
  const label = (t: AttemptRow, i: number) => (blind ? `Script ${i + 1}` : (people.get(t.user_id)?.full_name ?? 'Student'));
  res.json({
    assignment: { id: data.a.id, title: data.a.title },
    blind,
    scripts: ordered.map(({ attempt: t, token }, i) => ({
      attemptId: blind ? token : t.id,
      ...(blind ? { blindToken: token } : {}),
      student: label(t, i),
      rollNumber: blind ? null : people.get(t.user_id)?.roll_number ?? null,
      score: Number(t.score),
      totalMarks: Number(t.total_marks),
      feedback: t.feedback,
    })),
    questions: questions.map((q) => {
      const answers = ordered.flatMap(({ attempt: t, token }, ti) => {
        const ans = (t.answers ?? []).find((x) => x.question_id === q.id);
        if (!ans || !ans.text_value?.trim()) return [];
        const qSnap = perAttempt.get(`${t.id}:${q.id}`) ?? q;
        const who = people.get(t.user_id);
        return [{
          attemptId: blind ? token : t.id,
          ...(blind ? { blindToken: token } : {}),
          student: label(t, ti),
          rollNumber: blind ? null : who?.roll_number ?? null,
          text: ans.text_value,
          marks: ans.manual_marks ?? null,
          feedback: ans.feedback ?? null,
          // Fill-in-the-blank: what automatic checking decided (an evaluator may override it).
          ...(q.type === 'fib' ? { autoCorrect: textAnswerMatches(ans.text_value, qSnap.text_answers ?? [], qSnap.judge_config?.caseSensitive === true) } : {}),
        }];
      });
      return {
        // Position in the test as authored (students may have seen a shuffled order).
        id: q.id, number: q.number, type: q.type, body: q.body, marks: Number(q.marks), rubric: q.rubric,
        acceptedAnswers: q.text_answers, maxWords: q.max_words,
        answers, pending: q.type === 'descriptive' ? answers.filter((x) => x.marks === null).length : 0,
      };
    }),
  });
});

const markBody = z.object({
  questionId: uuid,
  marks: z.number().min(0).max(1000).nullable().optional(),
  feedback: z.string().max(2000).nullable().optional(),
}).refine((b) => b.marks !== undefined || b.feedback !== undefined, { message: 'Send marks or feedback.' });

assignmentsRouter.put('/:assignmentId/attempts/:attemptId/marks', requireOrgModule('evaluation'), async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const assignmentId = uuid.parse(req.params.assignmentId);
  const body = markBody.parse(req.body);
  await requirePermission(userId, orgId, 'assessments.grade');
  const attempt = await resolveMarkingAttempt(userId, orgId, assignmentId, String(req.params.attemptId));
  await assertGradesNotLocked(orgId, assignmentId);
  const { attempt: updated } = await markAnswer(attempt.id, body.questionId, { marks: body.marks, feedback: body.feedback }, { orgId, actorId: userId });
  await notifyFeedback(attempt.id, `${body.questionId}:${updated.score ?? ''}`);
  res.json({ score: Number(updated.score), totalMarks: Number(updated.total_marks) });
});

const feedbackBody = z.object({ feedback: z.string().max(5000).nullable() });

assignmentsRouter.put('/:assignmentId/attempts/:attemptId/feedback', requireOrgModule('evaluation'), async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const assignmentId = uuid.parse(req.params.assignmentId);
  const { feedback } = feedbackBody.parse(req.body);
  await requirePermission(userId, orgId, 'assessments.grade');
  const attempt = await resolveMarkingAttempt(userId, orgId, assignmentId, String(req.params.attemptId));
  await assertGradesNotLocked(orgId, assignmentId);
  await setAttemptFeedback(attempt.id, feedback, { orgId, actorId: userId });
  if (feedback?.trim()) await notifyFeedback(attempt.id, `overall:${feedback.trim().slice(0, 32)}`);
  res.json({ ok: true });
});
