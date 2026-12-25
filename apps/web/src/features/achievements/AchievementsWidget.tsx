import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Flame, AlertCircle } from 'lucide-react';
import { fetchAchievements, ACHIEVEMENTS_KEY } from './achievements.service';
import { WeeklyMissions, useAnnounceMilestones } from './AchievementSections';

/** Dashboard: this week's missions (claimable here), the coding streak and a link to Achievements. */
export function AchievementsWidget() {
  const { data, isError, refetch, isFetching } = useQuery({ queryKey: ACHIEVEMENTS_KEY, queryFn: fetchAchievements, staleTime: 30_000, retry: false });
  useAnnounceMilestones(data);
  if (isError && !data) {
    return (
      <section role="alert" aria-label="Achievements error" className="card-glass rounded-2xl p-4 border border-destructive/30 bg-destructive/5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <AlertCircle className="w-4 h-4 text-destructive shrink-0" aria-hidden />
          <p className="text-xs text-foreground">Couldn&apos;t load missions and streak.</p>
        </div>
        <button
          type="button"
          onClick={() => refetch()}
          disabled={isFetching}
          className="px-3 py-1.5 rounded-lg border border-border bg-background text-xs font-medium text-foreground hover:bg-secondary disabled:opacity-50 shrink-0"
        >
          Retry
        </button>
      </section>
    );
  }
  if (!data) return null;
  const earned = data.collections.reduce((s, c) => s + c.earned, 0);
  const total = data.collections.reduce((s, c) => s + c.total, 0);
  return (
    <div className="space-y-3">
      <WeeklyMissions data={data} compact />
      <Link to="/achievements" className="card-glass rounded-2xl px-4 sm:px-5 py-3.5 sm:py-4 border border-border/40 flex flex-wrap items-center gap-x-3 gap-y-1.5 hover:bg-secondary/40 transition-colors">
        <Flame className="w-5 h-5 text-reward shrink-0" aria-hidden />
        <span className="flex-1 min-w-[160px] text-sm text-foreground">
          <strong className="tabular-nums">{data.coding_streak.current}</strong>-day coding streak · <span className="tabular-nums">{earned}/{total}</span> badges
        </span>
        <span className="text-xs font-semibold text-primary inline-flex items-center gap-1 shrink-0 ml-auto">Achievements <ArrowRight className="w-3.5 h-3.5" aria-hidden /></span>
      </Link>
    </div>
  );
}
