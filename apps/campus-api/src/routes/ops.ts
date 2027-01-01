import crypto from 'crypto';
import { Request, Router } from 'express';
import { z } from 'zod';
import { userOf } from '../auth';
import { asSystem, asUser, Db } from '../db';
import { badRequest, conflict, forbidden, HttpError, notFound } from '../errors';
import { extendAttempts, pauseAttempts, reopenedSectionClock, resumeAttempts } from '../services/clock';
import { hasPermission, requireAnyPermission, requirePermission } from '../permissions';

export const opsRouter = Router({ mergeParams: true });

const uuid = z.string().uuid();
const orgIdOf = (req: Request) => uuid.parse(req.params.orgId);

const STAFF_READ_PERMS = ['assessments.create', 'assessments.invigilate', 'reports.view', 'audit.view'] as const;
const OPS_WRITE_PERMS = ['assessments.create', 'assessments.invigilate'] as const;
const INFRA_WRITE_PERMS = ['org.manage', 'batches.manage', 'assessments.create'] as const;

// ── Shared helpers ──────────────────────────────────────────────────────────
interface PersonInfo {
  fullName: string | null;
  email: string;
  role: string;
  rollNumber: string | null;
}

async function peopleInOrg(orgId: string, userIds: Array<string | null | undefined>): Promise<Map<string, PersonInfo>> {
  const unique = [...new Set(userIds.filter((v): v is string => Boolean(v)))];
  if (unique.length === 0) return new Map();
  return asSystem(async (db) => {
    const { rows } = await db.query<{
      id: string;
      full_name: string | null;
      email: string;
      role: string | null;
      roll_number: string | null;
    }>(
      `select u.id, u.full_name, u.email, m.role::text as role, m.roll_number
         from public.users u
         left join campus.org_memberships m on m.user_id = u.id and m.org_id = $1
        where u.id = any($2::uuid[])
          and (
            m.user_id is not null
            or exists (select 1 from campus.audit_log al where al.org_id = $1 and al.actor_id = u.id)
          )`,
      [orgId, unique]
    );
    return new Map(
      rows.map((r) => [
        r.id,
        {
          fullName: r.full_name,
          email: r.email,
          role: r.role ?? 'member',
          rollNumber: r.roll_number,
        },
      ])
    );
  });
}

function generateCardNumber(now = new Date()): string {
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `ADM-${y}${m}${d}-${rand}`;
}

async function isControllerOrOrgManager(userId: string, orgId: string): Promise<boolean> {
  return asUser(userId, async (db) => {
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
  });
}

async function requireRescheduleOrReopenPerm(userId: string, orgId: string): Promise<void> {
  const allowed = await asUser(userId, async (db) => {
    if (await hasPermission(db, orgId, 'assessments.create') || await hasPermission(db, orgId, 'org.manage')) {
      return true;
    }
    const { rows } = await db.query<{ ok: boolean }>(
      `select (
         campus.is_platform_admin()
         or exists (
           select 1 from campus.org_memberships m
            where m.org_id = $1 and m.user_id = $2 and m.status = 'active'
              and m.role in ('owner', 'admin', 'exam_controller')
         )
       ) as ok`,
      [orgId, userId]
    );
    return rows[0]?.ok === true;
  });
  if (!allowed) {
    throw forbidden('Only assessment creators, Exam Controllers, or org managers can reschedule sessions or reopen attempts.');
  }
}

async function lockRooms(db: Db, orgId: string, roomIds: Array<string | null | undefined>): Promise<void> {
  const unique = [...new Set(roomIds.filter((id): id is string => Boolean(id)))].sort();
  for (const roomId of unique) {
    await db.query(`select pg_advisory_xact_lock(hashtext($1))`, [`${orgId}:${roomId}`]);
  }
}

function generateVerificationCode(): string {
  return `FC-${crypto.randomBytes(8).toString('hex').toUpperCase()}`;
}

interface ConflictReport {
  hasConflicts: boolean;
  roomConflicts: Array<{
    sessionId: string;
    sessionLabel: string;
    assignmentTitle: string;
    roomName: string | null;
    startsAt: string;
    endsAt: string;
  }>;
  batchConflicts: Array<{
    sessionId: string;
    sessionLabel: string;
    assignmentId: string;
    assignmentTitle: string;
    batchName: string;
    startsAt: string;
    endsAt: string;
  }>;
  invigilatorConflicts: Array<{
    sessionId: string;
    sessionLabel: string;
    assignmentTitle: string;
    userId: string;
    fullName: string | null;
    email: string | null;
    startsAt: string;
    endsAt: string;
  }>;
}

async function detectScheduleConflicts(
  db: Db,
  orgId: string,
  input: {
    assignmentId?: string;
    roomId?: string | null;
    invigilatorIds?: string[];
    startsAt: Date;
    endsAt: Date;
    excludeSessionId?: string;
  }
): Promise<ConflictReport> {
  const excludeId = input.excludeSessionId ?? null;

  // 1. Room overlap
  const roomConflicts = input.roomId
    ? (
        await db.query<{
          sessionId: string;
          sessionLabel: string;
          assignmentTitle: string;
          roomName: string | null;
          startsAt: string;
          endsAt: string;
        }>(
          `select s.id as "sessionId",
                  s.session_label as "sessionLabel",
                  a.title as "assignmentTitle",
                  r.name as "roomName",
                  s.starts_at as "startsAt",
                  s.ends_at as "endsAt"
             from campus.exam_sessions s
             join campus.assignments a on a.id = s.assignment_id
             left join campus.exam_rooms r on r.id = s.room_id
            where s.org_id = $1
              and s.room_id = $2
              and s.status <> 'cancelled'
              and ($3::uuid is null or s.id <> $3)
              and s.starts_at < $5
              and s.ends_at > $4
            order by s.starts_at asc`,
          [orgId, input.roomId, excludeId, input.startsAt, input.endsAt]
        )
      ).rows
    : [];

  // 2. Student batch overlap (same batch_id or shared student target)
  const batchConflicts = input.assignmentId
    ? (
        await db.query<{
          sessionId: string;
          sessionLabel: string;
          assignmentId: string;
          assignmentTitle: string;
          batchName: string;
          startsAt: string;
          endsAt: string;
        }>(
          `with target_a as (
             select a.id, a.batch_id, a.section_id
               from campus.assignments a
              where a.id = $2 and a.org_id = $1
           )
           select s.id as "sessionId",
                  s.session_label as "sessionLabel",
                  a.id as "assignmentId",
                  a.title as "assignmentTitle",
                  b.name as "batchName",
                  s.starts_at as "startsAt",
                  s.ends_at as "endsAt"
             from campus.exam_sessions s
             join campus.assignments a on a.id = s.assignment_id
             join campus.batches b on b.id = a.batch_id
             cross join target_a ta
            where s.org_id = $1
              and s.status <> 'cancelled'
              and ($3::uuid is null or s.id <> $3)
              and s.starts_at < $5
              and s.ends_at > $4
              and (
                (a.batch_id = ta.batch_id and (a.section_id is null or ta.section_id is null or a.section_id = ta.section_id))
                or exists (
                  select 1
                    from campus.assignment_students(ta.id) st1
                    join campus.assignment_students(a.id) st2 on st2.user_id = st1.user_id
                )
              )
            order by s.starts_at asc`,
          [orgId, input.assignmentId, excludeId, input.startsAt, input.endsAt]
        )
      ).rows
    : [];

  // 3. Faculty / staff invigilator overlap
  const invIds = [...new Set(input.invigilatorIds ?? [])];
  const rawInvConflicts =
    invIds.length > 0
      ? (
          await db.query<{
            sessionId: string;
            sessionLabel: string;
            assignmentTitle: string;
            userId: string;
            startsAt: string;
            endsAt: string;
          }>(
            `select s.id as "sessionId",
                    s.session_label as "sessionLabel",
                    a.title as "assignmentTitle",
                    ei.user_id as "userId",
                    s.starts_at as "startsAt",
                    s.ends_at as "endsAt"
               from campus.exam_invigilators ei
               join campus.exam_sessions s on s.id = ei.session_id
               join campus.assignments a on a.id = s.assignment_id
              where ei.org_id = $1
                and ei.user_id = any($2::uuid[])
                and s.status <> 'cancelled'
                and ($3::uuid is null or s.id <> $3)
                and s.starts_at < $5
                and s.ends_at > $4
              order by s.starts_at asc`,
            [orgId, invIds, excludeId, input.startsAt, input.endsAt]
          )
        ).rows
      : [];

  const invPeople = await peopleInOrg(orgId, rawInvConflicts.map((c) => c.userId));
  const invigilatorConflicts = rawInvConflicts.map((c) => {
    const p = invPeople.get(c.userId);
    return {
      ...c,
      fullName: p?.fullName ?? null,
      email: p?.email ?? null,
    };
  });

  return {
    hasConflicts: roomConflicts.length > 0 || batchConflicts.length > 0 || invigilatorConflicts.length > 0,
    roomConflicts,
    batchConflicts,
    invigilatorConflicts,
  };
}

// ── Scheduler tick helper (E4.04, E4.05) ────────────────────────────────────
export interface ExamOpsTickResult {
  activatedCount: number;
  activatedSessionIds: string[];
  overdueFlaggedCount: number;
  overdueSessionIds: string[];
  ranAt: string;
}

/**
 * Auto-activates scheduled/delayed sessions whose window has started and flags
 * overdue active/paused sessions whose ends_at has passed.
 */
export async function runExamOpsTick(db: Db, orgId?: string): Promise<ExamOpsTickResult> {
  const activated = (
    await db.query<{ id: string }>(
      `update campus.exam_sessions
          set status = 'active'
        where status in ('scheduled', 'delayed')
          and starts_at <= now()
          and ends_at > now()
          and ($1::uuid is null or org_id = $1)
        returning id`,
      [orgId ?? null]
    )
  ).rows;

  const overdue = (
    await db.query<{ id: string }>(
      `update campus.exam_sessions
          set overdue_flagged_at = now()
        where status in ('active', 'paused')
          and ends_at <= now()
          and overdue_flagged_at is null
          and ($1::uuid is null or org_id = $1)
        returning id`,
      [orgId ?? null]
    )
  ).rows;

  return {
    activatedCount: activated.length,
    activatedSessionIds: activated.map((r) => r.id),
    overdueFlaggedCount: overdue.length,
    overdueSessionIds: overdue.map((r) => r.id),
    ranAt: new Date().toISOString(),
  };
}

// ── Dropdown/reference options for Ops UI ───────────────────────────────────
opsRouter.get('/options', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, [...STAFF_READ_PERMS]);

  const data = await asUser(userId, async (db) => {
    const [campuses, assignments, batches, staffRows] = await Promise.all([
      db.query(
        `select id, name, code, status
           from campus.campuses
          where org_id = $1 and status = 'active'
          order by name asc`,
        [orgId]
      ),
      db.query(
        `select a.id, a.title, a.status, a.batch_id as "batchId", b.name as "batchName",
                a.opens_at as "opensAt", a.closes_at as "closesAt", a.duration_seconds as "durationSeconds",
                a.results_released_at as "resultsReleasedAt"
           from campus.assignments a
           join campus.batches b on b.id = a.batch_id
          where a.org_id = $1 and a.status <> 'archived'
          order by a.opens_at desc
          limit 200`,
        [orgId]
      ),
      db.query(
        `select id, name, status
           from campus.batches
          where org_id = $1 and status = 'active'
          order by name asc`,
        [orgId]
      ),
      db.query<{ user_id: string; role: string }>(
        `select user_id, role::text as role
           from campus.org_memberships
          where org_id = $1 and status = 'active' and role <> 'student'
          order by created_at asc`,
        [orgId]
      ),
    ]);
    return {
      campuses: campuses.rows,
      assignments: assignments.rows,
      batches: batches.rows,
      rawStaff: staffRows.rows,
    };
  });

  const people = await peopleInOrg(orgId, data.rawStaff.map((s) => s.user_id));
  const staff = data.rawStaff.map((s) => {
    const p = people.get(s.user_id);
    return {
      userId: s.user_id,
      role: s.role,
      fullName: p?.fullName ?? null,
      email: p?.email ?? '',
    };
  });

  res.json({
    campuses: data.campuses,
    assignments: data.assignments,
    batches: data.batches,
    staff,
  });
});

// ── 1. Calendar, Timetable & Conflict Detection ─────────────────────────────
const calendarQuery = z.object({
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  status: z.enum(['scheduled', 'delayed', 'active', 'paused', 'completed', 'cancelled']).optional(),
  roomId: uuid.optional(),
  assignmentId: uuid.optional(),
});

opsRouter.get('/calendar', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, [...STAFF_READ_PERMS]);
  const q = calendarQuery.parse(req.query);

  const rows = await asUser(userId, async (db) => {
    return (
      await db.query(
        `select s.id,
                s.assignment_id as "assignmentId",
                a.title as "assignmentTitle",
                b.id as "batchId",
                b.name as "batchName",
                s.room_id as "roomId",
                r.name as "roomName",
                r.code as "roomCode",
                r.room_type as "roomType",
                r.seating_capacity as "roomCapacity",
                c.id as "centreId",
                c.name as "centreName",
                s.session_label as "sessionLabel",
                s.starts_at as "startsAt",
                s.ends_at as "endsAt",
                s.lab_practical as "labPractical",
                s.status,
                s.delay_minutes as "delayMinutes",
                s.pause_reason as "pauseReason",
                s.paused_at as "pausedAt",
                s.resumed_at as "resumedAt",
                s.overdue_flagged_at as "overdueFlaggedAt",
                (select count(*)::int from campus.exam_seating es where es.session_id = s.id) as "seatedCount",
                (select count(*)::int from campus.exam_invigilators ei where ei.session_id = s.id) as "invigilatorCount",
                (select count(*)::int from campus.exam_interruptions ir where ir.session_id = s.id and ir.resolved_at is null) as "openInterruptions"
           from campus.exam_sessions s
           join campus.assignments a on a.id = s.assignment_id
           join campus.batches b on b.id = a.batch_id
           left join campus.exam_rooms r on r.id = s.room_id
           left join campus.exam_centres c on c.id = r.centre_id
          where s.org_id = $1
            and ($2::timestamptz is null or s.ends_at >= $2)
            and ($3::timestamptz is null or s.starts_at <= $3)
            and ($4::text is null or s.status = $4)
            and ($5::uuid is null or s.room_id = $5)
            and ($6::uuid is null or s.assignment_id = $6)
          order by s.starts_at asc`,
        [orgId, q.from ?? null, q.to ?? null, q.status ?? null, q.roomId ?? null, q.assignmentId ?? null]
      )
    ).rows;
  });

  res.json(rows);
});

const conflictCheckBody = z
  .object({
    assignmentId: uuid.optional(),
    roomId: uuid.nullable().optional(),
    invigilatorIds: z.array(uuid).max(50).optional(),
    startsAt: z.coerce.date(),
    endsAt: z.coerce.date(),
    excludeSessionId: uuid.optional(),
  })
  .refine((v) => v.endsAt > v.startsAt, { path: ['endsAt'], message: 'End time must be after start time.' });

opsRouter.post('/schedule/conflicts', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, [...STAFF_READ_PERMS]);
  const body = conflictCheckBody.parse(req.body);

  const report = await asUser(userId, (db) => detectScheduleConflicts(db, orgId, body));
  res.json(report);
});

const sessionCreateShape = z.object({
  assignmentId: uuid,
  roomId: uuid.nullable().optional(),
  sessionLabel: z.string().trim().min(1).max(120),
  startsAt: z.coerce.date(),
  endsAt: z.coerce.date(),
  labPractical: z.boolean().default(false),
  invigilatorIds: z.array(uuid).max(20).optional(),
});

const bulkScheduleBody = z.object({
  sessions: z
    .array(sessionCreateShape.refine((s) => s.endsAt > s.startsAt, { path: ['endsAt'], message: 'End time must be after start time.' }))
    .min(1)
    .max(50),
  ignoreConflicts: z.boolean().default(false),
});

opsRouter.post('/schedule/bulk', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requirePermission(userId, orgId, 'assessments.create');
  const body = bulkScheduleBody.parse(req.body);

  const result = await asUser(userId, async (db) => {
    await lockRooms(db, orgId, body.sessions.map((s) => s.roomId));
    const conflicts: Array<{ index: number; sessionLabel: string; report: ConflictReport }> = [];

    // Check internal conflicts between items in the batch itself as well as DB conflicts
    if (!body.ignoreConflicts) {
      for (let i = 0; i < body.sessions.length; i++) {
        const s = body.sessions[i];
        const report = await detectScheduleConflicts(db, orgId, {
          assignmentId: s.assignmentId,
          roomId: s.roomId ?? null,
          invigilatorIds: s.invigilatorIds,
          startsAt: s.startsAt,
          endsAt: s.endsAt,
        });
        // Check overlap with earlier items in the same bulk request
        for (let j = 0; j < i; j++) {
          const prev = body.sessions[j];
          const overlaps = prev.startsAt < s.endsAt && prev.endsAt > s.startsAt;
          if (!overlaps) continue;
          if (s.roomId && prev.roomId && s.roomId === prev.roomId) {
            report.hasConflicts = true;
            report.roomConflicts.push({
              sessionId: `batch-item-${j + 1}`,
              sessionLabel: prev.sessionLabel,
              assignmentTitle: 'Same bulk request',
              roomName: null,
              startsAt: prev.startsAt.toISOString(),
              endsAt: prev.endsAt.toISOString(),
            });
          }
          const sharedInvs = (s.invigilatorIds ?? []).filter((id) => (prev.invigilatorIds ?? []).includes(id));
          for (const invId of sharedInvs) {
            report.hasConflicts = true;
            report.invigilatorConflicts.push({
              sessionId: `batch-item-${j + 1}`,
              sessionLabel: prev.sessionLabel,
              assignmentTitle: 'Same bulk request',
              userId: invId,
              fullName: null,
              email: null,
              startsAt: prev.startsAt.toISOString(),
              endsAt: prev.endsAt.toISOString(),
            });
          }
        }
        if (report.hasConflicts) {
          conflicts.push({ index: i, sessionLabel: s.sessionLabel, report });
        }
      }
      if (conflicts.length > 0) {
        throw conflict('Schedule conflicts detected. Resolve overlaps or override explicitly.', { conflicts });
      }
    }

    const created = [];
    for (const s of body.sessions) {
      const inserted = (
        await db.query<{
          id: string;
          assignmentId: string;
          roomId: string | null;
          sessionLabel: string;
          startsAt: string;
          endsAt: string;
          status: string;
          labPractical: boolean;
        }>(
          `insert into campus.exam_sessions
             (org_id, assignment_id, room_id, session_label, starts_at, ends_at, lab_practical, status)
           values ($1, $2, $3, $4, $5, $6, $7, 'scheduled')
           returning id, assignment_id as "assignmentId", room_id as "roomId", session_label as "sessionLabel",
                     starts_at as "startsAt", ends_at as "endsAt", status, lab_practical as "labPractical"`,
          [orgId, s.assignmentId, s.roomId ?? null, s.sessionLabel, s.startsAt, s.endsAt, s.labPractical]
        )
      ).rows[0];

      for (const invId of [...new Set(s.invigilatorIds ?? [])]) {
        await db.query(
          `insert into campus.exam_invigilators (org_id, session_id, user_id, role_label, assigned_by)
           values ($1, $2, $3, 'invigilator', $4)
           on conflict (session_id, user_id) do nothing`,
          [orgId, inserted.id, invId, userId]
        );
      }
      created.push(inserted);
    }

    return created;
  });

  res.status(201).json({ created: result, count: result.length });
});

opsRouter.post('/sessions', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requirePermission(userId, orgId, 'assessments.create');
  const body = sessionCreateShape
    .extend({ ignoreConflicts: z.boolean().default(false) })
    .refine((s) => s.endsAt > s.startsAt, { path: ['endsAt'], message: 'End time must be after start time.' })
    .parse(req.body);

  const created = await asUser(userId, async (db) => {
    await lockRooms(db, orgId, [body.roomId]);
    if (!body.ignoreConflicts) {
      const report = await detectScheduleConflicts(db, orgId, body);
      if (report.hasConflicts) throw conflict('Schedule conflicts detected.', report);
    }
    const row = (
      await db.query(
        `insert into campus.exam_sessions
           (org_id, assignment_id, room_id, session_label, starts_at, ends_at, lab_practical, status)
         values ($1, $2, $3, $4, $5, $6, $7, 'scheduled')
         returning id, assignment_id as "assignmentId", room_id as "roomId", session_label as "sessionLabel",
                   starts_at as "startsAt", ends_at as "endsAt", lab_practical as "labPractical", status,
                   delay_minutes as "delayMinutes"`,
        [orgId, body.assignmentId, body.roomId ?? null, body.sessionLabel, body.startsAt, body.endsAt, body.labPractical]
      )
    ).rows[0];
    for (const invId of [...new Set(body.invigilatorIds ?? [])]) {
      await db.query(
        `insert into campus.exam_invigilators (org_id, session_id, user_id, role_label, assigned_by)
         values ($1, $2, $3, 'invigilator', $4)
         on conflict (session_id, user_id) do nothing`,
        [orgId, row.id, invId, userId]
      );
    }
    return row;
  });

  res.status(201).json(created);
});

opsRouter.delete('/sessions/:sessionId', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, ['assessments.create', 'org.manage']);
  const sessionId = uuid.parse(req.params.sessionId);

  const deleted = await asUser(userId, async (db) => {
    const r = await db.query(
      `delete from campus.exam_sessions where id = $1 and org_id = $2 returning id`,
      [sessionId, orgId]
    );
    return r.rows[0] ?? null;
  });
  if (!deleted) throw notFound('Exam session not found.');
  res.status(204).end();
});

// ── 2. Centres, Rooms, Labs & Workstations CRUD ─────────────────────────────
opsRouter.get('/centres', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, [...STAFF_READ_PERMS]);

  const rows = await asUser(userId, async (db) => {
    return (
      await db.query(
        `select c.id,
                c.campus_id as "campusId",
                cp.name as "campusName",
                c.name,
                c.code,
                c.address,
                c.status,
                c.archived_at as "archivedAt",
                c.created_at as "createdAt",
                (select count(*)::int from campus.exam_rooms r where r.centre_id = c.id and r.status <> 'archived') as "roomCount",
                (select coalesce(sum(r.seating_capacity), 0)::int from campus.exam_rooms r where r.centre_id = c.id and r.status <> 'archived') as "totalCapacity",
                (select coalesce(sum(r.workstation_count), 0)::int from campus.exam_rooms r where r.centre_id = c.id and r.status <> 'archived') as "totalWorkstations"
           from campus.exam_centres c
           left join campus.campuses cp on cp.id = c.campus_id
          where c.org_id = $1
          order by c.status asc, c.name asc`,
        [orgId]
      )
    ).rows;
  });

  res.json(rows);
});

const centreBody = z.object({
  campusId: uuid.nullable().optional(),
  name: z.string().trim().min(1).max(150),
  code: z.string().trim().min(1).max(40),
  address: z.string().trim().max(500).nullable().optional(),
});

opsRouter.post('/centres', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, [...INFRA_WRITE_PERMS]);
  const body = centreBody.parse(req.body);

  const row = await asUser(userId, async (db) => {
    return (
      await db.query(
        `insert into campus.exam_centres (org_id, campus_id, name, code, address)
         values ($1, $2, $3, $4, $5)
         returning id, campus_id as "campusId", name, code, address, status, archived_at as "archivedAt"`,
        [orgId, body.campusId ?? null, body.name, body.code.toUpperCase(), body.address ?? null]
      )
    ).rows[0];
  });
  res.status(201).json(row);
});

const centrePatch = centreBody.partial().extend({
  status: z.enum(['active', 'archived']).optional(),
});

opsRouter.patch('/centres/:centreId', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, [...INFRA_WRITE_PERMS]);
  const centreId = uuid.parse(req.params.centreId);
  const body = centrePatch.parse(req.body);

  const row = await asUser(userId, async (db) => {
    const sets: string[] = [];
    const vals: unknown[] = [centreId, orgId];
    const add = (col: string, val: unknown) => {
      vals.push(val);
      sets.push(`${col} = $${vals.length}`);
    };
    if (body.campusId !== undefined) add('campus_id', body.campusId);
    if (body.name !== undefined) add('name', body.name);
    if (body.code !== undefined) add('code', body.code.toUpperCase());
    if (body.address !== undefined) add('address', body.address);
    if (body.status !== undefined) {
      add('status', body.status);
      sets.push(body.status === 'archived' ? 'archived_at = now()' : 'archived_at = null');
    }
    if (sets.length === 0) throw badRequest('No fields provided to update.');

    return (
      await db.query(
        `update campus.exam_centres set ${sets.join(', ')}
          where id = $1 and org_id = $2
          returning id, campus_id as "campusId", name, code, address, status, archived_at as "archivedAt"`,
        vals
      )
    ).rows[0] ?? null;
  });
  if (!row) throw notFound('Exam centre not found.');
  res.json(row);
});

opsRouter.delete('/centres/:centreId', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, [...INFRA_WRITE_PERMS]);
  const centreId = uuid.parse(req.params.centreId);

  const row = await asUser(userId, async (db) => {
    return (
      await db.query(
        `update campus.exam_centres
            set status = 'archived', archived_at = now()
          where id = $1 and org_id = $2
          returning id, status, archived_at as "archivedAt"`,
        [centreId, orgId]
      )
    ).rows[0] ?? null;
  });
  if (!row) throw notFound('Exam centre not found.');
  res.json(row);
});

opsRouter.get('/rooms', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, [...STAFF_READ_PERMS]);
  const q = z
    .object({
      centreId: uuid.optional(),
      roomType: z.enum(['hall', 'computer_lab', 'classroom', 'viva_room']).optional(),
    })
    .parse(req.query);

  const rows = await asUser(userId, async (db) => {
    return (
      await db.query(
        `select r.id,
                r.centre_id as "centreId",
                c.name as "centreName",
                r.name,
                r.code,
                r.room_type as "roomType",
                r.seating_capacity as "seatingCapacity",
                r.workstation_count as "workstationCount",
                r.status,
                (select count(*)::int from campus.exam_workstations w where w.room_id = r.id and w.status = 'active') as "activeWorkstations",
                (select count(*)::int from campus.exam_workstations w where w.room_id = r.id) as "registeredWorkstations"
           from campus.exam_rooms r
           join campus.exam_centres c on c.id = r.centre_id
          where r.org_id = $1
            and ($2::uuid is null or r.centre_id = $2)
            and ($3::text is null or r.room_type = $3)
          order by c.name asc, r.name asc`,
        [orgId, q.centreId ?? null, q.roomType ?? null]
      )
    ).rows;
  });
  res.json(rows);
});

const roomBody = z.object({
  centreId: uuid,
  name: z.string().trim().min(1).max(120),
  code: z.string().trim().min(1).max(40),
  roomType: z.enum(['hall', 'computer_lab', 'classroom', 'viva_room']),
  seatingCapacity: z.number().int().min(1).max(5000),
  workstationCount: z.number().int().min(0).max(5000).default(0),
  status: z.enum(['active', 'maintenance', 'archived']).default('active'),
});

opsRouter.post('/rooms', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, [...INFRA_WRITE_PERMS]);
  const body = roomBody.parse(req.body);

  const row = await asUser(userId, async (db) => {
    return (
      await db.query(
        `insert into campus.exam_rooms
           (org_id, centre_id, name, code, room_type, seating_capacity, workstation_count, status)
         values ($1, $2, $3, $4, $5, $6, $7, $8)
         returning id, centre_id as "centreId", name, code, room_type as "roomType",
                   seating_capacity as "seatingCapacity", workstation_count as "workstationCount", status`,
        [orgId, body.centreId, body.name, body.code.toUpperCase(), body.roomType, body.seatingCapacity, body.workstationCount, body.status]
      )
    ).rows[0];
  });
  res.status(201).json(row);
});

opsRouter.patch('/rooms/:roomId', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, [...INFRA_WRITE_PERMS]);
  const roomId = uuid.parse(req.params.roomId);
  const body = roomBody.omit({ centreId: true }).partial().parse(req.body);

  const row = await asUser(userId, async (db) => {
    const sets: string[] = [];
    const vals: unknown[] = [roomId, orgId];
    const add = (col: string, val: unknown) => {
      vals.push(val);
      sets.push(`${col} = $${vals.length}`);
    };
    if (body.name !== undefined) add('name', body.name);
    if (body.code !== undefined) add('code', body.code.toUpperCase());
    if (body.roomType !== undefined) add('room_type', body.roomType);
    if (body.seatingCapacity !== undefined) add('seating_capacity', body.seatingCapacity);
    if (body.workstationCount !== undefined) add('workstation_count', body.workstationCount);
    if (body.status !== undefined) add('status', body.status);
    if (sets.length === 0) throw badRequest('No fields provided to update.');

    return (
      await db.query(
        `update campus.exam_rooms set ${sets.join(', ')}
          where id = $1 and org_id = $2
          returning id, centre_id as "centreId", name, code, room_type as "roomType",
                    seating_capacity as "seatingCapacity", workstation_count as "workstationCount", status`,
        vals
      )
    ).rows[0] ?? null;
  });
  if (!row) throw notFound('Exam room not found.');
  res.json(row);
});

opsRouter.delete('/rooms/:roomId', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, [...INFRA_WRITE_PERMS]);
  const roomId = uuid.parse(req.params.roomId);

  const row = await asUser(userId, async (db) => {
    return (
      await db.query(
        `update campus.exam_rooms set status = 'archived' where id = $1 and org_id = $2 returning id, status`,
        [roomId, orgId]
      )
    ).rows[0] ?? null;
  });
  if (!row) throw notFound('Exam room not found.');
  res.json(row);
});

opsRouter.get('/rooms/:roomId/workstations', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, [...STAFF_READ_PERMS]);
  const roomId = uuid.parse(req.params.roomId);

  const rows = await asUser(userId, async (db) => {
    return (
      await db.query(
        `select id, room_id as "roomId", label, specs, status, created_at as "createdAt"
           from campus.exam_workstations
          where org_id = $1 and room_id = $2
          order by label asc`,
        [orgId, roomId]
      )
    ).rows;
  });
  res.json(rows);
});

const workstationCreateBody = z.union([
  z.object({
    label: z.string().trim().min(1).max(60),
    specs: z.record(z.unknown()).default({}),
    status: z.enum(['active', 'maintenance', 'offline']).default('active'),
  }),
  z.object({
    prefix: z.string().trim().min(1).max(20).default('WS'),
    count: z.number().int().min(1).max(200),
    startIndex: z.number().int().min(1).max(5000).default(1),
    specs: z.record(z.unknown()).default({}),
  }),
]);

opsRouter.post('/rooms/:roomId/workstations', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, [...INFRA_WRITE_PERMS]);
  const roomId = uuid.parse(req.params.roomId);
  const body = workstationCreateBody.parse(req.body);

  const created = await asUser(userId, async (db) => {
    const room = (
      await db.query<{ id: string }>(`select id from campus.exam_rooms where id = $1 and org_id = $2`, [roomId, orgId])
    ).rows[0];
    if (!room) throw notFound('Exam room not found.');

    if ('label' in body) {
      return [
        (
          await db.query(
            `insert into campus.exam_workstations (org_id, room_id, label, specs, status)
             values ($1, $2, $3, $4::jsonb, $5)
             returning id, room_id as "roomId", label, specs, status`,
            [orgId, roomId, body.label, JSON.stringify(body.specs), body.status]
          )
        ).rows[0],
      ];
    }

    const out = [];
    for (let i = 0; i < body.count; i++) {
      const label = `${body.prefix}-${String(body.startIndex + i).padStart(2, '0')}`;
      const row = (
        await db.query(
          `insert into campus.exam_workstations (org_id, room_id, label, specs, status)
           values ($1, $2, $3, $4::jsonb, 'active')
           on conflict (room_id, label) do nothing
           returning id, room_id as "roomId", label, specs, status`,
          [orgId, roomId, label, JSON.stringify(body.specs)]
        )
      ).rows[0];
      if (row) out.push(row);
    }
    return out;
  });

  res.status(201).json(created);
});

opsRouter.patch('/workstations/:workstationId', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, [...INFRA_WRITE_PERMS]);
  const wsId = uuid.parse(req.params.workstationId);
  const body = z
    .object({
      label: z.string().trim().min(1).max(60).optional(),
      specs: z.record(z.unknown()).optional(),
      status: z.enum(['active', 'maintenance', 'offline']).optional(),
    })
    .parse(req.body);

  const row = await asUser(userId, async (db) => {
    const sets: string[] = [];
    const vals: unknown[] = [wsId, orgId];
    if (body.label !== undefined) {
      vals.push(body.label);
      sets.push(`label = $${vals.length}`);
    }
    if (body.specs !== undefined) {
      vals.push(JSON.stringify(body.specs));
      sets.push(`specs = $${vals.length}::jsonb`);
    }
    if (body.status !== undefined) {
      vals.push(body.status);
      sets.push(`status = $${vals.length}`);
    }
    if (sets.length === 0) throw badRequest('No fields provided to update.');
    return (
      await db.query(
        `update campus.exam_workstations set ${sets.join(', ')}
          where id = $1 and org_id = $2
          returning id, room_id as "roomId", label, specs, status`,
        vals
      )
    ).rows[0] ?? null;
  });
  if (!row) throw notFound('Workstation not found.');
  res.json(row);
});

opsRouter.delete('/workstations/:workstationId', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, [...INFRA_WRITE_PERMS]);
  const wsId = uuid.parse(req.params.workstationId);

  const row = await asUser(userId, async (db) => {
    return (
      await db.query(`delete from campus.exam_workstations where id = $1 and org_id = $2 returning id`, [wsId, orgId])
    ).rows[0] ?? null;
  });
  if (!row) throw notFound('Workstation not found.');
  res.status(204).end();
});

// ── 3. Seating & Auto-Seat Generator ────────────────────────────────────────
opsRouter.get('/sessions/:sessionId/seating', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, [...STAFF_READ_PERMS]);
  const sessionId = uuid.parse(req.params.sessionId);

  const rows = await asUser(userId, async (db) => {
    return (
      await db.query<{
        id: string;
        sessionId: string;
        userId: string;
        roomId: string | null;
        roomName: string | null;
        workstationId: string | null;
        workstationLabel: string | null;
        seatNumber: string;
      }>(
        `select es.id,
                es.session_id as "sessionId",
                es.user_id as "userId",
                es.room_id as "roomId",
                r.name as "roomName",
                es.workstation_id as "workstationId",
                w.label as "workstationLabel",
                es.seat_number as "seatNumber"
           from campus.exam_seating es
           left join campus.exam_rooms r on r.id = es.room_id
           left join campus.exam_workstations w on w.id = es.workstation_id
          where es.org_id = $1 and es.session_id = $2
          order by es.seat_number asc`,
        [orgId, sessionId]
      )
    ).rows;
  });

  const people = await peopleInOrg(orgId, rows.map((r) => r.userId));
  res.json(
    rows.map((r) => {
      const p = people.get(r.userId);
      return {
        ...r,
        fullName: p?.fullName ?? null,
        email: p?.email ?? '',
        rollNumber: p?.rollNumber ?? null,
      };
    })
  );
});

const autoSeatBody = z.object({
  prefix: z.string().trim().min(1).max(16).default('S'),
  replaceExisting: z.boolean().default(false),
  prioritizeWorkstations: z.boolean().default(true),
  studentIds: z.array(uuid).max(5000).optional(),
});

opsRouter.post('/sessions/:sessionId/auto-seat', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, [...OPS_WRITE_PERMS]);
  const sessionId = uuid.parse(req.params.sessionId);
  const body = autoSeatBody.parse(req.body ?? {});

  const result = await asUser(userId, async (db) => {
    const session = (
      await db.query<{
        id: string;
        assignment_id: string;
        room_id: string | null;
        lab_practical: boolean;
        seating_capacity: number | null;
        room_code: string | null;
      }>(
        `select s.id, s.assignment_id, s.room_id, s.lab_practical,
                r.seating_capacity, r.code as room_code
           from campus.exam_sessions s
           left join campus.exam_rooms r on r.id = s.room_id
          where s.id = $1 and s.org_id = $2`,
        [sessionId, orgId]
      )
    ).rows[0];
    if (!session) throw notFound('Exam session not found.');
    if (!session.room_id || !session.seating_capacity) {
      throw badRequest('Assign a room with defined capacity to this session before auto-seating.');
    }

    if (body.replaceExisting) {
      await db.query(`delete from campus.exam_seating where org_id = $1 and session_id = $2`, [orgId, sessionId]);
    }

    const existing = (
      await db.query<{ user_id: string; seat_number: string; workstation_id: string | null }>(
        `select user_id, seat_number, workstation_id
           from campus.exam_seating
          where org_id = $1 and session_id = $2`,
        [orgId, sessionId]
      )
    ).rows;
    const alreadySeated = new Set(existing.map((e) => e.user_id));
    const usedSeats = new Set(existing.map((e) => e.seat_number));
    const usedWorkstations = new Set(existing.map((e) => e.workstation_id).filter(Boolean) as string[]);

    const targetRows = body.studentIds?.length
      ? (
          await db.query<{ user_id: string; roll_number: string | null }>(
            `select user_id, roll_number
               from campus.org_memberships
              where org_id = $1 and role = 'student' and status = 'active' and user_id = any($2::uuid[])
              order by roll_number nulls last, user_id asc`,
            [orgId, body.studentIds]
          )
        ).rows
      : (
          await db.query<{ user_id: string; roll_number: string | null }>(
            `select user_id, roll_number
               from campus.assignment_students($1)
              order by roll_number nulls last, user_id asc`,
            [session.assignment_id]
          )
        ).rows;

    const toSeat = targetRows.filter((s) => !alreadySeated.has(s.user_id));
    const remainingCapacity = session.seating_capacity - existing.length;
    if (toSeat.length > remainingCapacity) {
      throw conflict(
        `Insufficient room capacity: ${toSeat.length} students need seats, but only ${Math.max(remainingCapacity, 0)} of ${session.seating_capacity} seats remain.`
      );
    }

    const activeWorkstations =
      body.prioritizeWorkstations
        ? (
            await db.query<{ id: string; label: string }>(
              `select id, label
                 from campus.exam_workstations
                where org_id = $1 and room_id = $2 and status = 'active'
                order by label asc`,
              [orgId, session.room_id]
            )
          ).rows.filter((w) => !usedWorkstations.has(w.id))
        : [];

    if (session.lab_practical && body.prioritizeWorkstations && activeWorkstations.length > 0 && toSeat.length > activeWorkstations.length) {
      throw conflict(
        `Insufficient active lab workstations: ${toSeat.length} students need workstations, only ${activeWorkstations.length} active workstations are free.`
      );
    }

    const inserted = [];
    let seatIdx = 1;
    for (let i = 0; i < toSeat.length; i++) {
      let seatNumber = '';
      do {
        seatNumber = `${body.prefix}-${String(seatIdx++).padStart(2, '0')}`;
      } while (usedSeats.has(seatNumber));
      usedSeats.add(seatNumber);

      const ws = activeWorkstations[i] ?? null;
      const row = (
        await db.query(
          `insert into campus.exam_seating (org_id, session_id, user_id, room_id, workstation_id, seat_number)
           values ($1, $2, $3, $4, $5, $6)
           returning id, session_id as "sessionId", user_id as "userId", room_id as "roomId",
                     workstation_id as "workstationId", seat_number as "seatNumber"`,
          [orgId, sessionId, toSeat[i].user_id, session.room_id, ws?.id ?? null, seatNumber]
        )
      ).rows[0];
      inserted.push(row);
    }

    return {
      seated: inserted.length,
      totalSeated: existing.length + inserted.length,
      capacity: session.seating_capacity,
      seats: inserted,
    };
  });

  res.status(201).json(result);
});

opsRouter.delete('/sessions/:sessionId/seating/:seatId', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, [...OPS_WRITE_PERMS]);
  const sessionId = uuid.parse(req.params.sessionId);
  const seatId = uuid.parse(req.params.seatId);

  const deleted = await asUser(userId, async (db) => {
    return (
      await db.query(
        `delete from campus.exam_seating where id = $1 and session_id = $2 and org_id = $3 returning id`,
        [seatId, sessionId, orgId]
      )
    ).rows[0] ?? null;
  });
  if (!deleted) throw notFound('Seat assignment not found.');
  res.status(204).end();
});

// ── 4. Invigilator Allocation ───────────────────────────────────────────────
opsRouter.get('/sessions/:sessionId/invigilators', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, [...STAFF_READ_PERMS]);
  const sessionId = uuid.parse(req.params.sessionId);

  const rows = await asUser(userId, async (db) => {
    return (
      await db.query<{
        id: string;
        sessionId: string;
        userId: string;
        roleLabel: string;
        assignedBy: string | null;
        createdAt: string;
      }>(
        `select id, session_id as "sessionId", user_id as "userId", role_label as "roleLabel",
                assigned_by as "assignedBy", created_at as "createdAt"
           from campus.exam_invigilators
          where org_id = $1 and session_id = $2
          order by created_at asc`,
        [orgId, sessionId]
      )
    ).rows;
  });

  const people = await peopleInOrg(orgId, rows.map((r) => r.userId));
  res.json(
    rows.map((r) => {
      const p = people.get(r.userId);
      return { ...r, fullName: p?.fullName ?? null, email: p?.email ?? '', role: p?.role ?? 'staff' };
    })
  );
});

opsRouter.post('/sessions/:sessionId/invigilators', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, [...INFRA_WRITE_PERMS]);
  const sessionId = uuid.parse(req.params.sessionId);
  const body = z
    .object({
      userId: uuid,
      roleLabel: z.string().trim().min(1).max(60).default('Invigilator'),
      allowOverlap: z.boolean().default(false),
    })
    .parse(req.body);

  const row = await asUser(userId, async (db) => {
    const session = (
      await db.query<{ starts_at: Date; ends_at: Date }>(
        `select starts_at, ends_at from campus.exam_sessions where id = $1 and org_id = $2`,
        [sessionId, orgId]
      )
    ).rows[0];
    if (!session) throw notFound('Exam session not found.');

    if (!body.allowOverlap) {
      const report = await detectScheduleConflicts(db, orgId, {
        invigilatorIds: [body.userId],
        startsAt: new Date(session.starts_at),
        endsAt: new Date(session.ends_at),
        excludeSessionId: sessionId,
      });
      if (report.invigilatorConflicts.length > 0) {
        throw conflict('Invigilator is already assigned to an overlapping session.', report.invigilatorConflicts);
      }
    }

    return (
      await db.query(
        `insert into campus.exam_invigilators (org_id, session_id, user_id, role_label, assigned_by)
         values ($1, $2, $3, $4, $5)
         returning id, session_id as "sessionId", user_id as "userId", role_label as "roleLabel",
                   assigned_by as "assignedBy", created_at as "createdAt"`,
        [orgId, sessionId, body.userId, body.roleLabel, userId]
      )
    ).rows[0];
  });

  res.status(201).json(row);
});

opsRouter.delete('/sessions/:sessionId/invigilators/:invigilatorId', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, [...INFRA_WRITE_PERMS]);
  const sessionId = uuid.parse(req.params.sessionId);
  const invigilatorId = uuid.parse(req.params.invigilatorId);

  const deleted = await asUser(userId, async (db) => {
    return (
      await db.query(
        `delete from campus.exam_invigilators where id = $1 and session_id = $2 and org_id = $3 returning id`,
        [invigilatorId, sessionId, orgId]
      )
    ).rows[0] ?? null;
  });
  if (!deleted) throw notFound('Invigilator assignment not found.');
  res.status(204).end();
});

// ── 5. Attendance, Check-In, Identity Verification & Start Authorisation ────
opsRouter.get('/assignments/:assignmentId/attendance', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, [...STAFF_READ_PERMS]);
  const assignmentId = uuid.parse(req.params.assignmentId);

  const rows = await asUser(userId, async (db) => {
    const exists = (
      await db.query(`select 1 from campus.assignments where id = $1 and org_id = $2`, [assignmentId, orgId])
    ).rows[0];
    if (!exists) throw notFound('Assignment not found.');

    return (
      await db.query<{
        userId: string;
        rollNumber: string | null;
        attendanceId: string | null;
        sessionId: string | null;
        status: string;
        checkedInAt: string | null;
        identityVerified: boolean;
        verifiedBy: string | null;
        identityNote: string | null;
        startAuthorized: boolean;
        authorizedBy: string | null;
        authorizedAt: string | null;
        lateReason: string | null;
        seatNumber: string | null;
        roomName: string | null;
        admitCardNumber: string | null;
        attemptStatus: string | null;
      }>(
        `with roster as (
           select st.user_id, st.roll_number from campus.assignment_students($2) st
           union
           select ea.user_id, m.roll_number
             from campus.exam_attendance ea
             left join campus.org_memberships m on m.org_id = ea.org_id and m.user_id = ea.user_id
            where ea.org_id = $1 and ea.assignment_id = $2
         )
         select r.user_id as "userId",
                r.roll_number as "rollNumber",
                ea.id as "attendanceId",
                ea.session_id as "sessionId",
                coalesce(ea.status, 'expected') as status,
                ea.checked_in_at as "checkedInAt",
                coalesce(ea.identity_verified, false) as "identityVerified",
                ea.verified_by as "verifiedBy",
                ea.identity_note as "identityNote",
                coalesce(ea.start_authorized, false) as "startAuthorized",
                ea.authorized_by as "authorizedBy",
                ea.authorized_at as "authorizedAt",
                ea.late_reason as "lateReason",
                seat.seat_number as "seatNumber",
                seat.room_name as "roomName",
                ac.card_number as "admitCardNumber",
                att.status as "attemptStatus"
           from roster r
           left join campus.exam_attendance ea
             on ea.org_id = $1 and ea.assignment_id = $2 and ea.user_id = r.user_id
           left join lateral (
             select es.seat_number, rm.name as room_name
               from campus.exam_seating es
               join campus.exam_sessions s on s.id = es.session_id
               left join campus.exam_rooms rm on rm.id = es.room_id
              where es.org_id = $1 and s.assignment_id = $2 and es.user_id = r.user_id
              order by s.starts_at asc
              limit 1
           ) seat on true
           left join campus.admit_cards ac
             on ac.org_id = $1 and ac.assignment_id = $2 and ac.user_id = r.user_id and ac.revoked_at is null
           left join lateral (
             select ta.status
               from public.test_attempts ta
              where ta.org_id = $1 and ta.assignment_id = $2 and ta.user_id = r.user_id
              order by ta.attempt_number desc
              limit 1
           ) att on true
          order by r.roll_number nulls last, r.user_id asc`,
        [orgId, assignmentId]
      )
    ).rows;
  });

  const people = await peopleInOrg(orgId, rows.map((r) => r.userId));
  const items = rows.map((r) => {
    const p = people.get(r.userId);
    return { ...r, fullName: p?.fullName ?? null, email: p?.email ?? '' };
  });

  const summary = {
    total: items.length,
    expected: items.filter((i) => i.status === 'expected').length,
    checkedIn: items.filter((i) => i.status === 'checked_in').length,
    present: items.filter((i) => i.status === 'present').length,
    late: items.filter((i) => i.status === 'late').length,
    absent: items.filter((i) => i.status === 'absent').length,
    excused: items.filter((i) => i.status === 'excused').length,
    identityVerified: items.filter((i) => i.identityVerified).length,
    startAuthorized: items.filter((i) => i.startAuthorized).length,
  };

  res.json({ summary, rows: items });
});

opsRouter.post('/assignments/:assignmentId/check-in', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, [...OPS_WRITE_PERMS]);
  const assignmentId = uuid.parse(req.params.assignmentId);
  const body = z
    .object({
      userId: uuid,
      sessionId: uuid.nullable().optional(),
      status: z.enum(['checked_in', 'present', 'late', 'excused', 'absent']).default('checked_in'),
      lateReason: z.string().trim().max(500).nullable().optional(),
    })
    .parse(req.body);

  const row = await asUser(userId, async (db) => {
    return (
      await db.query(
        `insert into campus.exam_attendance
           (org_id, assignment_id, session_id, user_id, status, checked_in_at, late_reason)
         values ($1, $2, $3, $4, $5, case when $5 in ('checked_in', 'present', 'late') then now() else null end, $6)
         on conflict (assignment_id, user_id) do update set
           session_id = coalesce(excluded.session_id, campus.exam_attendance.session_id),
           status = excluded.status,
           checked_in_at = case
             when excluded.status in ('checked_in', 'present', 'late')
               then coalesce(campus.exam_attendance.checked_in_at, now())
             else campus.exam_attendance.checked_in_at
           end,
           late_reason = coalesce(excluded.late_reason, campus.exam_attendance.late_reason)
         returning id, assignment_id as "assignmentId", session_id as "sessionId", user_id as "userId",
                   status, checked_in_at as "checkedInAt", identity_verified as "identityVerified",
                   start_authorized as "startAuthorized", late_reason as "lateReason"`,
        [orgId, assignmentId, body.sessionId ?? null, body.userId, body.status, body.lateReason ?? null]
      )
    ).rows[0];
  });
  res.json(row);
});

opsRouter.post('/assignments/:assignmentId/verify-identity', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, [...OPS_WRITE_PERMS]);
  const assignmentId = uuid.parse(req.params.assignmentId);
  const body = z
    .object({
      userId: uuid,
      verified: z.boolean(),
      note: z.string().trim().max(500).nullable().optional(),
      sessionId: uuid.nullable().optional(),
    })
    .parse(req.body);

  const row = await asUser(userId, async (db) => {
    return (
      await db.query(
        `insert into campus.exam_attendance
           (org_id, assignment_id, session_id, user_id, status, checked_in_at, identity_verified, verified_by, identity_note)
         values ($1, $2, $3, $4, case when $5 then 'checked_in' else 'expected' end, case when $5 then now() else null end, $5, $6, $7)
         on conflict (assignment_id, user_id) do update set
           session_id = coalesce(excluded.session_id, campus.exam_attendance.session_id),
           identity_verified = excluded.identity_verified,
           verified_by = case when excluded.identity_verified then $6 else null end,
           identity_note = excluded.identity_note
         returning id, assignment_id as "assignmentId", user_id as "userId", status,
                   identity_verified as "identityVerified", verified_by as "verifiedBy", identity_note as "identityNote"`,
        [orgId, assignmentId, body.sessionId ?? null, body.userId, body.verified, userId, body.note ?? null]
      )
    ).rows[0];
  });
  res.json(row);
});

opsRouter.post('/assignments/:assignmentId/authorize-start', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, [...OPS_WRITE_PERMS]);
  const assignmentId = uuid.parse(req.params.assignmentId);
  const body = z
    .object({
      userId: uuid,
      authorized: z.boolean(),
      sessionId: uuid.nullable().optional(),
      requireIdentityVerified: z.boolean().optional(),
      reason: z.string().trim().min(5).max(500).optional(),
    })
    .parse(req.body);

  const wantsOverride = body.authorized && body.requireIdentityVerified === false;
  if (wantsOverride) {
    const canOverride = await isControllerOrOrgManager(userId, orgId);
    if (!canOverride) {
      throw forbidden('Only an Exam Controller or org manager may override identity verification.');
    }
    if (!body.reason) {
      throw badRequest('A reason (at least 5 characters) is required to override identity verification.');
    }
  }

  const row = await asUser(userId, async (db) => {
    let verifiedFlag = false;
    if (body.authorized) {
      const existing = (
        await db.query<{ identity_verified: boolean }>(
          `select identity_verified from campus.exam_attendance
            where org_id = $1 and assignment_id = $2 and user_id = $3`,
          [orgId, assignmentId, body.userId]
        )
      ).rows[0];
      verifiedFlag = Boolean(existing?.identity_verified);
      if (!verifiedFlag) {
        if (!wantsOverride) {
          throw badRequest('Verify student identity before authorizing exam start.');
        }
        await db.query(`select set_config('app.allow_auth_override', 'on', true)`);
      }
    }

    const saved = (
      await db.query(
        `insert into campus.exam_attendance
           (org_id, assignment_id, session_id, user_id, status, checked_in_at, identity_verified, start_authorized, authorized_by, authorized_at)
         values ($1, $2, $3, $4, case when $5 then 'present' else 'checked_in' end, now(), $7, $5, case when $5 then $6::uuid else null end, case when $5 then now() else null end)
         on conflict (assignment_id, user_id) do update set
           session_id = coalesce(excluded.session_id, campus.exam_attendance.session_id),
           start_authorized = excluded.start_authorized,
           authorized_by = case when excluded.start_authorized then $6::uuid else null end,
           authorized_at = case when excluded.start_authorized then now() else null end,
           status = case when excluded.start_authorized and campus.exam_attendance.status in ('expected', 'checked_in')
                         then 'present' else campus.exam_attendance.status end
         returning id, assignment_id as "assignmentId", user_id as "userId", status,
                   identity_verified as "identityVerified", start_authorized as "startAuthorized",
                   authorized_by as "authorizedBy", authorized_at as "authorizedAt"`,
        [orgId, assignmentId, body.sessionId ?? null, body.userId, body.authorized, userId, verifiedFlag]
      )
    ).rows[0];
    return { saved, overrodeIdentity: wantsOverride && !saved.identityVerified };
  });

  if (row.overrodeIdentity) {
    await asSystem((db) =>
      db.query(
        `insert into campus.audit_log (org_id, actor_id, action, entity, entity_id, summary, changes)
         values ($1, $2, 'update', 'exam_attendance', $3, 'Identity verification override on start authorization', $4::jsonb)`,
        [orgId, userId, row.saved.id, JSON.stringify({ userId: body.userId, assignmentId, reason: body.reason })]
      )
    );
  }
  res.json(row.saved);
});

opsRouter.post('/assignments/:assignmentId/mark-absentees', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, [...OPS_WRITE_PERMS]);
  const assignmentId = uuid.parse(req.params.assignmentId);
  const body = z.object({ sessionId: uuid.nullable().optional() }).parse(req.body ?? {});

  const result = await asUser(userId, async (db) => {
    const inserted = (
      await db.query<{ user_id: string }>(
        `insert into campus.exam_attendance (org_id, assignment_id, session_id, user_id, status)
         select $1, $2, $3, st.user_id, 'absent'
           from campus.assignment_students($2) st
          where not exists (
            select 1 from public.test_attempts ta
             where ta.org_id = $1 and ta.assignment_id = $2 and ta.user_id = st.user_id
          )
            and not exists (
              select 1 from campus.exam_attendance ea
               where ea.org_id = $1 and ea.assignment_id = $2 and ea.user_id = st.user_id
                 and ea.status in ('checked_in', 'present', 'late', 'excused', 'absent')
            )
         on conflict (assignment_id, user_id) do update set
           status = 'absent',
           session_id = coalesce(excluded.session_id, campus.exam_attendance.session_id)
         where campus.exam_attendance.status = 'expected'
         returning user_id`,
        [orgId, assignmentId, body.sessionId ?? null]
      )
    ).rows;
    return { markedAbsent: inserted.length, userIds: inserted.map((r) => r.user_id) };
  });

  res.json(result);
});

// ── 6. Admit Cards ──────────────────────────────────────────────────────────
opsRouter.post('/assignments/:assignmentId/admit-cards/generate', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, [...OPS_WRITE_PERMS]);
  const assignmentId = uuid.parse(req.params.assignmentId);
  const body = z.object({ regenerate: z.boolean().default(false) }).parse(req.body ?? {});

  const result = await asUser(userId, async (db) => {
    const assignment = (
      await db.query<{ id: string }>(`select id from campus.assignments where id = $1 and org_id = $2`, [assignmentId, orgId])
    ).rows[0];
    if (!assignment) throw notFound('Assignment not found.');

    const students = (
      await db.query<{ user_id: string; room_label: string | null; seat_number: string | null }>(
        `select st.user_id,
                case when rm.name is not null and c.name is not null then c.name || ' — ' || rm.name
                     when rm.name is not null then rm.name
                     else null end as room_label,
                seat.seat_number
           from campus.assignment_students($2) st
           left join lateral (
             select es.room_id, es.seat_number
               from campus.exam_seating es
               join campus.exam_sessions s on s.id = es.session_id
              where es.org_id = $1 and s.assignment_id = $2 and es.user_id = st.user_id
              order by s.starts_at asc
              limit 1
           ) seat on true
           left join campus.exam_rooms rm on rm.id = seat.room_id
           left join campus.exam_centres c on c.id = rm.centre_id`,
        [orgId, assignmentId]
      )
    ).rows;

    let generated = 0;
    let updated = 0;
    for (const s of students) {
      const cardNumber = generateCardNumber();
      const verificationCode = generateVerificationCode();
      const resRow = await db.query<{ inserted: boolean }>(
        body.regenerate
          ? `insert into campus.admit_cards
               (org_id, assignment_id, user_id, card_number, verification_code, room_label, seat_number, issued_by, issued_at, revoked_at)
             values ($1, $2, $3, $4, $5, $6, $7, $8, now(), null)
             on conflict (assignment_id, user_id) do update set
               verification_code = excluded.verification_code,
               room_label = excluded.room_label,
               seat_number = excluded.seat_number,
               issued_by = excluded.issued_by,
               issued_at = now(),
               revoked_at = null
             returning (xmax = 0) as inserted`
          : `insert into campus.admit_cards
               (org_id, assignment_id, user_id, card_number, verification_code, room_label, seat_number, issued_by)
             values ($1, $2, $3, $4, $5, $6, $7, $8)
             on conflict (assignment_id, user_id) do nothing
             returning true as inserted`,
        [orgId, assignmentId, s.user_id, cardNumber, verificationCode, s.room_label, s.seat_number, userId]
      );
      if (resRow.rows[0]?.inserted) generated++;
      else if (resRow.rows[0]) updated++;
    }

    return { totalEligible: students.length, generated, updated };
  });

  res.status(201).json(result);
});

opsRouter.get('/assignments/:assignmentId/admit-cards', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, [...STAFF_READ_PERMS]);
  const assignmentId = uuid.parse(req.params.assignmentId);

  const rows = await asUser(userId, async (db) => {
    return (
      await db.query<{
        id: string;
        assignmentId: string;
        assignmentTitle: string;
        opensAt: string;
        closesAt: string;
        userId: string;
        cardNumber: string;
        verificationCode: string;
        roomLabel: string | null;
        seatNumber: string | null;
        issuedAt: string;
        revokedAt: string | null;
        orgName: string;
      }>(
        `select ac.id,
                ac.assignment_id as "assignmentId",
                a.title as "assignmentTitle",
                a.opens_at as "opensAt",
                a.closes_at as "closesAt",
                ac.user_id as "userId",
                ac.card_number as "cardNumber",
                ac.verification_code as "verificationCode",
                ac.room_label as "roomLabel",
                ac.seat_number as "seatNumber",
                ac.issued_at as "issuedAt",
                ac.revoked_at as "revokedAt",
                o.name as "orgName"
           from campus.admit_cards ac
           join campus.assignments a on a.id = ac.assignment_id
           join campus.organizations o on o.id = ac.org_id
          where ac.org_id = $1 and ac.assignment_id = $2
          order by ac.card_number asc`,
        [orgId, assignmentId]
      )
    ).rows;
  });

  const people = await peopleInOrg(orgId, rows.map((r) => r.userId));
  res.json(
    rows.map((r) => {
      const p = people.get(r.userId);
      return {
        ...r,
        fullName: p?.fullName ?? null,
        email: p?.email ?? '',
        rollNumber: p?.rollNumber ?? null,
      };
    })
  );
});

opsRouter.post('/assignments/:assignmentId/admit-cards/:cardId/revoke', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, [...OPS_WRITE_PERMS]);
  const assignmentId = uuid.parse(req.params.assignmentId);
  const cardId = uuid.parse(req.params.cardId);

  const row = await asUser(userId, async (db) => {
    return (
      await db.query(
        `update campus.admit_cards
            set revoked_at = now()
          where id = $1 and assignment_id = $2 and org_id = $3
          returning id, revoked_at as "revokedAt"`,
        [cardId, assignmentId, orgId]
      )
    ).rows[0] ?? null;
  });
  if (!row) throw notFound('Admit card not found.');
  res.json(row);
});

// Student-only self access to their own admit card
opsRouter.get('/my-admit-card/:assignmentId', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const assignmentId = uuid.parse(req.params.assignmentId);

  const card = await asUser(userId, async (db) => {
    const member = (
      await db.query<{ role: string }>(
        `select role::text as role from campus.org_memberships
          where org_id = $1 and user_id = $2 and status = 'active'`,
        [orgId, userId]
      )
    ).rows[0];
    if (!member) throw forbidden();
    if (member.role !== 'student') {
      throw forbidden('This endpoint is restricted to students viewing their own admit card.');
    }

    return (
      await db.query<{
        id: string;
        assignmentId: string;
        assignmentTitle: string;
        instructions: string | null;
        opensAt: string;
        closesAt: string;
        durationSeconds: number | null;
        cardNumber: string;
        verificationCode: string;
        roomLabel: string | null;
        seatNumber: string | null;
        issuedAt: string;
        orgName: string;
        rollNumber: string | null;
      }>(
        `select ac.id,
                ac.assignment_id as "assignmentId",
                a.title as "assignmentTitle",
                a.instructions,
                a.opens_at as "opensAt",
                a.closes_at as "closesAt",
                a.duration_seconds as "durationSeconds",
                ac.card_number as "cardNumber",
                ac.verification_code as "verificationCode",
                ac.room_label as "roomLabel",
                ac.seat_number as "seatNumber",
                ac.issued_at as "issuedAt",
                o.name as "orgName",
                m.roll_number as "rollNumber"
           from campus.admit_cards ac
           join campus.assignments a on a.id = ac.assignment_id
           join campus.organizations o on o.id = ac.org_id
           join campus.org_memberships m on m.org_id = ac.org_id and m.user_id = ac.user_id
          where ac.org_id = $1
            and ac.assignment_id = $2
            and ac.user_id = $3
            and ac.revoked_at is null`,
        [orgId, assignmentId, userId]
      )
    ).rows[0] ?? null;
  });

  if (!card) throw notFound('No active admit card issued for this exam.');
  const people = await peopleInOrg(orgId, [userId]);
  const self = people.get(userId);
  res.json({
    ...card,
    fullName: self?.fullName ?? null,
    email: self?.email ?? '',
  });
});

// ── 7. Live Operations, Interruptions & Audited Attempt Reopen ──────────────
opsRouter.post('/sessions/:sessionId/delay', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, [...OPS_WRITE_PERMS]);
  const sessionId = uuid.parse(req.params.sessionId);
  const body = z
    .object({
      delayMinutes: z.number().int().min(1).max(1440),
      reason: z.string().trim().min(3).max(2000),
      severity: z.enum(['low', 'medium', 'high', 'critical']).default('medium'),
    })
    .parse(req.body);

  const result = await asUser(userId, async (db) => {
    const session = (
      await db.query<{
        id: string;
        assignment_id: string;
        status: string;
        starts_at: string;
        ends_at: string;
        delay_minutes: number;
      }>(
        `update campus.exam_sessions
            set starts_at = starts_at + make_interval(mins => $3),
                ends_at = ends_at + make_interval(mins => $3),
                delay_minutes = delay_minutes + $3,
                status = case when status in ('scheduled', 'delayed') then 'delayed' else status end
          where id = $1 and org_id = $2
            and status in ('scheduled', 'delayed', 'active', 'paused')
          returning id, assignment_id, status, starts_at, ends_at, delay_minutes`,
        [sessionId, orgId, body.delayMinutes]
      )
    ).rows[0];
    if (!session) throw notFound('Active or scheduled exam session not found.');

    const interruption = (
      await db.query(
        `insert into campus.exam_interruptions
           (org_id, assignment_id, session_id, kind, severity, reason, actor_id)
         values ($1, $2, $3, 'delayed_start', $4, $5, $6)
         returning id, kind, severity, reason, started_at as "startedAt"`,
        [orgId, session.assignment_id, sessionId, body.severity, body.reason, userId]
      )
    ).rows[0];

    return {
      session: {
        id: session.id,
        assignmentId: session.assignment_id,
        status: session.status,
        startsAt: session.starts_at,
        endsAt: session.ends_at,
        delayMinutes: session.delay_minutes,
      },
      interruption,
    };
  });

  res.json(result);
});

/**
 * Open attempts belonging to a session: the students seated or checked in to it.
 * With nobody listed, the whole assignment only if this is its one session.
 * Call with system access after RLS has proven the session.
 */
async function sessionAttemptIds(db: Db, orgId: string, sessionId: string, assignmentId: string): Promise<string[]> {
  const { rows } = await db.query<{ id: string }>(
    `with roster as (
       select user_id from campus.exam_seating where session_id = $1 and org_id = $2
       union select user_id from campus.exam_attendance where session_id = $1 and org_id = $2
     )
     select t.id from public.test_attempts t
      where t.org_id = $2 and t.assignment_id = $3 and t.status = 'in_progress'
        and (t.user_id in (select user_id from roster)
             or (not exists (select 1 from roster)
                 and not exists (select 1 from campus.exam_sessions o
                                  where o.assignment_id = $3 and o.id <> $1 and o.status <> 'cancelled')))`,
    [sessionId, orgId, assignmentId]
  );
  return rows.map((r) => r.id);
}

opsRouter.post('/sessions/:sessionId/pause', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, [...OPS_WRITE_PERMS]);
  const sessionId = uuid.parse(req.params.sessionId);
  const body = z
    .object({
      reason: z.string().trim().min(3).max(1000),
      severity: z.enum(['low', 'medium', 'high', 'critical']).default('high'),
    })
    .parse(req.body);

  const result = await asUser(userId, async (db) => {
    const session = (
      await db.query<{ id: string; assignment_id: string; status: string; pause_reason: string; paused_at: string }>(
        `update campus.exam_sessions
            set status = 'paused', pause_reason = $3, paused_at = now()
          where id = $1 and org_id = $2
            and status in ('active', 'scheduled', 'delayed')
          returning id, assignment_id, status, pause_reason, paused_at`,
        [sessionId, orgId, body.reason]
      )
    ).rows[0];
    if (!session) throw notFound('Exam session cannot be paused (not found or already completed/cancelled/paused).');

    const interruption = (
      await db.query(
        `insert into campus.exam_interruptions
           (org_id, assignment_id, session_id, kind, severity, reason, actor_id)
         values ($1, $2, $3, 'emergency_pause', $4, $5, $6)
         returning id, kind, severity, reason, started_at as "startedAt"`,
        [orgId, session.assignment_id, sessionId, body.severity, body.reason, userId]
      )
    ).rows[0];

    return {
      session: {
        id: session.id,
        assignmentId: session.assignment_id,
        status: session.status,
        pauseReason: session.pause_reason,
        pausedAt: session.paused_at,
      },
      interruption,
    };
  });

  // The session is proven above (RLS); now stop the students' clocks.
  const pausedAttempts = await asSystem(async (db) =>
    pauseAttempts(db, await sessionAttemptIds(db, orgId, sessionId, result.session.assignmentId), userId, sessionId));

  res.json({ ...result, pausedAttempts });
});

opsRouter.post('/sessions/:sessionId/resume', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, [...OPS_WRITE_PERMS]);
  const sessionId = uuid.parse(req.params.sessionId);
  const body = z
    .object({
      resolutionNote: z.string().trim().max(2000).optional(),
      extendMinutes: z.number().int().min(0).max(360).default(0),
    })
    .parse(req.body ?? {});

  const result = await asUser(userId, async (db) => {
    const session = (
      await db.query<{ id: string; assignment_id: string; status: string; ends_at: string; resumed_at: string }>(
        `update campus.exam_sessions
            set status = 'active',
                resumed_at = now(),
                ends_at = ends_at + make_interval(mins => $3),
                overdue_flagged_at = case when $3 > 0 then null else overdue_flagged_at end
          where id = $1 and org_id = $2 and status = 'paused'
          returning id, assignment_id, status, ends_at, resumed_at`,
        [sessionId, orgId, body.extendMinutes]
      )
    ).rows[0];
    if (!session) throw notFound('Paused exam session not found.');

    const resolved = (
      await db.query(
        `update campus.exam_interruptions
            set resolved_at = now(),
                resolution_note = coalesce($3, 'Session resumed')
          where org_id = $1 and session_id = $2 and kind = 'emergency_pause' and resolved_at is null
          returning id, resolved_at as "resolvedAt"`,
        [orgId, sessionId, body.resolutionNote ?? null]
      )
    ).rows;

    return {
      session: {
        id: session.id,
        assignmentId: session.assignment_id,
        status: session.status,
        endsAt: session.ends_at,
        resumedAt: session.resumed_at,
      },
      resolvedInterruptions: resolved.length,
    };
  });

  const attempts = await asSystem(async (db) => {
    const { rows } = await db.query<{ id: string }>(
      `select id from public.test_attempts where paused_session_id = $1 and org_id = $2 and status = 'in_progress'`,
      [sessionId, orgId]
    );
    const resumed = await resumeAttempts(db, rows.map((r) => r.id));
    let extended: string[] = [];
    if (body.extendMinutes > 0) {
      extended = await extendAttempts(db, await sessionAttemptIds(db, orgId, sessionId, result.session.assignmentId), body.extendMinutes);
      // One audit row per student; adjustments hold at most 240 minutes.
      await db.query(
        `insert into campus.attempt_adjustments (org_id, attempt_id, kind, minutes, reason, actor_id)
         select $1, x, 'extend', least($3::int, 240), $4, $5 from unnest($2::uuid[]) as x`,
        [orgId, extended, body.extendMinutes, body.resolutionNote || 'Exam session extended', userId]
      );
    }
    return { resumedAttempts: resumed, extendedAttempts: extended.length };
  });

  res.json({ ...result, ...attempts });
});

opsRouter.post('/sessions/:sessionId/reschedule', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireRescheduleOrReopenPerm(userId, orgId);
  const sessionId = uuid.parse(req.params.sessionId);
  const body = z
    .object({
      startsAt: z.coerce.date(),
      endsAt: z.coerce.date(),
      roomId: uuid.nullable().optional(),
      reason: z.string().trim().min(3).max(2000),
      allowConflicts: z.boolean().default(false),
    })
    .refine((v) => v.endsAt > v.startsAt, { path: ['endsAt'], message: 'End time must be after start time.' })
    .parse(req.body);

  const result = await asUser(userId, async (db) => {
    const existing = (
      await db.query<{ assignment_id: string; room_id: string | null; status: string }>(
        `select assignment_id, room_id, status from campus.exam_sessions where id = $1 and org_id = $2 for update`,
        [sessionId, orgId]
      )
    ).rows[0];
    if (!existing) throw notFound('Exam session not found.');
    if (existing.status === 'completed' || existing.status === 'cancelled') {
      throw conflict(`Cannot reschedule a ${existing.status} exam session.`);
    }

    const targetRoomId = body.roomId === undefined ? existing.room_id : body.roomId;
    await lockRooms(db, orgId, [existing.room_id, targetRoomId]);
    if (!body.allowConflicts) {
      const report = await detectScheduleConflicts(db, orgId, {
        assignmentId: existing.assignment_id,
        roomId: targetRoomId,
        startsAt: body.startsAt,
        endsAt: body.endsAt,
        excludeSessionId: sessionId,
      });
      if (report.hasConflicts) throw conflict('Reschedule introduces conflicts.', report);
    }

    const session = (
      await db.query(
        `update campus.exam_sessions
            set starts_at = $3,
                ends_at = $4,
                room_id = $5,
                status = 'scheduled',
                delay_minutes = 0,
                pause_reason = null,
                overdue_flagged_at = null
          where id = $1 and org_id = $2 and status not in ('completed', 'cancelled')
          returning id, assignment_id as "assignmentId", room_id as "roomId",
                    starts_at as "startsAt", ends_at as "endsAt", status`,
        [sessionId, orgId, body.startsAt, body.endsAt, targetRoomId]
      )
    ).rows[0];
    if (!session) throw conflict('Exam session can no longer be rescheduled.');

    const interruption = (
      await db.query(
        `insert into campus.exam_interruptions
           (org_id, assignment_id, session_id, kind, severity, reason, actor_id, resolved_at, resolution_note)
         values ($1, $2, $3, 'reschedule', 'medium', $4, $5, now(), 'Rescheduled session window')
         returning id, kind, reason, created_at as "createdAt"`,
        [orgId, existing.assignment_id, sessionId, body.reason, userId]
      )
    ).rows[0];

    return { session, interruption };
  });

  res.json(result);
});

opsRouter.post('/attempts/:attemptId/reopen', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireRescheduleOrReopenPerm(userId, orgId);
  const attemptId = uuid.parse(req.params.attemptId);
  const body = z
    .object({
      reason: z.string().trim().min(5).max(2000),
      extraMinutes: z.number().int().min(0).max(360).default(15),
      reopenedUntil: z.coerce.date().optional(),
    })
    .parse(req.body);

  if (body.reopenedUntil && body.reopenedUntil.getTime() > Date.now() + 360 * 60_000) {
    throw badRequest('Reopened expiry cannot exceed 360 minutes from now.');
  }

  // First prove access via asUser (RLS checks org_id + permission)
  const target = await asUser(userId, async (db) => {
    return (
      await db.query<{
        id: string;
        org_id: string;
        assignment_id: string | null;
        user_id: string;
        status: string;
        started_at: string;
        expires_at: string;
        submitted_at: string | null;
        current_section: number;
        section_started_at: string | null;
        question_order: { sections?: Array<{ id: string; durationSeconds: number }> } | null;
      }>(
        `select id, org_id, assignment_id, user_id, status, started_at, expires_at, submitted_at,
                current_section, section_started_at, question_order
           from public.test_attempts
          where id = $1 and org_id = $2`,
        [attemptId, orgId]
      )
    ).rows[0] ?? null;
  });

  if (!target || !target.assignment_id) {
    throw notFound('College exam attempt not found.');
  }
  if (target.status !== 'completed') {
    throw badRequest('Only completed attempts can be reopened.');
  }

  // Execute explicit audited reopen inside a system transaction with SET LOCAL app.allow_reopen = 'on'
  const result = await asSystem(async (db) => {
    const policy = (
      await db.query<{ grade_locked: boolean }>(
        `select grade_locked from campus.assignment_eval_policies where org_id = $1 and assignment_id = $2`,
        [orgId, target.assignment_id]
      )
    ).rows[0];
    if (policy?.grade_locked) {
      throw new HttpError(423, 'Grades are locked for this assignment. Unlock grades before reopening an attempt.', undefined, 'GRADES_LOCKED');
    }
    const assign = (
      await db.query<{ results_released_at: string | null }>(
        `select results_released_at from campus.assignments where id = $1 and org_id = $2`,
        [target.assignment_id, orgId]
      )
    ).rows[0];
    if (assign?.results_released_at) {
      throw conflict('Results have already been released for this assignment; attempts cannot be reopened.');
    }

    await db.query(`select set_config('app.allow_reopen', 'on', true)`);

    const reopenedUntil = body.reopenedUntil ?? new Date(Date.now() + Math.max(body.extraMinutes, 5) * 60_000);
    const minValidExpiry = new Date(new Date(target.started_at).getTime() + 60_000);
    const finalExpiry = reopenedUntil > minValidExpiry ? reopenedUntil : minValidExpiry;

    const section = reopenedSectionClock(target, finalExpiry);

    // Atomically transition attempt FIRST before writing reopen audit records.
    const attempt = (
      await db.query(
        `update public.test_attempts
            set status = 'in_progress',
                submitted_at = null,
                submit_reason = null,
                expires_at = $3,
                current_section = coalesce($4::int, current_section),
                section_started_at = coalesce($5::timestamptz, section_started_at),
                paused_at = null,
                paused_by = null,
                paused_session_id = null
          where id = $1 and org_id = $2 and status = 'completed'
          returning id, status, expires_at as "expiresAt"`,
        [attemptId, orgId, finalExpiry, section?.index ?? null, section?.startedAt.toISOString() ?? null]
      )
    ).rows[0];
    if (!attempt) {
      throw conflict('This attempt is no longer completed and cannot be reopened.');
    }

    const reopening = (
      await db.query(
        `insert into campus.attempt_reopenings
           (org_id, assignment_id, attempt_id, user_id, reason, extra_minutes, reopened_until, authorized_by)
         values ($1, $2, $3, $4, $5, $6, $7, $8)
         returning id, assignment_id as "assignmentId", attempt_id as "attemptId", user_id as "userId",
                   reason, extra_minutes as "extraMinutes", reopened_until as "reopenedUntil",
                   authorized_by as "authorizedBy", created_at as "createdAt"`,
        [orgId, target.assignment_id, attemptId, target.user_id, body.reason, body.extraMinutes, finalExpiry, userId]
      )
    ).rows[0];

    await db.query(
      `insert into campus.exam_interruptions
         (org_id, assignment_id, kind, severity, reason, actor_id, resolved_at, resolution_note)
       values ($1, $2, 'reopen', 'medium', $3, $4, now(), $5)`,
      [orgId, target.assignment_id, body.reason, userId, `Attempt ${attemptId} reopened until ${finalExpiry.toISOString()}`]
    );

    return { attempt, reopening };
  });

  res.status(201).json(result);
});

opsRouter.get('/reopenings', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, [...STAFF_READ_PERMS]);

  const rows = await asUser(userId, async (db) => {
    return (
      await db.query<{
        id: string;
        assignmentId: string;
        assignmentTitle: string;
        attemptId: string;
        userId: string;
        reason: string;
        extraMinutes: number;
        reopenedUntil: string | null;
        authorizedBy: string | null;
        createdAt: string;
      }>(
        `select ar.id,
                ar.assignment_id as "assignmentId",
                a.title as "assignmentTitle",
                ar.attempt_id as "attemptId",
                ar.user_id as "userId",
                ar.reason,
                ar.extra_minutes as "extraMinutes",
                ar.reopened_until as "reopenedUntil",
                ar.authorized_by as "authorizedBy",
                ar.created_at as "createdAt"
           from campus.attempt_reopenings ar
           join campus.assignments a on a.id = ar.assignment_id
          where ar.org_id = $1
          order by ar.created_at desc
          limit 100`,
        [orgId]
      )
    ).rows;
  });

  const people = await peopleInOrg(orgId, rows.flatMap((r) => [r.userId, r.authorizedBy]));
  res.json(
    rows.map((r) => ({
      ...r,
      studentName: people.get(r.userId)?.fullName ?? null,
      studentEmail: people.get(r.userId)?.email ?? '',
      authorizedByName: r.authorizedBy ? (people.get(r.authorizedBy)?.fullName ?? people.get(r.authorizedBy)?.email ?? null) : null,
    }))
  );
});

opsRouter.get('/interruptions', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, [...STAFF_READ_PERMS]);
  const q = z
    .object({
      openOnly: z.enum(['true', 'false']).optional(),
      kind: z.enum(['delayed_start', 'emergency_pause', 'reschedule', 'technical_issue', 'network_outage', 'reopen']).optional(),
      severity: z.enum(['low', 'medium', 'high', 'critical']).optional(),
      sessionId: uuid.optional(),
      assignmentId: uuid.optional(),
    })
    .parse(req.query);

  const rows = await asUser(userId, async (db) => {
    return (
      await db.query<{
        id: string;
        assignmentId: string | null;
        assignmentTitle: string | null;
        sessionId: string | null;
        sessionLabel: string | null;
        kind: string;
        severity: string;
        reason: string;
        startedAt: string;
        resolvedAt: string | null;
        resolutionNote: string | null;
        actorId: string | null;
        createdAt: string;
      }>(
        `select ir.id,
                ir.assignment_id as "assignmentId",
                a.title as "assignmentTitle",
                ir.session_id as "sessionId",
                s.session_label as "sessionLabel",
                ir.kind,
                ir.severity,
                ir.reason,
                ir.started_at as "startedAt",
                ir.resolved_at as "resolvedAt",
                ir.resolution_note as "resolutionNote",
                ir.actor_id as "actorId",
                ir.created_at as "createdAt"
           from campus.exam_interruptions ir
           left join campus.assignments a on a.id = ir.assignment_id
           left join campus.exam_sessions s on s.id = ir.session_id
          where ir.org_id = $1
            and ($2::boolean is not true or ir.resolved_at is null)
            and ($3::text is null or ir.kind = $3)
            and ($4::text is null or ir.severity = $4)
            and ($5::uuid is null or ir.session_id = $5)
            and ($6::uuid is null or ir.assignment_id = $6)
          order by (ir.resolved_at is not null) asc, ir.created_at desc
          limit 200`,
        [orgId, q.openOnly === 'true', q.kind ?? null, q.severity ?? null, q.sessionId ?? null, q.assignmentId ?? null]
      )
    ).rows;
  });

  const people = await peopleInOrg(orgId, rows.map((r) => r.actorId));
  res.json(
    rows.map((r) => ({
      ...r,
      actorName: r.actorId ? (people.get(r.actorId)?.fullName ?? people.get(r.actorId)?.email ?? null) : null,
    }))
  );
});

opsRouter.post('/interruptions', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, [...OPS_WRITE_PERMS]);
  const body = z
    .object({
      assignmentId: uuid.nullable().optional(),
      sessionId: uuid.nullable().optional(),
      kind: z.enum(['delayed_start', 'emergency_pause', 'reschedule', 'technical_issue', 'network_outage', 'reopen']),
      severity: z.enum(['low', 'medium', 'high', 'critical']).default('medium'),
      reason: z.string().trim().min(3).max(2000),
      startedAt: z.coerce.date().optional(),
    })
    .parse(req.body);

  const row = await asUser(userId, async (db) => {
    return (
      await db.query(
        `insert into campus.exam_interruptions
           (org_id, assignment_id, session_id, kind, severity, reason, started_at, actor_id)
         values ($1, $2, $3, $4, $5, $6, coalesce($7, now()), $8)
         returning id, assignment_id as "assignmentId", session_id as "sessionId", kind, severity,
                   reason, started_at as "startedAt", resolved_at as "resolvedAt", actor_id as "actorId"`,
        [orgId, body.assignmentId ?? null, body.sessionId ?? null, body.kind, body.severity, body.reason, body.startedAt ?? null, userId]
      )
    ).rows[0];
  });
  res.status(201).json(row);
});

opsRouter.patch('/interruptions/:interruptionId', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, [...OPS_WRITE_PERMS]);
  const id = uuid.parse(req.params.interruptionId);
  const body = z
    .object({
      severity: z.enum(['low', 'medium', 'high', 'critical']).optional(),
      resolve: z.boolean().optional(),
      resolutionNote: z.string().trim().max(2000).nullable().optional(),
    })
    .parse(req.body);

  const row = await asUser(userId, async (db) => {
    const sets: string[] = [];
    const vals: unknown[] = [id, orgId];
    if (body.severity !== undefined) {
      vals.push(body.severity);
      sets.push(`severity = $${vals.length}`);
    }
    if (body.resolutionNote !== undefined) {
      vals.push(body.resolutionNote);
      sets.push(`resolution_note = $${vals.length}`);
    }
    if (body.resolve === true) {
      sets.push(`resolved_at = coalesce(resolved_at, now())`);
    } else if (body.resolve === false) {
      sets.push(`resolved_at = null`);
    }
    if (sets.length === 0) throw badRequest('No fields provided to update.');
    return (
      await db.query(
        `update campus.exam_interruptions set ${sets.join(', ')}
          where id = $1 and org_id = $2
          returning id, kind, severity, reason, started_at as "startedAt",
                    resolved_at as "resolvedAt", resolution_note as "resolutionNote"`,
        vals
      )
    ).rows[0] ?? null;
  });
  if (!row) throw notFound('Interruption record not found.');
  res.json(row);
});

// ── 8. Accommodations v2 (Fixed / % / Separate Attempt) ─────────────────────
opsRouter.get('/assignments/:assignmentId/accommodations-v2', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, [...STAFF_READ_PERMS]);
  const assignmentId = uuid.parse(req.params.assignmentId);

  const rows = await asUser(userId, async (db) => {
    return (
      await db.query<{
        id: string;
        assignmentId: string;
        userId: string;
        extraPercent: number;
        extraMinutesFixed: number;
        separateAttemptAllowed: boolean;
        note: string | null;
        altArrangementNote: string | null;
        updatedAt: string;
      }>(
        `select id,
                assignment_id as "assignmentId",
                user_id as "userId",
                extra_percent as "extraPercent",
                extra_minutes_fixed as "extraMinutesFixed",
                separate_attempt_allowed as "separateAttemptAllowed",
                note,
                alt_arrangement_note as "altArrangementNote",
                updated_at as "updatedAt"
           from campus.assignment_accommodations
          where org_id = $1 and assignment_id = $2
          order by updated_at desc`,
        [orgId, assignmentId]
      )
    ).rows;
  });

  const people = await peopleInOrg(orgId, rows.map((r) => r.userId));
  res.json(
    rows.map((r) => {
      const p = people.get(r.userId);
      return { ...r, fullName: p?.fullName ?? null, email: p?.email ?? '', rollNumber: p?.rollNumber ?? null };
    })
  );
});

opsRouter.get('/assignments/:assignmentId/accommodations-v2/:studentId', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const assignmentId = uuid.parse(req.params.assignmentId);
  const studentId = uuid.parse(req.params.studentId);

  if (studentId !== userId) {
    await requireAnyPermission(userId, orgId, [...STAFF_READ_PERMS]);
  }

  const row = await asUser(userId, async (db) => {
    return (
      await db.query(
        `select id,
                assignment_id as "assignmentId",
                user_id as "userId",
                extra_percent as "extraPercent",
                extra_minutes_fixed as "extraMinutesFixed",
                separate_attempt_allowed as "separateAttemptAllowed",
                note,
                alt_arrangement_note as "altArrangementNote",
                updated_at as "updatedAt"
           from campus.assignment_accommodations
          where org_id = $1 and assignment_id = $2 and user_id = $3`,
        [orgId, assignmentId, studentId]
      )
    ).rows[0] ?? null;
  });
  if (!row) throw notFound('No accommodation configured for this student.');
  res.json(row);
});

const accommodationV2Body = z
  .object({
    extraPercent: z.number().int().min(0).max(100).default(0),
    extraMinutesFixed: z.number().int().min(0).max(360).default(0),
    separateAttemptAllowed: z.boolean().default(false),
    note: z.string().trim().max(500).nullable().optional(),
    altArrangementNote: z.string().trim().max(1000).nullable().optional(),
  })
  .refine(
    (v) => v.extraPercent > 0 || v.extraMinutesFixed > 0 || v.separateAttemptAllowed || Boolean(v.altArrangementNote?.trim()),
    { message: 'Provide extra time, separate-attempt allowance, or an alternative arrangement note.' }
  );

opsRouter.put('/assignments/:assignmentId/accommodations-v2/:studentId', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requirePermission(userId, orgId, 'assessments.create');
  const assignmentId = uuid.parse(req.params.assignmentId);
  const studentId = uuid.parse(req.params.studentId);
  const body = accommodationV2Body.parse(req.body);

  const row = await asUser(userId, async (db) => {
    const exists = (await db.query(`select 1 from campus.assignments where id = $1 and org_id = $2`, [assignmentId, orgId])).rowCount;
    if (!exists) throw notFound('Assignment not found.');
    const enrolled = (await db.query(`select 1 from campus.assignment_students($1) where user_id = $2`, [assignmentId, studentId])).rowCount;
    if (!enrolled) throw badRequest('That student is not assigned to this exam.');
    return (
      await db.query(
        `insert into campus.assignment_accommodations
           (org_id, assignment_id, user_id, extra_percent, extra_minutes_fixed, separate_attempt_allowed, note, alt_arrangement_note, created_by)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         on conflict (assignment_id, user_id) do update set
           extra_percent = excluded.extra_percent,
           extra_minutes_fixed = excluded.extra_minutes_fixed,
           separate_attempt_allowed = excluded.separate_attempt_allowed,
           note = excluded.note,
           alt_arrangement_note = excluded.alt_arrangement_note
         returning id, assignment_id as "assignmentId", user_id as "userId",
                   extra_percent as "extraPercent", extra_minutes_fixed as "extraMinutesFixed",
                   separate_attempt_allowed as "separateAttemptAllowed", note,
                   alt_arrangement_note as "altArrangementNote", updated_at as "updatedAt"`,
        [
          orgId,
          assignmentId,
          studentId,
          body.extraPercent,
          body.extraMinutesFixed,
          body.separateAttemptAllowed,
          body.note ?? null,
          body.altArrangementNote ?? null,
          userId,
        ]
      )
    ).rows[0];
  });
  res.json(row);
});

opsRouter.delete('/assignments/:assignmentId/accommodations-v2/:studentId', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requirePermission(userId, orgId, 'assessments.create');
  const assignmentId = uuid.parse(req.params.assignmentId);
  const studentId = uuid.parse(req.params.studentId);

  const deleted = await asUser(userId, async (db) => {
    return (
      await db.query(
        `delete from campus.assignment_accommodations
          where org_id = $1 and assignment_id = $2 and user_id = $3
          returning id`,
        [orgId, assignmentId, studentId]
      )
    ).rows[0] ?? null;
  });
  if (!deleted) throw notFound('Accommodation not found.');
  res.status(204).end();
});

// ── 9. Manual Scheduler Tick Trigger ────────────────────────────────────────
opsRouter.post('/scheduler/tick', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, ['assessments.create', 'org.manage']);

  const result = await asUser(userId, (db) => runExamOpsTick(db, orgId));
  res.json(result);
});

// ── 10. Centre-Wise Attendance & Incident Report ────────────────────────────
opsRouter.get('/reports/centres', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, ['reports.view', 'assessments.create', 'assessments.invigilate', 'audit.view']);

  const rows = await asUser(userId, async (db) => {
    return (
      await db.query(
        `select c.id as "centreId",
                c.name as "centreName",
                c.code as "centreCode",
                c.status,
                (select count(*)::int from campus.exam_rooms r where r.centre_id = c.id and r.status <> 'archived') as "roomCount",
                (select coalesce(sum(r.seating_capacity), 0)::int from campus.exam_rooms r where r.centre_id = c.id and r.status <> 'archived') as "totalCapacity",
                (select count(*)::int
                   from campus.exam_sessions s
                   join campus.exam_rooms r on r.id = s.room_id
                  where s.org_id = $1 and r.centre_id = c.id) as "sessionCount",
                (select count(*)::int
                   from campus.exam_seating es
                   join campus.exam_rooms r on r.id = es.room_id
                  where es.org_id = $1 and r.centre_id = c.id) as "seatedCount",
                (select count(*)::int
                   from campus.exam_attendance ea
                   join campus.exam_sessions s on s.id = ea.session_id
                   join campus.exam_rooms r on r.id = s.room_id
                  where ea.org_id = $1 and r.centre_id = c.id and ea.status in ('checked_in', 'present', 'late')) as "presentCount",
                (select count(*)::int
                   from campus.exam_attendance ea
                   join campus.exam_sessions s on s.id = ea.session_id
                   join campus.exam_rooms r on r.id = s.room_id
                  where ea.org_id = $1 and r.centre_id = c.id and ea.status = 'absent') as "absentCount",
                (select count(*)::int
                   from campus.exam_attendance ea
                   join campus.exam_sessions s on s.id = ea.session_id
                   join campus.exam_rooms r on r.id = s.room_id
                  where ea.org_id = $1 and r.centre_id = c.id and ea.status = 'late') as "lateCount",
                (select count(*)::int
                   from campus.exam_interruptions ir
                   join campus.exam_sessions s on s.id = ir.session_id
                   join campus.exam_rooms r on r.id = s.room_id
                  where ir.org_id = $1 and r.centre_id = c.id) as "incidentCount",
                (select count(*)::int
                   from campus.exam_interruptions ir
                   join campus.exam_sessions s on s.id = ir.session_id
                   join campus.exam_rooms r on r.id = s.room_id
                  where ir.org_id = $1 and r.centre_id = c.id and ir.resolved_at is null) as "openIncidentCount"
           from campus.exam_centres c
          where c.org_id = $1
          order by c.name asc`,
        [orgId]
      )
    ).rows;
  });

  res.json(rows);
});

// ── 11. Controller Dashboard Rollup (I4.01–I4.12) ───────────────────────────
opsRouter.get('/controller/overview', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, ['reports.view', 'assessments.create', 'assessments.invigilate', 'audit.view']);

  const payload = await asUser(userId, async (db) => {
    const [
      sessionCounts,
      assignmentCounts,
      attendanceCounts,
      invigilatorStats,
      interruptionCounts,
      malpracticeStats,
      attemptStats,
      activeSessions,
      openInterruptions,
      auditRows,
    ] = await Promise.all([
      db.query<{
        scheduled: number;
        delayed: number;
        active: number;
        paused: number;
        completed: number;
        cancelled: number;
        overdue: number;
      }>(
        `select count(*) filter (where status = 'scheduled')::int as scheduled,
                count(*) filter (where status = 'delayed')::int as delayed,
                count(*) filter (where status = 'active')::int as active,
                count(*) filter (where status = 'paused')::int as paused,
                count(*) filter (where status = 'completed')::int as completed,
                count(*) filter (where status = 'cancelled')::int as cancelled,
                count(*) filter (where overdue_flagged_at is not null and status in ('active', 'paused'))::int as overdue
           from campus.exam_sessions
          where org_id = $1`,
        [orgId]
      ),
      db.query<{
        draft: number;
        published: number;
        resultsReleased: number;
        resultsPendingRelease: number;
      }>(
        `select count(*) filter (where status = 'draft')::int as draft,
                count(*) filter (where status = 'published')::int as published,
                count(*) filter (where results_released_at is not null)::int as "resultsReleased",
                count(*) filter (where status = 'published' and results_released_at is null)::int as "resultsPendingRelease"
           from campus.assignments
          where org_id = $1 and status <> 'archived'`,
        [orgId]
      ),
      db.query<{
        expected: number;
        checkedIn: number;
        present: number;
        absent: number;
        late: number;
        excused: number;
        identityVerified: number;
        startAuthorized: number;
      }>(
        `select count(*) filter (where status = 'expected')::int as expected,
                count(*) filter (where status = 'checked_in')::int as "checkedIn",
                count(*) filter (where status = 'present')::int as present,
                count(*) filter (where status = 'absent')::int as absent,
                count(*) filter (where status = 'late')::int as late,
                count(*) filter (where status = 'excused')::int as excused,
                count(*) filter (where identity_verified = true)::int as "identityVerified",
                count(*) filter (where start_authorized = true)::int as "startAuthorized"
           from campus.exam_attendance
          where org_id = $1`,
        [orgId]
      ),
      db.query<{ uniqueInvigilators: number; totalSlots: number; activeInvigilators: number }>(
        `select count(distinct ei.user_id)::int as "uniqueInvigilators",
                count(*)::int as "totalSlots",
                count(distinct ei.user_id) filter (where s.status in ('active', 'paused', 'delayed'))::int as "activeInvigilators"
           from campus.exam_invigilators ei
           join campus.exam_sessions s on s.id = ei.session_id
          where ei.org_id = $1`,
        [orgId]
      ),
      db.query<{
        openTotal: number;
        openTechIssues: number;
        totalInterruptions: number;
        reopeningsCount: number;
      }>(
        `select count(*) filter (where resolved_at is null)::int as "openTotal",
                count(*) filter (where resolved_at is null and kind in ('technical_issue', 'network_outage'))::int as "openTechIssues",
                count(*)::int as "totalInterruptions",
                (select count(*)::int from campus.attempt_reopenings ar where ar.org_id = $1) as "reopeningsCount"
           from campus.exam_interruptions
          where org_id = $1`,
        [orgId]
      ),
      db.query<{ totalReviews: number; malpracticeCount: number; warningsCount: number }>(
        `select count(*)::int as "totalReviews",
                count(*) filter (where outcome = 'malpractice')::int as "malpracticeCount",
                count(*) filter (where outcome = 'warning')::int as "warningsCount"
           from campus.incident_reviews
          where org_id = $1`,
        [orgId]
      ),
      db.query<{ inProgress: number; completed: number; pendingEvaluations: number }>(
        `select count(*) filter (where status = 'in_progress')::int as "inProgress",
                count(*) filter (where status = 'completed')::int as completed,
                count(*) filter (where status = 'completed' and (score is null or grading_status in ('pending', 'partial')))::int as "pendingEvaluations"
           from public.test_attempts
          where org_id = $1`,
        [orgId]
      ),
      db.query(
        `select s.id,
                s.assignment_id as "assignmentId",
                a.title as "assignmentTitle",
                s.session_label as "sessionLabel",
                s.status,
                s.starts_at as "startsAt",
                s.ends_at as "endsAt",
                s.delay_minutes as "delayMinutes",
                s.pause_reason as "pauseReason",
                s.overdue_flagged_at as "overdueFlaggedAt",
                r.name as "roomName",
                c.name as "centreName",
                (select count(*)::int from campus.exam_seating es where es.session_id = s.id) as "seatedCount",
                (select count(*)::int from campus.exam_invigilators ei where ei.session_id = s.id) as "invigilatorCount",
                (select count(*)::int from campus.exam_attendance ea where ea.session_id = s.id and ea.status in ('checked_in', 'present', 'late')) as "presentCount",
                (select count(*)::int from campus.exam_interruptions ir where ir.session_id = s.id and ir.resolved_at is null) as "openInterruptions"
           from campus.exam_sessions s
           join campus.assignments a on a.id = s.assignment_id
           left join campus.exam_rooms r on r.id = s.room_id
           left join campus.exam_centres c on c.id = r.centre_id
          where s.org_id = $1
            and s.status in ('scheduled', 'delayed', 'active', 'paused')
          order by
            case s.status when 'paused' then 0 when 'active' then 1 when 'delayed' then 2 else 3 end,
            s.starts_at asc
          limit 25`,
        [orgId]
      ),
      db.query<{
        id: string;
        kind: string;
        severity: string;
        reason: string;
        sessionLabel: string | null;
        assignmentTitle: string | null;
        startedAt: string;
        actorId: string | null;
      }>(
        `select ir.id,
                ir.kind,
                ir.severity,
                ir.reason,
                s.session_label as "sessionLabel",
                a.title as "assignmentTitle",
                ir.started_at as "startedAt",
                ir.actor_id as "actorId"
           from campus.exam_interruptions ir
           left join campus.exam_sessions s on s.id = ir.session_id
           left join campus.assignments a on a.id = ir.assignment_id
          where ir.org_id = $1 and ir.resolved_at is null
          order by
            case ir.severity when 'critical' then 0 when 'high' then 1 when 'medium' then 2 else 3 end,
            ir.started_at desc
          limit 20`,
        [orgId]
      ),
      // Note: audit_log RLS only lets org.manage / members.manage / audit.view see rows; check up front so PG tx never aborts.
      (async () => {
        const canAudit =
          (await hasPermission(db, orgId, 'audit.view'))
          || (await hasPermission(db, orgId, 'org.manage'))
          || (await hasPermission(db, orgId, 'members.manage'));
        if (!canAudit) {
          return { rows: [] as Array<{ id: string; actorId: string | null; action: string; entity: string; summary: string | null; createdAt: string }> };
        }
        return db.query<{
          id: string;
          actorId: string | null;
          action: string;
          entity: string;
          summary: string | null;
          createdAt: string;
        }>(
          `select id::text, actor_id as "actorId", action, entity, summary, created_at as "createdAt"
             from campus.audit_log
            where org_id = $1
              and entity in (
                'exam_centres', 'exam_rooms', 'exam_workstations', 'exam_sessions',
                'exam_seating', 'exam_invigilators', 'exam_attendance', 'admit_cards',
                'exam_interruptions', 'attempt_reopenings', 'assignment_accommodations', 'assignments'
              )
            order by created_at desc
            limit 20`,
          [orgId]
        );
      })(),
    ]);

    return {
      sessions: sessionCounts.rows[0],
      assignments: assignmentCounts.rows[0],
      attendance: attendanceCounts.rows[0],
      invigilators: invigilatorStats.rows[0],
      interruptions: interruptionCounts.rows[0],
      incidents: malpracticeStats.rows[0],
      attempts: attemptStats.rows[0],
      liveSessions: activeSessions.rows,
      openInterruptions: openInterruptions.rows,
      auditHistory: auditRows.rows,
    };
  });

  const actorIds = [
    ...payload.openInterruptions.map((i) => i.actorId),
    ...payload.auditHistory.map((a) => a.actorId),
  ];
  const people = await peopleInOrg(orgId, actorIds);

  res.json({
    ...payload,
    openInterruptions: payload.openInterruptions.map((i) => ({
      ...i,
      actorName: i.actorId ? (people.get(i.actorId)?.fullName ?? people.get(i.actorId)?.email ?? null) : null,
    })),
    auditHistory: payload.auditHistory.map((a) => ({
      ...a,
      actorName: a.actorId ? (people.get(a.actorId)?.fullName ?? people.get(a.actorId)?.email ?? null) : null,
    })),
  });
});
