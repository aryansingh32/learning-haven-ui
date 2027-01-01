import { Check, Lock } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface ProgressOrbNode {
  id: string;
  label: string;
  shortLabel?: string;
  status: 'completed' | 'active' | 'pending' | 'locked';
  disabled?: boolean;
}

interface ProgressOrbsRailProps {
  nodes: ProgressOrbNode[];
  onSelect?: (node: ProgressOrbNode, index: number) => void;
  ariaLabel?: string;
  className?: string;
}

/**
 * Connected horizontal progression bead strip adapted to Forge's "Calm Open Workshop"
 * editorial palette: gold fill on earned nodes, crisp blue ring on active node,
 * hairline connectors between steps, all touch targets >= 44px on mobile/desktop.
 */
export function ProgressOrbsRail({
  nodes,
  onSelect,
  ariaLabel = 'Progress steps',
  className,
}: ProgressOrbsRailProps) {
  if (!nodes.length) return null;

  return (
    <nav aria-label={ariaLabel} className={cn('flex forge-tab-scroller max-w-full items-center py-1', className)}>
      {nodes.map((node, idx) => {
        const isDone = node.status === 'completed';
        const isActive = node.status === 'active';
        const isLocked = node.status === 'locked' || node.disabled;
        const showTrackDone = idx > 0 && nodes[idx - 1].status === 'completed' && (isDone || isActive);

        return (
          <div key={node.id} className="flex items-center shrink-0">
            {idx > 0 && (
              <span
                aria-hidden="true"
                className={cn(
                  'h-[2px] w-2.5 sm:w-5 transition-colors duration-200',
                  showTrackDone ? 'bg-learn' : 'bg-border'
                )}
              />
            )}
            <button
              type="button"
              disabled={isLocked || !onSelect}
              onClick={() => onSelect?.(node, idx)}
              aria-label={`${node.label}${isDone ? ' (completed)' : isActive ? ' (current)' : isLocked ? ' (locked)' : ''}`}
              aria-current={isActive ? 'step' : undefined}
              title={node.label}
              className={cn(
                'group relative inline-flex min-h-11 min-w-11 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                isLocked ? 'cursor-not-allowed' : onSelect ? 'cursor-pointer' : 'cursor-default'
              )}
            >
              <span
                className={cn(
                  'flex h-8 w-8 items-center justify-center rounded-full border text-[13px] font-semibold tabular-nums transition-transform duration-150',
                  isDone && 'border-learn bg-learn text-[#171A35]',
                  isActive && 'border-primary bg-primary text-primary-foreground ring-4 ring-primary/15 scale-105',
                  !isDone && !isActive && !isLocked && 'border-border bg-card text-foreground group-hover:border-primary',
                  isLocked && 'border-border/80 bg-secondary text-muted-foreground'
                )}
              >
                {isDone ? (
                  <Check className="h-4 w-4 stroke-[2.5]" aria-hidden="true" />
                ) : isLocked ? (
                  <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <span>{node.shortLabel ?? idx + 1}</span>
                )}
              </span>
            </button>
          </div>
        );
      })}
    </nav>
  );
}
