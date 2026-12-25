import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Check, Lock, SearchX } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Skeleton } from '@/components/ui/skeleton';
import { findProblems } from './practice.service';

const DIFF: Record<string, string> = {
  easy: 'bg-success/15 text-success-text',
  medium: 'bg-learn/20 text-reward-text',
  hard: 'bg-error/15 text-error',
};

/** Problems matching a title search, company and difficulty — open hairline list. */
export function ProblemFinder({ search, company, difficulty }: { search: string; company: string; difficulty: string }) {
  const navigate = useNavigate();
  const filters = { search: search.trim() || undefined, company: company || undefined, difficulty: difficulty === 'all' ? undefined : difficulty };
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['problem-finder', filters],
    queryFn: () => findProblems(filters),
    placeholderData: (prev) => prev,
  });
  const list = data?.problems ?? [];
  const label = [filters.search && `“${filters.search}”`, filters.company, filters.difficulty].filter(Boolean).join(' · ');

  return (
    <section aria-label="Matching problems" className="space-y-3">
      <div className="flex items-baseline justify-between border-b border-border pb-2.5">
        <h2 className="font-display text-[22px] leading-[28px] font-semibold tracking-[-0.015em] text-foreground">
          Matching problems <span className="font-sans text-sm font-normal text-muted-foreground">· {label}</span>
        </h2>
        <span className="text-sm text-muted-foreground tabular-nums" aria-live="polite">
          {isLoading ? 'Loading…' : isError ? '—' : `${data?.pagination.total ?? 0} found`}
        </span>
      </div>
      {isLoading ? (
        <div className="space-y-2"><Skeleton className="h-12 w-full" /><Skeleton className="h-12 w-full" /></div>
      ) : isError ? (
        <div role="alert" className="py-4 flex flex-wrap items-center justify-between gap-3 text-sm text-error">
          <span>Could not search problems right now.</span>
          <button
            type="button"
            onClick={() => void refetch()}
            className="min-h-11 rounded-full border border-border px-4 text-sm font-semibold text-foreground hover:bg-secondary"
          >
            Retry
          </button>
        </div>
      ) : list.length === 0 ? (
        <div className="py-10 text-center space-y-2">
          <SearchX className="h-6 w-6 text-muted-foreground mx-auto" aria-hidden="true" />
          <p className="text-base text-muted-foreground">No problems match. Try a shorter search or another company.</p>
        </div>
      ) : (
        <ul className="divide-y divide-border">
          {list.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                onClick={() => navigate(`/problems/${p.slug}`)}
                className="w-full min-h-11 grid grid-cols-12 gap-3 py-3 items-center text-left hover:text-primary transition-colors"
              >
                <span className="col-span-1">
                  {p.status === 'solved'
                    ? <Check className="h-4 w-4 text-success-text" aria-label="Solved" />
                    : <span className="block h-4 w-4 rounded border-2 border-input" aria-hidden="true" />}
                </span>
                <span className="col-span-11 sm:col-span-6 min-w-0">
                  <span className="text-base leading-6 font-semibold text-foreground flex flex-wrap items-center gap-2">
                    <span>{p.title}</span>
                    {p.is_premium && <Lock className="h-3.5 w-3.5 text-muted-foreground shrink-0" aria-label="Forge Pro" />}
                  </span>
                  <span className="text-sm text-muted-foreground">{p.topic}</span>
                </span>
                <span className="hidden sm:flex col-span-3 flex-wrap gap-1.5">
                  {(p.companies ?? []).slice(0, 3).map((c) => (
                    <span key={c} className={cn('text-[13px] px-2 py-0.5 rounded-md', c === filters.company ? 'bg-primary/15 text-primary' : 'bg-secondary text-foreground')}>{c}</span>
                  ))}
                </span>
                <span className="hidden sm:block col-span-2 text-right">
                  <span className={cn('text-[13px] px-2.5 py-0.5 rounded-full font-semibold capitalize', DIFF[p.difficulty])}>{p.difficulty}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
