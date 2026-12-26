import { Request, Response } from 'express';
import { z } from 'zod';
import logger from '../../../config/logger';
import {
  AdminExamCategoriesService,
  AdminTestSeriesCatalogService,
  AdminTestsService,
  AdminQuestionBankService,
} from './admin-testseries.service';

const uuidSchema = z.string().uuid();
const dateStringSchema = z.string().refine((v) => !Number.isNaN(Date.parse(v)), 'Invalid date string');
const httpUrlSchema = z.string().url().refine((v) => {
  try {
    const protocol = new URL(v).protocol;
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
}, 'URL must use http or https');

const createExamCategorySchema = z.object({
  slug: z.string().trim().min(1).max(120).optional(),
  name: z.string().trim().min(1).max(200),
  description: z.string().max(2000).nullable().optional(),
  iconUrl: httpUrlSchema.nullable().optional(),
  sortOrder: z.number().int().min(0).max(10000).optional(),
}).strict();

const updateExamCategorySchema = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  description: z.string().max(2000).nullable().optional(),
  iconUrl: httpUrlSchema.nullable().optional(),
  isActive: z.boolean().optional(),
  sortOrder: z.number().int().min(0).max(10000).optional(),
}).strict();

const createSeriesSchema = z.object({
  examCategoryId: z.string().uuid(),
  slug: z.string().trim().min(1).max(120).optional(),
  title: z.string().trim().min(1).max(250),
  description: z.string().max(4000).nullable().optional(),
  year: z.number().int().min(2000).max(2100).nullable().optional(),
  isFree: z.boolean().optional(),
  price: z.number().finite().min(0).max(1_000_000).optional(),
}).strict();

const updateSeriesSchema = z.object({
  title: z.string().trim().min(1).max(250).optional(),
  description: z.string().max(4000).nullable().optional(),
  year: z.number().int().min(2000).max(2100).nullable().optional(),
  isFree: z.boolean().optional(),
  price: z.number().finite().min(0).max(1_000_000).optional(),
  isPublished: z.boolean().optional(),
}).strict();

const createTestSchema = z.object({
  testSeriesId: z.string().uuid().nullable().optional(),
  slug: z.string().trim().min(1).max(150).optional(),
  title: z.string().trim().min(1).max(250),
  instructions: z.string().max(10000).nullable().optional(),
  durationSeconds: z.number().int().min(60).max(86400),
  isSectional: z.boolean().optional(),
  sectionTimeLocked: z.boolean().optional(),
  isFree: z.boolean().optional(),
  releaseAt: dateStringSchema.nullable().optional(),
  sortOrder: z.number().int().min(0).max(10000).optional(),
}).strict();

const updateTestSchema = z.object({
  title: z.string().trim().min(1).max(250).optional(),
  instructions: z.string().max(10000).nullable().optional(),
  durationSeconds: z.number().int().min(60).max(86400).optional(),
  isSectional: z.boolean().optional(),
  sectionTimeLocked: z.boolean().optional(),
  isFree: z.boolean().optional(),
  releaseAt: dateStringSchema.nullable().optional(),
  isPublished: z.boolean().optional(),
  sortOrder: z.number().int().min(0).max(10000).optional(),
}).strict();

const addSectionSchema = z.object({
  name: z.string().trim().min(1).max(200),
  durationSeconds: z.number().int().min(60).max(86400).nullable().optional(),
  sortOrder: z.number().int().min(0).max(10000).optional(),
}).strict();

const updateSectionSchema = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  durationSeconds: z.number().int().min(60).max(86400).nullable().optional(),
  sortOrder: z.number().int().min(0).max(10000).optional(),
}).strict();

const attachQuestionSchema = z.object({
  questionId: z.string().uuid(),
  sectionId: z.string().uuid().nullable().optional(),
}).strict();

const reorderQuestionsSchema = z.object({
  orderedQuestionIds: z.array(z.string().uuid()).min(1).max(500),
}).strict();

const optionSchema = z.object({
  id: z.string().trim().min(1).max(64),
  text: z.string().min(1).max(4000),
}).strict();

const createQuestionSchema = z.object({
  questionType: z.enum(['mcq', 'msq', 'nat']),
  body: z.string().trim().min(1).max(20000),
  options: z.array(optionSchema).min(2).max(20).nullable().optional(),
  correctOptions: z.array(z.string().min(1).max(64)).min(1).max(20).nullable().optional(),
  natAnswer: z.number().finite().nullable().optional(),
  natTolerance: z.number().finite().min(0).optional(),
  marks: z.number().finite().min(0).max(1000).optional(),
  negativeMarks: z.number().finite().min(0).max(1000).optional(),
  topic: z.string().trim().max(200).nullable().optional(),
  difficulty: z.enum(['easy', 'medium', 'hard']).nullable().optional(),
  explanation: z.string().max(10000).nullable().optional(),
}).strict().superRefine((data, ctx) => {
  if (data.questionType === 'nat') {
    if (data.natAnswer === undefined || data.natAnswer === null) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'natAnswer is required for NAT questions', path: ['natAnswer'] });
    }
    return;
  }
  if (!data.options || data.options.length < 2) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'At least 2 options are required for MCQ/MSQ questions', path: ['options'] });
    return;
  }
  const optionIds = new Set(data.options.map((o) => o.id));
  if (!data.correctOptions || data.correctOptions.length === 0) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'correctOptions is required for MCQ/MSQ questions', path: ['correctOptions'] });
    return;
  }
  if (data.questionType === 'mcq' && data.correctOptions.length !== 1) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'MCQ questions must have exactly one correct option', path: ['correctOptions'] });
  }
  if (data.correctOptions.some((id) => !optionIds.has(id))) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'correctOptions must reference valid option ids', path: ['correctOptions'] });
  }
});

const updateQuestionSchema = z.object({
  body: z.string().trim().min(1).max(20000).optional(),
  options: z.array(optionSchema).min(2).max(20).nullable().optional(),
  correctOptions: z.array(z.string().min(1).max(64)).min(1).max(20).nullable().optional(),
  natAnswer: z.number().finite().nullable().optional(),
  natTolerance: z.number().finite().min(0).optional(),
  marks: z.number().finite().min(0).max(1000).optional(),
  negativeMarks: z.number().finite().min(0).max(1000).optional(),
  topic: z.string().trim().max(200).nullable().optional(),
  difficulty: z.enum(['easy', 'medium', 'hard']).nullable().optional(),
  explanation: z.string().max(10000).nullable().optional(),
}).strict();

function parseBody<T>(schema: z.ZodType<T>, req: Request, res: Response): T | null {
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid request body', details: parsed.error.issues });
    return null;
  }
  return parsed.data;
}

function parseUuid(value: unknown, label: string, res: Response): string | null {
  const parsed = uuidSchema.safeParse(value);
  if (!parsed.success) {
    res.status(400).json({ error: `Invalid ${label}` });
    return null;
  }
  return parsed.data;
}

function handleError(res: Response, error: unknown, fallback: string) {
  const message = error instanceof Error ? error.message : fallback;
  logger.error(fallback, error);
  if (message.endsWith('not found') || message.includes('does not match')) {
    return res.status(404).json({ error: message });
  }
  if (message.includes('already has attempts') || message.includes('published or archived assignment')) {
    return res.status(409).json({ error: message });
  }
  return res.status(400).json({ error: message });
}

export class AdminExamCategoriesController {
  static async list(_req: Request, res: Response) {
    try {
      res.json(await AdminExamCategoriesService.list());
    } catch (error) {
      handleError(res, error, 'Failed to list exam categories');
    }
  }

  static async create(req: Request, res: Response) {
    const body = parseBody(createExamCategorySchema, req, res);
    if (!body) return;
    try {
      res.status(201).json(await AdminExamCategoriesService.create(body));
    } catch (error) {
      handleError(res, error, 'Failed to create exam category');
    }
  }

  static async update(req: Request, res: Response) {
    const id = parseUuid(req.params.id, 'exam category id', res);
    if (!id) return;
    const body = parseBody(updateExamCategorySchema, req, res);
    if (!body) return;
    try {
      res.json(await AdminExamCategoriesService.update(id, body));
    } catch (error) {
      handleError(res, error, 'Failed to update exam category');
    }
  }

  static async remove(req: Request, res: Response) {
    const id = parseUuid(req.params.id, 'exam category id', res);
    if (!id) return;
    try {
      await AdminExamCategoriesService.remove(id);
      res.status(204).send();
    } catch (error) {
      handleError(res, error, 'Failed to delete exam category');
    }
  }
}

export class AdminTestSeriesController {
  static async list(req: Request, res: Response) {
    let examCategoryId: string | undefined;
    if (req.query.exam_category_id !== undefined && req.query.exam_category_id !== '') {
      const parsed = parseUuid(req.query.exam_category_id, 'exam_category_id', res);
      if (!parsed) return;
      examCategoryId = parsed;
    }
    try {
      res.json(await AdminTestSeriesCatalogService.list(examCategoryId));
    } catch (error) {
      handleError(res, error, 'Failed to list test series');
    }
  }

  static async get(req: Request, res: Response) {
    const id = parseUuid(req.params.id, 'test series id', res);
    if (!id) return;
    try {
      res.json(await AdminTestSeriesCatalogService.get(id));
    } catch (error) {
      handleError(res, error, 'Failed to fetch test series');
    }
  }

  static async create(req: Request, res: Response) {
    const body = parseBody(createSeriesSchema, req, res);
    if (!body) return;
    try {
      res.status(201).json(await AdminTestSeriesCatalogService.create(body));
    } catch (error) {
      handleError(res, error, 'Failed to create test series');
    }
  }

  static async update(req: Request, res: Response) {
    const id = parseUuid(req.params.id, 'test series id', res);
    if (!id) return;
    const body = parseBody(updateSeriesSchema, req, res);
    if (!body) return;
    try {
      res.json(await AdminTestSeriesCatalogService.update(id, body));
    } catch (error) {
      handleError(res, error, 'Failed to update test series');
    }
  }

  static async remove(req: Request, res: Response) {
    const id = parseUuid(req.params.id, 'test series id', res);
    if (!id) return;
    try {
      await AdminTestSeriesCatalogService.remove(id);
      res.status(204).send();
    } catch (error) {
      handleError(res, error, 'Failed to delete test series');
    }
  }
}

export class AdminTestsController {
  static async list(req: Request, res: Response) {
    let testSeriesId: string | undefined;
    if (req.query.test_series_id !== undefined && req.query.test_series_id !== '') {
      const parsed = parseUuid(req.query.test_series_id, 'test_series_id', res);
      if (!parsed) return;
      testSeriesId = parsed;
    }
    try {
      res.json(await AdminTestsService.list(testSeriesId));
    } catch (error) {
      handleError(res, error, 'Failed to list tests');
    }
  }

  static async get(req: Request, res: Response) {
    const id = parseUuid(req.params.id, 'test id', res);
    if (!id) return;
    try {
      res.json(await AdminTestsService.get(id));
    } catch (error) {
      handleError(res, error, 'Failed to fetch test');
    }
  }

  static async create(req: Request, res: Response) {
    const body = parseBody(createTestSchema, req, res);
    if (!body) return;
    try {
      res.status(201).json(await AdminTestsService.create(body));
    } catch (error) {
      handleError(res, error, 'Failed to create test');
    }
  }

  static async update(req: Request, res: Response) {
    const id = parseUuid(req.params.id, 'test id', res);
    if (!id) return;
    const body = parseBody(updateTestSchema, req, res);
    if (!body) return;
    try {
      res.json(await AdminTestsService.update(id, body));
    } catch (error) {
      handleError(res, error, 'Failed to update test');
    }
  }

  static async remove(req: Request, res: Response) {
    const id = parseUuid(req.params.id, 'test id', res);
    if (!id) return;
    try {
      await AdminTestsService.remove(id);
      res.status(204).send();
    } catch (error) {
      handleError(res, error, 'Failed to delete test');
    }
  }

  static async addSection(req: Request, res: Response) {
    const id = parseUuid(req.params.id, 'test id', res);
    if (!id) return;
    const body = parseBody(addSectionSchema, req, res);
    if (!body) return;
    try {
      res.status(201).json(await AdminTestsService.addSection(id, body));
    } catch (error) {
      handleError(res, error, 'Failed to create section');
    }
  }

  static async updateSection(req: Request, res: Response) {
    const sectionId = parseUuid(req.params.sectionId, 'section id', res);
    if (!sectionId) return;
    const body = parseBody(updateSectionSchema, req, res);
    if (!body) return;
    try {
      res.json(await AdminTestsService.updateSection(sectionId, body));
    } catch (error) {
      handleError(res, error, 'Failed to update section');
    }
  }

  static async removeSection(req: Request, res: Response) {
    const sectionId = parseUuid(req.params.sectionId, 'section id', res);
    if (!sectionId) return;
    try {
      await AdminTestsService.removeSection(sectionId);
      res.status(204).send();
    } catch (error) {
      handleError(res, error, 'Failed to delete section');
    }
  }

  static async attachQuestion(req: Request, res: Response) {
    const id = parseUuid(req.params.id, 'test id', res);
    if (!id) return;
    const body = parseBody(attachQuestionSchema, req, res);
    if (!body) return;
    try {
      res.status(201).json(await AdminTestsService.attachQuestion(id, body));
    } catch (error) {
      handleError(res, error, 'Failed to attach question');
    }
  }

  static async detachQuestion(req: Request, res: Response) {
    const id = parseUuid(req.params.id, 'test id', res);
    if (!id) return;
    const questionId = parseUuid(req.params.questionId, 'question id', res);
    if (!questionId) return;
    try {
      await AdminTestsService.detachQuestion(id, questionId);
      res.status(204).send();
    } catch (error) {
      handleError(res, error, 'Failed to detach question');
    }
  }

  static async reorderQuestions(req: Request, res: Response) {
    const id = parseUuid(req.params.id, 'test id', res);
    if (!id) return;
    const body = parseBody(reorderQuestionsSchema, req, res);
    if (!body) return;
    try {
      await AdminTestsService.reorderQuestions(id, body.orderedQuestionIds);
      res.status(204).send();
    } catch (error) {
      handleError(res, error, 'Failed to reorder questions');
    }
  }
}

export class AdminQuestionBankController {
  static async list(req: Request, res: Response) {
    const page = req.query.page !== undefined ? Number(req.query.page) : undefined;
    const limit = req.query.limit !== undefined ? Number(req.query.limit) : undefined;
    if ((page !== undefined && (!Number.isInteger(page) || page < 1)) ||
        (limit !== undefined && (!Number.isInteger(limit) || limit < 1 || limit > 100))) {
      return res.status(400).json({ error: 'Invalid pagination parameters' });
    }
    try {
      res.json(
        await AdminQuestionBankService.list({
          search: typeof req.query.search === 'string' ? req.query.search.slice(0, 200) : undefined,
          topic: typeof req.query.topic === 'string' ? req.query.topic.slice(0, 200) : undefined,
          difficulty: typeof req.query.difficulty === 'string' ? req.query.difficulty : undefined,
          questionType: typeof req.query.question_type === 'string' ? req.query.question_type : undefined,
          page,
          limit,
        })
      );
    } catch (error) {
      handleError(res, error, 'Failed to list question bank');
    }
  }

  static async listTopics(_req: Request, res: Response) {
    try {
      res.json(await AdminQuestionBankService.listTopics());
    } catch (error) {
      handleError(res, error, 'Failed to list topics');
    }
  }

  static async get(req: Request, res: Response) {
    const id = parseUuid(req.params.id, 'question id', res);
    if (!id) return;
    try {
      res.json(await AdminQuestionBankService.get(id));
    } catch (error) {
      handleError(res, error, 'Failed to fetch question');
    }
  }

  static async create(req: Request, res: Response) {
    const body = parseBody(createQuestionSchema, req, res);
    if (!body) return;
    try {
      res.status(201).json(await AdminQuestionBankService.create(body));
    } catch (error) {
      handleError(res, error, 'Failed to create question');
    }
  }

  static async update(req: Request, res: Response) {
    const id = parseUuid(req.params.id, 'question id', res);
    if (!id) return;
    const body = parseBody(updateQuestionSchema, req, res);
    if (!body) return;
    try {
      res.json(await AdminQuestionBankService.update(id, body));
    } catch (error) {
      handleError(res, error, 'Failed to update question');
    }
  }

  static async remove(req: Request, res: Response) {
    const id = parseUuid(req.params.id, 'question id', res);
    if (!id) return;
    try {
      await AdminQuestionBankService.remove(id);
      res.status(204).send();
    } catch (error) {
      handleError(res, error, 'Failed to delete question');
    }
  }
}
