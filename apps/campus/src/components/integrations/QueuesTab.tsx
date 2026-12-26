import { useQuery } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import { api } from '@/api/client';
import { EmptyState, ErrorNote, formatDateTime } from '@/components/common';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import type { QueueHealthResponse } from './types';

export function QueuesTab({ orgId }: { orgId: string }) {
  const query = useQuery({
    queryKey: ['integrations-queues', orgId],
    queryFn: () => api<QueueHealthResponse>(`/orgs/${orgId}/integrations/queues/health`),
    refetchInterval: 30_000,
  });

  if (query.isLoading) {
    return (
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-busy="true" aria-label="Loading queue health">
        {[1, 2, 3, 4].map((n) => (
          <div key={n} className="h-32 animate-pulse rounded-lg bg-muted" />
        ))}
      </div>
    );
  }
  if (query.error) return <ErrorNote error={query.error} onRetry={() => void query.refetch()} />;

  const data = query.data!;

  return (
    <div className="min-w-0 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold">Live Background Queue Health</h2>
          <p className="text-xs text-muted-foreground">Snapshot captured {formatDateTime(data.capturedAt)}</p>
        </div>
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          disabled={query.isFetching}
          onClick={() => void query.refetch()}
        >
          <RefreshCw className={`mr-1.5 h-4 w-4 ${query.isFetching ? 'animate-spin' : ''}`} aria-hidden /> Refresh
        </Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {data.queues.map((q) => (
          <Card key={q.id}>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium">{q.label}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Queued</span>
                <span className="font-semibold tabular">{q.queued}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Running / Retrying</span>
                <span className="font-semibold tabular">{q.running} / {q.retrying}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Completed</span>
                <span className="font-semibold tabular text-success">{q.completed}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Failed</span>
                <Badge variant={q.failed > 0 ? 'destructive' : 'secondary'} className="tabular">
                  {q.failed}
                </Badge>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="space-y-2">
        <h3 className="text-sm font-semibold">Recent Failed / Retrying Jobs</h3>
        {data.recentFailures.length === 0 ? (
          <EmptyState title="All queues healthy">No failed or retrying background jobs for this college.</EmptyState>
        ) : (
          <div className="overflow-x-auto rounded-lg border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Queue</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Attempts</TableHead>
                  <TableHead>Error</TableHead>
                  <TableHead>Updated</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.recentFailures.map((f) => (
                  <TableRow key={`${f.queue}-${f.id}`}>
                    <TableCell className="font-mono text-xs">{f.queue}</TableCell>
                    <TableCell>
                      <Badge variant={f.status === 'failed' ? 'destructive' : 'warning'}>{f.status}</Badge>
                    </TableCell>
                    <TableCell className="tabular text-xs">{f.attempts}</TableCell>
                    <TableCell className="max-w-md truncate text-xs text-destructive">{f.error}</TableCell>
                    <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                      {formatDateTime(f.at)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </div>
    </div>
  );
}
