import { createHash } from 'crypto';
import rateLimit, { ipKeyGenerator, Options } from 'express-rate-limit';
import RedisStore from 'rate-limit-redis';
import redis from '../config/redis';
import { env } from '../config/env';
import logger from '../config/logger';

type RateLimitConfig = Partial<Options> & {
  keyPrefix: string;
};

const STORE_WARN_INTERVAL_MS = 30_000;
const REDIS_COMMAND_TIMEOUT_MS = 500;
let lastStoreWarnAt = 0;

function warnStoreError(prefix: string, err: unknown) {
  const now = Date.now();
  if (now - lastStoreWarnAt >= STORE_WARN_INTERVAL_MS) {
    lastStoreWarnAt = now;
    const message = err instanceof Error ? err.message : String(err);
    logger.warn('Rate limit Redis store unavailable; failing open for this request', { prefix, error: message });
  }
}

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  // Attach a no-op catch so a late rejection after timeout does not trigger unhandledRejection.
  promise.catch(() => {});
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
    if (typeof timer.unref === 'function') timer.unref();
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

const store = (prefix: string) => {
  return new RedisStore({
    prefix: `${env.RATE_LIMIT_REDIS_PREFIX}${prefix}:`,
    sendCommand: async (...args: string[]) => {
      try {
        // rate-limit-redis loads Lua scripts eagerly during module import before
        // ioredis finishes its initial handshake; coalesce waiting across all limiters
        // so we attach at most one listener pair (avoiding MaxListenersExceededWarning).
        const r = redis as any;
        if (args[0] === 'SCRIPT' && (r.status === 'wait' || r.status === 'connecting') && typeof r.once === 'function') {
          await waitForRedisConnectOnce(r);
        }
        // config/redis.ts sets maxRetriesPerRequest: null for BullMQ, so bound wait here.
        const command = Promise.resolve((redis as any).call(...args));
        return await withTimeout(command, REDIS_COMMAND_TIMEOUT_MS, 'Redis rate-limit command');
      } catch (err) {
        warnStoreError(prefix, err);
        throw err;
      }
    },
  });
};

let redisConnectWait: Promise<void> | null = null;
function waitForRedisConnectOnce(r: any): Promise<void> {
  if (r.status !== 'wait' && r.status !== 'connecting') return Promise.resolve();
  if (!redisConnectWait) {
    redisConnectWait = new Promise<void>((resolve) => {
      const done = () => {
        clearTimeout(waitTimer);
        r.off?.('ready', done);
        r.off?.('error', done);
        r.off?.('close', done);
        redisConnectWait = null;
        resolve();
      };
      const waitTimer = setTimeout(done, Math.min(env.REDIS_CONNECT_TIMEOUT_MS, 1_000));
      waitTimer.unref?.();
      r.once('ready', done);
      r.once('error', done);
      r.once('close', done);
    });
  }
  return redisConnectWait;
}

const userOrIpKey = (scope: string) => (req: any) => {
  const userId = req.user?.id;
  if (userId) return `${scope}:user:${userId}`;
  return `${scope}:ip:${ipKeyGenerator(req.ip || '127.0.0.1')}`;
};

const createLimiter = ({ keyPrefix, ...options }: RateLimitConfig) => {
  const redisStore = store(keyPrefix);
  // rate-limit-redis initiates eager SCRIPT LOAD promises in its constructor without
  // catching rejections; attach no-op handlers so offline/timeout loads cannot fire unhandledRejection.
  Promise.resolve((redisStore as any).incrementScriptSha).catch(() => {});
  Promise.resolve((redisStore as any).getScriptSha).catch(() => {});
  return rateLimit({
    standardHeaders: true,
    legacyHeaders: false,
    passOnStoreError: true,
    store: redisStore,
    message: {
      success: false,
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many requests. Try again later.',
      },
    },
    ...options,
  });
};

/**
 * Sign-in/sign-up attempts are counted per account (email) per IP, not per IP alone:
 * a college lab or hostel shares one public IP, and a per-IP limit of 10 would lock
 * the whole class out at exam time. The email is hashed so Redis never holds it.
 */
const authKey = (req: any) => {
  const userId = req.user?.id;
  if (userId) return `auth:user:${userId}`;
  const ip = ipKeyGenerator(req.ip || '127.0.0.1');
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  if (!email) return `auth:ip:${ip}`;
  return `auth:ip:${ip}:acct:${createHash('sha256').update(email).digest('hex').slice(0, 24)}`;
};

export const authRateLimit = createLimiter({
  keyPrefix: 'auth',
  windowMs: 15 * 60 * 1000,
  max: 10, // 10 attempts per 15 minutes per account and IP (or per signed-in user)
  keyGenerator: authKey,
});

/** A ceiling per IP across all accounts, against password spraying; high enough for a full lab. */
export const authIpCeiling = createLimiter({
  keyPrefix: 'auth-ip',
  windowMs: 15 * 60 * 1000,
  max: 300,
  keyGenerator: (req: any) => `auth-ip:${ipKeyGenerator(req.ip || '127.0.0.1')}`,
});

export const otpRateLimit = createLimiter({
  keyPrefix: 'otp',
  windowMs: 15 * 60 * 1000,
  max: 5,
  keyGenerator: userOrIpKey('otp'),
});

export const writeRateLimit = createLimiter({
  keyPrefix: 'write',
  windowMs: 60 * 1000,
  max: 60,
  keyGenerator: userOrIpKey('write'),
});

export const submissionRateLimit = createLimiter({
  keyPrefix: 'submission',
  windowMs: 60 * 60 * 1000,
  max: 30,
  keyGenerator: userOrIpKey('submission'),
});

export const aiRateLimit = createLimiter({
  keyPrefix: 'ai',
  windowMs: 60 * 60 * 1000,
  max: 30,
  keyGenerator: userOrIpKey('ai'),
});

export const webhookRateLimit = createLimiter({
  keyPrefix: 'webhook',
  windowMs: 60 * 1000,
  max: 120,
  keyGenerator: userOrIpKey('webhook'),
});

/**
 * A flood ceiling per IP across the whole API. High on purpose: a college lab sends
 * every student's requests from one public IP (60 students × ~30 requests a minute).
 * Health checks, the status the apps poll and payment/GitHub webhooks are not counted.
 */
export const apiIpCeiling = createLimiter({
  keyPrefix: 'api-ip',
  windowMs: 60 * 1000,
  max: 3000,
  keyGenerator: (req: any) => `api-ip:${ipKeyGenerator(req.ip || '127.0.0.1')}`,
  skip: (req: any) => /^\/api\/(health$|system\/status$|(v2\/)?payments\/webhook$|whatsapp\/webhook$|v1\/(apprenticeship|build)\/webhooks\/)/.test(req.originalUrl.split('?')[0]),
});

/** Page-view/event tracking takes anonymous writes: per IP, generous for real browsing. */
export const analyticsRateLimit = createLimiter({
  keyPrefix: 'analytics',
  windowMs: 60 * 1000,
  max: 120,
  keyGenerator: (req: any) => `analytics:${ipKeyGenerator(req.ip || '127.0.0.1')}`,
});
