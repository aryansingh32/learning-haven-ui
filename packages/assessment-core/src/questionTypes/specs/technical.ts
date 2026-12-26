// Technical extended question types (zero external sandbox container required):
// debug_code, predict_output, complete_code, web_html_css_js, regex (ReDoS-safe), code_explanation.

import { analyzeRegexSafety, runRegexTestSuite, type RegexTestCase } from '../safeRegex';
import {
  applyManualOverride,
  asNonEmptyString,
  isPlainObject,
  matchesKeywordBoundary,
  round2,
  safeNeg,
  unattemptedScore,
  validResult,
  type ExtendedQuestionTypeSpec,
  type ValidationIssue,
} from '../types';

const normalizeCode = (s: string): string => {
  const input = s.replace(/\r\n/g, '\n');
  let out = '';
  let i = 0;
  while (i < input.length) {
    const ch = input[i];
    const next = input[i + 1];
    // Preserve string literals intact while stripping comments outside them.
    if (ch === '"' || ch === "'" || ch === '`') {
      const q = ch;
      out += ch;
      i++;
      while (i < input.length) {
        if (input[i] === '\\' && i + 1 < input.length) {
          out += input[i] + input[i + 1];
          i += 2;
          continue;
        }
        out += input[i];
        if (input[i] === q) {
          i++;
          break;
        }
        i++;
      }
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < input.length && !(input[i] === '*' && input[i + 1] === '/')) i++;
      i += i < input.length ? 2 : 0;
      out += ' ';
      continue;
    }
    if ((ch === '/' && next === '/') || ch === '#') {
      while (i < input.length && input[i] !== '\n') i++;
      out += ' ';
      continue;
    }
    out += ch;
    i++;
  }
  return out.replace(/\s+/g, ' ').trim();
};

export const debugCodeSpec: ExtendedQuestionTypeSpec = {
  type: 'debug_code',
  label: 'Debug the Code',
  shortLabel: 'Debug',
  category: 'technical',
  checklistIds: ['B3.02'],
  description: 'Starter buggy code with patch/snippet assertions and IO test-case spec (no external runtime required).',
  publishable: false,
  supportsPartialCredit: true,
  supportsNegativeMarks: false,
  supportsManualMarking: true,
  requiresExternalRuntime: false,
  answerSchemaSpec: {
    summary: 'Patched code submission.',
    fields: [{ name: 'code', type: 'string', required: true, description: 'Corrected source code' }],
    exampleJson: { code: 'function add(a, b) { return a + b; }' },
  },
  sampleDefinition: {
    prompt: 'Fix the bug so add(a, b) returns the sum instead of the difference.',
    language: 'javascript',
    buggyCode: 'function add(a, b) {\n  return a - b;\n}',
    lineHints: [2],
  },
  sampleAnswerKey: {
    mustContain: ['return a + b'],
    mustNotContain: ['return a - b'],
    testCases: [{ input: '2 3', expected_output: '5' }],
  },
  sampleStudentAnswer: { code: 'function add(a, b) {\n  return a + b;\n}' },
  validateDefinition(def, key) {
    const issues: ValidationIssue[] = [];
    if (!isPlainObject(def)) return validResult([{ path: 'definition', message: 'Definition must be an object.' }]);
    if (!asNonEmptyString(def.prompt)) issues.push({ path: 'definition.prompt', message: 'Prompt is required.' });
    if (!asNonEmptyString(def.buggyCode)) issues.push({ path: 'definition.buggyCode', message: 'Starter buggyCode is required.' });
    if (key !== undefined) {
      if (!isPlainObject(key)) issues.push({ path: 'answerKey', message: 'answerKey must be an object.' });
    }
    return validResult(issues);
  },
  validateAnswer(ans) {
    if (!isPlainObject(ans) || !asNonEmptyString(ans.code)) {
      return validResult([{ path: 'code', message: 'Corrected code is required.' }]);
    }
    return validResult([]);
  },
  scoreAnswer(_def, key, ans, maxMarks, _neg, manualMarks) {
    const manual = applyManualOverride(manualMarks, maxMarks);
    if (manual) return manual;
    const code = isPlainObject(ans) ? asNonEmptyString(ans.code) : null;
    if (!code) return unattemptedScore(maxMarks);
    const norm = normalizeCode(code);
    const mustContain = Array.isArray(key.mustContain) ? key.mustContain.map(String) : [];
    const mustNotContain = Array.isArray(key.mustNotContain) ? key.mustNotContain.map(String) : [];
    const hasTestCases = Array.isArray(key.testCases) && key.testCases.length > 0;
    if (mustContain.length === 0 && mustNotContain.length === 0) {
      return {
        attempted: true,
        isCorrect: null,
        marksAwarded: 0,
        maxMarks: round2(maxMarks),
        ratio: 0,
        pending: true,
        feedback: 'No static patch assertions configured; awaiting manual or judge review.',
        breakdown: { hasTestCases },
      };
    }
    let checks = 0;
    let passed = 0;
    const failures: string[] = [];
    for (const token of mustContain) {
      checks++;
      if (norm.includes(normalizeCode(token))) passed++;
      else failures.push(`Missing fix pattern: ${token}`);
    }
    for (const bad of mustNotContain) {
      checks++;
      if (!norm.includes(normalizeCode(bad))) passed++;
      else failures.push(`Buggy pattern still present: ${bad}`);
    }
    if (hasTestCases) {
      return {
        attempted: true,
        isCorrect: null,
        marksAwarded: 0,
        maxMarks: round2(maxMarks),
        ratio: 0,
        pending: true,
        feedback:
          failures.length === 0
            ? 'Static patch assertions passed; awaiting judge execution of test cases.'
            : `${failures.join('; ')}; awaiting judge execution of test cases.`,
        breakdown: { passedChecks: passed, totalChecks: checks, failures, hasTestCases: true },
      };
    }
    const ratio = checks > 0 ? passed / checks : 0;
    return {
      attempted: true,
      isCorrect: passed === checks,
      marksAwarded: round2(maxMarks * ratio),
      maxMarks: round2(maxMarks),
      ratio: round2(ratio),
      feedback: failures.length === 0 ? 'All patch assertions passed.' : failures.join('; '),
      breakdown: { passedChecks: passed, totalChecks: checks, failures },
    };
  },
  stripForStudent(def) {
    return {
      prompt: def.prompt ?? '',
      language: def.language ?? 'javascript',
      buggyCode: def.buggyCode ?? '',
      lineHints: Array.isArray(def.lineHints) ? def.lineHints : [],
    };
  },
  toReviewView(def, key, ans, score) {
    return { definition: def, expectedPatch: key, studentAnswer: ans, score };
  },
};

export const predictOutputSpec: ExtendedQuestionTypeSpec = {
  type: 'predict_output',
  label: 'Predict the Output',
  shortLabel: 'Output',
  category: 'technical',
  checklistIds: ['B3.03'],
  description: 'Trace a code snippet and match exact or normalized stdout output.',
  publishable: false,
  supportsPartialCredit: false,
  supportsNegativeMarks: true,
  supportsManualMarking: true,
  requiresExternalRuntime: false,
  answerSchemaSpec: {
    summary: 'Predicted stdout string.',
    fields: [{ name: 'output', type: 'string', required: true, description: 'Expected console output' }],
    exampleJson: { output: '0 1 2' },
  },
  sampleDefinition: {
    prompt: 'What does this Python snippet print?',
    language: 'python',
    code: 'for i in range(3):\n    print(i, end=" ")',
    normalizeWhitespace: true,
    caseSensitive: true,
  },
  sampleAnswerKey: { expectedOutputs: ['0 1 2'] },
  sampleStudentAnswer: { output: '0 1 2 ' },
  validateDefinition(def, key) {
    const issues: ValidationIssue[] = [];
    if (!isPlainObject(def)) return validResult([{ path: 'definition', message: 'Definition must be an object.' }]);
    if (!asNonEmptyString(def.code)) issues.push({ path: 'definition.code', message: 'Code snippet is required.' });
    if (key !== undefined) {
      const outs = isPlainObject(key) && Array.isArray(key.expectedOutputs) ? key.expectedOutputs : [];
      if (outs.length === 0) issues.push({ path: 'answerKey.expectedOutputs', message: 'Provide at least one expected output.' });
    }
    return validResult(issues);
  },
  validateAnswer(ans) {
    if (!isPlainObject(ans) || typeof ans.output !== 'string' || ans.output.trim().length === 0) {
      return validResult([{ path: 'output', message: 'Predicted output is required.' }]);
    }
    return validResult([]);
  },
  scoreAnswer(def, key, ans, maxMarks, negativeMarks, manualMarks) {
    const manual = applyManualOverride(manualMarks, maxMarks);
    if (manual) return manual;
    if (!isPlainObject(ans) || typeof ans.output !== 'string' || ans.output.trim().length === 0) {
      return unattemptedScore(maxMarks);
    }
    const cs = def.caseSensitive !== false;
    const normWs = def.normalizeWhitespace !== false;
    const fmt = (s: string) => {
      const lf = s.replace(/\r\n/g, '\n').trim();
      const ws = normWs ? lf.replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n') : lf;
      return cs ? ws : ws.toLowerCase();
    };
    const given = fmt(ans.output);
    const expected = Array.isArray(key.expectedOutputs) ? key.expectedOutputs.map(String) : [];
    const ok = expected.some((e) => fmt(e) === given);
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
      prompt: def.prompt ?? 'What is the output of the following code?',
      language: def.language ?? 'python',
      code: def.code ?? '',
      normalizeWhitespace: def.normalizeWhitespace !== false,
    };
  },
  toReviewView(def, key, ans, score) {
    return { definition: def, expectedOutputs: key.expectedOutputs, studentAnswer: ans, score };
  },
};

export const completeCodeSpec: ExtendedQuestionTypeSpec = {
  type: 'complete_code',
  label: 'Complete the Code',
  shortLabel: 'Fill Code',
  category: 'technical',
  checklistIds: ['B3.04'],
  description: 'Read-only code wrapper with editable {{slot_id}} blanks validated deterministically.',
  publishable: false,
  supportsPartialCredit: true,
  supportsNegativeMarks: false,
  supportsManualMarking: true,
  requiresExternalRuntime: false,
  answerSchemaSpec: {
    summary: 'Map of editable slot ids to student code fragments.',
    fields: [{ name: 'slots', type: 'object', required: true, description: 'Record<slotId, string>' }],
    exampleJson: { slots: { s1: 'n <= 1', s2: 'fact(n - 1)' } },
  },
  sampleDefinition: {
    prompt: 'Fill in the two missing expressions in this recursive factorial function.',
    language: 'python',
    template: 'def fact(n):\n    if {{s1}}:\n        return 1\n    return n * {{s2}}',
    slots: ['s1', 's2'],
    partialCredit: true,
  },
  sampleAnswerKey: {
    slots: {
      s1: ['n <= 1', 'n<=1', 'n == 0 or n == 1', 'n < 2'],
      s2: ['fact(n - 1)', 'fact(n-1)'],
    },
  },
  sampleStudentAnswer: { slots: { s1: 'n<=1', s2: 'fact(n - 1)' } },
  validateDefinition(def, key) {
    const issues: ValidationIssue[] = [];
    if (!isPlainObject(def)) return validResult([{ path: 'definition', message: 'Definition must be an object.' }]);
    const tpl = asNonEmptyString(def.template);
    if (!tpl) issues.push({ path: 'definition.template', message: 'Code template is required.' });
    const slots = Array.isArray(def.slots) ? def.slots.map(String) : [];
    if (slots.length === 0) issues.push({ path: 'definition.slots', message: 'Define at least one editable slot.' });
    for (const s of slots) {
      if (tpl && !tpl.includes(`{{${s}}}`)) {
        issues.push({ path: `definition.slots`, message: `Placeholder {{${s}}} missing from code template.` });
      }
    }
    if (key !== undefined) {
      if (!isPlainObject(key) || !isPlainObject(key.slots)) {
        issues.push({ path: 'answerKey.slots', message: 'answerKey.slots map is required.' });
      }
    }
    return validResult(issues);
  },
  validateAnswer(ans) {
    if (!isPlainObject(ans) || !isPlainObject(ans.slots)) {
      return validResult([{ path: 'slots', message: 'slots map is required.' }]);
    }
    return validResult([]);
  },
  scoreAnswer(def, key, ans, maxMarks, _neg, manualMarks) {
    const manual = applyManualOverride(manualMarks, maxMarks);
    if (manual) return manual;
    if (!isPlainObject(ans) || !isPlainObject(ans.slots) || Object.keys(ans.slots).length === 0) {
      return unattemptedScore(maxMarks);
    }
    const keySlots = isPlainObject(key.slots) ? key.slots : {};
    const ids = Object.keys(keySlots);
    if (ids.length === 0) return unattemptedScore(maxMarks);
    const compact = (s: string) => s.replace(/\s+/g, '').replace(/;$/, '');
    let okCount = 0;
    const perSlot: Record<string, boolean> = {};
    for (const id of ids) {
      const accepted = Array.isArray(keySlots[id]) ? keySlots[id].map(String) : [];
      const got = compact(String(ans.slots[id] ?? ''));
      const ok = got.length > 0 && accepted.some((a) => compact(a) === got);
      perSlot[id] = ok;
      if (ok) okCount++;
    }
    const ratio = okCount / ids.length;
    const partial = def.partialCredit !== false;
    return {
      attempted: true,
      isCorrect: okCount === ids.length,
      marksAwarded: okCount === ids.length ? round2(maxMarks) : partial ? round2(maxMarks * ratio) : 0,
      maxMarks: round2(maxMarks),
      ratio: round2(ratio),
      breakdown: { okCount, totalSlots: ids.length, perSlot },
    };
  },
  stripForStudent(def) {
    return {
      prompt: def.prompt ?? '',
      language: def.language ?? 'python',
      template: def.template ?? '',
      slots: Array.isArray(def.slots) ? def.slots : [],
    };
  },
  toReviewView(def, key, ans, score) {
    return { definition: def, expectedSlots: key.slots, studentAnswer: ans, score };
  },
};

export interface WebAssertion {
  id: string;
  target: 'html' | 'css' | 'js';
  kind: 'contains' | 'not_contains' | 'tag_exists' | 'attr_equals' | 'css_property' | 'regex_safe';
  selectorOrToken: string;
  expected?: string;
  attr?: string;
  label?: string;
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function evaluateWebAssertion(assertion: WebAssertion, sources: { html: string; css: string; js: string }): boolean {
  const src = sources[assertion.target] ?? '';
  switch (assertion.kind) {
    case 'contains':
      return src.toLowerCase().includes(assertion.selectorOrToken.toLowerCase());
    case 'not_contains':
      return !src.toLowerCase().includes(assertion.selectorOrToken.toLowerCase());
    case 'tag_exists': {
      const tag = assertion.selectorOrToken.replace(/[^a-zA-Z0-9-]/g, '');
      if (!tag) return false;
      return new RegExp(`<${tag}(?:\\s[^>]*)?>`, 'i').test(sources.html);
    }
    case 'attr_equals': {
      const tag = assertion.selectorOrToken.replace(/[^a-zA-Z0-9-]/g, '');
      const attr = (assertion.attr ?? '').replace(/[^a-zA-Z0-9_-]/g, '');
      const val = assertion.expected ?? '';
      if (!tag || !attr) return false;
      return new RegExp(`<${tag}\\b[^>]*\\b${attr}\\s*=\\s*["']${escapeRegExp(val)}["']`, 'i').test(sources.html);
    }
    case 'css_property': {
      const prop = assertion.selectorOrToken.trim();
      const val = (assertion.expected ?? '').trim();
      if (!prop) return false;
      const re = new RegExp(`${escapeRegExp(prop)}\\s*:\\s*[^;\\n]*${escapeRegExp(val)}`, 'i');
      return re.test(sources.css);
    }
    case 'regex_safe': {
      const safety = analyzeRegexSafety(assertion.selectorOrToken, 'i');
      if (!safety.safe) return false;
      return new RegExp(assertion.selectorOrToken, safety.normalizedFlags).test(src);
    }
    default:
      return false;
  }
}

export const webHtmlCssJsSpec: ExtendedQuestionTypeSpec = {
  type: 'web_html_css_js',
  label: 'Web (HTML / CSS / JS)',
  shortLabel: 'Web',
  category: 'technical',
  checklistIds: ['B3.07'],
  description:
    'Sandboxed HTML/CSS/JS editor (previewed in iframe sandbox="allow-scripts" WITHOUT allow-same-origin) with server-side structural DOM/CSS/JS assertion descriptors.',
  publishable: false,
  supportsPartialCredit: true,
  supportsNegativeMarks: false,
  supportsManualMarking: true,
  requiresExternalRuntime: false,
  answerSchemaSpec: {
    summary: 'HTML, CSS, and JS source strings.',
    fields: [
      { name: 'html', type: 'string', required: true, description: 'HTML markup' },
      { name: 'css', type: 'string', required: false, description: 'CSS stylesheet' },
      { name: 'js', type: 'string', required: false, description: 'Client JavaScript' },
    ],
    exampleJson: { html: '<button id="btn">Save</button>', css: '#btn { display: flex; }', js: 'document.getElementById("btn");' },
  },
  sampleDefinition: {
    prompt: 'Create a semantic <button id="cta"> element styled with display: flex.',
    starterHtml: '<!-- Write your markup here -->\n',
    starterCss: '/* Write your styles here */\n',
    starterJs: '// Optional behavior\n',
    sandboxMode: 'allow-scripts',
  },
  sampleAnswerKey: {
    assertions: [
      { id: 'a1', target: 'html', kind: 'tag_exists', selectorOrToken: 'button', label: 'Uses <button> element' },
      { id: 'a2', target: 'html', kind: 'attr_equals', selectorOrToken: 'button', attr: 'id', expected: 'cta', label: 'Button has id="cta"' },
      { id: 'a3', target: 'css', kind: 'css_property', selectorOrToken: 'display', expected: 'flex', label: 'Applies display: flex' },
    ],
  },
  sampleStudentAnswer: {
    html: '<button id="cta">Continue</button>',
    css: '#cta { display: flex; align-items: center; }',
    js: '',
  },
  validateDefinition(def, key) {
    const issues: ValidationIssue[] = [];
    if (!isPlainObject(def)) return validResult([{ path: 'definition', message: 'Definition must be an object.' }]);
    if (!asNonEmptyString(def.prompt)) issues.push({ path: 'definition.prompt', message: 'Prompt is required.' });
    if (key !== undefined) {
      const assertions = isPlainObject(key) && Array.isArray(key.assertions) ? key.assertions : [];
      if (assertions.length === 0) issues.push({ path: 'answerKey.assertions', message: 'Provide at least one DOM/CSS/JS assertion.' });
      assertions.forEach((a, i) => {
        if (!isPlainObject(a) || !['html', 'css', 'js'].includes(String(a.target))) {
          issues.push({ path: `answerKey.assertions[${i}]`, message: 'Invalid assertion target.' });
        }
        if (isPlainObject(a) && a.kind === 'regex_safe') {
          const rep = analyzeRegexSafety(String(a.selectorOrToken ?? ''), 'i');
          if (!rep.safe) issues.push({ path: `answerKey.assertions[${i}]`, message: rep.reasons[0] ?? 'Unsafe regex.' });
        }
      });
    }
    return validResult(issues);
  },
  validateAnswer(ans) {
    if (!isPlainObject(ans) || typeof ans.html !== 'string') {
      return validResult([{ path: 'html', message: 'html string is required.' }]);
    }
    if ((ans.html.length + String(ans.css ?? '').length + String(ans.js ?? '').length) > 100_000) {
      return validResult([{ path: 'html', message: 'Combined source exceeds 100KB limit.' }]);
    }
    return validResult([]);
  },
  scoreAnswer(_def, key, ans, maxMarks, _neg, manualMarks) {
    const manual = applyManualOverride(manualMarks, maxMarks);
    if (manual) return manual;
    if (!isPlainObject(ans) || typeof ans.html !== 'string' || ans.html.trim().length === 0) {
      return unattemptedScore(maxMarks);
    }
    const sources = {
      html: ans.html,
      css: typeof ans.css === 'string' ? ans.css : '',
      js: typeof ans.js === 'string' ? ans.js : '',
    };
    const assertions = (Array.isArray(key.assertions) ? key.assertions : []) as WebAssertion[];
    if (assertions.length === 0) return unattemptedScore(maxMarks);
    const details = assertions.map((a) => ({
      id: a.id,
      label: a.label ?? `${a.target}:${a.kind}:${a.selectorOrToken}`,
      passed: evaluateWebAssertion(a, sources),
    }));
    const passed = details.filter((d) => d.passed).length;
    const ratio = passed / details.length;
    return {
      attempted: true,
      isCorrect: passed === details.length,
      marksAwarded: round2(maxMarks * ratio),
      maxMarks: round2(maxMarks),
      ratio: round2(ratio),
      breakdown: { passed, total: details.length, assertions: details },
    };
  },
  stripForStudent(def) {
    return {
      prompt: def.prompt ?? '',
      starterHtml: def.starterHtml ?? '',
      starterCss: def.starterCss ?? '',
      starterJs: def.starterJs ?? '',
      sandboxMode: 'allow-scripts',
    };
  },
  toReviewView(def, key, ans, score) {
    return { definition: def, assertions: key.assertions, studentAnswer: ans, score };
  },
};

export const regexSpec: ExtendedQuestionTypeSpec = {
  type: 'regex',
  label: 'Regular Expression (ReDoS-Safe)',
  shortLabel: 'Regex',
  category: 'technical',
  checklistIds: ['B3.11'],
  description: 'Write a regex validated against ReDoS safety rules and bounded match/non-match test cases.',
  publishable: false,
  supportsPartialCredit: true,
  supportsNegativeMarks: false,
  supportsManualMarking: true,
  requiresExternalRuntime: false,
  answerSchemaSpec: {
    summary: 'Regex pattern string and optional flags (i, m, s, u).',
    fields: [
      { name: 'pattern', type: 'string', required: true, description: 'ECMAScript regex pattern (max 256 chars)' },
      { name: 'flags', type: 'string', required: false, description: 'Subset of i, m, s, u' },
    ],
    exampleJson: { pattern: '^[a-z0-9._-]+@[a-z0-9.-]+\\.[a-z]{2,}$', flags: 'i' },
  },
  sampleDefinition: {
    prompt: 'Write a regex matching valid 10-digit Indian mobile numbers starting with 6, 7, 8, or 9.',
    fullMatch: true,
    allowedFlags: ['i', 'm'],
  },
  sampleAnswerKey: {
    referencePattern: '^[6-9]\\d{9}$',
    testCases: [
      { input: '9876543210', shouldMatch: true, fullMatch: true, label: 'Valid 9-prefix' },
      { input: '6123456789', shouldMatch: true, fullMatch: true, label: 'Valid 6-prefix' },
      { input: '5876543210', shouldMatch: false, fullMatch: true, label: 'Invalid 5-prefix' },
      { input: '98765', shouldMatch: false, fullMatch: true, label: 'Too short' },
    ],
  },
  sampleStudentAnswer: { pattern: '^[6-9][0-9]{9}$', flags: '' },
  validateDefinition(def, key) {
    const issues: ValidationIssue[] = [];
    if (!isPlainObject(def)) return validResult([{ path: 'definition', message: 'Definition must be an object.' }]);
    if (!asNonEmptyString(def.prompt)) issues.push({ path: 'definition.prompt', message: 'Prompt is required.' });
    if (key !== undefined) {
      if (!isPlainObject(key) || !Array.isArray(key.testCases) || key.testCases.length === 0) {
        issues.push({ path: 'answerKey.testCases', message: 'Provide at least one match/non-match test case.' });
      }
      if (isPlainObject(key) && typeof key.referencePattern === 'string' && key.referencePattern.trim()) {
        const rep = analyzeRegexSafety(key.referencePattern, typeof key.flags === 'string' ? key.flags : '');
        if (!rep.safe) issues.push({ path: 'answerKey.referencePattern', message: rep.reasons[0] ?? 'Unsafe reference regex.' });
      }
    }
    return validResult(issues);
  },
  validateAnswer(ans) {
    if (!isPlainObject(ans) || !asNonEmptyString(ans.pattern)) {
      return validResult([{ path: 'pattern', message: 'Regex pattern is required.' }]);
    }
    const report = analyzeRegexSafety(String(ans.pattern), typeof ans.flags === 'string' ? ans.flags : '');
    if (!report.safe) {
      return validResult(report.reasons.map((message) => ({ path: 'pattern', message })));
    }
    return validResult([]);
  },
  scoreAnswer(_def, key, ans, maxMarks, _neg, manualMarks) {
    const manual = applyManualOverride(manualMarks, maxMarks);
    if (manual) return manual;
    const pattern = isPlainObject(ans) ? asNonEmptyString(ans.pattern) : null;
    if (!pattern) return unattemptedScore(maxMarks);
    const flags = isPlainObject(ans) && typeof ans.flags === 'string' ? ans.flags : '';
    const testCases = (Array.isArray(key.testCases) ? key.testCases : []) as RegexTestCase[];
    const suite = runRegexTestSuite(pattern, flags, testCases);
    if (!suite.safety.safe) {
      return {
        attempted: true,
        isCorrect: false,
        marksAwarded: 0,
        maxMarks: round2(maxMarks),
        ratio: 0,
        feedback: `Pattern rejected: ${suite.safety.reasons[0] ?? 'ReDoS safety check failed.'}`,
        breakdown: { safety: suite.safety },
      };
    }
    const ratio = suite.totalCount > 0 ? suite.passedCount / suite.totalCount : 0;
    return {
      attempted: true,
      isCorrect: suite.allPassed,
      marksAwarded: round2(maxMarks * ratio),
      maxMarks: round2(maxMarks),
      ratio: round2(ratio),
      feedback: `${suite.passedCount}/${suite.totalCount} regex test cases passed.`,
      breakdown: {
        safety: suite.safety,
        passedCount: suite.passedCount,
        totalCount: suite.totalCount,
        results: suite.results,
      },
    };
  },
  stripForStudent(def) {
    return {
      prompt: def.prompt ?? '',
      fullMatch: Boolean(def.fullMatch),
      allowedFlags: Array.isArray(def.allowedFlags) ? def.allowedFlags : ['i', 'm', 's', 'u'],
      sampleCases: Array.isArray(def.sampleCases) ? def.sampleCases : [],
    };
  },
  toReviewView(def, key, ans, score) {
    return { definition: def, referencePattern: key.referencePattern ?? null, testCases: key.testCases, studentAnswer: ans, score };
  },
};

export const codeExplanationSpec: ExtendedQuestionTypeSpec = {
  type: 'code_explanation',
  label: 'Code Explanation',
  shortLabel: 'Explain',
  category: 'technical',
  checklistIds: ['B3.12'],
  description: 'Explain time/space complexity or behavior of a code snippet with keyword rubric and manual override.',
  publishable: false,
  supportsPartialCredit: true,
  supportsNegativeMarks: false,
  supportsManualMarking: true,
  requiresExternalRuntime: false,
  answerSchemaSpec: {
    summary: 'Plain-text explanation of the code snippet.',
    fields: [{ name: 'explanation', type: 'string', required: true, description: 'Written explanation' }],
    exampleJson: { explanation: 'This uses two pointers to reverse the array in O(n) time and O(1) extra space.' },
  },
  sampleDefinition: {
    prompt: 'Explain what the function does and state its time and space complexity.',
    language: 'javascript',
    code: 'function f(a) {\n  let l = 0, r = a.length - 1;\n  while (l < r) { [a[l], a[r]] = [a[r], a[l]]; l++; r--; }\n  return a;\n}',
  },
  sampleAnswerKey: {
    keywords: [
      { term: 'reverse', synonyms: ['swap'], weight: 1 },
      { term: 'o(n)', synonyms: ['linear'], weight: 1 },
      { term: 'o(1)', synonyms: ['constant', 'in-place'], weight: 1 },
    ],
    modelAnswer: 'Reverses the array in-place using two pointers in O(n) time and O(1) auxiliary space.',
  },
  sampleStudentAnswer: { explanation: 'It reverses the array in-place with O(n) time and O(1) space.' },
  validateDefinition(def, key) {
    const issues: ValidationIssue[] = [];
    if (!isPlainObject(def)) return validResult([{ path: 'definition', message: 'Definition must be an object.' }]);
    if (!asNonEmptyString(def.code)) issues.push({ path: 'definition.code', message: 'Code snippet is required.' });
    if (key !== undefined) {
      if (!isPlainObject(key) || (!Array.isArray(key.keywords) && !asNonEmptyString(key.modelAnswer))) {
        issues.push({ path: 'answerKey', message: 'Provide keywords[] and/or modelAnswer.' });
      }
    }
    return validResult(issues);
  },
  validateAnswer(ans) {
    if (!isPlainObject(ans) || !asNonEmptyString(ans.explanation)) {
      return validResult([{ path: 'explanation', message: 'Explanation text is required.' }]);
    }
    return validResult([]);
  },
  scoreAnswer(_def, key, ans, maxMarks, _neg, manualMarks) {
    const manual = applyManualOverride(manualMarks, maxMarks);
    if (manual) return manual;
    const text = isPlainObject(ans) ? asNonEmptyString(ans.explanation) : null;
    if (!text) return unattemptedScore(maxMarks);
    const kws = Array.isArray(key.keywords) ? key.keywords : [];
    if (kws.length === 0) {
      return {
        attempted: true,
        isCorrect: null,
        marksAwarded: 0,
        maxMarks: round2(maxMarks),
        ratio: 0,
        pending: true,
        feedback: 'Awaiting manual rubric review.',
      };
    }
    const hay = text.normalize('NFKC').trim().replace(/\s+/g, ' ').replace(/[.。]+$/, '').trim().toLowerCase();
    let totalW = 0;
    let earnedW = 0;
    const missing: string[] = [];
    for (const kw of kws) {
      const terms: string[] = [];
      let w = 1;
      if (typeof kw === 'string') terms.push(kw);
      else if (isPlainObject(kw)) {
        w = typeof kw.weight === 'number' && kw.weight > 0 ? kw.weight : 1;
        if (typeof kw.term === 'string') terms.push(kw.term);
        if (Array.isArray(kw.synonyms)) terms.push(...kw.synonyms.map(String));
      }
      totalW += w;
      if (terms.some((t) => matchesKeywordBoundary(hay, t))) earnedW += w;
      else if (terms[0]) missing.push(terms[0]);
    }
    const ratio = totalW > 0 ? earnedW / totalW : 0;
    return {
      attempted: true,
      isCorrect: ratio >= 0.999,
      marksAwarded: round2(maxMarks * ratio),
      maxMarks: round2(maxMarks),
      ratio: round2(ratio),
      feedback: missing.length === 0 ? 'All key concepts covered.' : `Missing concepts: ${missing.join(', ')}.`,
      breakdown: { missing },
    };
  },
  stripForStudent(def) {
    return {
      prompt: def.prompt ?? '',
      language: def.language ?? 'javascript',
      code: def.code ?? '',
    };
  },
  toReviewView(def, key, ans, score) {
    return { definition: def, modelAnswer: key.modelAnswer ?? null, keywords: key.keywords ?? [], studentAnswer: ans, score };
  },
};
