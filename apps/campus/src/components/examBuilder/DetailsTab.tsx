import { useEffect, useState, type FormEvent } from 'react';
import { Save, Users } from 'lucide-react';
import { Field, toLocalInput } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { EXAM_TYPE_OPTIONS, SELECT_CLS, type BuilderMeta, type ExamDetail, type ExamMode, type ExamPreset, type ExamPresetDef, type ExamRecord, type ExamType, type ExamVisibility } from './types';

export function DetailsTab({
  exam,
  meta,
  presets,
  allExams,
  saving,
  onSave,
}: {
  exam: ExamDetail;
  meta: BuilderMeta | undefined;
  presets: ExamPresetDef[];
  allExams: ExamRecord[];
  saving: boolean;
  onSave: (patch: Record<string, unknown>) => void;
}) {
  const [title, setTitle] = useState(exam.title);
  const [description, setDescription] = useState(exam.description ?? '');
  const [instructions, setInstructions] = useState(exam.instructions ?? '');
  const [preset, setPreset] = useState<ExamPreset>(exam.preset);
  const [examType, setExamType] = useState<string>(exam.examType ?? '');
  const [testId, setTestId] = useState(exam.testId);
  const [batchId, setBatchId] = useState(exam.batchId);
  const [sectionId, setSectionId] = useState(exam.sectionId ?? '');
  const [academicYearId, setAcademicYearId] = useState(exam.academicYearId ?? '');
  const [semesterId, setSemesterId] = useState(exam.semesterId ?? '');
  const [departmentId, setDepartmentId] = useState(exam.departmentId ?? '');
  const [subjectId, setSubjectId] = useState(exam.subjectId ?? '');
  const [courseId, setCourseId] = useState(exam.courseId ?? '');
  const [assignedFacultyId, setAssignedFacultyId] = useState(exam.assignedFacultyId ?? '');
  const [parentExamId, setParentExamId] = useState(exam.parentExamId ?? '');
  const [opensAt, setOpensAt] = useState(toLocalInput(new Date(exam.opensAt)));
  const [closesAt, setClosesAt] = useState(toLocalInput(new Date(exam.closesAt)));
  const [durationMinutes, setDurationMinutes] = useState(exam.durationMinutes ? String(exam.durationMinutes) : '');
  const [passingMarks, setPassingMarks] = useState(exam.passingMarks !== null ? String(exam.passingMarks) : '');
  const [maxAttempts, setMaxAttempts] = useState(String(exam.maxAttempts));
  const [language, setLanguage] = useState(exam.language);
  const [mode, setMode] = useState<ExamMode>(exam.mode);
  const [visibility, setVisibility] = useState<ExamVisibility>(exam.visibility);
  const [paperVersions, setPaperVersions] = useState(String(exam.paperVersions));
  const [isGroupExam, setIsGroupExam] = useState(exam.isGroupExam);
  const [groupSize, setGroupSize] = useState(exam.groupSize ? String(exam.groupSize) : '2');
  const [teamSubmission, setTeamSubmission] = useState(Boolean(exam.groupConfig?.teamSubmission));
  const [leaderSubmits, setLeaderSubmits] = useState(Boolean(exam.groupConfig?.leaderSubmits));
  const [sharedGrading, setSharedGrading] = useState(Boolean(exam.groupConfig?.sharedGrading));
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    setTitle(exam.title);
    setDescription(exam.description ?? '');
    setInstructions(exam.instructions ?? '');
    setPreset(exam.preset);
    setExamType(exam.examType ?? '');
    setTestId(exam.testId);
    setBatchId(exam.batchId);
    setSectionId(exam.sectionId ?? '');
    setAcademicYearId(exam.academicYearId ?? '');
    setSemesterId(exam.semesterId ?? '');
    setDepartmentId(exam.departmentId ?? '');
    setSubjectId(exam.subjectId ?? '');
    setCourseId(exam.courseId ?? '');
    setAssignedFacultyId(exam.assignedFacultyId ?? '');
    setParentExamId(exam.parentExamId ?? '');
    setOpensAt(toLocalInput(new Date(exam.opensAt)));
    setClosesAt(toLocalInput(new Date(exam.closesAt)));
    setDurationMinutes(exam.durationMinutes ? String(exam.durationMinutes) : '');
    setPassingMarks(exam.passingMarks !== null ? String(exam.passingMarks) : '');
    setMaxAttempts(String(exam.maxAttempts));
    setLanguage(exam.language);
    setMode(exam.mode);
    setVisibility(exam.visibility);
    setPaperVersions(String(exam.paperVersions));
    setIsGroupExam(exam.isGroupExam);
    setGroupSize(exam.groupSize ? String(exam.groupSize) : '2');
    setTeamSubmission(Boolean(exam.groupConfig?.teamSubmission));
    setLeaderSubmits(Boolean(exam.groupConfig?.leaderSubmits));
    setSharedGrading(Boolean(exam.groupConfig?.sharedGrading));
  }, [exam]);

  const readonly = exam.examState === 'archived';
  const semesters = (meta?.semesters ?? []).filter((s) => !academicYearId || s.academicYearId === academicYearId);
  const batchSections = (meta?.batches ?? []).find((b) => b.id === batchId)?.sections ?? [];

  const applyPreset = (nextPreset: ExamPreset) => {
    setPreset(nextPreset);
    const def = presets.find((p) => p.id === nextPreset)?.defaults;
    if (!def) return;
    setExamType(def.examType);
    setMode(def.mode);
    setMaxAttempts(String(def.maxAttempts));
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (title.trim().length < 3) {
      setValidationError('Exam title must be at least 3 characters.');
      return;
    }
    if (new Date(closesAt) <= new Date(opensAt)) {
      setValidationError('Closing date/time must be after opening date/time.');
      return;
    }
    if (isGroupExam && Number(groupSize) < 2) {
      setValidationError('Group exams require a group size of at least 2.');
      return;
    }
    setValidationError(null);
    onSave({
      title: title.trim(),
      description: description.trim() || null,
      instructions: instructions.trim() || null,
      preset,
      examType: (examType || null) as ExamType | null,
      testId,
      batchId,
      sectionId: sectionId || null,
      academicYearId: academicYearId || null,
      semesterId: semesterId || null,
      departmentId: departmentId || null,
      subjectId: subjectId || null,
      courseId: courseId || null,
      assignedFacultyId: assignedFacultyId || null,
      parentExamId: parentExamId || null,
      opensAt: new Date(opensAt).toISOString(),
      closesAt: new Date(closesAt).toISOString(),
      durationMinutes: durationMinutes ? Number(durationMinutes) : null,
      passingMarks: passingMarks !== '' ? Number(passingMarks) : null,
      maxAttempts: Number(maxAttempts),
      language: language.trim() || 'en',
      mode,
      visibility,
      paperVersions: Number(paperVersions),
      isGroupExam,
      groupSize: isGroupExam ? Number(groupSize) : null,
      groupConfig: isGroupExam ? { teamSubmission, leaderSubmits, sharedGrading } : {},
    });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {validationError && (
        <div role="alert" id="details-error" className="rounded-md border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm text-destructive">
          {validationError}
        </div>
      )}

      {/* Presets */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Preset Profile</CardTitle>
          <CardDescription>Choose a baseline exam archetype — you can fine-tune every rule below.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5" role="radiogroup" aria-label="Exam preset">
            {presets.map((p) => {
              const selected = preset === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  disabled={readonly}
                  role="radio"
                  aria-checked={selected}
                  onClick={() => applyPreset(p.id)}
                  className={`min-h-11 rounded-lg border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                    selected ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'hover:bg-accent/60'
                  }`}
                >
                  <p className="text-sm font-semibold">{p.label}</p>
                  <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{p.description}</p>
                </button>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Core Identity & Window */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Core Details & Schedule</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Exam title" htmlFor="eb-title">
              <Input
                id="eb-title"
                required
                minLength={3}
                maxLength={200}
                disabled={readonly}
                className="min-h-11"
                aria-invalid={Boolean(validationError && title.trim().length < 3)}
                aria-describedby={validationError ? 'details-error' : undefined}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </Field>
            <Field label="Exam type" htmlFor="eb-type">
              <select id="eb-type" disabled={readonly} className={SELECT_CLS} value={examType} onChange={(e) => setExamType(e.target.value)}>
                <option value="">Unspecified</option>
                {EXAM_TYPE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </Field>
          </div>

          <Field label="Description (internal summary)" htmlFor="eb-desc">
            <Textarea id="eb-desc" disabled={readonly} rows={2} maxLength={5000} value={description} onChange={(e) => setDescription(e.target.value)} />
          </Field>

          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Linked Test Paper" htmlFor="eb-test" hint={exam.attemptCount > 0 ? 'Locked because attempts exist.' : undefined}>
              <select id="eb-test" disabled={readonly || exam.attemptCount > 0} className={SELECT_CLS} value={testId} onChange={(e) => setTestId(e.target.value)}>
                {(meta?.tests ?? []).map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.source !== 'college' ? `${t.source.toUpperCase()} · ` : ''}{t.title} ({t.questionCount} Q)
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Primary Batch" htmlFor="eb-batch">
              <select id="eb-batch" disabled={readonly} className={SELECT_CLS} value={batchId} onChange={(e) => { setBatchId(e.target.value); setSectionId(''); }}>
                {(meta?.batches ?? []).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </Field>
            <Field label="Section (optional)" htmlFor="eb-section">
              <select id="eb-section" disabled={readonly} className={SELECT_CLS} value={sectionId} onChange={(e) => setSectionId(e.target.value)}>
                <option value="">Whole batch</option>
                {batchSections.map((s) => <option key={s.id} value={s.id}>Section {s.name}</option>)}
              </select>
            </Field>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Opens at" htmlFor="eb-opens">
              <Input id="eb-opens" type="datetime-local" required disabled={readonly} className="min-h-11" value={opensAt} onChange={(e) => setOpensAt(e.target.value)} />
            </Field>
            <Field label="Closes at" htmlFor="eb-closes">
              <Input id="eb-closes" type="datetime-local" required disabled={readonly} className="min-h-11" value={closesAt} onChange={(e) => setClosesAt(e.target.value)} />
            </Field>
            <Field label="Duration (minutes)" htmlFor="eb-dur" hint="Blank uses test duration.">
              <Input id="eb-dur" type="number" min={1} max={1440} disabled={readonly} className="min-h-11" value={durationMinutes} onChange={(e) => setDurationMinutes(e.target.value)} />
            </Field>
            <Field label="Passing marks" htmlFor="eb-pass">
              <Input id="eb-pass" type="number" min={0} step="0.5" disabled={readonly} className="min-h-11" value={passingMarks} onChange={(e) => setPassingMarks(e.target.value)} />
            </Field>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Delivery mode" htmlFor="eb-mode">
              <select id="eb-mode" disabled={readonly} className={SELECT_CLS} value={mode} onChange={(e) => setMode(e.target.value as ExamMode)}>
                <option value="online">Online</option>
                <option value="offline_lab">Offline Lab</option>
                <option value="hybrid">Hybrid</option>
              </select>
            </Field>
            <Field label="Language" htmlFor="eb-lang">
              <Input id="eb-lang" maxLength={16} disabled={readonly} className="min-h-11" value={language} placeholder="en" onChange={(e) => setLanguage(e.target.value)} />
            </Field>
            <Field label="Visibility" htmlFor="eb-vis">
              <select id="eb-vis" disabled={readonly} className={SELECT_CLS} value={visibility} onChange={(e) => setVisibility(e.target.value as ExamVisibility)}>
                <option value="assigned">Assigned students</option>
                <option value="department">Department</option>
                <option value="org">Whole institution</option>
                <option value="private">Private draft</option>
              </select>
            </Field>
            <Field label="Max attempts" htmlFor="eb-maxatt">
              <Input id="eb-maxatt" type="number" min={1} max={10} required disabled={readonly} className="min-h-11" value={maxAttempts} onChange={(e) => setMaxAttempts(e.target.value)} />
            </Field>
          </div>
        </CardContent>
      </Card>

      {/* Academic Mapping */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Academic Mapping & Linkage</CardTitle>
          <CardDescription>Map this exam to academic year, semester, subject, faculty, course, or a parent exam (for retests/supplementary).</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Academic year" htmlFor="eb-ay">
            <select id="eb-ay" disabled={readonly} className={SELECT_CLS} value={academicYearId} onChange={(e) => { setAcademicYearId(e.target.value); setSemesterId(''); }}>
              <option value="">Not linked</option>
              {(meta?.academicYears ?? []).map((y) => <option key={y.id} value={y.id}>{y.name}{y.isCurrent ? ' (Current)' : ''}</option>)}
            </select>
          </Field>
          <Field label="Semester" htmlFor="eb-sem">
            <select id="eb-sem" disabled={readonly} className={SELECT_CLS} value={semesterId} onChange={(e) => setSemesterId(e.target.value)}>
              <option value="">Not linked</option>
              {semesters.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </select>
          </Field>
          <Field label="Department" htmlFor="eb-dept">
            <select id="eb-dept" disabled={readonly} className={SELECT_CLS} value={departmentId} onChange={(e) => setDepartmentId(e.target.value)}>
              <option value="">Not linked</option>
              {(meta?.departments ?? []).map((d) => <option key={d.id} value={d.id}>{d.code} — {d.name}</option>)}
            </select>
          </Field>
          <Field label="Subject" htmlFor="eb-sub">
            <select id="eb-sub" disabled={readonly} className={SELECT_CLS} value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>
              <option value="">Not linked</option>
              {(meta?.subjects ?? []).map((s) => <option key={s.id} value={s.id}>{s.code} — {s.name}</option>)}
            </select>
          </Field>
          <Field label="Course (optional)" htmlFor="eb-course">
            <select id="eb-course" disabled={readonly} className={SELECT_CLS} value={courseId} onChange={(e) => setCourseId(e.target.value)}>
              <option value="">Not linked</option>
              {(meta?.courses ?? []).map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
            </select>
          </Field>
          <Field label="Assigned faculty" htmlFor="eb-faculty">
            <select id="eb-faculty" disabled={readonly} className={SELECT_CLS} value={assignedFacultyId} onChange={(e) => setAssignedFacultyId(e.target.value)}>
              <option value="">Unassigned</option>
              {(meta?.faculty ?? []).map((f) => <option key={f.userId} value={f.userId}>{f.name} ({f.role})</option>)}
            </select>
          </Field>
          <Field label="Parent exam (supplementary / retest)" htmlFor="eb-parent">
            <select id="eb-parent" disabled={readonly} className={SELECT_CLS} value={parentExamId} onChange={(e) => setParentExamId(e.target.value)}>
              <option value="">None (standalone exam)</option>
              {allExams.filter((x) => x.id !== exam.id).map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}
            </select>
          </Field>
          <Field label="Paper versions" htmlFor="eb-versions">
            <select id="eb-versions" disabled={readonly} className={SELECT_CLS} value={paperVersions} onChange={(e) => setPaperVersions(e.target.value)}>
              <option value="1">1 (Individual order)</option>
              <option value="2">2 (Sets A, B)</option>
              <option value="3">3 (Sets A–C)</option>
              <option value="4">4 (Sets A–D)</option>
            </select>
          </Field>
        </CardContent>
      </Card>

      {/* Group Exam Config */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg"><Users className="h-4 w-4" /> Group / Team Exam</CardTitle>
          <CardDescription>Enable collaborative team assessments with leader submission and shared grading.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between gap-4">
            <label htmlFor="eb-group" className="text-sm font-medium">Run as group exam</label>
            <Switch id="eb-group" disabled={readonly} checked={isGroupExam} onCheckedChange={setIsGroupExam} />
          </div>
          {isGroupExam && (
            <div className="grid gap-4 border-t pt-4 sm:grid-cols-2 lg:grid-cols-4">
              <Field label="Group size" htmlFor="eb-group-size">
                <Input id="eb-group-size" type="number" min={2} max={50} disabled={readonly} className="min-h-11" value={groupSize} onChange={(e) => setGroupSize(e.target.value)} />
              </Field>
              <div className="flex items-center justify-between gap-2 rounded-md border p-3">
                <label htmlFor="eb-team-sub" className="text-sm">Team submission</label>
                <Switch id="eb-team-sub" disabled={readonly} checked={teamSubmission} onCheckedChange={setTeamSubmission} />
              </div>
              <div className="flex items-center justify-between gap-2 rounded-md border p-3">
                <label htmlFor="eb-leader-sub" className="text-sm">Leader submits</label>
                <Switch id="eb-leader-sub" disabled={readonly} checked={leaderSubmits} onCheckedChange={setLeaderSubmits} />
              </div>
              <div className="flex items-center justify-between gap-2 rounded-md border p-3">
                <label htmlFor="eb-shared-grade" className="text-sm">Shared grading</label>
                <Switch id="eb-shared-grade" disabled={readonly} checked={sharedGrading} onCheckedChange={setSharedGrading} />
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Candidate Instructions</CardTitle>
        </CardHeader>
        <CardContent>
          <Field label="Instructions displayed before starting" htmlFor="eb-instr">
            <Textarea id="eb-instr" disabled={readonly} rows={4} maxLength={5000} value={instructions} onChange={(e) => setInstructions(e.target.value)} />
          </Field>
        </CardContent>
      </Card>

      {!readonly && (
        <div className="flex justify-end">
          <Button type="submit" className="min-h-11" disabled={saving}>
            <Save className="mr-2 h-4 w-4" /> {saving ? 'Saving…' : 'Save Details'}
          </Button>
        </div>
      )}
    </form>
  );
}
