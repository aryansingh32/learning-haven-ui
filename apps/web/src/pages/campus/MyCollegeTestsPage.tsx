import { useRef, useState, type KeyboardEvent } from 'react';
import { AlertTriangle, CalendarClock, CheckCircle2, ClipboardCheck } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, SectionCard } from '@/components/shared';
import type { AssignmentBucket } from '@/features/campus/assignmentStatus';
import { AssignmentRow } from '@/features/campus/AssignmentRow';
import { useCollegeContext } from './MyCollegeLayout';

const TABS: Array<{ key: AssignmentBucket; label: string }> = [
  { key: 'todo', label: 'To do' },
  { key: 'upcoming', label: 'Upcoming' },
  { key: 'past', label: 'Past' },
];

const EMPTY_COPY: Record<AssignmentBucket, { title: string; description: string; icon: typeof ClipboardCheck }> = {
  todo: {
    title: 'No tests to take right now',
    description: "You're all caught up. New tests from your faculty will appear here.",
    icon: CheckCircle2,
  },
  upcoming: {
    title: 'Nothing scheduled yet',
    description: 'Upcoming tests with a future start time will be listed here.',
    icon: CalendarClock,
  },
  past: {
    title: 'No past tests yet',
    description: 'Tests you finish or miss will appear here with your results.',
    icon: ClipboardCheck,
  },
};

export default function MyCollegeTestsPage() {
  const { assignments, grouped } = useCollegeContext();
  const [tab, setTab] = useState<AssignmentBucket>('todo');
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const onTabKeyDown = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      const nextIndex = (index + 1) % TABS.length;
      setTab(TABS[nextIndex].key);
      tabRefs.current[nextIndex]?.focus();
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      const nextIndex = (index - 1 + TABS.length) % TABS.length;
      setTab(TABS[nextIndex].key);
      tabRefs.current[nextIndex]?.focus();
    }
  };

  const rows = grouped[tab];
  const empty = EMPTY_COPY[tab];
  const EmptyIcon = empty.icon;

  return (
    <SectionCard
      title="Tests & assignments"
      description="Assigned exams run inside Forge Campus with your college's timing and proctoring rules."
      tone="test"
      variant="open"
    >
      <div
        role="tablist"
        aria-label="Test status"
        className="flex items-center gap-1 border-b border-border overflow-x-auto hide-scrollbar"
      >
        {TABS.map((t, index) => {
          const active = tab === t.key;
          return (
            <button
              key={t.key}
              ref={(el) => { tabRefs.current[index] = el; }}
              id={`college-tests-tab-${t.key}`}
              role="tab"
              type="button"
              aria-selected={active}
              aria-controls={`college-tests-panel-${t.key}`}
              tabIndex={active ? 0 : -1}
              onClick={() => setTab(t.key)}
              onKeyDown={(e) => onTabKeyDown(e, index)}
              className={cn(
                'inline-flex min-h-11 shrink-0 items-center gap-2 border-b-2 px-4 text-sm font-semibold whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-t-lg',
                active
                  ? 'border-primary text-foreground'
                  : 'border-transparent text-muted-foreground hover:text-foreground',
              )}
            >
              <span>{t.label}</span>
              <span className="text-[13px] text-muted-foreground tabular-nums">
                {grouped[t.key].length}
              </span>
            </button>
          );
        })}
      </div>

      <div
        id={`college-tests-panel-${tab}`}
        role="tabpanel"
        aria-labelledby={`college-tests-tab-${tab}`}
        className="pt-2"
      >
        {assignments.isLoading ? (
          <div className="divide-y divide-border" aria-busy="true" aria-label="Loading tests">
            {[1, 2, 3].map((i) => (
              <div key={i} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-2">
                  <Skeleton className="h-5 w-60 max-w-full rounded" />
                  <Skeleton className="h-4 w-48 max-w-full rounded" />
                </div>
                <Skeleton className="h-11 w-28 rounded-full" />
              </div>
            ))}
          </div>
        ) : assignments.isError ? (
          <div className="flex flex-col items-start gap-3 border-y border-border py-5 text-sm sm:flex-row sm:items-center sm:justify-between">
            <p className="flex items-center gap-2 text-foreground">
              <AlertTriangle className="h-4 w-4 shrink-0 text-reward-text" aria-hidden="true" />
              {assignments.error?.message || 'Could not load your tests.'}
            </p>
            <button
              type="button"
              onClick={() => void assignments.refetch()}
              className="inline-flex min-h-11 items-center rounded-full border border-border bg-card px-5 text-sm font-semibold text-foreground hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Try again
            </button>
          </div>
        ) : rows.length === 0 ? (
          <EmptyState
            icon={<EmptyIcon className="h-5 w-5" aria-hidden="true" />}
            title={empty.title}
            description={empty.description}
          />
        ) : (
          <ul className="divide-y divide-border">
            {rows.map((a, idx) => (
              <AssignmentRow key={a.id} a={a} primaryAction={tab === 'todo' && idx === 0} />
            ))}
          </ul>
        )}
      </div>
    </SectionCard>
  );
}
