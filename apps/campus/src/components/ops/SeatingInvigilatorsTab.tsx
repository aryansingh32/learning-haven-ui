import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Armchair, ShieldCheck, Trash2, Users } from 'lucide-react';
import { toast } from 'sonner';
import { api, del, post } from '@/api/client';
import { EmptyState, ErrorNote, formatDateTime } from '@/components/common';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { FieldError, OpsSkeleton } from './OpsPrimitives';
import type { ExamSession, InvigilatorAllocation, OpsOptions, SeatAllocation } from './types';

export function SeatingInvigilatorsTab({
  orgId,
  options,
  sessions,
  canWrite,
  canManageInfra,
}: {
  orgId: string;
  options: OpsOptions;
  sessions: ExamSession[];
  canWrite: boolean;
  canManageInfra: boolean;
}) {
  const qc = useQueryClient();
  const [sessionId, setSessionId] = useState(sessions[0]?.id ?? '');
  const [prefix, setPrefix] = useState('S');
  const [replaceExisting, setReplaceExisting] = useState(false);
  const [invUserId, setInvUserId] = useState('');
  const [roleLabel, setRoleLabel] = useState('Invigilator');
  const [invError, setInvError] = useState<string | null>(null);
  const [seatError, setSeatError] = useState<string | null>(null);

  const selectedSession = sessions.find((s) => s.id === sessionId);

  const seatingQuery = useQuery({
    queryKey: ['ops-seating', orgId, sessionId],
    queryFn: () => api<SeatAllocation[]>(`/orgs/${orgId}/ops/sessions/${sessionId}/seating`),
    enabled: Boolean(sessionId),
  });

  const invQuery = useQuery({
    queryKey: ['ops-invigilators', orgId, sessionId],
    queryFn: () => api<InvigilatorAllocation[]>(`/orgs/${orgId}/ops/sessions/${sessionId}/invigilators`),
    enabled: Boolean(sessionId),
  });

  const autoSeatMutation = useMutation({
    mutationFn: () =>
      post<{ seated: number; totalSeated: number; capacity: number }>(`/orgs/${orgId}/ops/sessions/${sessionId}/auto-seat`, {
        prefix: prefix.trim() || 'S',
        replaceExisting,
        prioritizeWorkstations: true,
      }),
    onSuccess: (res) => {
      toast.success(`Seated ${res.seated} student(s). Total: ${res.totalSeated} / ${res.capacity}.`);
      setSeatError(null);
      void qc.invalidateQueries({ queryKey: ['ops-seating', orgId, sessionId] });
      void qc.invalidateQueries({ queryKey: ['ops-calendar', orgId] });
    },
    onError: (e) => setSeatError(e instanceof Error ? e.message : 'Auto-seating failed.'),
  });

  const removeSeat = useMutation({
    mutationFn: (seatId: string) => del(`/orgs/${orgId}/ops/sessions/${sessionId}/seating/${seatId}`),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['ops-seating', orgId, sessionId] });
      void qc.invalidateQueries({ queryKey: ['ops-calendar', orgId] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Remove seat failed.'),
  });

  const assignInv = useMutation({
    mutationFn: () =>
      post(`/orgs/${orgId}/ops/sessions/${sessionId}/invigilators`, {
        userId: invUserId,
        roleLabel: roleLabel.trim() || 'Invigilator',
      }),
    onSuccess: () => {
      toast.success('Invigilator assigned.');
      setInvUserId('');
      setInvError(null);
      void qc.invalidateQueries({ queryKey: ['ops-invigilators', orgId, sessionId] });
      void qc.invalidateQueries({ queryKey: ['ops-calendar', orgId] });
    },
    onError: (e) => setInvError(e instanceof Error ? e.message : 'Invigilator assignment failed.'),
  });

  const removeInv = useMutation({
    mutationFn: (id: string) => del(`/orgs/${orgId}/ops/sessions/${sessionId}/invigilators/${id}`),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['ops-invigilators', orgId, sessionId] });
      void qc.invalidateQueries({ queryKey: ['ops-calendar', orgId] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Remove invigilator failed.'),
  });

  return (
    <div className="space-y-6">
      <div className="rounded-lg border bg-card p-4">
        <div className="space-y-1.5 max-w-xl">
          <Label htmlFor="seat-session">Select Exam Session</Label>
          <select
            id="seat-session"
            value={sessionId}
            onChange={(e) => setSessionId(e.target.value)}
            className="flex min-h-11 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
          >
            <option value="">Choose session…</option>
            {sessions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.sessionLabel} — {s.assignmentTitle} ({formatDateTime(s.startsAt)})
              </option>
            ))}
          </select>
        </div>
        {selectedSession && (
          <div className="mt-3 flex flex-wrap gap-3 text-xs text-muted-foreground tabular-nums">
            <span>Venue: {selectedSession.roomName ?? 'Online / Unassigned'}</span>
            <span>Capacity: {selectedSession.roomCapacity ?? '—'}</span>
            <span>Seated: {selectedSession.seatedCount}</span>
            {selectedSession.labPractical && <Badge variant="secondary">Lab Practical</Badge>}
          </div>
        )}
      </div>

      {!sessionId ? (
        <EmptyState title="Choose an exam session">Select a scheduled session to manage seating and invigilators.</EmptyState>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Seating Plan */}
          <section className="rounded-lg border bg-card p-4 space-y-4">
            <div className="flex items-center gap-2">
              <Armchair className="h-4 w-4 text-muted-foreground" />
              <h2 className="text-base font-semibold">Seating Allocation</h2>
            </div>

            {canWrite && (
              <div className="space-y-3 rounded-md border bg-muted/20 p-3">
                <div className="flex flex-wrap items-end gap-3">
                  <div className="space-y-1">
                    <Label htmlFor="auto-prefix">Seat Prefix</Label>
                    <Input id="auto-prefix" className="min-h-11 w-28" value={prefix} onChange={(e) => setPrefix(e.target.value)} />
                  </div>
                  <div className="flex items-center gap-2 pb-2">
                    <Checkbox
                      id="auto-replace"
                      checked={replaceExisting}
                      onCheckedChange={(c) => setReplaceExisting(Boolean(c))}
                    />
                    <Label htmlFor="auto-replace" className="font-normal text-xs">
                      Replace existing seats
                    </Label>
                  </div>
                  <Button
                    type="button"
                    className="min-h-11"
                    onClick={() => autoSeatMutation.mutate()}
                    disabled={autoSeatMutation.isPending}
                  >
                    {autoSeatMutation.isPending ? 'Generating…' : 'Auto-Seat Students'}
                  </Button>
                </div>
                <FieldError id="auto-seat-err" error={seatError} />
              </div>
            )}

            {seatingQuery.isLoading ? (
              <OpsSkeleton rows={3} />
            ) : seatingQuery.error ? (
              <ErrorNote error={seatingQuery.error} onRetry={() => void seatingQuery.refetch()} />
            ) : !seatingQuery.data?.length ? (
              <EmptyState title="No seats assigned">Run Auto-Seat Students to assign seats and lab workstations.</EmptyState>
            ) : (
              <div className="overflow-x-auto rounded-md border">
                <table className="w-full min-w-[420px] text-sm">
                  <thead className="border-b bg-muted/40 text-left text-xs uppercase text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2.5">Seat</th>
                      <th className="px-3 py-2.5">Student</th>
                      <th className="px-3 py-2.5">Workstation</th>
                      {canWrite && <th className="px-3 py-2.5 text-right">Action</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {seatingQuery.data.map((st) => (
                      <tr key={st.id}>
                        <td className="px-3 py-2 font-mono text-xs font-semibold tabular-nums">{st.seatNumber}</td>
                        <td className="px-3 py-2">
                          <div className="font-medium">{st.fullName ?? st.email}</div>
                          <div className="text-xs text-muted-foreground">{st.rollNumber ?? st.email}</div>
                        </td>
                        <td className="px-3 py-2 font-mono text-xs">{st.workstationLabel ?? '—'}</td>
                        {canWrite && (
                          <td className="px-3 py-2 text-right">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-11 w-11 text-destructive"
                              aria-label={`Remove seat ${st.seatNumber}`}
                              onClick={() => removeSeat.mutate(st.id)}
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
          </section>

          {/* Invigilators */}
          <section className="rounded-lg border bg-card p-4 space-y-4">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-muted-foreground" />
              <h2 className="text-base font-semibold">Invigilators (Staff Only)</h2>
            </div>

            {canManageInfra && (
              <div className="space-y-3 rounded-md border bg-muted/20 p-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label htmlFor="inv-staff">Staff Member</Label>
                    <select
                      id="inv-staff"
                      value={invUserId}
                      onChange={(e) => setInvUserId(e.target.value)}
                      className="flex min-h-11 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    >
                      <option value="">Choose staff…</option>
                      {options.staff.map((st) => (
                        <option key={st.userId} value={st.userId}>
                          {st.fullName ?? st.email} ({st.role})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="inv-role">Duty Label</Label>
                    <Input id="inv-role" className="min-h-11" value={roleLabel} onChange={(e) => setRoleLabel(e.target.value)} placeholder="Chief Invigilator" />
                  </div>
                </div>
                <FieldError id="inv-err" error={invError} />
                <Button
                  type="button"
                  className="min-h-11"
                  onClick={() => {
                    if (!invUserId) return setInvError('Select a staff member.');
                    assignInv.mutate();
                  }}
                  disabled={assignInv.isPending}
                >
                  <Users className="mr-1.5 h-4 w-4" />
                  Assign Invigilator
                </Button>
              </div>
            )}

            {invQuery.isLoading ? (
              <OpsSkeleton rows={3} />
            ) : invQuery.error ? (
              <ErrorNote error={invQuery.error} onRetry={() => void invQuery.refetch()} />
            ) : !invQuery.data?.length ? (
              <EmptyState title="No invigilators assigned">Assign active staff members to supervise this session.</EmptyState>
            ) : (
              <div className="space-y-2">
                {invQuery.data.map((inv) => (
                  <div key={inv.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3">
                    <div>
                      <div className="font-medium text-sm">{inv.fullName ?? inv.email}</div>
                      <div className="text-xs text-muted-foreground">
                        {inv.roleLabel} · {inv.role}
                      </div>
                    </div>
                    {canManageInfra && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-11 w-11 text-destructive"
                        aria-label={`Remove invigilator ${inv.fullName ?? inv.email}`}
                        onClick={() => removeInv.mutate(inv.id)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
