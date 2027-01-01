import dns from 'node:dns/promises';
import net from 'node:net';
import { chromium, Browser, BrowserContext, Page, Route } from 'playwright-core';
import logger from '../../config/logger';
import type { Journey, JourneyStep, GateResult, VibeVerificationResult } from './types';

const STEP_TIMEOUT_MS = 8_000;
const DEFAULT_TOTAL_BUDGET_MS = 60_000;
const SCREENSHOT_VIEWPORT = { width: 1024, height: 640 };
const MAX_CONCURRENT_VIBE_RUNS = Math.max(1, Number(process.env.VIBE_MAX_CONCURRENCY) || 2);
let activeVibeRuns = 0;

export type DnsLookupAddress = { address: string; family: number };
export type DnsLookupFn = (
  hostname: string,
  options: { all: true; verbatim: true }
) => Promise<DnsLookupAddress[]>;

const defaultDnsLookup: DnsLookupFn = (hostname, options) => dns.lookup(hostname, options);

export class SubmissionUrlError extends Error {}

export class VibeBusyError extends Error {
  statusCode = 429;
  constructor(message = 'Verification runner is busy. Please try again in a moment.') {
    super(message);
    this.name = 'VibeBusyError';
  }
}

/**
 * Chromium executable path for THIS process. Left undefined in production so
 * Playwright resolves its own managed browser (installed at deploy time via
 * `npx playwright install chromium` — playwright-core ships no browser of its
 * own on purpose, so a real deployment must run that once). Set
 * PLAYWRIGHT_CHROMIUM_PATH to point at a pre-installed binary in
 * environments (like this dev sandbox) that already have one. Read lazily
 * (not as a module-load-time const) so tests that set this env var after
 * importing this module — imports are hoisted above other top-level code —
 * still take effect.
 */
function chromiumExecutablePath(): string | undefined {
  return process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined;
}

function normalizeHostname(rawHost: string): string {
  let host = rawHost.toLowerCase().trim();
  if (host.startsWith('[') && host.endsWith(']')) {
    host = host.slice(1, -1);
  }
  return host.replace(/\.+$/, '');
}

function isBlockedIpv4Octets(a: number, b: number, c: number, d: number): boolean {
  if ([a, b, c, d].some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  return (
    a === 0 || // 0.0.0.0/8 ("this" network)
    a === 10 || // 10.0.0.0/8 (RFC1918)
    (a === 100 && b >= 64 && b <= 127) || // 100.64.0.0/10 (CGNAT)
    a === 127 || // 127.0.0.0/8 (loopback)
    (a === 169 && b === 254) || // 169.254.0.0/16 (link-local / cloud metadata)
    (a === 172 && b >= 16 && b <= 31) || // 172.16.0.0/12 (RFC1918)
    (a === 192 && b === 0 && c === 0) || // 192.0.0.0/24 (IETF protocol)
    (a === 192 && b === 0 && c === 2) || // 192.0.2.0/24 (TEST-NET-1)
    (a === 192 && b === 168) || // 192.168.0.0/16 (RFC1918)
    (a === 198 && (b === 18 || b === 19)) || // 198.18.0.0/15 (benchmark)
    (a === 198 && b === 51 && c === 100) || // 198.51.100.0/24 (TEST-NET-2)
    (a === 203 && b === 0 && c === 113) || // 203.0.113.0/24 (TEST-NET-3)
    a >= 224 // 224.0.0.0/4 multicast + 240.0.0.0/4 reserved + broadcast
  );
}

function parseIpv6Groups(raw: string): number[] | null {
  const withoutZone = raw.split('%')[0];
  let addr = withoutZone;

  // Handle IPv4-dotted suffix such as ::ffff:127.0.0.1
  const lastColon = addr.lastIndexOf(':');
  if (lastColon !== -1 && addr.slice(lastColon + 1).includes('.')) {
    const v4Parts = addr.slice(lastColon + 1).split('.').map(Number);
    if (v4Parts.length !== 4 || v4Parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
      return null;
    }
    const g6 = ((v4Parts[0] << 8) | v4Parts[1]).toString(16);
    const g7 = ((v4Parts[2] << 8) | v4Parts[3]).toString(16);
    addr = `${addr.slice(0, lastColon)}:${g6}:${g7}`;
  }

  const halves = addr.split('::');
  if (halves.length > 2) return null;

  const left = halves[0] ? halves[0].split(':') : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  const missing = 8 - (left.length + right.length);
  if (halves.length === 2 ? missing < 1 : missing !== 0) return null;

  const parts = halves.length === 2 ? [...left, ...Array(missing).fill('0'), ...right] : left;
  if (parts.length !== 8) return null;

  const groups: number[] = [];
  for (const part of parts) {
    if (!/^[0-9a-f]{1,4}$/i.test(part)) return null;
    groups.push(parseInt(part, 16));
  }
  return groups;
}

export function isBlockedIp(rawIp: string): boolean {
  const addr = normalizeHostname(rawIp).split('%')[0];
  const version = net.isIP(addr);

  if (version === 4) {
    const [a, b, c, d] = addr.split('.').map(Number);
    return isBlockedIpv4Octets(a, b, c, d);
  }

  if (version === 6) {
    const groups = parseIpv6Groups(addr);
    if (!groups) return true;
    const [g0, g1, g2, g3, g4, g5, g6, g7] = groups;

    // Unspecified (::) and loopback (::1)
    if (groups.every((g) => g === 0)) return true;
    if (g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0 && g6 === 0 && g7 === 1) {
      return true;
    }

    // IPv4-mapped (::ffff:0:0/96) and IPv4-compatible (::/96)
    if (g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0 && (g5 === 0xffff || g5 === 0)) {
      return isBlockedIpv4Octets((g6 >> 8) & 0xff, g6 & 0xff, (g7 >> 8) & 0xff, g7 & 0xff);
    }

    // NAT64 well-known prefix (64:ff9b::/96)
    if (g0 === 0x0064 && g1 === 0xff9b && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0) {
      return isBlockedIpv4Octets((g6 >> 8) & 0xff, g6 & 0xff, (g7 >> 8) & 0xff, g7 & 0xff);
    }

    // 6to4 (2002::/16) — inspect embedded IPv4
    if (g0 === 0x2002) {
      return isBlockedIpv4Octets((g1 >> 8) & 0xff, g1 & 0xff, (g2 >> 8) & 0xff, g2 & 0xff);
    }

    if ((g0 & 0xfe00) === 0xfc00) return true; // ULA fc00::/7
    if ((g0 & 0xffc0) === 0xfe80) return true; // link-local fe80::/10
    if ((g0 & 0xffc0) === 0xfec0) return true; // deprecated site-local fec0::/10
    if ((g0 & 0xff00) === 0xff00) return true; // multicast ff00::/8
    if (g0 === 0x2001 && g1 === 0x0db8) return true; // documentation 2001:db8::/32
    if (g0 === 0x0100 && g1 === 0 && g2 === 0 && g3 === 0) return true; // discard-only 100::/64
    return false;
  }

  return false;
}

/**
 * Synchronous lexical SSRF guard for submission URLs: rejects non-http(s)
 * schemes, local/internal hostnames, IPv6 bracket/trailing-dot tricks, and
 * literal private/loopback/link-local/CGNAT/ULA/multicast/reserved IPs
 * (including IPv4-mapped IPv6). Use {@link validateSubmissionUrlAsync} before
 * opening network connections so DNS resolution is checked too.
 */
export function validateSubmissionUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new SubmissionUrlError('Enter a valid URL, e.g. https://your-app.vercel.app');
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new SubmissionUrlError('URL must start with http:// or https://');
  }

  const hostname = normalizeHostname(url.hostname);
  if (!hostname) {
    throw new SubmissionUrlError('Enter a valid URL, e.g. https://your-app.vercel.app');
  }

  const blockedExact = new Set(['localhost', '0.0.0.0', '::1', '::', 'metadata.google.internal', 'metadata.goog']);
  if (blockedExact.has(hostname)) {
    throw new SubmissionUrlError('That URL points at a local/internal address — submit your public deployment URL.');
  }
  if (hostname.endsWith('.localhost') || hostname.endsWith('.local') || hostname.endsWith('.internal')) {
    throw new SubmissionUrlError('That URL points at a local/internal address — submit your public deployment URL.');
  }

  if (net.isIP(hostname.split('%')[0]) !== 0 && isBlockedIp(hostname)) {
    throw new SubmissionUrlError('That URL points at a private/internal IP address — submit your public deployment URL.');
  }

  return url;
}

/**
 * Verify that every A/AAAA address returned by DNS for `hostname` is public.
 */
export async function assertPublicHostname(
  rawHostname: string,
  lookupFn: DnsLookupFn = defaultDnsLookup
): Promise<void> {
  const hostname = normalizeHostname(rawHostname);
  if (!hostname) {
    throw new SubmissionUrlError('Enter a valid URL, e.g. https://your-app.vercel.app');
  }
  const ipCandidate = hostname.split('%')[0];
  if (net.isIP(ipCandidate) !== 0) {
    if (isBlockedIp(ipCandidate)) {
      throw new SubmissionUrlError('That URL points at a private/internal IP address — submit your public deployment URL.');
    }
    return;
  }

  let records: DnsLookupAddress[];
  try {
    records = await lookupFn(hostname, { all: true, verbatim: true });
  } catch {
    throw new SubmissionUrlError('Could not resolve that hostname — submit a publicly reachable URL.');
  }

  if (!records || records.length === 0) {
    throw new SubmissionUrlError('Could not resolve that hostname — submit a publicly reachable URL.');
  }

  for (const record of records) {
    if (isBlockedIp(record.address)) {
      throw new SubmissionUrlError('That URL resolves to a private/internal IP address — submit your public deployment URL.');
    }
  }
}

/**
 * Full async SSRF guard: lexical checks plus DNS resolution of all addresses.
 */
export async function validateSubmissionUrlAsync(
  raw: string,
  lookupFn: DnsLookupFn = defaultDnsLookup
): Promise<URL> {
  const url = validateSubmissionUrl(raw);
  await assertPublicHostname(url.hostname, lookupFn);
  return url;
}

async function resolveTarget(
  baseUrl: URL,
  target: string | undefined,
  opts: { enforcePublicNetwork: boolean; lookupFn: DnsLookupFn }
): Promise<string> {
  const resolved = target ? new URL(target, baseUrl) : new URL(baseUrl.toString());
  if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') {
    throw new SubmissionUrlError('Journey target URL must use http:// or https://');
  }
  if (resolved.origin !== baseUrl.origin) {
    throw new SubmissionUrlError('Journey target URL cannot navigate to a different origin');
  }
  if (opts.enforcePublicNetwork) {
    await validateSubmissionUrlAsync(resolved.toString(), opts.lookupFn);
  }
  return resolved.toString();
}

async function runStep(
  page: Page,
  step: JourneyStep,
  baseUrl: URL,
  opts: { enforcePublicNetwork: boolean; lookupFn: DnsLookupFn }
): Promise<void> {
  switch (step.action) {
    case 'goto': {
      const dest = await resolveTarget(baseUrl, step.target, opts);
      await page.goto(dest, { timeout: STEP_TIMEOUT_MS, waitUntil: 'domcontentloaded' });
      return;
    }
    case 'click': {
      if (!step.target) throw new Error('click step is missing a target selector');
      await page.locator(step.target).first().click({ timeout: STEP_TIMEOUT_MS });
      return;
    }
    case 'fill': {
      if (!step.target) throw new Error('fill step is missing a target selector');
      await page.locator(step.target).first().fill(step.value ?? '', { timeout: STEP_TIMEOUT_MS });
      return;
    }
    case 'expect_visible': {
      if (!step.target) throw new Error('expect_visible step is missing a target selector');
      await page.locator(step.target).first().waitFor({ state: 'visible', timeout: STEP_TIMEOUT_MS });
      return;
    }
    case 'expect_hidden': {
      if (!step.target) throw new Error('expect_hidden step is missing a target selector');
      await page.locator(step.target).first().waitFor({ state: 'hidden', timeout: STEP_TIMEOUT_MS });
      return;
    }
    case 'reload': {
      await page.reload({ timeout: STEP_TIMEOUT_MS, waitUntil: 'domcontentloaded' });
      return;
    }
    case 'wait': {
      if (step.target) {
        await page.locator(step.target).first().waitFor({ state: 'attached', timeout: STEP_TIMEOUT_MS });
      } else {
        const ms = Math.min(Math.max(Number(step.value) || 1000, 0), STEP_TIMEOUT_MS);
        await page.waitForTimeout(ms);
      }
      return;
    }
    case 'screenshot': {
      // Purely documentary — capturing happens on the caller side after each
      // step; this action just needs to not throw.
      return;
    }
    default:
      throw new Error(`Unknown journey step action: ${(step as { action?: string }).action}`);
  }
}

async function captureScreenshot(page: Page): Promise<string | null> {
  try {
    const buf = await page.screenshot({ type: 'jpeg', quality: 60, timeout: 5_000 });
    return `data:image/jpeg;base64,${buf.toString('base64')}`;
  } catch {
    return null;
  }
}

export async function installNetworkGuard(
  context: BrowserContext,
  baseUrl: URL,
  opts: { enforcePublicNetwork: boolean; lookupFn: DnsLookupFn }
): Promise<void> {
  const checkedHosts = new Map<string, { allowed: boolean; expiresAt: number }>();

  const assertAllowed = async (url: string) => {
    validateSubmissionUrl(url);
    await assertPublicHostname(normalizeHostname(new URL(url).hostname), opts.lookupFn);
  };

  // Playwright does not call the route handler again for redirect hops, so
  // every hop is fetched and checked here.
  const forward = async (route: Route) => {
    const navigation = route.request().isNavigationRequest();
    let url = route.request().url();
    let response = await route.fetch({ maxRedirects: 0 });
    for (let hops = 0; response.status() >= 300 && response.status() < 400; hops += 1) {
      const location = response.headers()['location'];
      if (!location) break;
      url = new URL(location, url).toString();
      await assertAllowed(url);
      if (hops >= 5 || route.request().method() === 'PUT' || [307, 308].includes(response.status()) && route.request().method() !== 'GET') {
        throw new Error('Redirect not allowed');
      }
      if (navigation) {
        // A fresh navigation keeps the page's URL right and is checked again.
        const target = url.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
        return route.fulfill({
          status: 200,
          headers: { ...response.headers(), 'content-type': 'text/html', location: '' },
          body: `<meta http-equiv="refresh" content="0;url=${target}">`,
        });
      }
      response = await route.fetch({ url, maxRedirects: 0, method: 'GET' });
    }
    return route.fulfill({ response });
  };

  await context.routeWebSocket(/.*/, async (socket) => {
    try {
      const url = new URL(socket.url().replace(/^ws/, 'http'));
      if (opts.enforcePublicNetwork || url.origin !== baseUrl.origin) await assertAllowed(url.toString());
      socket.connectToServer();
    } catch {
      await socket.close();
    }
  });

  await context.route('**/*', async (route) => {
    const req = route.request();
    const rawUrl = req.url();
    let reqUrl: URL;
    try {
      reqUrl = new URL(rawUrl);
    } catch {
      return route.abort('blockedbyclient');
    }

    if (reqUrl.protocol === 'about:') {
      return route.continue();
    }
    if (reqUrl.protocol === 'data:') {
      const isSafeInline = !req.isNavigationRequest() && /^data:(image|font)\//i.test(rawUrl);
      return isSafeInline ? route.continue() : route.abort('blockedbyclient');
    }
    if (reqUrl.protocol !== 'http:' && reqUrl.protocol !== 'https:') {
      return route.abort('blockedbyclient');
    }

    // In local test mode (`enforcePublicNetwork === false`), allow requests
    // targeting the exact local test server origin while still guarding everything else.
    if (!opts.enforcePublicNetwork && reqUrl.origin === baseUrl.origin) {
      return route.continue();
    }

    const hostname = normalizeHostname(reqUrl.hostname);
    try {
      validateSubmissionUrl(reqUrl.toString());
      const now = Date.now();
      const cached = !req.isNavigationRequest() ? checkedHosts.get(hostname) : undefined;
      if (cached && cached.expiresAt > now) {
        return cached.allowed ? await forward(route) : route.abort('blockedbyclient');
      }
      await assertPublicHostname(hostname, opts.lookupFn);
      checkedHosts.set(hostname, { allowed: true, expiresAt: now + 10_000 });
      return await forward(route);
    } catch {
      checkedHosts.set(hostname, { allowed: false, expiresAt: Date.now() + 10_000 });
      return route.abort('blockedbyclient');
    }
  });
}

async function runJourney(
  browser: Browser,
  journey: Journey,
  baseUrl: URL,
  opts: { enforcePublicNetwork: boolean; lookupFn: DnsLookupFn }
): Promise<GateResult> {
  const steps = journey.steps || [];
  // Service workers would make requests the guard never sees.
  const context = await browser.newContext({ viewport: SCREENSHOT_VIEWPORT, serviceWorkers: 'block' });
  const page = await context.newPage();
  let stepsPassed = 0;
  let failureStep: string | undefined;
  let failureReason: string | undefined;
  let screenshotUrl: string | null = null;

  try {
    await installNetworkGuard(context, baseUrl, opts);
    for (const step of steps) {
      try {
        await runStep(page, step, baseUrl, opts);
        stepsPassed += 1;
      } catch (err) {
        failureStep = step.label || `${step.action} ${step.target || ''}`.trim();
        failureReason = err instanceof Error ? err.message.split('\n')[0] : String(err);
        // Never hand back a picture of some other site.
        screenshotUrl = new URL(page.url()).origin === baseUrl.origin ? await captureScreenshot(page) : null;
        break;
      }
    }
  } finally {
    await context.close().catch(() => {});
  }

  const passed = steps.length > 0 && stepsPassed === steps.length;
  return {
    journeyId: journey.id,
    label: journey.label,
    passed,
    steps_passed: stepsPassed,
    steps_total: steps.length,
    failure_step: passed ? undefined : failureStep,
    failure_reason: passed ? undefined : (failureReason || 'Journey has no steps configured'),
    screenshot_url: screenshotUrl,
  };
}

/**
 * Run every journey in an acceptance contract against a live, publicly
 * reachable deployment URL using a real headless browser. Journeys run
 * sequentially in fresh browser contexts (so one journey's state — cookies,
 * localStorage, a logged-in session — never leaks into the next) inside a
 * single browser process for speed.
 */
export async function runVibeVerification(params: {
  journeys: Journey[];
  submissionRef: string;
  totalBudgetMs?: number;
  lookupFn?: DnsLookupFn;
}): Promise<VibeVerificationResult> {
  const lookupFn = params.lookupFn ?? defaultDnsLookup;
  const baseUrl = await validateSubmissionUrlAsync(params.submissionRef, lookupFn);
  return runVibeVerificationInternal({
    ...params,
    baseUrl,
    enforcePublicNetwork: true,
    lookupFn,
  });
}

/**
 * Same as {@link runVibeVerification} but takes an already-validated URL,
 * skipping the SSRF guard for the base origin only. Exists so tests can drive
 * the browser logic against a local test server without weakening the guard
 * the real entry point enforces — never call this directly with a
 * caller-supplied string.
 */
export async function runVibeVerificationAgainstUrl(params: {
  journeys: Journey[];
  baseUrl: URL;
  submissionRef: string;
  totalBudgetMs?: number;
  lookupFn?: DnsLookupFn;
}): Promise<VibeVerificationResult> {
  return runVibeVerificationInternal({
    ...params,
    enforcePublicNetwork: false,
    lookupFn: params.lookupFn ?? defaultDnsLookup,
  });
}

async function runVibeVerificationInternal(params: {
  journeys: Journey[];
  baseUrl: URL;
  submissionRef: string;
  totalBudgetMs?: number;
  enforcePublicNetwork: boolean;
  lookupFn: DnsLookupFn;
}): Promise<VibeVerificationResult> {
  const startedAt = Date.now();
  const { baseUrl, enforcePublicNetwork, lookupFn } = params;
  const budget = params.totalBudgetMs ?? DEFAULT_TOTAL_BUDGET_MS;
  const journeys = params.journeys || [];

  if (journeys.length === 0) {
    return {
      verdict: 'failed',
      gates_passed: 0,
      gates_total: 0,
      score_pct: 0,
      gate_results: [],
      logs_tail: '[vibe] This stage has no journeys configured in its acceptance contract.',
      duration_ms: Date.now() - startedAt,
      submission_source: 'live_url',
      submission_ref: params.submissionRef,
    };
  }

  if (activeVibeRuns >= MAX_CONCURRENT_VIBE_RUNS) {
    throw new VibeBusyError();
  }
  activeVibeRuns += 1;

  let browser: Browser | null = null;
  const gateResults: GateResult[] = [];
  const logLines: string[] = [`[vibe] Verifying ${baseUrl.toString()} against ${journeys.length} journey(s).`];

  try {
    // Containers without unprivileged user namespaces require --no-sandbox for Chromium.
    // Set CHROME_SANDBOX=1 in hardened hosts/containers where the Chromium sandbox works.
    const launchArgs = ['--disable-dev-shm-usage'];
    if (process.env.CHROME_SANDBOX !== '1') {
      launchArgs.unshift('--no-sandbox');
    }
    browser = await chromium.launch({
      headless: true,
      executablePath: chromiumExecutablePath(),
      args: launchArgs,
    });

    for (const journey of journeys) {
      if (Date.now() - startedAt > budget) {
        gateResults.push({
          journeyId: journey.id,
          label: journey.label,
          passed: false,
          steps_passed: 0,
          steps_total: (journey.steps || []).length,
          failure_step: undefined,
          failure_reason: 'Verification time budget exceeded before this journey could run.',
          screenshot_url: null,
        });
        logLines.push(`[vibe] ⏭ ${journey.label}: skipped (time budget exceeded)`);
        continue;
      }

      const result = await runJourney(browser, journey, baseUrl, { enforcePublicNetwork, lookupFn });
      gateResults.push(result);
      logLines.push(
        result.passed
          ? `[vibe] ✓ ${journey.label} (${result.steps_passed}/${result.steps_total} steps)`
          : `[vibe] ✗ ${journey.label}: ${result.failure_reason} (at "${result.failure_step}")`
      );
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    logger.error('Vibe verification browser error', err);
    logLines.push(`[vibe] Browser error: ${message}`);
    // Any journeys we didn't get to are recorded as not-run failures so the
    // gate counts stay consistent with journeys.length.
    for (const journey of journeys.slice(gateResults.length)) {
      gateResults.push({
        journeyId: journey.id,
        label: journey.label,
        passed: false,
        steps_passed: 0,
        steps_total: (journey.steps || []).length,
        failure_reason: `Verification could not run: ${message}`,
        screenshot_url: null,
      });
    }
  } finally {
    await browser?.close().catch(() => {});
    activeVibeRuns = Math.max(0, activeVibeRuns - 1);
  }

  const gatesPassed = gateResults.filter((g) => g.passed).length;
  const gatesTotal = gateResults.length;
  const scorePct = gatesTotal > 0 ? Math.round((gatesPassed / gatesTotal) * 100) : 0;
  const verdict: VibeVerificationResult['verdict'] =
    gatesPassed === gatesTotal && gatesTotal > 0 ? 'passed' : gatesPassed > 0 ? 'partial' : 'failed';

  return {
    verdict,
    gates_passed: gatesPassed,
    gates_total: gatesTotal,
    score_pct: scorePct,
    gate_results: gateResults,
    logs_tail: logLines.join('\n'),
    duration_ms: Date.now() - startedAt,
    submission_source: 'live_url',
    submission_ref: params.submissionRef,
  };
}
