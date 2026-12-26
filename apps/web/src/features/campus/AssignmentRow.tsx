import { Link } from 'react-router-dom';
import {
  ArrowRight, CalendarClock, CheckCircle2, CircleSlash, ClipboardCheck,
  Clock, Hourglass, RotateCw, ShieldCheck, Users,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type { MyAssignment } from '@/services/campus.service';
import {
  assignmentStatus, formatWhen, timeUntil, type AssignmentStatus,
} from './assignmentStatus';

const STATUS_PILL: Record<AssignmentStatus['tone'], string> = {
  primary: 'bg-primary/10 text-primary border-primary/25',
  warning: 'bg-learn/20 text-reward-text border-learn/40',
  success: 'bg-success/15 text-success-text border-success/35',
  muted: 'bg-secondary text-muted-foreground border-border',
  danger: 'bg-error/10 text-error border-error/30',
};

export function AssignmentActionControl({
  a,
  status,
  fullWidthMobile = false,
  primary = false,
}: {
  a: MyAssignment;
  status: AssignmentStatus;
  fullWidthMobile?: boolean;
  primary?: boolean;
}) {
  const widthClass = fullWidthMobile ? 'w-full sm:w-auto' : 'shrink-0';
  const focusClass = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
  const primaryBtn = cn(
    'inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-ink px-6 text-sm font-semibold text-ink-foreground transition-colors hover:bg-ink/90',
    widthClass,
    focusClass,
  );
  const secondaryBtn = cn(
    'inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-border bg-card px-5 text-sm font-semibold text-foreground transition-colors hover:bg-secondary',
    widthClass,
    focusClass,
  );

  switch (status.action.kind) {
    case 'resume':
      return (
        <Link to={`/college/tests/${a.id}`} className={primaryBtn}>
          Resume <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      );
    case 'start':
      return (
        <Link to={`/college/tests/${a.id}`} className={primary ? primaryBtn : secondaryBtn}>
          {status.action.attemptNumber > 1 ? (
            <>
              <RotateCw className="h-4 w-4" aria-hidden="true" /> Retake
            </>
          ) : (
            <>
              Start test <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </>
          )}
        </Link>
      );
    case 'result':
      return (
        <Link to={`/college/attempts/${status.action.attemptId}`} className={secondaryBtn}>
          View result
        </Link>
      );
    case 'wait':
      return (
        <span
          className={cn(
            'inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-border px-5 text-sm font-semibold text-muted-foreground tabular-nums',
            widthClass,
          )}
        >
          <Hourglass className="h-4 w-4" aria-hidden="true" /> Opens in {timeUntil(status.action.opensAt)}
        </span>
      );
    default:
      return null;
  }
}

export function AssignmentRow({ a, primaryAction = false }: { a: MyAssignment; primaryAction?: boolean }) {
  const status = assignmentStatus(a);
  const closingSoon = a.state === 'open' && new Date(a.closesAt).getTime() - Date.now() < 24 * 3600 * 1000;
  const missed = status.action.kind === 'missed';

  return (
    <li className="flex flex-col gap-4 py-4 sm:flex-row sm:items-center">
      <div
        aria-hidden="true"
        className={cn(
          'hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl sm:flex',
          missed
            ? 'bg-error/10 text-error'
            : status.bucket === 'past'
              ? 'bg-success/15 text-success-text'
              : status.bucket === 'upcoming'
                ? 'bg-secondary text-muted-foreground'
                : 'bg-primary/10 text-primary',
        )}
      >
        {missed ? (
          <CircleSlash className="h-5 w-5" />
        ) : status.bucket === 'past' ? (
          <CheckCircle2 className="h-5 w-5" />
        ) : status.bucket === 'upcoming' ? (
          <CalendarClock className="h-5 w-5" />
        ) : (
          <ClipboardCheck className="h-5 w-5" />
        )}
      </div>

      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-sans text-base leading-6 font-semibold text-foreground">{a.title}</h3>
          <span
            className={cn(
              'inline-flex items-center rounded-full border px-2.5 py-0.5 text-[13px] leading-4 font-semibold',
              STATUS_PILL[status.tone],
            )}
          >
            {status.label}
          </span>
          {a.proctoring?.enabled && (
            <span className="inline-flex items-center gap-1 rounded-full border border-border bg-secondary px-2.5 py-0.5 text-[13px] leading-4 font-semibold text-muted-foreground">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" /> Proctored
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground tabular-nums">
          <span className="inline-flex items-center gap-1.5">
            <Users className="h-4 w-4 shrink-0" aria-hidden="true" /> {a.batch}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Clock className="h-4 w-4 shrink-0" aria-hidden="true" /> {a.durationMinutes} min
          </span>
          {a.state === 'upcoming' && <span>Opens {formatWhen(a.opensAt)}</span>}
          {a.state === 'open' && (
            <span className={cn(closingSoon && 'font-semibold text-error')}>
              Closes in {timeUntil(a.closesAt)}
            </span>
          )}
          {a.state === 'closed' && <span>Closed {formatWhen(a.closesAt)}</span>}
          {a.maxAttempts > 1 && <span>Attempts {a.attemptsUsed}/{a.maxAttempts}</span>}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-4 sm:justify-end shrink-0">
        {status.percent !== null && (
          <div className="text-left sm:text-right tabular-nums">
            <p className="font-sans text-lg leading-6 font-bold text-foreground">{status.percent}%</p>
            <p className="text-[13px] leading-4 text-muted-foreground">{a.bestScore} / {a.totalMarks}</p>
          </div>
        )}
        <AssignmentActionControl a={a} status={status} primary={primaryAction} />
      </div>
    </li>
  );
}
