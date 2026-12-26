import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { RefreshCw } from 'lucide-react';
import { api, post } from '@/api/client';
import { EmptyState, ErrorNote, formatDateTime, Loading } from '@/components/common';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { formatScore } from './PlacementPrimitives';
import type { ReadinessDetailResponse, ReadinessProfileRow } from './types';

export function ReadinessTab({ orgId, canCompute }: { orgId: string; canCompute: boolean }) {
  const qc = useQueryClient();
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);

  const profiles = useQuery({
    queryKey: ['placement-v2-readiness', orgId],
    queryFn: () => api<ReadinessProfileRow[]>(`/orgs/${orgId}/placement-v2/readiness`),
  });

  const recompute = useMutation({
    mutationFn: () => post<{ computedCount: number }>(`/orgs/${orgId}/placement-v2/readiness/compute`, {}),
    onSuccess: (res) => {
      toast.success(`Computed measured readiness for ${res.computedCount} student(s).`);
      void qc.invalidateQueries({ queryKey: ['placement-v2-readiness', orgId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-sm text-muted-foreground">
          Scores are computed strictly from completed assessments, coding submissions, drive rounds, interviews, and chapter quizzes. Dimensions without recorded evidence stay <strong>Not yet measured</strong>.
        </p>
        {canCompute && (
          <Button onClick={() => recompute.mutate()} disabled={recompute.isPending}>
            <RefreshCw className={`mr-2 h-4 w-4 ${recompute.isPending ? 'animate-spin' : ''}`} />
            Compute cohort readiness
          </Button>
        )}
      </div>

      {profiles.isLoading ? (
        <Loading label="Loading readiness profiles…" />
      ) : profiles.error ? (
        <ErrorNote error={profiles.error} onRetry={() => void profiles.refetch()} />
      ) : (profiles.data ?? []).length === 0 ? (
        <EmptyState
          title="No readiness profiles computed yet"
          action={canCompute && <Button onClick={() => recompute.mutate()}>Compute now</Button>}
        >
          Compute cohort readiness from verified Forge assessments, coding submissions, and drive round scores.
        </EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <table className="w-full text-sm">
            <thead className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-2.5 font-medium">Roll #</th>
                <th className="px-4 py-2.5 font-medium">Student</th>
                <th className="px-4 py-2.5 text-right font-medium">Overall</th>
                <th className="px-4 py-2.5 text-right font-medium">Aptitude</th>
                <th className="px-4 py-2.5 text-right font-medium">Coding</th>
                <th className="px-4 py-2.5 text-right font-medium">DSA</th>
                <th className="px-4 py-2.5 text-right font-medium">Technical</th>
                <th className="px-4 py-2.5 text-right font-medium">Comm.</th>
                <th className="px-4 py-2.5 text-right font-medium">Subjects</th>
                <th className="px-4 py-2.5 text-right font-medium">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {profiles.data!.map((p) => (
                <tr key={p.studentId} className="hover:bg-accent/40">
                  <td className="px-4 py-2.5 font-mono text-xs tabular">{p.rollNumber ?? '—'}</td>
                  <td className="px-4 py-2.5 font-medium">
                    {p.studentName ?? p.studentEmail ?? p.studentId}
                    {p.department && <p className="text-xs font-normal text-muted-foreground">{p.department}</p>}
                  </td>
                  <td className="px-4 py-2.5 text-right font-semibold tabular">{formatScore(p.overallScore)}</td>
                  <td className="px-4 py-2.5 text-right tabular text-muted-foreground">{formatScore(p.aptitudeScore)}</td>
                  <td className="px-4 py-2.5 text-right tabular text-muted-foreground">{formatScore(p.codingScore)}</td>
                  <td className="px-4 py-2.5 text-right tabular text-muted-foreground">{formatScore(p.dsaScore)}</td>
                  <td className="px-4 py-2.5 text-right tabular text-muted-foreground">{formatScore(p.technicalScore)}</td>
                  <td className="px-4 py-2.5 text-right tabular text-muted-foreground">{formatScore(p.communicationScore)}</td>
                  <td className="px-4 py-2.5 text-right tabular text-muted-foreground">{formatScore(p.subjectScore)}</td>
                  <td className="px-4 py-2.5 text-right">
                    <Button size="sm" variant="outline" onClick={() => setSelectedStudentId(p.studentId)}>Inspect</Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {selectedStudentId && (
        <ReadinessDetailDialog
          orgId={orgId}
          studentId={selectedStudentId}
          onClose={() => setSelectedStudentId(null)}
        />
      )}
    </div>
  );
}

function ReadinessDetailDialog({ orgId, studentId, onClose }: { orgId: string; studentId: string; onClose: () => void }) {
  const detail = useQuery({
    queryKey: ['placement-v2-readiness-detail', orgId, studentId],
    queryFn: () => api<ReadinessDetailResponse>(`/orgs/${orgId}/placement-v2/readiness/${studentId}`),
  });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Measured Readiness — {detail.data?.student.name ?? 'Student'}</DialogTitle>
        </DialogHeader>

        {detail.isLoading ? (
          <Loading />
        ) : detail.error ? (
          <ErrorNote error={detail.error} />
        ) : detail.data ? (
          <div className="space-y-5 text-sm">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {[
                ['Overall', detail.data.profile.overallScore],
                ['Aptitude', detail.data.profile.aptitudeScore],
                ['Coding', detail.data.profile.codingScore],
                ['DSA', detail.data.profile.dsaScore],
                ['Technical', detail.data.profile.technicalScore],
                ['Communication', detail.data.profile.communicationScore],
                ['Subjects', detail.data.profile.subjectScore],
              ].map(([label, val]) => (
                <div key={label as string} className="rounded-md border p-3">
                  <p className="text-xs text-muted-foreground">{label as string}</p>
                  <p className="mt-0.5 text-lg font-semibold tabular">{formatScore(val as number | null)}</p>
                </div>
              ))}
            </div>

            <div className="space-y-2">
              <h4 className="font-semibold">Original Blueprint Fit Estimates (NOT official cutoffs)</h4>
              <div className="divide-y rounded-md border">
                {detail.data.profile.companyFit.map((fit) => (
                  <div key={fit.styleFamily} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                    <div>
                      <p className="font-medium">{fit.label}</p>
                      <p className="text-xs text-muted-foreground">{fit.measuredDimensions}/{fit.totalDimensions} dimensions measured</p>
                    </div>
                    <Badge variant={fit.status === 'measured' ? 'secondary' : 'outline'}>
                      {fit.fitScore !== null ? `${fit.fitScore}%` : 'Not yet measured'}
                    </Badge>
                  </div>
                ))}
              </div>
            </div>

            {detail.data.history.length > 0 && (
              <div className="space-y-2">
                <h4 className="font-semibold">Snapshot History (Immutable)</h4>
                <div className="overflow-x-auto rounded-md border">
                  <table className="w-full text-xs">
                    <thead className="border-b bg-muted/40 text-left text-muted-foreground">
                      <tr>
                        <th className="px-3 py-1.5 font-medium">Recorded</th>
                        <th className="px-3 py-1.5 text-right font-medium">Overall</th>
                        <th className="px-3 py-1.5 font-medium">Source note</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {detail.data.history.map((h) => (
                        <tr key={h.id}>
                          <td className="whitespace-nowrap px-3 py-1.5 tabular">{formatDateTime(h.recordedAt)}</td>
                          <td className="px-3 py-1.5 text-right tabular font-medium">{formatScore(h.overallScore)}</td>
                          <td className="px-3 py-1.5 text-muted-foreground">{h.sourceNote ?? '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
