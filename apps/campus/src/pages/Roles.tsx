import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/api/client';
import type { Permission } from '@/api/types';
import { EmptyState, ErrorNote, PageHeader } from '@/components/common';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useOrg } from '@/context/CampusContext';
import { AccessScopesTab } from '@/components/roles/AccessScopesTab';
import { CustomRolesTab } from '@/components/roles/CustomRolesTab';
import { PasswordResetTab } from '@/components/roles/PasswordResetTab';
import { PermissionAuditTab } from '@/components/roles/PermissionAuditTab';
import { RoleCatalogTab } from '@/components/roles/RoleCatalogTab';
import { RolesGridSkeleton } from '@/components/roles/RolesSkeleton';
import type { RoleCatalogResponse } from '@/components/roles/types';

type TabKey = 'catalog' | 'custom' | 'scopes' | 'reset' | 'audit';

export default function Roles() {
  const { orgId } = useParams();
  const { membership, can } = useOrg(orgId);
  const [tab, setTab] = useState<TabKey>('catalog');

  const hasPerm = (p: string) => Boolean(membership?.permissions.includes(p as Permission));
  const canManageMembers = can('members.manage');
  const canViewAudit = can('org.manage') || canManageMembers || hasPerm('audit.view');
  const canViewPage = can('org.manage') || canManageMembers || can('members.view') || hasPerm('audit.view');

  const catalogQuery = useQuery({
    queryKey: ['roles-catalog', orgId],
    queryFn: () => api<RoleCatalogResponse>(`/orgs/${orgId}/roles/catalog`),
    enabled: Boolean(orgId) && canViewPage,
  });

  if (!orgId) {
    return <EmptyState title="Select a college">Open a college workspace to manage roles and access scopes.</EmptyState>;
  }

  if (!canViewPage) {
    return (
      <div className="min-w-0">
        <PageHeader
          title="Roles & Access"
          description="Built-in institutional roles, inheritance hierarchies, access scopes, and audit visibility."
        />
        <EmptyState title="Access restricted">
          You need member-view, member-management, or audit-view permissions to view this page.
        </EmptyState>
      </div>
    );
  }

  return (
    <div className="min-w-0 space-y-6">
      <PageHeader
        title="Roles & Access"
        description="Inspect the 11 built-in roles, derive custom inherited roles, scope HODs or evaluators to specific departments/batches, reset member passwords, and audit role changes."
        docsSection="roles"
      />

      <Tabs value={tab} onValueChange={(next) => setTab(next as TabKey)} className="min-w-0 space-y-4">
        <div className="-mx-1 overflow-x-auto px-1 pb-1">
          <TabsList className="inline-flex h-auto min-h-11 w-max flex-nowrap justify-start gap-1 p-1 sm:w-auto">
            <TabsTrigger value="catalog" className="min-h-10 px-3">
              Role Catalog
            </TabsTrigger>
            <TabsTrigger value="custom" className="min-h-10 px-3">
              Custom Roles &amp; Inheritance
            </TabsTrigger>
            <TabsTrigger value="scopes" className="min-h-10 px-3">
              Access Scopes
            </TabsTrigger>
            <TabsTrigger value="reset" className="min-h-10 px-3">
              Password Reset
            </TabsTrigger>
            <TabsTrigger value="audit" className="min-h-10 px-3">
              Permission Audit
            </TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="catalog" className="min-w-0">
          {catalogQuery.isLoading ? (
            <RolesGridSkeleton />
          ) : catalogQuery.error && !catalogQuery.data ? (
            <ErrorNote
              error={catalogQuery.error}
              onRetry={() => void catalogQuery.refetch()}
              retrying={catalogQuery.isFetching}
            />
          ) : catalogQuery.data ? (
            <RoleCatalogTab
              catalog={catalogQuery.data}
              canManageMembers={canManageMembers}
              onOpenCustomRoles={() => setTab('custom')}
            />
          ) : null}
        </TabsContent>

        <TabsContent value="custom" className="min-w-0">
          {catalogQuery.isLoading ? (
            <RolesGridSkeleton count={4} />
          ) : catalogQuery.error && !catalogQuery.data ? (
            <ErrorNote
              error={catalogQuery.error}
              onRetry={() => void catalogQuery.refetch()}
              retrying={catalogQuery.isFetching}
            />
          ) : catalogQuery.data ? (
            <CustomRolesTab
              orgId={orgId}
              catalog={catalogQuery.data}
              canManageMembers={canManageMembers}
            />
          ) : null}
        </TabsContent>

        <TabsContent value="scopes" className="min-w-0">
          <AccessScopesTab orgId={orgId} canManageMembers={canManageMembers} />
        </TabsContent>

        <TabsContent value="reset" className="min-w-0">
          <PasswordResetTab orgId={orgId} canManageMembers={canManageMembers} />
        </TabsContent>

        <TabsContent value="audit" className="min-w-0">
          <PermissionAuditTab orgId={orgId} canViewAudit={canViewAudit} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
