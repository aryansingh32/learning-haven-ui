import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { AlertTriangle, Briefcase, CalendarClock, CheckCircle2, Loader2, MapPin, Wallet } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, SectionCard } from '@/components/shared';
import { useCampusMe } from '@/hooks/useCampus';
import {
  applyToDrive, fetchMyDrives, withdrawFromDrive, type DriveStatus, type MyDrive,
} from '@/services/campus.service';
import { formatWhen, timeUntil } from '@/features/campus/assignmentStatus';
import { isModuleDisabledError } from '@/features/campus/campusHelpers';

const STATUS: Record<DriveStatus, { label: string; tone: string }> = {
  registered: { label: 'Applied', tone: 'bg-primary/10 text-primary border-primary/25' },
  shortlisted: { label: 'Shortlisted', tone: 'bg-learn/20 text-reward-text border-learn/40' },
  selected: { label: 'Selected', tone: 'bg-success/15 text-success-text border-success/35' },
  rejected: { label: 'Not taken forward', tone: 'bg-secondary text-muted-foreground border-border' },
  withdrawn: { label: 'Withdrawn', tone: 'bg-secondary text-muted-foreground border-border' },
};

const JOB: Record<MyDrive['jobType'], string> = {
  full_time: 'Full time',
  internship: 'Internship',
  internship_ppo: 'Internship + PPO',
};

function DriveRow({ d }: { d: MyDrive }) {
  const qc = useQueryClient();
  const act = useMutation({
    mutationFn: (apply: boolean) => (apply ? applyToDrive(d.id) : withdrawFromDrive(d.id)),
    onSuccess: (_r, apply) => {
      toast.success(apply ? `Applied to ${d.company}` : 'Application withdrawn');
      void qc.invalidateQueries({ queryKey: ['my-drives'] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const s = d.myStatus ? STATUS[d.myStatus] : null;

  return (
    <li className="py-6 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h3 className="font-sans text-lg leading-6 font-semibold text-foreground">{d.company}</h3>
          <p className="text-sm text-foreground">{d.roleTitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center rounded-full border border-border bg-secondary px-2.5 py-0.5 text-[13px] leading-4 font-semibold text-muted-foreground">
            {JOB[d.jobType]}
          </span>
          {s && (
            <span className={cn('inline-flex items-center rounded-full border px-2.5 py-0.5 text-[13px] leading-4 font-semibold', s.tone)}>
              {s.label}
            </span>
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-x-5 gap-y-1.5 text-sm text-muted-foreground tabular-nums">
        {d.ctc && (
          <span className="inline-flex items-center gap-1.5">
            <Wallet className="h-4 w-4 shrink-0" aria-hidden="true" /> {d.ctc}
          </span>
        )}
        {d.location && (
          <span className="inline-flex items-center gap-1.5">
            <MapPin className="h-4 w-4 shrink-0" aria-hidden="true" /> {d.location}
          </span>
        )}
        {d.applyBy && (
          <span className="inline-flex items-center gap-1.5">
            <CalendarClock className="h-4 w-4 shrink-0" aria-hidden="true" />
            {d.status === 'open' && new Date(d.applyBy) > new Date()
              ? `Apply within ${timeUntil(d.applyBy)}`
              : `Applications closed ${formatWhen(d.applyBy)}`}
          </span>
        )}
      </div>

      {d.description && (
        <p className="max-w-[70ch] whitespace-pre-wrap text-sm leading-6 text-muted-foreground">
          {d.description}
        </p>
      )}

      {d.rounds.length > 0 && (
        <ol className="divide-y divide-border border-y border-border text-sm">
          {d.rounds.map((r, i) => (
            <li key={`${d.id}-round-${i}`} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <span className="font-semibold text-foreground tabular-nums">
                {i + 1}. {r.name}
              </span>
              <span className="flex flex-wrap items-center gap-3 text-[13px] text-muted-foreground tabular-nums">
                <span>{r.scheduledAt ? formatWhen(r.scheduledAt) : 'Date to be announced'}</span>
                {r.assignmentId && (d.myStatus === 'registered' || d.myStatus === 'shortlisted') && (
                  <Link
                    to={`/college/tests/${r.assignmentId}`}
                    className="inline-flex min-h-11 items-center rounded-full border border-border bg-card px-4 text-sm font-semibold text-foreground transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    Open test
                  </Link>
                )}
              </span>
            </li>
          ))}
        </ol>
      )}

      <div className="flex flex-wrap items-center gap-3">
        {d.canApply && (!d.myStatus || d.myStatus === 'withdrawn') && (
          <button
            type="button"
            disabled={act.isPending}
            onClick={() => act.mutate(true)}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-ink px-6 text-sm font-semibold text-ink-foreground transition-colors hover:bg-ink/90 disabled:bg-secondary disabled:text-muted-foreground disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {act.isPending && <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />}
            Apply
          </button>
        )}
        {d.myStatus === 'registered' && d.canApply && (
          <button
            type="button"
            disabled={act.isPending}
            onClick={() => act.mutate(false)}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-border bg-card px-5 text-sm font-semibold text-foreground transition-colors hover:bg-secondary disabled:bg-secondary disabled:text-muted-foreground disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Withdraw
          </button>
        )}
        {d.myStatus === 'selected' && (
          <p className="flex items-center gap-2 text-sm font-semibold text-success-text">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            Selected. Your placement cell will contact you with next steps.
          </p>
        )}
      </div>
    </li>
  );
}

/** Placement drives the student is eligible for (/college/placements and /college/drives). */
export default function CollegeDrivesPage() {
  const { isStudent } = useCampusMe();
  const drives = useQuery({
    queryKey: ['my-drives'],
    queryFn: fetchMyDrives,
    enabled: isStudent,
    retry: false,
    staleTime: 60_000,
  });

  return (
    <SectionCard
      title="Placement drives"
      description="Companies visiting your college that you're eligible for."
      tone="career"
      variant="open"
    >
      {drives.isLoading ? (
        <div className="divide-y divide-border" aria-busy="true" aria-label="Loading placement drives">
          {[1, 2].map((i) => (
            <div key={i} className="space-y-3 py-6">
              <Skeleton className="h-6 w-48 rounded" />
              <Skeleton className="h-4 w-64 max-w-full rounded" />
              <Skeleton className="h-11 w-28 rounded-full" />
            </div>
          ))}
        </div>
      ) : drives.isError && isModuleDisabledError(drives.error) ? (
        <EmptyState
          icon={<Briefcase className="h-5 w-5" aria-hidden="true" />}
          title="Placement drives aren't enabled"
          description="Your college doesn't have placement drives turned on right now."
          actionLabel="Back to Overview"
          actionTo="/college"
        />
      ) : drives.isError ? (
        <div className="flex flex-col items-start gap-3 border-y border-border py-5 text-sm sm:flex-row sm:items-center sm:justify-between">
          <p className="flex items-center gap-2 text-foreground">
            <AlertTriangle className="h-4 w-4 shrink-0 text-reward-text" aria-hidden="true" />
            {(drives.error as Error)?.message || 'Could not load placement drives right now.'}
          </p>
          <button
            type="button"
            onClick={() => void drives.refetch()}
            className="inline-flex min-h-11 items-center rounded-full border border-border bg-card px-5 text-sm font-semibold text-foreground hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Try again
          </button>
        </div>
      ) : (drives.data ?? []).length === 0 ? (
        <EmptyState
          icon={<Briefcase className="h-5 w-5" aria-hidden="true" />}
          title="No placement drives right now"
          description="You will get a notification when a drive opens for your batch."
        />
      ) : (
        <ul className="divide-y divide-border">
          {drives.data!.map((d) => (
            <DriveRow key={d.id} d={d} />
          ))}
        </ul>
      )}
    </SectionCard>
  );
}
