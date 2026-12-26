// Module manifest, global kill-switch & per-college attach/detach API.
// Powers Campus portal nav/gating and future Admin Portal module controls.
// Disabling a module never deletes data and running exams always finish.

import { Router } from 'express';
import { z } from 'zod';
import { MODULE_MANIFESTS, getModuleDescriptor, isModuleId, ModuleId } from '@repo/assessment-core';
import { userOf } from '../auth';
import { asSystem, asUser } from '../db';
import { badRequest, forbidden, notFound } from '../errors';
import { forgetControls, getOrgModuleState } from '../controls';

const uuid = z.string().uuid();

async function requirePlatformAdmin(userId: string) {
  const ok = await asUser(userId, async (db) => (await db.query<{ ok: boolean }>(`select campus.is_platform_admin() as ok`)).rows[0]?.ok === true);
  if (!ok) throw forbidden('Platform staff only.');
}

/** College-scoped read endpoint: returns effective module state + limits/defaults for this college. */
export const orgModulesRouter = Router({ mergeParams: true });

orgModulesRouter.get('/', async (req, res) => {
  const userId = userOf(req);
  const orgId = uuid.parse((req.params as Record<string, string>).orgId);
  const member = await asUser(userId, async (db) => (await db.query<{ ok: boolean }>(
    `select (campus.is_org_member($1) or campus.is_platform_admin()) as ok`, [orgId]
  )).rows[0]?.ok === true);
  if (!member) throw forbidden();

  const modules = await Promise.all(
    MODULE_MANIFESTS.map(async (m) => {
      const state = await getOrgModuleState(orgId, m.id);
      return {
        id: m.id,
        name: m.name,
        description: m.description,
        featureFlag: m.featureFlag,
        alwaysOn: m.alwaysOn,
        enabled: state.enabled,
        globalEnabled: state.globalEnabled,
        nav: m.nav.filter((n) => n.portal === 'campus'),
        limits: state.limits,
        defaults: state.defaults,
        extDependencies: m.extDependencies,
      };
    })
  );
  res.json({ orgId, modules });
});

/** Platform admin routes: global switches + per-college overrides, limits, defaults, and usage. */
export const platformModulesRouter = Router();

const globalPatchBody = z.object({ enabled: z.boolean() });
const orgModulePatchBody = z.object({
  enabled: z.boolean().optional(),
  limits: z.record(z.unknown()).optional(),
  defaults: z.record(z.unknown()).optional(),
}).refine((b) => b.enabled !== undefined || b.limits !== undefined || b.defaults !== undefined, {
  message: 'Provide enabled, limits, or defaults.',
});

platformModulesRouter.get('/modules', async (req, res) => {
  await requirePlatformAdmin(userOf(req));
  const flags = await asSystem(async (db) => (await db.query<{ key: string; enabled: boolean }>(
    `select key, enabled from public.feature_flags where kind = 'kill_switch'`
  )).rows);
  const flagMap = new Map(flags.map((f) => [f.key, f.enabled]));
  res.json(MODULE_MANIFESTS.map((m) => ({
    ...m,
    globalEnabled: m.alwaysOn || !m.featureFlag ? true : (flagMap.get(m.featureFlag) ?? true),
  })));
});

platformModulesRouter.put('/modules/:moduleId', async (req, res) => {
  const userId = userOf(req);
  await requirePlatformAdmin(userId);
  const moduleId = req.params.moduleId;
  if (!isModuleId(moduleId)) throw notFound('Module not found.');
  const manifest = getModuleDescriptor(moduleId)!;
  const { enabled } = globalPatchBody.parse(req.body);
  if (manifest.alwaysOn && !enabled) throw badRequest(`${manifest.name} is a core module and cannot be disabled.`);
  if (!manifest.featureFlag) throw badRequest('Module has no toggleable flag.');

  await asSystem((db) => db.query(
    `insert into public.feature_flags (key, kind, enabled, rollout_percentage, description, updated_by)
     values ($1, 'kill_switch', $2, 100, $3, $4)
     on conflict (key) do update set enabled = excluded.enabled, updated_by = excluded.updated_by`,
    [manifest.featureFlag, enabled, manifest.description, userId]
  ));
  forgetControls();
  res.json({ id: moduleId, featureFlag: manifest.featureFlag, globalEnabled: enabled });
});

platformModulesRouter.get('/colleges/:orgId/modules', async (req, res) => {
  await requirePlatformAdmin(userOf(req));
  const orgId = uuid.parse((req.params as Record<string, string>).orgId);
  const usage = await asSystem(async (db) => (await db.query<{ module_id: string; metric: string; total: string }>(
    `select module_id, metric, sum(count)::text as total
       from campus.module_usage_events
      where org_id = $1 and period_date >= current_date - 30
      group by module_id, metric`,
    [orgId]
  )).rows);
  const usageByMod = new Map<string, Record<string, number>>();
  for (const u of usage) {
    const bucket = usageByMod.get(u.module_id) ?? {};
    bucket[u.metric] = Number(u.total);
    usageByMod.set(u.module_id, bucket);
  }
  const modules = await Promise.all(
    MODULE_MANIFESTS.map(async (m) => {
      const state = await getOrgModuleState(orgId, m.id as ModuleId);
      return {
        id: m.id,
        name: m.name,
        featureFlag: m.featureFlag,
        alwaysOn: m.alwaysOn,
        enabled: state.enabled,
        globalEnabled: state.globalEnabled,
        orgOverride: state.orgOverride,
        limits: state.limits,
        defaults: state.defaults,
        usage30d: usageByMod.get(m.id) ?? {},
        extDependencies: m.extDependencies,
      };
    })
  );
  res.json({ orgId, modules });
});

platformModulesRouter.put('/colleges/:orgId/modules/:moduleId', async (req, res) => {
  const userId = userOf(req);
  await requirePlatformAdmin(userId);
  const orgId = uuid.parse((req.params as Record<string, string>).orgId);
  const moduleId = req.params.moduleId;
  if (!isModuleId(moduleId)) throw notFound('Module not found.');
  const manifest = getModuleDescriptor(moduleId)!;
  const body = orgModulePatchBody.parse(req.body);
  if (manifest.alwaysOn && body.enabled === false) {
    throw badRequest(`${manifest.name} is a core module and cannot be disabled.`);
  }

  const row = await asSystem(async (db) => {
    const exists = (await db.query(`select 1 from campus.organizations where id = $1`, [orgId])).rowCount;
    if (!exists) throw notFound('College not found.');
    const cur = (await db.query<{ enabled: boolean; limits: Record<string, unknown>; defaults: Record<string, unknown> }>(
      `select enabled, limits, defaults from campus.org_module_settings where org_id = $1 and module_id = $2`,
      [orgId, moduleId]
    )).rows[0];
    const nextEnabled = body.enabled ?? cur?.enabled ?? true;
    const nextLimits = body.limits !== undefined ? { ...(cur?.limits ?? {}), ...body.limits } : (cur?.limits ?? {});
    const nextDefaults = body.defaults !== undefined ? { ...(cur?.defaults ?? {}), ...body.defaults } : (cur?.defaults ?? {});
    const up = (await db.query<{ enabled: boolean; limits: Record<string, unknown>; defaults: Record<string, unknown>; updated_at: string }>(
      `insert into campus.org_module_settings (org_id, module_id, enabled, limits, defaults, updated_by, updated_at)
       values ($1, $2, $3, $4::jsonb, $5::jsonb, $6, now())
       on conflict (org_id, module_id) do update
         set enabled = excluded.enabled,
             limits = excluded.limits,
             defaults = excluded.defaults,
             updated_by = excluded.updated_by,
             updated_at = now()
       returning enabled, limits, defaults, updated_at`,
      [orgId, moduleId, nextEnabled, JSON.stringify(nextLimits), JSON.stringify(nextDefaults), userId]
    )).rows[0];
    await db.query(
      `insert into campus.audit_log (org_id, actor_id, action, entity, entity_id, summary, changes)
       values ($1, $2, 'update', 'org_module_settings', $3, $4, $5::jsonb)`,
      [orgId, userId, moduleId, `Module ${manifest.name} ${nextEnabled ? 'enabled' : 'disabled'}`,
       JSON.stringify({ enabled: nextEnabled, limits: nextLimits, defaults: nextDefaults })]
    );
    return up;
  });
  forgetControls();
  res.json({ orgId, moduleId, ...row });
});
