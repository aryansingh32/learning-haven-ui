import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { CheckCircle2, Plus, Trash2 } from 'lucide-react';
import { api, del, post } from '@/api/client';
import { EmptyState, ErrorNote, Field, formatDateTime, Loading } from '@/components/common';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { DriveSelector, ROUND_KIND_LABEL, ScoreOutcomeBadge } from './PlacementPrimitives';
import type { DriveRoundScore, DriveRoundV2, PlacementOptions, RoundKind } from './types';

export function RoundsShortlistTab({
  orgId,
  options,
  driveId,
  onDriveChange,
  canManage,
  canGrade,
}: {
  orgId: string;
  options: PlacementOptions;
  driveId: string;
  onDriveChange: (id: string) => void;
  canManage: boolean;
  canGrade: boolean;
}) {
  const qc = useQueryClient();
  const [selectedRoundId, setSelectedRoundId] = useState('');
  const [cutoffInput, setCutoffInput] = useState('');
  const [newRound, setNewRound] = useState({ name: '', kind: 'aptitude' as RoundKind, assignmentId: '', cutoffPercent: '60', scheduledAt: '' });
  const [scoreEntry, setScoreEntry] = useState({ studentId: '', score: '', maxScore: '100', notes: '' });

  const rounds = useQuery({
    queryKey: ['placement-v2-rounds', orgId, driveId],
    queryFn: () => api<DriveRoundV2[]>(`/orgs/${orgId}/placement-v2/drives/${driveId}/rounds`),
    enabled: Boolean(driveId),
  });

  const activeRoundId = selectedRoundId && rounds.data?.some((r) => r.id === selectedRoundId)
    ? selectedRoundId
    : rounds.data?.[0]?.id ?? '';
  const activeRound = rounds.data?.find((r) => r.id === activeRoundId) ?? null;

  const scores = useQuery({
    queryKey: ['placement-v2-scores', orgId, driveId, activeRoundId],
    queryFn: () => api<DriveRoundScore[]>(`/orgs/${orgId}/placement-v2/drives/${driveId}/round-scores${activeRoundId ? `?roundId=${activeRoundId}` : ''}`),
    enabled: Boolean(driveId),
  });

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['placement-v2-rounds', orgId, driveId] });
    void qc.invalidateQueries({ queryKey: ['placement-v2-scores', orgId, driveId] });
    void qc.invalidateQueries({ queryKey: ['placement-v2-history', orgId] });
  };

  const addRound = useMutation({
    mutationFn: () =>
      post(`/orgs/${orgId}/placement-v2/drives/${driveId}/rounds`, {
        name: newRound.name,
        kind: newRound.kind,
        assignmentId: newRound.assignmentId || null,
        cutoffPercent: newRound.cutoffPercent === '' ? null : Number(newRound.cutoffPercent),
        scheduledAt: newRound.scheduledAt ? new Date(newRound.scheduledAt).toISOString() : null,
      }),
    onSuccess: () => {
      toast.success('Round added.');
      setNewRound({ name: '', kind: 'aptitude', assignmentId: '', cutoffPercent: '60', scheduledAt: '' });
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const removeRound = useMutation({
    mutationFn: (id: string) => del(`/orgs/${orgId}/placement-v2/drives/${driveId}/rounds/${id}`),
    onSuccess: () => {
      toast.success('Round removed.');
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const saveScore = useMutation({
    mutationFn: () =>
      post(`/orgs/${orgId}/placement-v2/drives/${driveId}/round-scores`, {
        roundId: activeRoundId,
        entries: [
          {
            studentId: scoreEntry.studentId,
            score: Number(scoreEntry.score),
            maxScore: Number(scoreEntry.maxScore),
            notes: scoreEntry.notes || null,
          },
        ],
      }),
    onSuccess: () => {
      toast.success('Score recorded.');
      setScoreEntry({ studentId: '', score: '', maxScore: scoreEntry.maxScore, notes: '' });
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const shortlist = useMutation({
    mutationFn: () =>
      post<{ evaluated: number; shortlisted: number; rejected: number; cutoffPercent: number }>(
        `/orgs/${orgId}/placement-v2/drives/${driveId}/rounds/${activeRoundId}/shortlist`,
        {
          cutoffPercent: cutoffInput !== '' ? Number(cutoffInput) : activeRound?.cutoffPercent ?? undefined,
          persistCutoff: true,
          syncRegistrations: true,
        }
      ),
    onSuccess: (res) => {
      toast.success(`Cutoff ${res.cutoffPercent}% applied: ${res.shortlisted} shortlisted, ${res.rejected} rejected.`);
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!driveId) {
    return (
      <EmptyState title="No placement drives yet">
        Create a placement drive in Placements first to configure rounds, scores, and cutoff shortlisting.
      </EmptyState>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <DriveSelector drives={options.drives} value={driveId} onChange={onDriveChange} />
      </div>

      {rounds.isLoading ? (
        <Loading label="Loading drive rounds…" />
      ) : rounds.error ? (
        <ErrorNote error={rounds.error} onRetry={() => void rounds.refetch()} />
      ) : (
        <div className="space-y-4">
          <div className="overflow-x-auto rounded-lg border bg-card">
            <table className="w-full text-sm">
              <thead className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 font-medium">#</th>
                  <th className="px-4 py-2.5 font-medium">Round</th>
                  <th className="px-4 py-2.5 font-medium">Kind</th>
                  <th className="px-4 py-2.5 font-medium">Cutoff</th>
                  <th className="px-4 py-2.5 font-medium">Scheduled</th>
                  <th className="px-4 py-2.5 text-right font-medium">Scored</th>
                  <th className="px-4 py-2.5 text-right font-medium">Shortlisted</th>
                  {canManage && <th className="px-4 py-2.5 text-right font-medium">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y">
                {(rounds.data ?? []).length === 0 ? (
                  <tr>
                    <td colSpan={canManage ? 8 : 7} className="px-4 py-6 text-center text-muted-foreground">
                      No v2 rounds configured for this drive yet.
                    </td>
                  </tr>
                ) : (
                  rounds.data!.map((r) => (
                    <tr
                      key={r.id}
                      onClick={() => setSelectedRoundId(r.id)}
                      className={r.id === activeRoundId ? 'cursor-pointer bg-primary/5' : 'cursor-pointer hover:bg-accent/40'}
                    >
                      <td className="px-4 py-3 tabular font-medium">{r.roundNumber}</td>
                      <td className="px-4 py-3 font-medium">
                        {r.name}
                        {r.assignmentTitle && <p className="text-xs font-normal text-muted-foreground">{r.assignmentTitle}</p>}
                      </td>
                      <td className="px-4 py-3"><Badge variant="outline">{ROUND_KIND_LABEL[r.kind]}</Badge></td>
                      <td className="px-4 py-3 tabular">{r.cutoffPercent !== null ? `${r.cutoffPercent}%` : '—'}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">{formatDateTime(r.scheduledAt)}</td>
                      <td className="px-4 py-3 text-right tabular">{r.counts.scored}</td>
                      <td className="px-4 py-3 text-right tabular">{r.counts.shortlisted}</td>
                      {canManage && (
                        <td className="px-4 py-3 text-right">
                          <Button
                            size="sm"
                            variant="ghost"
                            aria-label={`Remove ${r.name}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              removeRound.mutate(r.id);
                            }}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {canManage && (
            <form
              onSubmit={(e: FormEvent) => {
                e.preventDefault();
                addRound.mutate();
              }}
              className="grid gap-3 rounded-lg border bg-card p-4 sm:grid-cols-6"
            >
              <div className="sm:col-span-2">
                <Field label="Round name" htmlFor="r2-name">
                  <Input id="r2-name" required value={newRound.name} onChange={(e) => setNewRound({ ...newRound, name: e.target.value })} placeholder="Coding Round 1" />
                </Field>
              </div>
              <Field label="Kind" htmlFor="r2-kind">
                <select
                  id="r2-kind"
                  value={newRound.kind}
                  onChange={(e) => setNewRound({ ...newRound, kind: e.target.value as RoundKind })}
                  className="h-10 w-full rounded-md border border-input bg-card px-3 text-sm"
                >
                  {Object.entries(ROUND_KIND_LABEL).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
              </Field>
              <Field label="Cutoff %" htmlFor="r2-cutoff">
                <Input id="r2-cutoff" type="number" min={0} max={100} step="0.5" value={newRound.cutoffPercent} onChange={(e) => setNewRound({ ...newRound, cutoffPercent: e.target.value })} />
              </Field>
              <Field label="Linked assignment" htmlFor="r2-assign">
                <select
                  id="r2-assign"
                  value={newRound.assignmentId}
                  onChange={(e) => setNewRound({ ...newRound, assignmentId: e.target.value })}
                  className="h-10 w-full rounded-md border border-input bg-card px-3 text-sm"
                >
                  <option value="">None</option>
                  {options.assignments.map((a) => (
                    <option key={a.id} value={a.id}>{a.title}</option>
                  ))}
                </select>
              </Field>
              <div className="flex items-end">
                <Button type="submit" disabled={addRound.isPending} className="w-full">
                  <Plus className="mr-1.5 h-4 w-4" /> Add round
                </Button>
              </div>
            </form>
          )}
        </div>
      )}

      {activeRound && (
        <div className="space-y-4 rounded-lg border bg-card p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold">
                Round {activeRound.roundNumber}: {activeRound.name}
              </h3>
              <p className="text-xs text-muted-foreground">
                Record round scores and auto-shortlist candidates against the cutoff percentage. All shortlist changes write to the immutable placement history.
              </p>
            </div>
            {canManage && (
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  type="number"
                  min={0}
                  max={100}
                  step="0.5"
                  className="w-28"
                  aria-label="Cutoff percent override"
                  placeholder={activeRound.cutoffPercent !== null ? String(activeRound.cutoffPercent) : 'Cutoff %'}
                  value={cutoffInput}
                  onChange={(e) => setCutoffInput(e.target.value)}
                />
                <Button
                  onClick={() => shortlist.mutate()}
                  disabled={shortlist.isPending || (cutoffInput === '' && activeRound.cutoffPercent === null)}
                >
                  <CheckCircle2 className="mr-1.5 h-4 w-4" /> Apply cutoff shortlist
                </Button>
              </div>
            )}
          </div>

          {canGrade && (
            <form
              onSubmit={(e: FormEvent) => {
                e.preventDefault();
                saveScore.mutate();
              }}
              className="grid gap-3 rounded-md border bg-background p-3 sm:grid-cols-6"
            >
              <div className="sm:col-span-2">
                <Field label="Student" htmlFor="rs-student">
                  <select
                    id="rs-student"
                    required
                    value={scoreEntry.studentId}
                    onChange={(e) => setScoreEntry({ ...scoreEntry, studentId: e.target.value })}
                    className="h-10 w-full rounded-md border border-input bg-card px-3 text-sm"
                  >
                    <option value="">Select student…</option>
                    {options.students.map((s) => (
                      <option key={s.userId} value={s.userId}>
                        {s.rollNumber ? `${s.rollNumber} — ` : ''}{s.name ?? s.email}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              <Field label="Score" htmlFor="rs-score">
                <Input id="rs-score" type="number" required min={0} step="0.5" value={scoreEntry.score} onChange={(e) => setScoreEntry({ ...scoreEntry, score: e.target.value })} />
              </Field>
              <Field label="Max score" htmlFor="rs-max">
                <Input id="rs-max" type="number" required min={1} step="0.5" value={scoreEntry.maxScore} onChange={(e) => setScoreEntry({ ...scoreEntry, maxScore: e.target.value })} />
              </Field>
              <Field label="Notes" htmlFor="rs-notes">
                <Input id="rs-notes" value={scoreEntry.notes} onChange={(e) => setScoreEntry({ ...scoreEntry, notes: e.target.value })} placeholder="Optional" />
              </Field>
              <div className="flex items-end">
                <Button type="submit" variant="outline" disabled={saveScore.isPending} className="w-full">Save score</Button>
              </div>
            </form>
          )}

          {scores.isLoading ? (
            <Loading label="Loading round scores…" />
          ) : scores.error ? (
            <ErrorNote error={scores.error} onRetry={() => void scores.refetch()} />
          ) : (
            <div className="overflow-x-auto rounded-md border">
              <table className="w-full text-sm">
                <thead className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2 font-medium">Roll #</th>
                    <th className="px-4 py-2 font-medium">Student</th>
                    <th className="px-4 py-2 text-right font-medium">Score</th>
                    <th className="px-4 py-2 text-right font-medium">Percent</th>
                    <th className="px-4 py-2 font-medium">Outcome</th>
                    <th className="px-4 py-2 font-medium">Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {(scores.data ?? []).length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-6 text-center text-muted-foreground">No scores recorded for this round yet.</td>
                    </tr>
                  ) : (
                    scores.data!.map((s) => (
                      <tr key={s.id}>
                        <td className="px-4 py-2.5 tabular font-mono text-xs">{s.rollNumber ?? '—'}</td>
                        <td className="px-4 py-2.5 font-medium">{s.studentName ?? s.studentEmail ?? s.studentId}</td>
                        <td className="px-4 py-2.5 text-right tabular">{s.score} / {s.maxScore}</td>
                        <td className="px-4 py-2.5 text-right tabular font-medium">{s.percent}%</td>
                        <td className="px-4 py-2.5"><ScoreOutcomeBadge outcome={s.outcome} /></td>
                        <td className="px-4 py-2.5 text-muted-foreground">{s.notes ?? '—'}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
