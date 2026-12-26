import { useState } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { api } from '@/api/client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState, ErrorNote, formatDateTime } from '@/components/common';
import { RolesListSkeleton } from './RolesSkeleton';
import type { PermissionAuditEntry, PermissionAuditResponse } from './types';

const ENTITY_FILTERS: Array<[string, string]> = [
  ['', 'All events'],
  ['custom_roles', 'Custom roles'],
  ['org_memberships', 'Memberships'],
  ['role_scopes', 'Access scopes'],
  ['password_reset', 'Password resets'],
];

const ACTION_BADGE: Record<
  PermissionAuditEntry['action'],
  { label: string; variant: 'default' | 'secondary' | 'outline' | 'destructive' }
> = {
  create: { label: 'Created', variant: 'secondary' },
  update: { label: 'Updated', variant: 'outline' },
  delete: { label: 'Deleted', variant: 'destructive' },
  export: { label: 'Exported', variant: 'outline' },
};

function formatValue(value: unknown): string {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'object') return JSON.stringify(value).slice(0, 120);
  return String(value).slice(0, 120);
}

export function PermissionAuditTab({
  orgId,
  canViewAudit,
}: {
  orgId: string;
  canViewAudit: boolean;
}) {
  const [entity, setEntity] = useState('');
  const [action, setAction] = useState('');

  const auditQuery = useInfiniteQuery({
    queryKey: ['roles-audit', orgId, entity, action],
    enabled: canViewAudit,
    initialPageParam: null as number | null,
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams({ limit: '50' });
      if (entity) params.set('entity', entity);
      if (action) params.set('action', action);
      if (pageParam) params.set('before', String(pageParam));
      return api<PermissionAuditResponse>(`/orgs/${orgId}/roles/audit?${params.toString()}`);
    },
    getNextPageParam: (last) => last.next,
  });

  if (!canViewAudit) {
    return (
      <EmptyState title="Audit log access restricted">
        Only owners, admins, auditors, or staff with View audit logs permission can inspect permission audit records.
      </EmptyState>
    );
  }

  const rows = auditQuery.data?.pages.flatMap((p) => p.rows) ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter audit events by category">
          {ENTITY_FILTERS.map(([val, label]) => (
            <button
              key={val}
              type="button"
              aria-pressed={entity === val}
              onClick={() => setEntity(val)}
              className={`min-h-11 rounded-md px-3 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                entity === val
                  ? 'bg-primary/10 font-medium text-primary'
                  : 'text-muted-foreground hover:bg-accent hover:text-foreground'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <label className="flex items-center gap-2 text-sm">
          <span className="text-muted-foreground">Action:</span>
          <select
            aria-label="Filter audit events by action"
            value={action}
            onChange={(e) => setAction(e.target.value)}
            className="min-h-11 rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <option value="">All actions</option>
            <option value="create">Created</option>
            <option value="update">Updated</option>
            <option value="delete">Deleted</option>
            <option value="export">Exported</option>
          </select>
        </label>
      </div>

      {auditQuery.isLoading ? (
        <RolesListSkeleton rows={5} />
      ) : auditQuery.error && !auditQuery.data ? (
        <ErrorNote
          error={auditQuery.error}
          onRetry={() => void auditQuery.refetch()}
          retrying={auditQuery.isFetching}
        />
      ) : rows.length === 0 ? (
        <EmptyState
          title="No permission audit events"
          action={
            entity || action ? (
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                onClick={() => {
                  setEntity('');
                  setAction('');
                }}
              >
                Clear filters
              </Button>
            ) : undefined
          }
        >
          Changes to custom roles, memberships, scopes, and password resets will appear here automatically.
        </EmptyState>
      ) : (
        <>
          <ol className="divide-y rounded-lg border bg-card">
            {rows.map((row) => (
              <li key={row.id} className="flex flex-col gap-1.5 px-4 py-3 text-sm sm:flex-row sm:items-start sm:gap-4">
                <span className="w-36 shrink-0 text-xs text-muted-foreground tabular-nums">
                  {formatDateTime(row.at)}
                </span>
                <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={ACTION_BADGE[row.action].variant}>
                      {ACTION_BADGE[row.action].label}
                    </Badge>
                    <span className="font-medium">{row.entityLabel}</span>
                    {row.summary && <span className="text-muted-foreground">· {row.summary}</span>}
                  </div>
                  {row.changes && Object.keys(row.changes).length > 0 && (
                    <ul className="mt-1.5 space-y-0.5 text-xs text-muted-foreground">
                      {Object.entries(row.changes).slice(0, 6).map(([key, val]) => (
                        <li key={key}>
                          <span className="font-medium text-foreground">{key.replace(/_/g, ' ')}</span>:{' '}
                          {row.action === 'update' && val && typeof val === 'object' && 'from' in (val as object)
                            ? `${formatValue((val as { from: unknown }).from)} → ${formatValue((val as { to: unknown }).to)}`
                            : formatValue(val)}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <span className="shrink-0 text-xs text-muted-foreground sm:text-sm">{row.actorName}</span>
              </li>
            ))}
          </ol>
          {auditQuery.hasNextPage && (
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={() => auditQuery.fetchNextPage()}
              disabled={auditQuery.isFetchingNextPage}
            >
              {auditQuery.isFetchingNextPage ? 'Loading…' : 'Show older events'}
            </Button>
          )}
        </>
      )}
    </div>
  );
}
