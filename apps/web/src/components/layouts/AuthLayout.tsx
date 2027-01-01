import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Link, Outlet, useLocation, useOutlet } from "react-router-dom";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
    Award,
    BookOpen,
    Bot,
    Briefcase,
    CheckCircle2,
    ClipboardList,
    FileText,
    Hammer,
    ListChecks,
    Moon,
    Sun,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useTheme } from "@/hooks/useTheme";
import { usePageCms } from "@/hooks/usePageCms";
import { MOTION_DURATION, MOTION_EASE, SCALE_IN_PROPS } from "@/lib/motion";
import { usePointerGlow } from "@/components/forge-motion/KineticControls";

const Antigravity = lazy(() => import("@/components/forge-motion/Antigravity"));

const FORGE_PARTICLE_LIGHT = ["#2A63BC", "#6B3FA0", "#E8954A", "#F2C14E"];
const FORGE_PARTICLE_DARK = ["#6EA8FE", "#9B6BD0", "#E8954A", "#F2C14E"];

const INSIDE_FORGE_ROW_1 = [
    { icon: BookOpen, label: "Learn" },
    { icon: ListChecks, label: "Practice" },
    { icon: Hammer, label: "Build" },
    { icon: ClipboardList, label: "Test Series" },
] as const;

const INSIDE_FORGE_ROW_2 = [
    { icon: Bot, label: "AI Mentor" },
    { icon: Award, label: "Certificates" },
    { icon: FileText, label: "Resume" },
    { icon: Briefcase, label: "Jobs" },
] as const;

const SHELL_CMS_DEFAULTS = { brandName: "Forge" };
const AUTH_CMS_DEFAULTS = {
    showcaseHeadline: "Built for CS students who want to get hired.",
    showcaseQuote:
        "Learn concepts step by step, pass automated tests right in your browser, ship real portfolio projects, and turn your progress into a shareable resume and placement profile.",
    previewBadge: "Chapter 1 free preview",
    highlightRow1: [] as string[],
    highlightRow2: [] as string[],
};

function ForgeLogoMark({ brand = "Forge" }: { brand?: string }) {
    return (
        <span
            aria-hidden="true"
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-ink text-ink-foreground font-display text-[15px] font-extrabold leading-none"
        >
            {(brand || "F").charAt(0).toUpperCase()}
        </span>
    );
}

export const AuthLayout = () => {
    const { pathname } = useLocation();
    const outlet = useOutlet();
    const { theme, toggleTheme } = useTheme();
    const { content: shellCms } = usePageCms("site_shell", SHELL_CMS_DEFAULTS);
    const { content: authCms } = usePageCms("auth", AUTH_CMS_DEFAULTS);
    const brandInitial = (shellCms.brandName || "F").charAt(0).toUpperCase();
    const row1Items = authCms.highlightRow1?.length
        ? authCms.highlightRow1.map((label, i) => ({
            icon: INSIDE_FORGE_ROW_1[i % INSIDE_FORGE_ROW_1.length].icon,
            label,
        }))
        : INSIDE_FORGE_ROW_1;
    const row2Items = authCms.highlightRow2?.length
        ? authCms.highlightRow2.map((label, i) => ({
            icon: INSIDE_FORGE_ROW_2[i % INSIDE_FORGE_ROW_2.length].icon,
            label,
        }))
        : INSIDE_FORGE_ROW_2;
    const shouldReduceMotion = Boolean(useReducedMotion());
    const isOnboarding = pathname === "/onboarding";
    const isSplitAuth = pathname === "/signin" || pathname === "/signup";
    const [isDesktop, setIsDesktop] = useState(() =>
        typeof window !== "undefined" ? window.matchMedia("(min-width: 1024px)").matches : true
    );
    const shellRef = useRef<HTMLDivElement>(null);
    const glowRef = useRef<HTMLDivElement>(null);

    usePointerGlow(shellRef, glowRef);

    useEffect(() => {
        if (typeof window === "undefined") return;
        const mq = window.matchMedia("(min-width: 1024px)");
        const onChange = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
        setIsDesktop(mq.matches);
        mq.addEventListener("change", onChange);
        return () => mq.removeEventListener("change", onChange);
    }, []);

    useEffect(() => {
        const stored = typeof window !== "undefined" ? localStorage.getItem("dsa-theme") : null;
        const next = stored === "dark" ? "dark" : "light";
        document.documentElement.classList.remove("light", "dark");
        document.documentElement.classList.add(next);
    }, []);

    if (isSplitAuth) {
        return (
            <div
                ref={shellRef}
                className="relative min-h-screen w-full overflow-x-clip bg-card text-foreground lg:grid lg:grid-cols-[minmax(0,54%)_minmax(0,46%)]"
            >
                {/* Left Column — Clean White / Obsidian Auth Form Canvas */}
                <div className="relative flex min-h-screen flex-col justify-between bg-card px-5 py-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:px-10 sm:py-6">
                    {/* Subtle frosted top halo + Forge particle ribbon on mobile where the right panel is hidden */}
                    <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-0 top-0 h-56 overflow-hidden lg:hidden"
                    >
                        <div
                            className="absolute inset-0 opacity-80 dark:opacity-35"
                            style={{
                                background:
                                    "radial-gradient(ellipse 80% 70% at 50% -10%, rgba(169, 211, 239, 0.36), rgba(196, 178, 235, 0.16) 52%, transparent 80%)",
                            }}
                        />
                        {!isDesktop && (
                            <Suspense fallback={null}>
                                <Antigravity
                                    colors={theme === "dark" ? FORGE_PARTICLE_DARK : FORGE_PARTICLE_LIGHT}
                                    colorMode="flow"
                                    count={1000}
                                    magnetRadius={18}
                                    ringRadius={16}
                                    particleSize={1}
                                    autoAnimate={true}
                                    clickRipple={true}
                                    lightMode={theme !== "dark"}
                                />
                            </Suspense>
                        )}
                    </div>

                    {/* Top Brand Strip */}
                    <header className="relative z-10 flex items-center justify-between">
                        <Link
                            to="/"
                            className="inline-flex items-center gap-2 font-display text-[21px] font-extrabold tracking-[-0.03em] text-foreground transition-colors duration-150 [transition-timing-function:ease] hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md motion-reduce:transition-none"
                        >
                            <ForgeLogoMark />
                            <span>Forge</span>
                        </Link>
                        <div className="flex items-center gap-1.5">
                            <button
                                type="button"
                                onClick={toggleTheme}
                                aria-label={theme === "light" ? "Switch to dark mode" : "Switch to light mode"}
                                className="forge-press active:scale-[0.97] inline-flex h-10 w-10 items-center justify-center rounded-full border border-border/80 bg-card text-muted-foreground transition-[color,background-color,transform] duration-150 [transition-timing-function:ease] hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
                            >
                                <AnimatePresence mode="wait" initial={false}>
                                    <motion.span
                                        key={theme}
                                        initial={shouldReduceMotion ? false : { opacity: 0, scale: 0.95 }}
                                        animate={{ opacity: 1, scale: 1 }}
                                        exit={shouldReduceMotion ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, scale: 0.95 }}
                                        transition={
                                            shouldReduceMotion
                                                ? { duration: 0 }
                                                : { duration: MOTION_DURATION.micro, ease: MOTION_EASE.out }
                                        }
                                        className="inline-flex items-center justify-center"
                                    >
                                        {theme === "light" ? (
                                            <Moon className="h-4 w-4" aria-hidden="true" />
                                        ) : (
                                            <Sun className="h-4 w-4" aria-hidden="true" />
                                        )}
                                    </motion.span>
                                </AnimatePresence>
                            </button>
                            <Link
                                to="/"
                                className="inline-flex min-h-10 items-center rounded-full px-3 text-[13px] font-semibold text-muted-foreground transition-colors duration-150 [transition-timing-function:ease] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
                            >
                                Home
                            </Link>
                        </div>
                    </header>

                    {/* Centered Auth Form with smooth Sign In <-> Sign Up transition */}
                    <main id="main-content" className="relative z-10 my-auto flex w-full items-center justify-center py-8 sm:py-10">
                        <div style={{ viewTransitionName: "forge-auth-card" }} className="w-full max-w-[380px]">
                            <AnimatePresence mode="wait" initial={false}>
                                <motion.div
                                    key={pathname}
                                    initial={shouldReduceMotion ? false : { opacity: 0, y: 8 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    exit={shouldReduceMotion ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, y: -6, transition: { duration: MOTION_DURATION.micro, ease: MOTION_EASE.out } }}
                                    transition={
                                        shouldReduceMotion
                                            ? { duration: 0 }
                                            : { duration: MOTION_DURATION.ui, ease: MOTION_EASE.out }
                                    }
                                >
                                    {outlet}
                                </motion.div>
                            </AnimatePresence>
                        </div>
                    </main>

                    {/* Mobile-only compact trust/module strip above footer */}
                    <div className="relative z-10 lg:hidden mb-4 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[12px] font-semibold text-muted-foreground">
                        <span className="inline-flex items-center gap-1 text-foreground/80">
                            <CheckCircle2 className="h-3.5 w-3.5 text-success-text" aria-hidden="true" />
                            Chapter 1 free preview
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>Learn, Practice, Build, Jobs</span>
                    </div>

                    {/* Quiet Bottom Micro-Footer (only real live routes) */}
                    <footer className="relative z-10 flex flex-wrap items-center justify-between gap-2 text-[12px] text-muted-foreground">
                        <span>© {new Date().getFullYear()} Forge</span>
                        <div className="flex items-center gap-4">
                            <Link to="/pricing" className="hover:text-foreground transition-colors">
                                Pricing
                            </Link>
                            <Link to="/" className="hover:text-foreground transition-colors">
                                Home
                            </Link>
                        </div>
                    </footer>
                </div>

                {/* Right Column — Soft Frosted Atmospheric Showcase Panel (large screens only) */}
                <aside
                    aria-label="About Forge"
                    className="relative hidden lg:flex min-h-screen flex-col justify-center overflow-hidden border-l border-border/70 px-12 xl:px-16 py-12"
                >
                    {/* Soft pastel wash matching reference (refined obsidian tint in dark mode) */}
                    <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 bg-[#F6F7FB] dark:bg-[#10131A]"
                    />
                    <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 opacity-90 dark:opacity-45"
                        style={{
                            background:
                                "radial-gradient(ellipse 68% 58% at 18% 82%, rgba(169, 211, 239, 0.38), transparent 68%), radial-gradient(ellipse 62% 54% at 82% 72%, rgba(196, 178, 235, 0.34), transparent 70%), radial-gradient(ellipse 56% 48% at 72% 16%, rgba(242, 193, 78, 0.16), transparent 68%)",
                        }}
                    />
                    <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-0">
                        {isDesktop && (
                            <Suspense fallback={null}>
                                <Antigravity
                                    colors={theme === "dark" ? FORGE_PARTICLE_DARK : FORGE_PARTICLE_LIGHT}
                                    colorMode="flow"
                                    count={1000}
                                    magnetRadius={18}
                                    ringRadius={16}
                                    particleSize={1}
                                    autoAnimate={true}
                                    clickRipple={true}
                                    lightMode={theme !== "dark"}
                                />
                            </Suspense>
                        )}
                    </div>
                    <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 z-[1]"
                        style={{
                            background:
                                theme === "dark"
                                    ? "radial-gradient(ellipse 58% 50% at 50% 48%, rgba(16, 19, 26, 0.56), transparent 76%)"
                                    : "radial-gradient(ellipse 58% 50% at 50% 48%, rgba(246, 247, 251, 0.58), transparent 76%)",
                        }}
                    />

                    <motion.div
                        initial={shouldReduceMotion ? false : { opacity: 0, y: 12 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={
                            shouldReduceMotion
                                ? { duration: 0 }
                                : { duration: MOTION_DURATION.marketing, ease: MOTION_EASE.out }
                        }
                        className="relative z-10 mx-auto w-full max-w-[460px] space-y-12"
                    >
                        {/* Headline + Subcopy */}
                        <div className="space-y-4">
                            <h2 className="font-display text-[36px] xl:text-[42px] leading-[1.08] font-bold tracking-[-0.03em] text-foreground">
                                {authCms.showcaseHeadline}
                            </h2>
                            <p className="text-[15px] leading-[1.6] text-muted-foreground max-w-[42ch]">
                                {shellCms.brandName} brings structured courses, an in-app coding judge, multi-stage build challenges, mock tests, and an AI Mentor into one calm workspace.
                            </p>
                        </div>

                        {/* Vertical-accent editorial highlight (honest product statement — no fabricated testimonials) */}
                        <div className="border-l-[2.5px] border-build/75 pl-5 space-y-4">
                            <p className="text-[15px] leading-[1.62] text-foreground/90">
                                {authCms.showcaseQuote}
                            </p>
                            <div className="flex items-center gap-3">
                                <span
                                    aria-hidden="true"
                                    className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-border bg-card font-display text-sm font-extrabold text-foreground shadow-sm"
                                >
                                    {brandInitial}
                                </span>
                                <div className="min-w-0 leading-tight">
                                    <p className="text-[13px] font-semibold text-foreground">{authCms.previewBadge}</p>
                                    <p className="text-[12px] text-muted-foreground mt-0.5">Start free · No card required</p>
                                </div>
                            </div>
                        </div>

                        {/* Monochrome 2-row ecosystem strip (confirmed live modules only) */}
                        <div className="space-y-5 pt-2">
                            <p className="flex items-center justify-center gap-1.5 text-[12px] font-semibold text-muted-foreground">
                                <CheckCircle2 className="h-3.5 w-3.5 text-success-text" aria-hidden="true" />
                                Everything inside {shellCms.brandName}
                            </p>
                            <div className="space-y-3.5 text-[13px] font-semibold text-foreground/65">
                                <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2.5">
                                    {row1Items.map(({ icon: Icon, label }) => (
                                        <span key={label} className="inline-flex items-center gap-1.5">
                                            <Icon className="h-3.5 w-3.5 opacity-75" aria-hidden="true" />
                                            <span>{label}</span>
                                        </span>
                                    ))}
                                </div>
                                <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2.5">
                                    {row2Items.map(({ icon: Icon, label }) => (
                                        <span key={label} className="inline-flex items-center gap-1.5">
                                            <Icon className="h-3.5 w-3.5 opacity-75" aria-hidden="true" />
                                            <span>{label}</span>
                                        </span>
                                    ))}
                                </div>
                            </div>
                        </div>
                    </motion.div>
                </aside>
            </div>
        );
    }

    return (
        <div
            ref={shellRef}
            className="relative flex min-h-screen flex-col overflow-x-clip bg-background text-foreground"
        >
            {/* Subtle top heat hairline uniting Onboarding & recovery flows */}
            <div aria-hidden="true" className="forge-heat-rail-live h-[3px] w-full shrink-0" />

            {/* GPU-composited pointer light field (fine-pointer, reduced-motion safe) */}
            <div
                ref={glowRef}
                aria-hidden="true"
                className="forge-auth-glow pointer-events-none fixed left-0 top-0 z-0 h-[420px] w-[420px] -ml-[210px] -mt-[210px] rounded-full opacity-0"
            />

            {/* Clean top strip matching the landing header */}
            <header className="relative z-10 mx-auto flex w-full max-w-[1184px] items-center justify-between px-6 py-5 sm:px-8">
                <Link
                    to="/"
                    className="inline-flex items-center gap-2 font-display text-[24px] font-extrabold tracking-tight text-foreground transition-colors duration-150 [transition-timing-function:ease] hover:text-spectrum-purple focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md motion-reduce:transition-none"
                >
                    <ForgeLogoMark brand={shellCms.brandName} />
                    <span>{shellCms.brandName}</span>
                </Link>
                <div className="flex items-center gap-2">
                    <button
                        type="button"
                        onClick={toggleTheme}
                        aria-label={theme === "light" ? "Switch to dark mode" : "Switch to light mode"}
                        className="forge-press active:scale-[0.97] inline-flex h-11 w-11 items-center justify-center rounded-full border border-border bg-card text-foreground transition-[color,background-color,transform] duration-150 [transition-timing-function:ease] hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
                    >
                        <AnimatePresence mode="wait" initial={false}>
                            <motion.span
                                key={theme}
                                initial={shouldReduceMotion ? false : { opacity: 0, scale: 0.95 }}
                                animate={{ opacity: 1, scale: 1 }}
                                exit={shouldReduceMotion ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, scale: 0.95 }}
                                transition={
                                    shouldReduceMotion
                                        ? { duration: 0 }
                                        : { duration: MOTION_DURATION.micro, ease: MOTION_EASE.out }
                                }
                                className="inline-flex items-center justify-center"
                            >
                                {theme === "light" ? <Moon className="h-4 w-4" aria-hidden="true" /> : <Sun className="h-4 w-4" aria-hidden="true" />}
                            </motion.span>
                        </AnimatePresence>
                    </button>
                    <Link
                        to="/"
                        className="inline-flex min-h-11 items-center rounded-full px-3 text-sm font-semibold text-foreground underline underline-offset-4 transition-colors duration-150 [transition-timing-function:ease] hover:text-spectrum-purple focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
                    >
                        Home
                    </Link>
                </div>
            </header>

            {/* Centered Onboarding / Password Recovery Stage */}
            <main
                id="main-content"
                className="relative z-10 flex flex-1 flex-col items-center justify-center px-4 pb-12 pt-2 sm:px-6"
            >
                <div className={cn("w-full", isOnboarding ? "max-w-2xl" : "max-w-md")}>
                    <motion.div
                        key={`brand-${pathname}`}
                        initial={shouldReduceMotion ? false : { opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={
                            shouldReduceMotion
                                ? { duration: 0 }
                                : { duration: MOTION_DURATION.ui, ease: MOTION_EASE.out }
                        }
                        className="mb-6 text-center"
                    >
                        <p className="text-sm font-normal text-muted-foreground">
                            Courses, practice, projects, tests &amp; AI Mentor, in one place.
                        </p>
                    </motion.div>
                    <motion.div
                        key={pathname}
                        initial={shouldReduceMotion ? false : { ...SCALE_IN_PROPS.initial, y: 10 }}
                        animate={{ ...SCALE_IN_PROPS.animate, y: 0 }}
                        transition={
                            shouldReduceMotion
                                ? { duration: 0 }
                                : { duration: MOTION_DURATION.overlay, ease: MOTION_EASE.out }
                        }
                        style={{ viewTransitionName: "forge-auth-card" }}
                    >
                        <Outlet />
                    </motion.div>
                </div>
            </main>
        </div>
    );
};
