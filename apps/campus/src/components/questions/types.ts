export type ExtendedCategory = 'objective' | 'written_visual' | 'technical' | 'interactive';

export interface AnswerSchemaFieldSpec {
  name: string;
  type: 'string' | 'number' | 'boolean' | 'array' | 'object';
  required: boolean;
  description: string;
}

export interface CatalogQuestionType {
  type: string;
  label: string;
  shortLabel: string;
  category: ExtendedCategory;
  checklistIds: string[];
  description: string;
  publishable: boolean;
  supportsPartialCredit: boolean;
  supportsNegativeMarks: boolean;
  supportsManualMarking: boolean;
  requiresExternalRuntime: boolean;
  answerSchemaSpec: {
    summary: string;
    fields: AnswerSchemaFieldSpec[];
    exampleJson: Record<string, unknown>;
  };
  sampleDefinition: Record<string, unknown>;
  sampleAnswerKey: Record<string, unknown>;
  sampleStudentAnswer: Record<string, unknown>;
}

export interface SavedExtendedSpec {
  id: string;
  orgId: string;
  questionId: string;
  extendedType: string;
  publishable: boolean;
  definition: Record<string, unknown>;
  answerKey: Record<string, unknown>;
  rubricSpec: Record<string, unknown> | null;
  parametricTemplate: Record<string, unknown> | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
  bankCode: string | null;
  title: string | null;
  body: string | null;
  marks: number | null;
  negativeMarks: number | null;
  difficulty: string | null;
  topic: string | null;
}

export interface ValidationIssue {
  path: string;
  message: string;
}

export interface ScoreResult {
  attempted: boolean;
  isCorrect: boolean | null;
  marksAwarded: number;
  maxMarks: number;
  ratio: number;
  pending?: boolean;
  feedback?: string;
  breakdown?: Record<string, unknown>;
}

export interface RegexValidateResponse {
  safety: {
    safe: boolean;
    riskScore: number;
    reasons: string[];
    normalizedFlags: string;
  };
  passedCount: number;
  totalCount: number;
  allPassed: boolean;
  results: Array<{
    index: number;
    label?: string;
    input: string;
    shouldMatch: boolean;
    actualMatch: boolean;
    passed: boolean;
    matchedText: string | null;
    groups: string[];
    reason?: string;
  }>;
}

export interface ParametricPreviewResponse {
  ok: boolean;
  seed: string;
  variables: Record<string, number | string>;
  resolvedPrompt: string;
  resolvedInstructions: string | null;
  resolvedExplanation: string | null;
  resolvedKey: Record<string, unknown>;
}

export const CATEGORY_LABELS: Record<ExtendedCategory, string> = {
  objective: 'Objective',
  written_visual: 'Written & Visual',
  technical: 'Technical',
  interactive: 'Interactive',
};

export function tryParseJsonObject(raw: string): { ok: true; value: Record<string, unknown> } | { ok: false; error: string } {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return { ok: false, error: 'Value must be a JSON object ({ ... }).' };
    }
    return { ok: true, value: parsed as Record<string, unknown> };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Invalid JSON syntax.' };
  }
}
