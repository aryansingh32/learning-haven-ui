import { Link } from 'react-router-dom';
import { Check, ChevronRight, Sparkles } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { DailyQuests } from '@/lib/gamification';

type Props = {
  data: DailyQuests;
  className?: string;
};

function questHref(key: string, label: string): string {
  const haystack = `${key} ${label}`.toLowerCase();
  if (haystack.includes('problem') || haystack.includes('solve') || haystack.includes('practice') || haystack.includes('code')) {
    return '/topics';
  }
  if (haystack.includes('project') || haystack.includes('build') || haystack.includes('stage')) {
    return '/projects';
  }
  if (haystack.includes('test') || haystack.includes('mock') || haystack.includes('quiz')) {
    return '/test-series';
  }
  return '/courses';
}

export function DailyQuestsWidget({ data, className }: Props) {
  return (
    <section className={cn('rounded-2xl border border-border/75 bg-card p-4 sm:p-5', className)}>
      <div className="mb-3 flex items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-base sm:text-lg font-bold text-foreground">Today&apos;s quests</h2>
          <p className="text-xs text-muted-foreground tabular-nums">
            {data.completedCount}/{data.totalCount} complete
          </p>
        </div>
        <div
          className={cn(
            'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold tabular-nums',
            data.allComplete ? 'bg-reward/15 text-reward-text' : 'bg-secondary text-muted-foreground'
          )}
        >
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          +{data.bonusXp} XP
        </div>
      </div>

      <ul className="divide-y divide-border/50">
        {data.quests.map((quest) => {
          const content = (
            <>
              <div
                className={cn(
                  'flex h-5 w-5 shrink-0 items-center justify-center rounded-md border',
                  quest.completed
                    ? 'border-success bg-success text-success-foreground'
                    : 'border-border bg-secondary/50'
                )}
              >
                {quest.completed && <Check className="h-3 w-3" strokeWidth={3} aria-hidden="true" />}
              </div>
              <span
                className={cn(
                  'flex-1 text-sm font-medium min-w-0',
                  quest.completed ? 'text-muted-foreground line-through' : 'text-foreground'
                )}
              >
                {quest.label}
              </span>
              <span className="text-xs font-semibold text-reward-text tabular-nums shrink-0">+{quest.xp}</span>
              {!quest.completed && (
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              )}
            </>
          );

          return (
            <li key={quest.key}>
              {quest.completed ? (
                <div className="flex items-center gap-3 py-2.5">
                  {content}
                </div>
              ) : (
                <Link
                  to={questHref(quest.key, quest.label)}
                  className="flex items-center gap-3 py-2.5 -mx-2 px-2 rounded-lg transition-colors hover:bg-secondary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  {content}
                </Link>
              )}
            </li>
          );
        })}
      </ul>

      {data.allComplete && (
        <p className="mt-3 text-center text-xs font-semibold text-reward-text">
          {data.rewardClaimed ? 'Daily bonus claimed.' : 'All quests complete — bonus XP awarded.'}
        </p>
      )}
    </section>
  );
}
