import { z, type ZodSchema } from 'zod';
import type { Request, Response, NextFunction } from 'express';
import { fail } from '../apprenticeship/http';
import { parseGitHubRepoRef } from '../github/github.service';

const LANGUAGE_KEY_RE = /^[a-z][a-z0-9_-]{0,31}$/;

export const vibeSubmitBodySchema = z.object({
  submission_source: z.enum(['github_push', 'live_url']).optional(),
  submission_ref: z.string().trim().min(1, 'submission_ref is required').max(2048),
});

export const vibeSubmitParamsSchema = z.object({
  enrollmentId: z.string().trim().min(1, 'enrollmentId is required').max(128),
  stageId: z.string().trim().min(1, 'stageId is required').max(128),
});

export const enrollmentOnlyParamsSchema = z.object({
  enrollmentId: z.string().uuid('enrollmentId must be a valid UUID'),
});

export const enrollmentStageParamsSchema = z.object({
  enrollmentId: z.string().uuid('enrollmentId must be a valid UUID'),
  stageId: z.string().uuid('stageId must be a valid UUID'),
});

const fileMapSchema = z
  .record(z.string().min(1).max(200), z.string().max(150_000))
  .refine((m) => Object.keys(m).length >= 1 && Object.keys(m).length <= 64, {
    message: 'Provide between 1 and 64 source files',
  });

export const editorDraftBodySchema = z.object({
  files: fileMapSchema,
  lessonId: z.string().trim().min(1).max(120).optional(),
  stageId: z.string().uuid().optional(),
});

export const editorSubmitBodySchema = z.object({
  files: fileMapSchema,
  mode: z.enum(['run', 'submit']).default('submit'),
  lessonId: z.string().trim().min(1).max(120).optional(),
});

export const unlockStageSolutionBodySchema = z
  .object({
    lessonId: z.string().trim().min(1).max(120).optional(),
  })
  .optional()
  .default({});

export const breakExplainBodySchema = z.object({
  answers: z.array(z.number().int().min(0).max(10)).min(2).max(5),
});

export const celebrateParamsSchema = z.object({
  slug: z.string().trim().min(1, 'slug is required').max(160),
  stageNumber: z.string().regex(/^\d+$/, 'Invalid stage number').refine((v) => parseInt(v, 10) >= 1, 'Invalid stage number'),
});

export const celebrateBodySchema = z
  .object({
    language: z.string().trim().min(1).max(32).optional(),
    enrollment_id: z.string().uuid('enrollment_id must be a valid UUID').optional(),
  })
  .optional()
  .default({});

/**
 * Validate a Build Haven route segment with Zod and return HTTP 400 using the
 * module's standard `{ success: false, error, code }` envelope on failure.
 */
export function validateBuildRequest(schema: ZodSchema, source: 'body' | 'params' | 'query' = 'body') {
  return (req: Request, res: Response, next: NextFunction) => {
    const input = source === 'body' && req.body === undefined ? {} : req[source];
    const parsed = schema.safeParse(input);
    if (!parsed.success) {
      const issues = parsed.error.issues || [];
      const details = issues.map((issue) => ({
        field: issue.path.join('.'),
        message: issue.message,
      }));
      const message = details[0]
        ? (details[0].field ? `${details[0].field}: ${details[0].message}` : details[0].message)
        : 'Validation failed';
      return res.status(400).json(fail(message, 'E_BUILD_400', details));
    }
    (req as any)[source] = parsed.data;
    return next();
  };
}

export function validateBuildLanguageKey(language: string): string | null {
  const key = String(language || '').trim().toLowerCase();
  if (!key) return 'Language key is required';
  if (key.includes(',') || key.includes(' ')) {
    return 'Use one language per row (e.g. "python", not "python,nodejs"). Add separate language entries instead.';
  }
  if (!LANGUAGE_KEY_RE.test(key)) {
    return 'Language key must be lowercase alphanumeric (hyphens/underscores allowed), max 32 characters';
  }
  return null;
}

export function validateStarterRepoUrl(url: string): string | null {
  try {
    parseGitHubRepoRef(url);
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : 'Invalid starter repository URL';
  }
}

export function validateBuildLanguageConfig(input: {
  language: string;
  starter_repo_url: string;
  docker_test_image?: string | null;
}): string | null {
  const langErr = validateBuildLanguageKey(input.language);
  if (langErr) return langErr;

  const repoErr = validateStarterRepoUrl(input.starter_repo_url);
  if (repoErr) return repoErr;

  return null;
}
