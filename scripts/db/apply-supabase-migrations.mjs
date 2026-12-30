#!/usr/bin/env node
/**
 * Idempotently applies pending SQL migrations (>= 20261107) from
 * apps/api/supabase/migrations/ to the configured DATABASE_URL and records them
 * in supabase_migrations.schema_migrations.
 *
 * Usage:
 *   node scripts/db/apply-supabase-migrations.mjs
 *   node scripts/db/apply-supabase-migrations.mjs --check
 */

import dns from 'node:dns';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

dns.setDefaultResultOrder('ipv4first');

const require = createRequire(import.meta.url);
const REPO_ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const { Client } = require(require.resolve('pg', { paths: [path.join(REPO_ROOT, 'apps/campus-api'), REPO_ROOT] }));

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  const raw = fs.readFileSync(filePath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const eq = t.indexOf('=');
    if (eq <= 0) continue;
    const k = t.slice(0, eq).trim();
    const v = t.slice(eq + 1).trim().replace(/^(['"])(.*)\1$/, '$2');
    if (!(k in process.env)) process.env[k] = v;
  }
}

async function main() {
  const checkOnly = process.argv.includes('--check');
  loadEnvFile(path.join(REPO_ROOT, 'apps/api/.env'));
  loadEnvFile(path.join(REPO_ROOT, 'apps/campus-api/.env'));

  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) {
    console.error('DATABASE_URL is missing in environment or apps/api/.env.');
    process.exit(1);
  }

  const parsed = new URL(dbUrl);
  const isLoopback = ['127.0.0.1', 'localhost', '::1'].includes(parsed.hostname);
  const sslCaPath = process.env.DATABASE_SSL_CA;
  const rejectUnauth = process.env.DATABASE_SSL_REJECT_UNAUTHORIZED === 'false';
  const ssl = isLoopback
    ? false
    : sslCaPath && fs.existsSync(sslCaPath)
      ? { ca: fs.readFileSync(sslCaPath, 'utf8'), rejectUnauthorized: true }
      : rejectUnauth
        ? { rejectUnauthorized: false }
        : { rejectUnauthorized: false };

  const client = new Client({ connectionString: dbUrl, ssl, connectionTimeoutMillis: 15_000 });
  await client.connect();

  try {
    const smRes = await client.query(
      `select to_regclass('supabase_migrations.schema_migrations') as tbl`
    );
    if (!smRes.rows[0]?.tbl) {
      await client.query(`create schema if not exists supabase_migrations`);
      await client.query(
        `create table if not exists supabase_migrations.schema_migrations (
           version text primary key,
           statements text[],
           name text
         )`
      );
    }

    const appliedRows = await client.query(
      `select version from supabase_migrations.schema_migrations where version >= '20261107'`
    );
    const applied = new Set(appliedRows.rows.map((r) => r.version));

    const migDir = path.join(REPO_ROOT, 'apps/api/supabase/migrations');
    const pending = fs
      .readdirSync(migDir)
      .filter((f) => f.endsWith('.sql') && f >= '20261107')
      .sort()
      .map((file) => {
        const idx = file.indexOf('_');
        const version = idx > 0 ? file.slice(0, idx) : file.replace(/\.sql$/, '');
        const name = idx > 0 ? file.slice(idx + 1).replace(/\.sql$/, '') : version;
        return { file, version, name, fullPath: path.join(migDir, file) };
      })
      .filter((m) => !applied.has(m.version));

    if (pending.length === 0) {
      console.log('✓ Supabase migrations up to date (0 pending).');
      return;
    }

    if (checkOnly) {
      console.log(`Pending Supabase migrations (${pending.length}): ${pending.map((m) => m.file).join(', ')}`);
      process.exitCode = 2;
      return;
    }

    for (const mig of pending) {
      const sql = fs.readFileSync(mig.fullPath, 'utf8');
      console.log(`→ Applying migration ${mig.file}...`);
      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query(
          `insert into supabase_migrations.schema_migrations (version, name)
           values ($1, $2)
           on conflict (version) do nothing`,
          [mig.version, mig.name]
        );
        await client.query('COMMIT');
        console.log(`✓ Applied ${mig.file}`);
      } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw new Error(`Migration ${mig.file} failed: ${err?.message || err}`);
      }
    }
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error('Migration error:', err?.message || err);
  process.exit(1);
});
