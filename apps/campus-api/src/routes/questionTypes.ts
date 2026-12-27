import { Router } from 'express';
import { z } from 'zod';
import {
  analyzeRegexSafety,
  CODING_CSV_TEMPLATE,
  evaluateSpreadsheetCell,
  EXTENDED_QUESTION_TYPES,
  generateParametricVariant,
  getExtendedCatalog,
  getExtendedQuestionTypeSpec,
  parseCodingCsv,
  runRegexTestSuite,
  stripExtendedSpecForStudent,
  validateExtendedSpec,
  validateParametricTemplate,
  type ExtendedQuestionCategory,
  type ExtendedQuestionSpecRecord,
  type ExtendedQuestionType,
  type ParametricTemplate,
} from '@repo/assessment-core/dist/questionTypes';
import { evaluateSqlSubmission } from '@repo/judge';
import { userOf } from '../auth';
import { asUser } from '../db';
import { badRequest, forbidden, notFound } from '../errors';
import { hasPermission, requireAnyPermission } from '../permissions';

export const questionTypesRouter = Router({ mergeParams: true });

const uuid = z.string().uuid();
const orgIdOf = (req: { params: Record<string, string> }) => uuid.parse(req.params.orgId);

const VIEW_PERMS = ['content.create', 'assessments.create', 'assessments.grade'] as const;
const AUTHOR_PERMS = ['content.create', 'assessments.create'] as const;

async function canAuthorOrReview(userId: string, orgId: string): Promise<boolean> {
  return asUser(userId, async (db) => (
    (await hasPermission(db, orgId, 'content.create'))
    || (await hasPermission(db, orgId, 'assessments.create'))
  ));
}
const CATEGORIES = ['objective', 'written_visual', 'technical', 'interactive'] as const;
const extendedTypeSchema = z.enum(EXTENDED_QUESTION_TYPES as [ExtendedQuestionType, ...ExtendedQuestionType[]]);

interface SpecRow {
  id: string;
  org_id: string;
  question_id: string;
  extended_type: ExtendedQuestionType;
  publishable: boolean;
  definition: Record<string, unknown>;
  answer_key: Record<string, unknown>;
  rubric_spec: Record<string, unknown> | null;
  parametric_template: Record<string, unknown> | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  bank_code?: string | null;
  title?: string | null;
  body?: string;
  marks?: string | number;
  negative_marks?: string | number;
  difficulty?: string | null;
  topic?: string | null;
}

function serializeSpec(row: SpecRow, forStudent = false, includeSensitive = true) {
  if (forStudent) {
    const stripped = stripExtendedSpecForStudent({
      id: row.id,
      extended_type: row.extended_type,
      publishable: false,
      definition: row.definition,
      answer_key: {},
    } as ExtendedQuestionSpecRecord);
    return {
      id: stripped.id,
      questionId: row.question_id,
      extendedType: stripped.extended_type,
      publishable: false,
      definition: stripped.definition,
      bankCode: row.bank_code ?? null,
      title: row.title ?? null,
      body: row.body ?? null,
      marks: row.marks !== undefined ? Number(row.marks) : null,
    };
  }
  return {
    id: row.id,
    orgId: row.org_id,
    questionId: row.question_id,
    extendedType: row.extended_type,
    publishable: row.publishable,
    definition: row.definition,
    ...(includeSensitive ? { answerKey: row.answer_key, parametricTemplate: row.parametric_template } : {}),
    rubricSpec: row.rubric_spec,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    bankCode: row.bank_code ?? null,
    title: row.title ?? null,
    body: row.body ?? null,
    marks: row.marks !== undefined ? Number(row.marks) : null,
    negativeMarks: row.negative_marks !== undefined ? Number(row.negative_marks) : null,
    difficulty: row.difficulty ?? null,
    topic: row.topic ?? null,
  };
}

// ── GET /catalog ─────────────────────────────────────────────────────────────
questionTypesRouter.get('/catalog', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, [...VIEW_PERMS]);

  const rawCat = typeof req.query.category === 'string' ? req.query.category : undefined;
  if (rawCat && !CATEGORIES.includes(rawCat as ExtendedQuestionCategory)) {
    throw badRequest('Invalid category filter.');
  }
  const catalog = getExtendedCatalog().filter((item) => !rawCat || item.category === rawCat);
  res.json({
    types: catalog,
    total: catalog.length,
    note: 'Extended question types remain draft-only (publishable: false) until student answering UI in apps/web supports them.',
  });
});

// ── GET /coding-import/template ──────────────────────────────────────────────
questionTypesRouter.get('/coding-import/template', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, [...AUTHOR_PERMS]);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="coding-questions-template.csv"');
  res.send(CODING_CSV_TEMPLATE);
});

// ── GET /specs ───────────────────────────────────────────────────────────────
questionTypesRouter.get('/specs', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, [...VIEW_PERMS]);

  const typeFilter = typeof req.query.extendedType === 'string' ? extendedTypeSchema.parse(req.query.extendedType) : null;
  const questionIdFilter = typeof req.query.questionId === 'string' ? uuid.parse(req.query.questionId) : null;
  const search = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 120) : '';
  const studentView = req.query.view === 'student';

  const params: unknown[] = [orgId];
  const where: string[] = ['s.org_id = $1'];
  if (typeFilter) {
    params.push(typeFilter);
    where.push(`s.extended_type = $${params.length}`);
  }
  if (questionIdFilter) {
    params.push(questionIdFilter);
    where.push(`s.question_id = $${params.length}`);
  }
  if (search) {
    params.push(`%${search}%`);
    where.push(`(coalesce(q.title, '') ilike $${params.length} or q.body ilike $${params.length} or coalesce(q.bank_code, '') ilike $${params.length})`);
  }

  const rows = await asUser(userId, async (db) => {
    const { rows: out } = await db.query<SpecRow>(
      `select s.*, q.bank_code, q.title, q.body, q.marks, q.negative_marks, q.difficulty, q.topic
         from campus.extended_question_specs s
         join public.testseries_questions q on q.id = s.question_id
        where ${where.join(' and ')}
        order by s.updated_at desc
        limit 200`,
      params
    );
    return out;
  });

  const includeSensitive = !studentView && (await canAuthorOrReview(userId, orgId));
  res.json({ specs: rows.map((r) => serializeSpec(r, studentView, includeSensitive)) });
});

// ── GET /specs/:id ───────────────────────────────────────────────────────────
questionTypesRouter.get('/specs/:id', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const id = uuid.parse(req.params.id);
  await requireAnyPermission(userId, orgId, [...VIEW_PERMS]);
  const studentView = req.query.view === 'student';

  const row = await asUser(userId, async (db) => {
    const { rows } = await db.query<SpecRow>(
      `select s.*, q.bank_code, q.title, q.body, q.marks, q.negative_marks, q.difficulty, q.topic
         from campus.extended_question_specs s
         join public.testseries_questions q on q.id = s.question_id
        where s.id = $1 and s.org_id = $2`,
      [id, orgId]
    );
    return rows[0] ?? null;
  });
  if (!row) throw notFound('Extended question spec not found.');
  const includeSensitive = !studentView && (await canAuthorOrReview(userId, orgId));
  res.json(serializeSpec(row, studentView, includeSensitive));
});

// ── POST /specs ──────────────────────────────────────────────────────────────
const createSpecBody = z.object({
  questionId: uuid.optional(),
  createQuestion: z
    .object({
      title: z.string().trim().max(300).nullable().optional(),
      body: z.string().trim().min(3).max(20_000),
      marks: z.number().min(0).max(100).default(2),
      negativeMarks: z.number().min(0).max(100).default(0),
      difficulty: z.enum(['easy', 'medium', 'hard', 'expert']).nullable().optional(),
      topic: z.string().trim().max(120).nullable().optional(),
    })
    .optional(),
  extendedType: extendedTypeSchema,
  publishable: z.boolean().optional(),
  definition: z.record(z.unknown()),
  answerKey: z.record(z.unknown()),
  rubricSpec: z.record(z.unknown()).nullable().optional(),
  parametricTemplate: z.record(z.unknown()).nullable().optional(),
});

questionTypesRouter.post('/specs', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, [...AUTHOR_PERMS]);
  const body = createSpecBody.parse(req.body);

  if (body.publishable === true) {
    throw badRequest('Extended question types cannot be published until student answering UI is supported in apps/web.');
  }
  if (!body.questionId && !body.createQuestion) {
    throw badRequest('Provide either an existing questionId or createQuestion metadata.');
  }

  const validation = validateExtendedSpec(body.extendedType, body.definition, body.answerKey);
  if (!validation.valid) {
    throw badRequest('Extended question spec failed validation.', { issues: validation.issues });
  }
  if (body.parametricTemplate) {
    const tplVal = validateParametricTemplate(body.parametricTemplate);
    if (!tplVal.valid) {
      throw badRequest('Parametric template is invalid.', { errors: tplVal.errors });
    }
  }

  const created = await asUser(userId, async (db) => {
    let qid = body.questionId;
    if (qid) {
      const target = (
        await db.query<{
          id: string;
          visibility_scope: string;
          author_id: string | null;
          department_id: string | null;
          review_status: string;
        }>(
          `select id, visibility_scope, author_id, department_id, review_status
             from public.testseries_questions
            where id = $1 and owner_org_id = $2`,
          [qid, orgId]
        )
      ).rows[0];
      if (!target) throw notFound('Question not found in this college.');
      const isOrgManager = await hasPermission(db, orgId, 'org.manage');
      const canReview = await hasPermission(db, orgId, 'assessments.create');
      let allowed =
        isOrgManager
        || target.visibility_scope === 'org'
        || (target.author_id !== null && target.author_id === userId)
        || (canReview && target.review_status === 'in_review');
      if (!allowed && target.visibility_scope === 'department') {
        const deptCheck = await db.query<{ ok: boolean }>(
          `with recursive my_depts as (
             select m.department_id as id
               from campus.org_memberships m
              where m.org_id = $1 and m.user_id = $2 and m.status = 'active' and m.department_id is not null
             union
             select d.id from campus.departments d join my_depts md on d.parent_id = md.id where d.org_id = $1
           )
           select (
             ($4::uuid is not null and $4::uuid in (select id from my_depts))
             or exists (
               select 1 from campus.question_shares qs
                where qs.org_id = $1 and qs.question_id = $3 and qs.department_id in (select id from my_depts)
             )
           ) as ok`,
          [orgId, userId, qid, target.department_id]
        );
        allowed = deptCheck.rows[0]?.ok === true;
      }
      if (!allowed) throw forbidden('You do not have access to link this question.');
    }
    if (!qid && body.createQuestion) {
      const cq = body.createQuestion;
      const insertedQ = await db.query<{ id: string }>(
        `insert into public.testseries_questions
           (owner_org_id, question_type, title, body, marks, negative_marks, difficulty, topic, review_status, author_id, tags)
         values ($1, 'descriptive', $2, $3, $4, $5, $6, $7, 'draft', $8, $9)
         returning id`,
        [
          orgId,
          cq.title ?? null,
          cq.body,
          cq.marks,
          cq.negativeMarks,
          cq.difficulty ?? null,
          cq.topic ?? null,
          userId,
          [`ext:${body.extendedType}`],
        ]
      );
      qid = insertedQ.rows[0].id;
    }

    const { rows } = await db.query<SpecRow>(
      `insert into campus.extended_question_specs
         (org_id, question_id, extended_type, publishable, definition, answer_key, rubric_spec, parametric_template, created_by)
       values ($1, $2, $3, false, $4::jsonb, $5::jsonb, $6::jsonb, $7::jsonb, $8)
       returning *`,
      [
        orgId,
        qid,
        body.extendedType,
        JSON.stringify(body.definition),
        JSON.stringify(body.answerKey),
        body.rubricSpec ? JSON.stringify(body.rubricSpec) : null,
        body.parametricTemplate ? JSON.stringify(body.parametricTemplate) : null,
        userId,
      ]
    );
    const enriched = await db.query<SpecRow>(
      `select s.*, q.bank_code, q.title, q.body, q.marks, q.negative_marks, q.difficulty, q.topic
         from campus.extended_question_specs s
         join public.testseries_questions q on q.id = s.question_id
        where s.id = $1`,
      [rows[0].id]
    );
    return enriched.rows[0];
  });

  res.status(201).json(serializeSpec(created));
});

// ── PATCH /specs/:id ─────────────────────────────────────────────────────────
const updateSpecBody = z.object({
  extendedType: extendedTypeSchema.optional(),
  publishable: z.boolean().optional(),
  definition: z.record(z.unknown()).optional(),
  answerKey: z.record(z.unknown()).optional(),
  rubricSpec: z.record(z.unknown()).nullable().optional(),
  parametricTemplate: z.record(z.unknown()).nullable().optional(),
});

questionTypesRouter.patch('/specs/:id', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const id = uuid.parse(req.params.id);
  await requireAnyPermission(userId, orgId, [...AUTHOR_PERMS]);
  const body = updateSpecBody.parse(req.body);

  if (body.publishable === true) {
    throw badRequest('Extended question types cannot be published until student answering UI is supported in apps/web.');
  }

  const updated = await asUser(userId, async (db) => {
    const existing = (
      await db.query<SpecRow>(
        `select * from campus.extended_question_specs where id = $1 and org_id = $2 for update`,
        [id, orgId]
      )
    ).rows[0];
    if (!existing) throw notFound('Extended question spec not found.');

    const nextType = body.extendedType ?? existing.extended_type;
    const nextDef = body.definition ?? existing.definition;
    const nextKey = body.answerKey ?? existing.answer_key;
    const nextRubric = body.rubricSpec !== undefined ? body.rubricSpec : existing.rubric_spec;
    const nextParam = body.parametricTemplate !== undefined ? body.parametricTemplate : existing.parametric_template;

    const validation = validateExtendedSpec(nextType, nextDef, nextKey);
    if (!validation.valid) {
      throw badRequest('Updated extended question spec failed validation.', { issues: validation.issues });
    }
    if (nextParam) {
      const tplVal = validateParametricTemplate(nextParam);
      if (!tplVal.valid) {
        throw badRequest('Parametric template is invalid.', { errors: tplVal.errors });
      }
    }

    await db.query(
      `update campus.extended_question_specs
          set extended_type = $3,
              publishable = false,
              definition = $4::jsonb,
              answer_key = $5::jsonb,
              rubric_spec = $6::jsonb,
              parametric_template = $7::jsonb
        where id = $1 and org_id = $2`,
      [
        id,
        orgId,
        nextType,
        JSON.stringify(nextDef),
        JSON.stringify(nextKey),
        nextRubric ? JSON.stringify(nextRubric) : null,
        nextParam ? JSON.stringify(nextParam) : null,
      ]
    );
    const enriched = await db.query<SpecRow>(
      `select s.*, q.bank_code, q.title, q.body, q.marks, q.negative_marks, q.difficulty, q.topic
         from campus.extended_question_specs s
         join public.testseries_questions q on q.id = s.question_id
        where s.id = $1`,
      [id]
    );
    return enriched.rows[0];
  });

  res.json(serializeSpec(updated));
});

// ── DELETE /specs/:id ────────────────────────────────────────────────────────
questionTypesRouter.delete('/specs/:id', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const id = uuid.parse(req.params.id);
  await requireAnyPermission(userId, orgId, [...AUTHOR_PERMS]);

  const deleted = await asUser(userId, async (db) => {
    const r = await db.query(
      `delete from campus.extended_question_specs where id = $1 and org_id = $2 returning id`,
      [id, orgId]
    );
    return r.rowCount ?? 0;
  });
  if (!deleted) throw notFound('Extended question spec not found.');
  res.status(204).end();
});

// ── POST /specs/:id/test-score (dry-run grader for saved spec) ───────────────
const testScoreBody = z.object({
  studentAnswer: z.unknown(),
  maxMarks: z.number().min(0).max(1000).optional(),
  negativeMarks: z.number().min(0).max(1000).optional(),
  manualMarks: z.number().min(0).max(1000).nullable().optional(),
});

questionTypesRouter.post('/specs/:id/test-score', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const id = uuid.parse(req.params.id);
  await requireAnyPermission(userId, orgId, [...VIEW_PERMS]);
  const body = testScoreBody.parse(req.body);

  const row = await asUser(userId, async (db) => {
    const { rows } = await db.query<SpecRow>(
      `select s.*, q.marks, q.negative_marks
         from campus.extended_question_specs s
         join public.testseries_questions q on q.id = s.question_id
        where s.id = $1 and s.org_id = $2`,
      [id, orgId]
    );
    return rows[0] ?? null;
  });
  if (!row) throw notFound('Extended question spec not found.');

  const spec = getExtendedQuestionTypeSpec(row.extended_type);
  if (!spec) throw badRequest('Unsupported extended question type.');

  const maxMarks = body.maxMarks ?? Number(row.marks ?? 1);
  const negMarks = body.negativeMarks ?? Number(row.negative_marks ?? 0);
  const answerValidation = spec.validateAnswer(body.studentAnswer, row.definition);
  const score = spec.scoreAnswer(row.definition, row.answer_key, body.studentAnswer, maxMarks, negMarks, body.manualMarks ?? null);
  const reviewView = spec.toReviewView(row.definition, row.answer_key, body.studentAnswer, score);

  res.json({ answerValidation, score, reviewView, publishable: false });
});

// ── POST /dry-run-score (unsaved studio draft grader preview) ────────────────
const dryRunBody = z.object({
  extendedType: extendedTypeSchema,
  definition: z.record(z.unknown()),
  answerKey: z.record(z.unknown()),
  studentAnswer: z.unknown(),
  maxMarks: z.number().min(0).max(1000).default(4),
  negativeMarks: z.number().min(0).max(1000).default(0),
  manualMarks: z.number().min(0).max(1000).nullable().optional(),
});

questionTypesRouter.post('/dry-run-score', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, [...VIEW_PERMS]);
  const body = dryRunBody.parse(req.body);

  const spec = getExtendedQuestionTypeSpec(body.extendedType);
  if (!spec) throw badRequest('Unknown extended question type.');
  const defValidation = spec.validateDefinition(body.definition, body.answerKey);
  const answerValidation = spec.validateAnswer(body.studentAnswer, body.definition);
  const score = spec.scoreAnswer(
    body.definition,
    body.answerKey,
    body.studentAnswer,
    body.maxMarks,
    body.negativeMarks,
    body.manualMarks ?? null
  );
  res.json({ defValidation, answerValidation, score, publishable: false });
});

// ── POST /specs/:id/generate-variant ─────────────────────────────────────────
const generateVariantBody = z.object({
  seed: z.union([z.string().min(1).max(128), z.number()]).default('preview-1'),
  templateOverride: z.record(z.unknown()).optional(),
  persistForAttemptId: uuid.optional(),
});

questionTypesRouter.post('/specs/:id/generate-variant', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const id = uuid.parse(req.params.id);
  await requireAnyPermission(userId, orgId, [...VIEW_PERMS]);
  const body = generateVariantBody.parse(req.body);

  const row = await asUser(userId, async (db) => {
    const { rows } = await db.query<SpecRow>(
      `select * from campus.extended_question_specs where id = $1 and org_id = $2`,
      [id, orgId]
    );
    return rows[0] ?? null;
  });
  if (!row) throw notFound('Extended question spec not found.');

  const tpl = (body.templateOverride ?? row.parametric_template) as ParametricTemplate | null;
  if (!tpl) throw badRequest('No parametric template configured on this spec.');

  const variant = generateParametricVariant(tpl, body.seed);
  if (!variant.ok) {
    throw badRequest(variant.error ?? 'Failed to generate parametric variant.');
  }

  let persistedId: string | null = null;
  let resolvedPrompt = variant.resolvedPrompt;
  let resolvedKey = variant.resolvedKey;
  let resolvedSeed = variant.seed;
  if (body.persistForAttemptId) {
    await requireAnyPermission(userId, orgId, [...AUTHOR_PERMS]);
    const persisted = await asUser(userId, async (db) => {
      const { rows: inst } = await db.query<{ id: string; seed: string; resolved_prompt: string; resolved_key: Record<string, unknown> }>(
        `insert into campus.parametric_instances (org_id, attempt_id, question_id, seed, resolved_prompt, resolved_key)
         values ($1, $2, $3, $4, $5, $6::jsonb)
         on conflict (attempt_id, question_id) do nothing
         returning id, seed, resolved_prompt, resolved_key`,
        [orgId, body.persistForAttemptId, row.question_id, variant.seed, variant.resolvedPrompt, JSON.stringify(variant.resolvedKey)]
      );
      if (inst[0]) return inst[0];
      const { rows: existing } = await db.query<{ id: string; seed: string; resolved_prompt: string; resolved_key: Record<string, unknown> }>(
        `select id, seed, resolved_prompt, resolved_key
           from campus.parametric_instances
          where org_id = $1 and attempt_id = $2 and question_id = $3`,
        [orgId, body.persistForAttemptId, row.question_id]
      );
      return existing[0] ?? null;
    });
    if (persisted) {
      persistedId = persisted.id;
      resolvedSeed = persisted.seed;
      resolvedPrompt = persisted.resolved_prompt;
      resolvedKey = persisted.resolved_key;
    }
  }

  const includeSensitive = await canAuthorOrReview(userId, orgId);
  const payload = includeSensitive
    ? { ...variant, seed: resolvedSeed, resolvedPrompt, resolvedKey, persistedInstanceId: persistedId }
    : { ok: variant.ok, seed: resolvedSeed, resolvedPrompt, persistedInstanceId: persistedId };
  res.json(payload);
});

// ── POST /parametric/preview (unsaved template preview) ──────────────────────
const parametricPreviewBody = z.object({
  template: z.record(z.unknown()),
  seed: z.union([z.string().min(1).max(128), z.number()]).default('seed-1'),
});

questionTypesRouter.post('/parametric/preview', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, [...VIEW_PERMS]);
  const body = parametricPreviewBody.parse(req.body);

  const variant = generateParametricVariant(body.template as unknown as ParametricTemplate, body.seed);
  if (!variant.ok) {
    throw badRequest(variant.error ?? 'Invalid parametric template.');
  }
  const includeSensitive = await canAuthorOrReview(userId, orgId);
  if (!includeSensitive) {
    return res.json({ ok: variant.ok, seed: variant.seed, resolvedPrompt: variant.resolvedPrompt });
  }
  res.json(variant);
});

// ── POST /regex/validate (ReDoS safety check + bounded test cases) ───────────
const regexValidateBody = z.object({
  pattern: z.string().min(1).max(512),
  flags: z.string().max(10).default(''),
  testCases: z
    .array(
      z.object({
        input: z.string().max(2000),
        shouldMatch: z.boolean(),
        fullMatch: z.boolean().optional(),
        expectedGroups: z.array(z.string()).optional(),
        label: z.string().max(120).optional(),
      })
    )
    .max(50)
    .default([]),
});

questionTypesRouter.post('/regex/validate', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, [...VIEW_PERMS]);
  const body = regexValidateBody.parse(req.body);

  const safety = analyzeRegexSafety(body.pattern, body.flags);
  if (body.testCases.length === 0) {
    return res.json({ safety, passedCount: 0, totalCount: 0, allPassed: false, results: [] });
  }
  const suite = runRegexTestSuite(body.pattern, body.flags, body.testCases);
  res.json(suite);
});

// ── POST /spreadsheet/eval (safe formula checker preview, zero eval) ─────────
const spreadsheetEvalBody = z.object({
  cells: z.record(z.union([z.string().max(400), z.number(), z.boolean()])),
  targetRef: z.string().min(1).max(16),
});

questionTypesRouter.post('/spreadsheet/eval', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, [...VIEW_PERMS]);
  const body = spreadsheetEvalBody.parse(req.body);

  const result = evaluateSpreadsheetCell(body.cells, body.targetRef);
  res.json(result);
});

// ── POST /coding-import (bulk coding CSV import into testseries_questions) ───
const codingImportBody = z.object({
  csv: z.string().min(1).max(1_500_000),
  dryRun: z.boolean().default(false),
});

questionTypesRouter.post('/coding-import', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, [...AUTHOR_PERMS]);
  const body = codingImportBody.parse(req.body);

  const parsed = parseCodingCsv(body.csv);
  if (parsed.errors.length > 0) {
    throw badRequest('Coding CSV contains validation errors.', {
      errors: parsed.errors,
      validCount: parsed.questions.length,
    });
  }
  if (parsed.questions.length === 0) {
    throw badRequest('No coding questions found in CSV.');
  }

  if (body.dryRun) {
    return res.json({
      dryRun: true,
      count: parsed.questions.length,
      preview: parsed.questions.map((q) => ({
        line: q.line,
        title: q.title,
        marks: q.marks,
        difficulty: q.difficulty,
        languages: Object.keys(q.starterCode),
        sampleCount: q.testCases.filter((t) => t.is_sample).length,
        hiddenCount: q.testCases.filter((t) => !t.is_sample).length,
      })),
    });
  }

  const imported = await asUser(userId, async (db) => {
    const ids: Array<{ id: string; bankCode: string | null; title: string | null; testCaseCount: number }> = [];
    for (const q of parsed.questions) {
      const judgeConfig: Record<string, unknown> = { compare: q.compare };
      if (q.timeLimitMs !== null) judgeConfig.timeLimitMs = q.timeLimitMs;
      if (q.memoryLimitMb !== null) judgeConfig.memoryLimitMb = q.memoryLimitMb;

      const { rows } = await db.query<{ id: string; bank_code: string | null }>(
        `insert into public.testseries_questions
           (owner_org_id, question_type, title, body, marks, negative_marks, difficulty, topic,
            tags, starter_code, judge_config, explanation, review_status, author_id)
         values ($1, 'coding', $2, $3, $4, 0, $5, $6, $7, $8::jsonb, $9::jsonb, $10, 'draft', $11)
         returning id, bank_code`,
        [
          orgId,
          q.title,
          q.body,
          q.marks,
          q.difficulty,
          q.topic,
          q.tags,
          JSON.stringify(q.starterCode),
          JSON.stringify(judgeConfig),
          q.explanation,
          userId,
        ]
      );
      const qid = rows[0].id;
      for (const tc of q.testCases) {
        await db.query(
          `insert into public.question_test_cases (question_id, input, expected_output, is_sample, sort_order)
           values ($1, $2, $3, $4, $5)`,
          [qid, tc.input, tc.expected_output, tc.is_sample, tc.sort_order]
        );
      }
      ids.push({ id: qid, bankCode: rows[0].bank_code, title: q.title, testCaseCount: q.testCases.length });
    }
    return ids;
  });

  res.status(201).json({ dryRun: false, count: imported.length, imported });
});

// ── Isolated SQLite3 SQL Query & Schema Sandbox (A2.03, B3.05, B3.06, H1.11) ──
const sqlCaseSchema = z.object({
  id: z.string().max(64).optional(),
  label: z.string().max(120).optional(),
  seedSql: z.string().max(20_000).optional(),
  verifySql: z.string().max(20_000).optional(),
  expectedColumns: z.array(z.string().max(120)).max(100).optional(),
  expectedRows: z.array(z.array(z.unknown())).max(500).optional(),
  orderSensitive: z.boolean().optional(),
});

const sqlEvalSchema = z.object({
  mode: z.enum(['sql_query', 'sql_schema']).default('sql_query'),
  setupSql: z.string().max(50_000).default(''),
  studentSql: z.string().min(1).max(50_000),
  testCases: z.array(sqlCaseSchema).min(1).max(50),
  timeoutMs: z.number().int().min(500).max(10_000).optional(),
});

questionTypesRouter.post('/sql/evaluate', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, [...VIEW_PERMS]);
  const body = sqlEvalSchema.parse(req.body);
  const result = await evaluateSqlSubmission(body);
  res.json(result);
});
