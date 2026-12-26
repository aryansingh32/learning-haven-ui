import { useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Camera, Clock, Save, ShieldAlert } from 'lucide-react';
import { post } from '@/api/client';
import { EmptyState, Field, formatDateTime, toLocalInput } from '@/components/common';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import {
  SELECT_CLS,
  type AnswerKeyReleaseMode,
  type ExamDetail,
  type FeedbackTiming,
  type NavMode,
  type ResultReleaseMode,
  type TimerMode,
} from './types';

export function RulesTab({
  orgId,
  exam,
  saving,
  onSave,
  onSnapshotCreated,
}: {
  orgId: string;
  exam: ExamDetail;
  saving: boolean;
  onSave: (body: Record<string, unknown>) => void;
  onSnapshotCreated: () => void;
}) {
  const readonly = exam.examState === 'archived';
  const [navigationMode, setNavigationMode] = useState<NavMode>(exam.navigationMode);
  const [allowBacktracking, setAllowBacktracking] = useState(exam.allowBacktracking);
  const [allowReviewFlag, setAllowReviewFlag] = useState(exam.allowReviewFlag);
  const [allowAnswerChanges, setAllowAnswerChanges] = useState(exam.allowAnswerChanges);
  const [lockAfterSection, setLockAfterSection] = useState(exam.lockAfterSection);
  const [timerMode, setTimerMode] = useState<TimerMode>(exam.timerMode);
  const [lateGraceSeconds, setLateGraceSeconds] = useState(String(exam.lateGraceSeconds));
  const [rejectLateSubmissions, setRejectLateSubmissions] = useState(exam.rejectLateSubmissions);
  const [allowResume, setAllowResume] = useState(exam.allowResume);
  const [autoSubmitOnExpiry, setAutoSubmitOnExpiry] = useState(exam.autoSubmitOnExpiry);
  const [resultRelease, setResultRelease] = useState<ResultReleaseMode>(exam.resultRelease);
  const [resultReleaseAt, setResultReleaseAt] = useState(exam.resultReleaseAt ? toLocalInput(new Date(exam.resultReleaseAt)) : '');
  const [answerKeyReleaseMode, setAnswerKeyReleaseMode] = useState<AnswerKeyReleaseMode>(exam.answerKeyReleaseMode);
  const [answerKeyReleaseAt, setAnswerKeyReleaseAt] = useState(exam.answerKeyReleaseAt ? toLocalInput(new Date(exam.answerKeyReleaseAt)) : '');
  const [feedbackTiming, setFeedbackTiming] = useState<FeedbackTiming>(exam.feedbackTiming);
  const [proctorEnabled, setProctorEnabled] = useState(Boolean(exam.proctoring?.enabled));
  const [requireFullscreen, setRequireFullscreen] = useState(Boolean(exam.proctoring?.requireFullscreen));
  const [blockClipboard, setBlockClipboard] = useState(Boolean(exam.proctoring?.blockClipboard));
  const [maxViolations, setMaxViolations] = useState(exam.proctoring?.maxViolations ? String(exam.proctoring.maxViolations) : '3');
  const [webcamSnapshots, setWebcamSnapshots] = useState(Boolean(exam.proctoring?.webcamSnapshots));

  const captureSnapshot = useMutation({
    mutationFn: () => post(`/orgs/${orgId}/exam-builder/exams/${exam.id}/snapshot-config`, {}),
    onSuccess: () => {
      toast.success('Immutable configuration snapshot recorded');
      onSnapshotCreated();
    },
    onError: (e) => toast.error(e.message),
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (answerKeyReleaseMode === 'scheduled' && !answerKeyReleaseAt) {
      toast.error('Set a date and time for scheduled answer key release.');
      return;
    }
    onSave({
      navigationMode,
      allowBacktracking,
      allowReviewFlag,
      allowAnswerChanges,
      lockAfterSection,
      timerMode,
      lateGraceSeconds: Number(lateGraceSeconds) || 0,
      rejectLateSubmissions,
      allowResume,
      autoSubmitOnExpiry,
      resultRelease,
      resultReleaseAt: resultReleaseAt ? new Date(resultReleaseAt).toISOString() : null,
      answerKeyReleaseMode,
      answerKeyReleaseAt: answerKeyReleaseMode === 'scheduled' && answerKeyReleaseAt ? new Date(answerKeyReleaseAt).toISOString() : null,
      feedbackTiming,
      proctoring: {
        enabled: proctorEnabled,
        requireFullscreen: proctorEnabled && requireFullscreen,
        blockClipboard: proctorEnabled && blockClipboard,
        warnFirst: true,
        maxViolations: proctorEnabled && maxViolations ? Number(maxViolations) : null,
        webcamSnapshots: proctorEnabled && webcamSnapshots,
      },
    });
  };

  return (
    <div className="space-y-6">
      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Navigation */}
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Navigation & Candidate Controls</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <Field label="Navigation mode" htmlFor="rl-nav">
              <select id="rl-nav" disabled={readonly} className={SELECT_CLS} value={navigationMode} onChange={(e) => setNavigationMode(e.target.value as NavMode)}>
                <option value="free">Free navigation (jump to any question)</option>
                <option value="sequential">Sequential (one question at a time)</option>
              </select>
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex items-center justify-between gap-3 rounded-md border p-3">
                <label htmlFor="rl-back" className="text-sm font-medium">Allow backtracking</label>
                <Switch id="rl-back" disabled={readonly} checked={allowBacktracking} onCheckedChange={setAllowBacktracking} />
              </div>
              <div className="flex items-center justify-between gap-3 rounded-md border p-3">
                <label htmlFor="rl-flag" className="text-sm font-medium">Allow mark for review</label>
                <Switch id="rl-flag" disabled={readonly} checked={allowReviewFlag} onCheckedChange={setAllowReviewFlag} />
              </div>
              <div className="flex items-center justify-between gap-3 rounded-md border p-3">
                <label htmlFor="rl-change" className="text-sm font-medium">Allow changing saved answers</label>
                <Switch id="rl-change" disabled={readonly} checked={allowAnswerChanges} onCheckedChange={setAllowAnswerChanges} />
              </div>
              <div className="flex items-center justify-between gap-3 rounded-md border p-3">
                <label htmlFor="rl-lock-sec" className="text-sm font-medium">Lock after leaving section</label>
                <Switch id="rl-lock-sec" disabled={readonly} checked={lockAfterSection} onCheckedChange={setLockAfterSection} />
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Timer & Submission */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg"><Clock className="h-4 w-4" /> Timer & Submission Policy</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Timer mode" htmlFor="rl-timer">
                <select id="rl-timer" disabled={readonly} className={SELECT_CLS} value={timerMode} onChange={(e) => setTimerMode(e.target.value as TimerMode)}>
                  <option value="whole">Whole exam timer</option>
                  <option value="section">Per-section timers</option>
                  <option value="question">Per-question timers</option>
                </select>
              </Field>
              <Field label="Late submission grace (seconds)" htmlFor="rl-grace" hint="0–3600 seconds buffer after close.">
                <Input id="rl-grace" type="number" min={0} max={3600} disabled={readonly} className="min-h-11" value={lateGraceSeconds} onChange={(e) => setLateGraceSeconds(e.target.value)} />
              </Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="flex items-center justify-between gap-3 rounded-md border p-3">
                <label htmlFor="rl-reject-late" className="text-sm font-medium">Reject late submissions</label>
                <Switch id="rl-reject-late" disabled={readonly} checked={rejectLateSubmissions} onCheckedChange={setRejectLateSubmissions} />
              </div>
              <div className="flex items-center justify-between gap-3 rounded-md border p-3">
                <label htmlFor="rl-resume" className="text-sm font-medium">Allow attempt resume</label>
                <Switch id="rl-resume" disabled={readonly} checked={allowResume} onCheckedChange={setAllowResume} />
              </div>
              <div className="flex items-center justify-between gap-3 rounded-md border p-3">
                <label htmlFor="rl-auto" className="text-sm font-medium">Auto-submit on expiry</label>
                <Switch id="rl-auto" disabled={readonly} checked={autoSubmitOnExpiry} onCheckedChange={setAutoSubmitOnExpiry} />
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Release Timing */}
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Results, Answer Key & Feedback Release</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Result release" htmlFor="rl-res-mode">
              <select id="rl-res-mode" disabled={readonly} className={SELECT_CLS} value={resultRelease} onChange={(e) => setResultRelease(e.target.value as ResultReleaseMode)}>
                <option value="after_close">After exam closes</option>
                <option value="immediately">Immediately on submit</option>
                <option value="manual">Manual release</option>
              </select>
            </Field>
            <Field label="Scheduled result release (optional)" htmlFor="rl-res-at">
              <Input id="rl-res-at" type="datetime-local" disabled={readonly} className="min-h-11" value={resultReleaseAt} onChange={(e) => setResultReleaseAt(e.target.value)} />
            </Field>
            <Field label="Feedback timing" htmlFor="rl-fb">
              <select id="rl-fb" disabled={readonly} className={SELECT_CLS} value={feedbackTiming} onChange={(e) => setFeedbackTiming(e.target.value as FeedbackTiming)}>
                <option value="after_result">After results released</option>
                <option value="immediate">Immediate</option>
                <option value="after_close">After exam closes</option>
                <option value="manual">Manual</option>
                <option value="never">Never</option>
              </select>
            </Field>
            <Field label="Answer key release" htmlFor="rl-key-mode">
              <select id="rl-key-mode" disabled={readonly} className={SELECT_CLS} value={answerKeyReleaseMode} onChange={(e) => setAnswerKeyReleaseMode(e.target.value as AnswerKeyReleaseMode)}>
                <option value="manual">Manual release</option>
                <option value="after_result">After results released</option>
                <option value="after_close">After exam closes</option>
                <option value="scheduled">Scheduled date/time</option>
                <option value="never">Never</option>
              </select>
            </Field>
            {answerKeyReleaseMode === 'scheduled' && (
              <Field label="Answer key release time" htmlFor="rl-key-at">
                <Input id="rl-key-at" type="datetime-local" required disabled={readonly} className="min-h-11" value={answerKeyReleaseAt} onChange={(e) => setAnswerKeyReleaseAt(e.target.value)} />
              </Field>
            )}
          </CardContent>
        </Card>

        {/* Proctoring */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg"><ShieldAlert className="h-4 w-4" /> Lockdown & Proctoring Policy</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between gap-4 rounded-md border p-3">
              <label htmlFor="rl-proc" className="text-sm font-medium">Enable lockdown proctoring</label>
              <Switch id="rl-proc" disabled={readonly} checked={proctorEnabled} onCheckedChange={setProctorEnabled} />
            </div>
            {proctorEnabled && (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="flex items-center justify-between gap-2 rounded-md border p-3">
                  <label htmlFor="rl-fs" className="text-sm">Require fullscreen</label>
                  <Switch id="rl-fs" disabled={readonly} checked={requireFullscreen} onCheckedChange={setRequireFullscreen} />
                </div>
                <div className="flex items-center justify-between gap-2 rounded-md border p-3">
                  <label htmlFor="rl-cb" className="text-sm">Block clipboard</label>
                  <Switch id="rl-cb" disabled={readonly} checked={blockClipboard} onCheckedChange={setBlockClipboard} />
                </div>
                <div className="flex items-center justify-between gap-2 rounded-md border p-3">
                  <label htmlFor="rl-cam" className="text-sm">Webcam snapshots</label>
                  <Switch id="rl-cam" disabled={readonly} checked={webcamSnapshots} onCheckedChange={setWebcamSnapshots} />
                </div>
                <Field label="Max violations" htmlFor="rl-mv">
                  <Input id="rl-mv" type="number" min={1} max={50} disabled={readonly} className="min-h-11" value={maxViolations} onChange={(e) => setMaxViolations(e.target.value)} />
                </Field>
              </div>
            )}
          </CardContent>
        </Card>

        {!readonly && (
          <div className="flex justify-end">
            <Button type="submit" className="min-h-11" disabled={saving}>
              <Save className="mr-2 h-4 w-4" /> {saving ? 'Saving…' : 'Save Rules & Release'}
            </Button>
          </div>
        )}
      </form>

      {/* Immutable Config Snapshots */}
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-lg"><Camera className="h-4 w-4" /> Immutable Config Snapshots</CardTitle>
            <CardDescription>Audit-grade frozen records of exam rules, sections, and audience at publish or on demand (cannot be altered or deleted).</CardDescription>
          </div>
          <Button type="button" variant="outline" className="min-h-11" disabled={captureSnapshot.isPending} onClick={() => captureSnapshot.mutate()}>
            Capture Snapshot
          </Button>
        </CardHeader>
        <CardContent>
          {exam.snapshots.length === 0 ? (
            <EmptyState title="No configuration snapshots yet">Snapshots are automatically created when an exam is scheduled, published, or activated.</EmptyState>
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full text-sm">
                <thead className="border-b bg-muted/40 text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2 font-medium">Version</th>
                    <th className="px-4 py-2 font-medium">Captured At</th>
                    <th className="px-4 py-2 font-medium">Captured By</th>
                    <th className="px-4 py-2 font-medium">Scope</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {exam.snapshots.map((s) => (
                    <tr key={s.id}>
                      <td className="px-4 py-2"><Badge variant="outline">v{s.configVersion}</Badge></td>
                      <td className="px-4 py-2 whitespace-nowrap">{formatDateTime(s.createdAt)}</td>
                      <td className="px-4 py-2 text-muted-foreground">{s.createdByName ?? 'System'}</td>
                      <td className="px-4 py-2 text-xs text-muted-foreground">{s.attemptId ? `Attempt ${s.attemptId.slice(0, 8)}` : 'Exam-wide'}</td>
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
