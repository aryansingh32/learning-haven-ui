/**
 * Integration tests for approved tracks & E2E regression fixes:
 *   1. Private file storage adapter (magic-byte sniffing, RLS org isolation, evidence audit).
 *   2. Isolated SQLite3 SQL query & schema sandbox (/question-types/sql/evaluate).
 *   3. Safe Exam Browser (.seb) plist generator, ConfigKey & RequestHash verifier.
 *   4. Scoped X-API-Key authentication middleware (/public-api/orgs/:orgId/*).
 *   5. Question Bank visibilitySql param binding as owner/admin (no 42P18/08P01).
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { SignJWT } from 'jose';
import request from 'supertest';
import { app } from '../app';
import { pool } from '../db';
import { expectedSebConfigKeyHash } from '../services/seb';

const SECRET = new TextEncoder().encode(process.env.SUPABASE_JWT_SECRET!);
const ISSUER = 'http://supabase.test/auth/v1';

const tok = (sub: string) =>
  new SignJWT({ role: 'authenticated' })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(sub)
    .setIssuer(ISSUER)
    .setAudience('authenticated')
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(SECRET);

const as = async (sub: string) => ({ Authorization: `Bearer ${await tok(sub)}` });

const U = {
  ownerA:  'f1000000-0000-0000-0000-000000000001',
  facultyA:'f1000000-0000-0000-0000-000000000002',
  studentA:'f1000000-0000-0000-0000-000000000003',
  ownerB:  'f2000000-0000-0000-0000-000000000001',
};
const ORG_A = 'f1111111-1111-0000-0000-00000000000a';
const ORG_B = 'f2222222-2222-0000-0000-00000000000b';
const BATCH_A = 'f1111111-1111-0000-0000-0000000000b1';
let assignmentId: string;
const tmpStorage = path.join(os.tmpdir(), `forge-storage-int-${Date.now()}`);

beforeAll(async () => {
  process.env.CAMPUS_LOCAL_STORAGE_DIR = tmpStorage;
  for (const [k, id] of Object.entries(U)) {
    const email = `${k.toLowerCase()}@track.test`;
    await pool.query(`insert into auth.users (id, email, email_confirmed_at) values ($1, $2, now())`, [id, email]);
    await pool.query(`insert into public.users (id, email, full_name) values ($1, $2, $3)`, [id, email, k]);
  }
  await pool.query(`insert into campus.organizations (id, slug, name) values ($1, 'track-a', 'Track A'), ($2, 'track-b', 'Track B')`, [ORG_A, ORG_B]);
  await pool.query(`insert into campus.batches (id, org_id, name) values ($1, $2, 'T-A')`, [BATCH_A, ORG_A]);
  await pool.query(
    `insert into campus.org_memberships (org_id, user_id, role, status) values
       ($1, $2, 'owner', 'active'),
       ($1, $3, 'faculty', 'active'),
       ($1, $4, 'student', 'active'),
       ($5, $6, 'owner', 'active')`,
    [ORG_A, U.ownerA, U.facultyA, U.studentA, ORG_B, U.ownerB]
  );
  await pool.query(`insert into campus.batch_members (org_id, batch_id, user_id) values ($1, $2, $3)`, [ORG_A, BATCH_A, U.studentA]);

  const t = await request(app).post(`/campus/v1/orgs/${ORG_A}/tests`).set(await as(U.facultyA)).send({ title: 'SEB Test', durationMinutes: 30 });
  expect(t.status).toBe(201);
  await request(app).post(`/campus/v1/orgs/${ORG_A}/tests/${t.body.id}/questions`).set(await as(U.facultyA))
    .send({ type: 'mcq', body: '2+2?', options: ['3', '4'], correct: [1], marks: 1 });
  await request(app).patch(`/campus/v1/orgs/${ORG_A}/tests/${t.body.id}`).set(await as(U.facultyA)).send({ published: true });
  const a = await request(app).post(`/campus/v1/orgs/${ORG_A}/assignments`).set(await as(U.ownerA)).send({
    batchId: BATCH_A, testId: t.body.id, title: 'SEB Mid-Sem', publish: true,
    opensAt: new Date(Date.now() - 60_000).toISOString(),
    closesAt: new Date(Date.now() + 3_600_000).toISOString(),
  });
  expect(a.status).toBe(201);
  assignmentId = a.body.id;
});

afterAll(async () => {
  await fs.promises.rm(tmpStorage, { recursive: true, force: true }).catch(() => {});
  await pool.end();
});

describe('question bank visibilitySql regression (owner / isOrgManager)', () => {
  it('serves GET /, /duplicates, POST /check-duplicate, and POST /import/preview without 42P18/08P01', async () => {
    const headers = await as(U.ownerA);
    const list = await request(app).get(`/campus/v1/orgs/${ORG_A}/question-bank`).set(headers);
    expect(list.status).toBe(200);
    expect(list.body.items.length).toBeGreaterThanOrEqual(1);

    const dups = await request(app).get(`/campus/v1/orgs/${ORG_A}/question-bank/duplicates`).set(headers);
    expect(dups.status).toBe(200);

    const check = await request(app).post(`/campus/v1/orgs/${ORG_A}/question-bank/check-duplicate`).set(headers)
      .send({ questionType: 'mcq', body: '2+2?', options: ['3', '4'] });
    expect(check.status).toBe(200);

    const prev = await request(app).post(`/campus/v1/orgs/${ORG_A}/question-bank/import/preview`).set(headers)
      .send({ csv: 'type,body,options,correct,marks\nmcq,Capital of France?,Paris|London,0,1\n' });
    expect(prev.status).toBe(200);
  });
});

describe('private file storage adapter & magic-byte validation', () => {
  const validPng = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
  const validPdf = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\n%%EOF', 'utf8');
  const fakePngHtml = Buffer.from('<html><script>alert(1)</script></html>', 'utf8');

  it('rejects malformed base64 and spoofed HTML/SVG disguised as PNG', async () => {
    const malformed = await request(app).post(`/campus/v1/orgs/${ORG_A}/files/upload`).set(await as(U.facultyA)).send({
      purpose: 'question_image',
      entityType: 'question',
      fileName: 'bad.png',
      mimeType: 'image/png',
      contentBase64: 'not-valid-base64!!!',
    });
    expect(malformed.status).toBe(400);
    expect(malformed.body.error).toMatch(/base64/i);

    const bad = await request(app).post(`/campus/v1/orgs/${ORG_A}/files/upload`).set(await as(U.facultyA)).send({
      purpose: 'question_image',
      entityType: 'question',
      fileName: 'xss.png',
      mimeType: 'image/png',
      contentBase64: fakePngHtml.toString('base64'),
    });
    expect(bad.status).toBe(400);
    expect(bad.body.error).toMatch(/html|svg/i);
  });

  it('uploads valid PNG/PDF, enforces org isolation, signs download URL, and deletes non-evidence file', async () => {
    const up = await request(app).post(`/campus/v1/orgs/${ORG_A}/files/upload`).set(await as(U.facultyA)).send({
      purpose: 'question_image',
      entityType: 'question',
      fileName: 'diagram.png',
      mimeType: 'image/png',
      contentBase64: validPng.toString('base64'),
    });
    expect(up.status).toBe(201);
    const fileId = up.body.id;

    // Cross-org denied.
    expect((await request(app).get(`/campus/v1/orgs/${ORG_A}/files/${fileId}/download-url`).set(await as(U.ownerB))).status).toBe(404);
    expect((await request(app).get(`/campus/v1/orgs/${ORG_B}/files/${fileId}/download-url`).set(await as(U.ownerB))).status).toBe(404);

    // Same-org signed URL works.
    const dl = await request(app).get(`/campus/v1/orgs/${ORG_A}/files/${fileId}/download-url`).set(await as(U.ownerA));
    expect(dl.status).toBe(200);
    expect(dl.body.url).toContain('diagram.png');

    // Incident evidence cannot be deleted directly.
    const ev = await request(app).post(`/campus/v1/orgs/${ORG_A}/files/upload`).set(await as(U.ownerA)).send({
      purpose: 'incident_evidence',
      entityType: 'incident',
      fileName: 'proof.pdf',
      mimeType: 'application/pdf',
      contentBase64: validPdf.toString('base64'),
    });
    expect(ev.status).toBe(201);
    const evDl = await request(app).get(`/campus/v1/orgs/${ORG_A}/files/${ev.body.id}/download-url`).set(await as(U.ownerA));
    expect(evDl.status).toBe(200);
    const evLog = await pool.query(`select target_type, action from campus.evidence_access_logs where org_id = $1 and target_id = $2`, [ORG_A, ev.body.id]);
    expect(evLog.rows).toEqual([{ target_type: 'incident_bundle', action: 'download' }]);
    expect((await request(app).delete(`/campus/v1/orgs/${ORG_A}/files/${ev.body.id}`).set(await as(U.ownerA))).status).toBe(403);

    // Non-evidence file deletes cleanly.
    expect((await request(app).delete(`/campus/v1/orgs/${ORG_A}/files/${fileId}`).set(await as(U.facultyA))).status).toBe(204);
  });
});

describe('isolated SQL query & schema sandbox route', () => {
  it('grades valid SQL SELECT and rejects DROP TABLE', async () => {
    const ok = await request(app).post(`/campus/v1/orgs/${ORG_A}/question-types/sql/evaluate`).set(await as(U.facultyA)).send({
      mode: 'sql_query',
      setupSql: `CREATE TABLE t (id INT, v TEXT); INSERT INTO t VALUES (1, 'a'), (2, 'b');`,
      studentSql: `SELECT v FROM t WHERE id = 2`,
      testCases: [{ id: 'c1', expectedRows: [['b']] }],
    });
    expect(ok.status).toBe(200);
    expect(ok.body.passed).toBe(1);

    const drop = await request(app).post(`/campus/v1/orgs/${ORG_A}/question-types/sql/evaluate`).set(await as(U.facultyA)).send({
      mode: 'sql_query',
      setupSql: `CREATE TABLE t (id INT);`,
      studentSql: `DROP TABLE t`,
      testCases: [{ id: 'c1', expectedRows: [] }],
    });
    expect(drop.status).toBe(200);
    expect(drop.body.passed).toBe(0);
    expect(drop.body.cases[0].error).toMatch(/disallowed/i);
  });
});

describe('Safe Exam Browser (.seb) config & header verification', () => {
  it('saves config, downloads valid .seb XML plist, and verifies ConfigKeyHash', async () => {
    const save = await request(app).put(`/campus/v1/orgs/${ORG_A}/security/assignments/${assignmentId}/seb`).set(await as(U.ownerA)).send({
      enabled: true,
      allowedUrlPatterns: ['https://campus.example.edu/*'],
      quitPassword: 'exit-password-1',
      allowVirtualMachine: false,
      allowScreenCapture: false,
    });
    expect(save.status).toBe(200);
    const configKey: string = save.body.config.configKey;
    expect(configKey).toMatch(/^[a-f0-9]{64}$/);

    const dl = await request(app).get(`/campus/v1/orgs/${ORG_A}/security/assignments/${assignmentId}/seb/download`).set(await as(U.studentA));
    expect(dl.status).toBe(200);
    expect(dl.headers['content-type']).toContain('application/seb');
    expect(dl.text).toContain('<!DOCTYPE plist');
    expect(dl.text).toContain('<key>startURL</key>');

    // Verify valid vs forged header hash.
    const reqUrl = `https://campus.example.edu/campus/v1/my/assignments/${assignmentId}/start`;
    const valid = await request(app).post(`/campus/v1/orgs/${ORG_A}/security/assignments/${assignmentId}/seb/verify`).set(await as(U.ownerA)).send({
      requestUrl: reqUrl,
      configKeyHash: expectedSebConfigKeyHash(reqUrl, configKey),
    });
    expect(valid.body).toEqual({ ok: true, matched: 'config_key' });

    const forged = await request(app).post(`/campus/v1/orgs/${ORG_A}/security/assignments/${assignmentId}/seb/verify`).set(await as(U.ownerA)).send({
      requestUrl: reqUrl,
      configKeyHash: crypto.randomBytes(32).toString('hex'),
    });
    expect(forged.body.ok).toBe(false);

    // Updating settings without re-sending quitPassword keeps hashedQuitPassword in both configKey and downloaded .seb plist.
    const quitHash = crypto.createHash('sha256').update('exit-password-1', 'utf8').digest('hex');
    const updateWithoutPw = await request(app).put(`/campus/v1/orgs/${ORG_A}/security/assignments/${assignmentId}/seb`).set(await as(U.ownerA)).send({
      enabled: true,
      allowedUrlPatterns: ['https://campus.example.edu/*'],
      allowVirtualMachine: true,
      allowScreenCapture: false,
    });
    expect(updateWithoutPw.status).toBe(200);
    expect(updateWithoutPw.body.config.configKey).not.toBe(configKey);
    const dlAfter = await request(app).get(`/campus/v1/orgs/${ORG_A}/security/assignments/${assignmentId}/seb/download`).set(await as(U.studentA));
    expect(dlAfter.status).toBe(200);
    expect(dlAfter.text).toContain(quitHash);
  });
});

describe('scoped X-API-Key authentication middleware', () => {
  it('authorizes matching org + scope and blocks wrong org, wrong scope, missing, and revoked keys', async () => {
    const created = await request(app).post(`/campus/v1/orgs/${ORG_A}/integrations/api-keys`).set(await as(U.ownerA)).send({
      name: 'ERP Sync Key',
      scopes: ['assignments:read'],
    });
    expect(created.status).toBe(201);
    const secret: string = created.body.secret;
    const keyId: string = created.body.key.id;

    // Missing header -> 401
    expect((await request(app).get(`/campus/v1/public-api/orgs/${ORG_A}/assignments`)).status).toBe(401);
    // Valid key + matching scope + matching org -> 200
    const ok = await request(app).get(`/campus/v1/public-api/orgs/${ORG_A}/assignments`).set('X-API-Key', secret);
    expect(ok.status).toBe(200);
    expect(ok.body.items.some((a: { id: string }) => a.id === assignmentId)).toBe(true);
    // Wrong scope -> 403
    expect((await request(app).get(`/campus/v1/public-api/orgs/${ORG_A}/results`).set('X-API-Key', secret)).status).toBe(403);
    // Wrong org -> 401
    expect((await request(app).get(`/campus/v1/public-api/orgs/${ORG_B}/assignments`).set('X-API-Key', secret)).status).toBe(401);
    // Revoke -> 401
    expect((await request(app).post(`/campus/v1/orgs/${ORG_A}/integrations/api-keys/${keyId}/revoke`).set(await as(U.ownerA))).status).toBe(200);
    expect((await request(app).get(`/campus/v1/public-api/orgs/${ORG_A}/assignments`).set('X-API-Key', secret)).status).toBe(401);
  });
});
