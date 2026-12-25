import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, BookOpen, Check, CheckCircle2, Crown, Loader2, Lock, ShieldCheck, Tag, X } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/services/api.svc';
import { useAuth } from '@/context/AuthContext';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { orderOf, PaymentPendingError, payOrder } from './razorpay';

/**
 * Buying without leaving the page (Coursera-style): anywhere in the app,
 * `useCheckout().open(...)` shows what's on offer — this course for life, or a
 * plan that unlocks everything — takes payment in Razorpay's overlay, and leaves
 * the learner where they were, now unlocked.
 */

export interface CheckoutCourse { id: string; title: string; description?: string | null }
export interface CheckoutRequest {
  /** A course the learner hit a lock on: offered on its own (when sold alone) next to the plans. */
  course?: CheckoutCourse;
  /** Why the dialog opened, shown as the subtitle ("Daily AI limit reached", …). */
  reason?: string;
  /** Called once access is granted. */
  onUnlocked?: () => void;
}

interface Plan {
  id: string; slug: string; name: string; tagline?: string | null; description?: string | null;
  price_monthly?: number | null; price_annual?: number | null; is_highlighted?: boolean;
  features_copy?: unknown; courses?: { title: string }[];
}
interface CourseDetail { id: string; title: string; description?: string | null; price?: number | null; currency?: string | null; is_individually_purchasable?: boolean }
type Choice = { kind: 'course' } | { kind: 'plan'; planId: string };
type Cycle = 'monthly' | 'annual';

const Ctx = createContext<{ open: (r?: CheckoutRequest) => void } | null>(null);

/** Opens the in-app checkout. Falls back to the pricing page outside the provider. */
export function useCheckout() {
  const ctx = useContext(Ctx);
  const navigate = useNavigate();
  return ctx ?? { open: () => navigate('/pricing') };
}

const rupees = (paise?: number | null) => `₹${((paise ?? 0) / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const asList = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

export function CheckoutProvider({ children }: { children: ReactNode }) {
  const [request, setRequest] = useState<CheckoutRequest | null>(null);
  const open = useCallback((r: CheckoutRequest = {}) => setRequest(r), []);
  const value = useMemo(() => ({ open }), [open]);
  return (
    <Ctx.Provider value={value}>
      {children}
      <CheckoutDialog request={request} onClose={() => setRequest(null)} />
    </Ctx.Provider>
  );
}

function CheckoutDialog({ request, onClose }: { request: CheckoutRequest | null; onClose: () => void }) {
  const isOpen = request !== null;
  const { user } = useAuth();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [choice, setChoice] = useState<Choice | null>(null);
  const [cycle, setCycle] = useState<Cycle>('annual');
  const [coupon, setCoupon] = useState('');
  const [couponState, setCouponState] = useState<{ code: string; discount: number | null; message: string } | null>(null);
  const [checkingCoupon, setCheckingCoupon] = useState(false);
  const [paying, setPaying] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [pendingOrderId, setPendingOrderId] = useState<string | null>(null);
  const [pendingMessage, setPendingMessage] = useState<string | null>(null);
  const [checkingStatus, setCheckingStatus] = useState(false);
  // Razorpay's window sits on the page; our dialog steps aside while it's open
  // (a modal dialog would block clicks and typing in it).
  const [inGateway, setInGateway] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const radioRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const plansQuery = useQuery({
    queryKey: ['checkout-plans-live'],
    queryFn: async () => {
      const res = (await api.get('/plans')) as unknown;
      return (Array.isArray(res) ? res : (res as { data?: Plan[] })?.data ?? []) as Plan[];
    },
    enabled: isOpen,
    staleTime: 5 * 60_000,
  });
  const courseId = request?.course?.id;
  const courseQuery = useQuery({
    queryKey: ['checkout-course', courseId],
    queryFn: async () => {
      const res = (await api.get(`/courses/${courseId}`)) as unknown;
      return ((res as { data?: CourseDetail })?.data ?? res) as CourseDetail;
    },
    enabled: isOpen && Boolean(courseId),
  });

  const rawPlans = Array.isArray(plansQuery.data)
    ? plansQuery.data
    : ((plansQuery.data as unknown as { data?: Plan[] } | undefined)?.data ?? []);
  const plans = rawPlans.filter((p) => (p.price_monthly ?? 0) > 0 || (p.price_annual ?? 0) > 0);
  const course = courseQuery.data;
  const courseForSale = Boolean(course?.is_individually_purchasable && (course?.price ?? 0) > 0);
  // Default choice: the course itself when it's sold alone, else the highlighted plan.
  const effective: Choice | null = choice
    ?? (courseForSale ? { kind: 'course' } : plans.length ? { kind: 'plan', planId: (plans.find((p) => p.is_highlighted || p.slug === 'pro') ?? plans[0]).id } : null);
  const plan = effective?.kind === 'plan' ? plans.find((p) => p.id === effective.planId) : undefined;
  const monthlyAvailable = Boolean(plan && (plan.price_monthly ?? 0) > 0);
  const annualAvailable = Boolean(plan && (plan.price_annual ?? 0) > 0);
  const activeCycle: Cycle = plan
    ? (cycle === 'annual' && !annualAvailable && monthlyAvailable
        ? 'monthly'
        : cycle === 'monthly' && !monthlyAvailable && annualAvailable
          ? 'annual'
          : cycle)
    : cycle;
  const cycleAvailable = effective?.kind === 'course'
    ? courseForSale
    : Boolean(plan && (activeCycle === 'annual' ? annualAvailable : monthlyAvailable));
  const rawPlanPrice = plan ? (activeCycle === 'annual' ? plan.price_annual : plan.price_monthly) : null;
  const basePrice = effective?.kind === 'course'
    ? (courseForSale ? course?.price ?? null : null)
    : (cycleAvailable ? rawPlanPrice ?? null : null);
  const discount = couponState?.discount ?? 0;
  const total = basePrice !== null ? Math.max(0, basePrice - discount) : null;
  const isFreeDiscountedOrder = Boolean(cycleAvailable && basePrice !== null && basePrice > 0 && couponState && couponState.discount !== null && total === 0);
  const loading = plansQuery.isLoading || (Boolean(courseId) && courseQuery.isLoading);
  const hasLoadError = plansQuery.isError || (Boolean(courseId) && courseQuery.isError);

  const selectPlan = (p: Plan) => {
    setChoice({ kind: 'plan', planId: p.id });
    setCouponState(null);
    const hasAnnual = (p.price_annual ?? 0) > 0;
    const hasMonthly = (p.price_monthly ?? 0) > 0;
    if (cycle === 'annual' && !hasAnnual && hasMonthly) setCycle('monthly');
    else if (cycle === 'monthly' && !hasMonthly && hasAnnual) setCycle('annual');
  };

  const optionItems: Array<{ key: string; selected: boolean; select: () => void }> = [
    ...(courseForSale && course
      ? [{ key: 'course', selected: effective?.kind === 'course', select: () => { setChoice({ kind: 'course' }); setCouponState(null); } }]
      : []),
    ...plans.map((p) => ({
      key: `plan:${p.id}`,
      selected: effective?.kind === 'plan' && effective.planId === p.id,
      select: () => selectPlan(p),
    })),
  ];

  const handleRadioKeyDown = (e: React.KeyboardEvent, idx: number) => {
    if (optionItems.length === 0) return;
    let nextIdx = idx;
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') nextIdx = (idx + 1) % optionItems.length;
    else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') nextIdx = (idx - 1 + optionItems.length) % optionItems.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = optionItems.length - 1;
    else return;
    e.preventDefault();
    optionItems[nextIdx].select();
    radioRefs.current[nextIdx]?.focus();
  };

  const invalidateAfterPurchase = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ['entitlements'] }),
      qc.invalidateQueries({ queryKey: ['current-subscription-v2'] }),
      qc.invalidateQueries({ queryKey: ['user-orders-v2'] }),
      qc.invalidateQueries({ queryKey: ['my-course-enrollments'] }),
      qc.invalidateQueries({ queryKey: ['pricing-plans-live'] }),
      ...(courseId ? [qc.invalidateQueries({ queryKey: ['checkout-course', courseId] })] : []),
    ]);
  };

  const reset = () => {
    setChoice(null); setCoupon(''); setCouponState(null); setError(null); setDone(null);
    setPaying(false); setVerifying(false); setPendingOrderId(null); setPendingMessage(null); setCheckingStatus(false);
  };
  const close = () => { if (paying || verifying) return; reset(); onClose(); };

  const applyCoupon = async () => {
    const code = coupon.trim().toUpperCase();
    if (!code || !cycleAvailable) return;
    setCheckingCoupon(true);
    setError(null);
    try {
      if (effective?.kind === 'course') {
        // Course coupons are checked when the order is made; show it as pending.
        setCouponState({ code, discount: null, message: 'Applied at payment' });
        return;
      }
      const res = (await api.post('/v2/payments/validate-coupon', { code, plan_slug: plan?.slug, billing_cycle: activeCycle })) as any;
      const r = res?.data ?? res;
      if (!r?.valid) {
        setCouponState(null);
        setError(r?.reason || 'That coupon can\'t be used here.');
        return;
      }
      setCouponState({ code, discount: Number(r.discountAmount) || 0, message: `${rupees(r.discountAmount)} off` });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not check that coupon.');
    } finally {
      setCheckingCoupon(false);
    }
  };

  const checkPendingStatus = async () => {
    if (!pendingOrderId) return;
    setCheckingStatus(true);
    try {
      const res = (await api.get(`/v2/payments/orders/${encodeURIComponent(pendingOrderId)}/status`)) as any;
      const payload = res?.data ?? res;
      const status = String(payload?.status ?? '').toLowerCase();
      if (status === 'paid' || status === 'captured' || status === 'active' || payload?.confirmed === true) {
        await invalidateAfterPurchase();
        setPendingOrderId(null);
        setPendingMessage(null);
        setDone(effective?.kind === 'course' ? course?.title ?? 'your course' : `${plan?.name ?? 'Your plan'}`);
        request?.onUnlocked?.();
      } else if (status === 'failed') {
        setPendingOrderId(null);
        setPendingMessage(null);
        setError('That payment did not go through. You can try again safely.');
      } else {
        setPendingMessage('Still waiting for confirmation from the bank. Check Billing in a minute — please don\'t pay again.');
      }
    } catch {
      setPendingMessage('Status check isn\'t available right now. Check Billing in a minute — please don\'t pay again.');
    } finally {
      setCheckingStatus(false);
    }
  };

  const pay = async () => {
    if (!effective || !cycleAvailable || pendingOrderId) return;
    setPaying(true);
    setVerifying(false);
    setError(null);
    try {
      const title = effective.kind === 'course' ? `Course: ${course?.title}` : `${plan?.name} plan (${activeCycle})`;
      const order = orderOf(effective.kind === 'course'
        ? await api.post('/v2/payments/create-course-order', { course_id: course!.id, ...(couponState ? { coupon_code: couponState.code } : {}) })
        : await api.post('/v2/payments/create-order', { plan_id: plan!.id, billing_cycle: activeCycle, ...(couponState ? { coupon_code: couponState.code } : {}) }));
      setInGateway(!order.razorpayOrderId.startsWith('free_'));
      const outcome = await payOrder(order, {
        title, name: (user as any)?.full_name, email: user?.email,
        onFailedAttempt: (m) => toast.error(m),
        onVerifying: () => {
          setInGateway(false);
          setVerifying(true);
        },
      });
      if (outcome === 'cancelled') return;
      await invalidateAfterPurchase();
      setDone(effective.kind === 'course' ? course?.title ?? 'your course' : `${plan?.name}`);
      request?.onUnlocked?.();
    } catch (e) {
      if (e instanceof PaymentPendingError) {
        setPendingOrderId(e.orderId);
        setPendingMessage(e.message);
      } else {
        setError(e instanceof Error ? e.message : 'Something went wrong. You have not been charged.');
      }
    } finally {
      setPaying(false);
      setVerifying(false);
      setInGateway(false);
    }
  };

  const payButton = (
    <button
      type="button"
      onClick={() => void pay()}
      disabled={!effective || !cycleAvailable || paying || verifying || loading || Boolean(pendingOrderId)}
      className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary py-3 text-sm font-bold text-primary-foreground shadow-lg shadow-primary/20 disabled:opacity-60"
    >
      {verifying ? (
        <><Loader2 className="h-4 w-4 animate-spin" />Confirming your payment…</>
      ) : paying ? (
        <><Loader2 className="h-4 w-4 animate-spin" />Waiting for payment…</>
      ) : pendingOrderId ? (
        'Payment pending confirmation'
      ) : !cycleAvailable || total === null ? (
        'Unavailable for this cycle'
      ) : isFreeDiscountedOrder ? (
        'Get it free'
      ) : (
        `Pay ${rupees(total)}`
      )}
    </button>
  );

  const heading = request?.course ? `Unlock ${request.course.title}` : 'Upgrade your plan';

  return (
    <Dialog open={isOpen && !inGateway} onOpenChange={(o) => { if (!o) close(); }}>
      <DialogContent className="max-h-[92vh] w-[calc(100vw-1.5rem)] max-w-3xl overflow-y-auto p-0 sm:rounded-2xl">
        {done ? (
          <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
            <CheckCircle2 className="h-14 w-14 text-emerald-500" aria-hidden />
            <DialogTitle className="text-2xl font-bold">You're in!</DialogTitle>
            <DialogDescription>
              {request?.course && done === course?.title ? `${done} is yours for life.` : `${done} is active. Everything it includes is unlocked.`}
            </DialogDescription>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              {request?.course && (
                <button type="button" className="rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground"
                  onClick={() => { const id = request.course!.id; reset(); onClose(); navigate(`/course/${id}/chapters`); }}>
                  Start learning
                </button>
              )}
              <button type="button" className="rounded-xl border px-5 py-2.5 text-sm font-semibold" onClick={close}>Continue</button>
            </div>
          </div>
        ) : (
          <div className="grid md:grid-cols-[1fr_300px]">
            {/* Choices */}
            <div className="space-y-4 p-5 sm:p-6">
              <div>
                <DialogTitle className="flex items-center gap-2 text-xl font-bold">
                  <Lock className="h-5 w-5 text-primary" aria-hidden />{heading}
                </DialogTitle>
                <DialogDescription className="mt-1">{request?.reason ?? 'Pick how you want to unlock it. You stay right here.'}</DialogDescription>
              </div>

              {loading ? (
                <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin" aria-label="Loading options" /></div>
              ) : hasLoadError ? (
                <div role="alert" className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive space-y-2">
                  <p>Couldn't load pricing options right now.</p>
                  <button
                    type="button"
                    onClick={() => {
                      if (plansQuery.isError) void plansQuery.refetch();
                      if (courseId && courseQuery.isError) void courseQuery.refetch();
                    }}
                    className="rounded-lg border border-destructive/40 bg-background px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-secondary"
                  >
                    Retry
                  </button>
                </div>
              ) : (
                <div role="radiogroup" aria-label="What to buy" className="space-y-3">
                  {courseForSale && course && (
                    <OptionCard
                      refCb={(el) => { radioRefs.current[0] = el; }}
                      selected={effective?.kind === 'course'}
                      onSelect={() => { setChoice({ kind: 'course' }); setCouponState(null); }}
                      onKeyDown={(e) => handleRadioKeyDown(e, 0)}
                      icon={<BookOpen className="h-5 w-5" />}
                      title="This course"
                      price={rupees(course.price)}
                      note="One-time · lifetime access"
                      points={['Every chapter, quiz and task', 'Certificate when you finish']}
                    />
                  )}
                  {plans.map((p, planIdx) => {
                    const radioIdx = (courseForSale && course ? 1 : 0) + planIdx;
                    const copy = asList(p.features_copy).slice(0, 4);
                    const monthly = p.price_monthly ?? 0;
                    const annual = p.price_annual ?? 0;
                    const displayCycle: Cycle = activeCycle === 'annual' && annual > 0
                      ? 'annual'
                      : activeCycle === 'monthly' && monthly > 0
                        ? 'monthly'
                        : annual > 0
                          ? 'annual'
                          : 'monthly';
                    const priceText = displayCycle === 'annual' ? `${rupees(annual)}/yr` : `${rupees(monthly)}/mo`;
                    const noteText = displayCycle === 'annual'
                      ? (monthly > 0
                          ? `${rupees(Math.round(annual / 12))}/mo billed yearly · save ${Math.max(0, Math.round((1 - annual / (monthly * 12)) * 100))}%`
                          : 'Billed yearly')
                      : (p.tagline ?? 'Billed monthly · cancel anytime');
                    return (
                      <OptionCard
                        key={p.id}
                        refCb={(el) => { radioRefs.current[radioIdx] = el; }}
                        selected={effective?.kind === 'plan' && effective.planId === p.id}
                        onSelect={() => selectPlan(p)}
                        onKeyDown={(e) => handleRadioKeyDown(e, radioIdx)}
                        icon={<Crown className="h-5 w-5" />}
                        title={`${p.name}${p.is_highlighted || p.slug === 'pro' ? ' · most popular' : ''}`}
                        price={priceText}
                        note={noteText}
                        points={copy.length ? copy : ['Every course and practice problem', 'Unlimited AI mentor', 'Certificates']}
                      />
                    );
                  })}
                  {!courseForSale && !plans.length && (
                    <p className="rounded-xl border p-4 text-sm text-muted-foreground">Nothing is on sale right now. Please try again later.</p>
                  )}
                </div>
              )}

              {effective?.kind === 'plan' && (
                <div className="inline-flex rounded-xl border p-1 text-sm" role="group" aria-label="Billing cycle">
                  {(['monthly', 'annual'] as Cycle[]).map((c) => {
                    const available = c === 'annual' ? annualAvailable : monthlyAvailable;
                    const selected = activeCycle === c;
                    return (
                      <button
                        key={c}
                        type="button"
                        aria-pressed={selected}
                        disabled={!available}
                        onClick={() => { setCycle(c); setCouponState(null); }}
                        className={cn(
                          'rounded-lg px-3 py-1.5 font-medium capitalize disabled:cursor-not-allowed disabled:opacity-50',
                          selected ? 'bg-primary text-primary-foreground' : 'text-muted-foreground',
                        )}
                      >
                        {c === 'annual' ? 'Yearly' : 'Monthly'}{!available ? ' (N/A)' : ''}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Summary */}
            <div className="space-y-4 border-t bg-muted/40 p-5 sm:p-6 md:border-l md:border-t-0">
              <h2 className="text-sm font-semibold">Order summary</h2>
              <dl className="space-y-1.5 text-sm">
                <div className="flex justify-between gap-2"><dt className="text-muted-foreground">
                  {effective?.kind === 'course' ? course?.title : plan ? `${plan.name} (${activeCycle === 'annual' ? 'yearly' : 'monthly'})` : '—'}
                </dt><dd className="tabular-nums">{basePrice !== null ? rupees(basePrice) : '—'}</dd></div>
                {couponState && (
                  <div className="flex justify-between gap-2 text-emerald-600"><dt>Coupon {couponState.code}</dt>
                    <dd className="tabular-nums">{couponState.discount === null ? couponState.message : `−${rupees(couponState.discount)}`}</dd></div>
                )}
                <div className="flex justify-between gap-2 border-t pt-2 font-semibold"><dt>Total</dt><dd className="tabular-nums">{total !== null ? rupees(total) : '—'}</dd></div>
                <p className="text-xs text-muted-foreground">GST included. A GST invoice is in Billing after payment.</p>
              </dl>

              {couponState ? (
                <button type="button" className="inline-flex items-center gap-1 text-xs text-muted-foreground underline" onClick={() => setCouponState(null)}>
                  <X className="h-3 w-3" />Remove coupon
                </button>
              ) : (
                <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void applyCoupon(); }}>
                  <label htmlFor="checkout-coupon" className="sr-only">Coupon code</label>
                  <input id="checkout-coupon" value={coupon} onChange={(e) => setCoupon(e.target.value)} placeholder="Coupon code" maxLength={50}
                    className="h-9 min-w-0 flex-1 rounded-lg border bg-background px-3 text-sm uppercase" />
                  <button type="submit" disabled={!coupon.trim() || checkingCoupon || !cycleAvailable} className="inline-flex h-9 items-center gap-1 rounded-lg border px-3 text-sm font-medium disabled:opacity-50">
                    {checkingCoupon ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Tag className="h-3.5 w-3.5" />}Apply
                  </button>
                </form>
              )}

              {pendingOrderId && (
                <div role="status" className="rounded-lg border border-reward/40 bg-reward/10 p-3 text-xs text-foreground space-y-2">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="h-4 w-4 shrink-0 text-reward mt-0.5" aria-hidden="true" />
                    <p>{pendingMessage || 'Your payment is being confirmed. Please don\'t pay again.'}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={checkingStatus}
                      onClick={() => void checkPendingStatus()}
                      className="rounded-lg border border-border bg-background px-2.5 py-1.5 font-semibold hover:bg-secondary disabled:opacity-50"
                    >
                      {checkingStatus ? 'Checking…' : 'Check status'}
                    </button>
                    <button
                      type="button"
                      onClick={() => { reset(); onClose(); navigate('/subscription'); }}
                      className="rounded-lg bg-primary px-2.5 py-1.5 font-semibold text-primary-foreground hover:bg-primary/90"
                    >
                      Go to Billing
                    </button>
                  </div>
                </div>
              )}

              {error && <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-2 text-xs text-destructive">{error}</p>}

              <div className="hidden md:block">{payButton}</div>
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><ShieldCheck className="h-3.5 w-3.5" />Secure payment by Razorpay. Cards, UPI, netbanking.</p>
            </div>
          </div>
        )}
        {/* Phones: the pay button stays in view at the bottom of the sheet. */}
        {!done && <div className="sticky bottom-0 border-t bg-background/95 p-4 backdrop-blur md:hidden">{payButton}</div>}
      </DialogContent>
    </Dialog>
  );
}

function OptionCard({ refCb, selected, onSelect, onKeyDown, icon, title, price, note, points }: {
  refCb?: (el: HTMLButtonElement | null) => void;
  selected: boolean;
  onSelect: () => void;
  onKeyDown?: (e: React.KeyboardEvent<HTMLButtonElement>) => void;
  icon: ReactNode;
  title: string;
  price: string;
  note?: string | null;
  points: string[];
}) {
  return (
    <button
      ref={refCb}
      type="button"
      role="radio"
      aria-checked={selected}
      tabIndex={selected ? 0 : -1}
      onClick={onSelect}
      onKeyDown={onKeyDown}
      className={cn('w-full rounded-xl border-2 p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', selected ? 'border-primary bg-primary/5' : 'border-border hover:border-primary/50')}
    >
      <div className="flex items-start gap-3">
        <span className={cn('mt-0.5 rounded-lg p-1.5', selected ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground')}>{icon}</span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <span className="font-semibold">{title}</span>
            <span className="font-bold tabular-nums">{price}</span>
          </div>
          {note && <p className="text-xs text-muted-foreground">{note}</p>}
          <ul className="mt-2 grid gap-1 text-xs text-muted-foreground sm:grid-cols-2">
            {points.map((p) => <li key={p} className="flex items-start gap-1.5"><Check className="mt-0.5 h-3 w-3 shrink-0 text-primary" />{p}</li>)}
          </ul>
        </div>
      </div>
    </button>
  );
}
