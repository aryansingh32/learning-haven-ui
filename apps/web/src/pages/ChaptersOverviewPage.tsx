import { useMemo } from "react";
import { motion, useReducedMotion } from "framer-motion";
import {
  ArrowRight, ArrowLeft, CheckCircle2, Clock, Flame, Lock,
  Brain, Timer, Grid, Type, LayoutGrid, GitMerge, Maximize2, RefreshCw, Search, ArrowDownUp,
  NotebookText, Trophy, CalendarClock, ListChecks
} from "lucide-react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { buildRouteOriginState, readNavOrigin, resolveCourseBackTarget } from "@/lib/routeNav";
import { cn } from "@/lib/utils";
import { FADE_UP_PROPS, MOTION_DURATION, MOTION_EASE, SCALE_IN_PROPS } from "@/lib/motion";
import { useLearnCourse } from "@/hooks/useLearnCourse";
import { PremiumLockBadge } from "@/components/PremiumLockBadge";
import { Skeleton } from "@/components/ui/skeleton";
import { ProgressBar } from "@/components/shared";
import { AssignedCourseBanner } from "@/features/campus/CollegeCourses";
import { formatUnlockDate } from "@/data/learning";
import { useCheckout } from '@/features/checkout/CheckoutProvider';
import { usePageCms } from '@/hooks/usePageCms';

const difficultyStyles: Record<string, string> = {
  easy: "bg-success/15 text-success-text",
  medium: "bg-learn/20 text-reward-text",
  hard: "bg-error/15 text-error",
  beginner: "bg-success/15 text-success-text",
  intermediate: "bg-learn/20 text-reward-text",
  advanced: "bg-error/15 text-error",
};

const iconMap: Record<string, typeof Grid> = {
  Brain, Timer, Grid, Type, LayoutGrid, GitMerge, Maximize2, RefreshCw, Search, ArrowDownUp,
  variables: Brain, loops: RefreshCw, functions: LayoutGrid, arrays: Grid,
};

function normalizeDifficulty(d?: string) {
  if (!d) return "medium";
  return d.toLowerCase();
}

export default function ChaptersOverviewPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const checkout = useCheckout();
  const reduce = useReducedMotion();
  const { content: chapterCms } = usePageCms('chapter_experience', {
    folioLabel: 'Forge Folio',
    mockTestLabel: 'Mock test',
    unlockCourseTitle: 'Unlock the Full Course',
  });
  const { content: routeCms } = usePageCms('route_overview', {
    backToLearnLabel: 'Back to Learn',
  });
  const { courseId } = useParams();
  const { course, chapters, isLoading, completedCount, progressPercent, gate } = useLearnCourse(courseId);
  const navOrigin = readNavOrigin(location.state, location.search);
  const backTarget = resolveCourseBackTarget({
    origin: navOrigin,
    routeSlug: (course as any)?.route_slug ?? gate?.route?.slug ?? null,
    routeTitle: (course as any)?.route_title ?? gate?.route?.title ?? null,
  });
  const courseSlugOrId = (course as any)?.slug || course?.id || courseId || '';
  const forwardChapterState = {
    fromPath: courseSlugOrId ? `/course/${encodeURIComponent(courseSlugOrId)}/chapters` : location.pathname,
    fromLabel: course?.title || 'Course syllabus',
    routeSlug: backTarget.routeSlug,
    routeTitle: backTarget.routeTitle,
  };
  const prereqBlocked = Boolean(gate?.prerequisites_blocked);
  const prerequisites = gate?.prerequisites ?? [];

  const missions = useMemo(
    () =>
      chapters.map((ch) => ({
        id: ch.id,
        order: ch.chapter_number,
        title: ch.title,
        concept: ch.topic_tag || ch.story_hook || "Master this topic step by step",
        locked: ch.status === "LOCKED" || (ch.status !== "COMPLETED" && (Boolean(ch.drip_locked) || prereqBlocked)),
        sequenceLocked: ch.status === "LOCKED",
        dripLocked: ch.status !== "COMPLETED" && Boolean(ch.drip_locked),
        availableAt: ch.available_at ?? null,
        availableAfterDays: ch.available_after_days ?? null,
        paywalled: ch.status === "LOCKED_PAYWALL",
        completedSteps: ch.completed_steps,
        totalSteps: ch.total_steps || 1,
        timeMinutes: ch.est_minutes ? Math.round(ch.est_minutes / 60) : 30,
        difficulty: normalizeDifficulty(ch.difficulty),
        icon: ch.topic_tag || "Grid",
        status: ch.status,
        reward: { xp: ch.xp_reward ?? (100 + ch.chapter_number * 25) },
      })),
    [chapters, prereqBlocked]
  );

  const activeIndex = useMemo(
    () => missions.findIndex((m) => !m.locked && !m.paywalled && m.completedSteps < m.totalSteps && m.status !== "COMPLETED"),
    [missions]
  );
  const totalXp = useMemo(
    () => missions.reduce((sum, m) => sum + (m.reward?.xp || 0), 0),
    [missions]
  );
  const totalMinutes = useMemo(
    () => missions.reduce((sum, m) => sum + (m.timeMinutes || 0), 0),
    [missions]
  );
  const totalTimeLabel =
    totalMinutes >= 60
      ? `~${(totalMinutes / 60).toFixed(totalMinutes % 60 === 0 ? 0 : 1)} hrs`
      : `~${totalMinutes} min`;
  const safeActiveIndex = activeIndex === -1 ? missions.length : activeIndex;
  const nextMission = missions[safeActiveIndex];

  if (isLoading) {
    return (
      <div className="w-full max-w-[1560px] mx-auto space-y-5 pb-12" aria-busy="true">
        <h1 className="sr-only">Loading course chapters</h1>
        <Skeleton className="h-5 w-32" />
        <div className="grid gap-6 xl:grid-cols-[340px_minmax(0,1fr)] items-start">
          <Skeleton className="h-72 w-full rounded-2xl" />
          <div className="space-y-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="flex gap-4">
                <div className="hidden sm:flex w-10 justify-center pt-6">
                  <Skeleton className="h-4 w-4 rounded-full" />
                </div>
                <Skeleton className="h-28 flex-1 rounded-2xl" />
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  const phaseTitle = course?.title || "Learning Path";
  const phaseDescription = course?.description || "Complete chapters in order to unlock the next.";
  const hasPaywall = missions.some((m) => m.paywalled);
  const needsBlur = hasPaywall && missions.length > 4;
  const visibleCount = needsBlur ? 4 : missions.length;
  const visibleMissions = missions.slice(0, visibleCount);
  const blurredMissions = missions.slice(visibleCount);
  const progressRatio = missions.length > 1
    ? Math.max(0, Math.min(1, safeActiveIndex / (missions.length - 1)))
    : completedCount > 0 ? 1 : 0;

  const openCheckout = () =>
    checkout.open({ course: course ? { id: course.id, title: course.title } : undefined });

  const renderMissionCard = (mission: (typeof missions)[number], index: number, isBlurredSection = false) => {
    const isLockedOrPaywalled = mission.locked || mission.paywalled;
    const isComplete = mission.status === "COMPLETED" || (index < safeActiveIndex && !isLockedOrPaywalled);
    const isActuallyActive = index === safeActiveIndex && !isLockedOrPaywalled;
    const isInteractive = !isBlurredSection && (mission.paywalled || !mission.locked);
    const statusLabel = isComplete
      ? "Completed"
      : mission.paywalled
        ? "Pro Required"
        : mission.dripLocked && !mission.sequenceLocked
          ? "Coming soon"
          : mission.locked
            ? "Locked"
            : "Active";
    const IconComponent = iconMap[mission.icon] || Grid;

    const handleOpen = () => {
      if (!isInteractive) return;
      if (mission.paywalled) openCheckout();
      else navigate(`/chapter/${mission.id}`, { state: forwardChapterState });
    };

    return (
      <div
        key={mission.id}
        className={cn(
          "flex gap-4 sm:gap-6 relative z-10",
          isBlurredSection && "blur-[3px] pointer-events-none select-none"
        )}
      >
        {/* Roadmap timeline node */}
        <div className="w-12 shrink-0 hidden sm:flex items-start justify-center pt-8" aria-hidden="true">
          <div
            className={cn(
              "h-4 w-4 rounded-full border-2 z-10 transition-transform duration-200 ease-out motion-reduce:transition-none",
              isComplete
                ? "bg-success border-success ring-4 ring-success/15"
                : isActuallyActive
                  ? "bg-learn border-[#171A35] ring-4 ring-learn/25 scale-125"
                  : mission.paywalled
                    ? "bg-learn/25 border-learn/70"
                    : "bg-background border-border"
            )}
          />
        </div>

        {/* Roadmap chapter card */}
        <div
          role={isInteractive ? "button" : undefined}
          tabIndex={isInteractive ? 0 : undefined}
          aria-disabled={mission.locked && !mission.paywalled ? true : undefined}
          onClick={handleOpen}
          onKeyDown={(e) => {
            if (!isInteractive) return;
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              handleOpen();
            }
          }}
          className={cn(
            "group flex-1 min-w-0 rounded-2xl border p-5 sm:p-6 transition-[transform,box-shadow,border-color,background-color] duration-200 ease-out motion-reduce:transition-none relative overflow-hidden",
            isInteractive && "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 active:scale-[0.99] motion-reduce:active:scale-100",
            isActuallyActive
              ? "bg-[#171A35] text-[#EEF0F6] border-2 border-learn cursor-pointer shadow-[0_14px_34px_-18px_rgba(23,26,53,0.55)] hover:-translate-y-0.5 motion-reduce:hover:translate-y-0 dark:bg-[#191E3C]"
              : mission.paywalled
                ? "bg-card border-border hover:border-primary hover:-translate-y-0.5 motion-reduce:hover:translate-y-0 cursor-pointer"
                : mission.locked
                  ? "bg-secondary/35 border-dashed border-border text-foreground cursor-not-allowed"
                  : "bg-card/90 border-border hover:border-primary hover:-translate-y-0.5 motion-reduce:hover:translate-y-0 cursor-pointer"
          )}
        >
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 relative z-10">
            <div className="flex gap-3.5 sm:gap-4 min-w-0">
              <div
                className={cn(
                  "w-12 h-12 sm:w-14 sm:h-14 rounded-xl flex items-center justify-center shrink-0 border",
                  isComplete
                    ? "bg-success/15 border-success/25 text-success-text"
                    : isActuallyActive
                      ? "bg-learn border-learn text-learn-foreground"
                      : mission.paywalled
                        ? "bg-learn/15 border-learn/35 text-reward-text"
                        : "bg-secondary border-border/60 text-muted-foreground"
                )}
              >
                {mission.locked && !mission.paywalled ? (
                  <Lock className="w-5 h-5 sm:w-6 sm:h-6" aria-hidden="true" />
                ) : (
                  <IconComponent className="w-6 h-6 sm:w-7 sm:h-7" aria-hidden="true" />
                )}
              </div>

              <div className="flex flex-col justify-center min-w-0">
                <p
                  className={cn(
                    "text-sm font-semibold tabular-nums",
                    isActuallyActive ? "text-sidebar-muted dark:text-muted-foreground" : "text-muted-foreground"
                  )}
                >
                  Chapter {mission.order}
                </p>
                <h3
                  className={cn(
                    "text-base sm:text-lg font-sans font-semibold leading-6",
                    isActuallyActive
                      ? "text-sidebar-foreground dark:text-foreground"
                      : mission.locked && !mission.paywalled
                        ? "text-foreground"
                        : "text-foreground"
                  )}
                >
                  {mission.title}
                </h3>
                <p
                  className={cn(
                    "text-sm mt-1 max-w-[65ch] leading-5",
                    isActuallyActive
                      ? "text-sidebar-muted dark:text-muted-foreground"
                      : "text-muted-foreground"
                  )}
                >
                  {mission.concept}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap sm:flex-col sm:items-end gap-2 shrink-0">
              {mission.paywalled && !isBlurredSection ? (
                <PremiumLockBadge />
              ) : (
                <span
                  className={cn(
                    "text-[13px] leading-4 px-2.5 py-1 rounded-full font-semibold",
                    isComplete
                      ? "bg-success/15 text-success-text"
                      : isActuallyActive
                        ? "bg-learn/20 text-learn border border-learn/45"
                        : "bg-card border border-border text-muted-foreground"
                  )}
                >
                  {statusLabel}
                </span>
              )}
              {!mission.locked && !mission.paywalled && (
                <span
                  className={cn(
                    "text-[13px] leading-4 px-2.5 py-1 rounded-full font-semibold capitalize",
                    isActuallyActive
                      ? "bg-white/10 text-sidebar-foreground dark:text-foreground border border-white/20"
                      : difficultyStyles[mission.difficulty] || difficultyStyles.medium
                  )}
                >
                  {mission.difficulty}
                </span>
              )}
            </div>
          </div>

          {!mission.locked && !mission.paywalled && !isBlurredSection && (
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 relative z-10">
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold tabular-nums">
                <span
                  className={cn(
                    "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border",
                    isActuallyActive
                      ? "bg-white/10 border-white/15 text-sidebar-foreground"
                      : "bg-card border-border text-foreground"
                  )}
                >
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  {mission.completedSteps}/{mission.totalSteps} steps
                </span>
                <span
                  className={cn(
                    "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border",
                    isActuallyActive
                      ? "bg-learn/15 border-learn/35 text-learn"
                      : "bg-learn/15 border-learn/35 text-reward-text"
                  )}
                >
                  <Flame className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> +{mission.reward.xp} XP
                </span>
                <span
                  className={cn(
                    "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border",
                    isActuallyActive
                      ? "bg-white/10 border-white/15 text-sidebar-foreground"
                      : "bg-card border-border text-foreground"
                  )}
                >
                  <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> ~{mission.timeMinutes} min
                </span>
              </div>

              <span
                className={cn(
                  "inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-bold transition-transform duration-150",
                  isComplete
                    ? "bg-secondary text-foreground"
                    : "bg-learn text-learn-foreground"
                )}
              >
                {isComplete ? "Review Chapter" : mission.completedSteps > 0 ? "Continue" : "Start"}
                <ArrowRight className="h-4 w-4 transition-transform duration-150 ease-out group-hover:translate-x-0.5 motion-reduce:transition-none" aria-hidden="true" />
              </span>
            </div>
          )}

          {mission.locked && !mission.paywalled && !isBlurredSection && (
            <div className="mt-4 flex flex-col gap-1.5 relative z-10 border-t border-border/60 pt-3">
              {prereqBlocked ? (
                <span className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
                  <ListChecks className="w-3.5 h-3.5 shrink-0" aria-hidden="true" /> Finish the required courses first
                </span>
              ) : mission.sequenceLocked ? (
                <span className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
                  <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" /> Finish previous chapters to unlock
                </span>
              ) : null}
              {mission.dripLocked && !prereqBlocked && (
                <span className="flex items-center gap-2 text-xs font-semibold text-reward-text" data-testid="drip-label">
                  <CalendarClock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  {mission.availableAt
                    ? `Unlocks on ${formatUnlockDate(mission.availableAt)}`
                    : `Opens ${mission.availableAfterDays} day${mission.availableAfterDays === 1 ? "" : "s"} after you start`}
                </span>
              )}
            </div>
          )}

          {mission.paywalled && !isBlurredSection && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 relative z-10 border-t border-border/60 pt-3">
              <span className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
                <Lock className="w-3.5 h-3.5 text-reward-text shrink-0" aria-hidden="true" /> Included when you unlock the course
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-learn/60 bg-learn/10 px-4 py-1.5 text-xs font-bold text-reward-text">
                Unlock <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="w-full max-w-[1560px] mx-auto pb-16 md:pb-10">
      <div className="grid gap-6 xl:gap-8 xl:grid-cols-[340px_minmax(0,1fr)] items-start">
        {/* Left sticky course summary column on xl+ — keeps title, progress & CTAs visible with zero scroll */}
        <div className="space-y-4 xl:sticky forge-sticky-rail">
          <button
            type="button"
            onClick={() =>
              navigate(backTarget.path, {
                state: backTarget.routeSlug ? buildRouteOriginState(backTarget.routeSlug, backTarget.routeTitle) : undefined,
              })
            }
            className="forge-press inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-primary hover:underline underline-offset-4"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" /> {backTarget.label}
          </button>

          <AssignedCourseBanner courseId={course?.id ?? courseId} />

          <section className="space-y-4 rounded-2xl border border-border bg-card p-5">
            <div className="min-w-0 space-y-1.5">
              <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-reward-text">
                <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-learn" />
                Learn roadmap
              </span>
              <h1 className="font-display text-[24px] leading-[30px] md:text-[28px] md:leading-[34px] font-bold tracking-[-0.02em] text-foreground">
                {phaseTitle}
              </h1>
              <p className="text-sm leading-6 text-muted-foreground">{phaseDescription}</p>
            </div>

            <div className="space-y-1.5 pt-1 border-t border-border/70">
              <div className="flex items-center justify-between gap-2 text-sm font-semibold text-foreground tabular-nums">
                <span>{completedCount} of {missions.length} chapters done</span>
                <span className="text-reward-text shrink-0">{progressPercent}%</span>
              </div>
              <ProgressBar
                value={progressPercent}
                label={`${phaseTitle} progress`}
                tone="learn"
                height="sm"
              />
              {missions.length > 0 && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1.5 text-[13px] text-muted-foreground tabular-nums">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> {totalTimeLabel} total
                  </span>
                  <span className="inline-flex items-center gap-1 font-semibold text-reward-text">
                    <Flame className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> {totalXp.toLocaleString('en-IN')} XP
                  </span>
                </div>
              )}
            </div>

            <div className="flex flex-col gap-2 pt-1">
              {nextMission && !prereqBlocked && (
                <button
                  type="button"
                  onClick={() => navigate(`/chapter/${nextMission.id}`, { state: forwardChapterState })}
                  className="forge-press inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-ink hover:opacity-90 text-ink-foreground px-5 py-2 text-sm font-semibold transition-opacity"
                >
                  {completedCount > 0 ? "Continue chapter" : "Start chapter 1"} <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
              <div className="grid grid-cols-2 gap-2">
                {courseId && (
                  <button
                    type="button"
                    onClick={() => navigate(`/course/${courseId}/folio`, { state: forwardChapterState })}
                    className="forge-press inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full border border-border bg-background hover:bg-secondary text-foreground px-3 py-2 text-sm font-semibold transition-colors"
                  >
                    <NotebookText className="h-4 w-4 text-muted-foreground" aria-hidden="true" /> {chapterCms.folioLabel}
                  </button>
                )}
                {courseId && (
                  <button
                    type="button"
                    onClick={() => navigate(`/course/${courseId}/mock-test`, { state: forwardChapterState })}
                    className="forge-press inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full border border-border bg-background hover:bg-secondary text-foreground px-3 py-2 text-sm font-semibold transition-colors"
                  >
                    <Trophy className="h-4 w-4 text-muted-foreground" aria-hidden="true" /> {chapterCms.mockTestLabel}
                  </button>
                )}
              </div>
            </div>

            {hasPaywall && (
              <div className="space-y-2.5 border-t border-border/70 pt-3">
                <p className="text-[13px] leading-5 text-muted-foreground">
                  {missions.some((m) => !m.paywalled && !m.locked) ? 'Chapter 1 is free to try. ' : ''}
                  {(course as any)?.is_individually_purchasable && (course as any)?.price
                    ? `Unlock all ${missions.length} chapters for ₹${Math.round((course as any).price / 100).toLocaleString('en-IN')} (lifetime), or with a Pro plan.`
                    : `Unlock all ${missions.length} chapters with a Pro plan.`}
                </p>
                <button
                  type="button"
                  onClick={openCheckout}
                  className="forge-press inline-flex w-full min-h-11 items-center justify-center gap-2 rounded-full border border-border px-5 py-2 text-sm font-semibold text-primary hover:bg-secondary transition-colors"
                >
                  Unlock course <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            )}
          </section>

          {prerequisites.length > 0 && (
            <motion.section
              aria-labelledby="prereq-heading"
              data-testid="prerequisites"
              initial={reduce ? false : FADE_UP_PROPS.initial}
              animate={FADE_UP_PROPS.animate}
              transition={FADE_UP_PROPS.transition}
              className={cn(
                "rounded-2xl border p-4 bg-card",
                prereqBlocked ? "border-learn/60 bg-learn/10" : "border-border/75"
              )}
            >
              <h2 id="prereq-heading" className="flex items-center gap-2 text-sm font-bold text-foreground">
                <ListChecks className="h-4 w-4 text-reward-text" aria-hidden="true" /> Before you start
              </h2>
              <p className="mt-1 text-[13px] text-muted-foreground">
                {prereqBlocked
                  ? gate?.prerequisites_message || "Finish these courses to unlock this one."
                  : gate?.prerequisites_exemption === "college_assigned"
                    ? "Your college assigned this course, so you can start it now. These courses are recommended first:"
                    : gate?.prerequisites_exemption === "already_started"
                      ? "You had already started this course. These courses are recommended first:"
                      : gate?.prerequisites_exemption === "admin"
                        ? "Admin preview (learners must finish these first):"
                        : "You've finished everything this course needs."}
              </p>
              <ul className="mt-3 space-y-2">
                {prerequisites.map((p) => (
                  <li key={p.course_id}>
                    <button
                      type="button"
                      onClick={() => navigate(`/course/${p.course_id}/chapters`)}
                      className="forge-press flex w-full items-center justify-between gap-3 rounded-xl border border-border/60 bg-background px-3 py-2 text-left hover:bg-secondary/60 transition-colors"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        {p.completed ? (
                          <CheckCircle2 className="h-4 w-4 shrink-0 text-success-text" aria-label="Done" />
                        ) : (
                          <Lock className="h-4 w-4 shrink-0 text-muted-foreground" aria-label="Not finished" />
                        )}
                        <span className="truncate text-sm font-semibold text-foreground">{p.title}</span>
                      </span>
                      <span className="shrink-0 text-[13px] text-muted-foreground tabular-nums">{p.done}/{p.total} ch</span>
                    </button>
                  </li>
                ))}
              </ul>
            </motion.section>
          )}
        </div>

        {/* Right column — preserved chapter roadmap spine, compact spacing */}
        <div className="min-w-0">
          {missions.length === 0 ? (
            <div className="border-y border-border py-12 text-center text-base text-muted-foreground">
              Chapters for this path are being prepared. Check back soon or explore another course.
            </div>
          ) : (
            <section aria-label="Course roadmap" className="relative">
              <div className="space-y-3.5 sm:space-y-4 relative">
            {/* Vertical roadmap track */}
            <div className="absolute left-[22px] top-10 bottom-16 w-1 bg-border/80 rounded-full hidden sm:block" aria-hidden="true" />
            <div
              className="absolute left-[22px] top-10 bottom-16 w-1 bg-learn origin-top rounded-full z-[5] hidden sm:block transition-transform duration-300 ease-out motion-reduce:transition-none"
              style={{ transform: `scaleY(${progressRatio})` }}
              aria-hidden="true"
            />

            {visibleMissions.map((mission, index) => renderMissionCard(mission, index, false))}

            {blurredMissions.length > 0 && (
              <div className="relative mt-6 min-h-[260px]">
                <div className="absolute inset-0 z-20 flex flex-col items-center justify-center rounded-2xl border border-learn/40 bg-background/35 p-4 backdrop-blur-[2px]">
                  <motion.div
                    initial={reduce ? false : SCALE_IN_PROPS.initial}
                    whileInView={SCALE_IN_PROPS.animate}
                    viewport={{ once: true, amount: 0.15 }}
                    transition={{ duration: MOTION_DURATION.overlay, ease: MOTION_EASE.out }}
                    className="max-w-sm w-full rounded-2xl border border-border bg-card/95 p-6 sm:p-7 text-center shadow-[var(--shadow-card-hover)] space-y-4"
                  >
                    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-learn/15 border border-learn/35">
                      <Lock className="h-6 w-6 text-reward-text" aria-hidden="true" />
                    </div>
                    <div className="space-y-1.5">
                      <h3 className="font-display text-xl font-extrabold text-foreground">Unlock the Full Course</h3>
                      <p className="text-sm text-muted-foreground">
                        Buy this course or go Pro to open all {missions.length} chapters and complete the roadmap.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={openCheckout}
                      className="forge-press w-full inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-learn px-5 py-2.5 text-sm font-bold text-learn-foreground hover:bg-learn/90 transition-colors"
                    >
                      Unlock the course <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </motion.div>
                </div>
                <div className="space-y-3.5 sm:space-y-4">
                  {blurredMissions.map((mission, index) => renderMissionCard(mission, visibleCount + index, true))}
                </div>
              </div>
            )}
          </div>
        </section>
      )}
        </div>
      </div>
    </div>
  );
}
