/** A 5xx must not lock an Idempotency-Key; other outcomes are still replayed. */
import express from 'express';
import request from 'supertest';

const rows = new Map<string, { request_hash: string; response: unknown; status_code: number | null }>();
const query = async (sql: string, params: any[] = []) => {
  if (sql.includes('insert into idempotency_keys')) {
    if (rows.has(params[0])) return { rowCount: 0, rows: [] };
    rows.set(params[0], { request_hash: params[1], response: null, status_code: null });
    return { rowCount: 1, rows: [{}] };
  }
  if (sql.includes('select request_hash')) return { rows: [rows.get(params[0])] };
  if (sql.includes('update idempotency_keys')) Object.assign(rows.get(params[2])!, { response: params[0], status_code: params[1] });
  if (sql.includes('delete from idempotency_keys') && rows.get(params[0])?.response === null) rows.delete(params[0]);
  return { rows: [] };
};
jest.mock('../config/database', () => ({
  pool: { query: (s: string, p?: any[]) => query(s, p), connect: async () => ({ query, release: jest.fn() }) },
}));

import { requireIdempotencyKey } from '../middleware/idempotency';

describe('idempotency keys and server errors', () => {
  it.each([
    ['json', (res: express.Response) => res.status(500).json({ error: 'boom' })],
    ['non-json', (res: express.Response) => res.status(503).send('down')],
  ])('lets the same key retry after a %s 5xx, then replays the success', async (name, failWith) => {
    let calls = 0;
    const app = express();
    app.use(express.json());
    app.post('/pay', requireIdempotencyKey, (_req, res) => {
      calls += 1;
      if (calls === 1) return void failWith(res);
      res.status(201).json({ calls });
    });
    const send = () => request(app).post('/pay').set('Idempotency-Key', `retry-key-${name}`).send({ amount: 1 });

    expect((await send()).status).toBeGreaterThanOrEqual(500);
    expect((await send()).body).toEqual({ calls: 2 });
    expect((await send()).body).toEqual({ calls: 2 });
    expect(calls).toBe(2);
  });
});
