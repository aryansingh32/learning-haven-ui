import { NavLink as RouterNavLink, useLocation } from "react-router-dom";
import {
  LayoutDashboard, BookOpen, Bot, Gift, Award,
  Menu, X, Moon, Sun, LogOut, Briefcase, FileText, Hammer, Trophy, CreditCard, ListChecks, ClipboardList, GraduationCap, Medal,
  Globe, ShieldCheck,
  UsersRound, MoreHorizontal, ChevronDown, Sparkles,
} from "lucide-react";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { useIsMobile, SHELL_BREAKPOINT } from "@/hooks/use-mobile";
import { useTheme } from "@/hooks/useTheme";
import { motion, AnimatePresence } from "framer-motion";
import { useAuth } from "@/context/AuthContext";
import { useApiQuery } from "@/hooks/useApi";
import type { Identity } from "@/lib/gamification";
import { RoadmapProvider, useRoadmap } from "@/context/RoadmapContext";
import { EntitlementProvider } from "@/services/entitlement.service";
import { useCampusMe } from "@/hooks/useCampus";
import { NotificationBell } from "@/features/campus/NotificationBell";
import { EmailVerifyBanner } from "@/features/account/EmailVerifyBanner";
import { AnnouncementBar } from "@/features/system/SystemStatus";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const GlobalAIAssistant = lazy(() =>
  import("@/components/GlobalAIAssistant").then((m) => ({ default: m.GlobalAIAssistant }))
);

const primaryNav = [
  { to: "/dashboard", icon: LayoutDashboard, label: "Home" },
  { to: "/courses", icon: BookOpen, label: "Learn" },
  { to: "/topics", icon: ListChecks, label: "Practice" },
  { to: "/test-series", icon: ClipboardList, label: "Test Series" },
  { to: "/projects", icon: Hammer, label: "Challenges" },
  { to: "/ai-coach", icon: Bot, label: "Mentor" },
  { to: "/profile", icon: Trophy, label: "Profile" },
];

// Shown only to students whose college uses Forge Campus.
const collegeNavItem = { to: "/college", icon: GraduationCap, label: "My College" };
// Doubts, people and project teams of the learner's college.
const communityNavItem = { to: "/community", icon: UsersRound, label: "Community" };
// The phone bottom bar: four destinations and "More" (the full menu). Seven tabs didn't fit.
const mobileTabs = primaryNav.filter((i) => ["/dashboard", "/courses", "/topics", "/test-series"].includes(i.to));
// Sidebar and drawer only (the mobile bottom bar has no room); reachable from Home and Profile too.
const achievementsNavItem = { to: "/achievements", icon: Medal, label: "Achievements" };

const careerNav = [
  { to: "/resume", icon: FileText, label: "Resume" },
  { to: "/jobs", icon: Briefcase, label: "Jobs" },
  { to: "/referrals", icon: Gift, label: "Referrals" },
  { to: "/certificates", icon: Award, label: "Certificates" },
  { to: "/subscription", icon: CreditCard, label: "Billing" },
  { to: "/settings/portfolio", icon: Globe, label: "Portfolio" },
  { to: "/settings/account", icon: ShieldCheck, label: "Account" },
];

const sectionTitles: Array<[string, string]> = [
  ["/dashboard", "Home"],
  ["/courses", "Learn"],
  ["/course/", "Course"],
  ["/chapter/", "Chapter"],
  ["/topics", "Practice"],
  ["/test-series", "Test Series"],
  ["/projects", "Build Challenges"],
  ["/ai-coach", "Mentor"],
  ["/achievements", "Achievements"],
  ["/profile", "Profile"],
  ["/college/drives", "Placement Drives"],
  ["/college/attempts/", "Test Result"],
  ["/college", "My College"],
  ["/community", "Community"],
  ["/resume", "Resume"],
  ["/jobs", "Jobs"],
  ["/apprenticeship", "Apprenticeships"],
  ["/referrals", "Referrals"],
  ["/certificates", "Certificates"],
  ["/subscription", "Billing"],
  ["/settings/portfolio", "Portfolio"],
  ["/settings/account", "Account & Security"],
  ["/settings/notifications", "Notifications"],
  ["/bundles/", "Course Bundle"],
];

const MobileAssistantTrigger = () => {
  const { setAssistantOpen } = useRoadmap();
  const location = useLocation();
  if (
    location.pathname.includes('/ai-coach') ||
    location.pathname.includes('/workspace') ||
    location.pathname.includes('/test-editor')
  ) {
    return null;
  }
  return (
    <button
      type="button"
      onClick={() => setAssistantOpen(true)}
      aria-label="Open AI Mentor"
      title="AI Mentor"
      className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl text-primary hover:bg-primary/10 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
    >
      <Sparkles className="h-[18px] w-[18px]" aria-hidden="true" />
    </button>
  );
};

export function AppLayout({ children }: { children: React.ReactNode }) {
  const isMobile = useIsMobile(SHELL_BREAKPOINT);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { theme, toggleTheme } = useTheme();
  const location = useLocation();
  const { user, logout } = useAuth();
  const { data: identity } = useApiQuery<Identity>(['user-identity'], '/users/me/identity');
  const { isStudent } = useCampusMe();
  const mainRef = useRef<HTMLElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const drawerCloseRef = useRef<HTMLButtonElement>(null);
  const mountedRef = useRef(false);
  const journeyNav = [...primaryNav.slice(0, -1), achievementsNavItem, primaryNav[primaryNav.length - 1]];
  const sidebarNav = isStudent ? [journeyNav[0], collegeNavItem, communityNavItem, ...journeyNav.slice(1)] : journeyNav;
  const currentSection = sectionTitles.find(([prefix]) => location.pathname.startsWith(prefix))?.[1] ?? "Forge";

  useEffect(() => {
    if (!mountedRef.current) {
      mountedRef.current = true;
      return;
    }
    mainRef.current?.focus({ preventScroll: true });
  }, [location.pathname]);

  useEffect(() => {
    if (!sidebarOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    drawerCloseRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSidebarOpen(false);
        menuButtonRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [sidebarOpen]);

  const themeButton = (className?: string) => (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={theme === "light" ? "Switch to dark mode" : "Switch to light mode"}
      title={theme === "light" ? "Dark mode" : "Light mode"}
      className={cn("min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl text-muted-foreground hover:bg-secondary hover:text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary", className)}
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={theme}
          initial={{ rotate: -20, opacity: 0 }}
          animate={{ rotate: 0, opacity: 1 }}
          exit={{ rotate: 20, opacity: 0 }}
          transition={{ duration: 0.14 }}
          className="block"
        >
          {theme === "light" ? <Moon className="h-[18px] w-[18px]" aria-hidden="true" /> : <Sun className="h-[18px] w-[18px]" aria-hidden="true" />}
        </motion.span>
      </AnimatePresence>
    </button>
  );

  const initial = (user?.full_name?.[0] || user?.email?.[0] || "U").toUpperCase();
  const accountMenu = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" aria-label="Account menu" className="flex items-center gap-1.5 rounded-xl p-1 pr-2 hover:bg-secondary transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
          <span className="h-8 w-8 rounded-lg bg-primary flex items-center justify-center text-primary-foreground font-display font-bold text-sm">{initial}</span>
          <ChevronDown className="h-3.5 w-3.5 text-muted-foreground hidden sm:block" aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel className="font-normal">
          <p className="text-sm font-medium truncate">{user?.full_name || "User"}</p>
          <p className="text-xs text-muted-foreground truncate">{user?.email}</p>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild><RouterNavLink to="/profile"><Trophy className="mr-2 h-4 w-4" />Profile</RouterNavLink></DropdownMenuItem>
        <DropdownMenuItem asChild><RouterNavLink to="/settings/account"><ShieldCheck className="mr-2 h-4 w-4" />Account &amp; security</RouterNavLink></DropdownMenuItem>
        <DropdownMenuItem asChild><RouterNavLink to="/subscription"><CreditCard className="mr-2 h-4 w-4" />Billing</RouterNavLink></DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => logout()} className="text-destructive focus:text-destructive"><LogOut className="mr-2 h-4 w-4" />Sign out</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const renderNavItem = (item: typeof primaryNav[0], onClick?: () => void) => (
    <RouterNavLink
      key={item.to}
      to={item.to}
      end={item.to === "/dashboard"}
      onClick={onClick}
      aria-label={item.label}
      className={({ isActive }) =>
        cn(
          "flex min-h-11 items-center gap-3 px-4 py-2.5 rounded-xl text-sm font-medium transition-all duration-200 group relative",
          isActive
            ? "text-primary-foreground"
            : "text-muted-foreground hover:bg-secondary/80 hover:text-foreground"
        )
      }
    >
      {({ isActive }) => (
        <>
          {isActive && (
            <motion.div
              layoutId="sidebar-active"
              className="absolute inset-0 rounded-xl bg-primary shadow-md shadow-primary/20"
              transition={{ type: "spring", stiffness: 350, damping: 30 }}
            />
          )}
          <span className="relative z-10 flex items-center gap-3">
            <item.icon className="h-[18px] w-[18px] transition-transform group-hover:scale-110" aria-hidden="true" />
            {item.label}
          </span>
        </>
      )}
    </RouterNavLink>
  );

  return (
    <EntitlementProvider>
    <RoadmapProvider>
    <div className="min-h-screen bg-depth overflow-x-clip">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:rounded-lg focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-primary-foreground"
      >
        Skip to main content
      </a>
      {/* Desktop Sidebar */}
      {!isMobile && (
        <aside className="fixed left-0 top-0 bottom-0 w-[260px] bg-sidebar z-30 flex flex-col border-r border-border/40">
          <div className="h-16 px-6 border-b border-border/40 flex items-center">
            <div>
              <RouterNavLink to="/dashboard" className="font-display text-xl font-bold text-primary tracking-tight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-md">
                FORGE
              </RouterNavLink>
              <p className="text-meta text-muted-foreground mt-0.5 tracking-wide">From zero to hired</p>
            </div>
          </div>

          <nav aria-label="Main" className="flex-1 min-h-0 p-3 space-y-0.5 overflow-y-auto">
            <p className="text-caption font-bold text-muted-foreground uppercase tracking-widest px-4 pt-2 pb-1">Journey</p>
            {sidebarNav.map((item) => renderNavItem(item))}

            <div className="pt-3 mt-3 border-t border-border/30">
              <p className="text-caption font-bold text-muted-foreground uppercase tracking-widest px-4 pt-1 pb-1">Career Center</p>
              {careerNav.map((item) => (
                <RouterNavLink
                  key={item.to}
                  to={item.to}
                  aria-label={item.label}
                  className={({ isActive }) =>
                    cn(
                      "flex items-center gap-3 px-4 py-2 rounded-xl text-sm font-medium transition-all duration-200",
                      isActive
                        ? "bg-secondary text-foreground"
                        : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground"
                    )
                  }
                >
                  <item.icon className="h-4 w-4" aria-hidden="true" />
                  {item.label}
                </RouterNavLink>
              ))}
            </div>
          </nav>

          <RouterNavLink to="/profile" className="m-3 flex items-center gap-3 p-2 rounded-xl border border-border/40 hover:bg-secondary/80 transition-colors">
            <span className="h-9 w-9 shrink-0 rounded-xl bg-primary flex items-center justify-center text-primary-foreground font-display font-bold text-sm">{initial}</span>
            <span className="flex-1 min-w-0">
              <span className="block text-sm font-medium text-foreground truncate">{user?.full_name || "User"}</span>
              <span className="block text-caption text-muted-foreground truncate">
                <span className="text-reward-text font-semibold">{identity?.identity.title || 'Novice Coder'}</span> · Lv {identity?.level || (user as any)?.level || 1} · {identity?.xp || (user as any)?.xp || 0} XP
              </span>
            </span>
          </RouterNavLink>
        </aside>
      )}

      {/* Mobile Top Bar */}
      {isMobile && (
        <header className="fixed top-0 left-0 right-0 h-14 surface-chrome z-30 flex items-center justify-between px-3 border-b border-border/60">
          <div className="flex items-center">
            <button
              ref={menuButtonRef}
              type="button"
              onClick={() => setSidebarOpen(!sidebarOpen)}
              aria-label={sidebarOpen ? "Close menu" : "Open menu"}
              aria-expanded={sidebarOpen}
              className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl hover:bg-secondary transition-colors"
            >
              {sidebarOpen ? <X className="h-5 w-5 text-foreground" /> : <Menu className="h-5 w-5 text-foreground" />}
            </button>
            <RouterNavLink to="/dashboard" className="ml-2 font-display text-lg font-bold text-primary">
              FORGE
            </RouterNavLink>
          </div>
          <div className="flex items-center gap-0.5">
            <MobileAssistantTrigger />
            {themeButton()}
            <NotificationBell />
            {accountMenu}
          </div>
        </header>
      )}

      {/* Mobile Drawer */}
      <AnimatePresence>
        {isMobile && sidebarOpen && (
          <>
            <motion.div
              aria-hidden="true"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-foreground/20 backdrop-blur-sm z-40"
              onClick={() => setSidebarOpen(false)}
            />
            <motion.aside
              role="dialog"
              aria-modal="true"
              aria-label="Navigation menu"
              initial={{ x: -280 }}
              animate={{ x: 0 }}
              exit={{ x: -280 }}
              transition={{ duration: 0.16, ease: "easeOut" }}
              className="fixed left-0 top-0 bottom-0 w-64 bg-card z-50 shadow-card-hover flex flex-col border-r border-border/70"
            >
              <div className="p-5 border-b border-border/40 flex items-center justify-between">
                <p className="font-display text-xl font-bold text-primary">FORGE</p>
                <button
                  ref={drawerCloseRef}
                  type="button"
                  onClick={() => { setSidebarOpen(false); menuButtonRef.current?.focus(); }}
                  aria-label="Close navigation menu"
                  className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl hover:bg-secondary transition-colors"
                >
                  <X className="h-5 w-5 text-foreground" />
                </button>
              </div>
              <nav aria-label="Main" className="flex-1 min-h-0 overflow-y-auto p-3 space-y-0.5">
                <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest px-4 pt-2 pb-1">Journey</p>
                {sidebarNav.map((item) => renderNavItem(item, () => setSidebarOpen(false)))}
                <div className="pt-3 mt-3 border-t border-border/30">
                  <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest px-4 pt-1 pb-1">Career Center</p>
                  {careerNav.map((item) => (
                    <RouterNavLink
                      key={item.to}
                      to={item.to}
                      onClick={() => setSidebarOpen(false)}
                      className={({ isActive }) =>
                        cn(
                          "flex min-h-11 items-center gap-3 px-4 py-2 rounded-xl text-[13px] font-medium transition-all",
                          isActive
                            ? "bg-secondary text-foreground"
                            : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground"
                        )
                      }
                    >
                      <item.icon className="h-4 w-4" aria-hidden="true" />
                      {item.label}
                    </RouterNavLink>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => { setSidebarOpen(false); logout(); }}
                  className="mt-3 w-full flex min-h-11 items-center gap-3 px-4 py-2 rounded-xl text-[13px] font-medium text-muted-foreground hover:text-destructive"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" /> Sign out
                </button>
              </nav>
              <RouterNavLink
                to="/profile"
                onClick={() => setSidebarOpen(false)}
                className="m-3 flex items-center gap-3 p-2 rounded-xl border border-border/40 hover:bg-secondary/80 transition-colors"
              >
                <span className="h-9 w-9 shrink-0 rounded-xl bg-primary flex items-center justify-center text-primary-foreground font-display font-bold text-sm">{initial}</span>
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-medium text-foreground truncate">{user?.full_name || "User"}</span>
                  <span className="block text-caption text-muted-foreground truncate">
                    <span className="text-reward-text font-semibold">{identity?.identity.title || 'Novice Coder'}</span> · Lv {identity?.level || (user as any)?.level || 1} · {identity?.xp || (user as any)?.xp || 0} XP
                  </span>
                </span>
              </RouterNavLink>
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      {/* Mobile Floating Bottom Nav — primary only */}
      {isMobile && (
        <nav aria-label="Quick" className="fixed bottom-3 left-0 right-0 z-30 flex justify-center pb-[env(safe-area-inset-bottom)]">
          <div className="surface-chrome floating-nav border border-border/60 flex justify-around gap-1 py-1.5 px-2 w-[calc(100%-1.5rem)] max-w-md">
            {mobileTabs.map((item) => (
              <RouterNavLink
                key={item.to}
                to={item.to}
                end={item.to === "/dashboard"}
                className={({ isActive }) =>
                  cn(
                    "flex flex-1 flex-col items-center gap-0.5 py-1.5 rounded-xl text-[11px] font-medium transition-all duration-200 relative min-w-0",
                    isActive ? "text-primary" : "text-muted-foreground"
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    {isActive && (
                      <motion.div
                        layoutId="mobile-tab"
                        className="absolute -top-1 w-6 h-1 rounded-full bg-primary"
                        transition={{ type: "spring", stiffness: 400, damping: 30 }}
                      />
                    )}
                    <item.icon className={cn("h-5 w-5 transition-transform", isActive && "scale-110")} aria-hidden="true" />
                    <span className="truncate max-w-full">{item.label === "Test Series" ? "Tests" : item.label}</span>
                  </>
                )}
              </RouterNavLink>
            ))}
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="More: all sections"
              className="flex flex-1 flex-col items-center gap-0.5 py-1.5 rounded-xl text-[11px] font-medium text-muted-foreground min-w-0"
            >
              <MoreHorizontal className="h-5 w-5" aria-hidden="true" />
              More
            </button>
          </div>
        </nav>
      )}

      {/* Main Content */}
      {/* Desktop top bar: section context on left, theme + notifications + account on right */}
      {!isMobile && (
        <header className="fixed top-0 right-0 left-[260px] h-16 z-20 flex items-center justify-between px-6 lg:px-8 bg-background/85 backdrop-blur border-b border-border/40">
          <p className="text-sm font-semibold text-muted-foreground truncate">{currentSection}</p>
          <div className="flex items-center gap-1">
            {themeButton()}
            <NotificationBell />
            <div className="ml-2">{accountMenu}</div>
          </div>
        </header>
      )}

      <main
        ref={mainRef}
        id="main-content"
        tabIndex={-1}
        className={cn(
          "min-h-screen min-w-0 focus:outline-none",
          isMobile ? "pt-14 pb-28 px-4" : "ml-[260px] pt-16 px-6 lg:px-8 pb-16"
        )}
      >
        <div className={cn(isMobile ? "-mx-4" : "-mx-6 lg:-mx-8")}><AnnouncementBar /></div>
        <div className={isMobile ? "pt-4" : "pt-6 lg:pt-8"} />
        <div key={location.pathname} className="animate-route-enter">
          <EmailVerifyBanner />
          {children}
        </div>
      </main>
      <Suspense fallback={null}>
        <GlobalAIAssistant />
      </Suspense>
    </div>
    </RoadmapProvider>
    </EntitlementProvider>
  );
}
