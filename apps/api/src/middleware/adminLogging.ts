
import { Request, Response, NextFunction } from 'express';
import { AuthRequest } from './auth';
import { supabase } from '../config/database';
import logger from '../config/logger';

const REDACTED = '[REDACTED]';
const MAX_REDACT_DEPTH = 20;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const SENSITIVE_NORMALIZED_RE =
    /(apikey|secret|password|passwd|authorization|privatekey|clientsecret|webhooksecret|credential|smtppass|accesskey|encryptionkey|servicerolekey|signingkey|masterkey|passphrase|cookie|^ai.*key$)/;

const SENSITIVE_SEGMENT_RE =
    /(?:^|[_-])(token|auth|pass|pwd|salt|otp|cvv|signature|dsn|jwt)(?:$|[_-])/i;

const SENSITIVE_CAMEL_RE =
    /(?:^|[a-z])(?:Token|Pass|Pwd|Auth|Secret|Salt|Otp|Jwt)(?:[A-Z]|$)/;

export function isSensitiveKey(key: string): boolean {
    if (!key) return false;
    const normalized = key.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (SENSITIVE_NORMALIZED_RE.test(normalized)) return true;
    if (SENSITIVE_SEGMENT_RE.test(key)) return true;
    if (SENSITIVE_CAMEL_RE.test(key)) return true;
    return false;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
    if (value === null || typeof value !== 'object') return false;
    const proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
}

export function redactSensitive(value: unknown, depth = 0, seen = new WeakSet<object>()): unknown {
    if (value === null || value === undefined) return value;
    if (typeof value !== 'object') return value;
    if (value instanceof Date) return value.toISOString();
    if (Buffer.isBuffer(value)) return REDACTED;
    if (depth >= MAX_REDACT_DEPTH) return '[Truncated]';
    if (seen.has(value as object)) return '[Circular]';

    seen.add(value as object);
    try {
        if (Array.isArray(value)) {
            return value.map((item) => redactSensitive(item, depth + 1, seen));
        }
        if (!isPlainObject(value)) {
            return String(value);
        }

        const keyField = typeof value.key === 'string' ? value.key : null;
        const nameField = typeof value.name === 'string' ? value.name : null;
        const redactValueField = Boolean(
            (keyField && isSensitiveKey(keyField)) || (nameField && isSensitiveKey(nameField))
        );

        const out: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(value)) {
            if (isSensitiveKey(k) || (redactValueField && k === 'value')) {
                out[k] = REDACTED;
            } else {
                out[k] = redactSensitive(v, depth + 1, seen);
            }
        }
        return out;
    } finally {
        seen.delete(value as object);
    }
}

function redactUrl(rawUrl: string): string {
    const qIdx = rawUrl.indexOf('?');
    if (qIdx < 0) return rawUrl;
    const path = rawUrl.slice(0, qIdx);
    const params = new URLSearchParams(rawUrl.slice(qIdx + 1));
    for (const key of Array.from(params.keys())) {
        if (isSensitiveKey(key)) {
            params.set(key, REDACTED);
        }
    }
    const qs = params.toString();
    return qs ? `${path}?${qs}` : path;
}

/**
 * Middleware to capture and log admin mutations to admin_logs table.
 * Hooks into res.send to only log successful operations.
 */
export const adminLogging = async (req: Request, res: Response, next: NextFunction) => {
    // Only log mutations (POST, PUT, DELETE, PATCH)
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
        const originalSend = res.send;

        // Wrap res.send to capture the response status
        res.send = function (body) {
            const adminId = (req as AuthRequest).user?.id;
            const action = `${req.method} ${redactUrl(req.originalUrl)}`;

            // Extract resource details from URL: /api/admin/problems/:id -> problems, :id
            const pathParts = req.originalUrl.split('?')[0].split('/');
            const resourceType = pathParts[3] || 'unknown';
            const resourceId = req.params.id || pathParts[4] || null;

            // Only log successful operations (2xx statuses)
            if (adminId && res.statusCode >= 200 && res.statusCode < 300) {
                // Determine resource_id more intelligently if not in params
                let finalResourceId = resourceId;

                // If the response body has an id (e.g. from POST), use that
                if (!finalResourceId && body) {
                    try {
                        const parsedBody = typeof body === 'string' ? JSON.parse(body) : body;
                        if (parsedBody && parsedBody.id) {
                            finalResourceId = parsedBody.id;
                        }
                    } catch (e) {
                        // Not JSON or parse failed, stick with URL resourceId
                    }
                }

                // Snapshot and redact synchronously before async insert
                const redactedBody = redactSensitive(req.body);
                const validResourceId =
                    typeof finalResourceId === 'string' && UUID_RE.test(finalResourceId)
                        ? finalResourceId
                        : null;

                // Fire and forget logging
                (async () => {
                    try {
                        const { error } = await supabase.from('admin_logs').insert({
                            admin_id: adminId,
                            action,
                            resource_type: resourceType,
                            resource_id: validResourceId,
                            new_value: redactedBody,
                            ip_address: req.ip,
                            user_agent: req.get('User-Agent'),
                            created_at: new Date().toISOString()
                        });
                        if (error) logger.error('Failed to log admin action to DB:', error);
                    } catch (err) {
                        logger.error('Error logging admin action:', err);
                    }
                })();
            }

            return originalSend.apply(res, arguments as any);
        };
    }
    next();
};
