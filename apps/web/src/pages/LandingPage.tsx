import { useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Award,
  BookOpen,
  Briefcase,
  Check,
  Code2,
  GitBranch,
  Layers,
  Shield,
  Sparkles,
  Terminal,
  X,
  Zap,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useSiteConfig } from '@/context/SiteConfigContext';
import { trackPageView } from '@/lib/analytics';
import { useApiQuery } from '@/hooks/useApi';
import { ForgeMark, PublicHeader } from '@/components/PublicHeader';
import { WorkspacePreview } from '@/components/landing/WorkspacePreview';
import { gsap, MOTION_QUERIES, PUBLIC_EASE, PUBLIC_SOFT_EASE, ScrollTrigger, SplitText, useGSAP } from '@/lib/gsap';

const painPoints = [
  { bad: 'YouTube has 500 videos — no structure', sub: 'You watch for hours without knowing what comes next.' },
  { bad: 'LeetCode is a maze without guidance', sub: 'Random grinding builds frustration, not intuition.' },
  { bad: 'Certificates nobody recognizes', sub: 'Completion PDFs fail when an interviewer asks you to build.' },
];

const pillars = [
  {
    step: '01',
    icon: BookOpen,
    title: 'Learn',
    desc: 'Structured courses with story-driven chapters, quizzes, and clear explanations.',
    tone: 'bg-primary text-primary-foreground',
    accentBar: 'bg-primary',
    badge: 'Career paths',
  },
  {
    step: '02',
    icon: Code2,
    title: 'Build',
    desc: 'Hands-on systems challenges — build Redis, Git, and HTTP servers from scratch.',
    tone: 'bg-success text-success-foreground',
    accentBar: 'bg-success',
    badge: 'Docker verified',
  },
  {
    step: '03',
    icon: Award,
    title: 'Certify',
    desc: 'Earn verifiable branded certificates you can share on LinkedIn and your resume.',
    tone: 'gradient-golden text-reward-foreground',
    accentBar: 'gradient-golden',
    badge: 'Verifiable',
  },
  {
    step: '04',
    icon: Briefcase,
    title: 'Get Hired',
    desc: 'Resume builder, job board, apprenticeships, and placement readiness tools.',
    tone: 'bg-primary text-primary-foreground',
    accentBar: 'bg-primary',
    badge: 'Career tools',
  },
];

export default function LandingPage() {
  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();
  const config = useSiteConfig();
  const pageRef = useRef<HTMLDivElement>(null);
  const railFillRef = useRef<HTMLDivElement>(null);
  const heroTitleRef = useRef<HTMLHeadingElement>(null);

  // Live pricing — never hardcode prices, they must match what checkout actually charges.
  const { data: plansData, isError: plansError } = useApiQuery<any[]>(['landing-plans'], '/plans', { retry: 1 });
  const activePlans = Array.isArray(plansData) ? plansData : ((plansData as any)?.data || []);
  const freePlan = activePlans.find(
    (p: any) => p.slug === 'free' || ((p.price_monthly ?? 0) === 0 && (p.price_annual ?? 0) === 0),
  );
  const proPlan =
    activePlans.find((p: any) => p.slug === 'pro') ||
    activePlans.find((p: any) => p.is_highlighted) ||
    activePlans.find((p: any) => (p.price_monthly ?? 0) > 0 || (p.price_annual ?? 0) > 0);

  const monthlyPriceDisplay = proPlan?.price_monthly
    ? Math.round(proPlan.price_monthly / 100).toLocaleString('en-IN')
    : null;
  const annualPriceDisplay = proPlan?.price_annual
    ? Math.round(proPlan.price_annual / 100).toLocaleString('en-IN')
    : null;
  const annualPerMonthDisplay = proPlan?.price_annual
    ? Math.round(proPlan.price_annual / 100 / 12).toLocaleString('en-IN')
    : null;

  const freeFeatures: string[] =
    Array.isArray(freePlan?.features_copy) && freePlan.features_copy.length > 0
      ? freePlan.features_copy.filter((f: unknown): f is string => typeof f === 'string').slice(0, 4)
      : [
          'Chapter 1 free preview per course',
          '3 build challenges',
          '5 AI queries per day',
          'Progress tracking',
        ];
  const proFeatures: string[] =
    Array.isArray(proPlan?.features_copy) && proPlan.features_copy.length > 0
      ? proPlan.features_copy.filter((f: unknown): f is string => typeof f === 'string').slice(0, 5)
      : [
          'All courses + all chapters',
          'Unlimited AI coaching',
          'Unlimited build challenges',
          'Certificates + Resume builder',
          'Weekly progress support',
        ];

  useEffect(() => {
    trackPageView('/');
    if (isAuthenticated) {
      navigate('/dashboard', { replace: true });
    }
  }, [isAuthenticated, navigate]);

  const { contextSafe } = useGSAP(
    () => {
      const root = pageRef.current;
      if (!root) return;

      const mm = gsap.matchMedia();

      mm.add(
        {
          isDesktop: MOTION_QUERIES.desktop,
          isMobile: MOTION_QUERIES.mobile,
          reduceMotion: MOTION_QUERIES.reduceMotion,
        },
        (context) => {
          const { isDesktop, reduceMotion } = context.conditions || {};
          if (reduceMotion) {
            if (railFillRef.current) {
              gsap.set(railFillRef.current, { scaleX: 1 });
            }
            return;
          }

          // ── Hero entrance timeline (immediate readability; subtle editorial lift) ──
          const heroTl = gsap.timeline({ defaults: { ease: PUBLIC_EASE } });

          heroTl.from('[data-hero-eyebrow]', {
            y: 12,
            autoAlpha: 0,
            duration: 0.45,
            clearProps: 'transform,opacity,visibility',
          });

          if (heroTitleRef.current && isDesktop) {
            SplitText.create(heroTitleRef.current, {
              type: 'lines',
              mask: 'lines',
              autoSplit: true,
              aria: 'auto',
              onSplit(self) {
                return gsap.from(self.lines, {
                  yPercent: 105,
                  duration: 0.72,
                  stagger: 0.08,
                  ease: PUBLIC_EASE,
                  clearProps: 'transform',
                });
              },
            });
          } else if (heroTitleRef.current) {
            heroTl.from(
              heroTitleRef.current,
              { y: 14, autoAlpha: 0.85, duration: 0.5, clearProps: 'transform,opacity,visibility' },
              0.05,
            );
          }

          heroTl
            .from(
              '[data-hero-copy]',
              { y: 14, autoAlpha: 0, duration: 0.55, stagger: 0.07, clearProps: 'transform,opacity,visibility' },
              0.18,
            )
            .from(
              '[data-hero-preview]',
              {
                y: isDesktop ? 24 : 14,
                scale: isDesktop ? 0.98 : 1,
                autoAlpha: 0.9,
                duration: 0.75,
                ease: PUBLIC_EASE,
                clearProps: 'transform,opacity,visibility',
              },
              0.14,
            );

          // ── Pain-to-promise connector line draw ──
          const connector = root.querySelector('[data-connector-line]');
          if (connector) {
            gsap.fromTo(
              connector,
              { scaleX: 0 },
              {
                scaleX: 1,
                ease: 'none',
                transformOrigin: 'left center',
                scrollTrigger: {
                  trigger: connector,
                  start: 'top 88%',
                  end: 'top 52%',
                  scrub: isDesktop ? 0.4 : false,
                  once: true,
                },
              },
            );
          }

          // ── 4-Stage Foundry Journey scrubbed progress rail (desktop only) ──
          if (isDesktop && railFillRef.current) {
            gsap.fromTo(
              railFillRef.current,
              { scaleX: 0 },
              {
                scaleX: 1,
                ease: 'none',
                transformOrigin: 'left center',
                scrollTrigger: {
                  trigger: '#features',
                  start: 'top 72%',
                  end: 'center 42%',
                  scrub: 0.55,
                },
              },
            );
          } else if (railFillRef.current) {
            gsap.set(railFillRef.current, { scaleX: 1 });
          }

          // ── Batched scroll reveals — once: true so fast scrolls never hide content ──
          ScrollTrigger.batch('[data-reveal]', {
            start: 'top 88%',
            once: true,
            onEnter: (batch) => {
              gsap.from(batch, {
                y: isDesktop ? 20 : 12,
                autoAlpha: 0,
                duration: isDesktop ? 0.55 : 0.38,
                stagger: { each: 0.07, amount: 0.28 },
                ease: PUBLIC_SOFT_EASE,
                clearProps: 'transform,opacity,visibility',
              });
            },
          });

          // ── Subtle hero parallax depth on desktop only ──
          if (isDesktop) {
            gsap.to('[data-hero-preview]', {
              y: -18,
              ease: 'none',
              scrollTrigger: {
                trigger: '[data-hero-section]',
                start: 'top top',
                end: 'bottom top',
                scrub: 0.5,
              },
            });
          }
        },
      );

      return () => mm.revert();
    },
    { scope: pageRef },
  );

  const handleAnchorScroll = contextSafe((e: React.MouseEvent<HTMLAnchorElement>, selector: string) => {
    const target = document.querySelector(selector);
    if (!target) return;
    e.preventDefault();
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion) {
      target.scrollIntoView({ behavior: 'auto' });
      return;
    }
    gsap.to(window, {
      duration: 0.75,
      ease: PUBLIC_SOFT_EASE,
      scrollTo: { y: target, offsetY: 72 },
    });
  });

  const heroTitle = config.hero_title || 'From Confused Beginner to Hired Developer.';
  const heroSubtitle =
    config.hero_subtitle || 'Learn, practice, and build real-world projects to get placement-ready.';

  return (
    <div ref={pageRef} className="min-h-screen overflow-x-clip bg-background font-sans text-foreground">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[60] focus:rounded-lg focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-primary-foreground"
      >
        Skip to main content
      </a>

      <PublicHeader />

      <main id="main-content" tabIndex={-1} className="focus:outline-none">
        {/* Hero — Warm Foundry Daylight + Blueprint Grid + Live Flip Workspace */}
        <section
          data-hero-section
          className="bg-foundry-hero relative border-b border-border/60 px-4 py-12 sm:px-6 sm:py-16 lg:py-24"
        >
          <div aria-hidden="true" className="bg-foundry-grid pointer-events-none absolute inset-0" />

          <div className="relative z-10 mx-auto grid max-w-6xl items-center gap-10 lg:grid-cols-12 lg:gap-12">
            <div className="min-w-0 text-center lg:col-span-6 lg:text-left">
              <div
                data-hero-eyebrow
                className="mb-5 inline-flex items-center gap-2 rounded-full border border-reward/30 bg-reward/10 px-3.5 py-1.5 text-xs font-bold text-reward-text"
              >
                <span className="h-2 w-2 rounded-full bg-reward" aria-hidden="true" />
                Built for Indian engineering students
              </div>

              <h1
                ref={heroTitleRef}
                className="font-display text-3xl font-extrabold leading-[1.06] tracking-tight text-foreground sm:text-5xl lg:text-[3.4rem]"
              >
                {heroTitle}
              </h1>

              <p
                data-hero-copy
                className="mx-auto mt-4 max-w-xl text-balance text-base leading-relaxed text-muted-foreground sm:mt-5 sm:text-lg lg:mx-0"
              >
                {heroSubtitle}
              </p>

              <div
                data-hero-copy
                className="mt-7 flex flex-col items-stretch gap-3 sm:mt-8 sm:flex-row sm:items-center sm:justify-center lg:justify-start"
              >
                <Link
                  to="/signup"
                  className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-primary px-6 py-3 text-sm font-bold text-primary-foreground shadow-[0_10px_28px_-8px_hsl(var(--primary)/0.5)] transition-transform duration-150 hover:-translate-y-0.5 hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 sm:w-auto sm:px-7 sm:py-3.5 sm:text-base"
                >
                  Start Free — No Credit Card
                  <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </Link>
                <a
                  href="#features"
                  onClick={(e) => handleAnchorScroll(e, '#features')}
                  className="inline-flex min-h-12 w-full items-center justify-center rounded-2xl border border-border bg-card px-5 py-3 text-sm font-semibold text-foreground shadow-sm transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:w-auto sm:px-6 sm:py-3.5 sm:text-base"
                >
                  See how it works
                </a>
              </div>

              <div
                data-hero-copy
                className="mt-5 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-xs font-medium text-muted-foreground lg:justify-start"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Shield className="h-3.5 w-3.5 shrink-0 text-success-text" aria-hidden="true" />
                  Free forever tier included
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-primary" aria-hidden="true" />
                  Learn
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-success" aria-hidden="true" />
                  Build
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-reward" aria-hidden="true" />
                  Certify
                </span>
              </div>
            </div>

            <div data-hero-preview className="min-w-0 lg:col-span-6">
              <WorkspacePreview />
            </div>
          </div>
        </section>

        {/* Pain Points → Resolution */}
        <section className="border-b border-border/60 bg-secondary/45 px-4 py-14 sm:px-6 sm:py-20">
          <div className="mx-auto max-w-5xl">
            <div data-reveal className="mb-10 max-w-2xl">
              <p className="mb-2 text-xs font-bold uppercase tracking-widest text-reward-text">
                Why self-study stalls
              </p>
              <h2 className="font-display text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl">
                Sound familiar?
              </h2>
              <p className="mt-2 text-sm text-muted-foreground sm:text-base">
                Three friction points slow down almost every engineering student. Forge replaces all three with one clear track.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-3 md:gap-5">
              {painPoints.map((point) => (
                <div
                  key={point.bad}
                  data-reveal
                  className="rounded-2xl border border-border/80 bg-card p-5 shadow-[var(--shadow-card)] sm:p-6"
                >
                  <div className="mb-3 inline-flex items-center gap-2 rounded-full bg-destructive/10 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-destructive">
                    <X className="h-3.5 w-3.5" aria-hidden="true" /> Problem
                  </div>
                  <p className="font-display text-base font-bold text-foreground">{point.bad}</p>
                  <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground sm:text-sm">{point.sub}</p>
                </div>
              ))}
            </div>

            <div
              data-connector-line
              aria-hidden="true"
              className="mt-7 h-[2px] w-full rounded-full"
              style={{
                background:
                  'linear-gradient(90deg, hsl(var(--destructive) / 0.45), hsl(var(--primary)), hsl(var(--success)))',
              }}
            />

            <div
              data-reveal
              className="mt-5 flex flex-col items-start justify-between gap-4 rounded-2xl border border-success/30 bg-card px-5 py-4 shadow-sm sm:flex-row sm:items-center sm:px-6"
            >
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-success text-success-foreground">
                  <Check className="h-5 w-5" strokeWidth={2.5} aria-hidden="true" />
                </span>
                <p className="text-sm font-bold text-foreground sm:text-base">
                  Forge solves all three — structured paths, verified builds, and real career tools in one workspace.
                </p>
              </div>
              <Link
                to="/signup"
                className="shrink-0 text-sm font-bold text-primary hover:underline"
              >
                Try it free →
              </Link>
            </div>
          </div>
        </section>

        {/* 4-Stage Foundry Journey with scrubbed ScrollTrigger rail */}
        <section id="features" className="px-4 py-14 sm:px-6 sm:py-20 lg:py-24">
          <div className="mx-auto max-w-6xl">
            <div data-reveal className="mb-10 text-center sm:mb-14">
              <p className="mb-2 text-xs font-bold uppercase tracking-widest text-primary">
                The Forge path
              </p>
              <h2 className="font-display text-2xl font-extrabold tracking-tight text-foreground sm:text-4xl">
                Everything you need. One platform.
              </h2>
              <p className="mx-auto mt-3 max-w-xl text-sm text-muted-foreground sm:text-base">
                Learn → Build → Certify → Get Hired. Every stage feeds your placement readiness score.
              </p>
            </div>

            {/* Progress Rail */}
            <div className="mb-6 hidden lg:block" aria-hidden="true">
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-secondary">
                <div
                  ref={railFillRef}
                  className="h-full w-full origin-left rounded-full"
                  style={{
                    background:
                      'linear-gradient(90deg, hsl(var(--primary)) 0%, hsl(var(--success)) 35%, hsl(var(--reward)) 68%, hsl(var(--primary)) 100%)',
                  }}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {pillars.map((pillar) => (
                <article
                  key={pillar.title}
                  data-reveal
                  className="group flex flex-col overflow-hidden rounded-2xl border border-border/80 bg-card shadow-[var(--shadow-card)] transition-transform duration-200 hover:-translate-y-1 hover:shadow-[var(--shadow-card-hover)]"
                >
                  <div className={`h-1 w-full ${pillar.accentBar}`} aria-hidden="true" />
                  <div className="flex flex-1 flex-col p-6">
                    <div className="mb-5 flex items-center justify-between">
                      <div className={`flex h-11 w-11 items-center justify-center rounded-xl shadow-sm ${pillar.tone}`}>
                        <pillar.icon className="h-5 w-5" aria-hidden="true" />
                      </div>
                      <span className="font-display text-2xl font-bold text-muted-foreground/45 tabular-nums">
                        {pillar.step}
                      </span>
                    </div>
                    <span className="mb-2.5 inline-flex w-fit rounded-full bg-secondary px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      {pillar.badge}
                    </span>
                    <h3 className="mb-2 font-display text-lg font-bold text-foreground">{pillar.title}</h3>
                    <p className="text-sm leading-relaxed text-muted-foreground">{pillar.desc}</p>
                  </div>
                </article>
              ))}
            </div>

            {/* Compact Foundry Mode Highlights */}
            <div className="mt-8 grid grid-cols-1 gap-5 lg:grid-cols-3">
              <div
                data-reveal
                className="flex flex-col justify-between rounded-2xl border border-primary/20 bg-gradient-to-br from-primary/[0.07] via-card to-card p-6 lg:col-span-2"
              >
                <div>
                  <div className="mb-3 inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-2.5 py-1 text-[11px] font-bold text-primary">
                    <Layers className="h-3.5 w-3.5" aria-hidden="true" /> Guided learning &amp; AI mentor
                  </div>
                  <h3 className="font-display text-xl font-bold text-foreground sm:text-2xl">
                    Don&apos;t memorize solutions — understand the pattern behind them.
                  </h3>
                  <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted-foreground">
                    Every chapter pairs intuitive walkthroughs, interactive checks, and contextual hints so you build problem-solving recall that holds up in live interviews.
                  </p>
                </div>
                <div className="mt-5 flex flex-wrap gap-2 text-xs font-semibold">
                  <span className="rounded-lg border border-border bg-card px-3 py-1.5 text-foreground">
                    Story-driven chapters
                  </span>
                  <span className="rounded-lg border border-border bg-card px-3 py-1.5 text-foreground">
                    Timed mock tests
                  </span>
                  <span className="rounded-lg border border-border bg-card px-3 py-1.5 text-foreground">
                    Weak-topic tracking
                  </span>
                </div>
              </div>

              <div
                data-reveal
                className="flex flex-col justify-between rounded-2xl border border-success/25 bg-gradient-to-br from-success/[0.08] via-card to-card p-6"
              >
                <div>
                  <div className="mb-3 inline-flex items-center gap-1.5 rounded-full bg-success/10 px-2.5 py-1 text-[11px] font-bold text-success-text">
                    <Terminal className="h-3.5 w-3.5" aria-hidden="true" /> Build Haven
                  </div>
                  <h3 className="font-display text-xl font-bold text-foreground">
                    Proof beats claims.
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                    Clone a starter repo, push commits, and pass real stage checks in isolated containers.
                  </p>
                </div>
                <div className="mt-5 inline-flex items-center gap-2 font-mono text-xs font-semibold text-success-text">
                  <GitBranch className="h-4 w-4" aria-hidden="true" />
                  git push forge master
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Pricing Tease — live /plans */}
        <section id="pricing" className="border-y border-border/60 bg-secondary/45 px-4 py-14 sm:px-6 sm:py-20">
          <div className="mx-auto max-w-4xl">
            <div data-reveal className="mb-10 text-center sm:mb-12">
              <p className="mb-2 text-xs font-bold uppercase tracking-widest text-reward-text">
                Transparent pricing
              </p>
              <h2 className="font-display text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl">
                Start free. Upgrade when you&apos;re ready.
              </h2>
              <p className="mt-2 text-sm text-muted-foreground sm:text-base">
                No credit card required. Generous free tier.
              </p>
            </div>

            <div className="mx-auto grid max-w-2xl grid-cols-1 gap-5 sm:grid-cols-2">
              {/* Free */}
              <div
                data-reveal
                className="flex flex-col rounded-2xl border border-border bg-card p-6 shadow-[var(--shadow-card)]"
              >
                <p className="mb-1 text-xs font-bold uppercase tracking-widest text-muted-foreground">Free</p>
                <p className="mb-5 font-display text-3xl font-extrabold text-foreground tabular-nums">
                  ₹0 <span className="text-sm font-medium text-muted-foreground">forever</span>
                </p>
                <ul className="mb-6 flex-1 space-y-2.5 text-sm text-muted-foreground">
                  {freeFeatures.map((line) => (
                    <li key={line} className="flex items-start gap-2.5">
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-success-text" aria-hidden="true" />
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>
                <Link
                  to="/signup"
                  className="inline-flex min-h-11 w-full items-center justify-center rounded-xl border border-border bg-secondary py-3 text-sm font-bold text-foreground transition-colors hover:bg-secondary/75"
                >
                  Get Started
                </Link>
              </div>

              {/* Pro */}
              <div
                data-reveal
                className="relative flex flex-col overflow-hidden rounded-2xl bg-primary p-6 text-primary-foreground shadow-[0_18px_40px_-14px_hsl(var(--primary)/0.55)]"
              >
                <div className="gradient-golden absolute right-3 top-3 inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-reward-foreground shadow-sm">
                  <Sparkles className="h-3 w-3" aria-hidden="true" /> Most Popular
                </div>
                <p className="mb-1 text-xs font-bold uppercase tracking-widest text-primary-foreground/85">Pro</p>
                <p className="mb-1 font-display text-3xl font-extrabold tabular-nums">
                  {annualPerMonthDisplay
                    ? `₹${annualPerMonthDisplay}`
                    : monthlyPriceDisplay
                      ? `₹${monthlyPriceDisplay}`
                      : '—'}
                  <span className="text-sm font-medium text-primary-foreground/85">/mo</span>
                </p>
                <p className="mb-5 text-xs text-primary-foreground/90">
                  {annualPriceDisplay
                    ? `₹${annualPriceDisplay}/year billed annually${monthlyPriceDisplay ? ` · ₹${monthlyPriceDisplay}/mo monthly` : ''}`
                    : 'See pricing page for billing options'}
                </p>
                <ul className="mb-6 flex-1 space-y-2.5 text-sm text-primary-foreground/95">
                  {proFeatures.map((line) => (
                    <li key={line} className="flex items-start gap-2.5">
                      <Check className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>
                <Link
                  to="/pricing"
                  className="inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-white py-3 text-sm font-bold text-primary shadow-sm transition-colors hover:bg-white/95"
                >
                  View Pro Plans
                </Link>
              </div>
            </div>

            <p className="mt-5 text-center text-xs text-muted-foreground">
              7-day money-back guarantee. Cancel anytime. Your progress is always saved.
            </p>
            {plansError && (
              <p role="alert" className="mt-2 text-center text-xs text-muted-foreground">
                Live plan prices are temporarily unavailable — open the pricing page to retry.
              </p>
            )}
          </div>
        </section>

        {/* Referral Teaser — warm golden-ember Foundry band */}
        <section className="px-4 py-12 sm:px-6 sm:py-16">
          <div className="mx-auto max-w-3xl">
            <div
              data-reveal
              className="flex flex-col items-center gap-4 rounded-2xl border border-reward/30 bg-gradient-to-br from-reward/[0.11] via-card to-primary/[0.04] p-7 text-center shadow-[var(--shadow-card)] sm:flex-row sm:justify-between sm:p-8 sm:text-left"
            >
              <div className="flex flex-col items-center gap-3 sm:flex-row sm:items-start">
                <div className="gradient-golden flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-reward-foreground shadow-sm">
                  <Zap className="h-6 w-6" aria-hidden="true" />
                </div>
                <div>
                  <h2 className="font-display text-xl font-extrabold text-foreground sm:text-2xl">
                    Refer a friend → You both learn free
                  </h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Earn referral rewards when friends upgrade. Withdraw directly to UPI once eligible.
                  </p>
                </div>
              </div>
              <Link
                to="/signup"
                className="inline-flex min-h-11 w-full shrink-0 items-center justify-center gap-1.5 rounded-xl bg-primary px-6 py-3 text-sm font-bold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 sm:w-auto"
              >
                Create Free Account <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </section>

        {/* Closing CTA — bold Foundry Navy architectural statement */}
        <section className="px-4 pb-16 pt-2 sm:px-6 sm:pb-20">
          <div
            data-reveal
            className="relative mx-auto max-w-5xl overflow-hidden rounded-3xl border border-slate-800 bg-slate-950 px-6 py-14 text-center text-white shadow-xl sm:px-12 sm:py-16"
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  'radial-gradient(ellipse 55% 65% at 15% 0%, hsl(34 100% 52% / 0.22), transparent 65%), radial-gradient(ellipse 55% 65% at 90% 100%, hsl(217 91% 60% / 0.26), transparent 65%)',
              }}
            />
            <div className="relative z-10 mx-auto max-w-2xl">
              <h2 className="font-display text-2xl font-extrabold tracking-tight sm:text-4xl">
                Ready to forge your future?
              </h2>
              <p className="mt-3 text-sm text-slate-300 sm:text-base">
                Start free today and build a placement-ready engineering profile with real proof.
              </p>
              <Link
                to="/signup"
                className="gradient-golden mt-7 inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl px-8 py-3.5 text-base font-extrabold text-reward-foreground shadow-[0_12px_30px_-8px_hsl(34_100%_50%/0.5)] transition-transform duration-150 hover:-translate-y-0.5 sm:px-10 sm:py-4 sm:text-lg"
              >
                Start Your Journey — Free
                <ArrowRight className="h-5 w-5" aria-hidden="true" />
              </Link>
              <p className="mt-3 text-xs text-slate-400">
                No credit card required. Free forever tier included.
              </p>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-border/80 bg-card px-4 py-8 sm:px-6">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 sm:flex-row">
          <div className="text-center sm:text-left">
            <Link to="/" className="inline-flex items-center gap-2 py-1 font-display text-lg font-bold text-foreground">
              <ForgeMark className="h-6 w-6" />
              <span>FORGE</span>
            </Link>
            <p className="mt-0.5 text-xs text-muted-foreground">From zero to hired. One forge at a time.</p>
          </div>
          <nav
            aria-label="Footer"
            className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs font-medium text-muted-foreground"
          >
            <a href="#features" onClick={(e) => handleAnchorScroll(e, '#features')} className="py-1 transition-colors hover:text-foreground">
              Features
            </a>
            <Link to="/pricing" className="py-1 transition-colors hover:text-foreground">
              Pricing
            </Link>
            <Link to="/signin" className="py-1 transition-colors hover:text-foreground">
              Sign In
            </Link>
            <Link to="/signup" className="py-1 transition-colors hover:text-foreground">
              Start Free
            </Link>
            <span aria-hidden="true" className="hidden sm:inline">•</span>
            <span>© 2026 Forge</span>
          </nav>
        </div>
      </footer>
    </div>
  );
}
