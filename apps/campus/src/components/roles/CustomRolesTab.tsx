import { useMemo, useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, Pencil, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { del, patch, post } from '@/api/client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { EmptyState } from '@/components/common';
import { AlertConfirmDialog } from './AlertConfirmDialog';
import {
  PERMISSION_INFO,
  permissionLabel,
  W2_ROLE_LABEL,
  type CustomRoleEntry,
  type InstitutionalRole,
  type RoleCatalogResponse,
  type W2Permission,
} from './types';

export function CustomRolesTab({
  orgId,
  catalog,
  canManageMembers,
}: {
  orgId: string;
  catalog: RoleCatalogResponse;
  canManageMembers: boolean;
}) {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<CustomRoleEntry | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [parentRoleId, setParentRoleId] = useState('');
  const [parentBaseRole, setParentBaseRole] = useState('');
  const [selectedPerms, setSelectedPerms] = useState<W2Permission[]>([]);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<CustomRoleEntry | null>(null);

  const builtInPermMap = useMemo(() => {
    const map = new Map<string, W2Permission[]>();
    for (const b of catalog.builtIn) map.set(b.role, b.permissions);
    return map;
  }, [catalog.builtIn]);

  const roleMap = useMemo(() => {
    const map = new Map<string, CustomRoleEntry>();
    for (const r of catalog.custom) map.set(r.id, r);
    return map;
  }, [catalog.custom]);

  const previewEffective = useMemo(() => {
    const set = new Set<string>(selectedPerms);
    if (parentRoleId) {
      const p = roleMap.get(parentRoleId);
      if (p) for (const perm of p.effectivePermissions) set.add(perm);
    }
    if (parentBaseRole) {
      for (const perm of builtInPermMap.get(parentBaseRole) ?? []) {
        if (perm !== 'org.manage' && perm !== 'org.billing') set.add(perm);
      }
    }
    return [...set].sort();
  }, [selectedPerms, parentRoleId, parentBaseRole, roleMap, builtInPermMap]);

  const selectableParents = useMemo(
    () =>
      catalog.custom.filter(
        (r) => r.id !== editing?.id && r.depth < 5
      ),
    [catalog.custom, editing]
  );

  function resetForm() {
    setEditing(null);
    setName('');
    setDescription('');
    setParentRoleId('');
    setParentBaseRole('');
    setSelectedPerms([]);
    setFieldError(null);
    setServerError(null);
  }

  function startEdit(role: CustomRoleEntry) {
    setEditing(role);
    setName(role.name);
    setDescription(role.description ?? '');
    setParentRoleId(role.parentRoleId ?? '');
    setParentBaseRole(role.parentBaseRole ?? '');
    setSelectedPerms([...role.permissions]);
    setFieldError(null);
    setServerError(null);
  }

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        name: name.trim(),
        description: description.trim() || null,
        permissions: selectedPerms,
        parentRoleId: parentRoleId || null,
        parentBaseRole: (parentBaseRole || null) as InstitutionalRole | null,
      };
      if (editing) {
        return patch(`/orgs/${orgId}/roles/${editing.id}`, payload);
      }
      return post(`/orgs/${orgId}/roles`, payload);
    },
    onSuccess: () => {
      toast.success(editing ? 'Custom role updated' : 'Custom role created');
      resetForm();
      void qc.invalidateQueries({ queryKey: ['roles-catalog', orgId] });
      void qc.invalidateQueries({ queryKey: ['roles-audit', orgId] });
      void qc.invalidateQueries({ queryKey: ['roles', orgId] });
    },
    onError: (err) => {
      setServerError(err.message);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => del(`/orgs/${orgId}/roles/${id}`),
    onSuccess: () => {
      toast.success('Custom role deleted');
      if (editing?.id === deleting?.id) resetForm();
      setDeleting(null);
      void qc.invalidateQueries({ queryKey: ['roles-catalog', orgId] });
      void qc.invalidateQueries({ queryKey: ['roles-audit', orgId] });
      void qc.invalidateQueries({ queryKey: ['roles', orgId] });
    },
    onError: (err) => {
      toast.error(err.message);
      setServerError(err.message);
      setDeleting(null);
    },
  });

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setFieldError(null);
    setServerError(null);
    if (name.trim().length < 2) {
      setFieldError('Enter a role name between 2 and 60 characters.');
      return;
    }
    if (selectedPerms.length === 0 && !parentRoleId && !parentBaseRole) {
      setFieldError('Choose at least one permission or inherit from a parent role.');
      return;
    }
    saveMutation.mutate();
  }

  const nameInvalid = Boolean(fieldError && name.trim().length < 2);
  const permsInvalid = Boolean(fieldError && name.trim().length >= 2);

  return (
    <div className="grid gap-6 lg:grid-cols-5">
      <div className="min-w-0 space-y-3 lg:col-span-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold">Custom roles ({catalog.custom.length})</h2>
          {editing && (
            <Button type="button" variant="outline" size="sm" className="min-h-11" onClick={resetForm}>
              Cancel editing
            </Button>
          )}
        </div>

        {serverError && (
          <div
            className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive"
            role="alert"
            aria-live="polite"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{serverError}</span>
          </div>
        )}

        {catalog.custom.length === 0 ? (
          <EmptyState title="No custom roles defined">
            Use the form {canManageMembers ? 'beside this list' : 'once granted manage-people permission'} to define roles and inheritance chains.
          </EmptyState>
        ) : (
          <ul className="space-y-3">
            {catalog.custom.map((role) => (
              <li
                key={role.id}
                className={`rounded-lg border bg-card p-4 text-sm ${editing?.id === role.id ? 'border-primary ring-1 ring-primary/30' : ''}`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold">{role.name}</span>
                      <Badge variant="outline">Depth {role.depth}/5</Badge>
                      <span className="text-xs text-muted-foreground">
                        {role.memberCount} {role.memberCount === 1 ? 'member' : 'members'}
                      </span>
                    </div>
                    {role.description && (
                      <p className="text-muted-foreground">{role.description}</p>
                    )}
                    {(role.parentRoleName || role.parentBaseRole) && (
                      <p className="text-xs text-muted-foreground">
                        Inherits from:{' '}
                        {[
                          role.parentRoleName,
                          role.parentBaseRole ? W2_ROLE_LABEL[role.parentBaseRole] ?? role.parentBaseRole : null,
                        ]
                          .filter(Boolean)
                          .join(' + ')}
                      </p>
                    )}
                  </div>
                  {canManageMembers && (
                    <div className="flex shrink-0 items-center gap-1">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="min-h-11 gap-1.5"
                        aria-label={`Edit ${role.name}`}
                        onClick={() => startEdit(role)}
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Edit</span>
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="min-h-11 gap-1.5 text-destructive hover:text-destructive"
                        aria-label={`Delete ${role.name}`}
                        onClick={() => setDeleting(role)}
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span className="sr-only sm:not-sr-only">Delete</span>
                      </Button>
                    </div>
                  )}
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {role.effectivePermissions.map((p) => (
                    <span
                      key={p}
                      className={`rounded px-2 py-0.5 text-xs ${
                        role.permissions.includes(p)
                          ? 'bg-primary/10 font-medium text-primary'
                          : 'border bg-muted/60 text-muted-foreground'
                      }`}
                    >
                      {permissionLabel(p)}
                      {!role.permissions.includes(p) ? ' (inherited)' : ''}
                    </span>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="min-w-0 lg:col-span-2">
        {canManageMembers ? (
          <form
            onSubmit={handleSubmit}
            noValidate
            className="space-y-4 rounded-lg border bg-card p-4"
            aria-labelledby="custom-role-form-heading"
          >
            <div>
              <h3 id="custom-role-form-heading" className="text-base font-semibold">
                {editing ? `Edit "${editing.name}"` : 'New custom role'}
              </h3>
              <p className="mt-1 text-xs text-muted-foreground">
                Inheritance supports up to 5 levels. You can only grant permissions that you already hold.
              </p>
            </div>

            {fieldError && (
              <p
                id="role-form-error"
                className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive"
                role="alert"
              >
                {fieldError}
              </p>
            )}

            <div className="space-y-1.5">
              <label htmlFor="w2-role-name" className="text-sm font-medium">
                Role name <span className="text-destructive">*</span>
              </label>
              <Input
                id="w2-role-name"
                required
                minLength={2}
                maxLength={60}
                value={name}
                onChange={(e) => setName(e.target.value)}
                aria-invalid={nameInvalid}
                aria-describedby={nameInvalid ? 'role-form-error' : undefined}
                placeholder="e.g. Exam Coordinator"
                className="min-h-11"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="w2-role-desc" className="text-sm font-medium">
                Description
              </label>
              <Input
                id="w2-role-desc"
                maxLength={300}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="What this role is responsible for"
                className="min-h-11"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="w2-parent-custom" className="text-sm font-medium">
                Inherit from custom role (optional)
              </label>
              <select
                id="w2-parent-custom"
                value={parentRoleId}
                onChange={(e) => setParentRoleId(e.target.value)}
                className="min-h-11 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="">None</option>
                {selectableParents.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} (depth {r.depth})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="w2-parent-base" className="text-sm font-medium">
                Inherit from built-in role (optional)
              </label>
              <select
                id="w2-parent-base"
                value={parentBaseRole}
                onChange={(e) => setParentBaseRole(e.target.value)}
                className="min-h-11 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="">None</option>
                {catalog.inheritableBaseRoles.map((role) => (
                  <option key={role} value={role}>
                    {W2_ROLE_LABEL[role] ?? role}
                  </option>
                ))}
              </select>
              <p className="text-xs text-muted-foreground">Owner permissions cannot be inherited.</p>
            </div>

            <fieldset
              className="space-y-1"
              aria-invalid={permsInvalid}
              aria-describedby={permsInvalid ? 'role-form-error' : undefined}
            >
              <legend className="mb-1 text-sm font-medium">Direct permissions</legend>
              <div className="max-h-72 space-y-1 overflow-y-auto pr-1">
                {PERMISSION_INFO.filter((p) => catalog.assignablePermissions.includes(p.id)).map((p) => (
                  <label
                    key={p.id}
                    className="flex min-h-11 cursor-pointer items-start gap-2.5 rounded-md border border-transparent px-2 py-2 text-sm hover:bg-muted/60"
                  >
                    <input
                      type="checkbox"
                      className="mt-1 h-4 w-4 shrink-0"
                      checked={selectedPerms.includes(p.id)}
                      onChange={(e) =>
                        setSelectedPerms((curr) =>
                          e.target.checked ? [...curr, p.id] : curr.filter((x) => x !== p.id)
                        )
                      }
                    />
                    <span className="min-w-0">
                      <span className="block font-medium leading-tight">{p.label}</span>
                      <span className="block text-xs text-muted-foreground">{p.hint}</span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>

            {previewEffective.length > 0 && (
              <div className="space-y-1.5 rounded-md bg-muted/50 p-3">
                <p className="text-xs font-medium text-muted-foreground">
                  Effective permission preview ({previewEffective.length})
                </p>
                <div className="flex flex-wrap gap-1">
                  {previewEffective.map((perm) => (
                    <span key={perm} className="rounded bg-background px-1.5 py-0.5 text-xs">
                      {permissionLabel(perm)}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <Button type="submit" className="min-h-11 flex-1" disabled={saveMutation.isPending}>
                {saveMutation.isPending
                  ? 'Saving…'
                  : editing
                    ? 'Save role changes'
                    : 'Create custom role'}
              </Button>
              {editing && (
                <Button type="button" variant="outline" className="min-h-11" onClick={resetForm}>
                  Reset
                </Button>
              )}
            </div>
          </form>
        ) : (
          <EmptyState title="Read-only role view">
            You need the Manage people and roles permission to create, edit, or remove custom roles.
          </EmptyState>
        )}
      </div>

      <AlertConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(next) => { if (!next) setDeleting(null); }}
        title={deleting ? `Delete "${deleting.name}"?` : 'Delete custom role?'}
        description="Members currently assigned this custom role will return to their base role permissions. Roles with child roles cannot be deleted."
        confirmLabel="Delete role"
        loading={deleteMutation.isPending}
        onConfirm={() => { if (deleting) deleteMutation.mutate(deleting.id); }}
      />
    </div>
  );
}
