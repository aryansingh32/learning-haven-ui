import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  AlertTriangle,
  Award,
  Check,
  ExternalLink,
  Flame,
  Share2,
  Sparkles,
  Trophy,
} from 'lucide-react';
import { MOTION_DURATION, MOTION_EASE, SCALE_IN_PROPS } from '@/lib/motion';
import { ReadinessCard } from '@/features/dashboard/ReadinessCard';
import { AnimatedNumber } from '@/components/forge-motion/KineticControls';
import { StreakGraph } from '@/components/StreakGraph';
import { useApiQuery } from '@/hooks/useApi';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/context/AuthContext';
import { cn } from '@/lib/utils';
import { scoreBarClass } from '@/lib/scoreTone';
import { useRoadmap } from '@/context/RoadmapContext';
import { SkillsProfileCard } from '@/features/account/SkillsProfileCard';
import { accountApi, portfolioUrl } from '@/features/account/account.service';
import { fetchAchievements, ACHIEVEMENTS_KEY } from '@/features/achievements/achievements.service';
import {
  WeeklyMissions,
  CodingStreakCard,
  Milestones,
  Collections,
  LeaderboardPanel,
  useAnnounceMilestones,
} from '@/features/achievements/AchievementSections';
import { EmptyState } from '@/components/shared';

type ProfileTab = 'overview' | 'achievements' | 'skills' | 'activity';

const PROFILE_TABS: readonly { id: ProfileTab; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'achievements', label: 'Achievements' },
  { id: 'skills', label: 'Skills' },
  { id: 'activity', label: 'Activity' },
];

function parseTab(raw: string | null): ProfileTab {
  if (raw === 'achievements' || raw === 'skills' || raw === 'activity' || raw === 'overview') return raw;
  return 'overview';
}

const ProfilePage = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = parseTab(searchParams.get('tab'));
  const [copiedProfile, setCopiedProfile] = useState(false);
  const reduce = useReducedMotion();

  const setActiveTab = (next: ProfileTab) => {
    setSearchParams((prev) => {
      const p = new URLSearchParams(prev);
      if (next === 'overview') p.delete('tab');
      else p.set('tab', next);
      return p;
    }, { replace: true });
  };

  const { data: portfolio } = useQuery({ queryKey: ['portfolio-editor'], queryFn: accountApi.portfolio, retry: false });

  const { data: profileStats, isLoading, isError, refetch, isFetching } = useApiQuery<any>(
    ['user-profile-stats'],
    '/users/me/stats'
  );

  const {
    data: achievements,
    isLoading: achLoading,
    isError: achError,
    refetch: refetchAch,
    isFetching: achFetching,
  } = useQuery({
    queryKey: ACHIEVEMENTS_KEY,
    queryFn: fetchAchievements,
    staleTime: 30_000,
    retry: false,
  });
  useAnnounceMilestones(achievements);

  const rawName = String(profileStats?.full_name || (user as any)?.full_name || 'Learner').trim();
  const userName = rawName ? rawName.replace(/\b\w/g, (c) => c.toUpperCase()) : 'Learner';
  const firstName = userName.split(' ')[0];
  const streak = profileStats?.streak ?? profileStats?.current_streak ?? 0;
  const xp = profileStats?.xp || 0;
  const apprenticeshipXp = profileStats?.apprenticeship_xp || 0;
  const level = profileStats?.level || 1;
  const totalSolved = profileStats?.total_solved || 0;
  const chaptersCompleted = profileStats?.chapters_completed || 0;
  const college = profileStats?.college_name || (user as any)?.college_name || '';
  const earnedBadges = Array.isArray(profileStats?.badges) ? profileStats.badges : [];
  const activityTimeline = Array.isArray(profileStats?.timeline) ? profileStats.timeline : [];

  const totalEarnedCollections = achievements?.collections?.reduce((s, c) => s + c.earned, 0) ?? 0;
  const totalCollectionBadges = achievements?.collections?.reduce((s, c) => s + c.total, 0) ?? 0;
  const claimableMissions = achievements?.missions?.filter((m) => m.state === 'claimable').length ?? 0;

  if (isLoading) {
    return (
      <motion.div
        initial={reduce ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: reduce ? 0 : MOTION_DURATION.micro, ease: MOTION_EASE.out }}
        className="w-full max-w-[1560px] mx-auto space-y-6 pb-12"
        aria-busy="true"
      >
        <Skeleton className="h-32 w-full rounded-2xl" />
        <Skeleton className="h-11 w-80 rounded-lg" />
        <Skeleton className="h-44 w-full rounded-2xl" />
      </motion.div>
    );
  }

  if (isError && !profileStats) {
    return (
      <div className="w-full max-w-[1560px] mx-auto py-12">
        <div role="alert" className="border-y border-border py-8 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <AlertTriangle className="h-5 w-5 text-error shrink-0" aria-hidden="true" />
            <p className="text-base text-foreground">Could not load your profile stats right now.</p>
          </div>
          <button
            type="button"
            onClick={() => refetch()}
            disabled={isFetching}
            className="forge-press inline-flex min-h-11 items-center rounded-full border border-border px-5 text-sm font-semibold text-foreground hover:bg-secondary disabled:opacity-60"
          >
            Try again
          </button>
        </div>
      </div>
    );
  }

  const handleTabKeyDown = (e: React.KeyboardEvent, idx: number) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const nextIdx = (idx + (e.key === 'ArrowRight' ? 1 : -1) + PROFILE_TABS.length) % PROFILE_TABS.length;
    setActiveTab(PROFILE_TABS[nextIdx].id);
  };

  return (
    <div className="w-full max-w-[1560px] mx-auto space-y-6 pb-14 lg:pb-10">
      {/* Elevated Profile Command Header */}
      <motion.header
        initial={reduce ? false : { opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: reduce ? 0 : MOTION_DURATION.ui, ease: MOTION_EASE.out }}
        className="rounded-2xl border border-primary/20 bg-gradient-to-br from-card via-card to-primary/[0.05] p-5 sm:p-6"
      >
        <div className="flex flex-wrap items-start justify-between gap-5">
          <div className="flex items-start gap-4 min-w-0">
            <div className="w-16 h-16 sm:w-[72px] sm:h-[72px] rounded-2xl bg-ink text-ink-foreground flex items-center justify-center font-display font-bold text-2xl sm:text-3xl overflow-hidden shrink-0 ring-2 ring-border">
              {profileStats?.avatar_url ? (
                <img
                  src={profileStats.avatar_url}
                  alt={userName}
                  loading="lazy"
                  decoding="async"
                  width={72}
                  height={72}
                  className="w-full h-full object-cover"
                />
              ) : (
                firstName.charAt(0)
              )}
            </div>
            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-display text-[24px] leading-[30px] md:text-[32px] md:leading-[38px] font-bold tracking-[-0.02em] text-foreground">
                  {userName}
                </h1>
                <span className="inline-flex items-center gap-1 rounded-full bg-learn/20 px-2.5 py-0.5 text-[12px] font-semibold text-reward-text tabular-nums">
                  <Sparkles className="h-3 w-3" aria-hidden="true" /> Level {level}
                </span>
                {streak > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-0.5 text-[12px] font-semibold text-foreground tabular-nums">
                    <Flame className="h-3 w-3 text-reward-text" aria-hidden="true" /> {streak}d streak
                  </span>
                )}
              </div>
              {college && <p className="text-sm text-muted-foreground">{college}</p>}
              <div className="pt-1 flex items-center gap-3 max-w-sm">
                <div className="h-2 flex-1 bg-secondary rounded-full overflow-hidden">
                  <div
                    className="forge-bar-fill h-full w-full bg-gradient-to-r from-primary to-career rounded-full"
                    style={{ '--bar-scale': Math.max(0, Math.min(100, profileStats?.level_progress ?? 0)) / 100 } as React.CSSProperties}
                  />
                </div>
                <span className="text-[13px] text-muted-foreground tabular-nums shrink-0">
                  {profileStats?.xp_to_next_level ? `${profileStats.xp_to_next_level} XP to Lv ${level + 1}` : `${xp.toLocaleString('en-IN')} XP`}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {portfolio?.portfolio?.is_public ? (
              <>
                <button
                  type="button"
                  onClick={async () => {
                    const url = portfolioUrl(portfolio.portfolio!.handle);
                    try {
                      await navigator.clipboard.writeText(url);
                      setCopiedProfile(true);
                      setTimeout(() => setCopiedProfile(false), 2000);
                    } catch {
                      window.prompt('Copy your portfolio link:', url);
                    }
                  }}
                  className={cn(
                    'forge-press inline-flex min-h-11 items-center gap-2 rounded-full px-5 text-sm font-semibold transition-colors',
                    copiedProfile
                      ? 'bg-success text-success-foreground'
                      : 'bg-ink text-ink-foreground hover:opacity-90'
                  )}
                >
                  <AnimatePresence mode="wait" initial={false}>
                    <motion.span
                      key={copiedProfile ? 'copied' : 'copy'}
                      initial={reduce ? false : SCALE_IN_PROPS.initial}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={reduce ? undefined : SCALE_IN_PROPS.exit}
                      transition={{ duration: reduce ? 0 : MOTION_DURATION.micro, ease: MOTION_EASE.out }}
                      className="inline-flex items-center gap-2"
                    >
                      {copiedProfile ? (
                        <>
                          <Check className="w-4 h-4" aria-hidden="true" />
                          Link copied
                        </>
                      ) : (
                        <>
                          <Share2 className="w-4 h-4" aria-hidden="true" />
                          Copy portfolio link
                        </>
                      )}
                    </motion.span>
                  </AnimatePresence>
                </button>
                <a
                  href={`/u/${portfolio.portfolio.handle}`}
                  target="_blank"
                  rel="noreferrer"
                  className="forge-press inline-flex min-h-11 items-center gap-1.5 rounded-full border border-border px-4 text-sm font-semibold text-foreground hover:bg-secondary"
                >
                  View public <ExternalLink className="w-4 h-4" aria-hidden="true" />
                </a>
              </>
            ) : (
              <button
                type="button"
                onClick={() => navigate('/settings/portfolio')}
                className="forge-press inline-flex min-h-11 items-center gap-2 rounded-full border border-border bg-background px-5 text-sm font-semibold text-primary hover:bg-secondary"
              >
                Set up public portfolio
              </button>
            )}
          </div>
        </div>
      </motion.header>

      {/* Open underline tabs — Achievements lives directly inside Profile */}
      <div className="forge-sticky-bar forge-sticky-surface z-10 flex overflow-x-auto hide-scrollbar border-b border-border gap-1 -mx-4 px-4 sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0" role="tablist" aria-label="Profile sections">
        {PROFILE_TABS.map((tab, idx) => {
          const badgeCount =
            tab.id === 'achievements'
              ? claimableMissions > 0
                ? `${claimableMissions} ready`
                : totalCollectionBadges > 0
                  ? `${totalEarnedCollections}/${totalCollectionBadges}`
                  : null
              : null;

          return (
            <button
              key={tab.id}
              id={`profile-tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              aria-controls={`profile-panel-${tab.id}`}
              tabIndex={activeTab === tab.id ? 0 : -1}
              onKeyDown={(e) => handleTabKeyDown(e, idx)}
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                'forge-press relative min-h-11 px-4 inline-flex items-center gap-2 text-sm font-semibold whitespace-nowrap shrink-0 transition-colors -mb-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                activeTab === tab.id
                  ? 'text-primary'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <span>{tab.label}</span>
              {badgeCount && (
                <span
                  className={cn(
                    'rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums',
                    claimableMissions > 0
                      ? 'bg-learn text-learn-foreground'
                      : 'bg-secondary text-muted-foreground'
                  )}
                >
                  {badgeCount}
                </span>
              )}
              {activeTab === tab.id && (
                <motion.span
                  aria-hidden="true"
                  initial={reduce ? false : { opacity: 0, scaleX: 0.85 }}
                  animate={{ opacity: 1, scaleX: 1 }}
                  transition={{ duration: reduce ? 0 : MOTION_DURATION.micro, ease: MOTION_EASE.out }}
                  className="absolute inset-x-2 bottom-0 h-0.5 origin-center rounded-full bg-primary"
                />
              )}
            </button>
          );
        })}
      </div>

      <AnimatePresence mode="wait" initial={false}>
      {activeTab === 'overview' && (
        <motion.div
          key="overview"
          role="tabpanel"
          id="profile-panel-overview"
          aria-labelledby="profile-tab-overview"
          initial={reduce ? false : { opacity: 0, y: 5 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduce ? undefined : { opacity: 0, y: -3 }}
          transition={{ duration: reduce ? 0 : MOTION_DURATION.ui, ease: MOTION_EASE.out }}
          className="space-y-8"
        >
          <dl className="grid grid-cols-2 sm:grid-cols-4 border-b border-border pb-6 gap-y-4 sm:divide-x sm:divide-border">
            {[
              { label: 'Total XP', node: <AnimatedNumber value={xp} locale /> },
              { label: 'Day streak', node: <AnimatedNumber value={streak} /> },
              { label: 'Problems solved', node: <AnimatedNumber value={totalSolved} /> },
              { label: 'Chapters done', value: String(chaptersCompleted) },
            ].map((stat, idx) => (
              <div key={stat.label} className={cn(idx > 0 && 'sm:pl-6', idx < 3 && 'sm:pr-6')}>
                <dt className="text-sm text-muted-foreground">{stat.label}</dt>
                <dd className="text-2xl font-bold text-foreground tabular-nums mt-0.5">{'node' in stat ? stat.node : stat.value}</dd>
              </div>
            ))}
          </dl>

          <StreakGraph
            streak={streak}
            longestStreak={profileStats?.longest_streak ?? achievements?.coding_streak?.longest}
          />

          {/* Quick summary linking straight to the merged Achievements tab */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-6">
            <div className="flex items-start gap-3 min-w-0">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-learn/20 text-reward-text">
                <Award className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h2 className="font-sans text-base font-semibold text-foreground">
                  Missions, badges &amp; leaderboard
                </h2>
                <p className="text-sm text-muted-foreground tabular-nums">
                  {totalCollectionBadges > 0
                    ? `${totalEarnedCollections} of ${totalCollectionBadges} collection badges earned${claimableMissions > 0 ? ` · ${claimableMissions} mission ready to claim` : ''}`
                    : 'Track weekly missions, milestones, streaks, and leaderboard rank inside your profile.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('achievements')}
              className="forge-press inline-flex min-h-10 items-center rounded-full border border-border px-4 text-sm font-semibold text-primary hover:bg-secondary shrink-0"
            >
              Open achievements
            </button>
          </div>

          {xp === 0 && totalSolved === 0 && (
            <EmptyState
              icon={<Trophy className="w-5 h-5" aria-hidden="true" />}
              title="Ready to start your journey?"
              description="Solve your first problem or open chapter 1 to build your verified progress here."
              actionLabel="Open courses"
              actionTo="/courses"
            />
          )}

          {apprenticeshipXp > 0 && (
            <div className="border-b border-border pb-6 space-y-1">
              <p className="text-sm text-muted-foreground">Apprenticeship XP</p>
              <p className="text-2xl font-bold text-foreground tabular-nums">{apprenticeshipXp.toLocaleString('en-IN')}</p>
              <p className="text-sm text-muted-foreground">Earned from verified apprenticeship project stages and completions.</p>
            </div>
          )}

          <ReadinessCard />
        </motion.div>
      )}

      {activeTab === 'achievements' && (
        <motion.div
          key="achievements"
          role="tabpanel"
          id="profile-panel-achievements"
          aria-labelledby="profile-tab-achievements"
          initial={reduce ? false : { opacity: 0, y: 5 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduce ? undefined : { opacity: 0, y: -3 }}
          transition={{ duration: reduce ? 0 : MOTION_DURATION.ui, ease: MOTION_EASE.out }}
          className="space-y-8"
        >
          {achLoading && (
            <div className="space-y-6" aria-busy="true">
              <Skeleton className="h-32 w-full rounded-2xl" />
              <Skeleton className="h-44 w-full rounded-lg" />
              <Skeleton className="h-32 w-full rounded-lg" />
            </div>
          )}
          {achError && !achievements && (
            <div role="alert" className="border-y border-border py-8 flex flex-wrap items-center justify-between gap-4">
              <p className="text-base text-foreground">Could not load your achievements right now.</p>
              <button
                type="button"
                onClick={() => void refetchAch()}
                disabled={achFetching}
                className="forge-press inline-flex min-h-11 items-center rounded-full border border-border px-5 text-sm font-semibold text-foreground hover:bg-secondary disabled:opacity-60"
              >
                Try again
              </button>
            </div>
          )}
          {achievements && (
            <div className="grid lg:grid-cols-[minmax(0,1fr)_340px] gap-10 items-start">
              <div className="space-y-10 min-w-0">
                <WeeklyMissions data={achievements} />
                <Milestones data={achievements} />
                <Collections data={achievements} />
              </div>
              <aside className="space-y-10 min-w-0 lg:border-l lg:border-border lg:pl-8">
                <CodingStreakCard data={achievements} />
                <LeaderboardPanel />
              </aside>
            </div>
          )}
        </motion.div>
      )}

      {activeTab === 'skills' && (
        <motion.div
          key="skills"
          role="tabpanel"
          id="profile-panel-skills"
          aria-labelledby="profile-tab-skills"
          initial={reduce ? false : { opacity: 0, y: 5 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduce ? undefined : { opacity: 0, y: -3 }}
          transition={{ duration: reduce ? 0 : MOTION_DURATION.ui, ease: MOTION_EASE.out }}
        >
          <SkillsProfileCard />
        </motion.div>
      )}

      {activeTab === 'activity' && (
        <motion.div
          key="activity"
          role="tabpanel"
          id="profile-panel-activity"
          aria-labelledby="profile-tab-activity"
          initial={reduce ? false : { opacity: 0, y: 5 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduce ? undefined : { opacity: 0, y: -3 }}
          transition={{ duration: reduce ? 0 : MOTION_DURATION.ui, ease: MOTION_EASE.out }}
          className="space-y-10"
        >
          <section className="space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border pb-3">
              <h2 className="font-display text-[22px] leading-[28px] font-semibold tracking-[-0.015em] text-foreground">
                Chapter badges ({earnedBadges.length})
              </h2>
              <button
                type="button"
                onClick={() => setActiveTab('achievements')}
                className="min-h-11 inline-flex items-center text-sm font-semibold text-primary hover:underline underline-offset-4"
              >
                All missions and badges
              </button>
            </div>
            {earnedBadges.length > 0 ? (
              <ul className="divide-y divide-border">
                {earnedBadges.map((badge: { name: string; xp: number }) => (
                  <li key={badge.name} className="flex items-center justify-between gap-3 py-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-8 h-8 rounded-full bg-learn text-learn-foreground flex items-center justify-center shrink-0">
                        <Trophy className="w-4 h-4" aria-hidden="true" />
                      </span>
                      <span className="text-base font-semibold text-foreground">{badge.name}</span>
                    </div>
                    <span className="text-sm font-semibold text-reward-text tabular-nums shrink-0">{badge.xp} XP</span>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState
                icon={<Trophy className="w-5 h-5" aria-hidden="true" />}
                title="No chapter badges yet"
                description="Complete your first chapter to unlock your first badge."
                actionLabel="Open courses"
                actionTo="/courses"
              />
            )}
          </section>

          <ProfileKnowledgeWidget />

          <section className="space-y-3">
            <h2 className="font-display text-[22px] leading-[28px] font-semibold tracking-[-0.015em] text-foreground border-b border-border pb-3">
              Activity timeline
            </h2>
            {activityTimeline.length > 0 ? (
              <ol className="relative space-y-4 pl-7">
                <div className="absolute left-[9px] top-2 bottom-2 w-0.5 bg-border" aria-hidden="true" />
                {activityTimeline.map((item: { day: number; action: string; done?: boolean }, i: number) => (
                  <li key={i} className="relative">
                    <span
                      aria-hidden="true"
                      className={cn(
                        'absolute -left-7 top-1 w-5 h-5 rounded-full flex items-center justify-center border-2 border-background',
                        item.done ? 'bg-success' : 'bg-primary'
                      )}
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-card" />
                    </span>
                    <p className="text-sm font-semibold text-foreground tabular-nums">Day {item.day}</p>
                    <p className="text-sm text-muted-foreground">{item.action}</p>
                  </li>
                ))}
              </ol>
            ) : (
              <EmptyState
                icon={<Trophy className="w-5 h-5" aria-hidden="true" />}
                title="Your timeline is empty"
                description="Every problem you solve and chapter you finish appears here."
                actionLabel="Start practicing"
                actionTo="/topics"
              />
            )}
          </section>
        </motion.div>
      )}
      </AnimatePresence>
    </div>
  );
};

export default ProfilePage;

function ProfileKnowledgeWidget() {
  const { knowledgeGraph, isLoading } = useRoadmap();
  if (isLoading || knowledgeGraph.length === 0) return null;

  const sorted = [...knowledgeGraph].sort((a, b) => b.proficiency - a.proficiency);

  return (
    <section className="space-y-3">
      <h2 className="font-display text-[22px] leading-[28px] font-semibold tracking-[-0.015em] text-foreground border-b border-border pb-3">
        Knowledge map ({knowledgeGraph.length} topics)
      </h2>
      <ul className="divide-y divide-border">
        {sorted.slice(0, 8).map((topic) => (
          <li key={topic.topic} className="py-3 space-y-1.5">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="font-semibold text-foreground">{topic.topic}</span>
              <span className="text-muted-foreground tabular-nums shrink-0">{topic.solved}/{topic.total}</span>
            </div>
            <div className="h-1.5 bg-secondary rounded-full overflow-hidden">
              <div
                className={cn('forge-bar-fill h-full w-full rounded-full', scoreBarClass(topic.proficiency))}
                style={{ '--bar-scale': Math.max(0, Math.min(100, topic.proficiency)) / 100 } as React.CSSProperties}
              />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
