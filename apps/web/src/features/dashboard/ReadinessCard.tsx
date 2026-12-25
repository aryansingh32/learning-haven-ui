import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ArrowRight, Target } from 'lucide-react';
import { cn } from '@/lib/utils';
import { scoreBarClass } from '@/lib/scoreTone';
import { api } from '@/services/api.svc';

export type ReadinessKey = 'practice' | 'assessments' | 'learning' | 'projects' | 'profile' | 'consistency';
export interface Readiness {
  score: number;
  level: 'Getting started' | 'Building up' | 'Interview-ready' | 'Placement-ready';
  parts: Array<{ key: ReadinessKey; label: string; weight: number; score: number; detail: string; next: { label: string; link: string } | null }>;
  weakTopics: string[];
  nextSteps: Array<{ label: string; link: string; gain: number }>;
  history: Array<{ day: string; score: number }>;
}

export const READINESS_KEY = ['my-readiness'];
export const fetchReadiness = (): Promise<Readiness> => api.get('/users/me/readiness');
export function useReadiness() {
  return useQuery({ queryKey: READINESS_KEY, queryFn: fetchReadiness, staleTime: 5 * 60_000, retry: false });
}


/** Tiny line of the weekly scores (last snapshot of each week). */
function Trend({ history }: { history: Readiness['history'] }) {
  const weekly = Object.values(history.reduce<Record<string, number>>((acc, h) => {
    const d = new Date(`${h.day}T00:00:00Z`);
    const monday = new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * 86_400_000).toISOString().slice(0, 10);
    acc[monday] = h.score;
    return acc;
  }, {}));
  if (weekly.length < 2) return null;
  const w = 120, h = 28;
  const pts = weekly.map((s, i) => `${(i / (weekly.length - 1)) * w},${h - (s / 100) * h}`).join(' ');
  const delta = weekly[weekly.length - 1] - weekly[0];
  return (
    <div className="flex items-center gap-2" aria-label={`Readiness over ${weekly.length} weeks: ${delta >= 0 ? 'up' : 'down'} ${Math.abs(delta)} points`}>
      <svg width={w} height={h} className="overflow-visible text-primary" aria-hidden><polyline points={pts} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" /></svg>
      <span className={cn('text-xs font-semibold', delta >= 0 ? 'text-success' : 'text-destructive')}>{delta >= 0 ? '+' : ''}{delta} in {weekly.length} weeks</span>
    </div>
  );
}

/**
 * Placement readiness from the server: one score, what it is made of, and the three
 * things that would raise it most. `compact` hides the per-part details.
 */
export function ReadinessCard({ compact = false }: { compact?: boolean }) {
  const { data, isError, refetch } = useReadiness();
  if (isError) {
    return (
      <section aria-label="Placement readiness" className="border-t border-border pt-6 space-y-2">
        <h2 className="font-display text-[22px] leading-[28px] font-semibold text-foreground">Placement readiness</h2>
        <p className="text-sm text-muted-foreground">Could not load your readiness score right now.</p>
        <button type="button" onClick={() => void refetch()} className="min-h-11 inline-flex items-center text-sm text-primary font-semibold hover:underline">Retry</button>
      </section>
    );
  }
  if (!data) return null;
  const parts = Array.isArray(data.parts) ? data.parts : [];
  const nextSteps = Array.isArray(data.nextSteps) ? data.nextSteps : [];
  const weakTopics = Array.isArray(data.weakTopics) ? data.weakTopics : [];
  const history = Array.isArray(data.history) ? data.history : [];
  return (
    <section aria-label="Placement readiness" className="space-y-5 border-t border-border pt-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-[22px] leading-[28px] font-semibold tracking-[-0.015em] text-foreground">
            Placement readiness
          </h2>
          <p className="text-sm font-semibold text-primary mt-0.5">{data.level}</p>
        </div>
        <div className="flex items-end gap-4">
          <p className="text-3xl font-bold text-foreground tabular-nums">
            {data.score}<span className="text-base font-normal text-muted-foreground">/100</span>
          </p>
          <Trend history={history} />
        </div>
      </div>
      <ul className="divide-y divide-border">
        {parts.map((p) => (
          <li key={p.key} className="py-3 space-y-1.5">
            <div className="flex justify-between text-sm">
              <span className="font-semibold text-foreground">{p.label} <span className="font-normal text-muted-foreground">· {Math.round(p.weight * 100)}%</span></span>
              <span className="font-semibold text-foreground tabular-nums">{p.score}</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-secondary" role="progressbar" aria-label={p.label} aria-valuenow={p.score} aria-valuemin={0} aria-valuemax={100}>
              <div className={cn('h-full rounded-full', scoreBarClass(p.score))} style={{ width: `${p.score}%` }} />
            </div>
            {!compact && <p className="text-sm text-muted-foreground">{p.detail}</p>}
          </li>
        ))}
      </ul>
      {nextSteps.length > 0 && (
        <div className="space-y-2 pt-2">
          <p className="text-sm font-semibold text-foreground">Raise it next</p>
          <ul className="divide-y divide-border">
            {nextSteps.map((s) => (
              <li key={s.label}>
                <Link to={s.link} className="flex min-h-11 items-center justify-between gap-3 py-2.5 text-sm hover:text-primary transition-colors">
                  <span className="text-foreground">{s.label}</span>
                  <span className="inline-flex items-center gap-1 font-semibold text-success-text tabular-nums shrink-0">up to +{s.gain}<ArrowRight className="h-3.5 w-3.5" aria-hidden="true" /></span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
      {weakTopics.length > 0 && (
        <p className="text-sm text-muted-foreground">
          Topics to work on: <span className="text-foreground font-semibold">{weakTopics.join(', ')}</span>
        </p>
      )}
    </section>
  );
}
