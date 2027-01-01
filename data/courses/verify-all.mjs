#!/usr/bin/env node
/**
 * Comprehensive verification harness for all 5 Class-5 courses:
 *   1. Rebuilds all 5 packages from data/courses/generators/*.mjs
 *   2. Validates every CSV row against CONTENT_TYPE_SCHEMAS + stepContentUnion
 *   3. Asserts ZERO standalone 'doc' steps and verifies boot.dev step sequence
 *   4. Executes all 225 challenge lesson solutions + 25 build stage solutions + starters
 *      against the live runDeclarativeChallengeSandbox (Python, JS, TS, Java, Go)
 *   5. Executes all 100 problems x 3 languages (300 runs) against live judgeSolution
 *
 * Run with:
 *   ./apps/api/node_modules/.bin/tsx data/courses/verify-all.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '../..');

function preloadEnv(filePath) {
  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) return;
  const raw = fs.readFileSync(filePath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

preloadEnv(path.join(REPO_ROOT, 'apps/api/.env'));
preloadEnv(path.join(REPO_ROOT, '.env'));

const { buildPython } = await import('./generators/python.mjs');
const { buildJavaScript } = await import('./generators/javascript.mjs');
const { buildTypeScript } = await import('./generators/typescript.mjs');
const { buildJava } = await import('./generators/java.mjs');
const { buildGo } = await import('./generators/go.mjs');

const { parseCsv } = await import('../../apps/api/src/modules/core/utils/csv.util');
const { CONTENT_TYPE_SCHEMAS, stepContentUnion } = await import(
  '../../apps/api/src/modules/admin/schemas/contentImport.schemas'
);
const { runDeclarativeChallengeSandbox } = await import(
  '../../apps/api/src/modules/build-haven/sandboxRunner'
);
const { judgeSolution, functionHint } = await import(
  '../../apps/api/src/modules/execution/services/problemJudge.service'
);

async function runPool(items, concurrency, fn) {
  const results = new Array(items.length);
  let idx = 0;
  async function worker() {
    while (true) {
      const current = idx++;
      if (current >= items.length) return;
      results[current] = await fn(items[current], current);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker));
  return results;
}

const LANGS = ['python', 'javascript', 'typescript', 'java', 'go'];

async function main() {
  console.log('1) Building all 5 course packages from generators...');
  buildPython();
  buildJavaScript();
  buildTypeScript();
  buildJava();
  buildGo();

  const failures = [];
  const summary = {};

  for (const lang of LANGS) {
    const dir = path.join(__dirname, lang);
    const bundle = JSON.parse(fs.readFileSync(path.join(dir, 'course_bundle.json'), 'utf8'));

    // Schema validation for all 4 CSVs
    const csvChecks = [
      ['chapters_meta', 'chapters_meta.csv'],
      ['chapter_steps', 'chapter_steps.csv'],
      ['problems', 'problems.csv'],
      ['build_stages', 'build_stages.csv'],
    ];

    const stepRowsByCh = new Map();
    let challengeSteps = [];

    for (const [schemaKey, fileName] of csvChecks) {
      const csvText = fs.readFileSync(path.join(dir, fileName), 'utf8');
      const rows = parseCsv(csvText);
      const schema = CONTENT_TYPE_SCHEMAS[schemaKey];
      rows.forEach((row, rIdx) => {
        const res = schema.safeParse(row);
        if (!res.success) {
          failures.push(`[${lang}] ${fileName} row ${rIdx + 1} Zod failed: ${res.error.message}`);
          return;
        }
        if (schemaKey === 'chapter_steps') {
          const parsedJson = JSON.parse(res.data.step_content_json);
          const unionRes = stepContentUnion.safeParse(parsedJson);
          if (!unionRes.success) {
            failures.push(
              `[${lang}] step ch${res.data.chapter_number}#${res.data.step_number} union failed: ${unionRes.error.message}`
            );
          }
          if (res.data.step_type === 'doc') {
            failures.push(`[${lang}] Standalone doc step forbidden! Found at ch${res.data.chapter_number}`);
          }
          if (!stepRowsByCh.has(res.data.chapter_number)) {
            stepRowsByCh.set(res.data.chapter_number, []);
          }
          stepRowsByCh.get(res.data.chapter_number).push({ row: res.data, content: parsedJson });
          if (res.data.step_type === 'challenge') {
            challengeSteps.push({ ch: res.data.chapter_number, content: parsedJson });
          }
        }
      });
    }

    // Sequence check for every chapter
    for (let ch = 1; ch <= 15; ch++) {
      const steps = stepRowsByCh.get(ch) || [];
      const types = steps.map((s) => s.row.step_type);
      const middle = [3, 6, 9, 12, 15].includes(ch) ? 'project_stage' : 'practice';
      const expected = ['story_hook', 'challenge', 'quiz', middle, 'micro_revision', 'complete'];
      if (JSON.stringify(types) !== JSON.stringify(expected)) {
        failures.push(`[${lang}] ch${ch} step sequence ${JSON.stringify(types)} != ${JSON.stringify(expected)}`);
      }
      const chStep = steps.find((s) => s.row.step_type === 'challenge');
      if (!chStep || !Array.isArray(chStep.content.lessons) || chStep.content.lessons.length !== 3) {
        failures.push(`[${lang}] ch${ch} challenge must have 3 lessons`);
      }
    }

    // Live sandbox runs for all 45 challenge lessons (solution pass + starter fail)
    const lessonJobs = [];
    for (const cs of challengeSteps) {
      for (const les of cs.content.lessons || []) {
        lessonJobs.push({ ch: cs.ch, les });
      }
    }

    console.log(`2) Running ${lessonJobs.length} challenge lesson sandboxes + ${bundle.build_stages.length} build stages for ${lang}...`);
    if (lang === 'go' && lessonJobs.length > 0) {
      // Warm shared Go build cache with 1 sequential run before parallel fanout
      await runDeclarativeChallengeSandbox({
        evaluation: lessonJobs[0].les.evaluation,
        files: lessonJobs[0].les.solution_files,
        mode: 'submit',
        timeoutMs: 30000,
      });
    }
    const lessonConcurrency = lang === 'java' || lang === 'go' ? 3 : 6;
    const lessonResults = await runPool(lessonJobs, lessonConcurrency, async ({ ch, les }) => {
      const solRes = await runDeclarativeChallengeSandbox({
        evaluation: les.evaluation,
        files: les.solution_files,
        mode: 'submit',
        timeoutMs: 25000,
      });
      if (!solRes.passed) {
        failures.push(
          `[${lang}] Lesson SOLUTION FAIL ${les.id} (ch${ch}): ${solRes.summary}\n${solRes.output}`
        );
      }
      const stRes = await runDeclarativeChallengeSandbox({
        evaluation: les.evaluation,
        files: les.starter_files,
        mode: 'submit',
        timeoutMs: 25000,
      });
      if (stRes.passed) {
        failures.push(`[${lang}] Lesson STARTER UNEXPECTEDLY PASSED ${les.id} (ch${ch})!`);
      }
      return solRes.passed && !stRes.passed;
    });

    const stageResults = await runPool(bundle.build_stages || [], 3, async (stage) => {
      const solRes = await runDeclarativeChallengeSandbox({
        evaluation: stage.evaluation,
        files: stage.solution_files,
        mode: 'submit',
        timeoutMs: 30000,
      });
      if (!solRes.passed) {
        failures.push(
          `[${lang}] Build Stage ${stage.stage_number} (${stage.title}) SOLUTION FAIL: ${solRes.summary}\n${solRes.output}`
        );
      }
      const stRes = await runDeclarativeChallengeSandbox({
        evaluation: stage.evaluation,
        files: stage.starter_files,
        mode: 'submit',
        timeoutMs: 30000,
      });
      if (stRes.passed) {
        failures.push(`[${lang}] Build Stage ${stage.stage_number} STARTER UNEXPECTEDLY PASSED!`);
      }
      return solRes.passed && !stRes.passed;
    });

    // Live problem judging across JS, Python, Java (20 x 3 = 60 per course)
    const problemJobs = [];
    for (const prob of bundle.problems || []) {
      const tests = (prob.test_cases || []).map((tc) => ({
        input: tc.input,
        expected: tc.expected_output,
        isSample: Boolean(tc.is_sample),
      }));
      for (const pLang of ['javascript', 'python', 'java']) {
        problemJobs.push({ prob, pLang, tests });
      }
    }

    console.log(`3) Judging ${problemJobs.length} problem runs (20 problems x 3 languages) for ${lang}...`);
    const probResults = await runPool(problemJobs, 3, async ({ prob, pLang, tests }) => {
      const hint = functionHint(pLang, prob.starter_code?.[pLang]);
      const solOut = await judgeSolution({
        code: prob.solution_code?.[pLang] || '',
        language: pLang,
        tests,
        compare: 'exact',
        hint,
      });
      if (solOut.verdict !== 'Accepted') {
        failures.push(
          `[${lang}] Problem "${prob.title}" [${pLang}] SOLUTION FAIL: ${solOut.verdict} (${solOut.passed}/${solOut.total}) msg=${solOut.message || ''} tests=${JSON.stringify(solOut.tests)}`
        );
      }
      return solOut.verdict === 'Accepted';
    });

    summary[lang] = {
      lessonsVerified: `${lessonResults.filter(Boolean).length}/${lessonJobs.length}`,
      stagesVerified: `${stageResults.filter(Boolean).length}/${(bundle.build_stages || []).length}`,
      problemsVerified: `${probResults.filter(Boolean).length}/${problemJobs.length}`,
      cards: (bundle.spellbook_cards || []).length,
    };
  }

  console.log('\n=== VERIFICATION SUMMARY ===');
  console.table(summary);

  if (failures.length > 0) {
    console.error(`\nFOUND ${failures.length} FAILURES:\n`);
    for (const f of failures) {
      console.error(' -', f);
    }
    process.exit(1);
  }
  console.log('\nALL 5 COURSES PASSED 100% SCHEMA, SEQUENCE, SANDBOX (225 LESSONS + 25 STAGES), AND JUDGE (300 PROBLEM RUNS) CHECKS!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
