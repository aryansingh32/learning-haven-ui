// Single canonical registry for every question type in Forge Campus.
// Eliminates scattered 7/6/4/3-type drift across APIs, Campus UI, Admin UI,
// and assessment-core. New question types stay `publishable: false` until
// learner UI in apps/web supports answering them.

import type { QuestionType } from './scoring';

export type QuestionCategory = 'objective' | 'descriptive' | 'technical' | 'interactive';

export interface QuestionTypeSpec {
  type: QuestionType;
  label: string;
  shortLabel: string;
  category: QuestionCategory;
  aliases: readonly string[];
  supportsOptions: boolean;
  singleChoice: boolean;
  supportsNegativeMarks: boolean;
  supportsPartialCredit: boolean;
  supportsManualMarking: boolean;
  supportsCsvImport: boolean;
  supportsPracticeSeries: boolean;
  /** False keeps new types unavailable for publishing until apps/web supports answering them. */
  publishable: boolean;
}

export const QUESTION_TYPE_REGISTRY: Readonly<Record<QuestionType, QuestionTypeSpec>> = {
  mcq: {
    type: 'mcq',
    label: 'Single choice (MCQ)',
    shortLabel: 'MCQ',
    category: 'objective',
    aliases: ['mcq', 'single', 'singlechoice', 'singlecorrect', 'scq'],
    supportsOptions: true,
    singleChoice: true,
    supportsNegativeMarks: true,
    supportsPartialCredit: false,
    supportsManualMarking: true,
    supportsCsvImport: true,
    supportsPracticeSeries: true,
    publishable: true,
  },
  msq: {
    type: 'msq',
    label: 'Multiple select (MSQ)',
    shortLabel: 'MSQ',
    category: 'objective',
    aliases: ['msq', 'multiple', 'multiplechoice', 'multiplecorrect', 'mcqmultiple', 'mamcq'],
    supportsOptions: true,
    singleChoice: false,
    supportsNegativeMarks: false, // Flipped to true in W8 when opt-in MSQ negative scoring ships in scoring.ts
    supportsPartialCredit: false, // Flipped to true in W8 when opt-in MSQ partial scoring ships in scoring.ts
    supportsManualMarking: true,
    supportsCsvImport: true,
    supportsPracticeSeries: true,
    publishable: true,
  },
  tf: {
    type: 'tf',
    label: 'True / False',
    shortLabel: 'T/F',
    category: 'objective',
    aliases: ['tf', 'truefalse', 'trueorfalse', 'boolean', 'yesno'],
    supportsOptions: true,
    singleChoice: true,
    supportsNegativeMarks: true,
    supportsPartialCredit: false,
    supportsManualMarking: true,
    supportsCsvImport: true,
    supportsPracticeSeries: true,
    publishable: true,
  },
  nat: {
    type: 'nat',
    label: 'Numerical (NAT)',
    shortLabel: 'NAT',
    category: 'objective',
    aliases: ['nat', 'numeric', 'number', 'numerical', 'integer'],
    supportsOptions: false,
    singleChoice: false,
    supportsNegativeMarks: false, // Flipped to true in W8 when opt-in NAT negative scoring ships in scoring.ts
    supportsPartialCredit: false,
    supportsManualMarking: true,
    supportsCsvImport: true,
    supportsPracticeSeries: true,
    publishable: true,
  },
  fib: {
    type: 'fib',
    label: 'Fill in the blank',
    shortLabel: 'FIB',
    category: 'objective',
    aliases: ['fib', 'fillintheblank', 'fillintheblanks', 'blank', 'fillup', 'fillups', 'shortanswer', 'oneword'],
    supportsOptions: false,
    singleChoice: false,
    supportsNegativeMarks: true,
    supportsPartialCredit: false,
    supportsManualMarking: true,
    supportsCsvImport: true,
    supportsPracticeSeries: false,
    publishable: true,
  },
  descriptive: {
    type: 'descriptive',
    label: 'Descriptive / Essay',
    shortLabel: 'Essay',
    category: 'descriptive',
    aliases: ['descriptive', 'subjective', 'essay', 'longanswer', 'written', 'theory'],
    supportsOptions: false,
    singleChoice: false,
    supportsNegativeMarks: false,
    supportsPartialCredit: true,
    supportsManualMarking: true,
    supportsCsvImport: true,
    supportsPracticeSeries: false,
    publishable: true,
  },
  coding: {
    type: 'coding',
    label: 'Coding',
    shortLabel: 'Code',
    category: 'technical',
    aliases: ['coding', 'code', 'programming'],
    supportsOptions: false,
    singleChoice: false,
    supportsNegativeMarks: false,
    supportsPartialCredit: true,
    supportsManualMarking: false,
    supportsCsvImport: false,
    supportsPracticeSeries: false,
    publishable: true,
  },
};

export const ALL_QUESTION_TYPES = Object.keys(QUESTION_TYPE_REGISTRY) as QuestionType[];
export const PRACTICE_SERIES_TYPES = ALL_QUESTION_TYPES.filter((t) => QUESTION_TYPE_REGISTRY[t].supportsPracticeSeries);
export const CSV_IMPORT_TYPES = ALL_QUESTION_TYPES.filter((t) => QUESTION_TYPE_REGISTRY[t].supportsCsvImport);
export const MANUAL_MARKING_TYPES = ALL_QUESTION_TYPES.filter((t) => QUESTION_TYPE_REGISTRY[t].supportsManualMarking);

export function getQuestionTypeSpec(type: string): QuestionTypeSpec | null {
  return (QUESTION_TYPE_REGISTRY as Record<string, QuestionTypeSpec>)[type] ?? null;
}

export function isPublishableQuestionType(type: string): boolean {
  return getQuestionTypeSpec(type)?.publishable === true;
}

/** Strips answer keys, rubrics, explanations, and judge configs before sending a question to a learner. */
export function stripQuestionForStudent<T extends Record<string, unknown>>(question: T): Omit<
  T,
  'correct_options' | 'nat_answer' | 'nat_tolerance' | 'text_answers' | 'rubric' | 'explanation' | 'judge_config'
> {
  const {
    correct_options: _co,
    nat_answer: _na,
    nat_tolerance: _nt,
    text_answers: _ta,
    rubric: _rb,
    explanation: _ex,
    judge_config: _jc,
    ...rest
  } = question;
  return rest;
}
