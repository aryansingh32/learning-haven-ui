import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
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
import { useApiQuery } from '@/hooks/useApi';
import { api } from '@/services/api.svc';
import { toast } from 'sonner';
import { consumePendingRedirect, readPendingRedirect, safeRedirectFrom } from '@/lib/authRedirect';
import { cn } from '@/lib/utils';
import { gsap, MOTION_QUERIES, PUBLIC_SOFT_EASE, useGSAP } from '@/lib/gsap';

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
    tone: 'bg-primary text-primary-foreground',
  },
  {
    value: 'frontend',
    label: 'Frontend Developer',
    desc: 'React, UI engineering, and web performance',
    skills: ['Arrays', 'Strings', 'DOM', 'React Patterns', 'CSS'],
    tone: 'bg-success text-white',
  },
  {
    value: 'fullstack',
    label: 'Full-Stack Developer',
    desc: 'End-to-end web products and deployment',
    skills: ['Arrays', 'Trees', 'Graphs', 'APIs', 'Databases', 'System Design'],
    tone: 'bg-primary text-primary-foreground',
  },
  {
    value: 'dsa_interview',
    label: 'DSA Interview Prep',
    desc: 'Structured coding interview problem solving',
    skills: ['Arrays', 'Strings', 'Linked List', 'Trees', 'DP', 'Graphs'],
    tone: 'bg-reward text-reward-foreground',
  },
  {
    value: 'faang',
    label: 'Product-Company Prep',
    desc: 'Deep algorithms, graphs, DP, and system design',
    skills: ['Advanced DP', 'Graphs', 'System Design', 'Trees', 'Bit Manipulation'],
    tone: 'bg-primary text-primary-foreground',
  },
];

const EXPECTED_IDS = ['level', 'career_track', 'goal', 'time'];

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

const getRecommendation = (answers: Record<string, string>) => {
  const time = answers.time;
  const level = answers.level;
  const careerTrack = CAREER_TRACKS.find((t) => t.value === answers.career_track);
  let weeks = 12;
  let startPhase = 'Phase 1';

  if (time === '1hr') weeks = 8;
  if (time === '2hr+') weeks = 5;
  if (level === 'intermediate') {
    startPhase = 'Phase 1, Chapter 3';
    weeks = Math.max(weeks - 3, 3);
  }
  if (level === 'advanced') {
    startPhase = 'Phase 2';
    weeks = Math.max(weeks - 5, 3);
  }

  return {
    startPhase,
    weeks,
    careerTrack: careerTrack || CAREER_TRACKS[3],
  };
};

const Onboarding: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { isAuthenticated, refreshUser } = useAuth();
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
  const from = safeRedirectFrom((location.state as { from?: unknown } | null)?.from) ?? readPendingRedirect();

  const { data: settings, isLoading, isError } = useApiQuery<any>(
    ['public-settings'],
    '/settings/public',
    { retry: 1 }
  );

  // Only accept server-configured steps if they supply the IDs getRecommendation() relies on.
  const steps = useMemo(() => {
    const apiSteps = !isError && Array.isArray(settings?.onboarding_steps) ? settings.onboarding_steps : [];
    const hasExpected = apiSteps.length >= 3 && EXPECTED_IDS.every((id) => apiSteps.some((s: any) => s?.id === id));
    return hasExpected ? apiSteps : fallbackSteps;
  }, [isError, settings]);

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
      setCurrentStep((prev) => prev + 1);
      return;
    }

    setSaving(true);
    setSaveError(null);
    const onboardingData = {
      career_track: answers.career_track || '',
      learning_goal: answers.goal || '',
      daily_time_minutes: answers.time === '30min' ? 30 : answers.time === '1hr' ? 60 : 120,
      onboarding_completed: true,
      onboarding_answers: {
        level: answers.level || '',
        goal: answers.goal || '',
        hours_per_day: answers.time || '',
        career_track: answers.career_track || '',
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
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Could not save your preferences. Check your connection and try again.';
      setSaveError(msg);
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
      toast.error(msg);
    } finally {
      setSkipping(false);
    }
  };

  const handleBack = () => {
    if (showResult) {
      setShowResult(false);
    } else if (currentStep > 0) {
      setCurrentStep((prev) => prev - 1);
    }
  };

  const progressPercentage = showResult ? 100 : ((currentStep + 1) / steps.length) * 100;
  const recommendation = getRecommendation(answers);
  const cardRef = useRef<HTMLDivElement>(null);
  const progressFillRef = useRef<HTMLDivElement>(null);
  const stepContentRef = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(
        {
          canAnimate: '(prefers-reduced-motion: no-preference)',
          reduceMotion: MOTION_QUERIES.reduceMotion,
        },
        (context) => {
          const fill = progressFillRef.current;
          const content = stepContentRef.current;
          if (context.conditions?.reduceMotion) {
            if (fill) gsap.set(fill, { scaleX: progressPercentage / 100 });
            return;
          }
          if (fill) {
            gsap.to(fill, {
              scaleX: progressPercentage / 100,
              duration: 0.35,
              ease: PUBLIC_SOFT_EASE,
              transformOrigin: 'left center',
            });
          }
          if (content) {
            gsap.fromTo(
              content,
              { x: showResult ? 0 : 14, y: showResult ? 14 : 0, autoAlpha: 0 },
              {
                x: 0,
                y: 0,
                autoAlpha: 1,
                duration: 0.32,
                ease: PUBLIC_SOFT_EASE,
                clearProps: 'transform,opacity,visibility',
              },
            );
          }
        },
      );
      return () => mm.revert();
    },
    { scope: cardRef, dependencies: [currentStep, showResult, progressPercentage] },
  );

  if (isLoading && !isError) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <Loader2 className="h-9 w-9 animate-spin text-primary" aria-label="Loading onboarding" />
      </div>
    );
  }

  return (
    <div ref={cardRef} className="relative z-10 w-full rounded-2xl border border-border/80 bg-card text-foreground shadow-[var(--shadow-card-hover)] overflow-hidden">
      {/* Header & Progress */}
      <div className="px-6 pt-6">
        <div className="mb-4 flex h-10 items-center justify-between gap-2">
          {currentStep > 0 || showResult ? (
            <button
              type="button"
              aria-label="Previous step"
              onClick={handleBack}
              className="-ml-2 inline-flex h-10 w-10 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <ArrowLeft className="h-5 w-5" aria-hidden="true" />
            </button>
          ) : (
            <div className="w-16" aria-hidden="true" />
          )}

          <span className="text-xs font-bold uppercase tracking-widest text-muted-foreground tabular-nums">
            {showResult ? 'Your Learning Plan' : `Step ${currentStep + 1} of ${steps.length}`}
          </span>

          {!showResult ? (
            <button
              type="button"
              disabled={skipping || saving}
              onClick={() => void handleSkip()}
              className="inline-flex min-h-9 items-center justify-center rounded-lg px-2.5 text-xs font-semibold text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground disabled:opacity-50"
            >
              {skipping ? 'Skipping…' : 'Skip for now'}
            </button>
          ) : (
            <div className="w-16" aria-hidden="true" />
          )}
        </div>

        <div
          role="progressbar"
          aria-valuenow={Math.round(progressPercentage)}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Onboarding progress"
          className="h-1.5 w-full overflow-hidden rounded-full bg-secondary"
        >
          <div
            ref={progressFillRef}
            className="h-full w-full origin-left rounded-full gradient-primary"
            style={{ transform: `scaleX(${progressPercentage / 100})` }}
          />
        </div>
      </div>

      {/* Content */}
      <div className="px-6 py-7">
        <div ref={stepContentRef}>
          {showResult ? (
            <div key="result" className="text-center">
              <div className={cn('mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl shadow-sm', recommendation.careerTrack.tone)}>
                <Rocket className="h-7 w-7" aria-hidden="true" />
              </div>
              <h1 className="mb-2 font-display text-xl font-extrabold text-foreground sm:text-2xl">
                Your {recommendation.careerTrack.label} plan is ready
              </h1>
              <p className="mx-auto mb-6 max-w-md text-sm leading-relaxed text-muted-foreground">
                Suggested starting point: <strong className="text-foreground">{recommendation.startPhase}</strong>. Estimated pace:{' '}
                <strong className="text-foreground tabular-nums">~{recommendation.weeks} weeks</strong> at your daily schedule.
              </p>

              <div className="mb-6 rounded-2xl border border-border/60 bg-secondary/40 p-5 text-left">
                <p className="mb-3 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  <Target className="h-3.5 w-3.5" aria-hidden="true" /> Core Focus Areas
                </p>
                <div className="mb-4 grid grid-cols-2 gap-3">
                  <div className="rounded-xl border border-border/60 bg-card p-3 text-center">
                    <Zap className="mx-auto mb-1 h-4 w-4 text-reward-text" aria-hidden="true" />
                    <p className="text-sm font-bold text-foreground tabular-nums">{recommendation.careerTrack.skills.length}</p>
                    <p className="text-[11px] text-muted-foreground">Core skill pillars</p>
                  </div>
                  <div className="rounded-xl border border-border/60 bg-card p-3 text-center">
                    <Clock className="mx-auto mb-1 h-4 w-4 text-primary" aria-hidden="true" />
                    <p className="text-sm font-bold text-foreground tabular-nums">~{recommendation.weeks} wks</p>
                    <p className="text-[11px] text-muted-foreground">Estimated timeline</p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {recommendation.careerTrack.skills.map((skill) => (
                    <span
                      key={skill}
                      className="rounded-full bg-primary/10 px-2.5 py-0.5 text-[11px] font-semibold text-primary"
                    >
                      {skill}
                    </span>
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  const target = consumePendingRedirect() ?? from ?? '/dashboard?first_time=true';
                  navigate(target, { replace: true });
                }}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-8 py-3.5 text-base font-bold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:w-auto"
              >
                Start My Journey <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          ) : (
            <div key={currentStep}>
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
                {(steps[currentStep].options || []).map((option: any) => {
                  const value = option.value || option.label;
                  const isSelected = currentSelection === value;
                  const Icon = ICON_MAP[value] || Target;
                  return (
                    <button
                      type="button"
                      key={value}
                      role="radio"
                      aria-checked={isSelected}
                      onClick={() => handleSelect(value)}
                      className={cn(
                        'flex w-full items-start gap-3 rounded-2xl border-2 p-4 text-left transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                        isSelected
                          ? 'border-primary bg-primary/10 shadow-sm'
                          : 'border-border bg-card hover:border-primary/40 hover:bg-secondary/40'
                      )}
                    >
                      <span
                        className={cn(
                          'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl',
                          isSelected ? 'bg-primary text-primary-foreground' : 'bg-secondary text-muted-foreground'
                        )}
                      >
                        <Icon className="h-5 w-5" aria-hidden="true" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className={cn('text-sm font-bold', isSelected ? 'text-primary' : 'text-foreground')}>
                          {option.label}
                        </p>
                        {option.desc && (
                          <p className="mt-0.5 text-xs text-muted-foreground">{option.desc}</p>
                        )}
                      </div>
                      <span
                        className={cn(
                          'mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors',
                          isSelected ? 'border-primary bg-primary text-primary-foreground' : 'border-border'
                        )}
                        aria-hidden="true"
                      >
                        {isSelected && <Check className="h-3 w-3" strokeWidth={3} />}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Bottom CTA — kept mounted so layout never jumps */}
      {!showResult && (
        <div className="space-y-3 border-t border-border/50 px-6 py-5">
          {saveError && (
            <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {saveError}
            </p>
          )}
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-muted-foreground">
              {currentSelection ? 'You can update these preferences anytime in Account settings.' : 'Select an option to continue.'}
            </p>
            <button
              type="button"
              disabled={!currentSelection || saving || skipping}
              onClick={() => void handleNext()}
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary px-6 py-2.5 text-sm font-bold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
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
