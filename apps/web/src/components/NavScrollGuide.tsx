import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { cn } from '@/lib/utils';

type GuideDir = 'up' | 'down' | null;

const INITIAL_SHOW_DELAY_MS = 450;
const SCROLL_SETTLE_DELAY_MS = 220;
const EDGE_HIGHLIGHT_MS = 1100;

/**
 * Wraps a scrollable navigation list (`overflow-y-auto hide-scrollbar`) with:
 * - Soft top/bottom fade masks when more items exist outside view.
 * - At most ONE subtle scroll guide (either Up or More/Down) revealed after a calm delay.
 */
export function NavScrollGuide({
  children,
  className,
  ariaLabel,
  compact = false,
}: {
  children: ReactNode;
  className?: string;
  ariaLabel: string;
  compact?: boolean;
}) {
  const navRef = useRef<HTMLElement>(null);
  const [canUp, setCanUp] = useState(false);
  const [canDown, setCanDown] = useState(false);
  const [preferredDir, setPreferredDir] = useState<'up' | 'down'>('down');
  const [guideVisible, setGuideVisible] = useState(false);
  const [atEdge, setAtEdge] = useState(false);
  const lastScrollTopRef = useRef(0);
  const hasScrolledRef = useRef(false);
  const guideVisibleRef = useRef(false);
  const revealTimerRef = useRef<number | null>(null);
  const edgeTimerRef = useRef<number | null>(null);

  const setGuideVisibleSafe = useCallback((v: boolean) => {
    guideVisibleRef.current = v;
    setGuideVisible(v);
  }, []);

  const clearEdgeTimer = useCallback(() => {
    if (edgeTimerRef.current !== null) {
      window.clearTimeout(edgeTimerRef.current);
      edgeTimerRef.current = null;
    }
  }, []);

  const clearRevealTimer = useCallback(() => {
    if (revealTimerRef.current !== null) {
      window.clearTimeout(revealTimerRef.current);
      revealTimerRef.current = null;
    }
  }, []);

  const triggerEdgeHighlight = useCallback(() => {
    clearEdgeTimer();
    setAtEdge(true);
    edgeTimerRef.current = window.setTimeout(() => {
      edgeTimerRef.current = null;
      setAtEdge(false);
    }, EDGE_HIGHLIGHT_MS);
  }, [clearEdgeTimer]);

  const scheduleReveal = useCallback(
    (delayMs: number) => {
      clearRevealTimer();
      revealTimerRef.current = window.setTimeout(() => {
        revealTimerRef.current = null;
        setGuideVisibleSafe(true);
      }, delayMs);
    },
    [clearRevealTimer, setGuideVisibleSafe]
  );

  const updateScrollState = useCallback(
    (fromScroll = false) => {
      const el = navRef.current;
      if (!el) return;
      const top = el.scrollTop;
      const prevTop = lastScrollTopRef.current;
      if (Math.abs(top - prevTop) > 1) {
        setPreferredDir(top > prevTop ? 'down' : 'up');
        lastScrollTopRef.current = top;
      }

      const up = top > 4;
      const down = top + el.clientHeight < el.scrollHeight - 4;
      setCanUp(up);
      setCanDown(down);

      if (!up && !down) {
        clearRevealTimer();
        clearEdgeTimer();
        setAtEdge(false);
        setGuideVisibleSafe(false);
        return;
      }

      if (fromScroll) {
        hasScrolledRef.current = true;
        if (!up || !down) {
          triggerEdgeHighlight();
        } else {
          clearEdgeTimer();
          setAtEdge(false);
        }
        setGuideVisibleSafe(false);
        scheduleReveal(SCROLL_SETTLE_DELAY_MS);
      } else if (!guideVisibleRef.current && revealTimerRef.current === null) {
        if (hasScrolledRef.current && (!up || !down)) {
          triggerEdgeHighlight();
        }
        scheduleReveal(INITIAL_SHOW_DELAY_MS);
      }
    },
    [clearEdgeTimer, clearRevealTimer, scheduleReveal, setGuideVisibleSafe, triggerEdgeHighlight]
  );

  useEffect(() => {
    const el = navRef.current;
    if (!el) return;
    lastScrollTopRef.current = el.scrollTop;
    updateScrollState(false);
    const onScroll = () => updateScrollState(true);
    const onResize = () => updateScrollState(false);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onResize) : null;
    ro?.observe(el);
    el.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize, { passive: true });
    return () => {
      clearRevealTimer();
      clearEdgeTimer();
      ro?.disconnect();
      el.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
    };
  }, [clearEdgeTimer, clearRevealTimer, updateScrollState]);

  // Show strictly ONE guide direction at any moment
  const activeGuide: GuideDir = !canUp && !canDown
    ? null
    : canDown && !canUp
      ? 'down'
      : canUp && !canDown
        ? 'up'
        : preferredDir;

  const scrollByDirection = (dir: 'up' | 'down') => {
    const el = navRef.current;
    if (!el) return;
    setGuideVisible(false);
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    el.scrollBy({
      top: dir === 'up' ? -180 : 180,
      behavior: reduced ? 'auto' : 'smooth',
    });
  };

  return (
    <div className="relative flex-1 min-h-0 flex flex-col">
      {canUp && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-7 z-10 bg-gradient-to-b from-background via-background/80 to-transparent"
        />
      )}

      <nav
        ref={navRef}
        aria-label={ariaLabel}
        className={cn('flex-1 min-h-0 overflow-y-auto hide-scrollbar', className)}
      >
        {children}
      </nav>

      {canDown && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-8 z-10 bg-gradient-to-t from-background via-background/80 to-transparent"
        />
      )}

      {/* Single delayed guide button (never shows Up and Down together) */}
      {activeGuide === 'up' && (
        <button
          type="button"
          onClick={() => scrollByDirection('up')}
          data-testid="nav-scroll-up-guide"
          aria-label="Scroll navigation up"
          className={cn(
            'absolute left-1/2 -translate-x-1/2 top-1.5 z-20 inline-flex items-center justify-center gap-1 rounded-full border shadow-sm transition-[opacity,background-color,color,border-color,box-shadow] duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            atEdge
              ? 'border-primary/60 bg-primary text-primary-foreground shadow-md hover:bg-primary/90 hover:text-primary-foreground'
              : 'border-border bg-white text-[#171A35] hover:bg-[#F3F5FA]',
            compact ? 'h-6 w-6 p-0' : 'h-6 px-2.5 text-[11px] font-semibold',
            guideVisible ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
          )}
        >
          <ChevronUp className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          {!compact && <span>Up</span>}
        </button>
      )}

      {activeGuide === 'down' && (
        <button
          type="button"
          onClick={() => scrollByDirection('down')}
          data-testid="nav-scroll-down-guide"
          aria-label="Scroll navigation down"
          className={cn(
            'absolute left-1/2 -translate-x-1/2 bottom-1.5 z-20 inline-flex items-center justify-center gap-1 rounded-full border shadow-sm transition-[opacity,background-color,color,border-color,box-shadow] duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            atEdge
              ? 'border-primary/60 bg-primary text-primary-foreground shadow-md hover:bg-primary/90 hover:text-primary-foreground'
              : 'border-border bg-white text-[#171A35] hover:bg-[#F3F5FA]',
            compact ? 'h-6 w-6 p-0' : 'h-6 px-2.5 text-[11px] font-semibold',
            guideVisible ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
          )}
        >
          {!compact && <span>More</span>}
          <ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
