import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, BookOpen, CalendarClock, CheckCircle2, ClipboardCheck, ShieldCheck } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, SectionCard } from '@/components/shared';
import { assignmentStatus, formatWhen, timeUntil } from '@/features/campus/assignmentStatus';
import { AssignmentActionControl } from '@/features/campus/AssignmentRow';
import { computeCollegeStats } from '@/features/campus/campusHelpers';
import { courseDueText } from '@/features/campus/CollegeCourses';
import { DrivesTeaser } from '@/features/campus/DrivesTeaser';
import { StudyMaterialsSection } from '@/features/campus/StudyMaterialsSection';
import { useCollegeContext } from './MyCollegeLayout';

type DeadlineItem =
  | {
      kind: 'test';
      id: string;
      title: string;
      whenMs: number;
      meta: string;
      urgent: boolean;
      to: string;
    }
  | {
      kind: 'course';
      id: string;
      title: string;
      whenMs: number;
      meta: string;
      urgent: boolean;
      to: string;
    };

export default function MyCollegePage() {
  const { assignments, grouped, courses, materials, drives } = useCollegeContext();
  const stats = useMemo(() => computeCollegeStats(assignments.data), [assignments.data]);
  const nextUp = grouped.todo[0];
  const nextUpStatus = nextUp ? assignmentStatus(nextUp) : null;

  const deadlines = useMemo<DeadlineItem[]>(() => {
    const items: DeadlineItem[] = [];
    for (const a of grouped.todo) {
      const closingSoon = new Date(a.closesAt).getTime() - Date.now() < 24 * 3600 * 1000;
      items.push({
        kind: 'test',
        id: `test-${a.id}`,
        title: a.title,
        whenMs: new Date(a.closesAt).getTime(),
        meta: `Test · Closes in ${timeUntil(a.closesAt)}`,
        urgent: closingSoon || a.latestStatus === 'in_progress',
        to: `/college/tests/${a.id}`,
      });
    }
    for (const a of grouped.upcoming) {
      items.push({
        kind: 'test',
        id: `upcoming-${a.id}`,
        title: a.title,
        whenMs: new Date(a.opensAt).getTime(),
        meta: `Test · Opens ${formatWhen(a.opensAt)}`,
        urgent: false,
        to: '/college/tests',
      });
    }
    for (const c of courses.data ?? []) {
      if (c.status === 'completed' || !c.dueAt) continue;
      items.push({
        kind: 'course',
        id: `course-${c.id}`,
        title: c.title,
        whenMs: new Date(c.dueAt).getTime(),
        meta: `Course · ${courseDueText(c)}`,
        urgent: c.status === 'overdue',
        to: `/course/${c.courseId}/chapters`,
      });
    }
    return items.sort((a, b) => a.whenMs - b.whenMs).slice(0, 5);
  }, [grouped.todo, grouped.upcoming, courses.data]);

  const statItems = [
    { label: 'Due now', value: assignments.isLoading ? '—' : stats.todoCount },
    { label: 'Upcoming', value: assignments.isLoading ? '—' : stats.upcomingCount },
    { label: 'Completed', value: assignments.isLoading ? '—' : stats.completedCount },
    { label: 'Average score', value: assignments.isLoading ? '—' : stats.averageScoreLabel },
  ];

  return (
    <div className="space-y-8">
      {/* Open 4-col desktop / 2x2 mobile hairline stat strip (no boxes) */}
      <dl className="grid grid-cols-2 border-y border-border md:grid-cols-4" aria-label="College summary">
        {statItems.map((item, idx) => (
          <div
            key={item.label}
            className={cn(
              'py-4 border-border',
              idx % 2 === 0 ? 'pr-4 border-r' : 'pl-4',
              idx < 2 && 'border-b md:border-b-0',
              idx === 1 && 'md:border-r md:px-6',
              idx === 2 && 'md:px-6',
              idx === 3 && 'md:pl-6',
            )}
          >
            <dt className="font-sans text-[13px] leading-4 font-semibold text-muted-foreground">{item.label}</dt>
            <dd className="mt-1.5 font-sans text-[28px] leading-8 font-bold text-foreground tabular-nums">
              {item.value}
            </dd>
          </div>
        ))}
      </dl>

      {/* Single focal highlight block for the next due exam */}
      {assignments.isLoading ? (
        <Skeleton className="h-36 w-full rounded-2xl" />
      ) : assignments.isError ? (
        <div className="flex flex-col items-start gap-3 border-y border-border py-5 text-sm sm:flex-row sm:items-center sm:justify-between">
          <p className="flex items-center gap-2 text-foreground">
            <AlertTriangle className="h-4 w-4 shrink-0 text-reward-text" aria-hidden="true" />
            {assignments.error?.message || 'Could not load your college tests.'}
          </p>
          <button
            type="button"
            onClick={() => void assignments.refetch()}
            className="inline-flex min-h-11 items-center rounded-full border border-border bg-card px-5 text-sm font-semibold text-foreground hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Try again
          </button>
        </div>
      ) : nextUp && nextUpStatus ? (
        <SectionCard variant="highlight" tone="test" padding="lg">
          <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
            <div className="min-w-0 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-[22px] leading-[28px] font-semibold tracking-[-0.015em] text-foreground">
                  {nextUp.title}
                </h2>
                <span
                  className={cn(
                    'inline-flex items-center rounded-full border px-2.5 py-0.5 text-[13px] leading-4 font-semibold',
                    nextUpStatus.action.kind === 'resume'
                      ? 'border-learn/40 bg-learn/20 text-reward-text'
                      : 'border-primary/25 bg-primary/10 text-primary',
                  )}
                >
                  {nextUpStatus.label}
                </span>
                {nextUp.proctoring?.enabled && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-border bg-secondary px-2.5 py-0.5 text-[13px] leading-4 font-semibold text-muted-foreground">
                    <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" /> Proctored
                  </span>
                )}
              </div>

              <p className="text-sm text-muted-foreground tabular-nums">
                {nextUp.durationMinutes} min · Closes in{' '}
                <span className="font-semibold text-foreground">{timeUntil(nextUp.closesAt)}</span>
                {nextUp.proctoring?.enabled ? ' · Full screen' : ''} · {nextUp.batch}
              </p>

              {nextUp.instructions && (
                <p className="max-w-[65ch] text-sm text-muted-foreground line-clamp-2">
                  {nextUp.instructions}
                </p>
              )}
            </div>

            <div className="shrink-0">
              <AssignmentActionControl a={nextUp} status={nextUpStatus} fullWidthMobile primary />
            </div>
          </div>
        </SectionCard>
      ) : (
        <EmptyState
          icon={<CheckCircle2 className="h-5 w-5 text-success-text" aria-hidden="true" />}
          title="You are all caught up on tests"
          description="When your faculty publishes a new test or quiz, it will appear right here."
          actionLabel="Explore assigned courses"
          actionTo="/college/learn"
        />
      )}

      {drives.isSuccess && drives.data.length > 0 && <DrivesTeaser drives={drives.data} />}

      {/* 2-column open layout below */}
      <div className="grid gap-10 lg:grid-cols-2">
        <SectionCard
          title="Upcoming deadlines"
          tone="test"
          variant="open"
          actions={
            <Link
              to="/college/tests"
              className="inline-flex min-h-11 items-center text-sm font-semibold text-primary hover:underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-lg"
            >
              View tests
            </Link>
          }
        >
          {assignments.isLoading || courses.isLoading ? (
            <div className="divide-y divide-border" aria-busy="true">
              {[1, 2, 3].map((i) => (
                <div key={i} className="space-y-2 py-4">
                  <Skeleton className="h-5 w-48 max-w-full rounded" />
                  <Skeleton className="h-4 w-36 rounded" />
                </div>
              ))}
            </div>
          ) : deadlines.length === 0 ? (
            <EmptyState
              icon={<CalendarClock className="h-5 w-5" aria-hidden="true" />}
              title="No upcoming deadlines"
              description="Open tests, scheduled exams, and due courses will be listed here."
            />
          ) : (
            <ul className="divide-y divide-border">
              {deadlines.map((item) => (
                <li key={item.id}>
                  <Link
                    to={item.to}
                    className="flex min-h-14 items-center gap-3 py-3.5 transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-lg"
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl',
                        item.kind === 'course' ? 'bg-learn/20 text-reward-text' : 'bg-primary/10 text-primary',
                      )}
                    >
                      {item.kind === 'course' ? <BookOpen className="h-4 w-4" /> : <ClipboardCheck className="h-4 w-4" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-sans text-base leading-6 font-semibold text-foreground">
                        {item.title}
                      </span>
                      <span
                        className={cn(
                          'block text-[13px] tabular-nums',
                          item.urgent ? 'font-semibold text-error' : 'text-muted-foreground',
                        )}
                      >
                        {item.meta}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>

        <StudyMaterialsSection
          materials={materials.data}
          isLoading={materials.isLoading}
          isError={materials.isError}
          errorMessage={materials.error?.message}
          onRetry={() => void materials.refetch()}
          limit={4}
          viewAllTo="/college/learn"
        />
      </div>
    </div>
  );
}
