import { useMemo, useRef, useState } from 'react';
import Fuse from 'fuse.js';
import { useCalmEntrance } from '@/lib/gsap';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { fetchPhases, fetchMyCourseEnrollments } from '@/data/chapters';
import { useCatalogSettings } from '@/hooks/useCatalogSettings';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { AlertTriangle, ArrowRight, Compass } from 'lucide-react';
import { YourPathSection } from '@/components/catalog/YourPathSection';
import { FromYourCollegeCourses } from '@/components/college/FromYourCollege';
import { BundlesStrip } from '@/features/bundles/bundles';
import { CatalogSearch } from '@/components/catalog/CatalogSearch';
import { PremiumCourseCard } from '@/components/catalog/PremiumCourseCard';
import { TrendingLists } from '@/components/catalog/TrendingLists';
import { CareerExplorer } from '@/components/catalog/CareerExplorer';
import { EnrolledPaths } from '@/components/catalog/EnrolledPaths';
import { AIRecommendations } from '@/components/catalog/AIRecommendations';
import { chapterCount, derivedTopics, type CatalogCourse } from '@/components/catalog/catalog-utils';
import { cn } from '@/lib/utils';

type Filter = 'all' | 'beginner' | 'intermediate' | 'advanced' | 'free' | 'premium';

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'beginner', label: 'Beginner' },
  { id: 'intermediate', label: 'Intermediate' },
  { id: 'advanced', label: 'Advanced' },
  { id: 'free', label: 'Free' },
  { id: 'premium', label: 'Premium' },
];

export default function CoursesCatalogPage() {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [showAll, setShowAll] = useState(false);
  const navigate = useNavigate();
  const catalogRef = useRef<HTMLDivElement>(null);
  useCalmEntrance(catalogRef, { y: 6, duration: 0.25, stagger: 0.03 });

  const { data: layout } = useCatalogSettings();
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
  });

  const { data: enrollmentsData, isError: enrollmentsError, refetch: refetchEnrollments } = useQuery({
    queryKey: ['my-course-enrollments'],
    queryFn: async () => {
      const res: any = await fetchMyCourseEnrollments();
      return res?.enrollments || [];
    },
  });

  const enrollments = enrollmentsData || [];
  const allCourses = useMemo(() => (phases || []) as CatalogCourse[], [phases]);

  // Memoize Fuse index on catalog list only — never rebuild on every keystroke.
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
  const shouldPaginate = !showAll && !isFiltering;
  const displayedCourses = shouldPaginate ? visibleCourses.slice(0, 12) : visibleCourses;

  const morePaths = useMemo(() => {
    if (enrollments.length < 3 || allCourses.length === 0) return [];
    const enrolledCourseIds = new Set(enrollments.map((e: any) => e.course_id));
    return allCourses.filter(c => !enrolledCourseIds.has(c.id)).slice(0, 4);
  }, [allCourses, enrollments]);

  const goToCourse = (id: string) => navigate(`/course/${id}/chapters`);

  if (isCoursesLoading) {
    return (
      <div className="max-w-7xl mx-auto space-y-5 pb-12">
        <div className="space-y-2">
          <h1 className="sr-only">Learn</h1>
          <Skeleton className="h-8 w-44" />
          <Skeleton className="h-4 w-72 max-w-full" />
        </div>
        <Skeleton className="h-11 w-full rounded-xl" />
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-[260px] rounded-2xl" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div ref={catalogRef} className="max-w-7xl mx-auto space-y-6 md:space-y-8 pb-16 md:pb-10">
      {/* Compact truthful header — real live counts, search & courses visible above the fold on 390px */}
      <header data-app-enter className="space-y-3">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
            Learning paths
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            {allCourses.length > 0
              ? `${allCourses.length} path${allCourses.length === 1 ? '' : 's'} · ${totalChapters} guided chapters · ${freeCount} free to start`
              : 'Guided, chapter-by-chapter paths built for real engineering interviews.'}
          </p>
        </div>

        <CatalogSearch query={query} onQueryChange={setQuery} topics={topics} />
        <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1" role="tablist" aria-label="Filter courses">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              role="tab"
              aria-selected={filter === f.id}
              onClick={() => setFilter(f.id)}
              className={cn(
                'h-9 px-3.5 rounded-full text-xs font-semibold border transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                filter === f.id
                  ? 'bg-primary text-primary-foreground border-primary'
                  : 'bg-card text-muted-foreground border-border hover:border-primary/40 hover:text-primary'
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
      </header>

      {enrollmentsError && (
        <div role="alert" className="rounded-xl border border-reward/40 bg-reward/10 px-4 py-2.5 text-sm text-foreground flex items-center justify-between gap-3">
          <span>Couldn&apos;t load your enrolled courses right now. Showing the full catalog.</span>
          <button type="button" onClick={() => refetchEnrollments()} className="text-xs font-semibold text-primary hover:underline shrink-0">
            Retry
          </button>
        </div>
      )}

      {!isFiltering && (
        enrollments.length > 0 ? <EnrolledPaths enrollments={enrollments} /> : <YourPathSection />
      )}

      <FromYourCollegeCourses />

      {/* Error state */}
      {isError && (
        <section className="rounded-2xl border border-destructive/30 bg-destructive/5 p-8 text-center space-y-3">
          <AlertTriangle className="w-8 h-8 mx-auto text-destructive" />
          <h2 className="font-display text-section-title font-bold">We couldn&apos;t load the catalog</h2>
          <p className="text-meta text-muted-foreground">Check your connection and try again.</p>
          <Button onClick={() => refetch()}>Retry</Button>
        </section>
      )}

      {!isFiltering && <BundlesStrip />}

      {/* Course grid */}
      {!isError && (
        <section className="space-y-4">
          <div className="flex items-end justify-between gap-4">
            <div>
              <h2 className="font-display text-lg sm:text-xl font-bold text-foreground">
                {isFiltering ? 'Search results' : 'All paths'}
              </h2>
              {isFiltering && (
                <p className="text-xs text-muted-foreground mt-0.5">
                  {visibleCourses.length} path{visibleCourses.length === 1 ? '' : 's'} found
                </p>
              )}
            </div>
            {isFiltering && (
              <Button variant="ghost" size="sm" onClick={() => { setQuery(''); setFilter('all'); }}>
                Clear filters
              </Button>
            )}
          </div>

          {visibleCourses.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border bg-card p-10 text-center space-y-3">
              <Compass className="w-8 h-8 mx-auto text-muted-foreground" />
              <h3 className="font-display text-card-title font-bold">
                {allCourses.length === 0 ? 'No courses published yet' : 'No paths match your filters'}
              </h3>
              <p className="text-meta text-muted-foreground">
                {allCourses.length === 0
                  ? 'New learning paths appear here as soon as they are published.'
                  : 'Try a different keyword or clear the filters.'}
              </p>
              {allCourses.length > 0 && (
                <Button variant="outline" onClick={() => { setQuery(''); setFilter('all'); }}>
                  Show all paths
                </Button>
              )}
            </div>
          ) : (
            <div className="space-y-6">
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {displayedCourses.map((course, i) => (
                  <PremiumCourseCard
                    key={course.id}
                    course={course}
                    index={i}
                    onClick={() => goToCourse(course.id)}
                    className="min-w-0 max-w-none"
                    isEnrolled={enrollments.some((e: any) => e.course_id === course.id)}
                  />
                ))}
              </div>
              {shouldPaginate && visibleCourses.length > 12 && (
                <div className="flex justify-center pt-2">
                  <Button variant="outline" size="lg" className="rounded-xl px-6 font-semibold bg-card" onClick={() => setShowAll(true)}>
                    Show all {visibleCourses.length} paths <ArrowRight className="ml-2 w-4 h-4" />
                  </Button>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Only show ranked lists when catalog is large enough that columns don't duplicate the grid above */}
      {!isFiltering && allCourses.length >= 10 && (
        <section className="space-y-4">
          <h2 className="font-display text-section-title font-bold">
            {layout?.sections?.newAndPopular?.title || 'Popular and new'}
          </h2>
          <TrendingLists
            columns={
              layout?.sections?.newAndPopular?.columns?.length
                ? layout.sections.newAndPopular.columns
                : [
                    { id: 'popular', title: 'Most popular' },
                    { id: 'new', title: 'Recently added' },
                    { id: 'advanced', title: 'Level up' },
                  ]
            }
            courses={allCourses}
            onCourseClick={goToCourse}
            enrollments={enrollments}
          />
        </section>
      )}

      {/* CMS-managed careers */}
      {careers.length > 0 && layout?.sections?.careers?.active !== false && (
        <CareerExplorer
          title={layout?.sections?.careers?.title || 'Explore careers'}
          careers={careers}
          onCareerClick={(c) => {
            setQuery(c.title.split(' ')[0]);
            setShowAll(true);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onExploreAllClick={() => {
            setShowAll(true);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
        />
      )}

      {morePaths.length > 0 && <AIRecommendations recommendations={morePaths} />}

      {/* AI coach CTA */}
      <section className="rounded-2xl border border-primary/20 bg-card p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-base sm:text-lg font-bold text-foreground">Not sure where to start?</h2>
          <p className="text-sm text-muted-foreground mt-0.5 max-w-lg">
            Your AI coach reviews your progress and recommends the next path, chapter and practice set.
          </p>
        </div>
        <Button
          className="bg-primary hover:bg-primary/90 text-primary-foreground font-semibold shrink-0"
          onClick={() => navigate('/ai-coach')}
        >
          Get recommendations <ArrowRight className="ml-2 w-4 h-4" />
        </Button>
      </section>
    </div>
  );
}
