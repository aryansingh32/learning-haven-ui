import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BookMarked,
  Check,
  Copy,
  ExternalLink,
  Loader2,
  Lock,
  NotebookPen,
  Save,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { routesService } from '../api/routes.service';
import { fetchChapterNotes, saveChapterNotes } from '@/data/notebook';
import { useNoteDraft } from '@/hooks/useNoteDraft';
import { useAuth } from '@/context/AuthContext';
import { useCheckout } from '@/features/checkout/CheckoutProvider';
import { usePageCms } from '@/hooks/usePageCms';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';

interface FolioDrawerProps {
  open: boolean;
  onClose: () => void;
  initialTab?: 'cards' | 'notes';
  chapterId?: string;
  chapterTitle?: string;
  courseId?: string;
}

/**
 * Unified Forge Folio drawer combining earned engineering Pattern Cards
 * (formerly Spellbook) with per-chapter Markdown Notes & highlights (formerly Notebook).
 * Free for all learners unless switched to Pro in Admin settings.
 */
export function FolioDrawer({
  open,
  onClose,
  initialTab = 'cards',
  chapterId,
  chapterTitle,
  courseId,
}: FolioDrawerProps) {
  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();
  const checkout = useCheckout();
  const { content: chapterCms } = usePageCms('chapter_experience', {
    folioLabel: 'Forge Folio',
    folioProBannerTitle: 'Forge Folio is set to Pro',
    folioProBannerBody:
      'Your platform administrator enabled Pro-only access for Pattern Cards, Chapter Notes, Highlights, and PDF export.',
  });
  const qc = useQueryClient();

  const [tab, setTab] = useState<'cards' | 'notes'>(initialTab);
  const [search, setSearch] = useState('');
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
    }
  }, [open, initialTab]);

  const folioQuery = useQuery({
    queryKey: ['forge-folio', search.trim(), isAuthenticated],
    queryFn: () => routesService.getFolio(search.trim() || undefined),
    enabled: open,
    staleTime: 20_000,
  });

  const access = folioQuery.data?.access;
  const isPremiumLocked = Boolean(access?.mode === 'premium' && !access?.allowed);
  const cards = folioQuery.data?.cards || [];
  const courses = folioQuery.data?.courses || [];
  const unlockedCount = cards.filter((c) => c.unlocked).length;

  const notesQuery = useQuery({
    queryKey: ['chapter-notes', chapterId],
    queryFn: () => fetchChapterNotes(chapterId!),
    enabled: open && Boolean(chapterId) && isAuthenticated && !isPremiumLocked,
  });

  const {
    text: noteContent,
    ready: noteReady,
    setText: setNoteContent,
    markSaved: markNoteSaved,
  } = useNoteDraft(chapterId, notesQuery.data ? notesQuery.data.content || '' : undefined);

  const saveNotesMut = useMutation({
    mutationFn: (text: string) => saveChapterNotes(chapterId!, text),
    onSuccess: (_result, text) => {
      markNoteSaved(chapterId!, text);
      toast.success('Saved to Forge Folio');
      void qc.invalidateQueries({ queryKey: ['chapter-notes', chapterId] });
      if (courseId) void qc.invalidateQueries({ queryKey: ['notebook', courseId] });
      void qc.invalidateQueries({ queryKey: ['forge-folio'] });
    },
    onError: (err: any) => toast.error(err?.message || 'Could not save notes. Try again.'),
  });

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    else if (!open && el.open) el.close();
  }, [open]);

  const handleCopySnippet = async (slug: string, code: string) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(code);
        setCopiedSlug(slug);
        setTimeout(() => setCopiedSlug(null), 1500);
      }
    } catch {
      /* ignore clipboard refusal on non-HTTPS */
    }
  };

  const handleOpenFullFolio = (targetCourseId?: string) => {
    onClose();
    const id = targetCourseId || courseId;
    navigate(id ? `/course/${id}/folio` : '/folio');
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="folio-drawer-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
      className="ml-auto mr-0 my-0 h-dvh max-h-dvh w-[min(100vw,500px)] border-l border-border bg-card p-0 text-foreground shadow-card-hover backdrop:bg-foreground/25 overscroll-contain open:flex open:flex-col"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-learn/20 text-reward-text">
            <BookMarked className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 id="folio-drawer-title" className="font-display text-lg font-bold text-foreground">
                {chapterCms.folioLabel}
              </h2>
              {access && (
                <span
                  className={cn(
                    'rounded-full px-2 py-0.5 text-xs font-semibold',
                    access.mode === 'free'
                      ? 'bg-success/15 text-success-text'
                      : 'bg-learn/20 text-reward-text'
                  )}
                >
                  {access.mode === 'free' ? 'Free access' : 'Pro'}
                </span>
              )}
            </div>
            <p className="text-[13px] text-muted-foreground tabular-nums truncate">
              {unlockedCount} of {cards.length} pattern cards unlocked · notes &amp; highlights
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => handleOpenFullFolio()}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-border px-3 text-[13px] font-semibold text-foreground hover:bg-secondary transition-colors"
          >
            Full Folio
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Forge Folio"
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-muted-foreground hover:bg-secondary hover:text-foreground"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Unified Tabs: Pattern Cards + Chapter Notes */}
      <div
        role="tablist"
        aria-label="Forge Folio sections"
        className="grid grid-cols-2 border-b border-border bg-background/60 px-4"
      >
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'cards'}
          onClick={() => setTab('cards')}
          className={cn(
            'relative inline-flex min-h-11 items-center justify-center gap-2 text-sm font-semibold transition-colors',
            tab === 'cards'
              ? 'text-primary after:absolute after:inset-x-2 after:bottom-0 after:border-b-[3px] after:border-primary'
              : 'text-muted-foreground hover:text-foreground'
          )}
        >
          <BookMarked className="h-4 w-4" aria-hidden="true" />
          Pattern Cards
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'notes'}
          onClick={() => setTab('notes')}
          className={cn(
            'relative inline-flex min-h-11 items-center justify-center gap-2 text-sm font-semibold transition-colors',
            tab === 'notes'
              ? 'text-primary after:absolute after:inset-x-2 after:bottom-0 after:border-b-[3px] after:border-primary'
              : 'text-muted-foreground hover:text-foreground'
          )}
        >
          <NotebookPen className="h-4 w-4" aria-hidden="true" />
          {chapterId ? 'Chapter Notes' : 'Course Notes'}
        </button>
      </div>

      {/* Admin-configured Premium gate */}
      {isPremiumLocked ? (
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-4">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-learn/15 text-reward-text">
            <Sparkles className="h-6 w-6" aria-hidden="true" />
          </span>
          <div className="space-y-1.5 max-w-sm">
            <h3 className="font-display text-lg font-bold text-foreground">{chapterCms.folioProBannerTitle}</h3>
            <p className="text-sm text-muted-foreground leading-relaxed">
              {chapterCms.folioProBannerBody}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              onClose();
              checkout.open({ reason: 'Unlock Forge Folio pattern cards, notes, and PDF export with Pro.' });
            }}
            className="inline-flex min-h-11 items-center gap-2 rounded-full bg-ink px-5 text-sm font-semibold text-ink-foreground hover:opacity-90 transition-opacity"
          >
            Upgrade to unlock Folio
          </button>
        </div>
      ) : tab === 'cards' ? (
        <>
          <div className="border-b border-border px-5 py-3">
            <label className="relative flex items-center">
              <Search className="pointer-events-none absolute left-3 h-4 w-4 text-muted-foreground" aria-hidden="true" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter unlocked patterns (idempotency, cursor, pg)…"
                className="min-h-11 w-full rounded-lg border border-input bg-background pl-9 pr-3 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </label>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-border px-5 py-2">
            {folioQuery.isLoading ? (
              <p className="py-8 text-center text-sm text-muted-foreground">Loading reference notes…</p>
            ) : cards.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">No reference cards match this search.</p>
            ) : (
              cards.map((card) => (
                <article key={card.id || card.slug} className="py-4 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-base font-semibold text-foreground">{card.title}</h3>
                      {card.topic_tag && (
                        <p className="text-xs text-muted-foreground">{card.topic_tag}</p>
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
              ))
            )}
          </div>
        </>
      ) : (
        <div className="flex-1 flex flex-col overflow-y-auto p-5 space-y-4">
          {!isAuthenticated ? (
            <div className="rounded-xl border border-border bg-secondary/40 p-5 text-center space-y-3 my-auto">
              <p className="text-sm font-semibold text-foreground">Sign in to save personal chapter notes</p>
              <p className="text-sm text-muted-foreground">
                Pattern cards and Chapter 1 challenges work right away. Sign in to write Markdown notes, save highlights, and export your course Folio.
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  navigate('/signin');
                }}
                className="inline-flex min-h-11 items-center rounded-full bg-ink px-5 text-sm font-semibold text-ink-foreground"
              >
                Sign in
              </button>
            </div>
          ) : chapterId ? (
            <>
              <div className="space-y-1">
                <h3 className="text-base font-semibold text-foreground">
                  Notes · {chapterTitle || 'Current Chapter'}
                </h3>
                <p className="text-[13px] text-muted-foreground">
                  Markdown is saved into your unified Forge Folio alongside earned pattern cards and highlights.
                </p>
              </div>
              {notesQuery.isLoading ? (
                <div className="flex items-center justify-center py-12">
                  <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-hidden="true" />
                </div>
              ) : (
                <>
                  {!noteReady && notesQuery.isError && (
                    <p role="alert" className="text-sm text-destructive">
                      Your saved note could not be loaded, so editing is off.{' '}
                      <button type="button" className="font-semibold underline" onClick={() => void notesQuery.refetch()}>
                        Retry
                      </button>
                    </p>
                  )}
                  <Textarea
                    disabled={!noteReady}
                    aria-label="Chapter study notes"
                    value={noteContent}
                    onChange={(e) => setNoteContent(e.target.value)}
                    placeholder="Write takeaways, SQL constraints, HTTP status caveats, or bug post-mortems..."
                    className="min-h-[300px] flex-1 resize-y text-sm leading-relaxed"
                  />
                  <div className="flex items-center justify-between gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => handleOpenFullFolio()}
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-border px-4 text-sm font-semibold text-foreground hover:bg-secondary transition-colors"
                    >
                      Open Course Folio
                    </button>
                    <button
                      type="button"
                      disabled={!noteReady || saveNotesMut.isPending}
                      onClick={() => saveNotesMut.mutate(noteContent)}
                      className="inline-flex min-h-11 items-center gap-2 rounded-full bg-ink px-5 text-sm font-semibold text-ink-foreground hover:opacity-90 disabled:opacity-60 transition-opacity"
                    >
                      {saveNotesMut.isPending ? (
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <Save className="h-4 w-4" aria-hidden="true" />
                      )}
                      Save Notes
                    </button>
                  </div>
                </>
              )}
            </>
          ) : (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">
                Pick a course to read or edit your saved chapter notes, highlights, and quiz reviews:
              </p>
              {courses.length === 0 ? (
                <p className="py-6 text-sm text-muted-foreground">No courses loaded yet.</p>
              ) : (
                <ul className="divide-y divide-border rounded-xl border border-border">
                  {courses.map((c) => (
                    <li key={c.id} className="flex items-center justify-between gap-3 px-4 py-3">
                      <div className="min-w-0">
                        <p className="font-semibold text-sm text-foreground truncate">{c.title}</p>
                        <p className="text-xs text-muted-foreground tabular-nums">
                          {c.notes_count} chapter notes · {c.completed_chapters}/{c.total_chapters} chapters done
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleOpenFullFolio(c.id)}
                        className="shrink-0 inline-flex min-h-10 items-center rounded-full border border-border px-3.5 text-[13px] font-semibold text-primary hover:bg-secondary"
                      >
                        Open
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}
    </dialog>
  );
}

export { FolioDrawer as SpellbookDrawer };
