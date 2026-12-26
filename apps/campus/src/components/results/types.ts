export interface GradeBand {
  grade: string;
  minPercent: number;
  maxPercent: number;
  gradePoint: number;
  pass: boolean;
}

export interface GradeScale {
  id: string;
  orgId: string;
  name: string;
  isDefault: boolean;
  bands: GradeBand[];
  createdAt: string;
  updatedAt: string;
}

export interface ResultsOptions {
  assignments: Array<{
    id: string;
    title: string;
    status: string;
    batchId: string | null;
    academicYearId: string | null;
    semesterId: string | null;
    subjectId: string | null;
    departmentId: string | null;
    passingMarks: number | null;
    closesAt: string | null;
  }>;
  academicYears: Array<{ id: string; name: string; isCurrent: boolean; status: string }>;
  semesters: Array<{ id: string; label: string; number: number; academicYearId: string; status: string }>;
  subjects: Array<{ id: string; code: string; name: string; credits: number; departmentId: string | null }>;
  batches: Array<{ id: string; name: string; departmentId: string | null }>;
  departments: Array<{ id: string; name: string; code: string }>;
  gradeScales: Array<{ id: string; name: string; isDefault: boolean; bands: GradeBand[]; createdAt: string; updatedAt: string }>;
  students: Array<{ id: string; name: string | null; email: string; rollNumber: string | null }>;
}

export interface ResultRecordRow {
  id: string;
  assignmentId?: string;
  assignmentTitle?: string;
  studentId: string;
  studentName: string;
  email?: string | null;
  rollNumber: string | null;
  attemptId?: string | null;
  subjectCode?: string | null;
  subjectName?: string | null;
  batchName?: string | null;
  semesterLabel?: string | null;
  departmentName?: string | null;
  internalMarks: number;
  finalMarks: number;
  totalMarks: number;
  maxMarks: number;
  percent: number;
  letterGrade: string | null;
  gradePoint: number;
  credits: number;
  passed: boolean;
  isAbsent: boolean;
  isBacklog: boolean;
  withheld: boolean;
  withheldReason: string | null;
  rankInCohort: number | null;
  percentile: number | null;
  version: number;
  publishedAt: string | null;
}

export interface PublicationState {
  id: string;
  status: 'draft' | 'scheduled' | 'published' | 'revoked';
  scheduledFor: string | null;
  publishedAt: string | null;
  publishedBy: string | null;
  visibilityNote: string | null;
  updatedAt: string;
}

export interface AssignmentResultsSummary {
  assignment: {
    id: string;
    title: string;
    batchName: string | null;
    subjectCode: string | null;
    subjectName: string | null;
    semesterLabel: string | null;
    academicYearName: string | null;
    passingMarks: number | null;
  };
  publication: PublicationState | null;
  stats: {
    totalStudents: number;
    present: number;
    absent: number;
    passed: number;
    backlogs: number;
    withheld: number;
    averagePercent: number | null;
    highestPercent: number | null;
    lowestPercent: number | null;
    gradeDistribution: Record<string, number>;
  };
  toppers: ResultRecordRow[];
  records: ResultRecordRow[];
}

export interface SemesterSummaryRow {
  id: string;
  studentId: string;
  studentName: string;
  rollNumber: string | null;
  semesterId: string;
  semesterLabel: string;
  academicYearId: string | null;
  academicYearName: string | null;
  totalCredits: number;
  earnedCredits: number;
  sgpa: number | null;
  cgpa: number | null;
  backlogs: number;
  status: 'pass' | 'backlog' | 'withheld' | 'pending';
  computedAt: string;
}

export interface ResultHistoryRow {
  id: string;
  resultRecordId: string | null;
  studentId: string;
  studentName: string;
  studentRoll: string | null;
  version: number;
  eventType: string;
  snapshot: Record<string, unknown>;
  reason: string | null;
  actorId: string | null;
  actorName: string;
  createdAt: string;
}

export interface AnswerKeyRelease {
  id: string;
  kind: 'provisional' | 'final';
  releasedAt: string;
  releasedBy: string | null;
  releasedByName: string | null;
  objectionDeadline: string | null;
  notes: string | null;
  createdAt: string;
}

export interface AnswerKeyAmendment {
  id: string;
  questionId: string;
  action: 'correct_key' | 'withdraw_full_marks' | 'withdraw_drop_total' | 'bonus_marks';
  amendedKey: {
    correct_options?: string[];
    nat_answer?: number;
    nat_tolerance?: number;
    text_answers?: string[];
    case_sensitive?: boolean;
    bonus?: number;
  };
  reason: string;
  approvedBy: string | null;
  approvedByName: string | null;
  createdAt: string;
}

export interface AssignmentQuestionLite {
  id: string;
  type: string;
  body: string;
  options: Array<{ id: string; text: string }> | null;
  correctOptions: string[] | null;
  natAnswer: number | null;
  natTolerance: number | null;
  textAnswers: string[] | null;
  marks: number;
  negativeMarks: number;
  sortOrder: number;
}

export interface AssignmentKeysPayload {
  releases: AnswerKeyRelease[];
  amendments: AnswerKeyAmendment[];
  questions: AssignmentQuestionLite[];
}

export interface QuestionObjectionRow {
  id: string;
  assignmentId: string;
  attemptId: string | null;
  questionId: string;
  questionBody: string;
  studentId: string;
  studentName: string;
  studentRoll: string | null;
  claimText: string;
  evidenceUrl: string | null;
  status: 'submitted' | 'under_review' | 'accepted' | 'rejected' | 'resolved';
  reviewerNote: string | null;
  committeeDecision: string | null;
  reviewedBy: string | null;
  reviewedByName: string | null;
  decidedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ReevaluationRow {
  id: string;
  assignmentId: string;
  attemptId: string;
  studentId: string;
  studentName: string;
  studentRoll: string | null;
  questionId: string | null;
  reason: string;
  status: 'requested' | 'assigned' | 'completed' | 'rejected';
  oldMarks: number | null;
  newMarks: number | null;
  decisionNote: string | null;
  handledBy: string | null;
  handledByName: string | null;
  createdAt: string;
  resolvedAt: string | null;
}

export interface MarksheetPayload {
  orgId: string;
  orgName: string;
  verificationCode: string;
  issuedAt: string;
  student: {
    id: string;
    name: string;
    email: string | null;
    rollNumber: string | null;
    registrationNumber: string | null;
    departmentName: string | null;
  };
  semester: {
    id: string;
    label: string;
    academicYearId: string;
    academicYearName: string;
  };
  summary: {
    totalCredits: number;
    earnedCredits: number;
    sgpa: number | null;
    cgpa: number | null;
    backlogs: number;
    status: string;
  };
  records: Array<{
    id: string;
    assignmentId: string;
    assignmentTitle: string;
    subjectCode: string | null;
    subjectName: string;
    internalMarks: number;
    finalMarks: number;
    totalMarks: number;
    maxMarks: number;
    percent: number;
    credits: number;
    letterGrade: string | null;
    gradePoint: number;
    passed: boolean;
    isAbsent: boolean;
    isBacklog: boolean;
    withheld: boolean;
    withheldReason: string | null;
    rankInCohort: number | null;
    percentile: number | null;
    version: number;
    publishedAt: string | null;
    statusLabel: string;
  }>;
}
