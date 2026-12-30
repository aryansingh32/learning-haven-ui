// Safe Exam Browser (SEB) configuration API routes.
// Generates standards-compliant .seb XML plists with SHA-256 ConfigKey hashing,
// stores per-assignment configs in campus.assignment_seb_configs, and provides
// header verification for running SEB clients.

import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { buildSebBundle, isSafeSebUrl, verifySebHeaders } from '../services/seb';
import { userOf } from '../auth';
import { asSystem, asUser } from '../db';
import { env } from '../env';
import { badRequest, notFound } from '../errors';
import { requireAnyPermission } from '../permissions';

const uuid = z.string().uuid();
const orgIdOf = (req: { params: Record<string, string> }) => uuid.parse(req.params.orgId);

const sebUpsertSchema = z.object({
  enabled: z.boolean().default(true),
  startUrl: z.string().url().optional(),
  allowedUrlPatterns: z.array(z.string().trim().min(1).max(300)).max(50).default([]),
  prohibitedProcesses: z.array(z.string().trim().min(1).max(80)).max(100).optional(),
  permittedProcesses: z.array(z.string().trim().min(1).max(80)).max(100).optional(),
  allowQuit: z.boolean().default(true),
  quitPassword: z.string().min(4).max(128).optional().nullable(),
  allowScreenCapture: z.boolean().default(false),
  allowVirtualMachine: z.boolean().default(false),
  enablePrintScreen: z.boolean().default(false),
  browserViewMode: z.enum(['fullscreen', 'window']).default('fullscreen'),
  sendBrowserExamKey: z.boolean().default(true),
  certificatePins: z.array(z.string().trim().min(16).max(128)).max(10).default([]),
});

export const sebRouter = Router({ mergeParams: true });

sebRouter.get('/assignments/:assignmentId/seb', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const assignmentId = uuid.parse(req.params.assignmentId);
  await requireAnyPermission(userId, orgId, ['assessments.create', 'assessments.invigilate', 'reports.view', 'audit.view', 'org.manage']);

  const row = await asUser(userId, async (db) => (await db.query(
    `select assignment_id as "assignmentId", org_id as "orgId", enabled, start_url as "startUrl",
            allowed_url_patterns as "allowedUrlPatterns", prohibited_processes as "prohibitedProcesses",
            permitted_processes as "permittedProcesses", allow_quit as "allowQuit",
            (quit_password_hash is not null) as "hasQuitPassword",
            allow_screen_capture as "allowScreenCapture", allow_virtual_machine as "allowVirtualMachine",
            enable_print_screen as "enablePrintScreen", browser_view_mode as "browserViewMode",
            send_browser_exam_key as "sendBrowserExamKey", config_key as "configKey",
            certificate_pins as "certificatePins", updated_at as "updatedAt"
       from campus.assignment_seb_configs
      where assignment_id = $1 and org_id = $2`,
    [assignmentId, orgId]
  )).rows[0]);

  res.json({
    config: row ?? null,
    clientNotice: 'OS-level enforcement (VM blocking, app blocking, certificate pinning, shortcut lockdown) executes inside the official Safe Exam Browser desktop client once installed on student devices.',
  });
});

sebRouter.put('/assignments/:assignmentId/seb', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const assignmentId = uuid.parse(req.params.assignmentId);
  await requireAnyPermission(userId, orgId, ['assessments.create', 'assessments.invigilate', 'org.manage']);

  const body = sebUpsertSchema.parse(req.body);
  const assignment = await asUser(userId, async (db) => (await db.query<{ id: string; title: string }>(
    `select id, title from campus.assignments where id = $1 and org_id = $2`,
    [assignmentId, orgId]
  )).rows[0]);
  if (!assignment) throw notFound('Assignment not found in this college.');

  const defaultStartUrl = `${env.APP_URL.replace(/\/+$/, '')}/college/tests/${assignmentId}`;
  const startUrl = body.startUrl ?? defaultStartUrl;
  if (!isSafeSebUrl(startUrl)) {
    throw badRequest('SEB start URL must use https:// (or http://localhost in development).');
  }
  const appOrigin = new URL(startUrl).origin;
  const allowedUrls = body.allowedUrlPatterns.length > 0 ? body.allowedUrlPatterns : [`${appOrigin}/*`];

  const existing = await asSystem(async (db) => (await db.query<{ exam_key_salt: string; quit_password_hash: string | null }>(
    `select exam_key_salt, quit_password_hash from campus.assignment_seb_configs where assignment_id = $1`,
    [assignmentId]
  )).rows[0]);

  const salt = existing?.exam_key_salt ?? crypto.randomBytes(32).toString('hex');
  const quitHash = body.quitPassword === undefined
    ? existing?.quit_password_hash ?? null
    : body.quitPassword === null
      ? null
      : crypto.createHash('sha256').update(body.quitPassword, 'utf8').digest('hex');

  const bundle = buildSebBundle({
    examTitle: assignment.title,
    startUrl,
    allowedUrlPatterns: allowedUrls,
    prohibitedProcesses: body.prohibitedProcesses,
    permittedProcesses: body.permittedProcesses,
    allowQuit: body.allowQuit,
    quitPassword: body.quitPassword ?? undefined,
    quitPasswordHash: body.quitPassword === undefined ? existing?.quit_password_hash ?? null : null,
    allowScreenCapture: body.allowScreenCapture,
    allowVirtualMachine: body.allowVirtualMachine,
    enablePrintScreen: body.enablePrintScreen,
    browserViewMode: body.browserViewMode,
    sendBrowserExamKey: body.sendBrowserExamKey,
    examKeySalt: salt,
    certificatePins: body.certificatePins,
  });

  const saved = await asSystem(async (db) => {
    const row = (await db.query(
      `insert into campus.assignment_seb_configs (
         assignment_id, org_id, enabled, start_url, allowed_url_patterns,
         prohibited_processes, permitted_processes, allow_quit, quit_password_hash,
         allow_screen_capture, allow_virtual_machine, enable_print_screen,
         browser_view_mode, send_browser_exam_key, exam_key_salt, config_key,
         certificate_pins, updated_by, updated_at
       ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,now())
       on conflict (assignment_id) do update set
         enabled = excluded.enabled,
         start_url = excluded.start_url,
         allowed_url_patterns = excluded.allowed_url_patterns,
         prohibited_processes = excluded.prohibited_processes,
         permitted_processes = excluded.permitted_processes,
         allow_quit = excluded.allow_quit,
         quit_password_hash = excluded.quit_password_hash,
         allow_screen_capture = excluded.allow_screen_capture,
         allow_virtual_machine = excluded.allow_virtual_machine,
         enable_print_screen = excluded.enable_print_screen,
         browser_view_mode = excluded.browser_view_mode,
         send_browser_exam_key = excluded.send_browser_exam_key,
         config_key = excluded.config_key,
         certificate_pins = excluded.certificate_pins,
         updated_by = excluded.updated_by,
         updated_at = now()
       returning assignment_id as "assignmentId", org_id as "orgId", enabled, start_url as "startUrl",
                 allowed_url_patterns as "allowedUrlPatterns", prohibited_processes as "prohibitedProcesses",
                 permitted_processes as "permittedProcesses", allow_quit as "allowQuit",
                 (quit_password_hash is not null) as "hasQuitPassword",
                 allow_screen_capture as "allowScreenCapture", allow_virtual_machine as "allowVirtualMachine",
                 enable_print_screen as "enablePrintScreen", browser_view_mode as "browserViewMode",
                 send_browser_exam_key as "sendBrowserExamKey", config_key as "configKey",
                 certificate_pins as "certificatePins", updated_at as "updatedAt"`,
      [
        assignmentId, orgId, body.enabled, startUrl, allowedUrls,
        body.prohibitedProcesses ?? ['AnyDesk', 'TeamViewer', 'Discord', 'Slack', 'Zoom', 'mstsc', 'OBS'],
        body.permittedProcesses ?? [],
        body.allowQuit, quitHash, body.allowScreenCapture, body.allowVirtualMachine,
        body.enablePrintScreen, body.browserViewMode, body.sendBrowserExamKey,
        salt, bundle.configKey, body.certificatePins, userId,
      ]
    )).rows[0];

    if (body.enabled) {
      await db.query(
        `insert into campus.assignment_security_settings (assignment_id, org_id, delivery_mode)
         values ($1, $2, 'seb')
         on conflict (assignment_id) do update set delivery_mode = 'seb', updated_at = now()`,
        [assignmentId, orgId]
      );
    } else {
      await db.query(
        `update campus.assignment_security_settings
            set delivery_mode = 'standard', updated_at = now()
          where assignment_id = $1 and org_id = $2 and delivery_mode = 'seb'`,
        [assignmentId, orgId]
      );
    }
    return row;
  });

  res.json({ config: saved });
});

sebRouter.get('/assignments/:assignmentId/seb/download', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const assignmentId = uuid.parse(req.params.assignmentId);

  // Allow staff OR active students assigned to this exam to download its .seb config.
  const row = await asSystem(async (db) => {
    const a = (await db.query<{ title: string }>(`select title from campus.assignments where id = $1 and org_id = $2`, [assignmentId, orgId])).rows[0];
    if (!a) return null;
    const staff = (await db.query(
      `select 1 from campus.org_memberships where org_id = $1 and user_id = $2 and status = 'active' and role <> 'student'`,
      [orgId, userId]
    )).rowCount;
    if (!staff) {
      const eligible = (await db.query(
        `select 1 from campus.assignment_students($1) where user_id = $2`,
        [assignmentId, userId]
      )).rowCount;
      if (!eligible) return null;
    }
    const cfg = (await db.query<{
      enabled: boolean;
      start_url: string; allowed_url_patterns: string[]; prohibited_processes: string[]; permitted_processes: string[];
      allow_quit: boolean; quit_password_hash: string | null;
      allow_screen_capture: boolean; allow_virtual_machine: boolean; enable_print_screen: boolean;
      browser_view_mode: 'fullscreen' | 'window'; send_browser_exam_key: boolean; exam_key_salt: string;
      certificate_pins: string[];
    }>(`select * from campus.assignment_seb_configs where assignment_id = $1 and org_id = $2`, [assignmentId, orgId])).rows[0];
    if (!cfg || (!staff && !cfg.enabled)) return null;
    return { title: a.title, cfg };
  });
  if (!row) throw notFound('SEB configuration not found for this assignment.');

  const bundle = buildSebBundle({
    examTitle: row.title,
    startUrl: row.cfg.start_url,
    allowedUrlPatterns: row.cfg.allowed_url_patterns,
    prohibitedProcesses: row.cfg.prohibited_processes,
    permittedProcesses: row.cfg.permitted_processes,
    allowQuit: row.cfg.allow_quit,
    quitPasswordHash: row.cfg.quit_password_hash,
    allowScreenCapture: row.cfg.allow_screen_capture,
    allowVirtualMachine: row.cfg.allow_virtual_machine,
    enablePrintScreen: row.cfg.enable_print_screen,
    browserViewMode: row.cfg.browser_view_mode,
    sendBrowserExamKey: row.cfg.send_browser_exam_key,
    examKeySalt: row.cfg.exam_key_salt,
    certificatePins: row.cfg.certificate_pins,
  });

  const safeSlug = row.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'exam';
  res.setHeader('Content-Type', 'application/seb; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${safeSlug}.seb"`);
  res.send(bundle.plistXml);
});

sebRouter.post('/assignments/:assignmentId/seb/verify', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const assignmentId = uuid.parse(req.params.assignmentId);
  await requireAnyPermission(userId, orgId, ['assessments.create', 'assessments.invigilate', 'org.manage']);
  const body = z.object({
    requestUrl: z.string().url(),
    configKeyHash: z.string().optional(),
    requestHash: z.string().optional(),
  }).parse(req.body);

  const cfg = await asUser(userId, async (db) => (await db.query<{ config_key: string }>(
    `select config_key from campus.assignment_seb_configs where assignment_id = $1 and org_id = $2`,
    [assignmentId, orgId]
  )).rows[0]);
  if (!cfg) throw notFound('SEB configuration not found.');

  res.json(verifySebHeaders({
    requestUrl: body.requestUrl,
    configKey: cfg.config_key,
    configKeyHashHeader: body.configKeyHash ?? req.header('x-safeexambrowser-configkeyhash'),
    requestHashHeader: body.requestHash ?? req.header('x-safeexambrowser-requesthash'),
  }));
});
