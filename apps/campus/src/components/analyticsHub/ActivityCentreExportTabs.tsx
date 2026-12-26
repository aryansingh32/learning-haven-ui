import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { api, download } from '@/api/client';
import { EmptyState, ErrorNote, formatDateTime } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { AnalyticsSkeleton, fmtNum, fmtPct, LevelBadge } from './AnalyticsPrimitives';
import type { AccreditationReport, CentrePerformanceResponse, FacultyActivityResponse } from './types';

export function FacultyActivityTab({ orgId }: { orgId: string }) {
  const activity = useQuery({
    queryKey: ['analytics-v2-faculty', orgId],
    queryFn: () => api<FacultyActivityResponse>(`/orgs/${orgId}/analytics-v2/institution/faculty-activity`),
  });

  if (activity.isLoading) return <AnalyticsSkeleton />;
  if (activity.error) return <ErrorNote error={activity.error} onRetry={() => void activity.refetch()} />;
  if (!activity.data || activity.data.faculty.length === 0) {
    return <EmptyState title="No active faculty found" />;
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Faculty Activity &amp; Evaluation Turnaround</CardTitle>
        <CardDescription>Question authoring, published assignments, completed evaluations, and remedial plans.</CardDescription>
      </CardHeader>
      <CardContent className="p-0">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Faculty</TableHead>
                <TableHead>Department</TableHead>
                <TableHead className="text-right">Questions</TableHead>
                <TableHead className="text-right">Exams</TableHead>
                <TableHead className="text-right">Evaluated</TableHead>
                <TableHead className="text-right">Avg Turnaround</TableHead>
                <TableHead className="text-right">Remedials</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {activity.data.faculty.map((f) => (
                <TableRow key={f.userId}>
                  <TableCell>
                    <p className="font-medium">{f.name}</p>
                    <p className="text-xs text-muted-foreground">{f.role}</p>
                  </TableCell>
                  <TableCell>{f.department || '—'}</TableCell>
                  <TableCell className="text-right tabular-nums">{f.questionsAuthored}</TableCell>
                  <TableCell className="text-right tabular-nums">{f.assignmentsCreated}</TableCell>
                  <TableCell className="text-right tabular-nums">{f.evaluationsCompleted}</TableCell>
                  <TableCell className="text-right tabular-nums">{f.avgTurnaroundHours !== null ? `${fmtNum(f.avgTurnaroundHours, 1)}h` : '—'}</TableCell>
                  <TableCell className="text-right tabular-nums">{f.remedialPlansCreated}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>
  );
}

export function CentrePerformanceTab({ orgId }: { orgId: string }) {
  const centres = useQuery({
    queryKey: ['analytics-v2-centres', orgId],
    queryFn: () => api<CentrePerformanceResponse>(`/orgs/${orgId}/analytics-v2/centres/performance`),
  });

  if (centres.isLoading) return <AnalyticsSkeleton />;
  if (centres.error) return <ErrorNote error={centres.error} onRetry={() => void centres.refetch()} />;
  if (!centres.data || centres.data.centres.length === 0) {
    return <EmptyState title="No exam centres configured">Set up exam centres and rooms under Exam Operations to track venue performance.</EmptyState>;
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Centre &amp; Venue Performance</CardTitle>
        <CardDescription>Attendance rate, average exam score, session delays, and candidate throughput per centre.</CardDescription>
      </CardHeader>
      <CardContent className="p-0">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Centre</TableHead>
                <TableHead className="text-right">Rooms</TableHead>
                <TableHead className="text-right">Sessions</TableHead>
                <TableHead className="text-right">Delayed</TableHead>
                <TableHead className="text-right">Avg Delay</TableHead>
                <TableHead className="text-right">Attendance</TableHead>
                <TableHead className="text-right">Avg Score</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {centres.data.centres.map((c) => (
                <TableRow key={c.centreId}>
                  <TableCell>
                    <p className="font-medium">{c.name}</p>
                    <p className="text-xs text-muted-foreground">{c.code}</p>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{c.rooms}</TableCell>
                  <TableCell className="text-right tabular-nums">{c.sessions}</TableCell>
                  <TableCell className="text-right tabular-nums">{c.delayedSessions}</TableCell>
                  <TableCell className="text-right tabular-nums">{c.avgDelayMinutes !== null ? `${fmtNum(c.avgDelayMinutes, 1)}m` : '—'}</TableCell>
                  <TableCell className="text-right tabular-nums">{fmtPct(c.attendanceRatePercent)}</TableCell>
                  <TableCell className="text-right tabular-nums">{fmtPct(c.averageScorePercent)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>
  );
}

export function AccreditationExportTab({ orgId, canExport }: { orgId: string; canExport: boolean }) {
  const [exportErr, setExportErr] = useState<unknown>(null);
  const [downloading, setDownloading] = useState(false);

  const report = useQuery({
    queryKey: ['analytics-v2-accreditation', orgId],
    queryFn: () => api<AccreditationReport>(`/orgs/${orgId}/analytics-v2/accreditation-report?format=json`),
  });

  const handleDownloadCsv = async () => {
    setExportErr(null);
    setDownloading(true);
    try {
      await download(`/orgs/${orgId}/analytics-v2/accreditation-report?format=csv`, 'accreditation-report.csv');
    } catch (err) {
      setExportErr(err);
    } finally {
      setDownloading(false);
    }
  };

  if (report.isLoading) return <AnalyticsSkeleton />;
  if (report.error) return <ErrorNote error={report.error} onRetry={() => void report.refetch()} />;
  if (!report.data) return <EmptyState title="No accreditation report available" />;

  return (
    <div className="min-w-0 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">{report.data.institution.name} — NAAC/NBA Summary</h2>
          <p className="text-xs text-muted-foreground">Generated {formatDateTime(report.data.generatedAt)}</p>
        </div>
        {canExport && (
          <Button className="min-h-11" disabled={downloading} onClick={() => void handleDownloadCsv()}>
            <Download className="mr-1.5 h-4 w-4" />
            {downloading ? 'Exporting…' : 'Export Audited CSV'}
          </Button>
        )}
      </div>

      {exportErr ? <ErrorNote error={exportErr} /> : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Department Summary</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {report.data.departments.length === 0 ? (
            <p className="p-4 text-sm text-muted-foreground">No department metrics available yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Department</TableHead>
                    <TableHead className="text-right">Students</TableHead>
                    <TableHead className="text-right">Exams</TableHead>
                    <TableHead className="text-right">Avg %</TableHead>
                    <TableHead className="text-right">Pass Rate</TableHead>
                    <TableHead className="text-right">Attendance</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {report.data.departments.map((d) => (
                    <TableRow key={d.department}>
                      <TableCell className="font-medium">{d.department}</TableCell>
                      <TableCell className="text-right tabular-nums">{d.students}</TableCell>
                      <TableCell className="text-right tabular-nums">{d.exams}</TableCell>
                      <TableCell className="text-right tabular-nums">{fmtPct(d.averageScorePercent)}</TableCell>
                      <TableCell className="text-right tabular-nums">{fmtPct(d.passRatePercent)}</TableCell>
                      <TableCell className="text-right tabular-nums">{fmtPct(d.attendanceRatePercent)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Outcome Attainment Matrix</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {report.data.outcomeAttainment.length === 0 ? (
            <p className="text-sm text-muted-foreground">No Course Outcomes configured yet.</p>
          ) : (
            report.data.outcomeAttainment.map((s) => (
              <div key={s.subjectId} className="space-y-2">
                <p className="text-sm font-semibold">{s.subjectCode} · {s.subjectName}</p>
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Outcome</TableHead>
                        <TableHead className="text-right">Attainment %</TableHead>
                        <TableHead>Level</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {s.courseOutcomes.map((co) => (
                        <TableRow key={co.coId}>
                          <TableCell className="font-medium">{co.code}</TableCell>
                          <TableCell className="text-right tabular-nums">{fmtPct(co.attainmentPercent)}</TableCell>
                          <TableCell><LevelBadge level={co.level} /></TableCell>
                        </TableRow>
                      ))}
                      {s.programOutcomes.map((po) => (
                        <TableRow key={po.poCode}>
                          <TableCell className="font-medium">{po.poCode} (PO)</TableCell>
                          <TableCell className="text-right tabular-nums">{fmtPct(po.attainmentPercent)}</TableCell>
                          <TableCell><LevelBadge level={po.weightedLevel} /></TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
