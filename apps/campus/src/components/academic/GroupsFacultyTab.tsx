import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Plus, Trash2, Users } from 'lucide-react';
import { api, del, post } from '@/api/client';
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
  type AcademicBatchItem,
  type AcademicMemberItem,
  type ClassGroupItem,
  type ClassGroupMemberItem,
  type FacultyAssignmentItem,
  type SemesterItem,
  type SubjectItem,
} from './types';

export function ClassGroupsTab({ orgId, canManage }: { orgId: string; canManage: boolean }) {
  const qc = useQueryClient();
  const groups = useQuery({
    queryKey: ['academic-class-groups', orgId],
    queryFn: () => api<ClassGroupItem[]>(`/orgs/${orgId}/academic/class-groups`),
  });
  const subjects = useQuery({
    queryKey: ['academic-subjects', orgId],
    queryFn: () => api<SubjectItem[]>(`/orgs/${orgId}/academic/subjects`),
  });
  const semesters = useQuery({
    queryKey: ['academic-semesters', orgId],
    queryFn: () => api<SemesterItem[]>(`/orgs/${orgId}/academic/semesters`),
  });
  const batches = useQuery({
    queryKey: ['academic-batches', orgId],
    queryFn: () => api<AcademicBatchItem[]>(`/orgs/${orgId}/academic/batches`),
  });
  const members = useQuery({
    queryKey: ['academic-members', orgId],
    queryFn: () => api<AcademicMemberItem[]>(`/orgs/${orgId}/academic/members`),
  });

  const [createOpen, setCreateOpen] = useState(false);
  const [activeGroup, setActiveGroup] = useState<ClassGroupItem | null>(null);

  if (groups.error && !groups.data) {
    return <ErrorNote error={groups.error} onRetry={() => void groups.refetch()} retrying={groups.isFetching} />;
  }
  if (groups.isLoading) return <SkeletonList rows={3} />;

  const students = (members.data ?? []).filter((m) => m.role === 'student' && m.status === 'active');

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 space-y-0">
          <div>
            <CardTitle className="text-lg">Class groups</CardTitle>
            <CardDescription>Subject-semester student rosters (students only — enforced by API and database trigger).</CardDescription>
          </div>
          {canManage && (
            <Button className="min-h-11" onClick={() => setCreateOpen(true)}>
              <Plus className="mr-2 h-4 w-4" /> New group
            </Button>
          )}
        </CardHeader>
        <CardContent>
          {(groups.data ?? []).length === 0 ? (
            <EmptyState
              title="No class groups yet"
              action={canManage && <Button variant="outline" className="min-h-11" onClick={() => setCreateOpen(true)}>Create first class group</Button>}
            >
              Group students taking the same elective, lab, or subject offering.
            </EmptyState>
          ) : (
            <ul className="divide-y rounded-lg border">
              {groups.data!.map((g) => (
                <li key={g.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{g.name}</span>
                      {g.subjectCode && <Badge variant="outline">{g.subjectCode}</Badge>}
                      {g.status === 'archived' && <Badge variant="secondary">Archived</Badge>}
                    </div>
                    <p className="text-xs text-muted-foreground tabular">
                      {[g.subjectName, g.semesterLabel, g.batchName, `${g.studentCount} students`].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  <Button variant="outline" className="min-h-11" onClick={() => setActiveGroup(g)}>
                    <Users className="mr-2 h-4 w-4" /> Students
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <NewGroupDialog
        open={createOpen}
        orgId={orgId}
        subjects={subjects.data ?? []}
        semesters={semesters.data ?? []}
        batches={batches.data ?? []}
        onClose={() => setCreateOpen(false)}
      />

      {activeGroup && (
        <GroupMembersDialog
          orgId={orgId}
          group={activeGroup}
          students={students}
          canManage={canManage}
          onClose={() => {
            setActiveGroup(null);
            void qc.invalidateQueries({ queryKey: ['academic-class-groups', orgId] });
          }}
        />
      )}
    </div>
  );
}

function NewGroupDialog({
  open,
  orgId,
  subjects,
  semesters,
  batches,
  onClose,
}: {
  open: boolean;
  orgId: string;
  subjects: SubjectItem[];
  semesters: SemesterItem[];
  batches: AcademicBatchItem[];
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [subjectId, setSubjectId] = useState(NONE_VALUE);
  const [semesterId, setSemesterId] = useState(NONE_VALUE);
  const [batchId, setBatchId] = useState(NONE_VALUE);
  const [error, setError] = useState<string | undefined>();

  const create = useMutation({
    mutationFn: () =>
      post(`/orgs/${orgId}/academic/class-groups`, {
        name: name.trim(),
        subjectId: subjectId === NONE_VALUE ? null : subjectId,
        semesterId: semesterId === NONE_VALUE ? null : semesterId,
        batchId: batchId === NONE_VALUE ? null : batchId,
      }),
    onSuccess: () => {
      toast.success('Class group created');
      setName(''); setError(undefined);
      void qc.invalidateQueries({ queryKey: ['academic-class-groups', orgId] });
      onClose();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) { setError('Enter a group name.'); return; }
    setError(undefined);
    create.mutate();
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent>
        <DialogHeader><DialogTitle>New class group</DialogTitle></DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <FormField id="cg-name" label="Group name" error={error}>
            <Input id="cg-name" className="min-h-11" value={name} onChange={(e) => setName(e.target.value)} aria-invalid={Boolean(error)} />
          </FormField>
          <FormField id="cg-subj" label="Subject">
            <Select value={subjectId} onValueChange={setSubjectId}>
              <SelectTrigger id="cg-subj" className="min-h-11"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE_VALUE}>None</SelectItem>
                {subjects.filter((s) => s.status === 'active').map((s) => (
                  <SelectItem key={s.id} value={s.id}>{s.code} · {s.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
          <FormField id="cg-sem" label="Semester">
            <Select value={semesterId} onValueChange={setSemesterId}>
              <SelectTrigger id="cg-sem" className="min-h-11"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE_VALUE}>None</SelectItem>
                {semesters.filter((s) => s.status === 'active').map((s) => (
                  <SelectItem key={s.id} value={s.id}>{s.label} ({s.academicYearName})</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
          <FormField id="cg-batch" label="Batch">
            <Select value={batchId} onValueChange={setBatchId}>
              <SelectTrigger id="cg-batch" className="min-h-11"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE_VALUE}>None</SelectItem>
                {batches.filter((b) => b.status === 'active').map((b) => (
                  <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
          <DialogFooter className="gap-2 sm:space-x-0">
            <Button type="button" variant="outline" className="min-h-11" onClick={onClose}>Cancel</Button>
            <Button type="submit" className="min-h-11" disabled={create.isPending}>{create.isPending ? 'Saving…' : 'Create'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function GroupMembersDialog({
  orgId,
  group,
  students,
  canManage,
  onClose,
}: {
  orgId: string;
  group: ClassGroupItem;
  students: AcademicMemberItem[];
  canManage: boolean;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const groupMembers = useQuery({
    queryKey: ['academic-class-group-members', orgId, group.id],
    queryFn: () => api<ClassGroupMemberItem[]>(`/orgs/${orgId}/academic/class-groups/${group.id}/members`),
  });
  const [selectedStudent, setSelectedStudent] = useState(NONE_VALUE);

  const add = useMutation({
    mutationFn: () => post(`/orgs/${orgId}/academic/class-groups/${group.id}/members`, { userIds: [selectedStudent] }),
    onSuccess: () => {
      toast.success('Student added');
      setSelectedStudent(NONE_VALUE);
      void qc.invalidateQueries({ queryKey: ['academic-class-group-members', orgId, group.id] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const remove = useMutation({
    mutationFn: (userId: string) => del(`/orgs/${orgId}/academic/class-groups/${group.id}/members/${userId}`),
    onSuccess: () => {
      toast.success('Student removed');
      void qc.invalidateQueries({ queryKey: ['academic-class-group-members', orgId, group.id] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const currentIds = new Set((groupMembers.data ?? []).map((m) => m.userId));
  const available = students.filter((s) => !currentIds.has(s.userId));

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-h-[85vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{group.name} · Students</DialogTitle></DialogHeader>
        {canManage && group.status === 'active' && available.length > 0 && (
          <div className="flex flex-wrap gap-2">
            <Select value={selectedStudent} onValueChange={setSelectedStudent}>
              <SelectTrigger className="min-h-11 flex-1" aria-label="Select student to add">
                <SelectValue placeholder="Choose a student" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE_VALUE}>Choose a student</SelectItem>
                {available.map((s) => (
                  <SelectItem key={s.userId} value={s.userId}>{s.fullName ?? s.email}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button className="min-h-11" disabled={selectedStudent === NONE_VALUE || add.isPending} onClick={() => add.mutate()}>
              Add
            </Button>
          </div>
        )}
        {groupMembers.error && <ErrorNote error={groupMembers.error} onRetry={() => void groupMembers.refetch()} retrying={groupMembers.isFetching} />}
        {groupMembers.isLoading ? (
          <SkeletonList rows={2} />
        ) : (groupMembers.data ?? []).length === 0 ? (
          <EmptyState title="No students assigned yet" />
        ) : (
          <ul className="divide-y rounded-lg border">
            {groupMembers.data!.map((m) => (
              <li key={m.userId} className="flex items-center justify-between gap-2 p-3 text-sm">
                <div className="min-w-0">
                  <p className="truncate font-medium">{m.fullName ?? m.email}</p>
                  <p className="text-xs text-muted-foreground tabular">{m.rollNumber ?? m.registrationNumber ?? m.email}</p>
                </div>
                {canManage && (
                  <Button
                    size="icon"
                    variant="ghost"
                    className="min-h-11 min-w-11 text-destructive"
                    aria-label={`Remove ${m.fullName ?? m.email} from ${group.name}`}
                    onClick={() => remove.mutate(m.userId)}
                    disabled={remove.isPending}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function FacultyAssignmentsTab({ orgId, canManage }: { orgId: string; canManage: boolean }) {
  const qc = useQueryClient();
  const assignments = useQuery({
    queryKey: ['academic-faculty-assignments', orgId],
    queryFn: () => api<FacultyAssignmentItem[]>(`/orgs/${orgId}/academic/faculty-assignments`),
  });
  const batches = useQuery({
    queryKey: ['academic-batches', orgId],
    queryFn: () => api<AcademicBatchItem[]>(`/orgs/${orgId}/academic/batches`),
  });
  const subjects = useQuery({
    queryKey: ['academic-subjects', orgId],
    queryFn: () => api<SubjectItem[]>(`/orgs/${orgId}/academic/subjects`),
  });
  const semesters = useQuery({
    queryKey: ['academic-semesters', orgId],
    queryFn: () => api<SemesterItem[]>(`/orgs/${orgId}/academic/semesters`),
  });
  const members = useQuery({
    queryKey: ['academic-members', orgId],
    queryFn: () => api<AcademicMemberItem[]>(`/orgs/${orgId}/academic/members`),
  });

  const [open, setOpen] = useState(false);
  const [removing, setRemoving] = useState<FacultyAssignmentItem | null>(null);

  const delAssign = useMutation({
    mutationFn: (id: string) => del(`/orgs/${orgId}/academic/faculty-assignments/${id}`),
    onSuccess: () => {
      toast.success('Assignment removed');
      setRemoving(null);
      void qc.invalidateQueries({ queryKey: ['academic-faculty-assignments', orgId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (assignments.error && !assignments.data) {
    return <ErrorNote error={assignments.error} onRetry={() => void assignments.refetch()} retrying={assignments.isFetching} />;
  }
  if (assignments.isLoading) return <SkeletonList rows={3} />;

  const staff = (members.data ?? []).filter((m) => m.role !== 'student');

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 space-y-0">
          <div>
            <CardTitle className="text-lg">Faculty assignments</CardTitle>
            <CardDescription>Assign staff to batches, subjects, and semesters with optional role labels (e.g. Course Lead, Lab Instructor).</CardDescription>
          </div>
          {canManage && (
            <Button className="min-h-11" onClick={() => setOpen(true)}>
              <Plus className="mr-2 h-4 w-4" /> Assign faculty
            </Button>
          )}
        </CardHeader>
        <CardContent>
          {(assignments.data ?? []).length === 0 ? (
            <EmptyState
              title="No faculty assignments yet"
              action={canManage && <Button variant="outline" className="min-h-11" onClick={() => setOpen(true)}>Create first assignment</Button>}
            >
              Link faculty members to batches, subjects, and semesters.
            </EmptyState>
          ) : (
            <ul className="divide-y rounded-lg border">
              {assignments.data!.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{a.facultyName ?? a.facultyEmail ?? a.userId}</span>
                      {a.roleLabel && <Badge variant="outline">{a.roleLabel}</Badge>}
                      {a.designation && <Badge variant="secondary">{a.designation}</Badge>}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {[a.batchName, a.subjectCode ? `${a.subjectCode} · ${a.subjectName}` : null, a.semesterLabel].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  {canManage && (
                    <Button
                      size="icon"
                      variant="ghost"
                      className="min-h-11 min-w-11 text-destructive"
                      aria-label={`Remove ${a.facultyName ?? 'faculty'} from ${a.batchName}`}
                      onClick={() => setRemoving(a)}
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

      <NewAssignmentDialog
        open={open}
        orgId={orgId}
        staff={staff}
        batches={(batches.data ?? []).filter((b) => b.status === 'active')}
        subjects={(subjects.data ?? []).filter((s) => s.status === 'active')}
        semesters={(semesters.data ?? []).filter((s) => s.status === 'active')}
        onClose={() => setOpen(false)}
      />

      <ConfirmDialog
        open={Boolean(removing)}
        onOpenChange={(o) => { if (!o) setRemoving(null); }}
        title="Remove faculty assignment?"
        description={`Unassign ${removing?.facultyName ?? removing?.facultyEmail ?? 'faculty'} from ${removing?.batchName}${removing?.subjectCode ? ` (${removing.subjectCode})` : ''}.`}
        confirmLabel="Remove"
        loading={delAssign.isPending}
        onConfirm={() => removing && delAssign.mutate(removing.id)}
      />
    </div>
  );
}

function NewAssignmentDialog({
  open,
  orgId,
  staff,
  batches,
  subjects,
  semesters,
  onClose,
}: {
  open: boolean;
  orgId: string;
  staff: AcademicMemberItem[];
  batches: AcademicBatchItem[];
  subjects: SubjectItem[];
  semesters: SemesterItem[];
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [userId, setUserId] = useState(staff[0]?.userId ?? '');
  const [batchId, setBatchId] = useState(batches[0]?.id ?? '');
  const [subjectId, setSubjectId] = useState(NONE_VALUE);
  const [semesterId, setSemesterId] = useState(NONE_VALUE);
  const [roleLabel, setRoleLabel] = useState('');
  const [error, setError] = useState<string | undefined>();

  const create = useMutation({
    mutationFn: () =>
      post(`/orgs/${orgId}/academic/faculty-assignments`, {
        userId: userId || staff[0]?.userId,
        batchId: batchId || batches[0]?.id,
        subjectId: subjectId === NONE_VALUE ? null : subjectId,
        semesterId: semesterId === NONE_VALUE ? null : semesterId,
        roleLabel: roleLabel.trim() || null,
      }),
    onSuccess: () => {
      toast.success('Faculty assigned');
      setRoleLabel(''); setError(undefined);
      void qc.invalidateQueries({ queryKey: ['academic-faculty-assignments', orgId] });
      onClose();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!(userId || staff[0]?.userId) || !(batchId || batches[0]?.id)) {
      setError('Select both a staff member and a batch.');
      return;
    }
    setError(undefined);
    create.mutate();
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent>
        <DialogHeader><DialogTitle>Assign faculty</DialogTitle></DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <FormField id="fa-user" label="Faculty / staff member" error={error}>
            <Select value={userId || staff[0]?.userId || ''} onValueChange={setUserId}>
              <SelectTrigger id="fa-user" className="min-h-11"><SelectValue placeholder="Choose faculty" /></SelectTrigger>
              <SelectContent>
                {staff.map((m) => <SelectItem key={m.userId} value={m.userId}>{m.fullName ?? m.email} ({m.role})</SelectItem>)}
              </SelectContent>
            </Select>
          </FormField>
          <FormField id="fa-batch" label="Batch">
            <Select value={batchId || batches[0]?.id || ''} onValueChange={setBatchId}>
              <SelectTrigger id="fa-batch" className="min-h-11"><SelectValue placeholder="Choose batch" /></SelectTrigger>
              <SelectContent>
                {batches.map((b) => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </FormField>
          <FormField id="fa-subj" label="Subject (optional)">
            <Select value={subjectId} onValueChange={setSubjectId}>
              <SelectTrigger id="fa-subj" className="min-h-11"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE_VALUE}>All / none</SelectItem>
                {subjects.map((s) => <SelectItem key={s.id} value={s.id}>{s.code} · {s.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </FormField>
          <FormField id="fa-sem" label="Semester (optional)">
            <Select value={semesterId} onValueChange={setSemesterId}>
              <SelectTrigger id="fa-sem" className="min-h-11"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE_VALUE}>None</SelectItem>
                {semesters.map((s) => <SelectItem key={s.id} value={s.id}>{s.label} ({s.academicYearName})</SelectItem>)}
              </SelectContent>
            </Select>
          </FormField>
          <FormField id="fa-role" label="Role label (optional)" hint="e.g. Course Lead, Lab Instructor">
            <Input id="fa-role" className="min-h-11" value={roleLabel} onChange={(e) => setRoleLabel(e.target.value)} />
          </FormField>
          <DialogFooter className="gap-2 sm:space-x-0">
            <Button type="button" variant="outline" className="min-h-11" onClick={onClose}>Cancel</Button>
            <Button type="submit" className="min-h-11" disabled={create.isPending}>{create.isPending ? 'Saving…' : 'Assign'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
