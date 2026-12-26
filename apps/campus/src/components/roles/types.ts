import type { Permission } from '@/api/types';

export type InstitutionalRole =
  | 'owner'
  | 'admin'
  | 'principal'
  | 'exam_controller'
  | 'hod'
  | 'placement_officer'
  | 'faculty'
  | 'evaluator'
  | 'invigilator'
  | 'auditor'
  | 'student';

export type W2Permission = Permission | 'audit.view';
export type ScopeType = 'department' | 'batch' | 'subject' | 'assignment';

export interface BuiltInRoleEntry {
  role: InstitutionalRole;
  label: string;
  description: string;
  orgWide: boolean;
  assignable: boolean;
  permissions: W2Permission[];
  memberCount: number;
  scopeCount: number;
}

export interface CustomRoleEntry {
  id: string;
  name: string;
  description: string | null;
  permissions: W2Permission[];
  effectivePermissions: W2Permission[];
  parentRoleId: string | null;
  parentRoleName: string | null;
  parentBaseRole: InstitutionalRole | null;
  depth: number;
  memberCount: number;
  scopeCount: number;
  createdAt: string;
}

export interface RoleCatalogResponse {
  builtIn: BuiltInRoleEntry[];
  custom: CustomRoleEntry[];
  assignablePermissions: W2Permission[];
  inheritableBaseRoles: InstitutionalRole[];
  studentRoleNote: string;
}

export interface RoleScopeEntry {
  id: string;
  userId: string;
  userName: string;
  userEmail: string | null;
  userRole: string | null;
  scopeType: ScopeType;
  scopeId: string;
  scopeName: string;
  grantedBy: string | null;
  grantedByName: string | null;
  createdAt: string;
}

export interface EvaluatorAssignmentEntry {
  id: string;
  userId: string;
  userName: string;
  userEmail: string | null;
  userRole: string | null;
  assignmentId: string;
  assignmentTitle: string;
  grantedBy: string | null;
  grantedByName: string | null;
  createdAt: string;
}

export interface PermissionAuditEntry {
  id: number;
  at: string;
  action: 'create' | 'update' | 'delete' | 'export';
  entity: string;
  entityLabel: string;
  entityId: string | null;
  summary: string | null;
  changes: Record<string, unknown> | null;
  actorId: string | null;
  actorName: string;
}

export interface PermissionAuditResponse {
  rows: PermissionAuditEntry[];
  next: number | null;
}

export const W2_ROLE_LABEL: Record<InstitutionalRole, string> = {
  owner: 'Owner',
  admin: 'Admin',
  principal: 'Principal',
  exam_controller: 'Exam controller',
  hod: 'Head of department',
  placement_officer: 'Placement officer',
  faculty: 'Faculty',
  evaluator: 'Evaluator',
  invigilator: 'Invigilator',
  auditor: 'Auditor',
  student: 'Student',
};

export const SCOPE_TYPE_LABEL: Record<ScopeType, string> = {
  department: 'Department',
  batch: 'Batch',
  subject: 'Subject',
  assignment: 'Assignment / Script',
};

export const PERMISSION_INFO: Array<{ id: W2Permission; label: string; hint: string }> = [
  { id: 'content.create', label: 'Write tests and questions', hint: "Create and edit the college's tests, questions, and coding problems." },
  { id: 'assessments.create', label: 'Assign tests and courses', hint: 'Assign tests and courses to batches with timing and rules.' },
  { id: 'assessments.grade', label: 'Mark answers', hint: 'Grade written and coding answers and leave feedback.' },
  { id: 'assessments.invigilate', label: 'Invigilate', hint: 'Monitor live tests, grant extra time, end attempts, and review incidents.' },
  { id: 'reports.view', label: 'See results and insights', hint: 'View results, analytics, and students at risk.' },
  { id: 'reports.export', label: 'Export reports', hint: 'Download CSV reports for results, placements, and progress.' },
  { id: 'records.view', label: 'See academic records', hint: 'View CGPA, backlogs, and school marks.' },
  { id: 'placements.manage', label: 'Run placement drives', hint: 'Create drives, shortlist, and select students.' },
  { id: 'community.moderate', label: 'Moderate community', hint: 'Handle reports, hide, and pin doubts and replies.' },
  { id: 'members.view', label: 'See people and batches', hint: 'View the member directory and batch rosters.' },
  { id: 'batches.manage', label: 'Manage batches', hint: 'Create units, batches, and sections; move students.' },
  { id: 'members.manage', label: 'Manage people and roles', hint: 'Manage rosters, roles, scopes, suspensions, and password resets.' },
  { id: 'audit.view', label: 'View audit logs', hint: 'Read-only access to role, permission, scope, and reset audit logs.' },
];

export const PERMISSION_LABEL_MAP = new Map<string, string>([
  ...PERMISSION_INFO.map((p): [string, string] => [p.id, p.label]),
  ['org.manage', 'College settings (owner only)'],
  ['org.billing', 'Billing (owner only)'],
]);

export function permissionLabel(permission: string): string {
  return PERMISSION_LABEL_MAP.get(permission) ?? permission;
}

export function roleLabel(role: string | null | undefined): string {
  if (!role) return 'Unknown';
  return W2_ROLE_LABEL[role as InstitutionalRole] ?? role.replace(/_/g, ' ');
}
