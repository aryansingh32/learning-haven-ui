import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { CalendarCheck2, CheckCircle2, ArrowRight, Flame } from 'lucide-react';
import { cn } from '@/lib/utils';
import { fetchDailyProblem } from './practice.service';

const DIFF: Record<string, string> = {
  easy: 'bg-success/15 text-success-text border border-success/25',
  medium: 'bg-learn/20 text-reward-text border border-learn/40',
  hard: 'bg-error/15 text-error border border-error/25',
};

/**
 * Practice's daily focus banner — keeps streak and next-milestone features
 * inside the airy gradient-tinted surface style from commit ce5e602 (endpoint 1.1).
 */
export function DailyProblemCard({ streak = 0, solved = 0, total = 0 }: { streak?: number; solved?: number; total?: number }) {
  const navigate = useNavigate();
  const { data } = useQuery({ queryKey: ['daily-problem'], queryFn: fetchDailyProblem, staleTime: 5 * 60_000, retry: false });
  const p = data?.problem;
  if (!p) return null;
  const done = data.solved_today || data.solved;
  const nextMilestone = total > 0
    ? [1, 3, 5, 10, 15, 25, 50, total].find((m) => m > solved && m <= total) ?? total
    : null;
  const toNext = nextMilestone && nextMilestone > solved ? nextMilestone - solved : 0;

  return (
    <section
      aria-label="Problem of the day"
      className="rounded-2xl border border-primary/25 bg-gradient-to-br from-card via-card to-primary/[0.05] p-5 flex flex-col sm:flex-row sm:items-center gap-4 shadow-sm"
    >
      <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/15 text-primary shrink-0">
        <CalendarCheck2 className="h-5 w-5" aria-hidden="true" />
      </div>
      <div className="flex-1 min-w-0 space-y-1.5">
        <p className="text-[13px] font-semibold text-muted-foreground flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <span>
            Problem of the day · {new Date(`${data.date}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}
          </span>
          {streak > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-learn/15 border border-learn/35 px-2 py-0.5 text-reward-text tabular-nums">
              <Flame className="h-3.5 w-3.5" aria-hidden="true" /> {streak}d streak
            </span>
          )}
          {toNext > 0 && nextMilestone && (
            <span className="text-primary font-semibold tabular-nums">
              {toNext} away from {nextMilestone} solved
            </span>
          )}
        </p>
        <h2 className="font-display text-[20px] leading-[26px] font-bold tracking-[-0.015em] text-foreground">
          {p.title}
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <span className={cn('text-[13px] leading-4 px-2.5 py-0.5 rounded-full font-semibold capitalize', DIFF[p.difficulty] || 'bg-secondary text-foreground')}>
            {p.difficulty}
          </span>
          <span className="text-[13px] text-muted-foreground">{p.topic}</span>
          {(p.companies ?? []).slice(0, 3).map((c) => (
            <span key={c} className="text-[13px] px-2 py-0.5 rounded-md bg-secondary text-foreground">
              {c}
            </span>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3 shrink-0">
        {done && (
          <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-success-text">
            <CheckCircle2 className="w-4 h-4" aria-hidden="true" /> {data.solved_today ? 'Solved today' : 'Solved before'}
          </span>
        )}
        <button
          type="button"
          onClick={() => navigate(`/problems/${p.slug}`)}
          className="forge-press inline-flex min-h-11 items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold gradient-golden text-reward-foreground shadow-sm transition-transform duration-150 hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          {done ? 'Practise again' : 'Solve it'} <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>
    </section>
  );
}
