import { z } from 'zod';

/** Canonical permission keys across Campus API, Campus portal, and future Admin controls. */
export const CAMPUS_PERMISSIONS = [
  'org.manage',
  'org.billing',
  'members.manage',
  'members.view',
  'batches.manage',
  'content.create',
  'assessments.create',
  'assessments.grade',
  'assessments.invigilate',
  'reports.view',
  'reports.export',
  'records.view',
  'placements.manage',
  'community.moderate',
] as const;

export type CampusPermission = (typeof CAMPUS_PERMISSIONS)[number];

/** Canonical module IDs for Forge Campus assessment & platform architecture. */
export const MODULE_IDS = [
  'core-tenancy',
  'question-bank',
  'exam-builder',
  'exam-delivery',
  'exam-ops',
  'proctoring',
  'integrity',
  'evaluation',
  'results',
  'analytics',
  'placement',
  'notifications',
  'integrations',
  'compliance',
  'ai-assist',
] as const;

export type ModuleId = (typeof MODULE_IDS)[number];

export interface ModuleNavItem {
  label: string;
  path: string;
  anyOfPermissions: readonly CampusPermission[];
  portal: 'campus' | 'admin';
}

export interface ModuleManifest<
  TLimits extends z.ZodTypeAny = z.ZodTypeAny,
  TDefaults extends z.ZodTypeAny = z.ZodTypeAny,
> {
  id: ModuleId;
  name: string;
  description: string;
  /** Flag key evaluated globally and per college. Null only when alwaysOn === true. */
  featureFlag: string | null;
  /** Core modules stay enabled so tenancy, permissions, audit, and running exams never break. */
  alwaysOn: boolean;
  /** Detaching blocks new writes/starts while preserving data and letting running exams finish. */
  runningExamsContinueWhenOff: boolean;
  permissions: readonly CampusPermission[];
  apiPrefixes: readonly string[];
  nav: readonly ModuleNavItem[];
  limitsSchema: TLimits;
  defaultsSchema: TDefaults;
  dependsOn: readonly ModuleId[];
  /** External/native/paid dependencies; empty when fully self-contained. */
  extDependencies: readonly string[];
}

const EmptyObject = z.object({}).strict();

/**
 * Single source of truth describing every assessment platform module.
 * Read by apps/api, apps/campus-api, apps/campus, and (later) apps/admin.
 */
export const MODULE_MANIFESTS: readonly ModuleManifest[] = [
  {
    id: 'core-tenancy',
    name: 'Core Tenancy & Roles',
    description: 'Institutions, campuses, academic hierarchy, batches, sections, rosters, roles, permissions, and module switches.',
    featureFlag: null,
    alwaysOn: true,
    runningExamsContinueWhenOff: true,
    permissions: ['org.manage', 'org.billing', 'members.manage', 'members.view', 'batches.manage'],
    apiPrefixes: ['/campus/v1/orgs/:orgId', '/campus/v1/platform', '/api/admin/control'],
    nav: [
      { label: 'Overview', path: 'overview', anyOfPermissions: [], portal: 'campus' },
      { label: 'People', path: 'people', anyOfPermissions: ['members.view'], portal: 'campus' },
      { label: 'Batches', path: 'batches', anyOfPermissions: ['members.view'], portal: 'campus' },
      { label: 'Settings', path: 'settings', anyOfPermissions: ['org.manage', 'members.manage'], portal: 'campus' },
    ],
    limitsSchema: z.object({
      seatLimit: z.number().int().min(0).max(1_000_000).optional(),
    }),
    defaultsSchema: z.object({
      requireVerifiedEmail: z.boolean().default(true),
    }),
    dependsOn: [],
    extDependencies: [],
  },
  {
    id: 'question-bank',
    name: 'Question Bank & Registry',
    description: 'Standalone question bank, versions, metadata, review/approval workflow, import/export, sharing, and question types.',
    featureFlag: 'module.question_bank',
    alwaysOn: false,
    runningExamsContinueWhenOff: true,
    permissions: ['content.create'],
    apiPrefixes: ['/campus/v1/orgs/:orgId/question-bank', '/campus/v1/orgs/:orgId/tests'],
    nav: [
      { label: 'Question Bank', path: 'question-bank', anyOfPermissions: ['content.create'], portal: 'campus' },
      { label: 'Tests', path: 'tests', anyOfPermissions: ['content.create', 'assessments.create'], portal: 'campus' },
    ],
    limitsSchema: z.object({
      maxQuestions: z.number().int().min(0).max(500_000).optional(),
    }),
    defaultsSchema: z.object({
      requireApprovalBeforeUse: z.boolean().default(false),
    }),
    dependsOn: ['core-tenancy'],
    extDependencies: ['object-storage (for media/file/audio/video questions)'],
  },
  {
    id: 'exam-builder',
    name: 'Exam Builder',
    description: 'Exam details, templates, states, audience targeting, eligibility, sections, pools, paper sets, and delivery rules.',
    featureFlag: 'module.exams',
    alwaysOn: false,
    runningExamsContinueWhenOff: true,
    permissions: ['assessments.create', 'content.create'],
    apiPrefixes: ['/campus/v1/orgs/:orgId/assignments', '/campus/v1/orgs/:orgId/exam-templates'],
    nav: [
      { label: 'Assignments', path: 'assignments', anyOfPermissions: ['assessments.create', 'assessments.invigilate', 'reports.view', 'assessments.grade'], portal: 'campus' },
    ],
    limitsSchema: z.object({
      maxActiveAssignments: z.number().int().min(0).max(50_000).optional(),
    }),
    defaultsSchema: z.object({
      resultRelease: z.enum(['immediately', 'after_close', 'manual']).default('after_close'),
      maxAttempts: z.number().int().min(1).max(10).default(1),
    }),
    dependsOn: ['core-tenancy', 'question-bank'],
    extDependencies: [],
  },
  {
    id: 'exam-delivery',
    name: 'Exam Delivery',
    description: 'Student attempt state machine, autosave, timers, receipts, and delivery rules. Running attempts always finish.',
    featureFlag: null,
    alwaysOn: true,
    runningExamsContinueWhenOff: true,
    permissions: [],
    apiPrefixes: ['/campus/v1/my/assignments', '/campus/v1/my/attempts'],
    nav: [],
    limitsSchema: EmptyObject,
    defaultsSchema: z.object({
      gracePeriodSeconds: z.number().int().min(0).max(600).default(0),
    }),
    dependsOn: ['core-tenancy', 'exam-builder'],
    extDependencies: [],
  },
  {
    id: 'exam-ops',
    name: 'Exam Operations',
    description: 'Calendar, timetable, bulk scheduling, rooms/labs, invigilator allocation, attendance, admit cards, pauses, and reopenings.',
    featureFlag: 'module.exam_ops',
    alwaysOn: false,
    runningExamsContinueWhenOff: true,
    permissions: ['assessments.create', 'assessments.invigilate'],
    apiPrefixes: ['/campus/v1/orgs/:orgId/ops', '/campus/v1/orgs/:orgId/rooms'],
    nav: [
      { label: 'Operations', path: 'operations', anyOfPermissions: ['assessments.create', 'assessments.invigilate'], portal: 'campus' },
    ],
    limitsSchema: EmptyObject,
    defaultsSchema: z.object({
      requireCheckIn: z.boolean().default(false),
    }),
    dependsOn: ['core-tenancy', 'exam-builder'],
    extDependencies: [],
  },
  {
    id: 'proctoring',
    name: 'Proctoring & Incidents',
    description: 'Browser lockdown, device binding, webcam snapshots, live invigilation, unified incidents, reviews, and appeals.',
    featureFlag: 'module.proctoring',
    alwaysOn: false,
    runningExamsContinueWhenOff: true,
    permissions: ['assessments.invigilate', 'reports.view'],
    apiPrefixes: ['/campus/v1/orgs/:orgId/incidents', '/campus/v1/orgs/:orgId/assignments/:assignmentId/live'],
    nav: [
      { label: 'Incidents', path: 'incidents', anyOfPermissions: ['assessments.invigilate', 'reports.view'], portal: 'campus' },
    ],
    limitsSchema: z.object({
      maxSnapshotsPerAttempt: z.number().int().min(0).max(200).optional(),
      snapshotRetentionDays: z.number().int().min(1).max(365).optional(),
    }),
    defaultsSchema: z.object({
      requireFullscreen: z.boolean().default(true),
      blockClipboard: z.boolean().default(true),
      warnFirst: z.boolean().default(true),
      maxViolations: z.number().int().min(1).max(50).default(3),
      webcamSnapshots: z.boolean().default(false),
    }),
    dependsOn: ['core-tenancy', 'exam-delivery'],
    extDependencies: ['native-client/SEB (G3-G4)', 'WebRTC (live feeds/room scan)', 'face/audio ML (G2)'],
  },
  {
    id: 'integrity',
    name: 'Code & Written Integrity',
    description: 'Token/AST similarity analysis, submission timing correlation, written similarity, and background integrity jobs.',
    featureFlag: 'module.integrity',
    alwaysOn: false,
    runningExamsContinueWhenOff: true,
    permissions: ['assessments.invigilate', 'reports.view'],
    apiPrefixes: ['/campus/v1/orgs/:orgId/integrity'],
    nav: [],
    limitsSchema: EmptyObject,
    defaultsSchema: z.object({
      similarityThreshold: z.number().min(0.5).max(1).default(0.8),
    }),
    dependsOn: ['core-tenancy', 'exam-delivery'],
    extDependencies: ['external-plagiarism-corpus (G7.03-G7.04)'],
  },
  {
    id: 'evaluation',
    name: 'Evaluation & Grading',
    description: 'Deterministic scoring, coding judge, partial/negative rules, manual/blind/multi-evaluator marking, rubrics, moderation, grade lock.',
    featureFlag: 'module.evaluation',
    alwaysOn: false,
    runningExamsContinueWhenOff: true,
    permissions: ['assessments.grade', 'reports.view'],
    apiPrefixes: ['/campus/v1/orgs/:orgId/evaluation'],
    nav: [],
    limitsSchema: z.object({
      maxJudgeRunsPerHour: z.number().int().min(0).max(100_000).optional(),
    }),
    defaultsSchema: z.object({
      enforceBlindMarking: z.boolean().default(false),
    }),
    dependsOn: ['core-tenancy', 'exam-delivery'],
    extDependencies: ['judge0-ce (prod code exec)', 'sql/git/linux sandboxes (B3.05-B3.10)'],
  },
  {
    id: 'results',
    name: 'Results & Objections',
    description: 'Grades, GPA/SGPA/CGPA, ranks, percentiles, withheld status, scheduled publish, marksheets, exports, keys, and objections.',
    featureFlag: 'module.results',
    alwaysOn: false,
    runningExamsContinueWhenOff: true,
    permissions: ['assessments.grade', 'reports.view', 'reports.export'],
    apiPrefixes: ['/campus/v1/orgs/:orgId/results', '/campus/v1/orgs/:orgId/objections'],
    nav: [],
    limitsSchema: EmptyObject,
    defaultsSchema: z.object({
      objectionsEnabled: z.boolean().default(false),
      objectionWindowHours: z.number().int().min(0).max(720).default(72),
    }),
    dependsOn: ['core-tenancy', 'evaluation'],
    extDependencies: ['payment-gateway (optional objection fee H4.05)'],
  },
  {
    id: 'analytics',
    name: 'Analytics & Psychometrics',
    description: 'Student, faculty, institution, CO/PO attainment, remedial scheduling, weak-student risk, accreditation, and KR-20/alpha.',
    featureFlag: 'module.analytics',
    alwaysOn: false,
    runningExamsContinueWhenOff: true,
    permissions: ['reports.view', 'reports.export'],
    apiPrefixes: ['/campus/v1/orgs/:orgId/analytics'],
    nav: [
      { label: 'Insights', path: 'insights', anyOfPermissions: ['reports.view'], portal: 'campus' },
    ],
    limitsSchema: EmptyObject,
    defaultsSchema: EmptyObject,
    dependsOn: ['core-tenancy', 'results'],
    extDependencies: [],
  },
  {
    id: 'placement',
    name: 'Placement & Readiness',
    description: 'Original company-style mock templates, drives, eligibility, round scores, interview outcomes, employer reports, readiness profiles.',
    featureFlag: 'module.placement',
    alwaysOn: false,
    runningExamsContinueWhenOff: true,
    permissions: ['placements.manage', 'reports.view', 'reports.export'],
    apiPrefixes: ['/campus/v1/orgs/:orgId/drives', '/campus/v1/orgs/:orgId/placement-templates'],
    nav: [
      { label: 'Placements', path: 'placements', anyOfPermissions: ['placements.manage', 'reports.view'], portal: 'campus' },
    ],
    limitsSchema: EmptyObject,
    defaultsSchema: EmptyObject,
    dependsOn: ['core-tenancy', 'exam-builder'],
    extDependencies: [],
  },
  {
    id: 'notifications',
    name: 'Notifications & Announcements',
    description: 'College announcements, exam/schedule/admit/result/deadline reminders, in-app inbox, email (plus deferred SMS/WhatsApp).',
    featureFlag: 'module.notifications',
    alwaysOn: false,
    runningExamsContinueWhenOff: true,
    permissions: ['org.manage', 'members.manage', 'assessments.create'],
    apiPrefixes: ['/campus/v1/me/notifications', '/campus/v1/orgs/:orgId/announcements'],
    nav: [],
    limitsSchema: z.object({
      maxEmailsPerDay: z.number().int().min(0).max(500_000).optional(),
    }),
    defaultsSchema: z.object({
      emailEnabled: z.boolean().default(true),
    }),
    dependsOn: ['core-tenancy'],
    extDependencies: ['resend (email)', 'msg91 (SMS deferred)', 'meta-whatsapp (deferred)'],
  },
  {
    id: 'integrations',
    name: 'Integrations & Branding',
    description: 'API keys, outbound webhooks, college branding, Excel/CSV import (plus deferred LMS/ERP/SIS/SSO/LTI).',
    featureFlag: 'module.integrations',
    alwaysOn: false,
    runningExamsContinueWhenOff: true,
    permissions: ['org.manage'],
    apiPrefixes: ['/campus/v1/orgs/:orgId/integrations', '/campus/v1/orgs/:orgId/webhooks'],
    nav: [],
    limitsSchema: EmptyObject,
    defaultsSchema: EmptyObject,
    dependsOn: ['core-tenancy'],
    extDependencies: ['LMS/ERP/SIS/LTI partners (deferred)', 'SAML/OIDC IdP (deferred)'],
  },
  {
    id: 'compliance',
    name: 'Compliance & Audit',
    description: 'Immutable audit/event/marks/version/permission/publication history, retention policies, consent, data export/erasure, exceptions.',
    featureFlag: null,
    alwaysOn: true,
    runningExamsContinueWhenOff: true,
    permissions: ['org.manage', 'members.manage'],
    apiPrefixes: ['/campus/v1/orgs/:orgId/activity', '/campus/v1/orgs/:orgId/compliance'],
    nav: [
      { label: 'Activity', path: 'activity', anyOfPermissions: ['org.manage', 'members.manage'], portal: 'campus' },
    ],
    limitsSchema: EmptyObject,
    defaultsSchema: z.object({
      snapshotRetentionDays: z.number().int().min(7).max(365).default(90),
    }),
    dependsOn: ['core-tenancy'],
    extDependencies: [],
  },
  {
    id: 'ai-assist',
    name: 'AI Assistance',
    description: 'Draft questions, rubrics, grading suggestions, and incident summaries. Strictly evidence/drafts requiring human review.',
    featureFlag: 'module.ai',
    alwaysOn: false,
    runningExamsContinueWhenOff: true,
    permissions: ['content.create', 'assessments.grade'],
    apiPrefixes: ['/api/ai', '/campus/v1/orgs/:orgId/ai'],
    nav: [],
    limitsSchema: z.object({
      maxAiRequestsPerDay: z.number().int().min(0).max(100_000).optional(),
    }),
    defaultsSchema: EmptyObject,
    dependsOn: ['core-tenancy'],
    extDependencies: ['AI LLM provider & DPA (deferred)'],
  },
];

export const MODULE_BY_ID: Readonly<Record<ModuleId, ModuleManifest>> = Object.fromEntries(
  MODULE_MANIFESTS.map((m) => [m.id, m]),
) as Record<ModuleId, ModuleManifest>;

/** Existing sibling platform kill switches kept compatible with Control Centre. */
export const SIBLING_KILL_SWITCHES = [
  'module.code_execution',
  'module.test_series',
  'module.discussions',
  'module.community',
  'module.payments',
] as const;

export const ALL_MODULE_FLAGS = [
  ...new Set([
    ...MODULE_MANIFESTS.map((m) => m.featureFlag).filter((f): f is string => Boolean(f)),
    ...SIBLING_KILL_SWITCHES,
  ]),
] as const;

export function getModuleManifest(id: ModuleId): ModuleManifest {
  return MODULE_BY_ID[id];
}

export function isAlwaysOnModule(flagKey: string): boolean {
  return MODULE_MANIFESTS.some((m) => m.alwaysOn && m.featureFlag === flagKey);
}
