import { ReadinessCard } from '@/features/dashboard/ReadinessCard';
import { Award, Flame, Zap, Target, BookOpen, Calendar, Share2, ExternalLink, Trophy, Brain, AlertTriangle, Check } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useApiQuery } from '@/hooks/useApi';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/context/AuthContext';
import { cn } from '@/lib/utils';
import { scoreBarClass } from '@/lib/scoreTone';
import { useRoadmap } from '@/context/RoadmapContext';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { SkillsProfileCard } from '@/features/account/SkillsProfileCard';
import { accountApi, portfolioUrl } from '@/features/account/account.service';

const ProfilePage = () => {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [copiedProfile, setCopiedProfile] = useState(false);
  const { data: portfolio } = useQuery({ queryKey: ['portfolio-editor'], queryFn: accountApi.portfolio, retry: false });

  // Keep ALL existing API calls
  const { data: profileStats, isLoading, isError, refetch, isFetching } = useApiQuery<any>(
    ['user-profile-stats'],
    '/users/me/stats'
  );

  const userName = profileStats?.full_name || (user as any)?.full_name || 'Learner';
  const firstName = userName.split(' ')[0];
  const streak = profileStats?.current_streak || 0;
  const xp = profileStats?.xp || 0;
  const apprenticeshipXp = profileStats?.apprenticeship_xp || 0;
  const level = profileStats?.level || 1;
  const totalSolved = profileStats?.total_solved || 0;
  const chaptersCompleted = profileStats?.chapters_completed || 0;
  const college = profileStats?.college_name || (user as any)?.college_name || '';

  // Build badges from completed chapters
  const earnedBadges = profileStats?.badges || [];

  // Activity timeline from completed chapters
  const activityTimeline = profileStats?.timeline || [];

  if (isLoading) {
    return (
    <div className="max-w-7xl mx-auto space-y-4">
      <Skeleton className="h-40 w-full rounded-2xl" />
      <Skeleton className="h-24 w-full rounded-2xl" />
      <Skeleton className="h-32 w-full rounded-2xl" />
    </div>
    );
  }

  if (isError && !profileStats) {
    return (
      <div className="max-w-7xl mx-auto py-12">
        <div role="alert" className="rounded-2xl border border-destructive/30 bg-destructive/5 p-8 text-center space-y-3">
          <AlertTriangle className="h-6 w-6 text-destructive mx-auto" />
          <p className="text-sm font-medium text-foreground">Couldn&apos;t load your profile stats right now.</p>
          <button
            type="button"
            onClick={() => refetch()}
            disabled={isFetching}
            className="px-4 py-2 rounded-xl border border-border bg-background text-sm font-medium hover:bg-secondary disabled:opacity-50"
          >
            Try again
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-20 lg:pb-8">
      {/* Profile Header */}
      <div className="rounded-2xl border border-border/75 bg-card p-5 sm:p-6">
        <div className="flex items-start gap-4">
          <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl gradient-golden text-reward-foreground shadow-sm flex items-center justify-center font-display font-bold text-2xl overflow-hidden shrink-0">
            {profileStats?.avatar_url ? (
              <img
                src={profileStats.avatar_url}
                alt={userName}
                loading="lazy"
                decoding="async"
                width={80}
                height={80}
                className="w-full h-full object-cover"
              />
            ) : (
              firstName.charAt(0)
            )}
          </div>
          <div className="flex-1 min-w-0">
            <h1 className="font-display text-xl sm:text-2xl font-bold text-foreground">{userName}</h1>
            {college && (
              <p className="text-xs text-muted-foreground mt-0.5">
                {college}
              </p>
            )}
            {/* Level progress */}
            <div className="mt-2.5 max-w-[200px]">
              <div className="h-1.5 bg-secondary rounded-full overflow-hidden">
                <div
                  className="h-full gradient-golden rounded-full transition-[width] duration-500"
                  style={{ width: `${Math.max(0, Math.min(100, profileStats?.level_progress ?? 0))}%` }}
                />
              </div>
              <p className="text-[11px] text-muted-foreground mt-1 tabular-nums">
                {profileStats?.xp_to_next_level ? `${profileStats.xp_to_next_level} XP to Level ${level + 1}` : 'Keep going!'}
              </p>
            </div>
          </div>
        </div>

        {/* Share profile: the opt-in public portfolio (W2-A1) */}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {portfolio?.portfolio?.is_public ? (
            <>
              <button
                type="button"
                onClick={async () => {
                  const profileUrl = portfolioUrl(portfolio.portfolio!.handle);
                  try {
                    await navigator.clipboard.writeText(profileUrl);
                    setCopiedProfile(true);
                    setTimeout(() => setCopiedProfile(false), 2000);
                  } catch {
                    window.prompt('Copy your portfolio link:', profileUrl);
                  }
                }}
                className="text-xs min-h-9 px-3 py-2 rounded-lg bg-secondary text-foreground font-semibold flex items-center gap-1.5 hover:bg-secondary/80 transition-colors"
              >
                {copiedProfile ? <Check className="w-3.5 h-3.5 text-success" aria-hidden="true" /> : <Share2 className="w-3.5 h-3.5" aria-hidden="true" />}
                {copiedProfile ? 'Link Copied!' : 'Copy portfolio link'}
              </button>
              <a
                href={`/u/${portfolio.portfolio.handle}`}
                target="_blank"
                rel="noreferrer"
                className="text-xs min-h-9 px-3 py-2 rounded-lg bg-secondary text-muted-foreground font-semibold flex items-center gap-1.5 hover:bg-secondary/80 hover:text-foreground transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" /> View public portfolio
              </a>
            </>
          ) : (
            <button
              type="button"
              onClick={() => navigate('/settings/portfolio')}
              className="text-xs min-h-9 px-3 py-2 rounded-lg bg-secondary text-foreground font-semibold flex items-center gap-1.5 hover:bg-secondary/80 transition-colors"
            >
              <Share2 className="w-3.5 h-3.5" aria-hidden="true" /> Set up a public portfolio
            </button>
          )}
          <button
            type="button"
            onClick={() => navigate('/settings/portfolio')}
            className="text-xs min-h-9 px-3 py-2 rounded-lg text-muted-foreground font-semibold hover:bg-secondary/60 hover:text-foreground transition-colors"
          >
            {portfolio?.portfolio?.is_public ? 'Edit portfolio' : 'Private — only you see this page'}
          </button>
        </div>
      </div>

      {/* Stats Grid or First-Run CTA — placed above SkillsProfileCard for fast mobile scan */}
      {xp === 0 && totalSolved === 0 ? (
        <div className="relative rounded-2xl overflow-hidden bg-primary p-6 sm:p-8 text-primary-foreground">
          <div className="relative z-10 flex flex-col sm:flex-row items-center sm:items-start gap-6">
            <div className="w-16 h-16 rounded-2xl bg-white/15 flex items-center justify-center shrink-0">
              <Target className="w-8 h-8 text-primary-foreground" aria-hidden="true" />
            </div>
            <div className="text-center sm:text-left flex-1">
              <h2 className="font-display text-xl font-bold mb-2">Ready to start your journey?</h2>
              <p className="text-sm text-primary-foreground/90 font-medium mb-5 max-w-md">
                You haven&apos;t solved any problems yet. That&apos;s exactly why you&apos;re here. Let&apos;s fix that.
              </p>
              <button
                type="button"
                onClick={() => navigate('/courses')}
                className="bg-background text-foreground min-h-10 px-6 py-2.5 rounded-xl font-bold text-sm hover:bg-background/90 transition-colors"
              >
                Start First Mission
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {[
            { icon: Zap, label: 'Total XP', value: xp, color: 'text-reward-text' },
            { icon: Flame, label: 'Day Streak', value: streak, color: 'text-reward-text' },
            { icon: Target, label: 'Problems', value: totalSolved, color: 'text-primary' },
            { icon: BookOpen, label: 'Chapters', value: chaptersCompleted, color: 'text-success' },
          ].map((stat) => (
            <div
              key={stat.label}
              className="rounded-xl border border-border/75 bg-card p-3.5 text-center"
            >
              <stat.icon className={cn('w-5 h-5 mx-auto mb-1.5', stat.color)} aria-hidden="true" />
              <p className="font-display text-xl font-bold text-foreground tabular-nums">{stat.value}</p>
              <p className="text-[11px] text-muted-foreground">{stat.label}</p>
            </div>
          ))}
        </div>
      )}

      {apprenticeshipXp > 0 && (
        <div className="rounded-2xl border border-border/75 bg-card p-4 sm:p-5">
          <h2 className="text-sm font-bold text-foreground mb-3 flex items-center gap-2">
            <Zap className="w-4 h-4 text-reward-text" aria-hidden="true" />
            Apprenticeship XP
          </h2>
          <div className="rounded-xl border border-reward/20 bg-reward/10 p-4">
            <p className="text-2xl font-display font-bold text-foreground tabular-nums">{apprenticeshipXp}</p>
            <p className="text-xs text-muted-foreground mt-1">
              XP earned from verified apprenticeship project stages and completions.
            </p>
          </div>
        </div>
      )}

      {/* Career Readiness */}
      <ReadinessCard />

      {/* Skills Profile Editor */}
      <SkillsProfileCard />

      {/* Badge Wall */}
      <div className="rounded-2xl border border-border/75 bg-card p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h2 className="text-sm font-bold text-foreground flex items-center gap-2">
            <Award className="w-4 h-4 text-reward-text" aria-hidden="true" />
            Badges Earned ({earnedBadges.length})
          </h2>
          <Link to="/achievements" className="text-xs font-semibold text-primary hover:underline shrink-0">
            Collections, missions &amp; leaderboard →
          </Link>
        </div>
        {earnedBadges.length > 0 ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {earnedBadges.map((badge: { name: string; xp: number }) => (
              <div
                key={badge.name}
                className="rounded-xl bg-secondary/40 border border-border/60 p-3 text-center"
              >
                <div className="w-10 h-10 rounded-full gradient-golden text-reward-foreground shadow-sm flex items-center justify-center mx-auto mb-2">
                  <Trophy className="w-5 h-5" aria-hidden="true" />
                </div>
                <p className="text-xs font-bold text-foreground">{badge.name}</p>
                <p className="text-[11px] text-muted-foreground tabular-nums">{badge.xp} XP</p>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-center py-8 px-4 rounded-xl border border-dashed border-border/60 bg-secondary/10">
            <Trophy className="w-10 h-10 mx-auto mb-3 text-muted-foreground/30" aria-hidden="true" />
            <p className="text-sm font-semibold text-foreground">No badges yet</p>
            <p className="text-xs text-muted-foreground mt-1 max-w-xs mx-auto">
              Complete your first chapter to earn your beginner badge. It will appear right here.
            </p>
          </div>
        )}
      </div>

      {/* Knowledge Map */}
      <ProfileKnowledgeWidget />

      {/* Activity Timeline */}
      <div className="rounded-2xl border border-border/75 bg-card p-4 sm:p-5">
        <h2 className="text-sm font-bold text-foreground mb-3 flex items-center gap-2">
          <Calendar className="w-4 h-4 text-primary" aria-hidden="true" />
          Activity Timeline
        </h2>
        {activityTimeline.length > 0 ? (
          <div className="relative">
            <div className="absolute left-[9px] top-2 bottom-2 w-0.5 bg-border" />
            <div className="space-y-3">
              {activityTimeline.map((item: { day: number; action: string; done?: boolean }, i: number) => (
                <div
                  key={i}
                  className="flex items-start gap-3 relative"
                >
                  <div className={cn(
                    'w-5 h-5 rounded-full flex items-center justify-center shrink-0 z-10',
                    item.done ? 'bg-success' : 'bg-primary'
                  )}>
                    <div className="w-2 h-2 rounded-full bg-white" />
                  </div>
                  <div>
                    <p className="text-xs font-bold text-foreground tabular-nums">Day {item.day}</p>
                    <p className="text-[11px] text-muted-foreground">{item.action}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="text-center py-8 px-4 rounded-xl border border-dashed border-border/60 bg-secondary/10">
            <Calendar className="w-10 h-10 mx-auto mb-3 text-muted-foreground/30" aria-hidden="true" />
            <p className="text-sm font-semibold text-foreground">Your timeline is empty</p>
            <p className="text-xs text-muted-foreground mt-1 max-w-xs mx-auto">
              Every problem you solve and chapter you complete will be recorded here to track your consistency.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};

export default ProfilePage;

// ─── Profile Knowledge Map Widget ────────────────────────────────────────────
function ProfileKnowledgeWidget() {
  const { knowledgeGraph, isLoading } = useRoadmap();
  if (isLoading || knowledgeGraph.length === 0) return null;

  const sorted = [...knowledgeGraph].sort((a, b) => b.proficiency - a.proficiency);

  return (
    <div className="rounded-2xl border border-border/75 bg-card p-4 sm:p-5">
      <h2 className="text-sm font-bold text-foreground mb-4 flex items-center gap-2">
        <Brain className="w-4 h-4 text-primary" aria-hidden="true" />
        Knowledge Map ({knowledgeGraph.length} topics)
      </h2>
      <div className="space-y-2.5">
        {sorted.slice(0, 8).map((topic) => (
          <div key={topic.topic}>
            <div className="flex items-center justify-between text-xs mb-1 gap-2">
              <span className="font-medium text-foreground truncate flex items-center gap-1 min-w-0">
                {topic.proficiency < 30 && <AlertTriangle className="w-3 h-3 text-reward-text shrink-0" aria-hidden="true" />}
                <span className="truncate">{topic.topic}</span>
              </span>
              <span className="text-[11px] text-muted-foreground tabular-nums shrink-0">{topic.solved}/{topic.total}</span>
            </div>
            <div className="h-1.5 bg-secondary rounded-full overflow-hidden">
              <div
                className={cn('h-full rounded-full transition-[width] duration-500', scoreBarClass(topic.proficiency))}
                style={{ width: `${Math.max(0, Math.min(100, topic.proficiency))}%` }}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
