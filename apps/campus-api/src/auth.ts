import { NextFunction, Request, Response } from 'express';
import { createRemoteJWKSet, jwtVerify, JWTPayload } from 'jose';
import { pool } from './db';
import { env } from './env';
import { HttpError } from './errors';
import { campusRequestContext, logger } from './logger';

export interface AuthedRequest extends Request {
  userId: string;
  sessionId?: string | null;
}

/** The verified user id that requireUser attached to this request. */
export function userOf(req: Request): string {
  return (req as unknown as AuthedRequest).userId;
}

const issuer = `${env.SUPABASE_URL.replace(/\/+$/, '')}/auth/v1`;
const jwks = createRemoteJWKSet(new URL(`${issuer}/.well-known/jwks.json`));
const hsSecret = env.SUPABASE_JWT_SECRET ? new TextEncoder().encode(env.SUPABASE_JWT_SECRET) : null;

const SESSION_TTL_SECONDS = Math.max(1, Number(process.env.SUPABASE_ACCESS_TOKEN_TTL_SECONDS) || 3600);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const IGNORABLE_PG_CODES = new Set(['42P01', '42703', '3F000']); // missing table/column/schema only; permission errors (42501) fail closed
const revokedSessions = new Map<string, number>();

function rememberRevoked(id: string): void {
  const until = Date.now() + SESSION_TTL_SECONDS * 1000;
  revokedSessions.set(id, until);
  if (revokedSessions.size > 50_000) {
    const now = Date.now();
    for (const [sid, exp] of revokedSessions) {
      if (exp < now) revokedSessions.delete(sid);
    }
  }
}

export function markSessionsRevoked(ids: string[]): void {
  for (const id of ids) {
    if (typeof id === 'string' && UUID_RE.test(id)) rememberRevoked(id.toLowerCase());
  }
}

export function forgetSessionCache(): void {
  revokedSessions.clear();
}

function parseSessionIdClaim(payload: JWTPayload): { ok: true; sessionId: string | null } | { ok: false } {
  if (payload.session_id === undefined || payload.session_id === null) {
    return { ok: true, sessionId: null };
  }
  if (typeof payload.session_id !== 'string') return { ok: false };
  const trimmed = payload.session_id.trim();
  if (!UUID_RE.test(trimmed)) return { ok: false };
  return { ok: true, sessionId: trimmed.toLowerCase() };
}

/**
 * Checks whether a session_id claim has been revoked:
 *   1. Non-empty malformed session_id fails closed (returns true).
 *   2. In-process revoked cache (TTL matching Supabase access token lifetime, same as apps/api sessionGuard.ts).
 *   3. public.user_sessions (revoked_at IS NOT NULL), scoped to user_id when supplied, if table/column exist.
 *   4. auth.sessions (missing, wrong user_id, or expired row in Supabase Auth), if table/schema exist.
 * Permission errors (42501) and other DB errors propagate so requireUser fails closed with 503.
 * Tokens without a session_id claim return false so legacy/unit tokens continue working.
 */
export async function isSessionRevoked(sessionId: string | null | undefined, userId?: string): Promise<boolean> {
  if (sessionId === null || sessionId === undefined) return false;
  if (typeof sessionId !== 'string') return true;
  const trimmed = sessionId.trim();
  if (trimmed === '') return false;
  if (!UUID_RE.test(trimmed)) return true;
  const sid = trimmed.toLowerCase();
  const cachedUntil = revokedSessions.get(sid);
  if (cachedUntil && cachedUntil > Date.now()) return true;

  try {
    const { rows } = userId
      ? await pool.query<{ revoked_at: string | null }>(
          `select revoked_at from public.user_sessions where id = $1 and user_id = $2`,
          [sid, userId]
        )
      : await pool.query<{ revoked_at: string | null }>(
          `select revoked_at from public.user_sessions where id = $1`,
          [sid]
        );
    if (rows[0]?.revoked_at) {
      rememberRevoked(sid);
      return true;
    }
  } catch (err) {
    if (!IGNORABLE_PG_CODES.has((err as { code?: string })?.code ?? '')) throw err;
  }

  try {
    const { rowCount } = userId
      ? await pool.query(
          `select 1 from auth.sessions where id = $1 and user_id = $2 and (not_after is null or not_after > now())`,
          [sid, userId]
        )
      : await pool.query(
          `select 1 from auth.sessions where id = $1 and (not_after is null or not_after > now())`,
          [sid]
        );
    if (rowCount === 0) {
      rememberRevoked(sid);
      return true;
    }
  } catch (err) {
    if (!IGNORABLE_PG_CODES.has((err as { code?: string })?.code ?? '')) throw err;
  }

  return false;
}

/** Verify a Supabase access token locally (ES256 via JWKS, or the legacy HS256 secret). */
export async function verifyAccessToken(token: string): Promise<JWTPayload> {
  const options = { issuer, audience: 'authenticated' };
  const alg = JSON.parse(Buffer.from(token.split('.')[0] ?? '', 'base64url').toString('utf8') || '{}').alg;
  const { payload } = alg === 'HS256' && hsSecret
    ? await jwtVerify(token, hsSecret, options)
    : await jwtVerify(token, jwks, options);
  if (!payload.sub) throw new Error('Token has no subject');
  return payload;
}

export async function requireUser(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) {
    logger.warn('Auth rejected: missing Authorization header');
    return next(new HttpError(401, 'Sign in to continue.'));
  }
  let payload: JWTPayload;
  try {
    payload = await verifyAccessToken(token);
  } catch (err) {
    logger.warn('Auth rejected: invalid or expired access token', {
      reason: err instanceof Error ? err.message : 'verification failed',
    });
    return next(new HttpError(401, 'Your session has expired. Sign in again.'));
  }

  const parsedSession = parseSessionIdClaim(payload);
  if (!parsedSession.ok) {
    logger.warn('Auth rejected: malformed session_id claim', { userId: payload.sub });
    return next(new HttpError(401, 'Your session is invalid. Sign in again.'));
  }
  const { sessionId } = parsedSession;
  if (sessionId) {
    try {
      if (await isSessionRevoked(sessionId, payload.sub!)) {
        logger.warn('Auth rejected: revoked session', { userId: payload.sub, sessionId });
        return next(new HttpError(401, 'Your session has been signed out. Sign in again.'));
      }
    } catch (err) {
      logger.error('Auth failed: session check error', {
        userId: payload.sub,
        error: err instanceof Error ? err.message : String(err),
      });
      return next(new HttpError(503, 'Could not verify your session. Please try again.'));
    }
  }

  (req as unknown as AuthedRequest).userId = payload.sub!;
  (req as unknown as AuthedRequest).sessionId = sessionId;
  const ctx = campusRequestContext.getStore();
  if (ctx) ctx.userId = payload.sub!;
  next();
}
