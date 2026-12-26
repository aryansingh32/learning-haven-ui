import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowRight, BookOpen, CalendarClock, CheckCircle2, GraduationCap } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ProgressBar, SectionCard } from '@/components/shared';
import { useCampusMe, useMyCourseAssignments } from '@/hooks/useCampus';
import type { CourseAssignmentStatus, MyCourseAssignment } from '@/services/campus.service';
import { formatWhen, timeUntil } from './assignmentStatus';

const STATUS: Record<CourseAssignmentStatus, { label: string; tone: string }> = {
  not_started: { label: 'Not started', tone: 'bg-secondary text-muted-foreground border-border' },
  in_progress: { label: 'In progress', tone: 'bg-primary/10 text-primary border-primary/25' },
  completed: { label: 'Completed', tone: 'bg-success/15 text-success-text border-success/35' },
  overdue: { label: 'Overdue', tone: 'bg-error/10 text-error border-error/30' },
};

const courseLink = (a: MyCourseAssignment) => `/course/${a.courseId}/chapters`;

export function courseDueText(a: MyCourseAssignment): string {
  if (!a.dueAt) return 'No due date';
  if (a.status === 'completed') return `Was due ${formatWhen(a.dueAt)}`;
  return new Date(a.dueAt).getTime() > Date.now()
    ? `Due in ${timeUntil(a.dueAt)}`
    : `Was due ${formatWhen(a.dueAt)}`;
}

/** Open first, overdue before due, soonest due first, finished last. */
export function sortAssignedCourses(list: MyCourseAssignment[]): MyCourseAssignment[] {
  const rank = (a: MyCourseAssignment) => (a.status === 'completed' ? 2 : a.status === 'overdue' ? 0 : 1);
  return [...list].sort(
    (a, b) =>
      rank(a) - rank(b) ||
      (a.dueAt ? +new Date(a.dueAt) : Infinity) - (b.dueAt ? +new Date(b.dueAt) : Infinity),
  );
}

function CourseRow({ a }: { a: MyCourseAssignment }) {
  const s = STATUS[a.status];
  return (
    <li className="flex flex-col gap-4 py-4 sm:flex-row sm:items-center">
      <div
        aria-hidden="true"
        className={cn(
          'hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl sm:flex',
          a.status === 'completed' ? 'bg-success/15 text-success-text' : 'bg-primary/10 text-primary',
        )}
      >
        {a.status === 'completed' ? <CheckCircle2 className="h-5 w-5" /> : <BookOpen className="h-5 w-5" />}
      </div>

      <div className="min-w-0 flex-1 space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-sans text-base leading-6 font-semibold text-foreground">{a.title}</h3>
          <span className={cn('inline-flex items-center rounded-full border px-2.5 py-0.5 text-[13px] leading-4 font-semibold', s.tone)}>
            {s.label}
          </span>
        </div>

        <p className="text-sm text-muted-foreground">
          {a.wholeCourse ? 'Whole course' : `Chapters ${a.chapters.map((c) => c.number).join(', ')}`}
          {a.courseTitle && a.courseTitle !== a.title ? ` of ${a.courseTitle}` : ''} · {a.batchName} ·{' '}
          <span className={cn(a.status === 'overdue' && 'font-semibold text-error')}>
            {courseDueText(a)}
          </span>
        </p>

        <div className="flex max-w-sm items-center gap-3">
          <ProgressBar
            value={a.percent}
            label={`${a.title} progress`}
            tone={a.status === 'completed' ? 'career' : 'learn'}
            className="flex-1"
          />
          <span className="shrink-0 text-[13px] text-muted-foreground tabular-nums">
            {a.completedChapters}/{a.totalChapters} chapters
          </span>
        </div>

        {a.instructions && (
          <p className="max-w-[68ch] text-sm text-muted-foreground">{a.instructions}</p>
        )}
      </div>

      <Link
        to={courseLink(a)}
        className={cn(
          'inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          a.status === 'completed'
            ? 'border border-border bg-card text-foreground hover:bg-secondary'
            : 'bg-ink text-ink-foreground hover:bg-ink/90',
        )}
      >
        {a.status === 'completed' ? 'Review' : a.status === 'not_started' ? 'Start' : 'Continue'}
        <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </Link>
    </li>
  );
}

/** Assigned courses section with open hairline rows. */
export function CollegeCoursesSection({
  courses: externalCourses,
  showEmptyState = false,
  title = 'Assigned courses',
}: {
  courses?: {
    data?: MyCourseAssignment[];
    isLoading: boolean;
    isError: boolean;
    error?: Error | null;
    refetch: () => unknown;
  };
  showEmptyState?: boolean;
  title?: string;
} = {}) {
  const { isStudent } = useCampusMe();
  const fallback = useMyCourseAssignments(isStudent && !externalCourses);
  const query = externalCourses ?? fallback;
  const rows = query.data ?? [];

  if (!isStudent) return null;
  if (!query.isLoading && !query.isError && rows.length === 0 && !showEmptyState) return null;

  return (
    <SectionCard title={title} tone="learn" variant="open">
      {query.isLoading ? (
        <div className="divide-y divide-border" aria-busy="true" aria-label="Loading assigned courses">
          {[1, 2].map((i) => (
            <div key={i} className="space-y-2 py-4">
              <Skeleton className="h-5 w-56 max-w-full rounded" />
              <Skeleton className="h-4 w-72 max-w-full rounded" />
              <Skeleton className="h-2 w-48 rounded-full" />
            </div>
          ))}
        </div>
      ) : query.isError ? (
        <div className="flex flex-col items-start gap-3 border-y border-border py-5 text-sm sm:flex-row sm:items-center sm:justify-between">
          <p className="flex items-center gap-2 text-foreground">
            <AlertTriangle className="h-4 w-4 shrink-0 text-reward-text" aria-hidden="true" />
            {query.error?.message || 'Could not load assigned courses.'}
          </p>
          <button
            type="button"
            onClick={() => void query.refetch()}
            className="inline-flex min-h-11 items-center rounded-full border border-border bg-card px-5 text-sm font-semibold text-foreground hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Try again
          </button>
        </div>
      ) : rows.length === 0 ? (
        <EmptyState
          icon={<BookOpen className="h-5 w-5" aria-hidden="true" />}
          title="No assigned courses yet"
          description="Courses assigned by your college batch will appear here with due dates and progress."
        />
      ) : (
        <ul className="divide-y divide-border">
          {sortAssignedCourses(rows).map((a) => (
            <CourseRow key={a.id} a={a} />
          ))}
        </ul>
      )}
    </SectionCard>
  );
}

/** On a course page: which college assigned it, by when, and which chapters. */
export function AssignedCourseBanner({ courseId }: { courseId?: string }) {
  const { isStudent } = useCampusMe();
  const courses = useMyCourseAssignments(isStudent);
  if (!isStudent || !courseId) return null;
  const mine = sortAssignedCourses(
    (courses.data ?? []).filter((a) => a.courseId === courseId || a.courseSlug === courseId),
  );
  if (mine.length === 0) return null;

  return (
    <div className="space-y-3">
      {mine.map((a) => (
        <div
          key={a.id}
          className={cn(
            'flex flex-col gap-3 rounded-2xl border p-4 sm:flex-row sm:items-center',
            a.status === 'overdue' ? 'border-error/35 bg-error/10' : 'border-primary/30 bg-card',
          )}
        >
          <GraduationCap className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
          <div className="min-w-0 flex-1 text-sm">
            <p className="font-semibold text-foreground">
              Assigned by {a.orgName} ·{' '}
              <span className={cn(a.status === 'overdue' && 'text-error')}>{courseDueText(a)}</span>
            </p>
            <p className="mt-0.5 text-[13px] text-muted-foreground">
              {a.wholeCourse
                ? 'Whole course'
                : `Chapters: ${a.chapters.map((c) => `${c.number}. ${c.title}${c.done ? ' (done)' : ''}`).join(' · ')}`}
              {a.instructions ? ` · ${a.instructions}` : ''}
            </p>
          </div>
          <div className="w-full space-y-1 sm:w-44">
            <ProgressBar value={a.percent} label={`${a.title} completion`} tone="learn" />
            <p className="text-right text-[13px] text-muted-foreground tabular-nums">
              {a.completedChapters}/{a.totalChapters} assigned chapters done
            </p>
          </div>
        </div>
      ))}
    </div>
  );
}

/** One row per due course for the dashboard's college summary widget. */
export function DueCourses({ limit = 2 }: { limit?: number }) {
  const { isStudent } = useCampusMe();
  const courses = useMyCourseAssignments(isStudent);
  const due = sortAssignedCourses((courses.data ?? []).filter((a) => a.status !== 'completed')).slice(0, limit);
  if (due.length === 0) return null;

  return (
    <ul className="divide-y divide-border border-t border-border">
      {due.map((a) => (
        <li key={a.id}>
          <Link
            to={courseLink(a)}
            className="flex min-h-14 items-center gap-3 py-3 text-left transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-lg"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              {a.dueAt ? (
                <CalendarClock className="h-4 w-4" aria-hidden="true" />
              ) : (
                <BookOpen className="h-4 w-4" aria-hidden="true" />
              )}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-sans text-base leading-6 font-semibold text-foreground">{a.title}</span>
              <span
                className={cn(
                  'block text-[13px] text-muted-foreground tabular-nums',
                  a.status === 'overdue' && 'font-semibold text-error',
                )}
              >
                Course · {a.completedChapters}/{a.totalChapters} chapters · {courseDueText(a)}
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
