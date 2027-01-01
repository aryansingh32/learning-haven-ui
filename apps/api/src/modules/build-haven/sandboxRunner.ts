import { execFile, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { compareOutputs } from '@repo/assessment-core';
import logger from '../../config/logger';
import { env } from '../../config/env';
import { isJudge0Configured, prepareForJudge0, runOnJudge0 } from '../execution/services/judge0.service';

const execFileAsync = promisify(execFile);

export type SandboxFailureCategory =
  | 'passed'
  | 'test_failed'
  | 'compile_error'
  | 'timed_out'
  | 'out_of_memory'
  | 'platform_error';

export interface SandboxCheckResult {
  name: string;
  passed: boolean;
  sent: string;
  expected: string;
  actual: string;
}

export interface SandboxRunOutput {
  passed: boolean;
  category: SandboxFailureCategory;
  summary: string;
  checks: SandboxCheckResult[];
  metrics: Record<string, unknown>;
  logs: string;
  exitCode: number;
  executionTimeMs: number;
}

const APP_IMAGE = process.env.FORGE_SANDBOX_NODE_IMAGE || 'forge-sandbox-node-ts:v1';
const TESTER_IMAGE = process.env.FORGE_SANDBOX_PAYMENTS_TESTER_IMAGE || 'forge-sandbox-payments-tester:v1';
const PG_IMAGE = process.env.FORGE_SANDBOX_PG_IMAGE || 'postgres:17-alpine';

const MAX_SNAPSHOT_FILES = 64;
const MAX_SNAPSHOT_BYTES = 512 * 1024;
const MAX_LOG_BYTES = 256 * 1024;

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

function capText(text: string, maxBytes = MAX_LOG_BYTES): string {
  const buf = Buffer.from(String(text || ''), 'utf8');
  if (buf.length <= maxBytes) return buf.toString('utf8');
  return `${buf.subarray(0, maxBytes).toString('utf8')}\n[logs truncated at ${Math.round(maxBytes / 1024)} KB]`;
}

/**
 * Validate relative path and materialize user-submitted files safely into a host
 * temp directory mounted read-only into an ephemeral container.
 */
export async function materializeSnapshotFiles(
  rootDir: string,
  files: Record<string, string>
): Promise<void> {
  if (!files || typeof files !== 'object' || Array.isArray(files)) {
    throw new Error('Submitted files must be a map of relative path -> source code');
  }
  const entries = Object.entries(files);
  if (entries.length === 0) {
    throw new Error('At least one source file must be submitted');
  }
  if (entries.length > MAX_SNAPSHOT_FILES) {
    throw new Error(`Too many files submitted (max ${MAX_SNAPSHOT_FILES})`);
  }

  let totalBytes = 0;
  await fs.mkdir(rootDir, { recursive: true, mode: 0o755 });
  await fs.chmod(rootDir, 0o755);

  for (const [rawPath, content] of entries) {
    if (typeof content !== 'string') {
      throw new Error(`File "${rawPath}" content must be a string`);
    }
    const norm = rawPath.replace(/\\/g, '/').replace(/^\.\//, '');
    if (
      !norm ||
      norm.startsWith('/') ||
      norm.includes('\0') ||
      norm.split('/').some((seg) => seg === '..' || seg === '.git' || seg === 'node_modules')
    ) {
      throw new Error(`Unsafe file path rejected: "${rawPath}"`);
    }
    const byteLen = Buffer.byteLength(content, 'utf8');
    totalBytes += byteLen;
    if (totalBytes > MAX_SNAPSHOT_BYTES) {
      throw new Error(`Submission exceeds ${Math.round(MAX_SNAPSHOT_BYTES / 1024)} KB size limit`);
    }

    const full = path.join(rootDir, norm);
    const parent = path.dirname(full);
    await fs.mkdir(parent, { recursive: true, mode: 0o755 });
    await fs.writeFile(full, content, { mode: 0o644 });
    await fs.chmod(full, 0o644);
  }
}

async function runDockerCmd(
  args: string[],
  options: { timeoutMs?: number; stdinData?: string; allowFailure?: boolean; onLogLine?: (line: string) => void } = {}
): Promise<{ status: number; stdout: string; stderr: string; timedOut: boolean }> {
  const timeoutMs = options.timeoutMs ?? 60000;
  return await new Promise((resolve, reject) => {
    const child = spawn('docker', args, {
      stdio: [options.stdinData !== undefined ? 'pipe' : 'ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let settled = false;

    const finish = (status: number) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (!options.allowFailure && status !== 0) {
        reject(new Error(`docker ${args.slice(0, 3).join(' ')} exited with ${status}: ${stderr || stdout}`));
        return;
      }
      resolve({ status, stdout, stderr, timedOut });
    };

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
      finish(124);
    }, timeoutMs);

    let lineBuf = '';
    const emitLines = (chunk: Buffer) => {
      if (!options.onLogLine) return;
      lineBuf += chunk.toString('utf8');
      const parts = lineBuf.split(/\r?\n/);
      lineBuf = parts.pop() || '';
      for (const line of parts) {
        if (line && !line.startsWith('FORGE_RESULT_JSON=') && !line.startsWith('FORGE_INVOKE_JSON=')) {
          options.onLogLine(line);
        }
      }
    };

    child.stdout.on('data', (c: Buffer) => {
      if (Buffer.byteLength(stdout, 'utf8') < MAX_LOG_BYTES) {
        stdout += c.toString('utf8');
      }
      emitLines(c);
    });

    child.stderr.on('data', (c: Buffer) => {
      if (Buffer.byteLength(stderr, 'utf8') < MAX_LOG_BYTES) {
        stderr += c.toString('utf8');
      }
      emitLines(c);
    });

    child.on('error', (err) => {
      clearTimeout(timer);
      if (!settled) {
        settled = true;
        reject(err);
      }
    });

    child.on('close', (code) => finish(typeof code === 'number' ? code : 1));

    if (options.stdinData !== undefined && child.stdin) {
      child.stdin.write(options.stdinData);
      child.stdin.end();
    }
  });
}

async function inspectContainerState(cname: string): Promise<{ running: boolean; exitCode: number; oomKilled: boolean } | null> {
  try {
    const { stdout } = await execFileAsync('docker', [
      'inspect',
      '-f',
      '{{.State.Running}}|{{.State.ExitCode}}|{{.State.OOMKilled}}',
      cname,
    ]);
    const [r, e, o] = stdout.trim().split('|');
    return { running: r === 'true', exitCode: Number(e) || 0, oomKilled: o === 'true' };
  } catch {
    return null;
  }
}

async function readContainerLogs(cname: string): Promise<string> {
  try {
    const { stdout, stderr } = await execFileAsync('docker', ['logs', '--tail', '120', cname]);
    return capText(`${stdout}\n${stderr}`.trim());
  } catch {
    return '';
  }
}

function classifyFailure(params: {
  exitCode: number;
  timedOut: boolean;
  oomKilled?: boolean;
  logs: string;
}): SandboxFailureCategory {
  if (params.timedOut || params.exitCode === 124) return 'timed_out';
  if (params.oomKilled || params.exitCode === 137 || /JavaScript heap out of memory|Allocation failed/i.test(params.logs)) {
    return 'out_of_memory';
  }
  if (
    params.exitCode === 42 ||
    /\[sandbox:compile_error\]|error TS\d+:|SyntaxError:/i.test(params.logs)
  ) {
    return 'compile_error';
  }
  return 'test_failed';
}

function parseJsonMarker(stdout: string, prefix: string): Record<string, any> | null {
  const lines = String(stdout || '').split(/\r?\n/);
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    if (lines[i].startsWith(prefix)) {
      try {
        return JSON.parse(lines[i].slice(prefix.length));
      } catch {
        return null;
      }
    }
  }
  return null;
}

/**
 * Isolated per-chapter micro-challenge runner.
 * Student code runs inside a networkless hardened container (`--network none`),
 * executing only a thin stdio bridge while assertions run strictly outside the container.
 */
export async function runChapterChallengeSandbox(params: {
  challengeId: string;
  files: Record<string, string>;
  timeoutMs?: number;
  onLogLine?: (line: string) => void;
}): Promise<SandboxRunOutput> {
  const startedAt = Date.now();
  const timeoutMs = Math.min(Math.max(params.timeoutMs ?? 25000, 5000), 60000);
  const runId = crypto.randomBytes(4).toString('hex');
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), `bh-ch-${runId}-`));
  const cname = `bh-ch-${runId}`;

  try {
    const cleanFiles: Record<string, string> = {};
    for (const [k, v] of Object.entries(params.files || {})) {
      if (!k.startsWith('__forge_')) cleanFiles[k] = v;
    }

    // Thin stdio evaluator inside container (holds zero expected answers or test assertions)
    cleanFiles['__forge_invoke.ts'] = buildChapterInvokeBridge(params.challengeId);
    await materializeSnapshotFiles(tmpDir, cleanFiles);

    const spec = buildChapterTestCases(params.challengeId);
    if (!spec) {
      return {
        passed: false,
        category: 'platform_error',
        summary: `Unsupported chapter challenge: ${params.challengeId}`,
        checks: [],
        metrics: {},
        logs: '',
        exitCode: 1,
        executionTimeMs: Date.now() - startedAt,
      };
    }

    params.onLogLine?.(`[sandbox] Compiling & executing ${params.challengeId} in networkless container...`);

    const res = await runDockerCmd(
      [
        'run', '--rm', '-i',
        '--name', cname,
        '--network', 'none',
        ...HARDENED_APP_FLAGS,
        '-v', `${tmpDir}:/workspace:ro`,
        '-e', 'ENTRY_FILE=__forge_invoke.ts',
        APP_IMAGE,
      ],
      {
        timeoutMs,
        allowFailure: true,
        stdinData: JSON.stringify({ cases: spec.inputs }),
        onLogLine: params.onLogLine,
      }
    );

    const state = await inspectContainerState(cname);
    const combinedLogs = capText(`${res.stdout}\n${res.stderr}`.trim());

    if (res.timedOut || res.status !== 0) {
      const cat = classifyFailure({
        exitCode: res.status,
        timedOut: res.timedOut,
        oomKilled: state?.oomKilled,
        logs: combinedLogs,
      });
      return {
        passed: false,
        category: cat,
        summary:
          cat === 'compile_error'
            ? 'TypeScript compilation failed before checks could run.'
            : cat === 'timed_out'
            ? 'Execution timed out — check for unresolved promises or infinite loops.'
            : cat === 'out_of_memory'
            ? 'Container exceeded memory limit (384 MB).'
            : 'Challenge runner returned a non-zero exit status.',
        checks: [
          {
            name: 'runtime_execution',
            passed: false,
            sent: `Compile & invoke ${params.challengeId}`,
            expected: 'Clean TypeScript compile & return',
            actual: combinedLogs.slice(0, 400) || `Exit code ${res.status}`,
          },
        ],
        metrics: { durationMs: Date.now() - startedAt },
        logs: combinedLogs,
        exitCode: res.status,
        executionTimeMs: Date.now() - startedAt,
      };
    }

    const payload = parseJsonMarker(res.stdout, 'FORGE_INVOKE_JSON=');
    if (!payload || !Array.isArray(payload.outputs)) {
      return {
        passed: false,
        category: 'platform_error',
        summary: 'Did not receive structured output from challenge bridge.',
        checks: [],
        metrics: { durationMs: Date.now() - startedAt },
        logs: combinedLogs,
        exitCode: 1,
        executionTimeMs: Date.now() - startedAt,
      };
    }

    const checks = spec.evaluate(payload.outputs);
    const passedCount = checks.filter((c) => c.passed).length;
    const allPassed = passedCount === checks.length;
    params.onLogLine?.(`[sandbox] Checks: ${passedCount}/${checks.length} passed`);

    return {
      passed: allPassed,
      category: allPassed ? 'passed' : 'test_failed',
      summary: allPassed
        ? `All ${checks.length} challenge checks passed.`
        : `${checks.length - passedCount} of ${checks.length} checks failed.`,
      checks,
      metrics: { passedCount, totalChecks: checks.length, durationMs: Date.now() - startedAt },
      logs: checks.map((c) => `${c.passed ? 'PASS' : 'FAIL'} ${c.name}: actual=${c.actual}`).join('\n'),
      exitCode: allPassed ? 0 : 1,
      executionTimeMs: Date.now() - startedAt,
    };
  } finally {
    await execFileAsync('docker', ['rm', '-f', cname]).catch(() => {});
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

function buildChapterInvokeBridge(challengeId: string): string {
  if (challengeId === 'payments-ch1-validate') {
    return `
import fs from 'node:fs';
import * as mod from './validate.js';
const raw = fs.readFileSync(0, 'utf8');
const { cases } = JSON.parse(raw);
const outputs = cases.map((c: any) => {
  try {
    return { ok: true, value: (mod as any).validatePaymentInput(c.headers, c.body) };
  } catch (err: any) {
    return { ok: false, error: err?.message || String(err) };
  }
});
console.log('FORGE_INVOKE_JSON=' + JSON.stringify({ outputs }));
`;
  }
  if (challengeId === 'payments-ch2-pg-row') {
    return `
import fs from 'node:fs';
import * as mod from './mapper.js';
const raw = fs.readFileSync(0, 'utf8');
const { cases } = JSON.parse(raw);
const outputs = cases.map((c: any) => {
  try {
    return { ok: true, value: (mod as any).toApiPayment(c.row) };
  } catch (err: any) {
    return { ok: false, error: err?.message || String(err) };
  }
});
console.log('FORGE_INVOKE_JSON=' + JSON.stringify({ outputs }));
`;
  }
  return `
import fs from 'node:fs';
import * as mod from './retry.js';
const raw = fs.readFileSync(0, 'utf8');
const { cases } = JSON.parse(raw);
const outputs = cases.map((c: any) => {
  try {
    return { ok: true, value: (mod as any).resolveRetryAction(c.existing, c.incoming) };
  } catch (err: any) {
    return { ok: false, error: err?.message || String(err) };
  }
});
console.log('FORGE_INVOKE_JSON=' + JSON.stringify({ outputs }));
`;
}

function buildChapterTestCases(challengeId: string): {
  inputs: any[];
  evaluate: (outputs: any[]) => SandboxCheckResult[];
} | null {
  const randAmt = 2500 + crypto.randomInt(100, 900);
  const randKey = `idem-${crypto.randomBytes(4).toString('hex')}`;

  if (challengeId === 'payments-ch1-validate') {
    const cases = [
      {
        name: 'valid_payment_request',
        sent: `Valid headers { "Idempotency-Key": "${randKey}" } and integer amountPaise=${randAmt}`,
        expected: '{ ok: true, data: { key, payer: "asha", payee: "hostel", amountPaise } }',
        input: {
          headers: { 'Idempotency-Key': ` ${randKey} ` },
          body: { payer: ' asha ', payee: 'hostel', amountPaise: randAmt },
        },
        check: (out: any) =>
          out?.ok === true &&
          out.data?.key === randKey &&
          out.data?.payer === 'asha' &&
          out.data?.payee === 'hostel' &&
          out.data?.amountPaise === randAmt,
      },
      {
        name: 'lowercase_header_accepted',
        sent: 'Lowercase "idempotency-key" header (Express normalizes headers)',
        expected: '{ ok: true, data: ... }',
        input: {
          headers: { 'idempotency-key': `${randKey}-lc` },
          body: { payer: 'ravi', payee: 'canteen', amountPaise: 500 },
        },
        check: (out: any) => out?.ok === true && out.data?.key === `${randKey}-lc`,
      },
      {
        name: 'reject_blank_key',
        sent: 'Idempotency-Key with only spaces',
        expected: '{ ok: false, status: 400 }',
        input: {
          headers: { 'idempotency-key': '   ' },
          body: { payer: 'ravi', payee: 'canteen', amountPaise: 500 },
        },
        check: (out: any) => out?.ok === false && out.status === 400,
      },
      {
        name: 'reject_float_amount',
        sent: 'amountPaise: 99.5 (decimal)',
        expected: '{ ok: false, status: 400 }',
        input: {
          headers: { 'Idempotency-Key': `${randKey}-dec` },
          body: { payer: 'ravi', payee: 'canteen', amountPaise: 99.5 },
        },
        check: (out: any) => out?.ok === false && out.status === 400,
      },
      {
        name: 'reject_zero_or_negative_amount',
        sent: 'amountPaise: 0',
        expected: '{ ok: false, status: 400 }',
        input: {
          headers: { 'Idempotency-Key': `${randKey}-zero` },
          body: { payer: 'ravi', payee: 'canteen', amountPaise: 0 },
        },
        check: (out: any) => out?.ok === false && out.status === 400,
      },
      {
        name: 'reject_string_amount',
        sent: 'amountPaise: "500" (string)',
        expected: '{ ok: false, status: 400 }',
        input: {
          headers: { 'Idempotency-Key': `${randKey}-str` },
          body: { payer: 'ravi', payee: 'canteen', amountPaise: '500' },
        },
        check: (out: any) => out?.ok === false && out.status === 400,
      },
    ];

    return {
      inputs: cases.map((c) => c.input),
      evaluate: (outputs) =>
        cases.map((c, idx) => {
          const item = outputs[idx];
          const val = item?.ok ? item.value : item;
          const ok = Boolean(item?.ok && c.check(val));
          return {
            name: c.name,
            passed: ok,
            sent: c.sent,
            expected: c.expected,
            actual: JSON.stringify(val),
          };
        }),
    };
  }

  if (challengeId === 'payments-ch2-pg-row') {
    const id = crypto.randomUUID();
    const cases = [
      {
        name: 'map_string_bigint_and_date',
        sent: `DB row with snake_case columns and string amount_paise="${randAmt}"`,
        expected: 'camelCase object with numeric amountPaise & ISO-8601 createdAt',
        input: {
          row: {
            id,
            idempotency_key: randKey,
            payer: 'asha',
            payee: 'library',
            amount_paise: String(randAmt),
            status: 'succeeded',
            created_at: '2026-12-30T10:15:30.000Z',
          },
        },
        check: (out: any) =>
          out &&
          out.id === id &&
          out.idempotencyKey === randKey &&
          out.payer === 'asha' &&
          out.payee === 'library' &&
          typeof out.amountPaise === 'number' &&
          out.amountPaise === randAmt &&
          out.status === 'succeeded' &&
          typeof out.createdAt === 'string' &&
          !Number.isNaN(Date.parse(out.createdAt)),
      },
    ];

    return {
      inputs: cases.map((c) => c.input),
      evaluate: (outputs) =>
        cases.map((c, idx) => {
          const item = outputs[idx];
          const val = item?.ok ? item.value : item;
          return {
            name: c.name,
            passed: Boolean(item?.ok && c.check(val)),
            sent: c.sent,
            expected: c.expected,
            actual: JSON.stringify(val),
          };
        }),
    };
  }

  if (challengeId === 'payments-ch3-idempotency') {
    const baseExisting = {
      id: crypto.randomUUID(),
      idempotencyKey: randKey,
      payer: 'asha',
      payee: 'hostel',
      amountPaise: randAmt,
    };
    const cases = [
      {
        name: 'new_key_creates_201',
        sent: 'existing=null, valid incoming payment',
        expected: "'create_201'",
        input: { existing: null, incoming: { payer: 'asha', payee: 'hostel', amountPaise: randAmt } },
        expectedVal: 'create_201',
      },
      {
        name: 'identical_retry_replays_200',
        sent: 'existing matches payer, payee, and amountPaise',
        expected: "'replay_200'",
        input: { existing: baseExisting, incoming: { payer: 'asha', payee: 'hostel', amountPaise: randAmt } },
        expectedVal: 'replay_200',
      },
      {
        name: 'different_amount_returns_409',
        sent: 'same key with changed amountPaise',
        expected: "'conflict_409'",
        input: { existing: baseExisting, incoming: { payer: 'asha', payee: 'hostel', amountPaise: randAmt + 100 } },
        expectedVal: 'conflict_409',
      },
      {
        name: 'different_payee_returns_409',
        sent: 'same key with changed payee',
        expected: "'conflict_409'",
        input: { existing: baseExisting, incoming: { payer: 'asha', payee: 'mess', amountPaise: randAmt } },
        expectedVal: 'conflict_409',
      },
    ];

    return {
      inputs: cases.map((c) => c.input),
      evaluate: (outputs) =>
        cases.map((c, idx) => {
          const item = outputs[idx];
          const val = item?.ok ? item.value : item;
          return {
            name: c.name,
            passed: Boolean(item?.ok && val === c.expectedVal),
            sent: c.sent,
            expected: c.expected,
            actual: JSON.stringify(val),
          };
        }),
    };
  }

  return null;
}

/**
 * Multi-container isolated sandbox runner for the Simulated Payments Backend
 * project stages (stage_1..stage_3) and break rounds (break_1..break_3).
 *
 * Security model:
 * - Creates a dedicated `--internal` Docker bridge network with ZERO internet egress.
 * - Mounts student files read-only (`/workspace:ro`) into hardened Node container(s).
 * - Runs all test suites from a separate external `forge-sandbox-payments-tester:v1` container.
 * - Always removes every container, network, and temp source dir in `finally`.
 */
export async function runPaymentsProjectSandbox(params: {
  suite: string;
  files: Record<string, string>;
  timeoutMs?: number;
  calibratedP95Ms?: number;
  includePreviousStageRegressions?: boolean;
  onLogLine?: (line: string) => void;
}): Promise<SandboxRunOutput> {
  const startedAt = Date.now();
  const runId = crypto.randomBytes(4).toString('hex');
  const network = `bh-net-${runId}`;
  const pgName = `bh-pg-${runId}`;
  const app1Name = `bh-app1-${runId}`;
  const app2Name = `bh-app2-${runId}`;
  const dbUrl = 'postgres://forge:forge@postgres:5432/payments';
  const containers: string[] = [];
  const tempDirs: string[] = [];
  const logLines: string[] = [];

  const log = (line: string) => {
    logLines.push(line);
    params.onLogLine?.(line);
  };

  const timeoutMs = Math.min(Math.max(params.timeoutMs ?? 120000, 15000), 300000);

  async function startAppContainer(
    alias: string,
    cname: string,
    srcDir: string
  ): Promise<{ ok: boolean; category?: SandboxFailureCategory; exitCode?: number; logs?: string }> {
    await runDockerCmd([
      'run', '-d',
      '--name', cname,
      '--network', network,
      '--network-alias', alias,
      ...HARDENED_APP_FLAGS,
      '-v', `${srcDir}:/workspace:ro`,
      '-e', `DATABASE_URL=${dbUrl}`,
      '-e', 'PORT=3000',
      APP_IMAGE,
    ]);
    if (!containers.includes(cname)) containers.push(cname);

    // Quick compile/OOM preflight (up to 4s) so bad TypeScript fails fast instead of waiting on /health timeout
    for (let i = 0; i < 16; i += 1) {
      await new Promise((r) => setTimeout(r, 250));
      const state = await inspectContainerState(cname);
      if (state && !state.running) {
        const appLogs = await readContainerLogs(cname);
        const category = classifyFailure({
          exitCode: state.exitCode,
          timedOut: false,
          oomKilled: state.oomKilled,
          logs: appLogs,
        });
        return {
          ok: false as const,
          category,
          exitCode: state.exitCode,
          logs: appLogs,
        };
      }
    }
    return { ok: true as const };
  }

  async function runTesterSuite(
    suiteName: string,
    extraEnv: Record<string, string> = {}
  ): Promise<{
    exitCode: number;
    timedOut: boolean;
    parsed: Record<string, any> | null;
    rawLogs: string;
  }> {
    const testerName = `bh-test-${runId}-${crypto.randomBytes(2).toString('hex')}`;
    const envFlags: string[] = [
      '-e', `SUITE=${suiteName}`,
      '-e', `DATABASE_URL=${dbUrl}`,
      '-e', `APP_URL=${extraEnv.APP_URL || 'http://app1:3000'}`,
    ];
    for (const [k, v] of Object.entries(extraEnv)) {
      if (k === 'APP_URL') continue;
      envFlags.push('-e', `${k}=${v}`);
    }

    const res = await runDockerCmd(
      [
        'run', '--rm',
        '--name', testerName,
        '--network', network,
        ...HARDENED_TESTER_FLAGS,
        ...envFlags,
        TESTER_IMAGE,
      ],
      { timeoutMs, allowFailure: true, onLogLine: params.onLogLine }
    );
    const parsed = parseJsonMarker(res.stdout, 'FORGE_RESULT_JSON=');
    return {
      exitCode: res.status,
      timedOut: res.timedOut,
      parsed,
      rawLogs: capText(`${res.stdout}\n${res.stderr}`.trim()),
    };
  }

  function makeCompileFailResult(
    bootFailure: { category?: SandboxFailureCategory; exitCode?: number; logs?: string }
  ): SandboxRunOutput {
    const exitCode = bootFailure.exitCode ?? 42;
    const logsText = bootFailure.logs ?? '';
    const summary =
      bootFailure.category === 'compile_error'
        ? 'Your TypeScript app failed to compile.'
        : bootFailure.category === 'out_of_memory'
        ? 'Your app exceeded the container memory limit (384 MB) during startup.'
        : `Your app exited immediately with status ${exitCode}.`;
    log(`[sandbox] ${summary}`);
    return {
      passed: false,
      category: bootFailure.category || 'compile_error',
      summary,
      checks: [
        {
          name: 'app_compile_and_boot',
          passed: false,
          sent: 'Compile & start server in forge-sandbox-node-ts:v1',
          expected: 'Clean compilation and HTTP listener on PORT=3000',
          actual: logsText.slice(0, 600) || `Exited with code ${exitCode}`,
        },
      ],
      metrics: { exitCode },
      logs: capText(`${logLines.join('\n')}\n\n--- App Container Logs ---\n${logsText}`),
      exitCode,
      executionTimeMs: Date.now() - startedAt,
    };
  }

  try {
    const srcDir = await fs.mkdtemp(path.join(os.tmpdir(), `bh-src-${runId}-`));
    tempDirs.push(srcDir);
    await materializeSnapshotFiles(srcDir, params.files);

    log(`[sandbox] Creating internal network (${network}) with zero internet egress...`);
    await runDockerCmd(['network', 'create', '--internal', network]);

    log('[sandbox] Booting throwaway PostgreSQL 17 database...');
    await runDockerCmd([
      'run', '-d',
      '--name', pgName,
      '--network', network,
      '--network-alias', 'postgres',
      '--tmpfs', '/var/lib/postgresql/data:rw,nosuid,nodev,size=256m',
      '--memory', '512m',
      '--memory-swap', '512m',
      '-e', 'POSTGRES_USER=forge',
      '-e', 'POSTGRES_PASSWORD=forge',
      '-e', 'POSTGRES_DB=payments',
      PG_IMAGE,
    ]);
    containers.push(pgName);

    // Wait for pg_isready
    const pgDeadline = Date.now() + 20000;
    let pgReady = false;
    while (Date.now() < pgDeadline) {
      const ready = await runDockerCmd(
        ['exec', pgName, 'pg_isready', '-U', 'forge', '-d', 'payments'],
        { allowFailure: true, timeoutMs: 3000 }
      );
      if (ready.status === 0) {
        pgReady = true;
        break;
      }
      await new Promise((r) => setTimeout(r, 200));
    }
    if (!pgReady) {
      return {
        passed: false,
        category: 'platform_error',
        summary: 'Throwaway PostgreSQL database did not become ready in time.',
        checks: [],
        metrics: {},
        logs: capText(logLines.join('\n')),
        exitCode: 1,
        executionTimeMs: Date.now() - startedAt,
      };
    }

    log('[sandbox] Starting app1 inside isolated container...');
    const boot1 = await startAppContainer('app1', app1Name, srcDir);
    if (!boot1.ok) {
      return makeCompileFailResult(boot1);
    }

    const regressionSuites: string[] = [];
    if (params.includePreviousStageRegressions !== false) {
      if (params.suite === 'stage_3' || params.suite.startsWith('break_')) {
        regressionSuites.push('stage_1', 'stage_2', 'stage_3');
      } else if (params.suite === 'stage_2') {
        regressionSuites.push('stage_1');
      }
    }

    // Run earlier stage tests FIRST (while PostgreSQL table is clean, before Break Round 3 15k seeding)
    for (const regSuite of regressionSuites) {
      if (regSuite === params.suite) continue;
      log(`[regression] Running ${regSuite} baseline checks...`);
      const regRes = await runTesterSuite(regSuite);
      const regParsed = regRes.parsed;
      if (regSuite === 'stage_2' && regParsed?.passed && regParsed.metrics?.checkId) {
        // Also verify restart persistence during stage_2 regression
        await runDockerCmd(['rm', '-f', app1Name], { allowFailure: true });
        const reboot = await startAppContainer('app1', app1Name, srcDir);
        if (!reboot.ok) return makeCompileFailResult(reboot);
        const postRestart = await runTesterSuite('stage_2', {
          STAGE2_AFTER_RESTART: '1',
          CHECK_ID: String(regParsed.metrics.checkId),
        });
        if (!postRestart.parsed?.passed) {
          const appLogs = await readContainerLogs(app1Name);
          return {
            passed: false,
            category: (postRestart.parsed?.category as SandboxFailureCategory) || 'test_failed',
            summary: `Earlier Stage 2 regression failed after container restart: ${postRestart.parsed?.summary || 'check failed'}`,
            checks: (postRestart.parsed?.checks || []) as SandboxCheckResult[],
            metrics: postRestart.parsed?.metrics || {},
            logs: capText(`${logLines.join('\n')}\n\n--- App Logs ---\n${appLogs}`),
            exitCode: 1,
            executionTimeMs: Date.now() - startedAt,
          };
        }
        continue;
      }

      if (!regParsed?.passed) {
        const appLogs = await readContainerLogs(app1Name);
        return {
          passed: false,
          category: (regParsed?.category as SandboxFailureCategory) || 'test_failed',
          summary: `Earlier ${regSuite} check failed: ${regParsed?.summary || 'regression failure'}`,
          checks: (regParsed?.checks || []) as SandboxCheckResult[],
          metrics: regParsed?.metrics || {},
          logs: capText(`${logLines.join('\n')}\n\n--- App Logs ---\n${appLogs}`),
          exitCode: 1,
          executionTimeMs: Date.now() - startedAt,
        };
      }
      log(`[regression] ✓ ${regSuite} passed`);
    }

    // Execute primary suite
    let primaryRes: { exitCode: number; timedOut: boolean; parsed: Record<string, any> | null; rawLogs: string };

    if (params.suite === 'stage_2') {
      log('[sandbox] Running Stage 2 Phase 1 (pre-restart persistence)...');
      const phase1 = await runTesterSuite('stage_2');
      if (!phase1.parsed?.passed || !phase1.parsed.metrics?.checkId) {
        primaryRes = phase1;
      } else {
        log('[sandbox] Stopping & recreating app1 container against same PostgreSQL instance...');
        await runDockerCmd(['rm', '-f', app1Name], { allowFailure: true });
        const reboot = await startAppContainer('app1', app1Name, srcDir);
        if (!reboot.ok) return makeCompileFailResult(reboot);
        primaryRes = await runTesterSuite('stage_2', {
          STAGE2_AFTER_RESTART: '1',
          CHECK_ID: String(phase1.parsed.metrics.checkId),
        });
      }
    } else if (params.suite === 'break_1_double_charge') {
      log('[sandbox] Starting app2 instance sharing same PostgreSQL ledger for Break Round 1 attack...');
      const boot2 = await startAppContainer('app2', app2Name, srcDir);
      if (!boot2.ok) return makeCompileFailResult(boot2);
      primaryRes = await runTesterSuite('break_1_double_charge', {
        APP_URL: 'http://app1:3000',
        APP_URL_2: 'http://app2:3000',
      });
    } else if (params.suite === 'break_2_crash_retry') {
      log('[sandbox] Break Round 2 Phase 1: issuing burst writes before SIGKILL crash...');
      const p1 = await runTesterSuite('break_2_phase1');
      if (!p1.parsed?.passed) {
        primaryRes = p1;
      } else {
        log('[sandbox] Injecting host SIGKILL against app1 mid-session...');
        await runDockerCmd(['kill', '-s', 'SIGKILL', app1Name], { allowFailure: true });
        await runDockerCmd(['rm', '-f', app1Name], { allowFailure: true });
        log('[sandbox] Restarting app1 container and retrying pre-crash keys (Phase 2)...');
        const reboot = await startAppContainer('app1', app1Name, srcDir);
        if (!reboot.ok) return makeCompileFailResult(reboot);
        primaryRes = await runTesterSuite('break_2_phase2');
      }
    } else if (params.suite === 'break_3_slow_list') {
      const targetP95 = Number(params.calibratedP95Ms || 150);
      log(`[sandbox] Break Round 3: seeding 15,000 rows and benchmarking pagination (p95 <= ${targetP95}ms)...`);
      primaryRes = await runTesterSuite('break_3_slow_list', {
        BENCHMARK_P95_MS: String(targetP95),
      });
    } else {
      log(`[sandbox] Running suite ${params.suite}...`);
      primaryRes = await runTesterSuite(params.suite);
    }

    const appLogs = await readContainerLogs(app1Name);
    const appState = await inspectContainerState(app1Name);
    const parsed = primaryRes.parsed;

    if (!parsed) {
      const category = classifyFailure({
        exitCode: appState?.exitCode || primaryRes.exitCode,
        timedOut: primaryRes.timedOut,
        oomKilled: appState?.oomKilled,
        logs: `${appLogs}\n${primaryRes.rawLogs}`,
      });
      return {
        passed: false,
        category: category === 'test_failed' ? 'platform_error' : category,
        summary: primaryRes.timedOut
          ? 'Verification timed out before completing.'
          : 'Verification runner exited without structured check results.',
        checks: [],
        metrics: {},
        logs: capText(`${logLines.join('\n')}\n\n--- App Logs ---\n${appLogs}\n\n--- Tester Logs ---\n${primaryRes.rawLogs}`),
        exitCode: primaryRes.exitCode,
        executionTimeMs: Date.now() - startedAt,
      };
    }

    const passed = Boolean(parsed.passed);
    let category: SandboxFailureCategory = passed ? 'passed' : (parsed.category || 'test_failed');
    if (!passed && appState?.oomKilled) {
      category = 'out_of_memory';
    }

    const checks: SandboxCheckResult[] = Array.isArray(parsed.checks) ? parsed.checks : [];
    const checkSummary = checks
      .map((c) => `${c.passed ? 'PASS' : 'FAIL'} ${c.name} — sent: ${c.sent} | expected: ${c.expected} | actual: ${c.actual}`)
      .join('\n');

    return {
      passed,
      category,
      summary: String(parsed.summary || (passed ? 'All checks passed.' : 'Checks failed.')),
      checks,
      metrics: (parsed.metrics || {}) as Record<string, unknown>,
      logs: capText(`${logLines.join('\n')}\n\n${checkSummary}${appLogs ? `\n\n--- App Logs ---\n${appLogs}` : ''}`),
      exitCode: passed ? 0 : 1,
      executionTimeMs: Date.now() - startedAt,
    };
  } catch (err: any) {
    logger.error('[sandboxRunner] Unexpected error during isolated execution', err);
    return {
      passed: false,
      category: 'platform_error',
      summary: err?.message || 'Sandbox platform execution error',
      checks: [],
      metrics: {},
      logs: capText(`${logLines.join('\n')}\n[platform_error] ${err?.message || String(err)}`),
      exitCode: 1,
      executionTimeMs: Date.now() - startedAt,
    };
  } finally {
    for (const c of [...containers].reverse()) {
      await runDockerCmd(['rm', '-f', c], { allowFailure: true }).catch(() => {});
    }
    await runDockerCmd(['network', 'rm', network], { allowFailure: true }).catch(() => {});
    for (const d of tempDirs) {
      await fs.rm(d, { recursive: true, force: true }).catch(() => {});
    }
  }
}

// ============================================================================
// Declarative Multi-Language Challenge & Build-Stage Sandbox Runner
// ============================================================================

export type DeclarativeLanguage = 'python' | 'javascript' | 'typescript' | 'java' | 'go';

export interface ChallengeTestCaseSpec {
  name: string;
  sent: string;
  args?: unknown[];
  call_expr?: string;
  expected: string;
  stdin?: string;
}

export interface DeclarativeChallengeEvaluation {
  mode: 'stdout' | 'function_tests';
  language: DeclarativeLanguage;
  entry_file?: string;
  fn_name?: string;
  stdin?: string;
  expected_stdout?: string;
  must_contain?: string[];
  run_cases?: ChallengeTestCaseSpec[];
  submit_cases?: ChallengeTestCaseSpec[];
}

const tsLibCache = new Map<string, any>();
let cachedTs: any = null;
function loadTypeScript(): any {
  if (cachedTs !== null) return cachedTs || null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    cachedTs = require('typescript');
  } catch {
    cachedTs = false;
  }
  return cachedTs || null;
}

/**
 * Learner code must never run as a plain host process in production. Judge0 is
 * used when configured; the local runner has no isolation and needs an explicit
 * development flag that is ignored when NODE_ENV=production.
 */
function selectCodeBackend(lang: DeclarativeLanguage): 'judge0' | 'local' {
  // Judge0 has no `go test` harness here, so Go is local-development only.
  if (isJudge0Configured() && lang !== 'go') return 'judge0';
  if (process.env.FORGE_ALLOW_LOCAL_CODE_EXEC === 'true' && process.env.NODE_ENV !== 'production') return 'local';
  throw codeRunnerUnavailable(
    lang === 'go'
      ? 'Go challenges cannot be run right now: no isolated Go runner is available.'
      : 'Code execution is not available right now.'
  );
}

function codeRunnerUnavailable(message: string): Error {
  return Object.assign(new Error(message), { statusCode: 503, code: 'CODE_RUNNER_UNAVAILABLE' });
}

type RunResult = {
  status: number;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  compileFailed?: boolean;
  spawnError?: string;
};

async function runJudge0Source(languageId: number, source: string, stdin: string): Promise<RunResult> {
  let run;
  try {
    run = await runOnJudge0(languageId, source, stdin);
  } catch (err: any) {
    logger.error('[sandboxRunner] Judge0 execution failed', { error: err?.detail || err?.message });
    throw codeRunnerUnavailable('Code runner is unavailable. Please try again shortly.');
  }
  const compileFailed = run.outcome === 'compile_error';
  return {
    status: run.outcome === 'ok' ? 0 : 1,
    stdout: capText(run.stdout),
    stderr: capText(compileFailed ? run.compileOutput : run.stderr),
    timedOut: run.outcome === 'time_limit',
    compileFailed,
  };
}

/** Judge0 takes one source file: recreate any other files inside its box first. */
function withSideFiles(
  lang: 'python' | 'javascript',
  source: string,
  files: Record<string, string>,
  entry: string
): string {
  const rest = Object.entries(files).filter(([name]) => name !== entry);
  if (rest.length === 0) return source;
  const payload = Buffer.from(JSON.stringify(Object.fromEntries(rest)), 'utf8').toString('base64');
  return lang === 'python'
    ? `import base64, json, os, sys
for _p, _c in json.loads(base64.b64decode("${payload}")).items():
    os.makedirs(os.path.dirname(_p) or ".", exist_ok=True)
    open(_p, "w").write(_c)
sys.path.insert(0, os.getcwd())
${source}`
    : `const __fs = require('fs'), __path = require('path');
for (const [p, c] of Object.entries(JSON.parse(Buffer.from('${payload}', 'base64').toString()))) {
  __fs.mkdirSync(__path.dirname(p), { recursive: true });
  __fs.writeFileSync(p, c);
}
require = require('module').createRequire(process.cwd() + '/__entry.js');
${source}`;
}

async function runLocalSandboxCmd(
  command: string,
  args: string[],
  cwd: string,
  timeoutMs: number,
  stdinData = '',
  extraEnv: Record<string, string> = {}
): Promise<{ status: number; stdout: string; stderr: string; timedOut: boolean; spawnError?: string }> {
  return await new Promise((resolve) => {
    const child = spawn(command, args, {
      cwd,
      env: {
        PATH: process.env.PATH || '/usr/local/bin:/usr/bin:/bin',
        LANG: 'C.UTF-8',
        HOME: cwd,
        ...(process.env.JAVA_HOME ? { JAVA_HOME: process.env.JAVA_HOME } : {}),
        ...extraEnv,
      },
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let settled = false;

    const finish = (status: number, spawnError?: string) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({
        status,
        stdout: capText(stdout),
        stderr: capText(stderr.replace(/Picked up JAVA_TOOL_OPTIONS.*\n?/g, '')),
        timedOut,
        spawnError,
      });
    };

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
      finish(124);
    }, timeoutMs);

    child.stdout.on('data', (c: Buffer) => {
      if (Buffer.byteLength(stdout, 'utf8') < MAX_LOG_BYTES) stdout += c.toString('utf8');
    });
    child.stderr.on('data', (c: Buffer) => {
      if (Buffer.byteLength(stderr, 'utf8') < MAX_LOG_BYTES) stderr += c.toString('utf8');
    });
    child.on('error', (err) => finish(127, err.message));
    child.on('close', (code) => finish(typeof code === 'number' ? code : 1));
    child.stdin.on('error', () => {});
    child.stdin.end(stdinData);
  });
}

function editDistance(a: string, b: string): number {
  if (a.length > 200 || b.length > 200) return 999;
  const dp: number[] = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j];
      dp[j] = a[i - 1] === b[j - 1] ? prev : Math.min(prev, dp[j], dp[j - 1]) + 1;
      prev = tmp;
    }
  }
  return dp[b.length];
}

function checkTypeScriptProgram(
  files: Record<string, string>,
  entryFile: string
): { ok: true; jsFiles: Record<string, string> } | { ok: false; diagnosticsText: string } {
  const ts = loadTypeScript();
  if (!ts) {
    return {
      ok: false,
      diagnosticsText: 'TypeScript compiler package is unavailable on this runner.',
    };
  }

  const compilerOptions = {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.CommonJS,
    moduleResolution: ts.ModuleResolutionKind.NodeJs,
    strict: true,
    noEmit: true,
    skipLibCheck: true,
    skipDefaultLibCheck: true,
    esModuleInterop: true,
    types: ['node'],
  };

  const tsEntries = Object.entries(files).filter(([k]) => /\.(?:ts|tsx)$/.test(k));
  const virtualFiles = new Map<string, string>();
  for (const [k, v] of tsEntries) {
    virtualFiles.set(`/${k.replace(/^\.\//, '')}`, v);
  }

  const baseHost = ts.createCompilerHost(compilerOptions);
  // Imports and /// references in learner code must not reach host files.
  const libDir = path.dirname(ts.getDefaultLibFilePath(compilerOptions));
  const isToolchainFile = (f: string) => {
    const full = path.resolve(f);
    return full.startsWith(libDir + path.sep) || /[\\/]node_modules[\\/](?:@types[\\/]node|undici-types)[\\/]/.test(full);
  };
  const customHost = {
    ...baseHost,
    fileExists: (f: string) => virtualFiles.has(f) || (isToolchainFile(f) && baseHost.fileExists(f)),
    readFile: (f: string) => virtualFiles.get(f) ?? (isToolchainFile(f) ? baseHost.readFile(f) : undefined),
    getSourceFile: (fileName: string, languageVersion: any) => {
      if (virtualFiles.has(fileName)) {
        return ts.createSourceFile(fileName, virtualFiles.get(fileName)!, languageVersion);
      }
      const cacheKey = `${fileName}:${languageVersion}`;
      if (!isToolchainFile(fileName)) return undefined;
      if (tsLibCache.has(cacheKey)) return tsLibCache.get(cacheKey);
      const sf = baseHost.getSourceFile(fileName, languageVersion);
      if (sf && fileName.includes('typescript/lib')) tsLibCache.set(cacheKey, sf);
      return sf;
    },
  };

  const rootNames = [...virtualFiles.keys()];
  const program = ts.createProgram(rootNames, compilerOptions, customHost);
  const allDiags = [
    ...program.getSyntacticDiagnostics(),
    ...program.getSemanticDiagnostics(),
  ].filter((d: any) => !d.file || virtualFiles.has(d.file.fileName));

  if (allDiags.length > 0) {
    const formatted = allDiags
      .slice(0, 6)
      .map((d: any) => {
        const msg = ts.flattenDiagnosticMessageText(d.messageText, '\n');
        if (d.file && typeof d.start === 'number') {
          const pos = d.file.getLineAndCharacterOfPosition(d.start);
          const cleanName = String(d.file.fileName).replace(/^\//, '');
          return `${cleanName}:${pos.line + 1}:${pos.character + 1} - ${msg}`;
        }
        return msg;
      })
      .join('\n');
    return { ok: false, diagnosticsText: formatted };
  }

  const jsFiles: Record<string, string> = {};
  for (const [k, v] of Object.entries(files)) {
    if (/\.(?:ts|tsx)$/.test(k)) {
      const out = ts.transpileModule(v, {
        compilerOptions: {
          target: ts.ScriptTarget.ES2019, // Judge0 CE ships an old Node
          module: ts.ModuleKind.CommonJS,
          esModuleInterop: true,
        },
        fileName: k,
      });
      jsFiles[k.replace(/\.(?:ts|tsx)$/, '.js')] = out.outputText;
    } else {
      jsFiles[k] = v;
    }
  }
  void entryFile;
  return { ok: true, jsFiles };
}

function goLiteral(val: unknown, emptySliceType = '[]int'): string {
  if (val === null || val === undefined) return 'nil';
  if (typeof val === 'boolean') return val ? 'true' : 'false';
  if (typeof val === 'number') return String(val);
  if (typeof val === 'string') return JSON.stringify(val);
  if (Array.isArray(val)) {
    if (val.length === 0) return `${emptySliceType}{}`;
    if (val.every((x) => typeof x === 'number' && Number.isInteger(x))) {
      return `[]int{${val.join(', ')}}`;
    }
    if (val.every((x) => typeof x === 'number')) {
      return `[]float64{${val.join(', ')}}`;
    }
    if (val.every((x) => typeof x === 'string')) {
      return `[]string{${val.map((x) => JSON.stringify(x)).join(', ')}}`;
    }
    if (val.every((x) => typeof x === 'boolean')) {
      return `[]bool{${val.map((x) => (x ? 'true' : 'false')).join(', ')}}`;
    }
  }
  return JSON.stringify(val);
}

function stripMainJavaClassPublic(source: string): string {
  return source.replace(/\bpublic\s+(class|interface|enum|record)\b/g, '$1');
}

function detectJavaMainClass(files: Record<string, string>): string {
  for (const [fname, src] of Object.entries(files)) {
    if (!fname.endsWith('.java')) continue;
    if (/public\s+static\s+void\s+main\s*\(/.test(src)) {
      const m = src.match(/\bclass\s+([A-Za-z_]\w*)/);
      if (m) return m[1];
    }
  }
  return 'Main';
}

export async function runDeclarativeChallengeSandbox(params: {
  evaluation: DeclarativeChallengeEvaluation;
  files: Record<string, string>;
  mode: 'run' | 'submit';
  timeoutMs?: number;
  onLogLine?: (line: string) => void;
}): Promise<SandboxRunOutput> {
  const startedAt = Date.now();
  const timeoutMs = Math.min(Math.max(params.timeoutMs ?? 15000, 3000), 45000);
  const runId = crypto.randomBytes(4).toString('hex');
  const evalSpec = params.evaluation;
  const lang = evalSpec.language;
  const backend = selectCodeBackend(lang);
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), `bh-decl-${runId}-`));

  try {
    const cleanFiles: Record<string, string> = {};
    for (const [k, v] of Object.entries(params.files || {})) {
      if (!k.startsWith('__forge_')) cleanFiles[k] = v;
    }

    const fileKeys = Object.keys(cleanFiles);
    const defaultEntry =
      evalSpec.entry_file ||
      fileKeys.find(
        (k) =>
          !k.includes('_test.') &&
          !k.includes('.test.') &&
          !k.endsWith('Test.java') &&
          !k.endsWith('.md') &&
          !k.endsWith('.json')
      ) ||
      fileKeys[0];

    params.onLogLine?.(`[sandbox] Checking your ${lang} code...`);

    let runnableFiles = { ...cleanFiles };
    let effectiveEntry = defaultEntry;

    if (lang === 'typescript') {
      const tsCheck = checkTypeScriptProgram(cleanFiles, defaultEntry);
      if ('diagnosticsText' in tsCheck) {
        return {
          passed: false,
          category: 'compile_error',
          summary: 'TypeScript caught a type or syntax mistake before running.',
          checks: [
            {
              name: 'typescript_type_check',
              passed: false,
              sent: `Type-check ${defaultEntry}`,
              expected: 'Zero TypeScript errors',
              actual: tsCheck.diagnosticsText.slice(0, 600),
            },
          ],
          metrics: { durationMs: Date.now() - startedAt },
          logs: tsCheck.diagnosticsText,
          exitCode: 1,
          executionTimeMs: Date.now() - startedAt,
        };
      }
      runnableFiles = tsCheck.jsFiles;
      effectiveEntry = defaultEntry.replace(/\.(?:ts|tsx)$/, '.js');
    }

    // Remove student-edited hidden/internal files only AFTER TS check
    await materializeSnapshotFiles(tmpDir, runnableFiles);

    // ── MODE 1: STDOUT / CONSOLE PROGRAM OUTPUT CHECKS ───────────────────────
    if (evalSpec.mode === 'stdout') {
      const stdinVal = evalSpec.stdin || '';
      let res: RunResult;

      if (backend === 'judge0') {
        if (lang === 'java') {
          const sources = Object.keys(runnableFiles).filter((f) => f.endsWith('.java') && !f.endsWith('Test.java'));
          if (sources.length !== 1) throw codeRunnerUnavailable('Multi-file Java challenges cannot be run right now.');
          res = await runJudge0Source(
            env.JUDGE0_JAVA_LANGUAGE_ID,
            prepareForJudge0(stripMainJavaClassPublic(runnableFiles[sources[0]])),
            stdinVal
          );
          if (res.compileFailed) {
            return {
              passed: false,
              category: 'compile_error',
              summary: 'Java found a compile clue to fix first.',
              checks: [
                { name: 'java_compile', passed: false, sent: `javac ${sources[0]}`, expected: 'Clean Java compile', actual: res.stderr.slice(0, 600) },
              ],
              metrics: { durationMs: Date.now() - startedAt },
              logs: res.stderr,
              exitCode: 1,
              executionTimeMs: Date.now() - startedAt,
            };
          }
        } else {
          const family = lang === 'python' ? 'python' : 'javascript';
          res = await runJudge0Source(
            family === 'python' ? env.JUDGE0_PYTHON_LANGUAGE_ID : env.JUDGE0_JS_LANGUAGE_ID,
            withSideFiles(family, runnableFiles[effectiveEntry] || '', runnableFiles, effectiveEntry),
            stdinVal
          );
        }
      } else if (lang === 'python') {
        res = await runLocalSandboxCmd('python3', [effectiveEntry], tmpDir, timeoutMs, stdinVal);
      } else if (lang === 'javascript' || lang === 'typescript') {
        res = await runLocalSandboxCmd(process.execPath, [effectiveEntry], tmpDir, timeoutMs, stdinVal);
      } else if (lang === 'java') {
        const javaSources = Object.keys(runnableFiles).filter((f) => f.endsWith('.java') && !f.endsWith('Test.java'));
        const comp = await runLocalSandboxCmd('javac', ['-J-Xmx256m', ...javaSources], tmpDir, timeoutMs);
        if (comp.status !== 0) {
          return {
            passed: false,
            category: 'compile_error',
            summary: 'Java found a compile clue to fix first.',
            checks: [
              {
                name: 'java_compile',
                passed: false,
                sent: `javac ${javaSources.join(' ')}`,
                expected: 'Clean Java compile',
                actual: (comp.stderr || comp.stdout).slice(0, 600),
              },
            ],
            metrics: { durationMs: Date.now() - startedAt },
            logs: comp.stderr || comp.stdout,
            exitCode: comp.status,
            executionTimeMs: Date.now() - startedAt,
          };
        }
        const mainCls = detectJavaMainClass(runnableFiles);
        res = await runLocalSandboxCmd('java', ['-Xmx256m', mainCls], tmpDir, timeoutMs, stdinVal);
      } else {
        if (!runnableFiles['go.mod']) {
          await fs.writeFile(path.join(tmpDir, 'go.mod'), 'module forgechallenge\n\ngo 1.21\n', 'utf8');
        }
        const goCache = path.join(os.tmpdir(), 'bh-go-cache');
        const goPath = path.join(os.tmpdir(), 'bh-gopath');
        await fs.mkdir(goCache, { recursive: true }).catch(() => {});
        const goEntry = effectiveEntry.endsWith('.go') ? effectiveEntry : 'main.go';
        res = await runLocalSandboxCmd('go', ['run', goEntry], tmpDir, timeoutMs, stdinVal, {
          GOCACHE: goCache,
          GOPATH: goPath,
          GO111MODULE: 'on',
        });
      }

      const rawOut = res.stdout.replace(/\r\n/g, '\n').trimEnd();
      const rawErr = (res.stderr || res.spawnError || '').trim();

      if (res.timedOut) {
        return {
          passed: false,
          category: 'timed_out',
          summary: 'Code took too long to finish — check if a loop forgot to stop!',
          checks: [
            {
              name: 'execution_timeout',
              passed: false,
              sent: effectiveEntry,
              expected: 'Finish quickly',
              actual: `Timed out after ${timeoutMs}ms`,
            },
          ],
          metrics: {},
          logs: `${rawOut}\n${rawErr}`.trim(),
          exitCode: 124,
          executionTimeMs: Date.now() - startedAt,
        };
      }

      if (res.status !== 0) {
        const isSyntax =
          /SyntaxError|IndentationError|syntax error|expected|cannot find symbol|undefined:/i.test(rawErr);
        return {
          passed: false,
          category: isSyntax ? 'compile_error' : 'test_failed',
          summary: isSyntax
            ? 'Oops — check your spelling, quotes, or brackets before running again!'
            : 'Program stopped with a helpful clue below.',
          checks: [
            {
              name: 'program_run',
              passed: false,
              sent: `Run ${effectiveEntry}`,
              expected: evalSpec.expected_stdout || (evalSpec.must_contain || []).join(' | ') || 'Clean run',
              actual: (rawErr || rawOut || `Exit status ${res.status}`).slice(0, 600),
            },
          ],
          metrics: {},
          logs: [rawOut, rawErr].filter(Boolean).join('\n\n'),
          exitCode: res.status,
          executionTimeMs: Date.now() - startedAt,
        };
      }

      const checks: SandboxCheckResult[] = [];
      if (evalSpec.expected_stdout !== undefined) {
        const normExpected = evalSpec.expected_stdout.replace(/\r\n/g, '\n').trim();
        const normActual = rawOut.trim();
        const exactOk = normActual === normExpected;
        const closeHint =
          !exactOk && normActual && editDistance(normActual.toLowerCase(), normExpected.toLowerCase()) <= 4
            ? `${normActual}  (Close! Check uppercase/lowercase or tiny spacing!)`
            : normActual || '(nothing printed yet)';
        checks.push({
          name: 'console_output',
          passed: exactOk,
          sent: `Run ${effectiveEntry}`,
          expected: normExpected,
          actual: exactOk ? normActual : closeHint,
        });
      }

      for (const piece of evalSpec.must_contain || []) {
        const hit = rawOut.includes(piece);
        checks.push({
          name: `contains_${checks.length + 1}`,
          passed: hit,
          sent: `Print output includes "${piece}"`,
          expected: piece,
          actual: hit ? piece : rawOut || '(nothing printed yet)',
        });
      }

      if (checks.length === 0) {
        checks.push({
          name: 'program_ran',
          passed: true,
          sent: `Run ${effectiveEntry}`,
          expected: 'Runs cleanly',
          actual: rawOut || '(no output)',
        });
      }

      const passed = checks.every((c) => c.passed);
      return {
        passed,
        category: passed ? 'passed' : 'test_failed',
        summary: passed
          ? `Nice work! Output matched cleanly.`
          : rawOut
            ? `Almost there! Compare Expected vs Actual below.`
            : `Nothing printed yet — make sure your program prints the message!`,
        checks,
        metrics: { passedCount: checks.filter((c) => c.passed).length, totalChecks: checks.length },
        logs: rawOut ? `Output:\n${rawOut}` : '(No console output)',
        exitCode: passed ? 0 : 1,
        executionTimeMs: Date.now() - startedAt,
      };
    }

    // ── MODE 2: UNIT / FUNCTION TESTS (RUN = run_cases, SUBMIT = run + submit_cases) ──
    const runCases = Array.isArray(evalSpec.run_cases) ? evalSpec.run_cases : [];
    const submitCases = Array.isArray(evalSpec.submit_cases) ? evalSpec.submit_cases : [];
    const cases = params.mode === 'run' ? runCases : [...runCases, ...submitCases];
    const visibleCount = params.mode === 'run' ? cases.length : runCases.length;
    const fnName = evalSpec.fn_name || '';
    // Only inputs reach the program; expected values stay here.
    const casesStdin = JSON.stringify(cases.map((c) => ({ args: c.args, call_expr: c.call_expr })));

    let rawOutputs: Array<{ ok: boolean; value?: string; error?: string }> = [];
    let userConsole = '';
    let harnessLogs = '';

    if (lang === 'python') {
      const pyUser = cleanFiles[effectiveEntry] || '';
      const runnerCode = `
import json, sys, io, inspect, traceback

_buf = io.StringIO()
_orig_out = sys.stdout
sys.stdout = _buf
_ns = {"__name__": "__forge_student__"}
try:
    exec(compile(${JSON.stringify(pyUser)}, ${JSON.stringify(effectiveEntry)}, "exec"), _ns)
finally:
    sys.stdout = _orig_out

_cases = json.loads(sys.stdin.read())
_hint = ${JSON.stringify(fnName)}
_fn = None
if _hint and _hint in _ns and callable(_ns[_hint]):
    _fn = _ns[_hint]
elif "Solution" in _ns and inspect.isclass(_ns["Solution"]):
    _sol = _ns["Solution"]()
    _m = [m for m in dir(_sol) if not m.startswith("_") and callable(getattr(_sol, m))]
    if _hint and _hint in _m:
        _fn = getattr(_sol, _hint)
    elif _m:
        _fn = getattr(_sol, _m[0])
else:
    for _k in reversed(list(_ns.keys())):
        if not _k.startswith("_") and inspect.isfunction(_ns[_k]):
            _fn = _ns[_k]
            break

_outs = []
for _c in _cases:
    if _fn is None and not _c.get("call_expr"):
        _outs.append({"ok": False, "error": f"Could not find function '{_hint}'."})
        continue
    try:
        sys.stdout = _buf
        if _c.get("call_expr"):
            _res = eval(_c["call_expr"], _ns)
        else:
            _args = _c.get("args") or []
            _res = _fn(*_args)
        sys.stdout = _orig_out
        _val_str = json.dumps(_res) if not isinstance(_res, bool) else ("true" if _res else "false")
        if _res is None:
            _val_str = "null"
        _outs.append({"ok": True, "value": _val_str})
    except Exception as _ex:
        sys.stdout = _orig_out
        _outs.append({"ok": False, "error": f"{type(_ex).__name__}: {_ex}"})

print("FORGE_EVAL_JSON=" + json.dumps({"outputs": _outs, "console": _buf.getvalue()}))
`;
      let res: RunResult;
      if (backend === 'judge0') {
        res = await runJudge0Source(
          env.JUDGE0_PYTHON_LANGUAGE_ID,
          withSideFiles('python', runnerCode, cleanFiles, effectiveEntry),
          casesStdin
        );
      } else {
        await fs.writeFile(path.join(tmpDir, '__forge_eval.py'), runnerCode, 'utf8');
        res = await runLocalSandboxCmd('python3', ['__forge_eval.py'], tmpDir, timeoutMs, casesStdin);
      }
      if (res.timedOut) {
        return {
          passed: false,
          category: 'timed_out',
          summary: 'Code took too long to finish — check your loop condition!',
          checks: [],
          metrics: {},
          logs: `${res.stdout}\n${res.stderr}`.trim(),
          exitCode: 124,
          executionTimeMs: Date.now() - startedAt,
        };
      }
      const parsed = parseJsonMarker(res.stdout, 'FORGE_EVAL_JSON=');
      if (!parsed || !Array.isArray(parsed.outputs)) {
        const errText = (res.stderr || res.stdout || res.spawnError || '').trim();
        const isSyntax = /SyntaxError|IndentationError/i.test(errText);
        return {
          passed: false,
          category: isSyntax ? 'compile_error' : 'test_failed',
          summary: isSyntax ? 'Python found a syntax mistake to fix first.' : 'Could not run your Python function.',
          checks: [
            {
              name: 'python_load',
              passed: false,
              sent: `Load ${effectiveEntry}`,
              expected: `Valid function ${fnName}`,
              actual: errText.slice(0, 600) || `Exit code ${res.status}`,
            },
          ],
          metrics: {},
          logs: errText,
          exitCode: 1,
          executionTimeMs: Date.now() - startedAt,
        };
      }
      rawOutputs = parsed.outputs;
      userConsole = String(parsed.console || '').trim();
      harnessLogs = res.stderr.trim();
    } else if (lang === 'javascript' || lang === 'typescript') {
      const userSrc = runnableFiles[effectiveEntry] || '';
      const declaredFns = Array.from(
        userSrc.matchAll(/(?:function\s+([A-Za-z_$][\w$]*)|(?:var|let|const|exports\.)\s*([A-Za-z_$][\w$]*)\s*=)/g)
      )
        .map((m) => m[1] || m[2])
        .filter(Boolean);

      const runnerJs = `
const fs = require('fs');
const vm = require('vm');
const cases = JSON.parse(fs.readFileSync(0, 'utf8'));
const hint = ${JSON.stringify(fnName)};
const logs = [];
const fmt = (v) => (typeof v === 'string' ? v : JSON.stringify(v));
const fakeConsole = {
  log: (...a) => logs.push(a.map(fmt).join(' ')),
  info: (...a) => logs.push(a.map(fmt).join(' ')),
  warn: (...a) => logs.push('warn: ' + a.map(fmt).join(' ')),
  error: (...a) => logs.push('error: ' + a.map(fmt).join(' ')),
};
const sandboxModule = { exports: {} };
const ctx = vm.createContext({
  module: sandboxModule,
  exports: sandboxModule.exports,
  console: fakeConsole,
  Math, Number, String, Boolean, Array, Object, JSON, Map, Set, Date, RegExp, Error, TypeError, RangeError, parseInt, parseFloat, isNaN, isFinite,
});

try {
  vm.runInContext(${JSON.stringify(userSrc)}, ctx, { filename: ${JSON.stringify(effectiveEntry)}, timeout: 3000 });
} catch (err) {
  console.log('FORGE_EVAL_JSON=' + JSON.stringify({ compileError: String(err && err.stack ? err.message : err), console: logs.join('\\n') }));
  process.exit(0);
}

const resolveCtxFn = (name) => {
  if (!name || !/^[A-Za-z_$][\\w$]*$/.test(name)) return null;
  if (typeof ctx[name] === 'function') return ctx[name];
  try {
    const found = vm.runInContext('typeof ' + name + ' === "function" ? ' + name + ' : null', ctx, { timeout: 250 });
    return typeof found === 'function' ? found : null;
  } catch {
    return null;
  }
};

let targetFn = null;
const exp = sandboxModule.exports;
const solCtor = typeof ctx.Solution === 'function' ? ctx.Solution : resolveCtxFn('Solution');
if (hint && exp && typeof exp[hint] === 'function') targetFn = exp[hint].bind(exp);
else if (hint && resolveCtxFn(hint)) targetFn = resolveCtxFn(hint);
else if (solCtor) {
  const sol = new solCtor();
  const ms = Object.getOwnPropertyNames(Object.getPrototypeOf(sol)).filter((m) => m !== 'constructor' && typeof sol[m] === 'function');
  if (ms.length) targetFn = sol[ms.includes(hint) ? hint : ms[0]].bind(sol);
} else {
  const names = ${JSON.stringify([fnName, ...declaredFns.reverse()].filter(Boolean))};
  for (const n of names) {
    const fn = resolveCtxFn(n);
    if (fn) { targetFn = fn; break; }
  }
}

const outputs = cases.map((c) => {
  try {
    if (c.call_expr) {
      const r = vm.runInContext(c.call_expr, ctx, { timeout: 2000 });
      return { ok: true, value: typeof r === 'string' ? r : (r === undefined ? 'undefined' : JSON.stringify(r)) };
    }
    if (!targetFn) return { ok: false, error: 'Could not find function ' + hint };
    const r = targetFn(...(c.args || []));
    return { ok: true, value: typeof r === 'string' ? r : (r === undefined ? 'undefined' : JSON.stringify(r)) };
  } catch (e) {
    return { ok: false, error: String(e && e.message ? e.message : e) };
  }
});
console.log('FORGE_EVAL_JSON=' + JSON.stringify({ outputs, console: logs.join('\\n') }));
`;
      let res: RunResult;
      if (backend === 'judge0') {
        res = await runJudge0Source(
          env.JUDGE0_JS_LANGUAGE_ID,
          withSideFiles('javascript', runnerJs, runnableFiles, effectiveEntry),
          casesStdin
        );
      } else {
        await fs.writeFile(path.join(tmpDir, '__forge_eval.cjs'), runnerJs, 'utf8');
        res = await runLocalSandboxCmd(process.execPath, ['__forge_eval.cjs'], tmpDir, timeoutMs, casesStdin);
      }
      const parsed = parseJsonMarker(res.stdout, 'FORGE_EVAL_JSON=');
      if (parsed?.compileError) {
        return {
          passed: false,
          category: 'compile_error',
          summary: 'Oops — check your JavaScript syntax before running again.',
          checks: [
            {
              name: 'js_syntax',
              passed: false,
              sent: `Load ${effectiveEntry}`,
              expected: `Valid ${lang} syntax`,
              actual: String(parsed.compileError),
            },
          ],
          metrics: {},
          logs: String(parsed.compileError),
          exitCode: 1,
          executionTimeMs: Date.now() - startedAt,
        };
      }
      if (!parsed || !Array.isArray(parsed.outputs)) {
        return {
          passed: false,
          category: res.timedOut ? 'timed_out' : 'platform_error',
          summary: res.timedOut ? 'Execution timed out.' : 'Could not evaluate challenge cases.',
          checks: [],
          metrics: {},
          logs: `${res.stdout}\n${res.stderr}`.trim(),
          exitCode: 1,
          executionTimeMs: Date.now() - startedAt,
        };
      }
      rawOutputs = parsed.outputs;
      userConsole = String(parsed.console || '').trim();
      harnessLogs = res.stderr.trim();
    } else if (lang === 'java') {
      const userJavaSrc = stripMainJavaClassPublic(runnableFiles[effectiveEntry] || '');
      const hasSolClass = /\bclass\s+Solution\b/.test(userJavaSrc);
      const classMatch = userJavaSrc.match(/\bclass\s+([A-Za-z_]\w*)/);
      const targetClass = hasSolClass ? 'Solution' : classMatch?.[1] || 'Solution';

      const javaDriver = `
import java.util.*;
import java.lang.reflect.*;

${userJavaSrc}

public class __ForgeEval {
    static String fmt(Object r) {
        if (r == null) return "null";
        if (r instanceof int[]) return Arrays.toString((int[]) r);
        if (r instanceof long[]) return Arrays.toString((long[]) r);
        if (r instanceof double[]) return Arrays.toString((double[]) r);
        if (r instanceof boolean[]) return Arrays.toString((boolean[]) r);
        if (r instanceof String[]) return Arrays.toString((String[]) r);
        return String.valueOf(r);
    }
    static Object parseArg(String s, Class<?> type) {
        s = s.trim();
        if (type == int.class || type == Integer.class) return (int) Double.parseDouble(s);
        if (type == long.class || type == Long.class) return (long) Double.parseDouble(s);
        if (type == double.class || type == Double.class) return Double.parseDouble(s);
        if (type == boolean.class || type == Boolean.class) return Boolean.parseBoolean(s);
        if (type == String.class) {
            if (s.startsWith("\\"") && s.endsWith("\\"") && s.length() >= 2) {
                return s.substring(1, s.length() - 1).replace("\\\\\\"", "\\"");
            }
            return s;
        }
        if (type == int[].class) {
            String inner = s.replaceAll("^[\\\\[]|[\\\\]]$", "").trim();
            if (inner.isEmpty()) return new int[0];
            String[] ps = inner.split(",");
            int[] arr = new int[ps.length];
            for (int i = 0; i < ps.length; i++) arr[i] = (int) Double.parseDouble(ps[i].trim());
            return arr;
        }
        if (type == String[].class) {
            String inner = s.replaceAll("^[\\\\[]|[\\\\]]$", "").trim();
            if (inner.isEmpty()) return new String[0];
            return Arrays.stream(inner.split(",")).map(x -> x.trim().replaceAll("^\\"|\\"$", "")).toArray(String[]::new);
        }
        return s;
    }
    public static void main(String[] args) throws Exception {
        ${targetClass} instance = new ${targetClass}();
        Method target = null;
        String hint = ${JSON.stringify(fnName)};
        for (Method m : ${targetClass}.class.getDeclaredMethods()) {
            if (!m.getName().equals("main") && Modifier.isPublic(m.getModifiers())) {
                if (hint.isEmpty() || m.getName().equals(hint)) { target = m; break; }
            }
        }
        Scanner sc = new Scanner(System.in, "UTF-8");
        int idx = 0;
        while (sc.hasNextLine()) {
            String line = sc.nextLine();
            if (line.equals("__END__")) break;
            if (target == null) {
                System.out.println("FORGE_CASE=" + idx + "|ERR|Could not find public method " + hint);
                idx++;
                continue;
            }
            try {
                Class<?>[] pTypes = target.getParameterTypes();
                Object[] invokeArgs = new Object[pTypes.length];
                String[] rawArgs = line.isEmpty() ? new String[0] : line.split("\\t", -1);
                for (int i = 0; i < pTypes.length && i < rawArgs.length; i++) {
                    invokeArgs[i] = parseArg(rawArgs[i], pTypes[i]);
                }
                Object out = Modifier.isStatic(target.getModifiers()) ? target.invoke(null, invokeArgs) : target.invoke(instance, invokeArgs);
                System.out.println("FORGE_CASE=" + idx + "|OK|" + fmt(out).replace("\\n", " "));
            } catch (InvocationTargetException ite) {
                Throwable cause = ite.getTargetException();
                System.out.println("FORGE_CASE=" + idx + "|ERR|" + String.valueOf(cause != null ? cause.getMessage() : ite).replace("\\n", " "));
            } catch (Throwable ex) {
                System.out.println("FORGE_CASE=" + idx + "|ERR|" + String.valueOf(ex.getMessage()).replace("\\n", " "));
            }
            idx++;
        }
    }
}
`;
      const stdinLines = cases
        .map((c) => (c.args || []).map((a) => JSON.stringify(a)).join('\t'))
        .concat(['__END__'])
        .join('\n');
      let comp: RunResult;
      let run: RunResult;
      if (backend === 'judge0') {
        run = await runJudge0Source(
          env.JUDGE0_JAVA_LANGUAGE_ID,
          prepareForJudge0(javaDriver.replace('public class __ForgeEval', 'class __ForgeEval')),
          stdinLines
        );
        comp = run.compileFailed ? run : { ...run, status: 0 };
      } else {
        await fs.writeFile(path.join(tmpDir, '__ForgeEval.java'), javaDriver, 'utf8');
        comp = await runLocalSandboxCmd('javac', ['-J-Xmx256m', '-encoding', 'UTF-8', '__ForgeEval.java'], tmpDir, timeoutMs);
        run = comp;
      }
      if (comp.status !== 0) {
        return {
          passed: false,
          category: 'compile_error',
          summary: 'Java found a type or syntax clue to fix before running tests.',
          checks: [
            {
              name: 'java_compile',
              passed: false,
              sent: `Compile ${effectiveEntry}`,
              expected: 'Clean javac build',
              actual: (comp.stderr || comp.stdout).slice(0, 600),
            },
          ],
          metrics: {},
          logs: comp.stderr || comp.stdout,
          exitCode: comp.status,
          executionTimeMs: Date.now() - startedAt,
        };
      }

      if (backend === 'local') {
        run = await runLocalSandboxCmd('java', ['-Xmx256m', '__ForgeEval'], tmpDir, timeoutMs, stdinLines);
      }
      if (run.timedOut) {
        return {
          passed: false,
          category: 'timed_out',
          summary: 'Java execution timed out — check loops.',
          checks: [],
          metrics: {},
          logs: `${run.stdout}\n${run.stderr}`.trim(),
          exitCode: 124,
          executionTimeMs: Date.now() - startedAt,
        };
      }
      const userLines: string[] = [];
      const caseMap = new Map<number, { ok: boolean; value?: string; error?: string }>();
      for (const ln of run.stdout.split(/\r?\n/)) {
        const m = ln.match(/^FORGE_CASE=(\d+)\|(OK|ERR)\|(.*)$/);
        if (m) {
          caseMap.set(Number(m[1]), m[2] === 'OK' ? { ok: true, value: m[3] } : { ok: false, error: m[3] });
        } else if (ln.trim()) {
          userLines.push(ln);
        }
      }
      rawOutputs = cases.map((_, i) => caseMap.get(i) || { ok: false, error: 'Test case did not produce output' });
      userConsole = userLines.join('\n');
      harnessLogs = run.stderr.trim();
    } else {
      // Go function_tests using go test inside package of entry file
      const goUser = cleanFiles[effectiveEntry] || '';
      const pkgMatch = goUser.match(/^\s*package\s+([A-Za-z_]\w*)/m);
      const pkgName = pkgMatch?.[1] || 'main';
      if (!cleanFiles['go.mod']) {
        await fs.writeFile(path.join(tmpDir, 'go.mod'), 'module forgechallenge\n\ngo 1.21\n', 'utf8');
      }

      const inferredSliceTypes = new Map<number, string>();
      for (const tc of cases) {
        (tc.args || []).forEach((arg, argIdx) => {
          if (Array.isArray(arg) && arg.length > 0 && !inferredSliceTypes.has(argIdx)) {
            if (typeof arg[0] === 'string') inferredSliceTypes.set(argIdx, '[]string');
            else if (typeof arg[0] === 'boolean') inferredSliceTypes.set(argIdx, '[]bool');
            else if (typeof arg[0] === 'number' && !Number.isInteger(arg[0])) inferredSliceTypes.set(argIdx, '[]float64');
            else if (typeof arg[0] === 'number') inferredSliceTypes.set(argIdx, '[]int');
          }
        });
      }
      if (fnName) {
        const sigMatch = goUser.match(new RegExp(`func\\s+${fnName}\\s*(?:\\[[^\\]]*\\])?\\s*\\(([^)]*)\\)`));
        if (sigMatch?.[1]) {
          sigMatch[1].split(',').forEach((seg, argIdx) => {
            if (!inferredSliceTypes.has(argIdx)) {
              const sliceTypeMatch = seg.match(/\[\](?:string|int|float64|bool)\b/);
              if (sliceTypeMatch) inferredSliceTypes.set(argIdx, sliceTypeMatch[0]);
            }
          });
        }
      }

      const testBlocks = cases
        .map((c, idx) => {
          const expr = c.call_expr
            ? c.call_expr
            : `${fnName}(${(c.args || []).map((a, aIdx) => goLiteral(a, inferredSliceTypes.get(aIdx) || '[]int')).join(', ')})`;
          return `\t{\n\t\tgot := ${expr}\n\t\tfmt.Printf("FORGE_CASE=${idx}|OK|%v\\n", forgeFormatVal(got))\n\t}`;
        })
        .join('\n');

      const goTestSrc = `package ${pkgName}

import (
\t"encoding/json"
\t"fmt"
\t"testing"
)

func forgeFormatVal(v any) string {
\tswitch x := v.(type) {
\tcase string:
\t\treturn x
\tdefault:
\t\tb, err := json.Marshal(x)
\t\tif err != nil {
\t\t\treturn fmt.Sprintf("%v", v)
\t\t}
\t\treturn string(b)
\t}
}

func TestForgeSuite(t *testing.T) {
${testBlocks}
}
`;
      await fs.writeFile(path.join(tmpDir, 'forge_runner_test.go'), goTestSrc, 'utf8');
      const goCache = path.join(os.tmpdir(), 'bh-go-cache');
      const goPath = path.join(os.tmpdir(), 'bh-gopath');
      await fs.mkdir(goCache, { recursive: true }).catch(() => {});
      const res = await runLocalSandboxCmd(
        'go',
        ['test', '-v', '-run', 'TestForgeSuite', '.'],
        tmpDir,
        Math.max(timeoutMs, 20000),
        '',
        { GOCACHE: goCache, GOPATH: goPath, GO111MODULE: 'on' }
      );

      const caseMap = new Map<number, { ok: boolean; value?: string; error?: string }>();
      const userLines: string[] = [];
      for (const ln of res.stdout.split(/\r?\n/)) {
        const m = ln.match(/^FORGE_CASE=(\d+)\|(OK|ERR)\|(.*)$/);
        if (m) {
          caseMap.set(Number(m[1]), m[2] === 'OK' ? { ok: true, value: m[3] } : { ok: false, error: m[3] });
        } else if (ln.trim() && !ln.startsWith('=== RUN') && !ln.startsWith('--- PASS') && !ln.startsWith('PASS') && !ln.startsWith('ok ')) {
          userLines.push(ln);
        }
      }

      if (caseMap.size === 0 && res.status !== 0) {
        return {
          passed: false,
          category: res.timedOut ? 'timed_out' : 'compile_error',
          summary: res.timedOut ? 'Go execution timed out.' : 'Go found a compile clue to fix first.',
          checks: [
            {
              name: 'go_compile',
              passed: false,
              sent: `go test ${effectiveEntry}`,
              expected: `Valid Go function ${fnName}`,
              actual: (res.stderr || res.stdout).slice(0, 600),
            },
          ],
          metrics: {},
          logs: `${res.stdout}\n${res.stderr}`.trim(),
          exitCode: res.status,
          executionTimeMs: Date.now() - startedAt,
        };
      }

      rawOutputs = cases.map((_, i) => caseMap.get(i) || { ok: false, error: 'Test case failed to execute' });
      userConsole = userLines.join('\n');
      harnessLogs = res.stderr.trim();
    }

    const checks: SandboxCheckResult[] = cases.map((c, idx) => {
      const item = rawOutputs[idx] || { ok: false, error: 'No result' };
      const isHidden = idx >= visibleCount;
      if (!item.ok) {
        return {
          name: c.name,
          passed: false,
          sent: isHidden ? 'Hidden edge test' : c.sent,
          expected: isHidden ? 'Match rules cleanly' : c.expected,
          actual: isHidden ? 'Raised an error on a hidden edge case — double check edge inputs!' : `Error: ${item.error}`,
        };
      }
      const actualVal = String(item.value ?? '');
      const ok = compareOutputs(actualVal, c.expected, 'exact');
      return {
        name: c.name,
        passed: ok,
        sent: isHidden ? 'Hidden edge test' : c.sent,
        expected: isHidden ? 'Match rules cleanly' : c.expected,
        actual: isHidden ? (ok ? 'Passed' : 'Did not match edge case — check your hints!') : actualVal,
      };
    });

    const passedCount = checks.filter((c) => c.passed).length;
    const allPassed = checks.length > 0 && passedCount === checks.length;
    const checkSummary = checks
      .map((c) => `${c.passed ? 'PASS' : 'FAIL'} ${c.name} — sent: ${c.sent} | expected: ${c.expected} | actual: ${c.actual}`)
      .join('\n');

    return {
      passed: allPassed,
      category: allPassed ? 'passed' : 'test_failed',
      summary: allPassed
        ? `Awesome! All ${checks.length} tests passed!`
        : `${passedCount} of ${checks.length} tests passed — inspect Sent / Expected / Actual below.`,
      checks,
      metrics: { passedCount, totalChecks: checks.length, durationMs: Date.now() - startedAt },
      logs: [userConsole ? `Console Output:\n${userConsole}` : '', checkSummary, harnessLogs].filter(Boolean).join('\n\n'),
      exitCode: allPassed ? 0 : 1,
      executionTimeMs: Date.now() - startedAt,
    };
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}
