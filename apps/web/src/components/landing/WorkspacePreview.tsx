import { useRef, useState } from 'react';
import { BarChart3, BookOpen, Check, Code2, Terminal } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Flip, gsap, MOTION_QUERIES, PUBLIC_SOFT_EASE, useGSAP } from '@/lib/gsap';

type PreviewTab = 'learn' | 'code' | 'build' | 'readiness';

const PREVIEW_TABS: Array<{
  id: PreviewTab;
  label: string;
  ariaLabel: string;
  icon: React.ElementType;
  dot: string;
}> = [
  { id: 'learn', label: 'Learn', ariaLabel: 'Learn module preview', icon: BookOpen, dot: 'bg-primary' },
  { id: 'code', label: 'Code', ariaLabel: 'Code practice preview', icon: Code2, dot: 'bg-primary' },
  { id: 'build', label: 'Build', ariaLabel: 'Build Haven preview', icon: Terminal, dot: 'bg-success' },
  { id: 'readiness', label: 'Ready', ariaLabel: 'Readiness preview', icon: BarChart3, dot: 'bg-reward' },
];

export function WorkspacePreview() {
  const [tab, setTab] = useState<PreviewTab>('learn');
  const rootRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const glowRef = useRef<HTMLDivElement>(null);
  const flipStateRef = useRef<Flip.FlipState | null>(null);
  const firstMountRef = useRef(true);

  const { contextSafe } = useGSAP(
    () => {
      const root = rootRef.current;
      const glow = glowRef.current;
      if (!root || !glow) return;

      const mm = gsap.matchMedia();
      mm.add(MOTION_QUERIES.desktop, () => {
        const xTo = gsap.quickTo(glow, 'x', { duration: 0.45, ease: 'power3.out' });
        const yTo = gsap.quickTo(glow, 'y', { duration: 0.45, ease: 'power3.out' });
        const fadeTo = gsap.quickTo(glow, 'opacity', { duration: 0.25, ease: 'power2.out' });

        const onMove = (e: PointerEvent) => {
          const rect = root.getBoundingClientRect();
          xTo(e.clientX - rect.left - 120);
          yTo(e.clientY - rect.top - 120);
          fadeTo(1);
        };
        const onLeave = () => fadeTo(0);

        root.addEventListener('pointermove', onMove);
        root.addEventListener('pointerleave', onLeave);
        return () => {
          root.removeEventListener('pointermove', onMove);
          root.removeEventListener('pointerleave', onLeave);
        };
      });
      return () => mm.revert();
    },
    { scope: rootRef },
  );

  // Animate Flip active tab indicator + panel enter on tab changes (skip initial mount).
  useGSAP(
    () => {
      if (firstMountRef.current) {
        firstMountRef.current = false;
        return;
      }

      const mm = gsap.matchMedia();
      mm.add(
        {
          canAnimate: '(prefers-reduced-motion: no-preference)',
          reduceMotion: MOTION_QUERIES.reduceMotion,
        },
        (context) => {
          if (context.conditions?.reduceMotion) {
            flipStateRef.current = null;
            return;
          }

          if (flipStateRef.current) {
            Flip.from(flipStateRef.current, {
              duration: 0.28,
              ease: PUBLIC_SOFT_EASE,
              targets: '[data-preview-pill]',
              absolute: true,
              prune: true,
            });
            flipStateRef.current = null;
          }

          const panel = panelRef.current;
          if (!panel) return;

          const tl = gsap.timeline({ defaults: { ease: PUBLIC_SOFT_EASE } });
          tl.fromTo(
            panel.querySelectorAll('[data-panel-item]'),
            { y: 10, autoAlpha: 0 },
            { y: 0, autoAlpha: 1, duration: 0.3, stagger: 0.04, clearProps: 'transform,opacity,visibility' },
          );

          const bars = panel.querySelectorAll('[data-preview-bar]');
          if (bars.length) {
            tl.fromTo(
              bars,
              { scaleX: 0 },
              { scaleX: 1, duration: 0.55, stagger: 0.06, transformOrigin: 'left center', ease: 'expo.out' },
              0.08,
            );
          }
        },
      );
      return () => mm.revert();
    },
    { scope: rootRef, dependencies: [tab] },
  );

  const handleSelectTab = contextSafe((next: PreviewTab) => {
    if (next === tab) return;
    if (rootRef.current) {
      const pill = rootRef.current.querySelector('[data-preview-pill]');
      if (pill) {
        flipStateRef.current = Flip.getState(pill);
      }
    }
    setTab(next);
  });

  return (
    <div
      ref={rootRef}
      className="relative overflow-hidden rounded-2xl border border-border/90 bg-card shadow-[var(--shadow-card-hover)]"
    >
      {/* Pointer-following subtle foundry highlight (desktop only, compositor transform) */}
      <div
        ref={glowRef}
        aria-hidden="true"
        className="pointer-events-none absolute left-0 top-0 z-0 h-60 w-60 rounded-full opacity-0"
        style={{
          background:
            'radial-gradient(circle, hsl(var(--primary) / 0.14) 0%, hsl(var(--reward) / 0.06) 45%, transparent 72%)',
        }}
      />

      {/* Window chrome */}
      <div className="relative z-10 flex items-center justify-between border-b border-border/80 bg-secondary/55 px-4 py-2.5">
        <div className="flex items-center gap-1.5" aria-hidden="true">
          <span className="h-2.5 w-2.5 rounded-full bg-destructive/60" />
          <span className="h-2.5 w-2.5 rounded-full bg-reward/80" />
          <span className="h-2.5 w-2.5 rounded-full bg-success/75" />
        </div>
        <span className="text-[11px] font-medium text-muted-foreground">
          Interactive workspace preview
        </span>
      </div>

      {/* Mode switcher with Flip active indicator */}
      <div
        role="tablist"
        aria-label="Preview Forge workspace modules"
        className="relative z-10 flex gap-1 overflow-x-auto border-b border-border/80 bg-background/70 px-2 pt-2 sm:px-3"
      >
        {PREVIEW_TABS.map((item) => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              aria-label={item.ariaLabel}
              onClick={() => handleSelectTab(item.id)}
              className={cn(
                'relative inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-t-lg px-3 py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:px-3.5',
                active ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {active && (
                <span
                  data-preview-pill
                  data-flip-id="workspace-preview-pill"
                  className="absolute inset-0 -mb-px rounded-t-lg border border-b-0 border-border/90 bg-card"
                  aria-hidden="true"
                >
                  <span className={cn('absolute inset-x-3 top-0 h-[2px] rounded-full', item.dot)} />
                </span>
              )}
              <item.icon className="relative z-10 h-3.5 w-3.5" aria-hidden="true" />
              <span className="relative z-10">{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* Panel body — fixed min-height keeps tab switches from shifting page layout */}
      <div ref={panelRef} role="tabpanel" className="relative z-10 min-h-[296px] p-4 text-left sm:p-6">
        {tab === 'learn' && (
          <div className="space-y-4">
            <div data-panel-item className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-primary sm:text-xs">
                Module 1 · Arrays &amp; Hashing
              </p>
              <span className="shrink-0 whitespace-nowrap font-mono text-xs text-muted-foreground tabular-nums">
                Step 2 / 4
              </span>
            </div>
            <p data-panel-item className="font-display text-base font-bold text-foreground sm:text-lg">
              Why hash maps turn O(n²) scans into O(n) lookups
            </p>
            <ul className="space-y-2 text-xs">
              {[
                { label: 'Concept guide & visual walkthrough', done: true },
                { label: 'Trace Two Sum step by step', done: true },
                { label: 'Quick check quiz (3 questions)', done: false },
                { label: 'Apply it in a practice problem', done: false },
              ].map((step) => (
                <li
                  key={step.label}
                  data-panel-item
                  className={cn(
                    'flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5',
                    step.done
                      ? 'border-success/30 bg-success/[0.08] text-foreground'
                      : 'border-border/80 bg-secondary/40 text-muted-foreground',
                  )}
                >
                  <span
                    className={cn(
                      'flex h-4 w-4 shrink-0 items-center justify-center rounded-full border',
                      step.done ? 'border-success bg-success text-success-foreground' : 'border-border bg-card',
                    )}
                  >
                    {step.done && <Check className="h-2.5 w-2.5" strokeWidth={3} aria-hidden="true" />}
                  </span>
                  <span className="font-medium">{step.label}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {tab === 'code' && (
          <div className="space-y-3.5">
            <div data-panel-item className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-foreground sm:text-sm">Two Sum · Practice Judge</p>
              <span className="rounded-md bg-success/10 px-2 py-0.5 text-[11px] font-bold text-success-text">
                Sample tests
              </span>
            </div>
            <pre
              data-panel-item
              className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950 p-3.5 font-mono text-[11px] leading-relaxed text-slate-100 sm:text-xs"
            >
{`function twoSum(nums: number[], target: number) {
  const seen = new Map<number, number>();
  for (let i = 0; i < nums.length; i++) {
    const need = target - nums[i];
    if (seen.has(need)) return [seen.get(need)!, i];
    seen.set(nums[i], i);
  }
}`}
            </pre>
            <div data-panel-item className="grid grid-cols-2 gap-2.5 font-mono text-[11px]">
              <div className="rounded-xl border border-success/30 bg-success/[0.08] px-3 py-2 text-foreground">
                <span className="font-bold text-success-text">PASS</span> · Case 1 (0 ms)
              </div>
              <div className="rounded-xl border border-success/30 bg-success/[0.08] px-3 py-2 text-foreground">
                <span className="font-bold text-success-text">PASS</span> · Case 2 (0 ms)
              </div>
            </div>
          </div>
        )}

        {tab === 'build' && (
          <div className="space-y-3.5">
            <div data-panel-item className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-foreground sm:text-sm">Build Your Own Calculator CLI</p>
              <span className="rounded-md bg-primary/10 px-2 py-0.5 text-[11px] font-bold text-primary">
                Docker runner
              </span>
            </div>
            <div
              data-panel-item
              className="space-y-1.5 rounded-xl border border-slate-800 bg-slate-950 p-3.5 font-mono text-[11px] leading-relaxed text-slate-200 sm:text-xs"
            >
              <p className="text-slate-400">$ git push forge master</p>
              <p>[stage-1] Listening on port 6379</p>
              <p className="text-emerald-400">[stage-2] PING → +PONG verified</p>
              <p className="text-amber-300">[stage-3] Running ECHO contract test…</p>
            </div>
            <p data-panel-item className="text-xs leading-relaxed text-muted-foreground">
              Push real commits and run contract verification gates. Each stage is tested in an isolated container before advancing.
            </p>
          </div>
        )}

        {tab === 'readiness' && (
          <div className="space-y-4">
            <div data-panel-item className="flex items-baseline justify-between gap-2">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Sample readiness breakdown
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Tracked from your real chapters, solved problems, tests, and builds.
                </p>
              </div>
              <span className="shrink-0 font-display text-lg font-bold text-reward-text tabular-nums">
                4 pillars
              </span>
            </div>
            <div className="space-y-3 text-xs">
              {[
                { label: 'Core DSA mastery', width: 'w-3/4', tone: 'bg-primary' },
                { label: 'Timed mock consistency', width: 'w-2/3', tone: 'bg-success' },
                { label: 'Verified build stages', width: 'w-1/2', tone: 'bg-reward' },
                { label: 'Resume & profile completeness', width: 'w-4/5', tone: 'bg-primary' },
              ].map((bar) => (
                <div key={bar.label} data-panel-item className="space-y-1.5">
                  <span className="block font-semibold text-foreground">{bar.label}</span>
                  <div className="h-2 overflow-hidden rounded-full bg-secondary">
                    <div
                      data-preview-bar
                      className={cn('h-full rounded-full', bar.tone, bar.width)}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
