import 'dotenv/config';
import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(5100),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  DATABASE_SSL_CA: z.string().min(1).optional(),
  DATABASE_SSL_REJECT_UNAUTHORIZED: z.enum(['true', 'false']).optional(),
  SUPABASE_URL: z.string().url('SUPABASE_URL must be a URL'),
  SUPABASE_JWT_SECRET: z.string().min(1).optional(),
  SUPABASE_ANON_KEY: z.string().min(1).optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1).optional(),
  CORS_ORIGINS: z.string().default('http://localhost:5173,http://localhost:5175'),
  // Each college's portal lives at <slug>.<CAMPUS_BASE_DOMAIN> (e.g. vit.forge.com).
  // Those origins are allowed on top of CORS_ORIGINS. In development, <slug>.localhost.
  CAMPUS_BASE_DOMAIN: z.string().trim().toLowerCase().regex(/^[a-z0-9.-]+$/).optional(),
  PG_POOL_MAX: z.coerce.number().default(10),
  PG_CONNECTION_TIMEOUT_MS: z.coerce.number().default(5_000),
  PG_IDLE_TIMEOUT_MS: z.coerce.number().default(30_000),
  // Code judge for coding questions (self-hosted Judge0 CE). Without
  // JUDGE0_URL, development runs code locally; production marks coding
  // answers "grading pending" until a judge is configured and staff regrade.
  JUDGE0_URL: z.string().url().optional(),
  JUDGE0_AUTH_TOKEN: z.string().min(1).optional(),
  JUDGE0_JS_LANGUAGE_ID: z.coerce.number().default(63),
  JUDGE0_PYTHON_LANGUAGE_ID: z.coerce.number().default(71),
  JUDGE0_JAVA_LANGUAGE_ID: z.coerce.number().default(62),
  JUDGE0_CPP_LANGUAGE_ID: z.coerce.number().default(54),
  JUDGE0_TIMEOUT_MS: z.coerce.number().default(20_000),
  // Notifications: reminders run when something calls POST /campus/internal/scheduler
  // with x-cron-secret (or every SCHEDULER_MINUTES inside the server). Email goes
  // out through Resend when RESEND_API_KEY is set; without it, notifications are in-app only.
  CRON_SECRET: z.string().min(16).optional(),
  // Dedicated HMAC secret for blind-marking opaque attempt tokens (min 32 chars).
  BLIND_TOKEN_SECRET: z.string().min(32).optional(),
  // Dedicated encryption/signing secret for W14 outbound webhook secrets (min 32 chars).
  WEBHOOK_SECRET_KEY: z.string().min(32).optional(),
  SCHEDULER_MINUTES: z.coerce.number().int().min(1).max(1440).optional(),
  RESEND_API_KEY: z.string().min(1).optional(),
  RESEND_FROM_EMAIL: z.string().default('Forge Campus <noreply@forge.dev>'),
  APP_URL: z.string().url().default('http://localhost:5173'),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid Campus API configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
export const corsOrigins = env.CORS_ORIGINS.split(',').map((o) => o.trim()).filter(Boolean);

const escapeRe = (v: string) => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const DEV_TAILSCALE_OR_LAN_ORIGIN_RE =
  /^https?:\/\/(?:localhost|127\.0\.0\.1|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3}|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d{1,3}\.\d{1,3}|[a-z0-9-]+(?:\.[a-z0-9-]+)*\.ts\.net)(?::\d{1,5})?$/i;
const DEV_WILDCARD_PORTAL_RE =
  /^http:\/\/[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.(?:\d{1,3}\.){3}\d{1,3}\.(?:nip|sslip)\.io(?::\d{1,5})?$/i;

/** A college subdomain of CAMPUS_BASE_DOMAIN: https only, except on localhost / dev wildcard Tailscale domains. */
export function isCollegeOrigin(origin: string, base = env.CAMPUS_BASE_DOMAIN): boolean {
  if (
    env.NODE_ENV !== 'production' &&
    (/^http:\/\/[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.localhost(?::\d{1,5})?$/i.test(origin) ||
      DEV_WILDCARD_PORTAL_RE.test(origin))
  ) {
    return true;
  }
  if (!base) return false;
  const isLoopback = base === 'localhost' || base === '127.0.0.1' || base === '[::1]';
  const scheme = isLoopback ? 'https?' : 'https';
  const port = isLoopback || env.NODE_ENV !== 'production' ? '(?::\\d{1,5})?' : '';
  return new RegExp(`^${scheme}://[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\\.${escapeRe(base)}${port}$`).test(origin);
}

export const allowOrigin = (origin: string | undefined, cb: (err: Error | null, allow?: boolean) => void) => {
  const isDevLocalOrTailscale = env.NODE_ENV !== 'production' && Boolean(origin && DEV_TAILSCALE_OR_LAN_ORIGIN_RE.test(origin));
  cb(null, !origin || isDevLocalOrTailscale || corsOrigins.includes(origin) || isCollegeOrigin(origin));
};
