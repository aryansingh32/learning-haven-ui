// Canonical types & honesty guarantees for Forge Campus W10 Integrity & Security Engine.
// ZERO external dependencies. Runs identically in Node and browser environments.

export const INTEGRITY_REVIEW_DISCLAIMER =
  'Evidence for human review only — never an automatic cheating verdict.' as const;

export const DELIVERY_MODES = [
  'standard',
  'monitored',
  'computer_lab',
  'seb',
  'seb_pending_ext',
] as const;
export type DeliveryMode = (typeof DELIVERY_MODES)[number];

export const INCIDENT_SEVERITIES = [
  'low',
  'medium',
  'high',
  'critical',
  'review_required',
] as const;
export type IntegritySeverity = (typeof INCIDENT_SEVERITIES)[number];

export type ConfidenceLevel = 'low' | 'medium' | 'high';

export const INCIDENT_SOURCES = [
  'browser',
  'invigilator',
  'similarity',
  'system',
  'secure_client',
] as const;
export type IncidentSource = (typeof INCIDENT_SOURCES)[number];

export const INCIDENT_REVIEW_STATUSES = [
  'open',
  'under_review',
  'escalated',
  'dismissed_false_positive',
  'warning_issued',
  'confirmed_violation',
  'appealed',
  'resolved',
] as const;
export type IncidentReviewStatus = (typeof INCIDENT_REVIEW_STATUSES)[number];

export const APPEAL_STATUSES = [
  'submitted',
  'reviewing',
  'upheld',
  'overturned',
] as const;
export type AppealStatus = (typeof APPEAL_STATUSES)[number];

export const INVIGILATOR_ACTIONS = [
  'manual_id_check',
  'warning',
  'pause',
  'resume',
  'terminate',
  'room_scan_request',
  'escalate',
  'note',
] as const;
export type InvigilatorActionType = (typeof INVIGILATOR_ACTIONS)[number];

export interface TokenWithLine {
  /** Normalized structural token ('V', 'N', 'S', keyword, or operator). */
  token: string;
  /** 1-based line number in the original source text. */
  line: number;
  /** Original raw lexeme (for span display only, never hashed). */
  raw: string;
}

export interface WinnowFingerprint {
  hash: number;
  startIndex: number;
  endIndex: number;
  startLine: number;
  endLine: number;
}

export interface RichCodeFingerprint {
  tokenCount: number;
  tokens: TokenWithLine[];
  fingerprints: WinnowFingerprint[];
  uniqueHashes: Set<number>;
  normalizedHash: string;
  boilerplateStrippedCount: number;
}

export interface SharedFragment {
  lineStartA: number;
  lineEndA: number;
  lineStartB: number;
  lineEndB: number;
  snippetA: string;
  snippetB: string;
  tokenCount: number;
  matchHash: string;
}

export interface CodeComparisonOptions {
  k?: number;
  windowSize?: number;
  starterCode?: string | null;
  extraBoilerplate?: readonly string[];
  minTokens?: number;
  minFingerprints?: number;
  minFragmentTokens?: number;
  maxFragments?: number;
}

export interface CodeSimilarityResult {
  jaccard: number;
  containment: number;
  /** 0..100 weighted similarity percentage for human review triage. */
  combinedScore: number;
  exactNormalizedMatch: boolean;
  sharedFragments: SharedFragment[];
  tokenCountA: number;
  tokenCountB: number;
  sharedHashCount: number;
  belowMinimumThreshold: boolean;
  humanReviewRequired: true;
}

export interface SubmissionItem {
  id: string;
  studentId?: string;
  attemptId?: string;
  assignmentId?: string;
  batchId?: string | null;
  content: string;
  starterCode?: string | null;
  submittedAt?: string | null;
}

export interface SimilarSubmissionPair {
  idA: string;
  idB: string;
  attemptA?: string;
  attemptB?: string;
  studentA?: string;
  studentB?: string;
  sameStudent: boolean;
  crossBatch: boolean;
  crossAssignment: boolean;
  /** 0..100 percentage score. */
  score: number;
  jaccard: number;
  containment: number;
  cosine?: number;
  exactHashMatch: boolean;
  timingDeltaSeconds: number | null;
  sharedFragments: SharedFragment[];
  humanReviewRequired: true;
}

export interface WrittenComparisonOptions {
  shingleSize?: number;
  minWords?: number;
  minShingles?: number;
  minFragmentWords?: number;
  maxFragments?: number;
  excludeStopwords?: boolean;
}

export interface WrittenSimilarityResult {
  shingleJaccard: number;
  shingleContainment: number;
  cosine: number;
  /** 0..100 weighted similarity percentage for human review triage. */
  combinedScore: number;
  exactHashMatch: boolean;
  hashA: string;
  hashB: string;
  sharedFragments: SharedFragment[];
  wordCountA: number;
  wordCountB: number;
  belowMinimumThreshold: boolean;
  humanReviewRequired: true;
}

export interface HashCheckItem {
  id: string;
  studentId?: string;
  attemptId?: string;
  /** Raw text/content OR precomputed lowercase SHA-256 hex digest. */
  content?: string;
  sha256?: string;
  label?: string;
}

export interface DuplicateHashGroup {
  sha256: string;
  items: Array<{ id: string; studentId?: string; attemptId?: string; label?: string }>;
  distinctStudents: number;
  humanReviewRequired: true;
}

export interface RevisionSummary {
  previousHash: string;
  nextHash: string;
  changed: boolean;
  previousChars: number;
  nextChars: number;
  previousWords: number;
  nextWords: number;
  charsAdded: number;
  charsRemoved: number;
  charDelta: number;
  wordDelta: number;
  linesAdded: number;
  linesRemoved: number;
  changeRatio: number;
  largeInsertDetected: boolean;
  humanReviewRequired: true;
}

export interface WrongAnswerSubmission {
  attemptId: string;
  studentId: string;
  questionId: string;
  /** Raw selected option IDs/indices (for MCQ/MSQ) or text/code output. */
  selectedOptions?: string[] | null;
  answerText?: string | null;
  isCorrect: boolean;
  submittedAt?: string | null;
}

export interface WrongAnswerCluster {
  questionId: string;
  answerSignature: string;
  displayAnswer: string;
  cohortSize: number;
  matchCount: number;
  cohortShare: number;
  rarityScore: number;
  students: Array<{ studentId: string; attemptId: string }>;
  humanReviewRequired: true;
}

export interface TimedSubmission {
  attemptId: string;
  studentId: string;
  submittedAt: string;
  startedAt?: string | null;
  scorePercent?: number | null;
}

export interface TimingCluster {
  windowStartIso: string;
  windowEndIso: string;
  spanSeconds: number;
  count: number;
  nearDeadline: boolean;
  attempts: Array<{ attemptId: string; studentId: string; submittedAt: string }>;
  humanReviewRequired: true;
}

export type RiskSignalCategory =
  | 'tab_switch'
  | 'window_blur'
  | 'fullscreen_exit'
  | 'copy_paste'
  | 'context_menu'
  | 'print_attempt'
  | 'devtools_open'
  | 'multiple_screens'
  | 'screenshot_key'
  | 'large_paste'
  | 'device_change'
  | 'multiple_active_session'
  | 'camera_off'
  | 'screen_share_denied'
  | 'code_similarity'
  | 'written_similarity'
  | 'duplicate_hash'
  | 'wrong_answer_cluster'
  | 'timing_cluster'
  | 'invigilator_flag'
  | 'manual_id_mismatch'
  | 'other';

export interface RiskSignalInput {
  category: RiskSignalCategory | string;
  /** Number of occurrences (default 1). */
  count?: number;
  /** Optional 0..1 intensity (e.g. similarity ratio 0.88). */
  strength?: number;
  /** Optional human-readable note explaining the signal. */
  detail?: string;
}

export interface RiskBreakdownItem {
  category: string;
  count: number;
  strength: number;
  rawWeight: number;
  contribution: number;
  note?: string;
}

export interface RiskAssessment {
  /** Deterministic weighted score clamped to [0, 100]. */
  score: number;
  /** Categorical severity; scores with single high-impact signals yield 'review_required'. */
  severity: IntegritySeverity;
  confidence: ConfidenceLevel;
  /** Always true — automated signals NEVER produce an automatic cheating verdict. */
  humanReviewRequired: true;
  disclaimer: typeof INTEGRITY_REVIEW_DISCLAIMER;
  distinctSignalCategories: number;
  breakdown: RiskBreakdownItem[];
  explanation: string;
}
