import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { api, del, post } from '@/api/client';
import { EmptyState, ErrorNote, formatDateTime, Loading } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import type { AllocationRow, InvigilatorOption, StudentOption } from './types';

export function AllocationsTab({
  orgId,
  assignmentId,
  canManage,
}: {
  orgId: string;
  assignmentId: string;
  canManage: boolean;
}) {
  const qc = useQueryClient();
  const [invigilatorId, setInvigilatorId] = useState('');
  const [studentId, setStudentId] = useState('');

  const optionsQuery = useQuery({
    queryKey: ['security-options', orgId, assignmentId],
    queryFn: () =>
      api<{ students: StudentOption[]; invigilators: InvigilatorOption[] }>(
        `/orgs/${orgId}/security/assignments/${assignmentId}/options`,
      ),
    enabled: Boolean(assignmentId),
  });

  const allocQuery = useQuery({
    queryKey: ['security-allocations', orgId, assignmentId],
    queryFn: () =>
      api<{ allocations: AllocationRow[] }>(`/orgs/${orgId}/security/assignments/${assignmentId}/allocations`),
    enabled: Boolean(assignmentId),
  });

  const addMut = useMutation({
    mutationFn: () =>
      post(`/orgs/${orgId}/security/assignments/${assignmentId}/allocations`, { invigilatorId, studentId }),
    onSuccess: () => {
      toast.success('Invigilator assigned to candidate.');
      setStudentId('');
      void qc.invalidateQueries({ queryKey: ['security-allocations', orgId, assignmentId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const removeMut = useMutation({
    mutationFn: (id: string) => del(`/orgs/${orgId}/security/assignments/${assignmentId}/allocations/${id}`),
    onSuccess: () => {
      toast.success('Allocation removed.');
      void qc.invalidateQueries({ queryKey: ['security-allocations', orgId, assignmentId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!assignmentId) {
    return <EmptyState title="Select an assignment">Pick an assignment to allocate invigilators.</EmptyState>;
  }
  if (allocQuery.isLoading || optionsQuery.isLoading) return <Loading label="Loading allocations…" />;
  if (allocQuery.error) return <ErrorNote error={allocQuery.error} onRetry={() => void allocQuery.refetch()} />;

  const allocations = allocQuery.data?.allocations ?? [];

  return (
    <div className="space-y-4">
      {canManage && (
        <form
          className="flex flex-wrap items-end gap-3 rounded-lg border bg-card p-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!invigilatorId || !studentId) return;
            addMut.mutate();
          }}
        >
          <div className="min-w-[200px] flex-1 space-y-1">
            <Label htmlFor="alloc-inv">Invigilator</Label>
            <select
              id="alloc-inv"
              value={invigilatorId}
              onChange={(e) => setInvigilatorId(e.target.value)}
              className="min-h-11 w-full rounded-md border bg-background px-3 text-sm"
            >
              <option value="">Select staff member…</option>
              {(optionsQuery.data?.invigilators ?? []).map((inv) => (
                <option key={inv.userId} value={inv.userId}>{inv.name} ({inv.role})</option>
              ))}
            </select>
          </div>
          <div className="min-w-[200px] flex-1 space-y-1">
            <Label htmlFor="alloc-stu">Student</Label>
            <select
              id="alloc-stu"
              value={studentId}
              onChange={(e) => setStudentId(e.target.value)}
              className="min-h-11 w-full rounded-md border bg-background px-3 text-sm"
            >
              <option value="">Select student…</option>
              {(optionsQuery.data?.students ?? []).map((s) => (
                <option key={s.userId} value={s.userId}>
                  {s.name}{s.rollNumber ? ` (${s.rollNumber})` : ''}
                </option>
              ))}
            </select>
          </div>
          <Button type="submit" className="min-h-11" disabled={!invigilatorId || !studentId || addMut.isPending}>
            {addMut.isPending ? 'Assigning…' : 'Assign'}
          </Button>
        </form>
      )}

      {allocations.length === 0 ? (
        <EmptyState title="No allocations yet">Assign invigilators to specific students for structured manual oversight.</EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <table className="w-full min-w-[520px] text-sm">
            <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
              <tr>
                <th className="p-3 font-medium">Invigilator</th>
                <th className="p-3 font-medium">Student</th>
                <th className="p-3 font-medium">Assigned</th>
                {canManage && <th className="p-3 text-right font-medium">Remove</th>}
              </tr>
            </thead>
            <tbody>
              {allocations.map((al) => (
                <tr key={al.id} className="border-t">
                  <td className="p-3 font-medium">{al.invigilatorName}</td>
                  <td className="p-3">
                    {al.studentName}
                    {al.rollNumber && <span className="ml-1 text-xs text-muted-foreground">({al.rollNumber})</span>}
                  </td>
                  <td className="p-3 text-xs text-muted-foreground">{formatDateTime(al.assignedAt)}</td>
                  {canManage && (
                    <td className="p-3 text-right">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="min-h-11 min-w-11 text-destructive"
                        aria-label={`Remove allocation for ${al.studentName}`}
                        onClick={() => removeMut.mutate(al.id)}
                      >
                        <Trash2 className="h-4 w-4" aria-hidden />
                      </Button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
