import type { CSSProperties } from 'react';
import { cn } from '@/lib/utils';
import { STAGE_ACCENT, type StageTone } from './PageHeader';

export interface ProgressBarProps {
  value: number;
  max?: number;
  label: string;
  tone?: StageTone | 'heat';
  height?: 'sm' | 'md';
  showPercent?: boolean;
  className?: string;
}

export function ProgressBar({
  value,
  max = 100,
  label,
  tone = 'test',
  height = 'sm',
  showPercent = false,
  className,
}: ProgressBarProps) {
  const safeMax = max > 0 ? max : 100;
  const pct = Math.max(0, Math.min(100, Math.round((value / safeMax) * 100)));
  const fillClass = tone === 'heat' ? 'forge-heat-rail' : STAGE_ACCENT[tone].bar;

  return (
    <div className={cn('flex items-center gap-2.5', className)}>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        className={cn(
          'flex-1 overflow-hidden rounded-full bg-secondary',
          height === 'md' ? 'h-2.5' : 'h-1.5'
        )}
      >
        <div
          className={cn('forge-bar-fill motion-reduce:animate-none motion-reduce:transition-none h-full w-full rounded-full', fillClass)}
          style={{ '--bar-scale': pct / 100 } as CSSProperties}
        />
      </div>
      {showPercent && (
        <span className="shrink-0 font-sans text-sm font-semibold tabular-nums text-foreground">{pct}%</span>
      )}
    </div>
  );
}
