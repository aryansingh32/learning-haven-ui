import crypto from 'crypto';
import type { Request, Response } from 'express';

jest.mock('../config/database', () => ({
  pool: { query: jest.fn() },
  supabase: {
    from: jest.fn(),
  },
}));

import { pool, supabase } from '../config/database';
import { WhatsAppController } from '../modules/communication/controllers/whatsapp.controller';
import { SubmissionsService } from '../modules/apprenticeship/submissions.service';
import { AdminQuestionBankService, AdminTestsService } from '../modules/testseries/admin/admin-testseries.service';

const mockPoolQuery = pool.query as jest.Mock;
const mockFrom = supabase.from as jest.Mock;

function mockRes() {
  const res: Partial<Response> = {};
  res.status = jest.fn().mockReturnValue(res);
  res.json = jest.fn().mockReturnValue(res);
  res.send = jest.fn().mockReturnValue(res);
  res.sendStatus = jest.fn().mockReturnValue(res);
  return res as Response & {
    status: jest.Mock;
    json: jest.Mock;
    send: jest.Mock;
    sendStatus: jest.Mock;
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  delete process.env.WHATSAPP_VERIFY_TOKEN;
  delete process.env.WHATSAPP_APP_SECRET;
});

describe('S0 — WhatsApp webhook fails closed and checks HMAC', () => {
  it('fails closed with 503 when WHATSAPP_VERIFY_TOKEN is unset', () => {
    const req = { query: { 'hub.mode': 'subscribe', 'hub.verify_token': 'dsaos_webhook_secret', 'hub.challenge': 'abc' } } as unknown as Request;
    const res = mockRes();
    WhatsAppController.verifyWebhook(req, res);
    expect(res.status).toHaveBeenCalledWith(503);
  });

  it('verifies token safely when WHATSAPP_VERIFY_TOKEN is configured', () => {
    process.env.WHATSAPP_VERIFY_TOKEN = 'test-verify-token';
    const badRes = mockRes();
    WhatsAppController.verifyWebhook(
      { query: { 'hub.mode': 'subscribe', 'hub.verify_token': 'wrong', 'hub.challenge': 'c' } } as unknown as Request,
      badRes
    );
    expect(badRes.sendStatus).toHaveBeenCalledWith(403);

    const okRes = mockRes();
    WhatsAppController.verifyWebhook(
      { query: { 'hub.mode': 'subscribe', 'hub.verify_token': 'test-verify-token', 'hub.challenge': 'chal-1' } } as unknown as Request,
      okRes
    );
    expect(okRes.status).toHaveBeenCalledWith(200);
    expect(okRes.send).toHaveBeenCalledWith('chal-1');
  });

  it('rejects POST webhook when WHATSAPP_APP_SECRET missing or signature invalid', async () => {
    const bodyBuf = Buffer.from(JSON.stringify({ object: 'whatsapp_business_account', entry: [] }));
    const resNoSecret = mockRes();
    await WhatsAppController.handleWebhook({ headers: {}, rawBody: bodyBuf, body: {} } as unknown as Request, resNoSecret);
    expect(resNoSecret.status).toHaveBeenCalledWith(503);

    process.env.WHATSAPP_APP_SECRET = 'meta-secret';
    const resBadSig = mockRes();
    await WhatsAppController.handleWebhook(
      { headers: { 'x-hub-signature-256': 'sha256=deadbeef' }, rawBody: bodyBuf, body: {} } as unknown as Request,
      resBadSig
    );
    expect(resBadSig.status).toHaveBeenCalledWith(401);

    const goodSig = 'sha256=' + crypto.createHmac('sha256', 'meta-secret').update(bodyBuf).digest('hex');
    const resGood = mockRes();
    await WhatsAppController.handleWebhook(
      { headers: { 'x-hub-signature-256': goodSig }, rawBody: bodyBuf, body: { object: 'other' } } as unknown as Request,
      resGood
    );
    expect(resGood.sendStatus).toHaveBeenCalledWith(200);
  });
});

describe('S0 — Apprenticeship test stages IDOR guard', () => {
  it('returns null when submission does not belong to requesting user', async () => {
    const maybeSingle = jest.fn().mockResolvedValue({ data: null, error: null });
    const eqUser = jest.fn().mockReturnValue({ maybeSingle });
    const eqId = jest.fn().mockReturnValue({ eq: eqUser });
    const select = jest.fn().mockReturnValue({ eq: eqId });
    mockFrom.mockReturnValue({ select });

    const out = await SubmissionsService.getTestStages('sub-other', 'user-me');
    expect(out).toBeNull();
    expect(eqId).toHaveBeenCalledWith('id', 'sub-other');
    expect(eqUser).toHaveBeenCalledWith('user_id', 'user-me');
  });
});

describe('S0 — Admin test-series delete guards', () => {
  it('blocks detaching a question when attempts or non-draft assignments exist', async () => {
    mockPoolQuery.mockResolvedValueOnce({ rows: [{ '?column?': 1 }] });
    await expect(AdminTestsService.detachQuestion('test-1', 'q-1')).rejects.toThrow(/already has attempts/);
    expect(mockPoolQuery).toHaveBeenCalledTimes(1);
  });

  it('blocks deleting a question used by a test with attempts', async () => {
    mockPoolQuery.mockResolvedValueOnce({ rows: [{ '?column?': 1 }] });
    await expect(AdminQuestionBankService.remove('q-1')).rejects.toThrow(/already has attempts/);
    expect(mockPoolQuery).toHaveBeenCalledTimes(1);
  });
});
