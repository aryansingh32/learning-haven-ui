// Objective extended question types:
// yes_no, assertion_reason, matching, ordering, dropdown_blanks, one_word,
// matrix_grid, multi_blank_fib (plus canonical fib metadata projection helper).

import {
  applyManualOverride,
  asNonEmptyString,
  isFiniteNumber,
  isPlainObject,
  normalizeSimpleText,
  round2,
  safeNeg,
  unattemptedScore,
  validResult,
  type ExtendedQuestionTypeSpec,
  type ValidationIssue,
} from '../types';

const DEFAULT_ASSERTION_REASON_OPTIONS = [
  { id: 'a', text: 'Both Assertion (A) and Reason (R) are true, and R is the correct explanation of A.' },
  { id: 'b', text: 'Both Assertion (A) and Reason (R) are true, but R is NOT the correct explanation of A.' },
  { id: 'c', text: 'Assertion (A) is true, but Reason (R) is false.' },
  { id: 'd', text: 'Assertion (A) is false, but Reason (R) is true.' },
  { id: 'e', text: 'Both Assertion (A) and Reason (R) are false.' },
];

export const yesNoSpec: ExtendedQuestionTypeSpec = {
  type: 'yes_no',
  label: 'Yes / No',
  shortLabel: 'Y/N',
  category: 'objective',
  checklistIds: ['B1.01'],
  description: 'Binary Yes/No judgment with optional justification prompt.',
  publishable: false,
  supportsPartialCredit: false,
  supportsNegativeMarks: true,
  supportsManualMarking: true,
  requiresExternalRuntime: false,
  answerSchemaSpec: {
    summary: 'Select "yes" or "no" (optional justification text).',
    fields: [
      { name: 'value', type: 'string', required: true, description: '"yes" or "no"' },
      { name: 'justification', type: 'string', required: false, description: 'Optional student reasoning' },
    ],
    exampleJson: { value: 'yes' },
  },
  sampleDefinition: {
    prompt: 'Is binary search applicable to an unsorted linked list in O(log n) time?',
    yesLabel: 'Yes',
    noLabel: 'No',
    requireJustification: false,
  },
  sampleAnswerKey: { correct: 'no' },
  sampleStudentAnswer: { value: 'no' },
  validateDefinition(def, key) {
    const issues: ValidationIssue[] = [];
    if (!isPlainObject(def)) return validResult([{ path: 'definition', message: 'Definition must be an object.' }]);
    if (!asNonEmptyString(def.prompt)) issues.push({ path: 'definition.prompt', message: 'Prompt is required.' });
    if (key !== undefined) {
      if (!isPlainObject(key) || (key.correct !== 'yes' && key.correct !== 'no')) {
        issues.push({ path: 'answerKey.correct', message: 'Correct answer must be "yes" or "no".' });
      }
    }
    return validResult(issues);
  },
  validateAnswer(ans) {
    if (!isPlainObject(ans) || (ans.value !== 'yes' && ans.value !== 'no')) {
      return validResult([{ path: 'value', message: 'Answer value must be "yes" or "no".' }]);
    }
    return validResult([]);
  },
  scoreAnswer(_def, key, ans, maxMarks, negativeMarks, manualMarks) {
    const manual = applyManualOverride(manualMarks, maxMarks);
    if (manual) return manual;
    if (!isPlainObject(ans) || (ans.value !== 'yes' && ans.value !== 'no')) return unattemptedScore(maxMarks);
    const ok = ans.value === key.correct;
    return {
      attempted: true,
      isCorrect: ok,
      marksAwarded: ok ? round2(maxMarks) : safeNeg(negativeMarks),
      maxMarks: round2(maxMarks),
      ratio: ok ? 1 : 0,
    };
  },
  stripForStudent(def) {
    return {
      prompt: def.prompt ?? '',
      yesLabel: def.yesLabel ?? 'Yes',
      noLabel: def.noLabel ?? 'No',
      requireJustification: Boolean(def.requireJustification),
    };
  },
  toReviewView(def, key, ans, score) {
    return { definition: def, correctAnswer: key.correct, studentAnswer: ans, score };
  },
};

export const assertionReasonSpec: ExtendedQuestionTypeSpec = {
  type: 'assertion_reason',
  label: 'Assertion & Reason',
  shortLabel: 'A/R',
  category: 'objective',
  checklistIds: ['B1.02'],
  description: 'Evaluate whether Assertion (A) and Reason (R) are true and whether R explains A.',
  publishable: false,
  supportsPartialCredit: false,
  supportsNegativeMarks: true,
  supportsManualMarking: true,
  requiresExternalRuntime: false,
  answerSchemaSpec: {
    summary: 'Select one option id ("a"–"e") matching the Assertion/Reason relationship.',
    fields: [{ name: 'selectedOptionId', type: 'string', required: true, description: 'Option id such as "a".."e"' }],
    exampleJson: { selectedOptionId: 'a' },
  },
  sampleDefinition: {
    assertion: 'A stack follows Last-In First-Out (LIFO) order.',
    reason: 'Push and pop operations both happen at the top of the stack.',
    options: DEFAULT_ASSERTION_REASON_OPTIONS,
  },
  sampleAnswerKey: { correctOptionId: 'a' },
  sampleStudentAnswer: { selectedOptionId: 'a' },
  validateDefinition(def, key) {
    const issues: ValidationIssue[] = [];
    if (!isPlainObject(def)) return validResult([{ path: 'definition', message: 'Definition must be an object.' }]);
    if (!asNonEmptyString(def.assertion)) issues.push({ path: 'definition.assertion', message: 'Assertion (A) is required.' });
    if (!asNonEmptyString(def.reason)) issues.push({ path: 'definition.reason', message: 'Reason (R) is required.' });
    const opts = Array.isArray(def.options) ? def.options : DEFAULT_ASSERTION_REASON_OPTIONS;
    const ids = new Set<string>();
    if (opts.length < 2 || opts.length > 6) {
      issues.push({ path: 'definition.options', message: 'Provide between 2 and 6 relationship options.' });
    }
    opts.forEach((o, i) => {
      if (!isPlainObject(o) || !asNonEmptyString(o.id) || !asNonEmptyString(o.text)) {
        issues.push({ path: `definition.options[${i}]`, message: 'Each option needs id and text.' });
      } else {
        ids.add(String(o.id));
      }
    });
    if (key !== undefined) {
      if (!isPlainObject(key) || !asNonEmptyString(key.correctOptionId) || !ids.has(String(key.correctOptionId))) {
        issues.push({ path: 'answerKey.correctOptionId', message: 'correctOptionId must match one of the options.' });
      }
    }
    return validResult(issues);
  },
  validateAnswer(ans, def) {
    if (!isPlainObject(ans) || !asNonEmptyString(ans.selectedOptionId)) {
      return validResult([{ path: 'selectedOptionId', message: 'Select one option id.' }]);
    }
    if (isPlainObject(def) && Array.isArray(def.options)) {
      const validIds = new Set(def.options.filter(isPlainObject).map((o) => String(o.id)));
      if (!validIds.has(String(ans.selectedOptionId))) {
        return validResult([{ path: 'selectedOptionId', message: 'Selected option does not exist.' }]);
      }
    }
    return validResult([]);
  },
  scoreAnswer(_def, key, ans, maxMarks, negativeMarks, manualMarks) {
    const manual = applyManualOverride(manualMarks, maxMarks);
    if (manual) return manual;
    if (!isPlainObject(ans) || !asNonEmptyString(ans.selectedOptionId)) return unattemptedScore(maxMarks);
    const ok = String(ans.selectedOptionId) === String(key.correctOptionId);
    return {
      attempted: true,
      isCorrect: ok,
      marksAwarded: ok ? round2(maxMarks) : safeNeg(negativeMarks),
      maxMarks: round2(maxMarks),
      ratio: ok ? 1 : 0,
    };
  },
  stripForStudent(def) {
    return {
      assertion: def.assertion ?? '',
      reason: def.reason ?? '',
      options: Array.isArray(def.options) ? def.options : DEFAULT_ASSERTION_REASON_OPTIONS,
    };
  },
  toReviewView(def, key, ans, score) {
    return { definition: def, correctOptionId: key.correctOptionId, studentAnswer: ans, score };
  },
};

export const matchingSpec: ExtendedQuestionTypeSpec = {
  type: 'matching',
  label: 'Match the Following',
  shortLabel: 'Match',
  category: 'objective',
  checklistIds: ['B1.03'],
  description: 'Pair left-column prompts with right-column targets with optional partial credit.',
  publishable: false,
  supportsPartialCredit: true,
  supportsNegativeMarks: true,
  supportsManualMarking: true,
  requiresExternalRuntime: false,
  answerSchemaSpec: {
    summary: 'Object mapping each left item id to a right item id.',
    fields: [{ name: 'pairs', type: 'object', required: true, description: 'Record<leftId, rightId>' }],
    exampleJson: { pairs: { l1: 'r1', l2: 'r2', l3: 'r3' } },
  },
  sampleDefinition: {
    prompt: 'Match each data structure with its typical lookup complexity.',
    left: [
      { id: 'l1', text: 'Hash table (average)' },
      { id: 'l2', text: 'Balanced BST' },
      { id: 'l3', text: 'Linked list' },
    ],
    right: [
      { id: 'r1', text: 'O(1)' },
      { id: 'r2', text: 'O(log n)' },
      { id: 'r3', text: 'O(n)' },
    ],
    partialCredit: true,
  },
  sampleAnswerKey: { pairs: { l1: 'r1', l2: 'r2', l3: 'r3' } },
  sampleStudentAnswer: { pairs: { l1: 'r1', l2: 'r2', l3: 'r3' } },
  validateDefinition(def, key) {
    const issues: ValidationIssue[] = [];
    if (!isPlainObject(def)) return validResult([{ path: 'definition', message: 'Definition must be an object.' }]);
    const left = Array.isArray(def.left) ? def.left : [];
    const right = Array.isArray(def.right) ? def.right : [];
    if (left.length < 2 || left.length > 20) issues.push({ path: 'definition.left', message: 'Provide 2 to 20 left items.' });
    if (right.length < 2 || right.length > 20) issues.push({ path: 'definition.right', message: 'Provide 2 to 20 right items.' });
    const leftIds = new Set(left.filter(isPlainObject).map((x) => asNonEmptyString(x.id)).filter(Boolean) as string[]);
    const rightIds = new Set(right.filter(isPlainObject).map((x) => asNonEmptyString(x.id)).filter(Boolean) as string[]);
    if (leftIds.size !== left.length) issues.push({ path: 'definition.left', message: 'Left items must have unique non-empty ids.' });
    if (rightIds.size !== right.length) issues.push({ path: 'definition.right', message: 'Right items must have unique non-empty ids.' });
    if (key !== undefined) {
      if (!isPlainObject(key) || !isPlainObject(key.pairs)) {
        issues.push({ path: 'answerKey.pairs', message: 'pairs object mapping leftId -> rightId is required.' });
      } else {
        for (const lid of leftIds) {
          const rid = asNonEmptyString(key.pairs[lid]);
          if (!rid || !rightIds.has(rid)) {
            issues.push({ path: `answerKey.pairs.${lid}`, message: `Left item "${lid}" must map to a valid right id.` });
          }
        }
      }
    }
    return validResult(issues);
  },
  validateAnswer(ans) {
    if (!isPlainObject(ans) || !isPlainObject(ans.pairs)) {
      return validResult([{ path: 'pairs', message: 'Answer must contain a pairs object.' }]);
    }
    return validResult([]);
  },
  scoreAnswer(def, key, ans, maxMarks, negativeMarks, manualMarks) {
    const manual = applyManualOverride(manualMarks, maxMarks);
    if (manual) return manual;
    if (!isPlainObject(ans) || !isPlainObject(ans.pairs) || Object.keys(ans.pairs).length === 0) {
      return unattemptedScore(maxMarks);
    }
    const expected = isPlainObject(key.pairs) ? key.pairs : {};
    const keys = Object.keys(expected);
    if (keys.length === 0) return unattemptedScore(maxMarks);
    let matched = 0;
    for (const k of keys) {
      if (String(ans.pairs[k] ?? '') === String(expected[k])) matched++;
    }
    const ratio = matched / keys.length;
    const partial = def.partialCredit !== false;
    const isCorrect = matched === keys.length;
    const marksAwarded = isCorrect
      ? round2(maxMarks)
      : partial
        ? round2(maxMarks * ratio)
        : safeNeg(negativeMarks);
    return {
      attempted: true,
      isCorrect,
      marksAwarded,
      maxMarks: round2(maxMarks),
      ratio: round2(ratio),
      breakdown: { matched, total: keys.length },
    };
  },
  stripForStudent(def) {
    return {
      prompt: def.prompt ?? '',
      left: Array.isArray(def.left) ? def.left : [],
      right: Array.isArray(def.right) ? def.right : [],
      allowManyToOne: Boolean(def.allowManyToOne),
    };
  },
  toReviewView(def, key, ans, score) {
    return { definition: def, correctPairs: key.pairs, studentAnswer: ans, score };
  },
};

export const orderingSpec: ExtendedQuestionTypeSpec = {
  type: 'ordering',
  label: 'Ordering / Sequence',
  shortLabel: 'Order',
  category: 'objective',
  checklistIds: ['B1.04'],
  description: 'Arrange items in the correct chronological, logical, or algorithmic order.',
  publishable: false,
  supportsPartialCredit: true,
  supportsNegativeMarks: true,
  supportsManualMarking: true,
  requiresExternalRuntime: false,
  answerSchemaSpec: {
    summary: 'Ordered array of item ids.',
    fields: [{ name: 'order', type: 'array', required: true, description: 'string[] of item ids in sequence' }],
    exampleJson: { order: ['s1', 's2', 's3', 's4'] },
  },
  sampleDefinition: {
    prompt: 'Order the OSI model layers from physical (1) to network (3).',
    items: [
      { id: 's1', text: 'Physical Layer' },
      { id: 's2', text: 'Data Link Layer' },
      { id: 's3', text: 'Network Layer' },
    ],
    scoringMode: 'pairwise',
  },
  sampleAnswerKey: { order: ['s1', 's2', 's3'] },
  sampleStudentAnswer: { order: ['s1', 's2', 's3'] },
  validateDefinition(def, key) {
    const issues: ValidationIssue[] = [];
    if (!isPlainObject(def)) return validResult([{ path: 'definition', message: 'Definition must be an object.' }]);
    const items = Array.isArray(def.items) ? def.items : [];
    if (items.length < 2 || items.length > 25) issues.push({ path: 'definition.items', message: 'Provide 2 to 25 items.' });
    const ids = new Set(items.filter(isPlainObject).map((x) => asNonEmptyString(x.id)).filter(Boolean) as string[]);
    if (ids.size !== items.length) issues.push({ path: 'definition.items', message: 'Items must have unique non-empty ids.' });
    if (key !== undefined) {
      const ord = isPlainObject(key) && Array.isArray(key.order) ? key.order.map(String) : [];
      if (ord.length !== ids.size || new Set(ord).size !== ids.size || !ord.every((id) => ids.has(id))) {
        issues.push({ path: 'answerKey.order', message: 'order must be a permutation of all item ids.' });
      }
    }
    return validResult(issues);
  },
  validateAnswer(ans) {
    if (!isPlainObject(ans) || !Array.isArray(ans.order) || ans.order.length === 0) {
      return validResult([{ path: 'order', message: 'Answer order must be a non-empty array of ids.' }]);
    }
    return validResult([]);
  },
  scoreAnswer(def, key, ans, maxMarks, negativeMarks, manualMarks) {
    const manual = applyManualOverride(manualMarks, maxMarks);
    if (manual) return manual;
    if (!isPlainObject(ans) || !Array.isArray(ans.order) || ans.order.length === 0) return unattemptedScore(maxMarks);
    const expected = Array.isArray(key.order) ? key.order.map(String) : [];
    const given = [...new Set(ans.order.map(String))];
    if (expected.length < 2) return unattemptedScore(maxMarks);

    const exact = expected.length === given.length && expected.every((v, i) => v === given[i]);
    if (exact) {
      return { attempted: true, isCorrect: true, marksAwarded: round2(maxMarks), maxMarks: round2(maxMarks), ratio: 1 };
    }

    const mode = def.scoringMode === 'exact' ? 'exact' : def.scoringMode === 'positional' ? 'positional' : 'pairwise';
    if (mode === 'exact') {
      return { attempted: true, isCorrect: false, marksAwarded: safeNeg(negativeMarks), maxMarks: round2(maxMarks), ratio: 0 };
    }
    if (mode === 'positional') {
      let ok = 0;
      for (let i = 0; i < expected.length; i++) if (given[i] === expected[i]) ok++;
      const ratio = ok / expected.length;
      return {
        attempted: true,
        isCorrect: false,
        marksAwarded: round2(maxMarks * ratio),
        maxMarks: round2(maxMarks),
        ratio: round2(ratio),
        breakdown: { positionalMatches: ok, total: expected.length },
      };
    }
    // Pairwise concordance ratio (Kendall tau-style positive pairs only)
    const posMap = new Map(given.map((id, i) => [id, i]));
    let concordant = 0;
    let totalPairs = 0;
    for (let i = 0; i < expected.length; i++) {
      for (let j = i + 1; j < expected.length; j++) {
        totalPairs++;
        const pi = posMap.get(expected[i]);
        const pj = posMap.get(expected[j]);
        if (pi !== undefined && pj !== undefined && pi < pj) concordant++;
      }
    }
    const ratio = totalPairs > 0 ? concordant / totalPairs : 0;
    return {
      attempted: true,
      isCorrect: false,
      marksAwarded: round2(maxMarks * ratio),
      maxMarks: round2(maxMarks),
      ratio: round2(ratio),
      breakdown: { concordantPairs: concordant, totalPairs },
    };
  },
  stripForStudent(def) {
    return {
      prompt: def.prompt ?? '',
      items: Array.isArray(def.items) ? def.items : [],
      scoringMode: def.scoringMode ?? 'pairwise',
    };
  },
  toReviewView(def, key, ans, score) {
    return { definition: def, correctOrder: key.order, studentAnswer: ans, score };
  },
};

export const dropdownBlanksSpec: ExtendedQuestionTypeSpec = {
  type: 'dropdown_blanks',
  label: 'Dropdown Blanks (Cloze)',
  shortLabel: 'Cloze',
  category: 'objective',
  checklistIds: ['B1.05'],
  description: 'Passage containing inline {{blank_id}} dropdown selectors with partial credit.',
  publishable: false,
  supportsPartialCredit: true,
  supportsNegativeMarks: true,
  supportsManualMarking: true,
  requiresExternalRuntime: false,
  answerSchemaSpec: {
    summary: 'Map of blank id to chosen option text/id.',
    fields: [{ name: 'selections', type: 'object', required: true, description: 'Record<blankId, optionValue>' }],
    exampleJson: { selections: { b1: 'HTTP', b2: '443' } },
  },
  sampleDefinition: {
    template: 'Secure web traffic uses {{b1}} over default TCP port {{b2}}.',
    blanks: [
      { id: 'b1', options: ['HTTP', 'HTTPS', 'FTP'] },
      { id: 'b2', options: ['80', '22', '443'] },
    ],
    partialCredit: true,
  },
  sampleAnswerKey: { answers: { b1: 'HTTPS', b2: '443' } },
  sampleStudentAnswer: { selections: { b1: 'HTTPS', b2: '443' } },
  validateDefinition(def, key) {
    const issues: ValidationIssue[] = [];
    if (!isPlainObject(def)) return validResult([{ path: 'definition', message: 'Definition must be an object.' }]);
    const tpl = asNonEmptyString(def.template);
    if (!tpl) issues.push({ path: 'definition.template', message: 'Passage template is required.' });
    const blanks = Array.isArray(def.blanks) ? def.blanks : [];
    if (blanks.length === 0 || blanks.length > 20) {
      issues.push({ path: 'definition.blanks', message: 'Provide 1 to 20 blanks.' });
    }
    const blankMap = new Map<string, Set<string>>();
    blanks.forEach((b, i) => {
      if (!isPlainObject(b) || !asNonEmptyString(b.id) || !Array.isArray(b.options) || b.options.length < 2) {
        issues.push({ path: `definition.blanks[${i}]`, message: 'Each blank needs an id and >= 2 options.' });
      } else {
        const id = String(b.id);
        blankMap.set(id, new Set(b.options.map(String)));
        if (tpl && !tpl.includes(`{{${id}}}`)) {
          issues.push({ path: `definition.blanks[${i}].id`, message: `Placeholder {{${id}}} not found in template.` });
        }
      }
    });
    if (key !== undefined) {
      if (!isPlainObject(key) || !isPlainObject(key.answers)) {
        issues.push({ path: 'answerKey.answers', message: 'answers map is required.' });
      } else {
        for (const [id, opts] of blankMap) {
          const expected = String(key.answers[id] ?? '');
          if (!opts.has(expected)) {
            issues.push({ path: `answerKey.answers.${id}`, message: `Expected value for "${id}" must be one of its options.` });
          }
        }
      }
    }
    return validResult(issues);
  },
  validateAnswer(ans) {
    if (!isPlainObject(ans) || !isPlainObject(ans.selections)) {
      return validResult([{ path: 'selections', message: 'Answer must contain selections object.' }]);
    }
    return validResult([]);
  },
  scoreAnswer(def, key, ans, maxMarks, negativeMarks, manualMarks) {
    const manual = applyManualOverride(manualMarks, maxMarks);
    if (manual) return manual;
    if (!isPlainObject(ans) || !isPlainObject(ans.selections) || Object.keys(ans.selections).length === 0) {
      return unattemptedScore(maxMarks);
    }
    const expected = isPlainObject(key.answers) ? key.answers : {};
    const ids = Object.keys(expected);
    if (ids.length === 0) return unattemptedScore(maxMarks);
    let correct = 0;
    for (const id of ids) {
      if (String(ans.selections[id] ?? '') === String(expected[id])) correct++;
    }
    const ratio = correct / ids.length;
    const isCorrect = correct === ids.length;
    const partial = def.partialCredit !== false;
    return {
      attempted: true,
      isCorrect,
      marksAwarded: isCorrect ? round2(maxMarks) : partial ? round2(maxMarks * ratio) : safeNeg(negativeMarks),
      maxMarks: round2(maxMarks),
      ratio: round2(ratio),
      breakdown: { correct, total: ids.length },
    };
  },
  stripForStudent(def) {
    return {
      template: def.template ?? '',
      blanks: Array.isArray(def.blanks) ? def.blanks : [],
    };
  },
  toReviewView(def, key, ans, score) {
    return { definition: def, correctAnswers: key.answers, studentAnswer: ans, score };
  },
};

export const oneWordSpec: ExtendedQuestionTypeSpec = {
  type: 'one_word',
  label: 'One-Word Answer',
  shortLabel: '1-Word',
  category: 'objective',
  checklistIds: ['B1.06'],
  description: 'Strict single-word or token response with synonym list and optional case sensitivity.',
  publishable: false,
  supportsPartialCredit: false,
  supportsNegativeMarks: true,
  supportsManualMarking: true,
  requiresExternalRuntime: false,
  answerSchemaSpec: {
    summary: 'Single word text response.',
    fields: [{ name: 'word', type: 'string', required: true, description: 'Single word answer' }],
    exampleJson: { word: 'Recursion' },
  },
  sampleDefinition: {
    prompt: 'Name the technique where a function calls itself.',
    caseSensitive: false,
    strictSingleWord: true,
  },
  sampleAnswerKey: { accepted: ['recursion'] },
  sampleStudentAnswer: { word: 'Recursion' },
  validateDefinition(def, key) {
    const issues: ValidationIssue[] = [];
    if (!isPlainObject(def)) return validResult([{ path: 'definition', message: 'Definition must be an object.' }]);
    if (!asNonEmptyString(def.prompt)) issues.push({ path: 'definition.prompt', message: 'Prompt is required.' });
    if (key !== undefined) {
      const accepted = isPlainObject(key) && Array.isArray(key.accepted) ? key.accepted : [];
      if (accepted.length === 0 || accepted.some((w) => !asNonEmptyString(w))) {
        issues.push({ path: 'answerKey.accepted', message: 'Provide at least one accepted non-empty answer.' });
      }
    }
    return validResult(issues);
  },
  validateAnswer(ans, def) {
    if (!isPlainObject(ans) || !asNonEmptyString(ans.word)) {
      return validResult([{ path: 'word', message: 'Provide a non-empty word.' }]);
    }
    const word = String(ans.word).trim();
    const strict = isPlainObject(def) ? def.strictSingleWord !== false : true;
    if (strict && /\s/.test(word)) {
      return validResult([{ path: 'word', message: 'Enter exactly one word (no spaces).' }]);
    }
    return validResult([]);
  },
  scoreAnswer(def, key, ans, maxMarks, negativeMarks, manualMarks) {
    const manual = applyManualOverride(manualMarks, maxMarks);
    if (manual) return manual;
    const raw = isPlainObject(ans) ? asNonEmptyString(ans.word) : null;
    if (!raw) return unattemptedScore(maxMarks);
    const strict = def.strictSingleWord !== false;
    if (strict && /\s/.test(raw)) {
      return {
        attempted: true,
        isCorrect: false,
        marksAwarded: safeNeg(negativeMarks),
        maxMarks: round2(maxMarks),
        ratio: 0,
        feedback: 'Answer must be a single word.',
      };
    }
    const cs = Boolean(def.caseSensitive);
    const stripHyphens = Boolean(def.ignoreHyphens);
    const norm = (s: string) => {
      const base = normalizeSimpleText(s, cs);
      return stripHyphens ? base.replace(/[-_]/g, '') : base;
    };
    const given = norm(raw);
    const accepted = Array.isArray(key.accepted) ? key.accepted.map(String) : [];
    const ok = accepted.some((a) => norm(a) === given);
    return {
      attempted: true,
      isCorrect: ok,
      marksAwarded: ok ? round2(maxMarks) : safeNeg(negativeMarks),
      maxMarks: round2(maxMarks),
      ratio: ok ? 1 : 0,
    };
  },
  stripForStudent(def) {
    return {
      prompt: def.prompt ?? '',
      caseSensitive: Boolean(def.caseSensitive),
      strictSingleWord: def.strictSingleWord !== false,
    };
  },
  toReviewView(def, key, ans, score) {
    return { definition: def, accepted: key.accepted, studentAnswer: ans, score };
  },
};

export const matrixGridSpec: ExtendedQuestionTypeSpec = {
  type: 'matrix_grid',
  label: 'Matrix / Grid Choice',
  shortLabel: 'Grid',
  category: 'objective',
  checklistIds: ['B1.07', 'B1.08'],
  description: 'Row × column selection grid supporting single-choice or multi-select per row.',
  publishable: false,
  supportsPartialCredit: true,
  supportsNegativeMarks: true,
  supportsManualMarking: true,
  requiresExternalRuntime: false,
  answerSchemaSpec: {
    summary: 'Map of row id to selected column id(s).',
    fields: [{ name: 'selections', type: 'object', required: true, description: 'Record<rowId, string[]>' }],
    exampleJson: { selections: { r1: ['c1'], r2: ['c2'] } },
  },
  sampleDefinition: {
    prompt: 'Classify each protocol by transport layer.',
    rows: [
      { id: 'r1', text: 'HTTP/1.1' },
      { id: 'r2', text: 'DNS (standard query)' },
    ],
    columns: [
      { id: 'c1', text: 'TCP' },
      { id: 'c2', text: 'UDP' },
    ],
    multiPerRow: false,
    partialCredit: true,
  },
  sampleAnswerKey: { matrix: { r1: ['c1'], r2: ['c2'] } },
  sampleStudentAnswer: { selections: { r1: ['c1'], r2: ['c2'] } },
  validateDefinition(def, key) {
    const issues: ValidationIssue[] = [];
    if (!isPlainObject(def)) return validResult([{ path: 'definition', message: 'Definition must be an object.' }]);
    const rows = Array.isArray(def.rows) ? def.rows : [];
    const cols = Array.isArray(def.columns) ? def.columns : [];
    if (rows.length < 1 || rows.length > 20) issues.push({ path: 'definition.rows', message: 'Provide 1 to 20 rows.' });
    if (cols.length < 2 || cols.length > 15) issues.push({ path: 'definition.columns', message: 'Provide 2 to 15 columns.' });
    const rowIds = new Set(rows.filter(isPlainObject).map((r) => asNonEmptyString(r.id)).filter(Boolean) as string[]);
    const colIds = new Set(cols.filter(isPlainObject).map((c) => asNonEmptyString(c.id)).filter(Boolean) as string[]);
    if (key !== undefined) {
      if (!isPlainObject(key) || !isPlainObject(key.matrix)) {
        issues.push({ path: 'answerKey.matrix', message: 'matrix map rowId -> colIds[] is required.' });
      } else {
        for (const rid of rowIds) {
          const vals = key.matrix[rid];
          if (!Array.isArray(vals) || vals.length === 0 || vals.some((c) => !colIds.has(String(c)))) {
            issues.push({ path: `answerKey.matrix.${rid}`, message: `Row "${rid}" needs valid column id(s).` });
          }
          if (!def.multiPerRow && Array.isArray(vals) && vals.length > 1) {
            issues.push({ path: `answerKey.matrix.${rid}`, message: `Row "${rid}" allows only 1 selection when multiPerRow is false.` });
          }
        }
      }
    }
    return validResult(issues);
  },
  validateAnswer(ans) {
    if (!isPlainObject(ans) || !isPlainObject(ans.selections)) {
      return validResult([{ path: 'selections', message: 'selections object is required.' }]);
    }
    return validResult([]);
  },
  scoreAnswer(def, key, ans, maxMarks, negativeMarks, manualMarks) {
    const manual = applyManualOverride(manualMarks, maxMarks);
    if (manual) return manual;
    if (!isPlainObject(ans) || !isPlainObject(ans.selections) || Object.keys(ans.selections).length === 0) {
      return unattemptedScore(maxMarks);
    }
    const expected = isPlainObject(key.matrix) ? key.matrix : {};
    const rowIds = Object.keys(expected);
    if (rowIds.length === 0) return unattemptedScore(maxMarks);
    let okRows = 0;
    for (const rid of rowIds) {
      const exp = [...new Set((Array.isArray(expected[rid]) ? expected[rid] : [expected[rid]]).map(String))].sort();
      const gotRaw = ans.selections[rid];
      const got = [...new Set((Array.isArray(gotRaw) ? gotRaw : gotRaw ? [gotRaw] : []).map(String))].sort();
      if (exp.length === got.length && exp.every((v, i) => v === got[i])) okRows++;
    }
    const ratio = okRows / rowIds.length;
    const isCorrect = okRows === rowIds.length;
    const partial = def.partialCredit !== false;
    return {
      attempted: true,
      isCorrect,
      marksAwarded: isCorrect ? round2(maxMarks) : partial ? round2(maxMarks * ratio) : safeNeg(negativeMarks),
      maxMarks: round2(maxMarks),
      ratio: round2(ratio),
      breakdown: { correctRows: okRows, totalRows: rowIds.length },
    };
  },
  stripForStudent(def) {
    return {
      prompt: def.prompt ?? '',
      rows: Array.isArray(def.rows) ? def.rows : [],
      columns: Array.isArray(def.columns) ? def.columns : [],
      multiPerRow: Boolean(def.multiPerRow),
    };
  },
  toReviewView(def, key, ans, score) {
    return { definition: def, correctMatrix: key.matrix, studentAnswer: ans, score };
  },
};

export const multiBlankFibSpec: ExtendedQuestionTypeSpec = {
  type: 'multi_blank_fib',
  label: 'Multi-Blank Fill-in-the-Blank',
  shortLabel: 'Multi-FIB',
  category: 'objective',
  checklistIds: ['B1.09', 'B1.10', 'B1.11', 'B1.12'],
  description: 'Inline multi-blank FIB metadata helper supporting text synonyms, case sensitivity, and numeric tolerance per blank.',
  publishable: false,
  supportsPartialCredit: true,
  supportsNegativeMarks: true,
  supportsManualMarking: true,
  requiresExternalRuntime: false,
  answerSchemaSpec: {
    summary: 'Map of blank id to typed string value.',
    fields: [{ name: 'blanks', type: 'object', required: true, description: 'Record<blankId, string>' }],
    exampleJson: { blanks: { b1: 'O(n log n)', b2: 'stable' } },
  },
  sampleDefinition: {
    template: 'Merge sort has worst-case time complexity {{b1}} and is a {{b2}} sorting algorithm.',
    blanks: [
      { id: 'b1', mode: 'text', caseSensitive: false },
      { id: 'b2', mode: 'text', caseSensitive: false },
    ],
    partialCredit: true,
  },
  sampleAnswerKey: {
    blanks: {
      b1: { accepted: ['O(n log n)', 'n log n'] },
      b2: { accepted: ['stable'] },
    },
  },
  sampleStudentAnswer: { blanks: { b1: 'o(n log n)', b2: 'stable' } },
  validateDefinition(def, key) {
    const issues: ValidationIssue[] = [];
    if (!isPlainObject(def)) return validResult([{ path: 'definition', message: 'Definition must be an object.' }]);
    const tpl = asNonEmptyString(def.template);
    if (!tpl) issues.push({ path: 'definition.template', message: 'Template is required.' });
    const blanks = Array.isArray(def.blanks) ? def.blanks : [];
    if (blanks.length === 0 || blanks.length > 20) {
      issues.push({ path: 'definition.blanks', message: 'Provide 1 to 20 blanks.' });
    }
    const ids: string[] = [];
    blanks.forEach((b, i) => {
      if (!isPlainObject(b) || !asNonEmptyString(b.id)) {
        issues.push({ path: `definition.blanks[${i}]`, message: 'Each blank needs an id.' });
      } else {
        const id = String(b.id);
        ids.push(id);
        if (tpl && !tpl.includes(`{{${id}}}`)) {
          issues.push({ path: `definition.blanks[${i}].id`, message: `Placeholder {{${id}}} missing in template.` });
        }
      }
    });
    if (key !== undefined) {
      if (!isPlainObject(key) || !isPlainObject(key.blanks)) {
        issues.push({ path: 'answerKey.blanks', message: 'answerKey.blanks object is required.' });
      } else {
        for (const id of ids) {
          const entry = key.blanks[id];
          if (!isPlainObject(entry)) {
            issues.push({ path: `answerKey.blanks.${id}`, message: `Missing key spec for blank "${id}".` });
          } else {
            const hasText = Array.isArray(entry.accepted) && entry.accepted.length > 0;
            const hasNum = isFiniteNumber(entry.numericAnswer);
            if (!hasText && !hasNum) {
              issues.push({ path: `answerKey.blanks.${id}`, message: `Blank "${id}" needs accepted[] or numericAnswer.` });
            }
          }
        }
      }
    }
    return validResult(issues);
  },
  validateAnswer(ans) {
    if (!isPlainObject(ans) || !isPlainObject(ans.blanks)) {
      return validResult([{ path: 'blanks', message: 'blanks object is required.' }]);
    }
    return validResult([]);
  },
  scoreAnswer(def, key, ans, maxMarks, negativeMarks, manualMarks) {
    const manual = applyManualOverride(manualMarks, maxMarks);
    if (manual) return manual;
    if (!isPlainObject(ans) || !isPlainObject(ans.blanks) || Object.keys(ans.blanks).length === 0) {
      return unattemptedScore(maxMarks);
    }
    const defs = Array.isArray(def.blanks) ? def.blanks.filter(isPlainObject) : [];
    const expectedMap = isPlainObject(key.blanks) ? key.blanks : {};
    const ids = defs.length > 0 ? defs.map((d) => String(d.id)) : Object.keys(expectedMap);
    if (ids.length === 0) return unattemptedScore(maxMarks);
    let matched = 0;
    const perBlank: Record<string, boolean> = {};
    for (const id of ids) {
      const defEntry = defs.find((d) => String(d.id) === id);
      const keyEntry = isPlainObject(expectedMap[id]) ? expectedMap[id] : {};
      const givenRaw = String(ans.blanks[id] ?? '');
      let ok = false;
      if (isFiniteNumber(keyEntry.numericAnswer)) {
        const val = Number(givenRaw.trim());
        const tol = isFiniteNumber(keyEntry.tolerance) && keyEntry.tolerance >= 0 ? keyEntry.tolerance : 0;
        ok = Number.isFinite(val) && Math.abs(val - keyEntry.numericAnswer) <= tol + 1e-9;
      } else {
        const cs = Boolean(defEntry?.caseSensitive ?? keyEntry.caseSensitive);
        const norm = normalizeSimpleText(givenRaw, cs);
        const accepted = Array.isArray(keyEntry.accepted) ? keyEntry.accepted.map(String) : [];
        ok = norm.length > 0 && accepted.some((a) => normalizeSimpleText(a, cs) === norm);
      }
      perBlank[id] = ok;
      if (ok) matched++;
    }
    const ratio = matched / ids.length;
    const isCorrect = matched === ids.length;
    const partial = def.partialCredit !== false;
    return {
      attempted: true,
      isCorrect,
      marksAwarded: isCorrect ? round2(maxMarks) : partial ? round2(maxMarks * ratio) : safeNeg(negativeMarks),
      maxMarks: round2(maxMarks),
      ratio: round2(ratio),
      breakdown: { matched, total: ids.length, perBlank },
    };
  },
  stripForStudent(def) {
    return {
      template: def.template ?? '',
      blanks: Array.isArray(def.blanks) ? def.blanks : [],
    };
  },
  toReviewView(def, key, ans, score) {
    return { definition: def, blanksKey: key.blanks, studentAnswer: ans, score };
  },
};

/** Helper to project a 1-blank multi_blank_fib definition into legacy canonical `fib` metadata. */
export function toCanonicalFibMetadata(
  answerKey: Record<string, unknown>
): { convertible: boolean; text_answers: string[]; reason?: string } {
  const blanks = isPlainObject(answerKey.blanks) ? answerKey.blanks : {};
  const keys = Object.keys(blanks);
  if (keys.length !== 1) {
    return { convertible: false, text_answers: [], reason: 'Only single-blank FIB maps directly to legacy fib.' };
  }
  const entry = blanks[keys[0]];
  if (!isPlainObject(entry) || !Array.isArray(entry.accepted) || entry.accepted.length === 0) {
    return { convertible: false, text_answers: [], reason: 'Numeric-only blank cannot convert cleanly to text_answers.' };
  }
  return { convertible: true, text_answers: entry.accepted.map(String).slice(0, 20) };
}
