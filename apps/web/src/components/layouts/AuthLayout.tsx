import { useEffect, useRef } from "react";
import { Link, Outlet, useLocation } from "react-router-dom";
import { Moon, Sun } from "lucide-react";
import { cn } from "@/lib/utils";
import { useTheme } from "@/hooks/useTheme";
import { gsap, MOTION_QUERIES, PUBLIC_EASE, PUBLIC_SOFT_EASE, useGSAP } from "@/lib/gsap";
import { usePointerGlow } from "@/components/forge-motion/KineticControls";

export const AuthLayout = () => {
    const { pathname } = useLocation();
    const { theme, toggleTheme } = useTheme();
    const isOnboarding = pathname === "/onboarding";
    const shellRef = useRef<HTMLDivElement>(null);
    const glowRef = useRef<HTMLDivElement>(null);

    usePointerGlow(shellRef, glowRef);

    useEffect(() => {
        const stored = typeof window !== "undefined" ? localStorage.getItem("dsa-theme") : null;
        const next = stored === "dark" ? "dark" : "light";
        document.documentElement.classList.remove("light", "dark");
        document.documentElement.classList.add(next);
    }, []);

    useGSAP(
        () => {
            const mm = gsap.matchMedia();
            mm.add(
                {
                    canAnimate: "(prefers-reduced-motion: no-preference)",
                    reduceMotion: MOTION_QUERIES.reduceMotion,
                },
                (context) => {
                    if (context.conditions?.reduceMotion) return;

                    const tl = gsap.timeline({ defaults: { ease: PUBLIC_SOFT_EASE } });
                    tl.from("[data-auth-brand]", {
                        y: 8,
                        autoAlpha: 0.85,
                        duration: 0.2,
                        clearProps: "transform,opacity,visibility",
                    }).from(
                        "[data-auth-card]",
                        {
                            y: 12,
                            scale: 0.985,
                            autoAlpha: 0.88,
                            duration: 0.28,
                            ease: PUBLIC_EASE,
                            clearProps: "transform,opacity,visibility",
                        },
                        0.03,
                    );
                },
            );
            return () => mm.revert();
        },
        { scope: shellRef, dependencies: [pathname] },
    );

    return (
        <div
            ref={shellRef}
            className="relative flex min-h-screen flex-col overflow-x-clip bg-background text-foreground"
        >
            {/* Subtle top heat hairline uniting Landing → Auth → Onboarding */}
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
                    className="font-display text-[26px] font-extrabold tracking-tight text-foreground transition-colors hover:text-spectrum-purple focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md"
                >
                    Forge
                </Link>
                <div className="flex items-center gap-2">
                    <button
                        type="button"
                        onClick={toggleTheme}
                        aria-label={theme === "light" ? "Switch to dark mode" : "Switch to light mode"}
                        className="forge-press inline-flex h-11 w-11 items-center justify-center rounded-full border border-border bg-card text-foreground transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                        {theme === "light" ? <Moon className="h-4 w-4" aria-hidden="true" /> : <Sun className="h-4 w-4" aria-hidden="true" />}
                    </button>
                    <Link
                        to="/"
                        className="inline-flex min-h-11 items-center rounded-full px-3 text-sm font-semibold text-foreground underline underline-offset-4 transition-colors hover:text-spectrum-purple focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                        Home
                    </Link>
                </div>
            </header>

            {/* Centered Auth / Onboarding Stage */}
            <main
                id="main-content"
                className="relative z-10 flex flex-1 flex-col items-center justify-center px-4 pb-12 pt-2 sm:px-6"
            >
                <div className={cn("w-full", isOnboarding ? "max-w-2xl" : "max-w-md")}>
                    <div data-auth-brand className="mb-6 text-center">
                        <p className="text-sm font-normal text-muted-foreground">
                            Courses, practice, projects, tests &amp; AI Mentor — in one place.
                        </p>
                    </div>
                    <div data-auth-card style={{ viewTransitionName: "forge-auth-card" }}>
                        <Outlet />
                    </div>
                </div>
            </main>
        </div>
    );
};
