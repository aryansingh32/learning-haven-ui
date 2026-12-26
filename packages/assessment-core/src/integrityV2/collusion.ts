// Collusion triage signals: identical unusual wrong-answer correlation &
// submission timing cluster detection (with exam-deadline fairness exclusion).
//
// Strictly triage evidence for human review — NEVER automatic cheating verdicts.

import type {
  TimedSubmission,
  TimingCluster,
  WrongAnswerCluster,
  WrongAnswerSubmission,
} from './types';

function canonicalWrongAnswer(sub: WrongAnswerSubmission): { signature: string; display: string; isFreeText: boolean } | null {
  if (sub.selectedOptions && sub.selectedOptions.length > 0) {
    const cleaned = [...new Set(sub.selectedOptions.map((s) => s.trim()).filter(Boolean))].sort();
    if (cleaned.length === 0) return null;
    return {
      signature: `opt:${cleaned.join('|')}`,
      display: cleaned.join(', '),
      isFreeText: false,
    };
  }
  const text = (sub.answerText ?? '').trim().replace(/\s+/g, ' ');
  if (!text) return null;
  return {
    signature: `txt:${text.toLowerCase()}`,
    display: text.length > 160 ? `${text.slice(0, 160)}…` : text,
    isFreeText: true,
  };
}

/**
 * Flags questions where >= minClusterSize distinct students picked or wrote the exact
 * same UNUSUAL wrong answer (rare share of cohort for options, or sufficiently long
 * identical wrong free-text/output).
 */
export function detectWrongAnswerClusters(
  submissions: WrongAnswerSubmission[],
  options?: {
    minCohortSize?: number;
    minClusterSize?: number;
    /** Max cohort fraction (0..1) considered "unusual" for MCQ/MSQ wrong answers. */
    maxRareOptionShare?: number;
    /** Minimum character length for identical wrong free-text/output correlation. */
    minFreeTextLength?: number;
  },
): WrongAnswerCluster[] {
  const minCohortSize = options?.minCohortSize ?? 5;
  const minClusterSize = options?.minClusterSize ?? 2;
  const maxRareOptionShare = options?.maxRareOptionShare ?? 0.35;
  const minFreeTextLength = options?.minFreeTextLength ?? 6;

  // Group cohort attempts per question (deduped by studentId).
  const byQuestion = new Map<string, Map<string, WrongAnswerSubmission>>();
  for (const sub of submissions) {
    let perStudent = byQuestion.get(sub.questionId);
    if (!perStudent) {
      perStudent = new Map();
      byQuestion.set(sub.questionId, perStudent);
    }
    perStudent.set(sub.studentId, sub);
  }

  const clusters: WrongAnswerCluster[] = [];

  for (const [questionId, perStudent] of byQuestion) {
    const cohortSize = perStudent.size;
    if (cohortSize < minCohortSize) continue;

    const groups = new Map<
      string,
      { display: string; isFreeText: boolean; students: Array<{ studentId: string; attemptId: string }> }
    >();

    for (const sub of perStudent.values()) {
      if (sub.isCorrect) continue;
      const canon = canonicalWrongAnswer(sub);
      if (!canon) continue;
      if (canon.isFreeText && canon.display.length < minFreeTextLength) continue;

      let g = groups.get(canon.signature);
      if (!g) {
        g = { display: canon.display, isFreeText: canon.isFreeText, students: [] };
        groups.set(canon.signature, g);
      }
      g.students.push({ studentId: sub.studentId, attemptId: sub.attemptId });
    }

    for (const [signature, g] of groups) {
      const matchCount = g.students.length;
      if (matchCount < minClusterSize) continue;
      const cohortShare = matchCount / cohortSize;

      // Option answers must actually be rare in the cohort; common distractors aren't suspicious.
      if (!g.isFreeText && cohortShare > maxRareOptionShare) continue;
      // Free-text answers matching over 70% of a cohort usually indicate a flawed key/question.
      if (g.isFreeText && cohortShare > 0.7) continue;

      const rarityScore = Math.round(Math.max(0, Math.min(1, 1 - cohortShare)) * 10000) / 10000;
      clusters.push({
        questionId,
        answerSignature: signature,
        displayAnswer: g.display,
        cohortSize,
        matchCount,
        cohortShare: Math.round(cohortShare * 10000) / 10000,
        rarityScore,
        students: g.students.sort((a, b) => a.studentId.localeCompare(b.studentId)),
        humanReviewRequired: true,
      });
    }
  }

  return clusters.sort((a, b) => b.rarityScore - a.rarityScore || b.matchCount - a.matchCount);
}

/**
 * Sliding-window detector for synchronized submission bursts (G6.07 / G8.03).
 * Excludes bursts right before the official exam close deadline so normal end-of-exam
 * submissions are never mischaracterized as suspicious clusters.
 */
export function detectTimingClusters(
  submissions: TimedSubmission[],
  options?: {
    windowSeconds?: number;
    minClusterSize?: number;
    deadlineIso?: string | null;
    /** Ignore submissions within this many seconds before/after the deadline. */
    deadlineGraceSeconds?: number;
  },
): TimingCluster[] {
  const windowMs = (options?.windowSeconds ?? 60) * 1000;
  const minClusterSize = options?.minClusterSize ?? 3;
  const graceMs = (options?.deadlineGraceSeconds ?? 120) * 1000;
  const deadlineMs = options?.deadlineIso ? Date.parse(options.deadlineIso) : NaN;

  const parsed = submissions
    .map((s) => ({ s, ts: Date.parse(s.submittedAt) }))
    .filter((x) => Number.isFinite(x.ts))
    .sort((a, b) => a.ts - b.ts);

  if (parsed.length < minClusterSize) return [];

  const clusters: TimingCluster[] = [];
  let i = 0;
  while (i < parsed.length) {
    let j = i;
    while (j < parsed.length && parsed[j].ts - parsed[i].ts <= windowMs) j++;

    const slice = parsed.slice(i, j);
    const uniqueStudents = new Set(slice.map((x) => x.s.studentId));
    if (uniqueStudents.size >= minClusterSize) {
      const startTs = slice[0].ts;
      const endTs = slice[slice.length - 1].ts;
      const nearDeadline =
        Number.isFinite(deadlineMs) && endTs >= deadlineMs - graceMs && startTs <= deadlineMs + graceMs;

      if (!nearDeadline) {
        clusters.push({
          windowStartIso: new Date(startTs).toISOString(),
          windowEndIso: new Date(endTs).toISOString(),
          spanSeconds: Math.round((endTs - startTs) / 1000),
          count: uniqueStudents.size,
          nearDeadline: false,
          attempts: slice.map((x) => ({
            attemptId: x.s.attemptId,
            studentId: x.s.studentId,
            submittedAt: x.s.submittedAt,
          })),
          humanReviewRequired: true,
        });
      }
      i = j; // non-overlapping burst windows
    } else {
      i++;
    }
  }

  return clusters.sort((a, b) => b.count - a.count || a.spanSeconds - b.spanSeconds);
}
