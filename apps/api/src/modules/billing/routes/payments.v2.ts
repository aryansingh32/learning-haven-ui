import { Router } from 'express';
import { requireVerifiedEmail } from '../../../middleware/requireVerifiedEmail';
import { PaymentsV2Controller } from '../controllers/payments.v2.controller';
import { authenticateUser } from '../../../middleware/auth';
import { validate } from '../../../middleware/validate';
import { webhookRateLimit, writeRateLimit } from '../../../middleware/rateLimit';
import { z } from 'zod';

const router = Router();

// Zod schemas (inline for brevity, better in validators.ts)
const createOrderV2Schema = z.object({
  body: z.object({
    plan_id: z.string().uuid(),
    billing_cycle: z.enum(['monthly', 'annual', 'lifetime', 'one_time']),
    coupon_code: z.string().max(50).optional(),
    // A plan order is priced from the plan alone, so it must never name something else to unlock.
    // Courses and bundles have their own routes, which price the thing being bought.
    resource_type: z.never().optional(),
    resource_id: z.never().optional(),
    course_id: z.never().optional(),
  }),
});

const verifyPaymentV2Schema = z.object({
  body: z.object({
    razorpay_order_id: z.string().min(1),
    razorpay_payment_id: z.string().min(1),
    razorpay_signature: z.string().min(1),
  }),
});

const validateCouponSchema = z.object({
  body: z.object({
    code: z.string().min(1).max(50),
    plan_slug: z.string().optional(),
    billing_cycle: z.enum(['monthly', 'annual', 'lifetime', 'one_time']).optional(),
  }),
});

const createCourseOrderSchema = z.object({
  body: z.object({
    course_id: z.string().uuid(),
    coupon_code: z.string().max(50).optional(),
  }),
});

const createBundleOrderSchema = z.object({
  body: z.object({
    bundle_id: z.string().uuid(),
    coupon_code: z.string().max(50).optional(),
  }),
});

const cancelSubscriptionSchema = z.object({
  body: z.object({
    reason: z.string().max(500).optional(),
  }),
});

// Routes
router.get('/plans', PaymentsV2Controller.getPlans);

router.get('/subscription', authenticateUser, PaymentsV2Controller.getCurrentSubscription);

router.post(
  '/create-order',
  authenticateUser,
  requireVerifiedEmail,
  writeRateLimit,
  validate(createOrderV2Schema),
  PaymentsV2Controller.createOrder
);

router.post(
  '/create-course-order',
  authenticateUser,
  requireVerifiedEmail,
  writeRateLimit,
  validate(createCourseOrderSchema),
  PaymentsV2Controller.createCourseOrder
);

router.post(
  '/create-bundle-order',
  authenticateUser,
  requireVerifiedEmail,
  writeRateLimit,
  validate(createBundleOrderSchema),
  PaymentsV2Controller.createBundleOrder
);

router.post(
  '/verify',
  authenticateUser,
  writeRateLimit,
  validate(verifyPaymentV2Schema),
  PaymentsV2Controller.verifyPayment
);

router.post('/webhook', webhookRateLimit, PaymentsV2Controller.handleWebhook);

router.post(
  '/validate-coupon',
  authenticateUser,
  validate(validateCouponSchema),
  PaymentsV2Controller.validateCoupon
);

router.post(
  '/cancel-subscription',
  authenticateUser,
  validate(cancelSubscriptionSchema),
  PaymentsV2Controller.cancelSubscription
);

router.get('/orders/:razorpayOrderId/status', authenticateUser, PaymentsV2Controller.getOrderStatus);
router.get('/history', authenticateUser, PaymentsV2Controller.getPaymentHistory);
router.get('/invoices/:paymentId', authenticateUser, PaymentsV2Controller.getInvoice);
router.get('/billing-profile', authenticateUser, PaymentsV2Controller.getBillingProfile);
router.put('/billing-profile', authenticateUser, PaymentsV2Controller.saveBillingProfile);

export default router;
