import { Router } from 'express';
import multer from 'multer';
import logger from '../../../config/logger';
import { AdminController } from '../controllers/admin.controller';
import { authenticateUser } from '../../../middleware/auth';
import { requireAdmin, requireSuperAdmin } from '../../../middleware/requireAdmin';
import { adminLogging } from '../../../middleware/adminLogging';
import { AdminPermissionsController } from '../controllers/admin.permissions.controller';
import { ContentImportController } from '../controllers/contentImport.controller';
import { CourseLearningController } from '../controllers/courseLearning.controller';
import adminTestSeriesRoutes from '../../testseries/admin/admin-testseries.routes';
import { z } from 'zod';
import { BundlesService } from '../../learning/services/bundles.service';
import { CertificateTemplatesService } from '../../learning/services/certificateTemplates.service';
import controlRoutes from './control';
import operationsRoutes from './operations';
import securityRoutes from './security';
import { AdminUsersService, UserStatusFilter } from '../services/adminUsers.service';
import { CmsService } from '../../cms/cms.service';
import { AuthRequest } from '../../../middleware/auth';

const router = Router();

// Multer: memory storage, 5 MB limit, .csv only (used only for POST /content/import)
const csvUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
        if (file.mimetype === 'text/csv' || file.originalname.endsWith('.csv')) {
            cb(null, true);
        } else {
            cb(new Error('Only .csv files are allowed'));
        }
    },
}).single('file');

// All admin routes require authentication + admin role
router.use(authenticateUser, requireAdmin, adminLogging);

// Control centre: maintenance, sign-ups, feature flags, kill switches, announcements
router.use('/control', controlRoutes);
// Operations: job queues, email set-up, integrations
router.use('/ops', operationsRoutes);
// Devices and sign-ins: per user, shared devices
router.use('/', securityRoutes);

// ══════════════════════════════════════════════════════════
// DASHBOARD & HEALTH
// ══════════════════════════════════════════════════════════
router.get('/dashboard', AdminController.getDashboard);
router.get('/health', requireSuperAdmin, AdminController.getSystemHealth);

// ══════════════════════════════════════════════════════════
// ANALYTICS REPORTS
// ══════════════════════════════════════════════════════════
router.get('/analytics', AdminController.getAnalyticsReport);

// ══════════════════════════════════════════════════════════
// USER MANAGEMENT
// ══════════════════════════════════════════════════════════
const userFilters = (q: any) => ({
  search: typeof q.search === 'string' ? q.search.slice(0, 100) : undefined,
  plan: typeof q.plan === 'string' ? q.plan.slice(0, 40) : undefined,
  status: (['active', 'banned', 'staff'].includes(q.status) ? q.status : 'all') as UserStatusFilter,
});
router.get('/users', async (req, res) => {
  res.json(await AdminUsersService.list(Number(req.query.page) || 1, Number(req.query.limit) || 20, userFilters(req.query)));
});
// CSV of the filtered list (before /users/:id so "export" isn't taken as an id)
router.get('/users/export', async (req: any, res) => {
  const csv = await AdminUsersService.exportCsv(req.user.id, userFilters(req.query));
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="forge-users-${new Date().toISOString().slice(0, 10)}.csv"`);
  res.send(csv);
});
const bulkSchema = z.object({
  userIds: z.array(z.string().uuid()).min(1).max(500),
  action: z.enum(['ban', 'unban', 'set_role']),
  role: z.enum(['user', 'admin', 'super_admin']).optional(),
}).strict().refine((b) => b.action !== 'set_role' || b.role, { message: 'Choose a role' });
// Suspend, restore or change the role of many accounts at once (roles: super admins only)
router.post('/users/bulk', async (req: any, res) => {
  const body = bulkSchema.safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: body.error.issues[0]?.message ?? 'Invalid request' });
  if (body.data.action === 'set_role' && req.adminRole !== 'super_admin') return res.status(403).json({ error: 'Super admin access required' });
  res.json(await AdminUsersService.bulk(req.user.id, body.data.userIds, body.data.action, body.data.role));
});
router.get('/users/:id', AdminController.getUserDetail);
router.put('/users/:id/role', requireSuperAdmin, (req: any, res, next) => {
  if (!z.string().uuid().safeParse(req.params.id).success) return res.status(400).json({ error: 'Invalid user id' });
  // Refusing self-change also means the last super admin can't be removed.
  if (req.params.id === req.user.id) return res.status(400).json({ error: "You can't change your own role" });
  next();
}, AdminController.updateUserRole);
// One account: { banned: boolean }. Same rules as the bulk action.
router.put('/users/:id/ban', async (req: any, res) => {
  const id = z.string().uuid().safeParse(req.params.id);
  if (!id.success || typeof req.body?.banned !== 'boolean') return res.status(400).json({ error: 'Send { banned: true | false }' });
  const result = await AdminUsersService.bulk(req.user.id, [id.data], req.body.banned ? 'ban' : 'unban');
  if (result.skipped.length) return res.status(400).json({ error: `Not changed: ${result.skipped[0].reason}` });
  res.json({ banned: req.body.banned });
});

// ══════════════════════════════════════════════════════════
// PROBLEM MANAGEMENT
// ══════════════════════════════════════════════════════════
router.get('/problems/:id', AdminController.getProblem);
router.post('/problems', AdminController.createProblem);
router.put('/problems/:id', AdminController.updateProblem);
router.delete('/problems/:id', AdminController.deleteProblem);
router.post('/problems/import', AdminController.importProblems);

// ══════════════════════════════════════════════════════════
// CATEGORY MANAGEMENT
// ══════════════════════════════════════════════════════════
router.post('/categories', AdminController.createCategory);
router.put('/categories/:id', AdminController.updateCategory);
router.delete('/categories/:id', AdminController.deleteCategory);

// ══════════════════════════════════════════════════════════
// PATTERN MANAGEMENT
// ══════════════════════════════════════════════════════════
router.post('/patterns', AdminController.createPattern);
router.put('/patterns/:id', AdminController.updatePattern);
router.delete('/patterns/:id', AdminController.deletePattern);
router.post('/patterns/link', AdminController.linkProblemPattern);
router.post('/patterns/unlink', AdminController.unlinkProblemPattern);

// ══════════════════════════════════════════════════════════
// COURSE MANAGEMENT
// ══════════════════════════════════════════════════════════
router.get('/courses', AdminController.listCourses);
router.post('/courses', AdminController.createCourse);
router.post('/courses/bulk-delete', AdminController.bulkDeleteCourses);
router.put('/courses/reorder', AdminController.reorderCourses);
router.put('/courses/:id', AdminController.updateCourse);
router.get('/courses/:id/learning-settings', CourseLearningController.getSettings);
router.put('/courses/:id/learning-settings', CourseLearningController.saveSettings);
router.get('/courses/:id/export', CourseLearningController.exportCourse);
router.delete('/courses/:id', AdminController.deleteCourse);
router.post('/courses/:id/items', AdminController.addCourseItem);
router.delete('/courses/:id/items/:itemId', AdminController.removeCourseItem);
router.put('/courses/:id/reorder', AdminController.reorderCourseItems);

// ══════════════════════════════════════════════════════════
// LEARNING ROUTES & SPELLBOOK
// ══════════════════════════════════════════════════════════
router.get('/routes', AdminController.listRoutes);
router.post('/routes', AdminController.createRoute);
router.put('/routes/:id', AdminController.updateRoute);
router.get('/routes/:id/projects', AdminController.listRouteProjects);
router.put('/routes/:id/projects', AdminController.setRouteProjects);
router.get('/routes/:id/nodes', AdminController.listRouteNodes);
router.post('/routes/:id/nodes', AdminController.upsertRouteNode);
router.put('/routes/:id/nodes/:nodeId', AdminController.upsertRouteNode);
router.delete('/routes/nodes/:nodeId', AdminController.deleteRouteNode);
router.get('/routes/:id/banners', AdminController.listRouteBanners);
router.post('/routes/:id/banners', AdminController.upsertRouteBanner);
router.put('/routes/:id/banners/:bannerId', AdminController.upsertRouteBanner);
router.delete('/routes/banners/:bannerId', AdminController.deleteRouteBanner);

router.get('/spellbook', AdminController.listSpellbook);
router.post('/spellbook', AdminController.upsertSpellbookCard);
router.put('/spellbook/:slug', AdminController.upsertSpellbookCard);
router.delete('/spellbook/:slug', AdminController.deleteSpellbookCard);

router.get('/folio/access', AdminController.getFolioAccess);
router.put('/folio/access', AdminController.updateFolioAccess);

// ══════════════════════════════════════════════════════════
// CHAPTER MANAGEMENT (Learn)
// ══════════════════════════════════════════════════════════
router.get('/chapters', AdminController.listChapters);
router.get('/chapters/:id', AdminController.getChapter);
router.post('/chapters', AdminController.createChapter);
router.put('/chapters/:id', AdminController.updateChapter);
router.delete('/chapters/:id', AdminController.deleteChapter);
router.put('/chapters/:id/content', AdminController.upsertChapterContent);
router.put('/chapters/:id/steps', AdminController.replaceChapterSteps);
router.put('/chapters/:id/progress', AdminController.setUserChapterProgress);

// ══════════════════════════════════════════════════════════
// FULL PER-PAGE CMS STUDIO
// ══════════════════════════════════════════════════════════
router.get('/cms/pages', async (_req, res) => {
    try {
        const pages = await CmsService.listAdminPages();
        res.json({ pages });
    } catch (error) {
        logger.error('Admin list CMS pages error:', error);
        res.status(500).json({ error: 'Failed to list CMS pages' });
    }
});

router.get('/cms/pages/:pageKey', async (req, res) => {
    try {
        const page = await CmsService.getPublicPage(req.params.pageKey);
        if (!page) {
            return res.status(404).json({ error: 'CMS page not found' });
        }
        res.json({ page });
    } catch (error) {
        logger.error('Admin get CMS page error:', error);
        res.status(500).json({ error: 'Failed to get CMS page' });
    }
});

router.put('/cms/pages/:pageKey', async (req, res) => {
    try {
        const adminId = (req as AuthRequest).user?.id || null;
        const page = await CmsService.upsertAdminPage(req.params.pageKey, req.body || {}, adminId);
        res.json({ page });
    } catch (error: any) {
        logger.error('Admin upsert CMS page error:', error);
        res.status(400).json({ error: error.message || 'Failed to save CMS page' });
    }
});

router.post('/cms/pages/:pageKey/reset', async (req, res) => {
    try {
        const adminId = (req as AuthRequest).user?.id || null;
        const page = await CmsService.resetAdminPage(req.params.pageKey, adminId);
        if (!page) {
            return res.status(404).json({ error: 'No built-in default found for this CMS page key' });
        }
        res.json({ page });
    } catch (error: any) {
        logger.error('Admin reset CMS page error:', error);
        res.status(400).json({ error: error.message || 'Failed to reset CMS page' });
    }
});

// ══════════════════════════════════════════════════════════
// SYSTEM SETTINGS
// ══════════════════════════════════════════════════════════
router.get('/settings', AdminController.getSettings);
router.put('/settings', requireSuperAdmin, AdminController.updateSettings);
router.put('/referrals/config', requireSuperAdmin, AdminController.updateReferralConfig);

import { getCustomReferrals, createCustomReferral, updateCustomReferral } from '../controllers/admin.referrals.controller';
import * as AdminCommerceController from '../controllers/admin.commerce.controller';

// Legacy-compatible commerce endpoints consumed by apps/admin Revenue & Coupons screens.
router.get('/coupons', AdminCommerceController.listCoupons);
router.post('/coupons', requireSuperAdmin, AdminCommerceController.createCoupon);
router.put('/coupons/:id', requireSuperAdmin, AdminCommerceController.updateCoupon);
router.delete('/coupons/:id', requireSuperAdmin, AdminCommerceController.deleteCoupon);
router.get('/analytics/revenue', AdminCommerceController.getRevenueStats);

// ══════════════════════════════════════════════════════════
// REFERRAL MANAGEMENT (Enhanced)
// ══════════════════════════════════════════════════════════
router.get('/referrals/stats', AdminController.getReferralStats);
router.get('/referrals/all', AdminController.listAllReferrals);
router.get('/referrals/flagged', AdminController.getFlaggedReferrals);
router.put('/referrals/:id/verify', requireSuperAdmin, AdminController.verifyReferral);
router.put('/referrals/:id/reject', requireSuperAdmin, AdminController.rejectReferral);

// Custom Referrals
router.get('/referrals/custom', getCustomReferrals);
router.post('/referrals/custom', requireSuperAdmin, createCustomReferral);
router.put('/referrals/custom/:id', requireSuperAdmin, updateCustomReferral);

// ══════════════════════════════════════════════════════════
// FEEDBACK MANAGEMENT
// ══════════════════════════════════════════════════════════
router.get('/feedback', AdminController.listFeedback);
router.put('/feedback/:id', AdminController.updateFeedbackStatus);

// ══════════════════════════════════════════════════════════
// TASK ASSIGNMENT
// ══════════════════════════════════════════════════════════
router.post('/tasks/assign/:userId', AdminController.assignTaskToUser);
router.post('/tasks/assign-all', AdminController.assignTaskToAll);

// ══════════════════════════════════════════════════════════
// LEADERBOARD MANAGEMENT
// ══════════════════════════════════════════════════════════
router.get('/leaderboard/config', AdminController.getLeaderboardConfig);
router.put('/leaderboard/config', AdminController.updateLeaderboardConfig);

// ══════════════════════════════════════════════════════════
// AI CONFIGURATION
// ══════════════════════════════════════════════════════════
router.get('/ai/config', AdminController.getAIConfig);
router.put('/ai/config', requireAdmin, AdminController.updateAIConfig);

// ══════════════════════════════════════════════════════════
// AUDIT LOGS
// ══════════════════════════════════════════════════════════
router.get('/logs', AdminController.getAuditLogs);

// ══════════════════════════════════════════════════════════
// CERTIFICATES MANAGEMENT (BUG-020)
// ══════════════════════════════════════════════════════════
import { pool } from '../../../config/database';
import { ok, badRequest, notFound, serverError } from '../../../utils/api-response';
import { CacheService } from '../../core/services/cache.service';

router.get('/certificates', async (req, res) => {
  try {
    const search = req.query.search as string | undefined;
    const rawPage = parseInt(String(req.query.page ?? '1'), 10);
    const page = Number.isFinite(rawPage) && rawPage >= 1 ? rawPage : 1;
    const rawLimit = parseInt(String(req.query.limit ?? '20'), 10);
    const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(rawLimit, 1), 100) : 20;
    const offset = (page - 1) * limit;

    let query = `
      SELECT c.id, c.user_id, c.topic AS topic_name, c.verification_code AS certificate_code, c.issued_at AS created_at,
             c.is_valid, c.revoked_at, c.certificate_url, u.full_name, u.email
      FROM public.certificates c
      JOIN public.users u ON u.id = c.user_id
    `;
    const params: any[] = [];
    const escapedSearch = search ? search.replace(/[\\%_]/g, '\\$&') : '';
    if (escapedSearch) {
      params.push(`%${escapedSearch}%`);
      query += ` WHERE (u.full_name ILIKE $1 ESCAPE '\\' OR u.email ILIKE $1 ESCAPE '\\' OR c.topic ILIKE $1 ESCAPE '\\' OR c.verification_code ILIKE $1 ESCAPE '\\')`;
    }
    params.push(limit, offset);
    query += ` ORDER BY c.issued_at DESC LIMIT $${params.length - 1} OFFSET $${params.length}`;

    const result = await pool.query(query, params);

    // Count total
    let countQuery = `SELECT COUNT(*) FROM public.certificates c JOIN public.users u ON u.id = c.user_id`;
    if (escapedSearch) countQuery += ` WHERE (u.full_name ILIKE $1 ESCAPE '\\' OR u.email ILIKE $1 ESCAPE '\\' OR c.topic ILIKE $1 ESCAPE '\\' OR c.verification_code ILIKE $1 ESCAPE '\\')`;
    const countResult = await pool.query(countQuery, escapedSearch ? [`%${escapedSearch}%`] : []);
    const total = parseInt(countResult.rows[0].count, 10);

    return ok(res, {
      certificates: result.rows,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  } catch (error) {
    return serverError(res);
  }
});

router.delete('/certificates/:id', requireSuperAdmin, async (req, res) => {
  try {
    const id = z.string().uuid().safeParse(req.params.id);
    if (!id.success) return badRequest(res, 'Invalid certificate id');
    const result = await pool.query(
      `UPDATE public.certificates SET is_valid = false, revoked_at = NOW() WHERE id = $1`,
      [id.data]
    );
    if (!result.rowCount) return notFound(res, 'Certificate');
    return ok(res, { revoked: true });
  } catch (error) {
    return serverError(res);
  }
});

// ══════════════════════════════════════════════════════════
// WITHDRAWALS
// ══════════════════════════════════════════════════════════
router.get('/withdrawals', AdminController.getWithdrawals);
router.post('/withdrawals/:id/process', requireSuperAdmin, AdminController.processWithdrawal);

// ══════════════════════════════════════════════════════════
// JOBS
// ══════════════════════════════════════════════════════════
router.post('/jobs', AdminController.createJob);
router.put('/jobs/:id', AdminController.updateJob);

// ══════════════════════════════════════════════════════════
// COMMERCE V2 (Plans, Coupons, Referrals, Withdrawals)
// ══════════════════════════════════════════════════════════
import adminCommerceV2Routes from './admin-commerce.v2';
router.use('/commerce/v2', adminCommerceV2Routes);

// ══════════════════════════════════════════════════════════
// ROLES & PERMISSIONS
// ══════════════════════════════════════════════════════════
router.get('/roles', requireSuperAdmin, AdminPermissionsController.getRoles);
router.post('/roles', requireSuperAdmin, AdminPermissionsController.createRole);
router.get('/roles/:roleId/permissions', requireSuperAdmin, AdminPermissionsController.getRolePermissions);
router.put('/roles/:roleId/permissions', requireSuperAdmin, AdminPermissionsController.updateRolePermissions);

// ══════════════════════════════════════════════════════════
// CONTENT IMPORT (Staged CSV/Sheet import pipeline)
// ══════════════════════════════════════════════════════════
// Template download & history BEFORE :batchId to avoid param collisions
router.get('/content/templates/:contentType', ContentImportController.downloadTemplate);
router.get('/content/import/history', ContentImportController.getHistory);
router.post('/content/import', csvUpload, ContentImportController.importContent);
router.get('/content/import/:batchId', ContentImportController.getBatch);
router.patch('/content/import/:batchId/rows/:rowId', ContentImportController.updateRow);
router.post('/content/import/:batchId/publish', ContentImportController.publishBatch);

// ══════════════════════════════════════════════════════════
// TEST SERIES (standalone CBT engine: exam categories, series,
// tests, sections, question bank — see modules/testseries)
// ══════════════════════════════════════════════════════════
router.use('/test-series', adminTestSeriesRoutes);

// ── Certificate templates ───────────────────────────────────────────────────
const templateLayout = z.record(z.string(), z.union([z.string().max(1000), z.boolean()]));
const templateBody = z.object({
    kind: z.enum(['topic', 'apprenticeship']),
    name: z.string().trim().min(2).max(80),
    layout: templateLayout,
    isDefault: z.boolean().optional(),
});
const templateError = (res: any, error: any, fallback: string) => {
    if (error instanceof z.ZodError) return res.status(400).json({ error: 'Some fields are invalid.', details: error.flatten().fieldErrors });
    if (/template/i.test(error?.message ?? '')) return res.status(400).json({ error: error.message });
    logger.error(fallback, error);
    return res.status(500).json({ error: fallback });
};
router.get('/certificate-templates', async (_req, res) => {
    try { res.json(await CertificateTemplatesService.list()); } catch (e) { templateError(res, e, 'Failed to load templates'); }
});
router.post('/certificate-templates', async (req: any, res) => {
    try { res.status(201).json(await CertificateTemplatesService.create(templateBody.parse(req.body), req.user.id)); }
    catch (e) { templateError(res, e, 'Failed to create the template'); }
});
router.put('/certificate-templates/:id', async (req, res) => {
    try { res.json(await CertificateTemplatesService.update(z.string().uuid().parse(req.params.id), templateBody.omit({ kind: true }).partial().parse(req.body))); }
    catch (e) { templateError(res, e, 'Failed to save the template'); }
});
router.delete('/certificate-templates/:id', async (req, res) => {
    try { await CertificateTemplatesService.remove(z.string().uuid().parse(req.params.id)); res.status(204).send(); }
    catch (e) { templateError(res, e, 'Failed to delete the template'); }
});
/** A sample certificate for unsaved changes. */
router.post('/certificate-templates/preview', async (req, res) => {
    try {
        const body = z.object({ kind: z.enum(['topic', 'apprenticeship']), layout: templateLayout }).parse(req.body);
        const pdf = await CertificateTemplatesService.preview(body.kind, body.layout);
        res.setHeader('Content-Type', 'application/pdf');
        res.send(Buffer.from(pdf));
    } catch (e) { templateError(res, e, 'Failed to draw the preview'); }
});

// ── Course bundles ──────────────────────────────────────────────────────────
const bundleBody = z.object({
    slug: z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9-]{1,79}$/, 'Use lowercase letters, numbers and hyphens.'),
    title: z.string().trim().min(2).max(120),
    description: z.string().trim().max(4000).nullable().optional(),
    coverImage: z.string().trim().url().startsWith('https://').max(1000).nullable().optional(),
    price: z.number().int().min(0).max(10_000_000),
    isPublished: z.boolean().optional(),
    courseIds: z.array(z.string().uuid()).max(50),
});
const bundleError = (res: any, error: any, fallback: string) => {
    if (error instanceof z.ZodError) return res.status(400).json({ error: 'Some fields are invalid.', details: error.flatten().fieldErrors });
    if (error?.code === '23505') return res.status(409).json({ error: 'That address is already used by another bundle.' });
    if (error?.code === '23514' || /bundle|course/i.test(error?.message ?? '')) return res.status(400).json({ error: error.message });
    logger.error(fallback, error);
    return res.status(500).json({ error: fallback });
};
router.get('/bundles', async (_req, res) => {
    try { res.json(await BundlesService.adminList()); } catch (e) { bundleError(res, e, 'Failed to load bundles'); }
});
router.post('/bundles', requireSuperAdmin, async (req: any, res) => {
    try {
        const body = bundleBody.parse(req.body);
        if (body.isPublished && body.courseIds.length < 2) return res.status(400).json({ error: 'A bundle needs at least two courses before it is published' });
        res.status(201).json(await BundlesService.create(body, req.user.id));
    } catch (e) { bundleError(res, e, 'Failed to create the bundle'); }
});
router.put('/bundles/:id', requireSuperAdmin, async (req, res) => {
    try {
        await BundlesService.update(z.string().uuid().parse(req.params.id), bundleBody.partial().parse(req.body));
        res.json({ ok: true });
    } catch (e) { bundleError(res, e, 'Failed to save the bundle'); }
});
router.delete('/bundles/:id', requireSuperAdmin, async (req, res) => {
    try {
        await BundlesService.remove(z.string().uuid().parse(req.params.id));
        res.status(204).send();
    } catch (e) { bundleError(res, e, 'Failed to delete the bundle'); }
});

// ══════════════════════════════════════════════════════════
// TASK 1: User Intelligence Endpoint
// ══════════════════════════════════════════════════════════
/**
 * One learner at a glance: last active, purchases and lifetime value, activity,
 * AI use and a risk score from real signals (flagged referrals, devices shared
 * with other accounts, many devices). Each part degrades to empty on its own.
 */
router.get('/users/:id/intelligence', async (req: any, res: any) => {
  const { pool } = await import('../../../config/database');
  const userId = z.string().uuid().safeParse(req.params.id);
  if (!userId.success) return res.status(404).json({ error: 'User not found' });
  const id = userId.data;
  const q = async <T = any>(sql: string, fallback: T[] = []): Promise<T[]> => {
    try { return (await pool.query(sql, [id])).rows as T[]; } catch (err: any) {
      if (['42P01', '42703', '42883'].includes(err?.code)) return fallback; // a table this database doesn't have
      throw err;
    }
  };
  try {
    const [last, purchases, timeline, ai, flagged, devices] = await Promise.all([
      q(`select greatest(
           (select max(submitted_at) from public.submissions where user_id = $1),
           (select max(updated_at) from public.user_chapter_progress where user_id = $1),
           (select max(last_seen_at) from public.user_devices where user_id = $1),
           (select last_active_date::timestamptz from public.users where id = $1)) as last_active`),
      q(`select p.id, coalesce(p.final_amount, p.amount, 0) as amount, p.status, p.created_at,
                coalesce(pl.name, p.metadata->>'resource_title', initcap(p.metadata->>'resource_type'), 'Purchase') as plan_name
           from public.payments p left join public.plans pl on pl.id = p.plan_id
          where p.user_id = $1 and p.status in ('captured', 'completed', 'paid', 'success')
          order by p.created_at desc limit 20`),
      q(`select action, timestamp from (
           select 'Solved a problem' as action, submitted_at as timestamp from public.submissions where user_id = $1 and solved
           union all select 'Completed a chapter', updated_at from public.user_chapter_progress where user_id = $1 and status = 'COMPLETED'
           union all select 'Signed in', occurred_at from public.account_events where user_id = $1 and kind = 'sign_in'
         ) t where timestamp is not null order by timestamp desc limit 20`),
      q(`select count(*) filter (where role = 'user')::int as interactions, coalesce(sum(tokens_used), 0)::int as tokens
           from public.ai_chats where user_id = $1`, [{ interactions: 0, tokens: 0 }]),
      q(`select count(*)::int as n from public.referrals where referrer_id = $1 and is_suspicious = true`, [{ n: 0 }]),
      q(`select count(*)::int as devices,
                count(*) filter (where last_seen_at > now() - interval '30 days')::int as recent,
                (select count(distinct o.user_id)::int from public.user_devices o
                  where o.device_id in (select device_id from public.user_devices where user_id = $1) and o.user_id <> $1) as shared_with
           from public.user_devices where user_id = $1`, [{ devices: 0, recent: 0, shared_with: 0 }]),
    ]);
    const d = devices[0] ?? { devices: 0, recent: 0, shared_with: 0 };
    const reasons: string[] = [];
    let risk = 0;
    if (flagged[0]?.n) { risk += Math.min(50, flagged[0].n * 25); reasons.push(`${flagged[0].n} suspicious referral(s)`); }
    if (d.shared_with) { risk += Math.min(40, d.shared_with * 20); reasons.push(`device shared with ${d.shared_with} other account(s)`); }
    if (d.recent >= 5) { risk += 20; reasons.push(`${d.recent} devices in 30 days`); }
    res.json({
      lastActive: last[0]?.last_active ?? null,
      fraudScore: Math.min(100, risk),
      riskReasons: reasons,
      ltv: Math.round(purchases.reduce((sum: number, p: any) => sum + Number(p.amount || 0), 0) / 100),
      purchases: purchases.map((p: any) => ({ plan_name: p.plan_name, amount: Math.round(Number(p.amount || 0) / 100), date: p.created_at, status: p.status })),
      timeline,
      aiUsage: { interactions: ai[0]?.interactions ?? 0, totalTokens: ai[0]?.tokens ?? 0 },
      devices: d,
    });
  } catch (err) {
    logger.error('User intelligence error:', err);
    res.status(500).json({ error: 'Failed to fetch user intelligence' });
  }
});

// ══════════════════════════════════════════════════════════
// TASK 2: Manual XP Adjustment Endpoint
// ══════════════════════════════════════════════════════════
const xpAdjustmentSchema = z.object({
  delta: z.number().int().min(-1_000_000).max(1_000_000),
  reason: z.string().trim().max(500).optional(),
});

router.put('/users/:id/xp', requireSuperAdmin, async (req: any, res: any) => {
  try {
    const userId = z.string().uuid().safeParse(req.params.id);
    if (!userId.success) return res.status(400).json({ error: 'Invalid user id' });
    const parsed = xpAdjustmentSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid XP delta' });
    const { delta, reason } = parsed.data;

    const { pool } = await import('../../../config/database');
    const result = await pool.query(`
      WITH old AS (SELECT id, xp FROM public.users WHERE id = $2)
      UPDATE public.users u
      SET xp = GREATEST(0, COALESCE(u.xp, 0) + $1),
          updated_at = NOW()
      FROM old
      WHERE u.id = old.id
      RETURNING u.id, u.xp, u.full_name, old.xp AS old_xp
    `, [delta, userId.data]);

    if (!result.rows[0]) return res.status(404).json({ error: 'User not found' });
    const { old_xp, ...user } = result.rows[0];

    try {
      await pool.query(`
        INSERT INTO public.admin_audit_logs (admin_id, action, entity_type, entity_id, old_value, new_value)
        VALUES ($1, 'xp_adjustment', 'user', $2, $3, $4)
      `, [
        req.user.id,
        userId.data,
        JSON.stringify({ xp: old_xp }),
        JSON.stringify({ xp: user.xp, delta, reason: reason ?? null }),
      ]);
    } catch (auditErr) {
      logger.warn('Failed to write XP adjustment audit log', { error: auditErr, targetUserId: userId.data });
    }

    res.json({ success: true, user });
  } catch (err) {
    logger.error('XP adjustment error:', err);
    res.status(500).json({ error: 'Failed to adjust XP' });
  }
});

// ══════════════════════════════════════════════════════════
// TASK 3: Manual Plan Override Endpoint
// ══════════════════════════════════════════════════════════
const planOverrideSchema = z.object({
  plan: z.enum(['free', 'path_pack', 'pro', 'super', 'career_accelerator']), // users_current_plan_check
  reason: z.string().trim().max(500).optional(),
});

router.put('/users/:id/plan', requireSuperAdmin, async (req: any, res: any) => {
  try {
    const userId = z.string().uuid().safeParse(req.params.id);
    if (!userId.success) return res.status(400).json({ error: 'Invalid user id' });
    const parsed = planOverrideSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid plan' });
    const { plan, reason } = parsed.data;

    const { pool } = await import('../../../config/database');
    const result = await pool.query(`
      WITH old AS (SELECT id, current_plan FROM public.users WHERE id = $2)
      UPDATE public.users u
      SET current_plan = $1, updated_at = NOW()
      FROM old
      WHERE u.id = old.id
      RETURNING u.id, u.current_plan, u.full_name, u.email, old.current_plan AS old_plan
    `, [plan, userId.data]);

    if (!result.rows[0]) return res.status(404).json({ error: 'User not found' });
    const { old_plan, ...user } = result.rows[0];

    await Promise.all([
      CacheService.delPattern(`entitlements:${userId.data}`),
      CacheService.delPattern(`content_entitlements:${userId.data}`),
      CacheService.del(`user_plan:${userId.data}`),
    ]);

    try {
      await pool.query(`
        INSERT INTO public.admin_audit_logs (admin_id, action, entity_type, entity_id, old_value, new_value)
        VALUES ($1, 'plan_override', 'user', $2, $3, $4)
      `, [
        req.user.id,
        userId.data,
        JSON.stringify({ current_plan: old_plan }),
        JSON.stringify({ current_plan: user.current_plan, reason: reason ?? null }),
      ]);
    } catch (auditErr) {
      logger.warn('Failed to write plan override audit log', { error: auditErr, targetUserId: userId.data });
    }

    res.json({ success: true, user });
  } catch (err) {
    logger.error('Plan override error:', err);
    res.status(500).json({ error: 'Failed to override plan' });
  }
});

// ══════════════════════════════════════════════════════════
// TASK 6: Manual Certificate Grant
// ══════════════════════════════════════════════════════════
const grantCertificateSchema = z.object({
  topic_name: z.string().trim().min(1).max(200),
  reason: z.string().trim().max(500).optional(),
});

router.post('/users/:id/grant-certificate', requireSuperAdmin, async (req: any, res: any) => {
  try {
    const userId = z.string().uuid().safeParse(req.params.id);
    if (!userId.success) return res.status(400).json({ error: 'Invalid user id' });
    const parsed = grantCertificateSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'topic_name required' });
    const { topic_name } = parsed.data;

    const { pool } = await import('../../../config/database');
    const code = `CERT-MANUAL-${Date.now().toString(36).toUpperCase()}`;

    // Re-granting keeps the verification code, so links already shared keep working.
    const existing = await pool.query(
      `UPDATE public.certificates SET is_valid = true, revoked_at = NULL
       WHERE user_id = $1 AND topic = $2
       RETURNING *`,
      [userId.data, topic_name]
    );
    const result = existing.rows[0] ? existing : await pool.query(
      `INSERT INTO public.certificates (user_id, topic, verification_code, is_valid, revoked_at)
       VALUES ($1, $2, $3, true, NULL)
       RETURNING *`,
      [userId.data, topic_name, code]
    );

    res.json({ success: true, certificate: result.rows[0] });
  } catch (err: any) {
    if (err?.code === '23503') return res.status(404).json({ error: 'User not found' });
    logger.error('Grant cert error:', err);
    res.status(500).json({ error: 'Failed to grant certificate' });
  }
});

// ══════════════════════════════════════════════════════════
// TASK 7: Communication Templates API
// ══════════════════════════════════════════════════════════
import { supabaseAdmin as supabase } from '../../../config/database';

router.get('/communication/templates', async (req: any, res: any) => {
  try {
    const { data } = await supabase
      .from('system_settings')
      .select('value')
      .eq('key', 'communication_templates')
      .maybeSingle();

    let templates: unknown[] = [];
    if (Array.isArray(data?.value)) {
      templates = data.value;
    } else if (data?.value && typeof data.value === 'object') {
      templates = [data.value];
    } else if (typeof data?.value === 'string') {
      try {
        const parsed = JSON.parse(data.value);
        if (Array.isArray(parsed)) templates = parsed;
      } catch {
        templates = [];
      }
    }
    res.json({ templates });
  } catch (err) {
    logger.warn('Failed to load communication templates:', err);
    res.json({ templates: [] });
  }
});

router.put('/communication/templates', requireSuperAdmin, async (req: any, res: any) => {
  try {
    const adminId = req.user.id;
    const { templates } = req.body;
    if (!Array.isArray(templates)) return res.status(400).json({ error: 'templates array required' });

    const { error } = await supabase.from('system_settings').upsert({
      key: 'communication_templates',
      value: templates,
      updated_by: adminId,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'key' });

    if (error) throw error;
    res.json({ success: true });
  } catch (err) {
    logger.error('Save templates error:', err);
    res.status(500).json({ error: 'Failed to save templates' });
  }
});

router.post('/communication/send', requireSuperAdmin, async (_req: any, res: any) => {
  return res.status(501).json({
    success: false,
    error: {
      code: 'NOT_IMPLEMENTED',
      message: 'Bulk email/WhatsApp dispatch is not configured yet.',
    },
  });
});

export default router;

