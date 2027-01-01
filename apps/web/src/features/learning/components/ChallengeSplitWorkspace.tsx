import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react';
import { createPortal, flushSync } from 'react-dom';
import Editor, { DiffEditor, loader } from '@monaco-editor/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookMarked,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Cpu,
  Eye,
  EyeOff,
  FileCode2,
  HelpCircle,
  Keyboard,
  Laptop,
  Lightbulb,
  Lock,
  Maximize2,
  Minimize2,
  Minus,
  NotebookPen,
  PanelTop,
  Play,
  RotateCcw,
  Save,
  Send,
  ShieldAlert,
  Sparkles,
  Terminal,
  XCircle,
} from 'lucide-react';
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@/components/ui/resizable';
import { Textarea } from '@/components/ui/textarea';
import { DocsMarkdown } from './DocsMarkdown';
import { DocSection } from './DocSection';
import { VisualizerSection } from './VisualizerSection';
import { FolioDrawer } from './SpellbookDrawer';
import { ProgressOrbsRail, type ProgressOrbNode } from './ProgressOrbsRail';
import { fetchChapterNotes, saveChapterNotes } from '@/data/notebook';
import { useNoteDraft } from '@/hooks/useNoteDraft';
import { getStorageOwner, readDraft, writeDraft } from '@/lib/userStorage';
import type {
  ChallengeLessonSpec,
  ChallengeWorkspaceConfig,
  DocBlock,
  DocConfig,
  VisualizerFrame,
} from '@/data/chapters';
import { useTheme } from '@/hooks/useTheme';
import { usePageCms } from '@/hooks/usePageCms';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';

loader.config({
  paths: {
    vs: 'https://unpkg.com/monaco-editor@0.44.0/min/vs',
  },
});

export type WorkspaceFailureCategory =
  | 'passed'
  | 'test_failed'
  | 'compile_error'
  | 'timed_out'
  | 'out_of_memory'
  | 'platform_error'
  | null;

export interface WorkspaceCheckItem {
  name: string;
  passed: boolean;
  sent: string;
  expected: string;
  actual: string;
}

export interface WorkspaceRunOutput {
  status: 'passed' | 'failed' | 'running' | 'idle';
  category?: WorkspaceFailureCategory;
  summary?: string;
  checks?: WorkspaceCheckItem[];
  metrics?: Record<string, unknown>;
  logs?: string;
  executionTimeMs?: number;
}

export type IdeWindowMode = 'inline' | 'windowed' | 'fullscreen' | 'minimized';

interface ChallengeSplitWorkspaceProps {
  /** Unique localStorage draft key per chapter/stage */
  draftStorageKey: string;
  title: string;
  subtitle?: string;
  xpLabel?: string;
  orbNodes?: ProgressOrbNode[];
  onSelectOrb?: (node: ProgressOrbNode, index: number) => void;
  starterFiles: Record<string, string>;
  initialDraftFiles?: Record<string, string> | null;
  readOnlyFiles?: string[];
  /** Multi-lesson Challenge mode inspired by Boot.dev */
  lessons?: ChallengeLessonSpec[];
  activeLessonId?: string;
  onSelectLesson?: (lessonId: string) => void;
  passedLessonIds?: string[];
  workspaceConfig?: ChallengeWorkspaceConfig;
  stageScopeId?: string;
  language?: string;
  docStepId?: string;
  docConfig?: DocConfig;
  docBlocks?: DocBlock[];
  shortDocsMd?: string | null;
  assignmentMd?: string | null;
  visualizer?: {
    url?: string;
    task?: string;
    notes?: string;
    title?: string;
    frames?: VisualizerFrame[];
  };
  /** Reference solution files unlocked or fetched on demand */
  solutionFiles?: Record<string, string> | null;
  hasSolution?: boolean;
  onRevealSolution?: (lessonId?: string) => Promise<Record<string, string> | null>;
  compareMode?: boolean;
  onToggleCompare?: (next: boolean) => void;
  instructionsMd: string;
  contractMd?: string | null;
  showContractTab?: boolean;
  safetyDisclaimer?: string | null;
  hints?: string[];
  tutorialMd?: string | null;
  tutorialVideoUrl?: string | null;
  isGuest?: boolean;
  isRunning?: boolean;
  runState?: WorkspaceRunOutput;
  liveLogLines?: string[];
  lastSavedAt?: string | null;
  onSaveDraft?: (files: Record<string, string>, lessonId?: string) => Promise<unknown>;
  onRun: (files: Record<string, string>, lessonId?: string) => Promise<unknown> | void;
  onSubmit: (files: Record<string, string>, lessonId?: string) => Promise<unknown> | void;
  /** Controlled by backend/admin route ui_config.auto_expand_challenge */
  autoExpandOnInteract?: boolean;
  defaultWindowMode?: IdeWindowMode;
  /** Hide inline ProgressOrbsRail by default when outer chapter/stage header already renders one */
  showInlineOrbs?: boolean;
  stepNav?: {
    prevLabel?: string;
    onPrev?: () => void;
    nextLabel?: string;
    onNext?: () => void;
  };
  extraLeftPanel?: ReactNode;
  headerActions?: ReactNode;
  headingLevel?: 1 | 2;
  chapterId?: string;
  chapterTitle?: string;
  courseId?: string;
  className?: string;
}

const CATEGORY_META: Record<
  Exclude<WorkspaceFailureCategory, null>,
  { label: string; className: string; icon: typeof CheckCircle2 }
> = {
  passed: {
    label: 'Passed',
    className: 'bg-success/15 text-success-text border-success/30',
    icon: CheckCircle2,
  },
  test_failed: {
    label: 'Tests failed',
    className: 'bg-error/15 text-error border-error/30',
    icon: XCircle,
  },
  compile_error: {
    label: 'Compile error',
    className: 'bg-error/15 text-error border-error/30',
    icon: AlertTriangle,
  },
  timed_out: {
    label: 'Timed out',
    className: 'bg-learn/20 text-reward-text border-learn/40',
    icon: Clock,
  },
  out_of_memory: {
    label: 'Out of memory',
    className: 'bg-error/15 text-error border-error/30',
    icon: Cpu,
  },
  platform_error: {
    label: 'Platform error',
    className: 'bg-secondary text-muted-foreground border-border',
    icon: ShieldAlert,
  },
};

function inferMonacoLanguage(filePath: string, fallbackLanguage?: string): string {
  const p = filePath.toLowerCase();
  if (p.endsWith('.ts') || p.endsWith('.tsx')) return 'typescript';
  if (p.endsWith('.js') || p.endsWith('.mjs') || p.endsWith('.cjs')) return 'javascript';
  if (p.endsWith('.py')) return 'python';
  if (p.endsWith('.java')) return 'java';
  if (p.endsWith('.go')) return 'go';
  if (p.endsWith('.html') || p.endsWith('.htm')) return 'html';
  if (p.endsWith('.css') || p.endsWith('.scss')) return 'css';
  if (p.endsWith('.json')) return 'json';
  if (p.endsWith('.sql')) return 'sql';
  if (p.endsWith('.rs')) return 'rust';
  if (p.endsWith('.rb')) return 'ruby';
  if (p.endsWith('.php')) return 'php';
  if (p.endsWith('.c') || p.endsWith('.h')) return 'c';
  if (p.endsWith('.cpp') || p.endsWith('.cc') || p.endsWith('.hpp')) return 'cpp';
  if (p.endsWith('.kt') || p.endsWith('.kts')) return 'kotlin';
  if (p.endsWith('.dart')) return 'dart';
  if (p.endsWith('.sh')) return 'shell';
  if (p.endsWith('.yaml') || p.endsWith('.yml')) return 'yaml';
  if (p.endsWith('.md')) return 'markdown';
  if (fallbackLanguage && ['python', 'javascript', 'typescript', 'java', 'go', 'html', 'css', 'sql', 'rust', 'ruby', 'php', 'c', 'cpp', 'kotlin', 'dart'].includes(fallbackLanguage)) {
    return fallbackLanguage;
  }
  return 'plaintext';
}

function pickInitialEntryFile(names: string[]): string {
  return (
    names.find((n) => /(?:^|\/)(?:main|server|index|app|Solution)\.(?:py|ts|js|java|go|html|css|rs|rb|php|c|cpp|kt|dart|sql)$/i.test(n)) ||
    names.find((n) => /\.(?:py|ts|js|java|go|html|css|rs|rb|php|c|cpp|kt|dart|sql)$/i.test(n)) ||
    names[0] ||
    'main.txt'
  );
}

function normalizeServerDraftFiles(
  rawDraft: Record<string, any> | null | undefined,
  lessonId?: string,
  stageScopeId?: string
): Record<string, string> | null {
  if (!rawDraft || typeof rawDraft !== 'object') return null;
  if (lessonId && rawDraft.__lessons && typeof rawDraft.__lessons === 'object') {
    const scopedKey = stageScopeId ? `${stageScopeId}:${lessonId}` : lessonId;
    const lessonFiles = rawDraft.__lessons[scopedKey] || rawDraft.__lessons[lessonId];
    return lessonFiles && typeof lessonFiles === 'object' ? (lessonFiles as Record<string, string>) : null;
  }
  const flat: Record<string, string> = {};
  for (const [k, v] of Object.entries(rawDraft)) {
    if (!k.startsWith('__') && typeof v === 'string') {
      flat[k] = v;
    }
  }
  return Object.keys(flat).length > 0 ? flat : null;
}

function mergeInitialFiles(
  starter: Record<string, string>,
  serverDraft?: Record<string, any> | null,
  storageKey?: string,
  lessonId?: string,
  stageScopeId?: string
): Record<string, string> {
  let localDraft: Record<string, string> | null = null;
  if (storageKey) {
    try {
      const raw = readDraft(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          localDraft = parsed;
        }
      }
    } catch {
      /* ignore corrupt storage */
    }
  }
  const serverLessonFiles = normalizeServerDraftFiles(serverDraft, lessonId, stageScopeId);
  const base = Object.keys(starter).length > 0 ? { ...starter } : { 'main.txt': '// Start here\n' };
  const chosen =
    localDraft && Object.keys(localDraft).length > 0
      ? localDraft
      : serverLessonFiles && Object.keys(serverLessonFiles).length > 0
      ? serverLessonFiles
      : null;
  return chosen ? { ...base, ...chosen } : base;
}

function extractBriefHighlights(md?: string | null): string[] {
  if (!md) return [];
  const cleaned = md
    .replace(/```[\s\S]*?```/g, '')
    .split('\n')
    .map((line) => line.replace(/^#{1,6}\s+/, '').replace(/^[-*]\s+/, '').replace(/[`*_]/g, '').trim())
    .filter((line) => line.length >= 16 && line.length <= 160 && !line.startsWith('|---'));
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of cleaned) {
    if (seen.has(item)) continue;
    seen.add(item);
    out.push(item);
    if (out.length >= 4) break;
  }
  return out;
}

export function ChallengeSplitWorkspace({
  draftStorageKey,
  title,
  subtitle,
  xpLabel,
  orbNodes,
  onSelectOrb,
  starterFiles,
  initialDraftFiles,
  readOnlyFiles = [],
  lessons = [],
  activeLessonId: controlledLessonId,
  onSelectLesson,
  passedLessonIds = [],
  workspaceConfig,
  stageScopeId,
  language,
  docStepId,
  docConfig,
  docBlocks,
  shortDocsMd,
  assignmentMd,
  visualizer,
  solutionFiles,
  hasSolution = false,
  onRevealSolution,
  compareMode: controlledCompareMode,
  onToggleCompare,
  instructionsMd,
  contractMd,
  showContractTab = true,
  safetyDisclaimer,
  hints = [],
  tutorialMd,
  tutorialVideoUrl,
  isGuest = false,
  isRunning = false,
  runState: rawRunState,
  liveLogLines = [],
  lastSavedAt,
  onSaveDraft,
  onRun,
  onSubmit,
  autoExpandOnInteract = true,
  defaultWindowMode = 'inline',
  showInlineOrbs = false,
  stepNav,
  extraLeftPanel,
  headerActions,
  headingLevel = 2,
  chapterId,
  chapterTitle,
  courseId,
  className,
}: ChallengeSplitWorkspaceProps) {
  const { theme } = useTheme();
  const qc = useQueryClient();
  const tabBaseId = useId();
  const runState = rawRunState ?? { status: 'idle' };
  const { content: chapterCms } = usePageCms('chapter_experience', {
    workspaceTabs: {
      instructions: 'Instructions',
      shortDocs: 'Short Docs',
      contract: 'Contract',
      hints: 'Hints',
      tutorial: 'Tutorial',
      notes: 'Notes',
    },
  });

  const isMultiLesson = lessons.length > 0;
  const [internalLessonId, setInternalLessonId] = useState<string>(() => lessons[0]?.id || '');
  useEffect(() => {
    if (!isMultiLesson) return;
    if (!lessons.some((l) => l.id === internalLessonId)) {
      setInternalLessonId(lessons[0]?.id || '');
    }
  }, [isMultiLesson, lessons, internalLessonId]);

  const effectiveLessonId = isMultiLesson ? (controlledLessonId || internalLessonId || lessons[0]?.id) : undefined;
  const activeLesson = useMemo(
    () => (isMultiLesson ? lessons.find((l) => l.id === effectiveLessonId) || lessons[0] : undefined),
    [isMultiLesson, lessons, effectiveLessonId]
  );
  const activeLessonIndex = activeLesson ? lessons.findIndex((l) => l.id === activeLesson.id) : -1;

  const activeStarterFiles = activeLesson?.starter_files || starterFiles;
  const activeReadOnlyFiles = activeLesson?.read_only_files || readOnlyFiles;
  const activeInstructionsMd = activeLesson?.doc_md || instructionsMd;
  const activeDocConfig = activeLesson?.doc_config || docConfig;
  const activeDocBlocks = activeLesson?.doc_blocks || docBlocks;
  const activeShortDocsMd = activeLesson?.short_docs_md ?? shortDocsMd ?? null;
  const activeVisualizer = activeLesson?.visualizer ?? visualizer;
  const activeAssignmentMd = activeLesson?.assignment_md ?? assignmentMd ?? null;
  const activeContractMd = activeLesson?.contract_md ?? contractMd ?? null;
  const activeHints = activeLesson?.hints ?? hints;
  const activeTutorialMd = activeLesson?.tutorial_md ?? tutorialMd ?? null;
  const activeHasSolution = Boolean(
    activeLesson?.has_solution ?? hasSolution ?? (solutionFiles && Object.keys(solutionFiles).length > 0)
  );
  const effectiveDraftKey = effectiveLessonId ? `${draftStorageKey}::${effectiveLessonId}` : draftStorageKey;

  const [leftTab, setLeftTab] = useState<'instructions' | 'short_docs' | 'contract' | 'hints' | 'tutorial' | 'notes'>('instructions');
  const [mobilePane, setMobilePane] = useState<'brief' | 'code' | 'output'>('brief');
  const [hintsRevealed, setHintsRevealed] = useState(0);
  const [spellbookOpen, setSpellbookOpen] = useState(false);
  const [showRawLogs, setShowRawLogs] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [savedLabel, setSavedLabel] = useState<string>(lastSavedAt ? 'Saved' : 'Auto-save ready');
  const [windowMode, setWindowMode] = useState<IdeWindowMode>(defaultWindowMode);
  const [minimizedSlide, setMinimizedSlide] = useState(0);
  const [minimizedStatus, setMinimizedStatus] = useState('');
  const [liveStatusMsg, setLiveStatusMsg] = useState('');
  const [localCompareMode, setLocalCompareMode] = useState(false);
  const [loadingSolution, setLoadingSolution] = useState(false);
  const [revealedSolutions, setRevealedSolutions] = useState<Record<string, Record<string, string>>>({});
  const [desktopDocToolbarHost, setDesktopDocToolbarHost] = useState<HTMLDivElement | null>(null);
  const [mobileDocToolbarHost, setMobileDocToolbarHost] = useState<HTMLDivElement | null>(null);
  const manualDismissedRef = useRef(false);
  const shellRef = useRef<HTMLDivElement>(null);
  const carouselTrackRef = useRef<HTMLDivElement>(null);
  const carouselSettleTimerRef = useRef<number | null>(null);
  const pendingSlideRef = useRef<number | null>(null);
  const lessonBarRef = useRef<HTMLDivElement>(null);

  const compareMode = controlledCompareMode ?? localCompareMode;
  const setCompareMode = (next: boolean) => {
    if (onToggleCompare) onToggleCompare(next);
    else setLocalCompareMode(next);
  };

  const solutionKey = effectiveLessonId || '__default__';
  const effectiveSolutionFiles = solutionFiles || revealedSolutions[solutionKey] || null;

  const isExpanded = windowMode === 'fullscreen' || windowMode === 'windowed';

  const morphToWindowMode = useCallback(
    (nextMode: IdeWindowMode, isManualDismiss = false) => {
      if (isManualDismiss) manualDismissedRef.current = true;
      else if (nextMode === 'fullscreen' || nextMode === 'windowed') manualDismissedRef.current = false;

      // Suppress collapsed left sidebar hover-open when minimizing or exiting fullscreen/windowed overlay
      if (typeof window !== 'undefined' && (isExpanded || nextMode === 'minimized')) {
        window.dispatchEvent(new CustomEvent('forge:suppress-sidebar-hover', { detail: { durationMs: 650 } }));
      }

      if (typeof document === 'undefined') {
        setWindowMode(nextMode);
        return;
      }

      const routeFocusAfterTransition = () => {
        if (nextMode !== 'minimized') {
          window.requestAnimationFrame(() => {
            shellRef.current?.focus({ preventScroll: true });
          });
        }
      };

      const doc = document as Document & {
        startViewTransition?: (cb: () => void) => { finished: Promise<void> };
      };
      const prefersReduced =
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      const shouldMorph = Boolean(
        doc.startViewTransition &&
          !prefersReduced &&
          (windowMode === 'inline' || nextMode === 'inline') &&
          windowMode !== 'minimized' &&
          nextMode !== 'minimized'
      );

      if (!shouldMorph || !doc.startViewTransition) {
        setWindowMode(nextMode);
        routeFocusAfterTransition();
        return;
      }

      if (shellRef.current) {
        shellRef.current.style.viewTransitionName = 'challenge-ide-morph';
      }

      const transition = doc.startViewTransition(() => {
        flushSync(() => {
          setWindowMode(nextMode);
        });
        if (shellRef.current) {
          shellRef.current.style.viewTransitionName = 'challenge-ide-morph';
        }
      });

      transition.finished.finally(() => {
        if (shellRef.current) {
          shellRef.current.style.viewTransitionName = '';
        }
        routeFocusAfterTransition();
      });
    },
    [windowMode, isExpanded]
  );

  // Lock body scroll only when expanded over viewport
  useEffect(() => {
    if (!isExpanded || typeof document === 'undefined') return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [isExpanded]);

  // Escape exits fullscreen/windowed back to inline (when sub-drawer isn't open)
  useEffect(() => {
    if (!isExpanded) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !spellbookOpen) {
        morphToWindowMode('inline', true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isExpanded, spellbookOpen, morphToWindowMode]);

  const [files, setFiles] = useState<Record<string, string>>(() =>
    mergeInitialFiles(activeStarterFiles, initialDraftFiles, effectiveDraftKey, effectiveLessonId, stageScopeId)
  );
  const fileNames = useMemo(() => Object.keys(files), [files]);
  const [activeFile, setActiveFile] = useState<string>(() => pickInitialEntryFile(Object.keys(files)));

  // Sync when switching chapter/stage OR switching multi-lesson tab inside a chapter
  // The account is part of the identity: a guest page may render before sign-in resolves.
  const storageOwner = getStorageOwner();
  const draftIdentity = `${effectiveDraftKey}|${storageOwner ?? ''}`;
  const prevKeyRef = useRef(draftIdentity);
  useEffect(() => {
    if (prevKeyRef.current !== draftIdentity) {
      prevKeyRef.current = draftIdentity;
      const next = mergeInitialFiles(activeStarterFiles, initialDraftFiles, effectiveDraftKey, effectiveLessonId, stageScopeId);
      setFiles(next);
      setActiveFile(pickInitialEntryFile(Object.keys(next)));
      setHintsRevealed(0);
      setLocalCompareMode(false);
      setLeftTab((prev) => (prev === 'notes' ? 'notes' : 'instructions'));
    }
  }, [draftIdentity, effectiveDraftKey, activeStarterFiles, initialDraftFiles, effectiveLessonId]);

  const handleSwitchLesson = (targetId: string) => {
    if (!isMultiLesson || targetId === effectiveLessonId) return;
    if (onSelectLesson) onSelectLesson(targetId);
    else setInternalLessonId(targetId);
    const chosen = lessons.find((l) => l.id === targetId);
    if (chosen) {
      setLiveStatusMsg(`Switched to ${chosen.title}`);
    }
  };

  // Inline Chapter Notes query (when chapterId is provided)
  const notesQuery = useQuery({
    queryKey: ['chapter-notes', chapterId],
    queryFn: () => fetchChapterNotes(chapterId!),
    enabled: Boolean(chapterId && !isGuest),
  });

  let savedNote: string | undefined;
  if (isGuest) {
    try {
      savedNote = localStorage.getItem(`forge_guest_notes_${chapterId}`) || '';
    } catch {
      savedNote = '';
    }
  } else if (notesQuery.data) {
    savedNote = notesQuery.data.content || '';
  }
  const {
    text: noteDraft,
    ready: noteReady,
    setText: setNoteDraft,
    markSaved: markNoteSaved,
  } = useNoteDraft(chapterId ? `${isGuest ? 'guest' : 'auth'}:${chapterId}` : undefined, savedNote);

  const saveNotesMutation = useMutation({
    mutationFn: async (text: string) => {
      if (isGuest || !chapterId) {
        if (chapterId) localStorage.setItem(`forge_guest_notes_${chapterId}`, text);
        return { content: text, updated_at: new Date().toISOString() };
      }
      return saveChapterNotes(chapterId, text);
    },
    onSuccess: (_result, text) => {
      markNoteSaved(`${isGuest ? 'guest' : 'auth'}:${chapterId}`, text);
      toast.success(isGuest ? 'Notes saved in browser' : 'Chapter notes saved');
      setLiveStatusMsg('Notes saved');
      if (!isGuest && chapterId) {
        void qc.invalidateQueries({ queryKey: ['chapter-notes', chapterId] });
      }
    },
    onError: () => toast.error('Could not save notes yet.'),
  });

  // Switch mobile view to Output when verification starts or completes with failure/pass
  useEffect(() => {
    if (isRunning || runState.status === 'failed' || runState.status === 'passed') {
      if (typeof window !== 'undefined' && window.innerWidth < 768) {
        setMobilePane('output');
      }
    }
  }, [isRunning, runState.status]);

  // Debounced server + instant localStorage draft save
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const triggerSaveDraft = useCallback(
    (updated: Record<string, string>) => {
      if (onSaveDraft && !isGuest) {
        return effectiveLessonId ? onSaveDraft(updated, effectiveLessonId) : onSaveDraft(updated);
      }
      return Promise.resolve();
    },
    [onSaveDraft, isGuest, effectiveLessonId]
  );

  const handleCodeChange = (nextVal: string | undefined) => {
    if (activeReadOnlyFiles.includes(activeFile)) return;
    const updated = { ...files, [activeFile]: nextVal ?? '' };
    setFiles(updated);

    try {
      writeDraft(effectiveDraftKey, JSON.stringify(updated));
      setSavedLabel(isGuest ? 'Saved in browser' : 'Saving…');
    } catch {
      /* ignore quota errors */
    }

    if (onSaveDraft && !isGuest) {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      saveTimerRef.current = setTimeout(async () => {
        setSavingDraft(true);
        try {
          await triggerSaveDraft(updated);
          setSavedLabel('Draft saved');
        } catch {
          setSavedLabel('Saved in browser');
        } finally {
          setSavingDraft(false);
        }
      }, 1200);
    }
  };

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, []);

  const triggerRun = useCallback(() => {
    if (isRunning) return;
    if (effectiveLessonId) void onRun(files, effectiveLessonId);
    else void onRun(files);
  }, [isRunning, effectiveLessonId, onRun, files]);

  const triggerSubmit = useCallback(() => {
    if (isRunning) return;
    if (effectiveLessonId) void onSubmit(files, effectiveLessonId);
    else void onSubmit(files);
  }, [isRunning, effectiveLessonId, onSubmit, files]);

  const handleResetStarter = () => {
    if (Object.keys(activeStarterFiles).length === 0) return;
    const next = { ...activeStarterFiles };
    setFiles(next);
    if (!next[activeFile]) {
      setActiveFile(pickInitialEntryFile(Object.keys(next)));
    }
    try {
      writeDraft(effectiveDraftKey, JSON.stringify(next));
    } catch {
      /* ignore */
    }
    setSavedLabel('Reset to starter');
    setLiveStatusMsg('Starter code restored');
  };

  const handleToggleSolution = async () => {
    if (compareMode) {
      setCompareMode(false);
      return;
    }
    if (effectiveSolutionFiles && effectiveSolutionFiles[activeFile]) {
      setCompareMode(true);
      return;
    }
    if (!onRevealSolution) return;
    setLoadingSolution(true);
    try {
      const revealed = await onRevealSolution(effectiveLessonId);
      if (revealed && Object.keys(revealed).length > 0) {
        setRevealedSolutions((prev) => ({ ...prev, [solutionKey]: revealed }));
        setCompareMode(true);
        setLiveStatusMsg('Comparing your code with the example solution');
      } else {
        toast.info('No example solution is available for this lesson.');
      }
    } catch (err: any) {
      toast.error(err?.message || 'Could not load example solution.');
    } finally {
      setLoadingSolution(false);
    }
  };

  const handleStuck = () => {
    setLeftTab(activeHints.length > 0 ? 'hints' : 'tutorial');
    if (hintsRevealed === 0 && activeHints.length > 0) {
      setHintsRevealed(1);
    }
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setMobilePane('brief');
    }
  };

  const handleWorkspaceKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      triggerSubmit();
    } else if ((e.metaKey || e.ctrlKey) && e.key === "'") {
      e.preventDefault();
      triggerRun();
    }
  };

  // Fallback roving tabindex arrow navigation for lesson switcher toolbar when focusgroup is unavailable
  const handleToolbarKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if ('focusGroup' in HTMLElement.prototype) return;
    const bar = e.currentTarget;
    const buttons = Array.from(bar.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
    const cur = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (cur === -1 || buttons.length === 0) return;
    let nextIdx: number | null = null;
    if (e.key === 'ArrowRight') nextIdx = (cur + 1) % buttons.length;
    else if (e.key === 'ArrowLeft') nextIdx = (cur - 1 + buttons.length) % buttons.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = buttons.length - 1;
    if (nextIdx !== null) {
      e.preventDefault();
      buttons.forEach((b, i) => {
        b.tabIndex = i === nextIdx ? 0 : -1;
      });
      buttons[nextIdx].focus();
    }
  };

  const catKey = runState.category && runState.category in CATEGORY_META ? runState.category : null;
  const catMeta = catKey ? CATEGORY_META[catKey] : null;
  const CatIcon = catMeta?.icon || Terminal;
  const checks = Array.isArray(runState.checks) ? runState.checks : [];
  const metrics = runState.metrics || {};

  const metricPills: Array<{ label: string; value: string }> = [];
  if (typeof metrics.requestsSent === 'number') {
    metricPills.push({ label: 'Requests sent', value: String(metrics.requestsSent) });
  }
  if (typeof metrics.duplicatesCreated === 'number') {
    metricPills.push({ label: 'Duplicates created', value: String(metrics.duplicatesCreated) });
  }
  if (typeof metrics.serverErrors === 'number') {
    metricPills.push({ label: 'Server errors', value: String(metrics.serverErrors) });
  }
  if (typeof metrics.confirmedPreCrash === 'number') {
    metricPills.push({ label: 'Pre-crash confirmed', value: String(metrics.confirmedPreCrash) });
  }
  if (typeof metrics.p95Ms === 'number') {
    metricPills.push({
      label: 'p95 latency',
      value: `${metrics.p95Ms} ms${typeof metrics.thresholdMs === 'number' ? ` (limit ${metrics.thresholdMs} ms)` : ''}`,
    });
  }

  const modShowShortDocs = workspaceConfig?.show_short_docs_tab ?? true;
  const modShowContract = (workspaceConfig?.show_contract_tab ?? showContractTab);
  const modShowHints = workspaceConfig?.show_hints_tab ?? true;
  const modShowTutorial = workspaceConfig?.show_tutorial_tab ?? true;
  const modShowNotes = workspaceConfig?.show_notes_tab ?? true;
  const modAllowSolutionReveal = workspaceConfig?.allow_solution_reveal ?? true;
  const modShowMacControls = workspaceConfig?.show_mac_controls ?? true;
  const modUnitLabel = workspaceConfig?.unit_label?.trim() || 'Lesson';
  const modUnitPrefix = modUnitLabel.toLowerCase().startsWith('ch')
    ? 'Ch'
    : modUnitLabel.toLowerCase().startsWith('p')
    ? 'P'
    : modUnitLabel.toLowerCase().startsWith('s')
    ? 'S'
    : 'L';
  const modSubmitLabel = workspaceConfig?.submit_label?.trim() || 'Submit';

  const visibleLeftTabs = useMemo(
    () =>
      [
        { id: 'instructions' as const, label: chapterCms.workspaceTabs?.instructions || 'Instructions' },
        ...(modShowShortDocs && (activeShortDocsMd?.trim() || activeVisualizer)
          ? [{ id: 'short_docs' as const, label: chapterCms.workspaceTabs?.shortDocs || 'Short Docs' }]
          : []),
        ...(modShowContract && activeContractMd
          ? [{ id: 'contract' as const, label: chapterCms.workspaceTabs?.contract || 'Contract' }]
          : []),
        ...(modShowHints
          ? [
              {
                id: 'hints' as const,
                label: `${chapterCms.workspaceTabs?.hints || 'Hints'}${activeHints.length > 0 ? ` (${activeHints.length})` : ''}`,
              },
            ]
          : []),
        ...(modShowTutorial && (activeTutorialMd || tutorialVideoUrl)
          ? [{ id: 'tutorial' as const, label: chapterCms.workspaceTabs?.tutorial || 'Tutorial' }]
          : []),
        ...(modShowNotes && chapterId
          ? [{ id: 'notes' as const, label: chapterCms.workspaceTabs?.notes || 'Notes' }]
          : []),
      ],
    [
      chapterCms.workspaceTabs,
      modShowShortDocs,
      activeShortDocsMd,
      activeVisualizer,
      modShowContract,
      activeContractMd,
      modShowHints,
      activeHints.length,
      modShowTutorial,
      activeTutorialMd,
      tutorialVideoUrl,
      modShowNotes,
      chapterId,
    ]
  );

  const handleLeftTabListKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const idx = visibleLeftTabs.findIndex((t) => t.id === leftTab);
    if (idx === -1) return;
    let nextIdx: number | null = null;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % visibleLeftTabs.length;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + visibleLeftTabs.length) % visibleLeftTabs.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = visibleLeftTabs.length - 1;
    if (nextIdx !== null) {
      e.preventDefault();
      const targetTab = visibleLeftTabs[nextIdx];
      setLeftTab(targetTab.id);
      const btn = document.getElementById(`${tabBaseId}-tab-${targetTab.id}`);
      btn?.focus();
      btn?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    }
  };

  const useStudyDocEngine = Boolean(
    activeDocBlocks?.length || activeDocConfig || isMultiLesson || (chapterId && !isGuest)
  );

  const renderLeftPanelBody = (isMobileVariant: boolean) => {
    const slotHostEl = isMobileVariant ? mobileDocToolbarHost : desktopDocToolbarHost;
    const slotHostSetter = isMobileVariant ? setMobileDocToolbarHost : setDesktopDocToolbarHost;
    return (
      <div className="flex h-full min-h-0 flex-col bg-card md:border-r border-border/80">
        {/* Docked study tools header directly ABOVE Instructions | Hints | Notes tabs (never stuck inside scroll body) */}
        <div
          ref={slotHostSetter}
          data-testid={isMobileVariant ? 'challenge-doc-tools-dock-mobile' : 'challenge-doc-tools-dock'}
          className={cn('shrink-0', (leftTab !== 'instructions' || !useStudyDocEngine) && 'hidden')}
        />

        {/* Scrollable single-row accessible tablist with progressive scroll-edge fade */}
      <div
        role="tablist"
        aria-label="Lesson and stage reference"
        onKeyDown={handleLeftTabListKeyDown}
        className="flex forge-tab-scroller shrink-0 items-center gap-1 border-b border-border px-2.5 sm:px-3 bg-background/60"
      >
        {visibleLeftTabs.map((tab) => {
          const selected = leftTab === tab.id;
          return (
            <button
              key={tab.id}
              id={`${tabBaseId}-tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={(e) => {
                setLeftTab(tab.id);
                e.currentTarget.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
              }}
              className={cn(
                'relative shrink-0 snap-start min-h-11 px-3 text-sm font-semibold whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                selected
                  ? 'text-primary after:absolute after:inset-x-1 after:bottom-0 after:border-b-[3px] after:border-primary'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Tab panel content */}
      <div
        role="tabpanel"
        aria-labelledby={`${tabBaseId}-tab-${leftTab}`}
        tabIndex={0}
        className="min-h-0 flex-1 overflow-y-visible md:overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-5 focus:outline-none"
      >
        {leftTab === 'instructions' && (
          <div className="space-y-5">
            {activeLesson && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-3">
                <div className="min-w-0">
                  <p className="text-[13px] font-semibold text-primary tabular-nums">
                    {modUnitLabel} {activeLessonIndex + 1} of {lessons.length}
                    {(activeLesson as { topic_tag?: string; concept_tag?: string }).topic_tag ||
                    activeLesson.concept_tag
                      ? ` · ${(activeLesson as { topic_tag?: string; concept_tag?: string }).topic_tag || activeLesson.concept_tag}`
                      : ''}
                  </p>
                  <h3 className="font-display text-base font-bold text-foreground">
                    {activeLesson.title}
                  </h3>
                </div>
                {passedLessonIds.includes(activeLesson.id) && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-success/15 px-2.5 py-1 text-[13px] font-semibold text-success-text">
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Passed
                  </span>
                )}
              </div>
            )}

            {useStudyDocEngine ? (
              <DocSection
                markdown={activeInstructionsMd}
                docConfig={{
                  label: activeLesson?.title || title,
                  show_toc: false,
                  show_font_controls: true,
                  show_reading_time: true,
                  show_key_terms: true,
                  allow_markdown_try_it: true,
                  ...(activeDocConfig || {}),
                }}
                docBlocks={activeDocBlocks}
                chapterId={!isGuest ? chapterId : undefined}
                chapterTitle={chapterTitle || title}
                stepId={docStepId ? `${docStepId}:${activeLesson?.id || 'main'}` : undefined}
                courseId={courseId}
                hideDesktopToc
                embedded
                toolbarHostEl={slotHostEl}
              />
            ) : (
              <DocsMarkdown content={activeInstructionsMd} />
            )}

            {activeAssignmentMd && (
              <section aria-label="Your mission" className="border-t border-border pt-4 space-y-2.5">
                <p className="inline-flex items-center gap-1.5 text-[14px] font-bold text-foreground">
                  <Sparkles className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />
                  Your Mission
                </p>
                <DocsMarkdown content={activeAssignmentMd} />
              </section>
            )}
            {extraLeftPanel}
          </div>
        )}

        {leftTab === 'short_docs' && (activeShortDocsMd?.trim() || activeVisualizer) && (
          <div className="space-y-5">
            {activeVisualizer && (
              <VisualizerSection
                url={activeVisualizer.url}
                task={activeVisualizer.task}
                notes={activeVisualizer.notes}
                title={activeVisualizer.title}
                frames={activeVisualizer.frames}
              />
            )}
            {activeShortDocsMd?.trim() && <DocsMarkdown content={activeShortDocsMd} />}
          </div>
        )}

        {leftTab === 'contract' && showContractTab && activeContractMd && (
          <div className="space-y-4">
            {safetyDisclaimer && (
              <p className="rounded-lg border border-border bg-secondary/60 px-3.5 py-2.5 text-[13px] font-semibold text-foreground">
                {safetyDisclaimer}
              </p>
            )}
            <DocsMarkdown content={activeContractMd} />
          </div>
        )}

        {leftTab === 'hints' && (
          <div className="space-y-4">
            <div className="space-y-1">
              <h3 className="font-display text-base font-semibold text-foreground">Progressive Hints</h3>
              <p className="text-sm text-muted-foreground">
                Reveal one clue at a time without losing your editor code.
              </p>
            </div>
            {activeHints.length === 0 ? (
              <p className="text-sm text-muted-foreground">No extra hints configured for this step.</p>
            ) : (
              <div className="space-y-3">
                {activeHints.slice(0, hintsRevealed).map((hint, i) => (
                  <div key={i} className="rounded-xl border border-border bg-secondary/40 p-3.5 text-sm leading-6 text-foreground">
                    <p className="text-[13px] font-semibold text-primary mb-1">Hint {i + 1}</p>
                    <DocsMarkdown content={hint} />
                  </div>
                ))}
                {hintsRevealed < activeHints.length && (
                  <button
                    type="button"
                    onClick={() => setHintsRevealed((n) => Math.min(n + 1, activeHints.length))}
                    className="min-h-11 rounded-full border border-border px-4 text-sm font-semibold text-primary hover:bg-secondary transition-colors"
                  >
                    Reveal hint {hintsRevealed + 1} of {activeHints.length}
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {leftTab === 'tutorial' && (
          <div className="space-y-4">
            {tutorialVideoUrl && (
              <div className="aspect-video overflow-hidden rounded-xl border border-border bg-secondary">
                <iframe
                  title={`${title} tutorial`}
                  src={tutorialVideoUrl}
                  className="h-full w-full"
                  allowFullScreen
                />
              </div>
            )}
            {activeTutorialMd ? (
              <DocsMarkdown content={activeTutorialMd} />
            ) : (
              <p className="text-sm text-muted-foreground">Read the Contract tab and check starter comments in the editor.</p>
            )}
          </div>
        )}

        {leftTab === 'notes' && chapterId && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-base font-bold text-foreground">My Chapter Notes</h3>
                <p className="text-[13px] text-muted-foreground">
                  {isGuest
                    ? 'Saved in this browser while previewing. Sign in anytime to sync your Folio.'
                    : 'Synced to your Forge Folio notebook for quick revision.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSpellbookOpen(true)}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-border px-3.5 text-[13px] font-semibold text-foreground hover:bg-secondary"
              >
                <BookOpen className="h-4 w-4 text-primary" aria-hidden="true" />
                Open Folio
              </button>
            </div>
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
              value={noteDraft}
              onChange={(e) => setNoteDraft(e.target.value)}
              rows={9}
              placeholder='Write down key rules, "aha!" moments, or lines you want to remember…'
              aria-label="Chapter study notes"
              className="text-sm leading-6"
            />
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={!noteReady || saveNotesMutation.isPending}
                onClick={() => saveNotesMutation.mutate(noteDraft)}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-ink px-4 text-sm font-semibold text-ink-foreground hover:opacity-90 disabled:opacity-60"
              >
                <Save className="h-4 w-4" aria-hidden="true" />
                {saveNotesMutation.isPending ? 'Saving…' : 'Save notes'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
    );
  };

  const canCompare = Boolean(
    effectiveSolutionFiles && Object.keys(effectiveSolutionFiles).length > 0 && effectiveSolutionFiles[activeFile]
  );
  const canToggleSolution = Boolean(modAllowSolutionReveal && (canCompare || (activeHasSolution && onRevealSolution)));

  const editorPanelBody = (
    <div className="flex h-full min-h-0 flex-col bg-card">
      {/* Multi-file tab bar + solution compare/reset controls */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border bg-background/70 px-2.5">
        <div role="tablist" aria-label="Source files" className="flex items-center gap-1 overflow-x-auto hide-scrollbar">
          {fileNames.map((fileName) => {
            const selected = fileName === activeFile;
            const locked = activeReadOnlyFiles.includes(fileName);
            return (
              <button
                key={fileName}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setActiveFile(fileName)}
                className={cn(
                  'relative inline-flex shrink-0 min-h-11 items-center gap-1.5 px-3 font-mono text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  selected
                    ? 'text-primary font-semibold after:absolute after:inset-x-1 after:bottom-0 after:border-b-[3px] after:border-primary'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                <FileCode2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{fileName}</span>
                {locked && <Lock className="h-3 w-3 shrink-0 text-muted-foreground" aria-label="Read only" />}
              </button>
            );
          })}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {canToggleSolution && (
            <button
              type="button"
              disabled={loadingSolution}
              onClick={() => void handleToggleSolution()}
              className={cn(
                'inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3 text-[13px] font-semibold transition-colors',
                compareMode
                  ? 'bg-primary/15 text-primary'
                  : 'text-muted-foreground hover:bg-secondary hover:text-foreground'
              )}
            >
              {compareMode ? <EyeOff className="h-4 w-4 shrink-0" aria-hidden="true" /> : <Eye className="h-4 w-4 shrink-0" aria-hidden="true" />}
              <span>{loadingSolution ? 'Loading…' : compareMode ? 'Exit compare' : 'Solution'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleResetStarter}
            title="Reset code to starter files"
            aria-label="Reset code to starter files"
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-muted-foreground hover:bg-secondary hover:text-foreground"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Editor surface */}
      <div className="min-h-0 flex-1">
        {compareMode && canCompare && effectiveSolutionFiles ? (
          <DiffEditor
            height="100%"
            language={inferMonacoLanguage(activeFile, language)}
            original={files[activeFile] || ''}
            modified={effectiveSolutionFiles[activeFile] || ''}
            theme={theme === 'dark' ? 'vs-dark' : 'vs'}
            options={{
              readOnly: true,
              renderSideBySide: true,
              minimap: { enabled: false },
              fontSize: 13,
              scrollBeyondLastLine: false,
            }}
          />
        ) : (
          <Editor
            height="100%"
            path={`${effectiveDraftKey}/${activeFile}`}
            language={inferMonacoLanguage(activeFile, language)}
            value={files[activeFile] ?? ''}
            onChange={handleCodeChange}
            theme={theme === 'dark' ? 'vs-dark' : 'vs'}
            options={{
              readOnly: activeReadOnlyFiles.includes(activeFile),
              minimap: { enabled: false },
              fontSize: 14,
              lineHeight: 22,
              tabSize: 2,
              scrollBeyondLastLine: false,
              automaticLayout: true,
              padding: { top: 12, bottom: 12 },
            }}
          />
        )}
      </div>
    </div>
  );

  const outputPanelBody = (
    <div className="flex h-full min-h-0 flex-col border-t border-border bg-card">
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border px-4 py-2 bg-background/50">
        <div className="flex items-center gap-2 min-w-0">
          <CatIcon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span className="text-sm font-semibold text-foreground">Test Output</span>
          {catMeta && (
            <span
              className={cn(
                'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[13px] font-semibold',
                catMeta.className
              )}
            >
              {catMeta.label}
            </span>
          )}
          {typeof runState.executionTimeMs === 'number' && runState.executionTimeMs > 0 && (
            <span className="text-[13px] text-muted-foreground tabular-nums">
              {runState.executionTimeMs} ms
            </span>
          )}
        </div>

        {(runState.logs || liveLogLines.length > 0) && (
          <button
            type="button"
            onClick={() => setShowRawLogs((s) => !s)}
            className="min-h-11 rounded-lg px-2.5 text-[13px] font-semibold text-primary hover:bg-secondary transition-colors"
          >
            {showRawLogs ? 'Hide raw logs' : 'View logs'}
          </button>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 space-y-3">
        {isRunning && (
          <div role="status" className="rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm text-foreground">
            Running inside isolated Forge test container…
            {liveLogLines.length > 0 && (
              <pre className="mt-2 max-h-28 overflow-y-auto font-mono text-[13px] text-muted-foreground whitespace-pre-wrap">
                {liveLogLines.slice(-12).join('\n')}
              </pre>
            )}
          </div>
        )}

        {!isRunning && runState.status === 'idle' && (
          <p className="text-sm text-muted-foreground">
            Click <strong>Run</strong> for quick feedback or <strong>Submit</strong> to record an attempt and check progress on the server.
          </p>
        )}

        {!isRunning && runState.summary && (
          <p className="text-sm font-semibold text-foreground">{runState.summary}</p>
        )}

        {metricPills.length > 0 && (
          <dl className="grid grid-cols-2 sm:grid-cols-4 gap-2 border-y border-border py-2.5">
            {metricPills.map((m) => (
              <div key={m.label}>
                <dt className="text-[13px] text-muted-foreground">{m.label}</dt>
                <dd className="text-sm font-bold text-foreground tabular-nums">{m.value}</dd>
              </div>
            ))}
          </dl>
        )}

        {checks.length > 0 && (
          <ul className="divide-y divide-border rounded-xl border border-border overflow-hidden">
            {checks.map((chk, idx) => (
              <li key={`${chk.name}-${idx}`} className="bg-background/60 px-3.5 py-2.5 text-sm space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-foreground flex items-center gap-1.5">
                    {chk.passed ? (
                      <CheckCircle2 className="h-4 w-4 text-success-text shrink-0" aria-hidden="true" />
                    ) : (
                      <XCircle className="h-4 w-4 text-error shrink-0" aria-hidden="true" />
                    )}
                    <span className="font-mono text-[13px]">{chk.name}</span>
                  </span>
                  <span
                    className={cn(
                      'text-[13px] font-semibold',
                      chk.passed ? 'text-success-text' : 'text-error'
                    )}
                  >
                    {chk.passed ? 'Pass' : 'Fail'}
                  </span>
                </div>
                {!chk.passed && (
                  <dl className="grid gap-1 text-[13px] text-muted-foreground pt-1">
                    <div>
                      <dt className="inline font-semibold text-foreground">Sent: </dt>
                      <dd className="inline font-mono">{chk.sent}</dd>
                    </div>
                    <div>
                      <dt className="inline font-semibold text-foreground">Expected: </dt>
                      <dd className="inline font-mono text-success-text">{chk.expected}</dd>
                    </div>
                    <div>
                      <dt className="inline font-semibold text-foreground">Actual: </dt>
                      <dd className="inline font-mono text-error break-all">{chk.actual}</dd>
                    </div>
                  </dl>
                )}
              </li>
            ))}
          </ul>
        )}

        {(showRawLogs || (runState.category === 'compile_error' && runState.logs)) && (
          <pre className="overflow-x-auto rounded-lg border border-border bg-background p-3 font-mono text-[13px] leading-5 text-foreground whitespace-pre-wrap">
            {runState.logs || liveLogLines.join('\n')}
          </pre>
        )}
      </div>
    </div>
  );

  const modifiedFilesCount = useMemo(
    () => fileNames.filter((name) => (files[name] ?? '') !== (activeStarterFiles[name] ?? '')).length,
    [fileNames, files, activeStarterFiles]
  );

  const totalDraftLines = useMemo(
    () => Object.values(files).reduce((sum, src) => sum + (src ? src.split('\n').length : 0), 0),
    [files]
  );

  const briefHighlights = useMemo(
    () => extractBriefHighlights(activeContractMd || activeInstructionsMd),
    [activeContractMd, activeInstructionsMd]
  );

  const slideTitles = useMemo(
    () => [
      'Draft & Quick Test',
      activeHints.length > 0 ? `Hints (${hintsRevealed}/${activeHints.length})` : 'Guided Tips',
      activeContractMd ? 'Contract & Rules' : 'Instructions Summary',
      'Workspace Controls & Shortcuts',
    ],
    [activeContractMd, activeHints.length, hintsRevealed]
  );

  const goToMinimizedSlide = useCallback(
    (rawIndex: number) => {
      const total = slideTitles.length;
      const wrapped = ((rawIndex % total) + total) % total;
      pendingSlideRef.current = wrapped;
      setMinimizedSlide(wrapped);
      setMinimizedStatus(`Slide ${wrapped + 1} of ${total}: ${slideTitles[wrapped]}`);
      const track = carouselTrackRef.current;
      if (track) {
        const targetChild = track.children[wrapped] as HTMLElement | undefined;
        const targetLeft = targetChild ? targetChild.offsetLeft : wrapped * track.clientWidth;
        if (typeof track.scrollTo === 'function') {
          const prefersReduced =
            typeof window !== 'undefined' &&
            typeof window.matchMedia === 'function' &&
            window.matchMedia('(prefers-reduced-motion: reduce)').matches;
          track.scrollTo({
            left: targetLeft,
            behavior: prefersReduced ? 'auto' : 'smooth',
          });
        } else {
          track.scrollLeft = targetLeft;
        }
      }
      if (carouselSettleTimerRef.current) window.clearTimeout(carouselSettleTimerRef.current);
      carouselSettleTimerRef.current = window.setTimeout(() => {
        pendingSlideRef.current = null;
        carouselSettleTimerRef.current = null;
      }, 360);
    },
    [slideTitles]
  );

  const handleCarouselScroll = useCallback(() => {
    if (pendingSlideRef.current !== null) return;
    const track = carouselTrackRef.current;
    if (!track || track.clientWidth <= 0) return;
    const idx = Math.max(0, Math.min(slideTitles.length - 1, Math.round(track.scrollLeft / track.clientWidth)));
    setMinimizedSlide((prev) => {
      if (prev !== idx) {
        setMinimizedStatus(`Slide ${idx + 1} of ${slideTitles.length}: ${slideTitles[idx]}`);
      }
      return idx;
    });
  }, [slideTitles]);

  useEffect(() => {
    return () => {
      if (carouselSettleTimerRef.current) window.clearTimeout(carouselSettleTimerRef.current);
    };
  }, []);

  const handleWorkspaceClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!autoExpandOnInteract || windowMode !== 'inline' || manualDismissedRef.current) return;
    if (e.target instanceof Element && e.target.closest('[data-window-control="true"]')) return;
    morphToWindowMode('fullscreen', false);
  };

  if (windowMode === 'minimized') {
    const macRestoreControls = (
      <div
        data-window-control="true"
        role="group"
        aria-label="Workspace window controls"
        className="flex items-center gap-2 rounded-full border border-border/80 bg-secondary/70 px-2.5 py-1.5 shrink-0"
      >
        <button
          type="button"
          onClick={() => morphToWindowMode('inline', true)}
          title="Restore inline view"
          aria-label="Restore inline view"
          className="forge-touch-target group inline-flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[#febc2e] text-[#5c3c00] hover:scale-110 transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Minus className="h-2.5 w-2.5" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => morphToWindowMode('fullscreen', false)}
          title="Maximize to full screen IDE"
          aria-label="Maximize to full screen"
          className="forge-touch-target group inline-flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[#28c840] text-[#004d0e] hover:scale-110 transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Maximize2 className="h-2 w-2" aria-hidden="true" />
        </button>
      </div>
    );

    return (
      <>
        {/* Rich minimized inline card with quick-deck carousel */}
        <div
          data-testid="challenge-minimized-banner"
          className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm"
        >
          {/* Minimized Header — Mac controls shifted cleanly to top-right away from left navigation bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-5 py-3.5 bg-background/80">
            <div className="flex items-center gap-3 min-w-0">
              <span
                className={cn(
                  'h-2.5 w-2.5 rounded-full shrink-0',
                  runState.status === 'passed'
                    ? 'bg-success'
                    : runState.status === 'failed'
                    ? 'bg-destructive'
                    : isRunning
                    ? 'bg-learn animate-pulse'
                    : 'bg-primary'
                )}
                aria-hidden="true"
              />
              <div className="min-w-0">
                <p className="font-display text-sm sm:text-base font-bold text-foreground truncate">{title}</p>
                <p className="text-[13px] text-muted-foreground tabular-nums">
                  IDE minimized · {modifiedFilesCount > 0 ? `${modifiedFilesCount} file edited` : `${fileNames.length} starter file`} · {savedLabel}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => morphToWindowMode('inline', true)}
                className="forge-press inline-flex min-h-11 items-center rounded-full border border-border px-4 text-[13px] font-semibold text-foreground hover:bg-secondary"
              >
                Restore inline
              </button>
              <button
                type="button"
                onClick={() => morphToWindowMode('fullscreen', false)}
                className="forge-press inline-flex min-h-11 items-center gap-1.5 rounded-full bg-ink px-4 text-[13px] font-semibold text-ink-foreground hover:opacity-90"
              >
                <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                Maximize Fullscreen
              </button>
              {macRestoreControls}
            </div>
          </div>

          {/* Interactive Minimized Quick-Deck Carousel */}
          <section
            aria-roledescription="carousel"
            aria-label="Minimized workspace deck"
            className="border-t border-border/75 bg-secondary/20 px-4 sm:px-5 py-4 space-y-3"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <Sparkles className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                <p className="text-[13px] font-semibold text-foreground truncate">
                  {slideTitles[minimizedSlide]}
                </p>
                <span className="text-[13px] text-muted-foreground tabular-nums shrink-0">
                  {minimizedSlide + 1} of {slideTitles.length}
                </span>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => goToMinimizedSlide(minimizedSlide - 1)}
                  aria-label="Previous slide"
                  className="forge-press inline-flex h-11 w-11 items-center justify-center rounded-full border border-border bg-card text-foreground hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => goToMinimizedSlide(minimizedSlide + 1)}
                  aria-label="Next slide"
                  className="forge-press inline-flex h-11 w-11 items-center justify-center rounded-full border border-border bg-card text-foreground hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div
              ref={carouselTrackRef}
              tabIndex={0}
              role="group"
              aria-label="Slides"
              onScroll={handleCarouselScroll}
              className="flex overflow-x-auto snap-x snap-mandatory overscroll-x-contain hide-scrollbar rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {/* Slide 1: Draft Status & Quick Action */}
              <div
                role="group"
                aria-roledescription="slide"
                aria-label={`1 of ${slideTitles.length}`}
                className="flex-[0_0_100%] snap-center min-w-0 rounded-xl border border-border/80 bg-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-[13px] font-semibold tabular-nums">
                    <span className="inline-flex items-center gap-1.5 text-foreground">
                      <FileCode2 className="h-4 w-4 text-primary" aria-hidden="true" />
                      {modifiedFilesCount}/{fileNames.length} modified · {totalDraftLines} lines
                    </span>
                    <span
                      className={cn(
                        'rounded-full px-2.5 py-0.5 text-[13px] font-semibold',
                        runState.status === 'passed'
                          ? 'bg-success/15 text-success-text'
                          : runState.status === 'failed'
                          ? 'bg-destructive/15 text-destructive'
                          : 'bg-secondary text-muted-foreground'
                      )}
                    >
                      {runState.status === 'passed'
                        ? 'Latest check passed'
                        : runState.status === 'failed'
                        ? 'Checks need a fix'
                        : isRunning
                        ? 'Running tests…'
                        : 'Ready to run'}
                    </span>
                  </div>
                  <p className="text-sm text-muted-foreground line-clamp-2">
                    {runState.summary || 'Your code edits remain safely saved in this chapter workspace.'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={isRunning}
                    onClick={triggerRun}
                    className="forge-press inline-flex min-h-11 items-center gap-1.5 rounded-full border border-border bg-background px-4 text-[13px] font-semibold text-foreground hover:bg-secondary disabled:opacity-50"
                  >
                    <Play className="h-3.5 w-3.5" aria-hidden="true" />
                    {isRunning ? 'Running…' : 'Run check'}
                  </button>
                  <button
                    type="button"
                    onClick={() => morphToWindowMode('inline', true)}
                    className="forge-press inline-flex min-h-11 items-center gap-1.5 rounded-full border border-primary/40 bg-primary/10 px-4 text-[13px] font-semibold text-primary hover:bg-primary/15"
                  >
                    Edit code
                  </button>
                </div>
              </div>

              {/* Slide 2: Hints & Debug Clues */}
              <div
                role="group"
                aria-roledescription="slide"
                aria-label={`2 of ${slideTitles.length}`}
                className="flex-[0_0_100%] snap-center min-w-0 rounded-xl border border-border/80 bg-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1.5 min-w-0">
                  <p className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-reward-text">
                    <Lightbulb className="h-4 w-4 shrink-0" aria-hidden="true" />
                    {activeHints.length > 0
                      ? hintsRevealed > 0
                        ? `Hint ${hintsRevealed} of ${activeHints.length}`
                        : `${activeHints.length} progressive hints available`
                      : 'Self-guided challenge'}
                  </p>
                  <p className="text-sm text-foreground leading-relaxed line-clamp-3">
                    {activeHints.length === 0
                      ? 'Check the Requirements and Contract tabs inside the editor for edge cases and exact return formats.'
                      : hintsRevealed > 0
                      ? activeHints[hintsRevealed - 1]
                      : 'Stuck on an edge case? Reveal the first hint here without expanding the editor.'}
                  </p>
                </div>
                {activeHints.length > 0 && hintsRevealed < activeHints.length && (
                  <button
                    type="button"
                    onClick={() => setHintsRevealed((c) => Math.min(activeHints.length, c + 1))}
                    className="forge-press inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border border-border bg-background px-4 text-[13px] font-semibold text-foreground hover:bg-secondary"
                  >
                    <HelpCircle className="h-4 w-4 text-primary" aria-hidden="true" />
                    {hintsRevealed === 0 ? 'Reveal Hint 1' : `Reveal Hint ${hintsRevealed + 1}`}
                  </button>
                )}
              </div>

              {/* Slide 3: Contract & Edge-Case Brief */}
              <div
                role="group"
                aria-roledescription="slide"
                aria-label={`3 of ${slideTitles.length}`}
                className="flex-[0_0_100%] snap-center min-w-0 rounded-xl border border-border/80 bg-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-2 min-w-0 flex-1">
                  <p className="text-[13px] font-semibold text-foreground">
                    {activeContractMd ? 'Key API & Contract Rules' : 'Key Objective Summary'}
                  </p>
                  {briefHighlights.length > 0 ? (
                    <ul className="grid gap-1.5 sm:grid-cols-2 text-[13px] text-muted-foreground">
                      {briefHighlights.map((line, i) => (
                        <li key={i} className="flex items-start gap-1.5 min-w-0">
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-primary mt-0.5" aria-hidden="true" />
                          <span className="line-clamp-2">{line}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      Open the brief tab anytime to review required signatures and test expectations.
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setLeftTab(activeContractMd ? 'contract' : 'instructions');
                    morphToWindowMode('inline', true);
                  }}
                  className="forge-press inline-flex min-h-11 shrink-0 items-center rounded-full border border-border bg-background px-4 text-[13px] font-semibold text-foreground hover:bg-secondary"
                >
                  Open Brief
                </button>
              </div>

              {/* Slide 4: IDE Controls & Keyboard Shortcuts */}
              <div
                role="group"
                aria-roledescription="slide"
                aria-label={`4 of ${slideTitles.length}`}
                className="flex-[0_0_100%] snap-center min-w-0 rounded-xl border border-border/80 bg-card p-4 space-y-2.5"
              >
                <div className="flex items-center gap-2 text-[13px] font-semibold text-foreground">
                  <Keyboard className="h-4 w-4 text-primary" aria-hidden="true" />
                  Quick IDE Shortcuts & Tips
                </div>
                <div className="grid gap-2.5 sm:grid-cols-3 text-[13px]">
                  <div className="rounded-lg border border-border/70 bg-secondary/40 px-3 py-2">
                    <span className="font-mono font-semibold text-foreground">Esc</span>
                    <p className="text-muted-foreground mt-0.5">Exit fullscreen cleanly back to inline view.</p>
                  </div>
                  <div className="rounded-lg border border-border/70 bg-secondary/40 px-3 py-2">
                    <span className="font-semibold text-foreground">Top-right Mac controls</span>
                    <p className="text-muted-foreground mt-0.5">Amber minimizes IDE; green maximizes edge-to-edge.</p>
                  </div>
                  <div className="rounded-lg border border-border/70 bg-secondary/40 px-3 py-2">
                    <span className="font-semibold text-foreground">Local draft safety</span>
                    <p className="text-muted-foreground mt-0.5">Edits persist automatically across page reloads.</p>
                  </div>
                </div>
              </div>
            </div>

            <p className="sr-only" role="status" aria-live="polite">
              {minimizedStatus}
            </p>

            {/* Accessible Carousel Marker Dots (shape + contrast delta + 44px touch wrappers) */}
            <nav aria-label="Choose a slide" className="flex items-center justify-center gap-1 pt-0.5">
              {slideTitles.map((label, idx) => {
                const active = minimizedSlide === idx;
                return (
                  <button
                    key={label}
                    type="button"
                    aria-label={`Go to slide ${idx + 1}: ${label}`}
                    aria-current={active ? 'true' : undefined}
                    onClick={() => goToMinimizedSlide(idx)}
                    className="inline-flex min-h-11 min-w-7 items-center justify-center px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-full"
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        'block h-2 rounded-full transition-all duration-200',
                        active ? 'w-7 bg-primary ring-2 ring-primary/25' : 'w-2 bg-muted-foreground/35 hover:bg-muted-foreground/60'
                      )}
                    />
                  </button>
                );
              })}
            </nav>
          </section>
        </div>

        {/* Floating macOS-style minimized dock pill (portaled to body when DOM exists) */}
        {typeof document !== 'undefined' &&
          createPortal(
            <div
              data-testid="challenge-dock-pill"
              className="fixed bottom-4 sm:bottom-5 right-4 sm:right-5 z-[75] flex items-center gap-2.5 rounded-full border border-border bg-card/95 px-3.5 py-1.5 shadow-2xl backdrop-blur-md"
            >
              <span
                className={cn(
                  'h-2.5 w-2.5 rounded-full shrink-0',
                  runState.status === 'passed'
                    ? 'bg-success'
                    : isRunning
                    ? 'bg-learn animate-pulse'
                    : 'bg-primary'
                )}
                aria-hidden="true"
              />
              <button
                type="button"
                onClick={() => morphToWindowMode('inline', true)}
                title="Restore inline IDE"
                className="min-h-11 inline-flex items-center text-[13px] font-semibold text-foreground hover:text-primary truncate max-w-[180px]"
              >
                Resume: {title}
              </button>
              <button
                type="button"
                onClick={() => morphToWindowMode('fullscreen', false)}
                title="Maximize fullscreen IDE"
                aria-label="Restore fullscreen IDE"
                className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-[#28c840] text-[#004d0e] hover:scale-105 transition-transform"
              >
                <Maximize2 className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => morphToWindowMode('inline', true)}
                title="Restore inline view"
                aria-label="Restore inline view"
                className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-[#febc2e] text-[#5c3c00] hover:scale-105 transition-transform"
              >
                <Minus className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>,
            document.body
          )}
      </>
    );
  }

  const workspaceShell = (
    <div
      ref={shellRef}
      tabIndex={-1}
      data-testid="challenge-split-workspace"
      data-window-mode={windowMode}
      onClick={handleWorkspaceClick}
      onKeyDown={handleWorkspaceKeyDown}
      className={cn(
        'flex flex-col min-w-0 bg-card overflow-hidden transition-[border-radius,box-shadow] duration-200 focus:outline-none',
        windowMode === 'fullscreen'
          ? 'fixed inset-0 z-[70] h-dvh w-screen rounded-none border-0 bg-background'
          : windowMode === 'windowed'
          ? 'fixed inset-3 sm:inset-6 lg:inset-8 z-[70] rounded-2xl border border-border shadow-2xl'
          : 'rounded-2xl border border-border',
        className
      )}
    >
      {/* Boot.dev-inspired Unified Top HUD Bar (Strictly 2 Mac controls placed on top-right away from left navigation bar) */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-background/95 px-3 sm:px-4 py-2 shrink-0">
        <div className="flex w-full sm:w-auto sm:flex-1 items-center gap-2.5 sm:gap-3 min-w-[160px]">
          <div className="min-w-0 flex-1">
            {headingLevel === 1 ? (
              <h1 className="font-display text-sm sm:text-base font-bold text-foreground truncate">{title}</h1>
            ) : (
              <h2 className="font-display text-sm sm:text-base font-bold text-foreground truncate">{title}</h2>
            )}
            {subtitle && !isExpanded && (
              <p className="hidden sm:block text-[13px] text-muted-foreground truncate">{subtitle}</p>
            )}
          </div>

          {(isExpanded || showInlineOrbs) && orbNodes && orbNodes.length > 0 && (
            <ProgressOrbsRail
              nodes={orbNodes}
              onSelect={onSelectOrb}
              className="hidden 2xl:flex shrink-0"
              ariaLabel="Chapter steps"
            />
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <span className="hidden md:inline text-[13px] text-muted-foreground tabular-nums">
            {savingDraft ? 'Saving draft…' : savedLabel}
          </span>
          {xpLabel && (
            <span className="rounded-full bg-learn/20 px-2.5 py-1 text-[13px] font-semibold text-reward-text tabular-nums">
              {xpLabel}
            </span>
          )}
          {chapterId && modShowNotes && (
            <button
              type="button"
              data-window-control="true"
              onClick={(e) => {
                e.stopPropagation();
                setLeftTab('notes');
                if (typeof window !== 'undefined' && window.innerWidth < 768) {
                  setMobilePane('brief');
                }
              }}
              className={cn(
                'inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3 text-[13px] sm:text-sm font-semibold transition-colors',
                leftTab === 'notes'
                  ? 'border-primary/50 bg-primary/10 text-primary'
                  : 'border-border text-foreground hover:bg-secondary'
              )}
            >
              <NotebookPen className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">Notes</span>
            </button>
          )}
          <button
            type="button"
            data-window-control="true"
            onClick={(e) => {
              e.stopPropagation();
              handleStuck();
            }}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-border px-3 text-[13px] sm:text-sm font-semibold text-foreground hover:bg-secondary transition-colors"
          >
            <HelpCircle className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />
            <span>Stuck?</span>
          </button>
          <button
            type="button"
            data-window-control="true"
            onClick={(e) => {
              e.stopPropagation();
              setSpellbookOpen(true);
            }}
            title="Open Forge Folio (Pattern Cards & Notes)"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-border px-3 text-[13px] sm:text-sm font-semibold text-foreground hover:bg-secondary transition-colors"
          >
            <BookMarked className="h-4 w-4 text-reward-text shrink-0" aria-hidden="true" />
            <span>Folio</span>
          </button>
          {/* Floating Windowed macOS frame toggle (separate from 2 Mac traffic-light controls) */}
          <button
            type="button"
            data-window-control="true"
            onClick={(e) => {
              e.stopPropagation();
              if (windowMode === 'windowed') morphToWindowMode('inline', true);
              else morphToWindowMode('windowed', false);
            }}
            title={windowMode === 'windowed' ? 'Dock IDE back inline' : 'Float IDE in Mac window'}
            aria-label={windowMode === 'windowed' ? 'Dock IDE back inline' : 'Float IDE in Mac window'}
            className={cn(
              'hidden md:inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border transition-colors',
              windowMode === 'windowed'
                ? 'border-primary/50 bg-primary/10 text-primary'
                : 'border-border text-muted-foreground hover:bg-secondary hover:text-foreground'
            )}
          >
            <PanelTop className="h-4 w-4" aria-hidden="true" />
          </button>
          {/* Dedicated 44px mobile touch expand/exit toggle */}
          <button
            type="button"
            data-window-control="true"
            onClick={(e) => {
              e.stopPropagation();
              if (windowMode === 'fullscreen') morphToWindowMode('inline', true);
              else morphToWindowMode('fullscreen', false);
            }}
            aria-label={windowMode === 'fullscreen' ? 'Exit fullscreen IDE' : 'Open fullscreen IDE'}
            className="md:hidden inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-border text-foreground hover:bg-secondary transition-colors"
          >
            {windowMode === 'fullscreen' ? (
              <Minimize2 className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Maximize2 className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
          {headerActions}

          {isExpanded && stepNav && (stepNav.onPrev || stepNav.onNext) && (
            <div data-window-control="true" onClick={(e) => e.stopPropagation()} className="flex items-center gap-1">
              <button
                type="button"
                disabled={!stepNav.onPrev}
                onClick={stepNav.onPrev}
                title={stepNav.prevLabel || 'Previous step'}
                aria-label={stepNav.prevLabel || 'Previous step'}
                className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-border text-foreground hover:bg-secondary disabled:opacity-40 transition-colors"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                disabled={!stepNav.onNext}
                onClick={stepNav.onNext}
                title={stepNav.nextLabel || 'Next step'}
                aria-label={stepNav.nextLabel || 'Next step'}
                className={cn(
                  'inline-flex h-11 w-11 items-center justify-center rounded-full border transition-colors disabled:opacity-40',
                  runState.status === 'passed' && stepNav.onNext
                    ? 'border-learn bg-learn text-[#171A35] shadow-sm hover:opacity-90'
                    : 'border-border text-foreground hover:bg-secondary'
                )}
              >
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )}

          {/* Two Mac Controls ONLY on far-right HUD edge: Amber (Minimize) + Green (Maximize/Restore) */}
          {modShowMacControls && (
            <div
              data-window-control="true"
              onClick={(e) => e.stopPropagation()}
              className="flex items-center gap-2 rounded-full border border-border/80 bg-secondary/70 px-2.5 py-1.5 shrink-0"
              role="group"
              aria-label="Workspace window controls"
            >
              <button
                type="button"
                onClick={() => morphToWindowMode('minimized')}
                title="Minimize Challenge IDE"
                aria-label="Minimize Challenge IDE"
                className="forge-touch-target group inline-flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[#febc2e] text-[#5c3c00] transition-transform hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Minus className="h-2.5 w-2.5 opacity-0 group-hover:opacity-100 transition-opacity" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => {
                  if (windowMode === 'fullscreen') {
                    morphToWindowMode('inline', true);
                  } else {
                    morphToWindowMode('fullscreen', false);
                  }
                }}
                title={windowMode === 'fullscreen' ? 'Restore inline view' : 'Maximize to full screen'}
                aria-label={windowMode === 'fullscreen' ? 'Restore inline view' : 'Maximize to full screen'}
                className="forge-touch-target group inline-flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[#28c840] text-[#004d0e] transition-transform hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {windowMode === 'fullscreen' ? (
                  <Minimize2 className="h-2 w-2 opacity-0 group-hover:opacity-100 transition-opacity" aria-hidden="true" />
                ) : (
                  <Maximize2 className="h-2 w-2 opacity-0 group-hover:opacity-100 transition-opacity" aria-hidden="true" />
                )}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Boot.dev-style Multi-Chapter / Multi-Lesson Switcher Bar */}
      {isMultiLesson && activeLesson && (
        <div
          ref={lessonBarRef}
          data-window-control="true"
          onClick={(e) => e.stopPropagation()}
          role="toolbar"
          aria-label={`${modUnitLabel} switcher`}
          {...({ focusgroup: 'toolbar wrap' } as Record<string, string>)}
          onKeyDown={handleToolbarKeyDown}
          className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-secondary/25 px-3 sm:px-4 py-2 shrink-0"
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <button
              type="button"
              disabled={activeLessonIndex <= 0}
              onClick={() => activeLessonIndex > 0 && handleSwitchLesson(lessons[activeLessonIndex - 1].id)}
              aria-label={`Previous ${modUnitLabel.toLowerCase()}`}
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-border bg-card text-foreground hover:bg-secondary disabled:opacity-40 transition-colors"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>

            <label className="sr-only" htmlFor={`${tabBaseId}-lesson-select`}>
              {`Choose ${modUnitLabel.toLowerCase()}`}
            </label>
            <select
              id={`${tabBaseId}-lesson-select`}
              aria-label={`Choose ${modUnitLabel.toLowerCase()}`}
              value={activeLesson.id}
              onChange={(e) => handleSwitchLesson(e.target.value)}
              className="min-h-11 max-w-[240px] sm:max-w-[320px] rounded-full border border-border bg-card px-3.5 text-[13px] font-semibold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {lessons.map((l, idx) => (
                <option key={l.id} value={l.id}>
                  {`${modUnitLabel} ${idx + 1}: ${l.title}${passedLessonIds.includes(l.id) ? ' (Done)' : ''}`}
                </option>
              ))}
            </select>

            <button
              type="button"
              disabled={activeLessonIndex < 0 || activeLessonIndex >= lessons.length - 1}
              onClick={() =>
                activeLessonIndex + 1 < lessons.length && handleSwitchLesson(lessons[activeLessonIndex + 1].id)
              }
              aria-label={`Next ${modUnitLabel.toLowerCase()}`}
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-border bg-card text-foreground hover:bg-secondary disabled:opacity-40 transition-colors"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={`${modUnitLabel} progress indicators`}>
            {lessons.map((l, idx) => {
              const selected = l.id === activeLesson.id;
              const passed = passedLessonIds.includes(l.id);
              return (
                <button
                  key={l.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => handleSwitchLesson(l.id)}
                  className={cn(
                    'inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3 text-[13px] font-semibold tabular-nums transition-colors',
                    selected
                      ? 'border-primary bg-primary text-primary-foreground'
                      : passed
                      ? 'border-success/40 bg-success/15 text-success-text hover:bg-success/20'
                      : 'border-border bg-card text-foreground hover:bg-secondary'
                  )}
                >
                  {passed && <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
                  <span>{`${modUnitPrefix}${idx + 1}`}</span>
                </button>
              );
            })}
            <span className="ml-1 text-[13px] font-semibold text-muted-foreground tabular-nums">
              {passedLessonIds.length}/{lessons.length} passed
            </span>
          </div>
        </div>
      )}

      {/* Desktop Resizable Boot.dev-Inspired Split Pane (full height edge-to-edge when expanded) */}
      <div
        className={cn(
          'hidden md:flex md:flex-col',
          isExpanded ? 'flex-1 min-h-0' : 'h-[min(74vh,760px)] min-h-[520px]'
        )}
      >
        <ResizablePanelGroup direction="horizontal" autoSaveId={`forge-split-${draftStorageKey}`}>
          <ResizablePanel defaultSize={43} minSize={28}>
            {renderLeftPanelBody(false)}
          </ResizablePanel>
          <ResizableHandle withHandle />
          <ResizablePanel defaultSize={57} minSize={35}>
            <div className="flex h-full min-h-0 flex-col">
              <div className="min-h-0 flex-1">
                <ResizablePanelGroup direction="vertical" autoSaveId={`forge-split-v-${draftStorageKey}`}>
                  <ResizablePanel defaultSize={62} minSize={30}>
                    <div className="flex h-full min-h-0 flex-col">
                      <div className="min-h-0 flex-1">{editorPanelBody}</div>
                      {/* Boot.dev-style Action Bar right between Editor and Output Console */}
                      <div
                        role="toolbar"
                        aria-label="Run and submit code"
                        onKeyDown={handleToolbarKeyDown}
                        className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-border bg-background/90 px-3 py-2"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={isRunning}
                            onClick={triggerSubmit}
                            className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-ink px-4 text-sm font-semibold text-ink-foreground hover:opacity-90 disabled:opacity-60 transition-opacity"
                          >
                            <Send className="h-3.5 w-3.5" aria-hidden="true" />
                            {isRunning ? 'Testing…' : modSubmitLabel}
                          </button>
                          <button
                            type="button"
                            disabled={isRunning}
                            onClick={triggerRun}
                            className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-input bg-card px-4 text-sm font-semibold text-foreground hover:bg-secondary disabled:opacity-60 transition-colors"
                          >
                            <Play className="h-3.5 w-3.5" aria-hidden="true" />
                            Run
                          </button>
                          {canToggleSolution && (
                            <button
                              type="button"
                              disabled={loadingSolution}
                              onClick={() => void handleToggleSolution()}
                              className={cn(
                                'inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3.5 text-sm font-semibold transition-colors',
                                compareMode
                                  ? 'border-primary/40 bg-primary/15 text-primary'
                                  : 'border-input bg-card text-foreground hover:bg-secondary'
                              )}
                            >
                              {compareMode ? <EyeOff className="h-3.5 w-3.5" aria-hidden="true" /> : <Eye className="h-3.5 w-3.5" aria-hidden="true" />}
                              <span>{loadingSolution ? 'Loading…' : compareMode ? 'Exit Solution' : 'Solution'}</span>
                            </button>
                          )}
                        </div>
                        <span className="text-[13px] text-muted-foreground hidden sm:inline">
                          {isExpanded
                            ? 'Cmd/Ctrl+Enter submits · Esc exits full screen'
                            : autoExpandOnInteract
                            ? 'Cmd/Ctrl+Enter submits · Click workspace to expand'
                            : ''}
                        </span>
                      </div>
                    </div>
                  </ResizablePanel>
                  <ResizableHandle withHandle />
                  <ResizablePanel defaultSize={38} minSize={22}>
                    {outputPanelBody}
                  </ResizablePanel>
                </ResizablePanelGroup>
              </div>
            </div>
          </ResizablePanel>
        </ResizablePanelGroup>
      </div>

      {/* Mobile Compact Stacked Workspace — zero top chrome clutter, single scroll flow */}
      <div className={cn('md:hidden flex flex-col min-w-0', isExpanded && 'flex-1 min-h-0')}>
        <div role="tablist" aria-label="Workspace view" className="grid grid-cols-3 border-b border-border shrink-0 bg-background/60">
          {(
            [
              { id: 'brief', label: 'Brief' },
              { id: 'code', label: 'Code' },
              { id: 'output', label: 'Output' },
            ] as const
          ).map((pane) => (
            <button
              key={pane.id}
              type="button"
              role="tab"
              aria-selected={mobilePane === pane.id}
              onClick={() => setMobilePane(pane.id)}
              className={cn(
                'relative min-h-11 text-sm font-semibold transition-colors',
                mobilePane === pane.id
                  ? 'text-primary after:absolute after:inset-x-2 after:bottom-0 after:border-b-[3px] after:border-primary'
                  : 'text-muted-foreground'
              )}
            >
              {pane.label}
            </button>
          ))}
        </div>
        <div className={cn(isExpanded ? 'flex-1 min-h-0 overflow-y-auto' : 'min-h-[360px]')}>
          {mobilePane === 'brief' && renderLeftPanelBody(true)}
          {mobilePane === 'code' && (
            <div className={cn('flex flex-col', isExpanded ? 'h-full min-h-[380px]' : 'h-[400px]')}>
              <div className="min-h-0 flex-1">{editorPanelBody}</div>
              <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-border bg-background/90 px-3 py-2">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={isRunning}
                    onClick={triggerSubmit}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-ink px-4 text-sm font-semibold text-ink-foreground"
                  >
                    <Send className="h-3.5 w-3.5" aria-hidden="true" />
                    {isRunning ? 'Testing…' : modSubmitLabel}
                  </button>
                  <button
                    type="button"
                    disabled={isRunning}
                    onClick={triggerRun}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-input bg-card px-4 text-sm font-semibold text-foreground"
                  >
                    <Play className="h-3.5 w-3.5" aria-hidden="true" />
                    Run
                  </button>
                  {canToggleSolution && (
                    <button
                      type="button"
                      disabled={loadingSolution}
                      onClick={() => void handleToggleSolution()}
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-input bg-card px-3.5 text-sm font-semibold text-foreground"
                    >
                      {compareMode ? <EyeOff className="h-3.5 w-3.5" aria-hidden="true" /> : <Eye className="h-3.5 w-3.5" aria-hidden="true" />}
                      <span>{loadingSolution ? 'Loading…' : compareMode ? 'Exit Solution' : 'Solution'}</span>
                    </button>
                  )}
                </div>
                <span className="inline-flex items-center gap-1 text-[13px] text-muted-foreground">
                  <Laptop className="h-3.5 w-3.5 text-primary" aria-hidden="true" /> Best on laptop
                </span>
              </div>
            </div>
          )}
          {mobilePane === 'output' && outputPanelBody}
        </div>
      </div>

      <p className="sr-only" role="status" aria-live="polite">
        {liveStatusMsg}
      </p>

      <FolioDrawer
        open={spellbookOpen}
        onClose={() => setSpellbookOpen(false)}
        chapterId={chapterId}
        chapterTitle={chapterTitle}
        courseId={courseId}
      />
    </div>
  );

  if (isExpanded && typeof document !== 'undefined') {
    return createPortal(
      <>
        {windowMode === 'windowed' && (
          <div
            aria-hidden="true"
            className="fixed inset-0 z-[65] bg-background/75 backdrop-blur-sm"
            onClick={() => morphToWindowMode('inline', true)}
          />
        )}
        {workspaceShell}
      </>,
      document.body
    );
  }

  return workspaceShell;
}
