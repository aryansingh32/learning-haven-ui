import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Archive, ArrowLeft, History, Pencil, Play, Plus } from 'lucide-react';
import { api, patch, post } from '@/api/client';
import { EmptyState, ErrorNote, Field, formatDateTime, Loading, PageHeader, toLocalInput } from '@/components/common';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  SELECT_CLS,
  type BuilderMeta,
  type ExamPreset,
  type ExamRecord,
  type ExamTemplate,
  type ExamTemplateVersion,
  type TemplateCategory,
  type TemplateVisibility,
} from '@/components/examBuilder/types';

export default function ExamTemplates() {
  const { orgId } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const [category, setCategory] = useState('');
  const [visibility, setVisibility] = useState('');
  const [includeArchived, setIncludeArchived] = useState(false);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<ExamTemplate | null>(null);
  const [historyOf, setHistoryOf] = useState<ExamTemplate | null>(null);
  const [instantiating, setInstantiating] = useState<ExamTemplate | null>(null);
  const [archiving, setArchiving] = useState<ExamTemplate | null>(null);

  const queryStr = new URLSearchParams({
    ...(category ? { category } : {}),
    ...(visibility ? { visibility } : {}),
    ...(includeArchived ? { includeArchived: 'true' } : {}),
  }).toString();

  const templates = useQuery({
    queryKey: ['exam-templates', orgId, queryStr],
    queryFn: () => api<ExamTemplate[]>(`/orgs/${orgId}/exam-builder/templates${queryStr ? `?${queryStr}` : ''}`),
    enabled: Boolean(orgId),
  });
  const meta = useQuery({
    queryKey: ['exam-builder-meta', orgId],
    queryFn: () => api<BuilderMeta>(`/orgs/${orgId}/exam-builder/meta`),
    enabled: Boolean(orgId),
  });

  const archiveMutation = useMutation({
    mutationFn: (id: string) => post(`/orgs/${orgId}/exam-builder/templates/${id}/archive`, {}),
    onSuccess: () => {
      toast.success('Template archived');
      setArchiving(null);
      qc.invalidateQueries({ queryKey: ['exam-templates', orgId] });
    },
    onError: (e) => toast.error(e.message),
  });

  if (!orgId) return null;

  return (
    <>
      <PageHeader
        title="Exam Templates"
        description="Save and reuse versioned exam blueprints across courses, semesters, or placement tracks with private, department, or college-wide visibility."
        docsSection="quick-vs-full"
        actions={
          <>
            <Button variant="outline" className="min-h-10" asChild>
              <Link to={`/o/${orgId}/exam-builder`}><ArrowLeft className="mr-2 h-4 w-4" /> Exam Builder</Link>
            </Button>
            <Button className="min-h-10" onClick={() => setCreating(true)}>
              <Plus className="mr-2 h-4 w-4" /> New Template
            </Button>
          </>
        }
      />

      <div className="mb-6 grid gap-3 rounded-lg border bg-card p-3 sm:grid-cols-3">
        <select aria-label="Filter by category" className={SELECT_CLS} value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">All categories</option>
          <option value="subject">Subject</option>
          <option value="semester">Semester</option>
          <option value="department">Department</option>
          <option value="placement">Placement</option>
          <option value="general">General</option>
        </select>
        <select aria-label="Filter by visibility" className={SELECT_CLS} value={visibility} onChange={(e) => setVisibility(e.target.value)}>
          <option value="">All visibility scopes</option>
          <option value="org">Whole institution</option>
          <option value="department">Department only</option>
          <option value="private">Private</option>
        </select>
        <label className="flex min-h-11 items-center gap-2 px-2 text-sm">
          <input type="checkbox" checked={includeArchived} onChange={(e) => setIncludeArchived(e.target.checked)} />
          <span>Show archived</span>
        </label>
      </div>

      {templates.error && !templates.data ? (
        <ErrorNote error={templates.error} onRetry={() => void templates.refetch()} retrying={templates.isFetching} />
      ) : templates.isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((i) => <div key={i} className="h-44 animate-pulse rounded-lg bg-muted" />)}
        </div>
      ) : (templates.data ?? []).length === 0 ? (
        <EmptyState
          title="No exam templates yet"
          action={<Button className="min-h-11" onClick={() => setCreating(true)}>Create first template</Button>}
        >
          Save a template from the Exam Builder or create one here to standardize rules across semesters and departments.
        </EmptyState>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {templates.data!.map((t) => (
            <Card key={t.id} className="flex flex-col">
              <CardHeader className="pb-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge variant="outline">v{t.version}</Badge>
                  <Badge variant="secondary" className="capitalize">{t.category}</Badge>
                  <Badge variant={t.visibility === 'org' ? 'default' : t.visibility === 'department' ? 'warning' : 'outline'} className="capitalize">
                    {t.visibility === 'org' ? 'Institution' : t.visibility}
                  </Badge>
                  {t.archivedAt && <Badge variant="destructive">Archived</Badge>}
                </div>
                <CardTitle className="mt-2 text-base">{t.name}</CardTitle>
                {t.description && <CardDescription className="line-clamp-2">{t.description}</CardDescription>}
              </CardHeader>
              <CardContent className="flex-1 text-xs text-muted-foreground space-y-1">
                {t.subjectName && <p>Subject: <span className="text-foreground">{t.subjectName}</span></p>}
                {t.departmentName && <p>Department: <span className="text-foreground">{t.departmentName}</span></p>}
                <p>Updated {formatDateTime(t.updatedAt)}{t.createdByName ? ` · ${t.createdByName}` : ''}</p>
              </CardContent>
              <CardFooter className="flex flex-wrap gap-2 border-t pt-3">
                {!t.archivedAt && (
                  <Button type="button" size="sm" className="min-h-11 flex-1" onClick={() => setInstantiating(t)}>
                    <Play className="mr-1.5 h-3.5 w-3.5" /> Create Exam
                  </Button>
                )}
                <Button type="button" size="sm" variant="outline" className="min-h-11" aria-label={`Version history for ${t.name}`} onClick={() => setHistoryOf(t)}>
                  <History className="h-4 w-4" />
                </Button>
                {!t.archivedAt && (
                  <>
                    <Button type="button" size="sm" variant="outline" className="min-h-11" aria-label={`Edit ${t.name}`} onClick={() => setEditing(t)}>
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button type="button" size="sm" variant="ghost" className="min-h-11" aria-label={`Archive ${t.name}`} onClick={() => setArchiving(t)}>
                      <Archive className="h-4 w-4" />
                    </Button>
                  </>
                )}
              </CardFooter>
            </Card>
          ))}
        </div>
      )}

      <TemplateEditorDialog
        open={creating || Boolean(editing)}
        onOpenChange={(open) => { if (!open) { setCreating(false); setEditing(null); } }}
        orgId={orgId}
        meta={meta.data}
        editing={editing}
        onSaved={() => qc.invalidateQueries({ queryKey: ['exam-templates', orgId] })}
      />

      <TemplateVersionsDialog
        open={Boolean(historyOf)}
        onOpenChange={(open) => { if (!open) setHistoryOf(null); }}
        orgId={orgId}
        template={historyOf}
      />

      <InstantiateDialog
        open={Boolean(instantiating)}
        onOpenChange={(open) => { if (!open) setInstantiating(null); }}
        orgId={orgId}
        meta={meta.data}
        template={instantiating}
        onCreated={(id) => navigate(`/o/${orgId}/exam-builder?id=${id}`)}
      />

      <ConfirmDialog
        open={Boolean(archiving)}
        onOpenChange={(open) => { if (!open) setArchiving(null); }}
        title={archiving ? `Archive template "${archiving.name}"?` : 'Archive template?'}
        description="Version history remains immutable and preserved. Archived templates cannot be used to create new exams."
        confirmLabel="Archive"
        loading={archiveMutation.isPending}
        onConfirm={() => { if (archiving) archiveMutation.mutate(archiving.id); }}
      />
    </>
  );
}

function TemplateEditorDialog({
  open,
  onOpenChange,
  orgId,
  meta,
  editing,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  orgId: string;
  meta: BuilderMeta | undefined;
  editing: ExamTemplate | null;
  onSaved: () => void;
}) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<TemplateCategory>('general');
  const [visibility, setVisibility] = useState<TemplateVisibility>('org');
  const [subjectId, setSubjectId] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [preset, setPreset] = useState<ExamPreset>('exam');
  const [durationMinutes, setDurationMinutes] = useState('60');
  const [changeNote, setChangeNote] = useState('');

  useEffect(() => {
    if (!open) return;
    setName(editing?.name ?? '');
    setDescription(editing?.description ?? '');
    setCategory(editing?.category ?? 'general');
    setVisibility(editing?.visibility ?? 'org');
    setSubjectId(editing?.subjectId ?? '');
    setDepartmentId(editing?.departmentId ?? '');
    setPreset((editing?.config?.preset as ExamPreset) ?? 'exam');
    setDurationMinutes(editing?.config?.durationMinutes ? String(editing.config.durationMinutes) : '60');
    setChangeNote('');
  }, [open, editing]);

  const save = useMutation({
    mutationFn: () => {
      const payload = {
        name: name.trim(),
        description: description.trim() || null,
        category,
        visibility,
        subjectId: subjectId || null,
        departmentId: departmentId || null,
        changeNote: changeNote.trim() || undefined,
        config: {
          ...(editing?.config ?? {}),
          preset,
          durationMinutes: durationMinutes ? Number(durationMinutes) : null,
        },
      };
      return editing
        ? patch(`/orgs/${orgId}/exam-builder/templates/${editing.id}`, payload)
        : post(`/orgs/${orgId}/exam-builder/templates`, payload);
    },
    onSuccess: () => {
      toast.success(editing ? 'Template updated (new immutable version recorded)' : 'Template created');
      onSaved();
      onOpenChange(false);
    },
    onError: (e) => toast.error(e.message),
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) { toast.error('Enter a template name.'); return; }
    save.mutate();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{editing ? `Edit "${editing.name}" (creates v${editing.version + 1})` : 'New Exam Template'}</DialogTitle>
          <DialogDescription>Every save records a new immutable snapshot in the version history.</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <Field label="Template name" htmlFor="te-name">
            <Input id="te-name" required minLength={2} maxLength={160} className="min-h-11" value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field label="Description" htmlFor="te-desc">
            <Textarea id="te-desc" rows={2} maxLength={2000} value={description} onChange={(e) => setDescription(e.target.value)} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Category" htmlFor="te-cat">
              <select id="te-cat" className={SELECT_CLS} value={category} onChange={(e) => setCategory(e.target.value as TemplateCategory)}>
                <option value="general">General</option>
                <option value="subject">Subject</option>
                <option value="semester">Semester</option>
                <option value="department">Department</option>
                <option value="placement">Placement</option>
              </select>
            </Field>
            <Field label="Visibility" htmlFor="te-vis">
              <select id="te-vis" className={SELECT_CLS} value={visibility} onChange={(e) => setVisibility(e.target.value as TemplateVisibility)}>
                <option value="org">Whole institution</option>
                <option value="department">Department only</option>
                <option value="private">Private</option>
              </select>
            </Field>
            <Field label="Preset" htmlFor="te-preset">
              <select id="te-preset" className={SELECT_CLS} value={preset} onChange={(e) => setPreset(e.target.value as ExamPreset)}>
                <option value="exam">Formal Exam</option>
                <option value="homework">Homework</option>
                <option value="quiz">Class Quiz</option>
                <option value="lab">Practical / Lab</option>
                <option value="placement">Placement Mock</option>
              </select>
            </Field>
            <Field label="Default duration (min)" htmlFor="te-dur">
              <Input id="te-dur" type="number" min={1} max={1440} className="min-h-11" value={durationMinutes} onChange={(e) => setDurationMinutes(e.target.value)} />
            </Field>
            <Field label="Subject" htmlFor="te-sub">
              <select id="te-sub" className={SELECT_CLS} value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>
                <option value="">None</option>
                {(meta?.subjects ?? []).map((s) => <option key={s.id} value={s.id}>{s.code} — {s.name}</option>)}
              </select>
            </Field>
            <Field label="Department" htmlFor="te-dept">
              <select id="te-dept" className={SELECT_CLS} value={departmentId} onChange={(e) => setDepartmentId(e.target.value)}>
                <option value="">None</option>
                {(meta?.departments ?? []).map((d) => <option key={d.id} value={d.id}>{d.code} — {d.name}</option>)}
              </select>
            </Field>
          </div>
          <Field label="Version change note" htmlFor="te-note">
            <Input id="te-note" maxLength={500} className="min-h-11" placeholder="What changed?" value={changeNote} onChange={(e) => setChangeNote(e.target.value)} />
          </Field>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" className="min-h-11" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" className="min-h-11" disabled={save.isPending}>Save Template</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function TemplateVersionsDialog({
  open,
  onOpenChange,
  orgId,
  template,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  orgId: string;
  template: ExamTemplate | null;
}) {
  const versions = useQuery({
    queryKey: ['exam-template-versions', orgId, template?.id],
    queryFn: () => api<ExamTemplateVersion[]>(`/orgs/${orgId}/exam-builder/templates/${template!.id}/versions`),
    enabled: open && Boolean(template?.id),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Version History: {template?.name}</DialogTitle>
          <DialogDescription>Immutable snapshots recorded on creation and every update.</DialogDescription>
        </DialogHeader>
        {versions.isLoading ? <Loading /> : versions.error ? <ErrorNote error={versions.error} /> : (
          <ol className="space-y-3">
            {(versions.data ?? []).map((v) => (
              <li key={v.id} className="rounded-lg border p-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Badge variant="outline">v{v.version}</Badge>
                    <span className="font-medium">{v.name}</span>
                  </div>
                  <span className="text-xs text-muted-foreground">{formatDateTime(v.createdAt)}</span>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {v.changeNote ?? 'No change note'} · {v.createdByName ?? 'Unknown'} · {v.visibility}
                </p>
              </li>
            ))}
          </ol>
        )}
      </DialogContent>
    </Dialog>
  );
}

function InstantiateDialog({
  open,
  onOpenChange,
  orgId,
  meta,
  template,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  orgId: string;
  meta: BuilderMeta | undefined;
  template: ExamTemplate | null;
  onCreated: (examId: string) => void;
}) {
  const [title, setTitle] = useState('');
  const [testId, setTestId] = useState('');
  const [batchId, setBatchId] = useState('');
  const [opensAt, setOpensAt] = useState('');
  const [closesAt, setClosesAt] = useState('');

  useEffect(() => {
    if (!open || !template) return;
    const start = new Date(Math.ceil(Date.now() / 900_000) * 900_000);
    setTitle(template.name);
    setOpensAt(toLocalInput(start));
    setClosesAt(toLocalInput(new Date(start.getTime() + 2 * 3_600_000)));
  }, [open, template]);

  const instantiate = useMutation({
    mutationFn: () =>
      post<ExamRecord>(`/orgs/${orgId}/exam-builder/templates/${template!.id}/instantiate`, {
        title: title.trim(),
        testId,
        batchId,
        opensAt: new Date(opensAt).toISOString(),
        closesAt: new Date(closesAt).toISOString(),
      }),
    onSuccess: (exam) => {
      toast.success('Draft exam created from template');
      onOpenChange(false);
      onCreated(exam.id);
    },
    onError: (e) => toast.error(e.message),
  });

  const usableTests = (meta?.tests ?? []).filter((t) => t.questionCount > 0 && (t.source !== 'college' || t.published));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Create Exam from "{template?.name}"</DialogTitle>
          <DialogDescription>Copies all template rules, timer, proctoring, release, and eligibility defaults into a new draft exam.</DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (new Date(closesAt) <= new Date(opensAt)) { toast.error('Closing time must be after opening time.'); return; }
            instantiate.mutate();
          }}
          className="space-y-4"
        >
          <Field label="New exam title" htmlFor="in-title">
            <Input id="in-title" required minLength={3} maxLength={200} className="min-h-11" value={title} onChange={(e) => setTitle(e.target.value)} />
          </Field>
          <Field label="Test paper" htmlFor="in-test">
            <select id="in-test" required className={SELECT_CLS} value={testId} onChange={(e) => setTestId(e.target.value)}>
              <option value="">Choose a test…</option>
              {usableTests.map((t) => <option key={t.id} value={t.id}>{t.title} ({t.questionCount} Q)</option>)}
            </select>
          </Field>
          <Field label="Primary batch" htmlFor="in-batch">
            <select id="in-batch" required className={SELECT_CLS} value={batchId} onChange={(e) => setBatchId(e.target.value)}>
              <option value="">Choose a batch…</option>
              {(meta?.batches ?? []).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Opens at" htmlFor="in-opens">
              <Input id="in-opens" type="datetime-local" required className="min-h-11" value={opensAt} onChange={(e) => setOpensAt(e.target.value)} />
            </Field>
            <Field label="Closes at" htmlFor="in-closes">
              <Input id="in-closes" type="datetime-local" required className="min-h-11" value={closesAt} onChange={(e) => setClosesAt(e.target.value)} />
            </Field>
          </div>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" className="min-h-11" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" className="min-h-11" disabled={instantiate.isPending}>Create Draft Exam</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
