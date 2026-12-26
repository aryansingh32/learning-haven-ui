// Safe pure-React math text renderer.
// No CDN scripts, no dangerouslySetInnerHTML, no raw HTML injection.
// Handles balanced $$...$$ display equations and $...$ inline math expressions
// while leaving currency values like "$50 and $100" untouched.

import { Fragment, type ReactNode } from 'react';

const LATEX_SYMBOLS: Record<string, string> = {
  alpha: 'α',
  beta: 'β',
  gamma: 'γ',
  delta: 'δ',
  Delta: 'Δ',
  epsilon: 'ε',
  theta: 'θ',
  lambda: 'λ',
  mu: 'μ',
  pi: 'π',
  sigma: 'σ',
  Sigma: 'Σ',
  phi: 'φ',
  omega: 'ω',
  Omega: 'Ω',
  infty: '∞',
  times: '×',
  cdot: '·',
  div: '÷',
  pm: '±',
  leq: '≤',
  le: '≤',
  geq: '≥',
  ge: '≥',
  neq: '≠',
  ne: '≠',
  approx: '≈',
  equiv: '≡',
  to: '→',
  rightarrow: '→',
  leftarrow: '←',
  Rightarrow: '⇒',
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
};

function readBraced(src: string, start: number): { content: string; nextIndex: number } | null {
  if (src[start] !== '{') return null;
  let depth = 0;
  for (let i = start; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') {
      depth--;
      if (depth === 0) {
        return { content: src.slice(start + 1, i), nextIndex: i + 1 };
      }
    }
  }
  return null;
}

const MAX_LATEX_DEPTH = 12;

function renderLatexNodes(expr: string, keyPrefix: string, depth = 0): ReactNode[] {
  if (depth >= MAX_LATEX_DEPTH) {
    return [<Fragment key={`${keyPrefix}-cap`}>{expr}</Fragment>];
  }
  const nodes: ReactNode[] = [];
  let i = 0;
  let buf = '';
  let k = 0;

  const flush = () => {
    if (buf) {
      nodes.push(<Fragment key={`${keyPrefix}-t${k++}`}>{buf}</Fragment>);
      buf = '';
    }
  };

  while (i < expr.length) {
    const ch = expr[i];

    if (ch === '\\') {
      let j = i + 1;
      while (j < expr.length && /[a-zA-Z]/.test(expr[j])) j++;
      const cmd = expr.slice(i + 1, j);
      if (cmd === 'frac') {
        const num = readBraced(expr, j);
        const den = num ? readBraced(expr, num.nextIndex) : null;
        if (num && den) {
          flush();
          nodes.push(
            <span
              key={`${keyPrefix}-f${k++}`}
              className="inline-flex flex-col items-center align-middle mx-0.5 leading-tight"
            >
              <span className="border-b border-current px-1 text-[0.88em]">
                {renderLatexNodes(num.content, `${keyPrefix}-fn${k}`, depth + 1)}
              </span>
              <span className="px-1 text-[0.88em]">
                {renderLatexNodes(den.content, `${keyPrefix}-fd${k}`, depth + 1)}
              </span>
            </span>,
          );
          i = den.nextIndex;
          continue;
        }
      }
      if (cmd === 'sqrt') {
        const inner = readBraced(expr, j);
        if (inner) {
          flush();
          nodes.push(
            <span key={`${keyPrefix}-sq${k++}`} className="inline-flex items-baseline">
              <span aria-hidden="true">√</span>
              <span className="border-t border-current px-0.5">
                {renderLatexNodes(inner.content, `${keyPrefix}-sqi${k}`, depth + 1)}
              </span>
            </span>,
          );
          i = inner.nextIndex;
          continue;
        }
      }
      if (cmd && cmd in LATEX_SYMBOLS) {
        buf += LATEX_SYMBOLS[cmd];
        i = j;
        continue;
      }
      if (cmd === '' && j < expr.length) {
        buf += expr[j];
        i = j + 1;
        continue;
      }
      buf += cmd ? `\\${cmd}` : '\\';
      i = j;
      continue;
    }

    if (ch === '^' || ch === '_') {
      const braced = readBraced(expr, i + 1);
      const val = braced ? braced.content : expr[i + 1] ?? '';
      if (val) {
        flush();
        const children = renderLatexNodes(val, `${keyPrefix}-s${k}`, depth + 1);
        nodes.push(
          ch === '^' ? (
            <sup key={`${keyPrefix}-sup${k++}`} className="text-[0.8em] leading-none">
              {children}
            </sup>
          ) : (
            <sub key={`${keyPrefix}-sub${k++}`} className="text-[0.8em] leading-none">
              {children}
            </sub>
          ),
        );
        i = braced ? braced.nextIndex : i + 2;
        continue;
      }
    }

    buf += ch;
    i++;
  }

  flush();
  return nodes;
}

const MATH_TOKEN_RE = /(\$\$[^$]+\$\$|\$[^$\s\n](?:[^$\n]{0,200}[^$\s\n])?\$)/g;

export function ExamMathText({
  text,
  className,
}: {
  text: string;
  className?: string;
}) {
  if (!text.includes('$')) {
    return <span className={className}>{text}</span>;
  }

  const parts: ReactNode[] = [];
  let lastIndex = 0;
  let idx = 0;

  for (const match of text.matchAll(MATH_TOKEN_RE)) {
    const start = match.index ?? 0;
    const token = match[0];
    if (start > lastIndex) {
      parts.push(<Fragment key={`p-${idx++}`}>{text.slice(lastIndex, start)}</Fragment>);
    }
    const isDisplay = token.startsWith('$$') && token.endsWith('$$');
    const expr = isDisplay ? token.slice(2, -2).trim() : token.slice(1, -1).trim();
    if (isDisplay) {
      parts.push(
        <span
          key={`d-${idx++}`}
          role="math"
          aria-label={expr}
          className="my-2 block overflow-x-auto rounded-lg border border-border bg-secondary/40 px-3 py-2 font-mono text-[0.95em] text-foreground"
        >
          {renderLatexNodes(expr, `dm-${idx}`)}
        </span>,
      );
    } else {
      parts.push(
        <span
          key={`i-${idx++}`}
          role="math"
          aria-label={expr}
          className="font-mono text-[0.95em] px-0.5 text-foreground"
        >
          {renderLatexNodes(expr, `im-${idx}`)}
        </span>,
      );
    }
    lastIndex = start + token.length;
  }

  if (lastIndex < text.length) {
    parts.push(<Fragment key={`p-${idx++}`}>{text.slice(lastIndex)}</Fragment>);
  }

  return <span className={className}>{parts}</span>;
}
