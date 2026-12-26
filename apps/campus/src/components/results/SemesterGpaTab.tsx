import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Calculator } from 'lucide-react';
import { api, post } from '@/api/client';
import { EmptyState, ErrorNote, formatDateTime, Loading } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { SemesterStatusBadge } from './ResultsPrimitives';
import type { ResultsOptions, SemesterSummaryRow } from './types';

export function SemesterGpaTab({
  orgId,
  options,
  canGrade,
  onInspectMarksheet,
}: {
  orgId: string;
  options: ResultsOptions;
  canGrade: boolean;
  onInspectMarksheet: (studentId: string, semesterId: string) => void;
}) {
  const qc = useQueryClient();
  const [semesterId, setSemesterId] = useState(options.semesters[0]?.id ?? '');
  const [batchId, setBatchId] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const params = new URLSearchParams();
  if (semesterId) params.set('semesterId', semesterId);
  if (statusFilter) params.set('status', statusFilter);

  const summaries = useQuery({
    queryKey: ['results-sem-summaries', orgId, params.toString()],
    queryFn: () => api<SemesterSummaryRow[]>(`/orgs/${orgId}/results/semester-summaries?${params.toString()}`),
    enabled: Boolean(orgId),
  });

  const compute = useMutation({
    mutationFn: () =>
      post<{ count: number; semesterLabel: string }>(`/orgs/${orgId}/results/semester-summaries/compute`, {
        semesterId,
        ...(batchId ? { batchId } : {}),
      }),
    onSuccess: (r) => {
      toast.success(`Computed SGPA/CGPA for ${r.count} student(s) in ${r.semesterLabel}`);
      void qc.invalidateQueries({ queryKey: ['results-sem-summaries', orgId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="flex flex-wrap items-end gap-3 p-4">
          <div className="space-y-1">
            <label htmlFor="gpa-sem" className="text-xs font-medium text-muted-foreground">Semester</label>
            <select id="gpa-sem" value={semesterId} onChange={(e) => setSemesterId(e.target.value)} className="h-10 min-w-[200px] rounded-md border bg-background px-3 text-sm">
              <option value="">All semesters</option>
              {options.semesters.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </select>
          </div>
          <div className="space-y-1">
            <label htmlFor="gpa-batch" className="text-xs font-medium text-muted-foreground">Batch (for compute)</label>
            <select id="gpa-batch" value={batchId} onChange={(e) => setBatchId(e.target.value)} className="h-10 rounded-md border bg-background px-3 text-sm">
              <option value="">All batches</option>
              {options.batches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </div>
          <div className="space-y-1">
            <label htmlFor="gpa-status" className="text-xs font-medium text-muted-foreground">Status filter</label>
            <select id="gpa-status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="h-10 rounded-md border bg-background px-3 text-sm">
              <option value="">All statuses</option>
              <option value="pass">Pass</option>
              <option value="backlog">Backlog</option>
              <option value="withheld">Withheld</option>
              <option value="pending">Pending</option>
            </select>
          </div>
          {canGrade && (
            <Button onClick={() => compute.mutate()} disabled={!semesterId || compute.isPending}>
              <Calculator className="mr-2 h-4 w-4" />
              {compute.isPending ? 'Computing…' : 'Compute SGPA / CGPA'}
            </Button>
          )}
        </CardContent>
      </Card>

      {summaries.isLoading ? <Loading /> : summaries.error ? <ErrorNote error={summaries.error} onRetry={() => void summaries.refetch()} /> : !summaries.data?.length ? (
        <EmptyState title="No semester summaries yet">
          Compute exam results for a semester first, then select the semester above and click &ldquo;Compute SGPA / CGPA&rdquo;.
        </EmptyState>
      ) : (
        <Card>
          <CardContent className="overflow-x-auto p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Roll</TableHead>
                  <TableHead>Student</TableHead>
                  <TableHead>Semester</TableHead>
                  <TableHead className="text-right">Credits</TableHead>
                  <TableHead className="text-right">Earned</TableHead>
                  <TableHead className="text-right">SGPA</TableHead>
                  <TableHead className="text-right">CGPA</TableHead>
                  <TableHead className="text-right">Backlogs</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Computed</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {summaries.data.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="font-mono text-xs">{row.rollNumber ?? '—'}</TableCell>
                    <TableCell className="font-medium">{row.studentName}</TableCell>
                    <TableCell>{row.semesterLabel}</TableCell>
                    <TableCell className="text-right tabular">{row.totalCredits.toFixed(1)}</TableCell>
                    <TableCell className="text-right tabular">{row.earnedCredits.toFixed(1)}</TableCell>
                    <TableCell className="text-right tabular font-semibold">{row.sgpa === null ? '—' : row.sgpa.toFixed(2)}</TableCell>
                    <TableCell className="text-right tabular font-semibold">{row.cgpa === null ? '—' : row.cgpa.toFixed(2)}</TableCell>
                    <TableCell className="text-right tabular">{row.backlogs}</TableCell>
                    <TableCell><SemesterStatusBadge status={row.status} /></TableCell>
                    <TableCell className="text-xs text-muted-foreground">{formatDateTime(row.computedAt)}</TableCell>
                    <TableCell>
                      <Button size="sm" variant="outline" onClick={() => onInspectMarksheet(row.studentId, row.semesterId)}>
                        Marksheet
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
