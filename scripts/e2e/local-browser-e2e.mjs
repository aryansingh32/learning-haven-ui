#!/usr/bin/env node
/**
 * Local-only Playwright E2E + Impeccable detect harness for Forge Campus, My College, and Admin Colleges.
 * - Clones disposable local `forge_db_test` on 127.0.0.1:54329 into `lh_e2e`, drops `lh_e2e` in finally.
 * - Never touches .env files, live/Supabase databases, or remote hosts (127.0.0.1 only).
 * - Exercises real headless Chrome (/usr/bin/google-chrome) with desktop (1440x900) and mobile (390x844).
 * - Runs `impeccable detect --cdp 9222` on key authenticated rendered screens.
 */

import { spawn, execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { seedFullCampusDomain } from '../demo/campus-demo-domain.mjs';

const require = createRequire(import.meta.url);
const REPO_ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const RESOLVE_PATHS = [REPO_ROOT, path.join(REPO_ROOT, 'apps/campus-api'), path.join(REPO_ROOT, 'apps/api')];
const { chromium } = require(require.resolve('playwright-core', { paths: RESOLVE_PATHS }));
const { Client } = require(require.resolve('pg', { paths: RESOLVE_PATHS }));
const OUT_DIR = process.env.E2E_OUT_DIR || '/home/unknown/.gemini/antigravity-cli/brain/f647149a-fccd-4463-b22f-e70b21c64bab/scratch/e2e';
const IMPECCABLE_BIN = '/home/unknown/.agents/skills/impeccable/scripts/impeccable';
const CHROME_PATH = '/usr/bin/google-chrome';

const PG_HOST = '127.0.0.1';
const PG_PORT = 54329;
const TEMPLATE_DB = 'forge_db_test';
const E2E_DB = 'lh_e2e';
const AUTH_PORT = 54399;
const API_PORT = 5109;
const CAMPUS_PORT = 5178;
const WEB_PORT = 5179;
const ADMIN_PORT = 5180;
const CDP_PORT = 9222;

const AUTH_URL = `http://127.0.0.1:${AUTH_PORT}`;
const API_URL = `http://127.0.0.1:${API_PORT}`;
const CAMPUS_APEX_URL = `http://localhost:${CAMPUS_PORT}`;
const CAMPUS_URL = `http://e2e-inst.localhost:${CAMPUS_PORT}`;
const WEB_URL = `http://127.0.0.1:${WEB_PORT}`;
const ADMIN_URL = `http://127.0.0.1:${ADMIN_PORT}`;

const JWT_SECRET = crypto.randomBytes(32).toString('hex');
const CRON_SECRET = crypto.randomBytes(24).toString('hex');
const BLIND_SECRET = crypto.randomBytes(32).toString('hex');
const WEBHOOK_SECRET = crypto.randomBytes(32).toString('hex');
const ISSUER = `${AUTH_URL}/auth/v1`;

const ORG_ID = 'e2e00000-0000-0000-0000-0000000000a1';
const USERS = {
  owner:             { id: 'e2e00000-0000-0000-0000-000000000001', email: 'owner@e2e.edu',      name: 'Priya Nair',       orgRole: 'owner',             appRole: 'user' },
  admin:             { id: 'e2e00000-0000-0000-0000-000000000002', email: 'admin@e2e.edu',      name: 'Rohan Mehta',      orgRole: 'admin',             appRole: 'user' },
  faculty:           { id: 'e2e00000-0000-0000-0000-000000000003', email: 'faculty@e2e.edu',    name: 'Dr. Ananya Sen',   orgRole: 'faculty',           appRole: 'user' },
  exam_controller:   { id: 'e2e00000-0000-0000-0000-000000000004', email: 'controller@e2e.edu', name: 'Vikram Rao',       orgRole: 'exam_controller',   appRole: 'user' },
  evaluator:         { id: 'e2e00000-0000-0000-0000-000000000005', email: 'evaluator@e2e.edu',  name: 'Meera Iyer',       orgRole: 'evaluator',         appRole: 'user' },
  invigilator:       { id: 'e2e00000-0000-0000-0000-000000000006', email: 'invig@e2e.edu',      name: 'Karthik Bose',     orgRole: 'invigilator',       appRole: 'user' },
  placement_officer: { id: 'e2e00000-0000-0000-0000-000000000007', email: 'tpo@e2e.edu',        name: 'Sneha Kulkarni',   orgRole: 'placement_officer', appRole: 'user' },
  student1:          { id: 'e2e00000-0000-0000-0000-000000000011', email: 'aarav@e2e.edu',      name: 'Aarav Sharma',     orgRole: 'student',           appRole: 'user', roll: '23CS001' },
  student2:          { id: 'e2e00000-0000-0000-0000-000000000012', email: 'diya@e2e.edu',       name: 'Diya Patel',       orgRole: 'student',           appRole: 'user', roll: '23CS002' },
  applicant:         { id: 'e2e00000-0000-0000-0000-000000000013', email: 'applicant@personal.example', name: 'Kabir Applicant', orgRole: null, appRole: 'user' },
  forgeAdmin:        { id: 'e2e00000-0000-0000-0000-000000000099', email: 'super@forge.local',  name: 'Forge Superadmin', orgRole: null,                appRole: 'super_admin' },
};

const BY_EMAIL = new Map(Object.values(USERS).map((u) => [u.email, u]));
const BY_ID = new Map(Object.values(USERS).map((u) => [u.id, u]));

function b64url(obj) {
  return Buffer.from(JSON.stringify(obj), 'utf8').toString('base64url');
}

function signJwt(userId, ttlSec = 3600) {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url({ alg: 'HS256', typ: 'JWT' });
  const payload = b64url({
    sub: userId,
    role: 'authenticated',
    aud: 'authenticated',
    iss: ISSUER,
    iat: now,
    exp: now + ttlSec,
  });
  const sig = crypto.createHmac('sha256', JWT_SECRET).update(`${header}.${payload}`).digest('base64url');
  return { token: `${header}.${payload}.${sig}`, exp: now + ttlSec };
}

function authSessionFor(user) {
  const { token, exp } = signJwt(user.id);
  return {
    access_token: token,
    refresh_token: `e2e-refresh:${user.id}`,
    expires_at: exp,
    expires_in: 3600,
    token_type: 'bearer',
    user: {
      id: user.id,
      email: user.email,
      full_name: user.name,
      role: user.appRole,
      aud: 'authenticated',
      app_metadata: { provider: 'email' },
      user_metadata: { full_name: user.name },
    },
  };
}

function decodeSubFromAuth(req) {
  const h = req.headers.authorization || '';
  if (!h.startsWith('Bearer ')) return null;
  const parts = h.slice(7).split('.');
  if (parts.length !== 3) return null;
  try {
    return JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')).sub || null;
  } catch {
    return null;
  }
}

function readJsonBody(req) {
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      try { resolve(raw ? JSON.parse(raw) : {}); } catch { resolve({}); }
    });
  });
}

function startAuthStub(unknownCalls) {
  return new Promise((resolve, reject) => {
    const server = http.createServer(async (req, res) => {
      res.setHeader('Access-Control-Allow-Origin', req.headers.origin || '*');
      res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, apikey, x-client-info, x-device-id, x-device-info, x-request-id');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }

      const url = new URL(req.url || '/', AUTH_URL);
      const send = (status, body) => {
        res.writeHead(status, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(body));
      };

      if (req.method === 'POST' && url.pathname === '/api/auth/signin') {
        const body = await readJsonBody(req);
        const user = BY_EMAIL.get(String(body.email || '').trim().toLowerCase());
        if (!user) return send(401, { error: 'Invalid credentials' });
        const session = authSessionFor(user);
        return send(200, { data: { session, user: session.user } });
      }
      if (req.method === 'POST' && url.pathname === '/api/auth/refresh') {
        const body = await readJsonBody(req);
        const rt = String(body.refresh_token || '');
        const userId = rt.startsWith('e2e-refresh:') ? rt.slice('e2e-refresh:'.length) : null;
        const user = BY_ID.get(userId);
        if (!user) return send(401, { error: 'Invalid refresh token' });
        const session = authSessionFor(user);
        return send(200, { data: { session, user: session.user } });
      }
      if (req.method === 'POST' && url.pathname === '/api/auth/signout') {
        return send(200, { ok: true });
      }
      if (req.method === 'GET' && url.pathname === '/api/users/me') {
        const sub = decodeSubFromAuth(req);
        const user = BY_ID.get(sub);
        if (!user) return send(401, { error: 'Unauthorized' });
        return send(200, {
          id: user.id,
          email: user.email,
          full_name: user.name,
          role: user.appRole,
          onboarding_completed: true,
          level: 3,
          xp: 420,
        });
      }
      if (req.method === 'GET' && url.pathname === '/auth/v1/user') {
        const sub = decodeSubFromAuth(req);
        const user = BY_ID.get(sub);
        if (!user) return send(401, { msg: 'Invalid token' });
        return send(200, authSessionFor(user).user);
      }
      if (req.method === 'POST' && url.pathname === '/auth/v1/token') {
        const body = await readJsonBody(req);
        const rt = String(body.refresh_token || '');
        const userId = rt.startsWith('e2e-refresh:') ? rt.slice('e2e-refresh:'.length) : null;
        const user = BY_ID.get(userId);
        if (!user) return send(401, { error: 'invalid_grant' });
        return send(200, authSessionFor(user));
      }
      if (req.method === 'POST' && url.pathname === '/auth/v1/logout') {
        return send(204, {});
      }
      if (req.method === 'GET' && url.pathname === '/api/notifications/unread-count') {
        return send(200, { data: { count: 0 } });
      }
      if (req.method === 'GET' && url.pathname === '/api/system/status') {
        return send(200, {
          success: true,
          data: {
            maintenance: { on: false, message: '' },
            signupsOpen: true,
            flags: {},
            announcements: [],
          },
        });
      }
      if (req.method === 'GET' && url.pathname === '/api/settings/public') {
        return send(200, { success: true, data: {} });
      }
      if (req.method === 'GET' && url.pathname === '/api/admin/dashboard') {
        return send(200, {
          total_users: 482,
          active_today: 74,
          new_users_today: 6,
          monthly_revenue: 84500,
          premium_users: 68,
          active_subscriptions: 61,
          retention_rate: 84,
          course_completion_rate: 71,
          ai_queries_today: 129,
          user_growth_pct: 12.4,
          revenue_growth_pct: 8.6,
          avg_xp: 410,
          referral_payouts: 2400,
          failed_payments: 0,
          flagged_referrals: 0,
          pending_feedback: 2,
          pending_withdrawals: 1,
        });
      }
      if (req.method === 'GET' && url.pathname === '/api/admin/health') {
        return send(200, { status: 'operational', services: [], responseTimes: [], errors: [] });
      }
      if (req.method === 'POST' && url.pathname === '/api/analytics/track') {
        return send(200, { success: true, data: { ok: true } });
      }
      if (req.method === 'GET' && (url.pathname === '/api/users/me/streaks' || url.pathname === '/api/gamification/me')) {
        return send(200, { data: { current_streak: 0, longest_streak: 0, xp: 420, level: 3 } });
      }
      unknownCalls.push(`${req.method} ${url.pathname}`);
      return send(200, { data: [] });
    });
    server.on('error', reject);
    server.listen(AUTH_PORT, '127.0.0.1', () => resolve(server));
  });
}

async function waitForHttp(url, timeoutMs = 60000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(5000) });
      if (r.status < 500) return;
    } catch { /* retry */ }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

function spawnTracked(procs, name, cmd, args, opts) {
  const child = spawn(cmd, args, { ...opts, stdio: ['ignore', 'pipe', 'pipe'] });
  const logs = [];
  const push = (d) => {
    const s = d.toString();
    if (logs.length < 40) logs.push(s.trimEnd());
  };
  child.stdout.on('data', push);
  child.stderr.on('data', push);
  procs.push({ name, child, logs });
  return child;
}

async function apiReq(method, urlPath, userKey, body, extraHeaders = {}) {
  const token = signJwt(USERS[userKey].id).token;
  const res = await fetch(`${API_URL}/campus/v1${urlPath}`, {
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
}

async function seedDatabase() {
  const adminDb = new Client({ host: PG_HOST, port: PG_PORT, user: 'postgres', database: 'postgres' });
  await adminDb.connect();
  await adminDb.query(`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()`, [E2E_DB]);
  await adminDb.query(`DROP DATABASE IF EXISTS ${E2E_DB}`);
  await adminDb.query(`CREATE DATABASE ${E2E_DB} TEMPLATE ${TEMPLATE_DB}`);
  await adminDb.end();

  const db = new Client({ host: PG_HOST, port: PG_PORT, user: 'postgres', database: E2E_DB });
  await db.connect();
  for (const u of Object.values(USERS)) {
    await db.query(`INSERT INTO auth.users (id, email, email_confirmed_at) VALUES ($1, $2, now())`, [u.id, u.email]);
    await db.query(`INSERT INTO public.users (id, email, full_name, role) VALUES ($1, $2, $3, $4)`, [u.id, u.email, u.name, u.appRole]);
  }
  await db.query(
    `INSERT INTO campus.organizations (id, slug, name, email_domains, brand_color, status) VALUES ($1, 'e2e-inst', 'E2E Institute of Technology', array['e2e.edu'], '#1E40AF', 'active')`,
    [ORG_ID]
  );
  // Check if exam_controller is valid enum in campus.org_role; fallback to admin/faculty if not
  const roleRows = (await db.query(`SELECT unnest(enum_range(NULL::campus.org_role))::text AS r`)).rows.map((x) => x.r);
  for (const u of Object.values(USERS)) {
    if (!u.orgRole) continue;
    const role = roleRows.includes(u.orgRole) ? u.orgRole : 'admin';
    await db.query(
      `INSERT INTO campus.org_memberships (org_id, user_id, role, roll_number, status) VALUES ($1, $2, $3, $4, 'active')`,
      [ORG_ID, u.id, role, u.roll || null]
    );
  }
  await db.end();
  return roleRows;
}

async function seedViaApi(seedNotes) {
  const db = new Client({ host: PG_HOST, port: PG_PORT, user: 'postgres', database: E2E_DB });
  await db.connect();
  try {
    return await seedFullCampusDomain({
      apiReq: (method, urlPath, userOrKey, body, extraHeaders = {}) => {
        const key = typeof userOrKey === 'string'
          ? userOrKey
          : Object.keys(USERS).find((k) => USERS[k].id === userOrKey?.id) || 'owner';
        return apiReq(method, urlPath, key, body, extraHeaders);
      },
      db,
      orgId: ORG_ID,
      orgSlug: 'e2e-inst',
      users: {
        owner: USERS.owner,
        admin: USERS.admin,
        exam_controller: USERS.exam_controller,
        faculty: USERS.faculty,
        faculty2: USERS.faculty,
        hod: USERS.faculty,
        evaluator: USERS.evaluator,
        evaluator2: USERS.faculty,
        invigilator: USERS.invigilator,
        placement_officer: USERS.placement_officer,
        students: [
          { ...USERS.student1, section: 'A', cgpa: 9.1, backlogs: 0, tenth: 94, twelfth: 92 },
          { ...USERS.student2, section: 'B', cgpa: 8.3, backlogs: 0, tenth: 88, twelfth: 86 },
        ],
      },
      notes: seedNotes,
    });
  } finally {
    await db.end();
  }
}

async function runImpeccableDetect(targetSubstr, filename) {
  return new Promise((resolve) => {
    const child = spawn(IMPECCABLE_BIN, ['detect', '--cdp', String(CDP_PORT), '--target', targetSubstr, '--json'], {
      cwd: REPO_ROOT,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let out = '';
    let err = '';
    child.stdout.on('data', (d) => (out += d.toString()));
    child.stderr.on('data', (d) => (err += d.toString()));
    const timer = setTimeout(() => { child.kill('SIGKILL'); }, 35000);
    child.on('close', (code) => {
      clearTimeout(timer);
      const outPath = path.join(OUT_DIR, filename);
      fs.writeFileSync(outPath, out || err || '{}');
      let parsed = null;
      try { parsed = JSON.parse(out); } catch { /* leave null */ }
      resolve({
        exitCode: code,
        file: outPath,
        count: Array.isArray(parsed?.findings) ? parsed.findings.length
          : Array.isArray(parsed) ? parsed.length : null,
        summary: parsed?.summary ?? null,
        err: code !== 0 && !parsed ? err.slice(0, 300) : null,
      });
    });
  });
}

async function auditPageState(page, label, viewport, shotName) {
  await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
  // Wait for lazy Suspense spinners ("Loading…") to settle so screenshots show real UI.
  await page.waitForFunction(() => {
    const h1 = document.querySelector('h1');
    const txt = (document.body.innerText || '').trim();
    return Boolean(h1) || (txt.length > 40 && !/^loading/i.test(txt));
  }, { timeout: 12000 }).catch(() => {});
  await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(450);
  const metrics = await page.evaluate(() => {
    const doc = document.documentElement;
    const h1 = document.querySelector('h1');
    const h2 = document.querySelector('h2');
    const bodyText = (document.body.innerText || '').trim();
    const brokenImages = Array.from(document.querySelectorAll('img')).filter((img) => !img.complete || img.naturalWidth === 0).map((i) => i.src);
    const controls = Array.from(document.querySelectorAll('a, button, input:not([type="hidden"]), select, textarea, [role="button"], [role="tab"]'))
      .filter((el) => {
        const style = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        return style.display !== 'none' && style.visibility !== 'hidden' && r.width > 0 && r.height > 0;
      });
    let under24 = 0;
    let under44 = 0;
    const under24Samples = [];
    for (const el of controls) {
      const r = el.getBoundingClientRect();
      if (r.height < 24 || r.width < 24) {
        under24++;
        if (under24Samples.length < 5) under24Samples.push(`${el.tagName}:${Math.round(r.width)}x${Math.round(r.height)}:${(el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 24)}`);
      }
      if (r.height < 44 || r.width < 44) under44++;
    }
    const unlabeledButtons = Array.from(document.querySelectorAll('button')).filter((b) => {
      const r = b.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return false;
      const name = (b.innerText || b.getAttribute('aria-label') || b.getAttribute('title') || '').trim();
      return !name;
    }).length;
    return {
      url: location.href,
      title: document.title,
      h1: h1?.textContent?.trim()?.slice(0, 80) || null,
      h2: h2?.textContent?.trim()?.slice(0, 80) || null,
      textLength: bodyText.length,
      hasAlert: Boolean(document.querySelector('[role="alert"]')),
      scrollWidth: doc.scrollWidth,
      clientWidth: doc.clientWidth,
      overflowX: doc.scrollWidth > doc.clientWidth + 1,
      brokenImages,
      controlCount: controls.length,
      under24,
      under24Samples,
      under44,
      unlabeledButtons,
      hasErrorBoundary: /something went wrong|page not found|could not load/i.test(bodyText),
    };
  });
  let screenshot = null;
  if (shotName) {
    screenshot = path.join(OUT_DIR, shotName);
    await page.screenshot({ path: screenshot, fullPage: viewport.width === 1440 && label.includes('shot') ? true : false });
  }
  return { label, viewport: `${viewport.width}x${viewport.height}`, ...metrics, screenshot };
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const procs = [];
  const unknownAuthCalls = [];
  const seedNotes = [];
  let authServer = null;
  let browser = null;

  const report = {
    startedAt: new Date().toISOString(),
    roleEnum: [],
    seedNotes,
    seed: null,
    campusRoutesDesktop: [],
    campusRoutesMobile: [],
    webRoutesDesktop: [],
    webRoutesMobile: [],
    adminRoutesDesktop: [],
    interactiveFlows: [],
    impeccableDetect: {},
    unknownAuthCalls,
  };

  try {
    console.log('[E2E] Cloning template DB into lh_e2e and seeding users...');
    report.roleEnum = await seedDatabase();

    console.log('[E2E] Starting local auth stub...');
    authServer = await startAuthStub(unknownAuthCalls);

    console.log('[E2E] Starting apps/campus-api on 5109...');
    spawnTracked(procs, 'campus-api', process.execPath, [path.join(REPO_ROOT, 'apps/campus-api/dist/server.js')], {
      cwd: '/tmp',
      env: {
        PATH: process.env.PATH,
        HOME: process.env.HOME,
        NODE_ENV: 'development',
        PORT: String(API_PORT),
        DATABASE_URL: `postgresql://postgres@${PG_HOST}:${PG_PORT}/${E2E_DB}`,
        SUPABASE_URL: AUTH_URL,
        SUPABASE_JWT_SECRET: JWT_SECRET,
        CORS_ORIGINS: `${CAMPUS_APEX_URL},${CAMPUS_URL},${WEB_URL},${ADMIN_URL}`,
        CAMPUS_BASE_DOMAIN: 'localhost',
        CRON_SECRET,
        BLIND_TOKEN_SECRET: BLIND_SECRET,
        WEBHOOK_SECRET_KEY: WEBHOOK_SECRET,
        APP_URL: WEB_URL,
      },
    });
    await waitForHttp(`${API_URL}/ready`);

    console.log('[E2E] Seeding college domain via Campus API...');
    report.seed = await seedViaApi(seedNotes);
    console.log('[E2E] Seed done. Notes:', seedNotes.length);
    if (seedNotes.length) console.log('[E2E] Seed notes:\n  - ' + seedNotes.join('\n  - '));

    console.log('[E2E] Starting Vite servers (campus:5178, web:5179, admin:5180)...');
    const viteBin = (appDir) => path.join(REPO_ROOT, appDir, 'node_modules/.bin/vite');
    spawnTracked(procs, 'campus-ui', viteBin('apps/campus'), ['--host', '127.0.0.1', '--port', String(CAMPUS_PORT), '--strictPort'], {
      cwd: path.join(REPO_ROOT, 'apps/campus'),
      env: {
        ...process.env,
        FORGE_API_URL: AUTH_URL,
        CAMPUS_API_URL: API_URL,
        VITE_FORGE_ADMIN_URL: ADMIN_URL,
        VITE_STUDENT_APP_URL: WEB_URL,
      },
    });
    spawnTracked(procs, 'web-ui', viteBin('apps/web'), ['--host', '127.0.0.1', '--port', String(WEB_PORT), '--strictPort'], {
      cwd: path.join(REPO_ROOT, 'apps/web'),
      env: {
        ...process.env,
        CAMPUS_API_URL: API_URL,
        API_PROXY_TARGET: AUTH_URL,
        VITE_API_BASE_URL: '/api',
        VITE_CAMPUS_API_URL: '/campus/v1',
        VITE_SUPABASE_URL: AUTH_URL,
        VITE_SUPABASE_ANON_KEY: 'local-e2e-anon',
      },
    });
    spawnTracked(procs, 'admin-ui', viteBin('apps/admin'), ['--host', '127.0.0.1', '--port', String(ADMIN_PORT), '--strictPort'], {
      cwd: path.join(REPO_ROOT, 'apps/admin'),
      env: {
        ...process.env,
        VITE_API_URL: `${AUTH_URL}/api`,
        VITE_CAMPUS_API_URL: `${API_URL}/campus/v1`,
        VITE_CAMPUS_PORTAL_URL: `${CAMPUS_URL}`,
      },
    });

    await Promise.all([
      waitForHttp(CAMPUS_APEX_URL),
      waitForHttp(WEB_URL),
      waitForHttp(ADMIN_URL),
    ]);

    console.log('[E2E] Launching Chrome with CDP on 9222...');
    browser = await chromium.launch({
      executablePath: CHROME_PATH,
      headless: true,
      args: [
        `--remote-debugging-port=${CDP_PORT}`,
        '--remote-debugging-address=127.0.0.1',
        '--no-sandbox',
        '--disable-dev-shm-usage',
        '--disable-gpu-sandbox',
      ],
    });

    const attachMonitors = (page) => {
      const bucket = { consoleErrors: [], pageErrors: [], httpErrors: [] };
      page.on('console', (msg) => {
        if (msg.type() === 'error') bucket.consoleErrors.push(msg.text().slice(0, 240));
      });
      page.on('pageerror', (err) => bucket.pageErrors.push(String(err).slice(0, 240)));
      page.on('response', (res) => {
        const st = res.status();
        const u = res.url();
        if (st >= 400 && !u.includes('favicon')) {
          bucket.httpErrors.push(`${st} ${u.replace(/^http:\/\/(?:127\.0\.0\.1|(?:[a-z0-9-]+\.)?localhost):\d+/, '')}`);
        }
      });
      return bucket;
    };

    const s = report.seed;
    const campusRoutes = [
      ['overview', `/o/${ORG_ID}/overview`, 'campus-overview.png'],
      ['guide', `/o/${ORG_ID}/guide`, 'campus-guide.png'],
      ['academic', `/o/${ORG_ID}/academic`, 'campus-academic.png'],
      ['roles', `/o/${ORG_ID}/roles`, null],
      ['people', `/o/${ORG_ID}/people`, 'campus-people.png'],
      ['batches', `/o/${ORG_ID}/batches`, null],
      ['tests', `/o/${ORG_ID}/tests`, null],
      ['test-editor', `/o/${ORG_ID}/tests/${s.testId}`, null],
      ['question-bank', `/o/${ORG_ID}/question-bank`, 'campus-qbank.png'],
      ['question-types', `/o/${ORG_ID}/question-types`, null],
      ['exam-builder', `/o/${ORG_ID}/exam-builder`, 'campus-exam-builder.png'],
      ['exam-templates', `/o/${ORG_ID}/exam-templates`, null],
      ['operations', `/o/${ORG_ID}/operations`, 'campus-operations.png'],
      ['controller', `/o/${ORG_ID}/controller`, null],
      ['evaluation', `/o/${ORG_ID}/evaluation`, 'campus-evaluation.png'],
      ['results', `/o/${ORG_ID}/results`, 'campus-results.png'],
      ['security', `/o/${ORG_ID}/security`, 'campus-security.png'],
      ['analytics-hub', `/o/${ORG_ID}/analytics-hub`, 'campus-analytics.png'],
      ['placement-hub', `/o/${ORG_ID}/placement-hub`, 'campus-placement.png'],
      ['notifications', `/o/${ORG_ID}/notifications`, null],
      ['integrations', `/o/${ORG_ID}/integrations`, null],
      ['compliance', `/o/${ORG_ID}/compliance`, null],
      ['assignments', `/o/${ORG_ID}/assignments`, null],
      ['assignment-results', `/o/${ORG_ID}/assignments/${s.releasedAssignmentId}`, null],
      ['assignment-live', `/o/${ORG_ID}/assignments/${s.openAssignmentId}/live`, null],
      ['assignment-marking', `/o/${ORG_ID}/assignments/${s.releasedAssignmentId}/marking`, null],
      ['assignment-analysis', `/o/${ORG_ID}/assignments/${s.releasedAssignmentId}/analysis`, null],
      ['assignment-integrity', `/o/${ORG_ID}/assignments/${s.releasedAssignmentId}/integrity`, null],
      ['insights', `/o/${ORG_ID}/insights`, null],
      ['activity', `/o/${ORG_ID}/activity`, null],
      ['placements', `/o/${ORG_ID}/placements`, null],
      ['courses', `/o/${ORG_ID}/courses`, null],
      ['content', `/o/${ORG_ID}/content`, null],
      ['community', `/o/${ORG_ID}/community`, null],
      ['settings', `/o/${ORG_ID}/settings`, null],
    ];

    // ── 0. Bare Apex Host Landing Page + Subdomain Enforcement ────────────────
    const apexCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const apexPage = await apexCtx.newPage();
    const apexMon = attachMonitors(apexPage);
    await apexPage.goto(CAMPUS_APEX_URL, { waitUntil: 'networkidle' });
    const landingRes = await auditPageState(apexPage, 'campus-landing-apex', { width: 1440, height: 900 }, 'campus-landing.png');
    landingRes.consoleErrors = [...apexMon.consoleErrors];
    landingRes.pageErrors = [...apexMon.pageErrors];
    landingRes.httpErrors = [...apexMon.httpErrors];
    report.campusRoutesDesktop.push(landingRes);

    report.impeccableDetect.campus_landing_apex = await runImpeccableDetect(
      `${CAMPUS_APEX_URL}/`,
      'detect-campus-landing.json',
    );

    apexMon.consoleErrors.length = 0; apexMon.pageErrors.length = 0; apexMon.httpErrors.length = 0;
    await apexPage.setViewportSize({ width: 390, height: 844 });
    await apexPage.goto(CAMPUS_APEX_URL, { waitUntil: 'domcontentloaded' });
    const apexMob = await auditPageState(apexPage, 'campus-landing-mobile', { width: 390, height: 844 }, 'campus-landing-390.png');
    apexMob.consoleErrors = [...apexMon.consoleErrors];
    apexMob.pageErrors = [...apexMon.pageErrors];
    apexMob.httpErrors = [...apexMon.httpErrors];
    report.campusRoutesMobile.push(apexMob);

    // Direct workspace URL without subdomain must stay on apex landing page (no tenant leakage).
    await apexPage.setViewportSize({ width: 1440, height: 900 });
    await apexPage.goto(`${CAMPUS_APEX_URL}/o/${ORG_ID}/overview`, { waitUntil: 'networkidle' });
    const blockedApexWorkspace = !apexPage.url().includes('/o/') && await apexPage.locator('#college-slug-input').isVisible().catch(() => false);

    // Subdomain finder resolves e2e-inst and navigates onto its college subdomain portal.
    let subdomainNavigated = false;
    try {
      await apexPage.fill('#college-slug-input', 'e2e-inst');
      await apexPage.click('button[type="submit"]');
      await apexPage.waitForURL(new RegExp(`^http://e2e-inst\\.localhost:${CAMPUS_PORT}/`), { timeout: 10000 });
      subdomainNavigated = true;
    } catch {
      subdomainNavigated = false;
    }
    report.interactiveFlows.push({
      flow: 'campus-apex-landing-and-subdomain-lock',
      passed: Boolean(blockedApexWorkspace && subdomainNavigated && landingRes.consoleErrors.length === 0 && landingRes.httpErrors.length === 0),
      detail: `blockedApex=${blockedApexWorkspace} navigated=${subdomainNavigated} landingH1=${landingRes.h1}`,
    });
    await apexCtx.close();

    // ── 1. Campus Desktop (1440x900) on College Subdomain + Login Flow ───────
    const campusCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const cPage = await campusCtx.newPage();
    let cMon = attachMonitors(cPage);

    console.log('[E2E] Campus login flow on college subdomain...');
    await cPage.goto(CAMPUS_URL, { waitUntil: 'networkidle' });
    await cPage.screenshot({ path: path.join(OUT_DIR, 'campus-login.png') });
    await cPage.fill('#email', USERS.owner.email);
    await cPage.fill('#password', 'local-e2e-password');
    await cPage.click('button[type="submit"]');
    await cPage.waitForURL(new RegExp(`/o/${ORG_ID}/overview`), { timeout: 15000 });
    report.interactiveFlows.push({
      flow: 'campus-login',
      passed: true,
      detail: cPage.url(),
    });

    for (const [label, route, shot] of campusRoutes) {
      cMon.consoleErrors.length = 0;
      cMon.pageErrors.length = 0;
      cMon.httpErrors.length = 0;
      await cPage.goto(`${CAMPUS_URL}${route}`, { waitUntil: 'domcontentloaded' });
      const res = await auditPageState(cPage, label, { width: 1440, height: 900 }, shot);
      res.consoleErrors = [...cMon.consoleErrors];
      res.pageErrors = [...cMon.pageErrors];
      res.httpErrors = [...cMon.httpErrors];
      report.campusRoutesDesktop.push(res);

      // Run impeccable detect on 4 flagship Campus screens
      if (['overview', 'question-bank', 'exam-builder', 'results'].includes(label)) {
        console.log(`[E2E] Running impeccable detect on Campus ${label}...`);
        report.impeccableDetect[`campus_${label}`] = await runImpeccableDetect(route, `detect-campus-${label}.json`);
      }
    }

    // ── Interactive Flow: Academic Campuses & Depts lists seeded CSE dept ─────
    try {
      await cPage.goto(`${CAMPUS_URL}/o/${ORG_ID}/academic`, { waitUntil: 'networkidle' });
      const deptsTab = cPage.getByRole('tab', { name: /campuses.*depts|department/i }).first();
      if (await deptsTab.isVisible({ timeout: 5000 }).catch(() => false)) await deptsTab.click();
      const hasCse = await cPage.getByText(/Computer Science/i).first().waitFor({ state: 'visible', timeout: 6000 }).then(() => true).catch(() => false);
      report.interactiveFlows.push({ flow: 'campus-academic-lists-seeded-dept', passed: hasCse, detail: hasCse ? 'CSE visible' : 'CSE not visible' });
    } catch (e) {
      report.interactiveFlows.push({ flow: 'campus-academic-lists-seeded-dept', passed: false, detail: String(e) });
    }

    // ── Interactive Flow: Question Bank renders seeded item as Owner (no 500) ──
    try {
      await cPage.goto(`${CAMPUS_URL}/o/${ORG_ID}/question-bank`, { waitUntil: 'networkidle' });
      const hasSeedQ = await cPage.locator('table').getByText(/Binary search complexity/i).first().waitFor({ state: 'visible', timeout: 8000 }).then(() => true).catch(() => false);
      report.interactiveFlows.push({ flow: 'campus-qbank-owner-lists-question', passed: hasSeedQ, detail: hasSeedQ ? 'Binary search complexity visible' : 'Missing or failed' });
    } catch (e) {
      report.interactiveFlows.push({ flow: 'campus-qbank-owner-lists-question', passed: false, detail: String(e) });
    }

    // ── 2. Campus Mobile (390x844) key routes ─────────────────────────────────
    await cPage.setViewportSize({ width: 390, height: 844 });
    for (const [label, route, shot] of [
      ['overview-mobile', `/o/${ORG_ID}/overview`, 'campus-overview-390.png'],
      ['question-bank-mobile', `/o/${ORG_ID}/question-bank`, 'campus-qbank-390.png'],
      ['exam-builder-mobile', `/o/${ORG_ID}/exam-builder`, null],
      ['results-mobile', `/o/${ORG_ID}/results`, 'campus-results-390.png'],
      ['operations-mobile', `/o/${ORG_ID}/operations`, null],
      ['security-mobile', `/o/${ORG_ID}/security`, null],
    ]) {
      cMon.consoleErrors.length = 0; cMon.pageErrors.length = 0; cMon.httpErrors.length = 0;
      await cPage.goto(`${CAMPUS_URL}${route}`, { waitUntil: 'domcontentloaded' });
      const res = await auditPageState(cPage, label, { width: 390, height: 844 }, shot);
      res.consoleErrors = [...cMon.consoleErrors];
      res.pageErrors = [...cMon.pageErrors];
      res.httpErrors = [...cMon.httpErrors];
      report.campusRoutesMobile.push(res);
    }
    await campusCtx.close();

    // ── 3. Student Web (/college) Desktop (1440x900) + Exam Sitting Flow ─────
    const webCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const wPage = await webCtx.newPage();
    const wMon = attachMonitors(wPage);

    const s1Session = authSessionFor(USERS.student1);
    await wPage.goto(`${WEB_URL}/login`, { waitUntil: 'domcontentloaded' });
    await wPage.evaluate((sess) => {
      localStorage.setItem('auth_token', sess.access_token);
      localStorage.setItem('auth_refresh_token', sess.refresh_token);
    }, s1Session);

    for (const [label, route, shot] of [
      ['college-overview', '/college', 'web-college-overview.png'],
      ['college-tests', '/college/tests', 'web-college-tests.png'],
      ['college-learn', '/college/learn', null],
      ['college-results', '/college/results', 'web-college-results.png'],
      ['college-placements', '/college/placements', null],
    ]) {
      wMon.consoleErrors.length = 0; wMon.pageErrors.length = 0; wMon.httpErrors.length = 0;
      await wPage.goto(`${WEB_URL}${route}`, { waitUntil: 'domcontentloaded' });
      const res = await auditPageState(wPage, label, { width: 1440, height: 900 }, shot);
      res.consoleErrors = [...wMon.consoleErrors];
      res.pageErrors = [...wMon.pageErrors];
      res.httpErrors = [...wMon.httpErrors];
      report.webRoutesDesktop.push(res);
      if (label === 'college-overview') {
        console.log('[E2E] Running impeccable detect on Web /college...');
        report.impeccableDetect.web_college = await runImpeccableDetect('/college', 'detect-web-college.json');
      }
    }

    // Student full-screen exam flow on /college/tests/:openAssignmentId
    try {
      wMon.consoleErrors.length = 0; wMon.pageErrors.length = 0; wMon.httpErrors.length = 0;
      await wPage.goto(`${WEB_URL}/college/tests/${s.openAssignmentId}`, { waitUntil: 'networkidle' });
      await wPage.waitForSelector('h1', { timeout: 10000 }).catch(() => {});
      await wPage.screenshot({ path: path.join(OUT_DIR, 'web-exam-start.png') });
      // Tick any pre-exam instruction/integrity acknowledgment checkboxes before clicking Start.
      const cbs = wPage.locator('input[type="checkbox"], [role="checkbox"]');
      const cbCount = await cbs.count();
      for (let i = 0; i < cbCount; i++) {
        const cb = cbs.nth(i);
        const checked = await cb.getAttribute('aria-checked').catch(() => null);
        if (checked !== 'true') await cb.click().catch(() => {});
      }
      const startBtn = wPage.getByRole('button', { name: /start test|begin|resume|continue/i }).first();
      if (await startBtn.isEnabled({ timeout: 5000 }).catch(() => false)) {
        await startBtn.click();
        await wPage.waitForTimeout(1000);
      }
      await wPage.screenshot({ path: path.join(OUT_DIR, 'web-exam-player.png') });
      const examState = await auditPageState(wPage, 'exam-player', { width: 1440, height: 900 }, null);
      examState.consoleErrors = [...wMon.consoleErrors];
      examState.pageErrors = [...wMon.pageErrors];
      examState.httpErrors = [...wMon.httpErrors];
      report.webRoutesDesktop.push(examState);

      console.log('[E2E] Running impeccable detect on Web Exam Player...');
      report.impeccableDetect.web_exam_player = await runImpeccableDetect(`/college/tests/${s.openAssignmentId}`, 'detect-web-exam-player.json');

      // Try answering first MCQ option if visible
      const radio = wPage.locator('input[type="radio"], [role="radio"]').first();
      const radioVisible = await radio.isVisible({ timeout: 3000 }).catch(() => false);
      if (radioVisible) await radio.click();
      await wPage.waitForTimeout(400);
      // Try mark for review if visible
      const markBtn = wPage.getByRole('button', { name: /mark for review|review/i }).first();
      const markVisible = await markBtn.isVisible().catch(() => false);
      if (markVisible) await markBtn.click();
      // Check clear response
      const clearBtn = wPage.getByRole('button', { name: /clear/i }).first();
      const clearVisible = await clearBtn.isVisible().catch(() => false);
      report.interactiveFlows.push({
        flow: 'student-exam-enter-and-controls',
        passed: examState.textLength > 100 && examState.pageErrors.length === 0,
        detail: `text=${examState.textLength} radio=${radioVisible} mark=${markVisible} clear=${clearVisible} httpErrors=${examState.httpErrors.length}`,
      });
    } catch (e) {
      report.interactiveFlows.push({ flow: 'student-exam-enter-and-controls', passed: false, detail: String(e) });
    }

    // Student mobile (390x844)
    await wPage.setViewportSize({ width: 390, height: 844 });
    for (const [label, route, shot] of [
      ['college-overview-mobile', '/college', 'web-college-overview-390.png'],
      ['college-tests-mobile', '/college/tests', 'web-college-tests-390.png'],
      ['college-results-mobile', '/college/results', 'web-college-results-390.png'],
    ]) {
      wMon.consoleErrors.length = 0; wMon.pageErrors.length = 0; wMon.httpErrors.length = 0;
      await wPage.goto(`${WEB_URL}${route}`, { waitUntil: 'domcontentloaded' });
      const res = await auditPageState(wPage, label, { width: 390, height: 844 }, shot);
      res.consoleErrors = [...wMon.consoleErrors];
      res.pageErrors = [...wMon.pageErrors];
      res.httpErrors = [...wMon.httpErrors];
      report.webRoutesMobile.push(res);
    }
    await webCtx.close();

    // Student2 released result page check
    const web2Ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const w2Page = await web2Ctx.newPage();
    const w2Mon = attachMonitors(w2Page);
    const s2Session = authSessionFor(USERS.student2);
    await w2Page.goto(`${WEB_URL}/login`, { waitUntil: 'domcontentloaded' });
    await w2Page.evaluate((sess) => {
      localStorage.setItem('auth_token', sess.access_token);
      localStorage.setItem('auth_refresh_token', sess.refresh_token);
    }, s2Session);
    await w2Page.goto(`${WEB_URL}/college/attempts/${s.s2AttemptId}`, { waitUntil: 'domcontentloaded' });
    const attRes = await auditPageState(w2Page, 'college-attempt-result', { width: 1440, height: 900 }, 'web-attempt-result.png');
    attRes.consoleErrors = [...w2Mon.consoleErrors];
    attRes.pageErrors = [...w2Mon.pageErrors];
    attRes.httpErrors = [...w2Mon.httpErrors];
    report.webRoutesDesktop.push(attRes);
    await web2Ctx.close();

    // ── 3b. College Email Join Request End-to-End Flow (Web -> Campus -> Web) ─
    let joinRequestFlowPassed = false;
    let joinRequestFlowDetail = 'not started';
    try {
      const appWebCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const awPage = await appWebCtx.newPage();
      const awMon = attachMonitors(awPage);
      const appSess = authSessionFor(USERS.applicant);
      await awPage.goto(`${WEB_URL}/login`, { waitUntil: 'domcontentloaded' });
      await awPage.evaluate((sess) => {
        localStorage.setItem('auth_token', sess.access_token);
        localStorage.setItem('auth_refresh_token', sess.refresh_token);
      }, appSess);

      await awPage.goto(`${WEB_URL}/settings/college`, { waitUntil: 'networkidle' });
      await awPage.waitForSelector('#college-email-input', { timeout: 10000 });
      await awPage.fill('#college-email-input', 'kabir.applicant@e2e.edu');
      await awPage.getByText(/E2E Institute of Technology/i).first().waitFor({ state: 'visible', timeout: 8000 });
      await awPage.fill('#college-roll-input', '23CS099');
      await awPage.fill('#college-note-input', 'CSE transfer student request');
      await awPage.screenshot({ path: path.join(OUT_DIR, 'web-settings-college.png') });
      const settingsRes = await auditPageState(awPage, 'web-settings-college', { width: 1440, height: 900 }, null);
      settingsRes.consoleErrors = [...awMon.consoleErrors];
      settingsRes.pageErrors = [...awMon.pageErrors];
      settingsRes.httpErrors = [...awMon.httpErrors];
      report.webRoutesDesktop.push(settingsRes);

      await awPage.getByRole('button', { name: /send join request/i }).click();
      await awPage.getByText(/Pending approval/i).first().waitFor({ state: 'visible', timeout: 8000 });

      // Mobile 390px view check on /settings/college
      await awPage.setViewportSize({ width: 390, height: 844 });
      const settingsMob = await auditPageState(awPage, 'web-settings-college-mobile', { width: 390, height: 844 }, 'web-settings-college-390.png');
      settingsMob.consoleErrors = [...awMon.consoleErrors];
      settingsMob.pageErrors = [...awMon.pageErrors];
      settingsMob.httpErrors = [...awMon.httpErrors];
      report.webRoutesMobile.push(settingsMob);
      await awPage.setViewportSize({ width: 1440, height: 900 });

      // Campus owner approves from People -> Waiting to join, assigning Dept + Batch + Section + Course
      const ownerCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const coPage = await ownerCtx.newPage();
      const coMon = attachMonitors(coPage);
      await coPage.goto(CAMPUS_URL, { waitUntil: 'networkidle' });
      await coPage.fill('#email', USERS.owner.email);
      await coPage.fill('#password', 'local-e2e-password');
      await coPage.click('button[type="submit"]');
      await coPage.waitForURL(new RegExp(`/o/${ORG_ID}/overview`), { timeout: 15000 });
      await coPage.goto(`${CAMPUS_URL}/o/${ORG_ID}/people`, { waitUntil: 'networkidle' });
      await coPage.getByRole('tab', { name: /waiting to join/i }).click();
      await coPage.getByText('kabir.applicant@e2e.edu').waitFor({ state: 'visible', timeout: 8000 });
      await coPage.getByRole('button', { name: /^approve$/i }).first().click();
      await coPage.waitForSelector('#jr-batch', { timeout: 5000 });
      if (s.deptId) await coPage.selectOption('#jr-dept', s.deptId).catch(() => {});
      if (s.batchId) await coPage.selectOption('#jr-batch', s.batchId);
      const secOpts = await coPage.locator('#jr-section option').count();
      if (secOpts > 1) {
        const secVal = await coPage.locator('#jr-section option').nth(1).getAttribute('value');
        if (secVal) await coPage.selectOption('#jr-section', secVal);
      }
      const courseCheck = coPage.locator('[role="dialog"] input[type="checkbox"]').first();
      if (await courseCheck.isVisible({ timeout: 3000 }).catch(() => false)) {
        await courseCheck.check();
      }
      await coPage.fill('#jr-note', 'Approved into CSE Batch A');
      await coPage.screenshot({ path: path.join(OUT_DIR, 'campus-people-join-approve.png') });
      await coPage.getByRole('button', { name: /approve & add/i }).click();
      await coPage.getByText(/no pending join requests/i).waitFor({ state: 'visible', timeout: 8000 });
      await ownerCtx.close();

      // Applicant reloads /settings/college -> sees Approved + Batch/Course, then visits /college
      await awPage.reload({ waitUntil: 'networkidle' });
      await awPage.screenshot({ path: path.join(OUT_DIR, 'web-settings-college-approved.png'), fullPage: true });
      await awPage.getByText(/Approved into CSE Batch A|Go to My College/i).first().waitFor({ state: 'visible', timeout: 8000 });
      await awPage.goto(`${WEB_URL}/college`, { waitUntil: 'networkidle' });
      const joinedCollegeVisible = await awPage.getByText(/E2E Institute of Technology/i).first().waitFor({ state: 'visible', timeout: 8000 }).then(() => true).catch(() => false);
      const learnVisible = await (await awPage.goto(`${WEB_URL}/college/learn`, { waitUntil: 'networkidle' }), awPage.getByText(/Algorithms & Interview Bridge/i).first().waitFor({ state: 'visible', timeout: 8000 }).then(() => true).catch(() => false));
      joinRequestFlowPassed = Boolean(
        joinedCollegeVisible &&
        learnVisible &&
        awMon.consoleErrors.length === 0 &&
        awMon.pageErrors.length === 0 &&
        awMon.httpErrors.length === 0 &&
        coMon.consoleErrors.length === 0 &&
        coMon.pageErrors.length === 0 &&
        coMon.httpErrors.length === 0
      );
      joinRequestFlowDetail = `joinedCollege=${joinedCollegeVisible} assignedCourseInLearn=${learnVisible} webErrs=${awMon.consoleErrors.length}/${awMon.pageErrors.length}/${awMon.httpErrors.length} campusErrs=${coMon.consoleErrors.length}/${coMon.pageErrors.length}/${coMon.httpErrors.length}`;
      await appWebCtx.close();
    } catch (e) {
      joinRequestFlowPassed = false;
      joinRequestFlowDetail = String(e);
    }
    report.interactiveFlows.push({
      flow: 'college-email-join-request-to-approval-and-learn',
      passed: joinRequestFlowPassed,
      detail: joinRequestFlowDetail,
    });

    // ── 4. Admin UI Desktop (1440x900) ───────────────────────────────────────
    const adminCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const aPage = await adminCtx.newPage();
    const aMon = attachMonitors(aPage);
    await aPage.goto(`${ADMIN_URL}/login`, { waitUntil: 'domcontentloaded' });
    const loginRes = await auditPageState(aPage, 'admin-login', { width: 1440, height: 900 }, 'admin-login.png');
    loginRes.consoleErrors = [...aMon.consoleErrors];
    loginRes.pageErrors = [...aMon.pageErrors];
    loginRes.httpErrors = [...aMon.httpErrors];
    report.adminRoutesDesktop.push(loginRes);

    const adminJwt = signJwt(USERS.forgeAdmin.id).token;
    await aPage.evaluate((tok) => {
      localStorage.setItem('token', tok);
    }, adminJwt);
    for (const [label, route, shot] of [
      ['admin-dashboard', '/', 'admin-dashboard.png'],
      ['admin-colleges', '/colleges', 'admin-colleges.png'],
      ['admin-college-detail', `/colleges/${ORG_ID}`, 'admin-college-detail.png'],
    ]) {
      aMon.consoleErrors.length = 0; aMon.pageErrors.length = 0; aMon.httpErrors.length = 0;
      await aPage.goto(`${ADMIN_URL}${route}`, { waitUntil: 'domcontentloaded' });
      const res = await auditPageState(aPage, label, { width: 1440, height: 900 }, shot);
      res.consoleErrors = [...aMon.consoleErrors];
      res.pageErrors = [...aMon.pageErrors];
      res.httpErrors = [...aMon.httpErrors];
      report.adminRoutesDesktop.push(res);
    }

    report.impeccableDetect.admin_colleges = await runImpeccableDetect(
      `${ADMIN_URL}/colleges`,
      'detect-admin-colleges.json',
    );

    // Admin interactive check: create-college owner password + college detail reset-credentials + modules tab.
    aMon.consoleErrors.length = 0; aMon.pageErrors.length = 0; aMon.httpErrors.length = 0;
    let createDialogOk = false;
    let resetDialogOk = false;
    let modulesTabOk = false;
    try {
      await aPage.goto(`${ADMIN_URL}/colleges`, { waitUntil: 'networkidle' });
      await aPage.locator('button:has-text("New college")').click();
      await aPage.waitForSelector('#c-owner-pw', { timeout: 4000 });
      await aPage.locator('button:has-text("Generate password")').click();
      const generatedPw = await aPage.locator('#c-owner-pw').inputValue();
      const pwType = await aPage.locator('#c-owner-pw').getAttribute('type');
      createDialogOk = generatedPw.length >= 12 && pwType === 'text';
      await aPage.locator('button:has-text("Cancel")').click();

      await aPage.goto(`${ADMIN_URL}/colleges/${ORG_ID}`, { waitUntil: 'networkidle' });
      await aPage.locator('button:has-text("Reset owner credentials")').click();
      await aPage.waitForSelector('#rc-pw', { timeout: 4000 });
      await aPage.locator('button:has-text("Generate")').click();
      const resetPw = await aPage.locator('#rc-pw').inputValue();
      await aPage.locator('button:has-text("Send email link")').click();
      const hasSendReset = await aPage.locator('button:has-text("Send reset email")').isVisible();
      resetDialogOk = resetPw.length >= 12 && hasSendReset;
      await aPage.locator('button:has-text("Cancel")').click();

      await aPage.locator('[role="tab"]:has-text("Modules")').click();
      await aPage.waitForSelector('text=Module controls', { timeout: 4000 });
      await aPage.screenshot({ path: path.join(OUT_DIR, 'admin-college-modules.png') });
      modulesTabOk = await aPage.locator('text=Module controls').isVisible();
    } catch {
      // Leave boolean flags false so failure details capture in interactiveFlows
    }
    report.interactiveFlows.push({
      flow: 'admin-credentials-dialogs',
      passed: Boolean(createDialogOk && resetDialogOk && modulesTabOk && aMon.consoleErrors.length === 0 && aMon.pageErrors.length === 0 && aMon.httpErrors.length === 0),
      detail: `createDialog=${createDialogOk} resetDialog=${resetDialogOk} modulesTab=${modulesTabOk} errs=${aMon.consoleErrors.length}/${aMon.pageErrors.length}/${aMon.httpErrors.length}`,
    });
    await adminCtx.close();

    report.finishedAt = new Date().toISOString();
    fs.writeFileSync(path.join(OUT_DIR, 'report.json'), JSON.stringify(report, null, 2));
    console.log(`[E2E] Report saved to ${path.join(OUT_DIR, 'report.json')}`);

    const allRows = [
      ...report.campusRoutesDesktop,
      ...report.campusRoutesMobile,
      ...report.webRoutesDesktop,
      ...report.webRoutesMobile,
      ...report.adminRoutesDesktop,
    ];
    const consoleFails = allRows.filter((r) => r.consoleErrors.length > 0).length;
    const pageFails = allRows.filter((r) => r.pageErrors.length > 0).length;
    const httpFails = allRows.filter((r) => r.httpErrors.length > 0).length;
    const overflowFails = allRows.filter((r) => r.overflowX).length;
    const under24Pages = allRows.filter((r) => r.under24 > 0).length;
    console.log(`[E2E] Pages audited: ${allRows.length} | consoleErr: ${consoleFails} | pageErr: ${pageFails} | httpErr: ${httpFails} | overflowX: ${overflowFails} | under24px: ${under24Pages}`);
  } finally {
    if (browser) await browser.close().catch(() => {});
    for (const p of procs) {
      if (p.child && !p.child.killed) {
        p.child.kill('SIGTERM');
      }
    }
    if (authServer) authServer.close();
    // Give servers a moment to close DB pool, then drop lh_e2e
    await new Promise((r) => setTimeout(r, 400));
    try {
      const cleanup = new Client({ host: PG_HOST, port: PG_PORT, user: 'postgres', database: 'postgres' });
      await cleanup.connect();
      await cleanup.query(`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()`, [E2E_DB]);
      await cleanup.query(`DROP DATABASE IF EXISTS ${E2E_DB}`);
      await cleanup.end();
      console.log('[E2E] Dropped disposable lh_e2e.');
    } catch (e) {
      console.error('[E2E] Cleanup drop failed:', e.message);
    }
    for (const p of procs) {
      if (p.logs.length) {
        const errs = p.logs.filter((l) => /error|fail|invalid|EADDRINUSE|cannot|refused/i.test(l));
        if (errs.length) console.log(`[${p.name} logs]`, errs.slice(0, 15).join('\n'));
      }
    }
  }
}

main().catch((err) => {
  console.error('[E2E] FATAL:', err);
  process.exit(1);
});
