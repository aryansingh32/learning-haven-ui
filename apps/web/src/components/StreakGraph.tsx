import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, Flame, Trophy, Zap } from 'lucide-react';
import { useApiQuery } from '@/hooks/useApi';
import { Skeleton } from '@/components/ui/skeleton';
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
  inCurrentStreak: boolean;
  col: number;
  row: number;
};

const RANGE_OPTIONS: ReadonlyArray<{ id: RangeKey; label: string; weeks: number; daysLabel: string }> = [
  { id: '3m', label: '3M', weeks: 13, daysLabel: 'last 3 months' },
  { id: '6m', label: '6M', weeks: 26, daysLabel: 'last 6 months' },
  { id: '1y', label: '1Y', weeks: 53, daysLabel: 'last year' },
];

const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// Authentic GitHub contribution colors adapted for Forge light & obsidian dark themes
const LEVEL_CLASSES = [
  'bg-[#EBEDF0] dark:bg-[#1B1F26] shadow-[inset_0_0_0_1px_rgba(27,31,36,0.06)] dark:shadow-[inset_0_0_0_1px_rgba(255,255,255,0.04)]',
  'bg-[#9BE9A8] dark:bg-[#0E4429] shadow-[inset_0_0_0_1px_rgba(27,31,36,0.06)] dark:shadow-[inset_0_0_0_1px_rgba(255,255,255,0.05)]',
  'bg-[#40C463] dark:bg-[#006D32] shadow-[inset_0_0_0_1px_rgba(27,31,36,0.06)] dark:shadow-[inset_0_0_0_1px_rgba(255,255,255,0.06)]',
  'bg-[#30A14E] dark:bg-[#26A641] shadow-[inset_0_0_0_1px_rgba(27,31,36,0.06)] dark:shadow-[inset_0_0_0_1px_rgba(255,255,255,0.08)]',
  'bg-[#216E39] dark:bg-[#39D353] shadow-[inset_0_0_0_1px_rgba(27,31,36,0.06)] dark:shadow-[inset_0_0_0_1px_rgba(255,255,255,0.12)]',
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

export function StreakGraph({
  streak = 0,
  longestStreak,
  className,
}: {
  streak?: number;
  longestStreak?: number;
  className?: string;
}) {
  const [range, setRange] = useState<RangeKey>('1y');
  const [activeCell, setActiveCell] = useState<Cell | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const { data, isLoading } = useApiQuery<ActivityDay[]>(
    ['heatmap-activity'],
    '/users/analytics/activity'
  );

  const activeRange = RANGE_OPTIONS.find((r) => r.id === range) ?? RANGE_OPTIONS[2];

  const stats = useMemo(() => {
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
    const todayCount = byDate.get(todayIso) || 0;

    // Compute current & longest streak from the full activity map so switching 3M/6M/1Y stays accurate
    const activeDatesSet = new Set<string>();
    for (const [iso, count] of byDate.entries()) {
      if (count > 0) activeDatesSet.add(iso);
    }

    const currentStreakDates = new Set<string>();
    let computedCurrent = 0;
    const cursor = new Date(today);
    if (!activeDatesSet.has(toIsoDate(cursor))) {
      cursor.setDate(cursor.getDate() - 1);
    }
    while (activeDatesSet.has(toIsoDate(cursor))) {
      currentStreakDates.add(toIsoDate(cursor));
      computedCurrent += 1;
      cursor.setDate(cursor.getDate() - 1);
    }

    const sortedDates = [...activeDatesSet].sort();
    let computedLongest = 0;
    let run = 0;
    let prevTime: number | null = null;
    for (const iso of sortedDates) {
      const t = parseIsoLocal(iso).getTime();
      if (prevTime !== null && Math.round((t - prevTime) / 86_400_000) === 1) {
        run += 1;
      } else {
        run = 1;
      }
      if (run > computedLongest) computedLongest = run;
      prevTime = t;
    }

    const weeks = activeRange.weeks;
    // Align end of final column to Saturday so rows match Sun..Sat cleanly like GitHub.
    const start = new Date(today);
    start.setDate(today.getDate() - (weeks * 7 - 1) - (6 - today.getDay()));

    const columns: Cell[][] = [];
    const monthByCol = new Map<number, string>();
    let totalCount = 0;
    let activeDays = 0;
    let windowDays = 0;
    let bestDay: { count: number; shortDate: string } | null = null;

    for (let w = 0; w < weeks; w++) {
      const week: Cell[] = [];
      let firstOfMonthInWeek: number | null = null;

      for (let d = 0; d < 7; d++) {
        const cur = new Date(start);
        cur.setDate(start.getDate() + w * 7 + d);
        const iso = toIsoDate(cur);
        const isFuture = cur.getTime() > today.getTime();
        const isToday = iso === todayIso;
        const count = isFuture ? 0 : byDate.get(iso) || 0;

        if (cur.getDate() === 1) {
          firstOfMonthInWeek = cur.getMonth();
        }

        if (!isFuture) {
          windowDays += 1;
          if (count > 0) {
            totalCount += count;
            activeDays += 1;
            if (!bestDay || count >= bestDay.count) {
              bestDay = { count, shortDate: formatShortDate(cur) };
            }
          }
        }

        const countText = count === 0 ? 'No problems solved' : `${count} ${count === 1 ? 'problem' : 'problems'} solved`;
        week.push({
          date: iso,
          count,
          level: levelForCount(count),
          label: `${countText} on ${formatShortDate(cur, true)}`,
          shortDate: formatShortDate(cur, true),
          isFuture,
          isToday,
          inCurrentStreak: currentStreakDates.has(iso),
          col: w,
          row: d,
        });
      }

      if (firstOfMonthInWeek !== null) {
        // Avoid colliding with the previous month label on adjacent columns
        if (!monthByCol.has(w - 1) && !monthByCol.has(w - 2)) {
          monthByCol.set(w, MONTH_NAMES[firstOfMonthInWeek]);
        }
      }

      columns.push(week);
    }

    // Add initial month label on column 0 only if columns 1 and 2 don't start a new month
    if (!monthByCol.has(1) && !monthByCol.has(2) && columns[0]?.[0]) {
      monthByCol.set(0, MONTH_NAMES[parseIsoLocal(columns[0][0].date).getMonth()]);
    }

    const displayCurrent = streak > 0 ? streak : computedCurrent;
    const displayLongest = Math.max(longestStreak ?? 0, computedLongest, displayCurrent);
    const consistencyPct = windowDays > 0 ? Math.round((activeDays / windowDays) * 100) : 0;
    const rangeStartLabel = formatShortDate(start, true);
    const rangeEndLabel = formatShortDate(today, true);

    return {
      weeks,
      columns,
      monthByCol,
      totalCount,
      activeDays,
      windowDays,
      consistencyPct,
      bestDay,
      todayCount,
      displayCurrent,
      displayLongest,
      rangeStartLabel,
      rangeEndLabel,
    };
  }, [data, activeRange.weeks, streak, longestStreak]);

  // Auto-scroll narrow viewports to the latest week (right edge) so recent days are immediately visible
  useEffect(() => {
    const el = scrollRef.current;
    if (el && el.scrollWidth > el.clientWidth) {
      el.scrollLeft = el.scrollWidth;
    }
  }, [isLoading, range, stats.weeks]);

  if (isLoading) {
    return (
      <section className={cn('space-y-4 rounded-2xl border border-border bg-card p-5', className)} aria-busy="true">
        <div className="flex items-center justify-between gap-2">
          <Skeleton className="h-6 w-56 rounded-md" />
          <Skeleton className="h-8 w-36 rounded-full" />
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-2">
          <Skeleton className="h-12 w-full rounded-md" />
          <Skeleton className="h-12 w-full rounded-md" />
          <Skeleton className="h-12 w-full rounded-md" />
          <Skeleton className="h-12 w-full rounded-md" />
        </div>
        <Skeleton className="h-[148px] w-full rounded-xl" />
      </section>
    );
  }

  // Horizontal anchor alignment so the floating tooltip never clips outside left/right edges
  const tooltipAlign =
    activeCell && activeCell.col <= 4
      ? 'left-0 translate-x-0'
      : activeCell && activeCell.col >= stats.weeks - 5
        ? 'right-0 translate-x-0'
        : '-translate-x-1/2';

  const tooltipLeft =
    activeCell && activeCell.col > 4 && activeCell.col < stats.weeks - 5
      ? `${((activeCell.col + 0.5) / stats.weeks) * 100}%`
      : undefined;

  const isCurrentActiveToday = stats.todayCount > 0;
  const streakStatus =
    stats.displayCurrent === 0
      ? 'Solve 1 today to start'
      : isCurrentActiveToday
        ? 'Active today'
        : 'Code today to keep it';

  return (
    <section
      aria-label="Coding streak activity"
      className={cn('rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-5', className)}
    >
      {/* Header matching GitHub's "N contributions in the last year" + clean range toggle */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <h2 className="font-display text-[19px] sm:text-[21px] leading-[26px] font-bold tracking-[-0.015em] text-foreground tabular-nums">
            <span className="text-foreground">{stats.totalCount.toLocaleString('en-IN')}</span>{' '}
            {stats.totalCount === 1 ? 'problem' : 'problems'} solved in the {activeRange.daysLabel}
          </h2>
          <p className="text-[13px] text-muted-foreground tabular-nums">
            {stats.rangeStartLabel} – {stats.rangeEndLabel}
          </p>
        </div>

        <div
          role="radiogroup"
          aria-label="Activity timeframe"
          className="inline-flex items-center gap-0.5 rounded-full border border-border bg-secondary/50 p-0.5 shrink-0"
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
                  setActiveCell(null);
                }}
                className={cn(
                  'min-h-8 rounded-full px-3 text-[12px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  selected
                    ? 'bg-background text-foreground shadow-sm border border-border/70'
                    : 'text-muted-foreground hover:text-foreground border border-transparent'
                )}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Hairline-divided GitHub-inspired streak stats summary (zero nested cards) */}
      <dl className="grid grid-cols-2 lg:grid-cols-4 border-y border-border/80 py-3.5 gap-y-4 lg:divide-x lg:divide-border/80">
        <div className="min-w-0 pr-4">
          <dt className="flex items-center gap-1.5 text-[12px] font-semibold text-muted-foreground">
            <Flame className={cn('h-3.5 w-3.5', stats.displayCurrent > 0 ? 'text-practise' : 'text-muted-foreground')} aria-hidden="true" />
            Current streak
          </dt>
          <dd className="mt-1 flex items-baseline gap-1.5 font-display text-2xl font-bold text-foreground tabular-nums leading-none">
            {stats.displayCurrent}
            <span className="font-sans text-[13px] font-normal text-muted-foreground">
              {stats.displayCurrent === 1 ? 'day' : 'days'}
            </span>
          </dd>
          <p className="mt-1.5 inline-flex items-center gap-1.5 text-[12px] text-muted-foreground">
            <span
              aria-hidden="true"
              className={cn(
                'h-1.5 w-1.5 rounded-full shrink-0',
                isCurrentActiveToday
                  ? 'bg-[#26A641] dark:bg-[#39D353]'
                  : stats.displayCurrent > 0
                    ? 'bg-learn'
                    : 'bg-muted-foreground/50'
              )}
            />
            {streakStatus}
          </p>
        </div>

        <div className="min-w-0 lg:px-5">
          <dt className="flex items-center gap-1.5 text-[12px] font-semibold text-muted-foreground">
            <Trophy className="h-3.5 w-3.5 text-learn" aria-hidden="true" />
            Longest streak
          </dt>
          <dd className="mt-1 flex items-baseline gap-1.5 font-display text-2xl font-bold text-foreground tabular-nums leading-none">
            {stats.displayLongest}
            <span className="font-sans text-[13px] font-normal text-muted-foreground">
              {stats.displayLongest === 1 ? 'day' : 'days'}
            </span>
          </dd>
          <p className="mt-1.5 text-[12px] text-muted-foreground">
            {stats.displayLongest > 0 && stats.displayCurrent === stats.displayLongest
              ? 'Personal best active'
              : 'Best consecutive run'}
          </p>
        </div>

        <div className="min-w-0 pr-4 lg:px-5">
          <dt className="flex items-center gap-1.5 text-[12px] font-semibold text-muted-foreground">
            <CalendarDays className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            Active days
          </dt>
          <dd className="mt-1 flex items-baseline gap-1.5 font-display text-2xl font-bold text-foreground tabular-nums leading-none">
            {stats.activeDays}
            <span className="font-sans text-[13px] font-normal text-muted-foreground">
              / {stats.windowDays}
            </span>
          </dd>
          <p className="mt-1.5 text-[12px] text-muted-foreground tabular-nums">
            {stats.consistencyPct}% consistency
          </p>
        </div>

        <div className="min-w-0 lg:pl-5">
          <dt className="flex items-center gap-1.5 text-[12px] font-semibold text-muted-foreground">
            <Zap className="h-3.5 w-3.5 text-success-text" aria-hidden="true" />
            Best day
          </dt>
          <dd className="mt-1 flex items-baseline gap-1.5 font-display text-2xl font-bold text-foreground tabular-nums leading-none">
            {stats.bestDay ? stats.bestDay.count : '—'}
            {stats.bestDay && (
              <span className="font-sans text-[13px] font-normal text-muted-foreground">solved</span>
            )}
          </dd>
          <p className="mt-1.5 text-[12px] text-muted-foreground tabular-nums">
            {stats.bestDay ? stats.bestDay.shortDate : 'No solves yet'}
          </p>
        </div>
      </dl>

      {/* Contribution lattice container with crisp square geometry & equal X/Y gaps */}
      <div className="relative rounded-xl border border-border/70 bg-background/60 p-3 sm:p-4">
        <div
          ref={scrollRef}
          className="overflow-x-auto hide-scrollbar pt-1"
          onMouseLeave={() => setActiveCell(null)}
        >
          <div
            className={cn(
              'relative pt-0 sm:pt-10',
              range === '1y' ? 'min-w-[760px] w-full' : range === '6m' ? 'min-w-[440px] max-w-[720px] w-full' : 'min-w-[260px] max-w-[460px] w-full'
            )}
          >
            {/* Floating GitHub-style tooltip sitting cleanly above month labels with zero overlap */}
            {activeCell && (
              <div
                role="tooltip"
                className={cn(
                  'pointer-events-none hidden sm:flex absolute top-0 z-30 flex-col items-center whitespace-nowrap rounded-lg bg-[#171A35] px-2.5 py-1 text-[12px] leading-tight text-white shadow-lg dark:bg-[#EEF0F6] dark:text-[#101226]',
                  tooltipAlign
                )}
                style={{ left: tooltipLeft }}
              >
                <span className="font-semibold tabular-nums">
                  {activeCell.count === 0
                    ? 'No problems solved'
                    : `${activeCell.count} ${activeCell.count === 1 ? 'problem' : 'problems'} solved`}
                </span>
                <span className="text-[11px] opacity-80">
                  {activeCell.shortDate}
                  {activeCell.inCurrentStreak ? ' · Current streak' : ''}
                  {activeCell.isToday ? ' · Today' : ''}
                </span>
              </div>
            )}

            <div className="grid grid-cols-[28px_minmax(0,1fr)] gap-x-2 items-end">
              {/* Empty corner over day labels */}
              <div aria-hidden="true" />
              {/* Month labels aligned via the EXACT same column grid */}
              <div
                className="grid gap-x-[3px] sm:gap-x-[4px] mb-1.5 text-[11px] font-medium text-muted-foreground leading-none"
                style={{ gridTemplateColumns: `repeat(${stats.weeks}, minmax(0, 1fr))` }}
              >
                {stats.columns.map((_, wi) => (
                  <span key={wi} className="overflow-visible whitespace-nowrap h-3.5 flex items-end">
                    {stats.monthByCol.get(wi) ?? ''}
                  </span>
                ))}
              </div>

              {/* Day labels (Mon, Wed, Fri matching GitHub) */}
              <div
                className="grid grid-rows-7 gap-y-[3px] sm:gap-y-[4px] text-[10px] font-medium text-muted-foreground leading-none self-stretch py-[1px]"
                aria-hidden="true"
              >
                {DAY_LABELS.map((d, di) => (
                  <span key={d} className="flex items-center">
                    {di === 1 || di === 3 || di === 5 ? d : ''}
                  </span>
                ))}
              </div>

              {/* Square contribution grid: equal horizontal & vertical gaps, zero stretched columns */}
              <div
                role="grid"
                aria-label="Daily problem solving heatmap"
                className="grid gap-[3px] sm:gap-[4px]"
                style={{ gridTemplateColumns: `repeat(${stats.weeks}, minmax(0, 1fr))` }}
              >
                {stats.columns.map((week, wi) => (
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
                      const isSelected = activeCell?.date === cell.date;
                      return (
                        <button
                          key={cell.date}
                          type="button"
                          role="gridcell"
                          title={cell.label}
                          aria-label={`${cell.label}${cell.inCurrentStreak ? ', part of current streak' : ''}${cell.isToday ? ', today' : ''}`}
                          onMouseEnter={() => setActiveCell(cell)}
                          onFocus={() => setActiveCell(cell)}
                          onClick={() => setActiveCell((cur) => (cur?.date === cell.date ? null : cell))}
                          className={cn(
                            'aspect-square w-full rounded-[3px] transition-transform duration-100 hover:scale-[1.18] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:scale-[1.18]',
                            LEVEL_CLASSES[cell.level],
                            cell.isToday && 'ring-1 ring-primary ring-offset-1 ring-offset-background',
                            isSelected && 'scale-[1.18] ring-2 ring-foreground/70 ring-offset-1 ring-offset-background z-10'
                          )}
                        />
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Footer row: readable tap readout / empty guidance + GitHub Less..More legend */}
        <div className="mt-3 pt-2.5 border-t border-border/60 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-[12px] text-muted-foreground">
          <span className="min-h-4">
            {activeCell ? (
              <span className="font-semibold text-foreground">
                {activeCell.label}
                {activeCell.inCurrentStreak ? ' · Current streak' : ''}
                {activeCell.isToday ? ' · Today' : ''}
              </span>
            ) : stats.totalCount === 0 ? (
              <>
                Solve your first problem in{' '}
                <Link to="/topics" className="font-semibold text-primary hover:underline underline-offset-2">
                  Practice
                </Link>{' '}
                to light up your graph.
              </>
            ) : (
              '1+ problem solved per day (IST) keeps your streak alive.'
            )}
          </span>

          <div className="flex items-center gap-1 shrink-0" aria-label="Activity intensity legend">
            <span className="mr-0.5">Less</span>
            {LEVEL_CLASSES.map((cls, i) => (
              <span key={i} className={cn('h-[11px] w-[11px] rounded-[2px]', cls)} aria-hidden="true" />
            ))}
            <span className="ml-0.5">More</span>
          </div>
        </div>
      </div>
    </section>
  );
}
