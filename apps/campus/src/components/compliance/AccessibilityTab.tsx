import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { api, del, post } from '@/api/client';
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
import type { AccessibilityExceptionRow } from './types';

export function AccessibilityTab({ orgId, canManage }: { orgId: string; canManage: boolean }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [userId, setUserId] = useState('');
  const [exceptionType, setExceptionType] = useState('webcam_exempt');
  const [justification, setJustification] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ['compliance-a11y-exceptions', orgId],
    queryFn: () => api<{ exceptions: AccessibilityExceptionRow[]; exceptionTypes: string[] }>(`/orgs/${orgId}/compliance/accessibility-exceptions`),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      post(`/orgs/${orgId}/compliance/accessibility-exceptions`, {
        userId: userId.trim(),
        exceptionType,
        justification: justification.trim(),
      }),
    onSuccess: () => {
      setOpen(false);
      setUserId('');
      setJustification('');
      setFormError(null);
      void qc.invalidateQueries({ queryKey: ['compliance-a11y-exceptions', orgId] });
      toast.success('Accessibility exception recorded.');
    },
    onError: (err) => setFormError(err instanceof Error ? err.message : 'Could not save exception.'),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => del(`/orgs/${orgId}/compliance/accessibility-exceptions/${id}`),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['compliance-a11y-exceptions', orgId] });
      toast.success('Exception removed.');
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Could not delete exception.'),
  });

  if (query.isLoading) return <div className="h-44 animate-pulse rounded-lg bg-muted" aria-busy="true" />;
  if (query.error) return <ErrorNote error={query.error} onRetry={() => void query.refetch()} />;

  const exceptions = query.data?.exceptions ?? [];
  const types = query.data?.exceptionTypes ?? ['webcam_exempt', 'fullscreen_exempt', 'scribe_approved', 'assistive_tech'];

  return (
    <div className="min-w-0 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Standing Accessibility Exceptions</h2>
          <p className="text-sm text-muted-foreground">
            Track approved exemptions for proctoring, webcam, fullscreen, scribes, and assistive technology.
          </p>
        </div>
        {canManage && (
          <Button type="button" className="min-h-11" onClick={() => setOpen(true)}>
            <Plus className="mr-1.5 h-4 w-4" aria-hidden /> Approve exception
          </Button>
        )}
      </div>

      {exceptions.length === 0 ? (
        <EmptyState title="No active accessibility exceptions">
          Approved proctoring and format accommodations are recorded here for auditability.
        </EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Student</TableHead>
                <TableHead>Exception</TableHead>
                <TableHead>Scope</TableHead>
                <TableHead>Justification</TableHead>
                <TableHead>Valid From</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {exceptions.map((ex) => (
                <TableRow key={ex.id}>
                  <TableCell className="text-xs">
                    <p className="font-medium">{ex.userName ?? ex.userId.slice(0, 8)}</p>
                    {ex.userEmail && <p className="text-muted-foreground">{ex.userEmail}</p>}
                  </TableCell>
                  <TableCell>
                    <Badge variant="secondary" className="font-mono text-[11px]">{ex.exceptionType}</Badge>
                  </TableCell>
                  <TableCell className="text-xs">{ex.assignmentTitle ?? 'Standing (all exams)'}</TableCell>
                  <TableCell className="max-w-xs text-xs">{ex.justification}</TableCell>
                  <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                    {formatDateTime(ex.validFrom)}
                  </TableCell>
                  <TableCell className="text-right">
                    {canManage && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="min-h-11 text-destructive hover:text-destructive"
                        aria-label={`Remove accessibility exception ${ex.id}`}
                        disabled={deleteMutation.isPending}
                        onClick={() => deleteMutation.mutate(ex.id)}
                      >
                        <Trash2 className="h-4 w-4" aria-hidden />
                      </Button>
                    )}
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
            <DialogTitle>Approve Accessibility Exception</DialogTitle>
            <DialogDescription>Every exemption is logged in the college audit trail.</DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!userId.trim()) {
                setFormError('Student UUID is required.');
                return;
              }
              if (justification.trim().length < 5) {
                setFormError('Justification must be at least 5 characters.');
                return;
              }
              setFormError(null);
              createMutation.mutate();
            }}
            className="space-y-4"
          >
            <div className="space-y-1.5">
              <Label htmlFor="a11y-user-id">Student user UUID</Label>
              <Input
                id="a11y-user-id"
                value={userId}
                onChange={(e) => setUserId(e.target.value)}
                className="min-h-11 font-mono text-xs"
                aria-invalid={Boolean(formError && !userId.trim())}
                aria-describedby={formError ? 'a11y-form-error' : undefined}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="a11y-type">Exception type</Label>
              <select
                id="a11y-type"
                value={exceptionType}
                onChange={(e) => setExceptionType(e.target.value)}
                className="min-h-11 w-full rounded-md border bg-background px-3 text-sm"
              >
                {types.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="a11y-justification">Justification</Label>
              <Textarea
                id="a11y-justification"
                value={justification}
                onChange={(e) => setJustification(e.target.value)}
                rows={3}
                aria-invalid={Boolean(formError && justification.trim().length < 5)}
                aria-describedby={formError ? 'a11y-form-error' : undefined}
              />
            </div>
            {formError && <p id="a11y-form-error" role="alert" className="text-sm text-destructive">{formError}</p>}
            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" className="min-h-11" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" className="min-h-11" disabled={createMutation.isPending}>
                {createMutation.isPending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden />}
                Approve
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
