import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BadgeCheck, PlayCircle, UserCheck, UserX } from 'lucide-react';
import { toast } from 'sonner';
import { api, post } from '@/api/client';
import { EmptyState, ErrorNote } from '@/components/common';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { AttendanceStatusBadge, KpiCard, OpsSkeleton } from './OpsPrimitives';
import type { AttendanceResponse, AttendanceStatus, OpsOptions } from './types';

export function AttendanceTab({
  orgId,
  options,
  canWrite,
}: {
  orgId: string;
  options: OpsOptions;
  canWrite: boolean;
}) {
  const qc = useQueryClient();
  const [assignmentId, setAssignmentId] = useState(options.assignments[0]?.id ?? '');

  const query = useQuery({
    queryKey: ['ops-attendance', orgId, assignmentId],
    queryFn: () => api<AttendanceResponse>(`/orgs/${orgId}/ops/assignments/${assignmentId}/attendance`),
    enabled: Boolean(assignmentId),
  });

  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ['ops-attendance', orgId, assignmentId] });
    void qc.invalidateQueries({ queryKey: ['ops-overview', orgId] });
  };

  const checkInMutation = useMutation({
    mutationFn: ({ userId, status }: { userId: string; status: AttendanceStatus }) =>
      post(`/orgs/${orgId}/ops/assignments/${assignmentId}/check-in`, { userId, status }),
    onSuccess: () => {
      toast.success('Attendance updated.');
      invalidate();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Check-in failed.'),
  });

  const verifyMutation = useMutation({
    mutationFn: ({ userId, verified }: { userId: string; verified: boolean }) =>
      post(`/orgs/${orgId}/ops/assignments/${assignmentId}/verify-identity`, {
        userId,
        verified,
        note: verified ? 'Photo ID verified at desk' : null,
      }),
    onSuccess: () => {
      toast.success('Identity status updated.');
      invalidate();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Identity verification failed.'),
  });

  const authMutation = useMutation({
    mutationFn: ({ userId, authorized }: { userId: string; authorized: boolean }) =>
      post(`/orgs/${orgId}/ops/assignments/${assignmentId}/authorize-start`, { userId, authorized }),
    onSuccess: () => {
      toast.success('Start authorization updated.');
      invalidate();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Authorization failed.'),
  });

  const absenteesMutation = useMutation({
    mutationFn: () => post<{ markedAbsent: number }>(`/orgs/${orgId}/ops/assignments/${assignmentId}/mark-absentees`, {}),
    onSuccess: (res) => {
      toast.success(`Marked ${res.markedAbsent} student(s) absent.`);
      invalidate();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Failed to mark absentees.'),
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-lg border bg-card p-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1.5 flex-1 max-w-xl">
          <Label htmlFor="att-assign">Select Assignment</Label>
          <select
            id="att-assign"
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

        {canWrite && assignmentId && (
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            onClick={() => absenteesMutation.mutate()}
            disabled={absenteesMutation.isPending}
          >
            <UserX className="mr-2 h-4 w-4" />
            Mark Unstarted Absent
          </Button>
        )}
      </div>

      {!assignmentId ? (
        <EmptyState title="Select an assignment">Pick an exam assignment to verify IDs, check students in, and authorize starts.</EmptyState>
      ) : query.isLoading ? (
        <OpsSkeleton />
      ) : query.error ? (
        <ErrorNote error={query.error} onRetry={() => void query.refetch()} />
      ) : query.data ? (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <KpiCard label="Total Eligible" value={query.data.summary.total} />
            <KpiCard label="Present / Checked In" value={query.data.summary.present + query.data.summary.checkedIn} tone="success" />
            <KpiCard label="ID Verified" value={query.data.summary.identityVerified} />
            <KpiCard label="Absent" value={query.data.summary.absent} tone={query.data.summary.absent > 0 ? 'danger' : 'default'} />
          </div>

          {query.data.rows.length === 0 ? (
            <EmptyState title="No eligible students found">Verify batch enrollment and eligibility criteria for this assignment.</EmptyState>
          ) : (
            <div className="overflow-x-auto rounded-lg border bg-card">
              <table className="w-full min-w-[820px] text-sm">
                <thead className="border-b bg-muted/40 text-left text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3">Student</th>
                    <th className="px-4 py-3">Seat / Room</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Identity</th>
                    <th className="px-4 py-3">Start Auth</th>
                    {canWrite && <th className="px-4 py-3 text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {query.data.rows.map((row) => (
                    <tr key={row.userId} className="hover:bg-muted/20">
                      <td className="px-4 py-3">
                        <div className="font-medium">{row.fullName ?? row.email}</div>
                        <div className="text-xs text-muted-foreground">
                          {row.rollNumber ?? 'No roll'} {row.admitCardNumber ? `· ${row.admitCardNumber}` : ''}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs tabular-nums">
                        {row.seatNumber ? (
                          <>
                            <span className="font-mono font-semibold">{row.seatNumber}</span>
                            <div className="text-muted-foreground">{row.roomName ?? '—'}</div>
                          </>
                        ) : (
                          'Unseated'
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <AttendanceStatusBadge status={row.status} />
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={row.identityVerified ? 'success' : 'outline'}>
                          {row.identityVerified ? 'Verified' : 'Pending'}
                        </Badge>
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={row.startAuthorized ? 'success' : 'outline'}>
                          {row.startAuthorized ? 'Authorized' : 'Locked'}
                        </Badge>
                      </td>
                      {canWrite && (
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap justify-end gap-1.5">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="min-h-11"
                              aria-label={`Check in ${row.fullName ?? row.email}`}
                              onClick={() => checkInMutation.mutate({ userId: row.userId, status: 'checked_in' })}
                            >
                              <UserCheck className="mr-1 h-3.5 w-3.5" />
                              Check In
                            </Button>
                            <Button
                              type="button"
                              variant={row.identityVerified ? 'secondary' : 'outline'}
                              size="sm"
                              className="min-h-11"
                              aria-label={`Verify ID for ${row.fullName ?? row.email}`}
                              onClick={() => verifyMutation.mutate({ userId: row.userId, verified: !row.identityVerified })}
                            >
                              <BadgeCheck className="mr-1 h-3.5 w-3.5" />
                              {row.identityVerified ? 'Verified' : 'Verify ID'}
                            </Button>
                            <Button
                              type="button"
                              variant={row.startAuthorized ? 'secondary' : 'default'}
                              size="sm"
                              className="min-h-11"
                              disabled={!row.identityVerified && !row.startAuthorized}
                              title={!row.identityVerified ? 'Verify identity before authorizing start' : undefined}
                              aria-label={`Authorize start for ${row.fullName ?? row.email}`}
                              onClick={() => authMutation.mutate({ userId: row.userId, authorized: !row.startAuthorized })}
                            >
                              <PlayCircle className="mr-1 h-3.5 w-3.5" />
                              {row.startAuthorized ? 'Revoke' : 'Authorize'}
                            </Button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      ) : null}
    </div>
  );
}
