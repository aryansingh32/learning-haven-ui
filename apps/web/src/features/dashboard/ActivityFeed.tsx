import { useId } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import { Activity, CheckCircle2, XCircle, BookOpen, Award, ClipboardCheck, AlertCircle } from 'lucide-react';
import { MOTION_DURATION, MOTION_EASE } from '@/lib/motion';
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
  const headingId = useId();
  const reduce = useReducedMotion();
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
    <section aria-labelledby={headingId} className="space-y-3">
      <h2 id={headingId} className="font-display text-[22px] leading-[28px] font-semibold tracking-[-0.015em] text-foreground border-b border-border pb-3">
        Recent activity
      </h2>
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing yet — solve a problem or finish a chapter and it shows up here.</p>
      ) : (
        <ol className="divide-y divide-border">
          {items.map((a, i) => {
            const { icon: Icon, verb, color } = ICON[a.kind] ?? {
              icon: Activity,
              verb: 'Activity',
              color: 'text-muted-foreground',
            };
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
              <motion.li
                key={`${a.kind}${a.at}${i}`}
                initial={reduce ? false : { opacity: 0, y: 5 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: MOTION_DURATION.ui, delay: reduce ? 0 : Math.min(i * 0.025, 0.12), ease: MOTION_EASE.out }}
              >
                {a.link ? <Link to={a.link} className="forge-press flex min-h-12 items-start gap-3 py-3 hover:text-primary transition-colors motion-reduce:transition-none">{text}</Link> : <div className="flex items-start gap-3 py-3">{text}</div>}
              </motion.li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
