import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, BookOpen, CheckCircle2, Circle, ClipboardList, Database, SlidersHorizontal } from 'lucide-react';
import { api } from '@/api/client';
import type { Assignment, Batch, Department, Member, Org, TestSummary } from '@/api/types';
import { EmptyState, ErrorNote, formatDateTime, Loading, PageHeader, StatStrip } from '@/components/common';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useOrg } from '@/context/CampusContext';

export function assignmentState(a: Pick<Assignment, 'status' | 'opensAt' | 'closesAt'>, now = new Date()) {
  if (a.status === 'draft') return { label: 'Draft', variant: 'outline' as const };
  if (now < new Date(a.opensAt)) return { label: 'Scheduled', variant: 'secondary' as const };
  if (now >= new Date(a.closesAt)) return { label: 'Closed', variant: 'outline' as const };
  return { label: 'Open now', variant: 'default' as const };
}

export default function Overview() {
  const { orgId } = useParams();
  const { membership, can } = useOrg(orgId);
  const org = useQuery({ queryKey: ['org', orgId], queryFn: () => api<Org>(`/orgs/${orgId}`) });
  const batches = useQuery({ queryKey: ['batches', orgId], queryFn: () => api<Batch[]>(`/orgs/${orgId}/batches`), enabled: can('members.view') });
  const assignments = useQuery({
    queryKey: ['assignments', orgId],
    queryFn: () => api<Assignment[]>(`/orgs/${orgId}/assignments`),
    enabled: can('assessments.create'),
  });

  if (org.error && !org.data) return <ErrorNote error={org.error} onRetry={() => void org.refetch()} retrying={org.isFetching} />;
  if (org.isLoading || !org.data) return <Loading />;

  const now = new Date();
  const live = (assignments.data ?? []).filter((a) => a.status === 'published' && new Date(a.opensAt) <= now && now < new Date(a.closesAt));
  const upcoming = (assignments.data ?? []).filter((a) => a.status === 'published' && new Date(a.opensAt) > now);
  const recent = (assignments.data ?? []).slice(0, 6);

  const quickLinks = [
    can('content.create') && {
      to: '../question-bank',
      title: 'Question Bank',
      hint: 'Versioned items, approvals & passages',
      icon: Database,
    },
    can('assessments.create') && {
      to: '../exam-builder',
      title: 'Exam Builder',
      hint: 'Rules, pools, sections & eligibility',
      icon: SlidersHorizontal,
    },
    (can('assessments.create') || can('assessments.invigilate')) && {
      to: '../operations',
      title: 'Operations & Admit Cards',
      hint: 'Rooms, seating & attendance checks',
      icon: ClipboardList,
    },
    {
      to: '../guide',
      title: 'Platform Guide',
      hint: 'Roles matrix, workflows & demo notes',
      icon: BookOpen,
    },
  ].filter(Boolean) as Array<{ to: string; title: string; hint: string; icon: typeof Database }>;

  return (
    <>
      <PageHeader
        title={membership?.orgName ?? 'Overview'}
        description="Institutional command centre across batches, open exams, setup readiness, and recent evaluation activity."
        docsSection="lifecycle"
        actions={can('assessments.create') && <Button asChild className="min-h-10"><Link to="../assignments?new=1">New assignment</Link></Button>}
      />

      {can('members.manage') && <GettingStarted orgId={orgId!} org={org.data!} batches={batches.data} assignments={assignments.data} />}

      {batches.error && (
        <div className="mb-4"><ErrorNote error={batches.error} onRetry={() => void batches.refetch()} retrying={batches.isFetching} /></div>
      )}

      <StatStrip
        items={[
          {
            label: 'Active students',
            value: org.data?.activeStudents ?? 0,
            hint: org.data?.seatLimit ? `of ${org.data.seatLimit} seats` : 'Enrolled in active batches',
          },
          {
            label: 'Active batches',
            value: batches.data?.filter((b) => b.status === 'active').length ?? '—',
            hint: 'Student cohorts',
          },
          {
            label: 'Tests open now',
            value: assignments.data ? live.length : '—',
            hint: 'Currently within exam window',
          },
          {
            label: 'Scheduled',
            value: assignments.data ? upcoming.length : '—',
            hint: 'Upcoming releases',
          },
        ]}
      />

      {quickLinks.length > 0 && (
        <section className="mt-6" aria-label="Quick shortcuts">
          <div className="grid divide-y rounded-lg border bg-card sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:grid-cols-4">
            {quickLinks.map((q) => (
              <Link
                key={q.to}
                to={q.to}
                className="flex min-h-16 items-start gap-3 px-4 py-3.5 transition-colors hover:bg-accent/50"
              >
                <q.icon className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-foreground">{q.title}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">{q.hint}</p>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {can('assessments.create') && (
        <section className="mt-8">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold">Recent assignments</h2>
            <Link to="../assignments" className="inline-flex min-h-10 items-center text-sm font-medium text-primary hover:underline">All assignments</Link>
          </div>
          {assignments.error && !assignments.data ? (
            <ErrorNote error={assignments.error} onRetry={() => void assignments.refetch()} retrying={assignments.isFetching} />
          ) : assignments.isLoading ? <Loading /> : recent.length === 0 ? (
            <EmptyState title="No assignments yet"
              action={<Button asChild variant="outline"><Link to="../assignments?new=1">Assign a test to a batch</Link></Button>}>
              Create a test or pick one from the Forge library, then assign it to a batch.
            </EmptyState>
          ) : (
            <ul className="divide-y rounded-lg border bg-card">
              {recent.map((a) => {
                const state = assignmentState(a, now);
                const pct = a.assigned ? Math.round((a.submitted / a.assigned) * 100) : 0;
                return (
                  <li key={a.id}>
                    <Link to={`../assignments/${a.id}`} className="flex flex-col gap-2 px-4 py-3 hover:bg-accent/50 sm:flex-row sm:items-center sm:gap-4">
                      <div className="min-w-0 flex-1">
                        <p className="font-medium leading-snug sm:truncate">{a.title}</p>
                        <p className="text-xs text-muted-foreground">{a.batchName} · closes {formatDateTime(a.closesAt)}</p>
                      </div>
                      <div className="flex items-center justify-between gap-3 sm:justify-end sm:gap-4">
                        <Badge variant={state.variant}>{state.label}</Badge>
                        <p className="text-right text-sm tabular text-muted-foreground sm:w-28">{a.submitted}/{a.assigned} submitted</p>
                        <div className="hidden w-24 sm:block" aria-hidden>
                          <div className="h-1.5 rounded-full bg-muted"><div className="h-1.5 rounded-full bg-primary" style={{ width: `${pct}%` }} /></div>
                        </div>
                        <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}
    </>
  );
}

/** First steps for a new college; disappears once they are all done. */
function GettingStarted({ orgId, org, batches, assignments }: { orgId: string; org: Org; batches?: Batch[]; assignments?: Assignment[] }) {
  const departments = useQuery({ queryKey: ['departments', orgId], queryFn: () => api<Department[]>(`/orgs/${orgId}/departments`) });
  const tests = useQuery({ queryKey: ['tests', orgId], queryFn: () => api<TestSummary[]>(`/orgs/${orgId}/tests`) });
  const members = useQuery({ queryKey: ['members', orgId], queryFn: () => api<Member[]>(`/orgs/${orgId}/members`) });
  const setupError = departments.error ?? tests.error ?? members.error;
  if (setupError && (!departments.data || !tests.data || !members.data)) {
    return (
      <div className="mb-6">
        <ErrorNote
          error={setupError}
          retrying={departments.isFetching || tests.isFetching || members.isFetching}
          onRetry={() => {
            if (departments.error) void departments.refetch();
            if (tests.error) void tests.refetch();
            if (members.error) void members.refetch();
          }}
        />
      </div>
    );
  }
  if (!departments.data || !batches || !tests.data || !members.data || !assignments) return null;
  const steps = [
    { done: Boolean(org.logoUrl || org.brandColor), label: 'Add your logo and colour', to: '../settings' },
    { done: departments.data.length > 0, label: 'Add departments or branches', to: '../batches' },
    { done: batches.length > 0, label: 'Create batches (and sections)', to: '../batches' },
    { done: members.data.some((m) => m.role !== 'student' && m.role !== 'owner'), label: 'Invite faculty and staff', to: '../people' },
    { done: org.activeStudents > 0, label: 'Upload your student roster', to: '../people' },
    { done: tests.data.some((t) => t.source === 'college') || assignments.length > 0, label: 'Write a test or pick one from the Forge library', to: '../tests' },
    { done: assignments.length > 0, label: 'Assign a test to a batch', to: '../assignments?new=1' },
  ];
  const left = steps.filter((x) => !x.done).length;
  if (left === 0) return null;
  return (
    <section className="mb-6 rounded-lg border border-primary/30 bg-primary/5 p-5" aria-labelledby="start-title">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="start-title" className="font-semibold">Set up {org.name}</h2>
        <span className="text-sm text-muted-foreground">{steps.length - left} of {steps.length} done</span>
      </div>
      <ol className="mt-3 grid gap-2 sm:grid-cols-2">
        {steps.map((x) => (
          <li key={x.label}>
            <Link to={x.to} className={`flex items-center gap-2 rounded-md px-2 py-1.5 text-sm ${x.done ? 'text-muted-foreground line-through' : 'hover:bg-background'}`}>
              {x.done ? <CheckCircle2 className="h-4 w-4 text-success" aria-label="Done" /> : <Circle className="h-4 w-4 text-muted-foreground" aria-label="To do" />} {x.label}
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}
