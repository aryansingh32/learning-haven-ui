export type SessionStatus = 'scheduled' | 'delayed' | 'active' | 'paused' | 'completed' | 'cancelled';
export type RoomType = 'hall' | 'computer_lab' | 'classroom' | 'viva_room';
export type RoomStatus = 'active' | 'maintenance' | 'archived';
export type WorkstationStatus = 'active' | 'maintenance' | 'offline';
export type AttendanceStatus = 'expected' | 'checked_in' | 'present' | 'absent' | 'late' | 'excused';
export type InterruptionKind =
  | 'delayed_start'
  | 'emergency_pause'
  | 'reschedule'
  | 'technical_issue'
  | 'network_outage'
  | 'reopen';
export type SeverityLevel = 'low' | 'medium' | 'high' | 'critical';

export interface OpsOptions {
  campuses: Array<{ id: string; name: string; code: string; status: string }>;
  assignments: Array<{
    id: string;
    title: string;
    status: string;
    batchId: string;
    batchName: string;
    opensAt: string;
    closesAt: string;
    durationSeconds: number | null;
    resultsReleasedAt: string | null;
  }>;
  batches: Array<{ id: string; name: string; status: string }>;
  staff: Array<{ userId: string; role: string; fullName: string | null; email: string }>;
}

export interface ExamCentre {
  id: string;
  campusId: string | null;
  campusName: string | null;
  name: string;
  code: string;
  address: string | null;
  status: 'active' | 'archived';
  archivedAt: string | null;
  roomCount: number;
  totalCapacity: number;
  totalWorkstations: number;
}

export interface ExamRoom {
  id: string;
  centreId: string;
  centreName: string;
  name: string;
  code: string;
  roomType: RoomType;
  seatingCapacity: number;
  workstationCount: number;
  status: RoomStatus;
  activeWorkstations: number;
  registeredWorkstations: number;
}

export interface ExamWorkstation {
  id: string;
  roomId: string;
  label: string;
  specs: Record<string, unknown>;
  status: WorkstationStatus;
  createdAt: string;
}

export interface ExamSession {
  id: string;
  assignmentId: string;
  assignmentTitle: string;
  batchId: string;
  batchName: string;
  roomId: string | null;
  roomName: string | null;
  roomCode: string | null;
  roomType: RoomType | null;
  roomCapacity: number | null;
  centreId: string | null;
  centreName: string | null;
  sessionLabel: string;
  startsAt: string;
  endsAt: string;
  labPractical: boolean;
  status: SessionStatus;
  delayMinutes: number;
  pauseReason: string | null;
  pausedAt: string | null;
  resumedAt: string | null;
  overdueFlaggedAt: string | null;
  seatedCount: number;
  invigilatorCount: number;
  openInterruptions: number;
}

export interface ConflictReport {
  hasConflicts: boolean;
  roomConflicts: Array<{
    sessionId: string;
    sessionLabel: string;
    assignmentTitle: string;
    roomName: string | null;
    startsAt: string;
    endsAt: string;
  }>;
  batchConflicts: Array<{
    sessionId: string;
    sessionLabel: string;
    assignmentId: string;
    assignmentTitle: string;
    batchName: string;
    startsAt: string;
    endsAt: string;
  }>;
  invigilatorConflicts: Array<{
    sessionId: string;
    sessionLabel: string;
    assignmentTitle: string;
    userId: string;
    fullName: string | null;
    email: string | null;
    startsAt: string;
    endsAt: string;
  }>;
}

export interface SeatAllocation {
  id: string;
  sessionId: string;
  userId: string;
  fullName: string | null;
  email: string;
  rollNumber: string | null;
  roomId: string | null;
  roomName: string | null;
  workstationId: string | null;
  workstationLabel: string | null;
  seatNumber: string;
}

export interface InvigilatorAllocation {
  id: string;
  sessionId: string;
  userId: string;
  fullName: string | null;
  email: string;
  role: string;
  roleLabel: string;
  createdAt: string;
}

export interface AttendanceRow {
  userId: string;
  fullName: string | null;
  email: string;
  rollNumber: string | null;
  attendanceId: string | null;
  sessionId: string | null;
  status: AttendanceStatus;
  checkedInAt: string | null;
  identityVerified: boolean;
  identityNote: string | null;
  startAuthorized: boolean;
  authorizedAt: string | null;
  lateReason: string | null;
  seatNumber: string | null;
  roomName: string | null;
  admitCardNumber: string | null;
  attemptStatus: string | null;
}

export interface AttendanceResponse {
  summary: {
    total: number;
    expected: number;
    checkedIn: number;
    present: number;
    late: number;
    absent: number;
    excused: number;
    identityVerified: number;
    startAuthorized: number;
  };
  rows: AttendanceRow[];
}

export interface AdmitCardRow {
  id: string;
  assignmentId: string;
  assignmentTitle: string;
  opensAt: string;
  closesAt: string;
  userId: string;
  fullName: string | null;
  email: string;
  rollNumber: string | null;
  cardNumber: string;
  verificationCode: string;
  roomLabel: string | null;
  seatNumber: string | null;
  issuedAt: string;
  revokedAt: string | null;
  orgName: string;
}

export interface InterruptionRow {
  id: string;
  assignmentId: string | null;
  assignmentTitle: string | null;
  sessionId: string | null;
  sessionLabel: string | null;
  kind: InterruptionKind;
  severity: SeverityLevel;
  reason: string;
  startedAt: string;
  resolvedAt: string | null;
  resolutionNote: string | null;
  actorId: string | null;
  actorName: string | null;
  createdAt: string;
}

export interface ReopeningRow {
  id: string;
  assignmentId: string;
  assignmentTitle: string;
  attemptId: string;
  userId: string;
  studentName: string | null;
  studentEmail: string;
  reason: string;
  extraMinutes: number;
  reopenedUntil: string | null;
  authorizedByName: string | null;
  createdAt: string;
}

export interface AccommodationV2 {
  id: string;
  assignmentId: string;
  userId: string;
  fullName: string | null;
  email: string;
  rollNumber: string | null;
  extraPercent: number;
  extraMinutesFixed: number;
  separateAttemptAllowed: boolean;
  note: string | null;
  altArrangementNote: string | null;
  updatedAt: string;
}

export interface CentreReportRow {
  centreId: string;
  centreName: string;
  centreCode: string;
  status: string;
  roomCount: number;
  totalCapacity: number;
  sessionCount: number;
  seatedCount: number;
  presentCount: number;
  absentCount: number;
  lateCount: number;
  incidentCount: number;
  openIncidentCount: number;
}

export interface ControllerOverview {
  sessions: {
    scheduled: number;
    delayed: number;
    active: number;
    paused: number;
    completed: number;
    cancelled: number;
    overdue: number;
  };
  assignments: {
    draft: number;
    published: number;
    resultsReleased: number;
    resultsPendingRelease: number;
  };
  attendance: {
    expected: number;
    checkedIn: number;
    present: number;
    absent: number;
    late: number;
    excused: number;
    identityVerified: number;
    startAuthorized: number;
  };
  invigilators: {
    uniqueInvigilators: number;
    totalSlots: number;
    activeInvigilators: number;
  };
  interruptions: {
    openTotal: number;
    openTechIssues: number;
    totalInterruptions: number;
    reopeningsCount: number;
  };
  incidents: {
    totalReviews: number;
    malpracticeCount: number;
    warningsCount: number;
  };
  attempts: {
    inProgress: number;
    completed: number;
    pendingEvaluations: number;
  };
  liveSessions: Array<{
    id: string;
    assignmentId: string;
    assignmentTitle: string;
    sessionLabel: string;
    status: SessionStatus;
    startsAt: string;
    endsAt: string;
    delayMinutes: number;
    pauseReason: string | null;
    overdueFlaggedAt: string | null;
    roomName: string | null;
    centreName: string | null;
    seatedCount: number;
    invigilatorCount: number;
    presentCount: number;
    openInterruptions: number;
  }>;
  openInterruptions: Array<{
    id: string;
    kind: InterruptionKind;
    severity: SeverityLevel;
    reason: string;
    sessionLabel: string | null;
    assignmentTitle: string | null;
    startedAt: string;
    actorName: string | null;
  }>;
  auditHistory: Array<{
    id: string;
    action: string;
    entity: string;
    summary: string | null;
    actorName: string | null;
    createdAt: string;
  }>;
}
