export type StyleFamily =
  | 'tcs_nqt_style'
  | 'infosys_style'
  | 'wipro_style'
  | 'cognizant_style'
  | 'accenture_style'
  | 'product_company'
  | 'service_company'
  | 'custom_employer';

export type SectionCategory =
  | 'quantitative'
  | 'logical'
  | 'verbal'
  | 'data_interpretation'
  | 'programming_fundamentals'
  | 'technical_mcq'
  | 'dsa_coding'
  | 'sql_theory'
  | 'cs_fundamentals'
  | 'essay'
  | 'communication'
  | 'technical_interview';

export type RoundKind =
  | 'pre_screen'
  | 'aptitude'
  | 'coding'
  | 'technical'
  | 'communication'
  | 'hr'
  | 'interview';

export type ScoreOutcome = 'pending' | 'shortlisted' | 'passed' | 'rejected' | 'absent' | 'selected';
export type InterviewOutcome = 'scheduled' | 'completed' | 'no_show' | 'selected' | 'hold' | 'rejected';

export interface PlacementOptions {
  drives: Array<{
    id: string;
    company: string;
    roleTitle: string;
    status: string;
    ctc: string | null;
    location: string | null;
    applyBy: string | null;
  }>;
  assignments: Array<{ id: string; title: string; status: string }>;
  students: Array<{
    userId: string;
    name: string | null;
    email: string;
    rollNumber: string | null;
    department: string | null;
  }>;
  interviewers: Array<{
    userId: string;
    name: string | null;
    email: string;
    role: string;
  }>;
}

export interface TemplateSection {
  key: string;
  label: string;
  category: SectionCategory;
  durationMinutes: number;
  questionCount: number;
  marksPerQuestion: number;
  negativeMarks: number;
  description?: string;
}

export interface PlacementTemplate {
  id: string;
  orgId: string | null;
  scope: 'platform' | 'college';
  slug: string;
  name: string;
  styleFamily: StyleFamily;
  styleLabel: string;
  isOfficial: false;
  sections: TemplateSection[];
  durationMinutes: number;
  disclaimer: string;
  description: string | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DriveRoundV2 {
  id: string;
  driveId: string;
  roundNumber: number;
  name: string;
  kind: RoundKind;
  assignmentId: string | null;
  assignmentTitle: string | null;
  cutoffPercent: number | null;
  scheduledAt: string | null;
  createdAt: string;
  counts: { scored: number; shortlisted: number; rejected: number; selected: number };
}

export interface DriveRoundScore {
  id: string;
  driveId: string;
  roundId: string;
  roundNumber: number;
  roundName: string;
  roundKind: RoundKind;
  cutoffPercent: number | null;
  studentId: string;
  studentName: string | null;
  studentEmail: string | null;
  rollNumber: string | null;
  department: string | null;
  score: number;
  maxScore: number;
  percent: number;
  outcome: ScoreOutcome;
  notes: string | null;
  evaluatedBy: string | null;
  evaluatorName: string | null;
  updatedAt: string;
}

export interface DriveInterview {
  id: string;
  driveId: string;
  roundId: string | null;
  roundName: string | null;
  studentId: string;
  studentName: string | null;
  studentEmail: string | null;
  rollNumber: string | null;
  interviewerId: string | null;
  interviewerName: string | null;
  scheduledAt: string;
  durationMinutes: number;
  locationOrLink: string | null;
  outcome: InterviewOutcome;
  score: number | null;
  feedback: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PlacementHistoryRow {
  id: string;
  driveId: string | null;
  studentId: string;
  studentName: string | null;
  studentEmail: string | null;
  rollNumber: string | null;
  company: string;
  roleTitle: string;
  roundName: string | null;
  eventKind: string;
  outcome: string;
  ctc: string | null;
  notes: string | null;
  actorId: string | null;
  actorName: string | null;
  recordedAt: string;
}

export interface EmployerReport {
  notice: string;
  generatedAt: string;
  drive: {
    id: string;
    company: string;
    roleTitle: string;
    jobType: string;
    ctc: string | null;
    location: string | null;
    status: string;
  };
  summary: {
    candidates: number;
    shortlisted: number;
    selected: number;
    rejected: number;
  };
  rounds: Array<{ id: string; roundNumber: number; name: string; kind: RoundKind; cutoffPercent: number | null }>;
  candidates: Array<{
    studentId: string;
    rollNumber: string | null;
    name: string | null;
    email: string | null;
    department: string | null;
    cgpa?: number | null;
    activeBacklogs?: number | null;
    applicationStatus: string;
    measuredReadiness: number | null;
    roundScores: Record<string, { score: number; maxScore: number; percent: number; outcome: string }>;
    latestInterview: { outcome: string; score: number | null; feedback: string | null; scheduledAt: string } | null;
  }>;
}

export interface CompanyFitItem {
  styleFamily: StyleFamily;
  label: string;
  fitScore: number | null;
  measuredDimensions: number;
  totalDimensions: number;
  status: 'measured' | 'not_yet_measured';
  disclaimer: string;
}

export interface ReadinessRecommendation {
  dimension: string;
  label: string;
  score: number | null;
  status: 'not_yet_measured' | 'needs_practice';
  courseHint: string;
  practiceHint: string;
  coursesUrl: string;
  practiceUrl: string;
}

export interface ReadinessProfileRow {
  orgId: string;
  studentId: string;
  studentName?: string | null;
  studentEmail?: string | null;
  rollNumber?: string | null;
  department?: string | null;
  aptitudeScore: number | null;
  codingScore: number | null;
  dsaScore: number | null;
  technicalScore: number | null;
  communicationScore: number | null;
  subjectScore: number | null;
  overallScore: number | null;
  companyFit: CompanyFitItem[];
  evidenceSummary: Record<string, number>;
  computedAt: string;
  recommendations: ReadinessRecommendation[];
}

export interface ReadinessHistoryEntry {
  id: string;
  overallScore: number | null;
  aptitudeScore: number | null;
  codingScore: number | null;
  dsaScore: number | null;
  technicalScore: number | null;
  communicationScore: number | null;
  subjectScore: number | null;
  sourceNote: string | null;
  recordedAt: string;
}

export interface ReadinessDetailResponse {
  student: {
    userId: string;
    name: string | null;
    email: string | null;
    rollNumber: string | null;
    department: string | null;
  };
  profile: ReadinessProfileRow;
  history: ReadinessHistoryEntry[];
  recommendations: ReadinessRecommendation[];
}
