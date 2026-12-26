import type { Request, Response } from 'express';

const mockPoolClient = {
  query: jest.fn(),
  release: jest.fn(),
};

const mockAuthVerifyOtp = jest.fn();
const mockGenerateLink = jest.fn();
const mockCreateUser = jest.fn();
const mockDeleteUser = jest.fn();
const mockFrom = jest.fn();

jest.mock('../config/database', () => ({
  pool: {
    query: jest.fn(),
    connect: jest.fn(),
  },
  supabase: {
    from: (...args: any[]) => mockFrom(...args),
    auth: {
      admin: {
        generateLink: (...args: any[]) => mockGenerateLink(...args),
        createUser: (...args: any[]) => mockCreateUser(...args),
        deleteUser: (...args: any[]) => mockDeleteUser(...args),
      },
    },
  },
  supabaseAdmin: {
    from: (...args: any[]) => mockFrom(...args),
  },
  createAuthClient: jest.fn(() => ({
    auth: {
      verifyOtp: (...args: any[]) => mockAuthVerifyOtp(...args),
    },
  })),
  buildPgSslConfig: jest.requireActual('../config/database').buildPgSslConfig,
}));

const mockResendSend = jest.fn().mockResolvedValue({ data: { id: 'email-1' }, error: null });
jest.mock('resend', () => ({
  Resend: jest.fn().mockImplementation(() => ({
    emails: { send: (...args: any[]) => mockResendSend(...args) },
  })),
}));

import { pool } from '../config/database';
import { buildPgSslConfig } from '../config/database';
import redis from '../config/redis';
import { env } from '../config/env';
import { adminLogging, redactSensitive } from '../middleware/adminLogging';
import cronRouter from '../modules/core/routes/cron';
import {
  AdminExamCategoriesService,
  AdminQuestionBankService,
  AdminTestSeriesCatalogService,
  AdminTestsService,
  FORGE_ORG,
  escapeLike,
} from '../modules/testseries/admin/admin-testseries.service';
import {
  AdminQuestionBankController,
  AdminTestsController,
} from '../modules/testseries/admin/admin-testseries.controller';
import {
  encodeInputsForHarness,
  parseMarkedOutput,
  wrapJavaCode,
} from '../modules/execution/services/javaExecutor';
import {
  executeJavaJudge0,
  runOnJudge0,
} from '../modules/execution/services/judge0.service';
import { JudgeUnavailableError } from '@repo/judge';
import {
  phoneCompleteProfile,
  phoneSendOtp,
  phoneVerifyOtp,
} from '../modules/auth/controllers/auth-phone.controller';
import { WhatsAppService } from '../modules/communication/services/whatsapp.service';
import { AdminHealthService } from '../modules/admin/services/admin-health.service';
import { AdminService } from '../modules/admin/services/admin.service';
import { AdminController } from '../modules/admin/controllers/admin.controller';
import { ApprenticeshipAdminService } from '../modules/apprenticeship/admin.service';
import { ApprenticeshipController } from '../modules/apprenticeship/programs.controller';

const mockPoolQuery = pool.query as jest.Mock;
const mockPoolConnect = pool.connect as jest.Mock;

function mockRes() {
  const res: any = { statusCode: 200 };
  res.status = jest.fn((code: number) => {
    res.statusCode = code;
    return res;
  });
  res.json = jest.fn((payload: any) => {
    res.body = payload;
    return res;
  });
  res.send = jest.fn((payload: any) => {
    res.body = payload;
    return res;
  });
  return res as Response & {
    status: jest.Mock;
    json: jest.Mock;
    send: jest.Mock;
    statusCode: number;
    body?: any;
  };
}

function getRouteHandler(router: any, method: string, path: string) {
  const layer = router.stack.find(
    (l: any) => l.route?.path === path && l.route.methods?.[method.toLowerCase()]
  );
  if (!layer) throw new Error(`Route ${method} ${path} not found`);
  return layer.route.stack[layer.route.stack.length - 1].handle;
}

const origFetch = global.fetch;

beforeEach(() => {
  jest.clearAllMocks();
  mockPoolConnect.mockResolvedValue(mockPoolClient);
  global.fetch = origFetch;
  delete process.env.CRON_SECRET;
  delete process.env.OTP_SALT;
  delete process.env.MSG91_API_KEY;
  delete process.env.WHATSAPP_API_URL;
  delete process.env.WHATSAPP_TOKEN;
  delete process.env.WHATSAPP_ACCESS_TOKEN;
  delete process.env.WHATSAPP_PHONE_ID;
  delete process.env.JUDGE0_URL;
  delete process.env.JUDGE0_AUTH_TOKEN;
  delete process.env.PG_SSL_REJECT_UNAUTHORIZED;
});

afterAll(() => {
  global.fetch = origFetch;
});

// ── 1. adminLogging redaction ────────────────────────────────────────────────
describe('W0-A — adminLogging recursive secret redaction', () => {
  it('recursively redacts sensitive fields and key/value secret entries without mutating input', () => {
    const input: any = {
      title: 'Keep me',
      apiKey: 'sk-123',
      api_key: 'sk-456',
      secret: 'top-secret',
      token: 'tok-abc',
      password: 'pw',
      authorization: 'Bearer eyJ...',
      webhookSecret: 'whsec_x',
      privateKey: '-----BEGIN PRIVATE KEY-----',
      clientSecret: 'cs_123',
      credentials: { user: 'svc', pass: 'p' },
      nested: [{ smtp_pass: 'smtp-p', ai_openai_key: 'sk-oa', note: 'ok' }],
      setting: { key: 'SMTP_PASS', value: 'real-value' },
      safeSetting: { key: 'site_name', value: 'Forge' },
      skip_tokens_remaining: 4,
      rawBuf: Buffer.from('binary-secret'),
    };
    input.self = input;

    const redacted = redactSensitive(input) as any;
    expect(redacted.title).toBe('Keep me');
    expect(redacted.apiKey).toBe('[REDACTED]');
    expect(redacted.api_key).toBe('[REDACTED]');
    expect(redacted.secret).toBe('[REDACTED]');
    expect(redacted.token).toBe('[REDACTED]');
    expect(redacted.password).toBe('[REDACTED]');
    expect(redacted.authorization).toBe('[REDACTED]');
    expect(redacted.webhookSecret).toBe('[REDACTED]');
    expect(redacted.privateKey).toBe('[REDACTED]');
    expect(redacted.clientSecret).toBe('[REDACTED]');
    expect(redacted.credentials).toBe('[REDACTED]');
    expect(redacted.nested[0]).toEqual({ smtp_pass: '[REDACTED]', ai_openai_key: '[REDACTED]', note: 'ok' });
    expect(redacted.setting).toEqual({ key: 'SMTP_PASS', value: '[REDACTED]' });
    expect(redacted.safeSetting).toEqual({ key: 'site_name', value: 'Forge' });
    expect(redacted.skip_tokens_remaining).toBe(4);
    expect(redacted.rawBuf).toBe('[REDACTED]');
    expect(redacted.self).toBe('[Circular]');
    expect(input.apiKey).toBe('sk-123'); // original untouched
  });

  it('redacts req.body and query secrets before writing to public.admin_logs', async () => {
    const insert = jest.fn().mockResolvedValue({ error: null });
    mockFrom.mockReturnValue({ insert });

    const req: any = {
      method: 'POST',
      originalUrl: '/api/admin/settings?api_key=leak123&page=1',
      params: {},
      body: { webhookSecret: 'whsec_live', label: 'Hooks' },
      user: { id: '00000000-0000-0000-0000-000000000001' },
      ip: '127.0.0.1',
      get: () => 'jest',
    };
    const res = mockRes();
    await adminLogging(req, res, jest.fn());
    res.send({ id: '11111111-1111-4111-8111-111111111111' });
    await new Promise((r) => setImmediate(r));

    expect(mockFrom).toHaveBeenCalledWith('admin_logs');
    const row = insert.mock.calls[0][0];
    expect(row.action).toBe('POST /api/admin/settings?api_key=%5BREDACTED%5D&page=1');
    expect(row.new_value).toEqual({ webhookSecret: '[REDACTED]', label: 'Hooks' });
    expect(row.resource_id).toBe('11111111-1111-4111-8111-111111111111');
  });
});

// ── 2. cron.ts retention purge transaction ──────────────────────────────────
describe('W0-A — cron /purge-personal-data transaction & auth', () => {
  const handler = getRouteHandler(cronRouter, 'post', '/purge-personal-data');

  it('rejects missing or invalid x-cron-secret with 401', async () => {
    process.env.CRON_SECRET = 'correct-secret';
    const res = mockRes();
    await handler({ headers: { 'x-cron-secret': 'wrong-secret' } } as unknown as Request, res);
    expect(res.status).toHaveBeenCalledWith(401);
    expect(mockPoolConnect).not.toHaveBeenCalled();
  });

  it('wraps DELETEs in BEGIN + SET LOCAL app.allow_retention_purge + savepoints + COMMIT', async () => {
    process.env.CRON_SECRET = 'correct-secret';
    mockPoolClient.query
      .mockResolvedValueOnce({ rows: [] }) // BEGIN
      .mockResolvedValueOnce({ rows: [] }) // SET LOCAL
      .mockResolvedValueOnce({ rows: [] }) // SAVEPOINT sp_devices
      .mockRejectedValueOnce({ code: '42P01' }) // missing table tolerated
      .mockResolvedValueOnce({ rows: [] }) // ROLLBACK TO SAVEPOINT sp_devices
      .mockResolvedValueOnce({ rows: [] }) // RELEASE SAVEPOINT sp_devices
      .mockResolvedValueOnce({ rows: [] }) // SAVEPOINT sp_signins
      .mockResolvedValueOnce({ rowCount: 3 })
      .mockResolvedValueOnce({ rows: [] }) // RELEASE SAVEPOINT sp_signins
      .mockResolvedValueOnce({ rows: [] }) // SAVEPOINT sp_snapshots
      .mockResolvedValueOnce({ rowCount: 7 })
      .mockResolvedValueOnce({ rows: [] }) // RELEASE SAVEPOINT sp_snapshots
      .mockResolvedValueOnce({ rows: [] }); // COMMIT

    const res = mockRes();
    await handler({ headers: { 'x-cron-secret': 'correct-secret' } } as unknown as Request, res);

    expect(res.body).toEqual({ success: true, devices: 0, signIns: 3, snapshots: 7 });
    expect(mockPoolClient.query.mock.calls[0][0]).toBe('BEGIN');
    expect(mockPoolClient.query.mock.calls[1][0]).toBe("SET LOCAL app.allow_retention_purge = 'on'");
    expect(mockPoolClient.query.mock.calls[12][0]).toBe('COMMIT');
    expect(mockPoolClient.release).toHaveBeenCalledTimes(1);
  });

  it('rolls back and releases client on unexpected error', async () => {
    process.env.CRON_SECRET = 'correct-secret';
    mockPoolClient.query
      .mockResolvedValueOnce({ rows: [] }) // BEGIN
      .mockResolvedValueOnce({ rows: [] }) // SET LOCAL
      .mockResolvedValueOnce({ rows: [] }) // SAVEPOINT
      .mockRejectedValueOnce(new Error('db boom'))
      .mockResolvedValueOnce({ rows: [] }) // ROLLBACK TO SAVEPOINT
      .mockResolvedValueOnce({ rows: [] }) // RELEASE SAVEPOINT
      .mockResolvedValueOnce({ rows: [] }); // ROLLBACK

    const res = mockRes();
    await handler({ headers: { 'x-cron-secret': 'correct-secret' } } as unknown as Request, res);

    expect(res.status).toHaveBeenCalledWith(500);
    expect(mockPoolClient.query.mock.calls[6][0]).toBe('ROLLBACK');
    expect(mockPoolClient.release).toHaveBeenCalledTimes(1);
  });
});

// ── 3. admin-testseries scoping, escaping, releaseAt, Zod ───────────────────
describe('W0-A — admin-testseries scoping, ILIKE escaping, releaseAt clear & Zod', () => {
  it('escapes ILIKE wildcards in question search and scopes queries to FORGE_ORG', async () => {
    expect(escapeLike('100%_a\\b')).toBe('100\\%\\_a\\\\b');

    mockPoolQuery
      .mockResolvedValueOnce({ rows: [{ total: 0 }] })
      .mockResolvedValueOnce({ rows: [] });

    await AdminQuestionBankService.list({ search: '50%_off\\now' });
    expect(mockPoolQuery.mock.calls[0][0]).toMatch(/owner_org_id = \$1/);
    expect(mockPoolQuery.mock.calls[0][0]).toMatch(/ILIKE \$2 ESCAPE '\\'/);
    expect(mockPoolQuery.mock.calls[0][1]).toEqual([FORGE_ORG, '%50\\%\\_off\\\\now%']);

    mockPoolQuery.mockResolvedValueOnce({ rows: [] });
    await AdminExamCategoriesService.list();
    expect(mockPoolQuery.mock.calls[2][0]).toMatch(/ec\.owner_org_id = \$1/);
    expect(mockPoolQuery.mock.calls[2][1]).toEqual([FORGE_ORG]);

    mockPoolQuery.mockResolvedValueOnce({ rows: [] });
    await AdminTestSeriesCatalogService.list();
    expect(mockPoolQuery.mock.calls[3][0]).toMatch(/s\.owner_org_id = \$2/);
    expect(mockPoolQuery.mock.calls[3][1]).toEqual([null, FORGE_ORG]);
  });

  it('explicitly clears release_at when releaseAt is null and preserves it when omitted', async () => {
    mockPoolQuery.mockResolvedValueOnce({ rows: [{ id: 't1', release_at: null }] });
    await AdminTestsService.update('t1', { releaseAt: null });
    expect(mockPoolQuery.mock.calls[0][0]).toMatch(/CASE WHEN \$8::boolean THEN \$9::timestamptz ELSE release_at END/);
    expect(mockPoolQuery.mock.calls[0][1][7]).toBe(true);
    expect(mockPoolQuery.mock.calls[0][1][8]).toBeNull();
    expect(mockPoolQuery.mock.calls[0][1][11]).toBe(FORGE_ORG);

    mockPoolQuery.mockResolvedValueOnce({ rows: [{ id: 't1', release_at: '2026-12-31T00:00:00Z' }] });
    await AdminTestsService.update('t1', { title: 'Renamed' });
    expect(mockPoolQuery.mock.calls[1][1][7]).toBe(false);
    expect(mockPoolQuery.mock.calls[1][1][8]).toBeNull();
  });

  it('enforces strict Zod validation on create/update bodies and UUID params', async () => {
    const resUnknown = mockRes();
    await AdminTestsController.create(
      { body: { title: 'T', durationSeconds: 600, extraHack: true } } as unknown as Request,
      resUnknown
    );
    expect(resUnknown.status).toHaveBeenCalledWith(400);

    const resBadUuid = mockRes();
    await AdminTestsController.get({ params: { id: 'not-a-uuid' } } as unknown as Request, resBadUuid);
    expect(resBadUuid.status).toHaveBeenCalledWith(400);

    const resBadMcq = mockRes();
    await AdminQuestionBankController.create(
      {
        body: {
          questionType: 'mcq',
          body: 'Pick one',
          options: [{ id: 'a', text: 'A' }, { id: 'b', text: 'B' }],
          correctOptions: ['a', 'b'],
        },
      } as unknown as Request,
      resBadMcq
    );
    expect(resBadMcq.status).toHaveBeenCalledWith(400);

    const resBadNat = mockRes();
    await AdminQuestionBankController.create(
      { body: { questionType: 'nat', body: 'Enter value' } } as unknown as Request,
      resBadNat
    );
    expect(resBadNat.status).toHaveBeenCalledWith(400);
  });
});

// ── 4. javaExecutor & judge0.service ─────────────────────────────────────────
describe('W0-A — Java harness hides expected output & distinguishes judge_unavailable', () => {
  it('never encodes expected outputs in stdin or harness source', () => {
    const cases = [
      { input: '1||SECRET_INPUT', output: 'TOP_SECRET_ANSWER_42' },
      { input: '2', output: 'ANOTHER_SECRET_99' },
    ];
    const encoded = encodeInputsForHarness(cases);
    const decodedLines = encoded.split('\n').slice(1).map((l) => Buffer.from(l, 'base64').toString('utf8'));
    expect(decodedLines).toEqual(['1||SECRET_INPUT', '2']);
    expect(encoded).not.toContain('TOP_SECRET_ANSWER_42');

    const wrapped = wrapJavaCode('class Solution { public int f(int x) { return x; } }', cases, '__FORGE_TEST__');
    expect(wrapped).not.toContain('TOP_SECRET_ANSWER_42');
    expect(wrapped).not.toContain('split("\\\\|\\\\|"');
  });

  it('scores strictly server-side and rejects tampered duplicate markers', () => {
    const marker = '__FORGE_abc123__';
    const cases = [{ input: '1', output: '2' }, { input: '2', output: '4' }];
    const stdout = `${marker}O0:999\n${marker}O0:2\n${marker}O1:4\n`;
    const result = parseMarkedOutput(stdout, cases, marker);
    expect(result.status).toBe('Wrong Answer');
    expect(result.testCaseResults?.[0].passed).toBe(false);
    expect(result.testCaseResults?.[0].actualOutput).toMatch(/imitates the judge/i);
    expect(result.testCaseResults?.[1].passed).toBe(true);
  });

  it('sends inputs only to Judge0 and maps network/5xx/429/internal errors to judge_unavailable', async () => {
    const prevUrl = env.JUDGE0_URL;
    (env as any).JUDGE0_URL = 'http://judge0.test';
    try {
      const submittedBodies: any[] = [];
      global.fetch = jest.fn(async (url: any, init?: any) => {
        if (init?.method === 'POST') {
          submittedBodies.push(JSON.parse(init.body));
          return { ok: true, status: 201, json: async () => ({ token: 'tok-1' }) } as any;
        }
        const m = String(url).includes('/submissions/tok-1');
        expect(m).toBe(true);
        const markerMatch = Buffer.from(submittedBodies[0].source_code, 'base64')
          .toString('utf8')
          .match(/String marker = "(__FORGE_[0-9a-f]+__)"/);
        const marker = markerMatch![1];
        return {
          ok: true,
          status: 200,
          json: async () => ({
            stdout: Buffer.from(`${marker}O0:2\n`).toString('base64'),
            stderr: null,
            compile_output: null,
            message: null,
            time: '0.02',
            status: { id: 3, description: 'Accepted' },
          }),
        } as any;
      }) as any;

      const okRes = await executeJavaJudge0('class Solution { public int f(int x) { return x + 1; } }', [
        { input: '1', output: '2' },
      ]);
      expect(okRes.status).toBe('Accepted');
      const sentStdin = Buffer.from(submittedBodies[0].stdin, 'base64').toString('utf8');
      expect(sentStdin).toBe(`1\n${Buffer.from('1').toString('base64')}`);
      expect(sentStdin).not.toContain('||');

      // Network error
      global.fetch = jest.fn().mockRejectedValue(new Error('ECONNREFUSED')) as any;
      const netRes = await executeJavaJudge0('class Solution {}', [{ input: '1', output: '1' }]);
      expect(netRes.status).toBe('judge_unavailable');
      expect(netRes.retryable).toBe(true);

      // HTTP 503
      global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 503 }) as any;
      const s503Res = await executeJavaJudge0('class Solution {}', [{ input: '1', output: '1' }]);
      expect(s503Res.status).toBe('judge_unavailable');
      expect(s503Res.retryable).toBe(true);
      await expect(runOnJudge0(62, 'class Main {}', '')).rejects.toThrow(JudgeUnavailableError);

      // Compilation error stays Compilation Error
      global.fetch = jest.fn(async (_url: any, init?: any) => {
        if (init?.method === 'POST') return { ok: true, status: 201, json: async () => ({ token: 't-ce' }) } as any;
        return {
          ok: true,
          status: 200,
          json: async () => ({
            stdout: null,
            stderr: null,
            compile_output: Buffer.from('error: ; expected').toString('base64'),
            message: null,
            time: '0',
            status: { id: 6, description: 'Compilation Error' },
          }),
        } as any;
      }) as any;
      const ceRes = await executeJavaJudge0('class Solution { int f( }', [{ input: '1', output: '1' }]);
      expect(ceRes.status).toBe('Compilation Error');
    } finally {
      (env as any).JUDGE0_URL = prevUrl;
    }
  });
});

// ── 5. auth-phone.controller ─────────────────────────────────────────────────
describe('W0-A — auth-phone fails closed without OTP_SALT and mints Supabase sessions', () => {
  it('returns 503 when OTP_SALT is missing (no hardcoded dev fallback)', async () => {
    const res = mockRes();
    await phoneSendOtp({ body: { phone: '9876543210' } } as unknown as Request, res);
    expect(res.status).toHaveBeenCalledWith(503);
    expect(res.body.error).toMatch(/OTP_SALT/);
  });

  it('mints a Supabase session instead of signing with JWT_SECRET on verifyOtp', async () => {
    const crypto = await import('crypto');
    process.env.OTP_SALT = 'unit-test-salt';
    const hash = crypto.createHash('sha256').update('9876543210:123456:unit-test-salt').digest('hex');

    const chainOtp = {
      select: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      gte: jest.fn().mockReturnThis(),
      order: jest.fn().mockReturnThis(),
      limit: jest.fn().mockResolvedValue({ data: [{ id: 'otp-1', otp_hash: hash, attempts: 0 }], error: null }),
      update: jest.fn().mockReturnThis(),
    };
    const chainUsers = {
      select: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      single: jest.fn().mockResolvedValue({
        data: { id: 'u-1', email: '9876543210@dsaos.in', full_name: 'A', phone: '9876543210' },
        error: null,
      }),
    };
    mockFrom.mockImplementation((table: string) => (table === 'otp_verifications' ? chainOtp : chainUsers));
    mockGenerateLink.mockResolvedValue({ data: { properties: { hashed_token: 'hashed-tok' } }, error: null });
    mockAuthVerifyOtp.mockResolvedValue({
      data: { session: { access_token: 'sb-access-jwt', refresh_token: 'sb-refresh-tok' } },
      error: null,
    });

    const res = mockRes();
    await phoneVerifyOtp({ body: { phone: '9876543210', otp: '123456' } } as unknown as Request, res);

    expect(res.body).toEqual({
      isNewUser: false,
      token: 'sb-access-jwt',
      refresh_token: 'sb-refresh-tok',
      user: { id: 'u-1', email: '9876543210@dsaos.in', full_name: 'A', phone: '9876543210' },
    });
    expect(mockGenerateLink).toHaveBeenCalledWith({ type: 'magiclink', email: '9876543210@dsaos.in' });
    expect(mockAuthVerifyOtp).toHaveBeenCalledWith({ token_hash: 'hashed-tok', type: 'magiclink' });
  });

  it('fails closed with 503 when Supabase session exchange fails in phoneCompleteProfile', async () => {
    const deleteChain = {
      delete: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      gte: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      maybeSingle: jest.fn().mockResolvedValue({ data: { id: 'v1' }, error: null }),
    };
    const userInsert = { insert: jest.fn().mockResolvedValue({ error: null }) };
    mockFrom.mockImplementation((table: string) => (table === 'otp_verifications' ? deleteChain : userInsert));
    mockCreateUser.mockResolvedValue({ data: { user: { id: 'new-u1' } }, error: null });
    mockGenerateLink.mockResolvedValue({ data: null, error: { message: 'provider disabled' } });

    const res = mockRes();
    await phoneCompleteProfile(
      { body: { phone: '9876543210', verification_id: 'v1', name: 'Test User' } } as unknown as Request,
      res
    );
    expect(res.status).toHaveBeenCalledWith(503);
  });
});

// ── 6. email.service escaping ────────────────────────────────────────────────
describe('W0-A — email.service HTML escaping & safe URLs', () => {
  it('escapes HTML entities, strips CRLF from subjects, and rejects javascript: URLs', async () => {
    jest.resetModules();
    process.env.RESEND_API_KEY = 're_test_key';
    const emailMod = jest.requireActual('../modules/communication/services/email.service');
    expect(emailMod.escapeHtml('<script>"x\'&</script>')).toBe('&lt;script&gt;&quot;x&#39;&amp;&lt;/script&gt;');

    await emailMod.sendApprenticeshipWelcomeEmail({
      to: 'u@example.com',
      name: '<img src=x onerror=alert(1)>',
      programTitle: 'Track\r\nBcc: evil@example.com',
      discordInviteLink: 'javascript:alert(1)',
    });
    const sent = mockResendSend.mock.calls[0][0];
    expect(sent.subject).toBe('Welcome to Track Bcc: evil@example.com!');
    expect(sent.html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(sent.html).not.toContain('javascript:');

    await emailMod.sendCertificateEmail({
      to: 'u@example.com',
      name: 'Alice',
      programTitle: '<b>Pro</b>',
      grade: 'A+',
      verificationCode: 'C"1',
      certificateUrl: 'https://forge.test/cert/1?a=1&b=2',
      pdfUrl: 'data:text/html,<script>',
    });
    const cert = mockResendSend.mock.calls[1][0];
    expect(cert.html).toContain('&lt;b&gt;Pro&lt;/b&gt;');
    expect(cert.html).toContain('C&quot;1');
    expect(cert.html).toContain('https://forge.test/cert/1?a=1&amp;b=2');
    expect(cert.html).not.toContain('data:text/html');
    delete process.env.RESEND_API_KEY;
  });
});

// ── 7. whatsapp.service schema columns & count bug ───────────────────────────
describe('W0-A — whatsapp.service schema alignment & count fix', () => {
  it('queries phone, streak, status=COMPLETED, preferences JSONB, and reads count instead of length', async () => {
    const usersLookupChain = {
      select: jest.fn().mockReturnThis(),
      or: jest.fn().mockReturnThis(),
      maybeSingle: jest.fn().mockResolvedValue({
        data: { id: 'u1', full_name: 'Alice', current_plan: 'free', phone: '919876543210' },
      }),
    };
    const progressCountChain = {
      select: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      then: (resolve: any) => resolve({ data: null, count: 5, error: null }),
    };
    const profileChain = {
      select: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      single: jest.fn().mockResolvedValue({ data: { streak: 4, longest_streak: 9 }, error: null }),
    };
    let userCalls = 0;
    mockFrom.mockImplementation((table: string) => {
      if (table === 'user_chapter_progress') return progressCountChain;
      userCalls++;
      return userCalls === 1 ? usersLookupChain : profileChain;
    });

    const msg = await WhatsAppService.handleIncomingMessage('+919876543210', '/progress');
    expect(usersLookupChain.select).toHaveBeenCalledWith('id, full_name, current_plan, phone');
    expect(progressCountChain.eq).toHaveBeenCalledWith('status', 'COMPLETED');
    expect(profileChain.select).toHaveBeenCalledWith('streak');
    expect(msg).toContain('Chapters completed: 5');
    expect(msg).toContain('Current streak: 4 days');

    const morningUsersChain = {
      select: jest.fn().mockReturnThis(),
      not: jest.fn().mockReturnThis(),
      contains: jest.fn().mockResolvedValue({ data: [], error: null }),
    };
    mockFrom.mockReturnValue(morningUsersChain);
    await WhatsAppService.sendMorningReminders();
    expect(morningUsersChain.select).toHaveBeenCalledWith('id, full_name, phone, streak');
    expect(morningUsersChain.not).toHaveBeenCalledWith('phone', 'is', null);
    expect(morningUsersChain.contains).toHaveBeenCalledWith('preferences', { whatsapp_notifications: true });
  });
});

// ── 8. rateLimit Redis outage handling ───────────────────────────────────────
describe('W0-A — rateLimit passes on RedisStore error with warning log', () => {
  it('enables passOnStoreError and warns when Redis call fails', async () => {
    let capturedRateLimitOpts: any;
    let capturedStoreOpts: any;
    let isolatedRedis: any;
    let isolatedLogger: any;

    jest.isolateModules(() => {
      const rl = jest.requireMock('express-rate-limit') as jest.Mock;
      const rs = jest.requireMock('rate-limit-redis') as jest.Mock;
      rl.mockClear();
      rs.mockClear();
      isolatedRedis = jest.requireMock('../config/redis').default;
      isolatedLogger = jest.requireMock('../config/logger').default;
      jest.requireActual('../middleware/rateLimit');
      capturedRateLimitOpts = rl.mock.calls[0]?.[0];
      capturedStoreOpts = rs.mock.calls[0]?.[0];
    });

    expect(capturedRateLimitOpts.passOnStoreError).toBe(true);
    (isolatedRedis.call as jest.Mock).mockRejectedValueOnce(new Error('redis down'));
    await expect(capturedStoreOpts.sendCommand('INCR', 'k')).rejects.toThrow('redis down');
    expect(isolatedLogger.warn).toHaveBeenCalled();
  });
});

// ── 9. config/database TLS default ───────────────────────────────────────────
describe('W0-A — buildPgSslConfig defaults rejectUnauthorized to true', () => {
  it('verifies certs by default for Supabase and sslmode=require URLs', () => {
    expect(buildPgSslConfig('postgresql://u:p@db.abc.supabase.co:5432/postgres', { rejectUnauthorizedEnv: undefined }))
      .toEqual({ rejectUnauthorized: true });
    expect(buildPgSslConfig('postgresql://u:p@host:5432/db?sslmode=require', { rejectUnauthorizedEnv: undefined }))
      .toEqual({ rejectUnauthorized: true });
    expect(buildPgSslConfig('postgresql://u:p@db.abc.supabase.co:5432/postgres', { rejectUnauthorizedEnv: 'false' }))
      .toEqual({ rejectUnauthorized: false });
    expect(buildPgSslConfig('postgresql://postgres@127.0.0.1:54329/lh_w0a', { rejectUnauthorizedEnv: undefined }))
      .toBeUndefined();
  });
});

// ── 10. admin-health real pings & no Math.random ─────────────────────────────
describe('W0-A — AdminHealthService reports real pings and unconfigured services honestly', () => {
  it('returns empty responseTimes, real DB/Redis status, and unconfigured Judge0', async () => {
    mockPoolQuery.mockResolvedValueOnce({ rows: [{ '?column?': 1 }] });
    (redis as any).ping = jest.fn().mockResolvedValueOnce('PONG');

    const health = await AdminHealthService.getSystemHealth();
    expect(health.responseTimes).toEqual([]);
    expect(health.status).toBe('operational');
    const byName = Object.fromEntries(health.services.map((s) => [s.name, s]));
    expect(byName['Database'].status).toBe('operational');
    expect(byName['Redis / Cache'].status).toBe('operational');
    expect(byName['Judge0'].status).toBe('unconfigured');

    mockPoolQuery.mockResolvedValueOnce({ rows: [{ '?column?': 1 }] });
    (redis as any).ping = jest.fn().mockRejectedValueOnce(new Error('ECONNREFUSED'));
    const degraded = await AdminHealthService.getSystemHealth();
    expect(degraded.status).toBe('degraded');
    expect(degraded.services.find((s) => s.name === 'Redis / Cache')?.status).toBe('down');
  });
});

// ── 11. broadcastNotification honesty (501) ──────────────────────────────────
describe('W0-A — broadcastNotification returns 501 instead of fake success', () => {
  it('throws 501 in service and responds 501 in controller', async () => {
    await expect(ApprenticeshipAdminService.broadcastNotification({ title: 'hi' })).rejects.toMatchObject({
      statusCode: 501,
      code: 'E_ADMIN_NOTIFY_501',
    });

    const res = mockRes();
    await ApprenticeshipController.adminBroadcastNotification({ body: { title: 'hi' } } as unknown as Request, res);
    expect(res.status).toHaveBeenCalledWith(501);
    expect(res.body).toMatchObject({ success: false, code: 'E_ADMIN_NOTIFY_501' });
  });
});

// ── 12. deleteProblem blocks hard delete when history exists ─────────────────
describe('W0-A — AdminService.deleteProblem blocks deleting problems with history', () => {
  it('throws/returns 409 when submissions exist and never deletes the problem', async () => {
    const deleteSpy = jest.fn();
    mockFrom.mockImplementation((table: string) => {
      if (table === 'submissions') {
        return {
          select: jest.fn().mockReturnThis(),
          eq: jest.fn().mockResolvedValue({ count: 2, error: null }),
        };
      }
      return { delete: deleteSpy };
    });

    await expect(AdminService.deleteProblem('admin-1', 'prob-1')).rejects.toMatchObject({ statusCode: 409 });
    expect(deleteSpy).not.toHaveBeenCalled();

    const res = mockRes();
    await AdminController.deleteProblem(
      { user: { id: 'admin-1' }, params: { id: 'prob-1' } } as unknown as Request,
      res
    );
    expect(res.status).toHaveBeenCalledWith(409);
  });
});
