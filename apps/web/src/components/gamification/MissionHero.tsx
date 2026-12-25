import { Link } from 'react-router-dom';
import { ArrowRight, BookOpen, Code2, Flame, Hammer } from 'lucide-react';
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
 * Home's single focal surface — tight, calm, and zero nested cards on mobile.
 * - Mobile: fits greeting + primary action + 3-track strip + readiness cleanly above the fold.
 * - Desktop: spacious split layout with the readiness ring pinned right.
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

  const subtitleParts = [
    step.subtitle || 'Pick up right where you left off',
    step.totalCount > 0 ? `${step.completedCount}/${step.totalCount} done` : null,
  ].filter(Boolean);

  return (
    <section
      aria-label="Your learning command center"
      className={cn(
        'relative overflow-hidden rounded-2xl border border-primary/25 bg-gradient-to-br from-card via-card to-primary/[0.06] p-4 sm:p-6 shadow-sm',
        className
      )}
    >
      <div className="relative z-10 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        {/* Left: Momentum + primary next action */}
        <div className="min-w-0 flex-1 space-y-3.5 sm:space-y-4">
          {/* Top line: course name + compact Day streak pinned right (stays 1 line on 360px) */}
          <div className="flex items-center justify-between gap-2 min-w-0">
            <span className="inline-flex items-center gap-1.5 min-w-0 text-[13px] sm:text-sm font-semibold text-primary">
              <BookOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="truncate">{step.courseTitle}</span>
            </span>

            {streak > 0 && (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-learn/15 border border-learn/35 px-2.5 py-0.5 text-[13px] font-semibold text-reward-text tabular-nums leading-5">
                <Flame className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                Day {streak}
              </span>
            )}
          </div>

          {/* Primary chapter/lesson headline + compact metadata */}
          <div className="space-y-1">
            <h2 className="font-display text-[22px] leading-[28px] sm:text-[28px] sm:leading-[34px] font-bold tracking-[-0.02em] text-foreground text-balance max-w-[34ch]">
              {step.title}
            </h2>
            <p className="text-[13px] sm:text-sm text-muted-foreground tabular-nums">
              {subtitleParts.join(' · ')}
            </p>
          </div>

          {/* Crisp path progress bar */}
          <div className="max-w-lg space-y-1">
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
              className="h-1.5 sm:h-2 w-full overflow-hidden rounded-full bg-secondary"
            >
              <div
                className="forge-bar-fill h-full w-full rounded-full bg-primary"
                style={{ '--bar-scale': clampedPct / 100 } as React.CSSProperties}
              />
            </div>
          </div>

          {/* Single-row primary CTA + quiet secondary link (saves vertical dead space on 360px) */}
          <div className="flex items-center gap-3 pt-0.5">
            <Link
              ref={ctaRef}
              to={step.continueUrl}
              className="forge-press group inline-flex flex-1 sm:flex-none min-h-11 items-center justify-center gap-2 rounded-xl gradient-golden px-4 sm:px-5 py-2.5 text-sm font-bold text-reward-foreground shadow-sm transition-[transform,box-shadow] duration-150 ease-out [@media(hover:hover)_and_(pointer:fine)]:hover:-translate-y-0.5 [@media(hover:hover)_and_(pointer:fine)]:hover:shadow-md active:scale-[0.97] motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 whitespace-nowrap"
            >
              {step.ctaLabel}
              <ArrowRight className="h-4 w-4 shrink-0 transition-transform duration-150 ease-out [@media(hover:hover)_and_(pointer:fine)]:group-hover:translate-x-0.5 motion-reduce:transition-none" aria-hidden="true" />
            </Link>
            <Link
              to="/courses"
              className="inline-flex min-h-11 shrink-0 items-center px-1 text-[13px] sm:text-sm font-semibold text-primary hover:underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md whitespace-nowrap"
            >
              All paths
            </Link>
          </div>

          {/* Open hairline-divided 3-track strip (zero nested cards, razor-straight dividers) */}
          <div className="grid grid-cols-3 divide-x divide-border/70 border-t border-border/70 pt-3">
            <Link
              to={step.continueUrl}
              className="forge-press flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2.5 pr-2 sm:pr-4 hover:text-primary transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:rounded-md"
            >
              <span className="inline-flex h-7 w-7 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-lg bg-learn/20 text-reward-text">
                <BookOpen className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="block text-[13px] font-semibold text-foreground leading-tight">Learn</span>
                <span className="block text-[13px] text-muted-foreground truncate tabular-nums leading-tight mt-0.5">
                  {step.chapterNumber ? `Ch ${step.chapterNumber}` : 'Next'}
                </span>
              </span>
            </Link>

            <Link
              to={activeBuild ? `/projects/${activeBuild.slug}` : '/projects'}
              className="forge-press flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2.5 px-2.5 sm:px-4 hover:text-primary transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:rounded-md"
            >
              <span className="inline-flex h-7 w-7 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-lg bg-build/12 dark:bg-build/25 text-build dark:text-career">
                <Hammer className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="block text-[13px] font-semibold text-foreground leading-tight">Build</span>
                <span className="block text-[13px] text-muted-foreground truncate tabular-nums leading-tight mt-0.5">
                  {activeBuild ? `Stg ${activeBuild.stage}/${activeBuild.totalStages}` : 'Projects'}
                </span>
              </span>
            </Link>

            <Link
              to="/topics"
              className="forge-press flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2.5 pl-2.5 sm:pl-4 hover:text-primary transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:rounded-md"
            >
              <span className="inline-flex h-7 w-7 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-lg bg-practise/20 text-reward-text">
                <Code2 className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="block text-[13px] font-semibold text-foreground leading-tight">Practice</span>
                <span className="block text-[13px] text-muted-foreground truncate tabular-nums leading-tight mt-0.5">
                  {totalProblems > 0 ? `${solvedCount}/${totalProblems}` : 'Solve'}
                </span>
              </span>
            </Link>
          </div>
        </div>

        {/* Right: Readiness ring + Skills / Projects (compact inline row on mobile) */}
        {career && (
          <div className="flex flex-row lg:flex-col items-center gap-4 lg:gap-5 border-t border-border/70 pt-3 lg:w-[208px] lg:shrink-0 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-6">
            <div className="shrink-0 sm:hidden">
              <ProgressRing
                value={readiness}
                size={56}
                strokeWidth={5}
                label={`${readiness}%`}
                className={ringToneClass}
              />
            </div>
            <div className="hidden sm:block shrink-0">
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
