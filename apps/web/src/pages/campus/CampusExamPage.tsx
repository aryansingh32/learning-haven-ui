import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  ArrowLeft, ArrowRight, Clock, Loader2, ShieldCheck, Maximize, Flag, Eraser, CheckCircle2,
  AlertTriangle, LayoutGrid, CloudOff, Check, ShieldAlert, BookOpenText, Info, Layers, Camera, CameraOff,
  Calculator, NotebookPen, Save, SlidersHorizontal, Keyboard,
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
  type AnswerStatus, type AttemptAnswer, type AttemptView, type CodeLanguage, type ExamQuestion, type MyAssignment, type ProctoringEvent, type ProctoringPolicy, type SubmissionReceipt,
} from '@/services/campus.service';
import { CodingQuestion } from '@/features/campus/CodingQuestion';
import { enterFullscreen, exitFullscreen, fullscreenSupported, useLockdown } from '@/features/campus/useLockdown';
import { assignmentStatus, formatWhen } from '@/features/campus/assignmentStatus';
import { cameraSupported, requestCamera, stopCamera, useWebcamSnapshots } from '@/features/campus/useWebcamSnapshots';
import { clockFrom, isPauseError, secondsLeft, type ServerTiming } from '@/features/campus/examClock';
import {
  ExamAccessibilityBar,
  ExamCalculator,
  ExamConnectionBanner,
  ExamInstructionsSheet,
  ExamLanguageSelector,
  ExamMathText,
  ExamQuestionTimer,
  ExamScratchpad,
  loadExamPrefs,
  mergeOfflineBatch,
  mergeUnsyncedBackup,
  readOfflineBatch,
  saveExamPrefs,
  shouldIgnoreExamShortcut,
  writeOfflineBatch,
  type CalculatorMode,
  type ExamAccessibilityPrefs,
  type OfflineBatchEntry,
} from '@/components/exam';
import {
  fetchExamPayloadMode,
  switchExamLanguage,
  syncOfflineBatch,
  type LanguageVariant,
} from '@/components/exam/deliveryApi';

/** Optional exam-delivery policy fields that may be attached by newer server payloads. */
type ExtendedPolicy = ProctoringPolicy & {
  calculatorMode?: 'none' | 'basic' | 'scientific';
  allowCalculator?: boolean | 'basic' | 'scientific';
  perQuestionTimer?: boolean;
};

function policyCalculatorMode(policy: ExtendedPolicy): CalculatorMode | null {
  if (policy.calculatorMode === 'scientific' || policy.allowCalculator === 'scientific') return 'scientific';
  if (policy.calculatorMode === 'basic' || policy.allowCalculator === 'basic' || policy.allowCalculator === true) return 'basic';
  return null;
}

const HIGH_CONTRAST_LIGHT: CSSProperties = {
  ['--background' as string]: '0 0% 100%',
  ['--card' as string]: '0 0% 100%',
  ['--foreground' as string]: '0 0% 0%',
  ['--muted-foreground' as string]: '0 0% 14%',
  ['--secondary' as string]: '0 0% 94%',
  ['--secondary-foreground' as string]: '0 0% 0%',
  ['--border' as string]: '0 0% 14%',
  ['--input' as string]: '0 0% 0%',
  ['--primary' as string]: '220 100% 25%',
  ['--primary-foreground' as string]: '0 0% 100%',
  ['--ink' as string]: '0 0% 0%',
  ['--ink-foreground' as string]: '0 0% 100%',
  ['--success' as string]: '152 100% 18%',
  ['--success-text' as string]: '152 100% 18%',
  ['--success-foreground' as string]: '0 0% 100%',
  ['--error' as string]: '0 100% 27%',
  ['--error-foreground' as string]: '0 0% 100%',
  ['--reward-text' as string]: '32 100% 18%',
};

const HIGH_CONTRAST_DARK: CSSProperties = {
  ['--background' as string]: '0 0% 0%',
  ['--card' as string]: '0 0% 4%',
  ['--foreground' as string]: '0 0% 100%',
  ['--muted-foreground' as string]: '0 0% 88%',
  ['--secondary' as string]: '0 0% 12%',
  ['--secondary-foreground' as string]: '0 0% 100%',
  ['--border' as string]: '0 0% 82%',
  ['--input' as string]: '0 0% 100%',
  ['--primary' as string]: '210 100% 76%',
  ['--primary-foreground' as string]: '0 0% 0%',
  ['--ink' as string]: '0 0% 100%',
  ['--ink-foreground' as string]: '0 0% 0%',
  ['--success' as string]: '152 85% 68%',
  ['--success-text' as string]: '152 85% 68%',
  ['--success-foreground' as string]: '0 0% 0%',
  ['--error' as string]: '0 100% 78%',
  ['--error-foreground' as string]: '0 0% 0%',
  ['--reward-text' as string]: '45 100% 75%',
};

function useDocumentDarkMode(): boolean {
  const [dark, setDark] = useState(() =>
    typeof document !== 'undefined' && document.documentElement.classList.contains('dark'),
  );
  useEffect(() => {
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;
    const obs = new MutationObserver(() => {
      setDark(document.documentElement.classList.contains('dark'));
    });
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, []);
  return dark;
}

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
    'min-h-11 min-w-11 rounded-lg flex items-center justify-center text-[13px] font-semibold tabular-nums border transition-colors relative',
    current && 'ring-2 ring-offset-2 ring-offset-background ring-primary',
    status === 'answered' && 'bg-success text-success-foreground border-success',
    status === 'answered_marked' && 'bg-build text-white border-build',
    status === 'marked_for_review' && 'bg-build/15 text-foreground border-build',
    status === 'visited' && 'bg-error/10 text-error border-error',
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
    <div className="min-h-screen bg-background">
      <div className="max-w-2xl mx-auto px-4 py-8 sm:py-12 space-y-5">
        <Button variant="ghost" className="min-h-11 rounded-full" onClick={() => navigate('/college')}>
          <ArrowLeft className="mr-2 h-4 w-4" aria-hidden="true" /> My College
        </Button>

        <div className="bg-card rounded-2xl p-6 sm:p-8 border border-border space-y-6">
          <div className="space-y-1">
            <h1 className="text-[26px] sm:text-[32px] leading-tight font-bold text-foreground">{a.title}</h1>
            <p className="text-[14px] text-muted-foreground">{a.college} · {a.batch}</p>
          </div>

          <dl className="grid grid-cols-2 sm:grid-cols-3 gap-4 border-y border-border py-4">
            <div>
              <dt className="text-[13px] font-semibold text-muted-foreground">Duration</dt>
              <dd className="text-[18px] font-semibold text-foreground tabular-nums mt-0.5">{a.durationMinutes} min</dd>
              {Boolean(a.extraPercent) && (
                <dd className="text-[13px] font-semibold text-success-text">Includes {a.extraPercent}% extra time</dd>
              )}
            </div>
            <div>
              <dt className="text-[13px] font-semibold text-muted-foreground">Attempt</dt>
              <dd className="text-[18px] font-semibold text-foreground tabular-nums mt-0.5">
                {resuming ? a.attemptsUsed : a.attemptsUsed + 1} of {a.maxAttempts}
              </dd>
            </div>
            <div className="col-span-2 sm:col-span-1">
              <dt className="text-[13px] font-semibold text-muted-foreground">Closes</dt>
              <dd className="text-[14px] font-semibold text-foreground mt-1">{formatWhen(a.closesAt)}</dd>
            </div>
          </dl>

          {a.instructions && (
            <div className="rounded-xl border border-border bg-background p-4 space-y-1.5">
              <p className="text-[14px] font-semibold text-foreground flex items-center gap-1.5">
                <Info className="w-4 h-4 text-primary" aria-hidden="true" /> From your faculty
              </p>
              <p className="text-[14px] text-muted-foreground whitespace-pre-wrap leading-relaxed">{a.instructions}</p>
            </div>
          )}

          <div className="rounded-xl border border-border bg-background p-4 space-y-2 text-[14px]">
            <p className="font-semibold text-foreground">How this works</p>
            <ul className="space-y-2 text-muted-foreground">
              <li className="flex gap-2"><Check className="w-4 h-4 text-success-text shrink-0 mt-0.5" aria-hidden="true" /><span>Every answer saves automatically, and you can press <strong className="text-foreground">Save</strong> at any time.</span></li>
              <li className="flex gap-2"><Check className="w-4 h-4 text-success-text shrink-0 mt-0.5" aria-hidden="true" /><span>The timer runs on the server. If your browser closes, reopen this page and press <strong className="text-foreground">Resume</strong>.</span></li>
              <li className="flex gap-2"><Check className="w-4 h-4 text-success-text shrink-0 mt-0.5" aria-hidden="true" /><span>Use <strong className="text-foreground">Mark for review</strong> to flag a question you want to revisit.</span></li>
              <li className="flex gap-2"><Check className="w-4 h-4 text-success-text shrink-0 mt-0.5" aria-hidden="true" /><span>When time runs out, your saved answers are submitted automatically.</span></li>
            </ul>
          </div>

          {a.timedSections && a.timedSections.length > 0 && (
            <div className="rounded-xl border border-border bg-background p-4 space-y-2 text-[14px]">
              <p className="font-semibold text-foreground flex items-center gap-2"><Layers className="w-4 h-4 text-primary" aria-hidden="true" /> Timed sections</p>
              <p className="text-muted-foreground">You'll take one section at a time. When a section's time is up (or you finish it), the next one starts, and you can't go back.</p>
              <ol className="divide-y divide-border">
                {a.timedSections.map((x, i) => (
                  <li key={i} className="flex justify-between py-2">
                    <span className="text-foreground font-semibold">{i + 1}. {x.name}</span>
                    <span className="text-muted-foreground tabular-nums">{x.minutes} min</span>
                  </li>
                ))}
              </ol>
            </div>
          )}

          {p?.enabled && (
            <div className="rounded-xl border border-border bg-learn/15 p-4 space-y-2 text-[14px]">
              <p className="font-semibold text-foreground flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-reward-text" aria-hidden="true" /> This test is proctored
              </p>
              <ul className="space-y-1.5 text-foreground list-disc pl-5">
                {p.requireFullscreen && <li>It runs in full screen. Leaving full screen pauses the test until you return.</li>}
                <li>Switching tabs or apps is recorded.{p.warnFirst ? ' The first time is only a warning.' : ''}</li>
                {p.maxViolations !== null && <li>After <strong>{p.maxViolations}</strong> violation{p.maxViolations === 1 ? '' : 's'}, the test submits automatically.</li>}
                {p.blockClipboard && <li>Copy, paste and right-click are turned off.</li>}
                <li>The test stays on this device. Continuing it on another device is a violation. Your device and network address are recorded.</li>
                <li>Second screens, screenshots and developer tools are noted for your invigilator.</li>
                {p.webcamSnapshots && <li>Your webcam takes a small photo at a few random moments (no video, no sound). Only your college's invigilators see them, and they are deleted after 90 days.</li>}
                <li>Close other apps and notifications before you begin.</li>
              </ul>
              {fsNote && <p className="text-[13px] text-reward-text font-semibold">Your browser can't go full screen, so this test runs in a normal window. Tab switches are still recorded.</p>}
            </div>
          )}

          {p?.enabled && p.webcamSnapshots && <CameraCheck camera={camera} onCamera={onCamera} />}

          <BrowserCheck needsFullscreen={Boolean(p?.enabled && p.requireFullscreen)} />

          <label className="flex items-start gap-3 text-[14px] cursor-pointer min-h-11 py-1">
            <Checkbox checked={ack} onCheckedChange={(v) => setAck(v === true)} className="mt-1" />
            <span className="text-foreground">
              I have read the instructions and I'm ready to begin.{p?.enabled ? ' I agree to the proctoring rules above; my agreement is recorded with the test.' : ''}
            </span>
          </label>

          <Button className="w-full min-h-12 rounded-full bg-ink text-ink-foreground hover:bg-ink/90 text-[16px] font-semibold" disabled={!ack || starting} onClick={onStart}>
            {starting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : null}
            {resuming ? 'Resume test' : 'Begin test'}
            {!starting && <ArrowRight className="ml-2 h-4 w-4" aria-hidden="true" />}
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
    <div className="rounded-xl border border-border bg-background p-4 text-[14px] space-y-3">
      <p className="font-semibold text-foreground flex items-center gap-2"><Camera className="w-4 h-4 text-primary" aria-hidden="true" /> Camera</p>
      {camera ? (
        <div className="flex items-center gap-3">
          <video ref={video} autoPlay muted playsInline aria-label="Your camera preview" className="w-32 h-24 rounded-lg bg-ink object-cover -scale-x-100" />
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
            <Button type="button" variant="outline" className="min-h-11 rounded-full" onClick={() => void ask()} disabled={asking}>
              {asking ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : refused ? <CameraOff className="mr-2 h-4 w-4" aria-hidden="true" /> : <Camera className="mr-2 h-4 w-4" aria-hidden="true" />}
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
    <div className="rounded-xl border border-border bg-background p-4 text-[14px]" aria-live="polite">
      <p className="mb-2 font-semibold text-foreground">Device check</p>
      <ul className="space-y-1.5">
        {checks.map((c) => (
          <li key={c.label} className="flex items-start gap-2">
            {c.ok ? <Check className="mt-0.5 h-4 w-4 shrink-0 text-success-text" aria-hidden="true" /> : <Info className={cn('mt-0.5 h-4 w-4 shrink-0', c.warn ? 'text-reward-text' : 'text-error')} aria-hidden="true" />}
            <span className={c.ok ? 'text-muted-foreground' : 'text-foreground'}>{c.label}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ─── One question ────────────────────────────────────────────────────────

function QuestionView({
  attemptId, q, variant, index, total, answer, natDraft, onSelect, onNat, textDraft, onText, fontScale, showQuestionTimer,
}: {
  attemptId: string; q: ExamQuestion; variant?: LanguageVariant; index: number; total: number;
  answer?: AttemptAnswer; natDraft: string;
  onSelect: (optionId: string) => void; onNat: (value: string) => void;
  textDraft: string; onText: (value: string) => void;
  fontScale: number; showQuestionTimer: boolean;
}) {
  const selected = answer?.selected_options ?? [];
  const bodyText = variant?.body ?? q.body;
  const optionItems = variant?.options ?? q.options;

  return (
    <div className="space-y-5" style={{ fontSize: `${fontScale}%` }}>
      <div className="flex flex-wrap items-center gap-2 text-[13px]">
        <span className="font-semibold text-foreground tabular-nums">
          Question {index + 1} <span className="text-muted-foreground font-normal">of {total}</span>
        </span>
        {q.section && <span className="px-2.5 py-0.5 rounded-full bg-secondary text-foreground font-semibold">{q.section}</span>}
        <span className="px-2.5 py-0.5 rounded-full bg-success/15 text-success-text font-semibold tabular-nums">+{q.marks}</span>
        {q.negativeMarks > 0 && (
          <span className="px-2.5 py-0.5 rounded-full bg-error/10 text-error font-semibold tabular-nums">−{q.negativeMarks} if wrong</span>
        )}
        {q.type === 'msq' && (
          <span className="px-2.5 py-0.5 rounded-full bg-primary/10 text-primary font-semibold">Select all that apply</span>
        )}
        <ExamQuestionTimer attemptId={attemptId} questionId={q.id} enabled={showQuestionTimer} />
      </div>

      {q.passage && (
        <div className="rounded-xl border border-border bg-secondary/40 p-4 space-y-2">
          <p className="text-[13px] font-semibold text-muted-foreground flex items-center gap-1.5">
            <BookOpenText className="w-4 h-4" aria-hidden="true" /> Read this first
          </p>
          <p className="text-[1em] text-foreground whitespace-pre-wrap leading-relaxed">
            <ExamMathText text={q.passage} />
          </p>
        </div>
      )}

      <p id={`q-body-${q.id}`} className="text-[1.125em] leading-relaxed text-foreground whitespace-pre-wrap max-w-[75ch]">
        <ExamMathText text={bodyText} />
      </p>

      {(q.type === 'mcq' || q.type === 'msq' || q.type === 'tf') && (
        <div
          className="space-y-2.5"
          role={SINGLE.has(q.type) ? 'radiogroup' : 'group'}
          aria-labelledby={`q-body-${q.id}`}
        >
          {optionItems?.map((opt, i) => {
            const on = selected.includes(opt.id);
            return (
              <button
                key={opt.id}
                type="button"
                role={SINGLE.has(q.type) ? 'radio' : 'checkbox'}
                aria-checked={on}
                onClick={() => onSelect(opt.id)}
                className={cn(
                  'w-full min-h-11 flex items-center gap-3 p-3.5 rounded-xl border text-left transition-colors',
                  on ? 'border-primary bg-primary/10' : 'border-border bg-card hover:border-primary/60 hover:bg-secondary/50',
                )}
              >
                <span className={cn(
                  'w-8 h-8 shrink-0 flex items-center justify-center text-[13px] font-semibold border transition-colors',
                  SINGLE.has(q.type) ? 'rounded-full' : 'rounded-lg',
                  on ? 'bg-primary text-primary-foreground border-primary' : 'bg-secondary text-foreground border-border',
                )}>
                  {on && q.type === 'msq' ? <Check className="w-4 h-4" aria-hidden="true" /> : LETTERS[i]}
                </span>
                <span className="text-[1em] text-foreground leading-relaxed">
                  <ExamMathText text={opt.text} />
                </span>
              </button>
            );
          })}
        </div>
      )}

      {q.type === 'fib' && (
        <div className="max-w-md space-y-1.5">
          <label htmlFor={`fib-${q.id}`} className="text-[13px] font-semibold text-muted-foreground">Type the missing word or phrase</label>
          <Input id={`fib-${q.id}`} type="text" autoComplete="off" spellCheck={false} maxLength={500} value={textDraft}
            onChange={(e) => onText(e.target.value)} className="min-h-12 text-[1em] border-input bg-card" />
        </div>
      )}

      {q.type === 'descriptive' && (
        <div className="space-y-1.5">
          <label htmlFor={`essay-${q.id}`} className="text-[13px] font-semibold text-muted-foreground">Write your answer (an evaluator marks it after you submit)</label>
          <textarea id={`essay-${q.id}`} rows={10} value={textDraft} onChange={(e) => onText(e.target.value)}
            className="w-full rounded-xl border border-input bg-card p-3 text-[1em] leading-relaxed text-foreground focus:outline-none focus:ring-2 focus:ring-primary" />
          <p className={cn('text-[13px] tabular-nums', q.maxWords && countWords(textDraft) > q.maxWords ? 'text-error font-semibold' : 'text-muted-foreground')} aria-live="polite">
            {countWords(textDraft)} {countWords(textDraft) === 1 ? 'word' : 'words'}{q.maxWords ? ` of ${q.maxWords}` : ''}
            {q.maxWords && countWords(textDraft) > q.maxWords ? ' · shorten it to save' : ''}
          </p>
        </div>
      )}

      {q.type === 'nat' && (
        <div className="max-w-xs space-y-1.5">
          <label htmlFor={`nat-${q.id}`} className="text-[13px] font-semibold text-muted-foreground">Type your answer (a number)</label>
          <Input
            id={`nat-${q.id}`}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            value={natDraft}
            onChange={(e) => onNat(e.target.value)}
            placeholder="e.g. 42 or 3.5"
            className="min-h-12 text-[1em] font-mono border-input bg-card"
          />
          {natDraft.trim() !== '' && !Number.isFinite(Number(natDraft)) && (
            <p className="text-[13px] font-semibold text-error">That isn't a number yet.</p>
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
      <div className="grid grid-cols-2 gap-2 text-[13px]">
        <div className="flex items-center gap-2"><span className="h-3 w-3 rounded bg-success shrink-0" /> Answered <b className="ml-auto text-foreground tabular-nums">{counts.answered}</b></div>
        <div className="flex items-center gap-2"><span className="h-3 w-3 rounded bg-error/20 border border-error shrink-0" /> Skipped <b className="ml-auto text-foreground tabular-nums">{counts.skipped}</b></div>
        <div className="flex items-center gap-2"><span className="h-3 w-3 rounded bg-build shrink-0" /> For review <b className="ml-auto text-foreground tabular-nums">{counts.marked}</b></div>
        <div className="flex items-center gap-2"><span className="h-3 w-3 rounded bg-secondary border border-border shrink-0" /> Not seen <b className="ml-auto text-foreground tabular-nums">{counts.notVisited}</b></div>
      </div>
      {sections.map((section) => (
        <div key={section || 'all'} className="space-y-2">
          {section && <p className="text-[13px] font-semibold text-muted-foreground">{section}</p>}
          <div className="grid grid-cols-5 gap-2">
            {questions.map((q, i) => ((q.section ?? '') === section ? (
              <button key={q.id} type="button" onClick={() => onJump(i)} className={paletteClass(answers[q.id]?.status, i === current)} aria-label={`Question ${i + 1}`}>
                {i + 1}
                {isMarked(answers[q.id]?.status) && <Flag className="absolute -top-1 -right-1 w-3 h-3 text-build fill-build" aria-hidden="true" />}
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
  const extPolicy = initial.proctoring as ExtendedPolicy;
  const calcMode = policyCalculatorMode(extPolicy);
  const showQuestionTimer = Boolean(extPolicy.perQuestionTimer);
  const isDark = useDocumentDarkMode();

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
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  const [offlineCount, setOfflineCount] = useState(() => {
    try { return readOfflineBatch(localStorage, attemptId).length; } catch { return 0; }
  });
  const [replayingBatch, setReplayingBatch] = useState(false);

  // Exam tools & calm accessibility preferences
  const [prefs, setPrefs] = useState<ExamAccessibilityPrefs>(() => {
    try { return loadExamPrefs(localStorage); } catch { return loadExamPrefs(null); }
  });
  const [a11yOpen, setA11yOpen] = useState(false);
  const [instructionsOpen, setInstructionsOpen] = useState(false);
  const [focusShortcuts, setFocusShortcuts] = useState(false);
  const [calcOpen, setCalcOpen] = useState(false);
  const [scratchOpen, setScratchOpen] = useState(false);

  // Multi-language variants (loaded lazily via /language)
  const [paperLang, setPaperLang] = useState('en');
  const [availableLanguages, setAvailableLanguages] = useState<string[]>(['en']);
  const [variants, setVariants] = useState<Record<string, LanguageVariant>>({});
  const [langLoading, setLangLoading] = useState(false);

  // Coding questions: chosen language per question, and edited code per question + language.
  const [codeLang, setCodeLang] = useState<Record<string, CodeLanguage>>({});
  const [codeText, setCodeText] = useState<Record<string, string>>({});

  // Timed sections: the clock counts down the current section, not the whole test.
  const sections = initial.sections && initial.currentSection ? initial.sections : null;
  const sectionIndex = initial.currentSection?.index ?? 0;
  const section = sections?.[sectionIndex] ?? null;
  const nextSection = sections?.[sectionIndex + 1] ?? null;
  const midSections = Boolean(sections && nextSection);

  // Server-corrected clock: the server decides when time is up.
  const clockOffset = useRef(new Date(initial.serverNow).getTime() - Date.now());
  // Replaced whenever the server says so: extra time, pause and resume.
  const clock = useRef(clockFrom(initial, Boolean(sections)));
  const timeLeft = () => secondsLeft(clock.current, clockOffset.current);
  const [remaining, setRemaining] = useState(timeLeft);
  const [paused, setPaused] = useState(clock.current.pausedAt !== null);
  const checkingClock = useRef(false);
  const warned = useRef({ five: false, one: false });
  const applyTiming = useCallback((timing: ServerTiming & { serverNow: string }) => {
    clockOffset.current = new Date(timing.serverNow).getTime() - Date.now();
    clock.current = clockFrom(timing, Boolean(sections));
    const left = secondsLeft(clock.current, clockOffset.current);
    if (left > 300) warned.current = { five: false, one: false };
    setRemaining(left);
    setPaused(clock.current.pausedAt !== null);
  }, [sections]);
  /** A save or submit was refused because of a pause: freeze now, details follow by heartbeat. */
  const markPaused = useCallback(() => {
    clock.current = { ...clock.current, pausedAt: clock.current.pausedAt ?? Date.now() + clockOffset.current };
    setPaused(true);
  }, []);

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
  const codePending = useRef<{ qid: string; payload: SavePayload } | null>(null);
  const finished = useRef(false);

  const q = questions[current];
  const tooLong = (x: ExamQuestion, text: string) => x.type === 'descriptive' && !!x.maxWords && countWords(text) > x.maxWords;

  const updatePrefs = useCallback((next: ExamAccessibilityPrefs) => {
    setPrefs(next);
    try { saveExamPrefs(localStorage, next); } catch { /* ignore */ }
    if (next.lowBandwidth !== prefs.lowBandwidth) {
      void fetchExamPayloadMode(attemptId, next.lowBandwidth).catch(() => { /* offline ok */ });
    }
  }, [attemptId, prefs.lowBandwidth]);

  // Discover available translation languages once (fails silently if offline or endpoint not mounted).
  useEffect(() => {
    let active = true;
    switchExamLanguage(attemptId, 'en')
      .then((res) => {
        if (!active) return;
        setPaperLang(res.language);
        setAvailableLanguages(res.availableLanguages);
        setVariants(res.variants);
      })
      .catch(() => { /* fallback to base snapshot language */ });
    return () => { active = false; };
  }, [attemptId]);

  const changePaperLanguage = useCallback(async (nextLang: string) => {
    setLangLoading(true);
    try {
      const res = await switchExamLanguage(attemptId, nextLang);
      setPaperLang(res.language);
      setAvailableLanguages(res.availableLanguages);
      setVariants(res.variants);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not switch language right now.');
    } finally {
      setLangLoading(false);
    }
  }, [attemptId]);

  const enqueueOffline = useCallback((qid: string, payload: SavePayload) => {
    try {
      const entry: OfflineBatchEntry = {
        questionId: qid,
        clientUpdatedAt: new Date().toISOString(),
        ...payload,
      };
      const merged = mergeOfflineBatch(readOfflineBatch(localStorage, attemptId), [entry]);
      writeOfflineBatch(localStorage, attemptId, merged);
      setOfflineCount(merged.length);
    } catch { /* storage blocked */ }
  }, [attemptId]);

  const removeOfflineItem = useCallback((qid: string) => {
    try {
      const next = readOfflineBatch(localStorage, attemptId).filter((x) => x.questionId !== qid);
      writeOfflineBatch(localStorage, attemptId, next);
      setOfflineCount(next.length);
    } catch { /* storage blocked */ }
  }, [attemptId]);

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

  /** Merges unsynced entries with any prior snapshot (e.g. previous timed sections) instead of overwriting. */
  const persistUnsyncedToLocal = useCallback((extraRejected: Array<[string, SavePayload, string]> = []) => {
    const entries: Record<string, SavePayload> = Object.fromEntries(pending.current.entries());
    const rejected: Record<string, { payload: SavePayload; message: string }> = {};
    for (const [qid, payload, message] of extraRejected) {
      entries[qid] = payload;
      rejected[qid] = { payload, message };
    }
    if (Object.keys(entries).length === 0) return;
    try {
      const merged = mergeUnsyncedBackup(localStorage.getItem(unsyncedKey), entries, rejected);
      localStorage.setItem(unsyncedKey, JSON.stringify(merged));
    } catch { /* storage blocked or full */ }
  }, [unsyncedKey]);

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
          removeOfflineItem(qid);
          setAnswers((prev) => {
            const nextAnswers = { ...prev, [qid]: savedEntry };
            answersRef.current = nextAnswers;
            return nextAnswers;
          });
        }
      } catch (e) {
        if (isPauseError(e)) {
          markPaused();
          break;
        }
        if (e instanceof CampusApiError && (e.status === 409 || e.status === 423)) {
          if (pending.current.get(qid) === payload) pending.current.delete(qid);
          removeOfflineItem(qid);
        } else if (e instanceof CampusApiError && (e.status === 400 || e.status === 422)) {
          if (pending.current.get(qid) === payload) {
            const msg = e.message || 'That answer could not be accepted by the server.';
            pending.current.delete(qid);
            removeOfflineItem(qid);
            rejectedPayloadsRef.current.set(qid, { payload, message: msg });
            rejectedNow[qid] = msg;
            revertToLastSaved(qid);
          }
        }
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
  }, [allRejectedEntries, attemptId, flushDraftTimers, markPaused, persistPending, removeOfflineItem, revertToLastSaved]);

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

  const leaveSection = useCallback(async (mode: 'early' | 'timeout', options?: { ignoreRejected?: boolean }) => {
    if (finished.current) return;
    finished.current = true;
    setFinishing(true);
    setSubmitError(null);
    const { failedCount, rejectedCount, rejectedEntries } = await drainSaves();
    const totalUnsynced = new Set([...pending.current.keys(), ...rejectedEntries.map(([qid]) => qid)]).size;
    if (failedCount > 0 && mode === 'early') {
      finished.current = false;
      setFinishing(false);
      const msg = `${failedCount} ${failedCount === 1 ? 'answer hasn’t' : 'answers haven’t'} saved yet. Retry syncing before finishing this section.`;
      setSyncError(msg);
      toast.error(msg);
      return;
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
        finished.current = false;
        setFinishing(false);
        return;
      }
      if (mode === 'timeout') toast.info(`Time's up for ${section?.name ?? 'that section'}. On to the next one.`);
      onSectionChange?.(view);
    } catch (e) {
      finished.current = false;
      setFinishing(false);
      if (isPauseError(e)) return markPaused();
      const msg = (e as Error).message || 'Could not move to the next section. Check your connection and try again.';
      setSubmitError(msg);
      toast.error(msg);
    }
  }, [attemptId, drainSaves, markPaused, onSectionChange, persistUnsyncedToLocal, sectionIndex, section?.name, toResult]);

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
      if (isPauseError(e)) {
        finished.current = false;
        setFinishing(false);
        markPaused();
        return;
      }
      if (!(e instanceof CampusApiError && e.status === 409)) {
        finished.current = false;
        setFinishing(false);
        const msg = e instanceof Error && e.message
          ? e.message
          : 'Could not submit. Check your connection and try again.';
        setSubmitError(msg);
        toast.error(msg);
        return;
      }
    }
    if (totalUnsynced === 0) {
      try {
        sessionStorage.removeItem(pendingKey);
        writeOfflineBatch(localStorage, attemptId, []);
      } catch { /* ignore */ }
    }
    toResult(reason, reason === 'manual' ? failedCount : totalUnsynced, receipt);
  }, [attemptId, drainSaves, markPaused, pendingKey, persistUnsyncedToLocal, toResult]);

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
          removeOfflineItem(qid);
          persistPending();
          setRejectedAnswers((prev) => {
            if (!(qid in prev)) return prev;
            const nextMap = { ...prev };
            delete nextMap[qid];
            return nextMap;
          });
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
        if (isPauseError(e)) {
          // Keep the answer queued; it is sent when the exam resumes.
          persistPending();
          setSaveState('error');
          setSyncError('Your exam is paused. Your answer will be saved when it resumes.');
          markPaused();
          return;
        }
        if (e instanceof CampusApiError && e.status === 409) {
          if (pending.current.get(qid) === payload) {
            pending.current.delete(qid);
            removeOfflineItem(qid);
            persistPending();
          }
          void finish('timeout');
          return;
        }
        if (e instanceof CampusApiError && e.status === 423) {
          if (pending.current.get(qid) === payload) {
            pending.current.delete(qid);
            removeOfflineItem(qid);
            persistPending();
          }
          void leaveSection('timeout');
          return;
        }
        if (e instanceof CampusApiError && (e.status === 400 || e.status === 422)) {
          if (pending.current.get(qid) === payload) {
            const msg = e.message || 'That answer could not be saved. Review it and try again.';
            pending.current.delete(qid);
            removeOfflineItem(qid);
            rejectedPayloadsRef.current.set(qid, { payload, message: msg });
            persistPending();
            revertToLastSaved(qid);
            setRejectedAnswers((prev) => ({ ...prev, [qid]: msg }));
            setSaveState(pending.current.size === 0 ? 'idle' : 'error');
            setSyncError(pending.current.size === 0 ? null : msg);
          }
          if (pending.current.size > 0) void flush();
          return;
        }
        enqueueOffline(qid, payload);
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
  }, [attemptId, enqueueOffline, finish, leaveSection, markPaused, persistPending, removeOfflineItem, revertToLastSaved]);

  /** Replays persisted offline batch items idempotently via POST /sync-batch. */
  const replayOfflineQueue = useCallback(async () => {
    let items: OfflineBatchEntry[] = [];
    try { items = readOfflineBatch(localStorage, attemptId); } catch { items = []; }
    if (items.length === 0) return;
    setReplayingBatch(true);
    try {
      const res = await syncOfflineBatch(attemptId, items);
      const doneIds = new Set(
        res.results.filter((r) => r.status === 'saved' || r.status === 'locked' || r.status === 'rejected' || r.status === 'closed').map((r) => r.questionId),
      );
      const remainingItems = items.filter((i) => !doneIds.has(i.questionId));
      writeOfflineBatch(localStorage, attemptId, remainingItems);
      setOfflineCount(remainingItems.length);
      for (const r of res.results) {
        if (r.status === 'saved') {
          pending.current.delete(r.questionId);
          rejectedPayloadsRef.current.delete(r.questionId);
        } else if (r.status === 'rejected' && r.message) {
          pending.current.delete(r.questionId);
          setRejectedAnswers((prev) => ({ ...prev, [r.questionId]: r.message! }));
        }
      }
      persistPending();
      if (pending.current.size === 0 && remainingItems.length === 0) {
        setSaveState('saved');
        setSyncError(null);
      }
      if (res.closed) void finish('timeout');
    } catch {
      /* Falls back to per-item flush() retry */
    } finally {
      setReplayingBatch(false);
    }
  }, [attemptId, finish, persistPending]);

  const retrySaves = useCallback(async () => {
    clearTimeout(retryTimer.current);
    flushDraftTimers();
    await replayOfflineQueue();
    await flush();
  }, [flush, flushDraftTimers, replayOfflineQueue]);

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

  // Hydrate unsynced answers from sessionStorage + offline batch queue on mount.
  useEffect(() => {
    const stored = readStoredPending();
    if (stored.length > 0) {
      for (const [qid, payload] of stored) pending.current.set(qid, payload);
      persistPending();
    }
    void retrySaves();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const commitCode = useCallback(() => {
    clearTimeout(codeTimer.current);
    const next = codePending.current;
    codePending.current = null;
    if (next) queueSave(next.qid, { ...next.payload, markedForReview: isMarked(answersRef.current[next.qid]?.status) });
  }, [queueSave]);

  useEffect(() => {
    const onOnline = () => {
      setOnline(true);
      void retrySaves();
    };
    const onOffline = () => setOnline(false);
    const onPageHide = () => {
      if (finished.current) return;
      flushDraftTimers();
      persistPending();
      if (pending.current.size > 0) {
        flushPendingKeepalive(attemptId, Array.from(pending.current.entries()));
      }
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('pagehide', onPageHide);
      clearTimeout(retryTimer.current); clearTimeout(natTimer.current); clearTimeout(codeTimer.current); clearTimeout(textTimer.current);
    };
  }, [attemptId, flushDraftTimers, persistPending, retrySaves]);

  // ── Timer ──
  // Zero on this page is not the end: ask the server first, in case it granted time or paused.
  const onClockZero = useCallback(async () => {
    if (checkingClock.current || finished.current) return;
    checkingClock.current = true;
    try {
      const view = await fetchAttemptView(attemptId);
      if (view.status === 'in_progress') {
        applyTiming(view);
        if (view.pausedAt || (timeLeft() > 0 && (view.currentSection?.index ?? 0) === sectionIndex)) return;
      }
      await (sections ? leaveSection('timeout') : finish('timeout'));
    } catch {
      // Offline: try again on the next tick. The server closes the attempt on its own clock.
    } finally {
      checkingClock.current = false;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [applyTiming, attemptId, finish, leaveSection, sectionIndex]);

  useEffect(() => {
    const id = setInterval(() => {
      const left = timeLeft();
      setRemaining(left);
      if (clock.current.pausedAt !== null) return;
      const where = sections ? ' in this section' : '';
      if (left <= 300 && left > 60 && !warned.current.five) { warned.current.five = true; toast.warning(`5 minutes left${where}.`); }
      if (left <= 60 && left > 0 && !warned.current.one) { warned.current.one = true; toast.warning(`1 minute left${where}. Your answers are saved.`); }
      if (left <= -1.5) void onClockZero();
    }, 1000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onClockZero]);

  // ── Opening a question marks it seen and loads its numeric draft ──
  useEffect(() => {
    if (!q) return;
    const a = answers[q.id];
    setNatDraft(a?.nat_value !== null && a?.nat_value !== undefined ? String(a.nat_value) : '');
    setTextDraft(a?.text_value ?? '');
    if (!a || a.status === 'not_visited') queueSave(q.id, { markedForReview: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current]);

  // ── Heartbeat ──
  const wasPaused = useRef(paused);
  useEffect(() => {
    if (wasPaused.current && !paused) void retrySaves();
    wasPaused.current = paused;
  }, [paused, retrySaves]);
  useEffect(() => {
    const id = setInterval(() => {
      if (finished.current) return;
      campusHeartbeat(attemptId).then((r) => {
        if (finished.current) return;
        if (r.status === 'completed') {
          toast.info('This test has been submitted.');
          finished.current = true;
          toResult('closed');
          return;
        }
        applyTiming(r);
        if (r.currentSection && r.currentSection.index !== sectionIndex) void leaveSection('timeout');
      }).catch(() => { /* offline: the board shows it */ });
    }, paused ? 5_000 : 30_000);
    return () => clearInterval(id);
  }, [applyTiming, attemptId, leaveSection, paused, sectionIndex, toResult]);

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
    } catch { /* offline */ }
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

  // ── Helpers for active question ──
  const savedCode = (x: ExamQuestion, lang: CodeLanguage) => (answers[x.id]?.language === lang ? answers[x.id]?.code ?? undefined : undefined);
  const langOf = (x: ExamQuestion): CodeLanguage =>
    codeLang[x.id] ?? answers[x.id]?.language ?? x.languages?.[0] ?? 'python';
  const ownCode = (x: ExamQuestion, lang: CodeLanguage) => codeText[`${x.id}:${lang}`] ?? savedCode(x, lang);
  const editorCode = (x: ExamQuestion, lang: CodeLanguage) => ownCode(x, lang) ?? x.starterCode?.[lang] ?? '';

  const payloadFor = useCallback((targetQ: ExamQuestion, overrides: Partial<{ selected: string[]; nat: string; marked: boolean }> = {}): SavePayload => {
    const targetAns = answersRef.current[targetQ.id];
    const m = overrides.marked ?? isMarked(targetAns?.status);
    if (targetQ.type === 'coding') {
      const lang = langOf(targetQ);
      const own = ownCode(targetQ, lang);
      return own !== undefined ? { code: own, language: lang, markedForReview: m } : { markedForReview: m };
    }
    if (TEXT_TYPES.has(targetQ.type)) return { textValue: textDraft.trim() ? textDraft : null, markedForReview: m };
    if (targetQ.type === 'nat') {
      const raw = (overrides.nat ?? natDraft).trim();
      if (raw === '') return { natValue: null, markedForReview: m };
      const n = Number(raw);
      if (!Number.isFinite(n) || /[.eE+-]$/.test(raw)) return { markedForReview: m };
      return { natValue: n, markedForReview: m };
    }
    const sel = overrides.selected ?? targetAns?.selected_options ?? [];
    return { selectedOptions: sel.length ? sel : null, markedForReview: m };
  }, [codeLang, codeText, natDraft, textDraft]); // eslint-disable-line react-hooks/exhaustive-deps

  const commitNatNow = useCallback(() => {
    if (!q || q.type !== 'nat') return;
    clearTimeout(natTimer.current);
    natPending.current = null;
    const raw = natDraft.trim();
    if (raw !== '' && (!Number.isFinite(Number(raw)) || /[.eE+-]$/.test(raw))) return;
    const p = payloadFor(q);
    const savedValue = answersRef.current[q.id]?.nat_value ?? null;
    if (p.natValue !== undefined && p.natValue !== savedValue) queueSave(q.id, p);
  }, [natDraft, payloadFor, q, queueSave]);

  const commitTextNow = useCallback(() => {
    if (!q || !TEXT_TYPES.has(q.type)) return;
    clearTimeout(textTimer.current);
    textPending.current = null;
    if (tooLong(q, textDraft)) return;
    const saved = answersRef.current[q.id]?.text_value ?? '';
    if (textDraft !== saved) queueSave(q.id, payloadFor(q));
  }, [payloadFor, q, queueSave, textDraft]);

  const commitDrafts = useCallback(() => {
    commitNatNow();
    commitTextNow();
    commitCode();
  }, [commitCode, commitNatNow, commitTextNow]);

  const go = useCallback((i: number) => {
    commitDrafts();
    setCurrent(Math.max(0, Math.min(questions.length - 1, i)));
    setPaletteOpen(false);
  }, [commitDrafts, questions.length]);

  const onSelect = useCallback((optionId: string) => {
    if (!q) return;
    const prev = answersRef.current[q.id]?.selected_options ?? [];
    const selected = SINGLE.has(q.type)
      ? (prev[0] === optionId ? [] : [optionId])
      : prev.includes(optionId) ? prev.filter((o) => o !== optionId) : [...prev, optionId];
    queueSave(q.id, payloadFor(q, { selected }));
  }, [payloadFor, q, queueSave]);

  const toggleMark = useCallback(() => {
    if (!q) return;
    commitCode();
    queueSave(q.id, payloadFor(q, { marked: !isMarked(answersRef.current[q.id]?.status) }));
  }, [commitCode, payloadFor, q, queueSave]);

  const explicitSave = useCallback(async () => {
    if (!q) return;
    commitDrafts();
    const p = payloadFor(q);
    queueSave(q.id, p);
    await retrySaves();
  }, [commitDrafts, payloadFor, q, queueSave, retrySaves]);

  // ── Keyboard navigation (E2.01: N/P, M, S, 1-4, ?) ──
  useEffect(() => {
    if (finishing || confirmOpen || warning !== null || lockdown.blocked) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (shouldIgnoreExamShortcut(e.target as HTMLElement | null)) return;
      if (calcOpen || scratchOpen || instructionsOpen) {
        if (e.key === '?' && instructionsOpen) {
          e.preventDefault();
          setInstructionsOpen(false);
        }
        return;
      }
      const key = e.key.toLowerCase();
      if (key === 'n') {
        e.preventDefault();
        if (current < questions.length - 1) go(current + 1);
      } else if (key === 'p') {
        e.preventDefault();
        if (current > 0) go(current - 1);
      } else if (key === 'm') {
        e.preventDefault();
        toggleMark();
      } else if (key === 's') {
        e.preventDefault();
        void explicitSave();
      } else if (e.key === '?') {
        e.preventDefault();
        setFocusShortcuts(true);
        setInstructionsOpen(true);
      } else if (q && (q.type === 'mcq' || q.type === 'msq' || q.type === 'tf') && ['1', '2', '3', '4'].includes(key)) {
        const idx = Number(key) - 1;
        const optList = variants[q.id]?.options ?? q.options;
        if (optList && optList[idx]) {
          e.preventDefault();
          onSelect(optList[idx].id);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [calcOpen, confirmOpen, current, explicitSave, finishing, go, instructionsOpen, lockdown.blocked, onSelect, q, questions.length, scratchOpen, toggleMark, variants, warning]);

  if (!q) return null;
  const a = answers[q.id];
  const marked = isMarked(a?.status);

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

  const onText = (value: string) => {
    setTextDraft(value);
    clearTimeout(textTimer.current);
    const qid = q.id;
    const question = q;
    textPending.current = { qid, question, value };
    textTimer.current = setTimeout(() => {
      textPending.current = null;
      if (tooLong(question, value)) return;
      queueSave(qid, { textValue: value.trim() ? value : null, markedForReview: isMarked(answersRef.current[qid]?.status) });
    }, 800);
  };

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
    const own = ownCode(q, lang);
    if (own !== undefined) queueSave(q.id, { code: own, language: lang, markedForReview: marked });
  };

  const runCode = async (code: string, language: CodeLanguage) => {
    try {
      return await runCampusCode(attemptId, q.id, { code, language });
    } catch (e) {
      if (e instanceof CampusApiError && e.status === 409) void finish('timeout');
      if (isPauseError(e)) markPaused();
      else if (e instanceof CampusApiError && e.status === 423) void leaveSection('timeout');
      throw e;
    }
  };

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
  const pendingDisplayCount = Math.max(pending.current.size, offlineCount);

  return (
    <div
      style={prefs.highContrast ? (isDark ? HIGH_CONTRAST_DARK : HIGH_CONTRAST_LIGHT) : undefined}
      className={cn(
        'flex flex-col h-[100dvh] bg-background text-foreground',
        initial.proctoring.enabled && initial.proctoring.blockClipboard && 'select-none',
      )}
    >
      {/* Calm, distraction-free header */}
      <header className="flex items-center gap-2 sm:gap-3 border-b border-border px-3 sm:px-6 min-h-16 py-2 bg-card shrink-0">
        <div className="min-w-0 flex-1">
          <h1 className="text-[16px] font-bold text-foreground truncate">{initial.assignment.title}</h1>
          <p className="text-[13px] text-muted-foreground truncate">
            {collegeName ?? 'College test'}
            {section && sections ? ` · Section ${sectionIndex + 1} of ${sections.length}: ${section.name}` : ''}
          </p>
        </div>

        <div className="hidden xl:flex items-center gap-1.5 text-[13px] text-muted-foreground" aria-live="polite">
          {saveState === 'saving' && <><Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> Saving…</>}
          {saveState === 'saved' && pendingDisplayCount === 0 && <><CheckCircle2 className="w-4 h-4 text-success-text" aria-hidden="true" /> Saved</>}
          {(saveState === 'error' || pendingDisplayCount > 0) && (
            <span className="text-error font-semibold flex items-center gap-1.5">
              <CloudOff className="w-4 h-4" aria-hidden="true" /> {pendingDisplayCount > 0 ? `${pendingDisplayCount} queued` : 'Retry needed'}
            </span>
          )}
        </div>

        <ExamLanguageSelector
          value={paperLang}
          available={availableLanguages}
          loading={langLoading}
          onChange={(lang) => void changePaperLanguage(lang)}
        />

        {calcMode && (
          <button
            type="button"
            onClick={() => setCalcOpen(true)}
            aria-label={`Open ${calcMode} calculator`}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-border bg-background px-3 text-[13px] font-semibold text-foreground hover:bg-secondary shrink-0"
          >
            <Calculator className="w-4 h-4" aria-hidden="true" />
            <span className="hidden lg:inline">Calculator</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => setScratchOpen(true)}
          aria-label="Open rough work scratchpad"
          className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-border bg-background px-3 text-[13px] font-semibold text-foreground hover:bg-secondary shrink-0"
        >
          <NotebookPen className="w-4 h-4" aria-hidden="true" />
          <span className="hidden lg:inline">Scratchpad</span>
        </button>

        <button
          type="button"
          aria-pressed={a11yOpen}
          onClick={() => setA11yOpen((o) => !o)}
          aria-label="Reading and connection settings"
          className={cn(
            'inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3 text-[13px] font-semibold shrink-0',
            a11yOpen ? 'border-ink bg-ink text-ink-foreground' : 'border-border bg-background text-foreground hover:bg-secondary',
          )}
        >
          <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
          <span className="hidden xl:inline">Display</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setFocusShortcuts(false);
            setInstructionsOpen(true);
          }}
          aria-label="Instructions and shortcuts"
          className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-border bg-background px-3 text-[13px] font-semibold text-foreground hover:bg-secondary shrink-0"
        >
          <Keyboard className="w-4 h-4" aria-hidden="true" />
          <span className="hidden xl:inline">Help</span>
        </button>

        {initial.proctoring.enabled && (
          <div
            className={cn(
              'hidden sm:flex min-h-11 items-center gap-1.5 text-[13px] font-semibold px-3 rounded-full border tabular-nums',
              violations > 0 ? 'border-error bg-error/10 text-error' : 'border-border bg-secondary text-foreground',
            )}
            title="Violations recorded"
          >
            <ShieldAlert className="w-4 h-4" aria-hidden="true" />
            {violations}{initial.proctoring.maxViolations !== null ? `/${initial.proctoring.maxViolations}` : ''}
          </div>
        )}

        <div
          className={cn(
            'flex min-h-11 items-center gap-1.5 font-mono text-[15px] font-bold px-3 rounded-full border tabular-nums shrink-0',
            low
              ? 'border-error bg-error text-error-foreground'
              : lowish
                ? 'border-border bg-learn/15 text-reward-text'
                : 'border-border bg-secondary text-foreground',
          )}
          aria-label={sections ? 'Time left in this section' : 'Time left'}
        >
          <Clock className="w-4 h-4" aria-hidden="true" /> {formatClock(remaining)}
        </div>

        <Button
          className={cn(
            'hidden sm:inline-flex min-h-11 rounded-full px-5 text-[14px] font-semibold shrink-0',
            midSections
              ? 'bg-ink text-ink-foreground hover:bg-ink/90'
              : 'bg-error text-error-foreground hover:bg-error/90',
          )}
          onClick={() => { commitDrafts(); setConfirmOpen(true); }}
          disabled={finishing}
        >
          {midSections ? 'Finish section' : 'Submit'}
        </Button>
      </header>

      {a11yOpen && <ExamAccessibilityBar prefs={prefs} onChange={updatePrefs} />}

      <ExamConnectionBanner
        online={online}
        pendingCount={pendingDisplayCount}
        syncError={syncError}
        syncing={saveState === 'saving' || replayingBatch}
        onRetry={() => void retrySaves()}
      />

      {(submitError || rejectedEntries.length > 0) && (
        <div role="alert" className="border-b border-border bg-learn/15 px-4 sm:px-6 py-2.5 text-[13px] text-reward-text flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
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
              q={variants[q.id] ? { ...q, body: variants[q.id].body, options: variants[q.id].options } : q}
              index={current}
              total={questions.length}
              language={langOf(q)}
              code={editorCode(q, langOf(q))}
              onCode={onCode}
              onLanguage={onLanguage}
              onReset={clear}
              run={runCode}
            />
          </main>
        ) : (
          <main className="flex-1 overflow-y-auto">
            <div className="max-w-3xl mx-auto p-4 sm:p-8 pb-28">
              <QuestionView
                attemptId={attemptId}
                q={q}
                variant={variants[q.id]}
                index={current}
                total={questions.length}
                answer={a}
                natDraft={natDraft}
                onSelect={onSelect}
                onNat={onNat}
                textDraft={textDraft}
                onText={onText}
                fontScale={prefs.fontScale}
                showQuestionTimer={showQuestionTimer}
              />
            </div>
          </main>
        )}

        <aside className={cn(coding ? 'hidden xl:block' : 'hidden lg:block', 'w-72 shrink-0 border-l border-border bg-card p-5 overflow-y-auto space-y-5')}>
          <Palette questions={questions} answers={answers} current={current} onJump={go} />
          <Button
            className={cn(
              'w-full min-h-11 rounded-full font-semibold',
              midSections ? 'bg-ink text-ink-foreground hover:bg-ink/90' : 'bg-error text-error-foreground hover:bg-error/90',
            )}
            onClick={() => { commitDrafts(); setConfirmOpen(true); }}
            disabled={finishing}
          >
            {midSections ? 'Finish section' : 'Submit test'}
          </Button>
        </aside>
      </div>

      {/* Footer actions (all min-h-11, calm explicit Save button) */}
      <footer className="border-t border-border bg-card px-3 sm:px-6 py-3 shrink-0">
        <div className="max-w-3xl mx-auto lg:max-w-none flex flex-wrap items-center gap-2">
          <Button variant="outline" className="min-h-11 rounded-full" onClick={() => go(current - 1)} disabled={current === 0} aria-label="Previous question">
            <ArrowLeft className="w-4 h-4 sm:mr-1.5" aria-hidden="true" /><span className="hidden sm:inline">Previous</span>
          </Button>
          <Button variant="outline" className="min-h-11 rounded-full" onClick={() => void explicitSave()} disabled={saveState === 'saving'}>
            {saveState === 'saving' ? (
              <Loader2 className="w-4 h-4 sm:mr-1.5 animate-spin" aria-hidden="true" />
            ) : (
              <Save className="w-4 h-4 sm:mr-1.5" aria-hidden="true" />
            )}
            <span>Save</span>
          </Button>
          <Button variant="ghost" className="min-h-11 rounded-full" onClick={clear} disabled={!isAnswered(a?.status) && natDraft === '' && textDraft === ''}>
            <Eraser className="w-4 h-4 sm:mr-1.5" aria-hidden="true" /><span className="hidden sm:inline">Clear</span>
          </Button>
          <Button
            variant="outline"
            className={cn('min-h-11 rounded-full', marked && 'border-build bg-build/15 text-foreground')}
            onClick={toggleMark}
          >
            <Flag className={cn('w-4 h-4 sm:mr-1.5', marked && 'text-build fill-build')} aria-hidden="true" />
            <span className="hidden sm:inline">{marked ? 'Marked' : 'Mark for review'}</span>
          </Button>
          <Button variant="outline" className="min-h-11 rounded-full lg:hidden tabular-nums" onClick={() => setPaletteOpen(true)} aria-label="All questions">
            <LayoutGrid className="w-4 h-4 mr-1.5" aria-hidden="true" /> {answeredCount}/{questions.length}
          </Button>
          <div className="flex-1" />
          {current < questions.length - 1 ? (
            <Button className="min-h-11 rounded-full bg-ink text-ink-foreground hover:bg-ink/90 px-5" onClick={() => go(current + 1)}>
              Next <ArrowRight className="w-4 h-4 ml-1.5" aria-hidden="true" />
            </Button>
          ) : (
            <Button
              className={cn(
                'min-h-11 rounded-full px-5 font-semibold',
                midSections ? 'bg-ink text-ink-foreground hover:bg-ink/90' : 'bg-error text-error-foreground hover:bg-error/90',
              )}
              onClick={() => { commitDrafts(); setConfirmOpen(true); }}
              disabled={finishing}
            >
              {midSections ? 'Finish section' : 'Finish test'}
            </Button>
          )}
        </div>
      </footer>

      {/* Mobile palette */}
      <Sheet open={paletteOpen} onOpenChange={setPaletteOpen}>
        <SheetContent side="bottom" className="max-h-[80vh] overflow-y-auto rounded-t-2xl bg-card border-t border-border">
          <SheetHeader><SheetTitle>All questions</SheetTitle></SheetHeader>
          <div className="pt-4 space-y-5">
            <Palette questions={questions} answers={answers} current={current} onJump={go} />
            <Button
              className={cn(
                'w-full min-h-11 rounded-full font-semibold',
                midSections ? 'bg-ink text-ink-foreground hover:bg-ink/90' : 'bg-error text-error-foreground hover:bg-error/90',
              )}
              onClick={() => { setPaletteOpen(false); commitDrafts(); setConfirmOpen(true); }}
            >
              {midSections ? 'Finish section' : 'Submit test'}
            </Button>
          </div>
        </SheetContent>
      </Sheet>

      {/* Instructions & shortcuts drawer */}
      <ExamInstructionsSheet
        open={instructionsOpen}
        onOpenChange={setInstructionsOpen}
        title={initial.assignment.title}
        instructions={initial.assignment.instructions}
        proctoring={initial.proctoring}
        focusShortcuts={focusShortcuts}
      />

      {/* Permitted calculator — strictly rendered only when policy allows */}
      {calcMode && (
        <ExamCalculator open={calcOpen} onOpenChange={setCalcOpen} mode={calcMode} />
      )}

      {/* Persistent rough-work scratchpad */}
      <ExamScratchpad attemptId={attemptId} open={scratchOpen} onOpenChange={setScratchOpen} />

      {/* Paused by the invigilator: nothing can be changed, and the clock is stopped. */}
      <AlertDialog open={paused && !finishing}>
        <AlertDialogContent onEscapeKeyDown={(e) => e.preventDefault()}>
          <AlertDialogHeader>
            <AlertDialogTitle>Your exam is paused</AlertDialogTitle>
            <AlertDialogDescription>
              Your invigilator paused it. The clock is stopped at {formatClock(remaining)} and your answers are kept. This closes by itself when the exam resumes.
            </AlertDialogDescription>
          </AlertDialogHeader>
        </AlertDialogContent>
      </AlertDialog>

      {/* Submit confirmation */}
      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent className="bg-card border border-border">
          <AlertDialogHeader>
            <AlertDialogTitle>{midSections ? `Finish ${section?.name}?` : 'Submit your test?'}</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-3 text-[14px]">
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-xl border border-border bg-success/15 p-2.5">
                    <p className="text-[18px] font-bold text-success-text tabular-nums">{answeredCount}</p>
                    <p className="text-[13px] text-foreground">Answered</p>
                  </div>
                  <div className="rounded-xl border border-border bg-secondary p-2.5">
                    <p className="text-[18px] font-bold text-foreground tabular-nums">{questions.length - answeredCount}</p>
                    <p className="text-[13px] text-muted-foreground">Unanswered</p>
                  </div>
                  <div className="rounded-xl border border-border bg-build/15 p-2.5">
                    <p className="text-[18px] font-bold text-foreground tabular-nums">{markedCount}</p>
                    <p className="text-[13px] text-foreground">For review</p>
                  </div>
                </div>
                {midSections ? (
                  <p className="text-foreground">You still have <strong className="tabular-nums">{formatClock(remaining)}</strong> in this section. You can't come back to it. <strong>{nextSection?.name}</strong> starts right away with its own {Math.round((nextSection?.durationSeconds ?? 0) / 60)} {Math.round((nextSection?.durationSeconds ?? 0) / 60) === 1 ? 'minute' : 'minutes'}.</p>
                ) : (
                  <p className="text-foreground">You still have <strong className="tabular-nums">{formatClock(remaining)}</strong>. Once you submit, you can't change your answers.</p>
                )}
                {saveState === 'saving' && (
                  <p className="text-primary font-semibold flex items-center gap-1.5">
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" /> Waiting for your latest answers to finish saving…
                  </p>
                )}
                {saveState === 'error' && (
                  <div className="rounded-lg border border-error bg-error/10 p-3 text-error space-y-1.5">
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
                  <div className="rounded-lg border border-border bg-learn/15 p-3 text-reward-text space-y-2">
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
            <AlertDialogCancel className="min-h-11 rounded-full">Keep working</AlertDialogCancel>
            <AlertDialogAction
              className="min-h-11 rounded-full"
              disabled={finishing || saveState === 'saving' || saveState === 'error'}
              onClick={(e) => {
                if (saveState === 'saving' || saveState === 'error') {
                  e.preventDefault();
                  return;
                }
                void (sections ? leaveSection('early', { ignoreRejected: rejectedEntries.length > 0 }) : finish('manual', { ignoreRejected: rejectedEntries.length > 0 }));
              }}
            >
              {finishing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : null}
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
        <AlertDialogContent className="bg-card border border-border">
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <AlertTriangle className={cn('w-5 h-5', warning?.kind === 'violation' ? 'text-error' : 'text-reward-text')} aria-hidden="true" />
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
            <AlertDialogAction className="min-h-11 rounded-full" onClick={() => setWarning(null)}>Back to my test</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Full-screen gate */}
      {lockdown.blocked && !finishing && (
        <div className="fixed inset-0 z-[60] bg-background flex items-center justify-center p-4">
          <div className="bg-card rounded-2xl p-6 sm:p-8 border border-border max-w-md w-full text-center space-y-4">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-primary/10 text-primary flex items-center justify-center">
              <Maximize className="w-7 h-7" aria-hidden="true" />
            </div>
            <h2 className="text-[22px] font-bold text-foreground">
              {hasBeenFullscreen ? 'Return to full screen' : 'Enter full screen to begin'}
            </h2>
            <p className="text-[14px] text-muted-foreground">
              {hasBeenFullscreen
                ? 'This test runs in full screen. Your timer is still running, so go back to keep answering.'
                : 'This test is proctored and runs in full screen. Your timer has started.'}
            </p>
            <p className="text-[13px] text-muted-foreground tabular-nums">
              <Clock className="inline w-4 h-4 mr-1" aria-hidden="true" />{formatClock(remaining)} left
              {initial.proctoring.maxViolations !== null && <> · {violations}/{initial.proctoring.maxViolations} violations</>}
            </p>
            <Button className="w-full min-h-11 rounded-full bg-ink text-ink-foreground hover:bg-ink/90" onClick={() => void enterFullscreen().then((ok) => { if (!ok) toast.error('Your browser blocked full screen. Try pressing F11.'); })}>
              <Maximize className="w-4 h-4 mr-2" aria-hidden="true" /> {hasBeenFullscreen ? 'Return to full screen' : 'Enter full screen'}
            </Button>
          </div>
        </div>
      )}

      {finishing && (
        <div className="fixed inset-0 z-[70] bg-background/95 flex flex-col items-center justify-center gap-3">
          <Loader2 className="w-8 h-8 animate-spin text-primary" aria-hidden="true" />
          <p className="text-[14px] font-semibold text-foreground">{midSections ? 'Saving this section…' : 'Submitting your answers…'}</p>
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
  useEffect(() => () => stopCamera(cameraRef.current), []);

  const assignment = useMemo(() => assignments.data?.find((x) => x.id === assignmentId), [assignments.data, assignmentId]);

  const start = async () => {
    if (!assignmentId || !assignment) return;
    setStarting(true);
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
    return <ExamRunner key={`${attempt.attemptId}:${attempt.currentSection?.index ?? 0}`} initial={attempt} collegeName={assignment?.college} onSectionChange={setAttempt} camera={camera} />;
  }

  if (assignments.isLoading) {
    return <div className="min-h-screen flex items-center justify-center bg-background"><Loader2 className="h-6 w-6 animate-spin text-primary" aria-hidden="true" /></div>;
  }

  if (!assignment) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background p-4">
        <div className="bg-card rounded-2xl p-8 border border-border max-w-md text-center space-y-3">
          <AlertTriangle className="w-8 h-8 mx-auto text-reward-text" aria-hidden="true" />
          <p className="text-[16px] font-semibold text-foreground">{assignments.isError ? 'College services are unavailable right now.' : "This test isn't available to you."}</p>
          <p className="text-[14px] text-muted-foreground">It may have been removed, or it's for a different batch.</p>
          <Button variant="outline" className="min-h-11 rounded-full" onClick={() => navigate('/college')}>
            <ArrowLeft className="mr-2 h-4 w-4" aria-hidden="true" /> My College
          </Button>
        </div>
      </div>
    );
  }

  const status = assignmentStatus(assignment);
  if (status.action.kind === 'result') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background p-4">
        <div className="bg-card rounded-2xl p-8 border border-border max-w-md text-center space-y-3">
          <CheckCircle2 className="w-8 h-8 mx-auto text-success-text" aria-hidden="true" />
          <p className="text-[16px] font-semibold text-foreground">You've already taken this test</p>
          <p className="text-[14px] text-muted-foreground">
            {assignment.maxAttempts > 1 ? `You've used all ${assignment.maxAttempts} attempts.` : 'It allows one attempt.'}
          </p>
          <div className="flex justify-center gap-2">
            <Button variant="outline" className="min-h-11 rounded-full" onClick={() => navigate('/college')}>
              <ArrowLeft className="mr-2 h-4 w-4" aria-hidden="true" /> My College
            </Button>
            <Button className="min-h-11 rounded-full bg-ink text-ink-foreground hover:bg-ink/90" onClick={() => navigate(`/college/attempts/${assignment.latestAttemptId}`)}>
              View result
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (assignment.state !== 'open') {
    const upcoming = assignment.state === 'upcoming';
    return (
      <div className="min-h-screen flex items-center justify-center bg-background p-4">
        <div className="bg-card rounded-2xl p-8 border border-border max-w-md text-center space-y-3">
          <Clock className="w-8 h-8 mx-auto text-primary" aria-hidden="true" />
          <p className="text-[16px] font-semibold text-foreground">{upcoming ? 'This test has not opened yet' : 'This test has closed'}</p>
          <p className="text-[14px] text-muted-foreground">{upcoming ? `It opens ${formatWhen(assignment.opensAt)}.` : `It closed ${formatWhen(assignment.closesAt)}.`}</p>
          <Button variant="outline" className="min-h-11 rounded-full" onClick={() => navigate('/college')}>
            <ArrowLeft className="mr-2 h-4 w-4" aria-hidden="true" /> My College
          </Button>
        </div>
      </div>
    );
  }

  return <ExamIntro a={assignment} onStart={start} starting={starting} camera={camera} onCamera={changeCamera} />;
}
