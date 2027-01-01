import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useReducedMotion } from 'framer-motion';
import confetti from 'canvas-confetti';
import {
  ArrowLeft, Check, CheckCircle2, XCircle, MinusCircle, Hourglass, AlertTriangle, Clock, ShieldAlert,
  ListChecks, Bot, Copy, FileCheck2,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { Skeleton } from '@/components/ui/skeleton';
import { ProgressRing } from '@/components/ProgressRing';
import { EmptyState, PageHeader, SectionCard } from '@/components/shared';
import { usePageCms } from '@/hooks/usePageCms';
import { fetchAttemptView, type AttemptView, type SubmissionReceipt } from '@/services/campus.service';
import { formatReceiptSummary } from '@/features/campus/campusHelpers';

const REASON: Record<string, { icon: React.ElementType; text: string; tone: string }> = {
  timeout: { icon: Clock, text: 'Time ran out, so we submitted the answers you had saved.', tone: 'text-reward-text bg-learn/15 border-learn/40' },
  violations: { icon: ShieldAlert, text: 'This test was submitted automatically after repeated proctoring violations.', tone: 'text-error bg-error/10 border-error/30' },
  closed: { icon: Clock, text: 'The test window closed, so we submitted the answers you had saved.', tone: 'text-reward-text bg-learn/15 border-learn/40' },
  invigilator: { icon: ShieldAlert, text: 'Your invigilator ended this attempt. It was scored on the answers you had saved. Speak to your faculty if you think this is a mistake.', tone: 'text-error bg-error/10 border-error/30' },
};

function encouragement(percent: number) {
  if (percent >= 85) return 'Strong work. You clearly know this material.';
  if (percent >= 60) return 'Solid result. Review the questions you missed to lock it in.';
  if (percent >= 35) return "You're getting there. Focused practice will move this up fast.";
  return 'Tough one. Review the topics again, and your next attempt will show the difference.';
}

function ReceiptBand({ receipt }: { receipt: SubmissionReceipt | null | undefined }) {
  const [copied, setCopied] = useState(false);
  const summary = formatReceiptSummary(receipt);
  if (!summary) return null;

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(summary.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <section aria-labelledby="receipt-heading" className="border-y border-border py-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <FileCheck2 className="h-5 w-5 text-primary shrink-0" aria-hidden="true" />
          <h2 id="receipt-heading" className="font-display text-[22px] leading-[28px] font-semibold tracking-[-0.015em] text-foreground">
            Submission receipt
          </h2>
        </div>
        <button
          type="button"
          onClick={() => void copyCode()}
          className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border bg-card px-4 text-sm font-semibold text-foreground transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {copied ? <Check className="h-4 w-4 text-success-text" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
          {copied ? 'Copied' : 'Copy ID'}
        </button>
      </div>

      <dl className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div>
          <dt className="text-[13px] font-semibold text-muted-foreground">Receipt ID</dt>
          <dd className="mt-1 font-mono text-base font-bold text-foreground break-all tabular-nums">{summary.code}</dd>
        </div>
        <div>
          <dt className="text-[13px] font-semibold text-muted-foreground">Submitted</dt>
          <dd className="mt-1 font-sans text-sm text-foreground tabular-nums">{summary.submittedAtLabel ?? 'Recorded'}</dd>
        </div>
        <div>
          <dt className="text-[13px] font-semibold text-muted-foreground">Recorded answers</dt>
          <dd className="mt-1 font-sans text-sm text-foreground tabular-nums">{summary.answeredSummary}</dd>
        </div>
      </dl>

      {summary.hash && (
        <p className="text-[13px] text-muted-foreground font-mono break-all">
          Verification hash: {summary.hash}
        </p>
      )}
    </section>
  );
}

export default function CampusResultPage() {
  const { attemptId } = useParams<{ attemptId: string }>();
  const navigate = useNavigate();
  const reduce = useReducedMotion();
  const { content: campusCms } = usePageCms('campus_and_settings', {
    scoreEncouragements: [
      { minPct: 85, label: 'Strong work. You clearly know this material.' },
      { minPct: 60, label: 'Solid result. Review the questions you missed to lock it in.' },
      { minPct: 35, label: "You're getting there. Focused practice will move this up fast." },
      { minPct: 0, label: 'Tough one. Review the topics again, and your next attempt will show the difference.' },
    ],
  });
  const resolveEncouragement = (pct: number) => {
    const bands = [...(campusCms.scoreEncouragements || [])].sort((a, b) => (b.minPct ?? 0) - (a.minPct ?? 0));
    return bands.find((b) => pct >= (b.minPct ?? 0))?.label || encouragement(pct);
  };
  const location = useLocation() as {
    state?: { justSubmitted?: boolean; unsyncedCount?: number; receipt?: SubmissionReceipt | null };
  };

  const unsyncedCount = (() => {
    if (location.state?.unsyncedCount && location.state.unsyncedCount > 0) return location.state.unsyncedCount;
    if (!attemptId) return 0;
    try {
      const raw = localStorage.getItem(`campus-unsynced:${attemptId}`);
      if (!raw) return 0;
      const parsed = JSON.parse(raw) as { entries?: Record<string, unknown> };
      return parsed?.entries ? Object.keys(parsed.entries).length : 0;
    } catch {
      return 0;
    }
  })();

  const { data, isLoading, isError, error, refetch } = useQuery<AttemptView>({
    queryKey: ['campus-attempt', attemptId],
    queryFn: () => fetchAttemptView(attemptId!),
    enabled: !!attemptId,
    retry: 1,
  });

  const result = data?.result;
  const released = result?.released === true ? result : null;
  const percent = released && released.totalMarks > 0 ? Math.max(0, Math.round((released.score / released.totalMarks) * 100)) : 0;
  const receipt = data?.receipt ?? location.state?.receipt ?? null;

  useEffect(() => {
    if (data?.status === 'in_progress') navigate(`/college/tests/${data.assignment.id}`, { replace: true });
  }, [data, navigate]);

  useEffect(() => {
    if (!reduce && location.state?.justSubmitted && released && percent >= 60) {
      void confetti({ particleCount: 90, spread: 70, origin: { y: 0.3 } });
    }
  }, [location.state?.justSubmitted, released, percent, reduce]);

  if (isLoading) {
    return (
      <div className="mx-auto max-w-3xl space-y-6 pb-12" aria-busy="true">
        <Skeleton className="h-11 w-36 rounded-full" />
        <Skeleton className="h-10 w-72 max-w-full rounded-lg" />
        <Skeleton className="h-24 w-full rounded-xl" />
        <Skeleton className="h-52 w-full rounded-2xl" />
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="mx-auto max-w-3xl space-y-6 py-8">
        <Link
          to="/college/results"
          className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-primary hover:underline underline-offset-4"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to results
        </Link>
        <EmptyState
          icon={<AlertTriangle className="h-5 w-5 text-reward-text" aria-hidden="true" />}
          title="Could not load this result"
          description={(error as Error)?.message || "We couldn't reach your attempt record. Try again in a moment."}
          actionLabel="Try again"
          onAction={() => void refetch()}
        />
      </div>
    );
  }

  const reason = data.submitReason ? REASON[data.submitReason] : undefined;
  const correct = released?.perQuestion.filter((q) => q.isCorrect === true).length ?? 0;
  const wrong = released?.perQuestion.filter((q) => q.attempted && q.isCorrect === false).length ?? 0;
  const skipped = released?.perQuestion.filter((q) => !q.attempted).length ?? 0;
  const numbered = (released?.perQuestion ?? []).map((q, i) => ({ q, i }));
  const coding = numbered.filter(({ q }) => q.testsTotal !== undefined);
  const gradingPending = coding.some(({ q }) => q.pending);
  const markingPending = numbered.filter(({ q }) => q.pending && q.testsTotal === undefined);
  const comments = numbered.filter(({ q }) => q.feedback);

  return (
    <div className="mx-auto max-w-3xl space-y-8 pb-16">
      <Link
        to="/college/results"
        className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-primary hover:underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-lg"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to results
      </Link>

      <PageHeader
        tone="test"
        title={data.assignment.title}
        description={`Attempt ${data.attemptNumber}${data.paperVersion ? ` · Paper ${data.paperVersion}` : ''}`}
      />

      {reason && (
        <div className={cn('flex items-start gap-3 rounded-xl border p-4 text-sm', reason.tone)}>
          <reason.icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{reason.text}</span>
        </div>
      )}

      {unsyncedCount > 0 && (
        <div role="alert" className="flex items-start gap-3 rounded-xl border border-learn/40 bg-learn/15 p-4 text-sm text-foreground">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-reward-text" aria-hidden="true" />
          <div>
            <p className="font-semibold">
              {unsyncedCount} {unsyncedCount === 1 ? 'answer' : 'answers'} could not be synced before leaving.
            </p>
            <p className="mt-0.5 text-[13px] text-muted-foreground">
              They were saved locally in this browser. Share this with your faculty or invigilator if needed.
            </p>
          </div>
        </div>
      )}

      <ReceiptBand receipt={receipt} />

      {!released ? (
        <EmptyState
          icon={<CheckCircle2 className="h-5 w-5 text-success-text" aria-hidden="true" />}
          title="Your answers are submitted"
          description="Your faculty will release the results. You will find your score and breakdown right here."
          actionLabel="View all results"
          actionTo="/college/results"
        />
      ) : (
        <>
          <SectionCard variant="highlight" tone="test" padding="lg">
            <div className="flex flex-col items-center gap-6 sm:flex-row sm:gap-8">
              <div className="shrink-0">
                <ProgressRing value={percent} size={132} strokeWidth={10} label={`${percent}%`} sublabel="score" />
              </div>
              <div className="flex-1 space-y-4 text-center sm:text-left">
                <div>
                  <p className="font-sans text-[28px] leading-9 font-bold text-foreground tabular-nums">
                    {released.score}{' '}
                    <span className="text-base font-normal text-muted-foreground">/ {released.totalMarks} marks</span>
                  </p>
                  <p className="mt-1 text-sm text-muted-foreground max-w-[55ch]">{resolveEncouragement(percent)}</p>
                </div>
                <dl className="grid grid-cols-1 sm:grid-cols-3 border-t border-border pt-4 gap-4">
                  <div>
                    <dt className="text-[13px] font-semibold text-muted-foreground">Correct</dt>
                    <dd className="mt-0.5 font-sans text-xl font-bold text-success-text tabular-nums">{correct}</dd>
                  </div>
                  <div>
                    <dt className="text-[13px] font-semibold text-muted-foreground">Wrong</dt>
                    <dd className="mt-0.5 font-sans text-xl font-bold text-error tabular-nums">{wrong}</dd>
                  </div>
                  <div>
                    <dt className="text-[13px] font-semibold text-muted-foreground">Skipped</dt>
                    <dd className="mt-0.5 font-sans text-xl font-bold text-foreground tabular-nums">{skipped}</dd>
                  </div>
                </dl>
              </div>
            </div>
          </SectionCard>

          <SectionCard title="Question by question" variant="open">
            <ul className="grid grid-cols-5 gap-2 sm:grid-cols-10" aria-label="Question results">
              {released.perQuestion.map((q, i) => {
                const tileLabel = `Q${i + 1}: ${q.pending ? 'grading pending' : q.testsTotal ? `${q.testsPassed}/${q.testsTotal} tests passed` : q.attempted ? (q.isCorrect ? 'correct' : 'wrong') : 'skipped'} (${q.marksAwarded >= 0 ? '+' : ''}${q.marksAwarded})`;
                return (
                  <li
                    key={q.questionId}
                    title={tileLabel}
                    aria-label={tileLabel}
                    className={cn(
                      'flex min-h-11 flex-col items-center justify-center rounded-lg border text-[13px] font-semibold tabular-nums',
                      q.isCorrect === true && 'border-success/40 bg-success/15 text-success-text',
                      q.attempted && q.isCorrect === false && (q.pending || q.marksAwarded > 0)
                        ? 'border-learn/40 bg-learn/20 text-reward-text'
                        : q.attempted && q.isCorrect === false && 'border-error/35 bg-error/10 text-error',
                      !q.attempted && 'border-border bg-secondary text-muted-foreground',
                    )}
                  >
                    {q.isCorrect === true ? (
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : q.attempted ? (
                      <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <MinusCircle className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span aria-hidden="true">{i + 1}</span>
                  </li>
                );
              })}
            </ul>

            {coding.length > 0 && (
              <ul className="divide-y divide-border border-t border-border pt-1 text-sm">
                {coding.map(({ q, i }) => (
                  <li key={q.questionId} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <span className="font-semibold text-foreground">Q{i + 1} · Coding</span>
                    <span className="text-muted-foreground tabular-nums">
                      {q.pending
                        ? 'Grading pending'
                        : !q.attempted
                          ? 'Not answered'
                          : `${q.testsPassed}/${q.testsTotal} tests passed · +${q.marksAwarded}`}
                    </span>
                  </li>
                ))}
              </ul>
            )}

            {markingPending.length > 0 && (
              <p className="flex items-start gap-2 rounded-xl bg-secondary/60 px-4 py-3 text-[13px] text-muted-foreground">
                <Hourglass className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  Written {markingPending.length === 1 ? 'answer' : 'answers'} to question {markingPending.map(({ i }) => i + 1).join(', ')} {markingPending.length === 1 ? 'is' : 'are'} waiting for an evaluator.
                  They count as 0 until marked, and your score will update.
                </span>
              </p>
            )}

            {gradingPending && (
              <p className="text-[13px] text-muted-foreground">
                Some code hasn't been graded yet because the code judge was busy. Those questions count as 0 until your faculty grades them, and your score will update.
              </p>
            )}
          </SectionCard>

          {(released.feedback || comments.length > 0) && (
            <SectionCard title="Feedback from your faculty" tone="test" variant="open">
              {released.feedback && <p className="text-base leading-[26px] text-foreground whitespace-pre-wrap max-w-[70ch]">{released.feedback}</p>}
              {comments.length > 0 && (
                <ul className="divide-y divide-border text-sm">
                  {comments.map(({ q, i }) => (
                    <li key={q.questionId} className="py-3 space-y-1">
                      <p className="font-semibold text-foreground tabular-nums">
                        Q{i + 1} <span className="font-normal text-muted-foreground">· {q.marksAwarded} marks</span>
                      </p>
                      <p className="text-foreground whitespace-pre-wrap max-w-[70ch]">{q.feedback}</p>
                    </li>
                  ))}
                </ul>
              )}
            </SectionCard>
          )}
        </>
      )}

      <SectionCard title="Next steps" variant="open">
        <ul className="divide-y divide-border">
          <li>
            <Link
              to="/topics"
              className="flex min-h-14 items-center gap-4 py-3 text-foreground transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-lg"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <ListChecks className="h-5 w-5" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-base font-semibold">Practise on Forge</span>
                <span className="block text-sm text-muted-foreground">Sharpen weak topics with coding problems</span>
              </span>
            </Link>
          </li>
          <li>
            <Link
              to="/ai-coach"
              className="flex min-h-14 items-center gap-4 py-3 text-foreground transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-lg"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Bot className="h-5 w-5" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-base font-semibold">Ask your AI mentor</span>
                <span className="block text-sm text-muted-foreground">Get concepts explained your way</span>
              </span>
            </Link>
          </li>
        </ul>
      </SectionCard>
    </div>
  );
}
