import { Response } from 'express';
import { AuthRequest } from '../../middleware/auth';
import { fail, ok } from './http';
import { pool, supabase } from '../../config/database';
import { calculateGST } from '../../utils/plans';
import logger from '../../config/logger';
import razorpay, { verifyPaymentSignature } from '../../config/razorpay';
import { ReferralsService } from '../billing/services/referrals.service';
import { sendApprenticeshipWelcomeEmail } from '../communication/services/email.service';

async function validateCoupon(programId: string, couponCode?: string, userId?: string) {
  if (!couponCode) {
    return { coupon: null, discountAmount: 0 };
  }

  const { data: coupon, error } = await supabase
    .from('apprenticeship_coupons')
    .select('*')
    .eq('code', couponCode.trim().toUpperCase())
    .eq('is_active', true)
    .maybeSingle();

  if (error) throw error;
  if (!coupon) {
    throw new Error('Invalid coupon code');
  }

  if (coupon.program_id && coupon.program_id !== programId) {
    throw new Error('Coupon does not apply to this program');
  }

  if (coupon.valid_from && new Date(coupon.valid_from) > new Date()) {
    throw new Error('Coupon is not active yet');
  }

  if (coupon.valid_until && new Date(coupon.valid_until) < new Date()) {
    throw new Error('Coupon has expired');
  }

  if (coupon.max_uses && coupon.uses_count >= coupon.max_uses) {
    throw new Error('Coupon usage limit reached');
  }

  if (userId) {
    const { data: existing } = await supabase
      .from('apprenticeship_enrollments')
      .select('id')
      .eq('user_id', userId)
      .eq('referral_code', coupon.code);

    if ((existing || []).length >= (coupon.per_user_limit || 1)) {
      throw new Error('Coupon already used');
    }
  }

  return { coupon, discountAmount: 0 };
}

function computeDiscount(price: number, coupon: any) {
  if (!coupon) return 0;
  if (coupon.discount_type === 'fixed') return Math.min(price, coupon.discount_value || 0);
  return Math.min(price, Math.round(price * ((coupon.discount_value || 0) / 100)));
}

/**
 * Spends one apprenticeship payment on one enrollment. The order must be the caller's own,
 * created by createOrder for this program, and not used before. All or nothing.
 */
async function createPaidEnrollment(input: {
  userId: string;
  programId: string;
  paymentId: string;
  orderId: string;
  signature: string;
}) {
  const { userId, programId, paymentId, orderId, signature } = input;
  const rejected = (status: number, error: string, code: string) => ({ status, error, code });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const abort = async (status: number, error: string, code: string) => {
      await client.query('ROLLBACK');
      return rejected(status, error, code);
    };

    const payment = (await client.query(
      `SELECT id, plan_id, status, metadata FROM public.payments
        WHERE razorpay_order_id = $1 AND user_id = $2 FOR UPDATE`,
      [orderId, userId],
    )).rows[0];

    // 'captured' is allowed: the Razorpay webhook may get here before the browser does.
    if (
      !payment ||
      payment.plan_id ||
      payment.metadata?.type !== 'apprenticeship' ||
      payment.metadata?.program_id !== programId ||
      payment.status === 'refunded'
    ) {
      return await abort(400, 'This payment is not valid for this program', 'E_ENROLL_402');
    }

    const existing = (await client.query(
      `SELECT * FROM public.apprenticeship_enrollments WHERE user_id = $1 AND program_id = $2`,
      [userId, programId],
    )).rows[0];
    if (existing) {
      await client.query('COMMIT');
      return { alreadyEnrolled: true as const, enrollment: existing };
    }

    const used = await client.query(
      `SELECT 1 FROM public.apprenticeship_enrollments WHERE payment_id = $1`,
      [payment.id],
    );
    if (used.rows.length > 0) {
      return await abort(409, 'This payment has already been used', 'E_ENROLL_403');
    }

    const program = (await client.query(
      `SELECT id, title, duration_days FROM public.apprenticeship_programs WHERE id = $1`,
      [programId],
    )).rows[0];
    if (!program) return await abort(404, 'Program not found', 'E_ENROLL_404');

    await client.query(
      `UPDATE public.payments SET status = 'captured', razorpay_payment_id = $1,
              razorpay_signature = $2, updated_at = NOW() WHERE id = $3`,
      [paymentId, signature, payment.id],
    );

    const projects = (await client.query(
      `SELECT id FROM public.apprenticeship_projects
        WHERE program_id = $1 AND is_active = true ORDER BY sort_order ASC`,
      [programId],
    )).rows;

    const enrolledAt = new Date();
    const expiresAt = new Date(enrolledAt.getTime() + (program.duration_days || 0) * 24 * 60 * 60 * 1000);

    const enrollment = (await client.query(
      `INSERT INTO public.apprenticeship_enrollments (
         user_id, program_id, payment_id, referral_code, learning_path, enrolled_at, expires_at,
         current_project_number, completed_projects, total_projects, progress_percentage, status
       ) VALUES ($1, $2, $3, $4, 'traditional', $5, $6, 1, 0, $7, 0, 'active') RETURNING *`,
      [userId, programId, payment.id, payment.metadata.coupon_code || null, enrolledAt, expiresAt, projects.length],
    )).rows[0];

    for (const [index, project] of projects.entries()) {
      await client.query(
        `INSERT INTO public.apprenticeship_project_progress (enrollment_id, project_id, user_id, status)
         VALUES ($1, $2, $3, $4)`,
        [enrollment.id, project.id, userId, index === 0 ? 'available' : 'locked'],
      );
    }

    await client.query(
      `UPDATE public.apprenticeship_programs SET enrolled_count = COALESCE(enrolled_count, 0) + 1 WHERE id = $1`,
      [programId],
    );

    await client.query('COMMIT');
    return { alreadyEnrolled: false as const, enrollment, program };
  } catch (error: any) {
    await client.query('ROLLBACK');
    // Unique (user, program) or payment_id: another request got there first.
    if (error?.code === '23505') return rejected(409, 'Enrollment already in progress or completed', 'E_ENROLL_409');
    throw error;
  } finally {
    client.release();
  }
}

export class EnrollmentController {
  static async createOrder(req: AuthRequest, res: Response) {
    try {
      const userId = req.user?.id;
      const { programId, couponCode } = req.body;

      if (!programId) {
        return res.status(400).json(fail('programId is required', 'E_ENROLL_400'));
      }

      const { data: program, error: programError } = await supabase
        .from('apprenticeship_programs')
        .select('*')
        .eq('id', programId)
        .eq('status', 'active')
        .maybeSingle();

      if (programError) throw programError;
      if (!program) {
        return res.status(404).json(fail('Program not found', 'E_ENROLL_404'));
      }

      const { data: existingEnrollment } = await supabase
        .from('apprenticeship_enrollments')
        .select('id')
        .eq('user_id', userId)
        .eq('program_id', programId)
        .maybeSingle();

      if (existingEnrollment) {
        return res.status(409).json(fail('Already enrolled in this program', 'E_ENROLL_409'));
      }

      if (program.max_enrollments && (program.enrolled_count || 0) >= program.max_enrollments) {
        return res.status(410).json(fail('Program is full', 'E_ENROLL_002'));
      }

      const { coupon } = await validateCoupon(programId, couponCode, userId);
      const discountAmount = computeDiscount(program.price_inr, coupon);
      const finalAmount = Math.max(0, program.price_inr - discountAmount);

      const order = await razorpay.orders.create({
        amount: finalAmount,
        currency: 'INR',
        receipt: `appr_${programId.slice(0, 8)}_${Date.now()}`,
        notes: {
          user_id: userId,
          program_id: programId,
          program_title: program.title,
          coupon_code: coupon?.code || '',
        },
      });

      // enroll() trusts this row to say who paid, for which program, and how much,
      // so a failure to write it must fail the checkout.
      await pool.query(
        `INSERT INTO public.payments (
           user_id, plan_id, amount, discount_amount, tax_amount, final_amount,
           currency, status, razorpay_order_id, coupon_code, billing_cycle, description, metadata
         ) VALUES ($1, NULL, $2, $3, $4, $5, 'INR', 'created', $6, $7, 'one_time', $8, $9)`,
        [
          userId, program.price_inr, discountAmount, calculateGST(finalAmount).gst_amount, finalAmount,
          order.id, coupon?.code || null, `${program.title} Apprenticeship`,
          {
            type: 'apprenticeship',
            program_id: programId,
            resource_type: 'apprenticeship_program',
            resource_id: programId,
            original_amount: program.price_inr,
            discount_amount: discountAmount,
            coupon_code: coupon?.code || null,
          },
        ],
      );

      res.json(ok({
        order_id: order.id,
        amount: finalAmount,
        currency: 'INR',
        original_amount: program.price_inr,
        discount_amount: discountAmount,
        razorpay_key: process.env.RAZORPAY_KEY_ID,
      }));
    } catch (error: any) {
      logger.error('Error creating apprenticeship order:', error);
      res.status(500).json(fail(error.message || 'Failed to create order', 'E_ENROLL_500'));
    }
  }

  static async enroll(req: AuthRequest, res: Response) {
    try {
      const userId = req.user!.id;
      const { programId, paymentId, orderId, signature, referralCode } = req.body;

      if (!programId || !paymentId || !orderId || !signature) {
        return res.status(400).json(fail('programId, paymentId, orderId and signature are required', 'E_ENROLL_400'));
      }

      const isValid = verifyPaymentSignature(orderId, paymentId, signature);
      if (!isValid) {
        return res.status(400).json(fail('Payment verification failed', 'E_ENROLL_401'));
      }

      const result = await createPaidEnrollment({ userId, programId, paymentId, orderId, signature });
      if ('error' in result) {
        return res.status(result.status).json(fail(result.error, result.code));
      }
      if (result.alreadyEnrolled) {
        return res.json(ok({ enrollment: result.enrollment, alreadyEnrolled: true }));
      }
      const { enrollment, program } = result;

      if (referralCode) {
        try {
          await ReferralsService.applyReferralCode(userId, referralCode, req.ip);
        } catch (referralError: any) {
          logger.warn('Failed to apply apprenticeship referral code', referralError);
        }
      }

      // The enrollment is committed; a mail problem must not report it as failed.
      try {
        const { data: user } = await supabase
          .from('users')
          .select('full_name, email')
          .eq('id', userId)
          .maybeSingle();

        if (user?.email) {
          await sendApprenticeshipWelcomeEmail({
            to: user.email,
            name: user.full_name || 'Student',
            programTitle: program.title,
            discordInviteLink: process.env.APPRENTICESHIP_DISCORD_INVITE || null,
          });
        }
      } catch (mailError) {
        logger.warn('Failed to send apprenticeship welcome email', mailError);
      }

      res.status(201).json(ok({
        enrollment,
        discord_invite_link: process.env.APPRENTICESHIP_DISCORD_INVITE || null,
      }));
    } catch (error: any) {
      logger.error('Error enrolling in apprenticeship:', error);
      res.status(500).json(fail('Failed to create enrollment', 'E_ENROLL_501'));
    }
  }
}
