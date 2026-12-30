import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Activity, Clock, History, Pause, Play, RefreshCw, ShieldAlert } from 'lucide-react';
import { toast } from 'sonner';
import { api, post } from '@/api/client';
import type { Permission } from '@/api/types';
import { EmptyState, ErrorNote, formatDateTime, PageHeader } from '@/components/common';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useOrg } from '@/context/CampusContext';
import {
  FieldError,
  INTERRUPTION_KIND_LABEL,
  KpiCard,
  OpsSkeleton,
  SessionStatusBadge,
  SeverityBadge,
} from '@/components/ops/OpsPrimitives';
import type { ControllerOverview } from '@/components/ops/types';

type ActionDialog =
  | { type: 'pause'; sessionId: string; label: string }
  | { type: 'delay'; sessionId: string; label: string }
  | { type: 'resume'; sessionId: string; label: string }
  | null;

export default function ControllerDashboard() {
  const { orgId } = useParams();
  const { membership, can } = useOrg(orgId);
  const qc = useQueryClient();

  const [action, setAction] = useState<ActionDialog>(null);
  const [reason, setReason] = useState('');
  const [minutes, setMinutes] = useState('15');
  const [dialogErr, setDialogErr] = useState<string | null>(null);

  const hasPerm = (p: string) => Boolean(membership?.permissions.includes(p as Permission));
  const canView =
    can('reports.view') || can('assessments.create') || can('assessments.invigilate') || hasPerm('audit.view');
  const canControl = can('assessments.create') || can('assessments.invigilate');

  const overviewQuery = useQuery({
    queryKey: ['ops-overview', orgId],
    queryFn: () => api<ControllerOverview>(`/orgs/${orgId}/ops/controller/overview`),
    enabled: Boolean(orgId) && canView,
    refetchInterval: 30_000,
  });

  const tickMutation = useMutation({
    mutationFn: () =>
      post<{ activatedCount: number; overdueFlaggedCount: number }>(`/orgs/${orgId}/ops/scheduler/tick`, {}),
    onSuccess: (res) => {
      toast.success(`Tick finished: ${res.activatedCount} activated, ${res.overdueFlaggedCount} flagged overdue.`);
      void qc.invalidateQueries({ queryKey: ['ops-overview', orgId] });
      void qc.invalidateQueries({ queryKey: ['ops-calendar', orgId] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Tick failed.'),
  });

  const actionMutation = useMutation({
    mutationFn: () => {
      if (!action) throw new Error('No action selected');
      if (action.type === 'pause') {
        return post(`/orgs/${orgId}/ops/sessions/${action.sessionId}/pause`, {
          reason: reason.trim(),
          severity: 'high',
        });
      }
      if (action.type === 'delay') {
        return post(`/orgs/${orgId}/ops/sessions/${action.sessionId}/delay`, {
          delayMinutes: Number(minutes) || 15,
          reason: reason.trim(),
        });
      }
      return post(`/orgs/${orgId}/ops/sessions/${action.sessionId}/resume`, {
        extendMinutes: Number(minutes) || 0,
        resolutionNote: reason.trim() || 'Resumed by Exam Controller',
      });
    },
    onSuccess: () => {
      toast.success('Session updated.');
      setAction(null);
      setReason('');
      setDialogErr(null);
      void qc.invalidateQueries({ queryKey: ['ops-overview', orgId] });
      void qc.invalidateQueries({ queryKey: ['ops-calendar', orgId] });
      void qc.invalidateQueries({ queryKey: ['ops-interruptions', orgId] });
    },
    onError: (e) => setDialogErr(e instanceof Error ? e.message : 'Session action failed.'),
  });

  if (!orgId) {
    return <EmptyState title="Select a college">Open a college workspace to view the Examination Controller dashboard.</EmptyState>;
  }

  if (!canView) {
    return (
      <div className="min-w-0">
        <PageHeader title="Controller Dashboard" description="Live command view for examination operations." />
        <EmptyState title="Access restricted">
          You need reporting, assessment, invigilation, or audit permissions to view the controller dashboard.
        </EmptyState>
      </div>
    );
  }

  function submitDialog() {
    if (!action) return;
    if ((action.type === 'pause' || action.type === 'delay') && reason.trim().length < 3) {
      return setDialogErr('Provide a short reason (at least 3 characters).');
    }
    actionMutation.mutate();
  }

  return (
    <div className="min-w-0 space-y-6">
      <PageHeader
        title="Controller Dashboard"
        description="Examination Controller command centre: monitor running sessions, trigger scheduler ticks, delay/pause/resume exams, and track pending evaluations or publication queues."
        docsSection="quick-vs-full"
        actions={
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={() => void overviewQuery.refetch()}
              disabled={overviewQuery.isFetching}
            >
              <RefreshCw className={`mr-2 h-4 w-4 ${overviewQuery.isFetching ? 'animate-spin' : ''}`} />
              Refresh
            </Button>
            {can('assessments.create') && (
              <Button
                type="button"
                className="min-h-11"
                onClick={() => tickMutation.mutate()}
                disabled={tickMutation.isPending}
              >
                <Activity className="mr-2 h-4 w-4" />
                Run Scheduler Tick
              </Button>
            )}
          </div>
        }
      />

      {overviewQuery.isLoading ? (
        <OpsSkeleton rows={6} />
      ) : overviewQuery.error ? (
        <ErrorNote error={overviewQuery.error} onRetry={() => void overviewQuery.refetch()} />
      ) : overviewQuery.data ? (
        (() => {
          const d = overviewQuery.data;
          const totalPresent = d.attendance.checkedIn + d.attendance.present + d.attendance.late;
          return (
            <div className="space-y-6">
              {/* Primary KPI Strip */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <KpiCard
                  label="Active / Paused Sessions"
                  value={`${d.sessions.active} / ${d.sessions.paused}`}
                  hint={`${d.sessions.scheduled} scheduled · ${d.sessions.delayed} delayed · ${d.sessions.completed} done`}
                  tone={d.sessions.paused > 0 || d.sessions.overdue > 0 ? 'warning' : 'success'}
                />
                <KpiCard
                  label="Attendance (Present / Absent)"
                  value={`${totalPresent} / ${d.attendance.absent}`}
                  hint={`${d.attendance.identityVerified} ID verified · ${d.attendance.startAuthorized} authorized`}
                />
                <KpiCard
                  label="Open Tech Issues"
                  value={d.interruptions.openTechIssues}
                  hint={`${d.interruptions.openTotal} total open interruptions · ${d.interruptions.reopeningsCount} reopenings`}
                  tone={d.interruptions.openTechIssues > 0 ? 'danger' : 'default'}
                />
                <KpiCard
                  label="Pending Evaluations"
                  value={d.attempts.pendingEvaluations}
                  hint={`${d.attempts.completed} submitted · ${d.attempts.inProgress} in progress`}
                  tone={d.attempts.pendingEvaluations > 0 ? 'warning' : 'default'}
                />
              </div>

              {/* Secondary Rollup Strip */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <KpiCard
                  label="Invigilators Deployed"
                  value={d.invigilators.activeInvigilators}
                  hint={`${d.invigilators.uniqueInvigilators} unique staff across ${d.invigilators.totalSlots} slots`}
                />
                <KpiCard
                  label="Incident Reviews"
                  value={d.incidents.totalReviews}
                  hint={`${d.incidents.malpracticeCount} malpractice · ${d.incidents.warningsCount} warnings`}
                  tone={d.incidents.malpracticeCount > 0 ? 'danger' : 'default'}
                />
                <KpiCard
                  label="Result Publication"
                  value={`${d.assignments.resultsReleased} / ${d.assignments.published}`}
                  hint={`${d.assignments.resultsPendingRelease} published awaiting release · ${d.assignments.draft} drafts`}
                />
              </div>

              {/* Live Session Controls */}
              <section className="rounded-lg border bg-card p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-base font-semibold">Live &amp; Upcoming Sessions</h2>
                  {d.sessions.overdue > 0 && (
                    <Badge variant="destructive">{d.sessions.overdue} overdue flagged</Badge>
                  )}
                </div>

                {d.liveSessions.length === 0 ? (
                  <EmptyState title="No active or scheduled sessions">
                    Schedule sessions in Exam Operations to monitor and control them live here.
                  </EmptyState>
                ) : (
                  <div className="overflow-x-auto rounded-md border">
                    <table className="w-full min-w-[780px] text-sm">
                      <thead className="border-b bg-muted/40 text-left text-xs uppercase text-muted-foreground">
                        <tr>
                          <th className="px-4 py-3">Session / Exam</th>
                          <th className="px-4 py-3">Venue</th>
                          <th className="px-4 py-3">Window</th>
                          <th className="px-4 py-3 text-right">Present / Seated</th>
                          <th className="px-4 py-3 text-right">Staff</th>
                          <th className="px-4 py-3">Status</th>
                          {canControl && <th className="px-4 py-3 text-right">Controls</th>}
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {d.liveSessions.map((s) => (
                          <tr key={s.id} className="hover:bg-muted/20">
                            <td className="px-4 py-3">
                              <div className="font-medium">{s.sessionLabel}</div>
                              <div className="text-xs text-muted-foreground">{s.assignmentTitle}</div>
                              {s.pauseReason && <div className="text-xs text-destructive">Paused: {s.pauseReason}</div>}
                            </td>
                            <td className="px-4 py-3 text-xs">
                              {s.roomName ? (
                                <>
                                  <div className="font-medium">{s.roomName}</div>
                                  <div className="text-muted-foreground">{s.centreName}</div>
                                </>
                              ) : (
                                'Online'
                              )}
                            </td>
                            <td className="px-4 py-3 text-xs tabular-nums">
                              <div>{formatDateTime(s.startsAt)}</div>
                              <div className="text-muted-foreground">to {formatDateTime(s.endsAt)}</div>
                            </td>
                            <td className="px-4 py-3 text-right tabular-nums">
                              {s.presentCount} / {s.seatedCount}
                            </td>
                            <td className="px-4 py-3 text-right tabular-nums">{s.invigilatorCount}</td>
                            <td className="px-4 py-3">
                              <SessionStatusBadge status={s.status} overdue={Boolean(s.overdueFlaggedAt)} />
                            </td>
                            {canControl && (
                              <td className="px-4 py-3">
                                <div className="flex flex-wrap justify-end gap-1.5">
                                  {s.status === 'paused' ? (
                                    <Button
                                      type="button"
                                      size="sm"
                                      className="min-h-11"
                                      onClick={() => {
                                        setMinutes('10');
                                        setReason('');
                                        setDialogErr(null);
                                        setAction({ type: 'resume', sessionId: s.id, label: s.sessionLabel });
                                      }}
                                    >
                                      <Play className="mr-1 h-3.5 w-3.5" />
                                      Resume
                                    </Button>
                                  ) : (
                                    <>
                                      <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        className="min-h-11"
                                        onClick={() => {
                                          setMinutes('15');
                                          setReason('');
                                          setDialogErr(null);
                                          setAction({ type: 'delay', sessionId: s.id, label: s.sessionLabel });
                                        }}
                                      >
                                        <Clock className="mr-1 h-3.5 w-3.5" />
                                        Delay
                                      </Button>
                                      <Button
                                        type="button"
                                        variant="destructive"
                                        size="sm"
                                        className="min-h-11"
                                        onClick={() => {
                                          setReason('');
                                          setDialogErr(null);
                                          setAction({ type: 'pause', sessionId: s.id, label: s.sessionLabel });
                                        }}
                                      >
                                        <Pause className="mr-1 h-3.5 w-3.5" />
                                        Pause
                                      </Button>
                                    </>
                                  )}
                                </div>
                              </td>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                {/* Open Interruptions */}
                <section className="rounded-lg border bg-card p-4 space-y-3">
                  <div className="flex items-center gap-2">
                    <ShieldAlert className="h-4 w-4 text-destructive" />
                    <h2 className="text-base font-semibold">Open Interruptions &amp; Tech Issues</h2>
                  </div>
                  {d.openInterruptions.length === 0 ? (
                    <EmptyState title="No open interruptions">All exam rooms and technical services are healthy.</EmptyState>
                  ) : (
                    <div className="space-y-2">
                      {d.openInterruptions.map((ir) => (
                        <div key={ir.id} className="rounded-md border p-3 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge variant="outline">{INTERRUPTION_KIND_LABEL[ir.kind]}</Badge>
                            <SeverityBadge severity={ir.severity} />
                            <span className="text-xs text-muted-foreground tabular-nums">{formatDateTime(ir.startedAt)}</span>
                          </div>
                          <p className="text-sm">{ir.reason}</p>
                          <p className="text-xs text-muted-foreground">
                            {ir.sessionLabel ?? ir.assignmentTitle ?? 'General'} · Reported by {ir.actorName ?? 'System'}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                {/* Audit Feed */}
                <section className="rounded-lg border bg-card p-4 space-y-3">
                  <div className="flex items-center gap-2">
                    <History className="h-4 w-4 text-muted-foreground" />
                    <h2 className="text-base font-semibold">Recent Operations Audit Feed</h2>
                  </div>
                  {d.auditHistory.length === 0 ? (
                    <EmptyState title="No audit events visible">
                      Audit history appears here for controllers and auditors with audit-view access.
                    </EmptyState>
                  ) : (
                    <div className="space-y-2">
                      {d.auditHistory.map((ev) => (
                        <div key={ev.id} className="flex items-start justify-between gap-3 rounded-md border p-3 text-xs">
                          <div className="min-w-0">
                            <div className="font-medium">
                              <span className="uppercase">{ev.action}</span> · {ev.entity}
                            </div>
                            <div className="text-muted-foreground">{ev.summary ?? '—'}</div>
                            <div className="text-muted-foreground">By {ev.actorName ?? 'System'}</div>
                          </div>
                          <div className="shrink-0 tabular-nums text-muted-foreground">{formatDateTime(ev.createdAt)}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            </div>
          );
        })()
      ) : null}

      {/* Session Control Dialog */}
      <Dialog open={Boolean(action)} onOpenChange={(o) => !o && setAction(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {action?.type === 'pause'
                ? 'Emergency Pause Session'
                : action?.type === 'delay'
                  ? 'Delay Session Start'
                  : 'Resume Session'}
            </DialogTitle>
            <DialogDescription>{action?.label}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            {(action?.type === 'delay' || action?.type === 'resume') && (
              <div className="space-y-1">
                <Label htmlFor="ctrl-mins">
                  {action.type === 'delay' ? 'Delay Minutes' : 'Extend End Time (Minutes)'}
                </Label>
                <Input
                  id="ctrl-mins"
                  type="number"
                  min={action.type === 'delay' ? 1 : 0}
                  max={action.type === 'delay' ? 1440 : 360}
                  className="min-h-11"
                  value={minutes}
                  onChange={(e) => setMinutes(e.target.value)}
                />
              </div>
            )}
            <div className="space-y-1">
              <Label htmlFor="ctrl-reason">
                {action?.type === 'resume' ? 'Resolution Note' : 'Reason (required for audit)'}
              </Label>
              <Textarea
                id="ctrl-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={action?.type === 'resume' ? 'Issue resolved, resuming exam' : 'Describe reason…'}
                aria-invalid={Boolean(dialogErr)}
                aria-describedby={dialogErr ? 'ctrl-err' : undefined}
              />
            </div>
            <FieldError id="ctrl-err" error={dialogErr} />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" className="min-h-11" onClick={() => setAction(null)}>
              Cancel
            </Button>
            <Button
              type="button"
              variant={action?.type === 'pause' ? 'destructive' : 'default'}
              className="min-h-11"
              onClick={submitDialog}
              disabled={actionMutation.isPending}
            >
              Confirm
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
