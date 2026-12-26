import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, CloudOff, Loader2, NotebookPen, Save, Trash2, X } from 'lucide-react';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { fetchExamScratchpad, saveExamScratchpad } from './deliveryApi';
import { scratchpadStorageKey } from './deliveryStore';

type SyncState = 'idle' | 'saving' | 'saved' | 'local';

export function ExamScratchpad({
  attemptId,
  open,
  onOpenChange,
}: {
  attemptId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const storageKey = scratchpadStorageKey(attemptId);
  const [content, setContent] = useState<string>(() => {
    try {
      return localStorage.getItem(storageKey) ?? '';
    } catch {
      return '';
    }
  });
  const [syncState, setSyncState] = useState<SyncState>('idle');
  const [loadedServer, setLoadedServer] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => {
    let active = true;
    fetchExamScratchpad(attemptId)
      .then((res) => {
        if (!active) return;
        setLoadedServer(true);
        setContent((local) => {
          // Prefer non-empty local copy if it hasn't been synced yet.
          if (local.trim().length > 0 && res.content.trim().length === 0) return local;
          try {
            localStorage.setItem(storageKey, res.content);
          } catch {
            /* storage blocked */
          }
          return res.content;
        });
        setSyncState('saved');
      })
      .catch(() => {
        if (!active) return;
        setLoadedServer(true);
        setSyncState('local');
      });
    return () => {
      active = false;
    };
  }, [attemptId, storageKey]);

  const persist = useCallback(
    async (next: string) => {
      try {
        localStorage.setItem(storageKey, next);
      } catch {
        /* storage blocked */
      }
      setSyncState('saving');
      try {
        await saveExamScratchpad(attemptId, next);
        setSyncState('saved');
      } catch {
        setSyncState('local');
      }
    },
    [attemptId, storageKey],
  );

  const onChange = (next: string) => {
    setContent(next);
    try {
      localStorage.setItem(storageKey, next);
    } catch {
      /* storage blocked */
    }
    clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      void persist(next);
    }, 900);
  };

  useEffect(() => () => clearTimeout(debounceRef.current), []);

  const saveNow = () => {
    clearTimeout(debounceRef.current);
    void persist(content);
  };

  const clearAll = () => {
    clearTimeout(debounceRef.current);
    setContent('');
    void persist('');
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="w-full max-w-md bg-card border-l border-border p-5 flex flex-col gap-4"
        aria-label="Rough work scratchpad"
      >
        <SheetHeader className="flex flex-row items-center justify-between space-y-0 border-b border-border pb-3">
          <SheetTitle className="flex items-center gap-2 text-base font-semibold text-foreground">
            <NotebookPen className="w-4 h-4 text-primary" aria-hidden="true" />
            Rough work
          </SheetTitle>
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            aria-label="Close scratchpad"
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-border text-foreground hover:bg-secondary"
          >
            <X className="w-4 h-4" />
          </button>
        </SheetHeader>

        <p className="text-[14px] text-muted-foreground leading-relaxed">
          Private notes for your own calculations. Rough work is saved with your attempt so it survives a refresh, and it is not graded.
        </p>

        <label htmlFor={`scratchpad-${attemptId}`} className="sr-only">
          Rough work notes
        </label>
        <textarea
          id={`scratchpad-${attemptId}`}
          value={content}
          onChange={(e) => onChange(e.target.value)}
          maxLength={50_000}
          placeholder="Write steps, formulas, or edge cases here..."
          className="flex-1 min-h-[280px] w-full rounded-xl border border-input bg-background p-3 text-[15px] leading-relaxed text-foreground focus:outline-none focus:ring-2 focus:ring-primary resize-none"
        />

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
          <span className="text-[13px] text-muted-foreground flex items-center gap-1.5" aria-live="polite">
            {!loadedServer || syncState === 'saving' ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" /> Saving notes
              </>
            ) : syncState === 'saved' ? (
              <>
                <CheckCircle2 className="w-3.5 h-3.5 text-success-text" aria-hidden="true" /> Saved to server
              </>
            ) : syncState === 'local' ? (
              <>
                <CloudOff className="w-3.5 h-3.5 text-reward-text" aria-hidden="true" /> Saved on this device
              </>
            ) : (
              <span>{content.length.toLocaleString()} / 50,000 chars</span>
            )}
          </span>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              className="min-h-11 rounded-full"
              onClick={clearAll}
              disabled={content.length === 0}
            >
              <Trash2 className="w-4 h-4 mr-1.5" aria-hidden="true" />
              Clear
            </Button>
            <Button
              type="button"
              className="min-h-11 rounded-full bg-ink text-ink-foreground hover:bg-ink/90"
              onClick={saveNow}
            >
              <Save className="w-4 h-4 mr-1.5" aria-hidden="true" />
              Save
            </Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
