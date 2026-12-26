import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ClipboardCheck } from 'lucide-react';
import { api, patch } from '@/api/client';
import { EmptyState, ErrorNote, Field, formatDateTime, Loading } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { ReevalStatusBadge } from './ResultsPrimitives';
import type { ReevaluationRow, ResultsOptions } from './types';

export function ReevaluationsTab({
  orgId,
  options,
  assignmentId,
  onAssignmentChange,
  canGrade,
}: {
  orgId: string;
  options: ResultsOptions;
  assignmentId: string;
  onAssignmentChange: (id: string) => void;
  canGrade: boolean;
}) {
  const qc = useQueryClient();
  const [selected, setSelected] = useState<ReevaluationRow | null>(null);
  const [nextStatus, setNextStatus] = useState<'assigned' | 'completed' | 'rejected'>('completed');
  const [newMarks, setNewMarks] = useState('');
  const [decisionNote, setDecisionNote] = useState('');

  const list = useQuery({
    queryKey: ['results-reevals', orgId, assignmentId],
    queryFn: () => api<ReevaluationRow[]>(`/orgs/${orgId}/results/assignments/${assignmentId}/reevaluations`),
    enabled: Boolean(orgId && assignmentId),
  });

  const resolve = useMutation({
    mutationFn: () =>
      patch(`/orgs/${orgId}/results/reevaluations/${selected!.id}/resolve`, {
        status: nextStatus,
        newMarks: newMarks.trim() === '' ? null : Number(newMarks),
        decisionNote: decisionNote.trim() || null,
      }),
    onSuccess: () => {
      toast.success('Re-evaluation updated. Recompute assignment results if marks changed.');
      setSelected(null);
      void qc.invalidateQueries({ queryKey: ['results-reevals', orgId, assignmentId] });
      void qc.invalidateQueries({ queryKey: ['results-history', orgId, assignmentId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">Re-evaluation requests</h2>
          <p className="text-sm text-muted-foreground">Assign and resolve full-paper or per-question re-evaluation requests with full audit history.</p>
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
        <EmptyState title="Select an assignment">Pick an assignment to view student re-evaluation requests.</EmptyState>
      ) : list.isLoading ? (
        <Loading />
      ) : list.error ? (
        <ErrorNote error={list.error} onRetry={() => void list.refetch()} />
      ) : !list.data?.length ? (
        <EmptyState title="No re-evaluation requests">No students have submitted re-evaluation requests for this assignment.</EmptyState>
      ) : (
        <Card>
          <CardContent className="overflow-x-auto p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Requested</TableHead>
                  <TableHead>Student</TableHead>
                  <TableHead>Scope</TableHead>
                  <TableHead>Reason</TableHead>
                  <TableHead className="text-right">Old</TableHead>
                  <TableHead className="text-right">New</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Note</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {list.data.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="text-xs text-muted-foreground whitespace-nowrap">{formatDateTime(r.createdAt)}</TableCell>
                    <TableCell>
                      <p className="font-medium">{r.studentName}</p>
                      <p className="font-mono text-xs text-muted-foreground">{r.studentRoll ?? '—'}</p>
                    </TableCell>
                    <TableCell className="font-mono text-xs">{r.questionId ? `Q ${r.questionId.slice(0, 8)}` : 'Full paper'}</TableCell>
                    <TableCell className="max-w-sm text-sm">{r.reason}</TableCell>
                    <TableCell className="text-right tabular">{r.oldMarks ?? '—'}</TableCell>
                    <TableCell className="text-right tabular font-semibold">{r.newMarks ?? '—'}</TableCell>
                    <TableCell><ReevalStatusBadge status={r.status} /></TableCell>
                    <TableCell className="max-w-xs text-xs text-muted-foreground">{r.decisionNote ?? '—'}</TableCell>
                    <TableCell>
                      {canGrade && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setSelected(r);
                            setNextStatus(r.status === 'requested' || r.status === 'assigned' ? 'completed' : r.status);
                            setNewMarks(r.newMarks !== null ? String(r.newMarks) : '');
                            setDecisionNote(r.decisionNote ?? '');
                          }}
                        >
                          <ClipboardCheck className="mr-1.5 h-3.5 w-3.5" /> Resolve
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      <Dialog open={Boolean(selected)} onOpenChange={(o) => !o && setSelected(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Resolve re-evaluation request</DialogTitle>
            <DialogDescription>
              {selected?.studentName} — {selected?.questionId ? `Question ${selected.questionId.slice(0, 8)}` : 'Full paper'}.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="rounded-md border bg-muted/30 p-3 text-sm">{selected?.reason}</div>
            <Field label="Resolution status" htmlFor="rv-status">
              <select id="rv-status" value={nextStatus} onChange={(e) => setNextStatus(e.target.value as typeof nextStatus)} className="h-10 w-full rounded-md border bg-background px-3 text-sm">
                <option value="assigned">Assigned (in progress)</option>
                <option value="completed">Completed</option>
                <option value="rejected">Rejected</option>
              </select>
            </Field>
            <Field label="Revised marks (optional)" htmlFor="rv-marks" hint={`Previous recorded marks: ${selected?.oldMarks ?? '—'}`}>
              <Input id="rv-marks" type="number" step="0.25" value={newMarks} onChange={(e) => setNewMarks(e.target.value)} className="tabular" />
            </Field>
            <Field label="Evaluator decision note" htmlFor="rv-note">
              <Textarea id="rv-note" value={decisionNote} onChange={(e) => setDecisionNote(e.target.value)} placeholder="Explain the re-evaluation outcome…" />
            </Field>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSelected(null)}>Cancel</Button>
            <Button onClick={() => resolve.mutate()} disabled={resolve.isPending}>
              {resolve.isPending ? 'Saving…' : 'Save resolution'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
