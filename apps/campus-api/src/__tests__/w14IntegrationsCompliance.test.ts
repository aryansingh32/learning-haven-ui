/**
 * Focused W14 integration tests for integrations.ts & compliance.ts.
 * Runs ONLY against disposable local PG17 database lh_w14.
 */
import crypto from 'crypto';
import express from 'express';
import 'express-async-errors';
import { SignJWT } from 'jose';
import request from 'supertest';

const DB_URL = process.env.DATABASE_URL ?? '';
if (!DB_URL.includes('lh_w14')) {
  throw new Error(`w14IntegrationsCompliance.test.ts MUST run against lh_w14, refusing DATABASE_URL=${DB_URL || '(empty)'}`);
}

process.env.WEBHOOK_SECRET_KEY = process.env.WEBHOOK_SECRET_KEY || 'w14-test-webhook-encryption-key-32bytes!!';

import { requireUser } from '../auth';
import { requireActiveCollege } from '../collegeStatus';
import { rejectSuspended } from '../controls';
import { pool } from '../db';
import { allowOrigin } from '../env';
import { errorHandler } from '../errors';
import { complianceRouter } from '../routes/compliance';
import {
  buildXlsx,
  decryptWebhookSecret,
  encryptWebhookSecret,
  integrationsRouter,
  isBlockedIp,
  parseXlsx,
  signWebhookPayload,
  validateWebhookUrl,
} from '../routes/integrations';

const SECRET = new TextEncoder().encode(process.env.SUPABASE_JWT_SECRET!);
const ISSUER = `${(process.env.SUPABASE_URL ?? 'http://supabase.test').replace(/\/+$/, '')}/auth/v1`;

async function makeToken(sub: string) {
  return new SignJWT({ role: 'authenticated' })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(sub)
    .setIssuer(ISSUER)
    .setAudience('authenticated')
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(SECRET);
}

const as = async (who: string) => ({ Authorization: `Bearer ${await makeToken(who)}` });

const testApp = express();
testApp.use(express.json({ limit: '6mb' }));
const api = express.Router();
api.use(requireUser, rejectSuspended);
api.use('/orgs/:orgId', requireActiveCollege);
api.use('/orgs/:orgId/integrations', integrationsRouter);
api.use('/orgs/:orgId/compliance', complianceRouter);
testApp.use('/campus/v1', api);
testApp.use(errorHandler);

const RUN = crypto.randomBytes(4).toString('hex');
const ORG_A = crypto.randomUUID();
const ORG_B = crypto.randomUUID();

const U = {
  platAdmin: crypto.randomUUID(),
  adminA: crypto.randomUUID(),
  studentA: crypto.randomUUID(),
  adminB: crypto.randomUUID(),
};

beforeAll(async () => {
  await pool.query(
    `insert into auth.users (id, email, email_confirmed_at) values
      ($1, $5, now()),
      ($2, $6, now()),
      ($3, $7, now()),
      ($4, $8, now())`,
    [
      U.platAdmin,
      U.adminA,
      U.studentA,
      U.adminB,
      `w14-plat-${RUN}@test.local`,
      `w14-admin-a-${RUN}@test.local`,
      `w14-stu-a-${RUN}@test.local`,
      `w14-admin-b-${RUN}@test.local`,
    ],
  );
  await pool.query(
    `insert into campus.organizations (id, slug, name, type, status) values
      ($1, $3, 'W14 Test College A', 'college', 'active'),
      ($2, $4, 'W14 Test College B', 'college', 'active')`,
    [ORG_A, ORG_B, `w14-a-${RUN}`, `w14-b-${RUN}`],
  );
  await pool.query(
    `insert into public.users (id, email, full_name, role) values
      ($1, $5, 'Plat Admin', 'super_admin'),
      ($2, $6, 'Admin A', 'user'),
      ($3, $7, 'Student A', 'user'),
      ($4, $8, 'Admin B', 'user')`,
    [
      U.platAdmin,
      U.adminA,
      U.studentA,
      U.adminB,
      `w14-plat-${RUN}@test.local`,
      `w14-admin-a-${RUN}@test.local`,
      `w14-stu-a-${RUN}@test.local`,
      `w14-admin-b-${RUN}@test.local`,
    ],
  );
  await pool.query(
    `insert into campus.org_memberships (org_id, user_id, role, status, roll_number) values
      ($1, $2, 'owner', 'active', null),
      ($1, $3, 'student', 'active', 'CS26001'),
      ($4, $5, 'owner', 'active', null)`,
    [ORG_A, U.adminA, U.studentA, ORG_B, U.adminB],
  );
  await pool.query(
    `insert into campus.roster_entries (org_id, email, full_name, role, roll_number, status) values
      ($1, $2, 'Student A', 'student', 'CS26001', 'claimed')`,
    [ORG_A, `w14-stu-a-${RUN}@test.local`],
  );
});

afterAll(async () => {
  await pool.query(`delete from campus.organizations where id = any($1::uuid[])`, [[ORG_A, ORG_B]]);
  await pool.query(`delete from public.users where id = any($1::uuid[])`, [Object.values(U)]);
  await pool.query(`delete from auth.users where id = any($1::uuid[])`, [Object.values(U)]);
  await pool.end();
});

describe('W14 Integrations — pure helpers & security guards', () => {
  it('blocks SSRF URLs and private/loopback/link-local IPs', () => {
    expect(isBlockedIp('127.0.0.1')).toBe(true);
    expect(isBlockedIp('10.0.0.1')).toBe(true);
    expect(isBlockedIp('169.254.169.254')).toBe(true);
    expect(isBlockedIp('192.168.1.5')).toBe(true);
    expect(isBlockedIp('::1')).toBe(true);
    expect(isBlockedIp('::ffff:127.0.0.1')).toBe(true);
    expect(isBlockedIp('93.184.216.34')).toBe(false);

    expect(() => validateWebhookUrl('http://localhost:8080/hook')).toThrow();
    expect(() => validateWebhookUrl('http://127.0.0.1/hook')).toThrow();
    expect(() => validateWebhookUrl('http://169.254.169.254/latest/meta-data')).toThrow();
    expect(() => validateWebhookUrl('ftp://example.com/hook')).toThrow();
    expect(() => validateWebhookUrl('javascript:alert(1)')).toThrow();
    expect(validateWebhookUrl('https://erp.example.edu/webhook').hostname).toBe('erp.example.edu');
  });

  it('encrypts/decrypts webhook secrets and produces deterministic HMAC signatures', () => {
    const raw = 'whsec_test_secret_123456';
    const env = encryptWebhookSecret(raw);
    expect(env).not.toContain(raw);
    expect(decryptWebhookSecret(env)).toBe(raw);
    const sig1 = signWebhookPayload(raw, 1700000000, '{"a":1}');
    const sig2 = signWebhookPayload(raw, 1700000000, '{"a":1}');
    expect(sig1).toBe(sig2);
    expect(sig1).toMatch(/^t=1700000000,v1=[0-9a-f]{64}$/);
  });

  it('round-trips pure-JS OOXML .xlsx with formula-injection protection', () => {
    const buf = buildXlsx([
      {
        name: 'Students',
        rows: [
          ['Name', 'FormulaTest', 'Marks'],
          ['Ananya', '=SUM(A1:A2)', 95.5],
        ],
      },
    ]);
    const parsed = parseXlsx(buf);
    expect(parsed.headers).toEqual(['Name', 'FormulaTest', 'Marks']);
    expect(parsed.rowCount).toBe(1);
    expect(parsed.rows[0][0]).toBe('Ananya');
    expect(parsed.rows[0][1]).toBe("'=SUM(A1:A2)");
    expect(parsed.rows[0][2]).toBe('95.5');
  });

  it('validates CORS origin allowlist (N1.07)', () => {
    const check = (origin: string | undefined) => {
      let allowed: boolean | undefined;
      allowOrigin(origin, (_err, ok) => {
        allowed = ok;
      });
      return allowed;
    };
    expect(check('http://localhost:5173')).toBe(true);
    expect(check('https://evil.attacker.example')).toBe(false);
  });
});

describe('W14 Integrations API routes', () => {
  it('issues scoped API key once without storing plaintext and supports revoke', async () => {
    const headers = await as(U.adminA);
    const createRes = await request(testApp)
      .post(`/campus/v1/orgs/${ORG_A}/integrations/api-keys`)
      .set(headers)
      .send({ name: 'Nightly SIS Sync', scopes: ['roster:read', 'results:read'] });

    expect(createRes.status).toBe(201);
    expect(createRes.headers['x-api-version']).toBe('1');
    expect(createRes.body.secret).toMatch(/^fc_live_/);

    const dbRow = await pool.query(`select key_hash from campus.org_api_keys where id = $1`, [createRes.body.key.id]);
    expect(dbRow.rows[0].key_hash).not.toBe(createRes.body.secret);
    expect(dbRow.rows[0].key_hash).toHaveLength(64);

    const listRes = await request(testApp)
      .get(`/campus/v1/orgs/${ORG_A}/integrations/api-keys`)
      .set(headers);
    expect(listRes.status).toBe(200);
    expect(listRes.body.keys[0].secret).toBeUndefined();

    const revokeRes = await request(testApp)
      .post(`/campus/v1/orgs/${ORG_A}/integrations/api-keys/${createRes.body.key.id}/revoke`)
      .set(headers)
      .send({});
    expect(revokeRes.status).toBe(200);
    expect(revokeRes.body.key.revokedAt).toBeTruthy();

    // Cross-org isolation
    const otherRes = await request(testApp)
      .get(`/campus/v1/orgs/${ORG_A}/integrations/api-keys`)
      .set(await as(U.adminB));
    expect(otherRes.status).toBe(403);
  });

  it('rejects SSRF webhook targets, accepts valid endpoint, and queues test delivery', async () => {
    const headers = await as(U.adminA);
    const bad = await request(testApp)
      .post(`/campus/v1/orgs/${ORG_A}/integrations/webhooks`)
      .set(headers)
      .send({ name: 'Bad', url: 'http://127.0.0.1:5000/hook', events: ['webhook.test'] });
    expect(bad.status).toBe(400);

    const ok = await request(testApp)
      .post(`/campus/v1/orgs/${ORG_A}/integrations/webhooks`)
      .set(headers)
      .send({ name: 'ERP Hook', url: 'https://erp.example.edu/hook', events: ['webhook.test'] });
    expect(ok.status).toBe(201);
    expect(ok.body.signingSecret).toMatch(/^whsec_/);

    const testPing = await request(testApp)
      .post(`/campus/v1/orgs/${ORG_A}/integrations/webhooks/${ok.body.webhook.id}/test`)
      .set(headers)
      .send({});
    expect(testPing.status).toBe(201);

    const deliveries = await request(testApp)
      .get(`/campus/v1/orgs/${ORG_A}/integrations/webhooks/${ok.body.webhook.id}/deliveries`)
      .set(headers);
    expect(deliveries.status).toBe(200);
    expect(deliveries.body.deliveries.length).toBe(1);
  });

  it('serves .xlsx template, parses uploaded .xlsx, serves OpenAPI 3.1, and reports real queue health', async () => {
    const headers = await as(U.adminA);
    const tpl = await request(testApp)
      .get(`/campus/v1/orgs/${ORG_A}/integrations/export-xlsx-template?kind=roster`)
      .set(headers)
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    expect(tpl.status).toBe(200);
    expect(tpl.headers['content-type']).toContain('spreadsheetml.sheet');

    const upload = await request(testApp)
      .post(`/campus/v1/orgs/${ORG_A}/integrations/import-preview`)
      .set(headers)
      .send({
        filename: 'roster.xlsx',
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        contentBase64: (tpl.body as Buffer).toString('base64'),
      });
    expect(upload.status).toBe(200);
    expect(upload.body.format).toBe('xlsx');
    expect(upload.body.rowCount).toBe(2);

    // Upload hardening (N1.08)
    const badExt = await request(testApp)
      .post(`/campus/v1/orgs/${ORG_A}/integrations/import-preview`)
      .set(headers)
      .send({ filename: 'malware.exe', contentBase64: Buffer.from('abc').toString('base64') });
    expect(badExt.status).toBe(400);

    const spec = await request(testApp)
      .get(`/campus/v1/orgs/${ORG_A}/integrations/openapi.json`)
      .set(headers);
    expect(spec.status).toBe(200);
    expect(spec.body.openapi).toBe('3.1.0');

    const queues = await request(testApp)
      .get(`/campus/v1/orgs/${ORG_A}/integrations/queues/health`)
      .set(headers);
    expect(queues.status).toBe(200);
    expect(queues.body.queues).toHaveLength(4);
  });

  it('restricts plan tier updates to platform admins', async () => {
    const deny = await request(testApp)
      .put(`/campus/v1/orgs/${ORG_A}/integrations/plan`)
      .set(await as(U.adminA))
      .send({ planCode: 'enterprise', seatLimit: 5000 });
    expect(deny.status).toBe(403);

    const allow = await request(testApp)
      .put(`/campus/v1/orgs/${ORG_A}/integrations/plan`)
      .set(await as(U.platAdmin))
      .send({ planCode: 'pro', seatLimit: 1500, retentionDays: 180, legalHold: true });
    expect(allow.status).toBe(200);
    expect(allow.body.plan.planCode).toBe('pro');
    expect(allow.body.plan.legalHold).toBe(true);
  });
});

describe('W14 Compliance API routes', () => {
  it('records immutable consent, evidence access, accessibility exceptions, incidents, data export/erasure, and privacy audit', async () => {
    const stuHeaders = await as(U.studentA);
    const adminHeaders = await as(U.adminA);

    // Consent ledger
    const consent = await request(testApp)
      .post(`/campus/v1/orgs/${ORG_A}/compliance/my/consents`)
      .set(stuHeaders)
      .send({
        consentType: 'privacy_notice',
        policyVersion: '2026.1',
        granted: true,
        disclosureSnapshot: 'Accepted DPDP exam privacy notice',
      });
    expect(consent.status).toBe(201);

    // Evidence access log
    const ev = await request(testApp)
      .post(`/campus/v1/orgs/${ORG_A}/compliance/evidence-access`)
      .set(adminHeaders)
      .send({
        targetType: 'snapshot',
        targetId: 'snap-w14-1',
        subjectUserId: U.studentA,
        action: 'view',
        reason: 'Manual verification of exam event',
      });
    expect(ev.status).toBe(201);

    // Accessibility exception
    const a11y = await request(testApp)
      .post(`/campus/v1/orgs/${ORG_A}/compliance/accessibility-exceptions`)
      .set(adminHeaders)
      .send({
        userId: U.studentA,
        exceptionType: 'webcam_exempt',
        justification: 'Approved accessibility accommodation',
      });
    expect(a11y.status).toBe(201);

    // Privacy incident lifecycle
    const inc = await request(testApp)
      .post(`/campus/v1/orgs/${ORG_A}/compliance/privacy-incidents`)
      .set(adminHeaders)
      .send({
        title: 'Test privacy review item',
        severity: 'low',
        affectedCount: 1,
        summary: 'Controlled drill entry for verification',
      });
    expect(inc.status).toBe(201);

    const closedInc = await request(testApp)
      .patch(`/campus/v1/orgs/${ORG_A}/compliance/privacy-incidents/${inc.body.incident.id}`)
      .set(adminHeaders)
      .send({ status: 'closed', containmentNote: 'Completed drill review' });
    expect(closedInc.status).toBe(200);
    expect(closedInc.body.incident.closedAt).toBeTruthy();

    // Data export workflow
    const expReq = await request(testApp)
      .post(`/campus/v1/orgs/${ORG_A}/compliance/data-requests`)
      .set(stuHeaders)
      .send({ kind: 'export', reason: 'Copy of personal assessment data' });
    expect(expReq.status).toBe(201);

    const expDone = await request(testApp)
      .post(`/campus/v1/orgs/${ORG_A}/compliance/data-requests/${expReq.body.request.id}/process`)
      .set(adminHeaders)
      .send({ action: 'approve_complete' });
    expect(expDone.status).toBe(200);
    expect(expDone.body.request.exportPayload.userId).toBe(U.studentA);

    // Non-destructive erasure workflow
    const eraseReq = await request(testApp)
      .post(`/campus/v1/orgs/${ORG_A}/compliance/data-requests`)
      .set(stuHeaders)
      .send({ kind: 'erasure', reason: 'Erase org PII after graduation' });
    expect(eraseReq.status).toBe(201);

    const eraseDone = await request(testApp)
      .post(`/campus/v1/orgs/${ORG_A}/compliance/data-requests/${eraseReq.body.request.id}/process`)
      .set(adminHeaders)
      .send({ action: 'approve_complete' });
    expect(eraseDone.status).toBe(200);
    expect(eraseDone.body.request.scope.erasureSummary.strategy).toBe('non_destructive_org_anonymisation');

    // Verify immutable consent row still exists after erasure
    const stillConsent = await pool.query(`select count(*)::int as c from campus.consent_records where id = $1`, [consent.body.consent.id]);
    expect(stillConsent.rows[0].c).toBe(1);

    // Privacy audit summary + histories browser
    const audit = await request(testApp)
      .get(`/campus/v1/orgs/${ORG_A}/compliance/privacy-audit`)
      .set(adminHeaders);
    expect(audit.status).toBe(200);
    expect(audit.body.evidenceAccess.total_views).toBeGreaterThanOrEqual(1);

    const hist = await request(testApp)
      .get(`/campus/v1/orgs/${ORG_A}/compliance/histories/evidence_access`)
      .set(adminHeaders);
    expect(hist.status).toBe(200);
    expect(hist.body.items.length).toBeGreaterThanOrEqual(1);
  });
});
