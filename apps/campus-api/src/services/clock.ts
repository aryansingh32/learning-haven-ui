// The one place that moves an attempt's clocks: pause, resume, extend, reopen.
// Every route that touches time goes through here so the test deadline, the
// timed-section clock and per-question timers stay together. The server clock
// is the only clock. Callers must already have proven access to every id.

import { sectionClock, TimedSection } from '@repo/assessment-core';
import type { Db } from '../db';

/** The longest pause that is given back to the student. */
export const MAX_RESUME_PAUSE_SECONDS = 4 * 60 * 60;

interface ClockRow {
  id: string;
  started_at: string;
  expires_at: string;
  paused_at: string | null;
  current_section: number;
  section_started_at: string | null;
  question_order: { sections?: TimedSection[] } | null;
}

const positionOf = (a: ClockRow) => ({ index: a.current_section, startedAt: new Date(a.section_started_at ?? a.started_at) });

/** The moment an attempt's clocks read: frozen while paused. */
export const clockNow = (a: { paused_at?: string | Date | null }) => (a.paused_at ? new Date(a.paused_at) : new Date());

/**
 * Freeze the clocks of open attempts. `sessionId` marks a whole-session pause so
 * resuming the session doesn't release students paused individually.
 */
export async function pauseAttempts(db: Db, attemptIds: string[], actorId: string, sessionId: string | null = null): Promise<number> {
  const { rowCount } = await db.query(
    `update public.test_attempts
        set paused_at = now(), paused_by = $2, paused_session_id = $3
      where id = any($1::uuid[]) and status = 'in_progress' and paused_at is null and expires_at > now()`,
    [attemptIds, actorId, sessionId]
  );
  return rowCount ?? 0;
}

/** Restart paused clocks, giving back the time spent paused. */
export async function resumeAttempts(db: Db, attemptIds: string[]): Promise<number> {
  // Lock first so the question timers and the attempt move by the same amount.
  await db.query(`select id from public.test_attempts where id = any($1::uuid[]) and paused_at is not null for update`, [attemptIds]);
  const paused = `least($2::numeric, greatest(0, extract(epoch from (now() - t.paused_at)))) * interval '1 second'`;
  await db.query(
    `update campus.attempt_question_timers q
        set started_at = q.started_at + ${paused}
       from public.test_attempts t
      where q.attempt_id = t.id and t.id = any($1::uuid[]) and t.status = 'in_progress' and t.paused_at is not null
        and q.expired_at is null and q.started_at + make_interval(secs => q.seconds_limit) > t.paused_at`,
    [attemptIds, MAX_RESUME_PAUSE_SECONDS]
  );
  const { rowCount } = await db.query(
    `update public.test_attempts t
        set expires_at = t.expires_at + ${paused},
            section_started_at = t.section_started_at + ${paused},
            paused_at = null, paused_by = null, paused_session_id = null
      where t.id = any($1::uuid[]) and t.status = 'in_progress' and t.paused_at is not null`,
    [attemptIds, MAX_RESUME_PAUSE_SECONDS]
  );
  return rowCount ?? 0;
}

/**
 * Add minutes to the test deadline and to the section the student is in.
 * Returns the ids actually extended (attempts that already ended are skipped).
 */
export async function extendAttempts(db: Db, attemptIds: string[], minutes: number): Promise<string[]> {
  const { rows } = await db.query<ClockRow>(
    `select id, started_at, expires_at, paused_at, current_section, section_started_at, question_order
       from public.test_attempts
      where id = any($1::uuid[]) and status = 'in_progress' and expires_at > coalesce(paused_at, now())
      order by id for update`,
    [attemptIds]
  );
  for (const a of rows) {
    // A section move is saved lazily; save it first so the minutes land where the student is.
    const sections = a.question_order?.sections;
    const clock = sections?.length ? sectionClock(sections, positionOf(a), new Date(a.expires_at), clockNow(a)) : null;
    await db.query(
      `update public.test_attempts
          set expires_at = expires_at + make_interval(mins => $2),
              current_section = coalesce($3::int, current_section),
              section_started_at = coalesce($4::timestamptz + make_interval(mins => $2), section_started_at)
        where id = $1`,
      [a.id, minutes, clock?.index ?? null, clock?.startedAt.toISOString() ?? null]
    );
  }
  return rows.map((a) => a.id);
}

/**
 * Clock fields for reopening a submitted attempt until `until`: the student
 * carries on in the section they were in when it was submitted (earlier
 * sections stay locked), and any spare time goes to that section.
 */
export function reopenedSectionClock(
  attempt: { started_at: string; expires_at: string; submitted_at: string | null; current_section: number; section_started_at: string | null; question_order: { sections?: TimedSection[] } | null },
  until: Date,
  now = new Date()
): { index: number; startedAt: Date } | null {
  const sections = attempt.question_order?.sections;
  if (!sections?.length) return null;
  const at = sectionClock(
    sections,
    { index: attempt.current_section, startedAt: new Date(attempt.section_started_at ?? attempt.started_at) },
    new Date(attempt.expires_at),
    new Date(attempt.submitted_at ?? attempt.expires_at)
  );
  const remaining = sections.slice(at.index).reduce((sum, s) => sum + s.durationSeconds, 0);
  return { index: at.index, startedAt: new Date(Math.max(now.getTime(), until.getTime() - remaining * 1000)) };
}
