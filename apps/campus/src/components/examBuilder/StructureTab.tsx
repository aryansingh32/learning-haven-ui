import { useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { BookOpen, Lock, Save, Shuffle } from 'lucide-react';
import { patch } from '@/api/client';
import { EmptyState, Field } from '@/components/common';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import type { DifficultyDistribution, ExamDetail, ExamSection } from './types';

function distTotal(d: DifficultyDistribution) {
  return (d.easy ?? 0) + (d.medium ?? 0) + (d.hard ?? 0) + (d.expert ?? 0);
}

export function StructureTab({
  orgId,
  exam,
  saving,
  onSaveExam,
  onSectionSaved,
}: {
  orgId: string;
  exam: ExamDetail;
  saving: boolean;
  onSaveExam: (body: Record<string, unknown>) => void;
  onSectionSaved: () => void;
}) {
  const readonly = exam.examState === 'archived';
  const [shuffleQuestions, setShuffleQuestions] = useState(exam.shuffleQuestions);
  const [shuffleOptions, setShuffleOptions] = useState(exam.shuffleOptions);
  const [optionalCount, setOptionalCount] = useState(exam.optionalQuestionCount !== null ? String(exam.optionalQuestionCount) : '');
  const [easy, setEasy] = useState(exam.difficultyDistribution?.easy !== undefined ? String(exam.difficultyDistribution.easy) : '');
  const [medium, setMedium] = useState(exam.difficultyDistribution?.medium !== undefined ? String(exam.difficultyDistribution.medium) : '');
  const [hard, setHard] = useState(exam.difficultyDistribution?.hard !== undefined ? String(exam.difficultyDistribution.hard) : '');
  const [expert, setExpert] = useState(exam.difficultyDistribution?.expert !== undefined ? String(exam.difficultyDistribution.expert) : '');

  const parsedDist: DifficultyDistribution = {
    ...(easy !== '' ? { easy: Number(easy) } : {}),
    ...(medium !== '' ? { medium: Number(medium) } : {}),
    ...(hard !== '' ? { hard: Number(hard) } : {}),
    ...(expert !== '' ? { expert: Number(expert) } : {}),
  };
  const totalPct = distTotal(parsedDist);

  const handleSaveStructure = (e: FormEvent) => {
    e.preventDefault();
    if (totalPct > 100) {
      toast.error('Difficulty distribution cannot exceed 100%.');
      return;
    }
    onSaveExam({
      shuffleQuestions,
      shuffleOptions,
      optionalQuestionCount: optionalCount !== '' ? Number(optionalCount) : null,
      difficultyDistribution: Object.keys(parsedDist).length > 0 ? parsedDist : null,
    });
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg"><Shuffle className="h-4 w-4" /> Randomization & Blueprint</CardTitle>
          <CardDescription>Configure question/option shuffling, difficulty mix, and optional question allowance across the exam.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSaveStructure} className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex items-center justify-between gap-4 rounded-md border p-3">
                <label htmlFor="st-shuf-q" className="text-sm font-medium">Shuffle questions</label>
                <Switch id="st-shuf-q" disabled={readonly} checked={shuffleQuestions} onCheckedChange={setShuffleQuestions} />
              </div>
              <div className="flex items-center justify-between gap-4 rounded-md border p-3">
                <label htmlFor="st-shuf-o" className="text-sm font-medium">Shuffle answer options</label>
                <Switch id="st-shuf-o" disabled={readonly} checked={shuffleOptions} onCheckedChange={setShuffleOptions} />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              <Field label="Optional questions" htmlFor="st-opt" hint="e.g. attempt any N of M.">
                <Input id="st-opt" type="number" min={0} disabled={readonly} className="min-h-11" value={optionalCount} onChange={(e) => setOptionalCount(e.target.value)} />
              </Field>
              <Field label="Easy %" htmlFor="st-easy">
                <Input id="st-easy" type="number" min={0} max={100} disabled={readonly} className="min-h-11" value={easy} onChange={(e) => setEasy(e.target.value)} />
              </Field>
              <Field label="Medium %" htmlFor="st-med">
                <Input id="st-med" type="number" min={0} max={100} disabled={readonly} className="min-h-11" value={medium} onChange={(e) => setMedium(e.target.value)} />
              </Field>
              <Field label="Hard %" htmlFor="st-hard">
                <Input id="st-hard" type="number" min={0} max={100} disabled={readonly} className="min-h-11" value={hard} onChange={(e) => setHard(e.target.value)} />
              </Field>
              <Field label="Expert %" htmlFor="st-exp">
                <Input id="st-exp" type="number" min={0} max={100} disabled={readonly} className="min-h-11" value={expert} onChange={(e) => setExpert(e.target.value)} />
              </Field>
            </div>

            <div className="space-y-1.5" aria-live="polite">
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>Difficulty mix total</span>
                <span className={totalPct > 100 ? 'font-semibold text-destructive' : ''}>{totalPct}% / 100%</span>
              </div>
              <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-muted">
                <div className="bg-success" style={{ width: `${Math.min(parsedDist.easy ?? 0, 100)}%` }} />
                <div className="bg-primary" style={{ width: `${Math.min(parsedDist.medium ?? 0, 100)}%` }} />
                <div className="bg-warning" style={{ width: `${Math.min(parsedDist.hard ?? 0, 100)}%` }} />
                <div className="bg-destructive" style={{ width: `${Math.min(parsedDist.expert ?? 0, 100)}%` }} />
              </div>
            </div>

            {!readonly && (
              <div className="flex justify-end">
                <Button type="submit" className="min-h-11" disabled={saving}>
                  <Save className="mr-2 h-4 w-4" /> Save Blueprint
                </Button>
              </div>
            )}
          </form>
        </CardContent>
      </Card>

      {/* Sections */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Sections Configuration</CardTitle>
          <CardDescription>
            {exam.testOwnedByOrg
              ? 'Configure mandatory/optional status, section marks, pass threshold, negative marking, pool draws, optional picks, and navigation locks.'
              : 'This exam uses a Forge or shared read-only test paper. Section settings are displayed read-only.'}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {exam.sections.length === 0 ? (
            <EmptyState title="No sections defined">Questions are delivered as a single unsectioned paper. Add sections in the Test Editor to configure per-section rules.</EmptyState>
          ) : (
            exam.sections.map((section) => (
              <SectionEditorCard
                key={section.id}
                orgId={orgId}
                examId={exam.id}
                section={section}
                readonly={readonly || !exam.testOwnedByOrg}
                attemptsExist={exam.attemptCount > 0}
                onSaved={onSectionSaved}
              />
            ))
          )}
        </CardContent>
      </Card>

      {/* Linked Reading Passages */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg"><BookOpen className="h-4 w-4" /> Linked Reading Passages & Comprehension Groups</CardTitle>
          <CardDescription>Passage groups referenced by questions inside this exam paper stay grouped together during delivery.</CardDescription>
        </CardHeader>
        <CardContent>
          {exam.passages.length === 0 ? (
            <EmptyState title="No passage-based questions linked">Link questions to a passage inside the Question Bank or Test Editor to display them here.</EmptyState>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {exam.passages.map((p) => (
                <div key={p.id} className="rounded-lg border p-4">
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-medium">{p.title ?? 'Untitled Passage'}</p>
                    <Badge variant="outline">{p.questionCount ?? 0} Q</Badge>
                  </div>
                  <p className="mt-1 line-clamp-3 text-xs text-muted-foreground">{p.preview}</p>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function SectionEditorCard({
  orgId,
  examId,
  section,
  readonly,
  attemptsExist,
  onSaved,
}: {
  orgId: string;
  examId: string;
  section: ExamSection;
  readonly: boolean;
  attemptsExist: boolean;
  onSaved: () => void;
}) {
  const [instructions, setInstructions] = useState(section.instructions ?? '');
  const [durationMinutes, setDurationMinutes] = useState(section.durationMinutes !== null ? String(section.durationMinutes) : '');
  const [drawCount, setDrawCount] = useState(section.drawCount !== null ? String(section.drawCount) : '');
  const [optionalPickCount, setOptionalPickCount] = useState(section.optionalPickCount !== null ? String(section.optionalPickCount) : '');
  const [sectionMarks, setSectionMarks] = useState(section.sectionMarks !== null ? String(section.sectionMarks) : '');
  const [passMarks, setPassMarks] = useState(section.passMarks !== null ? String(section.passMarks) : '');
  const [negativeMarks, setNegativeMarks] = useState(section.negativeMarks !== null ? String(section.negativeMarks) : '');
  const [isMandatory, setIsMandatory] = useState(section.isMandatory);
  const [navLocked, setNavLocked] = useState(section.navLocked);

  const save = useMutation({
    mutationFn: () =>
      patch(`/orgs/${orgId}/exam-builder/exams/${examId}/sections/${section.id}`, {
        instructions: instructions.trim() || null,
        durationMinutes: durationMinutes !== '' ? Number(durationMinutes) : null,
        drawCount: attemptsExist ? undefined : drawCount !== '' ? Number(drawCount) : null,
        optionalPickCount: attemptsExist ? undefined : optionalPickCount !== '' ? Number(optionalPickCount) : null,
        sectionMarks: sectionMarks !== '' ? Number(sectionMarks) : null,
        passMarks: passMarks !== '' ? Number(passMarks) : null,
        negativeMarks: negativeMarks !== '' ? Number(negativeMarks) : null,
        isMandatory,
        navLocked,
      }),
    onSuccess: () => {
      toast.success(`Saved section "${section.name}"`);
      onSaved();
    },
    onError: (e) => toast.error(e.message),
  });

  return (
    <div className="space-y-4 rounded-lg border p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h4 className="font-semibold">{section.name}</h4>
          <Badge variant="outline">{section.questionCount} Q</Badge>
          <Badge variant={isMandatory ? 'default' : 'secondary'}>{isMandatory ? 'Mandatory' : 'Optional'}</Badge>
          {navLocked && <Badge variant="warning"><Lock className="mr-1 h-3 w-3" /> Locked</Badge>}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Duration (min)" htmlFor={`sec-dur-${section.id}`}>
          <Input id={`sec-dur-${section.id}`} type="number" min={1} max={1440} disabled={readonly} className="min-h-11" value={durationMinutes} onChange={(e) => setDurationMinutes(e.target.value)} />
        </Field>
        <Field label="Section marks" htmlFor={`sec-marks-${section.id}`}>
          <Input id={`sec-marks-${section.id}`} type="number" min={0} step="0.5" disabled={readonly} className="min-h-11" value={sectionMarks} onChange={(e) => setSectionMarks(e.target.value)} />
        </Field>
        <Field label="Pass marks" htmlFor={`sec-pass-${section.id}`}>
          <Input id={`sec-pass-${section.id}`} type="number" min={0} step="0.5" disabled={readonly} className="min-h-11" value={passMarks} onChange={(e) => setPassMarks(e.target.value)} />
        </Field>
        <Field label="Negative marks" htmlFor={`sec-neg-${section.id}`}>
          <Input id={`sec-neg-${section.id}`} type="number" min={0} step="0.25" disabled={readonly} className="min-h-11" value={negativeMarks} onChange={(e) => setNegativeMarks(e.target.value)} />
        </Field>
        <Field label="Pool draw count" htmlFor={`sec-draw-${section.id}`}>
          <Input id={`sec-draw-${section.id}`} type="number" min={1} disabled={readonly || attemptsExist} className="min-h-11" value={drawCount} onChange={(e) => setDrawCount(e.target.value)} />
        </Field>
        <Field label="Optional pick count" htmlFor={`sec-opt-${section.id}`}>
          <Input id={`sec-opt-${section.id}`} type="number" min={1} disabled={readonly || attemptsExist} className="min-h-11" value={optionalPickCount} onChange={(e) => setOptionalPickCount(e.target.value)} />
        </Field>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex items-center justify-between gap-3 rounded-md border p-3">
          <label htmlFor={`sec-mand-${section.id}`} className="text-sm font-medium">Mandatory section</label>
          <Switch id={`sec-mand-${section.id}`} disabled={readonly} checked={isMandatory} onCheckedChange={setIsMandatory} />
        </div>
        <div className="flex items-center justify-between gap-3 rounded-md border p-3">
          <label htmlFor={`sec-lock-${section.id}`} className="text-sm font-medium">Lock after leaving section</label>
          <Switch id={`sec-lock-${section.id}`} disabled={readonly} checked={navLocked} onCheckedChange={setNavLocked} />
        </div>
      </div>

      <Field label="Section instructions" htmlFor={`sec-instr-${section.id}`}>
        <Textarea id={`sec-instr-${section.id}`} rows={2} maxLength={5000} disabled={readonly} value={instructions} onChange={(e) => setInstructions(e.target.value)} />
      </Field>

      {!readonly && (
        <div className="flex justify-end">
          <Button type="button" variant="outline" className="min-h-11" disabled={save.isPending} onClick={() => save.mutate()}>
            <Save className="mr-2 h-4 w-4" /> Save Section
          </Button>
        </div>
      )}
    </div>
  );
}
