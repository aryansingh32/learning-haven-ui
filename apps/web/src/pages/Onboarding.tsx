import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  BellOff,
  BookOpen,
  Briefcase,
  Check,
  ChevronRight,
  Clock,
  Code2,
  Flame,
  Layers,
  Loader2,
  Mail,
  Palette,
  RefreshCw,
  Rocket,
  Sprout,
  Target,
  Timer,
  Trophy,
  Wrench,
  Zap,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useSiteConfig } from '@/context/SiteConfigContext';
import { usePageCms } from '@/hooks/usePageCms';
import { useApiQuery } from '@/hooks/useApi';
import { api } from '@/services/api.svc';
import { toast } from 'sonner';
import { consumePendingRedirect, readPendingRedirect, safeRedirectFrom } from '@/lib/authRedirect';
import { cn } from '@/lib/utils';
import { gsap, PUBLIC_EASE } from '@/lib/gsap';
import { FADE_UP_PROPS, MOTION_DURATION, MOTION_EASE, MOTION_SPRING, SCALE_IN_PROPS } from '@/lib/motion';
import { prefersReducedMotion } from '@/lib/viewTransition';
import { fireForgeConfetti, recoilShake, useMagnetic } from '@/components/forge-motion/KineticControls';

const DRAFT_KEY = 'forge_onboarding_draft';

const ICON_MAP: Record<string, React.ElementType> = {
  backend: Code2,
  frontend: Palette,
  fullstack: Layers,
  dsa_interview: Target,
  faang: Trophy,
  beginner: Sprout,
  intermediate: RefreshCw,
  advanced: Target,
  job: Briefcase,
  projects: Wrench,
  learn: BookOpen,
  '30min': Timer,
  '1hr': Clock,
  '2hr+': Flame,
  email: Mail,
  none: BellOff,
};

const CAREER_TRACKS = [
  {
    value: 'backend',
    label: 'Backend Developer',
    desc: 'APIs, databases, and server-side architecture',
    skills: ['Arrays', 'Strings', 'Trees', 'Graphs', 'SQL', 'System Design'],
    tone: 'bg-test text-test-foreground',
  },
  {
    value: 'frontend',
    label: 'Frontend Developer',
    desc: 'React, UI engineering, and web performance',
    skills: ['Arrays', 'Strings', 'DOM', 'React Patterns', 'CSS'],
    tone: 'bg-spectrum-mint text-spectrum-mint-foreground',
  },
  {
    value: 'fullstack',
    label: 'Full-Stack Developer',
    desc: 'End-to-end web products and deployment',
    skills: ['Arrays', 'Trees', 'Graphs', 'APIs', 'Databases', 'System Design'],
    tone: 'bg-build text-build-foreground',
  },
  {
    value: 'dsa_interview',
    label: 'DSA Interview Prep',
    desc: 'Structured coding interview problem solving',
    skills: ['Arrays', 'Strings', 'Linked List', 'Trees', 'DP', 'Graphs'],
    tone: 'bg-spectrum-gold text-ink',
  },
  {
    value: 'faang',
    label: 'Product-Company Prep',
    desc: 'Deep algorithms, graphs, DP, and system design',
    skills: ['Advanced DP', 'Graphs', 'System Design', 'Trees', 'Bit Manipulation'],
    tone: 'bg-spectrum-orange text-ink',
  },
];

const fallbackSteps = [
  {
    id: 'level',
    question: 'Where are you right now?',
    subtitle: 'This helps us find the right starting point for you.',
    options: [
      { label: 'Complete Beginner', value: 'beginner', desc: 'Never coded or just started' },
      { label: 'Know basics but stuck', value: 'intermediate', desc: 'Can code but DSA feels hard' },
      { label: 'Preparing for placements', value: 'advanced', desc: 'Need structured practice' },
    ],
  },
  {
    id: 'career_track',
    question: 'What role are you building toward?',
    subtitle: "We'll tailor your starting path for this focus.",
    isCareerStep: true,
    options: CAREER_TRACKS,
  },
  {
    id: 'goal',
    question: "What's your primary goal?",
    subtitle: "We'll align your practice intensity around this.",
    options: [
      { label: 'Get a Job', value: 'job', desc: 'Crack placement interviews' },
      { label: 'Target Top Product Roles', value: 'faang', desc: 'Deeper DSA & systems prep' },
      { label: 'Build Projects', value: 'projects', desc: 'Apply engineering in real apps' },
      { label: 'Learn Properly', value: 'learn', desc: 'Build lasting fundamentals' },
    ],
  },
  {
    id: 'time',
    question: 'How much time can you give daily?',
    subtitle: 'Even 30 focused minutes a day compounds fast.',
    options: [
      { label: '30 minutes', value: '30min', desc: 'Quick focused sessions' },
      { label: '1 hour', value: '1hr', desc: 'Steady pace for most learners' },
      { label: '2+ hours', value: '2hr+', desc: 'Intense sprint mode' },
    ],
  },
  {
    id: 'reminders',
    question: 'Should we hold you accountable?',
    subtitle: 'Consistency matters more than intensity.',
    options: [
      { label: 'Yes, remind me via Email', value: 'email', desc: 'Weekly progress check-in' },
      { label: 'No, I prefer self-paced', value: 'none', desc: 'No weekly reminder emails' },
    ],
  },
];

const getRecommendation = (
  answers: Record<string, string>,
  cmsTracks?: Array<{ id?: string; value?: string; label: string; description?: string; desc?: string; skills?: string[] }>
) => {
  const time = answers.time || answers.hours || '';
  const level = answers.level || answers.year || '';
  const mergedTracks =
    Array.isArray(cmsTracks) && cmsTracks.length > 0
      ? cmsTracks.map((t, i) => ({
          value: t.value || t.id || CAREER_TRACKS[i % CAREER_TRACKS.length].value,
          label: t.label,
          desc: t.desc || t.description || '',
          skills: Array.isArray(t.skills) && t.skills.length > 0
            ? t.skills
            : CAREER_TRACKS[i % CAREER_TRACKS.length].skills,
          tone: CAREER_TRACKS[i % CAREER_TRACKS.length].tone,
        }))
      : CAREER_TRACKS;
  const trackHint = (answers.career_track || answers.language || answers.goal || '').toLowerCase();
  const careerTrack =
    mergedTracks.find((t) => t.value === answers.career_track) ||
    mergedTracks.find((t) => trackHint && t.label.toLowerCase().includes(trackHint)) ||
    (trackHint.includes('javascript')
      ? mergedTracks.find((t) => t.value === 'frontend' || t.value === 'fullstack')
      : trackHint.includes('python') || trackHint.includes('java') || trackHint.includes('c++')
      ? mergedTracks.find((t) => t.value === 'backend')
      : undefined) ||
    mergedTracks[0] ||
    CAREER_TRACKS[3];
  let weeks = 12;
  let startPhase = 'Phase 1';

  if (time === '1hr' || /1-2\s*hours?/i.test(time)) weeks = 8;
  if (time === '2hr+' || /3-4|5\+/i.test(time)) weeks = 5;
  if (level === 'intermediate' || /2nd|3rd/i.test(level)) {
    startPhase = 'Phase 1, Chapter 3';
    weeks = Math.max(weeks - 3, 3);
  }
  if (level === 'advanced' || /4th|alumni/i.test(level)) {
    startPhase = 'Phase 2';
    weeks = Math.max(weeks - 5, 3);
  }

  return {
    startPhase,
    weeks,
    careerTrack,
  };
};

const Onboarding: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { isAuthenticated, refreshUser } = useAuth();
  const siteConfig = useSiteConfig();
  const { content: onboardingCms } = usePageCms('ai_coach_and_onboarding', {
    onboardingTitle: 'Customize your path',
    careerTracks: [] as Array<{ id: string; label: string; description: string; skills?: string[] }>,
  });
  const [currentStep, setCurrentStep] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>(() => {
    try {
      const saved = sessionStorage.getItem(DRAFT_KEY);
      return saved ? (JSON.parse(saved) as Record<string, string>) : {};
    } catch {
      return {};
    }
  });
  const [showResult, setShowResult] = useState(false);
  const [saving, setSaving] = useState(false);
  const [skipping, setSkipping] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [direction, setDirection] = useState<1 | -1>(1);
  const shouldReduceMotion = Boolean(useReducedMotion());
  const nextBtnRef = useMagnetic<HTMLButtonElement>(0.2, 6);
  const startBtnRef = useMagnetic<HTMLButtonElement>(0.24, 7);
  const weeksCountRef = useRef<HTMLParagraphElement>(null);
  const skillsCountRef = useRef<HTMLParagraphElement>(null);
  const from = safeRedirectFrom((location.state as { from?: unknown } | null)?.from) ?? readPendingRedirect();

  const { data: settings, isLoading, isError } = useApiQuery<any>(
    ['public-settings'],
    '/settings/public',
    { retry: 1 }
  );

  // Accept any valid server-configured onboarding_steps without locking to hardcoded IDs.
  const steps = useMemo(() => {
    const rawSteps =
      !isError && Array.isArray(settings?.onboarding_steps)
        ? settings.onboarding_steps
        : Array.isArray(siteConfig.onboarding_steps)
          ? siteConfig.onboarding_steps
          : [];
    const valid = rawSteps.filter(
      (s: any) => s && typeof s.id === 'string' && typeof s.question === 'string' && Array.isArray(s.options) && s.options.length > 0
    );
    if (valid.length > 0) return valid;
    if (Array.isArray(onboardingCms.careerTracks) && onboardingCms.careerTracks.length > 0) {
      return fallbackSteps.map((st) =>
        st.id === 'career_track'
          ? {
              ...st,
              options: onboardingCms.careerTracks.map((t, i) => ({
                value: t.id,
                label: t.label,
                desc: t.description,
                skills: t.skills || CAREER_TRACKS[i % CAREER_TRACKS.length].skills,
                tone: CAREER_TRACKS[i % CAREER_TRACKS.length].tone,
              })),
            }
          : st
      );
    }
    return fallbackSteps;
  }, [isError, settings, siteConfig.onboarding_steps, onboardingCms.careerTracks]);

  useEffect(() => {
    if (!isAuthenticated) {
      navigate('/signup', { state: from ? { from } : undefined, replace: true });
    }
  }, [isAuthenticated, navigate, from]);

  useEffect(() => {
    try {
      sessionStorage.setItem(DRAFT_KEY, JSON.stringify(answers));
    } catch {
      /* ignore storage errors */
    }
  }, [answers]);

  const handleSelect = (value: string) => {
    setSaveError(null);
    setAnswers((prev) => ({ ...prev, [steps[currentStep].id]: value }));
  };

  const currentSelection = answers[steps[currentStep]?.id];

  const completeProfile = async (payload: Record<string, unknown>) => {
    await api.patch('/users/me/profile', payload);
    try {
      sessionStorage.removeItem(DRAFT_KEY);
    } catch {
      /* ignore */
    }
    await refreshUser();
  };

  const handleNext = async () => {
    if (!currentSelection) return;
    if (currentStep < steps.length - 1) {
      setDirection(1);
      setCurrentStep((prev) => prev + 1);
      return;
    }

    setSaving(true);
    setSaveError(null);
    const rawTime = answers.time || answers.hours || '';
    const dailyTimeMinutes =
      rawTime === '30min' || /less than 1/i.test(rawTime)
        ? 30
        : rawTime === '1hr' || /1-2\s*hours?/i.test(rawTime)
        ? 60
        : /3-4/i.test(rawTime)
        ? 180
        : 120;
    const rawLevel = answers.level || answers.year || '';
    const resolvedTrack = answers.career_track || recommendation.careerTrack.value || answers.language || '';

    const onboardingData = {
      career_track: resolvedTrack,
      learning_goal: answers.goal || '',
      daily_time_minutes: dailyTimeMinutes,
      onboarding_completed: true,
      onboarding_answers: {
        ...answers,
        level: rawLevel,
        goal: answers.goal || '',
        hours_per_day: rawTime,
        career_track: resolvedTrack,
        reminders: answers.reminders || '',
      },
    };
    try {
      await completeProfile(onboardingData);
      try {
        localStorage.setItem('forge_onboarding', JSON.stringify(onboardingData.onboarding_answers));
      } catch {
        /* ignore */
      }
      setShowResult(true);
      fireForgeConfetti(0.45);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Could not save your preferences. Check your connection and try again.';
      setSaveError(msg);
      recoilShake(cardRef.current);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleSkip = async () => {
    setSkipping(true);
    setSaveError(null);
    try {
      await completeProfile({ onboarding_completed: true });
      const target = consumePendingRedirect() ?? from ?? '/dashboard?first_time=true';
      navigate(target, { replace: true });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Could not skip onboarding right now. Please try again.';
      setSaveError(msg);
      recoilShake(cardRef.current);
      toast.error(msg);
    } finally {
      setSkipping(false);
    }
  };

  const handleBack = () => {
    setDirection(-1);
    if (showResult) {
      setShowResult(false);
    } else if (currentStep > 0) {
      setCurrentStep((prev) => prev - 1);
    }
  };

  const progressPercentage = showResult ? 100 : ((currentStep + 1) / steps.length) * 100;
  const recommendation = getRecommendation(answers, onboardingCms.careerTracks);
  const cardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!showResult) return;
    const skillsEl = skillsCountRef.current;
    const weeksEl = weeksCountRef.current;
    const targetSkills = recommendation.careerTrack.skills.length;
    const targetWeeks = recommendation.weeks;

    if (shouldReduceMotion || prefersReducedMotion()) {
      if (skillsEl) skillsEl.textContent = String(targetSkills);
      if (weeksEl) weeksEl.textContent = `~${targetWeeks} wks`;
      return;
    }

    const counter = { s: 0, w: 0 };
    const tween = gsap.to(counter, {
      s: targetSkills,
      w: targetWeeks,
      duration: 0.36,
      ease: PUBLIC_EASE,
      onUpdate: () => {
        if (skillsCountRef.current) skillsCountRef.current.textContent = String(Math.round(counter.s));
        if (weeksCountRef.current) weeksCountRef.current.textContent = `~${Math.round(counter.w)} wks`;
      },
      onComplete: () => {
        if (skillsCountRef.current) skillsCountRef.current.textContent = String(targetSkills);
        if (weeksCountRef.current) weeksCountRef.current.textContent = `~${targetWeeks} wks`;
      },
    });
    return () => {
      tween.kill();
    };
  }, [showResult, shouldReduceMotion, recommendation.careerTrack.skills.length, recommendation.weeks]);

  const stepVariants = {
    enter: (dir: 1 | -1) =>
      shouldReduceMotion ? { opacity: 1, x: 0 } : { opacity: 0, x: dir * 16 },
    center: { opacity: 1, x: 0 },
    exit: (dir: 1 | -1) =>
      shouldReduceMotion ? { opacity: 0, x: 0 } : { opacity: 0, x: dir * -12 },
  };

  if (isLoading && !isError) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <Loader2 className="h-9 w-9 animate-spin text-primary" aria-label="Loading onboarding" />
      </div>
    );
  }

  return (
    <div ref={cardRef} className="relative z-10 w-full rounded-2xl border border-border/80 bg-card text-foreground shadow-[var(--shadow-card)] overflow-hidden">
      {/* Header & Progress — mathematically centered label, single calm progress bar */}
      <div className="px-6 pt-5">
        <div className="mb-4 grid h-10 grid-cols-[84px_1fr_84px] items-center gap-2">
          <div className="flex justify-start">
            <AnimatePresence initial={false}>
              {(currentStep > 0 || showResult) && (
                <motion.button
                  key="back-btn"
                  type="button"
                  aria-label="Previous step"
                  onClick={handleBack}
                  initial={shouldReduceMotion ? false : { opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={shouldReduceMotion ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, scale: 0.95 }}
                  transition={
                    shouldReduceMotion
                      ? { duration: 0 }
                      : { duration: MOTION_DURATION.micro, ease: MOTION_EASE.out }
                  }
                  className="forge-press active:scale-[0.97] -ml-2 inline-flex h-10 w-10 items-center justify-center rounded-full text-muted-foreground transition-[color,background-color,transform] duration-150 [transition-timing-function:ease] hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
                >
                  <ArrowLeft className="h-5 w-5" aria-hidden="true" />
                </motion.button>
              )}
            </AnimatePresence>
          </div>

          <span className="text-center text-[13px] font-semibold text-muted-foreground tabular-nums">
            {showResult ? 'Your learning plan' : `Step ${currentStep + 1} of ${steps.length}`}
          </span>

          <div className="flex justify-end">
            <AnimatePresence initial={false}>
              {!showResult && (
                <motion.button
                  key="skip-btn"
                  type="button"
                  disabled={skipping || saving}
                  onClick={() => void handleSkip()}
                  initial={shouldReduceMotion ? false : { opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={shouldReduceMotion ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0 }}
                  transition={
                    shouldReduceMotion
                      ? { duration: 0 }
                      : { duration: MOTION_DURATION.micro, ease: MOTION_EASE.out }
                  }
                  className="forge-press active:scale-[0.97] disabled:active:scale-100 inline-flex min-h-11 items-center justify-center whitespace-nowrap rounded-full px-3 text-[13px] font-semibold text-muted-foreground transition-[color,background-color,transform] duration-150 [transition-timing-function:ease] hover:bg-secondary hover:text-foreground disabled:opacity-50 motion-reduce:transition-none"
                >
                  {skipping ? 'Skipping…' : 'Skip'}
                </motion.button>
              )}
            </AnimatePresence>
          </div>
        </div>

        <div
          role="progressbar"
          aria-valuenow={Math.round(progressPercentage)}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Onboarding progress"
          className="h-2 w-full overflow-hidden rounded-full bg-secondary"
        >
          <motion.div
            className="forge-heat-rail-live h-full w-full origin-left rounded-full"
            initial={false}
            animate={{ scaleX: progressPercentage / 100 }}
            transition={
              shouldReduceMotion
                ? { duration: 0 }
                : { duration: MOTION_DURATION.overlay, ease: MOTION_EASE.inOut }
            }
            style={{ willChange: 'transform' }}
          />
        </div>
      </div>

      {/* Content */}
      <div className="px-6 py-7 overflow-x-clip">
        <AnimatePresence mode="wait" initial={false} custom={direction}>
          {showResult ? (
            <motion.div
              key="result"
              className="text-center"
              initial={shouldReduceMotion ? false : SCALE_IN_PROPS.initial}
              animate={SCALE_IN_PROPS.animate}
              exit={shouldReduceMotion ? { opacity: 0, transition: { duration: 0 } } : SCALE_IN_PROPS.exit}
              transition={
                shouldReduceMotion
                  ? { duration: 0 }
                  : { duration: MOTION_DURATION.overlay, ease: MOTION_EASE.out }
              }
            >
              <motion.div
                initial={shouldReduceMotion ? false : { opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={
                  shouldReduceMotion ? { duration: 0 } : MOTION_SPRING.gentle
                }
                className={cn('mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl shadow-sm', recommendation.careerTrack.tone)}
              >
                <Rocket className="h-7 w-7" aria-hidden="true" />
              </motion.div>
              <h1 className="mb-2 font-display text-2xl font-extrabold text-foreground sm:text-3xl text-balance">
                Your {recommendation.careerTrack.label} plan is ready
              </h1>
              <p className="mx-auto mb-6 max-w-md text-sm leading-relaxed text-muted-foreground text-balance">
                Start at <strong className="text-foreground">{recommendation.startPhase}</strong> · Estimated{' '}
                <strong className="text-foreground tabular-nums">~{recommendation.weeks} weeks</strong> at your daily pace.
              </p>

              <div className="mb-6 border-y border-border py-5 text-left">
                <p className="mb-3 flex items-center gap-1.5 text-[13px] font-semibold text-muted-foreground">
                  <Target className="h-4 w-4" aria-hidden="true" /> Core focus areas
                </p>
                <div className="mb-4 grid grid-cols-2 divide-x divide-border">
                  <div className="pr-4 text-center">
                    <Zap className="mx-auto mb-1 h-4 w-4 text-reward-text" aria-hidden="true" />
                    <p ref={skillsCountRef} className="text-lg font-bold text-foreground tabular-nums">{recommendation.careerTrack.skills.length}</p>
                    <p className="text-[13px] text-muted-foreground">Core skill pillars</p>
                  </div>
                  <div className="pl-4 text-center">
                    <Clock className="mx-auto mb-1 h-4 w-4 text-primary" aria-hidden="true" />
                    <p ref={weeksCountRef} className="text-lg font-bold text-foreground tabular-nums">~{recommendation.weeks} wks</p>
                    <p className="text-[13px] text-muted-foreground">Estimated timeline</p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {recommendation.careerTrack.skills.map((skill, idx) => (
                    <motion.span
                      key={skill}
                      initial={shouldReduceMotion ? false : { opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={
                        shouldReduceMotion
                          ? { duration: 0 }
                          : { duration: MOTION_DURATION.ui, delay: Math.min(idx * 0.03, 0.15), ease: MOTION_EASE.out }
                      }
                      className="rounded-full bg-primary/10 px-3 py-1 text-[13px] font-semibold text-primary"
                    >
                      {skill}
                    </motion.span>
                  ))}
                </div>
              </div>

              <button
                ref={startBtnRef}
                type="button"
                onClick={() => {
                  const target = consumePendingRedirect() ?? from ?? '/dashboard?first_time=true';
                  navigate(target, { replace: true });
                }}
                className="forge-press active:scale-[0.97] inline-flex w-full min-h-12 items-center justify-center gap-2 rounded-full bg-build px-8 py-3.5 text-base font-bold text-build-foreground transition-opacity duration-150 [transition-timing-function:ease] hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none sm:w-auto"
              >
                Start My Journey <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </motion.div>
          ) : (
            <motion.div
              key={currentStep}
              custom={direction}
              variants={stepVariants}
              initial="enter"
              animate="center"
              exit="exit"
              transition={
                shouldReduceMotion
                  ? { duration: 0 }
                  : { duration: MOTION_DURATION.ui, ease: MOTION_EASE.out }
              }
            >
              <h1 className="mb-1 font-display text-xl font-extrabold text-foreground sm:text-2xl">
                {steps[currentStep].question}
              </h1>
              <p className="mb-6 text-sm text-muted-foreground">
                {steps[currentStep].subtitle || 'Choose the option that fits you best.'}
              </p>

              <div
                role="radiogroup"
                aria-label={steps[currentStep].question}
                className={cn(
                  'grid gap-3',
                  steps[currentStep].isCareerStep ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'
                )}
              >
                {(steps[currentStep].options || []).map((option: any, idx: number) => {
                  const value = option.value || option.label;
                  const isSelected = currentSelection === value;
                  const Icon = ICON_MAP[value] || Target;
                  return (
                    <motion.button
                      type="button"
                      key={value}
                      role="radio"
                      aria-checked={isSelected}
                      onClick={() => handleSelect(value)}
                      initial={shouldReduceMotion ? false : { opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={
                        shouldReduceMotion
                          ? { duration: 0 }
                          : { duration: MOTION_DURATION.ui, delay: Math.min(idx * 0.025, 0.1), ease: MOTION_EASE.out }
                      }
                      className={cn(
                        'forge-press active:scale-[0.97] motion-reduce:transition-none flex w-full min-h-[68px] items-start gap-3 rounded-xl border p-4 text-left transition-[border-color,background-color,box-shadow,transform] duration-150 [transition-timing-function:ease] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        isSelected
                          ? 'border-primary bg-primary/[0.08] ring-1 ring-primary'
                          : 'border-border bg-card hover:border-primary/50 hover:bg-secondary/40'
                      )}
                    >
                      <span
                        className={cn(
                          'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-[transform,background-color,color] duration-150 [transition-timing-function:ease] motion-reduce:transform-none motion-reduce:transition-none',
                          isSelected ? 'bg-primary text-primary-foreground scale-105' : 'bg-secondary text-muted-foreground'
                        )}
                      >
                        <Icon className="h-5 w-5" aria-hidden="true" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className={cn('text-sm font-bold', isSelected ? 'text-primary' : 'text-foreground')}>
                          {option.label}
                        </p>
                        {option.desc && (
                          <p className="mt-0.5 text-[13px] text-muted-foreground">{option.desc}</p>
                        )}
                      </div>
                      <span
                        className={cn(
                          'mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-[transform,background-color,border-color,color] duration-150 [transition-timing-function:ease] motion-reduce:transform-none motion-reduce:transition-none',
                          isSelected ? 'border-primary bg-primary text-primary-foreground scale-105' : 'border-border scale-100'
                        )}
                        aria-hidden="true"
                      >
                        <AnimatePresence initial={false}>
                          {isSelected && (
                            <motion.span
                              key="check"
                              initial={shouldReduceMotion ? false : { opacity: 0, scale: 0.95 }}
                              animate={{ opacity: 1, scale: 1 }}
                              exit={shouldReduceMotion ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, scale: 0.95 }}
                              transition={
                                shouldReduceMotion
                                  ? { duration: 0 }
                                  : { duration: MOTION_DURATION.micro, ease: MOTION_EASE.out }
                              }
                              className="inline-flex items-center justify-center"
                            >
                              <Check className="h-3 w-3" strokeWidth={3} />
                            </motion.span>
                          )}
                        </AnimatePresence>
                      </span>
                    </motion.button>
                  );
                })}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Bottom CTA — kept mounted so layout never jumps */}
      {!showResult && (
        <div className="space-y-3 border-t border-border/50 px-6 py-5">
          <AnimatePresence initial={false}>
            {saveError && (
              <motion.p
                key="save-error"
                role="alert"
                initial={shouldReduceMotion ? false : FADE_UP_PROPS.initial}
                animate={FADE_UP_PROPS.animate}
                exit={shouldReduceMotion ? { opacity: 0, transition: { duration: 0 } } : FADE_UP_PROPS.exit}
                transition={
                  shouldReduceMotion
                    ? { duration: 0 }
                    : { duration: MOTION_DURATION.ui, ease: MOTION_EASE.out }
                }
                className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
              >
                {saveError}
              </motion.p>
            )}
          </AnimatePresence>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-[13px] text-muted-foreground">
              {currentSelection ? 'You can update these preferences anytime in Account settings.' : 'Select an option to continue.'}
            </p>
            <button
              ref={nextBtnRef}
              type="button"
              disabled={!currentSelection || saving || skipping}
              onClick={() => void handleNext()}
              className="forge-press active:scale-[0.97] disabled:active:scale-100 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-ink px-7 py-2.5 text-sm font-semibold text-ink-foreground transition-opacity duration-150 [transition-timing-function:ease] hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none sm:w-auto"
            >
              {saving ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Saving your plan…
                </>
              ) : (
                <>
                  {currentStep === steps.length - 1 ? 'See My Learning Plan' : 'Continue'}
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default Onboarding;
