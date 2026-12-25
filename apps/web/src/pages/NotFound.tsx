import { Link, useLocation } from "react-router-dom";
import { useEffect } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { useAuth } from "@/context/AuthContext";
import { MOTION_DURATION, MOTION_EASE, SCALE_IN_PROPS } from "@/lib/motion";

const NotFound = () => {
  const location = useLocation();
  const { isAuthenticated } = useAuth();
  const reduce = useReducedMotion();
  const homePath = isAuthenticated ? "/dashboard" : "/";

  useEffect(() => {
    console.error("404 Error: User attempted to access non-existent route:", location.pathname);
  }, [location.pathname]);

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <div className="flex flex-1 items-center justify-center px-4 py-16">
        <motion.div
          initial={reduce ? false : SCALE_IN_PROPS.initial}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: reduce ? 0 : MOTION_DURATION.overlay, ease: MOTION_EASE.out }}
          className="w-full max-w-md overflow-hidden rounded-[4px_4px_26px_26px] border border-border/80 bg-card shadow-[var(--shadow-card)] text-center"
        >
          <div aria-hidden="true" className="h-1.5 w-full bg-practise" />
          <div className="px-8 py-12 space-y-4">
            <h1 className="font-display text-6xl font-extrabold tracking-tight text-foreground">404</h1>
            <p className="text-lg text-muted-foreground">We couldn&apos;t find that page.</p>
            <div className="pt-2">
              <Link
                to={homePath}
                className="forge-press inline-flex min-h-12 items-center justify-center rounded-full bg-ink px-7 text-sm font-semibold text-ink-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:-translate-y-0.5 hover:bg-ink/90 motion-reduce:hover:translate-y-0"
              >
                {isAuthenticated ? "Return to Dashboard" : "Return to Home"}
              </Link>
            </div>
          </div>
        </motion.div>
      </div>
    </div>
  );
};

export default NotFound;
