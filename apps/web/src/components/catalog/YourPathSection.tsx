import { Link } from 'react-router-dom';
import { ArrowRight, BookOpen, Sparkles } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useNextStep } from '@/hooks/useNextStep';
import { Skeleton } from '@/components/ui/skeleton';
import { CourseCoverArt } from './CourseCoverArt';
import { useMagnetic } from '@/components/forge-motion/KineticControls';

export function YourPathSection({ reason }: { reason?: string }) {
  const { user } = useAuth();
  const nextStep = useNextStep();
  const ctaRef = useMagnetic<HTMLAnchorElement>(0.18, 5);

  if (!user) return null;

  if (nextStep.isLoading) {
    return <Skeleton className="h-44 w-full rounded-2xl" aria-label="Loading your next step" />;
  }

  const clampedPct = Math.max(0, Math.min(100, Math.round(nextStep.progressPercent || 0)));
  const contextLine =
    reason ||
    (nextStep.completedCount > 0 && nextStep.totalCount > 0
      ? `You've finished ${nextStep.completedCount} of ${nextStep.totalCount} chapters — keep your streak moving.`
      : 'Recommended starting point — Chapter 1 is free to try before unlocking the full path.');

  return (
    <section
      aria-label="Your next learning step"
      className="group relative overflow-hidden rounded-2xl border border-primary/25 bg-gradient-to-br from-card via-card to-learn/[0.08] flex flex-col sm:flex-row shadow-sm"
    >
      <div className="flex-1 min-w-0 p-5 sm:p-6 flex flex-col justify-between gap-4">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-reward/15 border border-reward/30 px-2.5 py-0.5 text-[13px] font-semibold text-reward-text">
              <BookOpen className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              {nextStep.courseTitle}
            </span>
            <span className="text-muted-foreground tabular-nums">{nextStep.subtitle}</span>
          </div>

          <h2 className="font-display text-[22px] leading-[28px] sm:text-[26px] sm:leading-[32px] font-bold tracking-[-0.02em] text-foreground text-balance max-w-[34ch]">
            {nextStep.title}
          </h2>

          <p className="inline-flex items-start gap-2 text-sm text-muted-foreground max-w-[60ch]">
            <Sparkles className="w-4 h-4 shrink-0 mt-0.5 text-primary" aria-hidden="true" />
            <span>{contextLine}</span>
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-4 pt-1">
          <div className="flex-1 max-w-sm space-y-1.5">
            <div className="flex items-center justify-between text-[13px] font-semibold tabular-nums">
              <span className="text-muted-foreground">Progress</span>
              <span className="text-reward-text">{clampedPct}%</span>
            </div>
            <div
              role="progressbar"
              aria-valuenow={clampedPct}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={`${nextStep.courseTitle} progress`}
              className="h-2 w-full overflow-hidden rounded-full bg-secondary"
            >
              <div
                className="forge-bar-fill h-full w-full rounded-full gradient-golden"
                style={{ '--bar-scale': clampedPct / 100 } as React.CSSProperties}
              />
            </div>
          </div>

          <Link
            ref={ctaRef}
            to={nextStep.continueUrl}
            className="forge-press inline-flex w-full sm:w-auto min-h-11 items-center justify-center gap-2 rounded-xl gradient-golden px-5 py-2.5 text-sm font-bold text-reward-foreground shadow-sm shrink-0 transition-transform duration-150 hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            {nextStep.ctaLabel} <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Link>
        </div>
      </div>

      <div className="hidden sm:block sm:w-52 lg:w-72 shrink-0 overflow-hidden border-l border-border/50">
        <div className="h-full w-full transition-transform duration-300 group-hover:scale-105">
          <CourseCoverArt id={nextStep.courseTitle} title={nextStep.courseTitle} />
        </div>
      </div>
    </section>
  );
}
