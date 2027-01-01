import { describe, expect, it } from 'vitest';
import { clockFrom, isPauseError, secondsLeft } from './examClock';

const at = (s: number) => new Date(s * 1000).toISOString();

describe('exam clock', () => {
  it('takes extra time from the server', () => {
    expect(secondsLeft(clockFrom({ expiresAt: at(100), currentSection: null }, false), 0, 90_000)).toBe(10);
    expect(secondsLeft(clockFrom({ expiresAt: at(400), currentSection: null }, false), 0, 90_000)).toBe(310);
  });

  it('counts the current section in a timed test', () => {
    const clock = clockFrom({ expiresAt: at(600), currentSection: { index: 0, endsAt: at(100) } }, true);
    expect(secondsLeft(clock, 0, 40_000)).toBe(60);
  });

  it('stays frozen while paused, however long that is', () => {
    const clock = clockFrom({ expiresAt: at(100), currentSection: null, pausedAt: at(70) }, false);
    expect(secondsLeft(clock, 0, 10_000_000)).toBe(30);
  });

  it('recognises only a pause as a pause', () => {
    expect(isPauseError({ status: 423, code: 'ATTEMPT_PAUSED' })).toBe(true);
    expect(isPauseError({ status: 423, code: 'ERROR' })).toBe(false);
  });
});
