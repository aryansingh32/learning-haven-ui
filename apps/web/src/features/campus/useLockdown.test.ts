// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { ProctoringEvent, ProctoringPolicy } from '@/services/campus.service';
import { useLockdown } from './useLockdown';

const policy: ProctoringPolicy = {
  enabled: true,
  requireFullscreen: false,
  blockClipboard: true,
  warnFirst: true,
  maxViolations: 3,
  webcamSnapshots: false,
};

describe('useLockdown clipboard events', () => {
  it('reports cut as "cut", copy as "copy", and paste as "paste"', () => {
    const events: ProctoringEvent[] = [];
    const blocked: ProctoringEvent[] = [];
    const onEvent = vi.fn((type: ProctoringEvent) => events.push(type));
    const onBlocked = vi.fn((type: ProctoringEvent) => blocked.push(type));

    const { unmount } = renderHook(() =>
      useLockdown({ policy, active: true, onEvent, onBlocked }),
    );

    const cutEvent = new Event('cut', { bubbles: true, cancelable: true });
    const copyEvent = new Event('copy', { bubbles: true, cancelable: true });
    const pasteEvent = new Event('paste', { bubbles: true, cancelable: true });

    document.dispatchEvent(cutEvent);
    document.dispatchEvent(copyEvent);
    document.dispatchEvent(pasteEvent);

    expect(cutEvent.defaultPrevented).toBe(true);
    expect(copyEvent.defaultPrevented).toBe(true);
    expect(pasteEvent.defaultPrevented).toBe(true);
    expect(events).toEqual(['cut', 'copy', 'paste']);
    expect(blocked).toEqual(['cut', 'copy', 'paste']);

    unmount();
  });
});
