import { useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  AlertTriangle,
  CheckCircle2,
  FlaskConical,
  Loader2,
  Play,
  Plus,
  Save,
  Search,
  Trash2,
} from 'lucide-react';
import { api, del, patch, post } from '@/api/client';
import { EmptyState, ErrorNote, PageHeader, formatDateTime } from '@/components/common';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { useOrg } from '@/context/CampusContext';
import { CodingImportPanel } from '@/components/questions/CodingImportPanel';
import { ParametricPanel } from '@/components/questions/ParametricPanel';
import { StructuredTypeEditor } from '@/components/questions/StructuredTypeEditor';
import {
  CATEGORY_LABELS,
  tryParseJsonObject,
  type CatalogQuestionType,
  type ExtendedCategory,
  type SavedExtendedSpec,
  type ScoreResult,
  type ValidationIssue,
} from '@/components/questions/types';

function StudioSkeleton() {
  return (
    <div className="space-y-3" role="status" aria-label="Loading question type studio">
      <div className="h-12 animate-pulse rounded-lg border bg-card/70" />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="h-28 animate-pulse rounded-lg border bg-card/70" />
        ))}
      </div>
    </div>
  );
}

export default function QuestionTypeStudio() {
  const { orgId } = useParams();
  const qc = useQueryClient();
  const { can } = useOrg(orgId);
  const canAuthor = can('content.create') || can('assessments.create');

  const [tab, setTab] = useState<'studio' | 'specs' | 'parametric' | 'coding'>('studio');
  const [categoryFilter, setCategoryFilter] = useState<ExtendedCategory | 'all'>('all');
  const [catalogSearch, setCatalogSearch] = useState('');
  const [specSearch, setSpecSearch] = useState('');

  // Active draft editor state
  const [editingSpecId, setEditingSpecId] = useState<string | null>(null);
  const [selectedType, setSelectedType] = useState<string>('assertion_reason');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [marks, setMarks] = useState('4');
  const [negativeMarks, setNegativeMarks] = useState('0');
  const [definition, setDefinition] = useState<Record<string, unknown>>({});
  const [answerKey, setAnswerKey] = useState<Record<string, unknown>>({});
  const [parametricTemplate, setParametricTemplate] = useState<Record<string, unknown> | null>(null);
  const [studentAnswerText, setStudentAnswerText] = useState('{}');
  const [answerJsonErr, setAnswerJsonErr] = useState<string | null>(null);
  const [dryRunResult, setDryRunResult] = useState<{
    score: ScoreResult;
    defValidation?: { valid: boolean; issues: ValidationIssue[] };
    answerValidation: { valid: boolean; issues: ValidationIssue[] };
  } | null>(null);

  const catalogQuery = useQuery({
    queryKey: ['ext-qt-catalog', orgId],
    queryFn: () => api<{ types: CatalogQuestionType[]; total: number; note: string }>(`/orgs/${orgId}/question-types/catalog`),
    enabled: Boolean(orgId),
  });

  const specsQuery = useQuery({
    queryKey: ['ext-qt-specs', orgId, specSearch],
    queryFn: () =>
      api<{ specs: SavedExtendedSpec[] }>(
        `/orgs/${orgId}/question-types/specs${specSearch.trim() ? `?q=${encodeURIComponent(specSearch.trim())}` : ''}`
      ),
    enabled: Boolean(orgId),
  });

  const types = catalogQuery.data?.types ?? [];
  const activeMeta = useMemo(
    () => types.find((t) => t.type === selectedType) ?? types[0] ?? null,
    [types, selectedType]
  );

  const filteredTypes = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    return types.filter((t) => {
      if (categoryFilter !== 'all' && t.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        t.label.toLowerCase().includes(q) ||
        t.type.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q)
      );
    });
  }, [types, categoryFilter, catalogSearch]);

  const loadTemplateForType = (meta: CatalogQuestionType) => {
    setEditingSpecId(null);
    setSelectedType(meta.type);
    setTitle(`${meta.shortLabel} Draft`);
    setBody(String(meta.sampleDefinition.prompt ?? meta.description));
    setDefinition(structuredClone(meta.sampleDefinition));
    setAnswerKey(structuredClone(meta.sampleAnswerKey));
    setStudentAnswerText(JSON.stringify(meta.sampleStudentAnswer, null, 2));
    setParametricTemplate(null);
    setDryRunResult(null);
    setAnswerJsonErr(null);
  };

  const loadSavedSpec = (spec: SavedExtendedSpec) => {
    const meta = types.find((t) => t.type === spec.extendedType);
    setEditingSpecId(spec.id);
    setSelectedType(spec.extendedType);
    setTitle(spec.title ?? '');
    setBody(spec.body ?? '');
    setMarks(String(spec.marks ?? 4));
    setNegativeMarks(String(spec.negativeMarks ?? 0));
    setDefinition(structuredClone(spec.definition));
    setAnswerKey(structuredClone(spec.answerKey));
    setParametricTemplate(spec.parametricTemplate);
    setStudentAnswerText(JSON.stringify(meta?.sampleStudentAnswer ?? {}, null, 2));
    setDryRunResult(null);
    setAnswerJsonErr(null);
    setTab('studio');
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      const m = Number(marks);
      const neg = Number(negativeMarks);
      if (editingSpecId) {
        return patch<SavedExtendedSpec>(`/orgs/${orgId}/question-types/specs/${editingSpecId}`, {
          extendedType: selectedType,
          definition,
          answerKey,
          parametricTemplate,
        });
      }
      return post<SavedExtendedSpec>(`/orgs/${orgId}/question-types/specs`, {
        createQuestion: {
          title: title.trim() || null,
          body: body.trim() || String(definition.prompt ?? activeMeta?.label ?? 'Draft question'),
          marks: Number.isFinite(m) ? m : 4,
          negativeMarks: Number.isFinite(neg) ? neg : 0,
        },
        extendedType: selectedType,
        definition,
        answerKey,
        parametricTemplate,
      });
    },
    onSuccess: (saved) => {
      setEditingSpecId(saved.id);
      qc.invalidateQueries({ queryKey: ['ext-qt-specs', orgId] });
      toast.success(editingSpecId ? 'Extended spec updated (draft only).' : 'Saved draft extended spec.');
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => del(`/orgs/${orgId}/question-types/specs/${id}`),
    onSuccess: (_data, id) => {
      if (editingSpecId === id) setEditingSpecId(null);
      qc.invalidateQueries({ queryKey: ['ext-qt-specs', orgId] });
      toast.success('Deleted extended question spec.');
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const dryRunMutation = useMutation({
    mutationFn: async () => {
      const parsed = tryParseJsonObject(studentAnswerText);
      if (!parsed.ok) {
        setAnswerJsonErr(parsed.error);
        throw new Error(parsed.error);
      }
      setAnswerJsonErr(null);
      if (editingSpecId) {
        return post<{ score: ScoreResult; answerValidation: { valid: boolean; issues: ValidationIssue[] } }>(
          `/orgs/${orgId}/question-types/specs/${editingSpecId}/test-score`,
          { studentAnswer: parsed.value, maxMarks: Number(marks) || 4, negativeMarks: Number(negativeMarks) || 0 }
        );
      }
      return post<{
        defValidation: { valid: boolean; issues: ValidationIssue[] };
        answerValidation: { valid: boolean; issues: ValidationIssue[] };
        score: ScoreResult;
      }>(`/orgs/${orgId}/question-types/dry-run-score`, {
        extendedType: selectedType,
        definition,
        answerKey,
        studentAnswer: parsed.value,
        maxMarks: Number(marks) || 4,
        negativeMarks: Number(negativeMarks) || 0,
      });
    },
    onSuccess: (data) => setDryRunResult(data),
    onError: (err: Error) => toast.error(err.message),
  });

  if (!orgId) return null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Question Type Studio"
        description="Author extended question types, test deterministic safe graders, generate seeded parametric variants, and bulk-import coding problems."
        actions={
          <Badge variant="outline" className="gap-1.5 border-amber-500/50 bg-amber-50 px-3 py-1.5 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
            <AlertTriangle className="h-3.5 w-3.5" />
            Draft only — student web player pending
          </Badge>
        }
      />

      {catalogQuery.isLoading ? (
        <StudioSkeleton />
      ) : catalogQuery.error ? (
        <ErrorNote error={catalogQuery.error} onRetry={() => catalogQuery.refetch()} />
      ) : (
        <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)} className="space-y-4">
          <TabsList className="flex h-auto flex-wrap justify-start gap-1">
            <TabsTrigger value="studio" className="min-h-11">Authoring Studio ({types.length})</TabsTrigger>
            <TabsTrigger value="specs" className="min-h-11">
              Saved Drafts ({specsQuery.data?.specs.length ?? 0})
            </TabsTrigger>
            <TabsTrigger value="parametric" className="min-h-11">Parametric Variants</TabsTrigger>
            <TabsTrigger value="coding" className="min-h-11">Coding CSV Import</TabsTrigger>
          </TabsList>

          {/* ── Tab 1: Authoring Studio ── */}
          <TabsContent value="studio" className="space-y-4">
            <div className="grid gap-4 lg:grid-cols-12">
              {/* Left: Catalog Picker */}
              <Card className="lg:col-span-4">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base">Extended Type Catalog</CardTitle>
                  <CardDescription className="text-xs">
                    All {types.length} specs stay unpublishable until wired into learner UI.
                  </CardDescription>
                  <div className="relative mt-2">
                    <Search className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-muted-foreground" />
                    <Input
                      className="min-h-11 pl-9"
                      placeholder="Filter types…"
                      aria-label="Filter extended question types"
                      value={catalogSearch}
                      onChange={(e) => setCatalogSearch(e.target.value)}
                    />
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {(['all', 'objective', 'written_visual', 'technical', 'interactive'] as const).map((cat) => (
                      <Button
                        key={cat}
                        type="button"
                        size="sm"
                        variant={categoryFilter === cat ? 'default' : 'outline'}
                        className="min-h-11 text-xs"
                        onClick={() => setCategoryFilter(cat)}
                      >
                        {cat === 'all' ? 'All' : CATEGORY_LABELS[cat]}
                      </Button>
                    ))}
                  </div>
                </CardHeader>
                <CardContent className="max-h-[540px] space-y-1.5 overflow-y-auto">
                  {filteredTypes.map((meta) => {
                    const active = meta.type === selectedType;
                    return (
                      <button
                        key={meta.type}
                        type="button"
                        onClick={() => loadTemplateForType(meta)}
                        className={`w-full rounded-md border p-3 text-left transition ${
                          active ? 'border-primary bg-primary/5' : 'hover:bg-secondary/50'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <span className="text-sm font-medium">{meta.label}</span>
                          <Badge variant="outline" className="text-[10px]">
                            Draft only
                          </Badge>
                        </div>
                        <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{meta.description}</p>
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          <Badge variant="secondary" className="text-[10px]">
                            {CATEGORY_LABELS[meta.category]}
                          </Badge>
                          {meta.supportsPartialCredit && (
                            <Badge variant="outline" className="text-[10px]">Partial</Badge>
                          )}
                        </div>
                      </button>
                    );
                  })}
                  {filteredTypes.length === 0 && (
                    <p className="py-6 text-center text-xs text-muted-foreground">No question types match your filter.</p>
                  )}
                </CardContent>
              </Card>

              {/* Right: Editor & Dry-Run Grader */}
              <div className="space-y-4 lg:col-span-8">
                <Card>
                  <CardHeader>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <CardTitle className="flex flex-wrap items-center gap-2 text-base">
                          {activeMeta?.label ?? 'Select a Question Type'}
                          <Badge variant="outline" className="border-amber-500/50 text-amber-800 dark:text-amber-200">
                            Draft only — student web player pending
                          </Badge>
                        </CardTitle>
                        <CardDescription className="mt-1 text-xs">
                          {activeMeta?.description}
                        </CardDescription>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {activeMeta && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="min-h-11"
                            onClick={() => loadTemplateForType(activeMeta)}
                          >
                            <Plus className="mr-1 h-4 w-4" /> Reset sample
                          </Button>
                        )}
                        <Button
                          type="button"
                          size="sm"
                          className="min-h-11"
                          onClick={() => saveMutation.mutate()}
                          disabled={!canAuthor || saveMutation.isPending || Object.keys(definition).length === 0}
                        >
                          {saveMutation.isPending ? (
                            <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                          ) : (
                            <Save className="mr-1.5 h-4 w-4" />
                          )}
                          {editingSpecId ? 'Update Draft Spec' : 'Save Draft Spec'}
                        </Button>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="grid gap-3 sm:grid-cols-12">
                      <div className="space-y-1.5 sm:col-span-6">
                        <Label htmlFor="qt-title">Draft Title</Label>
                        <Input id="qt-title" className="min-h-11" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. OSI Layer Ordering" />
                      </div>
                      <div className="space-y-1.5 sm:col-span-3">
                        <Label htmlFor="qt-marks">Marks</Label>
                        <Input id="qt-marks" type="number" step="0.5" min="0" className="min-h-11" value={marks} onChange={(e) => setMarks(e.target.value)} />
                      </div>
                      <div className="space-y-1.5 sm:col-span-3">
                        <Label htmlFor="qt-neg">Negative Marks</Label>
                        <Input id="qt-neg" type="number" step="0.25" min="0" className="min-h-11" value={negativeMarks} onChange={(e) => setNegativeMarks(e.target.value)} />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="qt-body">Question Stem (Question Bank Backing Row)</Label>
                      <Textarea id="qt-body" rows={2} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Displayed in bank listings and summaries." />
                    </div>

                    <StructuredTypeEditor
                      orgId={orgId}
                      extendedType={selectedType}
                      definition={definition}
                      answerKey={answerKey}
                      onChangeDefinition={setDefinition}
                      onChangeAnswerKey={setAnswerKey}
                    />
                  </CardContent>
                </Card>

                {/* Live Dry-Run Deterministic Grader */}
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-base">
                      <FlaskConical className="h-4 w-4" />
                      Live Dry-Run Grader Tester
                    </CardTitle>
                    <CardDescription className="text-xs">
                      {activeMeta?.answerSchemaSpec.summary}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="dry-run-ans">Sample Student Answer JSON</Label>
                      <Textarea
                        id="dry-run-ans"
                        rows={5}
                        className="font-mono text-xs"
                        aria-invalid={Boolean(answerJsonErr)}
                        aria-describedby={answerJsonErr ? 'dry-run-err' : undefined}
                        value={studentAnswerText}
                        onChange={(e) => setStudentAnswerText(e.target.value)}
                      />
                      {answerJsonErr && <p id="dry-run-err" className="text-xs text-destructive">{answerJsonErr}</p>}
                    </div>
                    <Button
                      type="button"
                      className="min-h-11"
                      onClick={() => dryRunMutation.mutate()}
                      disabled={dryRunMutation.isPending}
                    >
                      {dryRunMutation.isPending ? (
                        <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                      ) : (
                        <Play className="mr-1.5 h-4 w-4" />
                      )}
                      Run Safe Grader
                    </Button>

                    {dryRunResult && (
                      <div className="space-y-2 rounded-md border bg-secondary/40 p-3 text-sm">
                        <div className="flex flex-wrap items-center gap-2">
                          {dryRunResult.score.pending ? (
                            <Badge variant="outline">Pending manual review</Badge>
                          ) : dryRunResult.score.isCorrect ? (
                            <Badge className="bg-emerald-600 text-white">
                              <CheckCircle2 className="mr-1 h-3.5 w-3.5" /> Correct
                            </Badge>
                          ) : (
                            <Badge variant="destructive">Incorrect / Partial</Badge>
                          )}
                          <span className="font-mono font-medium">
                            {dryRunResult.score.marksAwarded} / {dryRunResult.score.maxMarks} marks
                          </span>
                          <span className="text-xs text-muted-foreground">
                            ratio: {dryRunResult.score.ratio}
                          </span>
                        </div>
                        {dryRunResult.score.feedback && (
                          <p className="text-xs text-muted-foreground">{dryRunResult.score.feedback}</p>
                        )}
                        {dryRunResult.answerValidation.issues.length > 0 && (
                          <div className="text-xs text-destructive">
                            {dryRunResult.answerValidation.issues.map((iss, i) => (
                              <p key={i}>
                                {iss.path}: {iss.message}
                              </p>
                            ))}
                          </div>
                        )}
                        {dryRunResult.score.breakdown && (
                          <pre className="overflow-x-auto rounded border bg-card p-2 font-mono text-[11px]">
                            {JSON.stringify(dryRunResult.score.breakdown, null, 2)}
                          </pre>
                        )}
                      </div>
                    )}
                  </CardContent>
                </Card>
              </div>
            </div>
          </TabsContent>

          {/* ── Tab 2: Saved Draft Specs ── */}
          <TabsContent value="specs" className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[220px] flex-1">
                <Search className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-muted-foreground" />
                <Input
                  className="min-h-11 pl-9"
                  placeholder="Search saved extended specs…"
                  aria-label="Search saved extended specs"
                  value={specSearch}
                  onChange={(e) => setSpecSearch(e.target.value)}
                />
              </div>
            </div>

            {specsQuery.isLoading ? (
              <StudioSkeleton />
            ) : specsQuery.error ? (
              <ErrorNote error={specsQuery.error} onRetry={() => specsQuery.refetch()} />
            ) : (specsQuery.data?.specs.length ?? 0) === 0 ? (
              <EmptyState title="No extended question drafts yet">
                Pick any of the {types.length} question types in the Authoring Studio tab and save a draft spec.
              </EmptyState>
            ) : (
              <div className="grid gap-3 md:grid-cols-2">
                {specsQuery.data!.specs.map((spec) => (
                  <Card key={spec.id}>
                    <CardHeader className="pb-2">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <CardTitle className="text-base">
                            {spec.title || spec.bankCode || spec.extendedType}
                          </CardTitle>
                          <CardDescription className="text-xs">
                            Updated {formatDateTime(spec.updatedAt)} · {spec.marks ?? 0} marks
                          </CardDescription>
                        </div>
                        <div className="flex flex-wrap gap-1">
                          <Badge variant="secondary">{spec.extendedType}</Badge>
                          <Badge variant="outline" className="border-amber-500/50 text-[10px]">Draft only</Badge>
                        </div>
                      </div>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      <p className="line-clamp-2 text-xs text-muted-foreground">{spec.body}</p>
                      <div className="flex flex-wrap gap-2">
                        <Button type="button" size="sm" variant="outline" className="min-h-11" onClick={() => loadSavedSpec(spec)}>
                          Open in Studio
                        </Button>
                        {canAuthor && (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="min-h-11 text-destructive"
                            aria-label={`Delete spec ${spec.title || spec.id}`}
                            onClick={() => deleteMutation.mutate(spec.id)}
                          >
                            <Trash2 className="mr-1 h-4 w-4" /> Delete
                          </Button>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </TabsContent>

          {/* ── Tab 3: Parametric Variants ── */}
          <TabsContent value="parametric">
            <ParametricPanel orgId={orgId} onUseTemplate={(tpl) => setParametricTemplate(tpl)} />
          </TabsContent>

          {/* ── Tab 4: Coding CSV Import ── */}
          <TabsContent value="coding">
            <CodingImportPanel orgId={orgId} canAuthor={canAuthor} />
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}
