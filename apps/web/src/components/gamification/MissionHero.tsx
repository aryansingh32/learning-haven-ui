import { Link } from 'react-router-dom';
import { ArrowRight, BookOpen, Code2, Hammer, Flame, Target } from 'lucide-react';
import { cn } from '@/lib/utils';
import { ProgressRing } from '@/components/ProgressRing';
import { scoreBarClass } from '@/lib/scoreTone';
import type { CanonicalNextStep } from '@/hooks/useNextStep';
import { AnimatedNumber, useMagnetic } from '@/components/forge-motion/KineticControls';

type Props = {
  step: CanonicalNextStep;
  streak?: number;
  solvedCount?: number;
  totalProblems?: number;
  activeBuild?: { title: string; slug: string; stage: number; totalStages: number } | null;
  career?: {
    skillsLearned: number;
    projectsBuilt: number;
    interviewReadiness: number;
  } | null;
  className?: string;
};

/**
 * Home's primary focal card — keeps all new command-center features
 * (Day streak, Learn / Build / Practice pulse, Readiness ring) inside the
 * lighter, airy gradient-tinted surface from commit ce5e602 (endpoint 1.1).
 */
export function MissionHero({
  step,
  streak = 0,
  solvedCount = 0,
  totalProblems = 0,
  activeBuild = null,
  career,
  className,
}: Props) {
  const ctaRef = useMagnetic<HTMLAnchorElement>(0.18, 5);
  const clampedPct = Math.max(0, Math.min(100, Math.round(step.progressPercent || 0)));
  const readiness = Math.max(0, Math.min(100, Math.round(career?.interviewReadiness || 0)));
  const ringToneClass =
    scoreBarClass(readiness) === 'bg-success'
      ? '[&_circle:last-child]:stroke-success'
      : scoreBarClass(readiness) === 'bg-learn'
        ? '[&_circle:last-child]:stroke-learn'
        : '[&_circle:last-child]:stroke-primary';

  return (
    <section
      aria-label="Your learning command center"
      className={cn(
        'relative overflow-hidden rounded-2xl border border-primary/25 bg-gradient-to-br from-card via-card to-primary/[0.06] p-5 sm:p-6 shadow-sm',
        className
      )}
    >
      <div className="relative z-10 flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
        {/* Left: Momentum + primary next action */}
        <div className="min-w-0 flex-1 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm">
              <span className="inline-flex items-center gap-1.5 font-semibold text-primary">
                <BookOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
                {step.courseTitle}
              </span>
              {step.totalCount > 0 && (
                <span className="text-muted-foreground tabular-nums">
                  {step.completedCount}/{step.totalCount} chapters done
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {streak > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-learn/15 border border-learn/35 px-2.5 py-0.5 text-[13px] font-semibold text-reward-text tabular-nums">
                  <Flame className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  Day {streak}
                </span>
              )}
              {step.rewardLabel && (
                <span className="inline-flex items-center gap-1 rounded-full bg-reward/15 border border-reward/30 px-2.5 py-0.5 text-[13px] font-semibold text-reward-text tabular-nums">
                  <Target className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  {step.rewardLabel}
                </span>
              )}
            </div>
          </div>

          <div className="space-y-1">
            <h2 className="font-display text-[24px] leading-[30px] sm:text-[28px] sm:leading-[34px] font-bold tracking-[-0.02em] text-foreground text-balance max-w-[34ch]">
              {step.title}
            </h2>
            <p className="text-sm text-muted-foreground tabular-nums">
              {step.subtitle || 'Pick up right where you left off'}
            </p>
          </div>

          {/* Crisp progress bar matching endpoint 1.1 */}
          <div className="max-w-lg space-y-1.5">
            <div className="flex items-center justify-between text-[13px] font-semibold tabular-nums">
              <span className="text-muted-foreground">Path progress</span>
              <span className="text-primary">{clampedPct}%</span>
            </div>
            <div
              role="progressbar"
              aria-valuenow={clampedPct}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={`${step.courseTitle} progress`}
              className="h-2 w-full overflow-hidden rounded-full bg-secondary"
            >
              <div
                className="forge-bar-fill h-full w-full rounded-full bg-primary"
                style={{ '--bar-scale': clampedPct / 100 } as React.CSSProperties}
              />
            </div>
          </div>

          {/* Golden primary CTA from endpoint 1.1 */}
          <div className="flex flex-wrap items-center gap-4 pt-0.5">
            <Link
              ref={ctaRef}
              to={step.continueUrl}
              className="forge-press inline-flex w-full sm:w-auto min-h-11 items-center justify-center gap-2 rounded-xl gradient-golden px-5 py-2.5 text-sm font-bold text-reward-foreground shadow-sm transition-transform duration-150 hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              {step.ctaLabel} <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link
              to="/courses"
              className="inline-flex min-h-11 items-center text-sm font-semibold text-primary hover:underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md"
            >
              All learning paths
            </Link>
          </div>

          {/* Airy 3-track pulse strip (Learn / Build / Practice) */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-3 border-t border-border/60">
            <Link
              to={step.continueUrl}
              className="flex min-h-12 items-center gap-2.5 rounded-xl bg-background/80 border border-border/70 px-3 py-2 hover:border-primary/40 hover:bg-secondary/60 transition-colors"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-learn/20 text-reward-text">
                <BookOpen className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="block text-[13px] font-semibold text-foreground">Learn</span>
                <span className="block text-[13px] text-muted-foreground truncate tabular-nums">
                  {step.chapterNumber ? `Ch ${step.chapterNumber}` : 'Next lesson'}
                </span>
              </span>
            </Link>

            <Link
              to={activeBuild ? `/projects/${activeBuild.slug}` : '/projects'}
              className="flex min-h-12 items-center gap-2.5 rounded-xl bg-background/80 border border-border/70 px-3 py-2 hover:border-primary/40 hover:bg-secondary/60 transition-colors"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/12 text-primary">
                <Hammer className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="block text-[13px] font-semibold text-foreground">Build</span>
                <span className="block text-[13px] text-muted-foreground truncate tabular-nums">
                  {activeBuild ? `Stage ${activeBuild.stage}/${activeBuild.totalStages}` : 'Explore projects'}
                </span>
              </span>
            </Link>

            <Link
              to="/topics"
              className="flex min-h-12 items-center gap-2.5 rounded-xl bg-background/80 border border-border/70 px-3 py-2 hover:border-primary/40 hover:bg-secondary/60 transition-colors"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-practise/20 text-reward-text">
                <Code2 className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="block text-[13px] font-semibold text-foreground">Practice</span>
                <span className="block text-[13px] text-muted-foreground truncate tabular-nums">
                  {totalProblems > 0 ? `${solvedCount}/${totalProblems} solved` : 'Solve problems'}
                </span>
              </span>
            </Link>
          </div>
        </div>

        {/* Right: Readiness ring + Skills / Projects */}
        {career && (
          <div className="flex flex-row lg:flex-col items-center gap-5 border-t border-border/60 pt-4 lg:w-[216px] lg:shrink-0 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-6">
            <div className="shrink-0">
              <ProgressRing
                value={readiness}
                size={84}
                strokeWidth={7}
                label={`${readiness}%`}
                sublabel="Ready"
                className={ringToneClass}
              />
            </div>
            <dl className="flex-1 grid grid-cols-2 lg:grid-cols-1 gap-3 lg:w-full">
              <div className="lg:flex lg:items-baseline lg:justify-between">
                <dt className="text-[13px] text-muted-foreground">Skills</dt>
                <dd className="text-base font-bold text-foreground tabular-nums">
                  <AnimatedNumber value={career.skillsLearned} />
                </dd>
              </div>
              <div className="lg:flex lg:items-baseline lg:justify-between">
                <dt className="text-[13px] text-muted-foreground">Projects</dt>
                <dd className="text-base font-bold text-foreground tabular-nums">
                  <AnimatedNumber value={career.projectsBuilt} />
                </dd>
              </div>
            </dl>
          </div>
        )}
      </div>
    </section>
  );
}
