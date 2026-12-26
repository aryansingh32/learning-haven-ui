import { Request, Response } from 'express';
import { createAuthClient, supabase } from '../../../config/database';
import logger from '../../../config/logger';
import { isBanned } from '../services/banGuard';
import crypto from 'crypto';
import axios from 'axios';
import { v4 as uuidv4 } from 'uuid';

/**
 * NOTE: Phone OTP sessions are minted through Supabase Auth (admin.generateLink
 * magiclink -> verifyOtp) so tokens are genuine Supabase JWTs accepted by
 * middleware/auth.ts (JWKS/ES256 or HS256) and RLS in all environments.
 * Never sign tokens locally with JWT_SECRET — middleware/auth.ts rejects local
 * JWTs in production. For native SMS OTP without magiclink exchange, configure
 * Supabase Phone Auth provider (e.g. Twilio/MSG91 Send SMS hook) in Supabase.
 */

const PHONE_RE = /^[6-9]\d{9}$/;
const OTP_RE = /^\d{6}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const MSG91_API_KEY = process.env.MSG91_API_KEY;
const MSG91_TEMPLATE_ID = process.env.MSG91_TEMPLATE_ID;

class ConfigMissingError extends Error {
    statusCode = 503;
    constructor(message: string) {
        super(message);
        this.name = 'ConfigMissingError';
    }
}

function getOtpSalt(): string {
    const salt = process.env.OTP_SALT;
    if (!salt) {
        throw new ConfigMissingError('Phone OTP service is not configured (OTP_SALT is missing)');
    }
    return salt;
}

function generateOtpHash(phone: string, otp: string): string {
    const salt = getOtpSalt();
    return crypto.createHash('sha256').update(`${phone}:${otp}:${salt}`).digest('hex');
}

async function mintSupabaseSession(email: string): Promise<{ access_token: string; refresh_token: string }> {
    if (!email) {
        throw new ConfigMissingError('Supabase session requires an email or configured Supabase Phone Auth provider');
    }
    const { data: linkData, error: linkError } = await supabase.auth.admin.generateLink({
        type: 'magiclink',
        email,
    });
    const hashedToken = linkData?.properties?.hashed_token;
    if (linkError || !hashedToken) {
        logger.error('Failed to generate Supabase magiclink token for phone auth', { error: linkError?.message });
        throw new ConfigMissingError('Could not create Supabase session; verify Supabase Auth configuration');
    }
    const authClient = createAuthClient();
    const { data: sessionData, error: verifyError } = await authClient.auth.verifyOtp({
        token_hash: hashedToken,
        type: 'magiclink',
    });
    if (verifyError || !sessionData?.session?.access_token) {
        logger.error('Failed to exchange magiclink token for Supabase session', { error: verifyError?.message });
        throw new ConfigMissingError('Could not create Supabase session; verify Supabase Auth configuration');
    }
    return {
        access_token: sessionData.session.access_token,
        refresh_token: sessionData.session.refresh_token,
    };
}

export const phoneSendOtp = async (req: Request, res: Response) => {
    const { phone } = req.body ?? {};

    if (typeof phone !== 'string' || !PHONE_RE.test(phone)) {
        return res.status(400).json({ error: 'Invalid 10-digit Indian phone number' });
    }

    try {
        // Fail closed before storing OTP records when OTP_SALT is unset.
        const otp = crypto.randomInt(100000, 1000000).toString();
        const otpHash = generateOtpHash(phone, otp);

        // 1. Rate limit check: max 3 per hour
        const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
        const { data: attempts, count, error: countError } = await supabase
            .from('otp_verifications')
            .select('id', { count: 'exact' })
            .eq('phone', phone)
            .gte('created_at', oneHourAgo);

        if (countError) throw countError;

        const attemptCount = count ?? attempts?.length ?? 0;

        if (attemptCount >= 3) {
            return res.status(429).json({ error: 'Too many attempts. Wait 1 hour.' });
        }

        // 2. Store hashed OTP in DB
        const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();
        const { error: insertError } = await supabase
            .from('otp_verifications')
            .insert([{ phone, otp_hash: otpHash, expires_at: expiresAt }]);

        if (insertError) throw insertError;

        // 3. Send via MSG91 or log in non-production only
        if (!MSG91_API_KEY) {
            if (process.env.NODE_ENV === 'production') {
                logger.error('MSG91_API_KEY is missing in production; refusing phone OTP send');
                await supabase.from('otp_verifications').delete().eq('phone', phone).eq('otp_hash', otpHash);
                return res.status(503).json({ error: 'SMS service is temporarily unavailable' });
            }
            logger.info(`[DEV] Phone: ${phone}, OTP: ${otp}`);
        } else {
            try {
                await axios.post('https://api.msg91.com/api/v5/otp', null, {
                    params: {
                        authkey: MSG91_API_KEY,
                        mobile: `91${phone}`,
                        otp: otp,
                        template_id: MSG91_TEMPLATE_ID
                    }
                });
            } catch (msgErr: any) {
                logger.error(`MSG91 Send Error: ${msgErr.message}`);
                return res.status(500).json({ error: 'Failed to send SMS' });
            }
        }

        return res.json({ success: true, expires_in: 300 });
    } catch (err: any) {
        if (err instanceof ConfigMissingError) {
            return res.status(503).json({ error: err.message });
        }
        logger.error('phoneSendOtp error:', err);
        return res.status(500).json({ error: 'Internal server error' });
    }
};

export const phoneVerifyOtp = async (req: Request, res: Response) => {
    const { phone, otp } = req.body ?? {};

    if (typeof phone !== 'string' || typeof otp !== 'string' || !PHONE_RE.test(phone) || !OTP_RE.test(otp)) {
        return res.status(400).json({ error: 'Invalid phone number or OTP format' });
    }

    try {
        const incomingHash = generateOtpHash(phone, otp);

        // 1. Find latest unverified OTP
        const { data: records, error } = await supabase
            .from('otp_verifications')
            .select('*')
            .eq('phone', phone)
            .eq('verified', false)
            .gte('expires_at', new Date().toISOString())
            .order('created_at', { ascending: false })
            .limit(1);

        if (error || !records || records.length === 0) {
            return res.status(400).json({ error: 'Invalid or expired OTP' });
        }

        const record = records[0];

        // 2. Compare hash in constant time, and increment attempts atomically to prevent race bypass
        const expectedBuf = Buffer.from(String(record.otp_hash || ''), 'hex');
        const incomingBuf = Buffer.from(incomingHash, 'hex');
        const isMatch = expectedBuf.length === incomingBuf.length && crypto.timingSafeEqual(expectedBuf, incomingBuf);
        if (!isMatch) {
            const { data: bump } = await supabase
                .from('otp_verifications')
                .update({ attempts: record.attempts + 1 })
                .eq('id', record.id)
                .eq('attempts', record.attempts)
                .lt('attempts', 3)
                .select('attempts')
                .maybeSingle();
            if (!bump || bump.attempts >= 3) {
                await supabase.from('otp_verifications').delete().eq('id', record.id);
                return res.status(429).json({ error: 'Maximum attempts reached. Request a new OTP.' });
            }
            return res.status(400).json({ error: 'Incorrect OTP', attempts_left: Math.max(0, 3 - bump.attempts) });
        }

        // 3. Look up existing user BEFORE claiming the OTP so errors/ineligible accounts don't burn it
        const { data: user, error: userError } = await supabase
            .from('users')
            .select('*')
            .eq('phone', phone)
            .maybeSingle();

        if (userError) {
            logger.error('phoneVerifyOtp user lookup error:', userError);
            return res.status(500).json({ error: 'Failed to look up account' });
        }

        if (user) {
            if (!user.email) {
                return res.status(503).json({
                    error: 'Supabase session requires an email or configured Supabase Phone Auth provider',
                });
            }
            if (user.is_banned === true || (await isBanned(user.id))) {
                return res.status(403).json({
                    error: 'This account is suspended. Contact support if you think this is a mistake.',
                });
            }

            // Defense-in-depth against pre-existing unverified public.users.phone values:
            // require Supabase Auth to confirm ownership of the matching phone number.
            const { data: authLookup, error: authLookupErr } = await supabase.auth.admin.getUserById(user.id);
            if (authLookupErr || !authLookup?.user) {
                logger.error('phoneVerifyOtp failed to check Supabase Auth phone confirmation', {
                    userId: user.id,
                    error: authLookupErr?.message,
                });
                return res.status(503).json({ error: 'Unable to verify phone ownership right now' });
            }
            const authPhoneDigits = String(authLookup.user.phone ?? '').replace(/\D/g, '');
            const matchesAuthPhone = authPhoneDigits === phone || authPhoneDigits === `91${phone}`;
            if (!authLookup.user.phone_confirmed_at || !matchesAuthPhone) {
                return res.status(403).json({
                    error: 'This phone number is not verified for sign-in. Sign in with email instead.',
                });
            }
        }

        // 4. Atomically claim the OTP so concurrent requests cannot replay it
        const { data: claimed, error: claimError } = await supabase
            .from('otp_verifications')
            .update({ verified: true })
            .eq('id', record.id)
            .eq('verified', false)
            .select('id')
            .maybeSingle();

        if (claimError || !claimed) {
            return res.status(400).json({ error: 'Invalid or expired OTP' });
        }

        if (user) {
            const session = await mintSupabaseSession(user.email);
            try {
                const { error: delErr } = await supabase
                    .from('otp_verifications')
                    .delete()
                    .eq('id', record.id);
                if (delErr) {
                    logger.warn('Failed to delete consumed OTP row after session creation', { error: delErr.message });
                }
            } catch (delErr) {
                logger.warn('Failed to delete consumed OTP row after session creation', { error: delErr });
            }

            return res.json({
                isNewUser: false,
                token: session.access_token,
                refresh_token: session.refresh_token,
                user: {
                    id: user.id,
                    email: user.email,
                    full_name: user.full_name,
                    phone: user.phone
                }
            });
        } else {
            return res.json({ isNewUser: true, phone, verification_id: record.id });
        }
    } catch (err: any) {
        if (err instanceof ConfigMissingError) {
            return res.status(503).json({ error: err.message });
        }
        logger.error('phoneVerifyOtp error:', err);
        return res.status(500).json({ error: 'Internal server error' });
    }
};

export const phoneCompleteProfile = async (req: Request, res: Response) => {
    const { phone, verification_id, name, college_name, year, onboarding_answers } = req.body ?? {};

    if (typeof phone !== 'string' || !PHONE_RE.test(phone)) {
        return res.status(400).json({ error: 'Invalid Indian mobile number' });
    }
    if (typeof verification_id !== 'string' || !UUID_RE.test(verification_id)) {
        return res.status(400).json({ error: 'Invalid verification_id' });
    }
    const trimmedName = typeof name === 'string' ? name.trim() : '';
    if (!trimmedName || trimmedName.length > 120) {
        return res.status(400).json({ error: 'Name is required and must be 120 characters or fewer' });
    }

    try {
        // Verify that this phone was actually verified recently and atomically consume the row.
        const { data: verifyRecord } = await supabase
            .from('otp_verifications')
            .delete()
            .eq('id', verification_id)
            .eq('phone', phone)
            .eq('verified', true)
            .gte('expires_at', new Date().toISOString())
            .select('*')
            .maybeSingle();

        if (!verifyRecord) {
            return res.status(401).json({ error: 'Phone verification failed or expired' });
        }

        const pseudoEmail = `${phone}@dsaos.in`;
        const autoPassword = uuidv4();

        // 1. Create user in Supabase Auth
        const { data: authData, error: authError } = await supabase.auth.admin.createUser({
            phone,
            email: pseudoEmail,
            password: autoPassword,
            email_confirm: true,
            phone_confirm: true,
            user_metadata: { full_name: trimmedName }
        });

        if (authError) {
            logger.error('Supabase auth.admin.createUser error:', authError);
            return res.status(400).json({ error: authError.message });
        }

        const userId = authData.user.id;

        // 2. Insert into public.users
        const { error: profileError } = await supabase
            .from('users')
            .insert([{
                id: userId,
                phone,
                email: pseudoEmail,
                full_name: trimmedName,
                college_name: typeof college_name === 'string' ? college_name : null,
                year_of_study: typeof year === 'string' || typeof year === 'number' ? year : null,
                onboarding_answers: onboarding_answers || null
            }]);

        if (profileError) {
            logger.error('Error inserting into public.users:', profileError);
            await supabase.auth.admin.deleteUser(userId).catch((cleanupErr) => {
                logger.error('Failed to roll back auth user after profile insert failure:', cleanupErr);
            });
            return res.status(500).json({ error: 'Failed to create user profile' });
        }

        // 3. Mint genuine Supabase session (never sign locally with JWT_SECRET); roll back both rows if it fails
        let session: { access_token: string; refresh_token: string };
        try {
            session = await mintSupabaseSession(pseudoEmail);
        } catch (sessionErr) {
            try {
                await supabase.from('users').delete().eq('id', userId);
            } catch (cleanupErr) {
                logger.error('Failed to roll back public.users row after session creation failure:', cleanupErr);
            }
            try {
                await supabase.auth.admin.deleteUser(userId);
            } catch (cleanupErr) {
                logger.error('Failed to roll back auth user after session creation failure:', cleanupErr);
            }
            throw sessionErr;
        }

        return res.status(201).json({
            token: session.access_token,
            refresh_token: session.refresh_token,
            user: {
                id: userId,
                email: pseudoEmail,
                full_name: trimmedName,
                phone
            }
        });

    } catch (err: any) {
        if (err instanceof ConfigMissingError) {
            return res.status(503).json({ error: err.message });
        }
        logger.error('phoneCompleteProfile error:', err);
        return res.status(500).json({ error: 'Internal server error' });
    }
};
