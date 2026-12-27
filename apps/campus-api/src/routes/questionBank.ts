import crypto from 'crypto';
import { Router } from 'express';
import { z } from 'zod';
import {
  parseCsv,
  parseQuestionSheet,
  SheetQuestion,
  stripQuestionForStudent,
  toCsv,
} from '@repo/assessment-core';
import { userOf } from '../auth';
import { asSystem, asUser, Db } from '../db';
import { badRequest, conflict, forbidden, notFound } from '../errors';
import { hasPermission, requireAnyPermission, requirePermission } from '../permissions';
import { logExport } from '../services/audit';

export const questionBankRouter = Router({ mergeParams: true });

const uuid = z.string().uuid();
const orgIdOf = (req: { params: Record<string, string> }) => uuid.parse(req.params.orgId);
const OPTION_IDS = 'abcdefghij'.split('');
const QUESTION_TYPES = ['mcq', 'msq', 'nat', 'coding', 'tf', 'fib', 'descriptive'] as const;
const DIFFICULTIES = ['easy', 'medium', 'hard', 'expert'] as const;
const BLOOM_LEVELS = ['remember', 'understand', 'apply', 'analyze', 'evaluate', 'create'] as const;
const REVIEW_STATUSES = ['draft', 'in_review', 'approved', 'rejected', 'archived'] as const;
const VISIBILITY_SCOPES = ['private', 'department', 'org'] as const;
const DUPLICATE_SCAN_LIMIT = 500;

type QuestionType = (typeof QUESTION_TYPES)[number];
type Difficulty = (typeof DIFFICULTIES)[number];
type BloomLevel = (typeof BLOOM_LEVELS)[number];
type ReviewStatus = (typeof REVIEW_STATUSES)[number];
type VisibilityScope = (typeof VISIBILITY_SCOPES)[number];

interface ViewerContext {
  userId: string;
  isOrgManager: boolean;
  canReview: boolean;
  canAuthor: boolean;
  departmentIds: string[];
}

interface RawQuestionRow {
  id: string;
  bank_code: string | null;
  question_group_id: string | null;
  question_type: QuestionType;
  title: string | null;
  body: string;
  instructions: string | null;
  options: Array<{ id: string; text: string }> | null;
  correct_options: string[] | null;
  nat_answer: string | number | null;
  nat_tolerance: string | number;
  marks: string | number;
  negative_marks: string | number;
  topic: string | null;
  subtopic: string | null;
  unit: string | null;
  chapter: string | null;
  subject_id: string | null;
  semester_number: number | null;
  course_id: string | null;
  bloom_level: BloomLevel | null;
  difficulty: Difficulty | null;
  expected_time_seconds: number | null;
  explanation: string | null;
  solution_text: string | null;
  tags: string[];
  keywords: string[];
  partial_credit_config: Record<string, unknown> | null;
  starter_code: Record<string, string> | null;
  judge_config: Record<string, unknown> | null;
  text_answers: string[] | null;
  rubric: string | null;
  max_words: number | null;
  author_id: string | null;
  reviewer_id: string | null;
  review_status: ReviewStatus;
  reviewed_at: string | null;
  review_notes: string | null;
  archived_at: string | null;
  visibility_scope: VisibilityScope;
  department_id: string | null;
  language: string;
  translation_group_id: string | null;
  variant_group_id: string | null;
  has_latex: boolean;
  content_hash: string | null;
  created_at: string;
  updated_at: string;
  author_name?: string | null;
  reviewer_name?: string | null;
  department_name?: string | null;
  group_title?: string | null;
  group_stimulus?: string | null;
  usage_count?: number;
  version_count?: number;
}

interface RawTestCaseRow {
  question_id: string;
  input: string;
  expected_output: string;
  is_sample: boolean;
  sort_order: number;
}

// ── Safe LaTeX inspection (C1.15) ────────────────────────────────────────────
const DANGEROUS_TEX_RE =
  /\\(?:input|include|write18|catcode|openout|openin|read|newwrite|newread|def|edef|gdef|xdef|let|futurelet|csname|escapechar)\b|\\(?:href|url)\s*\{\s*javascript:|<script\b|on(?:error|load|click|mouseover)\s*=/i;

export function inspectLatex(fields: ReadonlyArray<string | null | undefined>): {
  hasLatex: boolean;
  error: string | null;
} {
  let hasLatex = false;
  for (const raw of fields) {
    if (!raw) continue;
    if (DANGEROUS_TEX_RE.test(raw)) {
      return { hasLatex: false, error: 'Unsafe LaTeX command or HTML script pattern detected.' };
    }
    // Check display math $$...$$
    const displayMatches = raw.match(/(?<!\\)\$\$/g) ?? [];
    if (displayMatches.length % 2 !== 0) {
      return { hasLatex: false, error: 'Unbalanced display math delimiter ($$).' };
    }
    if (displayMatches.length >= 2) hasLatex = true;

    // Strip $$...$$ blocks and escaped \$ before checking inline $...$
    const withoutDisplay = raw.replace(/(?<!\\)\$\$[\s\S]*?(?<!\\)\$\$/g, ' ').replace(/\\\$/g, ' ');
    // Count inline $ delimiters that are not simple standalone currency amounts like "$50"
    const inlineParts = withoutDisplay.split('$');
    if (inlineParts.length >= 3) {
      // If there are paired $...$ segments where the interior looks like math (non-empty, not starting/ending with space around prose currency)
      let pairedMath = false;
      for (let i = 1; i < inlineParts.length - 1; i += 2) {
        const inner = inlineParts[i];
        if (inner.trim().length > 0 && !/^\s/.test(inner) && !/\s$/.test(inner)) {
          pairedMath = true;
          break;
        }
      }
      if (pairedMath) hasLatex = true;
    }

    // Check \( ... \) and \[ ... \]
    const openParen = (raw.match(/\\\(/g) ?? []).length;
    const closeParen = (raw.match(/\\\)/g) ?? []).length;
    if (openParen !== closeParen) {
      return { hasLatex: false, error: 'Unbalanced inline math delimiter (\\( ... \\)).' };
    }
    if (openParen > 0) hasLatex = true;

    const openBracket = (raw.match(/\\\[/g) ?? []).length;
    const closeBracket = (raw.match(/\\\]/g) ?? []).length;
    if (openBracket !== closeBracket) {
      return { hasLatex: false, error: 'Unbalanced display math delimiter (\\[ ... \\]).' };
    }
    if (openBracket > 0) hasLatex = true;
  }
  return { hasLatex, error: null };
}

// ── Duplicate fingerprinting & similarity (C2.03 / C2.04) ────────────────────
function normalizeText(value: string): string {
  return value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}+\-*/=^_]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function computeContentHash(
  questionType: string,
  body: string,
  options?: ReadonlyArray<{ text: string } | string> | null
): string {
  const normBody = normalizeText(body);
  const normOpts = (options ?? [])
    .map((o) => normalizeText(typeof o === 'string' ? o : o.text))
    .filter(Boolean)
    .sort();
  const payload = `${questionType}||${normBody}||${normOpts.join('|')}`;
  return crypto.createHash('sha256').update(payload).digest('hex');
}

function tokenSet(text: string): Set<string> {
  const norm = normalizeText(text);
  return new Set(norm.split(' ').filter((w) => w.length >= 2));
}

function charTrigrams(text: string): Set<string> {
  const norm = normalizeText(text).replace(/\s+/g, ' ');
  const grams = new Set<string>();
  if (norm.length < 3) {
    if (norm) grams.add(norm);
    return grams;
  }
  for (let i = 0; i <= norm.length - 3; i++) grams.add(norm.slice(i, i + 3));
  return grams;
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 && b.size === 0) return 1;
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return inter / (a.size + b.size - inter);
}

function textSimilarity(a: string, b: string): number {
  const tok = jaccard(tokenSet(a), tokenSet(b));
  const tri = jaccard(charTrigrams(a), charTrigrams(b));
  return Math.round((tok * 0.45 + tri * 0.55) * 1000) / 1000;
}

// ── Viewer context & visibility scope helpers ────────────────────────────────
async function getViewerContext(db: Db, orgId: string, userId: string): Promise<ViewerContext> {
  const canOrgManage = await hasPermission(db, orgId, 'org.manage');
  const canReview = await hasPermission(db, orgId, 'assessments.create');
  const canAuthor = await hasPermission(db, orgId, 'content.create');
  const canManageMembers = await hasPermission(db, orgId, 'members.manage');
  const isOrgManager = canOrgManage || (canManageMembers && canAuthor && canReview);
  const member = (
    await db.query<{ department_id: string | null }>(
      `select department_id from campus.org_memberships where org_id = $1 and user_id = $2 and status = 'active'`,
      [orgId, userId]
    )
  ).rows[0];
  let departmentIds: string[] = [];
  if (member?.department_id) {
    const allDepts = (
      await db.query<{ id: string; parent_id: string | null }>(
        `select id, parent_id from campus.departments where org_id = $1`,
        [orgId]
      )
    ).rows;
    const seen = new Set<string>([member.department_id]);
    let grew = true;
    while (grew) {
      grew = false;
      for (const d of allDepts) {
        if (d.parent_id && seen.has(d.parent_id) && !seen.has(d.id)) {
          seen.add(d.id);
          grew = true;
        }
      }
    }
    departmentIds = [...seen];
  }
  return { userId, isOrgManager, canReview, canAuthor, departmentIds };
}

function visibilitySql(alias: string, viewer: ViewerContext, orgIdParam: string, userParam: string, deptParam: string): string {
  if (viewer.isOrgManager) return 'true';
  const reviewClause = viewer.canReview ? `or ${alias}.review_status = 'in_review'` : '';
  return `(
    ${alias}.visibility_scope = 'org'
    or ${alias}.author_id = ${userParam}
    ${reviewClause}
    or (
      ${alias}.visibility_scope = 'department'
      and (
        ${alias}.department_id = any(${deptParam}::uuid[])
        or exists (
          select 1 from campus.question_shares qs
           where qs.question_id = ${alias}.id
             and qs.org_id = ${orgIdParam}
             and qs.department_id = any(${deptParam}::uuid[])
        )
      )
    )
  )`;
}

function canViewRow(row: RawQuestionRow, viewer: ViewerContext, sharedDeptIds: string[]): boolean {
  if (viewer.isOrgManager) return true;
  if (row.visibility_scope === 'org') return true;
  if (row.author_id && row.author_id === viewer.userId) return true;
  if (viewer.canReview && row.review_status === 'in_review') return true;
  if (row.visibility_scope === 'department') {
    if (row.department_id && viewer.departmentIds.includes(row.department_id)) return true;
    if (sharedDeptIds.some((id) => viewer.departmentIds.includes(id))) return true;
  }
  return false;
}

async function assertCanViewQuestion(db: Db, orgId: string, row: RawQuestionRow, viewer: ViewerContext): Promise<string[]> {
  const sharedDepts = (
    await db.query<{ department_id: string }>(
      `select department_id from campus.question_shares where question_id = $1 and org_id = $2`,
      [row.id, orgId]
    )
  ).rows.map((r) => r.department_id);
  if (!canViewRow(row, viewer, sharedDepts)) {
    throw forbidden('You do not have access to this question.');
  }
  return sharedDepts;
}

function quoteCsvCell(value: unknown): string {
  const s = value === null || value === undefined ? '' : String(value);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function toPlainRfc4180Csv(headers: string[], rows: unknown[][]): string {
  return [headers, ...rows].map((row) => row.map(quoteCsvCell).join(',')).join('\n');
}

// ── DTO mapping & version snapshot helpers ───────────────────────────────────
function mapQuestion(
  row: RawQuestionRow,
  testCases?: RawTestCaseRow[],
  options?: { includeSensitive?: boolean }
) {
  const includeSensitive = options?.includeSensitive ?? true;
  const coding = row.question_type === 'coding';
  const caseSensitive = Boolean((row.judge_config as Record<string, unknown> | null)?.caseSensitive);
  const compare = ((row.judge_config as Record<string, unknown> | null)?.compare as string) ?? 'exact';
  const base = {
    id: row.id,
    bankCode: row.bank_code,
    groupId: row.question_group_id,
    groupTitle: row.group_title ?? null,
    groupStimulus: row.group_stimulus ?? null,
    type: row.question_type,
    title: row.title,
    body: row.body,
    instructions: row.instructions,
    options: row.options,
    marks: Number(row.marks),
    negativeMarks: Number(row.negative_marks),
    topic: row.topic,
    subtopic: row.subtopic,
    unit: row.unit,
    chapter: row.chapter,
    subjectId: row.subject_id,
    semesterNumber: row.semester_number,
    courseId: row.course_id,
    bloomLevel: row.bloom_level,
    difficulty: row.difficulty,
    expectedTimeSeconds: row.expected_time_seconds,
    tags: row.tags ?? [],
    keywords: row.keywords ?? [],
    partialCreditConfig: row.partial_credit_config ?? null,
    maxWords: row.max_words,
    authorId: row.author_id,
    authorName: row.author_name ?? null,
    reviewerId: row.reviewer_id,
    reviewerName: row.reviewer_name ?? null,
    reviewStatus: row.review_status,
    reviewedAt: row.reviewed_at,
    reviewNotes: row.review_notes,
    archivedAt: row.archived_at,
    visibilityScope: row.visibility_scope,
    departmentId: row.department_id,
    departmentName: row.department_name ?? null,
    language: row.language,
    translationGroupId: row.translation_group_id,
    variantGroupId: row.variant_group_id,
    hasLatex: Boolean(row.has_latex),
    contentHash: row.content_hash,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    usageCount: row.usage_count ?? 0,
    versionCount: row.version_count ?? 0,
    ...(coding ? { starterCode: row.starter_code ?? {}, compare } : {}),
    ...(row.question_type === 'fib' ? { caseSensitive } : {}),
  };
  if (!includeSensitive) return base;
  return {
    ...base,
    correctOptions: row.correct_options,
    natAnswer: row.nat_answer === null || row.nat_answer === undefined ? null : Number(row.nat_answer),
    natTolerance: Number(row.nat_tolerance ?? 0),
    acceptedAnswers: row.text_answers,
    rubric: row.rubric,
    explanation: row.explanation,
    solutionText: row.solution_text,
    ...(coding && testCases
      ? {
          tests: testCases.map((c) => ({
            input: c.input,
            expected: c.expected_output,
            isSample: c.is_sample,
          })),
        }
      : {}),
  };
}

function buildSnapshot(row: RawQuestionRow, cases: RawTestCaseRow[]) {
  return {
    bank_code: row.bank_code,
    question_group_id: row.question_group_id,
    question_type: row.question_type,
    title: row.title,
    body: row.body,
    instructions: row.instructions,
    options: row.options,
    correct_options: row.correct_options,
    nat_answer: row.nat_answer === null ? null : Number(row.nat_answer),
    nat_tolerance: Number(row.nat_tolerance ?? 0),
    marks: Number(row.marks),
    negative_marks: Number(row.negative_marks),
    topic: row.topic,
    subtopic: row.subtopic,
    unit: row.unit,
    chapter: row.chapter,
    subject_id: row.subject_id,
    semester_number: row.semester_number,
    course_id: row.course_id,
    bloom_level: row.bloom_level,
    difficulty: row.difficulty,
    expected_time_seconds: row.expected_time_seconds,
    tags: row.tags ?? [],
    keywords: row.keywords ?? [],
    partial_credit_config: row.partial_credit_config,
    text_answers: row.text_answers,
    rubric: row.rubric,
    max_words: row.max_words,
    explanation: row.explanation,
    solution_text: row.solution_text,
    starter_code: row.starter_code ?? {},
    judge_config: row.judge_config ?? {},
    test_cases: cases.map((c) => ({
      input: c.input,
      expected: c.expected_output,
      isSample: c.is_sample,
      sortOrder: c.sort_order,
    })),
    review_status: row.review_status,
    archived_at: row.archived_at,
    visibility_scope: row.visibility_scope,
    department_id: row.department_id,
    language: row.language,
    translation_group_id: row.translation_group_id,
    variant_group_id: row.variant_group_id,
    has_latex: row.has_latex,
    content_hash: row.content_hash,
  };
}

async function appendVersion(
  db: Db,
  orgId: string,
  questionId: string,
  actorId: string,
  changeNote: string
): Promise<number> {
  const locked = (
    await db.query<RawQuestionRow>(
      `select * from public.testseries_questions where id = $1 and owner_org_id = $2 for update`,
      [questionId, orgId]
    )
  ).rows[0];
  if (!locked) throw notFound('Question not found in this college.');
  const cases =
    locked.question_type === 'coding'
      ? (
          await db.query<RawTestCaseRow>(
            `select question_id, input, expected_output, is_sample, sort_order
               from public.question_test_cases
              where question_id = $1
              order by sort_order, created_at`,
            [questionId]
          )
        ).rows
      : [];
  const next = (
    await db.query<{ n: number }>(
      `select coalesce(max(version_number), 0)::int + 1 as n
         from public.question_versions
        where question_id = $1`,
      [questionId]
    )
  ).rows[0].n;
  await db.query(
    `insert into public.question_versions (question_id, owner_org_id, version_number, snapshot, change_note, created_by)
     values ($1, $2, $3, $4::jsonb, $5, $6)`,
    [questionId, orgId, next, JSON.stringify(buildSnapshot(locked, cases)), changeNote.slice(0, 1000), actorId]
  );
  return next;
}

// ── Zod schemas ──────────────────────────────────────────────────────────────
const partialCreditSchema = z
  .object({
    mode: z.enum(['exact', 'partial_positive', 'partial_with_penalty', 'rubric']).optional(),
    perCorrectOption: z.number().min(0).max(100).optional(),
    perWrongOptionPenalty: z.number().min(0).max(100).optional(),
    allowNegativeTotal: z.boolean().optional(),
    notes: z.string().trim().max(500).optional(),
  })
  .strict()
  .nullable()
  .optional();

const questionPayloadBase = z.object({
  type: z.enum(QUESTION_TYPES),
  title: z.string().trim().max(300).nullable().optional(),
  body: z.string().trim().min(1).max(10_000),
  instructions: z.string().trim().max(5_000).nullable().optional(),
  groupId: uuid.nullable().optional(),
  options: z.array(z.string().trim().min(1).max(2000)).min(2).max(10).optional(),
  correct: z.array(z.number().int().min(0).max(9)).optional(),
  natAnswer: z.number().finite().nullable().optional(),
  natTolerance: z.number().min(0).max(1_000_000).optional(),
  marks: z.number().min(0).max(100).default(1),
  negativeMarks: z.number().min(0).max(100).default(0),
  topic: z.string().trim().max(120).nullable().optional(),
  subtopic: z.string().trim().max(120).nullable().optional(),
  unit: z.string().trim().max(120).nullable().optional(),
  chapter: z.string().trim().max(120).nullable().optional(),
  subjectId: uuid.nullable().optional(),
  semesterNumber: z.number().int().min(1).max(16).nullable().optional(),
  courseId: uuid.nullable().optional(),
  bloomLevel: z.enum(BLOOM_LEVELS).nullable().optional(),
  difficulty: z.enum(DIFFICULTIES).nullable().optional(),
  expectedTimeSeconds: z.number().int().positive().max(86_400).nullable().optional(),
  explanation: z.string().trim().max(10_000).nullable().optional(),
  solutionText: z.string().trim().max(20_000).nullable().optional(),
  tags: z.array(z.string().trim().toLowerCase().min(1).max(40)).max(20).default([]),
  keywords: z.array(z.string().trim().toLowerCase().min(1).max(60)).max(30).default([]),
  partialCreditConfig: partialCreditSchema,
  visibilityScope: z.enum(VISIBILITY_SCOPES).default('org'),
  departmentId: uuid.nullable().optional(),
  language: z.string().trim().toLowerCase().min(2).max(16).default('en'),
  answerTrue: z.boolean().optional(),
  acceptedAnswers: z.array(z.string().trim().min(1).max(200)).max(20).optional(),
  caseSensitive: z.boolean().default(false),
  rubric: z.string().trim().max(5000).nullable().optional(),
  maxWords: z.number().int().min(1).max(5000).nullable().optional(),
  starterCode: z
    .object({
      javascript: z.string().max(20_000),
      python: z.string().max(20_000),
      java: z.string().max(20_000),
      cpp: z.string().max(20_000),
    })
    .partial()
    .strict()
    .optional(),
  compare: z.enum(['exact', 'unordered', 'unordered_deep']).default('exact'),
  tests: z
    .array(
      z.object({
        input: z.string().trim().min(1).max(20_000),
        expected: z.string().trim().min(1).max(20_000),
        isSample: z.boolean().default(false),
      })
    )
    .max(50)
    .optional(),
  changeNote: z.string().trim().max(1000).optional(),
});

function validateTypeFields(q: z.infer<typeof questionPayloadBase>, ctx: z.RefinementCtx) {
  if (q.type === 'coding') {
    if (!q.starterCode || !Object.values(q.starterCode).some((c) => c?.trim())) {
      ctx.addIssue({ code: 'custom', path: ['starterCode'], message: 'Add starter code for at least one language.' });
    }
    if (!q.tests?.length) {
      ctx.addIssue({ code: 'custom', path: ['tests'], message: 'Add at least one test case.' });
    } else if (!q.tests.some((t) => t.isSample)) {
      ctx.addIssue({ code: 'custom', path: ['tests'], message: 'Mark at least one test as a sample.' });
    }
    return;
  }
  if (q.type === 'nat') {
    if (q.natAnswer === undefined || q.natAnswer === null) {
      ctx.addIssue({ code: 'custom', path: ['natAnswer'], message: 'A numeric answer is required.' });
    }
    return;
  }
  if (q.type === 'tf') {
    if (q.answerTrue === undefined) {
      ctx.addIssue({ code: 'custom', path: ['answerTrue'], message: 'Specify whether the statement is true or false.' });
    }
    return;
  }
  if (q.type === 'fib') {
    if (!q.acceptedAnswers?.length) {
      ctx.addIssue({ code: 'custom', path: ['acceptedAnswers'], message: 'Add at least one accepted answer.' });
    }
    return;
  }
  if (q.type === 'descriptive') return;
  if (!q.options || q.options.length < 2) {
    ctx.addIssue({ code: 'custom', path: ['options'], message: 'Add at least two options.' });
    return;
  }
  const correct = [...new Set(q.correct ?? [])];
  if (correct.some((i) => i >= q.options!.length)) {
    ctx.addIssue({ code: 'custom', path: ['correct'], message: 'A correct answer points to a missing option.' });
  }
  if (q.type === 'mcq' && correct.length !== 1) {
    ctx.addIssue({ code: 'custom', path: ['correct'], message: 'Single-choice questions need exactly one correct option.' });
  }
  if (q.type === 'msq' && correct.length < 1) {
    ctx.addIssue({ code: 'custom', path: ['correct'], message: 'Mark at least one correct option.' });
  }
}

const createQuestionSchema = questionPayloadBase.superRefine(validateTypeFields);
const patchQuestionSchema = questionPayloadBase.partial().extend({
  type: z.enum(QUESTION_TYPES).optional(),
  clearGroup: z.boolean().optional(),
  clearDepartment: z.boolean().optional(),
});

function buildOptionColumns(q: {
  type: QuestionType;
  options?: string[];
  correct?: number[];
  answerTrue?: boolean;
}) {
  if (q.type === 'mcq' || q.type === 'msq') {
    return {
      options: (q.options ?? []).map((text, i) => ({ id: OPTION_IDS[i], text })),
      correct: [...new Set(q.correct ?? [])].sort((a, b) => a - b).map((i) => OPTION_IDS[i]),
    };
  }
  if (q.type === 'tf') {
    return {
      options: [
        { id: 'a', text: 'True' },
        { id: 'b', text: 'False' },
      ],
      correct: [q.answerTrue ? 'a' : 'b'],
    };
  }
  return { options: null, correct: null };
}

async function ensureGroupBelongsToOrg(db: Db, orgId: string, groupId: string | null | undefined) {
  if (!groupId) return;
  const ok = (
    await db.query(`select 1 from public.question_groups where id = $1 and owner_org_id = $2`, [groupId, orgId])
  ).rowCount;
  if (!ok) throw badRequest('Passage group not found in this college.');
}

async function ensureDepartmentBelongsToOrg(db: Db, orgId: string, departmentId: string | null | undefined) {
  if (!departmentId) return;
  const ok = (
    await db.query(`select 1 from campus.departments where id = $1 and org_id = $2`, [departmentId, orgId])
  ).rowCount;
  if (!ok) throw badRequest('Department not found in this college.');
}

// ── CSV import extended column parser (preserves expert difficulty + metadata)
interface ExtraSheetMeta {
  difficultyOverride: 'expert' | null;
  title: string | null;
  instructions: string | null;
  subtopic: string | null;
  unit: string | null;
  chapter: string | null;
  bloomLevel: BloomLevel | null;
  expectedTimeSeconds: number | null;
  keywords: string[];
  solutionText: string | null;
  language: string;
  caseSensitive: boolean;
  maxWords: number | null;
  semesterNumber: number | null;
  visibilityScope: VisibilityScope;
}

const DEFAULT_META: ExtraSheetMeta = {
  difficultyOverride: null,
  title: null,
  instructions: null,
  subtopic: null,
  unit: null,
  chapter: null,
  bloomLevel: null,
  expectedTimeSeconds: null,
  keywords: [],
  solutionText: null,
  language: 'en',
  caseSensitive: false,
  maxWords: null,
  semesterNumber: null,
  visibilityScope: 'org',
};

function parseExtendedSheet(csv: string) {
  const rawRows = parseCsv(csv).filter((r) => r.some((c) => c.trim() !== ''));
  const byLine = new Map<number, ExtraSheetMeta>();
  const extraErrors: Array<{ line: number; message: string }> = [];
  if (rawRows.length === 0) {
    return { questions: [] as SheetQuestion[], errors: [{ line: 1, message: 'The file is empty.' }], byLine };
  }
  if (rawRows.length - 1 > 500) {
    return {
      questions: [] as SheetQuestion[],
      errors: [{ line: 1, message: 'Import at most 500 questions at a time.' }],
      byLine,
    };
  }

  const norm = (h: string) => h.toLowerCase().replace(/[^a-z0-9]/g, '');
  const headers = rawRows[0].map(norm);
  const find = (...names: string[]) => headers.findIndex((h) => names.includes(h));

  const diffCol = find('difficulty', 'level');
  const titleCol = find('title', 'heading', 'name');
  const instrCol = find('instructions', 'instruction', 'notes');
  const subtopicCol = find('subtopic', 'subtopics');
  const unitCol = find('unit', 'module');
  const chapterCol = find('chapter', 'lesson');
  const bloomCol = find('bloom', 'bloomlevel', 'bloomslevel', 'cognitivelevel');
  const timeCol = find('expectedtime', 'expectedtimeseconds', 'timeseconds', 'time');
  const kwCol = find('keywords', 'keyword', 'searchterms');
  const solCol = find('solutiontext', 'detailedsolution', 'solution');
  const explCol = find('explanation', 'reason');
  const langCol = find('language', 'lang');
  const caseCol = find('casesensitive', 'case', 'casesensitivity');
  const maxWordsCol = find('maxwords', 'wordlimit', 'maxwordcount');
  const semCol = find('semesternumber', 'semester', 'sem');
  const visCol = find('visibilityscope', 'visibility', 'scope');

  // Remap 'expert' -> 'hard' before delegating core parsing to @repo/assessment-core parseQuestionSheet,
  // then restore difficulty: 'expert' using byLine.difficultyOverride.
  const sanitizedRows = rawRows.map((row, idx) => {
    if (idx === 0) return row;
    const line = idx + 1;
    const get = (c: number) => (c >= 0 ? (row[c] ?? '').trim() : '');
    const meta: ExtraSheetMeta = { ...DEFAULT_META, keywords: [] };

    const clone = [...row];
    if (diffCol >= 0 && get(diffCol).toLowerCase() === 'expert') {
      meta.difficultyOverride = 'expert';
      clone[diffCol] = 'hard';
    }

    const title = get(titleCol);
    if (title) {
      if (title.length > 300) extraErrors.push({ line, message: 'Title must be 300 characters or fewer.' });
      else meta.title = title;
    }
    const instructions = get(instrCol);
    if (instructions) {
      if (instructions.length > 5000) extraErrors.push({ line, message: 'Instructions must be 5,000 characters or fewer.' });
      else meta.instructions = instructions;
    }
    const subtopic = get(subtopicCol);
    if (subtopic) meta.subtopic = subtopic.slice(0, 120);
    const unit = get(unitCol);
    if (unit) meta.unit = unit.slice(0, 120);
    const chapter = get(chapterCol);
    if (chapter) meta.chapter = chapter.slice(0, 120);

    const bloomRaw = get(bloomCol).toLowerCase();
    if (bloomRaw) {
      if (!(BLOOM_LEVELS as readonly string[]).includes(bloomRaw)) {
        extraErrors.push({ line, message: `Bloom level must be one of: ${BLOOM_LEVELS.join(', ')}.` });
      } else {
        meta.bloomLevel = bloomRaw as BloomLevel;
      }
    }

    const timeRaw = get(timeCol);
    if (timeRaw) {
      const n = Number(timeRaw);
      if (!Number.isInteger(n) || n < 1 || n > 86_400) {
        extraErrors.push({ line, message: 'Expected time must be a positive whole number of seconds.' });
      } else {
        meta.expectedTimeSeconds = n;
      }
    }

    const kwRaw = get(kwCol);
    if (kwRaw) {
      const kws = [...new Set(kwRaw.split(/[,;|]/).map((k) => k.trim().toLowerCase()).filter(Boolean))];
      if (kws.length > 30 || kws.some((k) => k.length > 60)) {
        extraErrors.push({ line, message: 'Use up to 30 keywords of up to 60 characters each.' });
      } else {
        meta.keywords = kws;
      }
    }

    // If both Explanation and Solution columns exist, store Solution separately in solution_text.
    // If only SolutionText / DetailedSolution exists, also store in solution_text.
    if (solCol >= 0) {
      const solRaw = get(solCol);
      const isDedicatedCol = headers[solCol] !== 'solution' || explCol >= 0;
      if (solRaw && isDedicatedCol) {
        if (solRaw.length > 20_000) extraErrors.push({ line, message: 'Solution must be 20,000 characters or fewer.' });
        else meta.solutionText = solRaw;
      }
    }

    const langRaw = get(langCol).toLowerCase();
    if (langRaw) {
      if (langRaw.length < 2 || langRaw.length > 16) {
        extraErrors.push({ line, message: 'Language code must be 2–16 characters (e.g. en, hi, ta).' });
      } else {
        meta.language = langRaw;
      }
    }

    const caseRaw = get(caseCol).toLowerCase();
    if (caseRaw) {
      if (['true', 'yes', 'y', '1'].includes(caseRaw)) meta.caseSensitive = true;
      else if (!['false', 'no', 'n', '0'].includes(caseRaw)) {
        extraErrors.push({ line, message: 'Case sensitive must be true/false or yes/no.' });
      }
    }

    const maxWordsRaw = get(maxWordsCol);
    if (maxWordsRaw) {
      const n = Number(maxWordsRaw);
      if (!Number.isInteger(n) || n < 1 || n > 5000) {
        extraErrors.push({ line, message: 'Max words must be a whole number between 1 and 5000.' });
      } else {
        meta.maxWords = n;
      }
    }

    const semRaw = get(semCol);
    if (semRaw) {
      const n = Number(semRaw);
      if (!Number.isInteger(n) || n < 1 || n > 16) {
        extraErrors.push({ line, message: 'Semester number must be between 1 and 16.' });
      } else {
        meta.semesterNumber = n;
      }
    }

    const visRaw = get(visCol).toLowerCase();
    if (visRaw) {
      if (!(VISIBILITY_SCOPES as readonly string[]).includes(visRaw)) {
        extraErrors.push({ line, message: `Visibility scope must be one of: ${VISIBILITY_SCOPES.join(', ')}.` });
      } else {
        meta.visibilityScope = visRaw as VisibilityScope;
      }
    }

    byLine.set(line, meta);
    return clone;
  });

  const normalizedCsv = toPlainRfc4180Csv(sanitizedRows[0], sanitizedRows.slice(1));
  const parsed = parseQuestionSheet(normalizedCsv);
  // Safe LaTeX check on imported rows
  const questions = parsed.questions.map((q) => {
    const meta = byLine.get(q.line) ?? DEFAULT_META;
    const latex = inspectLatex([q.body, meta.title, meta.instructions, q.explanation, meta.solutionText, ...q.options]);
    if (latex.error) extraErrors.push({ line: q.line, message: latex.error });
    return {
      ...q,
      difficulty: (meta.difficultyOverride ?? q.difficulty) as Difficulty | null,
    };
  });
  const errors = [...parsed.errors, ...extraErrors].sort((a, b) => a.line - b.line);
  return { questions, errors, byLine };
}

// ── Shared SELECT fragment ───────────────────────────────────────────────────
const QUESTION_SELECT_COLS = `
  q.id, q.bank_code, q.question_group_id, q.question_type, q.title, q.body, q.instructions,
  q.options, q.correct_options, q.nat_answer, q.nat_tolerance, q.marks, q.negative_marks,
  q.topic, q.subtopic, q.unit, q.chapter, q.subject_id, q.semester_number, q.course_id,
  q.bloom_level, q.difficulty, q.expected_time_seconds, q.explanation, q.solution_text,
  q.tags, q.keywords, q.partial_credit_config, q.starter_code, q.judge_config,
  q.text_answers, q.rubric, q.max_words, q.author_id, q.reviewer_id, q.review_status,
  q.reviewed_at, q.review_notes, q.archived_at, q.visibility_scope, q.department_id,
  q.language, q.translation_group_id, q.variant_group_id, q.has_latex, q.content_hash,
  q.created_at, q.updated_at,
  au.full_name as author_name,
  ru.full_name as reviewer_name,
  d.name as department_name,
  qg.title as group_title,
  (select count(*)::int from public.test_questions tq where tq.question_id = q.id) as usage_count,
  (select count(*)::int from public.question_versions qv where qv.question_id = q.id) as version_count
`;

const QUESTION_JOINS = `
  from public.testseries_questions q
  left join public.users au on au.id = q.author_id
  left join public.users ru on ru.id = q.reviewer_id
  left join campus.departments d on d.id = q.department_id and d.org_id = q.owner_org_id
  left join public.question_groups qg on qg.id = q.question_group_id and qg.owner_org_id = q.owner_org_id
`;

// =============================================================================
// 1. STATIC ROUTES (declared before /:id so Express never parses them as UUID)
// =============================================================================

/** Duplicate scan across active questions in this college. */
questionBankRouter.get('/duplicates', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, ['content.create', 'assessments.create', 'reports.view']);
  const threshold = Math.min(1, Math.max(0.5, Number(req.query.threshold ?? 0.75) || 0.75));
  const includeArchived = req.query.archived === 'true';

  const result = await asUser(userId, async (db) => {
    const viewer = await getViewerContext(db, orgId, userId);
    const params: unknown[] = viewer.isOrgManager ? [orgId] : [orgId, userId, viewer.departmentIds];
    params.push(DUPLICATE_SCAN_LIMIT + 1);
    const limitParam = `$${params.length}`;
    const vis = visibilitySql('q', viewer, '$1', '$2', '$3');
    const rows = (
      await db.query<RawQuestionRow>(
        `select q.id, q.bank_code, q.question_type, q.title, q.body, q.options, q.difficulty, q.topic,
                q.review_status, q.content_hash, q.archived_at, q.created_at, q.updated_at, q.visibility_scope,
                q.author_id, q.department_id
           from public.testseries_questions q
          where q.owner_org_id = $1
            ${includeArchived ? '' : 'and q.archived_at is null'}
            and ${vis}
          order by q.updated_at desc
          limit ${limitParam}`,
        params
      )
    ).rows;
    const truncated = rows.length > DUPLICATE_SCAN_LIMIT;
    const scanned = truncated ? rows.slice(0, DUPLICATE_SCAN_LIMIT) : rows;

    // 1. Exact duplicate clusters by content_hash
    const byHash = new Map<string, RawQuestionRow[]>();
    for (const r of scanned) {
      const hash = r.content_hash ?? computeContentHash(r.question_type, r.body, r.options);
      const list = byHash.get(hash) ?? [];
      list.push(r);
      byHash.set(hash, list);
    }
    const exactGroups = [...byHash.entries()]
      .filter(([, list]) => list.length > 1)
      .map(([hash, list]) => ({
        kind: 'exact' as const,
        similarity: 1,
        contentHash: hash,
        questions: list.map((q) => ({
          id: q.id,
          bankCode: q.bank_code,
          type: q.question_type,
          title: q.title,
          body: q.body,
          topic: q.topic,
          difficulty: q.difficulty,
          reviewStatus: q.review_status,
          updatedAt: q.updated_at,
        })),
      }));

    // 2. Near-duplicate pairs (excluding already exact-identical pairs)
    const exactPairKeys = new Set<string>();
    for (const g of exactGroups) {
      for (let i = 0; i < g.questions.length; i++) {
        for (let j = i + 1; j < g.questions.length; j++) {
          exactPairKeys.add([g.questions[i].id, g.questions[j].id].sort().join(':'));
        }
      }
    }
    const nearPairs: Array<{
      kind: 'near';
      similarity: number;
      questions: Array<{
        id: string;
        bankCode: string | null;
        type: string;
        title: string | null;
        body: string;
        topic: string | null;
        difficulty: string | null;
        reviewStatus: string;
        updatedAt: string;
      }>;
    }> = [];
    for (let i = 0; i < scanned.length; i++) {
      for (let j = i + 1; j < scanned.length; j++) {
        const a = scanned[i];
        const b = scanned[j];
        if (exactPairKeys.has([a.id, b.id].sort().join(':'))) continue;
        const sim = textSimilarity(a.body, b.body);
        if (sim >= threshold) {
          nearPairs.push({
            kind: 'near',
            similarity: sim,
            questions: [a, b].map((q) => ({
              id: q.id,
              bankCode: q.bank_code,
              type: q.question_type,
              title: q.title,
              body: q.body,
              topic: q.topic,
              difficulty: q.difficulty,
              reviewStatus: q.review_status,
              updatedAt: q.updated_at,
            })),
          });
        }
      }
    }
    nearPairs.sort((a, b) => b.similarity - a.similarity);

    return {
      threshold,
      scannedCount: scanned.length,
      truncated,
      exactGroups,
      nearPairs: nearPairs.slice(0, 100),
    };
  });
  res.json(result);
});

/** Pre-save duplicate check for an editor form. */
questionBankRouter.post('/check-duplicate', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, ['content.create', 'assessments.create']);
  const body = z
    .object({
      questionType: z.enum(QUESTION_TYPES).default('mcq'),
      body: z.string().trim().min(1).max(10_000),
      options: z.array(z.string().trim().max(2000)).optional(),
      excludeId: uuid.optional(),
      threshold: z.number().min(0.5).max(1).default(0.75),
    })
    .parse(req.body);

  const hash = computeContentHash(body.questionType, body.body, body.options);
  const matches = await asUser(userId, async (db) => {
    const viewer = await getViewerContext(db, orgId, userId);
    const vis = visibilitySql('q', viewer, '$1', '$2', '$3');
    const dupParams: unknown[] = viewer.isOrgManager ? [orgId] : [orgId, userId, viewer.departmentIds];
    let excludeClause = '';
    if (body.excludeId) {
      dupParams.push(body.excludeId);
      excludeClause = `and q.id <> $${dupParams.length}`;
    }
    const rows = (
      await db.query<{
        id: string;
        bank_code: string | null;
        question_type: string;
        title: string | null;
        body: string;
        content_hash: string | null;
        options: Array<{ id: string; text: string }> | null;
        review_status: string;
      }>(
        `select q.id, q.bank_code, q.question_type, q.title, q.body, q.content_hash, q.options, q.review_status
           from public.testseries_questions q
          where q.owner_org_id = $1
            and q.archived_at is null
            ${excludeClause}
            and ${vis}
          order by q.updated_at desc
          limit ${DUPLICATE_SCAN_LIMIT}`,
        dupParams
      )
    ).rows;
    const exactMatches = [];
    const nearMatches = [];
    for (const r of rows) {
      const rHash = r.content_hash ?? computeContentHash(r.question_type, r.body, r.options);
      if (rHash === hash) {
        exactMatches.push({
          id: r.id,
          bankCode: r.bank_code,
          type: r.question_type,
          title: r.title,
          body: r.body,
          reviewStatus: r.review_status,
          similarity: 1,
        });
      } else {
        const sim = textSimilarity(body.body, r.body);
        if (sim >= body.threshold) {
          nearMatches.push({
            id: r.id,
            bankCode: r.bank_code,
            type: r.question_type,
            title: r.title,
            body: r.body,
            reviewStatus: r.review_status,
            similarity: sim,
          });
        }
      }
    }
    nearMatches.sort((a, b) => b.similarity - a.similarity);
    return { contentHash: hash, exactMatches, nearMatches: nearMatches.slice(0, 10) };
  });
  res.json(matches);
});

/** Downloadable CSV template with full W3 metadata columns. */
questionBankRouter.get('/export/template', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, ['content.create', 'assessments.create']);
  const headers = [
    'Type', 'Title', 'Question', 'Instructions',
    'Option A', 'Option B', 'Option C', 'Option D',
    'Answer', 'Tolerance', 'Marks', 'Negative marks',
    'Topic', 'Subtopic', 'Unit', 'Chapter', 'Difficulty', 'Bloom level',
    'Expected time', 'Tags', 'Keywords', 'Explanation', 'Solution', 'Rubric',
    'Case sensitive', 'Max words', 'Language', 'Semester number', 'Visibility scope',
  ];
  const rows = [
    [
      'mcq', 'Train speed', 'A train covers 120 km in 2 hours. What is its speed?', 'Choose one option.',
      '40 km/h', '60 km/h', '80 km/h', '100 km/h',
      'B', '', '1', '0.25',
      'Speed and distance', 'Average speed', 'Unit 1', 'Kinematics', 'easy', 'apply',
      '45', 'quant, speed', 'train, velocity', 'Speed = distance / time = 60 km/h', 'v = 120/2 = 60 km/h', '',
      '', '', 'en', '1', 'org',
    ],
    [
      'nat', 'Matrix eigenvalue', 'Find the largest eigenvalue of $[[2,0],[0,5]]$.', 'Enter an integer.',
      '', '', '', '',
      '5', '0', '2', '0',
      'Linear algebra', 'Eigenvalues', 'Unit 2', 'Matrices', 'expert', 'analyze',
      '90', 'math, linear-algebra', 'eigenvalue, matrix', 'Diagonal entries are eigenvalues.', 'det(A - λI) = (2-λ)(5-λ) = 0', '',
      '', '', 'en', '3', 'org',
    ],
    [
      'fib', 'Chemical symbol', 'Formula for table salt is ___.', '',
      '', '', '', '',
      'NaCl', '', '1', '0',
      'Chemistry', 'Compounds', 'Unit 1', 'Salts', 'easy', 'remember',
      '20', 'chem', 'salt, sodium', 'Sodium chloride.', 'Na+ and Cl- combine to form NaCl.', '',
      'true', '', 'en', '1', 'org',
    ],
    [
      'descriptive', 'Processes vs threads', 'Explain the difference between a process and a thread.', 'Write concisely.',
      '', '', '', '',
      '', '', '5', '0',
      'Operating systems', 'Concurrency', 'Unit 3', 'Processes', 'medium', 'understand',
      '300', 'os', 'process, thread', '', 'Processes have isolated address spaces; threads share memory.', '2m definitions, 2m memory, 1m example',
      '', '150', 'en', '4', 'org',
    ],
  ];
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="question-bank-template.csv"');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.send(toCsv(headers, rows));
});

/** Preview bulk CSV import with full metadata columns + duplicate warnings. */
const importBodySchema = z.object({ csv: z.string().min(1).max(2_500_000) });

questionBankRouter.post('/import/preview', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requirePermission(userId, orgId, 'content.create');
  const { csv } = importBodySchema.parse(req.body);
  const { questions, errors, byLine } = parseExtendedSheet(csv);

  const existingHashes = await asUser(userId, async (db) => {
    const viewer = await getViewerContext(db, orgId, userId);
    const vis = visibilitySql('q', viewer, '$1', '$2', '$3');
    const hashParams: unknown[] = viewer.isOrgManager ? [orgId] : [orgId, userId, viewer.departmentIds];
    const rows = (
      await db.query<{ id: string; bank_code: string | null; content_hash: string | null }>(
        `select q.id, q.bank_code, q.content_hash
           from public.testseries_questions q
          where q.owner_org_id = $1 and q.archived_at is null and q.content_hash is not null and ${vis}`,
        hashParams
      )
    ).rows;
    return new Map(rows.map((r) => [r.content_hash!, { id: r.id, bankCode: r.bank_code }]));
  });

  const duplicateWarnings: Array<{ line: number; existingId: string; existingBankCode: string | null }> = [];
  for (const q of questions) {
    const hash = computeContentHash(q.type, q.body, q.options);
    const hit = existingHashes.get(hash);
    if (hit) duplicateWarnings.push({ line: q.line, existingId: hit.id, existingBankCode: hit.bankCode });
  }

  const byType = Object.fromEntries(
    ['mcq', 'msq', 'nat', 'tf', 'fib', 'descriptive'].map((t) => [t, questions.filter((q) => q.type === t).length])
  );

  res.json({
    summary: {
      valid: questions.length,
      invalid: errors.length,
      duplicates: duplicateWarnings.length,
      byType,
    },
    errors,
    duplicateWarnings,
    sample: questions.slice(0, 8).map((q) => {
      const m = byLine.get(q.line) ?? DEFAULT_META;
      return {
        line: q.line,
        type: q.type,
        title: m.title,
        body: q.body,
        difficulty: q.difficulty,
        bloomLevel: m.bloomLevel,
        topic: q.topic,
        subtopic: m.subtopic,
        unit: m.unit,
        chapter: m.chapter,
        expectedTimeSeconds: m.expectedTimeSeconds,
        marks: q.marks,
        negativeMarks: q.negativeMarks,
        options: q.options,
        correct: q.correct,
        natAnswer: q.natAnswer,
        acceptedAnswers: q.textAnswers,
        tags: q.tags,
        keywords: m.keywords,
        language: m.language,
        caseSensitive: m.caseSensitive,
        maxWords: m.maxWords,
      };
    }),
  });
});

/** Atomic all-or-nothing import into the standalone question bank with v1 snapshots. */
questionBankRouter.post('/import', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requirePermission(userId, orgId, 'content.create');
  const { csv } = importBodySchema.parse(req.body);
  const { questions, errors, byLine } = parseExtendedSheet(csv);
  if (errors.length) {
    throw badRequest(`Fix ${errors.length} ${errors.length === 1 ? 'line' : 'lines'} first — nothing was imported.`, errors);
  }
  if (questions.length === 0) throw badRequest('The sheet has no questions.');

  const result = await asUser(userId, async (db) => {
    const importedIds: string[] = [];
    for (const q of questions) {
      const m = byLine.get(q.line) ?? DEFAULT_META;
      const choice = q.options.length > 0;
      const options = choice ? q.options.map((text, i) => ({ id: OPTION_IDS[i], text })) : null;
      const correct = choice ? q.correct.map((i) => OPTION_IDS[i]) : null;
      const judgeConfig = q.type === 'fib' && m.caseSensitive ? { caseSensitive: true } : {};
      const latex = inspectLatex([q.body, m.title, m.instructions, q.explanation, m.solutionText, ...q.options]);
      const contentHash = computeContentHash(q.type, q.body, q.options);

      const inserted = (
        await db.query<{ id: string }>(
          `insert into public.testseries_questions
             (question_type, title, body, instructions, options, correct_options,
              nat_answer, nat_tolerance, marks, negative_marks,
              topic, subtopic, unit, chapter, semester_number, bloom_level, difficulty,
              expected_time_seconds, explanation, solution_text,
              owner_org_id, visibility, visibility_scope, author_id, review_status,
              tags, keywords, text_answers, rubric, judge_config, max_words,
              language, has_latex, content_hash)
           values
             ($1, $2, $3, $4, $5::jsonb, $6::jsonb,
              $7, $8, $9, $10,
              $11, $12, $13, $14, $15, $16, $17,
              $18, $19, $20,
              $21, 'private', $22, $23, 'draft',
              $24, $25, $26::jsonb, $27, $28::jsonb, $29,
              $30, $31, $32)
           returning id`,
          [
            q.type,
            m.title,
            q.body,
            m.instructions,
            options ? JSON.stringify(options) : null,
            correct ? JSON.stringify(correct) : null,
            q.natAnswer,
            q.natTolerance,
            q.marks,
            q.negativeMarks,
            q.topic,
            m.subtopic,
            m.unit,
            m.chapter,
            m.semesterNumber,
            m.bloomLevel,
            q.difficulty,
            m.expectedTimeSeconds,
            q.explanation,
            m.solutionText,
            orgId,
            m.visibilityScope,
            userId,
            q.tags,
            m.keywords,
            q.type === 'fib' ? JSON.stringify(q.textAnswers) : null,
            q.rubric,
            JSON.stringify(judgeConfig),
            q.type === 'descriptive' ? m.maxWords : null,
            m.language,
            latex.hasLatex,
            contentHash,
          ]
        )
      ).rows[0];
      await appendVersion(db, orgId, inserted.id, userId, 'Imported via CSV');
      importedIds.push(inserted.id);
    }
    return { imported: importedIds.length, ids: importedIds };
  });
  res.status(201).json(result);
});

/** Filterable CSV export with formula-injection protection and audit logging. */
questionBankRouter.get('/export', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, ['content.create', 'assessments.create']);

  const { clauses, params, viewer } = await buildFilterQuery(userId, orgId, req.query as Record<string, unknown>);
  const idsRaw = typeof req.query.ids === 'string' ? req.query.ids.split(',').map((s) => s.trim()).filter(Boolean) : [];
  if (idsRaw.length > 0) {
    const validIds = z.array(uuid).max(500).parse(idsRaw);
    params.push(validIds);
    clauses.push(`q.id = any($${params.length}::uuid[])`);
  }

  const rows = await asUser(userId, async (db) => {
    void viewer;
    return (
      await db.query<RawQuestionRow>(
        `select ${QUESTION_SELECT_COLS} ${QUESTION_JOINS}
          where ${clauses.join(' and ')}
          order by q.bank_code nulls last, q.created_at desc
          limit 2000`,
        params
      )
    ).rows;
  });

  await logExport(orgId, userId, 'question_bank', `Exported ${rows.length} questions from question bank`);

  const maxOpts = Math.max(4, ...rows.map((r) => r.options?.length ?? 0));
  const optHeaders = Array.from({ length: maxOpts }, (_, i) => `Option ${OPTION_IDS[i].toUpperCase()}`);
  const headers = [
    'Bank code', 'Type', 'Title', 'Question', 'Instructions',
    ...optHeaders,
    'Answer', 'Tolerance', 'Marks', 'Negative marks',
    'Topic', 'Subtopic', 'Unit', 'Chapter', 'Difficulty', 'Bloom level',
    'Expected time', 'Tags', 'Keywords', 'Explanation', 'Solution', 'Rubric',
    'Case sensitive', 'Max words', 'Language', 'Semester number',
    'Review status', 'Visibility scope', 'Archived',
  ];

  const csvRows = rows.map((r) => {
    const opts = r.options ?? [];
    const optCells = Array.from({ length: maxOpts }, (_, i) => opts[i]?.text ?? '');
    let answer = '';
    if (r.question_type === 'nat') answer = r.nat_answer === null ? '' : String(r.nat_answer);
    else if (r.question_type === 'fib') answer = (r.text_answers ?? []).join('|');
    else if (r.question_type === 'tf') {
      const first = (r.correct_options ?? [])[0];
      answer = first === 'a' ? 'True' : first === 'b' ? 'False' : '';
    } else if (r.question_type === 'mcq' || r.question_type === 'msq') {
      answer = (r.correct_options ?? []).map((id) => id.toUpperCase()).join(',');
    }
    const caseSensitive = Boolean((r.judge_config as Record<string, unknown> | null)?.caseSensitive);
    return [
      r.bank_code ?? '',
      r.question_type,
      r.title ?? '',
      r.body,
      r.instructions ?? '',
      ...optCells,
      answer,
      r.question_type === 'nat' ? String(r.nat_tolerance ?? 0) : '',
      String(Number(r.marks)),
      String(Number(r.negative_marks)),
      r.topic ?? '',
      r.subtopic ?? '',
      r.unit ?? '',
      r.chapter ?? '',
      r.difficulty ?? '',
      r.bloom_level ?? '',
      r.expected_time_seconds ?? '',
      (r.tags ?? []).join(', '),
      (r.keywords ?? []).join(', '),
      r.explanation ?? '',
      r.solution_text ?? '',
      r.rubric ?? '',
      r.question_type === 'fib' ? String(caseSensitive) : '',
      r.question_type === 'descriptive' ? (r.max_words ?? '') : '',
      r.language,
      r.semester_number ?? '',
      r.review_status,
      r.visibility_scope,
      r.archived_at ? 'yes' : 'no',
    ];
  });

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="question-bank.csv"');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.send(toCsv(headers, csvRows));
});

// ── Passages / Reading comprehension groups (public.question_groups) ─────────
const groupSchema = z.object({
  title: z.string().trim().min(1).max(200),
  stimulus: z.string().trim().min(1).max(20_000),
});

questionBankRouter.get('/groups', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, ['content.create', 'assessments.create', 'reports.view']);
  const includeArchived = req.query.archived === 'true';
  const rows = await asUser(userId, async (db) => {
    return (
      await db.query<{
        id: string;
        title: string | null;
        stimulus: string;
        created_by: string | null;
        created_at: string;
        updated_at: string;
        archived_at: string | null;
        question_count: number;
      }>(
        `select g.id, g.title, g.stimulus, g.created_by, g.created_at, g.updated_at, g.archived_at,
                (select count(*)::int from public.testseries_questions q where q.question_group_id = g.id and q.archived_at is null) as question_count
           from public.question_groups g
          where g.owner_org_id = $1
            ${includeArchived ? '' : 'and g.archived_at is null'}
          order by g.updated_at desc`,
        [orgId]
      )
    ).rows;
  });
  res.json(
    rows.map((r) => ({
      id: r.id,
      title: r.title,
      stimulus: r.stimulus,
      createdBy: r.created_by,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      archivedAt: r.archived_at,
      questionCount: r.question_count,
    }))
  );
});

questionBankRouter.post('/groups', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requirePermission(userId, orgId, 'content.create');
  const body = groupSchema.parse(req.body);
  const latex = inspectLatex([body.title, body.stimulus]);
  if (latex.error) throw badRequest(latex.error);
  const created = await asUser(userId, async (db) => {
    return (
      await db.query<{
        id: string;
        title: string | null;
        stimulus: string;
        created_at: string;
        updated_at: string;
      }>(
        `insert into public.question_groups (owner_org_id, created_by, title, stimulus)
         values ($1, $2, $3, $4)
         returning id, title, stimulus, created_at, updated_at`,
        [orgId, userId, body.title, body.stimulus]
      )
    ).rows[0];
  });
  res.status(201).json({
    id: created.id,
    title: created.title,
    stimulus: created.stimulus,
    createdAt: created.created_at,
    updatedAt: created.updated_at,
    questionCount: 0,
  });
});

questionBankRouter.patch('/groups/:groupId', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const groupId = uuid.parse(req.params.groupId);
  await requirePermission(userId, orgId, 'content.create');
  const body = groupSchema.partial().parse(req.body);
  const latex = inspectLatex([body.title, body.stimulus]);
  if (latex.error) throw badRequest(latex.error);
  const updated = await asUser(userId, async (db) => {
    return (
      await db.query<{ id: string; title: string | null; stimulus: string; updated_at: string }>(
        `update public.question_groups
            set title = coalesce($3, title),
                stimulus = coalesce($4, stimulus)
          where id = $1 and owner_org_id = $2
          returning id, title, stimulus, updated_at`,
        [groupId, orgId, body.title ?? null, body.stimulus ?? null]
      )
    ).rows[0];
  });
  if (!updated) throw notFound('Passage group not found in this college.');
  res.json(updated);
});

questionBankRouter.delete('/groups/:groupId', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const groupId = uuid.parse(req.params.groupId);
  await requirePermission(userId, orgId, 'content.create');
  const hard = req.query.hard === 'true';
  const result = await asUser(userId, async (db) => {
    const exists = (
      await db.query(`select 1 from public.question_groups where id = $1 and owner_org_id = $2`, [groupId, orgId])
    ).rowCount;
    if (!exists) throw notFound('Passage group not found in this college.');
    const linked = (
      await db.query<{ n: number }>(
        `select count(*)::int as n from public.testseries_questions where question_group_id = $1`,
        [groupId]
      )
    ).rows[0].n;
    if (hard) {
      if (linked > 0) {
        throw conflict(`Cannot delete this passage while ${linked} question${linked === 1 ? ' references' : 's reference'} it. Archive it instead.`);
      }
      await db.query(`delete from public.question_groups where id = $1 and owner_org_id = $2`, [groupId, orgId]);
      return { deleted: true, archived: false };
    }
    await db.query(`update public.question_groups set archived_at = now() where id = $1 and owner_org_id = $2`, [groupId, orgId]);
    return { deleted: false, archived: true };
  });
  res.json(result);
});

/** Student-safe paper preview (I3.03): strips all answer keys, rubrics, explanations, solutions & hidden test cases. */
questionBankRouter.get('/preview-test/:testId', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const testId = uuid.parse(req.params.testId);
  await requireAnyPermission(userId, orgId, ['content.create', 'assessments.create']);

  const usable = await asUser(userId, async (db) => {
    const row = (
      await db.query<{ ok: boolean }>(`select campus.test_usable_by_org($1, $2) as ok`, [testId, orgId])
    ).rows[0];
    return row?.ok === true;
  });
  if (!usable) throw notFound('Test not found or not available to this college.');

  const preview = await asSystem(async (db) => {
    const test = (
      await db.query<{
        id: string;
        title: string;
        instructions: string | null;
        duration_seconds: number;
        section_time_locked: boolean;
      }>(
        `select id, title, instructions, duration_seconds, section_time_locked
           from public.tests
          where id = $1 and deleted_at is null`,
        [testId]
      )
    ).rows[0];
    if (!test) return null;

    const sections = (
      await db.query<{ id: string; name: string; duration_seconds: number | null; sort_order: number }>(
        `select id, name, duration_seconds, sort_order
           from public.test_sections
          where test_id = $1
          order by sort_order, created_at`,
        [testId]
      )
    ).rows;

    const rows = (
      await db.query<
        RawQuestionRow & {
          sort_order: number;
          section_id: string | null;
          marks_override: string | null;
        }
      >(
        `select q.*, tq.sort_order, tq.section_id, tq.marks_override,
                qg.title as group_title, qg.stimulus as group_stimulus
           from public.test_questions tq
           join public.testseries_questions q on q.id = tq.question_id
           left join public.question_groups qg on qg.id = q.question_group_id and qg.owner_org_id = q.owner_org_id
          where tq.test_id = $1
          order by tq.sort_order, q.created_at`,
        [testId]
      )
    ).rows;

    const codingIds = rows.filter((r) => r.question_type === 'coding').map((r) => r.id);
    const sampleCases =
      codingIds.length === 0
        ? []
        : (
            await db.query<RawTestCaseRow>(
              `select question_id, input, expected_output, is_sample, sort_order
                 from public.question_test_cases
                where question_id = any($1::uuid[]) and is_sample = true
                order by sort_order, created_at`,
              [codingIds]
            )
          ).rows;

    const questions = rows.map((row) => {
      // Canonical strip from @repo/assessment-core PLUS extra W3 private columns.
      const stripped = stripQuestionForStudent(row as unknown as Record<string, unknown>);
      delete (stripped as Record<string, unknown>).solution_text;
      delete (stripped as Record<string, unknown>).review_notes;
      delete (stripped as Record<string, unknown>).reviewer_id;
      delete (stripped as Record<string, unknown>).author_id;
      delete (stripped as Record<string, unknown>).content_hash;
      delete (stripped as Record<string, unknown>).partial_credit_config;
      delete (stripped as Record<string, unknown>).keywords;

      const effectiveMarks = row.marks_override !== null ? Number(row.marks_override) : Number(row.marks);
      return {
        id: stripped.id as string,
        bankCode: (stripped.bank_code as string | null) ?? null,
        type: stripped.question_type as QuestionType,
        title: (stripped.title as string | null) ?? null,
        body: stripped.body as string,
        instructions: (stripped.instructions as string | null) ?? null,
        options: (stripped.options as Array<{ id: string; text: string }> | null) ?? null,
        marks: effectiveMarks,
        negativeMarks: Number(stripped.negative_marks ?? 0),
        maxWords: (stripped.max_words as number | null) ?? null,
        language: (stripped.language as string) ?? 'en',
        hasLatex: Boolean(stripped.has_latex),
        sectionId: row.section_id,
        sortOrder: row.sort_order,
        groupId: row.question_group_id,
        groupTitle: row.group_title ?? null,
        groupStimulus: row.group_stimulus ?? null,
        ...(row.question_type === 'coding'
          ? {
              starterCode: (stripped.starter_code as Record<string, string>) ?? {},
              sampleTests: sampleCases
                .filter((c) => c.question_id === row.id)
                .map((c) => ({ input: c.input, expected: c.expected_output })),
            }
          : {}),
      };
    });

    const totalMarks = Math.round(questions.reduce((s, q) => s + q.marks, 0) * 100) / 100;
    return {
      mode: 'student_preview' as const,
      test: {
        id: test.id,
        title: test.title,
        instructions: test.instructions,
        durationMinutes: Math.round(test.duration_seconds / 60),
        sectionTimeLocked: test.section_time_locked,
        totalQuestions: questions.length,
        totalMarks,
      },
      sections: sections.map((s) => ({
        id: s.id,
        name: s.name,
        durationMinutes: s.duration_seconds === null ? null : Math.round(s.duration_seconds / 60),
      })),
      questions,
    };
  });

  if (!preview) throw notFound('Test not found.');
  res.json(preview);
});

// =============================================================================
// 2. FILTERED LIST & CREATE
// =============================================================================

async function buildFilterQuery(userId: string, orgId: string, query: Record<string, unknown>) {
  const viewer = await asUser(userId, (db) => getViewerContext(db, orgId, userId));
  const params: unknown[] = viewer.isOrgManager ? [orgId] : [orgId, userId, viewer.departmentIds];
  const clauses: string[] = [
    `q.owner_org_id = $1`,
    visibilitySql('q', viewer, '$1', '$2', '$3'),
  ];

  const str = (key: string) => {
    const v = query[key];
    return typeof v === 'string' && v.trim() ? v.trim() : null;
  };

  const archived = str('archived') ?? 'false';
  if (archived === 'false') clauses.push(`q.archived_at is null`);
  else if (archived === 'true') clauses.push(`q.archived_at is not null`);

  const qSearch = str('q');
  if (qSearch) {
    params.push(`%${qSearch}%`);
    const p = `$${params.length}`;
    clauses.push(`(q.body ilike ${p} or coalesce(q.title, '') ilike ${p} or coalesce(q.bank_code, '') ilike ${p} or coalesce(q.topic, '') ilike ${p})`);
  }

  const type = str('type');
  if (type) {
    params.push(z.enum(QUESTION_TYPES).parse(type));
    clauses.push(`q.question_type = $${params.length}`);
  }
  const difficulty = str('difficulty');
  if (difficulty) {
    params.push(z.enum(DIFFICULTIES).parse(difficulty));
    clauses.push(`q.difficulty = $${params.length}`);
  }
  const bloomLevel = str('bloomLevel');
  if (bloomLevel) {
    params.push(z.enum(BLOOM_LEVELS).parse(bloomLevel));
    clauses.push(`q.bloom_level = $${params.length}`);
  }
  const reviewStatus = str('reviewStatus');
  if (reviewStatus) {
    params.push(z.enum(REVIEW_STATUSES).parse(reviewStatus));
    clauses.push(`q.review_status = $${params.length}`);
  }
  const topic = str('topic');
  if (topic) {
    params.push(topic);
    clauses.push(`lower(q.topic) = lower($${params.length})`);
  }
  const subtopic = str('subtopic');
  if (subtopic) {
    params.push(subtopic);
    clauses.push(`lower(q.subtopic) = lower($${params.length})`);
  }
  const unit = str('unit');
  if (unit) {
    params.push(unit);
    clauses.push(`lower(q.unit) = lower($${params.length})`);
  }
  const chapter = str('chapter');
  if (chapter) {
    params.push(chapter);
    clauses.push(`lower(q.chapter) = lower($${params.length})`);
  }
  const subjectId = str('subjectId');
  if (subjectId) {
    params.push(uuid.parse(subjectId));
    clauses.push(`q.subject_id = $${params.length}`);
  }
  const courseId = str('courseId');
  if (courseId) {
    params.push(uuid.parse(courseId));
    clauses.push(`q.course_id = $${params.length}`);
  }
  const semesterNumber = str('semesterNumber');
  if (semesterNumber) {
    params.push(z.coerce.number().int().min(1).max(16).parse(semesterNumber));
    clauses.push(`q.semester_number = $${params.length}`);
  }
  const tag = str('tag');
  if (tag) {
    params.push(tag.toLowerCase());
    clauses.push(`$${params.length} = any(q.tags)`);
  }
  const authorId = str('authorId');
  if (authorId) {
    params.push(uuid.parse(authorId));
    clauses.push(`q.author_id = $${params.length}`);
  }
  const language = str('language');
  if (language) {
    params.push(language.toLowerCase());
    clauses.push(`lower(q.language) = $${params.length}`);
  }
  const groupId = str('groupId');
  if (groupId) {
    params.push(uuid.parse(groupId));
    clauses.push(`q.question_group_id = $${params.length}`);
  }
  const visibilityScope = str('visibilityScope');
  if (visibilityScope) {
    params.push(z.enum(VISIBILITY_SCOPES).parse(visibilityScope));
    clauses.push(`q.visibility_scope = $${params.length}`);
  }
  const departmentId = str('departmentId');
  if (departmentId) {
    params.push(uuid.parse(departmentId));
    const p = `$${params.length}`;
    clauses.push(`(q.department_id = ${p} or exists (select 1 from campus.question_shares qs where qs.question_id = q.id and qs.org_id = $1 and qs.department_id = ${p}))`);
  }

  return { clauses, params, viewer };
}

questionBankRouter.get('/', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, ['content.create', 'assessments.create', 'reports.view']);

  const page = Math.max(1, Number(req.query.page ?? 1) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize ?? 25) || 25));
  const offset = (page - 1) * pageSize;

  const sortMap: Record<string, string> = {
    updated_desc: 'q.updated_at desc, q.created_at desc',
    created_desc: 'q.created_at desc',
    bank_code: 'q.bank_code asc nulls last, q.created_at desc',
    marks_desc: 'q.marks desc, q.updated_at desc',
    difficulty: `case q.difficulty when 'easy' then 1 when 'medium' then 2 when 'hard' then 3 when 'expert' then 4 else 5 end, q.updated_at desc`,
  };
  const orderBy = sortMap[typeof req.query.sort === 'string' ? req.query.sort : 'updated_desc'] ?? sortMap.updated_desc;

  const { clauses, params, viewer } = await buildFilterQuery(userId, orgId, req.query as Record<string, unknown>);
  const where = clauses.join(' and ');

  const data = await asUser(userId, async (db) => {
    const total = (
      await db.query<{ n: number }>(`select count(*)::int as n from public.testseries_questions q where ${where}`, params)
    ).rows[0].n;
    const rows = (
      await db.query<RawQuestionRow>(
        `select ${QUESTION_SELECT_COLS} ${QUESTION_JOINS}
          where ${where}
          order by ${orderBy}
          limit $${params.length + 1} offset $${params.length + 2}`,
        [...params, pageSize, offset]
      )
    ).rows;

    const facetVis = visibilitySql('q', viewer, '$1', '$2', '$3');
    const facetParams: unknown[] = viewer.isOrgManager ? [orgId] : [orgId, userId, viewer.departmentIds];
    const facetsRow = (
      await db.query<{
        topics: string[];
        units: string[];
        chapters: string[];
        tags: string[];
        languages: string[];
        review_counts: Record<string, number> | null;
      }>(
        `with scoped as (
           select q.topic, q.unit, q.chapter, q.tags, q.language, q.review_status
             from public.testseries_questions q
            where q.owner_org_id = $1 and q.archived_at is null and ${facetVis}
         )
         select
           coalesce((select array_agg(distinct topic order by topic) from scoped where topic is not null), '{}') as topics,
           coalesce((select array_agg(distinct unit order by unit) from scoped where unit is not null), '{}') as units,
           coalesce((select array_agg(distinct chapter order by chapter) from scoped where chapter is not null), '{}') as chapters,
           coalesce((select array_agg(distinct t order by t) from scoped, unnest(tags) t), '{}') as tags,
           coalesce((select array_agg(distinct language order by language) from scoped where language is not null), '{}') as languages,
           (select jsonb_object_agg(review_status, cnt) from (select review_status, count(*)::int as cnt from scoped group by review_status) s) as review_counts`,
        facetParams
      )
    ).rows[0];

    return {
      items: rows.map((r) => mapQuestion(r, undefined, { includeSensitive: viewer.canAuthor || viewer.canReview })),
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
      facets: {
        topics: facetsRow?.topics ?? [],
        units: facetsRow?.units ?? [],
        chapters: facetsRow?.chapters ?? [],
        tags: facetsRow?.tags ?? [],
        languages: facetsRow?.languages ?? ['en'],
        reviewCounts: facetsRow?.review_counts ?? {},
      },
    };
  });

  res.json(data);
});

questionBankRouter.post('/', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requirePermission(userId, orgId, 'content.create');
  const q = createQuestionSchema.parse(req.body);

  const latex = inspectLatex([
    q.title,
    q.body,
    q.instructions,
    q.explanation,
    q.solutionText,
    q.rubric,
    ...(q.options ?? []),
  ]);
  if (latex.error) throw badRequest(latex.error);

  const { options, correct } = buildOptionColumns(q);
  const coding = q.type === 'coding';
  const judgeConfig = coding ? { compare: q.compare } : q.type === 'fib' && q.caseSensitive ? { caseSensitive: true } : {};
  const contentHash = computeContentHash(q.type, q.body, q.options);

  const created = await asUser(userId, async (db) => {
    await ensureGroupBelongsToOrg(db, orgId, q.groupId);
    await ensureDepartmentBelongsToOrg(db, orgId, q.departmentId);

    const row = (
      await db.query<RawQuestionRow>(
        `insert into public.testseries_questions
           (question_group_id, question_type, title, body, instructions, options, correct_options,
            nat_answer, nat_tolerance, marks, negative_marks,
            topic, subtopic, unit, chapter, subject_id, semester_number, course_id,
            bloom_level, difficulty, expected_time_seconds,
            explanation, solution_text, owner_org_id, visibility, visibility_scope, department_id,
            author_id, review_status, starter_code, judge_config,
            tags, keywords, partial_credit_config, text_answers, rubric, max_words,
            language, has_latex, content_hash)
         values
           ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb,
            $8, $9, $10, $11,
            $12, $13, $14, $15, $16, $17, $18,
            $19, $20, $21,
            $22, $23, $24, 'private', $25, $26,
            $27, 'draft', $28::jsonb, $29::jsonb,
            $30, $31, $32::jsonb, $33::jsonb, $34, $35,
            $36, $37, $38)
         returning *`,
        [
          q.groupId ?? null,
          q.type,
          q.title ?? null,
          q.body,
          q.instructions ?? null,
          options ? JSON.stringify(options) : null,
          correct ? JSON.stringify(correct) : null,
          q.type === 'nat' ? q.natAnswer ?? null : null,
          q.type === 'nat' ? q.natTolerance ?? 0 : 0,
          q.marks,
          ['mcq', 'tf', 'fib'].includes(q.type) ? q.negativeMarks : 0,
          q.topic ?? null,
          q.subtopic ?? null,
          q.unit ?? null,
          q.chapter ?? null,
          q.subjectId ?? null,
          q.semesterNumber ?? null,
          q.courseId ?? null,
          q.bloomLevel ?? null,
          q.difficulty ?? null,
          q.expectedTimeSeconds ?? null,
          q.explanation ?? null,
          q.solutionText ?? null,
          orgId,
          q.visibilityScope,
          q.departmentId ?? null,
          userId,
          JSON.stringify(
            coding ? Object.fromEntries(Object.entries(q.starterCode ?? {}).filter(([, c]) => c?.trim())) : {}
          ),
          JSON.stringify(judgeConfig),
          [...new Set(q.tags)],
          [...new Set(q.keywords)],
          q.partialCreditConfig ? JSON.stringify(q.partialCreditConfig) : null,
          q.type === 'fib' ? JSON.stringify(q.acceptedAnswers ?? []) : null,
          q.type === 'descriptive' ? q.rubric ?? null : null,
          q.type === 'descriptive' ? q.maxWords ?? null : null,
          q.language,
          latex.hasLatex,
          contentHash,
        ]
      )
    ).rows[0];

    let cases: RawTestCaseRow[] = [];
    if (coding && q.tests?.length) {
      cases = (
        await db.query<RawTestCaseRow>(
          `insert into public.question_test_cases (question_id, input, expected_output, is_sample, sort_order)
           select $1, t->>'input', t->>'expected', (t->>'isSample')::boolean, (i - 1)::int
             from jsonb_array_elements($2::jsonb) with ordinality as x(t, i)
           returning question_id, input, expected_output, is_sample, sort_order`,
          [row.id, JSON.stringify(q.tests)]
        )
      ).rows;
    }

    const versionNumber = await appendVersion(db, orgId, row.id, userId, q.changeNote ?? 'Initial version');
    return { ...mapQuestion(row, cases), versionNumber };
  });

  res.status(201).json(created);
});

// =============================================================================
// 3. QUESTION DETAIL, EDIT (VERSIONED), ARCHIVE/RESTORE, CLONE, REVIEW, SHARES
// =============================================================================

questionBankRouter.get('/:id', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const questionId = uuid.parse(req.params.id);
  await requireAnyPermission(userId, orgId, ['content.create', 'assessments.create', 'reports.view']);

  const detail = await asUser(userId, async (db) => {
    const viewer = await getViewerContext(db, orgId, userId);
    const row = (
      await db.query<RawQuestionRow>(
        `select ${QUESTION_SELECT_COLS}, qg.stimulus as group_stimulus ${QUESTION_JOINS}
          where q.id = $1 and q.owner_org_id = $2`,
        [questionId, orgId]
      )
    ).rows[0];
    if (!row) return null;

    const shares = (
      await db.query<{
        id: string;
        department_id: string;
        name: string;
        code: string;
        shared_by: string | null;
        shared_by_name: string | null;
        created_at: string;
      }>(
        `select s.id, s.department_id, d.name, d.code, s.shared_by, u.full_name as shared_by_name, s.created_at
           from campus.question_shares s
           join campus.departments d on d.id = s.department_id and d.org_id = s.org_id
           left join public.users u on u.id = s.shared_by
          where s.question_id = $1 and s.org_id = $2
          order by d.name`,
        [questionId, orgId]
      )
    ).rows;

    if (!canViewRow(row, viewer, shares.map((s) => s.department_id))) {
      throw forbidden('You do not have access to this question.');
    }

    const cases =
      row.question_type === 'coding'
        ? (
            await db.query<RawTestCaseRow>(
              `select question_id, input, expected_output, is_sample, sort_order
                 from public.question_test_cases
                where question_id = $1
                order by sort_order, created_at`,
              [questionId]
            )
          ).rows
        : [];

    const versions = (
      await db.query<{
        id: string;
        version_number: number;
        snapshot: Record<string, unknown>;
        change_note: string | null;
        created_by: string | null;
        created_by_name: string | null;
        created_at: string;
      }>(
        `select v.id, v.version_number, v.snapshot, v.change_note, v.created_by, u.full_name as created_by_name, v.created_at
           from public.question_versions v
           left join public.users u on u.id = v.created_by
          where v.question_id = $1 and v.owner_org_id = $2
          order by v.version_number desc`,
        [questionId, orgId]
      )
    ).rows;

    const usageRaw = (
      await db.query<{
        test_id: string;
        test_title: string;
        is_published: boolean;
        section_name: string | null;
        marks_override: string | null;
      }>(
        `select t.id as test_id, t.title as test_title, t.is_published,
                ts.name as section_name, tq.marks_override
           from public.test_questions tq
           join public.tests t on t.id = tq.test_id and t.owner_org_id = $2
           left join public.test_sections ts on ts.id = tq.section_id
          where tq.question_id = $1
          order by t.updated_at desc`,
        [questionId, orgId]
      )
    ).rows;

    const translations = row.translation_group_id
      ? (
          await db.query<{ id: string; bank_code: string | null; language: string; title: string | null; review_status: string }>(
            `select id, bank_code, language, title, review_status
               from public.testseries_questions
              where owner_org_id = $1 and translation_group_id = $2 and id <> $3
              order by language`,
            [orgId, row.translation_group_id, questionId]
          )
        ).rows
      : [];

    const variants = row.variant_group_id
      ? (
          await db.query<{ id: string; bank_code: string | null; title: string | null; difficulty: string | null; review_status: string }>(
            `select id, bank_code, title, difficulty, review_status
               from public.testseries_questions
              where owner_org_id = $1 and variant_group_id = $2 and id <> $3
              order by bank_code`,
            [orgId, row.variant_group_id, questionId]
          )
        ).rows
      : [];

    return {
      ...mapQuestion(row, cases, { includeSensitive: viewer.canAuthor || viewer.canReview }),
      shares: shares.map((s) => ({
        id: s.id,
        departmentId: s.department_id,
        name: s.name,
        code: s.code,
        sharedBy: s.shared_by,
        sharedByName: s.shared_by_name,
        createdAt: s.created_at,
      })),
      versions: versions.map((v) => ({
        id: v.id,
        versionNumber: v.version_number,
        snapshot: v.snapshot,
        changeNote: v.change_note,
        createdBy: v.created_by,
        createdByName: v.created_by_name,
        createdAt: v.created_at,
      })),
      usage: usageRaw.map((u) => ({
        testId: u.test_id,
        testTitle: u.test_title,
        published: u.is_published,
        sectionName: u.section_name,
        marksOverride: u.marks_override === null ? null : Number(u.marks_override),
        effectiveMarks: u.marks_override === null ? Number(row.marks) : Number(u.marks_override),
        assignmentCount: 0,
        attemptCount: 0,
      })),
      translations: translations.map((t) => ({
        id: t.id,
        bankCode: t.bank_code,
        language: t.language,
        title: t.title,
        reviewStatus: t.review_status,
      })),
      variants: variants.map((v) => ({
        id: v.id,
        bankCode: v.bank_code,
        title: v.title,
        difficulty: v.difficulty,
        reviewStatus: v.review_status,
      })),
    };
  });

  if (!detail) throw notFound('Question not found in this college.');
  // Aggregate assignment/attempt counts only (no PII) for tests already verified as belonging to this org.
  if (detail.usage.length > 0) {
    const testIds = detail.usage.map((u) => u.testId);
    const counts = await asSystem(async (db) => {
      const aRows = (
        await db.query<{ test_id: string; n: number }>(
          `select test_id, count(*)::int as n from campus.assignments where org_id = $1 and test_id = any($2::uuid[]) group by test_id`,
          [orgId, testIds]
        )
      ).rows;
      const tRows = (
        await db.query<{ test_id: string; n: number }>(
          `select test_id, count(*)::int as n from public.test_attempts where org_id = $1 and test_id = any($2::uuid[]) group by test_id`,
          [orgId, testIds]
        )
      ).rows;
      return {
        assignments: new Map(aRows.map((r) => [r.test_id, r.n])),
        attempts: new Map(tRows.map((r) => [r.test_id, r.n])),
      };
    });
    detail.usage = detail.usage.map((u) => ({
      ...u,
      assignmentCount: counts.assignments.get(u.testId) ?? 0,
      attemptCount: counts.attempts.get(u.testId) ?? 0,
    }));
  }
  res.json(detail);
});

/** Edit a question atomically and append a new immutable question_versions snapshot. */
questionBankRouter.patch('/:id', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const questionId = uuid.parse(req.params.id);
  await requirePermission(userId, orgId, 'content.create');
  const patch = patchQuestionSchema.parse(req.body);

  const updated = await asUser(userId, async (db) => {
    const existing = (
      await db.query<RawQuestionRow>(
        `select * from public.testseries_questions where id = $1 and owner_org_id = $2 for update`,
        [questionId, orgId]
      )
    ).rows[0];
    if (!existing) throw notFound('Question not found in this college.');
    const viewer = await getViewerContext(db, orgId, userId);
    const sharedDepts = (
      await db.query<{ department_id: string }>(
        `select department_id from campus.question_shares where question_id = $1 and org_id = $2`,
        [questionId, orgId]
      )
    ).rows.map((r) => r.department_id);
    if (!canViewRow(existing, viewer, sharedDepts)) {
      throw forbidden('You do not have access to edit this question.');
    }
    if (existing.archived_at) throw conflict('Restore this archived question before editing it.');

    const nextType = patch.type ?? existing.question_type;
    if (patch.clearGroup !== true) await ensureGroupBelongsToOrg(db, orgId, patch.groupId);
    if (patch.clearDepartment !== true) await ensureDepartmentBelongsToOrg(db, orgId, patch.departmentId);

    const existingOpts = (existing.options ?? []).map((o) => o.text);
    const existingCorrectIdx = (existing.correct_options ?? [])
      .map((id) => (existing.options ?? []).findIndex((o) => o.id === id))
      .filter((i) => i >= 0);
    const existingJudge = (existing.judge_config ?? {}) as Record<string, unknown>;
    const existingCases =
      existing.question_type === 'coding'
        ? (
            await db.query<RawTestCaseRow>(
              `select question_id, input, expected_output, is_sample, sort_order
                 from public.question_test_cases where question_id = $1 order by sort_order, created_at`,
              [questionId]
            )
          ).rows
        : [];

    const mergedOptions = patch.options ?? (existingOpts.length ? existingOpts : undefined);
    const mergedCorrect = patch.correct ?? (existingCorrectIdx.length ? existingCorrectIdx : undefined);
    const mergedAnswerTrue =
      patch.answerTrue !== undefined
        ? patch.answerTrue
        : existing.question_type === 'tf'
          ? (existing.correct_options ?? [])[0] === 'a'
          : undefined;
    const mergedTests =
      patch.tests ??
      (existingCases.length
        ? existingCases.map((c) => ({ input: c.input, expected: c.expected_output, isSample: c.is_sample }))
        : undefined);
    const mergedStarter = patch.starterCode ?? existing.starter_code ?? undefined;
    const mergedAccepted = patch.acceptedAnswers ?? existing.text_answers ?? undefined;

    const merged = {
      type: nextType,
      title: patch.title !== undefined ? patch.title : existing.title,
      body: patch.body ?? existing.body,
      instructions: patch.instructions !== undefined ? patch.instructions : existing.instructions,
      options: mergedOptions,
      correct: mergedCorrect,
      natAnswer: patch.natAnswer !== undefined ? patch.natAnswer : existing.nat_answer !== null ? Number(existing.nat_answer) : null,
      natTolerance: patch.natTolerance !== undefined ? patch.natTolerance : Number(existing.nat_tolerance ?? 0),
      marks: patch.marks !== undefined ? patch.marks : Number(existing.marks),
      negativeMarks: patch.negativeMarks !== undefined ? patch.negativeMarks : Number(existing.negative_marks),
      tags: patch.tags ?? existing.tags ?? [],
      keywords: patch.keywords ?? existing.keywords ?? [],
      visibilityScope: patch.visibilityScope ?? existing.visibility_scope,
      language: patch.language ?? existing.language,
      answerTrue: mergedAnswerTrue,
      acceptedAnswers: mergedAccepted,
      caseSensitive: patch.caseSensitive !== undefined ? patch.caseSensitive : Boolean(existingJudge.caseSensitive),
      rubric: patch.rubric !== undefined ? patch.rubric : existing.rubric,
      maxWords: patch.maxWords !== undefined ? patch.maxWords : existing.max_words,
      starterCode: mergedStarter,
      compare: (patch.compare ?? (existingJudge.compare as 'exact' | 'unordered' | 'unordered_deep') ?? 'exact'),
      tests: mergedTests,
      explanation: patch.explanation !== undefined ? patch.explanation : existing.explanation,
      solutionText: patch.solutionText !== undefined ? patch.solutionText : existing.solution_text,
    };

    const validation = createQuestionSchema.safeParse(merged);
    if (!validation.success) {
      throw badRequest('Some fields are invalid.', validation.error.flatten().fieldErrors);
    }

    const latex = inspectLatex([
      merged.title,
      merged.body,
      merged.instructions,
      merged.explanation,
      merged.solutionText,
      merged.rubric,
      ...(merged.options ?? []),
    ]);
    if (latex.error) throw badRequest(latex.error);

    const { options, correct } = buildOptionColumns(merged);
    const coding = nextType === 'coding';
    const judgeConfig = coding
      ? { compare: merged.compare }
      : nextType === 'fib' && merged.caseSensitive
        ? { caseSensitive: true }
        : {};
    const contentHash = computeContentHash(nextType, merged.body, merged.options);

    // Substantive content changes send in-review/approved/rejected items back to draft for fresh review.
    const substantiveChanged =
      patch.type !== undefined ||
      patch.body !== undefined ||
      patch.instructions !== undefined ||
      patch.groupId !== undefined ||
      patch.clearGroup === true ||
      patch.options !== undefined ||
      patch.correct !== undefined ||
      patch.natAnswer !== undefined ||
      patch.natTolerance !== undefined ||
      patch.answerTrue !== undefined ||
      patch.acceptedAnswers !== undefined ||
      patch.caseSensitive !== undefined ||
      patch.compare !== undefined ||
      patch.partialCreditConfig !== undefined ||
      patch.difficulty !== undefined ||
      patch.rubric !== undefined ||
      patch.maxWords !== undefined ||
      patch.starterCode !== undefined ||
      patch.tests !== undefined ||
      patch.marks !== undefined ||
      patch.negativeMarks !== undefined;
    const nextReviewStatus =
      substantiveChanged && (existing.review_status === 'in_review' || existing.review_status === 'approved' || existing.review_status === 'rejected')
        ? 'draft'
        : existing.review_status;

    const nextGroupId = patch.clearGroup ? null : patch.groupId !== undefined ? patch.groupId : existing.question_group_id;
    const nextDeptId = patch.clearDepartment ? null : patch.departmentId !== undefined ? patch.departmentId : existing.department_id;

    const saved = (
      await db.query<RawQuestionRow>(
        `update public.testseries_questions set
            question_group_id = $3,
            question_type = $4,
            title = $5,
            body = $6,
            instructions = $7,
            options = $8::jsonb,
            correct_options = $9::jsonb,
            nat_answer = $10,
            nat_tolerance = $11,
            marks = $12,
            negative_marks = $13,
            topic = case when $14::boolean then $15 else topic end,
            subtopic = case when $16::boolean then $17 else subtopic end,
            unit = case when $18::boolean then $19 else unit end,
            chapter = case when $20::boolean then $21 else chapter end,
            subject_id = case when $22::boolean then $23::uuid else subject_id end,
            semester_number = case when $24::boolean then $25::int else semester_number end,
            course_id = case when $26::boolean then $27::uuid else course_id end,
            bloom_level = case when $28::boolean then $29 else bloom_level end,
            difficulty = case when $30::boolean then $31 else difficulty end,
            expected_time_seconds = case when $32::boolean then $33::int else expected_time_seconds end,
            explanation = $34,
            solution_text = $35,
            visibility_scope = $36,
            department_id = $37,
            starter_code = $38::jsonb,
            judge_config = $39::jsonb,
            tags = $40,
            keywords = $41,
            partial_credit_config = case when $42::boolean then $43::jsonb else partial_credit_config end,
            text_answers = $44::jsonb,
            rubric = $45,
            max_words = $46,
            language = $47,
            has_latex = $48,
            content_hash = $49,
            review_status = $50
          where id = $1 and owner_org_id = $2
          returning *`,
        [
          questionId,
          orgId,
          nextGroupId,
          nextType,
          merged.title,
          merged.body,
          merged.instructions,
          options ? JSON.stringify(options) : null,
          correct ? JSON.stringify(correct) : null,
          nextType === 'nat' ? merged.natAnswer : null,
          nextType === 'nat' ? merged.natTolerance : 0,
          merged.marks,
          ['mcq', 'tf', 'fib'].includes(nextType) ? merged.negativeMarks : 0,
          patch.topic !== undefined, patch.topic ?? null,
          patch.subtopic !== undefined, patch.subtopic ?? null,
          patch.unit !== undefined, patch.unit ?? null,
          patch.chapter !== undefined, patch.chapter ?? null,
          patch.subjectId !== undefined, patch.subjectId ?? null,
          patch.semesterNumber !== undefined, patch.semesterNumber ?? null,
          patch.courseId !== undefined, patch.courseId ?? null,
          patch.bloomLevel !== undefined, patch.bloomLevel ?? null,
          patch.difficulty !== undefined, patch.difficulty ?? null,
          patch.expectedTimeSeconds !== undefined, patch.expectedTimeSeconds ?? null,
          merged.explanation,
          merged.solutionText,
          merged.visibilityScope,
          nextDeptId,
          JSON.stringify(
            coding ? Object.fromEntries(Object.entries(merged.starterCode ?? {}).filter(([, c]) => c?.trim())) : {}
          ),
          JSON.stringify(judgeConfig),
          [...new Set(merged.tags)],
          [...new Set(merged.keywords)],
          patch.partialCreditConfig !== undefined, patch.partialCreditConfig ? JSON.stringify(patch.partialCreditConfig) : null,
          nextType === 'fib' ? JSON.stringify(merged.acceptedAnswers ?? []) : null,
          nextType === 'descriptive' ? merged.rubric : null,
          nextType === 'descriptive' ? merged.maxWords : null,
          merged.language,
          latex.hasLatex,
          contentHash,
          nextReviewStatus,
        ]
      )
    ).rows[0];

    let finalCases = existingCases;
    if (coding && patch.tests) {
      await db.query(`delete from public.question_test_cases where question_id = $1`, [questionId]);
      finalCases = (
        await db.query<RawTestCaseRow>(
          `insert into public.question_test_cases (question_id, input, expected_output, is_sample, sort_order)
           select $1, t->>'input', t->>'expected', (t->>'isSample')::boolean, (i - 1)::int
             from jsonb_array_elements($2::jsonb) with ordinality as x(t, i)
           returning question_id, input, expected_output, is_sample, sort_order`,
          [questionId, JSON.stringify(patch.tests)]
        )
      ).rows;
    }

    const versionNumber = await appendVersion(
      db,
      orgId,
      questionId,
      userId,
      patch.changeNote ?? (nextReviewStatus !== existing.review_status ? 'Updated question (reset to draft for re-review)' : 'Updated question')
    );
    return { ...mapQuestion(saved, finalCases), versionNumber };
  });

  res.json(updated);
});

/** Hard-delete is intentionally disabled to protect test history & immutable versions. */
questionBankRouter.delete('/:id', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  uuid.parse(req.params.id);
  await requirePermission(userId, orgId, 'content.create');
  throw conflict('Questions cannot be permanently deleted. Archive the question instead to preserve version and exam history.');
});

/** Archive (soft delete) a question. */
questionBankRouter.post('/:id/archive', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const questionId = uuid.parse(req.params.id);
  await requirePermission(userId, orgId, 'content.create');
  const note = z.object({ reason: z.string().trim().max(500).optional() }).parse(req.body ?? {});

  const result = await asUser(userId, async (db) => {
    const existing = (
      await db.query<RawQuestionRow>(
        `select * from public.testseries_questions where id = $1 and owner_org_id = $2 for update`,
        [questionId, orgId]
      )
    ).rows[0];
    if (!existing) throw notFound('Question not found in this college.');
    const viewer = await getViewerContext(db, orgId, userId);
    await assertCanViewQuestion(db, orgId, existing, viewer);
    if (existing.archived_at) return { archived: true, alreadyArchived: true };
    await db.query(
      `update public.testseries_questions set archived_at = now(), review_status = 'archived' where id = $1 and owner_org_id = $2`,
      [questionId, orgId]
    );
    const versionNumber = await appendVersion(db, orgId, questionId, userId, note.reason ? `Archived: ${note.reason}` : 'Archived question');
    return { archived: true, versionNumber };
  });
  res.json(result);
});

/** Restore an archived question back to draft. */
questionBankRouter.post('/:id/restore', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const questionId = uuid.parse(req.params.id);
  await requirePermission(userId, orgId, 'content.create');

  const result = await asUser(userId, async (db) => {
    const existing = (
      await db.query<RawQuestionRow>(
        `select * from public.testseries_questions where id = $1 and owner_org_id = $2 for update`,
        [questionId, orgId]
      )
    ).rows[0];
    if (!existing) throw notFound('Question not found in this college.');
    const viewer = await getViewerContext(db, orgId, userId);
    await assertCanViewQuestion(db, orgId, existing, viewer);
    if (!existing.archived_at) return { restored: true, alreadyActive: true };
    await db.query(
      `update public.testseries_questions set archived_at = null, review_status = 'draft' where id = $1 and owner_org_id = $2`,
      [questionId, orgId]
    );
    const versionNumber = await appendVersion(db, orgId, questionId, userId, 'Restored from archive');
    return { restored: true, versionNumber };
  });
  res.json(result);
});

async function cloneQuestionRow(
  db: Db,
  orgId: string,
  sourceId: string,
  actorId: string,
  options: {
    linkColumn?: 'variant_group_id' | 'translation_group_id';
    overrides?: {
      title?: string | null;
      body?: string;
      instructions?: string | null;
      difficulty?: Difficulty | null;
      language?: string;
      explanation?: string | null;
      solutionText?: string | null;
      rubric?: string | null;
      options?: string[];
      correct?: number[];
      natAnswer?: number | null;
      natTolerance?: number;
      answerTrue?: boolean;
      acceptedAnswers?: string[];
    };
    changeNote: string;
  }
) {
  const src = (
    await db.query<RawQuestionRow>(
      `select * from public.testseries_questions where id = $1 and owner_org_id = $2 for update`,
      [sourceId, orgId]
    )
  ).rows[0];
  if (!src) throw notFound('Source question not found in this college.');
  const viewer = await getViewerContext(db, orgId, actorId);
  await assertCanViewQuestion(db, orgId, src, viewer);

  let groupUuid: string | null = null;
  if (options.linkColumn) {
    groupUuid = src[options.linkColumn] ?? crypto.randomUUID();
    if (!src[options.linkColumn]) {
      await db.query(
        `update public.testseries_questions set ${options.linkColumn} = $3 where id = $1 and owner_org_id = $2`,
        [src.id, orgId, groupUuid]
      );
    }
  }

  const ov = options.overrides ?? {};
  const nextBody = ov.body ?? src.body;
  const nextTitle = ov.title !== undefined ? ov.title : src.title ? `${src.title}${options.linkColumn ? '' : ' (copy)'}` : null;
  const nextInstructions = ov.instructions !== undefined ? ov.instructions : src.instructions;
  const nextExplanation = ov.explanation !== undefined ? ov.explanation : src.explanation;
  const nextSolution = ov.solutionText !== undefined ? ov.solutionText : src.solution_text;
  const nextRubric = ov.rubric !== undefined ? ov.rubric : src.rubric;
  const nextLanguage = ov.language ?? src.language;
  const nextDifficulty = ov.difficulty !== undefined ? ov.difficulty : src.difficulty;

  let nextOptions = src.options;
  let nextCorrect = src.correct_options;
  if (ov.options && (src.question_type === 'mcq' || src.question_type === 'msq')) {
    nextOptions = ov.options.map((text, i) => ({ id: OPTION_IDS[i], text }));
    if (ov.correct) {
      nextCorrect = [...new Set(ov.correct)].sort((a, b) => a - b).map((i) => OPTION_IDS[i]);
    }
  } else if (ov.answerTrue !== undefined && src.question_type === 'tf') {
    nextOptions = [
      { id: 'a', text: 'True' },
      { id: 'b', text: 'False' },
    ];
    nextCorrect = [ov.answerTrue ? 'a' : 'b'];
  }

  const latex = inspectLatex([
    nextTitle,
    nextBody,
    nextInstructions,
    nextExplanation,
    nextSolution,
    nextRubric,
    ...(nextOptions ?? []).map((o) => o.text),
  ]);
  if (latex.error) throw badRequest(latex.error);

  const contentHash = computeContentHash(src.question_type, nextBody, nextOptions);
  const nextVariantGroup = options.linkColumn === 'variant_group_id' ? groupUuid : null;
  const nextTranslationGroup = options.linkColumn === 'translation_group_id' ? groupUuid : null;

  const inserted = (
    await db.query<RawQuestionRow>(
      `insert into public.testseries_questions
         (question_group_id, question_type, title, body, instructions, options, correct_options,
          nat_answer, nat_tolerance, marks, negative_marks,
          topic, subtopic, unit, chapter, subject_id, semester_number, course_id,
          bloom_level, difficulty, expected_time_seconds,
          explanation, solution_text, owner_org_id, visibility, visibility_scope, department_id,
          author_id, review_status, starter_code, judge_config,
          tags, keywords, partial_credit_config, text_answers, rubric, max_words,
          language, translation_group_id, variant_group_id, has_latex, content_hash)
       values
         ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb,
          $8, $9, $10, $11,
          $12, $13, $14, $15, $16, $17, $18,
          $19, $20, $21,
          $22, $23, $24, 'private', $25, $26,
          $27, 'draft', $28::jsonb, $29::jsonb,
          $30, $31, $32::jsonb, $33::jsonb, $34, $35,
          $36, $37, $38, $39, $40)
       returning *`,
      [
        src.question_group_id,
        src.question_type,
        nextTitle,
        nextBody,
        nextInstructions,
        nextOptions ? JSON.stringify(nextOptions) : null,
        nextCorrect ? JSON.stringify(nextCorrect) : null,
        ov.natAnswer !== undefined ? ov.natAnswer : src.nat_answer,
        ov.natTolerance !== undefined ? ov.natTolerance : src.nat_tolerance,
        src.marks,
        src.negative_marks,
        src.topic,
        src.subtopic,
        src.unit,
        src.chapter,
        src.subject_id,
        src.semester_number,
        src.course_id,
        src.bloom_level,
        nextDifficulty,
        src.expected_time_seconds,
        nextExplanation,
        nextSolution,
        orgId,
        src.visibility_scope,
        src.department_id,
        actorId,
        JSON.stringify(src.starter_code ?? {}),
        JSON.stringify(src.judge_config ?? {}),
        src.tags ?? [],
        src.keywords ?? [],
        src.partial_credit_config ? JSON.stringify(src.partial_credit_config) : null,
        ov.acceptedAnswers !== undefined
          ? JSON.stringify(ov.acceptedAnswers)
          : src.text_answers
            ? JSON.stringify(src.text_answers)
            : null,
        nextRubric,
        src.max_words,
        nextLanguage,
        nextTranslationGroup,
        nextVariantGroup,
        latex.hasLatex,
        contentHash,
      ]
    )
  ).rows[0];

  let cases: RawTestCaseRow[] = [];
  if (src.question_type === 'coding') {
    cases = (
      await db.query<RawTestCaseRow>(
        `insert into public.question_test_cases (question_id, input, expected_output, is_sample, sort_order)
         select $2, input, expected_output, is_sample, sort_order
           from public.question_test_cases where question_id = $1
         returning question_id, input, expected_output, is_sample, sort_order`,
        [src.id, inserted.id]
      )
    ).rows;
  }

  const versionNumber = await appendVersion(db, orgId, inserted.id, actorId, options.changeNote);
  return { ...mapQuestion(inserted, cases), versionNumber };
}

/** Duplicate a standalone question. */
questionBankRouter.post('/:id/duplicate', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const questionId = uuid.parse(req.params.id);
  await requirePermission(userId, orgId, 'content.create');
  const cloned = await asUser(userId, (db) =>
    cloneQuestionRow(db, orgId, questionId, userId, { changeNote: `Cloned from question ${questionId}` })
  );
  res.status(201).json(cloned);
});

/** Create an equivalent variant linked by variant_group_id (same difficulty by default). */
questionBankRouter.post('/:id/variants', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const questionId = uuid.parse(req.params.id);
  await requirePermission(userId, orgId, 'content.create');
  const body = z
    .object({
      title: z.string().trim().max(300).nullable().optional(),
      body: z.string().trim().min(1).max(10_000).optional(),
      instructions: z.string().trim().max(5000).nullable().optional(),
      difficulty: z.enum(DIFFICULTIES).nullable().optional(),
      options: z.array(z.string().trim().min(1).max(2000)).min(2).max(10).optional(),
      correct: z.array(z.number().int().min(0).max(9)).optional(),
      natAnswer: z.number().finite().nullable().optional(),
      natTolerance: z.number().min(0).optional(),
      answerTrue: z.boolean().optional(),
      acceptedAnswers: z.array(z.string().trim().min(1).max(200)).max(20).optional(),
      explanation: z.string().trim().max(10_000).nullable().optional(),
      solutionText: z.string().trim().max(20_000).nullable().optional(),
      changeNote: z.string().trim().max(500).optional(),
    })
    .parse(req.body ?? {});

  const created = await asUser(userId, (db) =>
    cloneQuestionRow(db, orgId, questionId, userId, {
      linkColumn: 'variant_group_id',
      overrides: body,
      changeNote: body.changeNote ?? `Created variant from ${questionId}`,
    })
  );
  res.status(201).json(created);
});

/** Create a translated sibling linked by translation_group_id. */
questionBankRouter.post('/:id/translations', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const questionId = uuid.parse(req.params.id);
  await requirePermission(userId, orgId, 'content.create');
  const body = z
    .object({
      language: z.string().trim().toLowerCase().min(2).max(16),
      title: z.string().trim().max(300).nullable().optional(),
      body: z.string().trim().min(1).max(10_000),
      instructions: z.string().trim().max(5000).nullable().optional(),
      options: z.array(z.string().trim().min(1).max(2000)).min(2).max(10).optional(),
      acceptedAnswers: z.array(z.string().trim().min(1).max(200)).max(20).optional(),
      rubric: z.string().trim().max(5000).nullable().optional(),
      explanation: z.string().trim().max(10_000).nullable().optional(),
      solutionText: z.string().trim().max(20_000).nullable().optional(),
      changeNote: z.string().trim().max(500).optional(),
    })
    .parse(req.body);

  const created = await asUser(userId, (db) =>
    cloneQuestionRow(db, orgId, questionId, userId, {
      linkColumn: 'translation_group_id',
      overrides: body,
      changeNote: body.changeNote ?? `Created ${body.language} translation from ${questionId}`,
    })
  );
  res.status(201).json(created);
});

// ── Review & approval workflow (C2.08–C2.10) ─────────────────────────────────
questionBankRouter.post('/:id/submit-review', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const questionId = uuid.parse(req.params.id);
  await requirePermission(userId, orgId, 'content.create');
  const note = z.object({ note: z.string().trim().max(500).optional() }).parse(req.body ?? {});

  const result = await asUser(userId, async (db) => {
    const existing = (
      await db.query<RawQuestionRow>(
        `select * from public.testseries_questions where id = $1 and owner_org_id = $2 for update`,
        [questionId, orgId]
      )
    ).rows[0];
    if (!existing) throw notFound('Question not found in this college.');
    const viewer = await getViewerContext(db, orgId, userId);
    await assertCanViewQuestion(db, orgId, existing, viewer);
    if (existing.archived_at) throw conflict('Archived questions cannot be submitted for review.');
    if (!['draft', 'rejected'].includes(existing.review_status)) {
      throw conflict(`Cannot submit a question with status "${existing.review_status}".`);
    }
    await db.query(
      `update public.testseries_questions set review_status = 'in_review', review_notes = coalesce($3, review_notes) where id = $1 and owner_org_id = $2`,
      [questionId, orgId, note.note ?? null]
    );
    const versionNumber = await appendVersion(
      db,
      orgId,
      questionId,
      userId,
      note.note ? `Submitted for review: ${note.note}` : 'Submitted for review'
    );
    return { id: questionId, reviewStatus: 'in_review' as const, versionNumber };
  });
  res.json(result);
});

questionBankRouter.post('/:id/review', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const questionId = uuid.parse(req.params.id);
  await requirePermission(userId, orgId, 'assessments.create');

  const body = z
    .object({
      decision: z.enum(['approve', 'reject']),
      notes: z.string().trim().max(5000).optional(),
      allowSelfApproval: z.boolean().default(false),
    })
    .superRefine((v, ctx) => {
      if (v.decision === 'reject' && (!v.notes || v.notes.length < 3)) {
        ctx.addIssue({ code: 'custom', path: ['notes'], message: 'Provide review notes explaining why the question was rejected.' });
      }
    })
    .parse(req.body);

  const canOrgManage = await asUser(userId, (db) => hasPermission(db, orgId, 'org.manage'));

  const result = await asSystem(async (db) => {
    const existing = (
      await db.query<RawQuestionRow>(
        `select * from public.testseries_questions where id = $1 and owner_org_id = $2 for update`,
        [questionId, orgId]
      )
    ).rows[0];
    if (!existing) throw notFound('Question not found in this college.');
    if (existing.archived_at) throw conflict('Archived questions cannot be reviewed.');
    if (existing.review_status !== 'in_review') {
      throw conflict(`Only questions in review can be approved or rejected (current status: ${existing.review_status}).`);
    }

    let selfApproved = false;
    if (existing.author_id && existing.author_id === userId) {
      if (body.decision === 'approve' && (!canOrgManage || !body.allowSelfApproval)) {
        throw conflict('Authors cannot approve their own question. Ask another reviewer or use an org admin override.');
      }
      selfApproved = body.decision === 'approve';
    }

    const nextStatus: ReviewStatus = body.decision === 'approve' ? 'approved' : 'rejected';
    await db.query(
      `update public.testseries_questions
          set review_status = $3,
              reviewer_id = $4,
              reviewed_at = now(),
              review_notes = $5
        where id = $1 and owner_org_id = $2`,
      [questionId, orgId, nextStatus, userId, body.notes ?? null]
    );

    const changeNote = selfApproved
      ? `Approved (self-approval admin override)${body.notes ? `: ${body.notes}` : ''}`
      : `${nextStatus === 'approved' ? 'Approved' : 'Rejected'}${body.notes ? `: ${body.notes}` : ''}`;
    const versionNumber = await appendVersion(db, orgId, questionId, userId, changeNote);

    await db.query(
      `insert into campus.audit_log (org_id, actor_id, action, entity, entity_id, summary, changes)
       values ($1, $2, 'update', 'question_review', $3, $4, $5::jsonb)`,
      [
        orgId,
        userId,
        questionId,
        `${nextStatus === 'approved' ? 'Approved' : 'Rejected'} ${existing.bank_code ?? questionId}`,
        JSON.stringify({ decision: body.decision, reviewStatus: nextStatus, selfApproved }),
      ]
    );

    return {
      id: questionId,
      reviewStatus: nextStatus,
      reviewerId: userId,
      reviewNotes: body.notes ?? null,
      versionNumber,
      ...(selfApproved ? { warning: 'Self-approved by author with org.manage override.' } : {}),
    };
  });

  res.json(result);
});

// ── Department sharing (campus.question_shares) ──────────────────────────────
questionBankRouter.get('/:id/shares', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const questionId = uuid.parse(req.params.id);
  await requireAnyPermission(userId, orgId, ['content.create', 'assessments.create', 'reports.view']);

  const shares = await asUser(userId, async (db) => {
    const viewer = await getViewerContext(db, orgId, userId);
    const qRow = (
      await db.query<RawQuestionRow>(
        `select * from public.testseries_questions where id = $1 and owner_org_id = $2`,
        [questionId, orgId]
      )
    ).rows[0];
    if (!qRow) throw notFound('Question not found in this college.');
    const shareRows = (
      await db.query<{
        id: string;
        department_id: string;
        name: string;
        code: string;
        shared_by: string | null;
        shared_by_name: string | null;
        created_at: string;
      }>(
        `select s.id, s.department_id, d.name, d.code, s.shared_by, u.full_name as shared_by_name, s.created_at
           from campus.question_shares s
           join campus.departments d on d.id = s.department_id and d.org_id = s.org_id
           left join public.users u on u.id = s.shared_by
          where s.question_id = $1 and s.org_id = $2
          order by d.name`,
        [questionId, orgId]
      )
    ).rows;
    if (!canViewRow(qRow, viewer, shareRows.map((s) => s.department_id))) {
      throw forbidden('You do not have access to this question.');
    }
    return shareRows;
  });
  res.json(
    shares.map((s) => ({
      id: s.id,
      departmentId: s.department_id,
      name: s.name,
      code: s.code,
      sharedBy: s.shared_by,
      sharedByName: s.shared_by_name,
      createdAt: s.created_at,
    }))
  );
});

questionBankRouter.post('/:id/shares', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const questionId = uuid.parse(req.params.id);
  await requirePermission(userId, orgId, 'content.create');
  const { departmentId } = z.object({ departmentId: uuid }).parse(req.body);

  const created = await asUser(userId, async (db) => {
    await ensureDepartmentBelongsToOrg(db, orgId, departmentId);
    const qRow = (
      await db.query<RawQuestionRow>(
        `select * from public.testseries_questions where id = $1 and owner_org_id = $2`,
        [questionId, orgId]
      )
    ).rows[0];
    if (!qRow) throw notFound('Question not found in this college.');
    const viewer = await getViewerContext(db, orgId, userId);
    await assertCanViewQuestion(db, orgId, qRow, viewer);
    let inserted = (
      await db.query<{ id: string; created_at: string }>(
        `insert into campus.question_shares (question_id, org_id, department_id, shared_by)
         values ($1, $2, $3, $4)
         on conflict (question_id, department_id) do nothing
         returning id, created_at`,
        [questionId, orgId, departmentId, userId]
      )
    ).rows[0];
    if (!inserted) {
      inserted = (
        await db.query<{ id: string; created_at: string }>(
          `select id, created_at from campus.question_shares where question_id = $1 and org_id = $2 and department_id = $3`,
          [questionId, orgId, departmentId]
        )
      ).rows[0];
    }
    const dept = (
      await db.query<{ name: string; code: string }>(`select name, code from campus.departments where id = $1 and org_id = $2`, [
        departmentId,
        orgId,
      ])
    ).rows[0];
    return {
      id: inserted.id,
      departmentId,
      name: dept?.name ?? '',
      code: dept?.code ?? '',
      sharedBy: userId,
      createdAt: inserted.created_at,
    };
  });
  res.status(201).json(created);
});

questionBankRouter.delete('/:id/shares/:departmentId', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const questionId = uuid.parse(req.params.id);
  const departmentId = uuid.parse(req.params.departmentId);
  await requirePermission(userId, orgId, 'content.create');

  const n = await asUser(userId, async (db) => {
    const qRow = (
      await db.query<RawQuestionRow>(
        `select * from public.testseries_questions where id = $1 and owner_org_id = $2`,
        [questionId, orgId]
      )
    ).rows[0];
    if (!qRow) throw notFound('Question not found in this college.');
    const viewer = await getViewerContext(db, orgId, userId);
    await assertCanViewQuestion(db, orgId, qRow, viewer);
    return (
      await db.query(
        `delete from campus.question_shares where question_id = $1 and org_id = $2 and department_id = $3`,
        [questionId, orgId, departmentId]
      )
    ).rowCount;
  });
  if (!n) throw notFound('Department share not found.');
  res.status(204).end();
});
