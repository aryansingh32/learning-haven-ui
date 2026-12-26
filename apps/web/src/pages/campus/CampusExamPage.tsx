import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  ArrowLeft, ArrowRight, Clock, Loader2, ShieldCheck, Maximize, Flag, Eraser, CheckCircle2,
  AlertTriangle, LayoutGrid, CloudOff, Check, ShieldAlert, BookOpenText, Info, Layers, Camera, CameraOff,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { useMyAssignments } from '@/hooks/useCampus';
import {
  CampusApiError, campusHeartbeat, fetchAttemptView, finishCampusSection, flushPendingKeepalive, reportProctoringEvent, runCampusCode, saveCampusAnswer, startAssignment, submitCampusAttempt,
  type AnswerStatus, type AttemptAnswer, type AttemptView, type CodeLanguage, type ExamQuestion, type MyAssignment, type ProctoringEvent, type SubmissionReceipt,
} from '@/services/campus.service';
import { CodingQuestion } from '@/features/campus/CodingQuestion';
import { enterFullscreen, exitFullscreen, fullscreenSupported, useLockdown } from '@/features/campus/useLockdown';
import { assignmentStatus, formatWhen } from '@/features/campus/assignmentStatus';
import { cameraSupported, requestCamera, stopCamera, useWebcamSnapshots } from '@/features/campus/useWebcamSnapshots';

/** What the student is told when an integrity check fires (the invigilator sees it too). */
const SIGNAL_NOTICE: Partial<Record<ProctoringEvent, string>> = {
  multiple_screens: 'A second screen is connected. Disconnect it. Your invigilator can see this.',
  devtools_open: "Developer tools aren't allowed during the test. This was noted for your invigilator.",
  screenshot_key: "Screenshots aren't allowed during the test. This was noted for your invigilator.",
  large_paste: 'A large block of text appeared at once. This was noted for your invigilator.',
  camera_off: 'Your camera is off. This test takes webcam photos, so your invigilator can see that the camera was off.',
};

type SavePayload = {
  selectedOptions?: string[] | null; natValue?: number | null; textValue?: string | null;
  code?: string | null; language?: CodeLanguage | null;
  markedForReview?: boolean;
};
type SaveState = 'idle' | 'saving' | 'saved' | 'error';

const LETTERS = 'ABCDEFGHIJ';
const TEXT_TYPES = new Set(['fib', 'descriptive']);
const SINGLE = new Set(['mcq', 'tf']);
const countWords = (t: string) => t.trim().split(/\s+/).filter(Boolean).length;

function formatClock(totalSeconds: number) {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${String(m).padStart(2, '0')}:${ss}`;
}

/** Same rule the server applies, so the palette updates instantly. */
function statusFor(payload: SavePayload): AnswerStatus {
  const hasAnswer = Boolean(payload.selectedOptions?.length) || (payload.natValue !== undefined && payload.natValue !== null)
    || Boolean(payload.code?.trim()) || Boolean(payload.textValue?.trim());
  if (hasAnswer) return payload.markedForReview ? 'answered_marked' : 'answered';
  return payload.markedForReview ? 'marked_for_review' : 'visited';
}

const isMarked = (s?: AnswerStatus) => s === 'marked_for_review' || s === 'answered_marked';
const isAnswered = (s?: AnswerStatus) => s === 'answered' || s === 'answered_marked';

function paletteClass(status: AnswerStatus | undefined, current: boolean) {
  return cn(
    'h-9 w-9 rounded-lg flex items-center justify-center text-xs font-bold border transition-all relative',
    current && 'ring-2 ring-offset-2 ring-offset-background ring-primary',
    status === 'answered' && 'bg-success text-success-foreground border-success',
    status === 'answered_marked' && 'bg-purple-500 text-white border-purple-600',
    status === 'marked_for_review' && 'bg-purple-200 text-purple-900 border-purple-300 dark:bg-purple-900/60 dark:text-purple-100 dark:border-purple-700',
    status === 'visited' && 'bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/40',
    (!status || status === 'not_visited') && 'bg-secondary text-muted-foreground border-border',
  );
}

// ─── Instructions screen ─────────────────────────────────────────────────

function ExamIntro({ a, onStart, starting, camera, onCamera }: {
  a: MyAssignment; onStart: () => void; starting: boolean;
  /** Webcam tests: the camera stream the student allowed (kept for the whole test). */
  camera: MediaStream | null; onCamera: (stream: MediaStream | null) => void;
}) {
  const navigate = useNavigate();
  const [ack, setAck] = useState(false);
  const p = a.proctoring;
  const resuming = a.latestStatus === 'in_progress';
  const fsNote = p?.enabled && p.requireFullscreen && !fullscreenSupported();

  return (
    <div className="min-h-screen bg-depth">
      <div className="max-w-2xl mx-auto px-4 py-8 sm:py-12 space-y-5">
        <Button variant="ghost" size="sm" onClick={() => navigate('/college')}><ArrowLeft className="mr-2 h-4 w-4" /> My College</Button>

        <div className="card-glass rounded-2xl p-6 sm:p-8 border border-border/40 space-y-6">
          <div>
            <p className="text-xs text-muted-foreground font-semibold uppercase tracking-wider">{a.college} · {a.batch}</p>
            <h1 className="text-2xl font-display font-bold text-foreground mt-1">{a.title}</h1>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div className="rounded-xl bg-secondary/40 p-3">
              <p className="text-[11px] text-muted-foreground font-semibold uppercase tracking-wider">Duration</p>
              <p className="text-lg font-display font-bold text-foreground">{a.durationMinutes} min</p>
              {Boolean(a.extraPercent) && <p className="text-[11px] font-semibold text-success">includes your {a.extraPercent}% extra time</p>}
            </div>
            <div className="rounded-xl bg-secondary/40 p-3">
              <p className="text-[11px] text-muted-foreground font-semibold uppercase tracking-wider">Attempt</p>
              <p className="text-lg font-display font-bold text-foreground">
                {resuming ? a.attemptsUsed : a.attemptsUsed + 1} of {a.maxAttempts}
              </p>
            </div>
            <div className="rounded-xl bg-secondary/40 p-3 col-span-2 sm:col-span-1">
              <p className="text-[11px] text-muted-foreground font-semibold uppercase tracking-wider">Closes</p>
              <p className="text-sm font-bold text-foreground mt-1">{formatWhen(a.closesAt)}</p>
            </div>
          </div>

          {a.instructions && (
            <div className="rounded-xl border border-border/50 bg-background/50 p-4">
              <p className="text-xs font-bold text-foreground mb-1.5 flex items-center gap-1.5"><Info className="w-3.5 h-3.5 text-primary" /> From your faculty</p>
              <p className="text-sm text-muted-foreground whitespace-pre-wrap">{a.instructions}</p>
            </div>
          )}

          <div className="rounded-xl border border-primary/20 bg-primary/5 p-4 space-y-2 text-sm">
            <p className="font-bold text-foreground">How this works</p>
            <ul className="space-y-1.5 text-muted-foreground">
              <li className="flex gap-2"><Check className="w-4 h-4 text-success shrink-0 mt-0.5" /><span>Every answer saves the moment you pick it. You can change it any time before submitting.</span></li>
              <li className="flex gap-2"><Check className="w-4 h-4 text-success shrink-0 mt-0.5" /><span>The timer runs on the server. If your browser closes, reopen this page and press <strong className="text-foreground">Resume</strong>.</span></li>
              <li className="flex gap-2"><Check className="w-4 h-4 text-success shrink-0 mt-0.5" /><span>Use <strong className="text-foreground">Mark for review</strong> to flag a question you want to revisit.</span></li>
              <li className="flex gap-2"><Check className="w-4 h-4 text-success shrink-0 mt-0.5" /><span>When time runs out, your saved answers are submitted automatically.</span></li>
            </ul>
          </div>

          {a.timedSections && a.timedSections.length > 0 && (
            <div className="rounded-xl border border-primary/20 bg-background/50 p-4 space-y-2 text-sm">
              <p className="font-bold text-foreground flex items-center gap-2"><Layers className="w-4 h-4 text-primary" /> Timed sections</p>
              <p className="text-muted-foreground">You'll take one section at a time. When a section's time is up (or you finish it), the next one starts, and you can't go back.</p>
              <ol className="space-y-1">
                {a.timedSections.map((x, i) => (
                  <li key={i} className="flex justify-between rounded-lg bg-secondary/40 px-3 py-1.5">
                    <span className="text-foreground font-medium">{i + 1}. {x.name}</span>
                    <span className="text-muted-foreground tabular-nums">{x.minutes} min</span>
                  </li>
                ))}
              </ol>
            </div>
          )}

          {p?.enabled && (
            <div className="rounded-xl border border-reward/30 bg-reward/5 p-4 space-y-2 text-sm">
              <p className="font-bold text-foreground flex items-center gap-2"><ShieldCheck className="w-4 h-4 text-reward" /> This test is proctored</p>
              <ul className="space-y-1.5 text-muted-foreground list-disc pl-5">
                {p.requireFullscreen && <li>It runs in full screen. Leaving full screen pauses the test until you return.</li>}
                <li>Switching tabs or apps is recorded.{p.warnFirst ? ' The first time is only a warning.' : ''}</li>
                {p.maxViolations !== null && <li>After <strong className="text-foreground">{p.maxViolations}</strong> violation{p.maxViolations === 1 ? '' : 's'}, the test submits automatically.</li>}
                {p.blockClipboard && <li>Copy, paste and right-click are turned off.</li>}
                <li>The test stays on this device. Continuing it on another device is a violation. Your device and network address are recorded.</li>
                <li>Second screens, screenshots and developer tools are noted for your invigilator.</li>
                {p.webcamSnapshots && <li>Your webcam takes a small photo at a few random moments (no video, no sound). Only your college's invigilators see them, and they are deleted after 90 days.</li>}
                <li>Close other apps and notifications before you begin.</li>
              </ul>
              {fsNote && <p className="text-xs text-muted-foreground">Your browser can't go full screen, so this test runs in a normal window. Tab switches are still recorded.</p>}
            </div>
          )}

          {p?.enabled && p.webcamSnapshots && <CameraCheck camera={camera} onCamera={onCamera} />}

          <BrowserCheck needsFullscreen={Boolean(p?.enabled && p.requireFullscreen)} />

          <label className="flex items-start gap-3 text-sm cursor-pointer">
            <Checkbox checked={ack} onCheckedChange={(v) => setAck(v === true)} className="mt-0.5" />
            <span className="text-foreground">
              I have read the instructions and I'm ready to begin.{p?.enabled ? ' I agree to the proctoring rules above; my agreement is recorded with the test.' : ''}
            </span>
          </label>

          <Button className="w-full h-12 text-base" disabled={!ack || starting} onClick={onStart}>
            {starting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            {resuming ? 'Resume test' : 'Begin test'}
            {!starting && <ArrowRight className="ml-2 h-4 w-4" />}
          </Button>
        </div>
      </div>
    </div>
  );
}

/** The rules shown on the start screen, as recorded with the student's consent. */
function examRules(p: MyAssignment['proctoring'] | undefined): string[] {
  if (!p?.enabled) return ['Answers save automatically; the test submits when time runs out'];
  return [
    ...(p.requireFullscreen ? ['Runs in full screen'] : []),
    'Switching tabs or apps is recorded',
    ...(p.maxViolations !== null ? [`Submits automatically after ${p.maxViolations} violations`] : []),
    ...(p.blockClipboard ? ['Copy, paste and right-click are off'] : []),
    'Stays on this device; device and network address are recorded',
    'Second screens, screenshots and developer tools are noted',
    ...(p.webcamSnapshots ? ['Webcam photos at random moments, seen only by invigilators, deleted after 90 days'] : []),
  ];
}

/** Webcam tests: allow the camera before starting and see what it shows. */
function CameraCheck({ camera, onCamera }: { camera: MediaStream | null; onCamera: (stream: MediaStream | null) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [asking, setAsking] = useState(false);
  const [refused, setRefused] = useState(false);
  useEffect(() => {
    if (video.current) video.current.srcObject = camera;
  }, [camera]);

  const ask = async () => {
    setAsking(true);
    const stream = await requestCamera();
    setAsking(false);
    setRefused(!stream);
    onCamera(stream);
  };

  return (
    <div className="rounded-xl border border-border/50 bg-background/50 p-4 text-sm space-y-3">
      <p className="font-bold text-foreground flex items-center gap-2"><Camera className="w-4 h-4 text-primary" /> Camera</p>
      {camera ? (
        <div className="flex items-center gap-3">
          <video ref={video} autoPlay muted playsInline aria-label="Your camera preview" className="w-32 h-24 rounded-lg bg-black object-cover -scale-x-100" />
          <p className="text-muted-foreground">Camera is on. Make sure your face is clearly visible and the room is lit.</p>
        </div>
      ) : (
        <>
          <p className="text-muted-foreground">
            {!cameraSupported()
              ? "This browser can't use a camera. You can still take the test; your invigilator will see that the camera was off."
              : refused
                ? 'The camera was blocked. Allow it from the camera icon in the address bar and try again, or begin without it. Your invigilator will see that the camera was off.'
                : 'This test takes a few webcam photos. Allow your camera before you begin.'}
          </p>
          {cameraSupported() && (
            <Button type="button" variant="outline" size="sm" onClick={() => void ask()} disabled={asking}>
              {asking ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : refused ? <CameraOff className="mr-2 h-4 w-4" /> : <Camera className="mr-2 h-4 w-4" />}
              {refused ? 'Try again' : 'Allow camera'}
            </Button>
          )}
        </>
      )}
    </div>
  );
}

/** Quick checks before a test, so problems show up before the clock starts. */
function BrowserCheck({ needsFullscreen }: { needsFullscreen: boolean }) {
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true); const off = () => setOnline(false);
    window.addEventListener('online', on); window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);
  const storage = useMemo(() => {
    try { localStorage.setItem('__campus_check', '1'); localStorage.removeItem('__campus_check'); return true; } catch { return false; }
  }, []);
  const checks = [
    { ok: online, label: online ? 'Connected to the internet' : "You're offline. Connect before you begin" },
    { ok: storage, label: storage ? 'Browser storage works' : 'Your browser blocks storage (private mode?). Answers still save to the server, but use a normal window if you can.', warn: true },
    ...(needsFullscreen ? [{ ok: fullscreenSupported(), label: fullscreenSupported() ? 'Full screen is available' : "This browser can't go full screen. The test will run in a normal window", warn: true }] : []),
    { ok: window.innerWidth >= 360, label: window.innerWidth >= 360 ? 'Screen is wide enough' : 'Your screen is very narrow. Turn your phone sideways or use a laptop', warn: true },
  ];
  return (
    <div className="rounded-xl border border-border/50 bg-background/50 p-4 text-sm" aria-live="polite">
      <p className="mb-2 font-bold text-foreground">Device check</p>
      <ul className="space-y-1">
        {checks.map((c) => (
          <li key={c.label} className="flex items-start gap-2">
            {c.ok ? <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" /> : <Info className={cn('mt-0.5 h-4 w-4 shrink-0', c.warn ? 'text-reward' : 'text-red-600 dark:text-red-400')} />}
            <span className={c.ok ? 'text-muted-foreground' : 'text-foreground'}>{c.label}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ─── One question ────────────────────────────────────────────────────────

function QuestionView({
  q, index, total, answer, natDraft, onSelect, onNat, textDraft, onText,
}: {
  q: ExamQuestion; index: number; total: number; answer?: AttemptAnswer; natDraft: string;
  onSelect: (optionId: string) => void; onNat: (value: string) => void;
  textDraft: string; onText: (value: string) => void;
}) {
  const selected = answer?.selected_options ?? [];
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="font-bold text-foreground">Question {index + 1} <span className="text-muted-foreground font-medium">of {total}</span></span>
        {q.section && <span className="px-2 py-0.5 rounded-full bg-secondary text-muted-foreground font-semibold">{q.section}</span>}
        <span className="px-2 py-0.5 rounded-full bg-success/10 text-success font-semibold">+{q.marks}</span>
        {q.negativeMarks > 0 && <span className="px-2 py-0.5 rounded-full bg-red-500/10 text-red-600 dark:text-red-400 font-semibold">−{q.negativeMarks} if wrong</span>}
        {q.type === 'msq' && <span className="px-2 py-0.5 rounded-full bg-primary/10 text-primary font-semibold">Select all that apply</span>}
      </div>

      {q.passage && (
        <div className="rounded-xl border border-border/50 bg-secondary/30 p-4">
          <p className="text-xs font-bold text-muted-foreground mb-2 flex items-center gap-1.5"><BookOpenText className="w-3.5 h-3.5" /> Read this first</p>
          <p className="text-sm text-foreground whitespace-pre-wrap leading-relaxed">{q.passage}</p>
        </div>
      )}

      <p id={`q-body-${q.id}`} className="text-lg leading-relaxed text-foreground whitespace-pre-wrap">{q.body}</p>

      {(q.type === 'mcq' || q.type === 'msq' || q.type === 'tf') && (
        <div
          className="space-y-2.5"
          role={SINGLE.has(q.type) ? 'radiogroup' : 'group'}
          aria-labelledby={`q-body-${q.id}`}
        >
          {q.options?.map((opt, i) => {
            const on = selected.includes(opt.id);
            return (
              <button
                key={opt.id}
                type="button"
                role={SINGLE.has(q.type) ? 'radio' : 'checkbox'}
                aria-checked={on}
                onClick={() => onSelect(opt.id)}
                className={cn(
                  'w-full flex items-center gap-3 p-3.5 rounded-xl border text-left transition-all',
                  on ? 'border-primary bg-primary/10 shadow-sm' : 'border-border/60 bg-background/60 hover:border-primary/40 hover:bg-primary/5',
                )}
              >
                <span className={cn(
                  'w-8 h-8 shrink-0 flex items-center justify-center text-sm font-bold border transition-colors',
                  SINGLE.has(q.type) ? 'rounded-full' : 'rounded-lg',
                  on ? 'bg-primary text-primary-foreground border-primary' : 'bg-secondary text-muted-foreground border-border',
                )}>
                  {on && q.type === 'msq' ? <Check className="w-4 h-4" /> : LETTERS[i]}
                </span>
                <span className="text-sm sm:text-base text-foreground">{opt.text}</span>
              </button>
            );
          })}
        </div>
      )}

      {q.type === 'fib' && (
        <div className="max-w-md space-y-1.5">
          <label htmlFor={`fib-${q.id}`} className="text-xs font-semibold text-muted-foreground">Type the missing word or phrase</label>
          <Input id={`fib-${q.id}`} type="text" autoComplete="off" spellCheck={false} maxLength={500} value={textDraft}
            onChange={(e) => onText(e.target.value)} className="h-12 text-lg" />
        </div>
      )}

      {q.type === 'descriptive' && (
        <div className="space-y-1.5">
          <label htmlFor={`essay-${q.id}`} className="text-xs font-semibold text-muted-foreground">Write your answer (an evaluator marks it after you submit)</label>
          <textarea id={`essay-${q.id}`} rows={10} value={textDraft} onChange={(e) => onText(e.target.value)}
            className="w-full rounded-xl border border-border/60 bg-background/60 p-3 text-base leading-relaxed text-foreground focus:outline-none focus:ring-2 focus:ring-primary" />
          <p className={cn('text-xs', q.maxWords && countWords(textDraft) > q.maxWords ? 'text-red-600 dark:text-red-400 font-semibold' : 'text-muted-foreground')} aria-live="polite">
            {countWords(textDraft)} {countWords(textDraft) === 1 ? 'word' : 'words'}{q.maxWords ? ` of ${q.maxWords}` : ''}
            {q.maxWords && countWords(textDraft) > q.maxWords ? ' · shorten it to save' : ''}
          </p>
        </div>
      )}

      {q.type === 'nat' && (
        <div className="max-w-xs space-y-1.5">
          <label htmlFor={`nat-${q.id}`} className="text-xs font-semibold text-muted-foreground">Type your answer (a number)</label>
          <Input
            id={`nat-${q.id}`}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            value={natDraft}
            onChange={(e) => onNat(e.target.value)}
            placeholder="e.g. 42 or 3.5"
            className="h-12 text-lg font-mono"
          />
          {natDraft.trim() !== '' && !Number.isFinite(Number(natDraft)) && (
            <p className="text-xs text-red-600 dark:text-red-400">That isn't a number yet.</p>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Palette (sidebar on desktop, sheet on mobile) ──────────────────────

function Palette({
  questions, answers, current, onJump,
}: { questions: ExamQuestion[]; answers: Record<string, AttemptAnswer>; current: number; onJump: (i: number) => void }) {
  const counts = questions.reduce(
    (acc, q) => {
      const s = answers[q.id]?.status ?? 'not_visited';
      if (isAnswered(s)) acc.answered += 1;
      else if (s === 'visited') acc.skipped += 1;
      else if (s === 'not_visited') acc.notVisited += 1;
      if (isMarked(s)) acc.marked += 1;
      return acc;
    },
    { answered: 0, skipped: 0, marked: 0, notVisited: 0 }
  );
  const sections = [...new Set(questions.map((q) => q.section ?? ''))];

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-2 text-xs">
        <div className="flex items-center gap-2"><span className="h-3 w-3 rounded bg-success" /> Answered <b className="ml-auto text-foreground">{counts.answered}</b></div>
        <div className="flex items-center gap-2"><span className="h-3 w-3 rounded bg-red-500/30 border border-red-500/40" /> Skipped <b className="ml-auto text-foreground">{counts.skipped}</b></div>
        <div className="flex items-center gap-2"><span className="h-3 w-3 rounded bg-purple-400" /> For review <b className="ml-auto text-foreground">{counts.marked}</b></div>
        <div className="flex items-center gap-2"><span className="h-3 w-3 rounded bg-secondary border border-border" /> Not seen <b className="ml-auto text-foreground">{counts.notVisited}</b></div>
      </div>
      {sections.map((section) => (
        <div key={section || 'all'} className="space-y-2">
          {section && <p className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">{section}</p>}
          <div className="grid grid-cols-5 gap-2">
            {questions.map((q, i) => ((q.section ?? '') === section ? (
              <button key={q.id} onClick={() => onJump(i)} className={paletteClass(answers[q.id]?.status, i === current)} aria-label={`Question ${i + 1}`}>
                {i + 1}
                {isMarked(answers[q.id]?.status) && <Flag className="absolute -top-1 -right-1 w-3 h-3 text-purple-600 fill-purple-400" />}
              </button>
            ) : null))}
          </div>
        </div>
      ))}
    </div>
  );
}

// ─── The exam ────────────────────────────────────────────────────────────

function ExamRunner({ initial, collegeName, onSectionChange, camera = null }: {
  initial: AttemptView; collegeName?: string;
  /** Webcam tests: the camera the student allowed on the start screen. */
  camera?: MediaStream | null;
  /** Timed sections: called with the attempt's next section once this one has closed. */
  onSectionChange?: (view: AttemptView) => void;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const attemptId = initial.attemptId;
  const questions = initial.questions;

  const pendingKey = `campus-pending:${attemptId}`;
  const unsyncedKey = `campus-unsynced:${attemptId}`;
  const questionIds = useMemo(() => new Set(questions.map((x) => x.id)), [questions]);

  const readStoredPending = (): Array<[string, SavePayload]> => {
    try {
      const raw = sessionStorage.getItem(pendingKey);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as Record<string, SavePayload>;
      if (!parsed || typeof parsed !== 'object') return [];
      return Object.entries(parsed).filter(([qid, v]) => questionIds.has(qid) && v && typeof v === 'object');
    } catch {
      return [];
    }
  };

  const [answers, setAnswers] = useState<Record<string, AttemptAnswer>>(() => {
    const base = Object.fromEntries((initial.answers ?? []).map((a) => [a.question_id, a]));
    for (const [qid, payload] of readStoredPending()) {
      const prev = base[qid];
      const code = payload.code !== undefined ? payload.code : prev?.code ?? null;
      const language = payload.language !== undefined ? payload.language : prev?.language ?? null;
      const text = payload.textValue !== undefined ? payload.textValue : prev?.text_value ?? null;
      const selectedOptions = payload.selectedOptions !== undefined ? (payload.selectedOptions?.length ? payload.selectedOptions : null) : prev?.selected_options ?? null;
      const natValue = payload.natValue !== undefined ? payload.natValue : prev?.nat_value ?? null;
      base[qid] = {
        question_id: qid,
        status: statusFor({ selectedOptions, natValue, textValue: text, code, markedForReview: payload.markedForReview ?? isMarked(prev?.status) }),
        selected_options: selectedOptions,
        nat_value: natValue,
        code,
        language,
        text_value: text,
      };
    }
    return base;
  });
  const answersRef = useRef(answers);
  useEffect(() => { answersRef.current = answers; }, [answers]);

  const [current, setCurrent] = useState(0);
  const [natDraft, setNatDraft] = useState('');
  const [textDraft, setTextDraft] = useState('');
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [syncError, setSyncError] = useState<string | null>(null);
  const [rejectedAnswers, setRejectedAnswers] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [violations, setViolations] = useState(initial.violationCount);
  const [warning, setWarning] = useState<null | { kind: 'warning' | 'violation'; count: number; max: number | null }>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [hasBeenFullscreen, setHasBeenFullscreen] = useState(false);
  // Coding questions: chosen language per question, and edited code per question + language.
  const [codeLang, setCodeLang] = useState<Record<string, CodeLanguage>>({});
  const [codeText, setCodeText] = useState<Record<string, string>>({});

  // Timed sections: the clock counts down the current section, not the whole test.
  const sections = initial.sections && initial.currentSection ? initial.sections : null;
  const sectionIndex = initial.currentSection?.index ?? 0;
  const section = sections?.[sectionIndex] ?? null;
  const nextSection = sections?.[sectionIndex + 1] ?? null;
  // "Finish section" instead of "Submit" until the last section.
  const midSections = Boolean(sections && nextSection);

  // Server-corrected clock: the server decides when time is up.
  const clockOffset = useRef(new Date(initial.serverNow).getTime() - Date.now());
  const expiresAt = new Date(sections ? initial.currentSection!.endsAt : initial.expiresAt).getTime();
  const secondsLeft = () => (expiresAt - (Date.now() + clockOffset.current)) / 1000;
  const [remaining, setRemaining] = useState(secondsLeft);

  const pending = useRef(new Map<string, SavePayload>());
  const lastSavedRef = useRef<Record<string, AttemptAnswer>>(
    Object.fromEntries((initial.answers ?? []).map((a) => [a.question_id, a])),
  );
  const rejectedPayloadsRef = useRef(new Map<string, { payload: SavePayload; message: string }>());
  const inFlight = useRef(false);
  const flushPromiseRef = useRef<Promise<void> | null>(null);
  const retryTimer = useRef<ReturnType<typeof setTimeout>>();
  const natTimer = useRef<ReturnType<typeof setTimeout>>();
  const textTimer = useRef<ReturnType<typeof setTimeout>>();
  const codeTimer = useRef<ReturnType<typeof setTimeout>>();
  const natPending = useRef<{ qid: string; value: string } | null>(null);
  const textPending = useRef<{ qid: string; question: ExamQuestion; value: string } | null>(null);
  /** Code typed but not yet queued (saves are debounced while typing). */
  const codePending = useRef<{ qid: string; payload: SavePayload } | null>(null);
  const finished = useRef(false);

  const q = questions[current];

  const tooLong = (x: ExamQuestion, text: string) => x.type === 'descriptive' && !!x.maxWords && countWords(text) > x.maxWords;

  const persistPending = useCallback(() => {
    try {
      if (pending.current.size === 0) {
        sessionStorage.removeItem(pendingKey);
      } else {
        sessionStorage.setItem(pendingKey, JSON.stringify(Object.fromEntries(pending.current.entries())));
      }
    } catch { /* storage blocked or full */ }
  }, [pendingKey]);

  const applySavedPayload = (prevSaved: AttemptAnswer | undefined, qid: string, payload: SavePayload, status: AnswerStatus): AttemptAnswer => ({
    question_id: qid,
    status,
    selected_options: payload.selectedOptions !== undefined
      ? (payload.selectedOptions?.length ? payload.selectedOptions : null)
      : prevSaved?.selected_options ?? null,
    nat_value: payload.natValue !== undefined ? payload.natValue : prevSaved?.nat_value ?? null,
    code: payload.code !== undefined ? payload.code : prevSaved?.code ?? null,
    language: payload.language !== undefined ? payload.language : prevSaved?.language ?? null,
    text_value: payload.textValue !== undefined ? payload.textValue : prevSaved?.text_value ?? null,
  });

  const revertToLastSaved = useCallback((qid: string) => {
    const fallback: AttemptAnswer = lastSavedRef.current[qid] ?? {
      question_id: qid,
      status: 'visited',
      selected_options: null,
      nat_value: null,
    };
    setAnswers((prev) => {
      const nextAnswers = { ...prev, [qid]: fallback };
      answersRef.current = nextAnswers;
      return nextAnswers;
    });
  }, []);

  const allRejectedEntries = useCallback((): Array<[string, SavePayload, string]> => (
    Array.from(rejectedPayloadsRef.current.entries()).map(([qid, entry]) => [qid, entry.payload, entry.message])
  ), []);

  const persistUnsyncedToLocal = useCallback((extraRejected: Array<[string, SavePayload, string]> = []) => {
    const entries: Record<string, SavePayload> = Object.fromEntries(pending.current.entries());
    const rejected: Record<string, { payload: SavePayload; message: string }> = {};
    for (const [qid, payload, message] of extraRejected) {
      entries[qid] = payload;
      rejected[qid] = { payload, message };
    }
    if (Object.keys(entries).length === 0) return;
    try {
      localStorage.setItem(unsyncedKey, JSON.stringify({
        savedAt: new Date().toISOString(),
        entries,
        ...(Object.keys(rejected).length > 0 ? { rejected } : {}),
      }));
    } catch { /* storage blocked or full */ }
  }, [unsyncedKey]);

  /** Flushes any debounced draft timers into pending.current using answersRef to avoid stale closures. */
  const flushDraftTimers = useCallback(() => {
    let changed = false;

    clearTimeout(natTimer.current);
    if (natPending.current) {
      const { qid, value } = natPending.current;
      natPending.current = null;
      const raw = value.trim();
      const n = raw === '' ? null : Number(raw);
      if (raw === '' || (n !== null && Number.isFinite(n))) {
        pending.current.set(qid, { natValue: n, markedForReview: isMarked(answersRef.current[qid]?.status) });
        changed = true;
      }
    }

    clearTimeout(textTimer.current);
    if (textPending.current) {
      const { qid, question, value } = textPending.current;
      textPending.current = null;
      if (!tooLong(question, value)) {
        pending.current.set(qid, { textValue: value.trim() ? value : null, markedForReview: isMarked(answersRef.current[qid]?.status) });
        changed = true;
      }
    }

    clearTimeout(codeTimer.current);
    if (codePending.current) {
      const { qid, payload } = codePending.current;
      codePending.current = null;
      pending.current.set(qid, { ...payload, markedForReview: isMarked(answersRef.current[qid]?.status) });
      changed = true;
    }

    if (changed) persistPending();
  }, [persistPending]);

  /** Last chance to get unsaved answers in before the server scores or closes a section. */
  const drainSaves = useCallback(async (): Promise<{
    failedCount: number;
    rejectedCount: number;
    rejectedEntries: Array<[string, SavePayload, string]>;
  }> => {
    flushDraftTimers();
    if (flushPromiseRef.current) {
      try { await flushPromiseRef.current; } catch { /* handled below */ }
    }
    const snapshot = Array.from(pending.current.entries());
    const rejectedNow: Record<string, string> = {};
    for (const [qid, payload] of snapshot) {
      try {
        const res = await saveCampusAnswer(attemptId, qid, payload, { retries: 2 });
        const savedEntry = applySavedPayload(lastSavedRef.current[qid], qid, payload, res.status);
        lastSavedRef.current[qid] = savedEntry;
        if (pending.current.get(qid) === payload) {
          pending.current.delete(qid);
          rejectedPayloadsRef.current.delete(qid);
          setAnswers((prev) => {
            const nextAnswers = { ...prev, [qid]: savedEntry };
            answersRef.current = nextAnswers;
            return nextAnswers;
          });
        }
      } catch (e) {
        if (e instanceof CampusApiError && (e.status === 409 || e.status === 423)) {
          if (pending.current.get(qid) === payload) pending.current.delete(qid);
        } else if (e instanceof CampusApiError && (e.status === 400 || e.status === 422)) {
          // Server permanently rejected this payload; drop it from the retry queue while keeping it for recovery/local backup.
          if (pending.current.get(qid) === payload) {
            const msg = e.message || 'That answer could not be accepted by the server.';
            pending.current.delete(qid);
            rejectedPayloadsRef.current.set(qid, { payload, message: msg });
            rejectedNow[qid] = msg;
            revertToLastSaved(qid);
          }
        }
        // Keep transient/network failures in pending.current so nothing is silently lost.
      }
    }
    if (Object.keys(rejectedNow).length > 0) {
      setRejectedAnswers((prev) => ({ ...prev, ...rejectedNow }));
    }
    persistPending();
    const failedCount = pending.current.size;
    const rejectedEntries = allRejectedEntries();
    const rejectedCount = rejectedEntries.length;
    if (failedCount === 0) {
      setSaveState(rejectedCount > 0 ? 'idle' : 'saved');
      setSyncError(null);
    } else {
      setSaveState('error');
    }
    return { failedCount, rejectedCount, rejectedEntries };
  }, [allRejectedEntries, attemptId, flushDraftTimers, persistPending, revertToLastSaved]);

  const toResult = useCallback((reason: string, unsyncedCount = 0, receipt?: SubmissionReceipt | null) => {
    exitFullscreen();
    void queryClient.invalidateQueries({ queryKey: ['campus-my-assignments'] });
    navigate(`/college/attempts/${attemptId}`, {
      replace: true,
      state: {
        justSubmitted: true,
        reason,
        ...(receipt ? { receipt } : {}),
        ...(unsyncedCount > 0 ? { unsyncedCount } : {}),
      },
    });
  }, [attemptId, navigate, queryClient]);

  /** Leave the current timed section: early (student's choice) or because its time is up. */
  const leaveSection = useCallback(async (mode: 'early' | 'timeout', options?: { ignoreRejected?: boolean }) => {
    if (finished.current) return;
    finished.current = true;
    setFinishing(true);
    setSubmitError(null);
    const { failedCount, rejectedCount, rejectedEntries } = await drainSaves();
    const totalUnsynced = new Set([...pending.current.keys(), ...rejectedEntries.map(([qid]) => qid)]).size;
    if (failedCount > 0) {
      if (mode === 'early') {
        finished.current = false;
        setFinishing(false);
        const msg = `${failedCount} ${failedCount === 1 ? 'answer hasn’t' : 'answers haven’t'} saved yet. Retry syncing before finishing this section.`;
        setSyncError(msg);
        toast.error(msg);
        return;
      }
    }
    if (mode === 'timeout' && totalUnsynced > 0) {
      persistUnsyncedToLocal(rejectedEntries);
      toast.warning(`${totalUnsynced} ${totalUnsynced === 1 ? 'answer' : 'answers'} could not sync before time ran out and were kept locally on this device.`);
    }
    if (mode === 'early' && rejectedCount > 0 && !options?.ignoreRejected) {
      finished.current = false;
      setFinishing(false);
      const msg = `${rejectedCount} ${rejectedCount === 1 ? 'answer was' : 'answers were'} rejected by the server. Review it below, or finish this section to keep your last saved answers.`;
      setSubmitError(msg);
      toast.error(msg);
      return;
    }
    try {
      const view = mode === 'early' ? await finishCampusSection(attemptId) : await fetchAttemptView(attemptId);
      if (view.status === 'completed') return toResult(mode === 'early' ? 'manual' : 'timeout', mode === 'timeout' ? totalUnsynced : 0, view.receipt ?? null);
      if (view.currentSection?.index === sectionIndex) {
        // The server's clock hasn't closed the section yet: keep going; the timer asks again.
        finished.current = false;
        setFinishing(false);
        return;
      }
      if (mode === 'timeout') toast.info(`Time's up for ${section?.name ?? 'that section'}. On to the next one.`);
      onSectionChange?.(view);
    } catch (e) {
      finished.current = false;
      setFinishing(false);
      const msg = (e as Error).message || 'Could not move to the next section. Check your connection and try again.';
      setSubmitError(msg);
      toast.error(msg);
    }
  }, [attemptId, drainSaves, onSectionChange, persistUnsyncedToLocal, sectionIndex, section?.name, toResult]);

  const finish = useCallback(async (reason: 'manual' | 'timeout' | 'violations', options?: { ignoreRejected?: boolean }) => {
    if (finished.current) return;
    finished.current = true;
    setFinishing(true);
    setSubmitError(null);
    const { failedCount, rejectedCount, rejectedEntries } = await drainSaves();
    const totalUnsynced = new Set([...pending.current.keys(), ...rejectedEntries.map(([qid]) => qid)]).size;
    if (failedCount > 0 && reason === 'manual') {
      finished.current = false;
      setFinishing(false);
      const msg = `${failedCount} ${failedCount === 1 ? 'answer hasn’t' : 'answers haven’t'} saved yet. Retry syncing before submitting.`;
      setSyncError(msg);
      toast.error(msg);
      return;
    }
    if (reason !== 'manual' && totalUnsynced > 0) {
      persistUnsyncedToLocal(rejectedEntries);
      toast.warning(`${totalUnsynced} ${totalUnsynced === 1 ? 'answer' : 'answers'} could not sync before leaving and were kept locally on this device.`);
    }
    if (reason === 'manual' && rejectedCount > 0 && !options?.ignoreRejected) {
      finished.current = false;
      setFinishing(false);
      const msg = `${rejectedCount} ${rejectedCount === 1 ? 'answer was' : 'answers were'} rejected by the server. Review it below, or submit to keep your last saved answers.`;
      setSubmitError(msg);
      toast.error(msg);
      return;
    }
    let receipt: SubmissionReceipt | null = null;
    try {
      if (reason !== 'violations') {
        const submitted = await submitCampusAttempt(attemptId);
        receipt = submitted?.receipt ?? null;
      }
    } catch (e) {
      // Already submitted (time up / auto-submit) is fine; anything else, let them recover/retry.
      if (!(e instanceof CampusApiError && e.status === 409)) {
        finished.current = false;
        setFinishing(false);
        const isValidationError = e instanceof CampusApiError && (e.status === 400 || e.status === 422);
        const msg = e instanceof Error && e.message
          ? e.message
          : isValidationError
            ? 'The server rejected this submission. Check your exam status or review your answers, then try again.'
            : 'Could not submit. Check your connection and try again.';
        setSubmitError(msg);
        toast.error(msg);
        return;
      }
    }
    if (totalUnsynced === 0) {
      try { sessionStorage.removeItem(pendingKey); } catch { /* ignore */ }
    }
    toResult(reason, reason === 'manual' ? failedCount : totalUnsynced, receipt);
  }, [attemptId, drainSaves, pendingKey, persistUnsyncedToLocal, toResult]);

  // ── Autosave queue ──
  const flush = useCallback(async (): Promise<void> => {
    if (inFlight.current || finished.current) return;
    const next = pending.current.entries().next();
    if (next.done) {
      setSaveState((s) => (s === 'saving' || s === 'error' ? 'saved' : s));
      setSyncError(null);
      return;
    }
    const [qid, payload] = next.value;
    inFlight.current = true;
    setSaveState('saving');
    const run = (async () => {
      try {
        const res = await saveCampusAnswer(attemptId, qid, payload, { retries: 1 });
        const savedEntry = applySavedPayload(lastSavedRef.current[qid], qid, payload, res.status);
        lastSavedRef.current[qid] = savedEntry;
        if (pending.current.get(qid) === payload) {
          pending.current.delete(qid);
          rejectedPayloadsRef.current.delete(qid);
          persistPending();
          setRejectedAnswers((prev) => {
            if (!(qid in prev)) return prev;
            const nextMap = { ...prev };
            delete nextMap[qid];
            return nextMap;
          });
          // Only trust the server's status if nothing newer was queued meanwhile.
          setAnswers((prev) => {
            const nextAnswers = { ...prev, [qid]: savedEntry };
            answersRef.current = nextAnswers;
            return nextAnswers;
          });
        }
        inFlight.current = false;
        if (pending.current.size === 0) {
          setSaveState('saved');
          setSyncError(null);
        }
        await flush();
      } catch (e) {
        inFlight.current = false;
        if (e instanceof CampusApiError && e.status === 409) {
          if (pending.current.get(qid) === payload) {
            pending.current.delete(qid);
            persistPending();
          }
          void finish('timeout');
          return;
        }
        if (e instanceof CampusApiError && e.status === 423) {
          if (pending.current.get(qid) === payload) {
            pending.current.delete(qid);
            persistPending();
          }
          void leaveSection('timeout');
          return;
        }
        if (e instanceof CampusApiError && (e.status === 400 || e.status === 422)) {
          if (pending.current.get(qid) === payload) {
            const msg = e.message || 'That answer could not be saved. Review it and try again.';
            pending.current.delete(qid);
            rejectedPayloadsRef.current.set(qid, { payload, message: msg });
            persistPending();
            revertToLastSaved(qid);
            setRejectedAnswers((prev) => ({ ...prev, [qid]: msg }));
            // Never leave saveState stuck at 'error' when the retry queue is empty (prevents submit deadlock).
            setSaveState(pending.current.size === 0 ? 'idle' : 'error');
            setSyncError(pending.current.size === 0 ? null : msg);
          }
          if (pending.current.size > 0) void flush();
          return;
        }
        setSaveState('error');
        setSyncError(e instanceof Error && e.message ? e.message : 'Network error saving your answer. Retrying…');
        clearTimeout(retryTimer.current);
        retryTimer.current = setTimeout(() => void flush(), 4000);
      }
    })();
    flushPromiseRef.current = run;
    try { await run; } finally {
      if (flushPromiseRef.current === run) flushPromiseRef.current = null;
    }
  }, [attemptId, finish, leaveSection, persistPending, revertToLastSaved]);

  const retrySaves = useCallback(async () => {
    clearTimeout(retryTimer.current);
    flushDraftTimers();
    await flush();
  }, [flush, flushDraftTimers]);

  const reloadAttemptStatus = useCallback(async () => {
    try {
      const view = await fetchAttemptView(attemptId);
      if (view.status === 'completed') {
        const rejectedEntries = allRejectedEntries();
        const totalUnsynced = new Set([...pending.current.keys(), ...rejectedEntries.map(([qid]) => qid)]).size;
        if (totalUnsynced > 0) persistUnsyncedToLocal(rejectedEntries);
        toResult(view.submitReason ?? 'closed', totalUnsynced, view.receipt ?? null);
        return;
      }
      if (view.answers) {
        const serverMap = Object.fromEntries(view.answers.map((ans) => [ans.question_id, ans]));
        lastSavedRef.current = { ...lastSavedRef.current, ...serverMap };
        setAnswers((prev) => {
          const nextAnswers = { ...prev };
          for (const [qid, serverAnswer] of Object.entries(serverMap)) {
            if (!pending.current.has(qid)) nextAnswers[qid] = serverAnswer;
          }
          answersRef.current = nextAnswers;
          return nextAnswers;
        });
      }
      setSubmitError(null);
      if (view.currentSection && sectionIndex !== view.currentSection.index) {
        onSectionChange?.(view);
        return;
      }
      toast.info('Your attempt is still open. You can review your answers or submit again.');
    } catch (e) {
      toast.error((e as Error).message || 'Could not check exam status right now.');
    }
  }, [allRejectedEntries, attemptId, onSectionChange, persistUnsyncedToLocal, sectionIndex, toResult]);

  const queueSave = useCallback((qid: string, payload: SavePayload) => {
    pending.current.set(qid, payload);
    rejectedPayloadsRef.current.delete(qid);
    persistPending();
    setSubmitError(null);
    setRejectedAnswers((prev) => {
      if (!(qid in prev)) return prev;
      const nextMap = { ...prev };
      delete nextMap[qid];
      return nextMap;
    });
    setAnswers((prev) => {
      // The server keeps saved code/nat/text/options when a save doesn't send them.
      const code = payload.code !== undefined ? payload.code : prev[qid]?.code ?? null;
      const language = payload.language !== undefined ? payload.language : prev[qid]?.language ?? null;
      const text = payload.textValue !== undefined ? payload.textValue : prev[qid]?.text_value ?? null;
      const selectedOptions = payload.selectedOptions !== undefined
        ? (payload.selectedOptions?.length ? payload.selectedOptions : null)
        : prev[qid]?.selected_options ?? null;
      const natValue = payload.natValue !== undefined ? payload.natValue : prev[qid]?.nat_value ?? null;
      const nextAnswers = {
        ...prev,
        [qid]: {
          question_id: qid,
          status: statusFor({ ...payload, selectedOptions, natValue, code, textValue: text }),
          selected_options: selectedOptions,
          nat_value: natValue,
          code,
          language,
          text_value: text,
        },
      };
      answersRef.current = nextAnswers;
      return nextAnswers;
    });
    void flush();
  }, [flush, persistPending]);

  // Hydrate any unsynced answers left in sessionStorage on mount and flush them.
  useEffect(() => {
    const stored = readStoredPending();
    if (stored.length > 0) {
      for (const [qid, payload] of stored) pending.current.set(qid, payload);
      persistPending();
      void flush();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const commitCode = useCallback(() => {
    clearTimeout(codeTimer.current);
    const next = codePending.current;
    codePending.current = null;
    if (next) queueSave(next.qid, { ...next.payload, markedForReview: isMarked(answersRef.current[next.qid]?.status) });
  }, [queueSave]);

  useEffect(() => {
    const online = () => void flush();
    const onPageHide = () => {
      if (finished.current) return;
      flushDraftTimers();
      persistPending();
      if (pending.current.size > 0) {
        flushPendingKeepalive(attemptId, Array.from(pending.current.entries()));
      }
    };
    window.addEventListener('online', online);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      window.removeEventListener('online', online);
      window.removeEventListener('pagehide', onPageHide);
      clearTimeout(retryTimer.current); clearTimeout(natTimer.current); clearTimeout(codeTimer.current); clearTimeout(textTimer.current);
    };
  }, [attemptId, flush, flushDraftTimers, persistPending]);

  // ── Timer ──
  const warned = useRef({ five: false, one: false });
  useEffect(() => {
    const id = setInterval(() => {
      const left = secondsLeft();
      setRemaining(left);
      const where = sections ? ' in this section' : '';
      if (left <= 300 && left > 60 && !warned.current.five) { warned.current.five = true; toast.warning(`5 minutes left${where}.`); }
      if (left <= 60 && left > 0 && !warned.current.one) { warned.current.one = true; toast.warning(`1 minute left${where}. Your answers are saved.`); }
      // A short grace lets the server's clock decide, so the attempt is recorded as timed out, not submitted early.
      if (left <= -1.5) void (sections ? leaveSection('timeout') : finish('timeout'));
    }, 1000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finish, leaveSection]);

  // ── Opening a question marks it seen and loads its numeric draft ──
  useEffect(() => {
    if (!q) return;
    const a = answers[q.id];
    setNatDraft(a?.nat_value !== null && a?.nat_value !== undefined ? String(a.nat_value) : '');
    setTextDraft(a?.text_value ?? '');
    if (!a || a.status === 'not_visited') queueSave(q.id, { markedForReview: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current]);

  // ── Heartbeat: lets invigilators see who is still connected; also notices
  // an attempt ended elsewhere (an invigilator, or another tab). ──
  useEffect(() => {
    const id = setInterval(() => {
      if (finished.current) return;
      campusHeartbeat(attemptId).then((r) => {
        if (r.status === 'completed' && !finished.current) {
          toast.info('This test has been submitted.');
          finished.current = true;
          toResult('closed');
        }
      }).catch(() => { /* offline: the board shows it */ });
    }, 30_000);
    return () => clearInterval(id);
  }, [attemptId, toResult]);

  // ── Leaving the page mid-test ──
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (!finished.current) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);

  // ── Proctoring ──
  const onProctorEvent = useCallback(async (type: ProctoringEvent) => {
    if (finished.current) return;
    try {
      const res = await reportProctoringEvent(attemptId, type);
      setViolations(res.violationCount);
      if (res.autoSubmitted) {
        toast.error('Your test was submitted automatically after repeated violations.');
        void finish('violations');
        return;
      }
      const leave = type === 'tab_switch' || type === 'window_blur' || type === 'fullscreen_exit';
      if (leave && res.severity) {
        setWarning({ kind: res.severity, count: res.violationCount, max: res.maxViolations ?? initial.proctoring.maxViolations });
      } else if (res.severity && SIGNAL_NOTICE[type]) {
        toast.warning(SIGNAL_NOTICE[type]);
      }
    } catch { /* offline: the server still enforces the clock; nothing to do */ }
  }, [attemptId, finish, initial.proctoring.maxViolations]);

  const lockdown = useLockdown({
    policy: initial.proctoring,
    active: !finishing,
    onEvent: onProctorEvent,
    onBlocked: (type) => toast.info(type === 'context_menu' ? 'Right-click is turned off during this test.' : 'Copy, cut and paste are turned off during this test.'),
  });
  useEffect(() => { if (lockdown.fullscreen) setHasBeenFullscreen(true); }, [lockdown.fullscreen]);
  useWebcamSnapshots({
    attemptId,
    enabled: Boolean(initial.proctoring?.enabled && initial.proctoring.webcamSnapshots) && !finishing,
    stream: camera,
    onCameraOff: () => void onProctorEvent('camera_off'),
  });

  if (!q) return null;
  const a = answers[q.id];
  const marked = isMarked(a?.status);

  // ── Coding helpers ──
  const savedCode = (x: ExamQuestion, lang: CodeLanguage) => (answers[x.id]?.language === lang ? answers[x.id]?.code ?? undefined : undefined);
  const langOf = (x: ExamQuestion): CodeLanguage =>
    codeLang[x.id] ?? answers[x.id]?.language ?? x.languages?.[0] ?? 'python';
  /** The student's own code for this language, if they wrote any (undefined = still the starter). */
  const ownCode = (x: ExamQuestion, lang: CodeLanguage) => codeText[`${x.id}:${lang}`] ?? savedCode(x, lang);
  const editorCode = (x: ExamQuestion, lang: CodeLanguage) => ownCode(x, lang) ?? x.starterCode?.[lang] ?? '';

  const payloadFor = (overrides: Partial<{ selected: string[]; nat: string; marked: boolean }> = {}): SavePayload => {
    const m = overrides.marked ?? marked;
    if (q.type === 'coding') {
      const lang = langOf(q);
      const own = ownCode(q, lang);
      // Without code of their own in this language, leave the saved answer as it is.
      return own !== undefined ? { code: own, language: lang, markedForReview: m } : { markedForReview: m };
    }
    if (TEXT_TYPES.has(q.type)) return { textValue: textDraft.trim() ? textDraft : null, markedForReview: m };
    if (q.type === 'nat') {
      const raw = (overrides.nat ?? natDraft).trim();
      if (raw === '') return { natValue: null, markedForReview: m };
      const n = Number(raw);
      // Never coerce a non-empty invalid draft to null — preserve the last valid saved number.
      if (!Number.isFinite(n) || /[.eE+-]$/.test(raw)) return { markedForReview: m };
      return { natValue: n, markedForReview: m };
    }
    const sel = overrides.selected ?? a?.selected_options ?? [];
    return { selectedOptions: sel.length ? sel : null, markedForReview: m };
  };

  const onSelect = (optionId: string) => {
    const prev = a?.selected_options ?? [];
    const selected = SINGLE.has(q.type)
      ? (prev[0] === optionId ? [] : [optionId])
      : prev.includes(optionId) ? prev.filter((o) => o !== optionId) : [...prev, optionId];
    queueSave(q.id, payloadFor({ selected }));
  };

  const onNat = (value: string) => {
    setNatDraft(value);
    clearTimeout(natTimer.current);
    const qid = q.id;
    natPending.current = { qid, value };
    natTimer.current = setTimeout(() => {
      natPending.current = null;
      const raw = value.trim();
      const n = raw === '' ? null : Number(raw);
      if (raw !== '' && (!Number.isFinite(n) || /[.eE+-]$/.test(raw))) return;
      queueSave(qid, { natValue: n, markedForReview: isMarked(answersRef.current[qid]?.status) });
    }, 600);
  };

  const commitNatNow = () => {
    if (q.type !== 'nat') return;
    clearTimeout(natTimer.current);
    natPending.current = null;
    const raw = natDraft.trim();
    if (raw !== '' && (!Number.isFinite(Number(raw)) || /[.eE+-]$/.test(raw))) return;
    const p = payloadFor();
    const savedValue = a?.nat_value ?? null;
    if (p.natValue !== undefined && p.natValue !== savedValue) queueSave(q.id, p);
  };

  const onText = (value: string) => {
    setTextDraft(value);
    clearTimeout(textTimer.current);
    const qid = q.id;
    const question = q;
    textPending.current = { qid, question, value };
    textTimer.current = setTimeout(() => {
      textPending.current = null;
      if (tooLong(question, value)) return; // the server would refuse it; the counter says why
      queueSave(qid, { textValue: value.trim() ? value : null, markedForReview: isMarked(answersRef.current[qid]?.status) });
    }, 800);
  };
  const commitTextNow = () => {
    if (!TEXT_TYPES.has(q.type)) return;
    clearTimeout(textTimer.current);
    textPending.current = null;
    if (tooLong(q, textDraft)) return;
    const saved = a?.text_value ?? '';
    if (textDraft !== saved) queueSave(q.id, payloadFor());
  };

  const commitDrafts = () => { commitNatNow(); commitTextNow(); commitCode(); };

  const onCode = (value: string) => {
    const lang = langOf(q);
    setCodeText((prev) => ({ ...prev, [`${q.id}:${lang}`]: value }));
    if (codePending.current && codePending.current.qid !== q.id) commitCode();
    codePending.current = { qid: q.id, payload: { code: value, language: lang, markedForReview: marked } };
    clearTimeout(codeTimer.current);
    codeTimer.current = setTimeout(commitCode, 1200);
  };

  const onLanguage = (lang: CodeLanguage) => {
    commitCode();
    setCodeLang((prev) => ({ ...prev, [q.id]: lang }));
    // Switching to a language they already wrote code in makes that the answer.
    const own = ownCode(q, lang);
    if (own !== undefined) queueSave(q.id, { code: own, language: lang, markedForReview: marked });
  };

  const runCode = async (code: string, language: CodeLanguage) => {
    try {
      return await runCampusCode(attemptId, q.id, { code, language });
    } catch (e) {
      if (e instanceof CampusApiError && e.status === 409) void finish('timeout');
      if (e instanceof CampusApiError && e.status === 423) void leaveSection('timeout');
      throw e;
    }
  };

  const go = (i: number) => {
    commitDrafts();
    setCurrent(Math.max(0, Math.min(questions.length - 1, i)));
    setPaletteOpen(false);
  };

  const toggleMark = () => { commitCode(); queueSave(q.id, payloadFor({ marked: !marked })); };
  const clear = () => {
    setNatDraft('');
    setTextDraft('');
    clearTimeout(natTimer.current);
    natPending.current = null;
    clearTimeout(textTimer.current);
    textPending.current = null;
    if (q.type === 'coding') {
      if (codePending.current?.qid === q.id) { clearTimeout(codeTimer.current); codePending.current = null; }
      setCodeText((prev) => Object.fromEntries(Object.entries(prev).filter(([k]) => !k.startsWith(`${q.id}:`))));
      queueSave(q.id, { code: null, language: null, markedForReview: marked });
      return;
    }
    queueSave(q.id, TEXT_TYPES.has(q.type) ? { textValue: null, markedForReview: marked } : { selectedOptions: null, natValue: null, markedForReview: marked });
  };
  const coding = q.type === 'coding';

  const answeredCount = questions.filter((x) => isAnswered(answers[x.id]?.status)).length;
  const markedCount = questions.filter((x) => isMarked(answers[x.id]?.status)).length;
  const rejectedEntries = questions
    .map((x, idx) => ({ qid: x.id, number: idx + 1, message: rejectedAnswers[x.id] }))
    .filter((entry): entry is { qid: string; number: number; message: string } => Boolean(entry.message));
  const low = remaining <= 60;
  const lowish = remaining <= 300;

  return (
    <div className={cn('flex flex-col h-[100dvh] bg-background', initial.proctoring.enabled && initial.proctoring.blockClipboard && 'select-none')}>
      {/* Header */}
      <header className="flex items-center gap-3 border-b border-border/60 px-4 sm:px-6 h-14 bg-card shrink-0">
        <div className="min-w-0 flex-1">
          <p className="text-[11px] text-muted-foreground font-semibold uppercase tracking-wider truncate">{collegeName ?? 'College test'}</p>
          <h1 className="text-sm font-bold text-foreground truncate">{initial.assignment.title}</h1>
          {section && sections && (
            <p className="text-[11px] font-semibold text-primary truncate flex items-center gap-1">
              <Layers className="w-3 h-3" /> Section {sectionIndex + 1} of {sections.length} · {section.name}
            </p>
          )}
        </div>

        <div className="hidden md:flex items-center gap-1.5 text-xs text-muted-foreground" aria-live="polite">
          {saveState === 'saving' && <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Saving…</>}
          {saveState === 'saved' && <><CheckCircle2 className="w-3.5 h-3.5 text-success" /> All answers saved</>}
          {saveState === 'error' && (
            <span className="text-red-600 dark:text-red-400 flex items-center gap-2">
              <CloudOff className="w-3.5 h-3.5" aria-hidden="true" /> Not saved, retrying
              <button
                type="button"
                onClick={() => void retrySaves()}
                className="underline font-semibold hover:text-red-700 dark:hover:text-red-300"
              >
                Retry now
              </button>
            </span>
          )}
        </div>

        {initial.proctoring.enabled && (
          <div
            className={cn(
              'flex items-center gap-1.5 text-xs font-bold px-2.5 py-1 rounded-lg',
              violations > 0 ? 'bg-red-500/10 text-red-600 dark:text-red-400' : 'bg-secondary text-muted-foreground',
            )}
            title="Violations recorded"
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            {violations}{initial.proctoring.maxViolations !== null ? `/${initial.proctoring.maxViolations}` : ''}
          </div>
        )}

        <div
          className={cn(
            'flex items-center gap-1.5 font-mono text-base font-bold px-3 py-1 rounded-lg tabular-nums',
            low ? 'bg-destructive text-destructive-foreground animate-pulse' : lowish ? 'bg-reward/15 text-reward' : 'bg-secondary text-foreground',
          )}
          aria-label={sections ? 'Time left in this section' : 'Time left'}
        >
          <Clock className="w-4 h-4" /> {formatClock(remaining)}
        </div>

        <Button size="sm" variant={midSections ? 'default' : 'destructive'} className="hidden sm:inline-flex" onClick={() => { commitDrafts(); setConfirmOpen(true); }} disabled={finishing}>
          {midSections ? 'Finish section' : 'Submit'}
        </Button>
      </header>

      {(saveState === 'error' || syncError) && (
        <div role="status" className={cn('bg-error/10 text-error text-[13px] px-4 py-2 flex items-center justify-between gap-2', !syncError && 'md:hidden')}>
          <span className="flex items-center gap-1.5 min-w-0">
            <CloudOff className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="truncate">{syncError || 'Some answers haven’t saved. Keep this tab open while we retry.'}</span>
          </span>
          <button
            type="button"
            onClick={() => void retrySaves()}
            className="min-h-11 px-2 shrink-0 underline font-semibold"
          >
            Retry now
          </button>
        </div>
      )}

      {(submitError || rejectedEntries.length > 0) && (
        <div role="alert" className="border-b border-border bg-learn/15 px-4 py-2.5 text-[13px] text-reward-text flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 space-y-0.5">
            {submitError && <p className="font-semibold text-foreground">{submitError}</p>}
            {rejectedEntries.length > 0 && (
              <p>
                {rejectedEntries.map((entry) => `Q${entry.number}: ${entry.message}`).join(' · ')}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {rejectedEntries[0] && (
              <button
                type="button"
                onClick={() => go(rejectedEntries[0].number - 1)}
                className="min-h-11 rounded-full border border-border bg-card px-4 text-[13px] font-semibold text-foreground hover:bg-secondary"
              >
                Review Q{rejectedEntries[0].number}
              </button>
            )}
            {submitError && (
              <>
                <button
                  type="button"
                  onClick={() => void reloadAttemptStatus()}
                  className="min-h-11 rounded-full border border-border bg-card px-4 text-[13px] font-semibold text-foreground hover:bg-secondary"
                >
                  Check status
                </button>
                <button
                  type="button"
                  onClick={() => { commitDrafts(); setConfirmOpen(true); }}
                  className="min-h-11 rounded-full bg-ink px-4 text-[13px] font-semibold text-ink-foreground hover:bg-ink/90"
                >
                  {rejectedEntries.length > 0 ? 'Review & submit' : 'Retry submit'}
                </button>
              </>
            )}
          </div>
        </div>
      )}

      <div className="flex flex-1 overflow-hidden">
        {coding ? (
          <main className="flex-1 overflow-y-auto lg:overflow-hidden">
            <CodingQuestion
              key={q.id}
              q={q} index={current} total={questions.length}
              language={langOf(q)} code={editorCode(q, langOf(q))}
              onCode={onCode} onLanguage={onLanguage} onReset={clear} run={runCode}
            />
          </main>
        ) : (
          <main className="flex-1 overflow-y-auto">
            <div className="max-w-3xl mx-auto p-4 sm:p-8 pb-28">
              <QuestionView q={q} index={current} total={questions.length} answer={a} natDraft={natDraft} onSelect={onSelect} onNat={onNat} textDraft={textDraft} onText={onText} />
            </div>
          </main>
        )}

        <aside className={cn(coding ? 'hidden xl:block' : 'hidden lg:block', 'w-72 shrink-0 border-l border-border/60 bg-card p-5 overflow-y-auto space-y-5')}>
          <Palette questions={questions} answers={answers} current={current} onJump={go} />
          <Button className="w-full" variant={midSections ? 'default' : 'destructive'} onClick={() => { commitDrafts(); setConfirmOpen(true); }} disabled={finishing}>{midSections ? 'Finish section' : 'Submit test'}</Button>
        </aside>
      </div>

      {/* Footer actions */}
      <footer className="border-t border-border/60 bg-card px-3 sm:px-6 py-3 shrink-0">
        <div className="max-w-3xl mx-auto lg:max-w-none flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => go(current - 1)} disabled={current === 0} aria-label="Previous question">
            <ArrowLeft className="w-4 h-4 sm:mr-1.5" /><span className="hidden sm:inline">Previous</span>
          </Button>
          <Button variant="ghost" size="sm" onClick={clear} disabled={!isAnswered(a?.status) && natDraft === '' && textDraft === ''}>
            <Eraser className="w-4 h-4 sm:mr-1.5" /><span className="hidden sm:inline">Clear</span>
          </Button>
          <Button variant={marked ? 'secondary' : 'ghost'} size="sm" onClick={toggleMark} className={cn(marked && 'text-purple-600 dark:text-purple-300')}>
            <Flag className={cn('w-4 h-4 sm:mr-1.5', marked && 'fill-current')} /><span className="hidden sm:inline">{marked ? 'Marked' : 'Mark for review'}</span>
          </Button>
          <Button variant="outline" size="sm" className="lg:hidden" onClick={() => setPaletteOpen(true)} aria-label="All questions">
            <LayoutGrid className="w-4 h-4 mr-1.5" /> {answeredCount}/{questions.length}
          </Button>
          <div className="flex-1" />
          {current < questions.length - 1 ? (
            <Button size="sm" onClick={() => go(current + 1)}>Next <ArrowRight className="w-4 h-4 ml-1.5" /></Button>
          ) : (
            <Button size="sm" variant={midSections ? 'default' : 'destructive'} onClick={() => { commitDrafts(); setConfirmOpen(true); }} disabled={finishing}>{midSections ? 'Finish section' : 'Finish test'}</Button>
          )}
        </div>
      </footer>

      {/* Mobile palette */}
      <Sheet open={paletteOpen} onOpenChange={setPaletteOpen}>
        <SheetContent side="bottom" className="max-h-[80vh] overflow-y-auto rounded-t-2xl">
          <SheetHeader><SheetTitle>All questions</SheetTitle></SheetHeader>
          <div className="pt-4 space-y-5">
            <Palette questions={questions} answers={answers} current={current} onJump={go} />
            <Button className="w-full" variant={midSections ? 'default' : 'destructive'} onClick={() => { setPaletteOpen(false); commitDrafts(); setConfirmOpen(true); }}>{midSections ? 'Finish section' : 'Submit test'}</Button>
          </div>
        </SheetContent>
      </Sheet>

      {/* Submit confirmation */}
      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{midSections ? `Finish ${section?.name}?` : 'Submit your test?'}</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-3 text-sm">
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-xl bg-success/10 p-2"><p className="text-lg font-bold text-success">{answeredCount}</p><p className="text-[11px]">Answered</p></div>
                  <div className="rounded-xl bg-secondary p-2"><p className="text-lg font-bold text-foreground">{questions.length - answeredCount}</p><p className="text-[11px]">Unanswered</p></div>
                  <div className="rounded-xl bg-purple-500/10 p-2"><p className="text-lg font-bold text-purple-600 dark:text-purple-300">{markedCount}</p><p className="text-[11px]">For review</p></div>
                </div>
                {midSections ? (
                  <p>You still have <strong className="text-foreground">{formatClock(remaining)}</strong> in this section. You can't come back to it. <strong className="text-foreground">{nextSection?.name}</strong> starts right away with its own {Math.round((nextSection?.durationSeconds ?? 0) / 60)} {Math.round((nextSection?.durationSeconds ?? 0) / 60) === 1 ? 'minute' : 'minutes'}.</p>
                ) : (
                  <p>You still have <strong className="text-foreground">{formatClock(remaining)}</strong>. Once you submit, you can't change your answers.</p>
                )}
                {saveState === 'saving' && (
                  <p className="text-primary font-medium flex items-center gap-1.5">
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" /> Waiting for your latest answers to finish saving…
                  </p>
                )}
                {saveState === 'error' && (
                  <div className="rounded-lg border border-error/30 bg-error/10 p-3 text-error space-y-1.5">
                    <p>Only saved answers count. Keep working or retry syncing before you submit.</p>
                    <button
                      type="button"
                      onClick={() => void retrySaves()}
                      className="min-h-11 text-[13px] font-semibold underline"
                    >
                      Retry syncing now
                    </button>
                  </div>
                )}
                {rejectedEntries.length > 0 && (
                  <div className="rounded-lg border border-learn/40 bg-learn/15 p-3 text-reward-text space-y-2">
                    <p className="font-semibold text-foreground">
                      Some edits were rejected and won’t overwrite your last saved answer:
                    </p>
                    <ul className="space-y-1 text-[13px]">
                      {rejectedEntries.map((entry) => (
                        <li key={entry.qid} className="flex items-center justify-between gap-2">
                          <span>Q{entry.number}: {entry.message}</span>
                          <button
                            type="button"
                            onClick={() => { setConfirmOpen(false); go(entry.number - 1); }}
                            className="inline-flex min-h-11 items-center px-2 shrink-0 underline font-semibold text-primary"
                          >
                            Edit
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep working</AlertDialogCancel>
            {/* Timed sections end through the section endpoint, so the last one is recorded correctly too. */}
            <AlertDialogAction
              disabled={finishing || saveState === 'saving' || saveState === 'error'}
              onClick={(e) => {
                if (saveState === 'saving' || saveState === 'error') {
                  e.preventDefault();
                  return;
                }
                void (sections ? leaveSection('early', { ignoreRejected: rejectedEntries.length > 0 }) : finish('manual', { ignoreRejected: rejectedEntries.length > 0 }));
              }}
            >
              {finishing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              {midSections
                ? 'Finish section'
                : rejectedEntries.length > 0
                  ? 'Submit saved answers'
                  : 'Submit now'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Proctoring warning */}
      <AlertDialog open={warning !== null && !lockdown.blocked} onOpenChange={(o) => !o && setWarning(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <AlertTriangle className={cn('w-5 h-5', warning?.kind === 'violation' ? 'text-red-600 dark:text-red-400' : 'text-reward')} />
              {warning?.kind === 'violation' ? 'Violation recorded' : 'Please stay on the test'}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {warning?.kind === 'violation'
                ? warning.max !== null
                  ? `You left the test window. That's ${warning.count} of ${warning.max}. At ${warning.max}, your test is submitted automatically.`
                  : 'You left the test window. Your faculty can see this in the report.'
                : 'You left the test window. This time it is only a warning. Next time it counts as a violation.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogAction onClick={() => setWarning(null)}>Back to my test</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Full-screen gate */}
      {lockdown.blocked && !finishing && (
        <div className="fixed inset-0 z-[60] bg-background/95 backdrop-blur-md flex items-center justify-center p-4">
          <div className="card-glass rounded-2xl p-6 sm:p-8 border border-border/40 max-w-md w-full text-center space-y-4">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-primary/10 text-primary flex items-center justify-center">
              <Maximize className="w-7 h-7" />
            </div>
            <h2 className="text-xl font-display font-bold text-foreground">
              {hasBeenFullscreen ? 'Return to full screen' : 'Enter full screen to begin'}
            </h2>
            <p className="text-sm text-muted-foreground">
              {hasBeenFullscreen
                ? 'This test runs in full screen. Your timer is still running, so go back to keep answering.'
                : 'This test is proctored and runs in full screen. Your timer has started.'}
            </p>
            <p className="text-xs text-muted-foreground">
              <Clock className="inline w-3.5 h-3.5 mr-1" />{formatClock(remaining)} left
              {initial.proctoring.maxViolations !== null && <> · {violations}/{initial.proctoring.maxViolations} violations</>}
            </p>
            <Button className="w-full h-11" onClick={() => void enterFullscreen().then((ok) => { if (!ok) toast.error('Your browser blocked full screen. Try pressing F11.'); })}>
              <Maximize className="w-4 h-4 mr-2" /> {hasBeenFullscreen ? 'Return to full screen' : 'Enter full screen'}
            </Button>
          </div>
        </div>
      )}

      {finishing && (
        <div className="fixed inset-0 z-[70] bg-background/90 backdrop-blur-sm flex flex-col items-center justify-center gap-3">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
          <p className="text-sm font-semibold text-foreground">{midSections ? 'Saving this section…' : 'Submitting your answers…'}</p>
        </div>
      )}
    </div>
  );
}

// ─── Route ───────────────────────────────────────────────────────────────

export default function CampusExamPage() {
  const { assignmentId } = useParams<{ assignmentId: string }>();
  const navigate = useNavigate();
  const assignments = useMyAssignments();
  const [attempt, setAttempt] = useState<AttemptView | null>(null);
  const [starting, setStarting] = useState(false);
  const [camera, setCamera] = useState<MediaStream | null>(null);
  const cameraRef = useRef<MediaStream | null>(null);
  const changeCamera = useCallback((stream: MediaStream | null) => {
    if (cameraRef.current !== stream) stopCamera(cameraRef.current);
    cameraRef.current = stream;
    setCamera(stream);
  }, []);
  // The camera stays on for the whole test (all sections) and goes off when the student leaves the page.
  useEffect(() => () => stopCamera(cameraRef.current), []);

  const assignment = useMemo(() => assignments.data?.find((x) => x.id === assignmentId), [assignments.data, assignmentId]);

  const start = async () => {
    if (!assignmentId || !assignment) return;
    setStarting(true);
    // Ask for full screen inside the click, before the network call, so the browser allows it.
    if (assignment.proctoring?.enabled && assignment.proctoring.requireFullscreen) await enterFullscreen();
    try {
      const webcamEnabled = Boolean(assignment.proctoring?.enabled && assignment.proctoring.webcamSnapshots);
      const view = await startAssignment(
        assignmentId,
        examRules(assignment.proctoring),
        webcamEnabled ? { webcam: Boolean(cameraRef.current) } : undefined,
      );
      if (view.status === 'completed') {
        exitFullscreen();
        navigate(`/college/attempts/${view.attemptId}`, {
          replace: true,
          state: view.receipt ? { receipt: view.receipt } : undefined,
        });
        return;
      }
      setAttempt(view);
    } catch (e) {
      exitFullscreen();
      toast.error((e as Error).message || 'Could not start the test.');
    } finally {
      setStarting(false);
    }
  };

  if (attempt) {
    // A new section remounts the runner with that section's questions and clock.
    return <ExamRunner key={`${attempt.attemptId}:${attempt.currentSection?.index ?? 0}`} initial={attempt} collegeName={assignment?.college} onSectionChange={setAttempt} camera={camera} />;
  }

  if (assignments.isLoading) {
    return <div className="min-h-screen flex items-center justify-center bg-depth"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>;
  }

  if (!assignment) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-depth p-4">
        <div className="card-glass rounded-2xl p-8 border border-border/40 max-w-md text-center space-y-3">
          <AlertTriangle className="w-8 h-8 mx-auto text-reward" />
          <p className="font-semibold text-foreground">{assignments.isError ? 'College services are unavailable right now.' : "This test isn't available to you."}</p>
          <p className="text-sm text-muted-foreground">It may have been removed, or it's for a different batch.</p>
          <Button variant="outline" onClick={() => navigate('/college')}><ArrowLeft className="mr-2 h-4 w-4" /> My College</Button>
        </div>
      </div>
    );
  }

  const status = assignmentStatus(assignment);
  if (status.action.kind === 'result') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-depth p-4">
        <div className="card-glass rounded-2xl p-8 border border-border/40 max-w-md text-center space-y-3">
          <CheckCircle2 className="w-8 h-8 mx-auto text-success" />
          <p className="font-semibold text-foreground">You've already taken this test</p>
          <p className="text-sm text-muted-foreground">
            {assignment.maxAttempts > 1 ? `You've used all ${assignment.maxAttempts} attempts.` : 'It allows one attempt.'}
          </p>
          <div className="flex justify-center gap-2">
            <Button variant="outline" onClick={() => navigate('/college')}><ArrowLeft className="mr-2 h-4 w-4" /> My College</Button>
            <Button onClick={() => navigate(`/college/attempts/${assignment.latestAttemptId}`)}>View result</Button>
          </div>
        </div>
      </div>
    );
  }

  if (assignment.state !== 'open') {
    const upcoming = assignment.state === 'upcoming';
    return (
      <div className="min-h-screen flex items-center justify-center bg-depth p-4">
        <div className="card-glass rounded-2xl p-8 border border-border/40 max-w-md text-center space-y-3">
          <Clock className="w-8 h-8 mx-auto text-primary" />
          <p className="font-semibold text-foreground">{upcoming ? 'This test has not opened yet' : 'This test has closed'}</p>
          <p className="text-sm text-muted-foreground">{upcoming ? `It opens ${formatWhen(assignment.opensAt)}.` : `It closed ${formatWhen(assignment.closesAt)}.`}</p>
          <Button variant="outline" onClick={() => navigate('/college')}><ArrowLeft className="mr-2 h-4 w-4" /> My College</Button>
        </div>
      </div>
    );
  }

  return <ExamIntro a={assignment} onStart={start} starting={starting} camera={camera} onCamera={changeCamera} />;
}
