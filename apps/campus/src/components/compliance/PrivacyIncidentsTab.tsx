import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { api, patch, post } from '@/api/client';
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
import type { PrivacyIncidentRow } from './types';

export function PrivacyIncidentsTab({ orgId }: { orgId: string }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [severity, setSeverity] = useState<'low' | 'medium' | 'high' | 'critical'>('medium');
  const [affectedCount, setAffectedCount] = useState('0');
  const [summary, setSummary] = useState('');
  const [containmentNote, setContainmentNote] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ['compliance-privacy-incidents', orgId],
    queryFn: () => api<{ incidents: PrivacyIncidentRow[] }>(`/orgs/${orgId}/compliance/privacy-incidents`),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      post(`/orgs/${orgId}/compliance/privacy-incidents`, {
        title: title.trim(),
        severity,
        affectedCount: Math.max(0, Number(affectedCount) || 0),
        summary: summary.trim(),
        containmentNote: containmentNote.trim(),
      }),
    onSuccess: () => {
      setOpen(false);
      setTitle('');
      setAffectedCount('0');
      setSummary('');
      setContainmentNote('');
      setFormError(null);
      void qc.invalidateQueries({ queryKey: ['compliance-privacy-incidents', orgId] });
      toast.success('Privacy incident logged.');
    },
    onError: (err) => setFormError(err instanceof Error ? err.message : 'Could not log incident.'),
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: PrivacyIncidentRow['status'] }) =>
      patch(`/orgs/${orgId}/compliance/privacy-incidents/${id}`, { status }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['compliance-privacy-incidents', orgId] });
      toast.success('Incident status updated.');
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Could not update status.'),
  });

  if (query.isLoading) return <div className="h-44 animate-pulse rounded-lg bg-muted" aria-busy="true" />;
  if (query.error) return <ErrorNote error={query.error} onRetry={() => void query.refetch()} />;

  const incidents = query.data?.incidents ?? [];

  return (
    <div className="min-w-0 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Privacy Breach &amp; Incident Register</h2>
          <p className="text-sm text-muted-foreground">
            Track containment, affected principal counts, notification status, and closure timestamps under DPDP Act 2023.
          </p>
        </div>
        <Button type="button" className="min-h-11" onClick={() => setOpen(true)}>
          <Plus className="mr-1.5 h-4 w-4" aria-hidden /> Log incident
        </Button>
      </div>

      {incidents.length === 0 ? (
        <EmptyState title="No privacy incidents logged">
          Maintain this register for any suspected unauthorised disclosure, misrouted export, or security breach.
        </EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Title</TableHead>
                <TableHead>Severity</TableHead>
                <TableHead>Affected</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Reported</TableHead>
                <TableHead className="text-right">Workflow</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {incidents.map((inc) => (
                <TableRow key={inc.id}>
                  <TableCell className="min-w-[180px]">
                    <p className="font-medium text-sm">{inc.title}</p>
                    <p className="max-w-sm truncate text-xs text-muted-foreground">{inc.summary}</p>
                  </TableCell>
                  <TableCell>
                    <Badge variant={inc.severity === 'critical' || inc.severity === 'high' ? 'destructive' : 'warning'}>
                      {inc.severity}
                    </Badge>
                  </TableCell>
                  <TableCell className="tabular text-xs">{inc.affectedCount}</TableCell>
                  <TableCell>
                    <Badge variant={inc.status === 'closed' ? 'success' : 'outline'}>{inc.status}</Badge>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                    {formatDateTime(inc.createdAt)}
                  </TableCell>
                  <TableCell className="text-right">
                    <select
                      aria-label={`Change status for incident ${inc.title}`}
                      value={inc.status}
                      disabled={statusMutation.isPending}
                      onChange={(e) =>
                        statusMutation.mutate({ id: inc.id, status: e.target.value as PrivacyIncidentRow['status'] })
                      }
                      className="min-h-11 rounded-md border bg-background px-2 text-xs"
                    >
                      <option value="open">open</option>
                      <option value="investigating">investigating</option>
                      <option value="notified">notified</option>
                      <option value="closed">closed</option>
                    </select>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Log Privacy Incident</DialogTitle>
            <DialogDescription>Capture initial scope and containment steps immediately.</DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (title.trim().length < 3 || summary.trim().length < 5) {
                setFormError('Provide a title (3+ chars) and summary (5+ chars).');
                return;
              }
              setFormError(null);
              createMutation.mutate();
            }}
            className="space-y-4"
          >
            <div className="space-y-1.5">
              <Label htmlFor="pi-title">Incident title</Label>
              <Input
                id="pi-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="min-h-11"
                aria-invalid={Boolean(formError && title.trim().length < 3)}
                aria-describedby={formError ? 'pi-form-error' : undefined}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="pi-severity">Severity</Label>
                <select
                  id="pi-severity"
                  value={severity}
                  onChange={(e) => setSeverity(e.target.value as typeof severity)}
                  className="min-h-11 w-full rounded-md border bg-background px-3 text-sm"
                >
                  <option value="low">low</option>
                  <option value="medium">medium</option>
                  <option value="high">high</option>
                  <option value="critical">critical</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="pi-affected">Affected users</Label>
                <Input
                  id="pi-affected"
                  type="number"
                  min={0}
                  value={affectedCount}
                  onChange={(e) => setAffectedCount(e.target.value)}
                  className="min-h-11"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pi-summary">Summary</Label>
              <Textarea id="pi-summary" value={summary} onChange={(e) => setSummary(e.target.value)} rows={3} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pi-containment">Containment note</Label>
              <Textarea id="pi-containment" value={containmentNote} onChange={(e) => setContainmentNote(e.target.value)} rows={2} />
            </div>
            {formError && <p id="pi-form-error" role="alert" className="text-sm text-destructive">{formError}</p>}
            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" className="min-h-11" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" className="min-h-11" disabled={createMutation.isPending}>
                {createMutation.isPending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden />}
                Log incident
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
