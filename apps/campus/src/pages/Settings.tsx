import { useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api, del, patch, post } from '@/api/client';
import type { CollegeDefaults, CustomRole, Org, Permission } from '@/api/types';
import { EmptyState, ErrorNote, Field, Loading, PageHeader } from '@/components/common';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { collegePortalUrl } from '@/lib/collegeHost';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { contrastRatio, DEFAULT_BRAND_COLOR, getBrandForeground, isValidHexColor, useOrg } from '@/context/CampusContext';

const PERMISSION_INFO: Array<{ id: Permission; label: string; hint: string }> = [
  { id: 'content.create', label: 'Write tests and questions', hint: "Create and edit the college's tests, questions and coding problems." },
  { id: 'assessments.create', label: 'Assign tests and courses', hint: 'Give tests and courses to batches, set times and rules.' },
  { id: 'assessments.grade', label: 'Mark answers', hint: 'Mark written answers and give feedback.' },
  { id: 'assessments.invigilate', label: 'Invigilate', hint: 'Watch live tests, give extra time, end attempts, review incidents.' },
  { id: 'reports.view', label: 'See results and insights', hint: 'Results, analysis, students at risk.' },
  { id: 'reports.export', label: 'Export reports', hint: 'Download results, placement and progress CSVs.' },
  { id: 'records.view', label: 'See academic records', hint: 'CGPA, backlogs and school marks.' },
  { id: 'placements.manage', label: 'Run placement drives', hint: 'Create drives, shortlist and select students.' },
  { id: 'community.moderate', label: 'Moderate the community', hint: "Handle reports; hide and pin students' doubts and replies." },
  { id: 'members.view', label: 'See people and batches', hint: 'The member list and who is in which batch.' },
  { id: 'batches.manage', label: 'Manage batches', hint: 'Create batches, sections and units; move students.' },
  { id: 'members.manage', label: 'Manage people', hint: 'Upload rosters, change roles, suspend people, define roles.' },
];

export default function Settings() {
  const { orgId } = useParams();
  const qc = useQueryClient();
  const { can } = useOrg(orgId);
  const canManageOrg = can('org.manage');
  const canManageMembers = can('members.manage');
  const canManageDefaults = canManageOrg || canManageMembers;

  const org = useQuery({ queryKey: ['org', orgId], queryFn: () => api<Org>(`/orgs/${orgId}`) });
  const [name, setName] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [logoError, setLogoError] = useState(false);
  const [brandColor, setBrandColor] = useState(DEFAULT_BRAND_COLOR);
  const [brandHex, setBrandHex] = useState(DEFAULT_BRAND_COLOR);
  const [domains, setDomains] = useState('');

  useEffect(() => {
    if (!org.data) return;
    const color = isValidHexColor(org.data.brandColor) ? org.data.brandColor : DEFAULT_BRAND_COLOR;
    setName(org.data.name);
    setLogoUrl(org.data.logoUrl ?? '');
    setLogoError(false);
    setBrandColor(color);
    setBrandHex(color);
    setDomains(org.data.emailDomains.join(', '));
  }, [org.data]);

  const hexValid = isValidHexColor(brandHex);
  const previewColor = hexValid ? brandHex : brandColor;
  const previewFg = getBrandForeground(previewColor);
  const fgContrast = contrastRatio(previewColor, previewFg);
  const whiteContrast = contrastRatio(previewColor, '#ffffff');

  const save = useMutation({
    mutationFn: () => patch(`/orgs/${orgId}/branding`, {
      name,
      logoUrl: logoUrl.trim() || null,
      brandColor: brandHex,
      emailDomains: domains.split(/[,\s]+/).map((d) => d.trim().replace(/^@/, '')).filter(Boolean),
    }),
    onSuccess: () => {
      toast.success('Settings saved');
      qc.invalidateQueries({ queryKey: ['org', orgId] });
      qc.invalidateQueries({ queryKey: ['me'] });
    },
    onError: (e) => toast.error(e.message),
  });

  if (org.error && !org.data) return <ErrorNote error={org.error} onRetry={() => void org.refetch()} retrying={org.isFetching} />;
  if (org.isLoading || !org.data) return <Loading />;

  return (
    <div className="min-w-0">
      <PageHeader
        title="Settings"
        description="Manage college branding, custom primary colour contrast, email domain allowlists, exam default policies, and legacy custom roles."
        docsSection="roles"
      />
      {org.error && <div className="mb-4 max-w-xl"><ErrorNote error={org.error} onRetry={() => void org.refetch()} retrying={org.isFetching} /></div>}

      {!canManageOrg && !canManageMembers && (
        <EmptyState title="Settings are restricted">
          Ask your college owner or admin if you need to change college defaults, branding, or roles.
        </EmptyState>
      )}

      {canManageOrg ? (
        <form onSubmit={(e: FormEvent) => {
          e.preventDefault();
          if (!hexValid) { toast.error(`Enter a valid 6-digit hex colour, e.g. ${DEFAULT_BRAND_COLOR}.`); return; }
          save.mutate();
        }} className="max-w-xl space-y-5 rounded-lg border bg-card p-4 sm:p-6">
          <h2 className="text-base font-semibold">College profile &amp; branding</h2>
          <Field label="College name" htmlFor="s-name"><Input id="s-name" required minLength={2} maxLength={120} value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label="Logo URL" htmlFor="s-logo" hint="A square PNG or SVG works best.">
            <div className="flex items-center gap-3">
              <Input id="s-logo" type="url" value={logoUrl} onChange={(e) => { setLogoUrl(e.target.value); setLogoError(false); }} placeholder="https://…" className="min-w-0 flex-1" />
              {logoUrl.trim() && (
                logoError ? (
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border bg-muted text-[10px] font-medium text-muted-foreground" role="status">
                    No img
                  </span>
                ) : (
                  <img src={logoUrl} alt="Logo preview" onError={() => setLogoError(true)} className="h-10 w-10 shrink-0 rounded-md border object-contain" />
                )
              )}
            </div>
            {logoUrl.trim() && logoError && <p className="text-xs text-warning" role="status">Could not load that image URL.</p>}
          </Field>
          <Field label="Brand colour" htmlFor="s-color" hint="Used for buttons, links and highlights. Button text switches between white and dark slate automatically for legibility.">
            <div className="flex flex-wrap items-center gap-3">
              <input
                id="s-color"
                type="color"
                aria-label="Pick brand colour"
                value={previewColor}
                onChange={(e) => { setBrandColor(e.target.value); setBrandHex(e.target.value); }}
                className="h-10 w-14 cursor-pointer rounded-md border bg-card p-1"
              />
              <Input
                id="s-color-hex"
                aria-label="Brand colour hex code"
                value={brandHex}
                maxLength={7}
                spellCheck={false}
                placeholder={DEFAULT_BRAND_COLOR}
                onChange={(e) => {
                  const v = e.target.value.trim();
                  setBrandHex(v);
                  if (isValidHexColor(v)) setBrandColor(v);
                }}
                className="w-28 font-mono text-xs"
              />
              <span className="rounded-md px-3 py-1.5 text-sm font-medium" style={{ background: previewColor, color: previewFg }}>Sample button</span>
            </div>
            {!hexValid && (
              <p className="text-xs text-destructive" role="alert">Enter a 6-digit hex colour such as {DEFAULT_BRAND_COLOR}.</p>
            )}
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground" role="status">
              <span className="tabular">Button contrast: {fgContrast.toFixed(2)}:1</span>
              <span>·</span>
              <span className="tabular">On white: {whiteContrast.toFixed(2)}:1</span>
              {fgContrast < 4.5 && (
                <span className="font-medium text-warning">Low text contrast. Choose a darker or lighter shade (aim for 4.5:1 or higher).</span>
              )}
              {whiteContrast < 3 && (
                <span className="font-medium text-warning">Focus rings will use the default indigo so keyboard focus stays visible on white.</span>
              )}
            </div>
          </Field>
          <Field label="College email domains" htmlFor="s-domains" hint="Separate with commas, e.g. college.edu.in. Students enter an email ending with these domains in Forge Web -> Settings -> College access to request joining.">
            <Input id="s-domains" value={domains} onChange={(e) => setDomains(e.target.value)} placeholder="college.edu.in" />
          </Field>
          <Button type="submit" disabled={save.isPending || !hexValid}>Save settings</Button>
        </form>
      ) : canManageMembers ? (
        <div className="max-w-xl rounded-lg border bg-card p-4 text-sm sm:p-5">
          <p className="font-medium">{org.data.name}</p>
          <p className="mt-1 text-muted-foreground">
            College name, logo, brand colour, and email domains are managed by the college owner. Below you can update test defaults and custom staff roles.
          </p>
        </div>
      ) : null}

      {(canManageOrg || canManageMembers) && (
        <>
          <p className="mt-6 max-w-xl break-words text-sm text-muted-foreground">
            Your college's short name is <code className="rounded bg-secondary px-1.5 py-0.5 text-foreground">{org.data.slug}</code>. Give it to another college that wants to share tests with you.
          </p>
          <p className="mt-2 max-w-xl break-words text-sm text-muted-foreground">
            Your staff sign in at <a className="inline-flex min-h-7 items-center font-medium text-foreground underline underline-offset-2" href={collegePortalUrl(org.data.slug)}>{collegePortalUrl(org.data.slug).replace(/^https?:\/\//, '')}</a>. Students use the Forge app.
          </p>
        </>
      )}

      {canManageDefaults && <DefaultsForm orgId={orgId!} />}
      {canManageMembers && <CustomRolesSection orgId={orgId!} />}
    </div>
  );
}

/** College-wide starting values for new assignments; faculty can still change them per test. */
function DefaultsForm({ orgId }: { orgId: string }) {
  const qc = useQueryClient();
  const current = useQuery({ queryKey: ['org-settings', orgId], queryFn: () => api<{ defaults: CollegeDefaults }>(`/orgs/${orgId}/settings`) });
  const [d, setD] = useState<CollegeDefaults | null>(null);
  useEffect(() => { if (current.data) setD(current.data.defaults); }, [current.data]);
  const save = useMutation({
    mutationFn: () => patch(`/orgs/${orgId}/settings`, d),
    onSuccess: () => { toast.success('Defaults saved'); qc.invalidateQueries({ queryKey: ['org-settings', orgId] }); },
    onError: (e) => toast.error(e.message),
  });
  if (current.error && !current.data) {
    return (
      <div className="mt-8 max-w-xl">
        <ErrorNote error={current.error} onRetry={() => void current.refetch()} retrying={current.isFetching} />
      </div>
    );
  }
  if (current.isLoading || !d) return <div className="mt-8 max-w-xl"><Loading /></div>;
  const set = <K extends keyof CollegeDefaults>(k: K, v: CollegeDefaults[K]) => setD({ ...d, [k]: v });

  return (
    <form onSubmit={(e: FormEvent) => { e.preventDefault(); save.mutate(); }} className="mt-8 max-w-xl space-y-5 rounded-lg border bg-card p-4 sm:p-6" aria-labelledby="defaults-title">
      <div>
        <h2 id="defaults-title" className="text-base font-semibold">Defaults for new tests and courses</h2>
        <p className="text-sm text-muted-foreground">Faculty start from these when they assign something, and can change them each time.</p>
      </div>
      {current.error && <ErrorNote error={current.error} onRetry={() => void current.refetch()} retrying={current.isFetching} />}
      <Field label="Show results" htmlFor="d-release">
        <select id="d-release" value={d.resultRelease} onChange={(e) => set('resultRelease', e.target.value as CollegeDefaults['resultRelease'])} className="w-full rounded-md border bg-card px-3 py-2 text-sm">
          <option value="after_close">After the test closes</option>
          <option value="immediately">Right after each student submits</option>
          <option value="manual">When staff release them</option>
        </select>
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Attempts allowed" htmlFor="d-att"><Input id="d-att" type="number" min={1} max={10} value={d.maxAttempts} onChange={(e) => set('maxAttempts', Number(e.target.value))} /></Field>
        <Field label="Course due in (days)" htmlFor="d-due"><Input id="d-due" type="number" min={1} max={365} value={d.courseDueDays} onChange={(e) => set('courseDueDays', Number(e.target.value))} /></Field>
      </div>
      <div className="flex items-center justify-between gap-4">
        <label htmlFor="d-shuffle" className="text-sm font-medium">Shuffle questions and options</label>
        <Switch id="d-shuffle" checked={d.shuffle} onCheckedChange={(v) => set('shuffle', v)} />
      </div>
      <div className="flex items-center justify-between gap-4">
        <label htmlFor="d-lock" className="text-sm font-medium">Lockdown mode (full screen, no copy/paste)</label>
        <Switch id="d-lock" checked={d.lockdown} onCheckedChange={(v) => set('lockdown', v)} />
      </div>
      {d.lockdown && (
        <Field label="Auto-submit after this many violations" htmlFor="d-viol">
          <Input id="d-viol" type="number" min={1} max={50} value={d.maxViolations ?? ''} className="w-24"
            onChange={(e) => set('maxViolations', e.target.value ? Number(e.target.value) : null)} />
        </Field>
      )}
      <Button type="submit" disabled={save.isPending}>Save defaults</Button>
    </form>
  );
}

/** Custom staff roles (accessible to admins and owners with members.manage). */
function CustomRolesSection({ orgId }: { orgId: string }) {
  const qc = useQueryClient();
  const key = ['roles', orgId];
  const roles = useQuery({ queryKey: key, queryFn: () => api<CustomRole[]>(`/orgs/${orgId}/roles`) });
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [perms, setPerms] = useState<Permission[]>([]);
  const [removingRole, setRemovingRole] = useState<CustomRole | null>(null);

  const create = useMutation({
    mutationFn: async () => {
      const createdName = name.trim();
      await post(`/orgs/${orgId}/roles`, { name: createdName, description: description.trim() || null, permissions: perms });
      return createdName;
    },
    onSuccess: (createdName) => {
      toast.success(`Role "${createdName}" created`);
      setName(''); setDescription(''); setPerms([]);
      void qc.invalidateQueries({ queryKey: key });
    },
    onError: (e) => toast.error(e.message),
  });
  const remove = useMutation({
    mutationFn: (id: string) => del(`/orgs/${orgId}/roles/${id}`),
    onSuccess: () => {
      toast.success('Role removed. Its members are back on their base role.');
      setRemovingRole(null);
      void qc.invalidateQueries({ queryKey: key });
      void qc.invalidateQueries({ queryKey: ['members', orgId] });
    },
    onError: (e) => toast.error(e.message),
  });

  const label = (p: Permission) => PERMISSION_INFO.find((x) => x.id === p)?.label ?? p;

  return (
    <section className="mt-8 max-w-4xl space-y-4 rounded-lg border bg-card p-4 sm:p-6" aria-labelledby="custom-roles-title">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 id="custom-roles-title" className="text-base font-semibold">Custom roles</h2>
          <p className="text-sm text-muted-foreground">
            Define focused permission sets for staff. Assign them on the{' '}
            <Link to={`/o/${orgId}/people`} className="inline-flex min-h-7 items-center font-medium text-foreground underline underline-offset-2">People</Link> page.
          </p>
        </div>
      </div>

      {roles.error && !roles.data ? (
        <ErrorNote error={roles.error} onRetry={() => void roles.refetch()} retrying={roles.isFetching} />
      ) : roles.isLoading ? (
        <Loading />
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="min-w-0 space-y-2">
            {roles.error && <ErrorNote error={roles.error} onRetry={() => void roles.refetch()} retrying={roles.isFetching} />}
            {(roles.data ?? []).length === 0 ? (
              <EmptyState title="No custom roles yet">Create a role on the right to tailor staff permissions.</EmptyState>
            ) : (
              <ul className="space-y-2">
                {roles.data!.map((r) => (
                  <li key={r.id} className="rounded-lg border p-3 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-medium">
                        {r.name} <span className="font-normal text-muted-foreground">· {r.members} {r.members === 1 ? 'person' : 'people'}</span>
                      </p>
                      <Button size="sm" variant="ghost" onClick={() => setRemovingRole(r)}>Remove</Button>
                    </div>
                    {r.description && <p className="mt-0.5 text-muted-foreground">{r.description}</p>}
                    <p className="mt-1.5 flex flex-wrap gap-1">
                      {r.permissions.map((p) => (
                        <span key={p} className="rounded bg-secondary px-1.5 py-0.5 text-xs">{label(p)}</span>
                      ))}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <form
            className="min-w-0 space-y-3 rounded-lg border bg-muted/20 p-4"
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              if (perms.length === 0) { toast.error('Pick at least one permission.'); return; }
              create.mutate();
            }}
          >
            <h3 className="text-sm font-semibold">New custom role</h3>
            <Field label="Name" htmlFor="settings-role-name">
              <Input id="settings-role-name" required minLength={2} maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
            <Field label="Description (optional)" htmlFor="settings-role-desc">
              <Input id="settings-role-desc" maxLength={300} value={description} onChange={(e) => setDescription(e.target.value)} />
            </Field>
            <fieldset className="space-y-1.5">
              <legend className="mb-1 text-sm font-medium">Permissions</legend>
              {PERMISSION_INFO.map((p) => (
                <label key={p.id} className="flex items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="mt-1 shrink-0"
                    checked={perms.includes(p.id)}
                    onChange={(e) => setPerms((x) => (e.target.checked ? [...x, p.id] : x.filter((y) => y !== p.id)))}
                  />
                  <span>
                    <span className="font-medium">{p.label}</span>
                    <span className="block text-xs text-muted-foreground">{p.hint}</span>
                  </span>
                </label>
              ))}
            </fieldset>
            <p className="text-xs text-muted-foreground">College settings and billing stay with the owner and cannot be delegated.</p>
            <Button type="submit" disabled={create.isPending}>Create role</Button>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(removingRole)}
        onOpenChange={(next) => { if (!next) setRemovingRole(null); }}
        title={removingRole ? `Remove the role "${removingRole.name}"?` : 'Remove role?'}
        description="Members with this role return to their base role permissions."
        confirmLabel="Remove role"
        loading={remove.isPending}
        onConfirm={() => { if (removingRole) remove.mutate(removingRole.id); }}
      />
    </section>
  );
}
