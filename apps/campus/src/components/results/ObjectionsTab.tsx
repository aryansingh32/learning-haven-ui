import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ExternalLink, MessageSquareWarning } from 'lucide-react';
import { api, patch } from '@/api/client';
import { EmptyState, ErrorNote, Field, formatDateTime, Loading } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { ObjectionStatusBadge } from './ResultsPrimitives';
import type { QuestionObjectionRow, ResultsOptions } from './types';

export function ObjectionsTab({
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
  const [statusFilter, setStatusFilter] = useState('all');
  const [selected, setSelected] = useState<QuestionObjectionRow | null>(null);
  const [nextStatus, setNextStatus] = useState<'under_review' | 'accepted' | 'rejected' | 'resolved'>('under_review');
  const [reviewerNote, setReviewerNote] = useState('');
  const [committeeDecision, setCommitteeDecision] = useState('');

  const objections = useQuery({
    queryKey: ['results-objections', orgId, assignmentId],
    queryFn: () => api<QuestionObjectionRow[]>(`/orgs/${orgId}/results/assignments/${assignmentId}/objections`),
    enabled: Boolean(orgId && assignmentId),
  });

  const review = useMutation({
    mutationFn: () =>
      patch(`/orgs/${orgId}/results/objections/${selected!.id}/review`, {
        status: nextStatus,
        reviewerNote: reviewerNote.trim() || null,
        committeeDecision: committeeDecision.trim() || null,
      }),
    onSuccess: () => {
      toast.success('Objection review updated');
      setSelected(null);
      void qc.invalidateQueries({ queryKey: ['results-objections', orgId, assignmentId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const rows = (objections.data ?? []).filter((o) => statusFilter === 'all' || o.status === statusFilter);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">Question objections</h2>
          <p className="text-sm text-muted-foreground">Review candidate challenges against provisional answer keys and record committee decisions.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter objection status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-10 rounded-md border bg-background px-3 text-sm"
          >
            <option value="all">All statuses</option>
            <option value="submitted">Submitted</option>
            <option value="under_review">Under review</option>
            <option value="accepted">Accepted</option>
            <option value="rejected">Rejected</option>
            <option value="resolved">Resolved</option>
          </select>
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
      </div>

      {!assignmentId ? (
        <EmptyState title="Select an assignment">Pick an assignment to view and review student objections.</EmptyState>
      ) : objections.isLoading ? (
        <Loading />
      ) : objections.error ? (
        <ErrorNote error={objections.error} onRetry={() => void objections.refetch()} />
      ) : rows.length === 0 ? (
        <EmptyState title="No objections found">No student objections match the selected assignment and filter.</EmptyState>
      ) : (
        <Card>
          <CardContent className="overflow-x-auto p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Submitted</TableHead>
                  <TableHead>Student</TableHead>
                  <TableHead>Question</TableHead>
                  <TableHead>Claim</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Decision</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((o) => (
                  <TableRow key={o.id}>
                    <TableCell className="text-xs text-muted-foreground whitespace-nowrap">{formatDateTime(o.createdAt)}</TableCell>
                    <TableCell>
                      <p className="font-medium">{o.studentName}</p>
                      <p className="font-mono text-xs text-muted-foreground">{o.studentRoll ?? '—'}</p>
                    </TableCell>
                    <TableCell className="max-w-xs text-xs">{o.questionBody || o.questionId.slice(0, 8)}</TableCell>
                    <TableCell className="max-w-sm text-sm">
                      <p>{o.claimText}</p>
                      {o.evidenceUrl && /^https?:\/\//i.test(o.evidenceUrl) && (
                        <a href={o.evidenceUrl} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex items-center gap-1 text-xs text-primary hover:underline">
                          Evidence <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </TableCell>
                    <TableCell><ObjectionStatusBadge status={o.status} /></TableCell>
                    <TableCell className="max-w-xs text-xs text-muted-foreground">{o.committeeDecision ?? o.reviewerNote ?? '—'}</TableCell>
                    <TableCell>
                      {canGrade && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setSelected(o);
                            setNextStatus(o.status === 'submitted' ? 'under_review' : o.status);
                            setReviewerNote(o.reviewerNote ?? '');
                            setCommitteeDecision(o.committeeDecision ?? '');
                          }}
                        >
                          <MessageSquareWarning className="mr-1.5 h-3.5 w-3.5" /> Review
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
            <DialogTitle>Review question objection</DialogTitle>
            <DialogDescription>
              {selected?.studentName} challenged question {selected?.questionId.slice(0, 8)}.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="rounded-md border bg-muted/30 p-3 text-sm">{selected?.claimText}</div>
            <Field label="Decision status" htmlFor="obj-status">
              <select id="obj-status" value={nextStatus} onChange={(e) => setNextStatus(e.target.value as typeof nextStatus)} className="h-10 w-full rounded-md border bg-background px-3 text-sm">
                <option value="under_review">Under review</option>
                <option value="accepted">Accepted (record amendment in Answer Keys tab)</option>
                <option value="rejected">Rejected</option>
                <option value="resolved">Resolved</option>
              </select>
            </Field>
            <Field label="Reviewer note" htmlFor="obj-note">
              <Textarea id="obj-note" value={reviewerNote} onChange={(e) => setReviewerNote(e.target.value)} placeholder="Internal review observations…" />
            </Field>
            <Field label="Committee decision (visible to student)" htmlFor="obj-decision">
              <Textarea id="obj-decision" value={committeeDecision} onChange={(e) => setCommitteeDecision(e.target.value)} placeholder="Final decision shown on student tracker…" />
            </Field>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSelected(null)}>Cancel</Button>
            <Button onClick={() => review.mutate()} disabled={review.isPending}>
              {review.isPending ? 'Saving…' : 'Save decision'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
