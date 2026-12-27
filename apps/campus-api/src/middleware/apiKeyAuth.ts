// Scoped organization API key authentication middleware (X-API-Key header).
// Keys are created in campus.org_api_keys as SHA-256 hashes (fc_live_...).
// Never stores or logs raw keys; updates last_used_at asynchronously on hit.

import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { asSystem } from '../db';
import { HttpError } from '../errors';

export interface ApiKeyContext {
  id: string;
  orgId: string;
  name: string;
  scopes: string[];
}

export interface ApiKeyRequest extends Request {
  apiKey?: ApiKeyContext;
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function timingSafeHexEqual(a: string, b: string): boolean {
  if (!/^[a-f0-9]{64}$/i.test(a) || !/^[a-f0-9]{64}$/i.test(b)) return false;
  return crypto.timingSafeEqual(Buffer.from(a.toLowerCase(), 'hex'), Buffer.from(b.toLowerCase(), 'hex'));
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function verifyOrgApiKey(rawKey: string, expectedOrgId?: string): Promise<ApiKeyContext | null> {
  const trimmed = rawKey.trim();
  if (!trimmed.startsWith('fc_live_') || trimmed.length < 24 || trimmed.length > 160) return null;
  if (expectedOrgId && !UUID_RE.test(expectedOrgId)) return null;
  const prefix = trimmed.slice(0, 14);
  const hash = sha256Hex(trimmed);

  const candidates = await asSystem(async (db) => (await db.query<{
    id: string; org_id: string; name: string; key_hash: string; scopes: string[];
    expires_at: string | null; revoked_at: string | null;
  }>(
    `select id, org_id, name, key_hash, scopes, expires_at, revoked_at
       from campus.org_api_keys
      where key_prefix = $1
        and ($2::uuid is null or org_id = $2)`,
    [prefix, expectedOrgId ?? null]
  )).rows);

  const match = candidates.find((c) => timingSafeHexEqual(c.key_hash, hash));
  if (!match) return null;
  if (match.revoked_at) return null;
  if (match.expires_at && new Date(match.expires_at).getTime() <= Date.now()) return null;

  void asSystem((db) =>
    db.query(`update campus.org_api_keys set last_used_at = now() where id = $1`, [match.id])
  ).catch(() => {});

  return { id: match.id, orgId: match.org_id, name: match.name, scopes: match.scopes };
}

export function requireApiKey(requiredScope?: string) {
  return async (req: Request, _res: Response, next: NextFunction) => {
    const raw = req.header('x-api-key');
    if (!raw) return next(new HttpError(401, 'Missing X-API-Key header.'));
    const orgId = typeof req.params.orgId === 'string' ? req.params.orgId : undefined;
    if (orgId && !UUID_RE.test(orgId)) return next(new HttpError(400, 'Invalid organization id.'));
    const ctx = await verifyOrgApiKey(raw, orgId);
    if (!ctx) return next(new HttpError(401, 'Invalid, expired, or revoked API key.'));
    if (requiredScope && !ctx.scopes.includes(requiredScope) && !ctx.scopes.includes('admin:all')) {
      return next(new HttpError(403, `API key lacks required scope "${requiredScope}".`));
    }
    (req as ApiKeyRequest).apiKey = ctx;
    next();
  };
}
