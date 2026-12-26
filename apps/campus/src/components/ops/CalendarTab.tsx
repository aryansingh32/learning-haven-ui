import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarPlus, Clock, RefreshCw, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { api, del, post } from '@/api/client';
import { EmptyState, ErrorNote, formatDateTime, toLocalInput } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { FieldError, OpsSkeleton, SessionStatusBadge } from './OpsPrimitives';
import type { ExamRoom, ExamSession, OpsOptions, SessionStatus } from './types';

const STATUS_OPTIONS: Array<{ value: '' | SessionStatus; label: string }> = [
  { value: '', label: 'All statuses' },
  { value: 'scheduled', label: 'Scheduled' },
  { value: 'delayed', label: 'Delayed' },
  { value: 'active', label: 'Active' },
  { value: 'paused', label: 'Paused' },
  { value: 'completed', label: 'Completed' },
  { value: 'cancelled', label: 'Cancelled' },
];

export function CalendarTab({
  orgId,
  options,
  rooms,
  canWrite,
}: {
  orgId: string;
  options: OpsOptions;
  rooms: ExamRoom[];
  canWrite: boolean;
}) {
  const qc = useQueryClient();
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [roomFilter, setRoomFilter] = useState<string>('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [open, setOpen] = useState(false);

  const defaultStart = new Date(Date.now() + 60 * 60 * 1000);
  const defaultEnd = new Date(defaultStart.getTime() + 2 * 60 * 60 * 1000);
  const [assignmentId, setAssignmentId] = useState('');
  const [roomId, setRoomId] = useState('');
  const [sessionLabel, setSessionLabel] = useState('');
  const [startsAt, setStartsAt] = useState(toLocalInput(defaultStart));
  const [endsAt, setEndsAt] = useState(toLocalInput(defaultEnd));
  const [labPractical, setLabPractical] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const params = new URLSearchParams();
  if (statusFilter) params.set('status', statusFilter);
  if (roomFilter) params.set('roomId', roomFilter);
  if (fromDate) params.set('from', new Date(fromDate).toISOString());
  if (toDate) params.set('to', new Date(toDate).toISOString());

  const sessionsQuery = useQuery({
    queryKey: ['ops-calendar', orgId, statusFilter, roomFilter, fromDate, toDate],
    queryFn: () => api<ExamSession[]>(`/orgs/${orgId}/ops/calendar${params.toString() ? `?${params}` : ''}`),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      post<ExamSession>(`/orgs/${orgId}/ops/sessions`, {
        assignmentId,
        roomId: roomId || null,
        sessionLabel: sessionLabel.trim(),
        startsAt: new Date(startsAt).toISOString(),
        endsAt: new Date(endsAt).toISOString(),
        labPractical,
      }),
    onSuccess: () => {
      toast.success('Exam session scheduled.');
      setOpen(false);
      setSessionLabel('');
      setFormError(null);
      void qc.invalidateQueries({ queryKey: ['ops-calendar', orgId] });
      void qc.invalidateQueries({ queryKey: ['ops-overview', orgId] });
    },
    onError: (err) => setFormError(err instanceof Error ? err.message : 'Unable to schedule session.'),
  });

  const tickMutation = useMutation({
    mutationFn: () =>
      post<{ activatedCount: number; overdueFlaggedCount: number }>(`/orgs/${orgId}/ops/scheduler/tick`, {}),
    onSuccess: (res) => {
      toast.success(`Scheduler tick complete: ${res.activatedCount} activated, ${res.overdueFlaggedCount} flagged overdue.`);
      void qc.invalidateQueries({ queryKey: ['ops-calendar', orgId] });
      void qc.invalidateQueries({ queryKey: ['ops-overview', orgId] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Scheduler tick failed.'),
  });

  const deleteMutation = useMutation({
    mutationFn: (sessionId: string) => del(`/orgs/${orgId}/ops/sessions/${sessionId}`),
    onSuccess: () => {
      toast.success('Session deleted.');
      void qc.invalidateQueries({ queryKey: ['ops-calendar', orgId] });
      void qc.invalidateQueries({ queryKey: ['ops-overview', orgId] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Delete failed.'),
  });

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!assignmentId) return setFormError('Select an exam assignment.');
    if (!sessionLabel.trim()) return setFormError('Enter a session label.');
    if (new Date(endsAt) <= new Date(startsAt)) return setFormError('End time must be after start time.');
    setFormError(null);
    createMutation.mutate();
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-lg border bg-card p-4 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between">
        <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1">
            <Label htmlFor="ops-cal-status">Status</Label>
            <select
              id="ops-cal-status"
              aria-label="Filter sessions by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="flex min-h-11 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            >
              {STATUS_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="ops-cal-room">Room / Lab</Label>
            <select
              id="ops-cal-room"
              aria-label="Filter sessions by room"
              value={roomFilter}
              onChange={(e) => setRoomFilter(e.target.value)}
              className="flex min-h-11 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            >
              <option value="">All rooms</option>
              {rooms.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.centreName} — {r.name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="ops-cal-from">From</Label>
            <Input id="ops-cal-from" type="datetime-local" className="min-h-11" value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="ops-cal-to">To</Label>
            <Input id="ops-cal-to" type="datetime-local" className="min-h-11" value={toDate} onChange={(e) => setToDate(e.target.value)} />
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {canWrite && (
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={() => tickMutation.mutate()}
              disabled={tickMutation.isPending}
              aria-label="Run exam scheduler tick"
            >
              <RefreshCw className={`mr-2 h-4 w-4 ${tickMutation.isPending ? 'animate-spin' : ''}`} />
              Run Tick
            </Button>
          )}
          {canWrite && (
            <Dialog open={open} onOpenChange={setOpen}>
              <DialogTrigger asChild>
                <Button type="button" className="min-h-11">
                  <CalendarPlus className="mr-2 h-4 w-4" />
                  Schedule Session
                </Button>
              </DialogTrigger>
              <DialogContent className="sm:max-w-lg">
                <DialogHeader>
                  <DialogTitle>Schedule Exam Session</DialogTitle>
                  <DialogDescription>
                    Create a timetable slot with automatic room, batch, and invigilator conflict detection.
                  </DialogDescription>
                </DialogHeader>
                <form onSubmit={onSubmit} className="space-y-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="ops-new-assignment">Assignment</Label>
                    <select
                      id="ops-new-assignment"
                      value={assignmentId}
                      onChange={(e) => setAssignmentId(e.target.value)}
                      aria-invalid={Boolean(formError && !assignmentId)}
                      aria-describedby={formError ? 'ops-session-error' : undefined}
                      className="flex min-h-11 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    >
                      <option value="">Choose assignment…</option>
                      {options.assignments.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.title} ({a.batchName})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="ops-new-label">Session Label</Label>
                    <Input
                      id="ops-new-label"
                      className="min-h-11"
                      placeholder="e.g. Morning Slot A — Lab 101"
                      value={sessionLabel}
                      onChange={(e) => setSessionLabel(e.target.value)}
                      aria-invalid={Boolean(formError && !sessionLabel.trim())}
                      aria-describedby={formError ? 'ops-session-error' : undefined}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="ops-new-room">Room / Lab (optional)</Label>
                    <select
                      id="ops-new-room"
                      value={roomId}
                      onChange={(e) => setRoomId(e.target.value)}
                      className="flex min-h-11 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    >
                      <option value="">Online / unassigned</option>
                      {rooms
                        .filter((r) => r.status !== 'archived')
                        .map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.centreName} — {r.name} (cap {r.seatingCapacity})
                          </option>
                        ))}
                    </select>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="ops-new-start">Starts At</Label>
                      <Input id="ops-new-start" type="datetime-local" className="min-h-11" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="ops-new-end">Ends At</Label>
                      <Input id="ops-new-end" type="datetime-local" className="min-h-11" value={endsAt} onChange={(e) => setEndsAt(e.target.value)} />
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Checkbox id="ops-new-lab" checked={labPractical} onCheckedChange={(c) => setLabPractical(Boolean(c))} />
                    <Label htmlFor="ops-new-lab" className="font-normal">
                      Lab practical session (prioritize workstation assignment)
                    </Label>
                  </div>
                  <FieldError id="ops-session-error" error={formError} />
                  <DialogFooter>
                    <Button type="button" variant="outline" className="min-h-11" onClick={() => setOpen(false)}>
                      Cancel
                    </Button>
                    <Button type="submit" className="min-h-11" disabled={createMutation.isPending}>
                      {createMutation.isPending ? 'Scheduling…' : 'Create Session'}
                    </Button>
                  </DialogFooter>
                </form>
              </DialogContent>
            </Dialog>
          )}
        </div>
      </div>

      {sessionsQuery.isLoading ? (
        <OpsSkeleton />
      ) : sessionsQuery.error ? (
        <ErrorNote error={sessionsQuery.error} onRetry={() => void sessionsQuery.refetch()} retrying={sessionsQuery.isFetching} />
      ) : !sessionsQuery.data?.length ? (
        <EmptyState title="No exam sessions scheduled">
          Schedule your first session or use the bulk scheduler to build a conflict-free timetable.
        </EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <table className="w-full min-w-[780px] text-sm">
            <thead className="border-b bg-muted/40 text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Session / Exam</th>
                <th className="px-4 py-3">Window</th>
                <th className="px-4 py-3">Venue</th>
                <th className="px-4 py-3 text-right">Seated</th>
                <th className="px-4 py-3 text-right">Invigilators</th>
                <th className="px-4 py-3">Status</th>
                {canWrite && <th className="px-4 py-3 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y">
              {sessionsQuery.data.map((s) => (
                <tr key={s.id} className="hover:bg-muted/20">
                  <td className="px-4 py-3">
                    <div className="font-medium">{s.sessionLabel}</div>
                    <div className="text-xs text-muted-foreground">
                      {s.assignmentTitle} · {s.batchName}
                    </div>
                  </td>
                  <td className="px-4 py-3 tabular-nums">
                    <div className="flex items-center gap-1.5 text-xs">
                      <Clock className="h-3.5 w-3.5 text-muted-foreground" />
                      <span>{formatDateTime(s.startsAt)}</span>
                    </div>
                    <div className="pl-5 text-xs text-muted-foreground">to {formatDateTime(s.endsAt)}</div>
                    {s.delayMinutes > 0 && (
                      <div className="pl-5 text-xs font-medium text-warning">+{s.delayMinutes}m delay</div>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    {s.roomName ? (
                      <>
                        <div className="font-medium">{s.roomName}</div>
                        <div className="text-xs text-muted-foreground">
                          {s.centreName} {s.labPractical ? '· Lab Practical' : ''}
                        </div>
                      </>
                    ) : (
                      <span className="text-xs text-muted-foreground">Online / Unassigned</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {s.seatedCount}
                    {s.roomCapacity ? <span className="text-muted-foreground"> / {s.roomCapacity}</span> : null}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">{s.invigilatorCount}</td>
                  <td className="px-4 py-3">
                    <SessionStatusBadge status={s.status} overdue={Boolean(s.overdueFlaggedAt)} />
                  </td>
                  {canWrite && (
                    <td className="px-4 py-3 text-right">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-11 w-11 text-destructive"
                        aria-label={`Delete session ${s.sessionLabel}`}
                        onClick={() => deleteMutation.mutate(s.id)}
                        disabled={deleteMutation.isPending}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
