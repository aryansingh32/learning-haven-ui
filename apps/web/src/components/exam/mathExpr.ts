// Safe recursive-descent arithmetic & scientific expression parser.
// Zero eval(), zero new Function(), zero dynamic code generation.

export type CalculatorMode = 'basic' | 'scientific';
export type AngleMode = 'deg' | 'rad';

export interface CalcResult {
  ok: true;
  value: number;
  formatted: string;
}
export interface CalcError {
  ok: false;
  error: string;
}

const MAX_EXPR_LENGTH = 200;
const MAX_DEPTH = 48;
const MAX_FACTORIAL = 170;

type Token =
  | { type: 'num'; value: number }
  | { type: 'op'; value: '+' | '-' | '*' | '/' | '^' | '%' | '!' }
  | { type: 'paren'; value: '(' | ')' }
  | { type: 'ident'; value: string };

const FUNCTIONS = new Set(['sqrt', 'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'log', 'ln', 'exp', 'abs']);
const CONSTANTS: Record<string, number> = { pi: Math.PI, e: Math.E };

function tokenize(input: string, mode: CalculatorMode): Token[] | string {
  const normalized = input
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/−/g, '-')
    .replace(/π/g, 'pi')
    .replace(/√/g, 'sqrt');

  if (normalized.length > MAX_EXPR_LENGTH) return 'Expression is too long.';
  const tokens: Token[] = [];
  let i = 0;

  while (i < normalized.length) {
    const ch = normalized[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if ((ch >= '0' && ch <= '9') || ch === '.') {
      let start = i;
      let dots = 0;
      while (i < normalized.length && ((normalized[i] >= '0' && normalized[i] <= '9') || normalized[i] === '.')) {
        if (normalized[i] === '.') dots++;
        i++;
      }
      if (dots > 1) return 'Invalid number format.';
      const raw = normalized.slice(start, i);
      if (raw === '.') return 'Invalid number format.';
      const value = Number(raw);
      if (!Number.isFinite(value)) return 'Number out of range.';
      tokens.push({ type: 'num', value });
      continue;
    }
    if (ch === '+' || ch === '-' || ch === '*' || ch === '/' || ch === '%') {
      tokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }
    if (ch === '^' || ch === '!') {
      if (mode !== 'scientific') return 'That operator requires the scientific calculator.';
      tokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }
    if (ch === '(' || ch === ')') {
      tokens.push({ type: 'paren', value: ch });
      i++;
      continue;
    }
    if ((ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z')) {
      if (mode !== 'scientific') return 'Functions are only available in scientific mode.';
      const start = i;
      while (i < normalized.length && /[a-zA-Z]/.test(normalized[i])) i++;
      const name = normalized.slice(start, i).toLowerCase();
      if (!FUNCTIONS.has(name) && !(name in CONSTANTS)) {
        return `Unknown symbol "${name}".`;
      }
      tokens.push({ type: 'ident', value: name });
      continue;
    }
    return `Unexpected character "${ch}".`;
  }
  return tokens;
}

function factorial(n: number): number {
  if (!Number.isInteger(n) || n < 0 || n > MAX_FACTORIAL) {
    throw new Error(`Factorial requires an integer from 0 to ${MAX_FACTORIAL}.`);
  }
  let res = 1;
  for (let i = 2; i <= n; i++) res *= i;
  return res;
}

function formatNumber(n: number): string {
  if (Object.is(n, -0)) return '0';
  if (Math.abs(n) < 1e-12) return '0';
  const rounded = Number(n.toPrecision(12));
  if (Math.abs(rounded) >= 1e12 || (Math.abs(rounded) > 0 && Math.abs(rounded) < 1e-7)) {
    return rounded.toExponential(6).replace(/\.?0+e/, 'e');
  }
  return String(rounded);
}

/**
 * Safely evaluates a mathematical expression using a bounded recursive-descent grammar:
 *   expr    := addSub
 *   addSub  := mulDiv ( ('+' | '-') mulDiv )*
 *   mulDiv  := unary  ( ('*' | '/' | '%') unary )*
 *   unary   := ('+' | '-') unary | power
 *   power   := postfix ('^' unary)?
 *   postfix := primary '!'*
 *   primary := number | const | func '(' expr ')' | '(' expr ')'
 */
export function evaluateExpression(
  input: string,
  options: { mode?: CalculatorMode; angleMode?: AngleMode } = {},
): CalcResult | CalcError {
  const mode = options.mode ?? 'scientific';
  const angleMode = options.angleMode ?? 'deg';
  const trimmed = input.trim();
  if (!trimmed) return { ok: false, error: 'Enter an expression first.' };

  const lexed = tokenize(trimmed, mode);
  if (typeof lexed === 'string') return { ok: false, error: lexed };
  if (lexed.length === 0) return { ok: false, error: 'Enter an expression first.' };

  let pos = 0;
  let depth = 0;

  const peek = (): Token | undefined => lexed[pos];
  const consume = (): Token => lexed[pos++];

  const toRad = (x: number) => (angleMode === 'deg' ? (x * Math.PI) / 180 : x);
  const fromRad = (x: number) => (angleMode === 'deg' ? (x * 180) / Math.PI : x);

  function enter() {
    depth++;
    if (depth > MAX_DEPTH) throw new Error('Expression nesting is too deep.');
  }
  function leave() {
    depth--;
  }

  function parseExpr(): number {
    enter();
    try {
      let left = parseMulDiv();
      while (peek()?.type === 'op' && (peek() as { type: 'op'; value: string }).value.match(/^[+-]$/)) {
        const op = (consume() as { type: 'op'; value: '+' | '-' }).value;
        const right = parseMulDiv();
        left = op === '+' ? left + right : left - right;
      }
      return left;
    } finally {
      leave();
    }
  }

  function parseMulDiv(): number {
    let left = parseUnary();
    while (true) {
      const tok = peek();
      if (!tok || tok.type !== 'op' || (tok.value !== '*' && tok.value !== '/' && tok.value !== '%')) break;
      consume();
      const right = parseUnary();
      if (tok.value === '*') left *= right;
      else if (tok.value === '/') {
        if (right === 0) throw new Error('Cannot divide by zero.');
        left /= right;
      } else {
        if (right === 0) throw new Error('Cannot divide by zero.');
        left %= right;
      }
    }
    return left;
  }

  function parseUnary(): number {
    const tok = peek();
    if (tok?.type === 'op' && (tok.value === '+' || tok.value === '-')) {
      consume();
      const val = parseUnary();
      return tok.value === '-' ? -val : val;
    }
    return parsePower();
  }

  function parsePower(): number {
    const base = parsePostfix();
    const tok = peek();
    if (tok?.type === 'op' && tok.value === '^') {
      consume();
      const exp = parseUnary();
      if (Math.abs(exp) > 1000) throw new Error('Exponent out of range.');
      const res = Math.pow(base, exp);
      if (!Number.isFinite(res)) throw new Error('Result is undefined or out of range.');
      return res;
    }
    return base;
  }

  function parsePostfix(): number {
    let value = parsePrimary();
    while (peek()?.type === 'op' && (peek() as { type: 'op'; value: string }).value === '!') {
      consume();
      value = factorial(value);
    }
    return value;
  }

  function applyFn(name: string, arg: number): number {
    switch (name) {
      case 'sqrt':
        if (arg < 0) throw new Error('Square root of a negative number is not real.');
        return Math.sqrt(arg);
      case 'sin':
        return Math.sin(toRad(arg));
      case 'cos':
        return Math.cos(toRad(arg));
      case 'tan': {
        if (angleMode === 'deg' && Math.abs(((arg % 180) + 180) % 180 - 90) < 1e-12) {
          throw new Error('Tangent is undefined at 90 degrees.');
        }
        return Math.tan(toRad(arg));
      }
      case 'asin':
        if (arg < -1 || arg > 1) throw new Error('asin expects a value between -1 and 1.');
        return fromRad(Math.asin(arg));
      case 'acos':
        if (arg < -1 || arg > 1) throw new Error('acos expects a value between -1 and 1.');
        return fromRad(Math.acos(arg));
      case 'atan':
        return fromRad(Math.atan(arg));
      case 'log':
        if (arg <= 0) throw new Error('log expects a positive number.');
        return Math.log10(arg);
      case 'ln':
        if (arg <= 0) throw new Error('ln expects a positive number.');
        return Math.log(arg);
      case 'exp':
        if (arg > 709) throw new Error('Exponent out of range.');
        return Math.exp(arg);
      case 'abs':
        return Math.abs(arg);
      default:
        throw new Error(`Unknown function "${name}".`);
    }
  }

  function parsePrimary(): number {
    const tok = peek();
    if (!tok) throw new Error('Incomplete expression.');

    if (tok.type === 'num') {
      consume();
      return tok.value;
    }

    if (tok.type === 'ident') {
      consume();
      if (tok.value in CONSTANTS) return CONSTANTS[tok.value];
      const open = peek();
      if (!open || open.type !== 'paren' || open.value !== '(') {
        throw new Error(`Expected "(" after ${tok.value}.`);
      }
      consume();
      const arg = parseExpr();
      const close = peek();
      if (!close || close.type !== 'paren' || close.value !== ')') {
        throw new Error('Missing closing parenthesis.');
      }
      consume();
      return applyFn(tok.value, arg);
    }

    if (tok.type === 'paren' && tok.value === '(') {
      consume();
      const val = parseExpr();
      const close = peek();
      if (!close || close.type !== 'paren' || close.value !== ')') {
        throw new Error('Missing closing parenthesis.');
      }
      consume();
      return val;
    }

    throw new Error('Unexpected token in expression.');
  }

  try {
    const result = parseExpr();
    if (pos !== lexed.length) {
      return { ok: false, error: 'Check operators and parentheses.' };
    }
    if (!Number.isFinite(result)) {
      return { ok: false, error: 'Result is undefined or out of range.' };
    }
    return { ok: true, value: result, formatted: formatNumber(result) };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Invalid expression.' };
  }
}
