import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Sparkles, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/api/client';
import { EmptyState, ErrorNote } from '@/components/common';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { EvaluationSkeleton, SELECT_CLS } from './EvalPrimitives';
import type { RubricItem, RubricKind } from './types';

export function RubricsTab({ orgId, canWrite }: { orgId: string; canWrite: boolean }) {
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [kind, setKind] = useState<RubricKind>('descriptive');
  const [totalMarks, setTotalMarks] = useState(20);
  const [focusAreas, setFocusAreas] = useState('');
  const [criteria, setCriteria] = useState<Array<{ id: string; title: string; maxMarks: number }>>([
    { id: 'c1', title: 'Technical Accuracy', maxMarks: 10 },
    { id: 'c2', title: 'Clarity & Structure', maxMarks: 10 },
  ]);
  const [nameError, setNameError] = useState('');

  const rubricsQuery = useQuery({
    queryKey: ['eval-rubrics', orgId],
    queryFn: () => api<RubricItem[]>(`/orgs/${orgId}/evaluation/rubrics`),
  });

  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ['eval-rubrics', orgId] });
    void qc.invalidateQueries({ queryKey: ['eval-options', orgId] });
  };

  const generateMutation = useMutation({
    mutationFn: () =>
      api<RubricItem & { aiProviderNote?: string }>(`/orgs/${orgId}/evaluation/rubrics/generate-template`, {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim() || `${kind[0].toUpperCase()}${kind.slice(1)} Template`,
          kind,
          totalMarks,
          focusAreas: focusAreas
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          save: true,
        }),
      }),
    onSuccess: (res) => {
      toast.success(`Saved deterministic rubric template "${res.name}".`);
      setName('');
      setFocusAreas('');
      invalidate();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      api<RubricItem>(`/orgs/${orgId}/evaluation/rubrics`, {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          kind,
          criteria: criteria.map((c) => ({
            id: c.id,
            title: c.title.trim(),
            maxMarks: c.maxMarks,
            levels: [
              { label: 'Exemplary', score: c.maxMarks, descriptor: 'Meets all criteria completely.' },
              { label: 'Developing', score: Math.round(c.maxMarks * 0.5 * 100) / 100, descriptor: 'Partially meets criterion.' },
            ],
          })),
        }),
      }),
    onSuccess: () => {
      toast.success('Rubric created.');
      setName('');
      setNameError('');
      invalidate();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api(`/orgs/${orgId}/evaluation/rubrics/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast.success('Rubric deleted.');
      invalidate();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const criteriaSum = Math.round(criteria.reduce((s, c) => s + (Number.isFinite(c.maxMarks) ? c.maxMarks : 0), 0) * 100) / 100;

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
      <Card className="lg:col-span-2">
        <CardHeader>
          <CardTitle className="text-base">Rubric Builder</CardTitle>
          <CardDescription>
            Create custom rubrics or generate from deterministic templates. AI rubric authoring requires <code className="text-xs">EXT-AI-PROVIDER</code> (not mocked).
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="rubric-name">Rubric name</Label>
            <Input
              id="rubric-name"
              className="min-h-11"
              placeholder="CS301 Capstone Evaluation"
              value={name}
              aria-invalid={Boolean(nameError)}
              aria-describedby={nameError ? 'rubric-name-err' : undefined}
              onChange={(e) => {
                setName(e.target.value);
                if (nameError) setNameError('');
              }}
              disabled={!canWrite}
            />
            {nameError && (
              <p id="rubric-name-err" className="text-xs text-destructive" role="alert">
                {nameError}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="rubric-kind">Kind</Label>
              <select
                id="rubric-kind"
                className={SELECT_CLS}
                value={kind}
                onChange={(e) => setKind(e.target.value as RubricKind)}
                disabled={!canWrite}
              >
                <option value="descriptive">Descriptive</option>
                <option value="project">Project</option>
                <option value="practical">Practical</option>
                <option value="viva">Viva</option>
                <option value="peer">Peer</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rubric-total">Template total marks</Label>
              <Input
                id="rubric-total"
                type="number"
                min={1}
                max={10000}
                className="min-h-11 tabular-nums"
                value={totalMarks}
                onChange={(e) => setTotalMarks(Math.max(1, Number(e.target.value) || 20))}
                disabled={!canWrite}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="rubric-focus">Template focus areas (comma-separated, optional)</Label>
            <Input
              id="rubric-focus"
              className="min-h-11"
              placeholder="Design, Correctness, Tests, Viva Defense"
              value={focusAreas}
              onChange={(e) => setFocusAreas(e.target.value)}
              disabled={!canWrite}
            />
          </div>

          {canWrite && (
            <Button
              type="button"
              variant="outline"
              className="min-h-11 w-full gap-2"
              disabled={generateMutation.isPending}
              onClick={() => generateMutation.mutate()}
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              {generateMutation.isPending ? 'Generating…' : 'Generate deterministic template'}
            </Button>
          )}

          <div className="space-y-2 border-t pt-4">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium">Custom criteria ({criteriaSum} marks)</p>
              {canWrite && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="min-h-9 gap-1"
                  onClick={() =>
                    setCriteria((prev) => [
                      ...prev,
                      { id: `c${Date.now()}`, title: 'New Criterion', maxMarks: 5 },
                    ])
                  }
                >
                  <Plus className="h-4 w-4" aria-hidden="true" /> Add
                </Button>
              )}
            </div>
            {criteria.map((c, idx) => (
              <div key={c.id} className="flex items-center gap-2">
                <Input
                  aria-label={`Criterion ${idx + 1} title`}
                  className="min-h-11 flex-1"
                  value={c.title}
                  onChange={(e) =>
                    setCriteria((prev) =>
                      prev.map((row) => (row.id === c.id ? { ...row, title: e.target.value } : row))
                    )
                  }
                  disabled={!canWrite}
                />
                <Input
                  aria-label={`Criterion ${idx + 1} max marks`}
                  type="number"
                  min={0}
                  className="min-h-11 w-20 tabular-nums"
                  value={c.maxMarks}
                  onChange={(e) =>
                    setCriteria((prev) =>
                      prev.map((row) => (row.id === c.id ? { ...row, maxMarks: Math.max(0, Number(e.target.value) || 0) } : row))
                    )
                  }
                  disabled={!canWrite}
                />
                {canWrite && criteria.length > 1 && (
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="min-h-11 min-w-11 shrink-0"
                    aria-label={`Remove criterion ${c.title}`}
                    onClick={() => setCriteria((prev) => prev.filter((row) => row.id !== c.id))}
                  >
                    <Trash2 className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                  </Button>
                )}
              </div>
            ))}
            {canWrite && (
              <Button
                type="button"
                className="mt-2 min-h-11 w-full"
                disabled={createMutation.isPending}
                onClick={() => {
                  if (!name.trim()) {
                    setNameError('Enter a rubric name.');
                    return;
                  }
                  createMutation.mutate();
                }}
              >
                {createMutation.isPending ? 'Saving…' : 'Create custom rubric'}
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      <Card className="lg:col-span-3">
        <CardHeader>
          <CardTitle className="text-base">Saved Rubrics</CardTitle>
          <CardDescription>Reusable rubrics linked to exams, peer reviews, and practical/viva scorecards.</CardDescription>
        </CardHeader>
        <CardContent>
          {rubricsQuery.isLoading ? (
            <EvaluationSkeleton rows={4} />
          ) : rubricsQuery.error ? (
            <ErrorNote error={rubricsQuery.error} onRetry={() => void rubricsQuery.refetch()} />
          ) : !rubricsQuery.data?.length ? (
            <EmptyState title="No rubrics yet">Create a custom rubric or generate a deterministic template on the left.</EmptyState>
          ) : (
            <div className="space-y-3">
              {rubricsQuery.data.map((r) => (
                <div key={r.id} className="rounded-md border p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-medium">{r.name}</p>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <Badge variant="outline">{r.kind}</Badge>
                        <Badge variant="secondary" className="tabular-nums">{r.totalMarks} marks</Badge>
                        {r.generatorSource === 'deterministic_template' && (
                          <Badge variant="outline">Deterministic template</Badge>
                        )}
                      </div>
                    </div>
                    {canWrite && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="min-h-11 min-w-11"
                        aria-label={`Delete rubric ${r.name}`}
                        disabled={deleteMutation.isPending}
                        onClick={() => deleteMutation.mutate(r.id)}
                      >
                        <Trash2 className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                      </Button>
                    )}
                  </div>
                  <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {r.criteria.map((c) => (
                      <div key={c.id} className="rounded bg-muted/40 px-3 py-2 text-xs">
                        <div className="flex justify-between gap-2 font-medium">
                          <span>{c.title}</span>
                          <span className="tabular-nums">{c.maxMarks}m</span>
                        </div>
                        {c.description && <p className="mt-0.5 text-muted-foreground">{c.description}</p>}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
