// Pure client-side persistence & guard helpers for My College exam delivery.
// Shared by ExamAccessibilityBar, ExamRunner, and unit tests.

import type { CodeLanguage } from '@/services/campus.service';

export type ExamFontScale = 100 | 115 | 130;

export interface ExamAccessibilityPrefs {
  fontScale: ExamFontScale;
  highContrast: boolean;
  lowBandwidth: boolean;
}

export const EXAM_PREFS_STORAGE_KEY = 'campus-exam-accessibility-prefs';

export const DEFAULT_EXAM_PREFS: ExamAccessibilityPrefs = {
  fontScale: 100,
  highContrast: false,
  lowBandwidth: false,
};

export function normalizeExamPrefs(raw: unknown): ExamAccessibilityPrefs {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_EXAM_PREFS };
  const obj = raw as Record<string, unknown>;
  const fontScale: ExamFontScale =
    obj.fontScale === 115 ? 115 : obj.fontScale === 130 ? 130 : 100;
  return {
    fontScale,
    highContrast: obj.highContrast === true,
    lowBandwidth: obj.lowBandwidth === true,
  };
}

export function loadExamPrefs(storage: Pick<Storage, 'getItem'> | null | undefined): ExamAccessibilityPrefs {
  if (!storage) return { ...DEFAULT_EXAM_PREFS };
  try {
    const raw = storage.getItem(EXAM_PREFS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_EXAM_PREFS };
    return normalizeExamPrefs(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_EXAM_PREFS };
  }
}

export function saveExamPrefs(
  storage: Pick<Storage, 'setItem'> | null | undefined,
  prefs: ExamAccessibilityPrefs,
): void {
  if (!storage) return;
  try {
    storage.setItem(EXAM_PREFS_STORAGE_KEY, JSON.stringify(normalizeExamPrefs(prefs)));
  } catch {
    /* storage blocked or full */
  }
}

export interface OfflineSavePayload {
  selectedOptions?: string[] | null;
  natValue?: number | null;
  textValue?: string | null;
  code?: string | null;
  language?: CodeLanguage | null;
  markedForReview?: boolean;
}

export interface OfflineBatchEntry extends OfflineSavePayload {
  questionId: string;
  clientUpdatedAt: string;
}

/**
 * Merges incoming offline batch entries into existing ones by questionId,
 * preserving whichever record carries the newer clientUpdatedAt timestamp.
 */
export function mergeOfflineBatch(
  existing: OfflineBatchEntry[],
  incoming: OfflineBatchEntry[],
): OfflineBatchEntry[] {
  const byQuestion = new Map<string, OfflineBatchEntry>();
  for (const item of [...existing, ...incoming]) {
    const prev = byQuestion.get(item.questionId);
    if (!prev) {
      byQuestion.set(item.questionId, item);
      continue;
    }
    const prevTs = Date.parse(prev.clientUpdatedAt);
    const curTs = Date.parse(item.clientUpdatedAt);
    if (!Number.isFinite(prevTs) || (Number.isFinite(curTs) && curTs >= prevTs)) {
      byQuestion.set(item.questionId, item);
    }
  }
  return Array.from(byQuestion.values());
}

export interface UnsyncedBackupSnapshot {
  savedAt: string;
  entries: Record<string, OfflineSavePayload>;
  rejected?: Record<string, { payload: OfflineSavePayload; message: string }>;
}

/**
 * Merges unsynced answer backups with any previously saved snapshot (e.g. from
 * an earlier timed section) instead of overwriting prior unsynced keys.
 */
export function mergeUnsyncedBackup(
  existingRaw: string | null,
  newEntries: Record<string, OfflineSavePayload>,
  newRejected: Record<string, { payload: OfflineSavePayload; message: string }> = {},
  nowIso = new Date().toISOString(),
): UnsyncedBackupSnapshot {
  let prevEntries: Record<string, OfflineSavePayload> = {};
  let prevRejected: Record<string, { payload: OfflineSavePayload; message: string }> = {};
  if (existingRaw) {
    try {
      const parsed = JSON.parse(existingRaw) as Partial<UnsyncedBackupSnapshot>;
      if (parsed && typeof parsed === 'object') {
        if (parsed.entries && typeof parsed.entries === 'object') {
          prevEntries = parsed.entries;
        }
        if (parsed.rejected && typeof parsed.rejected === 'object') {
          prevRejected = parsed.rejected;
        }
      }
    } catch {
      /* ignore corrupt previous snapshot */
    }
  }
  const mergedEntries = { ...prevEntries, ...newEntries };
  const mergedRejected = { ...prevRejected, ...newRejected };
  return {
    savedAt: nowIso,
    entries: mergedEntries,
    ...(Object.keys(mergedRejected).length > 0 ? { rejected: mergedRejected } : {}),
  };
}

export interface KeyboardTargetLike {
  tagName?: string;
  isContentEditable?: boolean;
  getAttribute?: (name: string) => string | null;
  closest?: (selector: string) => unknown;
}

/**
 * Returns true when focus is inside an editable control or code editor so
 * exam navigation shortcuts (N, P, M, 1-4, ?) never hijack typing.
 */
export function shouldIgnoreExamShortcut(target: KeyboardTargetLike | null | undefined): boolean {
  if (!target) return false;
  const tag = (target.tagName ?? '').toUpperCase();
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (target.isContentEditable) return true;
  if (target.getAttribute?.('role') === 'textbox') return true;
  if (target.getAttribute?.('contenteditable') === 'true') return true;
  if (target.closest?.('.monaco-editor, [contenteditable="true"], [role="dialog"], [role="alertdialog"]')) {
    return true;
  }
  return false;
}

export function offlineQueueKey(attemptId: string): string {
  return `campus-offline-batch:${attemptId}`;
}

export function scratchpadStorageKey(attemptId: string): string {
  return `campus-scratchpad:${attemptId}`;
}

export function readOfflineBatch(
  storage: Pick<Storage, 'getItem'> | null | undefined,
  attemptId: string,
): OfflineBatchEntry[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(offlineQueueKey(attemptId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => x && typeof x.questionId === 'string') : [];
  } catch {
    return [];
  }
}

export function writeOfflineBatch(
  storage: Pick<Storage, 'setItem' | 'removeItem'> | null | undefined,
  attemptId: string,
  entries: OfflineBatchEntry[],
): void {
  if (!storage) return;
  try {
    if (entries.length === 0) storage.removeItem(offlineQueueKey(attemptId));
    else storage.setItem(offlineQueueKey(attemptId), JSON.stringify(entries));
  } catch {
    /* storage blocked or full */
  }
}
