import { Router, Request } from 'express';
import { z } from 'zod';
import { userOf } from '../auth';
import { asSystem, asUser, Db } from '../db';
import { env } from '../env';
import { badRequest, conflict, forbidden, HttpError, notFound } from '../errors';
import { requirePermission, type Permission } from '../permissions';

export const rolesRouter = Router({ mergeParams: true });

const uuid = z.string().uuid();
const orgIdOf = (req: Request) => uuid.parse(req.params.orgId);

const ALL_ROLES = [
  'owner',
  'admin',
  'principal',
  'exam_controller',
  'hod',
  'placement_officer',
  'faculty',
  'evaluator',
  'invigilator',
  'auditor',
  'student',
] as const;

export type InstitutionalRole = (typeof ALL_ROLES)[number];

const INHERITABLE_BASE_ROLES = [
  'admin',
  'principal',
  'exam_controller',
  'hod',
  'placement_officer',
  'faculty',
  'evaluator',
  'invigilator',
  'auditor',
  'student',
] as const;

const ORG_WIDE_ROLES = new Set<string>(['owner', 'admin', 'principal', 'exam_controller', 'auditor']);

const ASSIGNABLE_PERMISSIONS = [
  'members.manage',
  'members.view',
  'batches.manage',
  'content.create',
  'assessments.create',
  'assessments.grade',
  'assessments.invigilate',
  'reports.view',
  'reports.export',
  'records.view',
  'placements.manage',
  'community.moderate',
  'audit.view',
] as const;

const ROLE_META: Record<InstitutionalRole, { label: string; description: string; assignable: boolean }> = {
  owner: {
    label: 'Owner',
    description: 'Full institutional authority including college settings, billing, and audit visibility.',
    assignable: false,
  },
  admin: {
    label: 'Admin',
    description: 'Manages people, batches, roles, scopes, exams, placements, and audit logs.',
    assignable: true,
  },
  principal: {
    label: 'Principal',
    description: 'Read-only institution-wide oversight across reports, exports, members, and academic records.',
    assignable: true,
  },
  exam_controller: {
    label: 'Exam controller',
    description: 'Runs examinations, schedules assignments, invigilates, grades, and manages exam batches.',
    assignable: true,
  },
  hod: {
    label: 'Head of department',
    description: 'Department-scoped academic leadership for batches, content, exams, grading, and reports.',
    assignable: true,
  },
  placement_officer: {
    label: 'Placement officer',
    description: 'Coordinates placement drives, eligibility lists, academic records, and placement reports.',
    assignable: true,
  },
  faculty: {
    label: 'Faculty',
    description: 'Creates questions and tests, assigns assessments, invigilates, grades, and moderates community.',
    assignable: true,
  },
  evaluator: {
    label: 'Evaluator',
    description: 'Marks written and coding answers on assigned exams or scripts.',
    assignable: true,
  },
  invigilator: {
    label: 'Invigilator',
    description: 'Monitors live exams, extends time, ends attempts, and logs incident reviews.',
    assignable: true,
  },
  auditor: {
    label: 'Auditor',
    description: 'Strictly read-only compliance oversight with access to reports, members, and audit logs.',
    assignable: true,
  },
  student: {
    label: 'Student',
    description: 'Learner account with no staff permissions; cannot receive custom roles or enter the staff portal.',
    assignable: true,
  },
};

const SCOPE_TYPES = ['department', 'batch', 'subject', 'assignment'] as const;
type ScopeType = (typeof SCOPE_TYPES)[number];

const PERMISSION_AUDIT_ENTITIES = ['custom_roles', 'org_memberships', 'role_scopes', 'password_reset'] as const;
const REDACTED_KEYS = new Set([
  'token', 'reset_token', 'recovery_token', 'password', 'email', 'secret',
  'cgpa', 'active_backlogs', 'tenth_percent', 'twelfth_percent',
]);
const STUDENT_ROLE_NOTE =
  'Students hold zero staff permissions, cannot be assigned custom roles (enforced by org_memberships_custom_role_staff), and are excluded from the staff portal workspace.';

// ── Bounded sliding-window rate limiter for password resets ─────────────────
interface WindowHit {
  timestamps: number[];
}

function createWindowLimiter(maxHits: number, windowMs: number, maxEntries = 10_000) {
  const buckets = new Map<string, WindowHit>();
  const timer = setInterval(() => {
    const cutoff = Date.now() - windowMs;
    for (const [k, v] of buckets) {
      const fresh = v.timestamps.filter((t) => t > cutoff);
      if (fresh.length === 0) buckets.delete(k);
      else v.timestamps = fresh;
    }
  }, windowMs);
  timer.unref?.();

  return {
    check(key: string): { allowed: true } | { allowed: false; retryAfterSec: number } {
      const now = Date.now();
      const cutoff = now - windowMs;
      const existing = (buckets.get(key)?.timestamps ?? []).filter((t) => t > cutoff);
      if (existing.length >= maxHits) {
        const retryAfterSec = Math.max(1, Math.ceil((existing[0] + windowMs - now) / 1000));
        return { allowed: false, retryAfterSec };
      }
      existing.push(now);
      if (!buckets.has(key) && buckets.size >= maxEntries) {
        const oldest = buckets.keys().next().value;
        if (oldest !== undefined) buckets.delete(oldest);
      }
      buckets.set(key, { timestamps: existing });
      return { allowed: true };
    },
    reset() {
      buckets.clear();
    },
  };
}

const resetCallerLimiter = createWindowLimiter(10, 60_000);
const resetTargetLimiter = createWindowLimiter(3, 10 * 60_000);

/** Reset in-memory password-reset rate limits (for tests only). */
export function resetPasswordResetLimiters(): void {
  resetCallerLimiter.reset();
  resetTargetLimiter.reset();
}

// ── Shared helpers ──────────────────────────────────────────────────────────
async function peopleInOrg(orgId: string, userIds: string[]) {
  const unique = [...new Set(userIds)];
  if (unique.length === 0) return new Map<string, { fullName: string | null; email: string | null; role: string }>();
  return asSystem(async (db) => {
    const { rows } = await db.query<{
      id: string;
      full_name: string | null;
      email: string;
      role: string | null;
      status: string | null;
    }>(
      `select u.id, u.full_name, u.email, m.role::text as role, m.status::text as status
         from public.users u
         left join campus.org_memberships m on m.user_id = u.id and m.org_id = $1
        where u.id = any($2::uuid[])
          and (
            m.user_id is not null
            or exists (select 1 from campus.audit_log al where al.org_id = $1 and al.actor_id = u.id)
            or exists (select 1 from campus.role_scopes rs where rs.org_id = $1 and rs.granted_by = u.id)
          )`,
      [orgId, unique]
    );
    return new Map(
      rows.map((r) => [
        r.id,
        { fullName: r.full_name, email: r.status === 'active' ? r.email : null, role: r.role ?? 'member' },
      ])
    );
  });
}

async function callerPrivilege(db: Db, orgId: string): Promise<{ isPlatform: boolean; isOwner: boolean }> {
  const { rows } = await db.query<{ is_platform: boolean; is_owner: boolean }>(
    `select campus.is_platform_admin() as is_platform,
            exists (select 1 from campus.org_memberships m
                     where m.org_id = $1 and m.user_id = (select auth.uid()) and m.role = 'owner' and m.status = 'active') as is_owner`,
    [orgId]
  );
  return { isPlatform: rows[0]?.is_platform === true, isOwner: rows[0]?.is_owner === true };
}

/** Non-owners/non-platform-admins may only hold/delegate permissions they themselves possess. */
async function assertPermissionCeiling(db: Db, orgId: string, permissions: readonly string[]): Promise<void> {
  const unique = [...new Set(permissions)];
  if (unique.length === 0) return;
  const priv = await callerPrivilege(db, orgId);
  if (priv.isPlatform || priv.isOwner) return;
  const { rows: missing } = await db.query<{ p: string }>(
    `select p from unnest($2::text[]) as p where not campus.has_org_permission($1, p)`,
    [orgId, unique]
  );
  if (missing.length > 0) {
    throw forbidden(`You cannot grant or modify permissions you do not hold: ${missing.map((m) => m.p).join(', ')}.`);
  }
}

async function effectiveRolePermissions(roleId: string): Promise<string[]> {
  return asSystem(async (db) => {
    const { rows } = await db.query<{ perms: string[] }>(
      `select campus.effective_custom_role_permissions($1) as perms`,
      [roleId]
    );
    return rows[0]?.perms ?? [];
  });
}

async function baseRolePermissions(db: Db, role: string): Promise<string[]> {
  const { rows } = await db.query<{ permission: string }>(
    `select permission from campus.role_permissions where role = $1::campus.org_role`,
    [role]
  );
  return rows.map((r) => r.permission);
}

/** Fetch target member's effective permissions via asSystem AFTER caller auth. */
async function targetMemberInfo(orgId: string, targetUserId: string) {
  return asSystem(async (db) => {
    const { rows } = await db.query<{
      role: string;
      status: string;
      custom_role_id: string | null;
      email: string;
      perms: string[];
      email_confirmed: boolean;
      is_platform_admin: boolean;
      owns_other_org: boolean;
    }>(
      `select m.role::text as role, m.status::text as status, m.custom_role_id, u.email,
              campus.user_permissions($1, $2) as perms,
              exists (select 1 from auth.users au where au.id = u.id and au.email_confirmed_at is not null) as email_confirmed,
              u.role in ('admin', 'super_admin') as is_platform_admin,
              exists (select 1 from campus.org_memberships om
                       where om.user_id = u.id and om.org_id <> $1 and om.role = 'owner' and om.status = 'active') as owns_other_org
         from campus.org_memberships m
         join public.users u on u.id = m.user_id
        where m.org_id = $1 and m.user_id = $2`,
      [orgId, targetUserId]
    );
    return rows[0] ?? null;
  });
}

async function assertCallerCanDelegateScope(
  callerId: string,
  orgId: string,
  targetUserId: string,
  scopeType: ScopeType,
  scopeId: string
): Promise<void> {
  const priv = await asUser(callerId, (db) => callerPrivilege(db, orgId));
  if (priv.isPlatform || priv.isOwner) return;
  if (targetUserId === callerId) {
    throw forbidden('You cannot modify your own access scopes.');
  }
  const hasScope = await asSystem(async (db) => {
    const { rows } = await db.query<{ ok: boolean }>(
      `select campus.user_has_scope($1, $2, $3, $4) as ok`,
      [orgId, callerId, scopeType, scopeId]
    );
    return rows[0]?.ok === true;
  });
  if (!hasScope) {
    throw forbidden(`You do not hold scope over this ${scopeType}.`);
  }
}

async function assertCallerCoversMember(
  userId: string,
  orgId: string,
  target: { role: string; perms: string[] },
  actionLabel: string
): Promise<void> {
  const priv = await asUser(userId, (db) => callerPrivilege(db, orgId));
  if (priv.isPlatform || priv.isOwner) return;
  if (target.role === 'owner') {
    throw forbidden(`Only a college owner can ${actionLabel} an owner account.`);
  }
  await asUser(userId, (db) => assertPermissionCeiling(db, orgId, target.perms));
}

async function assertScopeTargetExists(db: Db, orgId: string, scopeType: ScopeType, scopeId: string): Promise<void> {
  const table =
    scopeType === 'department'
      ? { sql: `select 1 from campus.departments where id = $1 and org_id = $2`, msg: 'Department not found in this college.' }
      : scopeType === 'batch'
        ? { sql: `select 1 from campus.batches where id = $1 and org_id = $2`, msg: 'Batch not found in this college.' }
        : scopeType === 'subject'
          ? { sql: `select 1 from campus.subjects where id = $1 and org_id = $2`, msg: 'Subject not found in this college.' }
          : { sql: `select 1 from campus.assignments where id = $1 and org_id = $2`, msg: 'Assignment not found in this college.' };
  const { rowCount } = await db.query(table.sql, [scopeId, orgId]);
  if (!rowCount) throw badRequest(table.msg);
}

async function resolveScopeNames(
  orgId: string,
  rows: Array<{ scope_type: ScopeType; scope_id: string }>
): Promise<Map<string, string>> {
  const depts = rows.filter((r) => r.scope_type === 'department').map((r) => r.scope_id);
  const batches = rows.filter((r) => r.scope_type === 'batch').map((r) => r.scope_id);
  const subjects = rows.filter((r) => r.scope_type === 'subject').map((r) => r.scope_id);
  const assignments = rows.filter((r) => r.scope_type === 'assignment').map((r) => r.scope_id);
  const out = new Map<string, string>();
  await asSystem(async (db) => {
    if (depts.length > 0) {
      const { rows: d } = await db.query<{ id: string; name: string; code: string }>(
        `select id, name, code from campus.departments where org_id = $1 and id = any($2::uuid[])`,
        [orgId, depts]
      );
      for (const r of d) out.set(`department:${r.id}`, `${r.name} (${r.code})`);
    }
    if (batches.length > 0) {
      const { rows: b } = await db.query<{ id: string; name: string }>(
        `select id, name from campus.batches where org_id = $1 and id = any($2::uuid[])`,
        [orgId, batches]
      );
      for (const r of b) out.set(`batch:${r.id}`, r.name);
    }
    if (subjects.length > 0) {
      const { rows: s } = await db.query<{ id: string; name: string; code: string }>(
        `select id, name, code from campus.subjects where org_id = $1 and id = any($2::uuid[])`,
        [orgId, subjects]
      );
      for (const r of s) out.set(`subject:${r.id}`, `${r.name} (${r.code})`);
    }
    if (assignments.length > 0) {
      const { rows: a } = await db.query<{ id: string; title: string }>(
        `select id, title from campus.assignments where org_id = $1 and id = any($2::uuid[])`,
        [orgId, assignments]
      );
      for (const r of a) out.set(`assignment:${r.id}`, r.title);
    }
  });
  return out;
}

async function loadCustomRoleCatalog(orgId: string) {
  return asSystem(async (db) => {
    const { rows } = await db.query<{
      id: string;
      name: string;
      description: string | null;
      permissions: string[];
      effective_permissions: string[];
      parent_role_id: string | null;
      parent_role_name: string | null;
      parent_base_role: InstitutionalRole | null;
      depth: number;
      member_count: number;
      scope_count: number;
      created_at: string;
    }>(
      `with recursive tree as (
         select cr.id, cr.parent_role_id, 1 as depth, array[cr.id] as visited
           from campus.custom_roles cr
          where cr.org_id = $1 and cr.parent_role_id is null
         union all
         select c.id, c.parent_role_id, t.depth + 1, t.visited || c.id
           from tree t
           join campus.custom_roles c on c.parent_role_id = t.id and c.org_id = $1
          where not (c.id = any(t.visited)) and t.depth < 5
       )
       select cr.id, cr.name, cr.description, cr.permissions,
              campus.effective_custom_role_permissions(cr.id) as effective_permissions,
              cr.parent_role_id,
              p.name as parent_role_name,
              cr.parent_base_role::text as parent_base_role,
              coalesce(t.depth, 1)::int as depth,
              (select count(*) from campus.org_memberships m
                where m.org_id = $1 and m.custom_role_id = cr.id)::int as member_count,
              (select count(*) from campus.role_scopes rs
                join campus.org_memberships m on m.org_id = rs.org_id and m.user_id = rs.user_id
                where rs.org_id = $1 and m.custom_role_id = cr.id)::int as scope_count,
              cr.created_at
         from campus.custom_roles cr
         left join campus.custom_roles p on p.id = cr.parent_role_id and p.org_id = $1
         left join tree t on t.id = cr.id
        where cr.org_id = $1
        order by coalesce(t.depth, 1), cr.name`,
      [orgId]
    );
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description,
      permissions: r.permissions,
      effectivePermissions: r.effective_permissions,
      parentRoleId: r.parent_role_id,
      parentRoleName: r.parent_role_name,
      parentBaseRole: r.parent_base_role,
      depth: r.depth,
      memberCount: r.member_count,
      scopeCount: r.scope_count,
      createdAt: r.created_at,
    }));
  });
}

function redactChanges(changes: unknown): unknown {
  if (changes === null || changes === undefined) return changes;
  if (Array.isArray(changes)) return changes.map((item) => redactChanges(item));
  if (typeof changes !== 'object') return changes;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(changes as Record<string, unknown>)) {
    if (REDACTED_KEYS.has(k.toLowerCase())) continue;
    out[k] = redactChanges(v);
  }
  return out;
}

type W2Permission = Permission | 'audit.view';

/** Local helper until orchestrator adds 'audit.view' to apps/campus-api/src/permissions.ts. */
async function requireAnyW2Permission(userId: string, orgId: string, permissions: W2Permission[]): Promise<void> {
  const ok = await asUser(userId, async (db) => {
    for (const p of permissions) {
      const { rows } = await db.query<{ ok: boolean }>(`select campus.has_org_permission($1, $2) as ok`, [orgId, p]);
      if (rows[0]?.ok === true) return true;
    }
    return false;
  });
  if (!ok) throw forbidden();
}

// ── 1. Role catalog (static route before /:roleId) ──────────────────────────
rolesRouter.get('/catalog', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyW2Permission(userId, orgId, ['org.manage', 'members.manage', 'members.view', 'audit.view']);

  const [builtInStats, custom] = await Promise.all([
    asSystem(async (db) => {
      const permsRows = (await db.query<{ role: InstitutionalRole; permissions: string[] }>(
        `select role::text as role, array_agg(permission order by permission) as permissions
           from campus.role_permissions
          group by role`
      )).rows;
      const permMap = new Map(permsRows.map((r) => [r.role, r.permissions]));

      const memberRows = (await db.query<{ role: InstitutionalRole; count: number }>(
        `select role::text as role, count(*)::int as count
           from campus.org_memberships
          where org_id = $1 and status = 'active'
          group by role`,
        [orgId]
      )).rows;
      const memberMap = new Map(memberRows.map((r) => [r.role, r.count]));

      const scopeRows = (await db.query<{ role: InstitutionalRole; count: number }>(
        `select m.role::text as role, count(*)::int as count
           from campus.role_scopes rs
           join campus.org_memberships m on m.org_id = rs.org_id and m.user_id = rs.user_id
          where rs.org_id = $1
          group by m.role`,
        [orgId]
      )).rows;
      const scopeMap = new Map(scopeRows.map((r) => [r.role, r.count]));

      return ALL_ROLES.map((role) => ({
        role,
        label: ROLE_META[role].label,
        description: ROLE_META[role].description,
        orgWide: ORG_WIDE_ROLES.has(role),
        assignable: ROLE_META[role].assignable,
        permissions: permMap.get(role) ?? [],
        memberCount: memberMap.get(role) ?? 0,
        scopeCount: scopeMap.get(role) ?? 0,
      }));
    }),
    loadCustomRoleCatalog(orgId),
  ]);

  res.json({
    builtIn: builtInStats,
    custom,
    assignablePermissions: [...ASSIGNABLE_PERMISSIONS],
    inheritableBaseRoles: [...INHERITABLE_BASE_ROLES],
    studentRoleNote: STUDENT_ROLE_NOTE,
  });
});

// ── 2. Access scopes (department / batch / subject / assignment) ────────────
const scopeQuery = z.object({
  userId: uuid.optional(),
  scopeType: z.enum(SCOPE_TYPES).optional(),
  scopeId: uuid.optional(),
});

rolesRouter.get('/scopes', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const q = scopeQuery.parse(req.query);
  await requireAnyW2Permission(userId, orgId, ['members.manage', 'members.view', 'audit.view']);

  const rows = await asUser(userId, async (db) => (await db.query<{
    id: string;
    user_id: string;
    scope_type: ScopeType;
    scope_id: string;
    granted_by: string | null;
    created_at: string;
  }>(
    `select id, user_id, scope_type, scope_id, granted_by, created_at
       from campus.role_scopes
      where org_id = $1
        and ($2::uuid is null or user_id = $2)
        and ($3::text is null or scope_type = $3)
        and ($4::uuid is null or scope_id = $4)
      order by created_at desc`,
    [orgId, q.userId ?? null, q.scopeType ?? null, q.scopeId ?? null]
  )).rows);

  const [names, scopeNames] = await Promise.all([
    peopleInOrg(orgId, rows.flatMap((r) => (r.granted_by ? [r.user_id, r.granted_by] : [r.user_id]))),
    resolveScopeNames(orgId, rows),
  ]);

  res.json(
    rows.map((r) => {
      const target = names.get(r.user_id);
      const grantor = r.granted_by ? names.get(r.granted_by) : null;
      return {
        id: r.id,
        userId: r.user_id,
        userName: target?.fullName ?? target?.email ?? r.user_id,
        userEmail: target?.email ?? null,
        userRole: target?.role ?? null,
        scopeType: r.scope_type,
        scopeId: r.scope_id,
        scopeName:
          scopeNames.get(`${r.scope_type}:${r.scope_id}`) ??
          (r.scope_type === 'subject' ? `Subject ${r.scope_id.slice(0, 8)}` : `Removed ${r.scope_type}`),
        grantedBy: r.granted_by,
        grantedByName: grantor?.fullName ?? grantor?.email ?? null,
        createdAt: r.created_at,
      };
    })
  );
});

const createScopeBody = z.object({
  userId: uuid,
  scopeType: z.enum(SCOPE_TYPES),
  scopeId: uuid,
});

rolesRouter.post('/scopes', async (req, res) => {
  const callerId = userOf(req);
  const orgId = orgIdOf(req);
  const body = createScopeBody.parse(req.body);
  await requirePermission(callerId, orgId, 'members.manage');

  const target = await targetMemberInfo(orgId, body.userId);
  if (!target) throw notFound('Member not found in this college.');
  await assertCallerCoversMember(callerId, orgId, target, 'manage scopes for');
  await assertCallerCanDelegateScope(callerId, orgId, body.userId, body.scopeType, body.scopeId);

  const created = await asUser(callerId, async (db) => {
    await assertScopeTargetExists(db, orgId, body.scopeType, body.scopeId);
    const { rows } = await db.query<{
      id: string;
      user_id: string;
      scope_type: ScopeType;
      scope_id: string;
      granted_by: string | null;
      created_at: string;
    }>(
      `insert into campus.role_scopes (org_id, user_id, scope_type, scope_id, granted_by)
       values ($1, $2, $3, $4, $5)
       returning id, user_id, scope_type, scope_id, granted_by, created_at`,
      [orgId, body.userId, body.scopeType, body.scopeId, callerId]
    );
    return rows[0];
  });

  res.status(201).json({
    id: created.id,
    userId: created.user_id,
    scopeType: created.scope_type,
    scopeId: created.scope_id,
    grantedBy: created.granted_by,
    createdAt: created.created_at,
  });
});

rolesRouter.delete('/scopes/:scopeId', async (req, res) => {
  const callerId = userOf(req);
  const orgId = orgIdOf(req);
  const scopeId = uuid.parse(req.params.scopeId);
  await requirePermission(callerId, orgId, 'members.manage');

  const existing = await asSystem(async (db) => (await db.query<{ user_id: string; scope_type: ScopeType }>(
    `select user_id, scope_type from campus.role_scopes where id = $1 and org_id = $2`,
    [scopeId, orgId]
  )).rows[0]);
  if (!existing) throw notFound('Scope not found.');

  const priv = await asUser(callerId, (db) => callerPrivilege(db, orgId));
  if (existing.user_id === callerId && !priv.isOwner && !priv.isPlatform) {
    throw badRequest('You cannot remove your own access scopes.');
  }
  const target = await targetMemberInfo(orgId, existing.user_id);
  if (target) {
    // Deleting the last scope of a type widens access back to org-wide — enforce ceiling!
    await assertCallerCoversMember(callerId, orgId, target, 'remove scopes from');
  }

  const deleted = await asUser(callerId, async (db) => (await db.query(
    `delete from campus.role_scopes where id = $1 and org_id = $2`,
    [scopeId, orgId]
  )).rowCount);
  if (!deleted) throw notFound('Scope not found.');
  res.status(204).end();
});

// ── 3. Evaluator assignments (backed by role_scopes scope_type='assignment') ─
rolesRouter.get('/evaluator-assignments', async (req, res) => {
  const callerId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyW2Permission(callerId, orgId, ['members.manage', 'members.view', 'assessments.grade', 'audit.view']);

  const rows = await asUser(callerId, async (db) => (await db.query<{
    id: string;
    user_id: string;
    scope_type: ScopeType;
    scope_id: string;
    granted_by: string | null;
    created_at: string;
  }>(
    `select id, user_id, scope_type, scope_id, granted_by, created_at
       from campus.role_scopes
      where org_id = $1 and scope_type = 'assignment'
      order by created_at desc`,
    [orgId]
  )).rows);

  const [names, scopeNames] = await Promise.all([
    peopleInOrg(orgId, rows.flatMap((r) => (r.granted_by ? [r.user_id, r.granted_by] : [r.user_id]))),
    resolveScopeNames(orgId, rows),
  ]);

  res.json(
    rows.map((r) => {
      const target = names.get(r.user_id);
      const grantor = r.granted_by ? names.get(r.granted_by) : null;
      return {
        id: r.id,
        userId: r.user_id,
        userName: target?.fullName ?? target?.email ?? r.user_id,
        userEmail: target?.email ?? null,
        userRole: target?.role ?? null,
        assignmentId: r.scope_id,
        assignmentTitle: scopeNames.get(`assignment:${r.scope_id}`) ?? 'Removed assignment',
        grantedBy: r.granted_by,
        grantedByName: grantor?.fullName ?? grantor?.email ?? null,
        createdAt: r.created_at,
      };
    })
  );
});

const evaluatorAssignBody = z.object({
  userId: uuid,
  assignmentId: uuid,
});

rolesRouter.post('/evaluator-assignments', async (req, res) => {
  const callerId = userOf(req);
  const orgId = orgIdOf(req);
  const body = evaluatorAssignBody.parse(req.body);
  await requirePermission(callerId, orgId, 'members.manage');

  const target = await targetMemberInfo(orgId, body.userId);
  if (!target || target.status !== 'active') throw notFound('Active member not found in this college.');
  if (!target.perms.includes('assessments.grade')) {
    throw badRequest('Selected member does not have grading permission (assessments.grade).');
  }
  await assertCallerCoversMember(callerId, orgId, target, 'assign evaluations to');
  await assertCallerCanDelegateScope(callerId, orgId, body.userId, 'assignment', body.assignmentId);

  const created = await asUser(callerId, async (db) => {
    await assertScopeTargetExists(db, orgId, 'assignment', body.assignmentId);
    const { rows } = await db.query<{ id: string; user_id: string; scope_id: string; created_at: string }>(
      `insert into campus.role_scopes (org_id, user_id, scope_type, scope_id, granted_by)
       values ($1, $2, 'assignment', $3, $4)
       returning id, user_id, scope_id, created_at`,
      [orgId, body.userId, body.assignmentId, callerId]
    );
    return rows[0];
  });

  res.status(201).json({
    id: created.id,
    userId: created.user_id,
    assignmentId: created.scope_id,
    createdAt: created.created_at,
  });
});

rolesRouter.delete('/evaluator-assignments/:scopeId', async (req, res) => {
  const callerId = userOf(req);
  const orgId = orgIdOf(req);
  const scopeId = uuid.parse(req.params.scopeId);
  await requirePermission(callerId, orgId, 'members.manage');

  const existing = await asSystem(async (db) => (await db.query<{ user_id: string }>(
    `select user_id from campus.role_scopes where id = $1 and org_id = $2 and scope_type = 'assignment'`,
    [scopeId, orgId]
  )).rows[0]);
  if (!existing) throw notFound('Evaluator assignment not found.');

  const priv = await asUser(callerId, (db) => callerPrivilege(db, orgId));
  if (existing.user_id === callerId && !priv.isOwner && !priv.isPlatform) {
    throw badRequest('You cannot remove your own evaluator assignment scope.');
  }
  const target = await targetMemberInfo(orgId, existing.user_id);
  if (target) {
    await assertCallerCoversMember(callerId, orgId, target, 'remove evaluator assignments from');
  }

  const deleted = await asUser(callerId, async (db) => (await db.query(
    `delete from campus.role_scopes where id = $1 and org_id = $2 and scope_type = 'assignment'`,
    [scopeId, orgId]
  )).rowCount);
  if (!deleted) throw notFound('Evaluator assignment not found.');
  res.status(204).end();
});

// ── 4. Campus password-reset trigger (A6.16) ────────────────────────────────
const passwordResetBody = z.object({ userId: uuid });

async function writePasswordResetAudit(
  orgId: string,
  actorId: string,
  targetUserId: string,
  result: 'requested' | 'unconfigured' | 'provider_error'
) {
  await asSystem((db) =>
    db.query(
      `insert into campus.audit_log (org_id, actor_id, action, entity, entity_id, summary, changes)
       values ($1, $2, 'update', 'password_reset', $3, 'Password reset requested', $4::jsonb)`,
      [orgId, actorId, targetUserId, JSON.stringify({ result, targetUserId })]
    )
  );
}

rolesRouter.post('/password-reset', async (req, res) => {
  const callerId = userOf(req);
  const orgId = orgIdOf(req);
  const { userId: targetUserId } = passwordResetBody.parse(req.body);
  await requirePermission(callerId, orgId, 'members.manage');

  const callerCheck = resetCallerLimiter.check(`${orgId}:${callerId}`);
  if (!callerCheck.allowed) {
    res.setHeader('Retry-After', String(callerCheck.retryAfterSec));
    throw new HttpError(429, 'Too many password reset requests. Please wait before trying again.', undefined, 'RATE_LIMITED');
  }

  const target = await targetMemberInfo(orgId, targetUserId);
  if (!target) throw notFound('Member not found in this college.');
  if (target.status !== 'active') {
    throw badRequest('Password reset can only be sent to active members.');
  }
  if (!target.email_confirmed) {
    throw badRequest('Password reset requires a verified email address.');
  }
  if (target.is_platform_admin || target.owns_other_org) {
    throw forbidden('Campus administrators cannot trigger password resets for platform admins or owners of other organizations.');
  }
  await assertCallerCoversMember(callerId, orgId, target, 'trigger a password reset for');

  const targetCheck = resetTargetLimiter.check(`${orgId}:${targetUserId}`);
  if (!targetCheck.allowed) {
    res.setHeader('Retry-After', String(targetCheck.retryAfterSec));
    throw new HttpError(429, 'A password reset was recently requested for this member. Try again later.', undefined, 'RATE_LIMITED');
  }

  const supabaseKey = process.env.SUPABASE_ANON_KEY;
  if (!supabaseKey) {
    await writePasswordResetAudit(orgId, callerId, targetUserId, 'unconfigured');
    return res.status(503).json({
      error: 'Email reset provider unconfigured',
      code: 'EMAIL_RESET_UNCONFIGURED',
      requestId: res.locals.requestId,
      retryable: false,
    });
  }

  const recoverUrl = `${env.SUPABASE_URL.replace(/\/+$/, '')}/auth/v1/recover`;
  const redirectTo = `${env.APP_URL.replace(/\/+$/, '')}/reset-password`;
  let providerOk = false;
  try {
    const response = await fetch(recoverUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: supabaseKey,
      },
      body: JSON.stringify({ email: target.email, redirect_to: redirectTo }),
      signal: AbortSignal.timeout(10_000),
    });
    providerOk = response.ok;
  } catch {
    providerOk = false;
  }

  if (!providerOk) {
    await writePasswordResetAudit(orgId, callerId, targetUserId, 'provider_error');
    return res.status(503).json({
      error: 'Email reset provider could not send the reset link. Please try again later.',
      code: 'EMAIL_RESET_FAILED',
      requestId: res.locals.requestId,
      retryable: true,
    });
  }

  await writePasswordResetAudit(orgId, callerId, targetUserId, 'requested');
  res.json({ ok: true, userId: targetUserId, message: 'Password reset email requested.' });
});

// ── 5. Permission & role audit log (GET /audit) ─────────────────────────────
const auditQuery = z.object({
  entity: z.enum(PERMISSION_AUDIT_ENTITIES).optional(),
  actorId: uuid.optional(),
  action: z.enum(['create', 'update', 'delete', 'export']).optional(),
  before: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

const AUDIT_LABELS: Record<string, string> = {
  custom_roles: 'Custom role',
  org_memberships: 'Member role / status',
  role_scopes: 'Access scope',
  password_reset: 'Password reset',
};

rolesRouter.get('/audit', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const q = auditQuery.parse(req.query);
  await requireAnyW2Permission(userId, orgId, ['org.manage', 'members.manage', 'audit.view']);

  const entities = q.entity ? [q.entity] : [...PERMISSION_AUDIT_ENTITIES];
  const rows = await asUser(userId, async (db) => (await db.query<{
    id: string;
    actor_id: string | null;
    action: 'create' | 'update' | 'delete' | 'export';
    entity: string;
    entity_id: string | null;
    summary: string | null;
    changes: unknown;
    created_at: string;
  }>(
    `select id, actor_id, action, entity, entity_id, summary, changes, created_at
       from campus.audit_log
      where org_id = $1
        and entity = any($2::text[])
        and ($3::uuid is null or actor_id = $3)
        and ($4::text is null or action = $4)
        and ($5::bigint is null or id < $5)
      order by id desc
      limit $6`,
    [orgId, entities, q.actorId ?? null, q.action ?? null, q.before ?? null, q.limit]
  )).rows);

  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const userIds = new Set<string>();
  for (const r of rows) {
    if (r.actor_id) userIds.add(r.actor_id);
    if (r.summary && UUID_RE.test(r.summary)) userIds.add(r.summary);
  }
  const actors = await peopleInOrg(orgId, [...userIds]);
  const display = (id: string | null) => {
    if (!id) return 'System';
    const person = actors.get(id);
    return person?.fullName ?? person?.email ?? id;
  };

  const out = rows.map((r) => ({
    id: Number(r.id),
    at: r.created_at,
    action: r.action,
    entity: r.entity,
    entityLabel: AUDIT_LABELS[r.entity] ?? r.entity,
    entityId: r.entity_id,
    summary: r.summary && UUID_RE.test(r.summary) ? display(r.summary) : r.summary,
    changes: redactChanges(r.changes),
    actorId: r.actor_id,
    actorName: display(r.actor_id),
  }));

  res.json({ rows: out, next: out.length === q.limit ? out.at(-1)!.id : null });
});

// ── 6. Custom role CRUD with inheritance & ceiling enforcement ──────────────
const customRoleBody = z.object({
  name: z.string().trim().min(2).max(60),
  description: z.string().trim().max(300).nullable().optional(),
  permissions: z.array(z.enum(ASSIGNABLE_PERMISSIONS)).max(13).default([]),
  parentRoleId: uuid.nullable().optional(),
  parentBaseRole: z.enum(INHERITABLE_BASE_ROLES).nullable().optional(),
});

const customRolePatch = z.object({
  name: z.string().trim().min(2).max(60).optional(),
  description: z.string().trim().max(300).nullable().optional(),
  permissions: z.array(z.enum(ASSIGNABLE_PERMISSIONS)).max(13).optional(),
  parentRoleId: uuid.nullable().optional(),
  parentBaseRole: z.enum(INHERITABLE_BASE_ROLES).nullable().optional(),
});

rolesRouter.get('/', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyW2Permission(userId, orgId, ['org.manage', 'members.manage', 'members.view', 'audit.view']);
  const custom = await loadCustomRoleCatalog(orgId);
  res.json(custom.map((r) => ({ ...r, members: r.memberCount })));
});

rolesRouter.post('/', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const body = customRoleBody.parse(req.body);
  if (body.permissions.length === 0 && !body.parentRoleId && !body.parentBaseRole) {
    throw badRequest('Select at least one permission or inherit from a parent role.');
  }
  await requirePermission(userId, orgId, 'members.manage');

  const directPerms = [...new Set(body.permissions)];
  const inheritedPerms = new Set<string>(directPerms);
  if (body.parentRoleId) {
    const parent = await asUser(userId, async (db) => (await db.query<{ id: string }>(
      `select id from campus.custom_roles where id = $1 and org_id = $2`,
      [body.parentRoleId, orgId]
    )).rows[0]);
    if (!parent) throw badRequest('Parent custom role not found in this college.');
    for (const p of await effectiveRolePermissions(body.parentRoleId)) inheritedPerms.add(p);
  }
  if (body.parentBaseRole) {
    const basePerms = await asUser(userId, (db) => baseRolePermissions(db, body.parentBaseRole!));
    for (const p of basePerms) {
      if (p !== 'org.manage' && p !== 'org.billing') inheritedPerms.add(p);
    }
  }

  const created = await asUser(userId, async (db) => {
    await assertPermissionCeiling(db, orgId, [...inheritedPerms]);
    const { rows } = await db.query<{
      id: string;
      name: string;
      description: string | null;
      permissions: string[];
      parent_role_id: string | null;
      parent_base_role: InstitutionalRole | null;
    }>(
      `insert into campus.custom_roles (org_id, name, description, permissions, parent_role_id, parent_base_role)
       values ($1, $2, $3, $4, $5, $6::campus.org_role)
       returning id, name, description, permissions, parent_role_id, parent_base_role::text as parent_base_role`,
      [orgId, body.name, body.description ?? null, directPerms, body.parentRoleId ?? null, body.parentBaseRole ?? null]
    );
    return rows[0];
  });

  const effectivePermissions = await effectiveRolePermissions(created.id);
  res.status(201).json({
    id: created.id,
    name: created.name,
    description: created.description,
    permissions: created.permissions,
    effectivePermissions,
    parentRoleId: created.parent_role_id,
    parentBaseRole: created.parent_base_role,
  });
});

rolesRouter.patch('/:roleId', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const roleId = uuid.parse(req.params.roleId);
  const body = customRolePatch.parse(req.body);
  await requirePermission(userId, orgId, 'members.manage');

  const existing = await asUser(userId, async (db) => (await db.query<{
    id: string;
    permissions: string[];
    parent_role_id: string | null;
    parent_base_role: InstitutionalRole | null;
  }>(
    `select id, permissions, parent_role_id, parent_base_role::text as parent_base_role
       from campus.custom_roles where id = $1 and org_id = $2`,
    [roleId, orgId]
  )).rows[0]);
  if (!existing) throw notFound('Role not found.');

  const currentEffective = await effectiveRolePermissions(roleId);
  const nextDirect = body.permissions !== undefined ? [...new Set(body.permissions)] : existing.permissions;
  const nextParentRoleId = body.parentRoleId !== undefined ? body.parentRoleId : existing.parent_role_id;
  const nextParentBaseRole = body.parentBaseRole !== undefined ? body.parentBaseRole : existing.parent_base_role;

  if (nextDirect.length === 0 && !nextParentRoleId && !nextParentBaseRole) {
    throw badRequest('A custom role must define at least one permission or inherit from a parent role.');
  }
  if (nextParentRoleId === roleId) {
    throw badRequest('Custom role inheritance cannot reference itself.');
  }

  const proposedEffective = new Set<string>(nextDirect);
  if (nextParentRoleId) {
    const parent = await asUser(userId, async (db) => (await db.query<{ id: string }>(
      `select id from campus.custom_roles where id = $1 and org_id = $2`,
      [nextParentRoleId, orgId]
    )).rows[0]);
    if (!parent) throw badRequest('Parent custom role not found in this college.');
    for (const p of await effectiveRolePermissions(nextParentRoleId)) proposedEffective.add(p);
  }
  if (nextParentBaseRole) {
    const basePerms = await asUser(userId, (db) => baseRolePermissions(db, nextParentBaseRole));
    for (const p of basePerms) {
      if (p !== 'org.manage' && p !== 'org.billing') proposedEffective.add(p);
    }
  }

  const updated = await asUser(userId, async (db) => {
    await assertPermissionCeiling(db, orgId, currentEffective);
    await assertPermissionCeiling(db, orgId, [...proposedEffective]);
    const { rows } = await db.query<{
      id: string;
      name: string;
      description: string | null;
      permissions: string[];
      parent_role_id: string | null;
      parent_base_role: InstitutionalRole | null;
    }>(
      `update campus.custom_roles set
          name = coalesce($3, name),
          description = case when $4::boolean then $5 else description end,
          permissions = $6,
          parent_role_id = $7,
          parent_base_role = $8::campus.org_role
        where id = $1 and org_id = $2
        returning id, name, description, permissions, parent_role_id, parent_base_role::text as parent_base_role`,
      [roleId, orgId, body.name ?? null, body.description !== undefined, body.description ?? null, nextDirect, nextParentRoleId, nextParentBaseRole]
    );
    return rows[0];
  });

  if (!updated) throw notFound('Role not found.');
  const effectivePermissions = await effectiveRolePermissions(updated.id);
  res.json({
    id: updated.id,
    name: updated.name,
    description: updated.description,
    permissions: updated.permissions,
    effectivePermissions,
    parentRoleId: updated.parent_role_id,
    parentBaseRole: updated.parent_base_role,
  });
});

rolesRouter.delete('/:roleId', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const roleId = uuid.parse(req.params.roleId);
  await requirePermission(userId, orgId, 'members.manage');

  // Check self-role deletion, child roles, and hidden holder base-role escalation even without members.view under RLS.
  const checks = await asSystem(async (db) => {
    const priv = (await db.query<{ is_owner: boolean; custom_role_id: string | null }>(
      `select exists (select 1 from campus.org_memberships m
                       where m.org_id = $1 and m.user_id = $2 and m.role = 'owner' and m.status = 'active') as is_owner,
              (select m.custom_role_id from campus.org_memberships m
                where m.org_id = $1 and m.user_id = $2 and m.status = 'active') as custom_role_id`,
      [orgId, userId]
    )).rows[0];
    const hasChildren = ((await db.query<{ n: number }>(
      `select count(*)::int as n from campus.custom_roles where org_id = $1 and parent_role_id = $2`,
      [orgId, roleId]
    )).rows[0]?.n ?? 0) > 0;
    const holderBasePerms = (await db.query<{ permission: string }>(
      `select distinct rp.permission
         from campus.org_memberships m
         join campus.role_permissions rp on rp.role = m.role
        where m.org_id = $1 and m.custom_role_id = $2`,
      [orgId, roleId]
    )).rows.map((r) => r.permission);
    const effective = (await db.query<{ perms: string[] }>(
      `select campus.effective_custom_role_permissions($1) as perms`,
      [roleId]
    )).rows[0]?.perms ?? [];
    const exists = ((await db.query(
      `select 1 from campus.custom_roles where id = $1 and org_id = $2`,
      [roleId, orgId]
    )).rowCount ?? 0) > 0;
    return { priv, hasChildren, holderBasePerms, effective, exists };
  });

  if (!checks.exists) throw notFound('Role not found.');
  if (checks.priv?.custom_role_id === roleId) {
    throw badRequest('You cannot delete your own custom role.');
  }
  if (checks.hasChildren) {
    throw conflict('Cannot delete this role because other custom roles inherit from it.');
  }

  await asUser(userId, async (db) => {
    await assertPermissionCeiling(db, orgId, checks.holderBasePerms);
    await assertPermissionCeiling(db, orgId, checks.effective);
    const deleted = (await db.query(
      `delete from campus.custom_roles where id = $1 and org_id = $2`,
      [roleId, orgId]
    )).rowCount;
    if (!deleted) throw notFound('Role not found.');
  });

  res.status(204).end();
});
