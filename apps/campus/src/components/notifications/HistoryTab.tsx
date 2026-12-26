import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Play, RefreshCw, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';
import { api, post } from '@/api/client';
import { EmptyState, ErrorNote, formatDateTime, Stat } from '@/components/common';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  EVENT_KINDS,
  EVENT_KIND_LABEL,
  JOB_STATUSES,
  JOB_STATUS_META,
  NOTIFICATION_CHANNELS,
  notifBase,
  type DispatchResult,
  type HistoryResponse,
  type NotificationJobStatus,
} from './types';

function HistorySkeleton() {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading delivery history">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-20 animate-pulse rounded-lg border bg-muted/40" />
        ))}
      </div>
      <div className="h-64 animate-pulse rounded-lg border bg-muted/40" />
    </div>
  );
}

const PAGE_SIZE = 25;

export function HistoryTab({ orgId }: { orgId: string }) {
  const qc = useQueryClient();
  const [statusFilter, setStatusFilter] = useState('');
  const [channelFilter, setChannelFilter] = useState('');
  const [eventFilter, setEventFilter] = useState('');
  const [offset, setOffset] = useState(0);

  const params = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String(offset) });
  if (statusFilter) params.set('status', statusFilter);
  if (channelFilter) params.set('channel', channelFilter);
  if (eventFilter) params.set('eventKind', eventFilter);

  const historyQuery = useQuery({
    queryKey: ['notif-history', orgId, statusFilter, channelFilter, eventFilter, offset],
    queryFn: () => api<HistoryResponse>(`${notifBase(orgId)}/history?${params.toString()}`),
  });

  const retryMutation = useMutation({
    mutationFn: (jobId: string) => post(`${notifBase(orgId)}/jobs/${jobId}/retry`, {}),
    onSuccess: () => {
      toast.success('Job re-queued for dispatch.');
      void qc.invalidateQueries({ queryKey: ['notif-history', orgId] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Could not retry job.'),
  });

  const dispatchMutation = useMutation({
    mutationFn: () => post<DispatchResult>(`${notifBase(orgId)}/dispatch-due`, { limit: 100 }),
    onSuccess: (res) => {
      toast.success(
        `Dispatched ${res.claimed}: ${res.inAppSent} in-app, ${res.emailSent} email, ${res.skippedUnconfigured} skipped (unset), ${res.retried} retried, ${res.failed} failed.`
      );
      void qc.invalidateQueries({ queryKey: ['notif-history', orgId] });
      void qc.invalidateQueries({ queryKey: ['notif-inbox', orgId] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Dispatch failed.'),
  });

  if (historyQuery.isLoading) return <HistorySkeleton />;
  if (historyQuery.error) return <ErrorNote error={historyQuery.error} onRetry={() => void historyQuery.refetch()} />;

  const data = historyQuery.data;
  const counts = data?.countsByStatus;
  const items = data?.items ?? [];
  const total = data?.total ?? 0;

  return (
    <div className="min-w-0 space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Sent" value={counts?.sent ?? 0} />
        <Stat label="Queued / Scheduled" value={(counts?.queued ?? 0) + (counts?.scheduled ?? 0)} />
        <Stat label="Failed" value={counts?.failed ?? 0} tone={(counts?.failed ?? 0) > 0 ? 'warning' : undefined} />
        <Stat
          label="Skipped (Unset)"
          value={counts?.skipped_unconfigured ?? 0}
          tone={(counts?.skipped_unconfigured ?? 0) > 0 ? 'warning' : undefined}
        />
      </div>

      <div className="flex flex-wrap items-end justify-between gap-3 rounded-lg border bg-card p-3">
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-[140px] space-y-1">
            <Label htmlFor="hist-status">Status</Label>
            <select
              id="hist-status"
              className="min-h-11 w-full rounded-md border bg-background px-3 text-sm"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setOffset(0);
              }}
            >
              <option value="">All statuses</option>
              {JOB_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {JOB_STATUS_META[s].label}
                </option>
              ))}
            </select>
          </div>
          <div className="min-w-[120px] space-y-1">
            <Label htmlFor="hist-channel">Channel</Label>
            <select
              id="hist-channel"
              className="min-h-11 w-full rounded-md border bg-background px-3 text-sm"
              value={channelFilter}
              onChange={(e) => {
                setChannelFilter(e.target.value);
                setOffset(0);
              }}
            >
              <option value="">All channels</option>
              {NOTIFICATION_CHANNELS.map((c) => (
                <option key={c} value={c}>
                  {c === 'in_app' ? 'In-app' : 'Email'}
                </option>
              ))}
            </select>
          </div>
          <div className="min-w-[160px] space-y-1">
            <Label htmlFor="hist-event">Category</Label>
            <select
              id="hist-event"
              className="min-h-11 w-full rounded-md border bg-background px-3 text-sm"
              value={eventFilter}
              onChange={(e) => {
                setEventFilter(e.target.value);
                setOffset(0);
              }}
            >
              <option value="">All categories</option>
              {EVENT_KINDS.map((k) => (
                <option key={k} value={k}>
                  {EVENT_KIND_LABEL[k]}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            onClick={() => void historyQuery.refetch()}
            disabled={historyQuery.isFetching}
            aria-label="Refresh delivery history"
          >
            <RefreshCw className={`mr-1.5 h-4 w-4 ${historyQuery.isFetching ? 'animate-spin' : ''}`} aria-hidden />
            Refresh
          </Button>
          <Button
            type="button"
            className="min-h-11"
            disabled={dispatchMutation.isPending}
            onClick={() => dispatchMutation.mutate()}
          >
            <Play className="mr-1.5 h-4 w-4" aria-hidden />
            Dispatch due
          </Button>
        </div>
      </div>

      {items.length === 0 ? (
        <EmptyState title="No notification jobs found">
          Jobs created by announcements, broadcasts, exam reminders, and lifecycle events appear here.
        </EmptyState>
      ) : (
        <div className="overflow-hidden rounded-lg border bg-card">
          <Table className="min-w-[780px]">
            <TableHeader>
              <TableRow>
                <TableHead>Subject</TableHead>
                <TableHead>Recipient</TableHead>
                <TableHead>Channel</TableHead>
                <TableHead>Category</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Attempts</TableHead>
                <TableHead>Updated</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((job) => {
                const meta = JOB_STATUS_META[job.status as NotificationJobStatus] ?? {
                  label: job.status,
                  variant: 'outline' as const,
                };
                const canRetry = job.status === 'failed' || job.status === 'skipped_unconfigured';
                return (
                  <TableRow key={job.id}>
                    <TableCell className="max-w-[220px]">
                      <p className="truncate font-medium">{job.subject}</p>
                      {job.lastError && (
                        <p className="mt-0.5 line-clamp-2 text-xs text-destructive" title={job.lastError}>
                          {job.lastError}
                        </p>
                      )}
                    </TableCell>
                    <TableCell className="max-w-[180px]">
                      <p className="truncate text-sm">{job.recipientName ?? job.recipientEmail ?? '—'}</p>
                      {job.recipientName && job.recipientEmail && (
                        <p className="truncate text-xs text-muted-foreground">{job.recipientEmail}</p>
                      )}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline">{job.channel === 'in_app' ? 'In-app' : 'Email'}</Badge>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {EVENT_KIND_LABEL[job.eventKind] ?? job.eventKind}
                    </TableCell>
                    <TableCell>
                      <Badge variant={meta.variant}>{meta.label}</Badge>
                    </TableCell>
                    <TableCell className="tabular text-xs">
                      {job.attempts}/{job.maxAttempts}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                      {job.sentAt ? formatDateTime(job.sentAt) : formatDateTime(job.scheduledFor)}
                    </TableCell>
                    <TableCell className="text-right">
                      {canRetry ? (
                        <Button
                          type="button"
                          variant="outline"
                          className="min-h-11"
                          disabled={retryMutation.isPending}
                          onClick={() => retryMutation.mutate(job.id)}
                          aria-label={`Retry job "${job.subject}"`}
                        >
                          <RotateCcw className="mr-1 h-3.5 w-3.5" aria-hidden />
                          Retry
                        </Button>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-3 text-xs text-muted-foreground">
            <span>
              Showing {total === 0 ? 0 : offset + 1}–{Math.min(offset + items.length, total)} of {total}
            </span>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                disabled={offset === 0}
                onClick={() => setOffset((o) => Math.max(0, o - PAGE_SIZE))}
              >
                Previous
              </Button>
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                disabled={offset + items.length >= total}
                onClick={() => setOffset((o) => o + PAGE_SIZE)}
              >
                Next
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
