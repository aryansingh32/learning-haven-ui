import { Router } from 'express';
import { z } from 'zod';
import { userOf } from '../auth';
import { asSystem, asUser, Db } from '../db';
import { badRequest, conflict, forbidden, notFound } from '../errors';
import { requirePermission } from '../permissions';
import { notify, notifyCourseAssigned } from '../services/notify';
import { collegeCourses, courseJson } from './courses';

const uuid = z.string().uuid();
const orgIdOf = (req: { params: Record<string, string | string[]> }) => {
  const raw = req.params.orgId;
  if (typeof raw !== 'string') throw badRequest('College id is required.');
  return uuid.parse(raw);
};

const EMAIL_RE = /^[^\s@]+@([a-z0-9.-]+\.[a-z]{2,})$/i;

function extractDomain(email: string): { email: string; domain: string } {
  const normalized = email.trim().toLowerCase();
  const match = EMAIL_RE.exec(normalized);
  if (!match) {
    throw badRequest('Enter a valid college email address (for example, name@college.edu).');
  }
  return { email: normalized, domain: match[1].toLowerCase() };
}

async function matchingCollegesForDomain(db: Db, userId: string, domain: string) {
  const { rows } = await db.query<{
    orgId: string;
    orgName: string;
    slug: string;
    logoUrl: string | null;
    brandColor: string | null;
    membershipStatus: string | null;
    hasPendingRequest: boolean;
  }>(
    `select o.id as "orgId",
            o.name as "orgName",
            o.slug,
            o.logo_url as "logoUrl",
            o.brand_color as "brandColor",
            m.status::text as "membershipStatus",
            exists (
              select 1 from campus.college_join_requests jr
               where jr.org_id = o.id and jr.user_id = $2 and jr.status = 'pending'
            ) as "hasPendingRequest"
       from campus.organizations o
       left join campus.org_memberships m
         on m.org_id = o.id and m.user_id = $2
      where o.type = 'college'
        and o.status = 'active'
        and exists (
          select 1 from unnest(o.email_domains) as d
           where lower(trim(d)) = $1
        )
      order by o.name`,
    [domain, userId]
  );
  return rows;
}

// ── Student routes (/campus/v1/my/college-join-requests) ──────────────────────

export const myJoinRequestsRouter = Router();

myJoinRequestsRouter.get('/lookup', async (req, res) => {
  const userId = userOf(req);
  const rawEmail = typeof req.query.email === 'string' ? req.query.email : '';
  const { domain } = extractDomain(rawEmail);
  const matches = await asSystem((db) => matchingCollegesForDomain(db, userId, domain));
  res.json({ domain, matches });
});

myJoinRequestsRouter.get('/', async (req, res) => {
  const userId = userOf(req);
  const rows = await asUser(userId, async (db) =>
    (
      await db.query<{
        id: string;
        org_id: string;
        college_email: string;
        roll_number: string | null;
        note: string | null;
        status: 'pending' | 'approved' | 'denied' | 'cancelled';
        assigned_role: string;
        assigned_department_id: string | null;
        assigned_batch_id: string | null;
        assigned_section_id: string | null;
        assigned_course_ids: string[];
        decision_note: string | null;
        reviewed_at: string | null;
        created_at: string;
      }>(
        `select id, org_id, college_email, roll_number, note, status,
                assigned_role::text as assigned_role,
                assigned_department_id, assigned_batch_id, assigned_section_id,
                coalesce(assigned_course_ids, '{}') as assigned_course_ids,
                decision_note, reviewed_at, created_at
           from campus.college_join_requests
          where user_id = $1
          order by created_at desc
          limit 50`,
        [userId]
      )
    ).rows
  );

  if (rows.length === 0) {
    return res.json({ requests: [] });
  }

  const orgIds = [...new Set(rows.map((r) => r.org_id))];
  const deptIds = [...new Set(rows.map((r) => r.assigned_department_id).filter((v): v is string => Boolean(v)))];
  const batchIds = [...new Set(rows.map((r) => r.assigned_batch_id).filter((v): v is string => Boolean(v)))];
  const sectionIds = [...new Set(rows.map((r) => r.assigned_section_id).filter((v): v is string => Boolean(v)))];
  const courseIds = [...new Set(rows.flatMap((r) => r.assigned_course_ids ?? []))];

  const meta = await asSystem(async (db) => {
    const [orgs, depts, batches, sections, courses] = await Promise.all([
      db.query<{ id: string; name: string; slug: string; logo_url: string | null; brand_color: string | null }>(
        `select id, name, slug, logo_url, brand_color from campus.organizations where id = any($1::uuid[])`,
        [orgIds]
      ),
      deptIds.length
        ? db.query<{ id: string; name: string }>(`select id, name from campus.departments where id = any($1::uuid[])`, [deptIds])
        : Promise.resolve({ rows: [] as { id: string; name: string }[] }),
      batchIds.length
        ? db.query<{ id: string; name: string }>(`select id, name from campus.batches where id = any($1::uuid[])`, [batchIds])
        : Promise.resolve({ rows: [] as { id: string; name: string }[] }),
      sectionIds.length
        ? db.query<{ id: string; name: string }>(`select id, name from campus.sections where id = any($1::uuid[])`, [sectionIds])
        : Promise.resolve({ rows: [] as { id: string; name: string }[] }),
      courseIds.length
        ? db.query<{ id: string; title: string }>(`select id, title from public.courses where id = any($1::uuid[])`, [courseIds])
        : Promise.resolve({ rows: [] as { id: string; title: string }[] }),
    ]);
    return {
      orgs: new Map(orgs.rows.map((o) => [o.id, o])),
      depts: new Map(depts.rows.map((d) => [d.id, d.name])),
      batches: new Map(batches.rows.map((b) => [b.id, b.name])),
      sections: new Map(sections.rows.map((s) => [s.id, s.name])),
      courses: new Map(courses.rows.map((c) => [c.id, c.title])),
    };
  });

  res.json({
    requests: rows.map((r) => {
      const org = meta.orgs.get(r.org_id);
      return {
        id: r.id,
        orgId: r.org_id,
        orgName: org?.name ?? 'College',
        slug: org?.slug ?? '',
        logoUrl: org?.logo_url ?? null,
        brandColor: org?.brand_color ?? null,
        collegeEmail: r.college_email,
        rollNumber: r.roll_number,
        note: r.note,
        status: r.status,
        assignedRole: r.assigned_role,
        assignedDepartmentName: r.assigned_department_id ? meta.depts.get(r.assigned_department_id) ?? null : null,
        assignedBatchName: r.assigned_batch_id ? meta.batches.get(r.assigned_batch_id) ?? null : null,
        assignedSectionName: r.assigned_section_id ? meta.sections.get(r.assigned_section_id) ?? null : null,
        assignedCourses: (r.assigned_course_ids ?? [])
          .map((cid) => ({ id: cid, title: meta.courses.get(cid) ?? 'Course' })),
        decisionNote: r.decision_note,
        reviewedAt: r.reviewed_at,
        createdAt: r.created_at,
      };
    }),
  });
});

const createRequestBody = z.object({
  collegeEmail: z.string().trim().min(5).max(320),
  orgId: uuid.optional(),
  rollNumber: z.string().trim().max(40).optional().transform((v) => (v && v.length > 0 ? v : null)),
  note: z.string().trim().max(500).optional().transform((v) => (v && v.length > 0 ? v : null)),
});

myJoinRequestsRouter.post('/', async (req, res) => {
  const userId = userOf(req);
  const body = createRequestBody.parse(req.body);
  const { email, domain } = extractDomain(body.collegeEmail);

  const matches = await asSystem((db) => matchingCollegesForDomain(db, userId, domain));
  if (matches.length === 0) {
    throw notFound(
      `No active college on Forge Campus has registered the domain "${domain}". Ask your college administrator to add it in Campus Settings, or check the spelling of your college email.`
    );
  }

  let target = matches[0];
  if (body.orgId) {
    const selected = matches.find((m) => m.orgId === body.orgId);
    if (!selected) {
      throw badRequest(`The selected college does not accept the email domain "${domain}".`);
    }
    target = selected;
  } else if (matches.length > 1) {
    throw conflict(
      `Multiple colleges use the domain "${domain}". Select your college to send the request.`,
      { code: 'MULTIPLE_COLLEGES', matches }
    );
  }

  if (target.membershipStatus === 'active') {
    throw conflict(`You are already an active member of ${target.orgName}.`);
  }
  if (target.membershipStatus === 'suspended') {
    throw forbidden(`Your membership in ${target.orgName} is suspended. Contact your college administrator.`);
  }
  if (target.hasPendingRequest) {
    throw conflict(`You already have a pending join request for ${target.orgName}.`);
  }

  const created = await asUser(userId, async (db) => {
    try {
      const { rows } = await db.query<{
        id: string;
        org_id: string;
        college_email: string;
        roll_number: string | null;
        note: string | null;
        status: string;
        created_at: string;
      }>(
        `insert into campus.college_join_requests (org_id, user_id, college_email, roll_number, note, status)
         values ($1, $2, $3, $4, $5, 'pending')
         returning id, org_id, college_email, roll_number, note, status, created_at`,
        [target.orgId, userId, email, body.rollNumber ?? null, body.note ?? null]
      );
      return rows[0];
    } catch (err) {
      if ((err as { code?: string }).code === '23505') {
        throw conflict(`You already have a pending join request for ${target.orgName}.`);
      }
      throw err;
    }
  });

  // Notify college staff who manage people (up to 10 active admins/owners).
  const staffIds = await asSystem(async (db) => {
    const caller = await db.query<{ full_name: string | null; email: string }>(
      `select full_name, email from public.users where id = $1`,
      [userId]
    );
    const requesterLabel = caller.rows[0]?.full_name?.trim() || email;
    const admins = await db.query<{ user_id: string }>(
      `select m.user_id
         from campus.org_memberships m
         join campus.role_permissions rp on rp.role = m.role and rp.permission = 'members.manage'
        where m.org_id = $1 and m.status = 'active' and m.custom_role_id is null
       union
       select m.user_id
         from campus.org_memberships m
        where m.org_id = $1 and m.status = 'active' and m.custom_role_id is not null
          and 'members.manage' = any(campus.effective_custom_role_permissions(m.custom_role_id))
       limit 10`,
      [target.orgId]
    );
    return { requesterLabel, userIds: admins.rows.map((r) => r.user_id) };
  });

  if (staffIds.userIds.length > 0) {
    await notify(staffIds.userIds, {
      orgId: target.orgId,
      kind: 'announcement',
      title: `New join request for ${target.orgName}`,
      body: `${staffIds.requesterLabel} (${email}) requested access in People -> Waiting to join.`,
      link: null,
      dedupeKey: `join-req:${created.id}`,
    }).catch(() => 0);
  }

  res.status(201).json({
    id: created.id,
    orgId: target.orgId,
    orgName: target.orgName,
    slug: target.slug,
    logoUrl: target.logoUrl,
    brandColor: target.brandColor,
    collegeEmail: created.college_email,
    rollNumber: created.roll_number,
    note: created.note,
    status: created.status,
    assignedRole: 'student',
    assignedDepartmentName: null,
    assignedBatchName: null,
    assignedSectionName: null,
    assignedCourses: [],
    decisionNote: null,
    reviewedAt: null,
    createdAt: created.created_at,
  });
});

myJoinRequestsRouter.delete('/:requestId', async (req, res) => {
  const userId = userOf(req);
  const requestId = uuid.parse(req.params.requestId);
  const outcome = await asUser(userId, async (db) => {
    const existing = await db.query<{ status: string }>(
      `select status from campus.college_join_requests where id = $1 and user_id = $2`,
      [requestId, userId]
    );
    if (!existing.rows[0]) return 'not_found' as const;
    if (existing.rows[0].status !== 'pending') return existing.rows[0].status;
    await db.query(
      `update campus.college_join_requests set status = 'cancelled' where id = $1 and user_id = $2 and status = 'pending'`,
      [requestId, userId]
    );
    return 'cancelled' as const;
  });
  if (outcome === 'not_found') throw notFound('Join request not found.');
  if (outcome !== 'cancelled') throw conflict(`Only pending join requests can be cancelled (current status: ${outcome}).`);
  res.json({ ok: true, status: 'cancelled' });
});

// ── College admin routes (/campus/v1/orgs/:orgId/join-requests) ─────────────

export const orgJoinRequestsRouter = Router({ mergeParams: true });

orgJoinRequestsRouter.get('/options', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requirePermission(userId, orgId, 'members.manage');

  const [departments, batches, courses] = await Promise.all([
    asUser(userId, async (db) =>
      (
        await db.query<{ id: string; name: string; code: string; kind: string }>(
          `select id, name, code, kind from campus.departments where org_id = $1 order by name`,
          [orgId]
        )
      ).rows
    ),
    asUser(userId, async (db) => {
      const bRows = (
        await db.query<{ id: string; name: string; department_id: string | null }>(
          `select id, name, department_id from campus.batches where org_id = $1 and status = 'active' order by name`,
          [orgId]
        )
      ).rows;
      const sRows = (
        await db.query<{ id: string; batch_id: string; name: string }>(
          `select id, batch_id, name from campus.sections where org_id = $1 order by name`,
          [orgId]
        )
      ).rows;
      const byBatch = new Map<string, Array<{ id: string; name: string }>>();
      for (const s of sRows) {
        const list = byBatch.get(s.batch_id) ?? [];
        list.push({ id: s.id, name: s.name });
        byBatch.set(s.batch_id, list);
      }
      return bRows.map((b) => ({
        id: b.id,
        name: b.name,
        departmentId: b.department_id,
        sections: byBatch.get(b.id) ?? [],
      }));
    }),
    asSystem(async (db) => (await collegeCourses(db, orgId)).filter((c) => c.licensed).map(courseJson)),
  ]);

  res.json({ departments, batches, courses });
});

orgJoinRequestsRouter.get('/', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requirePermission(userId, orgId, 'members.manage');
  const statusFilter = req.query.status === 'all' ? null : 'pending';

  const { rows, pendingCount } = await asUser(userId, async (db) => {
    const [listRes, countRes] = await Promise.all([
      db.query<{
        id: string;
        user_id: string;
        college_email: string;
        roll_number: string | null;
        note: string | null;
        status: string;
        assigned_role: string;
        assigned_department_id: string | null;
        assigned_batch_id: string | null;
        assigned_section_id: string | null;
        assigned_course_ids: string[];
        decision_note: string | null;
        reviewed_by: string | null;
        reviewed_at: string | null;
        created_at: string;
      }>(
        `select id, user_id, college_email, roll_number, note, status,
                assigned_role::text as assigned_role,
                assigned_department_id, assigned_batch_id, assigned_section_id,
                coalesce(assigned_course_ids, '{}') as assigned_course_ids,
                decision_note, reviewed_by, reviewed_at, created_at
           from campus.college_join_requests
          where org_id = $1 and ($2::text is null or status = $2)
          order by case when status = 'pending' then 0 else 1 end, created_at desc
          limit 200`,
        [orgId, statusFilter]
      ),
      db.query<{ n: number }>(
        `select count(*)::int as n from campus.college_join_requests where org_id = $1 and status = 'pending'`,
        [orgId]
      ),
    ]);
    return { rows: listRes.rows, pendingCount: countRes.rows[0]?.n ?? 0 };
  });

  if (rows.length === 0) {
    return res.json({ requests: [], pendingCount });
  }

  const userIds = [...new Set(rows.flatMap((r) => [r.user_id, r.reviewed_by].filter((v): v is string => Boolean(v))))];
  const deptIds = [...new Set(rows.map((r) => r.assigned_department_id).filter((v): v is string => Boolean(v)))];
  const batchIds = [...new Set(rows.map((r) => r.assigned_batch_id).filter((v): v is string => Boolean(v)))];
  const sectionIds = [...new Set(rows.map((r) => r.assigned_section_id).filter((v): v is string => Boolean(v)))];
  const courseIds = [...new Set(rows.flatMap((r) => r.assigned_course_ids ?? []))];

  const lookups = await asSystem(async (db) => {
    const [users, depts, batches, sections, courses] = await Promise.all([
      userIds.length
        ? db.query<{ id: string; full_name: string | null; email: string }>(
            `select id, full_name, email from public.users where id = any($1::uuid[])`,
            [userIds]
          )
        : Promise.resolve({ rows: [] as { id: string; full_name: string | null; email: string }[] }),
      deptIds.length
        ? db.query<{ id: string; name: string }>(`select id, name from campus.departments where id = any($1::uuid[])`, [deptIds])
        : Promise.resolve({ rows: [] as { id: string; name: string }[] }),
      batchIds.length
        ? db.query<{ id: string; name: string }>(`select id, name from campus.batches where id = any($1::uuid[])`, [batchIds])
        : Promise.resolve({ rows: [] as { id: string; name: string }[] }),
      sectionIds.length
        ? db.query<{ id: string; name: string }>(`select id, name from campus.sections where id = any($1::uuid[])`, [sectionIds])
        : Promise.resolve({ rows: [] as { id: string; name: string }[] }),
      courseIds.length
        ? db.query<{ id: string; title: string }>(`select id, title from public.courses where id = any($1::uuid[])`, [courseIds])
        : Promise.resolve({ rows: [] as { id: string; title: string }[] }),
    ]);
    return {
      users: new Map(users.rows.map((u) => [u.id, u])),
      depts: new Map(depts.rows.map((d) => [d.id, d.name])),
      batches: new Map(batches.rows.map((b) => [b.id, b.name])),
      sections: new Map(sections.rows.map((s) => [s.id, s.name])),
      courses: new Map(courses.rows.map((c) => [c.id, c.title])),
    };
  });

  res.json({
    pendingCount,
    requests: rows.map((r) => {
      const applicant = lookups.users.get(r.user_id);
      const reviewer = r.reviewed_by ? lookups.users.get(r.reviewed_by) : null;
      return {
        id: r.id,
        userId: r.user_id,
        fullName: applicant?.full_name ?? null,
        accountEmail: applicant?.email ?? null,
        collegeEmail: r.college_email,
        rollNumber: r.roll_number,
        note: r.note,
        status: r.status,
        assignedRole: r.assigned_role,
        assignedDepartmentId: r.assigned_department_id,
        assignedDepartmentName: r.assigned_department_id ? lookups.depts.get(r.assigned_department_id) ?? null : null,
        assignedBatchId: r.assigned_batch_id,
        assignedBatchName: r.assigned_batch_id ? lookups.batches.get(r.assigned_batch_id) ?? null : null,
        assignedSectionId: r.assigned_section_id,
        assignedSectionName: r.assigned_section_id ? lookups.sections.get(r.assigned_section_id) ?? null : null,
        assignedCourses: (r.assigned_course_ids ?? [])
          .map((cid) => ({ id: cid, title: lookups.courses.get(cid) ?? 'Course' })),
        decisionNote: r.decision_note,
        reviewedByName: reviewer?.full_name ?? reviewer?.email ?? null,
        reviewedAt: r.reviewed_at,
        createdAt: r.created_at,
      };
    }),
  });
});

const approveBody = z.object({
  role: z.enum(['student', 'faculty', 'evaluator', 'invigilator', 'placement_officer']).default('student'),
  rollNumber: z.string().trim().max(40).nullable().optional().transform((v) => (v && v.length > 0 ? v : null)),
  departmentId: uuid.nullable().optional(),
  batchId: uuid.nullable().optional(),
  sectionId: uuid.nullable().optional(),
  courseIds: z.array(uuid).max(50).default([]),
  decisionNote: z.string().trim().max(500).nullable().optional().transform((v) => (v && v.length > 0 ? v : null)),
});

orgJoinRequestsRouter.post('/:requestId/approve', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const requestId = uuid.parse(req.params.requestId);
  const body = approveBody.parse(req.body ?? {});

  await requirePermission(userId, orgId, 'members.manage');

  // Ensure caller cannot grant role permissions they do not personally hold.
  await asUser(userId, async (db) => {
    const { rows: permsCheck } = await db.query<{ is_owner: boolean; is_platform: boolean; missing: number }>(
      `select exists (select 1 from campus.org_memberships m where m.org_id = $1 and m.user_id = auth.uid() and m.role = 'owner' and m.status = 'active') as is_owner,
              campus.is_platform_admin() as is_platform,
              (select count(*)::int from campus.role_permissions rp
                where rp.role = $2::campus.org_role
                  and not campus.has_org_permission($1, rp.permission)) as missing`,
      [orgId, body.role]
    );
    const row = permsCheck[0];
    if (!row?.is_owner && !row?.is_platform && (row?.missing ?? 0) > 0) {
      throw forbidden('You cannot assign a role with permissions you do not hold.');
    }
  });

  const uniqueCourseIds = [...new Set(body.courseIds)];
  if (body.sectionId && !body.batchId) {
    throw badRequest('Select a batch before choosing a section.');
  }
  if (uniqueCourseIds.length > 0 && !body.batchId) {
    throw badRequest('Select a batch so the assigned courses can be linked to the student.');
  }

  const createdCourseAssignmentIds: string[] = [];

  const result = await asSystem(async (db) => {
    await db.query(`select set_config('request.jwt.claims', $1, true)`, [
      JSON.stringify({ sub: userId, role: 'authenticated' }),
    ]);

    const reqRes = await db.query<{
      id: string;
      org_id: string;
      user_id: string;
      college_email: string;
      roll_number: string | null;
      status: string;
    }>(
      `select id, org_id, user_id, college_email, roll_number, status
         from campus.college_join_requests
        where id = $1 and org_id = $2
        for update`,
      [requestId, orgId]
    );
    const jr = reqRes.rows[0];
    if (!jr) throw notFound('Join request not found.');
    if (jr.status !== 'pending') {
      throw conflict(`This join request has already been ${jr.status}.`);
    }

    const orgRow = (
      await db.query<{ name: string; status: string }>(
        `select name, status from campus.organizations where id = $1`,
        [orgId]
      )
    ).rows[0];
    if (!orgRow || orgRow.status !== 'active') {
      throw conflict('This college is not active.');
    }

    if (body.departmentId) {
      const d = await db.query(`select 1 from campus.departments where id = $1 and org_id = $2`, [body.departmentId, orgId]);
      if (!d.rowCount) throw badRequest('Department not found in this college.');
    }
    if (body.batchId) {
      const b = await db.query(
        `select 1 from campus.batches where id = $1 and org_id = $2 and status = 'active'`,
        [body.batchId, orgId]
      );
      if (!b.rowCount) throw badRequest('Selected batch was not found or is archived.');
    }
    if (body.sectionId && body.batchId) {
      const s = await db.query(
        `select 1 from campus.sections where id = $1 and batch_id = $2 and org_id = $3`,
        [body.sectionId, body.batchId, orgId]
      );
      if (!s.rowCount) throw badRequest('Selected section does not belong to the chosen batch.');
    }

    const validCourses = uniqueCourseIds.length > 0 ? await collegeCourses(db, orgId) : [];
    const courseById = new Map(validCourses.map((c) => [c.id, c]));
    for (const cid of uniqueCourseIds) {
      const c = courseById.get(cid);
      if (!c) throw badRequest('One of the selected courses is not available to this college.');
      if (!c.licensed) throw badRequest(`Course "${c.title}" requires a college licence before it can be assigned.`);
    }

    const existingMember = (
      await db.query<{ role: string; status: string }>(
        `select role::text as role, status::text as status from campus.org_memberships where org_id = $1 and user_id = $2`,
        [orgId, jr.user_id]
      )
    ).rows[0];
    if (existingMember?.role === 'owner') {
      throw conflict('Cannot alter college owner through join requests.');
    }
    if (body.role === 'student' && !(existingMember?.role === 'student' && existingMember?.status === 'active')) {
      const seats = (await db.query<{ n: number }>(`select campus.seats_available($1) as n`, [orgId])).rows[0]?.n ?? 1;
      if (seats <= 0) {
        throw conflict('Student seat limit reached for this college. Raise the seat limit before approving more students.');
      }
    }

    const finalRollNumber = body.rollNumber !== undefined ? body.rollNumber : jr.roll_number;
    try {
      await db.query(
        `insert into campus.org_memberships (org_id, user_id, role, status, department_id, roll_number, invited_by, joined_at)
         values ($1, $2, $3::campus.org_role, 'active', $4, $5, $6, now())
         on conflict (org_id, user_id) do update set
           role = excluded.role,
           status = 'active',
           department_id = coalesce(excluded.department_id, campus.org_memberships.department_id),
           roll_number = coalesce(excluded.roll_number, campus.org_memberships.roll_number),
           joined_at = coalesce(campus.org_memberships.joined_at, now())`,
        [orgId, jr.user_id, body.role, body.departmentId ?? null, finalRollNumber ?? null, userId]
      );
    } catch (err) {
      if ((err as { code?: string }).code === '23505') {
        throw conflict(`Roll number "${finalRollNumber}" is already assigned to another member in this college.`);
      }
      throw err;
    }

    if (body.batchId && body.role === 'student') {
      await db.query(
        `insert into campus.batch_members (batch_id, org_id, user_id, section_id)
         values ($1, $2, $3, $4)
         on conflict (batch_id, user_id) do update set
           section_id = coalesce(excluded.section_id, campus.batch_members.section_id)`,
        [body.batchId, orgId, jr.user_id, body.sectionId ?? null]
      );
    }

    if (body.batchId && uniqueCourseIds.length > 0) {
      for (const cid of uniqueCourseIds) {
        const course = courseById.get(cid)!;
        const existingCa = await db.query<{ id: string }>(
          `select id from campus.course_assignments
            where org_id = $1 and batch_id = $2 and course_id = $3 and status = 'published'
              and (section_id is null or section_id = $4::uuid)
            limit 1`,
          [orgId, body.batchId, cid, body.sectionId ?? null]
        );
        if (!existingCa.rows[0]) {
          const insertedCa = await db.query<{ id: string }>(
            `insert into campus.course_assignments
               (org_id, batch_id, section_id, course_id, title, status, created_by)
             values ($1, $2, $3, $4, $5, 'published', $6)
             returning id`,
            [orgId, body.batchId, body.sectionId ?? null, cid, course.title, userId]
          );
          if (insertedCa.rows[0]?.id) {
            createdCourseAssignmentIds.push(insertedCa.rows[0].id);
          }
        }
      }
    }

    // Claim any matching pending roster entry so the student is not left listed under pending invitations.
    await db.query(
      `update campus.roster_entries
          set status = 'claimed', claimed_by = $2, claimed_at = now()
        where org_id = $1 and lower(email) = lower($3) and status = 'pending'`,
      [orgId, jr.user_id, jr.college_email]
    );

    const updated = (
      await db.query<{ id: string; status: string; reviewed_at: string }>(
        `update campus.college_join_requests
            set status = 'approved',
                assigned_role = $3::campus.org_role,
                assigned_department_id = $4,
                assigned_batch_id = $5,
                assigned_section_id = $6,
                assigned_course_ids = $7::uuid[],
                decision_note = $8,
                reviewed_by = $9,
                reviewed_at = now()
          where id = $1 and org_id = $2
          returning id, status, reviewed_at`,
        [
          requestId,
          orgId,
          body.role,
          body.departmentId ?? null,
          body.batchId ?? null,
          body.sectionId ?? null,
          uniqueCourseIds,
          body.decisionNote ?? null,
          userId,
        ]
      )
    ).rows[0];

    return { jr, orgName: orgRow.name, updated };
  });

  for (const caId of createdCourseAssignmentIds) {
    await notifyCourseAssigned(caId).catch(() => 0);
  }

  await notify([result.jr.user_id], {
    orgId,
    kind: 'announcement',
    title: `College request approved: ${result.orgName}`,
    body: body.decisionNote
      ? `You have been added to ${result.orgName}. Note: ${body.decisionNote}`
      : `You have been added to ${result.orgName}. Open My College to see your batch, courses, and tests.`,
    link: '/college',
    dedupeKey: `join-req-approved:${requestId}`,
  }).catch(() => 0);

  res.json({
    ok: true,
    id: result.updated.id,
    status: result.updated.status,
    reviewedAt: result.updated.reviewed_at,
  });
});

const denyBody = z.object({
  decisionNote: z.string().trim().max(500).nullable().optional().transform((v) => (v && v.length > 0 ? v : null)),
});

orgJoinRequestsRouter.post('/:requestId/deny', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const requestId = uuid.parse(req.params.requestId);
  const body = denyBody.parse(req.body ?? {});
  await requirePermission(userId, orgId, 'members.manage');

  const outcome = await asUser(userId, async (db) => {
    const reqRes = await db.query<{ id: string; user_id: string; status: string }>(
      `select id, user_id, status from campus.college_join_requests where id = $1 and org_id = $2 for update`,
      [requestId, orgId]
    );
    const jr = reqRes.rows[0];
    if (!jr) return { kind: 'not_found' as const };
    if (jr.status !== 'pending') return { kind: 'conflict' as const, status: jr.status };

    const updated = (
      await db.query<{ id: string; status: string; reviewed_at: string }>(
        `update campus.college_join_requests
            set status = 'denied',
                decision_note = $3,
                reviewed_by = $4,
                reviewed_at = now()
          where id = $1 and org_id = $2
          returning id, status, reviewed_at`,
        [requestId, orgId, body.decisionNote ?? null, userId]
      )
    ).rows[0];

    return { kind: 'ok' as const, userId: jr.user_id, updated };
  });

  if (outcome.kind === 'not_found') throw notFound('Join request not found.');
  if (outcome.kind === 'conflict') throw conflict(`This join request has already been ${outcome.status}.`);

  const orgName = await asSystem(async (db) =>
    (await db.query<{ name: string }>(`select name from campus.organizations where id = $1`, [orgId])).rows[0]?.name ?? 'your college'
  );

  await notify([outcome.userId], {
    orgId,
    kind: 'announcement',
    title: `College request declined by ${orgName}`,
    body: body.decisionNote
      ? `Your request to join ${orgName} was declined: ${body.decisionNote}`
      : `Your request to join ${orgName} was declined. Check Settings -> College access for details.`,
    link: '/settings/college',
    dedupeKey: `join-req-denied:${requestId}`,
  }).catch(() => 0);

  res.json({
    ok: true,
    id: outcome.updated.id,
    status: outcome.updated.status,
    reviewedAt: outcome.updated.reviewed_at,
  });
});
