import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Search } from 'lucide-react';
import { toast } from 'sonner';
import { api, post } from '@/api/client';
import { EmptyState, ErrorNote, formatDateTime, Loading } from '@/components/common';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  NEXT_TRANSITIONS,
  SEVERITY_META,
  STATUS_META,
  type AssignmentOption,
  type IncidentAppealItem,
  type IncidentHistoryItem,
  type IncidentRow,
  type IncidentStatus,
  type StudentOption,
} from './types';

interface IncidentsResponse {
  total: number;
  rows: IncidentRow[];
}

interface IncidentDetailResponse {
  incident: IncidentRow;
  history: IncidentHistoryItem[];
  appeals: IncidentAppealItem[];
}

export function IncidentsTab({
  orgId,
  assignmentId,
  assignments,
  canWrite,
}: {
  orgId: string;
  assignmentId: string;
  assignments: AssignmentOption[];
  canWrite: boolean;
}) {
  const qc = useQueryClient();
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [severityFilter, setSeverityFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  // Create form state
  const [newAssignId, setNewAssignId] = useState(assignmentId);
  const [newStudentId, setNewStudentId] = useState('');
  const [newCategory, setNewCategory] = useState('invigilator_flag');
  const [newNote, setNewNote] = useState('');
  const [createErr, setCreateErr] = useState<string | null>(null);

  // Transition state
  const [targetStatus, setTargetStatus] = useState<IncidentStatus>('under_review');
  const [noteInput, setNoteInput] = useState('');
  const [fpReason, setFpReason] = useState('');
  const [transitionErr, setTransitionErr] = useState<string | null>(null);
  const [appealNotes, setAppealNotes] = useState<Record<string, string>>({});

  const params = new URLSearchParams();
  if (assignmentId) params.set('assignmentId', assignmentId);
  if (statusFilter !== 'all') params.set('reviewStatus', statusFilter);
  if (severityFilter !== 'all') params.set('severity', severityFilter);
  if (search.trim()) params.set('q', search.trim());

  const listQuery = useQuery({
    queryKey: ['security-incidents', orgId, assignmentId, statusFilter, severityFilter, search],
    queryFn: () => api<IncidentsResponse>(`/orgs/${orgId}/security/incidents?${params.toString()}`),
    enabled: Boolean(orgId),
  });

  const optionsQuery = useQuery({
    queryKey: ['security-options', orgId, newAssignId || assignmentId],
    queryFn: () =>
      api<{ students: StudentOption[] }>(
        `/orgs/${orgId}/security/assignments/${newAssignId || assignmentId}/options`,
      ),
    enabled: createOpen && Boolean(newAssignId || assignmentId),
  });

  const detailQuery = useQuery({
    queryKey: ['security-incident-detail', orgId, selectedId],
    queryFn: () => api<IncidentDetailResponse>(`/orgs/${orgId}/security/incidents/${selectedId}`),
    enabled: Boolean(selectedId),
  });

  const createMut = useMutation({
    mutationFn: () =>
      post(`/orgs/${orgId}/security/incidents`, {
        assignmentId: newAssignId || assignmentId,
        studentId: newStudentId,
        category: newCategory.trim(),
        source: 'invigilator',
        note: newNote.trim() || undefined,
      }),
    onSuccess: () => {
      toast.success('Incident logged for human review.');
      setCreateOpen(false);
      setNewNote('');
      setNewStudentId('');
      setCreateErr(null);
      void qc.invalidateQueries({ queryKey: ['security-incidents', orgId] });
    },
    onError: (e: Error) => setCreateErr(e.message),
  });

  const transitionMut = useMutation({
    mutationFn: (id: string) =>
      post(`/orgs/${orgId}/security/incidents/${id}/transition`, {
        toStatus: targetStatus,
        note: noteInput.trim() || undefined,
        decisionNote:
          targetStatus === 'warning_issued' || targetStatus === 'confirmed_violation' || targetStatus === 'resolved'
            ? noteInput.trim() || undefined
            : undefined,
        falsePositiveReason: targetStatus === 'dismissed_false_positive' ? fpReason.trim() : undefined,
      }),
    onSuccess: () => {
      toast.success('Incident status updated.');
      setNoteInput('');
      setFpReason('');
      setTransitionErr(null);
      void qc.invalidateQueries({ queryKey: ['security-incidents', orgId] });
      void qc.invalidateQueries({ queryKey: ['security-incident-detail', orgId, selectedId] });
    },
    onError: (e: Error) => setTransitionErr(e.message),
  });

  const decideAppealMut = useMutation({
    mutationFn: (v: { incidentId: string; appealId: string; status: 'upheld' | 'overturned'; note: string }) =>
      post(`/orgs/${orgId}/security/incidents/${v.incidentId}/appeals/${v.appealId}/decide`, {
        status: v.status,
        decisionNote: v.note,
      }),
    onSuccess: () => {
      toast.success('Appeal decision recorded.');
      void qc.invalidateQueries({ queryKey: ['security-incidents', orgId] });
      void qc.invalidateQueries({ queryKey: ['security-incident-detail', orgId, selectedId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const rows = listQuery.data?.rows ?? [];
  const openCount = rows.filter((r) => r.reviewStatus === 'open' || r.reviewStatus === 'under_review').length;
  const appealCount = rows.filter((r) => r.reviewStatus === 'appealed' || (r.appealCount ?? 0) > 0).length;
  const highCount = rows.filter((r) => r.severity === 'high' || r.severity === 'critical' || r.severity === 'review_required').length;

  const detail = detailQuery.data?.incident;
  const availableNext = detail ? NEXT_TRANSITIONS[detail.reviewStatus] : [];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-lg border bg-card p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Total incidents</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">{listQuery.data?.total ?? 0}</p>
        </div>
        <div className="rounded-lg border bg-card p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Pending review</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">{openCount}</p>
        </div>
        <div className="rounded-lg border bg-card p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Priority / Appeals</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">
            {highCount} <span className="text-sm font-normal text-muted-foreground">/ {appealCount} appealed</span>
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-end gap-3 rounded-lg border bg-card p-3">
        <div className="min-w-[180px] flex-1 space-y-1">
          <Label htmlFor="inc-search">Search</Label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-3 h-4 w-4 text-muted-foreground" aria-hidden />
            <Input
              id="inc-search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Code, student, or category"
              className="min-h-11 pl-8"
            />
          </div>
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="inc-status">Status</Label>
          <select
            id="inc-status"
            aria-label="Filter incidents by review status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="min-h-11 rounded-md border bg-background px-3 text-sm"
          >
            <option value="all">All statuses</option>
            {Object.entries(STATUS_META).map(([k, v]) => (
              <option key={k} value={k}>{v.label}</option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="inc-sev">Severity</Label>
          <select
            id="inc-sev"
            aria-label="Filter incidents by severity"
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value)}
            className="min-h-11 rounded-md border bg-background px-3 text-sm"
          >
            <option value="all">All severities</option>
            {Object.entries(SEVERITY_META).map(([k, v]) => (
              <option key={k} value={k}>{v.label}</option>
            ))}
          </select>
        </div>
        {canWrite && (
          <Button
            type="button"
            className="min-h-11"
            onClick={() => {
              setNewAssignId(assignmentId || assignments[0]?.id || '');
              setCreateErr(null);
              setCreateOpen(true);
            }}
          >
            <Plus className="mr-1.5 h-4 w-4" aria-hidden /> Log incident
          </Button>
        )}
      </div>

      {listQuery.isLoading ? (
        <Loading label="Loading incidents…" />
      ) : listQuery.error ? (
        <ErrorNote error={listQuery.error} onRetry={() => void listQuery.refetch()} />
      ) : rows.length === 0 ? (
        <EmptyState title="No incidents match these filters">
          Incidents logged by browser telemetry, invigilators, or internal similarity reviews appear here for human review.
        </EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
              <tr>
                <th className="p-3 font-medium">Code</th>
                <th className="p-3 font-medium">Student</th>
                <th className="p-3 font-medium">Category &amp; source</th>
                <th className="p-3 font-medium">Severity</th>
                <th className="p-3 text-right font-medium">Risk</th>
                <th className="p-3 font-medium">Status</th>
                <th className="p-3 text-right font-medium">Action</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-t align-middle">
                  <td className="p-3 font-mono text-xs tabular-nums">
                    <p>{r.incidentCode}</p>
                    <p className="font-sans text-muted-foreground">{formatDateTime(r.occurredAt)}</p>
                  </td>
                  <td className="p-3">
                    <p className="font-medium">{r.studentName}</p>
                    <p className="text-xs text-muted-foreground">{r.rollNumber ?? r.studentEmail}</p>
                  </td>
                  <td className="p-3">
                    <p>{r.category.replace(/_/g, ' ')}</p>
                    <p className="text-xs text-muted-foreground">{r.source} · {r.assignmentTitle}</p>
                  </td>
                  <td className="p-3">
                    <Badge variant={SEVERITY_META[r.severity].variant}>{SEVERITY_META[r.severity].label}</Badge>
                  </td>
                  <td className="p-3 text-right font-medium tabular-nums">
                    {r.riskScore.toFixed(0)}<span className="text-xs text-muted-foreground">/100</span>
                  </td>
                  <td className="p-3">
                    <Badge variant={STATUS_META[r.reviewStatus].variant}>{STATUS_META[r.reviewStatus].label}</Badge>
                  </td>
                  <td className="p-3 text-right">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="min-h-11"
                      aria-label={`Review incident ${r.incidentCode}`}
                      onClick={() => {
                        setSelectedId(r.id);
                        setTransitionErr(null);
                        setNoteInput('');
                        setFpReason('');
                        const next = NEXT_TRANSITIONS[r.reviewStatus];
                        setTargetStatus(next[0] ?? r.reviewStatus);
                      }}
                    >
                      Review
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Create incident dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Log manual incident</DialogTitle>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (!newStudentId) {
                setCreateErr('Select a student before logging the incident.');
                return;
              }
              if (newCategory.trim().length < 2) {
                setCreateErr('Enter a category of at least 2 characters.');
                return;
              }
              setCreateErr(null);
              createMut.mutate();
            }}
          >
            <div className="space-y-1.5">
              <Label htmlFor="new-inc-assign">Assignment</Label>
              <select
                id="new-inc-assign"
                value={newAssignId}
                onChange={(e) => {
                  setNewAssignId(e.target.value);
                  setNewStudentId('');
                }}
                className="min-h-11 w-full rounded-md border bg-background px-3 text-sm"
              >
                {assignments.map((a) => (
                  <option key={a.id} value={a.id}>{a.title}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="new-inc-student">Student</Label>
              <select
                id="new-inc-student"
                value={newStudentId}
                aria-invalid={Boolean(createErr && !newStudentId)}
                aria-describedby={createErr ? 'create-inc-err' : undefined}
                onChange={(e) => setNewStudentId(e.target.value)}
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
            <div className="space-y-1.5">
              <Label htmlFor="new-inc-cat">Category</Label>
              <Input
                id="new-inc-cat"
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                className="min-h-11"
                placeholder="e.g. invigilator_flag, manual_id_mismatch"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="new-inc-note">Observation note</Label>
              <Textarea
                id="new-inc-note"
                value={newNote}
                onChange={(e) => setNewNote(e.target.value)}
                placeholder="Describe factual observations for human reviewers."
              />
            </div>
            {createErr && <p id="create-inc-err" className="text-xs font-medium text-destructive" role="alert">{createErr}</p>}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" className="min-h-11" onClick={() => setCreateOpen(false)}>Cancel</Button>
              <Button type="submit" className="min-h-11" disabled={createMut.isPending}>
                {createMut.isPending ? 'Saving…' : 'Log incident'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Review incident dialog */}
      <Dialog open={Boolean(selectedId)} onOpenChange={(o) => { if (!o) setSelectedId(null); }}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{detail ? `${detail.incidentCode} · ${detail.studentName}` : 'Incident details'}</DialogTitle>
          </DialogHeader>
          {detailQuery.isLoading || !detail ? (
            <Loading />
          ) : detailQuery.error ? (
            <ErrorNote error={detailQuery.error} />
          ) : (
            <div className="space-y-5 text-sm">
              <div className="grid grid-cols-2 gap-3 rounded-md border bg-muted/30 p-3 sm:grid-cols-4">
                <div>
                  <p className="text-xs text-muted-foreground">Status</p>
                  <Badge variant={STATUS_META[detail.reviewStatus].variant}>{STATUS_META[detail.reviewStatus].label}</Badge>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Severity</p>
                  <Badge variant={SEVERITY_META[detail.severity].variant}>{SEVERITY_META[detail.severity].label}</Badge>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Risk score</p>
                  <p className="font-semibold tabular-nums">{detail.riskScore}/100</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Confidence</p>
                  <p className="font-semibold tabular-nums">{detail.confidence}%</p>
                </div>
              </div>

              {detail.falsePositiveReason && (
                <div className="rounded-md border p-3">
                  <p className="text-xs font-medium text-muted-foreground">False-positive dismissal reason</p>
                  <p className="mt-1">{detail.falsePositiveReason}</p>
                </div>
              )}

              {canWrite && availableNext.length > 0 && (
                <form
                  className="space-y-3 rounded-md border p-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (targetStatus === 'dismissed_false_positive' && !fpReason.trim()) {
                      setTransitionErr('Provide a false-positive reason.');
                      return;
                    }
                    if (
                      ['warning_issued', 'confirmed_violation', 'resolved'].includes(targetStatus) &&
                      !noteInput.trim()
                    ) {
                      setTransitionErr('Provide a decision note.');
                      return;
                    }
                    setTransitionErr(null);
                    transitionMut.mutate(detail.id);
                  }}
                >
                  <p className="font-medium">Update review status</p>
                  <div className="space-y-1.5">
                    <Label htmlFor="trans-status">Next status</Label>
                    <select
                      id="trans-status"
                      value={targetStatus}
                      onChange={(e) => setTargetStatus(e.target.value as IncidentStatus)}
                      className="min-h-11 w-full rounded-md border bg-background px-3 text-sm"
                    >
                      {availableNext.map((s) => (
                        <option key={s} value={s}>{STATUS_META[s].label}</option>
                      ))}
                    </select>
                  </div>
                  {targetStatus === 'dismissed_false_positive' ? (
                    <div className="space-y-1.5">
                      <Label htmlFor="trans-fp">False-positive reason (required)</Label>
                      <Textarea
                        id="trans-fp"
                        value={fpReason}
                        aria-invalid={Boolean(transitionErr && !fpReason.trim())}
                        aria-describedby={transitionErr ? 'trans-err' : undefined}
                        onChange={(e) => setFpReason(e.target.value)}
                      />
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      <Label htmlFor="trans-note">Reviewer / decision note</Label>
                      <Textarea
                        id="trans-note"
                        value={noteInput}
                        aria-invalid={Boolean(transitionErr && !noteInput.trim())}
                        aria-describedby={transitionErr ? 'trans-err' : undefined}
                        onChange={(e) => setNoteInput(e.target.value)}
                      />
                    </div>
                  )}
                  {transitionErr && <p id="trans-err" className="text-xs font-medium text-destructive" role="alert">{transitionErr}</p>}
                  <Button type="submit" className="min-h-11" disabled={transitionMut.isPending}>
                    {transitionMut.isPending ? 'Updating…' : 'Save transition'}
                  </Button>
                </form>
              )}

              {/* Appeals section */}
              <div className="space-y-2">
                <h3 className="font-medium">Student appeals ({detailQuery.data?.appeals.length ?? 0})</h3>
                {(detailQuery.data?.appeals ?? []).length === 0 ? (
                  <p className="text-xs text-muted-foreground">No appeals submitted for this incident.</p>
                ) : (
                  detailQuery.data!.appeals.map((ap) => (
                    <div key={ap.id} className="space-y-2 rounded-md border p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Badge variant="outline">{ap.status}</Badge>
                        <span className="text-xs text-muted-foreground">{formatDateTime(ap.createdAt)}</span>
                      </div>
                      <p>{ap.appealText}</p>
                      {ap.evidenceNote && <p className="text-xs text-muted-foreground">Evidence: {ap.evidenceNote}</p>}
                      {ap.decisionNote && <p className="text-xs font-medium">Decision: {ap.decisionNote}</p>}
                      {canWrite && (ap.status === 'submitted' || ap.status === 'reviewing') && (
                        <div className="space-y-2 pt-2">
                          <Label htmlFor={`appeal-note-${ap.id}`}>Appeal decision rationale</Label>
                          <Textarea
                            id={`appeal-note-${ap.id}`}
                            value={appealNotes[ap.id] ?? ''}
                            onChange={(e) => setAppealNotes((p) => ({ ...p, [ap.id]: e.target.value }))}
                          />
                          <div className="flex flex-wrap gap-2">
                            <Button
                              type="button"
                              variant="outline"
                              className="min-h-11"
                              disabled={(appealNotes[ap.id] ?? '').trim().length < 5 || decideAppealMut.isPending}
                              onClick={() =>
                                decideAppealMut.mutate({
                                  incidentId: detail.id,
                                  appealId: ap.id,
                                  status: 'overturned',
                                  note: appealNotes[ap.id].trim(),
                                })
                              }
                            >
                              Overturn (dismiss)
                            </Button>
                            <Button
                              type="button"
                              className="min-h-11"
                              disabled={(appealNotes[ap.id] ?? '').trim().length < 5 || decideAppealMut.isPending}
                              onClick={() =>
                                decideAppealMut.mutate({
                                  incidentId: detail.id,
                                  appealId: ap.id,
                                  status: 'upheld',
                                  note: appealNotes[ap.id].trim(),
                                })
                              }
                            >
                              Uphold decision
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>

              {/* Immutable history */}
              <div className="space-y-2">
                <h3 className="font-medium">Immutable transition history</h3>
                <ol className="space-y-2 border-l pl-3">
                  {(detailQuery.data?.history ?? []).map((h) => (
                    <li key={h.id} className="text-xs">
                      <p className="font-medium">
                        {h.fromStatus ? `${h.fromStatus} → ` : ''}{h.toStatus} · <span className="text-muted-foreground">{h.action}</span>
                      </p>
                      {h.note && <p className="text-muted-foreground">{h.note}</p>}
                      <p className="text-muted-foreground">{h.actorName ?? 'System'} · {formatDateTime(h.createdAt)}</p>
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
