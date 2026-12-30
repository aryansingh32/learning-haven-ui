import { readSpreadsheet, SPREADSHEET_ACCEPT } from '@/lib/sheets';
import { useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Check, Download, FileUp, Search, UserPlus, X } from 'lucide-react';
import { api, ApiError, del, patch, post } from '@/api/client';
import type { AcademicRecord, Batch, CollegeJoinRequest, CustomRole, Department, JoinRequestOptions, Member, Permission, Role, RosterEntry, RosterIssue, RosterPreview } from '@/api/types';
import { ROLE_LABEL } from '@/api/types';
import { EmptyState, ErrorNote, Field, Loading, PageHeader } from '@/components/common';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useCampus, useOrg } from '@/context/CampusContext';

const TEMPLATE = 'Email,Name,Roll No,Department,Batch,Section,Role,CGPA,Backlogs,10th %,12th %\nstudent@college.edu,Priya Rao,21CS001,CSE,CSE 2027,A,student,8.4,0,91,88\nfaculty@college.edu,Dr. Mehta,,CSE,,,faculty,,,,\n';
const ASSIGNABLE: Role[] = ['admin', 'placement_officer', 'faculty', 'evaluator', 'invigilator', 'student'];

export default function People() {
  const { orgId } = useParams();
  const { can } = useOrg(orgId);
  const canManage = can('members.manage');
  const joinReqs = useQuery({
    queryKey: ['join-requests', orgId, 'pending'],
    queryFn: () => api<{ pendingCount: number; requests: CollegeJoinRequest[] }>(`/orgs/${orgId}/join-requests?status=pending`),
    enabled: Boolean(orgId) && canManage,
  });
  const pendingJoinCount = joinReqs.data?.pendingCount ?? 0;
  return (
    <>
      <PageHeader
        title="People"
        description="Search college staff and students, preview CSV/Excel rosters with validation, approve college email join requests with batch & courses, and configure academic profiles."
        docsSection="lifecycle"
      />
      <Tabs defaultValue="members">
        <TabsList>
          <TabsTrigger value="members">Members</TabsTrigger>
          {canManage && <TabsTrigger value="upload">Upload roster</TabsTrigger>}
          {canManage && (
            <TabsTrigger value="pending" className="gap-1.5">
              <span>Waiting to join</span>
              {pendingJoinCount > 0 && (
                <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-primary px-1.5 py-0.5 text-[11px] font-semibold leading-none text-primary-foreground tabular">
                  {pendingJoinCount}
                </span>
              )}
            </TabsTrigger>
          )}
          {canManage && <TabsTrigger value="roles">Roles</TabsTrigger>}
        </TabsList>
        <TabsContent value="members" className="mt-4"><Members orgId={orgId!} canManage={canManage} /></TabsContent>
        {canManage && <TabsContent value="upload" className="mt-4"><RosterUpload orgId={orgId!} /></TabsContent>}
        {canManage && <TabsContent value="pending" className="mt-4"><Pending orgId={orgId!} /></TabsContent>}
        {canManage && <TabsContent value="roles" className="mt-4"><Roles orgId={orgId!} /></TabsContent>}
      </Tabs>
    </>
  );
}

function Members({ orgId, canManage }: { orgId: string; canManage: boolean }) {
  const { session } = useCampus();
  const qc = useQueryClient();
  const [q, setQ] = useState('');
  const [role, setRole] = useState<'all' | Role>('all');
  const members = useQuery({ queryKey: ['members', orgId], queryFn: () => api<Member[]>(`/orgs/${orgId}/members`) });
  const departments = useQuery({ queryKey: ['departments', orgId], queryFn: () => api<Department[]>(`/orgs/${orgId}/departments`) });
  const [editing, setEditing] = useState<Member | null>(null);
  const roles = useQuery({ queryKey: ['roles', orgId], queryFn: () => api<CustomRole[]>(`/orgs/${orgId}/roles`), enabled: canManage });
  const batches = useQuery({ queryKey: ['batches', orgId], queryFn: () => api<Batch[]>(`/orgs/${orgId}/batches`), enabled: canManage });
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const bulk = useMutation({
    mutationFn: (body: Record<string, unknown>) => post<{ changed: number; skipped: number }>(`/orgs/${orgId}/members/bulk`, { ...body, userIds: [...picked] }),
    onSuccess: (r) => {
      toast.success(`${r.changed} updated${r.skipped ? ` · ${r.skipped} skipped (you, the owner, or not applicable)` : ''}`);
      setPicked(new Set()); qc.invalidateQueries({ queryKey: ['members', orgId] }); qc.invalidateQueries({ queryKey: ['batches', orgId] });
    },
    onError: (e) => toast.error(e.message),
  });

  const update = useMutation({
    mutationFn: ({ userId, body }: { userId: string; body: Partial<Pick<Member, 'role' | 'status'>> | Record<string, unknown> }) =>
      patch(`/orgs/${orgId}/members/${userId}`, body),
    onSuccess: () => { toast.success('Saved'); qc.invalidateQueries({ queryKey: ['members', orgId] }); },
    onError: (e) => toast.error(e.message),
  });

  const filtered = useMemo(() => (members.data ?? []).filter((m) =>
    (role === 'all' || m.role === role) &&
    (!q || [m.fullName, m.email, m.rollNumber].some((v) => v?.toLowerCase().includes(q.toLowerCase())))
  ), [members.data, q, role]);

  if (members.error && !members.data) return <ErrorNote error={members.error} onRetry={() => void members.refetch()} retrying={members.isFetching} />;
  if (members.isLoading || !members.data) return <Loading />;
  if (members.data.length === 0) return <EmptyState title="Nobody here yet">Upload a roster to add students and staff.</EmptyState>;
  const showRecord = (members.data ?? []).some((m) => m.record);
  const fmt = (r?: AcademicRecord) => r && [r.cgpa !== null && `CGPA ${r.cgpa}`, r.backlogs !== null && `${r.backlogs} backlog${r.backlogs === 1 ? '' : 's'}`]
    .filter(Boolean).join(' · ');

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-56 flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input className="pl-8" placeholder="Search name, email or roll number" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search members" />
        </div>
        <select aria-label="Filter by role" value={role} onChange={(e) => setRole(e.target.value as Role | 'all')} className="rounded-md border bg-card px-3 text-sm">
          <option value="all">All roles</option>
          {(['owner', ...ASSIGNABLE] as Role[]).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
        </select>
      </div>
      <p className="text-xs text-muted-foreground">{filtered.length} of {members.data!.length} people</p>
      {(departments.error || roles.error || batches.error) && (
        <ErrorNote
          error={departments.error ?? roles.error ?? batches.error}
          retrying={departments.isFetching || roles.isFetching || batches.isFetching}
          onRetry={() => {
            if (departments.error) void departments.refetch();
            if (roles.error) void roles.refetch();
            if (batches.error) void batches.refetch();
          }}
        />
      )}
      {canManage && picked.size > 0 && (
        <div className="sticky top-2 z-10 flex flex-wrap items-center gap-2 rounded-lg border bg-card p-3 text-sm shadow-sm" role="toolbar" aria-label="Bulk actions">
          <span className="font-medium">{picked.size} selected</span>
          <Button size="sm" variant="outline" disabled={bulk.isPending} onClick={() => bulk.mutate({ action: 'suspend' })}>Suspend</Button>
          <Button size="sm" variant="outline" disabled={bulk.isPending} onClick={() => bulk.mutate({ action: 'activate' })}>Restore</Button>
          <select aria-label="Set role" value="" disabled={bulk.isPending} className="rounded-md border bg-card px-2 py-1"
            onChange={(e) => e.target.value && bulk.mutate({ action: 'role', role: e.target.value })}>
            <option value="">Set role…</option>
            {ASSIGNABLE.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
          </select>
          {(roles.data ?? []).length > 0 && [...picked].some((id) => members.data?.find((m) => m.userId === id)?.role !== 'student') && (
            <select aria-label="Set custom role" value="" disabled={bulk.isPending} className="rounded-md border bg-card px-2 py-1"
              onChange={(e) => e.target.value && bulk.mutate({ action: 'customRole', customRoleId: e.target.value === 'none' ? null : e.target.value })}>
              <option value="">Custom role…</option>
              <option value="none">None (base role)</option>
              {roles.data!.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
          )}
          {(batches.data ?? []).length > 0 && (
            <>
              <select aria-label="Add to batch" value="" disabled={bulk.isPending} className="rounded-md border bg-card px-2 py-1"
                onChange={(e) => e.target.value && bulk.mutate({ action: 'addToBatch', batchId: e.target.value })}>
                <option value="">Add to batch…</option>
                {batches.data!.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
              <select aria-label="Remove from batch" value="" disabled={bulk.isPending} className="rounded-md border bg-card px-2 py-1"
                onChange={(e) => e.target.value && bulk.mutate({ action: 'removeFromBatch', batchId: e.target.value })}>
                <option value="">Remove from batch…</option>
                {batches.data!.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </>
          )}
          <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setPicked(new Set())}>Clear</Button>
        </div>
      )}
      <div className="overflow-x-auto rounded-lg border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              {canManage && (
                <TableHead className="w-8">
                  <input type="checkbox" aria-label="Select everyone shown" checked={filtered.length > 0 && filtered.every((m) => picked.has(m.userId))}
                    onChange={(e) => setPicked(e.target.checked ? new Set(filtered.map((m) => m.userId)) : new Set())} />
                </TableHead>
              )}
              <TableHead>Name</TableHead><TableHead>Roll no.</TableHead><TableHead>Department</TableHead>
              <TableHead>Batches</TableHead>{showRecord && <TableHead>Academic record</TableHead>}<TableHead>Role</TableHead><TableHead>Status</TableHead>
              {canManage && <TableHead className="w-20"><span className="sr-only">Actions</span></TableHead>}
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.map((m) => {
              const isMe = m.email === session?.email;
              const editable = canManage && !isMe && m.role !== 'owner';
              const profileEditable = canManage && m.role !== 'owner';
              return (
                <TableRow key={m.userId}>
                  {canManage && (
                    <TableCell>
                      <input type="checkbox" aria-label={`Select ${m.fullName ?? m.email}`} checked={picked.has(m.userId)}
                        onChange={() => setPicked((p) => { const n = new Set(p); if (n.has(m.userId)) n.delete(m.userId); else n.add(m.userId); return n; })} />
                    </TableCell>
                  )}
                  <TableCell><p className="font-medium">{m.fullName ?? '—'}</p><p className="text-xs text-muted-foreground">{m.email}</p></TableCell>
                  <TableCell className="tabular">{m.rollNumber ?? '—'}</TableCell>
                  <TableCell>{m.department ?? '—'}</TableCell>
                  <TableCell className="max-w-48 truncate">{m.batches.join(', ') || '—'}</TableCell>
                  {showRecord && (
                    <TableCell className="whitespace-nowrap">
                      {m.record ? (
                        <button className="text-left hover:underline" onClick={() => canManage && setEditing(m)} disabled={!canManage}
                          aria-label={`Academic record of ${m.fullName ?? m.email}`}>
                          {fmt(m.record) || <span className="text-muted-foreground">{canManage ? 'Add' : '—'}</span>}
                        </button>
                      ) : '—'}
                    </TableCell>
                  )}
                  <TableCell>
                    {editable ? (
                      <select aria-label={`Role for ${m.email}`} value={m.role} className="rounded-md border bg-card px-2 py-1 text-sm"
                        onChange={(e) => update.mutate({ userId: m.userId, body: { role: e.target.value as Role } })}>
                        {ASSIGNABLE.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                      </select>
                    ) : ROLE_LABEL[m.role]}
                    {editable && m.role !== 'student' && (roles.data ?? []).length > 0 ? (
                      <select aria-label={`Custom role for ${m.email}`} value={m.customRoleId ?? ''} className="ml-2 rounded-md border bg-card px-2 py-1 text-sm"
                        onChange={(e) => update.mutate({ userId: m.userId, body: { customRoleId: e.target.value || null } })}>
                        <option value="">No custom role</option>
                        {roles.data!.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                      </select>
                    ) : m.customRoleName ? <span className="ml-2 text-xs text-muted-foreground">as {m.customRoleName}</span> : null}
                  </TableCell>
                  <TableCell>
                    {editable ? (
                      <Button size="sm" variant="ghost" onClick={() => update.mutate({ userId: m.userId, body: { status: m.status === 'active' ? 'suspended' : 'active' } })}>
                        {m.status === 'active' ? <Badge variant="secondary">Active</Badge> : <Badge variant="destructive">Suspended</Badge>}
                      </Button>
                    ) : <Badge variant={m.status === 'active' ? 'secondary' : 'destructive'}>{m.status === 'active' ? 'Active' : 'Suspended'}</Badge>}
                  </TableCell>
                  {canManage && (
                    <TableCell className="text-right">
                      {profileEditable && (
                        <Button size="sm" variant="outline" onClick={() => setEditing(m)} aria-label={`Edit ${m.fullName ?? m.email}`}>
                          Edit
                        </Button>
                      )}
                    </TableCell>
                  )}
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
      {canManage && <p className="text-xs text-muted-foreground">Click a status to suspend or restore someone. Suspended people lose access immediately.</p>}
      {editing && (
        <EditMemberDialog member={editing} departments={departments.data ?? []} onClose={() => setEditing(null)}
          onSave={(body) => update.mutate({ userId: editing.userId, body }, { onSuccess: () => setEditing(null) })} saving={update.isPending} />
      )}
    </div>
  );
}

function RosterUpload({ orgId }: { orgId: string }) {
  const qc = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [csv, setCsv] = useState('');
  const [fileName, setFileName] = useState('');
  const [preview, setPreview] = useState<RosterPreview | null>(null);

  const check = useMutation({
    mutationFn: (text: string) => post<RosterPreview>(`/orgs/${orgId}/roster/preview`, { csv: text }),
    onSuccess: setPreview,
    onError: (e) => toast.error(e.message),
  });
  const importIt = useMutation({
    mutationFn: () => post<{ imported: number; skippedAlreadyJoined: number }>(`/orgs/${orgId}/roster/import`, { csv }),
    onSuccess: (r) => {
      toast.success(`${r.imported} people added. They join automatically when they sign in with that email.`);
      setCsv(''); setFileName(''); setPreview(null);
      qc.invalidateQueries({ queryKey: ['roster', orgId] });
    },
    onError: (e) => {
      if (e instanceof ApiError && Array.isArray(e.details)) setPreview((p) => p && { ...p, errors: e.details as RosterIssue[] });
      toast.error(e.message);
    },
  });

  async function onFile(file: File | undefined) {
    if (!file) return;
    if (file.size > 2_000_000) { toast.error('That file is over 2 MB. Split it into smaller files.'); return; }
    let text: string;
    try { text = await readSpreadsheet(file); } catch (e) { toast.error((e as Error).message); return; }
    setCsv(text); setFileName(file.name); check.mutate(text);
  }

  function downloadTemplate() {
    const url = URL.createObjectURL(new Blob([TEMPLATE], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url; a.download = 'roster-template.csv'; a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-4">
      <div className="rounded-lg border bg-card p-5">
        <h2 className="font-semibold">Upload Excel or CSV</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          One person per row. Only <span className="font-medium text-foreground">Email</span> is required; Name, Roll No, Department (code or name),
          Batch and Role are optional. People join when they sign in with a <em>verified</em> email.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <input ref={fileRef} type="file" accept={SPREADSHEET_ACCEPT} className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
          <Button onClick={() => fileRef.current?.click()} disabled={check.isPending}><FileUp className="mr-2 h-4 w-4" /> Choose .xlsx or .csv</Button>
          <Button variant="outline" onClick={downloadTemplate}><Download className="mr-2 h-4 w-4" /> Template</Button>
          {fileName && <span className="self-center text-sm text-muted-foreground">{fileName}</span>}
        </div>
      </div>

      {check.isPending && <Loading label="Checking the file…" />}
      {preview && (
        <div className="rounded-lg border bg-card p-5">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <Badge variant="secondary">{preview.summary.valid} ready</Badge>
            <Badge variant="outline">{preview.summary.new} new</Badge>
            {preview.summary.alreadyRegistered > 0 && <Badge variant="outline">{preview.summary.alreadyRegistered} already registered (updated)</Badge>}
            {preview.errors.length > 0 && <Badge variant="destructive">{preview.errors.length} {preview.errors.length === 1 ? 'problem' : 'problems'}</Badge>}
          </div>

          {preview.errors.length > 0 ? (
            <div className="mt-4">
              <p className="text-sm font-medium">Fix these lines in your file, then choose it again. Nothing has been imported.</p>
              <ul className="mt-2 max-h-64 overflow-y-auto rounded-md border text-sm">
                {preview.errors.map((e, i) => (
                  <li key={i} className="flex gap-3 border-b px-3 py-2 last:border-0"><span className="w-16 shrink-0 tabular text-muted-foreground">Line {e.line}</span>{e.message}</li>
                ))}
              </ul>
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              <div className="max-h-80 overflow-auto rounded-md border">
                <Table>
                  <TableHeader><TableRow><TableHead>Email</TableHead><TableHead>Name</TableHead><TableHead>Roll no.</TableHead><TableHead>Department</TableHead><TableHead>Batch</TableHead><TableHead>CGPA</TableHead><TableHead>Role</TableHead></TableRow></TableHeader>
                  <TableBody>
                    {preview.rows.map((r) => (
                      <TableRow key={r.line}>
                        <TableCell>{r.email}</TableCell><TableCell>{r.fullName ?? '—'}</TableCell><TableCell className="tabular">{r.rollNumber ?? '—'}</TableCell>
                        <TableCell>{r.department ?? '—'}</TableCell><TableCell>{r.batch ? `${r.batch}${r.section ? ` · ${r.section}` : ""}` : "—"}</TableCell><TableCell className="tabular">{r.cgpa ?? "—"}{r.backlogs ? ` (${r.backlogs} backlog${r.backlogs === 1 ? "" : "s"})` : ""}</TableCell><TableCell>{ROLE_LABEL[r.role]}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              {preview.summary.valid > preview.rows.length && <p className="text-xs text-muted-foreground">Showing the first {preview.rows.length} of {preview.summary.valid}.</p>}
              <Button onClick={() => importIt.mutate()} disabled={importIt.isPending || preview.summary.valid === 0}>
                Import {preview.summary.valid} {preview.summary.valid === 1 ? 'person' : 'people'}
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

const JOIN_ASSIGNABLE_ROLES: Role[] = ['student', 'faculty', 'evaluator', 'invigilator', 'placement_officer'];

function Pending({ orgId }: { orgId: string }) {
  const qc = useQueryClient();
  const [reqFilter, setReqFilter] = useState<'pending' | 'all'>('pending');
  const [approving, setApproving] = useState<CollegeJoinRequest | null>(null);
  const [denying, setDenying] = useState<CollegeJoinRequest | null>(null);

  const roster = useQuery({ queryKey: ['roster', orgId], queryFn: () => api<RosterEntry[]>(`/orgs/${orgId}/roster`) });
  const joinReqs = useQuery({
    queryKey: ['join-requests', orgId, reqFilter],
    queryFn: () => api<{ pendingCount: number; requests: CollegeJoinRequest[] }>(`/orgs/${orgId}/join-requests?status=${reqFilter}`),
  });
  const options = useQuery({
    queryKey: ['join-request-options', orgId],
    queryFn: () => api<JoinRequestOptions>(`/orgs/${orgId}/join-requests/options`),
  });

  const approve = useMutation({
    mutationFn: ({ id, body }: {
      id: string;
      body: {
        role: Role;
        rollNumber: string | null;
        departmentId: string | null;
        batchId: string | null;
        sectionId: string | null;
        courseIds: string[];
        decisionNote: string | null;
      };
    }) => post<{ ok: boolean }>(`/orgs/${orgId}/join-requests/${id}/approve`, body),
    onSuccess: () => {
      toast.success('Student approved and added to college');
      setApproving(null);
      qc.invalidateQueries({ queryKey: ['join-requests', orgId] });
      qc.invalidateQueries({ queryKey: ['members', orgId] });
      qc.invalidateQueries({ queryKey: ['batches', orgId] });
      qc.invalidateQueries({ queryKey: ['roster', orgId] });
      qc.invalidateQueries({ queryKey: ['course-assignments', orgId] });
    },
    onError: (e) => toast.error(e.message),
  });

  const deny = useMutation({
    mutationFn: ({ id, decisionNote }: { id: string; decisionNote: string | null }) =>
      post<{ ok: boolean }>(`/orgs/${orgId}/join-requests/${id}/deny`, { decisionNote }),
    onSuccess: () => {
      toast.success('Join request declined');
      setDenying(null);
      qc.invalidateQueries({ queryKey: ['join-requests', orgId] });
    },
    onError: (e) => toast.error(e.message),
  });

  if (joinReqs.error && !joinReqs.data) return <ErrorNote error={joinReqs.error} onRetry={() => void joinReqs.refetch()} retrying={joinReqs.isFetching} />;
  if (roster.error && !roster.data) return <ErrorNote error={roster.error} onRetry={() => void roster.refetch()} retrying={roster.isFetching} />;
  if (joinReqs.isLoading || roster.isLoading) return <Loading />;

  const requests = joinReqs.data?.requests ?? [];
  const pendingCount = joinReqs.data?.pendingCount ?? 0;
  const pendingRoster = (roster.data ?? []).filter((r) => r.status === 'pending');

  return (
    <div className="space-y-8">
      <section className="space-y-3" aria-labelledby="jr-heading">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 id="jr-heading" className="text-base font-semibold">Student college-email requests</h2>
            <p className="text-sm text-muted-foreground">
              Students who entered their college email under Forge Web &rarr; Settings &rarr; College access wait here for you to approve, place in a batch, and assign courses.
            </p>
          </div>
          <div className="inline-flex rounded-md border bg-card p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setReqFilter('pending')}
              className={`min-h-8 rounded px-3 font-medium transition-colors ${reqFilter === 'pending' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'}`}
            >
              Pending ({pendingCount})
            </button>
            <button
              type="button"
              onClick={() => setReqFilter('all')}
              className={`min-h-8 rounded px-3 font-medium transition-colors ${reqFilter === 'all' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'}`}
            >
              History
            </button>
          </div>
        </div>

        {requests.length === 0 ? (
          <EmptyState title={reqFilter === 'pending' ? 'No pending join requests' : 'No join requests yet'}>
            When students send a request using one of your registered email domains in Settings &rarr; College access, it will appear here.
          </EmptyState>
        ) : (
          <div className="overflow-x-auto rounded-lg border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Student</TableHead>
                  <TableHead>College email</TableHead>
                  <TableHead>Roll no.</TableHead>
                  <TableHead>Note / assignment</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {requests.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell>
                      <p className="font-medium">{r.fullName ?? '—'}</p>
                      <p className="text-xs text-muted-foreground">{r.accountEmail ?? '—'}</p>
                    </TableCell>
                    <TableCell className="font-mono text-xs">{r.collegeEmail}</TableCell>
                    <TableCell className="tabular">{r.rollNumber ?? '—'}</TableCell>
                    <TableCell className="max-w-xs text-xs">
                      {r.status === 'approved' ? (
                        <div className="space-y-0.5">
                          <p className="font-medium text-foreground">
                            {ROLE_LABEL[r.assignedRole]}
                            {r.assignedDepartmentName ? ` · ${r.assignedDepartmentName}` : ''}
                            {r.assignedBatchName ? ` · ${r.assignedBatchName}` : ''}
                            {r.assignedSectionName ? ` (${r.assignedSectionName})` : ''}
                          </p>
                          {r.assignedCourses.length > 0 && (
                            <p className="text-muted-foreground">Courses: {r.assignedCourses.map((c) => c.title).join(', ')}</p>
                          )}
                          {r.decisionNote && <p className="text-muted-foreground">{r.decisionNote}</p>}
                        </div>
                      ) : r.status === 'denied' ? (
                        <p className="text-muted-foreground">{r.decisionNote ?? 'Declined without note.'}</p>
                      ) : (
                        <p className="text-muted-foreground">{r.note ?? '—'}</p>
                      )}
                    </TableCell>
                    <TableCell>
                      <Badge variant={r.status === 'approved' ? 'secondary' : r.status === 'denied' ? 'destructive' : 'outline'}>
                        {r.status === 'pending' ? 'Waiting' : r.status.charAt(0).toUpperCase() + r.status.slice(1)}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      {r.status === 'pending' ? (
                        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                          <Button size="sm" onClick={() => setApproving(r)} className="gap-1">
                            <UserPlus className="h-3.5 w-3.5" /> Approve
                          </Button>
                          <Button size="sm" variant="outline" onClick={() => setDenying(r)}>
                            <X className="h-3.5 w-3.5" /> Deny
                          </Button>
                        </div>
                      ) : (
                        <span className="text-xs text-muted-foreground">
                          {r.reviewedAt ? new Date(r.reviewedAt).toLocaleDateString() : '—'}
                        </span>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </section>

      <section className="space-y-2" aria-labelledby="roster-pending-h">
        <h2 id="roster-pending-h" className="text-base font-semibold">Roster invitations awaiting signup</h2>
        {pendingRoster.length === 0 ? (
          <EmptyState title="Everyone on your uploaded roster has joined" />
        ) : (
          <>
            <p className="text-sm text-muted-foreground">{pendingRoster.length} people have been pre-added by CSV/Excel and haven't signed in yet. Ask them to sign up at Forge with their matching email and verify it.</p>
            <div className="overflow-x-auto rounded-lg border bg-card">
              <Table>
                <TableHeader><TableRow><TableHead>Email</TableHead><TableHead>Name</TableHead><TableHead>Roll no.</TableHead><TableHead>Batch</TableHead><TableHead>Role</TableHead></TableRow></TableHeader>
                <TableBody>
                  {pendingRoster.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell>{r.email}</TableCell><TableCell>{r.fullName ?? '—'}</TableCell><TableCell className="tabular">{r.rollNumber ?? '—'}</TableCell>
                      <TableCell>{r.batch ?? '—'}</TableCell><TableCell>{ROLE_LABEL[r.role]}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </>
        )}
      </section>

      {approving && (
        <ApproveJoinRequestDialog
          request={approving}
          options={options.data ?? { departments: [], batches: [], courses: [] }}
          saving={approve.isPending}
          onClose={() => setApproving(null)}
          onSubmit={(body) => approve.mutate({ id: approving.id, body })}
        />
      )}

      {denying && (
        <DenyJoinRequestDialog
          request={denying}
          saving={deny.isPending}
          onClose={() => setDenying(null)}
          onConfirm={(decisionNote) => deny.mutate({ id: denying.id, decisionNote })}
        />
      )}
    </div>
  );
}

function ApproveJoinRequestDialog({ request, options, saving, onClose, onSubmit }: {
  request: CollegeJoinRequest;
  options: JoinRequestOptions;
  saving: boolean;
  onClose: () => void;
  onSubmit: (body: {
    role: Role;
    rollNumber: string | null;
    departmentId: string | null;
    batchId: string | null;
    sectionId: string | null;
    courseIds: string[];
    decisionNote: string | null;
  }) => void;
}) {
  const [role, setRole] = useState<Role>('student');
  const [rollNumber, setRollNumber] = useState(request.rollNumber ?? '');
  const [departmentId, setDepartmentId] = useState('');
  const [batchId, setBatchId] = useState('');
  const [sectionId, setSectionId] = useState('');
  const [selectedCourses, setSelectedCourses] = useState<string[]>([]);
  const [courseSearch, setCourseSearch] = useState('');
  const [decisionNote, setDecisionNote] = useState('');

  const selectedBatch = options.batches.find((b) => b.id === batchId) ?? null;
  const visibleCourses = options.courses.filter((c) =>
    !courseSearch.trim() || c.title.toLowerCase().includes(courseSearch.trim().toLowerCase())
  );

  return (
    <Dialog open onOpenChange={(o) => { if (!o && !saving) onClose(); }}>
      <DialogContent className="max-h-[90vh] max-w-xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Approve &amp; assign · {request.fullName ?? request.collegeEmail}</DialogTitle>
        </DialogHeader>
        <p className="text-xs text-muted-foreground">
          College email: <span className="font-mono text-foreground">{request.collegeEmail}</span>
          {request.accountEmail && request.accountEmail !== request.collegeEmail ? ` · Forge account: ${request.accountEmail}` : ''}
        </p>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (selectedCourses.length > 0 && !batchId) {
              toast.error('Select a batch before assigning courses.');
              return;
            }
            onSubmit({
              role,
              rollNumber: role === 'student' ? (rollNumber.trim() || null) : null,
              departmentId: departmentId || null,
              batchId: role === 'student' ? (batchId || null) : null,
              sectionId: role === 'student' && batchId ? (sectionId || null) : null,
              courseIds: role === 'student' && batchId ? selectedCourses : [],
              decisionNote: decisionNote.trim() || null,
            });
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Role" htmlFor="jr-role">
              <select
                id="jr-role"
                value={role}
                onChange={(e) => {
                  const next = e.target.value as Role;
                  setRole(next);
                  if (next !== 'student') {
                    setBatchId('');
                    setSectionId('');
                    setSelectedCourses([]);
                  }
                }}
                className="w-full rounded-md border bg-card px-3 py-2 text-sm"
              >
                {JOIN_ASSIGNABLE_ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
              </select>
            </Field>
            {role === 'student' && (
              <Field label="Roll number (optional)" htmlFor="jr-roll">
                <Input id="jr-roll" maxLength={40} value={rollNumber} onChange={(e) => setRollNumber(e.target.value)} placeholder="e.g. 23CS042" />
              </Field>
            )}
          </div>

          <Field label="Department / branch (optional)" htmlFor="jr-dept">
            <select
              id="jr-dept"
              value={departmentId}
              onChange={(e) => setDepartmentId(e.target.value)}
              className="w-full rounded-md border bg-card px-3 py-2 text-sm"
            >
              <option value="">None</option>
              {options.departments.map((d) => <option key={d.id} value={d.id}>{d.name} ({d.code})</option>)}
            </select>
          </Field>

          {role === 'student' && (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Batch (optional)" htmlFor="jr-batch">
                  <select
                    id="jr-batch"
                    value={batchId}
                    onChange={(e) => {
                      const nextBatch = e.target.value;
                      setBatchId(nextBatch);
                      setSectionId('');
                      if (!nextBatch) setSelectedCourses([]);
                    }}
                    className="w-full rounded-md border bg-card px-3 py-2 text-sm"
                  >
                    <option value="">No batch yet</option>
                    {options.batches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                  </select>
                </Field>
                <Field label="Section (optional)" htmlFor="jr-section">
                  <select
                    id="jr-section"
                    value={sectionId}
                    disabled={!selectedBatch || selectedBatch.sections.length === 0}
                    onChange={(e) => setSectionId(e.target.value)}
                    className="w-full rounded-md border bg-card px-3 py-2 text-sm disabled:opacity-50"
                  >
                    <option value="">{selectedBatch ? 'Whole batch' : 'Select a batch first'}</option>
                    {(selectedBatch?.sections ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                </Field>
              </div>

              <div className="space-y-2 rounded-lg border p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-medium">Assign courses ({selectedCourses.length} selected)</span>
                  <Input
                    value={courseSearch}
                    onChange={(e) => setCourseSearch(e.target.value)}
                    placeholder="Filter courses…"
                    aria-label="Filter courses"
                    className="h-8 w-44 text-xs"
                  />
                </div>
                {!batchId && (
                  <p className="text-xs text-muted-foreground">Choose a batch above to enroll this student in batch courses immediately.</p>
                )}
                {visibleCourses.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No published courses match your filter.</p>
                ) : (
                  <div className="max-h-44 space-y-1.5 overflow-y-auto pr-1">
                    {visibleCourses.map((c) => {
                      const checked = selectedCourses.includes(c.id);
                      return (
                        <label
                          key={c.id}
                          className={`flex cursor-pointer items-center justify-between gap-2 rounded-md border px-2.5 py-2 text-xs ${!batchId ? 'opacity-60' : 'hover:bg-accent/50'}`}
                        >
                          <span className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              disabled={!batchId}
                              checked={checked}
                              onChange={(e) => setSelectedCourses((prev) => (
                                e.target.checked ? [...prev, c.id] : prev.filter((x) => x !== c.id)
                              ))}
                            />
                            <span className="font-medium text-foreground">{c.title}</span>
                          </span>
                          <span className="shrink-0 text-muted-foreground">{c.chapters} ch · {c.owner}</span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}

          <Field label="Note for student (optional)" htmlFor="jr-note">
            <Input id="jr-note" maxLength={500} value={decisionNote} onChange={(e) => setDecisionNote(e.target.value)} placeholder="Welcome to CSE 2027 Batch A" />
          </Field>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
            <Button type="submit" disabled={saving} className="gap-1.5">
              <Check className="h-4 w-4" /> Approve &amp; add
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function DenyJoinRequestDialog({ request, saving, onClose, onConfirm }: {
  request: CollegeJoinRequest;
  saving: boolean;
  onClose: () => void;
  onConfirm: (decisionNote: string | null) => void;
}) {
  const [reason, setReason] = useState('');
  return (
    <Dialog open onOpenChange={(o) => { if (!o && !saving) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Decline request from {request.fullName ?? request.collegeEmail}?</DialogTitle>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            onConfirm(reason.trim() || null);
          }}
        >
          <Field label="Reason shown to the student (optional)" htmlFor="jr-deny-reason">
            <Input
              id="jr-deny-reason"
              maxLength={500}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Please attach your department-issued email / roll number."
            />
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
            <Button type="submit" variant="destructive" disabled={saving}>Decline request</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Edit member profile: department for all members, roll number for students, and academic record when permitted. */
function EditMemberDialog({ member, departments, onClose, onSave, saving }: {
  member: Member; departments: Department[]; onClose: () => void; saving: boolean;
  onSave: (body: { rollNumber?: string | null; departmentId: string | null; record?: AcademicRecord }) => void;
}) {
  const isStudent = member.role === 'student';
  const r = member.record;
  const [rollNumber, setRollNumber] = useState(member.rollNumber ?? '');
  const [cgpa, setCgpa] = useState(r?.cgpa?.toString() ?? '');
  const [backlogs, setBacklogs] = useState(r?.backlogs?.toString() ?? '');
  const [tenth, setTenth] = useState(r?.tenthPercent?.toString() ?? '');
  const [twelfth, setTwelfth] = useState(r?.twelfthPercent?.toString() ?? '');
  const [departmentId, setDepartmentId] = useState(member.departmentId ?? '');
  const n = (v: string) => (v.trim() === '' ? null : Number(v));

  return (
    <Dialog open onOpenChange={(o) => { if (!o && !saving) onClose(); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Edit {isStudent ? 'student' : 'member'} · {member.fullName ?? member.email}</DialogTitle>
        </DialogHeader>
        <form className="space-y-4" onSubmit={(e) => {
          e.preventDefault();
          const body: { rollNumber?: string | null; departmentId: string | null; record?: AcademicRecord } = {
            departmentId: departmentId || null,
          };
          if (isStudent) {
            body.rollNumber = rollNumber.trim() || null;
          }
          if (isStudent && r) {
            body.record = { cgpa: n(cgpa), backlogs: n(backlogs), tenthPercent: n(tenth), twelfthPercent: n(twelfth) };
          }
          onSave(body);
        }}>
          {isStudent && (
            <Field label="Roll number" htmlFor="r-roll" hint="Up to 40 characters, e.g. 21CS001.">
              <Input id="r-roll" maxLength={40} value={rollNumber} onChange={(e) => setRollNumber(e.target.value)} placeholder="21CS001" />
            </Field>
          )}
          <Field label="Department or branch" htmlFor="r-dept">
            <select id="r-dept" value={departmentId} onChange={(e) => setDepartmentId(e.target.value)} className="w-full rounded-md border bg-card px-3 py-2 text-sm">
              <option value="">None</option>
              {departments.map((d) => <option key={d.id} value={d.id}>{d.name} ({d.code})</option>)}
            </select>
          </Field>
          {isStudent && r && (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="CGPA (out of 10)" htmlFor="r-cgpa"><Input id="r-cgpa" type="number" step="0.01" min={0} max={10} value={cgpa} onChange={(e) => setCgpa(e.target.value)} /></Field>
              <Field label="Active backlogs" htmlFor="r-back"><Input id="r-back" type="number" min={0} max={100} value={backlogs} onChange={(e) => setBacklogs(e.target.value)} /></Field>
              <Field label="10th %" htmlFor="r-10"><Input id="r-10" type="number" step="0.01" min={0} max={100} value={tenth} onChange={(e) => setTenth(e.target.value)} /></Field>
              <Field label="12th / diploma %" htmlFor="r-12"><Input id="r-12" type="number" step="0.01" min={0} max={100} value={twelfth} onChange={(e) => setTwelfth(e.target.value)} /></Field>
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
            <Button type="submit" disabled={saving}>Save</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const PERMISSION_INFO: Array<{ id: Permission; label: string; hint: string }> = [
  { id: 'content.create', label: 'Write tests and questions', hint: 'Create and edit the college\'s tests, questions and coding problems.' },
  { id: 'assessments.create', label: 'Assign tests and courses', hint: 'Give tests and courses to batches, set times and rules.' },
  { id: 'assessments.grade', label: 'Mark answers', hint: 'Mark written answers and give feedback.' },
  { id: 'assessments.invigilate', label: 'Invigilate', hint: 'Watch live tests, give extra time, end attempts, review incidents.' },
  { id: 'reports.view', label: 'See results and insights', hint: 'Results, analysis, students at risk.' },
  { id: 'reports.export', label: 'Export reports', hint: 'Download results, placement and progress CSVs.' },
  { id: 'records.view', label: 'See academic records', hint: 'CGPA, backlogs and school marks.' },
  { id: 'placements.manage', label: 'Run placement drives', hint: 'Create drives, shortlist and select students.' },
  { id: 'community.moderate', label: 'Moderate the community', hint: 'Handle reports; hide and pin students\' doubts and replies.' },
  { id: 'members.view', label: 'See people and batches', hint: 'The member list and who is in which batch.' },
  { id: 'batches.manage', label: 'Manage batches', hint: 'Create batches, sections and units; move students.' },
  { id: 'members.manage', label: 'Manage people', hint: 'Upload rosters, change roles, suspend people, define roles.' },
];
const PRESETS: Array<{ name: string; description: string; permissions: Permission[] }> = [
  { name: 'Question setter', description: 'Writes questions; cannot see results or students.', permissions: ['content.create'] },
  { name: 'Lab assistant', description: 'Runs lab tests and watches them live.', permissions: ['assessments.invigilate', 'members.view'] },
  { name: 'Grader', description: 'Marks written answers and sees results.', permissions: ['assessments.grade', 'reports.view'] },
  { name: 'Head of department', description: 'Results, insights and exports for their department.', permissions: ['reports.view', 'reports.export', 'records.view', 'members.view'] },
  { name: 'Placement coordinator', description: 'Runs company drives and exports applicants.', permissions: ['placements.manage', 'reports.view', 'reports.export', 'records.view'] },
];

/** Roles your college defines on top of the built-in ones. */
function Roles({ orgId }: { orgId: string }) {
  const qc = useQueryClient();
  const key = ['roles', orgId];
  const roles = useQuery({ queryKey: key, queryFn: () => api<CustomRole[]>(`/orgs/${orgId}/roles`) });
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [perms, setPerms] = useState<Permission[]>([]);
  const [removingRole, setRemovingRole] = useState<CustomRole | null>(null);
  const create = useMutation({
    mutationFn: () => post(`/orgs/${orgId}/roles`, { name, description: description || null, permissions: perms }),
    onSuccess: () => { toast.success(`Role "${name}" created`); setName(''); setDescription(''); setPerms([]); qc.invalidateQueries({ queryKey: key }); },
    onError: (e) => toast.error(e.message),
  });
  const remove = useMutation({
    mutationFn: (id: string) => del(`/orgs/${orgId}/roles/${id}`),
    onSuccess: () => { toast.success('Role removed. Its members are back on their base role.'); setRemovingRole(null); qc.invalidateQueries({ queryKey: key }); qc.invalidateQueries({ queryKey: ['members', orgId] }); },
    onError: (e) => toast.error(e.message),
  });
  const label = (p: Permission) => PERMISSION_INFO.find((x) => x.id === p)?.label ?? p;
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <section>
        <h2 className="font-semibold">Your roles</h2>
        <p className="mb-3 text-sm text-muted-foreground">Give a staff member a custom role to replace their built-in role's permissions with exactly these.</p>
        {roles.error && !roles.data ? (
          <ErrorNote error={roles.error} onRetry={() => void roles.refetch()} retrying={roles.isFetching} />
        ) : roles.isLoading ? <Loading /> : (roles.data ?? []).length === 0 ? (
          <EmptyState title="No custom roles yet">Start from a preset on the right.</EmptyState>
        ) : (
          <ul className="space-y-2">
            {roles.data!.map((r) => (
              <li key={r.id} className="rounded-lg border bg-card p-3 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-medium">{r.name} <span className="font-normal text-muted-foreground">· {r.members} {r.members === 1 ? 'person' : 'people'}</span></p>
                  <Button size="sm" variant="ghost" onClick={() => setRemovingRole(r)}>Remove</Button>
                </div>
                {r.description && <p className="text-muted-foreground">{r.description}</p>}
                <p className="mt-1 flex flex-wrap gap-1">{r.permissions.map((p) => <span key={p} className="rounded bg-secondary px-1.5 text-xs">{label(p)}</span>)}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
      <ConfirmDialog
        open={Boolean(removingRole)}
        onOpenChange={(next) => { if (!next) setRemovingRole(null); }}
        title={removingRole ? `Remove the role “${removingRole.name}”?` : 'Remove role?'}
        description="Members with this role return to their base role permissions."
        confirmLabel="Remove role"
        loading={remove.isPending}
        onConfirm={() => { if (removingRole) remove.mutate(removingRole.id); }}
      />
      <section className="rounded-lg border bg-card p-4">
        <h2 className="font-semibold">New role</h2>
        <div className="mt-2 flex flex-wrap gap-1 text-sm">
          <span className="text-muted-foreground">Presets:</span>
          {PRESETS.map((p) => (
            <button key={p.name} className="rounded-md border px-2 py-0.5 hover:bg-accent" onClick={() => { setName(p.name); setDescription(p.description); setPerms(p.permissions); }}>{p.name}</button>
          ))}
        </div>
        <form className="mt-3 space-y-3" onSubmit={(e) => { e.preventDefault(); if (perms.length === 0) { toast.error('Pick at least one permission.'); return; } create.mutate(); }}>
          <Field label="Name" htmlFor="role-name"><Input id="role-name" required minLength={2} maxLength={60} value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label="What it is for (optional)" htmlFor="role-desc"><Input id="role-desc" maxLength={300} value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
          <fieldset className="space-y-1.5">
            <legend className="mb-1 text-sm font-medium">Can</legend>
            {PERMISSION_INFO.map((p) => (
              <label key={p.id} className="flex items-start gap-2 text-sm">
                <input type="checkbox" className="mt-1" checked={perms.includes(p.id)}
                  onChange={(e) => setPerms((x) => (e.target.checked ? [...x, p.id] : x.filter((y) => y !== p.id)))} />
                <span><span className="font-medium">{p.label}</span><br /><span className="text-xs text-muted-foreground">{p.hint}</span></span>
              </label>
            ))}
          </fieldset>
          <p className="text-xs text-muted-foreground">College settings and billing stay with the owner and can't be given through a role.</p>
          <Button type="submit" disabled={create.isPending}>Create role</Button>
        </form>
      </section>
    </div>
  );
}
