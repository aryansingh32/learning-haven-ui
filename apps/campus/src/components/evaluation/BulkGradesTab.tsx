import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api } from '@/api/client';
import { EmptyState, ErrorNote } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import type { BulkPreviewResponse } from './types';

export function BulkGradesTab({
  orgId,
  assignmentId,
  canWrite,
}: {
  orgId: string;
  assignmentId: string;
  canWrite: boolean;
}) {
  const qc = useQueryClient();
  const [csv, setCsv] = useState('attempt_id,question_id,marks,feedback,reason\n');
  const [reason, setReason] = useState('Batch evaluation upload');
  const [preview, setPreview] = useState<BulkPreviewResponse | null>(null);

  const previewMutation = useMutation({
    mutationFn: () =>
      api<BulkPreviewResponse>(`/orgs/${orgId}/evaluation/assignments/${assignmentId}/bulk-grades/preview`, {
        method: 'POST',
        body: JSON.stringify({ csv }),
      }),
    onSuccess: (res) => {
      setPreview(res);
      toast.success(`Preview ready: ${res.summary.readyRows} valid, ${res.summary.errorRows} errors.`);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const applyMutation = useMutation({
    mutationFn: () =>
      api<{ applied: number }>(`/orgs/${orgId}/evaluation/assignments/${assignmentId}/bulk-grades`, {
        method: 'POST',
        body: JSON.stringify({ csv, reason: reason.trim() || 'Bulk CSV grade import' }),
      }),
    onSuccess: (res) => {
      toast.success(`Applied ${res.applied} grade update(s).`);
      setPreview(null);
      void qc.invalidateQueries({ queryKey: ['eval-scores', orgId, assignmentId] });
      void qc.invalidateQueries({ queryKey: ['eval-adjustments', orgId, assignmentId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!assignmentId) {
    return <EmptyState title="Select an assignment">Choose an assignment to preview and import bulk grades from CSV.</EmptyState>;
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Bulk CSV Grading</CardTitle>
        <CardDescription>
          Supported columns: <code className="text-xs">attempt_id</code> (or <code className="text-xs">student_ref</code> email/roll), <code className="text-xs">question_id</code>, <code className="text-xs">marks</code>, <code className="text-xs">feedback</code>, <code className="text-xs">reason</code>.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="bulk-csv">CSV content</Label>
          <Textarea
            id="bulk-csv"
            rows={7}
            className="font-mono text-xs"
            value={csv}
            onChange={(e) => setCsv(e.target.value)}
            disabled={!canWrite}
          />
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:items-end">
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="bulk-reason">Default audit reason</Label>
            <Input id="bulk-reason" className="min-h-11" value={reason} onChange={(e) => setReason(e.target.value)} disabled={!canWrite} />
          </div>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              className="min-h-11 flex-1"
              disabled={!canWrite || !csv.trim() || previewMutation.isPending}
              onClick={() => previewMutation.mutate()}
            >
              Preview
            </Button>
            <Button
              type="button"
              className="min-h-11 flex-1"
              disabled={!canWrite || !preview || preview.summary.readyRows === 0 || preview.gradeLocked || applyMutation.isPending}
              onClick={() => applyMutation.mutate()}
            >
              Import
            </Button>
          </div>
        </div>

        {previewMutation.error && <ErrorNote error={previewMutation.error} />}
        {preview && (
          <div className="space-y-3 border-t pt-4">
            <p className="text-sm font-medium tabular-nums">
              {preview.summary.readyRows} ready to apply · {preview.summary.errorRows} error(s)
              {preview.gradeLocked ? ' · Grades are LOCKED' : ''}
            </p>
            {preview.errors.length > 0 && (
              <div className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-xs text-destructive">
                <ul className="list-disc space-y-1 pl-4">
                  {preview.errors.slice(0, 20).map((err, i) => (
                    <li key={i}>Line {err.line}: {err.message}</li>
                  ))}
                </ul>
              </div>
            )}
            {preview.resolved.length > 0 && (
              <div className="overflow-x-auto rounded-md border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Line</TableHead>
                      <TableHead>Submission</TableHead>
                      <TableHead>Question</TableHead>
                      <TableHead className="text-right">Old → New</TableHead>
                      <TableHead>Feedback</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {preview.resolved.map((row) => (
                      <TableRow key={`${row.line}-${row.attemptId}-${row.questionId}`}>
                        <TableCell className="tabular-nums">{row.line}</TableCell>
                        <TableCell className="font-mono text-xs">{row.studentLabel}</TableCell>
                        <TableCell className="font-mono text-xs">{row.questionId.slice(0, 8)}…</TableCell>
                        <TableCell className="text-right font-mono tabular-nums">
                          {row.oldMarks ?? '—'} → {row.newMarks} / {row.maxMarks}
                        </TableCell>
                        <TableCell className="max-w-[240px] truncate text-xs text-muted-foreground">{row.feedback ?? '—'}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
