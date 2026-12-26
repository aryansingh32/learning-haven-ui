// W10 — Exam Security Telemetry, Unified Incidents, Appeals,
//       Invigilator Actions, Proctor Chat & Internal Similarity Engine.
//
// Mount point (owned by orchestrator in apps/campus-api/src/app.ts):
//   api.use('/orgs/:orgId/security', securityRouter);
//
// Honesty & Fairness Invariants:
//   * Automated/AI/similarity signals are strictly evidence for human review,
//     NEVER automatic cheating verdicts (humanReviewRequired is always true).
//   * ZERO external plagiarism corpus fakes — genuine internal cross-student,
//     cross-batch & historical comparison via @repo/assessment-core/dist/integrityV2.
//   * ZERO fake WebRTC/SEB/face-ML claims — supports honest delivery mode metadata
//     ('standard' | 'monitored' | 'computer_lab' | 'seb_pending_ext'), browser
//     screen-share permission logging, and manual room-scan request/chat workflows.
//   * Students see ONLY their own proctor messages, disclosure settings, notified/
//     decided incidents, and appeals — NEVER similarity reports or internal notes.

import { Router } from 'express';
import { z } from 'zod';
import { AnswerState, QuestionType, scoreQuestion, ScoringQuestion } from '@repo/assessment-core';
import {
  calculateRiskScore,
  canTransitionIncident,
  DELIVERY_MODES,
  detectTimingClusters,
  detectWrongAnswerClusters,
  findDuplicateContentHashes,
  findSimilarCodePairs,
  findSimilarWrittenPairs,
  INCIDENT_REVIEW_STATUSES,
  INCIDENT_SEVERITIES,
  INCIDENT_SOURCES,
  incidentTransitionRequiresNote,
  INTEGRITY_REVIEW_DISCLAIMER,
  INVIGILATOR_ACTIONS,
  sha256Hex,
  summarizeRevisionDiff,
  type IncidentReviewStatus,
  type IntegritySeverity,
  type RiskSignalInput,
  type WrongAnswerSubmission,
} from '@repo/assessment-core/dist/integrityV2';
import { userOf } from '../auth';
import { clientOf, requireOrgModule } from '../controls';
import { asSystem, asUser, Db } from '../db';
import { badRequest, conflict, forbidden, HttpError, notFound } from '../errors';
import { hasPermission, requireAnyPermission } from '../permissions';
import { assertAttemptDevice, forceSubmitAttempt } from '../services/attempts';

export const securityRouter = Router({ mergeParams: true });

// Gate all non-similarity routes behind the 'proctoring' org module.
// Similarity routes keep their explicit requireOrgModule('integrity') guard.
const requireProctoringModule = requireOrgModule('proctoring');
securityRouter.use((req, res, next) => {
  if (/\/similarity(\/|$)/.test(req.path)) return next();
  return requireProctoringModule(req, res, next);
});

const signalRateMap = new Map<string, { windowStart: number; count: number }>();
const revisionRateMap = new Map<string, number>();
const MAX_SIGNALS_PER_MIN = 30;
const REVISION_MIN_INTERVAL_MS = 2_000;
const MAX_REVISIONS_PER_QUESTION = 50;
const MAX_REVISIONS_PER_ATTEMPT = 500;
const ACTIVE_SESSION_HIJACK_WINDOW_MS = 2 * 60_000;
const MAX_RESUME_PAUSE_SECONDS = 4 * 60 * 60;
const MAX_SIMILARITY_QUESTIONS = 20;
const MAX_SIMILARITY_CHARS = 25_000;
const MAX_SIMILARITY_PAIRS_PER_Q = 2_000;
const SIMILARITY_INSERT_BATCH = 200;

async function batchInsertSimilarityPairs(
  db: Db,
  rows: Array<{
    orgId: string;
    jobId: string;
    assignmentId: string;
    attemptA: string;
    attemptB: string;
    questionId: string;
    kind: 'code' | 'written' | 'answers';
    score: number;
    sharedFragments: unknown[];
    timingDeltaSeconds: number | null;
  }>,
): Promise<number> {
  if (rows.length === 0) return 0;
  let inserted = 0;
  for (let i = 0; i < rows.length; i += SIMILARITY_INSERT_BATCH) {
    const chunk = rows.slice(i, i + SIMILARITY_INSERT_BATCH);
    const valuesSql: string[] = [];
    const params: unknown[] = [];
    for (const r of chunk) {
      const base = params.length;
      params.push(
        r.orgId,
        r.jobId,
        r.assignmentId,
        r.attemptA,
        r.attemptB,
        r.questionId,
        r.kind,
        r.score,
        JSON.stringify(r.sharedFragments),
        r.timingDeltaSeconds,
      );
      valuesSql.push(
        `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}, $${base + 6}, $${base + 7}, $${base + 8}, $${base + 9}::jsonb, $${base + 10})`,
      );
    }
    await db.query(
      `insert into campus.similarity_pairs
         (org_id, job_id, assignment_id, attempt_a, attempt_b, question_id, kind, score, shared_fragments, timing_delta_seconds)
       values ${valuesSql.join(', ')}`,
      params,
    );
    inserted += chunk.length;
  }
  return inserted;
}

const uuid = z.string().uuid();
const STAFF_READ_PERMS = ['assessments.invigilate', 'reports.view', 'audit.view', 'org.manage'] as const;
const STAFF_WRITE_PERMS = ['assessments.invigilate', 'org.manage'] as const;
const POLICY_WRITE_PERMS = ['assessments.create', 'assessments.invigilate', 'org.manage'] as const;
const SIMILARITY_RUN_PERMS = ['assessments.invigilate', 'reports.view', 'org.manage'] as const;

const orgIdOf = (req: { params: Record<string, string | string[]> }): string => {
  const raw = req.params.orgId;
  if (typeof raw !== 'string') throw badRequest('Organization context is required.');
  return uuid.parse(raw);
};

async function ensureAssignmentInOrg(userId: string, orgId: string, assignmentId: string): Promise<{
  id: string;
  org_id: string;
  batch_id: string;
  test_id: string | null;
  title: string;
  closes_at: string;
  status: string;
}> {
  const row = await asUser(userId, async (db) => {
    const { rows } = await db.query<{
      id: string;
      org_id: string;
      batch_id: string;
      test_id: string | null;
      title: string;
      closes_at: string;
      status: string;
    }>(
      `select id, org_id, batch_id, test_id, title, closes_at, status
         from campus.assignments
        where id = $1 and org_id = $2`,
      [assignmentId, orgId],
    );
    return rows[0] ?? null;
  });
  if (!row) throw notFound('Assignment not found in this college.');
  return row;
}

async function ensureAttemptInOrg(userId: string, orgId: string, attemptId: string, perms: readonly string[]) {
  await requireAnyPermission(userId, orgId, [...perms] as Parameters<typeof requireAnyPermission>[2]);
  const attempt = await asSystem(async (db) => {
    const { rows } = await db.query<{
      id: string;
      org_id: string;
      assignment_id: string;
      user_id: string;
      status: string;
      started_at: string;
      submitted_at: string | null;
      paused_at: string | null;
      paused_by: string | null;
      violation_count: number;
    }>(
      `select id, org_id, assignment_id, user_id, status, started_at, submitted_at,
              paused_at, paused_by, violation_count
         from public.test_attempts
        where id = $1 and org_id = $2 and assignment_id is not null`,
      [attemptId, orgId],
    );
    return rows[0] ?? null;
  });
  if (!attempt) throw notFound('Attempt not found in this college.');
  return attempt;
}

function defaultSecuritySettings(assignmentId: string, orgId: string) {
  return {
    assignmentId,
    orgId,
    deliveryMode: 'standard' as const,
    blockPrint: true,
    detectDevtools: true,
    detectMultiScreen: true,
    requireScreenSharePerm: false,
    singleActiveSession: true,
    webcamDisclosureText:
      'Optional periodic snapshots are reviewed only by authorized college staff and never used for automated cheating verdicts.',
    screenDisclosureText:
      'Screen-share permission signals are logged only to assist human invigilators. No background OS lockdown is implied in standard browser mode.',
    updatedAt: null as string | null,
    humanReviewRequired: true as const,
    disclaimer: INTEGRITY_REVIEW_DISCLAIMER,
  };
}

function mapSecuritySettings(row: {
  assignment_id: string;
  org_id: string;
  delivery_mode: string;
  block_print: boolean;
  detect_devtools: boolean;
  detect_multi_screen: boolean;
  require_screen_share_perm: boolean;
  single_active_session: boolean;
  webcam_disclosure_text: string | null;
  screen_disclosure_text: string | null;
  updated_at: string;
}) {
  return {
    assignmentId: row.assignment_id,
    orgId: row.org_id,
    deliveryMode: row.delivery_mode,
    blockPrint: row.block_print,
    detectDevtools: row.detect_devtools,
    detectMultiScreen: row.detect_multi_screen,
    requireScreenSharePerm: row.require_screen_share_perm,
    singleActiveSession: row.single_active_session,
    webcamDisclosureText: row.webcam_disclosure_text,
    screenDisclosureText: row.screen_disclosure_text,
    updatedAt: row.updated_at,
    humanReviewRequired: true as const,
    disclaimer: INTEGRITY_REVIEW_DISCLAIMER,
  };
}

async function appendIncidentHistory(
  db: Db,
  params: {
    orgId: string;
    incidentId: string;
    fromStatus: string | null;
    toStatus: string;
    action: string;
    actorId: string | null;
    note?: string | null;
    metadata?: Record<string, unknown>;
  },
) {
  await db.query(
    `insert into campus.incident_history
       (org_id, incident_id, from_status, to_status, action, actor_id, note, metadata)
     values ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)`,
    [
      params.orgId,
      params.incidentId,
      params.fromStatus,
      params.toStatus,
      params.action,
      params.actorId,
      params.note ?? null,
      JSON.stringify(params.metadata ?? {}),
    ],
  );
}

// ── 1. Security Settings & Delivery Modes (G4.11, F3.02, G1.11) ──────────────

securityRouter.get('/assignments/:assignmentId/security-settings', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const assignmentId = uuid.parse(req.params.assignmentId);
  await requireAnyPermission(userId, orgId, ['assessments.create', ...STAFF_READ_PERMS]);
  await ensureAssignmentInOrg(userId, orgId, assignmentId);

  const row = await asUser(userId, async (db) => {
    const { rows } = await db.query(
      `select * from campus.assignment_security_settings where assignment_id = $1 and org_id = $2`,
      [assignmentId, orgId],
    );
    return rows[0] ?? null;
  });

  res.json(row ? mapSecuritySettings(row) : defaultSecuritySettings(assignmentId, orgId));
});

const securitySettingsSchema = z.object({
  deliveryMode: z.enum(DELIVERY_MODES),
  blockPrint: z.boolean().default(true),
  detectDevtools: z.boolean().default(true),
  detectMultiScreen: z.boolean().default(true),
  requireScreenSharePerm: z.boolean().default(false),
  singleActiveSession: z.boolean().default(true),
  webcamDisclosureText: z.string().trim().max(2000).nullable().optional(),
  screenDisclosureText: z.string().trim().max(2000).nullable().optional(),
});

securityRouter.put('/assignments/:assignmentId/security-settings', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const assignmentId = uuid.parse(req.params.assignmentId);
  const body = securitySettingsSchema.parse(req.body);
  await requireAnyPermission(userId, orgId, [...POLICY_WRITE_PERMS]);
  await ensureAssignmentInOrg(userId, orgId, assignmentId);

  const row = await asUser(userId, async (db) => {
    const { rows } = await db.query(
      `insert into campus.assignment_security_settings
         (assignment_id, org_id, delivery_mode, block_print, detect_devtools, detect_multi_screen,
          require_screen_share_perm, single_active_session, webcam_disclosure_text, screen_disclosure_text)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       on conflict (assignment_id) do update set
         delivery_mode = excluded.delivery_mode,
         block_print = excluded.block_print,
         detect_devtools = excluded.detect_devtools,
         detect_multi_screen = excluded.detect_multi_screen,
         require_screen_share_perm = excluded.require_screen_share_perm,
         single_active_session = excluded.single_active_session,
         webcam_disclosure_text = excluded.webcam_disclosure_text,
         screen_disclosure_text = excluded.screen_disclosure_text
       returning *`,
      [
        assignmentId,
        orgId,
        body.deliveryMode,
        body.blockPrint,
        body.detectDevtools,
        body.detectMultiScreen,
        body.requireScreenSharePerm,
        body.singleActiveSession,
        body.webcamDisclosureText ?? null,
        body.screenDisclosureText ?? null,
      ],
    );
    return rows[0];
  });

  res.json(mapSecuritySettings(row));
});

// Student-safe disclosure & delivery mode read.
securityRouter.get('/my/assignments/:assignmentId/security-settings', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const assignmentId = uuid.parse(req.params.assignmentId);
  const row = await asUser(userId, async (db) => {
    const assign = (await db.query<{ org_id: string }>(
      `select org_id from campus.assignments where id = $1 and org_id = $2 and status = 'published' and campus.is_assignment_target($1)`,
      [assignmentId, orgId],
    )).rows[0];
    if (!assign) return null;
    const settings = (await db.query(
      `select * from campus.assignment_security_settings where assignment_id = $1 and org_id = $2`,
      [assignmentId, assign.org_id],
    )).rows[0];
    return settings ? mapSecuritySettings(settings) : defaultSecuritySettings(assignmentId, assign.org_id);
  });
  if (!row) throw notFound('Assignment not found.');
  res.json(row);
});

// ── 2. Active-Session Check (G1.11) & Browser Signal Telemetry ───────────────

const sessionCheckSchema = z.object({
  sessionToken: z.string().trim().min(8).max(256),
  claim: z.boolean().default(false),
});

securityRouter.post('/attempts/:attemptId/session-check', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const attemptId = uuid.parse(req.params.attemptId);
  const { sessionToken, claim } = sessionCheckSchema.parse(req.body);
  const tokenHash = sha256Hex(sessionToken);

  const attempt = await asUser(userId, async (db) => {
    const { rows } = await db.query<{
      id: string;
      org_id: string;
      assignment_id: string;
      user_id: string;
      status: string;
    }>(
      `select id, org_id, assignment_id, user_id, status
         from public.test_attempts
        where id = $1 and org_id = $2 and user_id = $3 and assignment_id is not null`,
      [attemptId, orgId, userId],
    );
    return rows[0] ?? null;
  });
  if (!attempt) throw notFound('Attempt not found.');
  if (attempt.status !== 'in_progress') {
    return res.json({
      ok: true,
      conflict: false,
      multipleActiveSession: false,
      attemptStatus: attempt.status,
      humanReviewRequired: true,
      disclaimer: INTEGRITY_REVIEW_DISCLAIMER,
    });
  }

  const outcome = await asSystem(async (db) => {
    const locked = (await db.query<{
      active_session_token_hash: string | null;
      active_session_updated_at: string | null;
      single_active_session: boolean | null;
    }>(
      `select ta.active_session_token_hash, ta.active_session_updated_at, ss.single_active_session
         from public.test_attempts ta
         left join campus.assignment_security_settings ss on ss.assignment_id = ta.assignment_id
        where ta.id = $1 and ta.org_id = $2
        for update of ta`,
      [attemptId, orgId],
    )).rows[0];

    const enforceSingle = locked?.single_active_session ?? true;
    const existingHash = locked?.active_session_token_hash ?? null;

    if (!existingHash || existingHash === tokenHash) {
      await db.query(
        `update public.test_attempts
            set active_session_token_hash = $2,
                active_session_updated_at = now()
          where id = $1`,
        [attemptId, tokenHash],
      );
      return { conflict: false, reclaimed: false, incidentId: null as string | null };
    }

    if (!enforceSingle) {
      await db.query(
        `update public.test_attempts set active_session_updated_at = now() where id = $1`,
        [attemptId],
      );
      return { conflict: false, reclaimed: false, incidentId: null as string | null };
    }

    // Prevent silent hijack of a recently active session even when claim: true is passed.
    const lastActiveMs = locked?.active_session_updated_at ? new Date(locked.active_session_updated_at).getTime() : 0;
    const existingRecentlyActive = Date.now() - lastActiveMs < ACTIVE_SESSION_HIJACK_WINDOW_MS;
    const allowReclaim = claim && !existingRecentlyActive;

    // 10-second deduplication for multiple_active_session incidents per attempt.
    const recentInc = (await db.query<{ id: string }>(
      `select id from campus.incidents
        where org_id = $1 and attempt_id = $2 and category = 'multiple_active_session'
          and created_at > now() - interval '10 seconds'
        order by created_at desc limit 1`,
      [attempt.org_id, attemptId],
    )).rows[0];

    let incidentId = recentInc?.id ?? null;
    if (!incidentId) {
      const risk = calculateRiskScore([{ category: 'multiple_active_session', count: 1 }]);
      const inc = (await db.query<{ id: string }>(
        `insert into campus.incidents
           (org_id, incident_code, assignment_id, attempt_id, student_id, category, severity,
            risk_score, confidence, source, evidence, review_status)
         values ($1, '', $2, $3, $4, 'multiple_active_session', $5, $6, $7, 'system', $8::jsonb, 'open')
         returning id`,
        [
          attempt.org_id,
          attempt.assignment_id,
          attemptId,
          userId,
          risk.severity,
          risk.score,
          risk.confidence === 'high' ? 85 : risk.confidence === 'medium' ? 65 : 40,
          JSON.stringify({
            claimRequested: claim,
            reclaimed: allowReclaim,
            previousTokenPrefix: existingHash.slice(0, 12),
            incomingTokenPrefix: tokenHash.slice(0, 12),
            humanReviewRequired: true,
            disclaimer: INTEGRITY_REVIEW_DISCLAIMER,
          }),
        ],
      )).rows[0];
      incidentId = inc.id;

      await appendIncidentHistory(db, {
        orgId: attempt.org_id,
        incidentId: inc.id,
        fromStatus: null,
        toStatus: 'open',
        action: 'multiple_session_detected',
        actorId: userId,
        note: allowReclaim
          ? 'Previous session expired; student reclaimed active session.'
          : claim
            ? 'Blocked reclaim attempt while another session is still active.'
            : 'Concurrent session token differed from active session.',
      });
    }

    if (allowReclaim) {
      await db.query(
        `update public.test_attempts
            set active_session_token_hash = $2,
                active_session_updated_at = now()
          where id = $1`,
        [attemptId, tokenHash],
      );
    }

    return { conflict: true, reclaimed: allowReclaim, incidentId };
  });

  res.status(outcome.conflict && !outcome.reclaimed ? 409 : 200).json({
    ok: !outcome.conflict || outcome.reclaimed,
    conflict: outcome.conflict,
    multipleActiveSession: outcome.conflict,
    reclaimed: outcome.reclaimed,
    incidentId: outcome.incidentId,
    humanReviewRequired: true,
    disclaimer: INTEGRITY_REVIEW_DISCLAIMER,
  });
});

const browserSignalSchema = z.object({
  signal: z.enum([
    'tab_switch',
    'window_blur',
    'fullscreen_exit',
    'copy_paste',
    'context_menu',
    'print_attempt',
    'devtools_open',
    'multiple_screens',
    'screenshot_key',
    'large_paste',
    'camera_off',
    'screen_share_granted',
    'screen_share_denied',
  ]),
  durationSeconds: z.number().int().min(0).max(86400).optional(),
  detail: z.string().trim().max(500).optional(),
});

securityRouter.post('/attempts/:attemptId/browser-signal', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const attemptId = uuid.parse(req.params.attemptId);
  const body = browserSignalSchema.parse(req.body);

  const attempt = await asUser(userId, async (db) => {
    const { rows } = await db.query<{ org_id: string; assignment_id: string; status: string }>(
      `select org_id, assignment_id, status
         from public.test_attempts
        where id = $1 and org_id = $2 and user_id = $3 and assignment_id is not null`,
      [attemptId, orgId, userId],
    );
    return rows[0] ?? null;
  });
  if (!attempt) throw notFound('Attempt not found.');
  if (attempt.status !== 'in_progress') {
    throw conflict('Attempt is no longer in progress.');
  }

  await assertAttemptDevice(userId, attemptId, clientOf(req));

  // Per-attempt rate limit: max 30 signals per minute.
  const nowMs = Date.now();
  if (signalRateMap.size > 10_000) signalRateMap.clear();
  const bucket = signalRateMap.get(attemptId);
  if (!bucket || nowMs - bucket.windowStart > 60_000) {
    signalRateMap.set(attemptId, { windowStart: nowMs, count: 1 });
  } else if (bucket.count >= MAX_SIGNALS_PER_MIN) {
    throw new HttpError(429, 'Too many browser signals logged. Please slow down.');
  } else {
    bucket.count += 1;
  }

  // Permission acknowledgement is honest telemetry only — never a violation.
  if (body.signal === 'screen_share_granted') {
    return res.status(201).json({
      logged: true,
      signal: body.signal,
      incidentId: null,
      humanReviewRequired: true,
      disclaimer: INTEGRITY_REVIEW_DISCLAIMER,
    });
  }

  const risk = calculateRiskScore([{ category: body.signal, count: 1, detail: body.detail }]);
  const incident = await asSystem(async (db) => {
    // 10-second deduplication per attempt + signal category.
    const dup = (await db.query<{ id: string; incident_code: string }>(
      `select id, incident_code from campus.incidents
        where org_id = $1 and attempt_id = $2 and category = $3
          and created_at > now() - interval '10 seconds'
        order by created_at desc limit 1`,
      [attempt.org_id, attemptId, body.signal],
    )).rows[0];
    if (dup) return { ...dup, deduplicated: true };

    const row = (await db.query<{ id: string; incident_code: string }>(
      `insert into campus.incidents
         (org_id, incident_code, assignment_id, attempt_id, student_id, duration_seconds,
          category, severity, risk_score, confidence, source, evidence, review_status)
       values ($1, '', $2, $3, $4, $5, $6, $7, $8, $9, 'browser', $10::jsonb, 'open')
       returning id, incident_code`,
      [
        attempt.org_id,
        attempt.assignment_id,
        attemptId,
        userId,
        body.durationSeconds ?? null,
        body.signal,
        risk.severity,
        risk.score,
        risk.confidence === 'high' ? 85 : risk.confidence === 'medium' ? 65 : 40,
        JSON.stringify({
          detail: body.detail ?? null,
          breakdown: risk.breakdown,
          humanReviewRequired: true,
          disclaimer: INTEGRITY_REVIEW_DISCLAIMER,
        }),
      ],
    )).rows[0];
    await appendIncidentHistory(db, {
      orgId: attempt.org_id,
      incidentId: row.id,
      fromStatus: null,
      toStatus: 'open',
      action: 'browser_signal_logged',
      actorId: userId,
      note: body.detail ?? body.signal,
    });
    return { ...row, deduplicated: false };
  });

  res.status(incident.deduplicated ? 200 : 201).json({
    logged: true,
    deduplicated: incident.deduplicated,
    signal: body.signal,
    incidentId: incident.id,
    incidentCode: incident.incident_code,
    risk,
    humanReviewRequired: true,
    disclaimer: INTEGRITY_REVIEW_DISCLAIMER,
  });
});

// ── 3. Unified Incidents Ledger (G8.01-G8.13, F3.01) ─────────────────────────

const incidentQuerySchema = z.object({
  assignmentId: uuid.optional(),
  reviewStatus: z.enum(INCIDENT_REVIEW_STATUSES).optional(),
  severity: z.enum(INCIDENT_SEVERITIES).optional(),
  category: z.string().trim().max(80).optional(),
  source: z.enum(INCIDENT_SOURCES).optional(),
  studentId: uuid.optional(),
  q: z.string().trim().max(120).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

securityRouter.get('/incidents', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const q = incidentQuerySchema.parse(req.query);
  await requireAnyPermission(userId, orgId, [...STAFF_READ_PERMS]);

  const data = await asUser(userId, async (db) => {
    const conds = ['i.org_id = $1'];
    const params: unknown[] = [orgId];
    const add = (clause: string, val: unknown) => {
      params.push(val);
      conds.push(clause.replace('?', `$${params.length}`));
    };
    if (q.assignmentId) add('i.assignment_id = ?', q.assignmentId);
    if (q.reviewStatus) add('i.review_status = ?', q.reviewStatus);
    if (q.severity) add('i.severity = ?', q.severity);
    if (q.category) add('i.category = ?', q.category);
    if (q.source) add('i.source = ?', q.source);
    if (q.studentId) add('i.student_id = ?', q.studentId);
    if (q.q) {
      params.push(`%${q.q}%`);
      const idx = params.length;
      conds.push(`(i.incident_code ilike $${idx} or i.category ilike $${idx} or coalesce(u.full_name,'') ilike $${idx} or coalesce(u.email,'') ilike $${idx})`);
    }
    const whereSql = conds.join(' and ');

    const countRow = (await db.query<{ total: number }>(
      `select count(*)::int as total
         from campus.incidents i
         join public.users u on u.id = i.student_id
        where ${whereSql}`,
      params,
    )).rows[0];

    const listParams = [...params, q.limit, q.offset];
    const rows = (await db.query(
      `select i.id, i.org_id as "orgId", i.incident_code as "incidentCode",
              i.assignment_id as "assignmentId", a.title as "assignmentTitle",
              i.attempt_id as "attemptId", i.student_id as "studentId",
              coalesce(u.full_name, u.email) as "studentName", u.email as "studentEmail",
              m.roll_number as "rollNumber",
              i.occurred_at as "occurredAt", i.duration_seconds as "durationSeconds",
              i.category, i.severity, i.risk_score::float as "riskScore",
              i.confidence::float as "confidence", i.source, i.evidence,
              i.review_status as "reviewStatus",
              i.assigned_reviewer_id as "assignedReviewerId",
              rev.full_name as "assignedReviewerName",
              i.decision, i.decision_note as "decisionNote",
              i.false_positive_reason as "falsePositiveReason",
              i.student_notified_at as "studentNotifiedAt",
              i.decided_by as "decidedBy", i.decided_at as "decidedAt",
              i.created_at as "createdAt", i.updated_at as "updatedAt",
              (select count(*)::int from campus.incident_appeals ap where ap.incident_id = i.id) as "appealCount"
         from campus.incidents i
         join campus.assignments a on a.id = i.assignment_id and a.org_id = i.org_id
         join public.users u on u.id = i.student_id
         left join campus.org_memberships m on m.org_id = i.org_id and m.user_id = i.student_id
         left join public.users rev on rev.id = i.assigned_reviewer_id
        where ${whereSql}
        order by i.occurred_at desc
        limit $${listParams.length - 1} offset $${listParams.length}`,
      listParams,
    )).rows;

    return { total: countRow?.total ?? 0, rows };
  });

  res.json({
    ...data,
    humanReviewRequired: true,
    disclaimer: INTEGRITY_REVIEW_DISCLAIMER,
  });
});

const createIncidentSchema = z.object({
  assignmentId: uuid,
  attemptId: uuid.nullable().optional(),
  studentId: uuid,
  occurredAt: z.coerce.date().optional(),
  durationSeconds: z.number().int().min(0).max(86400).nullable().optional(),
  category: z.string().trim().min(2).max(80),
  source: z.enum(INCIDENT_SOURCES).default('invigilator'),
  severity: z.enum(INCIDENT_SEVERITIES).optional(),
  signals: z
    .array(
      z.object({
        category: z.string().trim().min(1).max(80),
        count: z.number().int().min(1).max(100).optional(),
        strength: z.number().min(0.1).max(1).optional(),
        detail: z.string().trim().max(500).optional(),
      }),
    )
    .max(20)
    .optional(),
  evidence: z.record(z.unknown()).default({}),
  note: z.string().trim().max(2000).optional(),
  assignedReviewerId: uuid.nullable().optional(),
});

securityRouter.post('/incidents', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const body = createIncidentSchema.parse(req.body);
  await requireAnyPermission(userId, orgId, [...STAFF_WRITE_PERMS]);
  await ensureAssignmentInOrg(userId, orgId, body.assignmentId);

  // Verify student belongs to this college even when attemptId is null.
  const memberCheck = await asSystem(async (db) => (await db.query<{ ok: boolean }>(
    `select exists (select 1 from campus.org_memberships where org_id = $1 and user_id = $2) as ok`,
    [orgId, body.studentId],
  )).rows[0]?.ok === true);
  if (!memberCheck) throw badRequest('Student does not belong to this college.');

  if (body.attemptId) {
    const attCheck = await asSystem(async (db) => (await db.query<{ assignment_id: string; user_id: string }>(
      `select assignment_id, user_id from public.test_attempts where id = $1 and org_id = $2`,
      [body.attemptId, orgId],
    )).rows[0]);
    if (!attCheck) throw notFound('Attempt not found in this college.');
    if (attCheck.assignment_id !== body.assignmentId || attCheck.user_id !== body.studentId) {
      throw badRequest('Attempt does not match the specified assignment and student.');
    }
  }

  const signalList: RiskSignalInput[] = body.signals?.length
    ? body.signals
    : [{ category: body.category, count: 1, detail: body.note }];
  const risk = calculateRiskScore(signalList);
  const confidenceNum = risk.confidence === 'high' ? 85 : risk.confidence === 'medium' ? 65 : 40;
  const severity: IntegritySeverity = body.severity ?? risk.severity;

  const created = await asUser(userId, async (db) => {
    const row = (await db.query(
      `insert into campus.incidents
         (org_id, incident_code, assignment_id, attempt_id, student_id, occurred_at,
          duration_seconds, category, severity, risk_score, confidence, source,
          evidence, review_status, assigned_reviewer_id)
       values ($1, '', $2, $3, $4, coalesce($5, now()), $6, $7, $8, $9, $10, $11, $12::jsonb, 'open', $13)
       returning id, incident_code as "incidentCode", review_status as "reviewStatus",
                 severity, risk_score::float as "riskScore", confidence::float as "confidence",
                 occurred_at as "occurredAt"`,
      [
        orgId,
        body.assignmentId,
        body.attemptId ?? null,
        body.studentId,
        body.occurredAt ?? null,
        body.durationSeconds ?? null,
        body.category,
        severity,
        risk.score,
        confidenceNum,
        body.source,
        JSON.stringify({
          ...body.evidence,
          riskBreakdown: risk.breakdown,
          humanReviewRequired: true,
          disclaimer: INTEGRITY_REVIEW_DISCLAIMER,
        }),
        body.assignedReviewerId ?? null,
      ],
    )).rows[0];

    await appendIncidentHistory(db, {
      orgId,
      incidentId: row.id,
      fromStatus: null,
      toStatus: 'open',
      action: 'created',
      actorId: userId,
      note: body.note ?? `Incident logged (${body.category}).`,
      metadata: { source: body.source, severity, riskScore: risk.score },
    });
    return row;
  });

  res.status(201).json({
    ...created,
    humanReviewRequired: true,
    disclaimer: INTEGRITY_REVIEW_DISCLAIMER,
  });
});

securityRouter.get('/incidents/:id', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const incidentId = uuid.parse(req.params.id);
  await requireAnyPermission(userId, orgId, [...STAFF_READ_PERMS]);

  const data = await asUser(userId, async (db) => {
    const incident = (await db.query(
      `select i.id, i.org_id as "orgId", i.incident_code as "incidentCode",
              i.assignment_id as "assignmentId", a.title as "assignmentTitle",
              i.attempt_id as "attemptId", i.student_id as "studentId",
              coalesce(u.full_name, u.email) as "studentName", u.email as "studentEmail",
              m.roll_number as "rollNumber",
              i.occurred_at as "occurredAt", i.duration_seconds as "durationSeconds",
              i.category, i.severity, i.risk_score::float as "riskScore",
              i.confidence::float as "confidence", i.source, i.evidence,
              i.review_status as "reviewStatus",
              i.assigned_reviewer_id as "assignedReviewerId",
              rev.full_name as "assignedReviewerName",
              i.decision, i.decision_note as "decisionNote",
              i.false_positive_reason as "falsePositiveReason",
              i.student_notified_at as "studentNotifiedAt",
              i.decided_by as "decidedBy", dec.full_name as "decidedByName",
              i.decided_at as "decidedAt",
              i.created_at as "createdAt", i.updated_at as "updatedAt"
         from campus.incidents i
         join campus.assignments a on a.id = i.assignment_id and a.org_id = i.org_id
         left join public.users u on u.id = i.student_id
         left join campus.org_memberships m on m.org_id = i.org_id and m.user_id = i.student_id
         left join public.users rev on rev.id = i.assigned_reviewer_id
         left join public.users dec on dec.id = i.decided_by
        where i.id = $1 and i.org_id = $2`,
      [incidentId, orgId],
    )).rows[0];
    if (!incident) return null;

    const history = (await db.query(
      `select h.id, h.from_status as "fromStatus", h.to_status as "toStatus",
              h.action, h.actor_id as "actorId", coalesce(u.full_name, u.email) as "actorName",
              h.note, h.metadata, h.created_at as "createdAt"
         from campus.incident_history h
         left join public.users u on u.id = h.actor_id
        where h.incident_id = $1 and h.org_id = $2
        order by h.created_at asc`,
      [incidentId, orgId],
    )).rows;

    const appeals = (await db.query(
      `select ap.id, ap.student_id as "studentId", ap.appeal_text as "appealText",
              ap.evidence_note as "evidenceNote", ap.status, ap.decision_note as "decisionNote",
              ap.decided_by as "decidedBy", coalesce(u.full_name, u.email) as "decidedByName",
              ap.created_at as "createdAt", ap.decided_at as "decidedAt"
         from campus.incident_appeals ap
         left join public.users u on u.id = ap.decided_by
        where ap.incident_id = $1 and ap.org_id = $2
        order by ap.created_at desc`,
      [incidentId, orgId],
    )).rows;

    return { incident, history, appeals };
  });

  if (!data) throw notFound('Incident not found.');
  // Enrich display names strictly for IDs already authorized on this incident (RLS on public.users hides peers).
  const lookupIds = [...new Set([
    data.incident.studentId,
    data.incident.assignedReviewerId,
    data.incident.decidedBy,
    ...data.history.map((h: { actorId: string | null }) => h.actorId),
    ...data.appeals.map((ap: { decidedBy: string | null }) => ap.decidedBy),
  ].filter((x): x is string => Boolean(x)))];
  if (lookupIds.length > 0) {
    const people = await asSystem(async (db) => (await db.query<{ id: string; full_name: string | null; email: string }>(
      `select id, full_name, email from public.users where id = any($1::uuid[])`,
      [lookupIds],
    )).rows);
    const byId = new Map(people.map((p) => [p.id, p]));
    const st = byId.get(data.incident.studentId);
    if (st) {
      data.incident.studentName = st.full_name ?? st.email;
      data.incident.studentEmail = st.email;
    }
    if (data.incident.assignedReviewerId) {
      data.incident.assignedReviewerName = byId.get(data.incident.assignedReviewerId)?.full_name ?? data.incident.assignedReviewerName;
    }
    if (data.incident.decidedBy) {
      data.incident.decidedByName = byId.get(data.incident.decidedBy)?.full_name ?? data.incident.decidedByName;
    }
    for (const h of data.history) {
      if (h.actorId) {
        const p = byId.get(h.actorId);
        if (p) h.actorName = p.full_name ?? p.email;
      }
    }
    for (const ap of data.appeals) {
      if (ap.decidedBy) {
        const p = byId.get(ap.decidedBy);
        if (p) ap.decidedByName = p.full_name ?? p.email;
      }
    }
  }
  res.json({
    ...data,
    humanReviewRequired: true,
    disclaimer: INTEGRITY_REVIEW_DISCLAIMER,
  });
});

const transitionSchema = z.object({
  toStatus: z.enum(INCIDENT_REVIEW_STATUSES),
  note: z.string().trim().max(4000).optional(),
  decision: z.string().trim().max(120).optional(),
  decisionNote: z.string().trim().max(4000).optional(),
  falsePositiveReason: z.string().trim().max(2000).optional(),
  assignedReviewerId: uuid.nullable().optional(),
  notifyStudent: z.boolean().optional(),
});

securityRouter.post('/incidents/:id/transition', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const incidentId = uuid.parse(req.params.id);
  const body = transitionSchema.parse(req.body);
  await requireAnyPermission(userId, orgId, [...STAFF_WRITE_PERMS]);

  const reqs = incidentTransitionRequiresNote(body.toStatus);
  if (reqs.falsePositiveReason && !(body.falsePositiveReason ?? '').trim()) {
    throw badRequest('Provide a false-positive reason when dismissing an incident.');
  }
  if (reqs.decisionNote && !((body.decisionNote ?? body.note ?? '').trim())) {
    throw badRequest('Provide a decision note for this transition.');
  }

  const updated = await asUser(userId, async (db) => {
    const cur = (await db.query<{ review_status: IncidentReviewStatus }>(
      `select review_status from campus.incidents where id = $1 and org_id = $2 for update`,
      [incidentId, orgId],
    )).rows[0];
    if (!cur) throw notFound('Incident not found.');

    if (!canTransitionIncident(cur.review_status, body.toStatus)) {
      throw conflict(`Cannot move incident from "${cur.review_status}" to "${body.toStatus}".`);
    }

    const isDecision =
      body.toStatus === 'warning_issued' ||
      body.toStatus === 'confirmed_violation' ||
      body.toStatus === 'dismissed_false_positive';
    const shouldNotify =
      body.notifyStudent === true ||
      body.toStatus === 'warning_issued' ||
      body.toStatus === 'confirmed_violation';

    const row = (await db.query(
      `update campus.incidents set
          review_status = $3,
          assigned_reviewer_id = case when $4::boolean then $5 else assigned_reviewer_id end,
          decision = case when $6::boolean then coalesce($7, $3) else decision end,
          decision_note = case when $8::text is not null then $8 else decision_note end,
          false_positive_reason = case when $9::text is not null then $9 else false_positive_reason end,
          student_notified_at = case when $10::boolean then coalesce(student_notified_at, now()) else student_notified_at end,
          decided_by = case when $6::boolean then $11 else decided_by end,
          decided_at = case when $6::boolean then now() else decided_at end
        where id = $1 and org_id = $2
        returning id, incident_code as "incidentCode", review_status as "reviewStatus",
                  decision, decision_note as "decisionNote",
                  false_positive_reason as "falsePositiveReason",
                  student_notified_at as "studentNotifiedAt",
                  decided_by as "decidedBy", decided_at as "decidedAt",
                  assigned_reviewer_id as "assignedReviewerId"`,
      [
        incidentId,
        orgId,
        body.toStatus,
        body.assignedReviewerId !== undefined,
        body.assignedReviewerId ?? null,
        isDecision,
        body.decision ?? null,
        body.decisionNote ?? (reqs.decisionNote ? body.note ?? null : null),
        body.falsePositiveReason ?? null,
        shouldNotify,
        userId,
      ],
    )).rows[0];

    await appendIncidentHistory(db, {
      orgId,
      incidentId,
      fromStatus: cur.review_status,
      toStatus: body.toStatus,
      action: `transition:${body.toStatus}`,
      actorId: userId,
      note: body.falsePositiveReason ?? body.decisionNote ?? body.note ?? null,
      metadata: {
        decision: body.decision ?? null,
        notifiedStudent: shouldNotify,
      },
    });
    return row;
  });

  res.json({
    ...updated,
    humanReviewRequired: true,
    disclaimer: INTEGRITY_REVIEW_DISCLAIMER,
  });
});

// ── 4. Student Appeals (G8.10, G8.11) ────────────────────────────────────────

securityRouter.get('/my/incidents', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const rows = await asUser(userId, async (db) => (await db.query(
    `select i.id, i.org_id as "orgId", i.incident_code as "incidentCode",
            i.assignment_id as "assignmentId", a.title as "assignmentTitle",
            i.occurred_at as "occurredAt", i.category, i.severity,
            i.review_status as "reviewStatus", i.decision,
            i.decision_note as "decisionNote", i.student_notified_at as "studentNotifiedAt",
            i.decided_at as "decidedAt"
       from campus.incidents i
       join campus.assignments a on a.id = i.assignment_id and a.org_id = i.org_id
      where i.org_id = $1 and i.student_id = $2
      order by i.occurred_at desc`,
    [orgId, userId],
  )).rows);
  res.json({ incidents: rows });
});

securityRouter.get('/my/incidents/:incidentId/appeal', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const incidentId = uuid.parse(req.params.incidentId);
  const rows = await asUser(userId, async (db) => (await db.query(
    `select id, incident_id as "incidentId", appeal_text as "appealText",
            evidence_note as "evidenceNote", status, decision_note as "decisionNote",
            created_at as "createdAt", decided_at as "decidedAt"
       from campus.incident_appeals
      where org_id = $1 and incident_id = $2 and student_id = $3
      order by created_at desc`,
    [orgId, incidentId, userId],
  )).rows);
  res.json({ appeals: rows });
});

const createAppealSchema = z.object({
  appealText: z.string().trim().min(10, 'Please explain your appeal in at least 10 characters.').max(4000),
  evidenceNote: z.string().trim().max(2000).nullable().optional(),
});

securityRouter.post('/my/incidents/:incidentId/appeal', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const incidentId = uuid.parse(req.params.incidentId);
  const body = createAppealSchema.parse(req.body);

  // Verify student owns this notified incident in this org and RLS allows inserting the appeal.
  const created = await asUser(userId, async (db) => {
    const inc = (await db.query<{ org_id: string; review_status: IncidentReviewStatus }>(
      `select org_id, review_status from campus.incidents where id = $1 and org_id = $2 and student_id = $3`,
      [incidentId, orgId, userId],
    )).rows[0];
    if (!inc) throw notFound('Incident not found.');
    if (!['warning_issued', 'confirmed_violation'].includes(inc.review_status)) {
      throw conflict('Only issued warnings or confirmed decisions can be appealed.');
    }
    const existingOpen = (await db.query<{ id: string }>(
      `select id from campus.incident_appeals
        where org_id = $1 and incident_id = $2 and student_id = $3 and status in ('submitted', 'under_review')
        limit 1`,
      [orgId, incidentId, userId],
    )).rows[0];
    if (existingOpen) {
      throw conflict('An open appeal already exists for this incident.');
    }
    const appeal = (await db.query(
      `insert into campus.incident_appeals (org_id, incident_id, student_id, appeal_text, evidence_note, status)
       values ($1, $2, $3, $4, $5, 'submitted')
       returning id, org_id as "orgId", incident_id as "incidentId",
                 appeal_text as "appealText", evidence_note as "evidenceNote",
                 status, created_at as "createdAt"`,
      [inc.org_id, incidentId, userId, body.appealText, body.evidenceNote ?? null],
    )).rows[0];
    return { appeal, prevStatus: inc.review_status, orgId: inc.org_id };
  });

  // Transition incident & write immutable audit history atomically as system after RLS proved ownership.
  await asSystem(async (db) => {
    const locked = (await db.query<{ review_status: IncidentReviewStatus }>(
      `select review_status from campus.incidents where id = $1 and org_id = $2 for update`,
      [incidentId, created.orgId],
    )).rows[0];
    const openCount = (await db.query<{ n: number }>(
      `select count(*)::int as n from campus.incident_appeals
        where org_id = $1 and incident_id = $2 and student_id = $3 and status in ('submitted', 'under_review')`,
      [created.orgId, incidentId, userId],
    )).rows[0]?.n ?? 0;
    if (openCount > 1) {
      await db.query(`delete from campus.incident_appeals where id = $1`, [created.appeal.id]);
      throw conflict('An open appeal already exists for this incident.');
    }
    await db.query(
      `update campus.incidents set review_status = 'appealed' where id = $1 and org_id = $2`,
      [incidentId, created.orgId],
    );
    await appendIncidentHistory(db, {
      orgId: created.orgId,
      incidentId,
      fromStatus: locked?.review_status ?? created.prevStatus,
      toStatus: 'appealed',
      action: 'appeal_submitted',
      actorId: userId,
      note: body.appealText.slice(0, 400),
      metadata: { appealId: created.appeal.id },
    });
  });

  res.status(201).json(created.appeal);
});

const decideAppealSchema = z.object({
  status: z.enum(['upheld', 'overturned']),
  decisionNote: z.string().trim().min(5, 'Provide a rationale for the appeal decision.').max(4000),
});

securityRouter.post('/incidents/:id/appeals/:appealId/decide', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const incidentId = uuid.parse(req.params.id);
  const appealId = uuid.parse(req.params.appealId);
  const body = decideAppealSchema.parse(req.body);
  await requireAnyPermission(userId, orgId, [...STAFF_WRITE_PERMS]);

  const result = await asUser(userId, async (db) => {
    const appeal = (await db.query<{ id: string; status: string }>(
      `select id, status from campus.incident_appeals
        where id = $1 and incident_id = $2 and org_id = $3
        for update`,
      [appealId, incidentId, orgId],
    )).rows[0];
    if (!appeal) throw notFound('Appeal not found.');
    if (appeal.status === 'upheld' || appeal.status === 'overturned') {
      throw conflict('This appeal has already been decided.');
    }

    const inc = (await db.query<{ review_status: IncidentReviewStatus }>(
      `select review_status from campus.incidents where id = $1 and org_id = $2 for update`,
      [incidentId, orgId],
    )).rows[0];
    if (!inc) throw notFound('Incident not found.');

    const updatedAppeal = (await db.query(
      `update campus.incident_appeals set
          status = $4,
          decision_note = $5,
          decided_by = $6,
          decided_at = now()
        where id = $1 and incident_id = $2 and org_id = $3
        returning id, status, decision_note as "decisionNote", decided_by as "decidedBy", decided_at as "decidedAt"`,
      [appealId, incidentId, orgId, body.status, body.decisionNote, userId],
    )).rows[0];

    const nextIncidentStatus: IncidentReviewStatus =
      body.status === 'overturned' ? 'dismissed_false_positive' : 'resolved';

    await db.query(
      `update campus.incidents set
          review_status = $3,
          decision = $4,
          decision_note = $5,
          false_positive_reason = case when $3 = 'dismissed_false_positive' then $5 else false_positive_reason end,
          decided_by = $6,
          decided_at = now()
        where id = $1 and org_id = $2`,
      [
        incidentId,
        orgId,
        nextIncidentStatus,
        body.status === 'overturned' ? 'appeal_overturned' : 'appeal_upheld',
        body.decisionNote,
        userId,
      ],
    );

    await appendIncidentHistory(db, {
      orgId,
      incidentId,
      fromStatus: inc.review_status,
      toStatus: nextIncidentStatus,
      action: `appeal_${body.status}`,
      actorId: userId,
      note: body.decisionNote,
      metadata: { appealId },
    });

    return { appeal: updatedAppeal, incidentStatus: nextIncidentStatus };
  });

  res.json(result);
});

// ── 5. Invigilator Allocations, Attempts, Actions & Proctor Chat (G5.*) ──────

securityRouter.get('/assignments/:assignmentId/options', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const assignmentId = uuid.parse(req.params.assignmentId);
  await requireAnyPermission(userId, orgId, [...STAFF_READ_PERMS]);
  await ensureAssignmentInOrg(userId, orgId, assignmentId);

  const [students, invigilators] = await Promise.all([
    asUser(userId, async (db) => (await db.query(
      `select s.user_id as "userId", coalesce(u.full_name, u.email) as name,
              u.email, s.roll_number as "rollNumber"
         from campus.assignment_students($1) s
         join public.users u on u.id = s.user_id
        order by s.roll_number nulls last, u.full_name nulls last`,
      [assignmentId],
    )).rows),
    asUser(userId, async (db) => (await db.query(
      `select m.user_id as "userId", coalesce(u.full_name, u.email) as name,
              u.email, m.role
         from campus.org_memberships m
         join public.users u on u.id = m.user_id
        where m.org_id = $1 and m.status = 'active' and m.role <> 'student'
        order by u.full_name nulls last, u.email`,
      [orgId],
    )).rows),
  ]);

  res.json({ students, invigilators });
});

securityRouter.get('/assignments/:assignmentId/allocations', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const assignmentId = uuid.parse(req.params.assignmentId);
  await requireAnyPermission(userId, orgId, ['assessments.create', ...STAFF_READ_PERMS]);
  await ensureAssignmentInOrg(userId, orgId, assignmentId);

  const rows = await asUser(userId, async (db) => (await db.query(
    `select al.id, al.assignment_id as "assignmentId",
            al.invigilator_id as "invigilatorId",
            coalesce(inv.full_name, inv.email) as "invigilatorName",
            al.student_id as "studentId",
            coalesce(stu.full_name, stu.email) as "studentName",
            m.roll_number as "rollNumber",
            al.assigned_at as "assignedAt"
       from campus.invigilator_allocations al
       join public.users inv on inv.id = al.invigilator_id
       join public.users stu on stu.id = al.student_id
       left join campus.org_memberships m on m.org_id = al.org_id and m.user_id = al.student_id
      where al.org_id = $1 and al.assignment_id = $2
      order by inv.full_name nulls last, m.roll_number nulls last`,
    [orgId, assignmentId],
  )).rows);
  res.json({ allocations: rows });
});

const allocationSchema = z.object({
  invigilatorId: uuid,
  studentId: uuid,
});

securityRouter.post('/assignments/:assignmentId/allocations', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const assignmentId = uuid.parse(req.params.assignmentId);
  const body = allocationSchema.parse(req.body);
  await requireAnyPermission(userId, orgId, [...POLICY_WRITE_PERMS]);
  await ensureAssignmentInOrg(userId, orgId, assignmentId);

  const row = await asUser(userId, async (db) => (await db.query(
    `insert into campus.invigilator_allocations (org_id, assignment_id, invigilator_id, student_id)
     values ($1, $2, $3, $4)
     returning id, assignment_id as "assignmentId", invigilator_id as "invigilatorId",
               student_id as "studentId", assigned_at as "assignedAt"`,
    [orgId, assignmentId, body.invigilatorId, body.studentId],
  )).rows[0]);
  res.status(201).json(row);
});

securityRouter.delete('/assignments/:assignmentId/allocations/:allocationId', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const assignmentId = uuid.parse(req.params.assignmentId);
  const allocationId = uuid.parse(req.params.allocationId);
  await requireAnyPermission(userId, orgId, [...POLICY_WRITE_PERMS]);

  const deleted = await asUser(userId, async (db) => (await db.query(
    `delete from campus.invigilator_allocations
      where id = $1 and assignment_id = $2 and org_id = $3
      returning id`,
    [allocationId, assignmentId, orgId],
  )).rows[0]);
  if (!deleted) throw notFound('Allocation not found.');
  res.status(204).send();
});

securityRouter.get('/assignments/:assignmentId/attempts', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const assignmentId = uuid.parse(req.params.assignmentId);
  await requireAnyPermission(userId, orgId, [...STAFF_READ_PERMS]);
  await ensureAssignmentInOrg(userId, orgId, assignmentId);

  const rows = await asSystem(async (db) => (await db.query(
    `select ta.id as "attemptId", ta.user_id as "studentId",
            coalesce(u.full_name, u.email) as "studentName", u.email,
            m.roll_number as "rollNumber", ta.status,
            ta.started_at as "startedAt", ta.submitted_at as "submittedAt",
            ta.paused_at as "pausedAt", ta.violation_count as "violationCount",
            (select count(*)::int from campus.proctor_messages pm where pm.attempt_id = ta.id) as "messageCount",
            (select count(*)::int from campus.invigilator_actions ia where ia.attempt_id = ta.id) as "actionCount",
            (select count(*)::int from campus.incidents inc where inc.attempt_id = ta.id) as "incidentCount"
       from public.test_attempts ta
       join public.users u on u.id = ta.user_id
       left join campus.org_memberships m on m.org_id = ta.org_id and m.user_id = ta.user_id
      where ta.org_id = $1 and ta.assignment_id = $2
      order by ta.started_at desc`,
    [orgId, assignmentId],
  )).rows);
  res.json({ attempts: rows });
});

securityRouter.get('/attempts/:attemptId/actions', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const attemptId = uuid.parse(req.params.attemptId);
  await ensureAttemptInOrg(userId, orgId, attemptId, STAFF_READ_PERMS);

  const rows = await asUser(userId, async (db) => (await db.query(
    `select ia.id, ia.assignment_id as "assignmentId", ia.attempt_id as "attemptId",
            ia.actor_id as "actorId", coalesce(u.full_name, u.email) as "actorName",
            ia.action, ia.message, ia.evidence_ref as "evidenceRef", ia.created_at as "createdAt"
       from campus.invigilator_actions ia
       left join public.users u on u.id = ia.actor_id
      where ia.org_id = $1 and ia.attempt_id = $2
      order by ia.created_at desc`,
    [orgId, attemptId],
  )).rows);
  res.json({ actions: rows });
});

const actionSchema = z.object({
  action: z.enum(INVIGILATOR_ACTIONS),
  message: z.string().trim().max(2000).nullable().optional(),
  evidenceRef: z.string().trim().max(500).nullable().optional(),
});

const DEFAULT_STUDENT_ACTION_MSG: Record<string, string> = {
  warning: 'Invigilator warning: please follow exam rules.',
  pause: 'Your attempt has been paused by an invigilator.',
  resume: 'Your attempt has been resumed by an invigilator.',
  terminate: 'Your attempt was terminated by an invigilator.',
  room_scan_request: 'Invigilator requested a manual room check. Please reply in chat when ready.',
};

securityRouter.post('/attempts/:attemptId/actions', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const attemptId = uuid.parse(req.params.attemptId);
  const body = actionSchema.parse(req.body);
  const attempt = await ensureAttemptInOrg(userId, orgId, attemptId, STAFF_WRITE_PERMS);

  if (body.action === 'terminate') {
    if (attempt.status !== 'in_progress') throw conflict('Only in-progress attempts can be terminated.');
  } else if (body.action === 'pause') {
    if (attempt.status !== 'in_progress') throw conflict('Only in-progress attempts can be paused.');
    await asSystem((db) =>
      db.query(
        `update public.test_attempts
            set paused_at = coalesce(paused_at, now()),
                paused_by = $2
          where id = $1 and org_id = $3 and status = 'in_progress'`,
        [attemptId, userId, orgId],
      ),
    );
  } else if (body.action === 'resume') {
    if (attempt.status !== 'in_progress') throw conflict('Only in-progress attempts can be resumed.');
    await asSystem((db) =>
      db.query(
        `update public.test_attempts
            set expires_at = case
                  when paused_at is not null
                    then expires_at + (least($3::numeric, greatest(0::numeric, extract(epoch from (now() - paused_at)))) * interval '1 second')
                  else expires_at
                end,
                paused_at = null,
                paused_by = null
          where id = $1 and org_id = $2 and status = 'in_progress'`,
        [attemptId, orgId, MAX_RESUME_PAUSE_SECONDS],
      ),
    );
  }

  // Record audit row before terminating so RLS/audit failures never leave an unaudited force submit.
  const created = await asUser(userId, async (db) => {
    const actionRow = (await db.query(
      `insert into campus.invigilator_actions
         (org_id, assignment_id, attempt_id, actor_id, action, message, evidence_ref)
       values ($1, $2, $3, $4, $5, $6, $7)
       returning id, assignment_id as "assignmentId", attempt_id as "attemptId",
                 actor_id as "actorId", action, message, evidence_ref as "evidenceRef",
                 created_at as "createdAt"`,
      [orgId, attempt.assignment_id, attemptId, userId, body.action, body.message ?? null, body.evidenceRef ?? null],
    )).rows[0];
    return { actionRow, escalatedIncidentId: null as string | null };
  });

  if (body.action === 'terminate') {
    try {
      await forceSubmitAttempt(attemptId, {
        orgId,
        actorId: userId,
        reason: body.message ?? 'Terminated by invigilator',
      });
    } catch (err) {
      await asSystem((db) =>
        db.query(
          `insert into campus.invigilator_actions (org_id, assignment_id, attempt_id, actor_id, action, message)
           values ($1, $2, $3, $4, 'note', $5)`,
          [orgId, attempt.assignment_id, attemptId, userId, `Termination did not complete: ${err instanceof Error ? err.message : 'error'}`],
        ),
      ).catch(() => {});
      throw err;
    }
  }

  // Mirror student-facing interventions & escalations (never internal notes).
  await asUser(userId, async (db) => {
    if (body.action in DEFAULT_STUDENT_ACTION_MSG) {
      await db.query(
        `insert into campus.proctor_messages (org_id, assignment_id, attempt_id, sender_id, sender_role, body)
         values ($1, $2, $3, $4, 'invigilator', $5)`,
        [orgId, attempt.assignment_id, attemptId, userId, body.message?.trim() || DEFAULT_STUDENT_ACTION_MSG[body.action]],
      );
    }

    if (body.action === 'escalate') {
      const risk = calculateRiskScore([{ category: 'invigilator_flag', count: 1, detail: body.message ?? undefined }]);
      const inc = (await db.query<{ id: string }>(
        `insert into campus.incidents
           (org_id, incident_code, assignment_id, attempt_id, student_id, category, severity,
            risk_score, confidence, source, evidence, review_status)
         values ($1, '', $2, $3, $4, 'invigilator_flag', $5, $6, $7, 'invigilator', $8::jsonb, 'escalated')
         returning id`,
        [
          orgId,
          attempt.assignment_id,
          attemptId,
          attempt.user_id,
          risk.severity,
          risk.score,
          risk.confidence === 'high' ? 85 : risk.confidence === 'medium' ? 65 : 40,
          JSON.stringify({
            actionId: created.actionRow.id,
            evidenceRef: body.evidenceRef ?? null,
            note: body.message ?? null,
            humanReviewRequired: true,
            disclaimer: INTEGRITY_REVIEW_DISCLAIMER,
          }),
        ],
      )).rows[0];
      created.escalatedIncidentId = inc.id;
      await appendIncidentHistory(db, {
        orgId,
        incidentId: inc.id,
        fromStatus: null,
        toStatus: 'escalated',
        action: 'invigilator_escalated',
        actorId: userId,
        note: body.message ?? 'Escalated by invigilator.',
      });
    }
  });

  res.status(201).json({ action: created.actionRow, escalatedIncidentId: created.escalatedIncidentId });
});

const optionalOrgIdOf = (req: { params: Record<string, string | string[] | undefined> }): string | null => {
  const raw = req.params.orgId;
  return typeof raw === 'string' ? uuid.parse(raw) : null;
};

securityRouter.get('/attempts/:attemptId/messages', async (req, res) => {
  const userId = userOf(req);
  const attemptId = uuid.parse(req.params.attemptId);
  const maybeOrgId = optionalOrgIdOf(req);

  const messages = await asUser(userId, async (db) => {
    const attempt = (await db.query<{ id: string }>(
      maybeOrgId
        ? `select id from public.test_attempts where id = $1 and org_id = $2`
        : `select id from public.test_attempts where id = $1`,
      maybeOrgId ? [attemptId, maybeOrgId] : [attemptId],
    )).rows[0];
    if (!attempt) {
      if (!maybeOrgId) throw notFound('Attempt not found.');
      // RLS hides test_attempts from invigilators in some setups; verify staff perm explicitly.
      let allowed = false;
      for (const p of STAFF_READ_PERMS) {
        if (await hasPermission(db, maybeOrgId, p)) allowed = true;
      }
      if (!allowed) throw forbidden();
    }
    return (await db.query<{
      id: string; assignmentId: string; attemptId: string; senderId: string;
      senderName: string | null; senderRole: string; body: string; createdAt: string;
    }>(
      maybeOrgId
        ? `select pm.id, pm.assignment_id as "assignmentId", pm.attempt_id as "attemptId",
                  pm.sender_id as "senderId", coalesce(u.full_name, u.email) as "senderName",
                  pm.sender_role as "senderRole", pm.body, pm.created_at as "createdAt"
             from campus.proctor_messages pm
             left join public.users u on u.id = pm.sender_id
            where pm.attempt_id = $1 and pm.org_id = $2
            order by pm.created_at asc`
        : `select pm.id, pm.assignment_id as "assignmentId", pm.attempt_id as "attemptId",
                  pm.sender_id as "senderId", coalesce(u.full_name, u.email) as "senderName",
                  pm.sender_role as "senderRole", pm.body, pm.created_at as "createdAt"
             from campus.proctor_messages pm
             left join public.users u on u.id = pm.sender_id
            where pm.attempt_id = $1
            order by pm.created_at asc`,
      maybeOrgId ? [attemptId, maybeOrgId] : [attemptId],
    )).rows;
  });
  // Resolve sender names strictly for messages already returned for this authorized attempt.
  const senderIds = [...new Set(messages.map((m) => m.senderId).filter(Boolean))];
  if (senderIds.length > 0 && messages.some((m) => !m.senderName)) {
    const names = await asSystem(async (db) => (await db.query<{ id: string; full_name: string | null; email: string }>(
      `select id, full_name, email from public.users where id = any($1::uuid[])`,
      [senderIds],
    )).rows);
    const byId = new Map(names.map((n) => [n.id, n.full_name ?? (n.email ? n.email.split('@')[0] : 'Staff')]));
    for (const m of messages) {
      if (!m.senderName) m.senderName = byId.get(m.senderId) ?? (m.senderRole === 'student' ? 'Student' : 'Invigilator');
    }
  }
  res.json({ messages });
});

const messageSchema = z.object({
  body: z.string().trim().min(1).max(2000),
});

securityRouter.post('/attempts/:attemptId/messages', async (req, res) => {
  const userId = userOf(req);
  const attemptId = uuid.parse(req.params.attemptId);
  const { body } = messageSchema.parse(req.body);

  // Determine sender_role strictly on the server from real org permission / attempt ownership.
  const ctx = await asSystem(async (db) => {
    const { rows } = await db.query<{ org_id: string; assignment_id: string; user_id: string }>(
      `select org_id, assignment_id, user_id from public.test_attempts where id = $1 and assignment_id is not null`,
      [attemptId],
    );
    return rows[0] ?? null;
  });
  if (!ctx) throw notFound('Attempt not found.');
  const maybeOrgId = optionalOrgIdOf(req);
  if (maybeOrgId && maybeOrgId !== ctx.org_id) {
    throw notFound('Attempt not found in this college.');
  }

  let senderRole: 'invigilator' | 'student' | null = null;
  if (ctx.user_id === userId) {
    senderRole = 'student';
  } else {
    const isStaff = await asUser(userId, async (db) => {
      for (const p of STAFF_WRITE_PERMS) {
        if (await hasPermission(db, ctx.org_id, p)) return true;
      }
      return false;
    });
    if (isStaff) senderRole = 'invigilator';
  }
  if (!senderRole) throw forbidden('You cannot post messages on this attempt.');

  const created = await asUser(userId, async (db) => (await db.query(
    `insert into campus.proctor_messages (org_id, assignment_id, attempt_id, sender_id, sender_role, body)
     values ($1, $2, $3, $4, $5, $6)
     returning id, assignment_id as "assignmentId", attempt_id as "attemptId",
               sender_id as "senderId", sender_role as "senderRole", body, created_at as "createdAt"`,
    [ctx.org_id, ctx.assignment_id, attemptId, userId, senderRole, body],
  )).rows[0]);

  res.status(201).json(created);
});

// ── 6. Answer Revisions (G7.07) ──────────────────────────────────────────────

const revisionSchema = z.object({
  questionId: uuid,
  contentKind: z.enum(['code', 'written', 'other']).default('written'),
  content: z.string().max(100000),
});

securityRouter.post('/attempts/:attemptId/revisions', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const attemptId = uuid.parse(req.params.attemptId);
  const body = revisionSchema.parse(req.body);

  const attempt = await asUser(userId, async (db) => {
    const { rows } = await db.query<{
      org_id: string;
      user_id: string;
      status: string;
      question_order: { questionIds?: string[] } | null;
    }>(
      `select org_id, user_id, status, question_order from public.test_attempts
        where id = $1 and org_id = $2 and user_id = $3 and assignment_id is not null`,
      [attemptId, orgId, userId],
    );
    return rows[0] ?? null;
  });
  if (!attempt) throw notFound('Attempt not found.');
  if (attempt.status !== 'in_progress') throw conflict('Attempt is no longer in progress.');

  await assertAttemptDevice(userId, attemptId, clientOf(req));

  // Minimal per-attempt+question rate limit.
  const rateKey = `${attemptId}:${body.questionId}`;
  const nowMs = Date.now();
  if (revisionRateMap.size > 20_000) revisionRateMap.clear();
  const lastAt = revisionRateMap.get(rateKey) ?? 0;
  if (nowMs - lastAt < REVISION_MIN_INTERVAL_MS) {
    throw new HttpError(429, 'Revisions are being saved too frequently. Please wait a moment.');
  }
  revisionRateMap.set(rateKey, nowMs);

  const saved = await asSystem(async (db) => {
    const inOrder = Array.isArray(attempt.question_order?.questionIds)
      && attempt.question_order!.questionIds!.includes(body.questionId);
    if (!inOrder) {
      const inSnap = (await db.query<{ ok: boolean }>(
        `select exists (select 1 from public.test_attempt_questions where attempt_id = $1 and question_id = $2) as ok`,
        [attemptId, body.questionId],
      )).rows[0]?.ok === true;
      if (!inSnap) throw badRequest('Question does not belong to this attempt.');
    }

    const counts = (await db.query<{ per_q: number; per_att: number }>(
      `select
         count(*) filter (where question_id = $2)::int as per_q,
         count(*)::int as per_att
       from campus.answer_revisions
       where attempt_id = $1 and org_id = $3`,
      [attemptId, body.questionId, attempt.org_id],
    )).rows[0];
    if ((counts?.per_q ?? 0) >= MAX_REVISIONS_PER_QUESTION || (counts?.per_att ?? 0) >= MAX_REVISIONS_PER_ATTEMPT) {
      throw new HttpError(429, 'Maximum revision snapshot limit reached for this attempt.');
    }

    const prev = (await db.query<{ content_snapshot: string }>(
      `select content_snapshot from campus.answer_revisions
        where attempt_id = $1 and question_id = $2
        order by created_at desc limit 1`,
      [attemptId, body.questionId],
    )).rows[0];
    const diff = summarizeRevisionDiff(prev?.content_snapshot ?? '', body.content);
    const row = (await db.query(
      `insert into campus.answer_revisions
         (org_id, attempt_id, question_id, student_id, content_kind, content_hash,
          char_count, word_count, chars_added, chars_removed, large_insert, content_snapshot)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       returning id, content_hash as "contentHash", char_count as "charCount",
                 word_count as "wordCount", chars_added as "charsAdded",
                 chars_removed as "charsRemoved", large_insert as "largeInsert",
                 created_at as "createdAt"`,
      [
        attempt.org_id,
        attemptId,
        body.questionId,
        attempt.user_id,
        body.contentKind,
        diff.nextHash,
        diff.nextChars,
        diff.nextWords,
        diff.charsAdded,
        diff.charsRemoved,
        diff.largeInsertDetected,
        body.content,
      ],
    )).rows[0];
    return { ...row, diff };
  });

  res.status(201).json(saved);
});

securityRouter.get('/assignments/:assignmentId/revisions', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const assignmentId = uuid.parse(req.params.assignmentId);
  const attemptId = typeof req.query.attemptId === 'string' ? uuid.parse(req.query.attemptId) : null;
  const largeOnly = req.query.largeOnly === 'true';
  await requireAnyPermission(userId, orgId, [...STAFF_READ_PERMS]);
  await ensureAssignmentInOrg(userId, orgId, assignmentId);

  const rows = await asUser(userId, async (db) => {
    const conds = ['r.org_id = $1', 'ta.assignment_id = $2'];
    const params: unknown[] = [orgId, assignmentId];
    if (attemptId) {
      params.push(attemptId);
      conds.push(`r.attempt_id = $${params.length}`);
    }
    if (largeOnly) conds.push('r.large_insert = true');
    return (await db.query(
      `select r.id, r.attempt_id as "attemptId", r.question_id as "questionId",
              r.student_id as "studentId", coalesce(u.full_name, u.email) as "studentName",
              r.content_kind as "contentKind", r.content_hash as "contentHash",
              r.char_count as "charCount", r.word_count as "wordCount",
              r.chars_added as "charsAdded", r.chars_removed as "charsRemoved",
              r.large_insert as "largeInsert",
              octet_length(r.content_snapshot)::int as "contentLength",
              r.created_at as "createdAt"
         from campus.answer_revisions r
         join public.test_attempts ta on ta.id = r.attempt_id and ta.org_id = r.org_id
         join public.users u on u.id = r.student_id
        where ${conds.join(' and ')}
        order by r.created_at desc
        limit 100`,
      params,
    )).rows;
  });

  res.json({ revisions: rows, humanReviewRequired: true, disclaimer: INTEGRITY_REVIEW_DISCLAIMER });
});

securityRouter.get('/assignments/:assignmentId/revisions/:revisionId', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const assignmentId = uuid.parse(req.params.assignmentId);
  const revisionId = uuid.parse(req.params.revisionId);
  await requireAnyPermission(userId, orgId, [...STAFF_READ_PERMS]);
  await ensureAssignmentInOrg(userId, orgId, assignmentId);

  const row = await asUser(userId, async (db) => (await db.query(
    `select r.id, r.attempt_id as "attemptId", r.question_id as "questionId",
            r.student_id as "studentId", coalesce(u.full_name, u.email) as "studentName",
            r.content_kind as "contentKind", r.content_hash as "contentHash",
            r.char_count as "charCount", r.word_count as "wordCount",
            r.chars_added as "charsAdded", r.chars_removed as "charsRemoved",
            r.large_insert as "largeInsert", r.content_snapshot as "contentSnapshot",
            r.created_at as "createdAt"
       from campus.answer_revisions r
       join public.test_attempts ta on ta.id = r.attempt_id and ta.org_id = r.org_id
       join public.users u on u.id = r.student_id
      where r.id = $1 and r.org_id = $2 and ta.assignment_id = $3`,
    [revisionId, orgId, assignmentId],
  )).rows[0]);
  if (!row) throw notFound('Revision not found.');
  res.json({ revision: row, humanReviewRequired: true, disclaimer: INTEGRITY_REVIEW_DISCLAIMER });
});

// ── 7. Internal Similarity Jobs & Findings (G6.*, G7.*) ──────────────────────

const runSimilaritySchema = z.object({
  compareScope: z.enum(['within_assignment', 'cross_batch', 'historical']).default('within_assignment'),
  kind: z.enum(['code', 'written', 'answers']).default('code'),
  threshold: z.number().min(40).max(100).optional(),
});

interface AttemptWithAnswers {
  id: string;
  assignment_id: string;
  batch_id: string | null;
  user_id: string;
  started_at: string;
  submitted_at: string | null;
  answers: Array<{
    question_id: string;
    code?: string | null;
    text_value?: string | null;
    nat_value?: string | number | null;
    selected_options?: string[] | null;
  }> | null;
}

securityRouter.post('/assignments/:assignmentId/similarity/run', requireOrgModule('integrity'), async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const assignmentId = uuid.parse(req.params.assignmentId);
  const body = runSimilaritySchema.parse(req.body ?? {});
  await requireAnyPermission(userId, orgId, [...SIMILARITY_RUN_PERMS]);
  const assignment = await ensureAssignmentInOrg(userId, orgId, assignmentId);

  const job = await asUser(userId, async (db) => (await db.query<{ id: string }>(
    `insert into campus.similarity_jobs (org_id, assignment_id, compare_scope, kind, status, requested_by)
     values ($1, $2, $3, $4, 'running', $5)
     returning id`,
    [orgId, assignmentId, body.compareScope, body.kind, userId],
  )).rows[0]);

  try {
    const result = await asSystem(async (db) => {
      let attempts: AttemptWithAnswers[];
      if (body.compareScope === 'within_assignment') {
        attempts = (await db.query<AttemptWithAnswers>(
          `select ta.id, ta.assignment_id, a.batch_id, ta.user_id, ta.started_at, ta.submitted_at, ta.answers
             from public.test_attempts ta
             join campus.assignments a on a.id = ta.assignment_id and a.org_id = ta.org_id
            where ta.org_id = $1 and ta.assignment_id = $2
            order by ta.submitted_at desc nulls last, ta.started_at desc
            limit 300`,
          [orgId, assignmentId],
        )).rows;
      } else if (body.compareScope === 'cross_batch' && assignment.test_id) {
        attempts = (await db.query<AttemptWithAnswers>(
          `select ta.id, ta.assignment_id, a.batch_id, ta.user_id, ta.started_at, ta.submitted_at, ta.answers
             from public.test_attempts ta
             join campus.assignments a on a.id = ta.assignment_id and a.org_id = ta.org_id
            where ta.org_id = $1 and a.test_id = $2
            order by ta.submitted_at desc nulls last, ta.started_at desc
            limit 300`,
          [orgId, assignment.test_id],
        )).rows;
      } else {
        attempts = (await db.query<AttemptWithAnswers>(
          `select ta.id, ta.assignment_id, a.batch_id, ta.user_id, ta.started_at, ta.submitted_at, ta.answers
             from public.test_attempts ta
             join campus.assignments a on a.id = ta.assignment_id and a.org_id = ta.org_id
            where ta.org_id = $1
            order by ta.submitted_at desc nulls last, ta.started_at desc
            limit 300`,
          [orgId],
        )).rows;
      }

      const targetAttemptIds = new Set(
        attempts.filter((a) => a.assignment_id === assignmentId).map((a) => a.id),
      );
      const attemptIds = attempts.map((a) => a.id);
      const qIds = [...new Set(attempts.flatMap((a) => (a.answers ?? []).map((x) => x.question_id)))]
        .slice(0, MAX_SIMILARITY_QUESTIONS);

      type SimQMeta = {
        question_type: string;
        starter_code: Record<string, string> | null;
        correct_options: string[] | null;
        nat_answer: number | null;
        nat_tolerance: number | null;
        marks: number | null;
        negative_marks: number | null;
        text_answers: string[] | null;
        judge_config: { caseSensitive?: boolean } | null;
      };
      const snapMap = new Map<string, SimQMeta>();
      const fallbackQ = new Map<string, SimQMeta>();

      if (attemptIds.length > 0 && qIds.length > 0) {
        const snaps = (await db.query<SimQMeta & { attempt_id: string; question_id: string }>(
          `select attempt_id, question_id, question_type, starter_code, correct_options,
                  nat_answer, nat_tolerance, marks, negative_marks, text_answers, judge_config
             from public.test_attempt_questions
            where attempt_id = any($1::uuid[]) and question_id = any($2::uuid[])`,
          [attemptIds, qIds],
        )).rows;
        for (const s of snaps) {
          snapMap.set(`${s.attempt_id}:${s.question_id}`, s);
          if (!fallbackQ.has(s.question_id)) fallbackQ.set(s.question_id, s);
        }

        const missingQIds = qIds.filter((id) => !fallbackQ.has(id));
        if (missingQIds.length > 0) {
          const live = (await db.query<SimQMeta & { id: string }>(
            `select id, question_type, starter_code, correct_options,
                    nat_answer, nat_tolerance, marks, negative_marks, text_answers, judge_config
               from public.testseries_questions
              where id = any($1::uuid[]) and owner_org_id = $2`,
            [missingQIds, orgId],
          )).rows;
          for (const q of live) fallbackQ.set(q.id, q);
        }
      }

      let pairsFlagged = 0;
      const duplicateHashes: ReturnType<typeof findDuplicateContentHashes> = [];
      let wrongAnswerClusters: ReturnType<typeof detectWrongAnswerClusters> = [];
      let timingClusters: ReturnType<typeof detectTimingClusters> = [];

      if (body.kind === 'code') {
        for (const qId of qIds) {
          const items = attempts.flatMap((att) => {
            const ans = (att.answers ?? []).find((x) => x.question_id === qId);
            if (!ans?.code || ans.code.trim().length === 0) return [];
            const meta = snapMap.get(`${att.id}:${qId}`) ?? fallbackQ.get(qId);
            if (meta && meta.question_type !== 'coding') return [];
            const starter = meta?.starter_code ? Object.values(meta.starter_code).join('\n').slice(0, MAX_SIMILARITY_CHARS) : null;
            return [{
              id: `${att.id}:${qId}`,
              attemptId: att.id,
              studentId: att.user_id,
              assignmentId: att.assignment_id,
              batchId: att.batch_id,
              content: ans.code.slice(0, MAX_SIMILARITY_CHARS),
              starterCode: starter,
              submittedAt: att.submitted_at,
            }];
          });
          if (items.length < 2) continue;

          duplicateHashes.push(...findDuplicateContentHashes(items));
          const pairs = findSimilarCodePairs(items, { threshold: body.threshold ?? 70, minTokens: 20, minFingerprints: 4 })
            .filter((p) => p.attemptA && p.attemptB && (targetAttemptIds.has(p.attemptA) || targetAttemptIds.has(p.attemptB)))
            .sort((a, b) => b.score - a.score)
            .slice(0, MAX_SIMILARITY_PAIRS_PER_Q);
          pairsFlagged += await batchInsertSimilarityPairs(
            db,
            pairs.map((p) => ({
              orgId,
              jobId: job.id,
              assignmentId,
              attemptA: p.attemptA!,
              attemptB: p.attemptB!,
              questionId: qId,
              kind: 'code' as const,
              score: p.score,
              sharedFragments: p.sharedFragments,
              timingDeltaSeconds: p.timingDeltaSeconds,
            })),
          );
        }
      } else if (body.kind === 'written') {
        for (const qId of qIds) {
          const items = attempts.flatMap((att) => {
            const ans = (att.answers ?? []).find((x) => x.question_id === qId);
            if (!ans?.text_value || ans.text_value.trim().length === 0) return [];
            return [{
              id: `${att.id}:${qId}`,
              attemptId: att.id,
              studentId: att.user_id,
              assignmentId: att.assignment_id,
              batchId: att.batch_id,
              content: ans.text_value.slice(0, MAX_SIMILARITY_CHARS),
              submittedAt: att.submitted_at,
            }];
          });
          if (items.length < 2) continue;

          duplicateHashes.push(...findDuplicateContentHashes(items));
          const pairs = findSimilarWrittenPairs(items, { threshold: body.threshold ?? 65, minWords: 15, minShingles: 4 })
            .filter((p) => p.attemptA && p.attemptB && (targetAttemptIds.has(p.attemptA) || targetAttemptIds.has(p.attemptB)))
            .sort((a, b) => b.score - a.score)
            .slice(0, MAX_SIMILARITY_PAIRS_PER_Q);
          pairsFlagged += await batchInsertSimilarityPairs(
            db,
            pairs.map((p) => ({
              orgId,
              jobId: job.id,
              assignmentId,
              attemptA: p.attemptA!,
              attemptB: p.attemptB!,
              questionId: qId,
              kind: 'written' as const,
              score: p.score,
              sharedFragments: p.sharedFragments,
              timingDeltaSeconds: p.timingDeltaSeconds,
            })),
          );
        }
      } else {
        const qIdSet = new Set(qIds);
        const wrongSubs: WrongAnswerSubmission[] = [];
        for (const att of attempts) {
          for (const ans of att.answers ?? []) {
            if (!qIdSet.has(ans.question_id)) continue;
            const meta = snapMap.get(`${att.id}:${ans.question_id}`) ?? fallbackQ.get(ans.question_id);
            if (!meta) continue;
            if (meta.question_type === 'coding' || meta.question_type === 'descriptive') continue;
            const scoringQ: ScoringQuestion = {
              id: ans.question_id,
              question_type: meta.question_type as QuestionType,
              correct_options: meta.correct_options,
              nat_answer: meta.nat_answer !== null && meta.nat_answer !== undefined ? Number(meta.nat_answer) : null,
              nat_tolerance: Number(meta.nat_tolerance ?? 0),
              marks: Number(meta.marks ?? 1),
              negative_marks: Number(meta.negative_marks ?? 0),
              text_answers: meta.text_answers,
              case_sensitive: meta.judge_config?.caseSensitive === true,
            };
            const answerState: AnswerState = {
              question_id: ans.question_id,
              status: 'answered',
              selected_options: Array.isArray(ans.selected_options) ? ans.selected_options.map(String) : null,
              nat_value: ans.nat_value !== null && ans.nat_value !== undefined && Number.isFinite(Number(ans.nat_value)) ? Number(ans.nat_value) : null,
              text_value: ans.text_value ?? null,
            };
            const scored = scoreQuestion(scoringQ, answerState);
            if (scored.isCorrect === null) continue;
            const selected = Array.isArray(ans.selected_options) ? ans.selected_options.map(String) : null;
            const answerText = ans.text_value ?? (ans.nat_value !== null && ans.nat_value !== undefined ? String(ans.nat_value) : null);
            wrongSubs.push({
              attemptId: att.id,
              studentId: att.user_id,
              questionId: ans.question_id,
              selectedOptions: selected,
              answerText,
              isCorrect: scored.isCorrect,
              submittedAt: att.submitted_at,
            });
          }
        }

        wrongAnswerClusters = detectWrongAnswerClusters(wrongSubs);
        const answerPairRows: Parameters<typeof batchInsertSimilarityPairs>[1] = [];
        for (const cluster of wrongAnswerClusters) {
          let perQ = 0;
          for (let i = 0; i < cluster.students.length && perQ < MAX_SIMILARITY_PAIRS_PER_Q; i++) {
            for (let j = i + 1; j < cluster.students.length && perQ < MAX_SIMILARITY_PAIRS_PER_Q; j++) {
              const a = cluster.students[i];
              const b = cluster.students[j];
              if (a.attemptId === b.attemptId) continue;
              if (!targetAttemptIds.has(a.attemptId) && !targetAttemptIds.has(b.attemptId)) continue;
              answerPairRows.push({
                orgId,
                jobId: job.id,
                assignmentId,
                attemptA: a.attemptId,
                attemptB: b.attemptId,
                questionId: cluster.questionId,
                kind: 'answers',
                score: Math.round(cluster.rarityScore * 10000) / 100,
                sharedFragments: [{
                  type: 'identical_unusual_wrong_answer',
                  answer: cluster.displayAnswer,
                  cohortShare: cluster.cohortShare,
                  cohortSize: cluster.cohortSize,
                }],
                timingDeltaSeconds: null,
              });
              perQ++;
            }
          }
        }
        pairsFlagged += await batchInsertSimilarityPairs(db, answerPairRows);

        timingClusters = detectTimingClusters(
          attempts
            .filter((a) => Boolean(a.submitted_at))
            .map((a) => ({ attemptId: a.id, studentId: a.user_id, submittedAt: a.submitted_at! })),
          { deadlineIso: assignment.closes_at },
        );
      }

      const completedJob = (await db.query(
        `update campus.similarity_jobs
            set status = 'completed', pairs_flagged = $2, completed_at = now()
          where id = $1
          returning id, assignment_id as "assignmentId", compare_scope as "compareScope",
                    kind, status, pairs_flagged as "pairsFlagged", created_at as "createdAt",
                    completed_at as "completedAt"`,
        [job.id, pairsFlagged],
      )).rows[0];

      return {
        job: completedJob,
        pairsFlagged,
        duplicateHashes: duplicateHashes.slice(0, 25),
        wrongAnswerClusters: wrongAnswerClusters.slice(0, 25),
        timingClusters: timingClusters.slice(0, 25),
      };
    });

    res.status(201).json({
      ...result,
      humanReviewRequired: true,
      disclaimer: INTEGRITY_REVIEW_DISCLAIMER,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message.slice(0, 1900) : 'Similarity analysis failed.';
    await asSystem((db) =>
      db.query(
        `update campus.similarity_jobs set status = 'failed', last_error = $2, completed_at = now() where id = $1`,
        [job.id, message],
      ),
    );
    throw err;
  }
});

securityRouter.get('/assignments/:assignmentId/similarity/jobs', requireOrgModule('integrity'), async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const assignmentId = uuid.parse(req.params.assignmentId);
  await requireAnyPermission(userId, orgId, [...STAFF_READ_PERMS]);
  await ensureAssignmentInOrg(userId, orgId, assignmentId);

  const jobs = await asUser(userId, async (db) => (await db.query(
    `select j.id, j.assignment_id as "assignmentId", j.compare_scope as "compareScope",
            j.kind, j.status, j.pairs_flagged as "pairsFlagged", j.last_error as "lastError",
            j.requested_by as "requestedBy", coalesce(u.full_name, u.email) as "requestedByName",
            j.created_at as "createdAt", j.completed_at as "completedAt"
       from campus.similarity_jobs j
       left join public.users u on u.id = j.requested_by
      where j.org_id = $1 and j.assignment_id = $2
      order by j.created_at desc
      limit 50`,
    [orgId, assignmentId],
  )).rows);
  res.json({ jobs, humanReviewRequired: true, disclaimer: INTEGRITY_REVIEW_DISCLAIMER });
});

securityRouter.get('/assignments/:assignmentId/similarity/pairs', requireOrgModule('integrity'), async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const assignmentId = uuid.parse(req.params.assignmentId);
  const kind = typeof req.query.kind === 'string' ? z.enum(['code', 'written', 'answers']).parse(req.query.kind) : null;
  const reviewStatus = typeof req.query.reviewStatus === 'string' ? z.enum(['pending', 'dismissed', 'escalated']).parse(req.query.reviewStatus) : null;
  await requireAnyPermission(userId, orgId, [...STAFF_READ_PERMS]);
  await ensureAssignmentInOrg(userId, orgId, assignmentId);

  const pairs = await asSystem(async (db) => {
    const conds = ['sp.org_id = $1', 'sp.assignment_id = $2'];
    const params: unknown[] = [orgId, assignmentId];
    if (kind) {
      params.push(kind);
      conds.push(`sp.kind = $${params.length}`);
    }
    if (reviewStatus) {
      params.push(reviewStatus);
      conds.push(`sp.review_status = $${params.length}`);
    }
    return (await db.query(
      `select sp.id, sp.job_id as "jobId", sp.assignment_id as "assignmentId",
              sp.attempt_a as "attemptA", sp.attempt_b as "attemptB",
              sp.question_id as "questionId", left(coalesce(q.body, ''), 120) as "questionTitle",
              sp.kind, sp.score::float as score, sp.shared_fragments as "sharedFragments",
              sp.timing_delta_seconds as "timingDeltaSeconds",
              sp.review_status as "reviewStatus", sp.reviewer_note as "reviewerNote",
              sp.created_at as "createdAt",
              ta.user_id as "studentAId", coalesce(ua.full_name, ua.email) as "studentAName",
              ma.roll_number as "studentARoll", ba.name as "batchAName",
              tb.user_id as "studentBId", coalesce(ub.full_name, ub.email) as "studentBName",
              mb.roll_number as "studentBRoll", bb.name as "batchBName"
         from campus.similarity_pairs sp
         join public.test_attempts ta on ta.id = sp.attempt_a and ta.org_id = sp.org_id
         join public.test_attempts tb on tb.id = sp.attempt_b and tb.org_id = sp.org_id
         join public.users ua on ua.id = ta.user_id
         join public.users ub on ub.id = tb.user_id
         left join campus.org_memberships ma on ma.org_id = sp.org_id and ma.user_id = ta.user_id
         left join campus.org_memberships mb on mb.org_id = sp.org_id and mb.user_id = tb.user_id
         left join campus.assignments aa on aa.id = ta.assignment_id
         left join campus.assignments ab on ab.id = tb.assignment_id
         left join campus.batches ba on ba.id = aa.batch_id
         left join campus.batches bb on bb.id = ab.batch_id
         left join public.testseries_questions q on q.id = sp.question_id
        where ${conds.join(' and ')}
        order by sp.score desc, sp.created_at desc
        limit 100`,
      params,
    )).rows;
  });

  res.json({ pairs, humanReviewRequired: true, disclaimer: INTEGRITY_REVIEW_DISCLAIMER });
});

const reviewPairSchema = z.object({
  reviewStatus: z.enum(['pending', 'dismissed', 'escalated']),
  reviewerNote: z.string().trim().max(2000).optional(),
  createIncident: z.boolean().default(true),
});

securityRouter.patch('/similarity/pairs/:pairId/review', requireOrgModule('integrity'), async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const pairId = uuid.parse(req.params.pairId);
  const body = reviewPairSchema.parse(req.body);
  await requireAnyPermission(userId, orgId, [...STAFF_WRITE_PERMS]);

  const updated = await asUser(userId, async (db) => {
    const pair = (await db.query<{
      id: string;
      assignment_id: string;
      attempt_a: string;
      attempt_b: string;
      question_id: string | null;
      kind: string;
      score: string;
      timing_delta_seconds: number | null;
    }>(
      `update campus.similarity_pairs
          set review_status = $3,
              reviewer_note = coalesce($4, reviewer_note)
        where id = $1 and org_id = $2
        returning id, assignment_id, attempt_a, attempt_b, question_id, kind, score, timing_delta_seconds`,
      [pairId, orgId, body.reviewStatus, body.reviewerNote ?? null],
    )).rows[0];
    if (!pair) throw notFound('Similarity pair not found.');

    let incidentId: string | null = null;
    if (body.reviewStatus === 'escalated' && body.createIncident) {
      const stu = (await asSystem((sys) =>
        sys.query<{ user_id: string }>(`select user_id from public.test_attempts where id = $1 and org_id = $2`, [pair.attempt_a, orgId]),
      )).rows[0];
      if (stu) {
        const category = pair.kind === 'code' ? 'code_similarity' : pair.kind === 'written' ? 'written_similarity' : 'wrong_answer_cluster';
        const risk = calculateRiskScore([{ category, count: 1, strength: Number(pair.score) / 100 }]);
        const inc = (await db.query<{ id: string }>(
          `insert into campus.incidents
             (org_id, incident_code, assignment_id, attempt_id, student_id, category, severity,
              risk_score, confidence, source, evidence, review_status)
           values ($1, '', $2, $3, $4, $5, $6, $7, $8, 'similarity', $9::jsonb, 'under_review')
           returning id`,
          [
            orgId,
            pair.assignment_id,
            pair.attempt_a,
            stu.user_id,
            category,
            risk.severity,
            risk.score,
            risk.confidence === 'high' ? 85 : risk.confidence === 'medium' ? 65 : 40,
            JSON.stringify({
              similarityPairId: pair.id,
              comparedAttemptId: pair.attempt_b,
              questionId: pair.question_id,
              score: Number(pair.score),
              timingDeltaSeconds: pair.timing_delta_seconds,
              reviewerNote: body.reviewerNote ?? null,
              humanReviewRequired: true,
              disclaimer: INTEGRITY_REVIEW_DISCLAIMER,
            }),
          ],
        )).rows[0];
        incidentId = inc.id;
        await appendIncidentHistory(db, {
          orgId,
          incidentId: inc.id,
          fromStatus: null,
          toStatus: 'under_review',
          action: 'escalated_from_similarity',
          actorId: userId,
          note: body.reviewerNote ?? `Escalated ${pair.kind} similarity pair (${pair.score}%).`,
        });
      }
    }

    return {
      pairId: pair.id,
      reviewStatus: body.reviewStatus,
      reviewerNote: body.reviewerNote ?? null,
      incidentId,
      humanReviewRequired: true,
      disclaimer: INTEGRITY_REVIEW_DISCLAIMER,
    };
  });

  res.json(updated);
});
