import { Router, Response } from 'express';
import { z } from 'zod';
import {
  AnswerState,
  assessRisk,
  QuestionType,
  scoreAttempt,
  ScoringQuestion,
  toCsv,
} from '@repo/assessment-core';
import {
  averageResponseTime,
  computeCiaTotal,
  computeCoAttainment,
  cronbachAlpha,
  difficultyIndex,
  discriminationIndex,
  distractorAnalysis,
  facilityIndex,
  kr20,
  omissionRate,
  pearsonCorrelation,
  pointBiserialCorrelation,
  roundStat,
} from '@repo/assessment-core/dist/psychometricsV2';
import { userOf } from '../auth';
import { asSystem, asUser, Db } from '../db';
import { badRequest, notFound } from '../errors';
import { hasPermission, requireAnyPermission, requirePermission } from '../permissions';
import { logExport } from '../services/audit';

// W11 — Deep Analytics, Psychometrics (over S1 immutable test_attempt_questions),
// Lifetime Question Bank Stats, Weak Students & Remedial Scheduling, CO/PO Attainment,
// CIA Totals, Institution Comparisons, Faculty Activity, Centre Performance & Accreditation Export.

export const analyticsV2Router = Router({ mergeParams: true });

const uuid = z.string().uuid();
const orgIdOf = (req: { params: Record<string, string> }) => uuid.parse(req.params.orgId);

function sendCsv(res: Response, name: string, headers: readonly string[], rows: ReadonlyArray<ReadonlyArray<unknown>>) {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${name.replace(/[^a-z0-9-]+/gi, '_').slice(0, 80)}.csv"`);
  res.send('\uFEFF' + toCsv(headers, rows));
}

const VALID_QUESTION_TYPES = new Set<string>(['mcq', 'msq', 'nat', 'coding', 'tf', 'fib', 'descriptive']);

function toScoringType(t: string): QuestionType {
  return VALID_QUESTION_TYPES.has(t) ? (t as QuestionType) : 'descriptive';
}

const numOrNull = (v: string | number | null | undefined): number | null => {
  if (v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

interface AttemptRow {
  id: string;
  user_id: string;
  assignment_id: string;
  status: string;
  score: string | null;
  total_marks: string;
  started_at: string | null;
  submitted_at: string | null;
  answers: AnswerState[] | null;
}

interface SnapshotRow {
  attempt_id: string;
  question_id: string;
  sort_order: number;
  section_name: string | null;
  question_type: string;
  body: string;
  options: Array<{ id: string; text?: string }> | null;
  correct_options: string[] | null;
  nat_answer: string | null;
  nat_tolerance: string | null;
  marks: string;
  negative_marks: string | null;
  text_answers: string[] | null;
  tags: string[] | null;
  topic: string | null;
}

const pctOf = (score: string | number | null, total: string | number): number => {
  const s = Number(score ?? 0);
  const t = Number(total ?? 0);
  return t > 0 && Number.isFinite(s) && Number.isFinite(t) ? Math.round((1000 * s) / t) / 10 : 0;
};

function bestCompletedByStudent(attempts: AttemptRow[]): AttemptRow[] {
  const map = new Map<string, AttemptRow>();
  for (const a of attempts) {
    if (a.status !== 'completed') continue;
    const prev = map.get(a.user_id);
    if (!prev || Number(a.score ?? 0) > Number(prev.score ?? 0)) {
      map.set(a.user_id, a);
    }
  }
  return [...map.values()];
}

function medianOf(sortedValues: number[]): number | null {
  const n = sortedValues.length;
  if (n === 0) return null;
  const mid = Math.floor(n / 2);
  return n % 2 === 1 ? sortedValues[mid] : roundStat((sortedValues[mid - 1] + sortedValues[mid]) / 2, 2);
}

async function fetchUserProfiles(userIds: string[], orgId: string) {
  if (userIds.length === 0) return new Map<string, { name: string | null; email: string; rollNumber: string | null }>();
  return asSystem(async (db) => {
    const rows = (
      await db.query<{ id: string; full_name: string | null; email: string; roll_number: string | null }>(
        `select u.id, u.full_name, u.email, m.roll_number
           from public.users u
           left join campus.org_memberships m on m.user_id = u.id and m.org_id = $2
          where u.id = any($1::uuid[])`,
        [userIds, orgId],
      )
    ).rows;
    return new Map(rows.map((r) => [r.id, { name: r.full_name, email: r.email, rollNumber: r.roll_number }]));
  });
}

function toScoringQuestion(s: SnapshotRow): ScoringQuestion {
  return {
    id: s.question_id,
    question_type: toScoringType(s.question_type),
    correct_options: s.correct_options,
    nat_answer: numOrNull(s.nat_answer),
    nat_tolerance: Number(s.nat_tolerance ?? 0),
    marks: Number(s.marks),
    negative_marks: Number(s.negative_marks ?? 0),
    text_answers: s.text_answers,
  };
}

/**
 * Loads finalized evaluation score overrides (latest pass average per attempt_id + question_id)
 * from campus.evaluation_scores so CO attainment and psychometrics respect human grading.
 */
async function loadEvalOverrides(orgId: string, attemptIds: string[]): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  if (attemptIds.length === 0) return map;
  const rows = await asSystem(async (db) =>
    (
      await db.query<{ attempt_id: string; question_id: string; avg_marks: string }>(
        `select attempt_id, question_id, avg(marks)::numeric(10,4) as avg_marks
           from campus.evaluation_scores
          where org_id = $1
            and attempt_id = any($2::uuid[])
            and status in ('submitted', 'moderated', 'approved', 'locked')
          group by attempt_id, question_id`,
        [orgId, attemptIds],
      )
    ).rows,
  );
  for (const r of rows) {
    map.set(`${r.attempt_id}:${r.question_id}`, Number(r.avg_marks));
  }
  return map;
}

// ── 0. Selector options for Analytics Hub UI ─────────────────────────────────
analyticsV2Router.get('/options', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requirePermission(userId, orgId, 'reports.view');

  const data = await asUser(userId, async (db) => {
    const [subjects, academicYears, semesters, departments, batches, assignments, centres, students] = await Promise.all([
      db.query<{ id: string; code: string; name: string; department_id: string | null }>(
        `select id, code, name, department_id from campus.subjects where org_id = $1 order by code`,
        [orgId],
      ),
      db.query<{ id: string; name: string; is_current: boolean }>(
        `select id, name, is_current from campus.academic_years where org_id = $1 order by starts_on desc`,
        [orgId],
      ),
      db.query<{ id: string; label: string; number: number; academic_year_id: string }>(
        `select id, label, number, academic_year_id from campus.semesters where org_id = $1 order by starts_on desc, number`,
        [orgId],
      ),
      db.query<{ id: string; name: string; code: string }>(
        `select id, name, code from campus.departments where org_id = $1 order by name`,
        [orgId],
      ),
      db.query<{ id: string; name: string; department_id: string | null }>(
        `select id, name, department_id from campus.batches where org_id = $1 order by name`,
        [orgId],
      ),
      db.query<{ id: string; title: string; subject_id: string | null; batch_id: string | null; status: string; closes_at: string | null }>(
        `select id, title, subject_id, batch_id, status, closes_at
           from campus.assignments where org_id = $1 order by created_at desc limit 200`,
        [orgId],
      ),
      db.query<{ id: string; name: string; code: string }>(
        `select id, name, code from campus.exam_centres where org_id = $1 order by name`,
        [orgId],
      ),
      db.query<{ user_id: string; roll_number: string | null; department_id: string | null }>(
        `select user_id, roll_number, department_id
           from campus.org_memberships
          where org_id = $1 and role = 'student' and status = 'active'
          order by roll_number nulls last limit 500`,
        [orgId],
      ),
    ]);
    return {
      subjects: subjects.rows,
      academicYears: academicYears.rows,
      semesters: semesters.rows,
      departments: departments.rows,
      batches: batches.rows,
      assignments: assignments.rows,
      centres: centres.rows,
      students: students.rows,
    };
  });

  const profiles = await fetchUserProfiles(data.students.map((s) => s.user_id), orgId);
  res.json({
    subjects: data.subjects.map((s) => ({ id: s.id, code: s.code, name: s.name, departmentId: s.department_id })),
    academicYears: data.academicYears.map((y) => ({ id: y.id, name: y.name, isCurrent: y.is_current })),
    semesters: data.semesters.map((s) => ({ id: s.id, label: s.label, number: s.number, academicYearId: s.academic_year_id })),
    departments: data.departments,
    batches: data.batches.map((b) => ({ id: b.id, name: b.name, departmentId: b.department_id })),
    assignments: data.assignments.map((a) => ({
      id: a.id,
      title: a.title,
      subjectId: a.subject_id,
      batchId: a.batch_id,
      status: a.status,
      closesAt: a.closes_at,
    })),
    centres: data.centres,
    students: data.students.map((s) => {
      const p = profiles.get(s.user_id);
      return {
        id: s.user_id,
        rollNumber: s.roll_number,
        name: p?.name ?? p?.email ?? s.user_id,
        email: p?.email ?? null,
        departmentId: s.department_id,
      };
    }),
  });
});

// ── 1. Student Deep Analytics ────────────────────────────────────────────────
analyticsV2Router.get('/students/:studentId/deep', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const studentId = uuid.parse(req.params.studentId);
  await requirePermission(userId, orgId, 'reports.view');

  const base = await asUser(userId, async (db) => {
    const member = (
      await db.query<{
        roll_number: string | null;
        department: string | null;
        cgpa: string | null;
        active_backlogs: number | null;
      }>(
        `select m.roll_number, d.name as department, m.cgpa, m.active_backlogs
           from campus.org_memberships m
           left join campus.departments d on d.id = m.department_id
          where m.org_id = $1 and m.user_id = $2 and m.role = 'student'`,
        [orgId, studentId],
      )
    ).rows[0];
    if (!member) return null;

    const assignments = (
      await db.query<{
        id: string;
        title: string;
        subject_id: string | null;
        subject_name: string | null;
        subject_code: string | null;
        closes_at: string;
      }>(
        `select a.id, a.title, a.subject_id, s.name as subject_name, s.code as subject_code, a.closes_at
           from campus.assignments a
           left join campus.subjects s on s.id = a.subject_id
          where a.org_id = $1 and a.status = 'published'
            and exists (select 1 from campus.assignment_students(a.id) st where st.user_id = $2)
          order by a.closes_at asc`,
        [orgId, studentId],
      )
    ).rows;

    const assignIds = assignments.map((a) => a.id);
    const [attempts, attendance, incidents, driveRegs, canSeeRecords] = await Promise.all([
      assignIds.length === 0
        ? Promise.resolve({ rows: [] as AttemptRow[] })
        : db.query<AttemptRow>(
            `select id, user_id, assignment_id, status, score, total_marks, started_at, submitted_at, answers
               from public.test_attempts
              where org_id = $1 and user_id = $2 and assignment_id = any($3::uuid[]) and status = 'completed'
              order by submitted_at asc nulls last`,
            [orgId, studentId, assignIds],
          ),
      assignIds.length === 0
        ? Promise.resolve({ rows: [] as Array<{ assignment_id: string; status: string }> })
        : db.query<{ assignment_id: string; status: string }>(
            `select assignment_id, status
               from campus.exam_attendance
              where org_id = $1 and user_id = $2 and assignment_id = any($3::uuid[])`,
            [orgId, studentId, assignIds],
          ),
      db.query<{ cnt: number }>(
        `select count(*)::int as cnt from campus.incidents
          where org_id = $1 and student_id = $2 and review_status = 'confirmed_violation'`,
        [orgId, studentId],
      ),
      db.query<{ cnt: number; selected: number }>(
        `select count(*)::int as cnt,
                count(*) filter (where status in ('shortlisted', 'selected', 'offered'))::int as selected
           from campus.drive_registrations
          where org_id = $1 and user_id = $2`,
        [orgId, studentId],
      ),
      hasPermission(db, orgId, 'records.view'),
    ]);

    return {
      member,
      assignments,
      attempts: attempts.rows,
      attendance: attendance.rows,
      confirmedViolations: incidents.rows[0]?.cnt ?? 0,
      drives: driveRegs.rows[0] ?? { cnt: 0, selected: 0 },
      canSeeRecords,
    };
  });

  if (!base) throw notFound('Student not found in this college.');

  const bestByAssignment = new Map<string, AttemptRow>();
  for (const a of base.attempts) {
    const prev = bestByAssignment.get(a.assignment_id);
    if (!prev || Number(a.score ?? 0) > Number(prev.score ?? 0)) {
      bestByAssignment.set(a.assignment_id, a);
    }
  }
  const bestAttemptIds = [...bestByAssignment.values()].map((a) => a.id);

  // Pull immutable S1 snapshots + coding practice stats + latest placement readiness snapshot.
  const [snapshots, evalOverrides, codingStats, readiness, profileMap] = await Promise.all([
    bestAttemptIds.length === 0
      ? Promise.resolve([] as SnapshotRow[])
      : asSystem(async (db) =>
          (
            await db.query<SnapshotRow>(
              `select attempt_id, question_id, sort_order, section_name, question_type, body,
                      options, correct_options, nat_answer, nat_tolerance, marks, negative_marks,
                      text_answers, tags, topic
                 from public.test_attempt_questions
                where attempt_id = any($1::uuid[])
                order by sort_order`,
              [bestAttemptIds],
            )
          ).rows,
        ),
    loadEvalOverrides(orgId, bestAttemptIds),
    asSystem(async (db) =>
      (
        await db.query<{ total: number; accepted: number; avg_pass_ratio: string | null }>(
          `select count(*)::int as total,
                  count(*) filter (where lower(verdict) in ('accepted', 'ac', 'passed'))::int as accepted,
                  avg(case when total > 0 then (passed::numeric / total) else null end)::numeric(6,4) as avg_pass_ratio
             from public.problem_submissions
            where user_id = $1`,
          [studentId],
        )
      ).rows[0],
    ),
    asSystem(async (db) =>
      (
        await db.query<{ day: string; score: number; parts: Record<string, unknown> }>(
          `select day::text as day, score::int as score, parts
             from public.readiness_snapshots
            where user_id = $1
            order by day desc limit 1`,
          [studentId],
        )
      ).rows[0] ?? null,
    ),
    fetchUserProfiles([studentId], orgId),
  ]);

  const snapsByAttempt = new Map<string, SnapshotRow[]>();
  for (const s of snapshots) {
    const arr = snapsByAttempt.get(s.attempt_id);
    if (arr) arr.push(s);
    else snapsByAttempt.set(s.attempt_id, [s]);
  }

  let totalItems = 0;
  let attemptedItems = 0;
  let correctItems = 0;
  const completionSeconds: number[] = [];
  const topicAgg = new Map<string, { earned: number; possible: number; items: number }>();
  const subjectAgg = new Map<string, { subjectId: string | null; name: string; earned: number; possible: number; tests: number }>();
  const attendanceMap = new Map(base.attendance.map((r) => [r.assignment_id, r.status]));
  const presentStatuses = new Set(['present', 'checked_in', 'late']);
  const attScorePairs: Array<{ x: number; y: number }> = [];
  const trend: Array<{ assignmentId: string; title: string; closesAt: string; percent: number | null; attendanceStatus: string | null; completionMinutes: number | null }> = [];
  const riskScores: Array<number | null> = [];

  for (const asn of base.assignments) {
    const att = bestByAssignment.get(asn.id);
    const attStatus = attendanceMap.get(asn.id) ?? null;
    const isClosed = new Date(asn.closes_at) <= new Date();
    const scorePct = att ? pctOf(att.score, att.total_marks) : null;
    if (isClosed) riskScores.push(scorePct);

    let compMinutes: number | null = null;
    if (att?.started_at && att.submitted_at) {
      const secs = (new Date(att.submitted_at).getTime() - new Date(att.started_at).getTime()) / 1000;
      if (secs >= 0 && Number.isFinite(secs)) {
        completionSeconds.push(secs);
        compMinutes = roundStat(secs / 60, 1);
      }
    }

    trend.push({
      assignmentId: asn.id,
      title: asn.title,
      closesAt: asn.closes_at,
      percent: scorePct,
      attendanceStatus: attStatus,
      completionMinutes: compMinutes,
    });

    if (attStatus && scorePct !== null) {
      attScorePairs.push({ x: presentStatuses.has(attStatus) ? 1 : 0, y: scorePct });
    }

    if (att) {
      const subjKey = asn.subject_id ?? 'unassigned';
      const subj = subjectAgg.get(subjKey) ?? {
        subjectId: asn.subject_id,
        name: asn.subject_name ? `${asn.subject_code ? `${asn.subject_code} · ` : ''}${asn.subject_name}` : 'Unassigned Subject',
        earned: 0,
        possible: 0,
        tests: 0,
      };
      subj.earned += Number(att.score ?? 0);
      subj.possible += Number(att.total_marks ?? 0);
      subj.tests += 1;
      subjectAgg.set(subjKey, subj);

      const attemptSnaps = snapsByAttempt.get(att.id) ?? [];
      if (attemptSnaps.length > 0) {
        const scoringQs = attemptSnaps.map(toScoringQuestion);
        const scored = scoreAttempt(scoringQs, att.answers ?? []);
        for (const r of scored.perQuestion) {
          const snap = attemptSnaps.find((q) => q.question_id === r.questionId)!;
          const override = evalOverrides.get(`${att.id}:${r.questionId}`);
          const marks = override !== undefined ? override : r.marksAwarded;
          const maxM = Number(snap.marks);
          totalItems++;
          if (r.attempted || override !== undefined) attemptedItems++;
          if (r.isCorrect === true || (override !== undefined && maxM > 0 && override >= maxM)) correctItems++;

          const labels = [...new Set([...(snap.tags ?? []), ...(snap.topic ? [snap.topic.toLowerCase()] : [])])];
          for (const tag of labels) {
            const agg = topicAgg.get(tag) ?? { earned: 0, possible: 0, items: 0 };
            agg.earned += Math.max(0, marks);
            agg.possible += maxM;
            agg.items += 1;
            topicAgg.set(tag, agg);
          }
        }
      }
    }
  }

  const subjects = [...subjectAgg.values()].map((s) => ({
    subjectId: s.subjectId,
    subjectName: s.name,
    testsTaken: s.tests,
    percent: s.possible > 0 ? roundStat((100 * s.earned) / s.possible, 1) : null,
  })).sort((a, b) => (a.percent ?? 0) - (b.percent ?? 0));

  const topics = [...topicAgg.entries()].map(([topic, v]) => ({
    topic,
    items: v.items,
    percent: v.possible > 0 ? roundStat((100 * v.earned) / v.possible, 1) : null,
  })).sort((a, b) => (b.percent ?? 0) - (a.percent ?? 0));

  const strengths = topics.filter((t) => (t.percent ?? 0) >= 70).slice(0, 5);
  const weaknesses = [...topics].reverse().filter((t) => t.percent !== null && t.percent < 55).slice(0, 5);

  const takenPercents = trend.map((t) => t.percent).filter((p): p is number => p !== null);
  let improvementDelta: number | null = null;
  if (takenPercents.length >= 2) {
    improvementDelta = roundStat(takenPercents[takenPercents.length - 1] - takenPercents[0], 1);
  }

  const attendanceRecorded = base.attendance.length;
  const attendancePresent = base.attendance.filter((a) => presentStatuses.has(a.status)).length;
  const attendanceRate = attendanceRecorded > 0 ? roundStat((100 * attendancePresent) / attendanceRecorded, 1) : null;
  const attendanceScoreCorrelation = pearsonCorrelation(attScorePairs);

  const timeStats = averageResponseTime(completionSeconds);
  const profile = profileMap.get(studentId);
  const risk = assessRisk({
    scores: riskScores,
    overdueCourses: 0,
    malpractice: base.confirmedViolations > 0,
  });

  res.json({
    student: {
      userId: studentId,
      name: profile?.name ?? null,
      email: profile?.email ?? null,
      rollNumber: base.member.roll_number,
      department: base.member.department,
      ...(base.canSeeRecords ? { cgpa: numOrNull(base.member.cgpa), backlogs: base.member.active_backlogs } : {}),
    },
    accuracy: attemptedItems > 0 ? roundStat((100 * correctItems) / attemptedItems, 1) : null,
    attemptRate: totalItems > 0 ? roundStat((100 * attemptedItems) / totalItems, 1) : null,
    completionTime: {
      attemptsMeasured: timeStats.count,
      averageMinutes: timeStats.mean !== null ? roundStat(timeStats.mean / 60, 1) : null,
      medianMinutes: timeStats.median !== null ? roundStat(timeStats.median / 60, 1) : null,
    },
    improvementDelta,
    trend,
    subjects,
    topics,
    strengths,
    weaknesses,
    coding: {
      submissions: codingStats?.total ?? 0,
      accepted: codingStats?.accepted ?? 0,
      successRate: codingStats && codingStats.total > 0 ? roundStat((100 * codingStats.accepted) / codingStats.total, 1) : null,
      averageTestPassRate: codingStats?.avg_pass_ratio ? roundStat(Number(codingStats.avg_pass_ratio) * 100, 1) : null,
    },
    attendance: {
      recorded: attendanceRecorded,
      present: attendancePresent,
      ratePercent: attendanceRate,
      scoreCorrelation: attendanceScoreCorrelation,
    },
    risk,
    placementReadiness: {
      readinessScore: readiness?.score ?? null,
      readinessDate: readiness?.day ?? null,
      parts: readiness?.parts ?? null,
      drivesRegistered: base.drives.cnt,
      drivesProgressed: base.drives.selected,
      href: `/orgs/${orgId}/placements`,
    },
  });
});

// ── 2. Faculty & Exam Psychometrics (S1 immutable snapshots) ─────────────────
analyticsV2Router.get('/assignments/:assignmentId/psychometrics', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const assignmentId = uuid.parse(req.params.assignmentId);
  await requirePermission(userId, orgId, 'reports.view');

  const data = await asUser(userId, async (db) => {
    const assignment = (
      await db.query<{ id: string; title: string; subject_id: string | null; batch_name: string | null; test_id: string }>(
        `select a.id, a.title, a.subject_id, b.name as batch_name, a.test_id
           from campus.assignments a
           left join campus.batches b on b.id = a.batch_id
          where a.id = $1 and a.org_id = $2`,
        [assignmentId, orgId],
      )
    ).rows[0];
    if (!assignment) return null;

    const attempts = (
      await db.query<AttemptRow>(
        `select id, user_id, assignment_id, status, score, total_marks, started_at, submitted_at, answers
           from public.test_attempts
          where org_id = $1 and assignment_id = $2 and status = 'completed'`,
        [orgId, assignmentId],
      )
    ).rows;

    const assignedCount = (
      await db.query<{ n: number }>(`select count(*)::int as n from campus.assignment_students($1)`, [assignmentId])
    ).rows[0]?.n ?? 0;

    return { assignment, attempts, assignedCount };
  });

  if (!data) throw notFound('Assignment not found in this college.');

  const best = bestCompletedByStudent(data.attempts);
  const attemptIds = best.map((a) => a.id);

  // Read S1 immutable snapshots, per-question response timings, eval overrides, and turnaround metrics.
  const [snapshots, timings, evalOverrides, turnaroundRows] = await Promise.all([
    attemptIds.length === 0
      ? Promise.resolve([] as SnapshotRow[])
      : asSystem(async (db) =>
          (
            await db.query<SnapshotRow>(
              `select attempt_id, question_id, sort_order, section_name, question_type, body,
                      options, correct_options, nat_answer, nat_tolerance, marks, negative_marks,
                      text_answers, tags, topic
                 from public.test_attempt_questions
                where attempt_id = any($1::uuid[])
                order by sort_order`,
              [attemptIds],
            )
          ).rows,
        ),
    attemptIds.length === 0
      ? Promise.resolve([] as Array<{ attempt_id: string; question_id: string; elapsed_seconds: string }>)
      : asSystem(async (db) =>
          (
            await db.query<{ attempt_id: string; question_id: string; elapsed_seconds: string }>(
              `select attempt_id, question_id, elapsed_seconds
                 from campus.question_response_timings
                where org_id = $1 and attempt_id = any($2::uuid[])`,
              [orgId, attemptIds],
            )
          ).rows,
        ),
    loadEvalOverrides(orgId, attemptIds),
    asSystem(async (db) =>
      (
        await db.query<{ hours: string }>(
          `select extract(epoch from (ea.submitted_at - ta.submitted_at)) / 3600.0 as hours
             from campus.evaluator_assignments ea
             join public.test_attempts ta on ta.id = ea.attempt_id
            where ea.org_id = $1
              and ea.assignment_id = $2
              and ea.submitted_at is not null
              and ta.submitted_at is not null
              and ea.submitted_at >= ta.submitted_at`,
          [orgId, assignmentId],
        )
      ).rows,
    ),
  ]);

  const snapsByAttempt = new Map<string, SnapshotRow[]>();
  const metaByQuestion = new Map<string, SnapshotRow>();
  for (const s of snapshots) {
    const arr = snapsByAttempt.get(s.attempt_id);
    if (arr) arr.push(s);
    else snapsByAttempt.set(s.attempt_id, [s]);
    if (!metaByQuestion.has(s.question_id)) metaByQuestion.set(s.question_id, s);
  }

  const timingsByQuestion = new Map<string, number[]>();
  for (const t of timings) {
    const sec = Number(t.elapsed_seconds);
    if (!Number.isFinite(sec) || sec < 0) continue;
    const arr = timingsByQuestion.get(t.question_id);
    if (arr) arr.push(sec);
    else timingsByQuestion.set(t.question_id, [sec]);
  }

  const itemAccum = new Map<string, {
    dealt: number;
    attempted: number;
    correct: number;
    totalMarksEarned: number;
    maxMarks: number;
    discRecords: Array<{ score: number; totalPercent: number; maxScore: number }>;
    pbRecords: Array<{ itemScore: number; totalScore: number }>;
    distractorResponses: Array<{ selectedOptionIds: string[]; totalPercent: number }>;
  }>();

  const attemptPercents = best.map((a) => pctOf(a.score, a.total_marks)).sort((x, y) => x - y);
  const allQuestionIds = [...metaByQuestion.keys()];
  const binaryMatrix: number[][] = [];
  const continuousMatrix: number[][] = [];
  const commonBinaryQuestions = allQuestionIds.filter((qId) => {
    const m = metaByQuestion.get(qId)!;
    return m.question_type === 'mcq' || m.question_type === 'tf' || m.question_type === 'nat';
  });

  // Track complete-case matrices for KR-20 and Cronbach's alpha.
  for (const att of best) {
    const snapList = snapsByAttempt.get(att.id) ?? [];
    if (snapList.length === 0) continue;
    const totalPct = pctOf(att.score, att.total_marks);
    const totalRaw = Number(att.score ?? 0);
    const scored = scoreAttempt(snapList.map(toScoringQuestion), att.answers ?? []);
    const answersByQ = new Map((att.answers ?? []).map((ans) => [ans.question_id, ans]));
    const scoreByQ = new Map<string, { marks: number; binary: number }>();

    for (const r of scored.perQuestion) {
      const snap = metaByQuestion.get(r.questionId)!;
      const maxM = Number(snap.marks);
      const override = evalOverrides.get(`${att.id}:${r.questionId}`);
      const earned = override !== undefined ? override : r.marksAwarded;
      const isCorrect = r.isCorrect === true || (override !== undefined && maxM > 0 && override >= maxM);
      scoreByQ.set(r.questionId, { marks: earned, binary: isCorrect ? 1 : 0 });

      const acc = itemAccum.get(r.questionId) ?? {
        dealt: 0,
        attempted: 0,
        correct: 0,
        totalMarksEarned: 0,
        maxMarks: maxM,
        discRecords: [],
        pbRecords: [],
        distractorResponses: [],
      };
      acc.dealt += 1;
      if (r.attempted || override !== undefined) acc.attempted += 1;
      if (isCorrect) acc.correct += 1;
      acc.totalMarksEarned += earned;
      acc.discRecords.push({ score: Math.max(0, earned), totalPercent: totalPct, maxScore: maxM > 0 ? maxM : 1 });
      acc.pbRecords.push({ itemScore: earned, totalScore: totalRaw - earned });
      if (snap.options && snap.options.length > 0) {
        acc.distractorResponses.push({
          selectedOptionIds: answersByQ.get(r.questionId)?.selected_options ?? [],
          totalPercent: totalPct,
        });
      }
      itemAccum.set(r.questionId, acc);
    }

    if (commonBinaryQuestions.length >= 2 && commonBinaryQuestions.every((qId) => scoreByQ.has(qId))) {
      binaryMatrix.push(commonBinaryQuestions.map((qId) => scoreByQ.get(qId)!.binary));
    }
    if (allQuestionIds.length >= 2 && allQuestionIds.every((qId) => scoreByQ.has(qId))) {
      continuousMatrix.push(allQuestionIds.map((qId) => scoreByQ.get(qId)!.marks));
    }
  }

  const questions = allQuestionIds.map((qId) => {
    const meta = metaByQuestion.get(qId)!;
    const acc = itemAccum.get(qId)!;
    const avgMarks = acc.dealt > 0 ? roundStat(acc.totalMarksEarned / acc.dealt, 2) : null;
    const diff = difficultyIndex(acc.correct, acc.dealt);
    const fac = avgMarks !== null ? facilityIndex(avgMarks, acc.maxMarks) : null;
    const disc = discriminationIndex(acc.discRecords);
    const rPb = pointBiserialCorrelation(acc.pbRecords);
    const omit = omissionRate(acc.attempted, acc.dealt);
    const timeStats = averageResponseTime(timingsByQuestion.get(qId) ?? []);
    const distractors = meta.options && meta.options.length > 0
      ? distractorAnalysis(
          meta.options.map((o) => ({ id: o.id, isCorrect: (meta.correct_options ?? []).includes(o.id) })),
          acc.distractorResponses,
        )
      : [];

    const flag = diff === null ? null
      : disc !== null && disc < 0 ? 'Negative discrimination — check answer key or wording.'
      : diff < 0.2 ? 'Very difficult (< 20% correct) — review question or re-teach topic.'
      : diff > 0.9 ? 'Very easy (> 90% correct).'
      : disc !== null && disc < 0.1 ? 'Low discrimination — does not separate strong vs weak candidates.'
      : null;

    return {
      questionId: qId,
      sortOrder: meta.sort_order,
      type: meta.question_type,
      body: meta.body.slice(0, 280),
      section: meta.section_name,
      topic: meta.topic,
      tags: meta.tags ?? [],
      marks: Number(meta.marks),
      dealt: acc.dealt,
      attempted: acc.attempted,
      correct: acc.correct,
      averageMarks: avgMarks,
      difficulty: diff,
      facility: fac,
      discrimination: disc,
      pointBiserial: rPb,
      omissionRate: omit,
      responseTime: timeStats,
      distractors,
      flag,
    };
  }).sort((a, b) => a.sortOrder - b.sortOrder);

  const turnaroundHours = turnaroundRows
    .map((r) => Number(r.hours))
    .filter((h) => Number.isFinite(h) && h >= 0)
    .sort((x, y) => x - y);

  res.json({
    assignment: {
      id: data.assignment.id,
      title: data.assignment.title,
      batch: data.assignment.batch_name,
      subjectId: data.assignment.subject_id,
    },
    snapshotSource: 'public.test_attempt_questions',
    summary: {
      assigned: data.assignedCount,
      submitted: best.length,
      highest: attemptPercents.at(-1) ?? null,
      lowest: attemptPercents[0] ?? null,
      average: attemptPercents.length > 0
        ? roundStat(attemptPercents.reduce((s, x) => s + x, 0) / attemptPercents.length, 2)
        : null,
      median: medianOf(attemptPercents),
      kr20: kr20(binaryMatrix),
      cronbachAlpha: cronbachAlpha(continuousMatrix),
      evalTurnaroundHours: {
        count: turnaroundHours.length,
        mean: turnaroundHours.length > 0
          ? roundStat(turnaroundHours.reduce((s, x) => s + x, 0) / turnaroundHours.length, 2)
          : null,
        median: medianOf(turnaroundHours),
      },
    },
    questions,
  });
});

// ── 3. Lifetime Question Bank Stats ──────────────────────────────────────────
analyticsV2Router.get('/question-bank-stats', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requirePermission(userId, orgId, 'reports.view');

  const query = z.object({
    subjectId: uuid.optional(),
    search: z.string().trim().max(100).optional(),
    limit: z.coerce.number().int().min(1).max(200).default(50),
  }).parse(req.query);

  const attempts = await asUser(userId, async (db) =>
    (
      await db.query<AttemptRow>(
        `select t.id, t.user_id, t.assignment_id, t.status, t.score, t.total_marks, t.started_at, t.submitted_at, t.answers
           from public.test_attempts t
           join campus.assignments a on a.id = t.assignment_id and a.org_id = t.org_id
          where t.org_id = $1
            and t.status = 'completed'
            and ($2::uuid is null or a.subject_id = $2)`,
        [orgId, query.subjectId ?? null],
      )
    ).rows,
  );

  const attemptIds = attempts.map((a) => a.id);
  const [snapshots, timings] = attemptIds.length === 0
    ? [[], []]
    : await Promise.all([
        asSystem(async (db) =>
          (
            await db.query<SnapshotRow>(
              `select attempt_id, question_id, sort_order, section_name, question_type, body,
                      options, correct_options, nat_answer, nat_tolerance, marks, negative_marks,
                      text_answers, tags, topic
                 from public.test_attempt_questions
                where attempt_id = any($1::uuid[])`,
              [attemptIds],
            )
          ).rows,
        ),
        asSystem(async (db) =>
          (
            await db.query<{ attempt_id: string; question_id: string; elapsed_seconds: string }>(
              `select attempt_id, question_id, elapsed_seconds
                 from campus.question_response_timings
                where org_id = $1 and attempt_id = any($2::uuid[])`,
              [orgId, attemptIds],
            )
          ).rows,
        ),
      ]);

  const attById = new Map(attempts.map((a) => [a.id, a]));
  const snapsByAttempt = new Map<string, SnapshotRow[]>();
  for (const s of snapshots) {
    const arr = snapsByAttempt.get(s.attempt_id);
    if (arr) arr.push(s);
    else snapsByAttempt.set(s.attempt_id, [s]);
  }
  const timeByQ = new Map<string, number[]>();
  for (const t of timings) {
    const v = Number(t.elapsed_seconds);
    if (!Number.isFinite(v) || v < 0) continue;
    const arr = timeByQ.get(t.question_id);
    if (arr) arr.push(v);
    else timeByQ.set(t.question_id, [v]);
  }

  const agg = new Map<string, {
    questionId: string;
    body: string;
    type: string;
    topic: string | null;
    marks: number;
    exams: Set<string>;
    dealt: number;
    attempted: number;
    correct: number;
    disc: Array<{ score: number; totalPercent: number; maxScore: number }>;
  }>();

  for (const [attId, snaps] of snapsByAttempt.entries()) {
    const att = attById.get(attId);
    if (!att) continue;
    const totalPct = pctOf(att.score, att.total_marks);
    const scored = scoreAttempt(snaps.map(toScoringQuestion), att.answers ?? []);
    for (const r of scored.perQuestion) {
      const snap = snaps.find((s) => s.question_id === r.questionId)!;
      const cur = agg.get(r.questionId) ?? {
        questionId: r.questionId,
        body: snap.body.slice(0, 200),
        type: snap.question_type,
        topic: snap.topic,
        marks: Number(snap.marks),
        exams: new Set<string>(),
        dealt: 0,
        attempted: 0,
        correct: 0,
        disc: [],
      };
      cur.exams.add(att.assignment_id);
      cur.dealt += 1;
      if (r.attempted) cur.attempted += 1;
      if (r.isCorrect) cur.correct += 1;
      cur.disc.push({ score: Math.max(0, r.marksAwarded), totalPercent: totalPct, maxScore: Number(snap.marks) || 1 });
      agg.set(r.questionId, cur);
    }
  }

  const search = query.search?.toLowerCase() ?? '';
  const rows = [...agg.values()]
    .filter((r) => !search || r.body.toLowerCase().includes(search) || (r.topic ?? '').toLowerCase().includes(search))
    .map((r) => {
      const tStats = averageResponseTime(timeByQ.get(r.questionId) ?? []);
      return {
        questionId: r.questionId,
        body: r.body,
        type: r.type,
        topic: r.topic,
        marks: r.marks,
        examsUsed: r.exams.size,
        dealt: r.dealt,
        attempted: r.attempted,
        correctPercent: r.dealt > 0 ? roundStat((100 * r.correct) / r.dealt, 1) : null,
        omissionRate: omissionRate(r.attempted, r.dealt),
        difficulty: difficultyIndex(r.correct, r.dealt),
        discrimination: discriminationIndex(r.disc),
        avgResponseSeconds: tStats.mean,
      };
    })
    .sort((a, b) => b.dealt - a.dealt)
    .slice(0, query.limit);

  res.json({ totalQuestionsTracked: agg.size, rows });
});

// ── 4. Weak Students & Remedial Scheduling ───────────────────────────────────
analyticsV2Router.get('/weak-students', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requirePermission(userId, orgId, 'reports.view');

  const q = z.object({
    threshold: z.coerce.number().min(10).max(95).default(50),
    subjectId: uuid.optional(),
    assignmentId: uuid.optional(),
    batchId: uuid.optional(),
    days: z.coerce.number().int().min(7).max(1095).default(180),
  }).parse(req.query);

  const since = new Date(Date.now() - q.days * 86_400_000);
  const data = await asUser(userId, async (db) => {
    const assignments = (
      await db.query<{ id: string; title: string; closes_at: string; subject_id: string | null }>(
        `select id, title, closes_at, subject_id
           from campus.assignments
          where org_id = $1 and status = 'published'
            and closes_at <= now() and closes_at >= $2
            and ($3::uuid is null or subject_id = $3)
            and ($4::uuid is null or id = $4)
            and ($5::uuid is null or batch_id = $5)
          order by closes_at`,
        [orgId, since, q.subjectId ?? null, q.assignmentId ?? null, q.batchId ?? null],
      )
    ).rows;

    const assignIds = assignments.map((a) => a.id);
    const [members, attempts, attendance, eligible] = await Promise.all([
      db.query<{ user_id: string; roll_number: string | null; department: string | null }>(
        `select m.user_id, m.roll_number, d.name as department
           from campus.org_memberships m
           left join campus.departments d on d.id = m.department_id
          where m.org_id = $1 and m.role = 'student' and m.status = 'active'
            and ($2::uuid is null or exists (select 1 from campus.batch_members bm where bm.batch_id = $2 and bm.user_id = m.user_id))`,
        [orgId, q.batchId ?? null],
      ),
      assignIds.length === 0
        ? Promise.resolve({ rows: [] as AttemptRow[] })
        : db.query<AttemptRow>(
            `select id, user_id, assignment_id, status, score, total_marks, started_at, submitted_at, '[]'::jsonb as answers
               from public.test_attempts
              where org_id = $1 and assignment_id = any($2::uuid[]) and status = 'completed'`,
            [orgId, assignIds],
          ),
      assignIds.length === 0
        ? Promise.resolve({ rows: [] as Array<{ user_id: string; assignment_id: string; status: string }> })
        : db.query<{ user_id: string; assignment_id: string; status: string }>(
            `select user_id, assignment_id, status
               from campus.exam_attendance
              where org_id = $1 and assignment_id = any($2::uuid[])`,
            [orgId, assignIds],
          ),
      assignIds.length === 0
        ? Promise.resolve({ rows: [] as Array<{ assignment_id: string; user_id: string }> })
        : db.query<{ assignment_id: string; user_id: string }>(
            `select a.id as assignment_id, st.user_id
               from campus.assignments a
               cross join lateral campus.assignment_students(a.id) st
              where a.id = any($1::uuid[]) and a.org_id = $2`,
            [assignIds, orgId],
          ),
    ]);
    return { assignments, members: members.rows, attempts: attempts.rows, attendance: attendance.rows, eligible: eligible.rows };
  });

  const profiles = await fetchUserProfiles(data.members.map((m) => m.user_id), orgId);
  const eligibleByStudent = new Map<string, Set<string>>();
  for (const row of data.eligible) {
    let set = eligibleByStudent.get(row.user_id);
    if (!set) {
      set = new Set<string>();
      eligibleByStudent.set(row.user_id, set);
    }
    set.add(row.assignment_id);
  }
  const presentStatuses = new Set(['present', 'checked_in', 'late']);

  const rows = data.members.map((m) => {
    const eligibleSet = eligibleByStudent.get(m.user_id) ?? new Set<string>();
    const eligibleAssignments = data.assignments.filter((asn) => eligibleSet.has(asn.id));
    if (eligibleAssignments.length === 0) return null;

    const myAttempts = data.attempts.filter((a) => a.user_id === m.user_id && eligibleSet.has(a.assignment_id));
    const bestByAsn = new Map<string, number>();
    for (const a of myAttempts) {
      const p = pctOf(a.score, a.total_marks);
      const prev = bestByAsn.get(a.assignment_id);
      if (prev === undefined || p > prev) bestByAsn.set(a.assignment_id, p);
    }
    const scores = eligibleAssignments.map((asn) => bestByAsn.get(asn.id) ?? null);
    const taken = scores.filter((s): s is number => s !== null);
    const avg = taken.length > 0 ? roundStat(taken.reduce((s, x) => s + x, 0) / taken.length, 1) : null;
    const missed = eligibleAssignments.length - taken.length;
    const myAtt = data.attendance.filter((r) => r.user_id === m.user_id && eligibleSet.has(r.assignment_id));
    const attRate = myAtt.length > 0
      ? roundStat((100 * myAtt.filter((r) => presentStatuses.has(r.status)).length) / myAtt.length, 1)
      : null;

    const risk = assessRisk({ scores, overdueCourses: 0, malpractice: false });
    const isWeak = (avg !== null && avg < q.threshold) || missed >= 2 || risk.level === 'high';
    if (!isWeak) return null;

    const p = profiles.get(m.user_id);
    return {
      userId: m.user_id,
      rollNumber: m.roll_number,
      name: p?.name ?? null,
      email: p?.email ?? null,
      department: m.department,
      examsConsidered: eligibleAssignments.length,
      taken: taken.length,
      missed,
      averagePercent: avg,
      attendanceRate: attRate,
      risk,
    };
  }).filter((r): r is NonNullable<typeof r> => r !== null)
    .sort((a, b) => (a.averagePercent ?? -1) - (b.averagePercent ?? -1));

  res.json({ threshold: q.threshold, count: rows.length, rows });
});

analyticsV2Router.get('/remedial-plans', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requirePermission(userId, orgId, 'reports.view');

  const rows = await asUser(userId, async (db) =>
    (
      await db.query<{
        id: string;
        title: string;
        subject_id: string | null;
        subject_code: string | null;
        subject_name: string | null;
        source_assignment_id: string | null;
        target_assignment_id: string | null;
        student_ids: string[];
        reason: string;
        scheduled_for: string | null;
        status: string;
        created_by: string | null;
        created_at: string;
      }>(
        `select r.id, r.title, r.subject_id, s.code as subject_code, s.name as subject_name,
                r.source_assignment_id, r.target_assignment_id, r.student_ids, r.reason,
                r.scheduled_for, r.status, r.created_by, r.created_at
           from campus.remedial_plans r
           left join campus.subjects s on s.id = r.subject_id
          where r.org_id = $1
          order by r.created_at desc`,
        [orgId],
      )
    ).rows,
  );

  res.json({
    plans: rows.map((r) => ({
      id: r.id,
      title: r.title,
      subjectId: r.subject_id,
      subjectCode: r.subject_code,
      subjectName: r.subject_name,
      sourceAssignmentId: r.source_assignment_id,
      targetAssignmentId: r.target_assignment_id,
      studentIds: r.student_ids ?? [],
      studentCount: (r.student_ids ?? []).length,
      reason: r.reason,
      scheduledFor: r.scheduled_for,
      status: r.status,
      createdBy: r.created_by,
      createdAt: r.created_at,
    })),
  });
});

const createRemedialBody = z.object({
  title: z.string().trim().min(1).max(160),
  subjectId: uuid.nullable().optional(),
  sourceAssignmentId: uuid.nullable().optional(),
  targetAssignmentId: uuid.nullable().optional(),
  studentIds: z.array(uuid).min(1).max(2000),
  reason: z.string().trim().max(1000).default(''),
  scheduledFor: z.string().datetime({ offset: true }).nullable().optional(),
  status: z.enum(['draft', 'scheduled', 'completed', 'cancelled']).optional(),
});

analyticsV2Router.post('/remedial-plans', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, ['assessments.create', 'assessments.grade', 'org.manage']);
  const body = createRemedialBody.parse(req.body);
  const uniqueStudents = [...new Set(body.studentIds)];
  const status = body.status ?? (body.scheduledFor ? 'scheduled' : 'draft');

  const row = await asUser(userId, async (db) =>
    (
      await db.query(
        `insert into campus.remedial_plans
          (org_id, title, subject_id, source_assignment_id, target_assignment_id, student_ids, reason, scheduled_for, status, created_by)
         values ($1, $2, $3, $4, $5, $6::uuid[], $7, $8, $9, $10)
         returning id, org_id as "orgId", title, subject_id as "subjectId", source_assignment_id as "sourceAssignmentId",
                   target_assignment_id as "targetAssignmentId", student_ids as "studentIds", reason,
                   scheduled_for as "scheduledFor", status, created_by as "createdBy", created_at as "createdAt"`,
        [
          orgId,
          body.title,
          body.subjectId ?? null,
          body.sourceAssignmentId ?? null,
          body.targetAssignmentId ?? null,
          uniqueStudents,
          body.reason,
          body.scheduledFor ?? null,
          status,
          userId,
        ],
      )
    ).rows[0],
  );
  res.status(201).json(row);
});

const patchRemedialBody = z.object({
  title: z.string().trim().min(1).max(160).optional(),
  targetAssignmentId: uuid.nullable().optional(),
  studentIds: z.array(uuid).max(2000).optional(),
  reason: z.string().trim().max(1000).optional(),
  scheduledFor: z.string().datetime({ offset: true }).nullable().optional(),
  status: z.enum(['draft', 'scheduled', 'completed', 'cancelled']).optional(),
});

analyticsV2Router.patch('/remedial-plans/:planId', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const planId = uuid.parse(req.params.planId);
  await requireAnyPermission(userId, orgId, ['assessments.create', 'assessments.grade', 'org.manage']);
  const body = patchRemedialBody.parse(req.body);

  const row = await asUser(userId, async (db) => {
    const sets: string[] = [];
    const params: unknown[] = [orgId, planId];
    const add = (col: string, val: unknown, cast = '') => {
      params.push(val);
      sets.push(`${col} = $${params.length}${cast}`);
    };
    if (body.title !== undefined) add('title', body.title);
    if (body.targetAssignmentId !== undefined) add('target_assignment_id', body.targetAssignmentId);
    if (body.studentIds !== undefined) add('student_ids', [...new Set(body.studentIds)], '::uuid[]');
    if (body.reason !== undefined) add('reason', body.reason);
    if (body.scheduledFor !== undefined) add('scheduled_for', body.scheduledFor);
    if (body.status !== undefined) add('status', body.status);
    if (sets.length === 0) throw badRequest('No fields provided to update.');

    return (
      await db.query(
        `update campus.remedial_plans
            set ${sets.join(', ')}
          where org_id = $1 and id = $2
          returning id, org_id as "orgId", title, subject_id as "subjectId", source_assignment_id as "sourceAssignmentId",
                    target_assignment_id as "targetAssignmentId", student_ids as "studentIds", reason,
                    scheduled_for as "scheduledFor", status, created_by as "createdBy", created_at as "createdAt"`,
        params,
      )
    ).rows[0] ?? null;
  });

  if (!row) throw notFound('Remedial plan not found.');
  res.json(row);
});

// ── 5. CO/PO Attainment & CIA Totals ─────────────────────────────────────────
analyticsV2Router.get('/course-outcomes', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requirePermission(userId, orgId, 'reports.view');
  const subjectId = req.query.subjectId ? uuid.parse(req.query.subjectId) : null;

  const rows = await asUser(userId, async (db) =>
    (
      await db.query(
        `select co.id, co.subject_id as "subjectId", s.code as "subjectCode", s.name as "subjectName",
                co.code, co.description, co.target_percent::float as "targetPercent",
                co.po_mappings as "poMappings",
                (select count(*)::int from campus.question_co_mappings m where m.co_id = co.id and m.org_id = co.org_id) as "mappedQuestions",
                co.created_at as "createdAt"
           from campus.course_outcomes co
           join campus.subjects s on s.id = co.subject_id
          where co.org_id = $1 and ($2::uuid is null or co.subject_id = $2)
          order by s.code, co.code`,
        [orgId, subjectId],
      )
    ).rows,
  );
  res.json({ outcomes: rows });
});

const coBodySchema = z.object({
  subjectId: uuid,
  code: z.string().trim().min(1).max(24),
  description: z.string().trim().max(1000).default(''),
  targetPercent: z.number().min(0).max(100).default(60),
  poMappings: z.record(z.string().trim().min(1).max(24), z.number().min(0).max(3)).default({}),
});

analyticsV2Router.post('/course-outcomes', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, ['assessments.create', 'org.manage']);
  const body = coBodySchema.parse(req.body);

  const normalizedPo: Record<string, number> = {};
  for (const [k, v] of Object.entries(body.poMappings)) {
    const key = k.trim().toUpperCase();
    if (key) normalizedPo[key] = v;
  }

  const row = await asUser(userId, async (db) =>
    (
      await db.query(
        `insert into campus.course_outcomes (org_id, subject_id, code, description, target_percent, po_mappings, created_by)
         values ($1, $2, $3, $4, $5, $6::jsonb, $7)
         on conflict (org_id, subject_id, code) do update set
           description = excluded.description,
           target_percent = excluded.target_percent,
           po_mappings = excluded.po_mappings
         returning id, org_id as "orgId", subject_id as "subjectId", code, description,
                   target_percent::float as "targetPercent", po_mappings as "poMappings", created_at as "createdAt"`,
        [orgId, body.subjectId, body.code.toUpperCase(), body.description, body.targetPercent, JSON.stringify(normalizedPo), userId],
      )
    ).rows[0],
  );
  res.status(201).json(row);
});

analyticsV2Router.delete('/course-outcomes/:coId', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const coId = uuid.parse(req.params.coId);
  await requireAnyPermission(userId, orgId, ['assessments.create', 'org.manage']);

  const deleted = await asUser(userId, async (db) =>
    (await db.query(`delete from campus.course_outcomes where org_id = $1 and id = $2 returning id`, [orgId, coId])).rows[0],
  );
  if (!deleted) throw notFound('Course outcome not found.');
  res.status(204).end();
});

const questionCoBody = z.object({
  mappings: z.array(
    z.object({
      coId: uuid,
      weight: z.number().positive().max(10).default(1),
    }),
  ).max(30),
});

analyticsV2Router.put('/questions/:questionId/co-mappings', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const questionId = uuid.parse(req.params.questionId);
  await requireAnyPermission(userId, orgId, ['assessments.create', 'org.manage']);
  const body = questionCoBody.parse(req.body);

  const unique = new Map<string, number>();
  for (const m of body.mappings) unique.set(m.coId, m.weight);

  const result = await asUser(userId, async (db) => {
    await db.query(`delete from campus.question_co_mappings where org_id = $1 and question_id = $2`, [orgId, questionId]);
    const inserted = [];
    for (const [coId, weight] of unique.entries()) {
      const r = (
        await db.query(
          `insert into campus.question_co_mappings (org_id, question_id, co_id, weight)
           values ($1, $2, $3, $4)
           returning org_id as "orgId", question_id as "questionId", co_id as "coId", weight::float as weight`,
          [orgId, questionId, coId, weight],
        )
      ).rows[0];
      inserted.push(r);
    }
    return inserted;
  });

  res.json({ questionId, mappings: result });
});

async function computeSubjectCoAttainment(dbUserId: string, orgId: string, subjectId: string) {
  const base = await asUser(dbUserId, async (db) => {
    const outcomes = (
      await db.query<{
        id: string;
        code: string;
        description: string;
        target_percent: string;
        po_mappings: Record<string, number>;
      }>(
        `select id, code, description, target_percent, po_mappings
           from campus.course_outcomes
          where org_id = $1 and subject_id = $2
          order by code`,
        [orgId, subjectId],
      )
    ).rows;
    const coIds = outcomes.map((o) => o.id);
    const mappings = coIds.length === 0
      ? []
      : (
          await db.query<{ question_id: string; co_id: string; weight: string }>(
            `select question_id, co_id, weight
               from campus.question_co_mappings
              where org_id = $1 and co_id = any($2::uuid[])`,
            [orgId, coIds],
          )
        ).rows;
    const attempts = (
      await db.query<AttemptRow>(
        `select t.id, t.user_id, t.assignment_id, t.status, t.score, t.total_marks, t.started_at, t.submitted_at, t.answers
           from public.test_attempts t
           join campus.assignments a on a.id = t.assignment_id and a.org_id = t.org_id
          where t.org_id = $1 and a.subject_id = $2 and t.status = 'completed'`,
        [orgId, subjectId],
      )
    ).rows;
    return { outcomes, mappings, attempts };
  });

  // Deduplicate multiple completed attempts per student per assignment (keep best attempt).
  const attemptsByAsn = new Map<string, AttemptRow[]>();
  for (const a of base.attempts) {
    const arr = attemptsByAsn.get(a.assignment_id);
    if (arr) arr.push(a);
    else attemptsByAsn.set(a.assignment_id, [a]);
  }
  const bestAttempts: AttemptRow[] = [];
  for (const group of attemptsByAsn.values()) {
    bestAttempts.push(...bestCompletedByStudent(group));
  }
  const attemptIds = bestAttempts.map((a) => a.id);
  const mappedQIds = [...new Set(base.mappings.map((m) => m.question_id))];

  const [snapshots, evalOverrides] = attemptIds.length === 0 || mappedQIds.length === 0
    ? [[], new Map<string, number>()]
    : await Promise.all([
        asSystem(async (db) =>
          (
            await db.query<SnapshotRow>(
              `select attempt_id, question_id, sort_order, section_name, question_type, body,
                      options, correct_options, nat_answer, nat_tolerance, marks, negative_marks,
                      text_answers, tags, topic
                 from public.test_attempt_questions
                where attempt_id = any($1::uuid[]) and question_id = any($2::uuid[])`,
              [attemptIds, mappedQIds],
            )
          ).rows,
        ),
        loadEvalOverrides(orgId, attemptIds),
      ]);

  const attById = new Map(bestAttempts.map((a) => [a.id, a]));
  const snapsByAttempt = new Map<string, SnapshotRow[]>();
  for (const s of snapshots) {
    const arr = snapsByAttempt.get(s.attempt_id);
    if (arr) arr.push(s);
    else snapsByAttempt.set(s.attempt_id, [s]);
  }

  const studentItemScores: Array<{ studentId: string; questionId: string; marksEarned: number; maxMarks: number }> = [];
  for (const [attId, snaps] of snapsByAttempt.entries()) {
    const att = attById.get(attId);
    if (!att) continue;
    const scored = scoreAttempt(snaps.map(toScoringQuestion), att.answers ?? []);
    for (const r of scored.perQuestion) {
      const snap = snaps.find((s) => s.question_id === r.questionId)!;
      const override = evalOverrides.get(`${att.id}:${r.questionId}`);
      studentItemScores.push({
        studentId: att.user_id,
        questionId: r.questionId,
        marksEarned: Math.max(0, override !== undefined ? override : r.marksAwarded),
        maxMarks: Number(snap.marks),
      });
    }
  }

  return computeCoAttainment({
    outcomes: base.outcomes.map((o) => ({
      id: o.id,
      code: o.code,
      description: o.description,
      targetPercent: Number(o.target_percent),
      poMappings: o.po_mappings ?? {},
    })),
    questionWeights: base.mappings.map((m) => ({
      questionId: m.question_id,
      coId: m.co_id,
      weight: Number(m.weight),
    })),
    studentItemScores,
  });
}

analyticsV2Router.get('/co-attainment', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requirePermission(userId, orgId, 'reports.view');
  const subjectId = uuid.parse(req.query.subjectId);

  const summary = await computeSubjectCoAttainment(userId, orgId, subjectId);
  res.json({ subjectId, ...summary });
});

// ── CIA Schemes & Computation ────────────────────────────────────────────────
analyticsV2Router.get('/cia-schemes', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requirePermission(userId, orgId, 'reports.view');
  const subjectId = req.query.subjectId ? uuid.parse(req.query.subjectId) : null;

  const rows = await asUser(userId, async (db) =>
    (
      await db.query(
        `select c.id, c.subject_id as "subjectId", s.code as "subjectCode", s.name as "subjectName",
                c.academic_year_id as "academicYearId", y.name as "academicYearName",
                c.semester_id as "semesterId", sem.label as "semesterLabel",
                c.name, c.components, c.created_at as "createdAt"
           from campus.cia_schemes c
           join campus.subjects s on s.id = c.subject_id
           left join campus.academic_years y on y.id = c.academic_year_id
           left join campus.semesters sem on sem.id = c.semester_id
          where c.org_id = $1 and ($2::uuid is null or c.subject_id = $2)
          order by c.created_at desc`,
        [orgId, subjectId],
      )
    ).rows,
  );
  res.json({ schemes: rows });
});

const ciaSchemeBody = z.object({
  subjectId: uuid,
  academicYearId: uuid.nullable().optional(),
  semesterId: uuid.nullable().optional(),
  name: z.string().trim().min(1).max(120),
  components: z.array(
    z.object({
      label: z.string().trim().min(1).max(80),
      assignmentIds: z.array(uuid).max(50).default([]),
      weightPercent: z.number().min(0).max(100),
      maxMarks: z.number().positive().max(10000),
    }),
  ).min(1).max(40),
});

analyticsV2Router.post('/cia-schemes', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, ['assessments.create', 'assessments.grade', 'org.manage']);
  const body = ciaSchemeBody.parse(req.body);

  const row = await asUser(userId, async (db) =>
    (
      await db.query(
        `insert into campus.cia_schemes (org_id, subject_id, academic_year_id, semester_id, name, components, created_by)
         values ($1, $2, $3, $4, $5, $6::jsonb, $7)
         returning id, org_id as "orgId", subject_id as "subjectId", academic_year_id as "academicYearId",
                   semester_id as "semesterId", name, components, created_at as "createdAt"`,
        [orgId, body.subjectId, body.academicYearId ?? null, body.semesterId ?? null, body.name, JSON.stringify(body.components), userId],
      )
    ).rows[0],
  );
  res.status(201).json(row);
});

analyticsV2Router.get('/cia-schemes/:id/compute', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const schemeId = uuid.parse(req.params.id);
  await requirePermission(userId, orgId, 'reports.view');

  const data = await asUser(userId, async (db) => {
    const scheme = (
      await db.query<{
        id: string;
        subject_id: string;
        name: string;
        components: Array<{ label: string; assignmentIds: string[]; weightPercent: number; maxMarks: number }>;
      }>(
        `select id, subject_id, name, components from campus.cia_schemes where org_id = $1 and id = $2`,
        [orgId, schemeId],
      )
    ).rows[0];
    if (!scheme) return null;

    const allAssignIds = [...new Set(scheme.components.flatMap((c) => c.assignmentIds ?? []))];
    const [students, attempts] = await Promise.all([
      db.query<{ user_id: string; roll_number: string | null }>(
        `select user_id, roll_number from campus.org_memberships
          where org_id = $1 and role = 'student' and status = 'active'`,
        [orgId],
      ),
      allAssignIds.length === 0
        ? Promise.resolve({ rows: [] as Array<{ user_id: string; assignment_id: string; score: string | null; total_marks: string }> })
        : db.query<{ user_id: string; assignment_id: string; score: string | null; total_marks: string }>(
            `select user_id, assignment_id, max(score)::numeric as score, max(total_marks)::numeric as total_marks
               from public.test_attempts
              where org_id = $1 and assignment_id = any($2::uuid[]) and status = 'completed'
              group by user_id, assignment_id`,
            [orgId, allAssignIds],
          ),
    ]);
    return { scheme, students: students.rows, attempts: attempts.rows };
  });

  if (!data) throw notFound('CIA scheme not found.');

  const profiles = await fetchUserProfiles(data.students.map((s) => s.user_id), orgId);
  const scoresByStudentAssign = new Map<string, number>();
  for (const a of data.attempts) {
    scoresByStudentAssign.set(`${a.user_id}:${a.assignment_id}`, Number(a.score ?? 0));
  }

  const rows = data.students.map((s) => {
    const earnedByLabel: Record<string, number | null> = {};
    let hasAnyScore = false;
    for (const comp of data.scheme.components) {
      let sum = 0;
      let foundAny = false;
      for (const aId of comp.assignmentIds ?? []) {
        const val = scoresByStudentAssign.get(`${s.user_id}:${aId}`);
        if (val !== undefined) {
          sum += val;
          foundAny = true;
          hasAnyScore = true;
        }
      }
      earnedByLabel[comp.label] = foundAny ? sum : null;
    }
    const cia = computeCiaTotal(data.scheme.components, earnedByLabel);
    const p = profiles.get(s.user_id);
    return {
      userId: s.user_id,
      rollNumber: s.roll_number,
      name: p?.name ?? null,
      email: p?.email ?? null,
      hasScores: hasAnyScore,
      ...cia,
    };
  }).filter((r) => r.hasScores || data.students.length <= 200)
    .sort((a, b) => (a.rollNumber ?? '').localeCompare(b.rollNumber ?? '', undefined, { numeric: true }));

  res.json({
    scheme: { id: data.scheme.id, subjectId: data.scheme.subject_id, name: data.scheme.name, components: data.scheme.components },
    rows,
  });
});

// ── 6. Institution Overview, Comparisons, Faculty, Centres & Accreditation ──
analyticsV2Router.get('/institution/overview', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requirePermission(userId, orgId, 'reports.view');

  const data = await asUser(userId, async (db: Db) => {
    const [kpis, monthly, recentIncidents] = await Promise.all([
      db.query<{
        students: number;
        faculty: number;
        departments: number;
        published_exams: number;
        completed_attempts: number;
        avg_score_percent: string | null;
        pass_rate_percent: string | null;
        active_backlogs: number;
        open_incidents: number;
        active_remedial_plans: number;
        attendance_rate_percent: string | null;
      }>(
        `select
           (select count(*)::int from campus.org_memberships where org_id = $1 and role = 'student' and status = 'active') as students,
           (select count(*)::int from campus.org_memberships where org_id = $1 and role in ('faculty', 'hod', 'admin', 'exam_controller', 'owner') and status = 'active') as faculty,
           (select count(*)::int from campus.departments where org_id = $1 and status = 'active') as departments,
           (select count(*)::int from campus.assignments where org_id = $1 and status = 'published') as published_exams,
           (select count(*)::int from public.test_attempts where org_id = $1 and status = 'completed') as completed_attempts,
           (select round(avg(case when total_marks > 0 then (score / total_marks) * 100 else null end)::numeric, 1)
              from public.test_attempts where org_id = $1 and status = 'completed') as avg_score_percent,
           (select round((count(*) filter (where passed) * 100.0 / nullif(count(*), 0))::numeric, 1)
              from campus.result_records where org_id = $1 and not is_absent) as pass_rate_percent,
           (select coalesce(sum(active_backlogs), 0)::int from campus.org_memberships where org_id = $1 and role = 'student' and status = 'active') as active_backlogs,
           (select count(*)::int from campus.incidents where org_id = $1 and review_status in ('open', 'under_review', 'escalated')) as open_incidents,
           (select count(*)::int from campus.remedial_plans where org_id = $1 and status in ('draft', 'scheduled')) as active_remedial_plans,
           (select round((count(*) filter (where status in ('present', 'checked_in', 'late')) * 100.0 / nullif(count(*), 0))::numeric, 1)
              from campus.exam_attendance where org_id = $1) as attendance_rate_percent`,
        [orgId],
      ),
      db.query<{ month: string; attempts: number; avg_percent: string | null }>(
        `select to_char(date_trunc('month', submitted_at), 'YYYY-MM') as month,
                count(*)::int as attempts,
                round(avg(case when total_marks > 0 then (score / total_marks) * 100 else null end)::numeric, 1) as avg_percent
           from public.test_attempts
          where org_id = $1 and status = 'completed' and submitted_at >= now() - interval '12 months'
          group by 1 order by 1`,
        [orgId],
      ),
      db.query<{ cnt: number }>(`select count(*)::int as cnt from campus.incidents where org_id = $1 and created_at >= now() - interval '30 days'`, [orgId]),
    ]);
    return { kpis: kpis.rows[0], monthly: monthly.rows, recentIncidents: recentIncidents.rows[0]?.cnt ?? 0 };
  });

  const k = data.kpis;
  res.json({
    kpis: {
      students: k.students,
      faculty: k.faculty,
      departments: k.departments,
      publishedExams: k.published_exams,
      completedAttempts: k.completed_attempts,
      averageScorePercent: numOrNull(k.avg_score_percent),
      passRatePercent: numOrNull(k.pass_rate_percent),
      activeBacklogs: k.active_backlogs,
      openIncidents: k.open_incidents,
      recentIncidents30d: data.recentIncidents,
      activeRemedialPlans: k.active_remedial_plans,
      attendanceRatePercent: numOrNull(k.attendance_rate_percent),
    },
    monthlyTrend: data.monthly.map((m) => ({
      month: m.month,
      attempts: m.attempts,
      averagePercent: numOrNull(m.avg_percent),
    })),
  });
});

analyticsV2Router.get('/institution/compare', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requirePermission(userId, orgId, 'reports.view');

  const groupBy = z.enum(['department', 'branch', 'semester', 'academic_year']).default('department').parse(req.query.groupBy);

  const sqlByGroup: Record<typeof groupBy, string> = {
    department: `
      with attempt_agg as (
        select assignment_id,
               count(*)::int as attempts,
               count(distinct user_id)::int as students_tested,
               sum(case when total_marks > 0 then (score / total_marks) * 100 else 0 end) as pct_sum,
               count(*) filter (where total_marks > 0)::int as pct_cnt
          from public.test_attempts
         where org_id = $1 and status = 'completed'
         group by assignment_id
      ),
      result_agg as (
        select assignment_id,
               count(*) filter (where passed and not is_absent)::int as passed_cnt,
               count(*) filter (where not is_absent)::int as graded_cnt
          from campus.result_records
         where org_id = $1
         group by assignment_id
      )
      select d.id::text as id, d.name as label, d.code as code,
             count(distinct a.id)::int as exams,
             coalesce(sum(aa.students_tested), 0)::int as students_tested,
             coalesce(sum(aa.attempts), 0)::int as attempts,
             round((sum(aa.pct_sum) / nullif(sum(aa.pct_cnt), 0))::numeric, 1) as avg_percent,
             round((sum(ra.passed_cnt) * 100.0 / nullif(sum(ra.graded_cnt), 0))::numeric, 1) as pass_rate
        from campus.departments d
        left join campus.assignments a on a.org_id = d.org_id and a.department_id = d.id
        left join attempt_agg aa on aa.assignment_id = a.id
        left join result_agg ra on ra.assignment_id = a.id
       where d.org_id = $1
       group by d.id, d.name, d.code
       order by avg_percent desc nulls last, d.name`,
    branch: `
      with attempt_agg as (
        select assignment_id,
               count(*)::int as attempts,
               count(distinct user_id)::int as students_tested,
               sum(case when total_marks > 0 then (score / total_marks) * 100 else 0 end) as pct_sum,
               count(*) filter (where total_marks > 0)::int as pct_cnt
          from public.test_attempts
         where org_id = $1 and status = 'completed'
         group by assignment_id
      ),
      result_agg as (
        select assignment_id,
               count(*) filter (where passed and not is_absent)::int as passed_cnt,
               count(*) filter (where not is_absent)::int as graded_cnt
          from campus.result_records
         where org_id = $1
         group by assignment_id
      )
      select p.id::text as id, p.name as label, p.code as code,
             count(distinct a.id)::int as exams,
             coalesce(sum(aa.students_tested), 0)::int as students_tested,
             coalesce(sum(aa.attempts), 0)::int as attempts,
             round((sum(aa.pct_sum) / nullif(sum(aa.pct_cnt), 0))::numeric, 1) as avg_percent,
             round((sum(ra.passed_cnt) * 100.0 / nullif(sum(ra.graded_cnt), 0))::numeric, 1) as pass_rate
        from campus.programs p
        left join campus.batches b on b.org_id = p.org_id and b.program_id = p.id
        left join campus.assignments a on a.org_id = p.org_id and a.batch_id = b.id
        left join attempt_agg aa on aa.assignment_id = a.id
        left join result_agg ra on ra.assignment_id = a.id
       where p.org_id = $1
       group by p.id, p.name, p.code
       order by avg_percent desc nulls last, p.name`,
    semester: `
      with attempt_agg as (
        select assignment_id,
               count(*)::int as attempts,
               count(distinct user_id)::int as students_tested,
               sum(case when total_marks > 0 then (score / total_marks) * 100 else 0 end) as pct_sum,
               count(*) filter (where total_marks > 0)::int as pct_cnt
          from public.test_attempts
         where org_id = $1 and status = 'completed'
         group by assignment_id
      ),
      result_agg as (
        select assignment_id,
               count(*) filter (where passed and not is_absent)::int as passed_cnt,
               count(*) filter (where not is_absent)::int as graded_cnt
          from campus.result_records
         where org_id = $1
         group by assignment_id
      )
      select s.id::text as id, s.label as label, ('S' || s.number::text) as code,
             count(distinct a.id)::int as exams,
             coalesce(sum(aa.students_tested), 0)::int as students_tested,
             coalesce(sum(aa.attempts), 0)::int as attempts,
             round((sum(aa.pct_sum) / nullif(sum(aa.pct_cnt), 0))::numeric, 1) as avg_percent,
             round((sum(ra.passed_cnt) * 100.0 / nullif(sum(ra.graded_cnt), 0))::numeric, 1) as pass_rate
        from campus.semesters s
        left join campus.assignments a on a.org_id = s.org_id and a.semester_id = s.id
        left join attempt_agg aa on aa.assignment_id = a.id
        left join result_agg ra on ra.assignment_id = a.id
       where s.org_id = $1
       group by s.id, s.label, s.number
       order by s.number, s.label`,
    academic_year: `
      with attempt_agg as (
        select assignment_id,
               count(*)::int as attempts,
               count(distinct user_id)::int as students_tested,
               sum(case when total_marks > 0 then (score / total_marks) * 100 else 0 end) as pct_sum,
               count(*) filter (where total_marks > 0)::int as pct_cnt
          from public.test_attempts
         where org_id = $1 and status = 'completed'
         group by assignment_id
      ),
      result_agg as (
        select assignment_id,
               count(*) filter (where passed and not is_absent)::int as passed_cnt,
               count(*) filter (where not is_absent)::int as graded_cnt
          from campus.result_records
         where org_id = $1
         group by assignment_id
      )
      select y.id::text as id, y.name as label, null::text as code,
             count(distinct a.id)::int as exams,
             coalesce(sum(aa.students_tested), 0)::int as students_tested,
             coalesce(sum(aa.attempts), 0)::int as attempts,
             round((sum(aa.pct_sum) / nullif(sum(aa.pct_cnt), 0))::numeric, 1) as avg_percent,
             round((sum(ra.passed_cnt) * 100.0 / nullif(sum(ra.graded_cnt), 0))::numeric, 1) as pass_rate
        from campus.academic_years y
        left join campus.assignments a on a.org_id = y.org_id and a.academic_year_id = y.id
        left join attempt_agg aa on aa.assignment_id = a.id
        left join result_agg ra on ra.assignment_id = a.id
       where y.org_id = $1
       group by y.id, y.name
       order by y.name desc`,
  };

  const rows = await asUser(userId, async (db) =>
    (
      await db.query<{
        id: string;
        label: string;
        code: string | null;
        exams: number;
        students_tested: number;
        attempts: number;
        avg_percent: string | null;
        pass_rate: string | null;
      }>(sqlByGroup[groupBy], [orgId])
    ).rows,
  );

  res.json({
    groupBy,
    rows: rows.map((r) => ({
      id: r.id,
      label: r.label,
      code: r.code,
      exams: r.exams,
      studentsTested: r.students_tested,
      attempts: r.attempts,
      averagePercent: numOrNull(r.avg_percent),
      passRatePercent: numOrNull(r.pass_rate),
    })),
  });
});

analyticsV2Router.get('/institution/faculty-activity', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requirePermission(userId, orgId, 'reports.view');

  const rows = await asUser(userId, async (db) =>
    (
      await db.query<{
        user_id: string;
        role: string;
        department: string | null;
        questions_authored: number;
        assignments_created: number;
        evaluations_completed: number;
        avg_turnaround_hours: string | null;
        remedial_plans_created: number;
      }>(
        `select m.user_id,
                m.role::text as role,
                d.name as department,
                (select count(*)::int from public.testseries_questions q where q.owner_org_id = $1 and q.author_id = m.user_id) as questions_authored,
                (select count(*)::int from campus.assignments a where a.org_id = $1 and (a.created_by = m.user_id or a.assigned_faculty_id = m.user_id)) as assignments_created,
                (select count(*)::int from campus.evaluator_assignments ea where ea.org_id = $1 and ea.evaluator_id = m.user_id and ea.status in ('submitted', 'reconciled')) as evaluations_completed,
                (select round(avg(extract(epoch from (ea.submitted_at - ta.submitted_at)) / 3600.0)::numeric, 2)
                   from campus.evaluator_assignments ea
                   join public.test_attempts ta on ta.id = ea.attempt_id
                  where ea.org_id = $1 and ea.evaluator_id = m.user_id and ea.submitted_at is not null and ta.submitted_at is not null and ea.submitted_at >= ta.submitted_at) as avg_turnaround_hours,
                (select count(*)::int from campus.remedial_plans rp where rp.org_id = $1 and rp.created_by = m.user_id) as remedial_plans_created
           from campus.org_memberships m
           left join campus.departments d on d.id = m.department_id
          where m.org_id = $1
            and m.status = 'active'
            and m.role in ('faculty', 'hod', 'admin', 'exam_controller', 'owner')`,
        [orgId],
      )
    ).rows,
  );

  const profiles = await fetchUserProfiles(rows.map((r) => r.user_id), orgId);
  res.json({
    faculty: rows.map((r) => {
      const p = profiles.get(r.user_id);
      return {
        userId: r.user_id,
        name: p?.name ?? p?.email ?? r.user_id,
        email: p?.email ?? null,
        role: r.role,
        department: r.department,
        questionsAuthored: r.questions_authored,
        assignmentsCreated: r.assignments_created,
        evaluationsCompleted: r.evaluations_completed,
        avgTurnaroundHours: numOrNull(r.avg_turnaround_hours),
        remedialPlansCreated: r.remedial_plans_created,
      };
    }).sort((a, b) => (b.assignmentsCreated + b.evaluationsCompleted + b.questionsAuthored) - (a.assignmentsCreated + a.evaluationsCompleted + a.questionsAuthored)),
  });
});

analyticsV2Router.get('/centres/performance', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requirePermission(userId, orgId, 'reports.view');

  const rows = await asUser(userId, async (db) =>
    (
      await db.query<{
        centre_id: string;
        name: string;
        code: string;
        rooms: number;
        sessions: number;
        delayed_sessions: number;
        avg_delay_minutes: string | null;
        expected_candidates: number;
        present_candidates: number;
        avg_score_percent: string | null;
      }>(
        `select c.id as centre_id,
                c.name,
                c.code,
                count(distinct rm.id)::int as rooms,
                count(distinct es.id)::int as sessions,
                count(distinct es.id) filter (where coalesce(es.delay_minutes, 0) > 0)::int as delayed_sessions,
                round(avg(es.delay_minutes) filter (where coalesce(es.delay_minutes, 0) > 0)::numeric, 1) as avg_delay_minutes,
                count(distinct ea.id)::int as expected_candidates,
                count(distinct ea.id) filter (where ea.status in ('present', 'checked_in', 'late'))::int as present_candidates,
                round(avg(case when ta.total_marks > 0 then (ta.score / ta.total_marks) * 100 else null end)::numeric, 1) as avg_score_percent
           from campus.exam_centres c
           left join campus.exam_rooms rm on rm.centre_id = c.id and rm.org_id = c.org_id
           left join campus.exam_sessions es on es.room_id = rm.id and es.org_id = c.org_id
           left join campus.exam_attendance ea on ea.session_id = es.id and ea.org_id = c.org_id
           left join public.test_attempts ta on ta.assignment_id = ea.assignment_id and ta.user_id = ea.user_id and ta.org_id = c.org_id and ta.status = 'completed'
          where c.org_id = $1
          group by c.id, c.name, c.code
          order by c.name`,
        [orgId],
      )
    ).rows,
  );

  res.json({
    centres: rows.map((r) => ({
      centreId: r.centre_id,
      name: r.name,
      code: r.code,
      rooms: r.rooms,
      sessions: r.sessions,
      delayedSessions: r.delayed_sessions,
      avgDelayMinutes: numOrNull(r.avg_delay_minutes),
      expectedCandidates: r.expected_candidates,
      presentCandidates: r.present_candidates,
      attendanceRatePercent: r.expected_candidates > 0 ? roundStat((100 * r.present_candidates) / r.expected_candidates, 1) : null,
      averageScorePercent: numOrNull(r.avg_score_percent),
    })),
  });
});

analyticsV2Router.get('/accreditation-report', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requirePermission(userId, orgId, 'reports.view');

  const format = z.enum(['json', 'csv']).default('json').parse(req.query.format);
  if (format === 'csv') {
    await requirePermission(userId, orgId, 'reports.export');
  }

  const base = await asUser(userId, async (db) => {
    const org = (await db.query<{ name: string; slug: string }>(`select name, slug from campus.organizations where id = $1`, [orgId])).rows[0];
    const subjects = (
      await db.query<{ id: string; code: string; name: string }>(
        `select distinct s.id, s.code, s.name
           from campus.subjects s
           join campus.course_outcomes co on co.subject_id = s.id and co.org_id = s.org_id
          where s.org_id = $1 order by s.code`,
        [orgId],
      )
    ).rows;
    const deptStats = (
      await db.query<{
        department: string;
        students: number;
        exams: number;
        avg_percent: string | null;
        pass_rate: string | null;
        attendance_rate: string | null;
      }>(
        `with attempt_agg as (
           select assignment_id,
                  sum(case when total_marks > 0 then (score / total_marks) * 100 else 0 end) as pct_sum,
                  count(*) filter (where total_marks > 0)::int as pct_cnt
             from public.test_attempts
            where org_id = $1 and status = 'completed'
            group by assignment_id
         ),
         result_agg as (
           select assignment_id,
                  count(*) filter (where passed and not is_absent)::int as passed_cnt,
                  count(*) filter (where not is_absent)::int as graded_cnt
             from campus.result_records
            where org_id = $1
            group by assignment_id
         ),
         attendance_agg as (
           select assignment_id,
                  count(*) filter (where status in ('present', 'checked_in', 'late'))::int as present_cnt,
                  count(*)::int as total_cnt
             from campus.exam_attendance
            where org_id = $1
            group by assignment_id
         )
         select d.name as department,
                (select count(*)::int from campus.org_memberships m where m.org_id = $1 and m.department_id = d.id and m.role = 'student' and m.status = 'active') as students,
                count(distinct a.id)::int as exams,
                round((sum(aa.pct_sum) / nullif(sum(aa.pct_cnt), 0))::numeric, 1) as avg_percent,
                round((sum(ra.passed_cnt) * 100.0 / nullif(sum(ra.graded_cnt), 0))::numeric, 1) as pass_rate,
                round((sum(att.present_cnt) * 100.0 / nullif(sum(att.total_cnt), 0))::numeric, 1) as attendance_rate
           from campus.departments d
           left join campus.assignments a on a.org_id = d.org_id and a.department_id = d.id
           left join attempt_agg aa on aa.assignment_id = a.id
           left join result_agg ra on ra.assignment_id = a.id
           left join attendance_agg att on att.assignment_id = a.id
          where d.org_id = $1
          group by d.id, d.name order by d.name`,
        [orgId],
      )
    ).rows;
    return { org, subjects, deptStats };
  });

  const coSummary = [];
  for (const subj of base.subjects) {
    const attainment = await computeSubjectCoAttainment(userId, orgId, subj.id);
    coSummary.push({
      subjectId: subj.id,
      subjectCode: subj.code,
      subjectName: subj.name,
      courseOutcomes: attainment.courseOutcomes,
      programOutcomes: attainment.programOutcomes,
    });
  }

  const generatedAt = new Date().toISOString();

  if (format === 'csv') {
    await logExport(orgId, userId, 'accreditation_report', `NAAC/NBA Accreditation Report (${base.deptStats.length} departments, ${coSummary.length} subjects)`);
    const csvRows: unknown[][] = [];
    for (const d of base.deptStats) {
      csvRows.push(['Department', d.department, '', '', d.students, d.exams, numOrNull(d.avg_percent), numOrNull(d.pass_rate), numOrNull(d.attendance_rate), '']);
    }
    for (const s of coSummary) {
      for (const co of s.courseOutcomes) {
        csvRows.push([
          'CO Attainment',
          `${s.subjectCode} - ${s.subjectName}`,
          co.code,
          co.description,
          co.studentsEvaluated,
          co.mappedQuestions,
          co.averageScorePercent,
          co.attainmentPercent,
          '',
          co.level !== null ? `Level ${co.level}` : '',
        ]);
      }
      for (const po of s.programOutcomes) {
        csvRows.push([
          'PO Attainment',
          `${s.subjectCode} - ${s.subjectName}`,
          po.poCode,
          po.mappedCos.map((m) => `${m.coCode}(${m.mappingLevel})`).join('; '),
          '',
          po.mappedCos.length,
          '',
          po.attainmentPercent,
          '',
          po.weightedLevel !== null ? `Level ${po.weightedLevel}` : '',
        ]);
      }
    }
    return sendCsv(
      res,
      `${base.org?.slug ?? 'college'}-accreditation-report`,
      ['Section', 'Department / Subject', 'Outcome Code', 'Description / Mapping', 'Count / Students', 'Exams / Questions', 'Avg Score %', 'Attainment / Pass %', 'Attendance %', 'Level'],
      csvRows,
    );
  }

  res.json({
    institution: base.org ?? { name: 'College', slug: 'college' },
    generatedAt,
    departments: base.deptStats.map((d) => ({
      department: d.department,
      students: d.students,
      exams: d.exams,
      averageScorePercent: numOrNull(d.avg_percent),
      passRatePercent: numOrNull(d.pass_rate),
      attendanceRatePercent: numOrNull(d.attendance_rate),
    })),
    outcomeAttainment: coSummary,
  });
});
