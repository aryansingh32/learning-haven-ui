import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { EmptyState, PageHeader } from '@/components/common';
import { AccessibilityTab } from '@/components/compliance/AccessibilityTab';
import { ConsentsTab } from '@/components/compliance/ConsentsTab';
import { DataRequestsTab } from '@/components/compliance/DataRequestsTab';
import { EvidenceAccessTab } from '@/components/compliance/EvidenceAccessTab';
import { HistoriesTab } from '@/components/compliance/HistoriesTab';
import { PrivacyAuditTab } from '@/components/compliance/PrivacyAuditTab';
import { PrivacyIncidentsTab } from '@/components/compliance/PrivacyIncidentsTab';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useOrg } from '@/context/CampusContext';

type ComplianceTabKey = 'audit' | 'histories' | 'consents' | 'evidence' | 'requests' | 'a11y' | 'incidents';

export default function Compliance() {
  const { orgId } = useParams();
  const { can } = useOrg(orgId);
  const [tab, setTab] = useState<ComplianceTabKey>('audit');

  const canManage = can('org.manage') || can('audit.view');
  const canRead = canManage || can('reports.view') || can('assessments.invigilate') || can('assessments.create');

  if (!orgId) {
    return <EmptyState title="Select a college">Open a college workspace to manage compliance and governance.</EmptyState>;
  }

  if (!canRead) {
    return (
      <div className="min-w-0">
        <PageHeader
          title="Compliance &amp; DPDP Governance"
          description="Immutable audit histories, consent ledger, evidence access logs, data export/erasure workflows, accessibility exceptions, and privacy incident register."
        />
        <EmptyState title="Access restricted">
          You need audit, organization management, reporting, or invigilation permissions to view Compliance.
        </EmptyState>
      </div>
    );
  }

  return (
    <div className="min-w-0 space-y-5">
      <PageHeader
        title="Compliance &amp; DPDP Governance"
        description="Operate immutable attempt/result ledgers, student consent logs, evidence access trails, DPDP Act 2023 data export/erasure requests, accessibility exceptions, and incident registers."
        docsSection="integrations-compliance"
      />

      <Tabs value={tab} onValueChange={(v) => setTab(v as ComplianceTabKey)} className="min-w-0 space-y-4">
        <div className="-mx-1 overflow-x-auto px-1 pb-1">
          <TabsList className="inline-flex h-auto min-h-11 w-max flex-nowrap justify-start gap-1 p-1">
            <TabsTrigger value="audit" className="min-h-10 px-3">DPDP Audit</TabsTrigger>
            <TabsTrigger value="histories" className="min-h-10 px-3">Immutable Histories</TabsTrigger>
            <TabsTrigger value="consents" className="min-h-10 px-3">Consent Ledger</TabsTrigger>
            <TabsTrigger value="evidence" className="min-h-10 px-3">Evidence Access</TabsTrigger>
            <TabsTrigger value="requests" className="min-h-10 px-3">Data Requests</TabsTrigger>
            <TabsTrigger value="a11y" className="min-h-10 px-3">Accessibility Exceptions</TabsTrigger>
            <TabsTrigger value="incidents" className="min-h-10 px-3">Privacy Incidents</TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="audit" className="min-w-0">
          <PrivacyAuditTab orgId={orgId} />
        </TabsContent>

        <TabsContent value="histories" className="min-w-0">
          <HistoriesTab orgId={orgId} />
        </TabsContent>

        <TabsContent value="consents" className="min-w-0">
          <ConsentsTab orgId={orgId} />
        </TabsContent>

        <TabsContent value="evidence" className="min-w-0">
          <EvidenceAccessTab orgId={orgId} />
        </TabsContent>

        <TabsContent value="requests" className="min-w-0">
          <DataRequestsTab orgId={orgId} canManage={canManage} />
        </TabsContent>

        <TabsContent value="a11y" className="min-w-0">
          <AccessibilityTab orgId={orgId} canManage={canManage || can('assessments.create')} />
        </TabsContent>

        <TabsContent value="incidents" className="min-w-0">
          <PrivacyIncidentsTab orgId={orgId} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
