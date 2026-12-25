import { useState, useEffect } from "react";
import { Search, ChevronRight, Check, ExternalLink, Filter, AlertCircle, Brain, Sparkles, Code2, TrendingUp } from "lucide-react";
import { cn } from "@/lib/utils";
import { ProgressRing } from "@/components/ProgressRing";
import { motion, AnimatePresence } from "framer-motion";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useApiQuery } from "@/hooks/useApi";
import { Skeleton } from "@/components/ui/skeleton";
import { useRoadmap } from "@/context/RoadmapContext";
import { FromYourCollegeProblems } from "@/components/college/FromYourCollege";
import { useQuery } from "@tanstack/react-query";
import { DailyProblemCard } from "@/features/practice/DailyProblemCard";
import { ProblemFinder } from "@/features/practice/ProblemFinder";
import { fetchProblemCompanies } from "@/features/practice/practice.service";

const difficultyColor: Record<string, string> = {
  easy: "bg-success/15 text-success border border-success/20",
  medium: "bg-primary/15 text-primary border border-primary/20",
  hard: "bg-destructive/15 text-destructive border border-destructive/20",
};

import { NotesModal } from "@/components/NotesModal";
import { useApiMutation } from "@/hooks/useApi";
import { api } from "@/services/api.svc";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { CheckCircle, HelpCircle, RotateCcw, PlusCircle } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const TopicsPage = () => {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | "easy" | "medium" | "hard">("all");
  const [company, setCompany] = useState("");
  const [debounced, setDebounced] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(search), 250);
    return () => clearTimeout(t);
  }, [search]);
  const { data: companyList } = useQuery({ queryKey: ["problem-companies"], queryFn: fetchProblemCompanies, staleTime: 5 * 60_000 });
  const finding = debounced.trim().length > 0 || company !== "" || filter !== "all";
  const [notesOpen, setNotesOpen] = useState(false);
  const [selectedProblem, setSelectedProblem] = useState<{ id: string; title: string } | null>(null);

  const openNotes = (problemId: string, problemTitle: string) => {
    setSelectedProblem({ id: problemId, title: problemTitle });
    setNotesOpen(true);
  };

  // 1. Fetch Topic Progress
  const { data: topicProgress, isLoading: progressLoading } = useApiQuery<any[]>(
    ['topic-progress'],
    '/users/me/progress'
  );

  // 2. Fetch Overall Stats for Sidebar (shares cache with Dashboard/Roadmap/Profile)
  const { data: stats } = useApiQuery<any>(
    ['user-profile-stats'],
    '/users/me/stats'
  );

  const filteredTopics = topicProgress?.filter((t) =>
    t.topic.toLowerCase().includes(search.toLowerCase())
  ) || [];

  const totalProblems = stats?.total_problems || topicProgress?.reduce((s, t) => s + t.total, 0) || 0;
  const totalSolved = stats?.total_solved || 0;

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-20 md:pb-8">
      <div className="mb-6">
        <h1 className="font-display text-2xl md:text-3xl font-bold text-foreground">Learning Tracks</h1>
        <p className="text-sm text-muted-foreground mt-1 mb-4">Master Data Structures and Algorithms with structured topic-wise problems.</p>
        
        {/* Practice Callout */}
        <div className="inline-flex items-center gap-2 bg-primary/10 border border-primary/20 px-3.5 py-1.5 rounded-full mt-2">
          <Code2 className="h-3.5 w-3.5 text-primary shrink-0" aria-hidden="true" />
          <p className="text-xs font-semibold text-foreground">
            Practice DSA topic by topic, with a real judge.
          </p>
        </div>
      </div>

      <DailyProblemCard />

      {/* Adaptive Difficulty Recommendation */}
      <AdaptiveDifficultyBanner />

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-5">
        <div className="lg:col-span-3 space-y-4">
          {/* Sticky Filter Bar */}
          <FromYourCollegeProblems search={debounced} difficulty={filter} />
          <div className="sticky top-0 z-20 card-glass rounded-2xl p-3 sm:p-4">
            <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
              <div className="flex flex-wrap items-center gap-1.5 font-sans">
                <Filter className="h-3.5 w-3.5 text-muted-foreground mr-1" aria-hidden="true" />
                {(["all", "easy", "medium", "hard"] as const).map((f) => (
                  <button
                    key={f}
                    onClick={() => setFilter(f)}
                    aria-pressed={filter === f}
                    className={cn(
                      "px-3.5 py-1.5 rounded-xl text-xs font-semibold capitalize transition-all duration-200",
                      filter === f
                        ? "gradient-golden text-reward-foreground shadow-sm"
                        : "bg-secondary/60 text-muted-foreground hover:text-foreground hover:bg-secondary"
                    )}
                  >
                    {f}
                  </button>
                ))}
              </div>
              <div className="flex flex-col sm:flex-row w-full sm:w-auto items-stretch sm:items-center gap-2 flex-1 min-w-0">
                <div className="relative flex-1 min-w-0 sm:max-w-xs">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <input
                    type="text"
                    placeholder="Search problems or topics..."
                    aria-label="Search problems or topics"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="w-full pl-10 pr-4 py-2 rounded-xl bg-secondary/50 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 transition-all border border-border/50"
                  />
                </div>
                <select
                  value={company}
                  onChange={(e) => setCompany(e.target.value)}
                  aria-label="Filter by company"
                  className="min-w-0 max-w-full py-2 px-3 rounded-xl bg-secondary/50 text-sm text-foreground border border-border/50 focus:outline-none focus:ring-2 focus:ring-primary/30"
                >
                  <option value="">All companies</option>
                  {companyList?.companies.map((c) => (
                    <option key={c.name} value={c.name}>{c.name} ({c.count})</option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {finding && <ProblemFinder search={debounced} company={company} difficulty={filter} />}

          {progressLoading ? (
            <div className="space-y-3">
              <Skeleton className="h-20 w-full rounded-2xl" />
              <Skeleton className="h-16 w-full rounded-2xl" />
              <Skeleton className="h-16 w-full rounded-2xl" />
              <Skeleton className="h-16 w-full rounded-2xl" />
            </div>
          ) : (
            <div className="space-y-4">
              {/* Overall Progress */}
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                className="card-layer-2 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center gap-4"
              >
                <div className="flex items-center gap-3 flex-shrink-0">
                  <ProgressRing value={totalSolved} max={totalProblems} size={52} strokeWidth={6} label={`${totalProblems > 0 ? Math.round((totalSolved / totalProblems) * 100) : 0}%`} />
                  <div>
                    <p className="text-sm font-semibold text-foreground">Overall Progress</p>
                    <p className="text-xs text-muted-foreground">{totalSolved}/{totalProblems} problems</p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 sm:ml-auto">
                  {[
                    { label: "Easy", color: "bg-success", done: stats?.easy_solved || 0, total: stats?.easy_total || 0 },
                    { label: "Medium", color: "bg-primary", done: stats?.medium_solved || 0, total: stats?.medium_total || 0 },
                    { label: "Hard", color: "bg-destructive", done: stats?.hard_solved || 0, total: stats?.hard_total || 0 },
                  ].map((d) => (
                    <span key={d.label} className="flex items-center gap-1.5 text-xs text-muted-foreground whitespace-nowrap tabular-nums">
                      <span className={cn("w-2.5 h-2.5 rounded-full shrink-0", d.color)} /> {d.label} <strong className="text-foreground">{d.done}</strong>/{d.total}
                    </span>
                  ))}
                </div>
              </motion.div>

              {/* Topics List */}
              <div className="space-y-2.5">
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
            </div>
          )}
        </div>

        {/* Right Sidebar — Analytics */}
        <div className="space-y-4">
          <div className="card-layer-2 rounded-2xl p-4 sm:p-5 sticky top-6">
            <p className="text-sm font-semibold text-foreground mb-4">Progress</p>
            <div className="flex flex-col items-center mb-4">
              <ProgressRing value={totalSolved} max={totalProblems} size={100} strokeWidth={8} label={`${totalSolved}`} sublabel={`/ ${totalProblems}`} />
            </div>
            <div className="space-y-3 mt-4">
              {[
                { label: "Easy", color: "bg-success", done: stats?.easy_solved || 0, total: stats?.easy_total || 0 },
                { label: "Medium", color: "bg-primary", done: stats?.medium_solved || 0, total: stats?.medium_total || 0 },
                { label: "Hard", color: "bg-destructive", done: stats?.hard_solved || 0, total: stats?.hard_total || 0 },
              ].map((d) => (
                <div key={d.label}>
                  <div className="flex items-center justify-between mb-1">
                    <span className="flex items-center gap-2 text-xs text-muted-foreground">
                      <span className={cn("w-2.5 h-2.5 rounded-full", d.color)} /> {d.label}
                    </span>
                    <span className="text-xs font-bold text-foreground tabular-nums">{d.done}/{d.total}</span>
                  </div>
                  <div className="h-1.5 bg-secondary rounded-full overflow-hidden">
                    <motion.div
                      className={cn("h-full rounded-full", d.color)}
                      initial={{ width: 0 }}
                      animate={{ width: `${d.total > 0 ? (d.done / d.total) * 100 : 0}%` }}
                      transition={{ duration: 0.8, delay: 0.3 }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="card-glass rounded-2xl p-4 sm:p-5">
            <p className="text-sm font-semibold text-foreground mb-3 flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />
              Topic Mastery
            </p>
            <div className="space-y-2.5">
              {topicProgress?.slice(0, 5).map((t) => (
                <div key={t.topic} className="space-y-1">
                  <div className="flex justify-between gap-2">
                    <span className="text-[11px] text-muted-foreground truncate">{t.topic}</span>
                    <span className="text-[11px] font-bold text-foreground tabular-nums shrink-0">{t.progress}%</span>
                  </div>
                  <div className="h-1.5 bg-secondary rounded-full overflow-hidden">
                    <motion.div
                      className="h-full bg-primary rounded-full"
                      initial={{ width: 0 }}
                      animate={{ width: `${t.progress}%` }}
                      transition={{ duration: 0.8 }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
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
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: ti * 0.03 }}
      className="card-glass rounded-2xl overflow-hidden card-hover"
    >
      <button
        onClick={onToggle}
        aria-expanded={expanded}
        className="w-full flex items-center gap-3 sm:gap-4 p-3.5 sm:p-4 hover:bg-secondary/20 transition-colors"
      >
        <motion.div animate={{ rotate: expanded ? 90 : 0 }} transition={{ duration: 0.2 }}>
          <ChevronRight className="h-4 w-4 text-muted-foreground flex-shrink-0" />
        </motion.div>
        <div className="flex-1 min-w-0 flex items-center gap-2 sm:gap-3 text-left">
          <span className="text-sm font-semibold text-foreground truncate">{topic.topic}</span>
          <span className={cn(
            "text-[11px] px-2 py-0.5 rounded-full font-semibold shrink-0 tabular-nums",
            topic.progress >= 70 ? "bg-success/15 text-success" : topic.progress >= 40 ? "bg-primary/15 text-primary" : "bg-secondary text-muted-foreground"
          )}>
            {topic.progress}%
          </span>
        </div>
        <div className="flex items-center gap-3 flex-shrink-0">
          <div className="w-32 h-2.5 bg-secondary rounded-full overflow-hidden hidden sm:block">
            <motion.div
              className={cn(
                "h-full rounded-full",
                topic.progress >= 70 ? "bg-success" : topic.progress >= 40 ? "bg-reward" : "bg-muted-foreground/60"
              )}
              initial={{ width: 0 }}
              animate={{ width: `${topic.progress}%` }}
              transition={{ duration: 0.8, delay: ti * 0.05 }}
            />
          </div>
          <span className="text-xs text-muted-foreground w-14 text-right font-medium tabular-nums">{topic.solved}/{topic.total}</span>
        </div>
      </button>

      <AnimatePresence>
        {expanded && <TopicProblems topicName={topic.topic} onOpenNotes={onOpenNotes} />}
      </AnimatePresence>
    </motion.div>
  );
}

function TopicProblems({ topicName, onOpenNotes }: { topicName: string; onOpenNotes: (id: string, title: string) => void }) {
  const { data, isLoading, refetch } = useApiQuery<any>(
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
        // Problems with tests are marked solved by the judge, not by hand.
        if (e?.status === 409) {
          toast.info("Submit your code to mark it solved — opening the problem.");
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
      <div className="p-5 space-y-3">
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
      </div>
    );
  }

  return (
    <motion.div
      initial={{ height: 0, opacity: 0 }}
      animate={{ height: "auto", opacity: 1 }}
      exit={{ height: 0, opacity: 0 }}
      transition={{ duration: 0.3, ease: "easeInOut" }}
      className="overflow-hidden"
    >
      <div className="border-t border-border/40">
        <div className="hidden sm:grid grid-cols-12 gap-2 px-5 py-2.5 text-[11px] font-semibold text-muted-foreground uppercase tracking-wider bg-secondary/20">
          <div className="col-span-1">Status</div>
          <div className="col-span-5">Problem</div>
          <div className="col-span-2">Resource</div>
          <div className="col-span-2 text-center">Practice</div>
          <div className="col-span-2 text-right">Difficulty</div>
        </div>
        {problems.length > 0 ? (
          problems.map((problem: any) => (
            <div
              key={problem.id}
              className="flex flex-wrap sm:grid sm:grid-cols-12 gap-x-3 gap-y-2 px-4 sm:px-5 py-3.5 items-center border-t border-border/20 hover:bg-secondary/15 transition-all duration-200 group"
            >
              <div className="sm:col-span-1 shrink-0">
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      aria-label={`Change status for ${problem.title} (currently ${problem.status || 'not started'})`}
                      className={cn(
                        "h-5 w-5 rounded-md border-2 flex items-center justify-center transition-all focus:outline-none focus:ring-2 focus:ring-primary/20",
                        problem.status === 'solved' ? "bg-success border-success shadow-sm" :
                          problem.status === 'tried' ? "bg-reward border-reward" :
                            problem.status === 'revision' ? "bg-primary border-primary" :
                              "border-border hover:border-primary/50"
                      )}
                    >
                      {problem.status === 'solved' && <Check className="h-3 w-3 text-white" />}
                      {problem.status === 'tried' && <HelpCircle className="h-3 w-3 text-reward-foreground" />}
                      {problem.status === 'revision' && <RotateCcw className="h-3 w-3 text-primary-foreground" />}
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start">
                    <DropdownMenuItem onClick={() => handleStatusChange(problem, 'solved')}>
                      <CheckCircle className="mr-2 h-4 w-4 text-success" /> Solved
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => handleStatusChange(problem, 'tried')}>
                      <HelpCircle className="mr-2 h-4 w-4 text-reward-text" /> Tried
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => handleStatusChange(problem, 'revision')}>
                      <RotateCcw className="mr-2 h-4 w-4 text-primary" /> Revision
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>

              </div>
              <div className="flex-1 min-w-[140px] sm:col-span-5">
                <p className={cn("text-sm break-words", problem.status === 'solved' ? "text-muted-foreground line-through" : "text-foreground font-medium group-hover:text-primary transition-colors")}>
                  {problem.title}
                </p>
              </div>
              <div className="sm:col-span-2 flex items-center gap-1.5">
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      aria-label={`Open ${problem.title}`}
                      onClick={() => navigate(`/problems/${problem.slug}`)}
                      className="p-1.5 rounded-md bg-secondary hover:bg-muted transition-colors"
                    >
                      <ExternalLink className="h-3.5 w-3.5 text-muted-foreground" />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent>Open problem</TooltipContent>
                </Tooltip>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      aria-label={problem.has_notes ? `Edit notes for ${problem.title}` : `Add notes for ${problem.title}`}
                      onClick={() => onOpenNotes(problem.id, problem.title)}
                      className={cn(
                        "p-1.5 rounded-md transition-colors",
                        problem.has_notes ? "bg-primary/20 text-primary" : "bg-secondary hover:bg-muted text-muted-foreground"
                      )}
                    >
                      <PlusCircle className="h-3.5 w-3.5" />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent>{problem.has_notes ? "Edit Notes" : "Add Notes"}</TooltipContent>
                </Tooltip>
              </div>
              <div className="sm:col-span-2 flex justify-center">
                {/* Opens the in-app workspace (/problems/:slug); solved problems can be re-practised. */}
                <button
                  onClick={() => navigate(`/problems/${problem.slug}`)}
                  className={cn(
                    "px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all shadow-sm inline-flex items-center gap-1 text-center",
                    problem.status === 'solved'
                      ? "bg-success/15 text-success hover:bg-success/25"
                      : "gradient-golden text-reward-foreground hover:opacity-95 hover:shadow-md"
                  )}
                >
                  {problem.status === 'solved' ? (
                    <><Check className="h-3 w-3" aria-hidden="true" /> Done</>
                  ) : 'Practice'}
                </button>
              </div>
              <div className="sm:col-span-2 text-right ml-auto sm:ml-0">
                <span className={cn("text-[11px] px-2.5 py-1 rounded-lg font-semibold capitalize", difficultyColor[problem.difficulty?.toLowerCase()] || "bg-secondary")}>
                  {problem.difficulty}
                </span>
              </div>
            </div>
          ))
        ) : (
          <div className="p-10 text-center">
            <AlertCircle className="h-8 w-8 text-muted-foreground mx-auto mb-2 opacity-20" />
            <p className="text-xs text-muted-foreground">No problems found for this topic</p>
          </div>
        )}
      </div>
    </motion.div>
  );
}

export default TopicsPage;

// ─── Adaptive Difficulty Banner ──────────────────────────────────────────────
function AdaptiveDifficultyBanner() {
  const { weakAreas, strongAreas, knowledgeGraph, momentum, isLoading } = useRoadmap();

  if (isLoading || knowledgeGraph.length === 0) return null;

  // Don't show if no weak areas
  if (weakAreas.length === 0) return null;

  const focus = weakAreas[0];
  const nextFocus = weakAreas[1];

  // Determine adaptive message
  let message = '';

  if (momentum?.churnRisk === 'high') {
    message = `Welcome back! Let's ease in with ${focus.topic} — you're at ${focus.proficiency}% proficiency.`;
  } else if (focus.proficiency < 20) {
    message = `Your AI mentor recommends starting with ${focus.topic} — it's foundational for your career path.`;
  } else if (strongAreas.length > 0) {
    message = `Great progress on ${strongAreas[0].topic}! Now strengthen ${focus.topic} to unlock harder problems.`;
  } else {
    message = `Focus on ${focus.topic} today — consistent practice here will boost your interview readiness.`;
  }

  return (
    <div className="rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center gap-4 border bg-reward/10 border-reward/25">
      <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 bg-reward/15">
        <Sparkles className="w-5 h-5 text-reward-text" aria-hidden="true" />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-[11px] font-bold uppercase tracking-wider text-reward-text mb-1 flex items-center gap-1">
          <Brain className="w-3.5 h-3.5" aria-hidden="true" /> AI Recommendation
        </p>
        <p className="text-sm font-medium text-foreground">{message}</p>
        {nextFocus && (
          <p className="text-xs text-muted-foreground mt-1">
            After that, try <strong className="text-foreground">{nextFocus.topic}</strong> ({nextFocus.proficiency}%)
          </p>
        )}
      </div>
      <div className="flex flex-wrap gap-2.5 shrink-0">
        {[focus, nextFocus].filter(Boolean).map(area => area && (
          <div key={area.topic} className="flex flex-col items-center text-center min-w-[72px] max-w-[116px]">
            <div className="w-12 h-12 rounded-xl bg-background border border-reward/25 flex items-center justify-center">
              <span className={cn(
                'text-sm font-bold tabular-nums',
                area.proficiency < 30 ? 'text-reward-text' : 'text-primary'
              )}>
                {area.proficiency}%
              </span>
            </div>
            <p className="text-[11px] text-muted-foreground mt-1 leading-tight break-words line-clamp-2">{area.topic}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

