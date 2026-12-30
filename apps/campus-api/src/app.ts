import crypto from 'crypto';
import express, { Request, Response, NextFunction } from 'express';
import 'express-async-errors';
import cors from 'cors';
import helmet from 'helmet';
import { requireUser } from './auth';
import { requireActiveCollege } from './collegeStatus';
import { moduleSwitch, rejectSuspended, requireOrgModule } from './controls';
import { pool } from './db';
import { allowOrigin, env } from './env';
import { errorHandler, HttpError } from './errors';
import { campusRequestContext, deriveCampusModule, logger } from './logger';
import { analyticsRouter } from './routes/analytics';
import { assignmentsRouter } from './routes/assignments';
import { communityRouter } from './routes/community';
import { orgModulesRouter, platformModulesRouter } from './routes/modules';
import { academicRouter } from './routes/academic';
import { rolesRouter } from './routes/roles';
import { questionBankRouter } from './routes/questionBank';
import { questionTypesRouter } from './routes/questionTypes';
import { examBuilderRouter } from './routes/examBuilder';
import { deliveryRouter } from './routes/delivery';
import { opsRouter } from './routes/ops';
import { evaluationRouter } from './routes/evaluation';
import { resultsRouter } from './routes/results';
import { securityRouter } from './routes/security';
import { analyticsV2Router } from './routes/analyticsV2';
import { placementV2Router } from './routes/placementV2';
import { notificationsV2Router } from './routes/notificationsV2';
import { integrationsRouter } from './routes/integrations';
import { complianceRouter } from './routes/compliance';
import { filesRouter } from './routes/files';
import { sebRouter } from './routes/seb';
import { requireApiKey, type ApiKeyRequest } from './middleware/apiKeyAuth';
import { asSystem } from './db';
import { contentRouter } from './routes/content';
import { drivesRouter } from './routes/drives';
import { runScheduler } from './services/notify';
import { courseAssignmentsRouter, orgCoursesRouter } from './routes/courses';
import { meRouter } from './routes/me';
import { myJoinRequestsRouter, orgJoinRequestsRouter } from './routes/joinRequests';
import { orgRouter } from './routes/org';
import { platformRouter } from './routes/platform';
import { publicRouter } from './routes/public';
import { studentRouter } from './routes/student';
import { testsRouter } from './routes/tests';

export const app = express();

// Bounded in-memory sliding-window limiter (no external dependency).
function ipRateLimit(max: number, windowMs: number, maxEntries = 20_000) {
  const hits = new Map<string, number[]>();
  const timer = setInterval(() => {
    const cutoff = Date.now() - windowMs;
    for (const [key, timestamps] of hits) {
      const fresh = timestamps.filter((t) => t > cutoff);
      if (fresh.length === 0) hits.delete(key);
      else hits.set(key, fresh);
    }
  }, windowMs);
  timer.unref?.();

  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    const cutoff = now - windowMs;
    const key = req.ip || 'unknown';
    const recent = (hits.get(key) ?? []).filter((t) => t > cutoff);
    if (recent.length >= max) {
      const retryAfterSec = Math.max(1, Math.ceil((recent[0] + windowMs - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        error: 'Too many requests. Please try again later.',
        code: 'RATE_LIMITED',
        requestId: res.locals.requestId,
        retryable: true,
      });
    }
    recent.push(now);
    if (!hits.has(key) && hits.size >= maxEntries) {
      const oldest = hits.keys().next().value;
      if (oldest !== undefined) hits.delete(oldest);
    }
    hits.set(key, recent);
    next();
  };
}

function safeSecretEqual(expected: string, provided: string | undefined): boolean {
  if (!provided) return false;
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(provided, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

app.set('trust proxy', 1);
app.use((req, res, next) => {
  const incoming = req.header('x-request-id');
  const requestId = incoming && /^[a-zA-Z0-9._-]{1,128}$/.test(incoming) ? incoming : crypto.randomUUID();
  res.locals.requestId = requestId;
  res.setHeader('X-Request-Id', requestId);

  const orgMatch = /^\/campus\/v1\/(?:orgs|platform\/colleges)\/([0-9a-f-]{36})\b/i.exec(req.originalUrl || '');
  const startedAt = Date.now();
  campusRequestContext.run({ requestId, ...(orgMatch ? { orgId: orgMatch[1] } : {}) }, () => {
    res.on('finish', () => {
      const cleanPath = (req.originalUrl || req.url || '').split('?')[0];
      if (cleanPath === '/health' && res.statusCode < 400) return;
      const durationMs = Date.now() - startedAt;
      const meta = {
        action: `${req.method} ${cleanPath}`,
        module: deriveCampusModule(cleanPath),
        status: res.statusCode,
        durationMs,
        ip: req.ip ? req.ip.replace(/^::ffff:/, '') : undefined,
      };
      if (res.statusCode >= 500) logger.error('HTTP Request', meta);
      else if (res.statusCode >= 400) logger.warn('HTTP Request', meta);
      else logger.info('HTTP Request', meta);
    });
    next();
  });
});
app.use(helmet());
app.use(cors({ origin: allowOrigin, credentials: false, methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] }));
app.use(express.json({ limit: '3mb' })); // roster CSVs travel as JSON text

app.get('/health', (_req, res) => res.json({ status: 'ok' }));

app.get('/ready', async (_req, res) => {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      pool.query('SELECT 1'),
      new Promise((_, reject) => {
        timeout = setTimeout(() => reject(new Error('DB readiness ping timed out')), 2000);
      }),
    ]);
    return res.json({ status: 'ok', db: 'ok' });
  } catch {
    return res.status(503).json({ status: 'error', db: 'unreachable' });
  } finally {
    if (timeout) clearTimeout(timeout);
  }
});

// Reminders and email, for a cron service (or a timer in server.ts). Not a user route.
app.post('/campus/internal/scheduler', ipRateLimit(30, 60_000), async (req, res) => {
  if (!env.CRON_SECRET || !safeSecretEqual(env.CRON_SECRET, req.header('x-cron-secret'))) {
    return res.status(401).json({
      error: 'Unauthorized',
      code: 'UNAUTHORIZED',
      requestId: res.locals.requestId,
      retryable: false,
    });
  }
  res.json(await runScheduler());
});

// Before sign-in: a college's name and branding for its portal address (vit.forge.com).
app.use('/campus/v1/public', ipRateLimit(120, 60_000), publicRouter);

const api = express.Router();
api.use(ipRateLimit(1200, 60_000));
api.use(requireUser, rejectSuspended);
api.use('/me', meRouter);
api.use('/my/college-join-requests', myJoinRequestsRouter);
api.use('/my', studentRouter);
api.use('/my', deliveryRouter);
api.use('/my', resultsRouter);
api.use('/platform', platformRouter);
api.use('/platform', platformModulesRouter);
api.use('/orgs/:orgId', requireActiveCollege);
api.use('/orgs/:orgId/join-requests', orgJoinRequestsRouter);
api.use('/orgs/:orgId/modules', orgModulesRouter);
api.use('/orgs/:orgId/academic', academicRouter);
api.use('/orgs/:orgId/roles', rolesRouter);
api.use('/orgs/:orgId', orgRouter);
api.use('/orgs/:orgId/question-bank', requireOrgModule('question-bank'), questionBankRouter);
api.use('/orgs/:orgId/question-types', requireOrgModule('question-bank'), questionTypesRouter);
api.use('/orgs/:orgId/tests', requireOrgModule('question-bank'), testsRouter);
api.use('/orgs/:orgId/exam-builder', requireOrgModule('exam-builder'), examBuilderRouter);
api.use('/orgs/:orgId/delivery', deliveryRouter);
api.use('/orgs/:orgId/ops', requireOrgModule('exam-ops'), opsRouter);
api.use('/orgs/:orgId/evaluation', requireOrgModule('evaluation'), evaluationRouter);
api.use('/orgs/:orgId/results', requireOrgModule('results'), resultsRouter);
api.use('/orgs/:orgId/security', securityRouter);
api.use('/orgs/:orgId/security', sebRouter);
api.use('/orgs/:orgId/files', filesRouter);
api.use('/orgs/:orgId/assignments', assignmentsRouter);
api.use('/orgs/:orgId/courses', orgCoursesRouter);
api.use('/orgs/:orgId/analytics', requireOrgModule('analytics'), analyticsRouter);
api.use('/orgs/:orgId/analytics-v2', requireOrgModule('analytics'), analyticsV2Router);
api.use('/orgs/:orgId/drives', requireOrgModule('placement'), drivesRouter);
api.use('/orgs/:orgId/placement-v2', requireOrgModule('placement'), placementV2Router);
api.use('/orgs/:orgId/notifications', requireOrgModule('notifications'), notificationsV2Router);
api.use('/orgs/:orgId/integrations', requireOrgModule('integrations'), integrationsRouter);
api.use('/orgs/:orgId/compliance', complianceRouter);
api.use('/orgs/:orgId/course-assignments', courseAssignmentsRouter);
api.use('/orgs/:orgId/content', contentRouter);
// The college's community (students and staff of that college).
api.use('/community/:orgId', moduleSwitch('module.community'), communityRouter);
// Scoped organization API key routes (X-API-Key header; zero Supabase JWT required).
const publicApi = express.Router();
publicApi.use(ipRateLimit(300, 60_000));
publicApi.get('/orgs/:orgId/assignments', requireApiKey('assignments:read'), async (req, res) => {
  const orgId = (req as ApiKeyRequest).apiKey!.orgId;
  const rows = await asSystem(async (db) => (await db.query(
    `select id, title, exam_type as "examType", status, opens_at as "opensAt", closes_at as "closesAt", duration_seconds as "durationSeconds"
       from campus.assignments
      where org_id = $1
      order by created_at desc
      limit 100`,
    [orgId]
  )).rows);
  res.json({ orgId, items: rows });
});
publicApi.get('/orgs/:orgId/results', requireApiKey('results:read'), async (req, res) => {
  const orgId = (req as ApiKeyRequest).apiKey!.orgId;
  const rows = await asSystem(async (db) => (await db.query(
    `select assignment_id as "assignmentId", student_id as "studentId", total_marks as "totalMarks",
            max_marks as "maxMarks", percent, letter_grade as "letterGrade", grade_point as "gradePoint",
            passed, updated_at as "updatedAt"
       from campus.result_records
      where org_id = $1 and withheld = false
      order by updated_at desc
      limit 200`,
    [orgId]
  )).rows);
  res.json({ orgId, items: rows });
});
app.use('/campus/v1/public-api', publicApi);

app.use('/campus/v1', api);

app.use((_req, _res, next) => next(new HttpError(404, 'Not found')));
app.use(errorHandler);
