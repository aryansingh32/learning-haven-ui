import { execFileSync, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const FULL_MODE = process.argv.includes('--full');
const APP_IMAGE = process.env.APP_IMAGE || 'forge-sandbox-node-ts:v1';
const TESTER_IMAGE = process.env.TESTER_IMAGE || 'forge-sandbox-payments-tester:v1';
const PG_IMAGE = process.env.PG_IMAGE || 'postgres:17-alpine';

const HARDENED_APP_FLAGS = [
  '--cap-drop', 'ALL',
  '--security-opt', 'no-new-privileges:true',
  '--read-only',
  '--tmpfs', '/tmp:rw,nosuid,nodev,size=128m',
  '--memory', '384m',
  '--memory-swap', '384m',
  '--cpus', '0.5',
  '--pids-limit', '96',
  '--ulimit', 'nofile=256:256',
  '--user', '10001:10001',
];

const HARDENED_TESTER_FLAGS = [
  '--cap-drop', 'ALL',
  '--security-opt', 'no-new-privileges:true',
  '--read-only',
  '--tmpfs', '/tmp:rw,nosuid,nodev,size=128m',
  '--memory', '384m',
  '--memory-swap', '384m',
  '--cpus', '1.0',
  '--pids-limit', '96',
];

function docker(args, allowFailure = false) {
  const res = spawnSync('docker', args, { encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 });
  if (!allowFailure && res.status !== 0) {
    throw new Error(`docker ${args.join(' ')} failed (${res.status}): ${res.stderr || res.stdout}`);
  }
  return res;
}

function parseForgeResult(stdout) {
  const lines = String(stdout || '').split(/\r?\n/);
  const marker = lines.filter((l) => l.startsWith('FORGE_RESULT_JSON=')).pop();
  if (!marker) {
    throw new Error(`FORGE_RESULT_JSON marker missing in tester output:\n${stdout}`);
  }
  return JSON.parse(marker.slice('FORGE_RESULT_JSON='.length));
}

async function writeWorkspaceFiles(dir, files) {
  await fs.mkdir(dir, { recursive: true, mode: 0o755 });
  await fs.chmod(dir, 0o755);
  for (const [relPath, content] of Object.entries(files)) {
    const full = path.join(dir, relPath);
    await fs.mkdir(path.dirname(full), { recursive: true, mode: 0o755 });
    await fs.writeFile(full, content, { mode: 0o644 });
    await fs.chmod(full, 0o644);
  }
}

function makeFixedAppSource(opts = {}) {
  const {
    uniqueIdem = true,
    inMemoryIdemOnly = false,
    unpaginatedList = false,
    offsetNoIndexList = false,
    compositeIndex = true,
  } = opts;

  return {
    'src/index.ts': `
import crypto from 'node:crypto';
import express, { Request, Response } from 'express';
import { Pool } from 'pg';

const app = express();
app.use(express.json());

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 10,
});

const memIdem = new Map<string, any>();

async function initSchema() {
  await pool.query(\`
    CREATE TABLE IF NOT EXISTS payments (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      idempotency_key TEXT NOT NULL ${uniqueIdem && !inMemoryIdemOnly ? 'UNIQUE' : ''},
      payer TEXT NOT NULL,
      payee TEXT NOT NULL,
      amount_paise BIGINT NOT NULL,
      status TEXT NOT NULL DEFAULT 'succeeded',
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  \`);
  ${compositeIndex ? `await pool.query('CREATE INDEX IF NOT EXISTS idx_payments_created_id ON payments (created_at DESC, id DESC)');` : ''}
}

function toPaymentJson(row: any) {
  return {
    id: row.id,
    idempotencyKey: row.idempotency_key,
    payer: row.payer,
    payee: row.payee,
    amountPaise: Number(row.amount_paise),
    status: row.status,
    createdAt: new Date(row.created_at).toISOString(),
  };
}

app.get('/health', async (_req: Request, res: Response) => {
  try {
    await pool.query('SELECT 1');
    res.status(200).json({ status: 'ok' });
  } catch {
    res.status(500).json({ status: 'error' });
  }
});

app.post('/payments', async (req: Request, res: Response) => {
  const key = req.header('Idempotency-Key');
  const { payer, payee, amountPaise } = req.body || {};

  if (typeof key !== 'string' || key.trim().length === 0) {
    return res.status(400).json({ error: 'Missing Idempotency-Key' });
  }
  if (typeof payer !== 'string' || payer.trim().length === 0 || typeof payee !== 'string' || payee.trim().length === 0) {
    return res.status(400).json({ error: 'Invalid payer/payee' });
  }
  if (typeof amountPaise !== 'number' || !Number.isSafeInteger(amountPaise) || amountPaise <= 0) {
    return res.status(400).json({ error: 'Invalid amountPaise' });
  }

  const idemKey = key.trim();

  if (${inMemoryIdemOnly ? 'true' : 'false'}) {
    const cached = memIdem.get(idemKey);
    if (cached) {
      if (cached.payer !== payer || cached.payee !== payee || cached.amountPaise !== amountPaise) {
        return res.status(409).json({ error: 'Conflict' });
      }
      return res.status(200).json(cached);
    }
    const inserted = await pool.query(
      \`INSERT INTO payments (id, idempotency_key, payer, payee, amount_paise, status)
       VALUES ($1, $2, $3, $4, $5, 'succeeded') RETURNING *\`,
      [crypto.randomUUID(), idemKey, payer, payee, amountPaise]
    );
    const out = toPaymentJson(inserted.rows[0]);
    memIdem.set(idemKey, out);
    return res.status(201).json(out);
  }

  if (${!uniqueIdem ? 'true' : 'false'}) {
    // Intentionally buggy check-then-insert race condition (no UNIQUE constraint)
    const existing = await pool.query('SELECT * FROM payments WHERE idempotency_key = $1', [idemKey]);
    if (existing.rows.length > 0) {
      const row = existing.rows[0];
      if (row.payer !== payer || row.payee !== payee || Number(row.amount_paise) !== amountPaise) {
        return res.status(409).json({ error: 'Conflict' });
      }
      return res.status(200).json(toPaymentJson(row));
    }
    await new Promise((r) => setTimeout(r, 15));
    const inserted = await pool.query(
      \`INSERT INTO payments (id, idempotency_key, payer, payee, amount_paise, status)
       VALUES ($1, $2, $3, $4, $5, 'succeeded') RETURNING *\`,
      [crypto.randomUUID(), idemKey, payer, payee, amountPaise]
    );
    return res.status(201).json(toPaymentJson(inserted.rows[0]));
  }

  const inserted = await pool.query(
    \`INSERT INTO payments (id, idempotency_key, payer, payee, amount_paise, status)
     VALUES ($1, $2, $3, $4, $5, 'succeeded')
     ON CONFLICT (idempotency_key) DO NOTHING
     RETURNING *\`,
    [crypto.randomUUID(), idemKey, payer, payee, amountPaise]
  );

  if (inserted.rows.length > 0) {
    return res.status(201).json(toPaymentJson(inserted.rows[0]));
  }

  const existing = await pool.query('SELECT * FROM payments WHERE idempotency_key = $1', [idemKey]);
  const row = existing.rows[0];
  if (row.payer !== payer || row.payee !== payee || Number(row.amount_paise) !== amountPaise) {
    return res.status(409).json({ error: 'Conflict' });
  }
  return res.status(200).json(toPaymentJson(row));
});

app.get('/payments/:id', async (req: Request, res: Response) => {
  const result = await pool.query('SELECT * FROM payments WHERE id::text = $1', [req.params.id]);
  if (result.rows.length === 0) {
    return res.status(404).json({ error: 'Not found' });
  }
  return res.status(200).json(toPaymentJson(result.rows[0]));
});

app.get('/payments', async (req: Request, res: Response) => {
  const listMode: string = ${JSON.stringify(unpaginatedList ? 'unpaginated' : offsetNoIndexList ? 'offset' : 'keyset')};
  if (listMode === 'unpaginated') {
    const all = await pool.query('SELECT * FROM payments ORDER BY created_at DESC, id DESC');
    return res.status(200).json({ payments: all.rows.map(toPaymentJson), nextCursor: null });
  }

  const rawLimit = Number(req.query.limit || 50);
  const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(1, Math.trunc(rawLimit)), 100) : 50;

  if (listMode === 'offset') {
    const rawOffsetCursor = typeof req.query.cursor === 'string' ? req.query.cursor : '';
    const offset = rawOffsetCursor ? Number(Buffer.from(rawOffsetCursor, 'base64url').toString('utf8')) : 0;
    const rows = await pool.query('SELECT * FROM payments ORDER BY created_at DESC, id DESC LIMIT $1 OFFSET $2', [limit + 1, offset]);
    const hasMore = rows.rows.length > limit;
    const pageRows = hasMore ? rows.rows.slice(0, limit) : rows.rows;
    const nextCursor = hasMore ? Buffer.from(String(offset + limit), 'utf8').toString('base64url') : null;
    return res.status(200).json({ payments: pageRows.map(toPaymentJson), nextCursor });
  }

  const cursorStr: string = typeof req.query.cursor === 'string' ? req.query.cursor : '';
  let result;
  if (cursorStr) {
    const decoded = JSON.parse(Buffer.from(cursorStr, 'base64url').toString('utf8'));
    result = await pool.query(
      \`SELECT * FROM payments
       WHERE (created_at, id) < ($1::timestamptz, $2::uuid)
       ORDER BY created_at DESC, id DESC
       LIMIT $3\`,
      [decoded.createdAt, decoded.id, limit + 1]
    );
  } else {
    result = await pool.query(
      'SELECT * FROM payments ORDER BY created_at DESC, id DESC LIMIT $1',
      [limit + 1]
    );
  }

  const hasMore = result.rows.length > limit;
  const pageRows = hasMore ? result.rows.slice(0, limit) : result.rows;
  const last = pageRows[pageRows.length - 1];
  const nextCursor = hasMore && last
    ? Buffer.from(JSON.stringify({ createdAt: new Date(last.created_at).toISOString(), id: last.id })).toString('base64url')
    : null;

  return res.status(200).json({
    payments: pageRows.map(toPaymentJson),
    nextCursor,
  });
});

const port = Number(process.env.PORT || 3000);
initSchema()
  .then(() => {
    app.listen(port, '0.0.0.0', () => {
      console.log('listening on', port);
    });
  })
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
`,
  };
}

class SandboxHarness {
  constructor(runName) {
    this.runId = `${runName}-${crypto.randomBytes(3).toString('hex')}`;
    this.network = `bh-net-${this.runId}`;
    this.pgName = `bh-pg-${this.runId}`;
    this.containers = [];
    this.tempDirs = [];
  }

  async init() {
    docker(['network', 'create', '--internal', this.network]);
    docker([
      'run', '-d',
      '--name', this.pgName,
      '--network', this.network,
      '--network-alias', 'postgres',
      '--tmpfs', '/var/lib/postgresql/data:rw,nosuid,nodev,size=256m',
      '-e', 'POSTGRES_USER=forge',
      '-e', 'POSTGRES_PASSWORD=forge',
      '-e', 'POSTGRES_DB=payments',
      PG_IMAGE,
    ]);
    this.containers.push(this.pgName);
    this.dbUrl = 'postgres://forge:forge@postgres:5432/payments';

    const deadline = Date.now() + 20000;
    while (Date.now() < deadline) {
      const res = docker(['exec', this.pgName, 'pg_isready', '-U', 'forge', '-d', 'payments'], true);
      if (res.status === 0) return;
      await new Promise((r) => setTimeout(r, 200));
    }
    throw new Error('Postgres did not become ready in time');
  }

  async startApp(nameAlias, files) {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), `bh-src-${this.runId}-`));
    this.tempDirs.push(dir);
    await writeWorkspaceFiles(dir, files);

    const cname = `bh-${nameAlias}-${this.runId}`;
    docker([
      'run', '-d',
      '--name', cname,
      '--network', this.network,
      '--network-alias', nameAlias,
      ...HARDENED_APP_FLAGS,
      '-v', `${dir}:/workspace:ro`,
      '-e', `DATABASE_URL=${this.dbUrl}`,
      '-e', 'PORT=3000',
      APP_IMAGE,
    ]);
    if (!this.containers.includes(cname)) {
      this.containers.push(cname);
    }
    return { cname, dir };
  }

  restartAppFromDir(nameAlias, dir) {
    const cname = `bh-${nameAlias}-${this.runId}`;
    docker(['rm', '-f', cname], true);
    docker([
      'run', '-d',
      '--name', cname,
      '--network', this.network,
      '--network-alias', nameAlias,
      ...HARDENED_APP_FLAGS,
      '-v', `${dir}:/workspace:ro`,
      '-e', `DATABASE_URL=${this.dbUrl}`,
      '-e', 'PORT=3000',
      APP_IMAGE,
    ]);
    if (!this.containers.includes(cname)) {
      this.containers.push(cname);
    }
    return cname;
  }

  killApp(cname) {
    docker(['kill', '-s', 'SIGKILL', cname]);
  }

  runTester(suite, extraEnv = {}) {
    const t0 = Date.now();
    const envFlags = [
      '-e', `SUITE=${suite}`,
      '-e', `DATABASE_URL=${this.dbUrl}`,
      '-e', `APP_URL=${extraEnv.APP_URL || 'http://app1:3000'}`,
    ];
    for (const [k, v] of Object.entries(extraEnv)) {
      if (k === 'APP_URL') continue;
      envFlags.push('-e', `${k}=${v}`);
    }

    const res = docker(
      [
        'run', '--rm',
        '--network', this.network,
        ...HARDENED_TESTER_FLAGS,
        ...envFlags,
        TESTER_IMAGE,
      ],
      true
    );
    const elapsedMs = Date.now() - t0;
    const parsed = parseForgeResult(res.stdout);
    return { exitCode: res.status, elapsedMs, result: parsed, stderr: res.stderr };
  }

  async cleanup() {
    for (const cname of [...this.containers].reverse()) {
      docker(['rm', '-f', cname], true);
    }
    docker(['network', 'rm', this.network], true);
    for (const d of this.tempDirs) {
      await fs.rm(d, { recursive: true, force: true }).catch(() => {});
    }
  }
}

async function runQuickSmoke() {
  const tStart = Date.now();
  const h = new SandboxHarness('smoke');
  try {
    await h.init();
    await h.startApp('app1', makeFixedAppSource());

    const r1 = h.runTester('stage_1');
    if (!r1.result.passed) {
      throw new Error(`Quick smoke stage_1 failed: ${JSON.stringify(r1.result)}`);
    }

    const r2 = h.runTester('stage_2');
    if (!r2.result.passed) {
      throw new Error(`Quick smoke stage_2 failed: ${JSON.stringify(r2.result)}`);
    }

    // Verify zero internet egress on --internal network
    const egress = docker(
      [
        'run', '--rm',
        '--network', h.network,
        ...HARDENED_APP_FLAGS,
        APP_IMAGE,
        'node', '-e',
        "fetch('https://1.1.1.1', {signal: AbortSignal.timeout(1500)}).then(() => process.exit(0)).catch(() => process.exit(99));",
      ],
      true
    );
    if (egress.status === 0) {
      throw new Error('SECURITY VIOLATION: Sandbox container reached external internet!');
    }

    console.log(
      `[smoke-test] PASS in ${Date.now() - tStart}ms | stage_1=${r1.elapsedMs}ms (${r1.result.checks.length} checks) | stage_2=${r2.elapsedMs}ms (${r2.result.checks.length} checks) | internal_egress_blocked=true`
    );
  } finally {
    await h.cleanup();
  }
}

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
}

async function runFullMatrix() {
  const summaryRows = [];

  // 1. Compile error exit code 42
  {
    const h = new SandboxHarness('compile-err');
    try {
      const dir = await fs.mkdtemp(path.join(os.tmpdir(), `bh-compile-`));
      h.tempDirs.push(dir);
      await writeWorkspaceFiles(dir, {
        'src/index.ts': 'const broken: number = "not a number";\nexport default broken;\n',
      });
      const t0 = Date.now();
      const res = docker(
        ['run', '--rm', ...HARDENED_APP_FLAGS, '-v', `${dir}:/workspace:ro`, APP_IMAGE],
        true
      );
      assert(res.status === 42, `Expected compile_error exit 42, got ${res.status}`);
      summaryRows.push({ case: 'compile_error_exit_42', expected: 'exit 42', actual: `exit ${res.status}`, ms: Date.now() - t0 });
    } finally {
      await h.cleanup();
    }
  }

  // 2. Stages 1, 2 (pre + restart), 3 on fixed app
  {
    const h = new SandboxHarness('stages');
    try {
      await h.init();
      const app = await h.startApp('app1', makeFixedAppSource());

      const s1 = h.runTester('stage_1');
      assert(s1.result.passed, `stage_1 failed: ${JSON.stringify(s1.result)}`);
      summaryRows.push({ case: 'stage_1_fixed', expected: 'pass', actual: s1.result.summary, ms: s1.elapsedMs });

      const s2a = h.runTester('stage_2');
      assert(s2a.result.passed && s2a.result.metrics.checkId, `stage_2 pre-restart failed: ${JSON.stringify(s2a.result)}`);
      summaryRows.push({ case: 'stage_2_pre_restart', expected: 'pass', actual: s2a.result.summary, ms: s2a.elapsedMs });

      h.restartAppFromDir('app1', app.dir);
      const s2b = h.runTester('stage_2', {
        STAGE2_AFTER_RESTART: '1',
        CHECK_ID: String(s2a.result.metrics.checkId),
      });
      assert(s2b.result.passed, `stage_2 post-restart failed: ${JSON.stringify(s2b.result)}`);
      summaryRows.push({ case: 'stage_2_after_restart', expected: 'pass', actual: s2b.result.summary, ms: s2b.elapsedMs });

      const s3 = h.runTester('stage_3');
      assert(s3.result.passed, `stage_3 failed: ${JSON.stringify(s3.result)}`);
      summaryRows.push({ case: 'stage_3_fixed', expected: 'pass', actual: s3.result.summary, ms: s3.elapsedMs });
    } finally {
      await h.cleanup();
    }
  }

  // 3. Break Round 1: Buggy race vs Fixed dual-instance
  {
    const hBug = new SandboxHarness('b1-bug');
    try {
      await hBug.init();
      await hBug.startApp('app1', makeFixedAppSource({ uniqueIdem: false }));
      await hBug.startApp('app2', makeFixedAppSource({ uniqueIdem: false }));
      const b1Bug = hBug.runTester('break_1_double_charge', {
        APP_URL: 'http://app1:3000',
        APP_URL_2: 'http://app2:3000',
      });
      assert(!b1Bug.result.passed && b1Bug.result.metrics.duplicatesCreated > 0, `Expected buggy break_1 to fail with duplicates: ${JSON.stringify(b1Bug.result)}`);
      summaryRows.push({
        case: 'break_1_buggy_race',
        expected: 'fail (duplicates > 0)',
        actual: `passed=${b1Bug.result.passed}, dups=${b1Bug.result.metrics.duplicatesCreated}`,
        ms: b1Bug.elapsedMs,
      });
    } finally {
      await hBug.cleanup();
    }

    const hFix = new SandboxHarness('b1-fix');
    try {
      await hFix.init();
      await hFix.startApp('app1', makeFixedAppSource({ uniqueIdem: true }));
      await hFix.startApp('app2', makeFixedAppSource({ uniqueIdem: true }));
      const b1Fix = hFix.runTester('break_1_double_charge', {
        APP_URL: 'http://app1:3000',
        APP_URL_2: 'http://app2:3000',
      });
      assert(b1Fix.result.passed && b1Fix.result.metrics.duplicatesCreated === 0 && b1Fix.result.metrics.serverErrors === 0, `Expected fixed break_1 to pass: ${JSON.stringify(b1Fix.result)}`);
      summaryRows.push({
        case: 'break_1_fixed_dual_instance',
        expected: 'pass (0 dups, 0 5xx)',
        actual: `passed=${b1Fix.result.passed}, 201s=${b1Fix.result.metrics.status201Count}, 200s=${b1Fix.result.metrics.status200Count}, dups=${b1Fix.result.metrics.duplicatesCreated}`,
        ms: b1Fix.elapsedMs,
      });
    } finally {
      await hFix.cleanup();
    }
  }

  // 4. Break Round 2: Buggy in-memory idempotency vs Fixed DB idempotency across SIGKILL
  {
    const hBug = new SandboxHarness('b2-bug');
    try {
      await hBug.init();
      const app = await hBug.startApp('app1', makeFixedAppSource({ inMemoryIdemOnly: true }));
      const p1 = hBug.runTester('break_2_phase1');
      assert(p1.result.passed, `break_2_phase1 (buggy) failed unexpectedly: ${JSON.stringify(p1.result)}`);
      hBug.killApp(app.cname);
      hBug.restartAppFromDir('app1', app.dir);
      const p2 = hBug.runTester('break_2_phase2');
      assert(!p2.result.passed && p2.result.metrics.duplicatesCreated > 0, `Expected buggy break_2_phase2 to fail: ${JSON.stringify(p2.result)}`);
      summaryRows.push({
        case: 'break_2_buggy_in_memory',
        expected: 'fail after SIGKILL',
        actual: `passed=${p2.result.passed}, dups=${p2.result.metrics.duplicatesCreated}, replayFailures=${p2.result.metrics.replayFailures}`,
        ms: p1.elapsedMs + p2.elapsedMs,
      });
    } finally {
      await hBug.cleanup();
    }

    const hFix = new SandboxHarness('b2-fix');
    try {
      await hFix.init();
      const app = await hFix.startApp('app1', makeFixedAppSource({ inMemoryIdemOnly: false, uniqueIdem: true }));
      const p1 = hFix.runTester('break_2_phase1');
      assert(p1.result.passed, `break_2_phase1 (fixed) failed: ${JSON.stringify(p1.result)}`);
      hFix.killApp(app.cname);
      hFix.restartAppFromDir('app1', app.dir);
      const p2 = hFix.runTester('break_2_phase2');
      assert(p2.result.passed && p2.result.metrics.duplicatesCreated === 0, `Expected fixed break_2_phase2 to pass: ${JSON.stringify(p2.result)}`);
      summaryRows.push({
        case: 'break_2_fixed_sigkill',
        expected: 'pass after SIGKILL',
        actual: `passed=${p2.result.passed}, confirmed=${p2.result.metrics.confirmedPreCrash}, dups=${p2.result.metrics.duplicatesCreated}`,
        ms: p1.elapsedMs + p2.elapsedMs,
      });
    } finally {
      await hFix.cleanup();
    }
  }

  // 5. Break Round 3: Buggy unpaginated vs Offset unindexed vs Fixed keyset + index
  {
    const hUnpag = new SandboxHarness('b3-unpag');
    try {
      await hUnpag.init();
      await hUnpag.startApp('app1', makeFixedAppSource({ unpaginatedList: true, compositeIndex: false }));
      const r = hUnpag.runTester('break_3_slow_list');
      assert(!r.result.passed && r.result.metrics.unpaginated === true, `Expected unpaginated break_3 to fail: ${JSON.stringify(r.result)}`);
      summaryRows.push({
        case: 'break_3_buggy_unpaginated',
        expected: 'fail (unpaginated)',
        actual: `passed=${r.result.passed}, rows=${r.result.metrics.page1RowsCount}, p95=${r.result.metrics.p95Ms}ms`,
        ms: r.elapsedMs,
      });
    } finally {
      await hUnpag.cleanup();
    }

    const hOffset = new SandboxHarness('b3-offset');
    try {
      await hOffset.init();
      await hOffset.startApp('app1', makeFixedAppSource({ offsetNoIndexList: true, compositeIndex: false }));
      const r = hOffset.runTester('break_3_slow_list');
      summaryRows.push({
        case: 'break_3_offset_no_index',
        expected: 'measured',
        actual: `passed=${r.result.passed}, pages=${r.result.metrics.deepestPageReached}, p50=${r.result.metrics.p50Ms}ms, p95=${r.result.metrics.p95Ms}ms, max=${r.result.metrics.maxMs}ms`,
        ms: r.elapsedMs,
      });
    } finally {
      await hOffset.cleanup();
    }

    const hFix = new SandboxHarness('b3-fix');
    try {
      await hFix.init();
      await hFix.startApp('app1', makeFixedAppSource({ compositeIndex: true }));
      const r = hFix.runTester('break_3_slow_list');
      assert(r.result.passed, `Expected fixed break_3 to pass: ${JSON.stringify(r.result)}`);
      summaryRows.push({
        case: 'break_3_fixed_keyset_index',
        expected: 'pass (p95 <= 150ms)',
        actual: `passed=${r.result.passed}, pages=${r.result.metrics.deepestPageReached}, p50=${r.result.metrics.p50Ms}ms, p95=${r.result.metrics.p95Ms}ms, p99=${r.result.metrics.p99Ms}ms, max=${r.result.metrics.maxMs}ms`,
        ms: r.elapsedMs,
      });
    } finally {
      await hFix.cleanup();
    }
  }

  console.log('\n=== FORGE SANDBOX FULL ADVERSARIAL MATRIX ===');
  for (const row of summaryRows) {
    console.log(`- ${row.case} (${row.ms}ms): expected=[${row.expected}] actual=[${row.actual}]`);
  }
}

async function main() {
  if (FULL_MODE) {
    await runFullMatrix();
  } else {
    await runQuickSmoke();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
