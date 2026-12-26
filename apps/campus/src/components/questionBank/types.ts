export type BankQuestionType = 'mcq' | 'msq' | 'nat' | 'coding' | 'tf' | 'fib' | 'descriptive';
export type DifficultyLevel = 'easy' | 'medium' | 'hard' | 'expert';
export type BloomLevel = 'remember' | 'understand' | 'apply' | 'analyze' | 'evaluate' | 'create';
export type ReviewStatus = 'draft' | 'in_review' | 'approved' | 'rejected' | 'archived';
export type VisibilityScope = 'private' | 'department' | 'org';

export interface QuestionOption {
  id: string;
  text: string;
}

export interface CodingTestCase {
  input: string;
  expected: string;
  isSample: boolean;
}

export interface PartialCreditConfig {
  mode?: 'exact' | 'partial_positive' | 'partial_with_penalty' | 'rubric';
  perCorrectOption?: number;
  perWrongOptionPenalty?: number;
  allowNegativeTotal?: boolean;
  notes?: string;
}

export interface BankQuestion {
  id: string;
  bankCode: string | null;
  groupId: string | null;
  groupTitle: string | null;
  groupStimulus?: string | null;
  type: BankQuestionType;
  title: string | null;
  body: string;
  instructions: string | null;
  options: QuestionOption[] | null;
  correctOptions?: string[] | null;
  natAnswer?: number | null;
  natTolerance?: number;
  acceptedAnswers?: string[] | null;
  caseSensitive?: boolean;
  rubric?: string | null;
  maxWords: number | null;
  starterCode?: Record<string, string>;
  compare?: 'exact' | 'unordered' | 'unordered_deep';
  tests?: CodingTestCase[];
  marks: number;
  negativeMarks: number;
  topic: string | null;
  subtopic: string | null;
  unit: string | null;
  chapter: string | null;
  subjectId: string | null;
  semesterNumber: number | null;
  courseId: string | null;
  bloomLevel: BloomLevel | null;
  difficulty: DifficultyLevel | null;
  expectedTimeSeconds: number | null;
  explanation?: string | null;
  solutionText?: string | null;
  tags: string[];
  keywords: string[];
  partialCreditConfig: PartialCreditConfig | null;
  authorId: string | null;
  authorName: string | null;
  reviewerId: string | null;
  reviewerName: string | null;
  reviewStatus: ReviewStatus;
  reviewedAt: string | null;
  reviewNotes: string | null;
  archivedAt: string | null;
  visibilityScope: VisibilityScope;
  departmentId: string | null;
  departmentName: string | null;
  language: string;
  translationGroupId: string | null;
  variantGroupId: string | null;
  hasLatex: boolean;
  contentHash: string | null;
  createdAt: string;
  updatedAt: string;
  usageCount: number;
  versionCount: number;
}

export interface QuestionVersion {
  id: string;
  versionNumber: number;
  snapshot: Record<string, unknown>;
  changeNote: string | null;
  createdBy: string | null;
  createdByName: string | null;
  createdAt: string;
}

export interface QuestionUsage {
  testId: string;
  testTitle: string;
  published: boolean;
  sectionName: string | null;
  marksOverride: number | null;
  effectiveMarks: number;
  assignmentCount: number;
  attemptCount: number;
}

export interface QuestionShare {
  id: string;
  departmentId: string;
  name: string;
  code: string;
  sharedBy: string | null;
  sharedByName: string | null;
  createdAt: string;
}

export interface QuestionDetail extends BankQuestion {
  shares: QuestionShare[];
  versions: QuestionVersion[];
  usage: QuestionUsage[];
  translations: Array<{ id: string; bankCode: string | null; language: string; title: string | null; reviewStatus: ReviewStatus }>;
  variants: Array<{ id: string; bankCode: string | null; title: string | null; difficulty: DifficultyLevel | null; reviewStatus: ReviewStatus }>;
}

export interface QuestionListResponse {
  items: BankQuestion[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  facets: {
    topics: string[];
    units: string[];
    chapters: string[];
    tags: string[];
    languages: string[];
    reviewCounts: Record<string, number>;
  };
}

export interface QuestionGroup {
  id: string;
  title: string | null;
  stimulus: string;
  createdBy?: string | null;
  createdAt: string;
  updatedAt: string;
  archivedAt?: string | null;
  questionCount: number;
}

export interface DepartmentOption {
  id: string;
  name: string;
  code: string;
  kind: 'school' | 'department' | 'branch';
  parentId: string | null;
}

export interface DuplicateCluster {
  kind: 'exact' | 'near';
  similarity: number;
  contentHash?: string;
  questions: Array<{
    id: string;
    bankCode: string | null;
    type: string;
    title: string | null;
    body: string;
    topic: string | null;
    difficulty: string | null;
    reviewStatus: string;
    updatedAt: string;
  }>;
}

export interface DuplicatesResponse {
  threshold: number;
  scannedCount: number;
  truncated: boolean;
  exactGroups: DuplicateCluster[];
  nearPairs: DuplicateCluster[];
}

export interface DuplicateCheckResponse {
  contentHash: string;
  exactMatches: Array<{ id: string; bankCode: string | null; title: string | null; body: string; similarity: number }>;
  nearMatches: Array<{ id: string; bankCode: string | null; title: string | null; body: string; similarity: number }>;
}

export interface StudentPreviewResponse {
  mode: 'student_preview';
  test: {
    id: string;
    title: string;
    instructions: string | null;
    durationMinutes: number;
    sectionTimeLocked: boolean;
    totalQuestions: number;
    totalMarks: number;
  };
  sections: Array<{ id: string; name: string; durationMinutes: number | null }>;
  questions: Array<{
    id: string;
    bankCode: string | null;
    type: BankQuestionType;
    title: string | null;
    body: string;
    instructions: string | null;
    options: QuestionOption[] | null;
    marks: number;
    negativeMarks: number;
    maxWords: number | null;
    language: string;
    hasLatex: boolean;
    sectionId: string | null;
    sortOrder: number;
    groupId: string | null;
    groupTitle: string | null;
    groupStimulus: string | null;
    starterCode?: Record<string, string>;
    sampleTests?: Array<{ input: string; expected: string }>;
  }>;
}

export const TYPE_LABEL: Record<BankQuestionType, string> = {
  mcq: 'Single choice (MCQ)',
  msq: 'Multiple select (MSQ)',
  tf: 'True / False',
  nat: 'Numerical (NAT)',
  fib: 'Fill in the blank',
  descriptive: 'Descriptive / Essay',
  coding: 'Coding',
};

export const TYPE_SHORT: Record<BankQuestionType, string> = {
  mcq: 'MCQ',
  msq: 'MSQ',
  tf: 'T/F',
  nat: 'NAT',
  fib: 'FIB',
  descriptive: 'Essay',
  coding: 'Code',
};

export const DIFFICULTY_LABEL: Record<DifficultyLevel, string> = {
  easy: 'Easy',
  medium: 'Medium',
  hard: 'Hard',
  expert: 'Expert',
};

export const BLOOM_LABEL: Record<BloomLevel, string> = {
  remember: 'Remember',
  understand: 'Understand',
  apply: 'Apply',
  analyze: 'Analyze',
  evaluate: 'Evaluate',
  create: 'Create',
};

export const REVIEW_STATUS_LABEL: Record<ReviewStatus, string> = {
  draft: 'Draft',
  in_review: 'In review',
  approved: 'Approved',
  rejected: 'Rejected',
  archived: 'Archived',
};

export const VISIBILITY_LABEL: Record<VisibilityScope, string> = {
  org: 'Entire college',
  department: 'Department',
  private: 'Private draft',
};

export const LANGUAGE_OPTIONS = [
  { code: 'en', label: 'English (en)' },
  { code: 'hi', label: 'Hindi (hi)' },
  { code: 'ta', label: 'Tamil (ta)' },
  { code: 'te', label: 'Telugu (te)' },
  { code: 'bn', label: 'Bengali (bn)' },
  { code: 'mr', label: 'Marathi (mr)' },
  { code: 'kn', label: 'Kannada (kn)' },
  { code: 'ml', label: 'Malayalam (ml)' },
];
