import { useState, useEffect, useRef } from "react";
import { useNavigate, useLocation, Link, useSearchParams } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardFooter, CardHeader } from "@/components/ui/card";
import { toast } from "sonner";
import { Check, Eye, EyeOff, Loader2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { getAccessToken } from "@/lib/authSession";
import { useSystemStatus } from "@/features/system/SystemStatus";
import { readPendingRedirect, safeRedirectFrom, storePendingRedirect } from "@/lib/authRedirect";
import { PasswordStrengthMeter, recoilShake, useMagnetic } from "@/components/forge-motion/KineticControls";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function SignUp() {
  const { signupsOpen } = useSystemStatus();
  const { register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const [loading, setLoading] = useState(false);
  const [showReferral, setShowReferral] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);
  const submitBtnRef = useMagnetic<HTMLButtonElement>(0.18, 5);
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
    try {
      await register({ email, password, full_name: fullName, referral_code: referralCode || undefined });
      if (from) storePendingRedirect(from);
      try { sessionStorage.removeItem("forge_pending_ref"); } catch { /* ignore */ }
      if (!getAccessToken()) {
        // Email confirmation is on: there's no session until the link is opened.
        toast.success("Account created! Check your inbox to confirm your email.");
        navigate(`/verify-email?email=${encodeURIComponent(email)}`, { state: from ? { from } : undefined });
        return;
      }
      toast.success("Account created!");
      navigate("/onboarding", { state: from ? { from } : undefined });
    } catch (error: any) {
      recoilShake(cardRef.current);
      toast.error(error.message || "Failed to create account");
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    if (!supabase) return;
    if (from) storePendingRedirect(from);
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${window.location.origin}/dashboard`
        }
      });
      if (error) throw error;
    } catch (error: any) {
      toast.error(error.message || "Failed to sign up with Google");
    }
  };

  const handleGithubLogin = async () => {
    if (!supabase) return;
    if (from) storePendingRedirect(from);
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'github',
        options: {
          redirectTo: `${window.location.origin}/dashboard`
        }
      });
      if (error) throw error;
    } catch (error: any) {
      toast.error(error.message || "Failed to sign up with GitHub");
    }
  };

  if (!signupsOpen) {
    return (
      <Card className="card-glass overflow-hidden rounded-[4px_4px_26px_26px] border-border/80 shadow-[var(--shadow-card)] w-full max-w-md mx-auto">
        <div aria-hidden="true" className="h-1.5 w-full bg-practise" />
        <CardHeader className="text-center pt-7">
        <h1 className="font-display text-3xl font-extrabold leading-none tracking-tight text-foreground">Sign-ups are paused</h1>
        <CardDescription>We're not taking new accounts right now. Please check back soon.</CardDescription>
      </CardHeader>
      <CardFooter className="justify-center text-sm">
        Already have an account?&nbsp;<Link to="/signin" state={from ? { from } : undefined} className="inline-flex items-center py-1.5 font-semibold text-primary hover:text-spectrum-purple underline">Sign in</Link>
      </CardFooter>
    </Card>
  );
}

  return (
    <Card ref={cardRef} className="card-glass overflow-hidden rounded-[4px_4px_26px_26px] border-border/80 shadow-[var(--shadow-card)] w-full max-w-md mx-auto">
      <div aria-hidden="true" className="h-1.5 w-full bg-build" />
      <CardHeader className="text-center pt-7">
        <h1 className="font-display text-3xl font-bold leading-none tracking-tight text-foreground">Start your journey</h1>
        <CardDescription>Your name, email and password.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleEmailSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="fullName">Full name</Label>
            <Input
              id="fullName"
              type="text"
              autoComplete="name"
              placeholder="Your full name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="email">Email</Label>
            <div className="relative">
              <Input
                id="email"
                type="email"
                autoComplete="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="pr-10"
                required
              />
              {EMAIL_RE.test(email.trim()) && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-success-text"
                >
                  <Check className="h-4 w-4 animate-forge-pop" strokeWidth={2.5} />
                </span>
              )}
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="password">Password</Label>
            <div className="relative">
              <Input
                id="password"
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                aria-describedby="password-hint"
                className="pr-11"
                required
                minLength={6}
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                aria-pressed={showPassword}
                className="absolute right-0 top-0 h-full w-11 inline-flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors rounded-r-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                {showPassword ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
              </button>
            </div>
            {password ? (
              <PasswordStrengthMeter password={password} id="password-hint" />
            ) : (
              <p id="password-hint" className="text-[13px] text-muted-foreground">At least 6 characters.</p>
            )}
          </div>
          {showReferral ? (
            <div className="space-y-2 animate-fade-slide-up">
              <Label htmlFor="referralCode">Referral code (optional)</Label>
              <Input
                id="referralCode"
                type="text"
                placeholder="e.g. FRIEND123"
                value={referralCode}
                onChange={(e) => setReferralCode(e.target.value)}
              />
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setShowReferral(true)}
              className="inline-flex min-h-11 items-center py-1 text-sm font-semibold text-primary hover:underline text-left"
            >
              Have a referral code?
            </button>
          )}
          <Button ref={submitBtnRef} type="submit" className="forge-press w-full min-h-12 rounded-full bg-ink text-ink-foreground font-semibold hover:bg-ink/90 transition-colors" disabled={loading}>
            {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : "Create account"}
          </Button>

          <div className="relative">
            <div className="absolute inset-0 flex items-center">
              <span className="w-full border-t border-border" />
            </div>
            <div className="relative flex justify-center text-[13px]">
              <span className="bg-card px-2 text-muted-foreground">
                Or continue with
              </span>
            </div>
          </div>

          <Button type="button" variant="outline" className="forge-press w-full min-h-11 rounded-full border-border bg-card hover:bg-secondary font-semibold" onClick={handleGoogleLogin}>
            <svg className="mr-2 h-4 w-4" viewBox="0 0 24 24">
              <path
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                fill="#4285F4"
              />
              <path
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                fill="#34A853"
              />
              <path
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                fill="#FBBC05"
              />
              <path
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                fill="#EA4335"
              />
            </svg>
            Google
          </Button>

          <Button type="button" variant="outline" className="forge-press w-full min-h-11 rounded-full border-border bg-card hover:bg-secondary font-semibold" onClick={handleGithubLogin}>
            <svg className="mr-2 h-4 w-4" fill="currentColor" viewBox="0 0 24 24">
              <path fillRule="evenodd" clipRule="evenodd" d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.531 1.032 1.531 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z" />
            </svg>
            GitHub
          </Button>

          <div className="text-[13px] text-muted-foreground text-center">
            By continuing you agree to our terms and privacy policy.
          </div>
        </form>
      </CardContent>
      <CardFooter className="flex justify-center">
        <p className="text-sm text-muted-foreground">
          Already have an account?{" "}
          <Link to="/signin" state={from ? { from } : undefined} className="inline-flex items-center py-1.5 text-primary hover:text-spectrum-purple hover:underline font-semibold">
            Sign in
          </Link>
        </p>
      </CardFooter>
    </Card>
  );
}
