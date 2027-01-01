import { useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { buildRouteOriginState, readNavOrigin } from '@/lib/routeNav';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  ArrowLeft,
  BookMarked,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Highlighter,
  ListChecks,
  Loader2,
  Lock,
  NotebookText,
  Pencil,
  Save,
  Search,
  Sparkles,
  Trash2,
  Trophy,
  X,
  XCircle,
} from 'lucide-react';
import { deleteHighlight } from '@/data/learning';
import { SWATCH } from '@/features/learning/components/DocSection';
import { cn } from '@/lib/utils';
import { Textarea } from '@/components/ui/textarea';
import { fetchCourseNotebook, exportCourseNotebookPdf, saveChapterNotes, type NotebookEntry } from '@/data/notebook';
import { routesService, type SpellbookCard } from '@/features/learning/api/routes.service';
import { PremiumLockBadge } from '@/components/PremiumLockBadge';
import { parseEntitlementError } from '@/lib/entitlementError';
import { useAuth } from '@/context/AuthContext';
import { usePageCms } from '@/hooks/usePageCms';
import { PageHeader } from '@/components/shared';
import { toast } from 'sonner';
import { useCheckout } from '@/features/checkout/CheckoutProvider';

type FolioBookPage =
  | { kind: 'cover' }
  | { kind: 'toc' }
  | { kind: 'patterns'; cards: SpellbookCard[] }
  | { kind: 'mock_test' }
  | { kind: 'chapter'; entry: NotebookEntry };

export default function NotebookPage() {
  const { courseId } = useParams<{ courseId?: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const checkout = useCheckout();
  const navOrigin = readNavOrigin(location.state, location.search);
  const folioBackPath = navOrigin.routeSlug ? `/routes/${encodeURIComponent(navOrigin.routeSlug)}` : navOrigin.fromPath || '/courses';
  const folioBackLabel = navOrigin.routeTitle ? `Back to ${navOrigin.routeTitle}` : navOrigin.fromLabel ? `Back to ${navOrigin.fromLabel}` : 'Back to Learn';
  const qc = useQueryClient();
  const { isAuthenticated } = useAuth();
  const { content: chapterCms } = usePageCms('chapter_experience', {
    folioLabel: 'Forge Folio',
    folioProBannerTitle: 'Forge Folio is set to Pro',
    folioProBannerBody:
      'Your platform administrator enabled Pro-only access for Forge Folio (Pattern Cards, Personal Chapter Notes, Highlights, and PDF export).',
  });

  const [hubTab, setHubTab] = useState<'cards' | 'courses'>('cards');
  const [search, setSearch] = useState('');
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);
  const [pageIndex, setPageIndex] = useState(0);
  const [direction, setDirection] = useState(1);
  const [editingChapterId, setEditingChapterId] = useState<string | null>(null);
  const [editContent, setEditContent] = useState('');

  const folioQuery = useQuery({
    queryKey: ['forge-folio-hub', search.trim(), isAuthenticated],
    queryFn: () => routesService.getFolio(search.trim() || undefined),
    staleTime: 20_000,
  });

  const access = folioQuery.data?.access;
  const isPremiumLocked = Boolean(access?.mode === 'premium' && !access?.allowed);
  const allCards = folioQuery.data?.cards || [];
  const folioCourses = folioQuery.data?.courses || [];

  const { data: notebook, isLoading: notebookLoading } = useQuery({
    queryKey: ['notebook', courseId],
    queryFn: () => fetchCourseNotebook(courseId!),
    enabled: Boolean(courseId) && isAuthenticated && !isPremiumLocked,
  });

  const courseCards = useMemo(() => {
    if (!courseId) return allCards;
    return allCards.filter((c) => !c.course_id || c.course_id === courseId);
  }, [allCards, courseId]);

  const exportMutation = useMutation({
    mutationFn: () => exportCourseNotebookPdf(courseId!),
    onSuccess: (res) => {
      window.open(res.url, '_blank', 'noopener,noreferrer');
      toast.success('Your Forge Folio PDF is ready.');
    },
    onError: (err) => {
      const { denied } = parseEntitlementError(err);
      if (denied) {
        toast.error('Forge Folio is currently a Pro feature.', {
          action: { label: 'Upgrade', onClick: () => checkout.open({ reason: 'Forge Folio is currently restricted to Pro plans.' }) },
        });
      } else {
        toast.error('Could not generate the PDF. Try again.');
      }
    },
  });

  const saveNotesMutation = useMutation({
    mutationFn: ({ chapterId, content }: { chapterId: string; content: string }) => saveChapterNotes(chapterId, content),
    onSuccess: () => {
      toast.success('Forge Folio updated');
      setEditingChapterId(null);
      void qc.invalidateQueries({ queryKey: ['notebook', courseId] });
      void qc.invalidateQueries({ queryKey: ['forge-folio-hub'] });
    },
    onError: () => toast.error('Could not save your edits. Try again.'),
  });

  const removeHighlightMutation = useMutation({
    mutationFn: (id: string) => deleteHighlight(id),
    onSuccess: () => {
      toast.success('Highlight removed');
      void qc.invalidateQueries({ queryKey: ['notebook', courseId] });
      void qc.invalidateQueries({ queryKey: ['highlights'] });
    },
    onError: () => toast.error('Could not remove the highlight. Try again.'),
  });

  const pages: FolioBookPage[] = useMemo(() => {
    if (!notebook) return [];
    return [
      { kind: 'cover' },
      { kind: 'toc' },
      ...(courseCards.length > 0 ? [{ kind: 'patterns' as const, cards: courseCards }] : []),
      ...(notebook.mock_test ? [{ kind: 'mock_test' as const }] : []),
      ...notebook.entries.map((entry) => ({ kind: 'chapter' as const, entry })),
    ];
  }, [notebook, courseCards]);

  const goTo = (index: number) => {
    if (index < 0 || index >= pages.length) return;
    setDirection(index > pageIndex ? 1 : -1);
    setPageIndex(index);
  };

  const handleCopySnippet = async (slug: string, code: string) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(code);
        setCopiedSlug(slug);
        setTimeout(() => setCopiedSlug(null), 1500);
      }
    } catch {
      /* ignore clipboard refusal */
    }
  };

  // Admin switched Forge Folio to Pro-only and learner is not Pro yet
  if (isPremiumLocked) {
    return (
      <div className="mx-auto max-w-2xl space-y-6 py-10">
        <Link
          to={folioBackPath}
          className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-primary hover:underline underline-offset-4"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          {folioBackLabel}
        </Link>
        <div className="rounded-2xl border border-border bg-card p-8 text-center space-y-4">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-learn/15 text-reward-text">
            <Sparkles className="h-6 w-6" aria-hidden="true" />
          </span>
          <h1 className="font-display text-2xl font-bold text-foreground">{chapterCms.folioProBannerTitle}</h1>
          <p className="text-sm text-muted-foreground max-w-md mx-auto leading-relaxed">
            {chapterCms.folioProBannerBody}
          </p>
          <button
            type="button"
            onClick={() => checkout.open({ reason: 'Unlock Forge Folio pattern cards, chapter notes, and PDF exports with Pro.' })}
            className="inline-flex min-h-11 items-center rounded-full bg-ink px-6 text-sm font-semibold text-ink-foreground hover:opacity-90"
          >
            Upgrade to unlock Folio
          </button>
        </div>
      </div>
    );
  }

  // Global /folio hub (no courseId in URL)
  if (!courseId) {
    const unlockedCount = allCards.filter((c) => c.unlocked).length;
    return (
      <div className="mx-auto w-full max-w-[1440px] space-y-6 pb-16">
        <div className="space-y-4">
          <Link
            to={folioBackPath}
            className="forge-press inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-primary hover:underline underline-offset-4"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            {folioBackLabel}
          </Link>

          <div className="flex flex-wrap items-center justify-between gap-4">
            <PageHeader
              tone="learn"
              icon={<BookMarked className="h-5 w-5 text-reward-text" aria-hidden="true" />}
              title={chapterCms.folioLabel}
              description="Earned engineering pattern cards, saved code highlights, and personal chapter notes in one living handbook."
            />
            {access && (
              <span
                className={cn(
                  'rounded-full px-3 py-1 text-[13px] font-semibold',
                  access.mode === 'free'
                    ? 'bg-success/15 text-success-text'
                    : 'bg-learn/20 text-reward-text'
                )}
              >
                {access.mode === 'free' ? 'Free for everyone' : 'Pro unlocked'}
              </span>
            )}
          </div>
        </div>

        <div
          role="tablist"
          aria-label="Forge Folio library views"
          className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3"
        >
          <div className="flex items-center gap-2">
            <button
              type="button"
              role="tab"
              aria-selected={hubTab === 'cards'}
              onClick={() => setHubTab('cards')}
              className={cn(
                'min-h-11 rounded-full px-4 text-sm font-semibold transition-colors',
                hubTab === 'cards' ? 'bg-ink text-ink-foreground' : 'bg-secondary text-muted-foreground hover:text-foreground'
              )}
            >
              Pattern Cards ({unlockedCount}/{allCards.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={hubTab === 'courses'}
              onClick={() => setHubTab('courses')}
              className={cn(
                'min-h-11 rounded-full px-4 text-sm font-semibold transition-colors',
                hubTab === 'courses' ? 'bg-ink text-ink-foreground' : 'bg-secondary text-muted-foreground hover:text-foreground'
              )}
            >
              Course Fieldbooks ({folioCourses.length})
            </button>
          </div>

          {hubTab === 'cards' && (
            <label className="relative flex w-full sm:w-80 items-center">
              <Search className="pointer-events-none absolute left-3 h-4 w-4 text-muted-foreground" aria-hidden="true" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search pattern cards (idempotency, sql)…"
                className="min-h-11 w-full rounded-full border border-input bg-card pl-9 pr-4 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </label>
          )}
        </div>

        {hubTab === 'cards' ? (
          folioQuery.isLoading ? (
            <div className="flex items-center justify-center py-16">
              <Loader2 className="h-6 w-6 animate-spin text-primary" aria-hidden="true" />
            </div>
          ) : allCards.length === 0 ? (
            <p className="py-12 text-center text-sm text-muted-foreground">No pattern cards match that query.</p>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {allCards.map((card) => (
                <article key={card.id || card.slug} className="flex flex-col justify-between rounded-2xl border border-border bg-card p-5 space-y-3">
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h2 className="text-base font-semibold text-foreground">{card.title}</h2>
                        {card.topic_tag && (
                          <p className="text-xs text-muted-foreground mt-0.5">{card.topic_tag}</p>
                        )}
                      </div>
                      {!card.unlocked ? (
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-border bg-secondary px-2.5 py-0.5 text-[13px] font-semibold text-muted-foreground">
                          <Lock className="h-3.5 w-3.5" aria-hidden="true" /> Locked
                        </span>
                      ) : (
                        <span className="inline-flex shrink-0 items-center rounded-full bg-success/15 px-2.5 py-0.5 text-[13px] font-semibold text-success-text">
                          Unlocked
                        </span>
                      )}
                    </div>
                    <p className="text-sm leading-6 text-muted-foreground">{card.summary_md}</p>
                  </div>
                  {card.unlocked && card.code_snippet && (
                    <div className="relative">
                      <pre className="overflow-x-auto rounded-lg border border-border bg-secondary/50 p-3 pr-12 font-mono text-[13px] leading-5 text-foreground">
                        {card.code_snippet}
                      </pre>
                      <button
                        type="button"
                        onClick={() => void handleCopySnippet(card.slug, card.code_snippet!)}
                        aria-label={`Copy ${card.title} snippet`}
                        className="absolute right-2 top-2 inline-flex h-8 w-8 items-center justify-center rounded-md border border-border bg-background/90 text-muted-foreground hover:text-foreground"
                      >
                        {copiedSlug === card.slug ? (
                          <Check className="h-3.5 w-3.5 text-success-text" aria-hidden="true" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  )}
                </article>
              ))}
            </div>
          )
        ) : !isAuthenticated ? (
          <div className="rounded-2xl border border-border bg-card p-8 text-center space-y-3">
            <h2 className="font-display text-lg font-bold text-foreground">Sign in to view your Course Fieldbooks</h2>
            <p className="text-sm text-muted-foreground max-w-md mx-auto">
              Your personal chapter notes, saved highlights, quiz reviews, and downloadable Folio PDFs stay organized per course once you sign in.
            </p>
            <Link
              to="/signin"
              className="inline-flex min-h-11 items-center rounded-full bg-ink px-5 text-sm font-semibold text-ink-foreground"
            >
              Sign in
            </Link>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {folioCourses.map((c) => (
              <Link
                key={c.id}
                to={`/course/${c.slug || c.id}/folio`}
                state={location.state}
                className="group flex flex-col justify-between rounded-2xl border border-border bg-card p-5 hover:border-primary transition-colors"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2 text-[13px] font-semibold text-reward-text">
                    <NotebookText className="h-4 w-4" aria-hidden="true" />
                    <span className="tabular-nums">{c.notes_count} notes saved</span>
                  </div>
                  <h2 className="text-base font-semibold text-foreground group-hover:text-primary transition-colors">
                    {c.title}
                  </h2>
                </div>
                <p className="mt-4 text-[13px] text-muted-foreground tabular-nums">
                  {c.completed_chapters}/{c.total_chapters} chapters completed
                </p>
              </Link>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (notebookLoading || folioQuery.isLoading) {
    return (
      <div className="flex min-h-[50vh] flex-col items-center justify-center gap-2" role="status">
        <h1 className="sr-only">Loading Forge Folio</h1>
        <Loader2 className="h-8 w-8 animate-spin text-reward-text" aria-hidden="true" />
        <p className="text-sm text-muted-foreground">Loading Forge Folio…</p>
      </div>
    );
  }

  if (!notebook) {
    return (
      <div className="max-w-3xl mx-auto rounded-2xl border border-border/75 bg-card p-8 text-center space-y-3">
        <p className="text-lg font-semibold">Course Folio not found</p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => navigate('/folio')}
            className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border px-4 text-sm font-semibold text-foreground hover:bg-secondary"
          >
            <BookMarked className="h-4 w-4" aria-hidden="true" /> All Pattern Cards
          </button>
          <button
            type="button"
            onClick={() => navigate(folioBackPath)}
            className="inline-flex min-h-11 items-center gap-2 rounded-full bg-ink px-4 text-sm font-semibold text-ink-foreground"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" /> {folioBackLabel}
          </button>
        </div>
      </div>
    );
  }

  const page = pages[pageIndex];

  const variants = {
    enter: (dir: number) => ({ rotateY: dir > 0 ? 90 : -90, opacity: 0 }),
    center: { rotateY: 0, opacity: 1 },
    exit: (dir: number) => ({ rotateY: dir > 0 ? -90 : 90, opacity: 0 }),
  };

  return (
    <div className="max-w-4xl mx-auto space-y-5 pb-20 lg:pb-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-4">
          <button
            type="button"
            onClick={() =>
              navigate(courseId ? `/course/${courseId}/chapters` : folioBackPath, {
                state: navOrigin.routeSlug ? buildRouteOriginState(navOrigin.routeSlug, navOrigin.routeTitle) : undefined,
              })
            }
            className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-muted-foreground hover:text-foreground transition-colors"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to course
          </button>
          <Link
            to="/folio"
            state={location.state}
            className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-primary hover:underline underline-offset-4"
          >
            <BookMarked className="h-4 w-4" aria-hidden="true" /> All Forge Folio
          </Link>
        </div>

        <button
          type="button"
          onClick={() => exportMutation.mutate()}
          disabled={exportMutation.isPending || !notebook.has_content}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-reward hover:bg-reward/90 disabled:opacity-50 disabled:cursor-not-allowed text-reward-foreground px-4 py-2 text-sm font-bold transition-colors"
          title={!notebook.has_content ? 'Add some notes first' : undefined}
        >
          {exportMutation.isPending ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <Download className="h-4 w-4" aria-hidden="true" />
          )}
          Download PDF
          {access?.mode === 'premium' && <PremiumLockBadge className="ml-1" />}
        </button>
      </div>

      <div className="text-center space-y-1">
        <div className="flex items-center justify-center gap-2">
          <span className="text-xs font-semibold text-reward-text">Forge Folio</span>
          {access?.mode === 'free' && (
            <span className="rounded-full bg-success/15 px-2 py-0.5 text-xs font-semibold text-success-text">
              Free access
            </span>
          )}
        </div>
        <h1 className="font-display text-2xl font-bold text-foreground">{notebook.course.title}</h1>
      </div>

      {/* Book viewport */}
      <div className="relative mx-auto w-full max-w-2xl" style={{ perspective: 1800 }}>
        <div className="relative min-h-[480px] sm:min-h-[560px] rounded-2xl shadow-[var(--shadow-card-hover)] border border-[#e8e0d0] overflow-hidden">
          <AnimatePresence mode="wait" custom={direction} initial={false}>
            <motion.div
              key={pageIndex}
              custom={direction}
              variants={variants}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ duration: 0.38, ease: 'easeInOut' }}
              style={{ transformStyle: 'preserve-3d', backfaceVisibility: 'hidden' }}
              className="absolute inset-0 bg-[#fdfbf5] text-[#2a2419] [--reward-text:24_95%_38%] p-4 pb-10 sm:p-10 sm:pb-12 overflow-y-auto overflow-x-hidden"
            >
              {page?.kind === 'cover' && (
                <div className="h-full flex flex-col items-center justify-center text-center gap-4">
                  <BookMarked className="h-12 w-12 text-reward-text" aria-hidden="true" />
                  <h2 className="font-display text-2xl sm:text-3xl font-bold">{notebook.course.title}</h2>
                  <p className="text-sm text-[#6b5f45]">{notebook.learner_name}</p>
                  <p className="text-xs text-[#6b5f45] tabular-nums">
                    {notebook.completed_chapters}/{notebook.total_chapters} chapters completed · {courseCards.filter((c) => c.unlocked).length} pattern cards unlocked
                  </p>
                  <p className="text-xs uppercase tracking-[0.2em] text-[#6b5f45] mt-6">
                    Forge Folio
                  </p>
                </div>
              )}

              {page?.kind === 'toc' && (
                <div className="space-y-4">
                  <h3 className="font-display text-xl font-bold flex items-center gap-2">
                    <ListChecks className="h-5 w-5 text-reward-text" aria-hidden="true" /> Table of Contents
                  </h3>
                  <div className="space-y-1.5">
                    {courseCards.length > 0 && (
                      <button
                        type="button"
                        onClick={() => goTo(pages.findIndex((p) => p.kind === 'patterns'))}
                        className="w-full flex items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm font-bold hover:bg-[#f0ead9] transition-colors"
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <BookMarked className="h-3.5 w-3.5 text-reward-text shrink-0" aria-hidden="true" />
                          <span className="truncate">Earned Pattern Cards</span>
                        </span>
                        <span className="text-xs font-bold text-reward-text shrink-0 tabular-nums">
                          {courseCards.filter((c) => c.unlocked).length}/{courseCards.length}
                        </span>
                      </button>
                    )}
                    {notebook.mock_test && (
                      <button
                        type="button"
                        onClick={() => goTo(pages.findIndex((p) => p.kind === 'mock_test'))}
                        className="w-full flex items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm font-bold hover:bg-[#f0ead9] transition-colors"
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <Trophy className="h-3.5 w-3.5 text-reward-text shrink-0" aria-hidden="true" />
                          <span className="truncate">Mock Test Results</span>
                        </span>
                        <span className="text-xs font-bold text-reward-text shrink-0 tabular-nums">{notebook.mock_test.score_percent}%</span>
                      </button>
                    )}
                    {notebook.entries.map((entry) => (
                      <button
                        key={entry.chapter_id}
                        type="button"
                        onClick={() => goTo(pages.findIndex((p) => p.kind === 'chapter' && p.entry.chapter_id === entry.chapter_id))}
                        className="w-full flex items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm hover:bg-[#f0ead9] transition-colors"
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          {entry.status === 'COMPLETED' && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700 shrink-0" aria-hidden="true" />}
                          <span className="truncate">Chapter {entry.chapter_number}: {entry.title}</span>
                        </span>
                        {entry.quiz_score !== null && (
                          <span className="text-xs font-bold text-reward-text shrink-0 tabular-nums">{entry.quiz_score}%</span>
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {page?.kind === 'patterns' && (
                <div className="space-y-4">
                  <h3 className="font-display text-xl font-bold flex items-center gap-2">
                    <BookMarked className="h-5 w-5 text-reward-text" aria-hidden="true" /> Earned Pattern Cards
                  </h3>
                  <div className="space-y-3">
                    {page.cards.map((card) => (
                      <div key={card.slug} className="rounded-xl border border-[#e3d9c5] bg-white/60 p-3.5 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-sm text-[#2a2419]">{card.title}</span>
                          <span className={cn('text-xs font-bold', card.unlocked ? 'text-emerald-700' : 'text-[#6b5f45]')}>
                            {card.unlocked ? 'Unlocked' : 'Locked'}
                          </span>
                        </div>
                        <p className="text-xs leading-relaxed text-[#5b5138]">{card.summary_md}</p>
                        {card.unlocked && card.code_snippet && (
                          <pre className="overflow-x-auto rounded-lg bg-[#f3ede0] p-2.5 font-mono text-xs text-[#2a2419]">
                            {card.code_snippet}
                          </pre>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {page?.kind === 'mock_test' && notebook.mock_test && (
                <div className="space-y-4">
                  <h3 className="font-display text-xl font-bold flex items-center gap-2">
                    <Trophy className="h-5 w-5 text-reward-text" aria-hidden="true" /> Mock Test Results
                  </h3>
                  <div className="rounded-xl bg-reward/10 border border-reward/25 p-4 text-center">
                    <p className="font-display text-3xl font-bold text-reward-text tabular-nums">{notebook.mock_test.score_percent}%</p>
                    <p className="text-xs text-[#5b5138] mt-1 tabular-nums">
                      {notebook.mock_test.correct_count} / {notebook.mock_test.total_questions} correct
                    </p>
                  </div>
                  <div className="space-y-3">
                    {notebook.mock_test.answers.map((qa, qi) => (
                      <div
                        key={qi}
                        className={cn(
                          'rounded-lg border p-3',
                          qa.is_correct ? 'border-emerald-600/35 bg-emerald-500/5' : 'border-red-500/35 bg-red-500/5'
                        )}
                      >
                        <div className="flex items-start gap-2">
                          {qa.is_correct ? (
                            <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
                          ) : (
                            <XCircle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
                          )}
                          <p className="text-sm font-semibold leading-relaxed min-w-0 break-words">{qi + 1}. {qa.question}</p>
                        </div>
                        {qa.chapter_title && <p className="text-xs pl-6 text-[#6b5f45] uppercase tracking-wide">{qa.chapter_title}</p>}
                        <p className="text-xs mt-1.5 pl-6 text-[#5b5138] break-words">
                          Your answer: <span className={cn('font-semibold', qa.is_correct ? 'text-emerald-700' : 'text-red-700 line-through decoration-red-400')}>{qa.selected_text || '(skipped)'}</span>
                        </p>
                        {!qa.is_correct && qa.correct_option && (
                          <p className="text-xs pl-6 text-emerald-700 font-semibold break-words">Correct answer: {qa.correct_option}</p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {page?.kind === 'chapter' && (
                <div className="space-y-5 min-w-0">
                  <div>
                    <p className="text-xs uppercase tracking-[0.16em] text-[#6b5f45] font-bold">
                      Chapter {page.entry.chapter_number}
                    </p>
                    <h3 className="font-display text-2xl font-bold break-words">{page.entry.title}</h3>
                    {page.entry.quiz_score !== null && (
                      <span className="inline-flex items-center gap-1 mt-2 text-xs font-bold text-reward-text bg-reward/10 px-2.5 py-1 rounded-full tabular-nums">
                        Quiz score: {page.entry.quiz_score}%
                      </span>
                    )}
                  </div>

                  {page.entry.doc_summary ? (
                    <div>
                      <p className="text-xs font-bold uppercase tracking-widest text-[#6b5f45] mb-2">
                        Chapter Summary
                      </p>
                      <p className="text-sm leading-relaxed text-[#3a3222] break-words">{page.entry.doc_summary}</p>
                    </div>
                  ) : null}

                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <p className="text-xs font-bold uppercase tracking-widest text-[#6b5f45]">My Notes</p>
                      {editingChapterId === page.entry.chapter_id ? (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => saveNotesMutation.mutate({ chapterId: page.entry.chapter_id, content: editContent })}
                            disabled={saveNotesMutation.isPending}
                            className="inline-flex min-h-8 items-center gap-1 text-xs font-bold text-emerald-700 hover:text-emerald-800"
                          >
                            {saveNotesMutation.isPending ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" /> : <Save className="h-3 w-3" aria-hidden="true" />} Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingChapterId(null)}
                            className="inline-flex min-h-8 items-center gap-1 text-xs font-bold text-[#6b5f45] hover:text-[#3a3222]"
                          >
                            <X className="h-3 w-3" aria-hidden="true" /> Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingChapterId(page.entry.chapter_id);
                            setEditContent(page.entry.notes);
                          }}
                          className="inline-flex min-h-8 items-center gap-1 text-xs font-bold text-reward-text hover:opacity-80"
                        >
                          <Pencil className="h-3 w-3" aria-hidden="true" /> Edit
                        </button>
                      )}
                    </div>

                    {editingChapterId === page.entry.chapter_id ? (
                      <Textarea
                        value={editContent}
                        onChange={(e) => setEditContent(e.target.value)}
                        className="min-h-[160px] text-sm bg-white/70 text-[#2a2419]"
                        placeholder="Write your notes for this chapter..."
                      />
                    ) : page.entry.notes ? (
                      <div className="prose prose-sm max-w-none text-[#2a2419] break-words overflow-x-auto">
                        <ReactMarkdown remarkPlugins={[remarkGfm]}>{page.entry.notes}</ReactMarkdown>
                      </div>
                    ) : (
                      <p className="text-xs text-[#6b5f45] italic">No notes yet. Click Edit to add some.</p>
                    )}
                  </div>

                  {page.entry.highlights?.length ? (
                    <div data-testid="notebook-highlights">
                      <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-[#6b5f45] mb-2">
                        <Highlighter className="h-3 w-3" aria-hidden="true" /> Highlights
                      </p>
                      <ul className="space-y-1.5">
                        {page.entry.highlights.map((h) => (
                          <li key={h.id} className="flex items-start gap-2">
                            <span className={cn('mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full', SWATCH[h.color])} aria-hidden="true" />
                            <span className="flex-1 min-w-0 break-words text-sm text-[#2a2419]">{h.text}</span>
                            <button
                              type="button"
                              onClick={() => removeHighlightMutation.mutate(h.id)}
                              disabled={removeHighlightMutation.isPending}
                              aria-label={`Remove highlight: ${h.text.slice(0, 60)}`}
                              className="shrink-0 inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#6b5f45] hover:text-red-700 hover:bg-red-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  {page.entry.quiz_answers?.length ? (
                    <div>
                      <p className="text-xs font-bold uppercase tracking-widest text-[#6b5f45] mb-2">Quiz Review</p>
                      <div className="space-y-3">
                        {page.entry.quiz_answers.map((qa, qi) => (
                          <div
                            key={qi}
                            className={cn(
                              'rounded-lg border p-3',
                              qa.is_correct ? 'border-emerald-600/35 bg-emerald-500/5' : 'border-red-500/35 bg-red-500/5'
                            )}
                          >
                            <div className="flex items-start gap-2">
                              {qa.is_correct ? (
                                <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
                              ) : (
                                <XCircle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
                              )}
                              <p className="text-sm font-semibold leading-relaxed min-w-0 break-words">{qi + 1}. {qa.question}</p>
                            </div>
                            <p className="text-xs mt-1.5 pl-6 text-[#5b5138] break-words">
                              Your answer: <span className={cn('font-semibold', qa.is_correct ? 'text-emerald-700' : 'text-red-700 line-through decoration-red-400')}>{qa.selected_text}</span>
                            </p>
                            {!qa.is_correct && qa.correct_option && (
                              <p className="text-xs pl-6 text-emerald-700 font-semibold break-words">Correct answer: {qa.correct_option}</p>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  {page.entry.task_response ? (
                    <div>
                      <p className="text-xs font-bold uppercase tracking-widest text-[#6b5f45] mb-2">Task Response</p>
                      <p className="text-sm whitespace-pre-wrap leading-relaxed break-words">{page.entry.task_response}</p>
                    </div>
                  ) : null}
                </div>
              )}

              <div className="absolute bottom-3 right-4 text-xs text-[#6b5f45] tabular-nums">{pageIndex + 1} / {pages.length}</div>
            </motion.div>
          </AnimatePresence>
        </div>

        <div className="flex items-center justify-between gap-2 mt-4">
          <button
            type="button"
            onClick={() => goTo(pageIndex - 1)}
            disabled={pageIndex === 0}
            className={cn(
              'shrink-0 inline-flex min-h-10 items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-bold transition-colors',
              pageIndex === 0
                ? 'opacity-40 cursor-not-allowed bg-secondary text-muted-foreground'
                : 'bg-secondary hover:bg-secondary/80 text-foreground'
            )}
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" /> Prev
          </button>
          <span className="min-w-0 truncate px-2 text-center text-xs font-semibold text-muted-foreground">
            {page?.kind === 'chapter'
              ? page.entry.title
              : page?.kind === 'patterns'
                ? 'Earned Pattern Cards'
                : page?.kind === 'toc'
                  ? 'Contents'
                  : page?.kind === 'mock_test'
                    ? 'Mock Test Results'
                    : 'Cover'}
          </span>
          <button
            type="button"
            onClick={() => goTo(pageIndex + 1)}
            disabled={pageIndex === pages.length - 1}
            className={cn(
              'shrink-0 inline-flex min-h-10 items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-bold transition-colors',
              pageIndex === pages.length - 1
                ? 'opacity-40 cursor-not-allowed bg-secondary text-muted-foreground'
                : 'bg-reward hover:bg-reward/90 text-reward-foreground'
            )}
          >
            Next <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
