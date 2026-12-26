import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Lock } from 'lucide-react';
import { api } from '@/api/client';
import { ErrorNote, formatDateTime, Loading } from '@/components/common';
import { Badge } from '@/components/ui/badge';
import type { PlacementHistoryRow, PlacementOptions } from './types';

export function HistoryTab({ orgId, options }: { orgId: string; options: PlacementOptions }) {
  const [driveFilter, setDriveFilter] = useState('');
  const [studentFilter, setStudentFilter] = useState('');

  const params = new URLSearchParams();
  if (driveFilter) params.set('driveId', driveFilter);
  if (studentFilter) params.set('studentId', studentFilter);

  const history = useQuery({
    queryKey: ['placement-v2-history', orgId, driveFilter, studentFilter],
    queryFn: () => api<PlacementHistoryRow[]>(`/orgs/${orgId}/placement-v2/history${params.toString() ? `?${params}` : ''}`),
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-sm">
            <span className="font-medium text-muted-foreground">Drive</span>
            <select
              value={driveFilter}
              onChange={(e) => setDriveFilter(e.target.value)}
              className="h-10 rounded-md border border-input bg-card px-3 text-sm"
            >
              <option value="">All drives</option>
              {options.drives.map((d) => (
                <option key={d.id} value={d.id}>{d.company} — {d.roleTitle}</option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2 text-sm">
            <span className="font-medium text-muted-foreground">Student</span>
            <select
              value={studentFilter}
              onChange={(e) => setStudentFilter(e.target.value)}
              className="h-10 rounded-md border border-input bg-card px-3 text-sm"
            >
              <option value="">All students</option>
              {options.students.map((s) => (
                <option key={s.userId} value={s.userId}>
                  {s.rollNumber ? `${s.rollNumber} — ` : ''}{s.name ?? s.email}
                </option>
              ))}
            </select>
          </label>
        </div>
        <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
          <Lock className="h-3.5 w-3.5" aria-hidden="true" /> Append-only ledger (updates/deletes blocked in Postgres)
        </span>
      </div>

      {history.isLoading ? (
        <Loading label="Loading immutable placement history…" />
      ) : history.error ? (
        <ErrorNote error={history.error} onRetry={() => void history.refetch()} />
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <table className="w-full text-sm">
            <thead className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-2.5 font-medium">Recorded</th>
                <th className="px-4 py-2.5 font-medium">Student</th>
                <th className="px-4 py-2.5 font-medium">Company / Role</th>
                <th className="px-4 py-2.5 font-medium">Round</th>
                <th className="px-4 py-2.5 font-medium">Event</th>
                <th className="px-4 py-2.5 font-medium">Outcome</th>
                <th className="px-4 py-2.5 font-medium">Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {(history.data ?? []).length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-muted-foreground">
                    No placement events recorded yet. Decisions, shortlist runs, and interview outcomes append here automatically.
                  </td>
                </tr>
              ) : (
                history.data!.map((h) => (
                  <tr key={h.id}>
                    <td className="whitespace-nowrap px-4 py-2.5 text-muted-foreground tabular">{formatDateTime(h.recordedAt)}</td>
                    <td className="px-4 py-2.5 font-medium">
                      {h.studentName ?? h.studentEmail ?? h.studentId}
                      {h.rollNumber && <p className="font-mono text-xs font-normal text-muted-foreground">{h.rollNumber}</p>}
                    </td>
                    <td className="px-4 py-2.5">
                      <span className="font-medium">{h.company}</span>
                      <p className="text-xs text-muted-foreground">{h.roleTitle}{h.ctc ? ` · ${h.ctc}` : ''}</p>
                    </td>
                    <td className="px-4 py-2.5 text-muted-foreground">{h.roundName ?? '—'}</td>
                    <td className="px-4 py-2.5"><Badge variant="outline">{h.eventKind.replace(/_/g, ' ')}</Badge></td>
                    <td className="px-4 py-2.5"><Badge variant={h.outcome === 'selected' || h.outcome === 'shortlisted' ? 'success' : h.outcome === 'rejected' ? 'destructive' : 'secondary'}>{h.outcome}</Badge></td>
                    <td className="px-4 py-2.5 text-muted-foreground">{h.notes ?? '—'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
