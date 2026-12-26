import { Router } from 'express';
import { z } from 'zod';
import { normalizePolicy, parseCsv } from '@repo/assessment-core';
import { userOf } from '../auth';
import { asSystem, asUser, Db } from '../db';
import { badRequest, conflict, forbidden, notFound } from '../errors';
import { requireAnyPermission, requirePermission } from '../permissions';
import { notifyAssignmentPublished } from '../services/notify';

export const examBuilderRouter = Router({ mergeParams: true });

const uuid = z.string().uuid();
const orgIdOf = (req: { params: Record<string, string | string[]> }) => uuid.parse(req.params.orgId);

const FORGE_ORG_ID = '00000000-0000-0000-0000-00000000f0f0';

export const EXAM_TYPES = [
  'mid_sem', 'end_sem', 'unit_test', 'class_test', 'department_wide', 'subject_wise',
  'semester_wise', 'backlog', 'supplementary', 'retest', 'improvement', 'homework',
  'practical', 'placement_mock', 'custom',
] as const;

export const EXAM_PRESETS = ['exam', 'homework', 'quiz', 'lab', 'placement'] as const;
export const EXAM_MODES = ['online', 'offline_lab', 'hybrid'] as const;
export const EXAM_VISIBILITIES = ['private', 'assigned', 'department', 'org'] as const;
export const EXAM_STATES = ['draft', 'in_review', 'scheduled', 'published', 'active', 'completed', 'archived'] as const;
export const NAV_MODES = ['free', 'sequential'] as const;
export const TIMER_MODES = ['whole', 'section', 'question'] as const;
export const RESULT_RELEASE_MODES = ['immediately', 'after_close', 'manual'] as const;
export const ANSWER_KEY_RELEASE_MODES = ['never', 'after_close', 'after_result', 'scheduled', 'manual'] as const;
export const FEEDBACK_TIMINGS = ['never', 'immediate', 'after_close', 'after_result', 'manual'] as const;
export const AUDIENCE_TARGET_TYPES = ['org', 'department', 'branch', 'semester', 'batch', 'section', 'user'] as const;
export const SPECIAL_ATTEMPT_CATEGORIES = ['absentee', 'retest', 'improvement', 'supplementary', 'medical', 'technical', 'other'] as const;
export const TEMPLATE_CATEGORIES = ['subject', 'semester', 'department', 'placement', 'general'] as const;
export const TEMPLATE_VISIBILITIES = ['private', 'department', 'org'] as const;

type ExamState = (typeof EXAM_STATES)[number];
type ExamPreset = (typeof EXAM_PRESETS)[number];

const ALLOWED_TRANSITIONS: Record<ExamState, readonly ExamState[]> = {
  draft: ['in_review', 'archived'],
  in_review: ['draft', 'scheduled', 'published', 'archived'],
  scheduled: ['draft', 'in_review', 'published', 'active', 'archived'],
  published: ['active', 'completed', 'archived'],
  active: ['completed', 'archived'],
  completed: ['archived'],
  archived: ['draft'],
};

const APPROVAL_REQUIRED_TARGETS = new Set<ExamState>(['scheduled', 'published']);

export interface ExamPresetDefinition {
  id: ExamPreset;
  label: string;
  description: string;
  defaults: {
    examType: (typeof EXAM_TYPES)[number];
    mode: (typeof EXAM_MODES)[number];
    navigationMode: (typeof NAV_MODES)[number];
    allowBacktracking: boolean;
    allowReviewFlag: boolean;
    allowAnswerChanges: boolean;
    lockAfterSection: boolean;
    timerMode: (typeof TIMER_MODES)[number];
    lateGraceSeconds: number;
    rejectLateSubmissions: boolean;
    allowResume: boolean;
    autoSubmitOnExpiry: boolean;
    maxAttempts: number;
    shuffleQuestions: boolean;
    shuffleOptions: boolean;
    resultRelease: (typeof RESULT_RELEASE_MODES)[number];
    answerKeyReleaseMode: (typeof ANSWER_KEY_RELEASE_MODES)[number];
    feedbackTiming: (typeof FEEDBACK_TIMINGS)[number];
    proctoring: {
      enabled: boolean;
      requireFullscreen: boolean;
      blockClipboard: boolean;
      warnFirst: boolean;
      maxViolations: number | null;
      webcamSnapshots: boolean;
    };
  };
}

export const PRESET_DEFINITIONS: readonly ExamPresetDefinition[] = [
  {
    id: 'exam',
    label: 'Formal Exam',
    description: 'Strict timed, proctored assessment with approval workflow, controlled result release, and auto-submit.',
    defaults: {
      examType: 'mid_sem',
      mode: 'online',
      navigationMode: 'free',
      allowBacktracking: true,
      allowReviewFlag: true,
      allowAnswerChanges: true,
      lockAfterSection: false,
      timerMode: 'whole',
      lateGraceSeconds: 0,
      rejectLateSubmissions: true,
      allowResume: true,
      autoSubmitOnExpiry: true,
      maxAttempts: 1,
      shuffleQuestions: true,
      shuffleOptions: true,
      resultRelease: 'manual',
      answerKeyReleaseMode: 'manual',
      feedbackTiming: 'after_result',
      proctoring: { enabled: true, requireFullscreen: true, blockClipboard: true, warnFirst: true, maxViolations: 3, webcamSnapshots: false },
    },
  },
  {
    id: 'homework',
    label: 'Homework',
    description: 'Low-stakes take-home practice with multiple attempts, resume enabled, grace window, and fast feedback.',
    defaults: {
      examType: 'homework',
      mode: 'online',
      navigationMode: 'free',
      allowBacktracking: true,
      allowReviewFlag: true,
      allowAnswerChanges: true,
      lockAfterSection: false,
      timerMode: 'whole',
      lateGraceSeconds: 900,
      rejectLateSubmissions: false,
      allowResume: true,
      autoSubmitOnExpiry: false,
      maxAttempts: 3,
      shuffleQuestions: false,
      shuffleOptions: false,
      resultRelease: 'immediately',
      answerKeyReleaseMode: 'after_close',
      feedbackTiming: 'immediate',
      proctoring: { enabled: false, requireFullscreen: false, blockClipboard: false, warnFirst: false, maxViolations: null, webcamSnapshots: false },
    },
  },
  {
    id: 'quiz',
    label: 'Class Quiz',
    description: 'Short, fast formative quiz with sequential or shuffled items and automatic post-close release.',
    defaults: {
      examType: 'class_test',
      mode: 'online',
      navigationMode: 'free',
      allowBacktracking: true,
      allowReviewFlag: true,
      allowAnswerChanges: true,
      lockAfterSection: false,
      timerMode: 'whole',
      lateGraceSeconds: 120,
      rejectLateSubmissions: true,
      allowResume: true,
      autoSubmitOnExpiry: true,
      maxAttempts: 1,
      shuffleQuestions: true,
      shuffleOptions: true,
      resultRelease: 'after_close',
      answerKeyReleaseMode: 'after_close',
      feedbackTiming: 'after_close',
      proctoring: { enabled: false, requireFullscreen: false, blockClipboard: false, warnFirst: true, maxViolations: null, webcamSnapshots: false },
    },
  },
  {
    id: 'lab',
    label: 'Practical / Lab',
    description: 'Hands-on lab or coding session conducted in online or offline lab mode with generous grace buffer.',
    defaults: {
      examType: 'practical',
      mode: 'offline_lab',
      navigationMode: 'free',
      allowBacktracking: true,
      allowReviewFlag: true,
      allowAnswerChanges: true,
      lockAfterSection: false,
      timerMode: 'section',
      lateGraceSeconds: 300,
      rejectLateSubmissions: false,
      allowResume: true,
      autoSubmitOnExpiry: true,
      maxAttempts: 2,
      shuffleQuestions: false,
      shuffleOptions: false,
      resultRelease: 'after_close',
      answerKeyReleaseMode: 'manual',
      feedbackTiming: 'after_result',
      proctoring: { enabled: true, requireFullscreen: false, blockClipboard: false, warnFirst: true, maxViolations: 5, webcamSnapshots: false },
    },
  },
  {
    id: 'placement',
    label: 'Placement Mock',
    description: 'High-stakes placement screening with sectional timing, locked navigation, strict proctoring, and eligibility gates.',
    defaults: {
      examType: 'placement_mock',
      mode: 'online',
      navigationMode: 'sequential',
      allowBacktracking: false,
      allowReviewFlag: false,
      allowAnswerChanges: true,
      lockAfterSection: true,
      timerMode: 'section',
      lateGraceSeconds: 0,
      rejectLateSubmissions: true,
      allowResume: false,
      autoSubmitOnExpiry: true,
      maxAttempts: 1,
      shuffleQuestions: true,
      shuffleOptions: true,
      resultRelease: 'manual',
      answerKeyReleaseMode: 'never',
      feedbackTiming: 'never',
      proctoring: { enabled: true, requireFullscreen: true, blockClipboard: true, warnFirst: true, maxViolations: 3, webcamSnapshots: true },
    },
  },
];

const presetMap = new Map<ExamPreset, ExamPresetDefinition>(PRESET_DEFINITIONS.map((p) => [p.id, p]));

// ── Schemas ──────────────────────────────────────────────────────────────────
const difficultyDistributionSchema = z
  .record(z.enum(['easy', 'medium', 'hard', 'expert']), z.number().min(0).max(100))
  .refine(
    (dist) => Object.values(dist).reduce((sum, v) => sum + (v ?? 0), 0) <= 100.001,
    'Difficulty distribution percentages cannot exceed 100%.'
  );

const placementCriteriaSchema = z.object({
  minCgpa: z.number().min(0).max(10).optional(),
  maxBacklogs: z.number().int().min(0).max(100).optional(),
  minTenth: z.number().min(0).max(100).optional(),
  minTwelfth: z.number().min(0).max(100).optional(),
  departmentIds: z.array(uuid).max(50).optional(),
  driveId: uuid.optional(),
  requireDriveRegistration: z.boolean().optional(),
  minPackageLpa: z.number().min(0).max(500).optional(),
}).strict();

const extendedEligibilitySchema = z.object({
  minCgpa: z.number().min(0).max(10).optional(),
  maxBacklogs: z.number().int().min(0).max(100).optional(),
  minTenth: z.number().min(0).max(100).optional(),
  minTwelfth: z.number().min(0).max(100).optional(),
  departmentIds: z.array(uuid).max(50).optional(),
  minAttendancePercent: z.number().min(0).max(100).optional(),
  minPreviousScore: z.number().min(0).max(100).optional(),
  previousExamId: uuid.optional(),
  requiredCourseIds: z.array(uuid).max(30).optional(),
  placementCriteria: placementCriteriaSchema.optional(),
}).strict();

type ExtendedEligibility = z.infer<typeof extendedEligibilitySchema>;

const proctoringSchema = z.object({
  enabled: z.boolean(),
  requireFullscreen: z.boolean(),
  blockClipboard: z.boolean(),
  warnFirst: z.boolean(),
  maxViolations: z.number().int().min(1).max(50).nullable(),
  webcamSnapshots: z.boolean(),
}).partial();

const groupConfigSchema = z.object({
  teamSubmission: z.boolean().optional(),
  leaderSubmits: z.boolean().optional(),
  sharedGrading: z.boolean().optional(),
  allowSelfForm: z.boolean().optional(),
  instructions: z.string().trim().max(1000).optional(),
}).strict();

const audienceRuleInput = z.object({
  targetType: z.enum(AUDIENCE_TARGET_TYPES),
  targetId: uuid.nullable().optional(),
  include: z.boolean().default(true),
  note: z.string().trim().max(300).nullable().optional(),
}).refine(
  (r) => r.targetType === 'org' || Boolean(r.targetId),
  { path: ['targetId'], message: 'Select a target for this audience rule.' }
);

const examCreateSchema = z.object({
  testId: uuid,
  batchId: uuid,
  sectionId: uuid.nullable().optional(),
  title: z.string().trim().min(3).max(200),
  description: z.string().trim().max(5000).nullable().optional(),
  instructions: z.string().trim().max(5000).nullable().optional(),
  preset: z.enum(EXAM_PRESETS).default('exam'),
  examType: z.enum(EXAM_TYPES).nullable().optional(),
  academicYearId: uuid.nullable().optional(),
  semesterId: uuid.nullable().optional(),
  subjectId: uuid.nullable().optional(),
  departmentId: uuid.nullable().optional(),
  courseId: uuid.nullable().optional(),
  assignedFacultyId: uuid.nullable().optional(),
  parentExamId: uuid.nullable().optional(),
  opensAt: z.coerce.date(),
  closesAt: z.coerce.date(),
  durationMinutes: z.number().int().min(1).max(1440).nullable().optional(),
  passingMarks: z.number().min(0).max(100000).nullable().optional(),
  maxAttempts: z.number().int().min(1).max(10).optional(),
  language: z.string().trim().min(2).max(16).default('en'),
  mode: z.enum(EXAM_MODES).optional(),
  visibility: z.enum(EXAM_VISIBILITIES).default('assigned'),
  paperVersions: z.number().int().min(1).max(4).default(1),
  isGroupExam: z.boolean().default(false),
  groupSize: z.number().int().min(2).max(50).nullable().optional(),
  groupConfig: groupConfigSchema.default({}),
  navigationMode: z.enum(NAV_MODES).optional(),
  allowBacktracking: z.boolean().optional(),
  allowReviewFlag: z.boolean().optional(),
  allowAnswerChanges: z.boolean().optional(),
  lockAfterSection: z.boolean().optional(),
  timerMode: z.enum(TIMER_MODES).optional(),
  lateGraceSeconds: z.number().int().min(0).max(3600).optional(),
  rejectLateSubmissions: z.boolean().optional(),
  allowResume: z.boolean().optional(),
  autoSubmitOnExpiry: z.boolean().optional(),
  resultRelease: z.enum(RESULT_RELEASE_MODES).optional(),
  resultReleaseAt: z.coerce.date().nullable().optional(),
  answerKeyReleaseMode: z.enum(ANSWER_KEY_RELEASE_MODES).optional(),
  answerKeyReleaseAt: z.coerce.date().nullable().optional(),
  feedbackTiming: z.enum(FEEDBACK_TIMINGS).optional(),
  shuffleQuestions: z.boolean().optional(),
  shuffleOptions: z.boolean().optional(),
  difficultyDistribution: difficultyDistributionSchema.nullable().optional(),
  optionalQuestionCount: z.number().int().min(0).max(1000).nullable().optional(),
  eligibility: extendedEligibilitySchema.default({}),
  proctoring: proctoringSchema.optional(),
  audiences: z.array(audienceRuleInput).max(200).optional(),
}).superRefine((data, ctx) => {
  if (data.closesAt <= data.opensAt) {
    ctx.addIssue({ code: 'custom', path: ['closesAt'], message: 'The exam must close after it opens.' });
  }
  if (data.isGroupExam && (data.groupSize ?? 0) < 2) {
    ctx.addIssue({ code: 'custom', path: ['groupSize'], message: 'Group exams require a group size of at least 2.' });
  }
  if (data.answerKeyReleaseMode === 'scheduled' && !data.answerKeyReleaseAt) {
    ctx.addIssue({ code: 'custom', path: ['answerKeyReleaseAt'], message: 'Set a date and time for scheduled answer key release.' });
  }
});

const examPatchSchema = z.object({
  testId: uuid.optional(),
  batchId: uuid.optional(),
  sectionId: uuid.nullable().optional(),
  title: z.string().trim().min(3).max(200).optional(),
  description: z.string().trim().max(5000).nullable().optional(),
  instructions: z.string().trim().max(5000).nullable().optional(),
  preset: z.enum(EXAM_PRESETS).optional(),
  examType: z.enum(EXAM_TYPES).nullable().optional(),
  academicYearId: uuid.nullable().optional(),
  semesterId: uuid.nullable().optional(),
  subjectId: uuid.nullable().optional(),
  departmentId: uuid.nullable().optional(),
  courseId: uuid.nullable().optional(),
  assignedFacultyId: uuid.nullable().optional(),
  parentExamId: uuid.nullable().optional(),
  opensAt: z.coerce.date().optional(),
  closesAt: z.coerce.date().optional(),
  durationMinutes: z.number().int().min(1).max(1440).nullable().optional(),
  passingMarks: z.number().min(0).max(100000).nullable().optional(),
  maxAttempts: z.number().int().min(1).max(10).optional(),
  language: z.string().trim().min(2).max(16).optional(),
  mode: z.enum(EXAM_MODES).optional(),
  visibility: z.enum(EXAM_VISIBILITIES).optional(),
  paperVersions: z.number().int().min(1).max(4).optional(),
  isGroupExam: z.boolean().optional(),
  groupSize: z.number().int().min(2).max(50).nullable().optional(),
  groupConfig: groupConfigSchema.optional(),
  navigationMode: z.enum(NAV_MODES).optional(),
  allowBacktracking: z.boolean().optional(),
  allowReviewFlag: z.boolean().optional(),
  allowAnswerChanges: z.boolean().optional(),
  lockAfterSection: z.boolean().optional(),
  timerMode: z.enum(TIMER_MODES).optional(),
  lateGraceSeconds: z.number().int().min(0).max(3600).optional(),
  rejectLateSubmissions: z.boolean().optional(),
  allowResume: z.boolean().optional(),
  autoSubmitOnExpiry: z.boolean().optional(),
  resultRelease: z.enum(RESULT_RELEASE_MODES).optional(),
  resultReleaseAt: z.coerce.date().nullable().optional(),
  answerKeyReleaseMode: z.enum(ANSWER_KEY_RELEASE_MODES).optional(),
  answerKeyReleaseAt: z.coerce.date().nullable().optional(),
  feedbackTiming: z.enum(FEEDBACK_TIMINGS).optional(),
  shuffleQuestions: z.boolean().optional(),
  shuffleOptions: z.boolean().optional(),
  difficultyDistribution: difficultyDistributionSchema.nullable().optional(),
  optionalQuestionCount: z.number().int().min(0).max(1000).nullable().optional(),
  eligibility: extendedEligibilitySchema.optional(),
  proctoring: proctoringSchema.optional(),
  releaseResults: z.literal(true).optional(),
}).strict();

const stateTransitionSchema = z.object({
  state: z.enum(EXAM_STATES),
  note: z.string().trim().max(500).optional(),
});

const duplicateSchema = z.object({
  title: z.string().trim().min(3).max(200).optional(),
  examType: z.enum(EXAM_TYPES).nullable().optional(),
  parentExamId: uuid.nullable().optional(),
  opensAt: z.coerce.date().optional(),
  closesAt: z.coerce.date().optional(),
  includeAudiences: z.boolean().default(true),
});

const sectionPatchSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  instructions: z.string().trim().max(5000).nullable().optional(),
  durationMinutes: z.number().int().min(1).max(1440).nullable().optional(),
  drawCount: z.number().int().min(1).max(500).nullable().optional(),
  isMandatory: z.boolean().optional(),
  passMarks: z.number().min(0).max(100000).nullable().optional(),
  negativeMarks: z.number().min(0).max(100000).nullable().optional(),
  optionalPickCount: z.number().int().min(1).max(500).nullable().optional(),
  navLocked: z.boolean().optional(),
  sectionMarks: z.number().min(0).max(100000).nullable().optional(),
  difficultyDistribution: difficultyDistributionSchema.nullable().optional(),
}).strict();

const specialAttemptCreateSchema = z.object({
  userId: uuid,
  category: z.enum(SPECIAL_ATTEMPT_CATEGORIES).default('retest'),
  reason: z.string().trim().min(3).max(500),
  extraAttempts: z.number().int().min(1).max(10).default(1),
  opensAt: z.coerce.date().nullable().optional(),
  closesAt: z.coerce.date().nullable().optional(),
}).refine(
  (s) => !s.opensAt || !s.closesAt || s.closesAt > s.opensAt,
  { path: ['closesAt'], message: 'Special window must close after it opens.' }
);

const audienceCsvSchema = z.object({
  csv: z.string().min(1).max(2_500_000),
  include: z.boolean().default(true),
  dryRun: z.boolean().default(false),
  note: z.string().trim().max(300).optional(),
});

const templateConfigSchema = z.object({
  preset: z.enum(EXAM_PRESETS).optional(),
  examType: z.enum(EXAM_TYPES).nullable().optional(),
  durationMinutes: z.number().int().min(1).max(1440).nullable().optional(),
  passingMarks: z.number().min(0).max(100000).nullable().optional(),
  maxAttempts: z.number().int().min(1).max(10).optional(),
  language: z.string().trim().min(2).max(16).optional(),
  mode: z.enum(EXAM_MODES).optional(),
  visibility: z.enum(EXAM_VISIBILITIES).optional(),
  paperVersions: z.number().int().min(1).max(4).optional(),
  isGroupExam: z.boolean().optional(),
  groupSize: z.number().int().min(2).max(50).nullable().optional(),
  groupConfig: groupConfigSchema.optional(),
  navigationMode: z.enum(NAV_MODES).optional(),
  allowBacktracking: z.boolean().optional(),
  allowReviewFlag: z.boolean().optional(),
  allowAnswerChanges: z.boolean().optional(),
  lockAfterSection: z.boolean().optional(),
  timerMode: z.enum(TIMER_MODES).optional(),
  lateGraceSeconds: z.number().int().min(0).max(3600).optional(),
  rejectLateSubmissions: z.boolean().optional(),
  allowResume: z.boolean().optional(),
  autoSubmitOnExpiry: z.boolean().optional(),
  resultRelease: z.enum(RESULT_RELEASE_MODES).optional(),
  answerKeyReleaseMode: z.enum(ANSWER_KEY_RELEASE_MODES).optional(),
  feedbackTiming: z.enum(FEEDBACK_TIMINGS).optional(),
  shuffleQuestions: z.boolean().optional(),
  shuffleOptions: z.boolean().optional(),
  difficultyDistribution: difficultyDistributionSchema.nullable().optional(),
  optionalQuestionCount: z.number().int().min(0).max(1000).nullable().optional(),
  eligibility: extendedEligibilitySchema.optional(),
  proctoring: proctoringSchema.optional(),
  instructions: z.string().trim().max(5000).nullable().optional(),
}).passthrough();

const templateCreateSchema = z.object({
  name: z.string().trim().min(2).max(160),
  description: z.string().trim().max(2000).nullable().optional(),
  category: z.enum(TEMPLATE_CATEGORIES).default('general'),
  subjectId: uuid.nullable().optional(),
  departmentId: uuid.nullable().optional(),
  visibility: z.enum(TEMPLATE_VISIBILITIES).default('org'),
  config: templateConfigSchema.default({}),
  sourceExamId: uuid.optional(),
  changeNote: z.string().trim().max(500).optional(),
});

const templatePatchSchema = z.object({
  name: z.string().trim().min(2).max(160).optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  category: z.enum(TEMPLATE_CATEGORIES).optional(),
  subjectId: uuid.nullable().optional(),
  departmentId: uuid.nullable().optional(),
  visibility: z.enum(TEMPLATE_VISIBILITIES).optional(),
  config: templateConfigSchema.optional(),
  changeNote: z.string().trim().max(500).optional(),
}).strict();

const instantiateSchema = z.object({
  testId: uuid,
  batchId: uuid,
  sectionId: uuid.nullable().optional(),
  title: z.string().trim().min(3).max(200),
  opensAt: z.coerce.date(),
  closesAt: z.coerce.date(),
  academicYearId: uuid.nullable().optional(),
  semesterId: uuid.nullable().optional(),
  subjectId: uuid.nullable().optional(),
  departmentId: uuid.nullable().optional(),
  courseId: uuid.nullable().optional(),
  assignedFacultyId: uuid.nullable().optional(),
  durationMinutes: z.number().int().min(1).max(1440).nullable().optional(),
}).refine((d) => d.closesAt > d.opensAt, { path: ['closesAt'], message: 'The exam must close after it opens.' });

// ── Helpers ──────────────────────────────────────────────────────────────────
const EXAM_SELECT = `
  select a.id, a.org_id as "orgId", a.title, a.description, a.instructions,
         a.status, a.exam_state as "examState", a.preset, a.exam_type as "examType",
         a.test_id as "testId", t.title as "testTitle", t.duration_seconds as "testDurationSeconds",
         (t.owner_org_id = a.org_id) as "testOwnedByOrg",
         a.batch_id as "batchId", b.name as "batchName",
         a.section_id as "sectionId", (select s.name from campus.sections s where s.id = a.section_id) as "sectionName",
         a.academic_year_id as "academicYearId", ay.name as "academicYearName",
         a.semester_id as "semesterId", sem.label as "semesterLabel",
         a.subject_id as "subjectId", sub.name as "subjectName", sub.code as "subjectCode",
         a.department_id as "departmentId", dept.name as "departmentName", dept.code as "departmentCode",
         a.course_id as "courseId", c.title as "courseTitle",
         a.assigned_faculty_id as "assignedFacultyId",
         a.parent_exam_id as "parentExamId", p.title as "parentExamTitle",
         a.opens_at as "opensAt", a.closes_at as "closesAt",
         case when a.duration_seconds is null then null else round(a.duration_seconds / 60.0)::int end as "durationMinutes",
         a.passing_marks as "passingMarks", a.max_attempts as "maxAttempts",
         a.language, a.mode, a.visibility, a.paper_versions as "paperVersions",
         a.is_group_exam as "isGroupExam", a.group_size as "groupSize", a.group_config as "groupConfig",
         a.navigation_mode as "navigationMode", a.allow_backtracking as "allowBacktracking",
         a.allow_review_flag as "allowReviewFlag", a.allow_answer_changes as "allowAnswerChanges",
         a.lock_after_section as "lockAfterSection", a.timer_mode as "timerMode",
         a.late_grace_seconds as "lateGraceSeconds", a.reject_late_submissions as "rejectLateSubmissions",
         a.allow_resume as "allowResume", a.auto_submit_on_expiry as "autoSubmitOnExpiry",
         a.result_release as "resultRelease", a.results_released_at as "resultsReleasedAt",
         a.result_release_at as "resultReleaseAt",
         a.answer_key_release_mode as "answerKeyReleaseMode", a.answer_key_release_at as "answerKeyReleaseAt",
         a.feedback_timing as "feedbackTiming",
         a.shuffle_questions as "shuffleQuestions", a.shuffle_options as "shuffleOptions",
         a.difficulty_distribution as "difficultyDistribution",
         a.optional_question_count as "optionalQuestionCount",
         a.eligibility, a.proctoring,
         a.approved_by as "approvedBy", a.approved_at as "approvedAt",
         a.config_version as "configVersion",
         a.created_by as "createdBy", a.created_at as "createdAt", a.updated_at as "updatedAt",
         (select count(*)::int from campus.assignment_audiences aa where aa.assignment_id = a.id and aa.org_id = a.org_id) as "audienceCount",
         (select count(*)::int from campus.assignment_special_attempts sa where sa.assignment_id = a.id and sa.org_id = a.org_id) as "specialAttemptCount",
         (select count(*)::int from campus.assignment_config_snapshots cs where cs.assignment_id = a.id and cs.org_id = a.org_id) as "snapshotCount",
         (select count(*)::int from public.test_attempts ta where ta.assignment_id = a.id) as "attemptCount"
    from campus.assignments a
    join campus.batches b on b.id = a.batch_id
    left join public.tests t on t.id = a.test_id
    left join campus.academic_years ay on ay.id = a.academic_year_id
    left join campus.semesters sem on sem.id = a.semester_id
    left join campus.subjects sub on sub.id = a.subject_id
    left join campus.departments dept on dept.id = a.department_id
    left join public.courses c on c.id = a.course_id
    left join campus.assignments p on p.id = a.parent_exam_id
`;

async function expandDepartmentSubUnits(db: Db, orgId: string, ids?: string[]): Promise<string[] | undefined> {
  if (!ids?.length) return ids;
  const { rows } = await db.query<{ id: string }>(
    `with recursive u as (
       select id from campus.departments where org_id = $1 and id = any($2::uuid[])
       union
       select d.id from campus.departments d join u on d.parent_id = u.id where d.org_id = $1
     )
     select id from u`,
    [orgId, ids]
  );
  return rows.map((r) => r.id);
}

async function assertRequiredCoursesAvailable(orgId: string, courseIds: string[] | undefined): Promise<void> {
  if (!courseIds?.length) return;
  const rows = await asSystem(async (db) =>
    (await db.query<{ id: string }>(
      `select id from public.courses where id = any($1::uuid[]) and deleted_at is null
          and (owner_org_id = $2 or (owner_org_id = $3 and visibility = 'public' and is_published))`,
      [courseIds, orgId, FORGE_ORG_ID]
    )).rows
  );
  if (rows.length !== new Set(courseIds).size) {
    throw badRequest('One or more required courses are not available to this college.');
  }
}

async function normalizeEligibility(db: Db, orgId: string, raw: ExtendedEligibility): Promise<ExtendedEligibility> {
  const out: ExtendedEligibility = { ...raw };
  if (out.departmentIds?.length) {
    out.departmentIds = await expandDepartmentSubUnits(db, orgId, out.departmentIds);
  }
  if (out.placementCriteria?.departmentIds?.length) {
    out.placementCriteria = {
      ...out.placementCriteria,
      departmentIds: await expandDepartmentSubUnits(db, orgId, out.placementCriteria.departmentIds),
    };
  }
  if (out.previousExamId) {
    const ok = (await db.query(
      `select 1 from campus.assignments where id = $1 and org_id = $2`,
      [out.previousExamId, orgId]
    )).rowCount;
    if (!ok) throw badRequest('Previous exam referenced in eligibility rules was not found in this college.');
  }
  if (out.placementCriteria?.driveId) {
    const ok = (await db.query(
      `select 1 from campus.placement_drives where id = $1 and org_id = $2`,
      [out.placementCriteria.driveId, orgId]
    )).rowCount;
    if (!ok) throw badRequest('Placement drive referenced in eligibility rules was not found in this college.');
  }
  return out;
}

async function canApproveExam(db: Db, orgId: string, userId: string): Promise<boolean> {
  const { rows } = await db.query<{ ok: boolean }>(
    `select (
       campus.has_org_permission($1, 'org.manage')
       or campus.is_platform_admin()
       or exists (
         select 1 from campus.org_memberships m
          where m.org_id = $1 and m.user_id = $2 and m.status = 'active'
            and m.role in ('owner', 'admin', 'exam_controller')
       )
     ) as ok`,
    [orgId, userId]
  );
  return rows[0]?.ok === true;
}

async function lookupUsers(userIds: Array<string | null | undefined>) {
  const ids = [...new Set(userIds.filter((id): id is string => Boolean(id)))];
  if (ids.length === 0) return new Map<string, { fullName: string | null; email: string }>();
  return asSystem(async (db) => {
    const { rows } = await db.query<{ id: string; full_name: string | null; email: string }>(
      `select id, full_name, email from public.users where id = any($1::uuid[])`,
      [ids]
    );
    return new Map(rows.map((r) => [r.id, { fullName: r.full_name, email: r.email }]));
  });
}

async function buildConfigSnapshot(db: Db, orgId: string, assignmentId: string) {
  const exam = (await db.query(
    `${EXAM_SELECT} where a.id = $1 and a.org_id = $2`,
    [assignmentId, orgId]
  )).rows[0];
  if (!exam) return null;
  const sections = (await db.query(
    `select s.id, s.name, s.sort_order as "sortOrder", s.instructions,
            case when s.duration_seconds is null then null else round(s.duration_seconds / 60.0)::int end as "durationMinutes",
            s.draw_count as "drawCount", s.is_mandatory as "isMandatory",
            s.pass_marks as "passMarks", s.negative_marks as "negativeMarks",
            s.optional_pick_count as "optionalPickCount", s.nav_locked as "navLocked",
            s.section_marks as "sectionMarks", s.difficulty_distribution as "difficultyDistribution",
            (select count(*)::int from public.test_questions tq where tq.section_id = s.id) as "questionCount"
       from public.test_sections s
      where s.test_id = $1
      order by s.sort_order, s.created_at`,
    [exam.testId]
  )).rows;
  const audiences = (await db.query(
    `select id, target_type as "targetType", target_id as "targetId", include, source, note
       from campus.assignment_audiences
      where assignment_id = $1 and org_id = $2
      order by created_at`,
    [assignmentId, orgId]
  )).rows;
  return {
    exam: {
      ...exam,
      passingMarks: exam.passingMarks === null ? null : Number(exam.passingMarks),
    },
    sections: sections.map((s) => ({
      ...s,
      passMarks: s.passMarks === null ? null : Number(s.passMarks),
      negativeMarks: s.negativeMarks === null ? null : Number(s.negativeMarks),
      sectionMarks: s.sectionMarks === null ? null : Number(s.sectionMarks),
    })),
    audiences,
    capturedAt: new Date().toISOString(),
  };
}

function examConfigFromRow(exam: Record<string, unknown>) {
  return {
    preset: exam.preset,
    examType: exam.examType ?? null,
    durationMinutes: exam.durationMinutes ?? null,
    passingMarks: exam.passingMarks === null || exam.passingMarks === undefined ? null : Number(exam.passingMarks),
    maxAttempts: exam.maxAttempts,
    language: exam.language,
    mode: exam.mode,
    visibility: exam.visibility,
    paperVersions: exam.paperVersions,
    isGroupExam: exam.isGroupExam,
    groupSize: exam.groupSize ?? null,
    groupConfig: exam.groupConfig ?? {},
    navigationMode: exam.navigationMode,
    allowBacktracking: exam.allowBacktracking,
    allowReviewFlag: exam.allowReviewFlag,
    allowAnswerChanges: exam.allowAnswerChanges,
    lockAfterSection: exam.lockAfterSection,
    timerMode: exam.timerMode,
    lateGraceSeconds: exam.lateGraceSeconds,
    rejectLateSubmissions: exam.rejectLateSubmissions,
    allowResume: exam.allowResume,
    autoSubmitOnExpiry: exam.autoSubmitOnExpiry,
    resultRelease: exam.resultRelease,
    answerKeyReleaseMode: exam.answerKeyReleaseMode,
    feedbackTiming: exam.feedbackTiming,
    shuffleQuestions: exam.shuffleQuestions,
    shuffleOptions: exam.shuffleOptions,
    difficultyDistribution: exam.difficultyDistribution ?? null,
    optionalQuestionCount: exam.optionalQuestionCount ?? null,
    eligibility: exam.eligibility ?? {},
    proctoring: exam.proctoring ?? {},
    instructions: exam.instructions ?? null,
  };
}

function mapExamNumericFields<T extends Record<string, unknown>>(row: T): T {
  return {
    ...row,
    passingMarks: row.passingMarks === null || row.passingMarks === undefined ? null : Number(row.passingMarks),
  };
}

// ── 1. Presets & Builder Metadata ────────────────────────────────────────────
examBuilderRouter.get('/presets', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, ['assessments.create', 'content.create', 'reports.view', 'audit.view']);
  res.json(PRESET_DEFINITIONS);
});

examBuilderRouter.get('/meta', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, ['assessments.create', 'content.create', 'reports.view']);
  const data = await asUser(userId, async (db) => {
    const [academicYears, semesters, departments, subjects, batches, staffRows, tests, passages, settings] =
      await Promise.all([
        db.query(`select id, name, is_current as "isCurrent", status from campus.academic_years where org_id = $1 and status = 'active' order by is_current desc, starts_on desc`, [orgId]),
        db.query(`select id, academic_year_id as "academicYearId", number, label, status from campus.semesters where org_id = $1 and status = 'active' order by starts_on desc, number`, [orgId]),
        db.query(`select id, name, code, kind, parent_id as "parentId" from campus.departments where org_id = $1 and status = 'active' order by kind, name`, [orgId]),
        db.query(`select id, department_id as "departmentId", code, name, subject_type as "subjectType" from campus.subjects where org_id = $1 and status = 'active' order by code`, [orgId]),
        db.query(`select b.id, b.name, b.department_id as "departmentId", b.current_semester as "currentSemester",
                         coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name) order by s.name) from campus.sections s where s.batch_id = b.id), '[]'::jsonb) as sections
                    from campus.batches b where b.org_id = $1 and b.status = 'active' order by b.name`, [orgId]),
        db.query<{ user_id: string; role: string; department_id: string | null }>(`select user_id, role::text as role, department_id from campus.org_memberships where org_id = $1 and status = 'active' and role <> 'student' order by role`, [orgId]),
        db.query<{ id: string; title: string; duration_seconds: number; is_published: boolean; owner_org_id: string }>(
          `select t.id, t.title, t.duration_seconds, t.is_published, t.owner_org_id
             from public.tests t
            where t.deleted_at is null
              and (t.owner_org_id = $1
                   or (t.owner_org_id = $2 and t.visibility = 'public' and t.is_published)
                   or (t.is_published and exists (select 1 from campus.test_shares s where s.test_id = t.id and s.org_id = $1)))
            order by (t.owner_org_id = $1) desc, t.created_at desc`,
          [orgId, FORGE_ORG_ID]
        ),
        db.query(`select id, title, left(stimulus, 200) as preview from public.question_groups where owner_org_id = $1 and archived_at is null order by created_at desc limit 200`, [orgId]),
        db.query<{ settings: Record<string, unknown> }>(`select settings from campus.organizations where id = $1`, [orgId]),
      ]);
    return {
      academicYears: academicYears.rows,
      semesters: semesters.rows,
      departments: departments.rows,
      subjects: subjects.rows,
      batches: batches.rows,
      staffRows: staffRows.rows,
      tests: tests.rows,
      passages: passages.rows,
      defaults: settings.rows[0]?.settings ?? {},
    };
  });

  const coursesRows = await asSystem(async (db) =>
    (await db.query(
      `select id, title, owner_org_id = $1 as "ownedByOrg" from public.courses
        where deleted_at is null and (owner_org_id = $1 or (owner_org_id = $2 and visibility = 'public' and is_published))
        order by title`,
      [orgId, FORGE_ORG_ID]
    )).rows
  );

  const userMap = await lookupUsers(data.staffRows.map((s) => s.user_id));
  const testCounts = new Map(
    data.tests.length === 0
      ? []
      : await asSystem(async (db) =>
          (await db.query<{ test_id: string; n: number }>(
            `select test_id, count(*)::int as n from public.test_questions where test_id = any($1::uuid[]) group by test_id`,
            [data.tests.map((t) => t.id)]
          )).rows.map((r) => [r.test_id, r.n] as [string, number])
        )
  );

  res.json({
    academicYears: data.academicYears,
    semesters: data.semesters,
    departments: data.departments,
    subjects: data.subjects,
    batches: data.batches,
    faculty: data.staffRows.map((s) => ({
      userId: s.user_id,
      role: s.role,
      departmentId: s.department_id,
      name: userMap.get(s.user_id)?.fullName ?? userMap.get(s.user_id)?.email ?? s.user_id,
      email: userMap.get(s.user_id)?.email ?? null,
    })),
    tests: data.tests.map((t) => ({
      id: t.id,
      title: t.title,
      durationMinutes: Math.round(t.duration_seconds / 60),
      published: t.is_published,
      source: t.owner_org_id === orgId ? 'college' : t.owner_org_id === FORGE_ORG_ID ? 'forge' : 'shared',
      questionCount: testCounts.get(t.id) ?? 0,
    })),
    courses: coursesRows,
    passages: data.passages,
    defaults: data.defaults,
  });
});

// ── 2. Exams CRUD & Lifecycle ────────────────────────────────────────────────
examBuilderRouter.get('/exams', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, ['assessments.create', 'assessments.invigilate', 'assessments.grade', 'reports.view', 'audit.view']);

  const q = z.object({
    state: z.enum(EXAM_STATES).optional(),
    preset: z.enum(EXAM_PRESETS).optional(),
    examType: z.enum(EXAM_TYPES).optional(),
    academicYearId: uuid.optional(),
    semesterId: uuid.optional(),
    subjectId: uuid.optional(),
    departmentId: uuid.optional(),
    parentExamId: uuid.optional(),
    search: z.string().trim().max(120).optional(),
    includeArchived: z.enum(['true', 'false']).optional(),
  }).parse(req.query);

  const params: unknown[] = [orgId];
  const where: string[] = ['a.org_id = $1'];
  if (q.state) {
    params.push(q.state);
    where.push(`a.exam_state = $${params.length}`);
  } else if (q.includeArchived !== 'true') {
    where.push(`a.exam_state <> 'archived'`);
  }
  if (q.preset) { params.push(q.preset); where.push(`a.preset = $${params.length}`); }
  if (q.examType) { params.push(q.examType); where.push(`a.exam_type = $${params.length}`); }
  if (q.academicYearId) { params.push(q.academicYearId); where.push(`a.academic_year_id = $${params.length}`); }
  if (q.semesterId) { params.push(q.semesterId); where.push(`a.semester_id = $${params.length}`); }
  if (q.subjectId) { params.push(q.subjectId); where.push(`a.subject_id = $${params.length}`); }
  if (q.departmentId) { params.push(q.departmentId); where.push(`a.department_id = $${params.length}`); }
  if (q.parentExamId) { params.push(q.parentExamId); where.push(`a.parent_exam_id = $${params.length}`); }
  if (q.search) {
    params.push(`%${q.search}%`);
    where.push(`(a.title ilike $${params.length} or coalesce(a.description, '') ilike $${params.length})`);
  }

  const rows = await asUser(userId, async (db) =>
    (await db.query<Record<string, unknown>>(`${EXAM_SELECT} where ${where.join(' and ')} order by a.updated_at desc`, params)).rows
  );
  const people = await lookupUsers(rows.flatMap((r) => [r.assignedFacultyId as string | null, r.approvedBy as string | null]));
  res.json(rows.map((r) => ({
    ...mapExamNumericFields(r),
    assignedFacultyName: r.assignedFacultyId ? people.get(r.assignedFacultyId as string)?.fullName ?? people.get(r.assignedFacultyId as string)?.email ?? null : null,
    approvedByName: r.approvedBy ? people.get(r.approvedBy as string)?.fullName ?? people.get(r.approvedBy as string)?.email ?? null : null,
  })));
});

examBuilderRouter.post('/exams', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const body = examCreateSchema.parse(req.body);
  await requirePermission(userId, orgId, 'assessments.create');

  await assertRequiredCoursesAvailable(orgId, body.eligibility.requiredCourseIds);
  const p = presetMap.get(body.preset)!.defaults;
  const created = await asUser(userId, async (db) => {
    const eligibility = await normalizeEligibility(db, orgId, body.eligibility);
    const proctoring = normalizePolicy(body.proctoring ?? p.proctoring);
    const row = (await db.query<Record<string, unknown>>(
      `insert into campus.assignments (
         org_id, batch_id, section_id, test_id, title, description, instructions,
         opens_at, closes_at, duration_seconds, passing_marks, max_attempts,
         language, mode, visibility, preset, exam_type, exam_state, status,
         academic_year_id, semester_id, subject_id, department_id, course_id,
         assigned_faculty_id, parent_exam_id, paper_versions,
         is_group_exam, group_size, group_config,
         navigation_mode, allow_backtracking, allow_review_flag, allow_answer_changes, lock_after_section,
         timer_mode, late_grace_seconds, reject_late_submissions, allow_resume, auto_submit_on_expiry,
         result_release, result_release_at, answer_key_release_mode, answer_key_release_at, feedback_timing,
         shuffle_questions, shuffle_options, difficulty_distribution, optional_question_count,
         eligibility, proctoring, config_version, created_by
       ) values (
         $1, $2, $3, $4, $5, $6, $7,
         $8, $9, $10, $11, $12,
         $13, $14, $15, $16, $17, 'draft', 'draft',
         $18, $19, $20, $21, $22,
         $23, $24, $25,
         $26, $27, $28::jsonb,
         $29, $30, $31, $32, $33,
         $34, $35, $36, $37, $38,
         $39, $40, $41, $42, $43,
         $44, $45, $46::jsonb, $47,
         $48::jsonb, $49::jsonb, 1, $50
       ) returning id`,
      [
        orgId, body.batchId, body.sectionId ?? null, body.testId, body.title, body.description ?? null, body.instructions ?? null,
        body.opensAt, body.closesAt, body.durationMinutes ? body.durationMinutes * 60 : null, body.passingMarks ?? null,
        body.maxAttempts ?? p.maxAttempts,
        body.language, body.mode ?? p.mode, body.visibility, body.preset, body.examType ?? p.examType,
        body.academicYearId ?? null, body.semesterId ?? null, body.subjectId ?? null, body.departmentId ?? null, body.courseId ?? null,
        body.assignedFacultyId ?? null, body.parentExamId ?? null, body.paperVersions,
        body.isGroupExam, body.isGroupExam ? body.groupSize ?? null : null, JSON.stringify(body.groupConfig),
        body.navigationMode ?? p.navigationMode, body.allowBacktracking ?? p.allowBacktracking,
        body.allowReviewFlag ?? p.allowReviewFlag, body.allowAnswerChanges ?? p.allowAnswerChanges,
        body.lockAfterSection ?? p.lockAfterSection,
        body.timerMode ?? p.timerMode, body.lateGraceSeconds ?? p.lateGraceSeconds,
        body.rejectLateSubmissions ?? p.rejectLateSubmissions, body.allowResume ?? p.allowResume,
        body.autoSubmitOnExpiry ?? p.autoSubmitOnExpiry,
        body.resultRelease ?? p.resultRelease, body.resultReleaseAt ?? null,
        body.answerKeyReleaseMode ?? p.answerKeyReleaseMode, body.answerKeyReleaseAt ?? null,
        body.feedbackTiming ?? p.feedbackTiming,
        body.shuffleQuestions ?? p.shuffleQuestions, body.shuffleOptions ?? p.shuffleOptions,
        body.difficultyDistribution ? JSON.stringify(body.difficultyDistribution) : null,
        body.optionalQuestionCount ?? null,
        JSON.stringify(eligibility), JSON.stringify(proctoring), userId,
      ]
    )).rows[0];

    const examId = row.id as string;
    if (body.audiences?.length) {
      for (const aud of body.audiences) {
        await db.query(
          `insert into campus.assignment_audiences (org_id, assignment_id, target_type, target_id, include, source, note, created_by)
           values ($1, $2, $3, $4, $5, 'manual', $6, $7)
           on conflict do nothing`,
          [orgId, examId, aud.targetType, aud.targetType === 'org' ? orgId : aud.targetId ?? null, aud.include, aud.note ?? null, userId]
        );
      }
    }

    return (await db.query<Record<string, unknown>>(`${EXAM_SELECT} where a.id = $1 and a.org_id = $2`, [examId, orgId])).rows[0];
  });

  res.status(201).json(mapExamNumericFields(created));
});

examBuilderRouter.get('/exams/:id', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const examId = uuid.parse(req.params.id);
  await requireAnyPermission(userId, orgId, ['assessments.create', 'assessments.invigilate', 'assessments.grade', 'reports.view', 'audit.view']);

  const detail = await asUser(userId, async (db) => {
    const exam = (await db.query<Record<string, unknown>>(`${EXAM_SELECT} where a.id = $1 and a.org_id = $2`, [examId, orgId])).rows[0];
    if (!exam) return null;

    const [sections, audiences, specialAttempts, snapshots, childExams, passages, canApprove] = await Promise.all([
      db.query(
        `select s.id, s.name, s.sort_order as "sortOrder", s.instructions,
                case when s.duration_seconds is null then null else round(s.duration_seconds / 60.0)::int end as "durationMinutes",
                s.draw_count as "drawCount", s.is_mandatory as "isMandatory",
                s.pass_marks as "passMarks", s.negative_marks as "negativeMarks",
                s.optional_pick_count as "optionalPickCount", s.nav_locked as "navLocked",
                s.section_marks as "sectionMarks", s.difficulty_distribution as "difficultyDistribution",
                (select count(*)::int from public.test_questions tq where tq.section_id = s.id) as "questionCount"
           from public.test_sections s
          where s.test_id = $1
          order by s.sort_order, s.created_at`,
        [exam.testId]
      ),
      db.query(
        `select id, target_type as "targetType", target_id as "targetId", include, source, note, created_at as "createdAt"
           from campus.assignment_audiences
          where assignment_id = $1 and org_id = $2
          order by include desc, target_type, created_at`,
        [examId, orgId]
      ),
      db.query(
        `select id, user_id as "userId", category, reason, extra_attempts as "extraAttempts",
                opens_at as "opensAt", closes_at as "closesAt", granted_by as "grantedBy", created_at as "createdAt"
           from campus.assignment_special_attempts
          where assignment_id = $1 and org_id = $2
          order by created_at desc`,
        [examId, orgId]
      ),
      db.query(
        `select id, attempt_id as "attemptId", config_version as "configVersion",
                created_by as "createdBy", created_at as "createdAt"
           from campus.assignment_config_snapshots
          where assignment_id = $1 and org_id = $2
          order by created_at desc limit 50`,
        [examId, orgId]
      ),
      db.query(
        `select id, title, exam_type as "examType", exam_state as "examState", opens_at as "opensAt", closes_at as "closesAt"
           from campus.assignments
          where parent_exam_id = $1 and org_id = $2
          order by created_at desc`,
        [examId, orgId]
      ),
      db.query(
        `select g.id, g.title, left(g.stimulus, 240) as preview,
                count(tq.question_id)::int as "questionCount"
           from public.test_questions tq
           join public.testseries_questions q on q.id = tq.question_id
           join public.question_groups g on g.id = q.question_group_id
          where tq.test_id = $1 and g.owner_org_id = $2
          group by g.id, g.title, g.stimulus
          order by g.title nulls last`,
        [exam.testId, orgId]
      ),
      canApproveExam(db, orgId, userId),
    ]);

    return {
      exam,
      sections: sections.rows,
      audiences: audiences.rows,
      specialAttempts: specialAttempts.rows,
      snapshots: snapshots.rows,
      childExams: childExams.rows,
      passages: passages.rows,
      canApprove,
    };
  });

  if (!detail) throw notFound('Exam not found in this college.');

  const resolvedAudiences = await enrichAudiences(userId, orgId, detail.audiences);
  const people = await lookupUsers([
    detail.exam.assignedFacultyId as string | null,
    detail.exam.approvedBy as string | null,
    ...detail.specialAttempts.flatMap((s: { userId: string; grantedBy: string | null }) => [s.userId, s.grantedBy]),
    ...detail.snapshots.map((s: { createdBy: string | null }) => s.createdBy),
  ]);

  res.json({
    ...mapExamNumericFields(detail.exam),
    assignedFacultyName: detail.exam.assignedFacultyId
      ? people.get(detail.exam.assignedFacultyId as string)?.fullName ?? people.get(detail.exam.assignedFacultyId as string)?.email ?? null
      : null,
    approvedByName: detail.exam.approvedBy
      ? people.get(detail.exam.approvedBy as string)?.fullName ?? people.get(detail.exam.approvedBy as string)?.email ?? null
      : null,
    canApprove: detail.canApprove,
    sections: detail.sections.map((s: Record<string, unknown>) => ({
      ...s,
      passMarks: s.passMarks === null ? null : Number(s.passMarks),
      negativeMarks: s.negativeMarks === null ? null : Number(s.negativeMarks),
      sectionMarks: s.sectionMarks === null ? null : Number(s.sectionMarks),
    })),
    audiences: resolvedAudiences,
    specialAttempts: detail.specialAttempts.map((s: Record<string, unknown>) => ({
      ...s,
      userName: people.get(s.userId as string)?.fullName ?? people.get(s.userId as string)?.email ?? null,
      userEmail: people.get(s.userId as string)?.email ?? null,
      grantedByName: s.grantedBy ? people.get(s.grantedBy as string)?.fullName ?? people.get(s.grantedBy as string)?.email ?? null : null,
    })),
    snapshots: detail.snapshots.map((s: Record<string, unknown>) => ({
      ...s,
      createdByName: s.createdBy ? people.get(s.createdBy as string)?.fullName ?? people.get(s.createdBy as string)?.email ?? null : null,
    })),
    childExams: detail.childExams,
    passages: detail.passages,
  });
});

const MATERIAL_EDIT_FIELDS = [
  'testId', 'batchId', 'sectionId', 'opensAt', 'closesAt', 'durationMinutes',
  'passingMarks', 'maxAttempts', 'language', 'mode', 'paperVersions',
  'isGroupExam', 'groupSize', 'groupConfig', 'navigationMode', 'allowBacktracking',
  'allowReviewFlag', 'allowAnswerChanges', 'lockAfterSection', 'timerMode',
  'lateGraceSeconds', 'rejectLateSubmissions', 'allowResume', 'autoSubmitOnExpiry',
  'resultRelease', 'resultReleaseAt', 'answerKeyReleaseMode', 'answerKeyReleaseAt',
  'feedbackTiming', 'shuffleQuestions', 'shuffleOptions', 'difficultyDistribution',
  'optionalQuestionCount', 'eligibility', 'proctoring',
] as const;

examBuilderRouter.patch('/exams/:id', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const examId = uuid.parse(req.params.id);
  const body = examPatchSchema.parse(req.body);
  await requirePermission(userId, orgId, 'assessments.create');

  await assertRequiredCoursesAvailable(orgId, body.eligibility?.requiredCourseIds);
  const updated = await asUser(userId, async (db) => {
    const existing = (await db.query<{
      id: string; exam_state: ExamState; opens_at: Date; closes_at: Date;
      is_group_exam: boolean; group_size: number | null;
      answer_key_release_mode: string; answer_key_release_at: Date | null;
      test_id: string; batch_id: string; proctoring: Record<string, unknown>;
      group_config: Record<string, unknown>; attempts: number; config_version: number;
    }>(
      `select a.id, a.exam_state, a.opens_at, a.closes_at, a.is_group_exam, a.group_size,
              a.answer_key_release_mode, a.answer_key_release_at, a.test_id, a.batch_id,
              a.proctoring, a.group_config, a.config_version,
              (select count(*)::int from public.test_attempts ta where ta.assignment_id = a.id) as attempts
         from campus.assignments a where a.id = $1 and a.org_id = $2`,
      [examId, orgId]
    )).rows[0];
    if (!existing) return null;
    if (existing.exam_state === 'archived') {
      throw conflict('Restore this archived exam to draft before editing it.');
    }
    const isMaterialEdit = MATERIAL_EDIT_FIELDS.some((field) => body[field] !== undefined);
    const isLockedState = ['scheduled', 'published', 'active', 'completed'].includes(existing.exam_state);
    const approver = isMaterialEdit && isLockedState ? await canApproveExam(db, orgId, userId) : false;
    if (isMaterialEdit && existing.exam_state === 'completed' && !approver) {
      throw forbidden('Completed exam configuration is locked. Only an Exam Controller, Admin, or Owner may amend it.');
    }
    const revertToReview = isMaterialEdit && isLockedState && !approver;
    if (body.testId && body.testId !== existing.test_id && existing.attempts > 0) {
      throw conflict('Cannot change the linked test after students have started attempts.');
    }
    if (body.parentExamId === examId) {
      throw badRequest('An exam cannot reference itself as its parent exam.');
    }

    const nextOpens = body.opensAt ?? new Date(existing.opens_at);
    const nextCloses = body.closesAt ?? new Date(existing.closes_at);
    if (nextCloses <= nextOpens) {
      throw badRequest('The exam must close after it opens.');
    }
    const nextIsGroup = body.isGroupExam ?? existing.is_group_exam;
    const nextGroupSize = body.groupSize !== undefined ? body.groupSize : existing.group_size;
    if (nextIsGroup && (nextGroupSize ?? 0) < 2) {
      throw badRequest('Group exams require a group size of at least 2.');
    }
    const nextKeyMode = body.answerKeyReleaseMode ?? existing.answer_key_release_mode;
    const nextKeyAt = body.answerKeyReleaseAt !== undefined ? body.answerKeyReleaseAt : existing.answer_key_release_at;
    if (nextKeyMode === 'scheduled' && !nextKeyAt) {
      throw badRequest('Set a date and time for scheduled answer key release.');
    }

    const sets: string[] = [];
    const vals: unknown[] = [examId, orgId];
    const setVal = (col: string, val: unknown, cast = '') => {
      vals.push(val);
      sets.push(`${col} = $${vals.length}${cast}`);
    };

    if (body.testId !== undefined) setVal('test_id', body.testId);
    if (body.batchId !== undefined) setVal('batch_id', body.batchId);
    if (body.sectionId !== undefined) setVal('section_id', body.sectionId);
    if (body.title !== undefined) setVal('title', body.title);
    if (body.description !== undefined) setVal('description', body.description);
    if (body.instructions !== undefined) setVal('instructions', body.instructions);
    if (body.preset !== undefined) setVal('preset', body.preset);
    if (body.examType !== undefined) setVal('exam_type', body.examType);
    if (body.academicYearId !== undefined) setVal('academic_year_id', body.academicYearId);
    if (body.semesterId !== undefined) setVal('semester_id', body.semesterId);
    if (body.subjectId !== undefined) setVal('subject_id', body.subjectId);
    if (body.departmentId !== undefined) setVal('department_id', body.departmentId);
    if (body.courseId !== undefined) setVal('course_id', body.courseId);
    if (body.assignedFacultyId !== undefined) setVal('assigned_faculty_id', body.assignedFacultyId);
    if (body.parentExamId !== undefined) setVal('parent_exam_id', body.parentExamId);
    if (body.opensAt !== undefined) setVal('opens_at', body.opensAt);
    if (body.closesAt !== undefined) setVal('closes_at', body.closesAt);
    if (body.durationMinutes !== undefined) setVal('duration_seconds', body.durationMinutes ? body.durationMinutes * 60 : null);
    if (body.passingMarks !== undefined) setVal('passing_marks', body.passingMarks);
    if (body.maxAttempts !== undefined) setVal('max_attempts', body.maxAttempts);
    if (body.language !== undefined) setVal('language', body.language);
    if (body.mode !== undefined) setVal('mode', body.mode);
    if (body.visibility !== undefined) setVal('visibility', body.visibility);
    if (body.paperVersions !== undefined) setVal('paper_versions', body.paperVersions);
    if (body.isGroupExam !== undefined) setVal('is_group_exam', body.isGroupExam);
    if (body.groupSize !== undefined || body.isGroupExam === false) setVal('group_size', nextIsGroup ? nextGroupSize : null);
    if (body.groupConfig !== undefined) setVal('group_config', JSON.stringify({ ...existing.group_config, ...body.groupConfig }), '::jsonb');
    if (body.navigationMode !== undefined) setVal('navigation_mode', body.navigationMode);
    if (body.allowBacktracking !== undefined) setVal('allow_backtracking', body.allowBacktracking);
    if (body.allowReviewFlag !== undefined) setVal('allow_review_flag', body.allowReviewFlag);
    if (body.allowAnswerChanges !== undefined) setVal('allow_answer_changes', body.allowAnswerChanges);
    if (body.lockAfterSection !== undefined) setVal('lock_after_section', body.lockAfterSection);
    if (body.timerMode !== undefined) setVal('timer_mode', body.timerMode);
    if (body.lateGraceSeconds !== undefined) setVal('late_grace_seconds', body.lateGraceSeconds);
    if (body.rejectLateSubmissions !== undefined) setVal('reject_late_submissions', body.rejectLateSubmissions);
    if (body.allowResume !== undefined) setVal('allow_resume', body.allowResume);
    if (body.autoSubmitOnExpiry !== undefined) setVal('auto_submit_on_expiry', body.autoSubmitOnExpiry);
    if (body.resultRelease !== undefined) setVal('result_release', body.resultRelease);
    if (body.resultReleaseAt !== undefined) setVal('result_release_at', body.resultReleaseAt);
    if (body.answerKeyReleaseMode !== undefined) setVal('answer_key_release_mode', body.answerKeyReleaseMode);
    if (body.answerKeyReleaseAt !== undefined) setVal('answer_key_release_at', body.answerKeyReleaseAt);
    if (body.feedbackTiming !== undefined) setVal('feedback_timing', body.feedbackTiming);
    if (body.shuffleQuestions !== undefined) setVal('shuffle_questions', body.shuffleQuestions);
    if (body.shuffleOptions !== undefined) setVal('shuffle_options', body.shuffleOptions);
    if (body.difficultyDistribution !== undefined) setVal('difficulty_distribution', body.difficultyDistribution ? JSON.stringify(body.difficultyDistribution) : null, '::jsonb');
    if (body.optionalQuestionCount !== undefined) setVal('optional_question_count', body.optionalQuestionCount);
    if (body.eligibility !== undefined) {
      const normalized = await normalizeEligibility(db, orgId, body.eligibility);
      setVal('eligibility', JSON.stringify(normalized), '::jsonb');
    }
    if (body.proctoring !== undefined) {
      const merged = normalizePolicy({ ...(existing.proctoring ?? {}), ...body.proctoring });
      setVal('proctoring', JSON.stringify(merged), '::jsonb');
    }
    if (body.releaseResults === true) {
      sets.push(`results_released_at = coalesce(results_released_at, now())`);
    }

    let snapshotPayload: { configVersion: number; snapshot: Record<string, unknown> } | null = null;
    if (sets.length > 0) {
      if (revertToReview) {
        await db.query(`select set_config('app.allow_exam_state', 'on', true)`);
        sets.push(`exam_state = 'in_review'`, `status = 'draft'`, `approved_by = null`, `approved_at = null`);
      }
      sets.push(`config_version = config_version + 1`);
      await db.query(`update campus.assignments set ${sets.join(', ')} where id = $1 and org_id = $2`, vals);
      if (approver) {
        const snap = await buildConfigSnapshot(db, orgId, examId);
        if (snap) {
          snapshotPayload = {
            configVersion: (snap.exam.configVersion as number) ?? existing.config_version + 1,
            snapshot: { ...snap, reason: 'material_edit_by_approver' },
          };
        }
      }
    }

    const exam = (await db.query<Record<string, unknown>>(`${EXAM_SELECT} where a.id = $1 and a.org_id = $2`, [examId, orgId])).rows[0];
    return exam ? { exam, snapshotPayload } : null;
  });

  if (!updated) throw notFound('Exam not found in this college.');
  if (updated.snapshotPayload) {
    await asSystem((db) =>
      db.query(
        `insert into campus.assignment_config_snapshots (org_id, assignment_id, config_version, snapshot, created_by)
         values ($1, $2, $3, $4::jsonb, $5)`,
        [orgId, examId, updated.snapshotPayload!.configVersion, JSON.stringify(updated.snapshotPayload!.snapshot), userId]
      )
    );
  }
  res.json(mapExamNumericFields(updated.exam));
});

examBuilderRouter.post('/exams/:id/state', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const examId = uuid.parse(req.params.id);
  const body = stateTransitionSchema.parse(req.body);
  await requirePermission(userId, orgId, 'assessments.create');

  const result = await asUser(userId, async (db) => {
    const existing = (await db.query<{ id: string; test_id: string; exam_state: ExamState; approved_at: Date | null; config_version: number }>(
      `select id, test_id, exam_state, approved_at, config_version from campus.assignments where id = $1 and org_id = $2`,
      [examId, orgId]
    )).rows[0];
    if (!existing) return null;

    if (existing.exam_state === body.state) {
      const same = (await db.query<Record<string, unknown>>(`${EXAM_SELECT} where a.id = $1 and a.org_id = $2`, [examId, orgId])).rows[0];
      return { exam: same, publishedNow: false };
    }

    const allowed = ALLOWED_TRANSITIONS[existing.exam_state] ?? [];
    if (!allowed.includes(body.state)) {
      throw conflict(`Cannot move exam from "${existing.exam_state}" to "${body.state}". Allowed next states: ${allowed.join(', ')}.`);
    }

    if (['scheduled', 'published', 'active'].includes(body.state)) {
      const unpublishable = await db.query<{ n: number }>(
        `select count(*)::int as n
           from public.test_questions tq
           join campus.extended_question_specs es
             on es.question_id = tq.question_id and es.org_id = $2
          where tq.test_id = $1 and es.publishable = false`,
        [existing.test_id, orgId]
      );
      if ((unpublishable.rows[0]?.n ?? 0) > 0) {
        throw badRequest('This test contains draft-only extended question types that cannot be scheduled or published yet.');
      }
    }

    const needsApprover =
      APPROVAL_REQUIRED_TARGETS.has(body.state)
      || (existing.exam_state === 'archived' && body.state === 'draft')
      || (body.state === 'active' && !existing.approved_at);

    const approver = await canApproveExam(db, orgId, userId);
    if (needsApprover && !approver) {
      throw forbidden('Only an Exam Controller, Admin, or Owner can approve, schedule, publish, or restore an exam.');
    }

    const stampApproval = APPROVAL_REQUIRED_TARGETS.has(body.state) && (existing.exam_state === 'in_review' || !existing.approved_at);
    const legacyStatus =
      body.state === 'archived' ? 'archived'
        : ['published', 'active', 'completed'].includes(body.state) ? 'published'
          : 'draft';

    await db.query(`select set_config('app.allow_exam_state', 'on', true)`);
    await db.query(
      `update campus.assignments set
         exam_state = $3,
         status = $4,
         approved_by = case when $5::boolean then $6 else approved_by end,
         approved_at = case when $5::boolean then now() else approved_at end,
         config_version = config_version + 1
       where id = $1 and org_id = $2`,
      [examId, orgId, body.state, legacyStatus, stampApproval, userId]
    );

    // Freeze an immutable config snapshot when scheduling, publishing, or activating.
    let snapshotPayload: { configVersion: number; snapshot: Record<string, unknown> } | null = null;
    if (['scheduled', 'published', 'active'].includes(body.state)) {
      const snap = await buildConfigSnapshot(db, orgId, examId);
      if (snap) {
        snapshotPayload = {
          configVersion: (snap.exam.configVersion as number) ?? existing.config_version + 1,
          snapshot: { ...snap, transition: { from: existing.exam_state, to: body.state, note: body.note ?? null } },
        };
      }
    }

    const exam = (await db.query<Record<string, unknown>>(`${EXAM_SELECT} where a.id = $1 and a.org_id = $2`, [examId, orgId])).rows[0];
    return { exam, publishedNow: body.state === 'published', snapshotPayload };
  });

  if (!result) throw notFound('Exam not found in this college.');
  let snapshotId: string | null = null;
  if (result.snapshotPayload) {
    const ins = await asSystem((db) =>
      db.query<{ id: string }>(
        `insert into campus.assignment_config_snapshots (org_id, assignment_id, config_version, snapshot, created_by)
         values ($1, $2, $3, $4::jsonb, $5) returning id`,
        [orgId, examId, result.snapshotPayload!.configVersion, JSON.stringify(result.snapshotPayload!.snapshot), userId]
      )
    );
    snapshotId = ins.rows[0]?.id ?? null;
  }
  if (result.publishedNow) {
    await notifyAssignmentPublished(examId).catch(() => undefined);
  }
  res.json({ ...mapExamNumericFields(result.exam), snapshotId });
});

examBuilderRouter.post('/exams/:id/duplicate', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const examId = uuid.parse(req.params.id);
  const body = duplicateSchema.parse(req.body ?? {});
  await requirePermission(userId, orgId, 'assessments.create');

  const copy = await asUser(userId, async (db) => {
    const src = (await db.query<Record<string, unknown>>(
      `select * from campus.assignments where id = $1 and org_id = $2`,
      [examId, orgId]
    )).rows[0];
    if (!src) return null;

    const opensAt = body.opensAt ?? new Date(src.opens_at as string);
    const closesAt = body.closesAt ?? new Date(src.closes_at as string);
    if (closesAt <= opensAt) throw badRequest('The duplicated exam must close after it opens.');

    const created = (await db.query<{ id: string }>(
      `insert into campus.assignments (
         org_id, batch_id, section_id, test_id, title, description, instructions,
         opens_at, closes_at, duration_seconds, passing_marks, max_attempts,
         language, mode, visibility, preset, exam_type, exam_state, status,
         academic_year_id, semester_id, subject_id, department_id, course_id,
         assigned_faculty_id, parent_exam_id, paper_versions,
         is_group_exam, group_size, group_config,
         navigation_mode, allow_backtracking, allow_review_flag, allow_answer_changes, lock_after_section,
         timer_mode, late_grace_seconds, reject_late_submissions, allow_resume, auto_submit_on_expiry,
         result_release, result_release_at, answer_key_release_mode, answer_key_release_at, feedback_timing,
         shuffle_questions, shuffle_options, difficulty_distribution, optional_question_count,
         eligibility, proctoring, config_version, created_by
       ) values (
         $1, $2, $3, $4, $5, $6, $7,
         $8, $9, $10, $11, $12,
         $13, $14, $15, $16, $17, 'draft', 'draft',
         $18, $19, $20, $21, $22,
         $23, $24, $25,
         $26, $27, $28::jsonb,
         $29, $30, $31, $32, $33,
         $34, $35, $36, $37, $38,
         $39, $40, $41, $42, $43,
         $44, $45, $46::jsonb, $47,
         $48::jsonb, $49::jsonb, 1, $50
       ) returning id`,
      [
        orgId, src.batch_id, src.section_id, src.test_id,
        body.title ?? `${String(src.title)} (Copy)`.slice(0, 200),
        src.description, src.instructions,
        opensAt, closesAt, src.duration_seconds, src.passing_marks, src.max_attempts,
        src.language, src.mode, src.visibility, src.preset,
        body.examType !== undefined ? body.examType : src.exam_type,
        src.academic_year_id, src.semester_id, src.subject_id, src.department_id, src.course_id,
        src.assigned_faculty_id,
        body.parentExamId !== undefined ? body.parentExamId : src.parent_exam_id,
        src.paper_versions,
        src.is_group_exam, src.group_size, JSON.stringify(src.group_config ?? {}),
        src.navigation_mode, src.allow_backtracking, src.allow_review_flag, src.allow_answer_changes, src.lock_after_section,
        src.timer_mode, src.late_grace_seconds, src.reject_late_submissions, src.allow_resume, src.auto_submit_on_expiry,
        src.result_release, src.result_release_at, src.answer_key_release_mode, src.answer_key_release_at, src.feedback_timing,
        src.shuffle_questions, src.shuffle_options,
        src.difficulty_distribution ? JSON.stringify(src.difficulty_distribution) : null,
        src.optional_question_count,
        JSON.stringify(src.eligibility ?? {}), JSON.stringify(src.proctoring ?? {}), userId,
      ]
    )).rows[0];

    if (body.includeAudiences) {
      await db.query(
        `insert into campus.assignment_audiences (org_id, assignment_id, target_type, target_id, include, source, note, created_by)
         select org_id, $2, target_type, target_id, include, source, note, $3
           from campus.assignment_audiences
          where assignment_id = $1 and org_id = $4`,
        [examId, created.id, userId, orgId]
      );
    }

    return (await db.query<Record<string, unknown>>(`${EXAM_SELECT} where a.id = $1 and a.org_id = $2`, [created.id, orgId])).rows[0];
  });

  if (!copy) throw notFound('Exam not found in this college.');
  res.status(201).json(mapExamNumericFields(copy));
});

examBuilderRouter.post('/exams/:id/snapshot-config', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const examId = uuid.parse(req.params.id);
  const { attemptId } = z.object({ attemptId: uuid.nullable().optional() }).parse(req.body ?? {});
  await requirePermission(userId, orgId, 'assessments.create');

  const snap = await asUser(userId, async (db) => {
    const built = await buildConfigSnapshot(db, orgId, examId);
    if (!built) return null;
    if (attemptId) {
      const ok = (await db.query(
        `select 1 from public.test_attempts where id = $1 and assignment_id = $2 and org_id = $3`,
        [attemptId, examId, orgId]
      )).rowCount;
      if (!ok) throw badRequest('Attempt does not belong to this exam.');
    }
    return built;
  });

  if (!snap) throw notFound('Exam not found in this college.');
  const snapshot = await asSystem(async (db) =>
    (await db.query(
      `insert into campus.assignment_config_snapshots (org_id, assignment_id, attempt_id, config_version, snapshot, created_by)
       values ($1, $2, $3, $4, $5::jsonb, $6)
       returning id, assignment_id as "assignmentId", attempt_id as "attemptId", config_version as "configVersion", snapshot, created_at as "createdAt"`,
      [orgId, examId, attemptId ?? null, snap.exam.configVersion as number, JSON.stringify(snap), userId]
    )).rows[0]
  );
  res.status(201).json(snapshot);
});

examBuilderRouter.get('/exams/:id/snapshots', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const examId = uuid.parse(req.params.id);
  await requireAnyPermission(userId, orgId, ['assessments.create', 'assessments.invigilate', 'reports.view', 'audit.view']);
  const rows = await asUser(userId, async (db) =>
    (await db.query(
      `select id, assignment_id as "assignmentId", attempt_id as "attemptId",
              config_version as "configVersion", snapshot, created_by as "createdBy", created_at as "createdAt"
         from campus.assignment_config_snapshots
        where assignment_id = $1 and org_id = $2
        order by created_at desc limit 100`,
      [examId, orgId]
    )).rows
  );
  res.json(rows);
});

// ── 3. Audience Targeting & Bulk CSV Upload ──────────────────────────────────
async function enrichAudiences(
  userId: string,
  orgId: string,
  rules: Array<{ id: string; targetType: string; targetId: string | null; include: boolean; source: string; note: string | null; createdAt: string }>
) {
  if (rules.length === 0) return [];
  const deptIds = rules.filter((r) => r.targetType === 'department' || r.targetType === 'branch').map((r) => r.targetId!).filter(Boolean);
  const semIds = rules.filter((r) => r.targetType === 'semester').map((r) => r.targetId!).filter(Boolean);
  const batchIds = rules.filter((r) => r.targetType === 'batch').map((r) => r.targetId!).filter(Boolean);
  const secIds = rules.filter((r) => r.targetType === 'section').map((r) => r.targetId!).filter(Boolean);
  const usrIds = rules.filter((r) => r.targetType === 'user').map((r) => r.targetId!).filter(Boolean);

  const labels = await asUser(userId, async (db) => {
    const [orgRow, depts, sems, batches, secs, members] = await Promise.all([
      db.query<{ name: string }>(`select name from campus.organizations where id = $1`, [orgId]),
      deptIds.length ? db.query<{ id: string; name: string; code: string }>(`select id, name, code from campus.departments where org_id = $1 and id = any($2::uuid[])`, [orgId, deptIds]) : { rows: [] },
      semIds.length ? db.query<{ id: string; label: string }>(`select id, label from campus.semesters where org_id = $1 and id = any($2::uuid[])`, [orgId, semIds]) : { rows: [] },
      batchIds.length ? db.query<{ id: string; name: string }>(`select id, name from campus.batches where org_id = $1 and id = any($2::uuid[])`, [orgId, batchIds]) : { rows: [] },
      secIds.length ? db.query<{ id: string; name: string; batch_name: string }>(`select s.id, s.name, b.name as batch_name from campus.sections s join campus.batches b on b.id = s.batch_id where s.org_id = $1 and s.id = any($2::uuid[])`, [orgId, secIds]) : { rows: [] },
      usrIds.length ? db.query<{ user_id: string; roll_number: string | null }>(`select user_id, roll_number from campus.org_memberships where org_id = $1 and user_id = any($2::uuid[])`, [orgId, usrIds]) : { rows: [] },
    ]);
    return { orgName: orgRow.rows[0]?.name ?? 'Entire college', depts: depts.rows, sems: sems.rows, batches: batches.rows, secs: secs.rows, members: members.rows };
  });
  const people = await lookupUsers(usrIds);
  const deptMap = new Map(labels.depts.map((d) => [d.id, `${d.name} (${d.code})`]));
  const semMap = new Map(labels.sems.map((s) => [s.id, s.label]));
  const batchMap = new Map(labels.batches.map((b) => [b.id, b.name]));
  const secMap = new Map(labels.secs.map((s) => [s.id, `${s.batch_name} · Sec ${s.name}`]));
  const rollMap = new Map(labels.members.map((m) => [m.user_id, m.roll_number]));

  return rules.map((r) => {
    let targetLabel = r.targetId ?? '—';
    if (r.targetType === 'org') targetLabel = labels.orgName;
    else if (r.targetType === 'department' || r.targetType === 'branch') targetLabel = deptMap.get(r.targetId!) ?? targetLabel;
    else if (r.targetType === 'semester') targetLabel = semMap.get(r.targetId!) ?? targetLabel;
    else if (r.targetType === 'batch') targetLabel = batchMap.get(r.targetId!) ?? targetLabel;
    else if (r.targetType === 'section') targetLabel = secMap.get(r.targetId!) ?? targetLabel;
    else if (r.targetType === 'user') {
      const p = people.get(r.targetId!);
      const roll = rollMap.get(r.targetId!);
      targetLabel = [p?.fullName ?? p?.email ?? r.targetId, roll].filter(Boolean).join(' · ');
    }
    return { ...r, targetLabel };
  });
}

examBuilderRouter.get('/exams/:id/audiences', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const examId = uuid.parse(req.params.id);
  await requireAnyPermission(userId, orgId, ['assessments.create', 'assessments.invigilate', 'assessments.grade', 'reports.view', 'audit.view']);
  const rows = await asUser(userId, async (db) => {
    const exists = (await db.query(`select 1 from campus.assignments where id = $1 and org_id = $2`, [examId, orgId])).rowCount;
    if (!exists) return null;
    return (await db.query(
      `select id, target_type as "targetType", target_id as "targetId", include, source, note, created_at as "createdAt"
         from campus.assignment_audiences
        where assignment_id = $1 and org_id = $2
        order by include desc, target_type, created_at`,
      [examId, orgId]
    )).rows;
  });
  if (!rows) throw notFound('Exam not found in this college.');
  res.json(await enrichAudiences(userId, orgId, rows));
});

examBuilderRouter.post('/exams/:id/audiences', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const examId = uuid.parse(req.params.id);
  const payload = Array.isArray(req.body)
    ? z.array(audienceRuleInput).min(1).max(200).parse(req.body)
    : [audienceRuleInput.parse(req.body)];
  await requirePermission(userId, orgId, 'assessments.create');

  const inserted = await asUser(userId, async (db) => {
    const exists = (await db.query(`select 1 from campus.assignments where id = $1 and org_id = $2`, [examId, orgId])).rowCount;
    if (!exists) return null;
    const out = [];
    for (const rule of payload) {
      const r = (await db.query(
        `insert into campus.assignment_audiences (org_id, assignment_id, target_type, target_id, include, source, note, created_by)
         values ($1, $2, $3, $4, $5, 'manual', $6, $7)
         returning id, target_type as "targetType", target_id as "targetId", include, source, note, created_at as "createdAt"`,
        [orgId, examId, rule.targetType, rule.targetType === 'org' ? orgId : rule.targetId ?? null, rule.include, rule.note ?? null, userId]
      )).rows[0];
      out.push(r);
    }
    return out;
  });

  if (!inserted) throw notFound('Exam not found in this college.');
  const enriched = await enrichAudiences(userId, orgId, inserted);
  res.status(201).json(Array.isArray(req.body) ? enriched : enriched[0]);
});

examBuilderRouter.delete('/exams/:id/audiences/:audienceId', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const examId = uuid.parse(req.params.id);
  const audienceId = uuid.parse(req.params.audienceId);
  await requirePermission(userId, orgId, 'assessments.create');
  const deleted = await asUser(userId, async (db) =>
    (await db.query(
      `delete from campus.assignment_audiences where id = $1 and assignment_id = $2 and org_id = $3`,
      [audienceId, examId, orgId]
    )).rowCount
  );
  if (!deleted) throw notFound('Audience rule not found.');
  res.status(204).end();
});

examBuilderRouter.post('/exams/:id/audiences/csv', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const examId = uuid.parse(req.params.id);
  const body = audienceCsvSchema.parse(req.body);
  await requirePermission(userId, orgId, 'assessments.create');

  const table = parseCsv(body.csv)
    .map((cells, i) => ({ cells, line: i + 1 }))
    .filter((r) => r.cells.some((c) => c.trim() !== ''));
  if (table.length === 0) throw badRequest('The CSV file is empty.');

  const norm = (h: string) => h.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
  const headers = table[0].cells.map(norm);
  const emailCol = headers.findIndex((h) => ['email', 'emailaddress', 'mail', 'studentemail'].includes(h));
  const rollCol = headers.findIndex((h) => ['rollnumber', 'rollno', 'roll', 'enrollmentnumber'].includes(h));
  const regCol = headers.findIndex((h) => ['registrationnumber', 'regno', 'registration', 'regid'].includes(h));

  if (emailCol < 0 && rollCol < 0 && regCol < 0) {
    throw badRequest('CSV header must include at least one of: email, rollNumber, or registrationNumber.');
  }
  if (table.length - 1 > 5000) throw badRequest('Upload at most 5,000 candidates per CSV.');

  const exists = await asUser(userId, async (db) =>
    (await db.query(`select 1 from campus.assignments where id = $1 and org_id = $2`, [examId, orgId])).rowCount
  );
  if (!exists) throw notFound('Exam not found in this college.');

  // Match against org memberships and user emails (orgId ownership already checked via RLS above).
  const directory = await asSystem(async (db) =>
    (await db.query<{ user_id: string; email: string; full_name: string | null; roll_number: string | null; registration_number: string | null; status: string }>(
      `select m.user_id, lower(u.email) as email, u.full_name, m.roll_number, m.registration_number, m.status::text as status
         from campus.org_memberships m
         join public.users u on u.id = m.user_id
        where m.org_id = $1 and m.role = 'student'`,
      [orgId]
    )).rows
  );

  const byEmail = new Map(directory.map((d) => [d.email, d]));
  const byRoll = new Map(directory.filter((d) => d.roll_number).map((d) => [d.roll_number!.toLowerCase(), d]));
  const byReg = new Map(directory.filter((d) => d.registration_number).map((d) => [d.registration_number!.toLowerCase(), d]));

  const seen = new Set<string>();
  const matched: Array<{ line: number; userId: string; email: string; fullName: string | null; rollNumber: string | null }> = [];
  const unmatched: Array<{ line: number; value: string; reason: string }> = [];

  for (const row of table.slice(1)) {
    const email = emailCol >= 0 ? (row.cells[emailCol] ?? '').trim().toLowerCase() : '';
    const roll = rollCol >= 0 ? (row.cells[rollCol] ?? '').trim().toLowerCase() : '';
    const reg = regCol >= 0 ? (row.cells[regCol] ?? '').trim().toLowerCase() : '';
    const label = email || roll || reg || '(blank)';
    const hit = (email && byEmail.get(email)) || (roll && byRoll.get(roll)) || (reg && byReg.get(reg)) || null;
    if (!hit) {
      unmatched.push({ line: row.line, value: label, reason: 'No matching student in this college.' });
      continue;
    }
    if (hit.status !== 'active') {
      unmatched.push({ line: row.line, value: label, reason: `Student status is ${hit.status}.` });
      continue;
    }
    if (seen.has(hit.user_id)) continue;
    seen.add(hit.user_id);
    matched.push({
      line: row.line,
      userId: hit.user_id,
      email: hit.email,
      fullName: hit.full_name,
      rollNumber: hit.roll_number,
    });
  }

  let added = 0;
  let skippedDuplicates = 0;
  if (!body.dryRun && matched.length > 0) {
    const resDb = await asUser(userId, async (db) => {
      let ins = 0;
      let dup = 0;
      for (const m of matched) {
        const r = await db.query(
          `insert into campus.assignment_audiences (org_id, assignment_id, target_type, target_id, include, source, note, created_by)
           values ($1, $2, 'user', $3, $4, 'csv', $5, $6)
           on conflict do nothing`,
          [orgId, examId, m.userId, body.include, body.note ?? 'CSV upload', userId]
        );
        if (r.rowCount) ins++;
        else dup++;
      }
      return { ins, dup };
    });
    added = resDb.ins;
    skippedDuplicates = resDb.dup;
  }

  res.status(body.dryRun ? 200 : 201).json({
    dryRun: body.dryRun,
    totalRows: table.length - 1,
    matched: matched.length,
    added,
    skippedDuplicates,
    unmatched: unmatched.slice(0, 200),
    sample: matched.slice(0, 20),
  });
});

// ── 4. Eligibility Preview (D2.01-D2.10) ─────────────────────────────────────
examBuilderRouter.get('/exams/:id/eligible-preview', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const examId = uuid.parse(req.params.id);
  await requireAnyPermission(userId, orgId, ['assessments.create', 'assessments.invigilate', 'reports.view']);

  const previewData = await asUser(userId, async (db) => {
    const exam = (await db.query<{ id: string; eligibility: ExtendedEligibility }>(
      `select id, eligibility from campus.assignments where id = $1 and org_id = $2`,
      [examId, orgId]
    )).rows[0];
    if (!exam) return null;

    const audienceRows = (await db.query<{
      user_id: string; roll_number: string | null; registration_number: string | null;
      department_id: string | null; cgpa: string | null; active_backlogs: number | null;
      tenth_percent: string | null; twelfth_percent: string | null;
      source: string; excluded: boolean;
    }>(`select * from campus.resolve_assignment_audience($1)`, [examId])).rows;

    return { exam, audienceRows };
  });

  if (!previewData) throw notFound('Exam not found in this college.');

  const rules = previewData.exam.eligibility ?? {};
  const pc = rules.placementCriteria;
  const userIds = previewData.audienceRows.map((r) => r.user_id);

  // Merge top-level eligibility + placementCriteria (strictest bound wins)
  const minCgpa = rules.minCgpa !== undefined && pc?.minCgpa !== undefined
    ? Math.max(rules.minCgpa, pc.minCgpa)
    : rules.minCgpa ?? pc?.minCgpa;
  const maxBacklogs = rules.maxBacklogs !== undefined && pc?.maxBacklogs !== undefined
    ? Math.min(rules.maxBacklogs, pc.maxBacklogs)
    : rules.maxBacklogs ?? pc?.maxBacklogs;
  const minTenth = rules.minTenth !== undefined && pc?.minTenth !== undefined
    ? Math.max(rules.minTenth, pc.minTenth)
    : rules.minTenth ?? pc?.minTenth;
  const minTwelfth = rules.minTwelfth !== undefined && pc?.minTwelfth !== undefined
    ? Math.max(rules.minTwelfth, pc.minTwelfth)
    : rules.minTwelfth ?? pc?.minTwelfth;
  const allowedDepts = (() => {
    const a = rules.departmentIds?.length ? new Set(rules.departmentIds) : null;
    const b = pc?.departmentIds?.length ? new Set(pc.departmentIds) : null;
    if (a && b) return new Set([...a].filter((x) => b.has(x)));
    return a ?? b;
  })();

  const [people, completedCourses, prevScores, driveRegs] = userIds.length === 0
    ? [new Map<string, { fullName: string | null; email: string }>(), new Map<string, Set<string>>(), new Map<string, number>(), new Set<string>()]
    : await Promise.all([
        lookupUsers(userIds),
        rules.requiredCourseIds?.length
          ? asSystem(async (db) => {
              const map = new Map<string, Set<string>>();
              const { rows } = await db.query<{ user_id: string; course_id: string }>(
                `select user_id, course_id from public.course_enrollments
                  where user_id = any($1::uuid[]) and course_id = any($2::uuid[])
                    and (completed_at is not null or status = 'completed' or coalesce(progress_percentage, 0) >= 100)`,
                [userIds, rules.requiredCourseIds]
              );
              for (const r of rows) {
                if (!map.has(r.user_id)) map.set(r.user_id, new Set());
                map.get(r.user_id)!.add(r.course_id);
              }
              return map;
            })
          : Promise.resolve(new Map<string, Set<string>>()),
        rules.minPreviousScore !== undefined
          ? asSystem(async (db) => {
              const { rows } = rules.previousExamId
                ? await db.query<{ user_id: string; pct: string }>(
                    `select user_id, max((score / nullif(total_marks, 0)) * 100)::text as pct
                       from public.test_attempts
                      where org_id = $1 and assignment_id = $2 and user_id = any($3::uuid[]) and status = 'completed'
                      group by user_id`,
                    [orgId, rules.previousExamId, userIds]
                  )
                : await db.query<{ user_id: string; pct: string }>(
                    `select user_id, avg((score / nullif(total_marks, 0)) * 100)::text as pct
                       from public.test_attempts
                      where org_id = $1 and user_id = any($2::uuid[]) and status = 'completed'
                      group by user_id`,
                    [orgId, userIds]
                  );
              return new Map(rows.map((r) => [r.user_id, Number(r.pct)]));
            })
          : Promise.resolve(new Map<string, number>()),
        pc?.driveId && pc?.requireDriveRegistration
          ? asSystem(async (db) => {
              const { rows } = await db.query<{ user_id: string }>(
                `select user_id from campus.drive_registrations where org_id = $1 and drive_id = $2 and user_id = any($3::uuid[])`,
                [orgId, pc.driveId, userIds]
              );
              return new Set(rows.map((r) => r.user_id));
            })
          : Promise.resolve(new Set<string>()),
      ]);

  const unverifiedCriteria: string[] = [];
  if (rules.minAttendancePercent !== undefined) {
    unverifiedCriteria.push(`Minimum attendance (${rules.minAttendancePercent}%) requires an attendance data source, which is not yet populated in this college.`);
  }
  if (pc?.minPackageLpa !== undefined) {
    unverifiedCriteria.push(`Placement package threshold (${pc.minPackageLpa} LPA) is informational only and requires manual verification.`);
  }

  const students = previewData.audienceRows.map((r) => {
    const reasons: string[] = [];
    if (r.excluded) reasons.push('Explicitly excluded by audience rule');

    const cgpa = r.cgpa === null ? null : Number(r.cgpa);
    const tenth = r.tenth_percent === null ? null : Number(r.tenth_percent);
    const twelfth = r.twelfth_percent === null ? null : Number(r.twelfth_percent);

    if (minCgpa !== undefined && (cgpa === null || cgpa < minCgpa)) {
      reasons.push(cgpa === null ? `CGPA missing (requires ≥ ${minCgpa})` : `CGPA ${cgpa} < ${minCgpa}`);
    }
    if (maxBacklogs !== undefined && (r.active_backlogs === null || r.active_backlogs > maxBacklogs)) {
      reasons.push(r.active_backlogs === null ? `Backlog count missing (max ${maxBacklogs})` : `${r.active_backlogs} backlogs > ${maxBacklogs}`);
    }
    if (minTenth !== undefined && (tenth === null || tenth < minTenth)) {
      reasons.push(tenth === null ? `10th % missing (requires ≥ ${minTenth}%)` : `10th ${tenth}% < ${minTenth}%`);
    }
    if (minTwelfth !== undefined && (twelfth === null || twelfth < minTwelfth)) {
      reasons.push(twelfth === null ? `12th % missing (requires ≥ ${minTwelfth}%)` : `12th ${twelfth}% < ${minTwelfth}%`);
    }
    if (allowedDepts && (!r.department_id || !allowedDepts.has(r.department_id))) {
      reasons.push('Department/branch not in eligible list');
    }
    if (rules.requiredCourseIds?.length) {
      const done = completedCourses.get(r.user_id) ?? new Set<string>();
      const missingCount = rules.requiredCourseIds.filter((cid) => !done.has(cid)).length;
      if (missingCount > 0) reasons.push(`Missing ${missingCount} required prerequisite course${missingCount === 1 ? '' : 's'}`);
    }
    if (rules.minPreviousScore !== undefined) {
      const pct = prevScores.get(r.user_id);
      if (pct === undefined || pct < rules.minPreviousScore) {
        reasons.push(pct === undefined ? `Previous exam score missing (requires ≥ ${rules.minPreviousScore}%)` : `Previous score ${Math.round(pct * 10) / 10}% < ${rules.minPreviousScore}%`);
      }
    }
    if (pc?.driveId && pc?.requireDriveRegistration && !driveRegs.has(r.user_id)) {
      reasons.push('Not registered for the linked placement drive');
    }

    const status = r.excluded ? 'excluded' : reasons.length > 0 ? 'ineligible' : 'eligible';
    return {
      userId: r.user_id,
      name: people.get(r.user_id)?.fullName ?? null,
      email: people.get(r.user_id)?.email ?? null,
      rollNumber: r.roll_number,
      registrationNumber: r.registration_number,
      source: r.source,
      status,
      cgpa,
      activeBacklogs: r.active_backlogs,
      tenthPercent: tenth,
      twelfthPercent: twelfth,
      previousScorePercent: prevScores.has(r.user_id) ? Math.round(prevScores.get(r.user_id)! * 10) / 10 : null,
      reasons,
    };
  });

  res.json({
    summary: {
      totalMatched: students.length,
      eligible: students.filter((s) => s.status === 'eligible').length,
      excluded: students.filter((s) => s.status === 'excluded').length,
      ineligible: students.filter((s) => s.status === 'ineligible').length,
      unverifiedCriteriaCount: unverifiedCriteria.length,
    },
    unverifiedCriteria,
    students: students.slice(0, 500),
  });
});

// ── 5. Special Attempts (absentees, retests, improvement) ────────────────────
examBuilderRouter.get('/exams/:id/special-attempts', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const examId = uuid.parse(req.params.id);
  await requireAnyPermission(userId, orgId, ['assessments.create', 'assessments.invigilate', 'reports.view', 'audit.view']);
  const rows = await asUser(userId, async (db) => {
    const ok = (await db.query(`select 1 from campus.assignments where id = $1 and org_id = $2`, [examId, orgId])).rowCount;
    if (!ok) return null;
    return (await db.query<{
      id: string; userId: string; category: string; reason: string; extraAttempts: number;
      opensAt: string | null; closesAt: string | null; grantedBy: string | null; createdAt: string;
    }>(
      `select id, user_id as "userId", category, reason, extra_attempts as "extraAttempts",
              opens_at as "opensAt", closes_at as "closesAt", granted_by as "grantedBy", created_at as "createdAt"
         from campus.assignment_special_attempts
        where assignment_id = $1 and org_id = $2
        order by created_at desc`,
      [examId, orgId]
    )).rows;
  });
  if (!rows) throw notFound('Exam not found in this college.');
  const people = await lookupUsers(rows.flatMap((r) => [r.userId, r.grantedBy]));
  res.json(rows.map((r) => ({
    ...r,
    userName: people.get(r.userId)?.fullName ?? people.get(r.userId)?.email ?? null,
    userEmail: people.get(r.userId)?.email ?? null,
    grantedByName: r.grantedBy ? people.get(r.grantedBy)?.fullName ?? people.get(r.grantedBy)?.email ?? null : null,
  })));
});

examBuilderRouter.post('/exams/:id/special-attempts', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const examId = uuid.parse(req.params.id);
  const body = specialAttemptCreateSchema.parse(req.body);
  await requirePermission(userId, orgId, 'assessments.create');

  const created = await asUser(userId, async (db) => {
    const ok = (await db.query(`select 1 from campus.assignments where id = $1 and org_id = $2`, [examId, orgId])).rowCount;
    if (!ok) return null;
    const isStudent = (await db.query(
      `select 1 from campus.org_memberships where org_id = $1 and user_id = $2 and role = 'student' and status = 'active'`,
      [orgId, body.userId]
    )).rowCount;
    if (!isStudent) throw badRequest('Special attempts can only be granted to active students in this college.');
    return (await db.query(
      `insert into campus.assignment_special_attempts (org_id, assignment_id, user_id, category, reason, extra_attempts, opens_at, closes_at, granted_by)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       returning id, user_id as "userId", category, reason, extra_attempts as "extraAttempts",
                 opens_at as "opensAt", closes_at as "closesAt", granted_by as "grantedBy", created_at as "createdAt"`,
      [orgId, examId, body.userId, body.category, body.reason, body.extraAttempts, body.opensAt ?? null, body.closesAt ?? null, userId]
    )).rows[0];
  });
  if (!created) throw notFound('Exam not found in this college.');
  const people = await lookupUsers([created.userId, userId]);
  res.status(201).json({
    ...created,
    userName: people.get(created.userId)?.fullName ?? people.get(created.userId)?.email ?? null,
    userEmail: people.get(created.userId)?.email ?? null,
    grantedByName: people.get(userId)?.fullName ?? people.get(userId)?.email ?? null,
  });
});

examBuilderRouter.delete('/exams/:id/special-attempts/:specialAttemptId', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const examId = uuid.parse(req.params.id);
  const specialAttemptId = uuid.parse(req.params.specialAttemptId);
  await requirePermission(userId, orgId, 'assessments.create');
  const deleted = await asUser(userId, async (db) =>
    (await db.query(
      `delete from campus.assignment_special_attempts where id = $1 and assignment_id = $2 and org_id = $3`,
      [specialAttemptId, examId, orgId]
    )).rowCount
  );
  if (!deleted) throw notFound('Special attempt grant not found.');
  res.status(204).end();
});

// ── 6. Sections Config & Passages Linkage ────────────────────────────────────
examBuilderRouter.patch('/exams/:id/sections/:sectionId', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const examId = uuid.parse(req.params.id);
  const sectionId = uuid.parse(req.params.sectionId);
  const body = sectionPatchSchema.parse(req.body);
  await requirePermission(userId, orgId, 'assessments.create');

  const updated = await asUser(userId, async (db) => {
    const exam = (await db.query<{ test_id: string; owned: boolean; attempts: number }>(
      `select a.test_id, (t.owner_org_id = $2) as owned,
              (select count(*)::int from public.test_attempts ta where ta.assignment_id = a.id) as attempts
         from campus.assignments a
         join public.tests t on t.id = a.test_id
        where a.id = $1 and a.org_id = $2`,
      [examId, orgId]
    )).rows[0];
    if (!exam) return null;
    if (!exam.owned) throw forbidden('Cannot modify sections of a Forge or shared read-only test.');
    if (exam.attempts > 0 && (body.drawCount !== undefined || body.optionalPickCount !== undefined)) {
      throw conflict('Cannot change section pool or optional pick counts after attempts have started.');
    }

    const row = (await db.query(
      `update public.test_sections s set
         name = coalesce($3, s.name),
         instructions = case when $4::boolean then $5 else s.instructions end,
         duration_seconds = case when $6::boolean then $7 else s.duration_seconds end,
         draw_count = case when $8::boolean then $9 else s.draw_count end,
         is_mandatory = coalesce($10, s.is_mandatory),
         pass_marks = case when $11::boolean then $12 else s.pass_marks end,
         negative_marks = case when $13::boolean then $14 else s.negative_marks end,
         optional_pick_count = case when $15::boolean then $16 else s.optional_pick_count end,
         nav_locked = coalesce($17, s.nav_locked),
         section_marks = case when $18::boolean then $19 else s.section_marks end,
         difficulty_distribution = case when $20::boolean then $21::jsonb else s.difficulty_distribution end
       where s.id = $1 and s.test_id = $2
       returning s.id, s.name, s.instructions,
                 case when s.duration_seconds is null then null else round(s.duration_seconds / 60.0)::int end as "durationMinutes",
                 s.draw_count as "drawCount", s.is_mandatory as "isMandatory",
                 s.pass_marks as "passMarks", s.negative_marks as "negativeMarks",
                 s.optional_pick_count as "optionalPickCount", s.nav_locked as "navLocked",
                 s.section_marks as "sectionMarks", s.difficulty_distribution as "difficultyDistribution"`,
      [
        sectionId, exam.test_id,
        body.name ?? null,
        body.instructions !== undefined, body.instructions ?? null,
        body.durationMinutes !== undefined, body.durationMinutes ? body.durationMinutes * 60 : null,
        body.drawCount !== undefined, body.drawCount ?? null,
        body.isMandatory ?? null,
        body.passMarks !== undefined, body.passMarks ?? null,
        body.negativeMarks !== undefined, body.negativeMarks ?? null,
        body.optionalPickCount !== undefined, body.optionalPickCount ?? null,
        body.navLocked ?? null,
        body.sectionMarks !== undefined, body.sectionMarks ?? null,
        body.difficultyDistribution !== undefined, body.difficultyDistribution ? JSON.stringify(body.difficultyDistribution) : null,
      ]
    )).rows[0];
    if (!row) throw notFound('Section not found on this exam.');
    return row;
  });

  if (!updated) throw notFound('Exam not found in this college.');
  res.json({
    ...updated,
    passMarks: updated.passMarks === null ? null : Number(updated.passMarks),
    negativeMarks: updated.negativeMarks === null ? null : Number(updated.negativeMarks),
    sectionMarks: updated.sectionMarks === null ? null : Number(updated.sectionMarks),
  });
});

examBuilderRouter.get('/exams/:id/passages', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const examId = uuid.parse(req.params.id);
  await requireAnyPermission(userId, orgId, ['assessments.create', 'content.create', 'reports.view']);
  const data = await asUser(userId, async (db) => {
    const exam = (await db.query<{ test_id: string }>(`select test_id from campus.assignments where id = $1 and org_id = $2`, [examId, orgId])).rows[0];
    if (!exam) return null;
    const [linked, available] = await Promise.all([
      db.query(
        `select g.id, g.title, left(g.stimulus, 300) as preview,
                jsonb_agg(jsonb_build_object('id', q.id, 'body', left(q.body, 140), 'type', q.question_type) order by tq.sort_order) as questions
           from public.test_questions tq
           join public.testseries_questions q on q.id = tq.question_id
           join public.question_groups g on g.id = q.question_group_id
          where tq.test_id = $1 and g.owner_org_id = $2
          group by g.id, g.title, g.stimulus`,
        [exam.test_id, orgId]
      ),
      db.query(
        `select g.id, g.title, left(g.stimulus, 200) as preview,
                (select count(*)::int from public.testseries_questions q where q.question_group_id = g.id and q.owner_org_id = $1) as "questionCount"
           from public.question_groups g
          where g.owner_org_id = $1 and g.archived_at is null
          order by g.created_at desc limit 100`,
        [orgId]
      ),
    ]);
    return { linked: linked.rows, available: available.rows };
  });
  if (!data) throw notFound('Exam not found in this college.');
  res.json(data);
});

// ── 7. Exam Templates & Immutable Version History ────────────────────────────
examBuilderRouter.get('/templates', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, ['assessments.create', 'content.create', 'reports.view', 'audit.view']);
  const q = z.object({
    category: z.enum(TEMPLATE_CATEGORIES).optional(),
    visibility: z.enum(TEMPLATE_VISIBILITIES).optional(),
    includeArchived: z.enum(['true', 'false']).optional(),
  }).parse(req.query);

  const params: unknown[] = [orgId];
  const where = ['t.org_id = $1'];
  if (q.category) { params.push(q.category); where.push(`t.category = $${params.length}`); }
  if (q.visibility) { params.push(q.visibility); where.push(`t.visibility = $${params.length}`); }
  if (q.includeArchived !== 'true') where.push('t.archived_at is null');

  const rows = await asUser(userId, async (db) =>
    (await db.query<{
      id: string; name: string; description: string | null; category: string; visibility: string;
      subjectId: string | null; subjectName: string | null; departmentId: string | null; departmentName: string | null;
      version: number; config: Record<string, unknown>; createdBy: string | null; createdAt: string; updatedAt: string; archivedAt: string | null;
    }>(
      `select t.id, t.name, t.description, t.category, t.visibility,
              t.subject_id as "subjectId", s.name as "subjectName",
              t.department_id as "departmentId", d.name as "departmentName",
              t.version, t.config, t.created_by as "createdBy",
              t.created_at as "createdAt", t.updated_at as "updatedAt", t.archived_at as "archivedAt"
         from campus.exam_templates t
         left join campus.subjects s on s.id = t.subject_id
         left join campus.departments d on d.id = t.department_id
        where ${where.join(' and ')}
        order by t.updated_at desc`,
      params
    )).rows
  );
  const people = await lookupUsers(rows.map((r) => r.createdBy));
  res.json(rows.map((r) => ({
    ...r,
    createdByName: r.createdBy ? people.get(r.createdBy)?.fullName ?? people.get(r.createdBy)?.email ?? null : null,
  })));
});

examBuilderRouter.post('/templates', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const body = templateCreateSchema.parse(req.body);
  await requirePermission(userId, orgId, 'assessments.create');

  const created = await asUser(userId, async (db) => {
    let config: Record<string, unknown> = body.config;
    if (body.sourceExamId) {
      const src = (await db.query<Record<string, unknown>>(`${EXAM_SELECT} where a.id = $1 and a.org_id = $2`, [body.sourceExamId, orgId])).rows[0];
      if (!src) throw notFound('Source exam not found in this college.');
      config = { ...examConfigFromRow(src), ...body.config };
    }

    const row = (await db.query(
      `insert into campus.exam_templates (org_id, name, description, category, subject_id, department_id, visibility, version, config, created_by)
       values ($1, $2, $3, $4, $5, $6, $7, 1, $8::jsonb, $9)
       returning id, name, description, category, subject_id as "subjectId", department_id as "departmentId",
                 visibility, version, config, created_by as "createdBy", created_at as "createdAt", updated_at as "updatedAt", archived_at as "archivedAt"`,
      [orgId, body.name, body.description ?? null, body.category, body.subjectId ?? null, body.departmentId ?? null, body.visibility, JSON.stringify(config), userId]
    )).rows[0];

    await db.query(
      `insert into campus.exam_template_versions (org_id, template_id, version, name, description, category, visibility, config, change_note, created_by)
       values ($1, $2, 1, $3, $4, $5, $6, $7::jsonb, $8, $9)`,
      [orgId, row.id, row.name, row.description, row.category, row.visibility, JSON.stringify(config), body.changeNote ?? 'Initial version', userId]
    );

    return row;
  });

  res.status(201).json(created);
});

examBuilderRouter.patch('/templates/:id', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const templateId = uuid.parse(req.params.id);
  const body = templatePatchSchema.parse(req.body);
  await requirePermission(userId, orgId, 'assessments.create');

  const updated = await asUser(userId, async (db) => {
    const existing = (await db.query<{ id: string; archived_at: string | null; config: Record<string, unknown> }>(
      `select id, archived_at, config from campus.exam_templates where id = $1 and org_id = $2`,
      [templateId, orgId]
    )).rows[0];
    if (!existing) return null;
    if (existing.archived_at) throw conflict('Restore this template before editing it.');

    const nextConfig = body.config ? { ...existing.config, ...body.config } : existing.config;
    const row = (await db.query(
      `update campus.exam_templates set
         name = coalesce($3, name),
         description = case when $4::boolean then $5 else description end,
         category = coalesce($6, category),
         subject_id = case when $7::boolean then $8 else subject_id end,
         department_id = case when $9::boolean then $10 else department_id end,
         visibility = coalesce($11, visibility),
         config = $12::jsonb,
         version = version + 1
       where id = $1 and org_id = $2
       returning id, name, description, category, subject_id as "subjectId", department_id as "departmentId",
                 visibility, version, config, created_by as "createdBy", created_at as "createdAt", updated_at as "updatedAt", archived_at as "archivedAt"`,
      [
        templateId, orgId, body.name ?? null,
        body.description !== undefined, body.description ?? null,
        body.category ?? null,
        body.subjectId !== undefined, body.subjectId ?? null,
        body.departmentId !== undefined, body.departmentId ?? null,
        body.visibility ?? null,
        JSON.stringify(nextConfig),
      ]
    )).rows[0];
    if (!row) throw forbidden('You do not have permission to edit this template.');

    await db.query(
      `insert into campus.exam_template_versions (org_id, template_id, version, name, description, category, visibility, config, change_note, created_by)
       values ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10)`,
      [orgId, row.id, row.version, row.name, row.description, row.category, row.visibility, JSON.stringify(row.config), body.changeNote ?? null, userId]
    );

    return row;
  });

  if (!updated) throw notFound('Template not found in this college.');
  res.json(updated);
});

examBuilderRouter.get('/templates/:id/versions', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const templateId = uuid.parse(req.params.id);
  await requireAnyPermission(userId, orgId, ['assessments.create', 'content.create', 'reports.view', 'audit.view']);
  const rows = await asUser(userId, async (db) => {
    const visible = (await db.query(`select 1 from campus.exam_templates where id = $1 and org_id = $2`, [templateId, orgId])).rowCount;
    if (!visible) return null;
    return (await db.query<{
      id: string; version: number; name: string; description: string | null; category: string; visibility: string;
      config: Record<string, unknown>; changeNote: string | null; createdBy: string | null; createdAt: string;
    }>(
      `select id, version, name, description, category, visibility, config,
              change_note as "changeNote", created_by as "createdBy", created_at as "createdAt"
         from campus.exam_template_versions
        where template_id = $1 and org_id = $2
        order by version desc`,
      [templateId, orgId]
    )).rows;
  });
  if (!rows) throw notFound('Template not found in this college.');
  const people = await lookupUsers(rows.map((r) => r.createdBy));
  res.json(rows.map((r) => ({
    ...r,
    createdByName: r.createdBy ? people.get(r.createdBy)?.fullName ?? people.get(r.createdBy)?.email ?? null : null,
  })));
});

examBuilderRouter.post('/templates/:id/archive', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const templateId = uuid.parse(req.params.id);
  await requirePermission(userId, orgId, 'assessments.create');
  const updated = await asUser(userId, async (db) =>
    (await db.query(
      `update campus.exam_templates set archived_at = coalesce(archived_at, now())
        where id = $1 and org_id = $2
        returning id, archived_at as "archivedAt"`,
      [templateId, orgId]
    )).rows[0]
  );
  if (!updated) throw notFound('Template not found or you lack permission to archive it.');
  res.json(updated);
});

examBuilderRouter.post('/templates/:id/instantiate', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const templateId = uuid.parse(req.params.id);
  const body = instantiateSchema.parse(req.body);
  await requirePermission(userId, orgId, 'assessments.create');

  const tplPreview = await asUser(userId, async (db) =>
    (await db.query<{ config: Record<string, unknown>; archived_at: string | null }>(
      `select config, archived_at from campus.exam_templates where id = $1 and org_id = $2`,
      [templateId, orgId]
    )).rows[0] ?? null
  );
  if (!tplPreview) throw notFound('Template not found in this college.');
  if (tplPreview.archived_at) throw conflict('Cannot create an exam from an archived template.');
  const previewCfg = tplPreview.config as z.infer<typeof templateConfigSchema>;
  const previewElig = previewCfg.eligibility ? extendedEligibilitySchema.parse(previewCfg.eligibility) : {};
  await assertRequiredCoursesAvailable(orgId, previewElig.requiredCourseIds);

  const created = await asUser(userId, async (db) => {
    const tpl = (await db.query<{
      id: string; name: string; subject_id: string | null; department_id: string | null;
      config: Record<string, unknown>; archived_at: string | null;
    }>(
      `select id, name, subject_id, department_id, config, archived_at
         from campus.exam_templates where id = $1 and org_id = $2`,
      [templateId, orgId]
    )).rows[0];
    if (!tpl) return null;
    if (tpl.archived_at) throw conflict('Cannot create an exam from an archived template.');

    const cfg = tpl.config as z.infer<typeof templateConfigSchema>;
    const preset: ExamPreset = cfg.preset && EXAM_PRESETS.includes(cfg.preset) ? cfg.preset : 'exam';
    const p = presetMap.get(preset)!.defaults;
    const rawEligibility = cfg.eligibility ? extendedEligibilitySchema.parse(cfg.eligibility) : {};
    const eligibility = await normalizeEligibility(db, orgId, rawEligibility);
    const proctoring = normalizePolicy(cfg.proctoring ?? p.proctoring);
    const durationMinutes = body.durationMinutes !== undefined ? body.durationMinutes : cfg.durationMinutes ?? null;

    const inserted = (await db.query<{ id: string }>(
      `insert into campus.assignments (
         org_id, batch_id, section_id, test_id, title, instructions,
         opens_at, closes_at, duration_seconds, passing_marks, max_attempts,
         language, mode, visibility, preset, exam_type, exam_state, status,
         academic_year_id, semester_id, subject_id, department_id, course_id,
         assigned_faculty_id, paper_versions,
         is_group_exam, group_size, group_config,
         navigation_mode, allow_backtracking, allow_review_flag, allow_answer_changes, lock_after_section,
         timer_mode, late_grace_seconds, reject_late_submissions, allow_resume, auto_submit_on_expiry,
         result_release, answer_key_release_mode, feedback_timing,
         shuffle_questions, shuffle_options, difficulty_distribution, optional_question_count,
         eligibility, proctoring, config_version, created_by
       ) values (
         $1, $2, $3, $4, $5, $6,
         $7, $8, $9, $10, $11,
         $12, $13, $14, $15, $16, 'draft', 'draft',
         $17, $18, $19, $20, $21,
         $22, $23,
         $24, $25, $26::jsonb,
         $27, $28, $29, $30, $31,
         $32, $33, $34, $35, $36,
         $37, $38, $39,
         $40, $41, $42::jsonb, $43,
         $44::jsonb, $45::jsonb, 1, $46
       ) returning id`,
      [
        orgId, body.batchId, body.sectionId ?? null, body.testId, body.title, cfg.instructions ?? null,
        body.opensAt, body.closesAt, durationMinutes ? durationMinutes * 60 : null, cfg.passingMarks ?? null,
        cfg.maxAttempts ?? p.maxAttempts,
        cfg.language ?? 'en', cfg.mode ?? p.mode, cfg.visibility ?? 'assigned', preset, cfg.examType ?? p.examType,
        body.academicYearId ?? null, body.semesterId ?? null,
        body.subjectId !== undefined ? body.subjectId : tpl.subject_id,
        body.departmentId !== undefined ? body.departmentId : tpl.department_id,
        body.courseId ?? null, body.assignedFacultyId ?? null, cfg.paperVersions ?? 1,
        cfg.isGroupExam ?? false, cfg.isGroupExam ? cfg.groupSize ?? null : null, JSON.stringify(cfg.groupConfig ?? {}),
        cfg.navigationMode ?? p.navigationMode, cfg.allowBacktracking ?? p.allowBacktracking,
        cfg.allowReviewFlag ?? p.allowReviewFlag, cfg.allowAnswerChanges ?? p.allowAnswerChanges,
        cfg.lockAfterSection ?? p.lockAfterSection,
        cfg.timerMode ?? p.timerMode, cfg.lateGraceSeconds ?? p.lateGraceSeconds,
        cfg.rejectLateSubmissions ?? p.rejectLateSubmissions, cfg.allowResume ?? p.allowResume,
        cfg.autoSubmitOnExpiry ?? p.autoSubmitOnExpiry,
        cfg.resultRelease ?? p.resultRelease, cfg.answerKeyReleaseMode ?? p.answerKeyReleaseMode,
        cfg.feedbackTiming ?? p.feedbackTiming,
        cfg.shuffleQuestions ?? p.shuffleQuestions, cfg.shuffleOptions ?? p.shuffleOptions,
        cfg.difficultyDistribution ? JSON.stringify(cfg.difficultyDistribution) : null,
        cfg.optionalQuestionCount ?? null,
        JSON.stringify(eligibility), JSON.stringify(proctoring), userId,
      ]
    )).rows[0];

    return (await db.query<Record<string, unknown>>(`${EXAM_SELECT} where a.id = $1 and a.org_id = $2`, [inserted.id, orgId])).rows[0];
  });

  if (!created) throw notFound('Template not found in this college.');
  res.status(201).json(mapExamNumericFields(created));
});
