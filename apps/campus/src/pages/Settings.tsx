import { useEffect, useState, type FormEvent } from 'react';
import { useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api, patch } from '@/api/client';
import type { CollegeDefaults, Org } from '@/api/types';
import { ErrorNote, Field, Loading, PageHeader } from '@/components/common';
import { collegePortalUrl } from '@/lib/collegeHost';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { contrastRatio, DEFAULT_BRAND_COLOR, getBrandForeground, isValidHexColor, useOrg } from '@/context/CampusContext';

export default function Settings() {
  const { orgId } = useParams();
  const qc = useQueryClient();
  const { can } = useOrg(orgId);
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
    <>
      <PageHeader title="Settings" description="How your college appears in Forge Campus, and the starting rules for new tests." />
      {org.error && <div className="mb-4 max-w-xl"><ErrorNote error={org.error} onRetry={() => void org.refetch()} retrying={org.isFetching} /></div>}
      {can('org.manage') && <form onSubmit={(e: FormEvent) => {
        e.preventDefault();
        if (!hexValid) { toast.error(`Enter a valid 6-digit hex colour, e.g. ${DEFAULT_BRAND_COLOR}.`); return; }
        save.mutate();
      }} className="max-w-xl space-y-5 rounded-lg border bg-card p-6">
        <Field label="College name" htmlFor="s-name"><Input id="s-name" required minLength={2} maxLength={120} value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Logo URL" htmlFor="s-logo" hint="A square PNG or SVG works best.">
          <div className="flex items-center gap-3">
            <Input id="s-logo" type="url" value={logoUrl} onChange={(e) => { setLogoUrl(e.target.value); setLogoError(false); }} placeholder="https://…" />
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
        <Field label="College email domains" htmlFor="s-domains" hint="Separate with commas, e.g. college.edu.in. Used for future single sign-on and auto-join.">
          <Input id="s-domains" value={domains} onChange={(e) => setDomains(e.target.value)} placeholder="college.edu.in" />
        </Field>
        <Button type="submit" disabled={save.isPending || !hexValid}>Save settings</Button>
      </form>}
      <p className="mt-6 max-w-xl text-sm text-muted-foreground">
        Your college's short name is <code className="rounded bg-secondary px-1.5 py-0.5 text-foreground">{org.data.slug}</code>. Give it to another college that wants to share tests with you.
      </p>
      <p className="mt-2 max-w-xl text-sm text-muted-foreground">
        Your staff sign in at <a className="font-medium text-foreground underline underline-offset-2" href={collegePortalUrl(org.data.slug)}>{collegePortalUrl(org.data.slug).replace(/^https?:\/\//, '')}</a>. Students use the Forge app.
      </p>
      {can('org.manage') && <DefaultsForm orgId={orgId!} />}
    </>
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
  if (current.isLoading || !d) return <Loading />;
  const set = <K extends keyof CollegeDefaults>(k: K, v: CollegeDefaults[K]) => setD({ ...d, [k]: v });

  return (
    <form onSubmit={(e: FormEvent) => { e.preventDefault(); save.mutate(); }} className="mt-8 max-w-xl space-y-5 rounded-lg border bg-card p-6" aria-labelledby="defaults-title">
      <div>
        <h2 id="defaults-title" className="text-base font-semibold">Defaults for new tests and courses</h2>
        <p className="text-sm text-muted-foreground">Faculty start from these when they assign something, and can change them each time.</p>
      </div>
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
