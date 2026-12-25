import { Link } from 'react-router-dom';
import { ArrowRight, Target } from 'lucide-react';
import { cn } from '@/lib/utils';
import { scoreBarClass, scoreTextClass } from '@/lib/scoreTone';
import type { Mission } from '@/lib/gamification';

type Props = {
  mission: Mission;
  className?: string;
};

/** Compact mission card: fits comfortably inside the top half of a 390px phone viewport. */
export function MissionHero({ mission, className }: Props) {
  const career = mission.career;

  return (
    <section
      aria-label="Current mission"
      className={cn(
        'relative overflow-hidden rounded-2xl border border-primary/25 bg-gradient-to-br from-card via-card to-primary/[0.04] p-4 sm:p-5 lg:p-6 shadow-sm',
        className
      )}
    >
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0 flex-1 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <h2 className="font-display text-xl font-bold tracking-tight text-foreground sm:text-2xl leading-tight">
              {mission.pathTitle}
            </h2>
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-reward/10 border border-reward/25 px-2.5 py-0.5 text-xs font-bold text-reward-text tabular-nums">
              <Target className="h-3.5 w-3.5" aria-hidden="true" />
              {mission.reward.label}
            </span>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-3 text-xs sm:text-sm">
              <span className="min-w-0 truncate text-muted-foreground">
                Next: <strong className="font-semibold text-foreground">{mission.nextTask}</strong>
              </span>
              <span className="shrink-0 font-bold text-primary tabular-nums">{mission.progress}%</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-secondary">
              <div
                className="h-full rounded-full bg-primary transition-[width] duration-300"
                style={{ width: `${mission.progress}%` }}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-0.5">
            <Link
              to={mission.continueUrl}
              className="inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-xl gradient-golden px-5 py-2.5 text-sm font-bold text-reward-foreground shadow-sm transition-transform duration-150 hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-reward focus-visible:ring-offset-2"
            >
              Continue Mission <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            {mission.currentStage && (
              <span className="text-xs text-muted-foreground truncate">
                Stage: <span className="font-medium text-foreground">{mission.currentStage}</span>
              </span>
            )}
          </div>
        </div>

        {career && (
          <div className="grid grid-cols-3 gap-2 border-t border-border/60 pt-3 lg:w-[270px] lg:shrink-0 lg:grid-cols-1 lg:gap-2.5 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-6">
            <div className="lg:flex lg:items-center lg:justify-between">
              <p className="text-[11px] text-muted-foreground">Skills</p>
              <p className="text-sm font-bold text-foreground tabular-nums">{career.skillsLearned}</p>
            </div>
            <div className="lg:flex lg:items-center lg:justify-between">
              <p className="text-[11px] text-muted-foreground">Projects</p>
              <p className="text-sm font-bold text-foreground tabular-nums">{career.projectsBuilt}</p>
            </div>
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-muted-foreground">Readiness</span>
                <span className={cn('text-sm font-bold tabular-nums', scoreTextClass(career.interviewReadiness))}>
                  {career.interviewReadiness}%
                </span>
              </div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-secondary">
                <div
                  className={cn('h-full rounded-full', scoreBarClass(career.interviewReadiness))}
                  style={{ width: `${career.interviewReadiness}%` }}
                />
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
