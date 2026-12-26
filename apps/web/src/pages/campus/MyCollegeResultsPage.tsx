import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle, CheckCircle2, ChevronDown, ChevronUp, Download, ExternalLink, FileCheck2, KeyRound, MessageSquareWarning, RotateCw,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { ensureValidAccessToken, getAccessToken } from '@/lib/authSession';
import { addDeviceHeaders } from '@/lib/device';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, SectionCard } from '@/components/shared';
import { AssignmentRow } from '@/features/campus/AssignmentRow';
import { getCompletedResults } from '@/features/campus/campusHelpers';
import { formatWhen } from '@/features/campus/assignmentStatus';
import { useCollegeContext } from './MyCollegeLayout';

const CAMPUS_BASE_URL = (import.meta.env.VITE_CAMPUS_API_URL || '/campus/v1').replace(/\/+$/, '');

interface ResultsApiError extends Error {
  status?: number;
}

async function campusResultsRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = (await ensureValidAccessToken()) || getAccessToken();
  const headers: Record<string, string> = {};
  if (init.body) headers['Content-Type'] = 'application/json';
  if (token) {
    headers.Authorization = `Bearer ${token}`;
    await addDeviceHeaders(headers);
  }
  const res = await fetch(`${CAMPUS_BASE_URL}${path}`, {
    ...init,
    headers: { ...headers, ...(init.headers as Record<string, string> | undefined) },
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    const msg = typeof body?.error === 'string'
      ? body.error
      : typeof body?.error?.message === 'string'
        ? body.error.message
        : `Request failed (${res.status})`;
    const err: ResultsApiError = new Error(msg);
    err.status = res.status;
    throw err;
  }
  return res.json() as Promise<T>;
}

async function downloadMarksheetPdf(semesterId: string, label: string) {
  const token = (await ensureValidAccessToken()) || getAccessToken();
  const headers: Record<string, string> = {};
  if (token) {
    headers.Authorization = `Bearer ${token}`;
    await addDeviceHeaders(headers);
  }
  const res = await fetch(`${CAMPUS_BASE_URL}/my/marksheet/${encodeURIComponent(semesterId)}?format=pdf`, { headers });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(typeof body?.error === 'string' ? body.error : 'Could not download marksheet PDF.');
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `marksheet-${label.replace(/[^a-z0-9-_]+/gi, '_').slice(0, 60) || 'semester'}.pdf`;
  a.click();
  URL.revokeObjectURL(url);
}

interface ReleasedResultRecord {
  id: string;
  orgId: string;
  orgName: string;
  assignmentId: string;
  assignmentTitle: string;
  attemptId: string | null;
  semesterId: string | null;
  semesterLabel: string | null;
  subjectCode: string | null;
  subjectName: string | null;
  internalMarks: number;
  finalMarks: number;
  totalMarks: number;
  maxMarks: number;
  percent: number;
  letterGrade: string | null;
  gradePoint: number;
  credits: number;
  passed: boolean;
  isAbsent: boolean;
  isBacklog: boolean;
  rankInCohort: number | null;
  percentile: number | null;
  publishedAt: string | null;
}

interface SemesterSummary {
  id: string;
  orgId: string;
  orgName: string;
  semesterId: string;
  semesterLabel: string;
  academicYearName: string | null;
  totalCredits: number;
  earnedCredits: number;
  sgpa: number | null;
  cgpa: number | null;
  backlogs: number;
  status: 'pass' | 'backlog' | 'withheld' | 'pending';
  computedAt: string;
}

interface StudentObjection {
  id: string;
  assignmentId: string;
  assignmentTitle: string;
  questionId: string;
  claimText: string;
  evidenceUrl: string | null;
  status: 'submitted' | 'under_review' | 'accepted' | 'rejected' | 'resolved';
  reviewerNote: string | null;
  committeeDecision: string | null;
  decidedAt: string | null;
  createdAt: string;
}

interface StudentReevaluation {
  id: string;
  assignmentId: string;
  assignmentTitle: string;
  attemptId: string;
  questionId: string | null;
  reason: string;
  status: 'requested' | 'assigned' | 'completed' | 'rejected';
  oldMarks: number | null;
  newMarks: number | null;
  decisionNote: string | null;
  createdAt: string;
  resolvedAt: string | null;
}

interface ReleasedAnswerKey {
  assignmentId: string;
  assignmentTitle: string;
  kind: 'provisional' | 'final';
  releasedAt: string;
  objectionDeadline: string | null;
  notes: string | null;
}

interface ResultsOverview {
  records: ReleasedResultRecord[];
  semesterSummaries: SemesterSummary[];
  objections: StudentObjection[];
  reevaluations: StudentReevaluation[];
  releasedAnswerKeys: ReleasedAnswerKey[];
}

interface ResponseSheetItem {
  number: number;
  questionId: string;
  sectionName: string | null;
  questionType: string;
  body: string;
  options: Array<{ id: string; text: string }> | null;
  maxMarks: number;
  studentAnswer: {
    status: string;
    selectedOptions: string[] | null;
    natValue: number | null;
    textValue: string | null;
  } | null;
  officialKey: {
    correctOptions: string[] | null;
    natAnswer: number | null;
    natTolerance: number;
    textAnswers: string[] | null;
    caseSensitive: boolean;
    withdrawnMode: 'full_marks' | 'drop_total' | null;
    bonusMarks: number;
  };
  marksAwarded: number;
  isCorrect: boolean | null;
  dropped: boolean;
  amendmentActions: string[];
}

interface ResponseSheetPayload {
  assignmentId: string;
  assignmentTitle: string;
  attemptId: string;
  submittedAt: string | null;
  releaseKind: 'provisional' | 'final';
  releasedAt: string;
  objectionDeadline: string | null;
  canSubmitObjection: boolean;
  effectiveScore: number;
  effectiveMaxMarks: number;
  items: ResponseSheetItem[];
}

const STATUS_LABEL: Record<string, string> = {
  submitted: 'Submitted',
  under_review: 'Under review',
  accepted: 'Accepted',
  rejected: 'Rejected',
  resolved: 'Resolved',
  requested: 'Requested',
  assigned: 'Assigned',
  completed: 'Completed',
  pass: 'Pass',
  backlog: 'Backlog',
  pending: 'Pending',
  withheld: 'Withheld',
};

function tonePill(status: string): string {
  if (status === 'pass' || status === 'accepted' || status === 'resolved' || status === 'completed') {
    return 'border-success/35 bg-success/15 text-success-text';
  }
  if (status === 'backlog' || status === 'rejected') {
    return 'border-error/30 bg-error/10 text-error';
  }
  if (status === 'under_review' || status === 'assigned' || status === 'withheld') {
    return 'border-learn/40 bg-learn/20 text-reward-text';
  }
  return 'border-border bg-secondary text-muted-foreground';
}

function safeHttpUrl(url: string | null): string | null {
  if (!url) return null;
  return /^https?:\/\//i.test(url) ? url : null;
}

function formatKeySummary(key: ResponseSheetItem['officialKey']): string {
  if (key.withdrawnMode === 'drop_total') return 'Withdrawn (dropped from total)';
  if (key.withdrawnMode === 'full_marks') return 'Withdrawn (full marks awarded)';
  if (key.correctOptions?.length) return `Option ${key.correctOptions.join(', ')}`;
  if (key.natAnswer !== null) return `${key.natAnswer}${key.natTolerance > 0 ? ` (±${key.natTolerance})` : ''}`;
  if (key.textAnswers?.length) return key.textAnswers.join(' / ');
  return 'Manual evaluation';
}

function formatStudentResponse(ans: ResponseSheetItem['studentAnswer']): string {
  if (!ans) return 'Not attempted';
  if (ans.selectedOptions?.length) return `Option ${ans.selectedOptions.join(', ')}`;
  if (ans.natValue !== null) return String(ans.natValue);
  if (ans.textValue?.trim()) return ans.textValue;
  return 'Not attempted';
}

export default function MyCollegeResultsPage() {
  const { assignments } = useCollegeContext();
  const qc = useQueryClient();
  const completed = useMemo(() => getCompletedResults(assignments.data), [assignments.data]);

  const [expandedAssignmentId, setExpandedAssignmentId] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [downloadingSemId, setDownloadingSemId] = useState<string | null>(null);
  const [feedbackBanner, setFeedbackBanner] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  const [objectionTarget, setObjectionTarget] = useState<{ assignmentId: string; questionId: string; number: number; attemptId: string } | null>(null);
  const [claimText, setClaimText] = useState('');
  const [evidenceUrl, setEvidenceUrl] = useState('');

  const [reevalTarget, setReevalTarget] = useState<{ assignmentId: string; attemptId: string; assignmentTitle: string; questionId?: string | null } | null>(null);
  const [reevalReason, setReevalReason] = useState('');

  const overview = useQuery<ResultsOverview, ResultsApiError>({
    queryKey: ['my-results-overview'],
    queryFn: () => campusResultsRequest<ResultsOverview>('/my/results-overview'),
    retry: (count, err) => err.status !== 404 && err.status !== 503 && count < 1,
  });

  const apiUnavailable = overview.error?.status === 404 || overview.error?.status === 503;

  const responseSheet = useQuery<ResponseSheetPayload, ResultsApiError>({
    queryKey: ['my-response-sheet', expandedAssignmentId],
    queryFn: () => campusResultsRequest<ResponseSheetPayload>(`/my/assignments/${expandedAssignmentId}/response-sheet`),
    enabled: Boolean(expandedAssignmentId && !apiUnavailable),
    retry: false,
  });

  const submitObjection = useMutation({
    mutationFn: () =>
      campusResultsRequest(`/my/assignments/${objectionTarget!.assignmentId}/objections`, {
        method: 'POST',
        body: JSON.stringify({
          attemptId: objectionTarget!.attemptId,
          questionId: objectionTarget!.questionId,
          claimText: claimText.trim(),
          evidenceUrl: evidenceUrl.trim() || null,
        }),
      }),
    onSuccess: () => {
      setFeedbackBanner({ kind: 'success', text: 'Your objection has been submitted for committee review.' });
      setObjectionTarget(null);
      setClaimText('');
      setEvidenceUrl('');
      void qc.invalidateQueries({ queryKey: ['my-results-overview'] });
    },
    onError: (err: Error) => {
      setFeedbackBanner({ kind: 'error', text: err.message });
    },
  });

  const submitReeval = useMutation({
    mutationFn: () =>
      campusResultsRequest(`/my/assignments/${reevalTarget!.assignmentId}/reevaluations`, {
        method: 'POST',
        body: JSON.stringify({
          attemptId: reevalTarget!.attemptId,
          questionId: reevalTarget!.questionId ?? null,
          reason: reevalReason.trim(),
        }),
      }),
    onSuccess: () => {
      setFeedbackBanner({ kind: 'success', text: 'Your re-evaluation request has been recorded.' });
      setReevalTarget(null);
      setReevalReason('');
      void qc.invalidateQueries({ queryKey: ['my-results-overview'] });
    },
    onError: (err: Error) => {
      setFeedbackBanner({ kind: 'error', text: err.message });
    },
  });

  async function handlePdfDownload(semesterId: string, label: string) {
    setDownloadError(null);
    setDownloadingSemId(semesterId);
    try {
      await downloadMarksheetPdf(semesterId, label);
    } catch (err) {
      setDownloadError(err instanceof Error ? err.message : 'Could not download marksheet.');
    } finally {
      setDownloadingSemId(null);
    }
  }

  const latestSummary = overview.data?.semesterSummaries[0] ?? null;
  const releasedRecords = overview.data?.records ?? [];
  const releasedKeysByAssignment = useMemo(() => {
    const map = new Map<string, ReleasedAnswerKey>();
    for (const k of overview.data?.releasedAnswerKeys ?? []) {
      if (!map.has(k.assignmentId)) map.set(k.assignmentId, k);
    }
    return map;
  }, [overview.data?.releasedAnswerKeys]);

  const inputClass =
    'min-h-11 w-full rounded-xl border border-input bg-card px-3.5 py-2.5 font-sans text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
  const secondaryBtn =
    'inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-border bg-card px-5 font-sans text-sm font-semibold text-foreground transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
  const primaryBtn =
    'inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-ink px-6 font-sans text-sm font-semibold text-ink-foreground transition-colors hover:bg-ink/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:bg-secondary disabled:text-muted-foreground disabled:cursor-not-allowed';

  return (
    <div className="space-y-8">
      {feedbackBanner && (
        <div
          role={feedbackBanner.kind === 'error' ? 'alert' : 'status'}
          className={cn(
            'flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm',
            feedbackBanner.kind === 'success'
              ? 'border-success/35 bg-success/15 text-success-text'
              : 'border-error/30 bg-error/10 text-error',
          )}
        >
          <span className="flex items-center gap-2 font-semibold">
            {feedbackBanner.kind === 'success' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            {feedbackBanner.text}
          </span>
          <button
            type="button"
            onClick={() => setFeedbackBanner(null)}
            className="inline-flex min-h-11 items-center px-3 text-sm font-semibold underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Single focal highlight block for released semester SGPA/CGPA */}
      {!apiUnavailable && latestSummary && (
        <SectionCard
          title={`Semester statement · ${latestSummary.semesterLabel}`}
          description={`${latestSummary.orgName}${latestSummary.academicYearName ? ` · ${latestSummary.academicYearName}` : ''}`}
          tone="test"
          variant="highlight"
          actions={
            <button
              type="button"
              onClick={() => void handlePdfDownload(latestSummary.semesterId, latestSummary.semesterLabel)}
              disabled={downloadingSemId === latestSummary.semesterId}
              className={primaryBtn}
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              {downloadingSemId === latestSummary.semesterId ? 'Preparing PDF…' : 'Download marksheet'}
            </button>
          }
        >
          <dl className="mt-5 grid grid-cols-2 gap-6 border-t border-border pt-5 sm:grid-cols-4 tabular-nums">
            <div>
              <dt className="text-[13px] font-semibold text-muted-foreground">SGPA</dt>
              <dd className="mt-1 font-sans text-2xl font-bold text-foreground">
                {latestSummary.sgpa === null ? '—' : latestSummary.sgpa.toFixed(2)}
              </dd>
            </div>
            <div>
              <dt className="text-[13px] font-semibold text-muted-foreground">CGPA</dt>
              <dd className="mt-1 font-sans text-2xl font-bold text-foreground">
                {latestSummary.cgpa === null ? '—' : latestSummary.cgpa.toFixed(2)}
              </dd>
            </div>
            <div>
              <dt className="text-[13px] font-semibold text-muted-foreground">Credits earned</dt>
              <dd className="mt-1 font-sans text-2xl font-bold text-foreground">
                {latestSummary.earnedCredits} / {latestSummary.totalCredits}
              </dd>
            </div>
            <div>
              <dt className="text-[13px] font-semibold text-muted-foreground">Status</dt>
              <dd className="mt-2">
                <span className={cn('inline-flex items-center rounded-full border px-3 py-1 text-[13px] font-semibold', tonePill(latestSummary.status))}>
                  {STATUS_LABEL[latestSummary.status] ?? latestSummary.status}
                  {latestSummary.backlogs > 0 ? ` (${latestSummary.backlogs})` : ''}
                </span>
              </dd>
            </div>
          </dl>
          {downloadError && (
            <p className="mt-3 flex items-center gap-2 text-sm text-error" role="alert">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              {downloadError}
            </p>
          )}
        </SectionCard>
      )}

      {/* Released marks & grades section */}
      {!apiUnavailable && releasedRecords.length > 0 && (
        <SectionCard
          title="Released marks & grades"
          description="Official released scores, letter grades, grade points, answer key comparisons, and re-evaluation options."
          tone="test"
          variant="open"
        >
          <ul className="divide-y divide-border">
            {releasedRecords.map((rec) => {
              const keyRelease = releasedKeysByAssignment.get(rec.assignmentId);
              const isExpanded = expandedAssignmentId === rec.assignmentId;
              return (
                <li key={rec.id} className="space-y-4 py-5">
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-sans text-base leading-6 font-semibold text-foreground">
                          {rec.subjectCode ? `${rec.subjectCode} · ` : ''}{rec.subjectName || rec.assignmentTitle}
                        </h3>
                        <span className={cn('inline-flex items-center rounded-full border px-2.5 py-0.5 text-[13px] font-semibold', tonePill(rec.isAbsent ? 'pending' : rec.passed ? 'pass' : 'backlog'))}>
                          {rec.isAbsent ? 'Absent' : rec.passed ? 'Pass' : 'Backlog'}
                        </span>
                        {rec.letterGrade && (
                          <span className="inline-flex items-center rounded-full border border-primary/25 bg-primary/10 px-2.5 py-0.5 text-[13px] font-semibold text-primary">
                            Grade {rec.letterGrade}
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground tabular-nums">
                        <span>{rec.assignmentTitle}</span>
                        {rec.semesterLabel && <span>{rec.semesterLabel}</span>}
                        <span>Internal {rec.internalMarks} · Exam {rec.finalMarks}</span>
                        <span>GP {rec.gradePoint.toFixed(1)} · Credits {rec.credits}</span>
                        {rec.rankInCohort !== null && <span>Rank #{rec.rankInCohort}</span>}
                        {rec.percentile !== null && <span>{rec.percentile}%ile</span>}
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-3 tabular-nums">
                      <div className="text-left sm:text-right">
                        <p className="font-sans text-lg font-bold text-foreground">{rec.percent}%</p>
                        <p className="text-[13px] text-muted-foreground">{rec.totalMarks} / {rec.maxMarks}</p>
                      </div>
                      {keyRelease && (
                        <button
                          type="button"
                          onClick={() => setExpandedAssignmentId(isExpanded ? null : rec.assignmentId)}
                          aria-expanded={isExpanded}
                          className={secondaryBtn}
                        >
                          <KeyRound className="h-4 w-4" aria-hidden="true" />
                          {isExpanded ? 'Hide key' : `${keyRelease.kind === 'final' ? 'Final' : 'Provisional'} key`}
                          {isExpanded ? <ChevronUp className="h-4 w-4" aria-hidden="true" /> : <ChevronDown className="h-4 w-4" aria-hidden="true" />}
                        </button>
                      )}
                      {rec.attemptId && (
                        <button
                          type="button"
                          onClick={() => {
                            setReevalTarget({
                              assignmentId: rec.assignmentId,
                              attemptId: rec.attemptId!,
                              assignmentTitle: rec.assignmentTitle,
                              questionId: null,
                            });
                            setReevalReason('');
                          }}
                          className={secondaryBtn}
                        >
                          <RotateCw className="h-4 w-4" aria-hidden="true" /> Request re-eval
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Expandable Answer Key Comparison / Response Sheet */}
                  {isExpanded && (
                    <div className="border-t border-border pt-4">
                      {responseSheet.isLoading ? (
                        <div className="space-y-3" aria-busy="true" aria-label="Loading response sheet">
                          <Skeleton className="h-5 w-48 rounded" />
                          <Skeleton className="h-20 w-full rounded-xl" />
                        </div>
                      ) : responseSheet.isError ? (
                        <p className="flex items-center gap-2 text-sm text-error" role="alert">
                          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                          {responseSheet.error.message}
                        </p>
                      ) : responseSheet.data ? (
                        <div className="space-y-4">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground tabular-nums">
                            <span>
                              Showing {responseSheet.data.releaseKind} key · Released {formatWhen(responseSheet.data.releasedAt)}
                              {responseSheet.data.objectionDeadline ? ` · Objections close ${formatWhen(responseSheet.data.objectionDeadline)}` : ''}
                            </span>
                            <span className="font-semibold text-foreground">
                              Effective score: {responseSheet.data.effectiveScore} / {responseSheet.data.effectiveMaxMarks}
                            </span>
                          </div>

                          <ul className="divide-y divide-border">
                            {responseSheet.data.items.map((item) => (
                              <li key={item.questionId} className="space-y-2 py-4">
                                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                                  <div className="min-w-0 space-y-1">
                                    <p className="font-sans text-sm font-semibold text-foreground">
                                      Q{item.number}. {item.body}
                                    </p>
                                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
                                      <span>Your response: <strong className="font-semibold text-foreground">{formatStudentResponse(item.studentAnswer)}</strong></span>
                                      <span>Official key: <strong className="font-semibold text-foreground">{formatKeySummary(item.officialKey)}</strong></span>
                                      {item.officialKey.bonusMarks > 0 && (
                                        <span className="font-semibold text-reward-text">Bonus +{item.officialKey.bonusMarks}</span>
                                      )}
                                      {item.amendmentActions.length > 0 && (
                                        <span className="inline-flex items-center rounded-full border border-learn/40 bg-learn/20 px-2.5 py-0.5 text-[13px] font-semibold text-reward-text">
                                          Amended
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                  <div className="flex shrink-0 flex-wrap items-center gap-3 tabular-nums">
                                    <span className={cn(
                                      'inline-flex items-center rounded-full border px-2.5 py-0.5 text-[13px] font-semibold',
                                      item.dropped ? 'border-border bg-secondary text-muted-foreground'
                                        : item.isCorrect === true ? 'border-success/35 bg-success/15 text-success-text'
                                          : item.isCorrect === false ? 'border-error/30 bg-error/10 text-error'
                                            : 'border-border bg-secondary text-muted-foreground',
                                    )}>
                                      {item.dropped ? 'Dropped' : `${item.marksAwarded} / ${item.maxMarks}`}
                                    </span>
                                    {responseSheet.data.canSubmitObjection && !item.dropped && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setObjectionTarget({
                                            assignmentId: responseSheet.data.assignmentId,
                                            questionId: item.questionId,
                                            number: item.number,
                                            attemptId: responseSheet.data.attemptId,
                                          });
                                          setClaimText('');
                                          setEvidenceUrl('');
                                        }}
                                        className={secondaryBtn}
                                      >
                                        <MessageSquareWarning className="h-4 w-4" aria-hidden="true" /> Challenge
                                      </button>
                                    )}
                                  </div>
                                </div>
                              </li>
                            ))}
                          </ul>
                        </div>
                      ) : null}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </SectionCard>
      )}

      {/* Released answer keys when results are not yet published */}
      {!apiUnavailable && (overview.data?.releasedAnswerKeys.length ?? 0) > 0 && releasedRecords.length === 0 && (
        <SectionCard
          title="Released answer keys"
          description="Compare your responses with the released key and submit any question objection before the deadline."
          tone="test"
          variant="open"
        >
          <ul className="divide-y divide-border">
            {overview.data!.releasedAnswerKeys.map((k) => {
              const isExpanded = expandedAssignmentId === k.assignmentId;
              return (
                <li key={`${k.assignmentId}-${k.kind}`} className="space-y-3 py-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="space-y-1">
                      <h3 className="font-sans text-base font-semibold text-foreground">{k.assignmentTitle}</h3>
                      <p className="text-sm text-muted-foreground">
                        {k.kind === 'final' ? 'Final key' : 'Provisional key'} · Released {formatWhen(k.releasedAt)}
                        {k.objectionDeadline ? ` · Objections close ${formatWhen(k.objectionDeadline)}` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setExpandedAssignmentId(isExpanded ? null : k.assignmentId)}
                      className={secondaryBtn}
                    >
                      <KeyRound className="h-4 w-4" aria-hidden="true" />
                      {isExpanded ? 'Hide response sheet' : 'Compare responses'}
                    </button>
                  </div>
                  {isExpanded && responseSheet.isLoading && (
                    <p className="border-t border-border pt-3 text-sm text-muted-foreground">Loading response sheet…</p>
                  )}
                  {isExpanded && responseSheet.isError && (
                    <p className="border-t border-border pt-3 text-sm text-destructive" role="alert">
                      Could not load response sheet. Please try again.
                    </p>
                  )}
                  {isExpanded && responseSheet.data && responseSheet.data.assignmentId === k.assignmentId && (
                    <ul className="divide-y divide-border border-t border-border pt-2">
                      {responseSheet.data.items.map((item) => (
                        <li key={item.questionId} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                          <div className="space-y-1">
                            <p className="text-sm font-semibold text-foreground">Q{item.number}. {item.body}</p>
                            <p className="text-sm text-muted-foreground">
                              Your response: {formatStudentResponse(item.studentAnswer)} · Key: {formatKeySummary(item.officialKey)}
                            </p>
                          </div>
                          {responseSheet.data.canSubmitObjection && !item.dropped && (
                            <button
                              type="button"
                              onClick={() => {
                                setObjectionTarget({
                                  assignmentId: responseSheet.data.assignmentId,
                                  questionId: item.questionId,
                                  number: item.number,
                                  attemptId: responseSheet.data.attemptId,
                                });
                                setClaimText('');
                                setEvidenceUrl('');
                              }}
                              className={secondaryBtn}
                            >
                              Challenge
                            </button>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        </SectionCard>
      )}

      {/* Objection submission form */}
      {objectionTarget && (
        <SectionCard
          title={`Submit objection for Q${objectionTarget.number}`}
          description="Explain clearly why the provisional answer key should be reviewed. Supporting links must use http:// or https://."
          tone="test"
          variant="open"
        >
          <form
            className="space-y-4 max-w-2xl"
            onSubmit={(e) => {
              e.preventDefault();
              submitObjection.mutate();
            }}
          >
            <div className="space-y-1.5">
              <label htmlFor="obj-claim" className="block text-sm font-semibold text-foreground">Your claim</label>
              <textarea
                id="obj-claim"
                required
                minLength={5}
                maxLength={3000}
                rows={4}
                value={claimText}
                onChange={(e) => setClaimText(e.target.value)}
                placeholder="Describe the discrepancy with textbook reasoning or derivation steps."
                className={inputClass}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="obj-evidence" className="block text-sm font-semibold text-foreground">Supporting link (optional)</label>
              <input
                id="obj-evidence"
                type="url"
                value={evidenceUrl}
                onChange={(e) => setEvidenceUrl(e.target.value)}
                placeholder="https://example.edu/reference.pdf"
                className={inputClass}
              />
            </div>
            <div className="flex flex-wrap gap-3">
              <button type="submit" disabled={claimText.trim().length < 5 || submitObjection.isPending} className={primaryBtn}>
                {submitObjection.isPending ? 'Submitting…' : 'Submit objection'}
              </button>
              <button type="button" onClick={() => setObjectionTarget(null)} className={secondaryBtn}>
                Cancel
              </button>
            </div>
          </form>
        </SectionCard>
      )}

      {/* Re-evaluation request form */}
      {reevalTarget && (
        <SectionCard
          title={`Request re-evaluation · ${reevalTarget.assignmentTitle}`}
          description="State why you are requesting a script review. You can track the outcome below."
          tone="test"
          variant="open"
        >
          <form
            className="space-y-4 max-w-2xl"
            onSubmit={(e) => {
              e.preventDefault();
              submitReeval.mutate();
            }}
          >
            <div className="space-y-1.5">
              <label htmlFor="reeval-reason" className="block text-sm font-semibold text-foreground">Reason for re-evaluation</label>
              <textarea
                id="reeval-reason"
                required
                minLength={5}
                maxLength={3000}
                rows={4}
                value={reevalReason}
                onChange={(e) => setReevalReason(e.target.value)}
                placeholder="Specify the question or marking step you would like reviewed."
                className={inputClass}
              />
            </div>
            <div className="flex flex-wrap gap-3">
              <button type="submit" disabled={reevalReason.trim().length < 5 || submitReeval.isPending} className={primaryBtn}>
                {submitReeval.isPending ? 'Submitting…' : 'Submit request'}
              </button>
              <button type="button" onClick={() => setReevalTarget(null)} className={secondaryBtn}>
                Cancel
              </button>
            </div>
          </form>
        </SectionCard>
      )}

      {/* Objection & re-evaluation status tracker */}
      {!apiUnavailable && ((overview.data?.objections.length ?? 0) > 0 || (overview.data?.reevaluations.length ?? 0) > 0) && (
        <SectionCard
          title="Objections & re-evaluation tracker"
          description="Live status and committee decisions on your submitted challenges and re-evaluation requests."
          tone="test"
          variant="open"
        >
          <ul className="divide-y divide-border">
            {(overview.data?.objections ?? []).map((o) => {
              const safeUrl = safeHttpUrl(o.evidenceUrl);
              return (
                <li key={o.id} className="flex flex-col gap-2 py-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-sans text-sm font-semibold text-foreground">Objection · {o.assignmentTitle}</span>
                      <span className={cn('inline-flex items-center rounded-full border px-2.5 py-0.5 text-[13px] font-semibold', tonePill(o.status))}>
                        {STATUS_LABEL[o.status] ?? o.status}
                      </span>
                    </div>
                    <p className="text-sm text-foreground max-w-[70ch]">{o.claimText}</p>
                    {safeUrl && (
                      <a
                        href={safeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        View reference <ExternalLink className="h-4 w-4" aria-hidden="true" />
                      </a>
                    )}
                    {(o.committeeDecision || o.reviewerNote) && (
                      <p className="text-sm text-muted-foreground">Decision: {o.committeeDecision || o.reviewerNote}</p>
                    )}
                  </div>
                  <p className="shrink-0 text-[13px] text-muted-foreground tabular-nums">{formatWhen(o.createdAt)}</p>
                </li>
              );
            })}
            {(overview.data?.reevaluations ?? []).map((r) => (
              <li key={r.id} className="flex flex-col gap-2 py-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-sans text-sm font-semibold text-foreground">Re-evaluation · {r.assignmentTitle}</span>
                    <span className={cn('inline-flex items-center rounded-full border px-2.5 py-0.5 text-[13px] font-semibold', tonePill(r.status))}>
                      {STATUS_LABEL[r.status] ?? r.status}
                    </span>
                  </div>
                  <p className="text-sm text-foreground max-w-[70ch]">{r.reason}</p>
                  <p className="text-sm text-muted-foreground tabular-nums">
                    {r.oldMarks !== null ? `Previous marks: ${r.oldMarks}` : 'Scope: Question review'}
                    {r.newMarks !== null ? ` · Revised marks: ${r.newMarks}` : ''}
                    {r.decisionNote ? ` · ${r.decisionNote}` : ''}
                  </p>
                </div>
                <p className="shrink-0 text-[13px] text-muted-foreground tabular-nums">{formatWhen(r.createdAt)}</p>
              </li>
            ))}
          </ul>
        </SectionCard>
      )}

      {/* Existing submitted tests & receipts (always kept, graceful fallback if /results is unavailable) */}
      <SectionCard
        title="Results & submissions"
        description="Open any submitted test to view your submission receipt and released score breakdown."
        tone="test"
        variant="open"
      >
        {assignments.isLoading ? (
          <div className="divide-y divide-border" aria-busy="true" aria-label="Loading results">
            {[1, 2, 3].map((i) => (
              <div key={i} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-2">
                  <Skeleton className="h-5 w-56 max-w-full rounded" />
                  <Skeleton className="h-4 w-44 max-w-full rounded" />
                </div>
                <Skeleton className="h-11 w-28 rounded-full" />
              </div>
            ))}
          </div>
        ) : assignments.isError ? (
          <div className="flex flex-col items-start gap-3 border-y border-border py-5 text-sm sm:flex-row sm:items-center sm:justify-between">
            <p className="flex items-center gap-2 text-foreground">
              <AlertTriangle className="h-4 w-4 shrink-0 text-reward-text" aria-hidden="true" />
              {assignments.error?.message || 'Could not load your results.'}
            </p>
            <button
              type="button"
              onClick={() => void assignments.refetch()}
              className={secondaryBtn}
            >
              Try again
            </button>
          </div>
        ) : completed.length === 0 ? (
          <EmptyState
            icon={<FileCheck2 className="h-5 w-5" aria-hidden="true" />}
            title="No submitted tests yet"
            description="Completed tests appear here with submission receipts and results once your faculty releases them."
            actionLabel="Go to Tests"
            actionTo="/college/tests"
          />
        ) : (
          <ul className="divide-y divide-border">
            {completed.map((a) => (
              <AssignmentRow key={a.id} a={a} />
            ))}
          </ul>
        )}
      </SectionCard>
    </div>
  );
}
