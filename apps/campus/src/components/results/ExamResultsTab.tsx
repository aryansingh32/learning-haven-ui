import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Calculator, Trophy } from 'lucide-react';
import { api, post } from '@/api/client';
import { EmptyState, ErrorNote, Loading, Stat } from '@/components/common';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { PublicationBadge, ResultStatusBadge } from './ResultsPrimitives';
import type { AssignmentResultsSummary, ResultRecordRow, ResultsOptions } from './types';

export function ExamResultsTab({
  orgId,
  options,
  assignmentId,
  onAssignmentChange,
  canGrade,
}: {
  orgId: string;
  options: ResultsOptions;
  assignmentId: string;
  onAssignmentChange: (id: string) => void;
  canGrade: boolean;
}) {
  const qc = useQueryClient();
  const [mode, setMode] = useState<'exam' | 'cohort'>('exam');
  const [scaleId, setScaleId] = useState('');
  const [internalMax, setInternalMax] = useState('0');
  const [credits, setCredits] = useState('');
  const [search, setSearch] = useState('');
  const [batchId, setBatchId] = useState('');
  const [deptId, setDeptId] = useState('');
  const [semesterId, setSemesterId] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [onlyBacklogs, setOnlyBacklogs] = useState(false);
  const [onlyWithheld, setOnlyWithheld] = useState(false);
  const [onlyAbsent, setOnlyAbsent] = useState(false);

  const summary = useQuery({
    queryKey: ['results-summary', orgId, assignmentId],
    queryFn: () => api<AssignmentResultsSummary>(`/orgs/${orgId}/results/assignments/${assignmentId}/summary`),
    enabled: Boolean(orgId && assignmentId && mode === 'exam'),
  });

  const cohortParams = new URLSearchParams();
  if (batchId) cohortParams.set('batchId', batchId);
  if (deptId) cohortParams.set('departmentId', deptId);
  if (semesterId) cohortParams.set('semesterId', semesterId);
  if (subjectId) cohortParams.set('subjectId', subjectId);
  if (onlyBacklogs) cohortParams.set('onlyBacklogs', 'true');
  if (onlyWithheld) cohortParams.set('onlyWithheld', 'true');
  if (onlyAbsent) cohortParams.set('onlyAbsent', 'true');
  if (search.trim()) cohortParams.set('search', search.trim());

  const cohort = useQuery({
    queryKey: ['results-cohort', orgId, cohortParams.toString()],
    queryFn: () => api<ResultRecordRow[]>(`/orgs/${orgId}/results/cohort?${cohortParams.toString()}`),
    enabled: Boolean(orgId && mode === 'cohort'),
  });

  const compute = useMutation({
    mutationFn: () =>
      post<{ count: number; gradeScale: { name: string } }>(
        `/orgs/${orgId}/results/assignments/${assignmentId}/compute`,
        {
          ...(scaleId ? { gradeScaleId: scaleId } : {}),
          internalMaxMarks: Number(internalMax) || 0,
          ...(credits.trim() !== '' ? { credits: Number(credits) } : {}),
        }
      ),
    onSuccess: (r) => {
      toast.success(`Computed ${r.count} result record(s) using ${r.gradeScale.name}`);
      void qc.invalidateQueries({ queryKey: ['results-summary', orgId, assignmentId] });
      void qc.invalidateQueries({ queryKey: ['results-cohort', orgId] });
      void qc.invalidateQueries({ queryKey: ['results-history', orgId, assignmentId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant={mode === 'exam' ? 'default' : 'outline'} onClick={() => setMode('exam')}>
            Exam view &amp; toppers
          </Button>
          <Button size="sm" variant={mode === 'cohort' ? 'default' : 'outline'} onClick={() => setMode('cohort')}>
            Cohort explorer
          </Button>
        </div>

        {mode === 'exam' && (
          <select
            aria-label="Select exam assignment"
            value={assignmentId}
            onChange={(e) => onAssignmentChange(e.target.value)}
            className="h-10 min-w-[240px] rounded-md border bg-background px-3 text-sm"
          >
            <option value="">Select assignment…</option>
            {options.assignments.map((a) => (
              <option key={a.id} value={a.id}>{a.title}</option>
            ))}
          </select>
        )}
      </div>

      {mode === 'exam' ? (
        !assignmentId ? (
          <EmptyState title="Select an assignment">Pick an exam assignment above to compute marks, grades, ranks, percentiles, and toppers.</EmptyState>
        ) : (
          <div className="space-y-4">
            {canGrade && (
              <Card>
                <CardContent className="flex flex-wrap items-end gap-3 p-4">
                  <div className="flex min-w-0 flex-col gap-1">
                    <label htmlFor="res-scale" className="text-xs font-medium text-muted-foreground">Grade scale</label>
                    <select id="res-scale" value={scaleId} onChange={(e) => setScaleId(e.target.value)} className="h-10 min-w-[160px] rounded-md border bg-background px-3 text-sm">
                      <option value="">Default scale</option>
                      {options.gradeScales.map((gs) => (
                        <option key={gs.id} value={gs.id}>{gs.name}{gs.isDefault ? ' (default)' : ''}</option>
                      ))}
                    </select>
                  </div>
                  <div className="flex min-w-0 flex-col gap-1">
                    <label htmlFor="res-intmax" className="text-xs font-medium text-muted-foreground">Internal max marks</label>
                    <Input id="res-intmax" type="number" min={0} step="0.5" value={internalMax} onChange={(e) => setInternalMax(e.target.value)} className="w-32 tabular" />
                  </div>
                  <div className="flex min-w-0 flex-col gap-1">
                    <label htmlFor="res-credits" className="text-xs font-medium text-muted-foreground">Credits override</label>
                    <Input id="res-credits" type="number" min={0} step="0.5" placeholder="From subject" value={credits} onChange={(e) => setCredits(e.target.value)} className="w-32 tabular" />
                  </div>
                  <Button onClick={() => compute.mutate()} disabled={compute.isPending}>
                    <Calculator className="mr-2 h-4 w-4" />
                    {compute.isPending ? 'Computing…' : 'Compute results'}
                  </Button>
                </CardContent>
              </Card>
            )}

            {summary.isLoading ? (
              <Loading />
            ) : summary.error ? (
              <ErrorNote error={summary.error} onRetry={() => void summary.refetch()} />
            ) : !summary.data?.records.length ? (
              <EmptyState title="No computed results yet">
                Click &ldquo;Compute results&rdquo; to evaluate attempts, apply the grade scale, rank candidates, and record version 1 in the immutable result ledger.
              </EmptyState>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                    <span>{summary.data.assignment.subjectCode ? `${summary.data.assignment.subjectCode} · ` : ''}{summary.data.assignment.batchName ?? 'All batches'}</span>
                    {summary.data.assignment.semesterLabel && <span>· {summary.data.assignment.semesterLabel}</span>}
                  </div>
                  <PublicationBadge status={summary.data.publication?.status} />
                </div>

                <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
                  <Stat label="Candidates" value={summary.data.stats.totalStudents} hint={`${summary.data.stats.present} present · ${summary.data.stats.absent} absent`} />
                  <Stat label="Passed" value={summary.data.stats.passed} />
                  <Stat label="Backlogs" value={summary.data.stats.backlogs} tone={summary.data.stats.backlogs ? 'warning' : undefined} />
                  <Stat label="Withheld" value={summary.data.stats.withheld} tone={summary.data.stats.withheld ? 'warning' : undefined} />
                  <Stat label="Average" value={summary.data.stats.averagePercent === null ? '—' : `${summary.data.stats.averagePercent}%`} hint={summary.data.stats.highestPercent !== null ? `High ${summary.data.stats.highestPercent}%` : undefined} />
                </div>

                {summary.data.toppers.length > 0 && (
                  <Card>
                    <CardHeader className="pb-2">
                      <CardTitle className="flex items-center gap-2 text-sm font-semibold">
                        <Trophy className="h-4 w-4 text-primary" /> Top performers
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="flex flex-wrap gap-3">
                      {summary.data.toppers.map((t) => (
                        <div key={t.id} className="rounded-md border bg-muted/30 px-3 py-2 text-sm">
                          <span className="font-semibold tabular">#{t.rankInCohort}</span> {t.studentName}{' '}
                          <span className="text-muted-foreground tabular">({t.percent}% · {t.letterGrade})</span>
                        </div>
                      ))}
                    </CardContent>
                  </Card>
                )}

                <Card>
                  <CardContent className="overflow-x-auto p-0">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Rank</TableHead>
                          <TableHead>Roll</TableHead>
                          <TableHead>Student</TableHead>
                          <TableHead className="text-right">Int</TableHead>
                          <TableHead className="text-right">Final</TableHead>
                          <TableHead className="text-right">Total</TableHead>
                          <TableHead className="text-right">%</TableHead>
                          <TableHead>Grade</TableHead>
                          <TableHead className="text-right">GP</TableHead>
                          <TableHead className="text-right">%ile</TableHead>
                          <TableHead>Status</TableHead>
                          <TableHead className="text-right">Ver</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {summary.data.records.map((r) => (
                          <TableRow key={r.id}>
                            <TableCell className="tabular font-medium">{r.rankInCohort ?? '—'}</TableCell>
                            <TableCell className="font-mono text-xs">{r.rollNumber ?? '—'}</TableCell>
                            <TableCell className="font-medium">{r.studentName}</TableCell>
                            <TableCell className="text-right tabular">{r.internalMarks}</TableCell>
                            <TableCell className="text-right tabular">{r.finalMarks}</TableCell>
                            <TableCell className="text-right tabular">{r.totalMarks}/{r.maxMarks}</TableCell>
                            <TableCell className="text-right tabular">{r.percent}%</TableCell>
                            <TableCell><Badge variant="outline">{r.letterGrade ?? '—'}</Badge></TableCell>
                            <TableCell className="text-right tabular">{r.gradePoint}</TableCell>
                            <TableCell className="text-right tabular">{r.percentile ?? '—'}</TableCell>
                            <TableCell><ResultStatusBadge row={r} /></TableCell>
                            <TableCell className="text-right tabular text-muted-foreground">v{r.version}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </CardContent>
                </Card>
              </>
            )}
          </div>
        )
      ) : (
        <div className="space-y-4">
          <Card>
            <CardContent className="flex flex-wrap items-center gap-3 p-4">
              <Input placeholder="Search student, roll, subject…" value={search} onChange={(e) => setSearch(e.target.value)} className="w-56" />
              <select aria-label="Filter semester" value={semesterId} onChange={(e) => setSemesterId(e.target.value)} className="h-10 rounded-md border bg-background px-2.5 text-sm">
                <option value="">All semesters</option>
                {options.semesters.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
              </select>
              <select aria-label="Filter department" value={deptId} onChange={(e) => setDeptId(e.target.value)} className="h-10 rounded-md border bg-background px-2.5 text-sm">
                <option value="">All departments</option>
                {options.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
              <select aria-label="Filter batch" value={batchId} onChange={(e) => setBatchId(e.target.value)} className="h-10 rounded-md border bg-background px-2.5 text-sm">
                <option value="">All batches</option>
                {options.batches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
              <select aria-label="Filter subject" value={subjectId} onChange={(e) => setSubjectId(e.target.value)} className="h-10 rounded-md border bg-background px-2.5 text-sm">
                <option value="">All subjects</option>
                {options.subjects.map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}
              </select>
              <label className="flex items-center gap-1.5 text-sm"><Checkbox checked={onlyBacklogs} onCheckedChange={(v) => setOnlyBacklogs(v === true)} /> Backlogs</label>
              <label className="flex items-center gap-1.5 text-sm"><Checkbox checked={onlyWithheld} onCheckedChange={(v) => setOnlyWithheld(v === true)} /> Withheld</label>
              <label className="flex items-center gap-1.5 text-sm"><Checkbox checked={onlyAbsent} onCheckedChange={(v) => setOnlyAbsent(v === true)} /> Absent</label>
            </CardContent>
          </Card>

          {cohort.isLoading ? <Loading /> : cohort.error ? <ErrorNote error={cohort.error} onRetry={() => void cohort.refetch()} /> : !cohort.data?.length ? (
            <EmptyState title="No matching result records">Adjust filters or compute results for an assignment first.</EmptyState>
          ) : (
            <Card>
              <CardContent className="overflow-x-auto p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Student</TableHead>
                      <TableHead>Exam</TableHead>
                      <TableHead>Subject</TableHead>
                      <TableHead>Semester</TableHead>
                      <TableHead>Batch</TableHead>
                      <TableHead className="text-right">Score</TableHead>
                      <TableHead>Grade</TableHead>
                      <TableHead>Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {cohort.data.map((r) => (
                      <TableRow key={r.id}>
                        <TableCell>
                          <p className="font-medium">{r.studentName}</p>
                          <p className="font-mono text-xs text-muted-foreground">{r.rollNumber ?? '—'}</p>
                        </TableCell>
                        <TableCell>{r.assignmentTitle}</TableCell>
                        <TableCell>{r.subjectCode ? `${r.subjectCode} · ${r.subjectName}` : '—'}</TableCell>
                        <TableCell>{r.semesterLabel ?? '—'}</TableCell>
                        <TableCell>{r.batchName ?? '—'}</TableCell>
                        <TableCell className="text-right tabular">{r.totalMarks}/{r.maxMarks} ({r.percent}%)</TableCell>
                        <TableCell><Badge variant="outline">{r.letterGrade ?? '—'}</Badge></TableCell>
                        <TableCell><ResultStatusBadge row={r} /></TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
