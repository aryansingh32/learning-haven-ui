import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/api/client';
import { EmptyState, ErrorNote, PageHeader } from '@/components/common';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useOrg } from '@/context/CampusContext';
import { AccreditationExportTab, CentrePerformanceTab, FacultyActivityTab } from '@/components/analyticsHub/ActivityCentreExportTabs';
import { AnalyticsSkeleton } from '@/components/analyticsHub/AnalyticsPrimitives';
import { CiaTotalsTab, CoPoAttainmentTab } from '@/components/analyticsHub/OutcomesCiaTabs';
import { InstitutionCompareTab, InstitutionOverviewTab } from '@/components/analyticsHub/OverviewCompareTabs';
import { QuestionPsychometricsTab } from '@/components/analyticsHub/PsychometricsTab';
import { WeakStudentsRemedialTab } from '@/components/analyticsHub/RemedialTab';
import type { AnalyticsOptions } from '@/components/analyticsHub/types';

type TabKey =
  | 'overview'
  | 'compare'
  | 'copo'
  | 'cia'
  | 'psychometrics'
  | 'remedial'
  | 'faculty'
  | 'centres'
  | 'accreditation';

export default function AnalyticsHub() {
  const { orgId } = useParams();
  const { can } = useOrg(orgId);
  const [tab, setTab] = useState<TabKey>('overview');

  const canRead = can('reports.view');
  const canEdit = can('assessments.create') || can('assessments.grade') || can('org.manage');
  const canExport = can('reports.export');

  const options = useQuery({
    queryKey: ['analytics-v2-options', orgId],
    queryFn: () => api<AnalyticsOptions>(`/orgs/${orgId}/analytics-v2/options`),
    enabled: Boolean(orgId) && canRead,
  });

  if (!orgId) {
    return <EmptyState title="Select a college">Open a college workspace to explore analytics, psychometrics, and outcome attainment.</EmptyState>;
  }

  if (!canRead) {
    return (
      <div className="min-w-0">
        <PageHeader
          title="Analytics Hub"
          description="Institutional KPIs, CO/PO attainment, CIA totals, KR-20 psychometrics, remedial plans, and accreditation exports."
        />
        <EmptyState title="Access restricted">
          You need reporting permission (<code>reports.view</code>) to view the Analytics Hub.
        </EmptyState>
      </div>
    );
  }

  return (
    <div className="min-w-0 space-y-6">
      <PageHeader
        title="Analytics Hub"
        description="Explore institutional KPIs, department and semester comparisons, CO/PO attainment, CIA weighted totals, KR-20 psychometrics over snapshots, remedial plans, and accreditation exports."
        docsSection="quick-vs-full"
      />

      {options.isLoading ? (
        <AnalyticsSkeleton />
      ) : options.error ? (
        <ErrorNote error={options.error} onRetry={() => void options.refetch()} />
      ) : (
        <Tabs value={tab} onValueChange={(v) => setTab(v as TabKey)} className="min-w-0 space-y-4">
          <div className="-mx-1 overflow-x-auto px-1 pb-1">
            <TabsList className="inline-flex h-auto min-h-11 w-max flex-nowrap justify-start gap-1 p-1">
              <TabsTrigger value="overview" className="min-h-10 whitespace-nowrap px-3">Overview</TabsTrigger>
              <TabsTrigger value="compare" className="min-h-10 whitespace-nowrap px-3">Compare</TabsTrigger>
              <TabsTrigger value="copo" className="min-h-10 whitespace-nowrap px-3">CO/PO Attainment</TabsTrigger>
              <TabsTrigger value="cia" className="min-h-10 whitespace-nowrap px-3">CIA Totals</TabsTrigger>
              <TabsTrigger value="psychometrics" className="min-h-10 whitespace-nowrap px-3">Psychometrics</TabsTrigger>
              <TabsTrigger value="remedial" className="min-h-10 whitespace-nowrap px-3">Weak &amp; Remedial</TabsTrigger>
              <TabsTrigger value="faculty" className="min-h-10 whitespace-nowrap px-3">Faculty</TabsTrigger>
              <TabsTrigger value="centres" className="min-h-10 whitespace-nowrap px-3">Centres</TabsTrigger>
              <TabsTrigger value="accreditation" className="min-h-10 whitespace-nowrap px-3">Accreditation</TabsTrigger>
            </TabsList>
          </div>

          <TabsContent value="overview" className="min-w-0">
            <InstitutionOverviewTab orgId={orgId} />
          </TabsContent>

          <TabsContent value="compare" className="min-w-0">
            <InstitutionCompareTab orgId={orgId} />
          </TabsContent>

          <TabsContent value="copo" className="min-w-0">
            <CoPoAttainmentTab orgId={orgId} options={options.data!} canEdit={can('assessments.create') || can('org.manage')} />
          </TabsContent>

          <TabsContent value="cia" className="min-w-0">
            <CiaTotalsTab orgId={orgId} options={options.data!} canEdit={canEdit} />
          </TabsContent>

          <TabsContent value="psychometrics" className="min-w-0">
            <QuestionPsychometricsTab orgId={orgId} options={options.data!} />
          </TabsContent>

          <TabsContent value="remedial" className="min-w-0">
            <WeakStudentsRemedialTab orgId={orgId} options={options.data!} />
          </TabsContent>

          <TabsContent value="faculty" className="min-w-0">
            <FacultyActivityTab orgId={orgId} />
          </TabsContent>

          <TabsContent value="centres" className="min-w-0">
            <CentrePerformanceTab orgId={orgId} />
          </TabsContent>

          <TabsContent value="accreditation" className="min-w-0">
            <AccreditationExportTab orgId={orgId} canExport={canExport} />
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}
