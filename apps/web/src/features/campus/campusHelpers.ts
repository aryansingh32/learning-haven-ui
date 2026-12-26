import { CampusApiError, type MyAssignment, type SubmissionReceipt } from '@/services/campus.service';
import { assignmentStatus, formatWhen, sortTodo, type AssignmentBucket } from './assignmentStatus';

export interface GroupedAssignments {
  todo: MyAssignment[];
  upcoming: MyAssignment[];
  past: MyAssignment[];
}

export interface CollegeStats {
  todoCount: number;
  upcomingCount: number;
  completedCount: number;
  averageScoreLabel: string;
}

export interface FormattedReceipt {
  code: string;
  submittedAtLabel: string | null;
  answeredSummary: string;
  hash: string | null;
  hashPreview: string | null;
}

export function groupAssignments(list: MyAssignment[] | undefined | null): GroupedAssignments {
  const out: Record<AssignmentBucket, MyAssignment[]> = { todo: [], upcoming: [], past: [] };
  for (const a of list ?? []) {
    out[assignmentStatus(a).bucket].push(a);
  }
  out.todo = sortTodo(out.todo);
  out.upcoming.sort((a, b) => new Date(a.opensAt).getTime() - new Date(b.opensAt).getTime());
  out.past.sort((a, b) => new Date(b.closesAt).getTime() - new Date(a.closesAt).getTime());
  return out;
}

export function computeCollegeStats(list: MyAssignment[] | undefined | null): CollegeStats {
  const rows = list ?? [];
  const grouped = groupAssignments(rows);
  const graded = rows.map((a) => assignmentStatus(a).percent).filter((p): p is number => p !== null);
  const completedCount = rows.filter((a) => a.attemptsUsed > 0 && a.latestStatus === 'completed').length;
  return {
    todoCount: grouped.todo.length,
    upcomingCount: grouped.upcoming.length,
    completedCount,
    averageScoreLabel: graded.length ? `${Math.round(graded.reduce((sum, p) => sum + p, 0) / graded.length)}%` : '—',
  };
}

export function getCompletedResults(list: MyAssignment[] | undefined | null): MyAssignment[] {
  return (list ?? [])
    .filter((a) => a.attemptsUsed > 0 && Boolean(a.latestAttemptId) && a.latestStatus === 'completed')
    .sort((a, b) => new Date(b.closesAt).getTime() - new Date(a.closesAt).getTime());
}

export function isModuleDisabledError(err: unknown): boolean {
  return err instanceof CampusApiError && err.status === 503;
}

/**
 * Show Placements tab only when the drives endpoint responds successfully with
 * real access. Hidden on 503 (module disabled), 403/404, network error, or while loading.
 */
export function shouldShowPlacementsTab(query: {
  isSuccess: boolean;
  isError: boolean;
  data?: unknown;
}): boolean {
  return Boolean(query.isSuccess && !query.isError && Array.isArray(query.data));
}

export function formatReceiptSummary(receipt: SubmissionReceipt | null | undefined): FormattedReceipt | null {
  if (!receipt || !receipt.code) return null;
  const hash = receipt.sha256?.trim() || null;
  return {
    code: receipt.code,
    submittedAtLabel: receipt.submittedAt ? formatWhen(receipt.submittedAt) : null,
    answeredSummary: `${receipt.answeredCount} of ${receipt.totalQuestions} answered`,
    hash,
    hashPreview: hash ? `${hash.slice(0, 12)}…${hash.slice(-6)}` : null,
  };
}

/** Pick dark or light ink with strong WCAG contrast over a custom college hex color. */
export function pickInkForHex(hex: string | null | undefined): '#171A35' | '#FFFFFF' {
  if (!hex) return '#FFFFFF';
  const clean = hex.trim().replace(/^#/, '');
  const expanded = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(expanded)) return '#FFFFFF';
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  const r = parseInt(expanded.slice(0, 2), 16);
  const g = parseInt(expanded.slice(2, 4), 16);
  const b = parseInt(expanded.slice(4, 6), 16);
  const lum = 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
  const contrastDark = (lum + 0.05) / (0.0115 + 0.05);
  const contrastWhite = 1.05 / (lum + 0.05);
  return contrastDark >= contrastWhite ? '#171A35' : '#FFFFFF';
}
