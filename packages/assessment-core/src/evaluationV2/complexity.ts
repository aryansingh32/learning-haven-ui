// Pure static code complexity estimator (heuristic only — zero eval, zero execution).
// Honestly labeled as a static heuristic, NOT a runtime benchmark or formal Big-O proof.

export interface CodeComplexityEstimate {
  language: string;
  totalLines: number;
  loc: number;
  blankLines: number;
  commentLines: number;
  branchCount: number;
  cyclomaticComplexity: number;
  loopCount: number;
  maxNestingDepth: number;
  maxLoopNestingDepth: number;
  recursionDetected: boolean;
  sortDetected: boolean;
  estimatedBigO: string;
  estimatedSpaceHeuristic: string;
  isHeuristic: true;
  disclaimer: string;
  warnings: string[];
}

const MAX_CODE_CHARS = 100_000;

function stripCommentsAndStrings(code: string, isPython: boolean): { sanitized: string; commentLines: number } {
  let out = '';
  let i = 0;
  let commentLines = 0;
  const n = code.length;

  while (i < n) {
    const ch = code[i];
    const next = code[i + 1];

    // Python triple-quoted strings / docstrings
    if (isPython && (code.startsWith('"""', i) || code.startsWith("'''", i))) {
      const quote = code.slice(i, i + 3);
      i += 3;
      while (i < n && !code.startsWith(quote, i)) {
        if (code[i] === '\n') out += '\n';
        i += 1;
      }
      i += 3;
      out += '""';
      continue;
    }

    // Single-line comment
    if ((!isPython && ch === '/' && next === '/') || (isPython && ch === '#')) {
      commentLines += 1;
      while (i < n && code[i] !== '\n') i += 1;
      continue;
    }

    // Block comment
    if (!isPython && ch === '/' && next === '*') {
      let localLines = 1;
      i += 2;
      while (i < n && !(code[i] === '*' && code[i + 1] === '/')) {
        if (code[i] === '\n') {
          localLines += 1;
          out += '\n';
        }
        i += 1;
      }
      commentLines += localLines;
      i += 2;
      continue;
    }

    // Quoted strings (replace interior with empty literal so keywords inside strings do not count)
    if (ch === '"' || ch === "'" || (!isPython && ch === '`')) {
      const quote = ch;
      i += 1;
      while (i < n) {
        if (code[i] === '\\') {
          i += 2;
          continue;
        }
        if (code[i] === '\n') out += '\n';
        if (code[i] === quote) {
          i += 1;
          break;
        }
        i += 1;
      }
      out += '""';
      continue;
    }

    out += ch;
    i += 1;
  }

  return { sanitized: out, commentLines };
}

function detectRecursion(sanitized: string, isPython: boolean): boolean {
  const fnNames = new Set<string>();
  const patterns = isPython
    ? [/\bdef\s+([A-Za-z_]\w*)\s*\(/g]
    : [
        /\bfunction\s+([A-Za-z_]\w*)\s*\(/g,
        /\b(?:const|let|var)\s+([A-Za-z_]\w*)\s*=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_]\w*)\s*=>/g,
        /\b(?:public|private|protected|static|final|inline|virtual|override|\s)*[A-Za-z_][\w<>,[\]]*\s+([A-Za-z_]\w*)\s*\([^;{}]*\)\s*\{/g,
      ];

  const ignored = new Set(['if', 'for', 'while', 'switch', 'catch', 'return', 'new', 'main', 'constructor']);
  for (const re of patterns) {
    let m: RegExpExecArray | null;
    while ((m = re.exec(sanitized)) !== null) {
      const name = m[1];
      if (name && !ignored.has(name)) fnNames.add(name);
    }
  }

  for (const name of fnNames) {
    const callRe = new RegExp(`\\b${name}\\s*\\(`, 'g');
    const matches = sanitized.match(callRe) ?? [];
    if (matches.length >= 2) return true;
  }
  return false;
}

function computeNesting(sanitized: string, isPython: boolean): { maxNestingDepth: number; maxLoopNestingDepth: number } {
  const lines = sanitized.split(/\r?\n/);
  let maxNestingDepth = 0;
  let maxLoopNestingDepth = 0;

  if (isPython) {
    const stack: Array<{ indent: number; isLoop: boolean }> = [];
    for (const rawLine of lines) {
      if (!rawLine.trim()) continue;
      const expanded = rawLine.replace(/\t/g, '    ');
      const indent = expanded.length - expanded.trimStart().length;
      const trimmed = expanded.trim();

      while (stack.length > 0 && indent <= stack[stack.length - 1].indent) {
        stack.pop();
      }

      const opensBlock =
        /:$/.test(trimmed) &&
        /^(if|elif|else|for|while|try|except|finally|with|async\s+for|async\s+with)\b/.test(trimmed);
      if (opensBlock) {
        const isLoop = /^(for|while|async\s+for)\b/.test(trimmed);
        stack.push({ indent, isLoop });
        if (stack.length > maxNestingDepth) maxNestingDepth = stack.length;
        const loopDepth = stack.filter((s) => s.isLoop).length;
        if (loopDepth > maxLoopNestingDepth) maxLoopNestingDepth = loopDepth;
      }
    }
    return { maxNestingDepth, maxLoopNestingDepth };
  }

  // Brace-delimited languages (JS/TS/Java/C/C++/Go/Rust/C#)
  const braceStack: Array<'loop' | 'other'> = [];
  let pendingLoop = false;
  let pendingForHeader = false;
  let loopHeaderParenDepth = 0;
  let sawLoopHeaderParen = false;
  const loopStartRe = /(?:for|while|do)\b/y;

  // Track nested higher-order iteration calls (handling arbitrary nested parens).
  const hoParenStack: boolean[] = [];
  let hoDepth = 0;
  let hasNestedHigherOrderLoop = false;
  const hoCallRe = /\.(?:forEach|map|filter|reduce|some|every)\s*\(/y;

  for (let i = 0; i < sanitized.length; i += 1) {
    const ch = sanitized[i];

    if (ch === '.') {
      hoCallRe.lastIndex = i;
      const hm = hoCallRe.exec(sanitized);
      if (hm) {
        if (hoDepth > 0) hasNestedHigherOrderLoop = true;
        hoParenStack.push(true);
        hoDepth += 1;
        i += hm[0].length - 1;
        continue;
      }
    } else if (ch === '(') {
      hoParenStack.push(false);
    } else if (ch === ')' && hoParenStack.length > 0) {
      if (hoParenStack.pop()) hoDepth -= 1;
    }

    if ((ch === 'f' || ch === 'w' || ch === 'd') && (i === 0 || !/\w/.test(sanitized[i - 1]))) {
      loopStartRe.lastIndex = i;
      const m = loopStartRe.exec(sanitized);
      if (m) {
        pendingLoop = true;
        pendingForHeader = m[0] === 'for';
        loopHeaderParenDepth = 0;
        sawLoopHeaderParen = false;
        i += m[0].length - 1;
        continue;
      }
    }

    if (pendingLoop) {
      if (ch === '(') {
        loopHeaderParenDepth += 1;
        sawLoopHeaderParen = true;
      } else if (ch === ')' && loopHeaderParenDepth > 0) {
        loopHeaderParenDepth -= 1;
        if (loopHeaderParenDepth === 0) pendingForHeader = false;
      }
    }

    if (ch === '{') {
      braceStack.push(pendingLoop ? 'loop' : 'other');
      pendingLoop = false;
      pendingForHeader = false;
      loopHeaderParenDepth = 0;
      sawLoopHeaderParen = false;
      if (braceStack.length > maxNestingDepth) maxNestingDepth = braceStack.length;
      const loopDepth = braceStack.filter((k) => k === 'loop').length;
      if (loopDepth > maxLoopNestingDepth) maxLoopNestingDepth = loopDepth;
    } else if (ch === '}') {
      braceStack.pop();
      pendingLoop = false;
      pendingForHeader = false;
      loopHeaderParenDepth = 0;
      sawLoopHeaderParen = false;
    } else if (ch === ';') {
      // Single-line loop without braces resets pendingLoop after statement terminator,
      // while never resetting inside a `for (...)` header regardless of header length.
      if (pendingLoop && loopHeaderParenDepth === 0 && (!pendingForHeader || sawLoopHeaderParen)) {
        pendingLoop = false;
        pendingForHeader = false;
        sawLoopHeaderParen = false;
      }
    }
  }

  if (hasNestedHigherOrderLoop && maxLoopNestingDepth < 2) {
    maxLoopNestingDepth = 2;
  }

  return { maxNestingDepth, maxLoopNestingDepth };
}

function formatBigO(loopDepth: number, sortDetected: boolean, recursionDetected: boolean): string {
  if (loopDepth >= 4) return `O(n^${loopDepth}) (heuristic — deeply nested loops)`;
  if (loopDepth === 3) return 'O(n^3) (heuristic)';
  if (loopDepth === 2) return 'O(n^2) (heuristic)';
  if (loopDepth === 1) {
    if (sortDetected) return 'O(n log n) (heuristic — sort with loop)';
    return recursionDetected ? 'O(n) to O(n log n) (heuristic — loop + recursion)' : 'O(n) (heuristic)';
  }
  if (sortDetected) return 'O(n log n) (heuristic — sort call detected)';
  if (recursionDetected) return 'O(2^n) or O(n) (heuristic — recursion detected)';
  return 'O(1) (heuristic)';
}

function estimateSpace(sanitized: string, loopDepth: number): string {
  const allocatesCollection = /\b(?:new\s+(?:Array|Map|Set|HashMap|HashSet|ArrayList|List)|\[\s*\]|\{\s*\}|malloc\s*\(|vector<|dict\(|set\()/.test(sanitized);
  if (!allocatesCollection) return 'O(1) (heuristic)';
  return loopDepth >= 2 ? 'O(n^2) possible (heuristic — collection allocation with nested loops)' : 'O(n) (heuristic)';
}

export function estimateCodeComplexity(rawCode: string, language = 'javascript'): CodeComplexityEstimate {
  const warnings: string[] = [];
  const normalizedLang = (language || 'javascript').trim().toLowerCase();
  const isPython = normalizedLang === 'python' || normalizedLang === 'py';
  const supported = new Set(['javascript', 'js', 'typescript', 'ts', 'python', 'py', 'java', 'c', 'cpp', 'c++', 'go', 'rust', 'csharp', 'cs']);
  if (!supported.has(normalizedLang)) {
    warnings.push(`Language "${normalizedLang}" is not explicitly modeled; using generic brace-delimited scan.`);
  }

  let code = typeof rawCode === 'string' ? rawCode : '';
  if (code.length > MAX_CODE_CHARS) {
    code = code.slice(0, MAX_CODE_CHARS);
    warnings.push(`Code truncated to ${MAX_CODE_CHARS} characters for static scan.`);
  }
  if (!code.trim()) {
    warnings.push('Empty code submitted.');
  }

  const lines = code.length === 0 ? [] : code.split(/\r?\n/);
  const totalLines = lines.length;
  const blankLines = lines.filter((l) => l.trim().length === 0).length;

  const { sanitized, commentLines } = stripCommentsAndStrings(code, isPython);
  const nonEmptySanitized = sanitized.split(/\r?\n/).filter((l) => l.trim().length > 0).length;

  const branchRegex = isPython
    ? /\b(?:if|elif|except|and|or)\b|\bfor\b.+\bin\b.+\bif\b/g
    : /\b(?:if|else\s+if|case|catch)\b|&&|\|\||\?(?![.?])/g;
  const branchCount = (sanitized.match(branchRegex) ?? []).length;

  const loopRegex = isPython
    ? /\b(?:for|while)\b/g
    : /\b(?:for|while|do)\b|\.(?:forEach|map|filter|reduce|some|every)\s*\(/g;
  const loopCount = (sanitized.match(loopRegex) ?? []).length;

  const cyclomaticComplexity = Math.max(1, 1 + branchCount + loopCount);
  const { maxNestingDepth, maxLoopNestingDepth } = computeNesting(sanitized, isPython);
  const recursionDetected = detectRecursion(sanitized, isPython);
  const sortDetected = /\b(?:Arrays\.sort|Collections\.sort|sorted|sort)\s*\(/.test(sanitized);

  return {
    language: normalizedLang,
    totalLines,
    loc: nonEmptySanitized,
    blankLines,
    commentLines,
    branchCount,
    cyclomaticComplexity,
    loopCount,
    maxNestingDepth,
    maxLoopNestingDepth,
    recursionDetected,
    sortDetected,
    estimatedBigO: formatBigO(maxLoopNestingDepth, sortDetected, recursionDetected),
    estimatedSpaceHeuristic: estimateSpace(sanitized, maxLoopNestingDepth),
    isHeuristic: true,
    disclaimer: 'Static heuristic estimate only — NOT a runtime benchmark or formal Big-O proof.',
    warnings,
  };
}
