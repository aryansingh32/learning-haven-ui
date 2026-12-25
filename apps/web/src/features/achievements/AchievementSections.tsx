import { useEffect, useId, useState, type CSSProperties } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Award, BookOpen, Check, Clock, Code2, Flame, Lock, EyeOff } from 'lucide-react';
import { toast } from 'sonner';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { useApiQuery } from '@/hooks/useApi';
import { MOTION_DURATION, MOTION_EASE, SCALE_IN_PROPS } from '@/lib/motion';
import { cn } from '@/lib/utils';
import {
  claimMission, fetchLeaderboard, setLeaderboardHidden, weekLabel, missionUnit, leaderboardKey, ACHIEVEMENTS_KEY,
  type Achievements, type Mission,
} from './achievements.service';

function BadgeGlyph({ metric, className }: { metric?: string; className?: string }) {
  if (metric === 'solved') return <Code2 className={className} aria-hidden="true" />;
  if (metric === 'chapters') return <BookOpen className={className} aria-hidden="true" />;
  if (metric === 'coding_streak') return <Flame className={className} aria-hidden="true" />;
  return <Award className={className} aria-hidden="true" />;
}

const announced = new Set<string>();
export function useAnnounceMilestones(data: Achievements | undefined) {
  const qc = useQueryClient();
  useEffect(() => {
    const fresh = (data?.new_milestones ?? []).filter((m) => !announced.has(m.id));
    if (fresh.length === 0) return;
    fresh.forEach((m) => announced.add(m.id));
    qc.invalidateQueries({ queryKey: ['user-identity'] });
    toast.success(fresh.length === 1 ? `Milestone reached: ${fresh[0].name}` : `${fresh.length} milestones reached`, {
      description: `${fresh.map((m) => m.name).join(', ')} · +${fresh.reduce((s, m) => s + m.xp, 0)} XP`,
    });
  }, [data, qc]);
}

function Bar({ pct, label, className }: { pct: number; label: string; className?: string }) {
  return (
    <div className="h-1.5 bg-secondary rounded-full overflow-hidden" role="progressbar" aria-label={label} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
      <div
        className={cn('forge-bar-fill h-full w-full rounded-full bg-primary', className)}
        style={{ '--bar-scale': Math.max(0, Math.min(100, pct)) / 100 } as CSSProperties}
      />
    </div>
  );
}

// ─── Weekly missions ────────────────────────────────────────────────────────

export function WeeklyMissions({ data, compact = false }: { data: Achievements; compact?: boolean }) {
  const headingId = useId();
  const qc = useQueryClient();
  const claim = useMutation({
    mutationFn: claimMission,
    onSuccess: (r) => {
      qc.setQueryData(ACHIEVEMENTS_KEY, r.achievements);
      qc.invalidateQueries({ queryKey: ['user-identity'] });
      qc.invalidateQueries({ queryKey: ['leaderboard'] });
      if (r.result === 'capped') toast.message('Reward saved', { description: "You've reached today's XP limit — this XP is added tomorrow." });
      else toast.success('Mission reward claimed');
    },
    onError: (e: Error) => toast.error(e.message || 'Could not claim this mission'),
  });
  const missions = Array.isArray(data?.missions) ? data.missions : [];
  const done = missions.filter((m) => m.state === 'paid' || m.state === 'pending').length;

  return (
    <section aria-labelledby={headingId} className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border pb-3">
        <div className="min-w-0">
          <h2 id={headingId} className="font-display text-[22px] leading-[28px] font-semibold tracking-[-0.015em] text-foreground">
            Weekly missions
          </h2>
          {data?.week && (
            <p className="text-sm text-muted-foreground mt-0.5 tabular-nums">
              {weekLabel(data.week.start, data.week.end)} · {data.week.days_left === 1 ? 'last day' : `${data.week.days_left} days left`} · {done}/{missions.length} claimed
            </p>
          )}
        </div>
      </div>
      {!data.rewards_enabled && (
        <p className="text-sm text-muted-foreground">Rewards are being switched on. Your progress is counted already.</p>
      )}
      <ul className="divide-y divide-border">
        {missions.map((m) => (
          <MissionRow
            key={m.key}
            m={m}
            compact={compact}
            disabled={!data.rewards_enabled || claim.isPending}
            onClaim={() => claim.mutate(m.key)}
            busy={claim.isPending && claim.variables === m.key}
          />
        ))}
      </ul>
      {!compact && data?.xp_today && (
        <p className="text-sm text-muted-foreground tabular-nums">
          Missions reset every Monday (India time). Reward XP today: {data.xp_today.paid} of {data.xp_today.cap}
          {data.xp_today.pending > 0 && ` · ${data.xp_today.pending} XP waiting for tomorrow`}.
        </p>
      )}
    </section>
  );
}

function MissionRow({ m, compact, disabled, busy, onClaim }: { m: Mission; compact: boolean; disabled: boolean; busy: boolean; onClaim: () => void }) {
  const pct = Math.round((m.progress / m.target) * 100);
  const reduce = useReducedMotion();
  return (
    <li className="py-3.5 space-y-2">
      <div className="flex flex-wrap sm:flex-nowrap items-center gap-3">
        <div className="flex-1 min-w-0">
          <p className="text-base leading-6 font-semibold text-foreground">{m.label}</p>
          <p className="text-sm text-muted-foreground tabular-nums">{m.progress} / {m.target} {missionUnit(m)} · +{m.xp} XP</p>
        </div>
        <AnimatePresence mode="wait" initial={false}>
          {m.state === 'claimable' && (
            <motion.button
              key="claimable"
              type="button"
              initial={reduce ? false : SCALE_IN_PROPS.initial}
              animate={{ opacity: 1, scale: 1 }}
              exit={reduce ? undefined : SCALE_IN_PROPS.exit}
              transition={{ duration: reduce ? 0 : MOTION_DURATION.micro, ease: MOTION_EASE.out }}
              className="forge-press inline-flex min-h-11 shrink-0 items-center rounded-full bg-ink px-5 text-sm font-semibold text-ink-foreground hover:opacity-90 disabled:opacity-60"
              onClick={onClaim}
              disabled={disabled}
              aria-label={`Claim ${m.xp} XP for ${m.label}`}
            >
              {busy ? 'Claiming…' : `Claim +${m.xp} XP`}
            </motion.button>
          )}
          {m.state === 'paid' && (
            <motion.span
              key="paid"
              initial={reduce ? false : SCALE_IN_PROPS.initial}
              animate={{ opacity: 1, scale: 1 }}
              exit={reduce ? undefined : SCALE_IN_PROPS.exit}
              transition={{ duration: reduce ? 0 : MOTION_DURATION.micro, ease: MOTION_EASE.out }}
              className="shrink-0 inline-flex items-center gap-1.5 text-sm font-semibold text-success-text"
            >
              <Check className="w-4 h-4" aria-hidden="true" /> Claimed
            </motion.span>
          )}
          {m.state === 'pending' && (
            <motion.span
              key="pending"
              initial={reduce ? false : SCALE_IN_PROPS.initial}
              animate={{ opacity: 1, scale: 1 }}
              exit={reduce ? undefined : SCALE_IN_PROPS.exit}
              transition={{ duration: reduce ? 0 : MOTION_DURATION.micro, ease: MOTION_EASE.out }}
              className="shrink-0 inline-flex items-center gap-1.5 text-sm font-semibold text-reward-text"
            >
              <Clock className="w-4 h-4" aria-hidden="true" /> XP tomorrow
            </motion.span>
          )}
        </AnimatePresence>
      </div>
      {(!compact || m.state === 'locked') && (
        <Bar pct={pct} label={`${m.label} progress`} className={m.state === 'paid' ? 'bg-success' : 'bg-learn'} />
      )}
    </li>
  );
}

// ─── Coding streak ──────────────────────────────────────────────────────────

export function CodingStreakCard({ data }: { data: Achievements }) {
  const s = data?.coding_streak ?? { current: 0, longest: 0, today_done: false, last_day: null };
  const reduce = useReducedMotion();
  const { data: activity } = useApiQuery<Array<{ date: string; count: number }>>(
    ['heatmap-activity'],
    '/users/analytics/activity'
  );

  // Build the last 7 calendar days ending today for a crisp GitHub-style weekly rhythm strip
  const activeMap = new Map<string, number>();
  if (Array.isArray(activity)) {
    for (const row of activity) {
      if (row && typeof row.date === 'string') {
        const key = row.date.slice(0, 10);
        activeMap.set(key, (activeMap.get(key) || 0) + (Number(row.count) || 0));
      }
    }
  }
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const last7 = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(today);
    d.setDate(today.getDate() - (6 - i));
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const iso = `${y}-${m}-${day}`;
    const count = activeMap.get(iso) || (i === 6 && s.today_done ? 1 : 0);
    return {
      iso,
      short: d.toLocaleDateString('en-IN', { weekday: 'narrow' }),
      label: `${count} solved on ${d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}`,
      active: count > 0,
      isToday: i === 6,
    };
  });

  const hint = s.current === 0
    ? 'Solve a problem today to start a coding streak.'
    : s.today_done ? 'You coded today. Come back tomorrow to keep it going.' : 'Solve a problem today to keep your streak.';
  return (
    <section aria-labelledby="coding-streak-heading" className="space-y-4">
      <h2 id="coding-streak-heading" className="font-display text-[22px] leading-[28px] font-semibold tracking-[-0.015em] text-foreground border-b border-border pb-3">
        Coding streak
      </h2>
      <dl className="grid grid-cols-2 divide-x divide-border">
        <div className="pr-4">
          <dt className="text-sm text-muted-foreground">Current</dt>
          <dd className="text-2xl font-bold text-foreground tabular-nums mt-0.5">
            {s.current} <span className="text-sm font-normal text-muted-foreground">{s.current === 1 ? 'day' : 'days'}</span>
          </dd>
        </div>
        <div className="pl-4">
          <dt className="text-sm text-muted-foreground">Longest</dt>
          <dd className="text-2xl font-bold text-foreground tabular-nums mt-0.5">
            {s.longest} <span className="text-sm font-normal text-muted-foreground">{s.longest === 1 ? 'day' : 'days'}</span>
          </dd>
        </div>
      </dl>

      {/* Last 7 days mini activity dots */}
      <div className="space-y-1.5" aria-label="Last 7 days activity">
        <p className="text-[12px] font-semibold text-muted-foreground">Last 7 days</p>
        <div className="grid grid-cols-7 gap-1.5">
          {last7.map((d) => (
            <div key={d.iso} className="flex flex-col items-center gap-1" title={d.label}>
              <span
                aria-label={d.label}
                className={cn(
                  'h-7 w-7 rounded-lg flex items-center justify-center transition-colors',
                  d.active
                    ? 'bg-[#26A641] dark:bg-[#2EA043] text-white'
                    : 'bg-[#EBEDF0] dark:bg-[#1B1F26] text-muted-foreground/70',
                  d.isToday && 'ring-1 ring-primary ring-offset-1 ring-offset-background'
                )}
              >
                {d.active && (
                  <motion.span
                    initial={reduce ? false : { opacity: 0, scale: 0.95 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ duration: reduce ? 0 : MOTION_DURATION.micro, ease: MOTION_EASE.out }}
                    className="inline-flex"
                  >
                    <Check className="h-3.5 w-3.5 stroke-[2.75]" aria-hidden="true" />
                  </motion.span>
                )}
              </span>
              <span className={cn('text-[11px] leading-none', d.isToday ? 'font-bold text-foreground' : 'text-muted-foreground')}>
                {d.short}
              </span>
            </div>
          ))}
        </div>
      </div>

      <p className="text-sm leading-5 text-muted-foreground">{hint} A day counts when you solve at least one problem (India time).</p>
    </section>
  );
}

// ─── Milestones ─────────────────────────────────────────────────────────────

export function Milestones({ data }: { data: Achievements }) {
  const reduce = useReducedMotion();
  return (
    <section aria-labelledby="milestones-heading" className="space-y-3">
      <div className="border-b border-border pb-3">
        <h2 id="milestones-heading" className="font-display text-[22px] leading-[28px] font-semibold tracking-[-0.015em] text-foreground">
          Milestones
        </h2>
        <p className="text-sm text-muted-foreground mt-0.5">Each milestone gives a badge and XP, once.</p>
      </div>
      <ul className="divide-y divide-border">
        {(Array.isArray(data?.milestones) ? data.milestones : []).map((m) => (
          <li key={m.id} className="flex items-start gap-3.5 py-4 min-w-0">
            <span className={cn(
              'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl',
              m.earned ? 'bg-learn text-learn-foreground' : 'bg-secondary text-foreground'
            )}>
              <BadgeGlyph metric={m.metric} className="h-4 w-4" />
            </span>
            <div className="flex-1 min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-base leading-6 font-semibold text-foreground">{m.badge.name}</p>
                <span className="shrink-0 text-sm font-semibold tabular-nums text-muted-foreground">
                  {m.earned
                    ? (m.reward === 'pending'
                        ? <span className="text-reward-text">XP tomorrow</span>
                        : (
                          <motion.span
                            initial={reduce ? false : { opacity: 0, scale: 0.95 }}
                            animate={{ opacity: 1, scale: 1 }}
                            transition={{ duration: reduce ? 0 : MOTION_DURATION.micro, ease: MOTION_EASE.out }}
                            className="text-success-text inline-flex items-center gap-1"
                          >
                            <Check className="w-4 h-4" aria-hidden="true" /> Earned
                          </motion.span>
                        ))
                    : `${m.progress}/${m.target}`}
                </span>
              </div>
              <p className="text-sm text-muted-foreground tabular-nums">{m.label} · +{m.xp} XP</p>
              {!m.earned && <Bar pct={Math.round((m.progress / m.target) * 100)} label={`${m.badge.name} progress`} className="bg-learn" />}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

// ─── Collections ────────────────────────────────────────────────────────────

export function Collections({ data }: { data: Achievements }) {
  return (
    <section aria-labelledby="collections-heading" className="space-y-6">
      <h2 id="collections-heading" className="font-display text-[22px] leading-[28px] font-semibold tracking-[-0.015em] text-foreground border-b border-border pb-3">
        Badge collections
      </h2>
      <div className="space-y-8">
        {data.collections.map((c) => (
          <article key={c.id} className="space-y-2.5" aria-label={`${c.name}: ${c.earned} of ${c.total} badges`}>
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="text-base leading-6 font-semibold text-foreground">{c.name}</h3>
              <span className={cn('text-sm font-semibold tabular-nums shrink-0', c.complete ? 'text-success-text' : 'text-muted-foreground')}>
                {c.earned} of {c.total}
              </span>
            </div>
            <p className="text-sm text-muted-foreground">{c.description}</p>
            <Bar pct={Math.round((c.earned / c.total) * 100)} label={`${c.name} collection progress`} className={c.complete ? 'bg-success' : 'bg-learn'} />
            <ul className="divide-y divide-border pt-1">
              {(Array.isArray(c.badges) ? c.badges : []).map((b) => (
                <li key={b.id} className="flex items-start justify-between gap-3 py-2.5">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <Award className={cn('h-4 w-4 mt-0.5 shrink-0', b.earned ? 'text-reward-text' : 'text-muted-foreground')} aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-foreground">{b.name}</p>
                      {!b.earned && b.hint && <p className="text-[13px] text-muted-foreground">{b.hint}</p>}
                    </div>
                  </div>
                  <span className={cn('text-[13px] font-semibold shrink-0', b.earned ? 'text-success-text' : 'text-muted-foreground')}>
                    {b.earned ? 'Earned' : <span className="inline-flex items-center gap-1"><Lock className="w-3.5 h-3.5" aria-hidden="true" /> Locked</span>}
                  </span>
                </li>
              ))}
            </ul>
          </article>
        ))}
      </div>
    </section>
  );
}

// ─── Leaderboard ────────────────────────────────────────────────────────────

export function LeaderboardPanel() {
  const qc = useQueryClient();
  const [period, setPeriod] = useState<'all' | 'week'>('week');
  const reduce = useReducedMotion();
  const { data, isLoading } = useQuery({ queryKey: leaderboardKey(period), queryFn: () => fetchLeaderboard(period), staleTime: 30_000, retry: false });
  const hide = useMutation({
    mutationFn: setLeaderboardHidden,
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ['leaderboard'] });
      toast.success(r.hidden ? 'You are hidden from the leaderboard' : 'You are on the leaderboard again');
    },
    onError: (e: Error) => toast.error(e.message || 'Could not save your choice'),
  });
  const hidden = hide.isPending ? Boolean(hide.variables) : Boolean(data?.me.hidden);

  return (
    <section aria-labelledby="leaderboard-heading" className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border pb-3">
        <h2 id="leaderboard-heading" className="font-display text-[22px] leading-[28px] font-semibold tracking-[-0.015em] text-foreground">
          Leaderboard
        </h2>
        <div className="flex gap-1" role="tablist" aria-label="Leaderboard period">
          {([
            { id: 'week', label: 'This week' },
            { id: 'all', label: 'All time' },
          ] as const).map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={period === t.id}
              onClick={() => setPeriod(t.id)}
              className={cn(
                'forge-press relative min-h-11 px-3 text-sm font-semibold transition-colors -mb-px',
                period === t.id ? 'text-primary' : 'text-muted-foreground hover:text-foreground'
              )}
            >
              {t.label}
              {period === t.id && (
                <motion.span
                  aria-hidden="true"
                  initial={reduce ? false : { opacity: 0, scaleX: 0.85 }}
                  animate={{ opacity: 1, scaleX: 1 }}
                  transition={{ duration: reduce ? 0 : MOTION_DURATION.micro, ease: MOTION_EASE.out }}
                  className="absolute inset-x-1 bottom-0 h-0.5 origin-center rounded-full bg-primary"
                />
              )}
            </button>
          ))}
        </div>
      </div>

      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={isLoading ? `loading-${period}` : period}
          initial={reduce ? false : { opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduce ? undefined : { opacity: 0, y: -3 }}
          transition={{ duration: reduce ? 0 : MOTION_DURATION.ui, ease: MOTION_EASE.out }}
          className="space-y-4"
        >
          {isLoading && (
            <div className="space-y-2.5" aria-busy="true" aria-label="Loading leaderboard">
              <Skeleton className="h-12 w-full rounded-2xl" />
              <Skeleton className="h-11 w-full rounded-lg" />
              <Skeleton className="h-11 w-full rounded-lg" />
              <Skeleton className="h-11 w-full rounded-lg" />
            </div>
          )}
          {data && !data.available && <p className="text-sm text-muted-foreground">The leaderboard is being switched on. Check back soon.</p>}
          {data?.available && (
            <>
              {/* Achievements page's single filled highlight block */}
              <div className="rounded-2xl border border-border bg-card px-4 py-3.5 flex items-center justify-between gap-3">
                <p className="text-sm text-foreground">
                  {data.me.hidden
                    ? <span className="inline-flex items-center gap-1.5"><EyeOff className="w-4 h-4" aria-hidden="true" /> Hidden from leaderboard</span>
                    : data.me.rank ? <>Your rank: <strong className="font-bold tabular-nums">#{data.me.rank}</strong> of {data.total}</> : <>Earn XP {period === 'week' ? 'this week ' : ''}to get a rank</>}
                </p>
                <span className="text-sm font-semibold text-reward-text tabular-nums shrink-0">{data.me.xp} XP</span>
              </div>
              {data.entries.length === 0
                ? <p className="text-sm text-muted-foreground py-4">No one has earned XP {period === 'week' ? 'this week' : ''} yet.</p>
                : (
                  <ol className="divide-y divide-border" aria-label={period === 'week' ? 'XP earned this week' : 'All-time XP'}>
                    {data.entries.map((e) => (
                      <li key={`${e.rank}-${e.name}-${e.xp}`} className="flex min-h-11 items-center gap-3 py-2.5" aria-current={e.is_me ? 'true' : undefined}>
                        <span className={cn('w-7 text-sm font-semibold tabular-nums', e.rank <= 3 ? 'text-reward-text' : 'text-muted-foreground')}>{e.rank}</span>
                        <span className={cn('flex-1 min-w-0 text-sm', e.is_me ? 'font-semibold text-foreground' : 'text-foreground')}>
                          {e.name}{e.is_me && <span className="text-muted-foreground font-normal"> (you)</span>}
                        </span>
                        <span className="text-sm font-semibold tabular-nums text-foreground">{e.xp} XP</span>
                      </li>
                    ))}
                  </ol>
                )}
              <div className="flex items-center justify-between gap-3 pt-4 border-t border-border">
                <Label htmlFor="leaderboard-visible" className="flex-1 min-w-0 text-sm font-normal text-foreground leading-5 cursor-pointer">
                  Show me on the leaderboard
                  <span className="block text-[13px] text-muted-foreground mt-0.5">Others see your first name, initial, and XP only.</span>
                </Label>
                <Switch id="leaderboard-visible" className="shrink-0" checked={!hidden} disabled={hide.isPending} onCheckedChange={(on) => hide.mutate(!on)} />
              </div>
            </>
          )}
        </motion.div>
      </AnimatePresence>
    </section>
  );
}
