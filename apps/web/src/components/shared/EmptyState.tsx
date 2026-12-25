import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface EmptyStateProps {
  icon: ReactNode;
  title: string;
  description: string;
  actionLabel?: string;
  actionTo?: string;
  onAction?: () => void;
  className?: string;
}

export function EmptyState({
  icon,
  title,
  description,
  actionLabel,
  actionTo,
  onAction,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center border-y border-border px-4 py-12 text-center space-y-4',
        className
      )}
    >
      <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-secondary text-foreground">
        {icon}
      </div>
      <div className="space-y-1.5 max-w-[52ch]">
        <h3 className="font-sans text-base leading-6 font-semibold text-foreground">{title}</h3>
        <p className="font-sans text-base leading-[26px] font-normal text-muted-foreground">{description}</p>
      </div>
      {actionLabel && actionTo && (
        <Link
          to={actionTo}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-ink px-6 py-2.5 text-sm font-semibold text-ink-foreground transition-[color,background-color,transform] duration-[120ms] ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-ink/90 active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {actionLabel} <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      )}
      {actionLabel && !actionTo && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-ink px-6 py-2.5 text-sm font-semibold text-ink-foreground transition-[color,background-color,transform] duration-[120ms] ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-ink/90 active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {actionLabel} <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
