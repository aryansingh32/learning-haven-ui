import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import pg from 'pg';

const { Pool } = pg;

const ALLOWED_SUITES = new Set([
  'chapter1_challenge',
  'stage_1',
  'chapter2_challenge',
  'stage_2',
  'chapter3_challenge',
  'stage_3',
  'break_1_double_charge',
  'break_2_phase1',
  'break_2_phase2',
  'break_3_slow_list',
]);

const SUITE = (process.env.SUITE || '').trim();
const APP_URL = (process.env.APP_URL || 'http://app:3000').replace(/\/+$/, '');
const APP_URL_2 = (process.env.APP_URL_2 || '').trim().replace(/\/+$/, '');
const DATABASE_URL = (process.env.DATABASE_URL || '').trim();
const BENCHMARK_P95_MS = Number(process.env.BENCHMARK_P95_MS || '150');
const APP_STARTUP_TIMEOUT_MS = Number(process.env.APP_STARTUP_TIMEOUT_MS || '45000');
const STAGE2_AFTER_RESTART = ['1', 'true', 'yes'].includes(
  String(process.env.STAGE2_AFTER_RESTART || '').toLowerCase()
);
const CHECK_ID = (process.env.CHECK_ID || '').trim();
const CRASH_STATE_FILE = process.env.CRASH_STATE_FILE || '/tmp/crash_state.json';
const STAGE2_STATE_FILE = process.env.STAGE2_STATE_FILE || '/tmp/stage2_state.json';
const CRASH_STATE_KEY = (process.env.CRASH_STATE_KEY || 'latest').trim();
const SEED_ROW_COUNT = Number(process.env.SEED_ROW_COUNT || '15000');

function randHex(bytes = 4) {
  return crypto.randomBytes(bytes).toString('hex');
}

function makePaymentInput(overrides = {}) {
  return {
    idempotencyKey: `idem_${crypto.randomUUID()}`,
    payer: `usr_payer_${randHex(5)}`,
    payee: `mrc_payee_${randHex(5)}`,
    amountPaise: crypto.randomInt(100, 999900),
    ...overrides,
  };
}

function quoteIdent(ident) {
  return `"${String(ident).replace(/"/g, '""')}"`;
}

function roundMs(value) {
  return Math.round(value * 100) / 100;
}

function percentile(sortedAsc, p) {
  if (sortedAsc.length === 0) return 0;
  const idx = Math.min(sortedAsc.length - 1, Math.max(0, Math.ceil((p / 100) * sortedAsc.length) - 1));
  return roundMs(sortedAsc[idx]);
}

function computeLatencyStats(samplesMs) {
  const sorted = [...samplesMs].sort((a, b) => a - b);
  const sum = samplesMs.reduce((acc, v) => acc + v, 0);
  return {
    sampleCount: samplesMs.length,
    minMs: roundMs(sorted[0] ?? 0),
    meanMs: roundMs(samplesMs.length ? sum / samplesMs.length : 0),
    p50Ms: percentile(sorted, 50),
    p95Ms: percentile(sorted, 95),
    p99Ms: percentile(sorted, 99),
    maxMs: roundMs(sorted[sorted.length - 1] ?? 0),
  };
}

async function httpRequest(baseUrl, path, options = {}) {
  const {
    method = 'GET',
    headers = {},
    body = undefined,
    timeoutMs = 10000,
  } = options;

  const startNs = process.hrtime.bigint();
  try {
    const reqHeaders = { ...headers };
    let payload = body;
    if (body !== undefined && typeof body !== 'string') {
      payload = JSON.stringify(body);
      if (!Object.keys(reqHeaders).some((k) => k.toLowerCase() === 'content-type')) {
        reqHeaders['Content-Type'] = 'application/json';
      }
    }

    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: reqHeaders,
      body: payload,
      signal: AbortSignal.timeout(timeoutMs),
    });

    const rawText = await res.text();
    const durationMs = Number(process.hrtime.bigint() - startNs) / 1e6;

    let json = null;
    let parseError = false;
    if (rawText.length > 0) {
      try {
        json = JSON.parse(rawText);
      } catch {
        parseError = true;
      }
    }

    return {
      status: res.status,
      ok: res.ok,
      json,
      rawText,
      parseError,
      durationMs,
      networkError: null,
    };
  } catch (err) {
    const durationMs = Number(process.hrtime.bigint() - startNs) / 1e6;
    return {
      status: 0,
      ok: false,
      json: null,
      rawText: '',
      parseError: false,
      durationMs,
      networkError: err?.name === 'TimeoutError' ? `Request timed out after ${timeoutMs}ms` : (err?.message || String(err)),
    };
  }
}

async function postPayment(baseUrl, input, timeoutMs = 10000) {
  const headers = {};
  if (input.idempotencyKey !== undefined && input.idempotencyKey !== null) {
    headers['Idempotency-Key'] = String(input.idempotencyKey);
  }
  const body = {};
  if (input.payer !== undefined) body.payer = input.payer;
  if (input.payee !== undefined) body.payee = input.payee;
  if (input.amountPaise !== undefined) body.amountPaise = input.amountPaise;

  return httpRequest(baseUrl, '/payments', {
    method: 'POST',
    headers,
    body,
    timeoutMs,
  });
}

function validatePaymentShape(obj, expectedInput = null) {
  const errors = [];
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    return { valid: false, errors: ['Response body is not a JSON object'] };
  }
  if (obj.id === undefined || obj.id === null || String(obj.id).trim() === '') {
    errors.push('Missing non-empty "id"');
  }
  if (typeof obj.idempotencyKey !== 'string' || obj.idempotencyKey.trim() === '') {
    errors.push('Missing non-empty string "idempotencyKey"');
  }
  if (typeof obj.payer !== 'string' || obj.payer.trim() === '') {
    errors.push('Missing non-empty string "payer"');
  }
  if (typeof obj.payee !== 'string' || obj.payee.trim() === '') {
    errors.push('Missing non-empty string "payee"');
  }
  if (typeof obj.amountPaise !== 'number' || !Number.isSafeInteger(obj.amountPaise) || obj.amountPaise <= 0) {
    errors.push(`Invalid "amountPaise" (expected positive safe integer, got ${JSON.stringify(obj.amountPaise)})`);
  }
  if (typeof obj.status !== 'string' || obj.status.trim() === '') {
    errors.push('Missing non-empty string "status"');
  }
  if (typeof obj.createdAt !== 'string' || Number.isNaN(Date.parse(obj.createdAt))) {
    errors.push(`Invalid ISO date string "createdAt" (${JSON.stringify(obj.createdAt)})`);
  }

  if (expectedInput) {
    if (obj.idempotencyKey !== expectedInput.idempotencyKey) {
      errors.push(`idempotencyKey mismatch: expected "${expectedInput.idempotencyKey}", got "${obj.idempotencyKey}"`);
    }
    if (obj.payer !== expectedInput.payer) {
      errors.push(`payer mismatch: expected "${expectedInput.payer}", got "${obj.payer}"`);
    }
    if (obj.payee !== expectedInput.payee) {
      errors.push(`payee mismatch: expected "${expectedInput.payee}", got "${obj.payee}"`);
    }
    if (obj.amountPaise !== expectedInput.amountPaise) {
      errors.push(`amountPaise mismatch: expected ${expectedInput.amountPaise}, got ${JSON.stringify(obj.amountPaise)}`);
    }
  }

  return { valid: errors.length === 0, errors };
}

function isHealthOk(res) {
  return (
    res.status === 200 &&
    res.json &&
    typeof res.json === 'object' &&
    (res.json.status === 'ok' || res.json.ok === true)
  );
}

async function waitForHealth(baseUrl, label = 'app') {
  const deadline = Date.now() + APP_STARTUP_TIMEOUT_MS;
  let lastRes = null;
  while (Date.now() < deadline) {
    const res = await httpRequest(baseUrl, '/health', { timeoutMs: 2000 });
    lastRes = res;
    if (isHealthOk(res)) {
      return { ok: true, res };
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  return { ok: false, lastRes, label };
}

function createCheck(name, passed, sent, expected, actual) {
  return { name, passed: Boolean(passed), sent, expected, actual };
}

async function waitForPostgres(pool) {
  const deadline = Date.now() + 15000;
  let lastErr = null;
  while (Date.now() < deadline) {
    try {
      await pool.query('SELECT 1');
      return;
    } catch (err) {
      lastErr = err;
      await new Promise((r) => setTimeout(r, 200));
    }
  }
  throw new Error(`PostgreSQL did not become ready within 15s: ${lastErr?.message || lastErr}`);
}

async function inspectPaymentsSchema(pool) {
  const res = await pool.query(
    `SELECT column_name, data_type, is_nullable, column_default, is_identity
     FROM information_schema.columns
     WHERE table_schema = current_schema()
       AND table_name = 'payments'
     ORDER BY ordinal_position`
  );
  if (res.rows.length === 0) {
    return { exists: false, rawCols: [], colMap: null };
  }

  const findCol = (candidates) => {
    for (const c of candidates) {
      const exact = res.rows.find((r) => r.column_name === c);
      if (exact) return exact.column_name;
    }
    for (const c of candidates) {
      const lower = res.rows.find((r) => r.column_name.toLowerCase() === c.toLowerCase());
      if (lower) return lower.column_name;
    }
    return null;
  };

  const colMap = {
    id: findCol(['id']),
    idempotencyKey: findCol(['idempotency_key', 'idempotencyKey', 'idempotencykey']),
    payer: findCol(['payer']),
    payee: findCol(['payee']),
    amountPaise: findCol(['amount_paise', 'amountPaise', 'amountpaise', 'amount']),
    status: findCol(['status']),
    createdAt: findCol(['created_at', 'createdAt', 'createdat']),
  };

  return { exists: true, rawCols: res.rows, colMap };
}

async function queryPaymentRowsByKey(pool, schemaInfo, idempotencyKey) {
  const keyCol = schemaInfo.colMap?.idempotencyKey;
  if (!keyCol) {
    throw new Error('Column "idempotency_key" not found in "payments" table');
  }
  const sql = `SELECT * FROM payments WHERE ${quoteIdent(keyCol)} = $1`;
  const res = await pool.query(sql, [idempotencyKey]);
  return res.rows;
}

async function queryPaymentRowsById(pool, schemaInfo, id) {
  const idCol = schemaInfo.colMap?.id;
  if (!idCol) {
    throw new Error('Column "id" not found in "payments" table');
  }
  const sql = `SELECT * FROM payments WHERE ${quoteIdent(idCol)}::text = $1`;
  const res = await pool.query(sql, [String(id)]);
  return res.rows;
}

function rowMatchesInput(row, colMap, expected) {
  const issues = [];
  if (colMap.id && expected.id !== undefined && String(row[colMap.id]) !== String(expected.id)) {
    issues.push(`db id=${row[colMap.id]} != ${expected.id}`);
  }
  if (colMap.payer && row[colMap.payer] !== expected.payer) {
    issues.push(`db payer=${row[colMap.payer]} != ${expected.payer}`);
  }
  if (colMap.payee && row[colMap.payee] !== expected.payee) {
    issues.push(`db payee=${row[colMap.payee]} != ${expected.payee}`);
  }
  if (colMap.amountPaise && Number(row[colMap.amountPaise]) !== Number(expected.amountPaise)) {
    issues.push(`db amount=${row[colMap.amountPaise]} != ${expected.amountPaise}`);
  }
  return issues;
}

function buildResult(passed, category, summary, checks, metrics = {}) {
  return { passed, category, summary, checks, metrics };
}

function isTimeoutFailure(res) {
  return Boolean(res?.networkError && res.networkError.includes('timed out'));
}

async function runStage1() {
  const checks = [];
  const health = await waitForHealth(APP_URL, 'app');
  checks.push(
    createCheck(
      'health_check',
      health.ok,
      'GET /health',
      'HTTP 200 with { status: "ok" } or { ok: true }',
      health.ok
        ? `HTTP 200 ${JSON.stringify(health.res.json)}`
        : health.lastRes?.networkError || `HTTP ${health.lastRes?.status} ${health.lastRes?.rawText?.slice(0, 120)}`
    )
  );
  if (!health.ok) {
    const cat = isTimeoutFailure(health.lastRes) ? 'timed_out' : 'test_failed';
    return buildResult(false, cat, 'Server failed /health readiness check', checks);
  }

  // Create valid payment
  const input = makePaymentInput();
  const createRes = await postPayment(APP_URL, input);
  const shape = validatePaymentShape(createRes.json, input);
  const createOk = createRes.status === 201 && shape.valid;
  checks.push(
    createCheck(
      'create_payment_valid',
      createOk,
      `POST /payments (Idempotency-Key: ${input.idempotencyKey}, amountPaise: ${input.amountPaise})`,
      'HTTP 201 with valid payment JSON matching input',
      createRes.networkError ||
        `HTTP ${createRes.status}${shape.valid ? '' : ` (${shape.errors.join('; ')})`}`
    )
  );

  // GET /payments/:id
  if (createOk) {
    const createdId = createRes.json.id;
    const getRes = await httpRequest(APP_URL, `/payments/${encodeURIComponent(String(createdId))}`);
    const getShape = validatePaymentShape(getRes.json, input);
    const getOk = getRes.status === 200 && getShape.valid && String(getRes.json.id) === String(createdId);
    checks.push(
      createCheck(
        'get_payment_by_id',
        getOk,
        `GET /payments/${createdId}`,
        `HTTP 200 with payment id=${createdId}`,
        getRes.networkError ||
          `HTTP ${getRes.status}${getShape.valid ? '' : ` (${getShape.errors.join('; ')})`}`
      )
    );

    const unknownId = /^\d+$/.test(String(createdId)) ? '999999999' : crypto.randomUUID();
    const notFoundRes = await httpRequest(APP_URL, `/payments/${encodeURIComponent(unknownId)}`);
    checks.push(
      createCheck(
        'get_payment_unknown_id',
        notFoundRes.status === 404,
        `GET /payments/${unknownId}`,
        'HTTP 404',
        notFoundRes.networkError || `HTTP ${notFoundRes.status}`
      )
    );
  } else {
    const unknownId = crypto.randomUUID();
    const notFoundRes = await httpRequest(APP_URL, `/payments/${unknownId}`);
    checks.push(
      createCheck(
        'get_payment_unknown_id',
        notFoundRes.status === 404,
        `GET /payments/${unknownId}`,
        'HTTP 404',
        notFoundRes.networkError || `HTTP ${notFoundRes.status}`
      )
    );
  }

  // Validation negative cases -> 400
  const invalidCases = [
    {
      name: 'validation_missing_idempotency_key',
      desc: 'POST /payments without Idempotency-Key header',
      input: makePaymentInput({ idempotencyKey: undefined }),
    },
    {
      name: 'validation_empty_idempotency_key',
      desc: 'POST /payments with whitespace Idempotency-Key',
      input: makePaymentInput({ idempotencyKey: '   ' }),
    },
    {
      name: 'validation_missing_payer',
      desc: 'POST /payments missing payer',
      input: makePaymentInput({ payer: undefined }),
    },
    {
      name: 'validation_missing_payee',
      desc: 'POST /payments missing payee',
      input: makePaymentInput({ payee: '' }),
    },
    {
      name: 'validation_amount_zero',
      desc: 'POST /payments with amountPaise=0',
      input: makePaymentInput({ amountPaise: 0 }),
    },
    {
      name: 'validation_amount_negative',
      desc: 'POST /payments with amountPaise=-5',
      input: makePaymentInput({ amountPaise: -5 }),
    },
    {
      name: 'validation_amount_float',
      desc: 'POST /payments with amountPaise=1.5',
      input: makePaymentInput({ amountPaise: 1.5 }),
    },
    {
      name: 'validation_amount_missing',
      desc: 'POST /payments missing amountPaise',
      input: makePaymentInput({ amountPaise: undefined }),
    },
  ];

  for (const tc of invalidCases) {
    const res = await postPayment(APP_URL, tc.input);
    checks.push(
      createCheck(
        tc.name,
        res.status === 400,
        tc.desc,
        'HTTP 400',
        res.networkError || `HTTP ${res.status}`
      )
    );
  }

  const failedCount = checks.filter((c) => !c.passed).length;
  const passed = failedCount === 0;
  return buildResult(
    passed,
    passed ? 'passed' : 'test_failed',
    passed
      ? `Stage 1 passed (${checks.length}/${checks.length} checks)`
      : `Stage 1 failed (${failedCount}/${checks.length} checks failed)`,
    checks,
    { totalChecks: checks.length, passedChecks: checks.length - failedCount, failedChecks: failedCount }
  );
}

async function runStage2(pool) {
  const checks = [];
  const health = await waitForHealth(APP_URL, 'app');
  checks.push(
    createCheck(
      'health_check',
      health.ok,
      'GET /health',
      'HTTP 200',
      health.ok ? 'HTTP 200' : health.lastRes?.networkError || `HTTP ${health.lastRes?.status}`
    )
  );
  if (!health.ok) {
    return buildResult(false, isTimeoutFailure(health.lastRes) ? 'timed_out' : 'test_failed', 'Server failed /health check', checks);
  }

  const schemaInfo = await inspectPaymentsSchema(pool);
  checks.push(
    createCheck(
      'payments_table_exists',
      schemaInfo.exists && Boolean(schemaInfo.colMap.id) && Boolean(schemaInfo.colMap.idempotencyKey),
      'Inspect PostgreSQL table "payments"',
      'Table "payments" exists with id, idempotency_key, payer, payee, amount_paise, created_at',
      schemaInfo.exists
        ? `Columns: ${schemaInfo.rawCols.map((c) => c.column_name).join(', ')}`
        : 'Table "payments" not found in PostgreSQL'
    )
  );

  if (!schemaInfo.exists) {
    return buildResult(false, 'test_failed', 'PostgreSQL table "payments" does not exist', checks);
  }

  if (STAGE2_AFTER_RESTART) {
    let target = null;
    if (CHECK_ID) {
      const rows = await queryPaymentRowsById(pool, schemaInfo, CHECK_ID);
      if (rows.length > 0) {
        const r = rows[0];
        target = {
          id: r[schemaInfo.colMap.id],
          idempotencyKey: r[schemaInfo.colMap.idempotencyKey],
          payer: r[schemaInfo.colMap.payer],
          payee: r[schemaInfo.colMap.payee],
          amountPaise: Number(r[schemaInfo.colMap.amountPaise]),
        };
      }
    } else {
      try {
        const raw = await fs.readFile(STAGE2_STATE_FILE, 'utf8');
        target = JSON.parse(raw);
      } catch {
        const orderCol = schemaInfo.colMap.createdAt || schemaInfo.colMap.id;
        const latestRes = await pool.query(`SELECT * FROM payments ORDER BY ${quoteIdent(orderCol)} DESC LIMIT 1`);
        if (latestRes.rows.length > 0) {
          const r = latestRes.rows[0];
          target = {
            id: r[schemaInfo.colMap.id],
            idempotencyKey: r[schemaInfo.colMap.idempotencyKey],
            payer: r[schemaInfo.colMap.payer],
            payee: r[schemaInfo.colMap.payee],
            amountPaise: Number(r[schemaInfo.colMap.amountPaise]),
          };
        }
      }
    }

    if (!target) {
      checks.push(
        createCheck(
          'stage2_after_restart_target',
          false,
          `Verify persisted row after restart (CHECK_ID=${CHECK_ID || 'auto'})`,
          'Persisted payment row found in PostgreSQL',
          'No pre-restart payment found in PostgreSQL'
        )
      );
      return buildResult(false, 'test_failed', 'Stage 2 restart check failed: pre-restart payment not found in DB', checks);
    }

    const dbRows = await queryPaymentRowsById(pool, schemaInfo, target.id);
    checks.push(
      createCheck(
        'db_row_persisted_after_restart',
        dbRows.length === 1,
        `SELECT * FROM payments WHERE id = ${target.id}`,
        '1 row in PostgreSQL',
        `${dbRows.length} row(s) found`
      )
    );

    const getRes = await httpRequest(APP_URL, `/payments/${encodeURIComponent(String(target.id))}`);
    const getShape = validatePaymentShape(getRes.json, target);
    checks.push(
      createCheck(
        'get_payment_after_restart',
        getRes.status === 200 && getShape.valid,
        `GET /payments/${target.id} (after restart)`,
        'HTTP 200 with persisted payment JSON',
        getRes.networkError || `HTTP ${getRes.status}${getShape.valid ? '' : ` (${getShape.errors.join('; ')})`}`
      )
    );

    const listRes = await httpRequest(APP_URL, '/payments');
    const items = Array.isArray(listRes.json?.payments) ? listRes.json.payments : null;
    const foundInList = Boolean(items && items.some((p) => String(p.id) === String(target.id)));
    checks.push(
      createCheck(
        'list_payments_after_restart',
        listRes.status === 200 && foundInList,
        'GET /payments (after restart)',
        `HTTP 200 { payments: [...] } containing id=${target.id}`,
        listRes.networkError || `HTTP ${listRes.status}, paymentsCount=${items ? items.length : 'invalid'}, found=${foundInList}`
      )
    );

    const failed = checks.filter((c) => !c.passed).length;
    return buildResult(
      failed === 0,
      failed === 0 ? 'passed' : 'test_failed',
      failed === 0 ? 'Stage 2 post-restart persistence passed' : 'Stage 2 post-restart persistence failed',
      checks,
      { checkId: target.id, afterRestart: true }
    );
  }

  // Normal / Pre-restart Stage 2 checks
  const input1 = makePaymentInput();
  const input2 = makePaymentInput();

  const res1 = await postPayment(APP_URL, input1);
  const shape1 = validatePaymentShape(res1.json, input1);
  const ok1 = res1.status === 201 && shape1.valid;
  checks.push(
    createCheck(
      'create_payment_1',
      ok1,
      `POST /payments (${input1.idempotencyKey})`,
      'HTTP 201 with valid payment JSON',
      res1.networkError || `HTTP ${res1.status}${shape1.valid ? '' : ` (${shape1.errors.join('; ')})`}`
    )
  );

  const res2 = await postPayment(APP_URL, input2);
  const shape2 = validatePaymentShape(res2.json, input2);
  const ok2 = res2.status === 201 && shape2.valid;
  checks.push(
    createCheck(
      'create_payment_2',
      ok2,
      `POST /payments (${input2.idempotencyKey})`,
      'HTTP 201 with valid payment JSON',
      res2.networkError || `HTTP ${res2.status}${shape2.valid ? '' : ` (${shape2.errors.join('; ')})`}`
    )
  );

  if (ok1) {
    const dbRows = await queryPaymentRowsByKey(pool, schemaInfo, input1.idempotencyKey);
    const issues = dbRows.length === 1 ? rowMatchesInput(dbRows[0], schemaInfo.colMap, { ...input1, id: res1.json.id }) : [];
    const dbOk = dbRows.length === 1 && issues.length === 0;
    checks.push(
      createCheck(
        'db_persistence_verified',
        dbOk,
        `SELECT * FROM payments WHERE idempotency_key = '${input1.idempotencyKey}'`,
        '1 matching row persisted in PostgreSQL',
        dbRows.length !== 1 ? `${dbRows.length} rows found` : (issues.length ? issues.join('; ') : '1 matching row')
      )
    );

    await fs.writeFile(
      STAGE2_STATE_FILE,
      JSON.stringify({ id: res1.json.id, ...input1 })
    ).catch(() => {});
  }

  const listRes = await httpRequest(APP_URL, '/payments');
  const paymentsList = Array.isArray(listRes.json?.payments) ? listRes.json.payments : null;
  const has1 = Boolean(ok1 && paymentsList && paymentsList.some((p) => String(p.id) === String(res1.json.id)));
  const has2 = Boolean(ok2 && paymentsList && paymentsList.some((p) => String(p.id) === String(res2.json.id)));
  checks.push(
    createCheck(
      'list_payments_contains_created',
      listRes.status === 200 && has1 && has2,
      'GET /payments',
      'HTTP 200 { payments: [...] } containing both created payments',
      listRes.networkError ||
        `HTTP ${listRes.status}, paymentsCount=${paymentsList ? paymentsList.length : 'invalid'}, hasBoth=${has1 && has2}`
    )
  );

  const failed = checks.filter((c) => !c.passed).length;
  const passed = failed === 0;
  return buildResult(
    passed,
    passed ? 'passed' : 'test_failed',
    passed ? `Stage 2 passed (${checks.length}/${checks.length} checks)` : `Stage 2 failed (${failed}/${checks.length} checks failed)`,
    checks,
    {
      checkId: ok1 ? res1.json.id : null,
      idempotencyKey: input1.idempotencyKey,
      totalChecks: checks.length,
      failedChecks: failed,
    }
  );
}

async function runStage3(pool) {
  const checks = [];
  const health = await waitForHealth(APP_URL, 'app');
  checks.push(
    createCheck(
      'health_check',
      health.ok,
      'GET /health',
      'HTTP 200',
      health.ok ? 'HTTP 200' : health.lastRes?.networkError || `HTTP ${health.lastRes?.status}`
    )
  );
  if (!health.ok) {
    return buildResult(false, isTimeoutFailure(health.lastRes) ? 'timed_out' : 'test_failed', 'Server failed /health check', checks);
  }

  const input1 = makePaymentInput();
  const createRes = await postPayment(APP_URL, input1);
  const shape1 = validatePaymentShape(createRes.json, input1);
  const createOk = createRes.status === 201 && shape1.valid;
  checks.push(
    createCheck(
      'initial_payment_create',
      createOk,
      `POST /payments (key=${input1.idempotencyKey})`,
      'HTTP 201 with valid payment JSON',
      createRes.networkError || `HTTP ${createRes.status}${shape1.valid ? '' : ` (${shape1.errors.join('; ')})`}`
    )
  );
  if (!createOk) {
    return buildResult(false, 'test_failed', 'Stage 3 failed at initial payment creation', checks);
  }

  const originalId = createRes.json.id;

  // Replay with identical key and identical body -> 200 with original id
  const replayRes = await postPayment(APP_URL, input1);
  const replayShape = validatePaymentShape(replayRes.json, input1);
  const replayOk = replayRes.status === 200 && replayShape.valid && String(replayRes.json.id) === String(originalId);
  checks.push(
    createCheck(
      'idempotent_replay_returns_200_same_id',
      replayOk,
      `POST /payments replay (same key=${input1.idempotencyKey}, same body)`,
      `HTTP 200 with original id=${originalId}`,
      replayRes.networkError ||
        `HTTP ${replayRes.status}, id=${replayRes.json?.id}${replayShape.valid ? '' : ` (${replayShape.errors.join('; ')})`}`
    )
  );

  // Check DB row count === 1
  const schemaInfo = await inspectPaymentsSchema(pool);
  const dbRowsAfterReplay = schemaInfo.exists
    ? await queryPaymentRowsByKey(pool, schemaInfo, input1.idempotencyKey)
    : [];
  checks.push(
    createCheck(
      'no_duplicate_db_row_on_replay',
      dbRowsAfterReplay.length === 1,
      `SELECT count(*) FROM payments WHERE idempotency_key = '${input1.idempotencyKey}'`,
      '1 row',
      `${dbRowsAfterReplay.length} row(s)`
    )
  );

  // Conflicting payloads with same key -> 409
  const conflictAmount = await postPayment(APP_URL, {
    ...input1,
    amountPaise: input1.amountPaise + 100,
  });
  checks.push(
    createCheck(
      'conflict_different_amount',
      conflictAmount.status === 409,
      `POST /payments (same key, amountPaise=${input1.amountPaise + 100})`,
      'HTTP 409',
      conflictAmount.networkError || `HTTP ${conflictAmount.status}`
    )
  );

  const conflictPayee = await postPayment(APP_URL, {
    ...input1,
    payee: `${input1.payee}_other`,
  });
  checks.push(
    createCheck(
      'conflict_different_payee',
      conflictPayee.status === 409,
      `POST /payments (same key, different payee)`,
      'HTTP 409',
      conflictPayee.networkError || `HTTP ${conflictPayee.status}`
    )
  );

  const conflictPayer = await postPayment(APP_URL, {
    ...input1,
    payer: `${input1.payer}_other`,
  });
  checks.push(
    createCheck(
      'conflict_different_payer',
      conflictPayer.status === 409,
      `POST /payments (same key, different payer)`,
      'HTTP 409',
      conflictPayer.networkError || `HTTP ${conflictPayer.status}`
    )
  );

  // DB still unchanged (1 row, original amount)
  const dbRowsAfterConflicts = schemaInfo.exists
    ? await queryPaymentRowsByKey(pool, schemaInfo, input1.idempotencyKey)
    : [];
  const originalAmountUnchanged =
    dbRowsAfterConflicts.length === 1 &&
    Number(dbRowsAfterConflicts[0][schemaInfo.colMap.amountPaise]) === input1.amountPaise;
  checks.push(
    createCheck(
      'db_unchanged_after_conflicts',
      originalAmountUnchanged,
      `Verify DB row for ${input1.idempotencyKey} unchanged`,
      `1 row with amountPaise=${input1.amountPaise}`,
      dbRowsAfterConflicts.length !== 1
        ? `${dbRowsAfterConflicts.length} rows`
        : `amountPaise=${dbRowsAfterConflicts[0][schemaInfo.colMap.amountPaise]}`
    )
  );

  // Distinct key with same body -> 201 and new id
  const input2 = makePaymentInput({
    payer: input1.payer,
    payee: input1.payee,
    amountPaise: input1.amountPaise,
  });
  const distinctRes = await postPayment(APP_URL, input2);
  const shape2 = validatePaymentShape(distinctRes.json, input2);
  const distinctOk =
    distinctRes.status === 201 &&
    shape2.valid &&
    String(distinctRes.json.id) !== String(originalId);
  checks.push(
    createCheck(
      'distinct_key_creates_new_payment',
      distinctOk,
      `POST /payments (new key=${input2.idempotencyKey}, same payload)`,
      `HTTP 201 with new id != ${originalId}`,
      distinctRes.networkError || `HTTP ${distinctRes.status}, id=${distinctRes.json?.id}`
    )
  );

  const failed = checks.filter((c) => !c.passed).length;
  const passed = failed === 0;
  return buildResult(
    passed,
    passed ? 'passed' : 'test_failed',
    passed ? `Stage 3 passed (${checks.length}/${checks.length} checks)` : `Stage 3 failed (${failed}/${checks.length} checks failed)`,
    checks,
    { totalChecks: checks.length, failedChecks: failed }
  );
}

async function runBreak1(pool) {
  const checks = [];
  const health1 = await waitForHealth(APP_URL, 'app1');
  checks.push(
    createCheck(
      'health_check_app1',
      health1.ok,
      `GET ${APP_URL}/health`,
      'HTTP 200',
      health1.ok ? 'HTTP 200' : health1.lastRes?.networkError || `HTTP ${health1.lastRes?.status}`
    )
  );
  if (!health1.ok) {
    return buildResult(false, isTimeoutFailure(health1.lastRes) ? 'timed_out' : 'test_failed', 'app1 failed /health check', checks);
  }

  if (APP_URL_2) {
    const health2 = await waitForHealth(APP_URL_2, 'app2');
    checks.push(
      createCheck(
        'health_check_app2',
        health2.ok,
        `GET ${APP_URL_2}/health`,
        'HTTP 200',
        health2.ok ? 'HTTP 200' : health2.lastRes?.networkError || `HTTP ${health2.lastRes?.status}`
      )
    );
    if (!health2.ok) {
      return buildResult(false, isTimeoutFailure(health2.lastRes) ? 'timed_out' : 'test_failed', 'app2 failed /health check', checks);
    }
  }

  const schemaInfo = await inspectPaymentsSchema(pool);
  if (!schemaInfo.exists) {
    checks.push(
      createCheck('payments_table_exists', false, 'Inspect PostgreSQL table "payments"', 'Table "payments" exists', 'Missing')
    );
    return buildResult(false, 'test_failed', 'PostgreSQL table "payments" does not exist', checks);
  }

  const requestsSent = 24;
  const attackInput = makePaymentInput();
  const targets = Array.from({ length: requestsSent }, (_, idx) =>
    APP_URL_2 && idx % 2 === 1 ? APP_URL_2 : APP_URL
  );

  // Fire all 24 concurrent requests simultaneously
  const responses = await Promise.all(
    targets.map((url) => postPayment(url, attackInput, 15000))
  );

  let status201Count = 0;
  let status200Count = 0;
  let serverErrors = 0;
  let networkErrors = 0;
  let otherStatusCount = 0;
  const returnedIds = new Set();
  const invalidResponses = [];

  for (const res of responses) {
    if (res.networkError) {
      networkErrors += 1;
      invalidResponses.push(res.networkError);
      continue;
    }
    if (res.status >= 500) {
      serverErrors += 1;
      invalidResponses.push(`HTTP ${res.status}`);
      continue;
    }
    if (res.status === 201 || res.status === 200) {
      if (res.status === 201) status201Count += 1;
      else status200Count += 1;
      const shape = validatePaymentShape(res.json, attackInput);
      if (shape.valid) {
        returnedIds.add(String(res.json.id));
      } else {
        invalidResponses.push(`HTTP ${res.status} invalid shape: ${shape.errors[0]}`);
      }
    } else {
      otherStatusCount += 1;
      invalidResponses.push(`HTTP ${res.status}`);
    }
  }

  const dbRows = await queryPaymentRowsByKey(pool, schemaInfo, attackInput.idempotencyKey);
  const dbRowCount = dbRows.length;
  const duplicatesCreated = Math.max(0, dbRowCount - 1);

  checks.push(
    createCheck(
      'single_db_row_invariant',
      dbRowCount === 1,
      `24 concurrent POST /payments (key=${attackInput.idempotencyKey}${APP_URL_2 ? ', split across app1+app2' : ''})`,
      'Exactly 1 row in PostgreSQL "payments" table',
      `${dbRowCount} row(s) in PostgreSQL (duplicatesCreated=${duplicatesCreated})`
    )
  );

  checks.push(
    createCheck(
      'zero_server_errors',
      serverErrors === 0 && networkErrors === 0,
      'Inspect HTTP status codes from 24 concurrent requests',
      '0 HTTP 5xx or network errors',
      `serverErrors=${serverErrors}, networkErrors=${networkErrors}, other=${otherStatusCount}`
    )
  );

  const allSucceeded =
    status201Count + status200Count === requestsSent &&
    invalidResponses.length === 0 &&
    returnedIds.size === 1;

  checks.push(
    createCheck(
      'identical_id_across_all_responses',
      allSucceeded,
      'Compare returned payment IDs across all 24 responses',
      'All 24 responses return HTTP 200/201 with 1 identical payment .id',
      `201s=${status201Count}, 200s=${status200Count}, distinctIds=${returnedIds.size}${invalidResponses.length ? `, sampleError=${invalidResponses[0]}` : ''}`
    )
  );

  const passed = checks.every((c) => c.passed);
  const metrics = {
    requestsSent,
    status201Count,
    status200Count,
    dbRowCount,
    duplicatesCreated,
    serverErrors,
    networkErrors,
    otherStatusCount,
    distinctIdsCount: returnedIds.size,
    dualInstance: Boolean(APP_URL_2),
    passed,
  };

  return buildResult(
    passed,
    passed ? 'passed' : 'test_failed',
    passed
      ? `Break Round 1 passed: 24 concurrent requests -> 1 DB row, 0 duplicates, 0 5xx`
      : `Break Round 1 failed: dbRowCount=${dbRowCount}, duplicatesCreated=${duplicatesCreated}, serverErrors=${serverErrors}, distinctIds=${returnedIds.size}`,
    checks,
    metrics
  );
}

async function ensureCrashStateTable(pool) {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS _forge_tester_crash_state (
      run_key TEXT PRIMARY KEY,
      payload JSONB NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
}

async function runBreak2Phase1(pool) {
  const checks = [];
  const health = await waitForHealth(APP_URL, 'app1');
  checks.push(
    createCheck(
      'health_check_phase1',
      health.ok,
      'GET /health (pre-crash)',
      'HTTP 200',
      health.ok ? 'HTTP 200' : health.lastRes?.networkError || `HTTP ${health.lastRes?.status}`
    )
  );
  if (!health.ok) {
    return buildResult(false, isTimeoutFailure(health.lastRes) ? 'timed_out' : 'test_failed', 'app1 failed /health before crash', checks);
  }

  const count = 10;
  const inputs = Array.from({ length: count }, () => makePaymentInput());
  const confirmed = [];
  const failures = [];

  // Send 5 concurrently + 5 sequentially to simulate active mid-flight traffic
  const batch1 = await Promise.all(inputs.slice(0, 5).map((inp) => postPayment(APP_URL, inp)));
  const batch2 = [];
  for (const inp of inputs.slice(5)) {
    batch2.push(await postPayment(APP_URL, inp));
  }
  const allResponses = [...batch1, ...batch2];

  for (let i = 0; i < inputs.length; i += 1) {
    const inp = inputs[i];
    const res = allResponses[i];
    const shape = validatePaymentShape(res.json, inp);
    if (res.status === 201 && shape.valid) {
      confirmed.push({
        id: res.json.id,
        idempotencyKey: inp.idempotencyKey,
        payer: inp.payer,
        payee: inp.payee,
        amountPaise: inp.amountPaise,
      });
    } else {
      failures.push(`req[${i}]=${res.networkError || `HTTP ${res.status}`}`);
    }
  }

  checks.push(
    createCheck(
      'phase1_create_payments',
      confirmed.length === count,
      `Send ${count} unique POST /payments pre-crash`,
      `${count} HTTP 201 acknowledged payments`,
      `${confirmed.length}/${count} confirmed${failures.length ? ` (${failures[0]})` : ''}`
    )
  );

  // Verify pre-crash replay works on the first payment
  if (confirmed.length > 0) {
    const first = confirmed[0];
    const replayRes = await postPayment(APP_URL, first);
    const replayOk = replayRes.status === 200 && String(replayRes.json?.id) === String(first.id);
    checks.push(
      createCheck(
        'phase1_pre_crash_replay',
        replayOk,
        `POST /payments pre-crash replay (${first.idempotencyKey})`,
        `HTTP 200 with id=${first.id}`,
        replayRes.networkError || `HTTP ${replayRes.status}, id=${replayRes.json?.id}`
      )
    );
  }

  const passed = checks.every((c) => c.passed);
  if (passed) {
    await fs.writeFile(CRASH_STATE_FILE, JSON.stringify({ confirmed }, null, 2));
    await ensureCrashStateTable(pool);
    await pool.query(
      `INSERT INTO _forge_tester_crash_state (run_key, payload)
       VALUES ($1, $2::jsonb)
       ON CONFLICT (run_key) DO UPDATE SET payload = EXCLUDED.payload, created_at = now()`,
      [CRASH_STATE_KEY, JSON.stringify({ confirmed })]
    );
  }

  return buildResult(
    passed,
    passed ? 'passed' : 'test_failed',
    passed
      ? `Break Round 2 Phase 1 complete: ${confirmed.length} payments recorded before SIGKILL`
      : 'Break Round 2 Phase 1 failed before crash',
    checks,
    { confirmedPreCrash: confirmed.length, crashStateFile: CRASH_STATE_FILE }
  );
}

async function loadCrashState(pool) {
  try {
    const raw = await fs.readFile(CRASH_STATE_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed?.confirmed) && parsed.confirmed.length > 0) {
      return parsed.confirmed;
    }
  } catch {
    // Fallback to Postgres tester table when Phase 2 runs in a fresh ephemeral container
  }

  const tableExists = await pool.query(`SELECT to_regclass('_forge_tester_crash_state') AS tbl`);
  if (!tableExists.rows[0]?.tbl) return null;

  const res = await pool.query(
    `SELECT payload FROM _forge_tester_crash_state WHERE run_key = $1`,
    [CRASH_STATE_KEY]
  );
  if (res.rows.length > 0 && Array.isArray(res.rows[0].payload?.confirmed)) {
    return res.rows[0].payload.confirmed;
  }
  return null;
}

async function runBreak2Phase2(pool) {
  const checks = [];
  const saved = await loadCrashState(pool);
  if (!saved || saved.length === 0) {
    return buildResult(
      false,
      'platform_error',
      'Break Round 2 Phase 2 missing Phase 1 crash state',
      [createCheck('load_phase1_state', false, 'Load pre-crash state', 'Saved confirmed payments from Phase 1', 'Not found')]
    );
  }

  const health = await waitForHealth(APP_URL, 'app1');
  checks.push(
    createCheck(
      'health_check_after_sigkill',
      health.ok,
      'GET /health (after SIGKILL + restart)',
      'HTTP 200',
      health.ok ? 'HTTP 200' : health.lastRes?.networkError || `HTTP ${health.lastRes?.status}`
    )
  );
  if (!health.ok) {
    return buildResult(false, isTimeoutFailure(health.lastRes) ? 'timed_out' : 'test_failed', 'Restarted app1 failed /health check', checks);
  }

  const schemaInfo = await inspectPaymentsSchema(pool);
  if (!schemaInfo.exists) {
    checks.push(
      createCheck('payments_table_exists_after_crash', false, 'Inspect table "payments"', 'Exists', 'Missing')
    );
    return buildResult(false, 'test_failed', 'Table "payments" missing after crash', checks);
  }

  // 1. Verify DB durability for every confirmed payment
  let dbMissingCount = 0;
  let dbMismatchCount = 0;
  for (const item of saved) {
    const rows = await queryPaymentRowsByKey(pool, schemaInfo, item.idempotencyKey);
    if (rows.length === 0) {
      dbMissingCount += 1;
    } else {
      const issues = rowMatchesInput(rows[0], schemaInfo.colMap, item);
      if (issues.length > 0) dbMismatchCount += 1;
    }
  }
  checks.push(
    createCheck(
      'db_durability_after_sigkill',
      dbMissingCount === 0 && dbMismatchCount === 0,
      `Verify all ${saved.length} pre-crash payments exist in PostgreSQL`,
      `${saved.length}/${saved.length} matching rows persisted`,
      `missing=${dbMissingCount}, mismatched=${dbMismatchCount}`
    )
  );

  // 2. Verify GET /payments/:id returns 200 for all saved payments
  let getMissingCount = 0;
  let getSampleErr = '';
  for (const item of saved) {
    const res = await httpRequest(APP_URL, `/payments/${encodeURIComponent(String(item.id))}`);
    const shape = validatePaymentShape(res.json, item);
    if (res.status !== 200 || !shape.valid || String(res.json.id) !== String(item.id)) {
      getMissingCount += 1;
      if (!getSampleErr) {
        getSampleErr = res.networkError || `HTTP ${res.status}`;
      }
    }
  }
  checks.push(
    createCheck(
      'get_by_id_after_sigkill',
      getMissingCount === 0,
      `GET /payments/:id for all ${saved.length} pre-crash payments`,
      `All ${saved.length} return HTTP 200 with matching payload`,
      `${saved.length - getMissingCount}/${saved.length} ok${getSampleErr ? ` (sample: ${getSampleErr})` : ''}`
    )
  );

  // 3. Retry every pre-crash Idempotency-Key -> must return 200 with original id, 0 duplicates, 0 5xx
  let replayFailures = 0;
  let serverErrors = 0;
  let created201OnReplay = 0;
  let sampleReplayErr = '';

  for (const item of saved) {
    const res = await postPayment(APP_URL, item);
    if (res.status >= 500 || res.networkError) {
      serverErrors += 1;
      replayFailures += 1;
      if (!sampleReplayErr) sampleReplayErr = res.networkError || `HTTP ${res.status}`;
      continue;
    }
    if (res.status === 201) {
      created201OnReplay += 1;
      replayFailures += 1;
      if (!sampleReplayErr) sampleReplayErr = `HTTP 201 (new id=${res.json?.id} instead of replay 200 id=${item.id})`;
      continue;
    }
    const shape = validatePaymentShape(res.json, item);
    if (res.status !== 200 || !shape.valid || String(res.json.id) !== String(item.id)) {
      replayFailures += 1;
      if (!sampleReplayErr) {
        sampleReplayErr = `HTTP ${res.status} id=${res.json?.id}${shape.valid ? '' : ` (${shape.errors[0]})`}`;
      }
    }
  }

  // Verify DB still has exact 1 row per pre-crash key
  const keyCol = schemaInfo.colMap.idempotencyKey;
  const dupRes = await pool.query(
    `SELECT count(*)::int AS total_rows FROM payments WHERE ${quoteIdent(keyCol)} = ANY($1::text[])`,
    [saved.map((s) => s.idempotencyKey)]
  );
  const totalRowsAfterRetries = Number(dupRes.rows[0]?.total_rows ?? 0);
  const duplicatesCreated = Math.max(0, totalRowsAfterRetries - saved.length);

  checks.push(
    createCheck(
      'idempotent_replay_after_sigkill',
      replayFailures === 0 && duplicatesCreated === 0,
      `Retry all ${saved.length} pre-crash Idempotency-Keys after restart`,
      `All ${saved.length} return HTTP 200 with original id and 0 duplicate DB rows`,
      `replayFailures=${replayFailures}, created201=${created201OnReplay}, serverErrors=${serverErrors}, duplicatesCreated=${duplicatesCreated}${sampleReplayErr ? ` (${sampleReplayErr})` : ''}`
    )
  );

  // 4. Conflicting payload on a pre-crash key after restart -> must return 409
  const first = saved[0];
  const conflictRes = await postPayment(APP_URL, {
    ...first,
    amountPaise: first.amountPaise + 250,
  });
  checks.push(
    createCheck(
      'conflict_after_sigkill',
      conflictRes.status === 409,
      `POST /payments with pre-crash key ${first.idempotencyKey} & modified amountPaise`,
      'HTTP 409',
      conflictRes.networkError || `HTTP ${conflictRes.status}`
    )
  );

  const passed = checks.every((c) => c.passed);
  const metrics = {
    confirmedPreCrash: saved.length,
    dbMissingCount,
    dbMismatchCount,
    getMissingCount,
    replayFailures,
    created201OnReplay,
    duplicatesCreated,
    serverErrors,
    conflictPassed: conflictRes.status === 409,
    passed,
  };

  return buildResult(
    passed,
    passed ? 'passed' : 'test_failed',
    passed
      ? `Break Round 2 passed: all ${saved.length} payments survived SIGKILL with 0 duplicate charges`
      : `Break Round 2 failed: dbMissing=${dbMissingCount}, replayFailures=${replayFailures}, duplicatesCreated=${duplicatesCreated}, serverErrors=${serverErrors}`,
    checks,
    metrics
  );
}

async function seedSyntheticPayments(pool, schemaInfo, rowCount, sampleStatus) {
  const cols = schemaInfo.rawCols;
  const colMap = schemaInfo.colMap;
  const insertCols = [];
  const selectExprs = [];
  const runPrefix = randHex(4);

  for (const col of cols) {
    const name = col.column_name;
    const isAutoId =
      col.is_identity === 'YES' ||
      (col.column_default && String(col.column_default).includes('nextval('));

    if (name === colMap.id) {
      if (isAutoId) continue;
      insertCols.push(quoteIdent(name));
      if (col.data_type === 'uuid') {
        selectExprs.push('gen_random_uuid()');
      } else if (col.data_type === 'integer' || col.data_type === 'bigint') {
        selectExprs.push(`(SELECT COALESCE(MAX(${quoteIdent(name)}), 0) FROM payments) + gs`);
      } else {
        selectExprs.push('gen_random_uuid()::text');
      }
      continue;
    }

    if (name === colMap.idempotencyKey) {
      insertCols.push(quoteIdent(name));
      selectExprs.push(`'seed_r3_${runPrefix}_' || gs::text`);
      continue;
    }

    if (name === colMap.payer) {
      insertCols.push(quoteIdent(name));
      selectExprs.push(`'payer_' || ((gs % 250) + 1)::text`);
      continue;
    }

    if (name === colMap.payee) {
      insertCols.push(quoteIdent(name));
      selectExprs.push(`'merchant_' || ((gs % 80) + 1)::text`);
      continue;
    }

    if (name === colMap.amountPaise) {
      insertCols.push(quoteIdent(name));
      selectExprs.push(`((gs * 137) % 500000) + 100`);
      continue;
    }

    if (name === colMap.status) {
      insertCols.push(quoteIdent(name));
      const escapedStatus = String(sampleStatus || 'succeeded').replace(/'/g, "''");
      selectExprs.push(`'${escapedStatus}'`);
      continue;
    }

    if (name === colMap.createdAt) {
      insertCols.push(quoteIdent(name));
      if (col.data_type === 'bigint' || col.data_type === 'integer') {
        selectExprs.push(`((extract(epoch from now()) * 1000)::bigint - (($1::int + 2 - gs) * 1000))`);
      } else {
        // 1-second spacing ending 2 seconds before now so timestamps are distinct and millisecond-safe
        selectExprs.push(`now() - ((($1::int + 2 - gs) * interval '1 second'))`);
      }
      continue;
    }

    // Handle any extra NOT NULL columns without defaults (e.g. request_hash)
    if (col.is_nullable === 'NO' && col.column_default === null && !isAutoId) {
      insertCols.push(quoteIdent(name));
      if (col.data_type === 'uuid') {
        selectExprs.push('gen_random_uuid()');
      } else if (['integer', 'bigint', 'smallint', 'numeric'].includes(col.data_type)) {
        selectExprs.push('0');
      } else if (col.data_type === 'boolean') {
        selectExprs.push('false');
      } else if (col.data_type === 'jsonb' || col.data_type === 'json') {
        selectExprs.push(`'{}'::${col.data_type}`);
      } else if (col.data_type.includes('timestamp')) {
        selectExprs.push('now()');
      } else {
        selectExprs.push(`'seed_extra_' || gs::text`);
      }
    }
  }

  const sql = `
    INSERT INTO payments (${insertCols.join(', ')})
    SELECT ${selectExprs.join(', ')}
    FROM generate_series(1, $1) AS gs
  `;

  await pool.query(sql, [rowCount]);
  await pool.query('ANALYZE payments');
}

async function runBreak3(pool) {
  const checks = [];
  const health = await waitForHealth(APP_URL, 'app1');
  checks.push(
    createCheck(
      'health_check',
      health.ok,
      'GET /health',
      'HTTP 200',
      health.ok ? 'HTTP 200' : health.lastRes?.networkError || `HTTP ${health.lastRes?.status}`
    )
  );
  if (!health.ok) {
    return buildResult(false, isTimeoutFailure(health.lastRes) ? 'timed_out' : 'test_failed', 'Server failed /health check', checks);
  }

  // Warmup POST ensures table initialization + discovers exact status enum used by student app
  const warmupInput = makePaymentInput();
  const warmupCreate = await postPayment(APP_URL, warmupInput);
  if (warmupCreate.status !== 201 || !validatePaymentShape(warmupCreate.json, warmupInput).valid) {
    checks.push(
      createCheck(
        'warmup_create_payment',
        false,
        'POST /payments (initialize schema before seeding)',
        'HTTP 201 with valid payment JSON',
        warmupCreate.networkError || `HTTP ${warmupCreate.status}`
      )
    );
    return buildResult(false, 'test_failed', 'Break Round 3 failed: POST /payments did not succeed before seeding', checks);
  }

  const schemaInfo = await inspectPaymentsSchema(pool);
  const requiredCols = ['id', 'idempotencyKey', 'payer', 'payee', 'amountPaise', 'createdAt'];
  const missingCols = requiredCols.filter((c) => !schemaInfo.colMap?.[c]);
  if (!schemaInfo.exists || missingCols.length > 0) {
    checks.push(
      createCheck(
        'payments_schema_for_seeding',
        false,
        'Inspect PostgreSQL table "payments"',
        'Table "payments" with id, idempotency_key, payer, payee, amount_paise, created_at',
        schemaInfo.exists ? `Missing columns: ${missingCols.join(', ')}` : 'Table "payments" does not exist'
      )
    );
    return buildResult(false, 'test_failed', 'Cannot seed Break Round 3: invalid payments schema', checks);
  }

  const seedStart = Date.now();
  await seedSyntheticPayments(pool, schemaInfo, SEED_ROW_COUNT, warmupCreate.json.status);
  const seedDurationMs = Date.now() - seedStart;

  // 1. Check GET /payments?limit=50 initial page
  const page1 = await httpRequest(APP_URL, '/payments?limit=50', { timeoutMs: 15000 });
  const page1Rows = Array.isArray(page1.json?.payments) ? page1.json.payments : null;
  const page1Unbounded = Boolean(page1Rows && page1Rows.length > 100);
  const page1Ok =
    page1.status === 200 &&
    page1Rows !== null &&
    page1Rows.length === 50 &&
    typeof page1.json?.nextCursor === 'string' &&
    page1.json.nextCursor.length > 0;

  checks.push(
    createCheck(
      'paginated_initial_page',
      page1Ok,
      'GET /payments?limit=50 (with 15,001 rows in DB)',
      'HTTP 200, 50 rows, non-empty nextCursor string',
      page1.networkError ||
        `HTTP ${page1.status}, rows=${page1Rows ? page1Rows.length : 'invalid'}, nextCursor=${JSON.stringify(page1.json?.nextCursor ?? null)}, durationMs=${roundMs(page1.durationMs)}`
    )
  );

  // 2. Check GET /payments default cap (must not dump 15,000 rows)
  const defaultList = await httpRequest(APP_URL, '/payments', { timeoutMs: 15000 });
  const defaultRows = Array.isArray(defaultList.json?.payments) ? defaultList.json.payments : null;
  const defaultBounded =
    defaultList.status === 200 &&
    defaultRows !== null &&
    defaultRows.length > 0 &&
    defaultRows.length <= 100;

  checks.push(
    createCheck(
      'default_list_bounded',
      defaultBounded,
      'GET /payments (default without limit query param)',
      'HTTP 200 with <= 100 rows (bounded pagination)',
      defaultList.networkError ||
        `HTTP ${defaultList.status}, rows=${defaultRows ? defaultRows.length : 'invalid'}, durationMs=${roundMs(defaultList.durationMs)}`
    )
  );

  if (page1Unbounded || !page1Ok) {
    const metrics = {
      seededRows: SEED_ROW_COUNT,
      seedDurationMs,
      unpaginated: page1Unbounded || Boolean(defaultRows && defaultRows.length > 100),
      page1RowsCount: page1Rows ? page1Rows.length : null,
      defaultRowsCount: defaultRows ? defaultRows.length : null,
      p50Ms: roundMs(page1.durationMs),
      p95Ms: roundMs(page1.durationMs),
      p99Ms: roundMs(page1.durationMs),
      maxMs: roundMs(page1.durationMs),
      thresholdMs: BENCHMARK_P95_MS,
      passed: false,
    };
    return buildResult(
      false,
      'test_failed',
      page1Unbounded
        ? `Break Round 3 failed: unpaginated response returned ${page1Rows.length} rows (>100)`
        : 'Break Round 3 failed: GET /payments?limit=50 did not return valid paginated page + nextCursor',
      checks,
      metrics
    );
  }

  // 3. Cursor traversal & deep cursor collection (up to 240 pages or 4000ms walk budget)
  const seenIds = new Set(page1Rows.map((r) => String(r.id)));
  const collectedCursors = [page1.json.nextCursor];
  let currentCursor = page1.json.nextCursor;
  let cursorErrors = 0;
  let duplicateRowsAcrossPages = 0;
  let pagesTraversed = 1;
  const walkDeadline = Date.now() + 4000;

  while (currentCursor && pagesTraversed < 240 && (pagesTraversed < 5 || Date.now() < walkDeadline)) {
    const nextRes = await httpRequest(
      APP_URL,
      `/payments?limit=50&cursor=${encodeURIComponent(currentCursor)}`,
      { timeoutMs: 10000 }
    );
    const nextRows = Array.isArray(nextRes.json?.payments) ? nextRes.json.payments : null;
    if (nextRes.status !== 200 || !nextRows || nextRows.length === 0 || nextRows.length > 100) {
      cursorErrors += 1;
      break;
    }
    pagesTraversed += 1;

    if (pagesTraversed <= 5) {
      for (const row of nextRows) {
        const sid = String(row.id);
        if (seenIds.has(sid)) duplicateRowsAcrossPages += 1;
        seenIds.add(sid);
      }
      if (!nextRes.json?.nextCursor) {
        cursorErrors += 1;
        break;
      }
    }

    currentCursor = typeof nextRes.json?.nextCursor === 'string' && nextRes.json.nextCursor.length > 0
      ? nextRes.json.nextCursor
      : null;
    if (currentCursor) {
      collectedCursors.push(currentCursor);
    }
  }

  const cursorTraversalOk = cursorErrors === 0 && duplicateRowsAcrossPages === 0 && pagesTraversed >= 5;
  checks.push(
    createCheck(
      'cursor_traversal_disjoint_pages',
      cursorTraversalOk,
      'Traverse paginated pages via ?limit=50&cursor=...',
      'Non-overlapping pages with valid nextCursor across >= 5 pages',
      `pagesTraversed=${pagesTraversed}, cursorErrors=${cursorErrors}, overlappingIds=${duplicateRowsAcrossPages}`
    )
  );

  // 4. Warmup + 40 timed paginated queries (cycling shallow, mid, and deepest cursors)
  const shallowCursor = collectedCursors[0];
  const midCursor = collectedCursors[Math.floor(collectedCursors.length / 2)] || shallowCursor;
  const deepCursor = collectedCursors[collectedCursors.length - 1] || shallowCursor;

  const queryPaths = [
    '/payments?limit=50',
    `/payments?limit=50&cursor=${encodeURIComponent(shallowCursor)}`,
    `/payments?limit=50&cursor=${encodeURIComponent(midCursor)}`,
    `/payments?limit=50&cursor=${encodeURIComponent(deepCursor)}`,
  ];

  // Warmup (8 requests)
  for (let i = 0; i < 8; i += 1) {
    await httpRequest(APP_URL, queryPaths[i % queryPaths.length], { timeoutMs: 10000 });
  }

  // Benchmark (40 requests)
  const samplesMs = [];
  let benchmarkFailures = 0;
  let benchmarkUnbounded = 0;

  for (let i = 0; i < 40; i += 1) {
    const res = await httpRequest(APP_URL, queryPaths[i % queryPaths.length], { timeoutMs: 10000 });
    samplesMs.push(res.durationMs);
    const rows = Array.isArray(res.json?.payments) ? res.json.payments : null;
    if (res.status !== 200 || !rows || rows.length === 0) {
      benchmarkFailures += 1;
    } else if (rows.length > 100) {
      benchmarkUnbounded += 1;
    }
  }

  const stats = computeLatencyStats(samplesMs);
  const slaPassed = stats.p95Ms <= BENCHMARK_P95_MS && benchmarkFailures === 0 && benchmarkUnbounded === 0;

  checks.push(
    createCheck(
      'benchmark_p95_sla',
      slaPassed,
      `40 paginated queries (?limit=50 across page 1..page ${pagesTraversed}) after 8 warmup queries`,
      `p95 <= ${BENCHMARK_P95_MS}ms, 0 errors, <= 50 rows/page`,
      `p50=${stats.p50Ms}ms, p95=${stats.p95Ms}ms, p99=${stats.p99Ms}ms, max=${stats.maxMs}ms, errors=${benchmarkFailures}, unbounded=${benchmarkUnbounded}`
    )
  );

  const passed = checks.every((c) => c.passed);
  const metrics = {
    seededRows: SEED_ROW_COUNT,
    seedDurationMs,
    deepestPageReached: pagesTraversed,
    thresholdMs: BENCHMARK_P95_MS,
    benchmarkFailures,
    benchmarkUnbounded,
    ...stats,
    passed,
  };

  return buildResult(
    passed,
    passed ? 'passed' : 'test_failed',
    passed
      ? `Break Round 3 passed: 15,000+ rows paginated (deepest page ${pagesTraversed}), p50=${stats.p50Ms}ms, p95=${stats.p95Ms}ms (SLA <= ${BENCHMARK_P95_MS}ms)`
      : `Break Round 3 failed: p50=${stats.p50Ms}ms, p95=${stats.p95Ms}ms (SLA <= ${BENCHMARK_P95_MS}ms), cursorErrors=${cursorErrors}, defaultBounded=${defaultBounded}`,
    checks,
    metrics
  );
}

async function main() {
  if (!SUITE || !ALLOWED_SUITES.has(SUITE)) {
    const errRes = buildResult(
      false,
      'platform_error',
      `Invalid or missing SUITE env var: "${SUITE}"`,
      [createCheck('suite_validation', false, `SUITE=${SUITE}`, `One of ${[...ALLOWED_SUITES].join(', ')}`, `"${SUITE}"`)]
    );
    console.log(`FORGE_RESULT_JSON=${JSON.stringify(errRes)}`);
    process.exit(1);
  }

  const needsDb = !['chapter1_challenge', 'stage_1'].includes(SUITE);
  if (needsDb && !DATABASE_URL) {
    const errRes = buildResult(
      false,
      'platform_error',
      `Missing DATABASE_URL env var for suite "${SUITE}"`,
      [createCheck('database_url', false, 'Check DATABASE_URL env', 'Non-empty PostgreSQL URL', 'Empty')]
    );
    console.log(`FORGE_RESULT_JSON=${JSON.stringify(errRes)}`);
    process.exit(1);
  }

  const pool = DATABASE_URL ? new Pool({ connectionString: DATABASE_URL, max: 4 }) : null;

  try {
    if (pool) {
      await waitForPostgres(pool);
    }

    let result;
    switch (SUITE) {
      case 'chapter1_challenge':
      case 'stage_1':
        result = await runStage1();
        break;
      case 'chapter2_challenge':
      case 'stage_2':
        result = await runStage2(pool);
        break;
      case 'chapter3_challenge':
      case 'stage_3':
        result = await runStage3(pool);
        break;
      case 'break_1_double_charge':
        result = await runBreak1(pool);
        break;
      case 'break_2_phase1':
        result = await runBreak2Phase1(pool);
        break;
      case 'break_2_phase2':
        result = await runBreak2Phase2(pool);
        break;
      case 'break_3_slow_list':
        result = await runBreak3(pool);
        break;
      default:
        result = buildResult(false, 'platform_error', `Unhandled suite: ${SUITE}`, []);
    }

    console.log(`FORGE_RESULT_JSON=${JSON.stringify(result)}`);
    process.exitCode = result.passed ? 0 : 1;
  } catch (err) {
    const errRes = buildResult(
      false,
      'platform_error',
      `Tester execution error: ${err?.message || String(err)}`,
      [createCheck('tester_execution', false, SUITE, 'Clean test run', err?.message || String(err))]
    );
    console.log(`FORGE_RESULT_JSON=${JSON.stringify(errRes)}`);
    process.exitCode = 1;
  } finally {
    if (pool) {
      await pool.end().catch(() => {});
    }
  }
}

main();
