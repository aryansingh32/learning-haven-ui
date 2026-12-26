// Pure recursive-descent arithmetic & spreadsheet formula evaluator.
// ZERO eval(), ZERO new Function(), bounded length, token count, and recursion depth.

export interface SafeEvalResult {
  ok: boolean;
  value?: number;
  error?: string;
}

export interface SpreadsheetEvalResult {
  ok: boolean;
  value?: number | string | boolean;
  error?: string;
}

const MAX_EXPR_LENGTH = 400;
const MAX_TOKENS = 200;
const MAX_DEPTH = 32;
const MAX_POW_EXPONENT = 1000;

type Token =
  | { type: 'number'; value: number }
  | { type: 'ident'; value: string }
  | { type: 'string'; value: string }
  | { type: 'op'; value: string }
  | { type: 'lparen' }
  | { type: 'rparen' }
  | { type: 'comma' }
  | { type: 'colon' };

function gcd(a: number, b: number): number {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y !== 0) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x;
}

function lcm(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return Math.abs(Math.round(a) / gcd(a, b)) * Math.abs(Math.round(b));
}

function tokenize(input: string, allowStringsAndRanges = false): { tokens?: Token[]; error?: string } {
  if (input.length > MAX_EXPR_LENGTH) {
    return { error: `Expression exceeds maximum length (${MAX_EXPR_LENGTH}).` };
  }
  const tokens: Token[] = [];
  let i = 0;
  while (i < input.length) {
    const ch = input[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (tokens.length >= MAX_TOKENS) {
      return { error: `Expression exceeds maximum token limit (${MAX_TOKENS}).` };
    }
    if (ch === '(') {
      tokens.push({ type: 'lparen' });
      i++;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'rparen' });
      i++;
      continue;
    }
    if (ch === ',') {
      tokens.push({ type: 'comma' });
      i++;
      continue;
    }
    if (ch === ':' && allowStringsAndRanges) {
      tokens.push({ type: 'colon' });
      i++;
      continue;
    }
    if (ch === '"' && allowStringsAndRanges) {
      let j = i + 1;
      let s = '';
      while (j < input.length && input[j] !== '"') {
        s += input[j++];
        if (s.length > 100) return { error: 'String literal too long.' };
      }
      if (j >= input.length) return { error: 'Unterminated string literal.' };
      tokens.push({ type: 'string', value: s });
      i = j + 1;
      continue;
    }
    // Two-character comparison operators for spreadsheet IF / parametric constraints
    const two = input.slice(i, i + 2);
    if (['<=', '>=', '<>', '!=', '=='].includes(two)) {
      tokens.push({ type: 'op', value: two });
      i += 2;
      continue;
    }
    if ('+-*/%^=<>!'.includes(ch)) {
      tokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }
    if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(input[i + 1] ?? ''))) {
      let j = i;
      let seenDot = false;
      while (j < input.length && (/[0-9]/.test(input[j]) || (input[j] === '.' && !seenDot))) {
        if (input[j] === '.') seenDot = true;
        j++;
      }
      if (j < input.length && (input[j] === 'e' || input[j] === 'E')) {
        const expStart = j + 1;
        let k = expStart;
        if (input[k] === '+' || input[k] === '-') k++;
        if (/[0-9]/.test(input[k] ?? '')) {
          while (k < input.length && /[0-9]/.test(input[k])) k++;
          j = k;
        }
      }
      const num = Number(input.slice(i, j));
      if (!Number.isFinite(num)) return { error: `Invalid number "${input.slice(i, j)}".` };
      tokens.push({ type: 'number', value: num });
      i = j;
      continue;
    }
    if (/[a-zA-Z_$]/.test(ch)) {
      let j = i + 1;
      while (j < input.length && /[a-zA-Z0-9_$]/.test(input[j])) j++;
      tokens.push({ type: 'ident', value: input.slice(i, j) });
      i = j;
      continue;
    }
    return { error: `Unexpected character "${ch}".` };
  }
  return { tokens };
}

const MATH_CONSTANTS: Record<string, number> = {
  pi: Math.PI,
  e: Math.E,
};

function callMathFn(name: string, args: number[]): number {
  const fn = name.toLowerCase();
  const requireArity = (min: number, max = min) => {
    if (args.length < min || args.length > max) {
      throw new Error(`Function ${name} expects ${min === max ? min : `${min}-${max}`} argument(s).`);
    }
  };
  switch (fn) {
    case 'abs':
      requireArity(1);
      return Math.abs(args[0]);
    case 'sqrt':
      requireArity(1);
      if (args[0] < 0) throw new Error('Square root of negative number.');
      return Math.sqrt(args[0]);
    case 'floor':
      requireArity(1);
      return Math.floor(args[0]);
    case 'ceil':
      requireArity(1);
      return Math.ceil(args[0]);
    case 'round':
      requireArity(1, 2);
      if (args.length === 1) return Math.round(args[0]);
      const p = Math.min(10, Math.max(0, Math.trunc(args[1])));
      const factor = 10 ** p;
      return Math.round(args[0] * factor) / factor;
    case 'min':
      if (args.length < 1) throw new Error('min requires at least 1 argument.');
      return Math.min(...args);
    case 'max':
      if (args.length < 1) throw new Error('max requires at least 1 argument.');
      return Math.max(...args);
    case 'pow':
      requireArity(2);
      if (Math.abs(args[1]) > MAX_POW_EXPONENT) throw new Error('Exponent exceeds safe limit.');
      return Math.pow(args[0], args[1]);
    case 'gcd':
      requireArity(2);
      return gcd(args[0], args[1]);
    case 'lcm':
      requireArity(2);
      return lcm(args[0], args[1]);
    case 'sin':
      requireArity(1);
      return Math.sin(args[0]);
    case 'cos':
      requireArity(1);
      return Math.cos(args[0]);
    case 'tan':
      requireArity(1);
      return Math.tan(args[0]);
    case 'log10':
      requireArity(1);
      if (args[0] <= 0) throw new Error('log10 domain error.');
      return Math.log10(args[0]);
    case 'ln':
    case 'log':
      requireArity(1);
      if (args[0] <= 0) throw new Error('ln domain error.');
      return Math.log(args[0]);
    default:
      throw new Error(`Unsupported function "${name}".`);
  }
}

/** Evaluates a safe numeric arithmetic expression with optional variables. */
export function evaluateSafeMath(expr: string, vars: Record<string, number> = {}): SafeEvalResult {
  const trimmed = expr.trim();
  if (!trimmed) return { ok: false, error: 'Expression is empty.' };
  const lex = tokenize(trimmed, false);
  if (lex.error || !lex.tokens) return { ok: false, error: lex.error ?? 'Tokenize error.' };
  const tokens = lex.tokens;
  let pos = 0;

  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  function parseAdd(depth: number): number {
    if (depth > MAX_DEPTH) throw new Error('Expression nesting too deep.');
    let left = parseMul(depth + 1);
    while (peek()?.type === 'op' && (peek() as { value: string }).value.match(/^[+-]$/)) {
      const op = (consume() as { value: string }).value;
      const right = parseMul(depth + 1);
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }

  function parseMul(depth: number): number {
    if (depth > MAX_DEPTH) throw new Error('Expression nesting too deep.');
    let left = parseUnary(depth + 1);
    while (peek()?.type === 'op' && ['*', '/', '%'].includes((peek() as { value: string }).value)) {
      const op = (consume() as { value: string }).value;
      const right = parseUnary(depth + 1);
      if ((op === '/' || op === '%') && right === 0) throw new Error('Division by zero.');
      left = op === '*' ? left * right : op === '/' ? left / right : left % right;
    }
    return left;
  }

  function parseUnary(depth: number): number {
    if (depth > MAX_DEPTH) throw new Error('Expression nesting too deep.');
    const t = peek();
    if (t?.type === 'op' && (t.value === '+' || t.value === '-')) {
      consume();
      const val = parseUnary(depth + 1);
      return t.value === '-' ? -val : val;
    }
    return parsePow(depth + 1);
  }

  function parsePow(depth: number): number {
    if (depth > MAX_DEPTH) throw new Error('Expression nesting too deep.');
    const base = parsePrimary(depth + 1);
    if (peek()?.type === 'op' && (peek() as { value: string }).value === '^') {
      consume();
      const exp = parseUnary(depth + 1);
      if (Math.abs(exp) > MAX_POW_EXPONENT) throw new Error('Exponent exceeds safe limit.');
      return Math.pow(base, exp);
    }
    return base;
  }

  function parsePrimary(depth: number): number {
    if (depth > MAX_DEPTH) throw new Error('Expression nesting too deep.');
    const t = peek();
    if (!t) throw new Error('Unexpected end of expression.');
    if (t.type === 'number') {
      consume();
      return t.value;
    }
    if (t.type === 'lparen') {
      consume();
      const val = parseAdd(depth + 1);
      if (peek()?.type !== 'rparen') throw new Error('Missing closing parenthesis.');
      consume();
      return val;
    }
    if (t.type === 'ident') {
      consume();
      if (peek()?.type === 'lparen') {
        consume();
        const args: number[] = [];
        if (peek()?.type !== 'rparen') {
          args.push(parseAdd(depth + 1));
          while (peek()?.type === 'comma') {
            consume();
            args.push(parseAdd(depth + 1));
          }
        }
        if (peek()?.type !== 'rparen') throw new Error(`Missing closing parenthesis after ${t.value}.`);
        consume();
        return callMathFn(t.value, args);
      }
      if (Object.prototype.hasOwnProperty.call(vars, t.value)) {
        const val = vars[t.value];
        if (!Number.isFinite(val)) throw new Error(`Variable "${t.value}" is not finite.`);
        return val;
      }
      const lower = t.value.toLowerCase();
      if (Object.prototype.hasOwnProperty.call(MATH_CONSTANTS, lower)) {
        return MATH_CONSTANTS[lower];
      }
      throw new Error(`Unknown variable "${t.value}".`);
    }
    throw new Error('Unexpected token in expression.');
  }

  try {
    const value = parseAdd(0);
    if (pos < tokens.length) return { ok: false, error: 'Unexpected trailing tokens in expression.' };
    if (!Number.isFinite(value)) return { ok: false, error: 'Expression evaluated to a non-finite number.' };
    return { ok: true, value };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Invalid expression.' };
  }
}

/** Evaluates a simple boolean constraint expression like `a != b` or `a > 0`. */
export function evaluateSafeConstraint(expr: string, vars: Record<string, number>): { ok: boolean; passed?: boolean; error?: string } {
  const trimmed = expr.trim();
  if (!trimmed) return { ok: true, passed: true };
  // Split at top-level comparison operator
  const match = trimmed.match(/^(.+?)\s*(<=|>=|!=|<>|==|=|<|>)\s*(.+)$/);
  if (!match) return { ok: false, error: `Invalid constraint "${expr}".` };
  const lhs = evaluateSafeMath(match[1], vars);
  const rhs = evaluateSafeMath(match[3], vars);
  if (!lhs.ok || lhs.value === undefined) return { ok: false, error: lhs.error };
  if (!rhs.ok || rhs.value === undefined) return { ok: false, error: rhs.error };
  const op = match[2];
  const eps = 1e-9;
  const a = lhs.value;
  const b = rhs.value;
  let passed = false;
  switch (op) {
    case '==':
    case '=':
      passed = Math.abs(a - b) <= eps;
      break;
    case '!=':
    case '<>':
      passed = Math.abs(a - b) > eps;
      break;
    case '<':
      passed = a < b - eps;
      break;
    case '<=':
      passed = a <= b + eps;
      break;
    case '>':
      passed = a > b + eps;
      break;
    case '>=':
      passed = a >= b - eps;
      break;
  }
  return { ok: true, passed };
}

// ── Spreadsheet formula evaluator (ZERO eval) ────────────────────────────────

function colLettersToIndex(letters: string): number {
  let idx = 0;
  const upper = letters.toUpperCase();
  for (let i = 0; i < upper.length; i++) {
    idx = idx * 26 + (upper.charCodeAt(i) - 64);
  }
  return idx - 1;
}

function indexToColLetters(index: number): string {
  let n = index + 1;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

const CELL_REF_RE = /^\$?([A-Za-z]{1,2})\$?([1-9][0-9]{0,2})$/;

function expandCellRange(startRef: string, endRef: string): string[] {
  const m1 = CELL_REF_RE.exec(startRef);
  const m2 = CELL_REF_RE.exec(endRef);
  if (!m1 || !m2) throw new Error(`Invalid cell range "${startRef}:${endRef}".`);
  const c1 = colLettersToIndex(m1[1]);
  const r1 = Number(m1[2]);
  const c2 = colLettersToIndex(m2[1]);
  const r2 = Number(m2[2]);
  const minC = Math.min(c1, c2);
  const maxC = Math.max(c1, c2);
  const minR = Math.min(r1, r2);
  const maxR = Math.max(r1, r2);
  if ((maxC - minC + 1) * (maxR - minR + 1) > 400) {
    throw new Error('Cell range exceeds 400 cells.');
  }
  const refs: string[] = [];
  for (let r = minR; r <= maxR; r++) {
    for (let c = minC; c <= maxC; c++) {
      refs.push(`${indexToColLetters(c)}${r}`);
    }
  }
  return refs;
}

type CellScalar = number | string | boolean;

function toNumeric(v: CellScalar): number {
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) throw new Error('Non-finite cell value.');
    return v;
  }
  if (typeof v === 'boolean') return v ? 1 : 0;
  const trimmed = v.trim();
  if (trimmed === '') return 0;
  const n = Number(trimmed);
  if (!Number.isFinite(n)) throw new Error(`Value "${v}" is not a number.`);
  return n;
}

/**
 * Evaluates a spreadsheet cell value or `=...` formula against a cell map.
 * Supports cell references (A1, $B$2), ranges (A1:A10), arithmetic, comparisons,
 * SUM, AVERAGE, COUNT, MIN, MAX, IF, ROUND, ABS, SQRT, POW.
 * Detects circular references cleanly.
 */
export function evaluateSpreadsheetCell(
  cells: Record<string, string | number | boolean>,
  targetRef: string,
  visited = new Set<string>(),
  memo = new Map<string, SpreadsheetEvalResult>(),
  refDepth = 0
): SpreadsheetEvalResult {
  const key = targetRef.replace(/\$/g, '').toUpperCase();
  if (refDepth > MAX_DEPTH) return { ok: false, error: 'Formula reference nesting too deep.' };
  if (visited.has(key)) return { ok: false, error: `Circular reference detected at ${key}.` };
  if (memo.has(key)) return memo.get(key)!;

  const raw = cells[key] ?? cells[targetRef];
  if (raw === undefined || raw === null || raw === '') {
    const out: SpreadsheetEvalResult = { ok: true, value: '' };
    memo.set(key, out);
    return out;
  }
  if (typeof raw === 'number' || typeof raw === 'boolean') {
    const out: SpreadsheetEvalResult = { ok: true, value: raw };
    memo.set(key, out);
    return out;
  }
  const trimmed = raw.trim();
  if (!trimmed.startsWith('=')) {
    const asNum = Number(trimmed);
    const out: SpreadsheetEvalResult = trimmed !== '' && Number.isFinite(asNum)
      ? { ok: true, value: asNum }
      : { ok: true, value: trimmed };
    memo.set(key, out);
    return out;
  }

  visited.add(key);
  const res = evaluateSpreadsheetFormula(trimmed.slice(1), cells, visited, memo, refDepth + 1);
  visited.delete(key);
  if (res.ok) {
    memo.set(key, res);
  }
  return res;
}

export function evaluateSpreadsheetFormula(
  formulaBody: string,
  cells: Record<string, string | number | boolean>,
  visited = new Set<string>(),
  memo = new Map<string, SpreadsheetEvalResult>(),
  refDepth = 0
): SpreadsheetEvalResult {
  const body = formulaBody.trim().replace(/^=/, '');
  if (!body) return { ok: false, error: 'Formula is empty.' };
  if (refDepth > MAX_DEPTH) return { ok: false, error: 'Formula reference nesting too deep.' };
  const lex = tokenize(body, true);
  if (lex.error || !lex.tokens) return { ok: false, error: lex.error ?? 'Formula syntax error.' };
  const tokens = lex.tokens;
  let pos = 0;

  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  function resolveRef(ref: string): CellScalar {
    const norm = ref.replace(/\$/g, '').toUpperCase();
    const out = evaluateSpreadsheetCell(cells, norm, visited, memo, refDepth + 1);
    if (!out.ok || out.value === undefined) throw new Error(out.error ?? `Error in cell ${norm}`);
    return out.value;
  }

  function parseArgList(depth: number): CellScalar[] {
    const values: CellScalar[] = [];
    if (peek()?.type === 'rparen') return values;
    const readOne = () => {
      const a = peek();
      const b = tokens[pos + 1];
      const c = tokens[pos + 2];
      if (a?.type === 'ident' && b?.type === 'colon' && c?.type === 'ident') {
        consume();
        consume();
        consume();
        const refs = expandCellRange(a.value, c.value);
        for (const r of refs) values.push(resolveRef(r));
      } else {
        values.push(parseCompare(depth + 1));
      }
    };
    readOne();
    while (peek()?.type === 'comma') {
      consume();
      readOne();
    }
    return values;
  }

  function parseCompare(depth: number): CellScalar {
    if (depth > MAX_DEPTH) throw new Error('Formula nesting too deep.');
    let left = parseAdd(depth + 1);
    while (
      peek()?.type === 'op' &&
      ['=', '==', '<>', '!=', '<', '<=', '>', '>='].includes((peek() as { value: string }).value)
    ) {
      const op = (consume() as { value: string }).value;
      const right = parseAdd(depth + 1);
      const ln = typeof left === 'number' || (typeof left === 'string' && !Number.isNaN(Number(left)) && left.trim() !== '');
      const rn = typeof right === 'number' || (typeof right === 'string' && !Number.isNaN(Number(right)) && right.trim() !== '');
      const eps = 1e-9;
      if (ln && rn) {
        const a = toNumeric(left);
        const b = toNumeric(right);
        if (op === '=' || op === '==') left = Math.abs(a - b) <= eps;
        else if (op === '<>' || op === '!=') left = Math.abs(a - b) > eps;
        else if (op === '<') left = a < b - eps;
        else if (op === '<=') left = a <= b + eps;
        else if (op === '>') left = a > b + eps;
        else left = a >= b - eps;
      } else {
        const a = String(left).toLowerCase();
        const b = String(right).toLowerCase();
        if (op === '=' || op === '==') left = a === b;
        else if (op === '<>' || op === '!=') left = a !== b;
        else if (op === '<') left = a < b;
        else if (op === '<=') left = a <= b;
        else if (op === '>') left = a > b;
        else left = a >= b;
      }
    }
    return left;
  }

  function parseAdd(depth: number): CellScalar {
    if (depth > MAX_DEPTH) throw new Error('Formula nesting too deep.');
    let left = parseMul(depth + 1);
    while (peek()?.type === 'op' && ((peek() as { value: string }).value === '+' || (peek() as { value: string }).value === '-')) {
      const op = (consume() as { value: string }).value;
      const right = parseMul(depth + 1);
      left = op === '+' ? toNumeric(left) + toNumeric(right) : toNumeric(left) - toNumeric(right);
    }
    return left;
  }

  function parseMul(depth: number): CellScalar {
    if (depth > MAX_DEPTH) throw new Error('Formula nesting too deep.');
    let left = parseUnary(depth + 1);
    while (peek()?.type === 'op' && ['*', '/', '%'].includes((peek() as { value: string }).value)) {
      const op = (consume() as { value: string }).value;
      const right = parseUnary(depth + 1);
      const b = toNumeric(right);
      if ((op === '/' || op === '%') && b === 0) throw new Error('Division by zero (#DIV/0!).');
      left = op === '*' ? toNumeric(left) * b : op === '/' ? toNumeric(left) / b : toNumeric(left) % b;
    }
    return left;
  }

  function parseUnary(depth: number): CellScalar {
    if (depth > MAX_DEPTH) throw new Error('Formula nesting too deep.');
    const t = peek();
    if (t?.type === 'op' && (t.value === '+' || t.value === '-')) {
      consume();
      const v = toNumeric(parseUnary(depth + 1));
      return t.value === '-' ? -v : v;
    }
    return parsePow(depth + 1);
  }

  function parsePow(depth: number): CellScalar {
    if (depth > MAX_DEPTH) throw new Error('Formula nesting too deep.');
    const base = parsePrimary(depth + 1);
    if (peek()?.type === 'op' && (peek() as { value: string }).value === '^') {
      consume();
      const exp = toNumeric(parseUnary(depth + 1));
      if (Math.abs(exp) > MAX_POW_EXPONENT) throw new Error('Exponent exceeds safe limit.');
      return Math.pow(toNumeric(base), exp);
    }
    return base;
  }

  function parsePrimary(depth: number): CellScalar {
    if (depth > MAX_DEPTH) throw new Error('Formula nesting too deep.');
    const t = peek();
    if (!t) throw new Error('Unexpected end of formula.');
    if (t.type === 'number' || t.type === 'string') {
      consume();
      return t.value;
    }
    if (t.type === 'lparen') {
      consume();
      const v = parseCompare(depth + 1);
      if (peek()?.type !== 'rparen') throw new Error('Missing closing parenthesis.');
      consume();
      return v;
    }
    if (t.type === 'ident') {
      consume();
      const upper = t.value.toUpperCase();
      if (upper === 'TRUE' && peek()?.type !== 'lparen') return true;
      if (upper === 'FALSE' && peek()?.type !== 'lparen') return false;
      if (peek()?.type === 'lparen') {
        consume();
        if (upper === 'IF') {
          const cond = parseCompare(depth + 1);
          if (peek()?.type !== 'comma') throw new Error('IF requires condition, thenValue, elseValue.');
          consume();
          const thenVal = parseCompare(depth + 1);
          let elseVal: CellScalar = false;
          if (peek()?.type === 'comma') {
            consume();
            elseVal = parseCompare(depth + 1);
          }
          if (peek()?.type !== 'rparen') throw new Error('Missing closing parenthesis after IF.');
          consume();
          const truthy = typeof cond === 'boolean' ? cond : typeof cond === 'number' ? cond !== 0 : cond.length > 0;
          return truthy ? thenVal : elseVal;
        }
        const args = parseArgList(depth + 1);
        if (peek()?.type !== 'rparen') throw new Error(`Missing closing parenthesis after ${upper}.`);
        consume();
        const nums = () =>
          args
            .filter((v) => v !== '')
            .map((v) => toNumeric(v));
        switch (upper) {
          case 'SUM':
            return nums().reduce((s, x) => s + x, 0);
          case 'AVERAGE':
          case 'AVG': {
            const xs = nums();
            if (xs.length === 0) throw new Error('AVERAGE has no numeric values (#DIV/0!).');
            return xs.reduce((s, x) => s + x, 0) / xs.length;
          }
          case 'COUNT':
            return args.filter((v) => typeof v === 'number' || (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)))).length;
          case 'COUNTA':
            return args.filter((v) => v !== '').length;
          case 'MIN': {
            const xs = nums();
            return xs.length === 0 ? 0 : Math.min(...xs);
          }
          case 'MAX': {
            const xs = nums();
            return xs.length === 0 ? 0 : Math.max(...xs);
          }
          case 'ROUND':
          case 'ABS':
          case 'SQRT':
          case 'POW':
          case 'FLOOR':
          case 'CEIL':
            return callMathFn(upper, nums());
          default:
            throw new Error(`Unsupported spreadsheet function "${upper}".`);
        }
      }
      if (CELL_REF_RE.test(t.value)) {
        return resolveRef(t.value);
      }
      throw new Error(`Unknown identifier or cell reference "${t.value}".`);
    }
    throw new Error('Unexpected token in formula.');
  }

  try {
    const value = parseCompare(0);
    if (pos < tokens.length) return { ok: false, error: 'Unexpected trailing tokens in formula.' };
    if (typeof value === 'number' && !Number.isFinite(value)) {
      return { ok: false, error: 'Formula evaluated to a non-finite number.' };
    }
    return { ok: true, value };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Invalid formula.' };
  }
}
