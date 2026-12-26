import crypto from 'crypto';
import { Request, Response } from 'express';
import { WhatsAppService } from '../services/whatsapp.service';
import logger from '../../../config/logger';

function safeEqual(a: string, b: string): boolean {
    const ab = Buffer.from(a);
    const bb = Buffer.from(b);
    return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
}

function verifyMetaSignature(req: Request): { ok: boolean; status: number; error: string } {
    const appSecret = process.env.WHATSAPP_APP_SECRET;
    if (!appSecret) {
        return { ok: false, status: 503, error: 'WhatsApp webhook secret is not configured' };
    }
    const header = req.headers['x-hub-signature-256'];
    if (typeof header !== 'string' || !header.startsWith('sha256=')) {
        return { ok: false, status: 401, error: 'Missing webhook signature' };
    }
    const rawBody = (req as Request & { rawBody?: Buffer }).rawBody;
    if (!rawBody || !Buffer.isBuffer(rawBody)) {
        return { ok: false, status: 401, error: 'Missing raw request body for signature verification' };
    }
    const expected = 'sha256=' + crypto.createHmac('sha256', appSecret).update(rawBody).digest('hex');
    if (!safeEqual(header, expected)) {
        return { ok: false, status: 401, error: 'Invalid webhook signature' };
    }
    return { ok: true, status: 200, error: '' };
}

export class WhatsAppController {
    /**
     * GET /api/whatsapp/webhook
     * Required by Meta to verify the webhook during setup.
     */
    static verifyWebhook(req: Request, res: Response) {
        const verifyToken = process.env.WHATSAPP_VERIFY_TOKEN;
        if (!verifyToken) {
            logger.error('WHATSAPP_VERIFY_TOKEN is not set; rejecting webhook verification.');
            return res.status(503).json({ error: 'WhatsApp verify token is not configured' });
        }
        const mode = req.query['hub.mode'];
        const token = req.query['hub.verify_token'];
        const challenge = req.query['hub.challenge'];

        if (mode === 'subscribe' && typeof token === 'string' && safeEqual(token, verifyToken)) {
            logger.info('WhatsApp webhook verified successfully.');
            return res.status(200).send(challenge);
        }
        return res.sendStatus(403);
    }

    /**
     * POST /api/whatsapp/webhook
     * Receives messages from WhatsApp Cloud API.
     */
    static async handleWebhook(req: Request, res: Response) {
        const sig = verifyMetaSignature(req);
        if (!sig.ok) {
            logger.warn('Rejected WhatsApp webhook request', { status: sig.status, reason: sig.error });
            return res.status(sig.status).json({ error: sig.error });
        }

        // Signature verified — respond 200 immediately to avoid retries
        res.sendStatus(200);

        try {
            const body = req.body;
            if (body.object !== 'whatsapp_business_account') return;

            const entry = body.entry?.[0];
            const changes = entry?.changes?.[0];
            const value = changes?.value;

            // Incoming text message
            const messages = value?.messages;
            if (!messages || !messages.length) return;

            const msg = messages[0];
            if (msg.type !== 'text') return;

            const from = msg.from; // WhatsApp phone number
            const text = msg.text?.body || '';

            logger.info('Incoming WhatsApp message', { from, text: text.substring(0, 50) });

            const reply = await WhatsAppService.handleIncomingMessage(from, text);
            await WhatsAppService.sendMessage(from, reply);
        } catch (err) {
            logger.error('WhatsApp webhook handler error:', err);
        }
    }
}
