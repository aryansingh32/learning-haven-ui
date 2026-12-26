// Written & visual extended question types (zero object storage required):
// short_answer, long_answer, maths_working, diagram_drawing (vector SVG JSON).

import {
  applyManualOverride,
  asNonEmptyString,
  isFiniteNumber,
  isPlainObject,
  normalizeSimpleText,
  round2,
  unattemptedScore,
  validResult,
  type ExtendedQuestionTypeSpec,
  type ValidationIssue,
} from '../types';

function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

const ALLOWED_SVG_TYPES = new Set(['path', 'line', 'rect', 'circle', 'ellipse', 'polyline', 'text', 'arrow']);
const SVG_PATH_SAFE_RE = /^[MLHVCSQTAZmlhvcsqtaz0-9.,\s+\-eE]+$/;
const SAFE_COLOR_RE = /^(?:#[0-9a-fA-F]{3,8}|[a-zA-Z]{3,20})$/;

function scoreKeywordAnswer(
  text: string,
  answerKey: Record<string, unknown>,
  maxMarks: number
): { ratio: number; matched: string[]; missing: string[]; penaltyApplied: boolean } {
  const haystack = ` ${normalizeSimpleText(text, false)} `;
  const requiredRaw = Array.isArray(answerKey.keywords) ? answerKey.keywords : [];
  const negativeRaw = Array.isArray(answerKey.negativeKeywords) ? answerKey.negativeKeywords : [];

  let totalWeight = 0;
  let earnedWeight = 0;
  const matched: string[] = [];
  const missing: string[] = [];

  for (const item of requiredRaw) {
    const terms: string[] = [];
    let weight = 1;
    let label = '';
    if (typeof item === 'string') {
      terms.push(item);
      label = item;
    } else if (isPlainObject(item)) {
      weight = isFiniteNumber(item.weight) && item.weight > 0 ? item.weight : 1;
      if (typeof item.term === 'string') terms.push(item.term);
      if (Array.isArray(item.synonyms)) terms.push(...item.synonyms.map(String));
      label = terms[0] ?? 'keyword';
    }
    if (terms.length === 0) continue;
    totalWeight += weight;
    const hit = terms.some((t) => {
      const nt = normalizeSimpleText(t, false);
      return nt.length > 0 && haystack.includes(nt);
    });
    if (hit) {
      earnedWeight += weight;
      matched.push(label);
    } else {
      missing.push(label);
    }
  }

  let penalty = 0;
  let penaltyApplied = false;
  for (const neg of negativeRaw) {
    const nt = normalizeSimpleText(String(neg), false);
    if (nt && haystack.includes(nt)) {
      penalty += 0.25;
      penaltyApplied = true;
    }
  }

  const baseRatio = totalWeight > 0 ? earnedWeight / totalWeight : 0;
  const ratio = Math.max(0, Math.min(1, baseRatio - penalty));
  void maxMarks;
  return { ratio, matched, missing, penaltyApplied };
}

export const shortAnswerSpec: ExtendedQuestionTypeSpec = {
  type: 'short_answer',
  label: 'Short Answer (Keywords)',
  shortLabel: 'Short',
  category: 'written_visual',
  checklistIds: ['B2.01'],
  description: 'Concise written response scored automatically by weighted keyword/synonym rubric with manual override.',
  publishable: false,
  supportsPartialCredit: true,
  supportsNegativeMarks: false,
  supportsManualMarking: true,
  requiresExternalRuntime: false,
  answerSchemaSpec: {
    summary: 'Concise text answer.',
    fields: [{ name: 'text', type: 'string', required: true, description: 'Student response text' }],
    exampleJson: { text: 'Polymorphism lets one interface represent multiple underlying forms.' },
  },
  sampleDefinition: {
    prompt: 'In 1–2 sentences, define polymorphism in object-oriented programming.',
    minWords: 5,
    maxWords: 60,
  },
  sampleAnswerKey: {
    keywords: [
      { term: 'polymorphism', synonyms: ['many forms'], weight: 1 },
      { term: 'interface', synonyms: ['method', 'base class'], weight: 1 },
      { term: 'override', synonyms: ['different behavior', 'multiple'], weight: 1 },
    ],
    modelAnswer: 'Polymorphism allows a single interface or method call to exhibit different behavior depending on the object type.',
  },
  sampleStudentAnswer: { text: 'Polymorphism uses one interface so subclasses can override behavior.' },
  validateDefinition(def, key) {
    const issues: ValidationIssue[] = [];
    if (!isPlainObject(def)) return validResult([{ path: 'definition', message: 'Definition must be an object.' }]);
    if (!asNonEmptyString(def.prompt)) issues.push({ path: 'definition.prompt', message: 'Prompt is required.' });
    if (key !== undefined) {
      if (!isPlainObject(key) || !Array.isArray(key.keywords) || key.keywords.length === 0) {
        issues.push({ path: 'answerKey.keywords', message: 'Provide at least one weighted keyword or synonym group.' });
      }
    }
    return validResult(issues);
  },
  validateAnswer(ans, def) {
    const text = isPlainObject(ans) ? asNonEmptyString(ans.text) : null;
    if (!text) return validResult([{ path: 'text', message: 'Answer text is required.' }]);
    const words = countWords(text);
    if (isPlainObject(def) && isFiniteNumber(def.maxWords) && words > def.maxWords) {
      return validResult([{ path: 'text', message: `Response exceeds ${def.maxWords} words (got ${words}).` }]);
    }
    return validResult([]);
  },
  scoreAnswer(_def, key, ans, maxMarks, _neg, manualMarks) {
    const manual = applyManualOverride(manualMarks, maxMarks);
    if (manual) return manual;
    const text = isPlainObject(ans) ? asNonEmptyString(ans.text) : null;
    if (!text) return unattemptedScore(maxMarks);
    const { ratio, matched, missing, penaltyApplied } = scoreKeywordAnswer(text, key, maxMarks);
    const awarded = round2(maxMarks * ratio);
    return {
      attempted: true,
      isCorrect: ratio >= 0.999,
      marksAwarded: awarded,
      maxMarks: round2(maxMarks),
      ratio: round2(ratio),
      feedback: missing.length === 0 ? 'All required concepts detected.' : `Missing concepts: ${missing.join(', ')}.`,
      breakdown: { matched, missing, penaltyApplied, wordCount: countWords(text) },
    };
  },
  stripForStudent(def) {
    return {
      prompt: def.prompt ?? '',
      minWords: def.minWords ?? null,
      maxWords: def.maxWords ?? 150,
    };
  },
  toReviewView(def, key, ans, score) {
    return { definition: def, modelAnswer: key.modelAnswer ?? null, keywords: key.keywords, studentAnswer: ans, score };
  },
};

export const longAnswerSpec: ExtendedQuestionTypeSpec = {
  type: 'long_answer',
  label: 'Long Answer / Paragraph',
  shortLabel: 'Paragraph',
  category: 'written_visual',
  checklistIds: ['B2.02'],
  description: 'Structured essay/paragraph response graded manually against criterion rubric.',
  publishable: false,
  supportsPartialCredit: true,
  supportsNegativeMarks: false,
  supportsManualMarking: true,
  requiresExternalRuntime: false,
  answerSchemaSpec: {
    summary: 'Paragraph response text.',
    fields: [{ name: 'text', type: 'string', required: true, description: 'Full written response' }],
    exampleJson: { text: 'ACID properties guarantee Atomicity, Consistency, Isolation, and Durability...' },
  },
  sampleDefinition: {
    prompt: 'Explain ACID properties in relational databases with concrete transaction examples.',
    minWords: 40,
    maxWords: 500,
    rubricCriteria: [
      { id: 'c1', label: 'Atomicity & Consistency', maxPoints: 2 },
      { id: 'c2', label: 'Isolation & Durability', maxPoints: 2 },
      { id: 'c3', label: 'Concrete example', maxPoints: 1 },
    ],
  },
  sampleAnswerKey: { modelAnswer: 'Atomicity = all-or-nothing; Consistency = invariants; Isolation = concurrency; Durability = persistence.' },
  sampleStudentAnswer: { text: 'A bank transfer must be atomic so money is never lost, consistent with balance rules, isolated from concurrent reads, and durable after commit.' },
  validateDefinition(def) {
    const issues: ValidationIssue[] = [];
    if (!isPlainObject(def)) return validResult([{ path: 'definition', message: 'Definition must be an object.' }]);
    if (!asNonEmptyString(def.prompt)) issues.push({ path: 'definition.prompt', message: 'Prompt is required.' });
    if (def.maxWords !== undefined && (!isFiniteNumber(def.maxWords) || def.maxWords < 10 || def.maxWords > 10_000)) {
      issues.push({ path: 'definition.maxWords', message: 'maxWords must be between 10 and 10,000.' });
    }
    return validResult(issues);
  },
  validateAnswer(ans, def) {
    const text = isPlainObject(ans) ? asNonEmptyString(ans.text) : null;
    if (!text) return validResult([{ path: 'text', message: 'Paragraph text is required.' }]);
    if (isPlainObject(def) && isFiniteNumber(def.maxWords) && countWords(text) > def.maxWords) {
      return validResult([{ path: 'text', message: `Response exceeds maxWords (${def.maxWords}).` }]);
    }
    return validResult([]);
  },
  scoreAnswer(_def, _key, ans, maxMarks, _neg, manualMarks) {
    const manual = applyManualOverride(manualMarks, maxMarks);
    if (manual) return manual;
    const text = isPlainObject(ans) ? asNonEmptyString(ans.text) : null;
    if (!text) return unattemptedScore(maxMarks);
    return {
      attempted: true,
      isCorrect: null,
      marksAwarded: 0,
      maxMarks: round2(maxMarks),
      ratio: 0,
      pending: true,
      feedback: 'Queued for manual rubric grading.',
      breakdown: { wordCount: countWords(text), charCount: text.length },
    };
  },
  stripForStudent(def) {
    return {
      prompt: def.prompt ?? '',
      minWords: def.minWords ?? null,
      maxWords: def.maxWords ?? 1000,
    };
  },
  toReviewView(def, key, ans, score) {
    return { definition: def, modelAnswer: key.modelAnswer ?? null, studentAnswer: ans, score };
  },
};

export const mathsWorkingSpec: ExtendedQuestionTypeSpec = {
  type: 'maths_working',
  label: 'Maths Working (Step-by-Step)',
  shortLabel: 'Steps',
  category: 'written_visual',
  checklistIds: ['B2.03'],
  description: 'Step-by-step LaTeX/text derivation with per-step rubric and optional final-answer check.',
  publishable: false,
  supportsPartialCredit: true,
  supportsNegativeMarks: false,
  supportsManualMarking: true,
  requiresExternalRuntime: false,
  answerSchemaSpec: {
    summary: 'Ordered derivation steps plus final answer.',
    fields: [
      { name: 'steps', type: 'array', required: true, description: 'string[] of LaTeX/text working steps' },
      { name: 'finalAnswer', type: 'string', required: false, description: 'Final numeric or symbolic result' },
    ],
    exampleJson: { steps: ['2x + 4 = 10', '2x = 6', 'x = 3'], finalAnswer: '3' },
  },
  sampleDefinition: {
    prompt: 'Solve $2x + 4 = 10$. Show all intermediate steps.',
    stepRubric: [
      { label: 'Subtract 4 from both sides', points: 1 },
      { label: 'Divide by 2', points: 1 },
      { label: 'State final answer x = 3', points: 1 },
    ],
  },
  sampleAnswerKey: { finalAnswer: '3', numericAnswer: 3, tolerance: 0.001 },
  sampleStudentAnswer: { steps: ['2x + 4 = 10', '2x = 6', 'x = 3'], finalAnswer: '3' },
  validateDefinition(def) {
    const issues: ValidationIssue[] = [];
    if (!isPlainObject(def)) return validResult([{ path: 'definition', message: 'Definition must be an object.' }]);
    if (!asNonEmptyString(def.prompt)) issues.push({ path: 'definition.prompt', message: 'Prompt is required.' });
    return validResult(issues);
  },
  validateAnswer(ans) {
    if (!isPlainObject(ans) || !Array.isArray(ans.steps) || ans.steps.length === 0) {
      return validResult([{ path: 'steps', message: 'Provide at least one working step.' }]);
    }
    if (ans.steps.length > 50) return validResult([{ path: 'steps', message: 'Maximum 50 working steps.' }]);
    return validResult([]);
  },
  scoreAnswer(_def, key, ans, maxMarks, _neg, manualMarks) {
    const manual = applyManualOverride(manualMarks, maxMarks);
    if (manual) return manual;
    if (!isPlainObject(ans) || !Array.isArray(ans.steps) || ans.steps.filter(asNonEmptyString).length === 0) {
      return unattemptedScore(maxMarks);
    }
    let finalMatch: boolean | null = null;
    if (typeof ans.finalAnswer === 'string' && ans.finalAnswer.trim().length > 0) {
      if (isFiniteNumber(key.numericAnswer)) {
        const num = Number(ans.finalAnswer.trim());
        const tol = isFiniteNumber(key.tolerance) ? Math.max(0, key.tolerance) : 1e-6;
        finalMatch = Number.isFinite(num) && Math.abs(num - key.numericAnswer) <= tol + 1e-9;
      } else if (typeof key.finalAnswer === 'string') {
        finalMatch = normalizeSimpleText(ans.finalAnswer, false) === normalizeSimpleText(key.finalAnswer, false);
      }
    }
    return {
      attempted: true,
      isCorrect: null,
      marksAwarded: 0,
      maxMarks: round2(maxMarks),
      ratio: 0,
      pending: true,
      feedback:
        finalMatch === true
          ? 'Final answer matches; awaiting manual step-credit review.'
          : finalMatch === false
            ? 'Final answer differs; awaiting manual step-credit review.'
            : 'Working submitted; awaiting manual step-credit review.',
      breakdown: { stepCount: ans.steps.filter(asNonEmptyString).length, finalAnswerMatches: finalMatch },
    };
  },
  stripForStudent(def) {
    return { prompt: def.prompt ?? '', allowLatex: def.allowLatex !== false };
  },
  toReviewView(def, key, ans, score) {
    return { definition: def, expectedFinalAnswer: key.finalAnswer ?? null, studentAnswer: ans, score };
  },
};

export const diagramDrawingSpec: ExtendedQuestionTypeSpec = {
  type: 'diagram_drawing',
  label: 'Diagram Drawing (Vector SVG)',
  shortLabel: 'Diagram',
  category: 'written_visual',
  checklistIds: ['B2.07', 'B2.08'],
  description: 'Pure JSON vector stroke canvas (path/line/rect/circle/ellipse/text/arrow) — zero object storage or raw HTML.',
  publishable: false,
  supportsPartialCredit: true,
  supportsNegativeMarks: false,
  supportsManualMarking: true,
  requiresExternalRuntime: false,
  answerSchemaSpec: {
    summary: 'Sanitized array of vector primitives constrained to canvas viewBox.',
    fields: [
      { name: 'elements', type: 'array', required: true, description: 'Safe SVG primitive JSON descriptors' },
    ],
    exampleJson: {
      elements: [
        { type: 'rect', x: 40, y: 40, width: 120, height: 60, label: 'Client' },
        { type: 'arrow', x1: 160, y1: 70, x2: 260, y2: 70 },
        { type: 'rect', x: 260, y: 40, width: 120, height: 60, label: 'Server' },
      ],
    },
  },
  sampleDefinition: {
    prompt: 'Draw a simple client-server request/response diagram with two boxes and connecting arrows.',
    width: 600,
    height: 320,
    minElements: 2,
    maxElements: 100,
  },
  sampleAnswerKey: { rubric: '1 mark for Client/Server nodes, 1 mark for directed request arrow, 1 mark for response arrow.' },
  sampleStudentAnswer: {
    elements: [
      { type: 'rect', x: 60, y: 120, width: 120, height: 60, label: 'Client', stroke: '#1e293b' },
      { type: 'arrow', x1: 180, y1: 150, x2: 340, y2: 150, stroke: '#2563eb' },
      { type: 'rect', x: 340, y: 120, width: 120, height: 60, label: 'Server', stroke: '#1e293b' },
    ],
  },
  validateDefinition(def) {
    const issues: ValidationIssue[] = [];
    if (!isPlainObject(def)) return validResult([{ path: 'definition', message: 'Definition must be an object.' }]);
    if (!asNonEmptyString(def.prompt)) issues.push({ path: 'definition.prompt', message: 'Prompt is required.' });
    const w = def.width ?? 600;
    const h = def.height ?? 320;
    if (!isFiniteNumber(w) || w < 100 || w > 2000) issues.push({ path: 'definition.width', message: 'Width must be 100–2000.' });
    if (!isFiniteNumber(h) || h < 100 || h > 2000) issues.push({ path: 'definition.height', message: 'Height must be 100–2000.' });
    return validResult(issues);
  },
  validateAnswer(ans, def) {
    const issues: ValidationIssue[] = [];
    if (!isPlainObject(ans) || !Array.isArray(ans.elements)) {
      return validResult([{ path: 'elements', message: 'elements array of vector primitives is required.' }]);
    }
    const maxEl = isPlainObject(def) && isFiniteNumber(def.maxElements) ? Math.min(250, def.maxElements) : 200;
    if (ans.elements.length > maxEl) {
      issues.push({ path: 'elements', message: `Too many vector elements (max ${maxEl}).` });
    }
    ans.elements.forEach((el, i) => {
      if (!isPlainObject(el) || !ALLOWED_SVG_TYPES.has(String(el.type))) {
        issues.push({ path: `elements[${i}].type`, message: 'Unsupported vector primitive type.' });
        return;
      }
      if (el.stroke !== undefined && !SAFE_COLOR_RE.test(String(el.stroke))) {
        issues.push({ path: `elements[${i}].stroke`, message: 'Invalid stroke color.' });
      }
      if (el.fill !== undefined && el.fill !== 'none' && !SAFE_COLOR_RE.test(String(el.fill))) {
        issues.push({ path: `elements[${i}].fill`, message: 'Invalid fill color.' });
      }
      if (el.type === 'path' && (typeof el.d !== 'string' || !SVG_PATH_SAFE_RE.test(el.d) || el.d.length > 5000)) {
        issues.push({ path: `elements[${i}].d`, message: 'Path data contains disallowed characters or is too long.' });
      }
      if (el.label !== undefined && (typeof el.label !== 'string' || el.label.length > 120)) {
        issues.push({ path: `elements[${i}].label`, message: 'Element label must be <= 120 chars.' });
      }
    });
    return validResult(issues);
  },
  scoreAnswer(def, _key, ans, maxMarks, _neg, manualMarks) {
    const manual = applyManualOverride(manualMarks, maxMarks);
    if (manual) return manual;
    if (!isPlainObject(ans) || !Array.isArray(ans.elements) || ans.elements.length === 0) {
      return unattemptedScore(maxMarks);
    }
    const validation = this.validateAnswer(ans, def);
    if (!validation.valid) {
      return {
        attempted: true,
        isCorrect: false,
        marksAwarded: 0,
        maxMarks: round2(maxMarks),
        ratio: 0,
        feedback: validation.issues[0]?.message ?? 'Invalid diagram payload.',
      };
    }
    return {
      attempted: true,
      isCorrect: null,
      marksAwarded: 0,
      maxMarks: round2(maxMarks),
      ratio: 0,
      pending: true,
      feedback: `Vector diagram captured (${ans.elements.length} element(s)); awaiting manual rubric grading.`,
      breakdown: { elementCount: ans.elements.length },
    };
  },
  stripForStudent(def) {
    return {
      prompt: def.prompt ?? '',
      width: def.width ?? 600,
      height: def.height ?? 320,
      minElements: def.minElements ?? 1,
      maxElements: def.maxElements ?? 100,
      backgroundGrid: def.backgroundGrid !== false,
    };
  },
  toReviewView(def, key, ans, score) {
    return { definition: def, rubric: key.rubric ?? null, studentAnswer: ans, score };
  },
};
