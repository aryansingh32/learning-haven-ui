export type RubricKind = 'descriptive' | 'project' | 'practical' | 'viva' | 'peer';

export interface EvalAssignmentOption {
  id: string;
  title: string;
  status: string;
  testId: string;
  enforceBlind: boolean;
  gradeLocked: boolean;
  evaluatorsRequired: number;
}

export interface EvalRubricOption {
  id: string;
  name: string;
  kind: RubricKind;
  totalMarks: number;
  isTemplate: boolean;
}

export interface EvalPersonOption {
  userId: string;
  name: string;
  email: string;
  role?: string;
  rollNumber?: string | null;
}

export interface EvalOptions {
  assignments: EvalAssignmentOption[];
  rubrics: EvalRubricOption[];
  evaluators: EvalPersonOption[];
  students: EvalPersonOption[];
}

export interface EvalPolicy {
  assignmentId: string;
  enforceBlind: boolean;
  evaluatorsRequired: number;
  varianceThreshold: number;
  moderationRequired: boolean;
  gradeLocked: boolean;
  lockedBy: string | null;
  lockedAt: string | null;
  lockReason: string | null;
  unlockedBy: string | null;
  unlockedAt: string | null;
  unlockReason: string | null;
  rubricId: string | null;
  slaHours: number;
  scoringRules: Record<string, unknown>;
  peerReviewEnabled: boolean;
  peerReviewsPerSubmission: number;
  updatedAt: string | null;
}

export interface RubricLevel {
  label: string;
  score: number;
  descriptor: string;
}

export interface RubricCriterion {
  id: string;
  title: string;
  description?: string;
  maxMarks: number;
  levels: RubricLevel[];
}

export interface RubricItem {
  id: string;
  name: string;
  description: string | null;
  kind: RubricKind;
  criteria: RubricCriterion[];
  totalMarks: number;
  isTemplate: boolean;
  generatorSource: 'manual' | 'deterministic_template';
  createdAt: string;
  updatedAt: string;
}

export interface PendingQueueItem {
  id: string;
  source: 'evaluator_assignment' | 'pending_attempt' | 'peer_review';
  assignmentId: string;
  assignmentTitle: string;
  attemptId: string;
  blinded: boolean;
  studentLabel: string;
  rollNumber: string | null;
  assignee: string | null;
  ageHours: number;
  slaHours: number;
  overdue: boolean;
  slaStatus: 'overdue' | 'at_risk' | 'on_track';
  createdAt: string;
  passNumber?: number;
  status?: string;
  dueAt?: string | null;
}

export interface PendingQueueResponse {
  summary: { total: number; overdue: number; atRisk: number; onTrack: number };
  items: PendingQueueItem[];
}

export interface EvaluatorAssignmentRow {
  id: string;
  attemptId: string;
  evaluatorId: string;
  evaluatorName: string;
  passNumber: number;
  status: 'assigned' | 'in_progress' | 'submitted' | 'reconciled';
  dueAt: string | null;
  assignedAt: string;
  submittedAt: string | null;
  reconciledAt: string | null;
  blinded: boolean;
  blindToken: string | null;
  studentLabel: string;
  studentEmail?: string;
  rollNumber?: string | null;
}

export interface EvaluationQuestionInfo {
  id: string;
  body: string;
  questionType: string;
  maxMarks: number;
}

export interface PassScoreEntry {
  id: string;
  passNumber: number;
  marks: number;
  evaluatorName: string;
  status: 'draft' | 'submitted' | 'moderated' | 'approved' | 'locked';
  feedback: string | null;
  rubricBreakdown: Array<{ criterionId: string; score: number; comment?: string }>;
}

export interface AttemptScoreOverview {
  attemptId: string;
  status: string;
  score: number | null;
  totalMarks: number;
  gradingStatus: string;
  submittedAt: string | null;
  blinded: boolean;
  blindToken: string | null;
  studentLabel: string;
  studentEmail?: string;
  rollNumber?: string | null;
  passTotals: Record<string, number>;
  variance: number;
  varianceExceeded: boolean;
  questionScores: Record<string, PassScoreEntry[]>;
}

export interface AssignmentScoresResponse {
  enforceBlind: boolean;
  evaluatorsRequired: number;
  varianceThreshold: number;
  moderationRequired: boolean;
  gradeLocked: boolean;
  rubricId: string | null;
  questions: EvaluationQuestionInfo[];
  attempts: AttemptScoreOverview[];
}

export interface AdjustmentRow {
  id: string;
  attemptId: string;
  questionId: string | null;
  studentLabel: string;
  oldMarks: number | null;
  newMarks: number;
  reason: string;
  adjustmentKind: string;
  actorName: string;
  createdAt: string;
}

export interface BulkPreviewResponse {
  enforceBlind: boolean;
  gradeLocked: boolean;
  resolved: Array<{
    line: number;
    attemptId: string;
    studentLabel: string;
    questionId: string;
    oldMarks: number | null;
    newMarks: number;
    maxMarks: number;
    feedback: string | null;
    reason: string | null;
  }>;
  errors: Array<{ line: number; field?: string; message: string }>;
  summary: { totalRows: number; readyRows: number; errorRows: number };
}

export interface PeerReviewRow {
  id: string;
  submissionAttemptId: string;
  isAnonymous: boolean;
  authorLabel: string;
  reviewerLabel: string;
  marks: number | null;
  rubricBreakdown: unknown[];
  feedback: string | null;
  status: 'assigned' | 'submitted' | 'flagged';
  submittedAt: string | null;
  createdAt: string;
}

export interface ScorecardRow {
  id: string;
  assignmentId: string | null;
  studentId: string;
  studentName: string;
  rollNumber: string | null;
  teamLabel: string | null;
  kind: 'project' | 'practical' | 'viva';
  title: string;
  rubricId: string | null;
  rubricName: string | null;
  scores: Array<{ criterionId: string; score: number; comment?: string }>;
  totalMarks: number;
  awardedMarks: number;
  remarks: string | null;
  evaluatorName: string | null;
  status: 'draft' | 'submitted' | 'approved' | 'locked';
  createdAt: string;
  updatedAt: string;
}

export interface ComplexityResponse {
  language: string;
  totalLines: number;
  loc: number;
  blankLines: number;
  commentLines: number;
  branchCount: number;
  cyclomaticComplexity: number;
  loopCount: number;
  maxNestingDepth: number;
  maxLoopNestingDepth: number;
  recursionDetected: boolean;
  sortDetected: boolean;
  estimatedBigO: string;
  estimatedSpaceHeuristic: string;
  isHeuristic: true;
  disclaimer: string;
  warnings: string[];
}
