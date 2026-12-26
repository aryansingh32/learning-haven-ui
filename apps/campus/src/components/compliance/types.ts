export interface HistoryItem {
  id: string;
  actorId: string | null;
  action: string;
  severity?: string;
  subject: string | null;
  summary: string;
  metadata: Record<string, unknown> | null;
  timestamp: string;
}

export interface ConsentRow {
  id: string;
  userId: string;
  userName: string | null;
  userEmail: string | null;
  attemptId: string | null;
  consentType: string;
  policyVersion: string;
  granted: boolean;
  disclosureSnapshot: string;
  ipAddress: string | null;
  createdAt: string;
}

export interface EvidenceAccessRow {
  id: string;
  actorId: string | null;
  actorName: string | null;
  targetType: string;
  targetId: string;
  subjectUserId: string | null;
  subjectName: string | null;
  action: string;
  reason: string;
  ipAddress: string | null;
  createdAt: string;
}

export interface DataRequestRow {
  id: string;
  userId: string;
  userName: string | null;
  userEmail: string | null;
  kind: 'export' | 'erasure' | 'rectification';
  scope: Record<string, unknown>;
  status: 'requested' | 'approved' | 'processing' | 'completed' | 'rejected';
  hasExport: boolean;
  exportPayload: Record<string, unknown> | null;
  reason: string;
  handledBy: string | null;
  createdAt: string;
  completedAt: string | null;
}

export interface AccessibilityExceptionRow {
  id: string;
  userId: string;
  userName: string | null;
  userEmail: string | null;
  assignmentId: string | null;
  assignmentTitle: string | null;
  exceptionType: string;
  justification: string;
  validFrom: string;
  validUntil: string | null;
  approvedBy: string | null;
  createdAt: string;
}

export interface PrivacyIncidentRow {
  id: string;
  title: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  affectedCount: number;
  summary: string;
  containmentNote: string;
  status: 'open' | 'investigating' | 'notified' | 'closed';
  reportedBy: string | null;
  reporterName: string | null;
  createdAt: string;
  updatedAt: string;
  closedAt: string | null;
}

export interface PrivacyAuditResponse {
  generatedAt: string;
  retention: {
    retentionDays: number;
    legalHold: boolean;
    totalSnapshots: number;
    snapshotsPastRetention: number;
    purgeGatedByFlag: boolean;
  };
  consents: {
    totalRecords: number;
    uniqueUsers: number;
    activeStudents: number;
    coveragePercent: number;
    grantedCount: number;
    latestAt: string | null;
  };
  dataRequests: {
    open_count: number;
    completed_count: number;
    pending_erasures: number;
    pending_exports: number;
  };
  evidenceAccess: {
    views_30d: number;
    total_views: number;
  };
  privacyIncidents: {
    open_count: number;
    high_open_count: number;
    total_count: number;
  };
  activeAccessibilityExceptions: number;
  checklist: Array<{ id: string; label: string; status: 'met' | 'attention' }>;
}
