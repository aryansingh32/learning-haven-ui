// IMPORTANT: env validation MUST be the first import.
// It loads dotenv and crashes immediately if any required var is missing.
import { env } from './config/env';

import dns from 'node:dns/promises';
import app from './app';
import { pool } from './config/database';
import logger from './config/logger';
import { VerificationService } from './modules/execution/services/verification.service';

const PORT = env.PORT;

// Bootstrap domain event subscribers before accepting requests
VerificationService.bootstrap();

// A stray rejected promise (e.g. a fire-and-forget DB write) must not take
// the whole API down for every user.
process.on('unhandledRejection', (reason) => {
    logger.error('Unhandled promise rejection', {
        error: reason instanceof Error ? reason.message : String(reason),
        stack: reason instanceof Error ? reason.stack : undefined,
    });
});

async function probeStartupDatabase() {
    try {
        await pool.query('SELECT 1');
    } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        const code = (err as { code?: string })?.code;
        let ipv6OnlyHint = false;
        try {
            const host = new URL(env.DATABASE_URL).hostname;
            const [v4, v6] = await Promise.all([
                dns.resolve4(host).catch(() => [] as string[]),
                dns.resolve6(host).catch(() => [] as string[]),
            ]);
            ipv6OnlyHint = v4.length === 0 && v6.length > 0;
        } catch {
            // Ignore DNS parse/lookup failures; log generic connectivity failure below.
        }
        if (code === 'SELF_SIGNED_CERT_IN_CHAIN' || /self[- ]signed certificate/i.test(msg)) {
            logger.error(
                'Postgres TLS verification failed at startup (SELF_SIGNED_CERT_IN_CHAIN). Download prod-ca-2021.crt from Supabase Dashboard -> Database -> SSL Configuration and set DATABASE_SSL_CA=/path/to/prod-ca-2021.crt in .env (recommended), or set DATABASE_SSL_REJECT_UNAUTHORIZED=false in local dev .env only.',
                { code, error: msg }
            );
        } else if (ipv6OnlyHint) {
            logger.error(
                'Postgres connectivity failed at startup: DATABASE_URL host resolves only to IPv6 (no IPv4 A record) and TCP timed out. On IPv4-only networks, update DATABASE_URL in .env to a Supabase IPv4 Session/Transaction Pooler URL or local Docker Postgres.',
                { error: msg }
            );
        } else {
            logger.error('Postgres connectivity failed at startup', { code, error: msg });
        }
    }
}

const server = app.listen(PORT, () => {
    logger.info(`Server is running on port ${PORT}`);
    void probeStartupDatabase();
});

server.on('error', (err: NodeJS.ErrnoException) => {
    if (err.code === 'EADDRINUSE') {
        logger.error(`Port ${PORT} is already in use. Stop existing listeners (or run ./run-project.sh --replace) and retry.`);
    } else {
        logger.error('Forge API server error', { error: err.message, code: err.code });
    }
    process.exit(1);
});

let shuttingDown = false;
const shutdown = () => {
    if (shuttingDown) return;
    shuttingDown = true;
    const forceExit = setTimeout(() => process.exit(0), 1500);
    forceExit.unref();
    server.closeAllConnections?.();
    server.close(() => {
        pool.end().catch(() => undefined).finally(() => process.exit(0));
    });
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
