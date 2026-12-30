import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ShieldAlert } from 'lucide-react';
import { api } from '@/api/client';
import type { Permission } from '@/api/types';
import { EmptyState, ErrorNote, PageHeader } from '@/components/common';
import { AllocationsTab } from '@/components/security/AllocationsTab';
import { IncidentsTab } from '@/components/security/IncidentsTab';
import { InvigilatorTab } from '@/components/security/InvigilatorTab';
import { PoliciesTab } from '@/components/security/PoliciesTab';
import { SimilarityTab } from '@/components/security/SimilarityTab';
import { INTEGRITY_DISCLAIMER, type AssignmentOption } from '@/components/security/types';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useOrg } from '@/context/CampusContext';

type SecurityTabKey = 'incidents' | 'invigilator' | 'allocations' | 'policies' | 'similarity';

function SecuritySkeleton() {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading security centre">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-24 animate-pulse rounded-lg border bg-muted/40" />
        ))}
      </div>
      <div className="h-64 animate-pulse rounded-lg border bg-muted/40" />
    </div>
  );
}

export default function SecurityCentre() {
  const { orgId } = useParams();
  const { membership, can } = useOrg(orgId);
  const [tab, setTab] = useState<SecurityTabKey>('incidents');
  const [selectedAssignmentId, setSelectedAssignmentId] = useState('');

  const hasPerm = (p: string) => Boolean(membership?.permissions.includes(p as Permission));
  const canRead =
    can('assessments.invigilate') ||
    can('reports.view') ||
    can('assessments.create') ||
    can('org.manage') ||
    hasPerm('audit.view');
  const canWrite = can('assessments.invigilate') || can('org.manage');
  const canManagePolicy = can('assessments.create') || can('assessments.invigilate') || can('org.manage');

  const assignmentsQuery = useQuery({
    queryKey: ['security-assignments', orgId],
    queryFn: () => api<AssignmentOption[]>(`/orgs/${orgId}/assignments`),
    enabled: Boolean(orgId) && canRead,
  });

  if (!orgId) {
    return <EmptyState title="Select a college">Open a college workspace to manage exam security.</EmptyState>;
  }

  if (!canRead) {
    return (
      <div className="min-w-0">
        <PageHeader
          title="Security & Integrity Centre"
          description="Unified incidents, appeals, invigilator actions, delivery modes, and internal similarity analysis."
        />
        <EmptyState title="Access restricted">
          You need invigilation, assessment, reporting, or audit permissions to view the Security Centre.
        </EmptyState>
      </div>
    );
  }

  const assignments = assignmentsQuery.data ?? [];
  const activeAssignmentId = selectedAssignmentId || assignments[0]?.id || '';

  return (
    <div className="min-w-0 space-y-5">
      <PageHeader
        title="Security & Integrity Centre"
        description="Review flagged telemetry and student appeals, coordinate live invigilator interventions, manage delivery and Safe Exam Browser policies, and run internal code or written similarity checks."
        docsSection="security"
      />

      <div
        role="note"
        className="flex items-start gap-2.5 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm"
      >
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden />
        <p>
          <strong>Fairness notice:</strong> {INTEGRITY_DISCLAIMER} Similarity scans compare internal submissions only
          (no external plagiarism corpus). Secure-client delivery modes reflect policy intent honestly until native
          extensions are installed.
        </p>
      </div>

      {assignmentsQuery.isLoading ? (
        <SecuritySkeleton />
      ) : assignmentsQuery.error ? (
        <ErrorNote error={assignmentsQuery.error} onRetry={() => void assignmentsQuery.refetch()} />
      ) : (
        <>
          <div className="flex flex-wrap items-end gap-3 rounded-lg border bg-card p-3">
            <div className="min-w-[220px] flex-1 space-y-1">
              <Label htmlFor="sec-assignment-picker">Assignment</Label>
              <select
                id="sec-assignment-picker"
                value={activeAssignmentId}
                onChange={(e) => setSelectedAssignmentId(e.target.value)}
                className="min-h-11 w-full rounded-md border bg-background px-3 text-sm"
              >
                {assignments.length === 0 && <option value="">No assignments yet</option>}
                {assignments.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.title}{a.batchName ? ` · ${a.batchName}` : ''} ({a.status})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <Tabs value={tab} onValueChange={(v) => setTab(v as SecurityTabKey)} className="min-w-0 space-y-4">
            <div className="-mx-1 overflow-x-auto px-1 pb-1">
              <TabsList className="inline-flex h-auto min-h-11 w-max flex-nowrap justify-start gap-1 p-1">
                <TabsTrigger value="incidents" className="min-h-10 px-3">Incidents &amp; Appeals</TabsTrigger>
                <TabsTrigger value="invigilator" className="min-h-10 px-3">Invigilator Actions &amp; Chat</TabsTrigger>
                <TabsTrigger value="allocations" className="min-h-10 px-3">Allocations</TabsTrigger>
                <TabsTrigger value="policies" className="min-h-10 px-3">Security Policies &amp; Modes</TabsTrigger>
                <TabsTrigger value="similarity" className="min-h-10 px-3">Code &amp; Written Similarity</TabsTrigger>
              </TabsList>
            </div>

            <TabsContent value="incidents" className="min-w-0">
              <IncidentsTab
                orgId={orgId}
                assignmentId={activeAssignmentId}
                assignments={assignments}
                canWrite={canWrite}
              />
            </TabsContent>

            <TabsContent value="invigilator" className="min-w-0">
              <InvigilatorTab orgId={orgId} assignmentId={activeAssignmentId} canWrite={canWrite} />
            </TabsContent>

            <TabsContent value="allocations" className="min-w-0">
              <AllocationsTab orgId={orgId} assignmentId={activeAssignmentId} canManage={canManagePolicy} />
            </TabsContent>

            <TabsContent value="policies" className="min-w-0">
              <PoliciesTab orgId={orgId} assignmentId={activeAssignmentId} canManage={canManagePolicy} />
            </TabsContent>

            <TabsContent value="similarity" className="min-w-0">
              <SimilarityTab orgId={orgId} assignmentId={activeAssignmentId} canWrite={canWrite} />
            </TabsContent>
          </Tabs>
        </>
      )}
    </div>
  );
}
