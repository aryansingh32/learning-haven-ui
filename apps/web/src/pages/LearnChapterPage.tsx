import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ArrowLeft, CalendarClock, CheckCircle2, ChevronDown, Flame, Loader2, Lock, MessageSquare, NotebookText, ArrowRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { FADE_UP_PROPS, MOTION_DURATION, MOTION_EASE, SCALE_IN_PROPS } from '@/lib/motion';
import {
  fetchChapterWithProgress,
  type ChapterStep,
  type StepType,
  type PracticeProblem,
} from '@/data/chapters';
import { api } from '@/services/api.svc';
import { useAuth } from '@/context/AuthContext';
import { StoryHook } from '@/features/learning/components/StoryHook';
import { VideoSection } from '@/features/learning/components/VideoSection';
import { QuizSection } from '@/features/learning/components/QuizSection';
import { TaskSection } from '@/features/learning/components/TaskSection';
import { UnlockSection } from '@/features/learning/components/UnlockSection';
import { ProblemsSection } from '@/features/learning/components/ProblemsSection';
import { VisualizerSection } from '@/features/learning/components/VisualizerSection';
import { DocSection } from '@/features/learning/components/DocSection';
import type { DocHeading } from '@/features/learning/components/DocsMarkdown';
import { CompleteStepSection } from '@/features/learning/components/CompleteStepSection';
import { MicroRevisionSection } from '@/features/learning/components/MicroRevisionSection';
import CelebrationOverlay from '@/features/learning/components/CelebrationOverlay';
import { ChapterCta } from '@/features/learning/components/ChapterCta';
import { ChapterNotesPanel } from '@/features/learning/components/ChapterNotesPanel';
import { ChapterDiscussion } from '@/features/learning/components/ChapterDiscussion';
import { formatUnlockDate } from '@/data/learning';
import { toast } from 'sonner';
import { PremiumLockBadge } from '@/components/PremiumLockBadge';
import { useCheckout } from '@/features/checkout/CheckoutProvider';

const difficultyStyles: Record<string, string> = {
  BEGINNER: 'bg-success/15 text-success',
  INTERMEDIATE: 'bg-primary/15 text-primary',
  ADVANCED: 'bg-destructive/15 text-destructive',
  easy: 'bg-success/15 text-success',
  medium: 'bg-primary/15 text-primary',
  hard: 'bg-destructive/15 text-destructive',
};

function youtubeIdFromUrl(url?: string): string {
  if (!url) return '';
  const match = url.match(/(?:v=|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
  return match?.[1] || '';
}

function formatDifficulty(d?: string) {
  if (!d) return 'BEGINNER';
  return d.toUpperCase();
}

export default function LearnChapterPage() {
  const { chapterId } = useParams<{ chapterId: string }>();
  const navigate = useNavigate();
  const checkout = useCheckout();
  const qc = useQueryClient();
  const { user } = useAuth();
  const reduce = useReducedMotion();

  const [started, setStarted] = useState(false);
  const [activeStepIndex, setActiveStepIndex] = useState(0);
  const [showCelebration, setShowCelebration] = useState(false);
  const [celebrationPayload, setCelebrationPayload] = useState<{
    xp: number;
    badge: string;
    streak: number;
    nextChapterId?: string;
  } | null>(null);
  const [cinemaMode, setCinemaMode] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const [mobileStepsOpen, setMobileStepsOpen] = useState(false);
  const [discussionOpen, setDiscussionOpen] = useState(false);
  const [docTocState, setDocTocState] = useState<{
    headings: DocHeading[];
    activeHeadingId: string;
    jumpToHeading: (id: string) => void;
  } | null>(null);

  // Live pricing — never hardcode prices, they must match what checkout actually charges.

  const { data, isLoading, error } = useQuery({
    queryKey: ['chapter', chapterId],
    queryFn: () => fetchChapterWithProgress(chapterId!),
    enabled: Boolean(chapterId),
  });

  const stepMutation = useMutation({
    mutationFn: (stepId: string) =>
      api.post(`/chapters/${chapterId}/progress/step`, { step_id: stepId }),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ['chapter', chapterId] });
      void qc.invalidateQueries({ queryKey: ['learn-chapters'] });
    },
  });

  const unlockMutation = useMutation({
    mutationFn: () => api.post('/chapters/unlock', { chapter_id: chapterId }),
    onSuccess: (res: {
      celebration?: { xp_earned?: number; badge_name?: string; streak_day?: number };
      next_chapter?: { id: string };
    }) => {
      void qc.invalidateQueries({ queryKey: ['chapter', chapterId] });
      void qc.invalidateQueries({ queryKey: ['learn-chapters'] });
      setCelebrationPayload({
        xp: res?.celebration?.xp_earned ?? data?.celebration?.xp ?? 100,
        badge: res?.celebration?.badge_name ?? data?.celebration?.badge_name ?? 'Chapter Master',
        streak: res?.celebration?.streak_day ?? data?.user?.streak_day ?? 1,
        nextChapterId: res?.next_chapter?.id,
      });
      setShowCelebration(true);
    },
    onError: (err: unknown) => {
      // The API interceptor rejects with a plain Error carrying the server's
      // message, so read `.message` rather than an axios-shaped `.response`.
      const message = err instanceof Error ? err.message : undefined;
      toast.error(message || 'Could not unlock chapter. Try again.');
    },
  });

  const chapter = data?.chapter;
  const progress = data?.progress;
  const celebrationMeta = data?.celebration;
  const courseTitle = data?.course?.title || 'Learning Path';

  const steps: ChapterStep[] = useMemo(
    () => (data?.content?.steps || []).sort((a, b) => a.step_number - b.step_number),
    [data]
  );

  const completedSet = useMemo(
    () => new Set(progress?.steps_completed || []),
    [progress?.steps_completed]
  );

  const isLocked = progress?.status === 'LOCKED';
  const quizPassed = (progress?.quiz_score || 0) >= 66;
  const taskCompleted = (progress?.tasks_completed || 0) >= 1;
  const skipTokens = data?.user?.skip_tokens_remaining ?? user?.skip_tokens_remaining ?? 0;
  const userName = data?.user?.full_name || user?.full_name || 'Learner';

  const estMinutes = chapter?.est_minutes
    ? Math.max(5, Math.round((chapter.est_minutes || 60) / 60))
    : 15;
  const xpReward = celebrationMeta?.xp ?? 100;

  const hasSetInitialStep = useRef(false);

  useEffect(() => {
    hasSetInitialStep.current = false;
  }, [chapterId]);

  useEffect(() => {
    if (!steps.length || hasSetInitialStep.current) return;
    const firstIncomplete = steps.findIndex((step) => !completedSet.has(step.id));
    setActiveStepIndex(firstIncomplete >= 0 ? firstIncomplete : steps.length - 1);
    hasSetInitialStep.current = true;
  }, [steps, completedSet, chapterId]);

  useEffect(() => {
    if (!chapterId) return;
    const key = `chapter_started_${chapterId}`;
    setStarted(localStorage.getItem(key) === '1' || (progress?.steps_completed?.length || 0) > 0);
  }, [chapterId, progress?.steps_completed]);

  // Reset scroll to the top whenever the chapter changes, starts, or switches steps.
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  }, [chapterId, started, activeStepIndex]);

  useEffect(() => {
    setCinemaMode(false);
  }, [activeStepIndex]);

  const activeStep = steps[activeStepIndex];
  const activeStepIsVideo = activeStep?.type === 'video';
  const stepProgressPercent = steps.length > 0 ? Math.round((completedSet.size / steps.length) * 100) : 0;

  const handleStart = () => {
    setStarted(true);
    if (chapterId) localStorage.setItem(`chapter_started_${chapterId}`, '1');
  };

  const isStepUnlocked = useCallback(
    (index: number) => index === 0 || completedSet.has(steps[index - 1]?.id),
    [completedSet, steps]
  );

  const isStepDone = (id: string) => completedSet.has(id);

  const markStepDone = useCallback(
    (stepId: string, index: number) => {
      if (!isStepUnlocked(index)) return;

      const currentStep = steps.find(s => s.id === stepId);
      if (currentStep?.type === 'story_hook' && data?.course?.id) {
        // Mark as enrolled if they completed a story hook step
        api.post(`/courses/${data.course.id}/enroll`).then(() => {
          qc.invalidateQueries({ queryKey: ['my-course-enrollments'] });
        }).catch(() => {});
      }

      if (index + 1 < steps.length) {
        setActiveStepIndex(index + 1);
      }

      qc.setQueryData(['chapter', chapterId], (old: typeof data) => {
        if (!old?.progress) return old;
        const completed = [...(old.progress.steps_completed || [])];
        if (!completed.includes(stepId)) completed.push(stepId);
        return { ...old, progress: { ...old.progress, steps_completed: completed } };
      });

      stepMutation.mutate(stepId, {
        onError: () => {
          setActiveStepIndex(index);
          toast.error('Could not save progress. Please try again.');
        },
      });
    },
    [chapterId, isStepUnlocked, qc, stepMutation, steps, data]
  );

  const handleCelebrate = (stepId: string, index: number) => {
    markStepDone(stepId, index);
    if (quizPassed && taskCompleted) {
      unlockMutation.mutate();
      return;
    }
    toast.info('Pass the quiz (≥66%) and complete the task to unlock the next chapter and earn XP.');
  };

  if (isLoading) {
    return (
      <motion.div
        className="flex min-h-[40vh] items-center justify-center"
        initial={reduce ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: MOTION_DURATION.micro, ease: MOTION_EASE.out }}
        role="status"
      >
        <h1 className="sr-only">Loading chapter</h1>
        <Loader2 className="h-8 w-8 animate-spin text-reward-text" aria-hidden="true" />
      </motion.div>
    );
  }

  if (error || !chapter) {
    return (
      <motion.div
        initial={reduce ? false : SCALE_IN_PROPS.initial}
        animate={SCALE_IN_PROPS.animate}
        transition={SCALE_IN_PROPS.transition}
        className="max-w-7xl mx-auto rounded-2xl border border-border/75 bg-card p-6 text-center"
      >
        <p className="text-lg font-semibold">Chapter not found</p>
        <button
          type="button"
          onClick={() => navigate('/courses')}
          className="forge-press mt-4 inline-flex items-center gap-2 rounded-xl bg-reward hover:bg-reward/90 text-reward-foreground px-4 py-2 text-sm font-semibold transition-colors"
        >
          <ArrowLeft className="h-4 w-4" /> Back to courses
        </button>
      </motion.div>
    );
  }

  // Closed by the course's rules (checked on the server): prerequisites not finished, or drip release.
  if (progress?.status === 'LOCKED_PREREQ' || progress?.status === 'LOCKED_DRIP') {
    const gate = data?.gate;
    const backToCourse = () => navigate(data?.course?.id ? `/course/${data.course.id}/chapters` : '/courses');
    return (
      <motion.div
        initial={reduce ? false : SCALE_IN_PROPS.initial}
        animate={SCALE_IN_PROPS.animate}
        transition={SCALE_IN_PROPS.transition}
        className="max-w-3xl mx-auto rounded-2xl border border-border/75 bg-card p-6 sm:p-8 text-center space-y-4"
        data-testid="chapter-gate"
      >
        {gate?.code === 'DRIP' ? (
          <CalendarClock className="h-10 w-10 mx-auto text-reward-text" aria-hidden="true" />
        ) : (
          <Lock className="h-10 w-10 mx-auto text-muted-foreground" aria-hidden="true" />
        )}
        <h2 className="text-xl font-bold">{chapter.title}</h2>
        {gate?.code === 'DRIP' ? (
          <p className="text-sm text-muted-foreground">
            This course releases a chapter at a time. This one unlocks on{' '}
            <strong className="text-foreground">{formatUnlockDate(gate.available_at)}</strong>.
          </p>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">{gate?.message || 'Finish the required courses first.'}</p>
            {gate?.code === 'PREREQUISITES' && gate.prerequisites.length > 0 && (
              <ul className="mx-auto max-w-sm space-y-2 text-left">
                {gate.prerequisites.map((p) => (
                  <li key={p.course_id} className="flex items-center justify-between gap-3 rounded-xl border border-border/60 bg-background/60 px-3 py-2">
                    <span className="text-sm font-semibold min-w-0 truncate">{p.title}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">{p.done}/{p.total} chapters</span>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <ChapterCta variant="secondary" onClick={backToCourse}>Back to course</ChapterCta>
          {gate?.code === 'PREREQUISITES' && gate.prerequisites[0] && (
            <ChapterCta variant="primary" onClick={() => navigate(`/course/${gate.prerequisites[0].course_id}/chapters`)}>
              Go to {gate.prerequisites[0].title}
            </ChapterCta>
          )}
        </div>
      </motion.div>
    );
  }

  if (isLocked || progress?.status === 'LOCKED_PAYWALL') {
    const isPaywall = progress?.status === 'LOCKED_PAYWALL';
    return (
      <motion.div
        initial={reduce ? false : SCALE_IN_PROPS.initial}
        animate={SCALE_IN_PROPS.animate}
        transition={SCALE_IN_PROPS.transition}
        className="max-w-7xl mx-auto rounded-2xl border border-border/75 bg-card p-6 sm:p-8 text-center space-y-4"
      >
        {isPaywall ? (
           <div className="flex justify-center mb-2">
             <PremiumLockBadge className="text-sm px-4 py-1" />
           </div>
        ) : (
           <Lock className="h-10 w-10 mx-auto text-muted-foreground" />
        )}
        <h2 className="text-xl font-bold">{chapter.title}</h2>
        <p className="text-muted-foreground text-sm">
          {isPaywall 
            ? "You've built a strong foundation. Unlock the full path with Pro."
            : "Complete the previous chapter to unlock this one."}
        </p>
        <div className="flex items-center justify-center gap-4 mt-6">
          <ChapterCta variant="secondary" onClick={() => navigate(data?.course?.id ? `/course/${data.course.id}/chapters` : '/courses')}>
            Back to course
          </ChapterCta>
          {isPaywall && (
            <ChapterCta variant="primary" onClick={() => checkout.open({ course: data?.course?.id ? { id: data.course.id, title: data.course.title } : undefined })}>
              Unlock this chapter
            </ChapterCta>
          )}
        </div>
      </motion.div>
    );
  }

  const renderStepContent = (step: ChapterStep, index: number) => {
    const c = step.content || {};
    const type = step.type as StepType;

    switch (type) {
      case 'story_hook':
        return (
          <StoryHook
            content={c.story || chapter.story_hook || ''}
            onMarkDone={() => markStepDone(step.id, index)}
          />
        );
      case 'video':
        return (
          <VideoSection
            videoId={youtubeIdFromUrl(c.youtube_url) || (c as { youtube_id?: string }).youtube_id || ''}
            title={c.title}
            channel={c.channel}
            duration={c.duration_min}
            focusNote={c.focus_note}
            timeline={c.timeline}
            chapterId={chapter.id}
            cinemaMode={cinemaMode}
            onCinemaModeChange={setCinemaMode}
            onMarkDone={() => markStepDone(step.id, index)}
          />
        );
      case 'doc':
        return (
          <DocSection
            markdown={c.doc_md || ''}
            docConfig={c.doc_config}
            docBlocks={c.doc_blocks}
            chapterId={chapter.id}
            stepId={step.id}
            courseId={data?.course?.id}
            chapterTitle={step.title || chapter.title}
            onMarkDone={() => markStepDone(step.id, index)}
            hideDesktopToc
            onTocStateChange={setDocTocState}
          />
        );
      case 'visualizer':
        return (
          <VisualizerSection
            url={c.visualizer?.url}
            task={c.visualizer?.task}
            notes={c.visualizer?.notes}
            title={c.visualizer?.title}
            frames={c.visualizer?.frames}
            onMarkDone={() => markStepDone(step.id, index)}
          />
        );
      case 'practice':
        return (
          <ProblemsSection
            problems={(c.practice_problems || []).map((p: PracticeProblem) => ({
              id: p.id,
              name: p.prompt?.slice(0, 80) || 'Practice problem',
              description: p.prompt,
              url: (p as { url?: string }).url,
              difficulty: 'practice',
              platform: 'Practice',
            }))}
            onMarkDone={() => markStepDone(step.id, index)}
          />
        );
      case 'quiz':
        return (
          <QuizSection
            chapterId={chapter.id}
            savedScorePercent={progress?.quiz_score ?? null}
            alreadySubmitted={(progress?.quiz_attempts ?? 0) > 0}
            questions={(c.quiz_questions || []).map(
              (q: { question?: string; options: string[] }) => ({ question: q.question || '', options: q.options || [], q: q.question })
            )}
            onGraded={() => {
              void qc.invalidateQueries({ queryKey: ['chapter', chapterId] });
              void qc.invalidateQueries({ queryKey: ['learn-chapters'] });
            }}
            onProceed={() => markStepDone(step.id, index)}
          />
        );
      case 'task':
        return (
          <TaskSection
            chapterId={chapter.id}
            task={{ title: step.title, description: c.task_prompt || '' }}
            isCompleted={taskCompleted}
            onComplete={() => markStepDone(step.id, index)}
            onProceed={() => markStepDone(step.id, index)}
          />
        );
      case 'micro_revision':
        return (
          <motion.div className="space-y-6">
            <MicroRevisionSection
              connectionMap={c.connection_map}
              recallQuestions={c.recall_questions}
              identityAffirmation={c.identity_affirmation}
              streakReminder={c.streak_reminder}
              onCelebrate={() => handleCelebrate(step.id, index)}
            />
            {!quizPassed || !taskCompleted ? (
              <UnlockSection
                chapterId={chapter.id}
                quizPassed={quizPassed}
                taskCompleted={taskCompleted}
                skipTokens={skipTokens}
                onSkipped={() => void qc.invalidateQueries({ queryKey: ['learn-chapters'] })}
                onUnlocked={() => unlockMutation.mutate()}
                isUnlocking={unlockMutation.isPending}
              />
            ) : null}
          </motion.div>
        );
      case 'complete':
        return (
          <motion.div className="space-y-6">
            <CompleteStepSection
              title={chapter.title}
              xp={xpReward}
              badgeName={celebrationMeta?.badge_name || `${chapter.title} Master`}
              message={c.completion_celebration?.message as string | undefined}
              onCelebrate={() => handleCelebrate(step.id, index)}
            />
            {!quizPassed || !taskCompleted ? (
              <UnlockSection
                chapterId={chapter.id}
                quizPassed={quizPassed}
                taskCompleted={taskCompleted}
                skipTokens={skipTokens}
                onSkipped={() => void qc.invalidateQueries({ queryKey: ['learn-chapters'] })}
                onUnlocked={() => unlockMutation.mutate()}
                isUnlocking={unlockMutation.isPending}
              />
            ) : null}
          </motion.div>
        );
      default:
        return (
          <motion.div
            className="rounded-xl border border-border p-4"
            initial={reduce ? false : FADE_UP_PROPS.initial}
            animate={FADE_UP_PROPS.animate}
            transition={FADE_UP_PROPS.transition}
          >
            <p className="font-semibold text-foreground mb-2">{step.title}</p>
            <ChapterCta variant="secondary" onClick={() => markStepDone(step.id, index)}>
              Mark complete
            </ChapterCta>
          </motion.div>
        );
    }
  };

  return (
    <div
      className="w-full max-w-[1560px] mx-auto space-y-4 pb-16 lg:pb-8 animate-route-enter"
      style={{ '--forge-chapterbar-h': '56px' } as React.CSSProperties}
    >
      {started && !(cinemaMode && activeStepIsVideo) ? (
        <header
          data-testid="chapter-sticky-header"
          className="forge-sticky-bar forge-sticky-surface z-20 relative h-[56px] overflow-hidden rounded-xl border border-border/80 px-3 sm:px-4 flex items-center"
        >
          <div className="flex w-full items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => navigate(data?.course?.id ? `/course/${data.course.id}/chapters` : '/courses')}
              aria-label="Back to course"
              className="forge-press inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-secondary hover:text-foreground transition-colors"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <h1 className="min-w-0 flex-1 truncate font-display text-sm sm:text-base font-bold text-foreground">
              Ch {chapter.chapter_number} · {chapter.title}
            </h1>
            <div className="hidden md:flex shrink-0 items-center gap-2.5 text-[13px] tabular-nums">
              <span className="text-muted-foreground font-semibold">
                {completedSet.size}/{steps.length} steps
              </span>
              <span className="inline-flex items-center rounded-full bg-secondary px-2.5 py-0.5 font-semibold text-foreground whitespace-nowrap">
                ~{estMinutes}m
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-reward/15 px-2.5 py-0.5 font-semibold text-reward-text whitespace-nowrap">
                <Flame className="h-3.5 w-3.5 shrink-0 text-reward-text" aria-hidden="true" /> +{xpReward} XP
              </span>
            </div>
            <button
              type="button"
              onClick={() => setNotesOpen(true)}
              aria-label="My Notes"
              className="forge-press inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg border border-border/80 bg-secondary/50 hover:bg-secondary px-2.5 sm:px-3 text-[13px] font-semibold text-foreground transition-colors"
            >
              <NotebookText className="h-4 w-4 text-reward-text shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">My Notes</span>
            </button>
          </div>
          <div className="absolute inset-x-0 bottom-0 h-[3px] w-full bg-secondary" aria-hidden="true">
            <div
              className="h-full w-full origin-left bg-learn transition-transform duration-200 ease-out motion-reduce:transition-none"
              style={{ transform: `scaleX(${stepProgressPercent / 100})` }}
            />
          </div>
        </header>
      ) : (
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => navigate(data?.course?.id ? `/course/${data.course.id}/chapters` : '/courses')}
            className="forge-press inline-flex min-h-9 items-center gap-2 text-sm font-semibold text-muted-foreground hover:text-foreground transition-colors"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to course
          </button>
          {started && (
            <button
              type="button"
              onClick={() => setNotesOpen(true)}
              className="forge-press inline-flex min-h-9 items-center gap-2 rounded-xl border border-border/75 bg-secondary/50 hover:bg-secondary px-3.5 py-2 text-xs font-semibold text-foreground transition-colors"
            >
              <NotebookText className="h-3.5 w-3.5 text-reward-text" aria-hidden="true" /> My Notes
            </button>
          )}
        </div>
      )}

      {/* Compact 2-column intro before starting so hero + full outline fit above the fold */}
      {!started && (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] items-start">
          <section className="rounded-2xl border border-primary/25 bg-gradient-to-br from-card via-card to-learn/[0.07] text-foreground p-5 sm:p-7 relative overflow-hidden">
            <div className="space-y-3">
              <p className="text-sm font-semibold text-muted-foreground">
                {courseTitle} · Chapter {chapter.chapter_number}
              </p>
              <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-foreground">{chapter.title}</h1>
              <p className="text-sm sm:text-base text-muted-foreground max-w-[60ch] leading-relaxed">
                {chapter.story_hook || celebrationMeta?.identity_affirmation || 'Master this chapter step by step.'}
              </p>
              <div className="flex flex-wrap gap-2 text-[13px] font-semibold pt-1">
                <span
                  className={cn(
                    'px-3 py-1 rounded-full',
                    difficultyStyles[formatDifficulty(chapter.difficulty)] || difficultyStyles.BEGINNER
                  )}
                >
                  {formatDifficulty(chapter.difficulty)}
                </span>
                <span className="px-3 py-1 rounded-full bg-secondary text-foreground tabular-nums">~{estMinutes} minutes</span>
                <span className="px-3 py-1 rounded-full bg-reward/15 text-reward-text flex items-center gap-1 tabular-nums">
                  <Flame className="w-3.5 h-3.5 text-reward-text" aria-hidden="true" /> +{xpReward} XP
                </span>
              </div>
            </div>
            <ChapterCta
              variant="primary"
              icon="play"
              onClick={handleStart}
              className="mt-6 px-6 py-3"
            >
              Start Your Journey
            </ChapterCta>
          </section>

          {steps.length > 0 && (
            <section aria-label="Chapter outline" className="rounded-2xl border border-border bg-card p-5 space-y-2.5">
              <p className="text-[13px] font-semibold text-foreground">
                What you&apos;ll cover ({steps.length} {steps.length === 1 ? 'step' : 'steps'})
              </p>
              <ol className="divide-y divide-border/70">
                {steps.map((step: ChapterStep, i: number) => (
                  <li
                    key={step.id || i}
                    className="flex items-center gap-3 py-2.5 text-sm"
                  >
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-secondary font-mono text-[13px] font-semibold text-muted-foreground tabular-nums">
                      {i + 1}
                    </span>
                    <span className="flex-1 font-semibold text-foreground truncate">{step.title || `Step ${i + 1}`}</span>
                    {(step as ChapterStep & { duration_minutes?: number }).duration_minutes ? (
                      <span className="text-[13px] text-muted-foreground tabular-nums">~{(step as ChapterStep & { duration_minutes?: number }).duration_minutes}m</span>
                    ) : null}
                  </li>
                ))}
              </ol>
            </section>
          )}
        </div>
      )}

      {started && (
        <section
          className={cn(
            'grid gap-4 lg:gap-5 items-start',
            cinemaMode && activeStepIsVideo ? 'grid-cols-1' : 'lg:grid-cols-[248px_minmax(0,1fr)]'
          )}
        >
          {/* Mobile compact collapsible stepper (<lg, hidden in cinema mode) */}
          {steps.length > 0 && !(cinemaMode && activeStepIsVideo) && (
            <div className="lg:hidden rounded-xl border border-border/75 bg-card overflow-hidden">
              <button
                type="button"
                onClick={() => setMobileStepsOpen((o) => !o)}
                aria-expanded={mobileStepsOpen}
                aria-controls="mobile-chapter-steps"
                className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 text-left min-h-11 hover:bg-secondary/40 transition-colors"
              >
                <span className="min-w-0 flex-1 truncate text-xs font-semibold text-foreground tabular-nums">
                  Step {activeStepIndex + 1} of {steps.length}: {activeStep?.title || `Step ${activeStepIndex + 1}`}
                </span>
                <ChevronDown
                  className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-150 ease-out motion-reduce:transition-none', mobileStepsOpen && 'rotate-180')}
                  aria-hidden="true"
                />
              </button>
              <div
                className="h-1 w-full bg-secondary"
                role="progressbar"
                aria-valuenow={stepProgressPercent}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="Chapter step progress"
              >
                <div
                  className="h-full w-full origin-left bg-reward transition-transform duration-200 ease-out motion-reduce:transition-none"
                  style={{ transform: `scaleX(${stepProgressPercent / 100})` }}
                />
              </div>
              <AnimatePresence initial={false}>
                {mobileStepsOpen && (
                  <motion.div
                    id="mobile-chapter-steps"
                    key="mobile-chapter-steps"
                    initial={reduce ? false : { opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={reduce ? undefined : { opacity: 0, y: -4 }}
                    transition={{ duration: MOTION_DURATION.micro, ease: MOTION_EASE.out }}
                    className="divide-y divide-border/50 border-t border-border/60"
                  >
                    {steps.map((step, index) => {
                      const locked = !isStepUnlocked(index);
                      const done = isStepDone(step.id);
                      const active = index === activeStepIndex && !locked;
                      return (
                        <button
                          key={step.id}
                          type="button"
                          disabled={locked}
                          onClick={() => {
                            if (!locked) {
                              setActiveStepIndex(index);
                              setMobileStepsOpen(false);
                            }
                          }}
                          className={cn(
                            'w-full flex items-center gap-3 px-3.5 py-2.5 text-left text-xs min-h-10 transition-colors',
                            active ? 'bg-reward/10 text-foreground font-semibold' : 'text-muted-foreground hover:bg-secondary/40',
                            locked && 'opacity-50 cursor-not-allowed'
                          )}
                        >
                          <span
                            className={cn(
                              'h-4 w-4 rounded-full border-2 shrink-0 flex items-center justify-center',
                              done
                                ? 'border-reward bg-reward'
                                : active
                                  ? 'border-reward bg-card'
                                  : 'border-border bg-card'
                            )}
                          >
                            {locked && <Lock className="h-2.5 w-2.5 text-muted-foreground" aria-hidden="true" />}
                          </span>
                          <span className="min-w-0 flex-1 truncate">{step.title}</span>
                          {done && <CheckCircle2 className="h-3.5 w-3.5 text-success shrink-0" aria-hidden="true" />}
                        </button>
                      );
                    })}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}

          {/* Desktop sticky left rail: "On this page" (Deep Dive docs ONLY) above TIMELINE */}
          <aside
            data-testid="chapter-timeline-rail"
            className={cn(
              'space-y-4',
              cinemaMode && activeStepIsVideo
                ? 'block order-2'
                : 'hidden lg:block order-1 lg:order-none lg:sticky forge-sticky-chapter-rail lg:max-h-[calc(100vh-var(--forge-header-offset,0px)-var(--forge-chapterbar-h,56px)-1.5rem)] lg:overflow-y-auto hide-scrollbar'
            )}
          >
            {activeStep?.type === 'doc' && docTocState && docTocState.headings.length >= 2 && (
              <nav
                aria-label="On this page"
                data-testid="doc-toc"
                className="relative h-fit rounded-2xl border border-border/75 bg-card p-5"
              >
                <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-muted-foreground mb-5">On this page</p>
                <div className="relative">
                  <div className="absolute left-[8px] top-2 bottom-2 w-[2px] bg-secondary rounded-full" aria-hidden="true" />
                  <div
                    className="absolute left-[8px] top-2 bottom-2 w-[2px] bg-primary origin-top rounded-full transition-transform duration-200 ease-out motion-reduce:transition-none"
                    aria-hidden="true"
                    style={{
                      transform: `scaleY(${(() => {
                        const idx = docTocState.headings.findIndex((h) => h.id === docTocState.activeHeadingId);
                        if (docTocState.headings.length <= 1 || idx <= 0) return 0;
                        return idx / (docTocState.headings.length - 1);
                      })()})`,
                    }}
                  />
                  <ul className="space-y-3.5 relative z-10">
                    {docTocState.headings.map((h, hIdx) => {
                      const activeIdx = docTocState.headings.findIndex((x) => x.id === docTocState.activeHeadingId);
                      const isActive = h.id === docTocState.activeHeadingId;
                      const isPassed = activeIdx >= 0 && hIdx < activeIdx;
                      return (
                        <li key={h.id}>
                          <button
                            type="button"
                            aria-current={isActive ? 'location' : undefined}
                            onClick={() => docTocState.jumpToHeading(h.id)}
                            className="w-full flex items-start gap-3 text-left group transition-colors"
                          >
                            <span
                              className={cn(
                                'mt-[1px] h-[18px] w-[18px] rounded-full border-2 shrink-0 bg-card transition-colors duration-200 flex items-center justify-center',
                                isPassed
                                  ? 'border-primary bg-primary'
                                  : isActive
                                    ? 'border-primary ring-4 ring-primary/15'
                                    : 'border-border group-hover:border-muted-foreground/60'
                              )}
                              aria-hidden="true"
                            />
                            <span
                              className={cn(
                                'text-xs leading-[18px] transition-colors min-w-0 break-words',
                                h.level === 3 && 'pl-1.5',
                                isActive
                                  ? 'text-foreground font-bold'
                                  : isPassed
                                    ? 'text-foreground/80 font-medium group-hover:text-foreground'
                                    : 'text-muted-foreground font-medium group-hover:text-foreground'
                              )}
                            >
                              {h.text}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              </nav>
            )}

            <div className="relative h-fit rounded-2xl border border-border/75 bg-card p-5">
              <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-muted-foreground mb-5">Timeline</p>
              <div className="relative">
                <div className="absolute left-[8px] top-2 bottom-2 w-[2px] bg-secondary rounded-full" />
                <div
                  className="absolute left-[8px] top-2 bottom-2 w-[2px] bg-reward origin-top rounded-full transition-transform duration-300 ease-out motion-reduce:transition-none"
                  style={{ transform: `scaleY(${steps.length > 1 ? activeStepIndex / (steps.length - 1) : 0})` }}
                />
                <div className="space-y-4 relative z-10">
                  {steps.map((step, index) => {
                    const locked = !isStepUnlocked(index);
                    const done = isStepDone(step.id);
                    const active = index === activeStepIndex && !locked;

                    return (
                      <button
                        key={step.id}
                        type="button"
                        onClick={() => !locked && setActiveStepIndex(index)}
                        disabled={locked}
                        className={cn(
                          'w-full flex items-center gap-3 text-left group transition-colors relative',
                          locked && 'opacity-50 cursor-not-allowed'
                        )}
                      >
                        <div
                          className={cn(
                            'h-[18px] w-[18px] rounded-full border-2 shrink-0 bg-card transition-colors duration-200 relative z-10 flex items-center justify-center',
                            done
                              ? 'border-reward bg-reward'
                              : active
                                ? 'border-reward ring-4 ring-reward/15'
                                : 'border-border group-hover:border-muted-foreground/60'
                          )}
                        >
                          {locked && (
                            <Lock className="w-2.5 h-2.5 text-muted-foreground" aria-hidden="true" />
                          )}
                        </div>
                        <span
                          className={cn(
                            'text-xs transition-colors',
                            active
                              ? 'text-foreground font-bold'
                              : 'text-muted-foreground font-medium group-hover:text-foreground'
                          )}
                        >
                          {step.title}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </aside>

          {/* Active step — above timeline in cinema mode */}
          <div
            className={cn(
              'space-y-4 min-w-0',
              cinemaMode && activeStepIsVideo ? 'order-1' : 'order-2 lg:order-none'
            )}
          >
            <AnimatePresence mode="wait" initial={false}>
              {activeStep && (() => {
                const step = activeStep;
                const index = activeStepIndex;
                const locked = !isStepUnlocked(index);
                const done = isStepDone(step.id);

                return (
                  <motion.div
                    key={step.id}
                    initial={reduce ? false : { opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0, transition: { duration: MOTION_DURATION.ui, ease: MOTION_EASE.out } }}
                    exit={reduce ? undefined : { opacity: 0, y: -4, transition: { duration: MOTION_DURATION.micro, ease: MOTION_EASE.out } }}
                    className={cn(
                      'rounded-2xl border p-4 sm:p-5 md:p-6 min-w-0',
                      locked ? 'bg-secondary/40 border-border/60' : 'bg-card border-border/75',
                      cinemaMode && step.type === 'video' && 'border-0 p-0 sm:p-0 md:p-0 bg-transparent'
                    )}
                  >
                    {!(cinemaMode && step.type === 'video') && (
                      <div className="flex items-start justify-between gap-3 mb-4">
                        <div className="min-w-0">
                          <p className="text-[13px] font-semibold text-reward-text mb-0.5 tabular-nums">
                            Step {index + 1} of {steps.length}
                          </p>
                          <h2 className="font-display text-xl sm:text-2xl font-bold text-foreground tracking-tight">{step.title}</h2>
                        </div>
                        {done && <CheckCircle2 className="h-6 w-6 text-success shrink-0 animate-forge-pop" aria-label="Completed" />}
                      </div>
                    )}

                    {renderStepContent(step, index)}

                    {/* Quick Prev / Next step navigation footer (reduces backtracking scroll) */}
                    {!(cinemaMode && step.type === 'video') && steps.length > 1 && (
                      <div className="mt-6 pt-4 border-t border-border/70 flex flex-wrap items-center justify-between gap-3">
                        <button
                          type="button"
                          disabled={index === 0}
                          onClick={() => setActiveStepIndex(index - 1)}
                          className="forge-press inline-flex min-h-10 items-center gap-1.5 rounded-full border border-border bg-background px-4 text-[13px] font-semibold text-foreground hover:bg-secondary disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                        >
                          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Previous step
                        </button>
                        {index + 1 < steps.length && isStepUnlocked(index + 1) && (
                          <button
                            type="button"
                            onClick={() => setActiveStepIndex(index + 1)}
                            className="forge-press inline-flex min-h-10 items-center gap-1.5 rounded-full border border-border bg-background px-4 text-[13px] font-semibold text-primary hover:bg-secondary transition-colors"
                          >
                            Next step <ArrowRight className="h-4 w-4" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    )}
                  </motion.div>
                );
              })()}
            </AnimatePresence>

            {steps.length === 0 && (
              <p className="text-muted-foreground text-sm">No steps configured for this chapter yet.</p>
            )}
          </div>
        </section>
      )}

      {started && progress?.status !== 'COMPLETED' && quizPassed && taskCompleted && (
        <UnlockSection
          chapterId={chapter.id}
          quizPassed={quizPassed}
          taskCompleted={taskCompleted}
          skipTokens={skipTokens}
          onSkipped={() => void qc.invalidateQueries({ queryKey: ['learn-chapters'] })}
          onUnlocked={() => unlockMutation.mutate()}
          isUnlocking={unlockMutation.isPending}
        />
      )}

      {/* Collapsible discussion keeps lesson scroll length focused */}
      {started && (
        <section className="rounded-2xl border border-border bg-card overflow-hidden">
          <button
            type="button"
            onClick={() => setDiscussionOpen((o) => !o)}
            aria-expanded={discussionOpen}
            className="flex w-full min-h-12 items-center justify-between gap-3 px-5 py-3 text-left text-sm font-semibold text-foreground hover:bg-secondary/40 transition-colors"
          >
            <span className="inline-flex items-center gap-2">
              <MessageSquare className="h-4 w-4 text-primary" aria-hidden="true" />
              Chapter discussion
            </span>
            <ChevronDown
              className={cn('h-4 w-4 text-muted-foreground transition-transform duration-150 ease-out motion-reduce:transition-none', discussionOpen && 'rotate-180')}
              aria-hidden="true"
            />
          </button>
          <AnimatePresence initial={false}>
            {discussionOpen && (
              <motion.div
                key="chapter-discussion-panel"
                initial={reduce ? false : { opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduce ? undefined : { opacity: 0, y: -4 }}
                transition={{ duration: MOTION_DURATION.ui, ease: MOTION_EASE.out }}
                className="border-t border-border/70 p-4 sm:p-5"
              >
                <ChapterDiscussion chapterId={chapter.id} chapterTitle={chapter.title} />
              </motion.div>
            )}
          </AnimatePresence>
        </section>
      )}

      <CelebrationOverlay
        isOpen={showCelebration}
        onClose={() => {
          setShowCelebration(false);
          if (progress?.status === 'COMPLETED') navigate(data?.course?.id ? `/course/${data.course.id}/chapters` : '/courses');
        }}
        chapterTitle={chapter.title}
        chapterNumber={chapter.chapter_number}
        courseTitle={data?.course?.title}
        xpEarned={celebrationPayload?.xp ?? xpReward}
        badgeName={celebrationPayload?.badge ?? celebrationMeta?.badge_name ?? 'Chapter Master'}
        skills={celebrationMeta?.skills?.length ? celebrationMeta.skills : [chapter.topic_tag || chapter.title].filter(Boolean) as string[]}
        streakDay={celebrationPayload?.streak ?? data?.user?.streak_day ?? 1}
        userName={userName}
        linkedInText={celebrationMeta?.linkedin_text}
        // Only pass a next action when a next chapter actually exists —
        // otherwise the overlay offered "Continue to next chapter" on the last
        // chapter of a course and quietly went back to the chapter list.
        onNext={
          celebrationPayload?.nextChapterId
            ? () => navigate(`/chapter/${celebrationPayload.nextChapterId}`)
            : undefined
        }
      />

      <ChapterNotesPanel
        open={notesOpen}
        onOpenChange={setNotesOpen}
        chapterId={chapter.id}
        chapterTitle={chapter.title}
        courseId={data?.course?.id}
      />
    </div>
  );
}
