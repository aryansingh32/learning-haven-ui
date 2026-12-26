import { useMemo, useState, type MouseEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { AlertTriangle, ArrowDown, ArrowUp, CheckCircle2, Circle, Loader2, MoveRight, Plus, ShieldCheck, Square, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { post } from '@/api/client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { tryParseJsonObject, type RegexValidateResponse } from './types';

interface Props {
  orgId: string;
  extendedType: string;
  definition: Record<string, unknown>;
  answerKey: Record<string, unknown>;
  onChangeDefinition: (next: Record<string, unknown>) => void;
  onChangeAnswerKey: (next: Record<string, unknown>) => void;
}

const asStr = (v: unknown, fallback = '') => (typeof v === 'string' ? v : fallback);
const asArr = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
const asObj = (v: unknown): Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {};

export function StructuredTypeEditor({
  orgId,
  extendedType,
  definition,
  answerKey,
  onChangeDefinition,
  onChangeAnswerKey,
}: Props) {
  const [showRawJson, setShowRawJson] = useState(false);
  const [rawDefError, setRawDefError] = useState<string | null>(null);
  const [rawKeyError, setRawKeyError] = useState<string | null>(null);
  const [regexReport, setRegexReport] = useState<RegexValidateResponse | null>(null);
  const [formulaTarget, setFormulaTarget] = useState('B4');
  const [formulaExpr, setFormulaExpr] = useState('=SUM(B1:B3)');
  const [formulaResult, setFormulaResult] = useState<{ ok: boolean; value?: unknown; error?: string } | null>(null);

  const regexValidateMut = useMutation({
    mutationFn: () =>
      post<RegexValidateResponse>(`/orgs/${orgId}/question-types/regex/validate`, {
        pattern: asStr(answerKey.referencePattern),
        flags: asStr(answerKey.flags),
        testCases: asArr<Record<string, unknown>>(answerKey.testCases).map((tc) => ({
          input: asStr(tc.input),
          shouldMatch: Boolean(tc.shouldMatch),
          fullMatch: Boolean(tc.fullMatch),
          label: asStr(tc.label) || undefined,
        })),
      }),
    onSuccess: (data) => setRegexReport(data),
    onError: (err: Error) => toast.error(err.message),
  });

  const formulaEvalMut = useMutation({
    mutationFn: () =>
      post<{ ok: boolean; value?: unknown; error?: string }>(`/orgs/${orgId}/question-types/spreadsheet/eval`, {
        cells: {
          ...(asObj(definition.initialCells) as Record<string, string | number | boolean>),
          [formulaTarget.toUpperCase()]: formulaExpr,
        },
        targetRef: formulaTarget,
      }),
    onSuccess: (data) => setFormulaResult(data),
    onError: (err: Error) => toast.error(err.message),
  });

  const webPreviewDoc = useMemo(() => {
    const html = asStr(definition.starterHtml);
    const css = asStr(definition.starterCss);
    const js = asStr(definition.starterJs);
    return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline';"><style>${css}</style></head><body>${html}<script>${js.replace(/<\/script/gi, '<\\/script')}<\/script></body></html>`;
  }, [definition.starterHtml, definition.starterCss, definition.starterJs]);

  const handleRawDef = (raw: string) => {
    const parsed = tryParseJsonObject(raw);
    if (!parsed.ok) setRawDefError(parsed.error);
    else {
      setRawDefError(null);
      onChangeDefinition(parsed.value);
    }
  };

  const handleRawKey = (raw: string) => {
    const parsed = tryParseJsonObject(raw);
    if (!parsed.ok) setRawKeyError(parsed.error);
    else {
      setRawKeyError(null);
      onChangeAnswerKey(parsed.value);
    }
  };

  const renderSpecialized = () => {
    switch (extendedType) {
      case 'assertion_reason': {
        const opts = asArr<{ id: string; text: string }>(definition.options);
        const correct = asStr(answerKey.correctOptionId);
        return (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="ar-assertion">Assertion (A)</Label>
              <Textarea
                id="ar-assertion"
                value={asStr(definition.assertion)}
                onChange={(e) => onChangeDefinition({ ...definition, assertion: e.target.value })}
                rows={2}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ar-reason">Reason (R)</Label>
              <Textarea
                id="ar-reason"
                value={asStr(definition.reason)}
                onChange={(e) => onChangeDefinition({ ...definition, reason: e.target.value })}
                rows={2}
              />
            </div>
            <div className="space-y-2">
              <Label>Relationship Options (select correct answer)</Label>
              {opts.map((opt, idx) => (
                <div key={opt.id || idx} className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="ar-correct"
                    className="h-4 w-4 accent-primary"
                    checked={correct === opt.id}
                    onChange={() => onChangeAnswerKey({ ...answerKey, correctOptionId: opt.id })}
                    aria-label={`Mark option ${opt.id} correct`}
                  />
                  <Badge variant="outline" className="uppercase">{opt.id}</Badge>
                  <Input
                    className="min-h-11 flex-1"
                    value={opt.text}
                    aria-label={`Option ${opt.id} text`}
                    onChange={(e) => {
                      const next = opts.map((o, i) => (i === idx ? { ...o, text: e.target.value } : o));
                      onChangeDefinition({ ...definition, options: next });
                    }}
                  />
                </div>
              ))}
            </div>
          </div>
        );
      }

      case 'matching': {
        const left = asArr<{ id: string; text: string }>(definition.left);
        const right = asArr<{ id: string; text: string }>(definition.right);
        const pairs = asObj(answerKey.pairs) as Record<string, string>;
        return (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="match-prompt">Prompt</Label>
              <Input
                id="match-prompt"
                className="min-h-11"
                value={asStr(definition.prompt)}
                onChange={(e) => onChangeDefinition({ ...definition, prompt: e.target.value })}
              />
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label>Left Column &amp; Correct Target</Label>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="min-h-11"
                    onClick={() => {
                      const id = `l${left.length + 1}`;
                      onChangeDefinition({ ...definition, left: [...left, { id, text: '' }] });
                    }}
                  >
                    <Plus className="mr-1 h-4 w-4" /> Add left
                  </Button>
                </div>
                {left.map((item, idx) => (
                  <div key={item.id} className="flex flex-wrap items-center gap-2">
                    <Input
                      className="min-h-11 flex-1"
                      value={item.text}
                      aria-label={`Left item ${item.id}`}
                      placeholder={`Left ${item.id}`}
                      onChange={(e) =>
                        onChangeDefinition({
                          ...definition,
                          left: left.map((x, i) => (i === idx ? { ...x, text: e.target.value } : x)),
                        })
                      }
                    />
                    <select
                      className="min-h-11 rounded-md border bg-background px-2 text-sm"
                      aria-label={`Correct match for ${item.id}`}
                      value={pairs[item.id] ?? ''}
                      onChange={(e) => onChangeAnswerKey({ ...answerKey, pairs: { ...pairs, [item.id]: e.target.value } })}
                    >
                      <option value="">Target…</option>
                      {right.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.id}: {r.text || r.id}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label>Right Column</Label>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="min-h-11"
                    onClick={() => {
                      const id = `r${right.length + 1}`;
                      onChangeDefinition({ ...definition, right: [...right, { id, text: '' }] });
                    }}
                  >
                    <Plus className="mr-1 h-4 w-4" /> Add right
                  </Button>
                </div>
                {right.map((item, idx) => (
                  <div key={item.id} className="flex items-center gap-2">
                    <Badge variant="outline">{item.id}</Badge>
                    <Input
                      className="min-h-11 flex-1"
                      value={item.text}
                      aria-label={`Right item ${item.id}`}
                      placeholder={`Right ${item.id}`}
                      onChange={(e) =>
                        onChangeDefinition({
                          ...definition,
                          right: right.map((x, i) => (i === idx ? { ...x, text: e.target.value } : x)),
                        })
                      }
                    />
                  </div>
                ))}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Switch
                id="match-partial"
                checked={definition.partialCredit !== false}
                onCheckedChange={(v) => onChangeDefinition({ ...definition, partialCredit: v })}
              />
              <Label htmlFor="match-partial">Enable partial credit per matched pair</Label>
            </div>
          </div>
        );
      }

      case 'ordering': {
        const items = asArr<{ id: string; text: string }>(definition.items);
        const order = asArr<string>(answerKey.order);
        const move = (idx: number, dir: -1 | 1) => {
          const next = [...items];
          const target = idx + dir;
          if (target < 0 || target >= next.length) return;
          [next[idx], next[target]] = [next[target], next[idx]];
          onChangeDefinition({ ...definition, items: next });
          onChangeAnswerKey({ ...answerKey, order: next.map((x) => x.id) });
        };
        return (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="ord-prompt">Prompt</Label>
              <Input
                id="ord-prompt"
                className="min-h-11"
                value={asStr(definition.prompt)}
                onChange={(e) => onChangeDefinition({ ...definition, prompt: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>Correct Order ({order.join(' → ') || 'none'})</Label>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="min-h-11"
                  onClick={() => {
                    const id = `s${items.length + 1}`;
                    const next = [...items, { id, text: '' }];
                    onChangeDefinition({ ...definition, items: next });
                    onChangeAnswerKey({ ...answerKey, order: next.map((x) => x.id) });
                  }}
                >
                  <Plus className="mr-1 h-4 w-4" /> Add step
                </Button>
              </div>
              {items.map((it, idx) => (
                <div key={it.id} className="flex items-center gap-2">
                  <Badge variant="secondary">{idx + 1}</Badge>
                  <Input
                    className="min-h-11 flex-1"
                    value={it.text}
                    aria-label={`Sequence item ${idx + 1}`}
                    onChange={(e) =>
                      onChangeDefinition({
                        ...definition,
                        items: items.map((x, i) => (i === idx ? { ...x, text: e.target.value } : x)),
                      })
                    }
                  />
                  <Button type="button" variant="outline" size="icon" className="min-h-11 min-w-11" aria-label="Move up" onClick={() => move(idx, -1)} disabled={idx === 0}>
                    <ArrowUp className="h-4 w-4" />
                  </Button>
                  <Button type="button" variant="outline" size="icon" className="min-h-11 min-w-11" aria-label="Move down" onClick={() => move(idx, 1)} disabled={idx === items.length - 1}>
                    <ArrowDown className="h-4 w-4" />
                  </Button>
                </div>
              ))}
            </div>
          </div>
        );
      }

      case 'dropdown_blanks': {
        const blanks = asArr<{ id: string; options: string[] }>(definition.blanks);
        const answers = asObj(answerKey.answers) as Record<string, string>;
        return (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="cloze-tpl">Passage template (use {'{{b1}}'}, {'{{b2}}'})</Label>
              <Textarea
                id="cloze-tpl"
                value={asStr(definition.template)}
                onChange={(e) => onChangeDefinition({ ...definition, template: e.target.value })}
                rows={3}
              />
            </div>
            <div className="space-y-2">
              {blanks.map((b, idx) => (
                <div key={b.id} className="grid gap-2 rounded-md border p-3 sm:grid-cols-12">
                  <div className="flex items-center sm:col-span-2">
                    <Badge variant="outline">{`{{${b.id}}}`}</Badge>
                  </div>
                  <Input
                    className="min-h-11 sm:col-span-6"
                    aria-label={`Options for ${b.id}`}
                    placeholder="Comma-separated options"
                    value={b.options.join(', ')}
                    onChange={(e) => {
                      const opts = e.target.value.split(',').map((s) => s.trim()).filter(Boolean);
                      onChangeDefinition({
                        ...definition,
                        blanks: blanks.map((x, i) => (i === idx ? { ...x, options: opts } : x)),
                      });
                    }}
                  />
                  <select
                    className="min-h-11 rounded-md border bg-background px-2 text-sm sm:col-span-4"
                    aria-label={`Expected option for ${b.id}`}
                    value={answers[b.id] ?? ''}
                    onChange={(e) => onChangeAnswerKey({ ...answerKey, answers: { ...answers, [b.id]: e.target.value } })}
                  >
                    <option value="">Correct answer…</option>
                    {b.options.map((opt) => (
                      <option key={opt} value={opt}>{opt}</option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          </div>
        );
      }

      case 'matrix_grid': {
        const rows = asArr<{ id: string; text: string }>(definition.rows);
        const cols = asArr<{ id: string; text: string }>(definition.columns);
        const matrix = asObj(answerKey.matrix) as Record<string, string[]>;
        const multi = Boolean(definition.multiPerRow);
        const toggleCell = (rid: string, cid: string) => {
          const cur = asArr<string>(matrix[rid]);
          const next = multi
            ? cur.includes(cid) ? cur.filter((x) => x !== cid) : [...cur, cid]
            : [cid];
          onChangeAnswerKey({ ...answerKey, matrix: { ...matrix, [rid]: next } });
        };
        return (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="grid-prompt">Prompt</Label>
              <Input id="grid-prompt" className="min-h-11" value={asStr(definition.prompt)} onChange={(e) => onChangeDefinition({ ...definition, prompt: e.target.value })} />
            </div>
            <div className="flex items-center gap-2">
              <Switch id="grid-multi" checked={multi} onCheckedChange={(v) => onChangeDefinition({ ...definition, multiPerRow: v })} />
              <Label htmlFor="grid-multi">Allow multiple selections per row</Label>
            </div>
            <div className="overflow-x-auto rounded-md border">
              <table className="w-full text-sm">
                <thead className="bg-secondary/50">
                  <tr>
                    <th className="p-2 text-left">Row</th>
                    {cols.map((c) => (
                      <th key={c.id} className="p-2 text-center">{c.text || c.id}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id} className="border-t">
                      <td className="p-2 font-medium">{r.text || r.id}</td>
                      {cols.map((c) => {
                        const checked = asArr<string>(matrix[r.id]).includes(c.id);
                        return (
                          <td key={c.id} className="p-2 text-center">
                            <Checkbox
                              checked={checked}
                              onCheckedChange={() => toggleCell(r.id, c.id)}
                              aria-label={`${r.text} — ${c.text}`}
                            />
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );
      }

      case 'regex': {
        const testCases = asArr<{ input: string; shouldMatch: boolean; fullMatch?: boolean; label?: string }>(answerKey.testCases);
        return (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="rx-prompt">Prompt</Label>
              <Input id="rx-prompt" className="min-h-11" value={asStr(definition.prompt)} onChange={(e) => onChangeDefinition({ ...definition, prompt: e.target.value })} />
            </div>
            <div className="grid gap-3 sm:grid-cols-12">
              <div className="space-y-1.5 sm:col-span-9">
                <Label htmlFor="rx-pattern">Reference regex pattern (ReDoS-checked)</Label>
                <Input
                  id="rx-pattern"
                  className="min-h-11 font-mono"
                  value={asStr(answerKey.referencePattern)}
                  onChange={(e) => onChangeAnswerKey({ ...answerKey, referencePattern: e.target.value })}
                />
              </div>
              <div className="space-y-1.5 sm:col-span-3">
                <Label htmlFor="rx-flags">Flags (i/m/s/u)</Label>
                <Input
                  id="rx-flags"
                  className="min-h-11 font-mono"
                  value={asStr(answerKey.flags)}
                  onChange={(e) => onChangeAnswerKey({ ...answerKey, flags: e.target.value })}
                />
              </div>
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>Test Suite</Label>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="min-h-11"
                    onClick={() =>
                      onChangeAnswerKey({
                        ...answerKey,
                        testCases: [...testCases, { input: '', shouldMatch: true, fullMatch: true }],
                      })
                    }
                  >
                    <Plus className="mr-1 h-4 w-4" /> Add case
                  </Button>
                  <Button type="button" size="sm" className="min-h-11" onClick={() => regexValidateMut.mutate()} disabled={regexValidateMut.isPending}>
                    {regexValidateMut.isPending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <ShieldCheck className="mr-1 h-4 w-4" />}
                    Check ReDoS &amp; Run
                  </Button>
                </div>
              </div>
              {testCases.map((tc, idx) => (
                <div key={idx} className="flex flex-wrap items-center gap-2 rounded-md border p-2">
                  <Input
                    className="min-h-11 min-w-[160px] flex-1 font-mono text-xs"
                    aria-label={`Regex test input ${idx + 1}`}
                    value={tc.input}
                    onChange={(e) =>
                      onChangeAnswerKey({
                        ...answerKey,
                        testCases: testCases.map((x, i) => (i === idx ? { ...x, input: e.target.value } : x)),
                      })
                    }
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant={tc.shouldMatch ? 'default' : 'outline'}
                    className="min-h-11"
                    onClick={() =>
                      onChangeAnswerKey({
                        ...answerKey,
                        testCases: testCases.map((x, i) => (i === idx ? { ...x, shouldMatch: !x.shouldMatch } : x)),
                      })
                    }
                  >
                    {tc.shouldMatch ? 'Should match' : 'Must reject'}
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="min-h-11 min-w-11"
                    aria-label={`Remove test case ${idx + 1}`}
                    onClick={() =>
                      onChangeAnswerKey({ ...answerKey, testCases: testCases.filter((_, i) => i !== idx) })
                    }
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              ))}
            </div>
            {regexReport && (
              <div className="rounded-md border p-3 text-xs">
                <div className="flex flex-wrap items-center gap-2 font-medium">
                  {regexReport.safety.safe ? (
                    <Badge className="bg-emerald-600 text-white"><CheckCircle2 className="mr-1 h-3 w-3" /> Safe (risk {regexReport.safety.riskScore})</Badge>
                  ) : (
                    <Badge variant="destructive"><AlertTriangle className="mr-1 h-3 w-3" /> Blocked (risk {regexReport.safety.riskScore})</Badge>
                  )}
                  <span>{regexReport.passedCount}/{regexReport.totalCount} cases passed</span>
                </div>
                {regexReport.safety.reasons.map((r, i) => (
                  <p key={i} className="mt-1 text-destructive">{r}</p>
                ))}
              </div>
            )}
          </div>
        );
      }

      case 'predict_output':
      case 'debug_code':
      case 'complete_code': {
        const codeField = extendedType === 'debug_code' ? 'buggyCode' : extendedType === 'complete_code' ? 'template' : 'code';
        return (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="code-prompt">Prompt</Label>
                <Input id="code-prompt" className="min-h-11" value={asStr(definition.prompt)} onChange={(e) => onChangeDefinition({ ...definition, prompt: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="code-lang">Language</Label>
                <Input id="code-lang" className="min-h-11" value={asStr(definition.language, 'python')} onChange={(e) => onChangeDefinition({ ...definition, language: e.target.value })} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="code-src">{extendedType === 'debug_code' ? 'Starter Buggy Code' : extendedType === 'complete_code' ? 'Code Template ({{s1}}, {{s2}})' : 'Code Snippet'}</Label>
              <Textarea
                id="code-src"
                className="font-mono text-xs"
                rows={7}
                value={asStr(definition[codeField])}
                onChange={(e) => onChangeDefinition({ ...definition, [codeField]: e.target.value })}
              />
            </div>
            {extendedType === 'predict_output' && (
              <div className="space-y-1.5">
                <Label htmlFor="pred-out">Expected outputs (one per line)</Label>
                <Textarea
                  id="pred-out"
                  className="font-mono text-xs"
                  rows={3}
                  value={asArr<string>(answerKey.expectedOutputs).join('\n')}
                  onChange={(e) =>
                    onChangeAnswerKey({
                      ...answerKey,
                      expectedOutputs: e.target.value.split('\n').filter((x) => x.length > 0),
                    })
                  }
                />
              </div>
            )}
          </div>
        );
      }

      case 'web_html_css_js':
        return (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="web-prompt">Prompt</Label>
              <Input id="web-prompt" className="min-h-11" value={asStr(definition.prompt)} onChange={(e) => onChangeDefinition({ ...definition, prompt: e.target.value })} />
            </div>
            <div className="grid gap-3 lg:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="web-html">Starter HTML</Label>
                <Textarea id="web-html" className="font-mono text-xs" rows={6} value={asStr(definition.starterHtml)} onChange={(e) => onChangeDefinition({ ...definition, starterHtml: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="web-css">Starter CSS</Label>
                <Textarea id="web-css" className="font-mono text-xs" rows={6} value={asStr(definition.starterCss)} onChange={(e) => onChangeDefinition({ ...definition, starterCss: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="web-js">Starter JS</Label>
                <Textarea id="web-js" className="font-mono text-xs" rows={6} value={asStr(definition.starterJs)} onChange={(e) => onChangeDefinition({ ...definition, starterJs: e.target.value })} />
              </div>
            </div>
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label>Sandboxed Preview</Label>
                <Badge variant="outline" className="font-mono text-[11px]">sandbox=&quot;allow-scripts&quot; (no allow-same-origin)</Badge>
              </div>
              <iframe
                title="Sandboxed HTML/CSS/JS preview"
                sandbox="allow-scripts"
                referrerPolicy="no-referrer"
                srcDoc={webPreviewDoc}
                className="h-44 w-full rounded-md border bg-white"
              />
            </div>
          </div>
        );

      case 'diagram_drawing': {
        const elements = asArr<Record<string, unknown>>(definition.previewElements);
        const addEl = (el: Record<string, unknown>) =>
          onChangeDefinition({ ...definition, previewElements: [...elements, el] });
        return (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="diag-prompt">Prompt</Label>
              <Input id="diag-prompt" className="min-h-11" value={asStr(definition.prompt)} onChange={(e) => onChangeDefinition({ ...definition, prompt: e.target.value })} />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant="outline" className="min-h-11" onClick={() => addEl({ type: 'rect', x: 30 + (elements.length * 25) % 300, y: 50, width: 90, height: 50, label: `Node ${elements.length + 1}` })}>
                <Square className="mr-1.5 h-4 w-4" /> Add Box
              </Button>
              <Button type="button" size="sm" variant="outline" className="min-h-11" onClick={() => addEl({ type: 'circle', cx: 80 + (elements.length * 35) % 320, cy: 140, r: 28, label: `C${elements.length + 1}` })}>
                <Circle className="mr-1.5 h-4 w-4" /> Add Circle
              </Button>
              <Button type="button" size="sm" variant="outline" className="min-h-11" onClick={() => addEl({ type: 'arrow', x1: 120, y1: 75, x2: 240, y2: 75 })}>
                <MoveRight className="mr-1.5 h-4 w-4" /> Add Arrow
              </Button>
              <Button type="button" size="sm" variant="ghost" className="min-h-11" onClick={() => onChangeDefinition({ ...definition, previewElements: [] })}>
                Clear canvas
              </Button>
            </div>
            <svg viewBox="0 0 560 220" className="w-full rounded-md border bg-white" role="img" aria-label="Vector SVG diagram authoring canvas">
              <defs>
                <marker id="w4-arrow" markerWidth="8" markerHeight="8" refX="7" refY="3" orient="auto">
                  <path d="M0,0 L0,6 L8,3 z" fill="#1e293b" />
                </marker>
              </defs>
              {elements.map((el, i) => {
                if (el.type === 'rect') {
                  return (
                    <g key={i}>
                      <rect x={Number(el.x)} y={Number(el.y)} width={Number(el.width)} height={Number(el.height)} rx={6} fill="#eff6ff" stroke="#1e293b" strokeWidth={1.5} />
                      {el.label ? <text x={Number(el.x) + Number(el.width) / 2} y={Number(el.y) + Number(el.height) / 2 + 4} textAnchor="middle" fontSize="11" fill="#0f172a">{String(el.label)}</text> : null}
                    </g>
                  );
                }
                if (el.type === 'circle') {
                  return (
                    <g key={i}>
                      <circle cx={Number(el.cx)} cy={Number(el.cy)} r={Number(el.r)} fill="#f0fdf4" stroke="#166534" strokeWidth={1.5} />
                      {el.label ? <text x={Number(el.cx)} y={Number(el.cy) + 4} textAnchor="middle" fontSize="11" fill="#0f172a">{String(el.label)}</text> : null}
                    </g>
                  );
                }
                return <line key={i} x1={Number(el.x1)} y1={Number(el.y1)} x2={Number(el.x2)} y2={Number(el.y2)} stroke="#1e293b" strokeWidth={2} markerEnd="url(#w4-arrow)" />;
              })}
            </svg>
          </div>
        );
      }

      case 'graph_plotting': {
        const pts = asArr<{ x: number; y: number }>(answerKey.expectedPoints);
        const handlePlotClick = (e: MouseEvent<SVGSVGElement>) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const px = (e.clientX - rect.left) / rect.width;
          const py = (e.clientY - rect.top) / rect.height;
          const x = Math.round((px * 10 - 5) * 2) / 2;
          const y = Math.round(((1 - py) * 10 - 5) * 2) / 2;
          onChangeAnswerKey({ ...answerKey, expectedPoints: [...pts, { x, y }] });
        };
        return (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="gp-prompt">Prompt</Label>
              <Input id="gp-prompt" className="min-h-11" value={asStr(definition.prompt)} onChange={(e) => onChangeDefinition({ ...definition, prompt: e.target.value })} />
            </div>
            <p className="text-xs text-muted-foreground">Click on the grid (-5 to 5) to add expected target coordinate points.</p>
            <svg viewBox="0 0 240 240" onClick={handlePlotClick} className="w-full max-w-xs cursor-crosshair rounded-md border bg-white" role="img" aria-label="Coordinate grid for expected points">
              {Array.from({ length: 11 }).map((_, i) => (
                <g key={i}>
                  <line x1={i * 24} y1={0} x2={i * 24} y2={240} stroke={i === 5 ? '#334155' : '#e2e8f0'} strokeWidth={i === 5 ? 1.5 : 1} />
                  <line x1={0} y1={i * 24} x2={240} y2={i * 24} stroke={i === 5 ? '#334155' : '#e2e8f0'} strokeWidth={i === 5 ? 1.5 : 1} />
                </g>
              ))}
              {pts.map((p, i) => (
                <circle key={i} cx={(p.x + 5) * 24} cy={(5 - p.y) * 24} r={5} fill="#2563eb" />
              ))}
            </svg>
            <div className="flex flex-wrap gap-1.5">
              {pts.map((p, i) => (
                <Badge key={i} variant="secondary" className="gap-1 font-mono">
                  ({p.x}, {p.y})
                  <button
                    type="button"
                    aria-label={`Remove point ${p.x}, ${p.y}`}
                    onClick={() => onChangeAnswerKey({ ...answerKey, expectedPoints: pts.filter((_, idx) => idx !== i) })}
                  >
                    ×
                  </button>
                </Badge>
              ))}
            </div>
          </div>
        );
      }

      case 'drag_drop': {
        const items = asArr<{ id: string; text: string }>(definition.items);
        const buckets = asArr<{ id: string; label: string }>(definition.buckets);
        const keyBuckets = asObj(answerKey.buckets) as Record<string, string[]>;
        const assignItem = (itemId: string, targetBucketId: string) => {
          const next: Record<string, string[]> = {};
          for (const b of buckets) {
            next[b.id] = asArr<string>(keyBuckets[b.id]).filter((id) => id !== itemId);
          }
          if (targetBucketId) next[targetBucketId] = [...(next[targetBucketId] ?? []), itemId];
          onChangeAnswerKey({ ...answerKey, buckets: next });
        };
        const currentBucketOf = (itemId: string) =>
          buckets.find((b) => asArr<string>(keyBuckets[b.id]).includes(itemId))?.id ?? '';
        return (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="dd-prompt">Prompt</Label>
              <Input id="dd-prompt" className="min-h-11" value={asStr(definition.prompt)} onChange={(e) => onChangeDefinition({ ...definition, prompt: e.target.value })} />
            </div>
            <div className="space-y-2">
              <Label>Assign each item to its expected bucket</Label>
              {items.map((it, idx) => (
                <div key={it.id} className="flex flex-wrap items-center gap-2">
                  <Input
                    className="min-h-11 flex-1"
                    value={it.text}
                    aria-label={`Draggable item ${it.id}`}
                    onChange={(e) =>
                      onChangeDefinition({
                        ...definition,
                        items: items.map((x, i) => (i === idx ? { ...x, text: e.target.value } : x)),
                      })
                    }
                  />
                  <select
                    className="min-h-11 rounded-md border bg-background px-2 text-sm"
                    aria-label={`Expected bucket for ${it.text}`}
                    value={currentBucketOf(it.id)}
                    onChange={(e) => assignItem(it.id, e.target.value)}
                  >
                    <option value="">Select bucket…</option>
                    {buckets.map((b) => (
                      <option key={b.id} value={b.id}>{b.label}</option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          </div>
        );
      }

      case 'circuit_simulation': {
        const inputs = asArr<string>(definition.inputs);
        const expectedOutputs = asArr<number>(answerKey.expectedOutputs);
        return (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="cir-prompt">Prompt</Label>
              <Input id="cir-prompt" className="min-h-11" value={asStr(definition.prompt)} onChange={(e) => onChangeDefinition({ ...definition, prompt: e.target.value })} />
            </div>
            <div className="space-y-2">
              <Label>Expected Truth Table ({inputs.join(', ')} → Out)</Label>
              <div className="grid max-w-md grid-cols-3 gap-2 rounded-md border p-3 text-xs">
                {expectedOutputs.map((val, rowIdx) => (
                  <button
                    key={rowIdx}
                    type="button"
                    className="min-h-11 rounded border bg-secondary/50 px-2 font-mono hover:bg-secondary"
                    onClick={() =>
                      onChangeAnswerKey({
                        ...answerKey,
                        expectedOutputs: expectedOutputs.map((x, i) => (i === rowIdx ? (x === 1 ? 0 : 1) : x)),
                      })
                    }
                  >
                    Row {rowIdx.toString(2).padStart(inputs.length || 2, '0')} → <strong>{val}</strong>
                  </button>
                ))}
              </div>
            </div>
          </div>
        );
      }

      case 'spreadsheet_task':
        return (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="ss-prompt">Prompt</Label>
              <Input id="ss-prompt" className="min-h-11" value={asStr(definition.prompt)} onChange={(e) => onChangeDefinition({ ...definition, prompt: e.target.value })} />
            </div>
            <Card className="bg-secondary/30">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">Safe Formula Checker (no eval)</CardTitle>
                <CardDescription className="text-xs">Test Excel-style formulas against initialCells on the server.</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap items-end gap-2">
                <div className="w-24 space-y-1">
                  <Label htmlFor="ss-ref">Cell</Label>
                  <Input id="ss-ref" className="min-h-11 font-mono" value={formulaTarget} onChange={(e) => setFormulaTarget(e.target.value)} />
                </div>
                <div className="min-w-[180px] flex-1 space-y-1">
                  <Label htmlFor="ss-expr">Formula</Label>
                  <Input id="ss-expr" className="min-h-11 font-mono" value={formulaExpr} onChange={(e) => setFormulaExpr(e.target.value)} />
                </div>
                <Button type="button" className="min-h-11" onClick={() => formulaEvalMut.mutate()} disabled={formulaEvalMut.isPending}>
                  Evaluate
                </Button>
                {formulaResult && (
                  <p className="w-full font-mono text-xs">
                    {formulaResult.ok ? `Result: ${String(formulaResult.value)}` : `Error: ${formulaResult.error}`}
                  </p>
                )}
              </CardContent>
            </Card>
          </div>
        );

      default:
        return (
          <div className="rounded-md border border-dashed p-3 text-xs text-muted-foreground">
            Use the structured JSON specification editors below to configure <strong>{extendedType}</strong> fields (definition &amp; staff-only answer key).
          </div>
        );
    }
  };

  const specializedTypes = new Set([
    'assertion_reason',
    'matching',
    'ordering',
    'dropdown_blanks',
    'matrix_grid',
    'regex',
    'predict_output',
    'debug_code',
    'complete_code',
    'web_html_css_js',
    'diagram_drawing',
    'graph_plotting',
    'drag_drop',
    'circuit_simulation',
    'spreadsheet_task',
  ]);

  const forceJson = showRawJson || !specializedTypes.has(extendedType);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-medium">Type Configuration</span>
        {specializedTypes.has(extendedType) && (
          <div className="flex items-center gap-2">
            <Switch id="toggle-raw-json" checked={showRawJson} onCheckedChange={setShowRawJson} />
            <Label htmlFor="toggle-raw-json" className="text-xs">Show raw JSON</Label>
          </div>
        )}
      </div>

      {renderSpecialized()}

      {forceJson && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="raw-def-json">Definition JSON (student-safe after stripping)</Label>
            <Textarea
              id="raw-def-json"
              rows={9}
              className="font-mono text-xs"
              aria-invalid={Boolean(rawDefError)}
              aria-describedby={rawDefError ? 'raw-def-err' : undefined}
              defaultValue={JSON.stringify(definition, null, 2)}
              key={`def-${extendedType}-${JSON.stringify(definition).length}`}
              onBlur={(e) => handleRawDef(e.target.value)}
            />
            {rawDefError && <p id="raw-def-err" className="text-xs text-destructive">{rawDefError}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="raw-key-json">Answer Key JSON (Staff Only — RLS protected)</Label>
            <Textarea
              id="raw-key-json"
              rows={9}
              className="font-mono text-xs"
              aria-invalid={Boolean(rawKeyError)}
              aria-describedby={rawKeyError ? 'raw-key-err' : undefined}
              defaultValue={JSON.stringify(answerKey, null, 2)}
              key={`key-${extendedType}-${JSON.stringify(answerKey).length}`}
              onBlur={(e) => handleRawKey(e.target.value)}
            />
            {rawKeyError && <p id="raw-key-err" className="text-xs text-destructive">{rawKeyError}</p>}
          </div>
        </div>
      )}
    </div>
  );
}
