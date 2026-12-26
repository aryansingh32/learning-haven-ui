import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { FilePlus2, Info, Plus } from 'lucide-react';
import { api, post } from '@/api/client';
import { EmptyState, ErrorNote, Field, Loading } from '@/components/common';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { CATEGORY_LABEL } from './PlacementPrimitives';
import type { PlacementTemplate, SectionCategory, StyleFamily } from './types';

const STYLE_OPTIONS: Array<{ value: StyleFamily; label: string }> = [
  { value: 'tcs_nqt_style', label: 'National Qualifier Style (Original)' },
  { value: 'infosys_style', label: 'Systems Engineer Track (Original)' },
  { value: 'wipro_style', label: 'Enterprise Tech Trainee (Original)' },
  { value: 'cognizant_style', label: 'Early-Career Tech Service (Original)' },
  { value: 'accenture_style', label: 'Consulting & Cognitive Track (Original)' },
  { value: 'product_company', label: 'Product company (Original)' },
  { value: 'service_company', label: 'Service company (Original)' },
  { value: 'custom_employer', label: 'Custom employer (Original)' },
];

export function TemplatesTab({ orgId, canWrite }: { orgId: string; canWrite: boolean }) {
  const qc = useQueryClient();
  const [familyFilter, setFamilyFilter] = useState('');
  const [creating, setCreating] = useState(false);

  const query = useQuery({
    queryKey: ['placement-v2-templates', orgId, familyFilter],
    queryFn: () =>
      api<{ disclaimer: string; templates: PlacementTemplate[] }>(
        `/orgs/${orgId}/placement-v2/templates${familyFilter ? `?styleFamily=${encodeURIComponent(familyFilter)}` : ''}`
      ),
  });

  const spawnExam = useMutation({
    mutationFn: (template: PlacementTemplate) =>
      post<{ test: { id: string; title: string }; sections: Array<{ id: string }> }>(
        `/orgs/${orgId}/placement-v2/templates/${template.id}/create-exam`,
        { title: `${template.name} — Draft`, isSectional: true }
      ),
    onSuccess: (res) => {
      toast.success(`Draft exam "${res.test.title}" created with ${res.sections.length} section(s). Attach questions in Tests before publishing.`);
      void qc.invalidateQueries({ queryKey: ['tests', orgId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (query.isLoading) return <Loading label="Loading original blueprint templates…" />;
  if (query.error) return <ErrorNote error={query.error} onRetry={() => void query.refetch()} retrying={query.isFetching} />;

  const templates = query.data?.templates ?? [];

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-2.5 rounded-md border border-warning/40 bg-warning/10 p-3 text-sm text-foreground">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
        <p>
          <strong>Original Forge blueprint — NOT official company material.</strong>{' '}
          All company-style templates below are original assessment blueprints modeled on general hiring patterns. They are not endorsed by or sourced from any employer.
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="flex items-center gap-2 text-sm">
          <span className="font-medium text-muted-foreground">Style family</span>
          <select
            value={familyFilter}
            onChange={(e) => setFamilyFilter(e.target.value)}
            className="h-10 rounded-md border border-input bg-card px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <option value="">All families</option>
            {STYLE_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </label>

        {canWrite && (
          <Button onClick={() => setCreating(true)}>
            <Plus className="mr-2 h-4 w-4" /> New custom blueprint
          </Button>
        )}
      </div>

      {templates.length === 0 ? (
        <EmptyState title="No templates match this filter">
          Try clearing the style filter or create a custom college blueprint.
        </EmptyState>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {templates.map((t) => (
            <div key={t.id} className="flex flex-col justify-between gap-4 rounded-lg border bg-card p-5">
              <div className="space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="text-base font-semibold leading-6">{t.name}</h3>
                    <p className="text-xs text-muted-foreground">{t.styleLabel} · {t.durationMinutes} min</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant={t.scope === 'platform' ? 'secondary' : 'outline'}>
                      {t.scope === 'platform' ? 'Platform blueprint' : 'College custom'}
                    </Badge>
                    <Badge variant="warning">Not official</Badge>
                  </div>
                </div>

                {t.description && <p className="text-sm text-muted-foreground">{t.description}</p>}

                <div className="overflow-x-auto rounded-md border">
                  <table className="w-full text-xs">
                    <thead className="border-b bg-muted/40 text-left text-muted-foreground">
                      <tr>
                        <th className="px-3 py-1.5 font-medium">Section</th>
                        <th className="px-3 py-1.5 font-medium">Category</th>
                        <th className="px-3 py-1.5 text-right font-medium">Questions</th>
                        <th className="px-3 py-1.5 text-right font-medium">Minutes</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {t.sections.map((s) => (
                        <tr key={s.key}>
                          <td className="px-3 py-1.5 font-medium">{s.label}</td>
                          <td className="px-3 py-1.5 text-muted-foreground">{CATEGORY_LABEL[s.category] ?? s.category}</td>
                          <td className="px-3 py-1.5 text-right tabular">{s.questionCount}</td>
                          <td className="px-3 py-1.5 text-right tabular">{s.durationMinutes}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <p className="text-xs text-muted-foreground">{t.disclaimer}</p>
              </div>

              {canWrite && (
                <div className="flex items-center justify-end border-t pt-3">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={spawnExam.isPending}
                    onClick={() => spawnExam.mutate(t)}
                  >
                    <FilePlus2 className="mr-2 h-4 w-4" /> Create draft exam
                  </Button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {creating && (
        <CreateTemplateDialog
          orgId={orgId}
          onClose={() => setCreating(false)}
          onCreated={() => void qc.invalidateQueries({ queryKey: ['placement-v2-templates', orgId] })}
        />
      )}
    </div>
  );
}

function CreateTemplateDialog({
  orgId,
  onClose,
  onCreated,
}: {
  orgId: string;
  onClose: () => void;
  onCreated: () => void;
}) {
  const [name, setName] = useState('');
  const [styleFamily, setStyleFamily] = useState<StyleFamily>('custom_employer');
  const [description, setDescription] = useState('');
  const [sectionLabel, setSectionLabel] = useState('Quantitative Aptitude');
  const [category, setCategory] = useState<SectionCategory>('quantitative');
  const [durationMinutes, setDurationMinutes] = useState('30');
  const [questionCount, setQuestionCount] = useState('20');
  const [marksPerQuestion, setMarksPerQuestion] = useState('1');

  const create = useMutation({
    mutationFn: () =>
      post(`/orgs/${orgId}/placement-v2/templates`, {
        name,
        styleFamily,
        description: description || null,
        disclaimer: 'Original Forge blueprint — NOT official company material',
        sections: [
          {
            key: category,
            label: sectionLabel,
            category,
            durationMinutes: Number(durationMinutes) || 30,
            questionCount: Number(questionCount) || 20,
            marksPerQuestion: Number(marksPerQuestion) || 1,
            negativeMarks: 0,
          },
        ],
      }),
    onSuccess: () => {
      toast.success('Custom original blueprint saved.');
      onCreated();
      onClose();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    create.mutate();
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>New custom blueprint (original only)</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <Field label="Blueprint name" htmlFor="tpl-name">
            <Input id="tpl-name" required value={name} onChange={(e) => setName(e.target.value)} placeholder="Campus Backend Screen Blueprint" />
          </Field>
          <Field label="Style family" htmlFor="tpl-family">
            <select
              id="tpl-family"
              value={styleFamily}
              onChange={(e) => setStyleFamily(e.target.value as StyleFamily)}
              className="h-10 w-full rounded-md border border-input bg-card px-3 text-sm"
            >
              {STYLE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </Field>
          <Field label="Description" htmlFor="tpl-desc">
            <Textarea id="tpl-desc" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Outline what this original blueprint evaluates." />
          </Field>
          <div className="grid gap-3 rounded-md border p-3 sm:grid-cols-2">
            <Field label="Initial section label" htmlFor="tpl-sec">
              <Input id="tpl-sec" required value={sectionLabel} onChange={(e) => setSectionLabel(e.target.value)} />
            </Field>
            <Field label="Category" htmlFor="tpl-cat">
              <select
                id="tpl-cat"
                value={category}
                onChange={(e) => setCategory(e.target.value as SectionCategory)}
                className="h-10 w-full rounded-md border border-input bg-card px-3 text-sm"
              >
                {Object.entries(CATEGORY_LABEL).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </Field>
            <Field label="Duration (min)" htmlFor="tpl-dur">
              <Input id="tpl-dur" type="number" min={10} max={240} value={durationMinutes} onChange={(e) => setDurationMinutes(e.target.value)} />
            </Field>
            <Field label="Questions" htmlFor="tpl-q">
              <Input id="tpl-q" type="number" min={1} max={200} value={questionCount} onChange={(e) => setQuestionCount(e.target.value)} />
            </Field>
            <Field label="Marks / question" htmlFor="tpl-m">
              <Input id="tpl-m" type="number" step="0.25" min={0.25} max={100} value={marksPerQuestion} onChange={(e) => setMarksPerQuestion(e.target.value)} />
            </Field>
          </div>
          <p className="text-xs text-muted-foreground">
            Saved automatically with <code className="font-mono">is_official = false</code> and the non-official original blueprint disclaimer.
          </p>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={create.isPending}>Save blueprint</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
