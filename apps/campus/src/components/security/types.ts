export const INTEGRITY_DISCLAIMER =
  'Evidence for human review only — never an automatic cheating verdict.';

export type SeverityLevel = 'low' | 'medium' | 'high' | 'critical' | 'review_required';
export type IncidentStatus =
  | 'open'
  | 'under_review'
  | 'escalated'
  | 'dismissed_false_positive'
  | 'warning_issued'
  | 'confirmed_violation'
  | 'appealed'
  | 'resolved';
export type IncidentSource = 'browser' | 'invigilator' | 'similarity' | 'system' | 'secure_client';
export type DeliveryMode = 'standard' | 'monitored' | 'computer_lab' | 'seb' | 'seb_pending_ext';
export type InvigilatorActionType =
  | 'manual_id_check'
  | 'warning'
  | 'pause'
  | 'resume'
  | 'terminate'
  | 'room_scan_request'
  | 'escalate'
  | 'note';

export interface AssignmentOption {
  id: string;
  title: string;
  status: string;
  batchName?: string;
}

export interface StudentOption {
  userId: string;
  name: string;
  email: string;
  rollNumber: string | null;
}

export interface InvigilatorOption {
  userId: string;
  name: string;
  email: string;
  role: string;
}

export interface IncidentRow {
  id: string;
  orgId: string;
  incidentCode: string;
  assignmentId: string;
  assignmentTitle: string;
  attemptId: string | null;
  studentId: string;
  studentName: string;
  studentEmail: string;
  rollNumber: string | null;
  occurredAt: string;
  durationSeconds: number | null;
  category: string;
  severity: SeverityLevel;
  riskScore: number;
  confidence: number;
  source: IncidentSource;
  evidence: Record<string, unknown>;
  reviewStatus: IncidentStatus;
  assignedReviewerId: string | null;
  assignedReviewerName: string | null;
  decision: string | null;
  decisionNote: string | null;
  falsePositiveReason: string | null;
  studentNotifiedAt: string | null;
  decidedBy: string | null;
  decidedAt: string | null;
  appealCount?: number;
}

export interface IncidentHistoryItem {
  id: string;
  fromStatus: string | null;
  toStatus: string;
  action: string;
  actorId: string | null;
  actorName: string | null;
  note: string | null;
  createdAt: string;
}

export interface IncidentAppealItem {
  id: string;
  studentId: string;
  appealText: string;
  evidenceNote: string | null;
  status: 'submitted' | 'reviewing' | 'upheld' | 'overturned';
  decisionNote: string | null;
  decidedBy: string | null;
  decidedByName: string | null;
  createdAt: string;
  decidedAt: string | null;
}

export interface AttemptSummary {
  attemptId: string;
  studentId: string;
  studentName: string;
  email: string;
  rollNumber: string | null;
  status: string;
  startedAt: string;
  submittedAt: string | null;
  pausedAt: string | null;
  violationCount: number;
  messageCount: number;
  actionCount: number;
  incidentCount: number;
}

export interface InvigilatorActionRow {
  id: string;
  assignmentId: string;
  attemptId: string;
  actorId: string | null;
  actorName: string | null;
  action: InvigilatorActionType;
  message: string | null;
  evidenceRef: string | null;
  createdAt: string;
}

export interface ProctorMessageRow {
  id: string;
  assignmentId: string;
  attemptId: string;
  senderId: string;
  senderName: string;
  senderRole: 'invigilator' | 'student';
  body: string;
  createdAt: string;
}

export interface AllocationRow {
  id: string;
  assignmentId: string;
  invigilatorId: string;
  invigilatorName: string;
  studentId: string;
  studentName: string;
  rollNumber: string | null;
  assignedAt: string;
}

export interface SecuritySettings {
  assignmentId: string;
  orgId: string;
  deliveryMode: DeliveryMode;
  blockPrint: boolean;
  detectDevtools: boolean;
  detectMultiScreen: boolean;
  requireScreenSharePerm: boolean;
  singleActiveSession: boolean;
  webcamDisclosureText: string | null;
  screenDisclosureText: string | null;
  updatedAt: string | null;
}

export interface SimilarityJobRow {
  id: string;
  assignmentId: string;
  compareScope: 'within_assignment' | 'cross_batch' | 'historical';
  kind: 'code' | 'written' | 'answers';
  status: 'queued' | 'running' | 'completed' | 'failed';
  pairsFlagged: number;
  lastError: string | null;
  requestedByName: string | null;
  createdAt: string;
  completedAt: string | null;
}

export interface SharedFragmentView {
  lineStartA?: number;
  lineEndA?: number;
  lineStartB?: number;
  lineEndB?: number;
  snippetA?: string;
  snippetB?: string;
  tokenCount?: number;
  matchHash?: string;
  type?: string;
  answer?: string;
  cohortShare?: number;
  cohortSize?: number;
}

export interface SimilarityPairRow {
  id: string;
  jobId: string;
  assignmentId: string;
  attemptA: string;
  attemptB: string;
  questionId: string | null;
  questionTitle: string | null;
  kind: 'code' | 'written' | 'answers';
  score: number;
  sharedFragments: SharedFragmentView[];
  timingDeltaSeconds: number | null;
  reviewStatus: 'pending' | 'dismissed' | 'escalated';
  reviewerNote: string | null;
  createdAt: string;
  studentAName: string;
  studentARoll: string | null;
  batchAName: string | null;
  studentBName: string;
  studentBRoll: string | null;
  batchBName: string | null;
}

export interface AnswerRevisionRow {
  id: string;
  attemptId: string;
  questionId: string;
  studentName: string;
  contentKind: 'code' | 'written' | 'other';
  contentHash: string;
  charCount: number;
  wordCount: number;
  charsAdded: number;
  charsRemoved: number;
  largeInsert: boolean;
  createdAt: string;
}

export const SEVERITY_META: Record<
  SeverityLevel,
  { label: string; variant: 'default' | 'secondary' | 'destructive' | 'warning' | 'outline' }
> = {
  low: { label: 'Low', variant: 'secondary' },
  medium: { label: 'Medium', variant: 'outline' },
  high: { label: 'High', variant: 'warning' },
  critical: { label: 'Critical', variant: 'destructive' },
  review_required: { label: 'Review Required', variant: 'warning' },
};

export const STATUS_META: Record<
  IncidentStatus,
  { label: string; variant: 'default' | 'secondary' | 'destructive' | 'success' | 'warning' | 'outline' }
> = {
  open: { label: 'Open', variant: 'outline' },
  under_review: { label: 'Under review', variant: 'default' },
  escalated: { label: 'Escalated', variant: 'warning' },
  dismissed_false_positive: { label: 'Dismissed (FP)', variant: 'secondary' },
  warning_issued: { label: 'Warning issued', variant: 'warning' },
  confirmed_violation: { label: 'Confirmed', variant: 'destructive' },
  appealed: { label: 'Appealed', variant: 'default' },
  resolved: { label: 'Resolved', variant: 'success' },
};

export const DELIVERY_MODE_META: Record<DeliveryMode, { label: string; description: string }> = {
  standard: {
    label: 'Standard browser',
    description: 'Honest web exam mode with tab/focus signals and optional single-session check.',
  },
  monitored: {
    label: 'Monitored browser',
    description: 'Adds print/devtools/multi-screen telemetry, optional screen-share permission signal, and manual chat checks.',
  },
  computer_lab: {
    label: 'Computer lab',
    description: 'For supervised campus labs with in-person invigilators and seating verification.',
  },
  seb: {
    label: 'Safe Exam Browser (.seb)',
    description: 'Generates a signed .seb config file and verifies X-SafeExamBrowser-ConfigKeyHash headers. Desktop lockdown runs inside the SEB client.',
  },
  seb_pending_ext: {
    label: 'SEB / Secure client (pending extension)',
    description: 'Tracks secure-client policy intent honestly; native OS lockdown is not active in web-only mode.',
  },
};

export const NEXT_TRANSITIONS: Record<IncidentStatus, IncidentStatus[]> = {
  open: ['under_review', 'escalated', 'dismissed_false_positive'],
  under_review: ['escalated', 'dismissed_false_positive', 'warning_issued', 'confirmed_violation'],
  escalated: ['under_review', 'dismissed_false_positive', 'warning_issued', 'confirmed_violation'],
  dismissed_false_positive: ['resolved', 'under_review'],
  warning_issued: ['appealed', 'resolved', 'escalated'],
  confirmed_violation: ['appealed', 'resolved', 'under_review'],
  appealed: ['resolved', 'dismissed_false_positive', 'warning_issued', 'confirmed_violation'],
  resolved: [],
};
