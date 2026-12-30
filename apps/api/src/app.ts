import express from 'express';
// Must load before any routes: forwards rejected promises from async handlers
// to the global error handler instead of crashing the process.
import 'express-async-errors';
import cors from 'cors';
import './workers/email.worker';
import './workers/verification.worker';
import './workers/build-verification.worker';
// Referral activation, commissions and subscription expiry: queued by payments, and
// until now never processed because this worker was not started.
import './workers/monetization.worker';
import helmet from 'helmet';
import compression from 'compression';
import { authenticateUser } from './middleware/auth';
import logger from './config/logger';
import { requestTracer, requestContext } from './middleware/requestTracer';
import { env } from './config/env';
import { metricsMiddleware, renderPrometheusMetrics } from './observability/metrics';
import { pool } from './config/database';
import redis from './config/redis';

import routes from './modules/core/routes/index';

import { isCollegePortalOrigin } from './utils/collegeOrigin';
import { maintenanceGate } from './middleware/controlGates';
import { apiIpCeiling } from './middleware/rateLimit';

const app = express();

// Trust reverse proxy (like nginx, Caddy) to get correct client IP
app.set('trust proxy', 1);

// ──────────────────────────────────────────────────────────
// Security & parsing
// ──────────────────────────────────────────────────────────
// ── CORS: only allow known origins ──────────────────────────
const ALLOWED_ORIGINS = [
  'https://learninghaven.in',
  'https://www.learninghaven.in',
  'https://admin.learninghaven.in',
  'https://app.learninghaven.in',
  // Add any other production origins here
];

if (env.NODE_ENV !== 'production') {
  ALLOWED_ORIGINS.push(
    'http://localhost:5173',
    'http://localhost:5174',
    'http://localhost:5175',
    'http://localhost:5176',
    'http://localhost:3000',
    'http://127.0.0.1:5173',
    'http://127.0.0.1:5174',
  );
}

app.use(
  cors({
    origin: (origin, callback) => {
      // Allow requests with no origin (server-to-server, Postman, curl)
      if (!origin) return callback(null, true);
      if (ALLOWED_ORIGINS.includes(origin)) return callback(null, true);
      if (isCollegePortalOrigin(origin)) return callback(null, true);
      // In local development / tests, allow localhost and private/Tailscale (CGNAT 100.64.0.0/10 & *.ts.net) origins
      if (
        (env.NODE_ENV === 'development' || env.NODE_ENV === 'test') &&
        /^https?:\/\/(localhost|127\.0\.0\.1|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d{1,3}\.\d{1,3}|[a-z0-9-]+(?:\.[a-z0-9-]+)*\.ts\.net)(:\d{1,5})?$/i.test(origin)
      ) {
        return callback(null, true);
      }
      return callback(null, false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key', 'X-Request-ID', 'X-Device-Id', 'X-Device-Info'],
  })
);
app.use(helmet());
app.use(compression());

// Payload size limits — prevent abuse
app.use(
  express.json({
    limit: '1mb',
    verify: (req: any, _res, buf) => {
      req.rawBody = buf;
    },
  })
);
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// ──────────────────────────────────────────────────────────
// Request tracing & logging
// ──────────────────────────────────────────────────────────
app.use(requestTracer);
app.use(metricsMiddleware);

app.use((req: express.Request, res: express.Response, next: express.NextFunction) => {
    const start = Date.now();
    res.on('finish', () => {
        const duration = Date.now() - start;
        const moduleMatch = req.originalUrl.match(/^\/api\/([^\/?]+)/);
        const module = moduleMatch ? moduleMatch[1] : 'core';
        
        const userId = (req as any).user?.id || requestContext.getStore()?.userId;
        
        const safePath = req.originalUrl.split('?')[0];
        logger.info('HTTP Request', {
            action: `${req.method} ${safePath}`,
            module,
            duration,
            status: res.statusCode,
            userId,
        });
    });
    next();
});

// ──────────────────────────────────────────────────────────
// Routes
// ──────────────────────────────────────────────────────────
// Maintenance mode (admin control centre): learners get a 503; staff and webhooks pass.
// Flood ceiling per IP (high enough for a college lab behind one address).
app.use('/api', apiIpCeiling);
app.use(maintenanceGate);
app.use('/api', routes);

app.get('/', (req, res) => {
    const { code, state } = req.query;
    if (
        typeof code === 'string' &&
        typeof state === 'string' &&
        code.length > 0 &&
        state.length > 0
    ) {
        const qs = new URLSearchParams({ code, state });
        return res.redirect(302, `/api/v1/apprenticeship/auth/github/callback?${qs.toString()}`);
    }
    res.send('Learning Haven API v2.0 is running');
});

app.get('/api/health', async (req, res) => {
    const pingRedis = async (): Promise<'ok' | 'degraded'> => {
        let timer: ReturnType<typeof setTimeout> | undefined;
        try {
            const pong = await Promise.race([
                redis.ping(),
                new Promise<string>((_, reject) => {
                    timer = setTimeout(() => reject(new Error('redis ping timeout')), 1000);
                }),
            ]);
            return pong === 'PONG' ? 'ok' : 'degraded';
        } catch {
            return 'degraded';
        } finally {
            if (timer) clearTimeout(timer);
        }
    };
    try {
        const [, redisStatus] = await Promise.all([pool.query('SELECT 1'), pingRedis()]);
        res.json({ status: 'ok', db: 'ok', redis: redisStatus, timestamp: new Date().toISOString() });
    } catch (err) {
        logger.error('Health check DB ping failed', err);
        res.status(503).json({ status: 'error', db: 'unreachable', timestamp: new Date().toISOString() });
    }
});

app.get('/metrics', (req, res) => {
    if (env.METRICS_SECRET_TOKEN) {
        const token = req.headers.authorization?.replace(/^Bearer\s+/i, '');
        if (token !== env.METRICS_SECRET_TOKEN) {
            return res.status(401).json({
                success: false,
                error: { code: 'UNAUTHORIZED', message: 'Unauthorized' },
            });
        }
    } else if (process.env.NODE_ENV === 'production') {
        return res.status(503).json({
            success: false,
            error: { code: 'METRICS_DISABLED', message: 'METRICS_SECRET_TOKEN is not configured' },
        });
    }

    res.setHeader('Content-Type', 'text/plain; version=0.0.4');
    res.send(renderPrometheusMetrics());
});

// Protected Route Example
app.get('/api/protected', authenticateUser, (req, res) => {
    res.json({ message: 'You are authenticated', user: (req as any).user });
});

// JSON 404 for unmatched /api/* routes (avoid Express HTML error pages)
app.use('/api', (_req, res) => {
    return res.status(404).json({
        success: false,
        error: { code: 'NOT_FOUND', message: 'Endpoint not found' },
    });
});

// ──────────────────────────────────────────────────────────
// Global error handler
// Never leak stack traces or internal error details to clients.
// ──────────────────────────────────────────────────────────
app.use((err: Error & { status?: number; statusCode?: number; type?: string }, req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (res.headersSent) return next(err);

    if (err?.type === 'entity.parse.failed' || err?.status === 400 || err?.statusCode === 400) {
        return res.status(400).json({
            success: false,
            error: { code: 'BAD_REQUEST', message: 'Malformed request body' },
        });
    }
    if (err?.type === 'entity.too.large' || err?.status === 413 || err?.statusCode === 413) {
        return res.status(413).json({
            success: false,
            error: { code: 'PAYLOAD_TOO_LARGE', message: 'Request body exceeds maximum allowed size' },
        });
    }

    logger.error({
        message: err.message,
        stack: process.env.NODE_ENV === 'production' ? '[REDACTED]' : err.stack,
        requestId: req.headers['x-request-id'],
        path: req.path,
        method: req.method,
    });

    return res.status(500).json({
        success: false,
        error: {
            code: 'INTERNAL_SERVER_ERROR',
            message:
                process.env.NODE_ENV === 'production'
                    ? 'An unexpected error occurred'
                    : err.message,
        },
    });
});

export default app;
