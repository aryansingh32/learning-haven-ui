import { useEffect, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { BadgeCheck, Loader2, MailCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card';
import { persistSession } from '@/lib/authSession';
import { supabase } from '@/lib/supabase';
import { accountApi } from '@/features/account/account.service';
import { consumePendingRedirect, readPendingRedirect, safeRedirectFrom } from '@/lib/authRedirect';
import { fireForgeConfetti } from '@/components/forge-motion/KineticControls';

/**
 * /verify-email — "check your inbox" after sign-up (with resend), and where the
 * confirmation link lands: Supabase appends the new session in the URL hash.
 */
export default function VerifyEmailPage() {
  const [params] = useSearchParams();
  const location = useLocation();
  const [email, setEmail] = useState(params.get('email') ?? '');
  const [confirmed, setConfirmed] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);
  const from = safeRedirectFrom((location.state as { from?: unknown } | null)?.from) ?? readPendingRedirect();

  useEffect(() => {
    let active = true;
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const query = new URLSearchParams(window.location.search);
    const access = hash.get('access_token');
    const code = query.get('code');
    const errorDesc = hash.get('error_description') || query.get('error_description');

    if (errorDesc) {
      setLinkError(errorDesc);
      window.history.replaceState(null, '', window.location.pathname);
      return;
    }

    if (access) {
      persistSession({ access_token: access, refresh_token: hash.get('refresh_token') ?? '' });
      setConfirmed(true);
      fireForgeConfetti(0.45);
      window.history.replaceState(null, '', window.location.pathname);
      return;
    }

    if (code && supabase) {
      supabase.auth.exchangeCodeForSession(code).then(({ data, error }) => {
        if (!active) return;
        window.history.replaceState(null, '', window.location.pathname);
        if (error || !data.session) {
          setLinkError(error?.message || 'Confirmation link is invalid or expired.');
          return;
        }
        persistSession({
          access_token: data.session.access_token,
          refresh_token: data.session.refresh_token ?? '',
        });
        setConfirmed(true);
        fireForgeConfetti(0.45);
      }).catch((err: unknown) => {
        if (!active) return;
        window.history.replaceState(null, '', window.location.pathname);
        setLinkError(err instanceof Error ? err.message : 'Confirmation link is invalid or expired.');
      });
    }

    return () => { active = false; };
  }, []);

  const resend = useMutation({
    mutationFn: () => accountApi.resendPublic(email.trim()),
    onSuccess: () => toast.success('If that address has an account waiting for confirmation, a new link is on its way.'),
    onError: (e: Error) => toast.error(e.message),
  });

  if (confirmed) {
    return (
      <Card className="card-glass overflow-hidden rounded-[4px_4px_26px_26px] border-border/80 shadow-[var(--shadow-card)] w-full max-w-md mx-auto">
        <div aria-hidden="true" className="h-1.5 w-full bg-success" />
        <CardHeader className="text-center pt-7">
          <BadgeCheck className="mx-auto h-10 w-10 text-success" aria-hidden />
          <h1 className="font-display text-2xl font-bold leading-none tracking-tight">Email confirmed</h1>
          <CardDescription>You're signed in. Everything on Forge is open to you now.</CardDescription>
        </CardHeader>
        <CardContent className="flex justify-center">
          {/* A full load so the app picks up the new session. */}
          <Button onClick={() => window.location.assign(consumePendingRedirect() ?? from ?? '/dashboard')}>Continue</Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="card-glass overflow-hidden rounded-[4px_4px_26px_26px] border-border/80 shadow-[var(--shadow-card)] w-full max-w-md mx-auto">
      <div aria-hidden="true" className="h-1.5 w-full bg-career" />
      <CardHeader className="text-center pt-7">
        <MailCheck className="mx-auto h-10 w-10 text-primary" aria-hidden />
        <h1 className="font-display text-2xl font-bold leading-none tracking-tight">Check your inbox</h1>
        <CardDescription>
          {linkError
            ? `That link didn't work (${linkError}). Ask for a new one below.`
            : 'We sent you a link to confirm your email. Open it on this device to finish signing up.'}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); resend.mutate(); }}>
          <div className="space-y-1.5">
            <Label htmlFor="verify-email">Email</Label>
            <Input id="verify-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" required />
          </div>
          <Button type="submit" className="w-full min-h-12 rounded-full bg-ink text-ink-foreground font-semibold hover:bg-ink/90" disabled={resend.isPending || !email.trim()}>
            {resend.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Send the link again
          </Button>
        </form>
        <p className="mt-4 text-center text-sm text-muted-foreground">
          Can't find it? Check spam or promotions. Already confirmed? <Link to="/signin" state={from ? { from } : undefined} className="inline-flex items-center py-1.5 text-primary hover:underline font-medium">Sign in</Link>
        </p>
      </CardContent>
    </Card>
  );
}
