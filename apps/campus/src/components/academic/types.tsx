import type { ReactNode } from 'react';
import { Label } from '@/components/ui/label';

export const NONE_VALUE = '__none__';

export interface AcademicInfo {
  establishedYear?: number | null;
  institutionType?: string | null;
  website?: string | null;
  principalName?: string | null;
  gradingSystem?: string | null;
  maxCreditsPerSemester?: number | null;
  description?: string | null;
}

export interface InstitutionProfile {
  id: string;
  slug: string;
  name: string;
  logoUrl: string | null;
  brandColor: string | null;
  address: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  accreditationCode: string | null;
  affiliation: string | null;
  academicInfo: AcademicInfo;
  seatLimit: number | null;
  status: string;
  activeStudents: number;
  activeCampuses: number;
}

export interface CampusItem {
  id: string;
  name: string;
  code: string;
  address: string | null;
  status: 'active' | 'archived';
  archivedAt: string | null;
  departmentCount: number;
  batchCount: number;
}

export interface AcademicDept {
  id: string;
  name: string;
  code: string;
  kind: 'school' | 'department' | 'branch';
  parentId: string | null;
  campusId: string | null;
  campusName: string | null;
  deanUserId: string | null;
  deanName: string | null;
  headUserId: string | null;
  headName: string | null;
  status: 'active' | 'archived';
  archivedAt: string | null;
  students: number;
  batches: number;
  programs: number;
}

export interface AcademicYearItem {
  id: string;
  name: string;
  startsOn: string;
  endsOn: string;
  isCurrent: boolean;
  status: 'active' | 'archived';
  archivedAt: string | null;
  semesterCount: number;
  batchCount: number;
  historyCount: number;
}

export interface SemesterItem {
  id: string;
  academicYearId: string;
  academicYearName: string;
  academicYearStatus: 'active' | 'archived';
  number: number;
  label: string;
  startsOn: string;
  endsOn: string;
  status: 'active' | 'archived';
  archivedAt: string | null;
}

export interface ProgramItem {
  id: string;
  departmentId: string | null;
  departmentName: string | null;
  code: string;
  name: string;
  durationYears: number;
  totalSemesters: number;
  status: 'active' | 'archived';
  archivedAt: string | null;
  batchCount: number;
}

export interface SubjectItem {
  id: string;
  departmentId: string | null;
  departmentName: string | null;
  code: string;
  name: string;
  credits: number;
  subjectType: 'theory' | 'lab' | 'project' | 'elective';
  status: 'active' | 'archived';
  archivedAt: string | null;
}

export interface SubjectSemesterItem {
  id: string;
  programId: string;
  programName: string;
  programCode: string;
  semesterNumber: number;
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  credits: number;
  subjectType: 'theory' | 'lab' | 'project' | 'elective';
}

export interface AcademicBatchItem {
  id: string;
  name: string;
  academicYear: string | null;
  academicYearId: string | null;
  academicYearName: string | null;
  programId: string | null;
  programName: string | null;
  programTotalSemesters: number | null;
  currentSemester: number | null;
  campusId: string | null;
  campusName: string | null;
  departmentId: string | null;
  departmentName: string | null;
  graduationYear: number | null;
  status: 'active' | 'archived';
  archivedAt: string | null;
  studentCount: number;
  sections: Array<{ id: string; name: string; students: number }>;
}

export interface BatchMemberItem {
  userId: string;
  rollNumber: string | null;
  registrationNumber: string | null;
  sectionId: string | null;
  sectionName: string | null;
  status: string;
  fullName: string | null;
  email: string;
}

export interface AcademicHistoryItem {
  id: string;
  userId: string;
  studentName: string | null;
  academicYearId: string | null;
  academicYearName: string | null;
  semesterId: string | null;
  semesterLabel: string | null;
  batchId: string | null;
  batchName: string | null;
  sectionId: string | null;
  sectionName: string | null;
  fromSemester: number | null;
  toSemester: number | null;
  action: 'enrolled' | 'promoted' | 'retained' | 'graduated' | 'archived';
  actorId: string | null;
  actorName: string | null;
  note: string | null;
  createdAt: string;
}

export interface ClassGroupItem {
  id: string;
  name: string;
  subjectId: string | null;
  subjectName: string | null;
  subjectCode: string | null;
  semesterId: string | null;
  semesterLabel: string | null;
  batchId: string | null;
  batchName: string | null;
  status: 'active' | 'archived';
  archivedAt: string | null;
  studentCount: number;
}

export interface ClassGroupMemberItem {
  userId: string;
  rollNumber: string | null;
  registrationNumber: string | null;
  addedAt: string;
  fullName: string | null;
  email: string;
}

export interface AcademicMemberItem {
  userId: string;
  role: string;
  status: 'invited' | 'active' | 'suspended';
  rollNumber: string | null;
  registrationNumber: string | null;
  designation: string | null;
  departmentId: string | null;
  departmentName: string | null;
  batches: string[];
  fullName: string | null;
  email: string;
}

export interface RosterItem {
  id: string;
  email: string;
  fullName: string | null;
  role: string;
  rollNumber: string | null;
  registrationNumber: string | null;
  designation: string | null;
  status: 'pending' | 'claimed' | 'revoked';
  department: string | null;
  batch: string | null;
  sectionName: string | null;
  createdAt: string;
  claimedAt: string | null;
}

export interface FacultyAssignmentItem {
  id: string;
  batchId: string;
  batchName: string;
  userId: string;
  facultyName: string | null;
  facultyEmail: string | null;
  facultyRole: string;
  designation: string | null;
  subjectId: string | null;
  subjectCode: string | null;
  subjectName: string | null;
  semesterId: string | null;
  semesterLabel: string | null;
  roleLabel: string | null;
  addedAt: string;
}

export function SkeletonList({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading content">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="h-16 animate-pulse rounded-lg border bg-card/60" />
      ))}
    </div>
  );
}

export function FormField({
  id,
  label,
  error,
  hint,
  children,
}: {
  id: string;
  label: string;
  error?: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint && !error && (
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="text-xs font-medium text-destructive" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export const describedBy = (id: string, error?: string, hint?: string) =>
  error ? `${id}-error` : hint ? `${id}-hint` : undefined;
