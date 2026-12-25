import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Activity, CheckCircle2, XCircle, BookOpen, Award, ClipboardCheck, AlertCircle } from 'lucide-react';
import { fetchInsights, ago, INSIGHTS_KEY, type Insights } from './insights.service';

const ICON: Record<Insights['activity'][number]['kind'], { icon: typeof Activity; verb: string; color: string }> = {
  solved: { icon: CheckCircle2, verb: 'Solved', color: 'text-success-text' },
  attempted: { icon: XCircle, verb: 'Tried', color: 'text-reward-text' },
  chapter: { icon: BookOpen, verb: 'Finished chapter', color: 'text-primary' },
  certificate: { icon: Award, verb: 'Earned certificate', color: 'text-reward-text' },
  test_series: { icon: ClipboardCheck, verb: 'Took', color: 'text-primary' },
  mock_test: { icon: ClipboardCheck, verb: 'Took the course test', color: 'text-primary' },
};

/** What you've done lately, newest first. */
export function ActivityFeed() {
  const { data, isError, refetch, isFetching } = useQuery({ queryKey: INSIGHTS_KEY, queryFn: fetchInsights, staleTime: 60_000, retry: false });
  if (isError && !data) {
    return (
      <section role="alert" aria-label="Recent activity error" className="border-t border-border pt-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <AlertCircle className="w-4 h-4 text-destructive shrink-0" aria-hidden="true" />
          <p className="text-sm text-foreground">Couldn&apos;t load recent activity.</p>
        </div>
        <button
          type="button"
          onClick={() => refetch()}
          disabled={isFetching}
          className="min-h-11 px-4 rounded-full border border-border text-sm font-semibold text-foreground hover:bg-secondary disabled:opacity-60 shrink-0"
        >
          Retry
        </button>
      </section>
    );
  }
  if (!data) return null;
  const items = Array.isArray(data?.activity) ? data.activity.slice(0, 8) : [];
  return (
    <section aria-labelledby="activity-heading" className="space-y-3">
      <h2 id="activity-heading" className="font-display text-[22px] leading-[28px] font-semibold tracking-[-0.015em] text-foreground border-b border-border pb-3">
        Recent activity
      </h2>
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing yet — solve a problem or finish a chapter and it shows up here.</p>
      ) : (
        <ol className="divide-y divide-border">
          {items.map((a, i) => {
            const { icon: Icon, verb, color } = ICON[a.kind];
            const text = (
              <>
                <Icon className={`w-4 h-4 mt-1 shrink-0 ${color}`} aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm leading-5 text-foreground"><span className="text-muted-foreground">{verb}</span> <span className="font-semibold">{a.title}</span></span>
                  <span className="block text-sm leading-5 text-muted-foreground">{[a.detail && a.kind !== 'certificate' ? a.detail : null, ago(a.at)].filter(Boolean).join(' · ')}</span>
                </span>
              </>
            );
            return (
              <li key={`${a.kind}${a.at}${i}`}>
                {a.link ? <Link to={a.link} className="flex min-h-11 items-start gap-3 py-3 hover:text-primary transition-colors">{text}</Link> : <div className="flex items-start gap-3 py-3">{text}</div>}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
