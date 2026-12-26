import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Archive, Calendar, Lock, Plus, RotateCcw, Star } from 'lucide-react';
import { api, patch, post } from '@/api/client';
import { EmptyState, ErrorNote } from '@/components/common';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { describedBy, FormField, SkeletonList, type AcademicYearItem, type SemesterItem } from './types';

export function YearsTab({
  orgId,
  canManage,
  canUnarchive,
}: {
  orgId: string;
  canManage: boolean;
  canUnarchive: boolean;
}) {
  const qc = useQueryClient();
  const years = useQuery({
    queryKey: ['academic-years', orgId],
    queryFn: () => api<AcademicYearItem[]>(`/orgs/${orgId}/academic/academic-years`),
  });
  const semesters = useQuery({
    queryKey: ['academic-semesters', orgId],
    queryFn: () => api<SemesterItem[]>(`/orgs/${orgId}/academic/semesters`),
  });

  const [yearOpen, setYearOpen] = useState(false);
  const [semOpen, setSemOpen] = useState(false);
  const [archiveYear, setArchiveYear] = useState<AcademicYearItem | null>(null);
  const [unarchiveYear, setUnarchiveYear] = useState<AcademicYearItem | null>(null);

  const setCurrent = useMutation({
    mutationFn: (id: string) => patch(`/orgs/${orgId}/academic/academic-years/${id}`, { isCurrent: true }),
    onSuccess: () => {
      toast.success('Current academic year updated');
      void qc.invalidateQueries({ queryKey: ['academic-years', orgId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const doArchive = useMutation({
    mutationFn: (id: string) => post(`/orgs/${orgId}/academic/academic-years/${id}/archive`, {}),
    onSuccess: () => {
      toast.success('Academic year archived and frozen');
      setArchiveYear(null);
      void qc.invalidateQueries({ queryKey: ['academic-years', orgId] });
      void qc.invalidateQueries({ queryKey: ['academic-semesters', orgId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const doUnarchive = useMutation({
    mutationFn: (id: string) => post(`/orgs/${orgId}/academic/academic-years/${id}/unarchive`, { unarchiveSemesters: true }),
    onSuccess: () => {
      toast.success('Academic year restored');
      setUnarchiveYear(null);
      void qc.invalidateQueries({ queryKey: ['academic-years', orgId] });
      void qc.invalidateQueries({ queryKey: ['academic-semesters', orgId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (years.error && !years.data) {
    return <ErrorNote error={years.error} onRetry={() => void years.refetch()} retrying={years.isFetching} />;
  }
  if (years.isLoading || semesters.isLoading) return <SkeletonList rows={4} />;

  const activeYears = (years.data ?? []).filter((y) => y.status === 'active');

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 space-y-0">
          <div>
            <CardTitle className="text-lg">Academic years</CardTitle>
            <CardDescription>Only one year can be current. Archiving freezes the year and its semesters until restored by an owner.</CardDescription>
          </div>
          {canManage && (
            <Button className="min-h-11" onClick={() => setYearOpen(true)}>
              <Plus className="mr-2 h-4 w-4" /> New year
            </Button>
          )}
        </CardHeader>
        <CardContent>
          {(years.data ?? []).length === 0 ? (
            <EmptyState
              title="No academic years yet"
              action={canManage && <Button variant="outline" className="min-h-11" onClick={() => setYearOpen(true)}>Create academic year</Button>}
            >
              Define sessions like 2026-27 to organize semesters, batches, and promotion history.
            </EmptyState>
          ) : (
            <ul className="divide-y rounded-lg border">
              {years.data!.map((y) => (
                <li key={y.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Calendar className="h-4 w-4 text-muted-foreground" />
                      <span className="font-medium">{y.name}</span>
                      {y.isCurrent && <Badge variant="success">Current</Badge>}
                      {y.status === 'archived' && (
                        <Badge variant="secondary">
                          <Lock className="mr-1 h-3 w-3" /> Frozen
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground tabular">
                      {y.startsOn} → {y.endsOn} · {y.semesterCount} semesters · {y.batchCount} batches · {y.historyCount} history events
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {canManage && y.status === 'active' && !y.isCurrent && (
                      <Button size="sm" variant="outline" className="min-h-11" onClick={() => setCurrent.mutate(y.id)} disabled={setCurrent.isPending}>
                        <Star className="mr-1.5 h-3.5 w-3.5" /> Set current
                      </Button>
                    )}
                    {canManage && y.status === 'active' && (
                      <Button size="sm" variant="ghost" className="min-h-11" onClick={() => setArchiveYear(y)}>
                        <Archive className="mr-1.5 h-3.5 w-3.5" /> Archive
                      </Button>
                    )}
                    {canUnarchive && y.status === 'archived' && (
                      <Button size="sm" variant="outline" className="min-h-11" onClick={() => setUnarchiveYear(y)}>
                        <RotateCcw className="mr-1.5 h-3.5 w-3.5" /> Restore
                      </Button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 space-y-0">
          <div>
            <CardTitle className="text-lg">Semesters</CardTitle>
            <CardDescription>Terms linked to an active academic year.</CardDescription>
          </div>
          {canManage && activeYears.length > 0 && (
            <Button variant="outline" className="min-h-11" onClick={() => setSemOpen(true)}>
              <Plus className="mr-2 h-4 w-4" /> Add semester
            </Button>
          )}
        </CardHeader>
        <CardContent>
          {(semesters.data ?? []).length === 0 ? (
            <EmptyState title="No semesters configured">
              Create an active academic year first, then add terms like Sem 1 or Fall 2026.
            </EmptyState>
          ) : (
            <ul className="divide-y rounded-lg border">
              {semesters.data!.map((s) => (
                <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 p-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{s.label}</span>
                      <Badge variant="outline" className="tabular">Sem {s.number}</Badge>
                      <Badge variant="secondary">{s.academicYearName}</Badge>
                      {s.status === 'archived' && <Badge variant="secondary">Archived</Badge>}
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground tabular">{s.startsOn} → {s.endsOn}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <NewYearDialog open={yearOpen} orgId={orgId} onClose={() => setYearOpen(false)} />
      <NewSemesterDialog open={semOpen} orgId={orgId} activeYears={activeYears} onClose={() => setSemOpen(false)} />

      <ConfirmDialog
        open={Boolean(archiveYear)}
        onOpenChange={(o) => { if (!o) setArchiveYear(null); }}
        title={`Archive ${archiveYear?.name}?`}
        description="Archiving freezes this academic year and its semesters. Only an owner with org.manage can restore it later."
        confirmLabel="Archive & freeze"
        loading={doArchive.isPending}
        onConfirm={() => archiveYear && doArchive.mutate(archiveYear.id)}
      />
      <ConfirmDialog
        open={Boolean(unarchiveYear)}
        onOpenChange={(o) => { if (!o) setUnarchiveYear(null); }}
        title={`Restore ${unarchiveYear?.name}?`}
        description="This unfreezes the academic year and restores its archived semesters."
        confirmLabel="Restore year"
        variant="default"
        loading={doUnarchive.isPending}
        onConfirm={() => unarchiveYear && doUnarchive.mutate(unarchiveYear.id)}
      />
    </div>
  );
}

function NewYearDialog({ open, orgId, onClose }: { open: boolean; orgId: string; onClose: () => void }) {
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [startsOn, setStartsOn] = useState('');
  const [endsOn, setEndsOn] = useState('');
  const [isCurrent, setIsCurrent] = useState(false);
  const [error, setError] = useState<string | undefined>();

  const create = useMutation({
    mutationFn: () => post(`/orgs/${orgId}/academic/academic-years`, { name: name.trim(), startsOn, endsOn, isCurrent }),
    onSuccess: () => {
      toast.success('Academic year created');
      setName(''); setStartsOn(''); setEndsOn(''); setIsCurrent(false); setError(undefined);
      void qc.invalidateQueries({ queryKey: ['academic-years', orgId] });
      onClose();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !startsOn || !endsOn) { setError('Fill in name, start date, and end date.'); return; }
    if (endsOn <= startsOn) { setError('End date must be after start date.'); return; }
    setError(undefined);
    create.mutate();
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent>
        <DialogHeader><DialogTitle>New academic year</DialogTitle></DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <FormField id="ay-name" label="Name" hint="e.g. 2026-27" error={error}>
            <Input
              id="ay-name"
              className="min-h-11"
              value={name}
              onChange={(e) => setName(e.target.value)}
              aria-invalid={Boolean(error)}
              aria-describedby={describedBy('ay-name', error, 'hint')}
            />
          </FormField>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField id="ay-start" label="Starts on">
              <Input id="ay-start" type="date" className="min-h-11" value={startsOn} onChange={(e) => setStartsOn(e.target.value)} />
            </FormField>
            <FormField id="ay-end" label="Ends on">
              <Input id="ay-end" type="date" className="min-h-11" value={endsOn} onChange={(e) => setEndsOn(e.target.value)} />
            </FormField>
          </div>
          <div className="flex items-center gap-2 pt-1">
            <Checkbox id="ay-current" checked={isCurrent} onCheckedChange={(v) => setIsCurrent(Boolean(v))} />
            <Label htmlFor="ay-current">Mark as current academic year</Label>
          </div>
          <DialogFooter className="gap-2 sm:space-x-0">
            <Button type="button" variant="outline" className="min-h-11" onClick={onClose}>Cancel</Button>
            <Button type="submit" className="min-h-11" disabled={create.isPending}>{create.isPending ? 'Creating…' : 'Create'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function NewSemesterDialog({
  open,
  orgId,
  activeYears,
  onClose,
}: {
  open: boolean;
  orgId: string;
  activeYears: AcademicYearItem[];
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [academicYearId, setAcademicYearId] = useState(activeYears[0]?.id ?? '');
  const [number, setNumber] = useState('1');
  const [label, setLabel] = useState('');
  const [startsOn, setStartsOn] = useState('');
  const [endsOn, setEndsOn] = useState('');
  const [error, setError] = useState<string | undefined>();

  const create = useMutation({
    mutationFn: () =>
      post(`/orgs/${orgId}/academic/semesters`, {
        academicYearId: academicYearId || activeYears[0]?.id,
        number: Number(number),
        label: label.trim(),
        startsOn,
        endsOn,
      }),
    onSuccess: () => {
      toast.success('Semester added');
      setLabel(''); setStartsOn(''); setEndsOn(''); setError(undefined);
      void qc.invalidateQueries({ queryKey: ['academic-semesters', orgId] });
      void qc.invalidateQueries({ queryKey: ['academic-years', orgId] });
      onClose();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const year = academicYearId || activeYears[0]?.id;
    if (!year || !label.trim() || !startsOn || !endsOn) { setError('Fill in all semester fields.'); return; }
    if (endsOn <= startsOn) { setError('End date must be after start date.'); return; }
    setError(undefined);
    create.mutate();
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent>
        <DialogHeader><DialogTitle>Add semester</DialogTitle></DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <FormField id="sem-year" label="Academic year" error={error}>
            <Select value={academicYearId || activeYears[0]?.id || ''} onValueChange={setAcademicYearId}>
              <SelectTrigger id="sem-year" className="min-h-11"><SelectValue placeholder="Choose year" /></SelectTrigger>
              <SelectContent>
                {activeYears.map((y) => <SelectItem key={y.id} value={y.id}>{y.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </FormField>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField id="sem-num" label="Semester number">
              <Input id="sem-num" type="number" min={1} max={20} className="min-h-11 tabular" value={number} onChange={(e) => setNumber(e.target.value)} />
            </FormField>
            <FormField id="sem-label" label="Label">
              <Input id="sem-label" placeholder="e.g. Fall 2026" className="min-h-11" value={label} onChange={(e) => setLabel(e.target.value)} />
            </FormField>
            <FormField id="sem-start" label="Starts on">
              <Input id="sem-start" type="date" className="min-h-11" value={startsOn} onChange={(e) => setStartsOn(e.target.value)} />
            </FormField>
            <FormField id="sem-end" label="Ends on">
              <Input id="sem-end" type="date" className="min-h-11" value={endsOn} onChange={(e) => setEndsOn(e.target.value)} />
            </FormField>
          </div>
          <DialogFooter className="gap-2 sm:space-x-0">
            <Button type="button" variant="outline" className="min-h-11" onClick={onClose}>Cancel</Button>
            <Button type="submit" className="min-h-11" disabled={create.isPending}>{create.isPending ? 'Saving…' : 'Save'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
