import fs from 'fs';
import path from 'path';
import { pool } from '../../../config/database';
import redis from '../../../config/redis';
import { env } from '../../../config/env';
import logger from '../../../config/logger';

const REDIS_PING_TIMEOUT_MS = 1000;

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
    promise.catch(() => {});
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
        if (typeof timer.unref === 'function') timer.unref();
    });
    try {
        return await Promise.race([promise, timeout]);
    } finally {
        if (timer) clearTimeout(timer);
    }
}

function formatUptime(seconds: number): string {
    const s = Math.max(0, Math.floor(seconds));
    const days = Math.floor(s / 86400);
    const hours = Math.floor((s % 86400) / 3600);
    const mins = Math.floor((s % 3600) / 60);
    if (days > 0) return `${days}d ${hours}h`;
    if (hours > 0) return `${hours}h ${mins}m`;
    return `${mins}m ${s % 60}s`;
}

export class AdminHealthService {
    static async getSystemHealth() {
        // Ping Database
        let dbStatus: 'operational' | 'down' | 'unconfigured' = 'unconfigured';
        let dbPing: number | null = null;
        if (env.DATABASE_URL) {
            const dbStart = Date.now();
            try {
                await pool.query('SELECT 1');
                dbPing = Date.now() - dbStart;
                dbStatus = 'operational';
            } catch {
                dbStatus = 'down';
            }
        }

        // Ping Redis directly (avoid CacheService.get which swallows errors)
        let cacheStatus: 'operational' | 'down' | 'unconfigured' = 'unconfigured';
        let cachePing: number | null = null;
        if (env.REDIS_URL) {
            const cacheStart = Date.now();
            try {
                // config/redis.ts sets maxRetriesPerRequest: null for BullMQ, so bound ping wait here.
                await withTimeout(Promise.resolve(redis.ping()), REDIS_PING_TIMEOUT_MS, 'Redis health ping');
                cachePing = Date.now() - cacheStart;
                cacheStatus = 'operational';
            } catch {
                cacheStatus = 'down';
            }
        }

        // Check Judge0 if configured
        let judge0Status: 'operational' | 'down' | 'unconfigured' = 'unconfigured';
        let judge0Ping: number | null = null;
        const judge0Url = process.env.JUDGE0_URL || env.JUDGE0_URL;
        if (judge0Url) {
            const jStart = Date.now();
            try {
                const token = process.env.JUDGE0_AUTH_TOKEN || env.JUDGE0_AUTH_TOKEN;
                const res = await fetch(`${judge0Url.replace(/\/+$/, '')}/about`, {
                    headers: token ? { 'X-Auth-Token': token } : {},
                    signal: AbortSignal.timeout(3000),
                });
                judge0Ping = Date.now() - jStart;
                judge0Status = res.ok ? 'operational' : 'down';
            } catch {
                judge0Status = 'down';
            }
        }

        // Read recent errors from today's error log file if present
        let recentErrors: any[] = [];
        try {
            const dateStr = new Date().toISOString().split('T')[0];
            const logPath = path.join(process.cwd(), 'logs', `error-${dateStr}.log`);
            if (fs.existsSync(logPath)) {
                const logs = fs.readFileSync(logPath, 'utf8').split('\n').filter(Boolean);
                recentErrors = logs.slice(-10).flatMap((log, idx) => {
                    try {
                        const parsed = JSON.parse(log);
                        return [{
                            id: parsed.requestId || idx,
                            service: parsed.service || 'Core API',
                            message: parsed.message,
                            time: parsed.timestamp,
                            level: parsed.level === 'error' ? 'critical' : 'warning',
                        }];
                    } catch {
                        return [];
                    }
                }).reverse();
            }
        } catch {
            logger.warn('Failed to read error logs for health monitor');
        }

        const systemDegraded = dbStatus === 'down' || cacheStatus === 'down' || judge0Status === 'down';

        return {
            status: systemDegraded ? 'degraded' : 'operational',
            services: [
                { name: 'Core API', status: 'operational', uptime: formatUptime(process.uptime()), ping: '—' },
                { name: 'Database', status: dbStatus, uptime: '—', ping: dbPing !== null ? `${dbPing}ms` : '—' },
                { name: 'Redis / Cache', status: cacheStatus, uptime: '—', ping: cachePing !== null ? `${cachePing}ms` : '—' },
                { name: 'Judge0', status: judge0Status, uptime: '—', ping: judge0Ping !== null ? `${judge0Ping}ms` : '—' },
            ],
            errors: recentErrors,
            responseTimes: [],
            currentLatencyMs: {
                db: dbPing,
                redis: cachePing,
                judge0: judge0Ping,
            },
        };
    }
}
