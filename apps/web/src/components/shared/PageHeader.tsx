import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export type StageTone = 'learn' | 'practise' | 'build' | 'test' | 'career' | 'neutral';

export const STAGE_ACCENT: Record<StageTone, { dot: string; text: string; bgSoft: string; bar: string; border: string }> = {
  learn: {
    dot: 'bg-learn',
    text: 'text-reward-text',
    bgSoft: 'bg-learn/15',
    bar: 'bg-learn',
    border: 'border-learn/40',
  },
  practise: {
    dot: 'bg-practise',
    text: 'text-reward-text',
    bgSoft: 'bg-practise/15',
    bar: 'bg-practise',
    border: 'border-practise/40',
  },
  build: {
    dot: 'bg-build',
    text: 'text-build dark:text-career',
    bgSoft: 'bg-build/10 dark:bg-build/25',
    bar: 'bg-build',
    border: 'border-build/35',
  },
  test: {
    dot: 'bg-test',
    text: 'text-primary',
    bgSoft: 'bg-primary/10',
    bar: 'bg-primary',
    border: 'border-primary/30',
  },
  career: {
    dot: 'bg-career',
    text: 'text-primary',
    bgSoft: 'bg-career/25 dark:bg-career/15',
    bar: 'bg-career',
    border: 'border-career/50 dark:border-career/30',
  },
  neutral: {
    dot: 'bg-muted-foreground',
    text: 'text-muted-foreground',
    bgSoft: 'bg-secondary',
    bar: 'bg-primary',
    border: 'border-border',
  },
};

export interface PageHeaderProps {
  title: string;
  description?: string;
  tone?: StageTone;
  icon?: ReactNode;
  actions?: ReactNode;
  className?: string;
}

export function PageHeader({ title, description, tone = 'neutral', icon, actions, className }: PageHeaderProps) {
  const accent = STAGE_ACCENT[tone];
  return (
    <header className={cn('flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between', className)}>
      <div className="min-w-0 space-y-1.5">
        <div className="flex items-center gap-2.5">
          {icon ? (
            <span className={cn('forge-header-icon motion-reduce:animate-none flex h-8 w-8 shrink-0 items-center justify-center rounded-lg', accent.bgSoft)}>
              {icon}
            </span>
          ) : tone !== 'neutral' ? (
            <span aria-hidden="true" className={cn('forge-header-icon motion-reduce:animate-none h-2.5 w-2.5 shrink-0 rounded-full', accent.dot)} />
          ) : null}
          <h1 className="font-display text-[26px] leading-[32px] md:text-[32px] md:leading-[38px] font-bold tracking-[-0.02em] text-foreground text-balance">
            {title}
          </h1>
        </div>
        {description && (
          <p className="font-sans text-base leading-[26px] font-normal text-muted-foreground max-w-[70ch]">{description}</p>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-3 shrink-0">{actions}</div>}
    </header>
  );
}
