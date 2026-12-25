/**
 * Shared 2D UI motion tokens aligned with Emil Kowalski's web-animation-design guidelines.
 * Strict rule: transform and opacity only, <= 300ms for product UI, zero 3D/WebGL.
 */
export const MOTION_EASE = {
  /** Enter/exit elements and user-initiated popovers/modals/drawers. */
  out: [0.23, 1, 0.32, 1] as const, // ease-out-quint
  outStrong: [0.165, 0.84, 0.44, 1] as const, // ease-out-quart
  /** Moving/morphing elements already visible on screen. */
  inOut: [0.645, 0.045, 0.355, 1] as const, // ease-in-out-cubic
  /** Hover & subtle color transitions. */
  hover: 'ease' as const,
};

export const MOTION_DURATION = {
  /** Button press, checkmarks, micro-feedback. */
  micro: 0.12,
  /** Dropdowns, tooltips, tab content switches, list transitions. */
  ui: 0.18,
  /** Modals, drawers, step transitions. */
  overlay: 0.24,
  /** Marketing/first-time entry moments only. */
  marketing: 0.42,
} as const;

export const MOTION_SPRING = {
  /** Interruptible drawer/sheet/panel settle without playful overshoot. */
  snappy: { type: 'spring' as const, duration: 0.28, bounce: 0 },
  /** Subtle tactile settle for onboarding/landing interactions only. */
  gentle: { type: 'spring' as const, duration: 0.38, bounce: 0.12 },
} as const;

/** Reusable enter/exit presets (always start from >= 0.95 scale, never 0). */
export const FADE_UP_PROPS = {
  initial: { opacity: 0, y: 10 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -6 },
  transition: { duration: MOTION_DURATION.ui, ease: MOTION_EASE.out },
} as const;

export const SCALE_IN_PROPS = {
  initial: { opacity: 0, scale: 0.96 },
  animate: { opacity: 1, scale: 1 },
  exit: { opacity: 0, scale: 0.96 },
  transition: { duration: MOTION_DURATION.ui, ease: MOTION_EASE.out },
} as const;
