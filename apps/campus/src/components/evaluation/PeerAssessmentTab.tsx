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
import { Switch } from '@/components/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { EvaluationSkeleton } from './EvalPrimitives';
import type { PeerReviewRow } from './types';

export function PeerAssessmentTab({
  orgId,
  assignmentId,
  canWrite,
}: {
  orgId: string;
  assignmentId: string;
  canWrite: boolean;
}) {
  const qc = useQueryClient();
  const [perSubmission, setPerSubmission] = useState(1);
  const [isAnonymous, setIsAnonymous] = useState(true);

  const query = useQuery({
    queryKey: ['eval-peer-reviews', orgId, assignmentId],
    queryFn: () =>
      api<{ enforceBlind: boolean; reviews: PeerReviewRow[] }>(
        `/orgs/${orgId}/evaluation/assignments/${assignmentId}/peer-reviews`
      ),
    enabled: Boolean(assignmentId),
  });

  const autoAssignMutation = useMutation({
    mutationFn: () =>
      api<{ inserted: number }>(`/orgs/${orgId}/evaluation/assignments/${assignmentId}/peer-reviews`, {
        method: 'POST',
        body: JSON.stringify({ autoDistribute: true, isAnonymous, perSubmission }),
      }),
    onSuccess: (res) => {
      toast.success(`Assigned ${res.inserted} peer review pair(s).`);
      void qc.invalidateQueries({ queryKey: ['eval-peer-reviews', orgId, assignmentId] });
      void qc.invalidateQueries({ queryKey: ['eval-pending-queue', orgId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!assignmentId) {
    return <EmptyState title="Select an assignment">Pick an assignment to distribute and monitor anonymous peer reviews.</EmptyState>;
  }
  if (query.isLoading) return <EvaluationSkeleton rows={4} />;
  if (query.error) return <ErrorNote error={query.error} onRetry={() => void query.refetch()} />;

  return (
    <div className="space-y-4">
      {canWrite && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Distribute Peer Reviews</CardTitle>
            <CardDescription>
              Round-robin pairing across completed submissions. Self-review is blocked by both the API and a Postgres trigger.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap items-end gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="peer-count">Reviewers per submission</Label>
              <Input
                id="peer-count"
                type="number"
                min={1}
                max={5}
                className="min-h-11 w-28 tabular-nums"
                value={perSubmission}
                onChange={(e) => setPerSubmission(Math.max(1, Math.min(5, Number(e.target.value) || 1)))}
              />
            </div>
            <div className="flex min-h-11 items-center gap-2 rounded-md border px-3">
              <Switch id="peer-anon" checked={isAnonymous} onCheckedChange={setIsAnonymous} />
              <Label htmlFor="peer-anon">Anonymous author</Label>
            </div>
            <Button
              type="button"
              className="min-h-11"
              disabled={autoAssignMutation.isPending}
              onClick={() => autoAssignMutation.mutate()}
            >
              {autoAssignMutation.isPending ? 'Assigning…' : 'Auto-distribute'}
            </Button>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Peer Review Assignments</CardTitle>
          <CardDescription>Tracks completion and submitted peer feedback.</CardDescription>
        </CardHeader>
        <CardContent>
          {!query.data?.reviews.length ? (
            <EmptyState title="No peer reviews assigned">Use Auto-distribute above after at least two students submit.</EmptyState>
          ) : (
            <div className="overflow-x-auto rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Author</TableHead>
                    <TableHead>Reviewer</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Marks</TableHead>
                    <TableHead>Feedback</TableHead>
                    <TableHead>Submitted</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {query.data.reviews.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell className="font-mono text-xs">{r.authorLabel}</TableCell>
                      <TableCell className="text-sm">{r.reviewerLabel}</TableCell>
                      <TableCell>
                        <Badge variant={r.status === 'submitted' ? 'success' : r.status === 'flagged' ? 'destructive' : 'outline'}>
                          {r.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{r.marks ?? '—'}</TableCell>
                      <TableCell className="max-w-[260px] truncate text-xs text-muted-foreground">{r.feedback ?? '—'}</TableCell>
                      <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{formatDateTime(r.submittedAt)}</TableCell>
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
