import type { Pool, PoolClient } from 'pg';

export interface EmailJobRow {
  id: string;
  org_id: string;
  event_kind: string;
  recipient_user_id: string | null;
  recipient_email: string | null;
  subject: string;
  body: string;
  template_data: Record<string, unknown> | null;
  attempts: number;
  max_attempts: number;
  email_enabled?: boolean | null;
  muted_categories?: string[] | null;
}

export interface EmailJobOutcome {
  id: string;
  status: 'sent' | 'queued' | 'failed' | 'skipped_unconfigured' | 'skipped_preference';
  attempts: number;
  nextRunAt?: string;
  error?: string;
}

export interface ProcessEmailJobsOptions {
  /** Max rows to claim in one batch (clamped 1..500). */
  batchSize?: number;
  /** Resend API key override (defaults to process.env.RESEND_API_KEY). */
  resendApiKey?: string;
  /** Verified sender address override (defaults to process.env.RESEND_FROM_EMAIL). */
  fromEmail?: string;
  /** Base URL used for safe relative notification links. */
  appUrl?: string;
  /** Optional organization scope. */
  orgId?: string;
  /** Custom fetch implementation for tests. */
  fetchFn?: typeof fetch;
  /** Per-request timeout in ms (defaults to 10_000). */
  timeoutMs?: number;
  /** Base exponential backoff delay in seconds (defaults to 30). */
  baseBackoffSeconds?: number;
  /** Maximum exponential backoff delay in seconds (defaults to 3600). */
  maxBackoffSeconds?: number;
  /** Optional clock override for deterministic tests. */
  now?: Date;
  /** Optional structured logger (never receives API keys or message bodies). */
  onLog?: (level: 'info' | 'warn' | 'error', message: string, meta: Record<string, unknown>) => void;
}

export interface ProcessEmailJobsResult {
  configured: boolean;
  claimed: number;
  sent: number;
  retried: number;
  failed: number;
  skippedUnconfigured: number;
  skippedPreference: number;
  jobs: EmailJobOutcome[];
}

const DEFAULT_FROM_EMAIL = 'Forge Campus <noreply@forge.dev>';
const DEFAULT_APP_URL = 'http://localhost:5173';
const RESEND_ENDPOINT = 'https://api.resend.com/emails';
const DEFAULT_TIMEOUT_MS = 10_000;
const DEFAULT_BASE_BACKOFF_SECONDS = 30;
const DEFAULT_MAX_BACKOFF_SECONDS = 3600;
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

/** Deterministic exponential backoff capped at maxSeconds. */
export function computeBackoffSeconds(
  attempts: number,
  baseSeconds = DEFAULT_BASE_BACKOFF_SECONDS,
  maxSeconds = DEFAULT_MAX_BACKOFF_SECONDS
): number {
  const safeBase = Math.max(1, Math.floor(baseSeconds));
  const safeMax = Math.max(safeBase, Math.floor(maxSeconds));
  const exponent = Math.max(0, Math.min(20, Math.floor(attempts) - 1));
  return Math.min(safeMax, safeBase * Math.pow(2, exponent));
}

const PERMANENT_RESEND_STATUSES = new Set([400, 401, 403, 422]);

class PermanentResendError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
    this.name = 'PermanentResendError';
  }
}

function resolveSafeLink(raw: unknown, appUrl: string): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 500) return null;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//') && !trimmed.startsWith('/\\')) {
    const base = appUrl.replace(/\/+$/, '');
    return `${base}${trimmed}`;
  }
  return null;
}

export function renderNotificationEmailHtml(
  job: { subject: string; body: string; template_data?: Record<string, unknown> | null },
  appUrl = DEFAULT_APP_URL
): string {
  const safeSubject = escapeHtml(job.subject);
  const safeBody = escapeHtml(job.body).replace(/\r?\n/g, '<br/>');
  const safeLink = resolveSafeLink(job.template_data?.link, appUrl);
  const linkBlock = safeLink
    ? `<p style="margin:20px 0 0"><a href="${escapeHtml(safeLink)}" style="display:inline-block;padding:10px 18px;border-radius:6px;background:#1d4ed8;color:#ffffff;text-decoration:none;font-weight:600">Open in Forge Campus</a></p>`
    : '';

  return (
    `<div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;max-width:600px;margin:0 auto;padding:24px;color:#111827">` +
    `<h2 style="margin:0 0 12px;font-size:18px;line-height:1.4">${safeSubject}</h2>` +
    `<div style="font-size:14px;line-height:1.6;color:#374151">${safeBody}</div>` +
    linkBlock +
    `<hr style="margin:28px 0 16px;border:none;border-top:1px solid #e5e7eb"/>` +
    `<p style="margin:0;font-size:12px;color:#6b7280">You can manage these email preferences in Forge Campus &rarr; Notifications &rarr; Preferences.</p>` +
    `</div>`
  );
}

function sanitizeErrorMessage(raw: unknown, secret?: string): string {
  let msg = raw instanceof Error ? raw.message : String(raw ?? 'Unknown email delivery error');
  if (secret && secret.length > 0) {
    msg = msg.split(secret).join('[REDACTED]');
  }
  msg = msg.replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]');
  msg = msg.replace(/\bre_[A-Za-z0-9_-]{8,}\b/g, 're_[REDACTED]');
  return msg.slice(0, 500);
}

function normalizeBatchSize(raw?: number): number {
  if (!Number.isFinite(raw)) return 50;
  return Math.max(1, Math.min(500, Math.floor(raw!)));
}

function defaultLog(level: 'info' | 'warn' | 'error', message: string, meta: Record<string, unknown>) {
  // Intentionally omits API keys and message bodies.
  const line = `[email.worker] ${message}`;
  if (level === 'error') console.error(line, meta);
  else if (level === 'warn') console.warn(line, meta);
  else console.info(line, meta);
}

async function withTransaction<T>(pool: Pool, fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('begin');
    const out = await fn(client);
    await client.query('commit');
    return out;
  } catch (err) {
    await client.query('rollback').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Claims and processes due email rows from campus.notification_jobs using
 * FOR UPDATE SKIP LOCKED so concurrent workers or BullMQ jobs stay safe.
 *
 * When RESEND_API_KEY is unset, due email jobs are honestly marked
 * 'skipped_unconfigured' — no email send is ever faked.
 */
export async function processPendingEmailJobs(
  pool: Pool,
  opts: ProcessEmailJobsOptions = {}
): Promise<ProcessEmailJobsResult> {
  const batchSize = normalizeBatchSize(opts.batchSize);
  const resendApiKey = (opts.resendApiKey ?? process.env.RESEND_API_KEY ?? '').trim() || undefined;
  const fromEmail = (opts.fromEmail ?? process.env.RESEND_FROM_EMAIL ?? '').trim() || DEFAULT_FROM_EMAIL;
  const appUrl = (opts.appUrl ?? process.env.APP_URL ?? '').trim() || DEFAULT_APP_URL;
  const fetchFn = opts.fetchFn ?? fetch;
  const timeoutMs = Math.max(500, Math.min(60_000, opts.timeoutMs ?? DEFAULT_TIMEOUT_MS));
  const baseBackoff = opts.baseBackoffSeconds ?? DEFAULT_BASE_BACKOFF_SECONDS;
  const maxBackoff = opts.maxBackoffSeconds ?? DEFAULT_MAX_BACKOFF_SECONDS;
  const nowIso = (opts.now ?? new Date()).toISOString();
  const orgId = opts.orgId ?? null;
  const log = opts.onLog ?? defaultLog;

  if (!resendApiKey) {
    const skippedRows = await withTransaction(pool, async (client) => {
      const { rows } = await client.query<{ id: string; attempts: number }>(
        `with due as (
           select j.id
             from campus.notification_jobs j
            where j.channel = 'email'
              and (
                (j.status in ('scheduled', 'queued') and j.next_run_at <= $1::timestamptz)
                or (j.status = 'sending' and j.updated_at <= $1::timestamptz - interval '5 minutes')
              )
              and ($2::uuid is null or j.org_id = $2::uuid)
            order by j.next_run_at asc, j.created_at asc
            limit $3
            for update skip locked
         )
         update campus.notification_jobs j
            set status = 'skipped_unconfigured',
                last_error = $4,
                updated_at = now()
           from due
          where j.id = due.id
          returning j.id, j.attempts`,
        [nowIso, orgId, batchSize, UNCONFIGURED_REASON]
      );
      return rows;
    });

    if (skippedRows.length > 0) {
      log('warn', 'RESEND_API_KEY unset; marked due email jobs skipped_unconfigured', {
        count: skippedRows.length,
        orgId: orgId ?? 'all',
      });
    }

    return {
      configured: false,
      claimed: skippedRows.length,
      sent: 0,
      retried: 0,
      failed: 0,
      skippedUnconfigured: skippedRows.length,
      skippedPreference: 0,
      jobs: skippedRows.map((r) => ({
        id: r.id,
        status: 'skipped_unconfigured',
        attempts: r.attempts,
        error: UNCONFIGURED_REASON,
      })),
    };
  }

  // Short claim transaction: never hold row locks while calling Resend.
  const claimed = await withTransaction(pool, async (client) => {
    // Fail stale 'sending' jobs that already exhausted max_attempts so they cannot loop forever.
    await client.query(
      `update campus.notification_jobs j
          set status = 'failed',
              last_error = coalesce(j.last_error, 'Worker lock expired after max attempts.'),
              updated_at = now()
        where j.channel = 'email'
          and j.status = 'sending'
          and j.updated_at <= $1::timestamptz - interval '5 minutes'
          and j.attempts >= j.max_attempts
          and ($2::uuid is null or j.org_id = $2::uuid)`,
      [nowIso, orgId]
    );

    const { rows } = await client.query<EmailJobRow>(
      `with due as (
         select j.id
           from campus.notification_jobs j
          where j.channel = 'email'
            and (
              (j.status in ('scheduled', 'queued') and j.next_run_at <= $1::timestamptz)
              or (j.status = 'sending' and j.updated_at <= $1::timestamptz - interval '5 minutes')
            )
            and ($2::uuid is null or j.org_id = $2::uuid)
          order by j.next_run_at asc, j.created_at asc
          limit $3
          for update skip locked
       ),
       updated as (
         update campus.notification_jobs j
            set status = 'sending',
                attempts = least(100, j.attempts + 1),
                updated_at = now()
           from due
          where j.id = due.id
          returning j.id, j.org_id, j.event_kind, j.recipient_user_id, j.recipient_email,
                    j.subject, j.body, j.template_data, j.attempts, j.max_attempts
       )
       select u.id, u.org_id, u.event_kind, u.recipient_user_id,
              coalesce(nullif(btrim(u.recipient_email), ''), usr.email) as recipient_email,
              u.subject, u.body, u.template_data, u.attempts, u.max_attempts,
              pref.email_enabled, pref.muted_categories
         from updated u
         left join campus.org_memberships mem
           on mem.org_id = u.org_id and mem.user_id = u.recipient_user_id and mem.status = 'active'
         left join public.users usr on usr.id = mem.user_id
         left join campus.notification_preferences pref
           on pref.org_id = u.org_id and pref.user_id = u.recipient_user_id`,
      [nowIso, orgId, batchSize]
    );
    return rows;
  });

  let sent = 0;
  let retried = 0;
  let failed = 0;
  let skippedPreference = 0;
  const jobs: EmailJobOutcome[] = [];

  for (const job of claimed) {
    const muted = Array.isArray(job.muted_categories) && job.muted_categories.includes(job.event_kind);
    if (job.email_enabled === false || muted) {
      const reason = muted
        ? 'Recipient muted this notification category.'
        : 'Recipient disabled email notifications.';
      await pool.query(
        `update campus.notification_jobs
            set status = 'skipped_preference',
                last_error = $2,
                updated_at = now()
          where id = $1`,
        [job.id, reason]
      );
      skippedPreference++;
      jobs.push({ id: job.id, status: 'skipped_preference', attempts: job.attempts, error: reason });
      continue;
    }

    const to = job.recipient_email?.trim();
    if (!to) {
      const reason = 'Missing recipient email address.';
      await pool.query(
        `update campus.notification_jobs
            set status = 'failed',
                last_error = $2,
                updated_at = now()
          where id = $1`,
        [job.id, reason]
      );
      failed++;
      jobs.push({ id: job.id, status: 'failed', attempts: job.attempts, error: reason });
      continue;
    }

    try {
      const html = renderNotificationEmailHtml(job, appUrl);
      const res = await fetchFn(RESEND_ENDPOINT, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendApiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: fromEmail,
          to,
          subject: job.subject,
          html,
        }),
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (!res.ok) {
        const detail = await res.text().catch(() => '');
        const msg = `Resend HTTP ${res.status}${detail ? `: ${detail.slice(0, 200)}` : ''}`;
        if (PERMANENT_RESEND_STATUSES.has(res.status)) {
          throw new PermanentResendError(res.status, msg);
        }
        throw new Error(msg);
      }

      await pool.query(
        `update campus.notification_jobs
            set status = 'sent',
                sent_at = now(),
                last_error = null,
                updated_at = now()
          where id = $1`,
        [job.id]
      );
      sent++;
      jobs.push({ id: job.id, status: 'sent', attempts: job.attempts });
      log('info', 'Email delivered', {
        jobId: job.id,
        orgId: job.org_id,
        eventKind: job.event_kind,
        attempt: job.attempts,
      });
    } catch (err) {
      const errorMsg = sanitizeErrorMessage(err, resendApiKey);
      const isPermanent = err instanceof PermanentResendError;
      if (isPermanent || job.attempts >= job.max_attempts) {
        await pool.query(
          `update campus.notification_jobs
              set status = 'failed',
                  last_error = $2,
                  updated_at = now()
            where id = $1`,
          [job.id, errorMsg]
        );
        failed++;
        jobs.push({ id: job.id, status: 'failed', attempts: job.attempts, error: errorMsg });
        log('error', 'Email delivery permanently failed', {
          jobId: job.id,
          orgId: job.org_id,
          eventKind: job.event_kind,
          attempt: job.attempts,
          maxAttempts: job.max_attempts,
          error: errorMsg,
        });
      } else {
        const delaySec = computeBackoffSeconds(job.attempts, baseBackoff, maxBackoff);
        const nextRunAt = new Date((opts.now?.getTime() ?? Date.now()) + delaySec * 1000).toISOString();
        await pool.query(
          `update campus.notification_jobs
              set status = 'queued',
                  next_run_at = $2::timestamptz,
                  last_error = $3,
                  updated_at = now()
            where id = $1`,
          [job.id, nextRunAt, errorMsg]
        );
        retried++;
        jobs.push({ id: job.id, status: 'queued', attempts: job.attempts, nextRunAt, error: errorMsg });
        log('warn', 'Email delivery failed; scheduled retry', {
          jobId: job.id,
          orgId: job.org_id,
          eventKind: job.event_kind,
          attempt: job.attempts,
          retryInSeconds: delaySec,
          error: errorMsg,
        });
      }
    }
  }

  return {
    configured: true,
    claimed: claimed.length,
    sent,
    retried,
    failed,
    skippedUnconfigured: 0,
    skippedPreference,
    jobs,
  };
}

/**
 * Optional BullMQ worker bootstrap (lazy-imports redis/logger so importing
 * processPendingEmailJobs stays side-effect free in unit tests & scripts).
 */
export async function startEmailWorker(pool: Pool) {
  const [{ Worker }, redisMod, loggerMod] = await Promise.all([
    import('bullmq'),
    import('../config/redis'),
    import('../config/logger'),
  ]);
  const redis = redisMod.default;
  const logger = loggerMod.default;

  const worker = new Worker(
    'email-notifications',
    async (job) => {
      const batchSize = typeof job.data?.batchSize === 'number' ? job.data.batchSize : 50;
      const orgId = typeof job.data?.orgId === 'string' ? job.data.orgId : undefined;
      return processPendingEmailJobs(pool, {
        batchSize,
        orgId,
        onLog: (level, message, meta) => logger[level](`[email.worker] ${message}`, meta),
      });
    },
    {
      connection: redis,
      concurrency: Math.max(1, Number(process.env.EMAIL_WORKER_CONCURRENCY) || 2),
    }
  );

  worker.on('failed', (job, err) => {
    logger.error('Email notification BullMQ job failed', {
      bullJobId: job?.id,
      error: sanitizeErrorMessage(err, process.env.RESEND_API_KEY),
    });
  });

  return worker;
}
