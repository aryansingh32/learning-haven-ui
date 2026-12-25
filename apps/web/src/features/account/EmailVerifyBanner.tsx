import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { MailWarning, Loader2, X } from 'lucide-react';
import { accountApi } from './account.service';

/** Shown across the app while the learner's email isn't confirmed (slice W2-A1). */
export function EmailVerifyBanner() {
  const [hidden, setHidden] = useState(() => {
    try { return sessionStorage.getItem('verify-banner-hidden') === '1'; } catch { return false; }
  });
  const info = useQuery({ queryKey: ['account-info'], queryFn: accountApi.info, retry: false, staleTime: 60_000 });
  const send = useMutation({
    mutationFn: accountApi.sendVerification,
    onSuccess: (r) => toast.success(`Verification email sent to ${r.email}`),
    onError: (e: Error) => toast.error(e.message),
  });
  if (hidden || !info.data || info.data.email_verified) return null;
  return (
    <div role="status" aria-label="Email not verified"
      className="mb-6 flex flex-col gap-3 border-b border-learn/60 pb-4 text-sm sm:flex-row sm:items-center">
      <MailWarning className="hidden h-5 w-5 shrink-0 text-reward-text sm:block" aria-hidden />
      <p className="flex-1 text-foreground leading-5">
        <strong>Confirm your email</strong>{' '}
        {info.data.email ? <span className="break-all">({info.data.email})</span> : null} to pay for plans, earn certificates and publish your portfolio.
      </p>
      <div className="flex items-center gap-3 shrink-0">
        <button type="button" onClick={() => send.mutate()} disabled={send.isPending}
          className="inline-flex min-h-11 items-center gap-2 rounded-full bg-learn px-4 py-2 text-sm font-semibold text-learn-foreground hover:bg-learn/90 disabled:opacity-60">
          {send.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Resend email
        </button>
        <Link to="/settings/account" className="inline-flex min-h-11 items-center text-sm font-semibold text-primary hover:underline">Details</Link>
        <button type="button" aria-label="Hide for now" className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground"
          onClick={() => { setHidden(true); try { sessionStorage.setItem('verify-banner-hidden', '1'); } catch { /* ignore */ } }}>
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
