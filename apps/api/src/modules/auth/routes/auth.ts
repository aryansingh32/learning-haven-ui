import { Router } from 'express';
import { z } from 'zod';
import { signup, signin, signout, refreshSession, forgotPassword } from '../controllers/auth.controller';
import { phoneSendOtp, phoneVerifyOtp, phoneCompleteProfile } from '../controllers/auth-phone.controller';
import { validate } from '../../../middleware/validate';
import { signupGate } from '../../../middleware/controlGates';
import { authRateLimit, authIpCeiling, otpRateLimit, writeRateLimit } from '../../../middleware/rateLimit';
import { AccountController } from '../controllers/account.controller';

const router = Router();

// ── Zod schemas ─────────────────────────────────────────
const signupSchema = z.object({
  email: z.string().email('Invalid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  full_name: z.string().min(1, 'Full name is required').max(100),
  referral_code: z.string().optional(),
});

const signinSchema = z.object({
  email: z.string().email('Invalid email address'),
  password: z.string().min(1, 'Password is required'),
});

const refreshSchema = z.object({
  refresh_token: z.string().min(1, 'refresh_token is required'),
});

const forgotPasswordSchema = z.object({
  email: z.string().email('Invalid email address'),
});

// ── Routes ──────────────────────────────────────────────
router.post('/signup', signupGate, authIpCeiling, authRateLimit, validate(signupSchema), signup);
router.post('/signin', authIpCeiling, authRateLimit, validate(signinSchema), signin);
router.post('/forgot-password', authIpCeiling, authRateLimit, validate(forgotPasswordSchema), forgotPassword);
router.post('/refresh', authIpCeiling, writeRateLimit, validate(refreshSchema), refreshSession);
router.post('/signout', authIpCeiling, writeRateLimit, signout);
// Resend the confirmation email to someone who can't sign in until they confirm.
router.post('/resend-verification', authIpCeiling, authRateLimit, AccountController.resendPublic);

// Phone OTP Auth Routes (MSG91)
router.post('/phone-send-otp', otpRateLimit, phoneSendOtp);
router.post('/phone-verify-otp', otpRateLimit, phoneVerifyOtp);
router.post('/phone-complete-profile', signupGate, phoneCompleteProfile);

export default router;
