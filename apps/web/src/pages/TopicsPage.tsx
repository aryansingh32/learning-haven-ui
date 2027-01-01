import { useMemo, useState, useEffect } from "react";
import {
  Search, ChevronRight, Check, AlertCircle, Sparkles,
  Code2, TrendingUp, CheckCircle, HelpCircle, RotateCcw, PlusCircle, Lock,
  Grid3X3, GitFork, Layers, Type, ListOrdered, ArrowLeftRight, Repeat, Target, Flame,
} from "lucide-react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { FADE_UP_PROPS, MOTION_DURATION, MOTION_EASE } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { PageHeader, ProgressBar } from "@/components/shared";
import { usePageCms } from "@/hooks/usePageCms";
import { ProgressRing } from "@/components/ProgressRing";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useApiQuery, useApiMutation } from "@/hooks/useApi";
import { Skeleton } from "@/components/ui/skeleton";
import { useRoadmap } from "@/context/RoadmapContext";
import { FromYourCollegeProblems } from "@/components/college/FromYourCollege";
import { useQuery } from "@tanstack/react-query";
import { DailyProblemCard } from "@/features/practice/DailyProblemCard";
import { ProblemFinder } from "@/features/practice/ProblemFinder";
import { fetchProblemCompanies } from "@/features/practice/practice.service";
import { NotesModal } from "@/components/NotesModal";
import { api } from "@/services/api.svc";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { AnimatedNumber } from "@/components/forge-motion/KineticControls";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const difficultyColor: Record<string, string> = {
  easy: "bg-success/15 text-success-text border border-success/25",
  medium: "bg-learn/20 text-reward-text border border-learn/40",
  hard: "bg-error/15 text-error border border-error/25",
};

function topicVisual(topicName: string) {
  const t = topicName.toLowerCase();
  if (t.includes("array") || t.includes("hash") || t.includes("matrix")) {
    return { Icon: Grid3X3, bg: "bg-learn/20 text-reward-text" };
  }
  if (t.includes("tree") || t.includes("graph") || t.includes("trie")) {
    return { Icon: GitFork, bg: "bg-primary/15 text-primary" };
  }
  if (t.includes("dynamic") || t.includes("dp") || t.includes("recursion") || t.includes("backtrack")) {
    return { Icon: Layers, bg: "bg-build/15 text-build dark:text-[#C5A4EE]" };
  }
  if (t.includes("string")) {
    return { Icon: Type, bg: "bg-career/40 text-foreground" };
  }
  if (t.includes("pointer") || t.includes("window") || t.includes("binary")) {
    return { Icon: ArrowLeftRight, bg: "bg-practise/20 text-reward-text" };
  }
  if (t.includes("stack") || t.includes("queue") || t.includes("linked") || t.includes("list")) {
    return { Icon: ListOrdered, bg: "bg-primary/15 text-primary" };
  }
  if (t.includes("loop") || t.includes("sort") || t.includes("greedy")) {
    return { Icon: Repeat, bg: "bg-success/15 text-success-text" };
  }
  return { Icon: Code2, bg: "bg-secondary text-foreground" };
}

const TopicsPage = () => {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | "easy" | "medium" | "hard">("all");
  const [company, setCompany] = useState("");
  const [debounced, setDebounced] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [hasInitialized, setHasInitialized] = useState(false);
  const reduce = useReducedMotion();
  const { content: practiceCms } = usePageCms("practice_and_tests", {
    practiceTitle: "Practice",
    practiceDescription: "Build problem-solving muscle topic by topic with the in-app judge.",
  });

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search), 250);
    return () => clearTimeout(t);
  }, [search]);

  const { data: companyList } = useQuery({
    queryKey: ["problem-companies"],
    queryFn: fetchProblemCompanies,
    staleTime: 5 * 60_000,
  });

  const finding = debounced.trim().length > 0 || company !== "" || filter !== "all";
  const [notesOpen, setNotesOpen] = useState(false);
  const [selectedProblem, setSelectedProblem] = useState<{ id: string; title: string } | null>(null);

  const openNotes = (problemId: string, problemTitle: string) => {
    setSelectedProblem({ id: problemId, title: problemTitle });
    setNotesOpen(true);
  };

  const { data: topicProgress, isLoading: progressLoading, isError: progressError, refetch: refetchTopics } = useApiQuery<any[]>(
    ['topic-progress'],
    '/users/me/progress'
  );

  const { data: stats } = useApiQuery<any>(
    ['user-profile-stats'],
    '/users/me/stats'
  );

  const filteredTopics = topicProgress?.filter((t) =>
    t.topic.toLowerCase().includes(search.toLowerCase())
  ) || [];

  // Open the first topic once on arrival so the DSA question list is visible immediately.
  useEffect(() => {
    if (!hasInitialized && filteredTopics.length > 0) {
      setExpanded(filteredTopics[0].topic);
      setHasInitialized(true);
    }
  }, [filteredTopics, hasInitialized]);

  // Reconcile overall & difficulty totals from /users/me/progress (GET /users/me/stats
  // omits easy_total/medium_total/hard_total, which previously rendered 0/0 beside 0/8).
  const totals = useMemo(() => {
    const topics = Array.isArray(topicProgress) ? topicProgress : [];
    const fromTopics = topics.reduce(
      (acc, t) => ({
        total: acc.total + (Number(t.total) || 0),
        solved: acc.solved + (Number(t.solved) || 0),
        easySolved: acc.easySolved + (Number(t.easy_solved) || 0),
        easyTotal: acc.easyTotal + (Number(t.easy_total) || 0),
        mediumSolved: acc.mediumSolved + (Number(t.medium_solved) || 0),
        mediumTotal: acc.mediumTotal + (Number(t.medium_total) || 0),
        hardSolved: acc.hardSolved + (Number(t.hard_solved) || 0),
        hardTotal: acc.hardTotal + (Number(t.hard_total) || 0),
      }),
      { total: 0, solved: 0, easySolved: 0, easyTotal: 0, mediumSolved: 0, mediumTotal: 0, hardSolved: 0, hardTotal: 0 }
    );
    const hasTopicDiffTotals = fromTopics.easyTotal + fromTopics.mediumTotal + fromTopics.hardTotal > 0;
    const totalProblems = fromTopics.total || Number(stats?.total_problems) || 0;
    const totalSolved = Math.max(fromTopics.solved, Number(stats?.total_solved) || 0);
    return {
      totalProblems,
      totalSolved,
      easySolved: hasTopicDiffTotals ? fromTopics.easySolved : Number(stats?.easy_solved) || 0,
      easyTotal: hasTopicDiffTotals ? fromTopics.easyTotal : Number(stats?.easy_total) || 0,
      mediumSolved: hasTopicDiffTotals ? fromTopics.mediumSolved : Number(stats?.medium_solved) || 0,
      mediumTotal: hasTopicDiffTotals ? fromTopics.mediumTotal : Number(stats?.medium_total) || 0,
      hardSolved: hasTopicDiffTotals ? fromTopics.hardSolved : Number(stats?.hard_solved) || 0,
      hardTotal: hasTopicDiffTotals ? fromTopics.hardTotal : Number(stats?.hard_total) || 0,
    };
  }, [stats, topicProgress]);

  const streak = Number(stats?.streak) || 0;
  const overallPct = totals.totalProblems > 0 ? Math.round((totals.totalSolved / totals.totalProblems) * 100) : 0;
  const nextMilestone = totals.totalProblems > 0
    ? [1, 3, 5, 10, 15, 25, 50, totals.totalProblems].find((m) => m > totals.totalSolved && m <= totals.totalProblems) ?? totals.totalProblems
    : null;
  const remainingToMilestone = nextMilestone && nextMilestone > totals.totalSolved ? nextMilestone - totals.totalSolved : 0;

  return (
    <div className="w-full max-w-[1600px] mx-auto space-y-6 pb-12 md:pb-10">
      <PageHeader
        tone="practise"
        icon={<Code2 className="h-5 w-5 text-reward-text" aria-hidden="true" />}
        title={practiceCms.practiceTitle}
        description={practiceCms.practiceDescription}
      />

      {/* Primary anchor: Forge Ink daily focus + milestone/streak context */}
      <DailyProblemCard streak={streak} solved={totals.totalSolved} total={totals.totalProblems} />

      <AdaptiveDifficultyBanner />

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_312px] gap-6 xl:gap-8 items-start">
        <div className="space-y-4 min-w-0">
          <FromYourCollegeProblems search={debounced} difficulty={filter} />

          {/* Tertiary sticky filter strip directly on canvas (no boxy card wrapper) */}
          <div className="forge-sticky-bar forge-sticky-surface z-20 -mx-4 px-4 sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0 py-2.5 border-b border-border flex flex-col xl:flex-row gap-2.5 items-stretch xl:items-center justify-between">
            <div className="hide-scrollbar flex items-center gap-1 overflow-x-auto font-sans" role="group" aria-label="Filter by difficulty">
              {(["all", "easy", "medium", "hard"] as const).map((f) => {
                const active = filter === f;
                const countLabel =
                  f === "easy" && totals.easyTotal > 0 ? ` (${totals.easyTotal})`
                    : f === "medium" && totals.mediumTotal > 0 ? ` (${totals.mediumTotal})`
                      : f === "hard" && totals.hardTotal > 0 ? ` (${totals.hardTotal})`
                        : "";
                return (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setFilter(f)}
                    aria-pressed={active}
                    className={cn(
                      "forge-press relative min-h-11 px-3 rounded-full text-sm font-semibold capitalize transition-colors tabular-nums whitespace-nowrap shrink-0",
                      active ? "bg-ink text-ink-foreground" : "text-muted-foreground hover:text-foreground hover:bg-secondary/70"
                    )}
                  >
                    <span className="relative z-10">{f}{countLabel}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-col sm:flex-row w-full xl:w-auto items-stretch sm:items-center gap-2 min-w-0 shrink-0">
              <div className="relative flex-1 min-w-0 sm:w-44 xl:w-48">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" aria-hidden="true" />
                <input
                  type="text"
                  placeholder="Search topics"
                  aria-label="Search problems or topics"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full min-h-11 pl-9 pr-3 rounded-xl bg-background text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring border border-input"
                />
              </div>
              <select
                value={company}
                onChange={(e) => setCompany(e.target.value)}
                aria-label="Filter by company"
                className="min-h-11 min-w-0 max-w-full xl:max-w-[156px] py-2 px-3 rounded-xl bg-background text-sm text-foreground border border-input focus:outline-none focus:ring-2 focus:ring-ring"
              >
                <option value="">All companies</option>
                {companyList?.companies.map((c) => (
                  <option key={c.name} value={c.name}>{c.name} ({c.count})</option>
                ))}
              </select>
            </div>
          </div>

          {finding && <ProblemFinder search={debounced} company={company} difficulty={filter} />}

          {progressLoading ? (
            <div className="space-y-3" aria-busy="true">
              <Skeleton className="h-16 w-full rounded-2xl" />
              <Skeleton className="h-16 w-full rounded-2xl" />
              <Skeleton className="h-16 w-full rounded-2xl" />
            </div>
          ) : progressError ? (
            <motion.div
              role="alert"
              initial={reduce ? false : FADE_UP_PROPS.initial}
              animate={FADE_UP_PROPS.animate}
              transition={FADE_UP_PROPS.transition}
              className="border-y border-border py-6 flex flex-wrap items-center justify-between gap-4"
            >
              <p className="text-base text-foreground">Could not load practice topics right now.</p>
              <button
                type="button"
                onClick={() => void refetchTopics()}
                className="forge-press min-h-11 rounded-full border border-border px-5 text-sm font-semibold text-foreground hover:bg-secondary"
              >
                Retry
              </button>
            </motion.div>
          ) : filteredTopics.length === 0 ? (
            <motion.div
              initial={reduce ? false : FADE_UP_PROPS.initial}
              animate={FADE_UP_PROPS.animate}
              transition={FADE_UP_PROPS.transition}
              className="border-y border-border py-12 text-center space-y-3"
            >
              <AlertCircle className="h-7 w-7 text-muted-foreground mx-auto" aria-hidden="true" />
              <p className="text-base text-muted-foreground">
                {search ? `No topics match “${search}”.` : "No practice topics published yet."}
              </p>
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  className="forge-press min-h-11 rounded-full border border-border px-5 text-sm font-semibold text-foreground hover:bg-secondary"
                >
                  Clear search
                </button>
              )}
            </motion.div>
          ) : (
            <div className="space-y-3">
              {filteredTopics.map((topic, ti) => (
                <TopicRow
                  key={topic.topic}
                  topic={topic}
                  ti={ti}
                  expanded={expanded === topic.topic}
                  onToggle={() => setExpanded(expanded === topic.topic ? null : topic.topic)}
                  onOpenNotes={openNotes}
                />
              ))}
            </div>
          )}
        </div>

        {/* Right sticky progression rail — single source of truth (no duplicate Progress card!) */}
        <aside aria-label="Practice progression" className="space-y-6 lg:sticky forge-sticky-rail">
          <section className="rounded-2xl border border-border bg-card/85 p-5 space-y-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-display text-[20px] leading-[26px] font-semibold text-foreground">
                Your progress
              </h2>
              {streak > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-learn/20 px-2.5 py-0.5 text-[13px] font-semibold text-reward-text tabular-nums">
                  <Flame className="h-3.5 w-3.5" aria-hidden="true" /> {streak}d
                </span>
              )}
            </div>

            <div className="flex items-center gap-4">
              <ProgressRing
                value={totals.totalSolved}
                max={Math.max(totals.totalProblems, totals.totalSolved, 1)}
                size={88}
                strokeWidth={8}
                label={`${overallPct}%`}
              />
              <div className="min-w-0 space-y-1">
                <p className="text-xl font-bold text-foreground tabular-nums">
                  <AnimatedNumber value={totals.totalSolved} />
                  <span className="text-muted-foreground font-semibold">/{totals.totalProblems}</span>
                </p>
                <p className="text-[13px] text-muted-foreground">problems solved</p>
              </div>
            </div>

            {/* Reconciled difficulty progression */}
            <div className="space-y-3 pt-1 border-t border-border/70">
              {[
                { label: "Easy", color: "bg-success", done: totals.easySolved, total: totals.easyTotal },
                { label: "Medium", color: "bg-learn", done: totals.mediumSolved, total: totals.mediumTotal },
                { label: "Hard", color: "bg-error", done: totals.hardSolved, total: totals.hardTotal },
              ].map((d) => {
                const pct = d.total > 0 ? Math.min(100, Math.round((d.done / d.total) * 100)) : 0;
                return (
                  <div key={d.label} className="space-y-1.5">
                    <div className="flex items-center justify-between text-sm">
                      <span className="flex items-center gap-2 text-foreground font-semibold">
                        <span className={cn("w-2.5 h-2.5 rounded-full shrink-0", d.color)} aria-hidden="true" />
                        {d.label}
                      </span>
                      <span className="font-semibold text-foreground tabular-nums">
                        {d.done}<span className="text-muted-foreground">/{d.total}</span>
                      </span>
                    </div>
                    <div className="h-2 bg-secondary rounded-full overflow-hidden">
                      <div
                        className={cn("forge-bar-fill h-full w-full rounded-full", d.color)}
                        style={{ "--bar-scale": pct / 100 } as React.CSSProperties}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Honest next milestone */}
            {nextMilestone !== null && (
              <div className="flex items-start gap-2.5 pt-3 border-t border-border/70 text-[13px]">
                <Target className="h-4 w-4 shrink-0 text-primary mt-0.5" aria-hidden="true" />
                <p className="text-muted-foreground leading-5">
                  {remainingToMilestone > 0 ? (
                    <>
                      Solve <strong className="text-foreground font-semibold tabular-nums">{remainingToMilestone}</strong> more problem{remainingToMilestone === 1 ? "" : "s"} to reach <strong className="text-foreground font-semibold tabular-nums">{nextMilestone}/{totals.totalProblems}</strong>.
                    </>
                  ) : (
                    <strong className="text-success-text font-semibold">Every published problem solved.</strong>
                  )}
                </p>
              </div>
            )}
          </section>

          {topicProgress && topicProgress.length > 0 && (
            <section className="space-y-3 border-t border-border pt-5">
              <h2 className="text-sm font-semibold text-foreground flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />
                Topic mastery
              </h2>
              <ul className="space-y-3">
                {topicProgress.slice(0, 6).map((t) => (
                  <li key={t.topic} className="space-y-1">
                    <div className="flex justify-between gap-2 text-[13px]">
                      <span className="text-foreground font-semibold">{t.topic}</span>
                      <span className="text-muted-foreground tabular-nums shrink-0">{t.solved}/{t.total}</span>
                    </div>
                    <ProgressBar
                      value={t.progress}
                      label={`${t.topic} mastery`}
                      tone={t.progress >= 70 ? "learn" : "practise"}
                      height="sm"
                    />
                  </li>
                ))}
              </ul>
            </section>
          )}
        </aside>
      </div>

      {selectedProblem && (
        <NotesModal
          open={notesOpen}
          onOpenChange={setNotesOpen}
          problemId={selectedProblem.id}
          problemTitle={selectedProblem.title}
        />
      )}
    </div>
  );
};

function TopicRow({ topic, ti, expanded, onToggle, onOpenNotes }: any) {
  const reduce = useReducedMotion();
  const { Icon, bg } = topicVisual(topic.topic);
  const diffParts = [
    topic.easy_total > 0 ? `${topic.easy_total} Easy` : null,
    topic.medium_total > 0 ? `${topic.medium_total} Med` : null,
    topic.hard_total > 0 ? `${topic.hard_total} Hard` : null,
  ].filter(Boolean);

  return (
    <motion.div
      initial={reduce ? false : { opacity: 0.94, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: MOTION_DURATION.ui, delay: Math.min(ti, 6) * 0.02, ease: MOTION_EASE.out }}
      className={cn(
        "rounded-2xl border overflow-hidden transition-colors",
        expanded ? "border-primary/40 bg-card/95" : "border-border bg-card/75 hover:border-input"
      )}
    >
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={expanded}
        className="w-full min-h-[68px] flex items-center gap-3.5 p-3.5 sm:p-4 hover:bg-secondary/35 transition-colors text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl", bg)} aria-hidden="true">
          <Icon className="h-5 w-5" />
        </span>
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-base font-semibold text-foreground">{topic.topic}</span>
            <span
              className={cn(
                "text-[13px] leading-4 px-2 py-0.5 rounded-full font-semibold shrink-0 tabular-nums",
                topic.progress >= 70
                  ? "bg-success/15 text-success-text"
                  : topic.progress >= 40
                    ? "bg-primary/15 text-primary"
                    : "bg-secondary text-muted-foreground"
              )}
            >
              {topic.progress}%
            </span>
          </div>
          {diffParts.length > 0 && (
            <p className="text-[13px] text-muted-foreground mt-0.5 tabular-nums">
              {diffParts.join(" · ")}
            </p>
          )}
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <div className="w-24 hidden sm:block">
            <ProgressBar
              value={topic.progress}
              label={`${topic.topic} completion`}
              tone={topic.progress >= 70 ? "learn" : "practise"}
              height="sm"
            />
          </div>
          <span className="text-sm text-muted-foreground w-11 text-right font-semibold tabular-nums">
            {topic.solved}/{topic.total}
          </span>
          <motion.span
            animate={{ rotate: expanded ? 90 : 0 }}
            transition={{ duration: reduce ? 0 : MOTION_DURATION.ui, ease: MOTION_EASE.out }}
            className="shrink-0"
          >
            <ChevronRight className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          </motion.span>
        </div>
      </button>

      <AnimatePresence initial={false}>
        {expanded && <TopicProblems topicName={topic.topic} onOpenNotes={onOpenNotes} />}
      </AnimatePresence>
    </motion.div>
  );
}

function TopicProblems({ topicName, onOpenNotes }: { topicName: string; onOpenNotes: (id: string, title: string) => void }) {
  const reduce = useReducedMotion();
  const { data, isLoading, isError, refetch } = useApiQuery<any>(
    ['problems', topicName],
    `/problems?topic=${encodeURIComponent(topicName)}&limit=100`
  );

  const navigate = useNavigate();
  const { mutate: updateStatus } = useApiMutation(
    ({ problem_id, status }: { problem_id: string; status: 'solved' | 'tried' | 'revision'; slug: string }) =>
      api.post(`/problems/${problem_id}/status`, { status }),
    {
      onSuccess: () => {
        refetch();
        toast.success("Status updated");
      },
      onError: (e: any, vars) => {
        if (e?.status === 409) {
          toast.info("Submit your code to mark it solved. Opening the problem.");
          navigate(`/problems/${vars.slug}`);
          return;
        }
        toast.error(e?.message || "Failed to update status");
      }
    }
  );

  const handleStatusChange = (problem: { id: string; slug: string }, status: 'solved' | 'tried' | 'revision') => {
    updateStatus({ problem_id: problem.id, status, slug: problem.slug });
  };

  const problems = data?.problems || [];

  if (isLoading) {
    return (
      <div className="p-5 space-y-3 border-t border-border">
        <Skeleton className="h-11 w-full" />
        <Skeleton className="h-11 w-full" />
      </div>
    );
  }

  if (isError) {
    return (
      <div role="alert" className="p-5 border-t border-border flex items-center justify-between gap-3 text-sm text-error">
        <span>Could not load problems for {topicName}.</span>
        <button
          type="button"
          onClick={() => void refetch()}
          className="min-h-11 rounded-full border border-border px-4 text-sm font-semibold text-foreground hover:bg-secondary"
        >
          Retry
        </button>
      </div>
    );
  }

  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={reduce ? undefined : { opacity: 0, y: -4 }}
      transition={{ duration: MOTION_DURATION.ui, ease: MOTION_EASE.out }}
    >
      <div className="border-t border-border">
        <div className="hidden sm:grid grid-cols-12 gap-2 px-5 py-2 text-[13px] font-semibold text-muted-foreground bg-secondary/40">
          <div className="col-span-1">Status</div>
          <div className="col-span-5">Problem</div>
          <div className="col-span-2">Notes</div>
          <div className="col-span-2 text-center">Action</div>
          <div className="col-span-2 text-right">Difficulty</div>
        </div>

        {problems.length > 0 ? (
          <div className="divide-y divide-border/70">
            {problems.map((problem: any) => (
              <div
                key={problem.id}
                className="flex flex-wrap sm:grid sm:grid-cols-12 gap-x-2 gap-y-2 items-center px-4 sm:px-5 py-2 min-h-[54px] hover:bg-secondary/25 transition-colors"
              >
                <div className="sm:col-span-1">
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button
                        type="button"
                        aria-label={`Change status for ${problem.title} (currently ${problem.status || 'not started'})`}
                        className="min-h-11 min-w-11 -ml-2 inline-flex items-center justify-center rounded-lg hover:bg-secondary transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <span
                          className={cn(
                            "h-5 w-5 rounded-md border-2 flex items-center justify-center",
                            problem.status === 'solved'
                              ? "bg-success border-success text-success-foreground"
                              : problem.status === 'tried'
                                ? "bg-learn border-learn text-learn-foreground"
                                : problem.status === 'revision'
                                  ? "bg-primary border-primary text-primary-foreground"
                                  : "border-input"
                          )}
                        >
                          {problem.status === 'solved' && <Check className="h-3.5 w-3.5" strokeWidth={3} aria-hidden="true" />}
                          {problem.status === 'tried' && <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />}
                          {problem.status === 'revision' && <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
                        </span>
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start">
                      <DropdownMenuItem onClick={() => handleStatusChange(problem, 'tried')}>
                        <HelpCircle className="mr-2 h-4 w-4 text-reward-text" /> Tried
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => handleStatusChange(problem, 'revision')}>
                        <RotateCcw className="mr-2 h-4 w-4 text-primary" /> Mark for revision
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => handleStatusChange(problem, 'solved')}>
                        <CheckCircle className="mr-2 h-4 w-4 text-success-text" /> Solved
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>

                <div className="sm:col-span-5 flex-1 min-w-[160px]">
                  <button
                    type="button"
                    onClick={() => navigate(`/problems/${problem.slug}`)}
                    className="text-left group py-1"
                  >
                    <span
                      className={cn(
                        "text-sm sm:text-base leading-6 flex flex-wrap items-center gap-2",
                        problem.status === 'solved'
                          ? "text-muted-foreground line-through font-normal"
                          : "text-foreground font-semibold group-hover:text-primary transition-colors"
                      )}
                    >
                      <span>{problem.title}</span>
                      {problem.is_premium && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-learn/15 px-2 py-0.5 text-[13px] font-semibold text-reward-text">
                          <Lock className="h-3 w-3" aria-hidden="true" /> Pro
                        </span>
                      )}
                    </span>
                  </button>
                </div>

                <div className="sm:col-span-2 flex items-center">
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        aria-label={problem.has_notes ? `Edit notes for ${problem.title}` : `Add notes for ${problem.title}`}
                        onClick={() => onOpenNotes(problem.id, problem.title)}
                        className={cn(
                          "forge-press min-h-11 min-w-11 inline-flex items-center justify-center rounded-lg transition-colors",
                          problem.has_notes
                            ? "bg-primary/10 text-primary"
                            : "bg-secondary/60 hover:bg-secondary text-muted-foreground hover:text-foreground"
                        )}
                      >
                        <PlusCircle className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </TooltipTrigger>
                    <TooltipContent>{problem.has_notes ? "Edit notes" : "Add notes"}</TooltipContent>
                  </Tooltip>
                </div>

                <div className="sm:col-span-2 flex justify-center">
                  <button
                    type="button"
                    onClick={() => navigate(`/problems/${problem.slug}`)}
                    className={cn(
                      "forge-press min-h-11 px-4 rounded-full text-[13px] font-semibold transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap",
                      problem.status === 'solved'
                        ? "bg-success/15 text-success-text hover:bg-success/25"
                        : "bg-ink text-ink-foreground hover:opacity-90"
                    )}
                  >
                    {problem.status === 'solved' ? (
                      <><Check className="h-3.5 w-3.5" aria-hidden="true" /> Done</>
                    ) : (
                      "Solve"
                    )}
                  </button>
                </div>

                <div className="sm:col-span-2 text-right ml-auto sm:ml-0">
                  <span className={cn("inline-flex items-center text-[13px] leading-4 px-2.5 py-1 rounded-full font-semibold capitalize", difficultyColor[problem.difficulty?.toLowerCase()] || "bg-secondary text-foreground")}>
                    {problem.difficulty}
                  </span>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="p-10 text-center space-y-2">
            <AlertCircle className="h-7 w-7 text-muted-foreground mx-auto opacity-40" aria-hidden="true" />
            <p className="text-sm text-muted-foreground">No problems found for this topic.</p>
          </div>
        )}
      </div>
    </motion.div>
  );
}

export default TopicsPage;

function AdaptiveDifficultyBanner() {
  const { weakAreas, strongAreas, knowledgeGraph, momentum, isLoading } = useRoadmap();

  if (isLoading || knowledgeGraph.length === 0 || weakAreas.length === 0) return null;

  const focus = weakAreas[0];
  const nextFocus = weakAreas[1];

  let message = '';
  if (momentum?.churnRisk === 'high') {
    message = `Ease back in with ${focus.topic}, currently at ${focus.proficiency}% proficiency.`;
  } else if (focus.proficiency < 20) {
    message = `Start with ${focus.topic}. It anchors the next set of problems in your path.`;
  } else if (strongAreas.length > 0) {
    message = `Strong momentum on ${strongAreas[0].topic}. Strengthen ${focus.topic} next.`;
  } else {
    message = `Focus on ${focus.topic} today to lift your overall interview readiness.`;
  }

  return (
    <div className="flex flex-col sm:flex-row sm:items-center gap-3.5 border-b border-border pb-4">
      <div className="flex items-start sm:items-center gap-3 flex-1 min-w-0">
        <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 bg-learn/25 text-reward-text">
          <Sparkles className="w-5 h-5" aria-hidden="true" />
        </div>
        <div className="flex-1 min-w-0 space-y-0.5">
          <p className="text-sm font-semibold text-foreground leading-5">
            {message}
          </p>
          {nextFocus && (
            <p className="text-[13px] text-muted-foreground">
              Up next after that: <strong className="text-foreground font-semibold">{nextFocus.topic}</strong> ({nextFocus.proficiency}%)
            </p>
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 shrink-0 pl-[52px] sm:pl-0">
        {[focus, nextFocus].filter(Boolean).map((area) => area && (
          <div key={area.topic} className="inline-flex items-center gap-2 rounded-full bg-secondary/80 px-3 py-1.5 text-[13px]">
            <span className="font-semibold text-foreground">{area.topic}</span>
            <span className={cn('font-bold tabular-nums', area.proficiency < 30 ? 'text-reward-text' : 'text-primary')}>
              {area.proficiency}%
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
