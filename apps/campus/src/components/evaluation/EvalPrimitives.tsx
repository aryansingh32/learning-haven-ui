import { Badge } from '@/components/ui/badge';
import { Lock, ShieldCheck } from 'lucide-react';
import type { EvalAssignmentOption } from './types';

export const SELECT_CLS =
  'min-h-11 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50';

export function EvaluationSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading evaluation console">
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

export function SlaBadge({ status }: { status: 'overdue' | 'at_risk' | 'on_track' }) {
  if (status === 'overdue') return <Badge variant="destructive">Overdue</Badge>;
  if (status === 'at_risk') return <Badge variant="warning">At risk</Badge>;
  return <Badge variant="success">On track</Badge>;
}

export function ScoreStatusBadge({ status }: { status: string }) {
  switch (status) {
    case 'locked':
      return <Badge variant="destructive">Locked</Badge>;
    case 'approved':
    case 'reconciled':
      return <Badge variant="success">{status === 'reconciled' ? 'Reconciled' : 'Approved'}</Badge>;
    case 'moderated':
      return <Badge variant="warning">Moderated</Badge>;
    case 'submitted':
      return <Badge variant="default">Submitted</Badge>;
    case 'in_progress':
      return <Badge variant="secondary">In progress</Badge>;
    default:
      return <Badge variant="outline">{status.replace(/_/g, ' ')}</Badge>;
  }
}

export function AssignmentPicker({
  id,
  assignments,
  value,
  onChange,
  includeAll = false,
}: {
  id: string;
  assignments: EvalAssignmentOption[];
  value: string;
  onChange: (next: string) => void;
  includeAll?: boolean;
}) {
  const selected = assignments.find((a) => a.id === value);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="min-w-[220px] flex-1">
        <select
          id={id}
          aria-label="Select assignment"
          className={SELECT_CLS}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        >
          {includeAll && <option value="">All assignments</option>}
          {!includeAll && assignments.length === 0 && <option value="">No assignments yet</option>}
          {assignments.map((a) => (
            <option key={a.id} value={a.id}>
              {a.title}
              {a.gradeLocked ? ' [Locked]' : ''}
              {a.enforceBlind ? ' [Blind]' : ''}
            </option>
          ))}
        </select>
      </div>
      {selected?.enforceBlind && (
        <Badge variant="warning" className="gap-1">
          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
          Blind enforced
        </Badge>
      )}
      {selected?.gradeLocked && (
        <Badge variant="destructive" className="gap-1">
          <Lock className="h-3.5 w-3.5" aria-hidden="true" />
          Grades locked
        </Badge>
      )}
    </div>
  );
}
