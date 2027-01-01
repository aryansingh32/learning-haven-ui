import { useMemo, useRef, useState } from 'react';
import Fuse from 'fuse.js';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { FADE_UP_PROPS, MOTION_DURATION, MOTION_EASE } from '@/lib/motion';
import { useCalmEntrance } from '@/lib/gsap';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { fetchPhases, fetchMyCourseEnrollments } from '@/data/chapters';
import { routesService } from '@/features/learning/api/routes.service';
import { useAuth } from '@/context/AuthContext';
import { useCatalogSettings } from '@/hooks/useCatalogSettings';
import { usePageCms } from '@/hooks/usePageCms';
import { HeroCarousel } from '@/components/catalog/HeroCarousel';
import { PartnerMarquee } from '@/components/catalog/PartnerMarquee';
import { type HeroSlide } from '@/components/catalog/catalog-utils';
import { PageHeader, EmptyState } from '@/components/shared';
import { Skeleton } from '@/components/ui/skeleton';
import { AlertTriangle, ArrowRight, BookOpen, Compass, GitBranch, Hammer, Lock, Star } from 'lucide-react';
import { buildHavenService } from '@/features/build-haven/api/build-haven.service';
import { BuildChallengeCard } from '@/features/build-haven/components/BuildChallengeCard';
import { YourPathSection } from '@/components/catalog/YourPathSection';
import { FromYourCollegeCourses } from '@/components/college/FromYourCollege';
import { BundlesStrip } from '@/features/bundles/bundles';
import { CatalogSearch } from '@/components/catalog/CatalogSearch';
import { PremiumCourseCard } from '@/components/catalog/PremiumCourseCard';
import { CareerExplorer } from '@/components/catalog/CareerExplorer';
import { EnrolledPaths } from '@/components/catalog/EnrolledPaths';
import { AIRecommendations } from '@/components/catalog/AIRecommendations';
import { PlayStoreShelf } from '@/components/catalog/PlayStoreShelf';
import { chapterCount, derivedTopics, type CatalogCourse } from '@/components/catalog/catalog-utils';
import { cn } from '@/lib/utils';

type Filter = 'all' | 'free' | 'premium' | 'beginner' | 'intermediate' | 'advanced';

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'For you' },
  { id: 'free', label: 'Free' },
  { id: 'premium', label: 'Pro' },
  { id: 'beginner', label: 'Beginner' },
  { id: 'intermediate', label: 'Intermediate' },
  { id: 'advanced', label: 'Advanced' },
];

export default function CoursesCatalogPage() {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();
  const reduce = useReducedMotion();
  const catalogRef = useRef<HTMLDivElement>(null);
  useCalmEntrance(catalogRef, { y: 6, duration: 0.22, stagger: 0.025 });

  const { data: layout } = useCatalogSettings();
  const { content: catalogCms } = usePageCms('learn_catalog', {
    pageTitle: 'Learn',
    pageDescription: 'Guided, chapter-by-chapter paths built for real engineering interviews.',
    routesSectionTitle: 'Engineering routes',
    routesSectionSubtitle: 'Pick a route, learn by writing code, ship Version 1, then defend it under real failure attacks.',
    activeRouteBadge: 'Active route · V1',
    comingSoonBadge: 'Coming soon',
    comingSoonNote: 'Opens in a later release',
    freePreviewPill: 'Ch 1 & Round 1 free',
    challengesSectionTitle: 'Build challenges',
    challengesSectionBadge: 'Most loved · Hands-on marketplace',
    mentorBannerTitle: 'Not sure where to start?',
    mentorBannerBody: 'Your AI Mentor reviews your progress and recommends the next path, chapter, and practice set.',
    mentorBannerCta: 'Get recommendations',
  });
  const heroSlides: HeroSlide[] = useMemo(() => {
    if (layout?.sliderActive === false || !Array.isArray(layout?.sliderBanners)) return [];
    return layout.sliderBanners
      .filter((s: any) => s && s.title)
      .map((s: any, idx: number): HeroSlide => ({
        id: s.id || `slide-${idx}`,
        title: s.title,
        subtitle: s.subtitle || '',
        buttonText: s.buttonText || 'Explore',
        buttonLink: s.buttonLink || '/courses',
        stat: s.stat || undefined,
        tags: Array.isArray(s.tags) ? s.tags : [],
        image: s.image || undefined,
        backgroundImage: s.backgroundImage || s.image || undefined,
        variant: idx % 2 === 0 ? 'primary' : 'dark',
      }));
  }, [layout]);
  const {
    data: phases, isLoading: isCoursesLoading, isError, refetch,
  } = useQuery({
    queryKey: ['learn-phases'],
    queryFn: async () => {
      const courses = await fetchPhases();
      if (!Array.isArray(courses)) return [];
      return (courses as CatalogCourse[]).filter(c => chapterCount(c) > 0);
    },
    staleTime: 60_000,
    retry: 1,
  });

  const routesQuery = useQuery({
    queryKey: ['forge-routes-list'],
    queryFn: () => routesService.listRoutes(),
    staleTime: 60_000,
    retry: 1,
  });
  const learningRoutes = Array.isArray(routesQuery.data?.routes) ? routesQuery.data!.routes : [];

  const { data: enrollmentsData, isError: enrollmentsError, refetch: refetchEnrollments } = useQuery({
    queryKey: ['my-course-enrollments'],
    queryFn: async () => {
      const res: any = await fetchMyCourseEnrollments();
      return res?.enrollments || [];
    },
    enabled: isAuthenticated,
  });

  const { data: buildMarketplace } = useQuery({
    queryKey: ['learn-build-marketplace'],
    queryFn: () => buildHavenService.listChallenges({ status: 'live' }),
    staleTime: 60_000,
    retry: 1,
  });
  const liveChallenges = Array.isArray(buildMarketplace?.challenges) ? buildMarketplace.challenges : [];

  const enrollments = enrollmentsData || [];
  const allCourses = useMemo(() => (phases || []) as CatalogCourse[], [phases]);

  const fuse = useMemo(
    () =>
      new Fuse(allCourses, {
        keys: [
          { name: 'title', weight: 3 },
          { name: 'description', weight: 2 },
          { name: 'difficulty_level', weight: 1 },
          { name: 'slug', weight: 1 },
        ],
        threshold: 0.4,
      }),
    [allCourses]
  );

  const visibleCourses = useMemo(() => {
    const q = query.toLowerCase().trim();
    let list = q ? fuse.search(q).map((res) => res.item) : allCourses;
    if (filter === 'free') list = list.filter((c) => !c.is_premium);
    else if (filter === 'premium') list = list.filter((c) => c.is_premium);
    else if (filter !== 'all') list = list.filter((c) => (c.difficulty_level || '').toLowerCase() === filter);
    return list;
  }, [allCourses, fuse, query, filter]);

  const enrolledCourseIds = useMemo(
    () => new Set(enrollments.map((e: any) => e.course_id)),
    [enrollments]
  );

  const recommendedShelf = useMemo(() => {
    const unEnrolled = allCourses.filter((c) => !enrolledCourseIds.has(c.id));
    return unEnrolled.slice(0, 6);
  }, [allCourses, enrolledCourseIds]);

  const completedEnrollment = useMemo(
    () => enrollments.find((e: any) => Number(e.progress_percentage || 0) >= 100 && e.courses?.title),
    [enrollments]
  );
  const spotlightReason = useMemo(() => {
    if (completedEnrollment?.courses?.title) {
      return `You finished ${completedEnrollment.courses.title}. Ready for your next step?`;
    }
    if (enrollments.length > 0) {
      return 'Continues directly from the course you started. Stay on one focused path.';
    }
    return 'Recommended starting point. Try Chapter 1 free with interactive checkpoints.';
  }, [completedEnrollment, enrollments.length]);

  const careers = useMemo(
    () =>
      (Array.isArray(layout?.sections?.careers?.items) ? layout.sections.careers.items : []).map(
        (c: any, i: number) => ({
          id: c.id || `career-${i}`,
          title: c.title,
          salary: c.salary,
          jobs: c.jobs,
          skills: c.skills,
          image: c.image,
          description: c.description,
          link: c.link,
        })
      ),
    [layout]
  );
  const topics = useMemo(() => derivedTopics(allCourses), [allCourses]);
  const totalChapters = useMemo(
    () => allCourses.reduce((sum, c) => sum + chapterCount(c), 0),
    [allCourses]
  );
  const freeCount = useMemo(
    () => allCourses.filter((c) => !c.is_premium).length,
    [allCourses]
  );
  const isFiltering = Boolean(query.trim()) || filter !== 'all';
  const shouldPaginate = !isFiltering;
  const displayedCourses = shouldPaginate ? visibleCourses.slice(0, 12) : visibleCourses;

  const morePaths = useMemo(() => {
    if (enrollments.length < 3 || allCourses.length === 0) return [];
    return allCourses.filter(c => !enrolledCourseIds.has(c.id)).slice(0, 4);
  }, [allCourses, enrollments.length, enrolledCourseIds]);

  const goToCourse = (id: string) => navigate(`/course/${id}/chapters`);

  if (isCoursesLoading) {
    return (
      <div className="w-full max-w-[1600px] mx-auto space-y-5 pb-10" aria-busy="true">
        <div className="space-y-2">
          <h1 className="sr-only">Learn</h1>
          <Skeleton className="h-8 w-44" />
          <Skeleton className="h-4 w-72 max-w-full" />
        </div>
        <Skeleton className="h-12 w-full rounded-full" />
        <Skeleton className="h-36 w-full rounded-2xl" />
        <div className="flex gap-3.5 overflow-hidden">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-[220px] w-[300px] shrink-0 rounded-2xl" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div ref={catalogRef} className="w-full max-w-[1600px] mx-auto space-y-6 pb-12 md:pb-10">
      {/* Play Store–inspired top header: title scrolls away; search + filter chips stick cleanly to top edge */}
      <div data-app-enter>
        <PageHeader
          tone="learn"
          icon={<BookOpen className="h-5 w-5 text-reward-text" aria-hidden="true" />}
          title={catalogCms.pageTitle}
          description={
            allCourses.length > 0
              ? `${allCourses.length} path${allCourses.length === 1 ? '' : 's'} · ${totalChapters} guided chapters · ${freeCount} free to start`
              : catalogCms.pageDescription
          }
        />
      </div>

      {!isFiltering && heroSlides.length > 0 && <HeroCarousel slides={heroSlides} />}

      {!isFiltering && layout?.sections?.universities?.active !== false && (() => {
        const u = layout?.sections?.universities;
        if (!u) return null;
        const partners = Array.isArray(u.partners) && u.partners.length > 0
          ? u.partners.filter((p: any) => p?.logo || p?.name)
          : Array.isArray(u.logos)
          ? u.logos
              .map((logo: string, idx: number) => ({
                name: u.names?.[idx] || '',
                logo,
                courses: 0,
              }))
              .filter((p: any) => p.logo || p.name)
          : [];
        if (partners.length === 0) return null;
        return (
          <PartnerMarquee
            title={u.title || u.text}
            partners={partners}
            onPartnerClick={(partner) => {
              const name = (partner.name || '').trim().toLowerCase();
              const hasMatch = name && allCourses.some((c: any) =>
                c.title?.toLowerCase().includes(name) ||
                c.description?.toLowerCase().includes(name) ||
                c.category?.toLowerCase().includes(name)
              );
              if (hasMatch) {
                setQuery(partner.name);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              } else {
                const el = document.getElementById('browse-courses');
                if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                else navigate('/courses/all');
              }
            }}
          />
        );
      })()}

      <div className="forge-sticky-bar forge-sticky-surface z-20 -mx-4 px-4 sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0 py-2.5 border-b border-border flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5">
        <div className="w-full lg:max-w-md xl:max-w-lg">
          <CatalogSearch query={query} onQueryChange={setQuery} topics={topics} />
        </div>

        <div
          className="hide-scrollbar flex gap-1 overflow-x-auto pb-0.5 -mx-1 px-1 shrink-0"
          role="tablist"
          aria-label="Filter courses"
        >
          {FILTERS.map((f) => {
            const active = filter === f.id;
            return (
              <button
                key={f.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilter(f.id)}
                className={cn(
                  'forge-press relative min-h-11 px-4 rounded-full text-sm font-semibold transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  active ? 'bg-ink text-ink-foreground' : 'text-muted-foreground hover:bg-secondary hover:text-foreground'
                )}
              >
                <span className="relative z-10">{f.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <AnimatePresence initial={false}>
        {enrollmentsError && (
          <motion.div
            key="enrollments-error"
            role="alert"
            initial={reduce ? false : FADE_UP_PROPS.initial}
            animate={FADE_UP_PROPS.animate}
            exit={reduce ? undefined : FADE_UP_PROPS.exit}
            transition={FADE_UP_PROPS.transition}
            className="rounded-xl border border-reward/40 bg-reward/10 px-4 py-2.5 text-sm text-foreground flex items-center justify-between gap-3"
          >
            <span>Couldn&apos;t load your enrolled courses right now. Showing the full catalog.</span>
            <button type="button" onClick={() => refetchEnrollments()} className="forge-press min-h-11 px-2 text-sm font-semibold text-primary hover:underline shrink-0">
              Retry
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Engineering Routes Shelf: V1 Backend Route active, others clearly Coming soon */}
      {!isFiltering && learningRoutes.length > 0 && (
        <section aria-label="Engineering routes" className="space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-border pb-3">
            <div>
              <h2 className="font-display text-[22px] leading-[28px] font-semibold tracking-[-0.015em] text-foreground flex items-center gap-2">
                <GitBranch className="h-5 w-5 text-primary" aria-hidden="true" />
                {catalogCms.routesSectionTitle}
              </h2>
              <p className="text-sm text-muted-foreground mt-0.5">
                {catalogCms.routesSectionSubtitle}
              </p>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {learningRoutes.map((route) => {
              const isActive = route.status === 'active';
              if (!isActive) {
                return (
                  <div
                    key={route.id}
                    aria-disabled="true"
                    className="flex flex-col justify-between rounded-2xl border border-border bg-card/50 p-5 text-muted-foreground cursor-not-allowed select-none"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 rounded-full border border-border bg-secondary px-2.5 py-0.5 text-[13px] font-semibold text-muted-foreground">
                          <Lock className="h-3.5 w-3.5" aria-hidden="true" /> {catalogCms.comingSoonBadge}
                        </span>
                      </div>
                      <h3 className="text-base font-semibold text-foreground">{route.title}</h3>
                      {route.tagline && <p className="text-sm text-muted-foreground">{route.tagline}</p>}
                    </div>
                    <p className="mt-4 text-[13px] text-muted-foreground">{catalogCms.comingSoonNote}</p>
                  </div>
                );
              }

              return (
                <button
                  key={route.id}
                  type="button"
                  onClick={() => navigate(`/routes/${route.slug}`)}
                  className="group flex flex-col justify-between rounded-2xl border border-primary/40 bg-card p-5 text-left hover:border-primary transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center rounded-full bg-primary/15 px-2.5 py-0.5 text-[13px] font-semibold text-primary">
                        {catalogCms.activeRouteBadge}
                      </span>
                      <span className="text-[13px] font-semibold text-success-text">
                        {catalogCms.freePreviewPill}
                      </span>
                    </div>
                    <h3 className="text-base font-semibold text-foreground group-hover:text-primary transition-colors">
                      {route.title}
                    </h3>
                    <p className="text-sm text-muted-foreground">
                      {route.tagline || route.description}
                    </p>
                  </div>

                  <div className="mt-5 flex items-center justify-between gap-2 border-t border-border pt-3 text-[13px] font-semibold text-foreground">
                    <span className="tabular-nums text-muted-foreground">
                      {route.chapter_count ?? 0} chapters · {route.project_stage_count ?? 0} project/break stages
                    </span>
                    <span className="inline-flex items-center gap-1 text-primary">
                      Open <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Primary anchor: Ink Journey Spotlight (contextual recommendation) */}
      {!isFiltering && (
        <div data-app-enter>
          <YourPathSection reason={spotlightReason} />
        </div>
      )}

      {/* Enrolled paths: compact horizontal shelf + View all toggle */}
      {!isFiltering && enrollments.length > 0 && (
        <div data-app-enter>
          <EnrolledPaths enrollments={enrollments} />
        </div>
      )}

      {/* Next un-enrolled paths (no repeating enrolled courses!) */}
      {!isFiltering && !isError && recommendedShelf.length >= 2 && (
        <div data-app-enter>
          <PlayStoreShelf
            title={enrollments.length > 0 ? 'Next paths to unlock' : 'Recommended starting paths'}
            subtitle={
              completedEnrollment?.courses?.title
                ? `Picked to build directly on ${completedEnrollment.courses.title}.`
                : 'Guided roadmaps focused on real engineering skills and projects.'
            }
          >
            {recommendedShelf.map((course, i) => (
              <PremiumCourseCard
                key={course.id}
                course={course}
                index={i}
                variant="feature"
                onClick={() => goToCourse(course.slug || course.id)}
                isEnrolled={false}
              />
            ))}
          </PlayStoreShelf>
        </div>
      )}

      <FromYourCollegeCourses />

      {isError && (
        <motion.section
          role="alert"
          initial={reduce ? false : FADE_UP_PROPS.initial}
          animate={FADE_UP_PROPS.animate}
          transition={FADE_UP_PROPS.transition}
          className="border-y border-border py-8 flex flex-wrap items-center justify-between gap-4"
        >
          <div className="flex items-center gap-3">
            <AlertTriangle className="w-5 h-5 text-error shrink-0" aria-hidden="true" />
            <div>
              <h2 className="font-display text-[22px] leading-[28px] font-semibold text-foreground">We could not load the catalog</h2>
              <p className="text-sm text-muted-foreground">Check your connection and try again.</p>
            </div>
          </div>
          <button type="button" onClick={() => refetch()} className="forge-press min-h-11 rounded-full border border-border px-5 text-sm font-semibold text-foreground hover:bg-secondary">Retry</button>
        </motion.section>
      )}

      {!isFiltering && <BundlesStrip />}

      {/* Full catalog grid */}
      {!isError && (
        <section className="space-y-4">
          <div className="flex items-baseline justify-between gap-4 border-b border-border pb-3">
            <div>
              <h2 className="font-display text-[22px] leading-[28px] font-semibold tracking-[-0.015em] text-foreground">
                {isFiltering ? 'Search results' : 'All paths'}
              </h2>
              {isFiltering && (
                <p className="text-sm text-muted-foreground mt-0.5 tabular-nums">
                  {visibleCourses.length} path{visibleCourses.length === 1 ? '' : 's'} found
                </p>
              )}
            </div>
            {isFiltering ? (
              <button
                type="button"
                className="min-h-11 text-sm font-semibold text-primary hover:underline"
                onClick={() => { setQuery(''); setFilter('all'); }}
              >
                Clear filters
              </button>
            ) : (
              <button
                type="button"
                onClick={() => navigate('/courses/all')}
                className="forge-press inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-primary hover:underline underline-offset-4 shrink-0"
              >
                View all paths &amp; roadmaps <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>

          <AnimatePresence mode="wait" initial={false}>
            {visibleCourses.length === 0 ? (
              <motion.div
                key={`empty-${filter}`}
                initial={reduce ? false : FADE_UP_PROPS.initial}
                animate={FADE_UP_PROPS.animate}
                exit={reduce ? undefined : FADE_UP_PROPS.exit}
                transition={{ duration: MOTION_DURATION.micro, ease: MOTION_EASE.out }}
              >
                <EmptyState
                  icon={<Compass className="w-5 h-5" aria-hidden="true" />}
                  title={allCourses.length === 0 ? 'No courses published yet' : 'No paths match your filters'}
                  description={
                    allCourses.length === 0
                      ? 'New learning paths appear here as soon as they are published.'
                      : 'Try a different keyword or clear the filters.'
                  }
                  actionLabel={allCourses.length > 0 ? 'Show all paths' : undefined}
                  onAction={allCourses.length > 0 ? () => { setQuery(''); setFilter('all'); } : undefined}
                />
              </motion.div>
            ) : (
              <motion.div
                key={`list-${filter}`}
                initial={reduce ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduce ? undefined : { opacity: 0, y: -4 }}
                transition={{ duration: MOTION_DURATION.ui, ease: MOTION_EASE.out }}
                className="space-y-6"
              >
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-4">
                  {displayedCourses.map((course, i) => (
                    <PremiumCourseCard
                      key={course.id}
                      course={course}
                      index={i}
                      onClick={() => goToCourse(course.slug || course.id)}
                      className="min-w-0 max-w-none"
                      isEnrolled={enrolledCourseIds.has(course.id)}
                    />
                  ))}
                </div>
                {shouldPaginate && visibleCourses.length > 12 && (
                  <div className="flex justify-center pt-2">
                    <button
                      type="button"
                      className="forge-press inline-flex min-h-11 items-center rounded-full border border-border px-6 text-sm font-semibold text-foreground hover:bg-secondary"
                      onClick={() => navigate('/courses/all')}
                    >
                      View all {visibleCourses.length} paths <ArrowRight className="ml-2 w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </section>
      )}

      {/* Build Challenges Marketplace right after All paths */}
      {!isFiltering && liveChallenges.length > 0 && (
        <motion.section
          aria-label="Build challenges marketplace"
          initial={reduce ? false : { opacity: 0, y: 12 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.15 }}
          transition={{ duration: MOTION_DURATION.overlay, ease: MOTION_EASE.out }}
          className="space-y-4 pt-2"
        >
          <div className="flex flex-wrap items-end justify-between gap-3 border-b border-border pb-3">
            <div className="space-y-0.5">
              <p className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-build dark:text-career">
                <Star className="h-3.5 w-3.5 fill-learn text-learn" aria-hidden="true" />
                {catalogCms.challengesSectionBadge}
              </p>
              <h2 className="font-display text-[22px] leading-[28px] font-semibold tracking-[-0.015em] text-foreground flex items-center gap-2">
                <Hammer className="h-5 w-5 text-build dark:text-career" aria-hidden="true" />
                {catalogCms.challengesSectionTitle}
              </h2>
              <p className="text-sm text-muted-foreground">
                Real multi-stage projects checked by automated tests. Ship them straight to your portfolio.
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/projects')}
              className="forge-press inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-primary hover:underline underline-offset-4 shrink-0"
            >
              See all challenges <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {liveChallenges.slice(0, 8).map((challenge: any, i: number) => (
              <BuildChallengeCard key={challenge.id} challenge={challenge} index={i} variant="grid" />
            ))}
          </div>
        </motion.section>
      )}

      {careers.length > 0 && layout?.sections?.careers?.active !== false && (
        <CareerExplorer
          title={layout?.sections?.careers?.title || 'Explore careers'}
          careers={careers}
          onCareerClick={(c) => {
            if (c.link) {
              if (/^https?:\/\//i.test(c.link)) {
                window.open(c.link, '_blank', 'noopener,noreferrer');
              } else {
                navigate(c.link);
              }
              return;
            }
            const candidateTerms = [c.title.split(' ')[0], ...(c.skills || [])]
              .map((t) => t.trim())
              .filter(Boolean);
            const matchedTerm = candidateTerms.find((term) => {
              const lower = term.toLowerCase();
              return allCourses.some(
                (course: any) =>
                  course.title?.toLowerCase().includes(lower) ||
                  course.description?.toLowerCase().includes(lower) ||
                  course.category?.toLowerCase().includes(lower)
              );
            });
            if (matchedTerm) {
              setQuery(matchedTerm);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            } else {
              navigate('/courses/all');
            }
          }}
          onExploreAllClick={() => {
            navigate('/courses/all');
          }}
        />
      )}

      {morePaths.length > 0 && recommendedShelf.length < 2 && <AIRecommendations recommendations={morePaths} />}

      <motion.section
        initial={reduce ? false : { opacity: 0, y: 10 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.15 }}
        transition={{ duration: MOTION_DURATION.overlay, ease: MOTION_EASE.out }}
        className="border-t border-border pt-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
      >
        <div className="space-y-1">
          <h2 className="font-display text-[22px] leading-[28px] font-semibold tracking-[-0.015em] text-foreground">{catalogCms.mentorBannerTitle}</h2>
          <p className="text-base leading-[26px] text-muted-foreground max-w-[65ch]">
            {catalogCms.mentorBannerBody}
          </p>
        </div>
        <button
          type="button"
          className="forge-press inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-primary hover:underline underline-offset-4 shrink-0"
          onClick={() => navigate('/ai-coach')}
        >
          {catalogCms.mentorBannerCta} <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </button>
      </motion.section>
    </div>
  );
}
