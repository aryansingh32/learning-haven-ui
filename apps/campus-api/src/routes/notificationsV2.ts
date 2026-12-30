import { Request, Router } from 'express';
import { z } from 'zod';
import { userOf } from '../auth';
import { asSystem, asUser, Db } from '../db';
import { env } from '../env';
import { badRequest, conflict, forbidden, HttpError, notFound } from '../errors';
import { logger } from '../logger';
import { hasPermission } from '../permissions';

export const AUDIENCE_TYPES = ['all', 'batch', 'department', 'staff', 'students'] as const;
export type AudienceType = (typeof AUDIENCE_TYPES)[number];

export const CHANNELS = ['in_app', 'email'] as const;
export type NotificationChannel = (typeof CHANNELS)[number];

export const EVENT_KINDS = [
  'announcement',
  'exam_reminder',
  'faculty_reminder',
  'schedule_change',
  'admit_card',
  'exam_start',
  'submission_receipt',
  'result_published',
  'reeval_deadline',
  'drive_announcement',
  'bulk_broadcast',
] as const;
export type NotificationEventKind = (typeof EVENT_KINDS)[number];

export const JOB_STATUSES = [
  'scheduled',
  'queued',
  'sending',
  'sent',
  'failed',
  'skipped_unconfigured',
  'skipped_preference',
] as const;
export type NotificationJobStatus = (typeof JOB_STATUSES)[number];

type LegacyNotificationKind =
  | 'test_assigned'
  | 'test_closing'
  | 'result_released'
  | 'feedback'
  | 'course_assigned'
  | 'course_due'
  | 'drive_announced'
  | 'drive_update'
  | 'job_alert'
  | 'announcement'
  | 'community_reply'
  | 'team_request'
  | 'team_update';

const EVENT_TO_LEGACY_KIND: Record<NotificationEventKind, LegacyNotificationKind> = {
  announcement: 'announcement',
  bulk_broadcast: 'announcement',
  exam_reminder: 'test_closing',
  faculty_reminder: 'announcement',
  schedule_change: 'test_assigned',
  admit_card: 'test_assigned',
  exam_start: 'test_assigned',
  submission_receipt: 'feedback',
  result_published: 'result_released',
  reeval_deadline: 'result_released',
  drive_announcement: 'drive_announced',
};

const RESEND_ENDPOINT = 'https://api.resend.com/emails';
const UNCONFIGURED_REASON = 'RESEND_API_KEY is not configured; email delivery skipped honestly.';

const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function escapeHtml(input: string): string {
  return String(input).replace(/[&<>"']/g, (ch) => HTML_ESCAPES[ch] ?? ch);
}

export function computeBackoffSeconds(attempts: number, baseSeconds = 30, maxSeconds = 3600): number {
  const safeBase = Math.max(1, Math.floor(baseSeconds));
  const safeMax = Math.max(safeBase, Math.floor(maxSeconds));
  const exponent = Math.max(0, Math.min(20, Math.floor(attempts) - 1));
  return Math.min(safeMax, safeBase * Math.pow(2, exponent));
}

function sanitizeErrorMessage(raw: unknown, secret?: string): string {
  let msg = raw instanceof Error ? raw.message : String(raw ?? 'Email delivery failed');
  if (secret && secret.length > 0) msg = msg.split(secret).join('[REDACTED]');
  msg = msg.replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]');
  msg = msg.replace(/\bre_[A-Za-z0-9_-]{8,}\b/g, 're_[REDACTED]');
  return msg.slice(0, 500);
}

const MAX_BROADCAST_RECIPIENTS = 5_000;
const MAX_EMAILS_PER_DAY_PER_ORG = 10_000;
const BROADCAST_COOLDOWN_MS = 10_000;
const ORG_WIDE_AUDIENCES = new Set<string>(['all', 'staff', 'students']);
const SENSITIVE_EVENT_KINDS = new Set<NotificationEventKind>([
  'result_published',
  'admit_card',
  'drive_announcement',
]);
const PERMANENT_RESEND_STATUSES = new Set([400, 401, 403, 422]);
const broadcastRateMap = new Map<string, number>();

function isSafeRelativeLink(link: string): boolean {
  return (
    link.startsWith('/') &&
    !link.startsWith('//') &&
    !link.startsWith('/\\') &&
    !link.includes('\\') &&
    !/[\r\n]/.test(link) &&
    link.length <= 300
  );
}

function renderEmailHtml(subject: string, body: string, link?: string | null, appUrl = env.APP_URL): string {
  const safeSubject = escapeHtml(subject);
  const safeBody = escapeHtml(body).replace(/\r?\n/g, '<br/>');
  const validLink = typeof link === 'string' && isSafeRelativeLink(link) ? `${appUrl.replace(/\/+$/, '')}${link}` : null;
  const linkBlock = validLink
    ? `<p style="margin:20px 0 0"><a href="${escapeHtml(validLink)}" style="display:inline-block;padding:10px 18px;border-radius:6px;background:#1d4ed8;color:#ffffff;text-decoration:none;font-weight:600">Open in Forge Campus</a></p>`
    : '';
  return (
    `<div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;max-width:600px;margin:0 auto;padding:24px;color:#111827">` +
    `<h2 style="margin:0 0 12px;font-size:18px;line-height:1.4">${safeSubject}</h2>` +
    `<div style="font-size:14px;line-height:1.6;color:#374151">${safeBody}</div>` +
    linkBlock +
    `<hr style="margin:28px 0 16px;border:none;border-top:1px solid #e5e7eb"/>` +
    `<p style="margin:0;font-size:12px;color:#6b7280">Manage preferences in Forge Campus &rarr; Notifications &rarr; Preferences.</p>` +
    `</div>`
  );
}

const uuidSchema = z.string().uuid();
const safeLinkSchema = z
  .string()
  .trim()
  .max(300)
  .refine(isSafeRelativeLink, 'Link must be a relative path starting with / (not // or /\\).');

function parseOrgId(req: Request): string {
  const parsed = uuidSchema.safeParse(req.params.orgId);
  if (!parsed.success) throw badRequest('Invalid college identifier.');
  return parsed.data;
}

function parseUuid(value: unknown, label: string): string {
  const parsed = uuidSchema.safeParse(value);
  if (!parsed.success) throw badRequest(`Invalid ${label}.`);
  return parsed.data;
}

async function requireOrgMember(userId: string, orgId: string): Promise<void> {
  const ok = await asUser(userId, async (db) => {
    const r = await db.query<{ ok: boolean }>(`select campus.is_org_member($1) as ok`, [orgId]);
    return Boolean(r.rows[0]?.ok);
  });
  if (!ok) throw forbidden('You are not an active member of this college.');
}

async function requireNotificationManager(userId: string, orgId: string): Promise<void> {
  const ok = await asUser(userId, async (db) => {
    const r = await db.query<{ ok: boolean }>(`select campus.can_manage_notifications($1) as ok`, [orgId]);
    return Boolean(r.rows[0]?.ok);
  });
  if (!ok) throw forbidden('You do not have permission to manage notifications or announcements.');
}

async function canManageAllAnnouncements(userId: string, orgId: string): Promise<boolean> {
  return asUser(userId, async (db) => {
    const [orgManage, membersManage] = await Promise.all([
      hasPermission(db, orgId, 'org.manage'),
      hasPermission(db, orgId, 'members.manage'),
    ]);
    return orgManage || membersManage;
  });
}

function emailConfig(overrideKey?: string) {
  const key = (overrideKey !== undefined ? overrideKey : env.RESEND_API_KEY)?.trim() || undefined;
  return {
    resendApiKey: key,
    emailConfigured: Boolean(key),
    emailProvider: key ? ('resend' as const) : ('unconfigured' as const),
    mode: key ? ('email_and_in_app' as const) : ('in_app_only' as const),
    fromEmail: key ? env.RESEND_FROM_EMAIL : null,
  };
}

export interface EnqueueExamEventInput {
  recipientUserIds: string[];
  subject: string;
  body: string;
  link?: string | null;
  templateData?: Record<string, unknown>;
  channels?: NotificationChannel[];
  scheduledFor?: Date | string | null;
  createdBy?: string | null;
  dedupePrefix?: string | null;
  /** Override RESEND_API_KEY check in unit tests. */
  resendApiKey?: string;
}

export interface EnqueueResult {
  totalRecipients: number;
  inAppSent: number;
  inAppScheduled: number;
  emailQueued: number;
  emailScheduled: number;
  skippedPreference: number;
  skippedUnconfigured: number;
  emailConfigured: boolean;
  jobIds: string[];
}

/**
 * Reusable helper for W11-W14 exam/campus lifecycle events:
 *   exam_reminder, faculty_reminder, schedule_change, admit_card, exam_start,
 *   submission_receipt, result_published, reeval_deadline, drive_announcement,
 *   announcement, bulk_broadcast.
 *
 * Inserts real campus.notification_jobs + public.notifications rows while
 * honoring campus.notification_preferences and RESEND_API_KEY honestly.
 */
export async function enqueueExamEventNotification(
  db: Db,
  orgId: string,
  eventKind: NotificationEventKind,
  input: EnqueueExamEventInput
): Promise<EnqueueResult> {
  const uniqueIds = [...new Set(input.recipientUserIds.filter((id) => uuidSchema.safeParse(id).success))];
  const channels = [...new Set(input.channels?.length ? input.channels : (['in_app', 'email'] as NotificationChannel[]))];
  const cfg = emailConfig(input.resendApiKey);
  const now = new Date();
  const scheduledDate = input.scheduledFor ? new Date(input.scheduledFor) : now;
  const effectiveScheduled = Number.isNaN(scheduledDate.getTime()) ? now : scheduledDate;
  const isFuture = effectiveScheduled.getTime() > now.getTime() + 1_000;
  const scheduledIso = effectiveScheduled.toISOString();

  if (uniqueIds.length === 0) {
    return {
      totalRecipients: 0,
      inAppSent: 0,
      inAppScheduled: 0,
      emailQueued: 0,
      emailScheduled: 0,
      skippedPreference: 0,
      skippedUnconfigured: 0,
      emailConfigured: cfg.emailConfigured,
      jobIds: [],
    };
  }

  const recipients = (
    await db.query<{
      user_id: string;
      email: string;
      email_enabled: boolean | null;
      in_app_enabled: boolean | null;
      muted_categories: string[] | null;
    }>(
      `select u.id as user_id,
              u.email,
              p.email_enabled,
              p.in_app_enabled,
              p.muted_categories
         from public.users u
         left join campus.notification_preferences p
           on p.org_id = $1 and p.user_id = u.id
        where u.id = any($2::uuid[])`,
      [orgId, uniqueIds]
    )
  ).rows;

  const subject = input.subject.trim().slice(0, 240);
  const titleForInbox = subject.slice(0, 200);
  const body = input.body.slice(0, 20000);
  const bodyForInbox = body.slice(0, 1000) || null;
  const safeLink = input.link && isSafeRelativeLink(input.link) ? input.link : null;
  const templateData = {
    ...(input.templateData ?? {}),
    ...(safeLink ? { link: safeLink } : {}),
  };
  const legacyKind = EVENT_TO_LEGACY_KIND[eventKind];

  // Collect batched rows for single multi-row INSERTs via unnest.
  const jobChannels: string[] = [];
  const jobEventKinds: string[] = [];
  const jobRecipientIds: string[] = [];
  const jobRecipientEmails: string[] = [];
  const jobSubjects: string[] = [];
  const jobBodies: string[] = [];
  const jobTemplateData: string[] = [];
  const jobScheduledFor: string[] = [];
  const jobStatuses: string[] = [];
  const jobAttempts: number[] = [];
  const jobLastErrors: Array<string | null> = [];
  const jobCreatedBy: Array<string | null> = [];
  const jobSentAt: Array<string | null> = [];
  const inAppPendingIdx: Array<{ recipientId: string; dedupeKey: string }> = [];

  let inAppSent = 0;
  let inAppScheduled = 0;
  let emailQueued = 0;
  let emailScheduled = 0;
  let skippedPreference = 0;
  let skippedUnconfigured = 0;

  for (const r of recipients) {
    const muted = Array.isArray(r.muted_categories) && r.muted_categories.includes(eventKind);

    for (const channel of channels) {
      let status: NotificationJobStatus;
      let lastError: string | null = null;
      let sentAt: string | null = null;
      let attempts = 0;

      if (muted) {
        status = 'skipped_preference';
        lastError = `Muted category preference: ${eventKind}.`;
      } else if (channel === 'in_app') {
        if (r.in_app_enabled === false) {
          status = 'skipped_preference';
          lastError = 'Recipient disabled in-app notifications.';
        } else if (isFuture) {
          status = 'scheduled';
        } else {
          status = 'sent';
          sentAt = now.toISOString();
          attempts = 1;
        }
      } else {
        if (r.email_enabled === false) {
          status = 'skipped_preference';
          lastError = 'Recipient disabled email notifications.';
        } else if (isFuture) {
          status = 'scheduled';
        } else if (!cfg.emailConfigured) {
          status = 'skipped_unconfigured';
          lastError = UNCONFIGURED_REASON;
        } else {
          status = 'queued';
        }
      }

      jobChannels.push(channel);
      jobEventKinds.push(eventKind);
      jobRecipientIds.push(r.user_id);
      jobRecipientEmails.push(r.email);
      jobSubjects.push(subject);
      jobBodies.push(body);
      jobTemplateData.push(JSON.stringify(templateData));
      jobScheduledFor.push(scheduledIso);
      jobStatuses.push(status);
      jobAttempts.push(attempts);
      jobLastErrors.push(lastError);
      jobCreatedBy.push(input.createdBy ?? null);
      jobSentAt.push(sentAt);

      if (status === 'sent' && channel === 'in_app') {
        inAppPendingIdx.push({
          recipientId: r.user_id,
          dedupeKey: input.dedupePrefix ? `${input.dedupePrefix}:${r.user_id}`.slice(0, 200) : '',
        });
        inAppSent++;
      } else if (status === 'scheduled' && channel === 'in_app') {
        inAppScheduled++;
      } else if (status === 'queued' && channel === 'email') {
        emailQueued++;
      } else if (status === 'scheduled' && channel === 'email') {
        emailScheduled++;
      } else if (status === 'skipped_preference') {
        skippedPreference++;
      } else if (status === 'skipped_unconfigured') {
        skippedUnconfigured++;
      }
    }
  }

  const insertedRows = (
    await db.query<{ id: string; channel: string; status: string; recipient_user_id: string }>(
      `insert into campus.notification_jobs (
         org_id, channel, event_kind, recipient_user_id, recipient_email,
         subject, body, template_data, scheduled_for, status,
         attempts, next_run_at, last_error, created_by, sent_at
       )
       select $1,
              t.channel,
              t.event_kind,
              t.recipient_user_id,
              t.recipient_email,
              t.subject,
              t.body,
              t.template_data::jsonb,
              t.scheduled_for::timestamptz,
              t.status,
              t.attempts,
              t.scheduled_for::timestamptz,
              t.last_error,
              t.created_by,
              t.sent_at::timestamptz
         from unnest(
           $2::text[],
           $3::text[],
           $4::uuid[],
           $5::text[],
           $6::text[],
           $7::text[],
           $8::text[],
           $9::text[],
           $10::text[],
           $11::int[],
           $12::text[],
           $13::uuid[],
           $14::text[]
         ) as t(
           channel, event_kind, recipient_user_id, recipient_email, subject, body,
           template_data, scheduled_for, status, attempts, last_error, created_by, sent_at
         )
       returning id, channel, status, recipient_user_id`,
      [
        orgId,
        jobChannels,
        jobEventKinds,
        jobRecipientIds,
        jobRecipientEmails,
        jobSubjects,
        jobBodies,
        jobTemplateData,
        jobScheduledFor,
        jobStatuses,
        jobAttempts,
        jobLastErrors,
        jobCreatedBy,
        jobSentAt,
      ]
    )
  ).rows;

  const jobIds = insertedRows.map((row) => row.id);
  const inAppJobs = insertedRows.filter((row) => row.channel === 'in_app' && row.status === 'sent');
  if (inAppJobs.length > 0) {
    const dedupeByUser = new Map(inAppPendingIdx.map((x) => [x.recipientId, x.dedupeKey]));
    await db.query(
      `insert into public.notifications (user_id, org_id, kind, title, body, link, dedupe_key)
       select t.user_id, $1, $2, $3, $4, $5, t.dedupe_key
         from unnest($6::uuid[], $7::text[]) as t(user_id, dedupe_key)
       on conflict (user_id, dedupe_key) where dedupe_key is not null do nothing`,
      [
        orgId,
        legacyKind,
        titleForInbox,
        bodyForInbox,
        safeLink,
        inAppJobs.map((j) => j.recipient_user_id),
        inAppJobs.map((j) => dedupeByUser.get(j.recipient_user_id) || `job:${j.id}`),
      ]
    );
  }

  return {
    totalRecipients: recipients.length,
    inAppSent,
    inAppScheduled,
    emailQueued,
    emailScheduled,
    skippedPreference,
    skippedUnconfigured,
    emailConfigured: cfg.emailConfigured,
    jobIds,
  };
}

export interface DispatchDueOptions {
  orgId?: string;
  limit?: number;
  resendApiKey?: string;
  fetchFn?: typeof fetch;
  timeoutMs?: number;
  baseBackoffSeconds?: number;
  maxBackoffSeconds?: number;
  now?: Date;
}

export interface DispatchDueResult {
  configured: boolean;
  claimed: number;
  inAppSent: number;
  emailSent: number;
  retried: number;
  failed: number;
  skippedPreference: number;
  skippedUnconfigured: number;
}

interface ClaimedDispatchJob {
  id: string;
  org_id: string;
  channel: NotificationChannel;
  event_kind: NotificationEventKind;
  recipient_user_id: string | null;
  recipient_email: string | null;
  subject: string;
  body: string;
  template_data: Record<string, unknown> | null;
  attempts: number;
  max_attempts: number;
  email_enabled: boolean | null;
  in_app_enabled: boolean | null;
  muted_categories: string[] | null;
}

/**
 * Claims due 'scheduled' / 'queued' jobs using FOR UPDATE SKIP LOCKED and
 * dispatches them honestly (in_app -> public.notifications, email -> Resend
 * or 'skipped_unconfigured' when RESEND_API_KEY is unset).
 */
export async function dispatchDueNotificationJobs(opts: DispatchDueOptions = {}): Promise<DispatchDueResult> {
  const limit = Math.max(1, Math.min(200, Math.floor(opts.limit ?? 50)));
  const orgId = opts.orgId ?? null;
  const cfg = emailConfig(opts.resendApiKey);
  const fetchFn = opts.fetchFn ?? fetch;
  const timeoutMs = Math.max(500, Math.min(60_000, opts.timeoutMs ?? 10_000));
  const baseBackoff = opts.baseBackoffSeconds ?? 30;
  const maxBackoff = opts.maxBackoffSeconds ?? 3600;
  const now = opts.now ?? new Date();
  const nowIso = now.toISOString();

  // Short claim transaction: never hold DB locks during outbound HTTP calls.
  const claimed = await asSystem(async (db) => {
    const res = await db.query<ClaimedDispatchJob>(
      `with due as (
         select j.id
           from campus.notification_jobs j
          where (
            (j.status in ('scheduled', 'queued') and j.next_run_at <= $1::timestamptz)
            or (j.status = 'sending' and j.updated_at < $1::timestamptz - interval '5 minutes')
          )
            and ($2::uuid is null or j.org_id = $2::uuid)
          order by j.next_run_at asc, j.created_at asc
          limit $3
          for update skip locked
       ),
       updated as (
         update campus.notification_jobs j
            set status = 'sending',
                attempts = case
                  when j.channel = 'email' and $4::boolean is false then j.attempts
                  else j.attempts + 1
                end,
                updated_at = now()
           from due
          where j.id = due.id
          returning j.id, j.org_id, j.channel, j.event_kind, j.recipient_user_id,
                    j.recipient_email, j.subject, j.body, j.template_data, j.attempts, j.max_attempts
       )
       select u.id, u.org_id, u.channel, u.event_kind, u.recipient_user_id,
              coalesce(nullif(btrim(u.recipient_email), ''), usr.email) as recipient_email,
              u.subject, u.body, u.template_data, u.attempts, u.max_attempts,
              p.email_enabled, p.in_app_enabled, p.muted_categories
         from updated u
         left join public.users usr on usr.id = u.recipient_user_id
         left join campus.notification_preferences p
           on p.org_id = u.org_id and p.user_id = u.recipient_user_id`,
      [nowIso, orgId, limit, cfg.emailConfigured]
    );
    return res.rows;
  });

  let inAppSent = 0;
  let emailSent = 0;
  let retried = 0;
  let failed = 0;
  let skippedPreference = 0;
  let skippedUnconfigured = 0;

  for (const job of claimed) {
    const muted = Array.isArray(job.muted_categories) && job.muted_categories.includes(job.event_kind);

    if (job.channel === 'in_app') {
      if (muted || job.in_app_enabled === false) {
        const reason = muted ? `Muted category preference: ${job.event_kind}.` : 'Recipient disabled in-app notifications.';
        await asSystem((db) =>
          db.query(
            `update campus.notification_jobs set status = 'skipped_preference', last_error = $2, updated_at = now() where id = $1`,
            [job.id, reason]
          )
        );
        skippedPreference++;
        continue;
      }
      if (!job.recipient_user_id) {
        await asSystem((db) =>
          db.query(
            `update campus.notification_jobs set status = 'failed', last_error = 'Missing recipient_user_id.', updated_at = now() where id = $1`,
            [job.id]
          )
        );
        failed++;
        continue;
      }

      const rawLink = typeof job.template_data?.link === 'string' ? job.template_data.link : null;
      const safeLink = rawLink && isSafeRelativeLink(rawLink) ? rawLink : null;
      await asSystem(async (db) => {
        await db.query(
          `insert into public.notifications (user_id, org_id, kind, title, body, link, dedupe_key)
           values ($1, $2, $3, $4, $5, $6, $7)
           on conflict (user_id, dedupe_key) where dedupe_key is not null do nothing`,
          [
            job.recipient_user_id,
            job.org_id,
            EVENT_TO_LEGACY_KIND[job.event_kind],
            job.subject.slice(0, 200),
            job.body.slice(0, 1000) || null,
            safeLink,
            `job:${job.id}`,
          ]
        );
        await db.query(
          `update campus.notification_jobs set status = 'sent', sent_at = now(), last_error = null, updated_at = now() where id = $1`,
          [job.id]
        );
      });
      inAppSent++;
      continue;
    }

    // Email channel
    if (muted || job.email_enabled === false) {
      const reason = muted ? `Muted category preference: ${job.event_kind}.` : 'Recipient disabled email notifications.';
      await asSystem((db) =>
        db.query(
          `update campus.notification_jobs set status = 'skipped_preference', last_error = $2, updated_at = now() where id = $1`,
          [job.id, reason]
        )
      );
      skippedPreference++;
      continue;
    }

    if (!cfg.resendApiKey) {
      await asSystem((db) =>
        db.query(
          `update campus.notification_jobs set status = 'skipped_unconfigured', last_error = $2, updated_at = now() where id = $1`,
          [job.id, UNCONFIGURED_REASON]
        )
      );
      skippedUnconfigured++;
      continue;
    }

    const to = job.recipient_email?.trim();
    if (!to) {
      await asSystem((db) =>
        db.query(
          `update campus.notification_jobs set status = 'failed', last_error = 'Missing recipient email address.', updated_at = now() where id = $1`,
          [job.id]
        )
      );
      failed++;
      continue;
    }

    try {
      const rawLink = typeof job.template_data?.link === 'string' ? job.template_data.link : null;
      const html = renderEmailHtml(job.subject, job.body, rawLink);
      const res = await fetchFn(RESEND_ENDPOINT, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cfg.resendApiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: env.RESEND_FROM_EMAIL,
          to,
          subject: job.subject,
          html,
        }),
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (!res.ok) {
        const text = await res.text().catch(() => '');
        const permanent = PERMANENT_RESEND_STATUSES.has(res.status);
        const err = new Error(`Resend HTTP ${res.status}${text ? `: ${text.slice(0, 200)}` : ''}`) as Error & { permanent?: boolean };
        if (permanent) err.permanent = true;
        throw err;
      }

      await asSystem((db) =>
        db.query(
          `update campus.notification_jobs set status = 'sent', sent_at = now(), last_error = null, updated_at = now() where id = $1`,
          [job.id]
        )
      );
      emailSent++;
    } catch (err) {
      const errorMsg = sanitizeErrorMessage(err, cfg.resendApiKey);
      const isPermanent = Boolean((err as { permanent?: boolean })?.permanent);
      if (isPermanent || job.attempts >= job.max_attempts) {
        await asSystem((db) =>
          db.query(
            `update campus.notification_jobs set status = 'failed', last_error = $2, updated_at = now() where id = $1`,
            [job.id, errorMsg]
          )
        );
        failed++;
      } else {
        const delaySec = computeBackoffSeconds(job.attempts, baseBackoff, maxBackoff);
        const nextRunAt = new Date(now.getTime() + delaySec * 1000).toISOString();
        await asSystem((db) =>
          db.query(
            `update campus.notification_jobs
                set status = 'queued',
                    next_run_at = $2::timestamptz,
                    last_error = $3,
                    updated_at = now()
              where id = $1`,
            [job.id, nextRunAt, errorMsg]
          )
        );
        retried++;
      }
      // Never log API keys or message bodies.
      logger.error('Notification email dispatch failed', {
        jobId: job.id,
        orgId: job.org_id,
        eventKind: job.event_kind,
        attempt: job.attempts,
        error: errorMsg,
      });
    }
  }

  return {
    configured: cfg.emailConfigured,
    claimed: claimed.length,
    inAppSent,
    emailSent,
    retried,
    failed,
    skippedPreference,
    skippedUnconfigured,
  };
}

// ── Schemas ─────────────────────────────────────────────────────────────────

const announcementCreateSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    body: z.string().trim().min(1).max(10000),
    audienceType: z.enum(AUDIENCE_TYPES),
    audienceId: z.string().uuid().nullable().optional(),
    pinned: z.boolean().optional(),
    publishNow: z.boolean().optional(),
    publishedAt: z.string().datetime().nullable().optional(),
    expiresAt: z.string().datetime().nullable().optional(),
    notifyAudience: z.boolean().optional(),
    channels: z.array(z.enum(CHANNELS)).min(1).max(2).optional(),
  })
  .superRefine((v, ctx) => {
    const needsId = v.audienceType === 'batch' || v.audienceType === 'department';
    if (needsId && !v.audienceId) {
      ctx.addIssue({ code: 'custom', path: ['audienceId'], message: 'Select a target batch or department.' });
    }
    if (!needsId && v.audienceId) {
      ctx.addIssue({ code: 'custom', path: ['audienceId'], message: 'audienceId must be omitted for this audience type.' });
    }
    if (v.publishedAt && v.expiresAt && new Date(v.expiresAt) <= new Date(v.publishedAt)) {
      ctx.addIssue({ code: 'custom', path: ['expiresAt'], message: 'Expiry must be after the publish time.' });
    }
  });

const announcementPatchSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  body: z.string().trim().min(1).max(10000).optional(),
  audienceType: z.enum(AUDIENCE_TYPES).optional(),
  audienceId: z.string().uuid().nullable().optional(),
  pinned: z.boolean().optional(),
  publishedAt: z.string().datetime().nullable().optional(),
  expiresAt: z.string().datetime().nullable().optional(),
});

const broadcastSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    body: z.string().trim().min(1).max(10000),
    audienceType: z.enum(AUDIENCE_TYPES),
    audienceId: z.string().uuid().nullable().optional(),
    channels: z.array(z.enum(CHANNELS)).min(1).max(2).default(['in_app']),
    eventKind: z.enum(EVENT_KINDS).default('bulk_broadcast'),
    scheduledFor: z.string().datetime().nullable().optional(),
    link: safeLinkSchema.nullable().optional(),
    templateData: z.record(z.unknown()).optional(),
    createAnnouncement: z.boolean().optional(),
    pinned: z.boolean().optional(),
  })
  .superRefine((v, ctx) => {
    const needsId = v.audienceType === 'batch' || v.audienceType === 'department';
    if (needsId && !v.audienceId) {
      ctx.addIssue({ code: 'custom', path: ['audienceId'], message: 'Select a target batch or department.' });
    }
    if (!needsId && v.audienceId) {
      ctx.addIssue({ code: 'custom', path: ['audienceId'], message: 'audienceId must be omitted for this audience type.' });
    }
  });

const prefsPutSchema = z.object({
  emailEnabled: z.boolean().optional(),
  inAppEnabled: z.boolean().optional(),
  mutedCategories: z.array(z.enum(EVENT_KINDS)).max(EVENT_KINDS.length).optional(),
});

const dispatchBodySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional(),
});

async function attachNames(userIds: Array<string | null | undefined>): Promise<Map<string, string>> {
  const unique = [...new Set(userIds.filter((x): x is string => Boolean(x)))];
  if (unique.length === 0) return new Map();
  const rows = await asSystem(async (db) => {
    const r = await db.query<{ id: string; full_name: string }>(
      `select id, full_name from public.users where id = any($1::uuid[])`,
      [unique]
    );
    return r.rows;
  });
  return new Map(rows.map((r) => [r.id, r.full_name]));
}

async function resolveAudienceLabels(orgId: string, rows: Array<{ audienceType: string; audienceId: string | null }>) {
  const batchIds = [...new Set(rows.filter((r) => r.audienceType === 'batch' && r.audienceId).map((r) => r.audienceId!))];
  const deptIds = [...new Set(rows.filter((r) => r.audienceType === 'department' && r.audienceId).map((r) => r.audienceId!))];
  const labels = new Map<string, string>();
  if (batchIds.length === 0 && deptIds.length === 0) return labels;
  await asSystem(async (db) => {
    if (batchIds.length > 0) {
      const b = await db.query<{ id: string; name: string }>(
        `select id, name from campus.batches where org_id = $1 and id = any($2::uuid[])`,
        [orgId, batchIds]
      );
      for (const row of b.rows) labels.set(row.id, row.name);
    }
    if (deptIds.length > 0) {
      const d = await db.query<{ id: string; name: string }>(
        `select id, name from campus.departments where org_id = $1 and id = any($2::uuid[])`,
        [orgId, deptIds]
      );
      for (const row of d.rows) labels.set(row.id, row.name);
    }
  });
  return labels;
}

async function ensureAudienceExists(orgId: string, audienceType: AudienceType, audienceId: string | null | undefined) {
  if (audienceType === 'batch') {
    const exists = await asSystem(async (db) => {
      const r = await db.query(`select 1 from campus.batches where id = $1 and org_id = $2`, [audienceId, orgId]);
      return (r.rowCount ?? 0) > 0;
    });
    if (!exists) throw badRequest('Target batch does not exist in this college.');
  } else if (audienceType === 'department') {
    const exists = await asSystem(async (db) => {
      const r = await db.query(`select 1 from campus.departments where id = $1 and org_id = $2`, [audienceId, orgId]);
      return (r.rowCount ?? 0) > 0;
    });
    if (!exists) throw badRequest('Target department does not exist in this college.');
  }
}

// ── Router ──────────────────────────────────────────────────────────────────

export const notificationsV2Router = Router({ mergeParams: true });

// Channel configuration status (never leaks API key or secrets).
notificationsV2Router.get('/config', async (req, res) => {
  const userId = userOf(req);
  const orgId = parseOrgId(req);
  await requireOrgMember(userId, orgId);
  const cfg = emailConfig();
  res.json({
    emailConfigured: cfg.emailConfigured,
    emailProvider: cfg.emailProvider,
    mode: cfg.mode,
    fromEmail: cfg.fromEmail,
  });
});

// Helper for broadcast / announcement audience dropdowns.
notificationsV2Router.get('/audiences', async (req, res) => {
  const userId = userOf(req);
  const orgId = parseOrgId(req);
  await requireNotificationManager(userId, orgId);
  const data = await asUser(userId, async (db) => {
    const [batches, departments] = await Promise.all([
      db.query<{ id: string; name: string; status: string }>(
        `select id, name, status from campus.batches where org_id = $1 and status = 'active' order by name`,
        [orgId]
      ),
      db.query<{ id: string; name: string; code: string }>(
        `select id, name, code from campus.departments where org_id = $1 and status = 'active' order by name`,
        [orgId]
      ),
    ]);
    return { batches: batches.rows, departments: departments.rows };
  });
  res.json(data);
});

// ── Announcements CRUD ──────────────────────────────────────────────────────

interface AnnouncementDbRow {
  id: string;
  orgId: string;
  title: string;
  body: string;
  audienceType: AudienceType;
  audienceId: string | null;
  pinned: boolean;
  publishedAt: string | null;
  expiresAt: string | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

notificationsV2Router.get('/announcements', async (req, res) => {
  const userId = userOf(req);
  const orgId = parseOrgId(req);
  await requireNotificationManager(userId, orgId);

  const audienceFilter =
    typeof req.query.audienceType === 'string' && (AUDIENCE_TYPES as readonly string[]).includes(req.query.audienceType)
      ? req.query.audienceType
      : null;
  const pinnedOnly = req.query.pinned === 'true' || req.query.pinned === '1';
  const includeExpired = req.query.includeExpired !== 'false' && req.query.includeExpired !== '0';

  const rows = await asUser(userId, async (db) => {
    const r = await db.query<AnnouncementDbRow>(
      `select id, org_id as "orgId", title, body,
              audience_type as "audienceType", audience_id as "audienceId",
              pinned, published_at as "publishedAt", expires_at as "expiresAt",
              created_by as "createdBy", created_at as "createdAt", updated_at as "updatedAt"
         from campus.announcements
        where org_id = $1
          and ($2::text is null or audience_type = $2)
          and ($3::boolean is false or pinned = true)
          and ($4::boolean is true or expires_at is null or expires_at > now())
        order by pinned desc, coalesce(published_at, created_at) desc, created_at desc
        limit 200`,
      [orgId, audienceFilter, pinnedOnly, includeExpired]
    );
    return r.rows;
  });

  const [names, labels] = await Promise.all([
    attachNames(rows.map((r) => r.createdBy)),
    resolveAudienceLabels(orgId, rows),
  ]);

  res.json({
    items: rows.map((r) => ({
      ...r,
      createdByName: r.createdBy ? names.get(r.createdBy) ?? null : null,
      audienceName: r.audienceId ? labels.get(r.audienceId) ?? null : null,
    })),
  });
});

notificationsV2Router.post('/announcements', async (req, res) => {
  const userId = userOf(req);
  const orgId = parseOrgId(req);
  await requireNotificationManager(userId, orgId);
  const b = announcementCreateSchema.parse(req.body);

  if (ORG_WIDE_AUDIENCES.has(b.audienceType)) {
    const canAll = await canManageAllAnnouncements(userId, orgId);
    if (!canAll) {
      throw forbidden('Only organization or member managers can publish org-wide announcements.');
    }
  }

  await ensureAudienceExists(orgId, b.audienceType, b.audienceId);

  const publishedAt = b.publishedAt !== undefined ? b.publishedAt : b.publishNow ? new Date().toISOString() : null;
  if (publishedAt && b.expiresAt && new Date(b.expiresAt) <= new Date(publishedAt)) {
    throw badRequest('Expiry must be after the publish time.');
  }

  const created = await asUser(userId, async (db) => {
    const r = await db.query<AnnouncementDbRow>(
      `insert into campus.announcements (
         org_id, title, body, audience_type, audience_id, pinned, published_at, expires_at, created_by
       )
       values ($1, $2, $3, $4, $5, $6, $7::timestamptz, $8::timestamptz, $9)
       returning id, org_id as "orgId", title, body,
                 audience_type as "audienceType", audience_id as "audienceId",
                 pinned, published_at as "publishedAt", expires_at as "expiresAt",
                 created_by as "createdBy", created_at as "createdAt", updated_at as "updatedAt"`,
      [
        orgId,
        b.title,
        b.body,
        b.audienceType,
        b.audienceId ?? null,
        b.pinned ?? false,
        publishedAt,
        b.expiresAt ?? null,
        userId,
      ]
    );
    return r.rows[0];
  });

  let fanout: EnqueueResult | null = null;
  if (b.notifyAudience && publishedAt) {
    fanout = await asSystem(async (db) => {
      const members = (
        await db.query<{ user_id: string }>(
          `select user_id from campus.resolve_notification_audience($1, $2, $3)`,
          [orgId, b.audienceType, b.audienceId ?? null]
        )
      ).rows;
      return enqueueExamEventNotification(db, orgId, 'announcement', {
        recipientUserIds: members.map((m) => m.user_id),
        subject: b.title,
        body: b.body,
        link: `/o/${orgId}/notifications`,
        templateData: { announcementId: created.id, audienceType: b.audienceType, audienceId: b.audienceId ?? null },
        channels: b.channels ?? ['in_app'],
        scheduledFor: publishedAt,
        createdBy: userId,
        dedupePrefix: `ann:${created.id}`,
      });
    });
  }

  res.status(201).json({ announcement: created, fanout });
});

notificationsV2Router.patch('/announcements/:id', async (req, res) => {
  const userId = userOf(req);
  const orgId = parseOrgId(req);
  const id = parseUuid(req.params.id, 'announcement identifier');
  await requireNotificationManager(userId, orgId);
  const b = announcementPatchSchema.parse(req.body);
  const canAll = await canManageAllAnnouncements(userId, orgId);

  const existing = await asUser(userId, async (db) => {
    const row = (
      await db.query<{
        id: string;
        audience_type: AudienceType;
        audience_id: string | null;
        published_at: string | null;
        expires_at: string | null;
        created_by: string | null;
      }>(
        `select id, audience_type, audience_id, published_at, expires_at, created_by
           from campus.announcements
          where id = $1 and org_id = $2`,
        [id, orgId]
      )
    ).rows[0];
    return row ?? null;
  });
  if (!existing) throw notFound('Announcement not found.');

  const nextAudienceType = b.audienceType ?? existing.audience_type;
  if (
    !canAll &&
    (existing.created_by !== userId ||
      ORG_WIDE_AUDIENCES.has(existing.audience_type) ||
      ORG_WIDE_AUDIENCES.has(nextAudienceType))
  ) {
    throw forbidden('Only organization or member managers can modify this announcement.');
  }

  const needsId = nextAudienceType === 'batch' || nextAudienceType === 'department';
  const nextAudienceId =
    b.audienceId !== undefined ? b.audienceId : needsId ? existing.audience_id : null;

  if (needsId && !nextAudienceId) {
    throw badRequest('Select a target batch or department.');
  }
  if (!needsId && nextAudienceId) {
    throw badRequest('audienceId must be null for this audience type.');
  }
  await ensureAudienceExists(orgId, nextAudienceType, nextAudienceId);

  const nextPublishedAt = b.publishedAt !== undefined ? b.publishedAt : existing.published_at;
  const nextExpiresAt = b.expiresAt !== undefined ? b.expiresAt : existing.expires_at;
  if (nextPublishedAt && nextExpiresAt && new Date(nextExpiresAt) <= new Date(nextPublishedAt)) {
    throw badRequest('Expiry must be after the publish time.');
  }

  const updated = await asUser(userId, async (db) => {
    const r = await db.query<AnnouncementDbRow>(
      `update campus.announcements
          set title = coalesce($3, title),
              body = coalesce($4, body),
              audience_type = $5,
              audience_id = $6,
              pinned = coalesce($7, pinned),
              published_at = $8::timestamptz,
              expires_at = $9::timestamptz,
              updated_at = now()
        where id = $1 and org_id = $2
        returning id, org_id as "orgId", title, body,
                  audience_type as "audienceType", audience_id as "audienceId",
                  pinned, published_at as "publishedAt", expires_at as "expiresAt",
                  created_by as "createdBy", created_at as "createdAt", updated_at as "updatedAt"`,
      [
        id,
        orgId,
        b.title ?? null,
        b.body ?? null,
        nextAudienceType,
        nextAudienceId,
        b.pinned ?? null,
        nextPublishedAt,
        nextExpiresAt,
      ]
    );
    return r.rows[0];
  });

  res.json({ announcement: updated });
});

notificationsV2Router.delete('/announcements/:id', async (req, res) => {
  const userId = userOf(req);
  const orgId = parseOrgId(req);
  const id = parseUuid(req.params.id, 'announcement identifier');
  await requireNotificationManager(userId, orgId);
  const canAll = await canManageAllAnnouncements(userId, orgId);

  const existing = await asUser(userId, async (db) =>
    (await db.query<{ id: string; audience_type: AudienceType; created_by: string | null }>(
      `select id, audience_type, created_by from campus.announcements where id = $1 and org_id = $2`,
      [id, orgId]
    )).rows[0] ?? null
  );
  if (!existing) throw notFound('Announcement not found.');
  if (!canAll && (existing.created_by !== userId || ORG_WIDE_AUDIENCES.has(existing.audience_type))) {
    throw forbidden('Only organization or member managers can delete this announcement.');
  }

  const count = await asUser(userId, async (db) => {
    const r = await db.query(`delete from campus.announcements where id = $1 and org_id = $2`, [id, orgId]);
    return r.rowCount ?? 0;
  });
  if (count === 0) throw notFound('Announcement not found.');
  res.status(204).end();
});

// Member view: published, non-expired announcements visible under RLS.
notificationsV2Router.get('/my/announcements', async (req, res) => {
  const userId = userOf(req);
  const orgId = parseOrgId(req);
  await requireOrgMember(userId, orgId);

  const rows = await asUser(userId, async (db) => {
    const r = await db.query<AnnouncementDbRow>(
      `select id, org_id as "orgId", title, body,
              audience_type as "audienceType", audience_id as "audienceId",
              pinned, published_at as "publishedAt", expires_at as "expiresAt",
              created_by as "createdBy", created_at as "createdAt", updated_at as "updatedAt"
         from campus.announcements
        where org_id = $1
          and published_at is not null
          and published_at <= now()
          and (expires_at is null or expires_at > now())
        order by pinned desc, published_at desc
        limit 100`,
      [orgId]
    );
    return r.rows;
  });

  const [names, labels] = await Promise.all([
    attachNames(rows.map((r) => r.createdBy)),
    resolveAudienceLabels(orgId, rows),
  ]);

  res.json({
    items: rows.map((r) => ({
      ...r,
      createdByName: r.createdBy ? names.get(r.createdBy) ?? null : null,
      audienceName: r.audienceId ? labels.get(r.audienceId) ?? null : null,
    })),
  });
});

// ── Bulk Broadcast & Scheduled Fanout ───────────────────────────────────────

notificationsV2Router.post('/broadcast', async (req, res) => {
  const userId = userOf(req);
  const orgId = parseOrgId(req);
  await requireNotificationManager(userId, orgId);
  const b = broadcastSchema.parse(req.body);

  if (ORG_WIDE_AUDIENCES.has(b.audienceType) || SENSITIVE_EVENT_KINDS.has(b.eventKind)) {
    const canAll = await canManageAllAnnouncements(userId, orgId);
    if (!canAll) {
      throw forbidden('Only organization or member managers can send org-wide or official lifecycle broadcasts.');
    }
  }

  // Per-org/per-user broadcast cooldown (check before DB work; stamp only after validation passes).
  const rateKey = `${orgId}:${userId}`;
  const nowMs = Date.now();
  if (broadcastRateMap.size > 10_000) broadcastRateMap.clear();
  const lastAt = broadcastRateMap.get(rateKey) ?? 0;
  if (nowMs - lastAt < BROADCAST_COOLDOWN_MS) {
    throw new HttpError(429, 'Please wait a few seconds before sending another broadcast.');
  }

  await ensureAudienceExists(orgId, b.audienceType, b.audienceId);

  const result = await asSystem(async (db) => {
    const members = (
      await db.query<{ user_id: string }>(
        `select user_id from campus.resolve_notification_audience($1, $2, $3)`,
        [orgId, b.audienceType, b.audienceId ?? null]
      )
    ).rows;

    if (members.length === 0) {
      throw badRequest('No active recipients match the selected audience.');
    }
    if (members.length > MAX_BROADCAST_RECIPIENTS) {
      throw badRequest(`Broadcast exceeds maximum recipient batch size of ${MAX_BROADCAST_RECIPIENTS}.`);
    }
    broadcastRateMap.set(rateKey, nowMs);

    if (b.channels.includes('email')) {
      const sentToday = (
        await db.query<{ n: number }>(
          `select count(*)::int as n
             from campus.notification_jobs
            where org_id = $1 and channel = 'email' and created_at >= date_trunc('day', now())`,
          [orgId]
        )
      ).rows[0]?.n ?? 0;
      if (sentToday + members.length > MAX_EMAILS_PER_DAY_PER_ORG) {
        throw new HttpError(429, `Daily email quota of ${MAX_EMAILS_PER_DAY_PER_ORG} emails exceeded for this college.`);
      }
    }

    let announcementId: string | null = null;
    if (b.createAnnouncement) {
      const pubAt = b.scheduledFor ?? new Date().toISOString();
      const ann = await db.query<{ id: string }>(
        `insert into campus.announcements (
           org_id, title, body, audience_type, audience_id, pinned, published_at, created_by
         )
         values ($1, $2, $3, $4, $5, $6, $7::timestamptz, $8)
         returning id`,
        [orgId, b.title, b.body, b.audienceType, b.audienceId ?? null, b.pinned ?? false, pubAt, userId]
      );
      announcementId = ann.rows[0].id;
    }

    const fanout = await enqueueExamEventNotification(db, orgId, b.eventKind, {
      recipientUserIds: members.map((m) => m.user_id),
      subject: b.title,
      body: b.body,
      link: b.link ?? null,
      templateData: {
        ...(b.templateData ?? {}),
        audienceType: b.audienceType,
        audienceId: b.audienceId ?? null,
        ...(announcementId ? { announcementId } : {}),
      },
      channels: b.channels,
      scheduledFor: b.scheduledFor ?? null,
      createdBy: userId,
    });

    return { announcementId, ...fanout };
  });

  res.status(201).json(result);
});

// ── Scheduled Queue Dispatcher ──────────────────────────────────────────────

notificationsV2Router.post('/dispatch-due', async (req, res) => {
  const userId = userOf(req);
  const orgId = parseOrgId(req);
  await requireNotificationManager(userId, orgId);
  const b = dispatchBodySchema.parse(req.body ?? {});
  const result = await dispatchDueNotificationJobs({ orgId, limit: b.limit });
  res.json(result);
});

// ── Delivery History & Retries ──────────────────────────────────────────────

notificationsV2Router.get('/history', async (req, res) => {
  const userId = userOf(req);
  const orgId = parseOrgId(req);
  await requireNotificationManager(userId, orgId);

  const statusFilter =
    typeof req.query.status === 'string' && (JOB_STATUSES as readonly string[]).includes(req.query.status)
      ? req.query.status
      : null;
  const channelFilter =
    typeof req.query.channel === 'string' && (CHANNELS as readonly string[]).includes(req.query.channel)
      ? req.query.channel
      : null;
  const eventFilter =
    typeof req.query.eventKind === 'string' && (EVENT_KINDS as readonly string[]).includes(req.query.eventKind)
      ? req.query.eventKind
      : null;
  const limit = Math.max(1, Math.min(200, Number(req.query.limit) || 50));
  const offset = Math.max(0, Math.floor(Number(req.query.offset) || 0));

  const data = await asUser(userId, async (db) => {
    const [itemsRes, totalRes, countsRes] = await Promise.all([
      db.query<{
        id: string;
        orgId: string;
        channel: NotificationChannel;
        eventKind: NotificationEventKind;
        recipientUserId: string | null;
        recipientEmail: string | null;
        subject: string;
        body: string;
        scheduledFor: string;
        status: NotificationJobStatus;
        attempts: number;
        maxAttempts: number;
        nextRunAt: string;
        lastError: string | null;
        createdBy: string | null;
        createdAt: string;
        sentAt: string | null;
      }>(
        `select id, org_id as "orgId", channel, event_kind as "eventKind",
                recipient_user_id as "recipientUserId", recipient_email as "recipientEmail",
                subject, body, scheduled_for as "scheduledFor", status,
                attempts, max_attempts as "maxAttempts", next_run_at as "nextRunAt",
                last_error as "lastError", created_by as "createdBy",
                created_at as "createdAt", sent_at as "sentAt"
           from campus.notification_jobs
          where org_id = $1
            and ($2::text is null or status = $2)
            and ($3::text is null or channel = $3)
            and ($4::text is null or event_kind = $4)
          order by created_at desc
          limit $5 offset $6`,
        [orgId, statusFilter, channelFilter, eventFilter, limit, offset]
      ),
      db.query<{ n: number }>(
        `select count(*)::int as n
           from campus.notification_jobs
          where org_id = $1
            and ($2::text is null or status = $2)
            and ($3::text is null or channel = $3)
            and ($4::text is null or event_kind = $4)`,
        [orgId, statusFilter, channelFilter, eventFilter]
      ),
      db.query<{ status: NotificationJobStatus; n: number }>(
        `select status, count(*)::int as n
           from campus.notification_jobs
          where org_id = $1
          group by status`,
        [orgId]
      ),
    ]);
    return {
      items: itemsRes.rows,
      total: totalRes.rows[0]?.n ?? 0,
      counts: countsRes.rows,
    };
  });

  const names = await attachNames(data.items.flatMap((i) => [i.recipientUserId, i.createdBy]));
  const countsByStatus = Object.fromEntries(JOB_STATUSES.map((s) => [s, 0])) as Record<NotificationJobStatus, number>;
  for (const row of data.counts) countsByStatus[row.status] = row.n;

  res.json({
    emailConfigured: emailConfig().emailConfigured,
    total: data.total,
    limit,
    offset,
    countsByStatus,
    items: data.items.map((item) => ({
      ...item,
      recipientName: item.recipientUserId ? names.get(item.recipientUserId) ?? null : null,
      createdByName: item.createdBy ? names.get(item.createdBy) ?? null : null,
    })),
  });
});

notificationsV2Router.post('/jobs/:jobId/retry', async (req, res) => {
  const userId = userOf(req);
  const orgId = parseOrgId(req);
  const jobId = parseUuid(req.params.jobId, 'job identifier');
  await requireNotificationManager(userId, orgId);

  const existing = await asUser(userId, async (db) => (
    await db.query<{ id: string; status: NotificationJobStatus; attempts: number; max_attempts: number }>(
      `select id, status, attempts, max_attempts
         from campus.notification_jobs
        where id = $1 and org_id = $2`,
      [jobId, orgId]
    )
  ).rows[0]);
  if (!existing) throw notFound('Notification job not found.');
  if (existing.status !== 'failed' && existing.status !== 'skipped_unconfigured') {
    throw conflict(`Cannot retry a job in status '${existing.status}'.`);
  }

  const job = await asSystem(async (db) => {
    const r = await db.query(
      `update campus.notification_jobs
          set status = 'queued',
              next_run_at = now(),
              last_error = null,
              max_attempts = greatest(max_attempts, attempts + 1),
              updated_at = now()
        where id = $1 and org_id = $2
        returning id, org_id as "orgId", channel, event_kind as "eventKind",
                  recipient_user_id as "recipientUserId", recipient_email as "recipientEmail",
                  subject, status, attempts, max_attempts as "maxAttempts",
                  next_run_at as "nextRunAt", last_error as "lastError", sent_at as "sentAt"`,
      [jobId, orgId]
    );
    return r.rows[0];
  });

  res.json({ job });
});

// ── Org-scoped Preferences ──────────────────────────────────────────────────

notificationsV2Router.get('/my/preferences', async (req, res) => {
  const userId = userOf(req);
  const orgId = parseOrgId(req);
  await requireOrgMember(userId, orgId);

  const row = await asUser(userId, async (db) => {
    const r = await db.query<{
      orgId: string;
      userId: string;
      emailEnabled: boolean;
      inAppEnabled: boolean;
      mutedCategories: NotificationEventKind[];
      updatedAt: string;
    }>(
      `select org_id as "orgId", user_id as "userId",
              email_enabled as "emailEnabled", in_app_enabled as "inAppEnabled",
              muted_categories as "mutedCategories", updated_at as "updatedAt"
         from campus.notification_preferences
        where org_id = $1 and user_id = $2`,
      [orgId, userId]
    );
    return r.rows[0];
  });

  res.json({
    ...(row ?? {
      orgId,
      userId,
      emailEnabled: true,
      inAppEnabled: true,
      mutedCategories: [],
      updatedAt: null,
    }),
    emailConfigured: emailConfig().emailConfigured,
  });
});

notificationsV2Router.put('/my/preferences', async (req, res) => {
  const userId = userOf(req);
  const orgId = parseOrgId(req);
  await requireOrgMember(userId, orgId);
  const b = prefsPutSchema.parse(req.body);

  const row = await asUser(userId, async (db) => {
    const r = await db.query(
      `insert into campus.notification_preferences (org_id, user_id, email_enabled, in_app_enabled, muted_categories)
       values (
         $1, $2,
         coalesce($3::boolean, true),
         coalesce($4::boolean, true),
         coalesce($5::text[], '{}'::text[])
       )
       on conflict (org_id, user_id) do update set
         email_enabled = coalesce($3::boolean, campus.notification_preferences.email_enabled),
         in_app_enabled = coalesce($4::boolean, campus.notification_preferences.in_app_enabled),
         muted_categories = coalesce($5::text[], campus.notification_preferences.muted_categories),
         updated_at = now()
       returning org_id as "orgId", user_id as "userId",
                 email_enabled as "emailEnabled", in_app_enabled as "inAppEnabled",
                 muted_categories as "mutedCategories", updated_at as "updatedAt"`,
      [
        orgId,
        userId,
        b.emailEnabled ?? null,
        b.inAppEnabled ?? null,
        b.mutedCategories ? [...new Set(b.mutedCategories)] : null,
      ]
    );
    return r.rows[0];
  });

  res.json({ ...row, emailConfigured: emailConfig().emailConfigured });
});

// ── Campus In-App Inbox ─────────────────────────────────────────────────────

notificationsV2Router.get('/my/inbox', async (req, res) => {
  const userId = userOf(req);
  const orgId = parseOrgId(req);
  await requireOrgMember(userId, orgId);

  const unreadOnly = req.query.unread === '1' || req.query.unread === 'true';
  const limit = Math.max(1, Math.min(100, Number(req.query.limit) || 50));
  const offset = Math.max(0, Math.floor(Number(req.query.offset) || 0));

  const data = await asUser(userId, async (db) => {
    const [itemsRes, unreadRes, totalRes] = await Promise.all([
      db.query(
        `select id, org_id as "orgId", kind, title, body, link,
                read_at as "readAt", emailed_at as "emailedAt", created_at as "createdAt"
           from public.notifications
          where user_id = $1
            and org_id = $2
            and ($3::boolean is false or read_at is null)
          order by created_at desc
          limit $4 offset $5`,
        [userId, orgId, unreadOnly, limit, offset]
      ),
      db.query<{ n: number }>(
        `select count(*)::int as n
           from public.notifications
          where user_id = $1 and org_id = $2 and read_at is null`,
        [userId, orgId]
      ),
      db.query<{ n: number }>(
        `select count(*)::int as n
           from public.notifications
          where user_id = $1 and org_id = $2 and ($3::boolean is false or read_at is null)`,
        [userId, orgId, unreadOnly]
      ),
    ]);
    return {
      items: itemsRes.rows,
      unread: unreadRes.rows[0]?.n ?? 0,
      total: totalRes.rows[0]?.n ?? 0,
    };
  });

  res.json({ ...data, limit, offset });
});

notificationsV2Router.post('/my/inbox/:id/read', async (req, res) => {
  const userId = userOf(req);
  const orgId = parseOrgId(req);
  const id = parseUuid(req.params.id, 'notification identifier');
  await requireOrgMember(userId, orgId);

  const row = await asUser(userId, async (db) => {
    const r = await db.query(
      `update public.notifications
          set read_at = coalesce(read_at, now())
        where id = $1 and user_id = $2 and org_id = $3
        returning id, read_at as "readAt"`,
      [id, userId, orgId]
    );
    return r.rows[0];
  });
  if (!row) throw notFound('Notification not found.');
  res.json(row);
});

notificationsV2Router.post('/my/inbox/read-all', async (req, res) => {
  const userId = userOf(req);
  const orgId = parseOrgId(req);
  await requireOrgMember(userId, orgId);

  const marked = await asUser(userId, async (db) => {
    const r = await db.query(
      `update public.notifications
          set read_at = now()
        where user_id = $1 and org_id = $2 and read_at is null`,
      [userId, orgId]
    );
    return r.rowCount ?? 0;
  });
  res.json({ marked });
});
