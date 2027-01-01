# Security audit: apps/api, apps/campus-api and front-end exposure

Date: 2027-01-01. Branch: `feat/assessment-platform`, including uncommitted work.
Method: static review against OWASP ASVS 5.0 and API Security Top 10, plus `pnpm audit --prod`.
Nothing was executed against a running, live or remote system.

- **Confirmed** means the flaw follows directly from the code or SQL read. It was not reproduced at runtime.
- **Theoretical** means it depends on deployment settings, live data or library behaviour that was not checked.

Paths are relative to the repo root. Line numbers are from the working tree on the audit date.

## Summary

| ID | Sev | Status | Finding |
|----|-----|--------|---------|
| 01 | P0 | Confirmed | Learner code runs unsandboxed on the API host |
| 02 | P0 | Confirmed (free plan row assumed as seeded) | Any course or project can be unlocked for free |
| 03 | P0 | Confirmed in migrations; live state unchecked | New route tables have no RLS |
| 04 | P1 | Confirmed | Apprenticeship enrolment accepts any valid payment |
| 05 | P1 | Confirmed (file tracked); key validity unchecked | API key committed to the repo |
| 06 | P1 | Confirmed code; redirect behaviour from Playwright docs | SSRF in the vibe-mode verifier |
| 07 | P2 | Confirmed | Quiz answers and solutions of private or draft courses are readable |
| 08 | P2 | Confirmed | Challenge results and XP can be forged |
| 09 | P2 | Confirmed | Any admin can move money and change platform content |
| 10 | P2 | Confirmed | SSRF through images in notebook PDF export |
| 11 | P2 | Confirmed | Coupon limits can be bypassed |
| 12 | P2 | Confirmed | Webhooks grant on `authorized` and can lose events |
| 13 | P2 | Theoretical (depends on env) | Unset `NODE_ENV` enables development behaviour |
| 14 | P2 | Confirmed | Vulnerable production dependencies |
| 15 | P2 | Documented residual risk | Payments sandbox hardening gaps |
| 16 | P3 | Mixed | Smaller items |

## P0

### 01. Learner code runs unsandboxed on the API host (confirmed)

- **Where:** `apps/api/src/modules/build-haven/sandboxRunner.ts:1076` (`spawn`), `:1339-1375` (stdout mode), `:1508-1554` (Python), `:1615` (JavaScript `vm`), `:1799-1825` (Java); Go follows.
- **Reached from:** `POST /api/chapters/:chapterId/challenge/run` and `/submit` (`apps/api/src/modules/learning/routes/chapters.ts:294,317`), and Build Haven stage submit (`apps/api/src/modules/build-haven/service.ts:1101`).
- **Failure:** any signed-up user submits code to a free chapter that has an `evaluation` spec. It runs as the API process user with the host filesystem and network. Trimming the child environment does not help: the same user can normally read `/proc/<parent>/environ`, which holds the service-role key, database URL and payment secrets. Node's `vm` is not a security boundary; host objects passed into the context (`Math`, `JSON`, `Array`) lead back to `process`. The chapter routes also have no rate limit.
- **Fix:** send every `runDeclarativeChallengeSandbox` execution through Judge0 or the hardened Docker flags used elsewhere in the same file (`--network none`, read-only, non-root, memory and PID limits). Fail closed in production when no isolated runner exists, as `execute.controller.ts` already does for Java. Add `submissionRateLimit` to the run and submit routes. Until then, do not deploy this path. If it was ever deployed, rotate all server secrets.

### 02. Any course or project can be unlocked for free (confirmed)

- **Where:** `apps/api/src/modules/billing/routes/payments.v2.ts:17,66`; `apps/api/src/modules/billing/services/payments.v2.service.ts:86,99,310,387-402`.
- **Failure:** `POST /api/v2/payments/create-order` accepts any `plan_id` with any `resource_type` and `resource_id`. The price comes only from the plan. With the seeded Free plan (`price_monthly = 0`, `price_annual = 0`) the server creates a `free_order_...`. `/verify` then skips the signature (any non-empty strings pass) and `activate` grants an entitlement for the requested resource. A verified-email account unlocks any paid course, career path, project or apprenticeship programme for nothing. Even with the Free plan disabled, the cheapest paid plan buys any resource at that price, and a `lifetime` cycle lasts 100 years.
- **Fix:** remove `resource_type`/`resource_id` from plan orders (the course and bundle order routes already price correctly). If resource orders are still needed, derive the price from the resource on the server. Reject zero-price plan orders that name a resource. Check `user_entitlements` for rows sourced from zero-amount payments.

### 03. New route tables have no row-level security (confirmed in migrations)

- **Where:** `apps/api/supabase/migrations/20261231000100_forge_route_customization_and_projects.sql:17`; `20261231000200_forge_route_nodes_and_banners.sql:5,25,56`.
- **Tables:** `learning_route_projects`, `learning_route_banners`, `learning_route_nodes`, `user_route_node_progress`.
- **Failure:** Supabase grants `anon` and `authenticated` full rights on new `public` tables by default (the repo's own test stubs and `20261008000001` say so). With the public anon key, anyone can insert or rewrite banners and roadmap nodes, including links shown to every learner, delete them, and read or alter other users' progress. A `javascript:` URL in `custom_url` (`apps/web/src/features/learning/components/RouteSteppingPath.tsx:897`) may execute; that part is theoretical.
- **Fix:** before applying these migrations anywhere, enable RLS on all four, revoke all from `anon` and `authenticated` (the API uses the pool), and add SQL-suite checks. If already applied, check the rows for tampering.
- **Also check (theoretical):** `public.roadmaps`, `roadmap_items` (`20260216000002_advanced_admin.sql:121,150`) and `plans_config` (`:176`) have no RLS statement in any migration. They may be absent or fixed by hand on live.

## P1

### 04. Apprenticeship enrolment accepts any valid payment (confirmed)

- **Where:** `apps/api/src/modules/apprenticeship/enrollment.controller.ts:156,189`.
- **Failure:** `enroll` checks only that the signature matches `orderId|paymentId`. It does not check that the order belongs to the caller, is for this `programId`, has the programme's price, or is unused. A user pays for any cheap item, then enrols in an expensive programme with the same three values, repeatedly across programmes. Errors from the payment update are ignored, so enrolment proceeds with no payment row.
- **Fix:** load the payment by order id under a row lock; require matching user, programme, amount and `status = 'created'`; fail otherwise. Note that `createOrder` inserts a row without `plan_id` or `resource_type`, which the `payments` check constraint from `20261103000001` should reject; fix that too or legitimate enrolments will fail.

### 05. API key committed to the repo (confirmed)

- **Where:** `apps/api/test-db.js:10` and `apps/api/test-db.ts:11` (an OpenRouter-style `sk-or-...` value). Both files are tracked.
- **Failure:** anyone with repo access can spend on the account. The value stays in git history after deletion.
- **Fix:** revoke and rotate the key, delete both scratch scripts, add secret scanning to CI.
- **Unchecked:** `admin/.env` and `backend/.env` appear in git history by name. Their contents were not inspected (blocked by the session's permission guard). The owner should review them and rotate anything real.

### 06. SSRF in the vibe-mode verifier (confirmed code)

- **Where:** `apps/api/src/modules/build-haven/vibeVerifier.ts:332` (request guard), `:417` (screenshot returned), `:506` (`--no-sandbox`).
- **Failure:** the guard checks requests seen by `page.route`. Playwright does not call the route handler again for redirect hops, and WebSockets are not covered. A learner submits a public URL that answers `302` to an internal address or cloud metadata; a failed step returns a screenshot of that page. DNS rebinding between the check and Chromium's own lookup is also possible (theoretical). Chromium runs without its sandbox by default, beside the API secrets.
- **Fix:** run the browser in a separate container whose network blocks private, link-local and metadata ranges (egress proxy or firewall). Keep the Chromium sandbox on. Do not return screenshots for off-origin pages.

## P2

### 07. Private and draft course content is readable by chapter id (confirmed)

`apps/api/src/modules/learning/services/learningGate.service.ts:145,179` checks paywall, prerequisites and drip, but never `canSeeCourse`. The write routes in `chapters.ts:17,58` and the challenge solution route (`chapters.service.ts:229`) rely on it. A user from another college, or a learner who has a draft chapter UUID, gets questions, options, correct answers, explanations and solution files.
**Fix:** call `CourseAccessService.canSeeCourse` inside `chapterGate` and return 404.

### 08. Challenge results and XP can be forged (confirmed)

Test cases, expected values and the result marker share the process with learner code (`sandboxRunner.ts`, the evaluator templates around `:1508` and `:1615`). Code can read the expected values from stdin or print its own `FORGE_EVAL_JSON=` line and exit. `revealChallengeSolution` also has no attempt requirement. Leaderboards and certificates inherit this.
**Fix:** send only inputs to the sandbox, compare outside it, and use a per-run random marker. Gate solution reveal.

### 09. Function-level authorization is coarse (confirmed)

`apps/api/src/modules/admin/routes/admin.ts:38` requires `admin` or `super_admin`. Withdrawal processing (`:362`), custom referrals (`:262-264`), referral configuration (`:240`), CMS writes (`:210`), route, banner and certificate-template edits need nothing more. The roles and permissions tables are editable but not enforced on these routes.
**Fix:** require `super_admin` or a specific permission for money, referral and global-content writes. Validate CMS payloads with a schema and restrict URL fields to `https:` or relative paths.

### 10. SSRF through notebook PDF export (confirmed)

`apps/api/src/modules/learning/services/notebook.service.ts:86,450` fetches every Markdown image URL in a document step with no host check, size limit or timeout. College staff can author `doc` steps with free Markdown (`apps/campus-api/src/routes/content.ts:184`). A tenant can make the Forge API call internal addresses; responses that decode as images are embedded in the PDF, and large responses can exhaust memory.
**Fix:** allow only `https:` on your own storage hosts, reject private addresses and redirects, cap size and time.

### 11. Coupon limits can be bypassed (confirmed)

`payments.v2.service.ts:531` checks `max_uses` and per-user use when the order is created; usage is recorded at activation (`:360`). A user can open many discounted orders first, then pay them all.
**Fix:** reserve the use atomically at order time, or re-check under lock at activation.

### 12. Webhook handling (confirmed)

`payments.v2.service.ts:437` activates on `payment.authorized`, so access can be granted for money that is never captured. `:483` sets `failed` without checking the current status, so a late failure event can overwrite `captured`. Errors are swallowed and answered with 200, so Razorpay does not retry a failed activation. Any refund event, including a partial one, revokes everything bought with the payment.
**Fix:** activate on `captured` only, guard state transitions, return 5xx on processing errors, handle partial refunds.

### 13. Unset `NODE_ENV` enables development behaviour (theoretical)

`apps/api/src/config/env.ts:17` and `apps/campus-api/src/env.ts:5` default to `development`. That enables the `JWT_SECRET` token fallback (`apps/api/src/middleware/auth.ts:79`), private-network CORS, error messages in responses, and the local code runner (`packages/judge/src/runner.ts:47`).
**Fix:** default to `production`, or refuse to start when unset.

### 14. Dependencies (confirmed by `pnpm audit --prod`)

0 critical, 36 high, 67 moderate, 10 low. Most relevant:

| Package | Path | Fixed in |
|---------|------|----------|
| multer 2.4.0 | apps/api | 2.5.0 |
| body-parser 1.20.5 | apps/api (express) | 1.20.9 |
| ws 8.21.0 | apps/api (openai) | 8.23.4 |
| zod 3.x, 4.4.3 | apps/api (AI SDKs) | 4.6.6 (audit range) |
| axios 1.16.1 / 1.20.0 | apps/web, apps/admin | 1.22.0 |
| react-router 6.30.3 | apps/web | 6.30.6 for the open redirects; 7.x for the rest |
| dompurify 3.2.7 | apps/web (monaco-editor) | 3.4.18, via override |

**Fix:** upgrade or add pnpm overrides, then make CI fail on high findings.

### 15. Payments sandbox gaps (documented in `docs/security/SANDBOX_ISOLATION_RISKS.md`)

In `sandboxRunner.ts` `runPaymentsProjectSandbox`, learner code has superuser database credentials (so `COPY ... FROM PROGRAM` runs in the Postgres container and results can be edited directly), the Postgres container has no capability drop or PID limit, and there is no global concurrency cap. Containers share the host kernel.
**Fix:** non-superuser role, harden the database container, cap concurrency, use gVisor or a separate runner host.

## P3

| Item | Where | Status | Fix |
|------|-------|--------|-----|
| Folio gate fails open on error | `apps/api/src/modules/learning/routes/spellbook.ts:31` | Confirmed | Return 503 |
| Premium Folio cards readable with the anon key | `20261230000100_...sql:84` (public read policy) | Confirmed | Remove the policy; serve through the API |
| Break-round check returns correct answers on a wrong attempt | `build-haven/service.ts:1791` | Confirmed | Return only pass or fail until correct |
| Idempotency keys are global, not per user; a stored response replays to anyone with the same key and body | `apps/api/src/middleware/idempotency.ts:64` | Theoretical | Scope by user |
| Handlers return `err.message` with 500 | `learning/routes/chapters.ts`, `execute.controller.ts`, admin routes | Confirmed | Generic message, log detail |
| Learner JavaScript preview runs via `new Function` in the app origin | `apps/web/src/pages/LearnChapterPage.tsx`, near line 892 | Confirmed (mainly self-XSS) | Use the sandboxed iframe |
| No Content-Security-Policy in the three front ends (no meta tag or hosting header file in the repo) | `apps/{web,admin,campus}` | Theoretical (host may set one) | Add CSP at the host |
| OTP send limits are per phone and IP only, so SMS spend can be pumped across numbers | `auth-phone.controller.ts` | Theoretical | Global daily cap and CAPTCHA |

## Checked with no finding

- CORS allow-lists in production for both APIs (exact origins and `https` college subdomains).
- Razorpay signature checks use constant-time comparison and fail closed without a webhook secret; v2 verify checks order ownership.
- Apprenticeship and Build Haven GitHub webhooks and the WhatsApp webhook verify HMAC before acting.
- Campus API: local JWT verification with audience and issuer, session revocation, `asUser`/`asSystem` pattern in the sampled files, permission checks on the evaluation and results routes, hashed scoped API keys, private file storage with magic-byte checks, webhook SSRF guard with IP pinning.
- Google Sheets import host allow-list; CSV formula neutralisation; admin secret masking.
- Markdown rendering does not enable raw HTML; runnable previews use `sandbox="allow-scripts"` iframes.
- `users`, `payments`, `subscriptions` and related tables have learner writes revoked (`20261105000001`).
- Front ends reference only public keys (Supabase anon key, Razorpay key id).

## Not covered

- No runtime testing, SQL suites or live RLS and grant inspection.
- Campus API was sampled, not read route by route (about 40,000 lines). In particular, object-level checks inside evaluation, results, security, analytics-v2, placement and notification handlers need a second pass, as does the download rule for `campus.stored_files` (it rests entirely on RLS).
- GitHub OAuth state handling and token encryption, referral and wallet logic, and repository-name ownership for Build Haven were not reviewed in depth.
- Git history was not scanned for secrets.

## Suggested order

1. Disable or isolate the local runner (01) and rotate secrets if it was ever exposed.
2. Fix payment paths (02, 04) and audit existing entitlements and enrolments.
3. Add RLS before applying the new migrations (03).
4. Rotate the committed key (05).
5. Isolate the verifier browser (06), then the P2 items.
