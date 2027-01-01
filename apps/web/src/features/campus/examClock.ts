// The exam page's copy of the server's clock. The server decides; this only
// applies what it last said, so extra time and pauses reach an open page.

export interface ServerTiming {
  expiresAt: string;
  currentSection?: { index: number; endsAt: string } | null;
  pausedAt?: string | null;
}

export interface ExamClock {
  /** When the test, or the current timed section, ends (server time, ms). */
  deadline: number;
  /** Set while the invigilator has paused the attempt (server time, ms). */
  pausedAt: number | null;
}

export function clockFrom(timing: ServerTiming, timedSections: boolean): ExamClock {
  return {
    deadline: Date.parse(timedSections && timing.currentSection ? timing.currentSection.endsAt : timing.expiresAt),
    pausedAt: timing.pausedAt ? Date.parse(timing.pausedAt) : null,
  };
}

/** Seconds left; frozen while paused. `offset` is server time minus this device's time. */
export const secondsLeft = (clock: ExamClock, offset: number, now = Date.now()) =>
  (clock.deadline - (clock.pausedAt ?? now + offset)) / 1000;

export const isPauseError = (e: unknown) => (e as { code?: string } | null)?.code === 'ATTEMPT_PAUSED';
