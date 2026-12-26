import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Plus } from 'lucide-react';
import { api, patch, post } from '@/api/client';
import { EmptyState, ErrorNote, Field, formatDateTime, Loading, toLocalInput } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { DriveSelector, InterviewOutcomeBadge } from './PlacementPrimitives';
import type { DriveInterview, DriveRoundV2, InterviewOutcome, PlacementOptions } from './types';

export function InterviewsTab({
  orgId,
  options,
  driveId,
  onDriveChange,
  canManage,
}: {
  orgId: string;
  options: PlacementOptions;
  driveId: string;
  onDriveChange: (id: string) => void;
  canManage: boolean;
}) {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<DriveInterview | null>(null);
  const [form, setForm] = useState({
    roundId: '',
    studentId: '',
    interviewerId: '',
    scheduledAt: toLocalInput(new Date(Date.now() + 86_400_000)),
    durationMinutes: '30',
    locationOrLink: '',
  });

  const rounds = useQuery({
    queryKey: ['placement-v2-rounds', orgId, driveId],
    queryFn: () => api<DriveRoundV2[]>(`/orgs/${orgId}/placement-v2/drives/${driveId}/rounds`),
    enabled: Boolean(driveId),
  });

  const interviews = useQuery({
    queryKey: ['placement-v2-interviews', orgId, driveId],
    queryFn: () => api<DriveInterview[]>(`/orgs/${orgId}/placement-v2/drives/${driveId}/interviews`),
    enabled: Boolean(driveId),
  });

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['placement-v2-interviews', orgId, driveId] });
    void qc.invalidateQueries({ queryKey: ['placement-v2-history', orgId] });
  };

  const schedule = useMutation({
    mutationFn: () =>
      post(`/orgs/${orgId}/placement-v2/drives/${driveId}/interviews`, {
        roundId: form.roundId || null,
        studentId: form.studentId,
        interviewerId: form.interviewerId || null,
        scheduledAt: new Date(form.scheduledAt).toISOString(),
        durationMinutes: Number(form.durationMinutes) || 30,
        locationOrLink: form.locationOrLink || null,
      }),
    onSuccess: () => {
      toast.success('Interview scheduled.');
      setForm({ ...form, studentId: '', locationOrLink: '' });
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!driveId) {
    return (
      <EmptyState title="No placement drives yet">
        Create a placement drive first to schedule interviews and record feedback.
      </EmptyState>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <DriveSelector drives={options.drives} value={driveId} onChange={onDriveChange} />
      </div>

      {canManage && (
        <form
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            schedule.mutate();
          }}
          className="grid gap-3 rounded-lg border bg-card p-4 sm:grid-cols-6"
        >
          <Field label="Student" htmlFor="iv-stu">
            <select
              id="iv-stu"
              required
              value={form.studentId}
              onChange={(e) => setForm({ ...form, studentId: e.target.value })}
              className="h-10 w-full rounded-md border border-input bg-card px-3 text-sm"
            >
              <option value="">Select…</option>
              {options.students.map((s) => (
                <option key={s.userId} value={s.userId}>
                  {s.rollNumber ? `${s.rollNumber} — ` : ''}{s.name ?? s.email}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Interviewer" htmlFor="iv-int">
            <select
              id="iv-int"
              value={form.interviewerId}
              onChange={(e) => setForm({ ...form, interviewerId: e.target.value })}
              className="h-10 w-full rounded-md border border-input bg-card px-3 text-sm"
            >
              <option value="">Unassigned</option>
              {options.interviewers.map((m) => (
                <option key={m.userId} value={m.userId}>{m.name ?? m.email}</option>
              ))}
            </select>
          </Field>
          <Field label="Round" htmlFor="iv-round">
            <select
              id="iv-round"
              value={form.roundId}
              onChange={(e) => setForm({ ...form, roundId: e.target.value })}
              className="h-10 w-full rounded-md border border-input bg-card px-3 text-sm"
            >
              <option value="">General</option>
              {(rounds.data ?? []).map((r) => (
                <option key={r.id} value={r.id}>R{r.roundNumber}: {r.name}</option>
              ))}
            </select>
          </Field>
          <Field label="Date & time" htmlFor="iv-at">
            <Input id="iv-at" type="datetime-local" required value={form.scheduledAt} onChange={(e) => setForm({ ...form, scheduledAt: e.target.value })} />
          </Field>
          <Field label="Room / meeting link" htmlFor="iv-loc">
            <Input id="iv-loc" value={form.locationOrLink} onChange={(e) => setForm({ ...form, locationOrLink: e.target.value })} placeholder="Room 204 / URL" />
          </Field>
          <div className="flex items-end">
            <Button type="submit" disabled={schedule.isPending} className="w-full">
              <Plus className="mr-1.5 h-4 w-4" /> Schedule
            </Button>
          </div>
        </form>
      )}

      {interviews.isLoading ? (
        <Loading label="Loading interviews…" />
      ) : interviews.error ? (
        <ErrorNote error={interviews.error} onRetry={() => void interviews.refetch()} />
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <table className="w-full text-sm">
            <thead className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-2.5 font-medium">When</th>
                <th className="px-4 py-2.5 font-medium">Student</th>
                <th className="px-4 py-2.5 font-medium">Round</th>
                <th className="px-4 py-2.5 font-medium">Interviewer</th>
                <th className="px-4 py-2.5 font-medium">Location / Link</th>
                <th className="px-4 py-2.5 font-medium">Outcome</th>
                <th className="px-4 py-2.5 text-right font-medium">Score</th>
                <th className="px-4 py-2.5 text-right font-medium">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {(interviews.data ?? []).length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-6 text-center text-muted-foreground">No interviews scheduled for this drive yet.</td>
                </tr>
              ) : (
                interviews.data!.map((iv) => (
                  <tr key={iv.id} className="hover:bg-accent/40">
                    <td className="whitespace-nowrap px-4 py-3 text-muted-foreground tabular">{formatDateTime(iv.scheduledAt)}</td>
                    <td className="px-4 py-3 font-medium">
                      {iv.studentName ?? iv.studentEmail ?? iv.studentId}
                      {iv.rollNumber && <p className="font-mono text-xs font-normal text-muted-foreground">{iv.rollNumber}</p>}
                    </td>
                    <td className="px-4 py-3">{iv.roundName ?? 'General'}</td>
                    <td className="px-4 py-3 text-muted-foreground">{iv.interviewerName ?? 'Unassigned'}</td>
                    <td className="px-4 py-3 text-muted-foreground">{iv.locationOrLink ?? '—'}</td>
                    <td className="px-4 py-3"><InterviewOutcomeBadge outcome={iv.outcome} /></td>
                    <td className="px-4 py-3 text-right tabular">{iv.score !== null ? `${iv.score}/100` : '—'}</td>
                    <td className="px-4 py-3 text-right">
                      <Button size="sm" variant="outline" onClick={() => setEditing(iv)}>Update</Button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {editing && (
        <UpdateInterviewDialog
          orgId={orgId}
          driveId={driveId}
          interview={editing}
          onClose={() => setEditing(null)}
          onSaved={refresh}
        />
      )}
    </div>
  );
}

function UpdateInterviewDialog({
  orgId,
  driveId,
  interview,
  onClose,
  onSaved,
}: {
  orgId: string;
  driveId: string;
  interview: DriveInterview;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [outcome, setOutcome] = useState<InterviewOutcome>(interview.outcome);
  const [score, setScore] = useState(interview.score !== null ? String(interview.score) : '');
  const [feedback, setFeedback] = useState(interview.feedback ?? '');
  const [locationOrLink, setLocationOrLink] = useState(interview.locationOrLink ?? '');

  const save = useMutation({
    mutationFn: () =>
      patch(`/orgs/${orgId}/placement-v2/drives/${driveId}/interviews/${interview.id}`, {
        outcome,
        score: score.trim() === '' ? null : Number(score),
        feedback: feedback.trim() || null,
        locationOrLink: locationOrLink.trim() || null,
      }),
    onSuccess: () => {
      toast.success('Interview updated.');
      onSaved();
      onClose();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Update interview — {interview.studentName ?? interview.studentId}</DialogTitle>
        </DialogHeader>
        <form
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            save.mutate();
          }}
          className="space-y-4"
        >
          <Field label="Outcome" htmlFor="iv-out">
            <select
              id="iv-out"
              value={outcome}
              onChange={(e) => setOutcome(e.target.value as InterviewOutcome)}
              className="h-10 w-full rounded-md border border-input bg-card px-3 text-sm"
            >
              <option value="scheduled">Scheduled</option>
              <option value="completed">Completed</option>
              <option value="hold">On hold</option>
              <option value="selected">Selected</option>
              <option value="rejected">Rejected</option>
              <option value="no_show">No show</option>
            </select>
          </Field>
          <Field label="Score (0–100, optional)" htmlFor="iv-score">
            <Input id="iv-score" type="number" min={0} max={100} step="0.5" value={score} onChange={(e) => setScore(e.target.value)} />
          </Field>
          <Field label="Location or link" htmlFor="iv-link">
            <Input id="iv-link" value={locationOrLink} onChange={(e) => setLocationOrLink(e.target.value)} />
          </Field>
          <Field label="Feedback" htmlFor="iv-fb">
            <Textarea id="iv-fb" rows={3} value={feedback} onChange={(e) => setFeedback(e.target.value)} placeholder="Structured notes on problem solving, fundamentals, and clarity." />
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={save.isPending}>Save update</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
