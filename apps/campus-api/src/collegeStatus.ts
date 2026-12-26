import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { userOf } from './auth';
import { asSystem, asUser } from './db';
import { forbidden, notFound } from './errors';

/**
 * A college Forge has suspended or archived is closed to its own staff. The
 * database already hides its data (campus.org_is_active in every access rule);
 * this turns the empty pages into a clear answer. Forge staff still get through.
 */
export async function requireActiveCollege(req: Request, _res: Response, next: NextFunction) {
  const parsed = z.string().uuid().safeParse(req.params.orgId);
  if (!parsed.success) return next(notFound('College not found.'));
  const status = await asSystem(async (db) => (await db.query<{ status: string }>(
    `select status from campus.organizations where id = $1`, [parsed.data])).rows[0]?.status);
  if (!status || status === 'active') return next();
  const access = await asUser(userOf(req), async (db) => (await db.query<{ is_forge: boolean; is_member: boolean }>(
    `select campus.is_platform_admin() as is_forge, campus.is_org_member($1) as is_member`, [parsed.data])).rows[0]);
  if (access?.is_forge) return next();
  if (!access?.is_member) return next(forbidden('You do not have access to this college.'));
  return next(forbidden(status === 'suspended'
    ? 'This college is suspended. Contact Forge to restore access.'
    : 'This college is archived.'));
}
