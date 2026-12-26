import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { api, del, post } from '@/api/client';
import type { Assignment, Batch, Department, Member } from '@/api/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { EmptyState, ErrorNote } from '@/components/common';
import { AlertConfirmDialog } from './AlertConfirmDialog';
import { RolesListSkeleton } from './RolesSkeleton';
import {
  roleLabel,
  SCOPE_TYPE_LABEL,
  type EvaluatorAssignmentEntry,
  type RoleScopeEntry,
  type ScopeType,
} from './types';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function AccessScopesTab({
  orgId,
  canManageMembers,
}: {
  orgId: string;
  canManageMembers: boolean;
}) {
  const qc = useQueryClient();
  const [filterType, setFilterType] = useState<string>('');
  const [userId, setUserId] = useState('');
  const [scopeType, setScopeType] = useState<ScopeType>('department');
  const [scopeId, setScopeId] = useState('');
  const [evalUserId, setEvalUserId] = useState('');
  const [evalAssignmentId, setEvalAssignmentId] = useState('');
  const [scopeError, setScopeError] = useState<string | null>(null);
  const [evalError, setEvalError] = useState<string | null>(null);
  const [revokingScope, setRevokingScope] = useState<RoleScopeEntry | null>(null);
  const [revokingEval, setRevokingEval] = useState<EvaluatorAssignmentEntry | null>(null);

  const scopesQuery = useQuery({
    queryKey: ['roles-scopes', orgId, filterType],
    queryFn: () =>
      api<RoleScopeEntry[]>(
        `/orgs/${orgId}/roles/scopes${filterType ? `?scopeType=${encodeURIComponent(filterType)}` : ''}`
      ),
  });

  const evalQuery = useQuery({
    queryKey: ['roles-evaluator-assignments', orgId],
    queryFn: () => api<EvaluatorAssignmentEntry[]>(`/orgs/${orgId}/roles/evaluator-assignments`),
  });

  const membersQuery = useQuery({
    queryKey: ['members', orgId],
    queryFn: () => api<Member[]>(`/orgs/${orgId}/members`),
    enabled: canManageMembers,
  });

  const deptsQuery = useQuery({
    queryKey: ['departments', orgId],
    queryFn: () => api<Department[]>(`/orgs/${orgId}/departments`),
    enabled: canManageMembers,
  });

  const batchesQuery = useQuery({
    queryKey: ['batches', orgId],
    queryFn: () => api<Batch[]>(`/orgs/${orgId}/batches`),
    enabled: canManageMembers,
  });

  const assignmentsQuery = useQuery({
    queryKey: ['assignments', orgId],
    queryFn: () => api<Assignment[]>(`/orgs/${orgId}/assignments`),
    enabled: canManageMembers,
  });

  const staffMembers = (membersQuery.data ?? []).filter((m) => m.role !== 'student');

  const grantScope = useMutation({
    mutationFn: () =>
      post(`/orgs/${orgId}/roles/scopes`, {
        userId,
        scopeType,
        scopeId: scopeId.trim(),
      }),
    onSuccess: () => {
      toast.success('Access scope granted');
      setScopeId('');
      setScopeError(null);
      void qc.invalidateQueries({ queryKey: ['roles-scopes', orgId] });
      void qc.invalidateQueries({ queryKey: ['roles-evaluator-assignments', orgId] });
      void qc.invalidateQueries({ queryKey: ['roles-catalog', orgId] });
      void qc.invalidateQueries({ queryKey: ['roles-audit', orgId] });
    },
    onError: (err) => setScopeError(err.message),
  });

  const revokeScope = useMutation({
    mutationFn: (id: string) => del(`/orgs/${orgId}/roles/scopes/${id}`),
    onSuccess: () => {
      toast.success('Access scope revoked');
      setRevokingScope(null);
      void qc.invalidateQueries({ queryKey: ['roles-scopes', orgId] });
      void qc.invalidateQueries({ queryKey: ['roles-evaluator-assignments', orgId] });
      void qc.invalidateQueries({ queryKey: ['roles-catalog', orgId] });
      void qc.invalidateQueries({ queryKey: ['roles-audit', orgId] });
    },
    onError: (err) => {
      setScopeError(err.message);
      setRevokingScope(null);
    },
  });

  const grantEval = useMutation({
    mutationFn: () =>
      post(`/orgs/${orgId}/roles/evaluator-assignments`, {
        userId: evalUserId,
        assignmentId: evalAssignmentId,
      }),
    onSuccess: () => {
      toast.success('Evaluator assigned to exam');
      setEvalAssignmentId('');
      setEvalError(null);
      void qc.invalidateQueries({ queryKey: ['roles-evaluator-assignments', orgId] });
      void qc.invalidateQueries({ queryKey: ['roles-scopes', orgId] });
      void qc.invalidateQueries({ queryKey: ['roles-audit', orgId] });
    },
    onError: (err) => setEvalError(err.message),
  });

  const revokeEval = useMutation({
    mutationFn: (id: string) => del(`/orgs/${orgId}/roles/evaluator-assignments/${id}`),
    onSuccess: () => {
      toast.success('Evaluator assignment revoked');
      setRevokingEval(null);
      void qc.invalidateQueries({ queryKey: ['roles-evaluator-assignments', orgId] });
      void qc.invalidateQueries({ queryKey: ['roles-scopes', orgId] });
      void qc.invalidateQueries({ queryKey: ['roles-audit', orgId] });
    },
    onError: (err) => {
      setEvalError(err.message);
      setRevokingEval(null);
    },
  });

  function submitScope(e: FormEvent) {
    e.preventDefault();
    setScopeError(null);
    if (!userId) {
      setScopeError('Select a staff member.');
      return;
    }
    if (!UUID_RE.test(scopeId.trim())) {
      setScopeError(
        scopeType === 'subject'
          ? 'Enter a valid subject UUID.'
          : `Select a valid ${SCOPE_TYPE_LABEL[scopeType].toLowerCase()}.`
      );
      return;
    }
    grantScope.mutate();
  }

  function submitEval(e: FormEvent) {
    e.preventDefault();
    setEvalError(null);
    if (!evalUserId || !evalAssignmentId) {
      setEvalError('Select both an evaluator and an assignment.');
      return;
    }
    grantEval.mutate();
  }

  return (
    <div className="space-y-8">
      <section aria-labelledby="scopes-heading" className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 id="scopes-heading" className="text-base font-semibold">
              Department, batch, subject &amp; assignment scopes
            </h2>
            <p className="text-sm text-muted-foreground">
              Org-wide roles (Owner, Admin, Principal, Exam controller, Auditor) bypass narrow scopes.
              Members without scopes of a given type keep unrestricted access on that axis.
            </p>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <span className="text-muted-foreground">Filter:</span>
            <select
              aria-label="Filter scopes by type"
              value={filterType}
              onChange={(e) => setFilterType(e.target.value)}
              className="min-h-11 rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value="">All types</option>
              {(Object.keys(SCOPE_TYPE_LABEL) as ScopeType[]).map((t) => (
                <option key={t} value={t}>
                  {SCOPE_TYPE_LABEL[t]}
                </option>
              ))}
            </select>
          </label>
        </div>

        {canManageMembers && (
          <form
            onSubmit={submitScope}
            noValidate
            className="space-y-3 rounded-lg border bg-card p-4"
            aria-label="Grant access scope"
          >
            <div className="grid gap-3 md:grid-cols-4">
              <div className="space-y-1">
                <label htmlFor="scope-member" className="text-sm font-medium">
                  Staff member
                </label>
                <select
                  id="scope-member"
                  value={userId}
                  onChange={(e) => setUserId(e.target.value)}
                  aria-invalid={Boolean(scopeError && !userId)}
                  aria-describedby={scopeError ? 'scope-form-error' : undefined}
                  className="min-h-11 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="">Select member…</option>
                  {staffMembers.map((m) => (
                    <option key={m.userId} value={m.userId}>
                      {(m.fullName || m.email || m.userId) + ` (${roleLabel(m.role)})`}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label htmlFor="scope-type" className="text-sm font-medium">
                  Scope type
                </label>
                <select
                  id="scope-type"
                  value={scopeType}
                  onChange={(e) => {
                    setScopeType(e.target.value as ScopeType);
                    setScopeId('');
                  }}
                  className="min-h-11 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {(Object.keys(SCOPE_TYPE_LABEL) as ScopeType[]).map((t) => (
                    <option key={t} value={t}>
                      {SCOPE_TYPE_LABEL[t]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label htmlFor="scope-target" className="text-sm font-medium">
                  Target {SCOPE_TYPE_LABEL[scopeType].toLowerCase()}
                </label>
                {scopeType === 'subject' ? (
                  <Input
                    id="scope-target"
                    value={scopeId}
                    onChange={(e) => setScopeId(e.target.value)}
                    placeholder="Subject UUID"
                    aria-invalid={Boolean(scopeError && !UUID_RE.test(scopeId.trim()))}
                    aria-describedby={scopeError ? 'scope-form-error' : 'scope-subject-hint'}
                    className="min-h-11"
                  />
                ) : (
                  <select
                    id="scope-target"
                    value={scopeId}
                    onChange={(e) => setScopeId(e.target.value)}
                    aria-invalid={Boolean(scopeError && !scopeId)}
                    aria-describedby={scopeError ? 'scope-form-error' : undefined}
                    className="min-h-11 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <option value="">Select target…</option>
                    {scopeType === 'department' &&
                      (deptsQuery.data ?? []).map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name} ({d.code})
                        </option>
                      ))}
                    {scopeType === 'batch' &&
                      (batchesQuery.data ?? []).map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    {scopeType === 'assignment' &&
                      (assignmentsQuery.data ?? []).map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.title} ({a.batchName})
                        </option>
                      ))}
                  </select>
                )}
              </div>

              <div className="flex items-end">
                <Button type="submit" className="min-h-11 w-full" disabled={grantScope.isPending}>
                  {grantScope.isPending ? 'Granting…' : 'Grant scope'}
                </Button>
              </div>
            </div>

            {scopeType === 'subject' && (
              <p id="scope-subject-hint" className="text-xs text-muted-foreground">
                Subject catalog links automatically after Academic Curriculum setup. Paste the subject UUID to scope now.
              </p>
            )}

            {scopeError && (
              <p
                id="scope-form-error"
                className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive"
                role="alert"
              >
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{scopeError}</span>
              </p>
            )}
          </form>
        )}

        {scopesQuery.isLoading ? (
          <RolesListSkeleton rows={4} />
        ) : scopesQuery.error && !scopesQuery.data ? (
          <ErrorNote
            error={scopesQuery.error}
            onRetry={() => void scopesQuery.refetch()}
            retrying={scopesQuery.isFetching}
          />
        ) : (scopesQuery.data ?? []).length === 0 ? (
          <EmptyState
            title="No access scopes assigned"
            action={
              filterType ? (
                <Button type="button" variant="outline" className="min-h-11" onClick={() => setFilterType('')}>
                  Show all scope types
                </Button>
              ) : undefined
            }
          >
            All staff currently have unrestricted access within their assigned role permissions.
          </EmptyState>
        ) : (
          <ul className="divide-y rounded-lg border bg-card">
            {scopesQuery.data!.map((s) => (
              <li
                key={s.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm"
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{s.userName}</span>
                    <Badge variant="outline">{roleLabel(s.userRole)}</Badge>
                    <Badge variant="secondary">{SCOPE_TYPE_LABEL[s.scopeType]}</Badge>
                  </div>
                  <p className="text-muted-foreground [overflow-wrap:anywhere]">
                    Scoped to <span className="font-medium text-foreground">{s.scopeName}</span>
                    {s.grantedByName ? ` · granted by ${s.grantedByName}` : ''}
                  </p>
                </div>
                {canManageMembers && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="min-h-11 gap-1.5 text-destructive hover:text-destructive"
                    aria-label={`Revoke ${SCOPE_TYPE_LABEL[s.scopeType]} scope ${s.scopeName} from ${s.userName}`}
                    onClick={() => setRevokingScope(s)}
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Revoke</span>
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="evaluator-assignments-heading" className="space-y-4 border-t pt-6">
        <div>
          <h2 id="evaluator-assignments-heading" className="text-base font-semibold">
            Evaluator script / exam assignments
          </h2>
          <p className="text-sm text-muted-foreground">
            Restrict evaluators or faculty to specific assignments for grading. Only members holding grading permission can be assigned.
          </p>
        </div>

        {canManageMembers && (
          <form
            onSubmit={submitEval}
            noValidate
            className="space-y-3 rounded-lg border bg-card p-4"
            aria-label="Assign evaluator to exam"
          >
            <div className="grid gap-3 md:grid-cols-3">
              <div className="space-y-1">
                <label htmlFor="eval-member" className="text-sm font-medium">
                  Evaluator
                </label>
                <select
                  id="eval-member"
                  value={evalUserId}
                  onChange={(e) => setEvalUserId(e.target.value)}
                  aria-describedby={evalError ? 'eval-form-error' : undefined}
                  aria-invalid={Boolean(evalError && !evalUserId)}
                  className="min-h-11 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="">Select grader…</option>
                  {staffMembers.map((m) => (
                    <option key={m.userId} value={m.userId}>
                      {(m.fullName || m.email || m.userId) + ` (${roleLabel(m.role)})`}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label htmlFor="eval-assignment" className="text-sm font-medium">
                  Exam assignment
                </label>
                <select
                  id="eval-assignment"
                  value={evalAssignmentId}
                  onChange={(e) => setEvalAssignmentId(e.target.value)}
                  aria-describedby={evalError ? 'eval-form-error' : undefined}
                  aria-invalid={Boolean(evalError && !evalAssignmentId)}
                  className="min-h-11 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="">Select assignment…</option>
                  {(assignmentsQuery.data ?? []).map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.title} ({a.batchName})
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-end">
                <Button type="submit" className="min-h-11 w-full" disabled={grantEval.isPending}>
                  {grantEval.isPending ? 'Assigning…' : 'Assign evaluator'}
                </Button>
              </div>
            </div>

            {evalError && (
              <p
                id="eval-form-error"
                className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive"
                role="alert"
              >
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{evalError}</span>
              </p>
            )}
          </form>
        )}

        {evalQuery.isLoading ? (
          <RolesListSkeleton rows={3} />
        ) : evalQuery.error && !evalQuery.data ? (
          <ErrorNote
            error={evalQuery.error}
            onRetry={() => void evalQuery.refetch()}
            retrying={evalQuery.isFetching}
          />
        ) : (evalQuery.data ?? []).length === 0 ? (
          <EmptyState title="No evaluator assignments yet">
            Assign evaluators to specific exams above to restrict which scripts they grade.
          </EmptyState>
        ) : (
          <ul className="divide-y rounded-lg border bg-card">
            {evalQuery.data!.map((item) => (
              <li
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm"
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <p className="font-medium">{item.userName}</p>
                  <p className="text-muted-foreground [overflow-wrap:anywhere]">
                    Assigned to <span className="font-medium text-foreground">{item.assignmentTitle}</span>
                  </p>
                </div>
                {canManageMembers && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="min-h-11 gap-1.5 text-destructive hover:text-destructive"
                    aria-label={`Revoke evaluator assignment ${item.assignmentTitle} from ${item.userName}`}
                    onClick={() => setRevokingEval(item)}
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Revoke</span>
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <AlertConfirmDialog
        open={Boolean(revokingScope)}
        onOpenChange={(next) => { if (!next) setRevokingScope(null); }}
        title="Revoke access scope?"
        description={
          revokingScope
            ? `Revoking "${revokingScope.scopeName}" from ${revokingScope.userName}. If this is their last ${SCOPE_TYPE_LABEL[revokingScope.scopeType].toLowerCase()} scope, they regain unrestricted access on that axis.`
            : undefined
        }
        confirmLabel="Revoke scope"
        loading={revokeScope.isPending}
        onConfirm={() => { if (revokingScope) revokeScope.mutate(revokingScope.id); }}
      />

      <AlertConfirmDialog
        open={Boolean(revokingEval)}
        onOpenChange={(next) => { if (!next) setRevokingEval(null); }}
        title="Revoke evaluator assignment?"
        description={
          revokingEval
            ? `Remove ${revokingEval.userName} from grading "${revokingEval.assignmentTitle}".`
            : undefined
        }
        confirmLabel="Revoke assignment"
        loading={revokeEval.isPending}
        onConfirm={() => { if (revokingEval) revokeEval.mutate(revokingEval.id); }}
      />
    </div>
  );
}
