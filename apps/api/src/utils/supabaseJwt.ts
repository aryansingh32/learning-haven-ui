import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import logger from '../config/logger';

export type VerifiedSupabaseUser = {
  id: string;
  email?: string;
  role?: string;
  /** The verified token's claims (session_id, amr, app_metadata …). */
  claims?: Record<string, any>;
};

function jwtExpiryMs(token: string): number | null {
  try {
    const segment = token.split('.')[1];
    if (!segment) return null;
    const payload = JSON.parse(Buffer.from(segment, 'base64url').toString('utf8')) as { exp?: number };
    return typeof payload.exp === 'number' ? payload.exp * 1000 : null;
  } catch {
    return null;
  }
}

/** Verify a Supabase access token locally (JWKS ES256 or legacy HS256 secret). */
export function verifySupabaseAccessToken(token: string): VerifiedSupabaseUser | null {
  const expMs = jwtExpiryMs(token);
  if (expMs !== null && expMs < Date.now()) {
    return null;
  }

  const jwksRaw = process.env.SUPABASE_JWT_JWKS;
  const issuer = process.env.SUPABASE_JWT_ISSUER;
  const audience = process.env.SUPABASE_JWT_AUDIENCE;
  const verifyOpts: jwt.VerifyOptions = {
    ...(issuer ? { issuer } : {}),
    ...(audience ? { audience } : {}),
  };
  if (jwksRaw) {
    try {
      const headerSeg = token.split('.')[0];
      const header = headerSeg ? (JSON.parse(Buffer.from(headerSeg, 'base64url').toString('utf8')) as { kid?: string }) : {};
      const jwks = JSON.parse(jwksRaw) as { keys?: Array<Record<string, string>> };
      const jwk = (header.kid ? jwks.keys?.find((k) => k.kid === header.kid) : undefined) ?? (jwks.keys?.length === 1 ? jwks.keys[0] : undefined);
      if (jwk?.kty === 'EC' && jwk.x && jwk.y) {
        const publicKey = crypto.createPublicKey({
          key: {
            kty: 'EC',
            crv: jwk.crv || 'P-256',
            x: jwk.x,
            y: jwk.y,
          },
          format: 'jwk',
        });
        const decoded = jwt.verify(token, publicKey, { algorithms: ['ES256'], ...verifyOpts }) as {
          sub?: string;
          email?: string;
          role?: string;
        };
        if (decoded?.sub) {
          return { id: decoded.sub, email: decoded.email, role: decoded.role, claims: decoded as Record<string, any> };
        }
      }
    } catch (err) {
      logger.debug('SUPABASE_JWT_JWKS verification failed', err);
    }
  }

  const secret = process.env.SUPABASE_JWT_SECRET;
  if (secret) {
    try {
      const decoded = jwt.verify(token, secret, { algorithms: ['HS256'], ...verifyOpts }) as {
        sub?: string;
        email?: string;
        role?: string;
      };
      if (decoded?.sub) {
        return { id: decoded.sub, email: decoded.email, role: decoded.role, claims: decoded as Record<string, any> };
      }
    } catch (err) {
      logger.debug('SUPABASE_JWT_SECRET verification failed', err);
    }
  }

  return null;
}
