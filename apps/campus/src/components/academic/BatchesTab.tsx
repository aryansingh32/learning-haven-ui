import { useEffect, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Archive, ArrowUpRight, History, Pencil, Plus, RotateCcw } from 'lucide-react';
import { api, patch, post } from '@/api/client';
import { EmptyState, ErrorNote, formatDateTime } from '@/components/common';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import {
  FormField,
  NONE_VALUE,
  SkeletonList,
  type AcademicBatchItem,
  type AcademicDept,
  type AcademicHistoryItem,
  type AcademicYearItem,
  type BatchMemberItem,
  type CampusItem,
  type ProgramItem,
  type SemesterItem,
} from './types';

export function BatchesTab({ orgId, canManage }: { orgId: string; canManage: boolean }) {
  const qc = useQueryClient();
  const batches = useQuery({
    queryKey: ['academic-batches', orgId],
    queryFn: () => api<AcademicBatchItem[]>(`/orgs/${orgId}/academic/batches`),
  });
  const years = useQuery({
    queryKey: ['academic-years', orgId],
    queryFn: () => api<AcademicYearItem[]>(`/orgs/${orgId}/academic/academic-years`),
  });
  const semesters = useQuery({
    queryKey: ['academic-semesters', orgId],
    queryFn: () => api<SemesterItem[]>(`/orgs/${orgId}/academic/semesters`),
  });
  const programs = useQuery({
    queryKey: ['academic-programs', orgId],
    queryFn: () => api<ProgramItem[]>(`/orgs/${orgId}/academic/programs`),
  });
  const campuses = useQuery({
    queryKey: ['academic-campuses', orgId],
    queryFn: () => api<CampusItem[]>(`/orgs/${orgId}/academic/campuses`),
  });
  const depts = useQuery({
    queryKey: ['academic-departments', orgId],
    queryFn: () => api<AcademicDept[]>(`/orgs/${orgId}/academic/departments`),
  });

  const [editBatch, setEditBatch] = useState<{ open: boolean; item: AcademicBatchItem | null }>({ open: false, item: null });
  const [promoteBatch, setPromoteBatch] = useState<AcademicBatchItem | null>(null);
  const [historyBatch, setHistoryBatch] = useState<AcademicBatchItem | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<AcademicBatchItem | null>(null);

  const toggleArchive = useMutation({
    mutationFn: (b: AcademicBatchItem) =>
      patch(`/orgs/${orgId}/academic/batches/${b.id}`, { status: b.status === 'archived' ? 'active' : 'archived' }),
    onSuccess: (_data, b) => {
      toast.success(b.status === 'archived' ? 'Batch restored' : 'Batch archived');
      setArchiveTarget(null);
      void qc.invalidateQueries({ queryKey: ['academic-batches', orgId] });
      void qc.invalidateQueries({ queryKey: ['batches', orgId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (batches.error && !batches.data) {
    return <ErrorNote error={batches.error} onRetry={() => void batches.refetch()} retrying={batches.isFetching} />;
  }
  if (batches.isLoading) return <SkeletonList rows={4} />;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 space-y-0">
          <div>
            <CardTitle className="text-lg">Batches & promotion</CardTitle>
            <CardDescription>Edit batch metadata, advance cohorts across semesters, and inspect immutable academic history.</CardDescription>
          </div>
          {canManage && (
            <Button className="min-h-11" onClick={() => setEditBatch({ open: true, item: null })}>
              <Plus className="mr-2 h-4 w-4" /> New batch
            </Button>
          )}
        </CardHeader>
        <CardContent>
          {(batches.data ?? []).length === 0 ? (
            <EmptyState
              title="No batches yet"
              action={canManage && <Button variant="outline" className="min-h-11" onClick={() => setEditBatch({ open: true, item: null })}>Create first batch</Button>}
            >
              Create batches linked to programs and academic years to run promotions and track history.
            </EmptyState>
          ) : (
            <ul className="divide-y rounded-lg border">
              {batches.data!.map((b) => (
                <li key={b.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{b.name}</span>
                      {b.currentSemester && <Badge variant="outline" className="tabular">Sem {b.currentSemester}</Badge>}
                      {b.status === 'archived' && <Badge variant="secondary">Archived</Badge>}
                    </div>
                    <p className="text-xs text-muted-foreground tabular">
                      {[
                        b.programName,
                        b.departmentName,
                        b.campusName,
                        b.academicYearName ?? b.academicYear,
                        `${b.studentCount} ${b.studentCount === 1 ? 'student' : 'students'}`,
                      ].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1">
                    <Button
                      size="sm"
                      variant="ghost"
                      className="min-h-11"
                      onClick={() => setHistoryBatch(b)}
                    >
                      <History className="mr-1.5 h-4 w-4" /> History
                    </Button>
                    {canManage && b.status === 'active' && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="min-h-11"
                        onClick={() => setPromoteBatch(b)}
                      >
                        <ArrowUpRight className="mr-1.5 h-4 w-4" /> Promote
                      </Button>
                    )}
                    {canManage && (
                      <>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="min-h-11 min-w-11"
                          aria-label={`Edit batch ${b.name}`}
                          onClick={() => setEditBatch({ open: true, item: b })}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="min-h-11 min-w-11"
                          aria-label={b.status === 'archived' ? `Restore batch ${b.name}` : `Archive batch ${b.name}`}
                          onClick={() => setArchiveTarget(b)}
                        >
                          {b.status === 'archived' ? <RotateCcw className="h-4 w-4" /> : <Archive className="h-4 w-4" />}
                        </Button>
                      </>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <BatchEditDialog
        open={editBatch.open}
        item={editBatch.item}
        orgId={orgId}
        years={years.data ?? []}
        programs={programs.data ?? []}
        campuses={campuses.data ?? []}
        depts={depts.data ?? []}
        onClose={() => setEditBatch({ open: false, item: null })}
      />

      {promoteBatch && (
        <PromoteDialog
          orgId={orgId}
          batch={promoteBatch}
          batches={batches.data ?? []}
          years={years.data ?? []}
          semesters={semesters.data ?? []}
          onClose={() => setPromoteBatch(null)}
        />
      )}

      {historyBatch && (
        <HistoryDialog
          orgId={orgId}
          batch={historyBatch}
          onClose={() => setHistoryBatch(null)}
        />
      )}

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        onOpenChange={(o) => { if (!o) setArchiveTarget(null); }}
        title={archiveTarget?.status === 'archived' ? `Restore ${archiveTarget.name}?` : `Archive ${archiveTarget?.name}?`}
        description="Students, test results, and academic history are preserved."
        confirmLabel={archiveTarget?.status === 'archived' ? 'Restore' : 'Archive'}
        variant={archiveTarget?.status === 'archived' ? 'default' : 'destructive'}
        loading={toggleArchive.isPending}
        onConfirm={() => archiveTarget && toggleArchive.mutate(archiveTarget)}
      />
    </div>
  );
}

function BatchEditDialog({
  open,
  item,
  orgId,
  years,
  programs,
  campuses,
  depts,
  onClose,
}: {
  open: boolean;
  item: AcademicBatchItem | null;
  orgId: string;
  years: AcademicYearItem[];
  programs: ProgramItem[];
  campuses: CampusItem[];
  depts: AcademicDept[];
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [academicYear, setAcademicYear] = useState('');
  const [academicYearId, setAcademicYearId] = useState(NONE_VALUE);
  const [programId, setProgramId] = useState(NONE_VALUE);
  const [currentSemester, setCurrentSemester] = useState('');
  const [campusId, setCampusId] = useState(NONE_VALUE);
  const [departmentId, setDepartmentId] = useState(NONE_VALUE);
  const [graduationYear, setGraduationYear] = useState('');
  const [error, setError] = useState<string | undefined>();

  useEffect(() => {
    if (!open) return;
    setName(item?.name ?? '');
    setAcademicYear(item?.academicYear ?? '');
    setAcademicYearId(item?.academicYearId ?? NONE_VALUE);
    setProgramId(item?.programId ?? NONE_VALUE);
    setCurrentSemester(item?.currentSemester?.toString() ?? '');
    setCampusId(item?.campusId ?? NONE_VALUE);
    setDepartmentId(item?.departmentId ?? NONE_VALUE);
    setGraduationYear(item?.graduationYear?.toString() ?? '');
    setError(undefined);
  }, [open, item]);

  const save = useMutation({
    mutationFn: () => {
      const payload = {
        name: name.trim(),
        academicYear: academicYear.trim() || null,
        academicYearId: academicYearId === NONE_VALUE ? null : academicYearId,
        programId: programId === NONE_VALUE ? null : programId,
        currentSemester: currentSemester ? Number(currentSemester) : null,
        campusId: campusId === NONE_VALUE ? null : campusId,
        departmentId: departmentId === NONE_VALUE ? null : departmentId,
        graduationYear: graduationYear ? Number(graduationYear) : null,
      };
      return item
        ? patch(`/orgs/${orgId}/academic/batches/${item.id}`, payload)
        : post(`/orgs/${orgId}/academic/batches`, payload);
    },
    onSuccess: () => {
      toast.success(item ? 'Batch updated' : 'Batch created');
      void qc.invalidateQueries({ queryKey: ['academic-batches', orgId] });
      void qc.invalidateQueries({ queryKey: ['batches', orgId] });
      onClose();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) { setError('Enter a batch name.'); return; }
    setError(undefined);
    save.mutate();
  };

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{item ? 'Edit batch' : 'New batch'}</DialogTitle></DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <FormField id="batch-name" label="Batch name" error={error}>
            <Input id="batch-name" className="min-h-11" value={name} onChange={(e) => setName(e.target.value)} aria-invalid={Boolean(error)} />
          </FormField>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField id="batch-ay-link" label="Academic year session">
              <Select value={academicYearId} onValueChange={setAcademicYearId}>
                <SelectTrigger id="batch-ay-link" className="min-h-11"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE_VALUE}>None</SelectItem>
                  {years.filter((y) => y.status === 'active' || y.id === item?.academicYearId).map((y) => (
                    <SelectItem key={y.id} value={y.id}>{y.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
            <FormField id="batch-ay-label" label="Academic year label" hint="Legacy display label">
              <Input id="batch-ay-label" className="min-h-11" placeholder="2026-27" value={academicYear} onChange={(e) => setAcademicYear(e.target.value)} />
            </FormField>
            <FormField id="batch-prog" label="Program">
              <Select value={programId} onValueChange={setProgramId}>
                <SelectTrigger id="batch-prog" className="min-h-11"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE_VALUE}>None</SelectItem>
                  {programs.filter((p) => p.status === 'active' || p.id === item?.programId).map((p) => (
                    <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
            <FormField id="batch-sem" label="Current semester">
              <Input id="batch-sem" type="number" min={1} max={20} className="min-h-11 tabular" value={currentSemester} onChange={(e) => setCurrentSemester(e.target.value)} />
            </FormField>
            <FormField id="batch-campus" label="Campus">
              <Select value={campusId} onValueChange={setCampusId}>
                <SelectTrigger id="batch-campus" className="min-h-11"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE_VALUE}>None</SelectItem>
                  {campuses.filter((c) => c.status === 'active' || c.id === item?.campusId).map((c) => (
                    <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
            <FormField id="batch-dept" label="Department">
              <Select value={departmentId} onValueChange={setDepartmentId}>
                <SelectTrigger id="batch-dept" className="min-h-11"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE_VALUE}>None</SelectItem>
                  {depts.filter((d) => d.status === 'active' || d.id === item?.departmentId).map((d) => (
                    <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
            <FormField id="batch-grad" label="Graduation year">
              <Input id="batch-grad" type="number" min={2000} max={2100} className="min-h-11 tabular" value={graduationYear} onChange={(e) => setGraduationYear(e.target.value)} />
            </FormField>
          </div>
          <DialogFooter className="gap-2 sm:space-x-0">
            <Button type="button" variant="outline" className="min-h-11" onClick={onClose}>Cancel</Button>
            <Button type="submit" className="min-h-11" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function PromoteDialog({
  orgId,
  batch,
  batches,
  years,
  semesters,
  onClose,
}: {
  orgId: string;
  batch: AcademicBatchItem;
  batches: AcademicBatchItem[];
  years: AcademicYearItem[];
  semesters: SemesterItem[];
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const members = useQuery({
    queryKey: ['academic-batch-members', orgId, batch.id],
    queryFn: () => api<BatchMemberItem[]>(`/orgs/${orgId}/academic/batches/${batch.id}/members`),
  });

  const [action, setAction] = useState<'promoted' | 'retained' | 'graduated' | 'archived'>('promoted');
  const [toSemester, setToSemester] = useState(String((batch.currentSemester ?? 1) + 1));
  const [toYearId, setToYearId] = useState(batch.academicYearId ?? NONE_VALUE);
  const [toSemId, setToSemId] = useState(NONE_VALUE);
  const [toBatchId, setToBatchId] = useState(NONE_VALUE);
  const [archiveBatch, setArchiveBatch] = useState(false);
  const [note, setNote] = useState('');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [confirmOpen, setConfirmOpen] = useState(false);

  const promote = useMutation({
    mutationFn: () =>
      post<{ count: number }>(`/orgs/${orgId}/academic/batches/${batch.id}/promote`, {
        ...(picked.size > 0 ? { userIds: [...picked] } : {}),
        action,
        ...(action === 'promoted' ? { toSemester: Number(toSemester) } : {}),
        toAcademicYearId: toYearId === NONE_VALUE ? null : toYearId,
        toSemesterId: toSemId === NONE_VALUE ? null : toSemId,
        toBatchId: toBatchId === NONE_VALUE ? null : toBatchId,
        archiveBatch,
        note: note.trim() || null,
      }),
    onSuccess: (res) => {
      toast.success(`Recorded ${action} for ${res.count} student(s)`);
      setConfirmOpen(false);
      void qc.invalidateQueries({ queryKey: ['academic-batches', orgId] });
      void qc.invalidateQueries({ queryKey: ['academic-batch-history', orgId, batch.id] });
      onClose();
    },
    onError: (e: Error) => { setConfirmOpen(false); toast.error(e.message); },
  });

  const toggle = (id: string) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const targetCount = picked.size > 0 ? picked.size : (members.data?.length ?? 0);

  return (
    <>
      <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Promote / transition {batch.name}</DialogTitle>
            <DialogDescription>Writes immutable rows to academic history in a single transaction. Leave students unchecked to apply to the whole batch.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField id="pr-action" label="Action">
                <Select value={action} onValueChange={(v) => setAction(v as typeof action)}>
                  <SelectTrigger id="pr-action" className="min-h-11"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="promoted">Promote to next semester</SelectItem>
                    <SelectItem value="retained">Retain in current semester</SelectItem>
                    <SelectItem value="graduated">Graduate</SelectItem>
                    <SelectItem value="archived">Archive record</SelectItem>
                  </SelectContent>
                </Select>
              </FormField>
              {action === 'promoted' && (
                <FormField id="pr-sem" label="Target semester number">
                  <Input id="pr-sem" type="number" min={1} max={20} className="min-h-11 tabular" value={toSemester} onChange={(e) => setToSemester(e.target.value)} />
                </FormField>
              )}
              <FormField id="pr-ay" label="Target academic year">
                <Select value={toYearId} onValueChange={setToYearId}>
                  <SelectTrigger id="pr-ay" className="min-h-11"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE_VALUE}>Keep current</SelectItem>
                    {years.filter((y) => y.status === 'active').map((y) => <SelectItem key={y.id} value={y.id}>{y.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </FormField>
              <FormField id="pr-term" label="Target term (optional)">
                <Select value={toSemId} onValueChange={setToSemId}>
                  <SelectTrigger id="pr-term" className="min-h-11"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE_VALUE}>None</SelectItem>
                    {semesters.filter((s) => s.status === 'active').map((s) => (
                      <SelectItem key={s.id} value={s.id}>{s.label} ({s.academicYearName})</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormField>
              <FormField id="pr-batch" label="Move to batch (optional)">
                <Select value={toBatchId} onValueChange={setToBatchId}>
                  <SelectTrigger id="pr-batch" className="min-h-11"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE_VALUE}>Stay in {batch.name}</SelectItem>
                    {batches.filter((b) => b.status === 'active' && b.id !== batch.id).map((b) => (
                      <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormField>
            </div>
            {(action === 'graduated' || action === 'archived') && (
              <div className="flex items-center gap-2">
                <Checkbox id="pr-archive" checked={archiveBatch} onCheckedChange={(v) => setArchiveBatch(Boolean(v))} />
                <Label htmlFor="pr-archive">Also archive this batch if all students are transitioned</Label>
              </div>
            )}
            <FormField id="pr-note" label="Note (optional)">
              <Textarea id="pr-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
            </FormField>
            <div className="space-y-2">
              <p className="text-sm font-medium">Students ({picked.size === 0 ? 'all selected by default' : `${picked.size} selected`})</p>
              {members.isLoading ? (
                <SkeletonList rows={2} />
              ) : (members.data ?? []).length === 0 ? (
                <p className="text-xs text-muted-foreground">No students currently in this batch.</p>
              ) : (
                <ul className="max-h-48 divide-y overflow-y-auto rounded-md border">
                  {members.data!.map((m) => (
                    <li key={m.userId} className="flex items-center gap-3 px-3 py-2">
                      <Checkbox id={`pm-${m.userId}`} checked={picked.has(m.userId)} onCheckedChange={() => toggle(m.userId)} />
                      <Label htmlFor={`pm-${m.userId}`} className="flex-1 cursor-pointer text-sm font-normal">
                        {m.fullName ?? m.email}
                        <span className="ml-2 text-xs text-muted-foreground tabular">{m.rollNumber ?? m.registrationNumber ?? ''}</span>
                      </Label>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
          <DialogFooter className="gap-2 sm:space-x-0">
            <Button type="button" variant="outline" className="min-h-11" onClick={onClose}>Cancel</Button>
            <Button
              type="button"
              className="min-h-11"
              disabled={targetCount === 0}
              onClick={() => setConfirmOpen(true)}
            >
              Review &amp; record ({targetCount})
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={`Confirm ${action} for ${targetCount} student(s)?`}
        description="Academic history entries are immutable and cannot be edited or deleted once recorded."
        confirmLabel="Commit transition"
        variant="default"
        loading={promote.isPending}
        onConfirm={() => promote.mutate()}
      />
    </>
  );
}

function HistoryDialog({ orgId, batch, onClose }: { orgId: string; batch: AcademicBatchItem; onClose: () => void }) {
  const history = useQuery({
    queryKey: ['academic-batch-history', orgId, batch.id],
    queryFn: () => api<AcademicHistoryItem[]>(`/orgs/${orgId}/academic/batches/${batch.id}/history`),
  });

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Academic history · {batch.name}</DialogTitle>
          <DialogDescription>Immutable ledger of enrollment, promotion, retention, and graduation events.</DialogDescription>
        </DialogHeader>
        {history.error && <ErrorNote error={history.error} onRetry={() => void history.refetch()} retrying={history.isFetching} />}
        {history.isLoading ? (
          <SkeletonList rows={3} />
        ) : (history.data ?? []).length === 0 ? (
          <EmptyState title="No history entries yet">Promote or enroll students to start the immutable ledger.</EmptyState>
        ) : (
          <ul className="divide-y rounded-lg border">
            {history.data!.map((h) => (
              <li key={h.id} className="space-y-1 p-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{h.studentName ?? h.userId}</span>
                    <Badge variant="outline" className="capitalize">{h.action}</Badge>
                    {(h.fromSemester || h.toSemester) && (
                      <span className="text-xs text-muted-foreground tabular">
                        Sem {h.fromSemester ?? '—'} → {h.toSemester ?? '—'}
                      </span>
                    )}
                  </div>
                  <span className="text-xs text-muted-foreground tabular">{formatDateTime(h.createdAt)}</span>
                </div>
                <p className="text-xs text-muted-foreground">
                  {[h.academicYearName, h.semesterLabel, `By ${h.actorName ?? 'System'}`, h.note].filter(Boolean).join(' · ')}
                </p>
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}
