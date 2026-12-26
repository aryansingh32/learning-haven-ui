// W14 — Integrations Router: Scoped API Keys, Signed Outbound Webhooks with
//       SSRF Guard & Exponential Retry Queue, Pure-JS OOXML .xlsx Import/Export,
//       OpenAPI 3.1 Spec, Real Queue Health Monitor & Plan-Tier Entitlements.
//
// Mount point (owned by orchestrator in apps/campus-api/src/app.ts):
//   api.use('/orgs/:orgId/integrations', requireOrgModule('integrations'), integrationsRouter);
//
// Checklist IDs: A6.03, L1.05, L1.06, L1.08, M1.01, M1.11, M1.12, M1.13, M1.15, N1.08, N3.07

import crypto from 'crypto';
import dns from 'dns/promises';
import http from 'http';
import https from 'https';
import net from 'net';
import zlib from 'zlib';
import { Router } from 'express';
import { z } from 'zod';
import { MODULE_IDS } from '@repo/assessment-core';
import { userOf } from '../auth';
import { asSystem, asUser } from '../db';
import { badRequest, forbidden, HttpError, notFound } from '../errors';
import { hasPermission, requireAnyPermission, requirePermission } from '../permissions';
import { logExport } from '../services/audit';

export const integrationsRouter = Router({ mergeParams: true });

// M1.12: Explicit API versioning header on all responses from this router.
integrationsRouter.use((_req, res, next) => {
  res.setHeader('X-API-Version', '1');
  next();
});

const uuid = z.string().uuid();

const API_KEY_SCOPES = [
  'roster:read',
  'roster:write',
  'assignments:read',
  'assignments:write',
  'results:read',
  'analytics:read',
  'webhooks:manage',
  'exports:read',
] as const;

const WEBHOOK_EVENTS = [
  'webhook.test',
  'assignment.published',
  'attempt.submitted',
  'result.published',
  'incident.opened',
  'incident.resolved',
  'roster.updated',
  'data_request.completed',
] as const;

const PLAN_CODES = ['pilot', 'standard', 'pro', 'enterprise'] as const;

const MAX_XLSX_UPLOAD_BYTES = 5 * 1024 * 1024;
const MAX_XLSX_ENTRIES = 64;
const MAX_XLSX_UNCOMPRESSED_BYTES = 16 * 1024 * 1024;

function orgIdOf(req: { params: Record<string, string | string[]> }): string {
  const raw = req.params.orgId;
  if (typeof raw !== 'string') throw badRequest('Organization context is required.');
  return uuid.parse(raw);
}

// -----------------------------------------------------------------------------
// Crypto helpers: SHA-256 key hashes + AES-256-GCM webhook signing secrets
// -----------------------------------------------------------------------------

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function webhookMasterKey(): Buffer {
  const raw = process.env.WEBHOOK_SECRET_KEY;
  if (!raw || raw.trim().length < 32) {
    throw new HttpError(
      503,
      'Webhook encryption key is not configured. Set WEBHOOK_SECRET_KEY (min 32 chars) on campus-api.',
      undefined,
      'WEBHOOK_KEY_MISSING',
    );
  }
  return crypto.createHash('sha256').update(`forge-campus:webhook-secret:v1:${raw}`, 'utf8').digest();
}

export function encryptWebhookSecret(plaintext: string): string {
  const key = webhookMasterKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
}

export function decryptWebhookSecret(envelope: string): string {
  const parts = envelope.split(':');
  if (parts.length !== 4 || parts[0] !== 'v1') {
    throw new Error('Malformed webhook secret envelope');
  }
  const key = webhookMasterKey();
  const iv = Buffer.from(parts[1], 'base64');
  const tag = Buffer.from(parts[2], 'base64');
  const ciphertext = Buffer.from(parts[3], 'base64');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
}

export function signWebhookPayload(secret: string, timestampSec: number, rawBody: string): string {
  const mac = crypto.createHmac('sha256', secret).update(`${timestampSec}.${rawBody}`, 'utf8').digest('hex');
  return `t=${timestampSec},v1=${mac}`;
}

// -----------------------------------------------------------------------------
// SSRF guard: reject loopback, private, link-local, metadata & non-HTTP(S) URLs
// -----------------------------------------------------------------------------

function isBlockedIpv4(ip: string): boolean {
  const octets = ip.split('.').map((n) => Number(n));
  if (octets.length !== 4 || octets.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a, b] = octets;
  if (a === 0 || a === 10 || a === 127) return true; // unspecified, RFC1918, loopback
  if (a === 169 && b === 254) return true; // link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // RFC1918
  if (a === 192 && b === 168) return true; // RFC1918
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  if (a >= 224) return true; // multicast & reserved
  return false;
}

function parseIpv6ToBigInt(raw: string): bigint | null {
  let normalized = raw.trim().toLowerCase().replace(/^\[|\]$/g, '');
  const zoneIdx = normalized.indexOf('%');
  if (zoneIdx !== -1) normalized = normalized.slice(0, zoneIdx);

  // Convert trailing dotted-quad IPv4 (e.g. ::ffff:127.0.0.1) to two hex hextets.
  const lastColon = normalized.lastIndexOf(':');
  if (lastColon !== -1 && normalized.includes('.')) {
    const v4Part = normalized.slice(lastColon + 1);
    const octets = v4Part.split('.').map(Number);
    if (octets.length !== 4 || octets.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
    const hi = ((octets[0] << 8) | octets[1]).toString(16);
    const lo = ((octets[2] << 8) | octets[3]).toString(16);
    normalized = `${normalized.slice(0, lastColon + 1)}${hi}:${lo}`;
  }

  const halves = normalized.split('::');
  if (halves.length > 2) return null;
  const left = halves[0] ? halves[0].split(':') : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  let groups: string[];
  if (halves.length === 2) {
    const missing = 8 - (left.length + right.length);
    if (missing < 0) return null;
    groups = [...left, ...Array<string>(missing).fill('0'), ...right];
  } else {
    if (left.length !== 8) return null;
    groups = left;
  }

  let value = 0n;
  for (const g of groups) {
    if (!/^[0-9a-f]{1,4}$/.test(g)) return null;
    value = (value << 16n) | BigInt(parseInt(g, 16));
  }
  return value;
}

function uint32ToIpv4(n: bigint): string {
  const v = Number(n & 0xffffffffn);
  return `${(v >>> 24) & 255}.${(v >>> 16) & 255}.${(v >>> 8) & 255}.${v & 255}`;
}

export function isBlockedIp(rawIp: string): boolean {
  let ip = rawIp.trim().toLowerCase().replace(/^\[|\]$/g, '');
  const zoneIdx = ip.indexOf('%');
  if (zoneIdx !== -1) ip = ip.slice(0, zoneIdx);
  const version = net.isIP(ip);
  if (version === 4) return isBlockedIpv4(ip);
  if (version === 6) {
    const addr = parseIpv6ToBigInt(ip);
    if (addr === null) return true;
    if (addr === 0n || addr === 1n) return true; // ::/128, ::1/128
    const hi96 = addr >> 32n;
    if (hi96 === 0xffffn) return isBlockedIpv4(uint32ToIpv4(addr)); // ::ffff:0:0/96 (both dotted & hex forms)
    if (hi96 === 0x0064ff9b0000000000000000n) return isBlockedIpv4(uint32ToIpv4(addr)); // 64:ff9b::/96 NAT64
    if ((addr >> 112n) === 0x2002n) return isBlockedIpv4(uint32ToIpv4((addr >> 80n) & 0xffffffffn)); // 2002::/16 6to4
    if ((addr >> 118n) === 0x3fan) return true; // fe80::/10 link-local
    if ((addr >> 121n) === 0x7en) return true; // fc00::/7 ULA
    if ((addr >> 120n) === 0xffn) return true; // ff00::/8 multicast
    return false;
  }
  return true;
}

export function validateWebhookUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw badRequest('Webhook URL is not a valid URL.');
  }
  const isProd = process.env.NODE_ENV === 'production';
  if (isProd && parsed.protocol !== 'https:') {
    throw badRequest('Webhook URL must use https:// in production.');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw badRequest('Webhook URL must use https:// or http://.');
  }
  if (parsed.port) {
    const allowedPorts = isProd ? new Set(['443']) : new Set(['80', '443']);
    if (!allowedPorts.has(parsed.port)) {
      throw badRequest(isProd ? 'Webhook URL must use port 443 in production.' : 'Webhook URL port must be 80 or 443.');
    }
  }
  if (parsed.username || parsed.password) {
    throw badRequest('Webhook URL must not embed credentials.');
  }
  const host = parsed.hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.home.arpa') ||
    host === 'metadata.google.internal'
  ) {
    throw badRequest('Webhook URL cannot target loopback or internal hostnames.');
  }
  if (net.isIP(host) && isBlockedIp(host)) {
    throw badRequest('Webhook URL cannot target private, loopback, or link-local IP addresses.');
  }
  return parsed;
}

async function resolvePublicIp(hostname: string): Promise<{ address: string; family: 4 | 6 }> {
  const host = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  const literalFamily = net.isIP(host);
  if (literalFamily === 4 || literalFamily === 6) {
    if (isBlockedIp(host)) throw new Error('Blocked IP address');
    return { address: host, family: literalFamily };
  }
  const records = await dns.lookup(host, { all: true });
  if (records.length === 0) throw new Error('Hostname did not resolve');
  for (const r of records) {
    if (isBlockedIp(r.address)) {
      throw new Error(`Blocked destination IP (${r.address})`);
    }
  }
  const chosen = records[0];
  return { address: chosen.address, family: chosen.family === 6 ? 6 : 4 };
}

function postWebhookPinned(
  parsed: URL,
  pinned: { address: string; family: 4 | 6 },
  headers: Record<string, string>,
  bodyStr: string,
  timeoutMs = 8000,
): Promise<{ status: number }> {
  return new Promise((resolve, reject) => {
    const isHttps = parsed.protocol === 'https:';
    const port = parsed.port ? Number(parsed.port) : isHttps ? 443 : 80;
    const path = `${parsed.pathname}${parsed.search}`;
    const bodyBuf = Buffer.from(bodyStr, 'utf8');
    const hostname = parsed.hostname.replace(/^\[|\]$/g, '');

    const reqFn = isHttps ? https.request : http.request;
    const req = reqFn(
      {
        host: hostname,
        port,
        path,
        method: 'POST',
        headers: {
          ...headers,
          Host: parsed.host,
          'Content-Length': String(bodyBuf.length),
        },
        lookup: (_host, _opts, cb) => {
          cb(null, pinned.address, pinned.family);
        },
        ...(isHttps ? { servername: hostname } : {}),
      },
      (res) => {
        // Drain and discard response body so sockets are always released safely.
        res.resume();
        resolve({ status: res.statusCode ?? 0 });
      },
    );

    req.setTimeout(timeoutMs, () => {
      req.destroy(new Error(`Webhook request timed out after ${timeoutMs}ms`));
    });
    req.on('error', reject);
    req.write(bodyBuf);
    req.end();
  });
}

// -----------------------------------------------------------------------------
// Pure-JS OOXML (.xlsx) Generator & Safe Server-Side Parser (zero new deps)
// -----------------------------------------------------------------------------

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC32_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
}

function safeCodePoint(cp: number, fallback: string): string {
  return Number.isInteger(cp) && cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : fallback;
}

function unescapeXml(value: string): string {
  return value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (m, n) => safeCodePoint(Number(n), m))
    .replace(/&#x([0-9a-fA-F]+);/g, (m, h) => safeCodePoint(parseInt(h, 16), m))
    .replace(/&amp;/g, '&');
}

function colLetters(index: number): string {
  let n = index + 1;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

function colIndexFromRef(ref: string): number {
  const letters = ref.match(/^[A-Z]+/i)?.[0]?.toUpperCase() ?? 'A';
  let idx = 0;
  for (const ch of letters) idx = idx * 26 + (ch.charCodeAt(0) - 64);
  return Math.max(0, idx - 1);
}

function buildZip(entries: Array<{ name: string; data: Buffer }>): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8');
    const compressed = zlib.deflateRawSync(entry.data);
    const crc = crc32(entry.data);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4); // version needed
    local.writeUInt16LE(0, 6); // flags
    local.writeUInt16LE(8, 8); // deflate
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(entry.data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    localParts.push(local, nameBuf, compressed);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4); // version made by
    central.writeUInt16LE(20, 6); // version needed
    central.writeUInt16LE(0, 8);
    central.writeUInt16LE(8, 10); // deflate
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(0, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(entry.data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    centralParts.push(central, nameBuf);

    offset += local.length + nameBuf.length + compressed.length;
  }

  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralBuf, eocd]);
}

function unzipSafe(zipBuf: Buffer): Map<string, Buffer> {
  if (zipBuf.length > MAX_XLSX_UPLOAD_BYTES) {
    throw badRequest(`Uploaded .xlsx exceeds ${Math.round(MAX_XLSX_UPLOAD_BYTES / (1024 * 1024))} MB limit.`);
  }
  let eocdOffset = -1;
  for (let i = zipBuf.length - 22; i >= Math.max(0, zipBuf.length - 65557); i--) {
    if (zipBuf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) throw badRequest('Invalid .xlsx file (missing ZIP directory).');

  const entryCount = zipBuf.readUInt16LE(eocdOffset + 10);
  const centralOffset = zipBuf.readUInt32LE(eocdOffset + 16);
  if (entryCount > MAX_XLSX_ENTRIES) {
    throw badRequest('Invalid .xlsx file (too many archive entries).');
  }

  const out = new Map<string, Buffer>();
  let pos = centralOffset;
  let totalUncompressed = 0;

  for (let i = 0; i < entryCount; i++) {
    if (pos + 46 > zipBuf.length || zipBuf.readUInt32LE(pos) !== 0x02014b50) {
      throw badRequest('Corrupt .xlsx archive directory.');
    }
    const method = zipBuf.readUInt16LE(pos + 10);
    const compSize = zipBuf.readUInt32LE(pos + 20);
    const uncompSize = zipBuf.readUInt32LE(pos + 24);
    const nameLen = zipBuf.readUInt16LE(pos + 28);
    const extraLen = zipBuf.readUInt16LE(pos + 30);
    const commentLen = zipBuf.readUInt16LE(pos + 32);
    const localOffset = zipBuf.readUInt32LE(pos + 42);
    const name = zipBuf.subarray(pos + 46, pos + 46 + nameLen).toString('utf8');
    pos += 46 + nameLen + extraLen + commentLen;

    if (name.includes('..') || name.startsWith('/')) {
      throw badRequest('Invalid entry path inside .xlsx archive.');
    }
    if (localOffset + 30 > zipBuf.length || zipBuf.readUInt32LE(localOffset) !== 0x04034b50) {
      throw badRequest('Corrupt .xlsx entry header.');
    }
    const localNameLen = zipBuf.readUInt16LE(localOffset + 26);
    const localExtraLen = zipBuf.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    if (dataStart + compSize > zipBuf.length) {
      throw badRequest('Truncated .xlsx entry payload.');
    }
    const remainingBudget = MAX_XLSX_UNCOMPRESSED_BYTES - totalUncompressed;
    if (remainingBudget <= 0) {
      throw badRequest('Expanded .xlsx exceeds safety size limit.');
    }
    const compressedSlice = zipBuf.subarray(dataStart, dataStart + compSize);
    let data: Buffer;
    if (method === 0) {
      if (compressedSlice.length > remainingBudget) {
        throw badRequest('Expanded .xlsx exceeds safety size limit.');
      }
      data = Buffer.from(compressedSlice);
    } else if (method === 8) {
      try {
        data = zlib.inflateRawSync(compressedSlice, { maxOutputLength: remainingBudget });
      } catch {
        throw badRequest('Expanded .xlsx exceeds safety size limit or contains corrupt compressed data.');
      }
    } else {
      throw badRequest(`Unsupported compression method (${method}) inside .xlsx.`);
    }
    totalUncompressed += data.length;
    if (totalUncompressed > MAX_XLSX_UNCOMPRESSED_BYTES) {
      throw badRequest('Expanded .xlsx exceeds safety size limit.');
    }
    out.set(name, data);
  }
  return out;
}

export type SheetCell = string | number | boolean | null | undefined;
export interface XlsxSheet {
  name: string;
  rows: SheetCell[][];
}

function safeSpreadsheetText(raw: string): string {
  // Neutralize formula injection in spreadsheet cells that begin with formula triggers.
  return /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
}

export function buildXlsx(sheets: XlsxSheet[]): Buffer {
  const safeSheets = sheets.length > 0 ? sheets : [{ name: 'Sheet1', rows: [['Empty']] }];
  const entries: Array<{ name: string; data: Buffer }> = [];

  const contentTypes = [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">',
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>',
    '<Default Extension="xml" ContentType="application/xml"/>',
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>',
    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>',
    ...safeSheets.map(
      (_, i) =>
        `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
    ),
    '</Types>',
  ].join('');
  entries.push({ name: '[Content_Types].xml', data: Buffer.from(contentTypes, 'utf8') });

  entries.push({
    name: '_rels/.rels',
    data: Buffer.from(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
        '</Relationships>',
      'utf8',
    ),
  });

  entries.push({
    name: 'xl/styles.xml',
    data: Buffer.from(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
        '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>' +
        '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
        '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
        '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
        '<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>' +
        '</styleSheet>',
      'utf8',
    ),
  });

  const workbookSheets = safeSheets
    .map((s, i) => {
      const cleanName = escapeXml(s.name.replace(/[\\/?*\[\]:]/g, ' ').trim().slice(0, 31) || `Sheet${i + 1}`);
      return `<sheet name="${cleanName}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`;
    })
    .join('');
  entries.push({
    name: 'xl/workbook.xml',
    data: Buffer.from(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
        `<sheets>${workbookSheets}</sheets></workbook>`,
      'utf8',
    ),
  });

  const rels = safeSheets
    .map(
      (_, i) =>
        `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
    )
    .join('') +
    `<Relationship Id="rId${safeSheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>`;
  entries.push({
    name: 'xl/_rels/workbook.xml.rels',
    data: Buffer.from(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels}</Relationships>`,
      'utf8',
    ),
  });

  safeSheets.forEach((sheet, idx) => {
    const rowXml = sheet.rows
      .map((row, rIdx) => {
        const styleAttr = rIdx === 0 ? ' s="1"' : '';
        const cells = row
          .map((cell, cIdx) => {
            const ref = `${colLetters(cIdx)}${rIdx + 1}`;
            if (cell === null || cell === undefined) return `<c r="${ref}"${styleAttr}/>`;
            if (typeof cell === 'number' && Number.isFinite(cell)) {
              return `<c r="${ref}"${styleAttr} t="n"><v>${cell}</v></c>`;
            }
            if (typeof cell === 'boolean') {
              return `<c r="${ref}"${styleAttr} t="b"><v>${cell ? 1 : 0}</v></c>`;
            }
            const text = safeSpreadsheetText(String(cell));
            return `<c r="${ref}"${styleAttr} t="inlineStr"><is><t xml:space="preserve">${escapeXml(text)}</t></is></c>`;
          })
          .join('');
        return `<row r="${rIdx + 1}">${cells}</row>`;
      })
      .join('');
    entries.push({
      name: `xl/worksheets/sheet${idx + 1}.xml`,
      data: Buffer.from(
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
          `<sheetData>${rowXml}</sheetData></worksheet>`,
        'utf8',
      ),
    });
  });

  return buildZip(entries);
}

export function parseXlsx(zipBuf: Buffer): { headers: string[]; rows: string[][]; rowCount: number } {
  const files = unzipSafe(zipBuf);
  const sharedStringsXml = files.get('xl/sharedStrings.xml')?.toString('utf8') ?? '';
  const sharedStrings: string[] = [];
  if (sharedStringsXml) {
    const siMatches = sharedStringsXml.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g);
    for (const m of siMatches) {
      const text = [...m[1].matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((t) => unescapeXml(t[1])).join('');
      sharedStrings.push(text);
    }
  }
  const sheetBuf = files.get('xl/worksheets/sheet1.xml');
  if (!sheetBuf) throw badRequest('Could not find xl/worksheets/sheet1.xml in the uploaded .xlsx file.');
  const sheetXml = sheetBuf.toString('utf8');

  const parsedRows: string[][] = [];
  for (const rowMatch of sheetXml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    const cells: string[] = [];
    for (const cellMatch of rowMatch[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = cellMatch[1];
      const body = cellMatch[2] ?? '';
      const ref = attrs.match(/\br="([^"]+)"/)?.[1] ?? 'A1';
      const type = attrs.match(/\bt="([^"]+)"/)?.[1] ?? '';
      const col = colIndexFromRef(ref);
      let value = '';
      if (!body) {
        value = '';
      } else if (type === 's') {
        const idx = Number(body.match(/<v[^>]*>([\s\S]*?)<\/v>/)?.[1] ?? '-1');
        value = Number.isInteger(idx) && idx >= 0 ? (sharedStrings[idx] ?? '') : '';
      } else if (type === 'inlineStr') {
        value = [...body.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((t) => unescapeXml(t[1])).join('');
      } else if (type === 'b') {
        value = body.match(/<v[^>]*>([\s\S]*?)<\/v>/)?.[1] === '1' ? 'TRUE' : 'FALSE';
      } else {
        value = unescapeXml(body.match(/<v[^>]*>([\s\S]*?)<\/v>/)?.[1] ?? '');
      }
      cells[col] = value;
    }
    parsedRows.push(Array.from(cells, (x) => x ?? ''));
  }

  const headers = parsedRows[0] ?? [];
  const dataRows = parsedRows.slice(1).filter((r) => r.some((cell) => cell.trim().length > 0));
  return { headers, rows: dataRows, rowCount: dataRows.length };
}

function parseCsvSimple(text: string): { headers: string[]; rows: string[][]; rowCount: number } {
  const lines: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      if (row.some((c) => c.trim().length > 0)) lines.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell);
  if (row.some((c) => c.trim().length > 0)) lines.push(row);
  const headers = lines[0] ?? [];
  const rows = lines.slice(1);
  return { headers, rows, rowCount: rows.length };
}

// -----------------------------------------------------------------------------
// 1. Scoped API Keys (L1.05, M1.13)
// -----------------------------------------------------------------------------

const createApiKeySchema = z.object({
  name: z.string().trim().min(2).max(120),
  scopes: z.array(z.enum(API_KEY_SCOPES)).min(1).max(8),
  expiresAt: z.string().datetime().nullable().optional(),
});

integrationsRouter.get('/api-keys', async (req, res) => {
  const orgId = orgIdOf(req);
  const userId = userOf(req);
  await requireAnyPermission(userId, orgId, ['org.manage', 'audit.view']);

  const keys = await asUser(userId, async (db) => {
    const { rows } = await db.query(
      `select id, name, key_prefix, scopes, created_by, last_used_at, expires_at, revoked_at, created_at
         from campus.org_api_keys
        where org_id = $1
        order by created_at desc`,
      [orgId],
    );
    return rows;
  });

  res.json({
    keys: keys.map((k) => ({
      id: k.id,
      name: k.name,
      keyPrefix: k.key_prefix,
      scopes: k.scopes,
      createdBy: k.created_by,
      lastUsedAt: k.last_used_at,
      expiresAt: k.expires_at,
      revokedAt: k.revoked_at,
      createdAt: k.created_at,
    })),
    availableScopes: API_KEY_SCOPES,
    authMiddlewareStatus: 'pending',
    note: 'Scoped API keys can be provisioned and revoked here, but X-API-Key authentication middleware is pending and keys are not yet accepted on public API endpoints.',
  });
});

integrationsRouter.post('/api-keys', async (req, res) => {
  const orgId = orgIdOf(req);
  const userId = userOf(req);
  await requirePermission(userId, orgId, 'org.manage');

  const parsed = createApiKeySchema.parse(req.body);
  if (parsed.expiresAt && new Date(parsed.expiresAt).getTime() <= Date.now()) {
    throw badRequest('Expiry date must be in the future.');
  }

  const secretBytes = crypto.randomBytes(24).toString('hex');
  const rawKey = `fc_live_${secretBytes}`;
  const keyPrefix = rawKey.slice(0, 14);
  const keyHash = sha256Hex(rawKey);
  const uniqueScopes = [...new Set(parsed.scopes)];

  const created = await asUser(userId, async (db) => {
    const { rows } = await db.query(
      `insert into campus.org_api_keys (org_id, name, key_prefix, key_hash, scopes, created_by, expires_at)
       values ($1, $2, $3, $4, $5, $6, $7)
       returning id, name, key_prefix, scopes, expires_at, created_at`,
      [orgId, parsed.name, keyPrefix, keyHash, uniqueScopes, userId, parsed.expiresAt ?? null],
    );
    return rows[0];
  });

  res.status(201).json({
    key: {
      id: created.id,
      name: created.name,
      keyPrefix: created.key_prefix,
      scopes: created.scopes,
      expiresAt: created.expires_at,
      revokedAt: null,
      createdAt: created.created_at,
    },
    // Returned ONCE at creation — never stored in plaintext.
    secret: rawKey,
    authMiddlewareStatus: 'pending',
    warning: 'Copy this API key now. For security, it will never be shown again. Note: X-API-Key authentication middleware is pending and keys are not yet accepted on public API endpoints.',
  });
});

integrationsRouter.post('/api-keys/:id/revoke', async (req, res) => {
  const orgId = orgIdOf(req);
  const userId = userOf(req);
  const keyId = uuid.parse(req.params.id);
  await requirePermission(userId, orgId, 'org.manage');

  const row = await asUser(userId, async (db) => {
    const { rows } = await db.query(
      `update campus.org_api_keys
          set revoked_at = coalesce(revoked_at, now())
        where id = $1 and org_id = $2
        returning id, name, key_prefix, revoked_at`,
      [keyId, orgId],
    );
    return rows[0] ?? null;
  });
  if (!row) throw notFound('API key not found.');
  res.json({ key: { id: row.id, name: row.name, keyPrefix: row.key_prefix, revokedAt: row.revoked_at } });
});

// -----------------------------------------------------------------------------
// 2. Outbound Webhooks, SSRF Guard & Exponential Retry Queue (L1.06, M1.15)
// -----------------------------------------------------------------------------

const createWebhookSchema = z.object({
  name: z.string().trim().min(2).max(120),
  url: z.string().trim().url().max(2048),
  events: z.array(z.enum(WEBHOOK_EVENTS)).min(1),
  active: z.boolean().optional().default(true),
});

const patchWebhookSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  url: z.string().trim().url().max(2048).optional(),
  events: z.array(z.enum(WEBHOOK_EVENTS)).min(1).optional(),
  active: z.boolean().optional(),
});

integrationsRouter.get('/webhooks', async (req, res) => {
  const orgId = orgIdOf(req);
  const userId = userOf(req);
  await requireAnyPermission(userId, orgId, ['org.manage', 'audit.view']);

  const rows = await asUser(userId, async (db) => {
    const { rows: list } = await db.query(
      `select e.id, e.name, e.url, e.secret_prefix, e.events, e.active, e.created_at, e.updated_at,
              (select count(*)::int from campus.webhook_deliveries d where d.endpoint_id = e.id and d.status = 'failed') as failed_count,
              (select count(*)::int from campus.webhook_deliveries d where d.endpoint_id = e.id and d.status in ('queued', 'sending', 'retrying')) as pending_count
         from campus.webhook_endpoints e
        where e.org_id = $1
        order by e.created_at desc`,
      [orgId],
    );
    return list;
  });

  res.json({
    webhooks: rows.map((w) => ({
      id: w.id,
      name: w.name,
      url: w.url,
      secretPrefix: w.secret_prefix,
      events: w.events,
      active: w.active,
      failedCount: w.failed_count,
      pendingCount: w.pending_count,
      createdAt: w.created_at,
      updatedAt: w.updated_at,
    })),
    availableEvents: WEBHOOK_EVENTS,
  });
});

integrationsRouter.post('/webhooks', async (req, res) => {
  const orgId = orgIdOf(req);
  const userId = userOf(req);
  await requirePermission(userId, orgId, 'org.manage');

  const parsed = createWebhookSchema.parse(req.body);
  const validatedUrl = validateWebhookUrl(parsed.url);
  const rawSecret = `whsec_${crypto.randomBytes(24).toString('hex')}`;
  const secretPrefix = rawSecret.slice(0, 12);
  const secretHash = sha256Hex(rawSecret);
  const secretCiphertext = encryptWebhookSecret(rawSecret);
  const uniqueEvents = [...new Set(parsed.events)];

  const created = await asUser(userId, async (db) => {
    const { rows } = await db.query(
      `insert into campus.webhook_endpoints (org_id, name, url, secret_prefix, secret_hash, secret_ciphertext, events, active, created_by)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       returning id, name, url, secret_prefix, events, active, created_at, updated_at`,
      [
        orgId,
        parsed.name,
        validatedUrl.toString(),
        secretPrefix,
        secretHash,
        secretCiphertext,
        uniqueEvents,
        parsed.active,
        userId,
      ],
    );
    return rows[0];
  });

  res.status(201).json({
    webhook: {
      id: created.id,
      name: created.name,
      url: created.url,
      secretPrefix: created.secret_prefix,
      events: created.events,
      active: created.active,
      createdAt: created.created_at,
      updatedAt: created.updated_at,
    },
    signingSecret: rawSecret,
    warning: 'Copy this HMAC signing secret now. It will not be shown again.',
  });
});

integrationsRouter.patch('/webhooks/:id', async (req, res) => {
  const orgId = orgIdOf(req);
  const userId = userOf(req);
  const endpointId = uuid.parse(req.params.id);
  await requirePermission(userId, orgId, 'org.manage');

  const parsed = patchWebhookSchema.parse(req.body);
  const nextUrl = parsed.url ? validateWebhookUrl(parsed.url).toString() : null;
  const nextEvents = parsed.events ? [...new Set(parsed.events)] : null;

  const updated = await asUser(userId, async (db) => {
    const { rows } = await db.query(
      `update campus.webhook_endpoints
          set name = coalesce($3, name),
              url = coalesce($4, url),
              events = coalesce($5, events),
              active = coalesce($6, active)
        where id = $1 and org_id = $2
        returning id, name, url, secret_prefix, events, active, created_at, updated_at`,
      [endpointId, orgId, parsed.name ?? null, nextUrl, nextEvents, parsed.active ?? null],
    );
    return rows[0] ?? null;
  });
  if (!updated) throw notFound('Webhook endpoint not found.');

  res.json({
    webhook: {
      id: updated.id,
      name: updated.name,
      url: updated.url,
      secretPrefix: updated.secret_prefix,
      events: updated.events,
      active: updated.active,
      createdAt: updated.created_at,
      updatedAt: updated.updated_at,
    },
  });
});

integrationsRouter.delete('/webhooks/:id', async (req, res) => {
  const orgId = orgIdOf(req);
  const userId = userOf(req);
  const endpointId = uuid.parse(req.params.id);
  await requirePermission(userId, orgId, 'org.manage');

  const deleted = await asUser(userId, async (db) => {
    const { rowCount } = await db.query(
      `delete from campus.webhook_endpoints where id = $1 and org_id = $2`,
      [endpointId, orgId],
    );
    return (rowCount ?? 0) > 0;
  });
  if (!deleted) throw notFound('Webhook endpoint not found.');
  res.status(204).send();
});

integrationsRouter.post('/webhooks/:id/test', async (req, res) => {
  const orgId = orgIdOf(req);
  const userId = userOf(req);
  const endpointId = uuid.parse(req.params.id);
  await requirePermission(userId, orgId, 'org.manage');

  const delivery = await asUser(userId, async (db) => {
    const { rows: ep } = await db.query<{ id: string }>(
      `select id from campus.webhook_endpoints where id = $1 and org_id = $2`,
      [endpointId, orgId],
    );
    if (!ep[0]) throw notFound('Webhook endpoint not found.');
    const payload = {
      event: 'webhook.test',
      orgId,
      triggeredBy: userId,
      timestamp: new Date().toISOString(),
    };
    const { rows } = await db.query(
      `insert into campus.webhook_deliveries (org_id, endpoint_id, event_type, payload, status, attempts, max_attempts, next_run_at)
       values ($1, $2, 'webhook.test', $3::jsonb, 'queued', 0, 5, now())
       returning id, event_type, status, attempts, max_attempts, next_run_at, created_at`,
      [orgId, endpointId, JSON.stringify(payload)],
    );
    return rows[0];
  });

  res.status(201).json({
    delivery: {
      id: delivery.id,
      eventType: delivery.event_type,
      status: delivery.status,
      attempts: delivery.attempts,
      maxAttempts: delivery.max_attempts,
      nextRunAt: delivery.next_run_at,
      createdAt: delivery.created_at,
    },
  });
});

integrationsRouter.get('/webhooks/:id/deliveries', async (req, res) => {
  const orgId = orgIdOf(req);
  const userId = userOf(req);
  const endpointId = uuid.parse(req.params.id);
  await requireAnyPermission(userId, orgId, ['org.manage', 'audit.view']);

  const rows = await asUser(userId, async (db) => {
    const { rows: list } = await db.query(
      `select id, event_type, payload, status, attempts, max_attempts, next_run_at, http_status, last_error, created_at, delivered_at
         from campus.webhook_deliveries
        where org_id = $1 and endpoint_id = $2
        order by created_at desc
        limit 100`,
      [orgId, endpointId],
    );
    return list;
  });

  res.json({
    deliveries: rows.map((d) => ({
      id: d.id,
      eventType: d.event_type,
      payload: d.payload,
      status: d.status,
      attempts: d.attempts,
      maxAttempts: d.max_attempts,
      nextRunAt: d.next_run_at,
      httpStatus: d.http_status,
      lastError: d.last_error,
      createdAt: d.created_at,
      deliveredAt: d.delivered_at,
    })),
  });
});

// Retry processor with HMAC-SHA256 signing, SSRF DNS check & exponential backoff.
integrationsRouter.post('/webhooks/dispatch-due', async (req, res) => {
  const orgId = orgIdOf(req);
  const userId = userOf(req);
  await requirePermission(userId, orgId, 'org.manage');

  const limit = Math.min(25, Math.max(1, Number(req.body?.limit) || 10));

  const due = await asSystem(async (db) => {
    const { rows } = await db.query<{
      id: string;
      endpoint_id: string;
      event_type: string;
      payload: Record<string, unknown>;
      attempts: number;
      max_attempts: number;
      url: string;
      secret_ciphertext: string;
      active: boolean;
    }>(
      `with due as (
         select d.id
           from campus.webhook_deliveries d
          where d.org_id = $1
            and (
              (d.status in ('queued', 'retrying') and d.next_run_at <= now())
              or (d.status = 'sending' and d.locked_until < now())
            )
          order by d.next_run_at asc
          limit $2
          for update skip locked
       ),
       claimed as (
         update campus.webhook_deliveries d
            set status = 'sending',
                locked_until = now() + interval '5 minutes',
                attempts = d.attempts + 1
           from due
          where d.id = due.id
          returning d.id, d.endpoint_id, d.event_type, d.payload, d.attempts, d.max_attempts, d.org_id
       )
       select c.id, c.endpoint_id, c.event_type, c.payload, c.attempts, c.max_attempts,
              e.url, e.secret_ciphertext, e.active
         from claimed c
         join campus.webhook_endpoints e on e.id = c.endpoint_id and e.org_id = c.org_id`,
      [orgId, limit],
    );
    return rows;
  });

  const results: Array<{ id: string; status: string; httpStatus: number | null; error?: string }> = [];

  for (const job of due) {
    const nextAttempt = job.attempts;
    let httpStatus: number | null = null;
    let errorMsg: string | null = null;
    let delivered = false;

    if (!job.active) {
      errorMsg = 'Webhook endpoint is paused.';
    } else {
      try {
        const parsed = validateWebhookUrl(job.url);
        const pinned = await resolvePublicIp(parsed.hostname);
        const secret = decryptWebhookSecret(job.secret_ciphertext);
        const timestampSec = Math.floor(Date.now() / 1000);
        const bodyStr = JSON.stringify({
          id: job.id,
          event: job.event_type,
          timestamp: new Date(timestampSec * 1000).toISOString(),
          data: job.payload,
        });
        const signature = signWebhookPayload(secret, timestampSec, bodyStr);

        const response = await postWebhookPinned(
          parsed,
          pinned,
          {
            'Content-Type': 'application/json',
            'X-Forge-Event': job.event_type,
            'X-Forge-Delivery': job.id,
            'X-Forge-Signature': signature,
          },
          bodyStr,
          8000,
        );
        httpStatus = response.status;
        if (response.status >= 200 && response.status < 300) {
          delivered = true;
        } else {
          errorMsg = `Endpoint responded with HTTP ${response.status}.`;
        }
      } catch (err) {
        errorMsg = err instanceof Error ? err.message.slice(0, 500) : 'Delivery failed.';
      }
    }

    const finalStatus = delivered
      ? 'delivered'
      : nextAttempt >= job.max_attempts
        ? 'failed'
        : 'retrying';
    const backoffSeconds = Math.min(3600, 30 * 2 ** Math.max(0, nextAttempt - 1));

    await asSystem(async (db) => {
      await db.query(
        `update campus.webhook_deliveries
            set status = $2,
                attempts = $3,
                http_status = $4,
                last_error = $5,
                locked_until = null,
                delivered_at = case when $2 = 'delivered' then now() else delivered_at end,
                next_run_at = case when $2 = 'retrying' then now() + ($6::int * interval '1 second') else next_run_at end
          where id = $1`,
        [job.id, finalStatus, nextAttempt, httpStatus, errorMsg, backoffSeconds],
      );
    });

    results.push({ id: job.id, status: finalStatus, httpStatus, ...(errorMsg ? { error: errorMsg } : {}) });
  }

  res.json({ processed: results.length, results });
});

// -----------------------------------------------------------------------------
// 3. Real Server-Side .xlsx Templates, Exports & Import Preview (L1.08, M1.01, N1.08)
// -----------------------------------------------------------------------------

const TEMPLATE_SHEETS: Record<string, XlsxSheet> = {
  roster: {
    name: 'Roster Template',
    rows: [
      ['email', 'full_name', 'role', 'roll_number', 'department', 'batch', 'section', 'cgpa', 'backlogs'],
      ['ananya.rao@example.edu', 'Ananya Rao', 'student', 'CS2026001', 'CSE', '2026 Batch', 'A', 8.75, 0],
      ['prof.kumar@example.edu', 'Dr. R. Kumar', 'faculty', '', 'CSE', '', '', '', ''],
    ],
  },
  questions: {
    name: 'Questions Template',
    rows: [
      ['Type', 'Question', 'Option A', 'Option B', 'Option C', 'Option D', 'Answer', 'Marks', 'Negative marks', 'Section', 'Topic', 'Difficulty'],
      ['mcq', 'What is the time complexity of binary search?', 'O(n)', 'O(log n)', 'O(n log n)', 'O(1)', 'B', 1, 0.25, 'CS', 'Algorithms', 'easy'],
      ['nat', 'Compute 12 * 15.', '', '', '', '', '180', 2, 0, 'Aptitude', 'Arithmetic', 'easy'],
    ],
  },
  grades: {
    name: 'Grades Template',
    rows: [
      ['roll_number', 'email', 'marks', 'max_marks', 'remarks'],
      ['CS2026001', 'ananya.rao@example.edu', 18.5, 20, 'Strong structured reasoning'],
    ],
  },
};

integrationsRouter.get('/export-xlsx-template', async (req, res) => {
  const orgId = orgIdOf(req);
  const userId = userOf(req);
  await requireAnyPermission(userId, orgId, ['org.manage', 'members.manage', 'assessments.create', 'reports.export']);

  const kind = String(req.query.kind ?? 'roster');
  const sheet = TEMPLATE_SHEETS[kind];
  if (!sheet) throw badRequest('Unknown template kind. Use roster, questions, or grades.');

  const xlsxBuf = buildXlsx([sheet]);
  await logExport(orgId, userId, 'xlsx_template', `Downloaded ${kind} .xlsx template`);

  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="forge-${kind}-template.xlsx"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.send(xlsxBuf);
});

integrationsRouter.get('/export-xlsx', async (req, res) => {
  const orgId = orgIdOf(req);
  const userId = userOf(req);
  await requireAnyPermission(userId, orgId, ['reports.export', 'org.manage', 'members.view']);

  const kind = String(req.query.kind ?? 'members');
  let sheets: XlsxSheet[];

  if (kind === 'members') {
    await requirePermission(userId, orgId, 'reports.export');
    const rows = await asUser(userId, async (db) => {
      const { rows: list } = await db.query(
        `select m.user_id, u.full_name, u.email, m.role, m.status, m.roll_number, d.name as department
           from campus.org_memberships m
           left join public.users u on u.id = m.user_id
           left join campus.departments d on d.id = m.department_id
          where m.org_id = $1
          order by m.created_at desc
          limit 2000`,
        [orgId],
      );
      return list;
    });
    sheets = [
      {
        name: 'Members',
        rows: [
          ['User ID', 'Full Name', 'Email', 'Role', 'Status', 'Roll Number', 'Department'],
          ...rows.map((r) => [r.user_id, r.full_name ?? '', r.email ?? '', r.role, r.status, r.roll_number ?? '', r.department ?? '']),
        ],
      },
    ];
  } else if (kind === 'assignments') {
    const rows = await asUser(userId, async (db) => {
      const { rows: list } = await db.query(
        `select id, title, status, exam_type, opens_at, closes_at, duration_seconds, max_attempts
           from campus.assignments
          where org_id = $1
          order by created_at desc
          limit 2000`,
        [orgId],
      );
      return list;
    });
    sheets = [
      {
        name: 'Assignments',
        rows: [
          ['ID', 'Title', 'Status', 'Exam Type', 'Opens At', 'Closes At', 'Duration (s)', 'Max Attempts'],
          ...rows.map((r) => [
            r.id,
            r.title,
            r.status,
            r.exam_type ?? '',
            r.opens_at ? new Date(r.opens_at).toISOString() : '',
            r.closes_at ? new Date(r.closes_at).toISOString() : '',
            r.duration_seconds,
            r.max_attempts,
          ]),
        ],
      },
    ];
  } else {
    throw badRequest('Unknown export kind. Use members or assignments.');
  }

  const xlsxBuf = buildXlsx(sheets);
  await logExport(orgId, userId, `xlsx_${kind}`, `Exported ${kind} workbook (${sheets[0].rows.length - 1} rows)`);

  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="forge-${kind}.xlsx"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.send(xlsxBuf);
});

const importPreviewSchema = z.object({
  filename: z.string().trim().min(1).max(200),
  mimeType: z.string().trim().max(150).optional(),
  contentBase64: z.string().min(1).max(7_000_000),
});

const ALLOWED_UPLOAD_EXTS = ['.xlsx', '.csv'] as const;
const ALLOWED_UPLOAD_MIMES = new Set([
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/csv',
  'application/csv',
  'application/octet-stream',
  '',
]);

integrationsRouter.post('/import-preview', async (req, res) => {
  const orgId = orgIdOf(req);
  const userId = userOf(req);
  await requireAnyPermission(userId, orgId, ['org.manage', 'members.manage', 'assessments.create']);

  const parsed = importPreviewSchema.parse(req.body);
  const sanitizedName = parsed.filename.replace(/[/\\]/g, '').trim();
  const lowerName = sanitizedName.toLowerCase();
  if (!ALLOWED_UPLOAD_EXTS.some((ext) => lowerName.endsWith(ext))) {
    throw badRequest('Only .xlsx and .csv files are accepted.');
  }
  if (parsed.mimeType && !ALLOWED_UPLOAD_MIMES.has(parsed.mimeType.toLowerCase())) {
    throw badRequest('Unsupported file MIME type.');
  }

  const rawBuf = Buffer.from(parsed.contentBase64, 'base64');
  if (rawBuf.length === 0 || rawBuf.length > MAX_XLSX_UPLOAD_BYTES) {
    throw badRequest(`File must be between 1 byte and ${Math.round(MAX_XLSX_UPLOAD_BYTES / (1024 * 1024))} MB.`);
  }

  const result = lowerName.endsWith('.xlsx') ? parseXlsx(rawBuf) : parseCsvSimple(rawBuf.toString('utf8'));
  res.json({
    filename: sanitizedName,
    format: lowerName.endsWith('.xlsx') ? 'xlsx' : 'csv',
    headers: result.headers,
    rowCount: result.rowCount,
    sampleRows: result.rows.slice(0, 25),
  });
});

// -----------------------------------------------------------------------------
// 4. OpenAPI 3.1 Spec (M1.11, M1.12)
// -----------------------------------------------------------------------------

function buildOpenApiSpec(orgId: string) {
  return {
    openapi: '3.1.0',
    info: {
      title: 'Forge Campus Assessment API',
      version: '1.0.0',
      description:
        'Versioned institutional assessment REST API (`/campus/v1`). Responses carry `X-API-Version: 1` and `X-Request-Id` correlation headers. Breaking changes ship under `/campus/v2` with at least 90 days deprecation notice via `Deprecation` and `Sunset` headers.',
    },
    servers: [{ url: '/campus/v1', description: 'Campus API v1' }],
    tags: [
      { name: 'Integrations', description: 'API keys, webhooks, Excel .xlsx tools, queues, plans' },
      { name: 'Compliance', description: 'DPDP Act 2023 ledgers, histories, data requests, incidents' },
      { name: 'Assessments', description: 'Question bank, exam builder, delivery, evaluation, results' },
    ],
    components: {
      securitySchemes: {
        bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
        apiKeyAuth: {
          type: 'apiKey',
          in: 'header',
          name: 'X-API-Key',
          description: 'Reserved for scoped college API keys (`fc_live_...`). Authentication middleware is pending — currently only Bearer JWT auth is active.',
        },
      },
      schemas: {
        ErrorEnvelope: {
          type: 'object',
          required: ['error', 'code', 'retryable'],
          properties: {
            error: { type: 'string' },
            code: { type: 'string' },
            requestId: { type: 'string' },
            retryable: { type: 'boolean' },
            details: { type: 'object', additionalProperties: true },
          },
        },
      },
    },
    security: [{ bearerAuth: [] }],
    paths: {
      '/health': { get: { summary: 'Liveness probe', security: [], responses: { '200': { description: 'OK' } } } },
      '/ready': { get: { summary: 'Readiness probe (DB ping)', security: [], responses: { '200': { description: 'Ready' }, '503': { description: 'Unreachable DB' } } } },
      [`/orgs/${orgId}/integrations/api-keys`]: {
        get: { tags: ['Integrations'], summary: 'List scoped college API keys (prefixes only)', responses: { '200': { description: 'Key list' } } },
        post: { tags: ['Integrations'], summary: 'Create scoped API key (secret returned once)', responses: { '201': { description: 'Created key with one-time secret' } } },
      },
      [`/orgs/${orgId}/integrations/api-keys/{id}/revoke`]: {
        post: { tags: ['Integrations'], summary: 'Revoke an API key immediately', responses: { '200': { description: 'Revoked' } } },
      },
      [`/orgs/${orgId}/integrations/webhooks`]: {
        get: { tags: ['Integrations'], summary: 'List outbound webhook subscriptions', responses: { '200': { description: 'Webhook endpoints' } } },
        post: { tags: ['Integrations'], summary: 'Create webhook endpoint (SSRF-guarded)', responses: { '201': { description: 'Created endpoint with one-time HMAC secret' } } },
      },
      [`/orgs/${orgId}/integrations/webhooks/{id}/deliveries`]: {
        get: { tags: ['Integrations'], summary: 'Inspect delivery attempts & status history', responses: { '200': { description: 'Delivery logs' } } },
      },
      [`/orgs/${orgId}/integrations/webhooks/dispatch-due`]: {
        post: { tags: ['Integrations'], summary: 'Process queued/retrying outbound webhooks with HMAC-SHA256 signature', responses: { '200': { description: 'Dispatch summary' } } },
      },
      [`/orgs/${orgId}/integrations/export-xlsx-template`]: {
        get: { tags: ['Integrations'], summary: 'Download OOXML .xlsx template (roster|questions|grades)', responses: { '200': { description: 'Excel workbook bytes' } } },
      },
      [`/orgs/${orgId}/integrations/export-xlsx`]: {
        get: { tags: ['Integrations'], summary: 'Export members or assignments as .xlsx', responses: { '200': { description: 'Excel workbook bytes' } } },
      },
      [`/orgs/${orgId}/integrations/import-preview`]: {
        post: { tags: ['Integrations'], summary: 'Parse & validate uploaded .xlsx or .csv server-side', responses: { '200': { description: 'Parsed headers and sample rows' } } },
      },
      [`/orgs/${orgId}/integrations/queues/health`]: {
        get: { tags: ['Integrations'], summary: 'Queue depths & recent failed jobs across coding, similarity, notifications & webhooks', responses: { '200': { description: 'Queue health snapshot' } } },
      },
      [`/orgs/${orgId}/integrations/plan`]: {
        get: { tags: ['Integrations'], summary: 'Get college plan tier, seat limit, module bundle & retention settings', responses: { '200': { description: 'Plan tier' } } },
        put: { tags: ['Integrations'], summary: 'Update plan tier & entitlements (platform admin only)', responses: { '200': { description: 'Updated plan' } } },
      },
      [`/orgs/${orgId}/compliance/histories/{kind}`]: {
        get: { tags: ['Compliance'], summary: 'Browse immutable histories (exam_events|marks|question_versions|permissions|publications|evidence_access)', responses: { '200': { description: 'History entries' } } },
      },
      [`/orgs/${orgId}/compliance/consents`]: {
        get: { tags: ['Compliance'], summary: 'List immutable candidate consent ledger entries', responses: { '200': { description: 'Consent records' } } },
      },
      [`/orgs/${orgId}/compliance/my/consents`]: {
        post: { tags: ['Compliance'], summary: 'Append an immutable consent decision for the signed-in user', responses: { '201': { description: 'Consent recorded' } } },
      },
      [`/orgs/${orgId}/compliance/evidence-access`]: {
        get: { tags: ['Compliance'], summary: 'List immutable evidence access log entries', responses: { '200': { description: 'Access log' } } },
        post: { tags: ['Compliance'], summary: 'Record an immutable evidence/snapshot view or export', responses: { '201': { description: 'Logged' } } },
      },
      [`/orgs/${orgId}/compliance/data-requests`]: {
        get: { tags: ['Compliance'], summary: 'List DPDP export, erasure & rectification requests', responses: { '200': { description: 'Requests' } } },
        post: { tags: ['Compliance'], summary: 'Create a data export/erasure/rectification request', responses: { '201': { description: 'Request created' } } },
      },
      [`/orgs/${orgId}/compliance/data-requests/{id}/process`]: {
        post: { tags: ['Compliance'], summary: 'Approve, reject, or execute export/non-destructive anonymisation', responses: { '200': { description: 'Updated request' } } },
      },
      [`/orgs/${orgId}/compliance/accessibility-exceptions`]: {
        get: { tags: ['Compliance'], summary: 'List standing accessibility exceptions', responses: { '200': { description: 'Exceptions' } } },
        post: { tags: ['Compliance'], summary: 'Approve a standing accessibility exception', responses: { '201': { description: 'Created exception' } } },
      },
      [`/orgs/${orgId}/compliance/privacy-incidents`]: {
        get: { tags: ['Compliance'], summary: 'List privacy breach/incident register', responses: { '200': { description: 'Incidents' } } },
        post: { tags: ['Compliance'], summary: 'Log a privacy incident', responses: { '201': { description: 'Created incident' } } },
      },
      [`/orgs/${orgId}/compliance/privacy-audit`]: {
        get: { tags: ['Compliance'], summary: 'DPDP Act 2023 privacy audit summary metrics', responses: { '200': { description: 'Audit report' } } },
      },
    },
  };
}

integrationsRouter.get('/openapi.json', async (req, res) => {
  const orgId = orgIdOf(req);
  const userId = userOf(req);
  await requireAnyPermission(userId, orgId, ['org.manage', 'audit.view', 'assessments.create', 'reports.view']);
  res.json(buildOpenApiSpec(orgId));
});

// -----------------------------------------------------------------------------
// 5. Real Queue Monitor Aggregator (N3.07)
// -----------------------------------------------------------------------------

integrationsRouter.get('/queues/health', async (req, res) => {
  const orgId = orgIdOf(req);
  const userId = userOf(req);
  await requireAnyPermission(userId, orgId, ['org.manage', 'audit.view', 'assessments.invigilate']);

  const snapshot = await asSystem(async (db) => {
    const [coding, similarity, notifications, webhooks, recentCodingFailures, recentWebhookFailures] = await Promise.all([
      db.query(
        `select
           count(*) filter (where status = 'queued')::int as queued,
           count(*) filter (where status = 'running')::int as running,
           count(*) filter (where status = 'retrying')::int as retrying,
           count(*) filter (where status = 'completed')::int as completed,
           count(*) filter (where status = 'failed')::int as failed
         from campus.coding_grade_jobs where org_id = $1`,
        [orgId],
      ),
      db.query(
        `select
           count(*) filter (where status = 'queued')::int as queued,
           count(*) filter (where status = 'running')::int as running,
           0::int as retrying,
           count(*) filter (where status = 'completed')::int as completed,
           count(*) filter (where status = 'failed')::int as failed
         from campus.similarity_jobs where org_id = $1`,
        [orgId],
      ),
      db.query(
        `select
           count(*) filter (where status in ('queued', 'scheduled'))::int as queued,
           count(*) filter (where status = 'sending')::int as running,
           0::int as retrying,
           count(*) filter (where status = 'sent')::int as completed,
           count(*) filter (where status = 'failed')::int as failed
         from campus.notification_jobs where org_id = $1`,
        [orgId],
      ),
      db.query(
        `select
           count(*) filter (where status = 'queued')::int as queued,
           count(*) filter (where status = 'sending')::int as running,
           count(*) filter (where status = 'retrying')::int as retrying,
           count(*) filter (where status = 'delivered')::int as completed,
           count(*) filter (where status = 'failed')::int as failed
         from campus.webhook_deliveries where org_id = $1`,
        [orgId],
      ),
      db.query(
        `select id, status, attempts, last_error, updated_at
           from campus.coding_grade_jobs
          where org_id = $1 and status in ('failed', 'retrying')
          order by updated_at desc limit 10`,
        [orgId],
      ),
      db.query(
        `select id, event_type, status, attempts, http_status, last_error, created_at
           from campus.webhook_deliveries
          where org_id = $1 and status in ('failed', 'retrying')
          order by created_at desc limit 10`,
        [orgId],
      ),
    ]);

    return {
      coding: coding.rows[0],
      similarity: similarity.rows[0],
      notifications: notifications.rows[0],
      webhooks: webhooks.rows[0],
      recentFailures: [
        ...recentCodingFailures.rows.map((r) => ({
          queue: 'coding_grade_jobs',
          id: r.id,
          status: r.status,
          attempts: r.attempts,
          error: r.last_error ?? 'Unknown error',
          at: r.updated_at,
        })),
        ...recentWebhookFailures.rows.map((r) => ({
          queue: 'webhook_deliveries',
          id: r.id,
          status: r.status,
          attempts: r.attempts,
          error: r.last_error ?? (r.http_status ? `HTTP ${r.http_status}` : 'Unknown error'),
          at: r.created_at,
        })),
      ],
    };
  });

  res.json({
    capturedAt: new Date().toISOString(),
    queues: [
      { id: 'coding_grade_jobs', label: 'Coding Auto-Judge', ...snapshot.coding },
      { id: 'similarity_jobs', label: 'Similarity Scans', ...snapshot.similarity },
      { id: 'notifications', label: 'Email Notifications', ...snapshot.notifications },
      { id: 'webhook_deliveries', label: 'Outbound Webhooks', ...snapshot.webhooks },
    ],
    recentFailures: snapshot.recentFailures,
  });
});

// -----------------------------------------------------------------------------
// 6. Plan-Tier Entitlement & Retention Policy Linkage (A6.03, L2.06)
// -----------------------------------------------------------------------------

const updatePlanSchema = z.object({
  planCode: z.enum(PLAN_CODES),
  seatLimit: z.number().int().min(1).max(1_000_000).nullable().optional(),
  moduleBundle: z.array(z.enum(MODULE_IDS)).min(1).optional(),
  retentionDays: z.number().int().min(30).max(3650).optional().default(90),
  legalHold: z.boolean().optional().default(false),
  validUntil: z.string().datetime().nullable().optional(),
});

integrationsRouter.get('/plan', async (req, res) => {
  const orgId = orgIdOf(req);
  const userId = userOf(req);
  await requireAnyPermission(userId, orgId, ['org.manage', 'org.billing', 'audit.view']);

  const data = await asUser(userId, async (db) => {
    const [{ rows: planRows }, { rows: orgRows }, { rows: modRows }, { rows: adminRows }] = await Promise.all([
      db.query(
        `select plan_code, seat_limit, module_bundle, retention_days, legal_hold, valid_until, updated_at
           from campus.org_plans where org_id = $1`,
        [orgId],
      ),
      db.query(`select seat_limit, status from campus.organizations where id = $1`, [orgId]),
      db.query(`select module_id, enabled from campus.org_module_settings where org_id = $1 order by module_id`, [orgId]),
      db.query<{ ok: boolean }>(`select campus.is_platform_admin() as ok`),
    ]);
    return {
      plan: planRows[0] ?? null,
      org: orgRows[0] ?? null,
      modules: modRows,
      isPlatformAdmin: adminRows[0]?.ok === true,
    };
  });

  res.json({
    plan: {
      planCode: data.plan?.plan_code ?? 'standard',
      seatLimit: data.plan?.seat_limit ?? data.org?.seat_limit ?? null,
      moduleBundle: data.plan?.module_bundle ?? [
        'core-tenancy',
        'question-bank',
        'exam-builder',
        'exam-delivery',
        'compliance',
      ],
      retentionDays: data.plan?.retention_days ?? 90,
      legalHold: data.plan?.legal_hold ?? false,
      validUntil: data.plan?.valid_until ?? null,
      updatedAt: data.plan?.updated_at ?? null,
      configured: Boolean(data.plan),
    },
    modules: data.modules.map((m) => ({ moduleId: m.module_id, enabled: m.enabled })),
    canEditPlan: data.isPlatformAdmin,
  });
});

integrationsRouter.put('/plan', async (req, res) => {
  const orgId = orgIdOf(req);
  const userId = userOf(req);
  const isPlatformAdmin = await asUser(userId, async (db) => {
    const { rows } = await db.query<{ ok: boolean }>(`select campus.is_platform_admin() as ok`);
    return rows[0]?.ok === true;
  });
  if (!isPlatformAdmin) {
    // Allow college org.manage to know clearly why plan tiers require platform admin.
    const canView = await asUser(userId, (db) => hasPermission(db, orgId, 'org.manage'));
    throw forbidden(
      canView
        ? 'Only Forge platform administrators can change subscription plan tiers and entitlements.'
        : 'You do not have permission to update this plan.',
    );
  }

  const parsed = updatePlanSchema.parse(req.body);
  const bundle = parsed.moduleBundle ?? [
    'core-tenancy',
    'question-bank',
    'exam-builder',
    'exam-delivery',
    'compliance',
  ];

  const row = await asUser(userId, async (db) => {
    const { rows } = await db.query(
      `insert into campus.org_plans (org_id, plan_code, seat_limit, module_bundle, retention_days, legal_hold, valid_until, updated_by)
       values ($1, $2, $3, $4, $5, $6, $7, $8)
       on conflict (org_id) do update
          set plan_code = excluded.plan_code,
              seat_limit = excluded.seat_limit,
              module_bundle = excluded.module_bundle,
              retention_days = excluded.retention_days,
              legal_hold = excluded.legal_hold,
              valid_until = excluded.valid_until,
              updated_by = excluded.updated_by
       returning plan_code, seat_limit, module_bundle, retention_days, legal_hold, valid_until, updated_at`,
      [
        orgId,
        parsed.planCode,
        parsed.seatLimit ?? null,
        [...new Set(bundle)],
        parsed.retentionDays,
        parsed.legalHold,
        parsed.validUntil ?? null,
        userId,
      ],
    );
    return rows[0];
  });

  res.json({
    plan: {
      planCode: row.plan_code,
      seatLimit: row.seat_limit,
      moduleBundle: row.module_bundle,
      retentionDays: row.retention_days,
      legalHold: row.legal_hold,
      validUntil: row.valid_until,
      updatedAt: row.updated_at,
      configured: true,
    },
  });
});
