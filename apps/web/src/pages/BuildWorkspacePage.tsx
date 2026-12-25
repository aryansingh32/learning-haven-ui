import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { buildHavenService } from '@/features/build-haven/api/build-haven.service';
import { useAuth } from '@/context/AuthContext';
import { MarkdownContent } from '@/features/build-haven/components/MarkdownContent';
import { BuildStageSidebar } from '@/features/build-haven/components/BuildStageSidebar';
import { BuildTestRunner } from '@/features/build-haven/components/BuildTestRunner';
import { BuildLeaderboardPanel, LeaderboardList } from '@/features/build-haven/components/BuildLeaderboardPanel';
import { BuildRepoSetup } from '@/features/build-haven/components/BuildRepoSetup';
import { VibeSubmitPanel } from '@/features/build-haven/components/VibeSubmitPanel';
import { BuildWorkspaceTopBar } from '@/features/build-haven/components/BuildWorkspaceTopBar';
import { BuildDifficultyBadge } from '@/features/build-haven/components/BuildDifficultyBadge';
import { BuildExampleGate } from '@/features/build-haven/components/BuildExampleGate';
import { StagePassModal } from '@/features/build-haven/components/StagePassModal';
import { buildGitHubReturnPath, handleGitHubOAuthReturn, stripGitHubOAuthParams } from '@/lib/githubOAuth';
import { apprenticeshipService } from '@/features/apprenticeship/api/apprenticeship.service';
import { stageStatus } from '@/features/build-haven/components/utils';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { ChevronDown, ChevronRight, Loader2, Copy, CheckCircle2, X, AlertCircle, ExternalLink, FileText } from 'lucide-react';
import { toast } from 'sonner';
import confetti from 'canvas-confetti';
import { cn } from '@/lib/utils';

type ViewMode = 'setup' | number;

function safeHttpUrl(url: unknown): string | null {
  if (typeof url !== 'string' || !url.trim()) return null;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

export default function BuildWorkspacePage() {
  const { slug = '' } = useParams<{ slug: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const languageFromUrl = searchParams.get('language') || undefined;
  const { user } = useAuth();
  const qc = useQueryClient();

  const [viewModeState, setViewModeState] = useState<ViewMode | null>(() => {
    const stageFromUrl = searchParams.get('stage');
    if (stageFromUrl === 'setup') return 'setup';
    if (stageFromUrl && !isNaN(parseInt(stageFromUrl, 10))) return parseInt(stageFromUrl, 10);
    return null;
  });

  const setViewMode = useCallback((mode: ViewMode | null) => {
    setViewModeState(mode);
    setSearchParams(prev => {
      if (mode !== null) prev.set('stage', mode.toString());
      else prev.delete('stage');
      return prev;
    }, { replace: true });
  }, [setSearchParams]);

  const viewMode = viewModeState;
  const [hintsRevealed, setHintsRevealed] = useState(0);
  const [showSolution, setShowSolution] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [activeCommitHash, setActiveCommitHash] = useState<string | null>(null);
  const [showLogsOpen, setShowLogsOpen] = useState(true);
  const celebratedRef = useRef<Set<number>>(new Set());
  const [dismissedOverlayStages, setDismissedOverlayStages] = useState<Set<number>>(new Set());
  const [mainTab, setMainTab] = useState('instructions');
  const [exampleGateOpen, setExampleGateOpen] = useState(false);
  const [examplesUnlocked, setExamplesUnlocked] = useState(false);
  const [liveLogLines, setLiveLogLines] = useState<string[]>([]);
  const [stagePassModalOpen, setStagePassModalOpen] = useState(false);
  const [passedStageForModal, setPassedStageForModal] = useState<number | null>(null);
  const [previousRank, setPreviousRank] = useState<number | null>(null);
  const [nextStageAlreadyImplemented, setNextStageAlreadyImplemented] = useState(false);
  const [mobileStagesOpen, setMobileStagesOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  const workspaceQuery = useQuery({
    queryKey: ['build-workspace', slug, languageFromUrl],
    queryFn: () => buildHavenService.getWorkspace(slug, { language: languageFromUrl }),
    enabled: Boolean(slug),
    // Poll only while verification or a queued/running attempt is active.
    refetchInterval: (query) => {
      if (isVerifying) return 8000;
      const ws = query.state.data?.workspace as { attempts?: Array<{ status?: string }> } | undefined;
      const latestStatus = String(ws?.attempts?.[0]?.status ?? '').toLowerCase();
      if (latestStatus === 'queued' || latestStatus === 'running' || latestStatus === 'verifying' || latestStatus === 'pending') {
        return 8000;
      }
      return false;
    },
  });

  const workspace = workspaceQuery.data?.workspace;
  const challenge = workspace?.challenge;
  const enrollment = workspace?.enrollment;
  const attempts = workspace?.attempts || [];

  const leaderboardQuery = useQuery({
    queryKey: ['build-leaderboard', slug, workspace?.enrollment?.language],
    queryFn: () =>
      buildHavenService.getLeaderboard(slug, {
        language: workspace?.enrollment?.language,
      }),
    enabled: Boolean(slug && workspace?.enrollment?.language),
  });

  const githubStatusQuery = useQuery({
    queryKey: ['apprenticeship-github-status'],
    queryFn: () => apprenticeshipService.getGithubStatus(),
    enabled: !!user,
    refetchInterval: viewModeState === 'setup' ? 5000 : false,
  });
  const isGithubConnected = githubStatusQuery.data?.connected;

  const languageConfig = useMemo(
    () => (challenge?.languages || []).find((item: { language: string }) => item.language === enrollment?.language),
    [challenge?.languages, enrollment?.language]
  );

  const stagesSorted = useMemo(
    () => [...(challenge?.stages || [])].sort((a: { stage_number: number }, b: { stage_number: number }) => a.stage_number - b.stage_number),
    [challenge?.stages]
  );

  const isVibeMode = enrollment?.build_mode === 'vibe';

  // BUG-003 fix: Force setup view if no GitHub repo connected by default.
  // Vibe-mode enrollments never have a repo (there's nothing to set up —
  // learners build with whatever AI tool they like and submit a URL/repo
  // when ready), so this never applies to them.
  const activeView: ViewMode = (!isVibeMode && !enrollment?.repo_url && !enrollment?.repo_full_name && viewMode === null)
    ? 'setup'
    : (viewMode ?? enrollment?.current_stage ?? stagesSorted[0]?.stage_number ?? 'setup');

  const viewedStage = useMemo(() => {
    if (activeView === 'setup') return null;
    return stagesSorted.find((s: { stage_number: number }) => s.stage_number === activeView);
  }, [stagesSorted, activeView]);

  const hints: string[] = Array.isArray(viewedStage?.hints) ? viewedStage.hints : [];
  const stageAttempts = useMemo(() => {
    if (typeof activeView !== 'number') return [];
    return attempts.filter((a: any) => a.build_stages?.stage_number === activeView);
  }, [attempts, activeView]);

  const stageStatusForView = viewedStage ? stageStatus(viewedStage.stage_number, enrollment) : null;

  const lastResult = stageAttempts[0];
  const structured = (lastResult?.structured_feedback || {}) as Record<string, unknown>;
  const baseVerdict = String(structured.verdict || lastResult?.status || 'pending');
  // Prevent "Waiting for your first push" on completed stages
  const verdict = stageStatusForView === 'completed' && baseVerdict === 'pending' ? 'passed' : baseVerdict;

  const isViewingTestTarget =
    enrollment && viewedStage && viewedStage.stage_number === enrollment.current_stage;

  const nextStage = useMemo(() => {
    if (!enrollment || activeView === 'setup') return null;
    return stagesSorted.find((s: { stage_number: number }) => s.stage_number === enrollment.current_stage + 1);
  }, [stagesSorted, enrollment, activeView]);

  const userRank = useMemo(() => {
    const rows = leaderboardQuery.data?.leaderboard || [];
    const idx = rows.findIndex((r: { user_id: string }) => r.user_id === user?.id);
    return idx >= 0 ? idx + 1 : null;
  }, [leaderboardQuery.data?.leaderboard, user?.id]);

  useEffect(() => {
    setHintsRevealed(0);
    setShowSolution(false);
    setExamplesUnlocked(false);
    setMainTab('instructions');
  }, [activeView]);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(min-width: 1280px)');
    const onChange = (e: MediaQueryListEvent) => {
      if (e.matches) setMainTab((prev) => (prev === 'leaderboard' ? 'instructions' : prev));
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    handleGitHubOAuthReturn(location.search);
    if (location.search.includes('github_connected')) {
      const clean = stripGitHubOAuthParams(location.search);
      navigate(`${location.pathname}${clean}`, { replace: true });
      void workspaceQuery.refetch();
    }
  }, [location.search, location.pathname, navigate, workspaceQuery]);

  const invalidateWorkspace = useCallback(() => {
    void qc.invalidateQueries({ queryKey: ['build-workspace', slug, languageFromUrl] });
    void qc.invalidateQueries({ queryKey: ['build-leaderboard', slug] });
  }, [qc, slug, languageFromUrl]);

  // Realtime subscription
  useEffect(() => {
    if (!enrollment?.id) return;
    const unsubscribe = buildHavenService.subscribeToEnrollmentEvents(enrollment.id, (event) => {
      if (event.type === 'attempt_started' || event.type === 'verification_started' || event.type === 'verification_queued') {
        setIsVerifying(true);
        setLiveLogLines([]);
        setNextStageAlreadyImplemented(false);
        if (event.payload?.commitHash) setActiveCommitHash(event.payload.commitHash as string);
      } else if (event.type === 'log_line') {
        // Live log line streaming
        const line = event.payload?.line as string;
        if (line) {
          setLiveLogLines(prev => {
            const next = [...prev, line];
            return next.length > 200 ? next.slice(-200) : next;
          });
        }
      } else if (event.type === 'stage_result' || event.type === 'verification_complete') {
        setIsVerifying(false);
        setActiveCommitHash(null);
        if (event.type === 'stage_result' && event.payload?.status === 'passed') {
          const passedStageNum = event.payload?.stage_number as number | undefined;
          if (passedStageNum) {
            setDismissedOverlayStages(prev => new Set(prev).add(passedStageNum));
          }
          const celebratedStages: number[] = enrollment.celebrated_stages || [];
          if (
            passedStageNum &&
            !celebratedStages.includes(passedStageNum) &&
            !celebratedRef.current.has(passedStageNum)
          ) {
            // Save previous rank before invalidation updates it
            setPreviousRank(userRank);
            // Show two-step completion modal instead of auto-confetti
            setPassedStageForModal(passedStageNum);
            setStagePassModalOpen(true);
          }
        }
        // Detect "Next stage already implemented" proactive state
        if (event.type === 'stage_result' && event.payload?.nextStageAlreadyImplemented) {
          setNextStageAlreadyImplemented(true);
        }
        invalidateWorkspace();
      }
    });
    return () => unsubscribe();
  }, [enrollment?.id, enrollment?.celebrated_stages, invalidateWorkspace, slug, userRank]);

  const copyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success('Copied');
    } catch {
      toast.error('Copy failed');
    }
  };

  // A workspace that can't be loaded used to leave the spinner up forever.
  if (!workspaceQuery.isLoading && (workspaceQuery.isError || !challenge)) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-background px-4 text-center">
        <h1 className="text-xl font-semibold text-foreground">This workspace isn't available</h1>
        <p className="max-w-sm text-sm text-muted-foreground">The challenge may have been moved, or you haven't started it yet.</p>
        <div className="flex flex-wrap justify-center gap-2">
          <Button onClick={() => void workspaceQuery.refetch()}>Retry</Button>
          <Button variant="outline" onClick={() => navigate(slug ? `/projects/${slug}` : '/projects')}>Back to the challenge</Button>
        </div>
      </div>
    );
  }

  if (workspaceQuery.isLoading || !challenge) {
    return (
      <div role="status" aria-label="Loading workspace" className="flex min-h-screen items-center justify-center bg-background text-muted-foreground">
        <Loader2 className="h-8 w-8 animate-spin text-primary" aria-hidden="true" />
      </div>
    );
  }

  const rankHint =
    userRank && enrollment
      ? `Complete this stage to hit #${Math.max(1, userRank - 1)}`
      : undefined;

  const enrollmentStatus = enrollment?.status === 'completed' ? 'completed' : enrollment ? 'in_progress' : null;

  const handleMainTabChange = (value: string) => {
    if (
      value === 'examples' &&
      viewedStage &&
      stageStatusForView !== 'completed' &&
      !examplesUnlocked
    ) {
      setExampleGateOpen(true);
      return;
    }
    setMainTab(value);
  };

  const connectGitHubFromWorkspace = async () => {
    try {
      const data = await apprenticeshipService.getGithubAuthUrl(
        buildGitHubReturnPath(location.pathname, location.search)
      );
      if (data?.url) window.location.href = data.url;
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : 'Failed to start GitHub connection');
    }
  };

  const disconnectGithubFromWorkspace = async () => {
    try {
      await apprenticeshipService.disconnectGithub();
      toast.success('GitHub disconnected');
      void githubStatusQuery.refetch();
    } catch (e: any) {
      toast.error(e?.message || 'Failed to disconnect');
    }
  };

  const safeDemoUrl = safeHttpUrl(challenge.reference_demo_url);

  return (
    <div className="flex h-[100dvh] flex-col bg-depth text-foreground">
      {/* Top bar */}
      <BuildWorkspaceTopBar
        slug={slug}
        title={challenge.title}
        language={enrollment?.language}
        stageLabel={activeView === 'setup' ? 'Local setup' : viewedStage?.title}
        statusBadge={enrollmentStatus}
        repoUrl={enrollment?.repo_url}
        isGithubConnected={isGithubConnected}
        onConnectGithub={connectGitHubFromWorkspace}
        onDisconnectGithub={disconnectGithubFromWorkspace}
        onOpenStages={() => setMobileStagesOpen(true)}
      />

      {/* 3-column layout */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Left sidebar — Stage navigation (desktop sidebar + mobile Sheet) */}
        <BuildStageSidebar
          slug={slug}
          challengeTitle={challenge.title}
          language={enrollment?.language}
          stages={stagesSorted}
          enrollment={enrollment}
          activeView={activeView}
          onSelectSetup={() => setViewMode('setup')}
          onSelectStage={(n) => setViewMode(n)}
          isVibeMode={isVibeMode}
          mobileOpen={mobileStagesOpen}
          onMobileOpenChange={setMobileStagesOpen}
        />

        {/* Middle column — Main content */}
        <main className="relative flex min-h-0 min-w-0 flex-1 flex-col bg-background/50">
          {activeView === 'setup' ? (
            <ScrollArea className="min-h-0 flex-1 p-4 md:p-6">
              <BuildRepoSetup
                repoUrl={enrollment?.repo_url}
                setupInstructions={languageConfig?.setup_instructions}
                isGithubConnected={isGithubConnected}
                onConnectGithub={connectGitHubFromWorkspace}
                onCopy={copyText}
              />
              {!enrollment?.repo_url && (
                <div className="mt-6 flex flex-wrap gap-3">
                  <Button asChild className="bg-primary text-primary-foreground hover:bg-primary/90">
                    <Link to={`/projects/${slug}`}>Start challenge</Link>
                  </Button>
                  <Button type="button" variant="outline" onClick={() => void connectGitHubFromWorkspace()}>
                    Connect GitHub
                  </Button>
                </div>
              )}
            </ScrollArea>
          ) : (
            <>
            {typeof activeView === 'number' && viewedStage && (
            <>
              {/* Blur overlay for completed stages */}
              {activeView < (enrollment?.current_stage_number ?? enrollment?.current_stage ?? 1) && !dismissedOverlayStages.has(activeView) && (
                <div className="absolute inset-0 z-50 flex items-center justify-center bg-background/60 backdrop-blur-sm p-4 rounded-xl">
                  <div className="bg-card border border-border/50 rounded-xl p-6 shadow-xl max-w-sm w-full relative text-center space-y-4">
                    <button
                      type="button"
                      aria-label="Dismiss stage completed overlay"
                      onClick={() => setDismissedOverlayStages(prev => new Set(prev).add(activeView))}
                      className="absolute top-3 right-3 text-muted-foreground hover:text-foreground transition-colors"
                    >
                      <X className="w-4 h-4" />
                    </button>
                    <CheckCircle2 className="w-12 h-12 text-success mx-auto" />
                    <h3 className="font-semibold text-lg text-foreground">Stage Completed</h3>
                    <p className="text-sm text-muted-foreground">
                      You've already completed this stage.
                    </p>
                    <Button 
                      className="w-full mt-2" 
                      onClick={() => setViewMode(enrollment?.current_stage_number ?? enrollment?.current_stage ?? 1)}
                    >
                      Go to Current Stage
                    </Button>
                  </div>
                </div>
              )}

              {/* Main content tabs */}
              <header className="shrink-0 border-b border-border/60 px-4 sm:px-5 py-3 space-y-3">
                {(!isVibeMode && !enrollment?.repo_url && !enrollment?.repo_full_name) && (
                  <div className="flex items-center gap-3 rounded-lg border border-warning/30 bg-warning/5 px-4 py-3">
                    <AlertCircle className="h-5 w-5 text-warning shrink-0" />
                    <p className="text-sm text-foreground">
                      <strong>Setup required:</strong> You must complete the{' '}
                      <button type="button" onClick={() => setViewMode('setup')} className="underline hover:text-warning transition-colors">
                        local setup
                      </button>{' '}
                      to connect GitHub before your pushes will be verified.
                    </p>
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <h1 className="font-display text-lg font-semibold text-foreground min-w-0 break-words">{viewedStage?.title}</h1>
                  <BuildDifficultyBadge difficulty={viewedStage?.difficulty} />
                  {stageStatusForView === 'in_progress' && (
                    <Badge className="bg-primary/10 text-primary border-primary/20">In progress</Badge>
                  )}
                  {stageStatusForView === 'completed' && (
                    <Badge variant="secondary" className="bg-success/10 text-success border-success/20">
                      Complete
                    </Badge>
                  )}
                  {stageStatusForView !== 'in_progress' && stageStatusForView !== 'completed' && enrollment && (
                    <Badge variant="outline" className="text-muted-foreground">
                      View only
                    </Badge>
                  )}
                </div>
                {!isViewingTestTarget && enrollment && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    {isVibeMode ? 'Submissions' : 'Git pushes'} are verified only for stage {enrollment.current_stage}. Browse other stages for reference.
                  </p>
                )}
              </header>

              {/* Sticky tabs */}
              <Tabs value={mainTab} onValueChange={handleMainTabChange} className="flex min-h-0 flex-1 flex-col">
                <div className="sticky top-0 z-10 border-b border-border/40 bg-background/95 px-4 sm:px-5 pt-2 backdrop-blur-sm">
                  <TabsList className="h-auto w-fit max-w-full overflow-x-auto gap-1 bg-transparent p-0">
                    <TabsTrigger
                      value="instructions"
                      className="whitespace-nowrap rounded-none border-b-2 border-transparent px-3 py-2 text-xs font-medium data-[state=active]:border-primary data-[state=active]:text-primary data-[state=active]:shadow-none"
                    >
                      Instructions
                    </TabsTrigger>
                    <TabsTrigger
                      value="examples"
                      className="whitespace-nowrap rounded-none border-b-2 border-transparent px-3 py-2 text-xs font-medium data-[state=active]:border-primary data-[state=active]:text-primary data-[state=active]:shadow-none"
                    >
                      Code Examples
                    </TabsTrigger>
                    <TabsTrigger
                      value="concepts"
                      className="whitespace-nowrap rounded-none border-b-2 border-transparent px-3 py-2 text-xs font-medium data-[state=active]:border-primary data-[state=active]:text-primary data-[state=active]:shadow-none"
                    >
                      Concepts
                    </TabsTrigger>
                    <TabsTrigger
                      value="leaderboard"
                      className="xl:hidden whitespace-nowrap rounded-none border-b-2 border-transparent px-3 py-2 text-xs font-medium data-[state=active]:border-primary data-[state=active]:text-primary data-[state=active]:shadow-none"
                    >
                      Leaderboard
                    </TabsTrigger>
                  </TabsList>
                </div>

                <ScrollArea className="min-h-0 flex-1">
                  <div className="px-4 sm:px-5 py-5 pb-8">
                    <TabsContent value="instructions" className="m-0 space-y-6">
                      {(typeof challenge.product_contract === 'string' && challenge.product_contract.trim()) || safeDemoUrl ? (
                        <section className="rounded-xl border border-primary/20 bg-primary/5 p-4 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <h2 className="text-xs font-semibold uppercase tracking-wide text-primary flex items-center gap-1.5">
                              <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                              Product Contract
                            </h2>
                            {safeDemoUrl && (
                              <a
                                href={safeDemoUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                              >
                                Reference demo <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                              </a>
                            )}
                          </div>
                          {typeof challenge.product_contract === 'string' && challenge.product_contract.trim() && (
                            <div className="text-sm text-muted-foreground prose prose-sm dark:prose-invert max-w-none">
                              <MarkdownContent content={challenge.product_contract} />
                            </div>
                          )}
                        </section>
                      ) : null}

                      {/* Your Task card */}
                      {viewedStage?.description && (
                        <section className="rounded-xl border border-border/50 bg-card/40 p-5">
                          <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-primary">
                            Your task
                          </h3>
                          <div>
                            <MarkdownContent content={viewedStage.description} />
                          </div>
                        </section>
                      )}

                      {viewedStage?.instructions && (
                        <section>
                          <MarkdownContent content={viewedStage.instructions} />
                        </section>
                      )}

                      {!viewedStage?.description && !viewedStage?.instructions && (
                        <p className="text-sm text-muted-foreground">No instructions for this stage yet.</p>
                      )}

                      {/* Vibe mode: proof-gate contract + submission form, in place of git-push instructions */}
                      {isVibeMode && viewedStage?.verification_type === 'contract' && (
                        <VibeSubmitPanel
                          enrollmentId={enrollment!.id}
                          stageId={viewedStage.id}
                          journeys={(viewedStage.acceptance_contract as any)?.journeys || []}
                          initialResult={(lastResult?.structured_feedback as any) ?? null}
                          onSubmitted={() => invalidateWorkspace()}
                        />
                      )}

                      {/* How to pass this stage */}
                      {!isVibeMode && (viewedStage?.test_command || viewedStage?.success_criteria) && (
                        <section className="rounded-xl border border-border/50 bg-card/40 p-5">
                          <h3 className="text-sm font-semibold text-foreground">How to pass this stage</h3>

                          <div className="mt-4 space-y-4">
                            {/* Step 1: Write code */}
                            <div className="flex gap-3">
                              <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
                                1
                              </div>
                              <div className="min-w-0 flex-1">
                                <p className="text-sm font-medium text-foreground">Write your code</p>
                                <p className="mt-1 text-xs text-muted-foreground">
                                  Implement the required functionality in your local repository.
                                </p>
                              </div>
                            </div>

                            {/* Step 2: Submit */}
                            <div className="flex gap-3">
                              <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
                                2
                              </div>
                              <div className="min-w-0 flex-1">
                                <p className="text-sm font-medium text-foreground">Submit your code</p>
                                <div className="mt-2 flex items-center gap-2 rounded-lg border border-border/60 bg-muted/30 px-3 py-2 min-w-0">
                                  <code className="min-w-0 flex-1 overflow-x-auto font-mono text-xs text-foreground whitespace-nowrap">
                                    git add . && git commit -m "pass stage" && git push origin main
                                  </code>
                                  <button
                                    type="button"
                                    aria-label="Copy git command"
                                    className="shrink-0 rounded p-1 text-muted-foreground hover:text-foreground transition-colors"
                                    onClick={() => copyText('git add . && git commit -m "pass stage" && git push origin main')}
                                  >
                                    <Copy className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </div>
                            </div>
                          </div>

                          {viewedStage.test_command && (
                            <div className="mt-4 space-y-2">
                              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                                Test command
                              </p>
                              <pre className="overflow-x-auto rounded-lg border border-border/60 bg-muted/30 p-3 font-mono text-xs">
                                {viewedStage.test_command}
                              </pre>
                            </div>
                          )}
                        </section>
                      )}

                      {/* Hints */}
                      {hints.length > 0 && (
                        <section className="space-y-2">
                          <h3 className="text-sm font-semibold text-foreground">Hints</h3>
                          {hints.slice(0, hintsRevealed).map((hint, idx) => (
                            <Collapsible key={idx} defaultOpen>
                              <CollapsibleTrigger className="flex w-full items-center justify-between rounded-lg border border-border/50 bg-card/50 px-4 py-2.5 text-left text-sm hover:bg-secondary/40 transition-colors">
                                <span className="font-medium">Hint #{idx + 1}</span>
                                <ChevronDown className="h-4 w-4 text-muted-foreground" />
                              </CollapsibleTrigger>
                              <CollapsibleContent className="rounded-b-lg border border-t-0 border-border/50 bg-muted/10 px-4 py-3 text-sm text-muted-foreground">
                                {hint}
                              </CollapsibleContent>
                            </Collapsible>
                          ))}
                          {hintsRevealed < hints.length && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="border-primary/30 text-primary hover:bg-primary/5"
                              onClick={() => setHintsRevealed((n) => Math.min(n + 1, hints.length))}
                            >
                              Show hint {hintsRevealed + 1}
                            </Button>
                          )}
                        </section>
                      )}

                      {/* Solution with blur overlay */}
                      {viewedStage?.code_example && (
                        <section className="relative space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <h3 className="text-sm font-semibold text-foreground">Complete Solution</h3>
                            <Button
                              size="sm"
                              variant={showSolution ? 'secondary' : 'default'}
                              className={cn(!showSolution && 'bg-primary text-primary-foreground hover:bg-primary/90')}
                              onClick={() => setShowSolution((s) => !s)}
                            >
                              {showSolution ? 'Hide solution' : 'Reveal complete solution'}
                            </Button>
                          </div>
                          {showSolution ? (
                            <div className="rounded-lg border border-border/50 bg-card/40 p-4">
                              <MarkdownContent content={viewedStage.code_example} />
                            </div>
                          ) : (
                            <div className="relative overflow-hidden rounded-lg border border-border/50 bg-card/40 p-4">
                              <div className="pointer-events-none select-none blur-sm opacity-50">
                                <MarkdownContent content={viewedStage.code_example.slice(0, 200) + '...'} />
                              </div>
                              <div className="absolute inset-0 flex items-center justify-center bg-background/40 backdrop-blur-[2px]">
                                <p className="text-xs text-muted-foreground">Click "Reveal" to see the solution</p>
                              </div>
                            </div>
                          )}
                        </section>
                      )}

                      {/* Stage complete — next stage prompt */}
                      {verdict === 'passed' && nextStage && (
                        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-success/30 bg-success/5 p-4">
                          <p className="flex items-center gap-2 text-sm text-foreground">
                            <CheckCircle2 className="h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                            Stage complete! Ready for the next challenge?
                          </p>
                          <Button
                            size="sm"
                            className="bg-primary text-primary-foreground hover:bg-primary/90"
                            onClick={() => setViewMode(nextStage.stage_number)}
                          >
                            Next stage
                            <ChevronRight className="ml-1 h-4 w-4" />
                          </Button>
                        </div>
                      )}
                    </TabsContent>

                    <TabsContent value="examples" className="m-0">
                      {viewedStage?.code_example ? (
                        <div className="rounded-lg border border-border/50 bg-card/40 p-4">
                          <MarkdownContent content={viewedStage.code_example} />
                        </div>
                      ) : (
                        <p className="text-sm text-muted-foreground">No code examples configured for this stage.</p>
                      )}
                    </TabsContent>

                    <TabsContent value="concepts" className="m-0 space-y-4">
                      {viewedStage?.concepts_content ? (
                        <section className="rounded-xl border border-border/50 bg-card/40 p-5">
                          <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-primary">
                            Concepts
                          </h3>
                          <MarkdownContent content={viewedStage.concepts_content} />
                        </section>
                      ) : null}
                      {viewedStage?.docs_url ? (
                        <a
                          href={viewedStage.docs_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex text-sm font-medium text-primary underline-offset-2 hover:underline"
                        >
                          Open external documentation →
                        </a>
                      ) : null}
                      {!viewedStage?.concepts_content && !viewedStage?.docs_url && (
                        <p className="text-sm text-muted-foreground">
                          No concepts for this stage yet. Admins can add content in the Build Challenges panel.
                        </p>
                      )}
                    </TabsContent>

                    <TabsContent value="leaderboard" className="m-0 xl:hidden">
                      <div className="rounded-xl border border-border/50 bg-card/40 overflow-hidden">
                        <div className="border-b border-border/50 px-4 py-3">
                          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                            {(enrollment?.language || 'Global').toUpperCase()} Leaderboard
                          </h2>
                          {rankHint && <p className="mt-1 text-xs text-muted-foreground">{rankHint}</p>}
                        </div>
                        <LeaderboardList
                          rows={leaderboardQuery.data?.leaderboard || []}
                          currentUserId={user?.id}
                        />
                      </div>
                    </TabsContent>
                  </div>
                </ScrollArea>
              </Tabs>

              {/* Fixed bottom test results bar — traditional (Docker) mode only;
                  vibe/contract stages show results inline in VibeSubmitPanel above. */}
              {!(isVibeMode && viewedStage?.verification_type === 'contract') && (
              <BuildTestRunner
                verdict={verdict}
                isVerifying={isVerifying}
                activeCommitHash={activeCommitHash}
                stageNumber={lastResult?.build_stages?.stage_number}
                testOutput={lastResult?.test_output}
                showLogs={showLogsOpen}
                onToggleLogs={() => setShowLogsOpen((o) => !o)}
                onCopyLogs={
                  lastResult?.test_output ? () => void copyText(String(lastResult.test_output)) : undefined
                }
                onNextStage={
                  activeView === (lastResult?.build_stages?.stage_number || activeView) &&
                  (enrollment?.current_stage_number ?? enrollment?.current_stage ?? 1) > activeView
                    ? () => setViewMode(enrollment?.current_stage_number ?? enrollment?.current_stage ?? 1)
                    : undefined
                }
                liveLogLines={liveLogLines}
                nextStageAlreadyImplemented={nextStageAlreadyImplemented}
              />
              )}
            </>
          )}
            </>
          )}
        </main>

        {/* Right sidebar — Leaderboard */}
        <BuildLeaderboardPanel
          language={enrollment?.language}
          rows={leaderboardQuery.data?.leaderboard || []}
          currentUserId={user?.id}
          rankHint={rankHint}
        />
      </div>

      <BuildExampleGate
        open={exampleGateOpen}
        onOpenChange={setExampleGateOpen}
        stageTitle={viewedStage?.title}
        onConfirm={() => {
          setExamplesUnlocked(true);
          setExampleGateOpen(false);
          setMainTab('examples');
        }}
      />

      {/* Two-step completion modal */}
      <StagePassModal
        open={stagePassModalOpen}
        onOpenChange={setStagePassModalOpen}
        stageTitle={viewedStage?.title}
        stageNumber={passedStageForModal ?? undefined}
        newRank={userRank}
        previousRank={previousRank}
        onRefactor={() => {
          // User chose to refactor — close modal, stay on stage
          setStagePassModalOpen(false);
        }}
        onMarkComplete={() => {
          // User consciously clicked "Mark as Complete" — fire confetti now
          const stageNum = passedStageForModal;
          if (stageNum) {
            celebratedRef.current.add(stageNum);
            confetti({
              particleCount: 150,
              spread: 90,
              origin: { y: 0.6 },
              colors: ['--learn-hex', '--practise-hex', '--build-hex', '--test-hex', '--career-hex'].map(
                (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim()
              ).filter(Boolean),
            });
            buildHavenService.celebrateStage(slug, stageNum).catch(() => {});
          }
          // Move to next stage after a short delay for the confetti to settle
          setTimeout(() => {
            invalidateWorkspace();
            if (nextStage) {
              setViewMode(nextStage.stage_number);
            }
          }, 800);
        }}
      />
    </div>
  );
}
