import { api } from '@/services/api.svc';
import type { ChapterGate, CoursePrerequisite } from '@/data/learning';

export type StepType =
  | 'story_hook'
  | 'video'
  | 'doc'
  | 'visualizer'
  | 'practice'
  | 'quiz'
  | 'task'
  | 'micro_revision'
  | 'complete';

export type QuizQuestion = {
  question: string;
  options: string[];
  correctAnswer: string;
  explanation: string;
};

export type PracticeProblem = {
  id: string;
  prompt: string;
  input_type?: 'text' | 'code' | 'mcq';
  buggy_code?: string;
  expected_fix?: string;
  expected_output?: string;
};

export type VideoTimelineEventType = 'flashcard' | 'note' | 'quiz' | 'doc' | 'message';

export type VideoTimelineEvent = {
  start_sec: number;
  end_sec?: number;
  type: VideoTimelineEventType;
  title?: string;
  body: string;
  front?: string;
  options?: string[];
  correct_index?: number;
};

export type VisualizerFrame = {
  array?: (number | string)[];
  highlight?: number[];
  swapped?: number[];
  pointer_labels?: Record<string, number>;
  caption: string;
};

export type DocAnimationMode = 'none' | 'fade' | 'slide' | 'stagger';

export type DocConfig = {
  summary?: string;
  label?: string;
  show_toc?: boolean;
  show_font_controls?: boolean;
  show_reading_time?: boolean;
  show_key_terms?: boolean;
  allow_markdown_try_it?: boolean;
  animation?: DocAnimationMode;
};

export type DocBlock =
  | { id: string; type: 'markdown'; content: string }
  | { id: string; type: 'image'; url: string; alt: string; caption?: string; width?: 'full' | 'wide' | 'center' }
  | {
      id: string;
      type: 'code_runner';
      title?: string;
      language: 'javascript' | 'html' | 'css' | 'svg' | 'python' | 'java' | 'sql' | 'text';
      code: string;
      expected_output?: string;
      hint?: string;
      runnable?: boolean;
      default_open?: boolean;
    }
  | { id: string; type: 'callout'; tone: 'tip' | 'note' | 'warning' | 'key'; title?: string; body: string };

export type StepContent = {
  story?: string;
  youtube_url?: string;
  title?: string;
  channel?: string;
  duration_min?: number;
  focus_note?: string;
  backup_urls?: string[];
  timeline?: VideoTimelineEvent[];
  doc_md?: string;
  doc_config?: DocConfig;
  doc_blocks?: DocBlock[];
  visualizer?: {
    url?: string;
    task?: string;
    notes?: string;
    title?: string;
    frames?: VisualizerFrame[];
  };
  practice_problems?: PracticeProblem[];
  quiz_questions?: QuizQuestion[];
  pass_rule?: string;
  task_prompt?: string;
  buggy_code?: string;
  connection_map?: string;
  recall_questions?: string[];
  identity_affirmation?: string;
  completion_celebration?: {
    message?: string;
    linkedin_card_text?: string;
  };
  streak_reminder?: string;
  reward_chest?: {
    type: 'random' | 'fixed';
    rewards: string[];
  };
};

export type ChapterStep = {
  id: string;
  step_number: number;
  type: StepType;
  title: string;
  content: StepContent;
};

export type Chapter = {
  id: string;
  course_id: string;
  chapter_number: number;
  title: string;
  topic_tag?: string;
  difficulty?: string;
  est_minutes?: number;
  story_hook?: string;
  whatsapp_msg?: string;
  steps: ChapterStep[];
};

export type ChapterProgress = {
  id: string;
  status: 'LOCKED' | 'UNLOCKED' | 'IN_PROGRESS' | 'COMPLETED' | 'LOCKED_PAYWALL' | 'LOCKED_PREREQ' | 'LOCKED_DRIP';
  quiz_score?: number;
  quiz_attempts?: number;
  tasks_completed?: number;
  steps_completed?: string[];
  unlocked_at?: string;
  completed_at?: string;
};

export type Phase = {
  id: string;
  title: string;
  slug: string;
  description?: string;
  type?: string;
  difficulty_level?: string;
  duration_days?: number;
  is_premium?: boolean;
  is_published?: boolean;
  meta?: {
    order?: number;
    est_hours?: number;
    icon?: string;
    phase_consolidation?: {
      title?: string;
      mental_map?: string;
      self_rating?: string[];
      linkedin_card?: {
        headline?: string;
        subhead?: string;
        bullets?: string[];
      };
    };
  };
};

export type ChapterCelebrationMeta = {
  xp: number;
  badge_name: string;
  skills: string[];
  linkedin_text: string;
  reward_options?: string[];
  identity_affirmation?: string | null;
};

export type ChapterWithProgressResponse = {
  chapter: Chapter;
  course?: { id: string; title: string; slug?: string } | null;
  content: {
    steps: ChapterStep[];
  };
  progress: ChapterProgress;
  /** Why the chapter is closed (course prerequisites or drip release), when it is. */
  gate?: ChapterGate | null;
  celebration?: ChapterCelebrationMeta;
  user?: {
    full_name: string;
    streak_day: number;
    skip_tokens_remaining?: number;
  };
};

export async function fetchChapterCelebration(chapterId: string) {
  return api.get(`/chapters/${chapterId}/celebration`);
}

export async function fetchPhases() {
  return api.get('/courses');
}

/** One course by id, including ones not in the catalogue (e.g. a college's own) when the learner may see it. */
export async function fetchCourse(courseId: string): Promise<any> {
  return api.get(`/courses/${courseId}`);
}

export type CourseChaptersResponse = {
  chapters: unknown[];
  prerequisites?: CoursePrerequisite[];
  prerequisites_blocked?: boolean;
  prerequisites_exemption?: 'admin' | 'college_assigned' | 'already_started' | null;
  prerequisites_message?: string;
  drip?: { interval_days: number | null; started_at: string | null };
};

export async function fetchPhaseChapters(courseId: string): Promise<CourseChaptersResponse> {
  return api.get(`/courses/${courseId}/chapters`);
}

export async function fetchMyCourseEnrollments() {
  return api.get('/courses/enrollments/mine');
}

export async function enrollInCourse(courseId: string) {
  return api.post(`/courses/${courseId}/enroll`);
}

export async function fetchChapterWithProgress(chapterId: string): Promise<ChapterWithProgressResponse> {
  return api.get(`/chapters/${chapterId}`);
}

// Mock Data to fix export errors and keep the app running
export const communityFeed = [
  { id: '1', name: 'Rahul S.', action: 'completed Variables & Memory', type: 'completed', time: '2m ago', city: 'Bhopal' },
  { id: '2', name: 'Ananya P.', action: 'started a 5-day streak', type: 'streak', time: '5m ago', city: 'Pune' },
  { id: '3', name: 'Ishaan K.', action: 'shared achievement on LinkedIn', type: 'shared', time: '12m ago', city: 'Indore' },
];
