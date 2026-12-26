import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/api/client';
import { EmptyState, ErrorNote } from '@/components/common';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { EvaluationSkeleton, ScoreStatusBadge, SELECT_CLS } from './EvalPrimitives';
import type { AssignmentScoresResponse, EvalPersonOption, EvaluatorAssignmentRow } from './types';

export function MultiEvaluatorTab({
  orgId,
  assignmentId,
  evaluators,
  canAssign,
  canScore,
}: {
  orgId: string;
  assignmentId: string;
  evaluators: EvalPersonOption[];
  canAssign: boolean;
  canScore: boolean;
}) {
  const qc = useQueryClient();
  const [attemptId, setAttemptId] = useState('');
  const [evaluatorId, setEvaluatorId] = useState('');
  const [passNumber, setPassNumber] = useState(1);

  const [scoreAttemptId, setScoreAttemptId] = useState('');
  const [scoreQuestionId, setScoreQuestionId] = useState('');
  const [scorePass, setScorePass] = useState(1);
  const [scoreMarks, setScoreMarks] = useState('');
  const [scoreFeedback, setScoreFeedback] = useState('');

  const [recAttemptId, setRecAttemptId] = useState('');
  const [recQuestionId, setRecQuestionId] = useState('');
  const [recStrategy, setRecStrategy] = useState<'average' | 'highest' | 'latest' | 'manual'>('average');
  const [recManualMarks, setRecManualMarks] = useState('');
  const [recReason, setRecReason] = useState('');

  const evalsQuery = useQuery({
    queryKey: ['eval-evaluators', orgId, assignmentId],
    queryFn: () =>
      api<{ enforceBlind: boolean; evaluatorsRequired: number; gradeLocked: boolean; assignments: EvaluatorAssignmentRow[] }>(
        `/orgs/${orgId}/evaluation/assignments/${assignmentId}/evaluators`
      ),
    enabled: Boolean(assignmentId),
  });

  const scoresQuery = useQuery({
    queryKey: ['eval-scores', orgId, assignmentId],
    queryFn: () => api<AssignmentScoresResponse>(`/orgs/${orgId}/evaluation/assignments/${assignmentId}/scores`),
    enabled: Boolean(assignmentId),
  });

  const refreshAll = () => {
    void qc.invalidateQueries({ queryKey: ['eval-evaluators', orgId, assignmentId] });
    void qc.invalidateQueries({ queryKey: ['eval-scores', orgId, assignmentId] });
    void qc.invalidateQueries({ queryKey: ['eval-adjustments', orgId, assignmentId] });
    void qc.invalidateQueries({ queryKey: ['eval-pending-queue', orgId] });
  };

  const assignMutation = useMutation({
    mutationFn: () =>
      api(`/orgs/${orgId}/evaluation/assignments/${assignmentId}/evaluators`, {
        method: 'POST',
        body: JSON.stringify({ assignments: [{ attemptId, evaluatorId, passNumber }] }),
      }),
    onSuccess: () => {
      toast.success('Evaluator assigned to pass.');
      refreshAll();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const scoreMutation = useMutation({
    mutationFn: () =>
      api(`/orgs/${orgId}/evaluation/assignments/${assignmentId}/scores`, {
        method: 'POST',
        body: JSON.stringify({
          attemptId: scoreAttemptId,
          questionId: scoreQuestionId,
          passNumber: scorePass,
          marks: Number(scoreMarks),
          feedback: scoreFeedback.trim() || null,
          status: 'submitted',
        }),
      }),
    onSuccess: () => {
      toast.success('Pass score recorded.');
      setScoreMarks('');
      setScoreFeedback('');
      refreshAll();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const reconcileMutation = useMutation({
    mutationFn: () =>
      api<{ reconciledMarks?: number }>(`/orgs/${orgId}/evaluation/assignments/${assignmentId}/reconcile`, {
        method: 'POST',
        body: JSON.stringify({
          attemptId: recAttemptId,
          questionId: recQuestionId,
          strategy: recStrategy,
          ...(recStrategy === 'manual' ? { manualMarks: Number(recManualMarks) } : {}),
          reason: recReason.trim(),
        }),
      }),
    onSuccess: (res: { reconciledMarks?: number }) => {
      toast.success(`Reconciled marks to ${res.reconciledMarks ?? ''}.`);
      setRecReason('');
      refreshAll();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!assignmentId) {
    return <EmptyState title="Select an assignment">Pick an assignment to manage multi-pass evaluators, enter scores, and reconcile variance.</EmptyState>;
  }
  if (scoresQuery.isLoading || evalsQuery.isLoading) return <EvaluationSkeleton rows={5} />;
  if (scoresQuery.error) return <ErrorNote error={scoresQuery.error} onRetry={refreshAll} />;
  if (evalsQuery.error) return <ErrorNote error={evalsQuery.error} onRetry={refreshAll} />;

  const data = scoresQuery.data!;
  const locked = data.gradeLocked;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        {canAssign && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Assign Evaluator Pass</CardTitle>
              <CardDescription>Same evaluator cannot hold two passes on one attempt.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="space-y-1">
                <Label htmlFor="me-attempt">Submission</Label>
                <select id="me-attempt" className={SELECT_CLS} value={attemptId} onChange={(e) => setAttemptId(e.target.value)} disabled={locked}>
                  <option value="">Choose submission</option>
                  {data.attempts.map((a) => (
                    <option key={a.attemptId} value={a.attemptId}>
                      {a.studentLabel}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="me-eval">Evaluator</Label>
                <select id="me-eval" className={SELECT_CLS} value={evaluatorId} onChange={(e) => setEvaluatorId(e.target.value)} disabled={locked}>
                  <option value="">Choose evaluator</option>
                  {evaluators.map((ev) => (
                    <option key={ev.userId} value={ev.userId}>
                      {ev.name} ({ev.role})
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="me-pass">Pass (1–3)</Label>
                <Input id="me-pass" type="number" min={1} max={3} className="min-h-11 tabular-nums" value={passNumber} onChange={(e) => setPassNumber(Math.max(1, Math.min(3, Number(e.target.value) || 1)))} disabled={locked} />
              </div>
              <Button type="button" className="min-h-11 w-full" disabled={locked || !attemptId || !evaluatorId || assignMutation.isPending} onClick={() => assignMutation.mutate()}>
                Assign pass
              </Button>
            </CardContent>
          </Card>
        )}

        {canScore && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Record Pass Score</CardTitle>
              <CardDescription>Saves evaluator marks for pass 1, 2, or 3.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="space-y-1">
                <Label htmlFor="sc-attempt">Submission</Label>
                <select id="sc-attempt" className={SELECT_CLS} value={scoreAttemptId} onChange={(e) => setScoreAttemptId(e.target.value)} disabled={locked}>
                  <option value="">Choose submission</option>
                  {data.attempts.map((a) => (
                    <option key={a.attemptId} value={a.attemptId}>{a.studentLabel}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="sc-question">Question</Label>
                <select id="sc-question" className={SELECT_CLS} value={scoreQuestionId} onChange={(e) => setScoreQuestionId(e.target.value)} disabled={locked}>
                  <option value="">Choose question</option>
                  {data.questions.map((q) => (
                    <option key={q.id} value={q.id}>[{q.maxMarks}m] {q.body.slice(0, 60)}</option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label htmlFor="sc-pass">Pass</Label>
                  <Input id="sc-pass" type="number" min={1} max={3} className="min-h-11 tabular-nums" value={scorePass} onChange={(e) => setScorePass(Math.max(1, Math.min(3, Number(e.target.value) || 1)))} disabled={locked} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="sc-marks">Marks</Label>
                  <Input id="sc-marks" type="number" min={0} step="0.5" className="min-h-11 tabular-nums" value={scoreMarks} onChange={(e) => setScoreMarks(e.target.value)} disabled={locked} />
                </div>
              </div>
              <div className="space-y-1">
                <Label htmlFor="sc-feedback">Feedback (optional)</Label>
                <Input id="sc-feedback" className="min-h-11" value={scoreFeedback} onChange={(e) => setScoreFeedback(e.target.value)} disabled={locked} />
              </div>
              <Button type="button" className="min-h-11 w-full" disabled={locked || !scoreAttemptId || !scoreQuestionId || scoreMarks === '' || scoreMutation.isPending} onClick={() => scoreMutation.mutate()}>
                Submit pass score
              </Button>
            </CardContent>
          </Card>
        )}

        {canAssign && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Reconcile Variance</CardTitle>
              <CardDescription>Threshold: {data.varianceThreshold} marks. Writes immutable adjustment audit row.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="space-y-1">
                <Label htmlFor="rc-attempt">Submission</Label>
                <select id="rc-attempt" className={SELECT_CLS} value={recAttemptId} onChange={(e) => setRecAttemptId(e.target.value)} disabled={locked}>
                  <option value="">Choose submission</option>
                  {data.attempts.map((a) => (
                    <option key={a.attemptId} value={a.attemptId}>
                      {a.studentLabel} {a.varianceExceeded ? `(Δ ${a.variance}!)` : ''}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="rc-question">Question</Label>
                <select id="rc-question" className={SELECT_CLS} value={recQuestionId} onChange={(e) => setRecQuestionId(e.target.value)} disabled={locked}>
                  <option value="">Choose question</option>
                  {data.questions.map((q) => (
                    <option key={q.id} value={q.id}>[{q.maxMarks}m] {q.body.slice(0, 60)}</option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label htmlFor="rc-strategy">Strategy</Label>
                  <select id="rc-strategy" className={SELECT_CLS} value={recStrategy} onChange={(e) => setRecStrategy(e.target.value as typeof recStrategy)} disabled={locked}>
                    <option value="average">Average</option>
                    <option value="highest">Highest</option>
                    <option value="latest">Latest</option>
                    <option value="manual">Manual</option>
                  </select>
                </div>
                {recStrategy === 'manual' && (
                  <div className="space-y-1">
                    <Label htmlFor="rc-manual">Marks</Label>
                    <Input id="rc-manual" type="number" min={0} step="0.5" className="min-h-11 tabular-nums" value={recManualMarks} onChange={(e) => setRecManualMarks(e.target.value)} disabled={locked} />
                  </div>
                )}
              </div>
              <div className="space-y-1">
                <Label htmlFor="rc-reason">Reason (required)</Label>
                <Input id="rc-reason" className="min-h-11" placeholder="Panel resolved variance" value={recReason} onChange={(e) => setRecReason(e.target.value)} disabled={locked} />
              </div>
              <Button type="button" className="min-h-11 w-full" disabled={locked || !recAttemptId || !recQuestionId || recReason.trim().length < 3 || reconcileMutation.isPending} onClick={() => reconcileMutation.mutate()}>
                Reconcile &amp; sync
              </Button>
            </CardContent>
          </Card>
        )}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Submissions &amp; Pass Variance Matrix</CardTitle>
          <CardDescription>
            {data.enforceBlind ? 'Blind evaluation is enforced server-side. Student identities are replaced with HMAC tokens.' : 'Showing student identifiers per policy.'}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {data.attempts.length === 0 ? (
            <EmptyState title="No submissions yet">Student attempts for this assignment will appear here.</EmptyState>
          ) : (
            <div className="overflow-x-auto rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Submission</TableHead>
                    <TableHead className="text-right">Pass 1</TableHead>
                    <TableHead className="text-right">Pass 2</TableHead>
                    <TableHead className="text-right">Pass 3</TableHead>
                    <TableHead className="text-right">Variance</TableHead>
                    <TableHead className="text-right">Current Score</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.attempts.map((a) => (
                    <TableRow key={a.attemptId}>
                      <TableCell>
                        <div className="font-mono text-xs">{a.studentLabel}</div>
                        {!a.blinded && a.rollNumber && <div className="text-xs text-muted-foreground">{a.rollNumber}</div>}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{a.passTotals['1'] ?? '—'}</TableCell>
                      <TableCell className="text-right tabular-nums">{a.passTotals['2'] ?? '—'}</TableCell>
                      <TableCell className="text-right tabular-nums">{a.passTotals['3'] ?? '—'}</TableCell>
                      <TableCell className="text-right tabular-nums">
                        {a.varianceExceeded ? (
                          <Badge variant="destructive" className="gap-1">
                            <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                            Δ {a.variance}
                          </Badge>
                        ) : (
                          <span>{a.variance}</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right font-medium tabular-nums">
                        {a.score ?? '—'} / {a.totalMarks}
                      </TableCell>
                      <TableCell>
                        <ScoreStatusBadge status={a.gradingStatus} />
                      </TableCell>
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
