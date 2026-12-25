import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';

type PlayStoreShelfProps = {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  railClassName?: string;
  ariaLabel?: string;
};

/**
 * Play Store–inspired horizontal snap-scroll shelf with crisp desktop chevron controls.
 * - Zero scrollbar clutter; native touch/trackpad momentum scroll on mobile and desktop.
 * - Left/right arrows disable cleanly at scroll boundaries and scroll one card-viewport smoothly.
 */
export function PlayStoreShelf({
  title,
  subtitle,
  action,
  children,
  className,
  railClassName,
  ariaLabel,
}: PlayStoreShelfProps) {
  const railRef = useRef<HTMLDivElement>(null);
  const [canPrev, setCanPrev] = useState(false);
  const [canNext, setCanNext] = useState(false);

  const syncScrollState = useCallback(() => {
    const el = railRef.current;
    if (!el) return;
    setCanPrev(el.scrollLeft > 4);
    setCanNext(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, []);

  useEffect(() => {
    syncScrollState();
    const el = railRef.current;
    if (!el) return;
    const ro = new ResizeObserver(syncScrollState);
    ro.observe(el);
    window.addEventListener('resize', syncScrollState, { passive: true });
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', syncScrollState);
    };
  }, [syncScrollState, children]);

  const scrollByDir = (dir: -1 | 1) => {
    const el = railRef.current;
    if (!el) return;
    const step = Math.max(260, Math.round(el.clientWidth * 0.8));
    el.scrollBy({ left: dir * step, behavior: 'smooth' });
  };

  return (
    <section aria-label={ariaLabel || title} className={cn('space-y-3', className)}>
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-display text-[22px] leading-[28px] font-semibold tracking-[-0.015em] text-foreground">
            {title}
          </h2>
          {subtitle && (
            <p className="text-sm text-muted-foreground mt-0.5">{subtitle}</p>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {action}
          {(canPrev || canNext) && (
            <div className="hidden sm:flex items-center gap-1">
              <button
                type="button"
                aria-label={`Scroll ${title} left`}
                disabled={!canPrev}
                onClick={() => scrollByDir(-1)}
                className="forge-press inline-flex h-11 w-11 items-center justify-center rounded-full border border-border bg-card text-foreground transition-colors hover:bg-secondary disabled:opacity-35 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label={`Scroll ${title} right`}
                disabled={!canNext}
                onClick={() => scrollByDir(1)}
                className="forge-press inline-flex h-11 w-11 items-center justify-center rounded-full border border-border bg-card text-foreground transition-colors hover:bg-secondary disabled:opacity-35 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="relative">
        <div
          ref={railRef}
          onScroll={syncScrollState}
          className={cn(
            'hide-scrollbar flex gap-3.5 overflow-x-auto snap-x snap-mandatory pb-2 pt-0.5 -mx-1 px-1',
            railClassName,
          )}
        >
          {children}
        </div>
      </div>
    </section>
  );
}
