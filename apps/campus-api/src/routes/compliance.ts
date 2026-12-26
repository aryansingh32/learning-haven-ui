// W14 — Compliance & Governance Router: Immutable Histories, Consent Ledger,
//       Evidence Access Log, Data Export & Non-Destructive Erasure Workflows,
//       Accessibility Exceptions, Privacy Incident Register & DPDP Audit Report.
//
// Mount point (owned by orchestrator in apps/campus-api/src/app.ts):
//   api.use('/orgs/:orgId/compliance', complianceRouter);
//
// Checklist IDs: F3.03, F3.04, L2.01-L2.11, N4.02, N4.04, N4.05

import { Router } from 'express';
import { z } from 'zod';
import { userOf } from '../auth';
import { asSystem, asUser } from '../db';
import { badRequest, conflict, forbidden, notFound } from '../errors';
import { hasPermission, requireAnyPermission, requirePermission } from '../permissions';
import { logExport } from '../services/audit';

export const complianceRouter = Router({ mergeParams: true });

complianceRouter.use((_req, res, next) => {
  res.setHeader('X-API-Version', '1');
  next();
});

const uuid = z.string().uuid();

const HISTORY_KINDS = [
  'exam_events',
  'marks',
  'question_versions',
  'permissions',
  'publications',
  'evidence_access',
] as const;

const CONSENT_TYPES = [
  'exam_rules',
  'webcam_snapshots',
  'screen_share_perm',
  'privacy_notice',
  'audio_deferred',
] as const;

const EVIDENCE_TARGET_TYPES = [
  'snapshot',
  'proctoring_event',
  'recording',
  'incident_bundle',
  'answer_script',
  'similarity_report',
  'data_export',
] as const;

const EVIDENCE_ACTIONS = ['view', 'download', 'export', 'share'] as const;

const DATA_REQUEST_KINDS = ['export', 'erasure', 'rectification'] as const;

const A11Y_EXCEPTION_TYPES = [
  'webcam_exempt',
  'fullscreen_exempt',
  'screen_share_exempt',
  'scribe_approved',
  'assistive_tech',
  'extra_breaks',
  'alternative_format',
] as const;

const INCIDENT_SEVERITIES = ['low', 'medium', 'high', 'critical'] as const;
const INCIDENT_STATUSES = ['open', 'investigating', 'notified', 'closed'] as const;

function orgIdOf(req: { params: Record<string, string | string[]> }): string {
  const raw = req.params.orgId;
  if (typeof raw !== 'string') throw badRequest('Organization context is required.');
  return uuid.parse(raw);
}

function ipOf(req: { ip?: string }): string | null {
  if (!req.ip) return null;
  const cleaned = req.ip.replace(/^::ffff:/, '').trim();
  return cleaned.length > 0 && cleaned.length <= 45 ? cleaned : null;
}

// -----------------------------------------------------------------------------
// 1. Immutable Histories Browser (L2.01-L2.05, L2.08) — RLS-gated via asUser
// -----------------------------------------------------------------------------

complianceRouter.get('/histories/:kind', async (req, res) => {
  const orgId = orgIdOf(req);
  const userId = userOf(req);
  const kind = req.params.kind;
  if (!HISTORY_KINDS.includes(kind as (typeof HISTORY_KINDS)[number])) {
    throw badRequest(`Unsupported history kind. Use one of: ${HISTORY_KINDS.join(', ')}.`);
  }
  await requireAnyPermission(userId, orgId, ['org.manage', 'audit.view', 'reports.view', 'assessments.invigilate']);

  const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));

  const items = await asUser(userId, async (db) => {
    switch (kind) {
      case 'exam_events': {
        const { rows } = await db.query(
          `select id, attempt_id, user_id, event_type, severity, details, occurred_at as timestamp
             from campus.proctoring_events
            where org_id = $1
            order by occurred_at desc
            limit $2`,
          [orgId, limit],
        );
        return rows.map((r) => ({
          id: r.id,
          actorId: r.user_id,
          action: r.event_type,
          severity: r.severity,
          subject: r.attempt_id,
          summary: `${r.event_type} (${r.severity})`,
          metadata: r.details,
          timestamp: r.timestamp,
        }));
      }
      case 'marks': {
        const { rows } = await db.query(
          `select id, assignment_id, attempt_id, question_id, evaluator_id, pass_number, marks, max_marks, status, reason, created_at as timestamp
             from campus.evaluation_scores
            where org_id = $1
            order by created_at desc
            limit $2`,
          [orgId, limit],
        );
        return rows.map((r) => ({
          id: r.id,
          actorId: r.evaluator_id,
          action: `pass_${r.pass_number}_${r.status}`,
          subject: r.attempt_id,
          summary: `${r.marks}/${r.max_marks} marks${r.reason ? ` — ${r.reason}` : ''}`,
          metadata: { assignmentId: r.assignment_id, questionId: r.question_id, status: r.status },
          timestamp: r.timestamp,
        }));
      }
      case 'question_versions': {
        const { rows } = await db.query(
          `select id, question_id, version_number, change_note, created_by, created_at as timestamp
             from public.question_versions
            where owner_org_id = $1
            order by created_at desc
            limit $2`,
          [orgId, limit],
        );
        return rows.map((r) => ({
          id: r.id,
          actorId: r.created_by,
          action: `v${r.version_number}`,
          subject: r.question_id,
          summary: r.change_note || `Question version ${r.version_number}`,
          metadata: { versionNumber: r.version_number },
          timestamp: r.timestamp,
        }));
      }
      case 'permissions': {
        const { rows } = await db.query(
          `select id, actor_id, action, entity, entity_id, summary, changes, created_at as timestamp
             from campus.audit_log
            where org_id = $1
              and entity in ('org_memberships', 'custom_roles', 'role_scopes', 'org_api_keys', 'webhook_endpoints')
            order by created_at desc
            limit $2`,
          [orgId, limit],
        );
        return rows.map((r) => ({
          id: String(r.id),
          actorId: r.actor_id,
          action: `${r.entity}.${r.action}`,
          subject: r.entity_id,
          summary: r.summary || `${r.action} on ${r.entity}`,
          metadata: r.changes,
          timestamp: r.timestamp,
        }));
      }
      case 'publications': {
        const { rows } = await db.query(
          `select id, assignment_id, status, published_by, scheduled_for, published_at, visibility_note, updated_at as timestamp
             from campus.result_publications
            where org_id = $1
            order by updated_at desc
            limit $2`,
          [orgId, limit],
        );
        return rows.map((r) => ({
          id: r.id,
          actorId: r.published_by,
          action: r.status,
          subject: r.assignment_id,
          summary: r.visibility_note || `Result publication status: ${r.status}`,
          metadata: { scheduledFor: r.scheduled_for, publishedAt: r.published_at },
          timestamp: r.timestamp,
        }));
      }
      case 'evidence_access': {
        const { rows } = await db.query(
          `select id, actor_id, target_type, target_id, subject_user_id, action, reason, ip_address, created_at as timestamp
             from campus.evidence_access_logs
            where org_id = $1
            order by created_at desc
            limit $2`,
          [orgId, limit],
        );
        return rows.map((r) => ({
          id: r.id,
          actorId: r.actor_id,
          action: `${r.target_type}.${r.action}`,
          subject: r.target_id,
          summary: r.reason,
          metadata: { subjectUserId: r.subject_user_id, ipAddress: r.ip_address },
          timestamp: r.timestamp,
        }));
      }
      default:
        return [];
    }
  });

  res.json({ kind, immutableBacked: true, items });
});

// -----------------------------------------------------------------------------
// 2. Immutable Consent Ledger (F3.04, L2.07)
// -----------------------------------------------------------------------------

const recordConsentSchema = z.object({
  attemptId: z.string().uuid().nullable().optional(),
  consentType: z.enum(CONSENT_TYPES),
  policyVersion: z.string().trim().min(1).max(40),
  granted: z.boolean(),
  disclosureSnapshot: z.string().trim().min(1).max(4000),
});

complianceRouter.get('/consents', async (req, res) => {
  const orgId = orgIdOf(req);
  const userId = userOf(req);
  const filterType = typeof req.query.consentType === 'string' ? req.query.consentType : null;
  const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 100));

  const rows = await asUser(userId, async (db) => {
    const canSeeAll =
      (await hasPermission(db, orgId, 'org.manage')) ||
      (await hasPermission(db, orgId, 'audit.view')) ||
      (await hasPermission(db, orgId, 'reports.view'));
    const params: unknown[] = [orgId];
    const filters: string[] = ['c.org_id = $1'];
    if (!canSeeAll) {
      params.push(userId);
      filters.push(`c.user_id = $${params.length}`);
    }
    if (filterType && CONSENT_TYPES.includes(filterType as (typeof CONSENT_TYPES)[number])) {
      params.push(filterType);
      filters.push(`c.consent_type = $${params.length}`);
    }
    params.push(limit);
    const { rows: list } = await db.query(
      `select c.id, c.user_id, u.full_name, u.email, c.attempt_id, c.consent_type,
              c.policy_version, c.granted, c.disclosure_snapshot, c.ip_address, c.created_at
         from campus.consent_records c
         left join public.users u on u.id = c.user_id
        where ${filters.join(' and ')}
        order by c.created_at desc
        limit $${params.length}`,
      params,
    );
    return list;
  });

  res.json({
    consents: rows.map((r) => ({
      id: r.id,
      userId: r.user_id,
      userName: r.full_name ?? null,
      userEmail: r.email ?? null,
      attemptId: r.attempt_id,
      consentType: r.consent_type,
      policyVersion: r.policy_version,
      granted: r.granted,
      disclosureSnapshot: r.disclosure_snapshot,
      ipAddress: r.ip_address,
      createdAt: r.created_at,
    })),
    consentTypes: CONSENT_TYPES,
  });
});

complianceRouter.post('/my/consents', async (req, res) => {
  const orgId = orgIdOf(req);
  const userId = userOf(req);
  const parsed = recordConsentSchema.parse(req.body);
  const ip = ipOf(req);

  const created = await asUser(userId, async (db) => {
    const { rows } = await db.query(
      `insert into campus.consent_records (
         org_id, user_id, attempt_id, consent_type, policy_version, granted, disclosure_snapshot, ip_address
       ) values ($1, $2, $3, $4, $5, $6, $7, $8::inet)
       returning id, org_id, user_id, attempt_id, consent_type, policy_version, granted, disclosure_snapshot, ip_address, created_at`,
      [
        orgId,
        userId,
        parsed.attemptId ?? null,
        parsed.consentType,
        parsed.policyVersion,
        parsed.granted,
        parsed.disclosureSnapshot,
        ip,
      ],
    );
    return rows[0];
  });

  res.status(201).json({
    consent: {
      id: created.id,
      orgId: created.org_id,
      userId: created.user_id,
      attemptId: created.attempt_id,
      consentType: created.consent_type,
      policyVersion: created.policy_version,
      granted: created.granted,
      disclosureSnapshot: created.disclosure_snapshot,
      ipAddress: created.ip_address,
      createdAt: created.created_at,
    },
  });
});

// -----------------------------------------------------------------------------
// 3. Immutable Evidence Access Log (L2.08, N4.02)
// -----------------------------------------------------------------------------

const logEvidenceAccessSchema = z.object({
  targetType: z.enum(EVIDENCE_TARGET_TYPES),
  targetId: z.string().trim().min(1).max(120),
  subjectUserId: z.string().uuid().nullable().optional(),
  action: z.enum(EVIDENCE_ACTIONS),
  reason: z.string().trim().min(3).max(500),
});

complianceRouter.get('/evidence-access', async (req, res) => {
  const orgId = orgIdOf(req);
  const userId = userOf(req);
  await requireAnyPermission(userId, orgId, ['org.manage', 'audit.view']);

  const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 100));
  const rows = await asUser(userId, async (db) => {
    const { rows: list } = await db.query(
      `select e.id, e.actor_id, a.full_name as actor_name, e.target_type, e.target_id,
              e.subject_user_id, s.full_name as subject_name, e.action, e.reason, e.ip_address, e.created_at
         from campus.evidence_access_logs e
         left join public.users a on a.id = e.actor_id
         left join public.users s on s.id = e.subject_user_id
        where e.org_id = $1
        order by e.created_at desc
        limit $2`,
      [orgId, limit],
    );
    return list;
  });

  res.json({
    logs: rows.map((r) => ({
      id: r.id,
      actorId: r.actor_id,
      actorName: r.actor_name ?? null,
      targetType: r.target_type,
      targetId: r.target_id,
      subjectUserId: r.subject_user_id,
      subjectName: r.subject_name ?? null,
      action: r.action,
      reason: r.reason,
      ipAddress: r.ip_address,
      createdAt: r.created_at,
    })),
  });
});

complianceRouter.post('/evidence-access', async (req, res) => {
  const orgId = orgIdOf(req);
  const userId = userOf(req);
  await requireAnyPermission(userId, orgId, [
    'assessments.invigilate',
    'assessments.grade',
    'reports.view',
    'audit.view',
    'org.manage',
  ]);

  const parsed = logEvidenceAccessSchema.parse(req.body);
  const ip = ipOf(req);

  const created = await asUser(userId, async (db) => {
    const { rows } = await db.query(
      `insert into campus.evidence_access_logs (
         org_id, actor_id, target_type, target_id, subject_user_id, action, reason, ip_address
       ) values ($1, $2, $3, $4, $5, $6, $7, $8::inet)
       returning id, target_type, target_id, subject_user_id, action, reason, ip_address, created_at`,
      [orgId, userId, parsed.targetType, parsed.targetId, parsed.subjectUserId ?? null, parsed.action, parsed.reason, ip],
    );
    return rows[0];
  });

  res.status(201).json({
    entry: {
      id: created.id,
      targetType: created.target_type,
      targetId: created.target_id,
      subjectUserId: created.subject_user_id,
      action: created.action,
      reason: created.reason,
      ipAddress: created.ip_address,
      createdAt: created.created_at,
    },
  });
});

// -----------------------------------------------------------------------------
// 4. Data Export, Erasure & Rectification Requests (L2.09, L2.10)
// -----------------------------------------------------------------------------

const createDataRequestSchema = z.object({
  userId: z.string().uuid().optional(),
  kind: z.enum(DATA_REQUEST_KINDS),
  reason: z.string().trim().max(1000).optional().default(''),
  scope: z.record(z.unknown()).optional().default({}),
});

const processDataRequestSchema = z.object({
  action: z.enum(['approve', 'reject', 'approve_complete']),
  note: z.string().trim().max(1000).optional().default(''),
});

complianceRouter.get('/data-requests', async (req, res) => {
  const orgId = orgIdOf(req);
  const userId = userOf(req);

  const rows = await asUser(userId, async (db) => {
    const canSeeAll =
      (await hasPermission(db, orgId, 'org.manage')) ||
      (await hasPermission(db, orgId, 'audit.view'));
    const params: unknown[] = [orgId];
    const where = canSeeAll ? 'r.org_id = $1' : 'r.org_id = $1 and r.user_id = $2';
    if (!canSeeAll) params.push(userId);
    const { rows: list } = await db.query(
      `select r.id, r.user_id, u.full_name, u.email, r.kind, r.scope, r.status,
              r.reason, r.handled_by, r.created_at, r.completed_at, r.updated_at
         from campus.data_requests r
         left join public.users u on u.id = r.user_id
        where ${where}
        order by r.created_at desc
        limit 200`,
      params,
    );
    return list;
  });

  // Check export_payload presence via asSystem only for the proven authorized row IDs
  // (authenticated lacks SELECT on export_payload column; full bundle is served on /:id/export).
  const reqIds = rows.map((r) => String(r.id));
  const exportIds = reqIds.length === 0
    ? new Set<string>()
    : await asSystem(async (db) => {
        const { rows: found } = await db.query<{ id: string }>(
          `select id from campus.data_requests where org_id = $1 and id = any($2::uuid[]) and export_payload is not null`,
          [orgId, reqIds],
        );
        return new Set(found.map((f) => String(f.id)));
      });

  res.json({
    requests: rows.map((r) => ({
      id: r.id,
      userId: r.user_id,
      userName: r.full_name ?? null,
      userEmail: r.email ?? null,
      kind: r.kind,
      scope: r.scope,
      status: r.status,
      hasExport: exportIds.has(String(r.id)),
      reason: r.reason,
      handledBy: r.handled_by,
      createdAt: r.created_at,
      completedAt: r.completed_at,
      updatedAt: r.updated_at,
    })),
  });
});

// Audited single-request export payload download.
complianceRouter.get('/data-requests/:id/export', async (req, res) => {
  const orgId = orgIdOf(req);
  const userId = userOf(req);
  const requestId = uuid.parse(req.params.id);

  const meta = await asUser(userId, async (db) => {
    const canSeeAll =
      (await hasPermission(db, orgId, 'org.manage')) ||
      (await hasPermission(db, orgId, 'audit.view'));
    const { rows } = await db.query<{ id: string; user_id: string; kind: string; status: string; completed_at: string | null }>(
      canSeeAll
        ? `select id, user_id, kind, status, completed_at from campus.data_requests where id = $1 and org_id = $2`
        : `select id, user_id, kind, status, completed_at from campus.data_requests where id = $1 and org_id = $2 and user_id = $3`,
      canSeeAll ? [requestId, orgId] : [requestId, orgId, userId],
    );
    return rows[0] ?? null;
  });
  if (!meta) throw notFound('Data request not found.');

  const payload = await asSystem(async (db) => {
    const { rows } = await db.query<{ export_payload: Record<string, unknown> | null }>(
      `select export_payload from campus.data_requests where id = $1 and org_id = $2`,
      [meta.id, orgId],
    );
    return rows[0]?.export_payload ?? null;
  });
  if (!payload) throw notFound('No export payload is available for this request.');

  await logExport(orgId, userId, 'data_request_export_download', `Downloaded DPDP export payload for request ${meta.id}`);
  res.json({
    id: meta.id,
    userId: meta.user_id,
    kind: meta.kind,
    completedAt: meta.completed_at,
    exportPayload: payload,
  });
});

complianceRouter.post('/data-requests', async (req, res) => {
  const orgId = orgIdOf(req);
  const userId = userOf(req);
  const parsed = createDataRequestSchema.parse(req.body);

  const targetUserId = parsed.userId ?? userId;
  if (targetUserId !== userId) {
    await requirePermission(userId, orgId, 'org.manage');
  }

  const isMember = await asSystem(async (db) =>
    (await db.query<{ ok: boolean }>(
      `select exists (select 1 from campus.org_memberships where org_id = $1 and user_id = $2) as ok`,
      [orgId, targetUserId],
    )).rows[0]?.ok === true,
  );
  if (!isMember) throw notFound('Target user is not a member of this college.');

  const created = await asUser(userId, async (db) => {
    const { rows } = await db.query(
      `insert into campus.data_requests (org_id, user_id, kind, scope, reason, status)
       values ($1, $2, $3, $4::jsonb, $5, 'requested')
       returning id, user_id, kind, scope, status, reason, created_at`,
      [orgId, targetUserId, parsed.kind, JSON.stringify(parsed.scope), parsed.reason],
    );
    return rows[0];
  });

  res.status(201).json({
    request: {
      id: created.id,
      userId: created.user_id,
      kind: created.kind,
      scope: created.scope,
      status: created.status,
      reason: created.reason,
      createdAt: created.created_at,
    },
  });
});

complianceRouter.post('/data-requests/:id/process', async (req, res) => {
  const orgId = orgIdOf(req);
  const userId = userOf(req);
  const requestId = uuid.parse(req.params.id);
  await requirePermission(userId, orgId, 'org.manage');
  const parsed = processDataRequestSchema.parse(req.body);

  const existing = await asUser(userId, async (db) => {
    const { rows } = await db.query<{
      id: string;
      org_id: string;
      user_id: string;
      kind: 'export' | 'erasure' | 'rectification';
      status: string;
      scope: Record<string, unknown>;
      reason: string;
    }>(
      `select id, org_id, user_id, kind, status, scope, reason
         from campus.data_requests where id = $1 and org_id = $2`,
      [requestId, orgId],
    );
    return rows[0] ?? null;
  });

  if (!existing) throw notFound('Data request not found.');
  if (existing.status === 'completed' || existing.status === 'rejected') {
    throw conflict(`Data request is already ${existing.status}.`);
  }

  // Verify target user belongs to this org before any asSystem() read of public.users.
  const isMember = await asSystem(async (db) =>
    (await db.query<{ ok: boolean }>(
      `select exists (select 1 from campus.org_memberships where org_id = $1 and user_id = $2) as ok`,
      [orgId, existing.user_id],
    )).rows[0]?.ok === true,
  );
  if (!isMember) throw notFound('Target user is not a member of this college.');

  if (parsed.action === 'reject') {
    const updated = await asUser(userId, async (db) => {
      const { rows } = await db.query(
        `update campus.data_requests
            set status = 'rejected', handled_by = $3,
                reason = case when $4 <> '' then $4 else reason end,
                completed_at = now()
          where id = $1 and org_id = $2 and status in ('requested', 'approved')
          returning id, status, handled_by, reason, completed_at`,
        [requestId, orgId, userId, parsed.note],
      );
      return rows[0] ?? null;
    });
    if (!updated) throw conflict('Data request could not be rejected because its status changed.');
    return res.json({ request: updated });
  }

  if (parsed.action === 'approve') {
    const updated = await asUser(userId, async (db) => {
      const { rows } = await db.query(
        `update campus.data_requests
            set status = 'approved', handled_by = $3,
                reason = case when $4 <> '' then $4 else reason end
          where id = $1 and org_id = $2 and status = 'requested'
          returning id, status, handled_by, reason, updated_at`,
        [requestId, orgId, userId, parsed.note],
      );
      return rows[0] ?? null;
    });
    if (!updated) throw conflict('Data request could not be approved because its status changed.');
    return res.json({ request: updated });
  }

  if (existing.kind === 'rectification' && parsed.note.trim().length < 5) {
    throw badRequest('Provide a note (min 5 characters) describing the manual rectification action taken.');
  }

  // Atomically claim the request before executing export/erasure to prevent concurrent races.
  const claimed = await asSystem(async (db) => {
    const { rows } = await db.query<{
      id: string;
      status: string;
      scope: Record<string, unknown>;
    }>(
      `update campus.data_requests
          set status = 'processing',
              handled_by = $3,
              updated_at = now()
        where id = $1 and org_id = $2 and status in ('requested', 'approved')
        returning id, status, scope`,
      [requestId, orgId, userId],
    );
    return rows[0] ?? null;
  });
  if (!claimed) throw conflict('Data request is already being processed or has already finished.');

  // approve_complete: execute real export bundle, non-destructive DPDP anonymisation, or documented rectification
  let exportPayload: Record<string, unknown> | null = null;
  let nextScope = { ...(claimed.scope ?? existing.scope) };

  try {
    if (existing.kind === 'export') {
      exportPayload = await asSystem(async (db) => {
        const [profile, membership, batches, attempts, consents, exceptions] = await Promise.all([
          db.query(`select id, full_name, email, phone, college_name, year_of_study, created_at from public.users where id = $1`, [existing.user_id]),
          db.query(`select role, status, roll_number, department_id, registration_number, designation, joined_at from campus.org_memberships where org_id = $1 and user_id = $2`, [orgId, existing.user_id]),
          db.query(`select b.id, b.name, bm.added_at from campus.batch_members bm join campus.batches b on b.id = bm.batch_id where b.org_id = $1 and bm.user_id = $2`, [orgId, existing.user_id]),
          db.query(`select id, assignment_id, attempt_number, status, started_at, submitted_at, score, total_marks, grading_status from public.test_attempts where org_id = $1 and user_id = $2 order by started_at desc`, [orgId, existing.user_id]),
          db.query(`select consent_type, policy_version, granted, disclosure_snapshot, created_at from campus.consent_records where org_id = $1 and user_id = $2 order by created_at desc`, [orgId, existing.user_id]),
          db.query(`select exception_type, justification, valid_from, valid_until, created_at from campus.accessibility_exceptions where org_id = $1 and user_id = $2`, [orgId, existing.user_id]),
        ]);
        return {
          exportedAt: new Date().toISOString(),
          orgId,
          userId: existing.user_id,
          profile: profile.rows[0] ?? null,
          membership: membership.rows[0] ?? null,
          batches: batches.rows,
          attempts: attempts.rows,
          consents: consents.rows,
          accessibilityExceptions: exceptions.rows,
        };
      });
      await logExport(orgId, userId, 'data_request_export', `Completed DPDP export for user ${existing.user_id}`);
    } else if (existing.kind === 'erasure') {
      const anonTag = `erased-${existing.user_id.slice(0, 8)}`;
      const erasedEmail = `${anonTag}@erased.invalid`;
      const summary = await asSystem(async (db) => {
        const { rows: mem } = await db.query<{ email: string | null }>(
          `select u.email from public.users u where u.id = $1`,
          [existing.user_id],
        );
        const userEmail = mem[0]?.email ?? null;

        const memRes = await db.query(
          `update campus.org_memberships
              set status = 'suspended',
                  roll_number = null,
                  registration_number = null,
                  designation = null,
                  cgpa = null,
                  active_backlogs = null,
                  tenth_percent = null,
                  twelfth_percent = null
            where org_id = $1 and user_id = $2`,
          [orgId, existing.user_id],
        );

        let rosterScrubbed = 0;
        if (userEmail) {
          const rosterRes = await db.query(
            `update campus.roster_entries
                set full_name = 'Erased User',
                    roll_number = null,
                    status = 'revoked',
                    email = $3
              where org_id = $1 and lower(email) = lower($2)`,
            [orgId, userEmail, erasedEmail],
          );
          rosterScrubbed = rosterRes.rowCount ?? 0;
        }

        const notifScrubRes = await db.query(
          `update campus.notification_jobs
              set recipient_email = $3
            where org_id = $1 and recipient_user_id = $2 and recipient_email is not null`,
          [orgId, existing.user_id, erasedEmail],
        );

        return {
          strategy: 'non_destructive_org_anonymisation',
          anonymizedTag: anonTag,
          membershipRowsUpdated: memRes.rowCount ?? 0,
          rosterEntriesAnonymised: rosterScrubbed,
          notificationEmailsScrubbed: notifScrubRes.rowCount ?? 0,
          preservedImmutableRecords: ['consent_records', 'audit_log', 'evidence_access_logs', 'test_attempts_stats'],
          executedAt: new Date().toISOString(),
        };
      });
      nextScope = { ...nextScope, erasureSummary: summary };
    } else if (existing.kind === 'rectification') {
      nextScope = {
        ...nextScope,
        rectificationSummary: {
          note: parsed.note.trim(),
          recordedBy: userId,
          executedAt: new Date().toISOString(),
        },
      };
    }
  } catch (err) {
    await asSystem((db) =>
      db.query(
        `update campus.data_requests set status = $3, updated_at = now() where id = $1 and org_id = $2 and status = 'processing'`,
        [requestId, orgId, existing.status],
      ),
    ).catch(() => {});
    throw err;
  }

  const completed = await asSystem(async (db) => {
    const { rows } = await db.query(
      `update campus.data_requests
          set status = 'completed',
              handled_by = $3,
              scope = $4::jsonb,
              export_payload = $5::jsonb,
              reason = case when $6 <> '' then $6 else reason end,
              completed_at = now()
        where id = $1 and org_id = $2
        returning id, user_id, kind, scope, status, (export_payload is not null) as has_export,
                  export_payload, handled_by, reason, completed_at`,
      [
        requestId,
        orgId,
        userId,
        JSON.stringify(nextScope),
        exportPayload ? JSON.stringify(exportPayload) : null,
        parsed.note,
      ],
    );
    return rows[0];
  });

  res.json({
    request: {
      id: completed.id,
      userId: completed.user_id,
      kind: completed.kind,
      scope: completed.scope,
      status: completed.status,
      hasExport: completed.has_export,
      exportPayload: completed.export_payload,
      handledBy: completed.handled_by,
      reason: completed.reason,
      completedAt: completed.completed_at,
    },
  });
});

// -----------------------------------------------------------------------------
// 5. Accessibility Exceptions Registry (L2.11)
// -----------------------------------------------------------------------------

const createA11ySchema = z.object({
  userId: z.string().uuid(),
  assignmentId: z.string().uuid().nullable().optional(),
  exceptionType: z.enum(A11Y_EXCEPTION_TYPES),
  justification: z.string().trim().min(5).max(1000),
  validFrom: z.string().datetime().optional(),
  validUntil: z.string().datetime().nullable().optional(),
});

complianceRouter.get('/accessibility-exceptions', async (req, res) => {
  const orgId = orgIdOf(req);
  const userId = userOf(req);

  const rows = await asUser(userId, async (db) => {
    const { rows: list } = await db.query(
      `select e.id, e.user_id, u.full_name, u.email, e.assignment_id, a.title as assignment_title,
              e.exception_type, e.justification, e.valid_from, e.valid_until, e.approved_by, e.created_at
         from campus.accessibility_exceptions e
         left join public.users u on u.id = e.user_id
         left join campus.assignments a on a.id = e.assignment_id
        where e.org_id = $1
        order by e.created_at desc
        limit 200`,
      [orgId],
    );
    return list;
  });

  res.json({
    exceptions: rows.map((r) => ({
      id: r.id,
      userId: r.user_id,
      userName: r.full_name ?? null,
      userEmail: r.email ?? null,
      assignmentId: r.assignment_id,
      assignmentTitle: r.assignment_title ?? null,
      exceptionType: r.exception_type,
      justification: r.justification,
      validFrom: r.valid_from,
      validUntil: r.valid_until,
      approvedBy: r.approved_by,
      createdAt: r.created_at,
    })),
    exceptionTypes: A11Y_EXCEPTION_TYPES,
  });
});

complianceRouter.post('/accessibility-exceptions', async (req, res) => {
  const orgId = orgIdOf(req);
  const userId = userOf(req);
  await requireAnyPermission(userId, orgId, ['org.manage', 'assessments.create']);

  const parsed = createA11ySchema.parse(req.body);
  const validFrom = parsed.validFrom ?? new Date().toISOString();
  if (parsed.validUntil && new Date(parsed.validUntil).getTime() <= new Date(validFrom).getTime()) {
    throw badRequest('validUntil must be later than validFrom.');
  }

  const isMember = await asSystem(async (db) =>
    (await db.query<{ ok: boolean }>(
      `select exists (select 1 from campus.org_memberships where org_id = $1 and user_id = $2) as ok`,
      [orgId, parsed.userId],
    )).rows[0]?.ok === true,
  );
  if (!isMember) throw notFound('Target user is not a member of this college.');

  const created = await asUser(userId, async (db) => {
    const { rows } = await db.query(
      `insert into campus.accessibility_exceptions (
         org_id, user_id, assignment_id, exception_type, justification, valid_from, valid_until, approved_by
       ) values ($1, $2, $3, $4, $5, $6, $7, $8)
       returning id, user_id, assignment_id, exception_type, justification, valid_from, valid_until, approved_by, created_at`,
      [
        orgId,
        parsed.userId,
        parsed.assignmentId ?? null,
        parsed.exceptionType,
        parsed.justification,
        validFrom,
        parsed.validUntil ?? null,
        userId,
      ],
    );
    return rows[0];
  });

  res.status(201).json({
    exception: {
      id: created.id,
      userId: created.user_id,
      assignmentId: created.assignment_id,
      exceptionType: created.exception_type,
      justification: created.justification,
      validFrom: created.valid_from,
      validUntil: created.valid_until,
      approvedBy: created.approved_by,
      createdAt: created.created_at,
    },
  });
});

complianceRouter.delete('/accessibility-exceptions/:id', async (req, res) => {
  const orgId = orgIdOf(req);
  const userId = userOf(req);
  const exceptionId = uuid.parse(req.params.id);
  await requirePermission(userId, orgId, 'org.manage');

  const ok = await asUser(userId, async (db) => {
    const { rowCount } = await db.query(
      `delete from campus.accessibility_exceptions where id = $1 and org_id = $2`,
      [exceptionId, orgId],
    );
    return (rowCount ?? 0) > 0;
  });
  if (!ok) throw notFound('Accessibility exception not found.');
  res.status(204).send();
});

// -----------------------------------------------------------------------------
// 6. Privacy Incident Register (N4.04)
// -----------------------------------------------------------------------------

const createIncidentSchema = z.object({
  title: z.string().trim().min(3).max(200),
  severity: z.enum(INCIDENT_SEVERITIES),
  affectedCount: z.number().int().min(0).max(1_000_000).optional().default(0),
  summary: z.string().trim().min(5).max(2000),
  containmentNote: z.string().trim().max(2000).optional().default(''),
});

const patchIncidentSchema = z.object({
  status: z.enum(INCIDENT_STATUSES).optional(),
  severity: z.enum(INCIDENT_SEVERITIES).optional(),
  affectedCount: z.number().int().min(0).max(1_000_000).optional(),
  containmentNote: z.string().trim().max(2000).optional(),
});

complianceRouter.get('/privacy-incidents', async (req, res) => {
  const orgId = orgIdOf(req);
  const userId = userOf(req);
  await requireAnyPermission(userId, orgId, ['org.manage', 'audit.view']);

  const rows = await asUser(userId, async (db) => {
    const { rows: list } = await db.query(
      `select p.id, p.title, p.severity, p.affected_count, p.summary, p.containment_note,
              p.status, p.reported_by, u.full_name as reporter_name, p.created_at, p.updated_at, p.closed_at
         from campus.privacy_incidents p
         left join public.users u on u.id = p.reported_by
        where p.org_id = $1
        order by p.created_at desc
        limit 200`,
      [orgId],
    );
    return list;
  });

  res.json({
    incidents: rows.map((r) => ({
      id: r.id,
      title: r.title,
      severity: r.severity,
      affectedCount: r.affected_count,
      summary: r.summary,
      containmentNote: r.containment_note,
      status: r.status,
      reportedBy: r.reported_by,
      reporterName: r.reporter_name ?? null,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      closedAt: r.closed_at,
    })),
  });
});

complianceRouter.post('/privacy-incidents', async (req, res) => {
  const orgId = orgIdOf(req);
  const userId = userOf(req);
  await requirePermission(userId, orgId, 'org.manage');

  const parsed = createIncidentSchema.parse(req.body);
  const created = await asUser(userId, async (db) => {
    const { rows } = await db.query(
      `insert into campus.privacy_incidents (org_id, title, severity, affected_count, summary, containment_note, status, reported_by)
       values ($1, $2, $3, $4, $5, $6, 'open', $7)
       returning id, title, severity, affected_count, summary, containment_note, status, reported_by, created_at, updated_at, closed_at`,
      [orgId, parsed.title, parsed.severity, parsed.affectedCount, parsed.summary, parsed.containmentNote, userId],
    );
    return rows[0];
  });

  res.status(201).json({
    incident: {
      id: created.id,
      title: created.title,
      severity: created.severity,
      affectedCount: created.affected_count,
      summary: created.summary,
      containmentNote: created.containment_note,
      status: created.status,
      reportedBy: created.reported_by,
      createdAt: created.created_at,
      updatedAt: created.updated_at,
      closedAt: created.closed_at,
    },
  });
});

complianceRouter.patch('/privacy-incidents/:id', async (req, res) => {
  const orgId = orgIdOf(req);
  const userId = userOf(req);
  const incidentId = uuid.parse(req.params.id);
  await requirePermission(userId, orgId, 'org.manage');

  const parsed = patchIncidentSchema.parse(req.body);
  const updated = await asUser(userId, async (db) => {
    const { rows } = await db.query(
      `update campus.privacy_incidents
          set status = coalesce($3, status),
              severity = coalesce($4, severity),
              affected_count = coalesce($5, affected_count),
              containment_note = coalesce($6, containment_note),
              closed_at = case
                when $3 = 'closed' then coalesce(closed_at, now())
                when $3 is not null and $3 <> 'closed' then null
                else closed_at
              end
        where id = $1 and org_id = $2
        returning id, title, severity, affected_count, summary, containment_note, status, reported_by, created_at, updated_at, closed_at`,
      [
        incidentId,
        orgId,
        parsed.status ?? null,
        parsed.severity ?? null,
        parsed.affectedCount ?? null,
        parsed.containmentNote ?? null,
      ],
    );
    return rows[0] ?? null;
  });
  if (!updated) throw notFound('Privacy incident not found.');

  res.json({
    incident: {
      id: updated.id,
      title: updated.title,
      severity: updated.severity,
      affectedCount: updated.affected_count,
      summary: updated.summary,
      containmentNote: updated.containment_note,
      status: updated.status,
      reportedBy: updated.reported_by,
      createdAt: updated.created_at,
      updatedAt: updated.updated_at,
      closedAt: updated.closed_at,
    },
  });
});

// -----------------------------------------------------------------------------
// 7. DPDP Act 2023 / Privacy Audit Report Summary (F3.03, L2.06, N4.05)
// -----------------------------------------------------------------------------

complianceRouter.get('/privacy-audit', async (req, res) => {
  const orgId = orgIdOf(req);
  const userId = userOf(req);
  const allowed = await asUser(userId, async (db) =>
    (await hasPermission(db, orgId, 'org.manage')) ||
    (await hasPermission(db, orgId, 'audit.view')) ||
    (await hasPermission(db, orgId, 'reports.view')),
  );
  if (!allowed) throw forbidden('You need organization management, audit, or reporting access to view the privacy audit.');

  const report = await asSystem(async (db) => {
    const [plan, students, consentStats, snapStats, reqStats, evStats, incStats, a11yStats] = await Promise.all([
      db.query(`select plan_code, retention_days, legal_hold from campus.org_plans where org_id = $1`, [orgId]),
      db.query(`select count(*)::int as total from campus.org_memberships where org_id = $1 and role = 'student' and status = 'active'`, [orgId]),
      db.query(
        `select count(*)::int as total_records,
                count(distinct c.user_id) filter (where m.user_id is not null)::int as unique_users,
                count(*) filter (where c.granted = true)::int as granted_count,
                max(c.created_at) as latest_at
           from campus.consent_records c
           left join campus.org_memberships m
             on m.org_id = c.org_id and m.user_id = c.user_id and m.role = 'student' and m.status = 'active'
          where c.org_id = $1`,
        [orgId],
      ),
      db.query(
        `select count(*)::int as total_snapshots,
                count(*) filter (where taken_at < now() - (coalesce((select retention_days from campus.org_plans where org_id = $1), 90) || ' days')::interval)::int as past_retention
           from campus.proctoring_snapshots where org_id = $1`,
        [orgId],
      ),
      db.query(
        `select count(*) filter (where status in ('requested', 'approved', 'processing'))::int as open_count,
                count(*) filter (where status = 'completed')::int as completed_count,
                count(*) filter (where kind = 'erasure' and status in ('requested', 'approved', 'processing'))::int as pending_erasures,
                count(*) filter (where kind = 'export' and status in ('requested', 'approved', 'processing'))::int as pending_exports
           from campus.data_requests where org_id = $1`,
        [orgId],
      ),
      db.query(
        `select count(*) filter (where created_at >= now() - interval '30 days')::int as views_30d,
                count(*)::int as total_views
           from campus.evidence_access_logs where org_id = $1`,
        [orgId],
      ),
      db.query(
        `select count(*) filter (where status <> 'closed')::int as open_count,
                count(*) filter (where severity in ('high', 'critical') and status <> 'closed')::int as high_open_count,
                count(*)::int as total_count
           from campus.privacy_incidents where org_id = $1`,
        [orgId],
      ),
      db.query(
        `select count(*) filter (where valid_until is null or valid_until > now())::int as active_count
           from campus.accessibility_exceptions where org_id = $1`,
        [orgId],
      ),
    ]);

    const retentionDays = plan.rows[0]?.retention_days ?? 90;
    const legalHold = plan.rows[0]?.legal_hold ?? false;
    const activeStudents = students.rows[0]?.total ?? 0;
    const consentedUsers = consentStats.rows[0]?.unique_users ?? 0;
    const coveragePct = activeStudents > 0 ? Math.min(100, Math.round((consentedUsers / activeStudents) * 100)) : 100;

    return {
      generatedAt: new Date().toISOString(),
      retention: {
        retentionDays,
        legalHold,
        totalSnapshots: snapStats.rows[0]?.total_snapshots ?? 0,
        snapshotsPastRetention: snapStats.rows[0]?.past_retention ?? 0,
        purgeGatedByFlag: true,
      },
      consents: {
        totalRecords: consentStats.rows[0]?.total_records ?? 0,
        uniqueUsers: consentedUsers,
        activeStudents,
        coveragePercent: coveragePct,
        grantedCount: consentStats.rows[0]?.granted_count ?? 0,
        latestAt: consentStats.rows[0]?.latest_at ?? null,
      },
      dataRequests: reqStats.rows[0],
      evidenceAccess: evStats.rows[0],
      privacyIncidents: incStats.rows[0],
      activeAccessibilityExceptions: a11yStats.rows[0]?.active_count ?? 0,
      checklist: [
        { id: 'dpdp-consent', label: 'Immutable versioned consent ledger', status: 'met' },
        { id: 'dpdp-access', label: 'Immutable evidence access audit log', status: 'met' },
        { id: 'dpdp-export', label: 'Data principal export workflow (JSON bundle)', status: 'met' },
        { id: 'dpdp-erasure', label: 'Non-destructive erasure anonymisation workflow', status: 'met' },
        {
          id: 'dpdp-retention',
          label: `Evidence retention purge (${retentionDays}d${legalHold ? ', LEGAL HOLD active' : ''})`,
          status: legalHold || (snapStats.rows[0]?.past_retention ?? 0) === 0 ? 'met' : 'attention',
        },
        {
          id: 'dpdp-incidents',
          label: 'Breach & privacy incident register',
          status: (incStats.rows[0]?.high_open_count ?? 0) > 0 ? 'attention' : 'met',
        },
      ],
    };
  });

  res.json(report);
});
