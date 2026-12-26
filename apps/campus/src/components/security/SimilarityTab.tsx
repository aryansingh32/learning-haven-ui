import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { GitCompare, Play } from 'lucide-react';
import { toast } from 'sonner';
import { api, patch, post } from '@/api/client';
import { EmptyState, ErrorNote, formatDateTime, Loading } from '@/components/common';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import type { AnswerRevisionRow, SimilarityJobRow, SimilarityPairRow } from './types';

export function SimilarityTab({
  orgId,
  assignmentId,
  canWrite,
}: {
  orgId: string;
  assignmentId: string;
  canWrite: boolean;
}) {
  const qc = useQueryClient();
  const [compareScope, setCompareScope] = useState<'within_assignment' | 'cross_batch' | 'historical'>('within_assignment');
  const [kind, setKind] = useState<'code' | 'written' | 'answers'>('code');
  const [threshold, setThreshold] = useState('70');
  const [activePair, setActivePair] = useState<SimilarityPairRow | null>(null);
  const [reviewerNote, setReviewerNote] = useState('');

  const jobsQuery = useQuery({
    queryKey: ['security-sim-jobs', orgId, assignmentId],
    queryFn: () =>
      api<{ jobs: SimilarityJobRow[] }>(`/orgs/${orgId}/security/assignments/${assignmentId}/similarity/jobs`),
    enabled: Boolean(assignmentId),
  });

  const pairsQuery = useQuery({
    queryKey: ['security-sim-pairs', orgId, assignmentId],
    queryFn: () =>
      api<{ pairs: SimilarityPairRow[] }>(`/orgs/${orgId}/security/assignments/${assignmentId}/similarity/pairs`),
    enabled: Boolean(assignmentId),
  });

  const revisionsQuery = useQuery({
    queryKey: ['security-revisions', orgId, assignmentId],
    queryFn: () =>
      api<{ revisions: AnswerRevisionRow[] }>(`/orgs/${orgId}/security/assignments/${assignmentId}/revisions?largeOnly=false`),
    enabled: Boolean(assignmentId),
  });

  const runMut = useMutation({
    mutationFn: () =>
      post<{ pairsFlagged: number }>(`/orgs/${orgId}/security/assignments/${assignmentId}/similarity/run`, {
        compareScope,
        kind,
        threshold: Math.max(40, Math.min(100, Number(threshold) || 70)),
      }),
    onSuccess: (res) => {
      toast.success(`Scan finished · ${res.pairsFlagged} pair(s) flagged for human review.`);
      void qc.invalidateQueries({ queryKey: ['security-sim-jobs', orgId, assignmentId] });
      void qc.invalidateQueries({ queryKey: ['security-sim-pairs', orgId, assignmentId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const reviewMut = useMutation({
    mutationFn: (v: { pairId: string; status: 'dismissed' | 'escalated'; createIncident: boolean }) =>
      patch<{ incidentId: string | null }>(`/orgs/${orgId}/security/similarity/pairs/${v.pairId}/review`, {
        reviewStatus: v.status,
        reviewerNote: reviewerNote.trim() || undefined,
        createIncident: v.createIncident,
      }),
    onSuccess: (res) => {
      toast.success(
        res.incidentId
          ? 'Pair escalated and linked incident created.'
          : 'Similarity pair review saved.',
      );
      setActivePair(null);
      setReviewerNote('');
      void qc.invalidateQueries({ queryKey: ['security-sim-pairs', orgId, assignmentId] });
      void qc.invalidateQueries({ queryKey: ['security-incidents', orgId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!assignmentId) {
    return <EmptyState title="Select an assignment">Pick an assignment to run internal code and written similarity checks.</EmptyState>;
  }

  return (
    <div className="space-y-5">
      <div className="rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm">
        Internal cross-student, cross-batch, and historical comparison only (zero external plagiarism corpus).
        All scores are triage evidence for human review — never an automatic cheating verdict.
      </div>

      {canWrite && (
        <form
          className="flex flex-wrap items-end gap-3 rounded-lg border bg-card p-4"
          onSubmit={(e) => {
            e.preventDefault();
            runMut.mutate();
          }}
        >
          <div className="space-y-1">
            <Label htmlFor="sim-kind">Check type</Label>
            <select
              id="sim-kind"
              value={kind}
              onChange={(e) => setKind(e.target.value as 'code' | 'written' | 'answers')}
              className="min-h-11 rounded-md border bg-background px-3 text-sm"
            >
              <option value="code">Code (AST-lite + winnowing)</option>
              <option value="written">Written (shingles + cosine + SHA-256)</option>
              <option value="answers">Wrong-answer &amp; timing clusters</option>
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="sim-scope">Compare scope</Label>
            <select
              id="sim-scope"
              value={compareScope}
              onChange={(e) => setCompareScope(e.target.value as 'within_assignment' | 'cross_batch' | 'historical')}
              className="min-h-11 rounded-md border bg-background px-3 text-sm"
            >
              <option value="within_assignment">Within assignment</option>
              <option value="cross_batch">Cross-batch (same paper)</option>
              <option value="historical">Historical (org archive)</option>
            </select>
          </div>
          <div className="w-28 space-y-1">
            <Label htmlFor="sim-threshold">Min %</Label>
            <Input
              id="sim-threshold"
              type="number"
              min={40}
              max={100}
              value={threshold}
              onChange={(e) => setThreshold(e.target.value)}
              className="min-h-11 tabular-nums"
            />
          </div>
          <Button type="submit" className="min-h-11" disabled={runMut.isPending}>
            <Play className="mr-1.5 h-4 w-4" aria-hidden /> {runMut.isPending ? 'Scanning…' : 'Run internal scan'}
          </Button>
        </form>
      )}

      {pairsQuery.isLoading ? (
        <Loading label="Loading similarity pairs…" />
      ) : pairsQuery.error ? (
        <ErrorNote error={pairsQuery.error} onRetry={() => void pairsQuery.refetch()} />
      ) : (pairsQuery.data?.pairs ?? []).length === 0 ? (
        <EmptyState title="No flagged pairs yet">
          Run an internal scan above to compare code, written answers, or unusual wrong-answer patterns.
        </EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
              <tr>
                <th className="p-3 font-medium">Students</th>
                <th className="p-3 font-medium">Type &amp; question</th>
                <th className="p-3 text-right font-medium">Match</th>
                <th className="p-3 text-right font-medium">Timing delta</th>
                <th className="p-3 font-medium">Status</th>
                <th className="p-3 text-right font-medium">Inspect</th>
              </tr>
            </thead>
            <tbody>
              {pairsQuery.data!.pairs.map((p) => (
                <tr key={p.id} className="border-t">
                  <td className="p-3">
                    <p className="font-medium">{p.studentAName} &amp; {p.studentBName}</p>
                    <p className="text-xs text-muted-foreground">
                      {p.batchAName ?? '—'} vs {p.batchBName ?? '—'}
                    </p>
                  </td>
                  <td className="p-3">
                    <Badge variant="outline" className="mr-1.5">{p.kind}</Badge>
                    <span className="text-xs text-muted-foreground">{p.questionTitle ?? 'Cohort check'}</span>
                  </td>
                  <td className="p-3 text-right font-semibold tabular-nums">{p.score.toFixed(1)}%</td>
                  <td className="p-3 text-right text-xs text-muted-foreground tabular-nums">
                    {p.timingDeltaSeconds !== null ? `${p.timingDeltaSeconds}s` : '—'}
                  </td>
                  <td className="p-3">
                    <Badge variant={p.reviewStatus === 'escalated' ? 'warning' : p.reviewStatus === 'dismissed' ? 'secondary' : 'outline'}>
                      {p.reviewStatus}
                    </Badge>
                  </td>
                  <td className="p-3 text-right">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="min-h-11"
                      onClick={() => {
                        setActivePair(p);
                        setReviewerNote(p.reviewerNote ?? '');
                      }}
                    >
                      <GitCompare className="mr-1.5 h-4 w-4" aria-hidden /> Diff
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Jobs history */}
      <section className="space-y-2">
        <h3 className="text-sm font-semibold">Recent scan jobs</h3>
        {(jobsQuery.data?.jobs ?? []).length === 0 ? (
          <p className="text-xs text-muted-foreground">No scans run yet.</p>
        ) : (
          <div className="overflow-x-auto rounded-lg border bg-card">
            <table className="w-full min-w-[540px] text-xs">
              <thead className="bg-muted/50 text-left text-muted-foreground">
                <tr>
                  <th className="p-2.5 font-medium">Type</th>
                  <th className="p-2.5 font-medium">Scope</th>
                  <th className="p-2.5 font-medium">Status</th>
                  <th className="p-2.5 text-right font-medium">Pairs</th>
                  <th className="p-2.5 font-medium">Ran at</th>
                </tr>
              </thead>
              <tbody>
                {jobsQuery.data!.jobs.map((j) => (
                  <tr key={j.id} className="border-t">
                    <td className="p-2.5 font-medium">{j.kind}</td>
                    <td className="p-2.5">{j.compareScope.replace(/_/g, ' ')}</td>
                    <td className="p-2.5"><Badge variant={j.status === 'completed' ? 'success' : j.status === 'failed' ? 'destructive' : 'outline'}>{j.status}</Badge></td>
                    <td className="p-2.5 text-right tabular-nums">{j.pairsFlagged}</td>
                    <td className="p-2.5 text-muted-foreground">{formatDateTime(j.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Answer revision history */}
      <section className="space-y-2">
        <h3 className="text-sm font-semibold">Revision &amp; edit history snapshots</h3>
        {(revisionsQuery.data?.revisions ?? []).length === 0 ? (
          <p className="text-xs text-muted-foreground">No answer revision snapshots logged yet.</p>
        ) : (
          <div className="overflow-x-auto rounded-lg border bg-card">
            <table className="w-full min-w-[540px] text-xs">
              <thead className="bg-muted/50 text-left text-muted-foreground">
                <tr>
                  <th className="p-2.5 font-medium">Student</th>
                  <th className="p-2.5 font-medium">Kind</th>
                  <th className="p-2.5 text-right font-medium">+Chars / -Chars</th>
                  <th className="p-2.5 font-medium">Hash</th>
                  <th className="p-2.5 font-medium">Flag</th>
                  <th className="p-2.5 font-medium">At</th>
                </tr>
              </thead>
              <tbody>
                {revisionsQuery.data!.revisions.slice(0, 25).map((r) => (
                  <tr key={r.id} className="border-t">
                    <td className="p-2.5 font-medium">{r.studentName}</td>
                    <td className="p-2.5">{r.contentKind}</td>
                    <td className="p-2.5 text-right tabular-nums">+{r.charsAdded} / -{r.charsRemoved}</td>
                    <td className="p-2.5 font-mono">{r.contentHash.slice(0, 12)}</td>
                    <td className="p-2.5">{r.largeInsert ? <Badge variant="warning">Large insert</Badge> : '—'}</td>
                    <td className="p-2.5 text-muted-foreground">{formatDateTime(r.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Side-by-side fragments diff dialog */}
      <Dialog open={Boolean(activePair)} onOpenChange={(o) => { if (!o) setActivePair(null); }}>
        <DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {activePair ? `${activePair.studentAName} vs ${activePair.studentBName} (${activePair.score.toFixed(1)}%)` : 'Shared fragments'}
            </DialogTitle>
          </DialogHeader>
          {activePair && (
            <div className="space-y-4 text-sm">
              <p className="rounded-md border border-warning/40 bg-warning/10 p-2.5 text-xs">
                Evidence for human review only — read both submissions in context before acting.
              </p>
              {activePair.sharedFragments.length === 0 ? (
                <p className="text-muted-foreground">No extracted fragment spans available.</p>
              ) : (
                activePair.sharedFragments.map((f, idx) => (
                  <div key={idx} className="rounded-md border p-3">
                    {f.type === 'identical_unusual_wrong_answer' ? (
                      <p className="text-xs">
                        Identical unusual wrong answer: <strong className="font-mono">{f.answer}</strong>{' '}
                        (share {Math.round((f.cohortShare ?? 0) * 100)}% of {f.cohortSize} students)
                      </p>
                    ) : (
                      <div className="grid gap-3 md:grid-cols-2">
                        <div>
                          <p className="mb-1 text-xs font-medium text-muted-foreground">
                            {activePair.studentAName} · L{f.lineStartA}–L{f.lineEndA} ({f.tokenCount} tokens)
                          </p>
                          <pre className="overflow-x-auto rounded bg-muted p-2.5 font-mono text-xs whitespace-pre-wrap">{f.snippetA}</pre>
                        </div>
                        <div>
                          <p className="mb-1 text-xs font-medium text-muted-foreground">
                            {activePair.studentBName} · L{f.lineStartB}–L{f.lineEndB}
                          </p>
                          <pre className="overflow-x-auto rounded bg-muted p-2.5 font-mono text-xs whitespace-pre-wrap">{f.snippetB}</pre>
                        </div>
                      </div>
                    )}
                  </div>
                ))
              )}

              {canWrite && (
                <div className="space-y-3 border-t pt-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="pair-review-note">Reviewer note</Label>
                    <Textarea
                      id="pair-review-note"
                      value={reviewerNote}
                      onChange={(e) => setReviewerNote(e.target.value)}
                      placeholder="Explain why this match is dismissed or escalated for human review."
                    />
                  </div>
                  <div className="flex flex-wrap justify-end gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      className="min-h-11"
                      disabled={reviewMut.isPending}
                      onClick={() => reviewMut.mutate({ pairId: activePair.id, status: 'dismissed', createIncident: false })}
                    >
                      Dismiss as false positive
                    </Button>
                    <Button
                      type="button"
                      className="min-h-11"
                      disabled={reviewMut.isPending}
                      onClick={() => reviewMut.mutate({ pairId: activePair.id, status: 'escalated', createIncident: true })}
                    >
                      Escalate to incident
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
