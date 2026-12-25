import { useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useApiQuery } from '@/hooks/useApi';
import { useQueries } from '@tanstack/react-query';
import { useCalmEntrance } from '@/lib/gsap';
import { apprenticeshipService } from '@/features/apprenticeship/api/apprenticeship.service';
import { buildHavenService } from '@/features/build-haven/api/build-haven.service';
import { useLearnCourse } from '@/hooks/useLearnCourse';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/context/AuthContext';
import { useEntitlements } from '@/services/entitlement.service';
import { cn } from '@/lib/utils';
import { scoreBarClass, scoreTextClass } from '@/lib/scoreTone';
import { ProgressRing } from '@/components/ProgressRing';
import { MissionHero } from '@/components/gamification/MissionHero';
import { DailyQuestsWidget } from '@/components/gamification/DailyQuestsWidget';
import { formatStreakDays, type Mission, type DailyQuests, type Identity } from '@/lib/gamification';
import {
  ArrowRight, Zap, Flame, Code2, BookOpen,
  Trophy, Target, ChevronRight, Brain, AlertTriangle, Gift, Crown
} from 'lucide-react';
import { format, startOfMonth, endOfMonth, eachDayOfInterval, getDay, isToday } from 'date-fns';
import { useRoadmap } from '@/context/RoadmapContext';
import { CollegeTestsWidget } from '@/features/campus/CollegeTestsWidget';
import { GoalsAndStudy } from '@/features/dashboard/GoalsAndStudy';
import { AssessmentPerformance } from '@/features/dashboard/AssessmentPerformance';
import { ActivityFeed } from '@/features/dashboard/ActivityFeed';
import { ReadinessCard } from '@/features/dashboard/ReadinessCard';
import { AchievementsWidget } from '@/features/achievements/AchievementsWidget';
import { useCheckout } from '@/features/checkout/CheckoutProvider';

// ─── Activity Calendar (GitHub-style, real data) ───────────────────────────
function ActivityCalendar({ heatmap }: { heatmap: { date: string; count: number; level: number }[] }) {
  const today = new Date();
  const monthStart = startOfMonth(today);
  const monthEnd = endOfMonth(today);
  const daysInMonth = eachDayOfInterval({ start: monthStart, end: monthEnd });

  // Map heatmap data to lookup
  const activityMap = useMemo(() => {
    const m = new Map<string, number>();
    heatmap.forEach(h => m.set(h.date, h.count));
    return m;
  }, [heatmap]);

  // Calendar grid: 7 rows (Sun-Sat), columns = weeks
  const startDayOfWeek = getDay(monthStart); // 0=Sun

  const intensityClass = (count: number) => {
    if (count >= 5) return 'bg-reward';
    if (count >= 3) return 'bg-reward/80';
    if (count >= 1) return 'bg-reward/50';
    return 'bg-secondary/60';
  };

  const activeDaysCount = useMemo(
    () => daysInMonth.filter((d) => (activityMap.get(format(d, 'yyyy-MM-dd')) || 0) > 0).length,
    [daysInMonth, activityMap]
  );

  return (
    <div>
      <p className="sr-only">
        {activeDaysCount} active {activeDaysCount === 1 ? 'day' : 'days'} in {format(today, 'MMMM yyyy')}.
      </p>
      {/* Day labels */}
      <div className="flex items-start gap-1 mb-2">
        <div className="w-8 shrink-0" />
        <div className="grid grid-cols-7 gap-1 flex-1" aria-hidden="true">
          {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(d => (
            <span key={d} className="text-[11px] text-muted-foreground font-semibold text-center">{d}</span>
          ))}
        </div>
      </div>
      {/* Calendar grid */}
      <div className="flex items-start gap-1">
        <div className="w-8 shrink-0" />
        <div className="grid grid-cols-7 gap-1 flex-1">
          {Array.from({ length: startDayOfWeek }).map((_, i) => (
            <div key={`empty-${i}`} className="aspect-square rounded-sm" aria-hidden="true" />
          ))}
          {daysInMonth.map((day) => {
            const dateStr = format(day, 'yyyy-MM-dd');
            const count = activityMap.get(dateStr) || 0;
            const todayHighlight = isToday(day);
            const label = `${format(day, 'MMM d')}: ${count} ${count === 1 ? 'activity' : 'activities'}`;
            return (
              <div
                key={dateStr}
                role="img"
                aria-label={label}
                tabIndex={0}
                className={cn(
                  'aspect-square rounded-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                  intensityClass(count),
                  todayHighlight && 'ring-2 ring-primary ring-offset-1 ring-offset-background'
                )}
                title={label}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ─── Stat Card ────────────────────────────────────────────────────────────
function StatCard({ icon: Icon, label, value, color }: {
  icon: React.ElementType;
  label: string;
  value: string | number;
  color: string;
}) {
  return (
    <div className="rounded-2xl p-3 sm:p-4 flex items-center gap-3 bg-card border border-border/75">
      <div className={cn('w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center shrink-0', color)}>
        <Icon className="w-4 h-4 sm:w-5 sm:h-5" aria-hidden="true" />
      </div>
      <div className="min-w-0">
        <p className="text-[11px] text-muted-foreground font-medium truncate">{label}</p>
        <p className="text-lg sm:text-xl font-display font-bold text-foreground tabular-nums leading-tight">{value}</p>
      </div>
    </div>
  );
}

type MobileTab = 'overview' | 'progress' | 'activity';

// ─── Main Dashboard ──────────────────────────────────────────────────────
const Index = () => {
  const { user } = useAuth();
  const checkout = useCheckout();
  const [searchParams] = useSearchParams();
  const { isPaid } = useEntitlements();
  const [mobileTab, setMobileTab] = useState<MobileTab>('overview');
  const dashRef = useRef<HTMLDivElement>(null);
  useCalmEntrance(dashRef, { y: 6, duration: 0.26, stagger: 0.03 });

  // ── Data Fetching ──
  const { data: profileStats, isLoading: profileLoading, isError: profileError } = useApiQuery<{
    total_solved: number;
    total_tried?: number;
    total_revision?: number;
    easy_solved?: number;
    medium_solved?: number;
    hard_solved?: number;
    xp: number;
    apprenticeship_xp?: number;
    level: number;
    streak: number;
    longest_streak?: number;
  }>(
    ['user-profile-stats'],
    '/users/me/stats',
  );

  const { data: heatmapData, isLoading: heatmapLoading } = useApiQuery<
    { date: string; count: number; level: number }[]
  >(
    ['user-activity-heatmap'],
    '/users/analytics/activity',
  );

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
    { data: buildData, isLoading: buildLoading }
  ] = useQueries({
    queries: [
      { queryKey: ["apprenticeship-enrollments"], queryFn: () => apprenticeshipService.getMyEnrollments() },
      { queryKey: ["build-enrollments"], queryFn: () => buildHavenService.getMyEnrollments() },
    ]
  });

  const { chapters, completedCount, progressPercent, activeChapter, course, isLoading: chaptersLoading } = useLearnCourse();

  const appEnrollments = appData?.enrollments || [];
  const buildEnrollments = buildData?.enrollments || [];

  // Merge all enrollments into unified list sorted by recency
  const allEnrollments = useMemo(() => {
    const apps = appEnrollments.map((e: any) => ({ ...e, _type: 'app' as const, updated: new Date(e.updated_at || e.enrolled_at).getTime() }));
    const builds = buildEnrollments.map((e: any) => ({ ...e, _type: 'build' as const, updated: new Date(e.updated_at || e.enrolled_at).getTime() }));
    return [...apps, ...builds].sort((a, b) => b.updated - a.updated);
  }, [appEnrollments, buildEnrollments]);

  const userName = (user as any)?.full_name?.split(' ')[0] || 'Learner';
  const streak = profileStats?.streak || 0;
  const xp = profileStats?.xp || 0;
  const level = profileStats?.level || 1;
  const heatmap = useMemo(() => {
    const data = heatmapData ? [...heatmapData] : [];
    const todayStr = format(new Date(), 'yyyy-MM-dd');
    const todayEntry = data.find(h => h.date === todayStr);
    if (!todayEntry) {
      data.push({ date: todayStr, count: 0, level: 0 });
    }
    return data;
  }, [heatmapData]);

  const hasActivityData = heatmapData && heatmapData.length > 0;
  const isNewUser =
    !profileLoading &&
    !profileError &&
    !appLoading &&
    !buildLoading &&
    !chaptersLoading &&
    completedCount === 0 &&
    (profileStats?.total_solved || 0) === 0 &&
    allEnrollments.length === 0 &&
    (profileStats?.xp || 0) === 0;
  const isFirstTime = searchParams.get('first_time') === 'true' || isNewUser;

  const firstChapterTarget = activeChapter ? `/chapter/${activeChapter.id}` : '/courses';

  return (
    <div ref={dashRef} className="max-w-7xl mx-auto space-y-5 pb-12 md:pb-8">
      {/* Always present page h1 */}
      <div data-app-enter className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
            {isFirstTime ? `Ready to start, ${userName}` : `Welcome back, ${userName}`}
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            {isFirstTime
              ? 'Start with one small win today.'
              : 'Pick up where you left off.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {identity && (
            <span className="inline-flex items-center gap-2 rounded-full bg-reward/10 border border-reward/25 px-3 py-1 text-xs font-bold text-reward-text">
              {identity.identity.title}
            </span>
          )}
          {identity && identity.badges.slice(0, 2).map((b) => (
            <span key={b.badge_id} className="inline-flex items-center gap-1.5 rounded-full bg-secondary px-3 py-1 text-xs font-medium text-foreground">
              {b.badge_name}
            </span>
          ))}
        </div>
      </div>

      {/* Mission-driven hero — compact on mobile, full outcome strip on desktop */}
      {missionLoading ? (
        <Skeleton className="h-36 w-full rounded-2xl" />
      ) : mission ? (
        <div data-app-enter>
          <MissionHero mission={mission} />
        </div>
      ) : null}

      {isFirstTime ? (
        <section
          aria-label="Getting started checklist"
          className="rounded-2xl border border-primary/20 bg-card p-4 sm:p-5"
        >
          <div className="flex items-center justify-between gap-2 mb-3">
            <h2 className="text-base sm:text-lg font-display font-bold text-foreground">Your first 3 steps</h2>
            <span className="text-xs text-muted-foreground">~15 min</span>
          </div>
          <ol className="divide-y divide-border/50">
            <li>
              <Link
                to={firstChapterTarget}
                className="flex items-center gap-3 py-3 -mx-2 px-2 rounded-lg hover:bg-secondary/60 transition-colors group"
              >
                <span className="w-7 h-7 rounded-full bg-primary/10 flex items-center justify-center text-primary font-bold text-xs shrink-0 tabular-nums">1</span>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-foreground">Open chapter 1</p>
                  <p className="text-xs text-muted-foreground truncate">{activeChapter ? activeChapter.title : 'Structured foundations'}</p>
                </div>
                <ChevronRight className="w-4 h-4 text-muted-foreground group-hover:text-primary shrink-0" aria-hidden="true" />
              </Link>
            </li>
            <li>
              <Link
                to="/topics"
                className="flex items-center gap-3 py-3 -mx-2 px-2 rounded-lg hover:bg-secondary/60 transition-colors group"
              >
                <span className="w-7 h-7 rounded-full bg-primary/10 flex items-center justify-center text-primary font-bold text-xs shrink-0 tabular-nums">2</span>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-foreground">Solve first problem</p>
                  <p className="text-xs text-muted-foreground truncate">Arrays is a great start</p>
                </div>
                <ChevronRight className="w-4 h-4 text-muted-foreground group-hover:text-primary shrink-0" aria-hidden="true" />
              </Link>
            </li>
            <li>
              <Link
                to="/projects"
                className="flex items-center gap-3 py-3 -mx-2 px-2 rounded-lg hover:bg-secondary/60 transition-colors group"
              >
                <span className="w-7 h-7 rounded-full bg-primary/10 flex items-center justify-center text-primary font-bold text-xs shrink-0 tabular-nums">3</span>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-foreground">Start a build challenge</p>
                  <p className="text-xs text-muted-foreground truncate">Ship a real project</p>
                </div>
                <ChevronRight className="w-4 h-4 text-muted-foreground group-hover:text-primary shrink-0" aria-hidden="true" />
              </Link>
            </li>
          </ol>
        </section>
      ) : profileLoading ? (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-20 rounded-2xl" />)}
        </div>
      ) : (
        <div data-app-enter className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <StatCard icon={Flame} label="Streak" value={formatStreakDays(streak)} color="bg-reward/15 text-reward-text" />
          <StatCard icon={Zap} label="XP" value={xp} color="bg-reward/15 text-reward-text" />
          <StatCard icon={Target} label="Level" value={level} color="bg-primary/10 text-primary" />
          <StatCard icon={Trophy} label="Solved" value={profileStats?.total_solved || 0} color="bg-success/10 text-success-text" />
        </div>
      )}

      {/* Mobile-only segmented control for returning users so they never scroll 17 stacked cards */}
      {!isFirstTime && (
        <div className="lg:hidden flex p-1 rounded-xl bg-secondary border border-border/60" role="tablist" aria-label="Dashboard sections">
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
                'flex-1 py-2 text-xs font-semibold rounded-lg transition-colors min-h-9',
                mobileTab === tab.id
                  ? 'bg-card text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>
      )}

      <div className="grid gap-5 lg:gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 min-w-0 space-y-5">
          {!isFirstTime && (
            <div className={cn(mobileTab === 'progress' ? 'block' : 'hidden lg:block', 'space-y-5')}>
              <GoalsAndStudy />
              <AssessmentPerformance />
            </div>
          )}

          {/* Continue Learning - Chapter Progress */}
          <div className={cn(isFirstTime || mobileTab === 'overview' ? 'block' : 'hidden lg:block')}>
          {chaptersLoading ? (
            <Skeleton className="h-36 w-full rounded-2xl" />
          ) : chapters.length > 0 ? (
            <section className="rounded-2xl p-4 sm:p-5 bg-card border border-border/75">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-base sm:text-lg font-display font-bold text-foreground flex items-center gap-2">
                  <BookOpen className="w-4 h-4 sm:w-5 sm:h-5 text-primary" aria-hidden="true" /> Continue Learning
                </h2>
                <Link to="/courses" className="text-xs font-semibold text-primary hover:underline flex items-center gap-1">
                  All paths <ChevronRight className="w-3 h-3" aria-hidden="true" />
                </Link>
              </div>

              {activeChapter && (
                <Link
                  to={`/chapter/${activeChapter.id}`}
                  className="flex items-center gap-3.5 py-2.5 -mx-2 px-2 rounded-xl hover:bg-secondary/60 transition-colors group mb-3"
                >
                  <div className="w-10 h-10 rounded-xl bg-primary flex items-center justify-center text-primary-foreground font-display font-bold text-sm shrink-0 tabular-nums">
                    {activeChapter.chapter_number}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs text-muted-foreground font-medium">
                      Ch {activeChapter.chapter_number} · {activeChapter.status === 'IN_PROGRESS' ? 'In progress' : 'Up next'} · {activeChapter.completed_steps}/{activeChapter.total_steps} steps
                    </p>
                    <h3 className="text-sm sm:text-base font-semibold text-foreground truncate">{activeChapter.title}</h3>
                  </div>
                  <span className="shrink-0 inline-flex items-center gap-1 text-xs font-semibold text-primary">
                    <span className="hidden sm:inline">Resume</span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </span>
                </Link>
              )}

              <div className="flex items-center justify-between text-xs">
                <span className="text-muted-foreground font-medium truncate pr-2">{course?.title || 'Learning Path'}</span>
                <span className="font-semibold text-primary tabular-nums shrink-0">{completedCount}/{chapters.length} ({progressPercent}%)</span>
              </div>
              <div className="mt-1.5 h-1.5 bg-secondary rounded-full overflow-hidden">
                <div
                  className="h-full gradient-golden rounded-full transition-[width] duration-300"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            </section>
          ) : null}
          </div>

          {/* Active Build Challenges */}
          {buildEnrollments.length > 0 && (
            <section className={cn(mobileTab === 'overview' ? 'block' : 'hidden lg:block', 'rounded-2xl p-4 sm:p-5 bg-card border border-border/75')}>
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-base sm:text-lg font-display font-bold text-foreground flex items-center gap-2">
                  <Code2 className="w-4 h-4 sm:w-5 sm:h-5 text-primary" aria-hidden="true" /> Active Build Challenges
                </h2>
                <Link to="/projects" className="text-xs font-semibold text-primary hover:underline flex items-center gap-1">
                  View all <ChevronRight className="w-3 h-3" aria-hidden="true" />
                </Link>
              </div>

              <div className="divide-y divide-border/50">
                {buildEnrollments.map((enrollment: any) => {
                  const totalStages = enrollment.apprenticeship_programs?.total_projects || 10;
                  const currentStage = enrollment.current_stage || 1;
                  const pct = Math.round((currentStage / totalStages) * 100);

                  return (
                    <Link
                      key={enrollment.id}
                      to={`/projects/${enrollment.apprenticeship_programs?.slug}`}
                      className="flex items-center gap-3.5 py-2.5 -mx-2 px-2 rounded-xl hover:bg-secondary/60 transition-colors group"
                    >
                      <div className="shrink-0">
                        <ProgressRing value={pct} size={44} strokeWidth={4} label={`${pct}%`} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-[11px] text-muted-foreground font-medium capitalize">{enrollment.language}</p>
                        <h3 className="text-sm font-semibold text-foreground truncate">{enrollment.apprenticeship_programs?.title}</h3>
                        <p className="text-xs text-muted-foreground tabular-nums">Stage {currentStage} of {totalStages}</p>
                      </div>
                      <ArrowRight className="w-4 h-4 shrink-0 text-primary" aria-hidden="true" />
                    </Link>
                  );
                })}
              </div>
            </section>
          )}

          {/* Apprenticeship Programs */}
          {appEnrollments.length > 0 && (
            <section className={cn(mobileTab === 'overview' ? 'block' : 'hidden lg:block', 'rounded-2xl p-4 sm:p-5 bg-card border border-border/75')}>
              <h2 className="text-base sm:text-lg font-display font-bold text-foreground flex items-center gap-2 mb-3">
                <Trophy className="w-4 h-4 sm:w-5 sm:h-5 text-primary" aria-hidden="true" /> Apprenticeship Programs
              </h2>
              <div className="divide-y divide-border/50">
                {appEnrollments.map((enrollment: any) => {
                  const pct = Math.round(Number(enrollment.progress_percentage || 0));
                  return (
                    <Link
                      key={enrollment.id}
                      to={`/apprenticeship/enrollments/${enrollment.id}`}
                      className="flex items-center gap-3.5 py-2.5 -mx-2 px-2 rounded-xl hover:bg-secondary/60 transition-colors group"
                    >
                      <div className="shrink-0">
                        <ProgressRing value={pct} size={44} strokeWidth={4} label={`${pct}%`} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-[11px] text-muted-foreground font-medium">{enrollment.learning_path}</p>
                        <h3 className="text-sm font-semibold text-foreground truncate">{enrollment.apprenticeship_programs?.title}</h3>
                        <p className="text-xs text-muted-foreground tabular-nums">
                          {enrollment.completed_projects}/{enrollment.total_projects} projects · Project {enrollment.current_project_number}
                        </p>
                      </div>
                      <ArrowRight className="w-4 h-4 shrink-0 text-primary" aria-hidden="true" />
                    </Link>
                  );
                })}
              </div>
            </section>
          )}

          {/* Upgrade note — returning learners only */}
          {!isPaid && !isFirstTime && (
            <section className={cn(mobileTab === 'overview' ? 'block' : 'hidden lg:block', 'rounded-2xl p-4 sm:p-5 border border-primary/20 bg-card')}>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-base font-display font-bold text-foreground flex items-center gap-2">
                    <Crown className="w-4 h-4 text-reward-text shrink-0" aria-hidden="true" /> Unlock Forge Pro
                  </h2>
                  <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
                    All chapters, AI mentoring, and Docker-verified projects in one plan.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => checkout.open()}
                  className="shrink-0 w-full sm:w-auto px-4 py-2.5 rounded-xl bg-primary text-primary-foreground font-semibold text-sm hover:bg-primary/90 transition-colors inline-flex items-center justify-center gap-2"
                >
                  View Plans <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </section>
          )}
        </div>

        {/* Sidebar */}
        <div className="min-w-0 space-y-5">
          {/* College tests (Forge Campus students only) */}
          <div className={cn(isFirstTime || mobileTab === 'overview' ? 'block' : 'hidden lg:block', 'space-y-5')}>
            <CollegeTestsWidget />
            {questsLoading ? (
              <Skeleton className="h-36 w-full rounded-2xl" />
            ) : dailyQuests ? (
              <DailyQuestsWidget data={dailyQuests} />
            ) : null}
          </div>

          {!isFirstTime && (
            <div className={cn(mobileTab === 'progress' ? 'block' : 'hidden lg:block', 'space-y-5')}>
              <ReadinessCard compact />
              <KnowledgeGraphWidget />
              <div className="rounded-2xl p-4 sm:p-5 bg-card border border-border/75">
                <h3 className="text-sm font-display font-bold text-foreground mb-3">Problems Breakdown</h3>
                <div className="space-y-3">
                  {[
                    { label: 'Easy', value: profileStats?.easy_solved || 0, color: 'bg-success', textColor: 'text-success' },
                    { label: 'Medium', value: profileStats?.medium_solved || 0, color: 'bg-reward', textColor: 'text-reward-text' },
                    { label: 'Hard', value: profileStats?.hard_solved || 0, color: 'bg-destructive', textColor: 'text-destructive' },
                  ].map(item => (
                    <div key={item.label}>
                      <div className="flex justify-between text-xs mb-1">
                        <span className="font-medium text-muted-foreground">{item.label}</span>
                        <span className={cn('font-bold tabular-nums', item.textColor)}>{item.value}</span>
                      </div>
                      <div className="h-1.5 bg-secondary rounded-full overflow-hidden">
                        <div
                          className={cn('h-full rounded-full', item.color)}
                          style={{ width: `${Math.min(100, (item.value / Math.max(1, profileStats?.total_solved || 1)) * 100)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {!isFirstTime && (
            <div className={cn(mobileTab === 'activity' ? 'block' : 'hidden lg:block', 'space-y-5')}>
              <AchievementsWidget />
              <ActivityFeed />
              <div className="rounded-2xl p-4 sm:p-5 bg-card border border-border/75">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-sm font-display font-bold text-foreground flex items-center gap-2">
                    <Flame className="w-4 h-4 text-reward-text" aria-hidden="true" />
                    {format(new Date(), 'MMMM yyyy')}
                  </h3>
                  {streak > 0 && (
                    <span className="text-xs font-bold text-reward-text bg-reward/10 px-2 py-0.5 rounded-full tabular-nums">{formatStreakDays(streak)}</span>
                  )}
                </div>
                {heatmapLoading ? (
                  <Skeleton className="h-28 w-full rounded-lg" />
                ) : hasActivityData ? (
                  <ActivityCalendar heatmap={heatmap} />
                ) : (
                  <div className="flex flex-col items-center justify-center h-28 bg-secondary/40 rounded-lg border border-dashed border-border/60">
                    <Flame className="w-6 h-6 text-muted-foreground mb-1.5" aria-hidden="true" />
                    <p className="text-xs font-medium text-muted-foreground">Start your streak today</p>
                  </div>
                )}
                <div className="flex items-center justify-between mt-3 text-[11px] text-muted-foreground" aria-hidden="true">
                  <span>Less</span>
                  <div className="flex gap-1">
                    <div className="w-3 h-3 rounded-sm bg-secondary/60" />
                    <div className="w-3 h-3 rounded-sm bg-reward/50" />
                    <div className="w-3 h-3 rounded-sm bg-reward/80" />
                    <div className="w-3 h-3 rounded-sm bg-reward" />
                  </div>
                  <span>More</span>
                </div>
              </div>
              <ReferralWidget />
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default Index;

// ─── Knowledge Graph Widget ──────────────────────────────────────────────────
function KnowledgeGraphWidget() {
  const { knowledgeGraph, weakAreas, strongAreas, isLoading } = useRoadmap();
  if (isLoading || knowledgeGraph.length === 0) return null;

  const topItems = [
    ...weakAreas.slice(0, 2).map(k => ({ ...k, type: 'weak' as const })),
    ...strongAreas.slice(0, 2).map(k => ({ ...k, type: 'strong' as const })),
  ];

  return (
    <section className="rounded-2xl p-4 sm:p-5 bg-card border border-border/75">
      <h3 className="text-sm font-display font-bold text-foreground mb-3 flex items-center gap-2">
        <Brain className="w-4 h-4 text-primary" aria-hidden="true" />
        Knowledge Map
      </h3>
      <div className="space-y-2.5">
        {topItems.map(item => (
          <div key={item.topic}>
            <div className="flex items-center justify-between text-xs mb-1">
              <span className="font-medium text-foreground truncate max-w-[160px] flex items-center gap-1">
                {item.type === 'weak' && <AlertTriangle className="w-3 h-3 text-reward-text shrink-0" aria-hidden="true" />}
                {item.topic}
              </span>
              <span className={cn('font-bold tabular-nums', scoreTextClass(item.proficiency))}>
                {item.proficiency}%
              </span>
            </div>
            <div className="h-1.5 bg-secondary rounded-full overflow-hidden">
              <div
                className={cn('h-full rounded-full', scoreBarClass(item.proficiency))}
                style={{ width: `${item.proficiency}%` }}
              />
            </div>
          </div>
        ))}
      </div>
      {weakAreas.length > 0 && (
        <p className="text-[11px] text-muted-foreground mt-3">
          Focus next on <strong className="text-reward-text">{weakAreas[0].topic}</strong> to raise your score fastest.
        </p>
      )}
    </section>
  );
}

// ─── Referral Earnings Widget ──────────────────────────────────────────────────
function ReferralWidget() {
  const { data: refInfo } = useApiQuery<any>(['referral-info'], '/referrals/info');

  const referralsCount = refInfo?.stats?.active_referrals ?? refInfo?.stats?.total_referrals ?? 0;
  const tiers: Array<{ min: number; max: number; name?: string }> = refInfo?.tiers?.length
    ? refInfo.tiers
    : [{ min: 0, max: 5 }];
  const currentTier = refInfo?.current_tier || tiers[0];
  const nextTier = tiers.find((t) => t.min > (currentTier?.min ?? 0));
  const target = nextTier?.min ?? currentTier?.max ?? 5;
  const progressPercent = target > 0 ? Math.min(100, Math.round((referralsCount / target) * 100)) : 100;
  const remaining = Math.max(0, target - referralsCount);

  return (
    <Link to="/referrals" className="block rounded-2xl p-4 sm:p-5 bg-card border border-border/75 hover:border-primary/40 transition-colors">
      <h3 className="text-sm font-display font-bold text-foreground mb-1 flex items-center gap-2">
        <Gift className="w-4 h-4 text-reward-text" aria-hidden="true" />
        Earn Free Pro
      </h3>
      <p className="text-xs text-muted-foreground mb-3">Invite friends to unlock Pro features</p>
      <div className="space-y-1">
        <div className="flex justify-between text-xs font-semibold">
          <span className="text-foreground tabular-nums">{referralsCount} joined</span>
          <span className="text-reward-text">
            {nextTier ? `${nextTier.name || 'Next tier'}: ${target}` : 'Max tier reached'}
          </span>
        </div>
        <div className="h-1.5 bg-secondary rounded-full overflow-hidden">
          <div className="h-full bg-reward rounded-full" style={{ width: `${progressPercent}%` }} />
        </div>
        <p className="text-[11px] text-muted-foreground text-right">
          {nextTier ? `${remaining} more to go` : "You're at the top tier"}
        </p>
      </div>
    </Link>
  );
}
