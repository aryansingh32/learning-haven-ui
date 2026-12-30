import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { EmptyState, PageHeader } from '@/components/common';
import { ApiKeysTab } from '@/components/integrations/ApiKeysTab';
import { OpenApiTab } from '@/components/integrations/OpenApiTab';
import { PlanTab } from '@/components/integrations/PlanTab';
import { QueuesTab } from '@/components/integrations/QueuesTab';
import { SpreadsheetsTab } from '@/components/integrations/SpreadsheetsTab';
import { WebhooksTab } from '@/components/integrations/WebhooksTab';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useOrg } from '@/context/CampusContext';

type IntegrationsTabKey = 'keys' | 'webhooks' | 'xlsx' | 'queues' | 'openapi' | 'plan';

export default function Integrations() {
  const { orgId } = useParams();
  const { can } = useOrg(orgId);
  const [tab, setTab] = useState<IntegrationsTabKey>('keys');

  const canManage = can('org.manage');
  const canRead = canManage || can('audit.view') || can('assessments.create') || can('reports.view');

  if (!orgId) {
    return <EmptyState title="Select a college">Open a college workspace to manage integrations.</EmptyState>;
  }

  if (!canRead) {
    return (
      <div className="min-w-0">
        <PageHeader
          title="Integrations &amp; Developer Hub"
          description="Scoped API keys, signed outbound webhooks, .xlsx tools, queue health, OpenAPI 3.1 docs, and plan entitlements."
        />
        <EmptyState title="Access restricted">
          You need organization management, audit, or reporting permissions to open Integrations.
        </EmptyState>
      </div>
    );
  }

  return (
    <div className="min-w-0 space-y-5">
      <PageHeader
        title="Integrations &amp; Developer Hub"
        description="Generate scoped ERP/SIS API keys, configure HMAC-SHA256 outbound webhooks, validate .xlsx/CSV uploads, monitor background queues, and browse live OpenAPI 3.1 specs."
        docsSection="integrations-compliance"
      />

      <Tabs value={tab} onValueChange={(v) => setTab(v as IntegrationsTabKey)} className="min-w-0 space-y-4">
        <div className="-mx-1 overflow-x-auto px-1 pb-1">
          <TabsList className="inline-flex h-auto min-h-11 w-max flex-nowrap justify-start gap-1 p-1">
            <TabsTrigger value="keys" className="min-h-10 px-3">API Keys</TabsTrigger>
            <TabsTrigger value="webhooks" className="min-h-10 px-3">Webhooks</TabsTrigger>
            <TabsTrigger value="xlsx" className="min-h-10 px-3">.xlsx / CSV Tools</TabsTrigger>
            <TabsTrigger value="queues" className="min-h-10 px-3">Queue Monitor</TabsTrigger>
            <TabsTrigger value="openapi" className="min-h-10 px-3">OpenAPI 3.1</TabsTrigger>
            <TabsTrigger value="plan" className="min-h-10 px-3">Plan Tier</TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="keys" className="min-w-0">
          <ApiKeysTab orgId={orgId} canManage={canManage} />
        </TabsContent>

        <TabsContent value="webhooks" className="min-w-0">
          <WebhooksTab orgId={orgId} canManage={canManage} />
        </TabsContent>

        <TabsContent value="xlsx" className="min-w-0">
          <SpreadsheetsTab orgId={orgId} />
        </TabsContent>

        <TabsContent value="queues" className="min-w-0">
          <QueuesTab orgId={orgId} />
        </TabsContent>

        <TabsContent value="openapi" className="min-w-0">
          <OpenApiTab orgId={orgId} />
        </TabsContent>

        <TabsContent value="plan" className="min-w-0">
          <PlanTab orgId={orgId} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
