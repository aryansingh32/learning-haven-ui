import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Loader2, X, ChevronDown, Shield, Ticket, Sparkles, BookOpen, AlertTriangle } from "lucide-react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "@/services/api.svc";
import { useApiQuery } from "@/hooks/useApi";
import { useAuth } from "@/context/AuthContext";
import { usePageCms } from "@/hooks/usePageCms";
import { useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useEntitlements } from "@/services/entitlement.service";
import { orderOf, PaymentPendingError, payOrder } from "@/features/checkout/razorpay";
import { PublicHeader } from "@/components/PublicHeader";
import { Skeleton } from "@/components/ui/skeleton";
import { MOTION_DURATION, MOTION_EASE, SCALE_IN_PROPS } from "@/lib/motion";
import { gsap, MOTION_QUERIES, PUBLIC_SOFT_EASE, useGSAP } from "@/lib/gsap";

const faqs = [
  { q: "Is there a free trial?", a: "We offer a 7-day money-back guarantee on all our paid plans. If you are not satisfied, you can cancel and request a refund." },
  { q: "Can I buy a single course instead of a plan?", a: "Yes. Any course with a listed price can be bought on its own from its course page, giving you lifetime access to that course. A plan is the better value if you want the whole catalogue." },
  { q: "Can I switch plans?", a: "Yes! You can upgrade or downgrade your plan at any time. Your billing will be prorated automatically." },
  { q: "What payment methods are supported?", a: "We accept all major credit cards, UPI, and Netbanking via our secure Razorpay integration." },
  { q: "Do you store my card details?", a: "No, we don't store your card details. All payments are securely processed by Razorpay." },
];

/** Turn a feature_key limit map into readable lines, used when a plan has no
 *  admin-authored marketing copy to show instead. */
function derivedFeatureLines(features: Record<string, unknown> | undefined): string[] {
  return Object.entries(features || {}).map(([key, value]) => {
    const label = key.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
    if (value === -1) return `${label}: Unlimited`;
    if (value === 0) return `${label}: Not included`;
    return `${label}: ${value}`;
  });
}

function formatPrice(paise: number): string {
  return Math.round(paise / 100).toLocaleString("en-IN");
}

export default function Pricing() {
  const { isAuthenticated, user } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const qc = useQueryClient();
  const selectedPlanParam = searchParams.get("plan");
  const cycleParam = searchParams.get("cycle");
  const [loadingPlan, setLoadingPlan] = useState<string | null>(null);
  const [verifyingPlan, setVerifyingPlan] = useState<string | null>(null);
  const [pendingOrder, setPendingOrder] = useState<{ orderId: string; message: string } | null>(null);
  const [isAnnual, setIsAnnual] = useState(() => cycleParam !== "monthly");

  useEffect(() => {
    if (cycleParam === "monthly") setIsAnnual(false);
    else if (cycleParam === "annual") setIsAnnual(true);
  }, [cycleParam]);
  const [openFaq, setOpenFaq] = useState<number | null>(null);
  const [couponCode, setCouponCode] = useState("");
  const [couponApplied, setCouponApplied] = useState<any>(null);
  const [couponLoading, setCouponLoading] = useState(false);
  const { isPaid, entitlements } = useEntitlements();
  const { content: pricingCms } = usePageCms("pricing_and_billing", {
    heroTitle: "Simple pricing. Serious results.",
    heroSubtitle:
      "Master DSA, build real systems, and get interview-ready. Subscribe for the whole catalogue, or buy a single course outright.",
    singleCourseHeading: "Only need one course?",
    guarantees: [
      "7-day money-back guarantee",
      "Cancel anytime",
      "Secure payments via Razorpay",
    ],
    faqs,
  });
  const reduce = useReducedMotion();
  const pageRef = useRef<HTMLDivElement>(null);

  // Notice no slow GSAP entrance hides on Pricing — instant legibility and crisp interaction.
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
          gsap.from("[data-pricing-hero]", {
            y: 8,
            autoAlpha: 0.94,
            duration: 0.18,
            stagger: 0.03,
            ease: PUBLIC_SOFT_EASE,
            clearProps: "transform,opacity,visibility",
          });
        },
      );
      return () => mm.revert();
    },
    { scope: pageRef },
  );

  const { data: plansData, isLoading: plansLoading, isError: plansError, refetch: refetchPlans } = useApiQuery<any[]>(
    ["pricing-plans-live"],
    "/plans",
    { retry: 1 }
  );

  const { data: currentSub } = useApiQuery<any>(
    ["current-subscription-v2"],
    "/v2/payments/subscription",
    { enabled: isAuthenticated }
  );

  const activePlans = Array.isArray(plansData) ? plansData : ((plansData as any)?.data || []);

  // Show the real best annual saving across plans rather than a fixed claim.
  const maxAnnualSaving = useMemo(() => {
    let best = 0;
    for (const plan of activePlans) {
      const monthly = plan.price_monthly;
      const annual = plan.price_annual;
      if (!monthly || !annual || monthly <= 0) continue;
      const saving = Math.round((1 - annual / (monthly * 12)) * 100);
      if (saving > best) best = saving;
    }
    return best;
  }, [activePlans]);

  const resolvePlanBilling = (plan: any) => {
    const monthlyPrice = Number(plan.price_monthly ?? 0);
    const annualPrice = Number(plan.price_annual ?? 0);
    const oneTimePrice = Number(plan.price_one_time ?? 0);
    const lifetimePrice = Number(plan.price_lifetime ?? 0);
    const isRecurring = monthlyPrice > 0 || annualPrice > 0;
    const isOneTime = !isRecurring && oneTimePrice > 0;
    const isLifetime = !isRecurring && !isOneTime && lifetimePrice > 0;
    const isTrulyFree = !isRecurring && !isOneTime && !isLifetime;

    let billingCycle: "monthly" | "annual" | "one_time" | "lifetime" = isAnnual ? "annual" : "monthly";
    let priceValue = isAnnual ? annualPrice : monthlyPrice;
    let suffix = isAnnual ? "/yr" : "/mo";
    let cycleAvailable = true;

    if (isOneTime) {
      billingCycle = "one_time";
      priceValue = oneTimePrice;
      suffix = " one-time";
    } else if (isLifetime) {
      billingCycle = "lifetime";
      priceValue = lifetimePrice;
      suffix = " lifetime";
    } else if (isRecurring) {
      cycleAvailable = isAnnual ? annualPrice > 0 : monthlyPrice > 0;
    }

    return { monthlyPrice, annualPrice, oneTimePrice, lifetimePrice, isRecurring, isOneTime, isLifetime, isTrulyFree, billingCycle, priceValue, suffix, cycleAvailable };
  };

  const handleApplyCoupon = async () => {
    const code = couponCode.trim().toUpperCase();
    if (!code) return;
    if (!isAuthenticated) {
      toast.info("Sign in first so we can verify your coupon eligibility.");
      navigate(`/signin?redirect=${encodeURIComponent("/pricing")}`);
      return;
    }
    const isEligible = (p: any) => {
      const b = resolvePlanBilling(p);
      return !b.isTrulyFree && b.cycleAvailable;
    };
    const targetPlan =
      activePlans.find((p: any) => p.id === selectedPlanParam && isEligible(p)) ||
      activePlans.find((p: any) => (p.is_highlighted || p.slug === "pro") && isEligible(p)) ||
      activePlans.find((p: any) => isEligible(p));
    if (!targetPlan) {
      toast.error("No eligible paid plan is available on this billing cycle.");
      return;
    }
    const targetBilling = resolvePlanBilling(targetPlan);
    setCouponLoading(true);
    try {
      const res: any = await api.post("/v2/payments/validate-coupon", {
        code,
        plan_slug: targetPlan.slug,
        billing_cycle: targetBilling.billingCycle,
      });
      const result = res?.data ?? res;
      // The API answers 200 with { valid: false, reason } for a coupon it won't accept.
      if (!result?.valid) {
        setCouponApplied(null);
        toast.error(result?.reason || "That coupon can't be used.");
        return;
      }
      setCouponApplied(result);
      toast.success("Coupon applied successfully!");
    } catch (err: unknown) {
      setCouponApplied(null);
      toast.error(err instanceof Error ? err.message : "Invalid coupon code");
    } finally {
      setCouponLoading(false);
    }
  };

  const removeCoupon = () => {
    setCouponApplied(null);
    setCouponCode("");
  };

  const handleCheckout = async (plan: any) => {
    const planId = plan.id;
    const billing = resolvePlanBilling(plan);
    const cycle = billing.billingCycle;
    if (!isAuthenticated) {
      navigate(`/signup?plan=${encodeURIComponent(planId)}&cycle=${cycle}`);
      return;
    }
    if (billing.isTrulyFree) {
      navigate("/dashboard");
      return;
    }
    if (pendingOrder) return;

    if (!billing.cycleAvailable) {
      toast.error(`This plan isn't available on ${isAnnual ? "annual" : "monthly"} billing.`);
      return;
    }

    setLoadingPlan(planId);
    setVerifyingPlan(null);
    try {
      const order = orderOf(
        await api.post("/v2/payments/create-order", {
          plan_id: planId,
          billing_cycle: cycle,
          ...(couponApplied?.coupon?.code ? { coupon_code: couponApplied.coupon.code } : {}),
        })
      );
      const outcome = await payOrder(order, {
        title: `${plan.name} Plan (${cycle.replace("_", " ")})`,
        name: (user as any)?.full_name || (user as any)?.user_metadata?.full_name || "",
        email: user?.email || "",
        onFailedAttempt: (m) => toast.error(m),
        onVerifying: () => setVerifyingPlan(planId),
      });
      if (outcome === "cancelled") return;
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["entitlements"] }),
        qc.invalidateQueries({ queryKey: ["current-subscription-v2"] }),
        qc.invalidateQueries({ queryKey: ["user-orders-v2"] }),
      ]);
      toast.success("Payment successful! Welcome aboard.");
      navigate("/dashboard?upgraded=true");
    } catch (err: unknown) {
      if (err instanceof PaymentPendingError) {
        setPendingOrder({ orderId: err.orderId, message: err.message });
      } else {
        toast.error(err instanceof Error ? err.message : "Failed to start checkout.");
      }
    } finally {
      setLoadingPlan(null);
      setVerifyingPlan(null);
    }
  };

  return (
    <div ref={pageRef} className="min-h-screen bg-background font-sans text-foreground">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:rounded-lg focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-primary-foreground"
      >
        Skip to main content
      </a>
      <PublicHeader />
      <main id="main-content" tabIndex={-1} className="bg-foundry-hero relative overflow-hidden px-4 py-12 focus:outline-none sm:py-16">
      {/* Subtle blueprint grid */}
      <div aria-hidden="true" className="bg-foundry-grid pointer-events-none absolute inset-0" />

      {/* Header */}
      <div className="relative z-10 mx-auto mb-12 max-w-3xl text-center sm:mb-16">
        <h1
          data-pricing-hero
          className="mb-5 font-display text-4xl font-extrabold tracking-tight sm:text-5xl md:text-6xl"
        >
          {pricingCms.heroTitle}
        </h1>
        <p
          data-pricing-hero
          className="mx-auto max-w-2xl text-base text-muted-foreground sm:text-xl"
        >
          {pricingCms.heroSubtitle}
        </p>
      </div>

      {isPaid && (
        <div className="relative z-10 mx-auto mb-10 max-w-2xl text-center">
          <span className="inline-flex items-center gap-2 rounded-full border border-success/25 bg-success/10 px-5 py-2.5 text-sm font-semibold text-success-text">
            <Shield className="h-4 w-4" />
            Active plan: {entitlements.plan_name}
          </span>
        </div>
      )}

      {/* Billing toggle */}
      <div className="relative z-10 mb-10 flex flex-wrap items-center justify-center gap-3 sm:mb-14 sm:gap-4">
        <span className={cn("text-sm font-semibold transition-colors", !isAnnual ? "text-foreground" : "text-muted-foreground")}>
          Monthly
        </span>
        <button
          onClick={() => setIsAnnual(!isAnnual)}
          role="switch"
          aria-checked={isAnnual}
          aria-label="Toggle annual billing"
          className={cn(
            "relative flex h-8 w-16 items-center rounded-full p-1 transition-colors duration-150",
            isAnnual ? "bg-primary" : "bg-secondary"
          )}
        >
          <motion.div
            className="h-6 w-6 rounded-full bg-white shadow-md"
            initial={false}
            animate={{ transform: isAnnual ? "translateX(32px)" : "translateX(0px)" }}
            transition={{ duration: reduce ? 0 : MOTION_DURATION.ui, ease: MOTION_EASE.inOut }}
          />
        </button>
        <div className="flex items-center gap-2">
          <span className={cn("text-sm font-semibold transition-colors", isAnnual ? "text-foreground" : "text-muted-foreground")}>
            Annually
          </span>
          {maxAnnualSaving > 0 && (
            <span className="rounded-full border border-success/30 bg-success/10 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-success-text">
              Save up to {maxAnnualSaving}%
            </span>
          )}
        </div>
      </div>

      {/* Coupon */}
      <div className="relative z-10 mx-auto mb-12 max-w-md sm:mb-16">
        <AnimatePresence mode="wait" initial={false}>
        {couponApplied ? (
          <motion.div
            key="coupon-applied"
            initial={reduce ? false : SCALE_IN_PROPS.initial}
            animate={{ opacity: 1, scale: 1 }}
            exit={reduce ? undefined : SCALE_IN_PROPS.exit}
            transition={{ duration: reduce ? 0 : MOTION_DURATION.ui, ease: MOTION_EASE.out }}
            className="flex items-center justify-between rounded-xl border border-success/20 bg-success/10 px-5 py-4"
          >
            <div className="flex min-w-0 items-center gap-3">
              <Check className="h-5 w-5 shrink-0 text-success-text" aria-hidden="true" />
              <span className="truncate text-sm font-semibold text-success-text">
                {couponApplied.coupon.code} applied
              </span>
            </div>
            <button onClick={removeCoupon} aria-label="Remove coupon" className="forge-press shrink-0 text-success-text transition-opacity hover:opacity-70">
              <X className="h-5 w-5" />
            </button>
          </motion.div>
        ) : (
          <motion.div
            key="coupon-input"
            initial={reduce ? false : { opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduce ? undefined : { opacity: 0, y: -3 }}
            transition={{ duration: reduce ? 0 : MOTION_DURATION.ui, ease: MOTION_EASE.out }}
            className="flex gap-2 sm:gap-3"
          >
            <div className="relative flex-1">
              <Ticket className="absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" />
              <input
                type="text"
                value={couponCode}
                onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                onKeyDown={(e) => e.key === "Enter" && handleApplyCoupon()}
                placeholder="Promo code"
                aria-label="Promo code"
                className="w-full rounded-xl border border-border bg-card py-3.5 pl-12 pr-4 text-sm transition-colors duration-150 placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
            </div>
            <button
              onClick={handleApplyCoupon}
              disabled={couponLoading || !couponCode.trim()}
              className="forge-press shrink-0 rounded-xl border border-border bg-card px-5 py-3.5 text-sm font-semibold transition-colors hover:bg-secondary disabled:cursor-not-allowed disabled:opacity-50 sm:px-6"
            >
              {couponLoading ? <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" /> : "Apply"}
            </button>
          </motion.div>
        )}
        </AnimatePresence>
      </div>

      {pendingOrder && (
        <div role="status" className="relative z-10 mx-auto mb-10 max-w-2xl rounded-2xl border border-reward/40 bg-reward/10 p-4 text-sm text-foreground flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
          <span className="flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-reward-text mt-0.5" aria-hidden="true" />
            <span>{pendingOrder.message}</span>
          </span>
          <button
            type="button"
            onClick={() => navigate("/subscription")}
            className="forge-press shrink-0 rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground"
          >
            Go to Billing
          </button>
        </div>
      )}

      {/* Plans */}
      {plansLoading ? (
        <div className="relative z-10 mx-auto grid max-w-6xl gap-6 sm:grid-cols-2 lg:grid-cols-3 lg:gap-8" aria-busy="true" aria-label="Loading plans">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-[460px] w-full rounded-2xl" />
          ))}
        </div>
      ) : plansError ? (
        <div role="alert" className="relative z-10 mx-auto max-w-md rounded-2xl border border-destructive/40 bg-destructive/10 p-8 text-center space-y-3">
          <p className="font-semibold text-destructive">Couldn't load pricing plans right now.</p>
          <button
            type="button"
            onClick={() => void refetchPlans()}
            className="forge-press rounded-xl border border-border bg-card px-5 py-2 text-sm font-semibold text-foreground hover:bg-secondary"
          >
            Retry
          </button>
        </div>
      ) : activePlans.length === 0 ? (
        <div className="relative z-10 mx-auto max-w-md rounded-2xl border border-dashed border-border p-12 text-center text-muted-foreground">
          Plans are not available right now. Please try again shortly.
        </div>
      ) : (
        <div className="relative z-10 mx-auto flex max-w-6xl flex-wrap justify-center gap-6 lg:gap-8">
          {activePlans.map((plan: any) => {
            const isHighlighted = plan.is_highlighted || plan.slug === "pro" || selectedPlanParam === plan.id;
            const isCurrentPlan = currentSub?.plan?.slug === plan.slug;
            const billing = resolvePlanBilling(plan);
            const { monthlyPrice, isTrulyFree, isOneTime, isLifetime, cycleAvailable, priceValue, suffix } = billing;

            // Prefer the admin-authored marketing list; fall back to the
            // derived entitlement limits only when there is no copy to show.
            const copyList: string[] = Array.isArray(plan.features_copy)
              ? plan.features_copy.filter((f: unknown): f is string => typeof f === "string")
              : [];
            const includedCourses = Array.isArray(plan.courses)
              ? plan.courses.map((c: any) => `Course: ${c.title}`)
              : [];
            const includedChallenges = Array.isArray(plan.challenges)
              ? plan.challenges.map((c: any) => `Challenge: ${c.title}`)
              : [];
            const features = copyList.length
              ? [...copyList, ...includedCourses, ...includedChallenges]
              : [...includedCourses, ...includedChallenges, ...derivedFeatureLines(plan.features)];

            return (
              <div
                key={plan.id}
                className={cn(
                  "relative flex w-full flex-col rounded-2xl p-6 sm:w-[calc(50%-0.75rem)] sm:p-7 lg:w-[calc(33.333%-1.34rem)] transition-shadow duration-150",
                  isHighlighted
                    ? "border-2 border-spectrum-purple bg-card shadow-[var(--shadow-card-hover)]"
                    : "border border-border/80 bg-card shadow-[var(--shadow-card)]"
                )}
              >
                <div className="mb-5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <h2 className="font-display text-2xl font-bold tracking-tight">{plan.name}</h2>
                    {isHighlighted && (
                      <span className="shrink-0 rounded-full bg-learn px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-learn-foreground whitespace-nowrap">
                        {plan.highlight_label || "Recommended"}
                      </span>
                    )}
                    {!isHighlighted && (isOneTime || isLifetime) && (
                      <span className="shrink-0 rounded-full bg-secondary px-2.5 py-0.5 text-[11px] font-semibold text-foreground whitespace-nowrap">
                        {isLifetime ? "Lifetime" : "One-time"}
                      </span>
                    )}
                  </div>
                  {plan.tagline && (
                    <p className="mt-1 text-xs font-semibold uppercase tracking-wider text-primary">{plan.tagline}</p>
                  )}
                  <p className="mt-2 line-clamp-2 min-h-[2.5rem] text-sm text-muted-foreground">{plan.description}</p>
                </div>

                <div className="mb-6">
                  {isTrulyFree ? (
                    <span className="font-display text-4xl sm:text-5xl font-extrabold">Free</span>
                  ) : !cycleAvailable ? (
                    <div>
                      <span className="font-display text-2xl font-bold text-muted-foreground">
                        {isAnnual ? "Monthly only" : "Yearly only"}
                      </span>
                      <p className="mt-1 text-xs text-muted-foreground">
                        Switch to {isAnnual ? "monthly" : "annual"} billing to select this plan.
                      </p>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-baseline gap-1">
                      <span className="text-2xl font-semibold text-muted-foreground">₹</span>
                      <span className="font-display text-4xl sm:text-5xl font-extrabold tabular-nums tracking-tight">
                        {formatPrice(priceValue)}
                      </span>
                      <span className="ml-1 text-sm font-medium text-muted-foreground">
                        {suffix}
                      </span>
                    </div>
                  )}
                  {!isTrulyFree && billing.isRecurring && cycleAvailable && isAnnual && monthlyPrice > 0 && (
                    <p className="mt-1 text-xs text-muted-foreground">
                      Works out to ₹{formatPrice(Math.round(priceValue / 12))}/mo
                    </p>
                  )}
                  {isOneTime && (
                    <p className="mt-1 text-xs text-muted-foreground">Single payment, no recurring charge.</p>
                  )}
                  {isLifetime && (
                    <p className="mt-1 text-xs text-muted-foreground">Pay once, keep access for life.</p>
                  )}
                </div>

                <button
                  onClick={() => void handleCheckout(plan)}
                  disabled={!!loadingPlan || isCurrentPlan || !cycleAvailable || Boolean(pendingOrder)}
                  className={cn(
                    "forge-press mb-7 w-full min-h-12 rounded-full py-3 text-[15px] font-semibold transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-60",
                    isCurrentPlan
                      ? "border border-success/30 bg-success/15 text-success-text"
                      : isHighlighted
                        ? "bg-build text-build-foreground shadow-sm hover:opacity-95"
                        : "bg-ink text-ink-foreground hover:bg-ink/90"
                  )}
                >
                  {verifyingPlan === plan.id ? (
                    <span className="flex items-center justify-center gap-2">
                      <Loader2 className="h-5 w-5 animate-spin motion-reduce:animate-none" /> Confirming payment…
                    </span>
                  ) : loadingPlan === plan.id ? (
                    <span className="flex items-center justify-center gap-2">
                      <Loader2 className="h-5 w-5 animate-spin motion-reduce:animate-none" /> Processing…
                    </span>
                  ) : isCurrentPlan ? (
                    "Current plan"
                  ) : isTrulyFree ? (
                    "Get started free"
                  ) : !cycleAvailable ? (
                    `Available on ${isAnnual ? "monthly" : "annual"}`
                  ) : isOneTime || isLifetime ? (
                    `Buy for ₹${formatPrice(priceValue)}`
                  ) : (
                    "Choose plan"
                  )}
                </button>

                <div className="flex-1">
                  <p className="mb-3.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    What&apos;s included
                  </p>
                  <ul className="space-y-2.5">
                    {features.map((feature: string, idx: number) => (
                      <li key={`${feature}-${idx}`} className="flex items-start gap-2.5">
                        <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                        <span className="text-sm leading-snug text-muted-foreground">{feature}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Single-course alternative */}
      <div className="relative z-10 mx-auto mt-14 max-w-3xl">
        <div className="flex flex-col items-start gap-4 rounded-2xl border border-border bg-card p-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <BookOpen className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
            <div>
              <h2 className="font-display text-lg font-bold">{pricingCms.singleCourseHeading}</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Buy any priced course on its own and keep lifetime access to it. No subscription needed.
              </p>
            </div>
          </div>
          <button
            onClick={() => navigate("/courses")}
            className="forge-press w-full shrink-0 rounded-xl border border-primary/30 bg-primary/5 px-6 py-2.5 text-sm font-bold text-primary transition-colors hover:bg-primary/10 sm:w-auto"
          >
            Browse courses
          </button>
        </div>
      </div>

      {/* Guarantee */}
      <div className="relative z-10 mx-auto mt-10 flex max-w-3xl flex-wrap items-center justify-center gap-x-6 gap-y-3 text-sm text-muted-foreground">
        {(pricingCms.guarantees || []).map((line, i) => {
          const Icon = i === 0 ? Shield : i === 1 ? Sparkles : Check;
          return (
            <span key={line} className="inline-flex items-center gap-2">
              <Icon className={cn("h-4 w-4", i === 0 ? "text-success-text" : "text-primary")} /> {line}
            </span>
          );
        })}
      </div>

      {/* FAQ */}
      <div className="relative z-10 mx-auto mb-16 mt-24 max-w-3xl">
        <h2 className="mb-10 text-center font-display text-3xl font-bold">Frequently asked questions</h2>
        <div className="space-y-3">
          {(pricingCms.faqs || []).map((faq, idx) => (
            <div key={idx} className="overflow-hidden rounded-2xl border border-border bg-card">
              <button
                onClick={() => setOpenFaq(openFaq === idx ? null : idx)}
                aria-expanded={openFaq === idx}
                className="flex w-full items-center justify-between gap-4 p-5 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:p-6"
              >
                <span className="font-semibold">{faq.q}</span>
                <ChevronDown
                  className={cn(
                    "h-5 w-5 shrink-0 text-muted-foreground transition-transform duration-[180ms] ease-[cubic-bezier(0.645,0.045,0.355,1)] motion-reduce:transition-none",
                    openFaq === idx && "rotate-180"
                  )}
                />
              </button>
              <AnimatePresence initial={false}>
                {openFaq === idx && (
                  <motion.div
                    initial={reduce ? false : { opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={reduce ? undefined : { opacity: 0, y: -4 }}
                    transition={{ duration: reduce ? 0 : MOTION_DURATION.ui, ease: MOTION_EASE.out }}
                    className="overflow-hidden"
                  >
                    <p className="px-5 pb-5 text-sm leading-relaxed text-muted-foreground sm:px-6 sm:pb-6">
                      {faq.a}
                    </p>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          ))}
        </div>
      </div>
      </main>
    </div>
  );
}
