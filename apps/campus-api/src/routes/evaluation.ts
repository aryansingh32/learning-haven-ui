import { createHash, createHmac, randomBytes } from 'crypto';
import { Request, Router } from 'express';
import { z } from 'zod';
import { AnswerState, scoreAttempt, ScoringQuestion } from '@repo/assessment-core';
import {
  buildDeterministicRubricTemplate,
  calculateRubricTotal,
  estimateCodeComplexity,
  parseBulkGradesCsv,
  RubricCriterion,
  validateFileMetadata,
  validateSqlMetadata,
} from '@repo/assessment-core/dist/evaluationV2';
import { userOf } from '../auth';
import { asSystem, asUser, Db } from '../db';
import { env } from '../env';
import { badRequest, conflict, forbidden, HttpError, notFound } from '../errors';
import { hasPermission, requireAnyPermission, requirePermission } from '../permissions';

export const evaluationRouter = Router({ mergeParams: true });

const uuid = z.string().uuid();
const orgIdOf = (req: Request) => uuid.parse(req.params.orgId);

const STAFF_READ_PERMS = ['assessments.grade', 'assessments.create', 'reports.view', 'audit.view'] as const;
const POLICY_WRITE_PERMS = ['assessments.create', 'org.manage'] as const;
const SCORE_WRITE_PERMS = ['assessments.grade', 'assessments.create', 'org.manage'] as const;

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

function blindTokenOf(assignmentId: string, attemptId: string): string {
  return `blind_${createHmac('sha256', BLIND_SECRET).update(`eval-blind:${assignmentId}:${attemptId}`).digest('hex').slice(0, 24)}`;
}

const rubricLevelSchema = z.object({
  label: z.string().trim().min(1).max(80),
  score: z.number().finite().min(0).max(10000),
  descriptor: z.string().trim().max(1000).default(''),
});

const rubricCriterionSchema = z.object({
  id: z.string().trim().min(1).max(60),
  title: z.string().trim().min(1).max(160),
  description: z.string().trim().max(1000).optional(),
  maxMarks: z.number().finite().min(0).max(10000),
  levels: z.array(rubricLevelSchema).max(10).default([]),
}).refine(
  (c) => c.levels.every((l) => l.score <= c.maxMarks),
  { message: 'Rubric level score cannot exceed criterion maxMarks.' }
);

const rubricBreakdownItemSchema = z.object({
  criterionId: z.string().trim().min(1).max(60),
  score: z.number().finite().min(0).max(10000),
  comment: z.string().trim().max(1000).optional(),
});

const rubricKindSchema = z.enum(['descriptive', 'project', 'practical', 'viva', 'peer']);

const round2 = (n: number): number => {
  const r = Math.round(n * 100) / 100;
  return r === 0 ? 0 : r;
};

// ── Shared helpers ──────────────────────────────────────────────────────────

async function ensureAssignmentInOrg(orgId: string, assignmentId: string) {
  return asSystem(async (db) => {
    const { rows } = await db.query<{
      id: string;
      org_id: string;
      test_id: string;
      title: string;
      status: string;
    }>(
      `select id, org_id, test_id, title, status
         from campus.assignments
        where id = $1 and org_id = $2`,
      [assignmentId, orgId]
    );
    if (!rows[0]) throw notFound('Assignment not found.');
    return rows[0];
  });
}

async function loadPolicy(db: Db, orgId: string, assignmentId: string) {
  const { rows } = await db.query<{
    assignment_id: string;
    enforce_blind: boolean;
    evaluators_required: number;
    variance_threshold: string;
    moderation_required: boolean;
    grade_locked: boolean;
    locked_by: string | null;
    locked_at: string | null;
    lock_reason: string | null;
    unlocked_by: string | null;
    unlocked_at: string | null;
    unlock_reason: string | null;
    rubric_id: string | null;
    sla_hours: number;
    scoring_rules: Record<string, unknown>;
    peer_review_enabled: boolean;
    peer_reviews_per_submission: number;
    updated_at: string | null;
  }>(
    `select assignment_id, enforce_blind, evaluators_required, variance_threshold,
            moderation_required, grade_locked, locked_by, locked_at, lock_reason,
            unlocked_by, unlocked_at, unlock_reason, rubric_id, sla_hours,
            scoring_rules, peer_review_enabled, peer_reviews_per_submission, updated_at
       from campus.assignment_eval_policies
      where assignment_id = $1 and org_id = $2`,
    [assignmentId, orgId]
  );
  if (!rows[0]) {
    return {
      assignmentId,
      enforceBlind: false,
      evaluatorsRequired: 1,
      varianceThreshold: 5,
      moderationRequired: false,
      gradeLocked: false,
      lockedBy: null,
      lockedAt: null,
      lockReason: null,
      unlockedBy: null,
      unlockedAt: null,
      unlockReason: null,
      rubricId: null,
      slaHours: 48,
      scoringRules: {} as Record<string, unknown>,
      peerReviewEnabled: false,
      peerReviewsPerSubmission: 2,
      updatedAt: null,
    };
  }
  const r = rows[0];
  return {
    assignmentId: r.assignment_id,
    enforceBlind: r.enforce_blind,
    evaluatorsRequired: r.evaluators_required,
    varianceThreshold: Number(r.variance_threshold),
    moderationRequired: r.moderation_required,
    gradeLocked: r.grade_locked,
    lockedBy: r.locked_by,
    lockedAt: r.locked_at,
    lockReason: r.lock_reason,
    unlockedBy: r.unlocked_by,
    unlockedAt: r.unlocked_at,
    unlockReason: r.unlock_reason,
    rubricId: r.rubric_id,
    slaHours: r.sla_hours,
    scoringRules: r.scoring_rules ?? {},
    peerReviewEnabled: r.peer_review_enabled,
    peerReviewsPerSubmission: r.peer_reviews_per_submission,
    updatedAt: r.updated_at,
  };
}

async function requireControllerOrOrgManage(userId: string, orgId: string): Promise<void> {
  const allowed = await asUser(userId, async (db) => {
    if (await hasPermission(db, orgId, 'org.manage')) return true;
    const { rows } = await db.query<{ role: string }>(
      `select role::text as role
         from campus.org_memberships
        where org_id = $1 and user_id = $2 and status = 'active'`,
      [orgId, userId]
    );
    const role = rows[0]?.role;
    return role === 'exam_controller' || role === 'owner' || role === 'admin';
  });
  if (!allowed) {
    throw forbidden('Only exam controllers or organization managers can lock or unlock grades.');
  }
}

async function isStaffInOrg(userId: string, orgId: string): Promise<boolean> {
  return asUser(userId, async (db) => {
    for (const p of STAFF_READ_PERMS) {
      if (await hasPermission(db, orgId, p)) return true;
    }
    return false;
  });
}

async function loadAttemptQuestionBounds(
  db: Db,
  orgId: string,
  assignmentId: string,
  testId: string
): Promise<Map<string, { maxMarks: number; body: string; questionType: string }>> {
  const map = new Map<string, { maxMarks: number; body: string; questionType: string }>();
  const { rows: liveRows } = await db.query<{
    question_id: string;
    marks: string;
    body: string;
    question_type: string;
  }>(
    `select q.id as question_id, coalesce(tq.marks_override, q.marks) as marks, q.body, q.question_type
       from public.test_questions tq
       join public.testseries_questions q on q.id = tq.question_id
      where tq.test_id = $1`,
    [testId]
  );
  for (const r of liveRows) {
    map.set(r.question_id, { maxMarks: Number(r.marks), body: r.body, questionType: r.question_type });
  }
  const { rows: snapRows } = await db.query<{
    question_id: string;
    marks: string;
    body: string;
    question_type: string;
  }>(
    `select distinct on (taq.question_id) taq.question_id, taq.marks, taq.body, taq.question_type
       from public.test_attempt_questions taq
       join public.test_attempts ta on ta.id = taq.attempt_id
      where ta.org_id = $1 and ta.assignment_id = $2
      order by taq.question_id, taq.created_at desc`,
    [orgId, assignmentId]
  );
  for (const r of snapRows) {
    map.set(r.question_id, { maxMarks: Number(r.marks), body: r.body, questionType: r.question_type });
  }
  return map;
}

async function loadRubricCriteria(db: Db, orgId: string, rubricId: string): Promise<RubricCriterion[]> {
  const { rows } = await db.query<{ criteria: RubricCriterion[] }>(
    `select criteria from campus.rubrics where id = $1 and org_id = $2`,
    [rubricId, orgId]
  );
  if (!rows[0]) throw notFound('Rubric not found in this organization.');
  return rows[0].criteria;
}

async function syncAttemptManualScore(
  db: Db,
  orgId: string,
  assignmentId: string,
  attemptId: string,
  questionId: string,
  marks: number,
  feedback: string | null | undefined
): Promise<{ oldMarks: number | null; newScore: number; gradingStatus: string }> {
  const { rows: attRows } = await db.query<{
    id: string;
    test_id: string;
    answers: AnswerState[] | null;
    score: string | null;
  }>(
    `select id, test_id, answers, score
       from public.test_attempts
      where id = $1 and org_id = $2 and assignment_id = $3
      for update`,
    [attemptId, orgId, assignmentId]
  );
  const att = attRows[0];
  if (!att) throw notFound('Attempt not found in this assignment.');

  const currentAnswers: AnswerState[] = Array.isArray(att.answers) ? [...att.answers] : [];
  const idx = currentAnswers.findIndex((a) => a.question_id === questionId);
  const oldManual = idx >= 0 && typeof currentAnswers[idx].manual_marks === 'number'
    ? currentAnswers[idx].manual_marks!
    : null;

  if (idx >= 0) {
    const prev = currentAnswers[idx];
    currentAnswers[idx] = {
      ...prev,
      status: prev.status === 'not_visited' || prev.status === 'visited' ? 'answered' : prev.status,
      manual_marks: marks,
      ...(feedback !== undefined ? { feedback } : {}),
    };
  } else {
    currentAnswers.push({
      question_id: questionId,
      status: 'answered',
      selected_options: null,
      nat_value: null,
      manual_marks: marks,
      ...(feedback !== undefined ? { feedback } : {}),
    });
  }

  // Load scoring questions (prefer immutable snapshot rows)
  const { rows: snapQs } = await db.query<{
    question_id: string;
    question_type: ScoringQuestion['question_type'];
    correct_options: string[] | null;
    nat_answer: string | null;
    nat_tolerance: string;
    marks: string;
    negative_marks: string;
    text_answers: string[] | null;
    judge_config: { caseSensitive?: boolean } | null;
  }>(
    `select question_id, question_type, correct_options, nat_answer, nat_tolerance,
            marks, negative_marks, text_answers, judge_config
       from public.test_attempt_questions
      where attempt_id = $1`,
    [attemptId]
  );

  const qRows = snapQs.length > 0
    ? snapQs
    : (await db.query<{
        question_id: string;
        question_type: ScoringQuestion['question_type'];
        correct_options: string[] | null;
        nat_answer: string | null;
        nat_tolerance: string;
        marks: string;
        negative_marks: string;
        text_answers: string[] | null;
        judge_config: { caseSensitive?: boolean } | null;
      }>(
        `select q.id as question_id, q.question_type, q.correct_options, q.nat_answer,
                q.nat_tolerance, coalesce(tq.marks_override, q.marks) as marks,
                q.negative_marks, q.text_answers, q.judge_config
           from public.test_questions tq
           join public.testseries_questions q on q.id = tq.question_id
          where tq.test_id = $1`,
        [att.test_id]
      )).rows;

  const scoringQuestions: ScoringQuestion[] = qRows.map((q) => ({
    id: q.question_id,
    question_type: q.question_type,
    correct_options: q.correct_options,
    nat_answer: q.nat_answer !== null ? Number(q.nat_answer) : null,
    nat_tolerance: Number(q.nat_tolerance ?? 0),
    marks: Number(q.marks),
    negative_marks: Number(q.negative_marks ?? 0),
    text_answers: q.text_answers,
    case_sensitive: q.judge_config?.caseSensitive === true,
  }));

  const result = scoringQuestions.length > 0
    ? scoreAttempt(scoringQuestions, currentAnswers)
    : { totalScore: marks, correctCount: 0, totalMarks: marks, perQuestion: [] };

  const hasPending = result.perQuestion.some((p) => p.pending === true);
  const gradingStatus = hasPending ? 'pending' : 'complete';

  await db.query(
    `update public.test_attempts
        set answers = $1::jsonb,
            score = $2,
            correct_count = $3,
            grading_status = $4
      where id = $5 and org_id = $6`,
    [JSON.stringify(currentAnswers), result.totalScore, result.correctCount, gradingStatus, attemptId, orgId]
  );

  return { oldMarks: oldManual, newScore: result.totalScore, gradingStatus };
}

function assertNotLocked(policy: { gradeLocked: boolean }) {
  if (policy.gradeLocked) {
    throw new HttpError(
      423,
      'Grades are locked for this assignment. Unlock with a reason before making changes.',
      undefined,
      'GRADES_LOCKED'
    );
  }
}

// ── 0. Dropdown Options ─────────────────────────────────────────────────────
evaluationRouter.get('/options', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, [...STAFF_READ_PERMS]);

  const data = await asSystem(async (db) => {
    const [assignments, rubrics, evaluators, students] = await Promise.all([
      db.query<{
        id: string;
        title: string;
        status: string;
        test_id: string;
        enforce_blind: boolean | null;
        grade_locked: boolean | null;
        evaluators_required: number | null;
      }>(
        `select a.id, a.title, a.status, a.test_id,
                p.enforce_blind, p.grade_locked, p.evaluators_required
           from campus.assignments a
           left join campus.assignment_eval_policies p on p.assignment_id = a.id
          where a.org_id = $1 and a.status <> 'archived'
          order by a.opens_at desc
          limit 200`,
        [orgId]
      ),
      db.query<{ id: string; name: string; kind: string; total_marks: string; is_template: boolean }>(
        `select id, name, kind, total_marks, is_template
           from campus.rubrics
          where org_id = $1
          order by updated_at desc
          limit 200`,
        [orgId]
      ),
      db.query<{ user_id: string; full_name: string | null; email: string; role: string }>(
        `select m.user_id, u.full_name, u.email, m.role::text as role
           from campus.org_memberships m
           join public.users u on u.id = m.user_id
          where m.org_id = $1 and m.status = 'active' and m.role <> 'student'
          order by u.full_name nulls last, u.email`,
        [orgId]
      ),
      db.query<{ user_id: string; full_name: string | null; email: string; roll_number: string | null }>(
        `select m.user_id, u.full_name, u.email, m.roll_number
           from campus.org_memberships m
           join public.users u on u.id = m.user_id
          where m.org_id = $1 and m.status = 'active' and m.role = 'student'
          order by m.roll_number nulls last, u.full_name nulls last
          limit 500`,
        [orgId]
      ),
    ]);

    return {
      assignments: assignments.rows.map((a) => ({
        id: a.id,
        title: a.title,
        status: a.status,
        testId: a.test_id,
        enforceBlind: Boolean(a.enforce_blind),
        gradeLocked: Boolean(a.grade_locked),
        evaluatorsRequired: a.evaluators_required ?? 1,
      })),
      rubrics: rubrics.rows.map((r) => ({
        id: r.id,
        name: r.name,
        kind: r.kind,
        totalMarks: Number(r.total_marks),
        isTemplate: r.is_template,
      })),
      evaluators: evaluators.rows.map((e) => ({
        userId: e.user_id,
        name: e.full_name ?? e.email,
        email: e.email,
        role: e.role,
      })),
      students: students.rows.map((s) => ({
        userId: s.user_id,
        name: s.full_name ?? s.email,
        email: s.email,
        rollNumber: s.roll_number,
      })),
    };
  });

  res.json(data);
});

// ── 1. Pending Evaluations SLA Queue (I6.03) ────────────────────────────────
evaluationRouter.get('/pending-queue', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, [...STAFF_READ_PERMS]);

  const assignmentFilter = typeof req.query.assignmentId === 'string' && z.string().uuid().safeParse(req.query.assignmentId).success
    ? req.query.assignmentId
    : null;

  const items = await asSystem(async (db) => {
    const evalRows = await db.query<{
      id: string;
      assignment_id: string;
      assignment_title: string;
      attempt_id: string;
      pass_number: number;
      status: string;
      evaluator_id: string;
      evaluator_name: string | null;
      evaluator_email: string;
      assigned_at: string;
      due_at: string | null;
      sla_hours: number | null;
      enforce_blind: boolean | null;
      student_name: string | null;
      student_email: string;
      roll_number: string | null;
    }>(
      `select ea.id, ea.assignment_id, a.title as assignment_title, ea.attempt_id,
              ea.pass_number, ea.status, ea.evaluator_id,
              ev.full_name as evaluator_name, ev.email as evaluator_email,
              ea.assigned_at, ea.due_at, p.sla_hours, p.enforce_blind,
              stu.full_name as student_name, stu.email as student_email, m.roll_number
         from campus.evaluator_assignments ea
         join campus.assignments a on a.id = ea.assignment_id and a.org_id = ea.org_id
         join public.test_attempts ta on ta.id = ea.attempt_id and ta.org_id = ea.org_id
         join public.users ev on ev.id = ea.evaluator_id
         join public.users stu on stu.id = ta.user_id
         left join campus.org_memberships m on m.org_id = ea.org_id and m.user_id = ta.user_id
         left join campus.assignment_eval_policies p on p.assignment_id = ea.assignment_id
        where ea.org_id = $1
          and ea.status in ('assigned', 'in_progress')
          and ($2::uuid is null or ea.assignment_id = $2::uuid)
        order by ea.assigned_at asc
        limit 200`,
      [orgId, assignmentFilter]
    );

    const pendingAttempts = await db.query<{
      attempt_id: string;
      assignment_id: string;
      assignment_title: string;
      submitted_at: string | null;
      created_at: string;
      grading_status: string;
      sla_hours: number | null;
      enforce_blind: boolean | null;
      student_name: string | null;
      student_email: string;
      roll_number: string | null;
    }>(
      `select ta.id as attempt_id, ta.assignment_id, a.title as assignment_title,
              ta.submitted_at, ta.created_at, ta.grading_status,
              p.sla_hours, p.enforce_blind,
              stu.full_name as student_name, stu.email as student_email, m.roll_number
         from public.test_attempts ta
         join campus.assignments a on a.id = ta.assignment_id and a.org_id = ta.org_id
         join public.users stu on stu.id = ta.user_id
         left join campus.org_memberships m on m.org_id = ta.org_id and m.user_id = ta.user_id
         left join campus.assignment_eval_policies p on p.assignment_id = ta.assignment_id
        where ta.org_id = $1
          and ta.status = 'completed'
          and ta.grading_status in ('pending', 'partial')
          and ($2::uuid is null or ta.assignment_id = $2::uuid)
        order by coalesce(ta.submitted_at, ta.created_at) asc
        limit 200`,
      [orgId, assignmentFilter]
    );

    const peerPending = await db.query<{
      id: string;
      assignment_id: string;
      assignment_title: string;
      submission_attempt_id: string;
      created_at: string;
      sla_hours: number | null;
      enforce_blind: boolean | null;
      reviewer_name: string | null;
      reviewer_email: string;
      is_anonymous: boolean;
    }>(
      `select pr.id, pr.assignment_id, a.title as assignment_title, pr.submission_attempt_id,
              pr.created_at, p.sla_hours, p.enforce_blind,
              rv.full_name as reviewer_name, rv.email as reviewer_email, pr.is_anonymous
         from campus.peer_review_assignments pr
         join campus.assignments a on a.id = pr.assignment_id and a.org_id = pr.org_id
         join public.users rv on rv.id = pr.reviewer_user_id
         left join campus.assignment_eval_policies p on p.assignment_id = pr.assignment_id
        where pr.org_id = $1
          and pr.status = 'assigned'
          and ($2::uuid is null or pr.assignment_id = $2::uuid)
        order by pr.created_at asc
        limit 100`,
      [orgId, assignmentFilter]
    );

    const now = Date.now();
    const toQueueItem = (
      id: string,
      source: 'evaluator_assignment' | 'pending_attempt' | 'peer_review',
      assignmentId: string,
      assignmentTitle: string,
      attemptId: string,
      startedIso: string,
      slaHoursRaw: number | null,
      blind: boolean,
      identity: { name: string | null; email?: string; rollNumber?: string | null },
      assignee: string | null,
      meta: Record<string, unknown>
    ) => {
      const slaHours = slaHoursRaw ?? 48;
      const ageHours = Math.max(0, round2((now - new Date(startedIso).getTime()) / 3_600_000));
      const overdue = ageHours > slaHours;
      const slaStatus: 'overdue' | 'at_risk' | 'on_track' = overdue
        ? 'overdue'
        : ageHours >= slaHours * 0.75
          ? 'at_risk'
          : 'on_track';
      return {
        id,
        source,
        assignmentId,
        assignmentTitle,
        attemptId: blind ? blindTokenOf(assignmentId, attemptId) : attemptId,
        ...(blind ? { blindToken: blindTokenOf(assignmentId, attemptId) } : {}),
        blinded: blind,
        studentLabel: blind ? blindTokenOf(assignmentId, attemptId) : (identity.name ?? identity.email ?? 'Student'),
        rollNumber: blind ? null : (identity.rollNumber ?? null),
        assignee,
        ageHours,
        slaHours,
        overdue,
        slaStatus,
        createdAt: startedIso,
        ...meta,
      };
    };

    const queue = [
      ...evalRows.rows.map((r) =>
        toQueueItem(
          r.id,
          'evaluator_assignment',
          r.assignment_id,
          r.assignment_title,
          r.attempt_id,
          r.assigned_at,
          r.sla_hours,
          Boolean(r.enforce_blind),
          { name: r.student_name, email: r.student_email, rollNumber: r.roll_number },
          r.evaluator_name ?? r.evaluator_email,
          { passNumber: r.pass_number, status: r.status, dueAt: r.due_at }
        )
      ),
      ...pendingAttempts.rows.map((r) =>
        toQueueItem(
          `att-${r.attempt_id}`,
          'pending_attempt',
          r.assignment_id,
          r.assignment_title,
          r.attempt_id,
          r.submitted_at ?? r.created_at,
          r.sla_hours,
          Boolean(r.enforce_blind),
          { name: r.student_name, email: r.student_email, rollNumber: r.roll_number },
          null,
          { status: r.grading_status }
        )
      ),
      ...peerPending.rows.map((r) =>
        toQueueItem(
          `peer-${r.id}`,
          'peer_review',
          r.assignment_id,
          r.assignment_title,
          r.submission_attempt_id,
          r.created_at,
          r.sla_hours,
          Boolean(r.enforce_blind) || r.is_anonymous,
          { name: null },
          r.is_anonymous ? 'Anonymous Peer' : (r.reviewer_name ?? r.reviewer_email),
          { status: 'assigned' }
        )
      ),
    ];

    queue.sort((a, b) => Number(b.overdue) - Number(a.overdue) || b.ageHours - a.ageHours);
    return queue;
  });

  const summary = {
    total: items.length,
    overdue: items.filter((i) => i.slaStatus === 'overdue').length,
    atRisk: items.filter((i) => i.slaStatus === 'at_risk').length,
    onTrack: items.filter((i) => i.slaStatus === 'on_track').length,
  };

  res.json({ summary, items });
});

// ── 2. Policy & Grade Lock ──────────────────────────────────────────────────
evaluationRouter.get('/assignments/:assignmentId/policy', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const assignmentId = uuid.parse(req.params.assignmentId);
  await requireAnyPermission(userId, orgId, [...STAFF_READ_PERMS]);
  await ensureAssignmentInOrg(orgId, assignmentId);

  const policy = await asSystem((db) => loadPolicy(db, orgId, assignmentId));
  res.json(policy);
});

const policyPutSchema = z.object({
  enforceBlind: z.boolean().optional(),
  evaluatorsRequired: z.number().int().min(1).max(3).optional(),
  varianceThreshold: z.number().finite().min(0).max(1000).optional(),
  moderationRequired: z.boolean().optional(),
  rubricId: uuid.nullable().optional(),
  slaHours: z.number().int().min(1).max(720).optional(),
  scoringRules: z.record(z.unknown()).optional(),
  peerReviewEnabled: z.boolean().optional(),
  peerReviewsPerSubmission: z.number().int().min(1).max(5).optional(),
});

evaluationRouter.put('/assignments/:assignmentId/policy', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const assignmentId = uuid.parse(req.params.assignmentId);
  await requireAnyPermission(userId, orgId, [...POLICY_WRITE_PERMS]);
  await ensureAssignmentInOrg(orgId, assignmentId);

  const body = policyPutSchema.parse(req.body);
  const updated = await asUser(userId, async (db) => {
    const existing = await loadPolicy(db, orgId, assignmentId);
    if (body.rubricId) {
      await loadRubricCriteria(db, orgId, body.rubricId);
    }
    const { rows } = await db.query(
      `insert into campus.assignment_eval_policies
         (assignment_id, org_id, enforce_blind, evaluators_required, variance_threshold,
          moderation_required, rubric_id, sla_hours, scoring_rules, peer_review_enabled, peer_reviews_per_submission)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10, $11)
       on conflict (assignment_id) do update set
         enforce_blind = excluded.enforce_blind,
         evaluators_required = excluded.evaluators_required,
         variance_threshold = excluded.variance_threshold,
         moderation_required = excluded.moderation_required,
         rubric_id = excluded.rubric_id,
         sla_hours = excluded.sla_hours,
         scoring_rules = excluded.scoring_rules,
         peer_review_enabled = excluded.peer_review_enabled,
         peer_reviews_per_submission = excluded.peer_reviews_per_submission
       returning assignment_id`,
      [
        assignmentId,
        orgId,
        body.enforceBlind ?? existing.enforceBlind,
        body.evaluatorsRequired ?? existing.evaluatorsRequired,
        body.varianceThreshold ?? existing.varianceThreshold,
        body.moderationRequired ?? existing.moderationRequired,
        body.rubricId !== undefined ? body.rubricId : existing.rubricId,
        body.slaHours ?? existing.slaHours,
        JSON.stringify(body.scoringRules ?? existing.scoringRules),
        body.peerReviewEnabled ?? existing.peerReviewEnabled,
        body.peerReviewsPerSubmission ?? existing.peerReviewsPerSubmission,
      ]
    );
    if (!rows[0]) throw conflict('Could not save evaluation policy.');
    return loadPolicy(db, orgId, assignmentId);
  });

  res.json(updated);
});

evaluationRouter.post('/assignments/:assignmentId/lock', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const assignmentId = uuid.parse(req.params.assignmentId);
  await requireControllerOrOrgManage(userId, orgId);
  await ensureAssignmentInOrg(orgId, assignmentId);

  const body = z.object({ reason: z.string().trim().min(3).max(500).optional() }).parse(req.body ?? {});

  const policy = await asSystem(async (db) => {
    const existing = await loadPolicy(db, orgId, assignmentId);
    if (existing.gradeLocked) {
      throw conflict('Grades are already locked for this assignment.');
    }
    // Mark scores and linked scorecards as locked FIRST while policy is still unlocked.
    await db.query(
      `update campus.evaluation_scores
          set status = 'locked'
        where org_id = $1 and assignment_id = $2 and status <> 'locked'`,
      [orgId, assignmentId]
    );
    await db.query(
      `update campus.scorecards
          set status = 'locked'
        where org_id = $1 and assignment_id = $2 and status <> 'locked'`,
      [orgId, assignmentId]
    );
    await db.query(
      `insert into campus.assignment_eval_policies
         (assignment_id, org_id, grade_locked, locked_by, locked_at, lock_reason)
       values ($1, $2, true, $3, now(), $4)
       on conflict (assignment_id) do update set
         grade_locked = true,
         locked_by = excluded.locked_by,
         locked_at = excluded.locked_at,
         lock_reason = excluded.lock_reason`,
      [assignmentId, orgId, userId, body.reason ?? 'Grades finalized and locked']
    );
    await db.query(
      `insert into campus.audit_log (org_id, actor_id, action, entity, entity_id, summary, changes)
       values ($1, $2, 'update', 'assignment_eval_policies', $3, $4, $5::jsonb)`,
      [orgId, userId, assignmentId, 'Locked assignment grades', JSON.stringify({ event: 'grade_lock', reason: body.reason ?? 'Grades finalized and locked' })]
    );
    return loadPolicy(db, orgId, assignmentId);
  });

  res.json(policy);
});

evaluationRouter.post('/assignments/:assignmentId/unlock', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const assignmentId = uuid.parse(req.params.assignmentId);
  await requireControllerOrOrgManage(userId, orgId);
  await ensureAssignmentInOrg(orgId, assignmentId);

  const body = z.object({ reason: z.string().trim().min(3).max(500) }).parse(req.body);

  const policy = await asSystem(async (db) => {
    const existing = await loadPolicy(db, orgId, assignmentId);
    if (!existing.gradeLocked) {
      throw conflict('Grades are not currently locked.');
    }
    // Unlock policy FIRST so triggers allow reverting locked statuses.
    await db.query(
      `update campus.assignment_eval_policies
          set grade_locked = false,
              unlocked_by = $3,
              unlocked_at = now(),
              unlock_reason = $4
        where assignment_id = $1 and org_id = $2`,
      [assignmentId, orgId, userId, body.reason]
    );
    await db.query(
      `update campus.evaluation_scores
          set status = 'approved'
        where org_id = $1 and assignment_id = $2 and status = 'locked'`,
      [orgId, assignmentId]
    );
    await db.query(
      `update campus.scorecards
          set status = 'approved'
        where org_id = $1 and assignment_id = $2 and status = 'locked'`,
      [orgId, assignmentId]
    );
    const { rows: latestAtt } = await db.query<{ id: string; score: string | null }>(
      `select id, score from public.test_attempts where org_id = $1 and assignment_id = $2 order by created_at desc limit 1`,
      [orgId, assignmentId]
    );
    if (latestAtt[0]) {
      const scoreVal = Number(latestAtt[0].score ?? 0);
      await db.query(
        `insert into campus.evaluation_adjustments
           (org_id, assignment_id, attempt_id, old_marks, new_marks, reason, actor_id, approved_by, adjustment_kind)
         values ($1, $2, $3, $4, $4, $5, $6, $6, 'grade_lock_unlock')`,
        [orgId, assignmentId, latestAtt[0].id, scoreVal >= 0 ? scoreVal : 0, body.reason, userId]
      );
    }
    await db.query(
      `insert into campus.audit_log (org_id, actor_id, action, entity, entity_id, summary, changes)
       values ($1, $2, 'update', 'assignment_eval_policies', $3, $4, $5::jsonb)`,
      [orgId, userId, assignmentId, 'Unlocked assignment grades', JSON.stringify({ event: 'grade_unlock', reason: body.reason })]
    );
    return loadPolicy(db, orgId, assignmentId);
  });

  res.json(policy);
});

// ── 3. Rubrics CRUD + Deterministic Template Builder (H2.18) ────────────────
evaluationRouter.get('/rubrics', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, [...STAFF_READ_PERMS]);

  const kind = typeof req.query.kind === 'string' && rubricKindSchema.safeParse(req.query.kind).success
    ? req.query.kind
    : null;

  const rows = await asUser(userId, async (db) => (await db.query<{
    id: string;
    name: string;
    description: string | null;
    kind: string;
    criteria: RubricCriterion[];
    total_marks: string;
    is_template: boolean;
    generator_source: string;
    created_at: string;
    updated_at: string;
  }>(
    `select id, name, description, kind, criteria, total_marks, is_template, generator_source, created_at, updated_at
       from campus.rubrics
      where org_id = $1 and ($2::text is null or kind = $2::text)
      order by updated_at desc`,
    [orgId, kind]
  )).rows);

  res.json(rows.map((r) => ({
    id: r.id,
    name: r.name,
    description: r.description,
    kind: r.kind,
    criteria: r.criteria,
    totalMarks: Number(r.total_marks),
    isTemplate: r.is_template,
    generatorSource: r.generator_source,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  })));
});

const createRubricSchema = z.object({
  name: z.string().trim().min(1).max(180),
  description: z.string().trim().max(2000).nullable().optional(),
  kind: rubricKindSchema,
  criteria: z.array(rubricCriterionSchema).min(1).max(50),
  isTemplate: z.boolean().default(false),
});

evaluationRouter.post('/rubrics', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, [...SCORE_WRITE_PERMS]);

  const body = createRubricSchema.parse(req.body);
  const totalMarks = round2(body.criteria.reduce((s, c) => s + c.maxMarks, 0));

  const created = await asUser(userId, async (db) => (await db.query<{ id: string }>(
    `insert into campus.rubrics (org_id, name, description, kind, criteria, total_marks, created_by, is_template, generator_source)
     values ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, 'manual')
     returning id`,
    [orgId, body.name, body.description ?? null, body.kind, JSON.stringify(body.criteria), totalMarks, userId, body.isTemplate]
  )).rows[0]);

  res.status(201).json({
    id: created.id,
    name: body.name,
    description: body.description ?? null,
    kind: body.kind,
    criteria: body.criteria,
    totalMarks,
    isTemplate: body.isTemplate,
    generatorSource: 'manual',
  });
});

const updateRubricSchema = z.object({
  name: z.string().trim().min(1).max(180).optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  kind: rubricKindSchema.optional(),
  criteria: z.array(rubricCriterionSchema).min(1).max(50).optional(),
  isTemplate: z.boolean().optional(),
});

evaluationRouter.patch('/rubrics/:rubricId', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const rubricId = uuid.parse(req.params.rubricId);
  await requireAnyPermission(userId, orgId, [...SCORE_WRITE_PERMS]);

  const body = updateRubricSchema.parse(req.body);
  const updated = await asUser(userId, async (db) => {
    const cur = (await db.query<{
      name: string;
      description: string | null;
      kind: string;
      criteria: RubricCriterion[];
      total_marks: string;
      is_template: boolean;
    }>(`select name, description, kind, criteria, total_marks, is_template from campus.rubrics where id = $1 and org_id = $2`, [rubricId, orgId])).rows[0];
    if (!cur) throw notFound('Rubric not found.');

    const nextCriteria = body.criteria ?? cur.criteria;
    const nextTotal = body.criteria ? round2(body.criteria.reduce((s, c) => s + c.maxMarks, 0)) : Number(cur.total_marks);
    const { rows } = await db.query<{
      id: string;
      name: string;
      description: string | null;
      kind: string;
      criteria: RubricCriterion[];
      total_marks: string;
      is_template: boolean;
      generator_source: string;
    }>(
      `update campus.rubrics
          set name = $1, description = $2, kind = $3, criteria = $4::jsonb, total_marks = $5, is_template = $6
        where id = $7 and org_id = $8
        returning id, name, description, kind, criteria, total_marks, is_template, generator_source`,
      [
        body.name ?? cur.name,
        body.description !== undefined ? body.description : cur.description,
        body.kind ?? cur.kind,
        JSON.stringify(nextCriteria),
        nextTotal,
        body.isTemplate ?? cur.is_template,
        rubricId,
        orgId,
      ]
    );
    return rows[0];
  });

  res.json({
    id: updated.id,
    name: updated.name,
    description: updated.description,
    kind: updated.kind,
    criteria: updated.criteria,
    totalMarks: Number(updated.total_marks),
    isTemplate: updated.is_template,
    generatorSource: updated.generator_source,
  });
});

evaluationRouter.delete('/rubrics/:rubricId', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const rubricId = uuid.parse(req.params.rubricId);
  await requireAnyPermission(userId, orgId, [...SCORE_WRITE_PERMS]);

  const count = await asUser(userId, async (db) => {
    const r = await db.query(`delete from campus.rubrics where id = $1 and org_id = $2`, [rubricId, orgId]);
    return r.rowCount ?? 0;
  });
  if (count === 0) throw notFound('Rubric not found.');
  res.json({ deleted: true, id: rubricId });
});

evaluationRouter.post('/rubrics/generate-template', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, [...SCORE_WRITE_PERMS]);

  const body = z.object({
    name: z.string().trim().min(1).max(180),
    kind: rubricKindSchema,
    totalMarks: z.number().finite().positive().max(10000),
    focusAreas: z.array(z.string().trim().min(1).max(120)).max(10).optional(),
    save: z.boolean().default(false),
    isTemplate: z.boolean().default(true),
  }).parse(req.body);

  const generated = buildDeterministicRubricTemplate({
    name: body.name,
    kind: body.kind,
    totalMarks: body.totalMarks,
    focusAreas: body.focusAreas,
  });

  if (!body.save) {
    return res.json(generated);
  }

  const created = await asUser(userId, async (db) => (await db.query<{ id: string }>(
    `insert into campus.rubrics
       (org_id, name, description, kind, criteria, total_marks, created_by, is_template, generator_source)
     values ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, 'deterministic_template')
     returning id`,
    [
      orgId,
      generated.name,
      generated.aiProviderNote,
      generated.kind,
      JSON.stringify(generated.criteria),
      generated.totalMarks,
      userId,
      body.isTemplate,
    ]
  )).rows[0]);

  res.status(201).json({ id: created.id, ...generated });
});

// ── 4. Multi-Evaluator Assignments, Pass Scoring & Reconciliation ───────────
evaluationRouter.get('/assignments/:assignmentId/evaluators', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const assignmentId = uuid.parse(req.params.assignmentId);
  await requireAnyPermission(userId, orgId, [...STAFF_READ_PERMS]);
  await ensureAssignmentInOrg(orgId, assignmentId);

  const result = await asSystem(async (db) => {
    const policy = await loadPolicy(db, orgId, assignmentId);
    const { rows } = await db.query<{
      id: string;
      attempt_id: string;
      evaluator_id: string;
      pass_number: number;
      status: string;
      due_at: string | null;
      assigned_at: string;
      submitted_at: string | null;
      reconciled_at: string | null;
      eval_name: string | null;
      eval_email: string;
      student_id: string;
      student_name: string | null;
      student_email: string;
      roll_number: string | null;
    }>(
      `select ea.id, ea.attempt_id, ea.evaluator_id, ea.pass_number, ea.status,
              ea.due_at, ea.assigned_at, ea.submitted_at, ea.reconciled_at,
              ev.full_name as eval_name, ev.email as eval_email,
              ta.user_id as student_id, stu.full_name as student_name, stu.email as student_email, m.roll_number
         from campus.evaluator_assignments ea
         join public.users ev on ev.id = ea.evaluator_id
         join public.test_attempts ta on ta.id = ea.attempt_id and ta.org_id = ea.org_id
         join public.users stu on stu.id = ta.user_id
         left join campus.org_memberships m on m.org_id = ea.org_id and m.user_id = ta.user_id
        where ea.org_id = $1 and ea.assignment_id = $2
        order by ea.attempt_id, ea.pass_number`,
      [orgId, assignmentId]
    );

    const blind = policy.enforceBlind; // Server-side ONLY — client query params are ignored!
    return {
      enforceBlind: blind,
      evaluatorsRequired: policy.evaluatorsRequired,
      gradeLocked: policy.gradeLocked,
      assignments: rows.map((r) => ({
        id: r.id,
        attemptId: blind ? blindTokenOf(assignmentId, r.attempt_id) : r.attempt_id,
        evaluatorId: r.evaluator_id,
        evaluatorName: r.eval_name ?? r.eval_email,
        passNumber: r.pass_number,
        status: r.status,
        dueAt: r.due_at,
        assignedAt: r.assigned_at,
        submittedAt: r.submitted_at,
        reconciledAt: r.reconciled_at,
        blinded: blind,
        blindToken: blind ? blindTokenOf(assignmentId, r.attempt_id) : null,
        studentLabel: blind ? blindTokenOf(assignmentId, r.attempt_id) : (r.student_name ?? r.student_email),
        ...(blind ? {} : { studentId: r.student_id, studentEmail: r.student_email, rollNumber: r.roll_number }),
      })),
    };
  });

  res.json(result);
});

const assignEvaluatorsSchema = z.object({
  assignments: z.array(
    z.object({
      attemptId: uuid,
      evaluatorId: uuid,
      passNumber: z.number().int().min(1).max(3),
      dueAt: z.coerce.date().nullable().optional(),
    })
  ).min(1).max(200),
});

evaluationRouter.post('/assignments/:assignmentId/evaluators', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const assignmentId = uuid.parse(req.params.assignmentId);
  await requireAnyPermission(userId, orgId, [...POLICY_WRITE_PERMS]);
  await ensureAssignmentInOrg(orgId, assignmentId);

  const body = assignEvaluatorsSchema.parse(req.body);
  const created = await asSystem(async (db) => {
    const policy = await loadPolicy(db, orgId, assignmentId);
    assertNotLocked(policy);

    const out: Array<{ id: string; attemptId: string; evaluatorId: string; passNumber: number; status: string }> = [];
    for (const item of body.assignments) {
      if (item.passNumber > policy.evaluatorsRequired) {
        // Still allow up to pass 3 only if caller explicitly wants tie-breaker pass 3 when required >= 2
        if (!(item.passNumber === 3 && policy.evaluatorsRequired >= 2)) {
          throw badRequest(`Pass ${item.passNumber} exceeds evaluatorsRequired (${policy.evaluatorsRequired}) for this assignment.`);
        }
      }
      const { rows } = await db.query<{ id: string; status: string }>(
        `insert into campus.evaluator_assignments
           (org_id, assignment_id, evaluator_id, attempt_id, pass_number, due_at, assigned_by)
         values ($1, $2, $3, $4, $5, $6, $7)
         on conflict (attempt_id, pass_number) do update set
           evaluator_id = excluded.evaluator_id,
           due_at = excluded.due_at,
           assigned_by = excluded.assigned_by,
           status = 'assigned'
         returning id, status`,
        [orgId, assignmentId, item.evaluatorId, item.attemptId, item.passNumber, item.dueAt ?? null, userId]
      );
      out.push({
        id: rows[0].id,
        attemptId: item.attemptId,
        evaluatorId: item.evaluatorId,
        passNumber: item.passNumber,
        status: rows[0].status,
      });
    }
    return out;
  });

  res.status(201).json({ assigned: created.length, assignments: created });
});

evaluationRouter.get('/assignments/:assignmentId/scores', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const assignmentId = uuid.parse(req.params.assignmentId);
  await requireAnyPermission(userId, orgId, [...STAFF_READ_PERMS]);
  const assignment = await ensureAssignmentInOrg(orgId, assignmentId);

  const canSeeAllPasses = await asUser(userId, async (db) => (
    (await hasPermission(db, orgId, 'assessments.create'))
    || (await hasPermission(db, orgId, 'org.manage'))
    || (await hasPermission(db, orgId, 'reports.view'))
    || (await hasPermission(db, orgId, 'audit.view'))
  ));

  const payload = await asSystem(async (db) => {
    const policy = await loadPolicy(db, orgId, assignmentId);
    const blind = policy.enforceBlind; // Server-side enforcement; ignore any client query param!
    const bounds = await loadAttemptQuestionBounds(db, orgId, assignmentId, assignment.test_id);

    const { rows: attempts } = await db.query<{
      id: string;
      user_id: string;
      full_name: string | null;
      email: string;
      roll_number: string | null;
      status: string;
      score: string | null;
      total_marks: string;
      grading_status: string;
      submitted_at: string | null;
    }>(
      `select ta.id, ta.user_id, u.full_name, u.email, m.roll_number,
              ta.status, ta.score, ta.total_marks, ta.grading_status, ta.submitted_at
         from public.test_attempts ta
         join public.users u on u.id = ta.user_id
         left join campus.org_memberships m on m.org_id = ta.org_id and m.user_id = ta.user_id
        where ta.org_id = $1 and ta.assignment_id = $2
        order by ta.submitted_at desc nulls last, ta.created_at desc
        limit 300`,
      [orgId, assignmentId]
    );

    const { rows: scores } = await db.query<{
      id: string;
      attempt_id: string;
      question_id: string;
      evaluator_id: string;
      evaluator_name: string | null;
      evaluator_email: string;
      pass_number: number;
      marks: string;
      max_marks: string | null;
      rubric_breakdown: unknown[];
      feedback: string | null;
      reason: string | null;
      status: string;
      updated_at: string;
    }>(
      `select es.id, es.attempt_id, es.question_id, es.evaluator_id,
              ev.full_name as evaluator_name, ev.email as evaluator_email,
              es.pass_number, es.marks, es.max_marks, es.rubric_breakdown,
              es.feedback, es.reason, es.status, es.updated_at
         from campus.evaluation_scores es
         join public.users ev on ev.id = es.evaluator_id
        where es.org_id = $1 and es.assignment_id = $2
        order by es.attempt_id, es.question_id, es.pass_number`,
      [orgId, assignmentId]
    );

    const questions = [...bounds.entries()].map(([id, q]) => ({
      id,
      body: q.body.replace(/\s+/g, ' ').slice(0, 140),
      questionType: q.questionType,
      maxMarks: q.maxMarks,
    }));

    const scoresByAttempt = new Map<string, typeof scores>();
    for (const s of scores) {
      if (!canSeeAllPasses && s.evaluator_id !== userId && s.status !== 'approved' && s.status !== 'locked') {
        continue;
      }
      const list = scoresByAttempt.get(s.attempt_id) ?? [];
      list.push(s);
      scoresByAttempt.set(s.attempt_id, list);
    }

    const attemptRows = attempts.map((a) => {
      const attScores = scoresByAttempt.get(a.id) ?? [];
      const passTotals = new Map<number, number>();
      const questionPassMap = new Map<string, Array<{ passNumber: number; marks: number; evaluatorName: string; status: string; feedback: string | null; id: string; rubricBreakdown: unknown[] }>>();

      for (const s of attScores) {
        const m = Number(s.marks);
        passTotals.set(s.pass_number, round2((passTotals.get(s.pass_number) ?? 0) + m));
        const qList = questionPassMap.get(s.question_id) ?? [];
        qList.push({
          id: s.id,
          passNumber: s.pass_number,
          marks: m,
          evaluatorName: s.evaluator_name ?? s.evaluator_email,
          status: s.status,
          feedback: s.feedback,
          rubricBreakdown: s.rubric_breakdown ?? [],
        });
        questionPassMap.set(s.question_id, qList);
      }

      const totalValues = [...passTotals.values()];
      const variance = totalValues.length >= 2
        ? round2(Math.max(...totalValues) - Math.min(...totalValues))
        : 0;
      const varianceExceeded = variance > policy.varianceThreshold;

      return {
        attemptId: blind ? blindTokenOf(assignmentId, a.id) : a.id,
        status: a.status,
        score: a.score !== null ? Number(a.score) : null,
        totalMarks: Number(a.total_marks),
        gradingStatus: a.grading_status,
        submittedAt: a.submitted_at,
        blinded: blind,
        blindToken: blind ? blindTokenOf(assignmentId, a.id) : null,
        studentLabel: blind ? blindTokenOf(assignmentId, a.id) : (a.full_name ?? a.email),
        ...(blind ? {} : { studentId: a.user_id, studentEmail: a.email, rollNumber: a.roll_number }),
        passTotals: Object.fromEntries([...passTotals.entries()].map(([p, t]) => [String(p), t])),
        variance,
        varianceExceeded,
        questionScores: Object.fromEntries(questionPassMap.entries()),
      };
    });

    return {
      enforceBlind: blind,
      evaluatorsRequired: policy.evaluatorsRequired,
      varianceThreshold: policy.varianceThreshold,
      moderationRequired: policy.moderationRequired,
      gradeLocked: policy.gradeLocked,
      rubricId: policy.rubricId,
      questions,
      attempts: attemptRows,
    };
  });

  res.json(payload);
});

const scoreEntrySchema = z.object({
  attemptId: uuid,
  questionId: uuid,
  passNumber: z.number().int().min(1).max(3).default(1),
  marks: z.number().finite().min(0).max(10000).optional(),
  rubricBreakdown: z.array(rubricBreakdownItemSchema).max(50).optional(),
  feedback: z.string().trim().max(5000).nullable().optional(),
  reason: z.string().trim().max(500).nullable().optional(),
  status: z.enum(['draft', 'submitted']).default('submitted'),
});

evaluationRouter.post('/assignments/:assignmentId/scores', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const assignmentId = uuid.parse(req.params.assignmentId);
  await requireAnyPermission(userId, orgId, [...SCORE_WRITE_PERMS]);
  const assignment = await ensureAssignmentInOrg(orgId, assignmentId);

  const body = scoreEntrySchema.parse(req.body);
  const saved = await asSystem(async (db) => {
    const policy = await loadPolicy(db, orgId, assignmentId);
    assertNotLocked(policy);

    const bounds = await loadAttemptQuestionBounds(db, orgId, assignmentId, assignment.test_id);
    const qInfo = bounds.get(body.questionId);
    if (!qInfo) throw notFound('Question does not belong to this assignment.');

    let marks = body.marks;
    let normalizedBreakdown: unknown[] = body.rubricBreakdown ?? [];

    if (body.rubricBreakdown?.length && policy.rubricId) {
      const criteria = await loadRubricCriteria(db, orgId, policy.rubricId);
      const calc = calculateRubricTotal(criteria, body.rubricBreakdown);
      if (calc.errors.length > 0) throw badRequest(calc.errors.join(' '));
      marks = Math.min(qInfo.maxMarks, calc.awardedMarks);
      normalizedBreakdown = calc.normalized;
    }

    if (marks === undefined || !Number.isFinite(marks)) {
      throw badRequest('Provide marks or a rubricBreakdown.');
    }
    if (marks > qInfo.maxMarks) {
      throw badRequest(`Marks ${marks} exceeds question maximum ${qInfo.maxMarks}.`);
    }

    // Check pass assignment conflict when user is strictly an evaluator (not creator/admin)
    const isAdmin = await asUser(userId, async (udb) =>
      (await hasPermission(udb, orgId, 'assessments.create')) || (await hasPermission(udb, orgId, 'org.manage'))
    );
    const { rows: eaRows } = await db.query<{ evaluator_id: string }>(
      `select evaluator_id from campus.evaluator_assignments where attempt_id = $1 and pass_number = $2 and org_id = $3`,
      [body.attemptId, body.passNumber, orgId]
    );
    if (!isAdmin && eaRows[0] && eaRows[0].evaluator_id !== userId) {
      throw forbidden('Another evaluator is assigned to this pass.');
    }

    const { rows } = await db.query<{
      id: string;
      marks: string;
      status: string;
      pass_number: number;
      updated_at: string;
    }>(
      `insert into campus.evaluation_scores
         (org_id, assignment_id, attempt_id, question_id, evaluator_id, pass_number,
          marks, max_marks, rubric_breakdown, feedback, reason, status)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10, $11, $12)
       on conflict (attempt_id, question_id, pass_number) do update set
         evaluator_id = excluded.evaluator_id,
         marks = excluded.marks,
         max_marks = excluded.max_marks,
         rubric_breakdown = excluded.rubric_breakdown,
         feedback = excluded.feedback,
         reason = excluded.reason,
         status = excluded.status
       returning id, marks, status, pass_number, updated_at`,
      [
        orgId,
        assignmentId,
        body.attemptId,
        body.questionId,
        userId,
        body.passNumber,
        round2(marks),
        qInfo.maxMarks,
        JSON.stringify(normalizedBreakdown),
        body.feedback ?? null,
        body.reason ?? null,
        body.status,
      ]
    );

    if (eaRows[0] && eaRows[0].evaluator_id === userId) {
      await db.query(
        `update campus.evaluator_assignments
            set status = $1, submitted_at = case when $1 = 'submitted' then now() else submitted_at end
          where org_id = $2 and attempt_id = $3 and pass_number = $4`,
        [body.status === 'submitted' ? 'submitted' : 'in_progress', orgId, body.attemptId, body.passNumber]
      );
    }

    // For single-evaluator non-moderated assignments, sync submitted marks immediately.
    if (policy.evaluatorsRequired === 1 && !policy.moderationRequired && body.status === 'submitted') {
      await syncAttemptManualScore(db, orgId, assignmentId, body.attemptId, body.questionId, round2(marks), body.feedback);
    }

    return {
      id: rows[0].id,
      attemptId: body.attemptId,
      questionId: body.questionId,
      passNumber: rows[0].pass_number,
      marks: Number(rows[0].marks),
      maxMarks: qInfo.maxMarks,
      status: rows[0].status,
      updatedAt: rows[0].updated_at,
    };
  });

  res.status(201).json(saved);
});

const reconcileSchema = z.object({
  attemptId: uuid,
  questionId: uuid,
  strategy: z.enum(['average', 'highest', 'latest', 'manual']).default('average'),
  manualMarks: z.number().finite().min(0).max(10000).optional(),
  feedback: z.string().trim().max(5000).nullable().optional(),
  reason: z.string().trim().min(3).max(500),
});

evaluationRouter.post('/assignments/:assignmentId/reconcile', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const assignmentId = uuid.parse(req.params.assignmentId);
  await requireAnyPermission(userId, orgId, [...POLICY_WRITE_PERMS]);
  const assignment = await ensureAssignmentInOrg(orgId, assignmentId);

  const body = reconcileSchema.parse(req.body);
  const result = await asSystem(async (db) => {
    const policy = await loadPolicy(db, orgId, assignmentId);
    assertNotLocked(policy);

    const bounds = await loadAttemptQuestionBounds(db, orgId, assignmentId, assignment.test_id);
    const qInfo = bounds.get(body.questionId);
    if (!qInfo) throw notFound('Question not found in this assignment.');

    const { rows: passScores } = await db.query<{ pass_number: number; marks: string; updated_at: string }>(
      `select pass_number, marks, updated_at
         from campus.evaluation_scores
        where org_id = $1 and assignment_id = $2 and attempt_id = $3 and question_id = $4
        order by pass_number asc`,
      [orgId, assignmentId, body.attemptId, body.questionId]
    );
    if (passScores.length === 0 && body.strategy !== 'manual') {
      throw badRequest('No pass scores found to reconcile for this question.');
    }

    let finalMarks: number;
    if (body.strategy === 'manual') {
      if (body.manualMarks === undefined) throw badRequest('manualMarks is required for manual reconciliation.');
      finalMarks = round2(body.manualMarks);
    } else if (body.strategy === 'highest') {
      finalMarks = round2(Math.max(...passScores.map((s) => Number(s.marks))));
    } else if (body.strategy === 'latest') {
      const sorted = [...passScores].sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime());
      finalMarks = round2(Number(sorted[0].marks));
    } else {
      const sum = passScores.reduce((acc, s) => acc + Number(s.marks), 0);
      finalMarks = round2(sum / passScores.length);
    }

    if (finalMarks > qInfo.maxMarks) {
      throw badRequest(`Reconciled marks ${finalMarks} exceeds maximum ${qInfo.maxMarks}.`);
    }

    const synced = await syncAttemptManualScore(db, orgId, assignmentId, body.attemptId, body.questionId, finalMarks, body.feedback);

    await db.query(
      `insert into campus.evaluation_adjustments
         (org_id, assignment_id, attempt_id, question_id, old_marks, new_marks, reason, actor_id, approved_by, adjustment_kind)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $8, 'reconciliation')`,
      [orgId, assignmentId, body.attemptId, body.questionId, synced.oldMarks, finalMarks, body.reason, userId]
    );

    await db.query(
      `update campus.evaluation_scores
          set status = 'approved', reason = $1
        where org_id = $2 and assignment_id = $3 and attempt_id = $4 and question_id = $5`,
      [body.reason, orgId, assignmentId, body.attemptId, body.questionId]
    );

    await db.query(
      `update campus.evaluator_assignments
          set status = 'reconciled', reconciled_at = now()
        where org_id = $1 and assignment_id = $2 and attempt_id = $3`,
      [orgId, assignmentId, body.attemptId]
    );

    return {
      attemptId: body.attemptId,
      questionId: body.questionId,
      strategy: body.strategy,
      reconciledMarks: finalMarks,
      attemptScore: synced.newScore,
      gradingStatus: synced.gradingStatus,
      passesConsidered: passScores.length,
    };
  });

  res.json(result);
});

// ── 5. Moderation & Approval Workflow ───────────────────────────────────────
const moderateSchema = z.object({
  action: z.enum(['moderate', 'approve', 'return_to_draft']),
  attemptId: uuid,
  questionId: uuid.optional(),
  passNumber: z.number().int().min(1).max(3).optional(),
  adjustedMarks: z.number().finite().min(0).max(10000).optional(),
  feedback: z.string().trim().max(5000).nullable().optional(),
  reason: z.string().trim().min(3).max(500),
});

evaluationRouter.post('/assignments/:assignmentId/moderate', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const assignmentId = uuid.parse(req.params.assignmentId);
  await requireAnyPermission(userId, orgId, [...POLICY_WRITE_PERMS]);
  const assignment = await ensureAssignmentInOrg(orgId, assignmentId);

  const body = moderateSchema.parse(req.body);
  const targetStatus = body.action === 'approve' ? 'approved' : body.action === 'moderate' ? 'moderated' : 'draft';

  const result = await asSystem(async (db) => {
    const policy = await loadPolicy(db, orgId, assignmentId);
    assertNotLocked(policy);

    // Prevent self-moderation: actor cannot moderate or approve scores they authored.
    const { rows: targetScores } = await db.query<{
      id: string;
      question_id: string;
      pass_number: number;
      evaluator_id: string;
      marks: string;
      feedback: string | null;
    }>(
      `select id, question_id, pass_number, evaluator_id, marks, feedback
         from campus.evaluation_scores
        where org_id = $1
          and assignment_id = $2
          and attempt_id = $3
          and ($4::uuid is null or question_id = $4::uuid)
          and ($5::int is null or pass_number = $5::int)
        for update`,
      [orgId, assignmentId, body.attemptId, body.questionId ?? null, body.passNumber ?? null]
    );
    if (targetScores.some((s) => s.evaluator_id === userId)) {
      throw forbidden('You cannot moderate or approve evaluation scores that you authored.');
    }

    let attemptScore: number | null = null;
    if (body.adjustedMarks !== undefined) {
      if (!body.questionId) throw badRequest('questionId is required when adjusting marks during moderation.');
      const bounds = await loadAttemptQuestionBounds(db, orgId, assignmentId, assignment.test_id);
      const qInfo = bounds.get(body.questionId);
      if (!qInfo) throw notFound('Question not found in this assignment.');
      if (body.adjustedMarks > qInfo.maxMarks) {
        throw badRequest(`Adjusted marks ${body.adjustedMarks} exceeds question maximum ${qInfo.maxMarks}.`);
      }

      const synced = await syncAttemptManualScore(
        db,
        orgId,
        assignmentId,
        body.attemptId,
        body.questionId,
        round2(body.adjustedMarks),
        body.feedback
      );
      attemptScore = synced.newScore;

      await db.query(
        `insert into campus.evaluation_adjustments
           (org_id, assignment_id, attempt_id, question_id, old_marks, new_marks, reason, actor_id, approved_by, adjustment_kind)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'moderation')`,
        [
          orgId,
          assignmentId,
          body.attemptId,
          body.questionId,
          synced.oldMarks,
          round2(body.adjustedMarks),
          body.reason,
          userId,
          body.action === 'approve' ? userId : null,
        ]
      );

      await db.query(
        `insert into campus.evaluation_scores
           (org_id, assignment_id, attempt_id, question_id, evaluator_id, pass_number, marks, max_marks, feedback, reason, status)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
         on conflict (attempt_id, question_id, pass_number) do update set
           marks = excluded.marks,
           feedback = coalesce(excluded.feedback, campus.evaluation_scores.feedback),
           reason = excluded.reason,
           status = excluded.status`,
        [
          orgId,
          assignmentId,
          body.attemptId,
          body.questionId,
          userId,
          body.passNumber ?? 1,
          round2(body.adjustedMarks),
          qInfo.maxMarks,
          body.feedback ?? null,
          body.reason,
          targetStatus,
        ]
      );
    } else {
      const updated = await db.query(
        `update campus.evaluation_scores
            set status = $1,
                reason = $2
          where org_id = $3
            and assignment_id = $4
            and attempt_id = $5
            and ($6::uuid is null or question_id = $6::uuid)
            and ($7::int is null or pass_number = $7::int)
          returning question_id, marks, feedback`,
        [targetStatus, body.reason, orgId, assignmentId, body.attemptId, body.questionId ?? null, body.passNumber ?? null]
      );
      if (updated.rowCount === 0) {
        throw notFound('No matching evaluation score rows found to moderate.');
      }
      if (body.action === 'approve') {
        const byQuestion = new Map<string, Array<{ question_id: string; marks: string; feedback: string | null }>>();
        for (const r of updated.rows as Array<{ question_id: string; marks: string; feedback: string | null }>) {
          const list = byQuestion.get(r.question_id) ?? [];
          list.push(r);
          byQuestion.set(r.question_id, list);
        }
        const ambiguous = [...byQuestion.entries()].find(([, list]) => list.length > 1);
        if (ambiguous && !body.passNumber) {
          throw conflict(
            'Multiple evaluator passes exist for one or more questions. Reconcile them explicitly or specify passNumber and questionId before approving.'
          );
        }
        for (const [, list] of byQuestion.entries()) {
          const r = list[0];
          const synced = await syncAttemptManualScore(
            db,
            orgId,
            assignmentId,
            body.attemptId,
            r.question_id,
            Number(r.marks),
            r.feedback
          );
          attemptScore = synced.newScore;
        }
      }
    }

    return {
      action: body.action,
      status: targetStatus,
      attemptId: body.attemptId,
      questionId: body.questionId ?? null,
      attemptScore,
    };
  });

  res.json(result);
});

// ── 6. Bulk CSV Grading ─────────────────────────────────────────────────────
async function resolveBulkGradeRows(
  db: Db,
  orgId: string,
  assignmentId: string,
  testId: string,
  csv: string
) {
  const policy = await loadPolicy(db, orgId, assignmentId);
  const bounds = await loadAttemptQuestionBounds(db, orgId, assignmentId, testId);
  const maxMarksByQuestion: Record<string, number> = {};
  for (const [qid, info] of bounds.entries()) maxMarksByQuestion[qid] = info.maxMarks;

  const parsed = parseBulkGradesCsv(csv, { maxMarksByQuestion });

  const { rows: attempts } = await db.query<{
    id: string;
    email: string;
    roll_number: string | null;
    answers: AnswerState[] | null;
  }>(
    `select ta.id, u.email, m.roll_number, ta.answers
       from public.test_attempts ta
       join public.users u on u.id = ta.user_id
       left join campus.org_memberships m on m.org_id = ta.org_id and m.user_id = ta.user_id
      where ta.org_id = $1 and ta.assignment_id = $2
      order by (ta.status = 'completed') desc, ta.submitted_at desc nulls last, ta.created_at desc`,
    [orgId, assignmentId]
  );

  const byAttemptId = new Map<string, (typeof attempts)[number]>();
  const byEmail = new Map<string, (typeof attempts)[number]>();
  const byRoll = new Map<string, (typeof attempts)[number]>();
  for (const a of attempts) {
    byAttemptId.set(a.id.toLowerCase(), a);
    const eKey = a.email.toLowerCase();
    if (!byEmail.has(eKey)) byEmail.set(eKey, a);
    if (a.roll_number) {
      const rKey = a.roll_number.toLowerCase();
      if (!byRoll.has(rKey)) byRoll.set(rKey, a);
    }
  }

  const dedupedByKey = new Map<string, {
    line: number;
    attemptId: string;
    studentLabel: string;
    questionId: string;
    oldMarks: number | null;
    newMarks: number;
    maxMarks: number;
    feedback: string | null;
    reason: string | null;
  }>();
  const unresolvedErrors: Array<{ line: number; message: string }> = [...parsed.errors];

  for (const row of parsed.rows) {
    const qInfo = bounds.get(row.questionId);
    if (!qInfo) {
      unresolvedErrors.push({ line: row.line, message: `Question ${row.questionId} is not part of this assignment.` });
      continue;
    }
    const keyRef = (row.studentRef ?? '').toLowerCase();
    const attempt = row.attemptId
      ? byAttemptId.get(row.attemptId.toLowerCase())
      : (byEmail.get(keyRef) ?? byRoll.get(keyRef));
    if (!attempt) {
      unresolvedErrors.push({ line: row.line, message: `No matching attempt for "${row.attemptId ?? row.studentRef}".` });
      continue;
    }
    const prevAns = (attempt.answers ?? []).find((a) => a.question_id === row.questionId);
    dedupedByKey.set(`${attempt.id}:${row.questionId}`, {
      line: row.line,
      attemptId: attempt.id,
      studentLabel: policy.enforceBlind ? blindTokenOf(assignmentId, attempt.id) : (attempt.roll_number ?? attempt.email),
      questionId: row.questionId,
      oldMarks: typeof prevAns?.manual_marks === 'number' ? prevAns.manual_marks : null,
      newMarks: row.marks,
      maxMarks: qInfo.maxMarks,
      feedback: row.feedback,
      reason: row.reason,
    });
  }
  const resolved = [...dedupedByKey.values()];

  return {
    enforceBlind: policy.enforceBlind,
    gradeLocked: policy.gradeLocked,
    resolved,
    errors: unresolvedErrors,
    summary: {
      totalRows: parsed.summary.totalRows,
      readyRows: resolved.length,
      errorRows: unresolvedErrors.length,
    },
  };
}

evaluationRouter.post('/assignments/:assignmentId/bulk-grades/preview', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const assignmentId = uuid.parse(req.params.assignmentId);
  await requireAnyPermission(userId, orgId, [...POLICY_WRITE_PERMS]);
  const assignment = await ensureAssignmentInOrg(orgId, assignmentId);

  const body = z.object({ csv: z.string().min(1).max(2_000_000) }).parse(req.body);
  const preview = await asSystem((db) => resolveBulkGradeRows(db, orgId, assignmentId, assignment.test_id, body.csv));
  if (preview.enforceBlind) {
    res.json({
      ...preview,
      resolved: preview.resolved.map((r) => ({ ...r, attemptId: blindTokenOf(assignmentId, r.attemptId) })),
    });
    return;
  }
  res.json(preview);
});

evaluationRouter.post('/assignments/:assignmentId/bulk-grades', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const assignmentId = uuid.parse(req.params.assignmentId);
  await requireAnyPermission(userId, orgId, [...POLICY_WRITE_PERMS]);
  const assignment = await ensureAssignmentInOrg(orgId, assignmentId);

  const body = z.object({
    csv: z.string().min(1).max(2_000_000),
    reason: z.string().trim().min(3).max(500).default('Bulk CSV grade import'),
  }).parse(req.body);

  const outcome = await asSystem(async (db) => {
    const policy = await loadPolicy(db, orgId, assignmentId);
    assertNotLocked(policy);
    if (policy.evaluatorsRequired > 1 || policy.moderationRequired) {
      await requireControllerOrOrgManage(userId, orgId);
    }

    const preview = await resolveBulkGradeRows(db, orgId, assignmentId, assignment.test_id, body.csv);
    if (preview.resolved.length === 0) {
      throw badRequest('No valid grade rows found to import.', { errors: preview.errors });
    }

    let applied = 0;
    for (const row of preview.resolved) {
      const reasonText = row.reason && row.reason.length >= 3 ? row.reason : body.reason;
      const synced = await syncAttemptManualScore(
        db,
        orgId,
        assignmentId,
        row.attemptId,
        row.questionId,
        row.newMarks,
        row.feedback ?? undefined
      );
      await db.query(
        `insert into campus.evaluation_scores
           (org_id, assignment_id, attempt_id, question_id, evaluator_id, pass_number, marks, max_marks, feedback, reason, status)
         values ($1, $2, $3, $4, $5, 1, $6, $7, $8, $9, 'approved')
         on conflict (attempt_id, question_id, pass_number) do update set
           evaluator_id = excluded.evaluator_id,
           marks = excluded.marks,
           max_marks = excluded.max_marks,
           feedback = coalesce(excluded.feedback, campus.evaluation_scores.feedback),
           reason = excluded.reason,
           status = 'approved'`,
        [orgId, assignmentId, row.attemptId, row.questionId, userId, row.newMarks, row.maxMarks, row.feedback, reasonText]
      );
      await db.query(
        `insert into campus.evaluation_adjustments
           (org_id, assignment_id, attempt_id, question_id, old_marks, new_marks, reason, actor_id, approved_by, adjustment_kind)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $8, 'bulk_csv')`,
        [orgId, assignmentId, row.attemptId, row.questionId, synced.oldMarks, row.newMarks, reasonText, userId]
      );
      applied += 1;
    }

    return { applied, skippedErrors: preview.errors };
  });

  res.json(outcome);
});

// ── 7. Marks Adjustment Ledger ──────────────────────────────────────────────
evaluationRouter.get('/assignments/:assignmentId/adjustments', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const assignmentId = uuid.parse(req.params.assignmentId);
  await requireAnyPermission(userId, orgId, [...STAFF_READ_PERMS]);
  await ensureAssignmentInOrg(orgId, assignmentId);

  const data = await asSystem(async (db) => {
    const policy = await loadPolicy(db, orgId, assignmentId);
    const { rows } = await db.query<{
      id: string;
      attempt_id: string;
      question_id: string | null;
      old_marks: string | null;
      new_marks: string;
      reason: string;
      adjustment_kind: string;
      actor_name: string | null;
      actor_email: string | null;
      created_at: string;
      student_name: string | null;
      student_email: string;
    }>(
      `select adj.id, adj.attempt_id, adj.question_id, adj.old_marks, adj.new_marks,
              adj.reason, adj.adjustment_kind, act.full_name as actor_name, act.email as actor_email,
              adj.created_at, stu.full_name as student_name, stu.email as student_email
         from campus.evaluation_adjustments adj
         join public.test_attempts ta on ta.id = adj.attempt_id and ta.org_id = adj.org_id
         join public.users stu on stu.id = ta.user_id
         left join public.users act on act.id = adj.actor_id
        where adj.org_id = $1 and adj.assignment_id = $2
        order by adj.created_at desc
        limit 200`,
      [orgId, assignmentId]
    );
    return {
      enforceBlind: policy.enforceBlind,
      adjustments: rows.map((r) => ({
        id: r.id,
        attemptId: policy.enforceBlind ? blindTokenOf(assignmentId, r.attempt_id) : r.attempt_id,
        ...(policy.enforceBlind ? { blindToken: blindTokenOf(assignmentId, r.attempt_id) } : {}),
        questionId: r.question_id,
        studentLabel: policy.enforceBlind ? blindTokenOf(assignmentId, r.attempt_id) : (r.student_name ?? r.student_email),
        oldMarks: r.old_marks !== null ? Number(r.old_marks) : null,
        newMarks: Number(r.new_marks),
        reason: r.reason,
        adjustmentKind: r.adjustment_kind,
        actorName: r.actor_name ?? r.actor_email ?? 'System',
        createdAt: r.created_at,
      })),
    };
  });

  res.json(data);
});

const adjustAttemptSchema = z.object({
  questionId: uuid,
  newMarks: z.number().finite().min(0).max(10000),
  feedback: z.string().trim().max(5000).nullable().optional(),
  reason: z.string().trim().min(3).max(500),
});

evaluationRouter.post('/attempts/:attemptId/adjust', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const attemptId = uuid.parse(req.params.attemptId);
  await requireAnyPermission(userId, orgId, [...POLICY_WRITE_PERMS]);

  const body = adjustAttemptSchema.parse(req.body);

  const outcome = await asSystem(async (db) => {
    const { rows: attRows } = await db.query<{ id: string; assignment_id: string | null; test_id: string; status: string }>(
      `select id, assignment_id, test_id, status from public.test_attempts where id = $1 and org_id = $2`,
      [attemptId, orgId]
    );
    const att = attRows[0];
    if (!att || !att.assignment_id) throw notFound('Attempt not found in this organization.');
    if (att.status !== 'completed') throw conflict('Marks can only be adjusted after an attempt is completed.');

    const policy = await loadPolicy(db, orgId, att.assignment_id);
    assertNotLocked(policy);
    if (policy.evaluatorsRequired > 1 || policy.moderationRequired) {
      await requireControllerOrOrgManage(userId, orgId);
    }

    const bounds = await loadAttemptQuestionBounds(db, orgId, att.assignment_id, att.test_id);
    const qInfo = bounds.get(body.questionId);
    if (!qInfo) throw notFound('Question not found in this attempt.');
    if (body.newMarks > qInfo.maxMarks) {
      throw badRequest(`Marks ${body.newMarks} exceeds question maximum ${qInfo.maxMarks}.`);
    }

    const synced = await syncAttemptManualScore(
      db,
      orgId,
      att.assignment_id,
      attemptId,
      body.questionId,
      round2(body.newMarks),
      body.feedback
    );

    const { rows: adjRows } = await db.query<{ id: string; created_at: string }>(
      `insert into campus.evaluation_adjustments
         (org_id, assignment_id, attempt_id, question_id, old_marks, new_marks, reason, actor_id, approved_by, adjustment_kind)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $8, 'manual')
       returning id, created_at`,
      [orgId, att.assignment_id, attemptId, body.questionId, synced.oldMarks, round2(body.newMarks), body.reason, userId]
    );

    return {
      adjustmentId: adjRows[0].id,
      attemptId,
      questionId: body.questionId,
      oldMarks: synced.oldMarks,
      newMarks: round2(body.newMarks),
      attemptScore: synced.newScore,
      gradingStatus: synced.gradingStatus,
      createdAt: adjRows[0].created_at,
    };
  });

  res.status(201).json(outcome);
});

// ── 8. Peer Assessment ──────────────────────────────────────────────────────
evaluationRouter.get('/assignments/:assignmentId/peer-reviews', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const assignmentId = uuid.parse(req.params.assignmentId);
  await ensureAssignmentInOrg(orgId, assignmentId);

  const staff = await isStaffInOrg(userId, orgId);
  if (!staff) {
    const isActiveMember = await asUser(userId, async (db) => (
      await db.query<{ ok: boolean }>(
        `select campus.is_org_member($1) as ok`,
        [orgId]
      )
    ).rows[0]?.ok === true);
    if (!isActiveMember) throw forbidden();
  }

  const data = await asSystem(async (db) => {
    const policy = await loadPolicy(db, orgId, assignmentId);
    const { rows } = await db.query<{
      id: string;
      submission_attempt_id: string;
      reviewer_user_id: string;
      is_anonymous: boolean;
      marks: string | null;
      rubric_breakdown: unknown[];
      feedback: string | null;
      status: string;
      submitted_at: string | null;
      created_at: string;
      owner_name: string | null;
      owner_email: string;
      reviewer_name: string | null;
      reviewer_email: string;
    }>(
      `select pr.id, pr.submission_attempt_id, pr.reviewer_user_id, pr.is_anonymous,
              pr.marks, pr.rubric_breakdown, pr.feedback, pr.status, pr.submitted_at, pr.created_at,
              own.full_name as owner_name, own.email as owner_email,
              rev.full_name as reviewer_name, rev.email as reviewer_email
         from campus.peer_review_assignments pr
         join public.test_attempts ta on ta.id = pr.submission_attempt_id and ta.org_id = pr.org_id
         join public.users own on own.id = ta.user_id
         join public.users rev on rev.id = pr.reviewer_user_id
        where pr.org_id = $1 and pr.assignment_id = $2
          and ($3::boolean = true or pr.reviewer_user_id = $4::uuid)
        order by pr.created_at desc`,
      [orgId, assignmentId, staff, userId]
    );

    return {
      enforceBlind: policy.enforceBlind,
      reviews: rows.map((r) => {
        const hideAuthor = r.is_anonymous || policy.enforceBlind;
        return {
          id: r.id,
          submissionAttemptId: hideAuthor ? blindTokenOf(assignmentId, r.submission_attempt_id) : r.submission_attempt_id,
          isAnonymous: r.is_anonymous,
          authorLabel: hideAuthor ? blindTokenOf(assignmentId, r.submission_attempt_id) : (r.owner_name ?? r.owner_email),
          reviewerLabel: staff ? (r.reviewer_name ?? r.reviewer_email) : (r.reviewer_user_id === userId ? 'You' : 'Anonymous Peer'),
          marks: r.marks !== null ? Number(r.marks) : null,
          rubricBreakdown: r.rubric_breakdown ?? [],
          feedback: r.feedback,
          status: r.status,
          submittedAt: r.submitted_at,
          createdAt: r.created_at,
        };
      }),
    };
  });

  res.json(data);
});

const assignPeerReviewSchema = z.object({
  autoDistribute: z.boolean().optional(),
  isAnonymous: z.boolean().default(true),
  perSubmission: z.number().int().min(1).max(5).default(1),
  pairs: z.array(z.object({ submissionAttemptId: uuid, reviewerUserId: uuid })).max(200).optional(),
});

evaluationRouter.post('/assignments/:assignmentId/peer-reviews', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const assignmentId = uuid.parse(req.params.assignmentId);
  await requireAnyPermission(userId, orgId, [...SCORE_WRITE_PERMS]);
  await ensureAssignmentInOrg(orgId, assignmentId);

  const body = assignPeerReviewSchema.parse(req.body);

  const created = await asSystem(async (db) => {
    const policy = await loadPolicy(db, orgId, assignmentId);
    assertNotLocked(policy);
    let pairs: Array<{ submissionAttemptId: string; reviewerUserId: string }> = body.pairs ?? [];

    if (body.autoDistribute) {
      const { rows: attempts } = await db.query<{ id: string; user_id: string }>(
        `select distinct on (user_id) id, user_id
           from public.test_attempts
          where org_id = $1 and assignment_id = $2 and status = 'completed'
          order by user_id, submitted_at desc nulls last`,
        [orgId, assignmentId]
      );
      if (attempts.length < 2) {
        throw badRequest('At least 2 completed student submissions are required for auto peer assignment.');
      }
      pairs = [];
      const countPer = Math.min(body.perSubmission, attempts.length - 1);
      for (let i = 0; i < attempts.length; i += 1) {
        for (let k = 1; k <= countPer; k += 1) {
          const reviewer = attempts[(i + k) % attempts.length];
          if (reviewer.user_id !== attempts[i].user_id) {
            pairs.push({ submissionAttemptId: attempts[i].id, reviewerUserId: reviewer.user_id });
          }
        }
      }
    }

    if (pairs.length === 0) throw badRequest('Provide pairs or enable autoDistribute.');

    let inserted = 0;
    for (const pair of pairs) {
      const r = await db.query(
        `insert into campus.peer_review_assignments
           (org_id, assignment_id, submission_attempt_id, reviewer_user_id, is_anonymous, assigned_by)
         values ($1, $2, $3, $4, $5, $6)
         on conflict (submission_attempt_id, reviewer_user_id) do nothing`,
        [orgId, assignmentId, pair.submissionAttemptId, pair.reviewerUserId, body.isAnonymous, userId]
      );
      inserted += r.rowCount ?? 0;
    }
    return { inserted, attempted: pairs.length };
  });

  res.status(201).json(created);
});

const submitPeerReviewSchema = z.object({
  marks: z.number().finite().min(0).max(10000).optional(),
  rubricBreakdown: z.array(rubricBreakdownItemSchema).max(50).optional(),
  feedback: z.string().trim().min(1).max(5000),
});

evaluationRouter.post('/assignments/:assignmentId/peer-reviews/:reviewId/submit', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const assignmentId = uuid.parse(req.params.assignmentId);
  const reviewId = uuid.parse(req.params.reviewId);
  await ensureAssignmentInOrg(orgId, assignmentId);

  const body = submitPeerReviewSchema.parse(req.body);
  const updated = await asSystem(async (db) => {
    const { rows } = await db.query<{
      id: string;
      reviewer_user_id: string;
      owner_user_id: string;
    }>(
      `select pr.id, pr.reviewer_user_id, ta.user_id as owner_user_id
         from campus.peer_review_assignments pr
         join public.test_attempts ta on ta.id = pr.submission_attempt_id and ta.org_id = pr.org_id
        where pr.id = $1 and pr.org_id = $2 and pr.assignment_id = $3`,
      [reviewId, orgId, assignmentId]
    );
    const pr = rows[0];
    if (!pr) throw notFound('Peer review assignment not found.');
    if (pr.reviewer_user_id !== userId) throw forbidden('Only the assigned peer reviewer can submit this review.');
    if (pr.owner_user_id === userId) throw badRequest('Self-review is not allowed.');

    const policy = await loadPolicy(db, orgId, assignmentId);
    assertNotLocked(policy);
    let marks = body.marks ?? 0;
    let breakdown: unknown[] = body.rubricBreakdown ?? [];
    if (body.rubricBreakdown?.length && policy.rubricId) {
      const criteria = await loadRubricCriteria(db, orgId, policy.rubricId);
      const calc = calculateRubricTotal(criteria, body.rubricBreakdown);
      if (calc.errors.length > 0) throw badRequest(calc.errors.join(' '));
      marks = calc.awardedMarks;
      breakdown = calc.normalized;
    }

    const { rows: out } = await db.query<{ id: string; status: string; marks: string; submitted_at: string }>(
      `update campus.peer_review_assignments
          set marks = $1, rubric_breakdown = $2::jsonb, feedback = $3, status = 'submitted', submitted_at = now()
        where id = $4 and org_id = $5
        returning id, status, marks, submitted_at`,
      [round2(marks), JSON.stringify(breakdown), body.feedback, reviewId, orgId]
    );
    return out[0];
  });

  res.json({
    id: updated.id,
    status: updated.status,
    marks: Number(updated.marks),
    submittedAt: updated.submitted_at,
  });
});

// ── 9. Project / Practical / Viva Scorecards ────────────────────────────────
evaluationRouter.get('/scorecards', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, [...STAFF_READ_PERMS]);

  const kind = typeof req.query.kind === 'string' && ['project', 'practical', 'viva'].includes(req.query.kind)
    ? req.query.kind
    : null;
  const assignmentId = typeof req.query.assignmentId === 'string' && uuid.safeParse(req.query.assignmentId).success
    ? req.query.assignmentId
    : null;

  const rows = await asSystem(async (db) => (await db.query<{
    id: string;
    assignment_id: string | null;
    enforce_blind: boolean | null;
    student_id: string;
    student_name: string | null;
    student_email: string;
    roll_number: string | null;
    team_label: string | null;
    kind: string;
    title: string;
    rubric_id: string | null;
    rubric_name: string | null;
    scores: unknown[];
    total_marks: string;
    awarded_marks: string;
    remarks: string | null;
    evaluator_name: string | null;
    status: string;
    created_at: string;
    updated_at: string;
  }>(
    `select sc.id, sc.assignment_id, p.enforce_blind, sc.student_id, stu.full_name as student_name, stu.email as student_email,
            m.roll_number, sc.team_label, sc.kind, sc.title, sc.rubric_id, r.name as rubric_name,
            sc.scores, sc.total_marks, sc.awarded_marks, sc.remarks, ev.full_name as evaluator_name,
            sc.status, sc.created_at, sc.updated_at
       from campus.scorecards sc
       join public.users stu on stu.id = sc.student_id
       left join campus.assignment_eval_policies p on p.assignment_id = sc.assignment_id and p.org_id = sc.org_id
       left join campus.org_memberships m on m.org_id = sc.org_id and m.user_id = sc.student_id
       left join campus.rubrics r on r.id = sc.rubric_id and r.org_id = sc.org_id
       left join public.users ev on ev.id = sc.evaluator_id
      where sc.org_id = $1
        and ($2::text is null or sc.kind = $2::text)
        and ($3::uuid is null or sc.assignment_id = $3::uuid)
      order by sc.updated_at desc
      limit 200`,
    [orgId, kind, assignmentId]
  )).rows);

  res.json(rows.map((r) => {
    const blind = Boolean(r.enforce_blind && r.assignment_id);
    const token = blind ? blindTokenOf(r.assignment_id!, r.id) : null;
    return {
      id: r.id,
      assignmentId: r.assignment_id,
      blinded: blind,
      ...(blind ? { blindToken: token } : { studentId: r.student_id, rollNumber: r.roll_number }),
      studentName: blind ? token : (r.student_name ?? r.student_email),
      teamLabel: blind ? null : r.team_label,
      kind: r.kind,
      title: r.title,
      rubricId: r.rubric_id,
      rubricName: r.rubric_name,
      scores: r.scores,
      totalMarks: Number(r.total_marks),
      awardedMarks: Number(r.awarded_marks),
      remarks: r.remarks,
      evaluatorName: r.evaluator_name,
      status: r.status,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  }));
});

const createScorecardSchema = z.object({
  assignmentId: uuid.nullable().optional(),
  studentId: uuid,
  teamLabel: z.string().trim().max(120).nullable().optional(),
  kind: z.enum(['project', 'practical', 'viva']),
  title: z.string().trim().min(1).max(180),
  rubricId: uuid.nullable().optional(),
  scores: z.array(rubricBreakdownItemSchema).max(50).default([]),
  totalMarks: z.number().finite().min(0).max(10000).optional(),
  awardedMarks: z.number().finite().min(0).max(10000).optional(),
  remarks: z.string().trim().max(4000).nullable().optional(),
  status: z.enum(['draft', 'submitted', 'approved']).default('draft'),
});

evaluationRouter.post('/scorecards', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, [...SCORE_WRITE_PERMS]);

  const body = createScorecardSchema.parse(req.body);
  const created = await asSystem(async (db) => {
    if (body.assignmentId) {
      const policy = await loadPolicy(db, orgId, body.assignmentId);
      assertNotLocked(policy);
    }

    let totalMarks = body.totalMarks ?? 0;
    let awardedMarks = body.awardedMarks ?? 0;
    let normalizedScores: unknown[] = body.scores;

    if (body.rubricId) {
      const criteria = await loadRubricCriteria(db, orgId, body.rubricId);
      const calc = calculateRubricTotal(criteria, body.scores);
      if (calc.errors.length > 0) throw badRequest(calc.errors.join(' '));
      totalMarks = calc.totalMarks;
      awardedMarks = body.scores.length > 0
        ? Math.min(totalMarks, calc.awardedMarks)
        : (body.awardedMarks !== undefined ? Math.min(totalMarks, round2(body.awardedMarks)) : calc.awardedMarks);
      normalizedScores = calc.normalized;
    }

    if (awardedMarks > totalMarks) {
      throw badRequest(`Awarded marks (${awardedMarks}) cannot exceed total marks (${totalMarks}).`);
    }

    const { rows } = await db.query<{ id: string; created_at: string }>(
      `insert into campus.scorecards
         (org_id, assignment_id, student_id, team_label, kind, title, rubric_id, scores,
          total_marks, awarded_marks, remarks, evaluator_id, status)
       values ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10, $11, $12, $13)
       returning id, created_at`,
      [
        orgId,
        body.assignmentId ?? null,
        body.studentId,
        body.teamLabel ?? null,
        body.kind,
        body.title,
        body.rubricId ?? null,
        JSON.stringify(normalizedScores),
        round2(totalMarks),
        round2(awardedMarks),
        body.remarks ?? null,
        userId,
        body.status,
      ]
    );
    return {
      id: rows[0].id,
      totalMarks: round2(totalMarks),
      awardedMarks: round2(awardedMarks),
      status: body.status,
      createdAt: rows[0].created_at,
    };
  });

  res.status(201).json(created);
});

const patchScorecardSchema = z.object({
  teamLabel: z.string().trim().max(120).nullable().optional(),
  title: z.string().trim().min(1).max(180).optional(),
  scores: z.array(rubricBreakdownItemSchema).max(50).optional(),
  totalMarks: z.number().finite().min(0).max(10000).optional(),
  awardedMarks: z.number().finite().min(0).max(10000).optional(),
  remarks: z.string().trim().max(4000).nullable().optional(),
  status: z.enum(['draft', 'submitted', 'approved']).optional(),
});

evaluationRouter.patch('/scorecards/:scorecardId', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const scorecardId = uuid.parse(req.params.scorecardId);
  await requireAnyPermission(userId, orgId, [...SCORE_WRITE_PERMS]);

  const body = patchScorecardSchema.parse(req.body);
  const updated = await asSystem(async (db) => {
    const cur = (await db.query<{
      id: string;
      assignment_id: string | null;
      team_label: string | null;
      title: string;
      rubric_id: string | null;
      scores: unknown[];
      total_marks: string;
      awarded_marks: string;
      remarks: string | null;
      status: string;
    }>(
      `select id, assignment_id, team_label, title, rubric_id, scores, total_marks, awarded_marks, remarks, status
         from campus.scorecards
        where id = $1 and org_id = $2`,
      [scorecardId, orgId]
    )).rows[0];
    if (!cur) throw notFound('Scorecard not found.');
    if (cur.status === 'locked') throw new HttpError(423, 'Scorecard is locked.');
    if (cur.assignment_id) {
      const policy = await loadPolicy(db, orgId, cur.assignment_id);
      assertNotLocked(policy);
    }

    let nextTotal = body.totalMarks ?? Number(cur.total_marks);
    let nextAwarded = body.awardedMarks ?? Number(cur.awarded_marks);
    let nextScores: unknown[] = body.scores ?? cur.scores;

    if (body.scores && cur.rubric_id) {
      const criteria = await loadRubricCriteria(db, orgId, cur.rubric_id);
      const calc = calculateRubricTotal(criteria, body.scores);
      if (calc.errors.length > 0) throw badRequest(calc.errors.join(' '));
      nextTotal = calc.totalMarks;
      nextAwarded = Math.min(nextTotal, calc.awardedMarks);
      nextScores = calc.normalized;
    }

    if (nextAwarded > nextTotal) {
      throw badRequest(`Awarded marks (${nextAwarded}) cannot exceed total marks (${nextTotal}).`);
    }

    const { rows } = await db.query<{
      id: string;
      total_marks: string;
      awarded_marks: string;
      status: string;
      updated_at: string;
    }>(
      `update campus.scorecards
          set team_label = $1, title = $2, scores = $3::jsonb, total_marks = $4,
              awarded_marks = $5, remarks = $6, status = $7
        where id = $8 and org_id = $9
        returning id, total_marks, awarded_marks, status, updated_at`,
      [
        body.teamLabel !== undefined ? body.teamLabel : cur.team_label,
        body.title ?? cur.title,
        JSON.stringify(nextScores),
        round2(nextTotal),
        round2(nextAwarded),
        body.remarks !== undefined ? body.remarks : cur.remarks,
        body.status ?? cur.status,
        scorecardId,
        orgId,
      ]
    );
    return rows[0];
  });

  res.json({
    id: updated.id,
    totalMarks: Number(updated.total_marks),
    awardedMarks: Number(updated.awarded_marks),
    status: updated.status,
    updatedAt: updated.updated_at,
  });
});

// ── 10. Static Code Complexity Estimator (Heuristic, Zero Eval) ─────────────
evaluationRouter.post('/code-complexity', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, [...STAFF_READ_PERMS]);

  const body = z.object({
    code: z.string().max(150_000),
    language: z.string().trim().max(40).default('javascript'),
  }).parse(req.body);

  res.json(estimateCodeComplexity(body.code, body.language));
});

// ── 11. Metadata Rule Validators (H1.11 SQL & H1.12 File — No Sandbox/Storage) ──
evaluationRouter.post('/validate-submission-meta', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, [...STAFF_READ_PERMS]);

  const body = z.discriminatedUnion('kind', [
    z.object({
      kind: z.literal('sql'),
      meta: z.object({
        dialect: z.string().optional(),
        queryText: z.string().max(50_000).optional(),
        columns: z.array(z.string()).optional(),
        rowCount: z.number().finite().nullable().optional(),
      }),
      rule: z.object({
        allowedDialects: z.array(z.string()).optional(),
        requiredKeywords: z.array(z.string()).optional(),
        forbiddenKeywords: z.array(z.string()).optional(),
        expectedColumns: z.array(z.string()).optional(),
        expectedRowCount: z.number().finite().optional(),
        maxQueryLength: z.number().int().positive().optional(),
      }).optional(),
    }),
    z.object({
      kind: z.literal('file_upload'),
      meta: z.object({
        name: z.string().max(255).optional(),
        mimeType: z.string().max(255).optional(),
        sizeBytes: z.number().finite().optional(),
      }),
      rule: z.object({
        allowedExtensions: z.array(z.string()).optional(),
        allowedMimeTypes: z.array(z.string()).optional(),
        maxSizeBytes: z.number().int().nonnegative().optional(),
        minSizeBytes: z.number().int().nonnegative().optional(),
      }).optional(),
    }),
  ]).parse(req.body);

  if (body.kind === 'sql') {
    return res.json(validateSqlMetadata(body.meta, body.rule));
  }
  return res.json(validateFileMetadata(body.meta, body.rule));
});
