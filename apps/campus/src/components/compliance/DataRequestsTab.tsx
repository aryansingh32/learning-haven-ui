import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Loader2, Plus } from 'lucide-react';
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
import type { DataRequestRow } from './types';

export function DataRequestsTab({ orgId, canManage }: { orgId: string; canManage: boolean }) {
  const qc = useQueryClient();
  const [openCreate, setOpenCreate] = useState(false);
  const [kind, setKind] = useState<'export' | 'erasure' | 'rectification'>('export');
  const [targetUserId, setTargetUserId] = useState('');
  const [reason, setReason] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ['compliance-data-requests', orgId],
    queryFn: () => api<{ requests: DataRequestRow[] }>(`/orgs/${orgId}/compliance/data-requests`),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      post(`/orgs/${orgId}/compliance/data-requests`, {
        kind,
        reason: reason.trim(),
        ...(targetUserId.trim() ? { userId: targetUserId.trim() } : {}),
      }),
    onSuccess: () => {
      setOpenCreate(false);
      setTargetUserId('');
      setReason('');
      setFormError(null);
      void qc.invalidateQueries({ queryKey: ['compliance-data-requests', orgId] });
      toast.success('Data request submitted.');
    },
    onError: (err) => setFormError(err instanceof Error ? err.message : 'Could not submit request.'),
  });

  const processMutation = useMutation({
    mutationFn: ({ id, action }: { id: string; action: 'approve_complete' | 'reject' }) =>
      post(`/orgs/${orgId}/compliance/data-requests/${id}/process`, { action }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['compliance-data-requests', orgId] });
      toast.success('Request processed.');
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Could not process request.'),
  });

  const downloadBundle = async (req: DataRequestRow) => {
    try {
      const data = await api<{ exportPayload: Record<string, unknown> }>(
        `/orgs/${orgId}/compliance/data-requests/${req.id}/export`
      );
      if (!data.exportPayload) return;
      const blob = new Blob([JSON.stringify(data.exportPayload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = Object.assign(document.createElement('a'), { href: url, download: `dpdp-export-${req.id.slice(0, 8)}.json` });
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not download export bundle.');
    }
  };

  if (query.isLoading) return <div className="h-44 animate-pulse rounded-lg bg-muted" aria-busy="true" />;
  if (query.error) return <ErrorNote error={query.error} onRetry={() => void query.refetch()} />;

  const requests = query.data?.requests ?? [];

  return (
    <div className="min-w-0 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">DPDP Data Export &amp; Erasure Requests</h2>
          <p className="text-sm text-muted-foreground">
            Erasure anonymises mutable personal fields while preserving immutable exam stats, consent, and audit records.
          </p>
        </div>
        <Button type="button" className="min-h-11" onClick={() => setOpenCreate(true)}>
          <Plus className="mr-1.5 h-4 w-4" aria-hidden /> New request
        </Button>
      </div>

      {requests.length === 0 ? (
        <EmptyState title="No data principal requests">
          Export, erasure, and rectification workflows submitted under DPDP Act 2023 appear here.
        </EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Created</TableHead>
                <TableHead>User</TableHead>
                <TableHead>Kind</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Reason</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {requests.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                    {formatDateTime(r.createdAt)}
                  </TableCell>
                  <TableCell className="text-xs">
                    <p className="font-medium">{r.userName ?? r.userId.slice(0, 8)}</p>
                    {r.userEmail && <p className="text-muted-foreground">{r.userEmail}</p>}
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline" className="uppercase text-[11px]">{r.kind}</Badge>
                  </TableCell>
                  <TableCell>
                    <Badge variant={r.status === 'completed' ? 'success' : r.status === 'rejected' ? 'destructive' : 'warning'}>
                      {r.status}
                    </Badge>
                  </TableCell>
                  <TableCell className="max-w-xs truncate text-xs text-muted-foreground">{r.reason || '—'}</TableCell>
                  <TableCell className="whitespace-nowrap text-right">
                    <div className="inline-flex gap-1.5">
                      {r.hasExport && (
                        <Button type="button" size="sm" variant="outline" className="min-h-11" onClick={() => void downloadBundle(r)}>
                          <Download className="mr-1 h-3.5 w-3.5" aria-hidden /> JSON
                        </Button>
                      )}
                      {canManage && r.status !== 'completed' && r.status !== 'rejected' && (
                        <>
                          <Button
                            type="button"
                            size="sm"
                            className="min-h-11"
                            disabled={processMutation.isPending}
                            onClick={() => processMutation.mutate({ id: r.id, action: 'approve_complete' })}
                          >
                            Complete
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="min-h-11"
                            disabled={processMutation.isPending}
                            onClick={() => processMutation.mutate({ id: r.id, action: 'reject' })}
                          >
                            Reject
                          </Button>
                        </>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <Dialog open={openCreate} onOpenChange={setOpenCreate}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Create Data Request</DialogTitle>
            <DialogDescription>Leave User ID blank to submit on your own behalf.</DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setFormError(null);
              createMutation.mutate();
            }}
            className="space-y-4"
          >
            <div className="space-y-1.5">
              <Label htmlFor="dr-kind">Request type</Label>
              <select
                id="dr-kind"
                value={kind}
                onChange={(e) => setKind(e.target.value as typeof kind)}
                className="min-h-11 w-full rounded-md border bg-background px-3 text-sm"
              >
                <option value="export">Export personal data bundle</option>
                <option value="erasure">Right to erasure (non-destructive anonymise)</option>
                <option value="rectification">Rectification</option>
              </select>
            </div>
            {canManage && (
              <div className="space-y-1.5">
                <Label htmlFor="dr-user">Target user UUID (optional)</Label>
                <Input
                  id="dr-user"
                  value={targetUserId}
                  onChange={(e) => setTargetUserId(e.target.value)}
                  placeholder="Optional user UUID"
                  className="min-h-11 font-mono text-xs"
                />
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="dr-reason">Details / reason</Label>
              <Textarea id="dr-reason" value={reason} onChange={(e) => setReason(e.target.value)} rows={3} />
            </div>
            {formError && <p role="alert" className="text-sm text-destructive">{formError}</p>}
            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" className="min-h-11" onClick={() => setOpenCreate(false)}>Cancel</Button>
              <Button type="submit" className="min-h-11" disabled={createMutation.isPending}>
                {createMutation.isPending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden />}
                Submit
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
