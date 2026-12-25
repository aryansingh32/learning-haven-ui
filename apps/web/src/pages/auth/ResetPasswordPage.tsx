import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Check, CheckCircle2, Eye, EyeOff, Loader2, ShieldAlert } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardFooter, CardHeader } from '@/components/ui/card';
import { FADE_UP_PROPS, MOTION_DURATION, MOTION_EASE, MOTION_SPRING, SCALE_IN_PROPS } from '@/lib/motion';
import { fireForgeConfetti, PasswordStrengthMeter, recoilShake, useMagnetic } from '@/components/forge-motion/KineticControls';

type RecoveryState = 'checking' | 'ready' | 'invalid' | 'updated';

export default function ResetPasswordPage() {
  const navigate = useNavigate();
  const [state, setState] = useState<RecoveryState>('checking');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);
  const submitBtnRef = useMagnetic<HTMLButtonElement>(0.18, 5);
  const shouldReduceMotion = Boolean(useReducedMotion());

  useEffect(() => {
    let active = true;

    async function initRecoverySession() {
      if (!supabase) {
        if (active) {
          setError('Password recovery is not configured in this environment.');
          setState('invalid');
        }
        return;
      }

      try {
        const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
        const queryParams = new URLSearchParams(window.location.search);

        const hashError = hashParams.get('error_description') || queryParams.get('error_description');
        if (hashError) {
          window.history.replaceState(null, '', window.location.pathname);
          if (active) {
            setError(hashError);
            setState('invalid');
          }
          return;
        }

        const accessToken = hashParams.get('access_token');
        const refreshToken = hashParams.get('refresh_token');
        const code = queryParams.get('code');

        if (accessToken && refreshToken) {
          const { error: sessionErr } = await supabase.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken,
          });
          window.history.replaceState(null, '', window.location.pathname);
          if (sessionErr) throw sessionErr;
          if (active) setState('ready');
          return;
        }

        if (code) {
          const { error: exchangeErr } = await supabase.auth.exchangeCodeForSession(code);
          window.history.replaceState(null, '', window.location.pathname);
          if (exchangeErr) throw exchangeErr;
          if (active) setState('ready');
          return;
        }

        const { data } = await supabase.auth.getSession();
        if (data?.session) {
          if (active) setState('ready');
          return;
        }

        if (active) {
          setError('This reset link is missing or has expired. Request a new one to continue.');
          setState('invalid');
        }
      } catch (err: unknown) {
        if (active) {
          setError(err instanceof Error ? err.message : 'This reset link is invalid or has expired.');
          setState('invalid');
        }
      }
    }

    void initRecoverySession();
    return () => { active = false; };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    setError(null);

    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      recoilShake(cardRef.current);
      return;
    }
    if (password !== confirm) {
      setError('Passwords do not match.');
      recoilShake(cardRef.current);
      return;
    }

    setSubmitting(true);
    try {
      const { error: updateErr } = await supabase.auth.updateUser({ password });
      if (updateErr) throw updateErr;
      setState('updated');
      fireForgeConfetti(0.45);
      toast.success('Password updated. You can now sign in.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not update your password. Request a new reset link and try again.');
      recoilShake(cardRef.current);
    } finally {
      setSubmitting(false);
    }
  };

  const cardTransition = shouldReduceMotion
    ? { duration: 0 }
    : { duration: MOTION_DURATION.overlay, ease: MOTION_EASE.out };

  return (
    <AnimatePresence mode="wait" initial={false}>
      {state === 'checking' && (
        <motion.div
          key="checking"
          initial={shouldReduceMotion ? false : SCALE_IN_PROPS.initial}
          animate={SCALE_IN_PROPS.animate}
          exit={shouldReduceMotion ? { opacity: 0, transition: { duration: 0 } } : SCALE_IN_PROPS.exit}
          transition={cardTransition}
        >
          <Card className="card-glass overflow-hidden rounded-[4px_4px_26px_26px] border-border/80 shadow-[var(--shadow-card)] max-w-md mx-auto">
            <div aria-hidden="true" className="h-1.5 w-full bg-learn" />
            <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
              <Loader2 className="h-7 w-7 animate-spin text-primary" aria-hidden="true" />
              <p className="text-sm text-muted-foreground">Verifying your reset link…</p>
            </CardContent>
          </Card>
        </motion.div>
      )}

      {state === 'invalid' && (
        <motion.div
          key="invalid"
          initial={shouldReduceMotion ? false : SCALE_IN_PROPS.initial}
          animate={SCALE_IN_PROPS.animate}
          exit={shouldReduceMotion ? { opacity: 0, transition: { duration: 0 } } : SCALE_IN_PROPS.exit}
          transition={cardTransition}
        >
          <Card className="card-glass overflow-hidden rounded-[4px_4px_26px_26px] border-border/80 shadow-[var(--shadow-card)] max-w-md mx-auto">
            <div aria-hidden="true" className="h-1.5 w-full bg-destructive" />
            <CardHeader className="text-center space-y-2 pt-7">
              <motion.span
                initial={shouldReduceMotion ? false : { opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={shouldReduceMotion ? { duration: 0 } : { duration: MOTION_DURATION.ui, ease: MOTION_EASE.out }}
                className="mx-auto inline-flex"
              >
                <ShieldAlert className="h-10 w-10 text-destructive" aria-hidden="true" />
              </motion.span>
              <h1 className="font-display text-2xl font-bold leading-none tracking-tight">Link expired or invalid</h1>
              <CardDescription>{error || 'Request a fresh password reset link to continue.'}</CardDescription>
            </CardHeader>
            <CardFooter className="flex flex-wrap justify-center gap-2">
              <Button asChild className="forge-press active:scale-[0.97] motion-reduce:transition-none">
                <Link to="/forgot-password">Request a new link</Link>
              </Button>
              <Button asChild variant="outline" className="forge-press active:scale-[0.97] motion-reduce:transition-none">
                <Link to="/signin">Back to sign in</Link>
              </Button>
            </CardFooter>
          </Card>
        </motion.div>
      )}

      {state === 'updated' && (
        <motion.div
          key="updated"
          initial={shouldReduceMotion ? false : SCALE_IN_PROPS.initial}
          animate={SCALE_IN_PROPS.animate}
          exit={shouldReduceMotion ? { opacity: 0, transition: { duration: 0 } } : SCALE_IN_PROPS.exit}
          transition={cardTransition}
        >
          <Card className="card-glass overflow-hidden rounded-[4px_4px_26px_26px] border-border/80 shadow-[var(--shadow-card)] max-w-md mx-auto">
            <div aria-hidden="true" className="h-1.5 w-full bg-success" />
            <CardHeader className="text-center space-y-2 pt-7">
              <motion.span
                initial={shouldReduceMotion ? false : { opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={shouldReduceMotion ? { duration: 0 } : MOTION_SPRING.gentle}
                className="mx-auto inline-flex"
              >
                <CheckCircle2 className="h-10 w-10 text-success" aria-hidden="true" />
              </motion.span>
              <h1 className="font-display text-2xl font-bold leading-none tracking-tight">Password updated</h1>
              <CardDescription>Your new password is saved. Sign in to pick up where you left off.</CardDescription>
            </CardHeader>
            <CardFooter className="flex justify-center">
              <Button className="forge-press active:scale-[0.97] motion-reduce:transition-none" onClick={() => navigate('/signin', { replace: true })}>Go to sign in</Button>
            </CardFooter>
          </Card>
        </motion.div>
      )}

      {state === 'ready' && (
        <motion.div
          key="ready"
          initial={shouldReduceMotion ? false : SCALE_IN_PROPS.initial}
          animate={SCALE_IN_PROPS.animate}
          exit={shouldReduceMotion ? { opacity: 0, transition: { duration: 0 } } : SCALE_IN_PROPS.exit}
          transition={cardTransition}
        >
          <Card ref={cardRef} className="card-glass overflow-hidden rounded-[4px_4px_26px_26px] border-border/80 shadow-[var(--shadow-card)] max-w-md mx-auto">
            <div aria-hidden="true" className="h-1.5 w-full bg-test" />
            <CardHeader className="text-center pt-7">
              <h1 className="font-display text-2xl font-bold leading-none tracking-tight">Choose a new password</h1>
              <CardDescription>Make it at least 6 characters long.</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="new-password">New password</Label>
                  <div className="relative">
                    <Input
                      id="new-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        if (error) setError(null);
                      }}
                      className="pr-11"
                      minLength={6}
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide new password' : 'Show new password'}
                      aria-pressed={showPassword}
                      className="forge-press active:scale-[0.97] motion-reduce:transition-none absolute right-0 top-0 h-full w-11 inline-flex items-center justify-center text-muted-foreground hover:text-foreground transition-[color,transform] duration-150 [transition-timing-function:ease] rounded-r-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      <AnimatePresence mode="wait" initial={false}>
                        <motion.span
                          key={showPassword ? 'hide' : 'show'}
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
                  <PasswordStrengthMeter password={password} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="confirm-password">Confirm password</Label>
                  <div className="relative">
                    <Input
                      id="confirm-password"
                      type={showConfirm ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={confirm}
                      onChange={(e) => {
                        setConfirm(e.target.value);
                        if (error) setError(null);
                      }}
                      className="pr-11"
                      minLength={6}
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirm((prev) => !prev)}
                      aria-label={showConfirm ? 'Hide confirmed password' : 'Show confirmed password'}
                      aria-pressed={showConfirm}
                      className="forge-press active:scale-[0.97] motion-reduce:transition-none absolute right-0 top-0 h-full w-11 inline-flex items-center justify-center text-muted-foreground hover:text-foreground transition-[color,transform] duration-150 [transition-timing-function:ease] rounded-r-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      <AnimatePresence mode="wait" initial={false}>
                        <motion.span
                          key={showConfirm ? 'hide' : 'show'}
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
                          {showConfirm ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
                        </motion.span>
                      </AnimatePresence>
                    </button>
                  </div>
                  <AnimatePresence initial={false}>
                    {confirm && (
                      <motion.p
                        key={confirm === password ? 'match' : 'mismatch'}
                        initial={shouldReduceMotion ? false : { opacity: 0, y: 4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={shouldReduceMotion ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, y: -4 }}
                        transition={
                          shouldReduceMotion
                            ? { duration: 0 }
                            : { duration: MOTION_DURATION.micro, ease: MOTION_EASE.out }
                        }
                        className={confirm === password ? 'flex items-center gap-1 text-[13px] font-semibold text-success-text' : 'text-[13px] font-semibold text-error'}
                      >
                        {confirm === password ? <><Check className="h-3.5 w-3.5" aria-hidden="true" /> Passwords match</> : 'Passwords do not match yet'}
                      </motion.p>
                    )}
                  </AnimatePresence>
                </div>
                <AnimatePresence initial={false}>
                  {error && (
                    <motion.p
                      key="error"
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
                      {error}
                    </motion.p>
                  )}
                </AnimatePresence>
                <Button ref={submitBtnRef} type="submit" className="forge-press active:scale-[0.97] disabled:active:scale-100 w-full min-h-12 rounded-full bg-ink text-ink-foreground font-semibold hover:bg-ink/90 motion-reduce:transition-none" disabled={submitting}>
                  {submitting ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Updating…</> : 'Update password'}
                </Button>
              </form>
            </CardContent>
          </Card>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
