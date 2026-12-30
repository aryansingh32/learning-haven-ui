import { useMemo, useState, type FormEvent } from 'react';
import { useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  Archive,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Copy,
  Eye,
  FileText,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react';
import { api, del, patch, post } from '@/api/client';
import type { TestSummary } from '@/api/types';
import { EmptyState, ErrorNote, PageHeader, formatDateTime } from '@/components/common';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { useCampus, useOrg } from '@/context/CampusContext';
import { BankImportExportTab } from '@/components/questionBank/BankImportExportTab';
import { MathText } from '@/components/questionBank/MathText';
import { QuestionDetailDialog } from '@/components/questionBank/QuestionDetailDialog';
import { QuestionEditorDialog } from '@/components/questionBank/QuestionEditorDialog';
import { StudentPaperPreviewDialog } from '@/components/questionBank/StudentPaperPreviewDialog';
import {
  BLOOM_LABEL,
  DIFFICULTY_LABEL,
  LANGUAGE_OPTIONS,
  REVIEW_STATUS_LABEL,
  TYPE_SHORT,
  type BankQuestion,
  type BankQuestionType,
  type BloomLevel,
  type DepartmentOption,
  type DifficultyLevel,
  type DuplicatesResponse,
  type QuestionGroup,
  type QuestionListResponse,
  type ReviewStatus,
} from '@/components/questionBank/types';

function jwtSubOf(token: string | undefined): string | undefined {
  if (!token) return undefined;
  try {
    const part = token.split('.')[1];
    if (!part) return undefined;
    const json = JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/')));
    return typeof json?.sub === 'string' ? json.sub : undefined;
  } catch {
    return undefined;
  }
}

function ListSkeleton() {
  return (
    <div className="space-y-2" role="status" aria-label="Loading questions">
      {Array.from({ length: 6 }).map((_, i) => (
        <div key={i} className="h-16 animate-pulse rounded-lg border bg-card/70" />
      ))}
    </div>
  );
}

export default function QuestionBank() {
  const { orgId } = useParams();
  const qc = useQueryClient();
  const { session } = useCampus();
  const { can } = useOrg(orgId);
  const currentUserId = useMemo(() => jwtSubOf(session?.accessToken), [session?.accessToken]);

  const canAuthor = can('content.create');
  const canReview = can('assessments.create');
  const canExport = canAuthor || canReview || can('reports.export');
  const canManageOrg = can('org.manage') || (can('members.manage') && canAuthor && canReview);
  const canView = canAuthor || canReview || can('reports.view');

  const [tab, setTab] = useState<'all' | 'review' | 'duplicates' | 'groups' | 'import'>('all');

  // Filters
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [difficultyFilter, setDifficultyFilter] = useState<string>('all');
  const [bloomFilter, setBloomFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [topicFilter, setTopicFilter] = useState<string>('all');
  const [unitFilter, setUnitFilter] = useState<string>('all');
  const [tagFilter, setTagFilter] = useState<string>('all');
  const [languageFilter, setLanguageFilter] = useState<string>('all');
  const [departmentFilter, setDepartmentFilter] = useState<string>('all');
  const [showArchived, setShowArchived] = useState(false);
  const [sort, setSort] = useState('updated_desc');
  const [page, setPage] = useState(1);
  const [dupThreshold, setDupThreshold] = useState('0.75');

  // Dialog states
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<BankQuestion | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<BankQuestion | null>(null);
  const [archiveReason, setArchiveReason] = useState('');
  const [restoreTarget, setRestoreTarget] = useState<BankQuestion | null>(null);

  // Passage dialog state
  const [groupDialogOpen, setGroupDialogOpen] = useState(false);
  const [editingGroup, setEditingGroup] = useState<QuestionGroup | null>(null);
  const [groupTitle, setGroupTitle] = useState('');
  const [groupStimulus, setGroupStimulus] = useState('');
  const [archiveGroupTarget, setArchiveGroupTarget] = useState<QuestionGroup | null>(null);

  // Student paper preview picker
  const [previewPickerOpen, setPreviewPickerOpen] = useState(false);
  const [previewTestId, setPreviewTestId] = useState<string | null>(null);

  const queryParams = useMemo(() => {
    const p = new URLSearchParams();
    p.set('page', String(page));
    p.set('pageSize', '25');
    p.set('sort', sort);
    if (search.trim()) p.set('q', search.trim());
    if (typeFilter !== 'all') p.set('type', typeFilter);
    if (difficultyFilter !== 'all') p.set('difficulty', difficultyFilter);
    if (bloomFilter !== 'all') p.set('bloomLevel', bloomFilter);
    if (statusFilter !== 'all') p.set('reviewStatus', statusFilter);
    if (topicFilter !== 'all') p.set('topic', topicFilter);
    if (unitFilter !== 'all') p.set('unit', unitFilter);
    if (tagFilter !== 'all') p.set('tag', tagFilter);
    if (languageFilter !== 'all') p.set('language', languageFilter);
    if (departmentFilter !== 'all') p.set('departmentId', departmentFilter);
    if (showArchived) p.set('archived', 'true');
    return p.toString();
  }, [page, sort, search, typeFilter, difficultyFilter, bloomFilter, statusFilter, topicFilter, unitFilter, tagFilter, languageFilter, departmentFilter, showArchived]);

  const exportParams = useMemo(() => {
    const p = new URLSearchParams(queryParams);
    p.delete('page');
    p.delete('pageSize');
    return p.toString();
  }, [queryParams]);

  const listQuery = useQuery({
    queryKey: ['qb-list', orgId, queryParams],
    queryFn: () => api<QuestionListResponse>(`/orgs/${orgId}/question-bank?${queryParams}`),
    enabled: Boolean(orgId) && canView,
  });

  const reviewQueueQuery = useQuery({
    queryKey: ['qb-review', orgId],
    queryFn: () => api<QuestionListResponse>(`/orgs/${orgId}/question-bank?reviewStatus=in_review&pageSize=100`),
    enabled: Boolean(orgId) && canView,
  });

  const duplicatesQuery = useQuery({
    queryKey: ['qb-dups', orgId, dupThreshold],
    queryFn: () => api<DuplicatesResponse>(`/orgs/${orgId}/question-bank/duplicates?threshold=${dupThreshold}`),
    enabled: Boolean(orgId) && canView && tab === 'duplicates',
  });

  const groupsQuery = useQuery({
    queryKey: ['qb-groups', orgId],
    queryFn: () => api<QuestionGroup[]>(`/orgs/${orgId}/question-bank/groups`),
    enabled: Boolean(orgId) && canView,
  });

  const deptsQuery = useQuery({
    queryKey: ['departments', orgId],
    queryFn: () => api<DepartmentOption[]>(`/orgs/${orgId}/departments`),
    enabled: Boolean(orgId) && canView,
  });

  const testsQuery = useQuery({
    queryKey: ['tests', orgId],
    queryFn: () => api<TestSummary[]>(`/orgs/${orgId}/tests`),
    enabled: Boolean(orgId) && (canAuthor || canReview) && previewPickerOpen,
  });

  const invalidateAll = () => {
    qc.invalidateQueries({ queryKey: ['qb-list', orgId] });
    qc.invalidateQueries({ queryKey: ['qb-review', orgId] });
    qc.invalidateQueries({ queryKey: ['qb-dups', orgId] });
    qc.invalidateQueries({ queryKey: ['qb-groups', orgId] });
    if (detailId) qc.invalidateQueries({ queryKey: ['qb-detail', orgId, detailId] });
  };

  const archiveMutation = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      post(`/orgs/${orgId}/question-bank/${id}/archive`, { reason: reason.trim() || undefined }),
    onSuccess: () => {
      toast.success('Question archived');
      setArchiveTarget(null);
      setArchiveReason('');
      invalidateAll();
    },
    onError: (e) => toast.error(e.message),
  });

  const restoreMutation = useMutation({
    mutationFn: (id: string) => post(`/orgs/${orgId}/question-bank/${id}/restore`, {}),
    onSuccess: () => {
      toast.success('Question restored as draft');
      setRestoreTarget(null);
      invalidateAll();
    },
    onError: (e) => toast.error(e.message),
  });

  const duplicateMutation = useMutation({
    mutationFn: (id: string) => post<BankQuestion>(`/orgs/${orgId}/question-bank/${id}/duplicate`, {}),
    onSuccess: (cloned) => {
      toast.success(`Duplicated as ${cloned.bankCode ?? 'draft'}`);
      invalidateAll();
    },
    onError: (e) => toast.error(e.message),
  });

  const saveGroup = useMutation({
    mutationFn: () => {
      if (editingGroup) {
        return patch(`/orgs/${orgId}/question-bank/groups/${editingGroup.id}`, {
          title: groupTitle.trim(),
          stimulus: groupStimulus.trim(),
        });
      }
      return post(`/orgs/${orgId}/question-bank/groups`, {
        title: groupTitle.trim(),
        stimulus: groupStimulus.trim(),
      });
    },
    onSuccess: () => {
      toast.success(editingGroup ? 'Passage updated' : 'Passage created');
      setGroupDialogOpen(false);
      setEditingGroup(null);
      setGroupTitle('');
      setGroupStimulus('');
      invalidateAll();
    },
    onError: (e) => toast.error(e.message),
  });

  const archiveGroup = useMutation({
    mutationFn: (id: string) => del(`/orgs/${orgId}/question-bank/groups/${id}`),
    onSuccess: () => {
      toast.success('Passage archived');
      setArchiveGroupTarget(null);
      invalidateAll();
    },
    onError: (e) => toast.error(e.message),
  });

  const resetFilters = () => {
    setSearch('');
    setTypeFilter('all');
    setDifficultyFilter('all');
    setBloomFilter('all');
    setStatusFilter('all');
    setTopicFilter('all');
    setUnitFilter('all');
    setTagFilter('all');
    setLanguageFilter('all');
    setDepartmentFilter('all');
    setShowArchived(false);
    setPage(1);
  };

  if (!canView) {
    return (
      <EmptyState title="No access to Question Bank">
        Ask your college administrator for content authoring, assessment creation, or reporting permissions.
      </EmptyState>
    );
  }

  const data = listQuery.data;
  const reviewCount = reviewQueueQuery.data?.total ?? data?.facets.reviewCounts?.in_review ?? 0;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Question Bank"
        description="Central versioned, review-gated repository of reusable questions, comprehension passages, difficulty variants, near-duplicate scans, and bulk CSV/QTI import/export."
        docsSection="question-types"
        actions={
          <>
            {(canAuthor || canReview) && (
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                onClick={() => setPreviewPickerOpen(true)}
              >
                <Eye className="mr-1.5 h-4 w-4" /> Paper preview
              </Button>
            )}
            {canAuthor && (
              <Button
                type="button"
                className="min-h-11"
                onClick={() => { setEditing(null); setEditorOpen(true); }}
              >
                <Plus className="mr-1.5 h-4 w-4" /> New question
              </Button>
            )}
          </>
        }
      />

      <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)}>
        <div className="max-w-full overflow-x-auto pb-1">
          <TabsList className="inline-flex h-auto min-h-11 w-max flex-nowrap justify-start gap-1 p-1">
            <TabsTrigger value="all" className="min-h-10 whitespace-nowrap px-3 tabular">
              All Questions{data ? ` (${data.total})` : ''}
            </TabsTrigger>
            <TabsTrigger value="review" className="min-h-10 whitespace-nowrap px-3 tabular">
              Review Queue ({reviewCount})
            </TabsTrigger>
            <TabsTrigger value="duplicates" className="min-h-10 whitespace-nowrap px-3">
              Duplicates
            </TabsTrigger>
            <TabsTrigger value="groups" className="min-h-10 whitespace-nowrap px-3 tabular">
              Passages ({groupsQuery.data?.length ?? 0})
            </TabsTrigger>
            <TabsTrigger value="import" className="min-h-10 whitespace-nowrap px-3">
              Import / Export
            </TabsTrigger>
          </TabsList>
        </div>

        {/* ── ALL QUESTIONS TAB ─────────────────────────────────────────────── */}
        <TabsContent value="all" className="mt-4 space-y-4">
          <div className="space-y-3 rounded-lg border bg-card p-3 sm:p-4">
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  aria-label="Search questions"
                  className="min-h-11 pl-9"
                  placeholder="Search by code (Q-00001), title, prompt, or topic…"
                  value={search}
                  onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                />
              </div>
              <Select value={sort} onValueChange={(v) => { setSort(v); setPage(1); }}>
                <SelectTrigger aria-label="Sort questions" className="min-h-11 sm:w-48">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="updated_desc">Recently updated</SelectItem>
                  <SelectItem value="created_desc">Newest first</SelectItem>
                  <SelectItem value="bank_code">Bank code</SelectItem>
                  <SelectItem value="marks_desc">Highest marks</SelectItem>
                  <SelectItem value="difficulty">Difficulty</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
              <Select value={typeFilter} onValueChange={(v) => { setTypeFilter(v); setPage(1); }}>
                <SelectTrigger aria-label="Filter by type" className="min-h-11"><SelectValue placeholder="Type" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All types</SelectItem>
                  {(Object.keys(TYPE_SHORT) as BankQuestionType[]).map((t) => (
                    <SelectItem key={t} value={t}>{TYPE_SHORT[t]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select value={difficultyFilter} onValueChange={(v) => { setDifficultyFilter(v); setPage(1); }}>
                <SelectTrigger aria-label="Filter by difficulty" className="min-h-11"><SelectValue placeholder="Difficulty" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All difficulty</SelectItem>
                  {(Object.keys(DIFFICULTY_LABEL) as DifficultyLevel[]).map((d) => (
                    <SelectItem key={d} value={d}>{DIFFICULTY_LABEL[d]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select value={bloomFilter} onValueChange={(v) => { setBloomFilter(v); setPage(1); }}>
                <SelectTrigger aria-label="Filter by Bloom level" className="min-h-11"><SelectValue placeholder="Bloom level" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Bloom</SelectItem>
                  {(Object.keys(BLOOM_LABEL) as BloomLevel[]).map((b) => (
                    <SelectItem key={b} value={b}>{BLOOM_LABEL[b]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select value={statusFilter} onValueChange={(v) => { setStatusFilter(v); setPage(1); }}>
                <SelectTrigger aria-label="Filter by review status" className="min-h-11"><SelectValue placeholder="Status" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All statuses</SelectItem>
                  {(Object.keys(REVIEW_STATUS_LABEL) as ReviewStatus[]).map((s) => (
                    <SelectItem key={s} value={s}>{REVIEW_STATUS_LABEL[s]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select value={languageFilter} onValueChange={(v) => { setLanguageFilter(v); setPage(1); }}>
                <SelectTrigger aria-label="Filter by language" className="min-h-11"><SelectValue placeholder="Language" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All languages</SelectItem>
                  {LANGUAGE_OPTIONS.map((l) => (
                    <SelectItem key={l.code} value={l.code}>{l.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>

              {(data?.facets.topics.length ?? 0) > 0 && (
                <Select value={topicFilter} onValueChange={(v) => { setTopicFilter(v); setPage(1); }}>
                  <SelectTrigger aria-label="Filter by topic" className="min-h-11"><SelectValue placeholder="Topic" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All topics</SelectItem>
                    {data!.facets.topics.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}
                  </SelectContent>
                </Select>
              )}

              {(data?.facets.units.length ?? 0) > 0 && (
                <Select value={unitFilter} onValueChange={(v) => { setUnitFilter(v); setPage(1); }}>
                  <SelectTrigger aria-label="Filter by unit" className="min-h-11"><SelectValue placeholder="Unit" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All units</SelectItem>
                    {data!.facets.units.map((u) => <SelectItem key={u} value={u}>{u}</SelectItem>)}
                  </SelectContent>
                </Select>
              )}

              {(data?.facets.tags.length ?? 0) > 0 && (
                <Select value={tagFilter} onValueChange={(v) => { setTagFilter(v); setPage(1); }}>
                  <SelectTrigger aria-label="Filter by tag" className="min-h-11"><SelectValue placeholder="Tag" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All tags</SelectItem>
                    {data!.facets.tags.map((t) => <SelectItem key={t} value={t}>#{t}</SelectItem>)}
                  </SelectContent>
                </Select>
              )}

              {(deptsQuery.data?.length ?? 0) > 0 && (
                <Select value={departmentFilter} onValueChange={(v) => { setDepartmentFilter(v); setPage(1); }}>
                  <SelectTrigger aria-label="Filter by department" className="min-h-11"><SelectValue placeholder="Department" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All departments</SelectItem>
                    {deptsQuery.data!.map((d) => <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-2">
                <Switch id="qb-show-archived" checked={showArchived} onCheckedChange={(v) => { setShowArchived(v); setPage(1); }} />
                <Label htmlFor="qb-show-archived" className="text-xs text-muted-foreground">Show archived only</Label>
              </div>
              <Button type="button" variant="ghost" size="sm" className="min-h-9" onClick={resetFilters}>
                Clear filters
              </Button>
            </div>
          </div>

          {listQuery.isLoading && <ListSkeleton />}
          {listQuery.error && (
            <ErrorNote error={listQuery.error} onRetry={() => void listQuery.refetch()} retrying={listQuery.isFetching} />
          )}

          {!listQuery.isLoading && !listQuery.error && data && data.items.length === 0 && (
            <EmptyState
              title={showArchived ? 'No archived questions' : 'No matching questions'}
              action={
                canAuthor && !showArchived ? (
                  <Button type="button" className="min-h-11" onClick={() => { setEditing(null); setEditorOpen(true); }}>
                    <Plus className="mr-1.5 h-4 w-4" /> Create first question
                  </Button>
                ) : undefined
              }
            >
              {showArchived
                ? 'Archived questions remain safely preserved here for version and exam history.'
                : 'Try adjusting your filters, or add a reusable question to start building your bank.'}
            </EmptyState>
          )}

          {!listQuery.isLoading && data && data.items.length > 0 && (
            <>
              {/* Mobile cards (390px friendly) */}
              <ul className="space-y-3 md:hidden">
                {data.items.map((q) => (
                  <li key={q.id} className="rounded-lg border bg-card p-3.5">
                    <button
                      type="button"
                      className="w-full text-left"
                      onClick={() => setDetailId(q.id)}
                    >
                      <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-xs font-semibold text-primary tabular">{q.bankCode ?? 'Q'}</span>
                        <Badge variant="outline">{TYPE_SHORT[q.type]}</Badge>
                        {q.difficulty && <Badge variant="secondary">{DIFFICULTY_LABEL[q.difficulty]}</Badge>}
                        <Badge variant={q.reviewStatus === 'approved' ? 'secondary' : 'outline'}>
                          {REVIEW_STATUS_LABEL[q.reviewStatus]}
                        </Badge>
                        {q.hasLatex && <Badge variant="secondary">LaTeX</Badge>}
                      </div>
                      <p className="line-clamp-2 text-sm font-medium">{q.title ?? q.body}</p>
                      <p className="mt-1 text-xs text-muted-foreground tabular">
                        {q.marks} {q.marks === 1 ? 'mark' : 'marks'} · v{q.versionCount} · Used in {q.usageCount}
                        {q.topic ? ` · ${q.topic}` : ''}
                      </p>
                    </button>
                    {canAuthor && (
                      <div className="mt-3 flex flex-wrap gap-2 border-t pt-2">
                        {!q.archivedAt && (
                          <Button type="button" variant="outline" size="sm" className="min-h-11 flex-1" onClick={() => { setEditing(q); setEditorOpen(true); }}>
                            <Pencil className="mr-1.5 h-3.5 w-3.5" /> Edit
                          </Button>
                        )}
                        <Button type="button" variant="outline" size="sm" className="min-h-11 flex-1" onClick={() => duplicateMutation.mutate(q.id)}>
                          <Copy className="mr-1.5 h-3.5 w-3.5" /> Clone
                        </Button>
                        {!q.archivedAt ? (
                          <Button type="button" variant="outline" size="sm" className="min-h-11" onClick={() => setArchiveTarget(q)}>
                            <Archive className="h-3.5 w-3.5" />
                            <span className="sr-only">Archive</span>
                          </Button>
                        ) : (
                          <Button type="button" variant="outline" size="sm" className="min-h-11" onClick={() => setRestoreTarget(q)}>
                            <RotateCcw className="h-3.5 w-3.5" />
                            <span className="sr-only">Restore</span>
                          </Button>
                        )}
                      </div>
                    )}
                  </li>
                ))}
              </ul>

              {/* Desktop table */}
              <div className="hidden overflow-x-auto rounded-lg border bg-card md:block">
                <table className="w-full text-left text-sm">
                  <thead className="border-b bg-secondary/50 text-xs uppercase tracking-wide text-muted-foreground">
                    <tr>
                      <th className="px-4 py-3 font-medium">Question</th>
                      <th className="px-3 py-3 font-medium">Type</th>
                      <th className="px-3 py-3 font-medium">Level</th>
                      <th className="px-3 py-3 font-medium">Status</th>
                      <th className="px-3 py-3 font-medium text-right">Marks</th>
                      <th className="px-3 py-3 font-medium text-right">Ver / Use</th>
                      <th className="px-3 py-3 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {data.items.map((q) => (
                      <tr key={q.id} className="hover:bg-accent/40">
                        <td className="max-w-md px-4 py-3">
                          <button type="button" className="w-full text-left" onClick={() => setDetailId(q.id)}>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono text-xs font-semibold text-primary tabular">{q.bankCode ?? 'Q'}</span>
                              {q.hasLatex && <Badge variant="secondary" className="text-[10px]">LaTeX</Badge>}
                              {q.language !== 'en' && <Badge variant="outline" className="text-[10px] uppercase">{q.language}</Badge>}
                              {q.groupTitle && <Badge variant="outline" className="text-[10px]"><BookOpen className="mr-1 h-3 w-3" />Passage</Badge>}
                            </div>
                            <p className="mt-0.5 line-clamp-2 font-medium">{q.title ?? q.body}</p>
                            <p className="mt-0.5 truncate text-xs text-muted-foreground">
                              {[q.unit, q.chapter, q.topic, q.subtopic].filter(Boolean).join(' › ') || 'Untagged'}
                            </p>
                          </button>
                        </td>
                        <td className="px-3 py-3"><Badge variant="outline">{TYPE_SHORT[q.type]}</Badge></td>
                        <td className="px-3 py-3 text-xs">
                          <div>{q.difficulty ? DIFFICULTY_LABEL[q.difficulty] : '—'}</div>
                          {q.bloomLevel && <div className="text-muted-foreground">{BLOOM_LABEL[q.bloomLevel]}</div>}
                        </td>
                        <td className="px-3 py-3">
                          <Badge variant={q.reviewStatus === 'approved' ? 'secondary' : 'outline'}>
                            {REVIEW_STATUS_LABEL[q.reviewStatus]}
                          </Badge>
                        </td>
                        <td className="px-3 py-3 text-right font-medium tabular">
                          {q.marks}
                          {q.negativeMarks > 0 && <div className="text-xs text-muted-foreground">-{q.negativeMarks}</div>}
                        </td>
                        <td className="px-3 py-3 text-right text-xs text-muted-foreground tabular">
                          v{q.versionCount} / {q.usageCount}
                        </td>
                        <td className="px-3 py-3 text-right">
                          <div className="flex justify-end gap-1">
                            <Button type="button" variant="ghost" size="icon" className="h-9 w-9" aria-label={`Inspect ${q.bankCode ?? 'question'}`} onClick={() => setDetailId(q.id)}>
                              <Eye className="h-4 w-4" />
                            </Button>
                            {canAuthor && !q.archivedAt && (
                              <Button type="button" variant="ghost" size="icon" className="h-9 w-9" aria-label={`Edit ${q.bankCode ?? 'question'}`} onClick={() => { setEditing(q); setEditorOpen(true); }}>
                                <Pencil className="h-4 w-4" />
                              </Button>
                            )}
                            {canAuthor && !q.archivedAt && (
                              <Button type="button" variant="ghost" size="icon" className="h-9 w-9" aria-label={`Archive ${q.bankCode ?? 'question'}`} onClick={() => setArchiveTarget(q)}>
                                <Archive className="h-4 w-4" />
                              </Button>
                            )}
                            {canAuthor && q.archivedAt && (
                              <Button type="button" variant="ghost" size="icon" className="h-9 w-9" aria-label={`Restore ${q.bankCode ?? 'question'}`} onClick={() => setRestoreTarget(q)}>
                                <RotateCcw className="h-4 w-4" />
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <p className="text-muted-foreground tabular">
                  Page {data.page} of {data.totalPages} ({data.total} total)
                </p>
                <div className="flex gap-2">
                  <Button type="button" variant="outline" size="sm" className="min-h-11" disabled={data.page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
                    <ChevronLeft className="mr-1 h-4 w-4" /> Previous
                  </Button>
                  <Button type="button" variant="outline" size="sm" className="min-h-11" disabled={data.page >= data.totalPages} onClick={() => setPage((p) => p + 1)}>
                    Next <ChevronRight className="ml-1 h-4 w-4" />
                  </Button>
                </div>
              </div>
            </>
          )}
        </TabsContent>

        {/* ── REVIEW QUEUE TAB ──────────────────────────────────────────────── */}
        <TabsContent value="review" className="mt-4 space-y-3">
          {reviewQueueQuery.isLoading && <ListSkeleton />}
          {reviewQueueQuery.error && (
            <ErrorNote error={reviewQueueQuery.error} onRetry={() => void reviewQueueQuery.refetch()} retrying={reviewQueueQuery.isFetching} />
          )}
          {!reviewQueueQuery.isLoading && (reviewQueueQuery.data?.items.length ?? 0) === 0 && (
            <EmptyState title="Review queue is clear">
              Submit draft questions for peer review to verify accuracy before adding them to exams.
            </EmptyState>
          )}
          {(reviewQueueQuery.data?.items.length ?? 0) > 0 && (
            <ul className="divide-y rounded-lg border bg-card">
              {reviewQueueQuery.data!.items.map((q) => (
                <li key={q.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-xs font-semibold text-primary tabular">{q.bankCode ?? 'Q'}</span>
                      <Badge variant="outline">{TYPE_SHORT[q.type]}</Badge>
                      {q.difficulty && <Badge variant="secondary">{DIFFICULTY_LABEL[q.difficulty]}</Badge>}
                    </div>
                    <p className="mt-0.5 truncate text-sm font-medium">{q.title ?? q.body}</p>
                    <p className="text-xs text-muted-foreground">
                      Author: {q.authorName ?? 'Staff'} · Updated {formatDateTime(q.updatedAt)}
                    </p>
                  </div>
                  <Button type="button" size="sm" className="min-h-11" onClick={() => setDetailId(q.id)}>
                    Review question
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </TabsContent>

        {/* ── DUPLICATES TAB ────────────────────────────────────────────────── */}
        <TabsContent value="duplicates" className="mt-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card p-3 sm:p-4">
            <p className="text-sm text-muted-foreground">
              Scans up to 500 active questions using normalized SHA-256 hashes (exact) and token/trigram similarity (near).
            </p>
            <Select value={dupThreshold} onValueChange={setDupThreshold}>
              <SelectTrigger aria-label="Similarity threshold" className="min-h-11 w-44"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="0.65">65%+ similarity</SelectItem>
                <SelectItem value="0.75">75%+ similarity</SelectItem>
                <SelectItem value="0.85">85%+ similarity</SelectItem>
                <SelectItem value="0.95">95%+ similarity</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {duplicatesQuery.isLoading && <ListSkeleton />}
          {duplicatesQuery.error && (
            <ErrorNote error={duplicatesQuery.error} onRetry={() => void duplicatesQuery.refetch()} retrying={duplicatesQuery.isFetching} />
          )}
          {duplicatesQuery.data && duplicatesQuery.data.exactGroups.length === 0 && duplicatesQuery.data.nearPairs.length === 0 && (
            <EmptyState title="No duplicate questions detected">
              Scanned {duplicatesQuery.data.scannedCount} active questions with no matches above {Math.round(duplicatesQuery.data.threshold * 100)}%.
            </EmptyState>
          )}

          {duplicatesQuery.data && (duplicatesQuery.data.exactGroups.length > 0 || duplicatesQuery.data.nearPairs.length > 0) && (
            <div className="space-y-4">
              {duplicatesQuery.data.exactGroups.map((g, idx) => (
                <div key={`ex-${idx}`} className="rounded-lg border border-destructive/30 bg-card p-4">
                  <div className="mb-2 flex items-center gap-2">
                    <Badge variant="outline" className="border-destructive/40 text-destructive">Exact duplicate (100%)</Badge>
                    <span className="text-xs text-muted-foreground tabular">{g.questions.length} questions</span>
                  </div>
                  <ul className="space-y-2">
                    {g.questions.map((q) => (
                      <li key={q.id} className="flex flex-wrap items-center justify-between gap-2 rounded border px-3 py-2 text-sm">
                        <span className="min-w-0 flex-1 truncate">
                          <span className="mr-2 font-mono text-xs font-semibold text-primary tabular">{q.bankCode ?? 'Q'}</span>
                          {q.title ?? q.body}
                        </span>
                        <Button type="button" variant="outline" size="sm" className="min-h-9" onClick={() => setDetailId(q.id)}>Open</Button>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
              {duplicatesQuery.data.nearPairs.map((g, idx) => (
                <div key={`nr-${idx}`} className="rounded-lg border border-warning/40 bg-card p-4">
                  <div className="mb-2 flex items-center gap-2">
                    <Badge variant="outline" className="border-warning/60 text-foreground tabular">
                      Near match ({Math.round(g.similarity * 100)}%)
                    </Badge>
                  </div>
                  <ul className="space-y-2">
                    {g.questions.map((q) => (
                      <li key={q.id} className="flex flex-wrap items-center justify-between gap-2 rounded border px-3 py-2 text-sm">
                        <span className="min-w-0 flex-1 truncate">
                          <span className="mr-2 font-mono text-xs font-semibold text-primary tabular">{q.bankCode ?? 'Q'}</span>
                          {q.title ?? q.body}
                        </span>
                        <Button type="button" variant="outline" size="sm" className="min-h-9" onClick={() => setDetailId(q.id)}>Open</Button>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </TabsContent>

        {/* ── PASSAGES / GROUPS TAB ─────────────────────────────────────────── */}
        <TabsContent value="groups" className="mt-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-muted-foreground">Shared reading passages, case studies, and comprehension stimuli.</p>
            {canAuthor && (
              <Button
                type="button"
                className="min-h-11"
                onClick={() => { setEditingGroup(null); setGroupTitle(''); setGroupStimulus(''); setGroupDialogOpen(true); }}
              >
                <Plus className="mr-1.5 h-4 w-4" /> New passage
              </Button>
            )}
          </div>

          {groupsQuery.isLoading && <ListSkeleton />}
          {groupsQuery.error && (
            <ErrorNote error={groupsQuery.error} onRetry={() => void groupsQuery.refetch()} retrying={groupsQuery.isFetching} />
          )}
          {!groupsQuery.isLoading && (groupsQuery.data?.length ?? 0) === 0 && (
            <EmptyState
              title="No passages yet"
              action={
                canAuthor ? (
                  <Button type="button" className="min-h-11" onClick={() => { setEditingGroup(null); setGroupTitle(''); setGroupStimulus(''); setGroupDialogOpen(true); }}>
                    Add first passage
                  </Button>
                ) : undefined
              }
            >
              Group multiple questions under a shared stimulus or reading comprehension passage.
            </EmptyState>
          )}
          {(groupsQuery.data?.length ?? 0) > 0 && (
            <div className="grid gap-3 md:grid-cols-2">
              {groupsQuery.data!.map((g) => (
                <div key={g.id} className="flex flex-col justify-between gap-3 rounded-lg border bg-card p-4">
                  <div>
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <h3 className="flex items-center gap-1.5 font-semibold">
                        <FileText className="h-4 w-4 text-primary" /> {g.title ?? 'Untitled passage'}
                      </h3>
                      <Badge variant="outline" className="tabular">{g.questionCount} linked</Badge>
                    </div>
                    <p className="line-clamp-4 text-sm text-muted-foreground"><MathText text={g.stimulus} /></p>
                  </div>
                  {canAuthor && (
                    <div className="flex gap-2 border-t pt-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="min-h-10"
                        onClick={() => {
                          setEditingGroup(g);
                          setGroupTitle(g.title ?? '');
                          setGroupStimulus(g.stimulus);
                          setGroupDialogOpen(true);
                        }}
                      >
                        <Pencil className="mr-1.5 h-3.5 w-3.5" /> Edit
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="min-h-10 text-destructive"
                        onClick={() => setArchiveGroupTarget(g)}
                      >
                        <Trash2 className="mr-1.5 h-3.5 w-3.5" /> Archive
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </TabsContent>

        {/* ── IMPORT / EXPORT TAB ───────────────────────────────────────────── */}
        <TabsContent value="import" className="mt-4">
          <BankImportExportTab
            orgId={orgId!}
            canAuthor={canAuthor}
            canExport={canExport}
            exportQuery={exportParams}
            onImported={() => { invalidateAll(); setTab('all'); }}
          />
        </TabsContent>
      </Tabs>

      {/* Editor Dialog */}
      <QuestionEditorDialog
        open={editorOpen}
        onOpenChange={setEditorOpen}
        orgId={orgId!}
        initial={editing}
        departments={deptsQuery.data ?? []}
        groups={groupsQuery.data ?? []}
        onSaved={(id) => { invalidateAll(); setDetailId(id); }}
      />

      {/* Detail / Versions / Usage / Shares / Review Dialog */}
      <QuestionDetailDialog
        open={Boolean(detailId)}
        onOpenChange={(o) => { if (!o) setDetailId(null); }}
        orgId={orgId!}
        questionId={detailId}
        departments={deptsQuery.data ?? []}
        canAuthor={canAuthor}
        canReview={canReview}
        canManageOrg={canManageOrg}
        currentUserId={currentUserId}
        onEdit={(q) => { setEditing(q); setEditorOpen(true); }}
        onSelectQuestion={(id) => setDetailId(id)}
        onArchiveRequest={(q) => setArchiveTarget(q)}
        onRestoreRequest={(q) => setRestoreTarget(q)}
      />

      {/* Archive AlertDialog */}
      <Dialog open={Boolean(archiveTarget)} onOpenChange={(o) => { if (!o && !archiveMutation.isPending) { setArchiveTarget(null); setArchiveReason(''); } }}>
        <DialogContent role="alertdialog">
          <DialogHeader>
            <DialogTitle>Archive {archiveTarget?.bankCode ?? 'question'}?</DialogTitle>
            <DialogDescription>
              Archived questions are hidden from active browsing and cannot be edited until restored. All version snapshots and past exam records stay intact.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="qb-archive-reason">Reason (optional)</Label>
            <Input id="qb-archive-reason" className="min-h-11" value={archiveReason} onChange={(e) => setArchiveReason(e.target.value)} placeholder="e.g. Superseded by v2" />
          </div>
          <DialogFooter className="gap-2 sm:space-x-0">
            <Button type="button" variant="outline" className="min-h-11" onClick={() => setArchiveTarget(null)} disabled={archiveMutation.isPending}>Cancel</Button>
            <Button type="button" variant="destructive" className="min-h-11" disabled={archiveMutation.isPending} onClick={() => archiveTarget && archiveMutation.mutate({ id: archiveTarget.id, reason: archiveReason })}>
              Archive question
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Restore AlertDialog */}
      <Dialog open={Boolean(restoreTarget)} onOpenChange={(o) => { if (!o && !restoreMutation.isPending) setRestoreTarget(null); }}>
        <DialogContent role="alertdialog">
          <DialogHeader>
            <DialogTitle>Restore {restoreTarget?.bankCode ?? 'question'}?</DialogTitle>
            <DialogDescription>
              Restoring returns this question to Draft status so it can be edited or submitted for review again.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:space-x-0">
            <Button type="button" variant="outline" className="min-h-11" onClick={() => setRestoreTarget(null)} disabled={restoreMutation.isPending}>Cancel</Button>
            <Button type="button" className="min-h-11" disabled={restoreMutation.isPending} onClick={() => restoreTarget && restoreMutation.mutate(restoreTarget.id)}>
              Restore as draft
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Passage Create / Edit Dialog */}
      <Dialog open={groupDialogOpen} onOpenChange={(o) => { if (!saveGroup.isPending) setGroupDialogOpen(o); }}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>{editingGroup ? 'Edit passage' : 'New passage'}</DialogTitle>
            <DialogDescription>Shared reading stimulus linked to one or more questions.</DialogDescription>
          </DialogHeader>
          <form onSubmit={(e: FormEvent) => { e.preventDefault(); saveGroup.mutate(); }} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="qb-grp-title">Title</Label>
              <Input id="qb-grp-title" required maxLength={200} className="min-h-11" value={groupTitle} onChange={(e) => setGroupTitle(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="qb-grp-stimulus">Passage / Stimulus</Label>
              <Textarea id="qb-grp-stimulus" required rows={6} maxLength={20000} value={groupStimulus} onChange={(e) => setGroupStimulus(e.target.value)} />
            </div>
            <DialogFooter className="gap-2 sm:space-x-0">
              <Button type="button" variant="outline" className="min-h-11" onClick={() => setGroupDialogOpen(false)} disabled={saveGroup.isPending}>Cancel</Button>
              <Button type="submit" className="min-h-11" disabled={saveGroup.isPending || !groupTitle.trim() || !groupStimulus.trim()}>
                {editingGroup ? 'Save passage' : 'Create passage'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Archive Passage AlertDialog */}
      <Dialog open={Boolean(archiveGroupTarget)} onOpenChange={(o) => { if (!o && !archiveGroup.isPending) setArchiveGroupTarget(null); }}>
        <DialogContent role="alertdialog">
          <DialogHeader>
            <DialogTitle>Archive passage?</DialogTitle>
            <DialogDescription>
              Existing questions keep their historical link to "{archiveGroupTarget?.title ?? 'this passage'}", while hiding it from new authoring pickers.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:space-x-0">
            <Button type="button" variant="outline" className="min-h-11" onClick={() => setArchiveGroupTarget(null)} disabled={archiveGroup.isPending}>Cancel</Button>
            <Button type="button" variant="destructive" className="min-h-11" disabled={archiveGroup.isPending} onClick={() => archiveGroupTarget && archiveGroup.mutate(archiveGroupTarget.id)}>
              Archive passage
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Test Picker for Student Paper Preview (I3.03) */}
      <Dialog open={previewPickerOpen} onOpenChange={setPreviewPickerOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Preview a test as a student</DialogTitle>
            <DialogDescription>Choose a test to verify formatting and confirm answer keys & hidden tests are stripped.</DialogDescription>
          </DialogHeader>
          {testsQuery.isLoading && <p className="text-sm text-muted-foreground">Loading tests…</p>}
          {testsQuery.error && <ErrorNote error={testsQuery.error} />}
          {testsQuery.data && testsQuery.data.length === 0 && (
            <p className="text-sm text-muted-foreground">No tests available to preview yet.</p>
          )}
          {testsQuery.data && testsQuery.data.length > 0 && (
            <ul className="max-h-72 divide-y overflow-y-auto rounded-lg border">
              {testsQuery.data.map((t) => (
                <li key={t.id}>
                  <button
                    type="button"
                    className="flex min-h-11 w-full items-center justify-between gap-2 px-4 py-2.5 text-left text-sm hover:bg-accent"
                    onClick={() => { setPreviewTestId(t.id); setPreviewPickerOpen(false); }}
                  >
                    <span className="truncate font-medium">{t.title}</span>
                    <span className="shrink-0 text-xs text-muted-foreground tabular">{t.questionCount} Q · {t.durationMinutes} min</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" className="min-h-11" onClick={() => setPreviewPickerOpen(false)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Safe Student Paper Preview Modal */}
      <StudentPaperPreviewDialog
        open={Boolean(previewTestId)}
        onOpenChange={(o) => { if (!o) setPreviewTestId(null); }}
        orgId={orgId!}
        testId={previewTestId}
      />
    </div>
  );
}
