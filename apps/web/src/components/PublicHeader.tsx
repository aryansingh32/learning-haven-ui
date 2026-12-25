import { useRef } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from '@/hooks/useTheme';
import { cn } from '@/lib/utils';
import { gsap, MOTION_QUERIES, useGSAP } from '@/lib/gsap';

export function ForgeMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 28 28"
      fill="none"
      aria-hidden="true"
      className={cn('h-7 w-7 shrink-0', className)}
    >
      <rect width="28" height="28" rx="8" className="fill-primary" />
      <path d="M8.5 8.5H19.5V12H12.5V14.2H17.5V17.4H12.5V20.5H8.5V8.5Z" fill="#FFFFFF" />
      <rect x="17.5" y="17.5" width="4" height="4" rx="1.2" className="fill-reward" />
    </svg>
  );
}

export function PublicHeader() {
  const { theme, toggleTheme } = useTheme();
  const { pathname } = useLocation();
  const isLanding = pathname === '/';
  const headerRef = useRef<HTMLElement>(null);
  const progressRef = useRef<HTMLDivElement>(null);
  const iconRef = useRef<HTMLSpanElement>(null);

  useGSAP(
    () => {
      if (!isLanding || !progressRef.current) return;

      const mm = gsap.matchMedia();
      mm.add(
        {
          canAnimate: '(prefers-reduced-motion: no-preference)',
          reduceMotion: MOTION_QUERIES.reduceMotion,
        },
        (context) => {
          if (context.conditions?.reduceMotion || !progressRef.current) return;
          gsap.fromTo(
            progressRef.current,
            { scaleX: 0 },
            {
              scaleX: 1,
              ease: 'none',
              transformOrigin: 'left center',
              scrollTrigger: {
                trigger: document.documentElement,
                start: 'top top',
                end: 'bottom bottom',
                scrub: 0.25,
              },
            },
          );
        },
      );
      return () => mm.revert();
    },
    { scope: headerRef, dependencies: [isLanding] },
  );

  useGSAP(
    () => {
      const icon = iconRef.current;
      if (!icon) return;
      const mm = gsap.matchMedia();
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        gsap.fromTo(
          icon,
          { rotate: -25, scale: 0.85, autoAlpha: 0.4 },
          { rotate: 0, scale: 1, autoAlpha: 1, duration: 0.2, ease: 'power2.out', clearProps: 'transform,opacity,visibility' },
        );
      });
      return () => mm.revert();
    },
    { scope: headerRef, dependencies: [theme] },
  );

  return (
    <header
      ref={headerRef}
      className="surface-chrome sticky top-0 z-50 border-b border-border/80"
    >
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3 py-2.5 sm:gap-4 sm:px-6 sm:py-3">
        <Link
          to="/"
          className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg px-1 py-1 font-display text-lg font-bold tracking-tight text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:text-xl"
        >
          <ForgeMark className="h-6 w-6 sm:h-7 sm:w-7" />
          <span>FORGE</span>
        </Link>

        <nav aria-label="Primary" className="hidden items-center gap-6 text-sm font-medium text-muted-foreground sm:flex">
          <a
            href={isLanding ? '#features' : '/#features'}
            className="whitespace-nowrap transition-colors hover:text-foreground"
          >
            Features
          </a>
          <Link
            to="/pricing"
            aria-current={pathname === '/pricing' ? 'page' : undefined}
            className={cn(
              'whitespace-nowrap transition-colors hover:text-foreground',
              pathname === '/pricing' && 'font-semibold text-foreground',
            )}
          >
            Pricing
          </Link>
        </nav>

        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <span ref={iconRef} className="flex">
              {theme === 'light' ? (
                <Moon className="h-[18px] w-[18px]" aria-hidden="true" />
              ) : (
                <Sun className="h-[18px] w-[18px]" aria-hidden="true" />
              )}
            </span>
          </button>

          <Link
            to="/signin"
            className="inline-flex min-h-10 shrink-0 items-center whitespace-nowrap rounded-xl px-2.5 text-xs font-semibold text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:px-3.5 sm:text-sm"
          >
            Sign In
          </Link>

          <Link
            to="/signup"
            className="inline-flex min-h-10 shrink-0 items-center whitespace-nowrap rounded-xl bg-primary px-3.5 text-xs font-bold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 sm:px-4 sm:text-sm"
          >
            Start Free
          </Link>
        </div>
      </div>

      {isLanding && (
        <div
          ref={progressRef}
          aria-hidden="true"
          className="h-[2px] w-full origin-left scale-x-0"
          style={{
            background:
              'linear-gradient(90deg, hsl(var(--primary)) 0%, hsl(var(--success)) 52%, hsl(var(--reward)) 100%)',
          }}
        />
      )}
    </header>
  );
}
