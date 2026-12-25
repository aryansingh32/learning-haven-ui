import { Request, Response } from 'express';
import { createAuthClient, supabase, supabaseAdmin } from '../../../config/database';
import { env } from '../../../config/env';
import logger from '../../../config/logger';
import { ReferralsService } from '../../billing/services/referrals.service';
import jwt from 'jsonwebtoken';
import { sessionClaims } from '../services/accountHelpers';
import { markSessionsRevoked } from '../services/sessionGuard';
import { AccountEvents } from '../services/account.service';
import {
  ok,
  created,
  badRequest,
  unauthorized,
  serverError,
} from '../../../utils/api-response';

export const signup = async (req: Request, res: Response) => {
    const { email, password, full_name, referral_code } = req.body;

    // Validation now handled by Zod middleware; this is a safety net
    if (!email || !password || !full_name) {
        return badRequest(res, 'Missing required fields: email, password, full_name');
    }

    try {
        const { data, error } = await createAuthClient().auth.signUp({
            email,
            password,
            options: {
                data: {
                    full_name,
                },
            },
        });

        if (error) {
            logger.warn(`Signup failed for ${email}: ${error.message}`);
            return badRequest(res, error.message);
        }

        if (data.user) {
            // Create user profile in public.users table
            // Note: If using triggers, this might be redundant or cause conflict if not handled.
            // But based on the migration file, there is NO trigger on auth.users -> public.users.
            // So we MUST do it manually here.

            const { error: profileError } = await supabase
                .from('users')
                .insert([
                    {
                        id: data.user.id,
                        email: data.user.email,
                        full_name: full_name,
                        // other fields have defaults
                    },
                ]);

            if (profileError) {
                logger.error(`Failed to create user profile for ${data.user.id}: ${profileError.message}`);
                return serverError(res);
            }

            if (referral_code) {
                try {
                    await ReferralsService.applyReferralCode(data.user.id, referral_code, req.ip);
                } catch (refError) {
                    logger.warn(`Failed to apply referral code during signup for ${data.user.id}:`, refError);
                }
            }
        }

        return created(res, { message: 'User created successfully', user: data.user, session: data.session });
    } catch (err: unknown) {
        logger.error('Signup error', err);
        return serverError(res);
    }
};

export const signin = async (req: Request, res: Response) => {
    const { email, password } = req.body;

    // Validation now handled by Zod middleware; this is a safety net
    if (!email || !password) {
        return badRequest(res, 'Missing email or password');
    }

    try {
        const { data, error } = await createAuthClient().auth.signInWithPassword({
            email,
            password,
        });

        if (error) {
            logger.warn(`Signin failed for ${email}: ${error.message}`);
            return unauthorized(res, error.message);
        }

        return ok(res, { session: data.session, user: data.user });
    } catch (err: unknown) {
        logger.error('Signin error', err);
        return serverError(res);
    }
};

export const refreshSession = async (req: Request, res: Response) => {
    const refresh_token = req.body?.refresh_token;

    if (!refresh_token || typeof refresh_token !== 'string') {
        return badRequest(res, 'refresh_token is required');
    }

    try {
        const { data, error } = await createAuthClient().auth.refreshSession({ refresh_token });

        if (error || !data.session?.access_token) {
            logger.warn(`Session refresh failed: ${error?.message || 'no session'}`);
            return unauthorized(res, error?.message || 'Failed to refresh session');
        }

        return ok(res, {
            session: {
                access_token: data.session.access_token,
                refresh_token: data.session.refresh_token,
                expires_in: data.session.expires_in,
                expires_at: data.session.expires_at,
            },
        });
    } catch (err: unknown) {
        logger.error('Refresh session error', err);
        return serverError(res);
    }
};

export const signout = async (req: Request, res: Response) => {
    const token = req.headers.authorization?.replace(/^Bearer\s+/i, '');
    if (!token) return badRequest(res, 'No token provided');

    // Revoke this user's own session (the token they sent), not the server's.
    const { error } = await supabaseAdmin.auth.admin.signOut(token, 'local');

    if (error) {
        return serverError(res);
    }

    // Supabase accepted the token, so its claims are genuine: log the sign-out and
    // stop the API accepting this session's access token for the rest of its life.
    const payload = jwt.decode(token) as Record<string, any> | null;
    const session = sessionClaims(payload);
    if (session.sessionId) await markSessionsRevoked([session.sessionId]);
    if (typeof payload?.sub === 'string') {
        await AccountEvents.record(payload.sub, 'sign_out', { ip: req.ip ?? null, userAgent: req.get?.('user-agent') ?? null, sessionId: session.sessionId });
    }

    return ok(res, { message: 'Signed out successfully' });
};

export const forgotPassword = async (req: Request, res: Response) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const frontendUrl = (env.FRONTEND_URL || 'http://localhost:5173').replace(/\/$/, '');

    try {
        const { error } = await createAuthClient().auth.resetPasswordForEmail(email, {
            redirectTo: `${frontendUrl}/reset-password`,
        });
        if (error) {
            logger.warn(`Forgot password request failed: ${error.message}`);
        }
    } catch (err: unknown) {
        logger.warn('Forgot password error', err);
    }

    // Always return sent: true to prevent account enumeration.
    return ok(res, { sent: true });
};
