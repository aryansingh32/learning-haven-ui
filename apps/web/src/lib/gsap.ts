import type { RefObject } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { Flip } from 'gsap/Flip';
import { ScrollToPlugin } from 'gsap/ScrollToPlugin';
import { SplitText } from 'gsap/SplitText';

// Register all GSAP plugins once at module load (client-only Vite SPA).
// Every GSAP plugin is free for commercial use via the public `gsap` package.
gsap.registerPlugin(useGSAP, ScrollTrigger, Flip, ScrollToPlugin, SplitText);

/** Public marketing motion language — architectural deceleration, no rubbery bounce. */
export const PUBLIC_EASE = 'expo.out';
export const PUBLIC_SOFT_EASE = 'power3.out';

/** Authenticated workspace motion language — calm, utilitarian, barely-there polish. */
export const APP_EASE = 'power2.out';

/** Media-query bundle shared across pre-login and post-login choreography. */
export const MOTION_QUERIES = {
  desktop: '(min-width: 1024px) and (prefers-reduced-motion: no-preference)',
  mobile: '(max-width: 1023px) and (prefers-reduced-motion: no-preference)',
  reduceMotion: '(prefers-reduced-motion: reduce)',
} as const;

interface CalmEntranceOptions {
  /** Scoped CSS selector inside `scopeRef` for staggered children. */
  selector?: string;
  /** Optional dependency array to rerun when key view state changes. */
  dependencies?: unknown[];
  /** Vertical pixel offset (kept subtle for everyday dashboard comfort). */
  y?: number;
  /** Animation duration in seconds. */
  duration?: number;
  /** Stagger interval in seconds. */
  stagger?: number;
}

/**
 * Subtle, lightweight entrance hook for authenticated AppLayout views.
 * - Uses compositor-only `autoAlpha` and `y` transforms.
 * - Respects `prefers-reduced-motion: reduce` (no animation at all).
 * - Uses short durations (<= 0.3s) and clearProps so dashboards stay snappy.
 */
export function useCalmEntrance(
  scopeRef: RefObject<HTMLElement | null>,
  options: CalmEntranceOptions = {},
) {
  const {
    selector = '[data-app-enter]',
    dependencies = [],
    y = 4,
    duration = 0.16,
    stagger = 0.015,
  } = options;

  useGSAP(
    () => {
      const root = scopeRef.current;
      if (!root) return;

      const mm = gsap.matchMedia();
      mm.add(
        {
          canAnimate: '(prefers-reduced-motion: no-preference)',
          reduceMotion: MOTION_QUERIES.reduceMotion,
        },
        (context) => {
          const targets = root.querySelectorAll(selector);
          if (!targets.length) return;

          if (context.conditions?.reduceMotion) {
            gsap.set(targets, { clearProps: 'transform,opacity,visibility' });
            return;
          }

          gsap.from(targets, {
            y,
            autoAlpha: 0.96,
            duration,
            stagger: { each: stagger, amount: 0.08 },
            ease: APP_EASE,
            clearProps: 'transform,opacity,visibility',
          });
        },
      );
      return () => mm.revert();
    },
    { scope: scopeRef, dependencies },
  );
}

export { gsap, useGSAP, ScrollTrigger, Flip, ScrollToPlugin, SplitText };
