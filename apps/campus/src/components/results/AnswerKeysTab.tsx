import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { KeyRound, RefreshCw, ShieldCheck } from 'lucide-react';
import { api, post } from '@/api/client';
import { EmptyState, ErrorNote, Field, formatDateTime, Loading, toLocalInput } from '@/components/common';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { AMENDMENT_ACTION_LABEL } from './ResultsPrimitives';
import type { AssignmentKeysPayload, ResultsOptions } from './types';

export function AnswerKeysTab({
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
  const [releaseKind, setReleaseKind] = useState<'provisional' | 'final'>('provisional');
  const [deadline, setDeadline] = useState(toLocalInput(new Date(Date.now() + 72 * 3600 * 1000)));
  const [releaseNotes, setReleaseNotes] = useState('');

  const [questionId, setQuestionId] = useState('');
  const [action, setAction] = useState<'correct_key' | 'withdraw_full_marks' | 'withdraw_drop_total' | 'bonus_marks'>('correct_key');
  const [correctOptionsText, setCorrectOptionsText] = useState('');
  const [natAnswer, setNatAnswer] = useState('');
  const [bonusMarks, setBonusMarks] = useState('');
  const [amendReason, setAmendReason] = useState('');

  const keys = useQuery({
    queryKey: ['results-keys', orgId, assignmentId],
    queryFn: () => api<AssignmentKeysPayload>(`/orgs/${orgId}/results/assignments/${assignmentId}/keys`),
    enabled: Boolean(orgId && assignmentId),
  });

  const release = useMutation({
    mutationFn: () =>
      post(`/orgs/${orgId}/results/assignments/${assignmentId}/keys/release`, {
        kind: releaseKind,
        objectionDeadline: releaseKind === 'provisional' && deadline ? new Date(deadline).toISOString() : null,
        notes: releaseNotes.trim() || null,
      }),
    onSuccess: () => {
      toast.success(`${releaseKind === 'provisional' ? 'Provisional' : 'Final'} answer key released`);
      void qc.invalidateQueries({ queryKey: ['results-keys', orgId, assignmentId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const amend = useMutation({
    mutationFn: () => {
      const amendedKey: Record<string, unknown> = {};
      if (action === 'correct_key') {
        const opts = correctOptionsText.split(',').map((s) => s.trim()).filter(Boolean);
        if (opts.length) amendedKey.correct_options = opts;
        if (natAnswer.trim() !== '') amendedKey.nat_answer = Number(natAnswer);
      } else if (action === 'bonus_marks') {
        amendedKey.bonus = Number(bonusMarks);
      }
      return post(`/orgs/${orgId}/results/assignments/${assignmentId}/keys/amend`, {
        questionId,
        action,
        amendedKey,
        reason: amendReason.trim(),
      });
    },
    onSuccess: () => {
      toast.success('Immutable amendment recorded');
      setAmendReason('');
      setCorrectOptionsText('');
      setNatAnswer('');
      setBonusMarks('');
      void qc.invalidateQueries({ queryKey: ['results-keys', orgId, assignmentId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const rescore = useMutation({
    mutationFn: () =>
      post<{ count: number; amendmentsApplied: number }>(
        `/orgs/${orgId}/results/assignments/${assignmentId}/rescore-with-amendments`,
        {}
      ),
    onSuccess: (r) => {
      toast.success(`Rescored ${r.count} candidate(s) with ${r.amendmentsApplied} amendment(s) (snapshots untouched)`);
      void qc.invalidateQueries({ queryKey: ['results-summary', orgId, assignmentId] });
      void qc.invalidateQueries({ queryKey: ['results-history', orgId, assignmentId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">Answer keys &amp; immutable amendments</h2>
          <p className="text-sm text-muted-foreground">Release provisional or final keys and record key amendments without mutating original attempt snapshots.</p>
        </div>
        <select
          aria-label="Select assignment"
          value={assignmentId}
          onChange={(e) => { onAssignmentChange(e.target.value); setQuestionId(''); }}
          className="h-10 min-w-[240px] rounded-md border bg-background px-3 text-sm"
        >
          <option value="">Select assignment…</option>
          {options.assignments.map((a) => <option key={a.id} value={a.id}>{a.title}</option>)}
        </select>
      </div>

      {!assignmentId ? (
        <EmptyState title="Select an assignment">Pick an assignment to manage provisional/final answer keys and amendments.</EmptyState>
      ) : keys.isLoading ? (
        <Loading />
      ) : keys.error ? (
        <ErrorNote error={keys.error} onRetry={() => void keys.refetch()} />
      ) : (
        <div className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-2 text-sm font-semibold">
                  <KeyRound className="h-4 w-4 text-primary" /> Key release status
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {keys.data?.releases.length ? (
                  <div className="space-y-2">
                    {keys.data.releases.map((r) => (
                      <div key={r.id} className="rounded-md border p-3 text-sm">
                        <div className="flex items-center justify-between gap-2">
                          <Badge variant={r.kind === 'final' ? 'success' : 'warning'}>
                            {r.kind === 'final' ? 'Final key' : 'Provisional key'}
                          </Badge>
                          <span className="text-xs text-muted-foreground">{formatDateTime(r.releasedAt)}</span>
                        </div>
                        {r.objectionDeadline && (
                          <p className="mt-1 text-xs text-muted-foreground">Objection deadline: {formatDateTime(r.objectionDeadline)}</p>
                        )}
                        {r.notes && <p className="mt-1 text-xs text-muted-foreground">{r.notes}</p>}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">No answer keys released yet. Students cannot view response-sheet keys until released.</p>
                )}

                {canGrade && (
                  <div className="space-y-3 border-t pt-3">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field label="Release kind" htmlFor="ak-kind">
                        <select id="ak-kind" value={releaseKind} onChange={(e) => setReleaseKind(e.target.value as 'provisional' | 'final')} className="h-10 w-full rounded-md border bg-background px-3 text-sm">
                          <option value="provisional">Provisional</option>
                          <option value="final">Final</option>
                        </select>
                      </Field>
                      {releaseKind === 'provisional' && (
                        <Field label="Objection deadline" htmlFor="ak-deadline">
                          <Input id="ak-deadline" type="datetime-local" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
                        </Field>
                      )}
                    </div>
                    <Field label="Release notes" htmlFor="ak-notes">
                      <Input id="ak-notes" value={releaseNotes} onChange={(e) => setReleaseNotes(e.target.value)} placeholder="Optional instructions for students" />
                    </Field>
                    <Button size="sm" onClick={() => release.mutate()} disabled={release.isPending}>
                      {release.isPending ? 'Releasing…' : `Release ${releaseKind} key`}
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>

            {canGrade && (
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="flex items-center gap-2 text-sm font-semibold">
                    <ShieldCheck className="h-4 w-4 text-primary" /> Record immutable amendment
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <Field label="Question" htmlFor="am-q">
                    <select id="am-q" value={questionId} onChange={(e) => setQuestionId(e.target.value)} className="h-10 w-full rounded-md border bg-background px-3 text-sm">
                      <option value="">Select question…</option>
                      {keys.data?.questions.map((q) => (
                        <option key={q.id} value={q.id}>Q{q.sortOrder + 1} ({q.type.toUpperCase()}, {q.marks}m) — {q.body.slice(0, 60)}</option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Amendment action" htmlFor="am-action">
                    <select id="am-action" value={action} onChange={(e) => setAction(e.target.value as typeof action)} className="h-10 w-full rounded-md border bg-background px-3 text-sm">
                      <option value="correct_key">Correct answer key</option>
                      <option value="withdraw_full_marks">Withdraw question (award full marks)</option>
                      <option value="withdraw_drop_total">Withdraw question (drop from total marks)</option>
                      <option value="bonus_marks">Award bonus marks</option>
                    </select>
                  </Field>
                  {action === 'correct_key' && (
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field label="Correct option IDs (comma-separated)" htmlFor="am-opts">
                        <Input id="am-opts" value={correctOptionsText} onChange={(e) => setCorrectOptionsText(e.target.value)} placeholder="e.g. b or a,c" />
                      </Field>
                      <Field label="Or NAT answer" htmlFor="am-nat">
                        <Input id="am-nat" type="number" step="any" value={natAnswer} onChange={(e) => setNatAnswer(e.target.value)} placeholder="Numeric value" />
                      </Field>
                    </div>
                  )}
                  {action === 'bonus_marks' && (
                    <Field label="Bonus marks" htmlFor="am-bonus">
                      <Input id="am-bonus" type="number" step="0.25" min={0.25} value={bonusMarks} onChange={(e) => setBonusMarks(e.target.value)} placeholder="e.g. 1" />
                    </Field>
                  )}
                  <Field label="Committee reason (required, immutable)" htmlFor="am-reason">
                    <Textarea id="am-reason" value={amendReason} onChange={(e) => setAmendReason(e.target.value)} placeholder="Justification recorded permanently in amendment log." />
                  </Field>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" onClick={() => amend.mutate()} disabled={!questionId || amendReason.trim().length < 3 || amend.isPending}>
                      {amend.isPending ? 'Saving…' : 'Append amendment'}
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => rescore.mutate()} disabled={rescore.isPending}>
                      <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${rescore.isPending ? 'animate-spin' : ''}`} />
                      Rescore with amendments
                    </Button>
                  </div>
                </CardContent>
              </Card>
            )}
          </div>

          <Card>
            <CardHeader className="pb-2"><CardTitle className="text-sm font-semibold">Amendment log (immutable)</CardTitle></CardHeader>
            <CardContent className="overflow-x-auto p-0">
              {!keys.data?.amendments.length ? (
                <p className="p-4 text-sm text-muted-foreground">No amendments have been appended for this exam.</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Recorded</TableHead>
                      <TableHead>Action</TableHead>
                      <TableHead>Question</TableHead>
                      <TableHead>Payload</TableHead>
                      <TableHead>Reason</TableHead>
                      <TableHead>Approved by</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {keys.data.amendments.map((a) => (
                      <TableRow key={a.id}>
                        <TableCell className="text-xs text-muted-foreground whitespace-nowrap">{formatDateTime(a.createdAt)}</TableCell>
                        <TableCell><Badge variant="secondary">{AMENDMENT_ACTION_LABEL[a.action] ?? a.action}</Badge></TableCell>
                        <TableCell className="font-mono text-xs">{a.questionId.slice(0, 8)}</TableCell>
                        <TableCell className="font-mono text-xs">{JSON.stringify(a.amendedKey)}</TableCell>
                        <TableCell className="max-w-sm text-xs">{a.reason}</TableCell>
                        <TableCell className="text-xs">{a.approvedByName ?? '—'}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
