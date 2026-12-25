/**
 * SubscriptionPage — User's billing, subscription, and order history.
 *
 * Shows:
 * - Current plan with status
 * - Subscription management (cancel/upgrade)
 * - Order history
 * - Entitlement summary
 */

import { BillingDetailsCard } from '@/features/billing/BillingDetailsCard';
import { unwrap } from '@/features/billing/billing.service';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Shield, Crown, Zap, CreditCard, Calendar, ArrowRight,
  AlertTriangle, Check, Loader2, Receipt, Clock,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useEntitlements } from '@/services/entitlement.service';
import { useApiQuery, useApiMutation } from '@/hooks/useApi';
import { api } from '@/services/api.svc';
import { toast } from 'sonner';
import { Skeleton } from '@/components/ui/skeleton';
import { useCheckout } from '@/features/checkout/CheckoutProvider';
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

  const { data: subscription, isLoading: subLoading, refetch: refetchSub } = useApiQuery<any>(
    ['current-subscription-v2'],
    '/v2/payments/subscription',
    { select: unwrap },
  );

  const { data: orders, isLoading: ordersLoading } = useApiQuery<any[]>(
    ['user-orders-v2'],
    '/v2/payments/history',
    // The v2 endpoints answer { success, data }; the list is in data.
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
    free: { label: 'Free', color: 'text-muted-foreground', bg: 'bg-secondary', icon: Zap },
    pro: { label: 'Pro', color: 'text-primary', bg: 'bg-primary/10', icon: Crown },
    career_accelerator: { label: 'Career Accelerator', color: 'text-primary', bg: 'bg-primary/10', icon: Shield },
    enterprise: { label: 'Enterprise', color: 'text-success', bg: 'bg-success/10', icon: Shield },
  };

  const current = tierConfig[tier] || tierConfig.free;
  const TierIcon = current.icon;

  return (
    <div className="max-w-3xl mx-auto space-y-6 pb-20 md:pb-8">
      <div>
        <h1 className="font-display text-2xl md:text-3xl font-bold text-foreground">Billing & Subscription</h1>
        <p className="text-sm text-muted-foreground mt-1">Manage your plan, view orders, and track entitlements.</p>
      </div>

      {/* BH-4.4: Contextual banner when arriving from course catalog */}
      {contextCourseId && !isPaid && (
        <div className="rounded-2xl border border-primary/25 bg-primary/5 p-4 flex flex-wrap sm:flex-nowrap items-center gap-3 sm:gap-4">
          <Crown className="w-7 h-7 text-primary shrink-0" aria-hidden="true" />
          <div className="flex-1 min-w-0">
            <p className="text-sm font-bold text-foreground">Unlock this course with Pro</p>
            <p className="text-xs text-muted-foreground">A Pro subscription gives you unlimited access to every course, AI mentor, and career tools.</p>
          </div>
          <button
            onClick={() => checkout.open()}
            className="w-full sm:w-auto px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-bold shrink-0 hover:bg-primary/90 transition-colors"
          >
            See plans
          </button>
        </div>
      )}

      {/* Current Plan Card */}
      <div
        className={cn(
          'rounded-2xl border p-4 sm:p-6',
          isPaid
            ? 'border-primary/25 bg-primary/5'
            : 'border-border/40 card-glass'
        )}
      >
        <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className={cn('w-11 h-11 sm:w-12 sm:h-12 rounded-xl flex items-center justify-center shrink-0', current.bg)}>
              <TierIcon className={cn('w-5 h-5 sm:w-6 sm:h-6', current.color)} />
            </div>
            <div className="min-w-0">
              <h2 className="text-lg font-display font-bold text-foreground">{current.label} Plan</h2>
              <p className="text-xs text-muted-foreground">
                {subscription?.status === 'active'
                  ? `Active since ${new Date(subscription.current_period_start).toLocaleDateString()}`
                  : isPaid ? 'Active' : 'Free tier'}
              </p>
            </div>
          </div>
          {isPaid && subscription?.status === 'active' && (
            <span className="text-[11px] px-3 py-1 rounded-full bg-success/10 text-success font-bold border border-success/20 shrink-0">
              Active
            </span>
          )}
        </div>

        {/* Plan Features Summary */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3 mb-5">
          {[
            { label: 'AI Queries', value: isPaid ? 'Unlimited' : `${entitlements.limits.ai_queries_per_day}/day` },
            { label: 'Projects', value: isPaid ? 'All' : `${entitlements.limits.projects_available}` },
            { label: 'Certificates', value: isPaid ? 'Premium' : 'Basic' },
            { label: 'Career Insights', value: isPaid ? 'Included' : 'Pro only' },
          ].map(item => (
            <div key={item.label} className="rounded-xl bg-secondary/40 p-2.5 sm:p-3 text-center">
              <p className="text-sm font-bold text-foreground tabular-nums">{item.value}</p>
              <p className="text-[11px] text-muted-foreground">{item.label}</p>
            </div>
          ))}
        </div>

        {/* Actions */}
        <div className="flex flex-col sm:flex-row gap-2.5 sm:gap-3">
          {!isPaid ? (
            <button
              onClick={() => checkout.open()}
              className="flex-1 py-3 rounded-xl bg-primary text-primary-foreground font-bold text-sm hover:bg-primary/90 transition-colors shadow-sm flex items-center justify-center gap-2"
            >
              Upgrade to Pro <ArrowRight className="w-4 h-4" />
            </button>
          ) : (
            <>
              <button
                onClick={() => checkout.open()}
                className="flex-1 py-3 rounded-xl bg-secondary text-foreground font-semibold text-sm hover:bg-secondary/80 transition-colors border border-border/40"
              >
                Change Plan
              </button>
              <button
                onClick={() => setShowCancelConfirm(true)}
                className="px-5 py-3 rounded-xl text-destructive font-semibold text-sm hover:bg-destructive/10 transition-colors border border-destructive/20"
              >
                Cancel
              </button>
            </>
          )}
        </div>

        {/* Next billing */}
        {subscription?.current_period_end && (
          <p className="text-[11px] text-muted-foreground mt-3 flex flex-wrap items-center gap-1">
            <Calendar className="w-3 h-3 shrink-0" />
            Next billing: {new Date(subscription.current_period_end).toLocaleDateString()}
            {subscription.cancel_at_period_end && (
              <span className="ml-1 text-destructive font-semibold">(Cancels at period end)</span>
            )}
          </p>
        )}
      </div>

      {/* Cancel Confirmation Dialog */}
      <AlertDialog open={showCancelConfirm} onOpenChange={setShowCancelConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertTriangle className="w-10 h-10 text-destructive mx-auto mb-2" aria-hidden="true" />
            <AlertDialogTitle className="text-center">Cancel Subscription?</AlertDialogTitle>
            <AlertDialogDescription className="text-center">
              You'll lose access to premium features at the end of your current billing period. Your progress will be saved.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep Plan</AlertDialogCancel>
            <AlertDialogAction
              disabled={cancelMutation.isPending}
              onClick={(e) => {
                e.preventDefault();
                cancelMutation.mutate();
              }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {cancelMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Cancel Plan
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <BillingDetailsCard />

      {/* Order History */}
      <div className="card-glass rounded-2xl p-4 sm:p-5 border border-border/40">
        <h3 className="text-sm font-display font-bold text-foreground mb-4 flex items-center gap-2">
          <Receipt className="w-4 h-4 text-primary" />
          Order History
        </h3>

        {ordersLoading ? (
          <div className="space-y-2">
            {[1, 2, 3].map(i => <Skeleton key={i} className="h-16 w-full rounded-xl" />)}
          </div>
        ) : !Array.isArray(orders) || orders.length === 0 ? (
          <div className="text-center py-10 opacity-60">
            <CreditCard className="w-8 h-8 mx-auto mb-2" />
            <p className="text-sm text-muted-foreground">No orders yet</p>
            <button
              onClick={() => checkout.open()}
              className="mt-3 text-xs text-primary font-semibold hover:underline"
            >
              View Plans →
            </button>
          </div>
        ) : (
          <div className="space-y-2">
            {orders.map((order: any) => (
              <div
                key={order.id}
                className="flex flex-wrap sm:flex-nowrap items-start sm:items-center justify-between gap-3 p-3.5 sm:p-4 rounded-xl bg-secondary/20 hover:bg-secondary/30 transition-colors border border-border/20"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <div className={cn(
                    'w-9 h-9 rounded-lg flex items-center justify-center shrink-0',
                    (order.status === 'captured' || order.status === 'paid') ? 'bg-success/10' : order.status === 'failed' ? 'bg-destructive/10' : 'bg-secondary'
                  )}>
                    {(order.status === 'captured' || order.status === 'paid') ? (
                      <Check className="w-4 h-4 text-success" />
                    ) : order.status === 'failed' ? (
                      <AlertTriangle className="w-4 h-4 text-destructive" />
                    ) : (
                      <Clock className="w-4 h-4 text-muted-foreground" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-foreground break-words">
                      {order.plan_name || order.product_name || 'Plan Purchase'}
                    </p>
                    <p className="text-[11px] text-muted-foreground break-all sm:break-normal tabular-nums">
                      {new Date(order.created_at).toLocaleDateString()} • {order.razorpay_payment_id ? `#${order.razorpay_payment_id.slice(-8)}` : order.id?.slice(0, 8)}
                    </p>
                  </div>
                </div>
                <div className="text-right shrink-0 ml-auto">
                  <p className="text-sm font-bold text-foreground tabular-nums">
                    ₹{((order.final_amount !== undefined ? order.final_amount : order.amount) / 100).toLocaleString('en-IN')}
                  </p>
                  <span className={cn(
                    'text-[11px] font-semibold',
                    (order.status === 'captured' || order.status === 'paid') ? 'text-success' : order.status === 'failed' ? 'text-destructive' : 'text-muted-foreground'
                  )}>
                    {(order.status === 'captured' || order.status === 'paid') ? 'Paid' : order.status === 'failed' ? 'Failed' : 'Pending'}
                  </span>
                  {(order.status === 'captured' || order.status === 'paid') && Number(order.final_amount) > 0 && (
                    <Link to={`/billing/invoices/${order.id}`} className="block text-[11px] font-semibold text-primary hover:underline mt-0.5"
                      aria-label={`Invoice for ${order.plan_name || 'this order'}${order.invoice_no ? ` (${order.invoice_no})` : ''}`}>
                      Invoice
                    </Link>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
