import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowRight,
  BookMarked,
  Check,
  CheckCircle2,
  Compass,
  Flame,
  Hammer,
  Layers,
  Lock,
  PlayCircle,
  Route as RouteIcon,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import {
  routesService,
  type RouteBanner,
  type RouteProjectEntry,
} from '@/features/learning/api/routes.service';
import { buildHavenService } from '@/features/build-haven/api/build-haven.service';
import { RouteBannerStrip, RouteSteppingPath, type RoutePathViewMode } from '@/features/learning/components/RouteSteppingPath';
import { DocsMarkdown } from '@/features/learning/components/DocsMarkdown';
import { SpellbookDrawer } from '@/features/learning/components/SpellbookDrawer';
import { AuthGateDialog } from '@/features/learning/components/AuthGateDialog';
import { useAuth } from '@/context/AuthContext';
import { usePageCms } from '@/hooks/usePageCms';
import { PageHeader, ProgressBar } from '@/components/shared';
import { Skeleton } from '@/components/ui/skeleton';
import { buildRouteOriginState } from '@/lib/routeNav';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';

export default function RouteOverviewPage() {
  const { content: routeCms } = usePageCms('route_overview', {
    fallbackDefaultSlug: 'backend',
    backToLearnLabel: 'Back to Learn',
    learningPathTabLabel: 'Learning Path',
    projectsTabLabel: 'Projects',
    mapHeadingFallback: 'Exploration Map',
    mapHintText: 'Drag to explore · Scroll or pinch to zoom · Click any beacon',
    whatYouBuildHeading: "What you'll build",
    coursesHeading: 'Courses in this route',
    defenseLifecycleHeading: 'Project defense lifecycle',
    guestDialogTitle: 'Sign in to unlock server execution and chapters',
    guestDialogBody:
      'Chapter 1 opens right away without an account. Sign in to run server tests, unlock remaining chapters, and save project stages.',
  });
  const { content: shellCms } = usePageCms('site_shell', {
    brandName: 'Forge',
    guestNav: { folioLabel: 'Forge Folio' },
  });
  const { slug: routeSlugParam } = useParams<{ slug: string }>();
  const routesListQuery = useQuery({
    queryKey: ['forge-routes-list'],
    queryFn: () => routesService.listRoutes(),
    staleTime: 60_000,
    enabled: !routeSlugParam,
  });
  const defaultRouteSlug =
    routesListQuery.data?.routes?.find((r: any) => r.status === 'active')?.slug ||
    routesListQuery.data?.routes?.[0]?.slug ||
    routeCms.fallbackDefaultSlug ||
    'backend';
  const slug = routeSlugParam || defaultRouteSlug;
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { isAuthenticated } = useAuth();

  const [activeTab, setActiveTab] = useState<'learning_path' | 'projects'>('learning_path');
  const [pathView, setPathView] = useState<RoutePathViewMode>('stepping');
  const [openContractSlugs, setOpenContractSlugs] = useState<Record<string, boolean>>({});
  const [spellbookOpen, setSpellbookOpen] = useState(false);
  const [authDialogOpen, setAuthDialogOpen] = useState(false);
  const [startingProjectSlug, setStartingProjectSlug] = useState<string | null>(null);

  const routeQuery = useQuery({
    queryKey: ['forge-route', slug],
    queryFn: () => routesService.getRoute(slug),
    enabled: Boolean(slug),
    staleTime: 30_000,
  });

  const data = routeQuery.data;
  const route = data?.route;
  const courses = data?.courses || [];
  const banners = data?.banners || [];
  const nodes = data?.nodes || [];
  const projects: RouteProjectEntry[] = useMemo(() => {
    if (Array.isArray(data?.projects) && data.projects.length > 0) return data.projects;
    return data?.project ? [data.project] : [];
  }, [data]);
  const primaryProject = data?.project || projects[0] || null;
  const uiConfig = route?.ui_config || {};

  useEffect(() => {
    if (!route) return;
    setActiveTab(uiConfig.default_route_tab === 'projects' && projects.length > 0 ? 'projects' : 'learning_path');
    setPathView(uiConfig.default_path_view === 'roadmap' ? 'roadmap' : 'stepping');
  }, [route?.id, uiConfig.default_route_tab, uiConfig.default_path_view, projects.length]);

  const allChapters = useMemo(
    () =>
      courses.flatMap((c) =>
        c.chapters.map((ch) => ({
          ...ch,
          courseTitle: c.title,
          courseSlug: c.slug || c.id,
        }))
      ),
    [courses]
  );

  const firstPlayableChapter = useMemo(() => {
    const active = allChapters.find((c) => c.progress?.status !== 'COMPLETED');
    return active || allChapters[0];
  }, [allChapters]);

  const completedChaptersCount = allChapters.filter((c) => c.progress?.status === 'COMPLETED').length;
  const chapterPct = allChapters.length > 0 ? Math.round((completedChaptersCount / allChapters.length) * 100) : 0;

  const pipelineLabels = Array.isArray(uiConfig.pipeline_labels) ? uiConfig.pipeline_labels : [];
  const currentProjectState =
    primaryProject?.enrollment?.project_state ||
    (allChapters.some((c) => c.progress) ? 'learning' : 'not_started');

  const nodeStatusMutation = useMutation({
    mutationFn: ({ nodeId, status }: { nodeId: string; status: 'todo' | 'in_progress' | 'completed' }) =>
      routesService.setNodeStatus(nodeId, status),
    onSuccess: (_res, vars) => {
      qc.setQueryData(['forge-route', slug], (prev: any) => {
        if (!prev?.nodes) return prev;
        return {
          ...prev,
          nodes: prev.nodes.map((n: any) =>
            n.id === vars.nodeId ? { ...n, user_status: vars.status } : n
          ),
        };
      });
    },
    onError: () => toast.error('Could not save topic status. Try again.'),
  });

  const handleOpenChapterId = (chapterId: string, chapterNumber?: number) => {
    if (!isAuthenticated && (chapterNumber ?? 1) > 1) {
      setAuthDialogOpen(true);
      return;
    }
    navigate(`/chapter/${chapterId}`, {
      state: buildRouteOriginState(slug, route?.title),
    });
  };

  const handleOpenProjectWorkspace = async (proj: RouteProjectEntry, stageNum?: number | null) => {
    if (!isAuthenticated) {
      setAuthDialogOpen(true);
      return;
    }
    if (!proj?.slug) return;
    if (!proj.enrollment) {
      setStartingProjectSlug(proj.slug);
      try {
        await buildHavenService.startChallenge(proj.slug, 'typescript', 'editor');
      } catch (err: any) {
        toast.error(err?.message || 'Could not start project workspace');
        setStartingProjectSlug(null);
        return;
      }
      setStartingProjectSlug(null);
    }
    navigate(`/projects/${proj.slug}/workspace${stageNum ? `?stage=${stageNum}` : ''}`, {
      state: buildRouteOriginState(slug, route?.title),
    });
  };

  const handleOpenProjectBySlug = (programSlug: string, stageNum?: number | null) => {
    const proj = projects.find((p) => p.slug === programSlug || p.id === programSlug) || primaryProject;
    if (proj) {
      void handleOpenProjectWorkspace(proj, stageNum);
      return;
    }
    navigate(`/projects/${encodeURIComponent(programSlug)}`, {
      state: buildRouteOriginState(slug, route?.title),
    });
  };

  const handleBannerAction = (banner: RouteBanner) => {
    const target = banner.cta_target || '';
    switch (banner.cta_action_type) {
      case 'chapter':
        if (target) handleOpenChapterId(target, 1);
        break;
      case 'course':
        if (target) {
          navigate(`/course/${encodeURIComponent(target)}/chapters`, {
            state: buildRouteOriginState(slug, route?.title),
          });
        }
        break;
      case 'project':
        if (target) handleOpenProjectBySlug(target);
        else setActiveTab('projects');
        break;
      case 'tab_projects':
        setActiveTab('projects');
        break;
      case 'url':
        if (target.startsWith('/')) navigate(target);
        else if (target) window.open(target, '_blank', 'noopener,noreferrer');
        break;
      default:
        break;
    }
  };

  if (routeQuery.isLoading) {
    return (
      <div className="w-full max-w-[1440px] mx-auto space-y-6 pb-12" aria-busy="true">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-44 w-full rounded-2xl" />
        <Skeleton className="h-80 w-full rounded-2xl" />
      </div>
    );
  }

  if (routeQuery.isError || !route) {
    return (
      <div className="mx-auto max-w-2xl py-16 text-center space-y-4">
        <h1 className="font-display text-[26px] font-bold text-foreground">Route not found</h1>
        <p className="text-base text-muted-foreground">Return to Learn to pick an available engineering route.</p>
        <Link
          to="/courses"
          className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-ink px-5 text-sm font-semibold text-ink-foreground"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Learn
        </Link>
      </div>
    );
  }

  if (route.status !== 'active') {
    return (
      <div className="mx-auto max-w-2xl py-16 text-center space-y-4">
        <h1 className="font-display text-[26px] font-bold text-foreground">{route.title}</h1>
        {route.tagline && <p className="text-base text-muted-foreground">{route.tagline}</p>}
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <Link
            to="/courses"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-border bg-card px-5 text-sm font-semibold text-foreground hover:bg-secondary transition-colors"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            {routeCms.backToLearnLabel}
          </Link>
          <Link
            to={`/routes/${routeCms.fallbackDefaultSlug || 'backend'}`}
            className="inline-flex min-h-11 items-center rounded-full bg-ink px-5 text-sm font-semibold text-ink-foreground"
          >
            Explore Active Route
          </Link>
        </div>
      </div>
    );
  }

  const primaryCtaText =
    completedChaptersCount > 0
      ? route.continue_cta_label || 'Continue Learning'
      : route.primary_cta_label || 'Start Learning';
  const projectsCtaText = route.projects_cta_label || 'Projects';

  return (
    <div className="min-w-0 w-full max-w-[1560px] mx-auto space-y-2.5 pb-10">
      {/* Compact Single-Line Breadcrumb & Status Strip */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link
            to="/courses"
            className="forge-press inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-primary hover:underline underline-offset-4"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            {routeCms.backToLearnLabel}
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            {route.badge_label && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-learn/15 px-3 py-1 text-[13px] font-semibold text-reward-text">
                <Compass className="h-3.5 w-3.5" aria-hidden="true" />
                {route.badge_label}
              </span>
            )}
            {route.safety_disclaimer && (
              <span className="rounded-full border border-border bg-secondary px-3 py-1 text-[13px] font-semibold text-foreground">
                {route.safety_disclaimer}
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0 max-w-3xl">
            <PageHeader
              tone="learn"
              title={route.title}
              description={route.description || route.tagline || ''}
            />
            <p className="mt-1.5 text-sm font-medium text-muted-foreground tabular-nums">
              {courses.length} {courses.length === 1 ? 'course' : 'courses'} · {allChapters.length} chapters ·{' '}
              {projects.length} {projects.length === 1 ? 'project' : 'projects'}
              {route.estimated_hours ? ` · ~${route.estimated_hours}h` : ''} · {completedChaptersCount}/{allChapters.length} complete
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSpellbookOpen(true)}
              className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border bg-card px-4 text-sm font-semibold text-foreground hover:bg-secondary transition-colors"
            >
              <BookMarked className="h-4 w-4 text-reward-text" aria-hidden="true" />
              {shellCms.guestNav.folioLabel}
            </button>
            {projects.length > 0 && (
              <button
                type="button"
                onClick={() => setActiveTab('projects')}
                className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border bg-card px-4 text-sm font-semibold text-foreground hover:border-primary hover:text-primary transition-colors"
              >
                <Hammer className="h-4 w-4 text-primary" aria-hidden="true" />
                {projectsCtaText} ({projects.length})
              </button>
            )}
            {firstPlayableChapter && (
              <button
                type="button"
                onClick={() => handleOpenChapterId(firstPlayableChapter.id, firstPlayableChapter.chapter_number)}
                className="inline-flex min-h-11 items-center gap-2 rounded-full bg-ink px-5 text-sm font-semibold text-ink-foreground hover:opacity-90 transition-opacity"
              >
                <PlayCircle className="h-4 w-4" aria-hidden="true" />
                {primaryCtaText}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Admin-configured Top Notice (compact ribbon) */}
      <RouteBannerStrip banners={banners} placement="top" onTriggerBanner={handleBannerAction} />

      {/* Segmented Navigation: Learning Path (Interactive World Map) vs Projects Under Route */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-2.5">
        <div role="tablist" aria-label="Route sections" className="forge-tab-scroller inline-flex max-w-full items-center gap-1 rounded-full border border-border bg-card p-1">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'learning_path'}
            onClick={() => setActiveTab('learning_path')}
            className={cn(
              'inline-flex shrink-0 min-h-11 items-center gap-2 rounded-full px-4 text-sm font-semibold whitespace-nowrap transition-colors',
              activeTab === 'learning_path'
                ? 'bg-primary text-primary-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            <RouteIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
            {routeCms.learningPathTabLabel}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'projects'}
            onClick={() => setActiveTab('projects')}
            className={cn(
              'inline-flex shrink-0 min-h-11 items-center gap-2 rounded-full px-4 text-sm font-semibold whitespace-nowrap transition-colors',
              activeTab === 'projects'
                ? 'bg-primary text-primary-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            <Layers className="h-4 w-4 shrink-0" aria-hidden="true" />
            {routeCms.projectsTabLabel} ({projects.length})
          </button>
        </div>

        <div className="flex items-center gap-3 w-full sm:w-auto">
          <span className="text-[13px] font-semibold text-muted-foreground tabular-nums whitespace-nowrap">
            {completedChaptersCount}/{allChapters.length} chapters done
          </span>
          <div className="flex-1 sm:flex-none sm:w-32">
            <ProgressBar value={chapterPct} label="Route completion" height="sm" />
          </div>
        </div>
      </div>

      {/* TAB 1: Interactive Explorable World Map + Compact Typographic Footer */}
      {activeTab === 'learning_path' && (
        <div role="tabpanel" className="space-y-5">
          <RouteSteppingPath
            courses={courses}
            projects={projects}
            nodes={nodes}
            mapTitle={route.overview_heading}
            mapSubtitle={route.overview_summary}
            pathView={pathView}
            onPathViewChange={setPathView}
            defaultPathView={uiConfig.default_path_view || 'stepping'}
            isAuthenticated={isAuthenticated}
            guestBadgeLabel={uiConfig.guest_badge_label}
            onOpenChapterId={handleOpenChapterId}
            onOpenCourseSlug={(cSlug) =>
              navigate(`/course/${encodeURIComponent(cSlug)}/chapters`, {
                state: buildRouteOriginState(slug, route.title),
              })
            }
            onOpenProject={handleOpenProjectBySlug}
            onSwitchToProjectsTab={() => setActiveTab('projects')}
            onUpdateNodeStatus={(nodeId, status) => nodeStatusMutation.mutate({ nodeId, status })}
            isUpdatingStatus={nodeStatusMutation.isPending}
          />

          {/* Compact Borderless Two-Column Overview Strip (no heavy stacked boxes or duplicate stat grids) */}
          {(primaryProject || courses.length > 0) && (
            <div className="grid gap-6 md:grid-cols-2 border-t border-border/80 pt-5">
              {primaryProject && (
                <section className="space-y-2.5 min-w-0">
                  <div className="flex items-center gap-2">
                    <Hammer className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />
                    <h3 className="font-display text-base font-bold text-foreground">
                      {routeCms.whatYouBuildHeading}: {primaryProject.title}
                    </h3>
                  </div>
                  <p className="text-sm text-muted-foreground leading-relaxed max-w-[62ch]">
                    {primaryProject.description || primaryProject.short_tagline}
                  </p>
                  {primaryProject.stages.length > 0 && (
                    <ul className="flex flex-wrap gap-x-5 gap-y-1.5 pt-0.5">
                      {primaryProject.stages.slice(0, 3).map((st) => (
                        <li key={st.id} className="inline-flex items-center gap-1.5 text-[13px] font-medium text-foreground">
                          <Check className="h-3.5 w-3.5 shrink-0 text-success-text" aria-hidden="true" />
                          <span>{st.title}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              )}

              {courses.length > 0 && (
                <section className="space-y-2.5 min-w-0">
                  <h3 className="font-display text-base font-bold text-foreground">{routeCms.coursesHeading}</h3>
                  <ul className="divide-y divide-border/75">
                    {courses.map((course) => {
                      const courseSlug = course.slug || course.id;
                      const done = course.chapters.filter((ch) => ch.progress?.status === 'COMPLETED').length;
                      return (
                        <li
                          key={course.id}
                          className="flex flex-wrap items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <Link
                                to={`/course/${courseSlug}/chapters`}
                                state={buildRouteOriginState(slug, route.title)}
                                className="font-display text-sm sm:text-base font-bold text-foreground hover:text-primary transition-colors"
                              >
                                {course.title}
                              </Link>
                              <span className="text-[13px] text-muted-foreground tabular-nums">
                                {done}/{course.chapters.length} chapters
                              </span>
                            </div>
                            {course.description && (
                              <p className="text-[13px] text-muted-foreground line-clamp-1 mt-0.5">{course.description}</p>
                            )}
                          </div>
                          <Link
                            to={`/course/${courseSlug}/chapters`}
                            state={buildRouteOriginState(slug, route.title)}
                            className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-border bg-card px-4 text-[13px] font-semibold text-foreground hover:border-primary hover:text-primary transition-colors shrink-0"
                          >
                            Open syllabus
                            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: All Projects Under This Route */}
      {activeTab === 'projects' && (
        <div role="tabpanel" className="space-y-6">
          <RouteBannerStrip banners={banners} placement="before_projects" onTriggerBanner={handleBannerAction} />

          {(route.projects_heading || route.projects_summary) && (
            <div className="space-y-1 max-w-3xl">
              {route.projects_heading && (
                <h2 className="font-display text-xl sm:text-2xl font-bold text-foreground">
                  {route.projects_heading}
                </h2>
              )}
              {route.projects_summary && (
                <p className="text-sm sm:text-base leading-6 text-muted-foreground">{route.projects_summary}</p>
              )}
            </div>
          )}

          {pipelineLabels.length > 0 && (
            <section className="rounded-2xl border border-border bg-card p-5 space-y-3">
              <div className="flex items-center justify-between text-[13px] font-semibold text-muted-foreground">
                <span>{routeCms.defenseLifecycleHeading}</span>
                <span className="tabular-nums text-foreground">
                  {completedChaptersCount}/{allChapters.length} route chapters complete
                </span>
              </div>
              <ol className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {pipelineLabels.map((item, idx) => {
                  const currentIdx = pipelineLabels.findIndex((s) => s.id === currentProjectState);
                  const reached = idx <= currentIdx && currentProjectState !== 'not_started';
                  const isCurrent = item.id === currentProjectState;
                  return (
                    <li
                      key={item.id}
                      className={cn(
                        'flex items-center gap-2 rounded-xl border px-3 py-2 text-[13px] font-semibold transition-colors',
                        isCurrent
                          ? 'border-primary bg-primary/10 text-foreground'
                          : reached
                          ? 'border-success/40 bg-success/10 text-success-text'
                          : 'border-border bg-background/60 text-muted-foreground'
                      )}
                    >
                      {reached && !isCurrent ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-success-text" aria-hidden="true" />
                      ) : (
                        <span className="tabular-nums text-muted-foreground">{idx + 1}.</span>
                      )}
                      <span className="truncate">{item.label}</span>
                    </li>
                  );
                })}
              </ol>
            </section>
          )}

          {projects.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border bg-card p-8 text-center text-sm text-muted-foreground">
              No build projects are attached to this route yet.
            </div>
          ) : (
            <div className="space-y-6">
              {projects.map((proj) => {
                const contractOpen = Boolean(openContractSlugs[proj.slug]);
                const passedStages = proj.stages.filter((s) => s.passed).length;

                return (
                  <article
                    key={proj.id}
                    className="rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div className="space-y-1.5 max-w-3xl">
                        <div className="flex flex-wrap items-center gap-2">
                          {proj.is_primary && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-primary/15 px-2.5 py-0.5 text-[13px] font-semibold text-primary">
                              <Hammer className="h-3.5 w-3.5" aria-hidden="true" />
                              Primary Project
                            </span>
                          )}
                          {proj.difficulty_level && (
                            <span className="rounded-full border border-border bg-secondary px-2.5 py-0.5 text-[13px] font-semibold capitalize text-foreground">
                              {proj.difficulty_level}
                            </span>
                          )}
                          <span className="text-[13px] font-semibold text-muted-foreground tabular-nums">
                            {passedStages}/{proj.stages.length} stages passed
                          </span>
                        </div>
                        <h3 className="font-display text-xl font-bold text-foreground">{proj.title}</h3>
                        {proj.short_tagline && (
                          <p className="text-sm font-medium text-foreground/90">{proj.short_tagline}</p>
                        )}
                        {proj.description && (
                          <p className="text-sm leading-6 text-muted-foreground">{proj.description}</p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5">
                        {proj.product_contract && (
                          <button
                            type="button"
                            onClick={() =>
                              setOpenContractSlugs((prev) => ({
                                ...prev,
                                [proj.slug]: !prev[proj.slug],
                              }))
                            }
                            className="min-h-11 rounded-full border border-border px-4 text-sm font-semibold text-foreground hover:bg-secondary transition-colors"
                          >
                            {contractOpen ? 'Hide API contract' : 'View API contract'}
                          </button>
                        )}
                        <Link
                          to={`/projects/${proj.slug}`}
                          className="inline-flex min-h-11 items-center rounded-full border border-border px-4 text-sm font-semibold text-foreground hover:bg-secondary transition-colors"
                        >
                          Project details
                        </Link>
                        <button
                          type="button"
                          disabled={startingProjectSlug === proj.slug}
                          onClick={() => void handleOpenProjectWorkspace(proj)}
                          className="inline-flex min-h-11 items-center gap-2 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-60 transition-opacity"
                        >
                          {startingProjectSlug === proj.slug
                            ? 'Preparing workspace…'
                            : proj.enrollment
                            ? 'Open project IDE'
                            : 'Launch project IDE'}
                          <ArrowRight className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    {contractOpen && proj.product_contract && (
                      <div className="border-t border-border pt-5">
                        <DocsMarkdown content={proj.product_contract} />
                      </div>
                    )}

                    {proj.stages.length > 0 && (
                      <ul className="divide-y divide-border border-t border-border pt-2">
                        {proj.stages.map((stage) => {
                          const isBreak = stage.stage_kind === 'break_round';
                          return (
                            <li
                              key={stage.id}
                              className="flex flex-col md:flex-row md:items-center justify-between gap-4 py-3.5"
                            >
                              <div className="min-w-0 space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-mono text-[13px] font-semibold text-muted-foreground">
                                    {stage.short_id || `S${stage.stage_number}`}
                                  </span>
                                  {isBreak ? (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-error/15 px-2.5 py-0.5 text-[13px] font-semibold text-error">
                                      <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                                      Break round
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-0.5 text-[13px] font-semibold text-primary">
                                      <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                                      Project stage
                                    </span>
                                  )}
                                  <span
                                    className={cn(
                                      'rounded-full px-2.5 py-0.5 text-[13px] font-semibold',
                                      stage.access_tier === 'free'
                                        ? 'bg-success/15 text-success-text'
                                        : 'bg-learn/20 text-reward-text'
                                    )}
                                  >
                                    {stage.access_tier === 'free' ? 'Free' : 'Pro'}
                                  </span>
                                  {stage.passed && (
                                    <span className="inline-flex items-center gap-1 text-[13px] font-semibold text-success-text">
                                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> Passed
                                    </span>
                                  )}
                                </div>
                                <h4 className="text-base font-semibold text-foreground">{stage.title}</h4>
                                {stage.description && (
                                  <p className="text-sm text-muted-foreground max-w-[75ch]">{stage.description}</p>
                                )}
                              </div>

                              <div className="flex items-center gap-2 shrink-0">
                                {stage.locked_by_plan ? (
                                  <Link
                                    to="/pricing"
                                    className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-border px-4 text-sm font-semibold text-reward-text hover:bg-secondary transition-colors"
                                  >
                                    <Lock className="h-4 w-4" aria-hidden="true" /> Unlock Pro
                                  </Link>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => void handleOpenProjectWorkspace(proj, stage.stage_number)}
                                    className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-border bg-background px-4 text-sm font-semibold text-foreground hover:border-primary hover:text-primary transition-colors"
                                  >
                                    {isBreak ? <Flame className="h-4 w-4 text-error" aria-hidden="true" /> : null}
                                    {stage.passed ? 'Revisit' : isBreak ? 'Enter Break Round' : 'Open Stage IDE'}
                                  </button>
                                )}
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      <SpellbookDrawer open={spellbookOpen} onClose={() => setSpellbookOpen(false)} />
      <AuthGateDialog
        open={authDialogOpen}
        onClose={() => setAuthDialogOpen(false)}
        title={routeCms.guestDialogTitle}
        description={routeCms.guestDialogBody}
        draftSavedLocally={false}
      />
    </div>
  );
}
