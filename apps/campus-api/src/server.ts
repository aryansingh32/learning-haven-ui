import dns from 'node:dns/promises';
import { env } from './env';
import { app } from './app';
import { pool } from './db';
import { logger } from './logger';
import { runScheduler } from './services/notify';

process.on('unhandledRejection', (reason) => {
  logger.error('Unhandled promise rejection', {
    error: reason instanceof Error ? reason : String(reason),
  });
});

async function probeStartupDatabase() {
  try {
    await pool.query('SELECT 1');
    logger.info('Postgres connected');
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const code = (err as { code?: string })?.code;
    let ipv6OnlyHint = false;
    try {
      const host = new URL(env.DATABASE_URL).hostname;
      const [v4, v6] = await Promise.all([
        dns.resolve4(host).catch(() => [] as string[]),
        dns.resolve6(host).catch(() => [] as string[]),
      ]);
      ipv6OnlyHint = v4.length === 0 && v6.length > 0;
    } catch {
      // Ignore DNS failures; report generic DB failure below.
    }
    if (code === 'SELF_SIGNED_CERT_IN_CHAIN' || /self[- ]signed certificate/i.test(msg)) {
      logger.error(
        `Postgres TLS verification failed at startup (SELF_SIGNED_CERT_IN_CHAIN). Download prod-ca-2021.crt from Supabase Dashboard -> Database -> SSL Configuration and set DATABASE_SSL_CA=/path/to/prod-ca-2021.crt in .env (recommended), or set DATABASE_SSL_REJECT_UNAUTHORIZED=false in local dev .env only. (${msg})`,
        { code }
      );
    } else if (ipv6OnlyHint) {
      logger.error(
        `Postgres connectivity failed at startup: DATABASE_URL host resolves only to IPv6 (no IPv4 A record) and TCP timed out. On IPv4-only networks, update DATABASE_URL in .env to a Supabase IPv4 Session/Transaction Pooler URL or local Docker Postgres. (${msg})`,
        { code }
      );
    } else {
      logger.error(`Postgres connectivity failed at startup: ${msg}`, { code });
    }
  }
}

const server = app.listen(env.PORT, () => {
  let supabaseHost: string | undefined;
  try { supabaseHost = new URL(env.SUPABASE_URL).host; } catch { /* ignore */ }
  logger.info('Forge Campus API listening', {
    port: env.PORT,
    nodeEnv: env.NODE_ENV,
    supabaseHost,
    hasServiceRoleKey: Boolean(env.SUPABASE_SERVICE_ROLE_KEY),
    hasAnonKey: Boolean(env.SUPABASE_ANON_KEY),
    hasJwtSecret: Boolean(env.SUPABASE_JWT_SECRET),
    hasJudge0: Boolean(env.JUDGE0_URL),
    hasResend: Boolean(env.RESEND_API_KEY),
    campusBaseDomain: env.CAMPUS_BASE_DOMAIN ?? null,
  });
  if (!env.SUPABASE_SERVICE_ROLE_KEY) {
    logger.warn('SUPABASE_SERVICE_ROLE_KEY is missing in Campus API env — creating college owner credentials and resetting passwords from Forge Admin will fail with 503 AUTH_ADMIN_UNCONFIGURED');
  }
  void probeStartupDatabase();
});

server.on('error', (err: NodeJS.ErrnoException) => {
  if (err.code === 'EADDRINUSE') {
    logger.error(`Port ${env.PORT} is already in use. Stop existing listeners (or run ./run-project.sh --replace) and retry.`);
  } else {
    logger.error('Campus API server error', { error: err.message, code: err.code });
  }
  process.exit(1);
});

// Optional in-process scheduler (one server instance only; otherwise use the cron endpoint).
if (env.SCHEDULER_MINUTES) {
  const timer = setInterval(() => {
    runScheduler().catch((err) => logger.error('Scheduler run failed', { error: err instanceof Error ? err : String(err) }));
  }, env.SCHEDULER_MINUTES * 60_000);
  timer.unref();
}

let shuttingDown = false;
const shutdown = () => {
  if (shuttingDown) return;
  shuttingDown = true;
  const forceExit = setTimeout(() => process.exit(0), 1500);
  forceExit.unref();
  server.closeAllConnections?.();
  server.close(() => pool.end().finally(() => process.exit(0)));
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
