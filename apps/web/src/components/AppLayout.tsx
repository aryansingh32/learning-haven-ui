import { NavLink as RouterNavLink, useLocation, useNavigate } from "react-router-dom";
import { flushSync } from "react-dom";
import {
  LayoutDashboard,
  BookOpen,
  BookMarked,
  Bot,
  Gift,
  Award,
  Menu,
  X,
  Moon,
  Sun,
  LogOut,
  Briefcase,
  FileText,
  Hammer,
  Trophy,
  CreditCard,
  ListChecks,
  ClipboardList,
  GraduationCap,
  Settings,
  ShieldCheck,
  UsersRound,
  MoreHorizontal,
  MoreVertical,
  ChevronDown,
  Sparkles,
  Search,
  Pin,
  PinOff,
  PanelLeftClose,
  PanelLeftOpen,
  Star,
} from "lucide-react";
import { lazy, Suspense, useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { cn } from "@/lib/utils";
import { useIsMobile, SHELL_BREAKPOINT } from "@/hooks/use-mobile";
import { useTheme } from "@/hooks/useTheme";
import { usePageCms } from "@/hooks/usePageCms";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { MOTION_EASE, MOTION_DURATION } from "@/lib/motion";
import { startForgeViewTransition } from "@/lib/viewTransition";
import { useAuth } from "@/context/AuthContext";
import { useApiQuery } from "@/hooks/useApi";
import type { Identity } from "@/lib/gamification";
import { RoadmapProvider, useRoadmap } from "@/context/RoadmapContext";
import { EntitlementProvider } from "@/services/entitlement.service";
import { useCampusMe } from "@/hooks/useCampus";
import { NotificationBell } from "@/features/campus/NotificationBell";
import { EmailVerifyBanner } from "@/features/account/EmailVerifyBanner";
import { AnnouncementBar } from "@/features/system/SystemStatus";
import { CommandSpotlight } from "@/components/CommandSpotlight";
import { NavScrollGuide } from "@/components/NavScrollGuide";

const PINS_KEY = "forge_rail_pins";
const DEFAULT_PINS = ["/topics", "/resume"];
const MAX_PINS = 3;
const SIDEBAR_COLLAPSED_KEY = "forge_sidebar_collapsed";
const SIDEBAR_AUTO_COLLAPSE_KEY = "forge_sidebar_auto_collapse";
const SIDEBAR_HOVER_AUTO_KEY = "forge_sidebar_hover_auto";
const SIDEBAR_TIP_COUNT_KEY = "forge_sidebar_collapse_tip_count";
const MAX_COLLAPSE_TIPS = 3;
const LONG_PRESS_MS = 500;
const EASE_OUT_CSS = `cubic-bezier(${MOTION_EASE.out.join(",")})`;
const EASE_OUT_STRONG_CSS = `cubic-bezier(${MOTION_EASE.outStrong.join(",")})`;
const OVERLAY_EXIT_S = 0.19; // ~20% faster than MOTION_DURATION.overlay (0.24s)
const UI_EXIT_S = 0.144; // ~20% faster than MOTION_DURATION.ui (0.18s)

function readPins(): string[] {
  try {
    const raw = localStorage.getItem(PINS_KEY);
    if (!raw) return DEFAULT_PINS;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed.filter((x) => typeof x === "string").slice(0, MAX_PINS);
  } catch {
    /* ignore */
  }
  return DEFAULT_PINS;
}

function readSidebarCollapsed(): boolean {
  try {
    const v = localStorage.getItem(SIDEBAR_COLLAPSED_KEY);
    if (v === "0") return false;
    return true;
  } catch {
    return true;
  }
}

function readSidebarHoverAuto(): boolean {
  try {
    const v = localStorage.getItem(SIDEBAR_HOVER_AUTO_KEY);
    if (v === "0" || v === "1") return v === "1";
    return localStorage.getItem(SIDEBAR_AUTO_COLLAPSE_KEY) !== "0";
  } catch {
    return true;
  }
}

function readCollapseTipCount(): number {
  try {
    const n = Number.parseInt(localStorage.getItem(SIDEBAR_TIP_COUNT_KEY) || "0", 10);
    return Number.isFinite(n) && n >= 0 ? n : 0;
  } catch {
    return 0;
  }
}
import { toast } from "sonner";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const GlobalAIAssistant = lazy(() =>
  import("@/components/GlobalAIAssistant").then((m) => ({ default: m.GlobalAIAssistant }))
);

const NAV_ICON_MAP: Record<string, typeof LayoutDashboard> = {
  "/dashboard": LayoutDashboard,
  "/courses": BookOpen,
  "/folio": BookMarked,
  "/topics": ListChecks,
  "/test-series": ClipboardList,
  "/projects": Hammer,
  "/ai-coach": Bot,
  "/profile": Trophy,
  "/resume": FileText,
  "/jobs": Briefcase,
  "/referrals": Gift,
  "/certificates": Award,
  "/subscription": CreditCard,
  "/settings": Settings,
};

const DEFAULT_PRIMARY_NAV = [
  { to: "/dashboard", label: "Home" },
  { to: "/courses", label: "Learn" },
  { to: "/folio", label: "Forge Folio" },
  { to: "/topics", label: "Practice" },
  { to: "/test-series", label: "Test Series" },
  { to: "/projects", label: "Challenges" },
  { to: "/ai-coach", label: "Mentor" },
  { to: "/profile", label: "Profile" },
];

// Shown only to students whose college uses Forge Campus.
const collegeNavItem = { to: "/college", icon: GraduationCap, label: "My College" };
// Doubts, people and project teams of the learner's college.
const communityNavItem = { to: "/community", icon: UsersRound, label: "Community" };

const DEFAULT_CAREER_NAV = [
  { to: "/resume", label: "Resume" },
  { to: "/jobs", label: "Jobs" },
  { to: "/referrals", label: "Referrals" },
  { to: "/certificates", label: "Certificates" },
  { to: "/subscription", label: "Billing" },
  { to: "/settings", label: "Settings" },
];

const SITE_SHELL_DEFAULTS = {
  brandName: "Forge",
  tagline: "From zero to hired",
  defaultPins: DEFAULT_PINS,
  primaryNav: DEFAULT_PRIMARY_NAV,
  careerNav: DEFAULT_CAREER_NAV,
};

const sectionTitles: Array<[string, string]> = [
  ["/dashboard", "Home"],
  ["/courses/all", "All Paths"],
  ["/courses", "Learn"],
  ["/routes/", "Engineering Route"],
  ["/folio", "Forge Folio"],
  ["/course/", "Course"],
  ["/chapter/", "Chapter"],
  ["/topics", "Practice"],
  ["/test-series", "Test Series"],
  ["/projects", "Build Challenges"],
  ["/ai-coach", "Mentor"],
  ["/profile", "Profile"],
  ["/college/drives", "Placement Drives"],
  ["/college/placements", "Placement Drives"],
  ["/college/tests", "College Tests"],
  ["/college/learn", "College Learn"],
  ["/college/results", "College Results"],
  ["/college/attempts/", "Test Result"],
  ["/college", "My College"],
  ["/community", "Community"],
  ["/resume", "Resume"],
  ["/jobs", "Jobs"],
  ["/apprenticeship/dashboard", "Apprenticeships"],
  ["/referrals", "Referrals"],
  ["/certificates", "Certificates"],
  ["/subscription", "Billing"],
  ["/settings/portfolio", "Settings · Portfolio"],
  ["/settings/account", "Settings · Account"],
  ["/settings/notifications", "Settings · Notifications"],
  ["/settings", "Settings"],
  ["/bundles/", "Course Bundle"],
];

const MobileAssistantTrigger = () => {
  const { setAssistantOpen } = useRoadmap();
  const location = useLocation();
  if (
    location.pathname.includes("/ai-coach") ||
    location.pathname.includes("/workspace") ||
    location.pathname.includes("/test-editor")
  ) {
    return null;
  }
  return (
    <button
      type="button"
      onClick={() => setAssistantOpen(true)}
      aria-label="Open AI Mentor"
      title="AI Mentor"
      className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl text-primary hover:bg-primary/10 transition-[color,background-color,transform] duration-[120ms] ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
    >
      <Sparkles className="h-[18px] w-[18px]" aria-hidden="true" />
    </button>
  );
};

export function AppLayout({ children }: { children: React.ReactNode }) {
  const isMobile = useIsMobile(SHELL_BREAKPOINT);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [mobileQuery, setMobileQuery] = useState("");
  const [pins, setPins] = useState<string[]>(readPins);
  const [pinStatus, setPinStatus] = useState("");
  const { theme, toggleTheme } = useTheme();
  const location = useLocation();
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const { content: shellCms } = usePageCms("site_shell", SITE_SHELL_DEFAULTS);
  const brandName = shellCms.brandName || "Forge";
  const brandInitial = brandName.charAt(0).toUpperCase();
  const primaryNav = (Array.isArray(shellCms.primaryNav) && shellCms.primaryNav.length > 0
    ? shellCms.primaryNav
    : DEFAULT_PRIMARY_NAV
  )
    .filter((item) => item.to !== "/apprenticeship" && item.to !== "/apprenticeships")
    .map((item) => ({
      to: item.to,
      label: item.label,
      icon: NAV_ICON_MAP[item.to] || BookOpen,
    }));
  const careerNav = (Array.isArray(shellCms.careerNav) && shellCms.careerNav.length > 0
    ? shellCms.careerNav
    : DEFAULT_CAREER_NAV
  )
    .filter((item) => item.to !== "/apprenticeship" && item.to !== "/apprenticeships")
    .map((item) => ({
      to: item.to,
      label: item.label,
      icon: NAV_ICON_MAP[item.to] || Briefcase,
    }));
  const mobileTabs = primaryNav.filter((i) =>
    ["/dashboard", "/courses", "/topics", "/projects"].includes(i.to)
  );
  useEffect(() => {
    try {
      if (!localStorage.getItem(PINS_KEY) && Array.isArray(shellCms.defaultPins) && shellCms.defaultPins.length > 0) {
        setPins(shellCms.defaultPins.filter((x) => typeof x === "string").slice(0, MAX_PINS));
      }
    } catch {
      /* ignore */
    }
  }, [shellCms.defaultPins]);
  const { data: identity } = useApiQuery<Identity>(["user-identity"], "/users/me/identity");
  const { isStudent } = useCampusMe();
  const drawerNav = isStudent
    ? [...primaryNav, collegeNavItem, communityNavItem]
    : [...primaryNav];
  // Desktop sidebar already has the bottom profile card pointing to /profile, so omit the duplicate list item.
  const desktopDrawerNav = drawerNav.filter((item) => item.to !== "/profile");
  const allMobileNav = [...drawerNav, ...careerNav];
  const mobileQ = mobileQuery.trim().toLowerCase();
  const filteredDrawerNav = mobileQ
    ? drawerNav.filter((item) => item.label.toLowerCase().includes(mobileQ))
    : drawerNav;
  const filteredCareerNav = mobileQ
    ? careerNav.filter((item) => item.label.toLowerCase().includes(mobileQ))
    : careerNav;
  const pinnedMobileItems = pins
    .map((to) => allMobileNav.find((item) => item.to === to))
    .filter((item): item is (typeof primaryNav)[0] => Boolean(item));
  const togglePin = useCallback((to: string, label: string) => {
    setPins((prev) => {
      if (prev.includes(to)) {
        const next = prev.filter((p) => p !== to);
        try { localStorage.setItem(PINS_KEY, JSON.stringify(next)); } catch { /* ignore */ }
        setPinStatus(`Unpinned ${label}.`);
        return next;
      }
      if (prev.length >= MAX_PINS) {
        const msg = "Three pins is the limit. Unpin one first.";
        setPinStatus(msg);
        toast.info(msg);
        return prev;
      }
      const next = [...prev, to];
      try { localStorage.setItem(PINS_KEY, JSON.stringify(next)); } catch { /* ignore */ }
      setPinStatus(`Pinned ${label}.`);
      return next;
    });
  }, []);
  const mainRef = useRef<HTMLElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const drawerCloseRef = useRef<HTMLButtonElement>(null);
  const mountedRef = useRef(false);
  const [headerHidden, setHeaderHidden] = useState(false);
  const [spotlightOpen, setSpotlightOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(readSidebarCollapsed);
  const [hoverExpanded, setHoverExpanded] = useState<boolean>(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState<boolean>(false);
  const [sidebarHoverAuto, setSidebarHoverAuto] = useState<boolean>(readSidebarHoverAuto);
  const [collapseTipNumber, setCollapseTipNumber] = useState<number | null>(null);
  const sidebarRef = useRef<HTMLElement>(null);
  const autoCollapseTimerRef = useRef<number | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressFiredRef = useRef(false);
  const tipTimerRef = useRef<number | null>(null);
  const suppressHoverUntilRef = useRef<number>(0);
  const prefersReduced = useReducedMotion();

  const clearAutoCollapseTimer = useCallback(() => {
    if (autoCollapseTimerRef.current) {
      window.clearTimeout(autoCollapseTimerRef.current);
      autoCollapseTimerRef.current = null;
    }
  }, []);

  const showCollapseTipIfNeeded = useCallback(() => {
    if (!readSidebarHoverAuto()) return;
    const seen = readCollapseTipCount();
    if (seen >= MAX_COLLAPSE_TIPS) return;
    const nextCount = seen + 1;
    try {
      localStorage.setItem(SIDEBAR_TIP_COUNT_KEY, String(nextCount));
    } catch {
      /* ignore */
    }
    setCollapseTipNumber(nextCount);
    if (tipTimerRef.current) window.clearTimeout(tipTimerRef.current);
    tipTimerRef.current = window.setTimeout(() => {
      setCollapseTipNumber(null);
      tipTimerRef.current = null;
    }, 5500);
  }, []);

  const setSidebarCollapsedPersisted = useCallback((next: boolean) => {
    setSidebarCollapsed((prev) => {
      if (prev === next) return prev;
      try {
        localStorage.setItem(SIDEBAR_COLLAPSED_KEY, next ? "1" : "0");
      } catch {
        /* ignore */
      }
      if (next) {
        showCollapseTipIfNeeded();
      } else {
        setCollapseTipNumber(null);
      }
      return next;
    });
  }, [showCollapseTipIfNeeded]);

  const toggleSidebarCollapsed = useCallback(() => {
    clearAutoCollapseTimer();
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_COLLAPSED_KEY, next ? "1" : "0");
      } catch {
        /* ignore */
      }
      if (next) {
        showCollapseTipIfNeeded();
      } else {
        setCollapseTipNumber(null);
      }
      return next;
    });
  }, [clearAutoCollapseTimer, showCollapseTipIfNeeded]);

  const toggleAutoCollapse = useCallback(() => {
    setSidebarHoverAuto((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_HOVER_AUTO_KEY, next ? "1" : "0");
        localStorage.setItem(SIDEBAR_AUTO_COLLAPSE_KEY, next ? "1" : "0");
      } catch {
        /* ignore */
      }
      if (!next) {
        clearAutoCollapseTimer();
        // Keep currently hovered sidebar pinned open instead of snapping shut under the pointer
        setHoverExpanded((currentlyHovered) => {
          if (currentlyHovered) {
            setSidebarCollapsed(false);
            try { localStorage.setItem(SIDEBAR_COLLAPSED_KEY, "0"); } catch { /* ignore */ }
          }
          return false;
        });
        setCollapseTipNumber(null);
        toast.info("Hover-open & auto-close turned off. Sidebar stays manual (pin/collapse by click).");
      } else {
        toast.info("Hover-open & auto-close turned on. Hover rail to peek, or hold button to turn off.");
      }
      return next;
    });
  }, [clearAutoCollapseTimer]);

  const startLongPress = useCallback((e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    longPressFiredRef.current = false;
    if (longPressTimerRef.current) window.clearTimeout(longPressTimerRef.current);
    longPressTimerRef.current = window.setTimeout(() => {
      longPressFiredRef.current = true;
      longPressTimerRef.current = null;
      toggleAutoCollapse();
    }, LONG_PRESS_MS);
  }, [toggleAutoCollapse]);

  const cancelLongPress = useCallback(() => {
    if (longPressTimerRef.current) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  }, []);

  const handleToggleClick = useCallback(() => {
    if (longPressFiredRef.current) {
      longPressFiredRef.current = false;
      return;
    }
    toggleSidebarCollapsed();
  }, [toggleSidebarCollapsed]);

  useEffect(() => {
    const onSuppressHover = (ev: Event) => {
      const detail = (ev as CustomEvent<{ durationMs?: number }>).detail;
      const ms = typeof detail?.durationMs === "number" ? detail.durationMs : 650;
      suppressHoverUntilRef.current = Date.now() + ms;
      clearAutoCollapseTimer();
      setHoverExpanded(false);
    };
    window.addEventListener("forge:suppress-sidebar-hover", onSuppressHover);
    return () => {
      window.removeEventListener("forge:suppress-sidebar-hover", onSuppressHover);
      clearAutoCollapseTimer();
      if (longPressTimerRef.current) window.clearTimeout(longPressTimerRef.current);
      if (tipTimerRef.current) window.clearTimeout(tipTimerRef.current);
    };
  }, [clearAutoCollapseTimer]);

  // Desktop keyboard shortcut: "[" / "]" collapses or expands the sidebar.
  useEffect(() => {
    if (isMobile) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inEditable =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable ||
          Boolean(target.closest(".monaco-editor")));
      if (inEditable || e.metaKey || e.ctrlKey || e.altKey || spotlightOpen) return;
      if (e.key === "[") {
        clearAutoCollapseTimer();
        setSidebarCollapsedPersisted(true);
      } else if (e.key === "]") {
        clearAutoCollapseTimer();
        setSidebarCollapsedPersisted(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [clearAutoCollapseTimer, isMobile, setSidebarCollapsedPersisted, spotlightOpen]);

  // Desktop auto-collapse when clicking outside the expanded sidebar (only while hover-auto mode is enabled).
  useEffect(() => {
    if (isMobile || sidebarCollapsed || !sidebarHoverAuto || spotlightOpen) return;
    const onOutsidePointer = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (sidebarRef.current?.contains(target)) return;
      clearAutoCollapseTimer();
      setHoverExpanded(false);
      setSidebarCollapsedPersisted(true);
    };
    document.addEventListener("pointerdown", onOutsidePointer);
    return () => document.removeEventListener("pointerdown", onOutsidePointer);
  }, [clearAutoCollapseTimer, isMobile, setSidebarCollapsedPersisted, sidebarHoverAuto, sidebarCollapsed, spotlightOpen]);

  const currentSection =
    sectionTitles.find(([prefix]) => location.pathname.startsWith(prefix))?.[1] ?? "Forge";

  // Reset header, close mobile drawer, and auto-collapse desktop sidebar/menus on route change.
  useEffect(() => {
    setHeaderHidden(false);
    setSidebarOpen(false);
    setHoverExpanded(false);
    setAccountMenuOpen(false);
    setMobileQuery("");
    if (!mountedRef.current) {
      mountedRef.current = true;
      return;
    }
    if (!isMobile && sidebarHoverAuto) {
      clearAutoCollapseTimer();
      setSidebarCollapsedPersisted(true);
    }
    mainRef.current?.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname]);

  // Sync pins if changed from desktop ForgeRail or another tab.
  useEffect(() => {
    if (sidebarOpen) {
      setPins(readPins());
      setPinStatus("");
    }
  }, [sidebarOpen]);

  // Lock background scroll and allow Escape close while the mobile drawer is open.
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

  // Hide the top header chrome completely inside /chapter/ so the Forge chapter sticky bar owns the top edge cleanly.
  const isChapterRoute = location.pathname.startsWith("/chapter/");
  useEffect(() => {
    if (isChapterRoute) {
      setHeaderHidden(false);
      return;
    }
    let lastY = window.scrollY || 0;
    let rafId = 0;

    const update = () => {
      rafId = 0;
      const y = window.scrollY || 0;
      if (spotlightOpen || sidebarOpen || y <= 32) {
        setHeaderHidden(false);
        lastY = y;
        return;
      }
      const delta = y - lastY;
      if (delta >= 8 && y > 72) {
        setHeaderHidden(true);
        lastY = y;
      } else if (delta <= -8) {
        setHeaderHidden(false);
        lastY = y;
      }
    };

    const onScroll = () => {
      if (!rafId) rafId = window.requestAnimationFrame(update);
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [isChapterRoute, spotlightOpen, sidebarOpen]);

  const headerOffset = isChapterRoute || headerHidden ? "0px" : isMobile ? "56px" : "64px";
  const effectiveCollapsed = sidebarCollapsed && !hoverExpanded;
  const sidebarWidth = isMobile ? "0px" : sidebarCollapsed ? "72px" : "260px";
  const asideWidth = isMobile ? "0px" : effectiveCollapsed ? "72px" : "260px";

  const handleRailNavigate = useCallback(
    (to: string) => {
      if (location.pathname === to) return;
      startForgeViewTransition(() => {
        flushSync(() => {
          navigate(to);
        });
      });
    },
    [location.pathname, navigate]
  );

  const themeButton = (className?: string) => (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={theme === "light" ? "Switch to dark mode" : "Switch to light mode"}
      title={theme === "light" ? "Dark mode" : "Light mode"}
      className={cn(
        "min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl text-muted-foreground hover:bg-secondary hover:text-foreground transition-[color,background-color,transform] duration-[120ms] ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
        className
      )}
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={theme}
          initial={
            prefersReduced
              ? false
              : { opacity: 0, transform: "rotate(-20deg) scale(0.95)" }
          }
          animate={{
            opacity: 1,
            transform: "rotate(0deg) scale(1)",
            transition: { duration: prefersReduced ? 0 : MOTION_DURATION.micro, ease: MOTION_EASE.out },
          }}
          exit={
            prefersReduced
              ? { opacity: 0, transition: { duration: 0 } }
              : {
                  opacity: 0,
                  transform: "rotate(20deg) scale(0.95)",
                  transition: { duration: MOTION_DURATION.micro, ease: MOTION_EASE.out },
                }
          }
          className="block"
        >
          {theme === "light" ? (
            <Moon className="h-[18px] w-[18px]" aria-hidden="true" />
          ) : (
            <Sun className="h-[18px] w-[18px]" aria-hidden="true" />
          )}
        </motion.span>
      </AnimatePresence>
    </button>
  );

  const displayName = (user?.full_name || "User")
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase());
  const initial = (displayName[0] || user?.email?.[0] || "U").toUpperCase();

  const accountMenu = (
    <DropdownMenu modal={false} open={accountMenuOpen} onOpenChange={setAccountMenuOpen}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label="Account menu"
          title="Account menu"
          className={cn(
            "flex min-h-11 min-w-11 items-center justify-center rounded-full transition-[color,background-color,transform] duration-[120ms] ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            isMobile ? "gap-1.5 p-1 hover:bg-secondary" : "text-muted-foreground hover:text-foreground hover:bg-secondary"
          )}
        >
          {isMobile ? (
            <>
              <span className="h-8 w-8 rounded-full bg-ink flex items-center justify-center text-ink-foreground font-sans font-bold text-sm">
                {initial}
              </span>
              <ChevronDown className="h-3.5 w-3.5 text-muted-foreground hidden sm:block" aria-hidden="true" />
            </>
          ) : (
            <MoreVertical className="h-[18px] w-[18px]" aria-hidden="true" />
          )}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel className="font-normal">
          <p className="text-sm font-semibold">{displayName}</p>
          <p className="text-[13px] text-muted-foreground break-all">{user?.email}</p>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <RouterNavLink to="/profile" onClick={() => setAccountMenuOpen(false)}>
            <Trophy className="mr-2 h-4 w-4" />
            Profile
          </RouterNavLink>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <RouterNavLink to="/settings" onClick={() => setAccountMenuOpen(false)}>
            <Settings className="mr-2 h-4 w-4" />
            Settings
          </RouterNavLink>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <RouterNavLink to="/subscription" onClick={() => setAccountMenuOpen(false)}>
            <CreditCard className="mr-2 h-4 w-4" />
            Billing
          </RouterNavLink>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => logout()} className="text-destructive focus:text-destructive">
          <LogOut className="mr-2 h-4 w-4" />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  return (
    <EntitlementProvider>
      <RoadmapProvider>
        <div
          className="min-h-screen bg-depth overflow-x-clip"
          style={
            {
              "--forge-header-offset": headerOffset,
              "--forge-sidebar-width": sidebarWidth,
            } as CSSProperties
          }
        >
          <a
            href="#main-content"
            className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:rounded-lg focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-primary-foreground"
          >
            Skip to main content
          </a>

          {/* Desktop only: Classic Sidebar (collapsible 260px <-> 72px) + Find Spotlight */}
          {!isMobile && (
            <>
              <aside
                ref={sidebarRef}
                aria-label="Sidebar"
                onPointerEnter={() => {
                  if (Date.now() < suppressHoverUntilRef.current) return;
                  clearAutoCollapseTimer();
                  if (sidebarHoverAuto && sidebarCollapsed) setHoverExpanded(true);
                }}
                onPointerLeave={() => {
                  if (spotlightOpen) return;
                  if (sidebarRef.current?.querySelector(':focus-visible')) return;
                  clearAutoCollapseTimer();
                  if (!sidebarHoverAuto) return;
                  autoCollapseTimerRef.current = window.setTimeout(() => {
                    autoCollapseTimerRef.current = null;
                    setHoverExpanded(false);
                    if (!sidebarCollapsed) {
                      setSidebarCollapsedPersisted(true);
                    }
                  }, 180);
                }}
                style={{
                  width: asideWidth,
                  transition: prefersReduced
                    ? "none"
                    : `width ${MOTION_DURATION.overlay * 1000}ms ${EASE_OUT_STRONG_CSS}`,
                  viewTransitionName: "forge-sidebar",
                }}
                className={cn(
                  "fixed left-0 top-0 bottom-0 bg-background text-foreground z-40 flex flex-col border-r border-border overflow-x-hidden",
                  hoverExpanded && sidebarCollapsed && "shadow-2xl"
                )}
              >
                {/* Header: Brand + Collapse Toggle */}
                <div
                  className={cn(
                    "h-16 border-b border-border/80 flex items-center shrink-0",
                    effectiveCollapsed ? "justify-center px-2" : "justify-between pl-5 pr-2.5"
                  )}
                >
                  {!effectiveCollapsed ? (
                    <div className="min-w-0">
                      <RouterNavLink
                        to="/dashboard"
                        onClick={() => setHoverExpanded(false)}
                        className="font-display text-xl font-bold text-foreground tracking-tight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md"
                      >
                        {brandName}
                      </RouterNavLink>
                      <p className="text-[13px] text-muted-foreground truncate">{shellCms.tagline}</p>
                    </div>
                  ) : (
                    <RouterNavLink
                      to="/dashboard"
                      aria-label={`${brandName} Home`}
                      title={`${brandName} Home`}
                      className="flex h-11 w-11 items-center justify-center rounded-xl bg-ink font-display text-lg font-bold text-ink-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {brandInitial}
                    </RouterNavLink>
                  )}
                  {!effectiveCollapsed && (
                    <button
                      type="button"
                      onClick={() => {
                        setHoverExpanded(false);
                        handleToggleClick();
                      }}
                      onPointerDown={startLongPress}
                      onPointerUp={cancelLongPress}
                      onPointerLeave={cancelLongPress}
                      onPointerCancel={cancelLongPress}
                      data-testid="sidebar-collapse-btn"
                      aria-label="Collapse sidebar (hold to toggle hover-open and auto-close)"
                      title={`Collapse sidebar ([) · Hold to turn hover-open & auto-close ${sidebarHoverAuto ? "off" : "on"}`}
                      className="relative min-h-11 min-w-11 shrink-0 inline-flex items-center justify-center rounded-xl text-muted-foreground hover:bg-secondary hover:text-foreground active:scale-[0.97] active:ring-2 active:ring-primary/60 active:bg-secondary transition-[color,background-color,box-shadow,transform] duration-[120ms] ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring select-none touch-none"
                    >
                      <PanelLeftClose className="h-[18px] w-[18px]" aria-hidden="true" />
                      {sidebarHoverAuto && (
                        <span
                          aria-hidden="true"
                          className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-primary"
                        />
                      )}
                    </button>
                  )}
                </div>

                {/* Find trigger (opens centered Spotlight Command Palette via Ctrl+K) */}
                <div className={cn("pt-3 pb-1 shrink-0", effectiveCollapsed ? "px-2.5" : "px-3")}>
                  <button
                    type="button"
                    onClick={() => setSpotlightOpen(true)}
                    aria-label="Find any page"
                    title="Find any page ( Ctrl+K )"
                    className={cn(
                      "flex min-h-11 w-full items-center rounded-xl border border-border bg-secondary/50 text-muted-foreground hover:border-input hover:bg-secondary hover:text-foreground transition-[color,background-color,border-color,transform] duration-[120ms] ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      effectiveCollapsed ? "justify-center px-0" : "justify-between px-3 gap-2"
                    )}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Search className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
                      {!effectiveCollapsed && (
                        <span className="text-sm font-semibold truncate">Find page…</span>
                      )}
                    </span>
                    {!effectiveCollapsed && (
                      <kbd className="rounded bg-background border border-border px-1.5 py-0.5 font-mono text-[13px] leading-none text-foreground shrink-0">
                        Ctrl+K
                      </kbd>
                    )}
                  </button>
                </div>

                {/* Classic Journey & Career center nav */}
                <NavScrollGuide
                  ariaLabel="Main"
                  compact={effectiveCollapsed}
                  className={cn(
                    "py-2 space-y-0.5",
                    effectiveCollapsed ? "px-2.5" : "px-3"
                  )}
                >
                  {!effectiveCollapsed && (
                    <p className="text-[13px] font-semibold text-muted-foreground px-3 pt-1 pb-1">
                      Journey
                    </p>
                  )}
                  {desktopDrawerNav.map((item) => (
                    <RouterNavLink
                      key={item.to}
                      to={item.to}
                      end={item.to === "/dashboard"}
                      onClick={() => setHoverExpanded(false)}
                      aria-label={item.to === "/projects" ? `${item.label} (Most loved)` : item.label}
                      title={
                        effectiveCollapsed
                          ? item.to === "/projects"
                            ? `${item.label} (Most loved)`
                            : item.label
                          : undefined
                      }
                      className={({ isActive }) =>
                        cn(
                          "flex min-h-11 items-center rounded-xl text-sm font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          effectiveCollapsed ? "justify-center px-0" : "gap-3 px-3 py-2",
                          isActive
                            ? "bg-primary text-primary-foreground shadow-sm"
                            : "text-muted-foreground hover:bg-secondary/80 hover:text-foreground"
                        )
                      }
                    >
                      <span className="relative inline-flex shrink-0">
                        <item.icon className="h-[18px] w-[18px]" aria-hidden="true" />
                        {item.to === "/projects" && (
                          <Star
                            className="h-2.5 w-2.5 fill-learn text-learn absolute -top-1 -right-1.5 drop-shadow-[0_0_2px_rgba(0,0,0,0.45)]"
                            aria-hidden="true"
                          />
                        )}
                      </span>
                      {!effectiveCollapsed && (
                        <span className="flex flex-1 min-w-0 items-center justify-between gap-2">
                          <span className="truncate">{item.label}</span>
                          {item.to === "/projects" && (
                            <span className="text-xs font-semibold opacity-80 shrink-0">Loved</span>
                          )}
                        </span>
                      )}
                    </RouterNavLink>
                  ))}

                  <div className="pt-3 mt-3 border-t border-border/80">
                    {!effectiveCollapsed && (
                      <p className="text-[13px] font-semibold text-muted-foreground px-3 pt-1 pb-1">
                        Career center
                      </p>
                    )}
                    {careerNav.map((item) => (
                      <RouterNavLink
                        key={item.to}
                        to={item.to}
                        onClick={() => setHoverExpanded(false)}
                        aria-label={item.label}
                        title={effectiveCollapsed ? item.label : undefined}
                        className={({ isActive }) =>
                          cn(
                            "flex min-h-11 items-center rounded-xl text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                            effectiveCollapsed ? "justify-center px-0" : "gap-3 px-3 py-2",
                            isActive
                              ? "bg-secondary text-foreground"
                              : "text-muted-foreground hover:bg-secondary/80 hover:text-foreground"
                          )
                        }
                      >
                        <item.icon className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
                        {!effectiveCollapsed && <span className="truncate">{item.label}</span>}
                      </RouterNavLink>
                    ))}
                  </div>
                </NavScrollGuide>

                {/* Expand button shown neatly at bottom when collapsed */}
                {effectiveCollapsed && (
                  <div className="px-2.5 pt-2">
                    <button
                      type="button"
                      onClick={handleToggleClick}
                      onPointerDown={startLongPress}
                      onPointerUp={cancelLongPress}
                      onPointerLeave={cancelLongPress}
                      onPointerCancel={cancelLongPress}
                      data-testid="sidebar-expand-btn"
                      aria-label="Expand sidebar (hold to toggle hover-open and auto-close)"
                      title={`Expand sidebar (]) · Hold to turn hover-open & auto-close ${sidebarHoverAuto ? "off" : "on"}`}
                      className="relative min-h-11 w-full inline-flex items-center justify-center rounded-xl text-muted-foreground hover:bg-secondary hover:text-foreground active:scale-[0.97] active:ring-2 active:ring-primary/60 active:bg-secondary transition-[color,background-color,box-shadow,transform] duration-[120ms] ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring select-none touch-none"
                    >
                      <PanelLeftOpen className="h-[18px] w-[18px]" aria-hidden="true" />
                      {sidebarHoverAuto && (
                        <span
                          aria-hidden="true"
                          className="absolute right-2.5 top-2 h-1.5 w-1.5 rounded-full bg-primary"
                        />
                      )}
                    </button>
                  </div>
                )}

                {/* Bottom Profile Card */}
                <RouterNavLink
                  to="/profile"
                  onClick={() => setHoverExpanded(false)}
                  title={
                    effectiveCollapsed
                      ? `${displayName} · Lv ${identity?.level || (user as any)?.level || 1}`
                      : undefined
                  }
                  className={({ isActive }) =>
                    cn(
                      "m-2.5 flex items-center rounded-xl border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      isActive
                        ? "border-primary/50 bg-primary/10"
                        : "border-border bg-secondary/40 hover:bg-secondary/80",
                      effectiveCollapsed ? "justify-center p-1.5" : "gap-3 p-2"
                    )
                  }
                >
                  <span className="h-9 w-9 shrink-0 rounded-full bg-primary flex items-center justify-center text-primary-foreground font-sans font-bold text-sm">
                    {initial}
                  </span>
                  {!effectiveCollapsed && (
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm font-semibold text-foreground truncate">
                        {displayName}
                      </span>
                      <span className="block text-[13px] text-muted-foreground truncate tabular-nums">
                        {identity?.identity.title || "Novice Coder"} · Lv{" "}
                        {identity?.level || (user as any)?.level || 1} ·{" "}
                        {identity?.xp || (user as any)?.xp || 0} XP
                      </span>
                    </span>
                  )}
                </RouterNavLink>
              </aside>

              {/* Desktop-only tip shown on the 1st, 2nd, and 3rd time the sidebar collapses */}
              <AnimatePresence>
                {sidebarCollapsed && collapseTipNumber !== null && (
                  <motion.div
                    role="status"
                    data-testid="sidebar-autocollapse-tip"
                    initial={
                      prefersReduced
                        ? false
                        : { opacity: 0, transform: "translate3d(-4px, 0, 0) scale(0.96)" }
                    }
                    animate={{
                      opacity: 1,
                      transform: "translate3d(0, 0, 0) scale(1)",
                      transition: {
                        duration: prefersReduced ? 0 : MOTION_DURATION.ui,
                        ease: MOTION_EASE.out,
                      },
                    }}
                    exit={
                      prefersReduced
                        ? { opacity: 0, transition: { duration: 0 } }
                        : {
                            opacity: 0,
                            transform: "translate3d(-4px, 0, 0) scale(0.96)",
                            transition: { duration: UI_EXIT_S, ease: MOTION_EASE.out },
                          }
                    }
                    className="fixed left-[84px] bottom-[72px] z-50 flex items-start gap-2.5 max-w-[264px] rounded-xl border border-border bg-card px-3.5 py-2.5 text-[13px] leading-5 text-foreground shadow-card-hover will-change-transform"
                  >
                    <p className="min-w-0 flex-1">
                      <span className="font-semibold">Tip ({collapseTipNumber}/{MAX_COLLAPSE_TIPS}):</span>{" "}
                      Hold the expand or collapse button to toggle hover-open &amp; auto-close on or off.
                    </p>
                    <button
                      type="button"
                      aria-label="Dismiss tip"
                      onClick={() => setCollapseTipNumber(null)}
                      className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground transition-colors duration-[120ms] motion-reduce:transition-none"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>

              <CommandSpotlight
                open={spotlightOpen}
                onOpenChange={setSpotlightOpen}
                onNavigate={handleRailNavigate}
                sidebarCollapsed={sidebarCollapsed}
                onToggleSidebar={toggleSidebarCollapsed}
              />
            </>
          )}

          {/* Mobile Top Bar (classic hamburger + drawer, hidden inside active chapter) */}
          {isMobile && !isChapterRoute && (
            <header
              onFocusCapture={() => setHeaderHidden(false)}
              className={cn(
                "fixed top-0 left-0 right-0 h-14 surface-chrome z-30 flex items-center justify-between px-3 border-b border-border/60 transition-transform duration-[180ms] ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none will-change-transform",
                headerHidden ? "-translate-y-full pointer-events-none" : "translate-y-0"
              )}
            >
              <div className="flex items-center">
                <button
                  ref={menuButtonRef}
                  type="button"
                  onClick={() => setSidebarOpen(!sidebarOpen)}
                  aria-label={sidebarOpen ? "Close menu" : "Open menu"}
                  aria-expanded={sidebarOpen}
                  className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl hover:bg-secondary transition-[background-color,transform] duration-[120ms] ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  {sidebarOpen ? (
                    <X className="h-5 w-5 text-foreground" aria-hidden="true" />
                  ) : (
                    <Menu className="h-5 w-5 text-foreground" aria-hidden="true" />
                  )}
                </button>
                <RouterNavLink
                  to="/dashboard"
                  className="ml-1.5 inline-flex min-h-11 items-center gap-2 font-display text-lg font-bold text-foreground tracking-tight"
                >
                  {brandName}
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

          {/* Mobile Slide-In Drawer (reverted classic mobile nav) */}
          <AnimatePresence>
            {isMobile && sidebarOpen && (
              <>
                <motion.div
                  aria-hidden="true"
                  initial={prefersReduced ? false : { opacity: 0 }}
                  animate={{
                    opacity: 1,
                    transition: {
                      duration: prefersReduced ? 0 : MOTION_DURATION.overlay,
                      ease: MOTION_EASE.out,
                    },
                  }}
                  exit={{
                    opacity: 0,
                    transition: {
                      duration: prefersReduced ? 0 : OVERLAY_EXIT_S,
                      ease: MOTION_EASE.out,
                    },
                  }}
                  className="fixed inset-0 bg-foreground/20 backdrop-blur-sm z-40"
                  onClick={() => setSidebarOpen(false)}
                />
                <motion.aside
                  role="dialog"
                  aria-modal="true"
                  aria-label="Navigation menu"
                  initial={prefersReduced ? false : { transform: "translate3d(-100%, 0, 0)" }}
                  animate={{
                    transform: "translate3d(0%, 0, 0)",
                    transition: {
                      duration: prefersReduced ? 0 : MOTION_DURATION.overlay,
                      ease: MOTION_EASE.out,
                    },
                  }}
                  exit={
                    prefersReduced
                      ? { opacity: 0, transition: { duration: 0 } }
                      : {
                          transform: "translate3d(-100%, 0, 0)",
                          transition: { duration: OVERLAY_EXIT_S, ease: MOTION_EASE.out },
                        }
                  }
                  className="fixed left-0 top-0 bottom-0 w-72 max-w-[85vw] bg-card z-50 shadow-card-hover flex flex-col border-r border-border/70 will-change-transform"
                >
                  <div className="p-4 pb-3 border-b border-border/40 space-y-3">
                    <div className="flex items-center justify-between">
                      <p className="font-display text-xl font-bold text-foreground tracking-tight">{brandName}</p>
                      <div className="flex items-center gap-1">
                        {themeButton()}
                        <button
                          ref={drawerCloseRef}
                          type="button"
                          onClick={() => {
                            setSidebarOpen(false);
                            menuButtonRef.current?.focus();
                          }}
                          aria-label="Close navigation menu"
                          className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl hover:bg-secondary transition-[background-color,transform] duration-[120ms] ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        >
                          <X className="h-5 w-5 text-foreground" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                    <div className="relative">
                      <Search
                        className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground"
                        aria-hidden="true"
                      />
                      <input
                        type="search"
                        value={mobileQuery}
                        onChange={(e) => setMobileQuery(e.target.value)}
                        placeholder="Find any page"
                        aria-label="Find any page"
                        className="w-full min-h-11 rounded-xl border border-input bg-background pl-9 pr-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                      />
                    </div>
                  </div>
                  <NavScrollGuide ariaLabel="Main" className="p-3 space-y-0.5">
                    <p
                      role="status"
                      aria-live="polite"
                      className={cn(
                        "px-3 text-[13px] font-semibold text-primary",
                        pinStatus ? "pb-2" : "sr-only"
                      )}
                    >
                      {pinStatus}
                    </p>

                    {!mobileQ && pinnedMobileItems.length > 0 && (
                      <div className="pb-2 mb-2 border-b border-border/40">
                        <div className="flex items-center justify-between px-3 pt-1 pb-1">
                          <p className="text-[13px] font-semibold text-muted-foreground">Pinned</p>
                          <span className="text-[13px] text-muted-foreground tabular-nums">
                            {pins.length}/{MAX_PINS}
                          </span>
                        </div>
                        {pinnedMobileItems.map((item) => (
                          <div key={`pin-${item.to}`} className="flex items-center gap-1">
                            <RouterNavLink
                              to={item.to}
                              end={item.to === "/dashboard"}
                              onClick={() => setSidebarOpen(false)}
                              className={({ isActive }) =>
                                cn(
                                  "flex flex-1 min-h-11 items-center gap-3 px-3 py-2 rounded-xl text-sm font-semibold transition-colors",
                                  isActive
                                    ? "bg-primary text-primary-foreground"
                                    : "text-foreground hover:bg-secondary/80"
                                )
                              }
                            >
                              <item.icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                              <span className="truncate">{item.label}</span>
                            </RouterNavLink>
                            <button
                              type="button"
                              onClick={() => togglePin(item.to, item.label)}
                              aria-label={`Unpin ${item.label}`}
                              aria-pressed={true}
                              className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl text-primary hover:bg-secondary transition-colors"
                            >
                              <PinOff className="h-4 w-4" aria-hidden="true" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}

                    {filteredDrawerNav.length > 0 && (
                      <>
                        <p className="text-[13px] font-semibold text-muted-foreground px-3 pt-1 pb-1">
                          Journey
                        </p>
                        {filteredDrawerNav.map((item) => {
                          const pinned = pins.includes(item.to);
                          return (
                            <div key={item.to} className="flex items-center gap-1">
                              <RouterNavLink
                                to={item.to}
                                end={item.to === "/dashboard"}
                                onClick={() => setSidebarOpen(false)}
                                className={({ isActive }) =>
                                  cn(
                                    "flex flex-1 min-h-11 items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold transition-colors duration-150",
                                    isActive
                                      ? "bg-primary text-primary-foreground shadow-sm"
                                      : "text-muted-foreground hover:bg-secondary/80 hover:text-foreground"
                                  )
                                }
                              >
                                <span className="relative inline-flex shrink-0">
                                  <item.icon className="h-[18px] w-[18px]" aria-hidden="true" />
                                  {item.to === "/projects" && (
                                    <Star
                                      className="h-2.5 w-2.5 fill-learn text-learn absolute -top-1 -right-1.5 drop-shadow-[0_0_2px_rgba(0,0,0,0.45)]"
                                      aria-hidden="true"
                                    />
                                  )}
                                </span>
                                <span className="truncate">{item.label}</span>
                              </RouterNavLink>
                              <button
                                type="button"
                                onClick={() => togglePin(item.to, item.label)}
                                aria-label={`${pinned ? "Unpin" : "Pin"} ${item.label}`}
                                aria-pressed={pinned}
                                className={cn(
                                  "min-h-11 min-w-11 shrink-0 inline-flex items-center justify-center rounded-xl transition-colors",
                                  pinned
                                    ? "text-primary hover:bg-secondary"
                                    : "text-muted-foreground hover:bg-secondary hover:text-primary"
                                )}
                              >
                                {pinned ? (
                                  <PinOff className="h-4 w-4" aria-hidden="true" />
                                ) : (
                                  <Pin className="h-4 w-4" aria-hidden="true" />
                                )}
                              </button>
                            </div>
                          );
                        })}
                      </>
                    )}

                    {filteredCareerNav.length > 0 && (
                      <div className="pt-3 mt-3 border-t border-border/40">
                        <p className="text-[13px] font-semibold text-muted-foreground px-3 pt-1 pb-1">
                          Career center
                        </p>
                        {filteredCareerNav.map((item) => {
                          const pinned = pins.includes(item.to);
                          return (
                            <div key={item.to} className="flex items-center gap-1">
                              <RouterNavLink
                                to={item.to}
                                onClick={() => setSidebarOpen(false)}
                                className={({ isActive }) =>
                                  cn(
                                    "flex flex-1 min-h-11 items-center gap-3 px-3 py-2 rounded-xl text-[13px] font-semibold transition-colors duration-150 motion-reduce:transition-none",
                                    isActive
                                      ? "bg-secondary text-foreground"
                                      : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground"
                                  )
                                }
                              >
                                <item.icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                                <span className="truncate">{item.label}</span>
                              </RouterNavLink>
                              <button
                                type="button"
                                onClick={() => togglePin(item.to, item.label)}
                                aria-label={`${pinned ? "Unpin" : "Pin"} ${item.label}`}
                                aria-pressed={pinned}
                                className={cn(
                                  "min-h-11 min-w-11 shrink-0 inline-flex items-center justify-center rounded-xl transition-colors",
                                  pinned
                                    ? "text-primary hover:bg-secondary"
                                    : "text-muted-foreground hover:bg-secondary hover:text-primary"
                                )}
                              >
                                {pinned ? (
                                  <PinOff className="h-4 w-4" aria-hidden="true" />
                                ) : (
                                  <Pin className="h-4 w-4" aria-hidden="true" />
                                )}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {filteredDrawerNav.length === 0 && filteredCareerNav.length === 0 && (
                      <p className="px-3 py-8 text-center text-sm text-muted-foreground">
                        No page matches “{mobileQuery}”. Try another word.
                      </p>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setSidebarOpen(false);
                        logout();
                      }}
                      className="mt-3 w-full flex min-h-11 items-center gap-3 px-3 py-2 rounded-xl text-[13px] font-semibold text-muted-foreground hover:text-destructive"
                    >
                      <LogOut className="h-4 w-4" aria-hidden="true" /> Sign out
                    </button>
                  </NavScrollGuide>
                  <RouterNavLink
                    to="/profile"
                    onClick={() => setSidebarOpen(false)}
                    className="m-3 flex items-center gap-3 p-2 rounded-xl border border-border/60 hover:bg-secondary/80 transition-colors"
                  >
                    <span className="h-9 w-9 shrink-0 rounded-xl bg-primary flex items-center justify-center text-primary-foreground font-display font-bold text-sm">
                      {initial}
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm font-semibold text-foreground truncate">
                        {displayName}
                      </span>
                      <span className="block text-[13px] text-muted-foreground truncate">
                        <span className="text-reward-text font-semibold">
                          {identity?.identity.title || "Novice Coder"}
                        </span>{" "}
                        · Lv {identity?.level || (user as any)?.level || 1} ·{" "}
                        {identity?.xp || (user as any)?.xp || 0} XP
                      </span>
                    </span>
                  </RouterNavLink>
                </motion.aside>
              </>
            )}
          </AnimatePresence>

          {/* Mobile Floating Bottom Nav — classic pill bar (13px floor, >=44px tap targets) */}
          {isMobile && (
            <nav
              aria-label="Quick"
              className="fixed bottom-3 left-0 right-0 z-30 flex justify-center pb-[env(safe-area-inset-bottom)]"
            >
              <div className="surface-chrome floating-nav border border-border/60 flex justify-around gap-0.5 py-1.5 px-2 w-[calc(100%-1rem)] max-w-md">
                {mobileTabs.map((item) => (
                  <RouterNavLink
                    key={item.to}
                    to={item.to}
                    end={item.to === "/dashboard"}
                    className={({ isActive }) =>
                      cn(
                        "flex flex-1 min-h-11 flex-col items-center justify-center gap-0.5 py-1 px-0.5 rounded-xl text-[13px] font-semibold leading-tight transition-[color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100 relative min-w-0",
                        isActive ? "text-primary" : "text-muted-foreground"
                      )
                    }
                  >
                    {({ isActive }) => (
                      <>
                        {isActive && (
                          <span
                            aria-hidden="true"
                            className="absolute -top-1 w-6 h-1 rounded-full bg-primary"
                          />
                        )}
                        <span className="relative inline-flex shrink-0">
                          <item.icon
                            className={cn(
                              "h-[18px] w-[18px] transition-transform duration-[180ms] ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none motion-reduce:scale-100",
                              isActive && "scale-110"
                            )}
                            aria-hidden="true"
                          />
                          {item.to === "/projects" && (
                            <Star
                              className="h-2.5 w-2.5 fill-learn text-learn absolute -top-1 -right-1.5 drop-shadow-[0_0_2px_rgba(0,0,0,0.4)]"
                              aria-hidden="true"
                            />
                          )}
                        </span>
                        <span className="truncate max-w-full">{item.label}</span>
                      </>
                    )}
                  </RouterNavLink>
                ))}
                <button
                  type="button"
                  onClick={() => setSidebarOpen(true)}
                  aria-label="More: all sections"
                  className="flex flex-1 min-h-11 flex-col items-center justify-center gap-0.5 py-1 px-0.5 rounded-xl text-[13px] font-semibold leading-tight text-muted-foreground transition-[color,transform] duration-[120ms] ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100 min-w-0"
                >
                  <MoreHorizontal className="h-[18px] w-[18px]" aria-hidden="true" />
                  <span>More</span>
                </button>
              </div>
            </nav>
          )}

          {/* Desktop Top Bar — classic header, hidden inside chapter workspace so chapter bar docks directly at top */}
          {!isMobile && !isChapterRoute && (
            <header
              onFocusCapture={() => setHeaderHidden(false)}
              className={cn(
                "fixed top-0 right-0 h-16 z-30 flex items-center justify-between px-6 lg:px-8 xl:px-10 bg-background/95 backdrop-blur-sm border-b border-border/80 will-change-transform",
                headerHidden ? "-translate-y-full pointer-events-none" : "translate-y-0"
              )}
              style={{
                left: "var(--forge-sidebar-width)",
                transition: prefersReduced
                  ? "none"
                  : `left ${MOTION_DURATION.overlay * 1000}ms ${EASE_OUT_STRONG_CSS}, transform ${MOTION_DURATION.ui * 1000}ms ${EASE_OUT_CSS}`,
                viewTransitionName: "forge-topbar",
              }}
            >
              <p className="font-sans text-sm font-semibold text-foreground truncate">
                {currentSection}
              </p>
              <div className="flex items-center gap-1">
                {themeButton()}
                <NotificationBell />
                <div className="ml-2">{accountMenu}</div>
              </div>
              <div aria-hidden="true" className="forge-scroll-progress" />
            </header>
          )}

          {/* Main Content — tracks desktop collapsible sidebar width smoothly */}
          <main
            ref={mainRef}
            id="main-content"
            tabIndex={-1}
            className={cn(
              "min-h-screen min-w-0 focus:outline-none",
              isMobile
                ? cn(
                    isChapterRoute ? "pt-0" : "pt-14",
                    "pb-[calc(7.5rem+env(safe-area-inset-bottom,0px))] px-4"
                  )
                : cn(
                    isChapterRoute ? "pt-0" : "pt-16",
                    "pl-6 pr-20 lg:pl-8 lg:pr-20 2xl:px-12 pb-12"
                  )
            )}
            style={{
              marginLeft: isMobile ? undefined : "var(--forge-sidebar-width)",
              transition:
                isMobile || prefersReduced
                  ? undefined
                  : `margin-left ${MOTION_DURATION.overlay * 1000}ms ${EASE_OUT_STRONG_CSS}`,
              viewTransitionName: "forge-main",
            }}
          >
            {!isChapterRoute && (
              <>
                <div className={cn(isMobile ? "-mx-4" : "-ml-6 -mr-20 lg:-ml-8 lg:-mr-20 2xl:-mx-12")}>
                  <AnnouncementBar />
                </div>
                <div className={isMobile ? "pt-3" : "pt-5 lg:pt-6"} />
              </>
            )}
            <div key={location.pathname} className="animate-route-enter motion-reduce:animate-none">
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
