import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchCourse, fetchPhases, fetchPhaseChapters, type CourseChaptersResponse } from '@/data/chapters';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';

// Share one Realtime channel per signed-in user across all mounted hooks.
const sharedChannels = new Map<string, { channel: any; refs: number }>();

function acquireProgressChannel(userId: string, onEvent: () => void) {
  if (!supabase) return () => {};
  const existing = sharedChannels.get(userId);
  if (existing) {
    existing.refs += 1;
    return () => releaseProgressChannel(userId);
  }
  const channel = supabase
    .channel(`learn-progress:${userId}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'user_chapter_progress', filter: `user_id=eq.${userId}` },
      onEvent
    )
    .subscribe();
  sharedChannels.set(userId, { channel, refs: 1 });
  return () => releaseProgressChannel(userId);
}

function releaseProgressChannel(userId: string) {
  const entry = sharedChannels.get(userId);
  if (!entry) return;
  entry.refs -= 1;
  if (entry.refs <= 0) {
    sharedChannels.delete(userId);
    if (supabase) void supabase.removeChannel(entry.channel);
  }
}

export type CourseChapter = {
  xp_reward?: number;
  id: string;
  chapter_number: number;
  title: string;
  topic_tag?: string;
  difficulty?: string;
  est_minutes?: number;
  story_hook?: string;
  status: 'LOCKED' | 'UNLOCKED' | 'IN_PROGRESS' | 'COMPLETED' | 'LOCKED_PAYWALL';
  total_steps: number;
  completed_steps: number;
  /** Drip release: when the chapter opens (null before the learner starts, or without drip). */
  available_at?: string | null;
  /** Drip release: days after starting the course when it opens. */
  available_after_days?: number | null;
  drip_locked?: boolean;
};

export type CourseGateInfo = Omit<CourseChaptersResponse, 'chapters'>;

export function useLearnCourse(courseId?: string, options?: { enabled?: boolean }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const enabled = options?.enabled ?? true;

  const phasesQuery = useQuery({
    queryKey: ['learn-phases'],
    queryFn: async () => {
      const courses = await fetchPhases();
      return Array.isArray(courses) ? courses : [];
    },
    enabled,
    staleTime: 60_000,
  });

  const listedCourse = courseId
    ? phasesQuery.data?.find((p: any) => p.id === courseId || p.slug === courseId)
    : phasesQuery.data?.[0];

  // Courses outside the public catalogue (a college's own courses) are loaded on their
  // own; the server only returns them to the people they're meant for.
  const unlistedQuery = useQuery({
    queryKey: ['learn-course', courseId],
    queryFn: () => fetchCourse(courseId!),
    enabled: enabled && Boolean(user) && Boolean(courseId) && phasesQuery.isSuccess && !listedCourse,
    staleTime: 60_000,
    retry: false,
  });
  const activeCourse = listedCourse ?? unlistedQuery.data;
  const targetCourseId = activeCourse?.id ?? courseId;

  const chaptersQuery = useQuery({
    queryKey: ['learn-chapters', targetCourseId],
    queryFn: async () => {
      if (!targetCourseId) return { chapters: [] as CourseChapter[], gate: {} as CourseGateInfo };
      const res = await fetchPhaseChapters(targetCourseId);
      const { chapters, ...gate } = res || { chapters: [] };
      return { chapters: (chapters || []) as CourseChapter[], gate: gate as CourseGateInfo };
    },
    // Fire chapters in parallel when URL provides courseId instead of stalling on /courses.
    enabled: enabled && Boolean(user) && Boolean(targetCourseId),
    staleTime: 30_000,
    retry: (failureCount, error: any) => {
      if (error?.status === 403 || error?.response?.status === 403) return false;
      return failureCount < 2;
    }
  });

  useEffect(() => {
    if (!enabled || !supabase || !user?.id) return;
    return acquireProgressChannel(user.id, () => {
      void qc.invalidateQueries({ queryKey: ['learn-chapters'] });
      void qc.invalidateQueries({ queryKey: ['chapter'] });
    });
  }, [enabled, user?.id, qc]);

  const chapters = [...(chaptersQuery.data?.chapters || [])].sort((a, b) => a.chapter_number - b.chapter_number);
  const completedCount = chapters.filter((c) => c.status === 'COMPLETED').length;
  const progressPercent = chapters.length
    ? Math.round((completedCount / chapters.length) * 100)
    : 0;

  // Find first non-completed, non-locked chapter that still has pending steps
  const activeChapter =
    chapters.find((c) => (c.status === 'IN_PROGRESS' || c.status === 'UNLOCKED') && c.completed_steps < c.total_steps) ||
    chapters.find((c) => c.status !== 'COMPLETED' && c.status !== 'LOCKED') || 
    chapters[chapters.length - 1];

  return {
    course: activeCourse,
    chapters,
    isLoading: enabled && (chaptersQuery.isLoading || (!courseId && phasesQuery.isLoading) || (Boolean(courseId) && phasesQuery.isSuccess && !listedCourse && unlistedQuery.isLoading)),
    completedCount,
    progressPercent,
    activeChapter,
    gate: chaptersQuery.data?.gate,
    refetch: chaptersQuery.refetch,
  };
}
