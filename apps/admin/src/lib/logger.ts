type LogLevel = 'info' | 'warn' | 'error' | 'debug';

const SENSITIVE_KEY_RE =
  /(password|ownerPassword|newPassword|token|refresh_token|access_token|secret|authorization|apikey|service_role)/i;

function sanitizeValue(value: unknown, depth = 0): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') {
    return value.replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [REDACTED]');
  }
  if (typeof value !== 'object') return value;
  if (value instanceof Error) return { name: value.name, message: value.message };
  if (depth >= 6) return '[Truncated]';
  if (Array.isArray(value)) return value.map((item) => sanitizeValue(item, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    out[k] = SENSITIVE_KEY_RE.test(k) ? '[REDACTED]' : sanitizeValue(v, depth + 1);
  }
  return out;
}

class AdminLogger {
  private isDev = import.meta.env.DEV;

  private format(level: LogLevel, message: string, ...args: unknown[]) {
    const ts = new Date().toISOString();
    return [`[${ts}] [ADMIN] [${level.toUpperCase()}] ${message}`, ...args.map((a) => sanitizeValue(a))];
  }

  info(message: string, ...args: unknown[]) {
    if (this.isDev) console.log(...this.format('info', message, ...args));
  }

  warn(message: string, ...args: unknown[]) {
    if (this.isDev) console.warn(...this.format('warn', message, ...args));
  }

  error(message: string, ...args: unknown[]) {
    console.error(...this.format('error', message, ...args));
  }

  debug(message: string, ...args: unknown[]) {
    if (this.isDev) console.debug(...this.format('debug', message, ...args));
  }
}

export const logger = new AdminLogger();
