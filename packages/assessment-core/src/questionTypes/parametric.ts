// Pure deterministic seeded parametric variant generator (B5.05, B5.06).
// ZERO eval(), ZERO new Function(). Uses FNV-1a seed hashing + mulberry32 PRNG
// and safeMath recursive-descent expression evaluation.

import { evaluateSafeConstraint, evaluateSafeMath } from './safeMath';

export interface ParametricVariableSpec {
  name: string;
  kind: 'int' | 'float' | 'choice';
  min?: number;
  max?: number;
  step?: number;
  precision?: number;
  choices?: Array<number | string>;
}

export interface ParametricDerivedVar {
  name: string;
  expr: string;
  precision?: number;
}

export interface ParametricTemplate {
  promptTemplate: string;
  instructionsTemplate?: string;
  explanationTemplate?: string;
  variables: ParametricVariableSpec[];
  derived?: ParametricDerivedVar[];
  constraints?: string[];
  answerExpr?: string;
  answerPrecision?: number;
  tolerance?: number;
  /** Optional map of field -> expression or template string for structured answer keys. */
  answerKeyTemplates?: Record<string, string | number>;
}

export interface ParametricVariantResult {
  ok: boolean;
  seed: string;
  variables: Record<string, number | string>;
  resolvedPrompt: string;
  resolvedInstructions: string | null;
  resolvedExplanation: string | null;
  resolvedKey: Record<string, unknown>;
  error?: string;
}

const VAR_NAME_RE = /^[a-zA-Z_][a-zA-Z0-9_]{0,31}$/;
const MAX_CONSTRAINT_TRIES = 64;

/** FNV-1a 32-bit hash for deterministic string seeds. */
export function hashSeed(seed: string | number): number {
  const s = String(seed);
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

/** Deterministic mulberry32 PRNG returning floats in [0, 1). */
export function createSeededRng(seed: string | number): () => number {
  let state = hashSeed(seed) || 1;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function roundPrecision(val: number, precision?: number): number {
  if (precision === undefined) return val;
  const p = Math.max(0, Math.min(8, Math.trunc(precision)));
  const factor = 10 ** p;
  return Math.round(val * factor) / factor;
}

function interpolateTemplate(
  tpl: string,
  allVars: Record<string, number | string>,
  numericVars: Record<string, number>
): { ok: boolean; text?: string; error?: string } {
  let error: string | undefined;
  const text = tpl.replace(/\{\{\s*([^}]+?)\s*\}\}/g, (_match, rawToken: string) => {
    const token = rawToken.trim();
    if (token.startsWith('=')) {
      const evalRes = evaluateSafeMath(token.slice(1), numericVars);
      if (!evalRes.ok || evalRes.value === undefined) {
        error = evalRes.error ?? `Failed to evaluate expression "${token.slice(1)}".`;
        return `{{${token}}}`;
      }
      return String(Math.round(evalRes.value * 1e6) / 1e6);
    }
    if (Object.prototype.hasOwnProperty.call(allVars, token)) {
      return String(allVars[token]);
    }
    error = `Unknown template variable "${token}".`;
    return `{{${token}}}`;
  });
  return error ? { ok: false, error } : { ok: true, text };
}

export function validateParametricTemplate(template: unknown): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (typeof template !== 'object' || template === null || Array.isArray(template)) {
    return { valid: false, errors: ['Parametric template must be an object.'] };
  }
  const t = template as Partial<ParametricTemplate>;
  if (typeof t.promptTemplate !== 'string' || t.promptTemplate.trim().length === 0) {
    errors.push('promptTemplate must be a non-empty string.');
  }
  if (!Array.isArray(t.variables) || t.variables.length === 0 || t.variables.length > 20) {
    errors.push('variables must be an array of 1 to 20 variable definitions.');
    return { valid: false, errors };
  }
  const seen = new Set<string>();
  for (const v of t.variables) {
    if (!v || typeof v !== 'object' || typeof v.name !== 'string' || !VAR_NAME_RE.test(v.name)) {
      errors.push('Each variable must have a valid identifier name (letters, digits, underscore).');
      continue;
    }
    if (seen.has(v.name)) {
      errors.push(`Duplicate variable name "${v.name}".`);
    }
    seen.add(v.name);
    if (v.kind === 'choice') {
      if (!Array.isArray(v.choices) || v.choices.length === 0 || v.choices.length > 50) {
        errors.push(`Choice variable "${v.name}" must define 1 to 50 choices.`);
      }
    } else if (v.kind === 'int' || v.kind === 'float') {
      if (typeof v.min !== 'number' || typeof v.max !== 'number' || !Number.isFinite(v.min) || !Number.isFinite(v.max) || v.min > v.max) {
        errors.push(`Numeric variable "${v.name}" must have finite min <= max.`);
      }
      if (v.step !== undefined && (typeof v.step !== 'number' || !Number.isFinite(v.step) || v.step <= 0)) {
        errors.push(`Numeric variable "${v.name}" step must be > 0.`);
      }
    } else {
      errors.push(`Variable "${v.name}" has unsupported kind "${String((v as { kind?: unknown }).kind)}".`);
    }
  }
  if (t.derived) {
    if (!Array.isArray(t.derived) || t.derived.length > 20) {
      errors.push('derived must be an array of up to 20 formulas.');
    } else {
      for (const d of t.derived) {
        if (!d || typeof d.name !== 'string' || !VAR_NAME_RE.test(d.name) || typeof d.expr !== 'string' || !d.expr.trim()) {
          errors.push('Each derived variable must have a valid name and non-empty expr.');
        } else if (seen.has(d.name)) {
          errors.push(`Duplicate variable/derived name "${d.name}".`);
        } else {
          seen.add(d.name);
        }
      }
    }
  }
  if (t.constraints && (!Array.isArray(t.constraints) || t.constraints.length > 20)) {
    errors.push('constraints must be an array of up to 20 boolean expressions.');
  }
  return { valid: errors.length === 0, errors };
}

/**
 * Generates a deterministic parametric question variant from `(template, seed)`.
 * Same seed + same template ALWAYS yields identical prompt, variables, and key.
 */
export function generateParametricVariant(
  template: ParametricTemplate,
  seed: string | number
): ParametricVariantResult {
  const seedStr = String(seed);
  const validation = validateParametricTemplate(template);
  if (!validation.valid) {
    return {
      ok: false,
      seed: seedStr,
      variables: {},
      resolvedPrompt: '',
      resolvedInstructions: null,
      resolvedExplanation: null,
      resolvedKey: {},
      error: validation.errors[0],
    };
  }

  const rng = createSeededRng(seedStr);

  for (let attempt = 0; attempt < MAX_CONSTRAINT_TRIES; attempt++) {
    const allVars: Record<string, number | string> = {};
    const numericVars: Record<string, number> = {};

    for (const v of template.variables) {
      if (v.kind === 'choice') {
        const idx = Math.floor(rng() * v.choices!.length);
        const chosen = v.choices![idx];
        allVars[v.name] = chosen;
        if (typeof chosen === 'number' && Number.isFinite(chosen)) numericVars[v.name] = chosen;
      } else if (v.kind === 'int') {
        const step = v.step ? Math.max(1, Math.round(v.step)) : 1;
        const min = Math.ceil(v.min!);
        const max = Math.floor(v.max!);
        const count = Math.floor((max - min) / step) + 1;
        const val = min + Math.floor(rng() * Math.max(1, count)) * step;
        allVars[v.name] = val;
        numericVars[v.name] = val;
      } else {
        const min = v.min!;
        const max = v.max!;
        const precision = v.precision ?? 2;
        const raw = v.step
          ? min + Math.floor(rng() * (Math.floor((max - min) / v.step) + 1)) * v.step
          : min + rng() * (max - min);
        const val = roundPrecision(Math.min(max, raw), precision);
        allVars[v.name] = val;
        numericVars[v.name] = val;
      }
    }

    // Compute derived variables sequentially
    let deriveError: string | undefined;
    for (const d of template.derived ?? []) {
      const evalRes = evaluateSafeMath(d.expr, numericVars);
      if (!evalRes.ok || evalRes.value === undefined) {
        deriveError = `Derived variable "${d.name}": ${evalRes.error}`;
        break;
      }
      const val = roundPrecision(evalRes.value, d.precision);
      allVars[d.name] = val;
      numericVars[d.name] = val;
    }
    if (deriveError) {
      return {
        ok: false,
        seed: seedStr,
        variables: {},
        resolvedPrompt: '',
        resolvedInstructions: null,
        resolvedExplanation: null,
        resolvedKey: {},
        error: deriveError,
      };
    }

    // Verify constraints
    let allConstraintsPass = true;
    for (const c of template.constraints ?? []) {
      const cRes = evaluateSafeConstraint(c, numericVars);
      if (!cRes.ok) {
        return {
          ok: false,
          seed: seedStr,
          variables: {},
          resolvedPrompt: '',
          resolvedInstructions: null,
          resolvedExplanation: null,
          resolvedKey: {},
          error: cRes.error,
        };
      }
      if (!cRes.passed) {
        allConstraintsPass = false;
        break;
      }
    }
    if (!allConstraintsPass) continue;

    // Interpolate prompt / instructions / explanation
    const promptRes = interpolateTemplate(template.promptTemplate, allVars, numericVars);
    if (!promptRes.ok || promptRes.text === undefined) {
      return {
        ok: false,
        seed: seedStr,
        variables: allVars,
        resolvedPrompt: '',
        resolvedInstructions: null,
        resolvedExplanation: null,
        resolvedKey: {},
        error: promptRes.error,
      };
    }

    let resolvedInstructions: string | null = null;
    if (template.instructionsTemplate) {
      const instRes = interpolateTemplate(template.instructionsTemplate, allVars, numericVars);
      if (!instRes.ok) {
        return {
          ok: false,
          seed: seedStr,
          variables: allVars,
          resolvedPrompt: promptRes.text,
          resolvedInstructions: null,
          resolvedExplanation: null,
          resolvedKey: {},
          error: instRes.error,
        };
      }
      resolvedInstructions = instRes.text ?? null;
    }

    let resolvedExplanation: string | null = null;
    if (template.explanationTemplate) {
      const expRes = interpolateTemplate(template.explanationTemplate, allVars, numericVars);
      if (!expRes.ok) {
        return {
          ok: false,
          seed: seedStr,
          variables: allVars,
          resolvedPrompt: promptRes.text,
          resolvedInstructions,
          resolvedExplanation: null,
          resolvedKey: {},
          error: expRes.error,
        };
      }
      resolvedExplanation = expRes.text ?? null;
    }

    const resolvedKey: Record<string, unknown> = {};
    if (template.answerExpr) {
      const ansRes = evaluateSafeMath(template.answerExpr, numericVars);
      if (!ansRes.ok || ansRes.value === undefined) {
        return {
          ok: false,
          seed: seedStr,
          variables: allVars,
          resolvedPrompt: promptRes.text,
          resolvedInstructions,
          resolvedExplanation,
          resolvedKey: {},
          error: `answerExpr: ${ansRes.error}`,
        };
      }
      resolvedKey.nat_answer = roundPrecision(ansRes.value, template.answerPrecision ?? 4);
      resolvedKey.nat_tolerance = typeof template.tolerance === 'number' && template.tolerance >= 0 ? template.tolerance : 0;
    }

    if (template.answerKeyTemplates) {
      for (const [k, v] of Object.entries(template.answerKeyTemplates)) {
        if (typeof v === 'number') {
          resolvedKey[k] = v;
        } else {
          const interpolated = interpolateTemplate(v, allVars, numericVars);
          if (!interpolated.ok) {
            return {
              ok: false,
              seed: seedStr,
              variables: allVars,
              resolvedPrompt: promptRes.text,
              resolvedInstructions,
              resolvedExplanation,
              resolvedKey: {},
              error: `answerKeyTemplates.${k}: ${interpolated.error}`,
            };
          }
          resolvedKey[k] = interpolated.text;
        }
      }
    }

    return {
      ok: true,
      seed: seedStr,
      variables: allVars,
      resolvedPrompt: promptRes.text,
      resolvedInstructions,
      resolvedExplanation,
      resolvedKey,
    };
  }

  return {
    ok: false,
    seed: seedStr,
    variables: {},
    resolvedPrompt: '',
    resolvedInstructions: null,
    resolvedExplanation: null,
    resolvedKey: {},
    error: `Could not satisfy parametric constraints within ${MAX_CONSTRAINT_TRIES} attempts.`,
  };
}
