import { useEffect, useRef } from "react";
import { Link, Outlet, useLocation } from "react-router-dom";
import { cn } from "@/lib/utils";
import { ForgeMark } from "@/components/PublicHeader";
import { gsap, MOTION_QUERIES, PUBLIC_EASE, PUBLIC_SOFT_EASE, useGSAP } from "@/lib/gsap";

export const AuthLayout = () => {
    const { pathname } = useLocation();
    const isOnboarding = pathname === "/onboarding";
    const shellRef = useRef<HTMLDivElement>(null);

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
                        y: 12,
                        autoAlpha: 0,
                        duration: 0.42,
                        clearProps: "transform,opacity,visibility",
                    }).from(
                        "[data-auth-card]",
                        {
                            y: 18,
                            scale: 0.985,
                            autoAlpha: 0,
                            duration: 0.52,
                            ease: PUBLIC_EASE,
                            clearProps: "transform,opacity,visibility",
                        },
                        0.08,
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
            className="bg-foundry-hero relative flex min-h-screen items-center justify-center overflow-x-clip bg-background p-4 sm:p-6"
        >
            <div aria-hidden="true" className="bg-foundry-grid pointer-events-none fixed inset-0" />

            <main
                id="main-content"
                className={cn("relative z-10 w-full", isOnboarding ? "max-w-2xl" : "max-w-md")}
            >
                <div data-auth-brand className="mb-6 text-center sm:mb-8">
                    <Link
                        to="/"
                        className="inline-flex items-center gap-2.5 rounded-lg px-2 py-1 font-display text-3xl font-bold tracking-tight text-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                        <ForgeMark className="h-8 w-8" />
                        <span>FORGE</span>
                    </Link>
                    <p className="mt-1.5 text-sm tracking-wide text-muted-foreground">
                        Build, Learn, and Master Software Engineering
                    </p>
                </div>
                <div data-auth-card>
                    <Outlet />
                </div>
            </main>
        </div>
    );
};
