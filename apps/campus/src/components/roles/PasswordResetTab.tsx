import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, CheckCircle2, Mail } from 'lucide-react';
import { api, ApiError, post } from '@/api/client';
import type { Member } from '@/api/types';
import { Button } from '@/components/ui/button';
import { EmptyState, ErrorNote } from '@/components/common';
import { RolesListSkeleton } from './RolesSkeleton';
import { roleLabel } from './types';

export function PasswordResetTab({
  orgId,
  canManageMembers,
}: {
  orgId: string;
  canManageMembers: boolean;
}) {
  const qc = useQueryClient();
  const [targetUserId, setTargetUserId] = useState('');
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<{
    tone: 'success' | 'error';
    title: string;
    detail: string;
  } | null>(null);

  const membersQuery = useQuery({
    queryKey: ['members', orgId],
    queryFn: () => api<Member[]>(`/orgs/${orgId}/members`),
    enabled: canManageMembers,
  });

  const triggerReset = useMutation({
    mutationFn: () =>
      post<{ ok: boolean; userId: string; message: string }>(
        `/orgs/${orgId}/roles/password-reset`,
        { userId: targetUserId }
      ),
    onSuccess: (res) => {
      setStatusMessage({
        tone: 'success',
        title: 'Reset email requested',
        detail: res.message,
      });
      setFieldError(null);
      void qc.invalidateQueries({ queryKey: ['roles-audit', orgId] });
    },
    onError: (err) => {
      const status = err instanceof ApiError ? err.status : undefined;
      const detail =
        status === 503
          ? 'Configure SUPABASE_ANON_KEY (or SUPABASE_SERVICE_ROLE_KEY) on the Campus API to enable institutional reset emails. The attempt was logged in Permission Audit.'
          : err.message;
      setStatusMessage({
        tone: 'error',
        title: status === 503 ? 'Email reset provider unconfigured' : 'Password reset failed',
        detail,
      });
      void qc.invalidateQueries({ queryKey: ['roles-audit', orgId] });
    },
  });

  if (!canManageMembers) {
    return (
      <EmptyState title="Password reset requires member management">
        Only college owners, admins, or staff with Manage people and roles permission can trigger member password resets.
      </EmptyState>
    );
  }

  if (membersQuery.isLoading) {
    return <RolesListSkeleton rows={3} />;
  }

  if (membersQuery.error && !membersQuery.data) {
    return (
      <ErrorNote
        error={membersQuery.error}
        onRetry={() => void membersQuery.refetch()}
        retrying={membersQuery.isFetching}
      />
    );
  }

  const members = membersQuery.data ?? [];

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setStatusMessage(null);
    if (!targetUserId) {
      setFieldError('Select a member from this college first.');
      return;
    }
    setFieldError(null);
    triggerReset.mutate();
  }

  return (
    <div className="max-w-xl space-y-4">
      <form
        onSubmit={handleSubmit}
        noValidate
        className="space-y-4 rounded-lg border bg-card p-4 sm:p-6"
        aria-labelledby="password-reset-heading"
      >
        <div className="flex items-start gap-3">
          <Mail className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
          <div>
            <h2 id="password-reset-heading" className="text-base font-semibold">
              Trigger member password reset
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Sends a recovery email through Supabase Auth for a verified member of this college.
              Every request is rate-limited and recorded in Permission Audit without storing emails or tokens.
            </p>
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="reset-member-select" className="text-sm font-medium">
            Member <span className="text-destructive">*</span>
          </label>
          <select
            id="reset-member-select"
            value={targetUserId}
            onChange={(e) => {
              setTargetUserId(e.target.value);
              setFieldError(null);
            }}
            aria-invalid={Boolean(fieldError)}
            aria-describedby={fieldError ? 'reset-member-error' : 'reset-member-hint'}
            className="min-h-11 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <option value="">Select member…</option>
            {members.map((m) => (
              <option key={m.userId} value={m.userId}>
                {(m.fullName || m.email || m.userId) + ` — ${roleLabel(m.role)}`}
              </option>
            ))}
          </select>
          <p id="reset-member-hint" className="text-xs text-muted-foreground">
            Non-owners cannot trigger resets for owner accounts or members with higher permissions.
          </p>
          {fieldError && (
            <p id="reset-member-error" className="text-xs text-destructive" role="alert">
              {fieldError}
            </p>
          )}
        </div>

        <Button type="submit" className="min-h-11 w-full sm:w-auto" disabled={triggerReset.isPending}>
          {triggerReset.isPending ? 'Sending request…' : 'Send password reset email'}
        </Button>

        {statusMessage && (
          <div
            role={statusMessage.tone === 'error' ? 'alert' : 'status'}
            aria-live="polite"
            className={`flex items-start gap-2.5 rounded-md border p-3 text-sm ${
              statusMessage.tone === 'error'
                ? 'border-destructive/30 bg-destructive/5 text-destructive'
                : 'border-success/30 bg-success/10 text-success'
            }`}
          >
            {statusMessage.tone === 'error' ? (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <div className="space-y-0.5">
              <p className="font-medium">{statusMessage.title}</p>
              <p className="text-xs opacity-90">{statusMessage.detail}</p>
            </div>
          </div>
        )}
      </form>
    </div>
  );
}
