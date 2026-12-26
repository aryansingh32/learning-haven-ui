import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Archive, BookOpen, Link2, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { api, del, patch, post } from '@/api/client';
import { EmptyState, ErrorNote } from '@/components/common';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  FormField,
  NONE_VALUE,
  SkeletonList,
  type AcademicDept,
  type ProgramItem,
  type SubjectItem,
  type SubjectSemesterItem,
} from './types';

export function CurriculumTab({ orgId, canManage }: { orgId: string; canManage: boolean }) {
  const qc = useQueryClient();
  const programs = useQuery({
    queryKey: ['academic-programs', orgId],
    queryFn: () => api<ProgramItem[]>(`/orgs/${orgId}/academic/programs`),
  });
  const subjects = useQuery({
    queryKey: ['academic-subjects', orgId],
    queryFn: () => api<SubjectItem[]>(`/orgs/${orgId}/academic/subjects`),
  });
  const mappings = useQuery({
    queryKey: ['academic-subject-semesters', orgId],
    queryFn: () => api<SubjectSemesterItem[]>(`/orgs/${orgId}/academic/subject-semesters`),
  });
  const depts = useQuery({
    queryKey: ['academic-departments', orgId],
    queryFn: () => api<AcademicDept[]>(`/orgs/${orgId}/academic/departments`),
  });

  const [progOpen, setProgOpen] = useState(false);
  const [subjOpen, setSubjOpen] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  const [archiveTarget, setArchiveTarget] = useState<{ kind: 'programs' | 'subjects'; id: string; name: string; status: 'active' | 'archived' } | null>(null);
  const [unlinkTarget, setUnlinkTarget] = useState<SubjectSemesterItem | null>(null);

  const toggleArchive = useMutation({
    mutationFn: () => {
      if (!archiveTarget) throw new Error('No item selected');
      return patch(`/orgs/${orgId}/academic/${archiveTarget.kind}/${archiveTarget.id}`, {
        status: archiveTarget.status === 'archived' ? 'active' : 'archived',
      });
    },
    onSuccess: () => {
      toast.success(archiveTarget?.status === 'archived' ? 'Restored' : 'Archived');
      setArchiveTarget(null);
      void qc.invalidateQueries({ queryKey: ['academic-programs', orgId] });
      void qc.invalidateQueries({ queryKey: ['academic-subjects', orgId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const unlink = useMutation({
    mutationFn: (id: string) => del(`/orgs/${orgId}/academic/subject-semesters/${id}`),
    onSuccess: () => {
      toast.success('Mapping removed');
      setUnlinkTarget(null);
      void qc.invalidateQueries({ queryKey: ['academic-subject-semesters', orgId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (programs.error && !programs.data) {
    return <ErrorNote error={programs.error} onRetry={() => void programs.refetch()} retrying={programs.isFetching} />;
  }
  if (programs.isLoading || subjects.isLoading || mappings.isLoading) return <SkeletonList rows={4} />;

  const activePrograms = (programs.data ?? []).filter((p) => p.status === 'active');
  const activeSubjects = (subjects.data ?? []).filter((s) => s.status === 'active');

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 space-y-0">
          <div>
            <CardTitle className="text-lg">Programs</CardTitle>
            <CardDescription>Degree or diploma tracks such as B.Tech CS or MCA.</CardDescription>
          </div>
          {canManage && (
            <Button className="min-h-11" onClick={() => setProgOpen(true)}>
              <Plus className="mr-2 h-4 w-4" /> New program
            </Button>
          )}
        </CardHeader>
        <CardContent>
          {(programs.data ?? []).length === 0 ? (
            <EmptyState
              title="No programs yet"
              action={canManage && <Button variant="outline" className="min-h-11" onClick={() => setProgOpen(true)}>Add first program</Button>}
            >
              Define programs with duration and total semesters so batches and curricula stay bounded.
            </EmptyState>
          ) : (
            <ul className="divide-y rounded-lg border">
              {programs.data!.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{p.name}</span>
                      <Badge variant="outline">{p.code}</Badge>
                      {p.status === 'archived' && <Badge variant="secondary">Archived</Badge>}
                    </div>
                    <p className="text-xs text-muted-foreground tabular">
                      {[p.departmentName, `${p.durationYears} yrs`, `${p.totalSemesters} semesters`, `${p.batchCount} batches`].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  {canManage && (
                    <Button
                      size="icon"
                      variant="ghost"
                      className="min-h-11 min-w-11"
                      aria-label={p.status === 'archived' ? `Restore program ${p.name}` : `Archive program ${p.name}`}
                      onClick={() => setArchiveTarget({ kind: 'programs', id: p.id, name: p.name, status: p.status })}
                    >
                      {p.status === 'archived' ? <RotateCcw className="h-4 w-4" /> : <Archive className="h-4 w-4" />}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 space-y-0">
          <div>
            <CardTitle className="text-lg">Subjects</CardTitle>
            <CardDescription>Theory, lab, project, and elective courses offered across departments.</CardDescription>
          </div>
          {canManage && (
            <Button variant="outline" className="min-h-11" onClick={() => setSubjOpen(true)}>
              <Plus className="mr-2 h-4 w-4" /> New subject
            </Button>
          )}
        </CardHeader>
        <CardContent>
          {(subjects.data ?? []).length === 0 ? (
            <EmptyState
              title="No subjects yet"
              action={canManage && <Button variant="outline" className="min-h-11" onClick={() => setSubjOpen(true)}>Add first subject</Button>}
            >
              Add subjects with codes, credits, and type before mapping them to program semesters.
            </EmptyState>
          ) : (
            <ul className="divide-y rounded-lg border">
              {subjects.data!.map((s) => (
                <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <BookOpen className="h-4 w-4 text-muted-foreground" />
                      <span className="font-medium">{s.name}</span>
                      <Badge variant="outline">{s.code}</Badge>
                      <Badge variant="secondary" className="capitalize">{s.subjectType}</Badge>
                      {s.status === 'archived' && <Badge variant="destructive">Archived</Badge>}
                    </div>
                    <p className="text-xs text-muted-foreground tabular">
                      {s.credits} credits{s.departmentName ? ` · ${s.departmentName}` : ''}
                    </p>
                  </div>
                  {canManage && (
                    <Button
                      size="icon"
                      variant="ghost"
                      className="min-h-11 min-w-11"
                      aria-label={s.status === 'archived' ? `Restore subject ${s.name}` : `Archive subject ${s.name}`}
                      onClick={() => setArchiveTarget({ kind: 'subjects', id: s.id, name: s.name, status: s.status })}
                    >
                      {s.status === 'archived' ? <RotateCcw className="h-4 w-4" /> : <Archive className="h-4 w-4" />}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 space-y-0">
          <div>
            <CardTitle className="text-lg">Program–semester curriculum mapping</CardTitle>
            <CardDescription>Subjects scheduled in each semester of a program.</CardDescription>
          </div>
          {canManage && activePrograms.length > 0 && activeSubjects.length > 0 && (
            <Button variant="outline" className="min-h-11" onClick={() => setMapOpen(true)}>
              <Link2 className="mr-2 h-4 w-4" /> Map subject
            </Button>
          )}
        </CardHeader>
        <CardContent>
          {(mappings.data ?? []).length === 0 ? (
            <EmptyState title="No curriculum mappings yet">
              Link active subjects to a program semester to define its curriculum.
            </EmptyState>
          ) : (
            <ul className="divide-y rounded-lg border">
              {mappings.data!.map((m) => (
                <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{m.subjectCode} · {m.subjectName}</span>
                      <Badge variant="outline" className="tabular">Sem {m.semesterNumber}</Badge>
                    </div>
                    <p className="text-xs text-muted-foreground tabular">
                      {m.programName} ({m.programCode}) · {m.credits} credits · {m.subjectType}
                    </p>
                  </div>
                  {canManage && (
                    <Button
                      size="icon"
                      variant="ghost"
                      className="min-h-11 min-w-11 text-destructive"
                      aria-label={`Remove ${m.subjectCode} from ${m.programName} semester ${m.semesterNumber}`}
                      onClick={() => setUnlinkTarget(m)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <NewProgramDialog open={progOpen} orgId={orgId} depts={depts.data ?? []} onClose={() => setProgOpen(false)} />
      <NewSubjectDialog open={subjOpen} orgId={orgId} depts={depts.data ?? []} onClose={() => setSubjOpen(false)} />
      <MapSubjectDialog
        open={mapOpen}
        orgId={orgId}
        programs={activePrograms}
        subjects={activeSubjects}
        onClose={() => setMapOpen(false)}
      />

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        onOpenChange={(o) => { if (!o) setArchiveTarget(null); }}
        title={archiveTarget?.status === 'archived' ? `Restore ${archiveTarget.name}?` : `Archive ${archiveTarget?.name}?`}
        description="Existing batches and curriculum records remain preserved."
        confirmLabel={archiveTarget?.status === 'archived' ? 'Restore' : 'Archive'}
        variant={archiveTarget?.status === 'archived' ? 'default' : 'destructive'}
        loading={toggleArchive.isPending}
        onConfirm={() => toggleArchive.mutate()}
      />
      <ConfirmDialog
        open={Boolean(unlinkTarget)}
        onOpenChange={(o) => { if (!o) setUnlinkTarget(null); }}
        title={`Remove ${unlinkTarget?.subjectCode} from Semester ${unlinkTarget?.semesterNumber}?`}
        description="The subject and program remain intact; only this semester mapping is removed."
        confirmLabel="Remove mapping"
        loading={unlink.isPending}
        onConfirm={() => unlinkTarget && unlink.mutate(unlinkTarget.id)}
      />
    </div>
  );
}

function NewProgramDialog({ open, orgId, depts, onClose }: { open: boolean; orgId: string; depts: AcademicDept[]; onClose: () => void }) {
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [deptId, setDeptId] = useState(NONE_VALUE);
  const [durationYears, setDurationYears] = useState('4');
  const [totalSemesters, setTotalSemesters] = useState('8');
  const [error, setError] = useState<string | undefined>();

  const create = useMutation({
    mutationFn: () =>
      post(`/orgs/${orgId}/academic/programs`, {
        name: name.trim(),
        code: code.trim(),
        departmentId: deptId === NONE_VALUE ? null : deptId,
        durationYears: Number(durationYears),
        totalSemesters: Number(totalSemesters),
      }),
    onSuccess: () => {
      toast.success('Program created');
      setName(''); setCode(''); setDeptId(NONE_VALUE); setError(undefined);
      void qc.invalidateQueries({ queryKey: ['academic-programs', orgId] });
      onClose();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2 || !code.trim()) { setError('Enter program name and code.'); return; }
    setError(undefined);
    create.mutate();
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent>
        <DialogHeader><DialogTitle>New program</DialogTitle></DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <FormField id="prog-name" label="Program name" error={error}>
            <Input id="prog-name" className="min-h-11" value={name} onChange={(e) => setName(e.target.value)} aria-invalid={Boolean(error)} />
          </FormField>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField id="prog-code" label="Code">
              <Input id="prog-code" className="min-h-11 uppercase" value={code} onChange={(e) => setCode(e.target.value)} />
            </FormField>
            <FormField id="prog-dept" label="Department">
              <Select value={deptId} onValueChange={setDeptId}>
                <SelectTrigger id="prog-dept" className="min-h-11"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE_VALUE}>None</SelectItem>
                  {depts.filter((d) => d.status === 'active').map((d) => (
                    <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
            <FormField id="prog-years" label="Duration (years)">
              <Input id="prog-years" type="number" min={1} max={10} className="min-h-11 tabular" value={durationYears} onChange={(e) => setDurationYears(e.target.value)} />
            </FormField>
            <FormField id="prog-sems" label="Total semesters">
              <Input id="prog-sems" type="number" min={1} max={20} className="min-h-11 tabular" value={totalSemesters} onChange={(e) => setTotalSemesters(e.target.value)} />
            </FormField>
          </div>
          <DialogFooter className="gap-2 sm:space-x-0">
            <Button type="button" variant="outline" className="min-h-11" onClick={onClose}>Cancel</Button>
            <Button type="submit" className="min-h-11" disabled={create.isPending}>{create.isPending ? 'Saving…' : 'Create'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function NewSubjectDialog({ open, orgId, depts, onClose }: { open: boolean; orgId: string; depts: AcademicDept[]; onClose: () => void }) {
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [deptId, setDeptId] = useState(NONE_VALUE);
  const [credits, setCredits] = useState('3');
  const [subjectType, setSubjectType] = useState<'theory' | 'lab' | 'project' | 'elective'>('theory');
  const [error, setError] = useState<string | undefined>();

  const create = useMutation({
    mutationFn: () =>
      post(`/orgs/${orgId}/academic/subjects`, {
        name: name.trim(),
        code: code.trim(),
        departmentId: deptId === NONE_VALUE ? null : deptId,
        credits: Number(credits),
        subjectType,
      }),
    onSuccess: () => {
      toast.success('Subject created');
      setName(''); setCode(''); setError(undefined);
      void qc.invalidateQueries({ queryKey: ['academic-subjects', orgId] });
      onClose();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2 || !code.trim()) { setError('Enter subject name and code.'); return; }
    setError(undefined);
    create.mutate();
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent>
        <DialogHeader><DialogTitle>New subject</DialogTitle></DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <FormField id="sub-name" label="Subject name" error={error}>
            <Input id="sub-name" className="min-h-11" value={name} onChange={(e) => setName(e.target.value)} aria-invalid={Boolean(error)} />
          </FormField>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField id="sub-code" label="Code">
              <Input id="sub-code" className="min-h-11 uppercase" value={code} onChange={(e) => setCode(e.target.value)} />
            </FormField>
            <FormField id="sub-type" label="Type">
              <Select value={subjectType} onValueChange={(v) => setSubjectType(v as 'theory' | 'lab' | 'project' | 'elective')}>
                <SelectTrigger id="sub-type" className="min-h-11"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="theory">Theory</SelectItem>
                  <SelectItem value="lab">Lab</SelectItem>
                  <SelectItem value="project">Project</SelectItem>
                  <SelectItem value="elective">Elective</SelectItem>
                </SelectContent>
              </Select>
            </FormField>
            <FormField id="sub-credits" label="Credits">
              <Input id="sub-credits" type="number" step="0.5" min={0} max={30} className="min-h-11 tabular" value={credits} onChange={(e) => setCredits(e.target.value)} />
            </FormField>
            <FormField id="sub-dept" label="Department">
              <Select value={deptId} onValueChange={setDeptId}>
                <SelectTrigger id="sub-dept" className="min-h-11"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE_VALUE}>None</SelectItem>
                  {depts.filter((d) => d.status === 'active').map((d) => (
                    <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
          </div>
          <DialogFooter className="gap-2 sm:space-x-0">
            <Button type="button" variant="outline" className="min-h-11" onClick={onClose}>Cancel</Button>
            <Button type="submit" className="min-h-11" disabled={create.isPending}>{create.isPending ? 'Saving…' : 'Create'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function MapSubjectDialog({
  open,
  orgId,
  programs,
  subjects,
  onClose,
}: {
  open: boolean;
  orgId: string;
  programs: ProgramItem[];
  subjects: SubjectItem[];
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [programId, setProgramId] = useState(programs[0]?.id ?? '');
  const [semesterNumber, setSemesterNumber] = useState('1');
  const [subjectId, setSubjectId] = useState(subjects[0]?.id ?? '');

  const map = useMutation({
    mutationFn: () =>
      post(`/orgs/${orgId}/academic/subject-semesters`, {
        programId: programId || programs[0]?.id,
        semesterNumber: Number(semesterNumber),
        subjectId: subjectId || subjects[0]?.id,
      }),
    onSuccess: () => {
      toast.success('Subject mapped to semester');
      void qc.invalidateQueries({ queryKey: ['academic-subject-semesters', orgId] });
      onClose();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    map.mutate();
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent>
        <DialogHeader><DialogTitle>Map subject to program semester</DialogTitle></DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <FormField id="map-prog" label="Program">
            <Select value={programId || programs[0]?.id || ''} onValueChange={setProgramId}>
              <SelectTrigger id="map-prog" className="min-h-11"><SelectValue /></SelectTrigger>
              <SelectContent>
                {programs.map((p) => <SelectItem key={p.id} value={p.id}>{p.name} ({p.totalSemesters} sem)</SelectItem>)}
              </SelectContent>
            </Select>
          </FormField>
          <FormField id="map-sem" label="Semester number">
            <Input id="map-sem" type="number" min={1} max={20} className="min-h-11 tabular" value={semesterNumber} onChange={(e) => setSemesterNumber(e.target.value)} />
          </FormField>
          <FormField id="map-subj" label="Subject">
            <Select value={subjectId || subjects[0]?.id || ''} onValueChange={setSubjectId}>
              <SelectTrigger id="map-subj" className="min-h-11"><SelectValue /></SelectTrigger>
              <SelectContent>
                {subjects.map((s) => <SelectItem key={s.id} value={s.id}>{s.code} · {s.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </FormField>
          <DialogFooter className="gap-2 sm:space-x-0">
            <Button type="button" variant="outline" className="min-h-11" onClick={onClose}>Cancel</Button>
            <Button type="submit" className="min-h-11" disabled={map.isPending}>{map.isPending ? 'Saving…' : 'Map subject'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
