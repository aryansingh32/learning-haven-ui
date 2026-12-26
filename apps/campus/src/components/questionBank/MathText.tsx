import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

const SYMBOLS: Record<string, string> = {
  alpha: 'α',
  beta: 'β',
  gamma: 'γ',
  delta: 'δ',
  epsilon: 'ε',
  theta: 'θ',
  lambda: 'λ',
  mu: 'μ',
  pi: 'π',
  sigma: 'σ',
  phi: 'φ',
  omega: 'ω',
  Delta: 'Δ',
  Sigma: 'Σ',
  Omega: 'Ω',
  infty: '∞',
  pm: '±',
  mp: '∓',
  times: '×',
  cdot: '·',
  div: '÷',
  le: '≤',
  leq: '≤',
  ge: '≥',
  geq: '≥',
  ne: '≠',
  neq: '≠',
  approx: '≈',
  equiv: '≡',
  rightarrow: '→',
  to: '→',
  leftarrow: '←',
  Rightarrow: '⇒',
  Leftrightarrow: '⇔',
  in: '∈',
  notin: '∉',
  subset: '⊂',
  subseteq: '⊆',
  cup: '∪',
  cap: '∩',
  forall: '∀',
  exists: '∃',
  sum: '∑',
  prod: '∏',
  int: '∫',
  partial: '∂',
  nabla: '∇',
  deg: '°',
  log: 'log',
  ln: 'ln',
  sin: 'sin',
  cos: 'cos',
  tan: 'tan',
  lim: 'lim',
};

/**
 * Pure-React math formatting helper (zero dangerouslySetInnerHTML, zero external CDN).
 * Renders LaTeX delimiters ($...$, $$...$$, \(...\), \[...\]) into readable math typography.
 */
function formatTexExpr(expr: string): string {
  return expr
    .replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, '($1)/($2)')
    .replace(/\\sqrt\{([^{}]+)\}/g, '√($1)')
    .replace(/\\([a-zA-Z]+)/g, (_, cmd: string) => SYMBOLS[cmd] ?? cmd)
    .replace(/\\([{}_$%])/g, '$1')
    .replace(/[{}]/g, '')
    .trim();
}

function renderSuperscriptsAndSubscripts(expr: string, keyPrefix: string): ReactNode[] {
  const tokens = expr.split(/(\^[A-Za-z0-9+-]+|_[A-Za-z0-9+-]+)/g);
  return tokens.map((tok, i) => {
    if (tok.startsWith('^') && tok.length > 1) {
      return <sup key={`${keyPrefix}-sup-${i}`}>{tok.slice(1)}</sup>;
    }
    if (tok.startsWith('_') && tok.length > 1) {
      return <sub key={`${keyPrefix}-sub-${i}`}>{tok.slice(1)}</sub>;
    }
    return <span key={`${keyPrefix}-t-${i}`}>{tok}</span>;
  });
}

const MATH_TOKEN_RE = /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$(?!\s)[^$\n]+?(?<!\s)\$)/g;

export function hasLatexMarkers(text: string | null | undefined): boolean {
  if (!text) return false;
  MATH_TOKEN_RE.lastIndex = 0;
  return MATH_TOKEN_RE.test(text);
}

export function MathText({ text, className }: { text: string | null | undefined; className?: string }) {
  if (!text) return null;
  MATH_TOKEN_RE.lastIndex = 0;
  const parts = text.split(MATH_TOKEN_RE);

  return (
    <span className={cn('whitespace-pre-wrap break-words', className)}>
      {parts.map((part, idx) => {
        const isDisplay =
          (part.startsWith('$$') && part.endsWith('$$')) || (part.startsWith('\\[') && part.endsWith('\\]'));
        const isInline =
          (part.startsWith('$') && part.endsWith('$') && part.length > 2) ||
          (part.startsWith('\\(') && part.endsWith('\\)'));

        if (isDisplay) {
          const inner = formatTexExpr(part.slice(2, -2));
          return (
            <span
              key={idx}
              role="math"
              aria-label={inner}
              className="my-1.5 block overflow-x-auto rounded-md border bg-secondary/60 px-3 py-1.5 font-mono text-sm text-foreground"
            >
              {renderSuperscriptsAndSubscripts(inner, `d-${idx}`)}
            </span>
          );
        }
        if (isInline) {
          const inner = formatTexExpr(part.startsWith('\\(') ? part.slice(2, -2) : part.slice(1, -1));
          return (
            <span
              key={idx}
              role="math"
              aria-label={inner}
              className="mx-0.5 inline-block rounded bg-secondary/70 px-1 py-0.5 font-mono text-[0.9em] text-foreground"
            >
              {renderSuperscriptsAndSubscripts(inner, `i-${idx}`)}
            </span>
          );
        }
        return <span key={idx}>{part}</span>;
      })}
    </span>
  );
}
