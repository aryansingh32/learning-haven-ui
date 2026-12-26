import { describe, expect, it } from 'vitest';
import {
  DEFAULT_EXAM_PREFS,
  EXAM_PREFS_STORAGE_KEY,
  evaluateExpression,
  loadExamPrefs,
  mergeOfflineBatch,
  mergeUnsyncedBackup,
  normalizeExamPrefs,
  saveExamPrefs,
  shouldIgnoreExamShortcut,
} from '@/components/exam';

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
  };
}

describe('safe recursive-descent calculator parser (mathExpr)', () => {
  it('evaluates basic arithmetic with operator precedence, parentheses, and unary minus', () => {
    expect(evaluateExpression('2 + 3 * 4', { mode: 'basic' })).toMatchObject({ ok: true, formatted: '14' });
    expect(evaluateExpression('(2 + 3) * 4', { mode: 'basic' })).toMatchObject({ ok: true, formatted: '20' });
    expect(evaluateExpression('-(5 - 2) * 3', { mode: 'basic' })).toMatchObject({ ok: true, formatted: '-9' });
    expect(evaluateExpression('10 ÷ 4 × 2', { mode: 'basic' })).toMatchObject({ ok: true, formatted: '5' });
    expect(evaluateExpression('10 % 3', { mode: 'basic' })).toMatchObject({ ok: true, formatted: '1' });
  });

  it('blocks scientific operators and functions in basic mode', () => {
    expect(evaluateExpression('2 ^ 3', { mode: 'basic' }).ok).toBe(false);
    expect(evaluateExpression('sin(30)', { mode: 'basic' }).ok).toBe(false);
    expect(evaluateExpression('5!', { mode: 'basic' }).ok).toBe(false);
  });

  it('evaluates scientific expressions in degrees and radians', () => {
    const sin30 = evaluateExpression('sin(30)', { mode: 'scientific', angleMode: 'deg' });
    expect(sin30.ok).toBe(true);
    if (sin30.ok) expect(sin30.value).toBeCloseTo(0.5, 10);

    const cosPi = evaluateExpression('cos(pi)', { mode: 'scientific', angleMode: 'rad' });
    expect(cosPi.ok).toBe(true);
    if (cosPi.ok) expect(cosPi.value).toBeCloseTo(-1, 10);

    expect(evaluateExpression('sqrt(16) + 2^3', { mode: 'scientific' })).toMatchObject({ ok: true, formatted: '12' });
    expect(evaluateExpression('log(1000)', { mode: 'scientific' })).toMatchObject({ ok: true, formatted: '3' });
    expect(evaluateExpression('ln(e)', { mode: 'scientific' })).toMatchObject({ ok: true, formatted: '1' });
    expect(evaluateExpression('5!', { mode: 'scientific' })).toMatchObject({ ok: true, formatted: '120' });
    expect(evaluateExpression('abs(-7.5)', { mode: 'scientific' })).toMatchObject({ ok: true, formatted: '7.5' });
  });

  it('rejects division by zero, negative sqrt, invalid syntax, and code injection strings', () => {
    expect(evaluateExpression('1 / 0')).toEqual({ ok: false, error: 'Cannot divide by zero.' });
    expect(evaluateExpression('sqrt(-4)').ok).toBe(false);
    expect(evaluateExpression('tan(90)', { angleMode: 'deg' }).ok).toBe(false);
    expect(evaluateExpression('alert(1)').ok).toBe(false);
    expect(evaluateExpression('constructor.constructor("return 1")()').ok).toBe(false);
    expect(evaluateExpression('__proto__').ok).toBe(false);
    expect(evaluateExpression('2 + * 3').ok).toBe(false);
    expect(evaluateExpression('(1 + 2').ok).toBe(false);
    expect(evaluateExpression('2^5000').ok).toBe(false);
  });
});

describe('offline batch merge & timed-section unsynced backup merge', () => {
  it('merges offline batch entries keeping the newer clientUpdatedAt per questionId', () => {
    const merged = mergeOfflineBatch(
      [
        { questionId: 'q1', selectedOptions: ['a'], clientUpdatedAt: '2026-12-26T10:00:00.000Z' },
        { questionId: 'q2', natValue: 42, clientUpdatedAt: '2026-12-26T10:02:00.000Z' },
      ],
      [
        { questionId: 'q1', selectedOptions: ['b'], clientUpdatedAt: '2026-12-26T10:05:00.000Z' },
        { questionId: 'q2', natValue: 7, clientUpdatedAt: '2026-12-26T10:01:00.000Z' },
        { questionId: 'q3', textValue: 'hello', clientUpdatedAt: '2026-12-26T10:06:00.000Z' },
      ],
    );
    const byId = Object.fromEntries(merged.map((m) => [m.questionId, m]));
    expect(byId.q1.selectedOptions).toEqual(['b']);
    expect(byId.q2.natValue).toBe(42);
    expect(byId.q3.textValue).toBe('hello');
  });

  it('merges previous unsynced backup keys instead of overwriting earlier timed sections', () => {
    const first = JSON.stringify(
      mergeUnsyncedBackup(
        null,
        { q1: { selectedOptions: ['a'] } },
        { q1: { payload: { selectedOptions: ['a'] }, message: 'Too late' } },
        '2026-12-26T10:00:00.000Z',
      ),
    );
    const second = mergeUnsyncedBackup(
      first,
      { q2: { natValue: 9 } },
      {},
      '2026-12-26T10:30:00.000Z',
    );
    expect(second.entries).toEqual({
      q1: { selectedOptions: ['a'] },
      q2: { natValue: 9 },
    });
    expect(second.rejected?.q1.message).toBe('Too late');
    expect(second.savedAt).toBe('2026-12-26T10:30:00.000Z');
  });
});

describe('accessibility & low-bandwidth preference persistence', () => {
  it('persists and restores valid preferences and safely clamps invalid values', () => {
    const storage = memoryStorage();
    expect(loadExamPrefs(storage)).toEqual(DEFAULT_EXAM_PREFS);

    saveExamPrefs(storage, { fontScale: 130, highContrast: true, lowBandwidth: true });
    expect(loadExamPrefs(storage)).toEqual({ fontScale: 130, highContrast: true, lowBandwidth: true });

    storage.setItem(EXAM_PREFS_STORAGE_KEY, JSON.stringify({ fontScale: 999, highContrast: 'yes', lowBandwidth: 1 }));
    expect(loadExamPrefs(storage)).toEqual({ fontScale: 100, highContrast: false, lowBandwidth: false });

    storage.setItem(EXAM_PREFS_STORAGE_KEY, '{corrupt');
    expect(loadExamPrefs(storage)).toEqual(DEFAULT_EXAM_PREFS);
    expect(normalizeExamPrefs({ fontScale: 115 })).toEqual({ fontScale: 115, highContrast: false, lowBandwidth: false });
  });
});

describe('keyboard navigation guards', () => {
  it('ignores shortcuts inside inputs, textareas, selects, contenteditable, Monaco, and dialogs', () => {
    expect(shouldIgnoreExamShortcut({ tagName: 'INPUT' })).toBe(true);
    expect(shouldIgnoreExamShortcut({ tagName: 'textarea' })).toBe(true);
    expect(shouldIgnoreExamShortcut({ tagName: 'SELECT' })).toBe(true);
    expect(shouldIgnoreExamShortcut({ tagName: 'DIV', isContentEditable: true })).toBe(true);
    expect(shouldIgnoreExamShortcut({ tagName: 'DIV', getAttribute: (k) => (k === 'role' ? 'textbox' : null) })).toBe(true);
    expect(
      shouldIgnoreExamShortcut({
        tagName: 'DIV',
        closest: (sel) => (sel.includes('.monaco-editor') ? {} : null),
      }),
    ).toBe(true);
    expect(
      shouldIgnoreExamShortcut({
        tagName: 'BUTTON',
        getAttribute: () => null,
        closest: () => null,
      }),
    ).toBe(false);
    expect(shouldIgnoreExamShortcut(null)).toBe(false);
  });
});
