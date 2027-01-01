#!/usr/bin/env node
/**
 * Idempotently validates and batch-loads all 5 newly authored courses (Python,
 * JavaScript, TypeScript, Java, Go) from data/courses/<lang>/ into PostgreSQL:
 *   - public.courses (5 courses)
 *   - public.apprenticeship_programs (5 build challenges)
 *   - public.build_stages (25 progressive stages)
 *   - public.chapters (75 chapters)
 *   - public.steps (675 steps)
 *   - public.problems (100 interactive coding problems)
 *   - public.problem_test_cases (400 sample & hidden test cases)
 *   - public.course_items (100 problem links per course)
 *   - public.spellbook_cards (75 pattern/reference cards)
 *
 * Uses UNNEST / jsonb_to_recordset batch SQL per table so the full transaction
 * completes in a few seconds even over remote Supabase pooler connections.
 * Also clears cached Redis keys (`courses:*`, `routes:*`, `problems:*`, `folio:*`).
 *
 * Run from repo root:
 *   ./apps/api/node_modules/.bin/tsx data/courses/load-courses.mjs
 */

import dns from 'node:dns';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

import { parseCsv } from '../../apps/api/src/modules/core/utils/csv.util';
import {
  CONTENT_TYPE_SCHEMAS,
  stepContentUnion,
} from '../../apps/api/src/modules/admin/schemas/contentImport.schemas';

dns.setDefaultResultOrder('ipv4first');

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '../..');
const require = createRequire(import.meta.url);

const { Client } = require(
  require.resolve('pg', { paths: [path.join(REPO_ROOT, 'apps/api'), REPO_ROOT] })
);
const Redis = require(
  require.resolve('ioredis', { paths: [path.join(REPO_ROOT, 'apps/api'), REPO_ROOT] })
);

const FORGE_ORG_ID = '00000000-0000-0000-0000-00000000f0f0';

const COURSE_CONFIGS = [
  {
    lang: 'python',
    orderIndex: 10,
    shortPrefix: 'PY',
    durationDays: 30,
    defaultProgram: {
      slug: 'python-cli-service-builder',
      title: 'RoboPet & Snack Shop Python Builder',
      short_tagline:
        'Build a friendly RoboPet greeter, coin counter, quiz helper, and snack shop mini-app in Python.',
      description:
        'Five friendly beginner Python milestones growing from printing messages and counting pocket coins to lists, name-tag dictionaries, and a complete RoboPet Mini Shop.',
      difficulty_level: 'beginner',
      duration_days: 30,
      tech_stack: ['Python 3.12', 'Variables & Loops', 'Functions', 'Lists & Dicts', 'Mini Apps'],
      what_you_build:
        'A friendly interactive RoboPet Arcade & Snack Shop built step by step.',
      what_you_learn:
        'Printing, labelled variables, math, if-else decisions, loops, lists, functions, dictionaries, and error checks.',
      product_contract:
        'Every stage uses simple Python building blocks and passes straightforward input/output checks.',
    },
  },
  {
    lang: 'javascript',
    orderIndex: 11,
    shortPrefix: 'JS',
    durationDays: 21,
    defaultProgram: {
      slug: 'javascript-interactive-app',
      title: 'PixelDesk Mini Game & Scoreboard Builder',
      short_tagline:
        'Build a PixelDesk greeting printer, coin scoreboard, helper functions, and interactive quiz app in JavaScript.',
      description:
        'Five playful JavaScript stages starting with console messages and treasure-box variables, moving through loops and arrays up to a mini PixelDesk quiz board.',
      difficulty_level: 'beginner',
      duration_days: 21,
      tech_stack: ['JavaScript', 'Variables & Loops', 'Arrays', 'Objects', 'Mini Games'],
      what_you_build:
        'An interactive PixelDesk Scoreboard & Mini Quiz Game built step by step.',
      what_you_learn:
        'console.log, let/const, math, strings, if/else, loops, arrays, functions, objects, and try/catch.',
      product_contract:
        'All helper functions handle inputs cleanly and pass deterministic game checks.',
    },
  },
  {
    lang: 'typescript',
    orderIndex: 12,
    shortPrefix: 'TS',
    durationDays: 21,
    defaultProgram: {
      slug: 'typescript-payments-engine',
      title: 'Smart Snack Shop Helper in TypeScript',
      short_tagline:
        'Build a safe labelled-box calculator, pet card checker, and snack shop menu using TypeScript.',
      description:
        'Five beginner-friendly TypeScript stages using simple sticky labels (types) to catch typos early while building a Smart Sticker & Snack Shop Helper.',
      difficulty_level: 'beginner',
      duration_days: 21,
      tech_stack: ['TypeScript', 'Simple Types', 'Interfaces', 'Unions', 'Arrays'],
      what_you_build:
        'A type-safe Snack Shop & Sticker Club helper that catches wrong inputs before running.',
      what_you_learn:
        'string/number/boolean labels, typed functions, arrays, interfaces, optional fields, and safe checks.',
      product_contract:
        'Zero unsafe type escapes, clean typed helper functions, and verified shop calculations.',
    },
  },
  {
    lang: 'java',
    orderIndex: 13,
    shortPrefix: 'JV',
    durationDays: 28,
    defaultProgram: {
      slug: 'java-service-engine',
      title: 'Java Builder Workshop: Scoreboard & Sticker Bank',
      short_tagline:
        'Build your first Java greeting helper, pocket-money calculator, Pet class, and Sticker Bank.',
      description:
        'Five friendly Java workshop stages starting from simple variables and loops up to Pet classes, ArrayLists, HashMaps, and a Sticker Bank mini-app.',
      difficulty_level: 'beginner',
      duration_days: 28,
      tech_stack: ['Java 21', 'Variables & Loops', 'Methods', 'Classes', 'ArrayList & HashMap'],
      what_you_build:
        'A clean Class Scoreboard & Sticker Bank built from easy Java classes and methods.',
      what_you_learn:
        'int/String variables, if/else, loops, arrays, methods, classes/objects, ArrayList, HashMap, and try/catch.',
      product_contract:
        'All classes compile cleanly on Java 21 and keep helper methods easy to read and test.',
    },
  },
  {
    lang: 'go',
    orderIndex: 14,
    shortPrefix: 'GO',
    durationDays: 30,
    defaultProgram: {
      slug: 'go-concurrent-pokedex-aggregator',
      title: 'Go Gopher Mini Pokedex & Toy Tracker',
      short_tagline:
        'Build a Go greeting printer, slice checklist, map scoreboard, Pet struct, and Mini Pokedex finder.',
      description:
        'Five clean Go builder stages starting from simple fmt.Println and := boxes up to slices, maps, structs, helpful error checks, and a Mini Pokedex.',
      difficulty_level: 'beginner',
      duration_days: 30,
      tech_stack: ['Go 1.24', ':= Boxes', 'Loops & Slices', 'Maps & Structs', 'Mini CLI'],
      what_you_build:
        'A playful Mini Pokedex & Toy Tracker written in clean, simple Go.',
      what_you_learn:
        'fmt.Println, := shortcuts, loops, slices, maps, structs, simple errors, and friendly concurrency.',
      product_contract:
        'Every stage compiles under Go 1.24 and passes clean table checks.',
    },
  },
];

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  const raw = fs.readFileSync(filePath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim().replace(/^(['"])(.*)\1$/, '$2');
    if (!(key in process.env)) process.env[key] = val;
  }
}

function isLoopbackUrl(rawUrl) {
  if (!rawUrl) return false;
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    return host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]';
  } catch {
    return false;
  }
}

function buildPgSslConfig(databaseUrl) {
  if (databaseUrl && /[?&]sslmode=disable\b/i.test(databaseUrl)) return undefined;
  const explicitTls = Boolean(databaseUrl && /[?&]sslmode=(require|verify-ca|verify-full)\b/i.test(databaseUrl));
  if (isLoopbackUrl(databaseUrl) && !explicitTls) return undefined;
  const rejectEnv = process.env.DATABASE_SSL_REJECT_UNAUTHORIZED ?? process.env.PG_SSL_REJECT_UNAUTHORIZED;
  const requiresTls = Boolean(
    databaseUrl?.includes('supabase.co') ||
    databaseUrl?.includes('supabase.com') ||
    explicitTls ||
    rejectEnv !== undefined
  );
  if (!requiresTls) return undefined;
  return { rejectUnauthorized: rejectEnv !== 'false' };
}

function createPgClient(databaseUrl) {
  return new Client({
    connectionString: databaseUrl,
    keepAlive: true,
    keepAliveInitialDelayMillis: 5000,
    connectionTimeoutMillis: 15000,
    query_timeout: 30000,
    statement_timeout: 30000,
    ssl: buildPgSslConfig(databaseUrl),
  });
}

function slugify(title) {
  return String(title)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

function toPgDifficulty(rawDifficulty) {
  const val = String(rawDifficulty || 'beginner').toLowerCase();
  if (val === 'intermediate' || val === 'advanced' || val === 'mixed') return val;
  if (val === 'beginner_to_advanced' || val.includes('beginner')) return 'beginner';
  return 'beginner';
}

function toPgProgramDifficulty(rawDifficulty) {
  const val = String(rawDifficulty || 'beginner').toLowerCase();
  if (val === 'intermediate' || val === 'advanced') return val;
  return 'beginner';
}

function normalizeEstSeconds(rawMinutesOrSeconds) {
  const n = Number(rawMinutesOrSeconds || 1200);
  // Forge UI displays Math.round(est_minutes / 60); values < 180 represent minutes
  return n < 180 ? n * 60 : n;
}

function parseAndValidateCsv(filePath, contentType) {
  const csvText = fs.readFileSync(filePath, 'utf8');
  const rows = parseCsv(csvText);
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Error(`Empty CSV at ${filePath}`);
  }
  const rowSchema = CONTENT_TYPE_SCHEMAS[contentType];
  if (!rowSchema) throw new Error(`Unknown schema type: ${contentType}`);

  return rows.map((raw, idx) => {
    const res = rowSchema.safeParse(raw);
    if (!res.success) {
      throw new Error(
        `Validation failed in ${filePath} row ${idx + 2}: ${JSON.stringify(res.error.flatten().fieldErrors)}`
      );
    }
    const data = res.data;
    if (contentType === 'chapter_steps') {
      const contentObj = JSON.parse(data.step_content_json);
      const stepRes = stepContentUnion.safeParse(contentObj);
      if (!stepRes.success) {
        throw new Error(
          `Step content schema failed in ${filePath} row ${idx + 2}: ${JSON.stringify(stepRes.error.flatten())}`
        );
      }
      if (contentObj.step_type !== data.step_type) {
        throw new Error(
          `Step type mismatch in ${filePath} row ${idx + 2}: column=${data.step_type} json=${contentObj.step_type}`
        );
      }
    }
    return data;
  });
}

function loadCoursePackage(cfg) {
  const dir = path.join(__dirname, cfg.lang);
  const bundle = JSON.parse(fs.readFileSync(path.join(dir, 'course_bundle.json'), 'utf8'));

  const chaptersMeta = parseAndValidateCsv(path.join(dir, 'chapters_meta.csv'), 'chapters_meta');
  const chapterSteps = parseAndValidateCsv(path.join(dir, 'chapter_steps.csv'), 'chapter_steps');
  const problems = parseAndValidateCsv(path.join(dir, 'problems.csv'), 'problems');
  const buildStages = parseAndValidateCsv(path.join(dir, 'build_stages.csv'), 'build_stages');

  const bundleProbMap = new Map();
  for (const bp of bundle.problems || []) {
    if (bp?.title) bundleProbMap.set(slugify(bp.title), bp);
    if (bp?.slug) bundleProbMap.set(bp.slug, bp);
  }
  const bundleStageMap = new Map();
  for (const bs of bundle.build_stages || []) {
    if (bs?.stage_number != null) bundleStageMap.set(Number(bs.stage_number), bs);
  }

  return {
    cfg,
    bundle,
    chaptersMeta,
    chapterSteps,
    problems,
    buildStages,
    bundleProbMap,
    bundleStageMap,
  };
}

async function main() {
  loadEnvFile(path.join(REPO_ROOT, 'apps/api/.env'));
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is not configured in apps/api/.env or environment');
  }

  console.log('1/4 Validating all 5 course directories against live API Zod schemas...');
  const packages = COURSE_CONFIGS.map(loadCoursePackage);
  console.log(
    `    Validated ${packages.length} courses: ${packages
      .map(
        (p) =>
          `${p.cfg.lang}(ch=${p.chaptersMeta.length}, steps=${p.chapterSteps.length}, probs=${p.problems.length}, stages=${p.buildStages.length}, cards=${(p.bundle.spellbook_cards || []).length})`
      )
      .join(', ')}`
  );

  const client = createPgClient(databaseUrl);
  await client.connect();

  let spellbookOrderCounter = 100;
  const loadedCourseSummaries = [];
  const allLoadedProblemSlugs = [];

  try {
    console.log('2/4 Batch-upserting courses, programs, stages, chapters, steps, problems, test_cases, course_items & Folio cards...');
    await client.query('BEGIN');

    // Keep baseline 8 core problems untouched; assign new order_index cleanly from 9+
    const baseMaxRes = await client.query(
      `SELECT COALESCE(MAX(order_index), 0)::int AS max_order
       FROM public.problems
       WHERE owner_org_id = $1 AND order_index <= 8`,
      [FORGE_ORG_ID]
    );
    let nextProblemOrder = Math.max(Number(baseMaxRes.rows[0]?.max_order || 8) + 1, 9);

    for (const pkg of packages) {
      const { cfg, bundle, chaptersMeta, chapterSteps, problems, buildStages, bundleProbMap, bundleStageMap } = pkg;
      const c = bundle.course || {};
      const ap = { ...cfg.defaultProgram, ...(bundle.apprenticeship_program || {}) };

      const courseMeta = {
        ...(c.meta || {}),
        language: cfg.lang,
        narrative_theme: c.theme || c.meta?.narrative_theme || null,
        program_slug: ap.slug,
        est_hours:
          c.estimated_hours ??
          c.meta?.est_hours ??
          Math.round(chaptersMeta.reduce((a, x) => a + normalizeEstSeconds(x.est_minutes), 0) / 3600),
        level_range: c.level_range || c.difficulty_range || 'Class 5 Beginner - Builder',
        provenance_count: (bundle.provenance_sources || []).length,
        w3schools_bootdev_pedagogy: true,
      };

      const courseRes = await client.query(
        `INSERT INTO public.courses (
           title, slug, description, type, duration_days, difficulty_level,
           is_premium, is_published, item_count, order_index,
           owner_org_id, visibility, route_id, track_order, meta
         ) VALUES ($1, $2, $3, 'zero_to_hero', $4, $5, $6, true, $7, $8, $9, 'public', NULL, 0, $10::jsonb)
         ON CONFLICT (slug) DO UPDATE SET
           title = EXCLUDED.title,
           description = EXCLUDED.description,
           type = EXCLUDED.type,
           duration_days = EXCLUDED.duration_days,
           difficulty_level = EXCLUDED.difficulty_level,
           is_premium = EXCLUDED.is_premium,
           is_published = EXCLUDED.is_published,
           item_count = EXCLUDED.item_count,
           order_index = EXCLUDED.order_index,
           visibility = EXCLUDED.visibility,
           meta = EXCLUDED.meta,
           deleted_at = NULL,
           updated_at = now()
         RETURNING id, slug`,
        [
          c.title,
          c.slug,
          c.description || '',
          c.duration_days ?? cfg.durationDays,
          toPgDifficulty(c.difficulty_level),
          Boolean(c.is_premium),
          chaptersMeta.length,
          cfg.orderIndex,
          FORGE_ORG_ID,
          JSON.stringify(courseMeta),
        ]
      );
      const courseId = courseRes.rows[0].id;

      const progRes = await client.query(
        `INSERT INTO public.apprenticeship_programs (
           title, slug, description, duration_days, price_inr, tech_stack,
           difficulty_level, total_projects, status, program_type, is_free,
           short_tagline, what_you_build, what_you_learn,
           supported_languages, available_modes, default_mode, product_contract
         ) VALUES (
           $1, $2, $3, $4, 0, $5::text[],
           $6, $7, 'live', 'build_challenge', true,
           $8, $9, $10,
           $11::text[], ARRAY['editor', 'traditional']::text[], 'editor', $12
         )
         ON CONFLICT (slug) DO UPDATE SET
           title = EXCLUDED.title,
           description = EXCLUDED.description,
           duration_days = EXCLUDED.duration_days,
           tech_stack = EXCLUDED.tech_stack,
           difficulty_level = EXCLUDED.difficulty_level,
           total_projects = EXCLUDED.total_projects,
           status = EXCLUDED.status,
           program_type = EXCLUDED.program_type,
           is_free = EXCLUDED.is_free,
           short_tagline = EXCLUDED.short_tagline,
           what_you_build = EXCLUDED.what_you_build,
           what_you_learn = EXCLUDED.what_you_learn,
           supported_languages = EXCLUDED.supported_languages,
           available_modes = EXCLUDED.available_modes,
           default_mode = EXCLUDED.default_mode,
           product_contract = EXCLUDED.product_contract,
           updated_at = now()
         RETURNING id, slug`,
        [
          ap.title,
          ap.slug,
          ap.description || '',
          ap.duration_days || cfg.durationDays,
          Array.isArray(ap.tech_stack) && ap.tech_stack.length ? ap.tech_stack : [cfg.lang],
          toPgProgramDifficulty(ap.difficulty_level),
          buildStages.length,
          ap.short_tagline || c.subtitle || c.title,
          ap.what_you_build || cfg.defaultProgram.what_you_build,
          ap.what_you_learn || cfg.defaultProgram.what_you_learn,
          Array.isArray(ap.supported_languages) && ap.supported_languages.length
            ? ap.supported_languages
            : [cfg.lang],
          ap.product_contract || cfg.defaultProgram.product_contract,
        ]
      );
      const programId = progRes.rows[0].id;

      // Batch upsert build_stages
      const stagePayload = buildStages.map((stage) => {
        const bStage = bundleStageMap.get(Number(stage.stage_number)) || {};
        const starterFiles =
          bStage.starter_files && typeof bStage.starter_files === 'object' && !Array.isArray(bStage.starter_files)
            ? bStage.starter_files
            : {};
        const solutionFiles =
          bStage.solution_files && typeof bStage.solution_files === 'object' && !Array.isArray(bStage.solution_files)
            ? bStage.solution_files
            : {};
        const acceptanceContract =
          bStage.acceptance_contract && typeof bStage.acceptance_contract === 'object'
            ? { ...bStage.acceptance_contract }
            : bStage.evaluation
            ? { evaluation: bStage.evaluation }
            : {};
        if (bStage.evaluation && !acceptanceContract.evaluation) {
          acceptanceContract.evaluation = bStage.evaluation;
        }
        if (Array.isArray(bStage.lessons)) acceptanceContract.lessons = bStage.lessons;
        if (bStage.workspace_config) acceptanceContract.workspace_config = bStage.workspace_config;
        if (bStage.short_docs_md) acceptanceContract.short_docs_md = bStage.short_docs_md;
        if (bStage.tutorial_md) acceptanceContract.tutorial_md = bStage.tutorial_md;
        if (bStage.doc_blocks) acceptanceContract.doc_blocks = bStage.doc_blocks;
        if (bStage.visualizer) acceptanceContract.visualizer = bStage.visualizer;
        return {
          program_id: programId,
          stage_number: stage.stage_number,
          short_id: `${cfg.shortPrefix}${stage.stage_number}`,
          title: stage.title,
          difficulty: stage.difficulty,
          description: stage.instructions.slice(0, 240),
          instructions: stage.instructions,
          code_example: stage.code_example || '',
          hints: Array.isArray(stage.hints) ? stage.hints : [],
          test_command: stage.test_command || '',
          docker_test_image: stage.docker_test_image || '',
          timeout_seconds: stage.timeout_seconds ?? 120,
          expected_exit_code: stage.expected_exit_code ?? 0,
          sort_order: stage.stage_number * 10,
          stage_kind: bStage.stage_kind === 'break_round' ? 'break_round' : 'project_stage',
          access_tier: bStage.access_tier === 'paid' ? 'paid' : 'free',
          starter_files: starterFiles,
          solution_files: solutionFiles,
          contract_markdown: bStage.contract_markdown || '',
          acceptance_contract: acceptanceContract,
          estimated_minutes: bStage.estimated_minutes ?? 15,
        };
      });

      const stageRes = await client.query(
        `INSERT INTO public.build_stages (
           program_id, stage_number, short_id, title, difficulty, description,
           instructions, code_example, hints, test_command, docker_test_image,
           timeout_seconds, expected_exit_code, sort_order, verification_type,
           stage_kind, access_tier, starter_files, solution_files,
           contract_markdown, acceptance_contract, estimated_minutes, is_active
         )
         SELECT
           r.program_id, r.stage_number, r.short_id, r.title, r.difficulty, r.description,
           r.instructions, r.code_example, r.hints, r.test_command, r.docker_test_image,
           r.timeout_seconds, r.expected_exit_code, r.sort_order, 'docker_test',
           r.stage_kind, r.access_tier, r.starter_files, r.solution_files,
           r.contract_markdown, r.acceptance_contract, r.estimated_minutes, true
         FROM jsonb_to_recordset($1::jsonb) AS r(
           program_id uuid,
           stage_number int,
           short_id text,
           title text,
           difficulty text,
           description text,
           instructions text,
           code_example text,
           hints jsonb,
           test_command text,
           docker_test_image text,
           timeout_seconds int,
           expected_exit_code int,
           sort_order int,
           stage_kind text,
           access_tier text,
           starter_files jsonb,
           solution_files jsonb,
           contract_markdown text,
           acceptance_contract jsonb,
           estimated_minutes int
         )
         ON CONFLICT (program_id, stage_number) DO UPDATE SET
           short_id = EXCLUDED.short_id,
           title = EXCLUDED.title,
           difficulty = EXCLUDED.difficulty,
           description = EXCLUDED.description,
           instructions = EXCLUDED.instructions,
           code_example = EXCLUDED.code_example,
           hints = EXCLUDED.hints,
           test_command = EXCLUDED.test_command,
           docker_test_image = EXCLUDED.docker_test_image,
           timeout_seconds = EXCLUDED.timeout_seconds,
           expected_exit_code = EXCLUDED.expected_exit_code,
           sort_order = EXCLUDED.sort_order,
           stage_kind = EXCLUDED.stage_kind,
           access_tier = EXCLUDED.access_tier,
           starter_files = EXCLUDED.starter_files,
           solution_files = EXCLUDED.solution_files,
           contract_markdown = EXCLUDED.contract_markdown,
           acceptance_contract = EXCLUDED.acceptance_contract,
           estimated_minutes = EXCLUDED.estimated_minutes,
           is_active = true,
           updated_at = now()
         RETURNING id, stage_number`,
        [JSON.stringify(stagePayload)]
      );
      const stageIdByNum = new Map(stageRes.rows.map((r) => [Number(r.stage_number), r.id]));

      // Ensure build_challenge_languages has an entry for this program's language
      const firstDockerImg = buildStages[0]?.docker_test_image || null;
      await client.query(
        `INSERT INTO public.build_challenge_languages (
           program_id, language, starter_repo_url, docker_test_image, setup_instructions
         ) VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (program_id, language) DO UPDATE SET
           starter_repo_url = EXCLUDED.starter_repo_url,
           docker_test_image = EXCLUDED.docker_test_image,
           setup_instructions = EXCLUDED.setup_instructions`,
        [
          programId,
          cfg.lang,
          `https://github.com/learning-haven/${ap.slug}`,
          firstDockerImg,
          `Run tests directly inside the Forge browser IDE (${cfg.lang}).`,
        ]
      );

      // Batch upsert all 15 chapters (est_minutes stored in seconds cleanly)
      const chPayload = chaptersMeta
        .slice()
        .sort((a, b) => a.chapter_number - b.chapter_number)
        .map((ch) => ({
          course_id: courseId,
          chapter_number: ch.chapter_number,
          title: ch.title,
          topic_tag: ch.topic_tag || null,
          difficulty: ch.difficulty || 'BEGINNER',
          story_hook: ch.story_hook || null,
          whatsapp_msg: ch.whatsapp_msg || null,
          est_minutes: normalizeEstSeconds(ch.est_minutes),
        }));

      const chRes = await client.query(
        `INSERT INTO public.chapters (
           course_id, chapter_number, title, topic_tag, difficulty,
           story_hook, whatsapp_msg, est_minutes, is_active, content_version
         )
         SELECT
           r.course_id, r.chapter_number, r.title, r.topic_tag, r.difficulty,
           r.story_hook, r.whatsapp_msg, r.est_minutes, true, 1
         FROM jsonb_to_recordset($1::jsonb) AS r(
           course_id uuid,
           chapter_number int,
           title text,
           topic_tag text,
           difficulty text,
           story_hook text,
           whatsapp_msg text,
           est_minutes int
         )
         ON CONFLICT (course_id, chapter_number) DO UPDATE SET
           title = EXCLUDED.title,
           topic_tag = EXCLUDED.topic_tag,
           difficulty = EXCLUDED.difficulty,
           story_hook = EXCLUDED.story_hook,
           whatsapp_msg = EXCLUDED.whatsapp_msg,
           est_minutes = EXCLUDED.est_minutes,
           is_active = true
         RETURNING id, chapter_number`,
        [JSON.stringify(chPayload)]
      );

      const chapterIdByNum = new Map(chRes.rows.map((r) => [Number(r.chapter_number), r.id]));
      const chapterIds = chRes.rows
        .slice()
        .sort((a, b) => Number(a.chapter_number) - Number(b.chapter_number))
        .map((r) => r.id);

      // Batch upsert all steps and remove stale steps beyond each chapter's max step_number
      const maxStepByCh = new Map();
      const chStageLinkPayload = [];
      const chapterStageLinks = new Map();
      for (const id of chapterIds) chapterStageLinks.set(id, null);

      const stepPayload = chapterSteps.map((s) => {
        const chId = chapterIdByNum.get(s.chapter_number);
        const parsedContent = JSON.parse(s.step_content_json);
        const { step_type: _discrim, ...contentBody } = parsedContent;
        const prevMax = maxStepByCh.get(chId) ?? 0;
        if (s.step_number > prevMax) maxStepByCh.set(chId, s.step_number);
        if (s.step_type === 'project_stage' && contentBody.stage_number) {
          chapterStageLinks.set(chId, stageIdByNum.get(Number(contentBody.stage_number)) || null);
        }
        return {
          chapter_id: chId,
          step_number: s.step_number,
          type: s.step_type,
          title: s.step_title,
          content: contentBody,
        };
      });

      const maxStepRows = Array.from(maxStepByCh.entries()).map(([chapter_id, max_step]) => ({
        chapter_id,
        max_step,
      }));
      await client.query(
        `DELETE FROM public.steps s
         USING jsonb_to_recordset($1::jsonb) AS m(chapter_id uuid, max_step int)
         WHERE s.chapter_id = m.chapter_id AND s.step_number > m.max_step`,
        [JSON.stringify(maxStepRows)]
      );

      for (const [chapter_id, project_stage_id] of chapterStageLinks.entries()) {
        chStageLinkPayload.push({ chapter_id, project_stage_id });
      }
      await client.query(
        `UPDATE public.chapters c
         SET project_stage_id = l.project_stage_id
         FROM jsonb_to_recordset($1::jsonb) AS l(chapter_id uuid, project_stage_id uuid)
         WHERE c.id = l.chapter_id`,
        [JSON.stringify(chStageLinkPayload)]
      );

      await client.query(
        `INSERT INTO public.steps (
           chapter_id, step_number, type, title, content, step_version
         )
         SELECT r.chapter_id, r.step_number, r.type, r.title, r.content, 1
         FROM jsonb_to_recordset($1::jsonb) AS r(
           chapter_id uuid,
           step_number int,
           type text,
           title text,
           content jsonb
         )
         ON CONFLICT (chapter_id, step_number) DO UPDATE SET
           type = EXCLUDED.type,
           title = EXCLUDED.title,
           content = EXCLUDED.content`,
        [JSON.stringify(stepPayload)]
      );

      // Batch upsert all 20 problems + return IDs for test cases & course_items
      const probPayload = problems.map((p, idx) => {
        const probSlug = slugify(p.title);
        allLoadedProblemSlugs.push(probSlug);
        const bProb = bundleProbMap.get(probSlug);
        const starterCodeObj =
          bProb?.starter_code && typeof bProb.starter_code === 'string'
            ? { [cfg.lang]: bProb.starter_code }
            : bProb?.starter_code && typeof bProb.starter_code === 'object'
              ? bProb.starter_code
              : {};
        const solutionCodeObj =
          bProb?.solution_code && typeof bProb.solution_code === 'string'
            ? { [cfg.lang]: bProb.solution_code }
            : bProb?.solution_code && typeof bProb.solution_code === 'object'
              ? bProb.solution_code
              : {};

        return {
          slug: probSlug,
          title: p.title,
          description: p.description,
          difficulty: p.difficulty,
          topic: p.topic,
          companies: Array.isArray(p.companies) ? p.companies : [],
          hints: Array.isArray(p.hints) ? p.hints : [],
          time_complexity: p.time_complexity || '',
          space_complexity: p.space_complexity || '',
          is_premium: Boolean(p.is_premium),
          required_plan: p.is_premium ? 'pro' : 'free',
          order_index: nextProblemOrder++,
          starter_code: starterCodeObj,
          solution_code: solutionCodeObj,
          owner_org_id: FORGE_ORG_ID,
          chapter_hint: Number(bProb?.chapter_number ?? bProb?.chapter ?? Math.min(15, idx + 1)),
        };
      });

      const probRes = await client.query(
        `INSERT INTO public.problems (
           slug, title, description, difficulty, topic,
           companies, hints, time_complexity, space_complexity,
           is_premium, required_plan, order_index,
           starter_code, solution_code, judge_config,
           owner_org_id, visibility
         )
         SELECT
           r.slug, r.title, r.description, r.difficulty, r.topic,
           COALESCE((SELECT array_agg(x) FROM jsonb_array_elements_text(r.companies) AS x), '{}'::text[]),
           COALESCE((SELECT array_agg(x) FROM jsonb_array_elements_text(r.hints) AS x), '{}'::text[]),
           r.time_complexity, r.space_complexity,
           r.is_premium, r.required_plan, r.order_index,
           r.starter_code, r.solution_code, '{"compare":"exact"}'::jsonb,
           r.owner_org_id, 'public'::content_visibility
         FROM jsonb_to_recordset($1::jsonb) AS r(
           slug text,
           title text,
           description text,
           difficulty text,
           topic text,
           companies jsonb,
           hints jsonb,
           time_complexity text,
           space_complexity text,
           is_premium boolean,
           required_plan text,
           order_index int,
           starter_code jsonb,
           solution_code jsonb,
           owner_org_id uuid
         )
         ON CONFLICT (slug) DO UPDATE SET
           title = EXCLUDED.title,
           description = EXCLUDED.description,
           difficulty = EXCLUDED.difficulty,
           topic = EXCLUDED.topic,
           companies = EXCLUDED.companies,
           hints = EXCLUDED.hints,
           time_complexity = EXCLUDED.time_complexity,
           space_complexity = EXCLUDED.space_complexity,
           is_premium = EXCLUDED.is_premium,
           required_plan = EXCLUDED.required_plan,
           order_index = EXCLUDED.order_index,
           starter_code = CASE
             WHEN EXCLUDED.starter_code <> '{}'::jsonb THEN EXCLUDED.starter_code
             ELSE public.problems.starter_code
           END,
           solution_code = CASE
             WHEN EXCLUDED.solution_code <> '{}'::jsonb THEN EXCLUDED.solution_code
             ELSE public.problems.solution_code
           END,
           judge_config = EXCLUDED.judge_config,
           visibility = 'public',
           deleted_at = NULL
         RETURNING id, slug`,
        [JSON.stringify(probPayload)]
      );

      const probIdBySlug = new Map(probRes.rows.map((r) => [r.slug, r.id]));
      const probIds = probRes.rows.map((r) => r.id);

      // Replace test cases cleanly for all 20 problems of this course
      const testCasePayload = [];
      for (const p of probPayload) {
        const pid = probIdBySlug.get(p.slug);
        const bProb = bundleProbMap.get(p.slug);
        const rawCases = Array.isArray(bProb?.test_cases) ? bProb.test_cases : [];
        rawCases.forEach((tc, tcIdx) => {
          testCasePayload.push({
            problem_id: pid,
            input: String(tc.input ?? ''),
            expected_output: String(tc.expected_output ?? tc.output ?? ''),
            is_sample: Boolean(tc.is_sample),
            explanation: tc.explanation ? String(tc.explanation) : null,
            sort_order: tcIdx + 1,
          });
        });
      }

      if (probIds.length > 0) {
        await client.query(`DELETE FROM public.problem_test_cases WHERE problem_id = ANY($1::uuid[])`, [probIds]);
      }
      if (testCasePayload.length > 0) {
        await client.query(
          `INSERT INTO public.problem_test_cases (
             problem_id, input, expected_output, is_sample, explanation, sort_order
           )
           SELECT r.problem_id, r.input, r.expected_output, r.is_sample, r.explanation, r.sort_order
           FROM jsonb_to_recordset($1::jsonb) AS r(
             problem_id uuid,
             input text,
             expected_output text,
             is_sample boolean,
             explanation text,
             sort_order int
           )`,
          [JSON.stringify(testCasePayload)]
        );
      }

      // Replace course_items cleanly linking this course's 20 problems
      await client.query(`DELETE FROM public.course_items WHERE course_id = $1`, [courseId]);
      const courseItemPayload = probPayload.map((p, idx) => ({
        course_id: courseId,
        problem_id: probIdBySlug.get(p.slug),
        day_number: p.chapter_hint,
        title: p.title,
        description: p.description.slice(0, 240),
        section: p.topic,
        order_index: idx + 1,
        is_milestone: idx === 4 || idx === 9 || idx === 14 || idx === 19,
      }));
      await client.query(
        `INSERT INTO public.course_items (
           course_id, problem_id, day_number, title, description, section, order_index, is_milestone
         )
         SELECT r.course_id, r.problem_id, r.day_number, r.title, r.description, r.section, r.order_index, r.is_milestone
         FROM jsonb_to_recordset($1::jsonb) AS r(
           course_id uuid,
           problem_id uuid,
           day_number int,
           title text,
           description text,
           section text,
           order_index int,
           is_milestone boolean
         )`,
        [JSON.stringify(courseItemPayload)]
      );

      // Replace stale spellbook cards for this course and upsert current 15
      const cardPayload = (bundle.spellbook_cards || []).map((sc) => {
        spellbookOrderCounter += 1;
        return {
          slug: sc.slug,
          course_id: courseId,
          chapter_number: Number(sc.chapter_number) || 1,
          title: sc.title,
          category: sc.category || 'Fundamentals',
          summary_md: sc.summary_md || '',
          code_snippet: sc.code_snippet || null,
          language: sc.language || cfg.lang,
          order_index: spellbookOrderCounter,
        };
      });
      const currentCardSlugs = cardPayload.map((x) => x.slug);
      await client.query(
        `DELETE FROM public.spellbook_cards WHERE course_id = $1 AND NOT (slug = ANY($2::text[]))`,
        [courseId, currentCardSlugs]
      );

      await client.query(
        `INSERT INTO public.spellbook_cards (
           slug, course_id, chapter_number, title, category,
           summary_md, code_snippet, language, order_index
         )
         SELECT
           r.slug, r.course_id, r.chapter_number, r.title, r.category,
           r.summary_md, r.code_snippet, r.language, r.order_index
         FROM jsonb_to_recordset($1::jsonb) AS r(
           slug text,
           course_id uuid,
           chapter_number int,
           title text,
           category text,
           summary_md text,
           code_snippet text,
           language text,
           order_index int
         )
         ON CONFLICT (slug) DO UPDATE SET
           course_id = EXCLUDED.course_id,
           chapter_number = EXCLUDED.chapter_number,
           title = EXCLUDED.title,
           category = EXCLUDED.category,
           summary_md = EXCLUDED.summary_md,
           code_snippet = EXCLUDED.code_snippet,
           language = EXCLUDED.language,
           order_index = EXCLUDED.order_index`,
        [JSON.stringify(cardPayload)]
      );

      loadedCourseSummaries.push({
        lang: cfg.lang,
        courseId,
        courseSlug: courseRes.rows[0].slug,
        firstChapterId: chapterIds[0],
        programId,
        programSlug: progRes.rows[0].slug,
        testCasesLoaded: testCasePayload.length,
      });
      console.log(
        `    Loaded ${cfg.lang}: ${courseRes.rows[0].slug} (${chaptersMeta.length} ch, ${stepPayload.length} steps, ${probPayload.length} probs, ${testCasePayload.length} test cases, ${stagePayload.length} stages, ${cardPayload.length} cards)`
      );
    }

    // Remove older non-judged course problems (>= order 9) no longer in current 5 courses
    const pruned = await client.query(
      `DELETE FROM public.problems
       WHERE owner_org_id = $1 AND order_index >= 9 AND NOT (slug = ANY($2::text[]))
       RETURNING slug`,
      [FORGE_ORG_ID, allLoadedProblemSlugs]
    );
    if (pruned.rows.length > 0) {
      console.log(`    Cleaned up ${pruned.rows.length} superseded problem(s) from earlier draft.`);
    }

    await client.query('COMMIT');
    console.log('    Postgres transaction committed cleanly.');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('Load aborted; transaction rolled back:', err);
    throw err;
  } finally {
    await client.end().catch(() => {});
  }

  console.log('3/4 Invalidating API Redis caches...');
  const redisUrl = process.env.REDIS_URL || 'redis://localhost:6379';
  const redis = new Redis(redisUrl, {
    maxRetriesPerRequest: 1,
    connectTimeout: 3000,
    lazyConnect: true,
  });
  try {
    await redis.connect();
    const patterns = ['courses:*', 'routes:*', 'problems:*', 'folio:*', 'build*'];
    let deletedTotal = 0;
    for (const pat of patterns) {
      const keys = await redis.keys(pat);
      if (keys.length > 0) {
        deletedTotal += await redis.del(...keys);
      }
    }
    console.log(`    Cleared ${deletedTotal} Redis cache key(s).`);
  } catch (err) {
    console.warn(`    Redis cache clear skipped (${err.message}).`);
  } finally {
    redis.disconnect();
  }

  console.log('4/4 Verifying committed rows in PostgreSQL...');
  const verifyClient = createPgClient(databaseUrl);
  await verifyClient.connect();
  try {
    const counts = await verifyClient.query(`
      SELECT
        (SELECT COUNT(*)::int FROM public.courses WHERE is_published = true AND deleted_at IS NULL AND visibility = 'public') AS public_courses,
        (SELECT COUNT(*)::int FROM public.chapters) AS total_chapters,
        (SELECT COUNT(*)::int FROM public.steps) AS total_steps,
        (SELECT COUNT(*)::int FROM public.problems WHERE deleted_at IS NULL AND owner_org_id = '${FORGE_ORG_ID}' AND visibility = 'public') AS public_problems,
        (SELECT COUNT(*)::int FROM public.problem_test_cases) AS total_test_cases,
        (SELECT COUNT(*)::int FROM public.course_items) AS total_course_items,
        (SELECT COUNT(*)::int FROM public.apprenticeship_programs WHERE program_type = 'build_challenge' AND status = 'live') AS live_build_challenges,
        (SELECT COUNT(*)::int FROM public.build_stages) AS total_build_stages,
        (SELECT COUNT(*)::int FROM public.spellbook_cards) AS total_spellbook_cards
    `);
    console.log('    DB Totals:', counts.rows[0]);

    const perCourse = await verifyClient.query(
      `SELECT c.slug, c.difficulty_level, c.order_index,
              COUNT(DISTINCT ch.id)::int AS chapters,
              COUNT(DISTINCT s.id)::int AS steps,
              (SELECT COUNT(*)::int FROM public.course_items ci WHERE ci.course_id = c.id) AS course_items,
              (SELECT COUNT(*)::int FROM public.spellbook_cards sc WHERE sc.course_id = c.id) AS spellbook_cards
       FROM public.courses c
       LEFT JOIN public.chapters ch ON ch.course_id = c.id
       LEFT JOIN public.steps s ON s.chapter_id = ch.id
       WHERE c.slug = ANY($1::text[])
       GROUP BY c.id, c.slug, c.difficulty_level, c.order_index
       ORDER BY c.order_index ASC`,
      [loadedCourseSummaries.map((x) => x.courseSlug)]
    );
    console.table(perCourse.rows);

    console.log('Loaded Course Chapter-1 Guest Preview Targets:');
    console.table(loadedCourseSummaries);
  } finally {
    await verifyClient.end().catch(() => {});
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
