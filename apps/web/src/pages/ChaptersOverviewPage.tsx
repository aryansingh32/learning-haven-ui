import { useMemo } from "react";
import {
  ArrowRight, ArrowLeft, CheckCircle2, Clock, Flame, Lock,
  NotebookText, Trophy, CalendarClock, ListChecks
} from "lucide-react";
import { useNavigate, useParams } from "react-router-dom";
import { cn } from "@/lib/utils";
import { useLearnCourse } from "@/hooks/useLearnCourse";
import { Skeleton } from "@/components/ui/skeleton";
import { AssignedCourseBanner } from "@/features/campus/CollegeCourses";
import { formatUnlockDate } from "@/data/learning";
import { useCheckout } from '@/features/checkout/CheckoutProvider';

const difficultyStyles: Record<string, string> = {
  easy: "bg-success/10 text-success",
  medium: "bg-primary/10 text-primary",
  hard: "bg-destructive/10 text-destructive",
  beginner: "bg-success/10 text-success",
  intermediate: "bg-primary/10 text-primary",
  advanced: "bg-destructive/10 text-destructive",
};

function normalizeDifficulty(d?: string) {
  if (!d) return "medium";
  return d.toLowerCase();
}

export default function ChaptersOverviewPage() {
  const navigate = useNavigate();
  const checkout = useCheckout();
  const { courseId } = useParams();
  const { course, chapters, isLoading, completedCount, progressPercent, gate } = useLearnCourse(courseId);
  const prereqBlocked = Boolean(gate?.prerequisites_blocked);
  const prerequisites = gate?.prerequisites ?? [];

  const missions = useMemo(
    () =>
      chapters.map((ch) => ({
        id: ch.id,
        order: ch.chapter_number,
        title: ch.title,
        concept: ch.topic_tag || ch.story_hook || "",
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
        status: ch.status,
        reward: { xp: ch.xp_reward ?? (100 + ch.chapter_number * 25) },
      })),
    [chapters, prereqBlocked]
  );

  const activeIndex = useMemo(
    () => missions.findIndex((m) => !m.locked && !m.paywalled && m.completedSteps < m.totalSteps && m.status !== "COMPLETED"),
    [missions]
  );
  const safeActiveIndex = activeIndex === -1 ? missions.length : activeIndex;
  const nextMission = missions[safeActiveIndex];

  if (isLoading) {
    return (
      <div className="max-w-4xl mx-auto space-y-5 pb-12" aria-busy="true">
        <h1 className="sr-only">Loading course chapters</h1>
        <Skeleton className="h-5 w-32" />
        <Skeleton className="h-36 w-full rounded-2xl" />
        <div className="rounded-2xl border border-border/75 bg-card p-2 divide-y divide-border/50">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="p-3 flex items-center gap-3">
              <Skeleton className="h-9 w-9 rounded-xl shrink-0" />
              <div className="flex-1 space-y-1.5">
                <Skeleton className="h-4 w-2/3" />
                <Skeleton className="h-3 w-1/3" />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  const phaseTitle = course?.title || "Learning Path";
  const phaseDescription = course?.description || "Complete chapters in order to unlock the next.";
  const hasPaywall = missions.some((m) => m.paywalled);
  const unlockedMissions = missions.filter((m) => !m.paywalled);
  const paywalledMissions = missions.filter((m) => m.paywalled);

  return (
    <div className="max-w-4xl mx-auto space-y-5 pb-16 md:pb-10">
      <button
        type="button"
        onClick={() => navigate('/courses')}
        className="inline-flex items-center gap-2 text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to courses
      </button>

      <AssignedCourseBanner courseId={course?.id ?? courseId} />

      {prerequisites.length > 0 && (
        <section
          aria-labelledby="prereq-heading"
          data-testid="prerequisites"
          className={cn(
            "rounded-2xl border p-4 sm:p-5 bg-card",
            prereqBlocked ? "border-reward/40 bg-reward/5" : "border-border/75"
          )}
        >
          <h2 id="prereq-heading" className="flex items-center gap-2 text-sm font-bold text-foreground">
            <ListChecks className="h-4 w-4 text-reward-text" aria-hidden="true" /> Before you start
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            {prereqBlocked
              ? gate?.prerequisites_message || "Finish these courses to unlock this one."
              : gate?.prerequisites_exemption === "college_assigned"
                ? "Your college assigned this course, so you can start it now. These courses are recommended first:"
                : gate?.prerequisites_exemption === "already_started"
                  ? "You had already started this course. These courses are recommended first:"
                  : gate?.prerequisites_exemption === "admin"
                    ? "Admin preview — learners must finish these first:"
                    : "You've finished everything this course needs."}
          </p>
          <ul className="mt-3 space-y-1.5">
            {prerequisites.map((p) => (
              <li key={p.course_id}>
                <button
                  type="button"
                  onClick={() => navigate(`/course/${p.course_id}/chapters`)}
                  className="flex w-full items-center justify-between gap-3 rounded-xl border border-border/60 bg-background px-3 py-2 text-left hover:bg-secondary/60"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    {p.completed ? <CheckCircle2 className="h-4 w-4 shrink-0 text-success" aria-label="Done" /> : <Lock className="h-4 w-4 shrink-0 text-muted-foreground" aria-label="Not finished" />}
                    <span className="truncate text-sm font-medium">{p.title}</span>
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{p.done}/{p.total}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Course header — solid surface, warm orange primary actions, no kicker */}
      <section className="rounded-2xl border border-border/75 bg-card p-4 sm:p-6 space-y-4">
        <div className="space-y-1.5">
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">{phaseTitle}</h1>
          <p className="text-sm text-muted-foreground max-w-2xl line-clamp-3 sm:line-clamp-none">{phaseDescription}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {nextMission && !prereqBlocked && (
            <button
              type="button"
              onClick={() => navigate(`/chapter/${nextMission.id}`)}
              className="inline-flex items-center gap-2 rounded-xl bg-reward hover:bg-reward/90 text-reward-foreground px-4 py-2.5 text-sm font-semibold transition-colors"
            >
              {completedCount > 0 ? 'Continue Chapter' : 'Start Chapter 1'} <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
          {courseId && (
            <button
              type="button"
              onClick={() => navigate(`/course/${courseId}/notebook`)}
              className="inline-flex items-center gap-2 rounded-xl border border-border bg-background hover:bg-secondary text-foreground px-3.5 py-2.5 text-sm font-medium transition-colors"
            >
              <NotebookText className="h-4 w-4 text-reward-text" aria-hidden="true" /> Notebook
            </button>
          )}
          {courseId && (
            <button
              type="button"
              onClick={() => navigate(`/course/${courseId}/mock-test`)}
              className="inline-flex items-center gap-2 rounded-xl border border-border bg-background hover:bg-secondary text-foreground px-3.5 py-2.5 text-sm font-medium transition-colors"
            >
              <Trophy className="h-4 w-4 text-reward-text" aria-hidden="true" /> Mock Test
            </button>
          )}
        </div>

        <div>
          <div className="flex items-center justify-between text-xs font-medium text-foreground tabular-nums">
            <span>{completedCount} of {missions.length} chapters completed</span>
            <span className="font-semibold text-reward-text">{progressPercent}%</span>
          </div>
          <div className="mt-1.5 h-1.5 rounded-full bg-secondary overflow-hidden">
            <div
              className="h-full bg-reward transition-[width] duration-300"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>

        {hasPaywall && (
          <div className="flex flex-col gap-3 rounded-xl border border-reward/30 bg-reward/5 p-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                <Lock className="h-4 w-4 text-reward-text shrink-0" aria-hidden="true" /> Paid course
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">
                {unlockedMissions.length > 0 ? 'Preview available chapters free. ' : ''}
                {(course as any)?.is_individually_purchasable && (course as any)?.price
                  ? `Unlock all ${missions.length} chapters for ₹${Math.round((course as any).price / 100).toLocaleString('en-IN')} or with Pro.`
                  : `Unlock all ${missions.length} chapters with a Pro plan.`}
              </p>
            </div>
            <button
              type="button"
              onClick={() => checkout.open({ course: course ? { id: course.id, title: course.title } : undefined })}
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-reward hover:bg-reward/90 text-reward-foreground px-4 py-2 text-xs font-semibold transition-colors"
            >
              Unlock course <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        )}
      </section>

      {missions.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-card p-10 text-center text-sm text-muted-foreground">
          Chapters for this path are being prepared. Check back soon or explore another course.
        </div>
      ) : (
        <section aria-label="Course syllabus" className="rounded-2xl border border-border/75 bg-card overflow-hidden">
          <div className="flex items-center justify-between gap-2 px-4 sm:px-5 py-3 border-b border-border/60 bg-secondary/30">
            <h2 className="text-sm font-bold text-foreground">Chapters ({missions.length})</h2>
            <span className="text-xs text-muted-foreground">Complete each chapter in order</span>
          </div>

          <ol className="divide-y divide-border/50">
            {unlockedMissions.map((mission, index) => {
              const isComplete = mission.status === "COMPLETED" || (index < safeActiveIndex && !mission.locked);
              const isActuallyActive = index === safeActiveIndex && !mission.locked;

              if (mission.locked) {
                return (
                  <li key={mission.id} className="px-4 sm:px-5 py-3 flex items-center gap-3 text-muted-foreground">
                    <span className="w-8 h-8 rounded-lg bg-secondary/70 flex items-center justify-center text-xs font-semibold tabular-nums shrink-0">
                      {mission.order}
                    </span>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-muted-foreground truncate">{mission.title}</p>
                      {mission.dripLocked && !prereqBlocked ? (
                        <p className="text-[11px] text-reward-text flex items-center gap-1 mt-0.5" data-testid="drip-label">
                          <CalendarClock className="w-3 h-3 shrink-0" aria-hidden="true" />
                          {mission.availableAt
                            ? `Opens ${formatUnlockDate(mission.availableAt)}`
                            : `Opens ${mission.availableAfterDays}d after starting`}
                        </p>
                      ) : mission.concept ? (
                        <p className="text-xs text-muted-foreground/75 truncate">{mission.concept}</p>
                      ) : null}
                    </div>
                    <Lock className="w-4 h-4 shrink-0 text-muted-foreground/70" aria-label="Locked" />
                  </li>
                );
              }

              return (
                <li key={mission.id}>
                  <button
                    type="button"
                    onClick={() => navigate(`/chapter/${mission.id}`)}
                    className={cn(
                      "w-full text-left px-4 sm:px-5 py-3.5 flex items-center gap-3 sm:gap-4 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-reward",
                      isActuallyActive ? "bg-reward/[0.05] hover:bg-reward/[0.09]" : "hover:bg-secondary/50"
                    )}
                  >
                    <span
                      className={cn(
                        "w-9 h-9 rounded-xl flex items-center justify-center text-sm font-bold shrink-0 tabular-nums",
                        isComplete
                          ? "bg-success/15 text-success"
                          : isActuallyActive
                            ? "bg-reward text-reward-foreground"
                            : "bg-secondary text-foreground"
                      )}
                    >
                      {isComplete ? <CheckCircle2 className="w-4 h-4" aria-hidden="true" /> : mission.order}
                    </span>

                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm sm:text-base font-semibold text-foreground leading-snug">
                          {mission.title}
                        </h3>
                        <span className={cn("text-[11px] px-2 py-0.5 rounded-full font-medium capitalize", difficultyStyles[mission.difficulty] || difficultyStyles.medium)}>
                          {mission.difficulty}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 mt-1 text-xs text-muted-foreground tabular-nums">
                        <span>{mission.completedSteps}/{mission.totalSteps} steps</span>
                        <span className="inline-flex items-center gap-1"><Clock className="w-3 h-3" aria-hidden="true" />~{mission.timeMinutes}m</span>
                        <span className="inline-flex items-center gap-1 text-reward-text font-medium"><Flame className="w-3 h-3 text-reward-text" aria-hidden="true" />+{mission.reward.xp} XP</span>
                      </div>
                    </div>

                    <span
                      className={cn(
                        "shrink-0 inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold",
                        isActuallyActive
                          ? "bg-reward text-reward-foreground"
                          : "bg-secondary text-foreground"
                      )}
                    >
                      <span className="hidden sm:inline">{isComplete ? "Review" : "Start"}</span>
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>

          {paywalledMissions.length > 0 && (
            <div className="border-t border-border/60 bg-secondary/20 px-4 sm:px-5 py-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <Lock className="w-4 h-4 text-reward-text shrink-0" aria-hidden="true" />
                  <p className="text-sm font-semibold text-foreground">
                    {paywalledMissions.length} more chapter{paywalledMissions.length === 1 ? '' : 's'} included with full access
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => checkout.open({ course: course ? { id: course.id, title: course.title } : undefined })}
                  className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-reward hover:bg-reward/90 text-reward-foreground px-4 py-2 text-xs font-semibold transition-colors"
                >
                  Unlock course <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
              <ol className="divide-y divide-border/40 border-t border-border/40">
                {paywalledMissions.map((m) => (
                  <li key={m.id} className="py-2.5 flex items-center gap-3 text-muted-foreground">
                    <span className="w-8 h-8 rounded-lg bg-secondary/80 flex items-center justify-center text-xs font-medium tabular-nums shrink-0">{m.order}</span>
                    <span className="flex-1 text-sm truncate">{m.title}</span>
                    <span className="text-[11px] font-semibold text-reward-text shrink-0">Pro</span>
                  </li>
                ))}
              </ol>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
