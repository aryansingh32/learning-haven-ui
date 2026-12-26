import { useState } from 'react';
import { Calculator, Delete, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { evaluateExpression, type AngleMode, type CalculatorMode } from './mathExpr';

const BASIC_KEYS: Array<Array<{ label: string; insert: string; kind?: 'op' | 'action' | 'eq' }>> = [
  [
    { label: 'Clear', insert: '__CLEAR__', kind: 'action' },
    { label: '(', insert: '(' },
    { label: ')', insert: ')' },
    { label: '÷', insert: '/', kind: 'op' },
  ],
  [
    { label: '7', insert: '7' },
    { label: '8', insert: '8' },
    { label: '9', insert: '9' },
    { label: '×', insert: '*', kind: 'op' },
  ],
  [
    { label: '4', insert: '4' },
    { label: '5', insert: '5' },
    { label: '6', insert: '6' },
    { label: '−', insert: '-', kind: 'op' },
  ],
  [
    { label: '1', insert: '1' },
    { label: '2', insert: '2' },
    { label: '3', insert: '3' },
    { label: '+', insert: '+', kind: 'op' },
  ],
  [
    { label: '0', insert: '0' },
    { label: '.', insert: '.' },
    { label: '%', insert: '%' },
    { label: '=', insert: '__EQ__', kind: 'eq' },
  ],
];

const SCI_ROW: Array<{ label: string; insert: string }> = [
  { label: 'sin', insert: 'sin(' },
  { label: 'cos', insert: 'cos(' },
  { label: 'tan', insert: 'tan(' },
  { label: '√', insert: 'sqrt(' },
  { label: 'log', insert: 'log(' },
  { label: 'ln', insert: 'ln(' },
  { label: 'xʸ', insert: '^' },
  { label: 'π', insert: 'pi' },
  { label: 'e', insert: 'e' },
  { label: 'n!', insert: '!' },
  { label: 'exp', insert: 'exp(' },
  { label: 'abs', insert: 'abs(' },
];

export function ExamCalculator({
  open,
  onOpenChange,
  mode,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Strictly provided by assignment policy; caller must not render when mode is 'none'. */
  mode: CalculatorMode;
}) {
  const [expression, setExpression] = useState('');
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [angleMode, setAngleMode] = useState<AngleMode>('deg');
  const [history, setHistory] = useState<Array<{ expr: string; out: string }>>([]);

  const runEval = () => {
    const res = evaluateExpression(expression, { mode, angleMode });
    if (res.ok) {
      setResult(res.formatted);
      setError(null);
      setHistory((prev) => [{ expr: expression.trim(), out: res.formatted }, ...prev.slice(0, 4)]);
    } else {
      setResult(null);
      setError(res.error);
    }
  };

  const pressKey = (insert: string) => {
    if (insert === '__CLEAR__') {
      setExpression('');
      setResult(null);
      setError(null);
      return;
    }
    if (insert === '__EQ__') {
      runEval();
      return;
    }
    setError(null);
    setExpression((prev) => `${prev}${insert}`);
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="w-full max-w-sm bg-card border-l border-border p-5 flex flex-col gap-4 overflow-y-auto"
        aria-label={mode === 'scientific' ? 'Scientific calculator' : 'Basic calculator'}
      >
        <SheetHeader className="flex flex-row items-center justify-between space-y-0 border-b border-border pb-3">
          <SheetTitle className="flex items-center gap-2 text-base font-semibold text-foreground">
            <Calculator className="w-4 h-4 text-primary" aria-hidden="true" />
            {mode === 'scientific' ? 'Scientific calculator' : 'Basic calculator'}
          </SheetTitle>
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            aria-label="Close calculator"
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-border text-foreground hover:bg-secondary"
          >
            <X className="w-4 h-4" />
          </button>
        </SheetHeader>

        {mode === 'scientific' && (
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] font-semibold text-muted-foreground">Angle unit</span>
            <div className="inline-flex rounded-lg border border-border bg-background p-0.5" role="group" aria-label="Angle unit">
              {(['deg', 'rad'] as const).map((unit) => (
                <button
                  key={unit}
                  type="button"
                  onClick={() => setAngleMode(unit)}
                  aria-pressed={angleMode === unit}
                  className={cn(
                    'min-h-11 px-4 rounded-md text-[13px] font-semibold transition-colors',
                    angleMode === unit
                      ? 'bg-ink text-ink-foreground'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  {unit === 'deg' ? 'Degrees' : 'Radians'}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="rounded-xl border border-input bg-background p-3 space-y-2">
          <div className="flex items-center gap-2">
            <input
              type="text"
              aria-label="Calculator expression"
              value={expression}
              onChange={(e) => {
                setExpression(e.target.value);
                setError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  runEval();
                }
              }}
              placeholder={mode === 'scientific' ? 'e.g. sin(30) + sqrt(16)' : 'e.g. (12 + 8) * 3'}
              className="w-full min-h-11 bg-transparent font-mono text-base text-foreground focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setExpression((prev) => prev.slice(0, -1))}
              aria-label="Delete last character"
              className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg border border-border text-foreground hover:bg-secondary"
            >
              <Delete className="w-4 h-4" />
            </button>
          </div>
          <div className="min-h-8 border-t border-border pt-2 text-right font-mono tabular-nums" aria-live="polite">
            {error ? (
              <span className="font-sans text-[13px] font-semibold text-error">{error}</span>
            ) : result !== null ? (
              <span className="text-xl font-bold text-foreground">{result}</span>
            ) : (
              <span className="font-sans text-[13px] text-muted-foreground">Ready</span>
            )}
          </div>
        </div>

        {mode === 'scientific' && (
          <div className="grid grid-cols-4 gap-2" aria-label="Scientific functions">
            {SCI_ROW.map((key) => (
              <button
                key={key.label}
                type="button"
                onClick={() => pressKey(key.insert)}
                className="min-h-11 rounded-lg border border-border bg-secondary text-[14px] font-semibold text-foreground hover:bg-accent"
              >
                {key.label}
              </button>
            ))}
          </div>
        )}

        <div className="space-y-2" aria-label="Keypad">
          {BASIC_KEYS.map((row, rIdx) => (
            <div key={rIdx} className="grid grid-cols-4 gap-2">
              {row.map((key) => (
                <button
                  key={key.label}
                  type="button"
                  onClick={() => pressKey(key.insert)}
                  className={cn(
                    'min-h-11 rounded-lg border text-[14px] font-semibold tabular-nums transition-colors',
                    key.kind === 'eq' && 'bg-ink text-ink-foreground border-ink hover:bg-ink/90',
                    key.kind === 'op' && 'bg-primary/10 text-primary border-border hover:bg-primary/20',
                    key.kind === 'action' && 'bg-background text-foreground border-border hover:bg-secondary',
                    !key.kind && 'bg-card text-foreground border-border hover:bg-secondary',
                  )}
                >
                  {key.label}
                </button>
              ))}
            </div>
          ))}
        </div>

        {history.length > 0 && (
          <div className="border-t border-border pt-3 space-y-2">
            <p className="text-[13px] font-semibold text-muted-foreground">Recent calculations</p>
            <ul className="divide-y divide-border">
              {history.map((item, idx) => (
                <li key={`${item.expr}-${idx}`}>
                  <button
                    type="button"
                    onClick={() => {
                      setExpression(item.out);
                      setResult(item.out);
                      setError(null);
                    }}
                    className="w-full min-h-11 py-1.5 flex items-center justify-between gap-2 text-left hover:bg-secondary/60 px-2 rounded-md"
                  >
                    <span className="font-mono text-[13px] text-muted-foreground truncate">{item.expr}</span>
                    <span className="font-mono text-[14px] font-semibold text-foreground tabular-nums shrink-0">{item.out}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
