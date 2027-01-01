import { api, unwrap } from '../../../services/api.svc';
import { supabase } from '../../../lib/supabase';
import { randomUuid } from '../../../lib/utils';

import type { ChallengeLessonSpec, ChallengeWorkspaceConfig, DocBlock, VisualizerFrame } from '@/data/chapters';

const BASE = '/v1/build';

export interface BuildChallenge {
  id: string;
  slug: string;
  title: string;
  difficulty: string;
  status: string;
  product_contract?: string | null;
  reference_demo_url?: string | null;
  available_modes?: ('traditional' | 'vibe' | 'editor')[];
  default_mode?: 'traditional' | 'vibe' | 'editor';
  stages?: BuildStagePublic[];
  languages?: Array<{ language: string; setup_instructions?: string | null; docker_test_image?: string | null }>;
  [key: string]: unknown;
}

export interface BuildStagePublic {
  id: string;
  stage_number: number;
  short_id?: string;
  title: string;
  difficulty?: string;
  description?: string | null;
  instructions?: string | null;
  code_example?: string | null;
  hints?: string[];
  verification_type?: 'docker_test' | 'contract';
  stage_kind?: 'project_stage' | 'break_round';
  access_tier?: 'free' | 'paid';
  stage_version?: number;
  starter_files?: Record<string, string>;
  solution_files?: Record<string, string>;
  contract_markdown?: string | null;
  break_config?: {
    roundNumber?: number;
    attackType?: string;
    calibratedP95Ms?: number;
    seedRowCount?: number;
    simulationNotice?: string;
    incidentHeadline?: string;
    incidentBody?: string;
    explainQuestions?: Array<{
      id: string;
      prompt: string;
      options: string[];
      correctIndex?: number;
      explanation?: string;
    }>;
  };
  failed_attempts?: number;
  solution_available?: boolean;
  solution_viewed?: boolean;
  explain_completed?: boolean;
  locked_by_plan?: boolean;
  concepts_content?: string | null;
  docs_url?: string | null;
  lessons?: ChallengeLessonSpec[];
  acceptance_contract?: Record<string, unknown> | null;
  test_command?: string | null;
  success_criteria?: string | null;
  workspace_config?: ChallengeWorkspaceConfig;
  short_docs_md?: string | null;
  tutorial_md?: string | null;
  doc_blocks?: DocBlock[];
  visualizer?: {
    url?: string;
    task?: string;
    notes?: string;
    title?: string;
    frames?: VisualizerFrame[];
  };
  passed_lessons?: string[];
  has_solution?: boolean;
}

export interface BuildEnrollment {
  id: string;
  status: string;
  language?: string;
  build_mode?: 'traditional' | 'vibe' | 'editor';
  project_state?: 'not_started' | 'learning' | 'version_1' | 'breaking' | 'fixed';
  version_1_at?: string | null;
  fixed_at?: string | null;
  editor_draft?: Record<string, string> | null;
  editor_draft_saved_at?: string | null;
  current_stage?: number;
  completed_stages?: number[];
  total_stages?: number;
  progress_percentage?: number;
  repo_url?: string | null;
  repo_full_name?: string | null;
  [key: string]: unknown;
}

export interface BuildWorkspace {
  id: string;
  slug: string;
  challenge: BuildChallenge;
  enrollment?: BuildEnrollment | null;
  attempts?: Array<Record<string, any>>;
  has_paid_plan?: boolean;
  [key: string]: unknown;
}

export interface BuildRepository {
  full_name: string;
  [key: string]: unknown;
}

export interface BuildLeaderboardEntry {
  user_id: string;
  [key: string]: unknown;
}

export interface BuildEvent {
  type: string;
  payload: Record<string, unknown>;
}

export interface EditorStageRunResult {
  attempt: Record<string, any>;
  status: 'passed' | 'failed';
  output: string;
  failure_category: 'test_failed' | 'compile_error' | 'timed_out' | 'out_of_memory' | 'platform_error' | null;
  feedback: {
    verdict?: string;
    category?: string;
    summary?: string;
    checks?: Array<{ name: string; passed: boolean; sent: string; expected: string; actual: string }>;
    metrics?: Record<string, unknown>;
    logs_tail?: string;
    suggested_hint?: string | null;
  };
  metrics: Record<string, unknown>;
  stage_version: number;
  failed_attempts: number;
  solution_available: boolean;
  enrollment: BuildEnrollment | null;
  lesson_id?: string;
  passed_lessons?: string[];
  total_lessons?: number;
  all_lessons_passed?: boolean;
}

export const buildHavenService = {
  getMyEnrollments: () =>
    unwrap<{ enrollments: BuildEnrollment[] }>(api.get(`${BASE}/enrollments`)),
  listChallenges: (params?: { difficulty?: string; status?: string; language?: string }) =>
    unwrap<{ challenges: BuildChallenge[]; total: number }>(api.get(`${BASE}/challenges`, { params })),
  getChallengeBySlug: (slug: string) =>
    unwrap<{ challenge: BuildChallenge }>(api.get(`${BASE}/challenges/${slug}`)),
  getWorkspace: (slug: string, params?: { language?: string }) =>
    unwrap<{ workspace: BuildWorkspace }>(api.get(`${BASE}/challenges/${slug}/workspace`, { params })),
  getLeaderboard: (slug: string, params?: { language?: string }) =>
    unwrap<{ leaderboard: BuildLeaderboardEntry[] }>(api.get(`${BASE}/challenges/${slug}/leaderboard`, { params })),
  startChallenge: (slug: string, language: string, buildMode: 'traditional' | 'vibe' | 'editor' = 'traditional') =>
    unwrap<{ enrollment: BuildEnrollment; repository: BuildRepository | null; clone_command: string | null }>(
      api.post(`${BASE}/challenges/${slug}/start`, { language, build_mode: buildMode }, {
        headers: { 'Idempotency-Key': randomUuid() }
      })
    ),
  saveEditorDraft: (
    enrollmentId: string,
    files: Record<string, string>,
    lessonId?: string,
    stageId?: string
  ) =>
    unwrap<{ id: string; editor_draft_saved_at: string }>(
      api.put(`${BASE}/enrollments/${enrollmentId}/draft`, {
        files,
        ...(lessonId ? { lessonId } : {}),
        ...(stageId ? { stageId } : {}),
      })
    ),
  submitEditorStage: (
    enrollmentId: string,
    stageId: string,
    files: Record<string, string>,
    mode: 'run' | 'submit',
    lessonId?: string
  ) =>
    unwrap<EditorStageRunResult>(
      api.post(`${BASE}/enrollments/${enrollmentId}/stages/${stageId}/submit`, {
        files,
        mode,
        ...(lessonId ? { lessonId } : {}),
      })
    ),
  unlockStageSolution: (enrollmentId: string, stageId: string, lessonId?: string) =>
    unwrap<{ solution_viewed: boolean; solution_files: Record<string, string>; stage_version: number }>(
      api.post(
        `${BASE}/enrollments/${enrollmentId}/stages/${stageId}/unlock-solution`,
        lessonId ? { lessonId } : {}
      )
    ),
  submitBreakExplain: (enrollmentId: string, stageId: string, answers: number[]) =>
    unwrap<{
      passed: boolean;
      results: Array<{ id: string; correct: boolean; selectedIndex: number; correctIndex: number; explanation: string }>;
      solution_files?: Record<string, string>;
      break_config?: BuildStagePublic['break_config'];
    }>(api.post(`${BASE}/enrollments/${enrollmentId}/stages/${stageId}/explain`, { answers })),
  exportToGithub: (enrollmentId: string) =>
    unwrap<{
      exported: boolean;
      github_connected: boolean;
      repo_full_name?: string;
      repo_url?: string;
      files_pushed?: number;
    }>(api.post(`${BASE}/enrollments/${enrollmentId}/export-github`)),
  vibeSubmitStage: (enrollmentId: string, stageId: string, submissionRef: string, submissionSource: 'github_push' | 'live_url' = 'github_push') =>
    unwrap<{ result: Record<string, unknown> }>(
      api.post(`${BASE}/enrollments/${enrollmentId}/stages/${stageId}/vibe-submit`, {
        submission_ref: submissionRef,
        submission_source: submissionSource,
      })
    ),
  celebrateStage: (slug: string, stageNumber: number) =>
    unwrap<void>(api.post(`${BASE}/challenges/${slug}/stages/${stageNumber}/celebrate`)),
  subscribeToEnrollmentEvents: (enrollmentId: string, callback: (event: BuildEvent) => void) => {
    if (!supabase) return () => {};
    const unwrapPayload = (msg: unknown): Record<string, unknown> => {
      if (msg && typeof msg === 'object' && 'payload' in msg) {
        const inner = (msg as { payload?: unknown }).payload;
        if (inner && typeof inner === 'object') return inner as Record<string, unknown>;
      }
      return (msg && typeof msg === 'object' ? msg : {}) as Record<string, unknown>;
    };
    const channel = supabase.channel(`build:${enrollmentId}`)
      .on('broadcast', { event: 'attempt_started' }, (msg) => callback({ type: 'attempt_started', payload: unwrapPayload(msg) }))
      .on('broadcast', { event: 'verification_started' }, (msg) => callback({ type: 'verification_started', payload: unwrapPayload(msg) }))
      .on('broadcast', { event: 'verification_queued' }, (msg) => callback({ type: 'verification_queued', payload: unwrapPayload(msg) }))
      .on('broadcast', { event: 'log_line' }, (msg) => callback({ type: 'log_line', payload: unwrapPayload(msg) }))
      .on('broadcast', { event: 'stage_result' }, (msg) => callback({ type: 'stage_result', payload: unwrapPayload(msg) }))
      .on('broadcast', { event: 'verification_complete' }, (msg) => callback({ type: 'verification_complete', payload: unwrapPayload(msg) }))
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  },
};

