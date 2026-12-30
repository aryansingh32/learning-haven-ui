import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/api/client';
import type { Permission } from '@/api/types';
import { EmptyState, ErrorNote, PageHeader } from '@/components/common';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useOrg } from '@/context/CampusContext';
import { BulkGradesTab } from '@/components/evaluation/BulkGradesTab';
import { CodeComplexityTab } from '@/components/evaluation/CodeComplexityTab';
import { AssignmentPicker, EvaluationSkeleton } from '@/components/evaluation/EvalPrimitives';
import { ModerationAdjustmentsTab } from '@/components/evaluation/ModerationAdjustmentsTab';
import { MultiEvaluatorTab } from '@/components/evaluation/MultiEvaluatorTab';
import { PeerAssessmentTab } from '@/components/evaluation/PeerAssessmentTab';
import { PendingQueueTab } from '@/components/evaluation/PendingQueueTab';
import { PolicyLockTab } from '@/components/evaluation/PolicyLockTab';
import { RubricsTab } from '@/components/evaluation/RubricsTab';
import { ScorecardsTab } from '@/components/evaluation/ScorecardsTab';
import type { EvalOptions } from '@/components/evaluation/types';

type TabKey =
  | 'queue'
  | 'policy'
  | 'rubrics'
  | 'multi-eval'
  | 'moderation'
  | 'bulk-csv'
  | 'peer'
  | 'scorecards'
  | 'complexity';

export default function Evaluation() {
  const { orgId } = useParams();
  const { membership, can } = useOrg(orgId);
  const [tab, setTab] = useState<TabKey>('queue');
  const [assignmentId, setAssignmentId] = useState('');

  const hasPerm = (p: string) => Boolean(membership?.permissions.includes(p as Permission));
  const canRead =
    can('assessments.grade') || can('assessments.create') || can('reports.view') || hasPerm('audit.view');
  const canScore = can('assessments.grade') || can('assessments.create') || can('org.manage');
  const canManagePolicy = can('assessments.create') || can('org.manage');
  const canLockGrades =
    can('org.manage') ||
    membership?.role === 'exam_controller' ||
    membership?.role === 'owner' ||
    membership?.role === 'admin';

  const optionsQuery = useQuery({
    queryKey: ['eval-options', orgId],
    queryFn: () => api<EvalOptions>(`/orgs/${orgId}/evaluation/options`),
    enabled: Boolean(orgId) && canRead,
  });

  useEffect(() => {
    if (!assignmentId && optionsQuery.data?.assignments.length) {
      setAssignmentId(optionsQuery.data.assignments[0].id);
    }
  }, [assignmentId, optionsQuery.data?.assignments]);

  if (!orgId) {
    return <EmptyState title="Select a college">Open a college workspace to manage evaluation workflows.</EmptyState>;
  }

  if (!canRead) {
    return (
      <div className="min-w-0">
        <PageHeader
          title="Evaluation &amp; Grading"
          description="Rubrics, blind multi-evaluator passes, variance reconciliation, moderation, grade lock, peer reviews, and scorecards."
        />
        <EmptyState title="Access restricted">
          You need grading, assessment authoring, reporting, or audit permissions to view the evaluation console.
        </EmptyState>
      </div>
    );
  }

  const options = optionsQuery.data;
  const needsAssignmentBar = ['policy', 'multi-eval', 'moderation', 'bulk-csv', 'peer'].includes(tab);

  return (
    <div className="min-w-0 space-y-6">
      <PageHeader
        title="Evaluation &amp; Grading"
        description="Coordinate SLA queues, enforce blind anonymous marking policies, create rubrics, run double-evaluator reconciliation, apply audited moderations, lock grades, and inspect complexity."
        docsSection="lifecycle"
      />

      {optionsQuery.isLoading ? (
        <EvaluationSkeleton />
      ) : optionsQuery.error ? (
        <ErrorNote error={optionsQuery.error} onRetry={() => void optionsQuery.refetch()} />
      ) : (
        <Tabs value={tab} onValueChange={(v) => setTab(v as TabKey)} className="min-w-0 space-y-4">
          <div className="-mx-1 overflow-x-auto px-1 pb-1">
            <TabsList className="inline-flex h-auto min-h-11 w-max flex-nowrap justify-start gap-1 p-1">
              <TabsTrigger value="queue" className="min-h-10 whitespace-nowrap px-3">SLA Queue</TabsTrigger>
              <TabsTrigger value="policy" className="min-h-10 whitespace-nowrap px-3">Policy &amp; Lock</TabsTrigger>
              <TabsTrigger value="rubrics" className="min-h-10 whitespace-nowrap px-3">Rubrics</TabsTrigger>
              <TabsTrigger value="multi-eval" className="min-h-10 whitespace-nowrap px-3">Multi-Evaluator</TabsTrigger>
              <TabsTrigger value="moderation" className="min-h-10 whitespace-nowrap px-3">Moderation</TabsTrigger>
              <TabsTrigger value="bulk-csv" className="min-h-10 whitespace-nowrap px-3">Bulk CSV</TabsTrigger>
              <TabsTrigger value="peer" className="min-h-10 whitespace-nowrap px-3">Peer Review</TabsTrigger>
              <TabsTrigger value="scorecards" className="min-h-10 whitespace-nowrap px-3">Scorecards</TabsTrigger>
              <TabsTrigger value="complexity" className="min-h-10 whitespace-nowrap px-3">Code Complexity</TabsTrigger>
            </TabsList>
          </div>

          {needsAssignmentBar && options && (
            <div className="rounded-lg border bg-card p-3">
              <AssignmentPicker
                id="eval-global-assignment"
                assignments={options.assignments}
                value={assignmentId}
                onChange={setAssignmentId}
              />
            </div>
          )}

          <TabsContent value="queue" className="mt-0">
            <PendingQueueTab orgId={orgId} assignments={options?.assignments ?? []} />
          </TabsContent>

          <TabsContent value="policy" className="mt-0">
            <PolicyLockTab
              orgId={orgId}
              assignmentId={assignmentId}
              rubrics={options?.rubrics ?? []}
              canEditPolicy={canManagePolicy}
              canLockGrades={canLockGrades}
            />
          </TabsContent>

          <TabsContent value="rubrics" className="mt-0">
            <RubricsTab orgId={orgId} canWrite={canScore} />
          </TabsContent>

          <TabsContent value="multi-eval" className="mt-0">
            <MultiEvaluatorTab
              orgId={orgId}
              assignmentId={assignmentId}
              evaluators={options?.evaluators ?? []}
              canAssign={canManagePolicy}
              canScore={canScore}
            />
          </TabsContent>

          <TabsContent value="moderation" className="mt-0">
            <ModerationAdjustmentsTab
              orgId={orgId}
              assignmentId={assignmentId}
              canModerate={canManagePolicy}
              canAdjust={canScore}
            />
          </TabsContent>

          <TabsContent value="bulk-csv" className="mt-0">
            <BulkGradesTab orgId={orgId} assignmentId={assignmentId} canWrite={canScore} />
          </TabsContent>

          <TabsContent value="peer" className="mt-0">
            <PeerAssessmentTab orgId={orgId} assignmentId={assignmentId} canWrite={canScore} />
          </TabsContent>

          <TabsContent value="scorecards" className="mt-0">
            <ScorecardsTab
              orgId={orgId}
              assignments={options?.assignments ?? []}
              rubrics={options?.rubrics ?? []}
              students={options?.students ?? []}
              canWrite={canScore}
            />
          </TabsContent>

          <TabsContent value="complexity" className="mt-0">
            <CodeComplexityTab orgId={orgId} />
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}
