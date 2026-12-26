import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Download, FileJson, FileSpreadsheet, FileText } from 'lucide-react';
import { api, download } from '@/api/client';
import { EmptyState, ErrorNote, formatDateTime, Loading } from '@/components/common';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import type { MarksheetPayload, ResultsOptions } from './types';

export function MarksheetsExportsTab({
  orgId,
  options,
  assignmentId,
  onAssignmentChange,
  canExport,
  initialStudentId,
  initialSemesterId,
}: {
  orgId: string;
  options: ResultsOptions;
  assignmentId: string;
  onAssignmentChange: (id: string) => void;
  canExport: boolean;
  initialStudentId?: string;
  initialSemesterId?: string;
}) {
  const [studentId, setStudentId] = useState(initialStudentId || options.students[0]?.id || '');
  const [semesterId, setSemesterId] = useState(initialSemesterId || options.semesters[0]?.id || '');

  useEffect(() => {
    if (initialStudentId) setStudentId(initialStudentId);
    if (initialSemesterId) setSemesterId(initialSemesterId);
  }, [initialStudentId, initialSemesterId]);

  const marksheet = useQuery({
    queryKey: ['results-marksheet', orgId, studentId, semesterId],
    queryFn: () => api<MarksheetPayload>(`/orgs/${orgId}/results/marksheet/${studentId}/${semesterId}?format=json`),
    enabled: Boolean(orgId && studentId && semesterId),
  });

  async function handleExport(format: 'csv' | 'xls' | 'json') {
    if (!assignmentId) return;
    try {
      await download(`/orgs/${orgId}/results/assignments/${assignmentId}/export?format=${format}`, `results.${format}`);
      toast.success(`${format.toUpperCase()} export downloaded`);
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  async function handlePdf() {
    if (!studentId || !semesterId) return;
    try {
      await download(`/orgs/${orgId}/results/marksheet/${studentId}/${semesterId}?format=pdf`, 'marksheet.pdf');
      toast.success('Marksheet PDF downloaded');
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-semibold">Exam result exports</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-3">
          <select
            aria-label="Select assignment to export"
            value={assignmentId}
            onChange={(e) => onAssignmentChange(e.target.value)}
            className="h-10 min-w-[240px] rounded-md border bg-background px-3 text-sm"
          >
            <option value="">Select assignment…</option>
            {options.assignments.map((a) => <option key={a.id} value={a.id}>{a.title}</option>)}
          </select>
          {canExport ? (
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" disabled={!assignmentId} onClick={() => void handleExport('csv')}>
                <Download className="mr-1.5 h-4 w-4" /> Export CSV
              </Button>
              <Button size="sm" variant="outline" disabled={!assignmentId} onClick={() => void handleExport('xls')}>
                <FileSpreadsheet className="mr-1.5 h-4 w-4" /> Export Excel (.xls)
              </Button>
              <Button size="sm" variant="outline" disabled={!assignmentId} onClick={() => void handleExport('json')}>
                <FileJson className="mr-1.5 h-4 w-4" /> Export JSON
              </Button>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">You need reports.export permission to download exam result sheets.</p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0 pb-3">
          <CardTitle className="text-sm font-semibold">Statement of marks (PDF &amp; preview)</CardTitle>
          {canExport && (
            <Button size="sm" onClick={() => void handlePdf()} disabled={!studentId || !semesterId}>
              <FileText className="mr-1.5 h-4 w-4" /> Download PDF
            </Button>
          )}
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-3">
            <select
              aria-label="Select student"
              value={studentId}
              onChange={(e) => setStudentId(e.target.value)}
              className="h-10 min-w-[240px] rounded-md border bg-background px-3 text-sm"
            >
              <option value="">Select student…</option>
              {options.students.map((s) => (
                <option key={s.id} value={s.id}>{s.rollNumber ? `${s.rollNumber} · ` : ''}{s.name || s.email}</option>
              ))}
            </select>
            <select
              aria-label="Select semester"
              value={semesterId}
              onChange={(e) => setSemesterId(e.target.value)}
              className="h-10 min-w-[200px] rounded-md border bg-background px-3 text-sm"
            >
              <option value="">Select semester…</option>
              {options.semesters.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </select>
          </div>

          {!studentId || !semesterId ? (
            <EmptyState title="Choose a student and semester">Preview the structured marksheet and download an official PDF statement.</EmptyState>
          ) : marksheet.isLoading ? (
            <Loading />
          ) : marksheet.error ? (
            <ErrorNote error={marksheet.error} onRetry={() => void marksheet.refetch()} />
          ) : marksheet.data ? (
            <div className="space-y-4 rounded-lg border bg-background p-5">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b pb-3">
                <div>
                  <h3 className="text-base font-semibold">{marksheet.data.orgName}</h3>
                  <p className="text-sm text-muted-foreground">
                    {marksheet.data.semester.label} · {marksheet.data.semester.academicYearName}
                  </p>
                </div>
                <div className="text-right text-xs text-muted-foreground">
                  <p className="font-mono">{marksheet.data.verificationCode}</p>
                  <p>Issued {formatDateTime(marksheet.data.issuedAt)}</p>
                </div>
              </div>

              <div className="grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-4">
                <div><span className="text-muted-foreground">Student:</span> <span className="font-medium">{marksheet.data.student.name}</span></div>
                <div><span className="text-muted-foreground">Roll:</span> <span className="font-mono">{marksheet.data.student.rollNumber ?? '—'}</span></div>
                <div><span className="text-muted-foreground">Reg No:</span> <span className="font-mono">{marksheet.data.student.registrationNumber ?? '—'}</span></div>
                <div><span className="text-muted-foreground">Dept:</span> {marksheet.data.student.departmentName ?? '—'}</div>
              </div>

              <div className="overflow-x-auto rounded-md border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Code</TableHead>
                      <TableHead>Course / Exam</TableHead>
                      <TableHead className="text-right">Int</TableHead>
                      <TableHead className="text-right">Final</TableHead>
                      <TableHead className="text-right">Total</TableHead>
                      <TableHead className="text-right">Credits</TableHead>
                      <TableHead>Grade</TableHead>
                      <TableHead className="text-right">GP</TableHead>
                      <TableHead>Result</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {marksheet.data.records.length === 0 ? (
                      <TableRow><TableCell colSpan={9} className="text-center text-muted-foreground">No records in this semester.</TableCell></TableRow>
                    ) : marksheet.data.records.map((r) => (
                      <TableRow key={r.id}>
                        <TableCell className="font-mono text-xs">{r.subjectCode ?? '—'}</TableCell>
                        <TableCell className="font-medium">{r.subjectName}</TableCell>
                        <TableCell className="text-right tabular">{r.internalMarks}</TableCell>
                        <TableCell className="text-right tabular">{r.finalMarks}</TableCell>
                        <TableCell className="text-right tabular">{r.totalMarks}/{r.maxMarks}</TableCell>
                        <TableCell className="text-right tabular">{r.credits}</TableCell>
                        <TableCell><Badge variant="outline">{r.letterGrade ?? '—'}</Badge></TableCell>
                        <TableCell className="text-right tabular">{r.gradePoint}</TableCell>
                        <TableCell><Badge variant={r.withheld ? 'warning' : r.passed ? 'success' : 'destructive'}>{r.statusLabel}</Badge></TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              <div className="grid grid-cols-2 gap-3 rounded-md border bg-muted/30 p-3 text-sm sm:grid-cols-5">
                <div><p className="text-xs text-muted-foreground">Total credits</p><p className="font-semibold tabular">{marksheet.data.summary.totalCredits.toFixed(2)}</p></div>
                <div><p className="text-xs text-muted-foreground">Earned credits</p><p className="font-semibold tabular">{marksheet.data.summary.earnedCredits.toFixed(2)}</p></div>
                <div><p className="text-xs text-muted-foreground">SGPA</p><p className="font-semibold tabular">{marksheet.data.summary.sgpa === null ? '—' : marksheet.data.summary.sgpa.toFixed(2)}</p></div>
                <div><p className="text-xs text-muted-foreground">CGPA</p><p className="font-semibold tabular">{marksheet.data.summary.cgpa === null ? '—' : marksheet.data.summary.cgpa.toFixed(2)}</p></div>
                <div><p className="text-xs text-muted-foreground">Backlogs</p><p className="font-semibold tabular">{marksheet.data.summary.backlogs}</p></div>
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
