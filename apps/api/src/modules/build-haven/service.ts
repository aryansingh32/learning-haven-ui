import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { supabase, pool } from '../../config/database';
import logger from '../../config/logger';
import { GitHubService } from '../github/github.service';
import { EntitlementsService } from '../entitlements/entitlements.service';
import { CourseAccessService } from '../learning/services/courseAccess.service';
import { validateBuildLanguageConfig } from './validation';
import { CreateBuildChallengeInput, CreateBuildStageInput, UpsertLanguageInput, UpdateBuildChallengeInput, UpdateBuildStageInput, VibeVerificationResult, Journey, AcceptanceContract } from './types';
import { runVibeVerification, SubmissionUrlError, VibeBusyError } from './vibeVerifier';
import { runDeclarativeChallengeSandbox, runPaymentsProjectSandbox, SandboxFailureCategory } from './sandboxRunner';

const PUBLIC_STAGE_COLUMNS =
  'id, program_id, stage_number, short_id, title, difficulty, description, instructions, code_example, hints, timeout_seconds, verification_type, acceptance_contract, estimated_minutes, docs_url, concepts_content, image_url, is_active, sort_order, stage_kind, access_tier, stage_version, starter_files, contract_markdown, break_config, created_at, updated_at';

function sanitizeBreakConfig(raw: unknown, includeAnswers = false): Record<string, unknown> {
  if (!raw || typeof raw !== 'object') return {};
  const cfg = raw as Record<string, unknown>;
  if (!Array.isArray(cfg.explainQuestions)) return { ...cfg };
  return {
    ...cfg,
    explainQuestions: cfg.explainQuestions.map((q: any) => {
      if (!q || typeof q !== 'object') return q;
      if (includeAnswers) return q;
      const { correctIndex: _ci, correct_index: _ci2, explanation: _ex, ...safe } = q;
      return safe;
    }),
  };
}

async function readSnapshotFromWorkdir(workdir: string): Promise<Record<string, string>> {
  const files: Record<string, string> = {};
  const skip = new Set(['.git', 'node_modules', 'dist', 'build']);
  async function walk(dir: string, prefix = '') {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (skip.has(entry.name)) continue;
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      const full = path.join(dir, entry.name);
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) {
        await walk(full, rel);
      } else if (entry.isFile() && Object.keys(files).length < 64) {
        const stat = await fs.stat(full);
        if (stat.size <= 150_000) {
          files[rel] = await fs.readFile(full, 'utf8');
        }
      }
    }
  }
  await walk(workdir);
  return files;
}

const MAX_OUTPUT_BYTES = 1024 * 1024;
const TRUNCATION_MARKER = '\n[output truncated at 1 MB]\n';
const CONTAINER_NAME_RE = /^bh-verify-[0-9a-f-]+$/i;
const GITHUB_REPO_RE = /^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/;
const COMMIT_HASH_RE = /^[0-9a-fA-F]{7,40}$/;
const BADGE_USERNAME_RE = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,38}$/;
const BADGE_SLUG_RE = /^[a-z0-9][a-z0-9-]{0,127}$/i;

const inFlightVibeEnrollments = new Set<string>();

interface OutputAccumulator {
  text: string;
  bytes: number;
  truncated: boolean;
}

function createOutputAccumulator(): OutputAccumulator {
  return { text: '', bytes: 0, truncated: false };
}

function appendOutput(acc: OutputAccumulator, chunk: Buffer | string): void {
  if (acc.truncated) return;
  const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), 'utf8');
  const remaining = MAX_OUTPUT_BYTES - acc.bytes;
  if (buf.length <= remaining) {
    acc.text += buf.toString('utf8');
    acc.bytes += buf.length;
  } else {
    if (remaining > 0) {
      acc.text += buf.subarray(0, remaining).toString('utf8');
      acc.bytes += remaining;
    }
    acc.text += TRUNCATION_MARKER;
    acc.truncated = true;
  }
}

function escapeXml(value: string): string {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function omitWebhookSecret<T>(record: T): T {
  if (!record || typeof record !== 'object') return record;
  const { webhook_secret: _secret, ...rest } = record as Record<string, unknown>;
  return rest as T;
}

function stripLessonSecrets(lesson: any, includeSolution = false) {
  if (!lesson || typeof lesson !== 'object') return lesson;
  const { evaluation: ev, solution_files: sol, ...rest } = lesson;
  const hasSol = Boolean(sol && typeof sol === 'object' && Object.keys(sol).length > 0);
  const safeEval =
    ev && typeof ev === 'object'
      ? {
          mode: ev.mode,
          language: ev.language,
          entry_file: ev.entry_file,
          fn_name: ev.fn_name,
          run_cases: Array.isArray(ev.run_cases) ? ev.run_cases : undefined,
        }
      : undefined;
  return {
    ...rest,
    ...(hasSol ? { has_solution: true } : {}),
    ...(includeSolution && hasSol ? { solution_files: sol } : {}),
    ...(safeEval ? { evaluation: safeEval } : {}),
  };
}

function sanitizeAcceptanceContract(contract: unknown, includeSolution = false): AcceptanceContract {
  if (!contract || typeof contract !== 'object') return {};
  const raw = contract as AcceptanceContract;
  const sanitized: AcceptanceContract = { ...raw };
  if (sanitized.evaluation && typeof sanitized.evaluation === 'object') {
    const ev = sanitized.evaluation as Record<string, unknown>;
    sanitized.evaluation = {
      mode: ev.mode,
      language: ev.language,
      entry_file: ev.entry_file,
      fn_name: ev.fn_name,
      run_cases: Array.isArray(ev.run_cases) ? ev.run_cases : undefined,
    };
  }
  if (Array.isArray(raw.lessons)) {
    sanitized.lessons = raw.lessons.map((l) => stripLessonSecrets(l, includeSolution));
  }
  if (Array.isArray(raw.journeys)) {
    sanitized.journeys = raw.journeys
      .filter((journey) => journey && journey.public !== false)
      .map((journey) => ({
        ...journey,
        steps: Array.isArray(journey.steps)
          ? journey.steps.filter((step) => step && step.admin_only !== true)
          : [],
      }));
  }
  return sanitized;
}

function projectStageForClient(stage: any, includeSolution = false) {
  const sanitizedContract = sanitizeAcceptanceContract(stage.acceptance_contract, includeSolution);
  const lessons = Array.isArray(sanitizedContract.lessons) ? sanitizedContract.lessons : undefined;
  const hasStageSol = Boolean(
    (lessons && lessons.some((l: any) => l.has_solution)) ||
      stage.solution_available ||
      stage.stage_kind === 'project_stage'
  );
  return {
    ...stage,
    acceptance_contract: sanitizedContract,
    ...(lessons ? { lessons } : {}),
    ...(sanitizedContract.workspace_config ? { workspace_config: sanitizedContract.workspace_config } : {}),
    ...(sanitizedContract.short_docs_md ? { short_docs_md: sanitizedContract.short_docs_md } : {}),
    ...(sanitizedContract.tutorial_md ? { tutorial_md: sanitizedContract.tutorial_md } : {}),
    ...(sanitizedContract.doc_blocks ? { doc_blocks: sanitizedContract.doc_blocks } : {}),
    ...(sanitizedContract.visualizer ? { visualizer: sanitizedContract.visualizer } : {}),
    has_stage_solution: hasStageSol,
    break_config: sanitizeBreakConfig(stage.break_config, false),
  };
}

function stripInlineScreenshots<T>(attempt: T): T {
  if (!attempt || typeof attempt !== 'object') return attempt;
  const record = attempt as Record<string, any>;
  const feedback = record.structured_feedback;
  if (!feedback || typeof feedback !== 'object' || !Array.isArray(feedback.gate_results)) {
    return attempt;
  }
  return {
    ...record,
    structured_feedback: {
      ...feedback,
      gate_results: feedback.gate_results.map((gate: any) =>
        gate && typeof gate.screenshot_url === 'string' && gate.screenshot_url.startsWith('data:image/')
          ? { ...gate, screenshot_url: null }
          : gate
      ),
    },
  } as T;
}

function buildGitAuthEnv(token: string): NodeJS.ProcessEnv {
  const envVars: NodeJS.ProcessEnv = {
    ...process.env,
    GIT_TERMINAL_PROMPT: '0',
  };
  if (token) {
    const basic = Buffer.from(`x-access-token:${token}`).toString('base64');
    envVars.GIT_CONFIG_COUNT = '1';
    envVars.GIT_CONFIG_KEY_0 = 'http.https://github.com/.extraheader';
    envVars.GIT_CONFIG_VALUE_0 = `Authorization: Basic ${basic}`;
  }
  return envVars;
}

function redactSecrets(text: string, extraSecrets: string[] = []): string {
  let out = String(text)
    .replace(/https:\/\/[^@/\s]+@/gi, 'https://[REDACTED]@')
    .replace(/Authorization:\s*Basic\s+[A-Za-z0-9+/=]+/gi, 'Authorization: Basic [REDACTED]')
    .replace(/\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9_]+\b/g, '[REDACTED_TOKEN]')
    .replace(/\bgithub_pat_[A-Za-z0-9_]+\b/g, '[REDACTED_TOKEN]');
  for (const secret of extraSecrets) {
    if (!secret || secret.length < 4) continue;
    out = out.split(secret).join('[REDACTED]');
    const basic = Buffer.from(`x-access-token:${secret}`).toString('base64');
    out = out.split(basic).join('[REDACTED]');
  }
  return out;
}

/**
 * Generate a 3-character alphanumeric short ID for stages.
 * Format matches CodeCrafters pattern (e.g., 'OO8', 'CZ2', 'FF0').
 */
function generateShortId(): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let id = '';
  for (let i = 0; i < 3; i++) {
    id += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return id;
}

/**
 * Apply randomization config to a test command using literal placeholder
 * substitution (never RegExp) and strictly sanitized `[A-Za-z0-9_-]` values.
 * Also returns matching `BH_RAND_<KEY>` env vars for the Docker container.
 */
function applyRandomization(
  command: string,
  config: Record<string, unknown> | null | undefined
): { command: string; env: Record<string, string> } {
  if (!config || typeof config !== 'object') return { command, env: {} };
  let result = command;
  const env: Record<string, string> = {};

  for (const [key, def] of Object.entries(config)) {
    if (!/^[a-z0-9_]+$/i.test(key)) continue;
    const placeholder = `{{${key}}}`;
    if (!result.includes(placeholder)) continue;

    const defObj = def as Record<string, unknown>;
    let rawValue: string | null = null;
    if (defObj?.type === 'random_choice' && Array.isArray(defObj?.values) && defObj.values.length > 0) {
      const chosen = defObj.values[Math.floor(Math.random() * defObj.values.length)];
      rawValue = String(chosen);
    } else if (defObj?.type === 'random_int') {
      const rawMin = Number(defObj?.min ?? 1);
      const rawMax = Number(defObj?.max ?? 100);
      const clampedMin = Math.max(-1_000_000, Math.min(1_000_000, Number.isFinite(rawMin) ? Math.trunc(rawMin) : 1));
      const clampedMax = Math.max(-1_000_000, Math.min(1_000_000, Number.isFinite(rawMax) ? Math.trunc(rawMax) : 100));
      const lo = Math.min(clampedMin, clampedMax);
      const hi = Math.max(clampedMin, clampedMax);
      rawValue = String(Math.floor(Math.random() * (hi - lo + 1)) + lo);
    } else if (defObj?.type === 'random_string') {
      const rawLength = Number(defObj?.length ?? 8);
      const length = Math.max(1, Math.min(64, Number.isFinite(rawLength) ? Math.trunc(rawLength) : 8));
      const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
      let str = '';
      for (let i = 0; i < length; i++) str += chars.charAt(Math.floor(Math.random() * chars.length));
      rawValue = str;
    }

    if (rawValue === null) continue;
    const safeValue = rawValue.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64);
    if (!safeValue) continue;

    env[`BH_RAND_${key.toUpperCase()}`] = safeValue;
    result = result.split(placeholder).join(safeValue);
  }

  return { command: result, env };
}

export class BuildHavenService {
  static async listChallenges(filters?: { difficulty?: string; status?: string; language?: string }) {
    let query = supabase
      .from('apprenticeship_programs')
      .select('*')
      .eq('program_type', 'build_challenge')
      .order('created_at', { ascending: false });

    if (filters?.difficulty) query = query.eq('difficulty_level', filters.difficulty);
    if (filters?.status) {
      if (filters.status === 'active' || filters.status === 'live') {
        query = query.in('status', ['active', 'beta', 'live']);
      } else {
        query = query.eq('status', filters.status);
      }
    }
    if (filters?.language) query = query.contains('supported_languages', [filters.language]);

    const { data, error } = await query;
    if (error) throw error;

    const challenges = data || [];
    if (challenges.length === 0) return challenges;

    const programIds = challenges.map((challenge: any) => challenge.id);
    const { data: stageRows } = await supabase
      .from('build_stages')
      .select('program_id')
      .in('program_id', programIds)
      .eq('is_active', true);

    const stageCountByProgram = new Map<string, number>();
    (stageRows || []).forEach((row: any) => {
      stageCountByProgram.set(row.program_id, (stageCountByProgram.get(row.program_id) || 0) + 1);
    });

    return challenges.map((challenge: any) => ({
      ...challenge,
      stages_count: stageCountByProgram.get(challenge.id) || 0,
    }));
  }

  static async getChallengeBySlug(slug: string) {
    const { data: program, error } = await supabase
      .from('apprenticeship_programs')
      .select('*')
      .eq('slug', slug)
      .eq('program_type', 'build_challenge')
      .single();

    if (error || !program) return null;

    const [{ data: stages }, { data: languages }] = await Promise.all([
      supabase
        .from('build_stages')
        .select(PUBLIC_STAGE_COLUMNS)
        .eq('program_id', program.id)
        .eq('is_active', true)
        .order('sort_order', { ascending: true }),
      supabase
        .from('build_challenge_languages')
        .select('*')
        .eq('program_id', program.id)
        .order('language', { ascending: true }),
    ]);

    return {
      ...program,
      stages: (stages || []).map((stage: any) => projectStageForClient(stage, false)),
      languages: languages || [],
    };
  }

  /**
   * Internal execution helper returning full stage spec (including test_command,
   * docker_test_image, expected_exit_code, success_criteria, randomization_config,
   * and hidden acceptance_contract journeys/steps). Never expose directly to API clients.
   */
  static async resolveStageForExecution(stageId: string) {
    const { data: stage } = await supabase
      .from('build_stages')
      .select('*')
      .eq('id', stageId)
      .single();
    return stage || null;
  }

  static async getChallengeById(id: string) {
    const { data, error } = await supabase
      .from('apprenticeship_programs')
      .select('*')
      .eq('id', id)
      .eq('program_type', 'build_challenge')
      .single();

    if (error || !data) return null;
    return data;
  }

  static async createChallenge(input: CreateBuildChallengeInput) {
    const { data, error } = await supabase
      .from('apprenticeship_programs')
      .insert({
        title: input.title,
        slug: input.slug,
        description: input.description || null,
        short_tagline: input.short_tagline || null,
        thumbnail_url: input.thumbnail_url || null,
        difficulty_level: input.difficulty_level,
        is_free: input.is_free ?? false,
        what_you_build: input.what_you_build || null,
        what_you_learn: input.what_you_learn || null,
        why_build: input.why_build || null,
        prerequisites_content: input.prerequisites_content || null,
        supported_languages: input.supported_languages || [],
        status: input.status || 'draft',
        program_type: 'build_challenge',
        price_inr: input.price_inr || 0,
        original_price_inr: input.original_price_inr || null,
        duration_days: input.duration_days || 30,
        total_projects: 0,
        learning_paths: ['build'],
        tech_stack: input.supported_languages || [],
        testimonials_config: input.testimonials_config || { auto_slide: false, items: [] },
        // Dual-mode
        available_modes: input.available_modes || ['traditional'],
        default_mode: input.default_mode || 'traditional',
        reference_demo_url: input.reference_demo_url || null,
        product_contract: input.product_contract || null,
      })
      .select()
      .single();

    if (error) throw error;
    return data;
  }

  static async updateChallenge(id: string, input: UpdateBuildChallengeInput) {
    const payload = { ...input } as Record<string, unknown>;
    if (Array.isArray(input.supported_languages)) {
      payload.tech_stack = input.supported_languages;
    }

    const { data, error } = await supabase
      .from('apprenticeship_programs')
      .update(payload)
      .eq('id', id)
      .eq('program_type', 'build_challenge')
      .select()
      .single();

    if (error) throw error;
    return data;
  }

  static async listStages(programId: string) {
    const { data, error } = await supabase
      .from('build_stages')
      .select('*')
      .eq('program_id', programId)
      .order('sort_order', { ascending: true });
    if (error) throw error;
    return data || [];
  }

  static async createStage(programId: string, input: CreateBuildStageInput) {
    let sortOrder = input.sort_order;
    if (sortOrder === undefined) {
      const { data: existing } = await supabase
        .from('build_stages')
        .select('sort_order')
        .eq('program_id', programId)
        .order('sort_order', { ascending: false })
        .limit(1);
      sortOrder = existing?.[0] ? existing[0].sort_order + 1 : 1;
    }

    const verificationType = input.verification_type || 'docker_test';

    const { data, error } = await supabase
      .from('build_stages')
      .insert({
        program_id: programId,
        stage_number: input.stage_number,
        short_id: input.short_id || generateShortId(),
        title: input.title,
        difficulty: input.difficulty || 'medium',
        description: input.description || null,
        instructions: input.instructions || null,
        code_example: input.code_example || null,
        hints: input.hints || [],
        test_command: input.test_command || null,
        docker_test_image: input.docker_test_image ?? null,
        timeout_seconds: input.timeout_seconds ?? 120,
        expected_exit_code: input.expected_exit_code ?? 0,
        success_criteria: input.success_criteria || {},
        randomization_config: input.randomization_config || null,
        estimated_minutes: input.estimated_minutes || null,
        docs_url: input.docs_url || null,
        concepts_content: input.concepts_content || null,
        image_url: input.image_url || null,
        sort_order: sortOrder,
        // Dual-mode + project/break metadata
        verification_type: verificationType,
        acceptance_contract: input.acceptance_contract || {},
        stage_kind: input.stage_kind || 'project_stage',
        access_tier: input.access_tier || 'free',
        stage_version: input.stage_version || 1,
        starter_files: input.starter_files || {},
        solution_files: input.solution_files || {},
        contract_markdown: input.contract_markdown ?? null,
        break_config: input.break_config || {},
      })
      .select()
      .single();
    if (error) throw error;

    await this.syncStageCount(programId);
    return data;
  }

  static async updateStage(stageId: string, input: UpdateBuildStageInput) {
    const versionBumpFields = new Set([
      'instructions', 'description', 'test_command', 'docker_test_image',
      'starter_files', 'solution_files', 'contract_markdown', 'break_config',
    ]);
    const shouldBumpVersion = Object.keys(input || {}).some((k) => versionBumpFields.has(k)) && input.stage_version === undefined;
    let nextVersion: number | undefined;
    if (shouldBumpVersion) {
      const { data: cur } = await supabase
        .from('build_stages')
        .select('stage_version')
        .eq('id', stageId)
        .maybeSingle();
      nextVersion = Number(cur?.stage_version || 1) + 1;
    }

    const payload: Record<string, unknown> = {
      ...(input as Record<string, unknown>),
      ...(nextVersion !== undefined ? { stage_version: nextVersion } : {}),
    };

    const { data, error } = await supabase
      .from('build_stages')
      .update(payload)
      .eq('id', stageId)
      .select()
      .single();
    if (error) throw error;
    return data;
  }

  static async reorderStages(programId: string, order: { id: string; sort_order: number }[]) {
    await Promise.all(order.map((item) => (
      supabase
        .from('build_stages')
        .update({ sort_order: item.sort_order })
        .eq('id', item.id)
        .eq('program_id', programId)
    )));

    const { data: activeStages } = await supabase
      .from('build_stages')
      .select('id')
      .eq('program_id', programId)
      .eq('is_active', true)
      .order('sort_order', { ascending: true });

    if (activeStages?.length) {
      await Promise.all(
        activeStages.map((row, index) =>
          supabase.from('build_stages').update({ stage_number: index + 1 }).eq('id', row.id)
        )
      );
    }

    await this.syncStageCount(programId);
  }

  static async deleteStage(stageId: string) {
    const { data: stage } = await supabase
      .from('build_stages')
      .select('program_id')
      .eq('id', stageId)
      .single();

    const { error } = await supabase
      .from('build_stages')
      .update({ is_active: false })
      .eq('id', stageId);
    if (error) throw error;

    if (stage?.program_id) {
      await this.syncStageCount(stage.program_id);
    }
  }

  static async listLanguages(programId: string) {
    const { data, error } = await supabase
      .from('build_challenge_languages')
      .select('*')
      .eq('program_id', programId)
      .order('language', { ascending: true });
    if (error) throw error;
    return data || [];
  }

  static async upsertLanguage(programId: string, input: UpsertLanguageInput) {
    const validationError = validateBuildLanguageConfig(input);
    if (validationError) {
      throw new Error(validationError);
    }

    const { data, error } = await supabase
      .from('build_challenge_languages')
      .upsert({
        program_id: programId,
        language: input.language,
        starter_repo_url: input.starter_repo_url,
        docker_test_image: input.docker_test_image || null,
        setup_instructions: input.setup_instructions || null,
      }, { onConflict: 'program_id,language' })
      .select()
      .single();
    if (error) throw error;
    return data;
  }

  static async updateLanguage(languageId: string, input: Partial<UpsertLanguageInput>) {
    if (input.language !== undefined || input.starter_repo_url !== undefined) {
      const { data: existing } = await supabase
        .from('build_challenge_languages')
        .select('language, starter_repo_url, docker_test_image')
        .eq('id', languageId)
        .single();
      if (existing) {
        const validationError = validateBuildLanguageConfig({
          language: input.language ?? existing.language,
          starter_repo_url: input.starter_repo_url ?? existing.starter_repo_url,
          docker_test_image: input.docker_test_image ?? existing.docker_test_image,
        });
        if (validationError) throw new Error(validationError);
      }
    }

    const payload: Record<string, unknown> = {};
    if (input.language !== undefined) payload.language = input.language;
    if (input.starter_repo_url !== undefined) payload.starter_repo_url = input.starter_repo_url;
    if (input.docker_test_image !== undefined) payload.docker_test_image = input.docker_test_image || null;
    if (input.setup_instructions !== undefined) payload.setup_instructions = input.setup_instructions || null;

    const { data, error } = await supabase
      .from('build_challenge_languages')
      .update(payload)
      .eq('id', languageId)
      .select()
      .single();
    if (error) throw error;
    return data;
  }

  static async removeLanguage(programId: string, language: string) {
    const { error } = await supabase
      .from('build_challenge_languages')
      .delete()
      .eq('program_id', programId)
      .eq('language', language);
    if (error) throw error;
  }

  static async removeLanguageById(languageId: string) {
    const { error } = await supabase
      .from('build_challenge_languages')
      .delete()
      .eq('id', languageId);
    if (error) throw error;
  }

  static async getWorkspace(userId: string, slug: string, language?: string) {
    const challenge = await this.getChallengeBySlug(slug);
    if (!challenge) return null;

    const hasPaidPlan = await CourseAccessService.hasPaidPlan(userId);

    let enrollmentQuery = supabase
      .from('build_enrollments')
      .select('*')
      .eq('user_id', userId)
      .eq('program_id', challenge.id)
      .is('deleted_at', null);

    if (language) {
      enrollmentQuery = enrollmentQuery.eq('language', language);
    }

    const { data: enrollmentRows } = await enrollmentQuery.order('updated_at', { ascending: false });
    const enrollment = enrollmentRows?.[0] ? omitWebhookSecret(enrollmentRows[0]) : null;

    let attempts: any[] = [];
    if (enrollment?.id) {
      const { data: attemptRows } = await supabase
        .from('build_stage_results')
        .select('*, build_stages!inner(stage_number, title)')
        .eq('user_id', userId)
        .eq('enrollment_id', enrollment.id)
        .order('created_at', { ascending: false })
        .limit(50);
      attempts = (attemptRows || []).map((attempt: any, index: number) =>
        index === 0 ? attempt : stripInlineScreenshots(attempt)
      );
    }

    // Fetch solution_files ONLY if any stage is passed, explained, or unlocked (3+ failed attempts with solution_viewed)
    const completedSet = new Set<number>(Array.isArray(enrollment?.completed_stages) ? enrollment.completed_stages : []);
    const solutionMap = new Map<string, { solution_files?: Record<string, string>; break_config?: Record<string, unknown> }>();
    if (enrollment?.id) {
      const { data: fullStages } = await supabase
        .from('build_stages')
        .select('id, stage_number, solution_files, break_config, acceptance_contract')
        .eq('program_id', challenge.id)
        .eq('is_active', true);

      const draftStagePassed =
        (enrollment as any)?.editor_draft?.__stage_passed &&
        typeof (enrollment as any).editor_draft.__stage_passed === 'object'
          ? (enrollment as any).editor_draft.__stage_passed
          : {};

      for (const s of (fullStages || []) as any[]) {
        const stageAttempts = attempts.filter((a) => a.stage_id === s.id);
        const failedCount = stageAttempts.filter((a) => a.status === 'failed' && !a.is_quick_run).length;
        const viewedSolution = stageAttempts.some((a) => a.solution_viewed === true);
        const explained = stageAttempts.some((a) => a.explain_answers && typeof a.explain_answers === 'object' && (a.explain_answers as any).completed === true);
        const passed = completedSet.has(s.stage_number);
        const isBreak = s.break_config && Object.keys(s.break_config).length > 0 && Array.isArray(s.break_config.explainQuestions);
        const allowImmediateReveal = Boolean((s.acceptance_contract as any)?.workspace_config?.allow_solution_reveal);
        const canSeeSolution = isBreak ? (explained || viewedSolution) : (passed || viewedSolution);
        solutionMap.set(s.id, {
          solution_files: canSeeSolution ? (s.solution_files || {}) : undefined,
          break_config: sanitizeBreakConfig(s.break_config, explained),
        });
        // Attach computed metadata onto public stage view
        const matchingIdx = (challenge.stages || []).findIndex((st: any) => st.id === s.id);
        if (matchingIdx >= 0) {
          const matchingStage = challenge.stages[matchingIdx];
          const rawLessons = Array.isArray((s.acceptance_contract as any)?.lessons)
            ? (s.acceptance_contract as any).lessons
            : [];
          const hasAnySolution =
            Boolean(s.solution_files && Object.keys(s.solution_files).length > 0) ||
            rawLessons.some((l: any) => l?.solution_files && Object.keys(l.solution_files).length > 0);
          matchingStage.failed_attempts = failedCount;
          matchingStage.solution_available =
            hasAnySolution && (passed || failedCount >= 3 || viewedSolution || allowImmediateReveal);
          matchingStage.has_solution = hasAnySolution;
          matchingStage.solution_viewed = viewedSolution;
          matchingStage.explain_completed = explained;
          matchingStage.locked_by_plan = matchingStage.access_tier === 'paid' && !hasPaidPlan;
          if (Array.isArray(draftStagePassed[s.id])) {
            matchingStage.passed_lessons = draftStagePassed[s.id].map((x: unknown) => String(x));
          } else if (passed && rawLessons.length > 0) {
            matchingStage.passed_lessons = rawLessons.map((l: any) => String(l.id));
          } else {
            matchingStage.passed_lessons = [];
          }
          if (canSeeSolution) {
            matchingStage.solution_files = s.solution_files || {};
            if (rawLessons.length > 0) {
              matchingStage.lessons = rawLessons.map((l: any) => stripLessonSecrets(l, true));
            }
          }
          matchingStage.break_config = sanitizeBreakConfig(s.break_config, explained);
        }
      }
    }

    return {
      challenge,
      enrollment,
      attempts,
      has_paid_plan: hasPaidPlan,
    };
  }

  static async startChallenge(userId: string, slug: string, language: string, buildMode: 'traditional' | 'vibe' | 'editor' = 'traditional') {
    const challenge = await this.getChallengeBySlug(slug);
    if (!challenge) throw new Error('Challenge not found');

    // Validate that the requested mode is available
    const availableModes: string[] = challenge.available_modes || ['traditional'];
    if (!availableModes.includes(buildMode)) {
      throw new Error(`Mode '${buildMode}' is not available for this challenge`);
    }

    const languageConfig = (challenge.languages || []).find((l: any) => l.language === language);
    if (!languageConfig) throw new Error('Language is not configured for this challenge');

    // Check for existing active enrollment of same user+program+language (any mode)
    const { data: existingEnrollment } = await supabase
      .from('build_enrollments')
      .select('*')
      .eq('user_id', userId)
      .eq('program_id', challenge.id)
      .eq('language', language)
      .is('deleted_at', null)
      .maybeSingle();

    if (existingEnrollment?.repo_url && buildMode === 'traditional') {
      let current = existingEnrollment;
      if (current.build_mode !== 'traditional') {
        const { rows: updated } = await pool.query(
          `UPDATE public.build_enrollments SET build_mode = 'traditional', updated_at = now() WHERE id = $1 RETURNING *`,
          [current.id]
        );
        if (updated[0]) current = updated[0];
      }
      return {
        enrollment: omitWebhookSecret(current),
        repository: null,
        clone_command: `git clone ${current.repo_url}`,
      };
    }
    if (existingEnrollment && (buildMode === 'vibe' || buildMode === 'editor')) {
      let current = existingEnrollment;
      if (current.build_mode !== buildMode) {
        if (buildMode === 'vibe') {
          const { rows: updated } = await pool.query(
            `UPDATE public.build_enrollments SET build_mode = 'vibe', updated_at = now() WHERE id = $1 RETURNING *`,
            [current.id]
          );
          if (updated[0]) current = updated[0];
        } else {
          const { rows: updated } = await pool.query(
            `UPDATE public.build_enrollments SET build_mode = 'editor', updated_at = now() WHERE id = $1 RETURNING *`,
            [current.id]
          );
          if (updated[0]) current = updated[0];
        }
      }
      return { enrollment: omitWebhookSecret(current), repository: null, clone_command: null };
    }

    // Enforce challenge_limit only when starting a paid challenge with no existing active enrollment
    if (!challenge.is_free) {
      let hasActiveForChallenge = Boolean(existingEnrollment);
      if (!hasActiveForChallenge) {
        const { count: activeCount } = await supabase
          .from('build_enrollments')
          .select('id', { count: 'exact', head: true })
          .eq('user_id', userId)
          .eq('program_id', challenge.id)
          .is('deleted_at', null);
        hasActiveForChallenge = (activeCount || 0) > 0;
      }
      if (!hasActiveForChallenge) {
        const entitlement = await EntitlementsService.checkEntitlement(userId, 'challenge_limit');
        if (!entitlement.allowed) {
          const err = new Error(entitlement.reason || 'Plan limit reached for challenges') as any;
          err.statusCode = 403;
          err.code = 'ENTITLEMENT_DENIED';
          err.details = {
            featureKey: 'challenge_limit',
            upgradeRequired: true,
            upgradeRequiredPlan: entitlement.upgradeRequiredPlan,
            upgradeRequiredPlanName: entitlement.upgradeRequiredPlanName,
            upgradePrice: entitlement.upgradePrice,
            limit: entitlement.limit,
            used: entitlement.used,
            remaining: entitlement.remaining,
          };
          throw err;
        }
      }
    }

    const totalStages = challenge.stages.length;
    const initialDraft = (challenge.stages?.[0]?.starter_files && typeof challenge.stages[0].starter_files === 'object')
      ? challenge.stages[0].starter_files
      : {};

    // ── VIBE / EDITOR MODE: no GitHub required ────────────────────────
    if (buildMode === 'vibe' || buildMode === 'editor') {
      if (buildMode === 'vibe') {
        const { rows } = await pool.query(
          `
          INSERT INTO build_enrollments (
            user_id, program_id, language, build_mode, current_stage, completed_stages, total_stages,
            progress_percentage, repo_full_name, repo_url, webhook_secret, status, updated_at
          ) VALUES ($1, $2, $3, 'vibe', $4, '{}', $5, 0, NULL, NULL, NULL, 'in_progress', now())
          ON CONFLICT (user_id, program_id, language)
          DO UPDATE SET
            build_mode = 'vibe',
            deleted_at = NULL,
            status = 'in_progress',
            updated_at = now()
          RETURNING *;
          `,
          [userId, challenge.id, language, 1, totalStages]
        );
        return { enrollment: omitWebhookSecret(rows[0]), repository: null, clone_command: null };
      }

      const { rows } = await pool.query(
        `
        INSERT INTO build_enrollments (
          user_id, program_id, language, build_mode, project_state, editor_draft, current_stage, completed_stages, total_stages,
          progress_percentage, repo_full_name, repo_url, webhook_secret, status, updated_at
        ) VALUES ($1, $2, $3, 'editor', 'learning', $6::jsonb, $4, '{}', $5, 0, NULL, NULL, NULL, 'in_progress', now())
        ON CONFLICT (user_id, program_id, language)
        DO UPDATE SET
          build_mode = 'editor',
          deleted_at = NULL,
          status = 'in_progress',
          updated_at = now()
        RETURNING *;
        `,
        [userId, challenge.id, language, 1, totalStages, JSON.stringify(initialDraft)]
      );
      return { enrollment: omitWebhookSecret(rows[0]), repository: null, clone_command: null };
    }

    // ── TRADITIONAL MODE: GitHub provisioning ─────────────────────────
    const configError = validateBuildLanguageConfig({
      language: languageConfig.language,
      starter_repo_url: languageConfig.starter_repo_url,
      docker_test_image: languageConfig.docker_test_image,
    });
    if (configError) throw new Error(configError);

    const repo = await GitHubService.provisionRepository(
      userId,
      challenge.slug,
      language,
      languageConfig.starter_repo_url
    );

    const { rows } = await pool.query(
      `
      INSERT INTO build_enrollments (
        user_id, program_id, language, build_mode, current_stage, completed_stages, total_stages, 
        progress_percentage, repo_full_name, repo_url, webhook_secret, status, updated_at
      ) VALUES ($1, $2, $3, 'traditional', $4, '{}', $5, $6, $7, $8, $9, $10, now())
      ON CONFLICT (user_id, program_id, language)
      DO UPDATE SET
        build_mode = 'traditional',
        repo_full_name = EXCLUDED.repo_full_name,
        repo_url = EXCLUDED.repo_url,
        webhook_secret = EXCLUDED.webhook_secret,
        deleted_at = NULL,
        status = 'in_progress',
        updated_at = now()
      RETURNING *;
      `,
      [userId, challenge.id, language, 1, totalStages, 0, repo.repo_name, repo.html_url, repo.webhook_secret, 'in_progress']
    );
    const data = rows[0];

    return {
      enrollment: omitWebhookSecret(data),
      repository: omitWebhookSecret(repo),
      clone_command: `git clone ${repo.clone_url}`,
    };
  }

  static async getEnrollmentByRepo(repoFullName: string) {
    const { data } = await supabase
      .from('build_enrollments')
      .select('*, apprenticeship_programs!inner(id, slug, title, program_type)')
      .eq('repo_full_name', repoFullName)
      .maybeSingle();
    return data;
  }

  static async resolveCurrentStage(enrollmentId: string) {
    const { data: enrollment, error: enrollmentError } = await supabase
      .from('build_enrollments')
      .select('*')
      .eq('id', enrollmentId)
      .single();
    if (enrollmentError || !enrollment) return null;

    const { data: stage } = await supabase
      .from('build_stages')
      .select('*')
      .eq('program_id', enrollment.program_id)
      .eq('stage_number', enrollment.current_stage)
      .eq('is_active', true)
      .single();

    const { data: languageConfig } = await supabase
      .from('build_challenge_languages')
      .select('*')
      .eq('program_id', enrollment.program_id)
      .eq('language', enrollment.language)
      .maybeSingle();

    return { enrollment, stage, languageConfig };
  }

  static async runStageVerification(params: {
    repoFullName?: string;
    commitHash?: string;
    snapshotFiles?: Record<string, string>;
    stageId: string;
    stageVersion?: number;
    testCommand: string;
    dockerImage: string;
    expectedExitCode: number;
    timeoutMs: number;
    successCriteria: Record<string, unknown>;
    acceptanceContract?: Record<string, unknown>;
    mode?: 'run' | 'submit';
    hints: string[];
    calibratedP95Ms?: number;
    includePreviousStageRegressions?: boolean;
    githubToken?: string;
    /** Callback for live log line streaming */
    onLogLine?: (line: string) => void;
    /** Template variable randomization config */
    randomizationConfig?: Record<string, unknown> | null;
    /** Optional per-lesson declarative evaluation override */
    overrideEvaluation?: Record<string, unknown> | null;
  }) {
    // The stage id names a folder and a Docker container: only a real UUID may do that.
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(params.stageId)) {
      throw new Error('Invalid stage id');
    }
    const workdir = path.join('/tmp/verify-build', `${params.stageId}-${Date.now()}`);
    await fs.mkdir(workdir, { recursive: true });
    const startedAt = Date.now();
    const containerName = `bh-verify-${params.stageId}-${Date.now()}`;
    const tail = (s: string, maxLines = 100) => {
      const trimmed = s.trim();
      const lines = trimmed.split('\n');
      if (lines.length <= maxLines) return trimmed;
      return lines.slice(-maxLines).join('\n');
    };

    const token = params.githubToken || process.env.GITHUB_BOT_TOKEN || '';
    const secretsToRedact = token ? [token] : [];
    const PAYMENTS_SUITES = new Set([
      'stage_1',
      'stage_2',
      'stage_3',
      'break_1_double_charge',
      'break_2_crash_retry',
      'break_3_slow_list',
    ]);

    try {
      const suiteName = String(params.testCommand || '').trim();
      const usePaymentsSandbox =
        params.dockerImage === 'forge-sandbox-node-ts:v1' || PAYMENTS_SUITES.has(suiteName);

      if (usePaymentsSandbox) {
        let files = params.snapshotFiles;
        if (!files) {
          if (!params.repoFullName || !GITHUB_REPO_RE.test(params.repoFullName)) {
            throw new Error('Invalid repository name');
          }
          if (!params.commitHash || !COMMIT_HASH_RE.test(params.commitHash)) {
            throw new Error('Invalid commit hash');
          }
          const gitEnv = buildGitAuthEnv(token);
          await runProcess('git', ['clone', '--depth=1', `https://github.com/${params.repoFullName}`, workdir], 180_000, { env: gitEnv, secretsToRedact });
          await runProcess('git', ['-C', workdir, 'fetch', '--depth=1', 'origin', params.commitHash], 120_000, { env: gitEnv, secretsToRedact });
          await runProcess('git', ['-C', workdir, 'checkout', params.commitHash], 60_000, { env: { ...process.env, GIT_TERMINAL_PROMPT: '0' }, secretsToRedact });
          files = await readSnapshotFromWorkdir(workdir);
        }

        const sandboxRes = await runPaymentsProjectSandbox({
          suite: suiteName,
          files,
          timeoutMs: params.timeoutMs,
          calibratedP95Ms: params.calibratedP95Ms,
          includePreviousStageRegressions: params.includePreviousStageRegressions ?? true,
          onLogLine: params.onLogLine,
        });

        return {
          status: sandboxRes.passed ? ('passed' as const) : ('failed' as const),
          output: tail(sandboxRes.logs, 160),
          exitCode: sandboxRes.exitCode,
          executionTimeMs: sandboxRes.executionTimeMs,
          failureCategory: sandboxRes.passed ? null : sandboxRes.category,
          stageVersion: params.stageVersion ?? 1,
          runMetrics: sandboxRes.metrics,
          includesRegressionChecks: params.includePreviousStageRegressions ?? true,
          structuredFeedback: {
            verdict: sandboxRes.passed ? 'passed' : 'failed',
            category: sandboxRes.category,
            summary: sandboxRes.summary,
            checks: sandboxRes.checks,
            metrics: sandboxRes.metrics,
            duration_ms: sandboxRes.executionTimeMs,
            logs_tail: tail(sandboxRes.logs, 160),
            suggested_hint: sandboxRes.passed ? null : (params.hints[0] || null),
          },
        };
      }

      const declarativeEval =
        params.overrideEvaluation ||
        (params.acceptanceContract as any)?.evaluation ||
        (params.successCriteria as any)?.evaluation;
      if (params.snapshotFiles && declarativeEval) {
        const sandboxRes = await runDeclarativeChallengeSandbox({
          evaluation: declarativeEval,
          files: params.snapshotFiles,
          mode: params.mode || 'submit',
          timeoutMs: params.timeoutMs,
          onLogLine: params.onLogLine,
        });
        return {
          status: sandboxRes.passed ? ('passed' as const) : ('failed' as const),
          output: tail(sandboxRes.logs, 160),
          exitCode: sandboxRes.exitCode,
          executionTimeMs: sandboxRes.executionTimeMs,
          failureCategory: sandboxRes.passed ? null : sandboxRes.category,
          stageVersion: params.stageVersion ?? 1,
          runMetrics: sandboxRes.metrics,
          includesRegressionChecks: false,
          structuredFeedback: {
            verdict: sandboxRes.passed ? 'passed' : 'failed',
            category: sandboxRes.category,
            summary: sandboxRes.summary,
            checks: sandboxRes.checks,
            metrics: sandboxRes.metrics,
            duration_ms: sandboxRes.executionTimeMs,
            logs_tail: tail(sandboxRes.logs, 160),
            suggested_hint: sandboxRes.passed ? null : (params.hints[0] || null),
          },
        };
      }

      if (!params.repoFullName || !GITHUB_REPO_RE.test(params.repoFullName)) {
        throw new Error('Invalid repository name');
      }
      if (!params.commitHash || !COMMIT_HASH_RE.test(params.commitHash)) {
        throw new Error('Invalid commit hash');
      }
      const gitEnv = buildGitAuthEnv(token);
      await runProcess('git', ['clone', '--depth=1', `https://github.com/${params.repoFullName}`, workdir], 180_000, { env: gitEnv, secretsToRedact });
      await runProcess('git', ['-C', workdir, 'fetch', '--depth=1', 'origin', params.commitHash], 120_000, { env: gitEnv, secretsToRedact });
      await runProcess('git', ['-C', workdir, 'checkout', params.commitHash], 60_000, { env: { ...process.env, GIT_TERMINAL_PROMPT: '0' }, secretsToRedact });

      // Apply randomized template variables to prevent hardcoded responses
      const { command, env: randEnv } = applyRandomization(
        params.testCommand || 'echo "No test configured"',
        params.randomizationConfig
      );
      const dockerResult = await runDockerInWorkspace({
        dockerImage: params.dockerImage,
        workdir,
        shellCommand: command,
        timeoutMs: params.timeoutMs,
        containerName,
        env: randEnv,
        onLogLine: params.onLogLine,
      });

      const combinedOutput = tail(`${dockerResult.stdout}\n${dockerResult.stderr}`);
      const exitMatches = dockerResult.exitCode === params.expectedExitCode;
      let criteriaOk = true;
      let criteriaMessage: string | undefined;

      const crit = params.successCriteria || {};
      const mustContain = typeof crit.output_contains === 'string' ? crit.output_contains : null;
      if (mustContain && !combinedOutput.includes(mustContain)) {
        criteriaOk = false;
        criteriaMessage = `Output must contain: ${mustContain}`;
      }
      const mustMatch = typeof crit.output_regex === 'string' ? crit.output_regex : null;
      if (mustMatch) {
        try {
          const re = new RegExp(mustMatch);
          if (!re.test(combinedOutput)) {
            criteriaOk = false;
            criteriaMessage = criteriaMessage || `Output must match regex: ${mustMatch}`;
          }
        } catch {
          criteriaOk = false;
          criteriaMessage = criteriaMessage || 'Invalid output_regex in success_criteria';
        }
      }

      const passed = exitMatches && criteriaOk;
      const nextHintOnFail = typeof crit.next_hint_on_fail === 'string' ? crit.next_hint_on_fail : undefined;
      const failureCategory: SandboxFailureCategory | null = passed
        ? null
        : dockerResult.exitCode === 124
        ? 'timed_out'
        : dockerResult.exitCode === 137
        ? 'out_of_memory'
        : 'test_failed';

      const structuredFeedback: Record<string, unknown> = {
        verdict: passed ? 'passed' : 'failed',
        category: failureCategory || 'passed',
        exit_code: dockerResult.exitCode,
        expected_exit_code: params.expectedExitCode,
        exit_code_match: exitMatches,
        criteria_ok: criteriaOk,
        criteria_message: criteriaMessage || null,
        duration_ms: Date.now() - startedAt,
        logs_tail: combinedOutput,
        suggested_hint: passed ? null : (nextHintOnFail || params.hints[0] || null),
      };

      return {
        status: passed ? ('passed' as const) : ('failed' as const),
        output: combinedOutput,
        exitCode: dockerResult.exitCode,
        executionTimeMs: Date.now() - startedAt,
        failureCategory,
        stageVersion: params.stageVersion ?? 1,
        runMetrics: {},
        includesRegressionChecks: false,
        structuredFeedback,
      };
    } catch (error: any) {
      // No runner is not the learner's failure: don't record an attempt.
      if (error?.code === 'CODE_RUNNER_UNAVAILABLE') throw error;
      const msg = redactSecrets(String(error?.message || 'Stage verification failed'), secretsToRedact);
      logger.error('Stage verification failed', { stageId: params.stageId, repoFullName: params.repoFullName, error: msg });
      const structuredFeedback: Record<string, unknown> = {
        verdict: 'failed',
        category: 'platform_error',
        error: msg,
        duration_ms: Date.now() - startedAt,
        logs_tail: tail(msg),
        suggested_hint: params.hints[0] || null,
      };
      return {
        status: 'failed' as const,
        output: tail(msg),
        exitCode: 1,
        executionTimeMs: Date.now() - startedAt,
        failureCategory: 'platform_error' as SandboxFailureCategory,
        stageVersion: params.stageVersion ?? 1,
        runMetrics: {},
        includesRegressionChecks: false,
        structuredFeedback,
      };
    } finally {
      await fs.rm(workdir, { recursive: true, force: true });
    }
  }

  static async recordStageResult(params: {
    enrollmentId: string;
    stageId: string;
    userId: string;
    commitHash: string | null;
    status: 'passed' | 'failed' | 'pending_review';
    output: string;
    exitCode: number | null;
    executionTimeMs: number;
    structuredFeedback: Record<string, unknown>;
    submissionSource?: 'github_push' | 'live_url' | 'zip_upload' | 'sandbox_build' | null;
    submissionRef?: string | null;
    failureCategory?: SandboxFailureCategory | null;
    stageVersion?: number;
    isQuickRun?: boolean;
    solutionViewed?: boolean;
    runMetrics?: Record<string, unknown>;
    explainAnswers?: Record<string, unknown> | null;
    submittedFiles?: Record<string, string> | null;
  }) {
    const { count } = await supabase
      .from('build_stage_results')
      .select('id', { count: 'exact', head: true })
      .eq('enrollment_id', params.enrollmentId)
      .eq('stage_id', params.stageId);
    const attemptNumber = (count || 0) + 1;

    const { data: inserted, error: insertError } = await supabase
      .from('build_stage_results')
      .insert({
        enrollment_id: params.enrollmentId,
        stage_id: params.stageId,
        user_id: params.userId,
        commit_hash: params.commitHash,
        status: params.status,
        test_output: params.output,
        exit_code: params.exitCode,
        execution_time_ms: params.executionTimeMs,
        attempt_number: attemptNumber,
        structured_feedback: params.structuredFeedback,
        ...(params.submissionSource !== undefined ? { submission_source: params.submissionSource } : {}),
        ...(params.submissionRef !== undefined ? { submission_ref: params.submissionRef } : {}),
        ...(params.failureCategory && params.failureCategory !== 'passed' ? { failure_category: params.failureCategory } : {}),
        ...(params.stageVersion !== undefined ? { stage_version: params.stageVersion } : {}),
        ...(params.isQuickRun !== undefined ? { is_quick_run: params.isQuickRun } : {}),
        ...(params.solutionViewed !== undefined ? { solution_viewed: params.solutionViewed } : {}),
        ...(params.runMetrics !== undefined ? { run_metrics: params.runMetrics } : {}),
        ...(params.explainAnswers !== undefined ? { explain_answers: params.explainAnswers } : {}),
        ...(params.submittedFiles !== undefined ? { submitted_files: params.submittedFiles } : {}),
        completed_at: new Date().toISOString(),
      })
      .select('*')
      .maybeSingle();
    if (insertError) throw insertError;

    if (params.status !== 'passed') {
      await supabase
        .from('build_enrollments')
        .update({ last_push_at: new Date().toISOString() })
        .eq('id', params.enrollmentId);
    }
    return inserted;
  }

  static async completeStage(params: {
    enrollmentId: string;
    stageId: string;
    userId: string;
    commitHash: string;
    status: 'passed' | 'failed';
    output: string;
    exitCode: number;
    executionTimeMs: number;
    structuredFeedback: Record<string, unknown>;
  }) {
    await BuildHavenService.recordStageResult(params);
    if (params.status !== 'passed') return;

    const { data: enrollment } = await supabase
      .from('build_enrollments')
      .select('id, current_stage')
      .eq('id', params.enrollmentId)
      .single();
    if (!enrollment) return;

    await BuildHavenService.advanceEnrollmentOnStagePass(enrollment.id, enrollment.current_stage);
  }

  /**
   * Atomically advance enrollment progress on a passed stage — merges the passed
   * stage number into `completed_stages` in SQL (preventing lost updates from
   * concurrent completions), recomputes `progress_percentage`, moves
   * `current_stage` forward, and marks the enrollment `'completed'` once all
   * stages are done.
   */
  static async advanceEnrollmentOnStagePass(enrollmentId: string, passedStageNumber: number) {
    const { rows } = await pool.query(
      `
      UPDATE public.build_enrollments
      SET
        completed_stages = (
          SELECT ARRAY(
            SELECT DISTINCT s
            FROM unnest(COALESCE(completed_stages, '{}'::integer[]) || ARRAY[$2::integer]) AS s
            ORDER BY s
          )
        ),
        current_stage = CASE
          WHEN (
            SELECT COUNT(DISTINCT s)
            FROM unnest(COALESCE(completed_stages, '{}'::integer[]) || ARRAY[$2::integer]) AS s
          ) >= total_stages AND total_stages > 0 THEN current_stage
          ELSE GREATEST(current_stage, $2::integer + 1)
        END,
        progress_percentage = CASE
          WHEN total_stages > 0 THEN ROUND(
            (
              (SELECT COUNT(DISTINCT s)
               FROM unnest(COALESCE(completed_stages, '{}'::integer[]) || ARRAY[$2::integer]) AS s)::numeric
              / total_stages
            ) * 100,
            2
          )
          ELSE 0
        END,
        status = CASE
          WHEN (
            SELECT COUNT(DISTINCT s)
            FROM unnest(COALESCE(completed_stages, '{}'::integer[]) || ARRAY[$2::integer]) AS s
          ) >= total_stages AND total_stages > 0 THEN 'completed'
          ELSE 'in_progress'
        END,
        completed_at = CASE
          WHEN (
            SELECT COUNT(DISTINCT s)
            FROM unnest(COALESCE(completed_stages, '{}'::integer[]) || ARRAY[$2::integer]) AS s
          ) >= total_stages AND total_stages > 0 THEN COALESCE(completed_at, now())
          ELSE NULL
        END,
        last_push_at = now(),
        updated_at = now()
      WHERE id = $1
      RETURNING *;
      `,
      [enrollmentId, passedStageNumber]
    );
    const updatedRow = rows?.[0];
    if (!updatedRow) return null;

    try {
      // Sync project_state, linked chapter project_stage step, XP & streak
      const { rows: stageRows } = await pool.query(
        `SELECT id, stage_number, stage_kind FROM public.build_stages WHERE program_id = $1 AND is_active = true ORDER BY stage_number ASC`,
        [updatedRow.program_id]
      );
      const completedNums = new Set<number>(Array.isArray(updatedRow.completed_stages) ? updatedRow.completed_stages : []);
      const projectStages = stageRows.filter((s: any) => (s.stage_kind || 'project_stage') === 'project_stage');
      const breakStages = stageRows.filter((s: any) => s.stage_kind === 'break_round');
      const passedStageRow = stageRows.find((s: any) => Number(s.stage_number) === Number(passedStageNumber));

      let nextState = String(updatedRow.project_state || 'learning');
      const allProjectDone = projectStages.length > 0 && projectStages.every((s: any) => completedNums.has(Number(s.stage_number)));
      const anyBreakDone = breakStages.some((s: any) => completedNums.has(Number(s.stage_number)));
      const allBreakDone = breakStages.length > 0 && breakStages.every((s: any) => completedNums.has(Number(s.stage_number)));

      if (allBreakDone) {
        nextState = 'fixed';
      } else if (anyBreakDone || passedStageRow?.stage_kind === 'break_round') {
        nextState = 'fixed';
      } else if (allProjectDone) {
        nextState = 'version_1';
      } else {
        nextState = 'learning';
      }

      const { rows: syncedRows } = await pool.query(
        `UPDATE public.build_enrollments
         SET project_state = $2,
             version_1_at = CASE WHEN $2 IN ('version_1','breaking','fixed') THEN COALESCE(version_1_at, now()) ELSE version_1_at END,
             fixed_at = CASE WHEN $2 = 'fixed' THEN COALESCE(fixed_at, now()) ELSE fixed_at END
         WHERE id = $1
         RETURNING *`,
        [enrollmentId, nextState]
      );
      const finalRow = syncedRows[0] || updatedRow;

      // Award idempotent stage XP & update IST streak
      const xpAmount = passedStageRow?.stage_kind === 'break_round' ? 120 : 80;
      await pool.query(
        `SELECT public.increment_xp($1, $2, 'build_stage_pass', $3)`,
        [updatedRow.user_id, xpAmount, `build_stage:${updatedRow.user_id}:${updatedRow.program_id}:${passedStageNumber}`]
      ).catch(() => {});
      await pool.query(`SELECT public.update_streak($1)`, [updatedRow.user_id]).catch(() => {});

      // Auto-sync any course chapter linked to this project_stage
      if (passedStageRow?.id) {
        const { rows: linkedChapters } = await pool.query(
          `SELECT id FROM public.chapters WHERE project_stage_id = $1`,
          [passedStageRow.id]
        );
        for (const ch of linkedChapters) {
          const { rows: projSteps } = await pool.query(
            `SELECT id FROM public.steps WHERE chapter_id = $1 AND type = 'project_stage'`,
            [ch.id]
          );
          const stepIds = projSteps.map((st: any) => st.id);
          await pool.query(
            `INSERT INTO public.user_chapter_progress (user_id, chapter_id, steps_completed, tasks_completed, status, updated_at)
             VALUES ($1, $2, $3::text[], 1, 'IN_PROGRESS', now())
             ON CONFLICT (user_id, chapter_id) DO UPDATE SET
               steps_completed = ARRAY(SELECT DISTINCT x FROM unnest(COALESCE(public.user_chapter_progress.steps_completed, '{}'::text[]) || $3::text[]) AS x),
               tasks_completed = GREATEST(COALESCE(public.user_chapter_progress.tasks_completed, 0), 1),
               updated_at = now()`,
            [updatedRow.user_id, ch.id, stepIds]
          ).catch(() => {});
        }
      }

      return omitWebhookSecret(finalRow);
    } catch (syncErr) {
      logger.warn('Post-advance build state sync warning', { enrollmentId, syncErr });
      return omitWebhookSecret(updatedRow);
    }
  }

  static async saveEditorDraft(
    enrollmentId: string,
    userId: string,
    files: Record<string, string>,
    lessonId?: string,
    stageId?: string
  ) {
    if (lessonId) {
      const { rows: curRows } = await pool.query(
        `SELECT editor_draft FROM public.build_enrollments WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL LIMIT 1`,
        [enrollmentId, userId]
      );
      if (!curRows[0]) {
        const err = new Error('Enrollment not found') as any;
        err.statusCode = 404;
        throw err;
      }
      const cur =
        curRows[0].editor_draft && typeof curRows[0].editor_draft === 'object'
          ? { ...(curRows[0].editor_draft as Record<string, any>) }
          : {};
      const lessonsMap = cur.__lessons && typeof cur.__lessons === 'object' ? { ...cur.__lessons } : {};
      const lessonKey = stageId ? `${stageId}:${lessonId}` : lessonId;
      lessonsMap[lessonKey] = files;
      lessonsMap[lessonId] = files;
      const merged = { ...cur, __lessons: lessonsMap };
      const { rows } = await pool.query(
        `UPDATE public.build_enrollments
         SET editor_draft = $3::jsonb,
             editor_draft_saved_at = now(),
             updated_at = now()
         WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL
         RETURNING id, editor_draft_saved_at`,
        [enrollmentId, userId, JSON.stringify(merged)]
      );
      return rows[0];
    }

    const { rows } = await pool.query(
      `UPDATE public.build_enrollments
       SET editor_draft = $3::jsonb || jsonb_strip_nulls(jsonb_build_object(
             '__lessons', editor_draft->'__lessons',
             '__stage_passed', editor_draft->'__stage_passed'
           )),
           editor_draft_saved_at = now(),
           updated_at = now()
       WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL
       RETURNING id, editor_draft_saved_at`,
      [enrollmentId, userId, JSON.stringify(files)]
    );
    if (!rows[0]) {
      const err = new Error('Enrollment not found') as any;
      err.statusCode = 404;
      throw err;
    }
    return rows[0];
  }

  static async submitEditorStage(params: {
    enrollmentId: string;
    stageId: string;
    userId: string;
    files: Record<string, string>;
    mode: 'run' | 'submit';
    lessonId?: string;
  }) {
    const { data: enrollment } = await supabase
      .from('build_enrollments')
      .select('*')
      .eq('id', params.enrollmentId)
      .eq('user_id', params.userId)
      .is('deleted_at', null)
      .single();

    if (!enrollment) {
      const err = new Error('Enrollment not found') as any;
      err.statusCode = 404;
      throw err;
    }

    const stage = await this.resolveStageForExecution(params.stageId);
    if (!stage || stage.program_id !== enrollment.program_id) {
      const err = new Error('Stage not found') as any;
      err.statusCode = 404;
      throw err;
    }

    if (stage.access_tier === 'paid') {
      const paid = await CourseAccessService.hasPaidPlan(params.userId);
      if (!paid) {
        const err = new Error('Upgrade to Forge Pro to run paid break rounds') as any;
        err.statusCode = 403;
        err.code = 'PAID_STAGE_LOCKED';
        throw err;
      }
    }

    const allowed = await this.checkRateLimit(params.enrollmentId, 30);
    if (!allowed) {
      const err = new Error('Rate limit exceeded: max 30 verification runs per hour') as any;
      err.statusCode = 429;
      throw err;
    }

    const stageLessons = Array.isArray((stage.acceptance_contract as any)?.lessons)
      ? ((stage.acceptance_contract as any).lessons as any[])
      : [];
    const isMultiLesson = stageLessons.length > 0;
    const targetLesson = isMultiLesson
      ? (params.lessonId ? stageLessons.find((l) => String(l.id) === String(params.lessonId)) : stageLessons[0])
      : null;

    // Save draft automatically before run/submit so refresh never loses code
    await this.saveEditorDraft(
      params.enrollmentId,
      params.userId,
      params.files,
      targetLesson ? String(targetLesson.id) : params.lessonId,
      stage.id
    );

    // If entering a break round for the first time, mark project_state = 'breaking'
    if (stage.stage_kind === 'break_round' && ['version_1', 'fixed'].includes(String(enrollment.project_state || ''))) {
      await pool.query(
        `UPDATE public.build_enrollments SET project_state = 'breaking', updated_at = now() WHERE id = $1 AND project_state = 'version_1'`,
        [params.enrollmentId]
      );
    }

    const { data: langCfg } = await supabase
      .from('build_challenge_languages')
      .select('docker_test_image')
      .eq('program_id', enrollment.program_id)
      .eq('language', enrollment.language)
      .maybeSingle();

    const dockerImage = (stage.docker_test_image as string | null) || langCfg?.docker_test_image || 'forge-sandbox-node-ts:v1';
    const breakCfg = (stage.break_config || {}) as Record<string, any>;
    const calibratedP95Ms = typeof breakCfg.calibratedP95Ms === 'number' ? breakCfg.calibratedP95Ms : 120;

    const result = await this.runStageVerification({
      snapshotFiles: params.files,
      stageId: stage.id,
      stageVersion: Number(stage.stage_version || 1),
      testCommand: stage.test_command || 'stage_1',
      dockerImage,
      expectedExitCode: Number(stage.expected_exit_code ?? 0),
      timeoutMs: Math.min(Math.max(Number(stage.timeout_seconds) || 120, 15), 240) * 1000,
      successCriteria: (stage.success_criteria || {}) as Record<string, unknown>,
      acceptanceContract: (stage.acceptance_contract || {}) as Record<string, unknown>,
      overrideEvaluation: targetLesson?.evaluation || null,
      mode: params.mode,
      hints: Array.isArray(targetLesson?.hints) && targetLesson.hints.length > 0
        ? targetLesson.hints
        : Array.isArray(stage.hints)
        ? stage.hints
        : [],
      calibratedP95Ms,
      includePreviousStageRegressions: !isMultiLesson && (params.mode === 'submit' || stage.stage_kind === 'break_round'),
      onLogLine: (line) => {
        void supabase.channel(`build:${params.enrollmentId}`).send({
          type: 'broadcast',
          event: 'log_line',
          payload: { line },
        }).catch(() => {});
      },
    });

    const recorded = await this.recordStageResult({
      enrollmentId: params.enrollmentId,
      stageId: stage.id,
      userId: params.userId,
      commitHash: null,
      status: result.status,
      output: result.output,
      exitCode: result.exitCode,
      executionTimeMs: result.executionTimeMs,
      structuredFeedback: result.structuredFeedback,
      submissionSource: 'sandbox_build',
      submissionRef: params.mode === 'run' ? 'quick_run' : 'editor_submit',
      failureCategory: result.failureCategory,
      stageVersion: result.stageVersion,
      isQuickRun: params.mode === 'run',
      runMetrics: result.runMetrics,
      submittedFiles: params.files,
    });

    let passedLessons: string[] = [];
    let allLessonsPassed = !isMultiLesson && result.status === 'passed';

    if (isMultiLesson) {
      const { rows: draftRows } = await pool.query(
        `SELECT editor_draft FROM public.build_enrollments WHERE id = $1 LIMIT 1`,
        [params.enrollmentId]
      );
      const curDraft =
        draftRows[0]?.editor_draft && typeof draftRows[0].editor_draft === 'object'
          ? { ...(draftRows[0].editor_draft as Record<string, any>) }
          : {};
      const stagePassedMap =
        curDraft.__stage_passed && typeof curDraft.__stage_passed === 'object'
          ? { ...(curDraft.__stage_passed as Record<string, string[]>) }
          : {};
      const passedSet = new Set<string>(
        Array.isArray(stagePassedMap[stage.id]) ? stagePassedMap[stage.id].map((x) => String(x)) : []
      );
      if (result.status === 'passed' && params.mode === 'submit' && targetLesson?.id) {
        passedSet.add(String(targetLesson.id));
        stagePassedMap[stage.id] = Array.from(passedSet);
        await pool.query(
          `UPDATE public.build_enrollments SET editor_draft = $2::jsonb, updated_at = now() WHERE id = $1`,
          [params.enrollmentId, JSON.stringify({ ...curDraft, __stage_passed: stagePassedMap })]
        );
      }
      passedLessons = Array.from(passedSet);
      allLessonsPassed = stageLessons.every((l) => passedSet.has(String(l.id)));
    }

    let updatedEnrollment: any = null;
    if (result.status === 'passed' && params.mode === 'submit' && (!isMultiLesson || allLessonsPassed)) {
      updatedEnrollment = await this.advanceEnrollmentOnStagePass(params.enrollmentId, stage.stage_number);
    }

    const { count: failedCount } = await supabase
      .from('build_stage_results')
      .select('id', { count: 'exact', head: true })
      .eq('enrollment_id', params.enrollmentId)
      .eq('stage_id', stage.id)
      .eq('status', 'failed')
      .eq('is_quick_run', false);

    return {
      attempt: recorded,
      status: result.status,
      output: result.output,
      failure_category: result.failureCategory,
      feedback: result.structuredFeedback,
      metrics: result.runMetrics,
      stage_version: result.stageVersion,
      failed_attempts: failedCount || 0,
      solution_available: result.status === 'passed' || (failedCount || 0) >= 3,
      enrollment: updatedEnrollment,
      ...(isMultiLesson
        ? {
            lesson_id: targetLesson?.id ? String(targetLesson.id) : params.lessonId,
            passed_lessons: passedLessons,
            total_lessons: stageLessons.length,
            all_lessons_passed: allLessonsPassed,
          }
        : {}),
    };
  }

  /** A stage's solution belongs to its own challenge and paid tier. */
  private static async assertStageAccess(
    stage: { program_id: string; access_tier?: string },
    enrollment: { program_id: string },
    userId: string
  ) {
    if (stage.program_id !== enrollment.program_id) {
      throw Object.assign(new Error('Stage not found'), { statusCode: 404 });
    }
    if (stage.access_tier === 'paid' && !(await CourseAccessService.hasPaidPlan(userId))) {
      throw Object.assign(new Error('Upgrade to Forge Pro to view paid break rounds'), {
        statusCode: 403,
        code: 'PAID_STAGE_LOCKED',
      });
    }
  }

  static async unlockStageSolution(enrollmentId: string, stageId: string, userId: string, lessonId?: string) {
    const stage = await this.resolveStageForExecution(stageId);
    if (!stage) {
      const err = new Error('Stage not found') as any;
      err.statusCode = 404;
      throw err;
    }

    const { data: enrollment } = await supabase
      .from('build_enrollments')
      .select('id, completed_stages, program_id')
      .eq('id', enrollmentId)
      .eq('user_id', userId)
      .is('deleted_at', null)
      .single();

    if (!enrollment) {
      const err = new Error('Enrollment not found') as any;
      err.statusCode = 404;
      throw err;
    }
    await this.assertStageAccess(stage, enrollment, userId);

    const completed = Array.isArray(enrollment.completed_stages) && enrollment.completed_stages.includes(stage.stage_number);
    const { count: failedCount } = await supabase
      .from('build_stage_results')
      .select('id', { count: 'exact', head: true })
      .eq('enrollment_id', enrollmentId)
      .eq('stage_id', stageId)
      .eq('status', 'failed')
      .eq('is_quick_run', false);

    const allowImmediate = Boolean((stage.acceptance_contract as any)?.workspace_config?.allow_solution_reveal);

    if (!completed && !allowImmediate && (failedCount || 0) < 3) {
      const err = new Error(`Try at least 3 Submit attempts before unlocking the reference solution (${failedCount || 0}/3 used).`) as any;
      err.statusCode = 403;
      err.code = 'SOLUTION_LOCKED';
      throw err;
    }

    // Mark latest attempt on this stage (or record a viewed marker) as solution_viewed = true
    const { data: latest } = await supabase
      .from('build_stage_results')
      .select('id')
      .eq('enrollment_id', enrollmentId)
      .eq('stage_id', stageId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (latest?.id) {
      await supabase
        .from('build_stage_results')
        .update({ solution_viewed: true })
        .eq('id', latest.id);
    }

    const stageLessons = Array.isArray((stage.acceptance_contract as any)?.lessons)
      ? ((stage.acceptance_contract as any).lessons as any[])
      : [];
    const targetLesson = lessonId ? stageLessons.find((l) => String(l.id) === String(lessonId)) : stageLessons[0];
    const resolvedSolution =
      (targetLesson?.solution_files && typeof targetLesson.solution_files === 'object' && Object.keys(targetLesson.solution_files).length > 0
        ? targetLesson.solution_files
        : stage.solution_files) || {};

    return {
      solution_viewed: true,
      solution_files: resolvedSolution,
      stage_version: stage.stage_version || 1,
      ...(targetLesson?.id ? { lesson_id: String(targetLesson.id) } : {}),
    };
  }

  static async submitBreakExplain(enrollmentId: string, stageId: string, userId: string, answers: number[]) {
    const stage = await this.resolveStageForExecution(stageId);
    if (!stage) {
      const err = new Error('Stage not found') as any;
      err.statusCode = 404;
      throw err;
    }

    const { data: enrollment } = await supabase
      .from('build_enrollments')
      .select('id, completed_stages, program_id')
      .eq('id', enrollmentId)
      .eq('user_id', userId)
      .is('deleted_at', null)
      .single();

    if (!enrollment) {
      const err = new Error('Enrollment not found') as any;
      err.statusCode = 404;
      throw err;
    }

    await this.assertStageAccess(stage, enrollment, userId);

    const stagePassed = Array.isArray(enrollment.completed_stages) && enrollment.completed_stages.includes(stage.stage_number);
    if (!stagePassed) {
      const err = new Error('Pass the Break Round tests before submitting your explanation.') as any;
      err.statusCode = 400;
      throw err;
    }

    const cfg = (stage.break_config || {}) as Record<string, any>;
    const questions = Array.isArray(cfg.explainQuestions) ? cfg.explainQuestions : [];
    if (questions.length === 0) {
      return { passed: true, results: [], solution_files: stage.solution_files || {} };
    }

    const results = questions.map((q: any, idx: number) => {
      const picked = answers[idx];
      const expectedIndex = Number(q.correctIndex ?? q.correct_index ?? 0);
      const correct = picked === expectedIndex;
      return {
        id: q.id || `q${idx + 1}`,
        correct,
        selectedIndex: picked,
        correctIndex: expectedIndex,
        explanation: String(q.explanation || ''),
      };
    });

    const allCorrect = results.every((r: any) => r.correct);

    const { data: latest } = await supabase
      .from('build_stage_results')
      .select('id')
      .eq('enrollment_id', enrollmentId)
      .eq('stage_id', stageId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (latest?.id) {
      await supabase
        .from('build_stage_results')
        .update({
          explain_answers: {
            completed: allCorrect,
            answers,
            results,
            submittedAt: new Date().toISOString(),
          },
        })
        .eq('id', latest.id);
    }

    if (allCorrect) {
      await pool.query(
        `UPDATE public.build_enrollments SET project_state = 'fixed', fixed_at = COALESCE(fixed_at, now()), updated_at = now() WHERE id = $1`,
        [enrollmentId]
      );
    }

    return {
      passed: allCorrect,
      results,
      solution_files: allCorrect ? (stage.solution_files || {}) : undefined,
      break_config: allCorrect ? sanitizeBreakConfig(cfg, true) : undefined,
    };
  }

  static async exportSnapshotToGitHub(enrollmentId: string, userId: string) {
    const { data: enrollment } = await supabase
      .from('build_enrollments')
      .select('id, program_id, language, editor_draft, apprenticeship_programs!inner(slug, title)')
      .eq('id', enrollmentId)
      .eq('user_id', userId)
      .is('deleted_at', null)
      .single();

    if (!enrollment) {
      const err = new Error('Enrollment not found') as any;
      err.statusCode = 404;
      throw err;
    }

    const files = (enrollment.editor_draft || {}) as Record<string, string>;
    if (Object.keys(files).length === 0) {
      const err = new Error('No editor files saved yet to export.') as any;
      err.statusCode = 400;
      throw err;
    }

    const prog = (enrollment as any).apprenticeship_programs || {};
    const res = await GitHubService.exportFilesToRepo({
      userId,
      repoName: `forge-${prog.slug || 'project'}-${enrollment.language}`,
      description: `Forge project export: ${prog.title || 'Project'}`,
      files,
    });

    if (res.exported && res.repo_full_name && res.repo_url) {
      await pool.query(
        `UPDATE public.build_enrollments SET repo_full_name = COALESCE(repo_full_name, $2), repo_url = COALESCE(repo_url, $3), updated_at = now() WHERE id = $1`,
        [enrollmentId, res.repo_full_name, res.repo_url]
      );
    }

    return res;
  }

  static async getMyEnrollments(userId: string) {
    const { data, error } = await supabase
      .from('build_enrollments')
      .select(`
        *,
        apprenticeship_programs (*)
      `)
      .eq('user_id', userId)
      .is('deleted_at', null)
      .order('updated_at', { ascending: false });
    
    if (error) throw error;
    return (data || []).map((row: any) => omitWebhookSecret(row));
  }

  static async getLeaderboard(programId: string, language?: string) {
    let query = supabase
      .from('build_enrollments')
      .select('user_id, language, completed_stages, progress_percentage, current_stage, status, updated_at')
      .eq('program_id', programId)
      .order('progress_percentage', { ascending: false })
      .limit(50);

    if (language) {
      query = query.eq('language', language);
    }

    const { data, error } = await query;
    if (error) throw error;

    const enrollments = data || [];
    const userIds = [...new Set(enrollments.map((row: { user_id: string }) => row.user_id))];

    const userMap = new Map<string, { full_name?: string }>();
    const githubMap = new Map<string, string>();

    if (userIds.length > 0) {
      const [{ data: users }, { data: connections }] = await Promise.all([
        supabase.from('users').select('id, full_name').in('id', userIds),
        supabase
          .from('apprenticeship_github_connections')
          .select('user_id, github_username')
          .in('user_id', userIds)
          .eq('is_active', true),
      ]);

      (users || []).forEach((u: { id: string; full_name?: string }) => {
        userMap.set(u.id, u);
      });
      (connections || []).forEach((c: { user_id: string; github_username: string }) => {
        githubMap.set(c.user_id, c.github_username);
      });
    }

    const rows = enrollments.map((row: any, index: number) => {
      const user = userMap.get(row.user_id);
      const githubUsername = githubMap.get(row.user_id);
      const display_name =
        user?.full_name?.trim() ||
        githubUsername ||
        `Builder ${String(row.user_id).slice(0, 6)}`;

      return {
        rank: index + 1,
        user_id: row.user_id,
        display_name,
        github_username: githubUsername || null,
        language: row.language,
        progress_percentage: row.progress_percentage,
        stages_completed: Array.isArray(row.completed_stages) ? row.completed_stages.length : 0,
        current_stage: row.current_stage,
        status: row.status,
        updated_at: row.updated_at,
      };
    });

    return rows;
  }

  static async celebrateStage(
    userId: string,
    slug: string,
    stageNumber: number,
    opts?: { language?: string; enrollmentId?: string }
  ) {
    const challenge = await this.getChallengeBySlug(slug);
    if (!challenge) throw new Error('Challenge not found');

    let query = supabase
      .from('build_enrollments')
      .select('id, celebrated_stages, language')
      .eq('user_id', userId)
      .eq('program_id', challenge.id)
      .is('deleted_at', null);

    if (opts?.enrollmentId) {
      query = query.eq('id', opts.enrollmentId);
    } else if (opts?.language) {
      query = query.eq('language', opts.language);
    }

    const { data: matches, error: enrollmentError } = await query;
    if (enrollmentError) throw enrollmentError;
    if (!matches || matches.length === 0) {
      throw new Error('Enrollment not found');
    }
    if (matches.length > 1) {
      const err = new Error('Multiple enrollments found for this challenge; provide language or enrollment_id') as any;
      err.statusCode = 400;
      throw err;
    }

    const targetId = matches[0].id;
    const { rows } = await pool.query(
      `
      UPDATE public.build_enrollments
      SET celebrated_stages = (
        SELECT ARRAY(
          SELECT DISTINCT s
          FROM unnest(COALESCE(celebrated_stages, '{}'::integer[]) || ARRAY[$2::integer]) AS s
          ORDER BY s
        )
      ),
      updated_at = now()
      WHERE id = $1 AND user_id = $3 AND deleted_at IS NULL
      RETURNING *;
      `,
      [targetId, stageNumber, userId]
    );
    if (!rows[0]) throw new Error('Enrollment not found');
    return omitWebhookSecret(rows[0]);
  }

  static async adminListEnrollments(
    programId: string,
    filters?: { language?: string; status?: string; search?: string; limit?: number; offset?: number }
  ) {
    const conditions: string[] = ['e.program_id = $1', 'e.deleted_at IS NULL'];
    const params: unknown[] = [programId];

    if (filters?.language) {
      params.push(filters.language);
      conditions.push(`e.language = $${params.length}`);
    }
    if (filters?.status) {
      params.push(filters.status);
      conditions.push(`e.status = $${params.length}`);
    }
    if (filters?.search && filters.search.trim()) {
      const escaped = filters.search.trim().replace(/[\\%_]/g, '\\$&');
      params.push(`%${escaped}%`);
      conditions.push(`(u.full_name ILIKE $${params.length} ESCAPE '\\' OR u.email ILIKE $${params.length} ESCAPE '\\')`);
    }

    const whereClause = conditions.join(' AND ');
    const limit = Math.min(100, Math.max(1, Math.trunc(Number(filters?.limit) || 50)));
    const offset = Math.max(0, Math.trunc(Number(filters?.offset) || 0));

    const countResult = await pool.query(
      `
      SELECT COUNT(*)::int AS total
      FROM public.build_enrollments e
      LEFT JOIN public.users u ON u.id = e.user_id
      WHERE ${whereClause}
      `,
      params
    );
    const total = Number(countResult.rows[0]?.total || 0);

    if (total === 0) {
      return { enrollments: [], total: 0 };
    }

    const pageParams = [...params, limit, offset];
    const dataResult = await pool.query(
      `
      SELECT
        e.id, e.user_id, e.program_id, e.language, e.build_mode,
        e.current_stage, e.completed_stages, e.celebrated_stages,
        e.total_stages, e.progress_percentage, e.repo_full_name, e.repo_url,
        e.status, e.started_at, e.completed_at, e.last_push_at, e.created_at, e.updated_at,
        u.full_name AS user_full_name, u.email AS user_email, u.avatar_url AS user_avatar_url
      FROM public.build_enrollments e
      LEFT JOIN public.users u ON u.id = e.user_id
      WHERE ${whereClause}
      ORDER BY e.created_at DESC
      LIMIT $${pageParams.length - 1} OFFSET $${pageParams.length}
      `,
      pageParams
    );

    const enrollmentList = dataResult.rows || [];
    if (enrollmentList.length === 0) {
      return { enrollments: [], total };
    }

    const enrollmentIds = enrollmentList.map((e: any) => e.id);
    const { data: stageResults } = await supabase
      .from('build_stage_results')
      .select('*, build_stages!inner(stage_number, title)')
      .in('enrollment_id', enrollmentIds)
      .order('created_at', { ascending: false });

    const resultsByEnrollment = new Map<string, any[]>();
    for (const r of (stageResults || []) as any[]) {
      const list = resultsByEnrollment.get(r.enrollment_id) || [];
      list.push(r);
      resultsByEnrollment.set(r.enrollment_id, list);
    }

    const enrichedEnrollments = enrollmentList.map((row: any) => {
      const { user_full_name, user_email, user_avatar_url, ...enrollment } = row;
      return {
        ...enrollment,
        user: {
          id: row.user_id,
          full_name: user_full_name,
          email: user_email,
          avatar_url: user_avatar_url,
        },
        stage_results: resultsByEnrollment.get(row.id) || [],
      };
    });

    return { enrollments: enrichedEnrollments, total };
  }

  static async adminManualPassStage(enrollmentId: string, stageId: string, adminUserId: string) {
    const { data: enrollment, error: enrollmentError } = await supabase
      .from('build_enrollments')
      .select('*')
      .eq('id', enrollmentId)
      .single();

    if (enrollmentError || !enrollment) throw new Error('Enrollment not found');

    let stage;
    if (stageId === 'current') {
      const { data: currentStage, error: stageError } = await supabase
        .from('build_stages')
        .select('*')
        .eq('program_id', enrollment.program_id)
        .eq('stage_number', enrollment.current_stage)
        .eq('is_active', true)
        .single();
      if (stageError || !currentStage) throw new Error('Stage not found');
      stage = currentStage;
    } else {
      const { data: specificStage, error: stageError } = await supabase
        .from('build_stages')
        .select('*')
        .eq('id', stageId)
        .single();
      if (stageError || !specificStage) throw new Error('Stage not found');
      if (specificStage.program_id !== enrollment.program_id) {
        throw new Error('Stage does not belong to this enrollment');
      }
      stage = specificStage;
    }

    const { count } = await supabase
      .from('build_stage_results')
      .select('id', { count: 'exact', head: true })
      .eq('enrollment_id', enrollmentId)
      .eq('stage_id', stage.id);
    const attemptNumber = (count || 0) + 1;

    // Insert a passed result with manual override
    const { error: insertError } = await supabase
      .from('build_stage_results')
      .insert({
        enrollment_id: enrollmentId,
        stage_id: stage.id,
        user_id: enrollment.user_id,
        commit_hash: 'manual_override',
        status: 'passed',
        test_output: 'Manually passed by admin',
        exit_code: 0,
        execution_time_ms: 0,
        attempt_number: attemptNumber,
        structured_feedback: { verdict: 'passed', manual_override: true },
        is_manual_override: true,
        overridden_by_admin_id: adminUserId,
        completed_at: new Date().toISOString(),
      });
    if (insertError) throw insertError;

    // Determine active stages so current_stage moves to the lowest incomplete active
    // stage and status becomes 'completed' only when all active stages are passed.
    const { data: activeStages, error: activeStagesError } = await supabase
      .from('build_stages')
      .select('stage_number')
      .eq('program_id', enrollment.program_id)
      .eq('is_active', true)
      .order('stage_number', { ascending: true });
    if (activeStagesError) throw activeStagesError;

    const completed = Array.from(new Set([...(enrollment.completed_stages || []), stage.stage_number])).sort((a, b) => a - b);
    const activeStageNumbers: number[] = (activeStages || []).map((s: any) => s.stage_number);
    const incompleteActive = activeStageNumbers.filter((n) => !completed.includes(n));
    const finished = activeStageNumbers.length > 0 && incompleteActive.length === 0;
    const totalActive = activeStageNumbers.length || enrollment.total_stages || 0;
    const completedActiveCount = activeStageNumbers.length > 0
      ? activeStageNumbers.filter((n) => completed.includes(n)).length
      : completed.length;
    const nextStage = finished
      ? (activeStageNumbers[activeStageNumbers.length - 1] ?? enrollment.current_stage)
      : (incompleteActive[0] ?? enrollment.current_stage);

    const progressPct =
      totalActive > 0 ? Math.round((completedActiveCount / totalActive) * 10000) / 100 : 0;

    const { error: updateError } = await supabase
      .from('build_enrollments')
      .update({
        completed_stages: completed,
        current_stage: nextStage,
        total_stages: totalActive,
        progress_percentage: progressPct,
        status: finished ? 'completed' : 'in_progress',
        completed_at: finished ? (enrollment.completed_at || new Date().toISOString()) : null,
      })
      .eq('id', enrollmentId);

    if (updateError) throw updateError;
  }

  /**
   * Check that a GitHub repo URL points at a real, public repository.
   * Uses `GITHUB_BOT_TOKEN` when configured to avoid unauthenticated 60 req/hr limits.
   */
  private static async checkGithubRepoAccessible(rawUrl: string): Promise<{ ok: boolean; reason?: string }> {
    let owner: string | undefined;
    let repo: string | undefined;
    try {
      const url = new URL(rawUrl);
      if (url.hostname !== 'github.com' && url.hostname !== 'www.github.com') {
        return { ok: false, reason: 'Submit a github.com repository URL.' };
      }
      const parts = url.pathname.split('/').filter(Boolean);
      [owner, repo] = parts;
      repo = repo?.replace(/\.git$/, '');
    } catch {
      return { ok: false, reason: 'Enter a valid GitHub repository URL, e.g. https://github.com/you/your-app' };
    }
    if (!owner || !repo || !/^[A-Za-z0-9._-]+$/.test(owner) || !/^[A-Za-z0-9._-]+$/.test(repo)) {
      return { ok: false, reason: 'Enter a valid GitHub repository URL, e.g. https://github.com/you/your-app' };
    }

    try {
      const headers: Record<string, string> = {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'learning-haven-build-haven',
      };
      if (process.env.GITHUB_BOT_TOKEN) {
        headers.Authorization = `Bearer ${process.env.GITHUB_BOT_TOKEN}`;
      }
      const res = await fetch(`https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`, {
        headers,
        signal: AbortSignal.timeout(8_000),
      });
      if (res.status === 404) return { ok: false, reason: 'Repository not found — make sure it exists and is public.' };
      if (!res.ok) return { ok: false, reason: `GitHub returned an error (${res.status}) checking that repository.` };
      const data = (await res.json()) as { private?: boolean };
      if (data.private) return { ok: false, reason: 'That repository is private — make it public so we can verify it.' };
      return { ok: true };
    } catch (err) {
      logger.warn('GitHub repo accessibility check failed', { rawUrl, err });
      return { ok: false, reason: 'Could not reach GitHub to verify that repository. Please try again.' };
    }
  }

  /**
   * Submit a vibe-mode stage for gate verification.
   *
   * `live_url` submissions run real Playwright journeys against the
   * deployment right now (synchronous — capped to a tight time budget so the
   * request stays fast; see vibeVerifier.ts). `github_push` submissions get
   * a real existence/visibility check against GitHub but are not yet built
   * end-to-end (auto build+serve of an arbitrary repo needs a proper sandbox
   * — running `npm install` against untrusted code with network access is a
   * meaningfully bigger security surface than driving a browser against a
   * URL the learner already deployed) — those come back as 'pending_review'
   * rather than a fake pass or fail, and don't advance progress on their own.
   */
  static async submitVibeStage(params: {
    enrollmentId: string;
    stageId: string;
    userId: string;
    submissionSource: 'github_push' | 'live_url';
    submissionRef: string; // GitHub repo URL or live deployment URL
  }): Promise<VibeVerificationResult> {
    const { data: enrollment } = await supabase
      .from('build_enrollments')
      .select('*')
      .eq('id', params.enrollmentId)
      .single();
    if (!enrollment) throw new Error('Enrollment not found');
    if (enrollment.user_id !== params.userId) {
      const err = new Error('This enrollment does not belong to you');
      (err as any).statusCode = 403;
      throw err;
    }
    if (enrollment.build_mode !== 'vibe') {
      throw new Error('This enrollment is not in vibe mode');
    }

    if (inFlightVibeEnrollments.has(params.enrollmentId)) {
      const err = new Error('A verification run is already in progress for this enrollment. Please wait for it to finish.') as any;
      err.statusCode = 429;
      throw err;
    }
    inFlightVibeEnrollments.add(params.enrollmentId);

    try {
      const allowed = await BuildHavenService.checkRateLimit(params.enrollmentId, 20);
      if (!allowed) {
        const err = new Error('Rate limit exceeded: maximum 20 submissions per hour. Please wait before trying again.') as Error & { statusCode?: number };
        err.statusCode = 429;
        throw err;
      }

      const stage = await BuildHavenService.resolveStageForExecution(params.stageId);

      if (!stage) throw new Error('Stage not found');
      if (stage.program_id !== enrollment.program_id) {
        throw new Error('Stage does not belong to this enrollment');
      }
      if (stage.verification_type !== 'contract') {
        throw new Error('Stage is not a vibe/contract stage');
      }
      if (stage.stage_number !== enrollment.current_stage) {
        throw new Error('You can only submit your current stage — earlier and later stages are read-only here.');
      }

      const contract = (stage.acceptance_contract || {}) as { journeys?: Journey[] };
      const journeys = contract.journeys || [];

      let result: VibeVerificationResult;
      if (params.submissionSource === 'live_url') {
        try {
          result = await runVibeVerification({ journeys, submissionRef: params.submissionRef });
        } catch (err) {
          if (err instanceof SubmissionUrlError || err instanceof VibeBusyError || (err as any)?.statusCode === 429) {
            throw err;
          }
          logger.error('Vibe verification failed unexpectedly', err);
          result = {
            verdict: 'failed',
            gates_passed: 0,
            gates_total: journeys.length,
            score_pct: 0,
            gate_results: [],
            logs_tail: `[vibe] Verification could not run: ${err instanceof Error ? err.message : String(err)}`,
            duration_ms: 0,
            submission_source: 'live_url',
            submission_ref: params.submissionRef,
          };
        }
      } else {
        const startedAt = Date.now();
        const check = await BuildHavenService.checkGithubRepoAccessible(params.submissionRef);
        result = {
          verdict: check.ok ? 'pending_review' : 'failed',
          gates_passed: 0,
          gates_total: journeys.length,
          score_pct: 0,
          gate_results: journeys.map((j) => ({
            journeyId: j.id,
            label: j.label,
            passed: false,
            steps_passed: 0,
            steps_total: (j.steps || []).length,
            failure_reason: check.ok
              ? 'Automated verification for GitHub repo submissions is not available yet — this submission is queued for manual review.'
              : check.reason,
            screenshot_url: null,
          })),
          logs_tail: check.ok
            ? `[vibe] Repository ${params.submissionRef} verified reachable and public. Automated build+test verification for repo submissions is not yet available — flagged for manual review. In the meantime, deploy your app and submit its live URL instead for instant automated verification.`
            : `[vibe] ${check.reason}`,
          duration_ms: Date.now() - startedAt,
          submission_source: 'github_push',
          submission_ref: params.submissionRef,
        };
      }

      const dbStatus: 'passed' | 'failed' | 'pending_review' =
        result.verdict === 'passed'
          ? 'passed'
          : result.verdict === 'pending_review'
            ? 'pending_review'
            : 'failed';

      await BuildHavenService.recordStageResult({
        enrollmentId: params.enrollmentId,
        stageId: params.stageId,
        userId: params.userId,
        commitHash: null,
        status: dbStatus,
        output: result.logs_tail,
        exitCode: null,
        executionTimeMs: result.duration_ms,
        structuredFeedback: result as unknown as Record<string, unknown>,
        submissionSource: params.submissionSource,
        submissionRef: params.submissionRef,
      });

      if (result.verdict === 'passed') {
        await BuildHavenService.advanceEnrollmentOnStagePass(enrollment.id, stage.stage_number);
      }

      // Broadcast on the same channel the traditional-mode worker uses so the
      // workspace UI's existing realtime handler (stage-pass modal, confetti,
      // leaderboard refresh) works identically for vibe submissions.
      try {
        await supabase.channel(`build:${params.enrollmentId}`).send({
          type: 'broadcast',
          event: 'stage_result',
          payload: {
            enrollmentId: params.enrollmentId,
            stageId: params.stageId,
            stageNumber: stage.stage_number,
            stage_number: stage.stage_number,
            status: dbStatus,
            output: result.logs_tail,
            structuredFeedback: result,
          },
        });
        await supabase.channel(`build:${params.enrollmentId}`).send({
          type: 'broadcast',
          event: 'verification_complete',
          payload: { enrollmentId: params.enrollmentId, status: dbStatus },
        });
      } catch (err) {
        logger.warn('Failed to broadcast vibe stage_result', { enrollmentId: params.enrollmentId, err });
      }

      return result;
    } finally {
      inFlightVibeEnrollments.delete(params.enrollmentId);
    }
  }

  private static async syncStageCount(programId: string) {
    const { count } = await supabase
      .from('build_stages')
      .select('id', { head: true, count: 'exact' })
      .eq('program_id', programId)
      .eq('is_active', true);

    await supabase
      .from('apprenticeship_programs')
      .update({ total_projects: count || 0 })
      .eq('id', programId);
  }

  // ---- Phase 2: Admin archive (soft-delete) ----

  static async archiveChallenge(id: string) {
    const { data, error } = await supabase
      .from('apprenticeship_programs')
      .update({ status: 'archived' })
      .eq('id', id)
      .eq('program_type', 'build_challenge')
      .select()
      .single();
    if (error) throw error;
    return data;
  }

  static async hardDeleteChallenge(id: string) {
    // Delete stage results for all stages belonging to this program
    const { data: stages } = await supabase.from('build_stages').select('id').eq('program_id', id);
    const stageIds = (stages || []).map((s: any) => s.id);
    if (stageIds.length > 0) {
      await supabase.from('build_stage_results').delete().in('stage_id', stageIds);
    }
    await supabase.from('build_enrollments').delete().eq('program_id', id);
    await supabase.from('build_stages').delete().eq('program_id', id);
    await supabase.from('build_challenge_languages').delete().eq('program_id', id);

    const { error } = await supabase
      .from('apprenticeship_programs')
      .delete()
      .eq('id', id)
      .eq('program_type', 'build_challenge');

    if (error) throw error;
    return { message: 'Challenge permanently deleted' };
  }

  static async bulkDeleteChallenges(ids: string[], permanent: boolean = false) {
    if (!ids || ids.length === 0) return { message: 'No IDs provided', count: 0 };
    if (permanent) {
      for (const id of ids) {
        await this.hardDeleteChallenge(id);
      }
      return { message: `${ids.length} challenge(s) permanently deleted`, count: ids.length };
    } else {
      const { error } = await supabase
        .from('apprenticeship_programs')
        .update({ status: 'archived' })
        .in('id', ids)
        .eq('program_type', 'build_challenge');
      if (error) throw error;
      return { message: `${ids.length} challenge(s) archived`, count: ids.length };
    }
  }

  // ---- Phase 2: Admin analytics ----

  static async getAnalytics(programId: string) {
    const { data: enrollments } = await supabase
      .from('build_enrollments')
      .select('id, user_id, language, current_stage, completed_stages, progress_percentage, status, started_at, completed_at, last_push_at')
      .eq('program_id', programId);

    const enrollmentList = enrollments || [];
    if (enrollmentList.length === 0) {
      return {
        enrollments: [],
        stageStats: [],
        summary: { total: 0, active: 0, activeThisWeek: 0, completed: 0, completionRate: 0, avgProgress: 0 },
      };
    }

    const enrollmentIds = enrollmentList.map((e: any) => e.id);
    const { data: results } = await supabase
      .from('build_stage_results')
      .select('id, enrollment_id, stage_id, status, execution_time_ms, created_at, build_stages!inner(stage_number, title)')
      .in('enrollment_id', enrollmentIds);

    const resultList = results || [];

    // Per-stage stats (exclude pending_review from failed/pass-rate denominator)
    const stageMap = new Map<string, { stage_number: number; title: string; attempts: number; passed: number; pending_review: number; totalTimeMs: number }>();
    for (const r of resultList as any[]) {
      const key = r.stage_id;
      if (!stageMap.has(key)) {
        stageMap.set(key, {
          stage_number: r.build_stages.stage_number,
          title: r.build_stages.title,
          attempts: 0,
          passed: 0,
          pending_review: 0,
          totalTimeMs: 0,
        });
      }
      const entry = stageMap.get(key)!;
      if (r.status === 'pending_review') {
        entry.pending_review += 1;
        continue;
      }
      entry.attempts += 1;
      if (r.status === 'passed') entry.passed += 1;
      entry.totalTimeMs += r.execution_time_ms || 0;
    }

    const stageStats = Array.from(stageMap.values())
      .sort((a, b) => a.stage_number - b.stage_number)
      .map((s) => ({
        ...s,
        pass_rate: s.attempts > 0 ? Math.round((s.passed / s.attempts) * 100) : 0,
        avg_time_ms: s.attempts > 0 ? Math.round(s.totalTimeMs / s.attempts) : 0,
      }));

    const now = new Date();
    const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const activeThisWeek = enrollmentList.filter((e: any) =>
      e.last_push_at && new Date(e.last_push_at) > weekAgo
    ).length;
    const completed = enrollmentList.filter((e: any) => e.status === 'completed').length;
    const avgProgress = enrollmentList.length > 0
      ? Math.round(enrollmentList.reduce((sum: number, e: any) => sum + (Number(e.progress_percentage) || 0), 0) / enrollmentList.length)
      : 0;

    return {
      enrollments: enrollmentList,
      stageStats,
      summary: {
        total: enrollmentList.length,
        active: enrollmentList.filter((e: any) => e.status === 'in_progress').length,
        activeThisWeek,
        completed,
        completionRate: enrollmentList.length > 0 ? Math.round((completed / enrollmentList.length) * 100) : 0,
        avgProgress,
      },
    };
  }

  // ---- Phase 2: Rate limit check ----

  static async checkRateLimit(enrollmentId: string, maxPerHour = 20): Promise<boolean> {
    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const { count } = await supabase
      .from('build_stage_results')
      .select('id', { count: 'exact', head: true })
      .eq('enrollment_id', enrollmentId)
      .gte('created_at', oneHourAgo);
    return (count || 0) < maxPerHour;
  }

  // ---- Phase 3: Progress Badge API ----
  static async generateProgressBadgeSvg(
    username: string,
    challengeSlug: string,
    language?: string
  ): Promise<string | null> {
    if (!BADGE_USERNAME_RE.test(username) || !BADGE_SLUG_RE.test(challengeSlug)) {
      return null;
    }
    if (language !== undefined && !/^[a-z][a-z0-9_-]{0,31}$/i.test(language)) {
      return null;
    }

    // Look up public portfolio handle first, falling back to active GitHub username.
    let userId: string | null = null;
    const { data: portfolio } = await supabase
      .from('learner_portfolios')
      .select('user_id')
      .eq('handle', username.toLowerCase())
      .eq('is_public', true)
      .maybeSingle();

    if (portfolio?.user_id) {
      userId = portfolio.user_id;
    } else {
      const { data: githubConn } = await supabase
        .from('apprenticeship_github_connections')
        .select('user_id')
        .eq('github_username', username)
        .eq('is_active', true)
        .maybeSingle();
      userId = githubConn?.user_id || null;
    }

    if (!userId) return null;

    const { data: program } = await supabase
      .from('apprenticeship_programs')
      .select('id, title, total_projects')
      .eq('slug', challengeSlug)
      .eq('program_type', 'build_challenge')
      .maybeSingle();

    if (!program) return null;

    let enrollmentQuery = supabase
      .from('build_enrollments')
      .select('completed_stages, status')
      .eq('user_id', userId)
      .eq('program_id', program.id)
      .is('deleted_at', null);

    if (language) {
      enrollmentQuery = enrollmentQuery.eq('language', language.toLowerCase());
    }

    const { data: enrollment } = await enrollmentQuery
      .order('progress_percentage', { ascending: false })
      .limit(1)
      .maybeSingle();

    const completedCount = Array.isArray(enrollment?.completed_stages) ? enrollment.completed_stages.length : 0;
    const rawTotal = Number(program.total_projects) || 0;
    const totalStages = Math.max(1, rawTotal);
    const displayStage = Math.min(completedCount, totalStages);
    const isCompleted = enrollment?.status === 'completed' || (rawTotal > 0 && completedCount >= rawTotal);
    const progress = Math.min(100, Math.round((displayStage / totalStages) * 100));

    // Colors
    const bgColor = '#1e1e24';
    const textColor = '#ffffff';
    const progressBg = '#333333';
    const progressFill = isCompleted ? '#22c55e' : '#eab308'; // green for complete, yellow for in progress
    const borderColor = '#3f3f46';

    const width = 280;
    const height = 80;
    const safeTitle = escapeXml(String(program.title || 'Challenge'));
    const safeUsername = escapeXml(username);

    return `
      <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" fill="none" xmlns="http://www.w3.org/2000/svg">
        <rect width="${width}" height="${height}" rx="8" fill="${bgColor}" stroke="${borderColor}" stroke-width="1.5" />
        <text x="20" y="30" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif" font-size="14" font-weight="bold" fill="${textColor}">
          Build ${safeTitle}
        </text>
        <text x="${width - 20}" y="30" text-anchor="end" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif" font-size="12" fill="${textColor}" opacity="0.8">
          ${displayStage}/${totalStages} stages
        </text>
        <rect x="20" y="45" width="${width - 40}" height="10" rx="5" fill="${progressBg}" />
        <rect x="20" y="45" width="${(width - 40) * (progress / 100)}" height="10" rx="5" fill="${progressFill}" />
        <text x="20" y="70" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif" font-size="10" fill="${textColor}" opacity="0.6">
          @${safeUsername}
        </text>
      </svg>
    `.trim();
  }
}

async function runDockerInWorkspace(params: {
  dockerImage: string;
  workdir: string;
  shellCommand: string;
  timeoutMs: number;
  containerName: string;
  env?: Record<string, string>;
  /** Callback fired for each line of stdout/stderr for live streaming */
  onLogLine?: (line: string) => void;
}) {
  const envArgs: string[] = [];
  if (params.env) {
    for (const [key, value] of Object.entries(params.env)) {
      if (/^BH_RAND_[A-Z0-9_]+$/i.test(key) && /^[A-Za-z0-9_-]{0,64}$/.test(value)) {
        envArgs.push('-e', `${key}=${value}`);
      }
    }
  }

  return await new Promise<{ exitCode: number; stdout: string; stderr: string }>((resolve) => {
    // Note: --user is omitted because existing stage test images may rely on their
    // configured default user for tool caches and read-only workspace access.
    const child = spawn('docker', [
      'run',
      '--rm',
      '--name',
      params.containerName,
      '--network',
      'none',
      '--memory',
      '512m',
      '--memory-swap',
      '512m',
      '--cpus',
      '0.5',
      '--pids-limit',
      '128',
      '--cap-drop',
      'ALL',
      '--security-opt',
      'no-new-privileges:true',
      '--read-only',
      '--tmpfs',
      '/tmp:rw,noexec,nosuid,size=64m',
      '--ulimit',
      'nofile=256:256',
      '-e',
      'HOME=/tmp',
      ...envArgs,
      '-v',
      `${params.workdir}:/workspace:ro`,
      '-w',
      '/workspace',
      params.dockerImage,
      'sh',
      '-lc',
      params.shellCommand,
    ], { stdio: ['ignore', 'pipe', 'pipe'] });

    const stdoutAcc = createOutputAccumulator();
    const stderrAcc = createOutputAccumulator();
    let stdoutBuffer = '';
    let stderrBuffer = '';
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      if (CONTAINER_NAME_RE.test(params.containerName)) {
        const killer = spawn('docker', ['kill', params.containerName], { stdio: 'ignore' });
        killer.on('error', (err) => {
          logger.warn('Failed to kill timed-out docker container', { containerName: params.containerName, err });
        });
        killer.unref();
      }
      appendOutput(stderrAcc, '\n[runner] docker timeout');
      params.onLogLine?.('[runner] docker timeout');
      resolve({ exitCode: 124, stdout: stdoutAcc.text, stderr: stderrAcc.text });
    }, params.timeoutMs);

    child.stdout.on('data', (chunk) => {
      appendOutput(stdoutAcc, chunk);
      // Stream each line individually for live log output until capped
      if (params.onLogLine && !stdoutAcc.truncated) {
        stdoutBuffer += String(chunk);
        const lines = stdoutBuffer.split('\n');
        stdoutBuffer = lines.pop() || '';
        for (const line of lines) {
          params.onLogLine(line);
        }
      }
    });
    child.stderr.on('data', (chunk) => {
      appendOutput(stderrAcc, chunk);
      // Stream stderr lines too until capped
      if (params.onLogLine && !stderrAcc.truncated) {
        stderrBuffer += String(chunk);
        const lines = stderrBuffer.split('\n');
        stderrBuffer = lines.pop() || '';
        for (const line of lines) {
          params.onLogLine(line);
        }
      }
    });
    child.on('error', (error) => {
      clearTimeout(timer);
      appendOutput(stderrAcc, `\n${error.message}`);
      params.onLogLine?.(error.message);
      resolve({ exitCode: 1, stdout: stdoutAcc.text, stderr: stderrAcc.text });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      // Flush remaining buffered content
      if (params.onLogLine) {
        if (stdoutBuffer) params.onLogLine(stdoutBuffer);
        if (stderrBuffer) params.onLogLine(stderrBuffer);
      }
      resolve({ exitCode: code ?? 1, stdout: stdoutAcc.text, stderr: stderrAcc.text });
    });
  });
}

async function runProcess(
  command: string,
  args: string[],
  timeoutMs = 60_000,
  options?: { env?: NodeJS.ProcessEnv; secretsToRedact?: string[] }
) {
  const secrets = options?.secretsToRedact || [];
  return await new Promise<{ stdout: string; stderr: string }>((resolve, reject) => {
    const child = spawn(command, args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      env: options?.env,
    });
    const stdoutAcc = createOutputAccumulator();
    const stderrAcc = createOutputAccumulator();
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error(`${command} timed out`));
    }, timeoutMs);

    child.stdout.on('data', (chunk) => {
      appendOutput(stdoutAcc, chunk);
    });
    child.stderr.on('data', (chunk) => {
      appendOutput(stderrAcc, chunk);
    });
    child.on('error', (error) => {
      clearTimeout(timer);
      reject(new Error(redactSecrets(error.message, secrets)));
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) {
        resolve({ stdout: stdoutAcc.text, stderr: stderrAcc.text });
      } else {
        const safeArgs = args.map((arg) => redactSecrets(arg, secrets));
        const safeStderr = redactSecrets(stderrAcc.text, secrets);
        logger.warn('Process failed', { command, args: safeArgs, code, stderr: safeStderr });
        reject(new Error(safeStderr || `${command} failed`));
      }
    });
  });
}
