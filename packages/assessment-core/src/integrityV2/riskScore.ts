// Deterministic weighted risk-score calculator and incident lifecycle state machine.
//
// Core fairness invariant: humanReviewRequired is ALWAYS `true`.
// No automated score or threshold in Forge Campus may ever issue an automatic cheating verdict.

import {
  INTEGRITY_REVIEW_DISCLAIMER,
  type ConfidenceLevel,
  type IncidentReviewStatus,
  type IntegritySeverity,
  type RiskAssessment,
  type RiskBreakdownItem,
  type RiskSignalInput,
} from './types';

interface SignalWeightSpec {
  baseWeight: number;
  maxContribution: number;
  diminishingFactor: number;
  highImpact?: boolean;
}

const SIGNAL_WEIGHTS: Record<string, SignalWeightSpec> = {
  tab_switch: { baseWeight: 6, maxContribution: 18, diminishingFactor: 0.6 },
  window_blur: { baseWeight: 5, maxContribution: 15, diminishingFactor: 0.6 },
  fullscreen_exit: { baseWeight: 8, maxContribution: 22, diminishingFactor: 0.65 },
  copy_paste: { baseWeight: 4, maxContribution: 12, diminishingFactor: 0.5 },
  context_menu: { baseWeight: 2, maxContribution: 6, diminishingFactor: 0.5 },
  print_attempt: { baseWeight: 10, maxContribution: 18, diminishingFactor: 0.5 },
  devtools_open: { baseWeight: 18, maxContribution: 28, diminishingFactor: 0.5, highImpact: true },
  multiple_screens: { baseWeight: 14, maxContribution: 22, diminishingFactor: 0.5 },
  screenshot_key: { baseWeight: 10, maxContribution: 20, diminishingFactor: 0.55 },
  large_paste: { baseWeight: 16, maxContribution: 28, diminishingFactor: 0.6 },
  device_change: { baseWeight: 32, maxContribution: 45, diminishingFactor: 0.5, highImpact: true },
  multiple_active_session: { baseWeight: 30, maxContribution: 42, diminishingFactor: 0.5, highImpact: true },
  camera_off: { baseWeight: 12, maxContribution: 22, diminishingFactor: 0.55 },
  screen_share_denied: { baseWeight: 15, maxContribution: 20, diminishingFactor: 0.4 },
  code_similarity: { baseWeight: 40, maxContribution: 48, diminishingFactor: 0.4, highImpact: true },
  written_similarity: { baseWeight: 36, maxContribution: 44, diminishingFactor: 0.4, highImpact: true },
  duplicate_hash: { baseWeight: 42, maxContribution: 48, diminishingFactor: 0.3, highImpact: true },
  wrong_answer_cluster: { baseWeight: 24, maxContribution: 36, diminishingFactor: 0.5 },
  timing_cluster: { baseWeight: 14, maxContribution: 20, diminishingFactor: 0.4 },
  invigilator_flag: { baseWeight: 28, maxContribution: 45, diminishingFactor: 0.6, highImpact: true },
  manual_id_mismatch: { baseWeight: 45, maxContribution: 55, diminishingFactor: 0.3, highImpact: true },
  other: { baseWeight: 8, maxContribution: 16, diminishingFactor: 0.5 },
};

/**
 * Computes a transparent, bounded [0..100] risk score with diminishing returns per category
 * so one noisy browser event never overwhelms multi-vector evidence.
 */
export function calculateRiskScore(signals: RiskSignalInput[]): RiskAssessment {
  const grouped = new Map<string, { count: number; maxStrength: number; notes: string[] }>();
  for (const s of signals) {
    const key = s.category in SIGNAL_WEIGHTS ? s.category : 'other';
    const count = Math.max(0, Math.floor(s.count ?? 1));
    if (count === 0) continue;
    const strength = Math.max(0.1, Math.min(1, s.strength ?? 1));
    const cur = grouped.get(key) ?? { count: 0, maxStrength: 0, notes: [] };
    cur.count += count;
    cur.maxStrength = Math.max(cur.maxStrength, strength);
    if (s.detail && cur.notes.length < 3) cur.notes.push(s.detail);
    grouped.set(key, cur);
  }

  let total = 0;
  let hasHighImpact = false;
  const breakdown: RiskBreakdownItem[] = [];

  for (const [category, agg] of grouped) {
    const spec = SIGNAL_WEIGHTS[category] ?? SIGNAL_WEIGHTS.other;
    if (spec.highImpact && agg.maxStrength >= 0.7) hasHighImpact = true;

    // Geometric diminishing returns across repeated occurrences in the same category.
    let units = 0;
    for (let i = 0; i < Math.min(agg.count, 10); i++) {
      units += Math.pow(spec.diminishingFactor, i);
    }
    const rawContribution = spec.baseWeight * units * agg.maxStrength;
    const contribution = Math.round(Math.min(spec.maxContribution, rawContribution) * 100) / 100;
    total += contribution;

    breakdown.push({
      category,
      count: agg.count,
      strength: Math.round(agg.maxStrength * 1000) / 1000,
      rawWeight: spec.baseWeight,
      contribution,
      note: agg.notes.length ? agg.notes.join('; ') : undefined,
    });
  }

  breakdown.sort((a, b) => b.contribution - a.contribution);
  const score = Math.round(Math.max(0, Math.min(100, total)) * 100) / 100;
  const distinctSignalCategories = grouped.size;

  let severity: IntegritySeverity;
  if (score >= 75) severity = 'critical';
  else if (score >= 50) severity = 'high';
  else if (hasHighImpact && distinctSignalCategories === 1 && score >= 20) severity = 'review_required';
  else if (score >= 25) severity = 'medium';
  else severity = 'low';

  let confidence: ConfidenceLevel;
  if (distinctSignalCategories >= 3 || (hasHighImpact && distinctSignalCategories >= 2)) {
    confidence = 'high';
  } else if (distinctSignalCategories >= 2 || hasHighImpact) {
    confidence = 'medium';
  } else {
    confidence = 'low';
  }

  const topCategories = breakdown.slice(0, 3).map((b) => b.category.replace(/_/g, ' '));
  const explanation =
    breakdown.length === 0
      ? 'No integrity signals recorded.'
      : `Weighted score ${score}/100 (${severity}, ${confidence} confidence) from ${distinctSignalCategories} signal type${distinctSignalCategories === 1 ? '' : 's'}: ${topCategories.join(', ')}. ${INTEGRITY_REVIEW_DISCLAIMER}`;

  return {
    score,
    severity,
    confidence,
    humanReviewRequired: true,
    disclaimer: INTEGRITY_REVIEW_DISCLAIMER,
    distinctSignalCategories,
    breakdown,
    explanation,
  };
}

/** Allowed lifecycle transitions for unified incidents (signal -> review -> decision -> appeal -> resolved). */
export const INCIDENT_TRANSITIONS: Readonly<Record<IncidentReviewStatus, readonly IncidentReviewStatus[]>> = {
  open: ['under_review', 'escalated', 'dismissed_false_positive'],
  under_review: ['escalated', 'dismissed_false_positive', 'warning_issued', 'confirmed_violation'],
  escalated: ['under_review', 'dismissed_false_positive', 'warning_issued', 'confirmed_violation'],
  dismissed_false_positive: ['resolved', 'under_review'],
  warning_issued: ['appealed', 'resolved', 'escalated'],
  confirmed_violation: ['appealed', 'resolved', 'under_review'],
  appealed: ['resolved', 'dismissed_false_positive', 'warning_issued', 'confirmed_violation'],
  resolved: [],
};

export function canTransitionIncident(
  from: IncidentReviewStatus,
  to: IncidentReviewStatus,
): boolean {
  return INCIDENT_TRANSITIONS[from]?.includes(to) ?? false;
}

export function incidentTransitionRequiresNote(to: IncidentReviewStatus): {
  falsePositiveReason: boolean;
  decisionNote: boolean;
} {
  return {
    falsePositiveReason: to === 'dismissed_false_positive',
    decisionNote: to === 'warning_issued' || to === 'confirmed_violation' || to === 'resolved',
  };
}
