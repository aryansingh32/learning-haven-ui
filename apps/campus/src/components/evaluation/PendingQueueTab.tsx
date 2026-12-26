import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import { api } from '@/api/client';
import { EmptyState, ErrorNote, formatDateTime, Stat } from '@/components/common';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { AssignmentPicker, EvaluationSkeleton, SlaBadge } from './EvalPrimitives';
import type { EvalAssignmentOption, PendingQueueResponse } from './types';

export function PendingQueueTab({
  orgId,
  assignments,
}: {
  orgId: string;
  assignments: EvalAssignmentOption[];
}) {
  const [assignmentFilter, setAssignmentFilter] = useState('');

  const query = useQuery({
    queryKey: ['eval-pending-queue', orgId, assignmentFilter],
    queryFn: () =>
      api<PendingQueueResponse>(
        `/orgs/${orgId}/evaluation/pending-queue${assignmentFilter ? `?assignmentId=${assignmentFilter}` : ''}`
      ),
  });

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="text-base">Pending Evaluations SLA Queue</CardTitle>
            <CardDescription>
              Tracks evaluator passes, ungraded submissions, and pending peer reviews against each assignment SLA.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <AssignmentPicker
              id="sla-assignment-filter"
              assignments={assignments}
              value={assignmentFilter}
              onChange={setAssignmentFilter}
              includeAll
            />
            <Button
              type="button"
              variant="outline"
              className="min-h-11 gap-2"
              onClick={() => void query.refetch()}
              disabled={query.isFetching}
              aria-label="Refresh pending SLA queue"
            >
              <RefreshCw className={`h-4 w-4 ${query.isFetching ? 'animate-spin' : ''}`} aria-hidden="true" />
              Refresh
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {query.isLoading ? (
            <EvaluationSkeleton rows={4} />
          ) : query.error ? (
            <ErrorNote error={query.error} onRetry={() => void query.refetch()} />
          ) : !query.data || query.data.items.length === 0 ? (
            <EmptyState title="Queue is clear">
              No pending evaluator assignments, ungraded submissions, or outstanding peer reviews match this filter.
            </EmptyState>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <Stat label="Pending items" value={query.data.summary.total} />
                <Stat label="Overdue" value={query.data.summary.overdue} tone={query.data.summary.overdue > 0 ? 'warning' : undefined} />
                <Stat label="At risk" value={query.data.summary.atRisk} />
                <Stat label="On track" value={query.data.summary.onTrack} />
              </div>
              <div className="overflow-x-auto rounded-md border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>SLA</TableHead>
                      <TableHead>Assignment</TableHead>
                      <TableHead>Submission</TableHead>
                      <TableHead>Source</TableHead>
                      <TableHead>Assignee</TableHead>
                      <TableHead className="text-right">Age / SLA</TableHead>
                      <TableHead>Queued</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {query.data.items.map((item) => (
                      <TableRow key={item.id}>
                        <TableCell>
                          <SlaBadge status={item.slaStatus} />
                        </TableCell>
                        <TableCell className="font-medium">{item.assignmentTitle}</TableCell>
                        <TableCell>
                          <span className="font-mono text-xs">{item.studentLabel}</span>
                          {item.rollNumber && (
                            <span className="ml-2 text-xs text-muted-foreground">{item.rollNumber}</span>
                          )}
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline">
                            {item.source === 'evaluator_assignment'
                              ? `Pass ${item.passNumber ?? 1}`
                              : item.source === 'peer_review'
                                ? 'Peer review'
                                : 'Ungraded'}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground">
                          {item.assignee ?? 'Unassigned'}
                        </TableCell>
                        <TableCell className="text-right font-mono text-sm tabular-nums">
                          {item.ageHours.toFixed(1)}h / {item.slaHours}h
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                          {formatDateTime(item.createdAt)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
