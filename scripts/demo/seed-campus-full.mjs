#!/usr/bin/env node
/**
 * Idempotent CLI demo seeder for Forge Campus.
 * Populates a complete institutional workspace (academic structure, roles, question bank,
 * type studio specs, tests, exam builder rules, live/completed attempts, operations/admit cards,
 * evaluation rubrics & scorecards, results & SGPA/CGPA, security incidents & similarity,
 * analytics CO/PO & remedial plans, placements, notifications, webhooks/API keys, DPDP compliance,
 * college content & community) across every screen.
 *
 * Usage:
 *   node scripts/demo/seed-campus-full.mjs --org-slug demo
 *   DATABASE_URL="postgresql://postgres@127.0.0.1:54329/forge_db_test" node scripts/demo/seed-campus-full.mjs --local-pg --org-slug demo
 *
 * Safety:
 * - Never logs .env secrets, service-role keys, JWTs, or database passwords.
 * - Never modifies existing non-demo passwords; only creates missing @demo.forge.edu accounts
 *   with password Demo@12345.
 */

import crypto from 'node:crypto';
import dns from 'node:dns';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { seedFullCampusDomain } from './campus-demo-domain.mjs';

dns.setDefaultResultOrder('ipv4first');

const require = createRequire(import.meta.url);
const REPO_ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const { Client } = require(require.resolve('pg', { paths: [path.join(REPO_ROOT, 'apps/campus-api'), REPO_ROOT] }));

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  const raw = fs.readFileSync(filePath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim().replace(/^(['"])(.*)\1$/, '$2');
    if (!(key in process.env)) process.env[key] = val;
  }
}

function parseArgs(argv) {
  const args = { orgSlug: 'demo', localPg: false, apiUrl: '', ifEmpty: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--local-pg') args.localPg = true;
    else if (a === '--if-empty') args.ifEmpty = true;
    else if (a === '--org-slug' && argv[i + 1]) args.orgSlug = argv[++i].trim().toLowerCase();
    else if (a.startsWith('--org-slug=')) args.orgSlug = a.split('=')[1].trim().toLowerCase();
    else if (a === '--api-url' && argv[i + 1]) args.apiUrl = argv[++i].trim();
    else if (a.startsWith('--api-url=')) args.apiUrl = a.split('=')[1].trim();
  }
  return args;
}

const DEMO_PASSWORD = process.env.DEMO_PASSWORD || 'Demo@12345';

const PERSONAS = {
  owner: { email: 'owner@demo.forge.edu', name: 'Dr. Kavita Menon', role: 'owner', appRole: 'user' },
  principal: { email: 'principal@demo.forge.edu', name: 'Prof. S. Raghavan', role: 'principal', appRole: 'user' },
  admin: { email: 'admin@demo.forge.edu', name: 'Rohan Mehta', role: 'admin', appRole: 'user' },
  exam_controller: { email: 'controller@demo.forge.edu', name: 'Vikram Rao', role: 'exam_controller', appRole: 'user' },
  hod: { email: 'hod.cse@demo.forge.edu', name: 'Dr. Nandini Prasad', role: 'hod', appRole: 'user' },
  faculty: { email: 'faculty.dsa@demo.forge.edu', name: 'Dr. Ananya Sen', role: 'faculty', appRole: 'user' },
  faculty2: { email: 'faculty.dbms@demo.forge.edu', name: 'Prof. Arjun Krishnan', role: 'faculty', appRole: 'user' },
  evaluator: { email: 'evaluator@demo.forge.edu', name: 'Meera Iyer', role: 'evaluator', appRole: 'user' },
  evaluator2: { email: 'evaluator2@demo.forge.edu', name: 'Siddharth Nair', role: 'evaluator', appRole: 'user' },
  invigilator: { email: 'invigilator@demo.forge.edu', name: 'Karthik Bose', role: 'invigilator', appRole: 'user' },
  placement_officer: { email: 'tpo@demo.forge.edu', name: 'Sneha Kulkarni', role: 'placement_officer', appRole: 'user' },
  auditor: { email: 'auditor@demo.forge.edu', name: 'R. Venkatraman', role: 'auditor', appRole: 'user' },
  students: [
    { email: 'aarav.sharma@demo.forge.edu', name: 'Aarav Sharma', role: 'student', appRole: 'user', roll: '23CS001', section: 'A', cgpa: 9.2, backlogs: 0, tenth: 95, twelfth: 94 },
    { email: 'diya.patel@demo.forge.edu', name: 'Diya Patel', role: 'student', appRole: 'user', roll: '23CS002', section: 'A', cgpa: 8.6, backlogs: 0, tenth: 92, twelfth: 90 },
    { email: 'rohan.verma@demo.forge.edu', name: 'Rohan Verma', role: 'student', appRole: 'user', roll: '23CS003', section: 'A', cgpa: 8.1, backlogs: 0, tenth: 88, twelfth: 86 },
    { email: 'ananya.iyer@demo.forge.edu', name: 'Ananya Iyer', role: 'student', appRole: 'user', roll: '23CS004', section: 'A', cgpa: 7.5, backlogs: 0, tenth: 85, twelfth: 84 },
    { email: 'kabir.nair@demo.forge.edu', name: 'Kabir Nair', role: 'student', appRole: 'user', roll: '23CS005', section: 'B', cgpa: 6.1, backlogs: 2, tenth: 74, twelfth: 71 },
    { email: 'meera.joshi@demo.forge.edu', name: 'Meera Joshi', role: 'student', appRole: 'user', roll: '23CS006', section: 'B', cgpa: 7.8, backlogs: 0, tenth: 86, twelfth: 85 },
    { email: 'vikram.rao@demo.forge.edu', name: 'Vikram Rao', role: 'student', appRole: 'user', roll: '23CS007', section: 'B', cgpa: 6.9, backlogs: 1, tenth: 79, twelfth: 76 },
    { email: 'sana.khan@demo.forge.edu', name: 'Sana Khan', role: 'student', appRole: 'user', roll: '23CS008', section: 'B', cgpa: 5.8, backlogs: 2, tenth: 72, twelfth: 70 },
  ],
};

function signLocalJwt(userId, issuer, jwtSecret) {
  const b64 = (o) => Buffer.from(JSON.stringify(o), 'utf8').toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const h = b64({ alg: 'HS256', typ: 'JWT' });
  const p = b64({
    sub: userId,
    role: 'authenticated',
    aud: 'authenticated',
    iss: issuer,
    iat: now,
    exp: now + 7200,
  });
  const sig = crypto.createHmac('sha256', jwtSecret).update(`${h}.${p}`).digest('base64url');
  return `${h}.${p}.${sig}`;
}

async function ensureUser({ db, localPg, supabaseUrl, serviceKey, spec }) {
  const email = spec.email.toLowerCase();
  // Look up existing user by email first so we NEVER reset/overwrite existing passwords.
  const existing = (await db.query(`select id from auth.users where lower(email) = $1 limit 1`, [email])).rows[0];
  let userId = existing?.id;

  if (!userId) {
    if (localPg || !serviceKey || /supabase\.test/i.test(supabaseUrl)) {
      userId = crypto.randomUUID();
      await db.query(
        `insert into auth.users (id, email, email_confirmed_at) values ($1, $2, now()) on conflict do nothing`,
        [userId, email],
      );
    } else {
      const res = await fetch(`${supabaseUrl.replace(/\/+$/, '')}/auth/v1/admin/users`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: serviceKey,
          Authorization: `Bearer ${serviceKey}`,
        },
        body: JSON.stringify({
          email,
          password: DEMO_PASSWORD,
          email_confirm: true,
          user_metadata: { full_name: spec.name },
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json?.id) {
        userId = json.id;
      } else {
        // Fallback lookup in case GoTrue returned already-registered
        const retry = (await db.query(`select id from auth.users where lower(email) = $1 limit 1`, [email])).rows[0];
        if (!retry) throw new Error(`Failed creating Supabase auth user ${email}: HTTP ${res.status} ${JSON.stringify(json)}`);
        userId = retry.id;
      }
    }
  }

  await db.query(
    `insert into public.users (id, email, full_name, role, onboarding_completed)
     values ($1, $2, $3, $4, true)
     on conflict (id) do update set
       full_name = coalesce(nullif(public.users.full_name, ''), excluded.full_name),
       onboarding_completed = true`,
    [userId, email, spec.name, spec.appRole || 'user'],
  );

  return { ...spec, id: userId };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.localPg) {
    loadEnvFile(path.join(REPO_ROOT, 'apps/campus-api/.env'));
  }

  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) {
    console.error('DATABASE_URL is missing. Set DATABASE_URL or populate apps/campus-api/.env.');
    process.exit(1);
  }

  const parsedDbUrl = new URL(dbUrl);
  const rejectUnauth = process.env.DATABASE_SSL_REJECT_UNAUTHORIZED === 'false';
  const isLoopback = ['127.0.0.1', 'localhost', '::1'].includes(parsedDbUrl.hostname);
  const ssl = isLoopback ? false : rejectUnauth ? { rejectUnauthorized: false } : true;

  console.log(`• Target DB: ${parsedDbUrl.hostname}:${parsedDbUrl.port || 5432}/${parsedDbUrl.pathname.slice(1)}`);
  console.log(`• College slug: ${args.orgSlug} (${args.localPg ? 'local-pg' : 'supabase-auth'} mode)`);

  const db = new Client({ connectionString: dbUrl, ssl });
  await db.connect();

  let server = null;
  let apiBaseUrl = args.apiUrl ? args.apiUrl.replace(/\/+$/, '') : '';
  let jwtSecret = process.env.SUPABASE_JWT_SECRET || '';
  const supabaseUrl = process.env.SUPABASE_URL || 'http://supabase.test';
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

  try {
    // 1. Ensure target college exists (preserve existing org if present)
    let org = (
      await db.query(`select id, slug, name, email_domains from campus.organizations where slug = $1 limit 1`, [args.orgSlug])
    ).rows[0];
    if (args.ifEmpty && org) {
      const cnt = (await db.query(
        `select (select count(*)::int from campus.assignments where org_id = $1) as assignments,
                (select count(*)::int from campus.org_memberships where org_id = $1 and status = 'active') as members`,
        [org.id],
      )).rows[0];
      const hasDomain = Array.isArray(org.email_domains) && org.email_domains.includes(`${args.orgSlug}.forge.edu`);
      if ((cnt?.assignments ?? 0) >= 2 && (cnt?.members ?? 0) >= 6 && hasDomain) {
        console.log(`• Demo workspace "${args.orgSlug}" already seeded (${cnt.assignments} assignments, ${cnt.members} members). Pass --seed to re-sync.`);
        return;
      }
    }
    if (!org) {
      const inserted = await db.query(
        `insert into campus.organizations (slug, name, brand_color, status, seat_limit)
         values ($1, $2, '#2A63BC', 'active', 500)
         returning id, slug, name`,
        [args.orgSlug, args.orgSlug === 'demo' ? 'Forge Demo Institute of Technology' : `${args.orgSlug.toUpperCase()} Institute of Technology`],
      );
      org = inserted.rows[0];
      console.log(`• Created college: ${org.name} (${org.slug})`);
    } else {
      console.log(`• Using existing college: ${org.name} (${org.slug})`);
    }

    // 2. Ensure users & org memberships
    const ctx = { db, localPg: args.localPg, supabaseUrl, serviceKey };
    const staffKeys = [
      'owner',
      'principal',
      'admin',
      'exam_controller',
      'hod',
      'faculty',
      'faculty2',
      'evaluator',
      'evaluator2',
      'invigilator',
      'placement_officer',
      'auditor',
    ];
    const resolvedUsers = { students: [] };
    for (const k of staffKeys) {
      resolvedUsers[k] = await ensureUser({ ...ctx, spec: PERSONAS[k] });
    }
    for (const sSpec of PERSONAS.students) {
      resolvedUsers.students.push(await ensureUser({ ...ctx, spec: sSpec }));
    }

    const roleEnumRows = (await db.query(`SELECT unnest(enum_range(NULL::campus.org_role))::text AS r`)).rows.map((x) => x.r);
    const allMembers = [...staffKeys.map((k) => resolvedUsers[k]), ...resolvedUsers.students];
    for (const m of allMembers) {
      const role = roleEnumRows.includes(m.role) ? m.role : 'admin';
      await db.query(
        `insert into campus.org_memberships (org_id, user_id, role, roll_number, status)
         values ($1, $2, $3::campus.org_role, $4, 'active')
         on conflict (org_id, user_id) do update set status = 'active'`,
        [org.id, m.id, role, m.roll || null],
      );
    }

    // Check if there is an existing owner different from demo owner; keep them active too.
    console.log(`• Personas ensured: ${staffKeys.length} staff + ${resolvedUsers.students.length} students`);

    // 3. Obtain Campus API endpoint (boot ephemeral local Campus API app if none specified)
    if (!apiBaseUrl) {
      const appPath = path.join(REPO_ROOT, 'apps/campus-api/dist/app.js');
      if (!fs.existsSync(appPath)) {
        throw new Error('apps/campus-api/dist/app.js not built yet. Run: pnpm --filter @repo/campus-api build');
      }
      if (!jwtSecret) throw new Error('SUPABASE_JWT_SECRET is missing; required to sign local demo API requests.');
      if (!process.env.BLIND_TOKEN_SECRET || process.env.BLIND_TOKEN_SECRET.length < 32) {
        process.env.BLIND_TOKEN_SECRET = crypto.randomBytes(32).toString('hex');
      }
      if (!process.env.WEBHOOK_SECRET_KEY || process.env.WEBHOOK_SECRET_KEY.length < 32) {
        process.env.WEBHOOK_SECRET_KEY = crypto.randomBytes(32).toString('hex');
      }
      const { app } = require(appPath);
      await new Promise((resolve, reject) => {
        server = http.createServer(app);
        server.on('error', reject);
        server.listen(0, '127.0.0.1', () => {
          const addr = server.address();
          apiBaseUrl = `http://127.0.0.1:${addr.port}/campus/v1`;
          resolve();
        });
      });
    }

    const issuer = `${supabaseUrl.replace(/\/+$/, '')}/auth/v1`;
    const tokenCache = new Map();
    const apiReq = async (method, urlPath, userObj, body, extraHeaders = {}) => {
      let token = tokenCache.get(userObj.id);
      if (!token) {
        token = signLocalJwt(userObj.id, issuer, jwtSecret);
        tokenCache.set(userObj.id, token);
      }
      const res = await fetch(`${apiBaseUrl}${urlPath}`, {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
          ...extraHeaders,
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      const text = await res.text();
      let json = null;
      try { json = text ? JSON.parse(text) : null; } catch { /* non-json */ }
      return { status: res.status, json, text };
    };

    const notes = [];
    const summary = await seedFullCampusDomain({
      apiReq,
      db,
      orgId: org.id,
      orgSlug: org.slug,
      users: resolvedUsers,
      notes,
      log: (msg) => console.log(`  ✓ ${msg}`),
    });

    console.log('\nDemo workspace seeded successfully:');
    console.log(`  College:        ${org.name} (${org.slug})`);
    console.log(`  Staff logins:   principal@demo.forge.edu | controller@demo.forge.edu | faculty.dsa@demo.forge.edu | tpo@demo.forge.edu`);
    console.log(`  Student logins: aarav.sharma@demo.forge.edu | diya.patel@demo.forge.edu | kabir.nair@demo.forge.edu (Password: ${DEMO_PASSWORD})`);
    console.log(`  Open Assignment ID:      ${summary.openAssignmentId}`);
    console.log(`  Released Assignment ID:  ${summary.releasedAssignmentId}`);
    if (notes.length > 0) {
      console.log(`  Notes (${notes.length}):`);
      for (const n of notes) console.log(`    - ${n}`);
    }
  } finally {
    if (server) {
      server.closeAllConnections?.();
      await new Promise((r) => server.close(r));
    }
    await db.end();
  }
}

main().catch((err) => {
  console.error('Demo seed failed:', err?.message || err);
  process.exit(1);
});
