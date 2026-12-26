// Pure opt-in Evaluation Engine v2 helpers.
// Extends packages/assessment-core/src/scoring.ts WITHOUT altering its default behavior.
// Zero eval, zero DB/network dependencies, never emits NaN, Infinity, or -0.

import {
  AnswerState,
  QuestionScoreResult,
  QuestionType,
  scoreQuestion,
  ScoringQuestion,
  textAnswerMatches,
} from '../scoring';

export const round2 = (n: number): number => {
  if (!Number.isFinite(n)) return 0;
  const r = Math.round(n * 100) / 100;
  return r === 0 ? 0 : r;
};

export const safeNonNegative = (n: unknown, fallback = 0): number => {
  const num = typeof n === 'number' ? n : Number(n);
  if (!Number.isFinite(num) || num <= 0) return fallback > 0 && Number.isFinite(fallback) ? round2(fallback) : 0;
  return round2(num);
};

export const safeFinite = (n: unknown, fallback = 0): number => {
  const num = typeof n === 'number' ? n : Number(n);
  return Number.isFinite(num) ? (num === 0 ? 0 : num) : fallback;
};

export const clamp = (value: number, min: number, max: number): number => {
  if (!Number.isFinite(value)) return min;
  if (value < min) return min === 0 ? 0 : min;
  if (value > max) return max === 0 ? 0 : max;
  return value === 0 ? 0 : value;
};

export type MsqScoringMode =
  | 'exact'
  | 'partial_proportional'
  | 'proportional_minus_wrong'
  | 'all_or_nothing_neg';

export interface KeywordSpec {
  term: string;
  weight?: number;
}

export interface KeywordScoringRule {
  keywords: Array<string | KeywordSpec>;
  /** Minimum number of distinct keywords that must match before awarding non-zero marks. */
  minHits?: number;
  caseSensitive?: boolean;
  /** When true, awards proportional marks based on matched hits/weights. Default true. */
  partialCredit?: boolean;
  /** When true, matches whole word tokens when term is alphanumeric. Default true. */
  wholeWord?: boolean;
}

export interface SqlMetadataRule {
  allowedDialects?: string[];
  requiredKeywords?: string[];
  forbiddenKeywords?: string[];
  expectedColumns?: string[];
  expectedRowCount?: number;
  maxQueryLength?: number;
}

export interface FileMetadataRule {
  allowedExtensions?: string[];
  allowedMimeTypes?: string[];
  maxSizeBytes?: number;
  minSizeBytes?: number;
  requireNonEmptyName?: boolean;
}

export interface ScoringRuleV2 {
  msqMode?: MsqScoringMode;
  /** Penalty per wrong option in proportional_minus_wrong, or flat penalty in all_or_nothing_neg. */
  msqWrongPenalty?: number;
  /** Optional explicit lower bound for MSQ marks (e.g. -2 or 0). */
  msqMinMarks?: number;
  /** Opt-in negative marking for NAT. Default false (preserves scoring.ts default). */
  natNegativeEnabled?: boolean;
  /** Override negative marks for NAT when natNegativeEnabled is true. */
  natNegativeMarks?: number;
  /** Override case sensitivity for FIB (defaults to question.case_sensitive ?? false). */
  fibCaseSensitive?: boolean;
  /** Opt-in keyword scoring for short_answer / descriptive / fib. */
  keywordRules?: KeywordScoringRule;
  /** Optional SQL metadata/rule validation (no SQL container execution). */
  sqlMetadataRule?: SqlMetadataRule;
  /** Optional file submission metadata validation (no object-storage scanning). */
  fileMetadataRule?: FileMetadataRule;
}

export type ExtendedQuestionType = QuestionType | 'short_answer' | 'sql' | 'file_upload';

export interface ScoringQuestionV2 extends Omit<ScoringQuestion, 'question_type'> {
  question_type: ExtendedQuestionType | string;
}

export interface SqlSubmissionMeta {
  dialect?: string | null;
  queryText?: string | null;
  columns?: string[] | null;
  rowCount?: number | null;
}

export interface FileSubmissionMeta {
  name?: string | null;
  mimeType?: string | null;
  sizeBytes?: number | null;
}

export interface AnswerStateV2 extends AnswerState {
  sql_meta?: SqlSubmissionMeta | null;
  file_meta?: FileSubmissionMeta | null;
}

export interface QuestionScoreBreakdown {
  mode: string;
  correctSelected?: number;
  wrongSelected?: number;
  totalCorrect?: number;
  penaltyApplied?: number;
  matchedKeywords?: string[];
  missingKeywords?: string[];
  weightedRatio?: number;
  validationErrors?: string[];
  heuristicOnly?: boolean;
  executionNote?: string;
}

export interface QuestionScoreResultV2 extends QuestionScoreResult {
  breakdown?: QuestionScoreBreakdown;
}

export interface MetadataValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  executionSupported: false;
  blocker: 'EXT-SANDBOXES' | 'EXT-OBJECT-STORAGE';
  note: string;
}

const KNOWN_BASE_TYPES = new Set<string>(['mcq', 'msq', 'nat', 'coding', 'tf', 'fib', 'descriptive']);
const FP_EPS = 1e-9;

function normalizeText(input: string, caseSensitive: boolean): string {
  const normalized = input.normalize('NFKC').trim().replace(/\s+/g, ' ');
  return caseSensitive ? normalized : normalized.toLowerCase();
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function termMatches(haystack: string, rawTerm: string, caseSensitive: boolean, wholeWord: boolean): boolean {
  const needle = normalizeText(rawTerm, caseSensitive);
  if (!needle) return false;
  if (!wholeWord || !/^[a-z0-9_ ]+$/i.test(needle)) {
    return haystack.includes(needle);
  }
  const pattern = new RegExp(`(^|[^a-z0-9_])${escapeRegex(needle)}($|[^a-z0-9_])`, caseSensitive ? '' : 'i');
  return pattern.test(haystack);
}

/** Validates SQL submission metadata/rules only (no live database sandbox execution). */
export function validateSqlMetadata(
  meta: SqlSubmissionMeta | null | undefined,
  rule: SqlMetadataRule = {}
): MetadataValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const query = typeof meta?.queryText === 'string' ? meta.queryText.trim() : '';

  if (!query) {
    errors.push('SQL query text is required for rule validation.');
  }
  if (rule.maxQueryLength && query.length > rule.maxQueryLength) {
    errors.push(`SQL query exceeds maximum length of ${rule.maxQueryLength} characters.`);
  }
  if (rule.allowedDialects?.length) {
    const dialect = (meta?.dialect ?? '').trim().toLowerCase();
    const allowed = rule.allowedDialects.map((d) => d.trim().toLowerCase());
    if (!dialect || !allowed.includes(dialect)) {
      errors.push(`Dialect must be one of: ${allowed.join(', ')}.`);
    }
  }
  const upperQuery = query.toUpperCase();
  for (const kw of rule.requiredKeywords ?? []) {
    const clean = kw.trim().toUpperCase();
    if (clean && !new RegExp(`\\b${escapeRegex(clean)}\\b`).test(upperQuery)) {
      errors.push(`Missing required SQL keyword: ${clean}.`);
    }
  }
  for (const kw of rule.forbiddenKeywords ?? []) {
    const clean = kw.trim().toUpperCase();
    if (clean && new RegExp(`\\b${escapeRegex(clean)}\\b`).test(upperQuery)) {
      errors.push(`Forbidden SQL keyword detected: ${clean}.`);
    }
  }
  if (rule.expectedColumns?.length) {
    const submitted = new Set((meta?.columns ?? []).map((c) => c.trim().toLowerCase()));
    const missing = rule.expectedColumns.filter((c) => !submitted.has(c.trim().toLowerCase()));
    if (missing.length > 0) {
      errors.push(`Missing expected result column(s): ${missing.join(', ')}.`);
    }
  }
  if (rule.expectedRowCount !== undefined && meta?.rowCount !== undefined && meta?.rowCount !== null) {
    if (!Number.isFinite(meta.rowCount) || Math.floor(meta.rowCount) !== Math.floor(rule.expectedRowCount)) {
      errors.push(`Expected row count ${Math.floor(rule.expectedRowCount)}, received ${meta.rowCount}.`);
    }
  } else if (rule.expectedRowCount !== undefined) {
    warnings.push('Row count metadata was not provided; live execution is required to verify output rows.');
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    executionSupported: false,
    blocker: 'EXT-SANDBOXES',
    note: 'Metadata/static rule validation only. Live SQL container execution requires EXT-SANDBOXES.',
  };
}

/** Validates uploaded file metadata only (no object-storage upload or virus scanning). */
export function validateFileMetadata(
  meta: FileSubmissionMeta | null | undefined,
  rule: FileMetadataRule = {}
): MetadataValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const name = typeof meta?.name === 'string' ? meta.name.trim() : '';

  if ((rule.requireNonEmptyName ?? true) && !name) {
    errors.push('File name is required.');
  }
  if (name && (name.includes('\0') || name.includes('..') || name.includes('/') || name.includes('\\'))) {
    errors.push('File name contains disallowed path characters.');
  }

  const ext = name.includes('.') ? name.slice(name.lastIndexOf('.') + 1).toLowerCase() : '';
  if (rule.allowedExtensions?.length) {
    const allowed = rule.allowedExtensions.map((e) => e.trim().replace(/^\./, '').toLowerCase());
    if (!ext || !allowed.includes(ext)) {
      errors.push(`File extension .${ext || '(none)'} is not allowed. Accepted: ${allowed.map((e) => `.${e}`).join(', ')}.`);
    }
  }

  if (rule.allowedMimeTypes?.length) {
    const mime = (meta?.mimeType ?? '').trim().toLowerCase();
    const allowed = rule.allowedMimeTypes.map((m) => m.trim().toLowerCase());
    if (!mime || !allowed.includes(mime)) {
      errors.push(`MIME type "${mime || '(missing)'}" is not allowed.`);
    }
  }

  const size = meta?.sizeBytes;
  if (size === null || size === undefined || !Number.isFinite(size) || size < 0) {
    errors.push('Valid non-negative file size in bytes is required.');
  } else {
    if (rule.minSizeBytes !== undefined && size < rule.minSizeBytes) {
      errors.push(`File is smaller than minimum size of ${rule.minSizeBytes} bytes.`);
    }
    if (rule.maxSizeBytes !== undefined && size > rule.maxSizeBytes) {
      errors.push(`File exceeds maximum size of ${rule.maxSizeBytes} bytes.`);
    }
  }

  warnings.push('Antivirus scanning and binary storage verification are not performed here.');

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    executionSupported: false,
    blocker: 'EXT-OBJECT-STORAGE',
    note: 'Metadata/rule validation only. Object-storage persistence and file scanning require EXT-OBJECT-STORAGE.',
  };
}

function scoreKeywords(
  text: string,
  maxMarks: number,
  rule: KeywordScoringRule
): { isCorrect: boolean; marksAwarded: number; breakdown: QuestionScoreBreakdown } {
  const caseSensitive = rule.caseSensitive === true;
  const wholeWord = rule.wholeWord !== false;
  const partialCredit = rule.partialCredit !== false;
  const haystack = normalizeText(text, caseSensitive);

  const normalizedSpecs = rule.keywords
    .map((k) => (typeof k === 'string' ? { term: k, weight: 1 } : { term: k.term, weight: safeNonNegative(k.weight, 1) }))
    .map((k) => ({ term: k.term.trim(), weight: k.weight > 0 ? k.weight : 1 }))
    .filter((k) => k.term.length > 0);

  // Deduplicate by normalized term keeping highest weight
  const uniqueMap = new Map<string, { term: string; weight: number }>();
  for (const spec of normalizedSpecs) {
    const key = normalizeText(spec.term, caseSensitive);
    const existing = uniqueMap.get(key);
    if (!existing || spec.weight > existing.weight) uniqueMap.set(key, spec);
  }
  const specs = [...uniqueMap.values()];

  if (specs.length === 0) {
    return {
      isCorrect: false,
      marksAwarded: 0,
      breakdown: { mode: 'keyword', matchedKeywords: [], missingKeywords: [], weightedRatio: 0 },
    };
  }

  const matchedKeywords: string[] = [];
  const missingKeywords: string[] = [];
  let matchedWeight = 0;
  let totalWeight = 0;

  for (const spec of specs) {
    totalWeight += spec.weight;
    if (termMatches(haystack, spec.term, caseSensitive, wholeWord)) {
      matchedKeywords.push(spec.term);
      matchedWeight += spec.weight;
    } else {
      missingKeywords.push(spec.term);
    }
  }

  const minHits =
    rule.minHits !== undefined && Number.isFinite(rule.minHits)
      ? Math.max(0, Math.min(specs.length, Math.floor(rule.minHits)))
      : specs.length;

  const weightedRatio = totalWeight > 0 ? matchedWeight / totalWeight : 0;
  const meetsMin = matchedKeywords.length >= minHits;
  const allMatched = missingKeywords.length === 0;

  if (!meetsMin) {
    return {
      isCorrect: false,
      marksAwarded: 0,
      breakdown: {
        mode: 'keyword',
        matchedKeywords,
        missingKeywords,
        weightedRatio: round2(weightedRatio),
      },
    };
  }

  const rawMarks = allMatched || !partialCredit ? maxMarks : maxMarks * weightedRatio;
  const marksAwarded = round2(clamp(rawMarks, 0, maxMarks));
  return {
    isCorrect: allMatched,
    marksAwarded,
    breakdown: {
      mode: 'keyword',
      matchedKeywords,
      missingKeywords,
      weightedRatio: round2(weightedRatio),
    },
  };
}

/**
 * Pure opt-in question scorer extending scoring.ts without breaking defaults.
 * Guarantees no NaN, Infinity, or -0 in any returned mark.
 */
export function scoreQuestionV2(
  question: ScoringQuestionV2,
  answer: AnswerStateV2 | undefined,
  rule: ScoringRuleV2 = {}
): QuestionScoreResultV2 {
  const maxMarks = safeNonNegative(question.marks, 0);
  const negMarks = safeNonNegative(question.negative_marks, 0);

  if (!answer || (answer.status !== 'answered' && answer.status !== 'answered_marked')) {
    return { questionId: question.id, attempted: false, isCorrect: null, marksAwarded: 0 };
  }

  // Manual evaluator override always wins for non-coding types.
  if (
    answer.manual_marks !== null &&
    answer.manual_marks !== undefined &&
    Number.isFinite(answer.manual_marks) &&
    question.question_type !== 'coding'
  ) {
    const marks = round2(clamp(answer.manual_marks, 0, maxMarks));
    return {
      questionId: question.id,
      attempted: true,
      isCorrect: marks === maxMarks && maxMarks > 0,
      marksAwarded: marks,
      breakdown: { mode: 'manual_override' },
    };
  }

  // MSQ opt-in scoring modes
  if (question.question_type === 'msq') {
    const selectedArr = Array.isArray(answer.selected_options)
      ? [...new Set(answer.selected_options.filter((v): v is string => typeof v === 'string' && v.length > 0))]
      : [];
    if (selectedArr.length === 0) {
      return { questionId: question.id, attempted: false, isCorrect: null, marksAwarded: 0 };
    }
    const mode = rule.msqMode ?? 'exact';
    if (mode === 'exact') {
      return {
        ...scoreQuestion(
          { ...question, question_type: 'msq', marks: maxMarks, negative_marks: negMarks },
          answer
        ),
        breakdown: { mode: 'msq_exact' },
      };
    }

    const correctSet = new Set((question.correct_options ?? []).filter((v): v is string => typeof v === 'string' && v.length > 0));
    if (correctSet.size === 0) {
      return { questionId: question.id, attempted: true, isCorrect: false, marksAwarded: 0, breakdown: { mode } };
    }

    let correctSelected = 0;
    let wrongSelected = 0;
    for (const opt of selectedArr) {
      if (correctSet.has(opt)) correctSelected += 1;
      else wrongSelected += 1;
    }

    const allCorrect = correctSelected === correctSet.size && wrongSelected === 0;
    const flatPenalty =
      rule.msqWrongPenalty !== undefined && Number.isFinite(rule.msqWrongPenalty) && rule.msqWrongPenalty >= 0
        ? round2(rule.msqWrongPenalty)
        : negMarks;

    if (mode === 'all_or_nothing_neg') {
      const awarded = allCorrect ? maxMarks : round2(-flatPenalty);
      return {
        questionId: question.id,
        attempted: true,
        isCorrect: allCorrect,
        marksAwarded: awarded === 0 ? 0 : awarded,
        breakdown: {
          mode,
          correctSelected,
          wrongSelected,
          totalCorrect: correctSet.size,
          penaltyApplied: allCorrect ? 0 : flatPenalty,
        },
      };
    }

    if (mode === 'partial_proportional') {
      const awarded = wrongSelected > 0 ? 0 : round2((maxMarks * correctSelected) / correctSet.size);
      return {
        questionId: question.id,
        attempted: true,
        isCorrect: allCorrect,
        marksAwarded: awarded,
        breakdown: {
          mode,
          correctSelected,
          wrongSelected,
          totalCorrect: correctSet.size,
          penaltyApplied: 0,
        },
      };
    }

    // proportional_minus_wrong
    const perWrong =
      rule.msqWrongPenalty !== undefined && Number.isFinite(rule.msqWrongPenalty) && rule.msqWrongPenalty >= 0
        ? rule.msqWrongPenalty
        : negMarks > 0
          ? negMarks
          : maxMarks / correctSet.size;
    const penaltyApplied = round2(wrongSelected * perWrong);
    const defaultFloor = negMarks > 0 ? -Math.max(negMarks, maxMarks) : -maxMarks;
    const floor =
      rule.msqMinMarks !== undefined && Number.isFinite(rule.msqMinMarks)
        ? Math.min(0, maxMarks, rule.msqMinMarks)
        : defaultFloor;
    const raw = (maxMarks * correctSelected) / correctSet.size - penaltyApplied;
    const marksAwarded = round2(clamp(raw, floor, maxMarks));
    return {
      questionId: question.id,
      attempted: true,
      isCorrect: allCorrect,
      marksAwarded,
      breakdown: {
        mode,
        correctSelected,
        wrongSelected,
        totalCorrect: correctSet.size,
        penaltyApplied,
      },
    };
  }

  // NAT with opt-in negative marking and safe invalid-submission handling
  if (question.question_type === 'nat') {
    const val = answer.nat_value;
    if (typeof val !== 'number' || !Number.isFinite(val)) {
      return { questionId: question.id, attempted: false, isCorrect: null, marksAwarded: 0 };
    }
    if (question.nat_answer === null || question.nat_answer === undefined || !Number.isFinite(question.nat_answer)) {
      return { questionId: question.id, attempted: true, isCorrect: false, marksAwarded: 0, breakdown: { mode: 'nat_no_key' } };
    }
    const tol = Number.isFinite(question.nat_tolerance) && question.nat_tolerance >= 0 ? question.nat_tolerance : 0;
    const isCorrect = Math.abs(val - question.nat_answer) <= tol + FP_EPS;
    const natNeg =
      rule.natNegativeEnabled === true
        ? safeNonNegative(rule.natNegativeMarks ?? negMarks, negMarks)
        : 0;
    const marksAwarded = isCorrect ? maxMarks : round2(-natNeg);
    return {
      questionId: question.id,
      attempted: true,
      isCorrect,
      marksAwarded: marksAwarded === 0 ? 0 : marksAwarded,
      breakdown: {
        mode: rule.natNegativeEnabled ? 'nat_negative' : 'nat_default',
        penaltyApplied: isCorrect ? 0 : natNeg,
      },
    };
  }

  // FIB (case-insensitive by default, optional keyword fallback)
  if (question.question_type === 'fib') {
    const text = typeof answer.text_value === 'string' ? answer.text_value : '';
    if (!text.trim()) {
      return { questionId: question.id, attempted: false, isCorrect: null, marksAwarded: 0 };
    }
    const caseSensitive = rule.fibCaseSensitive ?? question.case_sensitive ?? false;
    const accepted = Array.isArray(question.text_answers) ? question.text_answers : [];
    const exactOk = textAnswerMatches(text, accepted, caseSensitive);
    if (exactOk) {
      return {
        questionId: question.id,
        attempted: true,
        isCorrect: true,
        marksAwarded: maxMarks,
        breakdown: { mode: caseSensitive ? 'fib_case_sensitive' : 'fib_case_insensitive' },
      };
    }
    if (rule.keywordRules?.keywords?.length) {
      const kw = scoreKeywords(text, maxMarks, { ...rule.keywordRules, caseSensitive: rule.keywordRules.caseSensitive ?? caseSensitive });
      return {
        questionId: question.id,
        attempted: true,
        isCorrect: kw.isCorrect,
        marksAwarded: kw.marksAwarded,
        breakdown: kw.breakdown,
      };
    }
    const penalty = negMarks > 0 ? round2(-negMarks) : 0;
    return {
      questionId: question.id,
      attempted: true,
      isCorrect: false,
      marksAwarded: penalty === 0 ? 0 : penalty,
      breakdown: {
        mode: caseSensitive ? 'fib_case_sensitive' : 'fib_case_insensitive',
        penaltyApplied: negMarks,
      },
    };
  }

  // short_answer (or descriptive with opt-in keywordRules)
  if (question.question_type === 'short_answer' || (question.question_type === 'descriptive' && rule.keywordRules)) {
    const text = typeof answer.text_value === 'string' ? answer.text_value : '';
    if (!text.trim()) {
      return { questionId: question.id, attempted: false, isCorrect: null, marksAwarded: 0 };
    }
    if (rule.keywordRules?.keywords?.length) {
      const kw = scoreKeywords(text, maxMarks, rule.keywordRules);
      return {
        questionId: question.id,
        attempted: true,
        isCorrect: kw.isCorrect,
        marksAwarded: kw.marksAwarded,
        breakdown: kw.breakdown,
      };
    }
    return {
      questionId: question.id,
      attempted: true,
      isCorrect: null,
      marksAwarded: 0,
      pending: true,
      breakdown: { mode: 'manual_pending' },
    };
  }

  // SQL metadata/rule validator (H1.11)
  if (question.question_type === 'sql') {
    const sqlMeta: SqlSubmissionMeta = answer.sql_meta ?? { queryText: answer.code ?? answer.text_value ?? '' };
    const result = validateSqlMetadata(sqlMeta, rule.sqlMetadataRule);
    return {
      questionId: question.id,
      attempted: Boolean((sqlMeta.queryText ?? '').trim()),
      isCorrect: null,
      marksAwarded: 0,
      pending: true,
      breakdown: {
        mode: 'sql_metadata_only',
        validationErrors: result.errors,
        heuristicOnly: true,
        executionNote: result.note,
      },
    };
  }

  // File upload metadata validator (H1.12)
  if (question.question_type === 'file_upload') {
    const result = validateFileMetadata(answer.file_meta, rule.fileMetadataRule);
    return {
      questionId: question.id,
      attempted: Boolean(answer.file_meta?.name?.trim()),
      isCorrect: null,
      marksAwarded: 0,
      pending: true,
      breakdown: {
        mode: 'file_metadata_only',
        validationErrors: result.errors,
        heuristicOnly: true,
        executionNote: result.note,
      },
    };
  }

  // Delegate standard types directly to existing scoring.ts
  if (KNOWN_BASE_TYPES.has(question.question_type)) {
    const base = scoreQuestion(
      {
        ...question,
        question_type: question.question_type as QuestionType,
        marks: maxMarks,
        negative_marks: negMarks,
      },
      answer
    );
    return {
      ...base,
      marksAwarded: round2(base.marksAwarded),
      breakdown: { mode: 'base_scoring' },
    };
  }

  return {
    questionId: question.id,
    attempted: true,
    isCorrect: false,
    marksAwarded: 0,
    breakdown: { mode: 'unknown_type' },
  };
}

// ── Rubric Structures & Total Calculator ────────────────────────────────────

export type RubricKind = 'descriptive' | 'project' | 'practical' | 'viva' | 'peer';

export interface RubricLevel {
  label: string;
  score: number;
  descriptor: string;
}

export interface RubricCriterion {
  id: string;
  title: string;
  description?: string;
  maxMarks: number;
  levels: RubricLevel[];
}

export interface RubricBreakdownEntry {
  criterionId: string;
  score: number;
  comment?: string;
}

export interface RubricTotalResult {
  totalMarks: number;
  awardedMarks: number;
  percentage: number;
  normalized: Array<{ criterionId: string; title: string; score: number; maxMarks: number; comment?: string }>;
  errors: string[];
}

export function calculateRubricTotal(
  criteria: RubricCriterion[],
  breakdown: RubricBreakdownEntry[]
): RubricTotalResult {
  const errors: string[] = [];
  const criterionMap = new Map(criteria.map((c) => [c.id, c]));
  if (criterionMap.size !== criteria.length) {
    errors.push('Rubric contains duplicate criterion IDs.');
  }
  const scoreMap = new Map<string, RubricBreakdownEntry>();

  for (const entry of breakdown) {
    if (!criterionMap.has(entry.criterionId)) {
      errors.push(`Unknown rubric criterion "${entry.criterionId}".`);
      continue;
    }
    if (scoreMap.has(entry.criterionId)) {
      errors.push(`Duplicate score entry for rubric criterion "${entry.criterionId}".`);
      continue;
    }
    if (!Number.isFinite(entry.score)) {
      errors.push(`Score for criterion "${entry.criterionId}" must be a finite number.`);
      continue;
    }
    scoreMap.set(entry.criterionId, entry);
  }

  let totalMarks = 0;
  let awardedMarks = 0;
  const normalized: RubricTotalResult['normalized'] = [];

  for (const criterion of criteria) {
    const maxMarks = safeNonNegative(criterion.maxMarks, 0);
    totalMarks += maxMarks;
    const entry = scoreMap.get(criterion.id);
    if (entry) {
      if (entry.score < 0 || entry.score > maxMarks) {
        errors.push(`Score ${entry.score} for "${criterion.title}" exceeds bounds [0, ${maxMarks}].`);
      }
      const clamped = round2(clamp(entry.score, 0, maxMarks));
      awardedMarks += clamped;
      normalized.push({
        criterionId: criterion.id,
        title: criterion.title,
        score: clamped,
        maxMarks,
        ...(entry.comment ? { comment: entry.comment } : {}),
      });
    } else {
      normalized.push({
        criterionId: criterion.id,
        title: criterion.title,
        score: 0,
        maxMarks,
      });
    }
  }

  totalMarks = round2(totalMarks);
  awardedMarks = round2(awardedMarks);
  const percentage = totalMarks > 0 ? round2((awardedMarks / totalMarks) * 100) : 0;

  return { totalMarks, awardedMarks, percentage, normalized, errors };
}

// ── Deterministic Template-Based Rubric Generator (H2.18 — NO fake AI) ──────

const KIND_TEMPLATES: Record<RubricKind, Array<{ title: string; description: string }>> = {
  descriptive: [
    { title: 'Concept Accuracy', description: 'Correctness of core principles, terminology, and reasoning.' },
    { title: 'Depth & Analysis', description: 'Completeness of explanation, examples, and edge cases.' },
    { title: 'Structure & Clarity', description: 'Logical flow, concise phrasing, and readable presentation.' },
    { title: 'Evidence & Justification', description: 'Supporting derivations, citations, or concrete justification.' },
  ],
  project: [
    { title: 'Architecture & Design', description: 'Modularity, data modeling, and soundness of technical design.' },
    { title: 'Implementation Quality', description: 'Correctness, reliability, edge-case handling, and code hygiene.' },
    { title: 'Testing & Verification', description: 'Coverage of meaningful tests and reproducible verification steps.' },
    { title: 'Documentation & Demo', description: 'Clarity of README, trade-offs, and live demonstration.' },
  ],
  practical: [
    { title: 'Procedure & Setup', description: 'Accurate configuration, environment readiness, and workflow execution.' },
    { title: 'Functional Output', description: 'Correctness and completeness of observed lab results.' },
    { title: 'Error Handling & Safety', description: 'Handling unexpected inputs, constraints, and lab discipline.' },
    { title: 'Observations & Analysis', description: 'Quality of logged metrics, interpretation, and conclusions.' },
  ],
  viva: [
    { title: 'Conceptual Mastery', description: 'Command over underlying theory and design decisions.' },
    { title: 'Problem Solving & Defense', description: 'Ability to reason through novel follow-up questions and trade-offs.' },
    { title: 'Communication Clarity', description: 'Concise, structured, and confident verbal responses.' },
    { title: 'Ownership & Contribution', description: 'Demonstrated personal involvement and awareness of limitations.' },
  ],
  peer: [
    { title: 'Requirement Fulfillment', description: 'Extent to which the submission addresses all stated goals.' },
    { title: 'Clarity & Organization', description: 'Readability, formatting, and ease of following the argument or code.' },
    { title: 'Constructive Rigor', description: 'Accuracy of analysis and completeness of supporting details.' },
  ],
};

export interface RubricTemplateInput {
  name: string;
  kind: RubricKind;
  totalMarks: number;
  focusAreas?: string[];
}

export interface GeneratedRubricTemplate {
  name: string;
  kind: RubricKind;
  totalMarks: number;
  criteria: RubricCriterion[];
  generator: 'deterministic_template';
  aiProviderNote: string;
}

export function buildDeterministicRubricTemplate(input: RubricTemplateInput): GeneratedRubricTemplate {
  const totalMarks = safeNonNegative(input.totalMarks, 20) || 20;
  const customAreas = (input.focusAreas ?? []).map((a) => a.trim()).filter(Boolean);
  const seeds =
    customAreas.length > 0
      ? customAreas.slice(0, 10).map((title) => ({ title, description: `Evaluates performance in ${title}.` }))
      : KIND_TEMPLATES[input.kind];

  const baseShare = Math.floor((totalMarks / seeds.length) * 100) / 100;
  let remaining = round2(totalMarks);

  const criteria: RubricCriterion[] = seeds.map((seed, idx) => {
    const isLast = idx === seeds.length - 1;
    const maxMarks = isLast ? round2(remaining) : round2(baseShare);
    remaining = round2(remaining - maxMarks);
    return {
      id: `crit-${idx + 1}`,
      title: seed.title,
      description: seed.description,
      maxMarks,
      levels: [
        { label: 'Exemplary', score: maxMarks, descriptor: `Exceeds expectations for ${seed.title.toLowerCase()}.` },
        { label: 'Proficient', score: round2(maxMarks * 0.75), descriptor: `Meets expectations with minor gaps in ${seed.title.toLowerCase()}.` },
        { label: 'Developing', score: round2(maxMarks * 0.5), descriptor: `Partially demonstrates ${seed.title.toLowerCase()}; needs refinement.` },
        { label: 'Needs Improvement', score: round2(maxMarks * 0.2), descriptor: `Significant gaps remain in ${seed.title.toLowerCase()}.` },
      ],
    };
  });

  return {
    name: input.name.trim() || `${input.kind[0].toUpperCase()}${input.kind.slice(1)} Rubric (${totalMarks} marks)`,
    kind: input.kind,
    totalMarks,
    criteria,
    generator: 'deterministic_template',
    aiProviderNote: 'Generated via deterministic rubric templates. AI-assisted rubric generation requires EXT-AI-PROVIDER.',
  };
}
