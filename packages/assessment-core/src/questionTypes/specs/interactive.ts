// Interactive extended question types (pure browser/SVG/JSON specs — ZERO external paid services, ZERO eval):
// image_hotspot, label_diagram, drag_drop, graph_plotting, equation_editor,
// circuit_simulation, map_marking, case_study, spreadsheet_task, virtual_lab.

import { evaluateSafeMath, evaluateSpreadsheetCell } from '../safeMath';
import {
  applyManualOverride,
  asNonEmptyString,
  isFiniteNumber,
  isPlainObject,
  isSafeMediaRef,
  matchesKeywordBoundary,
  normalizeSimpleText,
  round2,
  safeNeg,
  unattemptedScore,
  validResult,
  type ExtendedQuestionTypeSpec,
  type ValidationIssue,
} from '../types';

interface Point2D {
  x: number;
  y: number;
}

function pointInPolygon(pt: Point2D, poly: Point2D[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect = yi > pt.y !== yj > pt.y && pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi || 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function pointInHotspotTarget(pt: Point2D, target: Record<string, unknown>): boolean {
  if (target.shape === 'circle' && isFiniteNumber(target.cx) && isFiniteNumber(target.cy) && isFiniteNumber(target.r)) {
    return Math.hypot(pt.x - target.cx, pt.y - target.cy) <= target.r + 1e-9;
  }
  if (target.shape === 'polygon' && Array.isArray(target.points) && target.points.length >= 3) {
    const poly = target.points.filter(
      (p): p is Point2D => isPlainObject(p) && isFiniteNumber(p.x) && isFiniteNumber(p.y)
    );
    return poly.length >= 3 && pointInPolygon(pt, poly);
  }
  return false;
}

export const imageHotspotSpec: ExtendedQuestionTypeSpec = {
  type: 'image_hotspot',
  label: 'Image Hotspot',
  shortLabel: 'Hotspot',
  category: 'interactive',
  checklistIds: ['B4.01'],
  description: 'Click normalized [0..1] circle or polygon target regions on an image reference.',
  publishable: false,
  supportsPartialCredit: true,
  supportsNegativeMarks: true,
  supportsManualMarking: true,
  requiresExternalRuntime: false,
  answerSchemaSpec: {
    summary: 'Array of normalized click coordinates in [0, 1].',
    fields: [{ name: 'points', type: 'array', required: true, description: 'Array<{x: number, y: number}>' }],
    exampleJson: { points: [{ x: 0.42, y: 0.35 }] },
  },
  sampleDefinition: {
    prompt: 'Click the CPU socket region on the motherboard diagram.',
    imageUrl: '/assets/samples/motherboard.svg',
    maxClicks: 2,
    partialCredit: true,
  },
  sampleAnswerKey: {
    targets: [{ id: 'cpu', label: 'CPU Socket', shape: 'circle', cx: 0.45, cy: 0.4, r: 0.12 }],
  },
  sampleStudentAnswer: { points: [{ x: 0.44, y: 0.42 }] },
  validateDefinition(def, key) {
    const issues: ValidationIssue[] = [];
    if (!isPlainObject(def)) return validResult([{ path: 'definition', message: 'Definition must be an object.' }]);
    if (!isSafeMediaRef(def.imageUrl)) {
      issues.push({ path: 'definition.imageUrl', message: 'imageUrl must be a safe http(s) URL or relative path.' });
    }
    if (key !== undefined) {
      const targets = isPlainObject(key) && Array.isArray(key.targets) ? key.targets : [];
      if (targets.length === 0) issues.push({ path: 'answerKey.targets', message: 'Provide at least one target region.' });
    }
    return validResult(issues);
  },
  validateAnswer(ans, def) {
    if (!isPlainObject(ans) || !Array.isArray(ans.points) || ans.points.length === 0) {
      return validResult([{ path: 'points', message: 'Provide at least one click coordinate.' }]);
    }
    const maxClicks =
      isPlainObject(def) && isFiniteNumber(def.maxClicks) && def.maxClicks >= 1
        ? Math.floor(def.maxClicks)
        : null;
    if (maxClicks !== null && ans.points.length > maxClicks) {
      return validResult([{ path: 'points', message: `At most ${maxClicks} click(s) allowed.` }]);
    }
    for (let i = 0; i < ans.points.length; i++) {
      const p = ans.points[i];
      if (!isPlainObject(p) || !isFiniteNumber(p.x) || !isFiniteNumber(p.y) || p.x < 0 || p.x > 1 || p.y < 0 || p.y > 1) {
        return validResult([{ path: `points[${i}]`, message: 'Coordinates x,y must be finite numbers in [0, 1].' }]);
      }
    }
    return validResult([]);
  },
  scoreAnswer(def, key, ans, maxMarks, negativeMarks, manualMarks) {
    const manual = applyManualOverride(manualMarks, maxMarks);
    if (manual) return manual;
    if (!isPlainObject(ans) || !Array.isArray(ans.points) || ans.points.length === 0) return unattemptedScore(maxMarks);
    const targets = (Array.isArray(key.targets) ? key.targets : []).filter(isPlainObject);
    if (targets.length === 0) return unattemptedScore(maxMarks);
    const maxClicks =
      isFiniteNumber(def.maxClicks) && def.maxClicks >= 1
        ? Math.floor(def.maxClicks)
        : Math.max(1, targets.length);
    const clicks = ans.points
      .filter((p): p is Point2D => isPlainObject(p) && isFiniteNumber(p.x) && isFiniteNumber(p.y))
      .slice(0, maxClicks);
    const hitIds: string[] = [];
    for (const t of targets) {
      if (clicks.some((pt) => pointInHotspotTarget(pt, t))) hitIds.push(String(t.id ?? hitIds.length));
    }
    const ratio = hitIds.length / targets.length;
    const isCorrect = hitIds.length === targets.length;
    const partial = def.partialCredit !== false;
    return {
      attempted: true,
      isCorrect,
      marksAwarded: isCorrect ? round2(maxMarks) : partial ? round2(maxMarks * ratio) : safeNeg(negativeMarks),
      maxMarks: round2(maxMarks),
      ratio: round2(ratio),
      breakdown: {
        hitTargets: hitIds,
        totalTargets: targets.length,
        clicksUsed: clicks.length,
        maxClicks,
        clicksTruncated: ans.points.length > maxClicks,
      },
    };
  },
  stripForStudent(def) {
    return {
      prompt: def.prompt ?? '',
      imageUrl: isSafeMediaRef(def.imageUrl) ? def.imageUrl : '',
      maxClicks: def.maxClicks ?? 1,
    };
  },
  toReviewView(def, key, ans, score) {
    return { definition: def, targets: key.targets, studentAnswer: ans, score };
  },
};

export const labelDiagramSpec: ExtendedQuestionTypeSpec = {
  type: 'label_diagram',
  label: 'Label the Diagram',
  shortLabel: 'Label',
  category: 'interactive',
  checklistIds: ['B4.02'],
  description: 'Assign labels from a pool to normalized anchor drop zones on a diagram.',
  publishable: false,
  supportsPartialCredit: true,
  supportsNegativeMarks: true,
  supportsManualMarking: true,
  requiresExternalRuntime: false,
  answerSchemaSpec: {
    summary: 'Map of anchor zone id to chosen label string.',
    fields: [{ name: 'placements', type: 'object', required: true, description: 'Record<zoneId, label>' }],
    exampleJson: { placements: { z1: 'Nucleus', z2: 'Mitochondria' } },
  },
  sampleDefinition: {
    prompt: 'Drag each organelle label onto its numbered anchor on the cell diagram.',
    imageUrl: '/assets/samples/cell.svg',
    zones: [
      { id: 'z1', x: 0.5, y: 0.5 },
      { id: 'z2', x: 0.3, y: 0.65 },
    ],
    labels: ['Nucleus', 'Mitochondria', 'Ribosome'],
    partialCredit: true,
  },
  sampleAnswerKey: { placements: { z1: 'Nucleus', z2: 'Mitochondria' } },
  sampleStudentAnswer: { placements: { z1: 'Nucleus', z2: 'Mitochondria' } },
  validateDefinition(def, key) {
    const issues: ValidationIssue[] = [];
    if (!isPlainObject(def)) return validResult([{ path: 'definition', message: 'Definition must be an object.' }]);
    if (!Array.isArray(def.zones) || def.zones.length === 0) issues.push({ path: 'definition.zones', message: 'Provide at least one drop zone.' });
    if (!Array.isArray(def.labels) || def.labels.length < 2) issues.push({ path: 'definition.labels', message: 'Provide at least 2 labels.' });
    if (key !== undefined && (!isPlainObject(key) || !isPlainObject(key.placements))) {
      issues.push({ path: 'answerKey.placements', message: 'placements object is required.' });
    }
    return validResult(issues);
  },
  validateAnswer(ans) {
    if (!isPlainObject(ans) || !isPlainObject(ans.placements)) {
      return validResult([{ path: 'placements', message: 'placements object is required.' }]);
    }
    return validResult([]);
  },
  scoreAnswer(def, key, ans, maxMarks, negativeMarks, manualMarks) {
    const manual = applyManualOverride(manualMarks, maxMarks);
    if (manual) return manual;
    if (!isPlainObject(ans) || !isPlainObject(ans.placements) || Object.keys(ans.placements).length === 0) {
      return unattemptedScore(maxMarks);
    }
    const expected = isPlainObject(key.placements) ? key.placements : {};
    const zones = Object.keys(expected);
    if (zones.length === 0) return unattemptedScore(maxMarks);
    let ok = 0;
    for (const z of zones) {
      if (normalizeSimpleText(String(ans.placements[z] ?? ''), false) === normalizeSimpleText(String(expected[z]), false)) {
        ok++;
      }
    }
    const ratio = ok / zones.length;
    const partial = def.partialCredit !== false;
    return {
      attempted: true,
      isCorrect: ok === zones.length,
      marksAwarded: ok === zones.length ? round2(maxMarks) : partial ? round2(maxMarks * ratio) : safeNeg(negativeMarks),
      maxMarks: round2(maxMarks),
      ratio: round2(ratio),
      breakdown: { correctZones: ok, totalZones: zones.length },
    };
  },
  stripForStudent(def) {
    return {
      prompt: def.prompt ?? '',
      imageUrl: isSafeMediaRef(def.imageUrl) ? def.imageUrl : null,
      zones: Array.isArray(def.zones) ? def.zones : [],
      labels: Array.isArray(def.labels) ? def.labels : [],
    };
  },
  toReviewView(def, key, ans, score) {
    return { definition: def, expectedPlacements: key.placements, studentAnswer: ans, score };
  },
};

export const dragDropSpec: ExtendedQuestionTypeSpec = {
  type: 'drag_drop',
  label: 'Drag & Drop Categorization',
  shortLabel: 'Drag/Drop',
  category: 'interactive',
  checklistIds: ['B4.03'],
  description: 'Categorize draggable items into target buckets or slots with partial credit.',
  publishable: false,
  supportsPartialCredit: true,
  supportsNegativeMarks: true,
  supportsManualMarking: true,
  requiresExternalRuntime: false,
  answerSchemaSpec: {
    summary: 'Map of bucket id to array of placed item ids.',
    fields: [{ name: 'buckets', type: 'object', required: true, description: 'Record<bucketId, string[]>' }],
    exampleJson: { buckets: { supervised: ['i1', 'i2'], unsupervised: ['i3'] } },
  },
  sampleDefinition: {
    prompt: 'Sort each ML algorithm into Supervised or Unsupervised learning.',
    items: [
      { id: 'i1', text: 'Linear Regression' },
      { id: 'i2', text: 'Decision Tree' },
      { id: 'i3', text: 'K-Means Clustering' },
    ],
    buckets: [
      { id: 'supervised', label: 'Supervised' },
      { id: 'unsupervised', label: 'Unsupervised' },
    ],
    partialCredit: true,
  },
  sampleAnswerKey: { buckets: { supervised: ['i1', 'i2'], unsupervised: ['i3'] } },
  sampleStudentAnswer: { buckets: { supervised: ['i1', 'i2'], unsupervised: ['i3'] } },
  validateDefinition(def, key) {
    const issues: ValidationIssue[] = [];
    if (!isPlainObject(def)) return validResult([{ path: 'definition', message: 'Definition must be an object.' }]);
    if (!Array.isArray(def.items) || def.items.length < 2) issues.push({ path: 'definition.items', message: 'Provide at least 2 draggable items.' });
    if (!Array.isArray(def.buckets) || def.buckets.length < 2) issues.push({ path: 'definition.buckets', message: 'Provide at least 2 buckets.' });
    if (key !== undefined && (!isPlainObject(key) || !isPlainObject(key.buckets))) {
      issues.push({ path: 'answerKey.buckets', message: 'buckets map is required.' });
    }
    return validResult(issues);
  },
  validateAnswer(ans) {
    if (!isPlainObject(ans) || !isPlainObject(ans.buckets)) {
      return validResult([{ path: 'buckets', message: 'buckets map is required.' }]);
    }
    return validResult([]);
  },
  scoreAnswer(def, key, ans, maxMarks, negativeMarks, manualMarks) {
    const manual = applyManualOverride(manualMarks, maxMarks);
    if (manual) return manual;
    if (!isPlainObject(ans) || !isPlainObject(ans.buckets) || Object.keys(ans.buckets).length === 0) {
      return unattemptedScore(maxMarks);
    }
    const expBuckets = isPlainObject(key.buckets) ? key.buckets : {};
    const expItemToBucket = new Map<string, string>();
    for (const [bid, items] of Object.entries(expBuckets)) {
      if (Array.isArray(items)) items.forEach((it) => expItemToBucket.set(String(it), bid));
    }
    const gotItemToBucket = new Map<string, string>();
    for (const [bid, items] of Object.entries(ans.buckets)) {
      if (Array.isArray(items)) items.forEach((it) => gotItemToBucket.set(String(it), bid));
    }
    if (expItemToBucket.size === 0) return unattemptedScore(maxMarks);
    let ok = 0;
    for (const [itemId, bucketId] of expItemToBucket) {
      if (gotItemToBucket.get(itemId) === bucketId) ok++;
    }
    const ratio = ok / expItemToBucket.size;
    const isCorrect = ok === expItemToBucket.size;
    const partial = def.partialCredit !== false;
    return {
      attempted: true,
      isCorrect,
      marksAwarded: isCorrect ? round2(maxMarks) : partial ? round2(maxMarks * ratio) : safeNeg(negativeMarks),
      maxMarks: round2(maxMarks),
      ratio: round2(ratio),
      breakdown: { correctItems: ok, totalItems: expItemToBucket.size },
    };
  },
  stripForStudent(def) {
    return {
      prompt: def.prompt ?? '',
      items: Array.isArray(def.items) ? def.items : [],
      buckets: Array.isArray(def.buckets) ? def.buckets : [],
    };
  },
  toReviewView(def, key, ans, score) {
    return { definition: def, expectedBuckets: key.buckets, studentAnswer: ans, score };
  },
};

export const graphPlottingSpec: ExtendedQuestionTypeSpec = {
  type: 'graph_plotting',
  label: 'Graph Plotting (Coordinates)',
  shortLabel: 'Graph',
  category: 'interactive',
  checklistIds: ['B4.04'],
  description: 'Plot coordinate points or curve sample points checked with Euclidean/y-tolerance.',
  publishable: false,
  supportsPartialCredit: true,
  supportsNegativeMarks: false,
  supportsManualMarking: true,
  requiresExternalRuntime: false,
  answerSchemaSpec: {
    summary: 'Array of plotted {x, y} coordinate points.',
    fields: [{ name: 'points', type: 'array', required: true, description: 'Array<{x: number, y: number}>' }],
    exampleJson: { points: [{ x: 0, y: 1 }, { x: 2, y: 5 }] },
  },
  sampleDefinition: {
    prompt: 'Plot the two points on $y = 2x + 1$ at $x = 0$ and $x = 2$.',
    xMin: -5,
    xMax: 5,
    yMin: -5,
    yMax: 10,
    tolerance: 0.25,
    mode: 'points',
  },
  sampleAnswerKey: {
    expectedPoints: [
      { x: 0, y: 1 },
      { x: 2, y: 5 },
    ],
    tolerance: 0.25,
  },
  sampleStudentAnswer: { points: [{ x: 2.05, y: 4.95 }, { x: 0, y: 1.1 }] },
  validateDefinition(def, key) {
    const issues: ValidationIssue[] = [];
    if (!isPlainObject(def)) return validResult([{ path: 'definition', message: 'Definition must be an object.' }]);
    if (isFiniteNumber(def.xMin) && isFiniteNumber(def.xMax) && def.xMin >= def.xMax) {
      issues.push({ path: 'definition.xMax', message: 'xMax must be greater than xMin.' });
    }
    if (isFiniteNumber(def.yMin) && isFiniteNumber(def.yMax) && def.yMin >= def.yMax) {
      issues.push({ path: 'definition.yMax', message: 'yMax must be greater than yMin.' });
    }
    if (key !== undefined) {
      const pts = isPlainObject(key) && Array.isArray(key.expectedPoints) ? key.expectedPoints : [];
      const hasCurve = isPlainObject(key) && typeof key.curveExpr === 'string' && key.curveExpr.trim().length > 0;
      if (pts.length === 0 && !hasCurve) {
        issues.push({ path: 'answerKey.expectedPoints', message: 'Provide expectedPoints[] or curveExpr.' });
      }
    }
    return validResult(issues);
  },
  validateAnswer(ans) {
    if (!isPlainObject(ans) || !Array.isArray(ans.points) || ans.points.length === 0) {
      return validResult([{ path: 'points', message: 'Provide at least one plotted point.' }]);
    }
    if (ans.points.some((p) => !isPlainObject(p) || !isFiniteNumber(p.x) || !isFiniteNumber(p.y))) {
      return validResult([{ path: 'points', message: 'Each point must have finite numeric x and y.' }]);
    }
    return validResult([]);
  },
  scoreAnswer(def, key, ans, maxMarks, _neg, manualMarks) {
    const manual = applyManualOverride(manualMarks, maxMarks);
    if (manual) return manual;
    if (!isPlainObject(ans) || !Array.isArray(ans.points) || ans.points.length === 0) return unattemptedScore(maxMarks);
    const tol = isFiniteNumber(key.tolerance) ? key.tolerance : isFiniteNumber(def.tolerance) ? def.tolerance : 0.2;
    const given = ans.points.filter((p): p is Point2D => isPlainObject(p) && isFiniteNumber(p.x) && isFiniteNumber(p.y));

    if (typeof key.curveExpr === 'string' && key.curveExpr.trim()) {
      const minDistinct =
        isFiniteNumber(def.minPoints) && def.minPoints >= 1 ? Math.ceil(def.minPoints) : 2;
      const distinctX = new Set(given.map((p) => Math.round(p.x * 1e6)));
      if (distinctX.size < minDistinct) {
        return {
          attempted: true,
          isCorrect: false,
          marksAwarded: 0,
          maxMarks: round2(maxMarks),
          ratio: 0,
          feedback: `Plot at least ${minDistinct} points with distinct x-values.`,
          breakdown: { distinctXCount: distinctX.size, minDistinctX: minDistinct, totalPlotted: given.length, tolerance: tol },
        };
      }
      let ok = 0;
      for (const p of given) {
        const res = evaluateSafeMath(key.curveExpr, { x: p.x });
        if (res.ok && res.value !== undefined && Math.abs(p.y - res.value) <= tol + 1e-9) ok++;
      }
      const ratio = given.length > 0 ? ok / given.length : 0;
      return {
        attempted: true,
        isCorrect: ok === given.length,
        marksAwarded: round2(maxMarks * ratio),
        maxMarks: round2(maxMarks),
        ratio: round2(ratio),
        breakdown: { onCurve: ok, totalPlotted: given.length, distinctXCount: distinctX.size, tolerance: tol },
      };
    }

    const expected = (Array.isArray(key.expectedPoints) ? key.expectedPoints : []).filter(
      (p): p is Point2D => isPlainObject(p) && isFiniteNumber(p.x) && isFiniteNumber(p.y)
    );
    if (expected.length === 0) return unattemptedScore(maxMarks);
    const used = new Set<number>();
    let matched = 0;
    for (const exp of expected) {
      const idx = given.findIndex((g, gi) => !used.has(gi) && Math.hypot(g.x - exp.x, g.y - exp.y) <= tol + 1e-9);
      if (idx >= 0) {
        used.add(idx);
        matched++;
      }
    }
    const ratio = matched / expected.length;
    return {
      attempted: true,
      isCorrect: matched === expected.length,
      marksAwarded: round2(maxMarks * ratio),
      maxMarks: round2(maxMarks),
      ratio: round2(ratio),
      breakdown: { matched, totalExpected: expected.length, tolerance: tol },
    };
  },
  stripForStudent(def) {
    return {
      prompt: def.prompt ?? '',
      xMin: def.xMin ?? -10,
      xMax: def.xMax ?? 10,
      yMin: def.yMin ?? -10,
      yMax: def.yMax ?? 10,
      mode: def.mode ?? 'points',
    };
  },
  toReviewView(def, key, ans, score) {
    return { definition: def, expectedPoints: key.expectedPoints ?? [], curveExpr: key.curveExpr ?? null, studentAnswer: ans, score };
  },
};

/** Normalizes LaTeX / symbolic expressions into a comparable canonical math string (zero eval). */
export function canonicalizeEquation(raw: string): string {
  let s = raw.normalize('NFKC').trim();
  // Strip surrounding math delimiters
  s = s.replace(/^\$\$|\$\$$/g, '').replace(/^\$|\$$/g, '').replace(/^\\\(|\\\)$/g, '');
  // Common LaTeX commands -> ASCII operators
  s = s
    .replace(/\\left|\\right/g, '')
    .replace(/\\cdot|\\times/g, '*')
    .replace(/\\div/g, '/')
    .replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, '(($1)/($2))')
    .replace(/\\sqrt\{([^{}]+)\}/g, 'sqrt($1)')
    .replace(/\^\{([^{}]+)\}/g, '^($1)')
    .replace(/\\pi/g, 'pi')
    .replace(/\\([a-zA-Z]+)/g, '$1')
    .replace(/\s+/g, '')
    .toLowerCase();
  // Insert explicit multiplication: 2x -> 2*x, )x -> )*x, )( -> )*(
  s = s
    .replace(/(\d)([a-z(])/g, '$1*$2')
    .replace(/(\))([a-z0-9(])/g, '$1*$2');
  return s;
}

function checkSymbolicEquivalence(a: string, b: string, vars: string[]): boolean {
  const ca = canonicalizeEquation(a);
  const cb = canonicalizeEquation(b);
  if (ca === cb) return true;
  // Probe equations separated by "=" by checking LHS - RHS equivalence
  const splitEq = (expr: string) => {
    const parts = expr.split('=');
    return parts.length === 2 ? `(${parts[0]})-(${parts[1]})` : expr;
  };
  const ea = splitEq(ca);
  const eb = splitEq(cb);
  if (ea === eb) return true;

  // Deterministic multi-point numeric check via safeMath (ZERO eval)
  const samples = [1.3, 2.7, 3.1, -1.4, 4.2];
  let validProbes = 0;
  for (const t of samples) {
    const env: Record<string, number> = {};
    vars.forEach((v, i) => {
      env[v] = t + i * 0.73;
    });
    const ra = evaluateSafeMath(ea, env);
    const rb = evaluateSafeMath(eb, env);
    if (ra.ok && rb.ok && ra.value !== undefined && rb.value !== undefined) {
      validProbes++;
      const scale = Math.max(1, Math.abs(ra.value), Math.abs(rb.value));
      if (Math.abs(ra.value - rb.value) > 1e-4 * scale) return false;
    }
  }
  return validProbes >= 3;
}

export const equationEditorSpec: ExtendedQuestionTypeSpec = {
  type: 'equation_editor',
  label: 'Equation Editor (Symbolic)',
  shortLabel: 'Equation',
  category: 'interactive',
  checklistIds: ['B4.05'],
  description: 'LaTeX/algebraic expression normalized and compared symbolically & numerically (no eval).',
  publishable: false,
  supportsPartialCredit: false,
  supportsNegativeMarks: false,
  supportsManualMarking: true,
  requiresExternalRuntime: false,
  answerSchemaSpec: {
    summary: 'LaTeX or algebraic equation string.',
    fields: [{ name: 'latex', type: 'string', required: true, description: 'Mathematical expression' }],
    exampleJson: { latex: '(x + 1)^2' },
  },
  sampleDefinition: {
    prompt: 'Write an expression equivalent to $x^2 + 2x + 1$.',
    variables: ['x'],
  },
  sampleAnswerKey: { expected: 'x^2 + 2*x + 1', variables: ['x'] },
  sampleStudentAnswer: { latex: '(x+1)^2' },
  validateDefinition(def, key) {
    const issues: ValidationIssue[] = [];
    if (!isPlainObject(def)) return validResult([{ path: 'definition', message: 'Definition must be an object.' }]);
    if (!asNonEmptyString(def.prompt)) issues.push({ path: 'definition.prompt', message: 'Prompt is required.' });
    if (key !== undefined && (!isPlainObject(key) || !asNonEmptyString(key.expected))) {
      issues.push({ path: 'answerKey.expected', message: 'Expected equation is required.' });
    }
    return validResult(issues);
  },
  validateAnswer(ans) {
    if (!isPlainObject(ans) || !asNonEmptyString(ans.latex)) {
      return validResult([{ path: 'latex', message: 'Equation string is required.' }]);
    }
    return validResult([]);
  },
  scoreAnswer(def, key, ans, maxMarks, _neg, manualMarks) {
    const manual = applyManualOverride(manualMarks, maxMarks);
    if (manual) return manual;
    const raw = isPlainObject(ans) ? asNonEmptyString(ans.latex) : null;
    if (!raw) return unattemptedScore(maxMarks);
    const expected = String(key.expected ?? '');
    const vars = Array.isArray(key.variables)
      ? key.variables.map(String)
      : Array.isArray(def.variables)
        ? def.variables.map(String)
        : ['x'];
    const ok = checkSymbolicEquivalence(raw, expected, vars);
    return {
      attempted: true,
      isCorrect: ok,
      marksAwarded: ok ? round2(maxMarks) : 0,
      maxMarks: round2(maxMarks),
      ratio: ok ? 1 : 0,
      breakdown: { canonicalGiven: canonicalizeEquation(raw), canonicalExpected: canonicalizeEquation(expected) },
    };
  },
  stripForStudent(def) {
    return {
      prompt: def.prompt ?? '',
      variables: Array.isArray(def.variables) ? def.variables : ['x'],
    };
  },
  toReviewView(def, key, ans, score) {
    return { definition: def, expected: key.expected, studentAnswer: ans, score };
  },
};

type GateType = 'AND' | 'OR' | 'NOT' | 'NAND' | 'NOR' | 'XOR' | 'XNOR' | 'BUF';

interface CircuitGate {
  id: string;
  type: GateType;
  inputs: string[];
}

export function evaluateCircuitTruthTable(
  gates: CircuitGate[],
  inputNames: string[],
  outputNode: string
): { ok: boolean; table?: Array<{ inputs: Record<string, number>; output: number }>; error?: string } {
  if (inputNames.length > 5) return { ok: false, error: 'Maximum 5 circuit inputs supported (32 rows).' };
  const gateMap = new Map(gates.map((g) => [g.id, g]));

  function evalNode(nodeId: string, env: Map<string, number>, visiting: Set<string>): number {
    if (env.has(nodeId)) return env.get(nodeId)!;
    if (visiting.has(nodeId)) throw new Error(`Cycle detected at node "${nodeId}".`);
    const g = gateMap.get(nodeId);
    if (!g) throw new Error(`Unknown circuit node "${nodeId}".`);
    visiting.add(nodeId);
    const vals = g.inputs.map((inp) => evalNode(inp, env, visiting));
    visiting.delete(nodeId);
    let out = 0;
    switch (g.type) {
      case 'AND':
        out = vals.length > 0 && vals.every((v) => v === 1) ? 1 : 0;
        break;
      case 'OR':
        out = vals.some((v) => v === 1) ? 1 : 0;
        break;
      case 'NOT':
        out = vals[0] === 1 ? 0 : 1;
        break;
      case 'BUF':
        out = vals[0] === 1 ? 1 : 0;
        break;
      case 'NAND':
        out = vals.length > 0 && vals.every((v) => v === 1) ? 0 : 1;
        break;
      case 'NOR':
        out = vals.some((v) => v === 1) ? 0 : 1;
        break;
      case 'XOR':
        out = vals.reduce((acc, v) => acc ^ (v & 1), 0);
        break;
      case 'XNOR':
        out = vals.reduce((acc, v) => acc ^ (v & 1), 0) === 0 ? 1 : 0;
        break;
      default:
        throw new Error(`Unsupported gate type "${String(g.type)}".`);
    }
    env.set(nodeId, out);
    return out;
  }

  try {
    const rows: Array<{ inputs: Record<string, number>; output: number }> = [];
    const total = 1 << inputNames.length;
    for (let mask = 0; mask < total; mask++) {
      const env = new Map<string, number>();
      const rec: Record<string, number> = {};
      inputNames.forEach((name, idx) => {
        const bit = (mask >> (inputNames.length - 1 - idx)) & 1;
        env.set(name, bit);
        rec[name] = bit;
      });
      const output = evalNode(outputNode, env, new Set());
      rows.push({ inputs: rec, output });
    }
    return { ok: true, table: rows };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Circuit evaluation failed.' };
  }
}

export const circuitSimulationSpec: ExtendedQuestionTypeSpec = {
  type: 'circuit_simulation',
  label: 'Circuit Simulation (Logic / RC)',
  shortLabel: 'Circuit',
  category: 'interactive',
  checklistIds: ['B4.06'],
  description: 'Build a logic-gate netlist verified by exhaustive truth table (or verify RC time constant τ = R·C).',
  publishable: false,
  supportsPartialCredit: true,
  supportsNegativeMarks: false,
  supportsManualMarking: true,
  requiresExternalRuntime: false,
  answerSchemaSpec: {
    summary: 'Logic gate netlist (gates + outputNode) OR RC circuit numeric time constant.',
    fields: [
      { name: 'gates', type: 'array', required: false, description: 'Array<{id, type, inputs[]}>' },
      { name: 'outputNode', type: 'string', required: false, description: 'Target output node id' },
      { name: 'tauSeconds', type: 'number', required: false, description: 'For RC mode: τ = R * C' },
    ],
    exampleJson: { gates: [{ id: 'g1', type: 'XOR', inputs: ['A', 'B'] }], outputNode: 'g1' },
  },
  sampleDefinition: {
    prompt: 'Build a logic gate circuit equivalent to A XOR B using inputs A and B.',
    mode: 'logic',
    inputs: ['A', 'B'],
  },
  sampleAnswerKey: {
    mode: 'logic',
    inputs: ['A', 'B'],
    expectedOutputs: [0, 1, 1, 0],
  },
  sampleStudentAnswer: {
    gates: [
      { id: 'nA', type: 'NOT', inputs: ['A'] },
      { id: 'nB', type: 'NOT', inputs: ['B'] },
      { id: 't1', type: 'AND', inputs: ['A', 'nB'] },
      { id: 't2', type: 'AND', inputs: ['nA', 'B'] },
      { id: 'out', type: 'OR', inputs: ['t1', 't2'] },
    ],
    outputNode: 'out',
  },
  validateDefinition(def, key) {
    const issues: ValidationIssue[] = [];
    if (!isPlainObject(def)) return validResult([{ path: 'definition', message: 'Definition must be an object.' }]);
    if (!asNonEmptyString(def.prompt)) issues.push({ path: 'definition.prompt', message: 'Prompt is required.' });
    if (key !== undefined) {
      if (!isPlainObject(key)) issues.push({ path: 'answerKey', message: 'answerKey object is required.' });
      else if (def.mode === 'rc') {
        if (!isFiniteNumber(key.resistanceOhm) || !isFiniteNumber(key.capacitanceFarad)) {
          issues.push({ path: 'answerKey', message: 'RC mode needs resistanceOhm and capacitanceFarad.' });
        }
      } else if (!Array.isArray(key.expectedOutputs) || key.expectedOutputs.length === 0) {
        issues.push({ path: 'answerKey.expectedOutputs', message: 'Provide truth-table expectedOutputs array.' });
      }
    }
    return validResult(issues);
  },
  validateAnswer(ans, def) {
    if (!isPlainObject(ans)) return validResult([{ path: 'answer', message: 'Answer must be an object.' }]);
    if (isPlainObject(def) && def.mode === 'rc') {
      if (!isFiniteNumber(ans.tauSeconds)) return validResult([{ path: 'tauSeconds', message: 'tauSeconds number required.' }]);
      return validResult([]);
    }
    if (!Array.isArray(ans.gates) || ans.gates.length === 0 || !asNonEmptyString(ans.outputNode)) {
      return validResult([{ path: 'gates', message: 'Provide gates[] and outputNode.' }]);
    }
    return validResult([]);
  },
  scoreAnswer(def, key, ans, maxMarks, _neg, manualMarks) {
    const manual = applyManualOverride(manualMarks, maxMarks);
    if (manual) return manual;
    if (!isPlainObject(ans)) return unattemptedScore(maxMarks);
    if (def.mode === 'rc' || key.mode === 'rc') {
      if (!isFiniteNumber(ans.tauSeconds)) return unattemptedScore(maxMarks);
      const expected = Number(key.resistanceOhm) * Number(key.capacitanceFarad);
      const tol = isFiniteNumber(key.tolerance) ? key.tolerance : expected * 0.01;
      const ok = Math.abs(ans.tauSeconds - expected) <= tol + 1e-12;
      return {
        attempted: true,
        isCorrect: ok,
        marksAwarded: ok ? round2(maxMarks) : 0,
        maxMarks: round2(maxMarks),
        ratio: ok ? 1 : 0,
        breakdown: { expectedTau: expected, givenTau: ans.tauSeconds },
      };
    }
    if (!Array.isArray(ans.gates) || !asNonEmptyString(ans.outputNode)) return unattemptedScore(maxMarks);
    const inputNames = Array.isArray(key.inputs) ? key.inputs.map(String) : Array.isArray(def.inputs) ? def.inputs.map(String) : ['A', 'B'];
    const evalRes = evaluateCircuitTruthTable(ans.gates as CircuitGate[], inputNames, String(ans.outputNode));
    if (!evalRes.ok || !evalRes.table) {
      return {
        attempted: true,
        isCorrect: false,
        marksAwarded: 0,
        maxMarks: round2(maxMarks),
        ratio: 0,
        feedback: evalRes.error ?? 'Invalid circuit netlist.',
      };
    }
    const expected = Array.isArray(key.expectedOutputs) ? key.expectedOutputs.map(Number) : [];
    const matched = evalRes.table.filter((r, i) => r.output === expected[i]).length;
    const ratio = expected.length > 0 ? matched / expected.length : 0;
    return {
      attempted: true,
      isCorrect: matched === expected.length,
      marksAwarded: round2(maxMarks * ratio),
      maxMarks: round2(maxMarks),
      ratio: round2(ratio),
      breakdown: { matchedRows: matched, totalRows: expected.length, truthTable: evalRes.table },
    };
  },
  stripForStudent(def) {
    return {
      prompt: def.prompt ?? '',
      mode: def.mode ?? 'logic',
      inputs: Array.isArray(def.inputs) ? def.inputs : ['A', 'B'],
      resistanceOhm: def.mode === 'rc' ? def.resistanceOhm : undefined,
      capacitanceFarad: def.mode === 'rc' ? def.capacitanceFarad : undefined,
    };
  },
  toReviewView(def, key, ans, score) {
    return { definition: def, expected: key, studentAnswer: ans, score };
  },
};

export const mapMarkingSpec: ExtendedQuestionTypeSpec = {
  type: 'map_marking',
  label: 'Map Marking',
  shortLabel: 'Map',
  category: 'interactive',
  checklistIds: ['B4.07'],
  description: 'Place named pins onto normalized [0..1] map coordinates checked by radius/polygon tolerance.',
  publishable: false,
  supportsPartialCredit: true,
  supportsNegativeMarks: false,
  supportsManualMarking: true,
  requiresExternalRuntime: false,
  answerSchemaSpec: {
    summary: 'Map of marker label id to normalized {x, y} pin.',
    fields: [{ name: 'pins', type: 'object', required: true, description: 'Record<pinId, {x: number, y: number}>' }],
    exampleJson: { pins: { p1: { x: 0.4, y: 0.6 } } },
  },
  sampleDefinition: {
    prompt: 'Pin the capital city marker on the provided map.',
    mapUrl: '/assets/samples/india-outline.svg',
    markers: [{ id: 'p1', label: 'New Delhi' }],
  },
  sampleAnswerKey: {
    targets: { p1: { shape: 'circle', cx: 0.36, cy: 0.3, r: 0.06 } },
  },
  sampleStudentAnswer: { pins: { p1: { x: 0.37, y: 0.31 } } },
  validateDefinition(def, key) {
    const issues: ValidationIssue[] = [];
    if (!isPlainObject(def)) return validResult([{ path: 'definition', message: 'Definition must be an object.' }]);
    if (!isSafeMediaRef(def.mapUrl)) issues.push({ path: 'definition.mapUrl', message: 'mapUrl must be a safe http(s) URL or relative path.' });
    if (key !== undefined && (!isPlainObject(key) || !isPlainObject(key.targets))) {
      issues.push({ path: 'answerKey.targets', message: 'targets map is required.' });
    }
    return validResult(issues);
  },
  validateAnswer(ans) {
    if (!isPlainObject(ans) || !isPlainObject(ans.pins)) return validResult([{ path: 'pins', message: 'pins object is required.' }]);
    return validResult([]);
  },
  scoreAnswer(_def, key, ans, maxMarks, _neg, manualMarks) {
    const manual = applyManualOverride(manualMarks, maxMarks);
    if (manual) return manual;
    if (!isPlainObject(ans) || !isPlainObject(ans.pins) || Object.keys(ans.pins).length === 0) {
      return unattemptedScore(maxMarks);
    }
    const targets = isPlainObject(key.targets) ? key.targets : {};
    const ids = Object.keys(targets);
    if (ids.length === 0) return unattemptedScore(maxMarks);
    let hit = 0;
    for (const id of ids) {
      const pt = ans.pins[id];
      const target = targets[id];
      if (isPlainObject(pt) && isFiniteNumber(pt.x) && isFiniteNumber(pt.y) && isPlainObject(target)) {
        if (pointInHotspotTarget({ x: pt.x, y: pt.y }, target)) hit++;
      }
    }
    const ratio = hit / ids.length;
    return {
      attempted: true,
      isCorrect: hit === ids.length,
      marksAwarded: round2(maxMarks * ratio),
      maxMarks: round2(maxMarks),
      ratio: round2(ratio),
      breakdown: { hitPins: hit, totalPins: ids.length },
    };
  },
  stripForStudent(def) {
    return {
      prompt: def.prompt ?? '',
      mapUrl: isSafeMediaRef(def.mapUrl) ? def.mapUrl : '',
      markers: Array.isArray(def.markers) ? def.markers : [],
    };
  },
  toReviewView(def, key, ans, score) {
    return { definition: def, targets: key.targets, studentAnswer: ans, score };
  },
};

export const caseStudySpec: ExtendedQuestionTypeSpec = {
  type: 'case_study',
  label: 'Case Study (Multi-Part)',
  shortLabel: 'Case',
  category: 'interactive',
  checklistIds: ['B4.09'],
  description: 'Multi-part container referencing question_groups stimulus with weighted sub-part scoring metadata.',
  publishable: false,
  supportsPartialCredit: true,
  supportsNegativeMarks: false,
  supportsManualMarking: true,
  requiresExternalRuntime: false,
  answerSchemaSpec: {
    summary: 'Map of sub-part id to its answer payload.',
    fields: [{ name: 'parts', type: 'object', required: true, description: 'Record<partId, unknown>' }],
    exampleJson: { parts: { q1: 'scalability', q2: 'sharding' } },
  },
  sampleDefinition: {
    prompt: 'Read the linked case study passage and answer all sub-parts.',
    questionGroupId: null,
    passageSummary: 'An e-commerce platform experiences 10× traffic spikes during flash sales.',
    parts: [
      { id: 'q1', label: 'Primary bottleneck', maxMarks: 2 },
      { id: 'q2', label: 'Recommended mitigation', maxMarks: 3 },
    ],
  },
  sampleAnswerKey: {
    partRubrics: {
      q1: { keywords: ['database', 'read', 'latency'] },
      q2: { keywords: ['cache', 'replica', 'queue'] },
    },
  },
  sampleStudentAnswer: { parts: { q1: 'Database read latency spikes under load.', q2: 'Add Redis cache and read replicas.' } },
  validateDefinition(def) {
    const issues: ValidationIssue[] = [];
    if (!isPlainObject(def)) return validResult([{ path: 'definition', message: 'Definition must be an object.' }]);
    if (!Array.isArray(def.parts) || def.parts.length === 0) {
      issues.push({ path: 'definition.parts', message: 'Case study needs at least one sub-part.' });
    }
    return validResult(issues);
  },
  validateAnswer(ans) {
    if (!isPlainObject(ans) || !isPlainObject(ans.parts)) {
      return validResult([{ path: 'parts', message: 'parts object is required.' }]);
    }
    return validResult([]);
  },
  scoreAnswer(def, key, ans, maxMarks, _neg, manualMarks) {
    const manual = applyManualOverride(manualMarks, maxMarks);
    if (manual) return manual;
    if (!isPlainObject(ans) || !isPlainObject(ans.parts) || Object.keys(ans.parts).length === 0) {
      return unattemptedScore(maxMarks);
    }
    const parts = (Array.isArray(def.parts) ? def.parts : []).filter(isPlainObject);
    const rubrics = isPlainObject(key.partRubrics) ? key.partRubrics : {};
    let totalWeight = 0;
    let earnedWeight = 0;
    const perPart: Record<string, number> = {};
    for (const part of parts) {
      const pid = String(part.id ?? '');
      const w = isFiniteNumber(part.maxMarks) && part.maxMarks > 0 ? part.maxMarks : 1;
      totalWeight += w;
      const r = isPlainObject(rubrics[pid]) ? rubrics[pid] : {};
      const kws = Array.isArray(r.keywords) ? r.keywords.map(String) : [];
      const text = normalizeSimpleText(String(ans.parts[pid] ?? ''), false);
      if (kws.length > 0 && text) {
        const hits = kws.filter((k) => matchesKeywordBoundary(text, k)).length;
        const frac = hits / kws.length;
        earnedWeight += w * frac;
        perPart[pid] = round2(frac);
      } else {
        perPart[pid] = 0;
      }
    }
    const ratio = totalWeight > 0 ? earnedWeight / totalWeight : 0;
    return {
      attempted: true,
      isCorrect: ratio >= 0.999,
      marksAwarded: round2(maxMarks * ratio),
      maxMarks: round2(maxMarks),
      ratio: round2(ratio),
      breakdown: { perPart },
    };
  },
  stripForStudent(def) {
    return {
      prompt: def.prompt ?? '',
      questionGroupId: def.questionGroupId ?? null,
      passageSummary: def.passageSummary ?? '',
      parts: Array.isArray(def.parts) ? def.parts : [],
    };
  },
  toReviewView(def, key, ans, score) {
    return { definition: def, partRubrics: key.partRubrics ?? {}, studentAnswer: ans, score };
  },
};

export const spreadsheetTaskSpec: ExtendedQuestionTypeSpec = {
  type: 'spreadsheet_task',
  label: 'Spreadsheet Task (Safe Formulas)',
  shortLabel: 'Sheet',
  category: 'interactive',
  checklistIds: ['B4.10'],
  description: 'Cell-value & safe Excel-style formula evaluator (SUM/AVERAGE/MIN/MAX/COUNT/IF/ROUND) — zero eval().',
  publishable: false,
  supportsPartialCredit: true,
  supportsNegativeMarks: false,
  supportsManualMarking: true,
  requiresExternalRuntime: false,
  answerSchemaSpec: {
    summary: 'Map of cell references (e.g. "B4") to literal values or "=..." formulas.',
    fields: [{ name: 'cells', type: 'object', required: true, description: 'Record<cellRef, string | number>' }],
    exampleJson: { cells: { B4: '=SUM(B1:B3)', C4: '=AVERAGE(B1:B3)' } },
  },
  sampleDefinition: {
    prompt: 'Compute total sales in B4 and average sales in C4 using formulas referencing B1:B3.',
    initialCells: { A1: 'Jan', B1: 120, A2: 'Feb', B2: 180, A3: 'Mar', B3: 150, A4: 'Total' },
    lockedCells: ['A1', 'B1', 'A2', 'B2', 'A3', 'B3', 'A4'],
    targetCells: ['B4', 'C4'],
  },
  sampleAnswerKey: {
    expectations: {
      B4: { expectedValue: 450, tolerance: 0.01, requireFormula: true },
      C4: { expectedValue: 150, tolerance: 0.01, requireFormula: false },
    },
  },
  sampleStudentAnswer: { cells: { B4: '=SUM(B1:B3)', C4: '=AVERAGE(B1:B3)' } },
  validateDefinition(def, key) {
    const issues: ValidationIssue[] = [];
    if (!isPlainObject(def)) return validResult([{ path: 'definition', message: 'Definition must be an object.' }]);
    if (!isPlainObject(def.initialCells)) issues.push({ path: 'definition.initialCells', message: 'initialCells object is required.' });
    if (key !== undefined && (!isPlainObject(key) || !isPlainObject(key.expectations))) {
      issues.push({ path: 'answerKey.expectations', message: 'expectations map is required.' });
    }
    return validResult(issues);
  },
  validateAnswer(ans) {
    if (!isPlainObject(ans) || !isPlainObject(ans.cells)) {
      return validResult([{ path: 'cells', message: 'cells object is required.' }]);
    }
    return validResult([]);
  },
  scoreAnswer(def, key, ans, maxMarks, _neg, manualMarks) {
    const manual = applyManualOverride(manualMarks, maxMarks);
    if (manual) return manual;
    if (!isPlainObject(ans) || !isPlainObject(ans.cells) || Object.keys(ans.cells).length === 0) {
      return unattemptedScore(maxMarks);
    }
    // Locked cells from definition always override student edits so students cannot cheat inputs!
    const merged: Record<string, string | number | boolean> = {};
    const initial = isPlainObject(def.initialCells) ? def.initialCells : {};
    for (const [k, v] of Object.entries(initial)) {
      if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') merged[k.toUpperCase()] = v;
    }
    const locked = new Set((Array.isArray(def.lockedCells) ? def.lockedCells : []).map((c) => String(c).toUpperCase()));
    for (const [k, v] of Object.entries(ans.cells)) {
      const ref = k.toUpperCase();
      if (!locked.has(ref) && (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean')) {
        merged[ref] = v;
      }
    }

    const expectations = isPlainObject(key.expectations) ? key.expectations : {};
    const refs = Object.keys(expectations);
    if (refs.length === 0) return unattemptedScore(maxMarks);
    let passed = 0;
    const details: Record<string, { ok: boolean; evaluated: unknown; error?: string }> = {};
    for (const refRaw of refs) {
      const ref = refRaw.toUpperCase();
      const exp = isPlainObject(expectations[refRaw]) ? expectations[refRaw] : {};
      const studentRaw = merged[ref];
      if (exp.requireFormula && !(typeof studentRaw === 'string' && studentRaw.trim().startsWith('='))) {
        details[ref] = { ok: false, evaluated: studentRaw, error: 'Formula (=...) is required.' };
        continue;
      }
      const ev = evaluateSpreadsheetCell(merged, ref);
      if (!ev.ok) {
        details[ref] = { ok: false, evaluated: null, error: ev.error };
        continue;
      }
      let ok = false;
      if (isFiniteNumber(exp.expectedValue) && typeof ev.value === 'number') {
        const tol = isFiniteNumber(exp.tolerance) ? Math.max(0, exp.tolerance) : 1e-6;
        ok = Math.abs(ev.value - exp.expectedValue) <= tol + 1e-9;
      } else {
        ok = normalizeSimpleText(String(ev.value ?? ''), false) === normalizeSimpleText(String(exp.expectedValue ?? ''), false);
      }
      details[ref] = { ok, evaluated: ev.value };
      if (ok) passed++;
    }
    const ratio = passed / refs.length;
    return {
      attempted: true,
      isCorrect: passed === refs.length,
      marksAwarded: round2(maxMarks * ratio),
      maxMarks: round2(maxMarks),
      ratio: round2(ratio),
      breakdown: { passed, total: refs.length, cells: details },
    };
  },
  stripForStudent(def) {
    return {
      prompt: def.prompt ?? '',
      initialCells: def.initialCells ?? {},
      lockedCells: Array.isArray(def.lockedCells) ? def.lockedCells : [],
      targetCells: Array.isArray(def.targetCells) ? def.targetCells : [],
    };
  },
  toReviewView(def, key, ans, score) {
    return { definition: def, expectations: key.expectations, studentAnswer: ans, score };
  },
};

export const virtualLabSpec: ExtendedQuestionTypeSpec = {
  type: 'virtual_lab',
  label: 'Virtual Lab (Observation Table)',
  shortLabel: 'Lab',
  category: 'interactive',
  checklistIds: ['B4.11', 'B4.12'],
  description: 'Parameter/observation table spec verifying measured or derived values against tolerance bounds.',
  publishable: false,
  supportsPartialCredit: true,
  supportsNegativeMarks: false,
  supportsManualMarking: true,
  requiresExternalRuntime: false,
  answerSchemaSpec: {
    summary: 'Observation table row map keyed by trial id.',
    fields: [{ name: 'observations', type: 'array', required: true, description: 'Array<Record<colId, number | string>>' }],
    exampleJson: { observations: [{ trial: '1', voltage: 5, current: 0.5 }, { trial: '2', voltage: 10, current: 1.0 }] },
  },
  sampleDefinition: {
    prompt: 'Using Ohm’s Law ($V = I R$) with $R = 10\\Omega$, complete the current column.',
    parameters: { resistanceOhm: 10 },
    columns: [
      { id: 'trial', label: 'Trial', readOnly: true },
      { id: 'voltage', label: 'Voltage (V)', readOnly: true },
      { id: 'current', label: 'Current (A)', readOnly: false },
    ],
    seedRows: [
      { trial: '1', voltage: 5 },
      { trial: '2', voltage: 10 },
    ],
  },
  sampleAnswerKey: {
    expectedRows: [
      { current: { value: 0.5, tolerance: 0.02 } },
      { current: { value: 1.0, tolerance: 0.02 } },
    ],
  },
  sampleStudentAnswer: {
    observations: [
      { trial: '1', voltage: 5, current: 0.5 },
      { trial: '2', voltage: 10, current: 0.99 },
    ],
  },
  validateDefinition(def, key) {
    const issues: ValidationIssue[] = [];
    if (!isPlainObject(def)) return validResult([{ path: 'definition', message: 'Definition must be an object.' }]);
    if (!Array.isArray(def.columns) || def.columns.length === 0) issues.push({ path: 'definition.columns', message: 'Provide table columns.' });
    if (key !== undefined && (!isPlainObject(key) || !Array.isArray(key.expectedRows) || key.expectedRows.length === 0)) {
      issues.push({ path: 'answerKey.expectedRows', message: 'Provide expectedRows array.' });
    }
    return validResult(issues);
  },
  validateAnswer(ans) {
    if (!isPlainObject(ans) || !Array.isArray(ans.observations) || ans.observations.length === 0) {
      return validResult([{ path: 'observations', message: 'observations array is required.' }]);
    }
    return validResult([]);
  },
  scoreAnswer(_def, key, ans, maxMarks, _neg, manualMarks) {
    const manual = applyManualOverride(manualMarks, maxMarks);
    if (manual) return manual;
    if (!isPlainObject(ans) || !Array.isArray(ans.observations) || ans.observations.length === 0) {
      return unattemptedScore(maxMarks);
    }
    const expRows = (Array.isArray(key.expectedRows) ? key.expectedRows : []).filter(isPlainObject);
    let checks = 0;
    let passed = 0;
    for (let r = 0; r < expRows.length; r++) {
      const studentRow = isPlainObject(ans.observations[r]) ? ans.observations[r] : {};
      for (const [col, spec] of Object.entries(expRows[r])) {
        checks++;
        if (isPlainObject(spec) && isFiniteNumber(spec.value)) {
          const given = Number(studentRow[col]);
          const tol = isFiniteNumber(spec.tolerance) ? Math.max(0, spec.tolerance) : 0.01;
          if (Number.isFinite(given) && Math.abs(given - spec.value) <= tol + 1e-9) passed++;
        } else {
          const expStr = isPlainObject(spec) ? String(spec.value ?? '') : String(spec ?? '');
          if (normalizeSimpleText(String(studentRow[col] ?? ''), false) === normalizeSimpleText(expStr, false)) passed++;
        }
      }
    }
    const ratio = checks > 0 ? passed / checks : 0;
    return {
      attempted: true,
      isCorrect: checks > 0 && passed === checks,
      marksAwarded: round2(maxMarks * ratio),
      maxMarks: round2(maxMarks),
      ratio: round2(ratio),
      breakdown: { passedCells: passed, totalCells: checks },
    };
  },
  stripForStudent(def) {
    return {
      prompt: def.prompt ?? '',
      parameters: def.parameters ?? {},
      columns: Array.isArray(def.columns) ? def.columns : [],
      seedRows: Array.isArray(def.seedRows) ? def.seedRows : [],
    };
  },
  toReviewView(def, key, ans, score) {
    return { definition: def, expectedRows: key.expectedRows, studentAnswer: ans, score };
  },
};
