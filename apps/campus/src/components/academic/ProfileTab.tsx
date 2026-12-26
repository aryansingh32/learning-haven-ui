import { useEffect, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Save } from 'lucide-react';
import { api, patch } from '@/api/client';
import { ErrorNote } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { describedBy, FormField, SkeletonList, type InstitutionProfile } from './types';

export function ProfileTab({ orgId, canManage }: { orgId: string; canManage: boolean }) {
  const qc = useQueryClient();
  const profile = useQuery({
    queryKey: ['academic-profile', orgId],
    queryFn: () => api<InstitutionProfile>(`/orgs/${orgId}/academic/profile`),
  });

  const [form, setForm] = useState({
    name: '',
    address: '',
    contactEmail: '',
    contactPhone: '',
    accreditationCode: '',
    affiliation: '',
    establishedYear: '',
    institutionType: '',
    website: '',
    principalName: '',
    gradingSystem: '',
    maxCreditsPerSemester: '',
    description: '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!profile.data) return;
    const p = profile.data;
    setForm({
      name: p.name ?? '',
      address: p.address ?? '',
      contactEmail: p.contactEmail ?? '',
      contactPhone: p.contactPhone ?? '',
      accreditationCode: p.accreditationCode ?? '',
      affiliation: p.affiliation ?? '',
      establishedYear: p.academicInfo?.establishedYear?.toString() ?? '',
      institutionType: p.academicInfo?.institutionType ?? '',
      website: p.academicInfo?.website ?? '',
      principalName: p.academicInfo?.principalName ?? '',
      gradingSystem: p.academicInfo?.gradingSystem ?? '',
      maxCreditsPerSemester: p.academicInfo?.maxCreditsPerSemester?.toString() ?? '',
      description: p.academicInfo?.description ?? '',
    });
  }, [profile.data]);

  const save = useMutation({
    mutationFn: () =>
      patch<InstitutionProfile>(`/orgs/${orgId}/academic/profile`, {
        name: form.name.trim(),
        address: form.address.trim() || null,
        contactEmail: form.contactEmail.trim() || null,
        contactPhone: form.contactPhone.trim() || null,
        accreditationCode: form.accreditationCode.trim() || null,
        affiliation: form.affiliation.trim() || null,
        academicInfo: {
          establishedYear: form.establishedYear ? Number(form.establishedYear) : null,
          institutionType: form.institutionType.trim() || null,
          website: form.website.trim() || null,
          principalName: form.principalName.trim() || null,
          gradingSystem: form.gradingSystem.trim() || null,
          maxCreditsPerSemester: form.maxCreditsPerSemester ? Number(form.maxCreditsPerSemester) : null,
          description: form.description.trim() || null,
        },
      }),
    onSuccess: () => {
      toast.success('Institution profile saved');
      void qc.invalidateQueries({ queryKey: ['academic-profile', orgId] });
      void qc.invalidateQueries({ queryKey: ['org', orgId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (profile.error && !profile.data) {
    return <ErrorNote error={profile.error} onRetry={() => void profile.refetch()} retrying={profile.isFetching} />;
  }
  if (profile.isLoading || !profile.data) return <SkeletonList rows={4} />;

  const validateAndSubmit = (e: FormEvent) => {
    e.preventDefault();
    const nextErrors: Record<string, string> = {};
    if (form.name.trim().length < 2) nextErrors.name = 'Enter an institution name (at least 2 characters).';
    if (form.contactEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.contactEmail.trim())) {
      nextErrors.contactEmail = 'Enter a valid email address.';
    }
    if (form.website.trim() && !/^https?:\/\//i.test(form.website.trim())) {
      nextErrors.website = 'Use an http:// or https:// URL.';
    }
    if (form.establishedYear) {
      const y = Number(form.establishedYear);
      if (!Number.isInteger(y) || y < 1800 || y > 2100) nextErrors.establishedYear = 'Enter a valid year between 1800 and 2100.';
    }
    if (form.maxCreditsPerSemester) {
      const c = Number(form.maxCreditsPerSemester);
      if (Number.isNaN(c) || c < 1 || c > 60) nextErrors.maxCreditsPerSemester = 'Enter credits between 1 and 60.';
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;
    save.mutate();
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Active students</p>
            <p className="mt-1 text-2xl font-semibold tabular">
              {profile.data.activeStudents}
              {profile.data.seatLimit !== null && <span className="text-sm font-normal text-muted-foreground"> / {profile.data.seatLimit}</span>}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Active campuses</p>
            <p className="mt-1 text-2xl font-semibold tabular">{profile.data.activeCampuses}</p>
          </CardContent>
        </Card>
        <Card className="col-span-2 sm:col-span-1">
          <CardContent className="p-4">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Portal slug</p>
            <p className="mt-1 truncate text-lg font-semibold">{profile.data.slug}</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Institution details</CardTitle>
          <CardDescription>
            {canManage
              ? 'Official contact details, accreditation metadata, and academic defaults for this institution.'
              : 'Read-only view. Only the institution owner (org.manage) can update profile details.'}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={validateAndSubmit} className="space-y-4" noValidate>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField id="inst-name" label="Institution name" error={errors.name}>
                <Input
                  id="inst-name"
                  className="min-h-11"
                  disabled={!canManage}
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  aria-invalid={Boolean(errors.name)}
                  aria-describedby={describedBy('inst-name', errors.name)}
                />
              </FormField>
              <FormField id="inst-principal" label="Principal / Head">
                <Input
                  id="inst-principal"
                  className="min-h-11"
                  disabled={!canManage}
                  value={form.principalName}
                  onChange={(e) => setForm({ ...form, principalName: e.target.value })}
                />
              </FormField>
              <FormField id="inst-email" label="Contact email" error={errors.contactEmail}>
                <Input
                  id="inst-email"
                  type="email"
                  className="min-h-11"
                  disabled={!canManage}
                  value={form.contactEmail}
                  onChange={(e) => setForm({ ...form, contactEmail: e.target.value })}
                  aria-invalid={Boolean(errors.contactEmail)}
                  aria-describedby={describedBy('inst-email', errors.contactEmail)}
                />
              </FormField>
              <FormField id="inst-phone" label="Contact phone">
                <Input
                  id="inst-phone"
                  className="min-h-11"
                  disabled={!canManage}
                  value={form.contactPhone}
                  onChange={(e) => setForm({ ...form, contactPhone: e.target.value })}
                />
              </FormField>
              <FormField id="inst-accred" label="Accreditation code" hint="e.g. NAAC A++, AICTE ID">
                <Input
                  id="inst-accred"
                  className="min-h-11"
                  disabled={!canManage}
                  value={form.accreditationCode}
                  onChange={(e) => setForm({ ...form, accreditationCode: e.target.value })}
                  aria-describedby={describedBy('inst-accred', undefined, 'hint')}
                />
              </FormField>
              <FormField id="inst-affiliation" label="University affiliation">
                <Input
                  id="inst-affiliation"
                  className="min-h-11"
                  disabled={!canManage}
                  value={form.affiliation}
                  onChange={(e) => setForm({ ...form, affiliation: e.target.value })}
                />
              </FormField>
              <FormField id="inst-type" label="Institution type" hint="e.g. Autonomous, Affiliated">
                <Input
                  id="inst-type"
                  className="min-h-11"
                  disabled={!canManage}
                  value={form.institutionType}
                  onChange={(e) => setForm({ ...form, institutionType: e.target.value })}
                />
              </FormField>
              <FormField id="inst-year" label="Established year" error={errors.establishedYear}>
                <Input
                  id="inst-year"
                  type="number"
                  className="min-h-11 tabular"
                  disabled={!canManage}
                  value={form.establishedYear}
                  onChange={(e) => setForm({ ...form, establishedYear: e.target.value })}
                  aria-invalid={Boolean(errors.establishedYear)}
                  aria-describedby={describedBy('inst-year', errors.establishedYear)}
                />
              </FormField>
              <FormField id="inst-grading" label="Grading system" hint="e.g. 10-point CGPA">
                <Input
                  id="inst-grading"
                  className="min-h-11"
                  disabled={!canManage}
                  value={form.gradingSystem}
                  onChange={(e) => setForm({ ...form, gradingSystem: e.target.value })}
                />
              </FormField>
              <FormField id="inst-credits" label="Max credits per semester" error={errors.maxCreditsPerSemester}>
                <Input
                  id="inst-credits"
                  type="number"
                  step="0.5"
                  className="min-h-11 tabular"
                  disabled={!canManage}
                  value={form.maxCreditsPerSemester}
                  onChange={(e) => setForm({ ...form, maxCreditsPerSemester: e.target.value })}
                  aria-invalid={Boolean(errors.maxCreditsPerSemester)}
                  aria-describedby={describedBy('inst-credits', errors.maxCreditsPerSemester)}
                />
              </FormField>
            </div>
            <FormField id="inst-website" label="Website" error={errors.website}>
              <Input
                id="inst-website"
                type="url"
                placeholder="https://college.edu"
                className="min-h-11"
                disabled={!canManage}
                value={form.website}
                onChange={(e) => setForm({ ...form, website: e.target.value })}
                aria-invalid={Boolean(errors.website)}
                aria-describedby={describedBy('inst-website', errors.website)}
              />
            </FormField>
            <FormField id="inst-address" label="Registered address">
              <Textarea
                id="inst-address"
                rows={2}
                disabled={!canManage}
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
              />
            </FormField>
            <FormField id="inst-desc" label="Academic overview">
              <Textarea
                id="inst-desc"
                rows={3}
                disabled={!canManage}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
              />
            </FormField>

            {canManage && (
              <div className="flex justify-end pt-2">
                <Button type="submit" className="min-h-11" disabled={save.isPending}>
                  <Save className="mr-2 h-4 w-4" />
                  {save.isPending ? 'Saving…' : 'Save profile'}
                </Button>
              </div>
            )}
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
