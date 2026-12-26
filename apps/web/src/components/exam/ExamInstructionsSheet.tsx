import { Info, Keyboard, ShieldCheck, X } from 'lucide-react';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import type { ProctoringPolicy } from '@/services/campus.service';

const SHORTCUTS = [
  { key: 'N', action: 'Next question' },
  { key: 'P', action: 'Previous question' },
  { key: 'M', action: 'Mark or unmark for review' },
  { key: '1 – 4', action: 'Select option A – D (outside text inputs and code editor)' },
  { key: 'S', action: 'Save current answer immediately' },
  { key: '?', action: 'Toggle this instructions and shortcuts panel' },
];

export function ExamInstructionsSheet({
  open,
  onOpenChange,
  title,
  instructions,
  proctoring,
  focusShortcuts = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  instructions: string | null;
  proctoring: ProctoringPolicy;
  focusShortcuts?: boolean;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="w-full max-w-md bg-card border-l border-border p-5 flex flex-col gap-5 overflow-y-auto"
        aria-label="Exam instructions and keyboard shortcuts"
      >
        <SheetHeader className="flex flex-row items-center justify-between space-y-0 border-b border-border pb-3">
          <SheetTitle className="flex items-center gap-2 text-base font-semibold text-foreground">
            {focusShortcuts ? (
              <Keyboard className="w-4 h-4 text-primary" aria-hidden="true" />
            ) : (
              <Info className="w-4 h-4 text-primary" aria-hidden="true" />
            )}
            Instructions & shortcuts
          </SheetTitle>
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            aria-label="Close instructions"
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-border text-foreground hover:bg-secondary"
          >
            <X className="w-4 h-4" />
          </button>
        </SheetHeader>

        <div className="space-y-2 border-b border-border pb-4">
          <h3 className="text-base font-semibold text-foreground">{title}</h3>
          {instructions ? (
            <p className="text-[15px] leading-relaxed text-foreground whitespace-pre-wrap">{instructions}</p>
          ) : (
            <p className="text-[14px] text-muted-foreground">
              Answer each question calmly. Every change autosaves, and you can press Save at any time to sync immediately.
            </p>
          )}
        </div>

        <section className="space-y-2 border-b border-border pb-4" aria-label="Saving and submission rules">
          <h3 className="text-base font-semibold text-foreground">How saving works</h3>
          <ul className="space-y-2 text-[14px] text-muted-foreground list-disc pl-5">
            <li>Answers save automatically and stay queued locally if your connection drops.</li>
            <li>When you reconnect, pending answers replay automatically in order.</li>
            <li>The server clock is authoritative and submits your saved answers when time expires.</li>
          </ul>
        </section>

        {proctoring.enabled && (
          <section className="space-y-2 border-b border-border pb-4" aria-label="Proctoring rules">
            <h3 className="text-base font-semibold text-foreground flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-primary" aria-hidden="true" />
              Proctoring rules
            </h3>
            <ul className="space-y-2 text-[14px] text-muted-foreground list-disc pl-5">
              {proctoring.requireFullscreen && <li>Keep the test in full screen until you submit.</li>}
              <li>Tab switches and window exits are recorded for your invigilator.</li>
              {proctoring.maxViolations !== null && (
                <li>The test submits automatically after {proctoring.maxViolations} violations.</li>
              )}
              {proctoring.blockClipboard && <li>Copy, cut, paste, and right-click are turned off.</li>}
            </ul>
          </section>
        )}

        <section className="space-y-2" aria-label="Keyboard shortcuts">
          <h3 className="text-base font-semibold text-foreground flex items-center gap-2">
            <Keyboard className="w-4 h-4 text-primary" aria-hidden="true" />
            Keyboard shortcuts
          </h3>
          <dl className="divide-y divide-border">
            {SHORTCUTS.map((s) => (
              <div key={s.key} className="flex flex-row-reverse items-center justify-between gap-3 py-2.5 text-[14px]">
                <dt className="shrink-0">
                  <kbd className="inline-flex min-h-7 items-center rounded-md border border-border bg-secondary px-2 font-mono text-[13px] font-semibold text-foreground">
                    {s.key}
                  </kbd>
                </dt>
                <dd className="text-foreground">{s.action}</dd>
              </div>
            ))}
          </dl>
        </section>
      </SheetContent>
    </Sheet>
  );
}
