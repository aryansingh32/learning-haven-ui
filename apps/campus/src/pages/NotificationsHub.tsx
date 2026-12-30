import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Bell, MailWarning } from 'lucide-react';
import { api } from '@/api/client';
import { EmptyState, ErrorNote, PageHeader } from '@/components/common';
import { AnnouncementsTab } from '@/components/notifications/AnnouncementsTab';
import { BroadcastTab } from '@/components/notifications/BroadcastTab';
import { HistoryTab } from '@/components/notifications/HistoryTab';
import { InboxTab } from '@/components/notifications/InboxTab';
import { PreferencesTab } from '@/components/notifications/PreferencesTab';
import { notifBase, type NotificationsConfig } from '@/components/notifications/types';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useOrg } from '@/context/CampusContext';

type NotifTabKey = 'inbox' | 'announcements' | 'broadcast' | 'history' | 'preferences';

function HubSkeleton() {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading notifications hub">
      <div className="h-14 animate-pulse rounded-lg border bg-muted/40" />
      <div className="h-64 animate-pulse rounded-lg border bg-muted/40" />
    </div>
  );
}

export default function NotificationsHub() {
  const { orgId } = useParams();
  const { can } = useOrg(orgId);
  const [tab, setTab] = useState<NotifTabKey>('inbox');

  const canManage = can('org.manage') || can('members.manage') || can('assessments.create');

  const configQuery = useQuery({
    queryKey: ['notif-config', orgId],
    queryFn: () => api<NotificationsConfig>(`${notifBase(orgId!)}/config`),
    enabled: Boolean(orgId),
  });

  if (!orgId) {
    return <EmptyState title="Select a college">Open a college workspace to manage notifications.</EmptyState>;
  }

  const activeTab: NotifTabKey =
    !canManage && (tab === 'broadcast' || tab === 'history') ? 'inbox' : tab;
  const emailConfigured = configQuery.data?.emailConfigured ?? false;

  return (
    <div className="min-w-0 space-y-5">
      <PageHeader
        title="Notifications & Announcements"
        description="Deliver college-wide announcements, schedule batch broadcasts with automatic retry logs, check your inbox, and configure per-channel delivery preferences."
        docsSection="integrations-compliance"
        actions={
          configQuery.data ? (
            <Badge variant={emailConfigured ? 'success' : 'warning'} className="gap-1.5 py-1">
              {emailConfigured ? <Bell className="h-3.5 w-3.5" aria-hidden /> : <MailWarning className="h-3.5 w-3.5" aria-hidden />}
              {emailConfigured ? 'Resend email configured' : 'In-app only (Resend unset)'}
            </Badge>
          ) : undefined
        }
      />

      {configQuery.isLoading ? (
        <HubSkeleton />
      ) : configQuery.error ? (
        <ErrorNote error={configQuery.error} onRetry={() => void configQuery.refetch()} />
      ) : (
        <>
          {!emailConfigured && (
            <div
              role="note"
              className="flex items-start gap-2.5 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm"
            >
              <MailWarning className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden />
              <p>
                <strong>In-app only mode:</strong> <code>RESEND_API_KEY</code> is not configured on this server.
                In-app notifications deliver normally; outbound email jobs are honestly marked{' '}
                <code>skipped_unconfigured</code> until Resend is enabled.
              </p>
            </div>
          )}

          <Tabs value={activeTab} onValueChange={(v) => setTab(v as NotifTabKey)} className="min-w-0 space-y-4">
            <div className="-mx-1 overflow-x-auto px-1 pb-1">
              <TabsList className="inline-flex h-auto min-h-11 w-max flex-nowrap justify-start gap-1 p-1">
                <TabsTrigger value="inbox" className="min-h-10 px-3">Inbox</TabsTrigger>
                <TabsTrigger value="announcements" className="min-h-10 px-3">Announcements</TabsTrigger>
                {canManage && (
                  <TabsTrigger value="broadcast" className="min-h-10 px-3">Send / Schedule Broadcast</TabsTrigger>
                )}
                {canManage && (
                  <TabsTrigger value="history" className="min-h-10 px-3">Delivery History &amp; Retries</TabsTrigger>
                )}
                <TabsTrigger value="preferences" className="min-h-10 px-3">Preferences</TabsTrigger>
              </TabsList>
            </div>

            <TabsContent value="inbox" className="min-w-0">
              <InboxTab orgId={orgId} />
            </TabsContent>

            <TabsContent value="announcements" className="min-w-0">
              <AnnouncementsTab orgId={orgId} canManage={canManage} emailConfigured={emailConfigured} />
            </TabsContent>

            {canManage && (
              <TabsContent value="broadcast" className="min-w-0">
                <BroadcastTab orgId={orgId} emailConfigured={emailConfigured} />
              </TabsContent>
            )}

            {canManage && (
              <TabsContent value="history" className="min-w-0">
                <HistoryTab orgId={orgId} />
              </TabsContent>
            )}

            <TabsContent value="preferences" className="min-w-0">
              <PreferencesTab orgId={orgId} />
            </TabsContent>
          </Tabs>
        </>
      )}
    </div>
  );
}
