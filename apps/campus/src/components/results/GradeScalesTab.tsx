import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Pencil, Plus, Star, Trash2 } from 'lucide-react';
import { api, patch, post } from '@/api/client';
import { EmptyState, ErrorNote, Field, Loading } from '@/components/common';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { CBCS_10_BANDS, GPA_4_BANDS } from './ResultsPrimitives';
import type { GradeBand, GradeScale } from './types';

export function GradeScalesTab({ orgId, canWrite }: { orgId: string; canWrite: boolean }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<GradeScale | null>(null);
  const [name, setName] = useState('');
  const [isDefault, setIsDefault] = useState(false);
  const [bands, setBands] = useState<GradeBand[]>(CBCS_10_BANDS);

  const scales = useQuery({
    queryKey: ['results-grade-scales', orgId],
    queryFn: () => api<GradeScale[]>(`/orgs/${orgId}/results/grade-scales`),
  });

  const save = useMutation({
    mutationFn: () => {
      const payload = { name: name.trim(), isDefault, bands };
      return editing
        ? patch<GradeScale>(`/orgs/${orgId}/results/grade-scales/${editing.id}`, payload)
        : post<GradeScale>(`/orgs/${orgId}/results/grade-scales`, payload);
    },
    onSuccess: () => {
      toast.success(editing ? 'Grade scale updated' : 'Grade scale created');
      setOpen(false);
      setEditing(null);
      void qc.invalidateQueries({ queryKey: ['results-grade-scales', orgId] });
      void qc.invalidateQueries({ queryKey: ['results-options', orgId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const setDefaultScale = useMutation({
    mutationFn: (scaleId: string) => patch<GradeScale>(`/orgs/${orgId}/results/grade-scales/${scaleId}`, { isDefault: true }),
    onSuccess: () => {
      toast.success('Default grade scale updated');
      void qc.invalidateQueries({ queryKey: ['results-grade-scales', orgId] });
      void qc.invalidateQueries({ queryKey: ['results-options', orgId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  function openCreate() {
    setEditing(null);
    setName('');
    setIsDefault((scales.data?.length ?? 0) === 0);
    setBands(CBCS_10_BANDS.map((b) => ({ ...b })));
    setOpen(true);
  }

  function openEdit(s: GradeScale) {
    setEditing(s);
    setName(s.name);
    setIsDefault(s.isDefault);
    setBands(s.bands.map((b) => ({ ...b })));
    setOpen(true);
  }

  function updateBand(idx: number, field: keyof GradeBand, value: string | number | boolean) {
    setBands((prev) => prev.map((b, i) => (i === idx ? { ...b, [field]: value } : b)));
  }

  if (scales.isLoading) return <Loading />;
  if (scales.error) return <ErrorNote error={scales.error} onRetry={() => void scales.refetch()} />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">Institutional grade scales</h2>
          <p className="text-sm text-muted-foreground">Configure letter grades, percentage cut-offs, grade points, and pass/fail bands used for result computation.</p>
        </div>
        {canWrite && (
          <Button onClick={openCreate}>
            <Plus className="mr-2 h-4 w-4" /> New grade scale
          </Button>
        )}
      </div>

      {!scales.data?.length ? (
        <EmptyState
          title="No grade scales configured"
          action={canWrite ? <Button onClick={openCreate}>Create grade scale</Button> : undefined}
        >
          Create a 10-point CBCS or custom institutional grading scale. Until one is saved, computations fall back to standard CBCS 10-point bands.
        </EmptyState>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {scales.data.map((scale) => (
            <Card key={scale.id}>
              <CardHeader className="flex flex-row items-start justify-between gap-2 space-y-0 pb-3">
                <div className="min-w-0">
                  <CardTitle className="flex flex-wrap items-center gap-2 text-base font-semibold">
                    <span>{scale.name}</span>
                    {scale.isDefault && <Badge variant="success">Default</Badge>}
                  </CardTitle>
                  <p className="mt-1 text-xs text-muted-foreground">{scale.bands.length} bands configured</p>
                </div>
                {canWrite && (
                  <div className="flex shrink-0 items-center gap-1">
                    {!scale.isDefault && (
                      <Button size="sm" variant="outline" onClick={() => setDefaultScale.mutate(scale.id)} disabled={setDefaultScale.isPending}>
                        <Star className="mr-1.5 h-3.5 w-3.5" /> Set default
                      </Button>
                    )}
                    <Button size="sm" variant="ghost" onClick={() => openEdit(scale)} aria-label={`Edit ${scale.name}`}>
                      <Pencil className="h-4 w-4" />
                    </Button>
                  </div>
                )}
              </CardHeader>
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Grade</TableHead>
                      <TableHead>Range (%)</TableHead>
                      <TableHead>Points</TableHead>
                      <TableHead>Outcome</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {scale.bands.map((b, i) => (
                      <TableRow key={`${scale.id}-${i}`}>
                        <TableCell className="font-semibold">{b.grade}</TableCell>
                        <TableCell className="tabular">{b.minPercent}–{b.maxPercent}%</TableCell>
                        <TableCell className="tabular">{b.gradePoint}</TableCell>
                        <TableCell>
                          <Badge variant={b.pass ? 'success' : 'destructive'}>{b.pass ? 'Pass' : 'Fail'}</Badge>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit grade scale' : 'Create grade scale'}</DialogTitle>
            <DialogDescription>Define non-overlapping percentage bands and pass/fail status.</DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <Field label="Scale name" htmlFor="gs-name">
              <Input id="gs-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. CBCS 10-Point (2026)" />
            </Field>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="flex items-center gap-2 text-sm">
                <Checkbox checked={isDefault} onCheckedChange={(v) => setIsDefault(v === true)} />
                Use as default scale for this college
              </label>
              <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" variant="outline" onClick={() => setBands(CBCS_10_BANDS.map((b) => ({ ...b })))}>
                  Load 10-pt CBCS
                </Button>
                <Button type="button" size="sm" variant="outline" onClick={() => setBands(GPA_4_BANDS.map((b) => ({ ...b })))}>
                  Load 4-pt GPA
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setBands((prev) => [...prev, { grade: 'P', minPercent: 0, maxPercent: 100, gradePoint: 0, pass: true }])}
                >
                  <Plus className="mr-1 h-3.5 w-3.5" /> Add band
                </Button>
              </div>
            </div>

            <div className="overflow-x-auto rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Grade</TableHead>
                    <TableHead>Min %</TableHead>
                    <TableHead>Max %</TableHead>
                    <TableHead>Point</TableHead>
                    <TableHead>Pass</TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {bands.map((b, i) => (
                    <TableRow key={i}>
                      <TableCell>
                        <Input value={b.grade} onChange={(e) => updateBand(i, 'grade', e.target.value)} className="h-9 w-20" aria-label="Grade" />
                      </TableCell>
                      <TableCell>
                        <Input type="number" step="0.01" min={0} max={100} value={b.minPercent} onChange={(e) => updateBand(i, 'minPercent', Number(e.target.value))} className="h-9 w-20 tabular" aria-label="Min percent" />
                      </TableCell>
                      <TableCell>
                        <Input type="number" step="0.01" min={0} max={100} value={b.maxPercent} onChange={(e) => updateBand(i, 'maxPercent', Number(e.target.value))} className="h-9 w-20 tabular" aria-label="Max percent" />
                      </TableCell>
                      <TableCell>
                        <Input type="number" step="0.01" min={0} max={100} value={b.gradePoint} onChange={(e) => updateBand(i, 'gradePoint', Number(e.target.value))} className="h-9 w-20 tabular" aria-label="Grade point" />
                      </TableCell>
                      <TableCell>
                        <Checkbox checked={b.pass} onCheckedChange={(v) => updateBand(i, 'pass', v === true)} aria-label="Passing band" />
                      </TableCell>
                      <TableCell>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={bands.length <= 1}
                          onClick={() => setBands((prev) => prev.filter((_, idx) => idx !== i))}
                          aria-label="Remove band"
                        >
                          <Trash2 className="h-4 w-4 text-muted-foreground" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button onClick={() => save.mutate()} disabled={!name.trim() || save.isPending}>
              {save.isPending ? 'Saving…' : editing ? 'Save changes' : 'Create scale'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
