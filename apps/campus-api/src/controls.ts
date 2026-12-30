import { NextFunction, Request, Response } from 'express';
import { pool } from './db';
import { userOf } from './auth';
import { HttpError } from './errors';
import { logger } from './logger';
import { deviceIdOf, deviceInfoOf, getModuleDescriptor, ModuleId } from '@repo/assessment-core';
import type { ClientContext } from './services/attempts';

/**
 * Forge admin controls that also apply here: suspended accounts (users.is_banned),
 * global maintenance mode, and global + per-college module switches.
 */

const CACHE_MS = 15_000;
const bans = new Map<string, { banned: boolean; at: number }>();
let switches: { at: number; off: Set<string> } | null = null;
const orgModuleCache = new Map<string, { at: number; enabled: boolean; globalEnabled: boolean; orgOverride: boolean | null; limits: Record<string, unknown>; defaults: Record<string, unknown> }>();

export async function rejectSuspended(req: Request, _res: Response, next: NextFunction) {
  const id = userOf(req);
  try {
    let hit = bans.get(id);
    if (!hit || Date.now() - hit.at > CACHE_MS) {
      const { rows } = await pool.query<{ is_banned: boolean | null }>('select is_banned from public.users where id = $1', [id]);
      hit = { banned: rows[0]?.is_banned === true, at: Date.now() };
      if (bans.size > 50_000) bans.clear();
      bans.set(id, hit);
    }
    if (hit.banned) return next(new HttpError(403, 'This account is suspended. Contact support if you think this is a mistake.'));
  } catch {
    // never lock everyone out over a lookup
  }
  void recordDevice(id, clientOf(req), req.get('user-agent') ?? null);
  next();
}

/** The device the browser reports (X-Device-Id / X-Device-Info) and the caller's IP. */
export function clientOf(req: Request): ClientContext {
  const deviceId = deviceIdOf(req.get('x-device-id'));
  return { deviceId, ip: req.ip ? req.ip.replace(/^::ffff:/, '') : null, info: deviceId ? deviceInfoOf(req.get('x-device-info'), req.get('user-agent')) : null };
}

const DEVICE_THROTTLE_MS = 10 * 60_000;
const seenDevices = new Map<string, { at: number; pending: Promise<void> }>();
/** Same record as the Forge API keeps (public.user_devices), at most every 10 minutes per device and IP. */
export async function recordDevice(userId: string, c: ClientContext, userAgent: string | null = null): Promise<void> {
  if (!c.deviceId) return;
  const key = `${userId}|${c.deviceId}|${c.ip}`;
  const last = seenDevices.get(key);
  if (last && Date.now() - last.at < DEVICE_THROTTLE_MS) {
    return last.pending;
  }
  if (seenDevices.size > 50_000) seenDevices.clear();
  const pending = pool
    .query(`select public.record_device($1, $2, $3::inet, $4, $5::jsonb)`,
      [userId, c.deviceId, c.ip, userAgent, JSON.stringify(c.info)])
    .then(() => undefined)
    .catch((err) => {
      seenDevices.delete(key);
      logger.warn('Failed to record device', { userId, error: err instanceof Error ? err.message : String(err) });
    });
  seenDevices.set(key, { at: Date.now(), pending });
  return pending;
}

/** Refuses a module's requests while Forge staff have switched it off. */
export function moduleSwitch(key: string) {
  return async (_req: Request, _res: Response, next: NextFunction) => {
    try {
      if (!switches || Date.now() - switches.at > CACHE_MS) {
        const { rows } = await pool.query<{ key: string }>(
          `select key from public.feature_flags where kind = 'kill_switch' and not enabled`);
        switches = { at: Date.now(), off: new Set(rows.map((r) => r.key)) };
      }
      if (switches.off.has(key)) return next(new HttpError(503, 'This part of Forge is switched off for a short while. Please try again later.'));
    } catch {
      // before the control-centre migration, or a lookup failure: leave it on
    }
    next();
  };
}

/** Checks global kill switch AND per-college override. Core always-on modules always return true. */
export async function getOrgModuleState(orgId: string, moduleId: ModuleId): Promise<{
  enabled: boolean;
  globalEnabled: boolean;
  orgOverride: boolean | null;
  limits: Record<string, unknown>;
  defaults: Record<string, unknown>;
}> {
  const manifest = getModuleDescriptor(moduleId);
  if (!manifest) return { enabled: false, globalEnabled: false, orgOverride: null, limits: {}, defaults: {} };
  if (manifest.alwaysOn) {
    return { enabled: true, globalEnabled: true, orgOverride: true, limits: { ...manifest.defaultLimits }, defaults: { ...manifest.defaultConfig } };
  }
  const cacheKey = `${orgId}:${moduleId}`;
  const hit = orgModuleCache.get(cacheKey);
  if (hit && Date.now() - hit.at <= CACHE_MS) {
    return { enabled: hit.enabled, globalEnabled: hit.globalEnabled, orgOverride: hit.orgOverride, limits: hit.limits, defaults: hit.defaults };
  }
  const globalOff = await isFlagOff(manifest.featureFlag);
  let orgOverride: boolean | null = null;
  let limits: Record<string, unknown> = { ...manifest.defaultLimits };
  let defaults: Record<string, unknown> = { ...manifest.defaultConfig };
  try {
    const { rows } = await pool.query<{ enabled: boolean; limits: Record<string, unknown>; defaults: Record<string, unknown> }>(
      `select enabled, limits, defaults from campus.org_module_settings where org_id = $1 and module_id = $2`,
      [orgId, moduleId]
    );
    if (rows[0]) {
      orgOverride = rows[0].enabled;
      limits = { ...manifest.defaultLimits, ...(rows[0].limits ?? {}) };
      defaults = { ...manifest.defaultConfig, ...(rows[0].defaults ?? {}) };
    }
  } catch (err) {
    // Missing table on unmigrated DB only; real DB failure fails closed for non-core modules.
    if ((err as { code?: string })?.code !== '42P01') throw err;
  }
  const enabled = !globalOff && (orgOverride ?? true);
  if (orgModuleCache.size > 20_000) orgModuleCache.clear();
  orgModuleCache.set(cacheKey, { at: Date.now(), enabled, globalEnabled: !globalOff, orgOverride, limits, defaults });
  return { enabled, globalEnabled: !globalOff, orgOverride, limits, defaults };
}

async function isFlagOff(key: string | null): Promise<boolean> {
  if (!key) return false;
  try {
    if (!switches || Date.now() - switches.at > CACHE_MS) {
      const { rows } = await pool.query<{ key: string }>(
        `select key from public.feature_flags where kind = 'kill_switch' and not enabled`
      );
      switches = { at: Date.now(), off: new Set(rows.map((r) => r.key)) };
    }
    return switches.off.has(key);
  } catch (err) {
    if ((err as { code?: string })?.code === '42P01') return false;
    throw err;
  }
}

/** Express middleware enforcing global + per-college module attachment. */
export function requireOrgModule(moduleId: ModuleId) {
  return async (req: Request, _res: Response, next: NextFunction) => {
    const rawOrgId = req.params.orgId;
    const orgId = typeof rawOrgId === 'string' ? rawOrgId : undefined;
    if (!orgId) return next();
    try {
      const state = await getOrgModuleState(orgId, moduleId);
      if (!state.enabled) {
        return next(new HttpError(503, `The ${getModuleDescriptor(moduleId)?.name ?? moduleId} module is currently disabled for this college.`));
      }
      next();
    } catch {
      return next(new HttpError(503, 'Module availability check failed. Please try again shortly.'));
    }
  };
}

/** Drop the cached answers (tests or after platform updates). */
export function forgetControls() {
  bans.clear();
  switches = null;
  orgModuleCache.clear();
}
