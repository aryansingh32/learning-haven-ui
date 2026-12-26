import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/api/client';
import { ColumnChart } from '@/components/charts';
import { EmptyState, ErrorNote, Stat } from '@/components/common';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { AnalyticsSkeleton, fmtPct } from './AnalyticsPrimitives';
import type { CompareResponse, InstitutionOverview } from './types';

export function InstitutionOverviewTab({ orgId }: { orgId: string }) {
  const overview = useQuery({
    queryKey: ['analytics-v2-overview', orgId],
    queryFn: () => api<InstitutionOverview>(`/orgs/${orgId}/analytics-v2/institution/overview`),
  });

  if (overview.isLoading) return <AnalyticsSkeleton />;
  if (overview.error) return <ErrorNote error={overview.error} onRetry={() => void overview.refetch()} />;
  const data = overview.data;
  if (!data) return <EmptyState title="No institutional data yet" />;

  const { kpis, monthlyTrend } = data;

  return (
    <div className="min-w-0 space-y-6">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Active Students" value={<span className="tabular-nums">{kpis.students}</span>} hint={`${kpis.departments} active departments`} />
        <Stat label="Average Score" value={<span className="tabular-nums">{fmtPct(kpis.averageScorePercent)}</span>} hint={`${kpis.completedAttempts} completed attempts`} />
        <Stat label="Pass Rate" value={<span className="tabular-nums">{fmtPct(kpis.passRatePercent)}</span>} hint={`${kpis.activeBacklogs} active backlogs`} />
        <Stat label="Attendance Rate" value={<span className="tabular-nums">{fmtPct(kpis.attendanceRatePercent)}</span>} hint={`${kpis.publishedExams} published exams`} />
        <Stat label="Faculty & Staff" value={<span className="tabular-nums">{kpis.faculty}</span>} />
        <Stat
          label="Open Incidents"
          value={<span className="tabular-nums">{kpis.openIncidents}</span>}
          hint={`${kpis.recentIncidents30d} logged in 30 days`}
          tone={kpis.openIncidents > 0 ? 'warning' : undefined}
        />
        <Stat label="Active Remedial Plans" value={<span className="tabular-nums">{kpis.activeRemedialPlans}</span>} />
        <Stat label="Published Exams" value={<span className="tabular-nums">{kpis.publishedExams}</span>} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Monthly Average Score Trend (12 Months)</CardTitle>
          <CardDescription>Aggregated from completed exam attempts across the institution.</CardDescription>
        </CardHeader>
        <CardContent>
          {monthlyTrend.length === 0 ? (
            <EmptyState title="No completed attempts in the past 12 months">
              Once students complete published exams, monthly score trends will appear here.
            </EmptyState>
          ) : (
            <ColumnChart
              title="Average score % by month"
              valueLabel="Average %"
              unit="%"
              max={100}
              data={monthlyTrend.map((m) => ({
                label: m.month,
                value: m.averagePercent,
                detail: `${m.attempts} attempt${m.attempts === 1 ? '' : 's'}`,
              }))}
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export function InstitutionCompareTab({ orgId }: { orgId: string }) {
  const [groupBy, setGroupBy] = useState<'department' | 'branch' | 'semester' | 'academic_year'>('department');

  const compare = useQuery({
    queryKey: ['analytics-v2-compare', orgId, groupBy],
    queryFn: () => api<CompareResponse>(`/orgs/${orgId}/analytics-v2/institution/compare?groupBy=${groupBy}`),
  });

  const groupLabel: Record<typeof groupBy, string> = {
    department: 'Department',
    branch: 'Branch / Program',
    semester: 'Semester',
    academic_year: 'Academic Year',
  };

  return (
    <div className="min-w-0 space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="w-full space-y-1.5 sm:w-64">
          <label htmlFor="compare-groupby" className="text-sm font-medium">Compare By</label>
          <Select value={groupBy} onValueChange={(v) => setGroupBy(v as typeof groupBy)}>
            <SelectTrigger id="compare-groupby" className="min-h-11">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="department">Department</SelectItem>
              <SelectItem value="branch">Branch / Program</SelectItem>
              <SelectItem value="semester">Semester</SelectItem>
              <SelectItem value="academic_year">Academic Year</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {compare.isLoading ? (
        <AnalyticsSkeleton />
      ) : compare.error ? (
        <ErrorNote error={compare.error} onRetry={() => void compare.refetch()} />
      ) : !compare.data || compare.data.rows.length === 0 ? (
        <EmptyState title={`No ${groupLabel[groupBy].toLowerCase()} records found`}>
          Add academic structure entries and publish exams to compare performance.
        </EmptyState>
      ) : (
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Average Score Comparison by {groupLabel[groupBy]}</CardTitle>
            </CardHeader>
            <CardContent>
              <ColumnChart
                title={`Average % by ${groupLabel[groupBy]}`}
                valueLabel="Average %"
                unit="%"
                max={100}
                data={compare.data.rows.map((r) => ({
                  label: r.code || r.label,
                  value: r.averagePercent,
                  detail: `${r.attempts} attempts · pass ${fmtPct(r.passRatePercent)}`,
                }))}
              />
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{groupLabel[groupBy]}</TableHead>
                      <TableHead className="text-right">Exams</TableHead>
                      <TableHead className="text-right">Students Tested</TableHead>
                      <TableHead className="text-right">Attempts</TableHead>
                      <TableHead className="text-right">Avg %</TableHead>
                      <TableHead className="text-right">Pass Rate</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {compare.data.rows.map((r) => (
                      <TableRow key={r.id}>
                        <TableCell className="font-medium">
                          {r.label}
                          {r.code && <span className="ml-2 text-xs text-muted-foreground">{r.code}</span>}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">{r.exams}</TableCell>
                        <TableCell className="text-right tabular-nums">{r.studentsTested}</TableCell>
                        <TableCell className="text-right tabular-nums">{r.attempts}</TableCell>
                        <TableCell className="text-right tabular-nums">{fmtPct(r.averagePercent)}</TableCell>
                        <TableCell className="text-right tabular-nums">{fmtPct(r.passRatePercent)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
