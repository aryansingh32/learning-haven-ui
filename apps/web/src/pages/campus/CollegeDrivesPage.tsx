import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import axios, { AxiosError } from 'axios';
import { toast } from 'sonner';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Briefcase,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Code2,
  Loader2,
  MapPin,
  Wallet,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ProgressBar, SectionCard } from '@/components/shared';
import { useCampusMe } from '@/hooks/useCampus';
import { ensureValidAccessToken, getAccessToken } from '@/lib/authSession';
import {
  applyToDrive, fetchMyDrives, withdrawFromDrive, type DriveStatus, type MyDrive,
} from '@/services/campus.service';
import { formatWhen, timeUntil } from '@/features/campus/assignmentStatus';
import { isModuleDisabledError } from '@/features/campus/campusHelpers';

const CAMPUS_BASE_URL = (import.meta.env.VITE_CAMPUS_API_URL || '/campus/v1').replace(/\/+$/, '');

interface MyReadinessResponse {
  notice: string;
  profile: {
    aptitudeScore: number | null;
    codingScore: number | null;
    dsaScore: number | null;
    technicalScore: number | null;
    communicationScore: number | null;
    subjectScore: number | null;
    overallScore: number | null;
    evidenceSummary: Record<string, number>;
    computedAt: string;
  } | null;
  recommendations: Array<{
    dimension: string;
    label: string;
    score: number | null;
    status: 'not_yet_measured' | 'needs_practice';
    courseHint: string;
    practiceHint: string;
    coursesUrl: string;
    practiceUrl: string;
  }>;
}

interface StudentRoundScore {
  driveId: string;
  roundId: string;
  roundNumber: number;
  roundName: string;
  roundKind: string;
  cutoffPercent: number | null;
  score: number;
  maxScore: number;
  percent: number;
  outcome: string;
}

interface StudentInterview {
  id: string;
  driveId: string;
  roundName: string | null;
  scheduledAt: string;
  durationMinutes: number;
  locationOrLink: string | null;
  outcome: string;
  score: number | null;
  feedback: string | null;
}

interface MyDrivesDetailResponse {
  scores: StudentRoundScore[];
  interviews: StudentInterview[];
}

class PlacementV2Error extends Error {
  status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.status = status;
  }
}

async function fetchPlacementV2<T>(path: string): Promise<T> {
  const token = (await ensureValidAccessToken()) || getAccessToken();
  try {
    const res = await axios.get<T>(`${CAMPUS_BASE_URL}${path}`, {
      timeout: 15_000,
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    });
    return res.data;
  } catch (err) {
    const ax = err as AxiosError<{ error?: string }>;
    throw new PlacementV2Error(
      ax.response?.data?.error || ax.message || 'Placement readiness service unavailable.',
      ax.response?.status
    );
  }
}

function isUnavailableError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const status = (err as { status?: number }).status;
  return status === 404 || status === 503;
}

const STATUS: Record<DriveStatus, { label: string; tone: string }> = {
  registered: { label: 'Applied', tone: 'bg-primary/10 text-primary border-primary/25' },
  shortlisted: { label: 'Shortlisted', tone: 'bg-learn/20 text-reward-text border-learn/40' },
  selected: { label: 'Selected', tone: 'bg-success/15 text-success-text border-success/35' },
  rejected: { label: 'Not taken forward', tone: 'bg-secondary text-muted-foreground border-border' },
  withdrawn: { label: 'Withdrawn', tone: 'bg-secondary text-muted-foreground border-border' },
};

const ROUND_OUTCOME_TONE: Record<string, string> = {
  shortlisted: 'bg-learn/20 text-reward-text border-learn/40',
  passed: 'bg-success/15 text-success-text border-success/35',
  selected: 'bg-success/15 text-success-text border-success/35',
  completed: 'bg-primary/10 text-primary border-primary/25',
  hold: 'bg-learn/20 text-reward-text border-learn/40',
  rejected: 'bg-secondary text-muted-foreground border-border',
  no_show: 'bg-secondary text-muted-foreground border-border',
  absent: 'bg-secondary text-muted-foreground border-border',
  scheduled: 'bg-primary/10 text-primary border-primary/25',
  pending: 'bg-secondary text-muted-foreground border-border',
};

const JOB: Record<MyDrive['jobType'], string> = {
  full_time: 'Full time',
  internship: 'Internship',
  internship_ppo: 'Internship + PPO',
};

function labelOutcome(outcome: string): string {
  const map: Record<string, string> = {
    registered: 'Applied',
    shortlisted: 'Shortlisted',
    passed: 'Passed',
    selected: 'Selected',
    rejected: 'Not selected',
    completed: 'Completed',
    hold: 'On hold',
    no_show: 'No show',
    absent: 'Absent',
    scheduled: 'Scheduled',
    pending: 'Pending',
  };
  return map[outcome] ?? outcome;
}

function DriveRow({
  d,
  roundScores,
  interviews,
}: {
  d: MyDrive;
  roundScores: StudentRoundScore[];
  interviews: StudentInterview[];
}) {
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
          <h3 className="font-sans text-base leading-6 font-semibold text-foreground">{d.company}</h3>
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

      {roundScores.length > 0 && (
        <div className="space-y-2 border-t border-border pt-3">
          <p className="text-sm font-semibold text-foreground">Your round scores</p>
          <ul className="divide-y divide-border">
            {roundScores.map((sc) => (
              <li key={sc.roundId} className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-sm">
                <span className="text-foreground tabular-nums">
                  Round {sc.roundNumber}: {sc.roundName}
                </span>
                <span className="flex flex-wrap items-center gap-3 tabular-nums">
                  <span className="font-semibold text-foreground">
                    {sc.score}/{sc.maxScore} ({sc.percent}%)
                  </span>
                  <span
                    className={cn(
                      'inline-flex items-center rounded-full border px-2.5 py-0.5 text-[13px] leading-4 font-semibold',
                      ROUND_OUTCOME_TONE[sc.outcome] ?? ROUND_OUTCOME_TONE.pending
                    )}
                  >
                    {labelOutcome(sc.outcome)}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {interviews.length > 0 && (
        <div className="space-y-2 border-t border-border pt-3">
          <p className="text-sm font-semibold text-foreground">Interview schedule</p>
          <ul className="divide-y divide-border">
            {interviews.map((iv) => (
              <li key={iv.id} className="flex flex-wrap items-start justify-between gap-3 py-2.5 text-sm">
                <div className="space-y-0.5">
                  <p className="font-semibold text-foreground">
                    {iv.roundName ?? 'Interview'} · {formatWhen(iv.scheduledAt)} ({iv.durationMinutes} min)
                  </p>
                  <p className="text-[13px] text-muted-foreground">
                    {iv.locationOrLink ? iv.locationOrLink : 'Location or meeting link to be shared by placement cell'}
                  </p>
                  {iv.feedback && (
                    <p className="max-w-[65ch] text-[13px] leading-5 text-muted-foreground">{iv.feedback}</p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2 tabular-nums">
                  {iv.score !== null && (
                    <span className="text-sm font-semibold text-foreground">{iv.score}/100</span>
                  )}
                  <span
                    className={cn(
                      'inline-flex items-center rounded-full border px-2.5 py-0.5 text-[13px] leading-4 font-semibold',
                      ROUND_OUTCOME_TONE[iv.outcome] ?? ROUND_OUTCOME_TONE.scheduled
                    )}
                  >
                    {labelOutcome(iv.outcome)}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </div>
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
  const { colleges, isStudent } = useCampusMe();
  const primaryOrgId = colleges[0]?.orgId ?? '';

  const drives = useQuery({
    queryKey: ['my-drives'],
    queryFn: fetchMyDrives,
    enabled: isStudent,
    retry: false,
    staleTime: 60_000,
  });

  const readiness = useQuery({
    queryKey: ['my-placement-readiness', primaryOrgId],
    queryFn: () => fetchPlacementV2<MyReadinessResponse>(`/orgs/${primaryOrgId}/placement-v2/my/readiness`),
    enabled: isStudent && Boolean(primaryOrgId),
    retry: false,
    staleTime: 60_000,
  });

  const drivesDetail = useQuery({
    queryKey: ['my-drives-detail', primaryOrgId],
    queryFn: () => fetchPlacementV2<MyDrivesDetailResponse>(`/orgs/${primaryOrgId}/placement-v2/my/drives-detail`),
    enabled: isStudent && Boolean(primaryOrgId),
    retry: false,
    staleTime: 60_000,
  });

  const scoreByDrive = new Map<string, StudentRoundScore[]>();
  const interviewByDrive = new Map<string, StudentInterview[]>();
  for (const sc of drivesDetail.data?.scores ?? []) {
    const arr = scoreByDrive.get(sc.driveId) ?? [];
    arr.push(sc);
    scoreByDrive.set(sc.driveId, arr);
  }
  for (const iv of drivesDetail.data?.interviews ?? []) {
    const arr = interviewByDrive.get(iv.driveId) ?? [];
    arr.push(iv);
    interviewByDrive.set(iv.driveId, arr);
  }

  const profile = readiness.data?.profile ?? null;
  const dimensionRows: Array<{ label: string; score: number | null }> = profile
    ? [
        { label: 'Aptitude', score: profile.aptitudeScore },
        { label: 'Coding', score: profile.codingScore },
        { label: 'Data structures & algorithms', score: profile.dsaScore },
        { label: 'Technical fundamentals', score: profile.technicalScore },
        { label: 'Communication', score: profile.communicationScore },
        { label: 'Core subjects & quizzes', score: profile.subjectScore },
      ]
    : [];

  return (
    <div className="space-y-10">
      <SectionCard
        title="Placement drives"
        description="Companies visiting your college that you're eligible for, along with your round scores and interview schedule."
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
              <DriveRow
                key={d.id}
                d={d}
                roundScores={scoreByDrive.get(d.id) ?? []}
                interviews={interviewByDrive.get(d.id) ?? []}
              />
            ))}
          </ul>
        )}
      </SectionCard>

      <SectionCard
        title="Measured readiness profile"
        description="Built only from completed assessments, coding submissions, drive rounds, and course quizzes. Unmeasured dimensions remain Not yet measured."
        tone="career"
        variant="open"
      >
        {readiness.isLoading ? (
          <div className="space-y-3 py-4" aria-busy="true" aria-label="Loading readiness profile">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-10 w-full rounded" />
            ))}
          </div>
        ) : readiness.isError && isUnavailableError(readiness.error) ? (
          <div className="space-y-4 border-y border-border py-5 text-sm text-muted-foreground">
            <p className="max-w-[70ch] text-foreground">
              Detailed readiness profiles aren't turned on for this college yet. You can continue building real readiness through guided courses and topic practice.
            </p>
            <div className="flex flex-wrap gap-3">
              <Link
                to="/courses"
                className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border bg-card px-5 text-sm font-semibold text-foreground transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <BookOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
                Explore courses
              </Link>
              <Link
                to="/topics"
                className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border bg-card px-5 text-sm font-semibold text-foreground transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Code2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                Practice topics
              </Link>
            </div>
          </div>
        ) : readiness.isError ? (
          <div className="flex flex-col items-start gap-3 border-y border-border py-5 text-sm sm:flex-row sm:items-center sm:justify-between">
            <p className="flex items-center gap-2 text-foreground">
              <AlertTriangle className="h-4 w-4 shrink-0 text-reward-text" aria-hidden="true" />
              Could not load readiness details right now.
            </p>
            <button
              type="button"
              onClick={() => void readiness.refetch()}
              className="inline-flex min-h-11 items-center rounded-full border border-border bg-card px-5 text-sm font-semibold text-foreground hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Try again
            </button>
          </div>
        ) : !profile ? (
          <EmptyState
            icon={<ClipboardCheck className="h-5 w-5" aria-hidden="true" />}
            title="Not yet measured"
            description="Complete a college assessment, coding problem, or course quiz to see your measured readiness profile."
            actionLabel="Browse courses"
            actionTo="/courses"
          />
        ) : (
          <div className="space-y-6">
            <div className="flex flex-wrap items-baseline justify-between gap-4 border-b border-border pb-4">
              <div>
                <p className="text-sm text-muted-foreground">Overall measured readiness</p>
                <p className="mt-1 font-sans text-2xl font-bold text-foreground tabular-nums">
                  {profile.overallScore !== null ? `${profile.overallScore}%` : 'Not yet measured'}
                </p>
              </div>
              <div className="flex flex-wrap gap-3">
                <Link
                  to="/courses"
                  className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
                >
                  Courses <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </Link>
                <Link
                  to="/topics"
                  className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
                >
                  Topic practice <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </Link>
              </div>
            </div>

            <dl className="divide-y divide-border">
              {dimensionRows.map((row) => (
                <div key={row.label} className="grid gap-2 py-3 sm:grid-cols-[220px_1fr] sm:items-center">
                  <dt className="text-sm font-semibold text-foreground">{row.label}</dt>
                  <dd className="flex flex-wrap items-center gap-3">
                    {row.score !== null ? (
                      <ProgressBar
                        value={row.score}
                        label={`${row.label} score`}
                        tone="career"
                        showPercent
                        className="w-full max-w-md"
                      />
                    ) : (
                      <span className="text-[13px] font-semibold text-muted-foreground">
                        Not yet measured
                      </span>
                    )}
                  </dd>
                </div>
              ))}
            </dl>

            <p className="max-w-[75ch] text-[13px] leading-5 text-muted-foreground">
              {readiness.data?.notice}
            </p>
          </div>
        )}
      </SectionCard>
    </div>
  );
}
