import { useEffect, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Archive, Building2, Pencil, Plus, RotateCcw } from 'lucide-react';
import { api, patch, post } from '@/api/client';
import { EmptyState, ErrorNote } from '@/components/common';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  describedBy,
  FormField,
  NONE_VALUE,
  SkeletonList,
  type AcademicDept,
  type AcademicMemberItem,
  type CampusItem,
} from './types';

export function HierarchyTab({ orgId, canManage }: { orgId: string; canManage: boolean }) {
  const qc = useQueryClient();
  const campuses = useQuery({
    queryKey: ['academic-campuses', orgId],
    queryFn: () => api<CampusItem[]>(`/orgs/${orgId}/academic/campuses`),
  });
  const depts = useQuery({
    queryKey: ['academic-departments', orgId],
    queryFn: () => api<AcademicDept[]>(`/orgs/${orgId}/academic/departments`),
  });
  const members = useQuery({
    queryKey: ['academic-members', orgId],
    queryFn: () => api<AcademicMemberItem[]>(`/orgs/${orgId}/academic/members`),
  });

  const [campusDialog, setCampusDialog] = useState<{ open: boolean; item: CampusItem | null }>({ open: false, item: null });
  const [deptDialog, setDeptDialog] = useState<{ open: boolean; item: AcademicDept | null }>({ open: false, item: null });
  const [archiveTarget, setArchiveTarget] = useState<{ kind: 'campus' | 'dept'; id: string; name: string; status: 'active' | 'archived' } | null>(null);

  const staff = (members.data ?? []).filter((m) => m.role !== 'student');

  const toggleArchive = useMutation({
    mutationFn: () => {
      if (!archiveTarget) throw new Error('No item selected');
      const nextStatus = archiveTarget.status === 'archived' ? 'active' : 'archived';
      const path = archiveTarget.kind === 'campus'
        ? `/orgs/${orgId}/academic/campuses/${archiveTarget.id}`
        : `/orgs/${orgId}/academic/departments/${archiveTarget.id}`;
      return patch(path, { status: nextStatus });
    },
    onSuccess: () => {
      toast.success(archiveTarget?.status === 'archived' ? 'Restored' : 'Archived');
      setArchiveTarget(null);
      void qc.invalidateQueries({ queryKey: ['academic-campuses', orgId] });
      void qc.invalidateQueries({ queryKey: ['academic-departments', orgId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (campuses.error && !campuses.data) {
    return <ErrorNote error={campuses.error} onRetry={() => void campuses.refetch()} retrying={campuses.isFetching} />;
  }
  if (depts.error && !depts.data) {
    return <ErrorNote error={depts.error} onRetry={() => void depts.refetch()} retrying={depts.isFetching} />;
  }
  if (campuses.isLoading || depts.isLoading) return <SkeletonList rows={4} />;

  const deptById = new Map((depts.data ?? []).map((d) => [d.id, d]));

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 space-y-0">
          <div>
            <CardTitle className="text-lg">Campuses</CardTitle>
            <CardDescription>Physical or satellite campuses belonging to your institution.</CardDescription>
          </div>
          {canManage && (
            <Button className="min-h-11" onClick={() => setCampusDialog({ open: true, item: null })}>
              <Plus className="mr-2 h-4 w-4" /> Add campus
            </Button>
          )}
        </CardHeader>
        <CardContent>
          {(campuses.data ?? []).length === 0 ? (
            <EmptyState
              title="No campuses yet"
              action={canManage && <Button variant="outline" className="min-h-11" onClick={() => setCampusDialog({ open: true, item: null })}>Create first campus</Button>}
            >
              Add a campus to group schools, departments, and batches across locations.
            </EmptyState>
          ) : (
            <ul className="divide-y rounded-lg border">
              {campuses.data!.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Building2 className="h-4 w-4 text-muted-foreground" />
                      <span className="font-medium">{c.name}</span>
                      <Badge variant="outline">{c.code}</Badge>
                      {c.status === 'archived' && <Badge variant="secondary">Archived</Badge>}
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {c.address || 'No address set'} · <span className="tabular">{c.departmentCount}</span> units · <span className="tabular">{c.batchCount}</span> batches
                    </p>
                  </div>
                  {canManage && (
                    <div className="flex items-center gap-1">
                      <Button
                        size="icon"
                        variant="ghost"
                        className="min-h-11 min-w-11"
                        aria-label={`Edit campus ${c.name}`}
                        onClick={() => setCampusDialog({ open: true, item: c })}
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="min-h-11 min-w-11"
                        aria-label={c.status === 'archived' ? `Restore campus ${c.name}` : `Archive campus ${c.name}`}
                        onClick={() => setArchiveTarget({ kind: 'campus', id: c.id, name: c.name, status: c.status })}
                      >
                        {c.status === 'archived' ? <RotateCcw className="h-4 w-4" /> : <Archive className="h-4 w-4" />}
                      </Button>
                    </div>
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
            <CardTitle className="text-lg">Schools, departments & branches</CardTitle>
            <CardDescription>Assign campuses, parent units, deans, and department heads. Archiving keeps all linked records intact.</CardDescription>
          </div>
          {canManage && (
            <Button className="min-h-11" onClick={() => setDeptDialog({ open: true, item: null })}>
              <Plus className="mr-2 h-4 w-4" /> Add unit
            </Button>
          )}
        </CardHeader>
        <CardContent>
          {(depts.data ?? []).length === 0 ? (
            <EmptyState
              title="No departments yet"
              action={canManage && <Button variant="outline" className="min-h-11" onClick={() => setDeptDialog({ open: true, item: null })}>Add first unit</Button>}
            >
              Create schools, departments, or branches to organize programs, faculty, and students.
            </EmptyState>
          ) : (
            <ul className="divide-y rounded-lg border">
              {depts.data!.map((d) => (
                <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{d.name}</span>
                      <Badge variant="outline">{d.code}</Badge>
                      <Badge variant="secondary" className="capitalize">{d.kind}</Badge>
                      {d.status === 'archived' && <Badge variant="destructive">Archived</Badge>}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {[
                        d.campusName && `Campus: ${d.campusName}`,
                        d.parentId && deptById.get(d.parentId)?.name && `Under: ${deptById.get(d.parentId)!.name}`,
                        d.deanName && `Dean: ${d.deanName}`,
                        d.headName && `HOD: ${d.headName}`,
                      ].filter(Boolean).join(' · ') || 'No campus or leadership assigned'}
                    </p>
                    <p className="text-xs text-muted-foreground tabular">
                      {d.students} students · {d.batches} batches · {d.programs} programs
                    </p>
                  </div>
                  {canManage && (
                    <div className="flex items-center gap-1">
                      <Button
                        size="icon"
                        variant="ghost"
                        className="min-h-11 min-w-11"
                        aria-label={`Edit unit ${d.name}`}
                        onClick={() => setDeptDialog({ open: true, item: d })}
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="min-h-11 min-w-11"
                        aria-label={d.status === 'archived' ? `Restore unit ${d.name}` : `Archive unit ${d.name}`}
                        onClick={() => setArchiveTarget({ kind: 'dept', id: d.id, name: d.name, status: d.status })}
                      >
                        {d.status === 'archived' ? <RotateCcw className="h-4 w-4" /> : <Archive className="h-4 w-4" />}
                      </Button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <CampusDialog
        open={campusDialog.open}
        item={campusDialog.item}
        orgId={orgId}
        onClose={() => setCampusDialog({ open: false, item: null })}
      />
      <DeptDialog
        open={deptDialog.open}
        item={deptDialog.item}
        orgId={orgId}
        campuses={campuses.data ?? []}
        depts={depts.data ?? []}
        staff={staff}
        onClose={() => setDeptDialog({ open: false, item: null })}
      />
      <ConfirmDialog
        open={Boolean(archiveTarget)}
        onOpenChange={(open) => { if (!open) setArchiveTarget(null); }}
        title={archiveTarget?.status === 'archived' ? `Restore ${archiveTarget.name}?` : `Archive ${archiveTarget?.name}?`}
        description={
          archiveTarget?.status === 'archived'
            ? 'This item will become active again.'
            : 'Soft-archiving preserves all linked batches, students, and academic history.'
        }
        confirmLabel={archiveTarget?.status === 'archived' ? 'Restore' : 'Archive'}
        variant={archiveTarget?.status === 'archived' ? 'default' : 'destructive'}
        loading={toggleArchive.isPending}
        onConfirm={() => toggleArchive.mutate()}
      />
    </div>
  );
}

function CampusDialog({ open, item, orgId, onClose }: { open: boolean; item: CampusItem | null; orgId: string; onClose: () => void }) {
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [address, setAddress] = useState('');
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setName(item?.name ?? '');
    setCode(item?.code ?? '');
    setAddress(item?.address ?? '');
    setErr(null);
  }, [open, item]);

  const save = useMutation({
    mutationFn: () =>
      item
        ? patch(`/orgs/${orgId}/academic/campuses/${item.id}`, { name: name.trim(), code: code.trim(), address: address.trim() || null })
        : post(`/orgs/${orgId}/academic/campuses`, { name: name.trim(), code: code.trim(), address: address.trim() || null }),
    onSuccess: () => {
      toast.success(item ? 'Campus updated' : 'Campus added');
      void qc.invalidateQueries({ queryKey: ['academic-campuses', orgId] });
      onClose();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !code.trim()) { setErr('Name and code are required.'); return; }
    setErr(null);
    save.mutate();
  };

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogContent>
        <DialogHeader><DialogTitle>{item ? 'Edit campus' : 'Add campus'}</DialogTitle></DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <FormField id="camp-name" label="Campus name" error={err && !name.trim() ? err : undefined}>
            <Input id="camp-name" className="min-h-11" value={name} onChange={(e) => setName(e.target.value)} aria-invalid={Boolean(err && !name.trim())} />
          </FormField>
          <FormField id="camp-code" label="Short code" error={err && !code.trim() ? err : undefined}>
            <Input id="camp-code" className="min-h-11 uppercase" value={code} onChange={(e) => setCode(e.target.value)} aria-invalid={Boolean(err && !code.trim())} />
          </FormField>
          <FormField id="camp-addr" label="Address">
            <Input id="camp-addr" className="min-h-11" value={address} onChange={(e) => setAddress(e.target.value)} />
          </FormField>
          <DialogFooter className="gap-2 sm:space-x-0">
            <Button type="button" variant="outline" className="min-h-11" onClick={onClose}>Cancel</Button>
            <Button type="submit" className="min-h-11" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function DeptDialog({
  open,
  item,
  orgId,
  campuses,
  depts,
  staff,
  onClose,
}: {
  open: boolean;
  item: AcademicDept | null;
  orgId: string;
  campuses: CampusItem[];
  depts: AcademicDept[];
  staff: AcademicMemberItem[];
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [kind, setKind] = useState<'school' | 'department' | 'branch'>('department');
  const [parentId, setParentId] = useState(NONE_VALUE);
  const [campusId, setCampusId] = useState(NONE_VALUE);
  const [deanUserId, setDeanUserId] = useState(NONE_VALUE);
  const [headUserId, setHeadUserId] = useState(NONE_VALUE);
  const [error, setError] = useState<string | undefined>();

  useEffect(() => {
    if (!open) return;
    setName(item?.name ?? '');
    setCode(item?.code ?? '');
    setKind(item?.kind ?? 'department');
    setParentId(item?.parentId ?? NONE_VALUE);
    setCampusId(item?.campusId ?? NONE_VALUE);
    setDeanUserId(item?.deanUserId ?? NONE_VALUE);
    setHeadUserId(item?.headUserId ?? NONE_VALUE);
    setError(undefined);
  }, [open, item]);

  const save = useMutation({
    mutationFn: () => {
      const payload = {
        name: name.trim(),
        code: code.trim(),
        kind,
        parentId: parentId === NONE_VALUE ? null : parentId,
        campusId: campusId === NONE_VALUE ? null : campusId,
        deanUserId: deanUserId === NONE_VALUE ? null : deanUserId,
        headUserId: headUserId === NONE_VALUE ? null : headUserId,
      };
      return item
        ? patch(`/orgs/${orgId}/academic/departments/${item.id}`, payload)
        : post(`/orgs/${orgId}/academic/departments`, payload);
    },
    onSuccess: () => {
      toast.success(item ? 'Unit updated' : 'Unit created');
      void qc.invalidateQueries({ queryKey: ['academic-departments', orgId] });
      void qc.invalidateQueries({ queryKey: ['departments', orgId] });
      onClose();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2 || !code.trim()) {
      setError('Enter a name (2+ characters) and a short code.');
      return;
    }
    setError(undefined);
    save.mutate();
  };

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{item ? 'Edit unit' : 'Add unit'}</DialogTitle></DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <FormField id="dept-name" label="Unit name" error={error}>
            <Input
              id="dept-name"
              className="min-h-11"
              value={name}
              onChange={(e) => setName(e.target.value)}
              aria-invalid={Boolean(error)}
              aria-describedby={describedBy('dept-name', error)}
            />
          </FormField>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField id="dept-code" label="Code">
              <Input id="dept-code" className="min-h-11 uppercase" value={code} onChange={(e) => setCode(e.target.value)} />
            </FormField>
            <FormField id="dept-kind" label="Kind">
              <Select value={kind} onValueChange={(v) => setKind(v as 'school' | 'department' | 'branch')}>
                <SelectTrigger id="dept-kind" className="min-h-11"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="school">School / Faculty</SelectItem>
                  <SelectItem value="department">Department</SelectItem>
                  <SelectItem value="branch">Branch</SelectItem>
                </SelectContent>
              </Select>
            </FormField>
            <FormField id="dept-campus" label="Campus">
              <Select value={campusId} onValueChange={setCampusId}>
                <SelectTrigger id="dept-campus" className="min-h-11"><SelectValue placeholder="None" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE_VALUE}>None</SelectItem>
                  {campuses.filter((c) => c.status === 'active' || c.id === item?.campusId).map((c) => (
                    <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
            <FormField id="dept-parent" label="Parent unit">
              <Select value={parentId} onValueChange={setParentId}>
                <SelectTrigger id="dept-parent" className="min-h-11"><SelectValue placeholder="None" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE_VALUE}>Top level</SelectItem>
                  {depts.filter((d) => d.id !== item?.id).map((d) => (
                    <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
            <FormField id="dept-dean" label="Dean">
              <Select value={deanUserId} onValueChange={setDeanUserId}>
                <SelectTrigger id="dept-dean" className="min-h-11"><SelectValue placeholder="Unassigned" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE_VALUE}>Unassigned</SelectItem>
                  {staff.map((m) => (
                    <SelectItem key={m.userId} value={m.userId}>{m.fullName ?? m.email}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
            <FormField id="dept-head" label="Head of department">
              <Select value={headUserId} onValueChange={setHeadUserId}>
                <SelectTrigger id="dept-head" className="min-h-11"><SelectValue placeholder="Unassigned" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE_VALUE}>Unassigned</SelectItem>
                  {staff.map((m) => (
                    <SelectItem key={m.userId} value={m.userId}>{m.fullName ?? m.email}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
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
