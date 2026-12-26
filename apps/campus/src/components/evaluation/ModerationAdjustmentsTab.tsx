import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api } from '@/api/client';
import { EmptyState, ErrorNote, formatDateTime } from '@/components/common';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { EvaluationSkeleton, SELECT_CLS } from './EvalPrimitives';
import type { AdjustmentRow, AssignmentScoresResponse } from './types';

export function ModerationAdjustmentsTab({
  orgId,
  assignmentId,
  canModerate,
  canAdjust,
}: {
  orgId: string;
  assignmentId: string;
  canModerate: boolean;
  canAdjust: boolean;
}) {
  const qc = useQueryClient();
  const [attemptId, setAttemptId] = useState('');
  const [questionId, setQuestionId] = useState('');
  const [marks, setMarks] = useState('');
  const [reason, setReason] = useState('');
  const [action, setAction] = useState<'moderate' | 'approve' | 'return_to_draft'>('approve');
  const [reasonError, setReasonError] = useState('');

  const scoresQuery = useQuery({
    queryKey: ['eval-scores', orgId, assignmentId],
    queryFn: () => api<AssignmentScoresResponse>(`/orgs/${orgId}/evaluation/assignments/${assignmentId}/scores`),
    enabled: Boolean(assignmentId),
  });

  const adjQuery = useQuery({
    queryKey: ['eval-adjustments', orgId, assignmentId],
    queryFn: () => api<{ enforceBlind: boolean; adjustments: AdjustmentRow[] }>(`/orgs/${orgId}/evaluation/assignments/${assignmentId}/adjustments`),
    enabled: Boolean(assignmentId),
  });

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['eval-adjustments', orgId, assignmentId] });
    void qc.invalidateQueries({ queryKey: ['eval-scores', orgId, assignmentId] });
  };

  const moderateMutation = useMutation({
    mutationFn: () =>
      api(`/orgs/${orgId}/evaluation/assignments/${assignmentId}/moderate`, {
        method: 'POST',
        body: JSON.stringify({
          action,
          attemptId,
          ...(questionId ? { questionId } : {}),
          ...(marks !== '' ? { adjustedMarks: Number(marks) } : {}),
          reason: reason.trim(),
        }),
      }),
    onSuccess: () => {
      toast.success(`Moderation action "${action}" recorded.`);
      setReason('');
      setMarks('');
      setReasonError('');
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const adjustMutation = useMutation({
    mutationFn: () =>
      api(`/orgs/${orgId}/evaluation/attempts/${attemptId}/adjust`, {
        method: 'POST',
        body: JSON.stringify({
          questionId,
          newMarks: Number(marks),
          reason: reason.trim(),
        }),
      }),
    onSuccess: () => {
      toast.success('Manual marks adjustment saved to immutable ledger.');
      setReason('');
      setMarks('');
      setReasonError('');
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!assignmentId) {
    return <EmptyState title="Select an assignment">Pick an assignment to moderate scores, make audited adjustments, and review the immutable ledger.</EmptyState>;
  }
  if (scoresQuery.isLoading || adjQuery.isLoading) return <EvaluationSkeleton rows={4} />;
  if (scoresQuery.error) return <ErrorNote error={scoresQuery.error} onRetry={refresh} />;
  if (adjQuery.error) return <ErrorNote error={adjQuery.error} onRetry={refresh} />;

  const locked = Boolean(scoresQuery.data?.gradeLocked);
  const attempts = scoresQuery.data?.attempts ?? [];
  const questions = scoresQuery.data?.questions ?? [];

  const validateReason = () => {
    if (reason.trim().length < 3) {
      setReasonError('Enter a clear reason (at least 3 characters).');
      return false;
    }
    setReasonError('');
    return true;
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
      {(canModerate || canAdjust) && (
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">Moderate or Adjust Marks</CardTitle>
            <CardDescription>Every marks change requires a mandatory reason and writes an append-only audit entry.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="mod-attempt">Submission</Label>
              <select id="mod-attempt" className={SELECT_CLS} value={attemptId} onChange={(e) => setAttemptId(e.target.value)} disabled={locked}>
                <option value="">Choose submission</option>
                {attempts.map((a) => (
                  <option key={a.attemptId} value={a.attemptId}>{a.studentLabel}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="mod-question">Question</Label>
              <select id="mod-question" className={SELECT_CLS} value={questionId} onChange={(e) => setQuestionId(e.target.value)} disabled={locked}>
                <option value="">All / optional for status-only</option>
                {questions.map((q) => (
                  <option key={q.id} value={q.id}>[{q.maxMarks}m] {q.body.slice(0, 60)}</option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="mod-action">Workflow action</Label>
                <select id="mod-action" className={SELECT_CLS} value={action} onChange={(e) => setAction(e.target.value as typeof action)} disabled={locked || !canModerate}>
                  <option value="approve">Approve</option>
                  <option value="moderate">Mark moderated</option>
                  <option value="return_to_draft">Return to draft</option>
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="mod-marks">New marks</Label>
                <Input id="mod-marks" type="number" min={0} step="0.5" className="min-h-11 tabular-nums" value={marks} onChange={(e) => setMarks(e.target.value)} disabled={locked} />
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="mod-reason">Reason (required)</Label>
              <Input
                id="mod-reason"
                className="min-h-11"
                placeholder="Re-checked step derivation"
                value={reason}
                aria-invalid={Boolean(reasonError)}
                aria-describedby={reasonError ? 'mod-reason-err' : undefined}
                onChange={(e) => {
                  setReason(e.target.value);
                  if (reasonError) setReasonError('');
                }}
                disabled={locked}
              />
              {reasonError && (
                <p id="mod-reason-err" className="text-xs text-destructive" role="alert">
                  {reasonError}
                </p>
              )}
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              {canModerate && (
                <Button
                  type="button"
                  className="min-h-11 flex-1"
                  disabled={locked || !attemptId || moderateMutation.isPending}
                  onClick={() => validateReason() && moderateMutation.mutate()}
                >
                  Apply moderation
                </Button>
              )}
              {canAdjust && (
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11 flex-1"
                  disabled={locked || !attemptId || !questionId || marks === '' || adjustMutation.isPending}
                  onClick={() => validateReason() && adjustMutation.mutate()}
                >
                  Direct adjustment
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      <Card className={canModerate || canAdjust ? 'lg:col-span-3' : 'lg:col-span-5'}>
        <CardHeader>
          <CardTitle className="text-base">Immutable Adjustment Ledger</CardTitle>
          <CardDescription>Protected by database immutability trigger (`UPDATE` and `DELETE` blocked).</CardDescription>
        </CardHeader>
        <CardContent>
          {!adjQuery.data?.adjustments.length ? (
            <EmptyState title="No adjustments logged">Reconciliations, moderations, CSV imports, and unlocks will appear here.</EmptyState>
          ) : (
            <div className="overflow-x-auto rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>When</TableHead>
                    <TableHead>Submission</TableHead>
                    <TableHead>Kind</TableHead>
                    <TableHead className="text-right">Old → New</TableHead>
                    <TableHead>Actor</TableHead>
                    <TableHead>Reason</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {adjQuery.data.adjustments.map((row) => (
                    <TableRow key={row.id}>
                      <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{formatDateTime(row.createdAt)}</TableCell>
                      <TableCell className="font-mono text-xs">{row.studentLabel}</TableCell>
                      <TableCell><Badge variant="outline">{row.adjustmentKind.replace(/_/g, ' ')}</Badge></TableCell>
                      <TableCell className="text-right font-mono text-sm tabular-nums">
                        {row.oldMarks ?? '—'} → {row.newMarks}
                      </TableCell>
                      <TableCell className="text-xs">{row.actorName}</TableCell>
                      <TableCell className="max-w-[220px] truncate text-xs text-muted-foreground" title={row.reason}>{row.reason}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
