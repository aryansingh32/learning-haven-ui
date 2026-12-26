// Pure CSV parser & validator for coding question bulk imports (B3.01).
// Matches DB constraint `testseries_questions_coding_check` and
// `public.question_test_cases` length constraints (<= 20,000 chars).

import { parseCsv } from '../roster';

export const CODING_LANGUAGES = ['javascript', 'python', 'java', 'cpp'] as const;
export type CodingLanguage = (typeof CODING_LANGUAGES)[number];
export const CODING_COMPARE_MODES = ['exact', 'unordered', 'unordered_deep'] as const;
export type CodingCompareMode = (typeof CODING_COMPARE_MODES)[number];

export const MAX_CODING_CSV_ROWS = 200;
export const MAX_TEST_CASES_PER_QUESTION = 50;
export const MAX_TEST_CASE_IO_LENGTH = 20_000;

export interface CodingCsvTestCase {
  input: string;
  expected_output: string;
  is_sample: boolean;
  sort_order: number;
}

export interface CodingCsvQuestion {
  line: number;
  title: string | null;
  body: string;
  marks: number;
  difficulty: 'easy' | 'medium' | 'hard' | 'expert' | null;
  topic: string | null;
  tags: string[];
  starterCode: Partial<Record<CodingLanguage, string>>;
  compare: CodingCompareMode;
  timeLimitMs: number | null;
  memoryLimitMb: number | null;
  explanation: string | null;
  testCases: CodingCsvTestCase[];
}

export interface CodingCsvError {
  line: number;
  message: string;
}

export interface CodingCsvParseResult {
  questions: CodingCsvQuestion[];
  errors: CodingCsvError[];
}

const norm = (h: string) => h.toLowerCase().replace(/[^a-z0-9]/g, '');

const HEADER_ALIASES: Record<string, string[]> = {
  title: ['title', 'name', 'problemtitle'],
  body: ['question', 'body', 'problem', 'statement', 'prompt', 'description'],
  marks: ['marks', 'points', 'score'],
  difficulty: ['difficulty', 'level'],
  topic: ['topic', 'category', 'subject'],
  tags: ['tags', 'keywords', 'labels'],
  starterCodeJson: ['startercode', 'startercodejson', 'starter'],
  starterJs: ['starterjs', 'starterjavascript', 'javascript', 'js'],
  starterPython: ['starterpython', 'starterpy', 'python', 'py'],
  starterJava: ['starterjava', 'java'],
  starterCpp: ['startercpp', 'cpp', 'cplusplus'],
  compare: ['compare', 'comparemode', 'judgecompare'],
  sampleTests: ['sampletests', 'sampletestsjson', 'samples'],
  hiddenTests: ['hiddentests', 'hiddentestsjson', 'hidden'],
  tests: ['tests', 'testcases', 'testsjson', 'testcasesjson'],
  timeLimitMs: ['timelimitms', 'timelimit'],
  memoryLimitMb: ['memorylimitmb', 'memorylimit'],
  explanation: ['explanation', 'solution', 'notes'],
};

function parseTestCaseArray(
  raw: string,
  defaultIsSample: boolean,
  label: string
): { cases?: Array<{ input: string; expected_output: string; is_sample: boolean }>; error?: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { error: `${label} must be valid JSON array of {input, expected_output} objects.` };
  }
  if (!Array.isArray(parsed)) {
    return { error: `${label} must be a JSON array.` };
  }
  const cases: Array<{ input: string; expected_output: string; is_sample: boolean }> = [];
  for (let i = 0; i < parsed.length; i++) {
    const item = parsed[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return { error: `${label}[${i}] must be an object.` };
    }
    const obj = item as Record<string, unknown>;
    const input = typeof obj.input === 'string' ? obj.input : obj.input === undefined ? '' : String(obj.input);
    const expectedRaw = obj.expected_output ?? obj.expected ?? obj.output;
    if (typeof expectedRaw !== 'string' && typeof expectedRaw !== 'number' && typeof expectedRaw !== 'boolean') {
      return { error: `${label}[${i}] needs an "expected_output" string.` };
    }
    const expected = String(expectedRaw);
    if (input.length > MAX_TEST_CASE_IO_LENGTH) {
      return { error: `${label}[${i}].input exceeds ${MAX_TEST_CASE_IO_LENGTH} characters.` };
    }
    if (expected.length > MAX_TEST_CASE_IO_LENGTH) {
      return { error: `${label}[${i}].expected_output exceeds ${MAX_TEST_CASE_IO_LENGTH} characters.` };
    }
    const isSample = typeof obj.is_sample === 'boolean' ? obj.is_sample : typeof obj.isSample === 'boolean' ? obj.isSample : defaultIsSample;
    cases.push({ input, expected_output: expected, is_sample: isSample });
  }
  return { cases };
}

export function parseCodingCsv(text: string): CodingCsvParseResult {
  const rows = parseCsv(text).filter((r) => r.some((c) => c.trim() !== ''));
  const errors: CodingCsvError[] = [];
  if (rows.length === 0) {
    return { questions: [], errors: [{ line: 1, message: 'The CSV file is empty.' }] };
  }
  const headers = rows[0].map(norm);
  const col = Object.fromEntries(
    Object.entries(HEADER_ALIASES).map(([key, names]) => [key, headers.findIndex((h) => names.includes(h))])
  ) as Record<keyof typeof HEADER_ALIASES, number>;

  if (col.body < 0) {
    return { questions: [], errors: [{ line: 1, message: 'Add a "Question" or "Body" column header.' }] };
  }
  if (rows.length - 1 > MAX_CODING_CSV_ROWS) {
    return { questions: [], errors: [{ line: 1, message: `Import up to ${MAX_CODING_CSV_ROWS} coding questions at a time.` }] };
  }

  const questions: CodingCsvQuestion[] = [];
  rows.slice(1).forEach((row, idx) => {
    const line = idx + 2;
    const get = (i: number) => (i >= 0 ? (row[i] ?? '').trim() || null : null);
    const fail = (message: string) => errors.push({ line, message });

    const body = get(col.body);
    if (!body) return fail('Problem statement (Body/Question) is required.');
    if (body.length > 20_000) return fail('Problem statement exceeds 20,000 characters.');

    const title = get(col.title);
    if (title && title.length > 300) return fail('Title exceeds 300 characters.');

    const marksRaw = get(col.marks);
    const marks = marksRaw === null ? 10 : Number(marksRaw);
    if (!Number.isFinite(marks) || marks <= 0 || marks > 100) {
      return fail('Marks must be a number between 0 and 100.');
    }

    const diffRaw = get(col.difficulty)?.toLowerCase() ?? null;
    if (diffRaw && !['easy', 'medium', 'hard', 'expert'].includes(diffRaw)) {
      return fail('Difficulty must be easy, medium, hard, or expert.');
    }

    const compareRaw = (get(col.compare)?.toLowerCase() ?? 'exact') as CodingCompareMode;
    if (!CODING_COMPARE_MODES.includes(compareRaw)) {
      return fail('Compare mode must be exact, unordered, or unordered_deep.');
    }

    const starterCode: Partial<Record<CodingLanguage, string>> = {};
    const starterJsonRaw = get(col.starterCodeJson);
    if (starterJsonRaw) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(starterJsonRaw);
      } catch {
        return fail('starter_code must be a valid JSON object mapping language to code.');
      }
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return fail('starter_code must be a JSON object.');
      }
      for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
        const lk = k.toLowerCase() as CodingLanguage;
        if (CODING_LANGUAGES.includes(lk) && typeof v === 'string' && v.trim().length > 0) {
          starterCode[lk] = v;
        }
      }
    }
    const langCols: Array<[CodingLanguage, number]> = [
      ['javascript', col.starterJs],
      ['python', col.starterPython],
      ['java', col.starterJava],
      ['cpp', col.starterCpp],
    ];
    for (const [lang, cIdx] of langCols) {
      const code = get(cIdx);
      if (code) starterCode[lang] = code;
    }
    if (Object.keys(starterCode).length === 0) {
      return fail('Provide starter code for at least one language: javascript, python, java, or cpp.');
    }

    const combined: Array<{ input: string; expected_output: string; is_sample: boolean }> = [];
    const testsRaw = get(col.tests);
    if (testsRaw) {
      const parsed = parseTestCaseArray(testsRaw, false, 'tests');
      if (parsed.error || !parsed.cases) return fail(parsed.error ?? 'Invalid tests JSON.');
      combined.push(...parsed.cases);
    }
    const sampleRaw = get(col.sampleTests);
    if (sampleRaw) {
      const parsed = parseTestCaseArray(sampleRaw, true, 'sample_tests');
      if (parsed.error || !parsed.cases) return fail(parsed.error ?? 'Invalid sample_tests JSON.');
      combined.push(...parsed.cases);
    }
    const hiddenRaw = get(col.hiddenTests);
    if (hiddenRaw) {
      const parsed = parseTestCaseArray(hiddenRaw, false, 'hidden_tests');
      if (parsed.error || !parsed.cases) return fail(parsed.error ?? 'Invalid hidden_tests JSON.');
      combined.push(...parsed.cases);
    }
    if (combined.length === 0) {
      return fail('Provide at least one sample or hidden test case.');
    }
    if (combined.length > MAX_TEST_CASES_PER_QUESTION) {
      return fail(`Maximum ${MAX_TEST_CASES_PER_QUESTION} test cases allowed per question.`);
    }

    const tags = [...new Set((get(col.tags) ?? '').split(/[,;|]/).map((t) => t.trim().toLowerCase()).filter(Boolean))];
    if (tags.length > 20 || tags.some((t) => t.length > 40)) {
      return fail('Use up to 20 tags of at most 40 characters each.');
    }

    const timeLimitRaw = get(col.timeLimitMs);
    const timeLimitMs = timeLimitRaw ? Number(timeLimitRaw) : null;
    if (timeLimitMs !== null && (!Number.isInteger(timeLimitMs) || timeLimitMs < 100 || timeLimitMs > 30_000)) {
      return fail('time_limit_ms must be an integer between 100 and 30000.');
    }

    const memLimitRaw = get(col.memoryLimitMb);
    const memoryLimitMb = memLimitRaw ? Number(memLimitRaw) : null;
    if (memoryLimitMb !== null && (!Number.isInteger(memoryLimitMb) || memoryLimitMb < 16 || memoryLimitMb > 2048)) {
      return fail('memory_limit_mb must be an integer between 16 and 2048.');
    }

    questions.push({
      line,
      title,
      body,
      marks,
      difficulty: (diffRaw as CodingCsvQuestion['difficulty']) ?? null,
      topic: get(col.topic),
      tags,
      starterCode,
      compare: compareRaw,
      timeLimitMs,
      memoryLimitMb,
      explanation: get(col.explanation),
      testCases: combined.map((tc, sortOrder) => ({ ...tc, sort_order: sortOrder })),
    });
  });

  return { questions, errors };
}

export const CODING_CSV_TEMPLATE = [
  'title,question,marks,difficulty,topic,tags,starter_python,starter_js,compare,sample_tests_json,hidden_tests_json,explanation',
  '"Sum Two Numbers","Read two space-separated integers and print their sum.",10,easy,Basics,"io, arithmetic","a, b = map(int, input().split())\\nprint(a + b)","const fs = require(\'fs\');\\nconst [a, b] = fs.readFileSync(0,\'utf8\').trim().split(/\\\\s+/).map(Number);\\nconsole.log(a + b);",exact,"[{""input"":""2 3"",""expected_output"":""5""}]","[{""input"":""-4 10"",""expected_output"":""6""},{""input"":""100 250"",""expected_output"":""350""}]","Parse both numbers and print sum."',
].join('\r\n');
