import { BillingDetailsCard } from '@/features/billing/BillingDetailsCard';
import { unwrap } from '@/features/billing/billing.service';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  Shield, Crown, Zap, CreditCard, Calendar, ArrowRight,
  AlertTriangle, Check, Loader2, Clock,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useEntitlements } from '@/services/entitlement.service';
import { useApiQuery, useApiMutation } from '@/hooks/useApi';
import { api } from '@/services/api.svc';
import { toast } from 'sonner';
import { Skeleton } from '@/components/ui/skeleton';
import { PageHeader, EmptyState } from '@/components/shared';
import { usePageCms } from '@/hooks/usePageCms';
import { useCheckout } from '@/features/checkout/CheckoutProvider';
import { useMagnetic } from '@/components/forge-motion/KineticControls';
import { MOTION_DURATION, MOTION_EASE } from '@/lib/motion';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';

export default function SubscriptionPage() {
  const checkout = useCheckout();
  const [searchParams] = useSearchParams();
  const contextCourseId = searchParams.get('course_id');
  const { tier, isPaid, entitlements } = useEntitlements();
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);
  const upgradeBtnRef = useMagnetic<HTMLButtonElement>(0.18, 5);
  const reduce = useReducedMotion();
  const { content: billingCms } = usePageCms('pricing_and_billing', {
    subscriptionTitle: 'Billing',
  });

  const { data: subscription, refetch: refetchSub } = useApiQuery<any>(
    ['current-subscription-v2'],
    '/v2/payments/subscription',
    { select: unwrap },
  );

  const { data: orders, isLoading: ordersLoading } = useApiQuery<any[]>(
    ['user-orders-v2'],
    '/v2/payments/history',
    { select: unwrap<any[]> },
  );

  const cancelMutation = useApiMutation<any, void>(
    () => api.post('/v2/payments/cancel-subscription'),
    {
      onSuccess: () => {
        toast.success('Subscription cancelled. You retain access until the end of your billing period.');
        refetchSub();
        setShowCancelConfirm(false);
      },
      onError: (err: any) => {
        toast.error(err.message || 'Failed to cancel subscription');
      },
    }
  );

  const tierConfig = {
    free: { label: 'Free', icon: Zap },
    pro: { label: 'Pro', icon: Crown },
    career_accelerator: { label: 'Career Accelerator', icon: Shield },
    enterprise: { label: 'Enterprise', icon: Shield },
  };

  const current = tierConfig[tier] || tierConfig.free;
  const TierIcon = current.icon;

  return (
    <div className="w-full max-w-[1480px] mx-auto space-y-6 pb-12 md:pb-10">
      <PageHeader
        tone="career"
        icon={<CreditCard className="h-5 w-5 text-primary" aria-hidden="true" />}
        title={billingCms.subscriptionTitle}
        description="Manage your plan, view orders, and download GST invoices."
      />

      {contextCourseId && !isPaid && (
        <p className="border-b border-border pb-4 text-sm text-foreground flex flex-wrap items-center justify-between gap-3">
          <span>Unlock this course and every AI mentor limit with Forge Pro.</span>
          <button
            type="button"
            onClick={() => checkout.open()}
            className="min-h-11 inline-flex items-center text-sm font-semibold text-primary hover:underline underline-offset-4"
          >
            See plans
          </button>
        </p>
      )}

      {/* Single filled highlight block */}
      <motion.section
        aria-label="Current plan"
        initial={reduce ? false : { opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: reduce ? 0 : MOTION_DURATION.ui, ease: MOTION_EASE.out }}
        className="rounded-2xl border border-primary/25 bg-gradient-to-br from-card via-card to-primary/[0.05] p-5 sm:p-6 space-y-6"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-11 h-11 rounded-xl bg-secondary flex items-center justify-center shrink-0">
              <TierIcon className="w-5 h-5 text-foreground" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2 className="font-display text-[22px] leading-[28px] font-semibold tracking-[-0.015em] text-foreground">
                {current.label} plan
              </h2>
              <p className="text-sm text-muted-foreground tabular-nums">
                {subscription?.status === 'active'
                  ? `Active since ${new Date(subscription.current_period_start).toLocaleDateString()}`
                  : isPaid ? 'Active' : 'Free tier'}
              </p>
            </div>
          </div>
          {isPaid && subscription?.status === 'active' && (
            <span className="rounded-full bg-success/15 px-3 py-1 text-[13px] font-semibold text-success-text shrink-0">
              Active
            </span>
          )}
        </div>

        {/* Open hairline entitlement row (zero nested cards) */}
        <dl className="grid grid-cols-2 sm:grid-cols-4 border-y border-border py-4 gap-y-4 sm:divide-x sm:divide-border">
          {[
            { label: 'AI queries', value: isPaid ? 'Unlimited' : `${entitlements?.limits?.ai_queries_per_day ?? 5}/day` },
            { label: 'Build challenges', value: isPaid ? 'All' : `${entitlements?.limits?.projects_available ?? 3}` },
            { label: 'Certificates', value: isPaid ? 'Premium' : 'Basic' },
            { label: 'Career insights', value: isPaid ? 'Included' : 'Pro only' },
          ].map((item, idx) => (
            <div key={item.label} className={cn(idx > 0 && 'sm:pl-5', idx < 3 && 'sm:pr-5')}>
              <dt className="text-sm text-muted-foreground">{item.label}</dt>
              <dd className="text-base font-semibold text-foreground tabular-nums mt-0.5">{item.value}</dd>
            </div>
          ))}
        </dl>

        <div className="flex flex-wrap items-center gap-3">
          {!isPaid ? (
            <button
              ref={upgradeBtnRef}
              type="button"
              onClick={() => checkout.open()}
              className="forge-press inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-ink px-6 text-sm font-semibold text-ink-foreground hover:opacity-90 transition-opacity"
            >
              Upgrade to Pro <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => checkout.open()}
                className="forge-press inline-flex min-h-11 items-center justify-center rounded-full border border-border px-6 text-sm font-semibold text-foreground hover:bg-secondary transition-colors"
              >
                Change plan
              </button>
              <button
                type="button"
                onClick={() => setShowCancelConfirm(true)}
                className="forge-press inline-flex min-h-11 items-center justify-center rounded-full px-5 text-sm font-semibold text-error hover:bg-error/10 transition-colors"
              >
                Cancel plan
              </button>
            </>
          )}
        </div>

        {subscription?.current_period_end && (
          <p className="text-sm text-muted-foreground flex flex-wrap items-center gap-1.5 tabular-nums">
            <Calendar className="w-4 h-4 shrink-0" aria-hidden="true" />
            Next billing: {new Date(subscription.current_period_end).toLocaleDateString()}
            {subscription.cancel_at_period_end && (
              <span className="ml-1 text-error font-semibold">(Cancels at period end)</span>
            )}
          </p>
        )}
      </motion.section>

      <AlertDialog open={showCancelConfirm} onOpenChange={setShowCancelConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertTriangle className="w-8 h-8 text-error mx-auto mb-2" aria-hidden="true" />
            <AlertDialogTitle className="text-center">Cancel subscription?</AlertDialogTitle>
            <AlertDialogDescription className="text-center">
              You will keep access to paid features until the end of your current billing period. Your progress stays saved.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep plan</AlertDialogCancel>
            <AlertDialogAction
              disabled={cancelMutation.isPending}
              onClick={(e) => {
                e.preventDefault();
                cancelMutation.mutate();
              }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {cancelMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin motion-reduce:animate-none" />}
              Cancel plan
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <BillingDetailsCard />

      {/* Open Order History list (no opacity-60 contrast bug!) */}
      <section className="space-y-4">
        <h2 className="font-display text-[22px] leading-[28px] font-semibold tracking-[-0.015em] text-foreground border-b border-border pb-3">
          Order history
        </h2>

        <AnimatePresence mode="wait" initial={false}>
        {ordersLoading ? (
          <motion.div
            key="orders-loading"
            initial={reduce ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={reduce ? undefined : { opacity: 0 }}
            transition={{ duration: reduce ? 0 : MOTION_DURATION.micro, ease: MOTION_EASE.out }}
            className="space-y-2"
            aria-busy="true"
          >
            <Skeleton className="h-14 w-full rounded-lg" />
            <Skeleton className="h-14 w-full rounded-lg" />
          </motion.div>
        ) : !Array.isArray(orders) || orders.length === 0 ? (
          <motion.div
            key="orders-empty"
            initial={reduce ? false : { opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduce ? undefined : { opacity: 0 }}
            transition={{ duration: reduce ? 0 : MOTION_DURATION.ui, ease: MOTION_EASE.out }}
          >
            <EmptyState
              icon={<CreditCard className="w-5 h-5" aria-hidden="true" />}
              title="No orders yet"
              description="Your invoices and receipts appear here after a plan or course purchase."
              actionLabel="View plans"
              onAction={() => checkout.open()}
            />
          </motion.div>
        ) : (
          <motion.ul
            key="orders-list"
            initial={reduce ? false : { opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduce ? undefined : { opacity: 0 }}
            transition={{ duration: reduce ? 0 : MOTION_DURATION.ui, ease: MOTION_EASE.out }}
            className="divide-y divide-border"
          >
            {orders.map((order: any, idx: number) => (
              <motion.li
                key={order.id}
                initial={reduce ? false : { opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: reduce ? 0 : MOTION_DURATION.ui,
                  ease: MOTION_EASE.out,
                  delay: reduce ? 0 : Math.min(idx, 5) * 0.02,
                }}
                className="flex flex-wrap sm:flex-nowrap items-start sm:items-center justify-between gap-3 py-4"
              >
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  <span className="mt-0.5 shrink-0">
                    {(order.status === 'captured' || order.status === 'paid') ? (
                      <Check className="w-4 h-4 text-success-text" aria-hidden="true" />
                    ) : order.status === 'failed' ? (
                      <AlertTriangle className="w-4 h-4 text-error" aria-hidden="true" />
                    ) : (
                      <Clock className="w-4 h-4 text-muted-foreground" aria-hidden="true" />
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-base font-semibold text-foreground">
                      {order.plan_name || order.product_name || 'Plan purchase'}
                    </p>
                    <p className="text-sm text-muted-foreground tabular-nums">
                      {new Date(order.created_at).toLocaleDateString()} · {order.razorpay_payment_id ? `#${order.razorpay_payment_id.slice(-8)}` : order.id?.slice(0, 8)}
                    </p>
                  </div>
                </div>
                <div className="text-right shrink-0 ml-auto space-y-0.5">
                  <p className="text-base font-semibold text-foreground tabular-nums">
                    ₹{((order.final_amount !== undefined ? order.final_amount : order.amount) / 100).toLocaleString('en-IN')}
                  </p>
                  <p className={cn(
                    'text-sm font-semibold',
                    (order.status === 'captured' || order.status === 'paid') ? 'text-success-text' : order.status === 'failed' ? 'text-error' : 'text-muted-foreground'
                  )}>
                    {(order.status === 'captured' || order.status === 'paid') ? 'Paid' : order.status === 'failed' ? 'Failed' : 'Pending'}
                  </p>
                  {(order.status === 'captured' || order.status === 'paid') && Number(order.final_amount) > 0 && (
                    <Link
                      to={`/billing/invoices/${order.id}`}
                      className="inline-flex min-h-9 items-center text-sm font-semibold text-primary hover:underline underline-offset-4"
                      aria-label={`Invoice for ${order.plan_name || 'this order'}${order.invoice_no ? ` (${order.invoice_no})` : ''}`}
                    >
                      Invoice
                    </Link>
                  )}
                </div>
              </motion.li>
            ))}
          </motion.ul>
        )}
        </AnimatePresence>
      </section>
    </div>
  );
}
