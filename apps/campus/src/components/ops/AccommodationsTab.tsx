import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Accessibility, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { api, del, put } from '@/api/client';
import { EmptyState, ErrorNote } from '@/components/common';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { FieldError, OpsSkeleton } from './OpsPrimitives';
import type { AccommodationV2, OpsOptions } from './types';

export function AccommodationsTab({
  orgId,
  options,
  canManage,
}: {
  orgId: string;
  options: OpsOptions;
  canManage: boolean;
}) {
  const qc = useQueryClient();
  const [assignmentId, setAssignmentId] = useState(options.assignments[0]?.id ?? '');
  const [studentId, setStudentId] = useState('');
  const [extraPercent, setExtraPercent] = useState('0');
  const [extraMinutesFixed, setExtraMinutesFixed] = useState('30');
  const [separateAttemptAllowed, setSeparateAttemptAllowed] = useState(false);
  const [note, setNote] = useState('');
  const [altNote, setAltNote] = useState('');
  const [err, setErr] = useState<string | null>(null);

  const listQuery = useQuery({
    queryKey: ['ops-accommodations', orgId, assignmentId],
    queryFn: () => api<AccommodationV2[]>(`/orgs/${orgId}/ops/assignments/${assignmentId}/accommodations-v2`),
    enabled: Boolean(assignmentId),
  });

  const saveMutation = useMutation({
    mutationFn: () =>
      put(`/orgs/${orgId}/ops/assignments/${assignmentId}/accommodations-v2/${studentId.trim()}`, {
        extraPercent: Number(extraPercent) || 0,
        extraMinutesFixed: Number(extraMinutesFixed) || 0,
        separateAttemptAllowed,
        note: note.trim() || null,
        altArrangementNote: altNote.trim() || null,
      }),
    onSuccess: () => {
      toast.success('Accommodation saved.');
      setStudentId('');
      setNote('');
      setAltNote('');
      setErr(null);
      void qc.invalidateQueries({ queryKey: ['ops-accommodations', orgId, assignmentId] });
    },
    onError: (e) => setErr(e instanceof Error ? e.message : 'Could not save accommodation.'),
  });

  const deleteMutation = useMutation({
    mutationFn: (userId: string) => del(`/orgs/${orgId}/ops/assignments/${assignmentId}/accommodations-v2/${userId}`),
    onSuccess: () => {
      toast.success('Accommodation removed.');
      void qc.invalidateQueries({ queryKey: ['ops-accommodations', orgId, assignmentId] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Delete failed.'),
  });

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!assignmentId) return setErr('Select an assignment.');
    if (!studentId.trim()) return setErr('Enter the student UUID.');
    if (
      (Number(extraPercent) || 0) === 0 &&
      (Number(extraMinutesFixed) || 0) === 0 &&
      !separateAttemptAllowed &&
      !altNote.trim()
    ) {
      return setErr('Provide extra time, separate attempt allowance, or an alternative arrangement note.');
    }
    saveMutation.mutate();
  }

  return (
    <div className="space-y-4">
      <div className="rounded-lg border bg-card p-4 space-y-1.5 max-w-xl">
        <Label htmlFor="acc-assign">Select Assignment</Label>
        <select
          id="acc-assign"
          value={assignmentId}
          onChange={(e) => setAssignmentId(e.target.value)}
          className="flex min-h-11 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
        >
          <option value="">Choose assignment…</option>
          {options.assignments.map((a) => (
            <option key={a.id} value={a.id}>
              {a.title} ({a.batchName})
            </option>
          ))}
        </select>
      </div>

      {canManage && assignmentId && (
        <form onSubmit={onSubmit} className="rounded-lg border bg-card p-4 space-y-4">
          <div className="flex items-center gap-2">
            <Accessibility className="h-4 w-4 text-muted-foreground" />
            <h2 className="text-base font-semibold">Grant / Update Student Accommodation</h2>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1 sm:col-span-2">
              <Label htmlFor="acc-student">Student User ID (UUID)</Label>
              <Input
                id="acc-student"
                className="min-h-11 font-mono text-xs"
                value={studentId}
                onChange={(e) => setStudentId(e.target.value)}
                placeholder="00000000-0000-0000-0000-000000000000"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="acc-pct">Extra Time (%)</Label>
              <Input id="acc-pct" type="number" min={0} max={100} className="min-h-11" value={extraPercent} onChange={(e) => setExtraPercent(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="acc-fixed">Fixed Extra Minutes</Label>
              <Input
                id="acc-fixed"
                type="number"
                min={0}
                max={360}
                className="min-h-11"
                value={extraMinutesFixed}
                onChange={(e) => setExtraMinutesFixed(e.target.value)}
              />
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Checkbox
              id="acc-sep"
              checked={separateAttemptAllowed}
              onCheckedChange={(c) => setSeparateAttemptAllowed(Boolean(c))}
            />
            <Label htmlFor="acc-sep" className="font-normal">
              Allow separate / rescheduled attempt window
            </Label>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="acc-note">Internal Reason / Approval Note</Label>
              <Input id="acc-note" className="min-h-11" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Approved by Academic Cell" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="acc-alt">Alternative Arrangement (Scribe / Room)</Label>
              <Textarea id="acc-alt" value={altNote} onChange={(e) => setAltNote(e.target.value)} placeholder="Ground-floor room, reader/scribe…" />
            </div>
          </div>
          <FieldError id="acc-err" error={err} />
          <Button type="submit" className="min-h-11" disabled={saveMutation.isPending}>
            Save Accommodation
          </Button>
        </form>
      )}

      {!assignmentId ? (
        <EmptyState title="Select an assignment">Configure extra time (fixed or percentage), scribes, or separate-attempt rules.</EmptyState>
      ) : listQuery.isLoading ? (
        <OpsSkeleton rows={3} />
      ) : listQuery.error ? (
        <ErrorNote error={listQuery.error} onRetry={() => void listQuery.refetch()} />
      ) : !listQuery.data?.length ? (
        <EmptyState title="No accommodations configured">Students currently use standard timing and seating rules.</EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="border-b bg-muted/40 text-left text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Student</th>
                <th className="px-4 py-3 text-right">Extra %</th>
                <th className="px-4 py-3 text-right">Fixed Mins</th>
                <th className="px-4 py-3">Separate Attempt</th>
                <th className="px-4 py-3">Arrangement</th>
                {canManage && <th className="px-4 py-3 text-right">Remove</th>}
              </tr>
            </thead>
            <tbody className="divide-y">
              {listQuery.data.map((a) => (
                <tr key={a.id}>
                  <td className="px-4 py-3">
                    <div className="font-medium">{a.fullName ?? a.email}</div>
                    <div className="text-xs text-muted-foreground">{a.rollNumber ?? a.userId}</div>
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">{a.extraPercent}%</td>
                  <td className="px-4 py-3 text-right tabular-nums">{a.extraMinutesFixed}m</td>
                  <td className="px-4 py-3">
                    <Badge variant={a.separateAttemptAllowed ? 'success' : 'outline'}>
                      {a.separateAttemptAllowed ? 'Allowed' : 'No'}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">{a.altArrangementNote ?? a.note ?? '—'}</td>
                  {canManage && (
                    <td className="px-4 py-3 text-right">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-11 w-11 text-destructive"
                        aria-label={`Remove accommodation for ${a.fullName ?? a.email}`}
                        onClick={() => deleteMutation.mutate(a.userId)}
                      >
                        <Trash2 className="h-4 w-4" />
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
