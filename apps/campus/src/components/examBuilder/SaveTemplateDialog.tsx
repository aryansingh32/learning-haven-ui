import { useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { post } from '@/api/client';
import { Field } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { SELECT_CLS, type BuilderMeta, type ExamDetail, type TemplateCategory, type TemplateVisibility } from './types';

export function SaveTemplateDialog({
  open,
  onOpenChange,
  orgId,
  exam,
  meta,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  orgId: string;
  exam: ExamDetail;
  meta: BuilderMeta | undefined;
  onSaved?: () => void;
}) {
  const [name, setName] = useState(`${exam.title} Template`);
  const [description, setDescription] = useState(exam.description ?? '');
  const [category, setCategory] = useState<TemplateCategory>(exam.preset === 'placement' ? 'placement' : exam.subjectId ? 'subject' : 'general');
  const [visibility, setVisibility] = useState<TemplateVisibility>('org');
  const [subjectId, setSubjectId] = useState(exam.subjectId ?? '');
  const [departmentId, setDepartmentId] = useState(exam.departmentId ?? '');
  const [changeNote, setChangeNote] = useState('Saved from Exam Builder');
  const [error, setError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: () =>
      post(`/orgs/${orgId}/exam-builder/templates`, {
        name: name.trim(),
        description: description.trim() || null,
        category,
        visibility,
        subjectId: subjectId || null,
        departmentId: departmentId || null,
        sourceExamId: exam.id,
        changeNote: changeNote.trim() || undefined,
      }),
    onSuccess: () => {
      toast.success('Exam template saved');
      onSaved?.();
      onOpenChange(false);
    },
    onError: (e) => {
      setError(e.message);
      toast.error(e.message);
    },
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) {
      setError('Enter a template name (at least 2 characters).');
      return;
    }
    setError(null);
    save.mutate();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Save as Exam Template</DialogTitle>
          <DialogDescription>Captures presets, navigation rules, timer, release settings, proctoring, and eligibility as version 1.</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <Field label="Template name" htmlFor="tpl-name">
            <Input
              id="tpl-name"
              required
              minLength={2}
              maxLength={160}
              className="min-h-11"
              value={name}
              aria-invalid={Boolean(error)}
              aria-describedby={error ? 'tpl-name-err' : undefined}
              onChange={(e) => setName(e.target.value)}
            />
            {error && <p id="tpl-name-err" role="alert" className="text-xs text-destructive">{error}</p>}
          </Field>
          <Field label="Description" htmlFor="tpl-desc">
            <Textarea id="tpl-desc" rows={2} maxLength={2000} value={description} onChange={(e) => setDescription(e.target.value)} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Category" htmlFor="tpl-cat">
              <select id="tpl-cat" className={SELECT_CLS} value={category} onChange={(e) => setCategory(e.target.value as TemplateCategory)}>
                <option value="general">General</option>
                <option value="subject">Subject</option>
                <option value="semester">Semester</option>
                <option value="department">Department</option>
                <option value="placement">Placement</option>
              </select>
            </Field>
            <Field label="Visibility" htmlFor="tpl-vis">
              <select id="tpl-vis" className={SELECT_CLS} value={visibility} onChange={(e) => setVisibility(e.target.value as TemplateVisibility)}>
                <option value="org">Whole institution</option>
                <option value="department">Department only</option>
                <option value="private">Private (only me)</option>
              </select>
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Subject (optional)" htmlFor="tpl-sub">
              <select id="tpl-sub" className={SELECT_CLS} value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>
                <option value="">None</option>
                {(meta?.subjects ?? []).map((s) => <option key={s.id} value={s.id}>{s.code} — {s.name}</option>)}
              </select>
            </Field>
            <Field label="Department (optional)" htmlFor="tpl-dept">
              <select id="tpl-dept" className={SELECT_CLS} value={departmentId} onChange={(e) => setDepartmentId(e.target.value)}>
                <option value="">None</option>
                {(meta?.departments ?? []).map((d) => <option key={d.id} value={d.id}>{d.code} — {d.name}</option>)}
              </select>
            </Field>
          </div>
          <Field label="Version note" htmlFor="tpl-note">
            <Input id="tpl-note" maxLength={500} className="min-h-11" value={changeNote} onChange={(e) => setChangeNote(e.target.value)} />
          </Field>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" className="min-h-11" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" className="min-h-11" disabled={save.isPending}>Save Template</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
