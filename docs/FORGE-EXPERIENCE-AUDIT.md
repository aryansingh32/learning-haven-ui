# Forge project audit

This audit covers Forge Web, Forge Campus, Forge Admin, the two APIs, and the shared UI, assessment, judge, configuration, type and contract packages where they affect user journeys. It combines route and source review, public-route Chromium checks, and local tests. It assesses the checkout in this workspace on December 18, 2026.

## Implementation integrity verdict

**Fail for release readiness.** The route structures and domain vocabulary support distinct learner, college staff, and Forge operator tasks. The critical gap is state accuracy across those apps. The exam client can discard failed answer writes before it closes a section or submits a test. Checkout can display a free action for an unavailable interval, and several operational screens collapse a failed request into an empty or misleading result.

## Audit health score

| Dimension | Score | Basis |
|---|---:|---|
| Accessibility | 2/4 | Labeled forms, focus styling and dialog primitives exist. Rendered contrast misses, heading gaps and custom selection patterns affect high-use routes. |
| Performance | 2/4 | All three apps split routes. Web's entry JavaScript is 147.55 kB gzip and Live Board polls in the background. Device and load timings remain unmeasured. |
| Theming | 2/4 | App tokens exist. Fixed accent colors bypass tokens in several areas, and college branding can break foreground contrast. |
| Responsive design | 2/4 | Sign-in layouts and breakpoint-aware shells exist. Dense operational tables and the exam's full-screen and save-state paths need authenticated keyboard, zoom and touch coverage. |
| Implementation integrity | 2/4 | Product-specific workflows and server-side controls exist alongside recurring failure-state ambiguity and one blocking assessment defect. |
| **Total** | **10/20** | **Acceptable under the Impeccable rubric. Significant work needed.** |

The score reflects the inspected sample. Full WCAG conformance and production uptime remain unverified. The baseline contains **1 P0, 8 P1, 8 P2, and 1 P3**. Two findings received a scoped UI fix, and the exam received a copy mitigation. The P0 remains open.

## Journey coverage

| Surface | Workflows traced | Evidence |
|---|---|---|
| Forge Web | Landing, sign-in and onboarding, dashboard and course catalog, chapter completion, practice and judging, course and subscription checkout, projects and apprenticeships, career and portfolio, My College access, exams and results | Route inventory, targeted source tracing, Chromium landing, sign-in and pricing checks |
| Forge Campus | Staff sign-in and college membership, people and batches, test authoring and schedules, live invigilation, marking and analysis, results, course and content assignment, community, placements and settings | Route inventory, targeted source tracing and public staff sign-in render |
| Forge Admin | Staff sign-in, users and roles, content and tests, college and entitlement management, commerce, communications and operational controls | Route inventory, targeted source tracing and public admin sign-in render |
| Forge API | Auth, commerce, entitlements, learning, practice, gateways, maintenance and health | Route registration, error handling, health, payment and judge integration review, local suite attempt |
| Campus API | College lookup, workspace access, student assignment and attempts, grading, invigilation, placements and reporting | Route and service review, local integration and database suite attempts |
| Shared packages | React UI adoption, assessment and judge boundaries, config/types/contracts across clients | Package inventory, assessment and judge suite attempts |

## P0

**01 · End-of-test writes can disappear.** The exam stores pending answers in component memory. The final drain catches individual save errors and clears the whole map, then both manual submission and section advancement can continue. The backend scores answers recorded in the database. A learner can reach the result having seen an answered count that includes unacknowledged input. Keep failed writes queued, serialize the drain with in-flight autosave, and require a server acknowledgement before voluntary submission or section advancement. For a server-enforced deadline, record and display that only acknowledged answers were included. Test network failure on the last edit, a slow in-flight write, retry, reload, timed sections, and final scoring. The copy changes in this audit explain the risk to the learner. **Command:** `$impeccable harden`. [Exam save and submission](../apps/web/src/pages/campus/CampusExamPage.tsx#L485) · [Campus finalization](../apps/campus-api/src/services/attempts.ts#L247).

## P1

**02 · A Campus outage can look like missing staff access.** The provider previously exposed the absence of data while dropping the lookup error. The home page then rendered the staff-roster fallback. Campus now shows “We couldn’t check your Campus access” with a retry action when it has no usable lookup data. Access instructions still apply after a successful response with no membership. **Command:** `$impeccable clarify`. [Lookup state](../apps/campus/src/context/CampusContext.tsx#L30) · [Campus routing](../apps/campus/src/App.tsx#L87).

**03 · Checkout can advertise a free purchase for an unavailable billing period.** Checkout exposes both billing periods for plans with a price in either period. An absent price falls back to zero for the CTA while the card can show the other period's price. Disable unavailable periods and drive the card, summary and action from the same purchasable option. Reserve “Get it free” for an explicit, valid zero-total order. Cover monthly-only, annual-only and fully discounted purchases. **Command:** `$impeccable harden`. [Price and action](../apps/web/src/features/checkout/CheckoutProvider.tsx#L98) · [Period selector](../apps/web/src/features/checkout/CheckoutProvider.tsx#L217) · [Server pricing](../apps/api/src/modules/billing/services/payments.v2.service.ts#L48).

**04 · Payment verification needs a persistent pending state.** The gateway success callback can fail to confirm with the Forge API. It raises a message promising confirmation within a minute and the main purchase action becomes available again. Server-side capture reconciliation exists. Surface the order as “Awaiting payment confirmation,” provide a way to check its status, and suppress another purchase of that order until the outcome is known. Test a delayed webhook, a failed verification response and a page reload. **Command:** `$impeccable harden`. [Gateway callback](../apps/web/src/features/checkout/razorpay.ts#L50) · [Checkout recovery](../apps/web/src/features/checkout/CheckoutProvider.tsx#L151) · [Webhook reconciliation](../apps/api/src/modules/billing/services/payments.v2.service.ts#L428).

**05 · A refresh failure removes the Campus invigilator's board.** The poll runs every five seconds, and the error branch replaces the table even when the previous response remains cached. During an exam, staff lose names, status and navigation context. Keep the last successful view with “Last updated at …,” give staff a retry control, and distinguish stale display from actions that require fresh state. **Command:** `$impeccable harden`. [Live board](../apps/campus/src/pages/LiveBoard.tsx#L58).

**06 · Public onboarding and purchase text has measurable contrast misses.** The mobile Chromium detector reported about 2.3:1 for a Web landing CTA, 3.6:1 for the sign-in button, approximately 3.3:1 for pricing text, and 3.5:1 for the Admin email placeholder. Account for gradients and all enabled, hover and focus states when choosing semantic colors. The WCAG thresholds are 4.5:1 for regular text and 3:1 for qualifying large text. **Command:** `$impeccable colorize`. [Landing](../apps/web/src/pages/LandingPage.tsx) · [Web authentication](../apps/web/src/pages/auth/SignIn.tsx) · [Pricing](../apps/web/src/pages/Pricing.tsx) · [Admin authentication](../apps/admin/src/pages/Login.tsx#L77) · [WCAG 2.2 SC 1.4.3](https://www.w3.org/TR/WCAG22/#contrast-minimum).

**07 · College branding can make controls unreadable or focus hard to see.** The settings API accepts any six-digit hex color. Campus uses that value for the primary and focus tokens, with white text on primary controls. The settings preview also fixes the foreground to white. Choose foreground and focus-ring colors from measured contrast or provide a passing UI fallback while retaining the entered brand color for decoration. Test a nearly white color and a low-contrast accent. **Command:** `$impeccable colorize`. [Brand input](../apps/campus/src/pages/Settings.tsx#L61) · [Campus tokens](../apps/campus/src/index.css#L17) · [Settings validation](../apps/campus-api/src/routes/org.ts#L44) · [WCAG 2.2 SC 1.4.3 and 1.4.11](https://www.w3.org/TR/WCAG22/#non-text-contrast).

**08 · Campus can report healthy while its database is unreachable.** Campus `GET /health` returns an unconditional success, while Forge's API health endpoint checks PostgreSQL. Keep process liveness inexpensive and add a separate readiness signal that can fail when required dependencies cannot serve users. Verify the deployment probe wiring in the target environment. **Command:** `$impeccable harden`. [Campus health](../apps/campus-api/src/app.ts#L32) · [Forge health](../apps/api/src/app.ts#L134).

**09 · Forge Web offers a password reset link with no registered route.** “Forgot password?” links to `/forgot-password`, which falls outside the authentication routes and into the protected fallback. A signed-out learner can return to sign-in without a recovery path. Wire the visible action to the account recovery flow and test successful, expired and already-used reset links. **Command:** `$impeccable harden`. [Sign-in link](../apps/web/src/pages/auth/SignIn.tsx#L92) · [Auth routes](../apps/web/src/App.tsx#L122) · [Protected fallback](../apps/web/src/components/ProtectedRoute.tsx#L18).

## P2

**10 · Admin Users hides the reason an empty table appears.** An initial request error previously fell through to an empty body. Admin now shows an announced error with Retry, “No users match your search or filters” for filtered results, and “No users yet” for a successful unfiltered zero result. The same distinction warrants review on Permissions, where both failed lists can default to empty arrays. **Command:** `$impeccable clarify`. [Users query](../apps/admin/src/pages/Users.tsx#L46) · [Users table](../apps/admin/src/pages/Users.tsx#L185) · [Permissions queries](../apps/admin/src/pages/Permissions.tsx#L17).

**11 · Practice search can announce zero results during failure.** The count defaults to zero independently of the query error, and the failure message has no retry control. Announce “Couldn’t search problems” once, offer “Retry search,” and show a result count only for a completed search. **Command:** `$impeccable clarify`. [Problem finder](../apps/web/src/features/practice/ProblemFinder.tsx#L18).

**12 · Custom selection controls advertise keyboard patterns they do not implement.** Live Board declares tabs for filters with simple click handlers and no associated tab panel. Checkout declares a radio group around custom option buttons. Use a labeled group of pressed filter buttons in Campus and native radios or the existing radio-group primitive in checkout. Verify focus order and arrow-key behavior where the chosen pattern calls for it. **Command:** `$impeccable harden`. [Campus filters](../apps/campus/src/pages/LiveBoard.tsx#L98) · [Checkout choices](../apps/web/src/features/checkout/CheckoutProvider.tsx#L208) · [WCAG 2.2 SC 4.1.2](https://www.w3.org/TR/WCAG22/#name-role-value).

**13 · Live-board refresh cost scales with viewers even in background tabs.** Each open board polls every five seconds in the background and updates its clock every second. Profile a representative large roster, then use visible-tab polling or a slower background cadence where staff workflows permit it. Keep the freshness timestamp visible. **Command:** `$impeccable optimize`. [Polling and clock](../apps/campus/src/pages/LiveBoard.tsx#L58).

**14 · The two APIs give clients different error recovery inputs.** Forge has an error code and message envelope with server-side tracing. Campus commonly returns a message string and optional field details. A shared client-facing contract for reason, field errors, retryability and a request reference would support reliable copy across Web, Campus and Admin. Add fields compatibly and migrate one workflow at a time. **Command:** `$impeccable harden`. [Forge errors and tracing](../apps/api/src/app.ts#L164) · [Campus errors](../apps/campus-api/src/errors.ts#L20) · [Campus client](../apps/campus/src/api/client.ts#L56).

**15 · Campus desktop density needs task-level checks on narrow screens.** The shell adapts, while Live Board requires a six-column horizontally scrolling table containing row actions. At narrow widths keep the student, status and urgent actions in view, with the remaining details available on demand. Check 390 px, 200% zoom and a real touch device. The source establishes the layout trade-off. Authenticated reflow and touch behavior remain unmeasured. **Command:** `$impeccable adapt`. [Campus shell](../apps/campus/src/components/Layout.tsx#L89) · [Live table](../apps/campus/src/pages/LiveBoard.tsx#L108) · [WCAG 2.2 SC 1.4.10](https://www.w3.org/TR/WCAG22/#reflow).

**16 · Public heading hierarchy and operator identity drift.** Chromium reported a skipped level on Web sign-in and pricing. Admin sign-in uses “Learning Haven,” while the other entry surfaces use “Forge” and “Forge Campus.” Promote “Sign in” to the main task heading and put the single-course pricing section at the next logical heading level. Confirm the Admin display name before changing it. **Command:** `$impeccable clarify`. [Web auth layout](../apps/web/src/components/layouts/AuthLayout.tsx) · [Pricing](../apps/web/src/pages/Pricing.tsx) · [Admin login](../apps/admin/src/pages/Login.tsx#L58).

**17 · Campus-to-Web handoffs can drop the learner’s destination.** The Campus “Go to my tests” action points at the configured student app root. Web's route guard preserves the requested location in router state, but password sign-in always goes to the dashboard. Link to My College directly and resume a validated internal path after sign-in and onboarding. Test a session-expired exam or result link and a learner with no Campus membership. **Command:** `$impeccable onboard`. [Campus handoff](../apps/campus/src/App.tsx#L62) · [Route guard](../apps/web/src/components/ProtectedRoute.tsx#L17) · [Web sign-in](../apps/web/src/pages/auth/SignIn.tsx#L22).

## P3

**18 · Shared UI has ownership intent and no adoption.** `@repo/ui` contains a manifest with no source entry. Web, Campus and Admin each maintain controls such as buttons, inputs and dialogs. Start with a primitive that has the same behavior across apps, own its keyboard and state contract in one place, and accept app tokens through CSS. The detector's font and gradient hits show where to inspect drift. A font name or violet gradient alone does not establish a defect. **Command:** `$impeccable document`. [Shared UI manifest](../packages/ui/package.json) · [Web buttons](../apps/web/src/components/ui/button.tsx) · [Campus buttons](../apps/campus/src/components/ui/button.tsx) · [Admin buttons](../apps/admin/src/components/ui/button.tsx).

## Clarify pass and remaining copy

| State | Wording | Status |
|---|---|---|
| Campus membership lookup fails | “We couldn’t check your Campus access.” / “Try again to load your college workspace.” / “Try again” | Applied |
| Admin Users load fails | “We couldn’t load users.” / “Try again” | Applied |
| Admin Users filtered zero result | “No users match your search or filters.” | Applied |
| Exam answer save fails | “Some answers haven’t saved. Keep this tab open while we retry.” | Applied on mobile, with a submission warning |
| Campus API is unreachable | “Couldn’t reach Forge Campus. Check your connection and try again.” | Applied, including callers outside exams |
| Confirmed billing callback, access still pending | “We’re still confirming your payment. Check payment status before paying again.” | Pair with a real status action |
| Invigilation data is stale | “Updates paused. Last updated at {time}.” / “Retry now” | Pair with stale data and a refresh action |
| Practice search failed | “Couldn’t search problems.” / “Retry search” | Pair with query retry |

Use **test** for the question set, **assignment** for the scheduled test assigned to a group, **attempt** for a student's individual sitting, **submitted** for a closed attempt, and **results released** when the learner can view the outcome. Distinguish **answer entered**, **saved to Forge**, and **included in submission**. Reserve **payment confirmed** and **access active** for their respective completed states.

## Patterns and strengths

- Most urgent issues occur where a request changes user expectations. Extend shared state and error behavior before standardizing colors or component shape. Prioritize exams, payments, membership, and live staff operations.
- All three apps lazy-load routes. Learner-facing Campus screens already have examples of explicit errors and retries. Campus provides reusable loading, empty and alert primitives. Campus uses server time for assessments, and finalization guards concurrent closure. Forge has request tracing and a gateway webhook path for payment reconciliation.
- The Impeccable source scan returned 29 pattern hits across Web, Campus and Admin. Chromium produced concrete contrast and hierarchy findings on public pages. The source scan is a prioritization aid. Its typography and palette heuristics are not accessibility failures by themselves.

## Verification and limits

| Check | Result |
|---|---|
| Chromium at 390 × 844 and 1440 × 900 | Inspected Web landing, sign-in and pricing, Campus sign-in, and Admin sign-in. Settled screenshots showed no page-level horizontal overflow at those widths. Pricing showed the page shell with a local unavailable catalog. Detector contrast readings were sampled at 390 px. |
| Chromium recovery at 390 × 844 | With synthetic 503 responses, verified that Campus and Admin Users displayed error copy and a Retry button. On recovery, Campus showed the confirmed no-membership state and Admin showed the confirmed empty list. |
| Forge Web tests | 63 passed across 11 files. |
| Forge Web production build | Passed. The JavaScript referenced by the built HTML was 446.48 kB uncompressed and 147.55 kB gzip. The lazy Campus exam chunk was 16.10 kB gzip. These are build sizes. |
| Forge API tests | 279 passed and 7 skipped across 33 suites. A rerun with disposable localhost Redis completed without the teardown errors from the first loopback run. |
| Campus API integration | 109 passed and one failed on disposable PostgreSQL 17. In “ties an attempt to the device it started on,” the attempt carried the expected device, but the immediate read of the separate device activity row returned no row. The write runs asynchronously. Its persistence timing warrants investigation. |
| Assessment core and shared judge | 104 assessment tests and 27 judge tests passed. The judge passed with unrestricted fixture subprocesses after the sandbox produced runtime errors. |
| Database migration and SQL verification | The SQL suites and migration replay passed on disposable PostgreSQL 17. |
| TypeScript | Campus, Admin and both API checks passed. Web's standalone app type check reported widespread JSX type incompatibilities, including router and icon types across the route tree. |

Browser checks used loopback services and synthetic data. Production integrations, full authenticated workflows, physical touch, screen readers, 200% zoom, and performance under representative rosters and exam load remain unverified.

## Recommended actions

1. **P0 — `$impeccable harden` Campus exams.** Close the answer-save and submission gap and add a regression scenario that verifies stored answers and score.
2. **P1 — `$impeccable harden` account recovery, checkout, invigilation and readiness.** Restore the password reset journey, treat a payment as pending when appropriate, preserve the operational view through outages, and probe dependencies.
3. **P1 — `$impeccable colorize` the public entry points and Campus branding.** Verify contrast on visible copy, form controls and keyboard focus in the supported themes.
4. **P2 — `$impeccable clarify` practice and operational statuses.** Pair copy with actual retry and refresh actions, use consistent assessment vocabulary, and verify assistive technology announcements.
5. **P2 — `$impeccable adapt` the operational tables.** Exercise dense tables, dialogs and exam controls with touch, keyboard and zoom.
6. **Final pass — `$impeccable polish`.** Re-run the audit against an authenticated, seeded local stack with representative learner, college staff and Forge staff roles.
