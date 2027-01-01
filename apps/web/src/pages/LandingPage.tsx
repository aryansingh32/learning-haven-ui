import '@/components/forge-landing/ForgeLanding.css';

import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  Award,
  BookOpen,
  Bot,
  Briefcase,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  FileText,
  Hammer,
  ListChecks,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { usePageCms } from '@/hooks/usePageCms';
import { trackPageView } from '@/lib/analytics';
import { gsap, MOTION_QUERIES, PUBLIC_EASE, PUBLIC_SOFT_EASE, ScrollTrigger, SplitText, useGSAP } from '@/lib/gsap';
import { MOTION_DURATION, MOTION_EASE } from '@/lib/motion';
import { useMagnetic, usePointerGlow } from '@/components/forge-motion/KineticControls';
import { BuildShowcaseSection } from '@/components/forge-landing/BuildShowcaseSection';

const Antigravity = lazy(() => import('@/components/forge-motion/Antigravity'));

const FORGE_PARTICLE_COLORS = ['#2A63BC', '#6B3FA0', '#E8954A', '#F2C14E'];

const SPARK_COLORS = ['#F2C14E', '#E8954A', '#6B3FA0', '#2A63BC', '#A9D3EF'] as const;
const GOALS = [
  'learn arrays',
  'build a Calculator CLI',
  'crack a mock test',
  'land an internship',
] as const;
const LEARN_CHAPTERS = ['Variables', 'Loops', 'Arrays', 'Strings'] as const;
const PALETTE_NUMS = [1, 2, 3, 4, 5] as const;
const REPLY_LABELS = [
  'Ask for a hint',
  'Answer the Mentor',
  'See the reply',
  'Start over',
] as const;

const ECOSYSTEM_MODULES = [
  { icon: BookOpen, label: 'Learn' },
  { icon: ListChecks, label: 'Practice' },
  { icon: Hammer, label: 'Build' },
  { icon: ClipboardList, label: 'Test Series' },
  { icon: Bot, label: 'AI Mentor' },
  { icon: Award, label: 'Certificates' },
  { icon: FileText, label: 'Resume' },
  { icon: Briefcase, label: 'Jobs' },
] as const;

const JOURNEY_STEPS = [
  { num: '01', color: '#F2C14E', title: 'Learn', body: 'Story-led chapters, Deep Dive study guides, highlights, and quizzes.' },
  { num: '02', color: '#E8954A', title: 'Practice', body: 'Solve coding problems with an in-app judge and track a 52-week streak.' },
  { num: '03', color: '#6B3FA0', title: 'Build', body: 'Ship multi-stage projects via GitHub push with automated stage checks.' },
  { num: '04', color: '#2A63BC', title: 'Test Series', body: 'Sit timed exam-style mock tests with question palettes and instant review.' },
  { num: '05', color: '#A9D3EF', title: 'Get hired', body: 'Earn certificates, publish a portfolio, build an ATS resume, and browse jobs.' },
] as const;

const LANDING_CMS_DEFAULTS = {
  heroHeadline: 'Come in raw. Leave job-ready.',
  heroSubtitle: 'Courses, coding practice, multi-stage build challenges, mock tests, and job tools in one calm workspace, with an AI Mentor beside you.',
  heroTrialNote: 'Chapter 1 of every course is free to try. No card required.',
  primaryCta: 'Start free',
  secondaryCta: 'Sign in',
  goals: [...GOALS] as string[],
  ecosystemHeading: 'Everything inside Forge',
  journeyHeading: 'One path from first line to job application.',
  mentorHeading: 'Stuck at 2 AM? Ask the Mentor.',
  closingHeadline: 'Your first chapter is waiting.',
  closingCta: 'Start free',
};

const SHELL_LANDING_DEFAULTS = {
  brandName: 'Forge',
  guestNav: {
    signInLabel: 'Sign in',
    signUpLabel: 'Start free',
  },
};

export default function LandingPage() {
  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();
  const { content: landingCms } = usePageCms('landing', LANDING_CMS_DEFAULTS);
  const { content: shellCms } = usePageCms('site_shell', SHELL_LANDING_DEFAULTS);
  const goalsList = Array.isArray(landingCms.goals) && landingCms.goals.length > 0 ? landingCms.goals : [...GOALS];
  const brandInitial = (shellCms.brandName || 'F').charAt(0).toUpperCase();
  const pageRef = useRef<HTMLDivElement | null>(null);
  const glowRef = useRef<HTMLDivElement | null>(null);
  const scrollRailRef = useRef<HTMLDivElement | null>(null);
  const heroTitleRef = useRef<HTMLHeadingElement | null>(null);
  const heatRailRef = useRef<HTMLDivElement | null>(null);
  const piecesGridRef = useRef<HTMLDivElement | null>(null);
  const journeyRef = useRef<HTMLElement | null>(null);
  const mentorSectionRef = useRef<HTMLDivElement | null>(null);
  const closeSectionRef = useRef<HTMLElement | null>(null);
  const closeTitleRef = useRef<HTMLHeadingElement | null>(null);
  const sparkTimersRef = useRef<number[]>([]);
  const heroCtaRef = useMagnetic<HTMLButtonElement>(0.24, 7);
  const closeCtaRef = useMagnetic<HTMLButtonElement>(0.24, 7);

  usePointerGlow(pageRef, glowRef);

  const shouldReduceMotion = Boolean(useReducedMotion());
  const [goalIdx, setGoalIdx] = useState(0);
  const [activeChapter, setActiveChapter] = useState(2);
  const [ran, setRan] = useState(false);
  const [stored, setStored] = useState(false);
  const [activeQ, setActiveQ] = useState(3);
  const [chat, setChat] = useState(0);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();

      mm.add('(prefers-reduced-motion: no-preference)', () => {
        // 1. Cross-browser scrubbed scroll progress hairline
        if (scrollRailRef.current && pageRef.current) {
          gsap.fromTo(
            scrollRailRef.current,
            { scaleX: 0 },
            {
              scaleX: 1,
              ease: 'none',
              scrollTrigger: {
                trigger: pageRef.current,
                start: 'top top',
                end: 'bottom bottom',
                scrub: 0.25,
              },
            },
          );
        }

        // 2. Coordinated hero timeline (monogram -> SplitText heading -> heat bar -> CTAs -> ecosystem strip)
        const heading = heroTitleRef.current;
        let split: SplitText | null = null;
        const heroTl = gsap.timeline({ defaults: { ease: PUBLIC_EASE } });

        heroTl.from('.fl-brand .fl-monogram', {
          scale: 0.86,
          rotation: -8,
          autoAlpha: 0.72,
          duration: 0.34,
          clearProps: 'transform,opacity,visibility',
        }, 0);

        if (heading) {
          split = SplitText.create(heading, { type: 'words' });
          heroTl.from(split.words, {
            yPercent: 28,
            autoAlpha: 0.72,
            duration: 0.48,
            stagger: 0.036,
            clearProps: 'transform,opacity,visibility',
          }, 0.04);
        }

        heroTl.from('[data-fl-hero-sub]', {
          y: 12,
          autoAlpha: 0.76,
          duration: MOTION_DURATION.marketing,
          stagger: 0.05,
          ease: PUBLIC_SOFT_EASE,
          clearProps: 'transform,opacity,visibility',
        }, 0.14);

        heroTl.from('.fl-ecosystem-item', {
          y: 8,
          autoAlpha: 0.72,
          duration: 0.3,
          stagger: 0.025,
          ease: PUBLIC_SOFT_EASE,
          clearProps: 'transform,opacity,visibility',
        }, 0.24);

        if (heatRailRef.current) {
          heroTl.from(heatRailRef.current, {
            scaleX: 0,
            transformOrigin: 'left center',
            duration: 0.56,
            ease: 'power2.out',
            clearProps: 'transform,transformOrigin',
          }, 0.16);
        }

        // 3. Hanging pieces entrance — center-out damped pendulum drop
        const grid = piecesGridRef.current;
        if (grid) {
          const drops = grid.querySelectorAll<HTMLElement>('.fl-drop');
          gsap.from(drops, {
            y: 26,
            autoAlpha: 0.72,
            duration: 0.56,
            stagger: { amount: 0.22, from: 'center' },
            ease: 'back.out(1.2)',
            clearProps: 'opacity,visibility',
            scrollTrigger: {
              trigger: grid,
              start: 'top 86%',
              once: true,
            },
          });
        }

        // 4. Journey spine line draw-in + step cascade
        const journeyEl = journeyRef.current;
        if (journeyEl) {
          const trackFill = journeyEl.querySelector('.fl-journey-track-fill');
          if (trackFill) {
            gsap.fromTo(
              trackFill,
              { scaleX: 0 },
              {
                scaleX: 1,
                ease: 'none',
                scrollTrigger: {
                  trigger: journeyEl,
                  start: 'top 78%',
                  end: 'bottom 68%',
                  scrub: 0.45,
                },
              },
            );
          }

          gsap.from(journeyEl.querySelectorAll('.fl-journey-step'), {
            y: 16,
            autoAlpha: 0.65,
            duration: 0.38,
            stagger: 0.06,
            ease: PUBLIC_EASE,
            clearProps: 'transform,opacity,visibility',
            scrollTrigger: {
              trigger: journeyEl.querySelector('.fl-journey-grid'),
              start: 'top 85%',
              once: true,
            },
          });
        }

        // 5. Mentor section reveal + gentle scroll parallax drift on chat stack
        const mentorEl = mentorSectionRef.current;
        if (mentorEl) {
          gsap.from(mentorEl.querySelectorAll('[data-fl-reveal]'), {
            y: 18,
            autoAlpha: 0.7,
            duration: 0.44,
            stagger: 0.08,
            ease: PUBLIC_EASE,
            clearProps: 'transform,opacity,visibility',
            scrollTrigger: {
              trigger: mentorEl,
              start: 'top 84%',
              once: true,
            },
          });

          const chatStack = mentorEl.querySelector('[data-fl-chat-stack]');
          if (chatStack) {
            gsap.fromTo(
              chatStack,
              { y: 18 },
              {
                y: -14,
                ease: 'none',
                scrollTrigger: {
                  trigger: mentorEl,
                  start: 'top bottom',
                  end: 'bottom top',
                  scrub: 0.7,
                },
              },
            );
          }
        }

        // 6. Closing frosted band SplitText headline + CTA pop
        let closeSplit: SplitText | null = null;
        const closeEl = closeSectionRef.current;
        if (closeEl) {
          const closeTl = gsap.timeline({
            defaults: { ease: PUBLIC_EASE },
            scrollTrigger: {
              trigger: closeEl,
              start: 'top 86%',
              once: true,
            },
          });
          if (closeTitleRef.current) {
            closeSplit = SplitText.create(closeTitleRef.current, { type: 'words' });
            closeTl.from(closeSplit.words, {
              yPercent: 24,
              autoAlpha: 0.74,
              duration: 0.44,
              stagger: 0.035,
              clearProps: 'transform,opacity,visibility',
            });
          }
          closeTl.from(closeEl.querySelectorAll('[data-fl-close-item]'), {
            y: 10,
            scale: 0.96,
            autoAlpha: 0.76,
            duration: 0.34,
            stagger: 0.05,
            clearProps: 'transform,opacity,visibility',
          }, '-=0.22');
        }

        return () => {
          split?.revert();
          closeSplit?.revert();
        };
      });

      // Desktop-only scroll-scrubbed depth parallax on hanging cords + pointer pendulum physics
      mm.add(`${MOTION_QUERIES.desktop} and (prefers-reduced-motion: no-preference)`, () => {
        const grid = piecesGridRef.current;
        if (!grid) return;

        const drops = Array.from(grid.querySelectorAll<HTMLElement>('.fl-drop'));
        const pieces = Array.from(grid.querySelectorAll<HTMLElement>('.fl-piece'));

        // Parallax depth using yPercent (independent from px y entrance tween so both compose cleanly)
        const depthPercents = [-3.5, 2, 6, 2, -3.5];
        const depthTweens = drops.map((drop, i) =>
          gsap.fromTo(
            drop,
            { yPercent: 0 },
            {
              yPercent: depthPercents[i] ?? 0,
              ease: 'none',
              scrollTrigger: {
                trigger: grid,
                start: 'top bottom',
                end: 'bottom top',
                scrub: 0.65,
              },
            },
          ),
        );

        const canHover = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
        const cleanups: Array<() => void> = [];
        let resetTimer: number | null = null;
        let velocitySt: ScrollTrigger | null = null;

        if (canHover) {
          const rotQuick = pieces.map((el) =>
            gsap.quickTo(el, 'rotation', { duration: 0.42, ease: PUBLIC_SOFT_EASE }),
          );
          const yQuick = pieces.map((el) =>
            gsap.quickTo(el, 'y', { duration: 0.3, ease: PUBLIC_SOFT_EASE }),
          );

          velocitySt = ScrollTrigger.create({
            trigger: grid,
            start: 'top bottom',
            end: 'bottom top',
            onUpdate: (self) => {
              const v = self.getVelocity();
              const tilt = Math.max(-3.6, Math.min(3.6, v * 0.0014));
              rotQuick.forEach((fn, i) => fn(tilt * (i % 2 === 0 ? 1 : -0.82)));
              if (resetTimer) window.clearTimeout(resetTimer);
              resetTimer = window.setTimeout(() => {
                rotQuick.forEach((fn) => fn(0));
              }, 110);
            },
          });

          drops.forEach((drop, idx) => {
            const onMove = (e: PointerEvent) => {
              const rect = drop.getBoundingClientRect();
              const relX = (e.clientX - (rect.left + rect.width / 2)) / Math.max(1, rect.width / 2);
              const angle = Math.max(-4.2, Math.min(4.2, relX * -3.6));
              rotQuick[idx](angle);
              yQuick[idx](7);
            };
            const onLeave = () => {
              rotQuick[idx](0);
              yQuick[idx](0);
            };
            drop.addEventListener('pointermove', onMove, { passive: true });
            drop.addEventListener('pointerleave', onLeave, { passive: true });
            cleanups.push(() => {
              drop.removeEventListener('pointermove', onMove);
              drop.removeEventListener('pointerleave', onLeave);
            });
          });
        }

        return () => {
          if (resetTimer) window.clearTimeout(resetTimer);
          velocitySt?.kill();
          depthTweens.forEach((t) => t.kill());
          cleanups.forEach((fn) => fn());
        };
      });

      return () => mm.revert();
    },
    { scope: pageRef },
  );

  useEffect(() => {
    trackPageView('/');
    if (isAuthenticated) {
      navigate('/dashboard', { replace: true });
    }
  }, [isAuthenticated, navigate]);

  useEffect(() => {
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
    const interval = window.setInterval(() => {
      if (calm.matches) return;
      setGoalIdx((prev) => (prev + 1) % goalsList.length);
    }, 2400);
    return () => window.clearInterval(interval);
  }, [goalsList.length]);

  useEffect(() => {
    const timers = sparkTimersRef.current;
    return () => {
      timers.forEach((id) => window.clearTimeout(id));
      timers.length = 0;
    };
  }, []);

  const getCoords = (e: React.MouseEvent<HTMLDivElement> | React.PointerEvent<HTMLDivElement>) => {
    const page = pageRef.current;
    if (!page) return [0, 0] as const;
    const r = page.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top] as const;
  };

  const handlePageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const page = pageRef.current;
    if (!page || !e.clientX || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return;
    }
    const target = e.target as HTMLElement;
    if (target.closest('button, a, #build-challenges')) return;
    const [x, y] = getCoords(e);
    SPARK_COLORS.forEach((color, i) => {
      const spark = document.createElement('i');
      spark.className = 'fl-spark';
      spark.style.cssText = `left:${x}px;top:${y}px;background:${color};z-index:6;--dx:${46 * Math.cos(i * 1.26)}px;--dy:${46 * Math.sin(i * 1.26)}px`;
      page.append(spark);
      const timer = window.setTimeout(() => {
        spark.remove();
      }, 450);
      sparkTimersRef.current.push(timer);
    });
  };

  return (
    <div ref={pageRef} id="page" className="fl-spec-root" onClick={handlePageClick}>
      <div ref={scrollRailRef} aria-hidden="true" className="fl-scroll-rail" />
      <div ref={glowRef} id="glow" className="fl-glow" aria-hidden="true" />

      {/* Band 1: Unified Frosted Hero (shares monogram, frosted wash & ink buttons with Sign In / Sign Up) */}
      <div className="fl-hero-wash">
        <div aria-hidden="true" className="fl-field-layer">
          <Suspense fallback={null}>
            <Antigravity
              colors={FORGE_PARTICLE_COLORS}
              colorMode="flow"
              count={1000}
              magnetRadius={18}
              ringRadius={16}
              particleSize={1}
              autoAnimate={true}
              clickRipple={true}
              lightMode={true}
            />
          </Suspense>
        </div>
        <div aria-hidden="true" className="fl-field-layer fl-hero-scrim" />
        <header className="fl-nav">
          <Link to="/" className="fl-brand">
            <span className="fl-monogram" aria-hidden="true">{brandInitial}</span>
            <span>{shellCms.brandName}</span>
          </Link>

          <nav aria-label="Primary" className="fl-nav-links">
            <a href="#features">Features</a>
            <a href="#build-challenges">Build your own</a>
            <a href="#workflow">Workflow</a>
            <Link to="/pricing">Pricing</Link>
          </nav>

          <div className="fl-nav-actions">
            <Link to="/signin" className="fl-nav-signin">
              {shellCms.guestNav.signInLabel}
            </Link>
            <Link to="/signup" className="fl-nav-cta">
              <span>{shellCms.guestNav.signUpLabel}</span>
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </header>

        <div
          style={{
            maxWidth: 1184,
            margin: '0 auto',
            padding: '28px 24px 36px',
            display: 'flex',
            flexWrap: 'wrap',
            gap: 32,
            alignItems: 'flex-end',
          }}
        >
          <h1
            ref={heroTitleRef}
            style={{
              flex: '2 1 540px',
              fontSize: 'clamp(44px, 7vw, 86px)',
              lineHeight: 0.94,
              fontWeight: 800,
            }}
          >
            {landingCms.heroHeadline}
          </h1>

          <p
            data-fl-hero-sub
            className="fl-goal-line"
            style={{
              flexBasis: '100%',
              order: 3,
              font: "500 clamp(21px, 3vw, 28px) 'Bricolage Grotesque', sans-serif",
            }}
          >
            <span>Today I want to </span>
            <br />
            <span
              id="goalLine"
              aria-live="off"
              className="fl-goal-slot"
              style={{
                borderBottomColor: SPARK_COLORS[goalIdx % SPARK_COLORS.length],
              }}
            >
              <AnimatePresence mode="wait" initial={false}>
                <motion.span
                  key={goalIdx % goalsList.length}
                  id="goal"
                  initial={shouldReduceMotion ? false : { opacity: 0, y: 7 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={shouldReduceMotion ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, y: -5, transition: { duration: MOTION_DURATION.micro, ease: MOTION_EASE.out } }}
                  transition={{ duration: MOTION_DURATION.ui, ease: MOTION_EASE.out }}
                  style={{ display: 'inline-block' }}
                >
                  {goalsList[goalIdx % goalsList.length]}
                </motion.span>
              </AnimatePresence>
            </span>
          </p>

          <div
            data-fl-hero-sub
            style={{
              flex: '1 1 320px',
              display: 'flex',
              flexDirection: 'column',
              gap: 16,
            }}
          >
            <p style={{ fontSize: 18, lineHeight: 1.55, color: '#393E59' }}>
              {landingCms.heroSubtitle}
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              <button
                ref={heroCtaRef}
                type="button"
                className="fl-cta-magnetic fl-btn-ink"
                onClick={() => navigate('/signup')}
              >
                <span>{landingCms.primaryCta}</span>
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
              <Link to="/routes/backend" className="fl-btn-outline">
                {landingCms.secondaryCta}
              </Link>
            </div>
            <p style={{ fontSize: 13, color: '#5A5F7A' }}>
              {landingCms.heroTrialNote}
            </p>
          </div>
        </div>

        {/* Monochrome ecosystem strip matching the Sign In / Sign Up right panel */}
        <div className="fl-ecosystem-strip" data-fl-hero-sub>
          <span className="fl-ecosystem-label">
            <CheckCircle2 className="h-3.5 w-3.5" style={{ color: '#1F7A55' }} aria-hidden="true" />
            {landingCms.ecosystemHeading}
          </span>
          <div className="fl-ecosystem-row">
            {ECOSYSTEM_MODULES.map(({ icon: Icon, label }) => (
              <span key={label} className="fl-ecosystem-item">
                <Icon className="h-3.5 w-3.5" style={{ opacity: 0.75 }} aria-hidden="true" />
                <span>{label}</span>
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Band 2: Signature Spectrum Rail & Interactive Five Hanging Pieces */}
      <div ref={heatRailRef} className="fl-heat" style={{ height: 14 }} />

      <section id="features" aria-label="Forge features">
        <p style={{ textAlign: 'center', padding: '16px 24px 12px', fontSize: 15, color: '#5A5F7A' }}>
          Take a closer look. Some of these pieces work.
        </p>

        <div ref={piecesGridRef} className="fl-pieces-grid">
          {/* Learn */}
          <div className="fl-drop fl-drop-1">
            <div className="fl-cord" style={{ background: '#F2C14E', color: '#C89212' }} />
            <div className="fl-piece" style={{ background: '#F2C14E', color: '#171A35' }}>
              <div className="fl-piece-head">
                <h3 style={{ fontSize: 26 }}>Learn</h3>
                <p style={{ fontSize: 14, lineHeight: 1.45 }}>Story-led chapters with quizzes.</p>
              </div>
              <div className="fl-piece-inset">
                {LEARN_CHAPTERS.map((name, idx) => {
                  const done = idx < activeChapter;
                  const current = idx === activeChapter;
                  return (
                    <button
                      key={name}
                      type="button"
                      onClick={() => setActiveChapter(idx)}
                      aria-pressed={current}
                      className={`fl-piece-row-btn${current ? ' is-active' : ''}`}
                    >
                      <span aria-hidden="true">{done ? '✓' : current ? '●' : '○'}</span>
                      <span>{name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Practise */}
          <div className="fl-drop fl-drop-2">
            <div className="fl-cord" style={{ background: '#E8954A', color: '#BD6920' }} />
            <div className="fl-piece" style={{ background: '#E8954A', color: '#171A35' }}>
              <div className="fl-piece-head">
                <h3 style={{ fontSize: 26 }}>Practise</h3>
                <p style={{ fontSize: 14, lineHeight: 1.45 }}>
                  Write code. The judge runs it right here.
                </p>
              </div>
              <div className="fl-piece-inset">
                <span style={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: 12 }}>
                  twoSum(nums, 9)
                </span>
                <br />
                ✓ Case 1 passed
                <br />
                ✓ Case 2 passed
                <br />
                <span
                  key={ran ? 'p' : 'w'}
                  id="case3"
                  className={ran ? 'fl-pop' : undefined}
                  style={{
                    display: 'inline-block',
                    fontWeight: ran ? 700 : 400,
                    color: ran ? '#1F7A55' : 'inherit',
                  }}
                >
                  {ran ? '✓ Case 3 passed' : '○ Case 3 waiting'}
                </span>
                <div style={{ marginTop: 8 }}>
                  <button
                    id="run"
                    type="button"
                    style={{
                      background: '#171A35',
                      color: '#fff',
                      border: 0,
                      borderRadius: 99,
                      padding: '0 16px',
                      minHeight: 40,
                      fontSize: 13,
                      width: '100%',
                    }}
                    onClick={() => setRan((prev) => !prev)}
                  >
                    {ran ? 'Run again' : 'Run tests'}
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Build */}
          <div className="fl-drop fl-drop-3">
            <div className="fl-cord" style={{ background: '#6B3FA0', color: '#4B2A73' }} />
            <div className="fl-piece" style={{ background: '#6B3FA0', color: '#fff' }}>
              <div className="fl-piece-head">
                <h3 style={{ fontSize: 26 }}>Build</h3>
                <p style={{ fontSize: 14, lineHeight: 1.45 }}>
                  Build a Calculator CLI or Habit Tracker App.
                </p>
              </div>
              <div className="fl-piece-inset">
                <b>Your Calculator CLI</b>
                <br />
                ✓ Parse arithmetic
                <br />
                ✓ Handle precedence
                <br />
                <button
                  id="store"
                  type="button"
                  aria-pressed={stored}
                  className={`fl-piece-row-btn${stored ? ' fl-pop' : ''}`}
                  style={{
                    marginTop: 4,
                    color: stored ? '#1F7A55' : '#171A35',
                    fontWeight: stored ? 700 : 500,
                    background: stored ? 'rgba(31, 122, 85, 0.10)' : 'rgba(23, 26, 53, 0.04)',
                  }}
                  onClick={() => setStored((prev) => !prev)}
                >
                  <span>{stored ? '✓ Handle edge cases' : '○ Edge cases (tap)'}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Test */}
          <div className="fl-drop fl-drop-4">
            <div className="fl-cord" style={{ background: '#2A63BC', color: '#1E4686' }} />
            <div className="fl-piece" style={{ background: '#2A63BC', color: '#fff' }}>
              <div className="fl-piece-head">
                <h3 style={{ fontSize: 26 }}>Test</h3>
                <p style={{ fontSize: 14, lineHeight: 1.45 }}>
                  Timed test series, like the real exam.
                </p>
              </div>
              <div className="fl-piece-inset">
                <b style={{ display: 'block', marginBottom: 6 }}>Question palette</b>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(5, 1fr)',
                    gap: 5,
                  }}
                >
                  {PALETTE_NUMS.map((n) => {
                    const bg =
                      n === activeQ
                        ? '#F2C14E'
                        : n < activeQ
                          ? '#BDE8D0'
                          : '#E6E9F0';
                    return (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setActiveQ(n)}
                        aria-label={`Question ${n}`}
                        aria-pressed={n === activeQ}
                        className="fl-palette-btn"
                        style={{ background: bg }}
                      >
                        {n}
                      </button>
                    );
                  })}
                </div>
                <span style={{ display: 'block', marginTop: 8, fontSize: 12, color: '#5A5F7A' }}>
                  Viewing Q{activeQ} · {activeQ - 1} answered
                </span>
              </div>
            </div>
          </div>

          {/* Get hired */}
          <div className="fl-drop fl-drop-5">
            <div className="fl-cord" style={{ background: '#A9D3EF', color: '#4E8FB8' }} />
            <div className="fl-piece" style={{ background: '#A9D3EF', color: '#171A35' }}>
              <div className="fl-piece-head">
                <h3 style={{ fontSize: 26 }}>Get hired</h3>
                <p style={{ fontSize: 14, lineHeight: 1.45 }}>
                  Certificates, portfolio, resume and jobs.
                </p>
              </div>
              <div className="fl-piece-inset">
                <b>Your profile</b>
                <br />
                ✓ Verified certificate
                <br />
                ✓ Public portfolio link
                <br />✓ ATS resume builder
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Band 3 & 4: CodeCrafters-inspired dark terminal showcase + frosted modes/callout section */}
      <BuildShowcaseSection />

      {/* Band 5: Complete Platform Journey Spine */}
      <section ref={journeyRef} className="fl-journey-section" aria-labelledby="journey-heading">
        <div className="fl-container">
          <h2 id="journey-heading" className="fl-journey-title">
            {landingCms.journeyHeading}
          </h2>
          <p className="fl-journey-sub">
            No scattered tabs. Progress carries across chapters, practice, projects, mocks, and your resume.
          </p>
          <div className="fl-journey-wrap">
            <div aria-hidden="true" className="fl-journey-track">
              <div className="fl-journey-track-fill" />
            </div>
            <div className="fl-journey-grid">
              {JOURNEY_STEPS.map((s) => (
                <div
                  key={s.num}
                  className="fl-journey-step"
                  style={{ '--j-color': s.color } as React.CSSProperties}
                >
                  <span className="fl-journey-num">{s.num}</span>
                  <h3>{s.title}</h3>
                  <p>{s.body}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Band 6: Interactive Mentor Section */}
      <div ref={mentorSectionRef} style={{ background: '#171A35', color: '#fff', padding: '88px 24px' }}>
        <div
          style={{
            maxWidth: 1120,
            margin: '0 auto',
            display: 'flex',
            flexWrap: 'wrap',
            gap: 48,
            alignItems: 'center',
          }}
        >
          <div data-fl-reveal style={{ flex: '1 1 360px' }}>
            <h2 style={{ fontSize: 'clamp(36px, 5vw, 52px)', lineHeight: 1 }}>
              {landingCms.mentorHeading}
            </h2>
            <p style={{ marginTop: 20, fontSize: 18, lineHeight: 1.6, color: '#C9CDE4' }}>
              It nudges you to the next step, so the solution is still yours.
            </p>
          </div>
          <div
            data-fl-reveal
            data-fl-chat-stack
            style={{
              flex: '1 1 420px',
              display: 'flex',
              flexDirection: 'column',
              gap: 14,
              fontSize: 16,
              lineHeight: 1.5,
            }}
          >
            <p
              style={{
                alignSelf: 'flex-end',
                background: '#2A63BC',
                padding: '14px 20px',
                borderRadius: '20px 20px 4px 20px',
              }}
            >
              My two sum is too slow.
            </p>
            <p
              hidden={chat < 1}
              className="fl-msg"
              style={{
                background: '#fff',
                color: '#171A35',
                padding: '14px 20px',
                borderRadius: '20px 20px 20px 4px',
                maxWidth: 420,
              }}
            >
              You check every pair. What could you remember while passing through once?
            </p>
            <p
              hidden={chat < 2}
              className="fl-msg"
              style={{
                alignSelf: 'flex-end',
                background: '#2A63BC',
                padding: '14px 20px',
                borderRadius: '20px 20px 4px 20px',
              }}
            >
              The numbers I’ve seen… a hash map?
            </p>
            <p
              hidden={chat < 3}
              className="fl-msg"
              style={{
                background: '#F2C14E',
                color: '#171A35',
                padding: '14px 20px',
                borderRadius: '20px 20px 20px 4px',
                alignSelf: 'flex-start',
              }}
            >
              Exactly. Try it and run the tests.
            </p>
            <button
              id="reply"
              type="button"
              style={{
                alignSelf: 'center',
                background: 'none',
                color: '#fff',
                border: '1.5px solid #5C6390',
                borderRadius: 10,
                padding: '0 22px',
              }}
              onClick={() => setChat((prev) => (prev + 1) % 4)}
            >
              {REPLY_LABELS[chat]}
            </button>
          </div>
        </div>
      </div>

      {/* Band 7: Closing CTA inside Auth-Matched Frosted Wash */}
      <section ref={closeSectionRef} className="fl-close-band">
        <div aria-hidden="true" className="fl-field-layer">
          <Suspense fallback={null}>
            <Antigravity
              colors={FORGE_PARTICLE_COLORS}
              colorMode="flow"
              count={1000}
              magnetRadius={18}
              ringRadius={16}
              particleSize={1}
              autoAnimate={true}
              clickRipple={true}
              lightMode={true}
            />
          </Suspense>
        </div>
        <div style={{ maxWidth: 680, margin: '0 auto' }}>
          <h2 ref={closeTitleRef} style={{ fontSize: 'clamp(36px, 5.5vw, 58px)', lineHeight: 1.02, fontWeight: 800 }}>
            {landingCms.closingHeadline}
          </h2>
          <p data-fl-close-item style={{ marginTop: 14, fontSize: 16, lineHeight: 1.6, color: '#5A5F7A' }}>
            {landingCms.heroTrialNote}
          </p>
          <div data-fl-close-item style={{ marginTop: 28, display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 12 }}>
            <button
              ref={closeCtaRef}
              type="button"
              className="fl-cta-magnetic fl-btn-ink"
              onClick={() => navigate('/signup')}
            >
              <span>{landingCms.closingCta}</span>
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
            <Link to="/signin" className="fl-btn-outline">
              {shellCms.guestNav.signInLabel}
            </Link>
          </div>
        </div>
      </section>

      {/* Clean Footer — live routes only */}
      <footer className="fl-footer">
        <div className="fl-container fl-footer-inner">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span className="fl-monogram" style={{ width: 26, height: 26, fontSize: 13 }} aria-hidden="true">
              {brandInitial}
            </span>
            <span>© {new Date().getFullYear()} {shellCms.brandName}</span>
          </div>
          <div className="fl-footer-links">
            <a href="#features">Features</a>
            <a href="#build-challenges">Build Challenges</a>
            <Link to="/pricing">Pricing</Link>
            <Link to="/signin">Sign in</Link>
            <Link to="/signup">Start free</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
