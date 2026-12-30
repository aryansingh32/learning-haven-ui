import crypto from 'node:crypto';
import { buildSebBundle, canonicalSebJson, expectedSebConfigKeyHash, isSafeSebUrl, verifySebHeaders } from '../services/seb';

describe('Safe Exam Browser (SEB) config & header verifier', () => {
  it('generates valid XML plist with deterministic SHA-256 configKey', () => {
    const opts = {
      examTitle: 'CS301 Mid-Sem',
      startUrl: 'https://campus.example.edu/college/tests/123',
      allowedUrlPatterns: ['https://campus.example.edu/*'],
      examKeySalt: 'a'.repeat(64),
      allowVirtualMachine: false,
      allowScreenCapture: false,
      enablePrintScreen: false,
    };
    const b1 = buildSebBundle(opts);
    const b2 = buildSebBundle(opts);
    expect(b1.configKey).toMatch(/^[a-f0-9]{64}$/);
    expect(b1.configKey).toBe(b2.configKey);
    expect(b1.plistXml).toContain('<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN"');
    expect(b1.plistXml).toContain('<key>startURL</key>');
    expect(b1.plistXml).toContain('https://campus.example.edu/college/tests/123');
    expect(b1.plistXml).toContain('<key>allowVirtualMachine</key>\n  <false/>');
    expect(b1.plistXml).toContain('<key>originatorVersion</key>');
    // originatorVersion is excluded from configKey hash calculation.
    expect(b1.configKey).toBe(crypto.createHash('sha256').update(canonicalSebJson(b1.configDict)).digest('hex'));
  });

  it('verifies X-SafeExamBrowser-ConfigKeyHash and rejects forged or missing headers', () => {
    const bundle = buildSebBundle({
      examTitle: 'Finals',
      startUrl: 'https://campus.example.edu/college/tests/999',
      allowedUrlPatterns: ['https://campus.example.edu/*'],
      examKeySalt: 'b'.repeat(64),
    });
    const reqUrl = 'https://campus.example.edu/campus/v1/my/assignments/999/start';
    const validHash = expectedSebConfigKeyHash(reqUrl, bundle.configKey);

    expect(verifySebHeaders({ requestUrl: reqUrl, configKey: bundle.configKey, configKeyHashHeader: validHash })).toEqual({
      ok: true,
      matched: 'config_key',
    });
    expect(verifySebHeaders({ requestUrl: reqUrl, configKey: bundle.configKey, configKeyHashHeader: '0'.repeat(64) }).ok).toBe(false);
    expect(verifySebHeaders({ requestUrl: reqUrl, configKey: bundle.configKey }).ok).toBe(false);
    expect(verifySebHeaders({ requestUrl: reqUrl + '?tamper=1', configKey: bundle.configKey, configKeyHashHeader: validHash }).ok).toBe(false);
  });

  it('computes identical configKey from quitPassword or persisted quitPasswordHash', () => {
    const base = {
      examTitle: 'OS Exam',
      startUrl: 'https://campus.example.edu/college/tests/456',
      allowedUrlPatterns: ['https://campus.example.edu/*'],
      examKeySalt: 'c'.repeat(64),
    };
    const bPlain = buildSebBundle({ ...base, quitPassword: 'my-secret-password' });
    const hash = crypto.createHash('sha256').update('my-secret-password', 'utf8').digest('hex');
    const bHash = buildSebBundle({ ...base, quitPasswordHash: hash });
    expect(bHash.configKey).toBe(bPlain.configKey);
    expect(bHash.plistXml).toContain(`<string>${hash}</string>`);
  });

  it('validates allowed SEB URLs (rejects javascript: and remote http://)', () => {
    expect(isSafeSebUrl('https://campus.example.edu/exam')).toBe(true);
    expect(isSafeSebUrl('http://127.0.0.1:5173/college')).toBe(true);
    expect(isSafeSebUrl('http://evil.example.com/exam')).toBe(false);
    expect(isSafeSebUrl('javascript:alert(1)')).toBe(false);
  });
});
