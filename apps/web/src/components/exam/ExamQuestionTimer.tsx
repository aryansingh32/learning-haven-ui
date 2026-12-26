import { useEffect, useState } from 'react';
import { Timer } from 'lucide-react';
import { cn } from '@/lib/utils';
import { startQuestionTimer } from './deliveryApi';

function formatSeconds(total: number): string {
  const s = Math.max(0, Math.floor(total));
  const m = Math.floor(s / 60);
  const ss = String(s % 60).padStart(2, '0');
  return `${String(m).padStart(2, '0')}:${ss}`;
}

export function ExamQuestionTimer({
  attemptId,
  questionId,
  enabled,
}: {
  attemptId: string;
  questionId: string;
  /** Render only when per-question timing is relevant/active. */
  enabled: boolean;
}) {
  const [remaining, setRemaining] = useState<number | null>(null);
  const [expired, setExpired] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    let endAtMs: number | null = null;
    let interval: ReturnType<typeof setInterval> | undefined;

    startQuestionTimer(attemptId, questionId)
      .then((res) => {
        if (!active) return;
        const offset = new Date(res.serverNow).getTime() - Date.now();
        endAtMs = Date.now() + offset + (res.remainingSeconds ?? 0) * 1000;
        setRemaining(res.remainingSeconds ?? 0);
        setExpired(res.expired);
        interval = setInterval(() => {
          if (endAtMs === null) return;
          const left = Math.max(0, Math.ceil((endAtMs - (Date.now() + offset)) / 1000));
          setRemaining(left);
          if (left === 0) setExpired(true);
        }, 1000);
      })
      .catch(() => {
        /* Question timer unavailable offline — exam timer still protects attempt. */
      });

    return () => {
      active = false;
      if (interval) clearInterval(interval);
    };
  }, [attemptId, questionId, enabled]);

  if (!enabled || remaining === null) return null;

  const warning = remaining <= 15 && remaining > 0;

  return (
    <span
      className={cn(
        'inline-flex min-h-8 items-center gap-1.5 rounded-full border px-3 text-[13px] font-semibold font-mono tabular-nums',
        expired
          ? 'border-error bg-error/10 text-error'
          : warning
            ? 'border-border bg-learn/15 text-reward-text'
            : 'border-border bg-secondary text-foreground',
      )}
      aria-label={expired ? 'Suggested question time finished' : `Question time remaining ${formatSeconds(remaining)}`}
    >
      <Timer className="w-3.5 h-3.5" aria-hidden="true" />
      {expired ? '00:00 · time up' : formatSeconds(remaining)}
    </span>
  );
}
