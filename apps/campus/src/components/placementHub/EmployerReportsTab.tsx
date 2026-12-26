import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Download } from 'lucide-react';
import { api, download } from '@/api/client';
import { EmptyState, ErrorNote, Loading, Stat } from '@/components/common';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DriveSelector, formatScore } from './PlacementPrimitives';
import type { EmployerReport, PlacementOptions } from './types';

export function EmployerReportsTab({
  orgId,
  options,
  driveId,
  onDriveChange,
  canExport,
}: {
  orgId: string;
  options: PlacementOptions;
  driveId: string;
  onDriveChange: (id: string) => void;
  canExport: boolean;
}) {
  const report = useQuery({
    queryKey: ['placement-v2-employer-report', orgId, driveId],
    queryFn: () => api<EmployerReport>(`/orgs/${orgId}/placement-v2/drives/${driveId}/employer-report?format=json`),
    enabled: Boolean(driveId),
  });

  async function handleExport(format: 'csv' | 'xls') {
    try {
      await download(
        `/orgs/${orgId}/placement-v2/drives/${driveId}/employer-report?format=${format}`,
        `employer-report.${format}`
      );
      toast.success(`Employer report downloaded (${format.toUpperCase()}).`);
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  if (!driveId) {
    return (
      <EmptyState title="No placement drives yet">
        Create a placement drive first to preview and export employer reports.
      </EmptyState>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <DriveSelector drives={options.drives} value={driveId} onChange={onDriveChange} />
        {canExport && (
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" onClick={() => void handleExport('csv')}>
              <Download className="mr-2 h-4 w-4" /> Export CSV
            </Button>
            <Button variant="outline" onClick={() => void handleExport('xls')}>
              <Download className="mr-2 h-4 w-4" /> Export Excel (.xls)
            </Button>
          </div>
        )}
      </div>

      {report.isLoading ? (
        <Loading label="Building verified employer report…" />
      ) : report.error ? (
        <ErrorNote error={report.error} onRetry={() => void report.refetch()} />
      ) : report.data ? (
        <div className="space-y-4">
          <p className="rounded-md border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
            {report.data.notice}
          </p>

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Candidates" value={report.data.summary.candidates} />
            <Stat label="Shortlisted" value={report.data.summary.shortlisted} />
            <Stat label="Selected" value={report.data.summary.selected} />
            <Stat label="Rejected" value={report.data.summary.rejected} />
          </div>

          <div className="overflow-x-auto rounded-lg border bg-card">
            <table className="w-full text-sm">
              <thead className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Roll #</th>
                  <th className="px-4 py-2.5 font-medium">Candidate</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                  <th className="px-4 py-2.5 text-right font-medium">Readiness</th>
                  {report.data.rounds.map((r) => (
                    <th key={r.id} className="px-4 py-2.5 text-right font-medium">R{r.roundNumber}: {r.name}</th>
                  ))}
                  <th className="px-4 py-2.5 font-medium">Interview</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {report.data.candidates.length === 0 ? (
                  <tr>
                    <td colSpan={5 + report.data.rounds.length} className="px-4 py-8 text-center text-muted-foreground">
                      No candidates registered or scored for this drive yet.
                    </td>
                  </tr>
                ) : (
                  report.data.candidates.map((c) => (
                    <tr key={c.studentId}>
                      <td className="px-4 py-2.5 font-mono text-xs tabular">{c.rollNumber ?? '—'}</td>
                      <td className="px-4 py-2.5 font-medium">
                        {c.name ?? c.email ?? c.studentId}
                        {c.department && <p className="text-xs font-normal text-muted-foreground">{c.department}</p>}
                      </td>
                      <td className="px-4 py-2.5"><Badge variant="outline">{c.applicationStatus}</Badge></td>
                      <td className="px-4 py-2.5 text-right tabular">{formatScore(c.measuredReadiness)}</td>
                      {report.data!.rounds.map((r) => {
                        const sc = c.roundScores[r.id];
                        return (
                          <td key={r.id} className="px-4 py-2.5 text-right tabular">
                            {sc ? `${sc.percent}% (${sc.outcome})` : '—'}
                          </td>
                        );
                      })}
                      <td className="px-4 py-2.5 text-muted-foreground">
                        {c.latestInterview
                          ? `${c.latestInterview.outcome}${c.latestInterview.score !== null ? ` (${c.latestInterview.score}/100)` : ''}`
                          : '—'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </div>
  );
}
