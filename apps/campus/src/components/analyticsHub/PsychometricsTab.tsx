import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/api/client';
import { EmptyState, ErrorNote, Stat } from '@/components/common';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { AnalyticsSkeleton, fmtNum, fmtPct } from './AnalyticsPrimitives';
import type { AnalyticsOptions, PsychometricsResponse, QuestionBankStatsResponse } from './types';

export function QuestionPsychometricsTab({ orgId, options }: { orgId: string; options: AnalyticsOptions }) {
  const [view, setView] = useState<'exam' | 'bank'>('exam');
  const [assignmentId, setAssignmentId] = useState(options.assignments[0]?.id ?? '');
  const [bankSearch, setBankSearch] = useState('');

  const psycho = useQuery({
    queryKey: ['analytics-v2-psychometrics', orgId, assignmentId],
    queryFn: () => api<PsychometricsResponse>(`/orgs/${orgId}/analytics-v2/assignments/${assignmentId}/psychometrics`),
    enabled: view === 'exam' && Boolean(assignmentId),
  });

  const bank = useQuery({
    queryKey: ['analytics-v2-bank-stats', orgId, bankSearch],
    queryFn: () =>
      api<QuestionBankStatsResponse>(
        `/orgs/${orgId}/analytics-v2/question-bank-stats${bankSearch.trim() ? `?search=${encodeURIComponent(bankSearch.trim())}` : ''}`,
      ),
    enabled: view === 'bank',
  });

  return (
    <div className="min-w-0 space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant={view === 'exam' ? 'default' : 'outline'}
          className="min-h-11"
          onClick={() => setView('exam')}
        >
          Exam Psychometrics
        </Button>
        <Button
          variant={view === 'bank' ? 'default' : 'outline'}
          className="min-h-11"
          onClick={() => setView('bank')}
        >
          Lifetime Question Bank Stats
        </Button>
      </div>

      {view === 'exam' ? (
        options.assignments.length === 0 ? (
          <EmptyState title="No assignments found">Publish an exam to inspect KR-20, Cronbach&apos;s alpha, and item discrimination.</EmptyState>
        ) : (
          <div className="space-y-4">
            <div className="w-full space-y-1.5 sm:w-96">
              <Label htmlFor="psycho-assignment">Exam Assignment</Label>
              <Select value={assignmentId} onValueChange={setAssignmentId}>
                <SelectTrigger id="psycho-assignment" className="min-h-11"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {options.assignments.map((a) => (
                    <SelectItem key={a.id} value={a.id}>{a.title}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {psycho.isLoading ? (
              <AnalyticsSkeleton />
            ) : psycho.error ? (
              <ErrorNote error={psycho.error} onRetry={() => void psycho.refetch()} />
            ) : psycho.data && (
              <>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <Stat label="Submitted / Assigned" value={<span className="tabular-nums">{psycho.data.summary.submitted}/{psycho.data.summary.assigned}</span>} hint={`Avg ${fmtPct(psycho.data.summary.average)} · Median ${fmtPct(psycho.data.summary.median)}`} />
                  <Stat label="High / Low" value={<span className="tabular-nums">{fmtPct(psycho.data.summary.highest)} / {fmtPct(psycho.data.summary.lowest)}</span>} />
                  <Stat label="KR-20 / Cronbach α" value={<span className="tabular-nums">{fmtNum(psycho.data.summary.kr20, 3)} / {fmtNum(psycho.data.summary.cronbachAlpha, 3)}</span>} hint="Requires n ≥ 2 & variance > 0" />
                  <Stat label="Eval Turnaround" value={<span className="tabular-nums">{psycho.data.summary.evalTurnaroundHours.mean !== null ? `${fmtNum(psycho.data.summary.evalTurnaroundHours.mean, 1)}h` : '—'}</span>} hint={`${psycho.data.summary.evalTurnaroundHours.count} graded pass(es)`} />
                </div>

                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">Item Analysis (Immutable Snapshot)</CardTitle>
                    <CardDescription>Source: {psycho.data.snapshotSource}. Upper/lower 27% discrimination, point-biserial, omission &amp; timing stats.</CardDescription>
                  </CardHeader>
                  <CardContent className="p-0">
                    {psycho.data.questions.length === 0 ? (
                      <p className="p-4 text-sm text-muted-foreground">No completed attempt snapshots recorded for this assignment yet.</p>
                    ) : (
                      <div className="overflow-x-auto">
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead>#</TableHead>
                              <TableHead>Question</TableHead>
                              <TableHead className="text-right">Difficulty (p)</TableHead>
                              <TableHead className="text-right">Facility</TableHead>
                              <TableHead className="text-right">Discrim (D)</TableHead>
                              <TableHead className="text-right">r_pb</TableHead>
                              <TableHead className="text-right">Omission</TableHead>
                              <TableHead className="text-right">Avg Time</TableHead>
                              <TableHead>Flags / Distractors</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {psycho.data.questions.map((q) => (
                              <TableRow key={q.questionId}>
                                <TableCell className="tabular-nums">{q.sortOrder}</TableCell>
                                <TableCell className="max-w-xs">
                                  <p className="truncate font-medium">{q.body}</p>
                                  <p className="text-xs text-muted-foreground">{q.type.toUpperCase()} · {q.marks}m{q.topic ? ` · ${q.topic}` : ''}</p>
                                </TableCell>
                                <TableCell className="text-right tabular-nums">{fmtNum(q.difficulty, 2)}</TableCell>
                                <TableCell className="text-right tabular-nums">{fmtNum(q.facility, 2)}</TableCell>
                                <TableCell className="text-right tabular-nums">{fmtNum(q.discrimination, 2)}</TableCell>
                                <TableCell className="text-right tabular-nums">{fmtNum(q.pointBiserial, 2)}</TableCell>
                                <TableCell className="text-right tabular-nums">{q.omissionRate !== null ? fmtPct(q.omissionRate * 100) : '—'}</TableCell>
                                <TableCell className="text-right tabular-nums">{q.responseTime.mean !== null ? `${fmtNum(q.responseTime.mean, 1)}s` : '—'}</TableCell>
                                <TableCell className="space-y-1">
                                  {q.flag && <Badge variant="warning">{q.flag}</Badge>}
                                  {q.distractors.length > 0 && (
                                    <div className="flex flex-wrap gap-1 text-[11px] tabular-nums text-muted-foreground">
                                      {q.distractors.map((d) => (
                                        <span key={d.optionId} className={d.isCorrect ? 'font-semibold text-success' : d.isNonFunctioning ? 'text-destructive' : ''}>
                                          {d.optionId}:{Math.round(d.share * 100)}%
                                        </span>
                                      ))}
                                    </div>
                                  )}
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </div>
                    )}
                  </CardContent>
                </Card>
              </>
            )}
          </div>
        )
      ) : (
        <div className="space-y-4">
          <div className="w-full space-y-1.5 sm:w-80">
            <Label htmlFor="bank-search">Search Question or Topic</Label>
            <Input id="bank-search" className="min-h-11" value={bankSearch} onChange={(e) => setBankSearch(e.target.value)} placeholder="Filter question text or topic..." />
          </div>
          {bank.isLoading ? (
            <AnalyticsSkeleton />
          ) : bank.error ? (
            <ErrorNote error={bank.error} onRetry={() => void bank.refetch()} />
          ) : !bank.data || bank.data.rows.length === 0 ? (
            <EmptyState title="No lifetime question statistics yet" />
          ) : (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Lifetime Question Bank Performance</CardTitle>
                <CardDescription>{bank.data.totalQuestionsTracked} tracked question(s) across completed exams.</CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Question</TableHead>
                        <TableHead className="text-right">Exams</TableHead>
                        <TableHead className="text-right">Dealt</TableHead>
                        <TableHead className="text-right">Correct %</TableHead>
                        <TableHead className="text-right">Omission</TableHead>
                        <TableHead className="text-right">Discrim (D)</TableHead>
                        <TableHead className="text-right">Avg Time</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {bank.data.rows.map((r) => (
                        <TableRow key={r.questionId}>
                          <TableCell className="max-w-sm">
                            <p className="truncate font-medium">{r.body}</p>
                            <p className="text-xs text-muted-foreground">{r.type.toUpperCase()}{r.topic ? ` · ${r.topic}` : ''}</p>
                          </TableCell>
                          <TableCell className="text-right tabular-nums">{r.examsUsed}</TableCell>
                          <TableCell className="text-right tabular-nums">{r.dealt}</TableCell>
                          <TableCell className="text-right tabular-nums">{fmtPct(r.correctPercent)}</TableCell>
                          <TableCell className="text-right tabular-nums">{r.omissionRate !== null ? fmtPct(r.omissionRate * 100) : '—'}</TableCell>
                          <TableCell className="text-right tabular-nums">{fmtNum(r.discrimination, 2)}</TableCell>
                          <TableCell className="text-right tabular-nums">{r.avgResponseSeconds !== null ? `${fmtNum(r.avgResponseSeconds, 1)}s` : '—'}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
