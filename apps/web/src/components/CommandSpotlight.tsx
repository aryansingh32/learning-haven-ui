import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import {
  BookOpen,
  ListChecks,
  Hammer,
  ClipboardList,
  Bot,
  Trophy,
  Medal,
  Award,
  Globe,
  FileText,
  Briefcase,
  Gift,
  CreditCard,
  ShieldCheck,
  Bell,
  Settings,
  GraduationCap,
  UsersRound,
  LayoutDashboard,
  Search,
  X,
  Compass,
  Clock,
  CornerDownLeft,
  Moon,
  Sun,
  PanelLeftClose,
  PanelLeftOpen,
  LogOut,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useQuery } from "@tanstack/react-query";
import { useApiQuery } from "@/hooks/useApi";
import { api } from "@/services/api.svc";
import { fetchPhases } from "@/data/chapters";
import { buildHavenService } from "@/features/build-haven/api/build-haven.service";
import type { Identity } from "@/lib/gamification";
import { useCampusMe } from "@/hooks/useCampus";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/hooks/useTheme";
import { MOTION_EASE } from "@/lib/motion";

const SPOTLIGHT_ENTER_S = 0.16;
const SPOTLIGHT_EXIT_S = 0.13;

export interface SpotlightDest {
  to: string;
  label: string;
  icon: typeof BookOpen;
  section: "Journey" | "Career center" | "Settings";
  subtitle: string;
  keywords?: string;
  matchPrefix?: string;
}

interface SpotlightAction {
  id: string;
  label: string;
  subtitle: string;
  icon: typeof BookOpen;
  run: () => void;
}

const RECENT_KEY = "forge_spotlight_recent";
const MAX_RECENT = 3;

function readRecent(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed.filter((x) => typeof x === "string").slice(0, MAX_RECENT);
  } catch {
    /* ignore */
  }
  return [];
}

function isRouteActive(pathname: string, dest: SpotlightDest): boolean {
  if (dest.to === "/dashboard") return pathname === "/dashboard";
  if (dest.matchPrefix) return pathname.startsWith(dest.matchPrefix);
  return pathname === dest.to || pathname.startsWith(`${dest.to}/`);
}

interface CommandSpotlightProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onNavigate: (to: string) => void;
  sidebarCollapsed: boolean;
  onToggleSidebar: () => void;
}

export function CommandSpotlight({
  open,
  onOpenChange,
  onNavigate,
  sidebarCollapsed,
  onToggleSidebar,
}: CommandSpotlightProps) {
  const { pathname } = useLocation();
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { isStudent } = useCampusMe();
  const prefersReduced = useReducedMotion();

  const { data: identity } = useApiQuery<Identity>(["user-identity"], "/users/me/identity");
  const { data: stats } = useApiQuery<{
    total_solved?: number;
    total_problems?: number;
    streak?: number;
    xp?: number;
    level?: number;
  }>(["user-profile-stats"], "/users/me/stats");

  const [query, setQuery] = useState("");
  const [activeIdx, setActiveIdx] = useState(0);
  const [recent, setRecent] = useState<string[]>(readRecent);
  const inputRef = useRef<HTMLInputElement>(null);
  const lastFocusedRef = useRef<HTMLElement | null>(null);
  const itemRefs = useRef<Array<HTMLLIElement | null>>([]);
  const navViaKeysRef = useRef(false);

  // Track last 3 visited routes for quick jump.
  useEffect(() => {
    if (!pathname || pathname === "/") return;
    setRecent((prev) => {
      const next = [pathname, ...prev.filter((p) => p !== pathname)].slice(0, MAX_RECENT);
      try {
        localStorage.setItem(RECENT_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  }, [pathname]);

  // Close on route change.
  useEffect(() => {
    onOpenChange(false);
    setQuery("");
  }, [pathname, onOpenChange]);

  // Capture trigger and focus search input on open.
  useEffect(() => {
    if (open) {
      lastFocusedRef.current = document.activeElement as HTMLElement | null;
      setQuery("");
      setActiveIdx(0);
      const id = window.setTimeout(() => inputRef.current?.focus(), 25);
      return () => window.clearTimeout(id);
    }
  }, [open]);

  const close = useCallback(
    (restoreFocus = true) => {
      onOpenChange(false);
      if (restoreFocus && lastFocusedRef.current) {
        const el = lastFocusedRef.current;
        window.setTimeout(() => el.focus({ preventScroll: true }), 20);
      }
    },
    [onOpenChange]
  );

  const visit = useCallback(
    (to: string) => {
      onOpenChange(false);
      setQuery("");
      onNavigate(to);
    },
    [onNavigate, onOpenChange]
  );

  const destinations = useMemo<SpotlightDest[]>(() => {
    const solved = stats?.total_solved;
    const totalProblems = stats?.total_problems;
    const practiceSub =
      typeof solved === "number" && typeof totalProblems === "number" && totalProblems > 0
        ? `${solved} of ${totalProblems} solved`
        : "DSA problems & judge";
    const level = identity?.level || stats?.level || (user as any)?.level || 1;
    const xp = identity?.xp ?? stats?.xp ?? (user as any)?.xp ?? 0;
    const streak = stats?.streak ?? 0;

    return [
      { to: "/dashboard", label: "Home", icon: LayoutDashboard, section: "Journey", subtitle: "Daily next step & quests", keywords: "dashboard overview" },
      { to: "/courses", label: "Learn", icon: BookOpen, section: "Journey", subtitle: "Guided paths & chapters", keywords: "courses roadmap video", matchPrefix: "/course" },
      { to: "/courses/all", label: "All Paths & Roadmaps", icon: Compass, section: "Journey", subtitle: "Search, filter & preview every roadmap", keywords: "all courses catalog list grid" },
      { to: "/topics", label: "Practice", icon: ListChecks, section: "Journey", subtitle: practiceSub, keywords: "dsa code leetcode problems" },
      { to: "/test-series", label: "Test Series", icon: ClipboardList, section: "Journey", subtitle: "Timed exam-style mocks", keywords: "quiz exam mock" },
      { to: "/projects", label: "Challenges", icon: Hammer, section: "Journey", subtitle: "Build real projects", keywords: "build portfolio" },
      { to: "/ai-coach", label: "Mentor", icon: Bot, section: "Journey", subtitle: "Ask for step-by-step hints", keywords: "ai coach tutor help" },
      { to: "/profile", label: "Profile", icon: Trophy, section: "Journey", subtitle: `Level ${level} · ${xp.toLocaleString("en-IN")} XP`, keywords: "stats readiness" },
      ...(isStudent
        ? [
            { to: "/college", label: "My College", icon: GraduationCap, section: "Journey" as const, subtitle: "Assigned courses & tests", keywords: "campus drives" },
            { to: "/community", label: "Community", icon: UsersRound, section: "Journey" as const, subtitle: "Doubts, peers & teams", keywords: "forum chat" },
          ]
        : []),
      { to: "/profile?tab=achievements", label: "Achievements & Leaderboard", icon: Medal, section: "Journey", subtitle: streak > 0 ? `${streak}d coding streak · in Profile` : "Weekly missions, badges & rank", keywords: "streaks quests xp leaderboard badges" },
      { to: "/resume", label: "Resume", icon: FileText, section: "Career center", subtitle: "Edit & export your PDF", keywords: "cv ats builder" },
      { to: "/jobs", label: "Jobs", icon: Briefcase, section: "Career center", subtitle: "Roles, internships & drives", keywords: "hiring placements" },
      { to: "/referrals", label: "Referrals", icon: Gift, section: "Career center", subtitle: "Invite friends & earn Pro", keywords: "invite reward" },
      { to: "/certificates", label: "Certificates", icon: Award, section: "Career center", subtitle: "Verified credentials", keywords: "verify pdf" },
      { to: "/subscription", label: "Billing", icon: CreditCard, section: "Career center", subtitle: "Plan, orders & invoices", keywords: "pricing pro upgrade" },
      { to: "/settings", label: "Settings", icon: Settings, section: "Settings", subtitle: "Account, portfolio & notifications", keywords: "preferences config" },
      { to: "/settings/account", label: "Account & security", icon: ShieldCheck, section: "Settings", subtitle: "Email, password & sessions", keywords: "password email security" },
      { to: "/settings/portfolio", label: "Public portfolio", icon: Globe, section: "Settings", subtitle: "Shareable developer link", keywords: "share showcase handle" },
      { to: "/settings/notifications", label: "Notifications", icon: Bell, section: "Settings", subtitle: "Email & reminder preferences", keywords: "alerts digest" },
    ];
  }, [identity, isStudent, stats, user]);

  const byRoute = useMemo(() => new Map(destinations.map((d) => [d.to, d])), [destinations]);

  const actions = useMemo<SpotlightAction[]>(
    () => [
      {
        id: "action-theme",
        label: theme === "light" ? "Switch to dark mode" : "Switch to light mode",
        subtitle: "Change workspace appearance",
        icon: theme === "light" ? Moon : Sun,
        run: () => {
          toggleTheme();
          close(false);
        },
      },
      {
        id: "action-sidebar",
        label: sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar",
        subtitle: sidebarCollapsed ? "Show labels beside icons" : "Switch to compact icon rail",
        icon: sidebarCollapsed ? PanelLeftOpen : PanelLeftClose,
        run: () => {
          onToggleSidebar();
          close(false);
        },
      },
      {
        id: "action-signout",
        label: "Sign out",
        subtitle: "End your current session",
        icon: LogOut,
        run: () => {
          close(false);
          logout();
        },
      },
    ],
    [close, logout, onToggleSidebar, sidebarCollapsed, theme, toggleTheme]
  );

  const q = query.trim().toLowerCase();
  const canSearchContent = open && q.length >= 2;

  // Lazy global entity searches (navigation remains primary at the top of the list).
  const { data: coursesCatalog } = useQuery({
    queryKey: ["spotlight-courses"],
    queryFn: async () => {
      const res = await fetchPhases();
      return Array.isArray(res) ? res : [];
    },
    enabled: canSearchContent,
    staleTime: 60_000,
  });

  const { data: challengesCatalog } = useQuery({
    queryKey: ["spotlight-challenges"],
    queryFn: () => buildHavenService.listChallenges({ status: "live" }),
    enabled: canSearchContent,
    staleTime: 60_000,
  });

  const { data: problemsCatalog } = useQuery({
    queryKey: ["spotlight-problems"],
    queryFn: async () => {
      const res = await api.get<{ problems?: Array<{ id: string; slug: string; title: string; topic?: string; difficulty?: string }> }>("/problems?limit=100");
      return Array.isArray(res?.problems) ? res.problems : [];
    },
    enabled: canSearchContent,
    staleTime: 60_000,
  });

  const { data: testSeriesCatalog } = useQuery({
    queryKey: ["spotlight-test-series"],
    queryFn: async () => {
      const res = await api.get<{ series?: Array<{ id: string; title: string; slug?: string; description?: string }> }>("/test-series/catalog");
      return Array.isArray(res?.series) ? res.series : [];
    },
    enabled: canSearchContent,
    staleTime: 60_000,
  });

  type Entry =
    | { kind: "dest"; dest: SpotlightDest; section: string }
    | { kind: "action"; action: SpotlightAction; section: string };

  const entries = useMemo<Entry[]>(() => {
    const out: Entry[] = [];
    if (q) {
      // 1. Navigation stays first — Find is primarily for jumping across Forge.
      destinations
        .filter(
          (d) =>
            d.label.toLowerCase().includes(q) ||
            d.subtitle.toLowerCase().includes(q) ||
            d.section.toLowerCase().includes(q) ||
            (d.keywords && d.keywords.toLowerCase().includes(q))
        )
        .forEach((dest) => out.push({ kind: "dest", dest, section: "Pages" }));

      // 2. Quick actions
      actions
        .filter((a) => a.label.toLowerCase().includes(q) || a.subtitle.toLowerCase().includes(q))
        .forEach((action) => out.push({ kind: "action", action, section: "Actions" }));

      // 3. Global content search (real live API records) when query >= 2 chars
      if (q.length >= 2) {
        (coursesCatalog || [])
          .filter((c: any) => `${c.title || ""} ${c.description || ""} ${c.slug || ""}`.toLowerCase().includes(q))
          .slice(0, 4)
          .forEach((c: any) =>
            out.push({
              kind: "dest",
              section: "Courses",
              dest: {
                to: `/course/${c.slug || c.id}/chapters`,
                label: c.title,
                icon: BookOpen,
                section: "Journey",
                subtitle: `${c.chapter_count || 0} chapters · ${c.is_premium ? "Pro" : "Free"}`,
              },
            })
          );

        (challengesCatalog?.challenges || [])
          .filter((c: any) => `${c.title || ""} ${c.short_tagline || ""} ${c.description || ""}`.toLowerCase().includes(q))
          .slice(0, 4)
          .forEach((c: any) =>
            out.push({
              kind: "dest",
              section: "Build challenges",
              dest: {
                to: `/projects/${c.slug}`,
                label: c.title,
                icon: Hammer,
                section: "Journey",
                subtitle: `${c.stages_count ? `${c.stages_count} stages · ` : ""}${c.is_free ? "Free" : "Build project"}`,
              },
            })
          );

        (problemsCatalog || [])
          .filter((p) => `${p.title || ""} ${p.topic || ""} ${p.difficulty || ""}`.toLowerCase().includes(q))
          .slice(0, 4)
          .forEach((p) =>
            out.push({
              kind: "dest",
              section: "Practice problems",
              dest: {
                to: `/problems/${p.slug}`,
                label: p.title,
                icon: ListChecks,
                section: "Journey",
                subtitle: [p.difficulty, p.topic].filter(Boolean).join(" · ") || "Coding problem",
              },
            })
          );

        (testSeriesCatalog || [])
          .filter((s) => `${s.title || ""} ${s.description || ""}`.toLowerCase().includes(q))
          .slice(0, 3)
          .forEach((s) =>
            out.push({
              kind: "dest",
              section: "Test series",
              dest: {
                to: "/test-series",
                label: s.title,
                icon: ClipboardList,
                section: "Journey",
                subtitle: s.description || "Timed exam mock series",
              },
            })
          );
      }
      return out;
    }

    recent
      .filter((r) => r !== pathname)
      .map((r) => byRoute.get(r))
      .filter((d): d is SpotlightDest => Boolean(d))
      .forEach((dest) => out.push({ kind: "dest", dest, section: "Recent" }));

    destinations
      .filter((d) => d.section === "Journey")
      .forEach((dest) => out.push({ kind: "dest", dest, section: "Journey" }));
    destinations
      .filter((d) => d.section === "Career center")
      .forEach((dest) => out.push({ kind: "dest", dest, section: "Career center" }));
    destinations
      .filter((d) => d.section === "Settings")
      .forEach((dest) => out.push({ kind: "dest", dest, section: "Settings" }));
    actions.forEach((action) => out.push({ kind: "action", action, section: "Actions" }));
    return out;
  }, [actions, byRoute, challengesCatalog?.challenges, coursesCatalog, destinations, pathname, problemsCatalog, q, recent, testSeriesCatalog]);

  useEffect(() => {
    if (activeIdx >= entries.length) {
      setActiveIdx(Math.max(0, entries.length - 1));
    }
  }, [activeIdx, entries.length]);

  // Keep the keyboard-highlighted row visible inside the scrollable results pane.
  useEffect(() => {
    if (!open || !navViaKeysRef.current) return;
    navViaKeysRef.current = false;
    const el = itemRefs.current[activeIdx];
    el?.scrollIntoView({ block: "nearest" });
  }, [activeIdx, open]);

  // Global keyboard shortcuts: Ctrl/Cmd+K toggles Find; arrows + Enter + Escape work anywhere while open.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.key === "k" || e.key === "K") && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        if (open) close(true);
        else onOpenChange(true);
        return;
      }

      if (!open) return;

      if (e.key === "Escape") {
        e.preventDefault();
        close(true);
        return;
      }

      if (entries.length === 0) return;

      if (e.key === "ArrowDown") {
        e.preventDefault();
        navViaKeysRef.current = true;
        setActiveIdx((i) => (i + 1) % entries.length);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        navViaKeysRef.current = true;
        setActiveIdx((i) => (i - 1 + entries.length) % entries.length);
      } else if (e.key === "Home") {
        e.preventDefault();
        navViaKeysRef.current = true;
        setActiveIdx(0);
      } else if (e.key === "End") {
        e.preventDefault();
        navViaKeysRef.current = true;
        setActiveIdx(entries.length - 1);
      } else if (e.key === "Enter" && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const target = e.target as HTMLElement | null;
        // Let focused buttons execute their own click naturally; handle input / non-button focus.
        if (target && target.tagName === "BUTTON") return;
        e.preventDefault();
        const entry = entries[activeIdx];
        if (!entry) return;
        if (entry.kind === "dest") visit(entry.dest.to);
        else entry.action.run();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [activeIdx, close, entries, onOpenChange, open, visit]);

  const grouped = useMemo(() => {
    const sections: Array<{ title: string; rows: Array<{ entry: Entry; flatIdx: number }> }> = [];
    entries.forEach((entry, flatIdx) => {
      const last = sections[sections.length - 1];
      if (!last || last.title !== entry.section) {
        sections.push({ title: entry.section, rows: [{ entry, flatIdx }] });
      } else {
        last.rows.push({ entry, flatIdx });
      }
    });
    return sections;
  }, [entries]);

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            aria-hidden="true"
            initial={prefersReduced ? false : { opacity: 0 }}
            animate={{
              opacity: 1,
              transition: { duration: prefersReduced ? 0 : SPOTLIGHT_ENTER_S, ease: MOTION_EASE.out },
            }}
            exit={{
              opacity: 0,
              transition: { duration: prefersReduced ? 0 : SPOTLIGHT_EXIT_S, ease: MOTION_EASE.out },
            }}
            onClick={() => close(true)}
            className="fixed inset-0 z-50 bg-foreground/25 backdrop-blur-[3px]"
          />
          <div className="fixed inset-0 z-50 flex items-start justify-center pt-[10vh] px-4 pointer-events-none">
            <motion.section
              role="dialog"
              aria-modal="true"
              aria-label="Find any page"
              initial={
                prefersReduced
                  ? false
                  : { opacity: 0, transform: "translate3d(0, -6px, 0) scale(0.96)" }
              }
              animate={{
                opacity: 1,
                transform: "translate3d(0, 0px, 0) scale(1)",
                transition: { duration: prefersReduced ? 0 : SPOTLIGHT_ENTER_S, ease: MOTION_EASE.out },
              }}
              exit={
                prefersReduced
                  ? { opacity: 0, transition: { duration: 0 } }
                  : {
                      opacity: 0,
                      transform: "translate3d(0, -4px, 0) scale(0.97)",
                      transition: { duration: SPOTLIGHT_EXIT_S, ease: MOTION_EASE.out },
                    }
              }
              className="pointer-events-auto w-full max-w-[580px] overflow-hidden rounded-[20px] border border-border bg-card text-foreground shadow-[0_28px_72px_-20px_rgba(23,26,53,0.36)] will-change-transform"
            >
              <div className="flex items-center gap-3 px-4 py-3 border-b border-border/80">
                <Search className="h-5 w-5 text-muted-foreground shrink-0" aria-hidden="true" />
                <input
                  ref={inputRef}
                  type="text"
                  role="searchbox"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setActiveIdx(0);
                  }}
                  placeholder="Find pages, courses, challenges, problems…"
                  aria-label="Find pages, courses, challenges, or problems"
                  className="min-h-11 flex-1 bg-transparent text-base text-foreground placeholder:text-muted-foreground focus:outline-none"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery("");
                      setActiveIdx(0);
                      inputRef.current?.focus();
                    }}
                    aria-label="Clear search"
                    className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-secondary hover:text-foreground"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => close(true)}
                  aria-label="Close Find"
                  className="inline-flex h-9 items-center justify-center rounded-lg bg-secondary px-2.5 font-mono text-[13px] font-semibold text-muted-foreground hover:text-foreground shrink-0"
                >
                  Esc
                </button>
              </div>

              <div className="max-h-[58vh] overflow-y-auto p-2">
                {grouped.length === 0 ? (
                  <div className="py-12 px-4 text-center space-y-2">
                    <Compass className="h-6 w-6 text-muted-foreground mx-auto" aria-hidden="true" />
                    <p className="text-sm font-semibold text-foreground">
                      No match for “{query}”.
                    </p>
                    <p className="text-[13px] text-muted-foreground">
                      Try a page (practice, resume), a course, a challenge, or a problem.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {grouped.map((section) => (
                      <div key={section.title}>
                        <p className="flex items-center gap-1.5 px-3 py-1 text-[13px] font-semibold text-muted-foreground">
                          {section.title === "Recent" && (
                            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          {section.title}
                        </p>
                        <ul className="space-y-0.5">
                          {section.rows.map(({ entry, flatIdx }) => {
                            const focused = activeIdx === flatIdx;
                            if (entry.kind === "action") {
                              const Icon = entry.action.icon;
                              return (
                                <li
                                  ref={(el) => {
                                    itemRefs.current[flatIdx] = el;
                                  }}
                                  key={`${section.title}-${entry.action.id}`}
                                  data-active={focused ? "true" : "false"}
                                  className={cn("relative rounded-xl", focused && "bg-secondary")}
                                  onMouseMove={() => {
                                    if (activeIdx !== flatIdx) setActiveIdx(flatIdx);
                                  }}
                                >
                                  <button
                                    type="button"
                                    onClick={entry.action.run}
                                    className="relative z-10 flex w-full min-h-12 items-center gap-3 px-3 py-2 text-left rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                  >
                                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-background ring-1 ring-border/70">
                                      <Icon className="h-4 w-4 text-foreground" aria-hidden="true" />
                                    </span>
                                    <span className="min-w-0 flex-1">
                                      <span className="block text-sm font-semibold text-foreground truncate">
                                        {entry.action.label}
                                      </span>
                                      <span className="block text-[13px] text-muted-foreground truncate">
                                        {entry.action.subtitle}
                                      </span>
                                    </span>
                                    {focused && (
                                      <CornerDownLeft className="h-4 w-4 text-muted-foreground shrink-0" aria-hidden="true" />
                                    )}
                                  </button>
                                </li>
                              );
                            }

                            const dest = entry.dest;
                            const Icon = dest.icon;
                            const active = isRouteActive(pathname, dest);
                            return (
                              <li
                                ref={(el) => {
                                  itemRefs.current[flatIdx] = el;
                                }}
                                key={`${section.title}-${dest.to}`}
                                data-active={focused ? "true" : "false"}
                                className={cn("relative rounded-xl", focused && "bg-secondary")}
                                onMouseMove={() => {
                                  if (activeIdx !== flatIdx) setActiveIdx(flatIdx);
                                }}
                              >
                                <button
                                  type="button"
                                  onClick={() => visit(dest.to)}
                                  aria-current={active ? "page" : undefined}
                                  className="relative z-10 flex w-full min-h-12 items-center gap-3 px-3 py-2 text-left rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                >
                                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-background ring-1 ring-border/70">
                                    <Icon className="h-4 w-4 text-foreground" aria-hidden="true" />
                                  </span>
                                  <span className="min-w-0 flex-1">
                                    <span
                                      className={cn(
                                        "block text-sm font-semibold truncate",
                                        active ? "text-primary" : "text-foreground"
                                      )}
                                    >
                                      {dest.label}
                                    </span>
                                    <span className="block text-[13px] text-muted-foreground truncate">
                                      {dest.subtitle}
                                    </span>
                                  </span>
                                  {focused && (
                                    <CornerDownLeft className="h-4 w-4 text-muted-foreground shrink-0" aria-hidden="true" />
                                  )}
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between gap-3 border-t border-border/80 bg-background/60 px-4 py-2.5 text-[13px] text-muted-foreground">
                <span className="flex items-center gap-3 flex-wrap">
                  <span>
                    <kbd className="rounded border border-border bg-card px-1.5 py-0.5 font-mono text-[13px] text-foreground">↑↓</kbd>{" "}
                    move
                  </span>
                  <span>
                    <kbd className="rounded border border-border bg-card px-1.5 py-0.5 font-mono text-[13px] text-foreground">Enter</kbd>{" "}
                    open
                  </span>
                </span>
                <span className="tabular-nums shrink-0">
                  {q ? `${entries.length} result${entries.length === 1 ? "" : "s"}` : "Ctrl+K anytime"}
                </span>
              </div>
            </motion.section>
          </div>
        </>
      )}
    </AnimatePresence>
  );
}
