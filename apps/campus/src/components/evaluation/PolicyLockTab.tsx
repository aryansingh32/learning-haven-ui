import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Lock, Unlock } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/api/client';
import { EmptyState, ErrorNote, formatDateTime } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { EvaluationSkeleton, SELECT_CLS } from './EvalPrimitives';
import type { EvalPolicy, EvalRubricOption } from './types';

export function PolicyLockTab({
  orgId,
  assignmentId,
  rubrics,
  canEditPolicy,
  canLockGrades,
}: {
  orgId: string;
  assignmentId: string;
  rubrics: EvalRubricOption[];
  canEditPolicy: boolean;
  canLockGrades: boolean;
}) {
  const qc = useQueryClient();
  const [enforceBlind, setEnforceBlind] = useState(false);
  const [evaluatorsRequired, setEvaluatorsRequired] = useState(1);
  const [varianceThreshold, setVarianceThreshold] = useState(5);
  const [moderationRequired, setModerationRequired] = useState(false);
  const [rubricId, setRubricId] = useState<string>('');
  const [slaHours, setSlaHours] = useState(48);
  const [peerReviewEnabled, setPeerReviewEnabled] = useState(false);
  const [peerReviewsPerSubmission, setPeerReviewsPerSubmission] = useState(2);
  const [lockReason, setLockReason] = useState('');
  const [unlockReason, setUnlockReason] = useState('');
  const [unlockError, setUnlockError] = useState('');

  const policyQuery = useQuery({
    queryKey: ['eval-policy', orgId, assignmentId],
    queryFn: () => api<EvalPolicy>(`/orgs/${orgId}/evaluation/assignments/${assignmentId}/policy`),
    enabled: Boolean(assignmentId),
  });

  useEffect(() => {
    const p = policyQuery.data;
    if (!p) return;
    setEnforceBlind(p.enforceBlind);
    setEvaluatorsRequired(p.evaluatorsRequired);
    setVarianceThreshold(p.varianceThreshold);
    setModerationRequired(p.moderationRequired);
    setRubricId(p.rubricId ?? '');
    setSlaHours(p.slaHours);
    setPeerReviewEnabled(p.peerReviewEnabled);
    setPeerReviewsPerSubmission(p.peerReviewsPerSubmission);
  }, [policyQuery.data]);

  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ['eval-policy', orgId, assignmentId] });
    void qc.invalidateQueries({ queryKey: ['eval-options', orgId] });
    void qc.invalidateQueries({ queryKey: ['eval-scores', orgId, assignmentId] });
    void qc.invalidateQueries({ queryKey: ['eval-pending-queue', orgId] });
  };

  const savePolicy = useMutation({
    mutationFn: () =>
      api<EvalPolicy>(`/orgs/${orgId}/evaluation/assignments/${assignmentId}/policy`, {
        method: 'PUT',
        body: JSON.stringify({
          enforceBlind,
          evaluatorsRequired,
          varianceThreshold,
          moderationRequired,
          rubricId: rubricId || null,
          slaHours,
          peerReviewEnabled,
          peerReviewsPerSubmission,
        }),
      }),
    onSuccess: () => {
      toast.success('Evaluation policy saved.');
      invalidate();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const lockMutation = useMutation({
    mutationFn: () =>
      api<EvalPolicy>(`/orgs/${orgId}/evaluation/assignments/${assignmentId}/lock`, {
        method: 'POST',
        body: JSON.stringify(lockReason.trim().length >= 3 ? { reason: lockReason.trim() } : {}),
      }),
    onSuccess: () => {
      toast.success('Grades locked for this assignment.');
      setLockReason('');
      invalidate();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const unlockMutation = useMutation({
    mutationFn: () =>
      api<EvalPolicy>(`/orgs/${orgId}/evaluation/assignments/${assignmentId}/unlock`, {
        method: 'POST',
        body: JSON.stringify({ reason: unlockReason.trim() }),
      }),
    onSuccess: () => {
      toast.success('Grades unlocked and logged to audit ledger.');
      setUnlockReason('');
      setUnlockError('');
      invalidate();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!assignmentId) {
    return <EmptyState title="Select an assignment">Choose an assignment above to configure blind marking, multi-evaluator rules, and grade lock.</EmptyState>;
  }
  if (policyQuery.isLoading) return <EvaluationSkeleton rows={3} />;
  if (policyQuery.error) return <ErrorNote error={policyQuery.error} onRetry={() => void policyQuery.refetch()} />;

  const locked = Boolean(policyQuery.data?.gradeLocked);

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
      <Card className="lg:col-span-2">
        <CardHeader>
          <CardTitle className="text-base">Evaluation &amp; Blind Marking Policy</CardTitle>
          <CardDescription>
            When blind marking is enabled, the API masks student identities server-side regardless of client query parameters.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border p-3">
            <div>
              <Label htmlFor="policy-blind" className="text-sm font-medium">Enforce blind evaluation</Label>
              <p className="text-xs text-muted-foreground">Replaces student names, emails, and roll numbers with HMAC tokens.</p>
            </div>
            <Switch
              id="policy-blind"
              checked={enforceBlind}
              onCheckedChange={setEnforceBlind}
              disabled={!canEditPolicy}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border p-3">
            <div>
              <Label htmlFor="policy-mod" className="text-sm font-medium">Require moderation before release</Label>
              <p className="text-xs text-muted-foreground">Hold evaluator submissions until a moderator approves them.</p>
            </div>
            <Switch
              id="policy-mod"
              checked={moderationRequired}
              onCheckedChange={setModerationRequired}
              disabled={!canEditPolicy}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="policy-evals-req">Evaluators required (1–3 passes)</Label>
              <Input
                id="policy-evals-req"
                type="number"
                min={1}
                max={3}
                className="min-h-11 tabular-nums"
                value={evaluatorsRequired}
                onChange={(e) => setEvaluatorsRequired(Math.max(1, Math.min(3, Number(e.target.value) || 1)))}
                disabled={!canEditPolicy}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="policy-variance">Variance threshold (marks)</Label>
              <Input
                id="policy-variance"
                type="number"
                min={0}
                step="0.5"
                className="min-h-11 tabular-nums"
                value={varianceThreshold}
                onChange={(e) => setVarianceThreshold(Math.max(0, Number(e.target.value) || 0))}
                disabled={!canEditPolicy}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="policy-sla">SLA target (hours)</Label>
              <Input
                id="policy-sla"
                type="number"
                min={1}
                max={720}
                className="min-h-11 tabular-nums"
                value={slaHours}
                onChange={(e) => setSlaHours(Math.max(1, Math.min(720, Number(e.target.value) || 48)))}
                disabled={!canEditPolicy}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="policy-rubric">Default rubric</Label>
              <select
                id="policy-rubric"
                className={SELECT_CLS}
                value={rubricId}
                onChange={(e) => setRubricId(e.target.value)}
                disabled={!canEditPolicy}
              >
                <option value="">None linked</option>
                {rubrics.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} ({r.kind}, {r.totalMarks} marks)
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border p-3">
            <div>
              <Label htmlFor="policy-peer" className="text-sm font-medium">Enable peer assessment</Label>
              <p className="text-xs text-muted-foreground">Self-review is blocked both by the API and Postgres trigger.</p>
            </div>
            <div className="flex items-center gap-3">
              <Input
                aria-label="Peer reviews per submission"
                type="number"
                min={1}
                max={5}
                className="min-h-11 w-20 tabular-nums"
                value={peerReviewsPerSubmission}
                onChange={(e) => setPeerReviewsPerSubmission(Math.max(1, Math.min(5, Number(e.target.value) || 2)))}
                disabled={!canEditPolicy || !peerReviewEnabled}
              />
              <Switch
                id="policy-peer"
                checked={peerReviewEnabled}
                onCheckedChange={setPeerReviewEnabled}
                disabled={!canEditPolicy}
              />
            </div>
          </div>

          {canEditPolicy && (
            <Button
              type="button"
              className="min-h-11"
              onClick={() => savePolicy.mutate()}
              disabled={savePolicy.isPending}
            >
              {savePolicy.isPending ? 'Saving…' : 'Save policy'}
            </Button>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            {locked ? <Lock className="h-4 w-4 text-destructive" aria-hidden="true" /> : <Unlock className="h-4 w-4 text-success" aria-hidden="true" />}
            Grade Lock Control
          </CardTitle>
          <CardDescription>
            Database triggers block score and scorecard edits while locked. Unlock requires an exam controller or org manager plus an audit reason.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="rounded-md border bg-muted/30 p-3 text-sm">
            <p className="font-medium">{locked ? 'Grades are currently LOCKED' : 'Grades are currently UNLOCKED'}</p>
            {policyQuery.data?.lockedAt && (
              <p className="mt-1 text-xs text-muted-foreground">
                Last locked: {formatDateTime(policyQuery.data.lockedAt)}
                {policyQuery.data.lockReason ? ` — ${policyQuery.data.lockReason}` : ''}
              </p>
            )}
            {policyQuery.data?.unlockedAt && (
              <p className="mt-1 text-xs text-muted-foreground">
                Last unlocked: {formatDateTime(policyQuery.data.unlockedAt)}
                {policyQuery.data.unlockReason ? ` — ${policyQuery.data.unlockReason}` : ''}
              </p>
            )}
          </div>

          {!locked ? (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="lock-reason">Lock reason (optional)</Label>
                <Input
                  id="lock-reason"
                  className="min-h-11"
                  placeholder="Exam board approved final marks"
                  value={lockReason}
                  onChange={(e) => setLockReason(e.target.value)}
                  disabled={!canLockGrades}
                />
              </div>
              <Button
                type="button"
                variant="destructive"
                className="min-h-11 w-full gap-2"
                disabled={!canLockGrades || lockMutation.isPending}
                onClick={() => lockMutation.mutate()}
              >
                <Lock className="h-4 w-4" aria-hidden="true" />
                {lockMutation.isPending ? 'Locking…' : 'Lock grades'}
              </Button>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="unlock-reason">Unlock reason (required)</Label>
                <Textarea
                  id="unlock-reason"
                  placeholder="Document approval for re-evaluation…"
                  value={unlockReason}
                  aria-invalid={Boolean(unlockError)}
                  aria-describedby={unlockError ? 'unlock-reason-err' : undefined}
                  onChange={(e) => {
                    setUnlockReason(e.target.value);
                    if (unlockError) setUnlockError('');
                  }}
                  disabled={!canLockGrades}
                />
                {unlockError && (
                  <p id="unlock-reason-err" className="text-xs text-destructive" role="alert">
                    {unlockError}
                  </p>
                )}
              </div>
              <Button
                type="button"
                variant="outline"
                className="min-h-11 w-full gap-2"
                disabled={!canLockGrades || unlockMutation.isPending}
                onClick={() => {
                  if (unlockReason.trim().length < 3) {
                    setUnlockError('Provide an unlock reason of at least 3 characters.');
                    return;
                  }
                  unlockMutation.mutate();
                }}
              >
                <Unlock className="h-4 w-4" aria-hidden="true" />
                {unlockMutation.isPending ? 'Unlocking…' : 'Unlock grades'}
              </Button>
            </div>
          )}

          {!canLockGrades && (
            <p className="text-xs text-muted-foreground">
              Only Exam Controllers or Organization Managers can lock or unlock grades.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
