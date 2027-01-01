// When may a student see their marks, and what publishing a result does.

import type { Db } from '../db';

export interface ReleaseFields {
  id: string;
  result_release: 'immediately' | 'after_close' | 'manual';
  closes_at: string | Date;
  results_released_at: string | Date | null;
}

/** The assignment's release setting alone. Use releasedToStudent for anything a student sees. */
export function resultsReleased(a: Omit<ReleaseFields, 'id'>, now = new Date()) {
  if (a.result_release === 'immediately') return true;
  if (a.result_release === 'after_close') return now > new Date(a.closes_at);
  return a.results_released_at !== null;
}

/**
 * The one release rule: which of these assignments may show this student marks.
 * The release setting must allow it, the student's record must not be withheld,
 * and the publication must not be held back (draft, scheduled or revoked).
 * Reads with system access: pass only assignments the caller has already proven.
 */
export async function releasedToStudent(db: Db, studentId: string, assignments: ReleaseFields[]): Promise<Set<string>> {
  if (assignments.length === 0) return new Set();
  const { rows } = await db.query<{ id: string; withheld: boolean; publication: string | null }>(
    `select a.id,
            exists (select 1 from campus.result_records r where r.assignment_id = a.id and r.student_id = $1 and r.withheld) as withheld,
            (select p.status from campus.result_publications p where p.assignment_id = a.id and p.org_id = a.org_id) as publication
       from campus.assignments a
      where a.id = any($2::uuid[])`,
    [studentId, assignments.map((a) => a.id)]
  );
  const state = new Map(rows.map((r) => [r.id, r]));
  return new Set(assignments.filter((a) => {
    const s = state.get(a.id);
    if (!s || s.withheld) return false;
    // results_released_at set again after a hold means staff released it another way.
    if (s.publication && s.publication !== 'published' && a.results_released_at === null) return false;
    return resultsReleased(a);
  }).map((a) => a.id));
}

/**
 * Make an assignment's results visible: records, history and the release date.
 * "Publish now" and the scheduled sweep both use this. Run inside one transaction.
 */
export async function publishResultRecords(
  db: Db,
  input: { orgId: string; assignmentId: string; actorId: string | null; reason: string; visibilityNote: string | null }
): Promise<void> {
  const { rows } = await db.query<{ id: string; student_id: string; version: number }>(
    `update campus.result_records
        set published_at = now(), version = version + 1
      where org_id = $1 and assignment_id = $2
      returning id, student_id, version`,
    [input.orgId, input.assignmentId]
  );
  for (const r of rows) {
    await db.query(
      `insert into campus.result_history (
         org_id, result_record_id, assignment_id, student_id, version, event_type, snapshot, reason, actor_id
       ) values ($1, $2, $3, $4, $5, 'publish', $6::jsonb, $7, $8)`,
      [input.orgId, r.id, input.assignmentId, r.student_id, r.version,
       JSON.stringify({ status: 'published', visibilityNote: input.visibilityNote }), input.reason, input.actorId]
    );
  }
  await db.query(
    `update campus.assignments set results_released_at = now() where id = $1 and org_id = $2`,
    [input.assignmentId, input.orgId]
  );
}

/** Publish every scheduled publication that has fallen due. Returns how many. */
export async function publishDueResults(db: Db): Promise<number> {
  const { rows } = await db.query<{ org_id: string; assignment_id: string; published_by: string | null; visibility_note: string | null }>(
    `update campus.result_publications
        set status = 'published', published_at = coalesce(published_at, now()), updated_at = now()
      where status = 'scheduled' and scheduled_for is not null and scheduled_for <= now()
      returning org_id, assignment_id, published_by, visibility_note`
  );
  for (const p of rows) {
    await publishResultRecords(db, {
      orgId: p.org_id, assignmentId: p.assignment_id, actorId: p.published_by,
      reason: 'Results published on schedule', visibilityNote: p.visibility_note,
    });
  }
  return rows.length;
}
