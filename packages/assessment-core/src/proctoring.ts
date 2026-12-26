// Browser-lockdown proctoring rules. The browser reports events; the
// server decides what counts and when an attempt is auto-submitted, so a
// tampered client can't talk its way out of a violation.

export const PROCTORING_EVENTS = [
  'tab_switch', // document became hidden
  'window_blur', // focus left the exam window (another app, a second screen)
  'fullscreen_exit',
  'copy',
  'cut',
  'paste',
  'context_menu',
  // Integrity signals (added with device tracking)
  'device_change', // the attempt was continued from another device than it started on (server-detected)
  'multiple_screens', // the browser reports a second display
  'devtools_open', // browser developer tools look open
  'screenshot_key', // Print Screen / screenshot shortcut pressed
  'large_paste', // a large block of text appeared in an answer at once
  'camera_off', // webcam snapshots are on but the camera was refused, stopped or unplugged
] as const;
export type ProctoringEventType = (typeof PROCTORING_EVENTS)[number];

/** Leaving the exam counts against the student; clipboard/menu attempts are blocked and only noted. */
const COUNTS_AS_VIOLATION: Record<ProctoringEventType, boolean> = {
  tab_switch: true,
  window_blur: true,
  fullscreen_exit: true,
  copy: false,
  cut: false,
  paste: false,
  context_menu: false,
  device_change: true,
  multiple_screens: false,
  devtools_open: false,
  screenshot_key: false,
  large_paste: false,
  camera_off: false,
};

/** Never just a warning: someone else may be taking the test. */
const ALWAYS_VIOLATION: Partial<Record<ProctoringEventType, boolean>> = { device_change: true };

/** Events only the server may record (the browser can't report them). */
export const SERVER_ONLY_EVENTS: readonly ProctoringEventType[] = ['device_change'];

export type CalculatorMode = 'none' | 'basic' | 'scientific';

export interface ProctoringPolicy {
  enabled: boolean;
  requireFullscreen: boolean;
  blockClipboard: boolean;
  /** First leave-the-exam event is a warning, not a violation. */
  warnFirst: boolean;
  /** Auto-submit when violations reach this number; null = never. */
  maxViolations: number | null;
  /** Take webcam photos at random moments for invigilators (students consent at the start). */
  webcamSnapshots: boolean;
  /** Optional exam-aid configuration (preserved only when provided). */
  calculatorMode?: CalculatorMode;
  allowCalculator?: boolean;
  perQuestionTimer?: number | null;
}

export const DEFAULT_PROCTORING: ProctoringPolicy = {
  enabled: true,
  requireFullscreen: true,
  blockClipboard: true,
  warnFirst: true,
  maxViolations: 3,
  webcamSnapshots: false,
};

export type Severity = 'warning' | 'violation';

/**
 * Severity of the next event, given how many leave-the-exam events the
 * attempt already has (warnings included).
 */
export function classifyEvent(
  type: ProctoringEventType,
  priorLeaveEvents: number,
  policy: ProctoringPolicy
): Severity {
  if (ALWAYS_VIOLATION[type]) return 'violation';
  if (!COUNTS_AS_VIOLATION[type]) return 'warning';
  if (policy.warnFirst && priorLeaveEvents === 0) return 'warning';
  return 'violation';
}

/** Leaving the exam (tab, window, full screen): what "warn first" counts. */
export function countsAsLeave(type: ProctoringEventType): boolean {
  return type === 'tab_switch' || type === 'window_blur' || type === 'fullscreen_exit';
}

export function shouldAutoSubmit(violationCount: number, policy: ProctoringPolicy): boolean {
  return policy.enabled && policy.maxViolations !== null && violationCount >= policy.maxViolations;
}

/** Fill gaps in a stored policy with defaults; rejects nonsense values. */
export function normalizePolicy(input: Partial<ProctoringPolicy> | null | undefined): ProctoringPolicy {
  const p = { ...DEFAULT_PROCTORING, ...(input ?? {}) };
  const max = p.maxViolations;
  const out: ProctoringPolicy = {
    enabled: Boolean(p.enabled),
    requireFullscreen: Boolean(p.requireFullscreen),
    blockClipboard: Boolean(p.blockClipboard),
    warnFirst: Boolean(p.warnFirst),
    maxViolations: max === null ? null : Math.max(1, Math.min(50, Math.floor(Number(max) || DEFAULT_PROCTORING.maxViolations!))),
    webcamSnapshots: Boolean(p.enabled && p.webcamSnapshots),
  };

  if (input && input.calculatorMode !== undefined) {
    out.calculatorMode =
      input.calculatorMode === 'basic' || input.calculatorMode === 'scientific'
        ? input.calculatorMode
        : 'none';
  }
  if (input && input.allowCalculator !== undefined) {
    out.allowCalculator = Boolean(input.allowCalculator);
  }
  if (input && input.perQuestionTimer !== undefined) {
    const t = input.perQuestionTimer;
    if (t === null) {
      out.perQuestionTimer = null;
    } else {
      const n = Number(t);
      out.perQuestionTimer = Number.isFinite(n) && n > 0 ? Math.max(10, Math.min(3600, Math.floor(n))) : null;
    }
  }
  return out;
}

/** Webcam snapshot limits: size of one photo, photos per attempt, and the gap between them. */
export const SNAPSHOT_LIMITS = { maxBytes: 45_000, perAttempt: 40, minGapSeconds: 60, retentionDays: 90 } as const;

/** Seconds until the next snapshot: random between 2 and 5 minutes so it can't be anticipated. */
export function nextSnapshotDelay(random: () => number = Math.random): number {
  return 120 + Math.floor(random() * 180);
}
