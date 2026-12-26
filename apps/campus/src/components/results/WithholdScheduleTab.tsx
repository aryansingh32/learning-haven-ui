import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { CalendarClock, CheckCircle2, History, Lock, Unlock } from 'lucide-react';
import { api, post } from '@/api/client';
import { EmptyState, ErrorNote, Field, formatDateTime, Loading, toLocalInput } from '@/components/common';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { PublicationBadge, ResultStatusBadge } from './ResultsPrimitives';
import type { AssignmentResultsSummary, ResultHistoryRow, ResultRecordRow, ResultsOptions } from './types';

export function WithholdScheduleTab({
  orgId,
  options,
  assignmentId,
  onAssignmentChange,
  canGrade,
  canPublish,
}: {
  orgId: string;
  options: ResultsOptions;
  assignmentId: string;
  onAssignmentChange: (id: string) => void;
  canGrade: boolean;
  canPublish: boolean;
}) {
  const qc = useQueryClient();
  const [scheduledFor, setScheduledFor] = useState(toLocalInput(new Date(Date.now() + 24 * 3600 * 1000)));
  const [visibilityNote, setVisibilityNote] = useState('');
  const [withholdTarget, setWithholdTarget] = useState<ResultRecordRow | null>(null);
  const [withholdReason, setWithholdReason] = useState('');

  const summary = useQuery({
    queryKey: ['results-summary', orgId, assignmentId],
    queryFn: () => api<AssignmentResultsSummary>(`/orgs/${orgId}/results/assignments/${assignmentId}/summary`),
    enabled: Boolean(orgId && assignmentId),
  });

  const history = useQuery({
    queryKey: ['results-history', orgId, assignmentId],
    queryFn: () => api<ResultHistoryRow[]>(`/orgs/${orgId}/results/assignments/${assignmentId}/history`),
    enabled: Boolean(orgId && assignmentId),
  });

  const scheduleAction = useMutation({
    mutationFn: (action: 'draft' | 'schedule' | 'publish_now' | 'revoke') =>
      post(`/orgs/${orgId}/results/assignments/${assignmentId}/publish-schedule`, {
        action,
        ...(action === 'schedule' && scheduledFor ? { scheduledFor: new Date(scheduledFor).toISOString() } : {}),
        visibilityNote: visibilityNote.trim() || null,
      }),
    onSuccess: (_d, action) => {
      const msg = action === 'publish_now' ? 'Results published to students'
        : action === 'schedule' ? 'Publication scheduled'
          : action === 'revoke' ? 'Publication revoked'
            : 'Saved as draft';
      toast.success(msg);
      void qc.invalidateQueries({ queryKey: ['results-summary', orgId, assignmentId] });
      void qc.invalidateQueries({ queryKey: ['results-history', orgId, assignmentId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const toggleWithhold = useMutation({
    mutationFn: () =>
      post(`/orgs/${orgId}/results/records/${withholdTarget!.id}/withhold`, {
        withheld: !withholdTarget!.withheld,
        reason: withholdReason.trim(),
      }),
    onSuccess: () => {
      toast.success(withholdTarget?.withheld ? 'Withhold released' : 'Result withheld');
      setWithholdTarget(null);
      setWithholdReason('');
      void qc.invalidateQueries({ queryKey: ['results-summary', orgId, assignmentId] });
      void qc.invalidateQueries({ queryKey: ['results-history', orgId, assignmentId] });
      void qc.invalidateQueries({ queryKey: ['results-sem-summaries', orgId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">Withheld results &amp; release schedule</h2>
          <p className="text-sm text-muted-foreground">Hold individual candidate results, schedule or revoke publication, and audit immutable history.</p>
        </div>
        <select
          aria-label="Select assignment"
          value={assignmentId}
          onChange={(e) => onAssignmentChange(e.target.value)}
          className="h-10 min-w-[240px] rounded-md border bg-background px-3 text-sm"
        >
          <option value="">Select assignment…</option>
          {options.assignments.map((a) => <option key={a.id} value={a.id}>{a.title}</option>)}
        </select>
      </div>

      {!assignmentId ? (
        <EmptyState title="Select an assignment">Choose an assignment to control publication timing and withheld records.</EmptyState>
      ) : summary.isLoading ? (
        <Loading />
      ) : summary.error ? (
        <ErrorNote error={summary.error} onRetry={() => void summary.refetch()} />
      ) : (
        <>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-3">
              <CardTitle className="flex items-center gap-2 text-sm font-semibold">
                <CalendarClock className="h-4 w-4 text-primary" /> Publication control
              </CardTitle>
              <PublicationBadge status={summary.data?.publication?.status} />
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid gap-3 md:grid-cols-2">
                <Field label="Scheduled release time" htmlFor="pub-when">
                  <Input id="pub-when" type="datetime-local" value={scheduledFor} onChange={(e) => setScheduledFor(e.target.value)} disabled={!canPublish} />
                </Field>
                <Field label="Visibility note for students" htmlFor="pub-note">
                  <Input id="pub-note" value={visibilityNote} onChange={(e) => setVisibilityNote(e.target.value)} placeholder="e.g. Provisional results released by CoE" disabled={!canPublish} />
                </Field>
              </div>
              {summary.data?.publication && (
                <p className="text-xs text-muted-foreground">
                  {summary.data.publication.publishedAt
                    ? `Published ${formatDateTime(summary.data.publication.publishedAt)}`
                    : summary.data.publication.scheduledFor
                      ? `Scheduled for ${formatDateTime(summary.data.publication.scheduledFor)}`
                      : `Status: ${summary.data.publication.status}`}
                  {summary.data.publication.visibilityNote ? ` · ${summary.data.publication.visibilityNote}` : ''}
                </p>
              )}
              {canPublish && (
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" onClick={() => scheduleAction.mutate('publish_now')} disabled={scheduleAction.isPending}>
                    <CheckCircle2 className="mr-1.5 h-4 w-4" /> Publish now
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => scheduleAction.mutate('schedule')} disabled={scheduleAction.isPending || !scheduledFor}>
                    <CalendarClock className="mr-1.5 h-4 w-4" /> Schedule release
                  </Button>
                  <Button size="sm" variant="destructive" onClick={() => scheduleAction.mutate('revoke')} disabled={scheduleAction.isPending}>
                    Revoke publication
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2"><CardTitle className="text-sm font-semibold">Candidate withhold controls</CardTitle></CardHeader>
            <CardContent className="overflow-x-auto p-0">
              {!summary.data?.records.length ? (
                <p className="p-4 text-sm text-muted-foreground">Compute results for this assignment first.</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Roll</TableHead>
                      <TableHead>Student</TableHead>
                      <TableHead className="text-right">Score</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Reason</TableHead>
                      <TableHead />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {summary.data.records.map((r) => (
                      <TableRow key={r.id}>
                        <TableCell className="font-mono text-xs">{r.rollNumber ?? '—'}</TableCell>
                        <TableCell className="font-medium">{r.studentName}</TableCell>
                        <TableCell className="text-right tabular">{r.totalMarks}/{r.maxMarks}</TableCell>
                        <TableCell><ResultStatusBadge row={r} /></TableCell>
                        <TableCell className="max-w-xs text-xs text-muted-foreground">{r.withheldReason ?? '—'}</TableCell>
                        <TableCell>
                          {canGrade && (
                            <Button
                              size="sm"
                              variant={r.withheld ? 'outline' : 'ghost'}
                              onClick={() => { setWithholdTarget(r); setWithholdReason(r.withheld ? '' : r.withheldReason ?? ''); }}
                            >
                              {r.withheld ? <><Unlock className="mr-1.5 h-3.5 w-3.5" /> Release</> : <><Lock className="mr-1.5 h-3.5 w-3.5" /> Withhold</>}
                            </Button>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-sm font-semibold">
                <History className="h-4 w-4 text-muted-foreground" /> Immutable result history ledger
              </CardTitle>
            </CardHeader>
            <CardContent className="overflow-x-auto p-0">
              {history.isLoading ? <div className="p-4"><Loading /></div> : !history.data?.length ? (
                <p className="p-4 text-sm text-muted-foreground">No ledger entries recorded yet.</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Time</TableHead>
                      <TableHead>Event</TableHead>
                      <TableHead>Student</TableHead>
                      <TableHead className="text-right">Ver</TableHead>
                      <TableHead>Actor</TableHead>
                      <TableHead>Reason</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {history.data.map((h) => (
                      <TableRow key={h.id}>
                        <TableCell className="text-xs text-muted-foreground whitespace-nowrap">{formatDateTime(h.createdAt)}</TableCell>
                        <TableCell><Badge variant="secondary">{h.eventType.replace(/_/g, ' ')}</Badge></TableCell>
                        <TableCell>{h.studentName}{h.studentRoll ? ` (${h.studentRoll})` : ''}</TableCell>
                        <TableCell className="text-right tabular">v{h.version}</TableCell>
                        <TableCell className="text-xs">{h.actorName}</TableCell>
                        <TableCell className="max-w-md text-xs text-muted-foreground">{h.reason ?? '—'}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </>
      )}

      <Dialog open={Boolean(withholdTarget)} onOpenChange={(o) => !o && setWithholdTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{withholdTarget?.withheld ? 'Release withheld result' : 'Withhold student result'}</DialogTitle>
            <DialogDescription>
              {withholdTarget?.studentName} — this decision is permanently logged in the immutable result history ledger.
            </DialogDescription>
          </DialogHeader>
          <Field label="Reason (required, min 3 characters)" htmlFor="wh-reason">
            <Textarea id="wh-reason" value={withholdReason} onChange={(e) => setWithholdReason(e.target.value)} placeholder="State the reason for withholding or releasing this result." />
          </Field>
          <DialogFooter>
            <Button variant="outline" onClick={() => setWithholdTarget(null)}>Cancel</Button>
            <Button onClick={() => toggleWithhold.mutate()} disabled={withholdReason.trim().length < 3 || toggleWithhold.isPending}>
              {toggleWithhold.isPending ? 'Saving…' : withholdTarget?.withheld ? 'Release result' : 'Confirm withhold'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
