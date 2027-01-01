// Two ways to touch the database, and the rule for choosing:
//
//   asUser(userId, fn)  — runs as Postgres role `authenticated` with the
//                         caller's JWT claims, so RLS decides every row.
//                         Use for ANY read or write a user asks for.
//   asSystem(fn)        — runs as the connection owner (bypasses RLS).
//                         Use only AFTER asUser has proven access, for data
//                         RLS deliberately hides from learners (questions with
//                         answers, attempt writes) — always by explicit ids.

import fs from 'fs';
import { Pool, PoolClient } from 'pg';
import { env } from './env';
import { logger } from './logger';

function isLoopbackDbUrl(rawUrl: string): boolean {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    return host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]';
  } catch {
    return false;
  }
}

function buildPgSslConfig() {
  if (/[?&]sslmode=disable\b/i.test(env.DATABASE_URL)) return undefined;
  const explicitTlsUrl = /[?&]sslmode=(require|verify-ca|verify-full)\b/i.test(env.DATABASE_URL);
  if (isLoopbackDbUrl(env.DATABASE_URL) && !explicitTlsUrl) return undefined;

  const requiresTls = Boolean(
    env.DATABASE_URL.includes('supabase.co') ||
    env.DATABASE_URL.includes('supabase.com') ||
    explicitTlsUrl ||
    env.DATABASE_SSL_CA ||
    env.DATABASE_SSL_REJECT_UNAUTHORIZED
  );
  if (!requiresTls) return undefined;

  const ca = env.DATABASE_SSL_CA
    ? env.DATABASE_SSL_CA.includes('BEGIN CERTIFICATE')
      ? env.DATABASE_SSL_CA.replace(/\\n/g, '\n')
      : fs.readFileSync(env.DATABASE_SSL_CA, 'utf8')
    : undefined;

  const rejectUnauthorized =
    env.DATABASE_SSL_REJECT_UNAUTHORIZED !== undefined
      ? env.DATABASE_SSL_REJECT_UNAUTHORIZED === 'true'
      : true;

  return ca ? { ca, rejectUnauthorized } : { rejectUnauthorized };
}

export const pool = new Pool({
  connectionString: env.DATABASE_URL,
  max: env.PG_POOL_MAX,
  connectionTimeoutMillis: env.PG_CONNECTION_TIMEOUT_MS,
  idleTimeoutMillis: env.PG_IDLE_TIMEOUT_MS,
  keepAlive: true,
  keepAliveInitialDelayMillis: 10_000,
  ssl: buildPgSslConfig(),
});

pool.on('error', (err) => logger.error('Idle Postgres client error', { error: err.message }));

export type Db = PoolClient;

async function inTransaction<T>(setup: (c: PoolClient) => Promise<unknown>, fn: (c: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('begin');
    await client.query("set local statement_timeout = '15s'");
    await setup(client);
    const result = await fn(client);
    await client.query('commit');
    return result;
  } catch (err) {
    await client.query('rollback').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export function asUser<T>(userId: string, fn: (c: PoolClient) => Promise<T>): Promise<T> {
  return inTransaction(async (c) => {
    // set_config(..., true) and SET LOCAL both end with the transaction, so a
    // pooled connection never carries one user's identity into the next request.
    await c.query(`select set_config('request.jwt.claims', $1, true)`, [
      JSON.stringify({ sub: userId, role: 'authenticated' }),
    ]);
    // Marks and re-evaluations are hidden from students' own direct (PostgREST)
    // reads; this marks the query as coming from this API, which applies the
    // release rules. PostgREST clients cannot set it.
    await c.query(`select set_config('app.campus_api', 'on', true)`);
    await c.query('set local role authenticated');
  }, fn);
}

export function asSystem<T>(fn: (c: PoolClient) => Promise<T>): Promise<T> {
  return inTransaction(async () => undefined, fn);
}
