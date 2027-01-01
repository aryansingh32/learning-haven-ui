import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import { usePageCms } from '@/hooks/usePageCms';
import { AppLayout } from './AppLayout';
import { routesService } from '@/features/learning/api/routes.service';
import { Loader2, BookOpen, BookMarked, GitBranch, LogIn, ChevronDown, Menu, X } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * Renders full authenticated AppLayout for signed-in learners, and a quiet,
 * distraction-free "Calm Open Workshop" header for guests exploring Routes
 * or trying Chapter 1 — complete with on-hover open & auto-close navigation.
 */
export function GuestAwareLayout({ children }: { children: ReactNode }) {
  const { isAuthenticated, isLoading } = useAuth();
  const location = useLocation();
  const { content: shellCms } = usePageCms('site_shell', {
    brandName: 'Forge',
    guestNav: {
      learnLabel: 'Learn',
      routesLabel: 'Routes',
      folioLabel: 'Forge Folio',
      signInLabel: 'Sign in',
      signUpLabel: 'Start free',
    },
  });
  const [routesMenuOpen, setRoutesMenuOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const closeTimerRef = useRef<number | null>(null);
  const mobileCloseTimerRef = useRef<number | null>(null);

  const routesQuery = useQuery({
    queryKey: ['forge-routes-list'],
    queryFn: routesService.listRoutes,
    enabled: !isAuthenticated && !isLoading,
    staleTime: 60_000,
  });

  const navRoutes = routesQuery.data?.routes || [];

  // Auto-close navigation menus on route change
  useEffect(() => {
    setRoutesMenuOpen(false);
    setMobileMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
      if (mobileCloseTimerRef.current) window.clearTimeout(mobileCloseTimerRef.current);
    };
  }, []);

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-depth">
        <Loader2 className="h-8 w-8 animate-spin text-primary" aria-label="Loading workspace" />
      </div>
    );
  }

  if (isAuthenticated) {
    return <AppLayout>{children}</AppLayout>;
  }

  const openRoutesHover = () => {
    if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    setRoutesMenuOpen(true);
  };

  const scheduleRoutesClose = () => {
    if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    closeTimerRef.current = window.setTimeout(() => setRoutesMenuOpen(false), 180);
  };

  const isChapterRoute = location.pathname.startsWith('/chapter/');

  return (
    <div
      className="min-h-screen bg-depth text-foreground"
      style={{ '--forge-header-offset': isChapterRoute ? '0px' : '64px' } as React.CSSProperties}
    >
      {!isChapterRoute && (
        <header className="sticky top-0 z-30 h-16 border-b border-border bg-background/95 backdrop-blur-sm">
        <div className="mx-auto flex h-full max-w-[1600px] items-center justify-between gap-2 sm:gap-4 px-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2 sm:gap-6">
            <div
              className="relative sm:hidden"
              onPointerEnter={() => {
                if (mobileCloseTimerRef.current) window.clearTimeout(mobileCloseTimerRef.current);
                setMobileMenuOpen(true);
              }}
              onPointerLeave={() => {
                if (mobileCloseTimerRef.current) window.clearTimeout(mobileCloseTimerRef.current);
                mobileCloseTimerRef.current = window.setTimeout(() => setMobileMenuOpen(false), 180);
              }}
            >
              <button
                type="button"
                aria-label={mobileMenuOpen ? 'Close navigation' : 'Open navigation'}
                aria-expanded={mobileMenuOpen}
                onClick={() => setMobileMenuOpen((v) => !v)}
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-border bg-card text-foreground hover:bg-secondary"
              >
                {mobileMenuOpen ? <X className="h-4 w-4" aria-hidden="true" /> : <Menu className="h-4 w-4" aria-hidden="true" />}
              </button>
              {mobileMenuOpen && (
                <div className="absolute left-0 top-full mt-2 w-60 rounded-xl border border-border bg-card p-2 shadow-xl z-50">
                  <NavLink
                    to="/courses"
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-semibold text-foreground hover:bg-secondary"
                  >
                    <BookOpen className="h-4 w-4 text-primary" aria-hidden="true" />
                    {shellCms.guestNav.learnLabel}
                  </NavLink>
                  <NavLink
                    to="/folio"
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-semibold text-foreground hover:bg-secondary"
                  >
                    <BookMarked className="h-4 w-4 text-reward-text" aria-hidden="true" />
                    {shellCms.guestNav.folioLabel}
                  </NavLink>
                  {navRoutes.filter((r) => r.status === 'active').map((r) => (
                    <NavLink
                      key={r.id || r.slug}
                      to={`/routes/${r.slug}`}
                      onClick={() => setMobileMenuOpen(false)}
                      className="flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-semibold text-foreground hover:bg-secondary"
                    >
                      <GitBranch className="h-4 w-4 text-primary" aria-hidden="true" />
                      {r.title}
                    </NavLink>
                  ))}
                </div>
              )}
            </div>

            <Link to="/" className="inline-flex min-h-11 items-center px-1 font-display text-xl font-bold tracking-tight text-foreground">
              {shellCms.brandName}
            </Link>

            <nav aria-label="Public learning navigation" className="hidden sm:flex items-center gap-1">
              <NavLink
                to="/courses"
                className={({ isActive }) =>
                  cn(
                    'inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-semibold transition-colors',
                    isActive ? 'text-primary bg-primary/10' : 'text-muted-foreground hover:text-foreground hover:bg-secondary'
                  )
                }
              >
                <BookOpen className="h-4 w-4" aria-hidden="true" />
                {shellCms.guestNav.learnLabel}
              </NavLink>

              <div
                className="relative"
                onPointerEnter={openRoutesHover}
                onPointerLeave={scheduleRoutesClose}
              >
                <button
                  type="button"
                  aria-expanded={routesMenuOpen}
                  onClick={() => setRoutesMenuOpen((v) => !v)}
                  className={cn(
                    'inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold transition-colors',
                    location.pathname.startsWith('/routes/')
                      ? 'text-primary bg-primary/10'
                      : 'text-muted-foreground hover:text-foreground hover:bg-secondary'
                  )}
                >
                  <GitBranch className="h-4 w-4" aria-hidden="true" />
                  Routes
                  <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', routesMenuOpen && 'rotate-180')} aria-hidden="true" />
                </button>

                {routesMenuOpen && (
                  <div
                    role="menu"
                    className="absolute left-0 top-full mt-1 w-64 rounded-xl border border-border bg-card p-1.5 shadow-xl z-50"
                  >
                    {navRoutes.length === 0 ? (
                      <Link
                        to="/routes/backend"
                        onClick={() => setRoutesMenuOpen(false)}
                        className="flex items-center justify-between rounded-lg px-3 py-2 text-sm font-semibold text-foreground hover:bg-secondary"
                      >
                        <span>Backend Engineering</span>
                      </Link>
                    ) : (
                      navRoutes.map((r) =>
                        r.status === 'active' ? (
                          <Link
                            key={r.id || r.slug}
                            to={`/routes/${r.slug}`}
                            onClick={() => setRoutesMenuOpen(false)}
                            className="flex flex-col rounded-lg px-3 py-2 hover:bg-secondary transition-colors"
                          >
                            <span className="text-sm font-semibold text-foreground">{r.title}</span>
                            {r.tagline && <span className="text-xs text-muted-foreground truncate">{r.tagline}</span>}
                          </Link>
                        ) : (
                          <div
                            key={r.id || r.slug}
                            aria-disabled="true"
                            className="flex items-center justify-between rounded-lg px-3 py-2 opacity-60"
                          >
                            <span className="text-sm font-medium text-muted-foreground truncate">{r.title}</span>
                            <span className="text-xs text-muted-foreground shrink-0">Soon</span>
                          </div>
                        )
                      )
                    )}
                  </div>
                )}
              </div>

              <NavLink
                to="/folio"
                className={({ isActive }) =>
                  cn(
                    'inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-semibold transition-colors',
                    isActive ? 'text-primary bg-primary/10' : 'text-muted-foreground hover:text-foreground hover:bg-secondary'
                  )
                }
              >
                <BookMarked className="h-4 w-4" aria-hidden="true" />
                {shellCms.guestNav.folioLabel}
              </NavLink>
            </nav>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <Link
              to="/signin"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-border px-3 sm:px-4 text-sm font-semibold text-foreground hover:bg-secondary transition-colors whitespace-nowrap"
            >
              <LogIn className="h-4 w-4 shrink-0 hidden sm:inline" aria-hidden="true" />
              <span>{shellCms.guestNav.signInLabel}</span>
            </Link>
            <Link
              to="/signup"
              className="inline-flex min-h-11 items-center rounded-full bg-ink px-3.5 sm:px-5 text-sm font-semibold text-ink-foreground hover:opacity-90 transition-opacity whitespace-nowrap"
            >
              {shellCms.guestNav.signUpLabel}
            </Link>
          </div>
        </div>
        </header>
      )}

      <main
        id="main-content"
        className={cn(
          'mx-auto min-w-0 max-w-[1600px] px-3 sm:px-6 pb-8',
          isChapterRoute ? 'pt-0' : 'pt-3 sm:pt-5 lg:pt-6'
        )}
      >
        {children}
      </main>
    </div>
  );
}
