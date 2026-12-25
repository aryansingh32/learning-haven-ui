import { Link } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import { Check, ChevronRight, Sparkles } from 'lucide-react';
import { cn } from '@/lib/utils';
import { FADE_UP_PROPS, MOTION_DURATION, MOTION_EASE } from '@/lib/motion';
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
  const reduce = useReducedMotion();
  return (
    <section className={cn('space-y-3', className)}>
      <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-border pb-3">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h2 className="font-display text-[22px] leading-[28px] font-semibold tracking-[-0.015em] text-foreground">
            Today&apos;s quests
          </h2>
          <span className="text-sm text-muted-foreground tabular-nums">
            {data.completedCount} of {data.totalCount} done
          </span>
        </div>
        <span className={cn('text-sm font-semibold tabular-nums', data.allComplete ? 'text-success-text' : 'text-reward-text')}>
          +{data.bonusXp} XP bonus
        </span>
      </div>

      <ul className="divide-y divide-border">
        {data.quests.map((quest) => {
          const content = (
            <>
              <span
                className={cn(
                  'flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors duration-150',
                  quest.completed
                    ? 'border-success bg-success text-success-foreground animate-forge-pop motion-reduce:animate-none'
                    : 'border-input bg-transparent'
                )}
                aria-hidden="true"
              >
                {quest.completed && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
              </span>
              <span
                className={cn(
                  'flex-1 text-base leading-6 min-w-0',
                  quest.completed ? 'text-muted-foreground line-through font-normal' : 'text-foreground font-semibold'
                )}
              >
                {quest.label}
              </span>
              <span className="text-sm font-semibold text-reward-text tabular-nums shrink-0">+{quest.xp} XP</span>
              {!quest.completed && (
                <ChevronRight className="h-4 w-4 shrink-0 text-primary transition-transform duration-150 ease-out [@media(hover:hover)_and_(pointer:fine)]:group-hover:translate-x-0.5 motion-reduce:transition-none" aria-hidden="true" />
              )}
            </>
          );

          return (
            <li key={quest.key}>
              {quest.completed ? (
                <div className="flex min-h-11 items-center gap-3 py-3">
                  {content}
                </div>
              ) : (
                <Link
                  to={questHref(quest.key, quest.label)}
                  className="forge-press group flex min-h-12 items-center gap-3 py-3 transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md motion-reduce:transition-none"
                >
                  {content}
                </Link>
              )}
            </li>
          );
        })}
      </ul>

      {data.allComplete && (
        <motion.p
          initial={reduce ? false : FADE_UP_PROPS.initial}
          animate={FADE_UP_PROPS.animate}
          transition={{ duration: MOTION_DURATION.ui, ease: MOTION_EASE.out }}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-success-text"
        >
          <Sparkles className="h-4 w-4" aria-hidden="true" />
          {data.rewardClaimed ? 'Daily bonus claimed.' : 'All quests complete — bonus XP awarded.'}
        </motion.p>
      )}
    </section>
  );
}
