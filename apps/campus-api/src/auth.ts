import { NextFunction, Request, Response } from 'express';
import { createRemoteJWKSet, jwtVerify, JWTPayload } from 'jose';
import { pool } from './db';
import { env } from './env';
import { HttpError } from './errors';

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

const SESSION_TTL_SECONDS = Number(process.env.SUPABASE_ACCESS_TOKEN_TTL_SECONDS) || 3600;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const IGNORABLE_PG_CODES = new Set(['42P01', '42703', '42501']); // missing table/column or no grant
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

function sessionIdOf(payload: JWTPayload): string | null {
  const raw = typeof payload.session_id === 'string' ? payload.session_id.trim() : null;
  return raw && UUID_RE.test(raw) ? raw.toLowerCase() : null;
}

/**
 * Checks whether a session_id claim has been revoked:
 *   1. In-process revoked cache (TTL matching Supabase access token lifetime, same as apps/api sessionGuard.ts).
 *   2. public.user_sessions (revoked_at IS NOT NULL), if present.
 *   3. auth.sessions (missing or expired row in Supabase Auth), if present.
 * Tokens without a session_id claim return false so legacy/unit tokens continue working.
 */
export async function isSessionRevoked(sessionId: string | null | undefined, userId?: string): Promise<boolean> {
  if (!sessionId) return false;
  const sid = sessionId.toLowerCase();
  const cachedUntil = revokedSessions.get(sid);
  if (cachedUntil && cachedUntil > Date.now()) return true;

  try {
    const { rows } = await pool.query<{ revoked_at: string | null }>(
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
  if (!token) return next(new HttpError(401, 'Sign in to continue.'));
  let payload: JWTPayload;
  try {
    payload = await verifyAccessToken(token);
  } catch {
    return next(new HttpError(401, 'Your session has expired. Sign in again.'));
  }

  const sessionId = sessionIdOf(payload);
  if (sessionId) {
    try {
      if (await isSessionRevoked(sessionId, payload.sub!)) {
        return next(new HttpError(401, 'Your session has been signed out. Sign in again.'));
      }
    } catch {
      return next(new HttpError(503, 'Could not verify your session. Please try again.'));
    }
  }

  (req as unknown as AuthedRequest).userId = payload.sub!;
  (req as unknown as AuthedRequest).sessionId = sessionId;
  next();
}
