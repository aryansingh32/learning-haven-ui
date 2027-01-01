import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import Fuse from 'fuse.js';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  Clock,
  Compass,
  Crown,
  GitBranch,
  LayoutGrid,
  List,
  Loader2,
  Lock,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { FADE_UP_PROPS, MOTION_DURATION, MOTION_EASE } from '@/lib/motion';
import { fetchMyCourseEnrollments, fetchPhaseChapters, fetchPhases } from '@/data/chapters';
import { fetchBundles } from '@/features/bundles/bundles';
import { FromYourCollegeCourses } from '@/components/college/FromYourCollege';
import { PremiumCourseCard } from '@/components/catalog/PremiumCourseCard';
import { CourseCoverArt } from '@/components/catalog/CourseCoverArt';
import {
  chapterCount,
  courseCover,
  courseDifficulty,
  courseDuration,
  type CatalogCourse,
} from '@/components/catalog/catalog-utils';
import { EmptyState, PageHeader, ProgressBar } from '@/components/shared';
import { Skeleton } from '@/components/ui/skeleton';
import { usePageCms } from '@/hooks/usePageCms';
import { cn } from '@/lib/utils';

type LayoutMode = 'grid' | 'list' | 'roadmap';
type AccessFilter = 'all' | 'free' | 'premium' | 'enrolled';
type DifficultyFilter = 'all' | 'beginner' | 'intermediate' | 'advanced';
type SortMode = 'recommended' | 'chapters_desc' | 'duration_asc' | 'alpha';

const LAYOUT_KEY = 'forge_all_paths_layout';

function readLayout(): LayoutMode {
  try {
    const v = localStorage.getItem(LAYOUT_KEY);
    if (v === 'grid' || v === 'list' || v === 'roadmap') return v;
  } catch {
    /* ignore */
  }
  return 'grid';
}

function durationRank(course: CatalogCourse): number {
  if (course.duration_days) return course.duration_days;
  if (course.meta?.est_hours) return course.meta.est_hours / 2;
  return 9999;
}

/** Lazy roadmap preview fetched from GET /courses/:courseId/chapters when expanded. */
function InlineRoadmapPreview({ courseId }: { courseId: string }) {
  const reduce = useReducedMotion();
  const { data, isLoading, isError } = useQuery({
    queryKey: ['course-roadmap-preview', courseId],
    queryFn: () => fetchPhaseChapters(courseId),
    staleTime: 60_000,
    retry: 1,
  });

  const chapters = Array.isArray(data?.chapters) ? (data!.chapters as any[]) : [];

  if (isLoading) {
    return (
      <motion.div
        initial={reduce ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: MOTION_DURATION.micro, ease: MOTION_EASE.out }}
        className="flex items-center gap-2 py-4 text-sm text-muted-foreground"
      >
        <Loader2 className="h-4 w-4 animate-spin text-primary" aria-hidden="true" />
        Loading chapter roadmap…
      </motion.div>
    );
  }

  if (isError) {
    return (
      <motion.p
        initial={reduce ? false : { opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: MOTION_DURATION.micro, ease: MOTION_EASE.out }}
        className="py-3 text-sm text-muted-foreground"
      >
        Couldn&apos;t load the chapter roadmap right now. Open the course to view all chapters.
      </motion.p>
    );
  }

  if (chapters.length === 0) {
    return (
      <motion.p
        initial={reduce ? false : { opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: MOTION_DURATION.micro, ease: MOTION_EASE.out }}
        className="py-3 text-sm text-muted-foreground"
      >
        No chapters published yet for this path.
      </motion.p>
    );
  }

  const prerequisites = Array.isArray(data?.prerequisites) ? data!.prerequisites : [];

  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: MOTION_DURATION.ui, ease: MOTION_EASE.out }}
      className="space-y-3 pt-2"
    >
      {prerequisites.length > 0 && (
        <p className="text-[13px] text-muted-foreground">
          Prerequisites:{' '}
          <span className="font-semibold text-foreground">
            {prerequisites.map((p: any) => p.title).join(', ')}
          </span>
        </p>
      )}
      <ol className="relative pl-6 space-y-2.5 before:absolute before:left-[9px] before:top-2 before:bottom-2 before:w-[2px] before:bg-border">
        {chapters.map((ch: any, idx: number) => {
          const status = String(ch.status || ch.progress?.status || '').toUpperCase();
          const done = status === 'COMPLETED';
          const locked = status.startsWith('LOCKED');
          const estMin = ch.est_minutes ? Math.max(5, Math.round(Number(ch.est_minutes) / 60)) : null;

          return (
            <li key={ch.id || idx} className="relative flex items-center justify-between gap-3 text-sm">
              <span
                aria-hidden="true"
                className={cn(
                  'absolute -left-6 h-5 w-5 rounded-full border-2 flex items-center justify-center bg-card',
                  done
                    ? 'border-success bg-success text-success-foreground'
                    : locked
                      ? 'border-border text-muted-foreground'
                      : 'border-primary text-primary'
                )}
              >
                {done ? (
                  <CheckCircle2 className="h-3 w-3" />
                ) : locked ? (
                  <Lock className="h-2.5 w-2.5" />
                ) : (
                  <span className="h-1.5 w-1.5 rounded-full bg-primary" />
                )}
              </span>

              <div className="min-w-0 flex-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                <span className="font-mono text-[12px] text-muted-foreground tabular-nums">
                  Ch {ch.chapter_number ?? idx + 1}
                </span>
                {locked ? (
                  <span className="font-semibold text-muted-foreground truncate">{ch.title}</span>
                ) : (
                  <Link
                    to={`/chapter/${ch.id}`}
                    className="font-semibold text-foreground hover:text-primary transition-colors truncate"
                  >
                    {ch.title}
                  </Link>
                )}
                {ch.difficulty && (
                  <span className="text-[12px] text-muted-foreground capitalize">
                    · {String(ch.difficulty).toLowerCase()}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2.5 shrink-0 text-[12px] text-muted-foreground tabular-nums">
                {estMin && <span>~{estMin}m</span>}
                {!locked && (
                  <Link
                    to={`/chapter/${ch.id}`}
                    className="font-semibold text-primary hover:underline underline-offset-2"
                  >
                    {done ? 'Review' : 'Open'}
                  </Link>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </motion.div>
  );
}

function CourseThumb({ course }: { course: CatalogCourse }) {
  const cover = courseCover(course);
  const [failed, setFailed] = useState(false);
  if (cover && !failed) {
    return (
      <img
        src={cover}
        alt={course.title}
        loading="lazy"
        onError={() => setFailed(true)}
        className="h-full w-full object-cover"
      />
    );
  }
  return <CourseCoverArt id={course.id} title={course.title} compact />;
}

export default function AllPathsPage() {
  const navigate = useNavigate();
  const reduce = useReducedMotion();
  const [searchParams, setSearchParams] = useSearchParams();
  const [query, setQuery] = useState(() => searchParams.get('q') || '');
  const [access, setAccess] = useState<AccessFilter>(() => {
    const v = searchParams.get('access');
    return v === 'free' || v === 'premium' || v === 'enrolled' ? v : 'all';
  });
  const [difficulty, setDifficulty] = useState<DifficultyFilter>(() => {
    const v = searchParams.get('difficulty');
    return v === 'beginner' || v === 'intermediate' || v === 'advanced' ? v : 'all';
  });
  const [sort, setSort] = useState<SortMode>('recommended');
  const [layout, setLayout] = useState<LayoutMode>(readLayout);
  const [expandedRoadmaps, setExpandedRoadmaps] = useState<Record<string, boolean>>({});

  const chooseLayout = (next: LayoutMode) => {
    setLayout(next);
    try {
      localStorage.setItem(LAYOUT_KEY, next);
    } catch {
      /* ignore */
    }
  };

  const toggleRoadmap = (courseId: string) => {
    setExpandedRoadmaps((prev) => ({ ...prev, [courseId]: !prev[courseId] }));
  };

  const { data: coursesData, isLoading, isError, refetch } = useQuery({
    queryKey: ['all-paths-courses'],
    queryFn: async () => {
      const res = await fetchPhases();
      return Array.isArray(res) ? (res as CatalogCourse[]).filter((c) => chapterCount(c) > 0) : [];
    },
    staleTime: 60_000,
    retry: 1,
  });

  const { data: enrollmentsData } = useQuery({
    queryKey: ['my-course-enrollments'],
    queryFn: async () => {
      const res: any = await fetchMyCourseEnrollments();
      return Array.isArray(res?.enrollments) ? res.enrollments : [];
    },
  });

  const { data: bundlesData } = useQuery({
    queryKey: ['bundles'],
    queryFn: fetchBundles,
    staleTime: 5 * 60_000,
    retry: false,
  });

  const allCourses = useMemo(() => coursesData || [], [coursesData]);
  const bundles = Array.isArray(bundlesData) ? bundlesData : [];

  const enrollmentByCourseId = useMemo(() => {
    const map = new Map<string, any>();
    for (const e of enrollmentsData || []) {
      if (e?.course_id) map.set(e.course_id, e);
    }
    return map;
  }, [enrollmentsData]);

  const fuse = useMemo(
    () =>
      new Fuse(allCourses, {
        keys: [
          { name: 'title', weight: 3 },
          { name: 'description', weight: 2 },
          { name: 'difficulty_level', weight: 1 },
          { name: 'slug', weight: 1 },
          { name: 'meta.skills', weight: 2 },
        ],
        threshold: 0.38,
      }),
    [allCourses]
  );

  const filteredCourses = useMemo(() => {
    const q = query.trim();
    let list = q ? fuse.search(q).map((r) => r.item) : [...allCourses];
    if (access === 'free') list = list.filter((c) => !c.is_premium);
    else if (access === 'premium') list = list.filter((c) => c.is_premium);
    else if (access === 'enrolled') list = list.filter((c) => enrollmentByCourseId.has(c.id));

    if (difficulty !== 'all') {
      list = list.filter((c) => (c.difficulty_level || '').toLowerCase() === difficulty);
    }

    if (sort === 'chapters_desc') list.sort((a, b) => chapterCount(b) - chapterCount(a));
    else if (sort === 'duration_asc') list.sort((a, b) => durationRank(a) - durationRank(b));
    else if (sort === 'alpha') list.sort((a, b) => a.title.localeCompare(b.title));

    return list;
  }, [allCourses, access, difficulty, enrollmentByCourseId, fuse, query, sort]);

  const hasActiveFilters = Boolean(query.trim()) || access !== 'all' || difficulty !== 'all' || sort !== 'recommended';

  const clearFilters = () => {
    setQuery('');
    setAccess('all');
    setDifficulty('all');
    setSort('recommended');
    setSearchParams({});
  };

  const totalChapters = useMemo(
    () => allCourses.reduce((sum, c) => sum + chapterCount(c), 0),
    [allCourses]
  );
  const { content: allPathsCms } = usePageCms('all_paths', {
    pageTitle: 'All learning paths & roadmaps',
    pageDescription: 'Browse every guided path and chapter roadmap across the curriculum.',
    bundlesHeading: 'Curated bundles',
  });

  const openCourse = (id: string) => navigate(`/course/${id}/chapters`);

  return (
    <div className="w-full max-w-[1600px] mx-auto space-y-6 pb-14 md:pb-10">
      <div className="space-y-3">
        <Link
          to="/courses"
          className="inline-flex min-h-9 items-center gap-1.5 text-sm font-semibold text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Learn
        </Link>
        <PageHeader
          tone="learn"
          icon={<GitBranch className="h-5 w-5 text-reward-text" aria-hidden="true" />}
          title={allPathsCms.pageTitle}
          description={
            allCourses.length > 0
              ? `${allCourses.length} path${allCourses.length === 1 ? '' : 's'} · ${totalChapters} total chapters · Search, filter, switch layouts, and preview any chapter roadmap.`
              : allPathsCms.pageDescription
          }
        />
      </div>

      {/* Dedicated sticky Search + Filters + Layout Switcher bar */}
      <div className="forge-sticky-bar forge-sticky-surface z-20 -mx-4 px-4 sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0 py-3 border-b border-border space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center gap-3">
          <div className="relative flex-1 min-w-0 max-w-xl">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" aria-hidden="true" />
            <input
              type="text"
              role="searchbox"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search paths, topics, skills, or difficulty…"
              aria-label="Search all learning paths"
              className="min-h-11 w-full rounded-full border border-input bg-card pl-10 pr-10 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            />
            {query && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 inline-flex h-7 w-7 items-center justify-center rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="inline-flex items-center gap-1 rounded-full border border-border bg-card p-1" role="radiogroup" aria-label="Layout view">
              {([
                { id: 'grid', label: 'Grid', Icon: LayoutGrid },
                { id: 'list', label: 'List', Icon: List },
                { id: 'roadmap', label: 'Roadmap', Icon: GitBranch },
              ] as const).map(({ id, label, Icon }) => {
                const active = layout === id;
                return (
                  <button
                    key={id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    data-testid={`all-paths-layout-${id}`}
                    onClick={() => chooseLayout(id)}
                    className={cn(
                      'forge-press inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold transition-colors',
                      active ? 'bg-ink text-ink-foreground' : 'text-muted-foreground hover:text-foreground'
                    )}
                  >
                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className="hidden sm:inline">{label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Access filter">
            <SlidersHorizontal className="h-3.5 w-3.5 text-muted-foreground mr-1 hidden sm:block" aria-hidden="true" />
            {([
              { id: 'all', label: 'All' },
              { id: 'free', label: 'Free' },
              { id: 'premium', label: 'Pro' },
              { id: 'enrolled', label: `Enrolled (${enrollmentByCourseId.size})` },
            ] as const).map((opt) => (
              <button
                key={opt.id}
                type="button"
                aria-pressed={access === opt.id}
                onClick={() => setAccess(opt.id)}
                className={cn(
                  'forge-press min-h-9 rounded-full px-3.5 text-[13px] font-semibold transition-colors',
                  access === opt.id
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-secondary/70 text-muted-foreground hover:bg-secondary hover:text-foreground'
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[13px]">
            <select
              aria-label="Filter by difficulty"
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value as DifficultyFilter)}
              className="min-h-9 rounded-full border border-border bg-card px-3 font-semibold text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            >
              <option value="all">All levels</option>
              <option value="beginner">Beginner</option>
              <option value="intermediate">Intermediate</option>
              <option value="advanced">Advanced</option>
            </select>

            <select
              aria-label="Sort learning paths"
              value={sort}
              onChange={(e) => setSort(e.target.value as SortMode)}
              className="min-h-9 rounded-full border border-border bg-card px-3 font-semibold text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            >
              <option value="recommended">Recommended</option>
              <option value="chapters_desc">Most chapters</option>
              <option value="duration_asc">Shortest first</option>
              <option value="alpha">A–Z</option>
            </select>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="min-h-9 px-2 font-semibold text-primary hover:underline underline-offset-2"
              >
                Reset
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Results count */}
      {!isLoading && !isError && (
        <p className="text-sm text-muted-foreground tabular-nums">
          Showing <span className="font-semibold text-foreground">{filteredCourses.length}</span> of {allCourses.length}{' '}
          path{allCourses.length === 1 ? '' : 's'}
        </p>
      )}

      {isLoading ? (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-[320px] w-full rounded-2xl" />
          ))}
        </div>
      ) : isError ? (
        <motion.div
          initial={reduce ? false : FADE_UP_PROPS.initial}
          animate={FADE_UP_PROPS.animate}
          transition={FADE_UP_PROPS.transition}
        >
          <EmptyState
            icon={<Compass className="h-5 w-5" aria-hidden="true" />}
            title="Could not load learning paths"
            description="Check your connection and try again."
            actionLabel="Retry"
            onAction={() => void refetch()}
          />
        </motion.div>
      ) : filteredCourses.length === 0 ? (
        <motion.div
          initial={reduce ? false : FADE_UP_PROPS.initial}
          animate={FADE_UP_PROPS.animate}
          transition={FADE_UP_PROPS.transition}
        >
          <EmptyState
            icon={<Compass className="h-5 w-5" aria-hidden="true" />}
            title={allCourses.length === 0 ? 'No paths published yet' : 'No paths match your filters'}
            description={
              allCourses.length === 0
                ? 'New learning paths and roadmaps appear here as soon as they are published.'
                : 'Try clearing a filter or searching a broader topic.'
            }
            actionLabel={hasActiveFilters ? 'Clear all filters' : undefined}
            onAction={hasActiveFilters ? clearFilters : undefined}
          />
        </motion.div>
      ) : (
        <AnimatePresence mode="wait" initial={false}>
          {layout === 'grid' ? (
            <motion.div
              key="paths-grid"
              initial={reduce ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduce ? undefined : { opacity: 0, y: -4 }}
              transition={{ duration: MOTION_DURATION.ui, ease: MOTION_EASE.out }}
              className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4"
            >
              {filteredCourses.map((course, i) => (
                <PremiumCourseCard
                  key={course.id}
                  course={course}
                  index={i}
                  onClick={() => openCourse(course.slug || course.id)}
                  className="min-w-0 max-w-none"
                  isEnrolled={enrollmentByCourseId.has(course.id)}
                />
              ))}
            </motion.div>
          ) : layout === 'list' ? (
            <motion.ul
              key="paths-list"
              initial={reduce ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduce ? undefined : { opacity: 0, y: -4 }}
              transition={{ duration: MOTION_DURATION.ui, ease: MOTION_EASE.out }}
              className="divide-y divide-border rounded-2xl border border-border bg-card overflow-hidden"
            >
              {filteredCourses.map((course) => {
                const enrollment = enrollmentByCourseId.get(course.id);
                const pct = enrollment ? Math.round(Number(enrollment.progress_percentage || 0)) : 0;
                const diff = courseDifficulty(course);
                const dur = courseDuration(course);
                const chCount = chapterCount(course);
                const isOpen = Boolean(expandedRoadmaps[course.id]);

                return (
                  <li key={course.id} className="p-4 sm:p-5 space-y-3">
                    <div className="flex flex-col md:flex-row md:items-center gap-4">
                      <div className="flex items-start gap-3.5 min-w-0 flex-1">
                        <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl border border-border bg-secondary">
                          <CourseThumb course={course} />
                        </div>
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <Link
                              to={`/course/${course.slug || course.id}/chapters`}
                              className="font-sans text-base font-semibold text-foreground hover:text-primary transition-colors"
                            >
                              {course.title}
                            </Link>
                            {course.is_premium ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-learn px-2 py-0.5 text-[12px] font-semibold text-learn-foreground">
                                <Crown className="h-3 w-3" aria-hidden="true" /> Pro
                              </span>
                            ) : (
                              <span className="rounded-full bg-success/15 px-2 py-0.5 text-[12px] font-semibold text-success-text">
                                Free
                              </span>
                            )}
                          </div>
                          {course.description && (
                            <p className="text-sm text-muted-foreground line-clamp-1">{course.description}</p>
                          )}
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-muted-foreground tabular-nums">
                            {diff && <span>{diff}</span>}
                            {chCount > 0 && (
                              <span className="inline-flex items-center gap-1">
                                <BookOpen className="h-3.5 w-3.5" aria-hidden="true" /> {chCount} chapters
                              </span>
                            )}
                            {dur && (
                              <span className="inline-flex items-center gap-1">
                                <Clock className="h-3.5 w-3.5" aria-hidden="true" /> {dur}
                              </span>
                            )}
                          </div>
                          {enrollment && (
                            <div className="max-w-xs pt-1 flex items-center gap-2">
                              <ProgressBar value={pct} className="h-1.5 flex-1" />
                              <span className="text-[12px] font-semibold text-foreground tabular-nums">{pct}%</span>
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          aria-expanded={isOpen}
                          onClick={() => toggleRoadmap(course.id)}
                          className="forge-press inline-flex min-h-10 items-center gap-1.5 rounded-full border border-border bg-background px-3.5 text-[13px] font-semibold text-foreground hover:bg-secondary transition-colors"
                        >
                          <GitBranch className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                          {isOpen ? 'Hide roadmap' : 'Preview roadmap'}
                          <ChevronDown
                            className={cn(
                              'h-3.5 w-3.5 transition-transform duration-150 ease-out motion-reduce:transition-none',
                              isOpen && 'rotate-180'
                            )}
                            aria-hidden="true"
                          />
                        </button>
                        <button
                          type="button"
                          onClick={() => openCourse(course.slug || course.id)}
                          className="forge-press inline-flex min-h-10 items-center gap-1.5 rounded-full bg-ink px-4 text-[13px] font-semibold text-ink-foreground hover:opacity-90 transition-opacity"
                        >
                          {enrollment ? 'Continue' : 'Open path'}
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    <AnimatePresence initial={false}>
                      {isOpen && (
                        <motion.div
                          key={`list-roadmap-${course.id}`}
                          initial={reduce ? false : { opacity: 0, y: -6 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={reduce ? undefined : { opacity: 0, y: -4 }}
                          transition={{ duration: MOTION_DURATION.ui, ease: MOTION_EASE.out }}
                          className="border-t border-border/70 pt-3 pl-0 sm:pl-[70px]"
                        >
                          <InlineRoadmapPreview courseId={course.id} />
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </li>
                );
              })}
            </motion.ul>
          ) : (
            /* Dedicated Roadmap layout: each course expands its live chapter spine inline */
            <motion.div
              key="paths-roadmap"
              initial={reduce ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduce ? undefined : { opacity: 0, y: -4 }}
              transition={{ duration: MOTION_DURATION.ui, ease: MOTION_EASE.out }}
              className="space-y-4"
            >
              {filteredCourses.map((course, idx) => {
                const enrollment = enrollmentByCourseId.get(course.id);
                const pct = enrollment ? Math.round(Number(enrollment.progress_percentage || 0)) : 0;
                const diff = courseDifficulty(course);
                const dur = courseDuration(course);
                const chCount = chapterCount(course);
                // Expand the first 2 roadmaps automatically so the view feels immediately alive.
                const isOpen = expandedRoadmaps[course.id] ?? idx < 2;

                return (
                  <article key={course.id} className="rounded-2xl border border-border bg-card overflow-hidden">
                    <div className="flex flex-wrap items-center justify-between gap-4 p-5">
                      <div className="flex items-start gap-3.5 min-w-0 flex-1">
                        <div className="h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-border bg-secondary">
                          <CourseThumb course={course} />
                        </div>
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h2 className="font-display text-lg font-bold text-foreground">{course.title}</h2>
                            {diff && (
                              <span className="rounded-full bg-secondary px-2.5 py-0.5 text-[12px] font-semibold text-foreground">
                                {diff}
                              </span>
                            )}
                            {course.is_premium ? (
                              <span className="rounded-full bg-learn px-2.5 py-0.5 text-[12px] font-semibold text-learn-foreground">
                                Pro
                              </span>
                            ) : (
                              <span className="rounded-full bg-success/15 px-2.5 py-0.5 text-[12px] font-semibold text-success-text">
                                Free
                              </span>
                            )}
                          </div>
                          {course.description && (
                            <p className="text-sm text-muted-foreground max-w-[70ch]">{course.description}</p>
                          )}
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-muted-foreground tabular-nums">
                            <span>{chCount} chapters</span>
                            {dur && <span>· {dur}</span>}
                            {enrollment && <span className="font-semibold text-primary">· {pct}% complete</span>}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          aria-expanded={isOpen}
                          onClick={() => setExpandedRoadmaps((prev) => ({ ...prev, [course.id]: !isOpen }))}
                          className="forge-press inline-flex min-h-10 items-center gap-1.5 rounded-full border border-border bg-background px-3.5 text-[13px] font-semibold text-foreground hover:bg-secondary transition-colors"
                        >
                          {isOpen ? 'Collapse' : 'Show chapters'}
                          <ChevronDown
                            className={cn(
                              'h-3.5 w-3.5 transition-transform duration-150 ease-out motion-reduce:transition-none',
                              isOpen && 'rotate-180'
                            )}
                            aria-hidden="true"
                          />
                        </button>
                        <button
                          type="button"
                          onClick={() => openCourse(course.slug || course.id)}
                          className="forge-press inline-flex min-h-10 items-center gap-1.5 rounded-full bg-ink px-4 text-[13px] font-semibold text-ink-foreground hover:opacity-90"
                        >
                          Open path <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    <AnimatePresence initial={false}>
                      {isOpen && (
                        <motion.div
                          key={`spine-roadmap-${course.id}`}
                          initial={reduce ? false : { opacity: 0, y: -6 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={reduce ? undefined : { opacity: 0, y: -4 }}
                          transition={{ duration: MOTION_DURATION.ui, ease: MOTION_EASE.out }}
                          className="border-t border-border/70 bg-background/40 px-5 py-4"
                        >
                          <InlineRoadmapPreview courseId={course.id} />
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </article>
                );
              })}
            </motion.div>
          )}
        </AnimatePresence>
      )}

      {/* Curated multi-course roadmap bundles from GET /bundles */}
      {bundles.length > 0 && (
        <motion.section
          aria-label="Curated path bundles"
          initial={reduce ? false : { opacity: 0, y: 10 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.15 }}
          transition={{ duration: MOTION_DURATION.overlay, ease: MOTION_EASE.out }}
          className="space-y-4 border-t border-border pt-6"
        >
          <div className="space-y-0.5">
            <h2 className="font-display text-[22px] leading-[28px] font-semibold tracking-[-0.015em] text-foreground">
              Curated bundles
            </h2>
            <p className="text-sm text-muted-foreground">Combine related learning paths together.</p>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {bundles.map((b: any) => (
              <Link
                key={b.id || b.slug}
                to={`/bundles/${b.slug}`}
                className="forge-press group rounded-2xl border border-border bg-card p-5 space-y-2 hover:border-primary transition-colors"
              >
                <h3 className="font-sans text-base font-semibold text-foreground group-hover:text-primary transition-colors">
                  {b.title}
                </h3>
                {b.description && <p className="text-sm text-muted-foreground line-clamp-2">{b.description}</p>}
                <span className="inline-flex items-center gap-1 pt-1 text-sm font-semibold text-primary">
                  View bundle <ArrowRight className="h-4 w-4 transition-transform duration-150 ease-out group-hover:translate-x-0.5 motion-reduce:transition-none" aria-hidden="true" />
                </span>
              </Link>
            ))}
          </div>
        </motion.section>
      )}

      <FromYourCollegeCourses />
    </div>
  );
}
