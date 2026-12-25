import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ArrowLeft, Loader2, MailCheck } from 'lucide-react';
import { api } from '@/services/api.svc';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardFooter, CardHeader } from '@/components/ui/card';
import { FADE_UP_PROPS, MOTION_DURATION, MOTION_EASE, MOTION_SPRING, SCALE_IN_PROPS } from '@/lib/motion';
import { recoilShake, useMagnetic } from '@/components/forge-motion/KineticControls';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const submitBtnRef = useMagnetic<HTMLButtonElement>(0.18, 5);
  const shouldReduceMotion = Boolean(useReducedMotion());

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = email.trim();
    if (!trimmed) return;
    setSubmitting(true);
    setError(null);
    try {
      await api.post('/auth/forgot-password', { email: trimmed });
      setSubmitted(true);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '';
      if (/404|not found|cannot post/i.test(msg)) {
        setError('Password reset via email is not available right now. Please try again later or contact support.');
      } else {
        setError(msg || 'Could not request a password reset. Check your connection and try again.');
      }
      recoilShake(cardRef.current);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AnimatePresence mode="wait" initial={false}>
      {submitted ? (
        <motion.div
          key="submitted"
          initial={shouldReduceMotion ? false : SCALE_IN_PROPS.initial}
          animate={SCALE_IN_PROPS.animate}
          exit={shouldReduceMotion ? { opacity: 0, transition: { duration: 0 } } : SCALE_IN_PROPS.exit}
          transition={
            shouldReduceMotion
              ? { duration: 0 }
              : { duration: MOTION_DURATION.overlay, ease: MOTION_EASE.out }
          }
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
                <MailCheck className="h-10 w-10 text-primary" aria-hidden="true" />
              </motion.span>
              <h1 className="font-display text-2xl font-bold leading-none tracking-tight">Check your email</h1>
              <CardDescription>
                If an account exists for <span className="font-medium text-foreground">{email.trim()}</span>, we&apos;ve sent a link to reset your password. Check your spam or promotions folder if you don&apos;t see it shortly.
              </CardDescription>
            </CardHeader>
            <CardFooter className="flex justify-center">
              <Button asChild variant="outline" className="forge-press active:scale-[0.97] motion-reduce:transition-none">
                <Link to="/signin">
                  <ArrowLeft className="mr-2 h-4 w-4" />
                  Back to sign in
                </Link>
              </Button>
            </CardFooter>
          </Card>
        </motion.div>
      ) : (
        <motion.div
          key="form"
          initial={shouldReduceMotion ? false : SCALE_IN_PROPS.initial}
          animate={SCALE_IN_PROPS.animate}
          exit={shouldReduceMotion ? { opacity: 0, transition: { duration: 0 } } : SCALE_IN_PROPS.exit}
          transition={
            shouldReduceMotion
              ? { duration: 0 }
              : { duration: MOTION_DURATION.overlay, ease: MOTION_EASE.out }
          }
        >
          <Card ref={cardRef} className="card-glass overflow-hidden rounded-[4px_4px_26px_26px] border-border/80 shadow-[var(--shadow-card)] max-w-md mx-auto">
            <div aria-hidden="true" className="h-1.5 w-full bg-learn" />
            <CardHeader className="text-center pt-7">
              <h1 className="font-display text-2xl font-bold leading-none tracking-tight">Reset your password</h1>
              <CardDescription>
                Enter the email tied to your account and we&apos;ll send you a reset link if it exists.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="forgot-email">Email</Label>
                  <Input
                    id="forgot-email"
                    type="email"
                    autoComplete="email"
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (error) setError(null);
                    }}
                    required
                  />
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
                <Button ref={submitBtnRef} type="submit" className="forge-press active:scale-[0.97] disabled:active:scale-100 w-full min-h-12 rounded-full bg-ink text-ink-foreground font-semibold hover:bg-ink/90 motion-reduce:transition-none" disabled={submitting || !email.trim()}>
                  {submitting ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Sending…</> : 'Send reset link'}
                </Button>
              </form>
            </CardContent>
            <CardFooter className="flex justify-center">
              <Link to="/signin" className="inline-flex items-center gap-1.5 py-1.5 text-sm text-primary transition-colors duration-150 [transition-timing-function:ease] hover:underline font-medium motion-reduce:transition-none">
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                Back to sign in
              </Link>
            </CardFooter>
          </Card>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
