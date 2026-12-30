import { AsyncLocalStorage } from 'node:async_hooks';
import fs from 'node:fs';
import path from 'node:path';

export type CampusLogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface CampusRequestLogContext {
  requestId: string;
  userId?: string;
  orgId?: string;
}

export const campusRequestContext = new AsyncLocalStorage<CampusRequestLogContext>();

const REDACTED = '[REDACTED]';
const MAX_DEPTH = 12;
const SENSITIVE_KEY_RE =
  /(password|passwd|pwd|secret|token|apikey|authorization|privatekey|servicerole|signingkey|passphrase|cookie|databaseurl|connectionstring|dsn|refresh_token|access_token)/i;
const URL_USERINFO_RE = /\b(postgres(?:ql)?|rediss?|mongodb(?:\+srv)?|https?):\/\/[^\s:@/]+:[^\s@/]+@/gi;
const SECRET_VALUE_PATTERNS: Array<[RegExp, string]> = [
  [/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [REDACTED]'],
  [/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, REDACTED],
  [/\bsk-(?:proj-|ant-|or-v1-)?[A-Za-z0-9_-]{8,}\b/g, REDACTED],
  [/\bre_[A-Za-z0-9_-]{12,}\b/g, REDACTED],
];

export function redactLogString(value: string): string {
  let out = value.replace(URL_USERINFO_RE, '$1://[REDACTED]@');
  for (const [pattern, replacement] of SECRET_VALUE_PATTERNS) {
    out = out.replace(pattern, replacement);
  }
  return out;
}

export function redactLogMeta(value: unknown, depth = 0, seen = new WeakSet<object>()): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') return redactLogString(value);
  if (typeof value !== 'object') return value;
  if (value instanceof Date) return value.toISOString();
  if (value instanceof Error) {
    const code = (value as { code?: unknown }).code;
    return {
      name: value.name,
      message: redactLogString(value.message),
      ...(code ? { code } : {}),
      ...(value.stack ? { stack: redactLogString(value.stack) } : {}),
    };
  }
  if (Buffer.isBuffer(value)) return REDACTED;
  if (depth >= MAX_DEPTH) return '[Truncated]';
  if (seen.has(value)) return '[Circular]';
  seen.add(value);
  try {
    if (Array.isArray(value)) return value.map((item) => redactLogMeta(item, depth + 1, seen));
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_RE.test(k)) {
        out[k] = REDACTED;
      } else {
        out[k] = redactLogMeta(v, depth + 1, seen);
      }
    }
    return out;
  } finally {
    seen.delete(value);
  }
}

export function deriveCampusModule(urlPath: string): string {
  const clean = urlPath.split('?')[0];
  const orgMatch = /^\/campus\/v1\/orgs\/[^/]+\/([^/]+)/.exec(clean);
  if (orgMatch) return orgMatch[1];
  const v1Match = /^\/campus\/v1\/([^/]+)/.exec(clean);
  if (v1Match) return v1Match[1];
  if (clean.startsWith('/campus/internal')) return 'internal';
  if (clean === '/health' || clean === '/ready') return 'health';
  return 'core';
}

const LOG_DIR = path.resolve(process.cwd(), 'logs');
let ensuredLogDir = false;

function appendLogLine(level: CampusLogLevel, line: string) {
  if (process.env.NODE_ENV === 'test' || process.env.JEST_WORKER_ID) return;
  try {
    if (!ensuredLogDir) {
      fs.mkdirSync(LOG_DIR, { recursive: true });
      ensuredLogDir = true;
    }
    const day = new Date().toISOString().slice(0, 10);
    const combinedFile = path.join(LOG_DIR, `campus-combined-${day}.log`);
    void fs.promises.appendFile(combinedFile, line + '\n', 'utf8').catch(() => {});
    if (level === 'error') {
      const errorFile = path.join(LOG_DIR, `campus-error-${day}.log`);
      void fs.promises.appendFile(errorFile, line + '\n', 'utf8').catch(() => {});
    }
  } catch {
    // Logging must never crash request handling.
  }
}

function writeLog(level: CampusLogLevel, message: string, meta?: Record<string, unknown>) {
  const isTest = process.env.NODE_ENV === 'test' || Boolean(process.env.JEST_WORKER_ID);
  if (isTest && !process.env.CAMPUS_TEST_LOGS && level !== 'error') return;

  const ctx = campusRequestContext.getStore();
  const payload = redactLogMeta({
    service: 'forge-campus-api',
    level,
    timestamp: new Date().toISOString(),
    message,
    ...(ctx?.requestId ? { requestId: ctx.requestId } : {}),
    ...(ctx?.userId ? { userId: ctx.userId } : {}),
    ...(ctx?.orgId ? { orgId: ctx.orgId } : {}),
    ...(meta ?? {}),
  }) as Record<string, unknown>;

  const serialized = JSON.stringify(payload);
  if (level === 'error') console.error(`${level}: ${payload.message} ${serialized}`);
  else if (level === 'warn') console.warn(`${level}: ${payload.message} ${serialized}`);
  else if (level === 'debug') console.debug(`${level}: ${payload.message} ${serialized}`);
  else console.log(`${level}: ${payload.message} ${serialized}`);

  appendLogLine(level, serialized);
}

export const logger = {
  debug: (message: string, meta?: Record<string, unknown>) => writeLog('debug', message, meta),
  info: (message: string, meta?: Record<string, unknown>) => writeLog('info', message, meta),
  warn: (message: string, meta?: Record<string, unknown>) => writeLog('warn', message, meta),
  error: (message: string, meta?: Record<string, unknown>) => writeLog('error', message, meta),
};
