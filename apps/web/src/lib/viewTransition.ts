/**
 * Progressive-enhancement wrapper around the native same-document View Transitions API.
 * - Falls back immediately to calling `update()` when unsupported or when the user
 *   prefers reduced motion.
 * - Uses try/catch because interrupted transitions can reject `finished`.
 */
export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return true;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

type ViewTransitionDoc = Document & {
  startViewTransition?: (cb: () => void) => { finished: Promise<void> };
};

export function startForgeViewTransition(update: () => void): void {
  if (typeof document === 'undefined' || prefersReducedMotion()) {
    update();
    return;
  }
  const doc = document as ViewTransitionDoc;
  if (typeof doc.startViewTransition !== 'function') {
    update();
    return;
  }
  try {
    const vt = doc.startViewTransition(() => {
      update();
    });
    vt.finished.catch(() => {
      /* Ignore aborted transitions when users click rapidly. */
    });
  } catch {
    update();
  }
}
