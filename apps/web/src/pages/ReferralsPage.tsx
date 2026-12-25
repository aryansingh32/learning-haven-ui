import { Copy, Check, Gift, Trophy, ArrowUpRight, Users, Wallet, Crown, Info, AlertCircle, Medal } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { motion } from "framer-motion";
import { useAnimatedCounter } from "@/hooks/useAnimatedCounter";
import { useApiQuery, useApiMutation } from "@/hooks/useApi";
import { Skeleton } from "@/components/ui/skeleton";

// Tiers will be fetched from API

const ReferralsPage = () => {
  const [copied, setCopied] = useState(false);
  const [upiId, setUpiId] = useState("");

  // 1. Fetch Referral Info
  const { data: refInfo, isLoading: refLoading, isError: refError, isFetching: refFetching, refetch: refetchInfo } = useApiQuery<any>(
    ['referral-info'],
    '/referrals/info'
  );

  // 2. Fetch Leaderboard
  const { data: leaderboard, isLoading: lbLoading } = useApiQuery<any[]>(
    ['referral-leaderboard'],
    '/referrals/leaderboard'
  );

  // 3. Withdrawal Mutation
  const withdrawMutation = useApiMutation<any, { amount: number; upi_id: string }>(
    '/referrals/withdraw',
    'post'
  );

  const referralLink = `${window.location.origin}/signup?ref=${refInfo?.referral_code || ""}`;
  // Backend stores money in paise; convert to rupees for display.
  const walletBalancePaise = refInfo?.stats?.wallet_balance || 0;
  const totalEarnedRupees = Math.round((refInfo?.stats?.total_earned || 0) / 100);
  const currentBalance = Math.round(walletBalancePaise / 100);
  const totalEarned = useAnimatedCounter(0, totalEarnedRupees, 800);

  const apiTiers = refInfo?.tiers?.length ? refInfo.tiers : [
    { name: "Bronze", min: 0, max: 4 },
    { name: "Silver", min: 5, max: 14 },
    { name: "Gold", min: 15, max: 29 }
  ];
  const currentTier = refInfo?.current_tier || apiTiers[0];

  const handleCopy = () => {
    navigator.clipboard.writeText(referralLink).then(
      () => {
        setCopied(true);
        toast.success("Referral link copied!");
        setTimeout(() => setCopied(false), 2000);
      },
      () => toast.error("Couldn't copy referral link.")
    );
  };

  const handleWithdraw = async () => {
    if (!upiId.includes("@")) {
      toast.error("Please enter a valid UPI ID");
      return;
    }
    if (currentBalance < 100) {
      toast.error("Minimum withdrawal is ₹100");
      return;
    }

    try {
      await withdrawMutation.mutateAsync({
        amount: walletBalancePaise,
        upi_id: upiId
      });
      toast.success("Withdrawal request submitted successfully!");
      refetchInfo();
      setUpiId("");
    } catch (error: any) {
      toast.error(error instanceof Error ? error.message : "Withdrawal failed");
    }
  };

  if (refLoading) {
    return (
      <div className="w-full max-w-5xl mx-auto space-y-5" aria-busy="true">
        <h1 className="sr-only">Referrals &amp; Wallet</h1>
        <Skeleton className="h-48 w-full rounded-2xl" />
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {[1, 2, 3, 4].map(i => <Skeleton key={i} className="h-24 w-full rounded-2xl" />)}
        </div>
        <Skeleton className="h-64 w-full rounded-2xl" />
      </div>
    );
  }

  if (refError && !refInfo) {
    return (
      <div className="max-w-5xl mx-auto py-12">
        <div role="alert" className="rounded-2xl border border-destructive/30 bg-destructive/5 p-8 text-center space-y-3">
          <AlertCircle className="h-6 w-6 text-destructive mx-auto" />
          <p className="text-sm font-medium text-foreground">Couldn&apos;t load your referral details right now.</p>
          <button
            type="button"
            onClick={() => refetchInfo()}
            disabled={refFetching}
            className="px-4 py-2 rounded-xl border border-border bg-background text-sm font-medium hover:bg-secondary disabled:opacity-50"
          >
            Try again
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-5xl mx-auto space-y-5 pb-6">
      <div>
        <h1 className="font-display text-2xl md:text-3xl font-bold text-foreground">Referrals & Wallet</h1>
        <p className="text-sm text-muted-foreground mt-1">Invite friends and earn real rewards</p>
      </div>

      {/* Hero Referral Card */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className="relative overflow-hidden rounded-2xl gradient-golden text-reward-foreground p-5 sm:p-6 md:p-8 shadow-sm shine-sweep"
      >
        <div className="relative z-10">
          <div className="flex items-center gap-2 mb-2">
            <Gift className="h-5 w-5 text-white shrink-0" aria-hidden="true" />
            <h2 className="font-display font-bold text-base sm:text-lg text-white break-words">Your Referral Code: <span className="font-mono">{refInfo?.referral_code}</span></h2>
          </div>
          <p className="text-sm text-white/90 mb-5">Share this link and earn ₹100 for each friend who goes Pro.</p>
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="flex-1 min-w-0 bg-white/15 rounded-xl px-4 py-3 text-sm text-white font-mono truncate border border-white/25">
              {referralLink}
            </div>
            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              onClick={handleCopy}
              className={cn(
                "px-5 py-3 rounded-xl font-semibold text-sm transition-colors flex items-center justify-center gap-2 shrink-0",
                copied ? "bg-white text-orange-600" : "bg-white/95 text-orange-600 hover:bg-white"
              )}
            >
              {copied ? <><Check className="h-4 w-4" aria-hidden="true" /> Copied</> : <><Copy className="h-4 w-4" aria-hidden="true" /> Copy link</>}
            </motion.button>
          </div>
        </div>
      </motion.div>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { icon: Users, label: "Total Referrals", value: refInfo?.stats?.total_referrals || 0, color: "text-primary" },
          { icon: Wallet, label: "Total Earned", value: `₹${totalEarned}`, color: "text-primary" },
          { icon: ArrowUpRight, label: "Available", value: `₹${currentBalance}`, color: "text-success" },
          { icon: Trophy, label: "Tier", value: currentTier.name, color: "text-primary" },
        ].map((stat, i) => (
          <motion.div
            key={stat.label}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.06 }}
            className="card-glass rounded-2xl p-5 card-hover"
          >
            <stat.icon className={cn("h-5 w-5 mb-2", stat.color)} />
            <p className="font-display text-2xl font-bold text-foreground tabular-nums">{stat.value}</p>
            <p className="text-[11px] text-muted-foreground mt-0.5">{stat.label}</p>
          </motion.div>
        ))}
      </div>

      {/* Tiers */}
      <div className="card-glass rounded-2xl p-5">
        <div className="flex items-center gap-2 mb-4">
          <Crown className="h-4 w-4 text-primary" />
          <p className="text-sm font-semibold text-foreground">Tier Status</p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {apiTiers.map((tier: any) => {
            const isActive = currentTier.name === tier.name;
            const TierIcon = tier.name === "Gold" ? Crown : tier.name === "Silver" ? Trophy : Medal;
            return (
              <div
                key={tier.name}
                className={cn(
                  "rounded-xl border-2 p-4 text-center transition-colors",
                  isActive
                    ? "border-primary bg-primary/5"
                    : "border-border bg-secondary/20 opacity-75"
                )}
              >
                <div className={cn(
                  "mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-xl",
                  isActive ? "bg-primary/15 text-primary" : "bg-secondary text-muted-foreground"
                )}>
                  <TierIcon className="h-5 w-5" aria-hidden="true" />
                </div>
                <p className="font-display font-bold text-foreground">{tier.name}</p>
                <p className="text-xs text-muted-foreground mt-0.5 tabular-nums">{tier.min}–{tier.max === 999 ? "∞" : tier.max} referrals</p>
                {isActive && <span className="inline-block mt-2 text-[11px] gradient-golden text-reward-foreground px-2.5 py-0.5 rounded-full font-semibold shadow-sm">Current</span>}
              </div>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Referred Users */}
        <div className="card-glass rounded-2xl p-5">
          <p className="text-sm font-semibold text-foreground mb-3">Recent Referrals</p>
          <div className="space-y-1.5 h-[300px] overflow-y-auto pr-1">
            {refInfo?.referrals?.length > 0 ? (
              refInfo.referrals.map((u: any, i: number) => (
                <motion.div
                  key={u.id}
                  initial={{ opacity: 0, x: -8 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: i * 0.05 }}
                  className="flex items-center justify-between p-3 rounded-xl bg-secondary/30 hover:bg-secondary/50 transition-all border border-border/20"
                >
                  <div className="flex items-center gap-3">
                    <div className="h-8 w-8 rounded-lg gradient-golden flex items-center justify-center text-xs font-bold text-reward-foreground">
                      {u.name?.charAt(0) || "U"}
                    </div>
                    <div>
                      <p className="text-sm font-medium text-foreground">{u.name || "New User"}</p>
                      <p className="text-[11px] text-muted-foreground">{new Date(u.date).toLocaleDateString()}</p>
                    </div>
                  </div>
                  <div className="text-right">
                    <span className={cn(
                      "text-[11px] px-2 py-0.5 rounded-lg font-semibold",
                      (u.status === 'active' || u.status === 'paid') ? "bg-success/15 text-success border border-success/20" : "bg-primary/15 text-primary border border-primary/20"
                    )}>
                      {(u.status === 'active' || u.status === 'paid') ? 'Active' : 'Pending'}
                    </span>
                    <p className="text-xs font-semibold text-foreground mt-1 tabular-nums">₹{Math.round((u.earned || 0) / 100)}</p>
                  </div>
                </motion.div>
              ))
            ) : (
              <div className="flex flex-col items-center justify-center h-full text-muted-foreground text-sm text-center gap-2">
                <Users className="h-8 w-8 text-muted-foreground/60" aria-hidden="true" />
                <p>No referrals yet. Share your link to start earning.</p>
              </div>
            )}
          </div>
        </div>

        {/* Withdrawal + Leaderboard */}
        <div className="space-y-4">
          <div className="card-layer-2 rounded-2xl p-5 border border-primary/10">
            <div className="flex items-center justify-between mb-3">
              <p className="text-sm font-semibold text-foreground flex items-center gap-2"><Wallet className="h-4 w-4 text-primary" aria-hidden="true" /> UPI Withdrawal</p>
              <div className="group relative">
                <Info className="h-3.5 w-3.5 text-muted-foreground cursor-help" aria-label="Withdrawal terms" />
                <div className="absolute bottom-full right-0 mb-2 w-48 p-2 bg-popover text-xs text-popover-foreground rounded-lg shadow-xl border border-border opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-20">
                  Withdrawals processed within 24–48 hours. Min ₹100.
                </div>
              </div>
            </div>
            <input
              type="text"
              aria-label="UPI ID"
              value={upiId}
              onChange={(e) => setUpiId(e.target.value)}
              placeholder="Enter UPI ID (e.g. name@okaxis)"
              className="w-full px-4 py-3 rounded-xl bg-secondary/30 border border-border/50 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 mb-3 transition-all"
            />
            <motion.button
              type="button"
              whileTap={{ scale: 0.98 }}
              onClick={handleWithdraw}
              disabled={withdrawMutation.isPending || currentBalance < 100}
              className="w-full py-3 rounded-xl gradient-golden text-reward-foreground font-semibold text-sm transition-opacity hover:opacity-95 shadow-sm disabled:grayscale disabled:opacity-50"
            >
              {withdrawMutation.isPending ? "Processing..." : `Withdraw ₹${currentBalance}`}
            </motion.button>
          </div>

          <div className="card-glass rounded-2xl p-5">
            <p className="text-sm font-semibold text-foreground mb-3 flex items-center gap-2"><Trophy className="h-4 w-4 text-reward" aria-hidden="true" /> Top Referrers</p>
            <div className="space-y-1.5">
              {lbLoading ? (
                [1, 2, 3].map(i => <Skeleton key={i} className="h-12 w-full rounded-xl" />)
              ) : (
                leaderboard?.map((u, i) => (
                  <div
                    key={u.rank ?? i}
                    className="flex items-center gap-3 p-3 rounded-xl transition-colors bg-secondary/30 hover:bg-secondary/50"
                  >
                    <span className={cn("font-display font-bold text-sm w-7 text-center tabular-nums", i < 3 ? "text-primary" : "text-muted-foreground")}>
                      #{i + 1}
                    </span>
                    <span className="flex-1 text-sm font-medium text-foreground truncate">
                      {u.name || "Top Referrer"}
                    </span>
                    <span className="text-xs font-semibold text-muted-foreground tabular-nums">{u.referrals} refs</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ReferralsPage;
