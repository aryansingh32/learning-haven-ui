import request from 'supertest';
import express from 'express';
import { authenticateUser } from '../middleware/auth';
import { supabase } from '../config/database';

jest.mock('../config/database', () => ({
  supabase: { auth: { getUser: jest.fn() } },
  pool: { query: jest.fn() },
}));

describe('API hardening checks', () => {
  it('rejects non-JWT garbage tokens immediately without hitting Supabase', async () => {
    const app = express();
    app.get('/secure', authenticateUser, (_req, res) => res.json({ ok: true }));

    const res1 = await request(app).get('/secure').set('Authorization', 'Bearer not-a-jwt');
    const res2 = await request(app).get('/secure').set('Authorization', 'Bearer invalid.token.here');
    const res3 = await request(app).get('/secure').set('Authorization', 'Bearer a.b.c');

    expect(res1.status).toBe(401);
    expect(res2.status).toBe(401);
    expect(res3.status).toBe(401);
    expect(supabase.auth.getUser).not.toHaveBeenCalled();
  });

  it('returns JSON 400 for malformed JSON and 413 for oversized payloads when routed through error handler', async () => {
    const app = express();
    app.use(express.json({ limit: '1kb' }));
    app.post('/echo', (req, res) => res.json(req.body));
    app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
      if (err?.type === 'entity.parse.failed' || err?.status === 400 || err?.statusCode === 400) {
        return res.status(400).json({ success: false, error: { code: 'BAD_REQUEST', message: 'Malformed request body' } });
      }
      if (err?.type === 'entity.too.large' || err?.status === 413 || err?.statusCode === 413) {
        return res.status(413).json({ success: false, error: { code: 'PAYLOAD_TOO_LARGE', message: 'Request body exceeds maximum allowed size' } });
      }
      return res.status(500).json({ success: false, error: { code: 'INTERNAL_SERVER_ERROR', message: 'Error' } });
    });

    const bad = await request(app).post('/echo').set('Content-Type', 'application/json').send('{bad-json');
    expect(bad.status).toBe(400);
    expect(bad.body?.error?.code).toBe('BAD_REQUEST');

    const big = await request(app).post('/echo').send({ pad: 'x'.repeat(2048) });
    expect(big.status).toBe(413);
    expect(big.body?.error?.code).toBe('PAYLOAD_TOO_LARGE');
  });
});
