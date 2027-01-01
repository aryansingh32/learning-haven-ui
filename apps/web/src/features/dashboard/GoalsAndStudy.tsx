import { useId, useState, type CSSProperties } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Target, Clock, Pencil } from 'lucide-react';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { MOTION_DURATION, MOTION_EASE } from '@/lib/motion';
import { fetchInsights, saveGoals, minutesLabel, INSIGHTS_KEY, type Insights } from './insights.service';

/** Goals (weekly problems, daily minutes) and a 14-day study-time chart with the daily goal line. */
export function GoalsAndStudy() {
  const headingId = useId();
  const { data, isError, refetch } = useQuery({ queryKey: INSIGHTS_KEY, queryFn: fetchInsights, staleTime: 60_000, retry: false });
  const [editing, setEditing] = useState(false);
  if (isError) {
    return (
      <section aria-labelledby={headingId} className="space-y-3 border-t border-border pt-6">
        <h2 id={headingId} className="font-display text-[22px] leading-[28px] font-semibold tracking-[-0.015em] text-foreground flex items-center gap-2">
          <Target className="w-5 h-5 text-muted-foreground" aria-hidden="true" /> Goals and study time
        </h2>
        <p className="text-sm text-muted-foreground">Could not load your goals right now.</p>
        <button type="button" onClick={() => void refetch()} className="min-h-11 inline-flex items-center text-sm text-primary font-semibold hover:underline">Retry</button>
      </section>
    );
  }
  if (!data) return null;
  const { goals, study } = data;
  const weekPct = goals.weekly_problems ? Math.min(100, Math.round((goals.solved_this_week / goals.weekly_problems) * 100)) : null;
  const todayPct = study.goal_minutes ? Math.min(100, Math.round((study.today_minutes / study.goal_minutes) * 100)) : null;

  return (
    <section aria-labelledby={headingId} className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border pb-3">
        <div className="min-w-0">
          <h2 id={headingId} className="font-display text-[20px] leading-[26px] sm:text-[22px] sm:leading-[28px] font-semibold tracking-[-0.015em] text-foreground">
            Goals and study time
          </h2>
          {goals.learning_goal && <p className="text-sm text-muted-foreground mt-0.5 max-w-[65ch]">“{goals.learning_goal}”</p>}
        </div>
        <button
          type="button"
          onClick={() => setEditing(true)}
          className="forge-press inline-flex min-h-11 shrink-0 items-center gap-1.5 text-sm font-semibold text-primary hover:underline underline-offset-4"
        >
          <Pencil className="w-4 h-4" aria-hidden="true" /> {goals.weekly_problems || goals.daily_minutes ? 'Edit goals' : 'Set goals'}
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-border">
        <GoalTile
          label="This week"
          value={goals.weekly_problems ? `${goals.solved_this_week}/${goals.weekly_problems}` : `${goals.solved_this_week}`}
          hint={goals.weekly_problems ? (goals.solved_this_week >= goals.weekly_problems ? 'Goal hit' : `${goals.weekly_problems - goals.solved_this_week} left`) : 'No goal'}
          pct={weekPct}
          className="pr-3 sm:pr-5"
        />
        <GoalTile
          label="Today"
          value={minutesLabel(study.today_minutes)}
          hint={study.goal_minutes ? `of ${minutesLabel(study.goal_minutes)}` : 'No goal'}
          pct={todayPct}
          className="px-3 sm:px-5"
        />
        <GoalTile
          label="Goal days"
          value={study.goal_minutes ? `${study.goal_days_met}/${study.week_days_so_far}` : '—'}
          hint={`${minutesLabel(study.week_minutes)} wk`}
          pct={study.goal_minutes ? Math.round((study.goal_days_met / Math.max(1, study.week_days_so_far)) * 100) : null}
          className="pl-3 sm:pl-5"
        />
      </div>

      <StudyChart study={study} />
      {editing && <GoalsDialog insights={data} onClose={() => setEditing(false)} />}
    </section>
  );
}

function GoalTile({ label, value, hint, pct, className = '' }: { label: string; value: string; hint: string; pct: number | null; className?: string }) {
  return (
    <div className={`min-w-0 ${className}`}>
      <p className="text-[13px] leading-4 text-muted-foreground">{label}</p>
      <p className="text-lg sm:text-xl font-bold text-foreground tabular-nums mt-1 leading-tight">{value}</p>
      {pct !== null && (
        <div className="h-1.5 bg-secondary rounded-full overflow-hidden mt-2" role="progressbar" aria-label={label} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
          <div
            className="forge-bar-fill h-full w-full rounded-full bg-primary motion-reduce:animate-none motion-reduce:transition-none"
            style={{ '--bar-scale': Math.max(0, Math.min(100, pct)) / 100 } as CSSProperties}
          />
        </div>
      )}
      <p className="text-[13px] leading-4 text-muted-foreground mt-1.5 tabular-nums">{hint}</p>
    </div>
  );
}

function StudyChart({ study }: { study: Insights['study'] }) {
  const reduce = useReducedMotion();
  if (!study.days?.length) {
    return (
      <p className="border-t border-border pt-4 text-sm text-muted-foreground">
        No study time logged yet. Finish a chapter or practice problem to start your chart.
      </p>
    );
  }
  const max = Math.max(study.goal_minutes ?? 0, ...study.days.map((d) => d.minutes), 10);
  const goalTop = study.goal_minutes ? 100 - (study.goal_minutes / max) * 100 : null;
  const day = (iso: string) => new Date(`${iso}T00:00:00`);
  return (
    <figure className="pt-2">
      <figcaption className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <span className="text-sm font-semibold text-foreground flex items-center gap-1.5"><Clock className="w-4 h-4 text-muted-foreground" aria-hidden="true" /> Study time, last 14 days</span>
        {study.goal_minutes && <span className="text-[13px] text-muted-foreground flex items-center gap-1.5"><span className="w-4 border-t border-dashed border-muted-foreground" aria-hidden="true" /> Daily goal</span>}
      </figcaption>
      <div className="relative h-24" aria-hidden="true">
        {goalTop !== null && <div className="absolute inset-x-0 border-t border-dashed border-muted-foreground/70" style={{ top: `${goalTop}%` }} />}
        <div className="absolute inset-0 flex items-end gap-1.5">
          {study.days.map((d, i) => {
            const pct = d.minutes > 0 ? Math.max(4, (d.minutes / max) * 100) : 3;
            return (
              <div key={d.date} className="flex-1 max-w-10 h-full flex items-end" title={`${day(d.date).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}: ${minutesLabel(d.minutes)}`}>
                <motion.div
                  initial={reduce ? false : { scaleY: 0 }}
                  animate={{ scaleY: 1 }}
                  transition={{ duration: MOTION_DURATION.overlay, delay: reduce ? 0 : Math.min(i * 0.014, 0.16), ease: MOTION_EASE.out }}
                  className={d.minutes > 0 ? 'w-full origin-bottom rounded-t-sm bg-primary' : 'w-full origin-bottom rounded-t-sm bg-secondary'}
                  style={{ height: d.minutes > 0 ? `${pct}%` : '3px' }}
                />
              </div>
            );
          })}
        </div>
      </div>
      <div className="flex justify-between text-[13px] text-muted-foreground mt-2" aria-hidden="true">
        <span>{day(study.days[0].date).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</span>
        <span>Today</span>
      </div>
      <table className="sr-only">
        <caption>Minutes studied per day</caption>
        <tbody>{study.days.map((d) => <tr key={d.date}><th scope="row">{d.date}</th><td>{d.minutes}</td></tr>)}</tbody>
      </table>
    </figure>
  );
}

function GoalsDialog({ insights, onClose }: { insights: Insights; onClose: () => void }) {
  const qc = useQueryClient();
  const [daily, setDaily] = useState(String(insights.goals.daily_minutes ?? ''));
  const [weekly, setWeekly] = useState(String(insights.goals.weekly_problems ?? ''));
  const [goal, setGoal] = useState(insights.goals.learning_goal ?? '');
  const save = useMutation({
    mutationFn: () => saveGoals({
      daily_minutes: daily.trim() ? Number(daily) : null,
      weekly_problems: weekly.trim() ? Number(weekly) : null,
      learning_goal: goal.trim() ? goal.trim() : null,
    }),
    onSuccess: (next) => { qc.setQueryData(INSIGHTS_KEY, next); toast.success('Goals saved'); onClose(); },
    onError: (e: Error) => toast.error(e.message || 'Could not save your goals'),
  });
  const dailyOk = !daily.trim() || (Number.isInteger(Number(daily)) && Number(daily) >= 5 && Number(daily) <= 600);
  const weeklyOk = !weekly.trim() || (Number.isInteger(Number(weekly)) && Number(weekly) >= 1 && Number(weekly) <= 100);

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Your goals</DialogTitle>
          <DialogDescription>Small, steady targets work best. Leave a box empty for no goal.</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (dailyOk && weeklyOk) save.mutate(); }}>
          <div className="space-y-1.5">
            <Label htmlFor="goal-weekly">Problems to solve each week</Label>
            <Input id="goal-weekly" inputMode="numeric" value={weekly} onChange={(e) => setWeekly(e.target.value)} aria-invalid={!weeklyOk} placeholder="e.g. 10" />
            {!weeklyOk && <p className="text-xs text-destructive">Between 1 and 100.</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="goal-daily">Minutes to study each day</Label>
            <Input id="goal-daily" inputMode="numeric" value={daily} onChange={(e) => setDaily(e.target.value)} aria-invalid={!dailyOk} placeholder="e.g. 45" />
            {!dailyOk && <p className="text-xs text-destructive">Between 5 and 600 minutes.</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="goal-text">What you're working towards</Label>
            <Input id="goal-text" maxLength={200} value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="e.g. Crack product-company placements" />
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={!dailyOk || !weeklyOk || save.isPending}>{save.isPending ? 'Saving…' : 'Save goals'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
