import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { api, del, post } from '@/api/client';
import { EmptyState, ErrorNote } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { AnalyticsSkeleton, fmtNum, fmtPct, LevelBadge } from './AnalyticsPrimitives';
import type { AnalyticsOptions, CiaComputeResponse, CiaScheme, CoAttainmentResponse, CourseOutcomeRow } from './types';

function parsePoInput(raw: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const part of raw.split(',')) {
    const [k, v] = part.split(':').map((s) => s.trim());
    const n = Number(v);
    if (k && Number.isFinite(n) && n >= 0 && n <= 3) out[k.toUpperCase()] = n;
  }
  return out;
}

export function CoPoAttainmentTab({ orgId, options, canEdit }: { orgId: string; options: AnalyticsOptions; canEdit: boolean }) {
  const qc = useQueryClient();
  const [subjectId, setSubjectId] = useState(options.subjects[0]?.id ?? '');
  const [code, setCode] = useState('CO1');
  const [description, setDescription] = useState('');
  const [targetPercent, setTargetPercent] = useState('60');
  const [poInput, setPoInput] = useState('PO1:3, PO2:2');

  const outcomes = useQuery({
    queryKey: ['analytics-v2-cos', orgId, subjectId],
    queryFn: () => api<{ outcomes: CourseOutcomeRow[] }>(`/orgs/${orgId}/analytics-v2/course-outcomes?subjectId=${subjectId}`),
    enabled: Boolean(subjectId),
  });

  const attainment = useQuery({
    queryKey: ['analytics-v2-co-attainment', orgId, subjectId],
    queryFn: () => api<CoAttainmentResponse>(`/orgs/${orgId}/analytics-v2/co-attainment?subjectId=${subjectId}`),
    enabled: Boolean(subjectId),
  });

  const saveCo = useMutation({
    mutationFn: () =>
      post(`/orgs/${orgId}/analytics-v2/course-outcomes`, {
        subjectId,
        code: code.trim(),
        description: description.trim(),
        targetPercent: Number(targetPercent) || 60,
        poMappings: parsePoInput(poInput),
      }),
    onSuccess: () => {
      setDescription('');
      void qc.invalidateQueries({ queryKey: ['analytics-v2-cos', orgId, subjectId] });
      void qc.invalidateQueries({ queryKey: ['analytics-v2-co-attainment', orgId, subjectId] });
    },
  });

  const removeCo = useMutation({
    mutationFn: (coId: string) => del(`/orgs/${orgId}/analytics-v2/course-outcomes/${coId}`),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['analytics-v2-cos', orgId, subjectId] });
      void qc.invalidateQueries({ queryKey: ['analytics-v2-co-attainment', orgId, subjectId] });
    },
  });

  if (options.subjects.length === 0) {
    return <EmptyState title="No subjects configured">Create subjects in Academic Structure before defining Course Outcomes.</EmptyState>;
  }

  return (
    <div className="min-w-0 space-y-5">
      <div className="w-full space-y-1.5 sm:w-80">
        <Label htmlFor="co-subject-select">Subject</Label>
        <Select value={subjectId} onValueChange={setSubjectId}>
          <SelectTrigger id="co-subject-select" className="min-h-11">
            <SelectValue placeholder="Choose a subject" />
          </SelectTrigger>
          <SelectContent>
            {options.subjects.map((s) => (
              <SelectItem key={s.id} value={s.id}>{s.code} · {s.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {canEdit && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Add or Update Course Outcome</CardTitle>
            <CardDescription>Map PO weights using comma-separated pairs (1 = Low, 2 = Medium, 3 = High).</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {saveCo.error && <ErrorNote error={saveCo.error} />}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="space-y-1">
                <Label htmlFor="co-code">CO Code</Label>
                <Input id="co-code" className="min-h-11" value={code} onChange={(e) => setCode(e.target.value)} placeholder="CO1" />
              </div>
              <div className="space-y-1">
                <Label htmlFor="co-target">Target %</Label>
                <Input id="co-target" type="number" min={0} max={100} className="min-h-11 tabular-nums" value={targetPercent} onChange={(e) => setTargetPercent(e.target.value)} />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label htmlFor="co-po-map">PO Mappings</Label>
                <Input id="co-po-map" className="min-h-11" value={poInput} onChange={(e) => setPoInput(e.target.value)} placeholder="PO1:3, PO2:2, PO3:1" />
              </div>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <div className="flex-1 space-y-1">
                <Label htmlFor="co-desc">Outcome Description</Label>
                <Input id="co-desc" className="min-h-11" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Analyze time complexity of sorting algorithms" />
              </div>
              <Button className="min-h-11" disabled={saveCo.isPending || !code.trim()} onClick={() => saveCo.mutate()}>
                <Plus className="mr-1.5 h-4 w-4" /> Save CO
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {attainment.isLoading || outcomes.isLoading ? (
        <AnalyticsSkeleton />
      ) : attainment.error ? (
        <ErrorNote error={attainment.error} onRetry={() => void attainment.refetch()} />
      ) : !attainment.data || attainment.data.courseOutcomes.length === 0 ? (
        <EmptyState title="No Course Outcomes defined for this subject">
          Add CO1–CO5 above and map exam questions to calculate CO/PO attainment automatically.
        </EmptyState>
      ) : (
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Direct Course Outcome (CO) Attainment</CardTitle>
              <CardDescription>
                Thresholds: Level 3 ≥ {attainment.data.thresholds.level3}%, Level 2 ≥ {attainment.data.thresholds.level2}%, Level 1 ≥ {attainment.data.thresholds.level1}%.
              </CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>CO</TableHead>
                      <TableHead>Description</TableHead>
                      <TableHead className="text-right">Questions</TableHead>
                      <TableHead className="text-right">Evaluated</TableHead>
                      <TableHead className="text-right">Target</TableHead>
                      <TableHead className="text-right">Avg Score</TableHead>
                      <TableHead className="text-right">Attainment</TableHead>
                      <TableHead>Level</TableHead>
                      {canEdit && <TableHead className="text-right">Action</TableHead>}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {attainment.data.courseOutcomes.map((co) => (
                      <TableRow key={co.coId}>
                        <TableCell className="font-semibold">{co.code}</TableCell>
                        <TableCell className="max-w-xs text-muted-foreground">{co.description || '—'}</TableCell>
                        <TableCell className="text-right tabular-nums">{co.mappedQuestions}</TableCell>
                        <TableCell className="text-right tabular-nums">{co.studentsAttained}/{co.studentsEvaluated}</TableCell>
                        <TableCell className="text-right tabular-nums">{fmtPct(co.targetPercent, 0)}</TableCell>
                        <TableCell className="text-right tabular-nums">{fmtPct(co.averageScorePercent)}</TableCell>
                        <TableCell className="text-right font-medium tabular-nums">{fmtPct(co.attainmentPercent)}</TableCell>
                        <TableCell><LevelBadge level={co.level} /></TableCell>
                        {canEdit && (
                          <TableCell className="text-right">
                            <Button
                              variant="ghost"
                              size="icon"
                              className="min-h-11 min-w-11"
                              aria-label={`Delete ${co.code}`}
                              disabled={removeCo.isPending}
                              onClick={() => removeCo.mutate(co.coId)}
                            >
                              <Trash2 className="h-4 w-4 text-destructive" />
                            </Button>
                          </TableCell>
                        )}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Program Outcome (PO) Roll-Up</CardTitle>
              <CardDescription>Weighted average of mapped Course Outcome attainment levels.</CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              {attainment.data.programOutcomes.length === 0 ? (
                <p className="p-4 text-sm text-muted-foreground">No PO mappings configured on the Course Outcomes above.</p>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>PO Code</TableHead>
                        <TableHead>Mapped COs (Weight)</TableHead>
                        <TableHead className="text-right">Attainment %</TableHead>
                        <TableHead>Weighted Level</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {attainment.data.programOutcomes.map((po) => (
                        <TableRow key={po.poCode}>
                          <TableCell className="font-semibold">{po.poCode}</TableCell>
                          <TableCell className="text-sm text-muted-foreground">
                            {po.mappedCos.map((m) => `${m.coCode} (${m.mappingLevel})`).join(', ')}
                          </TableCell>
                          <TableCell className="text-right tabular-nums">{fmtPct(po.attainmentPercent)}</TableCell>
                          <TableCell><LevelBadge level={po.weightedLevel} /></TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}

export function CiaTotalsTab({ orgId, options, canEdit }: { orgId: string; options: AnalyticsOptions; canEdit: boolean }) {
  const qc = useQueryClient();
  const [selectedSchemeId, setSelectedSchemeId] = useState('');
  const [schemeName, setSchemeName] = useState('');
  const [subjectId, setSubjectId] = useState(options.subjects[0]?.id ?? '');
  const [compLabel, setCompLabel] = useState('Internal 1');
  const [compWeight, setCompWeight] = useState('100');
  const [compMax, setCompMax] = useState('50');
  const [compAssignmentId, setCompAssignmentId] = useState(options.assignments[0]?.id ?? '');

  const schemes = useQuery({
    queryKey: ['analytics-v2-cia-schemes', orgId],
    queryFn: () => api<{ schemes: CiaScheme[] }>(`/orgs/${orgId}/analytics-v2/cia-schemes`),
  });

  const activeSchemeId = selectedSchemeId || schemes.data?.schemes[0]?.id || '';

  const computed = useQuery({
    queryKey: ['analytics-v2-cia-compute', orgId, activeSchemeId],
    queryFn: () => api<CiaComputeResponse>(`/orgs/${orgId}/analytics-v2/cia-schemes/${activeSchemeId}/compute`),
    enabled: Boolean(activeSchemeId),
  });

  const createScheme = useMutation({
    mutationFn: () =>
      post<CiaScheme>(`/orgs/${orgId}/analytics-v2/cia-schemes`, {
        subjectId,
        name: schemeName.trim(),
        components: [
          {
            label: compLabel.trim(),
            assignmentIds: compAssignmentId ? [compAssignmentId] : [],
            weightPercent: Number(compWeight) || 0,
            maxMarks: Number(compMax) || 1,
          },
        ],
      }),
    onSuccess: (created) => {
      setSchemeName('');
      setSelectedSchemeId(created.id);
      void qc.invalidateQueries({ queryKey: ['analytics-v2-cia-schemes', orgId] });
    },
  });

  return (
    <div className="min-w-0 space-y-5">
      {canEdit && options.subjects.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Create CIA Weighting Scheme</CardTitle>
            <CardDescription>Combine internal exam assignments with configurable weights and maximum marks.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {createScheme.error && <ErrorNote error={createScheme.error} />}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div className="space-y-1">
                <Label htmlFor="cia-subject">Subject</Label>
                <Select value={subjectId} onValueChange={setSubjectId}>
                  <SelectTrigger id="cia-subject" className="min-h-11"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {options.subjects.map((s) => (
                      <SelectItem key={s.id} value={s.id}>{s.code} · {s.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="cia-name">Scheme Name</Label>
                <Input id="cia-name" className="min-h-11" value={schemeName} onChange={(e) => setSchemeName(e.target.value)} placeholder="CIA 2026-27" />
              </div>
              <div className="space-y-1">
                <Label htmlFor="cia-asn">Linked Assignment</Label>
                <Select value={compAssignmentId} onValueChange={setCompAssignmentId}>
                  <SelectTrigger id="cia-asn" className="min-h-11"><SelectValue placeholder="Optional exam" /></SelectTrigger>
                  <SelectContent>
                    {options.assignments.map((a) => (
                      <SelectItem key={a.id} value={a.id}>{a.title}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="cia-label">Component Label</Label>
                <Input id="cia-label" className="min-h-11" value={compLabel} onChange={(e) => setCompLabel(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="cia-weight">Weight %</Label>
                <Input id="cia-weight" type="number" min={0} max={100} className="min-h-11 tabular-nums" value={compWeight} onChange={(e) => setCompWeight(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="cia-max">Max Marks</Label>
                <Input id="cia-max" type="number" min={1} className="min-h-11 tabular-nums" value={compMax} onChange={(e) => setCompMax(e.target.value)} />
              </div>
            </div>
            <Button className="min-h-11" disabled={createScheme.isPending || !schemeName.trim() || !compLabel.trim()} onClick={() => createScheme.mutate()}>
              <Plus className="mr-1.5 h-4 w-4" /> Create Scheme
            </Button>
          </CardContent>
        </Card>
      )}

      {schemes.isLoading ? (
        <AnalyticsSkeleton />
      ) : schemes.error ? (
        <ErrorNote error={schemes.error} onRetry={() => void schemes.refetch()} />
      ) : !schemes.data || schemes.data.schemes.length === 0 ? (
        <EmptyState title="No CIA schemes yet">Create a weighting scheme above to compute continuous internal assessment totals.</EmptyState>
      ) : (
        <div className="space-y-4">
          <div className="w-full space-y-1.5 sm:w-80">
            <Label htmlFor="cia-select">Active CIA Scheme</Label>
            <Select value={activeSchemeId} onValueChange={setSelectedSchemeId}>
              <SelectTrigger id="cia-select" className="min-h-11"><SelectValue /></SelectTrigger>
              <SelectContent>
                {schemes.data.schemes.map((sc) => (
                  <SelectItem key={sc.id} value={sc.id}>{sc.subjectCode} · {sc.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {computed.isLoading ? (
            <AnalyticsSkeleton />
          ) : computed.error ? (
            <ErrorNote error={computed.error} onRetry={() => void computed.refetch()} />
          ) : computed.data && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">{computed.data.scheme.name}</CardTitle>
                <CardDescription>
                  Components: {computed.data.scheme.components.map((c) => `${c.label} (${c.weightPercent}% / ${c.maxMarks})`).join(', ')}
                </CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                {computed.data.rows.length === 0 ? (
                  <p className="p-4 text-sm text-muted-foreground">No student attempts recorded yet for the linked assignments.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Roll</TableHead>
                          <TableHead>Student</TableHead>
                          {computed.data.scheme.components.map((c) => (
                            <TableHead key={c.label} className="text-right">{c.label}</TableHead>
                          ))}
                          <TableHead className="text-right">Weighted Total</TableHead>
                          <TableHead className="text-right">Normalized %</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {computed.data.rows.map((r) => (
                          <TableRow key={r.userId}>
                            <TableCell className="tabular-nums">{r.rollNumber || '—'}</TableCell>
                            <TableCell className="font-medium">{r.name || r.email || '—'}</TableCell>
                            {r.components.map((c) => (
                              <TableCell key={c.label} className="text-right tabular-nums">
                                {c.earnedMarks !== null ? `${fmtNum(c.earnedMarks, 1)} / ${c.maxMarks}` : '—'}
                              </TableCell>
                            ))}
                            <TableCell className="text-right font-semibold tabular-nums">
                              {fmtNum(r.totalWeightedScore)} / {fmtNum(r.configuredWeightPercent)}
                            </TableCell>
                            <TableCell className="text-right tabular-nums">{fmtPct(r.normalizedPercent)}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </CardContent>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
