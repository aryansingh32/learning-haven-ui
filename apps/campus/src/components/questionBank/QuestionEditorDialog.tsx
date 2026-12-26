import { useEffect, useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { AlertTriangle, Check, Eye, Plus, Trash2 } from 'lucide-react';
import { patch, post } from '@/api/client';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { MathText, hasLatexMarkers } from './MathText';
import {
  BLOOM_LABEL,
  DIFFICULTY_LABEL,
  LANGUAGE_OPTIONS,
  TYPE_LABEL,
  VISIBILITY_LABEL,
  type BankQuestion,
  type BankQuestionType,
  type BloomLevel,
  type CodingTestCase,
  type DepartmentOption,
  type DifficultyLevel,
  type DuplicateCheckResponse,
  type QuestionGroup,
  type VisibilityScope,
} from './types';

const OPTION_TYPES: BankQuestionType[] = ['mcq', 'msq'];
const WITH_NEGATIVE = new Set<BankQuestionType>(['mcq', 'tf', 'fib']);

const DEFAULT_STARTER: Record<string, string> = {
  python: 'class Solution:\n    def solve(self, nums):\n        pass\n',
  java: 'class Solution {\n    public int solve(int[] nums) {\n        \n    }\n}\n',
  cpp: 'class Solution {\npublic:\n    int solve(vector<int>& nums) {\n        \n    }\n};\n',
  javascript: 'function solve(nums) {\n  \n}\n',
};

export function QuestionEditorDialog({
  open,
  onOpenChange,
  orgId,
  initial,
  departments,
  groups,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  orgId: string;
  initial: BankQuestion | null;
  departments: DepartmentOption[];
  groups: QuestionGroup[];
  onSaved: (id: string) => void;
}) {
  const isEdit = Boolean(initial);

  const [type, setType] = useState<BankQuestionType>('mcq');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [instructions, setInstructions] = useState('');
  const [options, setOptions] = useState<string[]>(['', '', '', '']);
  const [correct, setCorrect] = useState<number[]>([0]);
  const [answerTrue, setAnswerTrue] = useState(true);
  const [natAnswer, setNatAnswer] = useState('');
  const [natTolerance, setNatTolerance] = useState('0');
  const [acceptedAnswers, setAcceptedAnswers] = useState('');
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [rubric, setRubric] = useState('');
  const [maxWords, setMaxWords] = useState('');
  const [starterCode, setStarterCode] = useState<Record<string, string>>({ python: DEFAULT_STARTER.python });
  const [compare, setCompare] = useState<'exact' | 'unordered' | 'unordered_deep'>('exact');
  const [tests, setTests] = useState<CodingTestCase[]>([{ input: '', expected: '', isSample: true }]);

  const [marks, setMarks] = useState('1');
  const [negativeMarks, setNegativeMarks] = useState('0');
  const [partialMode, setPartialMode] = useState<'none' | 'exact' | 'partial_positive' | 'partial_with_penalty' | 'rubric'>('none');
  const [partialNotes, setPartialNotes] = useState('');

  const [difficulty, setDifficulty] = useState<DifficultyLevel | 'none'>('medium');
  const [bloomLevel, setBloomLevel] = useState<BloomLevel | 'none'>('none');
  const [expectedTime, setExpectedTime] = useState('');
  const [topic, setTopic] = useState('');
  const [subtopic, setSubtopic] = useState('');
  const [unit, setUnit] = useState('');
  const [chapter, setChapter] = useState('');
  const [semesterNumber, setSemesterNumber] = useState('');
  const [tags, setTags] = useState('');
  const [keywords, setKeywords] = useState('');
  const [explanation, setExplanation] = useState('');
  const [solutionText, setSolutionText] = useState('');
  const [language, setLanguage] = useState('en');
  const [visibilityScope, setVisibilityScope] = useState<VisibilityScope>('org');
  const [departmentId, setDepartmentId] = useState<string>('none');
  const [groupId, setGroupId] = useState<string>('none');
  const [changeNote, setChangeNote] = useState('');
  const [showLatexPreview, setShowLatexPreview] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [dupResult, setDupResult] = useState<DuplicateCheckResponse | null>(null);

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setDupResult(null);
    setChangeNote('');
    if (initial) {
      setType(initial.type);
      setTitle(initial.title ?? '');
      setBody(initial.body);
      setInstructions(initial.instructions ?? '');
      const opts = (initial.options ?? []).map((o) => o.text);
      setOptions(opts.length >= 2 ? opts : ['', '', '', '']);
      const corrIdx = (initial.correctOptions ?? [])
        .map((id) => (initial.options ?? []).findIndex((o) => o.id === id))
        .filter((i) => i >= 0);
      setCorrect(corrIdx.length ? corrIdx : [0]);
      setAnswerTrue((initial.correctOptions ?? [])[0] !== 'b');
      setNatAnswer(initial.natAnswer !== null && initial.natAnswer !== undefined ? String(initial.natAnswer) : '');
      setNatTolerance(String(initial.natTolerance ?? 0));
      setAcceptedAnswers((initial.acceptedAnswers ?? []).join(' | '));
      setCaseSensitive(Boolean(initial.caseSensitive));
      setRubric(initial.rubric ?? '');
      setMaxWords(initial.maxWords ? String(initial.maxWords) : '');
      setStarterCode(initial.starterCode && Object.keys(initial.starterCode).length ? initial.starterCode : { python: DEFAULT_STARTER.python });
      setCompare(initial.compare ?? 'exact');
      setTests(initial.tests?.length ? initial.tests : [{ input: '', expected: '', isSample: true }]);
      setMarks(String(initial.marks));
      setNegativeMarks(String(initial.negativeMarks));
      setPartialMode(initial.partialCreditConfig?.mode ?? 'none');
      setPartialNotes(initial.partialCreditConfig?.notes ?? '');
      setDifficulty(initial.difficulty ?? 'none');
      setBloomLevel(initial.bloomLevel ?? 'none');
      setExpectedTime(initial.expectedTimeSeconds ? String(initial.expectedTimeSeconds) : '');
      setTopic(initial.topic ?? '');
      setSubtopic(initial.subtopic ?? '');
      setUnit(initial.unit ?? '');
      setChapter(initial.chapter ?? '');
      setSemesterNumber(initial.semesterNumber ? String(initial.semesterNumber) : '');
      setTags((initial.tags ?? []).join(', '));
      setKeywords((initial.keywords ?? []).join(', '));
      setExplanation(initial.explanation ?? '');
      setSolutionText(initial.solutionText ?? '');
      setLanguage(initial.language || 'en');
      setVisibilityScope(initial.visibilityScope ?? 'org');
      setDepartmentId(initial.departmentId ?? 'none');
      setGroupId(initial.groupId ?? 'none');
      setShowLatexPreview(initial.hasLatex);
    } else {
      setType('mcq');
      setTitle('');
      setBody('');
      setInstructions('');
      setOptions(['', '', '', '']);
      setCorrect([0]);
      setAnswerTrue(true);
      setNatAnswer('');
      setNatTolerance('0');
      setAcceptedAnswers('');
      setCaseSensitive(false);
      setRubric('');
      setMaxWords('');
      setStarterCode({ python: DEFAULT_STARTER.python });
      setCompare('exact');
      setTests([{ input: '', expected: '', isSample: true }]);
      setMarks('1');
      setNegativeMarks('0');
      setPartialMode('none');
      setPartialNotes('');
      setDifficulty('medium');
      setBloomLevel('none');
      setExpectedTime('');
      setTopic('');
      setSubtopic('');
      setUnit('');
      setChapter('');
      setSemesterNumber('');
      setTags('');
      setKeywords('');
      setExplanation('');
      setSolutionText('');
      setLanguage('en');
      setVisibilityScope('org');
      setDepartmentId('none');
      setGroupId('none');
      setShowLatexPreview(false);
    }
  }, [open, initial]);

  const checkDup = useMutation({
    mutationFn: () =>
      post<DuplicateCheckResponse>(`/orgs/${orgId}/question-bank/check-duplicate`, {
        questionType: type,
        body: body.trim(),
        options: OPTION_TYPES.includes(type) ? options.map((o) => o.trim()).filter(Boolean) : undefined,
        excludeId: initial?.id,
      }),
    onSuccess: setDupResult,
    onError: (e) => toast.error(e.message),
  });

  const save = useMutation({
    mutationFn: async (payload: Record<string, unknown>) => {
      if (isEdit && initial) {
        return patch<{ id: string; versionNumber: number }>(`/orgs/${orgId}/question-bank/${initial.id}`, payload);
      }
      return post<{ id: string; versionNumber: number }>(`/orgs/${orgId}/question-bank`, payload);
    },
    onSuccess: (res) => {
      toast.success(isEdit ? `Saved version v${res.versionNumber}` : 'Question added to bank');
      onSaved(res.id);
      onOpenChange(false);
    },
    onError: (e) => toast.error(e.message),
  });

  const toggleCorrect = (index: number) => {
    if (type === 'mcq') setCorrect([index]);
    else {
      setCorrect((prev) => (prev.includes(index) ? prev.filter((i) => i !== index) : [...prev, index].sort((a, b) => a - b)));
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const nextErrors: Record<string, string> = {};
    if (!body.trim()) nextErrors.body = 'Question text is required.';
    const marksNum = Number(marks);
    if (!Number.isFinite(marksNum) || marksNum < 0 || marksNum > 100) nextErrors.marks = 'Marks must be between 0 and 100.';
    const negNum = Number(negativeMarks || 0);
    if (!Number.isFinite(negNum) || negNum < 0 || negNum > 100) nextErrors.negativeMarks = 'Negative marks must be 0 or more.';

    const trimmedOpts = options.map((o) => o.trim()).filter(Boolean);
    if (OPTION_TYPES.includes(type)) {
      if (trimmedOpts.length < 2) nextErrors.options = 'Add at least two options.';
      if (type === 'mcq' && correct.filter((i) => options[i]?.trim()).length !== 1) {
        nextErrors.correct = 'Select exactly one non-empty correct option.';
      }
      if (type === 'msq' && correct.filter((i) => options[i]?.trim()).length < 1) {
        nextErrors.correct = 'Select at least one correct option.';
      }
    }
    if (type === 'nat' && (natAnswer.trim() === '' || !Number.isFinite(Number(natAnswer)))) {
      nextErrors.natAnswer = 'Enter a valid numeric answer.';
    }
    const fibAnswers = acceptedAnswers.split('|').map((s) => s.trim()).filter(Boolean);
    if (type === 'fib' && fibAnswers.length === 0) {
      nextErrors.acceptedAnswers = 'Enter at least one accepted answer (separate multiple with |).';
    }
    if (type === 'coding') {
      const validTests = tests.filter((t) => t.input.trim() && t.expected.trim());
      if (!Object.values(starterCode).some((v) => v.trim())) nextErrors.starterCode = 'Add starter code for at least one language.';
      if (validTests.length === 0) nextErrors.tests = 'Add at least one complete test case.';
      else if (!validTests.some((t) => t.isSample)) nextErrors.tests = 'Mark at least one test case as a sample.';
    }
    if (expectedTime.trim()) {
      const sec = Number(expectedTime);
      if (!Number.isInteger(sec) || sec <= 0) nextErrors.expectedTime = 'Enter a positive whole number of seconds.';
    }
    if (semesterNumber.trim()) {
      const sem = Number(semesterNumber);
      if (!Number.isInteger(sem) || sem < 1 || sem > 16) nextErrors.semesterNumber = 'Semester must be 1–16.';
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    const optionMapping: number[] = [];
    const compactOpts: string[] = [];
    options.forEach((raw, idx) => {
      if (raw.trim()) {
        optionMapping.push(idx);
        compactOpts.push(raw.trim());
      }
    });
    const compactCorrect = correct
      .map((origIdx) => optionMapping.indexOf(origIdx))
      .filter((i) => i >= 0);

    const payload: Record<string, unknown> = {
      type,
      title: title.trim() || null,
      body: body.trim(),
      instructions: instructions.trim() || null,
      marks: marksNum,
      negativeMarks: WITH_NEGATIVE.has(type) ? negNum : 0,
      topic: topic.trim() || null,
      subtopic: subtopic.trim() || null,
      unit: unit.trim() || null,
      chapter: chapter.trim() || null,
      semesterNumber: semesterNumber.trim() ? Number(semesterNumber) : null,
      bloomLevel: bloomLevel === 'none' ? null : bloomLevel,
      difficulty: difficulty === 'none' ? null : difficulty,
      expectedTimeSeconds: expectedTime.trim() ? Number(expectedTime) : null,
      tags: [...new Set(tags.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean))].slice(0, 20),
      keywords: [...new Set(keywords.split(',').map((k) => k.trim().toLowerCase()).filter(Boolean))].slice(0, 30),
      explanation: explanation.trim() || null,
      solutionText: solutionText.trim() || null,
      language,
      visibilityScope,
      departmentId: departmentId === 'none' ? null : departmentId,
      groupId: groupId === 'none' ? null : groupId,
      ...(isEdit ? { clearGroup: groupId === 'none', clearDepartment: departmentId === 'none' } : {}),
      partialCreditConfig:
        partialMode === 'none'
          ? null
          : { mode: partialMode, ...(partialNotes.trim() ? { notes: partialNotes.trim() } : {}) },
      ...(changeNote.trim() ? { changeNote: changeNote.trim() } : {}),
    };

    if (OPTION_TYPES.includes(type)) {
      payload.options = compactOpts;
      payload.correct = compactCorrect;
    } else if (type === 'tf') {
      payload.answerTrue = answerTrue;
    } else if (type === 'nat') {
      payload.natAnswer = Number(natAnswer);
      payload.natTolerance = Number(natTolerance || 0);
    } else if (type === 'fib') {
      payload.acceptedAnswers = fibAnswers;
      payload.caseSensitive = caseSensitive;
    } else if (type === 'descriptive') {
      payload.rubric = rubric.trim() || null;
      payload.maxWords = maxWords.trim() ? Number(maxWords) : null;
    } else if (type === 'coding') {
      payload.starterCode = Object.fromEntries(Object.entries(starterCode).filter(([, c]) => c.trim()));
      payload.compare = compare;
      payload.tests = tests.filter((t) => t.input.trim() && t.expected.trim());
    }

    save.mutate(payload);
  };

  const detectedLatex = hasLatexMarkers(body) || hasLatexMarkers(explanation) || hasLatexMarkers(solutionText);

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!save.isPending) onOpenChange(next); }}>
      <DialogContent className="max-h-[92vh] w-[calc(100vw-1.5rem)] max-w-3xl overflow-y-auto p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle>{isEdit ? `Edit ${initial?.bankCode ?? 'question'}` : 'New question'}</DialogTitle>
          <DialogDescription>
            {isEdit
              ? 'Saving creates a new immutable version snapshot. Past exam attempts are never altered.'
              : 'Add a reusable question to your college bank. Wrap math in $...$ or $$...$$.'}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-5" noValidate>
          {/* Core Type + Title + Visibility */}
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="qb-type">Type</Label>
              <Select value={type} onValueChange={(v) => setType(v as BankQuestionType)}>
                <SelectTrigger id="qb-type" className="min-h-11">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(TYPE_LABEL) as BankQuestionType[]).map((t) => (
                    <SelectItem key={t} value={t}>{TYPE_LABEL[t]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="qb-title">Title (optional)</Label>
              <Input
                id="qb-title"
                maxLength={300}
                className="min-h-11"
                placeholder="Short label for browsing, e.g. Binary search invariant"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>
          </div>

          {/* Body + LaTeX helper + Duplicate check */}
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label htmlFor="qb-body">Question prompt</Label>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="min-h-11 sm:min-h-9"
                  onClick={() => setShowLatexPreview((v) => !v)}
                >
                  <Eye className="mr-1.5 h-4 w-4" />
                  {showLatexPreview ? 'Hide preview' : 'Math preview'}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="min-h-11 sm:min-h-9"
                  disabled={!body.trim() || checkDup.isPending}
                  onClick={() => checkDup.mutate()}
                >
                  Check duplicates
                </Button>
              </div>
            </div>
            <Textarea
              id="qb-body"
              rows={4}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              aria-invalid={Boolean(errors.body)}
              aria-describedby={errors.body ? 'qb-body-err' : 'qb-body-hint'}
              placeholder="Write the question prompt. Inline LaTeX example: $x^2 + y^2 = r^2$"
            />
            {errors.body ? (
              <p id="qb-body-err" className="text-xs text-destructive" role="alert">{errors.body}</p>
            ) : (
              <p id="qb-body-hint" className="text-xs text-muted-foreground">
                Use <code>$...$</code> for inline equations or <code>$$...$$</code> for display math.
                {detectedLatex && ' LaTeX detected.'}
              </p>
            )}
            {showLatexPreview && body.trim() && (
              <div className="rounded-md border bg-card p-3 text-sm">
                <p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">Formatted preview</p>
                <MathText text={body} />
              </div>
            )}
            {dupResult && (dupResult.exactMatches.length > 0 || dupResult.nearMatches.length > 0) && (
              <div role="alert" className="rounded-md border border-warning/40 bg-warning/10 p-3 text-xs">
                <p className="mb-1 flex items-center gap-1.5 font-medium text-foreground">
                  <AlertTriangle className="h-4 w-4 text-warning" />
                  Possible duplicate{dupResult.exactMatches.length + dupResult.nearMatches.length === 1 ? '' : 's'} found in bank:
                </p>
                <ul className="space-y-1">
                  {dupResult.exactMatches.map((m) => (
                    <li key={m.id}>
                      <span className="font-mono font-semibold">{m.bankCode ?? 'Q'}</span> (100% exact): {m.title ?? m.body.slice(0, 80)}
                    </li>
                  ))}
                  {dupResult.nearMatches.map((m) => (
                    <li key={m.id}>
                      <span className="font-mono font-semibold">{m.bankCode ?? 'Q'}</span> ({Math.round(m.similarity * 100)}% similar): {m.title ?? m.body.slice(0, 80)}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="qb-instructions">Instructions for students (optional)</Label>
            <Input
              id="qb-instructions"
              className="min-h-11"
              placeholder="e.g. Round answers to 2 decimal places."
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
            />
          </div>

          {/* Type-specific Answer Section */}
          {OPTION_TYPES.includes(type) && (
            <fieldset className="space-y-2 rounded-lg border p-3 sm:p-4">
              <legend className="px-1 text-sm font-medium">
                Options ({type === 'mcq' ? 'mark exactly one correct' : 'mark one or more correct'})
              </legend>
              {options.map((opt, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant={correct.includes(idx) ? 'default' : 'outline'}
                    size="icon"
                    className="h-11 w-11 shrink-0"
                    aria-label={`Mark option ${String.fromCharCode(65 + idx)} as correct`}
                    aria-pressed={correct.includes(idx)}
                    onClick={() => toggleCorrect(idx)}
                  >
                    {correct.includes(idx) ? <Check className="h-4 w-4" /> : String.fromCharCode(65 + idx)}
                  </Button>
                  <Input
                    aria-label={`Option ${String.fromCharCode(65 + idx)}`}
                    className="min-h-11 flex-1"
                    placeholder={`Option ${String.fromCharCode(65 + idx)}`}
                    value={opt}
                    onChange={(e) => setOptions((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))}
                  />
                  {options.length > 2 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-11 w-11 shrink-0"
                      aria-label={`Remove option ${String.fromCharCode(65 + idx)}`}
                      onClick={() => {
                        setOptions((prev) => prev.filter((_, i) => i !== idx));
                        setCorrect((prev) => prev.filter((c) => c !== idx).map((c) => (c > idx ? c - 1 : c)));
                      }}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              ))}
              {(errors.options || errors.correct) && (
                <p className="text-xs text-destructive" role="alert">{errors.options ?? errors.correct}</p>
              )}
              {options.length < 10 && (
                <Button type="button" variant="outline" size="sm" className="min-h-11" onClick={() => setOptions((prev) => [...prev, ''])}>
                  <Plus className="mr-1.5 h-4 w-4" /> Add option
                </Button>
              )}
            </fieldset>
          )}

          {type === 'tf' && (
            <div className="flex flex-wrap gap-2 rounded-lg border p-3">
              <span className="mr-2 self-center text-sm font-medium">Correct statement:</span>
              <Button type="button" className="min-h-11" variant={answerTrue ? 'default' : 'outline'} onClick={() => setAnswerTrue(true)}>
                True
              </Button>
              <Button type="button" className="min-h-11" variant={!answerTrue ? 'default' : 'outline'} onClick={() => setAnswerTrue(false)}>
                False
              </Button>
            </div>
          )}

          {type === 'nat' && (
            <div className="grid gap-3 rounded-lg border p-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="qb-nat">Numeric answer</Label>
                <Input
                  id="qb-nat"
                  type="number"
                  step="any"
                  className="min-h-11 tabular"
                  aria-invalid={Boolean(errors.natAnswer)}
                  aria-describedby={errors.natAnswer ? 'qb-nat-err' : undefined}
                  value={natAnswer}
                  onChange={(e) => setNatAnswer(e.target.value)}
                />
                {errors.natAnswer && <p id="qb-nat-err" className="text-xs text-destructive" role="alert">{errors.natAnswer}</p>}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="qb-tol">Tolerance (±)</Label>
                <Input
                  id="qb-tol"
                  type="number"
                  step="any"
                  min="0"
                  className="min-h-11 tabular"
                  value={natTolerance}
                  onChange={(e) => setNatTolerance(e.target.value)}
                />
              </div>
            </div>
          )}

          {type === 'fib' && (
            <div className="space-y-3 rounded-lg border p-3">
              <div className="space-y-1.5">
                <Label htmlFor="qb-fib">Accepted answers (separate alternatives with |)</Label>
                <Input
                  id="qb-fib"
                  className="min-h-11"
                  aria-invalid={Boolean(errors.acceptedAnswers)}
                  aria-describedby={errors.acceptedAnswers ? 'qb-fib-err' : undefined}
                  placeholder="photosynthesis | photo synthesis"
                  value={acceptedAnswers}
                  onChange={(e) => setAcceptedAnswers(e.target.value)}
                />
                {errors.acceptedAnswers && <p id="qb-fib-err" className="text-xs text-destructive" role="alert">{errors.acceptedAnswers}</p>}
              </div>
              <div className="flex items-center gap-2">
                <Switch id="qb-case" checked={caseSensitive} onCheckedChange={setCaseSensitive} />
                <Label htmlFor="qb-case">Case sensitive grading</Label>
              </div>
            </div>
          )}

          {type === 'descriptive' && (
            <div className="grid gap-3 rounded-lg border p-3 sm:grid-cols-3">
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="qb-rubric">Marking rubric</Label>
                <Textarea
                  id="qb-rubric"
                  rows={3}
                  value={rubric}
                  onChange={(e) => setRubric(e.target.value)}
                  placeholder="2 marks: definition, 2 marks: comparison, 1 mark: example"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="qb-maxwords">Max words (optional)</Label>
                <Input
                  id="qb-maxwords"
                  type="number"
                  min={1}
                  max={5000}
                  className="min-h-11 tabular"
                  value={maxWords}
                  onChange={(e) => setMaxWords(e.target.value)}
                />
              </div>
            </div>
          )}

          {type === 'coding' && (
            <div className="space-y-3 rounded-lg border p-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="qb-starter-py">Starter code (Python)</Label>
                  <Textarea
                    id="qb-starter-py"
                    rows={4}
                    className="font-mono text-xs"
                    aria-invalid={Boolean(errors.starterCode)}
                    value={starterCode.python ?? ''}
                    onChange={(e) => setStarterCode((prev) => ({ ...prev, python: e.target.value }))}
                  />
                  {errors.starterCode && <p className="text-xs text-destructive" role="alert">{errors.starterCode}</p>}
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="qb-compare">Output comparison</Label>
                  <Select value={compare} onValueChange={(v) => setCompare(v as typeof compare)}>
                    <SelectTrigger id="qb-compare" className="min-h-11"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="exact">Exact output</SelectItem>
                      <SelectItem value="unordered">Any order (list)</SelectItem>
                      <SelectItem value="unordered_deep">Any order (nested)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="space-y-2">
                <Label>Test cases (hidden cases are stripped in student preview)</Label>
                {tests.map((tc, idx) => (
                  <div key={idx} className="grid gap-2 rounded border p-2 sm:grid-cols-12 sm:items-center">
                    <Input
                      aria-label={`Test case ${idx + 1} input`}
                      className="min-h-11 sm:col-span-4"
                      placeholder="Input (e.g. nums = [1,2])"
                      value={tc.input}
                      onChange={(e) => setTests((prev) => prev.map((x, i) => (i === idx ? { ...x, input: e.target.value } : x)))}
                    />
                    <Input
                      aria-label={`Test case ${idx + 1} expected`}
                      className="min-h-11 sm:col-span-4"
                      placeholder="Expected output"
                      value={tc.expected}
                      onChange={(e) => setTests((prev) => prev.map((x, i) => (i === idx ? { ...x, expected: e.target.value } : x)))}
                    />
                    <label className="flex min-h-11 items-center gap-2 text-xs sm:col-span-3">
                      <Checkbox
                        checked={tc.isSample}
                        onCheckedChange={(v) => setTests((prev) => prev.map((x, i) => (i === idx ? { ...x, isSample: v === true } : x)))}
                      />
                      Sample
                    </label>
                    {tests.length > 1 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-11 w-11 sm:col-span-1"
                        aria-label={`Remove test case ${idx + 1}`}
                        onClick={() => setTests((prev) => prev.filter((_, i) => i !== idx))}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                ))}
                {errors.tests && <p className="text-xs text-destructive" role="alert">{errors.tests}</p>}
                <Button type="button" variant="outline" size="sm" className="min-h-11" onClick={() => setTests((prev) => [...prev, { input: '', expected: '', isSample: false }])}>
                  <Plus className="mr-1.5 h-4 w-4" /> Add test case
                </Button>
              </div>
            </div>
          )}

          {/* Scoring & Metadata */}
          <div className="grid gap-3 sm:grid-cols-4">
            <div className="space-y-1.5">
              <Label htmlFor="qb-marks">Marks</Label>
              <Input
                id="qb-marks"
                type="number"
                step="0.25"
                min="0"
                max="100"
                className="min-h-11 tabular"
                aria-invalid={Boolean(errors.marks)}
                aria-describedby={errors.marks ? 'qb-marks-err' : undefined}
                value={marks}
                onChange={(e) => setMarks(e.target.value)}
              />
              {errors.marks && <p id="qb-marks-err" className="text-xs text-destructive" role="alert">{errors.marks}</p>}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="qb-neg">Negative marks</Label>
              <Input
                id="qb-neg"
                type="number"
                step="0.25"
                min="0"
                max="100"
                disabled={!WITH_NEGATIVE.has(type)}
                className="min-h-11 tabular"
                value={WITH_NEGATIVE.has(type) ? negativeMarks : '0'}
                onChange={(e) => setNegativeMarks(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="qb-diff">Difficulty</Label>
              <Select value={difficulty} onValueChange={(v) => setDifficulty(v as DifficultyLevel | 'none')}>
                <SelectTrigger id="qb-diff" className="min-h-11"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Unspecified</SelectItem>
                  {(Object.keys(DIFFICULTY_LABEL) as DifficultyLevel[]).map((d) => (
                    <SelectItem key={d} value={d}>{DIFFICULTY_LABEL[d]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="qb-bloom">Bloom level</Label>
              <Select value={bloomLevel} onValueChange={(v) => setBloomLevel(v as BloomLevel | 'none')}>
                <SelectTrigger id="qb-bloom" className="min-h-11"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Unspecified</SelectItem>
                  {(Object.keys(BLOOM_LABEL) as BloomLevel[]).map((b) => (
                    <SelectItem key={b} value={b}>{BLOOM_LABEL[b]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="qb-partial">Partial credit metadata</Label>
              <Select value={partialMode} onValueChange={(v) => setPartialMode(v as typeof partialMode)}>
                <SelectTrigger id="qb-partial" className="min-h-11"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Default scoring</SelectItem>
                  <SelectItem value="exact">Exact match only</SelectItem>
                  <SelectItem value="partial_positive">Partial positive</SelectItem>
                  <SelectItem value="partial_with_penalty">Partial with penalty</SelectItem>
                  <SelectItem value="rubric">Rubric-based</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="qb-partial-note">Partial credit rule note</Label>
              <Input
                id="qb-partial-note"
                className="min-h-11"
                disabled={partialMode === 'none'}
                placeholder="e.g. +0.5 per right option"
                value={partialNotes}
                onChange={(e) => setPartialNotes(e.target.value)}
              />
            </div>
          </div>

          {/* Taxonomy */}
          <div className="grid gap-3 sm:grid-cols-4">
            <div className="space-y-1.5">
              <Label htmlFor="qb-unit">Unit</Label>
              <Input id="qb-unit" className="min-h-11" value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="Unit 1" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="qb-chapter">Chapter</Label>
              <Input id="qb-chapter" className="min-h-11" value={chapter} onChange={(e) => setChapter(e.target.value)} placeholder="Trees" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="qb-topic">Topic</Label>
              <Input id="qb-topic" className="min-h-11" value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="Binary heaps" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="qb-subtopic">Subtopic</Label>
              <Input id="qb-subtopic" className="min-h-11" value={subtopic} onChange={(e) => setSubtopic(e.target.value)} placeholder="Heapify" />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="qb-time">Expected time (seconds)</Label>
              <Input
                id="qb-time"
                type="number"
                min={1}
                className="min-h-11 tabular"
                aria-invalid={Boolean(errors.expectedTime)}
                value={expectedTime}
                onChange={(e) => setExpectedTime(e.target.value)}
                placeholder="60"
              />
              {errors.expectedTime && <p className="text-xs text-destructive" role="alert">{errors.expectedTime}</p>}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="qb-sem">Semester (1–16)</Label>
              <Input
                id="qb-sem"
                type="number"
                min={1}
                max={16}
                className="min-h-11 tabular"
                aria-invalid={Boolean(errors.semesterNumber)}
                value={semesterNumber}
                onChange={(e) => setSemesterNumber(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="qb-lang">Language</Label>
              <Select value={language} onValueChange={setLanguage}>
                <SelectTrigger id="qb-lang" className="min-h-11"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {LANGUAGE_OPTIONS.map((l) => (
                    <SelectItem key={l.code} value={l.code}>{l.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="qb-tags">Tags (comma-separated)</Label>
              <Input id="qb-tags" className="min-h-11" value={tags} onChange={(e) => setTags(e.target.value)} placeholder="dsa, midterm, trees" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="qb-keywords">Keywords (comma-separated)</Label>
              <Input id="qb-keywords" className="min-h-11" value={keywords} onChange={(e) => setKeywords(e.target.value)} placeholder="priority queue, sift down" />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="qb-vis">Visibility scope</Label>
              <Select value={visibilityScope} onValueChange={(v) => setVisibilityScope(v as VisibilityScope)}>
                <SelectTrigger id="qb-vis" className="min-h-11"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {(Object.keys(VISIBILITY_LABEL) as VisibilityScope[]).map((v) => (
                    <SelectItem key={v} value={v}>{VISIBILITY_LABEL[v]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="qb-dept">Owner department</Label>
              <Select value={departmentId} onValueChange={setDepartmentId}>
                <SelectTrigger id="qb-dept" className="min-h-11"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">None</SelectItem>
                  {departments.map((d) => (
                    <SelectItem key={d.id} value={d.id}>{d.name} ({d.code})</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="qb-group">Passage / Group</Label>
              <Select value={groupId} onValueChange={setGroupId}>
                <SelectTrigger id="qb-group" className="min-h-11"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Standalone</SelectItem>
                  {groups.map((g) => (
                    <SelectItem key={g.id} value={g.id}>{g.title ?? 'Untitled passage'}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="qb-expl">Explanation (hidden from students during exam)</Label>
              <Textarea id="qb-expl" rows={3} value={explanation} onChange={(e) => setExplanation(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="qb-sol">Detailed solution (staff only)</Label>
              <Textarea id="qb-sol" rows={3} value={solutionText} onChange={(e) => setSolutionText(e.target.value)} />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="qb-changenote">Version change note (optional)</Label>
            <Input
              id="qb-changenote"
              className="min-h-11"
              maxLength={1000}
              value={changeNote}
              onChange={(e) => setChangeNote(e.target.value)}
              placeholder={isEdit ? 'Describe what changed in this revision' : 'Initial version'}
            />
          </div>

          <DialogFooter className="gap-2 sm:space-x-0">
            <Button type="button" variant="outline" className="min-h-11" onClick={() => onOpenChange(false)} disabled={save.isPending}>
              Cancel
            </Button>
            <Button type="submit" className="min-h-11" disabled={save.isPending}>
              {save.isPending ? 'Saving…' : isEdit ? 'Save new version' : 'Create question'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
