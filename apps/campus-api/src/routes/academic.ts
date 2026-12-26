import { Router } from 'express';
import { z } from 'zod';
import { userOf } from '../auth';
import { asSystem, asUser, Db } from '../db';
import { badRequest, conflict, forbidden, notFound } from '../errors';
import { hasPermission, requireAnyPermission, requirePermission } from '../permissions';

export const academicRouter = Router({ mergeParams: true });

const uuid = z.string().uuid();
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format.');
const nonEmptyTrim = (min: number, max: number) => z.string().trim().min(min).max(max);
const orgIdOf = (req: { params: Record<string, string> }) => uuid.parse(req.params.orgId);

const STAFF_ROLES = ['admin', 'principal', 'exam_controller', 'hod', 'auditor', 'placement_officer', 'faculty', 'evaluator', 'invigilator'] as const;
const ASSIGNABLE_ROLES = [...STAFF_ROLES, 'student'] as const;
const SUBJECT_TYPES = ['theory', 'lab', 'project', 'elective'] as const;
const ARCHIVABLE_STATUS = ['active', 'archived'] as const;
const UNIT_KINDS = ['school', 'department', 'branch'] as const;
const PROMOTION_ACTIONS = ['promoted', 'retained', 'graduated', 'archived'] as const;

/** Enrich user ids already returned by RLS-scoped queries, strictly scoped to members of this org. */
async function people(orgId: string, userIds: Array<string | null | undefined>, includeEmail = true) {
  const unique = [...new Set(userIds.filter((id): id is string => Boolean(id)))];
  if (unique.length === 0) return new Map<string, { fullName: string | null; email: string | null }>();
  return asSystem(async (db) => {
    const { rows } = await db.query<{ id: string; full_name: string | null; email: string }>(
      `select u.id, u.full_name, u.email
         from campus.org_memberships m
         join public.users u on u.id = m.user_id
        where m.org_id = $1 and m.user_id = any($2::uuid[])`,
      [orgId, unique]
    );
    return new Map(rows.map((r) => [r.id, { fullName: r.full_name, email: includeEmail ? r.email : null }]));
  });
}

async function assertActiveAcademicYear(db: Db, orgId: string, academicYearId: string): Promise<void> {
  const ay = (await db.query<{ status: string }>(
    `select status from campus.academic_years where id = $1 and org_id = $2`,
    [academicYearId, orgId]
  )).rows[0];
  if (!ay) throw badRequest('Academic year not found in this college.');
  if (ay.status === 'archived') throw badRequest('Cannot reference an archived academic year.');
}

async function assertActiveSemester(db: Db, orgId: string, semesterId: string): Promise<void> {
  const sem = (await db.query<{ status: string; ay_status: string }>(
    `select s.status, ay.status as ay_status
       from campus.semesters s
       join campus.academic_years ay on ay.id = s.academic_year_id and ay.org_id = s.org_id
      where s.id = $1 and s.org_id = $2`,
    [semesterId, orgId]
  )).rows[0];
  if (!sem) throw badRequest('Semester not found in this college.');
  if (sem.status === 'archived' || sem.ay_status === 'archived') {
    throw badRequest('Cannot reference an archived semester or a semester in an archived academic year.');
  }
}

async function rolePermissionsOf(db: Db, role: string): Promise<string[]> {
  const { rows } = await db.query<{ permission: string }>(
    `select permission from campus.role_permissions where role = $1::campus.org_role`,
    [role]
  );
  return rows.map((r) => r.permission);
}

/** Non-owners/non-platform-admins may only assign roles whose permissions they hold. */
async function assertPermissionCeiling(db: Db, orgId: string, permissions: readonly string[]): Promise<void> {
  const unique = [...new Set(permissions)];
  if (unique.length === 0) return;
  const { rows } = await db.query<{ is_platform: boolean; is_owner: boolean }>(
    `select campus.is_platform_admin() as is_platform,
            exists (select 1 from campus.org_memberships m
                     where m.org_id = $1 and m.user_id = auth.uid() and m.role = 'owner' and m.status = 'active') as is_owner`,
    [orgId]
  );
  if (rows[0]?.is_platform || rows[0]?.is_owner) return;
  const { rows: missing } = await db.query<{ p: string }>(
    `select p from unnest($2::text[]) as p where not campus.has_org_permission($1, p)`,
    [orgId, unique]
  );
  if (missing.length > 0) {
    throw forbidden(`You cannot assign permissions you do not hold: ${missing.map((m) => m.p).join(', ')}.`);
  }
}

async function assertNotStudent(db: Db, orgId: string, targetUserId: string, label: string): Promise<void> {
  const row = (await db.query<{ role: string }>(
    `select role::text as role from campus.org_memberships where org_id = $1 and user_id = $2`,
    [orgId, targetUserId]
  )).rows[0];
  if (!row) throw badRequest(`${label} must be an existing member of this college.`);
  if (row.role === 'student') throw badRequest(`A student cannot be assigned as ${label.toLowerCase()}.`);
}

// ── 1. Institution Profile (A6.01, I1.01, A6.02) ────────────────────────────
const academicInfoSchema = z.object({
  establishedYear: z.number().int().min(1800).max(2100).nullable().optional(),
  institutionType: z.string().trim().max(100).nullable().optional(),
  website: z.string().trim().url().max(300).refine((u) => /^https?:\/\//i.test(u), 'Use an http:// or https:// URL.').nullable().optional(),
  principalName: z.string().trim().max(120).nullable().optional(),
  gradingSystem: z.string().trim().max(80).nullable().optional(),
  maxCreditsPerSemester: z.number().min(1).max(60).nullable().optional(),
  description: z.string().trim().max(1000).nullable().optional(),
}).strict();

const profilePatchSchema = z.object({
  name: nonEmptyTrim(2, 120).optional(),
  address: z.string().trim().max(500).nullable().optional(),
  contactEmail: z.string().trim().email().max(254).nullable().optional(),
  contactPhone: z.string().trim().max(40).nullable().optional(),
  accreditationCode: z.string().trim().max(80).nullable().optional(),
  affiliation: z.string().trim().max(200).nullable().optional(),
  academicInfo: academicInfoSchema.optional(),
}).strict();

academicRouter.get('/profile', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, ['members.view', 'org.manage']);
  const org = await asUser(userId, async (db) => (await db.query(
    `select id, slug, name, logo_url as "logoUrl", brand_color as "brandColor",
            address, contact_email as "contactEmail", contact_phone as "contactPhone",
            accreditation_code as "accreditationCode", affiliation,
            academic_info as "academicInfo", seat_limit as "seatLimit", status,
            (select count(*)::int from campus.org_memberships m
              where m.org_id = o.id and m.role = 'student' and m.status = 'active') as "activeStudents",
            (select count(*)::int from campus.campuses c where c.org_id = o.id and c.status = 'active') as "activeCampuses"
       from campus.organizations o where o.id = $1`,
    [orgId]
  )).rows[0]);
  if (!org) throw notFound('College not found.');
  res.json(org);
});

academicRouter.patch('/profile', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const body = profilePatchSchema.parse(req.body);
  await requirePermission(userId, orgId, 'org.manage');
  const updated = await asUser(userId, async (db) => (await db.query(
    `update campus.organizations set
        name = coalesce($2, name),
        address = case when $3::boolean then $4 else address end,
        contact_email = case when $5::boolean then $6 else contact_email end,
        contact_phone = case when $7::boolean then $8 else contact_phone end,
        accreditation_code = case when $9::boolean then $10 else accreditation_code end,
        affiliation = case when $11::boolean then $12 else affiliation end,
        academic_info = case when $13::boolean then coalesce(academic_info, '{}'::jsonb) || $14::jsonb else academic_info end
      where id = $1
      returning id, slug, name, address, contact_email as "contactEmail", contact_phone as "contactPhone",
                accreditation_code as "accreditationCode", affiliation, academic_info as "academicInfo", updated_at as "updatedAt"`,
    [
      orgId,
      body.name ?? null,
      body.address !== undefined, body.address ?? null,
      body.contactEmail !== undefined, body.contactEmail ?? null,
      body.contactPhone !== undefined, body.contactPhone ?? null,
      body.accreditationCode !== undefined, body.accreditationCode ?? null,
      body.affiliation !== undefined, body.affiliation ?? null,
      body.academicInfo !== undefined, JSON.stringify(body.academicInfo ?? {}),
    ]
  )).rows[0]);
  if (!updated) throw notFound('College not found.');
  res.json(updated);
});

// ── 2. Campuses (I1.02) ─────────────────────────────────────────────────────
const campusCreateSchema = z.object({
  name: nonEmptyTrim(1, 120),
  code: nonEmptyTrim(1, 30),
  address: z.string().trim().max(500).nullable().optional(),
});
const campusPatchSchema = campusCreateSchema.extend({
  status: z.enum(ARCHIVABLE_STATUS).optional(),
}).partial();

academicRouter.get('/campuses', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, ['members.view', 'batches.manage', 'org.manage']);
  const rows = await asUser(userId, async (db) => (await db.query(
    `select c.id, c.name, c.code, c.address, c.status, c.archived_at as "archivedAt",
            (select count(*)::int from campus.departments d where d.campus_id = c.id and d.org_id = c.org_id and d.status = 'active') as "departmentCount",
            (select count(*)::int from campus.batches b where b.campus_id = c.id and b.org_id = c.org_id and b.status = 'active') as "batchCount"
       from campus.campuses c
      where c.org_id = $1
      order by c.status, c.name`,
    [orgId]
  )).rows);
  res.json(rows);
});

academicRouter.post('/campuses', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const body = campusCreateSchema.parse(req.body);
  await requireAnyPermission(userId, orgId, ['batches.manage', 'org.manage']);
  const row = await asUser(userId, async (db) => (await db.query(
    `insert into campus.campuses (org_id, name, code, address)
     values ($1, $2, upper($3), $4)
     returning id, name, code, address, status, archived_at as "archivedAt"`,
    [orgId, body.name, body.code, body.address ?? null]
  )).rows[0]);
  res.status(201).json(row);
});

academicRouter.patch('/campuses/:campusId', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const campusId = uuid.parse(req.params.campusId);
  const body = campusPatchSchema.parse(req.body);
  await requireAnyPermission(userId, orgId, ['batches.manage', 'org.manage']);
  const row = await asUser(userId, async (db) => (await db.query(
    `update campus.campuses set
        name = coalesce($3, name),
        code = coalesce(upper($4), code),
        address = case when $5::boolean then $6 else address end,
        status = coalesce($7, status),
        archived_at = case
          when $7 = 'archived' then coalesce(archived_at, now())
          when $7 = 'active' then null
          else archived_at
        end
      where id = $1 and org_id = $2
      returning id, name, code, address, status, archived_at as "archivedAt"`,
    [campusId, orgId, body.name ?? null, body.code ?? null, body.address !== undefined, body.address ?? null, body.status ?? null]
  )).rows[0]);
  if (!row) throw notFound('Campus not found in this college.');
  res.json(row);
});

// ── 3. Departments / Schools / Branches (I1.03, I1.04, I1.05) ───────────────
const departmentCreateSchema = z.object({
  name: nonEmptyTrim(2, 120),
  code: nonEmptyTrim(1, 20),
  kind: z.enum(UNIT_KINDS).default('department'),
  parentId: uuid.nullable().optional(),
  campusId: uuid.nullable().optional(),
  deanUserId: uuid.nullable().optional(),
  headUserId: uuid.nullable().optional(),
});
const departmentPatchSchema = departmentCreateSchema.extend({
  status: z.enum(ARCHIVABLE_STATUS).optional(),
}).partial();

academicRouter.get('/departments', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, ['members.view', 'batches.manage', 'org.manage']);
  const rows = await asUser(userId, async (db) => (await db.query<{
    id: string; name: string; code: string; kind: string; parent_id: string | null;
    campus_id: string | null; campus_name: string | null; dean_user_id: string | null; head_user_id: string | null;
    status: string; archived_at: string | null; students: number; batches: number; programs: number;
  }>(
    `select d.id, d.name, d.code, d.kind, d.parent_id, d.campus_id, c.name as campus_name,
            d.dean_user_id, d.head_user_id, d.status, d.archived_at,
            (select count(*)::int from campus.org_memberships m where m.department_id = d.id and m.org_id = d.org_id and m.role = 'student' and m.status = 'active') as students,
            (select count(*)::int from campus.batches b where b.department_id = d.id and b.org_id = d.org_id) as batches,
            (select count(*)::int from campus.programs p where p.department_id = d.id and p.org_id = d.org_id) as programs
       from campus.departments d
       left join campus.campuses c on c.id = d.campus_id and c.org_id = d.org_id
      where d.org_id = $1
      order by d.status, d.kind, d.name`,
    [orgId]
  )).rows);
  const leaders = await people(orgId, rows.flatMap((r) => [r.dean_user_id, r.head_user_id]), false);
  res.json(rows.map((r) => ({
    id: r.id,
    name: r.name,
    code: r.code,
    kind: r.kind,
    parentId: r.parent_id,
    campusId: r.campus_id,
    campusName: r.campus_name,
    deanUserId: r.dean_user_id,
    deanName: r.dean_user_id ? leaders.get(r.dean_user_id)?.fullName ?? leaders.get(r.dean_user_id)?.email ?? null : null,
    headUserId: r.head_user_id,
    headName: r.head_user_id ? leaders.get(r.head_user_id)?.fullName ?? leaders.get(r.head_user_id)?.email ?? null : null,
    status: r.status,
    archivedAt: r.archived_at,
    students: r.students,
    batches: r.batches,
    programs: r.programs,
  })));
});

academicRouter.post('/departments', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const body = departmentCreateSchema.parse(req.body);
  await requirePermission(userId, orgId, 'batches.manage');
  const row = await asUser(userId, async (db) => {
    if (body.deanUserId) await assertNotStudent(db, orgId, body.deanUserId, 'Dean');
    if (body.headUserId) await assertNotStudent(db, orgId, body.headUserId, 'Department head');
    return (await db.query(
      `insert into campus.departments (org_id, name, code, kind, parent_id, campus_id, dean_user_id, head_user_id)
       values ($1, $2, upper($3), $4, $5, $6, $7, $8)
       returning id, name, code, kind, parent_id as "parentId", campus_id as "campusId",
                 dean_user_id as "deanUserId", head_user_id as "headUserId", status, archived_at as "archivedAt"`,
      [orgId, body.name, body.code, body.kind, body.parentId ?? null, body.campusId ?? null, body.deanUserId ?? null, body.headUserId ?? null]
    )).rows[0];
  });
  res.status(201).json(row);
});

academicRouter.patch('/departments/:id', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const deptId = uuid.parse(req.params.id);
  const body = departmentPatchSchema.parse(req.body);
  await requirePermission(userId, orgId, 'batches.manage');
  const row = await asUser(userId, async (db) => {
    if (body.deanUserId) await assertNotStudent(db, orgId, body.deanUserId, 'Dean');
    if (body.headUserId) await assertNotStudent(db, orgId, body.headUserId, 'Department head');
    return (await db.query(
      `update campus.departments set
          name = coalesce($3, name),
          code = coalesce(upper($4), code),
          kind = coalesce($5, kind),
          parent_id = case when $6::boolean then $7::uuid else parent_id end,
          campus_id = case when $8::boolean then $9::uuid else campus_id end,
          dean_user_id = case when $10::boolean then $11::uuid else dean_user_id end,
          head_user_id = case when $12::boolean then $13::uuid else head_user_id end,
          status = coalesce($14, status),
          archived_at = case
            when $14 = 'archived' then coalesce(archived_at, now())
            when $14 = 'active' then null
            else archived_at
          end
        where id = $1 and org_id = $2
        returning id, name, code, kind, parent_id as "parentId", campus_id as "campusId",
                  dean_user_id as "deanUserId", head_user_id as "headUserId", status, archived_at as "archivedAt"`,
      [
        deptId, orgId,
        body.name ?? null, body.code ?? null, body.kind ?? null,
        body.parentId !== undefined, body.parentId ?? null,
        body.campusId !== undefined, body.campusId ?? null,
        body.deanUserId !== undefined, body.deanUserId ?? null,
        body.headUserId !== undefined, body.headUserId ?? null,
        body.status ?? null,
      ]
    )).rows[0];
  });
  if (!row) throw notFound('Department not found in this college.');
  res.json(row);
});

// ── 4. Academic Years & Sessions (I1.06, A6.04, A6.08) ──────────────────────
const academicYearCreateSchema = z.object({
  name: nonEmptyTrim(2, 60),
  startsOn: isoDate,
  endsOn: isoDate,
  isCurrent: z.boolean().default(false),
}).refine((v) => v.endsOn > v.startsOn, { message: 'End date must be after start date.', path: ['endsOn'] });

const academicYearPatchSchema = z.object({
  name: nonEmptyTrim(2, 60).optional(),
  startsOn: isoDate.optional(),
  endsOn: isoDate.optional(),
  isCurrent: z.boolean().optional(),
});

academicRouter.get('/academic-years', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, ['members.view', 'batches.manage', 'org.manage']);
  res.json(await asUser(userId, async (db) => (await db.query(
    `select id, name, starts_on::text as "startsOn", ends_on::text as "endsOn",
            is_current as "isCurrent", status, archived_at as "archivedAt",
            semester_count as "semesterCount", batch_count as "batchCount", history_count as "historyCount"
       from campus.academic_sessions
      where org_id = $1
      order by status, is_current desc, starts_on desc`,
    [orgId]
  )).rows));
});

academicRouter.get('/academic-sessions', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const status = typeof req.query.status === 'string' && (ARCHIVABLE_STATUS as readonly string[]).includes(req.query.status)
    ? req.query.status
    : null;
  await requireAnyPermission(userId, orgId, ['members.view', 'batches.manage', 'org.manage']);
  res.json(await asUser(userId, async (db) => (await db.query(
    `select id, name, starts_on::text as "startsOn", ends_on::text as "endsOn",
            is_current as "isCurrent", status, archived_at as "archivedAt",
            semester_count as "semesterCount", batch_count as "batchCount", history_count as "historyCount"
       from campus.academic_sessions
      where org_id = $1 and ($2::text is null or status = $2)
      order by starts_on desc`,
    [orgId, status]
  )).rows));
});

academicRouter.post('/academic-years', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const body = academicYearCreateSchema.parse(req.body);
  await requireAnyPermission(userId, orgId, ['batches.manage', 'org.manage']);
  const row = await asUser(userId, async (db) => {
    if (body.isCurrent) {
      await db.query(`update campus.academic_years set is_current = false where org_id = $1 and is_current`, [orgId]);
    }
    return (await db.query(
      `insert into campus.academic_years (org_id, name, starts_on, ends_on, is_current)
       values ($1, $2, $3::date, $4::date, $5)
       returning id, name, starts_on::text as "startsOn", ends_on::text as "endsOn",
                 is_current as "isCurrent", status, archived_at as "archivedAt"`,
      [orgId, body.name, body.startsOn, body.endsOn, body.isCurrent]
    )).rows[0];
  });
  res.status(201).json(row);
});

academicRouter.patch('/academic-years/:id', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const yearId = uuid.parse(req.params.id);
  const body = academicYearPatchSchema.parse(req.body);
  await requireAnyPermission(userId, orgId, ['batches.manage', 'org.manage']);
  const row = await asUser(userId, async (db) => {
    const existing = (await db.query<{ status: string; starts_on: string; ends_on: string }>(
      `select status, starts_on::text, ends_on::text from campus.academic_years where id = $1 and org_id = $2 for update`,
      [yearId, orgId]
    )).rows[0];
    if (!existing) return null;
    if (existing.status === 'archived') {
      throw conflict('This academic year is archived and frozen. Unarchive it with org.manage before making changes.');
    }
    const nextStart = body.startsOn ?? existing.starts_on;
    const nextEnd = body.endsOn ?? existing.ends_on;
    if (nextEnd <= nextStart) throw badRequest('End date must be after start date.');
    if (body.isCurrent === true) {
      await db.query(
        `update campus.academic_years set is_current = false where org_id = $1 and is_current and id <> $2`,
        [orgId, yearId]
      );
    }
    return (await db.query(
      `update campus.academic_years set
          name = coalesce($3, name),
          starts_on = $4::date,
          ends_on = $5::date,
          is_current = coalesce($6, is_current)
        where id = $1 and org_id = $2
        returning id, name, starts_on::text as "startsOn", ends_on::text as "endsOn",
                  is_current as "isCurrent", status, archived_at as "archivedAt"`,
      [yearId, orgId, body.name ?? null, nextStart, nextEnd, body.isCurrent ?? null]
    )).rows[0];
  });
  if (!row) throw notFound('Academic year not found in this college.');
  res.json(row);
});

academicRouter.post('/academic-years/:id/archive', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const yearId = uuid.parse(req.params.id);
  await requireAnyPermission(userId, orgId, ['batches.manage', 'org.manage']);
  const result = await asUser(userId, async (db) => {
    const existing = (await db.query<{ status: string }>(
      `select status from campus.academic_years where id = $1 and org_id = $2 for update`,
      [yearId, orgId]
    )).rows[0];
    if (!existing) throw notFound('Academic year not found in this college.');
    if (existing.status === 'archived') throw conflict('Academic year is already archived.');
    // Archive child semesters BEFORE freezing the parent academic year.
    const semCount = (await db.query(
      `update campus.semesters set status = 'archived', archived_at = coalesce(archived_at, now())
        where org_id = $1 and academic_year_id = $2 and status = 'active'`,
      [orgId, yearId]
    )).rowCount ?? 0;
    const row = (await db.query(
      `update campus.academic_years set is_current = false, status = 'archived', archived_at = coalesce(archived_at, now())
        where id = $1 and org_id = $2
        returning id, name, starts_on::text as "startsOn", ends_on::text as "endsOn",
                  is_current as "isCurrent", status, archived_at as "archivedAt"`,
      [yearId, orgId]
    )).rows[0];
    return { ...row, archivedSemesters: semCount };
  });
  res.json(result);
});

const unarchiveYearSchema = z.object({
  unarchiveSemesters: z.boolean().default(false),
});

academicRouter.post('/academic-years/:id/unarchive', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const yearId = uuid.parse(req.params.id);
  const body = unarchiveYearSchema.parse(req.body ?? {});
  await requirePermission(userId, orgId, 'org.manage');
  const result = await asUser(userId, async (db) => {
    const existing = (await db.query<{ status: string }>(
      `select status from campus.academic_years where id = $1 and org_id = $2 for update`,
      [yearId, orgId]
    )).rows[0];
    if (!existing) throw notFound('Academic year not found in this college.');
    if (existing.status !== 'archived') throw conflict('Academic year is already active.');
    const row = (await db.query(
      `update campus.academic_years set status = 'active', archived_at = null
        where id = $1 and org_id = $2
        returning id, name, starts_on::text as "startsOn", ends_on::text as "endsOn",
                  is_current as "isCurrent", status, archived_at as "archivedAt"`,
      [yearId, orgId]
    )).rows[0];
    let restoredSemesters = 0;
    if (body.unarchiveSemesters) {
      restoredSemesters = (await db.query(
        `update campus.semesters set status = 'active', archived_at = null
          where org_id = $1 and academic_year_id = $2 and status = 'archived'`,
        [orgId, yearId]
      )).rowCount ?? 0;
    }
    return { ...row, restoredSemesters };
  });
  res.json(result);
});

// ── 5. Semesters (I1.07) ────────────────────────────────────────────────────
const semesterCreateSchema = z.object({
  academicYearId: uuid,
  number: z.number().int().min(1).max(20),
  label: nonEmptyTrim(1, 60),
  startsOn: isoDate,
  endsOn: isoDate,
}).refine((v) => v.endsOn > v.startsOn, { message: 'End date must be after start date.', path: ['endsOn'] });

const semesterPatchSchema = z.object({
  label: nonEmptyTrim(1, 60).optional(),
  startsOn: isoDate.optional(),
  endsOn: isoDate.optional(),
  status: z.enum(ARCHIVABLE_STATUS).optional(),
});

academicRouter.get('/semesters', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const yearId = typeof req.query.academicYearId === 'string' ? uuid.parse(req.query.academicYearId) : null;
  await requireAnyPermission(userId, orgId, ['members.view', 'batches.manage', 'org.manage']);
  res.json(await asUser(userId, async (db) => (await db.query(
    `select s.id, s.academic_year_id as "academicYearId", ay.name as "academicYearName",
            ay.status as "academicYearStatus", s.number, s.label,
            s.starts_on::text as "startsOn", s.ends_on::text as "endsOn",
            s.status, s.archived_at as "archivedAt"
       from campus.semesters s
       join campus.academic_years ay on ay.id = s.academic_year_id and ay.org_id = s.org_id
      where s.org_id = $1 and ($2::uuid is null or s.academic_year_id = $2)
      order by ay.starts_on desc, s.number`,
    [orgId, yearId]
  )).rows));
});

academicRouter.post('/semesters', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const body = semesterCreateSchema.parse(req.body);
  await requireAnyPermission(userId, orgId, ['batches.manage', 'org.manage']);
  const row = await asUser(userId, async (db) => (await db.query(
    `insert into campus.semesters (org_id, academic_year_id, number, label, starts_on, ends_on)
     values ($1, $2, $3, $4, $5::date, $6::date)
     returning id, academic_year_id as "academicYearId", number, label,
               starts_on::text as "startsOn", ends_on::text as "endsOn", status, archived_at as "archivedAt"`,
    [orgId, body.academicYearId, body.number, body.label, body.startsOn, body.endsOn]
  )).rows[0]);
  res.status(201).json(row);
});

academicRouter.patch('/semesters/:id', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const semId = uuid.parse(req.params.id);
  const body = semesterPatchSchema.parse(req.body);
  await requireAnyPermission(userId, orgId, ['batches.manage', 'org.manage']);
  const row = await asUser(userId, async (db) => {
    const existing = (await db.query<{ starts_on: string; ends_on: string }>(
      `select starts_on::text, ends_on::text from campus.semesters where id = $1 and org_id = $2 for update`,
      [semId, orgId]
    )).rows[0];
    if (!existing) return null;
    const nextStart = body.startsOn ?? existing.starts_on;
    const nextEnd = body.endsOn ?? existing.ends_on;
    if (nextEnd <= nextStart) throw badRequest('End date must be after start date.');
    return (await db.query(
      `update campus.semesters set
          label = coalesce($3, label),
          starts_on = $4::date,
          ends_on = $5::date,
          status = coalesce($6, status),
          archived_at = case
            when $6 = 'archived' then coalesce(archived_at, now())
            when $6 = 'active' then null
            else archived_at
          end
        where id = $1 and org_id = $2
        returning id, academic_year_id as "academicYearId", number, label,
                  starts_on::text as "startsOn", ends_on::text as "endsOn", status, archived_at as "archivedAt"`,
      [semId, orgId, body.label ?? null, nextStart, nextEnd, body.status ?? null]
    )).rows[0];
  });
  if (!row) throw notFound('Semester not found in this college.');
  res.json(row);
});

// ── 6. Programs, Subjects & Subject-Semester Mapping (I1.08, I1.11, A1.06, A1.07)
const programCreateSchema = z.object({
  departmentId: uuid.nullable().optional(),
  code: nonEmptyTrim(1, 30),
  name: nonEmptyTrim(2, 120),
  durationYears: z.number().int().min(1).max(10),
  totalSemesters: z.number().int().min(1).max(20),
});
const programPatchSchema = programCreateSchema.extend({
  status: z.enum(ARCHIVABLE_STATUS).optional(),
}).partial();

academicRouter.get('/programs', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, ['members.view', 'batches.manage', 'org.manage']);
  res.json(await asUser(userId, async (db) => (await db.query(
    `select p.id, p.department_id as "departmentId", d.name as "departmentName", p.code, p.name,
            p.duration_years as "durationYears", p.total_semesters as "totalSemesters",
            p.status, p.archived_at as "archivedAt",
            (select count(*)::int from campus.batches b where b.program_id = p.id and b.org_id = p.org_id) as "batchCount"
       from campus.programs p
       left join campus.departments d on d.id = p.department_id and d.org_id = p.org_id
      where p.org_id = $1
      order by p.status, p.name`,
    [orgId]
  )).rows));
});

academicRouter.post('/programs', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const body = programCreateSchema.parse(req.body);
  await requireAnyPermission(userId, orgId, ['batches.manage', 'org.manage']);
  res.status(201).json(await asUser(userId, async (db) => (await db.query(
    `insert into campus.programs (org_id, department_id, code, name, duration_years, total_semesters)
     values ($1, $2, upper($3), $4, $5, $6)
     returning id, department_id as "departmentId", code, name, duration_years as "durationYears",
               total_semesters as "totalSemesters", status, archived_at as "archivedAt"`,
    [orgId, body.departmentId ?? null, body.code, body.name, body.durationYears, body.totalSemesters]
  )).rows[0]));
});

academicRouter.patch('/programs/:id', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const programId = uuid.parse(req.params.id);
  const body = programPatchSchema.parse(req.body);
  await requireAnyPermission(userId, orgId, ['batches.manage', 'org.manage']);
  const row = await asUser(userId, async (db) => (await db.query(
    `update campus.programs set
        department_id = case when $3::boolean then $4::uuid else department_id end,
        code = coalesce(upper($5), code),
        name = coalesce($6, name),
        duration_years = coalesce($7, duration_years),
        total_semesters = coalesce($8, total_semesters),
        status = coalesce($9, status),
        archived_at = case
          when $9 = 'archived' then coalesce(archived_at, now())
          when $9 = 'active' then null
          else archived_at
        end
      where id = $1 and org_id = $2
      returning id, department_id as "departmentId", code, name, duration_years as "durationYears",
                total_semesters as "totalSemesters", status, archived_at as "archivedAt"`,
    [
      programId, orgId,
      body.departmentId !== undefined, body.departmentId ?? null,
      body.code ?? null, body.name ?? null, body.durationYears ?? null, body.totalSemesters ?? null, body.status ?? null,
    ]
  )).rows[0]);
  if (!row) throw notFound('Program not found in this college.');
  res.json(row);
});

const subjectCreateSchema = z.object({
  departmentId: uuid.nullable().optional(),
  code: nonEmptyTrim(1, 30),
  name: nonEmptyTrim(2, 120),
  credits: z.number().min(0).max(30).default(3),
  subjectType: z.enum(SUBJECT_TYPES).default('theory'),
});
const subjectPatchSchema = subjectCreateSchema.extend({
  status: z.enum(ARCHIVABLE_STATUS).optional(),
}).partial();

academicRouter.get('/subjects', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, ['members.view', 'batches.manage', 'org.manage']);
  const rows = await asUser(userId, async (db) => (await db.query<{
    id: string; departmentId: string | null; departmentName: string | null;
    code: string; name: string; credits: string; subjectType: string; status: string; archivedAt: string | null;
  }>(
    `select s.id, s.department_id as "departmentId", d.name as "departmentName",
            s.code, s.name, s.credits::text, s.subject_type as "subjectType",
            s.status, s.archived_at as "archivedAt"
       from campus.subjects s
       left join campus.departments d on d.id = s.department_id and d.org_id = s.org_id
      where s.org_id = $1
      order by s.status, s.code`,
    [orgId]
  )).rows);
  res.json(rows.map((r) => ({ ...r, credits: Number(r.credits) })));
});

academicRouter.post('/subjects', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const body = subjectCreateSchema.parse(req.body);
  await requireAnyPermission(userId, orgId, ['batches.manage', 'org.manage']);
  const row = await asUser(userId, async (db) => (await db.query<{
    id: string; departmentId: string | null; code: string; name: string;
    credits: string; subjectType: string; status: string; archivedAt: string | null;
  }>(
    `insert into campus.subjects (org_id, department_id, code, name, credits, subject_type)
     values ($1, $2, upper($3), $4, $5, $6)
     returning id, department_id as "departmentId", code, name, credits::text,
               subject_type as "subjectType", status, archived_at as "archivedAt"`,
    [orgId, body.departmentId ?? null, body.code, body.name, body.credits, body.subjectType]
  )).rows[0]);
  res.status(201).json({ ...row, credits: Number(row.credits) });
});

academicRouter.patch('/subjects/:id', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const subjectId = uuid.parse(req.params.id);
  const body = subjectPatchSchema.parse(req.body);
  await requireAnyPermission(userId, orgId, ['batches.manage', 'org.manage']);
  const row = await asUser(userId, async (db) => (await db.query<{
    id: string; departmentId: string | null; code: string; name: string;
    credits: string; subjectType: string; status: string; archivedAt: string | null;
  }>(
    `update campus.subjects set
        department_id = case when $3::boolean then $4::uuid else department_id end,
        code = coalesce(upper($5), code),
        name = coalesce($6, name),
        credits = coalesce($7, credits),
        subject_type = coalesce($8, subject_type),
        status = coalesce($9, status),
        archived_at = case
          when $9 = 'archived' then coalesce(archived_at, now())
          when $9 = 'active' then null
          else archived_at
        end
      where id = $1 and org_id = $2
      returning id, department_id as "departmentId", code, name, credits::text,
                subject_type as "subjectType", status, archived_at as "archivedAt"`,
    [
      subjectId, orgId,
      body.departmentId !== undefined, body.departmentId ?? null,
      body.code ?? null, body.name ?? null, body.credits ?? null, body.subjectType ?? null, body.status ?? null,
    ]
  )).rows[0]);
  if (!row) throw notFound('Subject not found in this college.');
  res.json({ ...row, credits: Number(row.credits) });
});

const subjectSemesterCreateSchema = z.object({
  programId: uuid,
  semesterNumber: z.number().int().min(1).max(20),
  subjectId: uuid,
});

academicRouter.get('/subject-semesters', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const programId = typeof req.query.programId === 'string' ? uuid.parse(req.query.programId) : null;
  await requireAnyPermission(userId, orgId, ['members.view', 'batches.manage', 'org.manage']);
  const rows = await asUser(userId, async (db) => (await db.query<{
    id: string; programId: string; programName: string; programCode: string; semesterNumber: number;
    subjectId: string; subjectCode: string; subjectName: string; credits: string; subjectType: string;
  }>(
    `select ss.id, ss.program_id as "programId", p.name as "programName", p.code as "programCode",
            ss.semester_number as "semesterNumber", ss.subject_id as "subjectId",
            s.code as "subjectCode", s.name as "subjectName", s.credits::text, s.subject_type as "subjectType"
       from campus.subject_semesters ss
       join campus.programs p on p.id = ss.program_id and p.org_id = ss.org_id
       join campus.subjects s on s.id = ss.subject_id and s.org_id = ss.org_id
      where ss.org_id = $1 and ($2::uuid is null or ss.program_id = $2)
      order by p.name, ss.semester_number, s.code`,
    [orgId, programId]
  )).rows);
  res.json(rows.map((r) => ({ ...r, credits: Number(r.credits) })));
});

academicRouter.post('/subject-semesters', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const body = subjectSemesterCreateSchema.parse(req.body);
  await requireAnyPermission(userId, orgId, ['batches.manage', 'org.manage']);
  res.status(201).json(await asUser(userId, async (db) => (await db.query(
    `insert into campus.subject_semesters (org_id, program_id, semester_number, subject_id)
     values ($1, $2, $3, $4)
     returning id, program_id as "programId", semester_number as "semesterNumber", subject_id as "subjectId"`,
    [orgId, body.programId, body.semesterNumber, body.subjectId]
  )).rows[0]));
});

academicRouter.delete('/subject-semesters/:id', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const mappingId = uuid.parse(req.params.id);
  await requireAnyPermission(userId, orgId, ['batches.manage', 'org.manage']);
  const n = await asUser(userId, async (db) => (await db.query(
    `delete from campus.subject_semesters where id = $1 and org_id = $2`,
    [mappingId, orgId]
  )).rowCount);
  if (!n) throw notFound('Subject-semester mapping not found.');
  res.status(204).end();
});

// ── 7. Batches, Promotion & History (I1.09, A6.05, A6.06, A6.07) ────────────
const batchCreateSchema = z.object({
  name: nonEmptyTrim(1, 120),
  departmentId: uuid.nullable().optional(),
  academicYear: z.string().trim().max(20).nullable().optional(),
  academicYearId: uuid.nullable().optional(),
  programId: uuid.nullable().optional(),
  currentSemester: z.number().int().min(1).max(20).nullable().optional(),
  campusId: uuid.nullable().optional(),
  graduationYear: z.number().int().min(2000).max(2100).nullable().optional(),
});
const batchPatchSchema = batchCreateSchema.extend({
  status: z.enum(ARCHIVABLE_STATUS).optional(),
}).partial();

academicRouter.get('/batches', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, ['members.view', 'batches.manage', 'org.manage']);
  res.json(await asUser(userId, async (db) => (await db.query(
    `select b.id, b.name, b.academic_year as "academicYear", b.academic_year_id as "academicYearId",
            ay.name as "academicYearName", b.program_id as "programId", p.name as "programName",
            p.total_semesters as "programTotalSemesters", b.current_semester as "currentSemester",
            b.campus_id as "campusId", c.name as "campusName",
            b.department_id as "departmentId", d.name as "departmentName",
            b.graduation_year as "graduationYear", b.status, b.archived_at as "archivedAt",
            (select count(*)::int from campus.batch_members bm where bm.batch_id = b.id and bm.org_id = b.org_id) as "studentCount",
            coalesce((select json_agg(json_build_object('id', s.id, 'name', s.name,
                        'students', (select count(*)::int from campus.batch_members x where x.section_id = s.id and x.org_id = b.org_id)) order by s.name)
                        from campus.sections s where s.batch_id = b.id and s.org_id = b.org_id), '[]') as sections
       from campus.batches b
       left join campus.departments d on d.id = b.department_id and d.org_id = b.org_id
       left join campus.academic_years ay on ay.id = b.academic_year_id and ay.org_id = b.org_id
       left join campus.programs p on p.id = b.program_id and p.org_id = b.org_id
       left join campus.campuses c on c.id = b.campus_id and c.org_id = b.org_id
      where b.org_id = $1
      order by b.status, b.name`,
    [orgId]
  )).rows));
});

academicRouter.post('/batches', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const body = batchCreateSchema.parse(req.body);
  await requirePermission(userId, orgId, 'batches.manage');
  res.status(201).json(await asUser(userId, async (db) => {
    if (body.academicYearId) {
      await assertActiveAcademicYear(db, orgId, body.academicYearId);
    }
    if (body.programId && body.currentSemester) {
      const prog = (await db.query<{ total_semesters: number }>(
        `select total_semesters from campus.programs where id = $1 and org_id = $2`,
        [body.programId, orgId]
      )).rows[0];
      if (!prog) throw badRequest('Program not found in this college.');
      if (body.currentSemester > prog.total_semesters) {
        throw badRequest(`Current semester cannot exceed program total semesters (${prog.total_semesters}).`);
      }
    }
    return (await db.query(
      `insert into campus.batches (org_id, name, department_id, academic_year, academic_year_id, program_id, current_semester, campus_id, graduation_year)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       returning id, name, department_id as "departmentId", academic_year as "academicYear",
                 academic_year_id as "academicYearId", program_id as "programId", current_semester as "currentSemester",
                 campus_id as "campusId", graduation_year as "graduationYear", status, archived_at as "archivedAt"`,
      [
        orgId, body.name, body.departmentId ?? null, body.academicYear ?? null,
        body.academicYearId ?? null, body.programId ?? null, body.currentSemester ?? null,
        body.campusId ?? null, body.graduationYear ?? null,
      ]
    )).rows[0];
  }));
});

academicRouter.patch('/batches/:batchId', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const batchId = uuid.parse(req.params.batchId);
  const body = batchPatchSchema.parse(req.body);
  await requirePermission(userId, orgId, 'batches.manage');
  const row = await asUser(userId, async (db) => {
    const existing = (await db.query<{ program_id: string | null; current_semester: number | null }>(
      `select program_id, current_semester from campus.batches where id = $1 and org_id = $2 for update`,
      [batchId, orgId]
    )).rows[0];
    if (!existing) return null;
    if (body.academicYearId) {
      await assertActiveAcademicYear(db, orgId, body.academicYearId);
    }
    const nextProgramId = body.programId !== undefined ? body.programId : existing.program_id;
    const nextSemester = body.currentSemester !== undefined ? body.currentSemester : existing.current_semester;
    if (nextProgramId && nextSemester) {
      const prog = (await db.query<{ total_semesters: number }>(
        `select total_semesters from campus.programs where id = $1 and org_id = $2`,
        [nextProgramId, orgId]
      )).rows[0];
      if (!prog) throw badRequest('Program not found in this college.');
      if (nextSemester > prog.total_semesters) {
        throw badRequest(`Current semester cannot exceed program total semesters (${prog.total_semesters}).`);
      }
    }
    return (await db.query(
      `update campus.batches set
          name = coalesce($3, name),
          department_id = case when $4::boolean then $5::uuid else department_id end,
          academic_year = case when $6::boolean then $7 else academic_year end,
          academic_year_id = case when $8::boolean then $9::uuid else academic_year_id end,
          program_id = case when $10::boolean then $11::uuid else program_id end,
          current_semester = case when $12::boolean then $13::integer else current_semester end,
          campus_id = case when $14::boolean then $15::uuid else campus_id end,
          graduation_year = case when $16::boolean then $17::integer else graduation_year end,
          status = coalesce($18, status),
          archived_at = case
            when $18 = 'archived' then coalesce(archived_at, now())
            when $18 = 'active' then null
            else archived_at
          end
        where id = $1 and org_id = $2
        returning id, name, department_id as "departmentId", academic_year as "academicYear",
                  academic_year_id as "academicYearId", program_id as "programId", current_semester as "currentSemester",
                  campus_id as "campusId", graduation_year as "graduationYear", status, archived_at as "archivedAt"`,
      [
        batchId, orgId,
        body.name ?? null,
        body.departmentId !== undefined, body.departmentId ?? null,
        body.academicYear !== undefined, body.academicYear ?? null,
        body.academicYearId !== undefined, body.academicYearId ?? null,
        body.programId !== undefined, body.programId ?? null,
        body.currentSemester !== undefined, body.currentSemester ?? null,
        body.campusId !== undefined, body.campusId ?? null,
        body.graduationYear !== undefined, body.graduationYear ?? null,
        body.status ?? null,
      ]
    )).rows[0];
  });
  if (!row) throw notFound('Batch not found in this college.');
  res.json(row);
});

academicRouter.get('/batches/:batchId/members', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const batchId = uuid.parse(req.params.batchId);
  await requireAnyPermission(userId, orgId, ['members.view', 'batches.manage', 'org.manage']);
  const { rows, canViewMembers } = await asUser(userId, async (db) => ({
    canViewMembers: await hasPermission(db, orgId, 'members.view'),
    rows: (await db.query<{
      user_id: string; roll_number: string | null; registration_number: string | null; section_id: string | null; section_name: string | null; status: string;
    }>(
      `select bm.user_id, m.roll_number, m.registration_number, bm.section_id, s.name as section_name, m.status::text
         from campus.batch_members bm
         join campus.org_memberships m on m.org_id = bm.org_id and m.user_id = bm.user_id
         left join campus.sections s on s.id = bm.section_id and s.org_id = bm.org_id
        where bm.org_id = $1 and bm.batch_id = $2
        order by m.roll_number nulls last, m.registration_number nulls last`,
      [orgId, batchId]
    )).rows,
  }));
  const names = await people(orgId, rows.map((r) => r.user_id), canViewMembers);
  res.json(rows.map((r) => ({
    userId: r.user_id,
    rollNumber: r.roll_number,
    registrationNumber: r.registration_number,
    sectionId: r.section_id,
    sectionName: r.section_name,
    status: r.status,
    ...names.get(r.user_id),
  })));
});

const promoteSchema = z.object({
  userIds: z.array(uuid).min(1).max(1000).optional(),
  action: z.enum(PROMOTION_ACTIONS).default('promoted'),
  toSemester: z.number().int().min(1).max(20).optional(),
  toAcademicYearId: uuid.nullable().optional(),
  toSemesterId: uuid.nullable().optional(),
  toBatchId: uuid.nullable().optional(),
  archiveBatch: z.boolean().default(false),
  note: z.string().trim().max(500).nullable().optional(),
});

academicRouter.post('/batches/:batchId/promote', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const batchId = uuid.parse(req.params.batchId);
  const body = promoteSchema.parse(req.body ?? {});
  await requirePermission(userId, orgId, 'batches.manage');

  const result = await asUser(userId, async (db) => {
    const batch = (await db.query<{
      id: string; status: string; current_semester: number | null; academic_year_id: string | null;
      program_id: string | null; total_semesters: number | null;
    }>(
      `select b.id, b.status, b.current_semester, b.academic_year_id, b.program_id, p.total_semesters
         from campus.batches b
         left join campus.programs p on p.id = b.program_id and p.org_id = b.org_id
        where b.id = $1 and b.org_id = $2
        for update of b`,
      [batchId, orgId]
    )).rows[0];
    if (!batch) throw notFound('Batch not found in this college.');
    if (batch.status === 'archived') throw conflict('Cannot promote students from an archived batch.');

    if (body.toAcademicYearId) {
      await assertActiveAcademicYear(db, orgId, body.toAcademicYearId);
    } else if (batch.academic_year_id) {
      await assertActiveAcademicYear(db, orgId, batch.academic_year_id);
    }
    if (body.toSemesterId) {
      const sem = (await db.query<{ status: string; academic_year_id: string; ay_status: string }>(
        `select s.status, s.academic_year_id, ay.status as ay_status
           from campus.semesters s
           join campus.academic_years ay on ay.id = s.academic_year_id and ay.org_id = s.org_id
          where s.id = $1 and s.org_id = $2`,
        [body.toSemesterId, orgId]
      )).rows[0];
      if (!sem) throw badRequest('Target semester not found in this college.');
      if (sem.status === 'archived' || sem.ay_status === 'archived') {
        throw badRequest('Target semester or its academic year is archived.');
      }
      if (body.toAcademicYearId && sem.academic_year_id !== body.toAcademicYearId) {
        throw badRequest('Target semester does not belong to the selected academic year.');
      }
    }
    let targetBatchTotalSemesters: number | null = null;
    if (body.toBatchId && body.toBatchId !== batchId) {
      const target = (await db.query<{ status: string; total_semesters: number | null }>(
        `select b.status, p.total_semesters
           from campus.batches b
           left join campus.programs p on p.id = b.program_id and p.org_id = b.org_id
          where b.id = $1 and b.org_id = $2`,
        [body.toBatchId, orgId]
      )).rows[0];
      if (!target) throw badRequest('Target batch not found in this college.');
      if (target.status === 'archived') throw badRequest('Target batch is archived.');
      targetBatchTotalSemesters = target.total_semesters;
    }

    const fromSemester = batch.current_semester;
    const toSemester = body.action === 'promoted'
      ? (body.toSemester ?? (fromSemester ? fromSemester + 1 : 2))
      : body.action === 'retained'
        ? fromSemester
        : null;

    if (body.action === 'promoted' && toSemester !== null) {
      const effectiveMaxSemesters = body.toBatchId && body.toBatchId !== batchId
        ? targetBatchTotalSemesters
        : batch.total_semesters;
      if (effectiveMaxSemesters && toSemester > effectiveMaxSemesters) {
        throw badRequest(`Semester ${toSemester} exceeds the target program's total semesters (${effectiveMaxSemesters}). Use action "graduated" instead.`);
      }
    }

    const members = (await db.query<{ user_id: string; section_id: string | null }>(
      body.userIds
        ? `select bm.user_id, bm.section_id
             from campus.batch_members bm
             join campus.org_memberships m on m.org_id = bm.org_id and m.user_id = bm.user_id
            where bm.org_id = $1 and bm.batch_id = $2 and bm.user_id = any($3::uuid[]) and m.role = 'student'`
        : `select bm.user_id, bm.section_id
             from campus.batch_members bm
             join campus.org_memberships m on m.org_id = bm.org_id and m.user_id = bm.user_id
            where bm.org_id = $1 and bm.batch_id = $2 and m.role = 'student'`,
      body.userIds ? [orgId, batchId, body.userIds] : [orgId, batchId]
    )).rows;

    if (members.length === 0) throw badRequest('No matching students found in this batch.');
    if (body.userIds && members.length !== new Set(body.userIds).size) {
      throw badRequest('One or more selected users are not students in this batch.');
    }

    const totalInBatch = (await db.query<{ n: number }>(
      `select count(*)::int as n from campus.batch_members where org_id = $1 and batch_id = $2`,
      [orgId, batchId]
    )).rows[0].n;
    const isWholeBatch = members.length === totalInBatch;

    const historyBatchId = body.toBatchId ?? batchId;
    const historyAcademicYearId = body.toAcademicYearId ?? batch.academic_year_id;
    const inserted = (await db.query<{ id: string }>(
      `insert into campus.academic_history (
         org_id, user_id, academic_year_id, semester_id, batch_id, section_id,
         from_semester, to_semester, action, actor_id, note
       )
       select $1, r.user_id, $2::uuid, $3::uuid, $4::uuid,
              case when $4::uuid = $5::uuid then r.section_id else null end,
              $6::integer, $7::integer, $8, $9, $10
         from jsonb_to_recordset($11::jsonb) as r(user_id uuid, section_id uuid)
       returning id`,
      [
        orgId,
        historyAcademicYearId ?? null,
        body.toSemesterId ?? null,
        historyBatchId,
        batchId,
        fromSemester ?? null,
        toSemester ?? null,
        body.action,
        userId,
        body.note ?? null,
        JSON.stringify(members),
      ]
    )).rows;

    if (body.toBatchId && body.toBatchId !== batchId) {
      const movingIds = members.map((m) => m.user_id);
      await db.query(
        `insert into campus.batch_members (batch_id, org_id, user_id)
         select $2, $1, unnest($3::uuid[]) on conflict do nothing`,
        [orgId, body.toBatchId, movingIds]
      );
      await db.query(
        `delete from campus.batch_members where org_id = $1 and batch_id = $2 and user_id = any($3::uuid[])`,
        [orgId, batchId, movingIds]
      );
    }

    let batchSemesterUpdated = false;
    if (!body.toBatchId && body.action === 'promoted' && isWholeBatch && toSemester !== null) {
      await db.query(
        `update campus.batches set current_semester = $3,
            academic_year_id = coalesce($4::uuid, academic_year_id)
          where id = $1 and org_id = $2`,
        [batchId, orgId, toSemester, body.toAcademicYearId ?? null]
      );
      batchSemesterUpdated = true;
    }

    if (body.archiveBatch && isWholeBatch && (body.action === 'graduated' || body.action === 'archived')) {
      await db.query(
        `update campus.batches set status = 'archived', archived_at = coalesce(archived_at, now())
          where id = $1 and org_id = $2`,
        [batchId, orgId]
      );
    }

    return {
      count: inserted.length,
      action: body.action,
      fromSemester,
      toSemester,
      batchSemesterUpdated,
      movedToBatchId: body.toBatchId && body.toBatchId !== batchId ? body.toBatchId : null,
      historyIds: inserted.map((r) => r.id),
    };
  });

  res.status(201).json(result);
});

async function fetchHistory(userId: string, orgId: string, whereSql: string, params: unknown[]) {
  const { rows, canViewMembers } = await asUser(userId, async (db) => ({
    canViewMembers: await hasPermission(db, orgId, 'members.view'),
    rows: (await db.query<{
      id: string; user_id: string; academic_year_id: string | null; academic_year_name: string | null;
      semester_id: string | null; semester_label: string | null; batch_id: string | null; batch_name: string | null;
      section_id: string | null; section_name: string | null; from_semester: number | null; to_semester: number | null;
      action: string; actor_id: string | null; note: string | null; created_at: string;
    }>(
      `select ah.id, ah.user_id, ah.academic_year_id, ay.name as academic_year_name,
              ah.semester_id, s.label as semester_label, ah.batch_id, b.name as batch_name,
              ah.section_id, sec.name as section_name, ah.from_semester, ah.to_semester,
              ah.action, ah.actor_id, ah.note, ah.created_at
         from campus.academic_history ah
         left join campus.academic_years ay on ay.id = ah.academic_year_id and ay.org_id = ah.org_id
         left join campus.semesters s on s.id = ah.semester_id and s.org_id = ah.org_id
         left join campus.batches b on b.id = ah.batch_id and b.org_id = ah.org_id
         left join campus.sections sec on sec.id = ah.section_id and sec.org_id = ah.org_id
        where ah.org_id = $1 and ${whereSql}
        order by ah.created_at desc`,
      [orgId, ...params]
    )).rows,
  }));
  const directory = await people(orgId, rows.flatMap((r) => [r.user_id, r.actor_id]), canViewMembers);
  return rows.map((r) => ({
    id: r.id,
    userId: r.user_id,
    studentName: directory.get(r.user_id)?.fullName ?? (canViewMembers ? directory.get(r.user_id)?.email ?? null : null),
    academicYearId: r.academic_year_id,
    academicYearName: r.academic_year_name,
    semesterId: r.semester_id,
    semesterLabel: r.semester_label,
    batchId: r.batch_id,
    batchName: r.batch_name,
    sectionId: r.section_id,
    sectionName: r.section_name,
    fromSemester: r.from_semester,
    toSemester: r.to_semester,
    action: r.action,
    actorId: r.actor_id,
    actorName: r.actor_id ? directory.get(r.actor_id)?.fullName ?? (canViewMembers ? directory.get(r.actor_id)?.email ?? null : null) : 'System',
    note: r.note,
    createdAt: r.created_at,
  }));
}

academicRouter.get('/batches/:batchId/history', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const batchId = uuid.parse(req.params.batchId);
  await requireAnyPermission(userId, orgId, ['members.view', 'records.view', 'batches.manage', 'org.manage']);
  res.json(await fetchHistory(userId, orgId, 'ah.batch_id = $2', [batchId]));
});

academicRouter.get('/members/:memberId/history', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const memberId = uuid.parse(req.params.memberId);
  if (memberId !== userId) {
    await requireAnyPermission(userId, orgId, ['members.view', 'records.view', 'org.manage']);
  }
  res.json(await fetchHistory(userId, orgId, 'ah.user_id = $2', [memberId]));
});

// ── 8. Class Groups (student-only members) ──────────────────────────────────
const classGroupCreateSchema = z.object({
  name: nonEmptyTrim(1, 120),
  subjectId: uuid.nullable().optional(),
  semesterId: uuid.nullable().optional(),
  batchId: uuid.nullable().optional(),
});
const classGroupPatchSchema = classGroupCreateSchema.extend({
  status: z.enum(ARCHIVABLE_STATUS).optional(),
}).partial();

academicRouter.get('/class-groups', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, ['members.view', 'batches.manage', 'org.manage']);
  res.json(await asUser(userId, async (db) => (await db.query(
    `select g.id, g.name, g.subject_id as "subjectId", s.name as "subjectName", s.code as "subjectCode",
            g.semester_id as "semesterId", sem.label as "semesterLabel",
            g.batch_id as "batchId", b.name as "batchName",
            g.status, g.archived_at as "archivedAt",
            (select count(*)::int from campus.class_group_members m where m.group_id = g.id and m.org_id = g.org_id) as "studentCount"
       from campus.class_groups g
       left join campus.subjects s on s.id = g.subject_id and s.org_id = g.org_id
       left join campus.semesters sem on sem.id = g.semester_id and sem.org_id = g.org_id
       left join campus.batches b on b.id = g.batch_id and b.org_id = g.org_id
      where g.org_id = $1
      order by g.status, g.name`,
    [orgId]
  )).rows));
});

academicRouter.post('/class-groups', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const body = classGroupCreateSchema.parse(req.body);
  await requireAnyPermission(userId, orgId, ['batches.manage', 'org.manage']);
  res.status(201).json(await asUser(userId, async (db) => {
    if (body.semesterId) await assertActiveSemester(db, orgId, body.semesterId);
    return (await db.query(
      `insert into campus.class_groups (org_id, name, subject_id, semester_id, batch_id)
       values ($1, $2, $3, $4, $5)
       returning id, name, subject_id as "subjectId", semester_id as "semesterId",
                 batch_id as "batchId", status, archived_at as "archivedAt"`,
      [orgId, body.name, body.subjectId ?? null, body.semesterId ?? null, body.batchId ?? null]
    )).rows[0];
  }));
});

academicRouter.patch('/class-groups/:groupId', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const groupId = uuid.parse(req.params.groupId);
  const body = classGroupPatchSchema.parse(req.body);
  await requireAnyPermission(userId, orgId, ['batches.manage', 'org.manage']);
  const row = await asUser(userId, async (db) => {
    if (body.semesterId) await assertActiveSemester(db, orgId, body.semesterId);
    return (await db.query(
      `update campus.class_groups set
          name = coalesce($3, name),
          subject_id = case when $4::boolean then $5::uuid else subject_id end,
          semester_id = case when $6::boolean then $7::uuid else semester_id end,
          batch_id = case when $8::boolean then $9::uuid else batch_id end,
          status = coalesce($10, status),
          archived_at = case
            when $10 = 'archived' then coalesce(archived_at, now())
            when $10 = 'active' then null
            else archived_at
          end
        where id = $1 and org_id = $2
        returning id, name, subject_id as "subjectId", semester_id as "semesterId",
                  batch_id as "batchId", status, archived_at as "archivedAt"`,
      [
        groupId, orgId, body.name ?? null,
        body.subjectId !== undefined, body.subjectId ?? null,
        body.semesterId !== undefined, body.semesterId ?? null,
        body.batchId !== undefined, body.batchId ?? null,
        body.status ?? null,
      ]
    )).rows[0];
  });
  if (!row) throw notFound('Class group not found in this college.');
  res.json(row);
});

academicRouter.get('/class-groups/:groupId/members', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const groupId = uuid.parse(req.params.groupId);
  await requireAnyPermission(userId, orgId, ['members.view', 'batches.manage', 'org.manage']);
  const { rows, canViewMembers } = await asUser(userId, async (db) => ({
    canViewMembers: await hasPermission(db, orgId, 'members.view'),
    rows: (await db.query<{
      user_id: string; roll_number: string | null; registration_number: string | null; added_at: string;
    }>(
      `select cgm.user_id, m.roll_number, m.registration_number, cgm.added_at
         from campus.class_group_members cgm
         join campus.org_memberships m on m.org_id = cgm.org_id and m.user_id = cgm.user_id
        where cgm.org_id = $1 and cgm.group_id = $2
        order by m.roll_number nulls last, m.registration_number nulls last`,
      [orgId, groupId]
    )).rows,
  }));
  const names = await people(orgId, rows.map((r) => r.user_id), canViewMembers);
  res.json(rows.map((r) => ({
    userId: r.user_id,
    rollNumber: r.roll_number,
    registrationNumber: r.registration_number,
    addedAt: r.added_at,
    ...names.get(r.user_id),
  })));
});

const classGroupMembersBody = z.object({ userIds: z.array(uuid).min(1).max(500) });

academicRouter.post('/class-groups/:groupId/members', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const groupId = uuid.parse(req.params.groupId);
  const { userIds } = classGroupMembersBody.parse(req.body);
  await requireAnyPermission(userId, orgId, ['batches.manage', 'org.manage']);
  const added = await asUser(userId, async (db) => {
    const group = (await db.query<{ status: string }>(
      `select status from campus.class_groups where id = $1 and org_id = $2`,
      [groupId, orgId]
    )).rows[0];
    if (!group) throw notFound('Class group not found in this college.');
    if (group.status === 'archived') throw conflict('Cannot modify an archived class group.');
    const memberships = (await db.query<{ user_id: string; role: string }>(
      `select user_id, role::text as role from campus.org_memberships where org_id = $1 and user_id = any($2::uuid[])`,
      [orgId, userIds]
    )).rows;
    const byId = new Map(memberships.map((m) => [m.user_id, m.role]));
    for (const id of userIds) {
      const role = byId.get(id);
      if (!role) throw badRequest('One or more selected users are not members of this college.');
      if (role !== 'student') throw badRequest('Only students can be added to a class group.');
    }
    return (await db.query(
      `insert into campus.class_group_members (group_id, org_id, user_id)
       select $2, $1, unnest($3::uuid[])
       on conflict do nothing`,
      [orgId, groupId, userIds]
    )).rowCount ?? 0;
  });
  res.status(201).json({ added });
});

academicRouter.delete('/class-groups/:groupId/members/:userId', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const groupId = uuid.parse(req.params.groupId);
  const memberId = uuid.parse(req.params.userId);
  await requireAnyPermission(userId, orgId, ['batches.manage', 'org.manage']);
  const n = await asUser(userId, async (db) => (await db.query(
    `delete from campus.class_group_members where org_id = $1 and group_id = $2 and user_id = $3`,
    [orgId, groupId, memberId]
  )).rowCount);
  if (!n) throw notFound('Member not found in this class group.');
  res.status(204).end();
});

// ── 9. Individual Member Creation, Profile Edit, Bulk Status & Roster Revoke ─
academicRouter.get('/members', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const role = typeof req.query.role === 'string' && (['owner', ...ASSIGNABLE_ROLES] as const).includes(req.query.role as 'owner')
    ? req.query.role
    : null;
  await requireAnyPermission(userId, orgId, ['members.view', 'members.manage', 'batches.manage', 'org.manage']);
  const { rows, canViewMembers } = await asUser(userId, async (db) => ({
    canViewMembers: await hasPermission(db, orgId, 'members.view'),
    rows: (await db.query<{
      user_id: string; role: string; status: string; roll_number: string | null;
      registration_number: string | null; designation: string | null;
      department_id: string | null; department_name: string | null; batches: string[] | null;
    }>(
      `select m.user_id, m.role::text, m.status::text, m.roll_number, m.registration_number, m.designation,
              m.department_id, d.name as department_name,
              (select array_agg(b.name order by b.name) from campus.batch_members bm
                 join campus.batches b on b.id = bm.batch_id and b.org_id = bm.org_id
                where bm.org_id = m.org_id and bm.user_id = m.user_id) as batches
         from campus.org_memberships m
         left join campus.departments d on d.id = m.department_id and d.org_id = m.org_id
        where m.org_id = $1 and ($2::text is null or m.role::text = $2)
        order by m.role, m.roll_number nulls last, m.registration_number nulls last`,
      [orgId, role]
    )).rows,
  }));
  const directory = await people(orgId, rows.map((r) => r.user_id), canViewMembers);
  res.json(rows.map((r) => ({
    userId: r.user_id,
    role: r.role,
    status: r.status,
    rollNumber: r.roll_number,
    registrationNumber: r.registration_number,
    designation: r.designation,
    departmentId: r.department_id,
    departmentName: r.department_name,
    batches: r.batches ?? [],
    ...directory.get(r.user_id),
  })));
});

const individualMemberSchema = z.object({
  email: z.string().trim().email().max(254),
  fullName: nonEmptyTrim(1, 120),
  role: z.enum(ASSIGNABLE_ROLES).default('student'),
  rollNumber: z.string().trim().max(40).nullable().optional(),
  registrationNumber: z.string().trim().max(60).nullable().optional(),
  designation: z.string().trim().max(120).nullable().optional(),
  departmentId: uuid.nullable().optional(),
  batchId: uuid.nullable().optional(),
  sectionId: uuid.nullable().optional(),
  record: z.object({
    cgpa: z.number().min(0).max(10).nullable(),
    backlogs: z.number().int().min(0).max(100).nullable(),
    tenthPercent: z.number().min(0).max(100).nullable(),
    twelfthPercent: z.number().min(0).max(100).nullable(),
  }).partial().optional(),
}).strict();

academicRouter.post('/members/individual', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const body = individualMemberSchema.parse(req.body);
  const normalizedEmail = body.email.toLowerCase();

  await requirePermission(userId, orgId, 'members.manage');
  if (body.role !== 'student' && (body.batchId || body.sectionId)) {
    throw badRequest('Batches and sections can only be assigned to student members.');
  }
  if (body.batchId) {
    await requirePermission(userId, orgId, 'batches.manage');
  }
  const hasRecord = body.record !== undefined && Object.values(body.record).some((v) => v !== undefined);
  if (hasRecord) {
    await requirePermission(userId, orgId, 'records.view');
  }

  // Only inspect org-local membership + seats to eliminate Forge-wide email enumeration.
  const lookup = await asSystem(async (db) => {
    const existingMember = (await db.query<{ exists: boolean }>(
      `select exists(
         select 1 from campus.org_memberships m
           join public.users u on u.id = m.user_id
          where m.org_id = $1 and lower(u.email) = $2
       ) as exists`,
      [orgId, normalizedEmail]
    )).rows[0]?.exists === true;
    const seatsLeft = body.role === 'student'
      ? (await db.query<{ n: number | null }>(`select campus.seats_available($1) as n`, [orgId])).rows[0]?.n ?? null
      : null;
    return { existingMember, seatsLeft };
  });

  if (lookup.existingMember) {
    throw conflict('This person is already a member of this college.');
  }
  if (body.role === 'student' && lookup.seatsLeft === 0) {
    throw badRequest('This college has used all student seats. Raise the seat limit or suspend inactive students first.');
  }

  const created = await asUser(userId, async (db) => {
    // Enforce permission ceiling: callers cannot create/invite roles with permissions they lack.
    await assertPermissionCeiling(db, orgId, await rolePermissionsOf(db, body.role));

    let sectionName: string | null = null;
    if (body.batchId) {
      const b = (await db.query<{ status: string }>(
        `select status from campus.batches where id = $1 and org_id = $2`,
        [body.batchId, orgId]
      )).rows[0];
      if (!b) throw badRequest('Batch not found in this college.');
      if (b.status === 'archived') throw badRequest('Cannot add a member to an archived batch.');
    }
    if (body.sectionId) {
      if (!body.batchId) throw badRequest('Select a batch before choosing a section.');
      const sec = (await db.query<{ name: string }>(
        `select name from campus.sections where id = $1 and batch_id = $2 and org_id = $3`,
        [body.sectionId, body.batchId, orgId]
      )).rows[0];
      if (!sec) throw badRequest('Section not found in the selected batch.');
      sectionName = sec.name;
    }

    // Always queue via pending roster entry (claimed only once auth.users.email_confirmed_at is set).
    // Never silently attach existing/unverified/cross-org users and never expose a Forge-wide oracle.
    const existingRoster = (await db.query<{ id: string; status: string }>(
      `select id, status from campus.roster_entries where org_id = $1 and email = $2 for update`,
      [orgId, normalizedEmail]
    )).rows[0];
    if (existingRoster?.status === 'pending') {
      throw conflict('A pending invite already exists for this email.');
    }
    if (existingRoster?.status === 'claimed') {
      throw conflict('This email has already been claimed in this college.');
    }

    const entry = existingRoster?.status === 'revoked'
      ? (await db.query<{ id: string }>(
          `update campus.roster_entries set
              full_name = $3, role = $4::campus.org_role, roll_number = $5, registration_number = $6,
              designation = $7, department_id = $8, batch_id = $9, section_name = $10,
              cgpa = $11, active_backlogs = $12, tenth_percent = $13, twelfth_percent = $14,
              status = 'pending', created_by = $15
            where id = $1 and org_id = $2
            returning id`,
          [
            existingRoster.id, orgId, body.fullName, body.role, body.rollNumber ?? null, body.registrationNumber ?? null,
            body.designation ?? null, body.departmentId ?? null, body.batchId ?? null, sectionName,
            body.record?.cgpa ?? null, body.record?.backlogs ?? null,
            body.record?.tenthPercent ?? null, body.record?.twelfthPercent ?? null, userId,
          ]
        )).rows[0]
      : (await db.query<{ id: string }>(
          `insert into campus.roster_entries (
             org_id, email, full_name, role, roll_number, registration_number, designation,
             department_id, batch_id, section_name, cgpa, active_backlogs, tenth_percent, twelfth_percent,
             status, created_by
           )
           values ($1, $2, $3, $4::campus.org_role, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, 'pending', $15)
           returning id`,
          [
            orgId, normalizedEmail, body.fullName, body.role, body.rollNumber ?? null, body.registrationNumber ?? null,
            body.designation ?? null, body.departmentId ?? null, body.batchId ?? null, sectionName,
            body.record?.cgpa ?? null, body.record?.backlogs ?? null,
            body.record?.tenthPercent ?? null, body.record?.twelfthPercent ?? null, userId,
          ]
        )).rows[0];

    return {
      kind: 'roster' as const,
      entryId: entry.id,
      email: normalizedEmail,
      fullName: body.fullName,
      role: body.role,
      status: 'pending' as const,
      rollNumber: body.rollNumber ?? null,
      registrationNumber: body.registrationNumber ?? null,
      designation: body.designation ?? null,
    };
  });

  res.status(201).json(created);
});

const bulkStatusSchema = z.object({
  status: z.enum(['active', 'suspended']),
  userIds: z.array(uuid).min(1).max(1000),
}).strict();

academicRouter.post('/members/bulk-status', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const body = bulkStatusSchema.parse(req.body);
  await requirePermission(userId, orgId, 'members.manage');

  const uniqueIds = [...new Set(body.userIds)];
  const eligibleIds = uniqueIds.filter((id) => id !== userId);
  if (eligibleIds.length > 0) {
    const callerIsPlatformAdmin = await asUser(userId, async (db) => (await db.query<{ ok: boolean }>(
      `select campus.is_platform_admin() as ok`
    )).rows[0]?.ok === true);
    const heldPerms = await asSystem(async (db) => {
      const isOwner = (await db.query<{ ok: boolean }>(
        `select exists (select 1 from campus.org_memberships m
                         where m.org_id = $1 and m.user_id = $2 and m.role = 'owner' and m.status = 'active') as ok`,
        [orgId, userId]
      )).rows[0]?.ok === true;
      if (isOwner || callerIsPlatformAdmin) return [] as string[];
      const { rows } = await db.query<{ permission: string }>(
        `select distinct p
           from campus.org_memberships m,
                unnest(campus.user_permissions($1, m.user_id)) as p
          where m.org_id = $1 and m.user_id = any($2::uuid[]) and m.role <> 'owner'`,
        [orgId, eligibleIds]
      );
      return rows.map((r) => r.permission);
    });
    if (heldPerms.length > 0) {
      await asUser(userId, (db) => assertPermissionCeiling(db, orgId, heldPerms));
    }
  }
  const changed = eligibleIds.length === 0
    ? 0
    : await asUser(userId, async (db) => (await db.query(
        `update campus.org_memberships set status = $3::campus.member_status
          where org_id = $1 and user_id = any($2::uuid[]) and role <> 'owner' and status <> $3::campus.member_status`,
        [orgId, eligibleIds, body.status]
      )).rowCount ?? 0);

  res.json({ changed, skipped: uniqueIds.length - changed, status: body.status });
});

const memberProfilePatchSchema = z.object({
  rollNumber: z.string().trim().max(40).nullable().optional(),
  registrationNumber: z.string().trim().max(60).nullable().optional(),
  designation: z.string().trim().max(120).nullable().optional(),
  departmentId: uuid.nullable().optional(),
}).strict();

academicRouter.patch('/members/:memberId/profile', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const memberId = uuid.parse(req.params.memberId);
  const body = memberProfilePatchSchema.parse(req.body);
  await requirePermission(userId, orgId, 'members.manage');

  const updated = await asUser(userId, async (db) => (await db.query(
    `update campus.org_memberships set
        roll_number = case when $3::boolean then $4 else roll_number end,
        registration_number = case when $5::boolean then $6 else registration_number end,
        designation = case when $7::boolean then $8 else designation end,
        department_id = case when $9::boolean then $10::uuid else department_id end
      where org_id = $1 and user_id = $2
      returning user_id as "userId", roll_number as "rollNumber",
                registration_number as "registrationNumber", designation, department_id as "departmentId"`,
    [
      orgId, memberId,
      body.rollNumber !== undefined, body.rollNumber ?? null,
      body.registrationNumber !== undefined, body.registrationNumber ?? null,
      body.designation !== undefined, body.designation ?? null,
      body.departmentId !== undefined, body.departmentId ?? null,
    ]
  )).rows[0]);
  if (!updated) throw notFound('Member not found, or you cannot edit their profile.');
  res.json(updated);
});

academicRouter.get('/roster', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requirePermission(userId, orgId, 'members.manage');
  res.json(await asUser(userId, async (db) => (await db.query(
    `select r.id, r.email, r.full_name as "fullName", r.role::text, r.roll_number as "rollNumber",
            r.registration_number as "registrationNumber", r.designation,
            r.status, d.name as department, b.name as batch, r.section_name as "sectionName",
            r.created_at as "createdAt", r.claimed_at as "claimedAt"
       from campus.roster_entries r
       left join campus.departments d on d.id = r.department_id and d.org_id = r.org_id
       left join campus.batches b on b.id = r.batch_id and b.org_id = r.org_id
      where r.org_id = $1
      order by case r.status when 'pending' then 0 when 'claimed' then 1 else 2 end, r.created_at desc`,
    [orgId]
  )).rows));
});

academicRouter.post('/roster/revoke/:entryId', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const entryId = uuid.parse(req.params.entryId);
  await requirePermission(userId, orgId, 'members.manage');

  const row = await asUser(userId, async (db) => {
    const existing = (await db.query<{ status: string }>(
      `select status from campus.roster_entries where id = $1 and org_id = $2 for update`,
      [entryId, orgId]
    )).rows[0];
    if (!existing) throw notFound('Invite not found in this college.');
    if (existing.status === 'claimed') throw conflict('This invite has already been claimed. Suspend the member instead.');
    if (existing.status === 'revoked') throw conflict('This invite is already revoked.');
    return (await db.query(
      `update campus.roster_entries set status = 'revoked'
        where id = $1 and org_id = $2
        returning id, email, status`,
      [entryId, orgId]
    )).rows[0];
  });
  res.json(row);
});

// ── 10. Faculty Assignments (campus.batch_faculty) ──────────────────────────
const facultyAssignmentCreateSchema = z.object({
  batchId: uuid,
  userId: uuid,
  subjectId: uuid.nullable().optional(),
  semesterId: uuid.nullable().optional(),
  roleLabel: z.string().trim().max(80).nullable().optional(),
}).strict();

academicRouter.get('/faculty-assignments', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const batchId = typeof req.query.batchId === 'string' ? uuid.parse(req.query.batchId) : null;
  const facultyId = typeof req.query.userId === 'string' ? uuid.parse(req.query.userId) : null;
  const subjectId = typeof req.query.subjectId === 'string' ? uuid.parse(req.query.subjectId) : null;
  const semesterId = typeof req.query.semesterId === 'string' ? uuid.parse(req.query.semesterId) : null;
  await requireAnyPermission(userId, orgId, ['members.view', 'batches.manage', 'reports.view', 'org.manage']);

  const { rows, canViewMembers } = await asUser(userId, async (db) => ({
    canViewMembers: await hasPermission(db, orgId, 'members.view'),
    rows: (await db.query<{
      id: string; batch_id: string; batch_name: string; user_id: string; designation: string | null; role: string;
      subject_id: string | null; subject_code: string | null; subject_name: string | null;
      semester_id: string | null; semester_label: string | null; role_label: string | null; added_at: string;
    }>(
      `select bf.id, bf.batch_id, b.name as batch_name, bf.user_id, m.designation, m.role::text,
              bf.subject_id, s.code as subject_code, s.name as subject_name,
              bf.semester_id, sem.label as semester_label, bf.role_label, bf.added_at
         from campus.batch_faculty bf
         join campus.batches b on b.id = bf.batch_id and b.org_id = bf.org_id
         join campus.org_memberships m on m.org_id = bf.org_id and m.user_id = bf.user_id
         left join campus.subjects s on s.id = bf.subject_id and s.org_id = bf.org_id
         left join campus.semesters sem on sem.id = bf.semester_id and sem.org_id = bf.org_id
        where bf.org_id = $1
          and ($2::uuid is null or bf.batch_id = $2)
          and ($3::uuid is null or bf.user_id = $3)
          and ($4::uuid is null or bf.subject_id = $4)
          and ($5::uuid is null or bf.semester_id = $5)
        order by b.name, s.code nulls last, bf.added_at desc`,
      [orgId, batchId, facultyId, subjectId, semesterId]
    )).rows,
  }));
  const directory = await people(orgId, rows.map((r) => r.user_id), canViewMembers);
  res.json(rows.map((r) => ({
    id: r.id,
    batchId: r.batch_id,
    batchName: r.batch_name,
    userId: r.user_id,
    facultyName: directory.get(r.user_id)?.fullName ?? directory.get(r.user_id)?.email ?? null,
    facultyEmail: directory.get(r.user_id)?.email ?? null,
    facultyRole: r.role,
    designation: r.designation,
    subjectId: r.subject_id,
    subjectCode: r.subject_code,
    subjectName: r.subject_name,
    semesterId: r.semester_id,
    semesterLabel: r.semester_label,
    roleLabel: r.role_label,
    addedAt: r.added_at,
  })));
});

academicRouter.post('/faculty-assignments', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const body = facultyAssignmentCreateSchema.parse(req.body);
  await requirePermission(userId, orgId, 'batches.manage');

  const row = await asUser(userId, async (db) => {
    await assertNotStudent(db, orgId, body.userId, 'Faculty member');
    if (body.semesterId) await assertActiveSemester(db, orgId, body.semesterId);
    return (await db.query(
      `insert into campus.batch_faculty (org_id, batch_id, user_id, subject_id, semester_id, role_label)
       values ($1, $2, $3, $4, $5, $6)
       returning id, batch_id as "batchId", user_id as "userId", subject_id as "subjectId",
                 semester_id as "semesterId", role_label as "roleLabel", added_at as "addedAt"`,
      [orgId, body.batchId, body.userId, body.subjectId ?? null, body.semesterId ?? null, body.roleLabel ?? null]
    )).rows[0];
  });
  res.status(201).json(row);
});

academicRouter.delete('/faculty-assignments/:assignmentId', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const assignmentId = uuid.parse(req.params.assignmentId);
  await requirePermission(userId, orgId, 'batches.manage');
  const n = await asUser(userId, async (db) => (await db.query(
    `delete from campus.batch_faculty where id = $1 and org_id = $2`,
    [assignmentId, orgId]
  )).rowCount);
  if (!n) throw notFound('Faculty assignment not found in this college.');
  res.status(204).end();
});
