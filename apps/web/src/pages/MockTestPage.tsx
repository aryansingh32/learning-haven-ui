import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { buildRouteOriginState, readNavOrigin } from '@/lib/routeNav';
import { useMutation } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import {
  ArrowLeft, Clock, Loader2, CheckCircle2, XCircle, Trophy, RotateCcw, NotebookText,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { startMockTest, submitMockTest, type MockTestStartResult, type MockTestSubmitResult } from '@/data/mockTest';
import { parseEntitlementError } from '@/lib/entitlementError';
import { toast } from 'sonner';
import { usePageCms } from '@/hooks/usePageCms';
import { useCheckout } from '@/features/checkout/CheckoutProvider';

type Phase = 'intro' | 'in_progress' | 'results';

function formatTime(seconds: number) {
  const m = Math.floor(seconds / 60).toString().padStart(2, '0');
  const s = Math.floor(seconds % 60).toString().padStart(2, '0');
  return `${m}:${s}`;
}

export default function MockTestPage() {
  const { courseId } = useParams<{ courseId: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const checkout = useCheckout();
  const navOrigin = readNavOrigin(location.state, location.search);
  const { content: practiceCms } = usePageCms('practice_and_tests', {
    mockTestTitle: 'Mock Test',
    mockTestIntro:
      "A timed test pulling questions from every chapter you've covered in this course. Your score and answer review are saved to your Forge Folio.",
  });

  const [phase, setPhase] = useState<Phase>('intro');
  const [test, setTest] = useState<MockTestStartResult | null>(null);
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [remaining, setRemaining] = useState(0);
  const [result, setResult] = useState<MockTestSubmitResult | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const startMutation = useMutation({
    mutationFn: () => startMockTest(courseId!),
    onSuccess: (res) => {
      setTest(res);
      setAnswers({});
      setRemaining(res.duration_seconds);
      setPhase('in_progress');
    },
    onError: (err) => {
      const { denied, message } = parseEntitlementError(err);
      if (denied) {
        toast.error(message || "You've used today's mock test attempt.", {
          action: { label: 'Upgrade', onClick: () => checkout.open({ reason: "You've used today's free mock test." }) },
        });
      } else {
        toast.error((err as Error)?.message || 'Could not start the mock test.');
      }
    },
  });

  const submitMutation = useMutation({
    mutationFn: () => {
      const answerList = Object.entries(answers).map(([idx, selected]) => ({
        question_index: Number(idx),
        selected_index: selected,
      }));
      return submitMockTest(test!.test_id, answerList);
    },
    onSuccess: (res) => {
      setResult(res);
      setPhase('results');
    },
    onError: () => toast.error('Could not submit the test. Try again.'),
  });

  useEffect(() => {
    if (phase !== 'in_progress') return;
    timerRef.current = setInterval(() => {
      setRemaining((prev) => {
        if (prev <= 1) {
          if (timerRef.current) clearInterval(timerRef.current);
          submitMutation.mutate();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  const allAnswered = useMemo(
    () => Boolean(test) && test!.questions.every((_, i) => answers[i] !== undefined),
    [test, answers]
  );

  const handleRetake = () => {
    setPhase('intro');
    setTest(null);
    setResult(null);
    setAnswers({});
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6 pb-20 md:pb-8">
      <button
        type="button"
        onClick={() =>
          navigate(courseId ? `/course/${courseId}/chapters` : '/courses', {
            state: navOrigin.routeSlug ? buildRouteOriginState(navOrigin.routeSlug, navOrigin.routeTitle) : undefined,
          })
        }
        className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-muted-foreground hover:text-foreground transition-colors"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to course
      </button>

      {phase === 'intro' && (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-2xl bg-card border border-border/75 p-6 sm:p-8 text-center space-y-4"
        >
          <Trophy className="h-10 w-10 mx-auto text-reward-text" aria-hidden="true" />
          <h1 className="font-display text-2xl font-extrabold text-foreground">{practiceCms.mockTestTitle}</h1>
          <p className="text-sm text-muted-foreground max-w-md mx-auto">
            {practiceCms.mockTestIntro}
          </p>
          <button
            type="button"
            onClick={() => startMutation.mutate()}
            disabled={startMutation.isPending}
            className="inline-flex items-center gap-2 rounded-xl bg-reward hover:bg-reward/90 disabled:opacity-50 text-reward-foreground px-6 py-3 text-sm font-semibold transition-colors"
          >
            {startMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trophy className="h-4 w-4" />}
            Start Mock Test
          </button>
        </motion.div>
      )}

      {phase === 'in_progress' && test && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-5">
          <div className="forge-sticky-bar forge-sticky-surface z-10 flex items-center justify-between gap-3 rounded-xl border border-border px-4 sm:px-5 py-3 shadow-sm">
            <span className="text-sm font-semibold text-foreground truncate">{test.course_title}</span>
            <span className={cn('inline-flex items-center gap-1.5 text-sm font-bold tabular-nums shrink-0', remaining < 60 ? 'text-destructive' : 'text-reward-text')}>
              <Clock className="h-4 w-4" aria-hidden="true" /> {formatTime(remaining)}
            </span>
          </div>

          <div className="space-y-4">
            {test.questions.map((q, qi) => (
              <div key={qi} className="rounded-xl border border-border/75 bg-card p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-reward-text mb-1">
                  Question {qi + 1} · {q.chapter_title}
                </p>
                <p className="text-sm font-semibold text-foreground mb-3 leading-relaxed">{q.question}</p>
                <div className="space-y-2">
                  {q.options.map((opt, oi) => (
                    <button
                      key={oi}
                      type="button"
                      onClick={() => setAnswers((prev) => ({ ...prev, [qi]: oi }))}
                      className={cn(
                        'w-full text-left rounded-lg border px-3 py-2.5 text-sm font-medium transition-colors',
                        answers[qi] === oi
                          ? 'border-reward bg-reward/10 text-foreground ring-1 ring-reward/30'
                          : 'border-border hover:border-reward/50 bg-background text-foreground'
                      )}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={() => submitMutation.mutate()}
            disabled={!allAnswered || submitMutation.isPending}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-reward hover:bg-reward/90 disabled:opacity-50 text-reward-foreground px-6 py-3.5 text-sm font-semibold transition-colors"
          >
            {submitMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Submit Test
          </button>
        </motion.div>
      )}

      {phase === 'results' && result && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-5">
          <div
            className={cn(
              'rounded-2xl border p-6 text-center',
              result.score_percent >= 66 ? 'bg-success/10 border-success/30' : 'bg-reward/10 border-reward/30'
            )}
          >
            <p className="text-4xl font-extrabold text-foreground tabular-nums">{result.score_percent}%</p>
            <p className="text-sm font-semibold text-muted-foreground mt-1 tabular-nums">
              {result.correct_count} / {result.total_questions} correct
            </p>
          </div>

          <div className="space-y-3">
            {result.answers.map((qa, i) => (
              <div key={i} className={cn('rounded-xl border bg-card p-4', qa.is_correct ? 'border-success/40' : 'border-destructive/40')}>
                <div className="flex items-start gap-2">
                  {qa.is_correct ? (
                    <CheckCircle2 className="h-4 w-4 text-success shrink-0 mt-0.5" aria-hidden="true" />
                  ) : (
                    <XCircle className="h-4 w-4 text-destructive shrink-0 mt-0.5" aria-hidden="true" />
                  )}
                  <p className="text-sm font-semibold leading-relaxed text-foreground">{i + 1}. {qa.question}</p>
                </div>
                <p className="text-xs mt-1.5 pl-6 text-muted-foreground">
                  Your answer: <span className={cn('font-semibold', qa.is_correct ? 'text-success' : 'text-destructive')}>{qa.selected_text || '(skipped)'}</span>
                </p>
                {!qa.is_correct && qa.correct_option && (
                  <p className="text-xs pl-6 text-success font-semibold">Correct answer: {qa.correct_option}</p>
                )}
                {qa.explanation && <p className="text-xs pl-6 mt-1 text-muted-foreground">{qa.explanation}</p>}
              </div>
            ))}
          </div>

          <div className="flex flex-wrap gap-3 justify-end">
            <button
              type="button"
              onClick={handleRetake}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-border text-sm font-semibold hover:bg-secondary"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" /> Retake
            </button>
            <button
              type="button"
              onClick={() => navigate(courseId ? `/course/${courseId}/folio` : '/courses')}
              className="inline-flex items-center gap-2 rounded-xl bg-reward hover:bg-reward/90 text-reward-foreground px-5 py-2.5 text-sm font-semibold transition-colors"
            >
              <NotebookText className="h-4 w-4" /> View in Forge Folio
            </button>
          </div>
        </motion.div>
      )}
    </div>
  );
}
