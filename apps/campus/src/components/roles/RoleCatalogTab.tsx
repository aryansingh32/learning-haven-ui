import { Shield, Info } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/common';
import { permissionLabel, type RoleCatalogResponse } from './types';

export function RoleCatalogTab({
  catalog,
  canManageMembers,
  onOpenCustomRoles,
}: {
  catalog: RoleCatalogResponse;
  canManageMembers: boolean;
  onOpenCustomRoles: () => void;
}) {
  return (
    <div className="space-y-8">
      <div
        className="flex items-start gap-3 rounded-lg border bg-card p-4 text-sm"
        role="note"
        aria-label="Student role boundary"
      >
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
        <p className="text-muted-foreground">
          <span className="font-medium text-foreground">Student role policy: </span>
          {catalog.studentRoleNote}
        </p>
      </div>

      <section aria-labelledby="builtin-roles-heading" className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="builtin-roles-heading" className="text-base font-semibold">
            Built-in institutional roles
          </h2>
          <p className="text-xs text-muted-foreground">
            {catalog.builtIn.length} roles
          </p>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          {catalog.builtIn.map((role) => (
            <article
              key={role.role}
              className="flex flex-col justify-between gap-3 rounded-lg border bg-card p-4"
            >
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <Shield className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                    <h3 className="font-semibold leading-snug">{role.label}</h3>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant={role.orgWide ? 'default' : 'outline'}>
                      {role.orgWide ? 'Org-wide' : 'Scoped'}
                    </Badge>
                    {!role.assignable && <Badge variant="secondary">Fixed</Badge>}
                  </div>
                </div>
                <p className="text-sm text-muted-foreground">{role.description}</p>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {role.permissions.length === 0 ? (
                    <span className="rounded bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                      No staff permissions
                    </span>
                  ) : (
                    role.permissions.map((perm) => (
                      <span
                        key={perm}
                        className="rounded bg-secondary px-2 py-0.5 text-xs font-medium text-secondary-foreground"
                        title={perm}
                      >
                        {permissionLabel(perm)}
                      </span>
                    ))
                  )}
                </div>
              </div>
              <dl className="flex flex-wrap gap-x-5 gap-y-1 border-t pt-3 text-xs text-muted-foreground">
                <div className="flex gap-1.5">
                  <dt>Active members:</dt>
                  <dd className="font-semibold text-foreground tabular-nums">{role.memberCount}</dd>
                </div>
                <div className="flex gap-1.5">
                  <dt>Scope rows:</dt>
                  <dd className="font-semibold text-foreground tabular-nums">{role.scopeCount}</dd>
                </div>
              </dl>
            </article>
          ))}
        </div>
      </section>

      <section aria-labelledby="catalog-custom-heading" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="catalog-custom-heading" className="text-base font-semibold">
            Custom roles &amp; effective inheritance
          </h2>
          <p className="text-xs text-muted-foreground">
            {catalog.custom.length} custom {catalog.custom.length === 1 ? 'role' : 'roles'}
          </p>
        </div>

        {catalog.custom.length === 0 ? (
          <EmptyState
            title="No custom roles yet"
            action={
              canManageMembers ? (
                <Button type="button" className="min-h-11" onClick={onOpenCustomRoles}>
                  Create custom role
                </Button>
              ) : undefined
            }
          >
            Custom roles let colleges compose reusable permission sets up to 5 inheritance levels deep.
          </EmptyState>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {catalog.custom.map((role) => {
              const directSet = new Set(role.permissions);
              const inherited = role.effectivePermissions.filter((p) => !directSet.has(p));
              return (
                <article key={role.id} className="space-y-3 rounded-lg border bg-card p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="font-semibold leading-snug">{role.name}</h3>
                      {role.description && (
                        <p className="mt-0.5 text-sm text-muted-foreground">{role.description}</p>
                      )}
                    </div>
                    <Badge variant="outline">Depth {role.depth}</Badge>
                  </div>

                  {(role.parentRoleName || role.parentBaseRole) && (
                    <p className="text-xs text-muted-foreground">
                      Inherits from{' '}
                      {role.parentRoleName ? (
                        <span className="font-medium text-foreground">{role.parentRoleName}</span>
                      ) : null}
                      {role.parentRoleName && role.parentBaseRole ? ' and ' : null}
                      {role.parentBaseRole ? (
                        <span className="font-medium text-foreground">
                          {role.parentBaseRole.replace(/_/g, ' ')}
                        </span>
                      ) : null}
                    </p>
                  )}

                  <div className="space-y-1.5">
                    <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      Effective permissions ({role.effectivePermissions.length})
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {role.permissions.map((p) => (
                        <span
                          key={p}
                          className="rounded bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary"
                          title={`Direct: ${p}`}
                        >
                          {permissionLabel(p)}
                        </span>
                      ))}
                      {inherited.map((p) => (
                        <span
                          key={p}
                          className="rounded border bg-muted/60 px-2 py-0.5 text-xs text-muted-foreground"
                          title={`Inherited: ${p}`}
                        >
                          {permissionLabel(p)} (inherited)
                        </span>
                      ))}
                    </div>
                  </div>

                  <dl className="flex flex-wrap gap-x-5 gap-y-1 border-t pt-3 text-xs text-muted-foreground">
                    <div className="flex gap-1.5">
                      <dt>Members:</dt>
                      <dd className="font-semibold text-foreground tabular-nums">{role.memberCount}</dd>
                    </div>
                    <div className="flex gap-1.5">
                      <dt>Scope rows:</dt>
                      <dd className="font-semibold text-foreground tabular-nums">{role.scopeCount}</dd>
                    </div>
                  </dl>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
