import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/api/client';
import type { Permission } from '@/api/types';
import { EmptyState, ErrorNote, PageHeader } from '@/components/common';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useOrg } from '@/context/CampusContext';
import { AccommodationsTab } from '@/components/ops/AccommodationsTab';
import { AdmitCardsTab } from '@/components/ops/AdmitCardsTab';
import { AttendanceTab } from '@/components/ops/AttendanceTab';
import { CalendarTab } from '@/components/ops/CalendarTab';
import { CentreReportsTab } from '@/components/ops/CentreReportsTab';
import { CentresLabsTab } from '@/components/ops/CentresLabsTab';
import { ConflictsBulkTab } from '@/components/ops/ConflictsBulkTab';
import { InterruptionsReopenTab } from '@/components/ops/InterruptionsReopenTab';
import { OpsSkeleton } from '@/components/ops/OpsPrimitives';
import { SeatingInvigilatorsTab } from '@/components/ops/SeatingInvigilatorsTab';
import type { ExamCentre, ExamRoom, ExamSession, OpsOptions } from '@/components/ops/types';

type TabKey =
  | 'calendar'
  | 'conflicts'
  | 'centres'
  | 'seating'
  | 'attendance'
  | 'admit-cards'
  | 'interruptions'
  | 'accommodations'
  | 'reports';

export default function Operations() {
  const { orgId } = useParams();
  const { membership, can } = useOrg(orgId);
  const [tab, setTab] = useState<TabKey>('calendar');

  const hasPerm = (p: string) => Boolean(membership?.permissions.includes(p as Permission));
  const canRead =
    can('assessments.create') || can('assessments.invigilate') || can('reports.view') || hasPerm('audit.view');
  const canWrite = can('assessments.create') || can('assessments.invigilate');
  const canManageInfra = can('org.manage') || can('batches.manage') || can('assessments.create');
  const canManageAccommodations = can('assessments.create');

  const optionsQuery = useQuery({
    queryKey: ['ops-options', orgId],
    queryFn: () => api<OpsOptions>(`/orgs/${orgId}/ops/options`),
    enabled: Boolean(orgId) && canRead,
  });

  const centresQuery = useQuery({
    queryKey: ['ops-centres', orgId],
    queryFn: () => api<ExamCentre[]>(`/orgs/${orgId}/ops/centres`),
    enabled: Boolean(orgId) && canRead,
  });

  const roomsQuery = useQuery({
    queryKey: ['ops-rooms', orgId],
    queryFn: () => api<ExamRoom[]>(`/orgs/${orgId}/ops/rooms`),
    enabled: Boolean(orgId) && canRead,
  });

  const calendarQuery = useQuery({
    queryKey: ['ops-calendar', orgId, '', '', '', ''],
    queryFn: () => api<ExamSession[]>(`/orgs/${orgId}/ops/calendar`),
    enabled: Boolean(orgId) && canRead,
  });

  if (!orgId) {
    return <EmptyState title="Select a college">Open a college workspace to run exam operations.</EmptyState>;
  }

  if (!canRead) {
    return (
      <div className="min-w-0">
        <PageHeader
          title="Exam Operations"
          description="Timetable scheduling, centres, seating, attendance, admit cards, interruptions, and accommodations."
        />
        <EmptyState title="Access restricted">
          You need assessment, invigilation, reporting, or audit permissions to view exam operations.
        </EmptyState>
      </div>
    );
  }

  const loading = optionsQuery.isLoading || centresQuery.isLoading || roomsQuery.isLoading;
  const loadError = optionsQuery.error || centresQuery.error || roomsQuery.error;

  return (
    <div className="min-w-0 space-y-6">
      <PageHeader
        title="Exam Operations"
        description="Coordinate exam schedules, clash checks, physical centres and computer labs, workstation mapping, seating allocation, check-in attendance, admit cards, interruptions, and time accommodations."
        docsSection="quick-vs-full"
      />

      {loading ? (
        <OpsSkeleton />
      ) : loadError ? (
        <ErrorNote
          error={loadError}
          onRetry={() => {
            void optionsQuery.refetch();
            void centresQuery.refetch();
            void roomsQuery.refetch();
            void calendarQuery.refetch();
          }}
        />
      ) : (
        <Tabs value={tab} onValueChange={(v) => setTab(v as TabKey)} className="min-w-0 space-y-4">
          <div className="-mx-1 overflow-x-auto px-1 pb-1 print:hidden">
            <TabsList className="inline-flex h-auto min-h-11 w-max flex-nowrap justify-start gap-1 p-1">
              <TabsTrigger value="calendar" className="min-h-10 whitespace-nowrap px-3">Calendar</TabsTrigger>
              <TabsTrigger value="conflicts" className="min-h-10 whitespace-nowrap px-3">Conflicts &amp; Bulk</TabsTrigger>
              <TabsTrigger value="centres" className="min-h-10 whitespace-nowrap px-3">Centres &amp; Labs</TabsTrigger>
              <TabsTrigger value="seating" className="min-h-10 whitespace-nowrap px-3">Seating</TabsTrigger>
              <TabsTrigger value="attendance" className="min-h-10 whitespace-nowrap px-3">Attendance</TabsTrigger>
              <TabsTrigger value="admit-cards" className="min-h-10 whitespace-nowrap px-3">Admit Cards</TabsTrigger>
              <TabsTrigger value="interruptions" className="min-h-10 whitespace-nowrap px-3">Interruptions</TabsTrigger>
              <TabsTrigger value="accommodations" className="min-h-10 whitespace-nowrap px-3">Accommodations</TabsTrigger>
              <TabsTrigger value="reports" className="min-h-10 whitespace-nowrap px-3">Reports</TabsTrigger>
            </TabsList>
          </div>

          <TabsContent value="calendar" className="min-w-0">
            <CalendarTab
              orgId={orgId}
              options={optionsQuery.data!}
              rooms={roomsQuery.data ?? []}
              canWrite={canWrite}
            />
          </TabsContent>

          <TabsContent value="conflicts" className="min-w-0">
            <ConflictsBulkTab
              orgId={orgId}
              options={optionsQuery.data!}
              rooms={roomsQuery.data ?? []}
              canWrite={canWrite}
            />
          </TabsContent>

          <TabsContent value="centres" className="min-w-0">
            <CentresLabsTab
              orgId={orgId}
              options={optionsQuery.data!}
              centres={centresQuery.data ?? []}
              rooms={roomsQuery.data ?? []}
              canManageInfra={canManageInfra}
            />
          </TabsContent>

          <TabsContent value="seating" className="min-w-0">
            <SeatingInvigilatorsTab
              orgId={orgId}
              options={optionsQuery.data!}
              sessions={calendarQuery.data ?? []}
              canWrite={canWrite}
              canManageInfra={canManageInfra}
            />
          </TabsContent>

          <TabsContent value="attendance" className="min-w-0">
            <AttendanceTab orgId={orgId} options={optionsQuery.data!} canWrite={canWrite} />
          </TabsContent>

          <TabsContent value="admit-cards" className="min-w-0">
            <AdmitCardsTab orgId={orgId} options={optionsQuery.data!} canWrite={canWrite} />
          </TabsContent>

          <TabsContent value="interruptions" className="min-w-0">
            <InterruptionsReopenTab
              orgId={orgId}
              options={optionsQuery.data!}
              sessions={calendarQuery.data ?? []}
              canWrite={canWrite}
            />
          </TabsContent>

          <TabsContent value="accommodations" className="min-w-0">
            <AccommodationsTab orgId={orgId} options={optionsQuery.data!} canManage={canManageAccommodations} />
          </TabsContent>

          <TabsContent value="reports" className="min-w-0">
            <CentreReportsTab orgId={orgId} />
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}
