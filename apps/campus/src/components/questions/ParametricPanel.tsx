import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Dices, Loader2, Play, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { post } from '@/api/client';
import { ErrorNote } from '@/components/common';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import type { ParametricPreviewResponse } from './types';

interface VarRow {
  name: string;
  kind: 'int' | 'float' | 'choice';
  min: string;
  max: string;
  step: string;
  choices: string;
}

const DEFAULT_VARS: VarRow[] = [
  { name: 'a', kind: 'int', min: '2', max: '15', step: '1', choices: '' },
  { name: 'b', kind: 'int', min: '3', max: '12', step: '1', choices: '' },
];

export function ParametricPanel({
  orgId,
  onUseTemplate,
}: {
  orgId: string;
  onUseTemplate?: (tpl: Record<string, unknown>) => void;
}) {
  const [promptTemplate, setPromptTemplate] = useState(
    'A rectangle has length {{a}} cm and breadth {{b}} cm. Calculate its area (perimeter = {{= 2 * (a + b)}} cm).'
  );
  const [answerExpr, setAnswerExpr] = useState('a * b');
  const [tolerance, setTolerance] = useState('0.01');
  const [constraintsText, setConstraintsText] = useState('a != b');
  const [derivedText, setDerivedText] = useState('area = a * b');
  const [seed, setSeed] = useState('attempt-2026-01');
  const [vars, setVars] = useState<VarRow[]>(DEFAULT_VARS);
  const [preview, setPreview] = useState<ParametricPreviewResponse | null>(null);

  const buildTemplate = (): Record<string, unknown> => {
    const variables = vars
      .filter((v) => v.name.trim().length > 0)
      .map((v) => {
        if (v.kind === 'choice') {
          const choices = v.choices
            .split(',')
            .map((c) => c.trim())
            .filter(Boolean)
            .map((c) => (Number.isFinite(Number(c)) && c !== '' ? Number(c) : c));
          return { name: v.name.trim(), kind: 'choice', choices };
        }
        return {
          name: v.name.trim(),
          kind: v.kind,
          min: Number(v.min),
          max: Number(v.max),
          ...(v.step.trim() ? { step: Number(v.step) } : {}),
        };
      });

    const derived = derivedText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const [name, ...rest] = line.split('=');
        return { name: name.trim(), expr: rest.join('=').trim() };
      })
      .filter((d) => d.name && d.expr);

    const constraints = constraintsText
      .split('\n')
      .map((c) => c.trim())
      .filter(Boolean);

    return {
      promptTemplate,
      variables,
      ...(derived.length > 0 ? { derived } : {}),
      ...(constraints.length > 0 ? { constraints } : {}),
      ...(answerExpr.trim() ? { answerExpr: answerExpr.trim(), tolerance: Number(tolerance) || 0 } : {}),
    };
  };

  const previewMutation = useMutation({
    mutationFn: () =>
      post<ParametricPreviewResponse>(`/orgs/${orgId}/question-types/parametric/preview`, {
        template: buildTemplate(),
        seed,
      }),
    onSuccess: (data) => setPreview(data),
    onError: (err: Error) => toast.error(err.message),
  });

  const randomizeSeed = () => {
    const next = `seed-${Math.random().toString(36).slice(2, 8)}`;
    setSeed(next);
  };

  const updateVar = (idx: number, patch: Partial<VarRow>) =>
    setVars((prev) => prev.map((row, i) => (i === idx ? { ...row, ...patch } : row)));

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Parametric Template Builder</CardTitle>
          <CardDescription>
            Deterministic seeded variants using safe recursive-descent math (zero eval / Function).
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="param-prompt">Prompt template</Label>
            <Textarea
              id="param-prompt"
              value={promptTemplate}
              onChange={(e) => setPromptTemplate(e.target.value)}
              rows={3}
              aria-describedby="param-prompt-hint"
            />
            <p id="param-prompt-hint" className="text-xs text-muted-foreground">
              Use {'{{a}}'} for variables and {'{{= expr}}'} for safe inline arithmetic.
            </p>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Variables</Label>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-h-11"
                onClick={() =>
                  setVars((prev) => [
                    ...prev,
                    { name: `v${prev.length + 1}`, kind: 'int', min: '1', max: '10', step: '1', choices: '' },
                  ])
                }
              >
                <Plus className="mr-1.5 h-4 w-4" /> Add variable
              </Button>
            </div>

            <div className="space-y-2">
              {vars.map((v, idx) => (
                <div key={idx} className="grid grid-cols-1 gap-2 rounded-md border p-2.5 sm:grid-cols-12">
                  <Input
                    className="min-h-11 sm:col-span-3"
                    aria-label={`Variable ${idx + 1} name`}
                    placeholder="name"
                    value={v.name}
                    onChange={(e) => updateVar(idx, { name: e.target.value })}
                  />
                  <div className="sm:col-span-3">
                    <Select
                      value={v.kind}
                      onValueChange={(val) => updateVar(idx, { kind: val as VarRow['kind'] })}
                    >
                      <SelectTrigger className="min-h-11" aria-label={`Variable ${idx + 1} kind`}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="int">Integer</SelectItem>
                        <SelectItem value="float">Float</SelectItem>
                        <SelectItem value="choice">Choice</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  {v.kind === 'choice' ? (
                    <Input
                      className="min-h-11 sm:col-span-5"
                      aria-label={`Variable ${idx + 1} choices`}
                      placeholder="comma-separated choices"
                      value={v.choices}
                      onChange={(e) => updateVar(idx, { choices: e.target.value })}
                    />
                  ) : (
                    <>
                      <Input
                        className="min-h-11 sm:col-span-2"
                        type="number"
                        aria-label={`Variable ${idx + 1} min`}
                        placeholder="min"
                        value={v.min}
                        onChange={(e) => updateVar(idx, { min: e.target.value })}
                      />
                      <Input
                        className="min-h-11 sm:col-span-2"
                        type="number"
                        aria-label={`Variable ${idx + 1} max`}
                        placeholder="max"
                        value={v.max}
                        onChange={(e) => updateVar(idx, { max: e.target.value })}
                      />
                      <Input
                        className="min-h-11 sm:col-span-1"
                        type="number"
                        aria-label={`Variable ${idx + 1} step`}
                        placeholder="st"
                        value={v.step}
                        onChange={(e) => updateVar(idx, { step: e.target.value })}
                      />
                    </>
                  )}
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="min-h-11 min-w-11 sm:col-span-1"
                    aria-label={`Remove variable ${v.name || idx + 1}`}
                    onClick={() => setVars((prev) => prev.filter((_, i) => i !== idx))}
                    disabled={vars.length <= 1}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              ))}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="param-derived">Derived formulas (one per line)</Label>
              <Textarea
                id="param-derived"
                value={derivedText}
                onChange={(e) => setDerivedText(e.target.value)}
                rows={2}
                placeholder="area = a * b"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="param-constraints">Constraints (one per line)</Label>
              <Textarea
                id="param-constraints"
                value={constraintsText}
                onChange={(e) => setConstraintsText(e.target.value)}
                rows={2}
                placeholder="a != b"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="param-answer-expr">Answer key expression</Label>
              <Input
                id="param-answer-expr"
                className="min-h-11 font-mono"
                value={answerExpr}
                onChange={(e) => setAnswerExpr(e.target.value)}
                placeholder="a * b"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="param-tol">Tolerance</Label>
              <Input
                id="param-tol"
                className="min-h-11"
                type="number"
                step="0.01"
                value={tolerance}
                onChange={(e) => setTolerance(e.target.value)}
              />
            </div>
          </div>

          {onUseTemplate && (
            <Button
              type="button"
              variant="outline"
              className="min-h-11 w-full"
              onClick={() => {
                onUseTemplate(buildTemplate());
                toast.success('Parametric template attached to active Studio draft.');
              }}
            >
              Attach template to current Studio draft
            </Button>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Deterministic Seed Preview</CardTitle>
          <CardDescription>Same seed always produces the exact same prompt and answer key.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-[180px] flex-1 space-y-1.5">
              <Label htmlFor="param-seed">Seed</Label>
              <Input
                id="param-seed"
                className="min-h-11 font-mono"
                value={seed}
                onChange={(e) => setSeed(e.target.value)}
              />
            </div>
            <Button type="button" variant="outline" className="min-h-11" onClick={randomizeSeed} aria-label="Randomize seed">
              <Dices className="mr-1.5 h-4 w-4" /> Random seed
            </Button>
            <Button
              type="button"
              className="min-h-11"
              onClick={() => previewMutation.mutate()}
              disabled={previewMutation.isPending}
            >
              {previewMutation.isPending ? (
                <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
              ) : (
                <Play className="mr-1.5 h-4 w-4" />
              )}
              Generate
            </Button>
          </div>

          {previewMutation.error && <ErrorNote error={previewMutation.error} />}

          {preview ? (
            <div className="space-y-3 rounded-lg border bg-secondary/40 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Resolved Prompt
                </span>
                <Badge variant="outline" className="font-mono text-xs">
                  seed: {preview.seed}
                </Badge>
              </div>
              <p className="text-sm font-medium leading-relaxed">{preview.resolvedPrompt}</p>

              <div className="space-y-1.5">
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Variables</p>
                <div className="flex flex-wrap gap-1.5">
                  {Object.entries(preview.variables).map(([k, val]) => (
                    <Badge key={k} variant="secondary" className="font-mono">
                      {k} = {String(val)}
                    </Badge>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Resolved Key (Staff Only)
                </p>
                <pre className="overflow-x-auto rounded-md border bg-card p-2.5 font-mono text-xs">
                  {JSON.stringify(preview.resolvedKey, null, 2)}
                </pre>
              </div>
            </div>
          ) : (
            <div className="rounded-lg border border-dashed px-4 py-10 text-center text-sm text-muted-foreground">
              Click <strong>Generate</strong> to preview the resolved prompt, variables, and staff-only answer key.
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
