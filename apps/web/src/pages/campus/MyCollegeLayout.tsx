import { useEffect, useMemo, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useOutletContext } from 'react-router-dom';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import {
  AlertTriangle, Bell, GraduationCap, Loader2, Mail, RotateCw, UsersRound, WifiOff,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, PageHeader } from '@/components/shared';
import { usePageCms } from '@/hooks/usePageCms';
import { useAuth } from '@/context/AuthContext';
import { useCampusMe, useMyAssignments, useMyCourseAssignments } from '@/hooks/useCampus';
import {
  fetchMyDrives, fetchMyMaterials,
  type CampusMembership, type MyAssignment, type MyCourseAssignment, type MyDrive, type StudyMaterial,
} from '@/services/campus.service';
import {
  groupAssignments, pickInkForHex, shouldShowPlacementsTab, type GroupedAssignments,
} from '@/features/campus/campusHelpers';

export interface MyCollegeContext {
  college: CampusMembership;
  colleges: CampusMembership[];
  assignments: UseQueryResult<MyAssignment[], Error>;
  grouped: GroupedAssignments;
  courses: UseQueryResult<MyCourseAssignment[], Error>;
  materials: UseQueryResult<StudyMaterial[], Error>;
  drives: UseQueryResult<MyDrive[], Error>;
  isOnline: boolean;
}

export function useCollegeContext() {
  return useOutletContext<MyCollegeContext>();
}

function useOnlineStatus() {
  const [online, setOnline] = useState(
    typeof navigator === 'undefined' ? true : navigator.onLine,
  );
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return online;
}

function CollegeLogo({ college }: { college: CampusMembership }) {
  const initials = college.orgName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();

  if (college.logoUrl) {
    return (
      <img
        src={college.logoUrl}
        alt=""
        className="h-8 w-8 shrink-0 rounded-lg border border-border bg-card object-contain p-0.5"
      />
    );
  }

  const ink = college.brandColor ? pickInkForHex(college.brandColor) : undefined;
  return (
    <span
      aria-hidden="true"
      className={cn(
        'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg font-sans text-[13px] font-bold leading-none',
        !college.brandColor && 'bg-ink text-ink-foreground',
      )}
      style={college.brandColor ? { backgroundColor: college.brandColor, color: ink } : undefined}
    >
      {initials || <GraduationCap className="h-4 w-4" />}
    </span>
  );
}

function CollegeLoadingSkeleton() {
  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-16" aria-busy="true" aria-label="Loading college hub">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex items-center gap-3">
          <Skeleton className="h-8 w-8 shrink-0 rounded-lg" />
          <div className="space-y-2">
            <Skeleton className="h-8 w-64 max-w-[70vw] rounded-lg" />
            <Skeleton className="h-4 w-40 max-w-[50vw] rounded" />
          </div>
        </div>
        <div className="flex gap-2">
          <Skeleton className="h-11 w-28 rounded-full" />
          <Skeleton className="h-11 w-32 rounded-full" />
        </div>
      </div>
      <div className="flex gap-6 border-b border-border pb-3">
        {[1, 2, 3, 4].map((i) => (
          <Skeleton key={i} className="h-5 w-16 rounded" />
        ))}
      </div>
      <div className="grid grid-cols-2 gap-4 border-y border-border py-5 md:grid-cols-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="space-y-2">
            <Skeleton className="h-4 w-20 rounded" />
            <Skeleton className="h-8 w-12 rounded" />
          </div>
        ))}
      </div>
      <Skeleton className="h-36 w-full rounded-2xl" />
      <div className="grid gap-8 lg:grid-cols-2">
        <Skeleton className="h-48 w-full rounded-xl" />
        <Skeleton className="h-48 w-full rounded-xl" />
      </div>
    </div>
  );
}

export default function MyCollegeLayout() {
  const { user } = useAuth();
  const location = useLocation();
  const isOnline = useOnlineStatus();
  const me = useCampusMe();
  const assignments = useMyAssignments(me.isStudent);
  const courses = useMyCourseAssignments(me.isStudent);
  const materials = useQuery({
    queryKey: ['campus-materials'],
    queryFn: fetchMyMaterials,
    enabled: me.isStudent,
    staleTime: 60_000,
    retry: 1,
  });
  const drives = useQuery({
    queryKey: ['my-drives'],
    queryFn: fetchMyDrives,
    enabled: me.isStudent,
    retry: false,
    staleTime: 60_000,
  });

  const grouped = useMemo(() => groupAssignments(assignments.data), [assignments.data]);
  const showPlacements = shouldShowPlacementsTab(drives);
  // Above the early returns: hooks must run in the same order on every render.
  const { content: campusCms } = usePageCms('campus_and_settings', {
    collegeUnlinkedTitle: "Your college isn't connected yet",
    collegeUnlinkedSteps: [
      'Share your account email with your placement cell or faculty coordinator.',
      'Your college adds your email to the institutional batch roster.',
      'Once approved, assigned courses, tests, and placement drives appear automatically.',
    ],
  });

  if (me.isLoading) {
    return <CollegeLoadingSkeleton />;
  }

  if (me.isError) {
    return (
      <div className="mx-auto max-w-3xl space-y-6 pb-16">
        <PageHeader
          tone="test"
          title="My College"
          description="Your college tests, assigned courses, results, and placement drives."
        />
        <EmptyState
          icon={<AlertTriangle className="h-5 w-5 text-reward-text" aria-hidden="true" />}
          title="College services are unavailable right now"
          description="Your Forge learning is unaffected. Check your connection and try again in a few minutes."
          actionLabel="Try again"
          onAction={() => void me.refetch()}
        />
      </div>
    );
  }

  const paused = me.data?.unavailableColleges?.find((c) => c.role === 'student');
  if (!me.isStudent && paused) {
    return (
      <div className="mx-auto max-w-3xl space-y-6 pb-16">
        <PageHeader
          tone="neutral"
          title={`${paused.orgName} is paused`}
          description="Your college's tests and courses aren't available right now."
        />
        <EmptyState
          icon={<GraduationCap className="h-5 w-5 text-reward-text" aria-hidden="true" />}
          title="Nothing is lost"
          description="Your results come back when the college is restored. Ask your training and placement office if you need access sooner."
          actionLabel="Check again"
          onAction={() => void me.refetch()}
        />
      </div>
    );
  }

  if (!me.isStudent) {
    return (
      <div className="mx-auto max-w-3xl space-y-8 pb-16">
        <PageHeader
          tone="test"
          title={campusCms.collegeUnlinkedTitle}
          description="When your college uses Forge Campus, your training and placement team adds you with your email. Your tests and courses appear here automatically."
        />

        {user?.email && (
          <div className="flex flex-wrap items-center gap-2 border-y border-border py-4 text-sm text-muted-foreground">
            <Mail className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            <span>Signed in as</span>
            <span className="font-semibold text-foreground break-all">{user.email}</span>
          </div>
        )}

        <ol className="divide-y divide-border border-b border-border">
          {(campusCms.collegeUnlinkedSteps || []).map((stepText, idx) => (
            <li key={idx} className="flex items-start gap-4 py-4">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-secondary font-sans text-sm font-bold text-foreground tabular-nums">
                {idx + 1}
              </span>
              <p className="pt-1 font-sans text-sm sm:text-base font-medium text-foreground">{stepText}</p>
            </li>
          ))}
        </ol>

        <div className="flex flex-wrap items-center gap-3">
          <Link
            to="/settings/college"
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-primary px-6 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Mail className="h-4 w-4" aria-hidden="true" />
            Request college access
          </Link>
          <button
            type="button"
            disabled={me.isFetching}
            onClick={() => void me.refetch()}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-border bg-card px-6 text-sm font-semibold text-foreground transition-colors hover:bg-secondary disabled:bg-secondary disabled:text-muted-foreground disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {me.isFetching ? (
              <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
            ) : (
              <RotateCw className="h-4 w-4" aria-hidden="true" />
            )}
            Check again
          </button>
        </div>
      </div>
    );
  }

  const college = me.colleges[0];
  const metaParts: string[] = [];
  if (college.rollNumber) metaParts.push(`Roll no. ${college.rollNumber}`);
  else metaParts.push('Student');
  if (me.colleges.length > 1) {
    metaParts.push(`${me.colleges.length} colleges: ${me.colleges.map((c) => c.orgName).join(', ')}`);
  }

  const tabs: Array<{ to: string; label: string; end?: boolean; count?: number; activeMatch?: (path: string) => boolean }> = [
    { to: '/college', label: 'Overview', end: true },
    { to: '/college/tests', label: 'Tests', count: grouped.todo.length > 0 ? grouped.todo.length : undefined },
    { to: '/college/learn', label: 'Learn' },
    { to: '/college/results', label: 'Results' },
    ...(showPlacements
      ? [{
          to: '/college/placements',
          label: 'Placements',
          activeMatch: (path: string) => path.startsWith('/college/placements') || path.startsWith('/college/drives'),
        }]
      : []),
  ];

  const ctx: MyCollegeContext = {
    college,
    colleges: me.colleges,
    assignments,
    grouped,
    courses,
    materials,
    drives,
    isOnline,
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-20 md:pb-12">
      <PageHeader
        tone="test"
        icon={<CollegeLogo college={college} />}
        title={college.orgName}
        description={metaParts.join(' · ')}
        actions={
          <>
            <Link
              to="/community"
              className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border bg-card px-4 text-sm font-semibold text-foreground transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <UsersRound className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              Community
            </Link>
            <Link
              to="/settings/notifications"
              className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border bg-card px-4 text-sm font-semibold text-foreground transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Bell className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              Notifications
            </Link>
          </>
        }
      />

      <nav
        aria-label="My College sections"
        className="forge-sticky-bar z-20 -mx-4 border-b border-border bg-background px-4 sm:mx-0 sm:px-0 overflow-x-auto hide-scrollbar"
      >
        <div className="flex min-w-max items-center gap-1">
          {tabs.map((t) => {
            const customActive = t.activeMatch ? t.activeMatch(location.pathname) : undefined;
            return (
              <NavLink
                key={t.to}
                to={t.to}
                end={t.end}
                className={({ isActive }) => {
                  const active = customActive ?? isActive;
                  return cn(
                    'relative inline-flex min-h-11 shrink-0 items-center gap-2 border-b-2 px-4 text-sm font-semibold whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-t-lg',
                    active
                      ? 'border-primary text-foreground'
                      : 'border-transparent text-muted-foreground hover:text-foreground',
                  );
                }}
              >
                <span>{t.label}</span>
                {t.count !== undefined && (
                  <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 font-sans text-[13px] leading-4 font-semibold text-primary-foreground tabular-nums">
                    {t.count}
                  </span>
                )}
              </NavLink>
            );
          })}
        </div>
      </nav>

      {!isOnline && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-learn/40 bg-learn/15 px-4 py-3 text-sm text-foreground"
        >
          <p className="flex items-center gap-2">
            <WifiOff className="h-4 w-4 shrink-0 text-reward-text" aria-hidden="true" />
            <span>You are offline. Changes and live updates will resume when you reconnect.</span>
          </p>
          <button
            type="button"
            onClick={() => {
              void assignments.refetch();
              void courses.refetch();
              void materials.refetch();
              void drives.refetch();
            }}
            className="inline-flex min-h-11 items-center rounded-full border border-border bg-card px-4 text-sm font-semibold text-foreground hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Retry
          </button>
        </div>
      )}

      <div className="pt-1">
        <Outlet context={ctx} />
      </div>
    </div>
  );
}
