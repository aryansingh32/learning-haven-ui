import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { STAGE_ACCENT, type StageTone } from './PageHeader';

export interface SectionCardProps {
  title?: string;
  description?: string;
  tone?: StageTone;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  padding?: 'none' | 'sm' | 'md' | 'lg';
  variant?: 'open' | 'highlight';
}

const PAD_CLASS = {
  none: '',
  sm: 'p-4',
  md: 'p-5',
  lg: 'p-6',
};

/**
 * Open section by default (no card border or shadow — space, heading, and hairline
 * dividers carry hierarchy). Pass `variant="highlight"` only for a screen's single
 * focal block.
 */
export function SectionCard({
  title,
  description,
  tone = 'neutral',
  actions,
  children,
  className,
  padding = 'none',
  variant = 'open',
}: SectionCardProps) {
  const accent = STAGE_ACCENT[tone];
  const isHighlight = variant === 'highlight';
  return (
    <section
      className={cn(
        isHighlight
          ? cn('rounded-2xl border bg-card', tone === 'neutral' ? 'border-border' : accent.border, PAD_CLASS[padding === 'none' ? 'lg' : padding])
          : cn('space-y-4', PAD_CLASS[padding]),
        className
      )}
    >
      {(title || actions) && (
        <div className={cn('flex flex-wrap items-baseline justify-between gap-3', !isHighlight && 'border-b border-border pb-3')}>
          <div className="min-w-0">
            {title && (
              <h2 className="flex items-center gap-2 font-display text-[22px] leading-[28px] font-semibold tracking-[-0.015em] text-foreground">
                {tone !== 'neutral' && (
                  <span aria-hidden="true" className={cn('h-2 w-2 shrink-0 rounded-full', accent.dot)} />
                )}
                <span>{title}</span>
              </h2>
            )}
            {description && <p className="mt-1 font-sans text-sm leading-5 font-normal text-muted-foreground max-w-[68ch]">{description}</p>}
          </div>
          {actions && <div className="shrink-0">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}
