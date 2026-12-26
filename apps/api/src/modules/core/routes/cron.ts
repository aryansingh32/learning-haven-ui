import { Router } from 'express';
import { timingSafeEqual } from 'crypto';
import { pool, supabase } from '../../../config/database';
import logger from '../../../config/logger';
import { WhatsAppService } from '../../communication/services/whatsapp.service';
import { AchievementsService } from '../../auth/services/achievements.service';

const router = Router();

/** Constant-time comparison, so the secret can't be guessed from response timing. */
const sameSecret = (given: unknown, expected: string | undefined): boolean => {
    if (!expected || typeof given !== 'string') return false;
    const a = Buffer.from(given);
    const b = Buffer.from(expected);
    return a.length === b.length && timingSafeEqual(a, b);
};

const verifyCronSecret = (req: any, res: any): boolean => {
    if (!sameSecret(req.headers['x-cron-secret'], process.env.CRON_SECRET)) {
        res.status(401).json({ error: 'Unauthorized' });
        return false;
    }
    return true;
};

/**
 * @route   POST /api/cron/replenish-tokens
 * @desc    Monthly cron to replenish skip tokens based on plan
 * @access  Secured via x-cron-secret header
 */
router.post('/replenish-tokens', async (req, res) => {
    try {
        if (!sameSecret(req.headers['x-cron-secret'], process.env.CRON_SECRET)) {
            return res.status(401).json({ error: 'Unauthorized' });
        }

        const plans: Array<{ plan: string; tokens: number }> = [
            { plan: 'free', tokens: 0 },
            { plan: 'basic', tokens: 2 },
            { plan: 'standard', tokens: 4 },
            { plan: 'pro', tokens: 10 },
        ];

        for (const { plan, tokens } of plans) {
            const { error } = await supabase
                .from('users')
                .update({ skip_tokens_remaining: tokens })
                .eq('current_plan', plan);

            if (error) {
                throw error;
            }
        }

        return res.json({ success: true });
    } catch (error: any) {
        logger.error('Replenish tokens cron error:', { error });
        return res.status(500).json({ error: error.message || 'Failed to replenish tokens' });
    }
});

/**
 * @route   GET /api/cron/expire-jobs
 * @desc    Daily cron to expire jobs that have passed their deadline
 * @access  Secured via x-cron-secret header
 */
router.get('/expire-jobs', async (req, res) => {
    try {
        if (!sameSecret(req.headers['x-cron-secret'], process.env.CRON_SECRET)) {
            return res.status(401).json({ error: 'Unauthorized' });
        }

        const { error, count } = await supabase
            .from('job_alerts')
            .update({ is_active: false })
            .lt('deadline', new Date().toISOString())
            .not('deadline', 'is', null)
            .eq('is_active', true)
            .select();

        if (error) throw error;

        return res.json({ success: true, expiredCount: count || 0 });
    } catch (error: any) {
        logger.error('Expire jobs cron error:', { error });
        return res.status(500).json({ error: error.message || 'Failed to expire jobs' });
    }
});

/**
 * @route   POST /api/cron/whatsapp-morning
 * @desc    8 AM: Send personalized morning task reminder to all opted-in users
 * @access  Secured via x-cron-secret header
 */
router.post('/whatsapp-morning', async (req, res) => {
    if (!verifyCronSecret(req, res)) return;
    res.json({ success: true, message: 'Morning reminders queued' });
    await WhatsAppService.sendMorningReminders();
});

/**
 * @route   POST /api/cron/whatsapp-jobs
 * @desc    2 PM: Send afternoon job alert to all opted-in users
 * @access  Secured via x-cron-secret header
 */
router.post('/whatsapp-jobs', async (req, res) => {
    if (!verifyCronSecret(req, res)) return;
    res.json({ success: true, message: 'Job alerts queued' });
    await WhatsAppService.sendAfternoonJobAlerts();
});

/**
 * @route   POST /api/cron/whatsapp-checkin
 * @desc    8 PM: Send evening check-in message to all opted-in users
 * @access  Secured via x-cron-secret header
 */
router.post('/whatsapp-checkin', async (req, res) => {
    if (!verifyCronSecret(req, res)) return;
    res.json({ success: true, message: 'Check-in messages queued' });
    await WhatsAppService.sendEveningCheckin();
});

/**
 * @route   POST /api/cron/week-xp-snapshot
 * @desc    Monday 00:00 IST (Sunday 18:30 UTC): record everyone's XP so the weekly leaderboard counts
 *          XP earned this week. Safe to call more than once a week.
 * @access  Secured via x-cron-secret header
 */
router.post('/week-xp-snapshot', async (req, res) => {
    if (!verifyCronSecret(req, res)) return;
    try {
        return res.json({ success: true, ...(await AchievementsService.snapshotWeek()) });
    } catch (error: any) {
        logger.error('Week XP snapshot cron error:', { error });
        return res.status(500).json({ error: 'Failed to record the week snapshot' });
    }
});

/**
 * @route   POST /api/cron/purge-personal-data
 * @desc    Daily: delete device records not seen for 180 days, sign-in records
 *          older than a year and exam webcam photos older than 90 days
 *          (docs/security/DATA_RETENTION.md)
 * @access  Secured via x-cron-secret header
 */
router.post('/purge-personal-data', async (req, res) => {
    if (!verifyCronSecret(req, res)) return;
    const runInTx = async (client: any, savepoint: string, sql: string): Promise<number> => {
        await client.query(`SAVEPOINT ${savepoint}`);
        try {
            const result = await client.query(sql);
            await client.query(`RELEASE SAVEPOINT ${savepoint}`);
            return result.rowCount ?? 0;
        } catch (error: any) {
            await client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);
            await client.query(`RELEASE SAVEPOINT ${savepoint}`);
            if (error?.code === '42P01' || error?.code === '3F000') return 0; // table or schema not there yet
            throw error;
        }
    };

    const client = await pool.connect();
    let txBroken = false;
    try {
        await client.query('BEGIN');
        // Set before savepoints so ROLLBACK TO SAVEPOINT keeps the transaction-local flag active.
        await client.query(`SET LOCAL app.allow_retention_purge = 'on'`);
        const devices = await runInTx(client, 'sp_devices', `delete from public.user_devices where last_seen_at < now() - interval '180 days'`);
        const signIns = await runInTx(client, 'sp_signins', `delete from public.account_events where kind = 'sign_in' and occurred_at < now() - interval '1 year'`);
        const snapshots = await runInTx(client, 'sp_snapshots', `delete from campus.proctoring_snapshots where taken_at < now() - interval '90 days'`);
        await client.query('COMMIT');
        logger.info('Personal data purge', { devices, signIns, snapshots });
        return res.json({ success: true, devices, signIns, snapshots });
    } catch (error: any) {
        await client.query('ROLLBACK').catch(() => { txBroken = true; });
        logger.error('Personal data purge cron error:', { error });
        return res.status(500).json({ error: 'Failed to purge personal data' });
    } finally {
        client.release(txBroken);
    }
});

export default router;
