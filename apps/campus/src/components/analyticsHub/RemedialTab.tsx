import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarPlus } from 'lucide-react';
import { api, patch, post } from '@/api/client';
import { EmptyState, ErrorNote, formatDateTime } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { AnalyticsSkeleton, fmtPct, RemedialStatusBadge, RiskBadge } from './AnalyticsPrimitives';
import type { AnalyticsOptions, RemedialPlanRow, WeakStudentRow } from './types';

export function WeakStudentsRemedialTab({ orgId, options }: { orgId: string; options: AnalyticsOptions }) {
  const qc = useQueryClient();
  const [threshold, setThreshold] = useState('50');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [title, setTitle] = useState('');
  const [reason, setReason] = useState('');
  const [targetAssignmentId, setTargetAssignmentId] = useState('');

  const weak = useQuery({
    queryKey: ['analytics-v2-weak', orgId, threshold],
    queryFn: () => api<{ threshold: number; count: number; rows: WeakStudentRow[] }>(`/orgs/${orgId}/analytics-v2/weak-students?threshold=${threshold}`),
  });

  const plans = useQuery({
    queryKey: ['analytics-v2-remedial', orgId],
    queryFn: () => api<{ plans: RemedialPlanRow[] }>(`/orgs/${orgId}/analytics-v2/remedial-plans`),
  });

  const createPlan = useMutation({
    mutationFn: () =>
      post<RemedialPlanRow>(`/orgs/${orgId}/analytics-v2/remedial-plans`, {
        title: title.trim(),
        studentIds: selectedIds,
        reason: reason.trim() || `Below ${threshold}% threshold`,
        targetAssignmentId: targetAssignmentId || null,
        subjectId: options.subjects[0]?.id ?? null,
        status: 'scheduled',
      }),
    onSuccess: () => {
      setTitle('');
      setReason('');
      setSelectedIds([]);
      void qc.invalidateQueries({ queryKey: ['analytics-v2-remedial', orgId] });
    },
  });

  const updateStatus = useMutation({
    mutationFn: ({ id, status }: { id: string; status: RemedialPlanRow['status'] }) =>
      patch(`/orgs/${orgId}/analytics-v2/remedial-plans/${id}`, { status }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['analytics-v2-remedial', orgId] }),
  });

  const toggleStudent = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-40 space-y-1.5">
          <Label htmlFor="weak-threshold">Threshold %</Label>
          <Input
            id="weak-threshold"
            type="number"
            min={10}
            max={95}
            className="min-h-11 tabular-nums"
            value={threshold}
            onChange={(e) => setThreshold(e.target.value)}
          />
        </div>
      </div>

      {weak.isLoading ? (
        <AnalyticsSkeleton />
      ) : weak.error ? (
        <ErrorNote error={weak.error} onRetry={() => void weak.refetch()} />
      ) : !weak.data || weak.data.rows.length === 0 ? (
        <EmptyState title="No at-risk students below threshold">
          All evaluated students are currently meeting or exceeding {threshold}%.
        </EmptyState>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Weak &amp; At-Risk Students ({weak.data.count})</CardTitle>
            <CardDescription>Select students to schedule a targeted remedial roster and optional retest.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-12">Pick</TableHead>
                    <TableHead>Student</TableHead>
                    <TableHead>Department</TableHead>
                    <TableHead className="text-right">Avg %</TableHead>
                    <TableHead className="text-right">Missed</TableHead>
                    <TableHead className="text-right">Attendance</TableHead>
                    <TableHead>Risk</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {weak.data.rows.map((row) => (
                    <TableRow key={row.userId}>
                      <TableCell>
                        <Checkbox
                          aria-label={`Select ${row.name || row.rollNumber || row.userId}`}
                          checked={selectedIds.includes(row.userId)}
                          onCheckedChange={() => toggleStudent(row.userId)}
                        />
                      </TableCell>
                      <TableCell>
                        <p className="font-medium">{row.name || row.email || row.userId}</p>
                        <p className="text-xs text-muted-foreground tabular-nums">{row.rollNumber || 'No roll'}</p>
                      </TableCell>
                      <TableCell>{row.department || '—'}</TableCell>
                      <TableCell className="text-right font-medium tabular-nums">{fmtPct(row.averagePercent)}</TableCell>
                      <TableCell className="text-right tabular-nums">{row.missed}/{row.examsConsidered}</TableCell>
                      <TableCell className="text-right tabular-nums">{fmtPct(row.attendanceRate)}</TableCell>
                      <TableCell>
                        <div className="space-y-1">
                          <RiskBadge level={row.risk.level} />
                          <p className="text-[11px] text-muted-foreground">{row.risk.reasons.join('; ') || 'Below threshold'}</p>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            <div className="rounded-lg border bg-muted/20 p-4 space-y-3">
              <p className="text-sm font-medium">Create Remedial Plan ({selectedIds.length} selected)</p>
              {createPlan.error && <ErrorNote error={createPlan.error} />}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="space-y-1">
                  <Label htmlFor="rem-title">Plan Title</Label>
                  <Input id="rem-title" className="min-h-11" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="DSA Booster Session" />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="rem-reason">Reason</Label>
                  <Input id="rem-reason" className="min-h-11" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Weak in graph algorithms" />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="rem-target">Optional Retest</Label>
                  <Select value={targetAssignmentId} onValueChange={setTargetAssignmentId}>
                    <SelectTrigger id="rem-target" className="min-h-11"><SelectValue placeholder="None linked" /></SelectTrigger>
                    <SelectContent>
                      {options.assignments.map((a) => (
                        <SelectItem key={a.id} value={a.id}>{a.title}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <Button
                className="min-h-11"
                disabled={createPlan.isPending || !title.trim() || selectedIds.length === 0}
                onClick={() => createPlan.mutate()}
              >
                <CalendarPlus className="mr-1.5 h-4 w-4" /> Schedule Remedial Plan
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Remedial Plans</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {plans.isLoading ? (
            <div className="p-4"><AnalyticsSkeleton rows={3} /></div>
          ) : plans.error ? (
            <div className="p-4"><ErrorNote error={plans.error} onRetry={() => void plans.refetch()} /></div>
          ) : !plans.data || plans.data.plans.length === 0 ? (
            <p className="p-4 text-sm text-muted-foreground">No remedial plans scheduled yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Title</TableHead>
                    <TableHead>Subject</TableHead>
                    <TableHead className="text-right">Students</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Created</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {plans.data.plans.map((p) => (
                    <TableRow key={p.id}>
                      <TableCell>
                        <p className="font-medium">{p.title}</p>
                        {p.reason && <p className="text-xs text-muted-foreground">{p.reason}</p>}
                      </TableCell>
                      <TableCell>{p.subjectCode || '—'}</TableCell>
                      <TableCell className="text-right tabular-nums">{p.studentCount}</TableCell>
                      <TableCell><RemedialStatusBadge status={p.status} /></TableCell>
                      <TableCell className="text-xs text-muted-foreground">{formatDateTime(p.createdAt)}</TableCell>
                      <TableCell className="text-right">
                        {p.status !== 'completed' && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="min-h-11"
                            disabled={updateStatus.isPending}
                            onClick={() => updateStatus.mutate({ id: p.id, status: 'completed' })}
                          >
                            Mark Completed
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
