import { api } from '../../../services/api.svc';

export interface RouteUiConfig {
  auto_expand_challenge?: boolean;
  default_route_tab?: 'curriculum' | 'projects';
  default_path_view?: 'stepping' | 'roadmap' | 'split';
  show_contract_tab?: boolean;
  show_step_orbs?: boolean;
  guest_badge_label?: string;
  pipeline_labels?: Array<{ id: string; label: string }>;
}

export interface RouteBanner {
  id: string;
  route_id: string;
  title: string;
  body: string | null;
  badge_label: string | null;
  tone: 'info' | 'reward' | 'success' | 'warning';
  placement: 'top' | 'between_sections' | 'before_projects';
  cta_label: string | null;
  cta_action_type: 'none' | 'course' | 'chapter' | 'project' | 'roadmap_node' | 'tab_projects' | 'url';
  cta_target: string | null;
  order_index: number;
  is_active: boolean;
}

export interface RouteNodeResource {
  label: string;
  url: string;
  kind?: string;
}

export interface RouteInteractiveNode {
  id: string;
  route_id: string;
  parent_node_id: string | null;
  unit_label: string | null;
  node_kind: 'chapter' | 'course' | 'project' | 'roadmap_topic' | 'banner' | 'custom';
  title: string;
  subtitle: string | null;
  description_md: string | null;
  icon_name: string;
  accent_tone: string;
  layout_lane: 'auto' | 'left' | 'center' | 'right';
  order_index: number;
  linked_course_id: string | null;
  linked_chapter_id: string | null;
  linked_program_id: string | null;
  linked_stage_number: number | null;
  custom_url: string | null;
  click_behavior: 'inspector' | 'navigate';
  resources_json: RouteNodeResource[];
  metadata_json: Record<string, any>;
  is_published: boolean;
  linked_course_slug?: string | null;
  linked_course_title?: string | null;
  linked_chapter_number?: number | null;
  linked_chapter_title?: string | null;
  linked_project_slug?: string | null;
  linked_project_title?: string | null;
  user_status?: 'todo' | 'in_progress' | 'completed';
}

export interface LearningRouteSummary {
  id: string;
  slug: string;
  title: string;
  tagline: string | null;
  description: string | null;
  status: 'active' | 'coming_soon' | 'archived';
  sort_order: number;
  default_project_id: string | null;
  project_slug: string | null;
  project_title: string | null;
  project_tagline: string | null;
  project_stage_count: number | null;
  project_count?: number;
  course_count: number;
  chapter_count: number;
  estimated_hours: number | null;
  badge_label?: string | null;
  overview_heading?: string | null;
  overview_summary?: string | null;
  projects_heading?: string | null;
  projects_summary?: string | null;
  primary_cta_label?: string | null;
  continue_cta_label?: string | null;
  projects_cta_label?: string | null;
  safety_disclaimer?: string | null;
  ui_config?: RouteUiConfig;
}

export interface RouteProjectEntry {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  short_tagline: string | null;
  difficulty_level?: string | null;
  product_contract: string | null;
  available_modes: string[];
  default_mode: string;
  order_index?: number;
  is_primary?: boolean;
  recommended_after_course_order?: number | null;
  stages: Array<{
    id: string;
    stage_number: number;
    short_id: string;
    title: string;
    difficulty: string;
    description: string | null;
    stage_kind: 'project_stage' | 'break_round';
    access_tier: 'free' | 'paid';
    stage_version: number;
    break_config?: Record<string, any>;
    passed: boolean;
    locked_by_plan: boolean;
  }>;
  enrollment: {
    id: string;
    language: string;
    build_mode: string;
    project_state: 'not_started' | 'learning' | 'version_1' | 'breaking' | 'fixed';
    current_stage: number;
    completed_stages: number[];
    total_stages: number;
    progress_percentage: number;
    status: string;
  } | null;
}

export interface RouteDetailResponse {
  route: LearningRouteSummary;
  courses: Array<{
    id: string;
    title: string;
    slug: string;
    description: string | null;
    difficulty_level: string;
    is_premium: boolean;
    track_order: number | null;
    est_hours: number | null;
    chapters: Array<{
      id: string;
      course_id: string;
      chapter_number: number;
      title: string;
      topic_tag: string | null;
      difficulty: string;
      story_hook: string | null;
      est_minutes: number | null;
      content_version: number;
      project_stage_id: string | null;
      access_tier: 'free' | 'paid';
      locked_by_plan: boolean;
      steps: Array<{
        id: string;
        step_number: number;
        type: string;
        title: string;
        step_version: number;
      }>;
      progress: {
        status: string;
        steps_completed?: string[];
        challenge_passed?: boolean;
        quiz_score?: number;
        tasks_completed?: number;
      } | null;
    }>;
  }>;
  projects?: RouteProjectEntry[];
  project: RouteProjectEntry | null;
  banners?: RouteBanner[];
  nodes?: RouteInteractiveNode[];
  has_paid_plan: boolean;
}

export interface ChallengeLessonSpec {
  id: string;
  title: string;
  summary?: string;
  concept_tag?: string;
  doc_md?: string;
  doc_config?: import('../../../data/chapters').DocConfig;
  doc_blocks?: import('../../../data/chapters').DocBlock[];
  short_docs_md?: string;
  tutorial_md?: string;
  contract_md?: string;
  assignment_md?: string;
  hints?: string[];
  starter_files: Record<string, string>;
  read_only_files?: string[];
  has_solution?: boolean;
  solution_files?: Record<string, string>;
  visualizer?: {
    url?: string;
    task?: string;
    notes?: string;
    title?: string;
    frames?: import('../../../data/chapters').VisualizerFrame[];
  };
}

export interface ChallengeRunResponse {
  mode: 'run' | 'submit';
  passed: boolean;
  category: 'passed' | 'test_failed' | 'compile_error' | 'timed_out' | 'out_of_memory' | 'platform_error';
  summary: string;
  checks: Array<{
    name: string;
    passed: boolean;
    sent: string;
    expected: string;
    actual: string;
  }>;
  logs: string;
  execution_time_ms: number;
  challenge_passed: boolean;
  xp_awarded: number;
  lesson_id?: string;
  passed_lessons?: string[];
  total_lessons?: number;
  all_lessons_passed?: boolean;
}

export interface SpellbookCard {
  id: string;
  slug: string;
  title: string;
  topic_tag: string;
  category?: string;
  route_slug: string;
  course_id?: string | null;
  chapter_number?: number | null;
  unlocked: boolean;
  locked_by_plan?: boolean;
  summary_md: string;
  code_snippet: string | null;
}

export interface FolioAccessState {
  mode: 'free' | 'premium';
  allowed: boolean;
  upgrade_required: boolean;
  has_paid_plan: boolean;
}

export interface FolioCourseSummary {
  id: string;
  title: string;
  slug: string;
  total_chapters: number;
  notes_count: number;
  completed_chapters: number;
}

export interface FolioHubPayload {
  cards: SpellbookCard[];
  access: FolioAccessState;
  courses: FolioCourseSummary[];
}

export const routesService = {
  listRoutes: () =>
    api.get('/routes') as unknown as Promise<{ routes: LearningRouteSummary[] }>,
  getRoute: (slug: string) =>
    api.get(`/routes/${encodeURIComponent(slug)}`) as unknown as Promise<RouteDetailResponse>,
  setNodeStatus: (nodeId: string, status: 'todo' | 'in_progress' | 'completed') =>
    api.put(`/routes/nodes/${encodeURIComponent(nodeId)}/status`, { status }) as unknown as Promise<{
      progress: { node_id: string; status: 'todo' | 'in_progress' | 'completed' };
    }>,
  listSpellbook: (q?: string) =>
    api.get('/folio', { params: q ? { q } : undefined }) as unknown as Promise<FolioHubPayload>,
  getFolio: (q?: string) =>
    api.get('/folio', { params: q ? { q } : undefined }) as unknown as Promise<FolioHubPayload>,
  getGuestChapter: (chapterId: string) =>
    api.get(`/chapters/${encodeURIComponent(chapterId)}/guest`) as unknown as Promise<any>,
  saveChallengeDraft: (chapterId: string, files: Record<string, string>, lessonId?: string) =>
    api.put(`/chapters/${encodeURIComponent(chapterId)}/challenge/draft`, {
      files,
      ...(lessonId ? { lesson_id: lessonId } : {}),
    }) as unknown as Promise<{ success: boolean; saved_at: string; draft?: any }>,
  runChallenge: (chapterId: string, files: Record<string, string>, lessonId?: string) =>
    api.post(`/chapters/${encodeURIComponent(chapterId)}/challenge/run`, {
      files,
      ...(lessonId ? { lesson_id: lessonId } : {}),
    }) as unknown as Promise<ChallengeRunResponse>,
  submitChallenge: (chapterId: string, files: Record<string, string>, lessonId?: string) =>
    api.post(`/chapters/${encodeURIComponent(chapterId)}/challenge/submit`, {
      files,
      ...(lessonId ? { lesson_id: lessonId } : {}),
    }) as unknown as Promise<ChallengeRunResponse>,
  revealChallengeSolution: (chapterId: string, lessonId?: string) =>
    api.post(`/chapters/${encodeURIComponent(chapterId)}/challenge/solution`, {
      ...(lessonId ? { lesson_id: lessonId } : {}),
    }) as unknown as Promise<{ solution_files: Record<string, string>; lesson_id?: string }>,
};
