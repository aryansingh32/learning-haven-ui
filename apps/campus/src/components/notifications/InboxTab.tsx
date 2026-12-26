import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { ArrowUpRight, Check, CheckCheck, Inbox, Mail } from 'lucide-react';
import { toast } from 'sonner';
import { api, post } from '@/api/client';
import { EmptyState, ErrorNote, formatDateTime } from '@/components/common';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { isSafeInternalPath, notifBase, type InboxResponse } from './types';

function InboxSkeleton() {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading inbox">
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-24 animate-pulse rounded-lg border bg-muted/40" />
      ))}
    </div>
  );
}

export function InboxTab({ orgId }: { orgId: string }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [unreadOnly, setUnreadOnly] = useState(false);

  const inboxQuery = useQuery({
    queryKey: ['notif-inbox', orgId, unreadOnly],
    queryFn: () => api<InboxResponse>(`${notifBase(orgId)}/my/inbox?unread=${unreadOnly ? '1' : '0'}&limit=50`),
  });

  const markOne = useMutation({
    mutationFn: (id: string) => post(`${notifBase(orgId)}/my/inbox/${id}/read`, {}),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['notif-inbox', orgId] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Could not mark notification read.'),
  });

  const markAll = useMutation({
    mutationFn: () => post<{ marked: number }>(`${notifBase(orgId)}/my/inbox/read-all`, {}),
    onSuccess: (res) => {
      toast.success(res.marked > 0 ? `Marked ${res.marked} notification${res.marked === 1 ? '' : 's'} read.` : 'Inbox already caught up.');
      void qc.invalidateQueries({ queryKey: ['notif-inbox', orgId] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Could not mark all read.'),
  });

  const unread = inboxQuery.data?.unread ?? 0;
  const items = inboxQuery.data?.items ?? [];

  return (
    <div className="min-w-0 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card p-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 text-sm font-medium">
            <Inbox className="h-4 w-4 text-muted-foreground" aria-hidden />
            <span>In-app Inbox</span>
            <Badge variant={unread > 0 ? 'default' : 'secondary'}>{unread} unread</Badge>
          </div>
          <div className="flex items-center gap-2">
            <Switch
              id="notif-inbox-unread-only"
              checked={unreadOnly}
              onCheckedChange={setUnreadOnly}
              aria-label="Show unread notifications only"
            />
            <Label htmlFor="notif-inbox-unread-only" className="cursor-pointer text-sm font-normal">
              Unread only
            </Label>
          </div>
        </div>

        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          disabled={unread === 0 || markAll.isPending}
          onClick={() => markAll.mutate()}
        >
          <CheckCheck className="mr-1.5 h-4 w-4" aria-hidden />
          Mark all read
        </Button>
      </div>

      {inboxQuery.isLoading ? (
        <InboxSkeleton />
      ) : inboxQuery.error ? (
        <ErrorNote error={inboxQuery.error} onRetry={() => void inboxQuery.refetch()} />
      ) : items.length === 0 ? (
        <EmptyState title={unreadOnly ? 'No unread notifications' : 'Your inbox is empty'}>
          {unreadOnly
            ? 'Switch off "Unread only" to view earlier college notifications.'
            : 'Announcements, exam reminders, schedule updates, and result alerts will appear here.'}
        </EmptyState>
      ) : (
        <div className="space-y-2.5">
          {items.map((item) => {
            const isUnread = !item.readAt;
            return (
              <Card
                key={item.id}
                className={isUnread ? 'border-primary/40 bg-primary/[0.03]' : undefined}
              >
                <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold">{item.title}</p>
                      {isUnread && <Badge variant="default">Unread</Badge>}
                      <Badge variant="outline" className="capitalize">
                        {item.kind.replace(/_/g, ' ')}
                      </Badge>
                      {item.emailedAt && (
                        <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                          <Mail className="h-3 w-3" aria-hidden />
                          Emailed
                        </span>
                      )}
                    </div>
                    {item.body && <p className="whitespace-pre-line text-sm text-muted-foreground">{item.body}</p>}
                    <p className="text-xs text-muted-foreground">{formatDateTime(item.createdAt)}</p>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    {isSafeInternalPath(item.link) && (
                      <Button
                        type="button"
                        variant="outline"
                        className="min-h-11"
                        onClick={() => navigate(item.link!)}
                      >
                        Open
                        <ArrowUpRight className="ml-1 h-4 w-4" aria-hidden />
                      </Button>
                    )}
                    {isUnread && (
                      <Button
                        type="button"
                        variant="ghost"
                        className="min-h-11"
                        disabled={markOne.isPending}
                        onClick={() => markOne.mutate(item.id)}
                        aria-label={`Mark "${item.title}" as read`}
                      >
                        <Check className="mr-1 h-4 w-4" aria-hidden />
                        Mark read
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
