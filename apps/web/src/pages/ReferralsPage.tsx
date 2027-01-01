import { Copy, Check, Gift, Trophy, Crown, AlertCircle, Medal, Shield } from "lucide-react";
import { useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useApiQuery, useApiMutation } from "@/hooks/useApi";
import { useSiteConfig } from "@/context/SiteConfigContext";
import { usePageCms } from "@/hooks/usePageCms";
import { Skeleton } from "@/components/ui/skeleton";
import { getPublicAppUrl } from "@/lib/publicUrl";
import { MOTION_DURATION, MOTION_EASE, SCALE_IN_PROPS } from "@/lib/motion";
import { EmptyState, PageHeader } from "@/components/shared";
import { AnimatedNumber, useMagnetic } from "@/components/forge-motion/KineticControls";

const ReferralsPage = () => {
  const [copied, setCopied] = useState(false);
  const [upiId, setUpiId] = useState("");
  const copyBtnRef = useMagnetic<HTMLButtonElement>(0.18, 5);
  const reduce = useReducedMotion();
  const siteConfig = useSiteConfig();
  const { content: referralsCms } = usePageCms("referrals", {
    pageTitle: "Referrals and wallet",
    pageDescription: "",
    tiers: [
      { name: "Bronze", min: 0, max: 4, bonus: "Base reward" },
      { name: "Silver", min: 5, max: 14, bonus: "+15% tier bonus" },
      { name: "Gold", min: 15, max: 29, bonus: "+30% tier bonus" },
      { name: "Platinum", min: 30, max: 999, bonus: "+50% partner bonus" },
    ],
  });

  const { data: refInfo, isLoading: refLoading, isError: refError, isFetching: refFetching, refetch: refetchInfo } = useApiQuery<any>(
    ['referral-info'],
    '/referrals/info'
  );

  const { data: leaderboard, isLoading: lbLoading } = useApiQuery<any[]>(
    ['referral-leaderboard'],
    '/referrals/leaderboard'
  );

  const withdrawMutation = useApiMutation<any, { amount: number; upi_id: string }>(
    '/referrals/withdraw',
    'post'
  );

  const publicBase = getPublicAppUrl();
  const referralLink = `${publicBase.url}/signup?ref=${refInfo?.referral_code || ""}`;
  const isPrivatePreviewUrl = publicBase.isLocalOrPrivate && !publicBase.isConfigured;
  const walletBalancePaise = refInfo?.stats?.wallet_balance || 0;
  const totalEarnedRupees = Math.round((refInfo?.stats?.total_earned || 0) / 100);
  const currentBalance = Math.round(walletBalancePaise / 100);
  const rewardAmountInr = Number(
    refInfo?.config?.reward_amount_inr ?? siteConfig.referral_reward_amount ?? 50
  );
  const minWithdrawalInr = Number(
    refInfo?.config?.min_withdrawal_inr ?? siteConfig.referral_min_withdrawal ?? 100
  );

  const apiTiers = refInfo?.tiers?.length ? refInfo.tiers : referralsCms.tiers;
  const currentTier = refInfo?.current_tier || apiTiers[0];

  const handleCopy = () => {
    navigator.clipboard.writeText(referralLink).then(
      () => {
        setCopied(true);
        toast.success("Referral link copied");
        setTimeout(() => setCopied(false), 2000);
      },
      () => toast.error("Could not copy referral link.")
    );
  };

  const handleWithdraw = async () => {
    if (!upiId.includes("@")) {
      toast.error("Enter a valid UPI ID");
      return;
    }
    if (currentBalance < minWithdrawalInr) {
      toast.error(`Minimum withdrawal is ₹${minWithdrawalInr}`);
      return;
    }

    try {
      await withdrawMutation.mutateAsync({ amount: walletBalancePaise, upi_id: upiId });
      toast.success("Withdrawal request submitted");
      refetchInfo();
      setUpiId("");
    } catch (error: any) {
      toast.error(error instanceof Error ? error.message : "Withdrawal failed");
    }
  };

  if (refLoading) {
    return (
      <div className="w-full max-w-[1560px] mx-auto space-y-6" aria-busy="true">
        <h1 className="sr-only">Referrals and wallet</h1>
        <Skeleton className="h-32 w-full rounded-2xl" />
        <Skeleton className="h-16 w-full rounded-lg" />
        <Skeleton className="h-48 w-full rounded-lg" />
      </div>
    );
  }

  if (refError && !refInfo) {
    return (
      <div className="w-full max-w-[1560px] mx-auto py-12">
        <div role="alert" className="border-y border-border py-8 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <AlertCircle className="h-5 w-5 text-error shrink-0" aria-hidden="true" />
            <p className="text-base text-foreground">Could not load your referral details right now.</p>
          </div>
          <button
            type="button"
            onClick={() => refetchInfo()}
            disabled={refFetching}
            className="forge-press inline-flex min-h-11 items-center rounded-full border border-border px-5 text-sm font-semibold text-foreground hover:bg-secondary disabled:opacity-60"
          >
            Try again
          </button>
        </div>
      </div>
    );
  }

  const remainingToWithdraw = Math.max(0, minWithdrawalInr - currentBalance);
  const descriptionCopy =
    referralsCms.pageDescription ||
    `Invite friends and earn ₹${rewardAmountInr} for each friend who upgrades to Pro.`;

  return (
    <div className="w-full max-w-[1560px] mx-auto space-y-6 pb-12 md:pb-10">
      <PageHeader
        tone="career"
        icon={<Gift className="h-5 w-5 text-primary" aria-hidden="true" />}
        title={referralsCms.pageTitle}
        description={descriptionCopy}
      />

      {/* Single filled highlight block */}
      <motion.section
        initial={reduce ? false : { opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: reduce ? 0 : MOTION_DURATION.ui, ease: MOTION_EASE.out }}
        className="rounded-2xl border border-primary/20 bg-gradient-to-br from-card via-card to-primary/[0.05] p-5 sm:p-6 space-y-5"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-[22px] leading-[28px] font-semibold tracking-[-0.015em] text-foreground">
            Your code: <span className="font-mono">{refInfo?.referral_code || '—'}</span>
          </h2>
          {isPrivatePreviewUrl && (
            <span className="rounded-full bg-practise/20 px-3 py-1 text-[13px] font-semibold text-reward-text">
              Local preview URL: set VITE_PUBLIC_APP_URL
            </span>
          )}
        </div>
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="flex-1 min-w-0 rounded-xl border border-input bg-background px-4 py-3 text-sm text-foreground font-mono break-all">
            {referralLink}
          </div>
          <button
            ref={copyBtnRef}
            type="button"
            onClick={handleCopy}
            className={cn(
              "forge-press min-h-11 px-6 rounded-full font-semibold text-sm transition-colors flex items-center justify-center gap-2 shrink-0",
              copied ? "bg-success text-success-foreground" : "bg-ink text-ink-foreground hover:opacity-90"
            )}
          >
            <AnimatePresence mode="wait" initial={false}>
              <motion.span
                key={copied ? "copied" : "copy"}
                initial={reduce ? false : SCALE_IN_PROPS.initial}
                animate={{ opacity: 1, scale: 1 }}
                exit={reduce ? undefined : SCALE_IN_PROPS.exit}
                transition={{ duration: reduce ? 0 : MOTION_DURATION.micro, ease: MOTION_EASE.out }}
                className="inline-flex items-center gap-2"
              >
                {copied ? <><Check className="h-4 w-4" aria-hidden="true" /> Copied</> : <><Copy className="h-4 w-4" aria-hidden="true" /> Copy link</>}
              </motion.span>
            </AnimatePresence>
          </button>
        </div>
        <ol className="grid gap-3 sm:grid-cols-3 border-t border-border/70 pt-4 text-sm text-muted-foreground">
          <li><strong className="text-foreground font-semibold">1. Share link:</strong> send to friends preparing for placements.</li>
          <li><strong className="text-foreground font-semibold">2. Friend upgrades:</strong> they sign up and pick Pro.</li>
          <li><strong className="text-foreground font-semibold">3. Earn ₹{rewardAmountInr}:</strong> withdraw via UPI from ₹{minWithdrawalInr}.</li>
        </ol>
      </motion.section>

      {/* Open hairline stat strip */}
      <dl className="grid grid-cols-2 sm:grid-cols-4 border-y border-border py-4 gap-y-4 sm:divide-x sm:divide-border">
        {[
          { label: "Total referrals", node: <AnimatedNumber value={refInfo?.stats?.total_referrals || 0} /> },
          { label: "Total earned", node: <AnimatedNumber value={totalEarnedRupees} prefix="₹" locale /> },
          { label: "Available", node: <AnimatedNumber value={currentBalance} prefix="₹" locale /> },
          { label: "Current tier", node: currentTier.name },
        ].map((stat, idx) => (
          <div key={stat.label} className={cn(idx > 0 && 'sm:pl-6', idx < 3 && 'sm:pr-6')}>
            <dt className="text-sm text-muted-foreground">{stat.label}</dt>
            <dd className="text-2xl font-bold text-foreground tabular-nums mt-0.5">{stat.node}</dd>
          </div>
        ))}
      </dl>

      {/* Open 4-tier strip (2x2 mobile, 1x4 desktop, zero nested boxes) */}
      <section className="space-y-4">
        <h2 className="font-display text-[22px] leading-[28px] font-semibold tracking-[-0.015em] text-foreground border-b border-border pb-3">
          Tiers
        </h2>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 lg:gap-0 lg:divide-x lg:divide-border">
          {apiTiers.slice(0, 4).map((tier: any, idx: number) => {
            const isActive = currentTier.name === tier.name;
            const TierIcon = tier.name === "Platinum" ? Shield : tier.name === "Gold" ? Crown : tier.name === "Silver" ? Trophy : Medal;
            return (
              <div key={tier.name} className={cn("space-y-1.5", idx > 0 && "lg:pl-6", idx < 3 && "lg:pr-6")}>
                <div className="flex items-center gap-2">
                  <TierIcon className={cn("h-4 w-4", isActive ? "text-primary" : "text-muted-foreground")} aria-hidden="true" />
                  <h3 className="text-base font-semibold text-foreground">{tier.name}</h3>
                  {isActive && (
                    <span className="rounded-full bg-learn px-2.5 py-0.5 text-[13px] font-semibold text-learn-foreground">Current</span>
                  )}
                </div>
                <p className="text-sm text-muted-foreground tabular-nums">
                  {tier.min}–{tier.max >= 999 ? "∞" : tier.max} referrals
                </p>
              </div>
            );
          })}
        </div>
      </section>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-10 items-start">
        {/* Recent referrals (open list, no fixed scroll trap) */}
        <section className="space-y-3">
          <h2 className="font-display text-[22px] leading-[28px] font-semibold tracking-[-0.015em] text-foreground border-b border-border pb-3">
            Recent referrals
          </h2>
          {refInfo?.referrals?.length > 0 ? (
            <ul className="divide-y divide-border">
              {refInfo.referrals.map((u: any) => (
                <li key={u.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="text-base font-semibold text-foreground">{u.name || "New user"}</p>
                    <p className="text-sm text-muted-foreground tabular-nums">{new Date(u.date).toLocaleDateString()}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <span className={cn(
                      "inline-block rounded-full px-2.5 py-0.5 text-[13px] font-semibold",
                      (u.status === 'active' || u.status === 'paid') ? "bg-success/15 text-success-text" : "bg-primary/10 text-primary"
                    )}>
                      {(u.status === 'active' || u.status === 'paid') ? 'Active' : 'Pending'}
                    </span>
                    <p className="text-sm font-semibold text-foreground mt-1 tabular-nums">₹{Math.round((u.earned || 0) / 100)}</p>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState
              icon={<Gift className="h-5 w-5" aria-hidden="true" />}
              title="No referrals yet"
              description="Share your invite link with classmates to start earning rewards."
              actionLabel={copied ? "Copied" : "Copy referral link"}
              onAction={handleCopy}
            />
          )}
        </section>

        {/* Withdrawal + Top referrers */}
        <div className="space-y-10">
          <section className="space-y-4">
            <h2 className="font-display text-[22px] leading-[28px] font-semibold tracking-[-0.015em] text-foreground border-b border-border pb-3">
              UPI withdrawal
            </h2>
            <p className="text-sm text-muted-foreground leading-5">
              Withdrawals are processed within 24–48 hours. Minimum withdrawal is ₹{minWithdrawalInr}.
            </p>
            <div className="space-y-3">
              <label htmlFor="referral-upi" className="sr-only">UPI ID</label>
              <input
                id="referral-upi"
                type="text"
                value={upiId}
                onChange={(e) => setUpiId(e.target.value)}
                placeholder="Enter UPI ID (e.g. name@okaxis)"
                className="w-full min-h-11 px-4 py-2.5 rounded-xl bg-card border border-input text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
              />
              <button
                type="button"
                onClick={handleWithdraw}
                disabled={withdrawMutation.isPending || currentBalance < minWithdrawalInr}
                className="forge-press w-full min-h-11 rounded-full bg-ink text-ink-foreground font-semibold text-sm hover:opacity-90 disabled:bg-secondary disabled:text-muted-foreground transition-colors"
              >
                {withdrawMutation.isPending ? "Processing…" : `Withdraw ₹${currentBalance}`}
              </button>
              {currentBalance < minWithdrawalInr && (
                <p className="text-sm text-muted-foreground tabular-nums">
                  Earn ₹{remainingToWithdraw} more to unlock withdrawals.
                </p>
              )}
            </div>
          </section>

          <section className="space-y-3">
            <h2 className="font-display text-[22px] leading-[28px] font-semibold tracking-[-0.015em] text-foreground border-b border-border pb-3">
              Top referrers
            </h2>
            {lbLoading ? (
              <div className="space-y-2" aria-busy="true"><Skeleton className="h-11 w-full rounded-lg" /><Skeleton className="h-11 w-full rounded-lg" /></div>
            ) : leaderboard && leaderboard.length > 0 ? (
              <ol className="divide-y divide-border">
                {leaderboard.map((u, i) => (
                  <li key={u.rank ?? i} className="flex min-h-11 items-center gap-3 py-2.5">
                    <span className={cn("text-sm font-semibold w-7 tabular-nums", i < 3 ? "text-primary" : "text-muted-foreground")}>
                      #{i + 1}
                    </span>
                    <span className="flex-1 text-base text-foreground">{u.name || "Top referrer"}</span>
                    <span className="text-sm font-semibold text-muted-foreground tabular-nums">{u.referrals} refs</span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-sm text-muted-foreground">No referrals ranked yet.</p>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};

export default ReferralsPage;
