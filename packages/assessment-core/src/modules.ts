// Canonical assessment platform module manifest (dependency-free).
// Single source of truth for module IDs, feature flags, always-on guarantees,
// permissions, navigation descriptors, and external/native dependencies.
// Read by apps/api, apps/campus-api, apps/campus, and (later) apps/admin.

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
  'audit.view',
] as const;

export type CampusPermission = (typeof CAMPUS_PERMISSIONS)[number];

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

export interface ModuleNavDescriptor {
  label: string;
  path: string;
  anyOfPermissions: readonly CampusPermission[];
  portal: 'campus' | 'admin';
}

export interface ModuleDescriptor {
  id: ModuleId;
  name: string;
  description: string;
  /** Feature flag key (public.feature_flags). Null only when alwaysOn is true. */
  featureFlag: string | null;
  /** Core modules stay enabled so tenancy, permissions, audit, and running exams never break. */
  alwaysOn: boolean;
  /** Detaching blocks new writes/starts while preserving data and letting running exams finish. */
  runningExamsContinueWhenOff: boolean;
  permissions: readonly CampusPermission[];
  apiPrefixes: readonly string[];
  nav: readonly ModuleNavDescriptor[];
  defaultLimits: Readonly<Record<string, number>>;
  defaultConfig: Readonly<Record<string, unknown>>;
  dependsOn: readonly ModuleId[];
  extDependencies: readonly string[];
}

export const MODULE_MANIFESTS: readonly ModuleDescriptor[] = [
  {
    id: 'core-tenancy',
    name: 'Core Tenancy & Roles',
    description: 'Institutions, campuses, academic hierarchy, batches, sections, rosters, roles, and permissions.',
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
    defaultLimits: { seatLimit: 500 },
    defaultConfig: { requireVerifiedEmail: true },
    dependsOn: [],
    extDependencies: [],
  },
  {
    id: 'question-bank',
    name: 'Question Bank & Registry',
    description: 'Standalone question bank, versions, metadata, review/approval, import/export, sharing, and question types.',
    featureFlag: 'module.question_bank',
    alwaysOn: false,
    runningExamsContinueWhenOff: true,
    permissions: ['content.create'],
    apiPrefixes: ['/campus/v1/orgs/:orgId/question-bank', '/campus/v1/orgs/:orgId/tests'],
    nav: [
      { label: 'Question Bank', path: 'question-bank', anyOfPermissions: ['content.create'], portal: 'campus' },
      { label: 'Tests', path: 'tests', anyOfPermissions: ['content.create', 'assessments.create'], portal: 'campus' },
    ],
    defaultLimits: { maxQuestions: 10000 },
    defaultConfig: { requireApprovalBeforeUse: false },
    dependsOn: ['core-tenancy'],
    extDependencies: ['object-storage (media/file/audio/video questions)'],
  },
  {
    id: 'exam-builder',
    name: 'Exam Builder',
    description: 'Exam details, templates, states, audience, eligibility, sections, pools, paper sets, and rules.',
    featureFlag: 'module.exams',
    alwaysOn: false,
    runningExamsContinueWhenOff: true,
    permissions: ['assessments.create', 'content.create'],
    apiPrefixes: ['/campus/v1/orgs/:orgId/assignments', '/campus/v1/orgs/:orgId/exam-templates'],
    nav: [
      { label: 'Assignments', path: 'assignments', anyOfPermissions: ['assessments.create', 'assessments.invigilate', 'reports.view', 'assessments.grade'], portal: 'campus' },
    ],
    defaultLimits: { maxActiveAssignments: 500 },
    defaultConfig: { resultRelease: 'after_close', maxAttempts: 1 },
    dependsOn: ['core-tenancy', 'question-bank'],
    extDependencies: [],
  },
  {
    id: 'exam-delivery',
    name: 'Exam Delivery',
    description: 'Student attempt state machine, autosave, timers, and receipts. Running attempts always finish.',
    featureFlag: null,
    alwaysOn: true,
    runningExamsContinueWhenOff: true,
    permissions: [],
    apiPrefixes: ['/campus/v1/my/assignments', '/campus/v1/my/attempts'],
    nav: [],
    defaultLimits: {},
    defaultConfig: { gracePeriodSeconds: 0 },
    dependsOn: ['core-tenancy', 'exam-builder'],
    extDependencies: [],
  },
  {
    id: 'exam-ops',
    name: 'Exam Operations',
    description: 'Calendar, timetable, rooms/labs, invigilators, attendance, admit cards, pauses, and reopenings.',
    featureFlag: 'module.exam_ops',
    alwaysOn: false,
    runningExamsContinueWhenOff: true,
    permissions: ['assessments.create', 'assessments.invigilate'],
    apiPrefixes: ['/campus/v1/orgs/:orgId/ops', '/campus/v1/orgs/:orgId/rooms'],
    nav: [
      { label: 'Operations', path: 'operations', anyOfPermissions: ['assessments.create', 'assessments.invigilate'], portal: 'campus' },
    ],
    defaultLimits: {},
    defaultConfig: { requireCheckIn: false },
    dependsOn: ['core-tenancy', 'exam-builder'],
    extDependencies: [],
  },
  {
    id: 'proctoring',
    name: 'Proctoring & Incidents',
    description: 'Browser lockdown, device binding, webcam snapshots, live invigilation, incidents, reviews, and appeals.',
    featureFlag: 'module.proctoring',
    alwaysOn: false,
    runningExamsContinueWhenOff: true,
    permissions: ['assessments.invigilate', 'reports.view'],
    apiPrefixes: ['/campus/v1/orgs/:orgId/incidents'],
    nav: [
      { label: 'Incidents', path: 'incidents', anyOfPermissions: ['assessments.invigilate', 'reports.view'], portal: 'campus' },
    ],
    defaultLimits: { maxSnapshotsPerAttempt: 40, snapshotRetentionDays: 90 },
    defaultConfig: { requireFullscreen: true, blockClipboard: true, warnFirst: true, maxViolations: 3, webcamSnapshots: false },
    dependsOn: ['core-tenancy', 'exam-delivery'],
    extDependencies: ['native-client/SEB (G3-G4)', 'WebRTC (live feeds/room scan)', 'face/audio ML (G2)'],
  },
  {
    id: 'integrity',
    name: 'Code & Written Integrity',
    description: 'Code/text similarity analysis, timing correlation, and background integrity jobs.',
    featureFlag: 'module.integrity',
    alwaysOn: false,
    runningExamsContinueWhenOff: true,
    permissions: ['assessments.invigilate', 'reports.view'],
    apiPrefixes: ['/campus/v1/orgs/:orgId/integrity'],
    nav: [],
    defaultLimits: {},
    defaultConfig: { similarityThreshold: 0.8 },
    dependsOn: ['core-tenancy', 'exam-delivery'],
    extDependencies: ['external-plagiarism-corpus (G7.03-G7.04)'],
  },
  {
    id: 'evaluation',
    name: 'Evaluation & Grading',
    description: 'Scoring, coding judge, partial/negative rules, rubrics, blind/multi-eval marking, moderation, grade lock.',
    featureFlag: 'module.evaluation',
    alwaysOn: false,
    runningExamsContinueWhenOff: true,
    permissions: ['assessments.grade', 'reports.view'],
    apiPrefixes: ['/campus/v1/orgs/:orgId/evaluation'],
    nav: [],
    defaultLimits: { maxJudgeRunsPerHour: 5000 },
    defaultConfig: { enforceBlindMarking: false },
    dependsOn: ['core-tenancy', 'exam-delivery'],
    extDependencies: ['judge0-ce (prod code exec)', 'sql/git/linux sandboxes (B3.05-B3.10)'],
  },
  {
    id: 'results',
    name: 'Results & Objections',
    description: 'Grades, GPA/SGPA/CGPA, ranks, percentiles, withheld status, marksheets, exports, keys, and objections.',
    featureFlag: 'module.results',
    alwaysOn: false,
    runningExamsContinueWhenOff: true,
    permissions: ['assessments.grade', 'reports.view', 'reports.export'],
    apiPrefixes: ['/campus/v1/orgs/:orgId/results', '/campus/v1/orgs/:orgId/objections'],
    nav: [],
    defaultLimits: {},
    defaultConfig: { objectionsEnabled: false, objectionWindowHours: 72 },
    dependsOn: ['core-tenancy', 'evaluation'],
    extDependencies: ['payment-gateway (optional objection fee H4.05)'],
  },
  {
    id: 'analytics',
    name: 'Analytics & Psychometrics',
    description: 'Student, faculty, institution, CO/PO attainment, remedial scheduling, accreditation, and KR-20/alpha.',
    featureFlag: 'module.analytics',
    alwaysOn: false,
    runningExamsContinueWhenOff: true,
    permissions: ['reports.view', 'reports.export'],
    apiPrefixes: ['/campus/v1/orgs/:orgId/analytics'],
    nav: [
      { label: 'Insights', path: 'insights', anyOfPermissions: ['reports.view'], portal: 'campus' },
    ],
    defaultLimits: {},
    defaultConfig: {},
    dependsOn: ['core-tenancy', 'results'],
    extDependencies: [],
  },
  {
    id: 'placement',
    name: 'Placement & Readiness',
    description: 'Original company-style templates, drives, eligibility, round scores, interviews, employer reports, readiness.',
    featureFlag: 'module.placement',
    alwaysOn: false,
    runningExamsContinueWhenOff: true,
    permissions: ['placements.manage', 'reports.view', 'reports.export'],
    apiPrefixes: ['/campus/v1/orgs/:orgId/drives', '/campus/v1/orgs/:orgId/placement-templates'],
    nav: [
      { label: 'Placements', path: 'placements', anyOfPermissions: ['placements.manage', 'reports.view'], portal: 'campus' },
    ],
    defaultLimits: {},
    defaultConfig: {},
    dependsOn: ['core-tenancy', 'exam-builder'],
    extDependencies: [],
  },
  {
    id: 'notifications',
    name: 'Notifications & Announcements',
    description: 'Announcements, exam/schedule/admit/result/deadline reminders, in-app inbox, email.',
    featureFlag: 'module.notifications',
    alwaysOn: false,
    runningExamsContinueWhenOff: true,
    permissions: ['org.manage', 'members.manage', 'assessments.create'],
    apiPrefixes: ['/campus/v1/me/notifications', '/campus/v1/orgs/:orgId/announcements'],
    nav: [],
    defaultLimits: { maxEmailsPerDay: 10000 },
    defaultConfig: { emailEnabled: true },
    dependsOn: ['core-tenancy'],
    extDependencies: ['resend (email)', 'msg91 (SMS deferred)', 'meta-whatsapp (deferred)'],
  },
  {
    id: 'integrations',
    name: 'Integrations & Branding',
    description: 'API keys, outbound webhooks, college branding, Excel/CSV import.',
    featureFlag: 'module.integrations',
    alwaysOn: false,
    runningExamsContinueWhenOff: true,
    permissions: ['org.manage'],
    apiPrefixes: ['/campus/v1/orgs/:orgId/integrations', '/campus/v1/orgs/:orgId/webhooks'],
    nav: [],
    defaultLimits: {},
    defaultConfig: {},
    dependsOn: ['core-tenancy'],
    extDependencies: ['LMS/ERP/SIS/LTI partners (deferred)', 'SAML/OIDC IdP (deferred)'],
  },
  {
    id: 'compliance',
    name: 'Compliance & Audit',
    description: 'Immutable histories, retention policies, consent, data export/erasure, accessibility exceptions.',
    featureFlag: null,
    alwaysOn: true,
    runningExamsContinueWhenOff: true,
    permissions: ['org.manage', 'members.manage'],
    apiPrefixes: ['/campus/v1/orgs/:orgId/activity', '/campus/v1/orgs/:orgId/compliance'],
    nav: [
      { label: 'Activity', path: 'activity', anyOfPermissions: ['org.manage', 'members.manage'], portal: 'campus' },
    ],
    defaultLimits: {},
    defaultConfig: { snapshotRetentionDays: 90 },
    dependsOn: ['core-tenancy'],
    extDependencies: [],
  },
  {
    id: 'ai-assist',
    name: 'AI Assistance',
    description: 'Draft questions, rubrics, grading suggestions, and incident summaries (human review always required).',
    featureFlag: 'module.ai',
    alwaysOn: false,
    runningExamsContinueWhenOff: true,
    permissions: ['content.create', 'assessments.grade'],
    apiPrefixes: ['/api/ai', '/campus/v1/orgs/:orgId/ai'],
    nav: [],
    defaultLimits: { maxAiRequestsPerDay: 500 },
    defaultConfig: {},
    dependsOn: ['core-tenancy'],
    extDependencies: ['AI LLM provider & DPA (deferred)'],
  },
];

export const MODULE_BY_ID: Readonly<Record<ModuleId, ModuleDescriptor>> = Object.fromEntries(
  MODULE_MANIFESTS.map((m) => [m.id, m]),
) as Record<ModuleId, ModuleDescriptor>;

export const SIBLING_KILL_SWITCHES = [
  'module.code_execution',
  'module.test_series',
  'module.discussions',
  'module.community',
  'module.payments',
] as const;

export function getModuleDescriptor(id: string): ModuleDescriptor | null {
  return (MODULE_BY_ID as Record<string, ModuleDescriptor>)[id] ?? null;
}

export function isModuleId(id: string): id is ModuleId {
  return id in MODULE_BY_ID;
}
