import { useMemo } from 'react';
import { AlertTriangle, FileCheck2 } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, SectionCard } from '@/components/shared';
import { AssignmentRow } from '@/features/campus/AssignmentRow';
import { getCompletedResults } from '@/features/campus/campusHelpers';
import { useCollegeContext } from './MyCollegeLayout';

export default function MyCollegeResultsPage() {
  const { assignments } = useCollegeContext();
  const completed = useMemo(() => getCompletedResults(assignments.data), [assignments.data]);

  return (
    <SectionCard
      title="Results & submissions"
      description="Open any submitted test to view your submission receipt and released score breakdown."
      tone="test"
      variant="open"
    >
      {assignments.isLoading ? (
        <div className="divide-y divide-border" aria-busy="true" aria-label="Loading results">
          {[1, 2, 3].map((i) => (
            <div key={i} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-2">
                <Skeleton className="h-5 w-56 max-w-full rounded" />
                <Skeleton className="h-4 w-44 max-w-full rounded" />
              </div>
              <Skeleton className="h-11 w-28 rounded-full" />
            </div>
          ))}
        </div>
      ) : assignments.isError ? (
        <div className="flex flex-col items-start gap-3 border-y border-border py-5 text-sm sm:flex-row sm:items-center sm:justify-between">
          <p className="flex items-center gap-2 text-foreground">
            <AlertTriangle className="h-4 w-4 shrink-0 text-reward-text" aria-hidden="true" />
            {assignments.error?.message || 'Could not load your results.'}
          </p>
          <button
            type="button"
            onClick={() => void assignments.refetch()}
            className="inline-flex min-h-11 items-center rounded-full border border-border bg-card px-5 text-sm font-semibold text-foreground hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Try again
          </button>
        </div>
      ) : completed.length === 0 ? (
        <EmptyState
          icon={<FileCheck2 className="h-5 w-5" aria-hidden="true" />}
          title="No submitted tests yet"
          description="Completed tests appear here with submission receipts and results once your faculty releases them."
          actionLabel="Go to Tests"
          actionTo="/college/tests"
        />
      ) : (
        <ul className="divide-y divide-border">
          {completed.map((a) => (
            <AssignmentRow key={a.id} a={a} />
          ))}
        </ul>
      )}
    </SectionCard>
  );
}
