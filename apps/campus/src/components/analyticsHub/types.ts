export interface AnalyticsOptions {
  subjects: Array<{ id: string; code: string; name: string; departmentId: string | null }>;
  academicYears: Array<{ id: string; name: string; isCurrent: boolean }>;
  semesters: Array<{ id: string; label: string; number: number; academicYearId: string }>;
  departments: Array<{ id: string; name: string; code: string }>;
  batches: Array<{ id: string; name: string; departmentId: string | null }>;
  assignments: Array<{
    id: string;
    title: string;
    subjectId: string | null;
    batchId: string | null;
    status: string;
    closesAt: string | null;
  }>;
  centres: Array<{ id: string; name: string; code: string }>;
  students: Array<{ id: string; rollNumber: string | null; name: string; email: string | null; departmentId: string | null }>;
}

export interface InstitutionOverview {
  kpis: {
    students: number;
    faculty: number;
    departments: number;
    publishedExams: number;
    completedAttempts: number;
    averageScorePercent: number | null;
    passRatePercent: number | null;
    activeBacklogs: number;
    openIncidents: number;
    recentIncidents30d: number;
    activeRemedialPlans: number;
    attendanceRatePercent: number | null;
  };
  monthlyTrend: Array<{ month: string; attempts: number; averagePercent: number | null }>;
}

export interface CompareResponse {
  groupBy: 'department' | 'branch' | 'semester' | 'academic_year';
  rows: Array<{
    id: string;
    label: string;
    code: string | null;
    exams: number;
    studentsTested: number;
    attempts: number;
    averagePercent: number | null;
    passRatePercent: number | null;
  }>;
}

export interface CourseOutcomeRow {
  id: string;
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  code: string;
  description: string;
  targetPercent: number;
  poMappings: Record<string, number>;
  mappedQuestions: number;
  createdAt: string;
}

export interface CoAttainmentResponse {
  subjectId: string;
  thresholds: { level3: number; level2: number; level1: number };
  courseOutcomes: Array<{
    coId: string;
    code: string;
    description: string;
    targetPercent: number;
    mappedQuestions: number;
    studentsEvaluated: number;
    studentsAttained: number;
    attainmentPercent: number | null;
    averageScorePercent: number | null;
    level: 0 | 1 | 2 | 3 | null;
    poMappings: Record<string, number>;
  }>;
  programOutcomes: Array<{
    poCode: string;
    attainmentPercent: number | null;
    weightedLevel: number | null;
    mappedCos: Array<{ coCode: string; mappingLevel: number; coAttainmentPercent: number | null }>;
  }>;
}

export interface CiaScheme {
  id: string;
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  academicYearId: string | null;
  academicYearName: string | null;
  semesterId: string | null;
  semesterLabel: string | null;
  name: string;
  components: Array<{ label: string; assignmentIds: string[]; weightPercent: number; maxMarks: number }>;
  createdAt: string;
}

export interface CiaComputeResponse {
  scheme: {
    id: string;
    subjectId: string;
    name: string;
    components: Array<{ label: string; assignmentIds: string[]; weightPercent: number; maxMarks: number }>;
  };
  rows: Array<{
    userId: string;
    rollNumber: string | null;
    name: string | null;
    email: string | null;
    hasScores: boolean;
    totalWeightedScore: number;
    configuredWeightPercent: number;
    normalizedPercent: number | null;
    weightsSumTo100: boolean;
    components: Array<{
      label: string;
      weightPercent: number;
      maxMarks: number;
      earnedMarks: number | null;
      weightedScore: number;
      percent: number | null;
    }>;
  }>;
}

export interface DistractorStat {
  optionId: string;
  isCorrect: boolean;
  count: number;
  share: number;
  upperRate: number | null;
  lowerRate: number | null;
  isNonFunctioning: boolean;
}

export interface PsychometricsResponse {
  assignment: { id: string; title: string; batch: string | null; subjectId: string | null };
  snapshotSource: string;
  summary: {
    assigned: number;
    submitted: number;
    highest: number | null;
    lowest: number | null;
    average: number | null;
    median: number | null;
    kr20: number | null;
    cronbachAlpha: number | null;
    evalTurnaroundHours: { count: number; mean: number | null; median: number | null };
  };
  questions: Array<{
    questionId: string;
    sortOrder: number;
    type: string;
    body: string;
    section: string | null;
    topic: string | null;
    tags: string[];
    marks: number;
    dealt: number;
    attempted: number;
    correct: number;
    averageMarks: number | null;
    difficulty: number | null;
    facility: number | null;
    discrimination: number | null;
    pointBiserial: number | null;
    omissionRate: number | null;
    responseTime: { count: number; mean: number | null; median: number | null; min: number | null; max: number | null };
    distractors: DistractorStat[];
    flag: string | null;
  }>;
}

export interface QuestionBankStatsResponse {
  totalQuestionsTracked: number;
  rows: Array<{
    questionId: string;
    body: string;
    type: string;
    topic: string | null;
    marks: number;
    examsUsed: number;
    dealt: number;
    attempted: number;
    correctPercent: number | null;
    omissionRate: number | null;
    difficulty: number | null;
    discrimination: number | null;
    avgResponseSeconds: number | null;
  }>;
}

export interface WeakStudentRow {
  userId: string;
  rollNumber: string | null;
  name: string | null;
  email: string | null;
  department: string | null;
  examsConsidered: number;
  taken: number;
  missed: number;
  averagePercent: number | null;
  attendanceRate: number | null;
  risk: { level: 'high' | 'medium' | 'low'; reasons: string[]; averagePercent: number | null; missed: number };
}

export interface RemedialPlanRow {
  id: string;
  title: string;
  subjectId: string | null;
  subjectCode: string | null;
  subjectName: string | null;
  sourceAssignmentId: string | null;
  targetAssignmentId: string | null;
  studentIds: string[];
  studentCount: number;
  reason: string;
  scheduledFor: string | null;
  status: 'draft' | 'scheduled' | 'completed' | 'cancelled';
  createdBy: string | null;
  createdAt: string;
}

export interface FacultyActivityResponse {
  faculty: Array<{
    userId: string;
    name: string;
    email: string | null;
    role: string;
    department: string | null;
    questionsAuthored: number;
    assignmentsCreated: number;
    evaluationsCompleted: number;
    avgTurnaroundHours: number | null;
    remedialPlansCreated: number;
  }>;
}

export interface CentrePerformanceResponse {
  centres: Array<{
    centreId: string;
    name: string;
    code: string;
    rooms: number;
    sessions: number;
    delayedSessions: number;
    avgDelayMinutes: number | null;
    expectedCandidates: number;
    presentCandidates: number;
    attendanceRatePercent: number | null;
    averageScorePercent: number | null;
  }>;
}

export interface AccreditationReport {
  institution: { name: string; slug: string };
  generatedAt: string;
  departments: Array<{
    department: string;
    students: number;
    exams: number;
    averageScorePercent: number | null;
    passRatePercent: number | null;
    attendanceRatePercent: number | null;
  }>;
  outcomeAttainment: Array<{
    subjectId: string;
    subjectCode: string;
    subjectName: string;
    courseOutcomes: CoAttainmentResponse['courseOutcomes'];
    programOutcomes: CoAttainmentResponse['programOutcomes'];
  }>;
}
