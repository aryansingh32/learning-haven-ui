import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { api, post } from '@/api/client';
import { EmptyState, ErrorNote, formatDateTime } from '@/components/common';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import type { EvidenceAccessRow } from './types';

export function EvidenceAccessTab({ orgId }: { orgId: string }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [targetType, setTargetType] = useState('snapshot');
  const [targetId, setTargetId] = useState('');
  const [action, setAction] = useState('view');
  const [reason, setReason] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ['compliance-evidence-access', orgId],
    queryFn: () => api<{ logs: EvidenceAccessRow[] }>(`/orgs/${orgId}/compliance/evidence-access`),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      post(`/orgs/${orgId}/compliance/evidence-access`, {
        targetType,
        targetId: targetId.trim(),
        action,
        reason: reason.trim(),
      }),
    onSuccess: () => {
      setOpen(false);
      setTargetId('');
      setReason('');
      setFormError(null);
      void qc.invalidateQueries({ queryKey: ['compliance-evidence-access', orgId] });
      toast.success('Evidence access recorded immutably.');
    },
    onError: (err) => setFormError(err instanceof Error ? err.message : 'Could not log access.'),
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetId.trim()) {
      setFormError('Provide the evidence ID.');
      return;
    }
    if (reason.trim().length < 3) {
      setFormError('Provide a justification (at least 3 characters).');
      return;
    }
    setFormError(null);
    createMutation.mutate();
  };

  if (query.isLoading) return <div className="h-44 animate-pulse rounded-lg bg-muted" aria-busy="true" />;
  if (query.error) return <ErrorNote error={query.error} onRetry={() => void query.refetch()} />;

  const logs = query.data?.logs ?? [];

  return (
    <div className="min-w-0 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Evidence Access Log</h2>
          <p className="text-sm text-muted-foreground">
            Immutable record of every snapshot, script, or export inspection with actor, action, and justification.
          </p>
        </div>
        <Button type="button" className="min-h-11" onClick={() => setOpen(true)}>
          <Plus className="mr-1.5 h-4 w-4" aria-hidden /> Record access
        </Button>
      </div>

      {logs.length === 0 ? (
        <EmptyState title="No evidence accesses logged yet">
          Proctor snapshot views and incident bundle downloads appear here permanently.
        </EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Time</TableHead>
                <TableHead>Actor</TableHead>
                <TableHead>Target</TableHead>
                <TableHead>Action</TableHead>
                <TableHead>Reason</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {logs.map((row) => (
                <TableRow key={row.id}>
                  <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                    {formatDateTime(row.createdAt)}
                  </TableCell>
                  <TableCell className="text-xs">{row.actorName ?? row.actorId?.slice(0, 8) ?? '—'}</TableCell>
                  <TableCell className="font-mono text-xs">
                    {row.targetType}:{row.targetId}
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline" className="text-[11px]">{row.action}</Badge>
                  </TableCell>
                  <TableCell className="max-w-md text-xs">{row.reason}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Log Evidence Access</DialogTitle>
            <DialogDescription>This entry is append-only and cannot be edited or deleted.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="ev-type">Target type</Label>
                <select
                  id="ev-type"
                  value={targetType}
                  onChange={(e) => setTargetType(e.target.value)}
                  className="min-h-11 w-full rounded-md border bg-background px-3 text-sm"
                >
                  <option value="snapshot">snapshot</option>
                  <option value="proctoring_event">proctoring_event</option>
                  <option value="recording">recording</option>
                  <option value="incident_bundle">incident_bundle</option>
                  <option value="answer_script">answer_script</option>
                  <option value="similarity_report">similarity_report</option>
                  <option value="data_export">data_export</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ev-action">Action</Label>
                <select
                  id="ev-action"
                  value={action}
                  onChange={(e) => setAction(e.target.value)}
                  className="min-h-11 w-full rounded-md border bg-background px-3 text-sm"
                >
                  <option value="view">view</option>
                  <option value="download">download</option>
                  <option value="export">export</option>
                  <option value="share">share</option>
                </select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ev-target-id">Evidence ID</Label>
              <Input
                id="ev-target-id"
                value={targetId}
                onChange={(e) => setTargetId(e.target.value)}
                placeholder="e.g., snap-uuid or inc-42"
                className="min-h-11"
                aria-invalid={Boolean(formError && !targetId.trim())}
                aria-describedby={formError ? 'ev-form-error' : undefined}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ev-reason">Justification</Label>
              <Textarea
                id="ev-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Why is this evidence being accessed?"
                rows={3}
                aria-invalid={Boolean(formError && reason.trim().length < 3)}
                aria-describedby={formError ? 'ev-form-error' : undefined}
              />
            </div>
            {formError && <p id="ev-form-error" role="alert" className="text-sm text-destructive">{formError}</p>}
            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" className="min-h-11" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" className="min-h-11" disabled={createMutation.isPending}>
                {createMutation.isPending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden />}
                Append entry
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
