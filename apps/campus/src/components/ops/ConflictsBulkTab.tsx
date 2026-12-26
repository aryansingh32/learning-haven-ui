import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { post } from '@/api/client';
import { formatDateTime, toLocalInput } from '@/components/common';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { FieldError } from './OpsPrimitives';
import type { ConflictReport, ExamRoom, OpsOptions } from './types';

interface DraftSlot {
  assignmentId: string;
  roomId: string;
  sessionLabel: string;
  startsAt: string;
  endsAt: string;
  labPractical: boolean;
  invigilatorId: string;
}

function makeDraftSlot(): DraftSlot {
  const s = new Date(Date.now() + 2 * 60 * 60 * 1000);
  const e = new Date(s.getTime() + 2 * 60 * 60 * 1000);
  return {
    assignmentId: '',
    roomId: '',
    sessionLabel: '',
    startsAt: toLocalInput(s),
    endsAt: toLocalInput(e),
    labPractical: false,
    invigilatorId: '',
  };
}

export function ConflictsBulkTab({
  orgId,
  options,
  rooms,
  canWrite,
}: {
  orgId: string;
  options: OpsOptions;
  rooms: ExamRoom[];
  canWrite: boolean;
}) {
  const qc = useQueryClient();

  // Conflict checker state
  const init = makeDraftSlot();
  const [chkAssignment, setChkAssignment] = useState('');
  const [chkRoom, setChkRoom] = useState('');
  const [chkInvigilator, setChkInvigilator] = useState('');
  const [chkStart, setChkStart] = useState(init.startsAt);
  const [chkEnd, setChkEnd] = useState(init.endsAt);
  const [chkError, setChkError] = useState<string | null>(null);
  const [report, setReport] = useState<ConflictReport | null>(null);

  // Bulk schedule state
  const [rows, setRows] = useState<DraftSlot[]>([makeDraftSlot()]);
  const [bulkError, setBulkError] = useState<string | null>(null);

  const checkMutation = useMutation({
    mutationFn: () =>
      post<ConflictReport>(`/orgs/${orgId}/ops/schedule/conflicts`, {
        assignmentId: chkAssignment || undefined,
        roomId: chkRoom || null,
        invigilatorIds: chkInvigilator ? [chkInvigilator] : [],
        startsAt: new Date(chkStart).toISOString(),
        endsAt: new Date(chkEnd).toISOString(),
      }),
    onSuccess: (data) => {
      setChkError(null);
      setReport(data);
    },
    onError: (err) => setChkError(err instanceof Error ? err.message : 'Conflict check failed.'),
  });

  const bulkMutation = useMutation({
    mutationFn: () =>
      post<{ count: number }>(`/orgs/${orgId}/ops/schedule/bulk`, {
        sessions: rows.map((r) => ({
          assignmentId: r.assignmentId,
          roomId: r.roomId || null,
          sessionLabel: r.sessionLabel.trim(),
          startsAt: new Date(r.startsAt).toISOString(),
          endsAt: new Date(r.endsAt).toISOString(),
          labPractical: r.labPractical,
          invigilatorIds: r.invigilatorId ? [r.invigilatorId] : [],
        })),
      }),
    onSuccess: (res) => {
      toast.success(`Scheduled ${res.count} session(s) cleanly.`);
      setRows([makeDraftSlot()]);
      setBulkError(null);
      void qc.invalidateQueries({ queryKey: ['ops-calendar', orgId] });
      void qc.invalidateQueries({ queryKey: ['ops-overview', orgId] });
    },
    onError: (err) => setBulkError(err instanceof Error ? err.message : 'Bulk scheduling failed due to conflicts.'),
  });

  function updateRow(idx: number, patch: Partial<DraftSlot>) {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  }

  function submitBulk() {
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (!r.assignmentId) return setBulkError(`Row ${i + 1}: select an assignment.`);
      if (!r.sessionLabel.trim()) return setBulkError(`Row ${i + 1}: enter a session label.`);
      if (new Date(r.endsAt) <= new Date(r.startsAt)) return setBulkError(`Row ${i + 1}: end time must follow start time.`);
    }
    setBulkError(null);
    bulkMutation.mutate();
  }

  return (
    <div className="space-y-6">
      {/* 3-Way Conflict Checker */}
      <section className="rounded-lg border bg-card p-4 space-y-4">
        <div>
          <h2 className="text-base font-semibold">3-Way Conflict Detector</h2>
          <p className="text-xs text-muted-foreground">
            Checks room overlaps, student batch clashes, and faculty invigilator double-bookings before scheduling.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="space-y-1">
            <Label htmlFor="chk-assign">Assignment (Batch)</Label>
            <select
              id="chk-assign"
              value={chkAssignment}
              onChange={(e) => setChkAssignment(e.target.value)}
              className="flex min-h-11 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            >
              <option value="">Any</option>
              {options.assignments.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.title} ({a.batchName})
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="chk-room">Room / Lab</Label>
            <select
              id="chk-room"
              value={chkRoom}
              onChange={(e) => setChkRoom(e.target.value)}
              className="flex min-h-11 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            >
              <option value="">None</option>
              {rooms.filter((r) => r.status !== 'archived').map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} ({r.centreName})
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="chk-inv">Invigilator</Label>
            <select
              id="chk-inv"
              value={chkInvigilator}
              onChange={(e) => setChkInvigilator(e.target.value)}
              className="flex min-h-11 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            >
              <option value="">None</option>
              {options.staff.map((st) => (
                <option key={st.userId} value={st.userId}>
                  {st.fullName ?? st.email} ({st.role})
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="chk-start">Starts At</Label>
            <Input id="chk-start" type="datetime-local" className="min-h-11" value={chkStart} onChange={(e) => setChkStart(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="chk-end">Ends At</Label>
            <Input id="chk-end" type="datetime-local" className="min-h-11" value={chkEnd} onChange={(e) => setChkEnd(e.target.value)} />
          </div>
        </div>
        <FieldError id="chk-error" error={chkError} />
        <Button
          type="button"
          className="min-h-11"
          onClick={() => {
            if (new Date(chkEnd) <= new Date(chkStart)) {
              setChkError('End time must be after start time.');
              return;
            }
            checkMutation.mutate();
          }}
          disabled={checkMutation.isPending}
        >
          {checkMutation.isPending ? 'Checking…' : 'Check Conflicts'}
        </Button>

        {report && (
          <div className="rounded-md border p-4 space-y-3">
            {!report.hasConflicts ? (
              <div className="flex items-center gap-2 text-sm font-medium text-success">
                <CheckCircle2 className="h-4 w-4" />
                Clear slot — no room, batch, or invigilator overlaps found.
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-sm font-medium text-destructive">
                  <AlertTriangle className="h-4 w-4" />
                  Conflicts detected in this window:
                </div>
                {report.roomConflicts.length > 0 && (
                  <div className="space-y-1">
                    <Badge variant="destructive">Room Conflicts ({report.roomConflicts.length})</Badge>
                    <ul className="list-disc pl-5 text-xs text-muted-foreground">
                      {report.roomConflicts.map((c) => (
                        <li key={c.sessionId}>
                          {c.sessionLabel} — {c.assignmentTitle} ({formatDateTime(c.startsAt)}–{formatDateTime(c.endsAt)})
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {report.batchConflicts.length > 0 && (
                  <div className="space-y-1">
                    <Badge variant="warning">Batch / Student Conflicts ({report.batchConflicts.length})</Badge>
                    <ul className="list-disc pl-5 text-xs text-muted-foreground">
                      {report.batchConflicts.map((c) => (
                        <li key={c.sessionId}>
                          {c.batchName}: {c.sessionLabel} — {c.assignmentTitle} ({formatDateTime(c.startsAt)}–{formatDateTime(c.endsAt)})
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {report.invigilatorConflicts.length > 0 && (
                  <div className="space-y-1">
                    <Badge variant="destructive">Invigilator Conflicts ({report.invigilatorConflicts.length})</Badge>
                    <ul className="list-disc pl-5 text-xs text-muted-foreground">
                      {report.invigilatorConflicts.map((c) => (
                        <li key={`${c.sessionId}-${c.userId}`}>
                          {c.fullName ?? c.email ?? c.userId}: {c.sessionLabel} ({formatDateTime(c.startsAt)}–{formatDateTime(c.endsAt)})
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Bulk Scheduler */}
      <section className="rounded-lg border bg-card p-4 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold">Bulk Exam Scheduler</h2>
            <p className="text-xs text-muted-foreground">
              Queue multiple slots and commit atomically once all conflicts pass validation.
            </p>
          </div>
          {canWrite && (
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={() => setRows((prev) => [...prev, makeDraftSlot()])}
            >
              <Plus className="mr-2 h-4 w-4" />
              Add Row
            </Button>
          )}
        </div>

        <div className="space-y-3">
          {rows.map((row, idx) => (
            <div key={idx} className="grid grid-cols-1 gap-3 rounded-md border bg-muted/20 p-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="space-y-1">
                <Label htmlFor={`bulk-label-${idx}`}>Label</Label>
                <Input
                  id={`bulk-label-${idx}`}
                  className="min-h-11"
                  placeholder={`Slot ${idx + 1}`}
                  value={row.sessionLabel}
                  onChange={(e) => updateRow(idx, { sessionLabel: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor={`bulk-assign-${idx}`}>Assignment</Label>
                <select
                  id={`bulk-assign-${idx}`}
                  value={row.assignmentId}
                  onChange={(e) => updateRow(idx, { assignmentId: e.target.value })}
                  className="flex min-h-11 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                >
                  <option value="">Choose…</option>
                  {options.assignments.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.title} ({a.batchName})
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor={`bulk-room-${idx}`}>Room / Lab</Label>
                <select
                  id={`bulk-room-${idx}`}
                  value={row.roomId}
                  onChange={(e) => updateRow(idx, { roomId: e.target.value })}
                  className="flex min-h-11 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                >
                  <option value="">Online / unassigned</option>
                  {rooms.filter((r) => r.status !== 'archived').map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} ({r.centreName})
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor={`bulk-inv-${idx}`}>Invigilator</Label>
                <select
                  id={`bulk-inv-${idx}`}
                  value={row.invigilatorId}
                  onChange={(e) => updateRow(idx, { invigilatorId: e.target.value })}
                  className="flex min-h-11 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                >
                  <option value="">Assign later</option>
                  {options.staff.map((st) => (
                    <option key={st.userId} value={st.userId}>
                      {st.fullName ?? st.email}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor={`bulk-start-${idx}`}>Starts At</Label>
                <Input
                  id={`bulk-start-${idx}`}
                  type="datetime-local"
                  className="min-h-11"
                  value={row.startsAt}
                  onChange={(e) => updateRow(idx, { startsAt: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor={`bulk-end-${idx}`}>Ends At</Label>
                <Input
                  id={`bulk-end-${idx}`}
                  type="datetime-local"
                  className="min-h-11"
                  value={row.endsAt}
                  onChange={(e) => updateRow(idx, { endsAt: e.target.value })}
                />
              </div>
              <div className="flex items-center gap-2 pt-5">
                <Checkbox
                  id={`bulk-lab-${idx}`}
                  checked={row.labPractical}
                  onCheckedChange={(c) => updateRow(idx, { labPractical: Boolean(c) })}
                />
                <Label htmlFor={`bulk-lab-${idx}`} className="font-normal">
                  Lab practical
                </Label>
              </div>
              <div className="flex items-end justify-end">
                <Button
                  type="button"
                  variant="ghost"
                  className="min-h-11 text-destructive"
                  disabled={rows.length === 1}
                  aria-label={`Remove bulk row ${idx + 1}`}
                  onClick={() => setRows((prev) => prev.filter((_, i) => i !== idx))}
                >
                  <Trash2 className="mr-1.5 h-4 w-4" />
                  Remove
                </Button>
              </div>
            </div>
          ))}
        </div>

        <FieldError id="bulk-error" error={bulkError} />
        {canWrite && (
          <Button type="button" className="min-h-11" onClick={submitBulk} disabled={bulkMutation.isPending}>
            {bulkMutation.isPending ? 'Scheduling batch…' : `Schedule ${rows.length} Session(s)`}
          </Button>
        )}
      </section>
    </div>
  );
}
