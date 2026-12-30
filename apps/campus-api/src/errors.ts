import { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { logger } from './logger';

export class HttpError extends Error {
  constructor(public status: number, message: string, public details?: unknown, public code?: string) {
    super(message);
  }
}

export const notFound = (what = 'Not found') => new HttpError(404, what);
export const forbidden = (why = 'You do not have access to this.') => new HttpError(403, why);
export const badRequest = (why: string, details?: unknown) => new HttpError(400, why, details);
export const conflict = (why: string, details?: unknown) => new HttpError(409, why, details);

const STATUS_CODES: Record<number, string> = {
  400: 'BAD_REQUEST',
  401: 'UNAUTHORIZED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
  413: 'PAYLOAD_TOO_LARGE',
  422: 'UNPROCESSABLE',
  423: 'LOCKED',
  429: 'RATE_LIMITED',
  503: 'SERVICE_UNAVAILABLE',
};

const codeForStatus = (status: number) => STATUS_CODES[status] ?? (status >= 500 ? 'INTERNAL_ERROR' : 'REQUEST_ERROR');
const requestIdOf = (req: Request, res: Response): string | undefined =>
  typeof res.locals.requestId === 'string'
    ? res.locals.requestId
    : typeof req.headers['x-request-id'] === 'string'
      ? req.headers['x-request-id']
      : undefined;

// Postgres errors that mean "the database refused this on purpose".
const PG_ERRORS: Record<string, [number, string]> = {
  '42501': [403, 'You do not have access to this.'], // RLS / privilege
  '23001': [409, 'This record cannot be changed because it is locked or referenced.'], // restrict_violation
  '23505': [409, 'That already exists.'],
  '23503': [400, 'That refers to something that does not exist or belongs to another college.'],
  '23514': [400, 'That value is not allowed.'],
  '22P02': [400, 'Invalid identifier.'],
};

export function errorHandler(err: unknown, req: Request, res: Response, next: NextFunction) {
  if (res.headersSent) return next(err);
  const requestId = requestIdOf(req, res);

  if (err instanceof HttpError) {
    const code = err.code ?? codeForStatus(err.status);
    const cleanPath = (req.originalUrl || req.url || '').split('?')[0];
    if (err.status >= 500) {
      logger.error('Campus API service error', { status: err.status, code, path: cleanPath, message: err.message });
    } else if (err.status !== 401) {
      logger.warn('Campus API request rejected', { status: err.status, code, path: cleanPath, message: err.message });
    }
    return res.status(err.status).json({
      error: err.message,
      code,
      requestId,
      retryable: err.status === 429 || err.status === 503,
      ...(err.details ? { details: err.details } : {}),
    });
  }
  if (err instanceof ZodError) {
    const flattened = err.flatten().fieldErrors;
    logger.warn('Campus API validation error', {
      status: 400,
      code: 'VALIDATION_ERROR',
      path: (req.originalUrl || req.url || '').split('?')[0],
      fields: Object.keys(flattened),
    });
    return res.status(400).json({
      error: 'Some fields are invalid.',
      code: 'VALIDATION_ERROR',
      requestId,
      retryable: false,
      details: flattened,
    });
  }
  const code = (err as { code?: string })?.code;
  if (code && PG_ERRORS[code]) {
    let [status, message] = PG_ERRORS[code];
    // Trigger messages (e.g. "This test is not available to this college") are written for people.
    const pgMessage = (err as { message?: string }).message;
    if (code === '23001' && pgMessage && /\block(?:ed)?\b/i.test(pgMessage)) {
      status = 423;
      message = pgMessage.includes('violates') ? 'This record is locked and cannot be modified.' : pgMessage;
    }
    const useOwn = (code === '23514' || (code === '23001' && status === 409)) && pgMessage && !pgMessage.includes('violates');
    logger.warn('Campus API database constraint rejected', {
      pgCode: code,
      status,
      path: (req.originalUrl || req.url || '').split('?')[0],
      message: useOwn ? pgMessage : message,
    });
    return res.status(status).json({
      error: useOwn ? pgMessage : message,
      code: codeForStatus(status),
      requestId,
      retryable: false,
    });
  }

  logger.error('Unhandled Campus API error', {
    path: (req.originalUrl || req.url || '').split('?')[0],
    err,
  });
  return res.status(500).json({
    error: 'Something went wrong. Please try again.',
    code: 'INTERNAL_ERROR',
    requestId,
    retryable: false,
  });
}
