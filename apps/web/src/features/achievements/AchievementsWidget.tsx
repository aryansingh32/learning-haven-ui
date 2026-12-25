import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Flame, AlertCircle } from 'lucide-react';
import { fetchAchievements, ACHIEVEMENTS_KEY } from './achievements.service';
import { WeeklyMissions, useAnnounceMilestones } from './AchievementSections';

/** Dashboard: this week's missions (claimable here) and a single link to Achievements (no duplicate streak box). */
export function AchievementsWidget() {
  const { data, isError, refetch, isFetching } = useQuery({ queryKey: ACHIEVEMENTS_KEY, queryFn: fetchAchievements, staleTime: 30_000, retry: false });
  useAnnounceMilestones(data);
  if (isError && !data) {
    return (
      <section role="alert" aria-label="Achievements error" className="border-t border-border pt-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <AlertCircle className="w-4 h-4 text-destructive shrink-0" aria-hidden="true" />
          <p className="text-sm text-foreground">Could not load missions right now.</p>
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
  const earned = data.collections.reduce((s, c) => s + c.earned, 0);
  const total = data.collections.reduce((s, c) => s + c.total, 0);
  return (
    <div className="space-y-3">
      <WeeklyMissions data={data} compact />
      <Link to="/profile?tab=achievements" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-primary hover:underline underline-offset-4">
        <Flame className="w-4 h-4 text-reward-text shrink-0" aria-hidden="true" />
        <span className="tabular-nums">View all badges ({earned}/{total})</span>
        <ArrowRight className="w-4 h-4" aria-hidden="true" />
      </Link>
    </div>
  );
}
