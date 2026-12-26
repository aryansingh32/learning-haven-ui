// Unified Extended Question Type Registry (28 types across 4 categories).
// SAFETY INVARIANT: every entry has `publishable: false` until student answering
// UI in apps/web supports rendering & submitting it.

import type {
  ExtendedQuestionCategory,
  ExtendedQuestionSpecRecord,
  ExtendedQuestionType,
  ExtendedQuestionTypeSpec,
  ExtendedScoreResult,
  ValidationResult,
} from './types';
import {
  assertionReasonSpec,
  dropdownBlanksSpec,
  matchingSpec,
  matrixGridSpec,
  multiBlankFibSpec,
  oneWordSpec,
  orderingSpec,
  yesNoSpec,
} from './specs/objective';
import {
  diagramDrawingSpec,
  longAnswerSpec,
  mathsWorkingSpec,
  shortAnswerSpec,
} from './specs/writtenVisual';
import {
  codeExplanationSpec,
  completeCodeSpec,
  debugCodeSpec,
  predictOutputSpec,
  regexSpec,
  webHtmlCssJsSpec,
} from './specs/technical';
import {
  caseStudySpec,
  circuitSimulationSpec,
  dragDropSpec,
  equationEditorSpec,
  graphPlottingSpec,
  imageHotspotSpec,
  labelDiagramSpec,
  mapMarkingSpec,
  spreadsheetTaskSpec,
  virtualLabSpec,
} from './specs/interactive';

export const EXTENDED_QUESTION_TYPE_REGISTRY: Readonly<Record<ExtendedQuestionType, ExtendedQuestionTypeSpec>> = {
  // Objective (8)
  yes_no: yesNoSpec,
  assertion_reason: assertionReasonSpec,
  matching: matchingSpec,
  ordering: orderingSpec,
  dropdown_blanks: dropdownBlanksSpec,
  one_word: oneWordSpec,
  matrix_grid: matrixGridSpec,
  multi_blank_fib: multiBlankFibSpec,
  // Written / Visual (4)
  short_answer: shortAnswerSpec,
  long_answer: longAnswerSpec,
  maths_working: mathsWorkingSpec,
  diagram_drawing: diagramDrawingSpec,
  // Technical (6)
  debug_code: debugCodeSpec,
  predict_output: predictOutputSpec,
  complete_code: completeCodeSpec,
  web_html_css_js: webHtmlCssJsSpec,
  regex: regexSpec,
  code_explanation: codeExplanationSpec,
  // Interactive (10)
  image_hotspot: imageHotspotSpec,
  label_diagram: labelDiagramSpec,
  drag_drop: dragDropSpec,
  graph_plotting: graphPlottingSpec,
  equation_editor: equationEditorSpec,
  circuit_simulation: circuitSimulationSpec,
  map_marking: mapMarkingSpec,
  case_study: caseStudySpec,
  spreadsheet_task: spreadsheetTaskSpec,
  virtual_lab: virtualLabSpec,
};

export const EXTENDED_QUESTION_TYPES = Object.keys(
  EXTENDED_QUESTION_TYPE_REGISTRY
) as ExtendedQuestionType[];

export function getExtendedQuestionTypeSpec(type: string): ExtendedQuestionTypeSpec | null {
  return (EXTENDED_QUESTION_TYPE_REGISTRY as Record<string, ExtendedQuestionTypeSpec>)[type] ?? null;
}

export function listExtendedQuestionTypes(category?: ExtendedQuestionCategory): ExtendedQuestionTypeSpec[] {
  const all = EXTENDED_QUESTION_TYPES.map((t) => EXTENDED_QUESTION_TYPE_REGISTRY[t]);
  return category ? all.filter((s) => s.category === category) : all;
}

export function isExtendedPublishable(type: string): boolean {
  const spec = getExtendedQuestionTypeSpec(type);
  return Boolean(spec && (spec.publishable as boolean));
}

export function validateExtendedSpec(
  type: string,
  definition: unknown,
  answerKey?: unknown
): ValidationResult {
  const spec = getExtendedQuestionTypeSpec(type);
  if (!spec) {
    return { valid: false, issues: [{ path: 'extendedType', message: `Unknown extended question type "${type}".` }] };
  }
  return spec.validateDefinition(definition, answerKey);
}

export function scoreExtendedQuestion(
  type: string,
  definition: Record<string, unknown>,
  answerKey: Record<string, unknown>,
  studentAnswer: unknown,
  maxMarks: number,
  negativeMarks = 0,
  manualMarks?: number | null
): ExtendedScoreResult {
  const spec = getExtendedQuestionTypeSpec(type);
  if (!spec) {
    return {
      attempted: false,
      isCorrect: null,
      marksAwarded: 0,
      maxMarks,
      ratio: 0,
      feedback: `Unknown extended question type "${type}".`,
    };
  }
  return spec.scoreAnswer(definition, answerKey, studentAnswer, maxMarks, negativeMarks, manualMarks);
}

/** Strips answer keys, rubrics, and parametric generator templates before returning to learners. */
export function stripExtendedSpecForStudent(
  record: ExtendedQuestionSpecRecord
): {
  id: string;
  extended_type: ExtendedQuestionType;
  publishable: boolean;
  definition: Record<string, unknown>;
} {
  const spec = getExtendedQuestionTypeSpec(record.extended_type);
  return {
    id: record.id,
    extended_type: record.extended_type,
    publishable: false,
    definition: spec ? spec.stripForStudent(record.definition ?? {}) : {},
  };
}

/** Returns JSON-serializable catalog metadata for API / Campus UI discovery. */
export function getExtendedCatalog() {
  return EXTENDED_QUESTION_TYPES.map((type) => {
    const s = EXTENDED_QUESTION_TYPE_REGISTRY[type];
    return {
      type: s.type,
      label: s.label,
      shortLabel: s.shortLabel,
      category: s.category,
      checklistIds: [...s.checklistIds],
      description: s.description,
      publishable: s.publishable,
      supportsPartialCredit: s.supportsPartialCredit,
      supportsNegativeMarks: s.supportsNegativeMarks,
      supportsManualMarking: s.supportsManualMarking,
      requiresExternalRuntime: s.requiresExternalRuntime,
      answerSchemaSpec: s.answerSchemaSpec,
      sampleDefinition: s.sampleDefinition,
      sampleAnswerKey: s.sampleAnswerKey,
      sampleStudentAnswer: s.sampleStudentAnswer,
    };
  });
}
