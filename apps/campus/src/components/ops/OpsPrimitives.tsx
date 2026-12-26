import type { ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import type {
  AttendanceStatus,
  InterruptionKind,
  RoomType,
  SessionStatus,
  SeverityLevel,
  WorkstationStatus,
} from './types';

export const SESSION_STATUS_META: Record<
  SessionStatus,
  { label: string; variant: 'default' | 'secondary' | 'destructive' | 'success' | 'warning' | 'outline' }
> = {
  scheduled: { label: 'Scheduled', variant: 'outline' },
  delayed: { label: 'Delayed', variant: 'warning' },
  active: { label: 'Active', variant: 'success' },
  paused: { label: 'Paused', variant: 'destructive' },
  completed: { label: 'Completed', variant: 'secondary' },
  cancelled: { label: 'Cancelled', variant: 'outline' },
};

export const ATTENDANCE_STATUS_META: Record<
  AttendanceStatus,
  { label: string; variant: 'default' | 'secondary' | 'destructive' | 'success' | 'warning' | 'outline' }
> = {
  expected: { label: 'Expected', variant: 'outline' },
  checked_in: { label: 'Checked in', variant: 'default' },
  present: { label: 'Present', variant: 'success' },
  late: { label: 'Late', variant: 'warning' },
  absent: { label: 'Absent', variant: 'destructive' },
  excused: { label: 'Excused', variant: 'secondary' },
};

export const SEVERITY_META: Record<
  SeverityLevel,
  { label: string; variant: 'default' | 'secondary' | 'destructive' | 'success' | 'warning' | 'outline' }
> = {
  low: { label: 'Low', variant: 'secondary' },
  medium: { label: 'Medium', variant: 'outline' },
  high: { label: 'High', variant: 'warning' },
  critical: { label: 'Critical', variant: 'destructive' },
};

export const INTERRUPTION_KIND_LABEL: Record<InterruptionKind, string> = {
  delayed_start: 'Delayed Start',
  emergency_pause: 'Emergency Pause',
  reschedule: 'Reschedule',
  technical_issue: 'Technical Issue',
  network_outage: 'Network Outage',
  reopen: 'Attempt Reopen',
};

export const ROOM_TYPE_LABEL: Record<RoomType, string> = {
  hall: 'Exam Hall',
  computer_lab: 'Computer Lab',
  classroom: 'Classroom',
  viva_room: 'Viva Room',
};

export const WORKSTATION_STATUS_VARIANT: Record<WorkstationStatus, 'success' | 'warning' | 'destructive'> = {
  active: 'success',
  maintenance: 'warning',
  offline: 'destructive',
};

export function SessionStatusBadge({ status, overdue }: { status: SessionStatus; overdue?: boolean }) {
  const meta = SESSION_STATUS_META[status];
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <Badge variant={meta.variant}>{meta.label}</Badge>
      {overdue && (status === 'active' || status === 'paused') && <Badge variant="destructive">Overdue</Badge>}
    </span>
  );
}

export function AttendanceStatusBadge({ status }: { status: AttendanceStatus }) {
  const meta = ATTENDANCE_STATUS_META[status];
  return <Badge variant={meta.variant}>{meta.label}</Badge>;
}

export function SeverityBadge({ severity }: { severity: SeverityLevel }) {
  const meta = SEVERITY_META[severity];
  return <Badge variant={meta.variant}>{meta.label}</Badge>;
}

export function OpsSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading exam operations data">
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

export function FieldError({ id, error }: { id: string; error?: string | null }) {
  if (!error) return null;
  return (
    <p id={id} className="text-xs font-medium text-destructive" role="alert">
      {error}
    </p>
  );
}

export function KpiCard({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  tone?: 'default' | 'warning' | 'danger' | 'success';
}) {
  const accent =
    tone === 'danger'
      ? 'text-destructive'
      : tone === 'warning'
        ? 'text-warning'
        : tone === 'success'
          ? 'text-success'
          : 'text-foreground';
  return (
    <div className="rounded-lg border bg-card p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className={`mt-1 text-2xl font-semibold tabular-nums ${accent}`}>{value}</p>
      {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}
