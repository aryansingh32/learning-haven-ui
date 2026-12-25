import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useApiQuery } from '@/hooks/useApi';
import { Skeleton } from '@/components/ui/skeleton';
import { MOTION_DURATION, MOTION_EASE } from '@/lib/motion';
import { cn } from '@/lib/utils';

type ActivityDay = {
  date: string;
  count: number;
  level?: number;
};

type RangeKey = '3m' | '6m' | '1y';

type Cell = {
  date: string;
  count: number;
  level: number;
  label: string;
  shortDate: string;
  isFuture: boolean;
  isToday: boolean;
  col: number;
  row: number;
};

const RANGE_OPTIONS: ReadonlyArray<{ id: RangeKey; label: string; weeks: number; windowLabel: string }> = [
  { id: '3m', label: '3M', weeks: 13, windowLabel: 'last 3 months' },
  { id: '6m', label: '6M', weeks: 26, windowLabel: 'last 6 months' },
  { id: '1y', label: '1Y', weeks: 53, windowLabel: 'last year' },
];

const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// Minimal GitHub-inspired contribution palette tuned for light & obsidian dark surfaces
// Empty cells remain subtly tinted in dark mode so grid structure stays legible.
const LEVEL_CLASSES = [
  'bg-[#EBEDF0] dark:bg-[#1B1F26] shadow-[inset_0_0_0_1px_rgba(27,31,36,0.06)] dark:shadow-[inset_0_0_0_1px_rgba(255,255,255,0.06)]',
  'bg-[#9BE9A8] dark:bg-[#0E4429] shadow-[inset_0_0_0_1px_rgba(27,31,36,0.06)] dark:shadow-[inset_0_0_0_1px_rgba(255,255,255,0.07)]',
  'bg-[#40C463] dark:bg-[#006D32] shadow-[inset_0_0_0_1px_rgba(27,31,36,0.06)] dark:shadow-[inset_0_0_0_1px_rgba(255,255,255,0.08)]',
  'bg-[#30A14E] dark:bg-[#26A641] shadow-[inset_0_0_0_1px_rgba(27,31,36,0.06)] dark:shadow-[inset_0_0_0_1px_rgba(255,255,255,0.10)]',
  'bg-[#216E39] dark:bg-[#39D353] shadow-[inset_0_0_0_1px_rgba(27,31,36,0.06)] dark:shadow-[inset_0_0_0_1px_rgba(255,255,255,0.14)]',
] as const;

function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function parseIsoLocal(iso: string): Date {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function levelForCount(count: number): number {
  if (count <= 0) return 0;
  if (count >= 5) return 4;
  if (count >= 3) return 3;
  if (count >= 2) return 2;
  return 1;
}

function formatShortDate(d: Date, includeYear = false): string {
  return d.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    ...(includeYear ? { year: 'numeric' } : {}),
  });
}

function initialRangeForViewport(): RangeKey {
  if (typeof window !== 'undefined' && window.innerWidth < 640) {
    return '3m';
  }
  return '1y';
}

/**
 * Minimal graph-only contribution heatmap.
 * - Mobile defaults to a rolling 13-week (3M) window so squircle cells stay large and tappable without forced horizontal scroll.
 * - Desktop defaults to the full 53-week (1Y) grid.
 * - Zero redundant stat cards or nested bordered boxes — pure graph, hover/tap inspection, and Less..More legend.
 */
export function StreakGraph({
  className,
}: {
  streak?: number;
  longestStreak?: number;
  className?: string;
}) {
  const [range, setRange] = useState<RangeKey>(initialRangeForViewport);
  const [hoveredCell, setHoveredCell] = useState<Cell | null>(null);
  const [selectedCell, setSelectedCell] = useState<Cell | null>(null);
  const activeCell = selectedCell ?? hoveredCell;
  const scrollRef = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();

  const { data, isLoading } = useApiQuery<ActivityDay[]>(
    ['heatmap-activity'],
    '/users/analytics/activity'
  );

  const activeRange = RANGE_OPTIONS.find((r) => r.id === range) ?? RANGE_OPTIONS[2];

  const grid = useMemo(() => {
    const byDate = new Map<string, number>();
    if (Array.isArray(data)) {
      for (const item of data) {
        if (item && typeof item === 'object' && typeof item.date === 'string') {
          const key = item.date.slice(0, 10);
          byDate.set(key, (byDate.get(key) || 0) + (Number(item.count) || 0));
        }
      }
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayIso = toIsoDate(today);

    const weeks = activeRange.weeks;
    const start = new Date(today);
    start.setDate(today.getDate() - (weeks * 7 - 1) - (6 - today.getDay()));

    const columns: Cell[][] = [];
    const monthByCol = new Map<number, string>();
    let totalCount = 0;

    for (let w = 0; w < weeks; w++) {
      const week: Cell[] = [];
      let firstOfMonth: number | null = null;

      for (let d = 0; d < 7; d++) {
        const cur = new Date(start);
        cur.setDate(start.getDate() + w * 7 + d);
        const iso = toIsoDate(cur);
        const isFuture = cur.getTime() > today.getTime();
        const isToday = iso === todayIso;
        const count = isFuture ? 0 : byDate.get(iso) || 0;

        if (cur.getDate() === 1) firstOfMonth = cur.getMonth();
        if (!isFuture && count > 0) totalCount += count;

        const countText =
          count === 0
            ? 'No problems solved'
            : `${count} ${count === 1 ? 'problem' : 'problems'} solved`;

        week.push({
          date: iso,
          count,
          level: levelForCount(count),
          label: `${countText} on ${formatShortDate(cur, true)}`,
          shortDate: formatShortDate(cur, true),
          isFuture,
          isToday,
          col: w,
          row: d,
        });
      }

      if (firstOfMonth !== null && !monthByCol.has(w - 1) && !monthByCol.has(w - 2)) {
        monthByCol.set(w, MONTH_NAMES[firstOfMonth]);
      }
      columns.push(week);
    }

    if (!monthByCol.has(0) && !monthByCol.has(1) && !monthByCol.has(2) && columns[0]?.[0]) {
      monthByCol.set(0, MONTH_NAMES[parseIsoLocal(columns[0][0].date).getMonth()]);
    }

    return { weeks, columns, monthByCol, totalCount };
  }, [data, activeRange.weeks]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el && el.scrollWidth > el.clientWidth) {
      el.scrollLeft = el.scrollWidth;
    }
  }, [isLoading, range, grid.weeks]);

  if (isLoading) {
    return (
      <section className={cn('space-y-3 border-t border-border pt-6', className)} aria-busy="true">
        <div className="flex items-center justify-between gap-2">
          <Skeleton className="h-5 w-48 rounded-md" />
          <Skeleton className="h-8 w-28 rounded-full" />
        </div>
        <Skeleton className="h-[132px] w-full rounded-xl" />
      </section>
    );
  }

  const tooltipAlign =
    activeCell && activeCell.col <= 4
      ? 'left-0 translate-x-0'
      : activeCell && activeCell.col >= grid.weeks - 5
        ? 'right-0 translate-x-0'
        : '-translate-x-1/2';

  const tooltipLeft =
    activeCell && activeCell.col > 4 && activeCell.col < grid.weeks - 5
      ? `${((activeCell.col + 0.5) / grid.weeks) * 100}%`
      : undefined;

  return (
    <motion.section
      aria-label="Activity graph"
      initial={reduce ? false : { opacity: 0.92, y: 10 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.2 }}
      transition={{ duration: MOTION_DURATION.overlay, ease: MOTION_EASE.out }}
      className={cn('border-t border-border pt-6 space-y-3.5', className)}
    >
      {/* Minimal header row: total count + timeframe pill toggle */}
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-display text-[17px] sm:text-[19px] leading-[24px] font-semibold tracking-[-0.015em] text-foreground tabular-nums min-w-0">
          {grid.totalCount.toLocaleString('en-IN')}{' '}
          <span className="font-sans text-sm sm:text-[15px] font-normal text-muted-foreground">
            solved · {activeRange.windowLabel}
          </span>
        </h2>

        <div
          role="radiogroup"
          aria-label="Activity timeframe"
          className="inline-flex items-center gap-0.5 rounded-full bg-secondary/70 p-0.5 shrink-0"
        >
          {RANGE_OPTIONS.map((opt) => {
            const selected = range === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => {
                  setRange(opt.id);
                  setHoveredCell(null);
                  setSelectedCell(null);
                }}
                className={cn(
                  'forge-press min-h-8 min-w-[36px] rounded-full px-2.5 text-[13px] font-semibold leading-none transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  selected
                    ? 'bg-card text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Pure squircle heatmap — zero inner box border, zero duplicate stat cards */}
      <div
        ref={scrollRef}
        className="overflow-x-auto hide-scrollbar -mx-1 px-1 py-1"
        onPointerLeave={() => setHoveredCell(null)}
      >
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={range}
            initial={reduce ? false : { opacity: 0.35 }}
            animate={{ opacity: 1 }}
            exit={reduce ? undefined : { opacity: 0.25, transition: { duration: 0.08 } }}
            transition={{ duration: MOTION_DURATION.ui, ease: MOTION_EASE.out }}
            className={cn(
              'relative pt-0 sm:pt-9',
              range === '1y'
                ? 'min-w-[680px] w-full'
                : range === '6m'
                  ? 'min-w-[420px] max-w-[740px] w-full'
                  : 'w-full max-w-[520px]'
            )}
          >
            {/* Desktop floating hover tooltip above month row */}
            <AnimatePresence>
              {activeCell && (
                <motion.div
                  key={activeCell.date}
                  role="tooltip"
                  initial={reduce ? false : { opacity: 0, y: 3, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={reduce ? undefined : { opacity: 0, y: 2, scale: 0.97, transition: { duration: 0.09 } }}
                  transition={{ duration: MOTION_DURATION.micro, ease: MOTION_EASE.out }}
                  style={{ left: tooltipLeft, transformOrigin: 'bottom center' }}
                  className={cn(
                    'pointer-events-none hidden sm:flex absolute top-0 z-20 flex-col items-center whitespace-nowrap rounded-lg bg-[#171A35] px-2.5 py-1 text-[12px] leading-tight text-white shadow-md dark:bg-[#EEF0F6] dark:text-[#101226]',
                    tooltipAlign
                  )}
                >
                  <span className="font-semibold tabular-nums">
                    {activeCell.count === 0
                      ? 'No problems solved'
                      : `${activeCell.count} ${activeCell.count === 1 ? 'problem' : 'problems'} solved`}
                  </span>
                  <span className="text-[11px] opacity-80">
                    {activeCell.shortDate}
                    {activeCell.isToday ? ' · Today' : ''}
                  </span>
                </motion.div>
              )}
            </AnimatePresence>

            <div className="grid grid-cols-[24px_minmax(0,1fr)] sm:grid-cols-[28px_minmax(0,1fr)] gap-x-1.5 sm:gap-x-2 items-end">
              <div aria-hidden="true" />
              <div
                className="grid gap-x-[3px] sm:gap-x-[4px] mb-1.5 text-[11px] font-medium text-muted-foreground leading-none"
                style={{ gridTemplateColumns: `repeat(${grid.weeks}, minmax(0, 1fr))` }}
              >
                {grid.columns.map((_, wi) => (
                  <span key={wi} className="overflow-visible whitespace-nowrap h-3 flex items-end">
                    {grid.monthByCol.get(wi) ?? ''}
                  </span>
                ))}
              </div>

              <div
                className="grid grid-rows-7 gap-y-[3px] sm:gap-y-[4px] text-[10px] font-medium text-muted-foreground leading-none self-stretch py-[1px]"
                aria-hidden="true"
              >
                {DAY_LABELS.map((d, di) => (
                  <span key={d} className="flex items-center">
                    {di === 1 || di === 3 || di === 5 ? (range === '3m' ? d[0] : d) : ''}
                  </span>
                ))}
              </div>

              <div
                role="grid"
                aria-label="Daily problem solving heatmap"
                className="grid gap-[3px] sm:gap-[4px] p-[2px]"
                style={{ gridTemplateColumns: `repeat(${grid.weeks}, minmax(0, 1fr))` }}
              >
                {grid.columns.map((week, wi) => (
                  <div key={wi} role="row" className="grid grid-rows-7 gap-[3px] sm:gap-[4px]">
                    {week.map((cell) => {
                      if (cell.isFuture) {
                        return (
                          <div
                            key={cell.date}
                            role="gridcell"
                            className="aspect-square w-full"
                            aria-hidden="true"
                          />
                        );
                      }
                      const isSelected = selectedCell?.date === cell.date;
                      const isActive = activeCell?.date === cell.date;
                      return (
                        <button
                          key={cell.date}
                          type="button"
                          role="gridcell"
                          title={cell.label}
                          aria-label={`${cell.label}${cell.isToday ? ', today' : ''}`}
                          aria-pressed={isSelected}
                          onPointerEnter={(e) => {
                            if (e.pointerType === 'mouse') setHoveredCell(cell);
                          }}
                          onFocus={() => setHoveredCell(cell)}
                          onBlur={() => setHoveredCell((cur) => (cur?.date === cell.date ? null : cur))}
                          onClick={() => setSelectedCell((cur) => (cur?.date === cell.date ? null : cell))}
                          className={cn(
                            'aspect-square w-full rounded-[3px] transition-transform duration-100 ease-out motion-reduce:transition-none [@media(hover:hover)_and_(pointer:fine)]:hover:scale-[1.16] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:scale-[1.16]',
                            LEVEL_CLASSES[cell.level],
                            cell.isToday && 'ring-1 ring-primary ring-offset-1 ring-offset-background',
                            (isSelected || isActive) && 'scale-[1.16] ring-2 ring-foreground/80 ring-offset-1 ring-offset-background z-10'
                          )}
                        />
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Minimal single-line footer: tap readout (mobile + desktop) & Less..More legend */}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-[13px] text-muted-foreground min-h-5">
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={activeCell ? activeCell.date : grid.totalCount === 0 ? 'empty' : 'hint'}
            initial={reduce ? false : { opacity: 0.4, y: 2 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduce ? undefined : { opacity: 0, y: -2, transition: { duration: 0.08 } }}
            transition={{ duration: MOTION_DURATION.micro, ease: MOTION_EASE.out }}
            className="min-w-0"
          >
            {activeCell ? (
              <span className="font-semibold text-foreground tabular-nums">
                {activeCell.label}
                {activeCell.isToday ? ' · Today' : ''}
              </span>
            ) : grid.totalCount === 0 ? (
              <>
                <Link to="/topics" className="font-semibold text-primary hover:underline underline-offset-2">
                  Solve a problem
                </Link>{' '}
                to light up your graph.
              </>
            ) : (
              'Tap any square to inspect · IST'
            )}
          </motion.span>
        </AnimatePresence>

        <div className="flex items-center gap-1 shrink-0 text-[12px]" aria-label="Activity intensity legend">
          <span className="mr-0.5">Less</span>
          {LEVEL_CLASSES.map((cls, i) => (
            <span key={i} className={cn('h-[11px] w-[11px] rounded-[3px]', cls)} aria-hidden="true" />
          ))}
          <span className="ml-0.5">More</span>
        </div>
      </div>
    </motion.section>
  );
}
