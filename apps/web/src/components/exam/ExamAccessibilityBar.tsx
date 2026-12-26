import { Contrast, Type, Wifi } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { ExamAccessibilityPrefs, ExamFontScale } from './deliveryStore';

const SCALES: ExamFontScale[] = [100, 115, 130];

export function ExamAccessibilityBar({
  prefs,
  onChange,
}: {
  prefs: ExamAccessibilityPrefs;
  onChange: (next: ExamAccessibilityPrefs) => void;
}) {
  return (
    <div
      className="flex flex-wrap items-center gap-3 border-b border-border bg-card px-4 sm:px-6 py-2"
      role="region"
      aria-label="Reading and connection settings"
    >
      <div className="flex items-center gap-2">
        <Type className="w-4 h-4 text-muted-foreground shrink-0" aria-hidden="true" />
        <span className="text-[13px] font-semibold text-muted-foreground">Text size</span>
        <div className="inline-flex rounded-lg border border-border bg-background p-0.5" role="group" aria-label="Text size">
          {SCALES.map((scale) => {
            const active = prefs.fontScale === scale;
            return (
              <button
                key={scale}
                type="button"
                aria-pressed={active}
                onClick={() => onChange({ ...prefs, fontScale: scale })}
                className={cn(
                  'min-h-11 px-3 rounded-md text-[13px] font-semibold tabular-nums transition-colors',
                  active
                    ? 'bg-ink text-ink-foreground'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {scale}%
              </button>
            );
          })}
        </div>
      </div>

      <button
        type="button"
        aria-pressed={prefs.highContrast}
        onClick={() => onChange({ ...prefs, highContrast: !prefs.highContrast })}
        className={cn(
          'inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-[13px] font-semibold transition-colors',
          prefs.highContrast
            ? 'border-ink bg-ink text-ink-foreground'
            : 'border-border bg-background text-foreground hover:bg-secondary',
        )}
      >
        <Contrast className="w-4 h-4" aria-hidden="true" />
        High contrast
      </button>

      <button
        type="button"
        aria-pressed={prefs.lowBandwidth}
        onClick={() => onChange({ ...prefs, lowBandwidth: !prefs.lowBandwidth })}
        className={cn(
          'inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-[13px] font-semibold transition-colors',
          prefs.lowBandwidth
            ? 'border-primary bg-primary text-primary-foreground'
            : 'border-border bg-background text-foreground hover:bg-secondary',
        )}
      >
        <Wifi className="w-4 h-4" aria-hidden="true" />
        Low bandwidth
      </button>
    </div>
  );
}
