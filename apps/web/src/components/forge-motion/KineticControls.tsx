import { useEffect, useRef, type CSSProperties, type RefObject } from 'react';
import confetti from 'canvas-confetti';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { gsap, PUBLIC_EASE, PUBLIC_SOFT_EASE } from '@/lib/gsap';
import { MOTION_DURATION, MOTION_EASE } from '@/lib/motion';
import { prefersReducedMotion } from '@/lib/viewTransition';
import { cn } from '@/lib/utils';

export const FORGE_STAGE_HEX = ['#F2C14E', '#E8954A', '#6B3FA0', '#2A63BC', '#A9D3EF'] as const;

/**
 * Lightweight magnetic hover pull for primary CTAs (desktop fine-pointer only).
 * Returns a ref to attach directly to the button element.
 */
export function useMagnetic<T extends HTMLElement = HTMLButtonElement>(strength = 0.22, maxPx = 7) {
  const ref = useRef<T | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || prefersReducedMotion()) return;
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;

    const xTo = gsap.quickTo(el, 'x', { duration: MOTION_DURATION.overlay, ease: PUBLIC_EASE });
    const yTo = gsap.quickTo(el, 'y', { duration: MOTION_DURATION.overlay, ease: PUBLIC_EASE });
    const scaleTo = gsap.quickTo(el, 'scale', { duration: MOTION_DURATION.micro, ease: PUBLIC_SOFT_EASE });

    const clamp = (v: number) => Math.max(-maxPx, Math.min(maxPx, v));

    const onMove = (e: PointerEvent) => {
      const rect = el.getBoundingClientRect();
      const dx = e.clientX - (rect.left + rect.width / 2);
      const dy = e.clientY - (rect.top + rect.height / 2);
      xTo(clamp(dx * strength));
      yTo(clamp(dy * strength));
    };

    const onDown = () => {
      if (el.matches(':disabled')) return;
      scaleTo(0.97);
    };

    const onUp = () => {
      scaleTo(1);
    };

    const onLeave = () => {
      xTo(0);
      yTo(0);
      scaleTo(1);
    };

    el.addEventListener('pointermove', onMove, { passive: true });
    el.addEventListener('pointerdown', onDown, { passive: true });
    el.addEventListener('pointerup', onUp, { passive: true });
    el.addEventListener('pointerleave', onLeave, { passive: true });
    el.addEventListener('pointercancel', onLeave, { passive: true });

    return () => {
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointerleave', onLeave);
      el.removeEventListener('pointercancel', onLeave);
      gsap.set(el, { clearProps: 'transform' });
    };
  }, [strength, maxPx]);

  return ref;
}

/**
 * GPU-composited pointer light field (translate3d via gsap.quickTo, zero layout thrash).
 * Attach `scopeRef` to the page container and `glowRef` to a `pointer-events-none` fixed element.
 */
export function usePointerGlow(scopeRef: RefObject<HTMLElement | null>, glowRef: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const scope = scopeRef.current;
    const glow = glowRef.current;
    if (!scope || !glow || prefersReducedMotion()) return;
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;

    const xTo = gsap.quickTo(glow, 'x', { duration: 0.35, ease: PUBLIC_SOFT_EASE });
    const yTo = gsap.quickTo(glow, 'y', { duration: 0.35, ease: PUBLIC_SOFT_EASE });
    let visible = false;

    const onMove = (e: PointerEvent) => {
      xTo(e.clientX);
      yTo(e.clientY);
      if (!visible) {
        visible = true;
        gsap.to(glow, { opacity: 1, duration: 0.2, ease: PUBLIC_SOFT_EASE });
      }
    };

    const onLeave = () => {
      visible = false;
      gsap.to(glow, { opacity: 0, duration: MOTION_DURATION.overlay, ease: PUBLIC_SOFT_EASE });
    };

    scope.addEventListener('pointermove', onMove, { passive: true });
    scope.addEventListener('pointerleave', onLeave, { passive: true });

    return () => {
      scope.removeEventListener('pointermove', onMove);
      scope.removeEventListener('pointerleave', onLeave);
    };
  }, [scopeRef, glowRef]);
}

/** Crisp horizontal recoil shake for real form validation/submit errors (respects reduced motion). */
export function recoilShake(el: HTMLElement | null | undefined): void {
  if (!el || prefersReducedMotion()) return;
  gsap.killTweensOf(el, 'x');
  gsap.to(el, {
    keyframes: [
      { x: -6, duration: 0.055 },
      { x: 5, duration: 0.06 },
      { x: -3, duration: 0.06 },
      { x: 0, duration: 0.065 },
    ],
    ease: 'power2.out',
    clearProps: 'transform',
  });
}

/** One-shot celebration burst in Forge's 5 exact stage colors (no-op under reduced motion). */
export function fireForgeConfetti(originY = 0.52): void {
  if (prefersReducedMotion()) return;
  try {
    void confetti({
      particleCount: 52,
      spread: 68,
      startVelocity: 28,
      gravity: 0.9,
      scalar: 0.85,
      ticks: 130,
      origin: { y: originY },
      colors: [...FORGE_STAGE_HEX],
      disableForReducedMotion: true,
    });
  } catch {
    /* Never block UI on optional confetti canvas errors. */
  }
}

/**
 * Purely visual guidance meter for new-password fields — does NOT alter server/form validation rules.
 */
export function scorePasswordStrength(password: string): { score: 0 | 1 | 2 | 3 | 4; label: string } {
  if (!password) return { score: 0, label: '' };
  if (password.length < 6) return { score: 1, label: 'Too short (min 6 characters)' };

  let points = 1;
  if (password.length >= 8) points += 1;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) points += 1;
  if (/\d/.test(password) || /[^A-Za-z0-9]/.test(password)) points += 1;

  const clamped = Math.min(4, Math.max(1, points)) as 1 | 2 | 3 | 4;
  const labels: Record<1 | 2 | 3 | 4, string> = {
    1: 'Basic',
    2: 'Fair — add length or numbers',
    3: 'Good',
    4: 'Strong',
  };
  return { score: clamped, label: labels[clamped] };
}

const STRENGTH_COLOR: Record<1 | 2 | 3 | 4, string> = {
  1: 'bg-error',
  2: 'bg-practise',
  3: 'bg-learn',
  4: 'bg-success',
};

const STRENGTH_TEXT: Record<1 | 2 | 3 | 4, string> = {
  1: 'text-error',
  2: 'text-reward-text',
  3: 'text-reward-text',
  4: 'text-success-text',
};

export function PasswordStrengthMeter({ password, id }: { password: string; id?: string }) {
  const shouldReduceMotion = Boolean(useReducedMotion());
  const { score, label } = scorePasswordStrength(password);

  return (
    <AnimatePresence initial={false}>
      {score > 0 && (
        <motion.div
          key="strength-meter"
          id={id}
          className="space-y-1.5 pt-1"
          aria-live="polite"
          initial={shouldReduceMotion ? false : { opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={shouldReduceMotion ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, y: -4 }}
          transition={
            shouldReduceMotion
              ? { duration: 0 }
              : { duration: MOTION_DURATION.ui, ease: MOTION_EASE.out }
          }
        >
          <div className="grid grid-cols-4 gap-1.5" aria-hidden="true">
            {([1, 2, 3, 4] as const).map((step) => {
              const active = score >= step;
              return (
                <span
                  key={step}
                  className="h-1.5 overflow-hidden rounded-full bg-secondary"
                >
                  <motion.span
                    className={cn(
                      'block h-full origin-left rounded-full transition-colors duration-150 [transition-timing-function:ease] motion-reduce:transition-none',
                      active ? STRENGTH_COLOR[score] : 'bg-transparent',
                    )}
                    initial={false}
                    animate={{ scaleX: active ? 1 : 0 }}
                    transition={
                      shouldReduceMotion
                        ? { duration: 0 }
                        : { duration: MOTION_DURATION.ui, ease: MOTION_EASE.inOut }
                    }
                    style={{ willChange: 'transform' } satisfies CSSProperties}
                  />
                </span>
              );
            })}
          </div>
          <p className={cn('text-[13px] leading-4 font-semibold transition-colors duration-150 [transition-timing-function:ease]', STRENGTH_TEXT[score])}>
            {label}
          </p>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/**
 * Smooth GSAP count-up number rendered directly into the DOM node (zero React re-renders).
 * Honors `prefers-reduced-motion` and supports optional prefix/suffix + en-IN formatting.
 */
export function AnimatedNumber({
  value,
  prefix = '',
  suffix = '',
  locale = false,
  className,
}: {
  value: number;
  prefix?: string;
  suffix?: string;
  locale?: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const prevRef = useRef<number>(0);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const target = Number.isFinite(value) ? value : 0;
    const fmt = (n: number) =>
      `${prefix}${locale ? Math.round(n).toLocaleString('en-IN') : String(Math.round(n))}${suffix}`;

    if (prefersReducedMotion() || prevRef.current === target) {
      el.textContent = fmt(target);
      prevRef.current = target;
      return;
    }

    const obj = { v: prevRef.current };
    const tween = gsap.to(obj, {
      v: target,
      duration: 0.42,
      ease: PUBLIC_EASE,
      onUpdate: () => {
        el.textContent = fmt(obj.v);
      },
      onComplete: () => {
        el.textContent = fmt(target);
        prevRef.current = target;
      },
    });
    return () => {
      tween.kill();
    };
  }, [value, prefix, suffix, locale]);

  const initial = `${prefix}${locale ? Math.round(value).toLocaleString('en-IN') : String(Math.round(value))}${suffix}`;
  return (
    <span ref={ref} className={cn('tabular-nums', className)}>
      {initial}
    </span>
  );
}
