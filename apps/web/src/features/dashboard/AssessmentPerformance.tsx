import type { CSSProperties } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import { BarChart3 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { scoreBarClass, scoreTextClass } from '@/lib/scoreTone';
import { MOTION_DURATION, MOTION_EASE } from '@/lib/motion';
import { useCampusMe, useMyAssignments } from '@/hooks/useCampus';
import { assignmentStatus } from '@/features/campus/assignmentStatus';
import { fetchInsights, ago, INSIGHTS_KEY } from './insights.service';

interface Row { key: string; source: string; title: string; percent: number; at: string; link: string | null }

/** Recent scored assessments in one place: college tests (released results), test series and course mock tests. */
export function AssessmentPerformance() {
  const reduce = useReducedMotion();
  const { data, isError, refetch } = useQuery({ queryKey: INSIGHTS_KEY, queryFn: fetchInsights, staleTime: 60_000, retry: false });
  const { isStudent } = useCampusMe();
  const { data: college } = useMyAssignments(isStudent);

  if (isError) {
    return (
      <section aria-labelledby="perf-heading" className="space-y-2 border-t border-border pt-6">
        <h2 id="perf-heading" className="font-display text-[22px] leading-[28px] font-semibold tracking-[-0.015em] text-foreground flex items-center gap-2">
          <BarChart3 className="w-5 h-5 text-muted-foreground" aria-hidden="true" /> Assessment performance
        </h2>
        <p className="text-sm text-muted-foreground">Could not load your assessment results.</p>
        <button type="button" onClick={() => void refetch()} className="min-h-11 inline-flex items-center text-sm text-primary font-semibold hover:underline">Retry</button>
      </section>
    );
  }

  const rows: Row[] = [
    ...(Array.isArray(data?.assessments) ? data.assessments : []).map((a, i) => ({
      key: `f${i}`, source: a.kind === 'test_series' ? 'Test series' : 'Course test', title: a.title, percent: a.percent, at: a.at, link: a.link,
    })),
    ...(college ?? []).flatMap((a) => {
      const p = assignmentStatus(a).percent;
      return p === null ? [] : [{ key: `c${a.id}`, source: a.college, title: a.title, percent: p, at: a.closesAt, link: a.latestAttemptId ? `/college/attempts/${a.latestAttemptId}` : '/college' }];
    }),
  ].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 6);

  if (rows.length === 0) return null;
  const avg = Math.round(rows.reduce((s, r) => s + r.percent, 0) / rows.length);

  return (
    <section aria-labelledby="perf-heading" className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border pb-3">
        <h2 id="perf-heading" className="font-display text-[22px] leading-[28px] font-semibold tracking-[-0.015em] text-foreground">
          Assessments
        </h2>
        <p className="text-sm text-muted-foreground tabular-nums">
          Average <span className={cn('font-semibold', scoreTextClass(avg))}>{avg}%</span> over last {rows.length}
        </p>
      </div>
      <ul className="divide-y divide-border">
        {rows.map((r, i) => {
          const body = (
            <>
              <div className="min-w-0 flex-1">
                <p className="text-base leading-6 font-semibold text-foreground">{r.title}</p>
                <p className="text-sm text-muted-foreground">{r.source} · {ago(r.at)}</p>
              </div>
              <div className="hidden sm:block w-28 h-1.5 bg-secondary rounded-full overflow-hidden shrink-0" aria-hidden="true">
                <div
                  className={cn('forge-bar-fill h-full w-full rounded-full motion-reduce:animate-none motion-reduce:transition-none', scoreBarClass(r.percent))}
                  style={{ '--bar-scale': Math.max(0, Math.min(100, r.percent)) / 100 } as CSSProperties}
                />
              </div>
              <span className={cn('w-12 text-right text-sm font-semibold tabular-nums shrink-0', scoreTextClass(r.percent))}>{r.percent}%</span>
            </>
          );
          return (
            <motion.li
              key={r.key}
              initial={reduce ? false : { opacity: 0, y: 5 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: MOTION_DURATION.ui, delay: reduce ? 0 : Math.min(i * 0.025, 0.12), ease: MOTION_EASE.out }}
            >
              {r.link
                ? <Link to={r.link} className="forge-press flex min-h-12 items-center gap-4 py-3 hover:text-primary transition-colors motion-reduce:transition-none">{body}</Link>
                : <div className="flex items-center gap-4 py-3">{body}</div>}
            </motion.li>
          );
        })}
      </ul>
    </section>
  );
}
