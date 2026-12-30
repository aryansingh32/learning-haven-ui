import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ArrowLeft, Copy, FileStack, Plus, Search, Sliders } from 'lucide-react';
import { api, patch, post } from '@/api/client';
import { EmptyState, ErrorNote, Field, formatDateTime, Loading, PageHeader, StatStrip, toLocalInput } from '@/components/common';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { AudienceTab } from '@/components/examBuilder/AudienceTab';
import { DetailsTab } from '@/components/examBuilder/DetailsTab';
import { RulesTab } from '@/components/examBuilder/RulesTab';
import { SaveTemplateDialog } from '@/components/examBuilder/SaveTemplateDialog';
import { StateBar } from '@/components/examBuilder/StateBar';
import { StructureTab } from '@/components/examBuilder/StructureTab';
import {
  EXAM_TYPE_OPTIONS,
  SELECT_CLS,
  STATE_META,
  type BuilderMeta,
  type ExamDetail,
  type ExamPreset,
  type ExamPresetDef,
  type ExamRecord,
  type ExamState,
  type ExamType,
  type ExtendedEligibility,
} from '@/components/examBuilder/types';

export default function ExamBuilder() {
  const { orgId, examId: routeExamId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedId = routeExamId ?? searchParams.get('id') ?? null;

  if (!orgId) return null;
  if (selectedId) {
    return (
      <ExamEditorView
        orgId={orgId}
        examId={selectedId}
        onBack={() => setSearchParams({}, { replace: true })}
      />
    );
  }
  return <ExamListView orgId={orgId} onOpenExam={(id) => setSearchParams({ id })} />;
}

function ExamListView({ orgId, onOpenExam }: { orgId: string; onOpenExam: (id: string) => void }) {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [stateFilter, setStateFilter] = useState('');
  const [presetFilter, setPresetFilter] = useState('');
  const [includeArchived, setIncludeArchived] = useState(false);
  const [creating, setCreating] = useState(false);

  const queryStr = new URLSearchParams({
    ...(stateFilter ? { state: stateFilter } : {}),
    ...(presetFilter ? { preset: presetFilter } : {}),
    ...(search.trim() ? { search: search.trim() } : {}),
    ...(includeArchived ? { includeArchived: 'true' } : {}),
  }).toString();

  const exams = useQuery({
    queryKey: ['exam-builder-exams', orgId, queryStr],
    queryFn: () => api<ExamRecord[]>(`/orgs/${orgId}/exam-builder/exams${queryStr ? `?${queryStr}` : ''}`),
  });
  const presets = useQuery({
    queryKey: ['exam-builder-presets', orgId],
    queryFn: () => api<ExamPresetDef[]>(`/orgs/${orgId}/exam-builder/presets`),
  });
  const meta = useQuery({
    queryKey: ['exam-builder-meta', orgId],
    queryFn: () => api<BuilderMeta>(`/orgs/${orgId}/exam-builder/meta`),
  });

  const duplicate = useMutation({
    mutationFn: ({ id, examType, parentExamId, title }: { id: string; examType?: ExamType; parentExamId?: string; title?: string }) =>
      post<ExamRecord>(`/orgs/${orgId}/exam-builder/exams/${id}/duplicate`, {
        title,
        examType,
        parentExamId,
        includeAudiences: true,
      }),
    onSuccess: (created) => {
      toast.success(`Created "${created.title}"`);
      qc.invalidateQueries({ queryKey: ['exam-builder-exams', orgId] });
      onOpenExam(created.id);
    },
    onError: (e) => toast.error(e.message),
  });

  const list = exams.data ?? [];
  const draftCount = list.filter((e) => e.examState === 'draft').length;
  const reviewCount = list.filter((e) => e.examState === 'in_review').length;
  const liveCount = list.filter((e) => e.examState === 'published' || e.examState === 'active').length;

  return (
    <>
      <PageHeader
        title="Exam Builder"
        description="Configure formal exams, homework, labs, or placement mocks with multi-target audiences, attendance/CGPA gates, section pools, grace windows, and approval workflows."
        docsSection="quick-vs-full"
        actions={
          <>
            <Button variant="outline" className="min-h-10" asChild>
              <Link to={`/o/${orgId}/exam-templates`}><FileStack className="mr-2 h-4 w-4" /> Templates</Link>
            </Button>
            <Button className="min-h-10" onClick={() => setCreating(true)}>
              <Plus className="mr-2 h-4 w-4" /> New Exam
            </Button>
          </>
        }
      />

      <div className="mb-6">
        <StatStrip
          items={[
            { label: 'Total exams', value: list.length },
            { label: 'Drafts', value: draftCount },
            { label: 'Awaiting approval', value: reviewCount, tone: reviewCount > 0 ? 'warning' : undefined },
            { label: 'Published / Active', value: liveCount },
          ]}
        />
      </div>

      {/* Filters */}
      <div className="mb-4 grid gap-3 rounded-lg border bg-card p-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            aria-label="Search exams"
            className="min-h-11 pl-9"
            placeholder="Search by title…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <select aria-label="Filter by state" className={SELECT_CLS} value={stateFilter} onChange={(e) => setStateFilter(e.target.value)}>
          <option value="">All states</option>
          {(Object.keys(STATE_META) as ExamState[]).map((s) => (
            <option key={s} value={s}>{STATE_META[s].label}</option>
          ))}
        </select>
        <select aria-label="Filter by preset" className={SELECT_CLS} value={presetFilter} onChange={(e) => setPresetFilter(e.target.value)}>
          <option value="">All presets</option>
          {(presets.data ?? []).map((p) => (
            <option key={p.id} value={p.id}>{p.label}</option>
          ))}
        </select>
        <label className="flex min-h-11 cursor-pointer items-center gap-2.5 px-2 text-sm">
          <input type="checkbox" className="h-4 w-4 accent-primary" checked={includeArchived} onChange={(e) => setIncludeArchived(e.target.checked)} />
          <span>Show archived</span>
        </label>
      </div>

      {exams.error && !exams.data ? (
        <ErrorNote error={exams.error} onRetry={() => void exams.refetch()} retrying={exams.isFetching} />
      ) : exams.isLoading ? (
        <div className="space-y-2">
          {[0, 1, 2].map((i) => <div key={i} className="h-16 animate-pulse rounded-lg bg-muted" />)}
        </div>
      ) : list.length === 0 ? (
        <EmptyState
          title="No exams configured yet"
          action={<Button className="min-h-11" onClick={() => setCreating(true)}>Create your first exam</Button>}
        >
          Start from a Formal Exam, Homework, Quiz, Lab, or Placement Mock preset, or instantiate an exam template.
        </EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <table className="w-full text-sm">
            <thead className="border-b bg-muted/40 text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-medium">Exam</th>
                <th className="px-4 py-3 font-medium">Preset</th>
                <th className="px-4 py-3 font-medium">Window</th>
                <th className="px-4 py-3 font-medium">State</th>
                <th className="px-4 py-3 font-medium">Audience</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y">
              {list.map((exam) => {
                const st = STATE_META[exam.examState];
                return (
                  <tr key={exam.id} className="hover:bg-accent/40">
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => onOpenExam(exam.id)}
                        className="inline-flex min-h-7 items-center text-left font-medium hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {exam.title}
                      </button>
                      <p className="text-xs text-muted-foreground">
                        {exam.batchName}
                        {exam.subjectCode ? ` · ${exam.subjectCode}` : ''}
                        {exam.semesterLabel ? ` · ${exam.semesterLabel}` : ''}
                        {exam.isGroupExam ? ` · Group (${exam.groupSize ?? '?'})` : ''}
                        {exam.parentExamTitle ? ` · Retest of ${exam.parentExamTitle}` : ''}
                      </p>
                    </td>
                    <td className="px-4 py-3 capitalize text-muted-foreground">{exam.preset}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-muted-foreground">
                      {formatDateTime(exam.opensAt)}<br />to {formatDateTime(exam.closesAt)}
                    </td>
                    <td className="px-4 py-3"><Badge variant={st.variant}>{st.label}</Badge></td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">
                      {exam.audienceCount > 0 ? `${exam.audienceCount} rule${exam.audienceCount === 1 ? '' : 's'}` : 'Primary batch'}
                      {exam.specialAttemptCount > 0 && ` · +${exam.specialAttemptCount} special`}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      <div className="flex justify-end gap-2">
                        <Button type="button" size="sm" variant="outline" className="min-h-11" onClick={() => onOpenExam(exam.id)}>
                          <Sliders className="mr-1.5 h-3.5 w-3.5" /> Configure
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="min-h-11"
                          aria-label={`Create retest linked to ${exam.title}`}
                          title="Duplicate as Retest"
                          onClick={() => duplicate.mutate({ id: exam.id, examType: 'retest', parentExamId: exam.id, title: `${exam.title} (Retest)` })}
                        >
                          <Copy className="h-4 w-4" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <CreateExamDialog
        open={creating}
        onOpenChange={setCreating}
        orgId={orgId}
        presets={presets.data ?? []}
        meta={meta.data}
        onCreated={(id) => {
          qc.invalidateQueries({ queryKey: ['exam-builder-exams', orgId] });
          onOpenExam(id);
        }}
      />
    </>
  );
}

function CreateExamDialog({
  open,
  onOpenChange,
  orgId,
  presets,
  meta,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  orgId: string;
  presets: ExamPresetDef[];
  meta: BuilderMeta | undefined;
  onCreated: (id: string) => void;
}) {
  const [preset, setPreset] = useState<ExamPreset>('exam');
  const [title, setTitle] = useState('');
  const [testId, setTestId] = useState('');
  const [batchId, setBatchId] = useState('');
  const [examType, setExamType] = useState<string>('mid_sem');
  const [opensAt, setOpensAt] = useState('');
  const [closesAt, setClosesAt] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const start = new Date(Math.ceil(Date.now() / 900_000) * 900_000);
    setOpensAt(toLocalInput(start));
    setClosesAt(toLocalInput(new Date(start.getTime() + 2 * 3_600_000)));
    setTitle('');
    setError(null);
  }, [open]);

  const create = useMutation({
    mutationFn: () =>
      post<ExamRecord>(`/orgs/${orgId}/exam-builder/exams`, {
        title: title.trim(),
        preset,
        examType: (examType || null) as ExamType | null,
        testId,
        batchId,
        opensAt: new Date(opensAt).toISOString(),
        closesAt: new Date(closesAt).toISOString(),
      }),
    onSuccess: (created) => {
      toast.success('Draft exam created');
      onOpenChange(false);
      onCreated(created.id);
    },
    onError: (e) => {
      setError(e.message);
      toast.error(e.message);
    },
  });

  const usableTests = (meta?.tests ?? []).filter((t) => t.questionCount > 0 && (t.source !== 'college' || t.published));

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (title.trim().length < 3) { setError('Enter a title of at least 3 characters.'); return; }
    if (!testId || !batchId) { setError('Select both a test paper and a primary batch.'); return; }
    if (new Date(closesAt) <= new Date(opensAt)) { setError('Closing time must be after opening time.'); return; }
    setError(null);
    create.mutate();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>New Exam</DialogTitle>
          <DialogDescription>Creates a draft exam configured with your chosen preset defaults.</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && <p role="alert" id="create-exam-err" className="rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive">{error}</p>}
          <Field label="Preset" htmlFor="ce-preset">
            <select
              id="ce-preset"
              className={SELECT_CLS}
              value={preset}
              onChange={(e) => {
                const next = e.target.value as ExamPreset;
                setPreset(next);
                const def = presets.find((p) => p.id === next);
                if (def) setExamType(def.defaults.examType);
              }}
            >
              {presets.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
            </select>
          </Field>
          <Field label="Exam title" htmlFor="ce-title">
            <Input
              id="ce-title"
              required
              minLength={3}
              maxLength={200}
              className="min-h-11"
              aria-invalid={Boolean(error && title.trim().length < 3)}
              aria-describedby={error ? 'create-exam-err' : undefined}
              placeholder="e.g. CS301 Mid-Semester Examination"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </Field>
          <Field label="Exam type" htmlFor="ce-type">
            <select id="ce-type" className={SELECT_CLS} value={examType} onChange={(e) => setExamType(e.target.value)}>
              {EXAM_TYPE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </Field>
          <Field label="Test paper" htmlFor="ce-test" hint={usableTests.length === 0 ? 'Publish a test with questions first.' : undefined}>
            <select id="ce-test" required className={SELECT_CLS} value={testId} onChange={(e) => setTestId(e.target.value)}>
              <option value="">Choose a test…</option>
              {usableTests.map((t) => <option key={t.id} value={t.id}>{t.title} ({t.questionCount} Q, {t.durationMinutes} min)</option>)}
            </select>
          </Field>
          <Field label="Primary batch" htmlFor="ce-batch">
            <select id="ce-batch" required className={SELECT_CLS} value={batchId} onChange={(e) => setBatchId(e.target.value)}>
              <option value="">Choose a batch…</option>
              {(meta?.batches ?? []).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Opens at" htmlFor="ce-opens">
              <Input id="ce-opens" type="datetime-local" required className="min-h-11" value={opensAt} onChange={(e) => setOpensAt(e.target.value)} />
            </Field>
            <Field label="Closes at" htmlFor="ce-closes">
              <Input id="ce-closes" type="datetime-local" required className="min-h-11" value={closesAt} onChange={(e) => setClosesAt(e.target.value)} />
            </Field>
          </div>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" className="min-h-11" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" className="min-h-11" disabled={create.isPending}>Create Draft</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ExamEditorView({ orgId, examId, onBack }: { orgId: string; examId: string; onBack: () => void }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [saveTplOpen, setSaveTplOpen] = useState(false);

  const exam = useQuery({
    queryKey: ['exam-builder-detail', orgId, examId],
    queryFn: () => api<ExamDetail>(`/orgs/${orgId}/exam-builder/exams/${examId}`),
  });
  const meta = useQuery({
    queryKey: ['exam-builder-meta', orgId],
    queryFn: () => api<BuilderMeta>(`/orgs/${orgId}/exam-builder/meta`),
  });
  const presets = useQuery({
    queryKey: ['exam-builder-presets', orgId],
    queryFn: () => api<ExamPresetDef[]>(`/orgs/${orgId}/exam-builder/presets`),
  });
  const allExams = useQuery({
    queryKey: ['exam-builder-exams', orgId, ''],
    queryFn: () => api<ExamRecord[]>(`/orgs/${orgId}/exam-builder/exams`),
  });

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['exam-builder-detail', orgId, examId] });
    qc.invalidateQueries({ queryKey: ['exam-builder-exams', orgId] });
  };

  const saveExam = useMutation({
    mutationFn: (body: Record<string, unknown>) => patch<ExamRecord>(`/orgs/${orgId}/exam-builder/exams/${examId}`, body),
    onSuccess: () => {
      toast.success('Exam configuration saved');
      refresh();
      qc.invalidateQueries({ queryKey: ['exam-eligible-preview', orgId, examId] });
    },
    onError: (e) => toast.error(e.message),
  });

  const transition = useMutation({
    mutationFn: (state: ExamState) => post(`/orgs/${orgId}/exam-builder/exams/${examId}/state`, { state }),
    onSuccess: (_d, state) => {
      toast.success(`Exam moved to ${STATE_META[state].label}`);
      refresh();
    },
    onError: (e) => toast.error(e.message),
  });

  const duplicate = useMutation({
    mutationFn: () => post<ExamRecord>(`/orgs/${orgId}/exam-builder/exams/${examId}/duplicate`, { includeAudiences: true }),
    onSuccess: (copy) => {
      toast.success('Exam duplicated as draft');
      qc.invalidateQueries({ queryKey: ['exam-builder-exams', orgId] });
      navigate(`/o/${orgId}/exam-builder?id=${copy.id}`);
    },
    onError: (e) => toast.error(e.message),
  });

  if (exam.error && !exam.data) return <ErrorNote error={exam.error} onRetry={() => void exam.refetch()} />;
  if (exam.isLoading || !exam.data) return <Loading label="Loading exam builder…" />;

  return (
    <>
      <PageHeader
        title={exam.data.title}
        description={`${exam.data.batchName}${exam.data.subjectName ? ` · ${exam.data.subjectName}` : ''} · ${exam.data.testTitle ?? 'Test Paper'}`}
        actions={
          <Button type="button" variant="outline" className="min-h-11" onClick={onBack}>
            <ArrowLeft className="mr-2 h-4 w-4" /> All Exams
          </Button>
        }
      />

      <StateBar
        exam={exam.data}
        busy={transition.isPending || duplicate.isPending}
        onTransition={(st) => transition.mutate(st)}
        onDuplicate={() => duplicate.mutate()}
        onSaveTemplate={() => setSaveTplOpen(true)}
      />

      <Tabs defaultValue="details" className="space-y-4">
        <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1 overflow-x-auto p-1" aria-label="Exam builder sections">
          <TabsTrigger value="details" className="min-h-11">Details & Presets</TabsTrigger>
          <TabsTrigger value="audience" className="min-h-11">
            Audience & Eligibility ({exam.data.audienceCount})
          </TabsTrigger>
          <TabsTrigger value="structure" className="min-h-11">
            Structure ({exam.data.sections.length})
          </TabsTrigger>
          <TabsTrigger value="rules" className="min-h-11">Rules & Release</TabsTrigger>
        </TabsList>

        <TabsContent value="details">
          <DetailsTab
            exam={exam.data}
            meta={meta.data}
            presets={presets.data ?? []}
            allExams={allExams.data ?? []}
            saving={saveExam.isPending}
            onSave={(body) => saveExam.mutate(body)}
          />
        </TabsContent>

        <TabsContent value="audience">
          <AudienceTab
            orgId={orgId}
            exam={exam.data}
            meta={meta.data}
            allExams={allExams.data ?? []}
            savingEligibility={saveExam.isPending}
            onSaveEligibility={(eligibility: ExtendedEligibility) => saveExam.mutate({ eligibility })}
            onChanged={refresh}
          />
        </TabsContent>

        <TabsContent value="structure">
          <StructureTab
            orgId={orgId}
            exam={exam.data}
            saving={saveExam.isPending}
            onSaveExam={(body) => saveExam.mutate(body)}
            onSectionSaved={refresh}
          />
        </TabsContent>

        <TabsContent value="rules">
          <RulesTab
            orgId={orgId}
            exam={exam.data}
            saving={saveExam.isPending}
            onSave={(body) => saveExam.mutate(body)}
            onSnapshotCreated={refresh}
          />
        </TabsContent>
      </Tabs>

      <SaveTemplateDialog
        open={saveTplOpen}
        onOpenChange={setSaveTplOpen}
        orgId={orgId}
        exam={exam.data}
        meta={meta.data}
        onSaved={() => qc.invalidateQueries({ queryKey: ['exam-templates', orgId] })}
      />
    </>
  );
}
