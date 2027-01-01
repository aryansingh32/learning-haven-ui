#!/usr/bin/env node
/**
 * Idempotently seeds Forge V1 Route ("Backend Engineering"), the Simulated Payments
 * Backend Build Challenge (3 project stages + 3 break rounds), the 3-chapter
 * companion learning course, quizzes, challenges, reference solutions, and
 * unlockable Spellbook cards.
 *
 * Usage: node scripts/db/seed-forge-payments-route.mjs
 */

import dns from 'node:dns';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

dns.setDefaultResultOrder('ipv4first');

const require = createRequire(import.meta.url);
const REPO_ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const { Client } = require(require.resolve('pg', { paths: [path.join(REPO_ROOT, 'apps/api'), REPO_ROOT] }));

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

const IDS = {
  routeBackend: '10000000-0000-4000-8000-000000000101',
  routeFullstack: '10000000-0000-4000-8000-000000000102',
  routeDevops: '10000000-0000-4000-8000-000000000103',
  routeDataAi: '10000000-0000-4000-8000-000000000104',

  programPayments: '20000000-0000-4000-8000-000000000201',
  stage1: '21000000-0000-4000-8000-000000000001',
  stage2: '21000000-0000-4000-8000-000000000002',
  stage3: '21000000-0000-4000-8000-000000000003',
  break1: '21000000-0000-4000-8000-000000000004',
  break2: '21000000-0000-4000-8000-000000000005',
  break3: '21000000-0000-4000-8000-000000000006',
  langTs: '22000000-0000-4000-8000-000000000001',

  courseBackend: '30000000-0000-4000-8000-000000000301',
  ch1: '31000000-0000-4000-8000-000000000001',
  ch2: '31000000-0000-4000-8000-000000000002',
  ch3: '31000000-0000-4000-8000-000000000003',

  // 18 deterministic steps across Ch1..Ch3
  s1Story: '32000000-0000-4000-8000-000000000101',
  s1Challenge: '32000000-0000-4000-8000-000000000102',
  s1Tutorial: '32000000-0000-4000-8000-000000000103',
  s1Quiz: '32000000-0000-4000-8000-000000000104',
  s1Project: '32000000-0000-4000-8000-000000000105',
  s1Complete: '32000000-0000-4000-8000-000000000106',

  s2Story: '32000000-0000-4000-8000-000000000201',
  s2Challenge: '32000000-0000-4000-8000-000000000202',
  s2Tutorial: '32000000-0000-4000-8000-000000000203',
  s2Quiz: '32000000-0000-4000-8000-000000000204',
  s2Project: '32000000-0000-4000-8000-000000000205',
  s2Complete: '32000000-0000-4000-8000-000000000206',

  s3Story: '32000000-0000-4000-8000-000000000301',
  s3Challenge: '32000000-0000-4000-8000-000000000302',
  s3Tutorial: '32000000-0000-4000-8000-000000000303',
  s3Quiz: '32000000-0000-4000-8000-000000000304',
  s3Project: '32000000-0000-4000-8000-000000000305',
  s3Complete: '32000000-0000-4000-8000-000000000306',
};

const FULL_CONTRACT_MD = `
> **Simulated payments lab** — no real money, no real UPI, no bank integrations. All transfers operate purely inside an isolated container ledger for engineering practice.

### Runtime & Environment
- **Stack**: Node.js 20 + TypeScript + PostgreSQL 17
- **Port**: Listen on \`0.0.0.0\` using \`process.env.PORT\` (default \`3000\`).
- **Database**: Read \`process.env.DATABASE_URL\` and initialize the schema cleanly on server startup before accepting payments traffic.

### Recommended PostgreSQL Schema
\`\`\`sql
CREATE TABLE IF NOT EXISTS payments (
  id UUID PRIMARY KEY,
  idempotency_key TEXT NOT NULL UNIQUE,
  payer TEXT NOT NULL,
  payee TEXT NOT NULL,
  amount_paise BIGINT NOT NULL CHECK (amount_paise > 0),
  status TEXT NOT NULL DEFAULT 'succeeded',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_payments_created_id
  ON payments (created_at DESC, id DESC);
\`\`\`

### HTTP API Contract
| Request | Behavior & Status Code | Response JSON |
| :--- | :--- | :--- |
| \`GET /health\` | \`200\` once app & DB are ready | \`{ "status": "ok" }\` |
| \`POST /payments\` | Requires \`Idempotency-Key\` header and JSON \`{ "payer", "payee", "amountPaise" }\` (\`amountPaise\` positive integer) | \`201 Created\` with \`{ id, idempotencyKey, payer, payee, amountPaise, status, createdAt }\` |
| Replay \`POST /payments\` | Same \`Idempotency-Key\` + identical \`{ payer, payee, amountPaise }\` | \`200 OK\` with the **original** payment object (no new row created) |
| Conflict \`POST /payments\` | Same \`Idempotency-Key\` + different body fields | \`409 Conflict\` \`{ "error": "..." }\` |
| Invalid \`POST /payments\` | Missing/empty key, blank \`payer\`/\`payee\`, or \`amountPaise\` not a positive integer | \`400 Bad Request\` \`{ "error": "..." }\` |
| \`GET /payments/:id\` | Fetch one payment by UUID | \`200 OK\` payment JSON, or \`404\` \`{ "error": "Payment not found" }\` |
| \`GET /payments\` | Supports \`?limit=50&cursor=<token>\` pagination (default \`limit=50\`, max \`100\`) ordered newest-first | \`200 OK\` \`{ "payments": Payment[], "nextCursor": string \\| null }\` |

### Concurrency & Restart Guarantees
1. **At most once per key**: Even when identical \`POST /payments\` requests arrive simultaneously across two app instances sharing one PostgreSQL database, only one ledger row is created and every successful response returns the same \`id\`.
2. **Crash & restart durability**: Confirmed \`201\`/\`200\` payments remain queryable in PostgreSQL after process termination and restart.
3. **Bounded list latency**: Paginated \`GET /payments?limit=50&cursor=...\` scans only the requested window via index without full-table serialization.
`.trim();

const STARTER_PACKAGE_JSON = JSON.stringify(
  {
    name: 'forge-simulated-payments',
    version: '1.0.0',
    private: true,
    type: 'module',
    scripts: {
      start: 'node dist/server.js',
    },
  },
  null,
  2
);

const STARTER_TSCONFIG = JSON.stringify(
  {
    compilerOptions: {
      target: 'ES2022',
      module: 'NodeNext',
      moduleResolution: 'NodeNext',
      outDir: 'dist',
      strict: true,
      esModuleInterop: true,
      skipLibCheck: true,
    },
    include: ['src/**/*'],
  },
  null,
  2
);

const STAGE_1_STARTER_FILES = {
  'package.json': STARTER_PACKAGE_JSON,
  'tsconfig.json': STARTER_TSCONFIG,
  'src/db.ts': `import { Pool } from 'pg';

const connectionString = process.env.DATABASE_URL;
export const pool = connectionString ? new Pool({ connectionString }) : null;

export async function ensureSchema(): Promise<void> {
  // Stage 2 will enforce PostgreSQL persistence.
}
`,
  'src/server.ts': `import express from 'express';
import crypto from 'node:crypto';

export interface PaymentRecord {
  id: string;
  idempotencyKey: string;
  payer: string;
  payee: string;
  amountPaise: number;
  status: 'succeeded';
  createdAt: string;
}

const app = express();
app.use(express.json());

// TODO (Stage 1): Implement GET /health -> 200 { status: 'ok' }
// TODO (Stage 1): Validate Idempotency-Key + { payer, payee, amountPaise } (positive integer -> 400 on error)
// TODO (Stage 1): Implement POST /payments -> 201 and GET /payments/:id -> 200 | 404

app.get('/health', (_req, res) => {
  res.status(503).json({ status: 'not-ready' });
});

const port = Number(process.env.PORT || 3000);
app.listen(port, '0.0.0.0', () => {
  console.log(\`Payments service listening on \${port}\`);
});
`,
};

const STAGE_2_STARTER_FILES = {
  'package.json': STARTER_PACKAGE_JSON,
  'tsconfig.json': STARTER_TSCONFIG,
  'src/db.ts': `import { Pool } from 'pg';

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

export async function ensureSchema(): Promise<void> {
  await pool.query(\`
    CREATE TABLE IF NOT EXISTS payments (
      id UUID PRIMARY KEY,
      idempotency_key TEXT NOT NULL UNIQUE,
      payer TEXT NOT NULL,
      payee TEXT NOT NULL,
      amount_paise BIGINT NOT NULL CHECK (amount_paise > 0),
      status TEXT NOT NULL DEFAULT 'succeeded',
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_payments_created_id ON payments (created_at DESC, id DESC);
  \`);
}
`,
  'src/server.ts': `import express from 'express';
import crypto from 'node:crypto';
import { ensureSchema, pool } from './db.js';

const app = express();
app.use(express.json());

function mapRow(row: any) {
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

app.get('/health', async (_req, res) => {
  await pool.query('SELECT 1');
  res.json({ status: 'ok' });
});

// TODO (Stage 2): Persist POST /payments into PostgreSQL, implement GET /payments/:id and GET /payments

const port = Number(process.env.PORT || 3000);
ensureSchema().then(() => {
  app.listen(port, '0.0.0.0', () => console.log(\`Payments service on \${port}\`));
});
`,
};

const STAGE_3_STARTER_FILES = {
  'package.json': STARTER_PACKAGE_JSON,
  'tsconfig.json': STARTER_TSCONFIG,
  'src/db.ts': STAGE_2_STARTER_FILES['src/db.ts'],
  'src/server.ts': `import express from 'express';
import crypto from 'node:crypto';
import { ensureSchema, pool } from './db.js';

const app = express();
app.use(express.json());

function mapRow(row: any) {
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

app.get('/health', async (_req, res) => {
  await pool.query('SELECT 1');
  res.json({ status: 'ok' });
});

// TODO (Stage 3): Handle existing Idempotency-Key -> 200 if body matches, 409 if body differs, 201 if new.

const port = Number(process.env.PORT || 3000);
ensureSchema().then(() => {
  app.listen(port, '0.0.0.0', () => console.log(\`Payments service on \${port}\`));
});
`,
};

const REFERENCE_SOLUTION_FULL = {
  'package.json': STARTER_PACKAGE_JSON,
  'tsconfig.json': STARTER_TSCONFIG,
  'src/db.ts': STAGE_2_STARTER_FILES['src/db.ts'],
  'src/server.ts': `import express from 'express';
import crypto from 'node:crypto';
import { ensureSchema, pool } from './db.js';

const app = express();
app.use(express.json());

function mapRow(row: any) {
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

function validatePaymentBody(body: any, rawKey: unknown) {
  const key = typeof rawKey === 'string' ? rawKey.trim() : '';
  const payer = typeof body?.payer === 'string' ? body.payer.trim() : '';
  const payee = typeof body?.payee === 'string' ? body.payee.trim() : '';
  const amountPaise = body?.amountPaise;
  if (!key || key.length > 128) return { error: 'Missing or invalid Idempotency-Key header' };
  if (!payer || !payee) return { error: 'payer and payee are required' };
  if (typeof amountPaise !== 'number' || !Number.isSafeInteger(amountPaise) || amountPaise <= 0) {
    return { error: 'amountPaise must be a positive integer' };
  }
  return { key, payer, payee, amountPaise };
}

function samePayload(existing: any, input: { payer: string; payee: string; amountPaise: number }) {
  return (
    existing.payer === input.payer &&
    existing.payee === input.payee &&
    Number(existing.amount_paise) === input.amountPaise
  );
}

app.get('/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok' });
  } catch {
    res.status(503).json({ status: 'db_unavailable' });
  }
});

app.post('/payments', async (req, res) => {
  const parsed = validatePaymentBody(req.body, req.header('Idempotency-Key'));
  if ('error' in parsed) {
    return res.status(400).json({ error: parsed.error });
  }

  const id = crypto.randomUUID();
  const inserted = await pool.query(
    \`INSERT INTO payments (id, idempotency_key, payer, payee, amount_paise, status)
     VALUES ($1, $2, $3, $4, $5, 'succeeded')
     ON CONFLICT (idempotency_key) DO NOTHING
     RETURNING *\`,
    [id, parsed.key, parsed.payer, parsed.payee, parsed.amountPaise]
  );

  if (inserted.rows[0]) {
    return res.status(201).json(mapRow(inserted.rows[0]));
  }

  const existing = await pool.query(
    'SELECT * FROM payments WHERE idempotency_key = $1',
    [parsed.key]
  );
  const row = existing.rows[0];
  if (!row) {
    return res.status(500).json({ error: 'Concurrent state lookup failure' });
  }
  if (!samePayload(row, parsed)) {
    return res.status(409).json({ error: 'Idempotency-Key already used with different payload' });
  }
  return res.status(200).json(mapRow(row));
});

app.get('/payments/:id', async (req, res) => {
  const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!uuidRe.test(req.params.id)) {
    return res.status(404).json({ error: 'Payment not found' });
  }
  const { rows } = await pool.query('SELECT * FROM payments WHERE id = $1', [req.params.id]);
  if (!rows[0]) return res.status(404).json({ error: 'Payment not found' });
  return res.json(mapRow(rows[0]));
});

app.get('/payments', async (req, res) => {
  const rawLimit = Number(req.query.limit ?? 50);
  const limit = Number.isInteger(rawLimit) && rawLimit >= 1 ? Math.min(rawLimit, 100) : 50;
  const cursorRaw = typeof req.query.cursor === 'string' ? req.query.cursor : '';

  let rows: any[];
  if (cursorRaw.includes('|')) {
    const [cursorTs, cursorId] = cursorRaw.split('|');
    const result = await pool.query(
      \`SELECT * FROM payments
       WHERE (created_at, id) < ($1::timestamptz, $2::uuid)
       ORDER BY created_at DESC, id DESC
       LIMIT $3\`,
      [cursorTs, cursorId, limit + 1]
    );
    rows = result.rows;
  } else {
    const result = await pool.query(
      \`SELECT * FROM payments
       ORDER BY created_at DESC, id DESC
       LIMIT $1\`,
      [limit + 1]
    );
    rows = result.rows;
  }

  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;
  const last = page[page.length - 1];
  const nextCursor = hasMore && last
    ? \`\${new Date(last.created_at).toISOString()}|\${last.id}\`
    : null;

  return res.json({
    payments: page.map(mapRow),
    nextCursor,
  });
});

const port = Number(process.env.PORT || 3000);
ensureSchema()
  .then(() => {
    app.listen(port, '0.0.0.0', () => console.log(\`Payments service listening on \${port}\`));
  })
  .catch((err) => {
    console.error('Failed to boot DB:', err);
    process.exit(1);
  });
`,
};

async function main() {
  loadEnvFile(path.join(REPO_ROOT, 'apps/api/.env'));
  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) {
    console.error('DATABASE_URL missing.');
    process.exit(1);
  }
  const client = new Client({ connectionString: dbUrl });
  await client.connect();

  try {
    await client.query('BEGIN');

    // 1. Seed Build Challenge: Simulated Payments Backend
    await client.query(
      `INSERT INTO public.apprenticeship_programs (
        id, title, slug, description, short_tagline, duration_days, price_inr,
        tech_stack, difficulty_level, total_projects, status, program_type,
        is_free, what_you_build, what_you_learn, why_build, prerequisites_content,
        supported_languages, available_modes, default_mode, product_contract
      ) VALUES (
        $1, $2, $3, $4, $5, 14, 0,
        ARRAY['Node.js', 'TypeScript', 'PostgreSQL', 'HTTP APIs'], 'beginner', 6, 'live', 'build_challenge',
        true, $6, $7, $8, $9,
        ARRAY['typescript'], ARRAY['editor', 'traditional']::text[], 'editor', $10
      )
      ON CONFLICT (id) DO UPDATE SET
        title = EXCLUDED.title,
        slug = EXCLUDED.slug,
        description = EXCLUDED.description,
        short_tagline = EXCLUDED.short_tagline,
        tech_stack = EXCLUDED.tech_stack,
        total_projects = EXCLUDED.total_projects,
        status = EXCLUDED.status,
        is_free = true,
        supported_languages = EXCLUDED.supported_languages,
        available_modes = EXCLUDED.available_modes,
        default_mode = EXCLUDED.default_mode,
        product_contract = EXCLUDED.product_contract`,
      [
        IDS.programPayments,
        'Simulated Payments Backend',
        'simulated-payments',
        'Build an HTTP payments service backed by PostgreSQL, survive concurrency double-charge attacks, crash/restart interruptions, and slow-query scaling bottlenecks.',
        'Simulated payments lab — no real money, no real UPI, no bank integrations.',
        'A production-style TypeScript REST API (`POST /payments`, `GET /payments/:id`, paginated `GET /payments`) backed by PostgreSQL with atomic idempotency guarantees.',
        'HTTP intake validation, PostgreSQL connection pooling, startup schema idempotency, keyset pagination, and race-condition defense (`UNIQUE` + `ON CONFLICT`).',
        'Real backend engineering is judged under load and failure—not happy paths on localhost.',
        'Basic TypeScript or JavaScript syntax and SQL fundamentals.',
        FULL_CONTRACT_MD,
      ]
    );

    // Language config for typescript
    await client.query(
      `INSERT INTO public.build_challenge_languages (
        id, program_id, language, starter_repo_url, docker_test_image, setup_instructions
      ) VALUES ($1, $2, 'typescript', 'https://github.com/learning-haven/simulated-payments-starter', 'forge-sandbox-node-ts:v1', $3)
      ON CONFLICT (program_id, language) DO UPDATE SET
        docker_test_image = EXCLUDED.docker_test_image,
        setup_instructions = EXCLUDED.setup_instructions`,
      [
        IDS.langTs,
        IDS.programPayments,
        'Write and run TypeScript directly in the Forge browser editor or push to a GitHub repository. Dependencies (`express`, `pg`, `typescript`) are prebuilt into `forge-sandbox-node-ts:v1`.',
      ]
    );

    // 2. Seed Build Stages (3 Project Stages + 3 Break Rounds)
    const stages = [
      {
        id: IDS.stage1,
        num: 1,
        shortId: 'PAY1',
        kind: 'project_stage',
        tier: 'free',
        title: 'Talking HTTP — Validation & In-Memory Payments',
        diff: 'easy',
        desc: 'Expose `GET /health`, `POST /payments` (`201` on valid, `400` on invalid/missing `Idempotency-Key` or bad `amountPaise`), `GET /payments/:id` (`200` or `404`), and `GET /payments` (`{ payments }`).',
        instructions: `### Stage 1 Objective\nImplement the HTTP intake contract inside \`src/server.ts\` using an in-memory map before adding Postgres.\n\n1. \`GET /health\` must return \`200\` with \`{ "status": "ok" }\`.\n2. \`POST /payments\` validates \`Idempotency-Key\` header and \`{ payer, payee, amountPaise }\` where \`amountPaise\` is a positive safe integer (\`> 0\`). Return \`400\` if invalid, \`201\` with the generated UUID receipt if valid.\n3. \`GET /payments/:id\` returns \`200\` with that payment or \`404\` if unknown.\n4. \`GET /payments\` returns \`200\` with \`{ "payments": [...] }\`.`,
        hints: [
          'Check Number.isSafeInteger(body.amountPaise) && body.amountPaise > 0 so decimals like 10.5 or negatives return 400.',
          'Trim req.header("Idempotency-Key") and reject empty strings before allocating an ID.',
        ],
        testCmd: 'stage_1',
        starter: STAGE_1_STARTER_FILES,
        solution: {
          ...REFERENCE_SOLUTION_FULL,
          'src/server.ts': `// Reference Stage 1 in-memory server (clean upgrade path to Stage 2)\n` + REFERENCE_SOLUTION_FULL['src/server.ts'],
        },
        breakCfg: {},
      },
      {
        id: IDS.stage2,
        num: 2,
        shortId: 'PAY2',
        kind: 'project_stage',
        tier: 'free',
        title: 'Keeping Data — PostgreSQL Persistence & Restarts',
        diff: 'medium',
        desc: 'Persist every confirmed payment inside PostgreSQL (`DATABASE_URL`) so created payments survive an application restart and appear in `GET /payments`.',
        instructions: `### Stage 2 Objective\nReplace RAM maps with PostgreSQL persistence via \`pg.Pool\` in \`src/db.ts\`.\n\n1. Call \`ensureSchema()\` before \`app.listen(port)\` so \`CREATE TABLE IF NOT EXISTS payments\` runs cleanly.\n2. Insert payments on \`POST /payments\` using parameterized \`$1..$5\` SQL.\n3. After Stage 2 writes a payment, Forge restarts your container against the same PostgreSQL database and calls \`GET /payments/:id\` + \`GET /payments\`.`,
        hints: [
          'Wait for ensureSchema() to resolve before binding HTTP so /health never passes before the payments table exists.',
          'Postgres BIGINT columns come back as strings in node-pg; wrap with Number(row.amount_paise) when serializing JSON.',
        ],
        testCmd: 'stage_2',
        starter: STAGE_2_STARTER_FILES,
        solution: REFERENCE_SOLUTION_FULL,
        breakCfg: {},
      },
      {
        id: IDS.stage3,
        num: 3,
        shortId: 'PAY3',
        kind: 'project_stage',
        tier: 'free',
        title: 'Safe Retries — Idempotency Replay & 409 Conflict',
        diff: 'medium',
        desc: 'Handle sequential retries using `Idempotency-Key`: return `200` with the original payment for identical retries and `409 Conflict` if the body differs. Both check-then-insert and `UNIQUE` constraint solutions pass.',
        instructions: `### Stage 3 Objective\nEnforce idempotent replay semantics on \`POST /payments\`.\n\n1. If \`Idempotency-Key\` has already been saved with the **exact same** \`payer\`, \`payee\`, and \`amountPaise\`, return \`200 OK\` with the original record and create **no new row**.\n2. If the same key arrives with a different \`payer\`, \`payee\`, or \`amountPaise\`, return \`409 Conflict\`.\n3. Earlier Stage 1 & Stage 2 checks automatically re-run alongside Stage 3.`,
        hints: [
          'Either check existing row by idempotency_key or use INSERT ... ON CONFLICT (idempotency_key) DO NOTHING followed by SELECT. Both cleanly pass Stage 3!',
          'Compare all three body fields (payer, payee, amountPaise) before returning 200 vs 409.',
        ],
        testCmd: 'stage_3',
        starter: STAGE_3_STARTER_FILES,
        solution: REFERENCE_SOLUTION_FULL,
        breakCfg: {},
      },
      {
        id: IDS.break1,
        num: 4,
        shortId: 'BRK1',
        kind: 'break_round',
        tier: 'free',
        title: 'Break Round 1 — Double Charge Under Load',
        diff: 'hard',
        desc: 'Simulation: 24 simultaneous `POST /payments` requests with the same `Idempotency-Key` race across 2 app instances. Guarantee at most 1 ledger row and zero server errors.',
        instructions: `### Incident Simulation\n> *"Your app grew to 10,000 users during hostel fee deadline hour. Under burst retries across multiple instances, some customers were charged twice."*\n\nRead the attack telemetry, inspect your idempotency path in \`src/server.ts\`, fix the concurrency flaw, and re-run the attack. If your Version 1 code already uses an atomic database \`UNIQUE\` conflict constraint, run the attack now to prove it holds!`,
        hints: [
          'An in-memory Map lock only guards one Node process and fails across two load-balanced instances.',
          'Performing SELECT ... then INSERT outside an atomic constraint races between two concurrent connections: use INSERT ... ON CONFLICT (idempotency_key) DO NOTHING returning nothing, then SELECT the winning row.',
        ],
        testCmd: 'break_1_double_charge',
        starter: STAGE_3_STARTER_FILES,
        solution: REFERENCE_SOLUTION_FULL,
        breakCfg: {
          roundNumber: 1,
          attackType: 'double_charge',
          simulationNotice: 'Simulation — Controlled concurrency attack inside Forge isolated test network',
          incidentHeadline: 'Your app grew to 10,000 users. Some customers were charged twice.',
          incidentBody: 'During concurrent burst retries across two load-balanced app instances, check-then-insert logic allows multiple transactions to read zero existing rows and create duplicate ledger entries.',
          explainQuestions: [
            {
              id: 'q1',
              prompt: 'Why can two simultaneous retries create duplicate rows even when a SELECT check exists before INSERT?',
              options: [
                'Because Node garbage collection pauses the SELECT response',
                'Because both requests execute SELECT concurrently before either commits its INSERT, and process-local locks do not span multiple app instances',
                'Because PostgreSQL ignores JSON headers under high CPU',
                'Because Express buffers POST bodies out of order',
              ],
              correctIndex: 1,
              explanation: 'Under concurrent execution without database-enforced serialization/uniqueness, both connections observe "no row yet" and both insert.',
            },
            {
              id: 'q2',
              prompt: 'What is the main operational tradeoff of relying on a PostgreSQL UNIQUE constraint + ON CONFLICT handling?',
              options: [
                'It deletes old payment rows automatically on conflict',
                'PostgreSQL must maintain and lock an extra B-tree unique index on every write, slightly adding insert overhead in exchange for strict atomic safety',
                'It disables connection pooling across restarts',
                'It limits GET /payments responses to 10 rows',
              ],
              correctIndex: 1,
              explanation: 'Every write updates and checks the unique B-tree index in PostgreSQL—a tiny, worthwhile write cost compared to double-charging users.',
            },
          ],
        },
      },
      {
        id: IDS.break2,
        num: 5,
        shortId: 'BRK2',
        kind: 'break_round',
        tier: 'paid',
        title: 'Break Round 2 — Crash & Retry Recovery',
        diff: 'hard',
        desc: 'Simulation: Forge forcefully kills (`SIGKILL`) your container mid-burst, restarts it against PostgreSQL, and retries client keys. Guarantee zero duplicates and zero lost confirmed payments.',
        instructions: `### Incident Simulation\n> *"A server container terminated mid-checkout during peak load, and clients immediately retried upon reconnect."*\n\nEnsure every \`201 Created\` response corresponds to a durable committed row in PostgreSQL before HTTP acknowledgment, and ensure retried keys after process crash replay safely without duplicate writes.`,
        hints: [
          'Never acknowledge 201 Created before await pool.query(...) resolves cleanly.',
          'Ensure app startup runs ensureSchema() idempotently (CREATE TABLE IF NOT EXISTS) without dropping or truncating existing payments!',
        ],
        testCmd: 'break_2_crash_retry',
        starter: STAGE_3_STARTER_FILES,
        solution: REFERENCE_SOLUTION_FULL,
        breakCfg: {
          roundNumber: 2,
          attackType: 'crash_retry',
          simulationNotice: 'Simulation — Host-orchestrated SIGKILL crash & restart test inside Forge runner',
          incidentHeadline: 'A worker crashed mid-burst. Clients retried blindly after reboot.',
          incidentBody: 'Returning responses optimistically before durable PostgreSQL commit—or resetting tables on startup—loses confirmed charges when SIGKILL strikes.',
          explainQuestions: [
            {
              id: 'q1',
              prompt: 'Why must PostgreSQL INSERT complete before sending the 201 HTTP response?',
              options: [
                'So Express logs the status code first',
                'Because once the client receives 201 Created, it trusts the payment is durable—acknowledging early loses data if SIGKILL hits next',
                'So JSON serialization uses less RAM',
                'Because PostgreSQL drops uncommitted tables on port 5432',
              ],
              correctIndex: 1,
              explanation: 'HTTP acknowledgment commits a durability promise to the caller; PostgreSQL WAL commit must precede it.',
            },
            {
              id: 'q2',
              prompt: 'What is the latency cost of waiting for durable database confirmation per write?',
              options: [
                'Zero microseconds',
                'Each write pays one synchronous network/WAL round-trip (~1–5ms locally) rather than instant in-memory return',
                'It blocks all GET /health checks forever',
                'It prevents horizontal scaling',
              ],
              correctIndex: 1,
              explanation: 'Synchronous persistence adds database round-trip + fsync WAL latency on the write path in exchange for zero lost payments on crash.',
            },
          ],
        },
      },
      {
        id: IDS.break3,
        num: 6,
        shortId: 'BRK3',
        kind: 'break_round',
        tier: 'paid',
        title: 'Break Round 3 — Slow List at 15,000 Rows',
        diff: 'hard',
        desc: 'Simulation: 15,000 ledger rows accumulate. Implement bounded index-backed pagination (`GET /payments?limit=50&cursor=...`) staying fast under calibrated latency limits.',
        instructions: `### Incident Simulation\n> *"After 15,000 ledger rows built up, the unpaginated \`GET /payments\` endpoint started buffering tens of megabytes and timing out dashboards."*\n\nImplement \`limit\` (default \`50\`, capped \`1..100\`) and \`cursor\` keyset pagination backed by \`idx_payments_created_id ON payments (created_at DESC, id DESC)\`, returning \`{ payments, nextCursor }\`. Earlier contract and concurrency tests still run.`,
        hints: [
          'Read req.query.limit (default 50, clamp max 100) and req.query.cursor (e.g., createdAt|id).',
          'Add CREATE INDEX IF NOT EXISTS idx_payments_created_id ON payments (created_at DESC, id DESC) and fetch limit + 1 rows to compute nextCursor in O(log N).',
        ],
        testCmd: 'break_3_slow_list',
        starter: STAGE_3_STARTER_FILES,
        solution: REFERENCE_SOLUTION_FULL,
        breakCfg: {
          roundNumber: 3,
          attackType: 'slow_list',
          calibratedP95Ms: 80,
          seedRowCount: 15000,
          simulationNotice: 'Simulation — 15,000-row PostgreSQL ledger latency benchmark',
          incidentHeadline: 'Listing payments slowed down as the ledger grew past 15,000 rows.',
          incidentBody: 'Returning the entire table in one unbounded SELECT * stalls event-loop JSON serialization and scans every heap page.',
          explainQuestions: [
            {
              id: 'q1',
              prompt: 'Why is cursor (keyset) pagination faster than large OFFSET or unpaginated SELECT * as the table grows?',
              options: [
                'Keyset uses the B-tree index to seek directly past the last seen (created_at, id) without reading earlier rows',
                'Cursor removes the WHERE clause',
                'OFFSET uses Redis automatically',
                'JSON arrays serialize faster when unsorted',
              ],
              correctIndex: 0,
              explanation: 'Index keyset filtering skips straight to the boundary in O(log N) + limit instead of scanning and discarding N rows.',
            },
            {
              id: 'q2',
              prompt: 'What constraint or complexity cost does keyset pagination introduce compared to unpaginated lists?',
              options: [
                'It deletes old rows from PostgreSQL',
                'Callers cannot jump directly to arbitrary page numbers like page=42 without an opaque cursor, and writes maintain the sort index',
                'It disables 409 Conflict checking',
                'It breaks GET /payments/:id lookups',
              ],
              correctIndex: 1,
              explanation: 'Keyset pagination trades arbitrary page-number jumps and small index maintenance cost for consistent low latency at depth.',
            },
          ],
        },
      },
    ];

    for (const st of stages) {
      await client.query(
        `INSERT INTO public.build_stages (
          id, program_id, stage_number, short_id, title, difficulty, description,
          instructions, code_example, hints, test_command, docker_test_image,
          timeout_seconds, expected_exit_code, success_criteria, estimated_minutes,
          concepts_content, is_active, sort_order, verification_type,
          stage_version, stage_kind, access_tier, starter_files, contract_markdown,
          break_config, solution_files
        ) VALUES (
          $1, $2, $3, $4, $5, $6, $7,
          $8, $9, $10::jsonb, $11, 'forge-sandbox-node-ts:v1',
          120, 0, '{}'::jsonb, 25,
          $12, true, $3, 'docker_test',
          1, $13, $14, $15::jsonb, $16,
          $17::jsonb, $18::jsonb
        )
        ON CONFLICT (id) DO UPDATE SET
          title = EXCLUDED.title,
          difficulty = EXCLUDED.difficulty,
          description = EXCLUDED.description,
          instructions = EXCLUDED.instructions,
          code_example = EXCLUDED.code_example,
          hints = EXCLUDED.hints,
          test_command = EXCLUDED.test_command,
          docker_test_image = EXCLUDED.docker_test_image,
          stage_kind = EXCLUDED.stage_kind,
          access_tier = EXCLUDED.access_tier,
          starter_files = EXCLUDED.starter_files,
          contract_markdown = EXCLUDED.contract_markdown,
          break_config = EXCLUDED.break_config,
          solution_files = EXCLUDED.solution_files`,
        [
          st.id,
          IDS.programPayments,
          st.num,
          st.shortId,
          st.title,
          st.diff,
          st.desc,
          st.instructions,
          '```typescript\n' + st.solution['src/server.ts'] + '\n```',
          JSON.stringify(st.hints),
          st.testCmd,
          st.instructions,
          st.kind,
          st.tier,
          JSON.stringify(st.starter),
          FULL_CONTRACT_MD,
          JSON.stringify(st.breakCfg),
          JSON.stringify(st.solution),
        ]
      );
    }

    // 3. Seed Routes
    const routes = [
      {
        id: IDS.routeBackend,
        slug: 'backend',
        title: 'Backend Engineering',
        subtitle: 'Node.js · TypeScript · PostgreSQL',
        description:
          'Learn HTTP API contracts, PostgreSQL durability, and idempotent payment handling—assemble Version 1, then defend it under real simulated concurrency, crash, and scale attacks.',
        status: 'active',
        programId: IDS.programPayments,
        freeCh: 3,
        freeBreak: 1,
        hours: 14,
        order: 1,
        meta: {
          projectTitle: 'Simulated Payments Backend',
          projectSlug: 'simulated-payments',
          stack: ['Node.js', 'TypeScript', 'PostgreSQL'],
          disclaimer: 'Simulated payments lab — no real money, no real UPI, no bank integrations.',
          outcomeStatement: 'I built a payment system, it broke under load, I found out why and I fixed it.',
        },
      },
      {
        id: IDS.routeFullstack,
        slug: 'fullstack',
        title: 'Fullstack Web Engineering',
        subtitle: 'React · TypeScript · Realtime APIs',
        description: 'Build interactive collaborative web products from authentication through edge state sync and attack defense.',
        status: 'coming_soon',
        programId: null,
        freeCh: 3,
        freeBreak: 1,
        hours: 18,
        order: 2,
        meta: { stack: ['TypeScript', 'React', 'Postgres'] },
      },
      {
        id: IDS.routeDevops,
        slug: 'devops',
        title: 'DevOps & Cloud Systems',
        subtitle: 'Linux · Containers · CI/CD',
        description: 'Master process isolation, container networking, structured logs, and zero-downtime deployment pipelines.',
        status: 'coming_soon',
        programId: null,
        freeCh: 3,
        freeBreak: 1,
        hours: 16,
        order: 3,
        meta: { stack: ['Linux', 'Docker', 'Observability'] },
      },
      {
        id: IDS.routeDataAi,
        slug: 'data-ai',
        title: 'Data & AI Engineering',
        subtitle: 'Python · SQL · Retrieval Pipelines',
        description: 'Build reliable data pipelines, SQL analytical engines, and latency-bounded evaluation services.',
        status: 'coming_soon',
        programId: null,
        freeCh: 3,
        freeBreak: 1,
        hours: 16,
        order: 4,
        meta: { stack: ['Python', 'PostgreSQL', 'Evaluation'] },
      },
    ];

    for (const r of routes) {
      await client.query(
        `INSERT INTO public.learning_routes (
          id, slug, title, subtitle, description, status, project_program_id,
          free_chapters_count, free_break_rounds, estimated_hours, order_index, metadata
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb)
        ON CONFLICT (slug) DO UPDATE SET
          title = EXCLUDED.title,
          subtitle = EXCLUDED.subtitle,
          description = EXCLUDED.description,
          status = EXCLUDED.status,
          project_program_id = EXCLUDED.project_program_id,
          free_chapters_count = EXCLUDED.free_chapters_count,
          free_break_rounds = EXCLUDED.free_break_rounds,
          estimated_hours = EXCLUDED.estimated_hours,
          order_index = EXCLUDED.order_index,
          metadata = EXCLUDED.metadata`,
        [
          r.id,
          r.slug,
          r.title,
          r.subtitle,
          r.description,
          r.status,
          r.programId,
          r.freeCh,
          r.freeBreak,
          r.hours,
          r.order,
          JSON.stringify(r.meta),
        ]
      );
    }

    // 4. Companion Course linked to Backend Route
    await client.query(
      `INSERT INTO public.courses (
        id, title, slug, description, type, duration_days, difficulty_level,
        is_premium, is_published, item_count, order_index, visibility, route_id, track_order
      ) VALUES (
        $1, 'Backend Systems: Simulated Payments Lab', 'backend-payments-foundations',
        'Three interactive chapters taking you from HTTP boundaries and PostgreSQL persistence to safe retry semantics—ending in Version 1 of your Simulated Payments Backend.',
        'zero_to_hero', 14, 'beginner',
        false, true, 3, 0, 'public', $2, 1
      )
      ON CONFLICT (id) DO UPDATE SET
        title = EXCLUDED.title,
        description = EXCLUDED.description,
        is_premium = false,
        is_published = true,
        item_count = 3,
        route_id = EXCLUDED.route_id,
        track_order = 1`,
      [IDS.courseBackend, IDS.routeBackend]
    );

    // 5. Chapters 1..3
    const chapters = [
      {
        id: IDS.ch1,
        num: 1,
        title: 'Talking HTTP',
        topic: 'http-contracts',
        diff: 'BEGINNER',
        story:
          'Monday morning: a campus event ticketing ledger accepted negative transfer amounts and skipped Idempotency-Key headers, turning charges into credits. Before writing SQL, your first guardrail is the HTTP intake boundary—health checks, explicit status codes (201 vs 400 vs 404), and integer paise validation.',
        est: 25,
        stageId: IDS.stage1,
      },
      {
        id: IDS.ch2,
        num: 2,
        title: 'Keeping Data',
        topic: 'postgres-persistence',
        diff: 'INTERMEDIATE',
        story:
          'Your in-memory ledger passed every local check—until a container restart wiped all confirmed transfers from RAM. A payer fetched GET /payments/:id ten seconds after seeing 201 Created and hit a 404. Now you move receipts into PostgreSQL so data survives crashes and reboots.',
        est: 30,
        stageId: IDS.stage2,
      },
      {
        id: IDS.ch3,
        num: 3,
        title: 'Safe Retries',
        topic: 'idempotency-keys',
        diff: 'INTERMEDIATE',
        story:
          'Hostel Wi-Fi fluctuates. When a client POST /payments times out after 4 seconds, it retries automatically with the same Idempotency-Key. Without key awareness, one transfer turns into two charges. Worse, reusing a key for a modified body must fail clearly with 409 Conflict instead of silently replaying the old transfer.',
        est: 35,
        stageId: IDS.stage3,
      },
    ];

    for (const c of chapters) {
      await client.query(
        `INSERT INTO public.chapters (
          id, course_id, chapter_number, title, topic_tag, difficulty,
          story_hook, est_minutes, is_active, content_version, project_stage_id
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, true, 1, $9)
        ON CONFLICT (id) DO UPDATE SET
          title = EXCLUDED.title,
          topic_tag = EXCLUDED.topic_tag,
          difficulty = EXCLUDED.difficulty,
          story_hook = EXCLUDED.story_hook,
          est_minutes = EXCLUDED.est_minutes,
          project_stage_id = EXCLUDED.project_stage_id`,
        [c.id, IDS.courseBackend, c.num, c.title, c.topic, c.diff, c.story, c.est, c.stageId]
      );
    }

    // 6. Steps per Chapter (Story -> Challenge -> Tutorial -> Quiz -> Project stage -> Complete)
    const stepsData = [
      // CHAPTER 1
      {
        id: IDS.s1Story,
        ch: IDS.ch1,
        num: 1,
        type: 'story_hook',
        title: 'Incident Brief: Strict HTTP Boundaries',
        content: {
          story: chapters[0].story,
          outcome_target: 'Validate payment requests strictly before touching state.',
        },
      },
      {
        id: IDS.s1Challenge,
        ch: IDS.ch1,
        num: 2,
        type: 'challenge',
        title: 'Challenge: Parse & Validate Payment Input',
        content: {
          challenge_id: 'payments-ch1-validate',
          language: 'typescript',
          doc_md: `## Strict Boundary Validation\n\nMoney endpoints never coerce fuzzy strings or decimals silently. Implement \`validatePaymentInput(headers, body)\` so every bad input stops at the door with HTTP \`400\`.\n\n### Rules\n- Extract \`idempotency-key\` (case-insensitive) from \`headers\`; reject missing or blank keys.\n- \`payer\` and \`payee\` must be non-empty trimmed strings.\n- \`amountPaise\` must satisfy \`typeof amountPaise === 'number' && Number.isSafeInteger(amountPaise) && amountPaise > 0\`.\n- Return \`{ ok: true, data: { key, payer, payee, amountPaise } }\` or \`{ ok: false, status: 400, error }\`.`,
          contract_md: FULL_CONTRACT_MD,
          hints: [
            'Normalize header keys case-insensitively because proxies or frameworks lowercase header names.',
            'Reject strings like "500" or floats like 99.5 by requiring Number.isSafeInteger(body?.amountPaise).',
          ],
          tutorial_md: `### Quick Walkthrough\nThink of every HTTP boundary as an explicit parser. Return early with a \`{ ok: false, status: 400, error }\` union before attempting DB writes so corrupted inputs never reach your ledger.`,
          starter_files: {
            'validate.ts': `export interface ValidPaymentInput {
  key: string;
  payer: string;
  payee: string;
  amountPaise: number;
}

export type ValidationResult =
  | { ok: true; data: ValidPaymentInput }
  | { ok: false; status: 400; error: string };

export function validatePaymentInput(
  headers: Record<string, string | undefined>,
  body: any
): ValidationResult {
  // TODO: validate idempotency-key header + payer, payee, amountPaise (> 0 integer)
  return { ok: false, status: 400, error: 'Not implemented' };
}
`,
          },
        },
      },
      {
        id: IDS.s1Tutorial,
        ch: IDS.ch1,
        num: 3,
        type: 'video',
        title: 'Tutorial: HTTP Verbs, Status Codes & Integer Paise',
        content: {
          title: 'HTTP Status Semantics & Integer Currency',
          duration_min: 5,
          focus_note: 'Optional walkthrough — skip anytime if the Contract & Challenge already clicked.',
          skippable: true,
          doc_md: `### Key Notes\n- Use integer minor units (**paise**, \`100 paise = ₹1\`) to avoid IEEE-754 float drift (\`0.1 + 0.2 !== 0.3\`).\n- \`201 Created\` confirms new ledger creation; \`200 OK\` confirms idempotent replay or lookup.\n- \`400 Bad Request\` marks caller validation errors; \`404 Not Found\` marks unknown payment UUIDs.`,
        },
      },
      {
        id: IDS.s1Quiz,
        ch: IDS.ch1,
        num: 4,
        type: 'quiz',
        title: 'Checkpoint Quiz: HTTP Boundaries',
        content: {
          pass_rule: '66',
          quiz_questions: [
            {
              question: 'Why does the API accept `amountPaise` as an integer instead of a decimal rupee value?',
              options: [
                'Express JSON parser drops decimal numbers automatically',
                'Binary floating-point arithmetic introduces rounding errors on totals and balances',
                'PostgreSQL does not have numeric types',
                'UUID generation requires integer multiples',
              ],
              correctAnswer: 'Binary floating-point arithmetic introduces rounding errors on totals and balances',
              explanation: 'Financial ledgers store integer minor units (paise) so additions and ledger invariants stay exact.',
            },
            {
              question: 'What HTTP status code should POST /payments return when Idempotency-Key is empty whitespace?',
              options: ['500 Internal Server Error', '409 Conflict', '400 Bad Request', '200 OK'],
              correctAnswer: '400 Bad Request',
              explanation: 'Missing or malformed client headers are request validation errors (400 Bad Request).',
            },
            {
              question: 'When should GET /payments/:id return 404 Not Found?',
              options: [
                'When no payment exists for that ID (or the ID is not a valid UUID)',
                'When amountPaise is above 10,000',
                'When the database has fewer than 10 rows',
                'Whenever Idempotency-Key header is omitted on GET',
              ],
              correctAnswer: 'When no payment exists for that ID (or the ID is not a valid UUID)',
              explanation: 'GET /payments/:id fetches a specific resource and returns 404 if no matching record exists.',
            },
          ],
        },
      },
      {
        id: IDS.s1Project,
        ch: IDS.ch1,
        num: 5,
        type: 'project_stage',
        title: 'Project Stage 1: Talking HTTP in Payments API',
        content: {
          program_slug: 'simulated-payments',
          stage_id: IDS.stage1,
          stage_number: 1,
        },
      },
      {
        id: IDS.s1Complete,
        ch: IDS.ch1,
        num: 6,
        type: 'complete',
        title: 'Chapter 1 Complete',
        content: {
          completion_celebration: {
            message: 'Talking HTTP Verified',
            linkedin_card_text: 'Built HTTP validation & intake endpoints for my Simulated Payments Backend on Forge.',
          },
          reward_chest: { type: 'fixed', rewards: ['Spellbook: HTTP Status Contracts', 'Spellbook: Input Validation Guards'] },
        },
      },

      // CHAPTER 2
      {
        id: IDS.s2Story,
        ch: IDS.ch2,
        num: 1,
        type: 'story_hook',
        title: 'Incident Brief: Amnesia After Restart',
        content: {
          story: chapters[1].story,
          outcome_target: 'Persist payments in PostgreSQL and keep reads valid across process restarts.',
        },
      },
      {
        id: IDS.s2Challenge,
        ch: IDS.ch2,
        num: 2,
        type: 'challenge',
        title: 'Challenge: PostgreSQL Row Mapping & Ledger Queries',
        content: {
          challenge_id: 'payments-ch2-pg-row',
          language: 'typescript',
          doc_md: `## Translating DB Rows Safely\n\nPostgreSQL stores columns in \`snake_case\` and returns \`BIGINT\` (\`amount_paise\`) as strings in \`node-pg\` to guard precision.\n\nImplement \`toApiPayment(row)\` in \`mapper.ts\` so every persisted database row serializes strictly into the API contract:\n- \`{ id, idempotencyKey, payer, payee, amountPaise, status, createdAt }\`\n- \`amountPaise\` must be a \`number\` (converted cleanly from string/number).\n- \`createdAt\` must be a valid ISO-8601 string.`,
          contract_md: FULL_CONTRACT_MD,
          hints: [
            'node-pg returns row.created_at as a Date object or string — new Date(row.created_at).toISOString() normalizes both.',
            'Convert row.amount_paise with Number(row.amount_paise).',
          ],
          tutorial_md: `### Why node-pg returns BIGINT strings\nJavaScript Numbers lose integer precision past \`Number.MAX_SAFE_INTEGER\` (~9e15). In this lab amounts fit comfortably inside safe integers, so explicit \`Number(row.amount_paise)\` keeps JSON clean and consistent.`,
          starter_files: {
            'mapper.ts': `export interface DbPaymentRow {
  id: string;
  idempotency_key: string;
  payer: string;
  payee: string;
  amount_paise: string | number;
  status: string;
  created_at: Date | string;
}

export function toApiPayment(row: DbPaymentRow) {
  // TODO: map snake_case DB columns into the exact camelCase API JSON shape
  return {
    id: row.id,
  };
}
`,
          },
        },
      },
      {
        id: IDS.s2Tutorial,
        ch: IDS.ch2,
        num: 3,
        type: 'video',
        title: 'Tutorial: Connection Pooling, DDL & Survivable Restarts',
        content: {
          title: 'PostgreSQL Durability with pg.Pool',
          duration_min: 6,
          focus_note: 'Optional tutorial — skip anytime to go straight to Quiz & Project Stage.',
          skippable: true,
          doc_md: `### Key Notes\n- Run idempotent \`CREATE TABLE IF NOT EXISTS payments\` during service startup before \`app.listen\`.\n- Never concatenate user inputs into SQL strings — always pass \`$1, $2\` bound parameter arrays.`,
        },
      },
      {
        id: IDS.s2Quiz,
        ch: IDS.ch2,
        num: 4,
        type: 'quiz',
        title: 'Checkpoint Quiz: Durable Persistence',
        content: {
          pass_rule: '66',
          quiz_questions: [
            {
              question: 'Why does the app run `CREATE TABLE IF NOT EXISTS payments` before listening on HTTP?',
              options: [
                'To erase old rows on every deploy',
                'So incoming POST /payments requests immediately after boot never fail with "relation payments does not exist"',
                'To bypass authentication',
                'Because Express disables HTTP routing without DDL',
              ],
              correctAnswer: 'So incoming POST /payments requests immediately after boot never fail with "relation payments does not exist"',
              explanation: 'Initializing idempotent schema before listening ensures GET /health accurately reflects readiness.',
            },
            {
              question: 'What happens if your service stores confirmed payments only in a JavaScript Map when Stage 2 restarts the container?',
              options: [
                'Docker preserves the V8 heap across restarts automatically',
                'All confirmed payments are lost and GET /payments/:id returns 404',
                'PostgreSQL copies the Map automatically',
                'The port changes from 3000 to 5432',
              ],
              correctAnswer: 'All confirmed payments are lost and GET /payments/:id returns 404',
              explanation: 'Process memory is ephemeral; PostgreSQL WAL storage persists data across container restarts.',
            },
            {
              question: 'Why must SQL queries use positional parameters (`$1, $2`) instead of template strings?',
              options: [
                'Postgres does not support double quotes',
                'Parameterized queries prevent SQL injection and safely allow query plan caching',
                'Template strings cannot pass numbers',
                'Parameters automatically encrypt columns',
              ],
              correctAnswer: 'Parameterized queries prevent SQL injection and safely allow query plan caching',
              explanation: 'Bound parameters treat payer/payee strings purely as literals rather than executable SQL syntax.',
            },
          ],
        },
      },
      {
        id: IDS.s2Project,
        ch: IDS.ch2,
        num: 5,
        type: 'project_stage',
        title: 'Project Stage 2: Keeping Data Across Restarts',
        content: {
          program_slug: 'simulated-payments',
          stage_id: IDS.stage2,
          stage_number: 2,
        },
      },
      {
        id: IDS.s2Complete,
        ch: IDS.ch2,
        num: 6,
        type: 'complete',
        title: 'Chapter 2 Complete',
        content: {
          completion_celebration: {
            message: 'Durable Postgres Ledger Verified',
            linkedin_card_text: 'Added PostgreSQL persistence & crash-restart survival to my Simulated Payments Backend on Forge.',
          },
          reward_chest: { type: 'fixed', rewards: ['Spellbook: Postgres Pool & DDL', 'Spellbook: Restart Persistence Contract'] },
        },
      },

      // CHAPTER 3
      {
        id: IDS.s3Story,
        ch: IDS.ch3,
        num: 1,
        type: 'story_hook',
        title: 'Incident Brief: Retried Mobile Checkouts',
        content: {
          story: chapters[2].story,
          outcome_target: 'Safely replay identical retries with 200 and reject altered payloads with 409.',
        },
      },
      {
        id: IDS.s3Challenge,
        ch: IDS.ch3,
        num: 2,
        type: 'challenge',
        title: 'Challenge: Replay vs 409 Conflict Decision',
        content: {
          challenge_id: 'payments-ch3-idempotency',
          language: 'typescript',
          doc_md: `## Idempotent Replay vs Payload Mismatch\n\nWhen a request arrives with an \`Idempotency-Key\` that already exists in your ledger, you must inspect whether its intent matches the saved payment.\n\nImplement \`resolveRetryAction(existing, incoming)\` in \`retry.ts\`:\n- If \`existing\` is \`null\` -> return \`'create_201'\`\n- If \`payer\`, \`payee\`, and \`amountPaise\` all match \`existing\` -> return \`'replay_200'\`\n- If any field differs -> return \`'conflict_409'\``,
          contract_md: FULL_CONTRACT_MD,
          hints: [
            'Normalize string comparisons cleanly (or compare exact validated strings) and verify numeric equality on amountPaise.',
          ],
          tutorial_md: `### First Version Note\nChecking if a key exists before inserting handles **one-at-a-time sequential retries**. Note that using a database \`UNIQUE(idempotency_key)\` constraint + conflict handling right now already solves simultaneous races too—both approaches are cleanly valid here!`,
          starter_files: {
            'retry.ts': `export interface StoredPayment {
  id: string;
  idempotencyKey: string;
  payer: string;
  payee: string;
  amountPaise: number;
}

export interface IncomingPayment {
  payer: string;
  payee: string;
  amountPaise: number;
}

export function resolveRetryAction(
  existing: StoredPayment | null,
  incoming: IncomingPayment
): 'create_201' | 'replay_200' | 'conflict_409' {
  // TODO: return 'create_201', 'replay_200', or 'conflict_409'
  return 'create_201';
}
`,
          },
        },
      },
      {
        id: IDS.s3Tutorial,
        ch: IDS.ch3,
        num: 3,
        type: 'video',
        title: 'Tutorial: Idempotency Keys & First-Version Tradeoffs',
        content: {
          title: 'Lookup-Then-Insert vs Unique Constraint Concurrency',
          duration_min: 6,
          focus_note: 'This tutorial shows a simple first version; adding a Postgres UNIQUE constraint from the start also passes.',
          skippable: true,
          doc_md: `### Important Note on First Versions\nThe simple flow checks \`SELECT ... WHERE idempotency_key = $1\`, then returns \`200\`/\`409\` or runs \`INSERT\`. That passes sequential retries cleanly, though parallel retries can still race before \`Version 1\` hardening. Feel free to use \`ON CONFLICT (idempotency_key) DO NOTHING\` right now if you already see the concurrency guarantee!`,
        },
      },
      {
        id: IDS.s3Quiz,
        ch: IDS.ch3,
        num: 4,
        type: 'quiz',
        title: 'Checkpoint Quiz: Idempotency Contracts',
        content: {
          pass_rule: '66',
          quiz_questions: [
            {
              question: 'What must POST /payments return when a client retries with the same Idempotency-Key and identical body?',
              options: [
                '201 Created with a new payment ID',
                '409 Conflict',
                '200 OK with the exact original payment object and zero extra ledger rows',
                '400 Bad Request',
              ],
              correctAnswer: '200 OK with the exact original payment object and zero extra ledger rows',
              explanation: 'Idempotent replay returns 200 OK with the original receipt so the client knows its transfer succeeded once.',
            },
            {
              question: 'When should POST /payments return 409 Conflict?',
              options: [
                'Whenever the caller repeats an identical retry',
                'When an existing Idempotency-Key is sent again with a different payer, payee, or amountPaise',
                'When amountPaise equals 1',
                'When GET /health returns 200',
              ],
              correctAnswer: 'When an existing Idempotency-Key is sent again with a different payer, payee, or amountPaise',
              explanation: '409 Conflict alerts the client that it accidentally reused a key for a different payment request.',
            },
            {
              question: 'If you enforce a PostgreSQL UNIQUE constraint on idempotency_key in Chapter 3, will Stage 3 pass?',
              options: [
                'No, Stage 3 requires a buggy implementation first',
                'Yes—clean concurrent-safe code passes Stage 3 and will also survive Break Round 1',
                'Only if you remove GET /payments',
                'Only in in-memory mode',
              ],
              correctAnswer: 'Yes—clean concurrent-safe code passes Stage 3 and will also survive Break Round 1',
              explanation: 'Forge tests observable contracts only and never punishes clean code written upfront.',
            },
          ],
        },
      },
      {
        id: IDS.s3Project,
        ch: IDS.ch3,
        num: 5,
        type: 'project_stage',
        title: 'Project Stage 3: Ship Idempotency for Version 1',
        content: {
          program_slug: 'simulated-payments',
          stage_id: IDS.stage3,
          stage_number: 3,
        },
      },
      {
        id: IDS.s3Complete,
        ch: IDS.ch3,
        num: 6,
        type: 'complete',
        title: 'Version 1 Reached',
        content: {
          completion_celebration: {
            message: 'Simulated Payments Backend — Version 1 Ready',
            linkedin_card_text: 'Completed Version 1 of the Simulated Payments Backend (Node.js, TypeScript, PostgreSQL) on Forge!',
          },
          reward_chest: { type: 'fixed', rewards: ['Spellbook: Idempotency Keys & 409 Conflict', 'Unlocked Break Round 1'] },
        },
      },
    ];

    for (const s of stepsData) {
      await client.query(
        `INSERT INTO public.steps (id, chapter_id, step_number, type, title, content, step_version)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb, 1)
         ON CONFLICT (chapter_id, step_number) DO UPDATE SET
           type = EXCLUDED.type,
           title = EXCLUDED.title,
           content = EXCLUDED.content`,
        [s.id, s.ch, s.num, s.type, s.title, JSON.stringify(s.content)]
      );
    }

    // 7. Unlockable Spellbook Cards
    const cards = [
      {
        slug: 'http-status-contracts',
        ch: 1,
        title: 'HTTP Status Contracts (201 vs 200 vs 409)',
        cat: 'HTTP APIs',
        sum: 'Use `201 Created` when inserting a fresh payment, `200 OK` on safe replay or read, `400` on validation errors, `404` on unknown IDs, and `409 Conflict` when an idempotency key collides with altered data.',
        code: `if (!existing) return res.status(201).json(row);\nif (!sameBody(existing, req.body)) return res.status(409).json({ error: 'Conflict' });\nreturn res.status(200).json(existing);`,
      },
      {
        slug: 'input-validation-guards',
        ch: 1,
        title: 'Boundary Guards & Integer Paise',
        cat: 'Validation',
        sum: 'Store minor currency units (`paise`) as exact integers rather than floating point numbers (`0.1 + 0.2 !== 0.3`), guarding with `Number.isSafeInteger(amount) && amount > 0`.',
        code: `const valid = Number.isSafeInteger(amountPaise) && amountPaise > 0;`,
      },
      {
        slug: 'postgres-pool-ddl',
        ch: 2,
        title: 'Startup Schema & Parameterized Pools',
        cat: 'PostgreSQL',
        sum: 'Initialize idempotent DDL before binding HTTP ports, and always bind parameters (`$1..$N`) so user inputs can never execute arbitrary SQL.',
        code: `await pool.query('SELECT * FROM payments WHERE id = $1', [id]);`,
      },
      {
        slug: 'restart-persistence-contract',
        ch: 2,
        title: 'Crash-Survivable State Beyond RAM',
        cat: 'Reliability',
        sum: 'Process heaps disappear on deploys and SIGKILL crashes. Acknowledge `201` only after `await pool.query(...)` commits cleanly to PostgreSQL WAL storage.',
        code: `ensureSchema().then(() => app.listen(port, '0.0.0.0'));`,
      },
      {
        slug: 'idempotency-keys-409',
        ch: 3,
        title: 'Idempotency Keys & Payload Fingerprinting',
        cat: 'Distributed Systems',
        sum: 'Network timeouts trigger automatic client retries. Matching keys return the original receipt without double charging; mismatched bodies return `409 Conflict`.',
        code: `const same = row.payer === payer && row.payee === payee && Number(row.amount_paise) === amountPaise;`,
      },
      {
        slug: 'atomic-unique-conflict-pagination',
        ch: 4,
        title: 'Atomic ON CONFLICT & Keyset Pagination',
        cat: 'Concurrency & Scale',
        sum: 'Defeat multi-instance races using `INSERT ... ON CONFLICT (idempotency_key) DO NOTHING RETURNING *`, and keep ledger listing O(log N) with composite index keyset cursors `(created_at, id) < ($1, $2)`.',
        code: `INSERT INTO payments (...) VALUES (...) ON CONFLICT (idempotency_key) DO NOTHING RETURNING *;`,
      },
    ];

    for (let i = 0; i < cards.length; i++) {
      const c = cards[i];
      await client.query(
        `INSERT INTO public.spellbook_cards (
          slug, course_id, chapter_number, title, category, summary_md, code_snippet, language, order_index
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'typescript', $8)
        ON CONFLICT (slug) DO UPDATE SET
          chapter_number = EXCLUDED.chapter_number,
          title = EXCLUDED.title,
          category = EXCLUDED.category,
          summary_md = EXCLUDED.summary_md,
          code_snippet = EXCLUDED.code_snippet,
          order_index = EXCLUDED.order_index`,
        [c.slug, IDS.courseBackend, c.ch, c.title, c.cat, c.sum, c.code, i + 1]
      );
    }

    // Route nodes and banners depend on the rows seeded above (migration 20270101000100).
    await client.query('SELECT public.seed_forge_backend_route_map();');

    await client.query('COMMIT');
    console.log('✓ Seeded Forge V1 Backend Route, Simulated Payments Challenge (3 stages + 3 break rounds), Companion Course (3 chapters / 18 steps), and 6 Spellbook cards.');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error('Seed error:', err);
  process.exit(1);
});
