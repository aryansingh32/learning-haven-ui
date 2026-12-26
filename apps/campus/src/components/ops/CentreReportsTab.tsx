import { useQuery } from '@tanstack/react-query';
import { api } from '@/api/client';
import { EmptyState, ErrorNote } from '@/components/common';
import { Badge } from '@/components/ui/badge';
import { KpiCard, OpsSkeleton } from './OpsPrimitives';
import type { CentreReportRow } from './types';

export function CentreReportsTab({ orgId }: { orgId: string }) {
  const reportQuery = useQuery({
    queryKey: ['ops-centre-reports', orgId],
    queryFn: () => api<CentreReportRow[]>(`/orgs/${orgId}/ops/reports/centres`),
  });

  if (reportQuery.isLoading) return <OpsSkeleton />;
  if (reportQuery.error) return <ErrorNote error={reportQuery.error} onRetry={() => void reportQuery.refetch()} />;
  if (!reportQuery.data?.length) {
    return (
      <EmptyState title="No centre reports available">
        Add exam centres, rooms, and sessions to see attendance and incident summaries.
      </EmptyState>
    );
  }

  const totals = reportQuery.data.reduce(
    (acc, r) => ({
      capacity: acc.capacity + r.totalCapacity,
      sessions: acc.sessions + r.sessionCount,
      present: acc.present + r.presentCount,
      absent: acc.absent + r.absentCount,
      openIncidents: acc.openIncidents + r.openIncidentCount,
    }),
    { capacity: 0, sessions: 0, present: 0, absent: 0, openIncidents: 0 }
  );

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <KpiCard label="Total Capacity" value={totals.capacity} />
        <KpiCard label="Scheduled Sessions" value={totals.sessions} />
        <KpiCard label="Present / Checked In" value={totals.present} tone="success" />
        <KpiCard label="Open Incidents" value={totals.openIncidents} tone={totals.openIncidents > 0 ? 'danger' : 'default'} />
      </div>

      <div className="overflow-x-auto rounded-lg border bg-card">
        <table className="w-full min-w-[780px] text-sm">
          <thead className="border-b bg-muted/40 text-left text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-4 py-3">Centre</th>
              <th className="px-4 py-3 text-right">Rooms</th>
              <th className="px-4 py-3 text-right">Capacity</th>
              <th className="px-4 py-3 text-right">Sessions</th>
              <th className="px-4 py-3 text-right">Seated</th>
              <th className="px-4 py-3 text-right">Present</th>
              <th className="px-4 py-3 text-right">Absent</th>
              <th className="px-4 py-3 text-right">Late</th>
              <th className="px-4 py-3 text-right">Incidents (Open)</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {reportQuery.data.map((r) => (
              <tr key={r.centreId} className="hover:bg-muted/20">
                <td className="px-4 py-3">
                  <div className="font-medium">{r.centreName}</div>
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <span>{r.centreCode}</span>
                    <Badge variant={r.status === 'active' ? 'success' : 'secondary'}>{r.status}</Badge>
                  </div>
                </td>
                <td className="px-4 py-3 text-right tabular-nums">{r.roomCount}</td>
                <td className="px-4 py-3 text-right tabular-nums">{r.totalCapacity}</td>
                <td className="px-4 py-3 text-right tabular-nums">{r.sessionCount}</td>
                <td className="px-4 py-3 text-right tabular-nums">{r.seatedCount}</td>
                <td className="px-4 py-3 text-right tabular-nums text-success">{r.presentCount}</td>
                <td className="px-4 py-3 text-right tabular-nums text-destructive">{r.absentCount}</td>
                <td className="px-4 py-3 text-right tabular-nums">{r.lateCount}</td>
                <td className="px-4 py-3 text-right tabular-nums">
                  {r.incidentCount}{' '}
                  {r.openIncidentCount > 0 ? (
                    <span className="font-semibold text-destructive">({r.openIncidentCount} open)</span>
                  ) : (
                    <span className="text-muted-foreground">(0)</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
