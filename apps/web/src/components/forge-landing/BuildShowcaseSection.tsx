import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  ArrowRight,
  Bot,
  CheckCircle2,
  ChevronRight,
  Code2,
  GitBranch,
  Play,
  RotateCcw,
  Terminal,
} from 'lucide-react';
import { buildHavenService } from '@/features/build-haven/api/build-haven.service';
import { usePageCms } from '@/hooks/usePageCms';
import { gsap, PUBLIC_EASE, PUBLIC_SOFT_EASE, useGSAP } from '@/lib/gsap';
import { MOTION_DURATION, MOTION_EASE } from '@/lib/motion';

interface ShowcaseChallenge {
  slug: string;
  title: string;
  tagline: string;
  stages: string[];
  langs: string[];
  stageCount: number;
  modes: ('traditional' | 'vibe')[];
  logLines: Array<{ stage: string; msg: string; time: string }>;
}

// Verified live Build Challenges from GET /api/v1/build/challenges — zero invented Redis/Git/HTTP claims.
const VERIFIED_FALLBACK_CHALLENGES: ShowcaseChallenge[] = [
  {
    slug: 'build-calculator-cli',
    title: 'Build Your Own Calculator CLI',
    tagline:
      'Learn parsing, arithmetic logic, and CLI development by building a real calculator.',
    stages: ['Stage 1 · Parse expressions & arithmetic', 'Stage 2 · Precedence & CLI edge cases'],
    langs: ['python', 'nodejs'],
    stageCount: 2,
    modes: ['traditional'],
    logLines: [
      { stage: '#1', msg: 'Evaluate basic add, subtract, multiply, divide expressions', time: '0.18s' },
      { stage: '#1', msg: 'Return clear error output on division by zero', time: '0.09s' },
      { stage: '#2', msg: 'Respect operator precedence and nested parentheses', time: '0.24s' },
      { stage: '#2', msg: 'All CLI stage checks passed, ready for next step', time: '0.06s' },
    ],
  },
  {
    slug: 'build-habit-tracker-ap',
    title: 'Build a Habit Tracker App',
    tagline:
      'Create a modern habit tracking app with streaks, progress analytics, and reminders.',
    stages: [
      'Stage 1 · Create & toggle daily habits',
      'Stage 2 · Streaks & progress analytics',
      'Stage 3 · Reminders & persistence',
    ],
    langs: ['react', 'nodejs', 'mongodb'],
    stageCount: 3,
    modes: ['traditional'],
    logLines: [
      { stage: '#1', msg: 'Persist habit creation and daily completion toggles', time: '0.21s' },
      { stage: '#2', msg: 'Calculate consecutive day streak accurately', time: '0.16s' },
      { stage: '#2', msg: 'Aggregate weekly progress analytics payload', time: '0.19s' },
      { stage: '#3', msg: 'Trigger reminder scheduling for incomplete habits', time: '0.14s' },
    ],
  },
];

const WORKFLOW_STEPS = [
  {
    step: '01',
    icon: Code2,
    title: 'Pick a challenge & stack',
    body: 'Choose a real project in your preferred language and get structured stages.',
  },
  {
    step: '02',
    icon: GitBranch,
    title: 'Code locally & push',
    body: 'Build in your own editor and push updates with git push origin main.',
  },
  {
    step: '03',
    icon: Terminal,
    title: 'Pass stage test logs',
    body: 'Automated verification checks each stage and records progress on your profile.',
  },
] as const;

function normalizeChallenge(raw: Record<string, unknown>, fallbackIdx: number): ShowcaseChallenge {
  const slug = String(raw.slug || `challenge-${fallbackIdx}`);
  const match = VERIFIED_FALLBACK_CHALLENGES.find((c) => c.slug === slug);
  const langsRaw = raw.supported_languages ?? raw.languages;
  const langs = Array.isArray(langsRaw) && langsRaw.length > 0
    ? langsRaw.map((l) => String(l))
    : (match?.langs ?? ['python', 'nodejs']);
  const modesRaw = raw.available_modes;
  const modes = Array.isArray(modesRaw) && modesRaw.length > 0
    ? (modesRaw.filter((m) => m === 'traditional' || m === 'vibe') as ('traditional' | 'vibe')[])
    : (match?.modes ?? ['traditional']);
  const count = Number(raw.stages_count ?? raw.stage_count ?? match?.stageCount ?? 2);

  return {
    slug,
    title: String(raw.title || match?.title || slug),
    tagline: String(raw.short_tagline || raw.description || match?.tagline || ''),
    stages: match?.stages ?? Array.from({ length: Math.min(3, Math.max(1, count)) }, (_, i) => `Stage ${i + 1} · Verified checkpoint`),
    langs,
    stageCount: Number.isFinite(count) && count > 0 ? count : 2,
    modes,
    logLines: match?.logLines ?? [
      { stage: '#1', msg: 'Clone starter repository and run initial checks', time: '0.15s' },
      { stage: '#1', msg: 'Verify core stage requirements against test suite', time: '0.22s' },
      { stage: '#2', msg: 'Validate edge cases and clean exit status', time: '0.18s' },
    ],
  };
}

export function BuildShowcaseSection() {
  const shouldReduceMotion = Boolean(useReducedMotion());
  const { content: landingCms } = usePageCms('landing', {
    buildShowcaseHeading: 'Build your own X.',
    buildShowcaseSubheading: 'Two ways to ship. One standard of proof.',
  });
  const rootRef = useRef<HTMLDivElement | null>(null);
  const terminalRef = useRef<HTMLDivElement | null>(null);
  const [challenges, setChallenges] = useState<ShowcaseChallenge[]>(VERIFIED_FALLBACK_CHALLENGES);
  const [activeSlug, setActiveSlug] = useState<string>(VERIFIED_FALLBACK_CHALLENGES[0].slug);
  const [visibleLogs, setVisibleLogs] = useState<number>(2);
  const [running, setRunning] = useState(false);
  const timersRef = useRef<number[]>([]);

  useEffect(() => {
    let active = true;
    buildHavenService
      .listChallenges()
      .then((res) => {
        if (!active) return;
        const list = Array.isArray(res?.challenges) ? res.challenges : [];
        if (list.length > 0) {
          const normalized = list.slice(0, 4).map((item, idx) =>
            normalizeChallenge(item as Record<string, unknown>, idx)
          );
          setChallenges(normalized);
          setActiveSlug((cur) => (normalized.some((c) => c.slug === cur) ? cur : normalized[0].slug));
        }
      })
      .catch(() => {
        /* fallback to verified live challenges captured from API */
      });
    return () => {
      active = false;
    };
  }, []);

  const clearTimers = () => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  };

  useEffect(() => () => clearTimers(), []);

  const active = useMemo(
    () => challenges.find((c) => c.slug === activeSlug) ?? challenges[0],
    [challenges, activeSlug]
  );

  const handleSelectChallenge = (slug: string) => {
    clearTimers();
    setRunning(false);
    setActiveSlug(slug);
    setVisibleLogs(2);
  };

  const handleRunPush = () => {
    clearTimers();
    if (shouldReduceMotion) {
      setVisibleLogs(active.logLines.length);
      setRunning(false);
      return;
    }
    setRunning(true);
    setVisibleLogs(0);
    active.logLines.forEach((_, idx) => {
      const id = window.setTimeout(() => {
        setVisibleLogs(idx + 1);
        if (idx === active.logLines.length - 1) {
          setRunning(false);
        }
      }, 220 + idx * 240);
      timersRef.current.push(id);
    });
  };

  const allPassed = visibleLogs >= active.logLines.length;

  const { contextSafe } = useGSAP(
    () => {
      const mm = gsap.matchMedia();

      mm.add('(prefers-reduced-motion: no-preference)', () => {
        // Build section header + cards + terminal reveal
        const buildTl = gsap.timeline({
          defaults: { ease: PUBLIC_EASE },
          scrollTrigger: {
            trigger: '#build-challenges',
            start: 'top 80%',
            once: true,
          },
        });

        buildTl
          .from('.fl-build-header > *', {
            y: 16,
            autoAlpha: 0.72,
            duration: 0.42,
            stagger: 0.06,
            clearProps: 'transform,opacity,visibility',
          })
          .from(
            '.fl-challenge-card',
            {
              x: -14,
              autoAlpha: 0.72,
              duration: 0.36,
              stagger: 0.07,
              clearProps: 'transform,opacity,visibility',
            },
            '-=0.22',
          )
          .from(
            '.fl-terminal-shell',
            {
              y: 18,
              scale: 0.97,
              autoAlpha: 0.72,
              duration: 0.46,
              ease: PUBLIC_SOFT_EASE,
              clearProps: 'transform,opacity,visibility',
            },
            '-=0.3',
          );

        // Workflow progress rail scrubbed with scroll
        const wfTrack = rootRef.current?.querySelector('.fl-workflow-track');
        if (wfTrack) {
          gsap.fromTo(
            wfTrack,
            { scaleX: 0 },
            {
              scaleX: 1,
              ease: 'none',
              scrollTrigger: {
                trigger: '#workflow',
                start: 'top 86%',
                end: 'bottom 70%',
                scrub: 0.45,
              },
            },
          );
        }

        gsap.from('.fl-workflow-item', {
          y: 14,
          autoAlpha: 0.72,
          duration: 0.36,
          stagger: 0.08,
          ease: PUBLIC_EASE,
          clearProps: 'transform,opacity,visibility',
          scrollTrigger: {
            trigger: '#workflow',
            start: 'top 84%',
            once: true,
          },
        });

        // Modes cards reveal + vertical accent bar draw-down tied to scroll
        const accentBar = rootRef.current?.querySelector('.fl-accent-bar');
        if (accentBar) {
          gsap.fromTo(
            accentBar,
            { scaleY: 0 },
            {
              scaleY: 1,
              ease: 'none',
              scrollTrigger: {
                trigger: '.fl-modes-section',
                start: 'top 80%',
                end: 'bottom 68%',
                scrub: 0.5,
              },
            },
          );
        }

        gsap.from('.fl-mode-card', {
          y: 16,
          autoAlpha: 0.72,
          duration: 0.4,
          stagger: 0.08,
          ease: PUBLIC_EASE,
          clearProps: 'transform,opacity,visibility',
          scrollTrigger: {
            trigger: '.fl-modes-cards',
            start: 'top 86%',
            once: true,
          },
        });
      });

      return () => mm.revert();
    },
    { scope: rootRef },
  );

  const pulseTerminal = contextSafe(() => {
    if (!terminalRef.current || shouldReduceMotion) return;
    gsap.fromTo(
      terminalRef.current,
      { scale: 0.992 },
      { scale: 1, duration: 0.28, ease: 'power2.out', clearProps: 'transform' },
    );
  });

  return (
    <div ref={rootRef}>
      {/* Band 3: CodeCrafters-inspired dark terminal & catalog showcase */}
      <section
        id="build-challenges"
        aria-labelledby="build-showcase-heading"
        className="fl-build-dark"
      >
        <div className="fl-container">
          <div className="fl-build-header">
            <p className="fl-eyebrow-dark">
              <Terminal className="h-3.5 w-3.5" aria-hidden="true" />
              Build Challenges · Inspired by real engineering workflows
            </p>
            <h2 id="build-showcase-heading" className="fl-build-title">
              {landingCms.buildShowcaseHeading}
              <br />
              Stage by stage, tested like production.
            </h2>
            <p className="fl-build-sub">
              Move past passive video tutorials. Write real code in your own editor, push to GitHub,
              and pass automated stage checks with clear test logs.
            </p>
          </div>

          <div className="fl-build-grid">
            {/* Left column: Real live challenge catalog */}
            <div className="fl-challenge-list" role="radiogroup" aria-label="Build challenges">
              {challenges.map((c) => {
                const selected = c.slug === active.slug;
                return (
                  <button
                    key={c.slug}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => {
                      handleSelectChallenge(c.slug);
                      pulseTerminal();
                    }}
                    className={`fl-challenge-card${selected ? ' is-selected' : ''}`}
                  >
                    <div className="fl-challenge-top">
                      <span className="fl-challenge-name">{c.title}</span>
                      <span className="fl-stage-pill">{c.stageCount} stages</span>
                    </div>
                    <p className="fl-challenge-desc">{c.tagline}</p>
                    <div className="fl-challenge-meta">
                      {c.langs.map((lang) => (
                        <span key={lang} className="fl-lang-chip">
                          {lang}
                        </span>
                      ))}
                      {c.modes.includes('vibe') && (
                        <span className="fl-lang-chip fl-lang-chip-vibe">vibe mode</span>
                      )}
                    </div>
                  </button>
                );
              })}

              <Link to="/projects" className="fl-browse-link">
                <span>Browse all build challenges</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>

            {/* Right column: CodeCrafters-style interactive terminal test log */}
            <div ref={terminalRef} className="fl-terminal-shell">
              <div className="fl-terminal-bar">
                <div className="fl-terminal-dots" aria-hidden="true">
                  <span />
                  <span />
                  <span />
                </div>
                <span className="fl-terminal-path">~/forge/{active.slug}</span>
                <button
                  type="button"
                  onClick={() => {
                    handleRunPush();
                    pulseTerminal();
                  }}
                  disabled={running}
                  className="fl-terminal-run"
                >
                  {running ? (
                    <span>Running…</span>
                  ) : allPassed ? (
                    <>
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Run again</span>
                    </>
                  ) : (
                    <>
                      <Play className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Simulate push</span>
                    </>
                  )}
                </button>
              </div>

              <div className="fl-terminal-body">
                <p className="fl-term-cmd">
                  <span className="fl-term-prompt">$</span> git add . &amp;&amp; git commit -m &quot;progress&quot; &amp;&amp; git push origin main
                </p>
                <p className="fl-term-muted">
                  remote: [forge] Checking {active.title} ({active.stageCount} stages)…
                </p>

                <div className="fl-term-logs" aria-live="polite">
                  <AnimatePresence initial={false}>
                    {active.logLines.slice(0, visibleLogs).map((line, i) => (
                      <motion.div
                        key={`${active.slug}-${i}`}
                        initial={shouldReduceMotion ? false : { opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: MOTION_DURATION.ui, ease: MOTION_EASE.out }}
                        className="fl-term-line"
                      >
                        <span className="fl-term-pass">PASS</span>
                        <span className="fl-term-stage">{line.stage}</span>
                        <span className="fl-term-msg">{line.msg}</span>
                        <span className="fl-term-time">{line.time}</span>
                      </motion.div>
                    ))}
                  </AnimatePresence>
                </div>

                {allPassed && (
                  <motion.p
                    initial={shouldReduceMotion ? false : { opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: MOTION_DURATION.ui, ease: MOTION_EASE.out }}
                    className="fl-term-done"
                  >
                    <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    Preview complete. Sign up to start coding on your own repo.
                  </motion.p>
                )}
              </div>
            </div>
          </div>

          {/* 3-step CodeCrafters-style workflow blueprint */}
          <div id="workflow" className="fl-workflow-strip">
            <div aria-hidden="true" className="fl-workflow-track" />
            {WORKFLOW_STEPS.map(({ step, icon: Icon, title, body }) => (
              <div key={step} className="fl-workflow-item">
                <div className="fl-workflow-head">
                  <span className="fl-workflow-num">{step}</span>
                  <Icon className="h-4 w-4 fl-workflow-icon" aria-hidden="true" />
                </div>
                <h3>{title}</h3>
                <p>{body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Band 4: Frosted light section bridging Build Challenges back to Sign In / Sign Up visual tone */}
      <section className="fl-modes-section" aria-labelledby="build-modes-heading">
        <div className="fl-container fl-modes-grid">
          <div className="fl-modes-left">
            <h2 id="build-modes-heading" className="fl-modes-title">
              {landingCms.buildShowcaseSubheading}
            </h2>
            <p className="fl-modes-sub">
              Every project gives you clear checkpoints, repeatable tests, and a completed artifact
              you can link directly on your Forge portfolio and resume.
            </p>
            <div className="fl-modes-cards">
              <div className="fl-mode-card">
                <span className="fl-mode-icon fl-mode-icon-trad">
                  <GitBranch className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <h3>Traditional mode</h3>
                  <p>
                    Write every line yourself in your local IDE, push via GitHub, and verify stage
                    by stage against automated tests.
                  </p>
                </div>
              </div>
              <div className="fl-mode-card">
                <span className="fl-mode-icon fl-mode-icon-vibe">
                  <Bot className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <h3>Vibe mode</h3>
                  <p>
                    On supported challenges, build with AI tools, submit your repo or live URL, and
                    pass explicit proof gates.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Vertical-accent editorial callout echoing Sign In / Sign Up right panel */}
          <div className="fl-modes-right">
            <div className="fl-accent-callout">
              <div aria-hidden="true" className="fl-accent-bar" />
              <p className="fl-accent-quote">
                &ldquo;Don&rsquo;t just watch someone build a project. Break it into testable
                stages, fix the failing checks yourself, and finish with code you can defend in an
                interview.&rdquo;
              </p>
              <div className="fl-accent-meta">
                <span className="fl-monogram-sm" aria-hidden="true">
                  F
                </span>
                <div>
                  <strong>{active.title}</strong>
                  <span>{active.stages[0]}</span>
                </div>
              </div>
              <ul className="fl-stage-checklist">
                {active.stages.map((st) => (
                  <li key={st}>
                    <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{st}</span>
                  </li>
                ))}
              </ul>
              <Link to="/signup" className="fl-inline-cta">
                <span>Start free</span>
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
