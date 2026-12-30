import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/api/client';
import type { Permission } from '@/api/types';
import { EmptyState, ErrorNote, PageHeader } from '@/components/common';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useOrg } from '@/context/CampusContext';
import { EmployerReportsTab } from '@/components/placementHub/EmployerReportsTab';
import { HistoryTab } from '@/components/placementHub/HistoryTab';
import { InterviewsTab } from '@/components/placementHub/InterviewsTab';
import { PlacementSkeleton } from '@/components/placementHub/PlacementPrimitives';
import { ReadinessTab } from '@/components/placementHub/ReadinessTab';
import { RoundsShortlistTab } from '@/components/placementHub/RoundsShortlistTab';
import { TemplatesTab } from '@/components/placementHub/TemplatesTab';
import type { PlacementOptions } from '@/components/placementHub/types';

type TabKey = 'templates' | 'rounds' | 'interviews' | 'history' | 'reports' | 'readiness';

export default function PlacementHub() {
  const { orgId } = useParams();
  const { membership, can } = useOrg(orgId);
  const [tab, setTab] = useState<TabKey>('templates');
  const [driveId, setDriveId] = useState('');

  const hasPerm = (p: string) => Boolean(membership?.permissions.includes(p as Permission));
  const canRead =
    can('placements.manage') ||
    can('reports.view') ||
    can('assessments.grade') ||
    can('assessments.create') ||
    hasPerm('audit.view') ||
    can('org.manage');
  const canManage = can('placements.manage');
  const canWriteTemplates = can('placements.manage') || can('assessments.create');
  const canGrade = can('placements.manage') || can('assessments.grade');
  const canExport = can('reports.export');
  const canComputeReadiness = can('placements.manage') || can('reports.view') || can('org.manage');

  const options = useQuery({
    queryKey: ['placement-v2-options', orgId],
    queryFn: () => api<PlacementOptions>(`/orgs/${orgId}/placement-v2/options`),
    enabled: Boolean(orgId) && canRead,
  });

  if (!orgId) {
    return <EmptyState title="Select a college">Open a college workspace to manage placement blueprints, rounds, interviews, and readiness.</EmptyState>;
  }

  if (!canRead) {
    return (
      <div className="min-w-0">
        <PageHeader
          title="Placement Hub"
          description="Original blueprint templates, drive rounds, cutoff shortlisting, interviews, history, employer reports, and measured readiness."
        />
        <EmptyState title="Access restricted">
          You need placement, reporting, assessment, grading, or audit permissions to open the Placement Hub.
        </EmptyState>
      </div>
    );
  }

  const effectiveDriveId = driveId || options.data?.drives[0]?.id || '';

  return (
    <div className="min-w-0 space-y-6">
      <PageHeader
        title="Placement Hub"
        description="Configure original aptitude blueprints (never official employer papers), automate multi-round cutoff shortlists, record interviews, generate employer reports, and track readiness."
        docsSection="quick-vs-full"
      />

      {options.isLoading ? (
        <PlacementSkeleton />
      ) : options.error ? (
        <ErrorNote error={options.error} onRetry={() => void options.refetch()} />
      ) : (
        <Tabs value={tab} onValueChange={(v) => setTab(v as TabKey)} className="min-w-0 space-y-4">
          <div className="-mx-1 overflow-x-auto px-1 pb-1">
            <TabsList className="inline-flex h-auto min-h-11 w-max flex-nowrap justify-start gap-1 p-1">
              <TabsTrigger value="templates" className="min-h-10 px-3">Original Blueprint Templates</TabsTrigger>
              <TabsTrigger value="rounds" className="min-h-10 px-3">Drive Rounds &amp; Cutoff Shortlisting</TabsTrigger>
              <TabsTrigger value="interviews" className="min-h-10 px-3">Interviews</TabsTrigger>
              <TabsTrigger value="history" className="min-h-10 px-3">Placement History</TabsTrigger>
              <TabsTrigger value="reports" className="min-h-10 px-3">Employer Reports</TabsTrigger>
              <TabsTrigger value="readiness" className="min-h-10 px-3">Readiness Profiles</TabsTrigger>
            </TabsList>
          </div>

          <TabsContent value="templates" className="min-w-0">
            <TemplatesTab orgId={orgId} canWrite={canWriteTemplates} />
          </TabsContent>

          <TabsContent value="rounds" className="min-w-0">
            <RoundsShortlistTab
              orgId={orgId}
              options={options.data!}
              driveId={effectiveDriveId}
              onDriveChange={setDriveId}
              canManage={canManage}
              canGrade={canGrade}
            />
          </TabsContent>

          <TabsContent value="interviews" className="min-w-0">
            <InterviewsTab
              orgId={orgId}
              options={options.data!}
              driveId={effectiveDriveId}
              onDriveChange={setDriveId}
              canManage={canManage}
            />
          </TabsContent>

          <TabsContent value="history" className="min-w-0">
            <HistoryTab orgId={orgId} options={options.data!} />
          </TabsContent>

          <TabsContent value="reports" className="min-w-0">
            <EmployerReportsTab
              orgId={orgId}
              options={options.data!}
              driveId={effectiveDriveId}
              onDriveChange={setDriveId}
              canExport={canExport}
            />
          </TabsContent>

          <TabsContent value="readiness" className="min-w-0">
            <ReadinessTab orgId={orgId} canCompute={canComputeReadiness} />
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}
