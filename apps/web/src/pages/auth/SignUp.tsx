import { useState, useEffect, useRef } from "react";
import { useNavigate, useLocation, Link, useSearchParams } from "react-router-dom";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useAuth } from "../../context/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { Check, ChevronRight, Eye, EyeOff, Loader2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { getAccessToken } from "@/lib/authSession";
import { useSystemStatus } from "@/features/system/SystemStatus";
import { usePageCms } from "@/hooks/usePageCms";
import { readPendingRedirect, safeRedirectFrom, storePendingRedirect } from "@/lib/authRedirect";
import { FADE_UP_PROPS, MOTION_DURATION, MOTION_EASE, SCALE_IN_PROPS } from "@/lib/motion";
import { PasswordStrengthMeter, recoilShake } from "@/components/forge-motion/KineticControls";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const GoogleIcon = () => (
  <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4" />
    <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
    <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05" />
    <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
  </svg>
);

const GithubIcon = () => (
  <svg className="h-4 w-4 shrink-0" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
    <path fillRule="evenodd" clipRule="evenodd" d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.531 1.032 1.531 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z" />
  </svg>
);

export default function SignUp() {
  const { signupsOpen } = useSystemStatus();
  const { content: authCms } = usePageCms("auth", {
    signUpTitle: "Create your account",
    signUpSubtitle: "Start free with Chapter 1 preview",
  });
  const { register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const [loading, setLoading] = useState(false);
  const [showReferral, setShowReferral] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [capsLockOn, setCapsLockOn] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const formWrapRef = useRef<HTMLDivElement>(null);
  const shouldReduceMotion = Boolean(useReducedMotion());
  const planParam = searchParams.get("plan");
  const cycleParam = searchParams.get("cycle");
  const planRedirect = planParam
    ? `/pricing?plan=${encodeURIComponent(planParam)}${cycleParam === "monthly" || cycleParam === "annual" ? `&cycle=${cycleParam}` : ""}`
    : null;
  const from = safeRedirectFrom((location.state as { from?: unknown } | null)?.from) ?? planRedirect ?? readPendingRedirect();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [referralCode, setReferralCode] = useState("");

  useEffect(() => {
    const ref = searchParams.get("ref");
    if (ref) {
      setReferralCode(ref);
      setShowReferral(true);
      try { sessionStorage.setItem("forge_pending_ref", ref); } catch { /* ignore */ }
    } else {
      try {
        const storedRef = sessionStorage.getItem("forge_pending_ref");
        if (storedRef) setReferralCode(storedRef);
      } catch { /* ignore */ }
    }
    if (planRedirect) {
      storePendingRedirect(planRedirect);
    }
  }, [searchParams, planRedirect]);

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setFormError(null);
    try {
      await register({ email, password, full_name: fullName, referral_code: referralCode || undefined });
      if (from) storePendingRedirect(from);
      try { sessionStorage.removeItem("forge_pending_ref"); } catch { /* ignore */ }
      if (!getAccessToken()) {
        toast.success("Account created! Check your inbox to confirm your email.");
        navigate(`/verify-email?email=${encodeURIComponent(email)}`, { state: from ? { from } : undefined });
        return;
      }
      toast.success("Account created!");
      navigate("/onboarding", { state: from ? { from } : undefined });
    } catch (error: any) {
      const msg = error.message || "Failed to create account";
      setFormError(msg);
      recoilShake(formWrapRef.current);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    if (!supabase) return;
    if (from) storePendingRedirect(from);
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: `${window.location.origin}/dashboard` },
      });
      if (error) throw error;
    } catch (error: any) {
      recoilShake(formWrapRef.current);
      toast.error(error.message || "Failed to sign up with Google");
    }
  };

  const handleGithubLogin = async () => {
    if (!supabase) return;
    if (from) storePendingRedirect(from);
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "github",
        options: { redirectTo: `${window.location.origin}/dashboard` },
      });
      if (error) throw error;
    } catch (error: any) {
      recoilShake(formWrapRef.current);
      toast.error(error.message || "Failed to sign up with GitHub");
    }
  };

  if (!signupsOpen) {
    return (
      <motion.div
        initial={shouldReduceMotion ? false : SCALE_IN_PROPS.initial}
        animate={SCALE_IN_PROPS.animate}
        transition={
          shouldReduceMotion
            ? { duration: 0 }
            : { duration: MOTION_DURATION.overlay, ease: MOTION_EASE.out }
        }
        className="w-full space-y-4 text-center"
      >
        <h1 className="font-display text-[28px] font-bold tracking-[-0.025em] text-foreground">
          Sign-ups are paused
        </h1>
        <p className="text-[14px] text-muted-foreground">
          We&apos;re not taking new accounts right now. Please check back soon.
        </p>
        <p className="text-[13px] text-muted-foreground pt-2">
          Already have an account?{" "}
          <Link to="/signin" state={from ? { from } : undefined} className="font-semibold text-foreground underline underline-offset-4 hover:text-primary">
            Sign in
          </Link>
        </p>
      </motion.div>
    );
  }

  return (
    <div ref={formWrapRef} className="w-full space-y-5">
      <div className="text-center space-y-1.5">
        <h1 className="font-display text-[28px] sm:text-[30px] leading-[1.12] font-bold tracking-[-0.025em] text-foreground">
          {authCms.signUpTitle}
        </h1>
        <p className="text-[14px] text-muted-foreground">
          {authCms.signUpSubtitle}
        </p>
      </div>

      {/* Stacked OAuth buttons first (matches reference layout) */}
      <div className="space-y-2.5">
        <Button
          type="button"
          variant="outline"
          onClick={handleGoogleLogin}
          className="forge-press active:scale-[0.97] w-full min-h-11 rounded-lg border-border/90 bg-card hover:bg-secondary/70 font-semibold text-foreground gap-2.5 shadow-[0_1px_2px_rgba(16,18,38,0.04)] motion-reduce:transition-none"
        >
          <GoogleIcon />
          Continue with Google
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={handleGithubLogin}
          className="forge-press active:scale-[0.97] w-full min-h-11 rounded-lg border-border/90 bg-card hover:bg-secondary/70 font-semibold text-foreground gap-2.5 shadow-[0_1px_2px_rgba(16,18,38,0.04)] motion-reduce:transition-none"
        >
          <GithubIcon />
          Continue with GitHub
        </Button>
      </div>

      <p className="text-center text-[12px] font-medium text-muted-foreground">
        Or continue with email
      </p>

      <form onSubmit={handleEmailSubmit} className="space-y-3.5">
        <div className="space-y-1.5">
          <Label htmlFor="fullName" className="text-[13px] font-semibold text-foreground">
            Full name
          </Label>
          <div className="relative">
            <Input
              id="fullName"
              type="text"
              enterKeyHint="next"
              autoComplete="name"
              placeholder="Your full name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="min-h-11 rounded-lg border-border/90 bg-card pr-10 transition-[border-color,box-shadow] duration-150 [transition-timing-function:ease] motion-reduce:transition-none"
              required
            />
            <AnimatePresence initial={false}>
              {fullName.trim().length >= 2 && (
                <motion.span
                  key="name-valid"
                  aria-hidden="true"
                  initial={shouldReduceMotion ? false : { opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={shouldReduceMotion ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, scale: 0.95 }}
                  transition={{ duration: MOTION_DURATION.micro, ease: MOTION_EASE.out }}
                  className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-success-text"
                >
                  <Check className="h-4 w-4" strokeWidth={2.5} />
                </motion.span>
              )}
            </AnimatePresence>
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="email" className="text-[13px] font-semibold text-foreground">
            Email
          </Label>
          <div className="relative">
            <Input
              id="email"
              type="email"
              inputMode="email"
              autoCapitalize="none"
              spellCheck={false}
              enterKeyHint="next"
              autoComplete="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (formError) setFormError(null);
              }}
              className="min-h-11 rounded-lg border-border/90 bg-card pr-10 transition-[border-color,box-shadow] duration-150 [transition-timing-function:ease] motion-reduce:transition-none"
              required
            />
            <AnimatePresence initial={false}>
              {EMAIL_RE.test(email.trim()) && (
                <motion.span
                  key="email-valid"
                  aria-hidden="true"
                  initial={shouldReduceMotion ? false : { opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={shouldReduceMotion ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, scale: 0.95 }}
                  transition={
                    shouldReduceMotion
                      ? { duration: 0 }
                      : { duration: MOTION_DURATION.micro, ease: MOTION_EASE.out }
                  }
                  className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-success-text"
                >
                  <Check className="h-4 w-4" strokeWidth={2.5} />
                </motion.span>
              )}
            </AnimatePresence>
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="password" className="text-[13px] font-semibold text-foreground">
            Password
          </Label>
          <div className="relative">
            <Input
              id="password"
              type={showPassword ? "text" : "password"}
              enterKeyHint="go"
              autoComplete="new-password"
              value={password}
              onKeyDown={(e) => setCapsLockOn(e.getModifierState?.("CapsLock") ?? false)}
              onKeyUp={(e) => setCapsLockOn(e.getModifierState?.("CapsLock") ?? false)}
              onBlur={() => setCapsLockOn(false)}
              onChange={(e) => {
                setPassword(e.target.value);
                if (formError) setFormError(null);
              }}
              aria-describedby="password-hint"
              className="min-h-11 rounded-lg border-border/90 bg-card pr-11 transition-[border-color,box-shadow] duration-150 [transition-timing-function:ease] motion-reduce:transition-none"
              required
              minLength={6}
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              aria-pressed={showPassword}
              className="forge-press active:scale-[0.97] motion-reduce:transition-none absolute right-0 top-0 h-full w-11 inline-flex items-center justify-center text-muted-foreground hover:text-foreground transition-[color,transform] duration-150 [transition-timing-function:ease] rounded-r-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <AnimatePresence mode="wait" initial={false}>
                <motion.span
                  key={showPassword ? "hide" : "show"}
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
                  {showPassword ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
                </motion.span>
              </AnimatePresence>
            </button>
          </div>
          <AnimatePresence initial={false}>
            {capsLockOn && (
              <motion.p
                key="caps-warning"
                role="status"
                initial={shouldReduceMotion ? false : { opacity: 0, y: 3 }}
                animate={{ opacity: 1, y: 0 }}
                exit={shouldReduceMotion ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, y: -3 }}
                transition={{ duration: MOTION_DURATION.micro, ease: MOTION_EASE.out }}
                className="text-[12px] font-semibold text-reward-text"
              >
                Caps Lock is on.
              </motion.p>
            )}
          </AnimatePresence>
          <AnimatePresence mode="wait" initial={false}>
            {password ? (
              <motion.div
                key="meter"
                initial={shouldReduceMotion ? false : { opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={shouldReduceMotion ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, y: -4 }}
                transition={
                  shouldReduceMotion
                    ? { duration: 0 }
                    : { duration: MOTION_DURATION.micro, ease: MOTION_EASE.out }
                }
              >
                <PasswordStrengthMeter password={password} id="password-hint" />
              </motion.div>
            ) : (
              <motion.p
                key="hint"
                id="password-hint"
                initial={shouldReduceMotion ? false : { opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={shouldReduceMotion ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0 }}
                transition={
                  shouldReduceMotion
                    ? { duration: 0 }
                    : { duration: MOTION_DURATION.micro, ease: MOTION_EASE.out }
                }
                className="text-[12px] text-muted-foreground"
              >
                At least 6 characters.
              </motion.p>
            )}
          </AnimatePresence>
        </div>

        <AnimatePresence mode="wait" initial={false}>
          {showReferral ? (
            <motion.div
              key="referral-input"
              className="space-y-1.5"
              initial={shouldReduceMotion ? false : FADE_UP_PROPS.initial}
              animate={FADE_UP_PROPS.animate}
              exit={shouldReduceMotion ? { opacity: 0, transition: { duration: 0 } } : FADE_UP_PROPS.exit}
              transition={
                shouldReduceMotion
                  ? { duration: 0 }
                  : { duration: MOTION_DURATION.ui, ease: MOTION_EASE.out }
              }
            >
              <Label htmlFor="referralCode" className="text-[13px] font-semibold text-foreground">
                Referral code (optional)
              </Label>
              <Input
                id="referralCode"
                type="text"
                placeholder="e.g. FRIEND123"
                value={referralCode}
                onChange={(e) => setReferralCode(e.target.value)}
                className="min-h-11 rounded-lg border-border/90 bg-card"
              />
            </motion.div>
          ) : (
            <motion.button
              key="referral-toggle"
              type="button"
              onClick={() => setShowReferral(true)}
              initial={shouldReduceMotion ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={shouldReduceMotion ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0 }}
              transition={
                shouldReduceMotion
                  ? { duration: 0 }
                  : { duration: MOTION_DURATION.micro, ease: MOTION_EASE.out }
              }
              className="forge-press active:scale-[0.97] inline-flex min-h-9 items-center text-[13px] font-semibold text-primary transition-colors duration-150 hover:underline text-left motion-reduce:transition-none"
            >
              Have a referral code?
            </motion.button>
          )}
        </AnimatePresence>

        <AnimatePresence initial={false}>
          {formError && (
            <motion.p
              key="form-error"
              role="alert"
              initial={shouldReduceMotion ? false : FADE_UP_PROPS.initial}
              animate={FADE_UP_PROPS.animate}
              exit={shouldReduceMotion ? { opacity: 0, transition: { duration: 0 } } : FADE_UP_PROPS.exit}
              transition={
                shouldReduceMotion
                  ? { duration: 0 }
                  : { duration: MOTION_DURATION.ui, ease: MOTION_EASE.out }
              }
              className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-[13px] font-semibold text-destructive"
            >
              {formError}
            </motion.p>
          )}
        </AnimatePresence>

        <Button
          type="submit"
          disabled={loading}
          className="group forge-press active:scale-[0.97] disabled:active:scale-100 w-full min-h-11 rounded-lg bg-ink text-ink-foreground font-semibold hover:bg-ink/90 transition-colors duration-150 [transition-timing-function:ease] gap-1.5 motion-reduce:transition-none"
        >
          {loading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" />
              <span>Creating account…</span>
            </>
          ) : (
            <>
              <span>Create account</span>
              <ChevronRight className="h-4 w-4 transition-transform duration-150 ease-out [@media(hover:hover)_and_(pointer:fine)]:group-hover:translate-x-0.5 motion-reduce:transition-none" aria-hidden="true" />
            </>
          )}
        </Button>
      </form>

      <p className="text-center text-[13px] text-muted-foreground">
        Already have an account?{" "}
        <Link
          to="/signin"
          state={from ? { from } : undefined}
          className="font-semibold text-foreground underline-offset-4 transition-colors duration-150 hover:text-primary hover:underline motion-reduce:transition-none"
        >
          Sign in
        </Link>
      </p>
    </div>
  );
}
