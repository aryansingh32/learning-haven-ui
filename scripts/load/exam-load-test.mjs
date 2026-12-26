#!/usr/bin/env node
/**
 * Local Disposable Exam Load Test (N3.10)
 *
 * SAFETY GUARD: Refuses ANY non-loopback hostname or Supabase URL so it can
 * never accidentally stress a live or hosted environment.
 *
 * Usage (local Campus API on port 5100):
 *   LOAD_TEST_URL=http://127.0.0.1:5100 \
 *   LOAD_TEST_CONCURRENCY=25 \
 *   LOAD_TEST_REQUESTS=200 \
 *   node scripts/load/exam-load-test.mjs
 *
 * Optional authenticated exam route probe (provide disposable local JWT):
 *   LOAD_TEST_PATH=/campus/v1/me LOAD_TEST_BEARER=<local-jwt> node scripts/load/exam-load-test.mjs
 */

const BASE_URL = (process.env.LOAD_TEST_URL ?? 'http://127.0.0.1:5100').replace(/\/+$/, '');
const TARGET_PATH = process.env.LOAD_TEST_PATH ?? '/health';
const BEARER = process.env.LOAD_TEST_BEARER ?? '';
const CONCURRENCY = Math.min(200, Math.max(1, Number(process.env.LOAD_TEST_CONCURRENCY) || 20));
const TOTAL_REQUESTS = Math.min(10000, Math.max(1, Number(process.env.LOAD_TEST_REQUESTS) || 100));

function assertSafeLocalUrl(raw) {
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error(`Invalid LOAD_TEST_URL: ${raw}`);
  }
  const host = parsed.hostname.toLowerCase();
  const allowedHosts = new Set(['127.0.0.1', 'localhost', '[::1]', '::1']);
  if (!allowedHosts.has(host)) {
    throw new Error(
      `REFUSED: LOAD_TEST_URL host "${host}" is not loopback. This script only targets disposable local instances.`,
    );
  }
  if (/supabase|pooler|amazonaws|vercel|railway|render/i.test(raw)) {
    throw new Error('REFUSED: Target URL looks like a hosted/cloud endpoint.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`REFUSED: Unsupported protocol ${parsed.protocol}`);
  }
  return parsed;
}

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[Math.max(0, idx)];
}

async function main() {
  const base = assertSafeLocalUrl(BASE_URL);
  if (TARGET_PATH.startsWith('//') || TARGET_PATH.startsWith('/\\')) {
    throw new Error('REFUSED: LOAD_TEST_PATH must be a single-slash relative path.');
  }
  const fullUrl = assertSafeLocalUrl(
    new URL(TARGET_PATH.startsWith('/') ? TARGET_PATH : `/${TARGET_PATH}`, base).toString(),
  ).toString();
  const headers = BEARER ? { Authorization: `Bearer ${BEARER}` } : {};

  console.log(`Starting local load test: ${fullUrl} (${TOTAL_REQUESTS} reqs, concurrency=${CONCURRENCY})`);
  const latencies = [];
  const statusCounts = new Map();
  let errors = 0;
  let nextIndex = 0;
  const startedAt = performance.now();

  async function worker() {
    while (true) {
      const i = nextIndex++;
      if (i >= TOTAL_REQUESTS) return;
      const t0 = performance.now();
      try {
        const res = await fetch(fullUrl, { headers, signal: AbortSignal.timeout(10_000) });
        await res.arrayBuffer();
        latencies.push(performance.now() - t0);
        statusCounts.set(res.status, (statusCounts.get(res.status) ?? 0) + 1);
      } catch {
        errors++;
      }
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
  const elapsedMs = performance.now() - startedAt;
  latencies.sort((a, b) => a - b);

  const report = {
    url: fullUrl,
    totalRequests: TOTAL_REQUESTS,
    concurrency: CONCURRENCY,
    elapsedMs: Math.round(elapsedMs),
    rps: Number(((TOTAL_REQUESTS / Math.max(1, elapsedMs)) * 1000).toFixed(2)),
    errors,
    statuses: Object.fromEntries([...statusCounts.entries()].sort((a, b) => a[0] - b[0])),
    latencyMs: {
      p50: Number(percentile(latencies, 50).toFixed(2)),
      p95: Number(percentile(latencies, 95).toFixed(2)),
      p99: Number(percentile(latencies, 99).toFixed(2)),
      max: Number((latencies[latencies.length - 1] ?? 0).toFixed(2)),
    },
  };

  console.log(JSON.stringify(report, null, 2));
  if (errors > 0) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
