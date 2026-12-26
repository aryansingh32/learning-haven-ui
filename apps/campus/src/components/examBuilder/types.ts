export type ExamState = 'draft' | 'in_review' | 'scheduled' | 'published' | 'active' | 'completed' | 'archived';
export type ExamPreset = 'exam' | 'homework' | 'quiz' | 'lab' | 'placement';
export type ExamType =
  | 'mid_sem' | 'end_sem' | 'unit_test' | 'class_test' | 'department_wide' | 'subject_wise'
  | 'semester_wise' | 'backlog' | 'supplementary' | 'retest' | 'improvement' | 'homework'
  | 'practical' | 'placement_mock' | 'custom';
export type ExamMode = 'online' | 'offline_lab' | 'hybrid';
export type ExamVisibility = 'private' | 'assigned' | 'department' | 'org';
export type NavMode = 'free' | 'sequential';
export type TimerMode = 'whole' | 'section' | 'question';
export type ResultReleaseMode = 'immediately' | 'after_close' | 'manual';
export type AnswerKeyReleaseMode = 'never' | 'after_close' | 'after_result' | 'scheduled' | 'manual';
export type FeedbackTiming = 'never' | 'immediate' | 'after_close' | 'after_result' | 'manual';
export type AudienceTargetType = 'org' | 'department' | 'branch' | 'semester' | 'batch' | 'section' | 'user';
export type SpecialAttemptCategory = 'absentee' | 'retest' | 'improvement' | 'supplementary' | 'medical' | 'technical' | 'other';
export type TemplateCategory = 'subject' | 'semester' | 'department' | 'placement' | 'general';
export type TemplateVisibility = 'private' | 'department' | 'org';

export interface DifficultyDistribution {
  easy?: number;
  medium?: number;
  hard?: number;
  expert?: number;
}

export interface PlacementCriteria {
  minCgpa?: number;
  maxBacklogs?: number;
  minTenth?: number;
  minTwelfth?: number;
  departmentIds?: string[];
  driveId?: string;
  requireDriveRegistration?: boolean;
  minPackageLpa?: number;
}

export interface ExtendedEligibility {
  minCgpa?: number;
  maxBacklogs?: number;
  minTenth?: number;
  minTwelfth?: number;
  departmentIds?: string[];
  minAttendancePercent?: number;
  minPreviousScore?: number;
  previousExamId?: string;
  requiredCourseIds?: string[];
  placementCriteria?: PlacementCriteria;
}

export interface ProctoringPolicy {
  enabled?: boolean;
  requireFullscreen?: boolean;
  blockClipboard?: boolean;
  warnFirst?: boolean;
  maxViolations?: number | null;
  webcamSnapshots?: boolean;
}

export interface GroupConfig {
  teamSubmission?: boolean;
  leaderSubmits?: boolean;
  sharedGrading?: boolean;
  allowSelfForm?: boolean;
  instructions?: string;
}

export interface ExamPresetDef {
  id: ExamPreset;
  label: string;
  description: string;
  defaults: {
    examType: ExamType;
    mode: ExamMode;
    navigationMode: NavMode;
    allowBacktracking: boolean;
    allowReviewFlag: boolean;
    allowAnswerChanges: boolean;
    lockAfterSection: boolean;
    timerMode: TimerMode;
    lateGraceSeconds: number;
    rejectLateSubmissions: boolean;
    allowResume: boolean;
    autoSubmitOnExpiry: boolean;
    maxAttempts: number;
    shuffleQuestions: boolean;
    shuffleOptions: boolean;
    resultRelease: ResultReleaseMode;
    answerKeyReleaseMode: AnswerKeyReleaseMode;
    feedbackTiming: FeedbackTiming;
    proctoring: Required<ProctoringPolicy>;
  };
}

export interface BuilderMeta {
  academicYears: Array<{ id: string; name: string; isCurrent: boolean; status: string }>;
  semesters: Array<{ id: string; academicYearId: string; number: number; label: string; status: string }>;
  departments: Array<{ id: string; name: string; code: string; kind: 'school' | 'department' | 'branch'; parentId: string | null }>;
  subjects: Array<{ id: string; departmentId: string | null; code: string; name: string; subjectType: string }>;
  batches: Array<{ id: string; name: string; departmentId: string | null; currentSemester: number | null; sections: Array<{ id: string; name: string }> }>;
  faculty: Array<{ userId: string; role: string; departmentId: string | null; name: string; email: string | null }>;
  tests: Array<{ id: string; title: string; durationMinutes: number; published: boolean; source: 'college' | 'forge' | 'shared'; questionCount: number }>;
  courses: Array<{ id: string; title: string; ownedByOrg: boolean }>;
  passages: Array<{ id: string; title: string | null; preview: string }>;
  defaults: Record<string, unknown>;
}

export interface ExamSection {
  id: string;
  name: string;
  sortOrder: number;
  instructions: string | null;
  durationMinutes: number | null;
  drawCount: number | null;
  isMandatory: boolean;
  passMarks: number | null;
  negativeMarks: number | null;
  optionalPickCount: number | null;
  navLocked: boolean;
  sectionMarks: number | null;
  difficultyDistribution: DifficultyDistribution | null;
  questionCount: number;
}

export interface AudienceRule {
  id: string;
  targetType: AudienceTargetType;
  targetId: string | null;
  targetLabel: string;
  include: boolean;
  source: 'manual' | 'csv';
  note: string | null;
  createdAt: string;
}

export interface SpecialAttempt {
  id: string;
  userId: string;
  userName: string | null;
  userEmail: string | null;
  category: SpecialAttemptCategory;
  reason: string;
  extraAttempts: number;
  opensAt: string | null;
  closesAt: string | null;
  grantedBy: string | null;
  grantedByName: string | null;
  createdAt: string;
}

export interface ConfigSnapshotMeta {
  id: string;
  attemptId: string | null;
  configVersion: number;
  createdBy: string | null;
  createdByName: string | null;
  createdAt: string;
  snapshot?: Record<string, unknown>;
}

export interface LinkedPassage {
  id: string;
  title: string | null;
  preview: string;
  questionCount?: number;
  questions?: Array<{ id: string; body: string; type: string }>;
}

export interface ExamRecord {
  id: string;
  orgId: string;
  title: string;
  description: string | null;
  instructions: string | null;
  status: 'draft' | 'published' | 'archived';
  examState: ExamState;
  preset: ExamPreset;
  examType: ExamType | null;
  testId: string;
  testTitle: string | null;
  testDurationSeconds: number | null;
  testOwnedByOrg: boolean;
  batchId: string;
  batchName: string;
  sectionId: string | null;
  sectionName: string | null;
  academicYearId: string | null;
  academicYearName: string | null;
  semesterId: string | null;
  semesterLabel: string | null;
  subjectId: string | null;
  subjectName: string | null;
  subjectCode: string | null;
  departmentId: string | null;
  departmentName: string | null;
  departmentCode: string | null;
  courseId: string | null;
  courseTitle: string | null;
  assignedFacultyId: string | null;
  assignedFacultyName: string | null;
  parentExamId: string | null;
  parentExamTitle: string | null;
  opensAt: string;
  closesAt: string;
  durationMinutes: number | null;
  passingMarks: number | null;
  maxAttempts: number;
  language: string;
  mode: ExamMode;
  visibility: ExamVisibility;
  paperVersions: number;
  isGroupExam: boolean;
  groupSize: number | null;
  groupConfig: GroupConfig;
  navigationMode: NavMode;
  allowBacktracking: boolean;
  allowReviewFlag: boolean;
  allowAnswerChanges: boolean;
  lockAfterSection: boolean;
  timerMode: TimerMode;
  lateGraceSeconds: number;
  rejectLateSubmissions: boolean;
  allowResume: boolean;
  autoSubmitOnExpiry: boolean;
  resultRelease: ResultReleaseMode;
  resultsReleasedAt: string | null;
  resultReleaseAt: string | null;
  answerKeyReleaseMode: AnswerKeyReleaseMode;
  answerKeyReleaseAt: string | null;
  feedbackTiming: FeedbackTiming;
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  difficultyDistribution: DifficultyDistribution | null;
  optionalQuestionCount: number | null;
  eligibility: ExtendedEligibility;
  proctoring: ProctoringPolicy;
  approvedBy: string | null;
  approvedByName: string | null;
  approvedAt: string | null;
  configVersion: number;
  audienceCount: number;
  specialAttemptCount: number;
  snapshotCount: number;
  attemptCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ExamDetail extends ExamRecord {
  canApprove: boolean;
  sections: ExamSection[];
  audiences: AudienceRule[];
  specialAttempts: SpecialAttempt[];
  snapshots: ConfigSnapshotMeta[];
  childExams: Array<{ id: string; title: string; examType: ExamType | null; examState: ExamState; opensAt: string; closesAt: string }>;
  passages: LinkedPassage[];
}

export interface EligiblePreview {
  summary: {
    totalMatched: number;
    eligible: number;
    excluded: number;
    ineligible: number;
    unverifiedCriteriaCount: number;
  };
  unverifiedCriteria: string[];
  students: Array<{
    userId: string;
    name: string | null;
    email: string | null;
    rollNumber: string | null;
    registrationNumber: string | null;
    source: string;
    status: 'eligible' | 'excluded' | 'ineligible';
    cgpa: number | null;
    activeBacklogs: number | null;
    tenthPercent: number | null;
    twelfthPercent: number | null;
    previousScorePercent: number | null;
    reasons: string[];
  }>;
}

export interface ExamTemplate {
  id: string;
  name: string;
  description: string | null;
  category: TemplateCategory;
  subjectId: string | null;
  subjectName: string | null;
  departmentId: string | null;
  departmentName: string | null;
  visibility: TemplateVisibility;
  version: number;
  config: Record<string, unknown>;
  createdBy: string | null;
  createdByName: string | null;
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
}

export interface ExamTemplateVersion {
  id: string;
  version: number;
  name: string;
  description: string | null;
  category: TemplateCategory;
  visibility: TemplateVisibility;
  config: Record<string, unknown>;
  changeNote: string | null;
  createdByName: string | null;
  createdAt: string;
}

export const STATE_META: Record<ExamState, { label: string; variant: 'default' | 'secondary' | 'outline' | 'success' | 'warning' | 'destructive' }> = {
  draft: { label: 'Draft', variant: 'secondary' },
  in_review: { label: 'In Review', variant: 'warning' },
  scheduled: { label: 'Scheduled', variant: 'outline' },
  published: { label: 'Published', variant: 'default' },
  active: { label: 'Active', variant: 'success' },
  completed: { label: 'Completed', variant: 'secondary' },
  archived: { label: 'Archived', variant: 'destructive' },
};

export const STATE_ORDER: ExamState[] = ['draft', 'in_review', 'scheduled', 'published', 'active', 'completed', 'archived'];

export const EXAM_TYPE_OPTIONS: Array<{ value: ExamType; label: string }> = [
  { value: 'mid_sem', label: 'Mid-Semester' },
  { value: 'end_sem', label: 'End-Semester' },
  { value: 'unit_test', label: 'Unit Test' },
  { value: 'class_test', label: 'Class Test' },
  { value: 'department_wide', label: 'Department-Wide' },
  { value: 'subject_wise', label: 'Subject-Wise' },
  { value: 'semester_wise', label: 'Semester-Wise' },
  { value: 'backlog', label: 'Backlog' },
  { value: 'supplementary', label: 'Supplementary' },
  { value: 'retest', label: 'Retest' },
  { value: 'improvement', label: 'Improvement' },
  { value: 'homework', label: 'Homework' },
  { value: 'practical', label: 'Practical / Lab' },
  { value: 'placement_mock', label: 'Placement Mock' },
  { value: 'custom', label: 'Custom' },
];

export const SELECT_CLS =
  'min-h-11 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50';
