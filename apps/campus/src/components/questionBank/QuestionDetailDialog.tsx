import { useEffect, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Archive, CheckCircle2, Copy, GitBranch, Languages, Pencil, RotateCcw, Send, Share2, Trash2, XCircle } from 'lucide-react';
import { api, del, post } from '@/api/client';
import { ErrorNote, Loading, formatDateTime } from '@/components/common';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { MathText } from './MathText';
import {
  BLOOM_LABEL,
  DIFFICULTY_LABEL,
  LANGUAGE_OPTIONS,
  REVIEW_STATUS_LABEL,
  TYPE_LABEL,
  VISIBILITY_LABEL,
  type BankQuestion,
  type DepartmentOption,
  type DifficultyLevel,
  type QuestionDetail,
  type QuestionVersion,
} from './types';

const DIFF_KEYS: Array<{ key: string; label: string }> = [
  { key: 'title', label: 'Title' },
  { key: 'body', label: 'Question body' },
  { key: 'instructions', label: 'Instructions' },
  { key: 'marks', label: 'Marks' },
  { key: 'negative_marks', label: 'Negative marks' },
  { key: 'difficulty', label: 'Difficulty' },
  { key: 'bloom_level', label: 'Bloom level' },
  { key: 'topic', label: 'Topic' },
  { key: 'subtopic', label: 'Subtopic' },
  { key: 'unit', label: 'Unit' },
  { key: 'chapter', label: 'Chapter' },
  { key: 'options', label: 'Options' },
  { key: 'correct_options', label: 'Correct options' },
  { key: 'nat_answer', label: 'Numeric answer' },
  { key: 'text_answers', label: 'Accepted answers' },
  { key: 'rubric', label: 'Rubric' },
  { key: 'explanation', label: 'Explanation' },
  { key: 'solution_text', label: 'Solution' },
  { key: 'tags', label: 'Tags' },
  { key: 'keywords', label: 'Keywords' },
  { key: 'language', label: 'Language' },
  { key: 'review_status', label: 'Review status' },
];

function formatSnapshotVal(val: unknown): string {
  if (val === null || val === undefined || val === '') return '—';
  if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') return String(val);
  return JSON.stringify(val);
}

export function QuestionDetailDialog({
  open,
  onOpenChange,
  orgId,
  questionId,
  departments,
  canAuthor,
  canReview,
  canManageOrg,
  currentUserId,
  onEdit,
  onSelectQuestion,
  onArchiveRequest,
  onRestoreRequest,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  orgId: string;
  questionId: string | null;
  departments: DepartmentOption[];
  canAuthor: boolean;
  canReview: boolean;
  canManageOrg: boolean;
  currentUserId: string | undefined;
  onEdit: (q: BankQuestion) => void;
  onSelectQuestion: (id: string) => void;
  onArchiveRequest: (q: BankQuestion) => void;
  onRestoreRequest: (q: BankQuestion) => void;
}) {
  const qc = useQueryClient();
  const detail = useQuery({
    queryKey: ['qb-detail', orgId, questionId],
    queryFn: () => api<QuestionDetail>(`/orgs/${orgId}/question-bank/${questionId}`),
    enabled: open && Boolean(questionId),
  });

  const [compareLeft, setCompareLeft] = useState<string>('');
  const [compareRight, setCompareRight] = useState<string>('');
  const [reviewNotes, setReviewNotes] = useState('');
  const [allowSelf, setAllowSelf] = useState(false);
  const [shareDept, setShareDept] = useState('');
  const [showVariantForm, setShowVariantForm] = useState(false);
  const [variantBody, setVariantBody] = useState('');
  const [variantDiff, setVariantDiff] = useState<DifficultyLevel>('medium');
  const [showTransForm, setShowTransForm] = useState(false);
  const [transLang, setTransLang] = useState('hi');
  const [transBody, setTransBody] = useState('');

  useEffect(() => {
    const versions = detail.data?.versions ?? [];
    if (versions.length >= 2) {
      setCompareRight(String(versions[0].versionNumber));
      setCompareLeft(String(versions[1].versionNumber));
    } else if (versions.length === 1) {
      setCompareRight(String(versions[0].versionNumber));
      setCompareLeft(String(versions[0].versionNumber));
    }
    if (detail.data?.difficulty) setVariantDiff(detail.data.difficulty);
  }, [detail.data?.id, detail.data?.versions.length, detail.data?.difficulty]);

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['qb-detail', orgId, questionId] });
    qc.invalidateQueries({ queryKey: ['qb-list', orgId] });
    qc.invalidateQueries({ queryKey: ['qb-dups', orgId] });
  };

  const duplicate = useMutation({
    mutationFn: () => post<BankQuestion>(`/orgs/${orgId}/question-bank/${questionId}/duplicate`, {}),
    onSuccess: (cloned) => {
      toast.success(`Cloned as ${cloned.bankCode ?? 'new draft'}`);
      invalidate();
      onSelectQuestion(cloned.id);
    },
    onError: (e) => toast.error(e.message),
  });

  const submitReview = useMutation({
    mutationFn: () => post(`/orgs/${orgId}/question-bank/${questionId}/submit-review`, {}),
    onSuccess: () => {
      toast.success('Submitted for review');
      invalidate();
    },
    onError: (e) => toast.error(e.message),
  });

  const reviewAction = useMutation({
    mutationFn: (decision: 'approve' | 'reject') =>
      post<{ warning?: string }>(`/orgs/${orgId}/question-bank/${questionId}/review`, {
        decision,
        notes: reviewNotes.trim() || undefined,
        allowSelfApproval: allowSelf,
      }),
    onSuccess: (res, decision) => {
      if (res.warning) toast.warning(res.warning);
      else toast.success(decision === 'approve' ? 'Question approved' : 'Question rejected with feedback');
      setReviewNotes('');
      setAllowSelf(false);
      invalidate();
    },
    onError: (e) => toast.error(e.message),
  });

  const addShare = useMutation({
    mutationFn: () => post(`/orgs/${orgId}/question-bank/${questionId}/shares`, { departmentId: shareDept }),
    onSuccess: () => {
      toast.success('Shared with department');
      setShareDept('');
      invalidate();
    },
    onError: (e) => toast.error(e.message),
  });

  const removeShare = useMutation({
    mutationFn: (deptId: string) => del(`/orgs/${orgId}/question-bank/${questionId}/shares/${deptId}`),
    onSuccess: () => {
      toast.success('Removed department share');
      invalidate();
    },
    onError: (e) => toast.error(e.message),
  });

  const createVariant = useMutation({
    mutationFn: () =>
      post<BankQuestion>(`/orgs/${orgId}/question-bank/${questionId}/variants`, {
        body: variantBody.trim(),
        difficulty: variantDiff,
      }),
    onSuccess: (v) => {
      toast.success(`Created variant ${v.bankCode ?? ''}`);
      setVariantBody('');
      setShowVariantForm(false);
      invalidate();
    },
    onError: (e) => toast.error(e.message),
  });

  const createTranslation = useMutation({
    mutationFn: () =>
      post<BankQuestion>(`/orgs/${orgId}/question-bank/${questionId}/translations`, {
        language: transLang,
        body: transBody.trim(),
      }),
    onSuccess: (t) => {
      toast.success(`Created ${t.language.toUpperCase()} translation ${t.bankCode ?? ''}`);
      setTransBody('');
      setShowTransForm(false);
      invalidate();
    },
    onError: (e) => toast.error(e.message),
  });

  const q = detail.data;
  const leftVer: QuestionVersion | undefined = q?.versions.find((v) => String(v.versionNumber) === compareLeft);
  const rightVer: QuestionVersion | undefined = q?.versions.find((v) => String(v.versionNumber) === compareRight);
  const availableDepts = departments.filter((d) => !(q?.shares ?? []).some((s) => s.departmentId === d.id));
  const isSelfAuthor = Boolean(q?.authorId && currentUserId && q.authorId === currentUserId);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] w-[calc(100vw-1.5rem)] max-w-4xl overflow-y-auto p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-base">{q?.bankCode ?? 'Question'}</span>
            {q?.title && <span className="truncate">{q.title}</span>}
            {q && <Badge variant={q.reviewStatus === 'approved' ? 'secondary' : 'outline'}>{REVIEW_STATUS_LABEL[q.reviewStatus]}</Badge>}
            {q?.hasLatex && <Badge variant="secondary">LaTeX</Badge>}
          </DialogTitle>
          <DialogDescription>
            {q ? `${TYPE_LABEL[q.type]} · ${q.marks} marks · Updated ${formatDateTime(q.updatedAt)}` : 'Question details, versions, usage, and sharing.'}
          </DialogDescription>
        </DialogHeader>

        {detail.isLoading && <Loading label="Loading question details…" />}
        {detail.error && <ErrorNote error={detail.error} onRetry={() => void detail.refetch()} retrying={detail.isFetching} />}

        {q && (
          <>
            <div className="flex flex-wrap gap-2">
              {canAuthor && !q.archivedAt && (
                <Button type="button" size="sm" className="min-h-11 sm:min-h-9" onClick={() => onEdit(q)}>
                  <Pencil className="mr-1.5 h-4 w-4" /> Edit
                </Button>
              )}
              {canAuthor && (
                <Button type="button" variant="outline" size="sm" className="min-h-11 sm:min-h-9" disabled={duplicate.isPending} onClick={() => duplicate.mutate()}>
                  <Copy className="mr-1.5 h-4 w-4" /> Duplicate
                </Button>
              )}
              {canAuthor && !q.archivedAt && ['draft', 'rejected'].includes(q.reviewStatus) && (
                <Button type="button" variant="outline" size="sm" className="min-h-11 sm:min-h-9" disabled={submitReview.isPending} onClick={() => submitReview.mutate()}>
                  <Send className="mr-1.5 h-4 w-4" /> Submit for review
                </Button>
              )}
              {canAuthor && !q.archivedAt && (
                <Button type="button" variant="outline" size="sm" className="min-h-11 sm:min-h-9" onClick={() => onArchiveRequest(q)}>
                  <Archive className="mr-1.5 h-4 w-4" /> Archive
                </Button>
              )}
              {canAuthor && q.archivedAt && (
                <Button type="button" variant="outline" size="sm" className="min-h-11 sm:min-h-9" onClick={() => onRestoreRequest(q)}>
                  <RotateCcw className="mr-1.5 h-4 w-4" /> Restore
                </Button>
              )}
            </div>

            <Tabs defaultValue="overview" className="mt-2">
              <TabsList className="flex h-auto flex-wrap justify-start gap-1">
                <TabsTrigger value="overview" className="min-h-10">Overview</TabsTrigger>
                <TabsTrigger value="versions" className="min-h-10 tabular">Versions ({q.versions.length})</TabsTrigger>
                <TabsTrigger value="usage" className="min-h-10 tabular">Usage ({q.usage.length})</TabsTrigger>
                <TabsTrigger value="shares" className="min-h-10 tabular">Shares ({q.shares.length})</TabsTrigger>
              </TabsList>

              <TabsContent value="overview" className="mt-4 space-y-4">
                {q.groupStimulus && (
                  <div className="rounded-md border bg-secondary/50 p-3 text-sm">
                    <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Passage: {q.groupTitle ?? 'Untitled'}
                    </p>
                    <MathText text={q.groupStimulus} />
                  </div>
                )}

                <div className="rounded-lg border bg-card p-4 text-sm">
                  <MathText text={q.body} />
                  {q.instructions && <p className="mt-2 text-xs text-muted-foreground">{q.instructions}</p>}
                  {q.options && (
                    <ul className="mt-3 space-y-1.5">
                      {q.options.map((o) => {
                        const isRight = (q.correctOptions ?? []).includes(o.id);
                        return (
                          <li
                            key={o.id}
                            className={`flex items-start gap-2 rounded-md border px-3 py-2 ${isRight ? 'border-success/40 bg-success/10' : ''}`}
                          >
                            <span className="font-mono text-xs font-semibold uppercase">{o.id}.</span>
                            <span className="flex-1"><MathText text={o.text} /></span>
                            {isRight && <Badge variant="secondary" className="text-success">Correct</Badge>}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                  {q.type === 'nat' && (
                    <p className="mt-3 text-sm tabular">
                      <strong>Answer:</strong> {q.natAnswer} {q.natTolerance ? `(± ${q.natTolerance})` : ''}
                    </p>
                  )}
                  {q.type === 'fib' && (
                    <p className="mt-3 text-sm">
                      <strong>Accepted answers:</strong> {(q.acceptedAnswers ?? []).join(' | ')}
                      {q.caseSensitive ? ' (case sensitive)' : ''}
                    </p>
                  )}
                  {q.rubric && (
                    <p className="mt-3 text-sm"><strong>Rubric:</strong> {q.rubric}</p>
                  )}
                  {q.explanation && (
                    <div className="mt-3 rounded-md border bg-secondary/40 p-3 text-xs">
                      <p className="mb-1 font-semibold uppercase tracking-wide text-muted-foreground">Explanation</p>
                      <MathText text={q.explanation} />
                    </div>
                  )}
                  {q.solutionText && (
                    <div className="mt-2 rounded-md border bg-secondary/40 p-3 text-xs">
                      <p className="mb-1 font-semibold uppercase tracking-wide text-muted-foreground">Detailed solution (staff only)</p>
                      <MathText text={q.solutionText} />
                    </div>
                  )}
                </div>

                {/* Metadata grid */}
                <dl className="grid gap-3 rounded-lg border bg-card p-4 text-xs sm:grid-cols-3">
                  <div><dt className="text-muted-foreground">Difficulty</dt><dd className="mt-0.5 font-medium">{q.difficulty ? DIFFICULTY_LABEL[q.difficulty] : '—'}</dd></div>
                  <div><dt className="text-muted-foreground">Bloom level</dt><dd className="mt-0.5 font-medium">{q.bloomLevel ? BLOOM_LABEL[q.bloomLevel] : '—'}</dd></div>
                  <div><dt className="text-muted-foreground">Expected time</dt><dd className="mt-0.5 font-medium tabular">{q.expectedTimeSeconds ? `${q.expectedTimeSeconds}s` : '—'}</dd></div>
                  <div><dt className="text-muted-foreground">Unit / Chapter</dt><dd className="mt-0.5 font-medium">{[q.unit, q.chapter].filter(Boolean).join(' · ') || '—'}</dd></div>
                  <div><dt className="text-muted-foreground">Topic / Subtopic</dt><dd className="mt-0.5 font-medium">{[q.topic, q.subtopic].filter(Boolean).join(' · ') || '—'}</dd></div>
                  <div><dt className="text-muted-foreground">Visibility</dt><dd className="mt-0.5 font-medium">{VISIBILITY_LABEL[q.visibilityScope]}{q.departmentName ? ` (${q.departmentName})` : ''}</dd></div>
                  <div><dt className="text-muted-foreground">Language</dt><dd className="mt-0.5 font-medium uppercase">{q.language}</dd></div>
                  <div><dt className="text-muted-foreground">Author</dt><dd className="mt-0.5 font-medium">{q.authorName ?? '—'}</dd></div>
                  <div><dt className="text-muted-foreground">Reviewer</dt><dd className="mt-0.5 font-medium">{q.reviewerName ? `${q.reviewerName} (${formatDateTime(q.reviewedAt)})` : '—'}</dd></div>
                  <div className="sm:col-span-3">
                    <dt className="text-muted-foreground">Tags & Keywords</dt>
                    <dd className="mt-1 flex flex-wrap gap-1.5">
                      {q.tags.map((t) => <Badge key={`t-${t}`} variant="secondary">#{t}</Badge>)}
                      {q.keywords.map((k) => <Badge key={`k-${k}`} variant="outline">{k}</Badge>)}
                      {q.tags.length === 0 && q.keywords.length === 0 && '—'}
                    </dd>
                  </div>
                </dl>

                {/* Review Queue Panel */}
                {q.reviewStatus === 'in_review' && canReview && (
                  <div className="space-y-3 rounded-lg border border-primary/30 bg-primary/5 p-4">
                    <p className="text-sm font-semibold">Review decision</p>
                    <div className="space-y-1.5">
                      <Label htmlFor="qb-rev-notes">Review notes (required for rejection)</Label>
                      <Textarea id="qb-rev-notes" rows={2} value={reviewNotes} onChange={(e) => setReviewNotes(e.target.value)} placeholder="Add clarity feedback or approval comment…" />
                    </div>
                    {isSelfAuthor && canManageOrg && (
                      <label className="flex items-center gap-2 text-xs text-muted-foreground">
                        <input type="checkbox" checked={allowSelf} onChange={(e) => setAllowSelf(e.target.checked)} />
                        I understand I am self-approving my own question (audited admin override).
                      </label>
                    )}
                    <div className="flex flex-wrap gap-2">
                      <Button type="button" size="sm" className="min-h-11" disabled={reviewAction.isPending} onClick={() => reviewAction.mutate('approve')}>
                        <CheckCircle2 className="mr-1.5 h-4 w-4" /> Approve
                      </Button>
                      <Button type="button" variant="destructive" size="sm" className="min-h-11" disabled={reviewAction.isPending || reviewNotes.trim().length < 3} onClick={() => reviewAction.mutate('reject')}>
                        <XCircle className="mr-1.5 h-4 w-4" /> Reject
                      </Button>
                    </div>
                  </div>
                )}

                {q.reviewNotes && (
                  <p className="rounded-md border bg-secondary/40 px-3 py-2 text-xs text-muted-foreground">
                    <strong>Last review note:</strong> {q.reviewNotes}
                  </p>
                )}

                {/* Variants & Translations */}
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-2 rounded-lg border p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 text-sm font-medium"><GitBranch className="h-4 w-4" /> Variants ({q.variants.length})</span>
                      {canAuthor && (
                        <Button type="button" variant="outline" size="sm" className="min-h-9" onClick={() => setShowVariantForm((v) => !v)}>
                          New variant
                        </Button>
                      )}
                    </div>
                    {q.variants.map((v) => (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => onSelectQuestion(v.id)}
                        className="block w-full rounded border px-2.5 py-1.5 text-left text-xs hover:bg-accent"
                      >
                        <span className="font-mono font-semibold">{v.bankCode ?? 'Q'}</span> · {v.title ?? 'Variant'} ({v.difficulty ?? '—'})
                      </button>
                    ))}
                    {showVariantForm && (
                      <form
                        onSubmit={(e: FormEvent) => { e.preventDefault(); createVariant.mutate(); }}
                        className="space-y-2 border-t pt-2"
                      >
                        <Label htmlFor="qb-var-body" className="text-xs">Variant question text</Label>
                        <Textarea id="qb-var-body" rows={2} required value={variantBody} onChange={(e) => setVariantBody(e.target.value)} />
                        <Select value={variantDiff} onValueChange={(v) => setVariantDiff(v as DifficultyLevel)}>
                          <SelectTrigger className="min-h-10" aria-label="Variant difficulty"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            {(Object.keys(DIFFICULTY_LABEL) as DifficultyLevel[]).map((d) => (
                              <SelectItem key={d} value={d}>{DIFFICULTY_LABEL[d]}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <Button type="submit" size="sm" className="min-h-10" disabled={createVariant.isPending}>Save variant</Button>
                      </form>
                    )}
                  </div>

                  <div className="space-y-2 rounded-lg border p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 text-sm font-medium"><Languages className="h-4 w-4" /> Translations ({q.translations.length})</span>
                      {canAuthor && (
                        <Button type="button" variant="outline" size="sm" className="min-h-9" onClick={() => setShowTransForm((v) => !v)}>
                          Add translation
                        </Button>
                      )}
                    </div>
                    {q.translations.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => onSelectQuestion(t.id)}
                        className="block w-full rounded border px-2.5 py-1.5 text-left text-xs hover:bg-accent"
                      >
                        <span className="font-mono font-semibold">{t.language.toUpperCase()}</span> · {t.bankCode ?? 'Q'} {t.title ? `— ${t.title}` : ''}
                      </button>
                    ))}
                    {showTransForm && (
                      <form
                        onSubmit={(e: FormEvent) => { e.preventDefault(); createTranslation.mutate(); }}
                        className="space-y-2 border-t pt-2"
                      >
                        <Select value={transLang} onValueChange={setTransLang}>
                          <SelectTrigger className="min-h-10" aria-label="Translation language"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            {LANGUAGE_OPTIONS.filter((l) => l.code !== q.language).map((l) => (
                              <SelectItem key={l.code} value={l.code}>{l.label}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <Label htmlFor="qb-tr-body" className="text-xs">Translated question text</Label>
                        <Textarea id="qb-tr-body" rows={2} required value={transBody} onChange={(e) => setTransBody(e.target.value)} />
                        <Button type="submit" size="sm" className="min-h-10" disabled={createTranslation.isPending}>Save translation</Button>
                      </form>
                    )}
                  </div>
                </div>
              </TabsContent>

              <TabsContent value="versions" className="mt-4 space-y-4">
                {q.versions.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No version snapshots recorded yet.</p>
                ) : (
                  <>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <Label htmlFor="qb-ver-left">Compare from</Label>
                        <Select value={compareLeft} onValueChange={setCompareLeft}>
                          <SelectTrigger id="qb-ver-left" className="min-h-11"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            {q.versions.map((v) => (
                              <SelectItem key={v.id} value={String(v.versionNumber)}>
                                v{v.versionNumber} — {v.changeNote ?? 'Snapshot'}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="qb-ver-right">Compare to</Label>
                        <Select value={compareRight} onValueChange={setCompareRight}>
                          <SelectTrigger id="qb-ver-right" className="min-h-11"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            {q.versions.map((v) => (
                              <SelectItem key={v.id} value={String(v.versionNumber)}>
                                v{v.versionNumber} — {v.changeNote ?? 'Snapshot'}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>

                    {leftVer && rightVer && (
                      <div className="overflow-x-auto rounded-lg border">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-secondary/60 text-muted-foreground">
                            <tr>
                              <th className="px-3 py-2 font-medium">Field</th>
                              <th className="px-3 py-2 font-medium tabular">v{leftVer.versionNumber}</th>
                              <th className="px-3 py-2 font-medium tabular">v{rightVer.versionNumber}</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y">
                            {DIFF_KEYS.map(({ key, label }) => {
                              const lv = formatSnapshotVal(leftVer.snapshot[key]);
                              const rv = formatSnapshotVal(rightVer.snapshot[key]);
                              const changed = lv !== rv;
                              if (lv === '—' && rv === '—') return null;
                              return (
                                <tr key={key} className={changed ? 'bg-warning/10' : ''}>
                                  <td className="px-3 py-2 font-medium">{label}</td>
                                  <td className="max-w-[220px] break-words px-3 py-2 text-muted-foreground">{lv}</td>
                                  <td className="max-w-[220px] break-words px-3 py-2">{rv}</td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}

                    <ul className="divide-y rounded-lg border">
                      {q.versions.map((v) => (
                        <li key={v.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs">
                          <div>
                            <span className="font-mono font-semibold tabular">v{v.versionNumber}</span>{' '}
                            <span>{v.changeNote ?? 'Saved snapshot'}</span>
                          </div>
                          <span className="text-muted-foreground">
                            {v.createdByName ?? 'Staff'} · {formatDateTime(v.createdAt)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </TabsContent>

              <TabsContent value="usage" className="mt-4">
                {q.usage.length === 0 ? (
                  <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
                    This question is not linked to any test yet.
                  </p>
                ) : (
                  <ul className="divide-y rounded-lg border bg-card">
                    {q.usage.map((u) => (
                      <li key={u.testId} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
                        <div>
                          <p className="font-medium">{u.testTitle}</p>
                          <p className="text-xs text-muted-foreground tabular">
                            {u.sectionName ? `${u.sectionName} · ` : ''}
                            {u.marksOverride !== null ? `${u.effectiveMarks} marks (override)` : `${u.effectiveMarks} marks`}
                            {' · '}{u.assignmentCount} assignment{u.assignmentCount === 1 ? '' : 's'}
                            {' · '}{u.attemptCount} attempt{u.attemptCount === 1 ? '' : 's'}
                          </p>
                        </div>
                        <Badge variant={u.published ? 'secondary' : 'outline'}>{u.published ? 'Published' : 'Draft'}</Badge>
                      </li>
                    ))}
                  </ul>
                )}
              </TabsContent>

              <TabsContent value="shares" className="mt-4 space-y-4">
                {canAuthor && availableDepts.length > 0 && (
                  <div className="flex flex-wrap items-end gap-2">
                    <div className="min-w-[200px] flex-1 space-y-1.5">
                      <Label htmlFor="qb-share-dept">Share with department</Label>
                      <Select value={shareDept} onValueChange={setShareDept}>
                        <SelectTrigger id="qb-share-dept" className="min-h-11"><SelectValue placeholder="Choose department" /></SelectTrigger>
                        <SelectContent>
                          {availableDepts.map((d) => (
                            <SelectItem key={d.id} value={d.id}>{d.name} ({d.code})</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <Button type="button" className="min-h-11" disabled={!shareDept || addShare.isPending} onClick={() => addShare.mutate()}>
                      <Share2 className="mr-1.5 h-4 w-4" /> Share
                    </Button>
                  </div>
                )}

                {q.shares.length === 0 ? (
                  <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
                    Not explicitly shared with any additional departments.
                  </p>
                ) : (
                  <ul className="divide-y rounded-lg border bg-card">
                    {q.shares.map((s) => (
                      <li key={s.id} className="flex items-center justify-between gap-2 px-4 py-3 text-sm">
                        <div>
                          <p className="font-medium">{s.name} ({s.code})</p>
                          <p className="text-xs text-muted-foreground">Shared {formatDateTime(s.createdAt)}{s.sharedByName ? ` by ${s.sharedByName}` : ''}</p>
                        </div>
                        {canAuthor && (
                          <Button type="button" variant="ghost" size="icon" className="h-11 w-11" aria-label={`Unshare from ${s.name}`} onClick={() => removeShare.mutate(s.departmentId)}>
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </TabsContent>
            </Tabs>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
