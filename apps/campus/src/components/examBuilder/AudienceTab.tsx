import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { AlertTriangle, Plus, RefreshCw, Save, Trash2, Upload, UserPlus } from 'lucide-react';
import { api, del, post } from '@/api/client';
import { EmptyState, ErrorNote, Field, formatDateTime, Stat } from '@/components/common';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import {
  SELECT_CLS,
  type AudienceTargetType,
  type BuilderMeta,
  type EligiblePreview,
  type ExamDetail,
  type ExamRecord,
  type ExtendedEligibility,
  type SpecialAttemptCategory,
} from './types';

interface CsvUploadResult {
  dryRun: boolean;
  totalRows: number;
  matched: number;
  added: number;
  skippedDuplicates: number;
  unmatched: Array<{ line: number; value: string; reason: string }>;
}

export function AudienceTab({
  orgId,
  exam,
  meta,
  allExams,
  savingEligibility,
  onSaveEligibility,
  onChanged,
}: {
  orgId: string;
  exam: ExamDetail;
  meta: BuilderMeta | undefined;
  allExams: ExamRecord[];
  savingEligibility: boolean;
  onSaveEligibility: (eligibility: ExtendedEligibility) => void;
  onChanged: () => void;
}) {
  const qc = useQueryClient();
  const readonly = exam.examState === 'archived';

  // Add audience rule state
  const [targetType, setTargetType] = useState<AudienceTargetType>('batch');
  const [targetId, setTargetId] = useState('');
  const [include, setInclude] = useState(true);
  const [note, setNote] = useState('');

  // Bulk CSV upload state
  const [csvText, setCsvText] = useState('');
  const [csvInclude, setCsvInclude] = useState(true);
  const [csvResult, setCsvResult] = useState<CsvUploadResult | null>(null);

  // Extended eligibility state
  const el = exam.eligibility ?? {};
  const pc = el.placementCriteria ?? {};
  const [minCgpa, setMinCgpa] = useState(el.minCgpa !== undefined ? String(el.minCgpa) : '');
  const [maxBacklogs, setMaxBacklogs] = useState(el.maxBacklogs !== undefined ? String(el.maxBacklogs) : '');
  const [minTenth, setMinTenth] = useState(el.minTenth !== undefined ? String(el.minTenth) : '');
  const [minTwelfth, setMinTwelfth] = useState(el.minTwelfth !== undefined ? String(el.minTwelfth) : '');
  const [minAttendance, setMinAttendance] = useState(el.minAttendancePercent !== undefined ? String(el.minAttendancePercent) : '');
  const [minPrevScore, setMinPrevScore] = useState(el.minPreviousScore !== undefined ? String(el.minPreviousScore) : '');
  const [prevExamId, setPrevExamId] = useState(el.previousExamId ?? '');
  const [deptIds, setDeptIds] = useState<string[]>(el.departmentIds ?? []);
  const [reqCourses, setReqCourses] = useState<string[]>(el.requiredCourseIds ?? []);
  const [requireDriveReg, setRequireDriveReg] = useState(Boolean(pc.requireDriveRegistration));
  const [minPackageLpa, setMinPackageLpa] = useState(pc.minPackageLpa !== undefined ? String(pc.minPackageLpa) : '');

  // Special attempt form state
  const [saUserId, setSaUserId] = useState('');
  const [saCategory, setSaCategory] = useState<SpecialAttemptCategory>('absentee');
  const [saExtra, setSaExtra] = useState('1');
  const [saReason, setSaReason] = useState('');
  const [saOpens, setSaOpens] = useState('');
  const [saCloses, setSaCloses] = useState('');

  const preview = useQuery({
    queryKey: ['exam-eligible-preview', orgId, exam.id],
    queryFn: () => api<EligiblePreview>(`/orgs/${orgId}/exam-builder/exams/${exam.id}/eligible-preview`),
  });

  const addRule = useMutation({
    mutationFn: () =>
      post(`/orgs/${orgId}/exam-builder/exams/${exam.id}/audiences`, {
        targetType,
        targetId: targetType === 'org' ? null : targetId,
        include,
        note: note.trim() || null,
      }),
    onSuccess: () => {
      toast.success('Audience rule added');
      setTargetId('');
      setNote('');
      onChanged();
      qc.invalidateQueries({ queryKey: ['exam-eligible-preview', orgId, exam.id] });
    },
    onError: (e) => toast.error(e.message),
  });

  const removeRule = useMutation({
    mutationFn: (id: string) => del(`/orgs/${orgId}/exam-builder/exams/${exam.id}/audiences/${id}`),
    onSuccess: () => {
      toast.success('Rule removed');
      onChanged();
      qc.invalidateQueries({ queryKey: ['exam-eligible-preview', orgId, exam.id] });
    },
    onError: (e) => toast.error(e.message),
  });

  const uploadCsv = useMutation({
    mutationFn: (dryRun: boolean) =>
      post<CsvUploadResult>(`/orgs/${orgId}/exam-builder/exams/${exam.id}/audiences/csv`, {
        csv: csvText,
        include: csvInclude,
        dryRun,
      }),
    onSuccess: (res) => {
      setCsvResult(res);
      if (!res.dryRun) {
        toast.success(`Added ${res.added} candidate${res.added === 1 ? '' : 's'} from CSV`);
        onChanged();
        qc.invalidateQueries({ queryKey: ['exam-eligible-preview', orgId, exam.id] });
      }
    },
    onError: (e) => toast.error(e.message),
  });

  const addSpecial = useMutation({
    mutationFn: () =>
      post(`/orgs/${orgId}/exam-builder/exams/${exam.id}/special-attempts`, {
        userId: saUserId.trim(),
        category: saCategory,
        extraAttempts: Number(saExtra),
        reason: saReason.trim(),
        opensAt: saOpens ? new Date(saOpens).toISOString() : null,
        closesAt: saCloses ? new Date(saCloses).toISOString() : null,
      }),
    onSuccess: () => {
      toast.success('Special attempt granted');
      setSaUserId('');
      setSaReason('');
      setSaOpens('');
      setSaCloses('');
      onChanged();
      qc.invalidateQueries({ queryKey: ['exam-eligible-preview', orgId, exam.id] });
    },
    onError: (e) => toast.error(e.message),
  });

  const removeSpecial = useMutation({
    mutationFn: (id: string) => del(`/orgs/${orgId}/exam-builder/exams/${exam.id}/special-attempts/${id}`),
    onSuccess: () => {
      toast.success('Special attempt revoked');
      onChanged();
      qc.invalidateQueries({ queryKey: ['exam-eligible-preview', orgId, exam.id] });
    },
    onError: (e) => toast.error(e.message),
  });

  const sectionsList = (meta?.batches ?? []).flatMap((b) =>
    b.sections.map((s) => ({ id: s.id, label: `${b.name} · Section ${s.name}` }))
  );

  const handleSaveEligibility = (e: FormEvent) => {
    e.preventDefault();
    const num = (v: string) => (v.trim() === '' ? undefined : Number(v));
    const next: ExtendedEligibility = {};
    if (num(minCgpa) !== undefined) next.minCgpa = num(minCgpa);
    if (num(maxBacklogs) !== undefined) next.maxBacklogs = num(maxBacklogs);
    if (num(minTenth) !== undefined) next.minTenth = num(minTenth);
    if (num(minTwelfth) !== undefined) next.minTwelfth = num(minTwelfth);
    if (num(minAttendance) !== undefined) next.minAttendancePercent = num(minAttendance);
    if (num(minPrevScore) !== undefined) next.minPreviousScore = num(minPrevScore);
    if (prevExamId) next.previousExamId = prevExamId;
    if (deptIds.length) next.departmentIds = deptIds;
    if (reqCourses.length) next.requiredCourseIds = reqCourses;
    if (requireDriveReg || num(minPackageLpa) !== undefined || pc.driveId) {
      next.placementCriteria = {
        ...pc,
        ...(requireDriveReg ? { requireDriveRegistration: true } : {}),
        ...(num(minPackageLpa) !== undefined ? { minPackageLpa: num(minPackageLpa) } : {}),
      };
    }
    onSaveEligibility(next);
  };

  return (
    <div className="space-y-6">
      {/* Multi-target audience rules */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Audience Targeting (Include & Exclude)</CardTitle>
          <CardDescription>
            Target entire college, schools/departments, branches, semesters, batches, sections, or individual students. Exclude rules always override include rules. When no include rules exist, the primary batch is used.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {!readonly && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (targetType !== 'org' && !targetId) {
                  toast.error('Select a target first.');
                  return;
                }
                addRule.mutate();
              }}
              className="grid gap-3 rounded-lg border bg-muted/30 p-4 sm:grid-cols-2 lg:grid-cols-5"
            >
              <Field label="Action" htmlFor="aud-inc">
                <select id="aud-inc" className={SELECT_CLS} value={include ? 'include' : 'exclude'} onChange={(e) => setInclude(e.target.value === 'include')}>
                  <option value="include">Include</option>
                  <option value="exclude">Exclude</option>
                </select>
              </Field>
              <Field label="Target type" htmlFor="aud-type">
                <select id="aud-type" className={SELECT_CLS} value={targetType} onChange={(e) => { setTargetType(e.target.value as AudienceTargetType); setTargetId(''); }}>
                  <option value="org">Whole College</option>
                  <option value="department">Department / School</option>
                  <option value="branch">Branch</option>
                  <option value="semester">Semester</option>
                  <option value="batch">Batch</option>
                  <option value="section">Section</option>
                  <option value="user">Specific User UUID</option>
                </select>
              </Field>
              <Field label="Target" htmlFor="aud-target">
                {targetType === 'org' ? (
                  <Input id="aud-target" disabled className="min-h-11" value="Entire active student body" />
                ) : targetType === 'user' ? (
                  <Input id="aud-target" className="min-h-11" placeholder="Student UUID (or use CSV below)" value={targetId} onChange={(e) => setTargetId(e.target.value)} />
                ) : (
                  <select id="aud-target" required className={SELECT_CLS} value={targetId} onChange={(e) => setTargetId(e.target.value)}>
                    <option value="">Choose target…</option>
                    {targetType === 'department' && (meta?.departments ?? []).map((d) => <option key={d.id} value={d.id}>{d.code} — {d.name}</option>)}
                    {targetType === 'branch' && (meta?.departments ?? []).filter((d) => d.kind === 'branch').map((d) => <option key={d.id} value={d.id}>{d.code} — {d.name}</option>)}
                    {targetType === 'semester' && (meta?.semesters ?? []).map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                    {targetType === 'batch' && (meta?.batches ?? []).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                    {targetType === 'section' && sectionsList.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                  </select>
                )}
              </Field>
              <Field label="Note (optional)" htmlFor="aud-note">
                <Input id="aud-note" className="min-h-11" maxLength={300} placeholder="e.g. Debarred" value={note} onChange={(e) => setNote(e.target.value)} />
              </Field>
              <div className="flex items-end">
                <Button type="submit" className="min-h-11 w-full" disabled={addRule.isPending}>
                  <Plus className="mr-1.5 h-4 w-4" /> Add Rule
                </Button>
              </div>
            </form>
          )}

          {exam.audiences.length === 0 ? (
            <EmptyState title="No custom audience rules">
              Currently targeting primary batch <strong>{exam.batchName}</strong>{exam.sectionName ? ` · Section ${exam.sectionName}` : ''}.
            </EmptyState>
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full text-sm">
                <thead className="border-b bg-muted/40 text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Rule</th>
                    <th className="px-4 py-2.5 font-medium">Type</th>
                    <th className="px-4 py-2.5 font-medium">Target</th>
                    <th className="px-4 py-2.5 font-medium">Source</th>
                    <th className="px-4 py-2.5" />
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {exam.audiences.map((a) => (
                    <tr key={a.id}>
                      <td className="px-4 py-2.5"><Badge variant={a.include ? 'success' : 'destructive'}>{a.include ? 'Include' : 'Exclude'}</Badge></td>
                      <td className="px-4 py-2.5 capitalize text-muted-foreground">{a.targetType}</td>
                      <td className="px-4 py-2.5 font-medium">
                        {a.targetLabel}
                        {a.note && <span className="ml-2 text-xs font-normal text-muted-foreground">({a.note})</span>}
                      </td>
                      <td className="px-4 py-2.5 text-xs uppercase text-muted-foreground">{a.source}</td>
                      <td className="px-4 py-2.5 text-right">
                        {!readonly && (
                          <Button type="button" variant="ghost" size="icon" className="min-h-11 min-w-11" aria-label={`Remove rule for ${a.targetLabel}`} onClick={() => removeRule.mutate(a.id)}>
                            <Trash2 className="h-4 w-4 text-muted-foreground" />
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Bulk CSV Candidate Upload */}
      {!readonly && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg"><Upload className="h-4 w-4" /> Bulk Candidate CSV Upload</CardTitle>
            <CardDescription>Paste CSV with headers containing <code>email</code>, <code>rollNumber</code>, or <code>registrationNumber</code>.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="file"
                  accept=".csv,text/csv"
                  aria-label="Upload candidate CSV file"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (f) setCsvText(await f.text());
                  }}
                />
              </label>
              <select aria-label="CSV rule action" className="min-h-11 rounded-md border bg-background px-3 text-sm" value={csvInclude ? 'include' : 'exclude'} onChange={(e) => setCsvInclude(e.target.value === 'include')}>
                <option value="include">Add as Include rules</option>
                <option value="exclude">Add as Exclude rules</option>
              </select>
            </div>
            <Textarea
              aria-label="Candidate CSV content"
              rows={4}
              placeholder={'email,rollNumber\nalice@college.edu,CS2026-001\nbob@college.edu,CS2026-002'}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
            />
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" className="min-h-11" disabled={!csvText.trim() || uploadCsv.isPending} onClick={() => uploadCsv.mutate(true)}>
                Preview Matches
              </Button>
              <Button type="button" className="min-h-11" disabled={!csvText.trim() || uploadCsv.isPending} onClick={() => uploadCsv.mutate(false)}>
                Apply CSV
              </Button>
            </div>
            {csvResult && (
              <div className="rounded-md border bg-muted/30 p-3 text-sm" role="status">
                <p>
                  {csvResult.dryRun ? 'Dry-run preview: ' : 'Applied: '}
                  <strong>{csvResult.matched}</strong> matched of {csvResult.totalRows} row(s)
                  {!csvResult.dryRun && <> · <strong>{csvResult.added}</strong> added · {csvResult.skippedDuplicates} duplicates skipped</>}
                </p>
                {csvResult.unmatched.length > 0 && (
                  <ul className="mt-2 list-disc space-y-0.5 pl-5 text-xs text-destructive">
                    {csvResult.unmatched.slice(0, 10).map((u) => (
                      <li key={`${u.line}-${u.value}`}>Line {u.line} ({u.value}): {u.reason}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Extended Eligibility Criteria */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Eligibility Criteria</CardTitle>
          <CardDescription>Gate exam access by CGPA, backlogs, board percentages, prerequisite courses, previous exam score, or placement criteria.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSaveEligibility} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Field label="Minimum CGPA" htmlFor="el-min-cgpa">
                <Input id="el-min-cgpa" type="number" step="0.1" min={0} max={10} disabled={readonly} className="min-h-11" value={minCgpa} onChange={(e) => setMinCgpa(e.target.value)} />
              </Field>
              <Field label="Max active backlogs" htmlFor="el-max-backlogs">
                <Input id="el-max-backlogs" type="number" min={0} max={100} disabled={readonly} className="min-h-11" value={maxBacklogs} onChange={(e) => setMaxBacklogs(e.target.value)} />
              </Field>
              <Field label="Minimum 10th %" htmlFor="el-min-10">
                <Input id="el-min-10" type="number" step="0.1" min={0} max={100} disabled={readonly} className="min-h-11" value={minTenth} onChange={(e) => setMinTenth(e.target.value)} />
              </Field>
              <Field label="Minimum 12th %" htmlFor="el-min-12">
                <Input id="el-min-12" type="number" step="0.1" min={0} max={100} disabled={readonly} className="min-h-11" value={minTwelfth} onChange={(e) => setMinTwelfth(e.target.value)} />
              </Field>
              <Field label="Min attendance %" htmlFor="el-min-att" hint="Flagged as unverified until attendance records are loaded.">
                <Input id="el-min-att" type="number" step="0.1" min={0} max={100} disabled={readonly} className="min-h-11" value={minAttendance} onChange={(e) => setMinAttendance(e.target.value)} />
              </Field>
              <Field label="Min previous score %" htmlFor="el-min-prev">
                <Input id="el-min-prev" type="number" step="0.1" min={0} max={100} disabled={readonly} className="min-h-11" value={minPrevScore} onChange={(e) => setMinPrevScore(e.target.value)} />
              </Field>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Previous exam (optional)" htmlFor="el-prev-exam">
                <select id="el-prev-exam" disabled={readonly} className={SELECT_CLS} value={prevExamId} onChange={(e) => setPrevExamId(e.target.value)}>
                  <option value="">Use student average across all exams</option>
                  {allExams.filter((x) => x.id !== exam.id).map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}
                </select>
              </Field>
              <Field label="Placement min package (LPA, optional)" htmlFor="el-pkg">
                <Input id="el-pkg" type="number" step="0.5" min={0} disabled={readonly} className="min-h-11" value={minPackageLpa} onChange={(e) => setMinPackageLpa(e.target.value)} />
              </Field>
            </div>

            {(meta?.departments ?? []).length > 0 && (
              <fieldset className="space-y-2">
                <legend className="text-sm font-medium">Allowed departments (none selected = any)</legend>
                <div className="flex flex-wrap gap-3 text-sm">
                  {meta!.departments.map((d) => (
                    <label key={d.id} className="flex min-h-11 items-center gap-2 rounded-md border px-3 py-1.5">
                      <input
                        type="checkbox"
                        disabled={readonly}
                        checked={deptIds.includes(d.id)}
                        onChange={(e) => setDeptIds((prev) => (e.target.checked ? [...prev, d.id] : prev.filter((x) => x !== d.id)))}
                      />
                      <span>{d.code}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
            )}

            {(meta?.courses ?? []).length > 0 && (
              <fieldset className="space-y-2">
                <legend className="text-sm font-medium">Required completed courses</legend>
                <div className="flex flex-wrap gap-3 text-sm">
                  {meta!.courses.map((c) => (
                    <label key={c.id} className="flex min-h-11 items-center gap-2 rounded-md border px-3 py-1.5">
                      <input
                        type="checkbox"
                        disabled={readonly}
                        checked={reqCourses.includes(c.id)}
                        onChange={(e) => setReqCourses((prev) => (e.target.checked ? [...prev, c.id] : prev.filter((x) => x !== c.id)))}
                      />
                      <span>{c.title}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
            )}

            <div className="flex items-center justify-between gap-4 rounded-md border p-3">
              <label htmlFor="el-drive-reg" className="text-sm">
                <span className="font-medium">Require placement drive registration</span>
                <br />
                <span className="text-xs text-muted-foreground">When linked to a placement drive, only registered candidates qualify.</span>
              </label>
              <Switch id="el-drive-reg" disabled={readonly} checked={requireDriveReg} onCheckedChange={setRequireDriveReg} />
            </div>

            {!readonly && (
              <div className="flex justify-end">
                <Button type="submit" className="min-h-11" disabled={savingEligibility}>
                  <Save className="mr-2 h-4 w-4" /> {savingEligibility ? 'Saving…' : 'Save Eligibility Rules'}
                </Button>
              </div>
            )}
          </form>
        </CardContent>
      </Card>

      {/* Live Eligible Preview */}
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="text-lg">Eligible Candidates Preview</CardTitle>
            <CardDescription>Live evaluation of audience rules, exclusions, academic records, prerequisite courses, and prior scores.</CardDescription>
          </div>
          <Button type="button" variant="outline" className="min-h-11" onClick={() => void preview.refetch()} disabled={preview.isFetching}>
            <RefreshCw className={`mr-2 h-4 w-4 ${preview.isFetching ? 'animate-spin' : ''}`} /> Refresh
          </Button>
        </CardHeader>
        <CardContent className="space-y-4">
          {preview.error && <ErrorNote error={preview.error} onRetry={() => void preview.refetch()} />}
          {preview.isLoading && (
            <div className="grid gap-3 sm:grid-cols-4">
              {[0, 1, 2, 3].map((i) => <div key={i} className="h-20 animate-pulse rounded-lg bg-muted" />)}
            </div>
          )}
          {preview.data && (
            <>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <Stat label="Matched" value={preview.data.summary.totalMatched} />
                <Stat label="Eligible" value={preview.data.summary.eligible} />
                <Stat label="Ineligible" value={preview.data.summary.ineligible} tone={preview.data.summary.ineligible > 0 ? 'warning' : undefined} />
                <Stat label="Excluded" value={preview.data.summary.excluded} />
              </div>

              {preview.data.unverifiedCriteria.length > 0 && (
                <div className="rounded-md border border-warning/40 bg-warning/10 p-3 text-sm text-foreground" role="note">
                  <p className="flex items-center gap-2 font-medium"><AlertTriangle className="h-4 w-4 text-warning" /> Unverified criteria</p>
                  <ul className="mt-1 list-disc pl-5 text-xs text-muted-foreground">
                    {preview.data.unverifiedCriteria.map((msg) => <li key={msg}>{msg}</li>)}
                  </ul>
                </div>
              )}

              {preview.data.students.length === 0 ? (
                <EmptyState title="No candidates match yet">Add audience rules or enroll students in the primary batch.</EmptyState>
              ) : (
                <div className="max-h-80 overflow-auto rounded-lg border">
                  <table className="w-full text-sm">
                    <thead className="sticky top-0 border-b bg-muted text-left text-xs uppercase tracking-wide text-muted-foreground">
                      <tr>
                        <th className="px-4 py-2 font-medium">Student</th>
                        <th className="px-4 py-2 font-medium">Roll #</th>
                        <th className="px-4 py-2 font-medium">CGPA</th>
                        <th className="px-4 py-2 font-medium">Status</th>
                        <th className="px-4 py-2 font-medium">Details</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {preview.data.students.map((s) => (
                        <tr key={s.userId}>
                          <td className="px-4 py-2">
                            <p className="font-medium">{s.name ?? 'Unnamed'}</p>
                            <p className="text-xs text-muted-foreground">{s.email}</p>
                          </td>
                          <td className="px-4 py-2 tabular">{s.rollNumber ?? '—'}</td>
                          <td className="px-4 py-2 tabular">{s.cgpa ?? '—'}</td>
                          <td className="px-4 py-2">
                            <Badge variant={s.status === 'eligible' ? 'success' : s.status === 'excluded' ? 'destructive' : 'warning'}>{s.status}</Badge>
                          </td>
                          <td className="px-4 py-2 text-xs text-muted-foreground">{s.reasons.length ? s.reasons.join('; ') : `Via ${s.source}`}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>

      {/* Special Attempts (Absentees / Retests / Improvement) */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg"><UserPlus className="h-4 w-4" /> Special Attempts (Absentees & Retests)</CardTitle>
          <CardDescription>Grant extra attempts or extended windows to individual students for absenteeism, medical leave, technical failure, or grade improvement.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {!readonly && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!saUserId.trim() || saReason.trim().length < 3) {
                  toast.error('Provide a student UUID and a reason (at least 3 characters).');
                  return;
                }
                addSpecial.mutate();
              }}
              className="grid gap-3 rounded-lg border bg-muted/30 p-4 sm:grid-cols-2 lg:grid-cols-3"
            >
              <Field label="Student UUID" htmlFor="sa-user">
                <Input id="sa-user" required className="min-h-11" value={saUserId} onChange={(e) => setSaUserId(e.target.value)} placeholder="Select or paste UUID" />
              </Field>
              <Field label="Category" htmlFor="sa-cat">
                <select id="sa-cat" className={SELECT_CLS} value={saCategory} onChange={(e) => setSaCategory(e.target.value as SpecialAttemptCategory)}>
                  <option value="absentee">Absentee</option>
                  <option value="retest">Retest</option>
                  <option value="improvement">Improvement</option>
                  <option value="supplementary">Supplementary</option>
                  <option value="medical">Medical</option>
                  <option value="technical">Technical issue</option>
                  <option value="other">Other</option>
                </select>
              </Field>
              <Field label="Extra attempts" htmlFor="sa-extra">
                <Input id="sa-extra" type="number" min={1} max={10} required className="min-h-11" value={saExtra} onChange={(e) => setSaExtra(e.target.value)} />
              </Field>
              <Field label="Custom opens (optional)" htmlFor="sa-opens">
                <Input id="sa-opens" type="datetime-local" className="min-h-11" value={saOpens} onChange={(e) => setSaOpens(e.target.value)} />
              </Field>
              <Field label="Custom closes (optional)" htmlFor="sa-closes">
                <Input id="sa-closes" type="datetime-local" className="min-h-11" value={saCloses} onChange={(e) => setSaCloses(e.target.value)} />
              </Field>
              <Field label="Reason" htmlFor="sa-reason">
                <Input id="sa-reason" required minLength={3} maxLength={500} className="min-h-11" value={saReason} onChange={(e) => setSaReason(e.target.value)} placeholder="Approved medical certificate" />
              </Field>
              <div className="sm:col-span-2 lg:col-span-3 flex justify-end">
                <Button type="submit" className="min-h-11" disabled={addSpecial.isPending}>Grant Special Attempt</Button>
              </div>
            </form>
          )}

          {exam.specialAttempts.length === 0 ? (
            <EmptyState title="No special attempts granted">Individual absentee/retest exceptions will appear here.</EmptyState>
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full text-sm">
                <thead className="border-b bg-muted/40 text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2 font-medium">Student</th>
                    <th className="px-4 py-2 font-medium">Category</th>
                    <th className="px-4 py-2 font-medium">Extra</th>
                    <th className="px-4 py-2 font-medium">Window</th>
                    <th className="px-4 py-2 font-medium">Reason</th>
                    <th className="px-4 py-2" />
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {exam.specialAttempts.map((sa) => (
                    <tr key={sa.id}>
                      <td className="px-4 py-2 font-medium">{sa.userName ?? sa.userId}</td>
                      <td className="px-4 py-2"><Badge variant="outline" className="capitalize">{sa.category}</Badge></td>
                      <td className="px-4 py-2 tabular">+{sa.extraAttempts}</td>
                      <td className="whitespace-nowrap px-4 py-2 text-xs text-muted-foreground">
                        {sa.opensAt || sa.closesAt ? `${formatDateTime(sa.opensAt)} – ${formatDateTime(sa.closesAt)}` : 'Exam window'}
                      </td>
                      <td className="px-4 py-2 text-xs text-muted-foreground">{sa.reason}</td>
                      <td className="px-4 py-2 text-right">
                        {!readonly && (
                          <Button type="button" variant="ghost" size="icon" className="min-h-11 min-w-11" aria-label={`Revoke special attempt for ${sa.userName ?? sa.userId}`} onClick={() => removeSpecial.mutate(sa.id)}>
                            <Trash2 className="h-4 w-4 text-muted-foreground" />
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
