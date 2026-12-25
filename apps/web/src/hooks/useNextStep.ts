import { useLearnCourse } from '@/hooks/useLearnCourse';
import { useRoadmap } from '@/context/RoadmapContext';

export interface CanonicalNextStep {
  source: 'chapter' | 'mission' | 'catalog';
  courseTitle: string;
  chapterNumber: number | null;
  title: string;
  subtitle: string;
  progressPercent: number;
  completedCount: number;
  totalCount: number;
  continueUrl: string;
  ctaLabel: string;
  stage: string;
  rewardLabel: string | null;
  isLoading: boolean;
}

/**
 * Single source of truth for the learner's next step across Home, Learn, and Mentor.
 * Prefers the active enrolled chapter (so every surface shows the exact same course
 * and lesson); falls back to server mission data or the catalog when no chapter exists.
 */
export function useNextStep(): CanonicalNextStep {
  const {
    course,
    chapters,
    completedCount,
    progressPercent,
    activeChapter,
    isLoading: chaptersLoading,
  } = useLearnCourse();
  const { mission, isLoading: roadmapLoading } = useRoadmap();

  // Wait for chapters before falling back to mission or catalog so Home, Learn,
  // and Mentor never flash one next step and swap to another a blink later.
  if (chaptersLoading) {
    return {
      source: 'catalog',
      courseTitle: 'Your Learning Path',
      chapterNumber: null,
      title: 'Loading your next step',
      subtitle: '',
      progressPercent: 0,
      completedCount: 0,
      totalCount: 0,
      continueUrl: '/courses',
      ctaLabel: 'Browse courses',
      stage: 'Learn',
      rewardLabel: null,
      isLoading: true,
    };
  }

  if (activeChapter) {
    const isInProgress = activeChapter.status === 'IN_PROGRESS';
    const stepsLine =
      activeChapter.total_steps > 0
        ? `${activeChapter.completed_steps}/${activeChapter.total_steps} steps`
        : isInProgress
          ? 'In progress'
          : 'Up next';

    return {
      source: 'chapter',
      courseTitle: course?.title || mission?.pathTitle || 'Your Learning Path',
      chapterNumber: activeChapter.chapter_number,
      title: activeChapter.title,
      subtitle: `Ch ${activeChapter.chapter_number} · ${stepsLine}`,
      progressPercent,
      completedCount,
      totalCount: chapters.length,
      continueUrl: `/chapter/${activeChapter.id}`,
      ctaLabel: isInProgress ? 'Continue chapter' : `Open chapter ${activeChapter.chapter_number}`,
      stage: 'Learn',
      rewardLabel: mission?.reward?.label || null,
      isLoading: false,
    };
  }

  if (roadmapLoading) {
    return {
      source: 'catalog',
      courseTitle: 'Your Learning Path',
      chapterNumber: null,
      title: 'Loading your next step',
      subtitle: '',
      progressPercent: 0,
      completedCount: 0,
      totalCount: 0,
      continueUrl: '/courses',
      ctaLabel: 'Browse courses',
      stage: 'Learn',
      rewardLabel: null,
      isLoading: true,
    };
  }

  if (mission) {
    return {
      source: 'mission',
      courseTitle: mission.pathTitle || 'Your Learning Path',
      chapterNumber: null,
      title: mission.nextTask || 'Pick your first chapter',
      subtitle: mission.currentStage ? `Stage: ${mission.currentStage}` : 'Next recommended step',
      progressPercent: Math.max(0, Math.min(100, mission.progress ?? 0)),
      completedCount: 0,
      totalCount: 0,
      continueUrl: mission.continueUrl || '/courses',
      ctaLabel: mission.progress > 0 ? 'Continue mission' : 'Start learning',
      stage: mission.currentStage || 'Learn',
      rewardLabel: mission.reward?.label || null,
      isLoading: false,
    };
  }

  return {
    source: 'catalog',
    courseTitle: 'Choose your path',
    chapterNumber: null,
    title: 'Explore guided learning paths',
    subtitle: 'Chapter 1 of every course is free to try',
    progressPercent: 0,
    completedCount: 0,
    totalCount: 0,
    continueUrl: '/courses',
    ctaLabel: 'Browse courses',
    stage: 'Learn',
    rewardLabel: null,
    isLoading: false,
  };
}
