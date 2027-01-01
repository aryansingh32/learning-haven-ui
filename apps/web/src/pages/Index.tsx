import { useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { MOTION_DURATION, MOTION_EASE } from '@/lib/motion';
import { useApiQuery } from '@/hooks/useApi';
import { AnimatedNumber } from '@/components/forge-motion/KineticControls';
import { useQueries, useQuery } from '@tanstack/react-query';
import { useCalmEntrance } from '@/lib/gsap';
import { apprenticeshipService } from '@/features/apprenticeship/api/apprenticeship.service';
import { buildHavenService } from '@/features/build-haven/api/build-haven.service';
import { useLearnCourse } from '@/hooks/useLearnCourse';
import { useNextStep } from '@/hooks/useNextStep';
import { usePageCms } from '@/hooks/usePageCms';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/context/AuthContext';
import { useEntitlements } from '@/services/entitlement.service';
import { cn } from '@/lib/utils';
import { scoreBarClass, scoreTextClass } from '@/lib/scoreTone';
import { ProgressRing } from '@/components/ProgressRing';
import { MissionHero } from '@/components/gamification/MissionHero';
import { DailyQuestsWidget } from '@/components/gamification/DailyQuestsWidget';
import { type Mission, type DailyQuests, type Identity } from '@/lib/gamification';
import { ArrowRight, BookMarked, CheckCircle2, ChevronRight, Flame, Hammer, ShieldAlert, Star } from 'lucide-react';
import { StreakGraph } from '@/components/StreakGraph';
import { BuildChallengeCard } from '@/features/build-haven/components/BuildChallengeCard';
import { routesService } from '@/features/learning/api/routes.service';
import { ProgressOrbsRail, type ProgressOrbNode } from '@/features/learning/components/ProgressOrbsRail';
import { SpellbookDrawer } from '@/features/learning/components/SpellbookDrawer';
import { useRoadmap } from '@/context/RoadmapContext';
import { CollegeTestsWidget } from '@/features/campus/CollegeTestsWidget';
import { GoalsAndStudy } from '@/features/dashboard/GoalsAndStudy';
import { AssessmentPerformance } from '@/features/dashboard/AssessmentPerformance';
import { ActivityFeed } from '@/features/dashboard/ActivityFeed';
import { AchievementsWidget } from '@/features/achievements/AchievementsWidget';
import { useCheckout } from '@/features/checkout/CheckoutProvider';

type MobileTab = 'overview' | 'progress' | 'activity';

/**
 * Home — Option B: Two-column open workspace ledger.
 * - One filled highlight block: Next Step + consolidated Readiness (`MissionHero`).
 * - Open hairline stat strip (no stat cards).
 * - Open 2-column ledger separated by spacing and thin dividers (zero card-in-card).
 */
const DASHBOARD_CMS_DEFAULTS = {
  defaultRouteSlug: 'backend',
  greetingSubtitles: {
    newLearner: 'Start with one small win today.',
    returningLearner: 'Pick up where you left off.',
  },
  routeCardBadge: 'Active engineering route',
  openRouteCta: 'Open route',
  folioCta: 'Forge Folio',
  spotlight: {
    heading: 'Build real projects, not just tutorials.',
    bullets: [
      'Write HTTP endpoints and PostgreSQL schemas step by step',
      'Watch your service get attacked under load in break rounds',
      'Inspect failure logs and verify fixes in a hardened runner',
    ],
  },
};

const Index = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const checkout = useCheckout();
  const [searchParams] = useSearchParams();
  const { isPaid } = useEntitlements();
  const reduce = useReducedMotion();
  const [mobileTab, setMobileTab] = useState<MobileTab>('overview');
  const [spellbookOpen, setSpellbookOpen] = useState(false);
  const { content: dashCms } = usePageCms('dashboard', DASHBOARD_CMS_DEFAULTS);
  const defaultRouteSlug = dashCms.defaultRouteSlug || 'backend';

  const backendRouteQuery = useQuery({
    queryKey: ['forge-route', defaultRouteSlug],
    queryFn: () => routesService.getRoute(defaultRouteSlug),
    staleTime: 60_000,
    retry: 1,
  });
  const routeData = backendRouteQuery.data;
  const routeChapters = (routeData?.courses || []).flatMap((c) => c.chapters);
  const routeProject = routeData?.project;
  const routeOrbs: ProgressOrbNode[] = [
    ...routeChapters.map((ch) => ({
      id: ch.id,
      label: `Ch ${ch.chapter_number}: ${ch.title}`,
      shortLabel: `C${ch.chapter_number}`,
      status:
        ch.progress?.status === 'COMPLETED'
          ? ('completed' as const)
          : ch.progress?.status === 'IN_PROGRESS' || ch.progress?.status === 'UNLOCKED'
          ? ('active' as const)
          : ('pending' as const),
    })),
    ...(routeProject?.stages || [])
      .filter((s) => s.stage_kind === 'break_round')
      .map((st, idx) => ({
        id: st.id,
        label: st.title,
        shortLabel: `B${idx + 1}`,
        status: st.passed ? ('completed' as const) : st.locked_by_plan ? ('locked' as const) : ('pending' as const),
      })),
  ];

  const { data: profileStats, isLoading: profileLoading, isError: profileError } = useApiQuery<{
    total_solved: number;
    total_problems?: number;
    xp: number;
    level: number;
    streak: number;
  }>(['user-profile-stats'], '/users/me/stats');

  const { data: mission, isLoading: missionLoading } = useApiQuery<Mission>(
    ['user-mission'],
    '/users/me/mission',
  );

  const { data: dailyQuests, isLoading: questsLoading } = useApiQuery<DailyQuests>(
    ['user-daily-quests'],
    '/users/me/daily-quests',
  );

  const { data: identity } = useApiQuery<Identity>(
    ['user-identity'],
    '/users/me/identity',
  );

  const [
    { data: appData, isLoading: appLoading },
    { data: buildData, isLoading: buildLoading },
    { data: liveChallengesData },
  ] = useQueries({
    queries: [
      { queryKey: ['apprenticeship-enrollments'], queryFn: () => apprenticeshipService.getMyEnrollments(), retry: 1 },
      { queryKey: ['build-enrollments'], queryFn: () => buildHavenService.getMyEnrollments(), retry: 1 },
      { queryKey: ['home-build-showcase'], queryFn: () => buildHavenService.listChallenges({ status: 'live' }), staleTime: 60_000, retry: 1 },
    ],
  });
  const liveChallenges = (liveChallengesData?.challenges || []).slice(0, 3);

  const { completedCount, isLoading: chaptersLoading } = useLearnCourse();
  const nextStep = useNextStep();

  const appEnrollments = appData?.enrollments || [];
  const buildEnrollments = buildData?.enrollments || [];

  const allEnrollments = useMemo(() => {
    const apps = appEnrollments.map((e: any) => ({ ...e, _type: 'app' as const, updated: new Date(e.updated_at || e.enrolled_at).getTime() }));
    const builds = buildEnrollments.map((e: any) => ({ ...e, _type: 'build' as const, updated: new Date(e.updated_at || e.enrolled_at).getTime() }));
    return [...apps, ...builds].sort((a, b) => b.updated - a.updated);
  }, [appEnrollments, buildEnrollments]);

  const rawFirst = String((user as any)?.full_name?.trim().split(/\s+/)[0] || 'Learner');
  const userName = rawFirst.charAt(0).toUpperCase() + rawFirst.slice(1);
  const streak = profileStats?.streak || 0;
  const xp = profileStats?.xp || 0;
  const level = profileStats?.level || 1;
  const solved = profileStats?.total_solved || 0;
  const totalProblems = profileStats?.total_problems || 0;
  const firstBuild = buildEnrollments[0]
    ? {
        title: buildEnrollments[0].apprenticeship_programs?.title || 'Build challenge',
        slug: buildEnrollments[0].apprenticeship_programs?.slug || '',
        stage: buildEnrollments[0].current_stage || 1,
        totalStages: buildEnrollments[0].apprenticeship_programs?.total_projects || 10,
      }
    : null;

  const isBootLoading =
    profileLoading ||
    appLoading ||
    buildLoading ||
    chaptersLoading ||
    missionLoading ||
    nextStep.isLoading;

  const dashRef = useRef<HTMLDivElement>(null);
  useCalmEntrance(dashRef, { y: 4, duration: 0.18, stagger: 0.02, dependencies: [isBootLoading] });

  const isNewUser =
    !profileLoading &&
    !profileError &&
    !appLoading &&
    !buildLoading &&
    !chaptersLoading &&
    completedCount === 0 &&
    solved === 0 &&
    allEnrollments.length === 0 &&
    xp === 0;
  const isFirstTime = searchParams.get('first_time') === 'true' || isNewUser;

  if (isBootLoading) {
    return (
      <div className="w-full max-w-[1600px] mx-auto space-y-6 pb-10" aria-busy="true" aria-live="polite">
        <h1 className="sr-only">Home</h1>
        <div className="space-y-2">
          <Skeleton className="h-9 w-64 rounded-lg" />
          <Skeleton className="h-5 w-48 rounded-md" />
        </div>
        <Skeleton className="h-44 w-full rounded-2xl" />
        <Skeleton className="h-14 w-full rounded-lg" />
        <div className="grid gap-10 lg:grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)]">
          <Skeleton className="h-48 w-full rounded-lg" />
          <Skeleton className="h-48 w-full rounded-lg" />
        </div>
      </div>
    );
  }

  return (
    <div ref={dashRef} className="w-full max-w-[1600px] mx-auto space-y-5 sm:space-y-6 pb-8 sm:pb-10">
      {/* Page Header — single clean baseline even on 360px */}
      <header data-app-enter className="flex items-baseline justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <h1 className="font-display text-[26px] leading-[32px] sm:text-[32px] sm:leading-[38px] font-bold tracking-[-0.02em] text-foreground">
            {isFirstTime ? `Ready to start, ${userName}` : `Welcome back, ${userName}`}
          </h1>
          <p className="text-sm sm:text-base leading-5 sm:leading-[26px] text-muted-foreground">
            {isFirstTime ? dashCms.greetingSubtitles.newLearner : dashCms.greetingSubtitles.returningLearner}
          </p>
        </div>
        {identity && (
          <p className="hidden sm:block shrink-0 text-sm font-semibold text-reward-text">
            {identity.identity.title}
          </p>
        )}
      </header>

      {/* Engineering Route Progression Rail — open hairline workshop ledger (zero stacked card box above MissionHero) */}
      {routeData && routeOrbs.length > 0 && (
        <section
          data-app-enter
          aria-label="Backend Engineering Route progress"
          className="border-b border-border pb-5 space-y-3"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-lg sm:text-[22px] sm:leading-[28px] font-semibold tracking-[-0.015em] text-foreground">
                  {routeData.route.title}
                </h2>
                {routeProject?.enrollment?.project_state === 'version_1' && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-learn/20 px-2.5 py-0.5 text-[13px] font-semibold text-reward-text">
                    <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" /> Version 1 ready to break
                  </span>
                )}
                {routeProject?.enrollment?.project_state === 'breaking' && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-error/15 px-2.5 py-0.5 text-[13px] font-semibold text-error">
                    <Flame className="h-3.5 w-3.5" aria-hidden="true" /> Incident active
                  </span>
                )}
              </div>
              <p className="text-sm text-muted-foreground">
                {routeProject?.title || routeData.route.title} · chapters through Break Rounds
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setSpellbookOpen(true)}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-border bg-card px-4 text-sm font-semibold text-foreground hover:bg-secondary transition-colors"
              >
                <BookMarked className="h-4 w-4 text-reward-text" aria-hidden="true" />
                {dashCms.folioCta}
              </button>
              <Link
                to={`/routes/${routeData.route.slug || defaultRouteSlug}`}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-ink px-5 text-sm font-semibold text-ink-foreground hover:opacity-90 transition-opacity"
              >
                {dashCms.openRouteCta} <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </div>

          <ProgressOrbsRail
            nodes={routeOrbs}
            onSelect={(node) => {
              const ch = routeChapters.find((c) => c.id === node.id);
              if (ch) {
                navigate(`/chapter/${ch.id}`);
              } else if (routeProject?.slug) {
                navigate(`/projects/${routeProject.slug}/workspace`);
              }
            }}
            ariaLabel="Backend route milestones"
          />
        </section>
      )}

      {/* Primary anchor: compact, zero-nested-card learning command center */}
      <div data-app-enter>
        <MissionHero
          step={nextStep}
          streak={streak}
          solvedCount={solved}
          totalProblems={totalProblems}
          activeBuild={firstBuild}
          career={mission?.career ?? null}
        />
      </div>

      {/* Single-row open hairline stat strip on both mobile and desktop */}
      {!isFirstTime && (
        <dl
          data-app-enter
          className="grid grid-cols-2 sm:grid-cols-4 border-y border-border py-3 sm:py-4 gap-y-3 sm:divide-x divide-border"
        >
          {[
            { label: 'Streak', node: <><AnimatedNumber value={streak} /><span className="hidden sm:inline"> {streak === 1 ? 'Day' : 'Days'}</span><span className="sm:hidden">d</span></> },
            { label: 'XP', node: <AnimatedNumber value={xp} locale /> },
            { label: 'Level', node: <AnimatedNumber value={level} /> },
            { label: 'Solved', node: <AnimatedNumber value={solved} /> },
          ].map((stat, idx) => (
            <div key={stat.label} className={cn('min-w-0 text-center sm:text-left', idx > 0 && 'sm:pl-6', idx < 3 && 'sm:pr-6')}>
              <dt className="text-[13px] text-muted-foreground leading-4">{stat.label}</dt>
              <dd className="mt-1 text-base sm:text-xl font-bold text-foreground tabular-nums leading-tight">{stat.node}</dd>
            </div>
          ))}
        </dl>
      )}

      {/* First-time explore links as clean hairline rows */}
      {isFirstTime && (
        <section aria-label="Other places to start" className="space-y-3">
          <h2 className="font-display text-[22px] leading-[28px] font-semibold tracking-[-0.015em] text-foreground border-b border-border pb-3">
            Other places to start
          </h2>
          <ul className="divide-y divide-border">
            <li>
              <Link
                to="/topics"
                className="flex min-h-14 items-center justify-between gap-4 py-3 hover:text-primary transition-colors"
              >
                <div className="min-w-0">
                  <p className="text-base leading-6 font-semibold text-foreground">Try a coding problem</p>
                  <p className="text-sm text-muted-foreground">Practice with the in-app judge</p>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              </Link>
            </li>
            <li>
              <Link
                to="/projects"
                className="flex min-h-14 items-center justify-between gap-4 py-3 hover:text-primary transition-colors"
              >
                <div className="min-w-0">
                  <p className="text-base leading-6 font-semibold text-foreground">Explore build challenges</p>
                  <p className="text-sm text-muted-foreground">Calculator CLI and Habit Tracker App</p>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              </Link>
            </li>
          </ul>
        </section>
      )}

      {/* Mobile-only sticky underline tabs — immediately reachable right below stats */}
      {!isFirstTime && (
        <div
          className="lg:hidden flex border-b border-border gap-1 sticky top-[var(--forge-header-offset,56px)] z-20 -mx-4 px-4 bg-background"
          role="tablist"
          aria-label="Dashboard sections"
        >
          {([
            { id: 'overview', label: 'Overview' },
            { id: 'progress', label: 'Progress' },
            { id: 'activity', label: 'Activity' },
          ] as const).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={mobileTab === tab.id}
              onClick={() => setMobileTab(tab.id)}
              className={cn(
                'forge-press relative flex-1 min-h-11 text-sm font-semibold transition-colors -mb-px whitespace-nowrap',
                mobileTab === tab.id
                  ? 'text-primary'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              {tab.label}
              {mobileTab === tab.id && (
                <motion.span
                  aria-hidden="true"
                  initial={reduce ? false : { scaleX: 0.55, opacity: 0.45 }}
                  animate={{ scaleX: 1, opacity: 1 }}
                  transition={{ duration: MOTION_DURATION.micro, ease: MOTION_EASE.out }}
                  className="absolute inset-x-3 bottom-0 h-0.5 origin-center rounded-full bg-primary"
                />
              )}
            </button>
          ))}
        </div>
      )}

      {/* Open 2-column workspace ledger (zero nested boxes) */}
      <div className="grid gap-8 lg:gap-10 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)] items-start">
        <div className="min-w-0 space-y-8 lg:space-y-10">
          {/* Mobile tab panels with crisp animated transitions */}
          <AnimatePresence mode="wait" initial={false}>
            {(isFirstTime || mobileTab === 'overview') && (
              <motion.div
                key={`mob-overview-${isFirstTime}`}
                initial={reduce ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduce ? undefined : { opacity: 0, y: -4, transition: { duration: MOTION_DURATION.micro } }}
                transition={{ duration: MOTION_DURATION.ui, ease: MOTION_EASE.out }}
                className="space-y-7 lg:hidden"
              >
                {questsLoading ? (
                  <Skeleton className="h-36 w-full rounded-lg" />
                ) : dailyQuests ? (
                  <DailyQuestsWidget data={dailyQuests} />
                ) : null}

                {buildEnrollments.length > 0 && (
                  <section className="space-y-3">
                    <div className="flex items-baseline justify-between gap-3 border-b border-border pb-3">
                      <h2 className="font-display text-[22px] leading-[28px] font-semibold tracking-[-0.015em] text-foreground">
                        Active build challenges
                      </h2>
                      <Link to="/projects" className="min-h-11 inline-flex items-center text-sm font-semibold text-primary hover:underline underline-offset-4">
                        View all
                      </Link>
                    </div>
                    <ul className="divide-y divide-border">
                      {buildEnrollments.map((enrollment: any) => {
                        const totalStages = enrollment.apprenticeship_programs?.total_projects || 10;
                        const currentStage = enrollment.current_stage || 1;
                        const pct = Math.round((currentStage / totalStages) * 100);
                        return (
                          <li key={enrollment.id}>
                            <Link
                              to={`/projects/${enrollment.apprenticeship_programs?.slug}`}
                              className="forge-press group flex min-h-14 items-center gap-4 py-3 hover:text-primary transition-colors"
                            >
                              <ProgressRing value={pct} size={44} strokeWidth={4} label={`${pct}%`} />
                              <div className="flex-1 min-w-0">
                                <h3 className="text-base leading-6 font-semibold text-foreground">{enrollment.apprenticeship_programs?.title}</h3>
                                <p className="text-sm text-muted-foreground tabular-nums capitalize">
                                  {enrollment.language} · Stage {currentStage} of {totalStages}
                                </p>
                              </div>
                              <ArrowRight className="w-4 h-4 shrink-0 text-primary" aria-hidden="true" />
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                )}

                {appEnrollments.length > 0 && (
                  <section className="space-y-3">
                    <h2 className="font-display text-[22px] leading-[28px] font-semibold tracking-[-0.015em] text-foreground border-b border-border pb-3">
                      Apprenticeship programs
                    </h2>
                    <ul className="divide-y divide-border">
                      {appEnrollments.map((enrollment: any) => {
                        const pct = Math.round(Number(enrollment.progress_percentage || 0));
                        return (
                          <li key={enrollment.id}>
                            <Link
                              to={`/apprenticeship/enrollments/${enrollment.id}`}
                              className="forge-press group flex min-h-14 items-center gap-4 py-3 hover:text-primary transition-colors"
                            >
                              <ProgressRing value={pct} size={44} strokeWidth={4} label={`${pct}%`} />
                              <div className="flex-1 min-w-0">
                                <h3 className="text-base leading-6 font-semibold text-foreground">{enrollment.apprenticeship_programs?.title}</h3>
                                <p className="text-sm text-muted-foreground tabular-nums">
                                  {enrollment.completed_projects}/{enrollment.total_projects} projects · Project {enrollment.current_project_number}
                                </p>
                              </div>
                              <ArrowRight className="w-4 h-4 shrink-0 text-primary" aria-hidden="true" />
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                )}

                {/* Open Build Challenges horizontal scroll-snap carousel on mobile (zero nested cards!) */}
                {liveChallenges.length > 0 && (
                  <section aria-label="Build challenges" className="space-y-3 border-t border-border pt-6">
                    <div className="flex items-baseline justify-between gap-2">
                      <h2 className="font-display text-[22px] leading-[28px] font-semibold tracking-[-0.015em] text-foreground inline-flex items-center gap-2">
                        <Star className="h-4 w-4 fill-learn text-learn shrink-0" aria-hidden="true" />
                        Build challenges
                      </h2>
                      <Link to="/projects" className="min-h-11 inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline underline-offset-4 whitespace-nowrap">
                        Explore <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </Link>
                    </div>
                    <p className="text-sm text-muted-foreground">
                      Ship real multi-stage projects checked by automated tests.
                    </p>
                    <div className="flex overflow-x-auto snap-x snap-mandatory gap-3 -mx-4 px-4 pb-1 hide-scrollbar">
                      {liveChallenges.map((challenge: any, i: number) => (
                        <div key={challenge.id} className="w-[264px] shrink-0 snap-start">
                          <BuildChallengeCard challenge={challenge} index={i} variant="grid" />
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                <CollegeTestsWidget />
                {!isFirstTime && <AchievementsWidget />}
              </motion.div>
            )}
            {!isFirstTime && mobileTab === 'progress' && (
              <motion.div
                key="mob-progress"
                initial={reduce ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduce ? undefined : { opacity: 0, y: -4, transition: { duration: MOTION_DURATION.micro } }}
                transition={{ duration: MOTION_DURATION.ui, ease: MOTION_EASE.out }}
                className="space-y-8 lg:hidden"
              >
                <GoalsAndStudy />
                <AssessmentPerformance />
                <FocusNextSection />
              </motion.div>
            )}
            {!isFirstTime && mobileTab === 'activity' && (
              <motion.div
                key="mob-activity"
                initial={reduce ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduce ? undefined : { opacity: 0, y: -4, transition: { duration: MOTION_DURATION.micro } }}
                transition={{ duration: MOTION_DURATION.ui, ease: MOTION_EASE.out }}
                className="space-y-8 lg:hidden"
              >
                <ActivityFeed />
                <section className="space-y-2 border-t border-border pt-6">
                  <h2 className="font-display text-[22px] leading-[28px] font-semibold tracking-[-0.015em] text-foreground">
                    Quick links
                  </h2>
                  <ul className="divide-y divide-border">
                    <li>
                      <Link
                        to="/referrals"
                        className="forge-press flex min-h-11 items-center justify-between text-sm font-semibold text-primary hover:underline underline-offset-4"
                      >
                        Invite friends to earn Pro <ChevronRight className="h-4 w-4" aria-hidden="true" />
                      </Link>
                    </li>
                    {!isPaid && (
                      <li>
                        <button
                          type="button"
                          onClick={() => checkout.open()}
                          className="forge-press flex w-full min-h-11 items-center justify-between text-sm font-semibold text-primary hover:underline underline-offset-4"
                        >
                          View Pro plans <ChevronRight className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </li>
                    )}
                  </ul>
                </section>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Desktop left column */}
          <div className="hidden lg:block space-y-10">
            {questsLoading ? (
              <Skeleton className="h-36 w-full rounded-lg" />
            ) : dailyQuests ? (
              <DailyQuestsWidget data={dailyQuests} />
            ) : null}

            {buildEnrollments.length > 0 && (
              <section className="space-y-3">
                <div className="flex items-baseline justify-between gap-3 border-b border-border pb-3">
                  <h2 className="font-display text-[22px] leading-[28px] font-semibold tracking-[-0.015em] text-foreground">
                    Active build challenges
                  </h2>
                  <Link to="/projects" className="min-h-11 inline-flex items-center text-sm font-semibold text-primary hover:underline underline-offset-4">
                    View all
                  </Link>
                </div>
                <ul className="divide-y divide-border">
                  {buildEnrollments.map((enrollment: any) => {
                    const totalStages = enrollment.apprenticeship_programs?.total_projects || 10;
                    const currentStage = enrollment.current_stage || 1;
                    const pct = Math.round((currentStage / totalStages) * 100);
                    return (
                      <li key={enrollment.id}>
                        <Link
                          to={`/projects/${enrollment.apprenticeship_programs?.slug}`}
                          className="forge-press group flex min-h-14 items-center gap-4 py-3 hover:text-primary transition-colors"
                        >
                          <ProgressRing value={pct} size={44} strokeWidth={4} label={`${pct}%`} />
                          <div className="flex-1 min-w-0">
                            <h3 className="text-base leading-6 font-semibold text-foreground">{enrollment.apprenticeship_programs?.title}</h3>
                            <p className="text-sm text-muted-foreground tabular-nums capitalize">
                              {enrollment.language} · Stage {currentStage} of {totalStages}
                            </p>
                          </div>
                          <ArrowRight className="w-4 h-4 shrink-0 text-primary transition-transform duration-150 ease-out [@media(hover:hover)_and_(pointer:fine)]:group-hover:translate-x-0.5 motion-reduce:transition-none" aria-hidden="true" />
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}

            {appEnrollments.length > 0 && (
              <section className="space-y-3">
                <h2 className="font-display text-[22px] leading-[28px] font-semibold tracking-[-0.015em] text-foreground border-b border-border pb-3">
                  Apprenticeship programs
                </h2>
                <ul className="divide-y divide-border">
                  {appEnrollments.map((enrollment: any) => {
                    const pct = Math.round(Number(enrollment.progress_percentage || 0));
                    return (
                      <li key={enrollment.id}>
                        <Link
                          to={`/apprenticeship/enrollments/${enrollment.id}`}
                          className="forge-press group flex min-h-14 items-center gap-4 py-3 hover:text-primary transition-colors"
                        >
                          <ProgressRing value={pct} size={44} strokeWidth={4} label={`${pct}%`} />
                          <div className="flex-1 min-w-0">
                            <h3 className="text-base leading-6 font-semibold text-foreground">{enrollment.apprenticeship_programs?.title}</h3>
                            <p className="text-sm text-muted-foreground tabular-nums">
                              {enrollment.completed_projects}/{enrollment.total_projects} projects · Project {enrollment.current_project_number}
                            </p>
                          </div>
                          <ArrowRight className="w-4 h-4 shrink-0 text-primary transition-transform duration-150 ease-out [@media(hover:hover)_and_(pointer:fine)]:group-hover:translate-x-0.5 motion-reduce:transition-none" aria-hidden="true" />
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}

            {!isFirstTime && (
              <>
                <GoalsAndStudy />
                <AssessmentPerformance />
                <ActivityFeed />
              </>
            )}
          </div>
        </div>

        {/* Right rail — desktop only (mobile items live smoothly inside tab panels above) */}
        <aside className="hidden lg:block min-w-0 space-y-10">
          <div className="space-y-8">
            <CollegeTestsWidget />
            {!isFirstTime && <AchievementsWidget />}
          </div>

          {!isFirstTime && <FocusNextSection />}

          {!isFirstTime && (
            <section className="space-y-2 border-t border-border pt-6">
              <h2 className="font-display text-[22px] leading-[28px] font-semibold tracking-[-0.015em] text-foreground">
                Quick links
              </h2>
              <ul className="divide-y divide-border">
                <li>
                  <Link
                    to="/referrals"
                    className="forge-press flex min-h-11 items-center justify-between text-sm font-semibold text-primary hover:underline underline-offset-4"
                  >
                    Invite friends to earn Pro <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </li>
                {!isPaid && (
                  <li>
                    <button
                      type="button"
                      onClick={() => checkout.open()}
                      className="forge-press flex w-full min-h-11 items-center justify-between text-sm font-semibold text-primary hover:underline underline-offset-4"
                    >
                      View Pro plans <ChevronRight className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </li>
                )}
              </ul>
            </section>
          )}
        </aside>
      </div>
      {/* Desktop Build Challenges open band (zero card-in-card) */}
      <motion.section
        aria-label="Build challenges spotlight"
        initial={reduce ? false : { opacity: 0, y: 10 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.15 }}
        transition={{ duration: MOTION_DURATION.overlay, ease: MOTION_EASE.out }}
        className="hidden lg:block space-y-4 border-t border-border pt-8"
      >
        <div className="flex items-end justify-between gap-6">
          <div className="space-y-1.5 max-w-[65ch]">
            <h2 className="font-display text-[26px] leading-[32px] font-bold tracking-[-0.02em] text-foreground inline-flex items-center gap-2">
              <Star className="h-5 w-5 fill-learn text-learn shrink-0" aria-hidden="true" />
              {dashCms.spotlight.heading}
            </h2>
            <p className="text-base leading-6 text-muted-foreground">
              Forge&apos;s most loved track: ship multi-stage engineering projects checked by automated tests, with multi-language starters and optional AI-guided stages.
            </p>
          </div>
          <Link
            to="/projects"
            className="forge-press inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-full bg-build px-5 text-sm font-semibold text-white hover:opacity-90 transition-opacity"
          >
            <Hammer className="h-4 w-4" aria-hidden="true" />
            Explore challenges
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>

        <ul className="grid gap-3 sm:grid-cols-3 text-sm text-foreground/90">
          {(dashCms.spotlight.bullets || []).map((point) => (
            <li key={point} className="flex items-start gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-success-text mt-0.5" aria-hidden="true" />
              <span>{point}</span>
            </li>
          ))}
        </ul>

        {liveChallenges.length > 0 && (
          <div className="grid gap-4 grid-cols-2 xl:grid-cols-3 pt-1">
            {liveChallenges.map((challenge: any, i: number) => (
              <BuildChallengeCard key={challenge.id} challenge={challenge} index={i} variant="grid" />
            ))}
          </div>
        )}
      </motion.section>

      {/* Bottom activity heatmap (graph only, defaults to 3M on mobile / 1Y on desktop) */}
      <StreakGraph streak={streak} />
      <SpellbookDrawer open={spellbookOpen} onClose={() => setSpellbookOpen(false)} />
    </div>
  );
};

export default Index;

function FocusNextSection() {
  const { knowledgeGraph, weakAreas, strongAreas, isLoading } = useRoadmap();
  if (isLoading || knowledgeGraph.length === 0) return null;

  const items = [
    ...(Array.isArray(weakAreas) ? weakAreas : []).slice(0, 2),
    ...(Array.isArray(strongAreas) ? strongAreas : []).slice(0, 2),
  ];

  return (
    <section className="space-y-3">
      <div className="flex items-baseline justify-between gap-2 border-b border-border pb-3">
        <h2 className="font-display text-[22px] leading-[28px] font-semibold tracking-[-0.015em] text-foreground">
          Focus next
        </h2>
        <Link to="/topics" className="min-h-11 inline-flex items-center text-sm font-semibold text-primary hover:underline underline-offset-4">
          Practice
        </Link>
      </div>
      <ul className="divide-y divide-border">
        {items.map((item) => (
          <li key={item.topic} className="py-3 space-y-1.5">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="font-semibold text-foreground">{item.topic}</span>
              <span className={cn('font-semibold tabular-nums', scoreTextClass(item.proficiency))}>
                {item.proficiency}%
              </span>
            </div>
            <div className="h-1.5 bg-secondary rounded-full overflow-hidden">
              <div
                className={cn('forge-bar-fill h-full w-full rounded-full', scoreBarClass(item.proficiency))}
                style={{ '--bar-scale': Math.max(0, Math.min(100, item.proficiency)) / 100 } as React.CSSProperties}
              />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
