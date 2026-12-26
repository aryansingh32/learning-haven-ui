import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api } from '@/api/client';
import { EmptyState, ErrorNote, formatDateTime } from '@/components/common';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { EvaluationSkeleton, ScoreStatusBadge, SELECT_CLS } from './EvalPrimitives';
import type { EvalAssignmentOption, EvalPersonOption, EvalRubricOption, ScorecardRow } from './types';

export function ScorecardsTab({
  orgId,
  assignments,
  rubrics,
  students,
  canWrite,
}: {
  orgId: string;
  assignments: EvalAssignmentOption[];
  rubrics: EvalRubricOption[];
  students: EvalPersonOption[];
  canWrite: boolean;
}) {
  const qc = useQueryClient();
  const [kindFilter, setKindFilter] = useState('');
  const [studentId, setStudentId] = useState('');
  const [assignmentId, setAssignmentId] = useState('');
  const [rubricId, setRubricId] = useState('');
  const [kind, setKind] = useState<'project' | 'practical' | 'viva'>('viva');
  const [title, setTitle] = useState('');
  const [teamLabel, setTeamLabel] = useState('');
  const [totalMarks, setTotalMarks] = useState(50);
  const [awardedMarks, setAwardedMarks] = useState(0);
  const [remarks, setRemarks] = useState('');

  const query = useQuery({
    queryKey: ['eval-scorecards', orgId, kindFilter],
    queryFn: () => api<ScorecardRow[]>(`/orgs/${orgId}/evaluation/scorecards${kindFilter ? `?kind=${kindFilter}` : ''}`),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      api(`/orgs/${orgId}/evaluation/scorecards`, {
        method: 'POST',
        body: JSON.stringify({
          studentId,
          assignmentId: assignmentId || null,
          rubricId: rubricId || null,
          kind,
          title: title.trim(),
          teamLabel: teamLabel.trim() || null,
          totalMarks,
          awardedMarks,
          remarks: remarks.trim() || null,
          status: 'submitted',
        }),
      }),
    onSuccess: () => {
      toast.success('Scorecard saved.');
      setTitle('');
      setTeamLabel('');
      setRemarks('');
      setAwardedMarks(0);
      void qc.invalidateQueries({ queryKey: ['eval-scorecards', orgId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const approveMutation = useMutation({
    mutationFn: (id: string) =>
      api(`/orgs/${orgId}/evaluation/scorecards/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'approved' }),
      }),
    onSuccess: () => {
      toast.success('Scorecard approved.');
      void qc.invalidateQueries({ queryKey: ['eval-scorecards', orgId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
      {canWrite && (
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">New Scorecard</CardTitle>
            <CardDescription>Record project, practical lab, or viva evaluations for students or teams.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="sc-card-student">Student</Label>
              <select id="sc-card-student" className={SELECT_CLS} value={studentId} onChange={(e) => setStudentId(e.target.value)}>
                <option value="">Choose student</option>
                {students.map((s) => (
                  <option key={s.userId} value={s.userId}>
                    {s.name} {s.rollNumber ? `(${s.rollNumber})` : ''}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label htmlFor="sc-card-kind">Kind</Label>
                <select id="sc-card-kind" className={SELECT_CLS} value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
                  <option value="viva">Viva</option>
                  <option value="practical">Practical</option>
                  <option value="project">Project</option>
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="sc-card-team">Team label (optional)</Label>
                <Input id="sc-card-team" className="min-h-11" value={teamLabel} onChange={(e) => setTeamLabel(e.target.value)} />
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="sc-card-title">Title</Label>
              <Input id="sc-card-title" className="min-h-11" placeholder="Capstone Final Defense" value={title} onChange={(e) => setTitle(e.target.value)} />
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="sc-card-assign">Assignment (optional)</Label>
                <select id="sc-card-assign" className={SELECT_CLS} value={assignmentId} onChange={(e) => setAssignmentId(e.target.value)}>
                  <option value="">None</option>
                  {assignments.map((a) => (
                    <option key={a.id} value={a.id}>{a.title}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="sc-card-rubric">Rubric (optional)</Label>
                <select id="sc-card-rubric" className={SELECT_CLS} value={rubricId} onChange={(e) => {
                  setRubricId(e.target.value);
                  const found = rubrics.find((r) => r.id === e.target.value);
                  if (found) setTotalMarks(found.totalMarks);
                }}>
                  <option value="">None</option>
                  {rubrics.map((r) => (
                    <option key={r.id} value={r.id}>{r.name} ({r.totalMarks}m)</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label htmlFor="sc-card-total">Total marks</Label>
                <Input id="sc-card-total" type="number" min={0} className="min-h-11 tabular-nums" value={totalMarks} onChange={(e) => setTotalMarks(Math.max(0, Number(e.target.value) || 0))} disabled={Boolean(rubricId)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="sc-card-awarded">Awarded marks</Label>
                <Input id="sc-card-awarded" type="number" min={0} step="0.5" className="min-h-11 tabular-nums" value={awardedMarks} onChange={(e) => setAwardedMarks(Math.max(0, Number(e.target.value) || 0))} />
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="sc-card-remarks">Remarks</Label>
              <Textarea id="sc-card-remarks" rows={3} value={remarks} onChange={(e) => setRemarks(e.target.value)} />
            </div>
            <Button type="button" className="min-h-11 w-full" disabled={!studentId || !title.trim() || createMutation.isPending} onClick={() => createMutation.mutate()}>
              Save scorecard
            </Button>
          </CardContent>
        </Card>
      )}

      <Card className={canWrite ? 'lg:col-span-3' : 'lg:col-span-5'}>
        <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="text-base">Project, Practical &amp; Viva Scorecards</CardTitle>
            <CardDescription>Students can view only approved or locked scorecards.</CardDescription>
          </div>
          <select aria-label="Filter scorecards by kind" className={`${SELECT_CLS} w-40`} value={kindFilter} onChange={(e) => setKindFilter(e.target.value)}>
            <option value="">All kinds</option>
            <option value="project">Project</option>
            <option value="practical">Practical</option>
            <option value="viva">Viva</option>
          </select>
        </CardHeader>
        <CardContent>
          {query.isLoading ? (
            <EvaluationSkeleton rows={4} />
          ) : query.error ? (
            <ErrorNote error={query.error} onRetry={() => void query.refetch()} />
          ) : !query.data?.length ? (
            <EmptyState title="No scorecards recorded">Create a project, practical, or viva scorecard using the form.</EmptyState>
          ) : (
            <div className="overflow-x-auto rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Title</TableHead>
                    <TableHead>Student / Team</TableHead>
                    <TableHead>Kind</TableHead>
                    <TableHead className="text-right">Marks</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Updated</TableHead>
                    {canWrite && <TableHead className="text-right">Action</TableHead>}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {query.data.map((sc) => (
                    <TableRow key={sc.id}>
                      <TableCell className="font-medium">{sc.title}</TableCell>
                      <TableCell>
                        <div className="text-sm">{sc.studentName}</div>
                        {sc.teamLabel && <div className="text-xs text-muted-foreground">Team: {sc.teamLabel}</div>}
                      </TableCell>
                      <TableCell><Badge variant="outline">{sc.kind}</Badge></TableCell>
                      <TableCell className="text-right font-mono tabular-nums">{sc.awardedMarks} / {sc.totalMarks}</TableCell>
                      <TableCell><ScoreStatusBadge status={sc.status} /></TableCell>
                      <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{formatDateTime(sc.updatedAt)}</TableCell>
                      {canWrite && (
                        <TableCell className="text-right">
                          {sc.status !== 'approved' && sc.status !== 'locked' && (
                            <Button type="button" size="sm" variant="outline" className="min-h-9" onClick={() => approveMutation.mutate(sc.id)}>
                              Approve
                            </Button>
                          )}
                        </TableCell>
                      )}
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
