import { useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { FADE_UP_PROPS, MOTION_DURATION, MOTION_EASE } from '@/lib/motion';
import { buildHavenService } from '@/features/build-haven/api/build-haven.service';
import {
  BuildChallengeCard,
  type BuildChallengeCardData,
  type BuildLayoutMode,
} from '@/features/build-haven/components/BuildChallengeCard';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { AlertTriangle, Hammer, LayoutGrid, List, Rows3, Search } from 'lucide-react';
import { PageHeader, EmptyState } from '@/components/shared';
import { usePageCms } from '@/hooks/usePageCms';
import { useCalmEntrance } from '@/lib/gsap';
import { cn } from '@/lib/utils';

const DIFFICULTIES = ['', 'beginner', 'intermediate', 'advanced'] as const;
const LANGUAGES = ['', 'python', 'javascript', 'java', 'go', 'rust', 'c', 'cpp'] as const;
const LAYOUT_KEY = 'forge_build_layout';

const LAYOUT_OPTIONS: { id: BuildLayoutMode; label: string; icon: typeof LayoutGrid }[] = [
  { id: 'grid', label: 'Grid', icon: LayoutGrid },
  { id: 'list', label: 'List', icon: List },
  { id: 'showcase', label: 'Showcase', icon: Rows3 },
];

function readSavedLayout(): BuildLayoutMode {
  try {
    const raw = localStorage.getItem(LAYOUT_KEY);
    if (raw === 'grid' || raw === 'list' || raw === 'showcase') return raw;
  } catch {
    /* ignore storage failures */
  }
  return 'grid';
}

export default function ProjectsPage() {
  const [query, setQuery] = useState('');
  const [difficulty, setDifficulty] = useState('');
  const [language, setLanguage] = useState('');
  const [layout, setLayout] = useState<BuildLayoutMode>(readSavedLayout);
  const { content: buildCms } = usePageCms('build_challenges', {
    pageTitle: 'Build challenges',
    pageDescription: 'Build real projects step by step with multi-language starters, stage checks, and live test logs.',
    searchPlaceholder: 'Search projects (Calculator CLI, Habit Tracker)',
    languages: [...LANGUAGES.filter(Boolean)],
    difficulties: [...DIFFICULTIES.filter(Boolean)],
  });
  const difficulties = ['', ...(Array.isArray(buildCms.difficulties) && buildCms.difficulties.length > 0 ? buildCms.difficulties : DIFFICULTIES.filter(Boolean))];
  const languages = ['', ...(Array.isArray(buildCms.languages) && buildCms.languages.length > 0 ? buildCms.languages : LANGUAGES.filter(Boolean))];
  const pageRef = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  useCalmEntrance(pageRef, { y: 4, duration: 0.18, stagger: 0.02 });

  const chooseLayout = (next: BuildLayoutMode) => {
    setLayout(next);
    try {
      localStorage.setItem(LAYOUT_KEY, next);
    } catch {
      /* ignore */
    }
  };

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['build-catalog', difficulty, language],
    queryFn: () =>
      buildHavenService.listChallenges({
        status: 'live',
        ...(difficulty ? { difficulty } : {}),
        ...(language ? { language } : {}),
      }),
  });

  const challenges = useMemo(() => {
    const list = data?.challenges || [];
    const q = query.toLowerCase().trim();
    if (!q) return list;
    return list.filter((item: { title: string; description?: string; short_tagline?: string }) =>
      `${item.title} ${item.description || ''} ${item.short_tagline || ''}`.toLowerCase().includes(q)
    );
  }, [data?.challenges, query]);

  const hasFilters = Boolean(difficulty || language || query);

  return (
    <div ref={pageRef} className="mx-auto w-full max-w-[1600px] space-y-6 pb-12 md:pb-10">
      <div data-app-enter>
        <PageHeader
          tone="build"
          icon={<Hammer className="h-5 w-5 text-build dark:text-career" aria-hidden="true" />}
          title={buildCms.pageTitle}
          description={buildCms.pageDescription}
        />
      </div>

      {/* Sticky Filters + persisted Layout Switcher (Grid | List | Showcase) */}
      <div className="forge-sticky-bar forge-sticky-surface z-20 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between border-b border-border py-3 -mx-4 px-4 sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center flex-1 min-w-0">
          <div className="relative max-w-md flex-1 min-w-0">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" aria-hidden="true" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search build challenges"
              placeholder={buildCms.searchPlaceholder}
              className="min-h-11 rounded-full pl-10 text-sm"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Select value={difficulty || 'all'} onValueChange={(v) => setDifficulty(v === 'all' ? '' : v)}>
              <SelectTrigger aria-label="Filter by difficulty" className="min-h-11 w-[144px] rounded-full">
                <SelectValue placeholder="Difficulty" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All levels</SelectItem>
                {difficulties.filter(Boolean).map((d) => (
                  <SelectItem key={d} value={d} className="capitalize">
                    {d}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={language || 'all'} onValueChange={(v) => setLanguage(v === 'all' ? '' : v)}>
              <SelectTrigger aria-label="Filter by language" className="min-h-11 w-[152px] rounded-full">
                <SelectValue placeholder="Language" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All languages</SelectItem>
                {languages.filter(Boolean).map((lang) => (
                  <SelectItem key={lang} value={lang} className="capitalize">
                    {lang}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {hasFilters && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setDifficulty('');
                  setLanguage('');
                }}
                className="forge-press inline-flex min-h-11 items-center px-3 text-sm font-semibold text-primary hover:underline underline-offset-4"
              >
                Clear filters
              </button>
            )}
          </div>
        </div>

        <div
          role="radiogroup"
          aria-label="Choose layout"
          className="inline-flex items-center gap-0.5 rounded-full border border-border bg-card p-1 self-start lg:self-auto shrink-0"
        >
          {LAYOUT_OPTIONS.map(({ id, label, icon: Icon }) => {
            const active = layout === id;
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={active}
                aria-label={`${label} layout`}
                onClick={() => chooseLayout(id)}
                className={cn(
                  'forge-press relative inline-flex min-h-10 items-center justify-center gap-1.5 rounded-full px-3.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  active ? 'bg-ink text-ink-foreground' : 'text-muted-foreground hover:text-foreground'
                )}
              >
                <Icon className="relative z-10 h-4 w-4" aria-hidden="true" />
                <span className="relative z-10 hidden sm:inline">{label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {isLoading ? (
        <div
          className={cn(
            layout === 'grid' ? 'grid gap-5 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3' : 'space-y-4'
          )}
          aria-busy="true"
        >
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className={layout === 'list' ? 'h-24 rounded-2xl' : 'h-[280px] rounded-2xl'} />
          ))}
        </div>
      ) : isError ? (
        <motion.div
          role="alert"
          initial={reduce ? false : FADE_UP_PROPS.initial}
          animate={FADE_UP_PROPS.animate}
          transition={FADE_UP_PROPS.transition}
          className="border-y border-border py-8 flex flex-wrap items-center justify-between gap-4"
        >
          <div className="flex items-center gap-3">
            <AlertTriangle className="h-5 w-5 text-error shrink-0" aria-hidden="true" />
            <p className="text-base text-foreground">Could not load build challenges right now.</p>
          </div>
          <button
            type="button"
            onClick={() => void refetch()}
            className="forge-press inline-flex min-h-11 items-center rounded-full border border-border px-5 text-sm font-semibold text-foreground hover:bg-secondary"
          >
            Retry
          </button>
        </motion.div>
      ) : challenges.length === 0 ? (
        <motion.div
          initial={reduce ? false : FADE_UP_PROPS.initial}
          animate={FADE_UP_PROPS.animate}
          transition={FADE_UP_PROPS.transition}
        >
          <EmptyState
            icon={<Hammer className="h-5 w-5" aria-hidden="true" />}
            title={hasFilters ? 'No matching build challenges' : 'No build challenges available right now'}
            description={
              hasFilters
                ? 'Try clearing your search or choosing another language or level.'
                : 'New projects appear here when published. Start with a guided course in the meantime.'
            }
            actionLabel={hasFilters ? 'Clear filters' : 'Browse courses'}
            onAction={hasFilters ? () => { setQuery(''); setDifficulty(''); setLanguage(''); } : undefined}
            actionTo={hasFilters ? undefined : '/courses'}
          />
        </motion.div>
      ) : (
        <AnimatePresence mode="wait" initial={false}>
          {layout === 'grid' && (
            <motion.div
              key="layout-grid"
              initial={reduce ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0, transition: { duration: MOTION_DURATION.ui, ease: MOTION_EASE.out } }}
              exit={reduce ? undefined : { opacity: 0, y: -4, transition: { duration: MOTION_DURATION.micro, ease: MOTION_EASE.out } }}
              className="grid gap-5 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4"
            >
              {(challenges as BuildChallengeCardData[]).map((challenge, i) => (
                <BuildChallengeCard key={challenge.id} challenge={challenge} index={i} variant="grid" />
              ))}
            </motion.div>
          )}

          {layout === 'list' && (
            <motion.div
              key="layout-list"
              initial={reduce ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0, transition: { duration: MOTION_DURATION.ui, ease: MOTION_EASE.out } }}
              exit={reduce ? undefined : { opacity: 0, y: -4, transition: { duration: MOTION_DURATION.micro, ease: MOTION_EASE.out } }}
              className="divide-y divide-border"
            >
              {(challenges as BuildChallengeCardData[]).map((challenge, i) => (
                <BuildChallengeCard key={challenge.id} challenge={challenge} index={i} variant="list" />
              ))}
            </motion.div>
          )}

          {layout === 'showcase' && (
            <motion.div
              key="layout-showcase"
              initial={reduce ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0, transition: { duration: MOTION_DURATION.ui, ease: MOTION_EASE.out } }}
              exit={reduce ? undefined : { opacity: 0, y: -4, transition: { duration: MOTION_DURATION.micro, ease: MOTION_EASE.out } }}
              className="space-y-6"
            >
              {(challenges as BuildChallengeCardData[]).map((challenge, i) => (
                <BuildChallengeCard key={challenge.id} challenge={challenge} index={i} variant="showcase" />
              ))}
            </motion.div>
          )}
        </AnimatePresence>
      )}
    </div>
  );
}
