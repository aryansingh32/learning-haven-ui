import { Badge } from '@/components/ui/badge';
import type { GradeBand, PublicationState, QuestionObjectionRow, ReevaluationRow, ResultRecordRow, SemesterSummaryRow } from './types';

export const CBCS_10_BANDS: GradeBand[] = [
  { grade: 'O', minPercent: 90, maxPercent: 100, gradePoint: 10, pass: true },
  { grade: 'A+', minPercent: 80, maxPercent: 89.99, gradePoint: 9, pass: true },
  { grade: 'A', minPercent: 70, maxPercent: 79.99, gradePoint: 8, pass: true },
  { grade: 'B+', minPercent: 60, maxPercent: 69.99, gradePoint: 7, pass: true },
  { grade: 'B', minPercent: 50, maxPercent: 59.99, gradePoint: 6, pass: true },
  { grade: 'C', minPercent: 40, maxPercent: 49.99, gradePoint: 5, pass: true },
  { grade: 'F', minPercent: 0, maxPercent: 39.99, gradePoint: 0, pass: false },
];

export const GPA_4_BANDS: GradeBand[] = [
  { grade: 'A', minPercent: 90, maxPercent: 100, gradePoint: 4, pass: true },
  { grade: 'B', minPercent: 80, maxPercent: 89.99, gradePoint: 3, pass: true },
  { grade: 'C', minPercent: 70, maxPercent: 79.99, gradePoint: 2, pass: true },
  { grade: 'D', minPercent: 60, maxPercent: 69.99, gradePoint: 1, pass: true },
  { grade: 'F', minPercent: 0, maxPercent: 59.99, gradePoint: 0, pass: false },
];

export function ResultStatusBadge({ row }: { row: Pick<ResultRecordRow, 'withheld' | 'isAbsent' | 'passed'> }) {
  if (row.withheld) return <Badge variant="warning">Withheld</Badge>;
  if (row.isAbsent) return <Badge variant="outline">Absent</Badge>;
  if (row.passed) return <Badge variant="success">Pass</Badge>;
  return <Badge variant="destructive">Backlog</Badge>;
}

export function SemesterStatusBadge({ status }: { status: SemesterSummaryRow['status'] }) {
  if (status === 'pass') return <Badge variant="success">Pass</Badge>;
  if (status === 'backlog') return <Badge variant="destructive">Backlog</Badge>;
  if (status === 'withheld') return <Badge variant="warning">Withheld</Badge>;
  return <Badge variant="outline">Pending</Badge>;
}

export function PublicationBadge({ status }: { status: PublicationState['status'] | undefined }) {
  if (status === 'published') return <Badge variant="success">Published</Badge>;
  if (status === 'scheduled') return <Badge variant="default">Scheduled</Badge>;
  if (status === 'revoked') return <Badge variant="destructive">Revoked</Badge>;
  return <Badge variant="secondary">Draft</Badge>;
}

export function ObjectionStatusBadge({ status }: { status: QuestionObjectionRow['status'] }) {
  if (status === 'accepted' || status === 'resolved') return <Badge variant="success">{status === 'accepted' ? 'Accepted' : 'Resolved'}</Badge>;
  if (status === 'rejected') return <Badge variant="destructive">Rejected</Badge>;
  if (status === 'under_review') return <Badge variant="warning">Under review</Badge>;
  return <Badge variant="outline">Submitted</Badge>;
}

export function ReevalStatusBadge({ status }: { status: ReevaluationRow['status'] }) {
  if (status === 'completed') return <Badge variant="success">Completed</Badge>;
  if (status === 'rejected') return <Badge variant="destructive">Rejected</Badge>;
  if (status === 'assigned') return <Badge variant="warning">Assigned</Badge>;
  return <Badge variant="outline">Requested</Badge>;
}

export const AMENDMENT_ACTION_LABEL: Record<string, string> = {
  correct_key: 'Correct Key',
  withdraw_full_marks: 'Withdraw (Full Marks)',
  withdraw_drop_total: 'Withdraw (Drop from Total)',
  bonus_marks: 'Bonus Marks',
};

export function ResultsSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading results data">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-24 animate-pulse rounded-lg border bg-muted/40" />
        ))}
      </div>
      <div className="space-y-2 rounded-lg border bg-card p-4">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="h-10 animate-pulse rounded bg-muted/50" />
        ))}
      </div>
    </div>
  );
}
