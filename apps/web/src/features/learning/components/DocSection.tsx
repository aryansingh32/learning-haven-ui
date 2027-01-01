import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { MOTION_DURATION, MOTION_EASE } from '@/lib/motion';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Highlighter, BookPlus, Loader2, Trash2, X, BookOpen, Clock, List, Check, ChevronDown, Copy, Hash,
} from 'lucide-react';
import {
  DocsCallout,
  DocsCodeCard,
  DocsImage,
  DocsMarkdown,
  extractAllDocHeadings,
  extractDocHeadings,
  extractKeyTerms,
  type DocHeading,
} from './DocsMarkdown';
import { ChapterCta } from './ChapterCta';
import { appendChapterNoteHighlight } from '@/data/notebook';
import type { DocAnimationMode, DocBlock, DocConfig } from '@/data/chapters';
import {
  createHighlight, deleteHighlight, fetchChapterHighlights, HIGHLIGHT_COLORS,
  type ChapterHighlight, type HighlightColor, apiErrorMessage,
} from '@/data/learning';
import { anchorFromSelection, containerText, locateHighlight, rangeFromOffsets, type HighlightAnchor } from '@/features/learning/highlightAnchors';
import { parseEntitlementError } from '@/lib/entitlementError';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { useCheckout } from '@/features/checkout/CheckoutProvider';

type DocSectionProps = {
  markdown: string;
  docConfig?: DocConfig;
  docBlocks?: DocBlock[];
  chapterId?: string;
  chapterTitle?: string;
  stepId?: string;
  courseId?: string;
  onMarkDone?: () => void;
  /** Controlled from LearnChapterPage so the desktop "On this page" card can sit above TIMELINE on the left rail. */
  hideDesktopToc?: boolean;
  /** Compact mode when embedded inside the split Challenge IDE workspace */
  embedded?: boolean;
  /** Optional external header slot element so parent split workspaces can dock study tools cleanly above tabs */
  toolbarHostEl?: HTMLElement | null;
  onTocStateChange?: (state: { headings: DocHeading[]; activeHeadingId: string; jumpToHeading: (id: string) => void } | null) => void;
};

type FontScale = 'sm' | 'md' | 'lg';
const FONT_KEY = 'forge_doc_font_scale';
const HL_COLOR_KEY = 'forge_highlight_color';
const HL_AUTO_KEY = 'forge_highlight_autosave';

function readFontScale(): FontScale {
  try {
    const v = localStorage.getItem(FONT_KEY);
    if (v === 'sm' || v === 'md' || v === 'lg') return v;
  } catch {
    /* ignore */
  }
  return 'md';
}

function readHighlightColor(): HighlightColor {
  try {
    const v = localStorage.getItem(HL_COLOR_KEY) as HighlightColor | null;
    if (v && HIGHLIGHT_COLORS.includes(v)) return v;
  } catch {
    /* ignore */
  }
  return 'yellow';
}

function readHighlightAutoSave(): boolean {
  try {
    const v = localStorage.getItem(HL_AUTO_KEY);
    if (v === '0') return false;
    if (v === '1') return true;
  } catch {
    /* ignore */
  }
  return true;
}

export const SWATCH: Record<HighlightColor, string> = {
  yellow: 'bg-yellow-300',
  green: 'bg-green-300',
  blue: 'bg-sky-300',
  pink: 'bg-pink-300',
};

type CssHighlights = { set: (name: string, h: unknown) => void; delete: (name: string) => void };
const cssHighlights = (): { registry: CssHighlights; Highlight: new (...r: Range[]) => unknown } | null => {
  const w = window as unknown as { CSS?: { highlights?: CssHighlights }; Highlight?: new (...r: Range[]) => unknown };
  return w.CSS?.highlights && w.Highlight ? { registry: w.CSS.highlights, Highlight: w.Highlight } : null;
};

function AnimatedBlock({
  mode,
  index,
  reduced,
  children,
}: {
  mode: DocAnimationMode;
  index: number;
  reduced: boolean;
  children: ReactNode;
}) {
  if (mode === 'none' || reduced) {
    return <div>{children}</div>;
  }

  const isImmediate = index < 2;
  const initial =
    mode === 'slide'
      ? { opacity: 0.01, y: 18 }
      : mode === 'stagger'
        ? { opacity: 0.01, y: 14, scale: 0.99 }
        : { opacity: 0.01 };
  const target = { opacity: 1, y: 0, scale: 1 };
  const delay = mode === 'stagger' ? Math.min(index * 0.055, 0.24) : 0;

  if (isImmediate) {
    return (
      <motion.div
        initial={initial}
        animate={target}
        transition={{ duration: MOTION_DURATION.overlay, delay, ease: MOTION_EASE.outStrong }}
      >
        {children}
      </motion.div>
    );
  }

  return (
    <motion.div
      initial={initial}
      whileInView={target}
      viewport={{ once: true, amount: 0.08 }}
      transition={{ duration: MOTION_DURATION.overlay, delay: mode === 'stagger' ? 0.04 : 0, ease: MOTION_EASE.outStrong }}
    >
      {children}
    </motion.div>
  );
}

function collectPlainText(markdown: string, blocks: DocBlock[]): string {
  const parts: string[] = [];
  if (markdown?.trim()) parts.push(markdown.trim());
  for (const b of blocks) {
    if (b.type === 'markdown' && b.content?.trim()) parts.push(b.content.trim());
    else if (b.type === 'callout' && b.body?.trim()) parts.push(b.title ? `${b.title}: ${b.body}` : b.body);
    else if (b.type === 'code_runner' && b.code?.trim()) {
      parts.push(`\`\`\`${b.language || ''}\n${b.code}\n\`\`\``);
    }
  }
  return parts.join('\n\n');
}

export function DocSection({
  markdown,
  docConfig,
  docBlocks,
  chapterId,
  chapterTitle,
  stepId,
  courseId,
  onMarkDone,
  hideDesktopToc = false,
  embedded = false,
  toolbarHostEl = null,
  onTocStateChange,
}: DocSectionProps) {
  const checkout = useCheckout();
  const qc = useQueryClient();
  const prefersReducedMotion = Boolean(useReducedMotion());
  const [selection, setSelection] = useState<HighlightAnchor | null>(null);
  const [selectionPos, setSelectionPos] = useState<{ top: number; left: number; below: boolean } | null>(null);
  const [color, setColorState] = useState<HighlightColor>(readHighlightColor);
  const [fontScale, setFontScale] = useState<FontScale>(readFontScale);
  const [activeHeadingId, setActiveHeadingId] = useState<string>('');
  const [mobileTocOpen, setMobileTocOpen] = useState(false);
  const [copiedTerm, setCopiedTerm] = useState<string | null>(null);
  const [copiedDoc, setCopiedDoc] = useState(false);
  const [docbarHeight, setDocbarHeight] = useState<number>(50);
  const [highlightPanelOpen, setHighlightPanelOpen] = useState(false);
  const [autoSave, setAutoSaveState] = useState<boolean>(readHighlightAutoSave);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const containerRef = useRef<HTMLDivElement>(null);
  const docbarRef = useRef<HTMLDivElement>(null);
  const keyTermsRef = useRef<HTMLElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const lastPopoverPosRef = useRef<{ top: number; left: number; below: boolean } | null>(null);
  if (selectionPos) {
    lastPopoverPosRef.current = selectionPos;
  }
  const activePopoverPos = selectionPos ?? lastPopoverPosRef.current;
  const autoSaveLockRef = useRef(false);
  const saveTimerRef = useRef<number | null>(null);
  const supportsPaint = typeof window !== 'undefined' && Boolean(cssHighlights());

  const setColor = useCallback((next: HighlightColor) => {
    setColorState(next);
    try {
      localStorage.setItem(HL_COLOR_KEY, next);
    } catch {
      /* ignore */
    }
  }, []);

  const setAutoSave = useCallback((next: boolean) => {
    setAutoSaveState(next);
    try {
      localStorage.setItem(HL_AUTO_KEY, next ? '1' : '0');
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    };
  }, []);

  const blocks = useMemo(() => (Array.isArray(docBlocks) ? docBlocks : []), [docBlocks]);
  const hasMarkdown = Boolean(markdown?.trim());
  const hasBlocks = blocks.length > 0;

  const animationMode: DocAnimationMode = docConfig?.animation ?? 'none';
  const docLabel = docConfig?.label?.trim() || 'Study guide';
  const showReadingTime = docConfig?.show_reading_time !== false;
  const showFontControls = docConfig?.show_font_controls !== false;
  const allowToc = docConfig?.show_toc !== false;
  const allowKeyTerms = docConfig?.show_key_terms !== false;
  const allowMarkdownTryIt = docConfig?.allow_markdown_try_it !== false;

  const headings = useMemo(() => extractAllDocHeadings(markdown, blocks), [markdown, blocks]);

  // Slice deterministic heading IDs per markdown / code_runner block so TOC matches DOM IDs 1:1.
  const headingSlices = useMemo(() => {
    let cursor = 0;
    const legacyCount = hasMarkdown ? extractDocHeadings(markdown).length : 0;
    const legacyIds = headings.slice(cursor, cursor + legacyCount).map((h) => h.id);
    cursor += legacyCount;

    const perBlock: Record<string, string[]> = {};
    for (const block of blocks) {
      if (block.type === 'markdown' && block.content?.trim()) {
        const count = extractDocHeadings(block.content).length;
        perBlock[block.id] = headings.slice(cursor, cursor + count).map((h) => h.id);
        cursor += count;
      } else if (block.type === 'code_runner' && block.title?.trim()) {
        perBlock[block.id] = headings.slice(cursor, cursor + 1).map((h) => h.id);
        cursor += 1;
      }
    }
    return { legacyIds, perBlock };
  }, [blocks, hasMarkdown, headings, markdown]);

  const combinedMarkdownForMeta = useMemo(() => {
    const parts: string[] = [];
    if (hasMarkdown) parts.push(markdown);
    for (const b of blocks) {
      if (b.type === 'markdown' && b.content?.trim()) parts.push(b.content);
      else if (b.type === 'callout' && b.body?.trim()) parts.push(b.body);
    }
    return parts.join('\n\n');
  }, [blocks, hasMarkdown, markdown]);

  const keyTerms = useMemo(
    () => (allowKeyTerms ? extractKeyTerms(combinedMarkdownForMeta) : []),
    [allowKeyTerms, combinedMarkdownForMeta]
  );

  const readMinutes = useMemo(() => {
    const words = combinedMarkdownForMeta.replace(/```[\s\S]*?```/g, ' ').trim().split(/\s+/).filter(Boolean).length;
    const runnerBonus = blocks.filter((b) => b.type === 'code_runner').length * 30;
    return Math.max(1, Math.round((words + runnerBonus) / 200));
  }, [blocks, combinedMarkdownForMeta]);

  const setAndSaveFont = (next: FontScale) => {
    setFontScale(next);
    try {
      localStorage.setItem(FONT_KEY, next);
    } catch {
      /* ignore */
    }
  };

  // Track the live height of the sticky Study guide bar so "On this page" always stacks right beneath it.
  useLayoutEffect(() => {
    const el = docbarRef.current;
    if (!el) return;
    const update = () => {
      const h = Math.ceil(el.getBoundingClientRect().height);
      if (h > 0) setDocbarHeight(h);
    };
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [docLabel, showReadingTime, showFontControls, headings.length, highlightPanelOpen, autoSave, selection]);

  // Deterministic scroll-spy: works on manual scrolls, fast jumps, short sections, and page bottom.
  useEffect(() => {
    if (!allowToc || headings.length < 2) {
      setActiveHeadingId(headings[0]?.id ?? '');
      return;
    }

    let raf = 0;
    const computeActive = () => {
      raf = 0;
      const els = headings
        .map((h) => document.getElementById(h.id))
        .filter((el): el is HTMLElement => Boolean(el));
      if (!els.length) return;

      const docEl = document.documentElement;
      const atBottom = window.innerHeight + window.scrollY >= docEl.scrollHeight - 48;
      if (atBottom) {
        setActiveHeadingId((prev) => (prev === els[els.length - 1].id ? prev : els[els.length - 1].id));
        return;
      }

      const barRect = docbarRef.current?.getBoundingClientRect();
      const triggerY = Math.max(140, (barRect ? barRect.bottom : 120) + 40);

      let current = els[0].id;
      for (const el of els) {
        if (el.getBoundingClientRect().top <= triggerY) {
          current = el.id;
        } else {
          break;
        }
      }
      setActiveHeadingId((prev) => (prev === current ? prev : current));
    };

    const schedule = () => {
      if (!raf) raf = window.requestAnimationFrame(computeActive);
    };

    computeActive();
    window.addEventListener('scroll', schedule, { passive: true, capture: true });
    window.addEventListener('resize', schedule, { passive: true });
    return () => {
      if (raf) window.cancelAnimationFrame(raf);
      window.removeEventListener('scroll', schedule, true);
      window.removeEventListener('resize', schedule);
    };
  }, [allowToc, headings, fontScale]);

  const jumpToHeading = useCallback((id: string) => {
    setMobileTocOpen(false);
    setActiveHeadingId(id);
    const el = document.getElementById(id);
    if (!el) return;
    const barRect = docbarRef.current?.getBoundingClientRect();
    const offset = (barRect ? barRect.bottom : 120) + 18;
    const targetTop = Math.max(0, window.scrollY + el.getBoundingClientRect().top - offset);
    window.scrollTo({
      top: targetTop,
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
    });
  }, [prefersReducedMotion]);

  // Publish live TOC state to LearnChapterPage so the left rail renders "On this page" above TIMELINE.
  const showToc = allowToc && headings.length >= 2;
  useEffect(() => {
    if (!onTocStateChange) return;
    if (!showToc) {
      onTocStateChange(null);
      return;
    }
    onTocStateChange({ headings, activeHeadingId, jumpToHeading });
  }, [onTocStateChange, showToc, headings, activeHeadingId, jumpToHeading]);

  useEffect(() => {
    return () => {
      onTocStateChange?.(null);
    };
  }, [onTocStateChange]);

  const highlightsQuery = useQuery({
    queryKey: ['highlights', chapterId],
    queryFn: () => fetchChapterHighlights(chapterId!),
    enabled: Boolean(chapterId),
  });
  const highlights = useMemo(
    () => (highlightsQuery.data?.highlights ?? []).filter((h) => !stepId || !h.step_id || h.step_id === stepId),
    [highlightsQuery.data, stepId]
  );
  const highlightsAvailable = highlightsQuery.data?.available !== false;

  const refreshAfterChange = () => {
    void qc.invalidateQueries({ queryKey: ['highlights', chapterId] });
    void qc.invalidateQueries({ queryKey: ['notebook', courseId] });
  };

  const createMutation = useMutation({
    mutationFn: (anchor: HighlightAnchor) => {
      setSaveState('saving');
      return createHighlight(chapterId!, { ...anchor, color, step_id: stepId ?? null });
    },
    onSuccess: (created) => {
      const createdId =
        created && typeof created === 'object'
          ? (created as { id?: string; highlight?: { id?: string } }).id ??
            (created as { highlight?: { id?: string } }).highlight?.id
          : undefined;
      setSaveState('saved');
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = window.setTimeout(() => setSaveState('idle'), 2200);
      toast.success('Highlight saved', createdId ? {
        action: { label: 'Undo', onClick: () => deleteMutation.mutate(createdId) },
      } : undefined);
      setSelection(null);
      setSelectionPos(null);
      window.getSelection()?.removeAllRanges();
      refreshAfterChange();
    },
    onError: (err) => {
      setSaveState('idle');
      toast.error(apiErrorMessage(err, 'Could not save the highlight. Try again.'));
    },
    onSettled: () => {
      autoSaveLockRef.current = false;
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteHighlight(id),
    onSuccess: () => {
      toast.success('Highlight removed');
      refreshAfterChange();
    },
    onError: (err) => toast.error(apiErrorMessage(err, 'Could not remove the highlight.')),
  });

  const appendMutation = useMutation({
    mutationFn: (text: string) => appendChapterNoteHighlight(chapterId!, text, chapterTitle),
    onSuccess: () => toast.success('Added to your Forge Folio'),
    onError: (err) => {
      const { denied } = parseEntitlementError(err);
      if (denied) {
        toast.error('Forge Folio is currently a Pro feature.', {
          action: { label: 'Upgrade', onClick: () => checkout.open({ reason: 'Forge Folio is currently unlocked with Pro.' }) },
        });
      } else {
        toast.error('Could not add to Forge Folio. Try again.');
      }
    },
  });

  const computePopoverPos = useCallback((sel: Selection | null): { top: number; left: number; below: boolean } | null => {
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return null;
    const rect = sel.getRangeAt(0).getBoundingClientRect();
    if (!rect || (rect.width === 0 && rect.height === 0)) return null;
    const barBottom = docbarRef.current?.getBoundingClientRect().bottom ?? 64;
    const estWidth = Math.min(348, window.innerWidth - 24);
    const estHeight = 46;
    const spaceAbove = rect.top - (barBottom + 10);
    const below = spaceAbove < estHeight;
    const rawTop = below ? rect.bottom + 8 : rect.top - estHeight - 8;
    const top = Math.max(barBottom + 8, Math.min(window.innerHeight - estHeight - 12, rawTop));
    const centerX = rect.left + rect.width / 2;
    const left = Math.max(12, Math.min(window.innerWidth - estWidth - 12, centerX - estWidth / 2));
    return { top, left, below };
  }, []);

  const clearSelectionUi = useCallback(() => {
    setSelection(null);
    setSelectionPos(null);
  }, []);

  // Lock selection strictly to Deep Dive content while dragging so surrounding chrome never gets swept into highlights.
  const handleContentPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, input, textarea, select, [data-doc-chrome="true"]')) return;
    document.body.classList.add('forge-selecting-doc');
  }, []);

  useEffect(() => {
    const release = () => {
      document.body.classList.remove('forge-selecting-doc');
    };
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
    window.addEventListener('blur', release);
    return () => {
      release();
      window.removeEventListener('pointerup', release);
      window.removeEventListener('pointercancel', release);
      window.removeEventListener('blur', release);
    };
  }, []);

  const captureSelection = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed) {
      clearSelectionUi();
      return;
    }
    const anchor = anchorFromSelection(el, sel);
    if (anchor) {
      setSelection(anchor);
      setSelectionPos(highlightPanelOpen ? null : computePopoverPos(sel));
    }
  }, [clearSelectionUi, computePopoverPos, highlightPanelOpen]);

  const handleSelectionRelease = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    const sel = window.getSelection();
    const anchor = anchorFromSelection(el, sel);
    if (!anchor) return;
    // Auto-save highlights immediately when the Study guide Highlight tray is open with Auto-save enabled.
    if (highlightPanelOpen && autoSave && highlightsAvailable && chapterId && !autoSaveLockRef.current) {
      autoSaveLockRef.current = true;
      createMutation.mutate(anchor);
      return;
    }
    setSelection(anchor);
    setSelectionPos(highlightPanelOpen ? null : computePopoverPos(sel));
  }, [autoSave, chapterId, computePopoverPos, createMutation, highlightPanelOpen, highlightsAvailable]);

  // Keep the floating popover glued beside the selection on scroll/resize, and close on Esc or outside click.
  useEffect(() => {
    if (!selection) return;
    let raf = 0;
    const reposition = () => {
      raf = 0;
      const sel = window.getSelection();
      const nextPos = computePopoverPos(sel);
      if (nextPos) setSelectionPos(nextPos);
    };
    const onScrollOrResize = () => {
      if (!raf) raf = window.requestAnimationFrame(reposition);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') clearSelectionUi();
    };
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (popoverRef.current?.contains(target)) return;
      if (docbarRef.current?.contains(target)) return;
      if (!containerRef.current?.contains(target)) clearSelectionUi();
    };
    window.addEventListener('scroll', onScrollOrResize, { passive: true, capture: true });
    window.addEventListener('resize', onScrollOrResize, { passive: true });
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onMouseDown);
    return () => {
      if (raf) window.cancelAnimationFrame(raf);
      window.removeEventListener('scroll', onScrollOrResize, true);
      window.removeEventListener('resize', onScrollOrResize);
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onMouseDown);
    };
  }, [clearSelectionUi, computePopoverPos, selection]);

  const jumpToHighlight = useCallback((h: ChapterHighlight) => {
    const el = containerRef.current;
    if (!el) return;
    const full = containerText(el);
    const at = locateHighlight(full, h);
    const range = at && rangeFromOffsets(el, at.start, at.end);
    if (!range) return;
    const rect = range.getBoundingClientRect();
    const barRect = docbarRef.current?.getBoundingClientRect();
    const offset = (barRect ? barRect.bottom : 140) + 24;
    window.scrollTo({
      top: Math.max(0, window.scrollY + rect.top - offset),
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
    });
  }, [prefersReducedMotion]);

  useEffect(() => {
    document.addEventListener('selectionchange', captureSelection);
    return () => document.removeEventListener('selectionchange', captureSelection);
  }, [captureSelection]);

  useLayoutEffect(() => {
    const api = cssHighlights();
    const el = containerRef.current;
    if (!api || !el) return;
    const full = containerText(el);
    const byColor = new Map<HighlightColor, Range[]>();
    for (const h of highlights) {
      const at = locateHighlight(full, h);
      const range = at && rangeFromOffsets(el, at.start, at.end);
      if (range) byColor.set(h.color, [...(byColor.get(h.color) ?? []), range]);
    }
    for (const c of HIGHLIGHT_COLORS) {
      const ranges = byColor.get(c);
      if (ranges?.length) api.registry.set(`forge-hl-${c}`, new api.Highlight(...ranges));
      else api.registry.delete(`forge-hl-${c}`);
    }
    return () => HIGHLIGHT_COLORS.forEach((c) => api.registry.delete(`forge-hl-${c}`));
  }, [highlights, markdown, blocks, fontScale]);

  const copyTerm = async (term: string) => {
    try {
      await navigator.clipboard.writeText(term);
      setCopiedTerm(term);
      window.setTimeout(() => setCopiedTerm((cur) => (cur === term ? null : cur)), 1400);
    } catch {
      /* ignore */
    }
  };

  if (!hasMarkdown && !hasBlocks) return null;

  const preview = (t: string) => (t.length > 60 ? `${t.slice(0, 57)}…` : t);
  const activeHeading = headings.find((h) => h.id === activeHeadingId);
  const fullPlainText = collectPlainText(markdown, blocks);

  const copySummary = async () => {
    try {
      await navigator.clipboard.writeText(fullPlainText);
      setCopiedDoc(true);
      toast.success('Copied lesson guide to clipboard');
      window.setTimeout(() => setCopiedDoc(false), 1600);
    } catch {
      toast.error('Could not copy to clipboard');
    }
  };

  const studyGuideBarNode = (
    <div
      ref={docbarRef}
      data-testid="study-guide-bar"
      className={cn(
        'z-10 text-[13px] select-none',
        toolbarHostEl
          ? 'border-b border-border/80 bg-background/85 px-3 sm:px-4'
          : embedded
          ? 'sticky top-0 border-b border-border/80 bg-card/95 backdrop-blur-sm'
          : 'border-y border-border/80 forge-sticky-docbar'
      )}
    >
      <div
        className={cn(
          'flex items-center justify-between gap-2 py-1.5 flex-wrap',
          !embedded && 'px-1 py-2 flex-nowrap sm:gap-4'
        )}
      >
        {/* Left reading orientation group — omit redundant truncated title when embedded in Challenge IDE */}
        <div className="flex min-w-0 items-center gap-2 text-muted-foreground tabular-nums flex-nowrap whitespace-nowrap">
          {!embedded && (
            <span className="inline-flex items-center gap-1.5 font-semibold text-foreground min-w-0 sm:shrink-0 truncate whitespace-nowrap">
              <BookOpen className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />
              <span className="truncate">{docLabel}</span>
            </span>
          )}
          {showReadingTime && (
            <span
              className={cn(
                'items-center gap-1 shrink-0 whitespace-nowrap text-muted-foreground',
                embedded ? 'inline-flex text-[12px] font-medium' : 'hidden lg:inline-flex'
              )}
              title="Estimated reading time"
            >
              <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> ~{readMinutes}m
            </span>
          )}
          {embedded && keyTerms.length >= 3 && (
            <button
              type="button"
              onClick={() => keyTermsRef.current?.scrollIntoView({ behavior: prefersReducedMotion ? 'auto' : 'smooth', block: 'start' })}
              className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-[12px] font-semibold text-muted-foreground hover:bg-secondary/80 hover:text-foreground transition-colors"
              title="Jump to key syntax terms"
            >
              <Hash className="h-3 w-3 text-primary shrink-0" aria-hidden="true" />
              <span>Terms ({keyTerms.length})</span>
            </button>
          )}
          {!embedded && showToc && activeHeading && (
            <span className="hidden sm:inline-flex flex-1 min-w-0 items-center gap-2 text-primary font-semibold whitespace-nowrap">
              <span className="text-border shrink-0" aria-hidden="true">/</span>
              <span className="truncate">{activeHeading.text}</span>
            </span>
          )}
        </div>

        {/* Right reading controls — Typography scale + Highlight + Copy + Save */}
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0 ml-auto">
          {showFontControls && (
            <div
              className="inline-flex h-8 items-center rounded-lg bg-secondary/70 p-0.5"
              role="group"
              aria-label="Reading text size"
            >
              {([
                { id: 'sm', label: 'A-', title: 'Smaller text' },
                { id: 'md', label: 'A', title: 'Default text size' },
                { id: 'lg', label: 'A+', title: 'Larger text' },
              ] as const).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  title={opt.title}
                  aria-pressed={fontScale === opt.id}
                  onClick={() => setAndSaveFont(opt.id)}
                  className={cn(
                    'inline-flex h-full min-w-7 items-center justify-center rounded-md px-1.5 text-[12.5px] font-semibold transition-colors',
                    fontScale === opt.id
                      ? 'bg-card text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}

          {chapterId && (
            <span className="hidden sm:block h-4 w-px bg-border mx-0.5" aria-hidden="true" />
          )}

          {chapterId && (
            <button
              type="button"
              aria-expanded={highlightPanelOpen}
              aria-label={highlights.length > 0 ? `Highlight tools (${highlights.length} saved)` : 'Highlight tools'}
              data-testid="study-guide-highlight-btn"
              onClick={() => setHighlightPanelOpen((o) => !o)}
              className={cn(
                'forge-press inline-flex h-8 items-center gap-1.5 rounded-lg px-2 text-[13px] font-semibold transition-colors whitespace-nowrap',
                highlightPanelOpen
                  ? 'bg-reward/20 text-foreground ring-1 ring-reward/50'
                  : 'text-foreground hover:bg-secondary/80'
              )}
            >
              <span className="relative inline-flex items-center">
                <Highlighter className="h-3.5 w-3.5 shrink-0 text-reward-text" aria-hidden="true" />
                <span
                  className={cn('ml-1 h-2 w-2 rounded-full ring-1 ring-foreground/20', SWATCH[color])}
                  aria-hidden="true"
                />
              </span>
              <span className="hidden sm:inline">Highlight</span>
              {highlights.length > 0 && (
                <span className="inline-flex h-4.5 min-w-[18px] items-center justify-center rounded-full bg-reward/25 px-1 font-mono text-[11px] font-bold text-foreground tabular-nums">
                  {highlights.length}
                </span>
              )}
            </button>
          )}

          {embedded && (
            <button
              type="button"
              title="Copy lesson guide"
              aria-label="Copy lesson guide"
              onClick={() => void copySummary()}
              className="forge-press inline-flex h-8 items-center gap-1 rounded-lg px-2 text-[13px] font-semibold text-muted-foreground hover:bg-secondary/80 hover:text-foreground transition-colors whitespace-nowrap"
            >
              {copiedDoc ? (
                <Check className="h-3.5 w-3.5 text-success-text shrink-0" aria-hidden="true" />
              ) : (
                <Copy className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              )}
              <span className="hidden lg:inline">{copiedDoc ? 'Copied' : 'Copy'}</span>
            </button>
          )}

          {chapterId && (
            <button
              type="button"
              title="Save to Forge Folio"
              aria-label="Save to Forge Folio"
              onClick={() => appendMutation.mutate(fullPlainText)}
              disabled={appendMutation.isPending}
              className="forge-press inline-flex h-8 items-center gap-1.5 rounded-lg px-2 text-[13px] font-semibold text-muted-foreground hover:bg-secondary/80 hover:text-foreground transition-colors disabled:opacity-50 whitespace-nowrap"
            >
              <BookPlus className="h-3.5 w-3.5 text-primary shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">Save</span>
            </button>
          )}
        </div>
      </div>

      {/* Attached Highlight tray — calm border-separated rows with auto-save + saved highlights */}
        <AnimatePresence initial={false}>
        {chapterId && highlightPanelOpen && (
          <motion.div
            key="study-guide-highlight-tray"
            data-testid="study-guide-highlight-tray"
            initial={prefersReducedMotion ? false : { opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={prefersReducedMotion ? undefined : { opacity: 0, y: -4 }}
            transition={{ duration: MOTION_DURATION.ui, ease: MOTION_EASE.out }}
            className="border-t border-border/70 bg-background/70 px-3 py-2.5 space-y-2.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-3 min-w-0">
                {highlightsAvailable && (
                  <div className="flex items-center gap-1.5" role="radiogroup" aria-label="Highlight colour">
                    <span className="text-[12px] font-semibold text-muted-foreground">Marker</span>
                    {HIGHLIGHT_COLORS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        role="radio"
                        aria-checked={color === c}
                        aria-label={`${c} highlight`}
                        onClick={() => setColor(c)}
                        className={cn(
                          'h-5 w-5 rounded-full border-2 transition-transform hover:scale-110',
                          SWATCH[c],
                          color === c ? 'border-foreground scale-110' : 'border-transparent'
                        )}
                      />
                    ))}
                  </div>
                )}

                {highlightsAvailable && (
                  <button
                    type="button"
                    aria-pressed={autoSave}
                    data-testid="highlight-autosave-toggle"
                    onClick={() => setAutoSave(!autoSave)}
                    className={cn(
                      'inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-[12px] font-semibold transition-colors',
                      autoSave
                        ? 'bg-reward text-reward-foreground'
                        : 'bg-secondary text-muted-foreground hover:text-foreground'
                    )}
                  >
                    <Check className={cn('h-3 w-3', !autoSave && 'opacity-40')} aria-hidden="true" />
                    Auto-save {autoSave ? 'on' : 'off'}
                  </button>
                )}

                {saveState !== 'idle' && (
                  <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-success-text" role="status">
                    {saveState === 'saving' ? (
                      <>
                        <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" /> Saving…
                      </>
                    ) : (
                      <>
                        <Check className="h-3 w-3" aria-hidden="true" /> Saved
                      </>
                    )}
                  </span>
                )}
              </div>

              <button
                type="button"
                aria-label="Close highlight panel"
                onClick={() => {
                  setHighlightPanelOpen(false);
                  clearSelectionUi();
                }}
                className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {selection && !autoSave && (
              <div
                role="group"
                aria-label="Selected text"
                className="flex flex-wrap items-center gap-2 border-t border-border/60 pt-2"
              >
                <span className="text-[13px] text-foreground min-w-0 max-w-full flex-1 truncate">
                  “{preview(selection.text)}”
                </span>
                <div className="flex items-center gap-1.5 shrink-0">
                  {highlightsAvailable && (
                    <button
                      type="button"
                      onClick={() => createMutation.mutate(selection)}
                      disabled={createMutation.isPending}
                      className="inline-flex h-7 items-center gap-1.5 rounded-full bg-reward px-3 text-[12px] font-bold text-reward-foreground hover:bg-reward/90 transition-colors disabled:opacity-50"
                    >
                      {createMutation.isPending ? <Loader2 className="h-3 w-3 animate-spin" /> : <Highlighter className="h-3 w-3" />}
                      Highlight
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => appendMutation.mutate(selection.text)}
                    disabled={appendMutation.isPending}
                    className="inline-flex h-7 items-center gap-1.5 rounded-full bg-secondary px-2.5 text-[12px] font-semibold text-foreground hover:bg-accent transition-colors disabled:opacity-50"
                  >
                    <BookPlus className="h-3 w-3 text-primary" aria-hidden="true" />
                    Notes
                  </button>
                </div>
              </div>
            )}

            {!selection && highlights.length === 0 && (
              <p className="text-[12.5px] text-muted-foreground">
                {autoSave
                  ? 'Select any text or heading below. Highlights save automatically with your chosen marker.'
                  : 'Select any text or heading below, then click Highlight or Notes.'}
              </p>
            )}

            {highlights.length > 0 && (
              <div className="border-t border-border/60 pt-2 space-y-1">
                {!supportsPaint && (
                  <p className="text-[12px] text-muted-foreground">
                    Your browser can’t colour text inline; your highlights are listed here.
                  </p>
                )}
                <ul className="max-h-[160px] overflow-y-auto divide-y divide-border/50" data-testid="highlight-list">
                  {highlights.map((h: ChapterHighlight) => (
                    <li key={h.id} className="flex items-center gap-2 py-1 text-[13px]">
                      <button
                        type="button"
                        onClick={() => jumpToHighlight(h)}
                        className="flex flex-1 min-w-0 items-center gap-2 text-left hover:text-primary transition-colors"
                      >
                        <span className={cn('h-2 w-2 shrink-0 rounded-full', SWATCH[h.color])} aria-hidden="true" />
                        <span className="truncate text-foreground/90">{h.text}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteMutation.mutate(h.id)}
                        disabled={deleteMutation.isPending}
                        aria-label={`Remove highlight: ${preview(h.text)}`}
                        className="shrink-0 inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </motion.div>
        )}
        </AnimatePresence>
      </div>
  );

  return (
    <motion.div
      className="space-y-4"
      style={{ '--forge-docbar-h': `${docbarHeight}px` } as CSSProperties}
      initial={prefersReducedMotion ? false : { opacity: 0.94 }}
      animate={{ opacity: 1 }}
      transition={{ duration: MOTION_DURATION.ui, ease: MOTION_EASE.out }}
    >
      {toolbarHostEl && typeof document !== 'undefined'
        ? createPortal(studyGuideBarNode, toolbarHostEl)
        : studyGuideBarNode}

      {docConfig?.summary?.trim() && (
        <p className="text-[15px] leading-6 text-muted-foreground max-w-[76ch] border-l-2 border-primary/50 pl-3.5">
          {docConfig.summary.trim()}
        </p>
      )}

      {/* Collapsible mobile / tablet "On this page" jump-list (desktop lives in left rail above TIMELINE) */}
      {showToc && (
        <div className={cn(hideDesktopToc ? 'lg:hidden' : 'xl:hidden', 'rounded-xl border border-border/80 bg-background/60 overflow-hidden')}>
          <button
            type="button"
            onClick={() => setMobileTocOpen((o) => !o)}
            aria-expanded={mobileTocOpen}
            className="flex w-full min-h-11 items-center justify-between gap-2 px-3.5 py-2 text-[13px] font-semibold text-foreground hover:bg-secondary/50 transition-colors"
          >
            <span className="inline-flex items-center gap-2 min-w-0 truncate">
              <List className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />
              <span className="truncate">
                On this page{activeHeading ? `: ${activeHeading.text}` : ` (${headings.length})`}
              </span>
            </span>
            <ChevronDown className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-150 ease-out motion-reduce:transition-none', mobileTocOpen && 'rotate-180')} aria-hidden="true" />
          </button>
          <AnimatePresence initial={false}>
            {mobileTocOpen && (
              <motion.ul
                key="mobile-toc-list"
                initial={prefersReducedMotion ? false : { opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={prefersReducedMotion ? undefined : { opacity: 0, y: -4 }}
                transition={{ duration: MOTION_DURATION.micro, ease: MOTION_EASE.out }}
                className="divide-y divide-border/50 border-t border-border/60 px-2 py-1"
              >
                {headings.map((h) => {
                  const isActive = activeHeadingId === h.id;
                  return (
                    <li key={h.id}>
                      <button
                        type="button"
                        aria-current={isActive ? 'location' : undefined}
                        onClick={() => jumpToHeading(h.id)}
                        className={cn(
                          'w-full min-h-10 py-1.5 text-left text-[13px] transition-colors rounded-md px-2 hover:bg-secondary/60',
                          h.level === 3 && 'pl-5',
                          isActive ? 'font-semibold text-primary bg-primary/8' : 'text-muted-foreground'
                        )}
                      >
                        {h.text}
                      </button>
                    </li>
                  );
                })}
              </motion.ul>
            )}
          </AnimatePresence>
        </div>
      )}

      {/* Main Docs Reading Layout — full width when "On this page" is mounted in the left rail */}
      <div className={cn('grid gap-6 items-start', showToc && !hideDesktopToc && 'xl:grid-cols-[minmax(0,1fr)_220px]')}>
        <div className="min-w-0 space-y-4">
          <div
            ref={containerRef}
            onPointerDown={handleContentPointerDown}
            onMouseUp={handleSelectionRelease}
            onTouchEnd={handleSelectionRelease}
            data-testid="doc-content"
            className={cn(
              'min-w-0 break-words space-y-2 select-text',
              hideDesktopToc ? 'max-w-none' : 'max-w-[78ch]',
              highlightPanelOpen && autoSave && 'cursor-text selection:bg-reward/50'
            )}
          >
            {hasMarkdown && (
              <AnimatedBlock mode={animationMode} index={0} reduced={prefersReducedMotion}>
                <DocsMarkdown
                  content={markdown}
                  fontScale={fontScale}
                  headingIds={headingSlices.legacyIds}
                  allowTryIt={allowMarkdownTryIt}
                />
              </AnimatedBlock>
            )}

            {blocks.map((block, idx) => {
              const animIdx = hasMarkdown ? idx + 1 : idx;
              const key = block.id || `doc-block-${idx}`;

              if (block.type === 'markdown') {
                if (!block.content?.trim()) return null;
                return (
                  <AnimatedBlock key={key} mode={animationMode} index={animIdx} reduced={prefersReducedMotion}>
                    <DocsMarkdown
                      content={block.content}
                      fontScale={fontScale}
                      headingIds={headingSlices.perBlock[block.id]}
                      allowTryIt={allowMarkdownTryIt}
                    />
                  </AnimatedBlock>
                );
              }

              if (block.type === 'image') {
                if (!block.url?.trim()) return null;
                return (
                  <AnimatedBlock key={key} mode={animationMode} index={animIdx} reduced={prefersReducedMotion}>
                    <DocsImage
                      url={block.url}
                      alt={block.alt || block.caption || 'Lesson illustration'}
                      caption={block.caption}
                      width={block.width}
                    />
                  </AnimatedBlock>
                );
              }

              if (block.type === 'code_runner') {
                const headingId = headingSlices.perBlock[block.id]?.[0];
                return (
                  <AnimatedBlock key={key} mode={animationMode} index={animIdx} reduced={prefersReducedMotion}>
                    <DocsCodeCard
                      id={headingId}
                      title={block.title}
                      code={block.code || ''}
                      lang={block.language || 'javascript'}
                      expectedOutput={block.expected_output}
                      hint={block.hint}
                      runnable={block.runnable}
                      defaultOpen={block.default_open}
                    />
                  </AnimatedBlock>
                );
              }

              if (block.type === 'callout') {
                if (!block.body?.trim()) return null;
                return (
                  <AnimatedBlock key={key} mode={animationMode} index={animIdx} reduced={prefersReducedMotion}>
                    <DocsCallout tone={block.tone || 'note'} title={block.title}>
                      <DocsMarkdown content={block.body} fontScale={fontScale} />
                    </DocsCallout>
                  </AnimatedBlock>
                );
              }

              return null;
            })}
          </div>

          {keyTerms.length >= 3 && (
            <section ref={keyTermsRef} aria-label="Quick syntax reference" className="border-t border-border/70 pt-4 space-y-2.5">
              <p className="text-[13px] font-semibold text-foreground">
                Quick syntax reference <span className="font-normal text-muted-foreground">(tap to copy)</span>
              </p>
              <div className="flex flex-wrap gap-1.5">
                {keyTerms.map((term) => {
                  const isCopied = copiedTerm === term;
                  return (
                    <button
                      key={term}
                      type="button"
                      onClick={() => void copyTerm(term)}
                      className={cn(
                        'inline-flex min-h-8 items-center gap-1.5 rounded-lg border px-2.5 py-1 font-mono text-[13px] transition-colors',
                        isCopied
                          ? 'border-success/40 bg-success/15 text-success-text'
                          : 'border-border bg-secondary/50 text-foreground hover:border-primary/50 hover:bg-secondary'
                      )}
                    >
                      {isCopied && <Check className="h-3 w-3 shrink-0" aria-hidden="true" />}
                      {term}
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {chapterId && highlights.length > 0 && !highlightPanelOpen && (
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setHighlightPanelOpen(true)}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border bg-background px-3 text-[13px] font-semibold text-foreground hover:bg-secondary transition-colors"
              >
                <Highlighter className="h-3.5 w-3.5 text-reward-text" aria-hidden="true" />
                View {highlights.length} highlight{highlights.length === 1 ? '' : 's'}
              </button>
            </div>
          )}

          {onMarkDone && (
            <div className="pt-2">
              <ChapterCta variant="secondary" onClick={onMarkDone}>
                Got it, moving on
              </ChapterCta>
            </div>
          )}
        </div>

        {/* Fallback right-side TOC only when DocSection isn't hosted inside LearnChapterPage's left rail */}
        {showToc && !hideDesktopToc && (
          <nav
            aria-label="On this page"
            data-testid="doc-toc"
            className="hidden xl:block forge-sticky-toc border-l border-border/80 pl-4 space-y-2 pb-4"
          >
            <p className="text-[13px] font-semibold text-foreground">On this page</p>
            <ul className="space-y-1">
              {headings.map((h) => {
                const isActive = activeHeadingId === h.id;
                return (
                  <li key={h.id}>
                    <button
                      type="button"
                      aria-current={isActive ? 'location' : undefined}
                      onClick={() => jumpToHeading(h.id)}
                      className={cn(
                        'w-full rounded-md py-1 pr-2 text-left text-[13px] leading-5 transition-colors hover:text-primary',
                        h.level === 3 ? 'pl-4' : 'pl-2',
                        isActive
                          ? 'rounded-l-none rounded-r-lg bg-primary/10 font-semibold text-primary border-l-2 border-primary -ml-[17px] pl-[15px]'
                          : 'text-muted-foreground'
                      )}
                    >
                      {h.text}
                    </button>
                  </li>
                );
              })}
            </ul>
          </nav>
        )}
      </div>

      {/* Floating inline highlight toolbar — hidden when the Study guide Highlight tray is already open */}
      {chapterId && typeof document !== 'undefined' && createPortal(
        <AnimatePresence>
          {selection && selectionPos && !highlightPanelOpen && activePopoverPos && (
            <motion.div
              key="selection-highlight-popover"
              ref={popoverRef}
              role="toolbar"
              aria-label="Highlight selected text"
              data-testid="selection-highlight-popover"
              onMouseDown={(e) => e.preventDefault()}
              initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.96, y: activePopoverPos.below ? -4 : 4 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={prefersReducedMotion ? undefined : { opacity: 0, scale: 0.96, y: activePopoverPos.below ? -4 : 4 }}
              transition={{ duration: MOTION_DURATION.micro, ease: MOTION_EASE.out }}
              style={{
                top: `${activePopoverPos.top}px`,
                left: `${activePopoverPos.left}px`,
                transformOrigin: activePopoverPos.below ? 'top center' : 'bottom center',
              }}
              className="fixed z-[80] flex items-center gap-1.5 rounded-full border border-border bg-card px-2 py-1.5 shadow-card-hover max-w-[calc(100vw-24px)]"
            >
              {highlightsAvailable && (
                <>
                  <div className="flex items-center gap-1 pr-1 border-r border-border/80" role="radiogroup" aria-label="Marker colour">
                    {HIGHLIGHT_COLORS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        role="radio"
                        aria-checked={color === c}
                        aria-label={`${c} highlight`}
                        onClick={() => setColor(c)}
                        className={cn(
                          'h-6 w-6 rounded-full border-2 transition-transform hover:scale-110 motion-reduce:transition-none',
                          SWATCH[c],
                          color === c ? 'border-foreground scale-105' : 'border-transparent'
                        )}
                      />
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => createMutation.mutate(selection)}
                    disabled={createMutation.isPending}
                    className="forge-press inline-flex min-h-8 items-center gap-1.5 rounded-full bg-reward px-3 text-[12.5px] font-bold text-reward-foreground hover:bg-reward/90 transition-colors disabled:opacity-50 whitespace-nowrap"
                  >
                    {createMutation.isPending ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Highlighter className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    Highlight
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => appendMutation.mutate(selection.text)}
                disabled={appendMutation.isPending}
                aria-label="Add selection to notes"
                className="forge-press inline-flex min-h-8 items-center gap-1 rounded-full border border-border bg-background px-2.5 text-[12.5px] font-semibold text-foreground hover:bg-secondary transition-colors disabled:opacity-50 whitespace-nowrap"
              >
                {appendMutation.isPending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <BookPlus className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                )}
                <span className="hidden sm:inline">Notes</span>
              </button>
              <button
                type="button"
                aria-label="Dismiss selection toolbar"
                onClick={clearSelectionUi}
                className="inline-flex h-7 w-7 items-center justify-center rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground shrink-0"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body
      )}
    </motion.div>
  );
}
