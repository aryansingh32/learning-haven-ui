// Safe Exam Browser (SEB) configuration generator and request header verifier.
// Follows the official SEB Config Key / Request Hash specification:
//   - Canonical JSON of configuration dictionary (sorted keys, no whitespace,
//     omitting `originatorVersion`), SHA-256 hex digest = ConfigKey.
//   - Browser sends `X-SafeExamBrowser-ConfigKeyHash = sha256(url + ConfigKey)`
//     and/or `X-SafeExamBrowser-RequestHash = sha256(url + BrowserExamKey)`.
//   - Timing-safe digest comparison prevents header forgery probing.

import crypto from 'node:crypto';

export interface SebPolicyConfig {
  examTitle: string;
  startUrl: string;
  allowedUrlPatterns: string[];
  prohibitedProcesses?: string[];
  permittedProcesses?: string[];
  allowQuit?: boolean;
  quitPassword?: string;
  /** Pre-hashed SHA-256 hex digest of quit password (used when updating/downloading without re-entering plaintext). */
  quitPasswordHash?: string | null;
  allowScreenCapture?: boolean;
  allowVirtualMachine?: boolean;
  enablePrintScreen?: boolean;
  showTaskBar?: boolean;
  browserViewMode?: 'fullscreen' | 'window';
  sendBrowserExamKey?: boolean;
  /** Optional random hex salt per exam config (generated deterministically if omitted). */
  examKeySalt?: string;
  /** Optional certificate pins (SHA-256 base64 SPKI hashes) for SEB desktop client validation. */
  certificatePins?: string[];
}

export interface GeneratedSebBundle {
  plistXml: string;
  configKey: string;
  examKeySalt: string;
  configDict: Record<string, unknown>;
}

const xmlEscape = (s: string) =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function timingSafeHexEqual(a: string, b: string): boolean {
  const normA = a.trim().toLowerCase();
  const normB = b.trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(normA) || !/^[a-f0-9]{64}$/.test(normB)) return false;
  return crypto.timingSafeEqual(Buffer.from(normA, 'hex'), Buffer.from(normB, 'hex'));
}

/** Canonical SEB-spec JSON serializer: keys sorted recursively, no extraneous whitespace. */
export function canonicalSebJson(value: unknown): string {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'boolean' || typeof value === 'number') return JSON.stringify(value);
  if (typeof value === 'string') return JSON.stringify(value);
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalSebJson(item)).join(',')}]`;
  }
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record)
    .filter((k) => k !== 'originatorVersion' && record[k] !== undefined)
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalSebJson(record[k])}`).join(',')}}`;
}

function toPlistValue(value: unknown, indent = '  '): string {
  if (typeof value === 'boolean') return `${indent}<${value ? 'true' : 'false'}/>`;
  if (typeof value === 'number') {
    return Number.isInteger(value)
      ? `${indent}<integer>${value}</integer>`
      : `${indent}<real>${value}</real>`;
  }
  if (typeof value === 'string') return `${indent}<string>${xmlEscape(value)}</string>`;
  if (Array.isArray(value)) {
    if (value.length === 0) return `${indent}<array/>`;
    return `${indent}<array>\n${value.map((v) => toPlistValue(v, `${indent}  `)).join('\n')}\n${indent}</array>`;
  }
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    if (entries.length === 0) return `${indent}<dict/>`;
    const body = entries
      .map(([k, v]) => `${indent}  <key>${xmlEscape(k)}</key>\n${toPlistValue(v, `${indent}  `)}`)
      .join('\n');
    return `${indent}<dict>\n${body}\n${indent}</dict>`;
  }
  return `${indent}<string></string>`;
}

/** Validate a URL pattern for SEB URL filter rules (http/https only, no javascript:). */
export function isSafeSebUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' || (u.protocol === 'http:' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1'));
  } catch {
    return false;
  }
}

export function buildSebBundle(config: SebPolicyConfig): GeneratedSebBundle {
  const examKeySalt = config.examKeySalt && /^[a-f0-9]{32,128}$/i.test(config.examKeySalt)
    ? config.examKeySalt.toLowerCase()
    : crypto.randomBytes(32).toString('hex');

  const urlFilterRules = config.allowedUrlPatterns
    .map((p) => p.trim())
    .filter(Boolean)
    .map((expression) => ({ action: 1, active: true, expression, regex: false }));

  const prohibitedProcesses = (config.prohibitedProcesses ?? [
    'AnyDesk',
    'TeamViewer',
    'Discord',
    'Slack',
    'Zoom',
    'mstsc',
    'OBS',
  ]).map((exec) => ({
    active: true,
    currentUser: true,
    executable: exec,
    identifier: '',
    os: 1,
    strongKill: false,
  }));

  const permittedProcesses = (config.permittedProcesses ?? []).map((exec) => ({
    active: true,
    allowUserToChooseApplication: false,
    executable: exec,
    identifier: '',
    os: 1,
  }));

  const configDict: Record<string, unknown> = {
    allowPreferencesWindow: false,
    allowQuit: config.allowQuit ?? true,
    allowScreenCapture: config.allowScreenCapture ?? false,
    allowSpellCheck: false,
    allowVirtualMachine: config.allowVirtualMachine ?? false,
    browserScreenKeyboard: false,
    browserViewMode: config.browserViewMode === 'window' ? 0 : 1,
    enablePrintScreen: config.enablePrintScreen ?? false,
    enableURLContentFilter: urlFilterRules.length > 0,
    enableURLFilter: urlFilterRules.length > 0,
    examKeySalt,
    hashedQuitPassword: config.quitPassword
      ? sha256Hex(config.quitPassword)
      : (config.quitPasswordHash ?? ''),
    permittedProcesses,
    prohibitedProcesses,
    sendBrowserExamKey: config.sendBrowserExamKey ?? true,
    showMenuBar: false,
    showReloadButton: true,
    showTaskBar: config.showTaskBar ?? false,
    showTime: true,
    startURL: config.startUrl,
    startURLAllowDeepLink: false,
    URLFilterEnable: urlFilterRules.length > 0,
    URLFilterEnableContentFilter: urlFilterRules.length > 0,
    URLFilterRules: urlFilterRules,
  };

  if (config.certificatePins?.length) {
    configDict.embeddedCertificates = config.certificatePins.map((pin) => ({
      certificateData: '',
      name: `pin-${pin.slice(0, 8)}`,
      pinHash: pin,
      type: 1,
    }));
  }

  const configKey = sha256Hex(canonicalSebJson(configDict));

  const xmlBody = toPlistValue({ ...configDict, originatorVersion: 'ForgeCampus-1.0' }, '');
  const plistXml =
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n` +
    `<plist version="1.0">\n${xmlBody}\n</plist>\n`;

  return { plistXml, configKey, examKeySalt, configDict };
}

export function expectedSebConfigKeyHash(requestUrl: string, configKey: string): string {
  return sha256Hex(`${requestUrl}${configKey.toLowerCase()}`);
}

export function verifySebHeaders(params: {
  requestUrl: string;
  configKey: string;
  configKeyHashHeader?: string | null;
  browserExamKey?: string | null;
  requestHashHeader?: string | null;
}): { ok: boolean; matched: 'config_key' | 'request_hash' | null; reason?: string } {
  const { requestUrl, configKey, configKeyHashHeader, browserExamKey, requestHashHeader } = params;
  if (!configKeyHashHeader && !requestHashHeader) {
    return { ok: false, matched: null, reason: 'Missing Safe Exam Browser verification header.' };
  }
  if (configKeyHashHeader) {
    const expected = expectedSebConfigKeyHash(requestUrl, configKey);
    if (timingSafeHexEqual(configKeyHashHeader, expected)) {
      return { ok: true, matched: 'config_key' };
    }
  }
  if (browserExamKey && requestHashHeader) {
    const expectedReq = sha256Hex(`${requestUrl}${browserExamKey.toLowerCase()}`);
    if (timingSafeHexEqual(requestHashHeader, expectedReq)) {
      return { ok: true, matched: 'request_hash' };
    }
  }
  return { ok: false, matched: null, reason: 'Safe Exam Browser header hash mismatch.' };
}
