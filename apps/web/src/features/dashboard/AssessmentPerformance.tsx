import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { BarChart3 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { scoreBarClass, scoreTextClass } from '@/lib/scoreTone';
import { useCampusMe, useMyAssignments } from '@/hooks/useCampus';
import { assignmentStatus } from '@/features/campus/assignmentStatus';
import { fetchInsights, ago, INSIGHTS_KEY } from './insights.service';

interface Row { key: string; source: string; title: string; percent: number; at: string; link: string | null }

/** Recent scored assessments in one place: college tests (released results), test series and course mock tests. */
export function AssessmentPerformance() {
  const { data, isError, refetch } = useQuery({ queryKey: INSIGHTS_KEY, queryFn: fetchInsights, staleTime: 60_000, retry: false });
  const { isStudent } = useCampusMe();
  const { data: college } = useMyAssignments(isStudent);

  if (isError) {
    return (
      <section aria-labelledby="perf-heading" className="rounded-2xl border border-border/75 bg-card p-4 sm:p-5 text-xs text-muted-foreground space-y-2">
        <h2 id="perf-heading" className="text-base font-display font-bold text-foreground flex items-center gap-2">
          <BarChart3 className="w-4 h-4 text-primary" aria-hidden /> Assessment performance
        </h2>
        <p>Could not load your assessment results.</p>
        <button type="button" onClick={() => void refetch()} className="text-primary font-semibold hover:underline">Retry</button>
      </section>
    );
  }

  const rows: Row[] = [
    ...(data?.assessments ?? []).map((a, i) => ({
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
    <section aria-labelledby="perf-heading" className="rounded-2xl border border-border/75 bg-card p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <h2 id="perf-heading" className="text-base sm:text-lg font-display font-bold text-foreground flex items-center gap-2">
          <BarChart3 className="w-4 h-4 text-primary" aria-hidden /> Assessment performance
        </h2>
        <p className="text-xs text-muted-foreground">Average <span className={cn('font-bold tabular-nums', scoreTextClass(avg))}>{avg}%</span> over last {rows.length}</p>
      </div>
      <ul className="space-y-2.5">
        {rows.map((r) => {
          const body = (
            <>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-foreground truncate">{r.title}</p>
                <p className="text-[11px] text-muted-foreground">{r.source} · {ago(r.at)}</p>
              </div>
              <div className="w-20 sm:w-32 h-2 bg-secondary rounded-full overflow-hidden shrink-0" aria-hidden>
                <div className={cn('h-full rounded-full', scoreBarClass(r.percent))} style={{ width: `${r.percent}%` }} />
              </div>
              <span className={cn('w-10 text-right text-sm font-bold tabular-nums shrink-0', scoreTextClass(r.percent))}>{r.percent}%</span>
            </>
          );
          return (
            <li key={r.key}>
              {r.link
                ? <Link to={r.link} className="flex items-center gap-3 rounded-lg -mx-2 px-2 py-1 hover:bg-secondary/40 transition-colors">{body}</Link>
                : <div className="flex items-center gap-3">{body}</div>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
