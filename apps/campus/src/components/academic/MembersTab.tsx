import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Ban, CheckCircle2, Pencil, UserPlus, XCircle } from 'lucide-react';
import { api, patch, post } from '@/api/client';
import { EmptyState, ErrorNote, formatDateTime } from '@/components/common';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  describedBy,
  FormField,
  NONE_VALUE,
  SkeletonList,
  type AcademicBatchItem,
  type AcademicDept,
  type AcademicMemberItem,
  type RosterItem,
} from './types';

export function MembersTab({ orgId, canManage }: { orgId: string; canManage: boolean }) {
  const qc = useQueryClient();
  const members = useQuery({
    queryKey: ['academic-members', orgId],
    queryFn: () => api<AcademicMemberItem[]>(`/orgs/${orgId}/academic/members`),
  });
  const roster = useQuery({
    queryKey: ['academic-roster', orgId],
    queryFn: () => api<RosterItem[]>(`/orgs/${orgId}/academic/roster`),
    enabled: canManage,
  });
  const depts = useQuery({
    queryKey: ['academic-departments', orgId],
    queryFn: () => api<AcademicDept[]>(`/orgs/${orgId}/academic/departments`),
  });
  const batches = useQuery({
    queryKey: ['academic-batches', orgId],
    queryFn: () => api<AcademicBatchItem[]>(`/orgs/${orgId}/academic/batches`),
  });

  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<AcademicMemberItem | null>(null);
  const [revoking, setRevoking] = useState<RosterItem | null>(null);
  const [bulkAction, setBulkAction] = useState<'suspended' | 'active' | null>(null);

  const [form, setForm] = useState({
    email: '',
    fullName: '',
    role: 'student',
    rollNumber: '',
    registrationNumber: '',
    designation: '',
    departmentId: NONE_VALUE,
    batchId: NONE_VALUE,
  });
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});

  const addIndividual = useMutation({
    mutationFn: () =>
      post<{ kind: 'member' | 'roster' }>(`/orgs/${orgId}/academic/members/individual`, {
        email: form.email.trim(),
        fullName: form.fullName.trim(),
        role: form.role,
        rollNumber: form.rollNumber.trim() || null,
        registrationNumber: form.registrationNumber.trim() || null,
        designation: form.designation.trim() || null,
        departmentId: form.departmentId === NONE_VALUE ? null : form.departmentId,
        batchId: form.batchId === NONE_VALUE ? null : form.batchId,
      }),
    onSuccess: (res) => {
      toast.success(res.kind === 'member' ? 'Member added directly' : 'Pending invite created');
      setForm({ email: '', fullName: '', role: 'student', rollNumber: '', registrationNumber: '', designation: '', departmentId: NONE_VALUE, batchId: NONE_VALUE });
      setFormErrors({});
      void qc.invalidateQueries({ queryKey: ['academic-members', orgId] });
      void qc.invalidateQueries({ queryKey: ['academic-roster', orgId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const bulkStatus = useMutation({
    mutationFn: (status: 'active' | 'suspended') =>
      post<{ changed: number; skipped: number }>(`/orgs/${orgId}/academic/members/bulk-status`, {
        status,
        userIds: [...picked],
      }),
    onSuccess: (res, status) => {
      toast.success(`${status === 'suspended' ? 'Suspended' : 'Restored'} ${res.changed} member(s)${res.skipped ? ` (${res.skipped} skipped)` : ''}`);
      setPicked(new Set());
      setBulkAction(null);
      void qc.invalidateQueries({ queryKey: ['academic-members', orgId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const revoke = useMutation({
    mutationFn: (id: string) => post(`/orgs/${orgId}/academic/roster/revoke/${id}`, {}),
    onSuccess: () => {
      toast.success('Invite revoked');
      setRevoking(null);
      void qc.invalidateQueries({ queryKey: ['academic-roster', orgId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const submitAdd = (e: FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!form.fullName.trim()) errs.fullName = 'Enter a full name.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) errs.email = 'Enter a valid email address.';
    setFormErrors(errs);
    if (Object.keys(errs).length > 0) return;
    addIndividual.mutate();
  };

  const toggle = (id: string) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  if (members.error && !members.data) {
    return <ErrorNote error={members.error} onRetry={() => void members.refetch()} retrying={members.isFetching} />;
  }
  if (members.isLoading) return <SkeletonList rows={4} />;

  return (
    <div className="space-y-6">
      {canManage && (
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Add student or faculty</CardTitle>
            <CardDescription>Existing accounts join immediately; unregistered emails get a pending roster invite.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={submitAdd} className="space-y-4" noValidate>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <FormField id="ind-name" label="Full name" error={formErrors.fullName}>
                  <Input
                    id="ind-name"
                    className="min-h-11"
                    value={form.fullName}
                    onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                    aria-invalid={Boolean(formErrors.fullName)}
                    aria-describedby={describedBy('ind-name', formErrors.fullName)}
                  />
                </FormField>
                <FormField id="ind-email" label="Email" error={formErrors.email}>
                  <Input
                    id="ind-email"
                    type="email"
                    className="min-h-11"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    aria-invalid={Boolean(formErrors.email)}
                    aria-describedby={describedBy('ind-email', formErrors.email)}
                  />
                </FormField>
                <FormField id="ind-role" label="Role">
                  <Select value={form.role} onValueChange={(v) => setForm({ ...form, role: v })}>
                    <SelectTrigger id="ind-role" className="min-h-11"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="student">Student</SelectItem>
                      <SelectItem value="faculty">Faculty</SelectItem>
                      <SelectItem value="evaluator">Evaluator</SelectItem>
                      <SelectItem value="invigilator">Invigilator</SelectItem>
                      <SelectItem value="placement_officer">Placement Officer</SelectItem>
                      <SelectItem value="admin">Admin</SelectItem>
                    </SelectContent>
                  </Select>
                </FormField>
                <FormField id="ind-reg" label="Registration number">
                  <Input id="ind-reg" className="min-h-11" value={form.registrationNumber} onChange={(e) => setForm({ ...form, registrationNumber: e.target.value })} />
                </FormField>
                {form.role === 'student' ? (
                  <FormField id="ind-roll" label="Roll number">
                    <Input id="ind-roll" className="min-h-11" value={form.rollNumber} onChange={(e) => setForm({ ...form, rollNumber: e.target.value })} />
                  </FormField>
                ) : (
                  <FormField id="ind-desig" label="Designation">
                    <Input id="ind-desig" className="min-h-11" placeholder="e.g. Associate Professor" value={form.designation} onChange={(e) => setForm({ ...form, designation: e.target.value })} />
                  </FormField>
                )}
                <FormField id="ind-dept" label="Department">
                  <Select value={form.departmentId} onValueChange={(v) => setForm({ ...form, departmentId: v })}>
                    <SelectTrigger id="ind-dept" className="min-h-11"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE_VALUE}>None</SelectItem>
                      {(depts.data ?? []).filter((d) => d.status === 'active').map((d) => (
                        <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </FormField>
                {form.role === 'student' && (
                  <FormField id="ind-batch" label="Batch (optional)">
                    <Select value={form.batchId} onValueChange={(v) => setForm({ ...form, batchId: v })}>
                      <SelectTrigger id="ind-batch" className="min-h-11"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value={NONE_VALUE}>None</SelectItem>
                        {(batches.data ?? []).filter((b) => b.status === 'active').map((b) => (
                          <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </FormField>
                )}
              </div>
              <div className="flex justify-end">
                <Button type="submit" className="min-h-11" disabled={addIndividual.isPending}>
                  <UserPlus className="mr-2 h-4 w-4" />
                  {addIndividual.isPending ? 'Adding…' : 'Add person'}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 space-y-0">
          <div>
            <CardTitle className="text-lg">Members &amp; academic profiles</CardTitle>
            <CardDescription>Edit roll numbers, registration numbers, designations, or suspend/restore accounts in bulk.</CardDescription>
          </div>
          {canManage && picked.size > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant="outline" className="min-h-11" onClick={() => setBulkAction('active')}>
                <CheckCircle2 className="mr-1.5 h-4 w-4" /> Restore ({picked.size})
              </Button>
              <Button size="sm" variant="destructive" className="min-h-11" onClick={() => setBulkAction('suspended')}>
                <Ban className="mr-1.5 h-4 w-4" /> Suspend ({picked.size})
              </Button>
            </div>
          )}
        </CardHeader>
        <CardContent>
          {(members.data ?? []).length === 0 ? (
            <EmptyState title="No members yet" />
          ) : (
            <ul className="divide-y rounded-lg border">
              {members.data!.map((m) => (
                <li key={m.userId} className="flex flex-wrap items-center gap-3 p-4">
                  {canManage && (
                    <Checkbox
                      id={`mem-${m.userId}`}
                      aria-label={`Select ${m.fullName ?? m.email}`}
                      checked={picked.has(m.userId)}
                      onCheckedChange={() => toggle(m.userId)}
                    />
                  )}
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Label htmlFor={`mem-${m.userId}`} className="font-medium">{m.fullName ?? m.email}</Label>
                      <Badge variant="outline" className="capitalize">{m.role.replace('_', ' ')}</Badge>
                      {m.status === 'suspended' && <Badge variant="destructive">Suspended</Badge>}
                    </div>
                    <p className="text-xs text-muted-foreground tabular">
                      {[
                        m.email,
                        m.rollNumber && `Roll: ${m.rollNumber}`,
                        m.registrationNumber && `Reg: ${m.registrationNumber}`,
                        m.designation,
                        m.departmentName,
                      ].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  {canManage && (
                    <Button
                      size="icon"
                      variant="ghost"
                      className="min-h-11 min-w-11"
                      aria-label={`Edit profile for ${m.fullName ?? m.email}`}
                      onClick={() => setEditing(m)}
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {canManage && (
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Pending &amp; historical roster invites</CardTitle>
            <CardDescription>Revoke pending invitations before they are claimed.</CardDescription>
          </CardHeader>
          <CardContent>
            {roster.error && <ErrorNote error={roster.error} onRetry={() => void roster.refetch()} retrying={roster.isFetching} />}
            {roster.isLoading ? (
              <SkeletonList rows={2} />
            ) : (roster.data ?? []).length === 0 ? (
              <EmptyState title="No roster invites" />
            ) : (
              <ul className="divide-y rounded-lg border">
                {roster.data!.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">{r.fullName ?? r.email}</span>
                        <Badge variant="outline" className="capitalize">{r.role.replace('_', ' ')}</Badge>
                        <Badge variant={r.status === 'pending' ? 'warning' : r.status === 'claimed' ? 'success' : 'secondary'} className="capitalize">
                          {r.status}
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground tabular">
                        {[r.email, r.registrationNumber && `Reg: ${r.registrationNumber}`, r.department, r.batch, formatDateTime(r.createdAt)].filter(Boolean).join(' · ')}
                      </p>
                    </div>
                    {r.status === 'pending' && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="min-h-11 text-destructive"
                        onClick={() => setRevoking(r)}
                      >
                        <XCircle className="mr-1.5 h-4 w-4" /> Revoke
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      )}

      {editing && (
        <MemberProfileDialog
          orgId={orgId}
          member={editing}
          depts={depts.data ?? []}
          onClose={() => setEditing(null)}
        />
      )}

      <ConfirmDialog
        open={Boolean(bulkAction)}
        onOpenChange={(o) => { if (!o) setBulkAction(null); }}
        title={bulkAction === 'suspended' ? `Suspend ${picked.size} member(s)?` : `Restore ${picked.size} member(s)?`}
        description="Your own account and the institution owner are automatically skipped."
        confirmLabel={bulkAction === 'suspended' ? 'Suspend' : 'Restore'}
        variant={bulkAction === 'suspended' ? 'destructive' : 'default'}
        loading={bulkStatus.isPending}
        onConfirm={() => bulkAction && bulkStatus.mutate(bulkAction)}
      />

      <ConfirmDialog
        open={Boolean(revoking)}
        onOpenChange={(o) => { if (!o) setRevoking(null); }}
        title={`Revoke invite for ${revoking?.email}?`}
        description="They will no longer be able to claim this invitation on sign-up. You can re-invite them later."
        confirmLabel="Revoke invite"
        loading={revoke.isPending}
        onConfirm={() => revoking && revoke.mutate(revoking.id)}
      />
    </div>
  );
}

function MemberProfileDialog({
  orgId,
  member,
  depts,
  onClose,
}: {
  orgId: string;
  member: AcademicMemberItem;
  depts: AcademicDept[];
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [rollNumber, setRollNumber] = useState(member.rollNumber ?? '');
  const [registrationNumber, setRegistrationNumber] = useState(member.registrationNumber ?? '');
  const [designation, setDesignation] = useState(member.designation ?? '');
  const [departmentId, setDepartmentId] = useState(member.departmentId ?? NONE_VALUE);

  const save = useMutation({
    mutationFn: () =>
      patch(`/orgs/${orgId}/academic/members/${member.userId}/profile`, {
        rollNumber: rollNumber.trim() || null,
        registrationNumber: registrationNumber.trim() || null,
        designation: designation.trim() || null,
        departmentId: departmentId === NONE_VALUE ? null : departmentId,
      }),
    onSuccess: () => {
      toast.success('Profile updated');
      void qc.invalidateQueries({ queryKey: ['academic-members', orgId] });
      onClose();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate();
  };

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent>
        <DialogHeader><DialogTitle>Edit profile · {member.fullName ?? member.email}</DialogTitle></DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <FormField id="mp-roll" label="Roll number">
            <Input id="mp-roll" className="min-h-11" value={rollNumber} onChange={(e) => setRollNumber(e.target.value)} />
          </FormField>
          <FormField id="mp-reg" label="Registration number">
            <Input id="mp-reg" className="min-h-11" value={registrationNumber} onChange={(e) => setRegistrationNumber(e.target.value)} />
          </FormField>
          <FormField id="mp-desig" label="Designation">
            <Input id="mp-desig" className="min-h-11" value={designation} onChange={(e) => setDesignation(e.target.value)} />
          </FormField>
          <FormField id="mp-dept" label="Department">
            <Select value={departmentId} onValueChange={setDepartmentId}>
              <SelectTrigger id="mp-dept" className="min-h-11"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE_VALUE}>None</SelectItem>
                {depts.filter((d) => d.status === 'active' || d.id === member.departmentId).map((d) => (
                  <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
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
