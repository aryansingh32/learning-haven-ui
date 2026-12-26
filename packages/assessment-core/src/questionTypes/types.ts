// Pure, zero-dependency type contracts for Forge Campus extended question types.
// Every extended type remains `publishable: false` until student answering UI
// in apps/web supports rendering and submitting it.

export type ExtendedQuestionCategory =
  | 'objective'
  | 'written_visual'
  | 'technical'
  | 'interactive';

export type ExtendedQuestionType =
  // Objective (8)
  | 'yes_no'
  | 'assertion_reason'
  | 'matching'
  | 'ordering'
  | 'dropdown_blanks'
  | 'one_word'
  | 'matrix_grid'
  | 'multi_blank_fib'
  // Written / Visual (4)
  | 'short_answer'
  | 'long_answer'
  | 'maths_working'
  | 'diagram_drawing'
  // Technical (6)
  | 'debug_code'
  | 'predict_output'
  | 'complete_code'
  | 'web_html_css_js'
  | 'regex'
  | 'code_explanation'
  // Interactive (10)
  | 'image_hotspot'
  | 'label_diagram'
  | 'drag_drop'
  | 'graph_plotting'
  | 'equation_editor'
  | 'circuit_simulation'
  | 'map_marking'
  | 'case_study'
  | 'spreadsheet_task'
  | 'virtual_lab';

export interface ValidationIssue {
  path: string;
  message: string;
}

export interface ValidationResult {
  valid: boolean;
  issues: ValidationIssue[];
}

export interface AnswerSchemaFieldSpec {
  name: string;
  type: 'string' | 'number' | 'boolean' | 'array' | 'object';
  required: boolean;
  description: string;
}

export interface AnswerSchemaSpec {
  summary: string;
  fields: readonly AnswerSchemaFieldSpec[];
  exampleJson: Record<string, unknown>;
}

export interface ExtendedScoreResult {
  attempted: boolean;
  isCorrect: boolean | null;
  marksAwarded: number;
  maxMarks: number;
  /** Fraction earned in [0, 1] before negative marking. */
  ratio: number;
  /** True when human evaluation or external sandbox execution is still required. */
  pending?: boolean;
  feedback?: string;
  breakdown?: Record<string, unknown>;
}

export interface ExtendedQuestionTypeSpec {
  type: ExtendedQuestionType;
  label: string;
  shortLabel: string;
  category: ExtendedQuestionCategory;
  checklistIds: readonly string[];
  description: string;
  /** Safety invariant: stays false until apps/web supports answering this type. */
  publishable: false;
  supportsPartialCredit: boolean;
  supportsNegativeMarks: boolean;
  supportsManualMarking: boolean;
  requiresExternalRuntime: false;
  answerSchemaSpec: AnswerSchemaSpec;
  sampleDefinition: Record<string, unknown>;
  sampleAnswerKey: Record<string, unknown>;
  sampleStudentAnswer: Record<string, unknown>;
  validateDefinition: (definition: unknown, answerKey?: unknown) => ValidationResult;
  validateAnswer: (answer: unknown, definition?: unknown) => ValidationResult;
  scoreAnswer: (
    definition: Record<string, unknown>,
    answerKey: Record<string, unknown>,
    studentAnswer: unknown,
    maxMarks: number,
    negativeMarks?: number,
    manualMarks?: number | null
  ) => ExtendedScoreResult;
  stripForStudent: (definition: Record<string, unknown>) => Record<string, unknown>;
  toReviewView: (
    definition: Record<string, unknown>,
    answerKey: Record<string, unknown>,
    studentAnswer: unknown,
    score: ExtendedScoreResult
  ) => Record<string, unknown>;
}

export interface ExtendedQuestionSpecRecord {
  id: string;
  extended_type: ExtendedQuestionType;
  publishable: boolean;
  definition: Record<string, unknown>;
  answer_key: Record<string, unknown>;
  rubric_spec?: Record<string, unknown> | null;
  parametric_template?: Record<string, unknown> | null;
}

// ── Shared pure validation/math helpers ──────────────────────────────────────

export const round2 = (n: number): number => {
  if (!Number.isFinite(n)) return 0;
  const r = Math.round(n * 100) / 100;
  return r === 0 ? 0 : r;
};

export const safeNeg = (n: number | undefined | null): number =>
  typeof n === 'number' && Number.isFinite(n) && n > 0 ? -round2(n) : 0;

export const clampMarks = (m: number, max: number): number => {
  if (!Number.isFinite(m) || !Number.isFinite(max) || max < 0) return 0;
  return round2(Math.max(0, Math.min(max, m)));
};

export const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

export const asNonEmptyString = (v: unknown): string | null =>
  typeof v === 'string' && v.trim().length > 0 ? v.trim() : null;

export const isFiniteNumber = (v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v);

export const normalizeSimpleText = (text: string, caseSensitive = false): string => {
  const t = text.normalize('NFKC').trim().replace(/\s+/g, ' ').replace(/[.。]+$/, '').trim();
  return caseSensitive ? t : t.toLowerCase();
};

const escapeKeywordRegExp = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function matchesKeywordBoundary(normalizedHaystack: string, rawTerm: string): boolean {
  const needle = normalizeSimpleText(rawTerm, false);
  if (!needle) return false;
  return new RegExp(`(^|[^a-z0-9_])${escapeKeywordRegExp(needle)}($|[^a-z0-9_])`, 'i').test(normalizedHaystack);
}

export const validResult = (issues: ValidationIssue[]): ValidationResult => ({
  valid: issues.length === 0,
  issues,
});

export function isSafeMediaRef(raw: unknown): boolean {
  if (typeof raw !== 'string') return false;
  const s = raw.trim();
  if (!s || s.length > 2000) return false;
  if (/^\/(?!\/)/.test(s)) return true; // safe relative path
  if (/^https?:\/\//i.test(s)) {
    try {
      const u = new URL(s);
      return u.protocol === 'http:' || u.protocol === 'https:';
    } catch {
      return false;
    }
  }
  return false;
}

export function applyManualOverride(
  manualMarks: number | null | undefined,
  maxMarks: number
): ExtendedScoreResult | null {
  if (typeof manualMarks === 'number' && Number.isFinite(manualMarks)) {
    const awarded = clampMarks(manualMarks, maxMarks);
    return {
      attempted: true,
      isCorrect: maxMarks > 0 ? awarded >= maxMarks : awarded === 0,
      marksAwarded: awarded,
      maxMarks: round2(maxMarks),
      ratio: maxMarks > 0 ? round2(awarded / maxMarks) : 0,
      pending: false,
      feedback: 'Evaluated manually.',
    };
  }
  return null;
}

export function unattemptedScore(maxMarks: number): ExtendedScoreResult {
  return {
    attempted: false,
    isCorrect: null,
    marksAwarded: 0,
    maxMarks: round2(maxMarks),
    ratio: 0,
  };
}
