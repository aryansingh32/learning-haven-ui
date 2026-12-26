import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertOctagon, CheckCircle2, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';
import { api, patch, post } from '@/api/client';
import { EmptyState, ErrorNote, formatDateTime } from '@/components/common';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { FieldError, INTERRUPTION_KIND_LABEL, OpsSkeleton, SeverityBadge } from './OpsPrimitives';
import type { ExamSession, InterruptionKind, InterruptionRow, OpsOptions, ReopeningRow, SeverityLevel } from './types';

export function InterruptionsReopenTab({
  orgId,
  options,
  sessions,
  canWrite,
}: {
  orgId: string;
  options: OpsOptions;
  sessions: ExamSession[];
  canWrite: boolean;
}) {
  const qc = useQueryClient();
  const [kind, setKind] = useState<InterruptionKind>('technical_issue');
  const [severity, setSeverity] = useState<SeverityLevel>('high');
  const [sessionId, setSessionId] = useState('');
  const [assignmentId, setAssignmentId] = useState('');
  const [reason, setReason] = useState('');
  const [logErr, setLogErr] = useState<string | null>(null);

  const [attemptId, setAttemptId] = useState('');
  const [extraMinutes, setExtraMinutes] = useState('15');
  const [reopenReason, setReopenReason] = useState('');
  const [reopenErr, setReopenErr] = useState<string | null>(null);

  const intQuery = useQuery({
    queryKey: ['ops-interruptions', orgId],
    queryFn: () => api<InterruptionRow[]>(`/orgs/${orgId}/ops/interruptions`),
  });

  const reopenQuery = useQuery({
    queryKey: ['ops-reopenings', orgId],
    queryFn: () => api<ReopeningRow[]>(`/orgs/${orgId}/ops/reopenings`),
  });

  const invalidateAll = () => {
    void qc.invalidateQueries({ queryKey: ['ops-interruptions', orgId] });
    void qc.invalidateQueries({ queryKey: ['ops-reopenings', orgId] });
    void qc.invalidateQueries({ queryKey: ['ops-overview', orgId] });
    void qc.invalidateQueries({ queryKey: ['ops-calendar', orgId] });
  };

  const logMutation = useMutation({
    mutationFn: () =>
      post(`/orgs/${orgId}/ops/interruptions`, {
        kind,
        severity,
        sessionId: sessionId || null,
        assignmentId: assignmentId || null,
        reason: reason.trim(),
      }),
    onSuccess: () => {
      toast.success('Interruption logged.');
      setReason('');
      setLogErr(null);
      invalidateAll();
    },
    onError: (e) => setLogErr(e instanceof Error ? e.message : 'Could not log interruption.'),
  });

  const resolveMutation = useMutation({
    mutationFn: (id: string) =>
      patch(`/orgs/${orgId}/ops/interruptions/${id}`, {
        resolve: true,
        resolutionNote: 'Resolved from Exam Operations console',
      }),
    onSuccess: () => {
      toast.success('Interruption resolved.');
      invalidateAll();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Resolve failed.'),
  });

  const reopenMutation = useMutation({
    mutationFn: () =>
      post(`/orgs/${orgId}/ops/attempts/${attemptId.trim()}/reopen`, {
        reason: reopenReason.trim(),
        extraMinutes: Number(extraMinutes) || 0,
      }),
    onSuccess: () => {
      toast.success('Attempt reopened and audited.');
      setAttemptId('');
      setReopenReason('');
      setReopenErr(null);
      invalidateAll();
    },
    onError: (e) => setReopenErr(e instanceof Error ? e.message : 'Attempt reopen failed.'),
  });

  function submitLog(e: FormEvent) {
    e.preventDefault();
    if (reason.trim().length < 3) return setLogErr('Enter a clear reason (at least 3 characters).');
    logMutation.mutate();
  }

  function submitReopen(e: FormEvent) {
    e.preventDefault();
    if (!attemptId.trim()) return setReopenErr('Enter the attempt UUID to reopen.');
    if (reopenReason.trim().length < 5) return setReopenErr('Provide an audit reason (at least 5 characters).');
    reopenMutation.mutate();
  }

  return (
    <div className="space-y-6">
      {canWrite && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <form onSubmit={submitLog} className="rounded-lg border bg-card p-4 space-y-3">
            <div className="flex items-center gap-2">
              <AlertOctagon className="h-4 w-4 text-warning" />
              <h2 className="text-base font-semibold">Log Incident / Technical Issue</h2>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="int-kind">Kind</Label>
                <select
                  id="int-kind"
                  value={kind}
                  onChange={(e) => setKind(e.target.value as InterruptionKind)}
                  className="flex min-h-11 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                >
                  <option value="technical_issue">Technical Issue</option>
                  <option value="network_outage">Network Outage</option>
                  <option value="delayed_start">Delayed Start</option>
                  <option value="emergency_pause">Emergency Pause</option>
                  <option value="reschedule">Reschedule</option>
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="int-sev">Severity</Label>
                <select
                  id="int-sev"
                  value={severity}
                  onChange={(e) => setSeverity(e.target.value as SeverityLevel)}
                  className="flex min-h-11 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                  <option value="critical">Critical</option>
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="int-session">Session (optional)</Label>
                <select
                  id="int-session"
                  value={sessionId}
                  onChange={(e) => setSessionId(e.target.value)}
                  className="flex min-h-11 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                >
                  <option value="">None</option>
                  {sessions.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.sessionLabel}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="int-assign">Assignment (optional)</Label>
                <select
                  id="int-assign"
                  value={assignmentId}
                  onChange={(e) => setAssignmentId(e.target.value)}
                  className="flex min-h-11 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                >
                  <option value="">None</option>
                  {options.assignments.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="int-reason">Details</Label>
              <Textarea
                id="int-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Describe affected room, systems, or student impact…"
                aria-invalid={Boolean(logErr)}
                aria-describedby={logErr ? 'int-err' : undefined}
              />
            </div>
            <FieldError id="int-err" error={logErr} />
            <Button type="submit" className="min-h-11" disabled={logMutation.isPending}>
              Log Interruption
            </Button>
          </form>

          <form onSubmit={submitReopen} className="rounded-lg border bg-card p-4 space-y-3">
            <div className="flex items-center gap-2">
              <RotateCcw className="h-4 w-4 text-primary" />
              <h2 className="text-base font-semibold">Audited Attempt Reopen</h2>
            </div>
            <p className="text-xs text-muted-foreground">
              Authorizes the guarded transition from completed back to in-progress and records an immutable audit row.
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="space-y-1 sm:col-span-2">
                <Label htmlFor="reopen-attempt">Completed Attempt ID (UUID)</Label>
                <Input
                  id="reopen-attempt"
                  className="min-h-11 font-mono text-xs"
                  value={attemptId}
                  onChange={(e) => setAttemptId(e.target.value)}
                  placeholder="00000000-0000-0000-0000-000000000000"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="reopen-mins">Extra Minutes</Label>
                <Input
                  id="reopen-mins"
                  type="number"
                  min={0}
                  max={360}
                  className="min-h-11"
                  value={extraMinutes}
                  onChange={(e) => setExtraMinutes(e.target.value)}
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="reopen-reason">Audit Justification</Label>
              <Textarea
                id="reopen-reason"
                value={reopenReason}
                onChange={(e) => setReopenReason(e.target.value)}
                placeholder="e.g. Verified power drop in Lab 101 caused premature submit"
                aria-invalid={Boolean(reopenErr)}
                aria-describedby={reopenErr ? 'reopen-err' : undefined}
              />
            </div>
            <FieldError id="reopen-err" error={reopenErr} />
            <Button type="submit" className="min-h-11" disabled={reopenMutation.isPending}>
              Reopen Attempt
            </Button>
          </form>
        </div>
      )}

      {/* Interruptions Feed */}
      <section className="rounded-lg border bg-card p-4 space-y-3">
        <h2 className="text-base font-semibold">Interruption &amp; Incident Log</h2>
        {intQuery.isLoading ? (
          <OpsSkeleton rows={4} />
        ) : intQuery.error ? (
          <ErrorNote error={intQuery.error} onRetry={() => void intQuery.refetch()} />
        ) : !intQuery.data?.length ? (
          <EmptyState title="No interruptions recorded">Operations are running smoothly with no logged incidents.</EmptyState>
        ) : (
          <div className="space-y-2">
            {intQuery.data.map((ir) => (
              <div key={ir.id} className="flex flex-wrap items-start justify-between gap-3 rounded-md border p-3">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline">{INTERRUPTION_KIND_LABEL[ir.kind]}</Badge>
                    <SeverityBadge severity={ir.severity} />
                    {ir.resolvedAt ? (
                      <Badge variant="success">Resolved</Badge>
                    ) : (
                      <Badge variant="destructive">Open</Badge>
                    )}
                    <span className="text-xs text-muted-foreground tabular-nums">{formatDateTime(ir.startedAt)}</span>
                  </div>
                  <p className="text-sm">{ir.reason}</p>
                  <p className="text-xs text-muted-foreground">
                    {ir.sessionLabel ? `${ir.sessionLabel} · ` : ''}
                    {ir.assignmentTitle ? `${ir.assignmentTitle} · ` : ''}
                    Logged by {ir.actorName ?? 'System'}
                    {ir.resolutionNote ? ` · Note: ${ir.resolutionNote}` : ''}
                  </p>
                </div>
                {canWrite && !ir.resolvedAt && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="min-h-11"
                    onClick={() => resolveMutation.mutate(ir.id)}
                    aria-label={`Resolve interruption ${ir.id}`}
                  >
                    <CheckCircle2 className="mr-1.5 h-4 w-4" />
                    Mark Resolved
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Immutable Reopenings History */}
      <section className="rounded-lg border bg-card p-4 space-y-3">
        <h2 className="text-base font-semibold">Attempt Reopening History (Immutable Audit)</h2>
        {reopenQuery.isLoading ? (
          <OpsSkeleton rows={2} />
        ) : reopenQuery.error ? (
          <ErrorNote error={reopenQuery.error} onRetry={() => void reopenQuery.refetch()} />
        ) : !reopenQuery.data?.length ? (
          <EmptyState title="No reopened attempts">All completed attempts remain sealed.</EmptyState>
        ) : (
          <div className="overflow-x-auto rounded-md border">
            <table className="w-full min-w-[680px] text-sm">
              <thead className="border-b bg-muted/40 text-left text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-3 py-2.5">When</th>
                  <th className="px-3 py-2.5">Student / Exam</th>
                  <th className="px-3 py-2.5">Reason</th>
                  <th className="px-3 py-2.5 text-right">Extra Time</th>
                  <th className="px-3 py-2.5">Authorized By</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {reopenQuery.data.map((r) => (
                  <tr key={r.id}>
                    <td className="px-3 py-2 text-xs tabular-nums">{formatDateTime(r.createdAt)}</td>
                    <td className="px-3 py-2">
                      <div className="font-medium">{r.studentName ?? r.studentEmail}</div>
                      <div className="text-xs text-muted-foreground">{r.assignmentTitle}</div>
                    </td>
                    <td className="px-3 py-2 text-xs">{r.reason}</td>
                    <td className="px-3 py-2 text-right tabular-nums">+{r.extraMinutes}m</td>
                    <td className="px-3 py-2 text-xs">{r.authorizedByName ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
