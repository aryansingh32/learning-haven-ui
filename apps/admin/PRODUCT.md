# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Forge internal platform staff and operators:** Administrators, super admins, content authors, and finance/operations staff managing the Learning Haven / Forge ecosystem across both B2C learners and B2B partner colleges.
- Specific role granularity is configured through the app's Permissions module; external college staff do **not** use this app (they work inside Forge Campus, `apps/campus`).

## Product Purpose

**Forge Admin** is the internal control plane for the entire Learning Haven / Forge platform (learner product, institutional SaaS colleges, content catalog, commerce, and live platform operations).

It succeeds when internal operators can safely author and curate employability-focused content, onboard and govern partner colleges, resolve user/security/commerce issues, and control platform health and feature rollouts from one audited workspace — without touching the database directly.

## Positioning

Unlike single-purpose CMS dashboards or course-admin back offices, Forge Admin governs a **shared B2B + B2C employability infrastructure**: the same content, problem bank, test series, project challenges, apprenticeship programs, and assessment/device security systems that power both individual learners (Forge / Forge Academy) and isolated college tenants (Forge Campus).

## Operating Context

- Internal browser-based operations console (`apps/admin`, React 19 + Vite 7 + Tailwind 4), authenticated via JWT against the Forge API (`apps/api`) with role-based permissions and audit logging.
- Core operational workflows:
  - **Content & curriculum:** courses, chapters, categories, visual roadmaps, landing page CMS, content imports, DSA problems/patterns/tasks, Build Haven projects, test series & question banks.
  - **Institutional SaaS (`Colleges`):** create colleges, manage seat limits, suspend/archive/reactivate tenants, and grant course licences (suspension is enforced across both APIs).
  - **Careers & experiential programs:** apprenticeship programs, projects, submissions, enrolled students, coupons, notifications, build-challenge users.
  - **Users, trust & security:** user directory and detail (real account/device signals, no mock metrics), device tracking, security review, role/permission matrices, communications, referrals, feedback, certificate templates/revocation.
  - **Commerce:** revenue, plans, bundles, coupons, referral withdrawals.
  - **Control Centre & Operations:** maintenance mode, pause sign-ups, module kill switches (covering Forge + Campus APIs), feature-flag rollouts (% of learners + chosen colleges), announcements, BullMQ queue management, email status/test send, AI provider keys/system prompt config (keys masked, never sent to browser), experiments, network monitoring, system health, gamification settings, audit logs.
- Operators review and curate drafted content (e.g., `content/drafts/`) before publishing to live learners and colleges.

## Capabilities and Constraints

### Constraints & Operational Truth
- **Single-platform control, strict tenant boundaries:** Admin manages college lifecycle and licences here; day-to-day college academic workflows stay inside `apps/campus`. Data isolation uses a shared Supabase Postgres DB with strict RLS per college.
- **No fabricated metrics:** Admin user detail previously displayed random placeholder numbers and was replaced with real signals (see `docs/campus/AUDIT_2026-10-14.md`); all operational metrics, risk scores, and financial data must reflect real backend state.
- **Security boundaries:** Secrets and AI provider keys are masked and never returned to the browser. Audit records (`AuditLogs`) track admin changes. Note remaining audit risks: AI keys in `system_settings` should migrate to a secret store (e.g., Supabase Vault), and Google sign-up currently bypasses "pause sign-ups".
- **Commercial content rights:** Before publishing or monetizing third-party tutorials or transcripts, staff must verify commercial rights.
- **Privacy (India DPDP Act 2023):** Admin exposes user device fingerprints and IP histories; access, retention policies, and institutional DPAs must align with DPDP obligations.
- **Known gaps / pending items:**
  - `apps/admin/src/pages/Login.tsx` still displays **"Learning Haven"** and `apps/admin/index.html` uses `<title>admin</title>`; align naming with **Forge Admin** / **Learning Haven** decision once finalized.
  - Institutional B2B commercial flows (order forms, per-student institutional pricing, institutional GST invoices) are not yet built.
  - Content volume on live is thin (8 problems, 0 test series, 6 courses as of 2026-10-14); bulk review/publishing of `content/drafts/` is an immediate operational priority.
  - `apps/admin/admin.md` notes an older build/lint issue (TS6133 unused declarations); verify build status before releases.
  - `packages/ui` exists (`packages/ui/PRODUCT.md`) but is not yet consumed by this app.

## Brand Commitments

- Umbrella brand is **Learning Haven / Forge**. Within platform docs (`CLAUDE.md`, `docs/CONTEXT.md`, `apps/campus`), this app is referred to as the **Forge admin panel**.
- Exact public-facing vs internal naming between **"Learning Haven"** (currently shown on login) and **"Forge Admin"** remains a minor open cleanup item; keep it consistent once decided.

## Evidence on Hand

- Live operational state per [docs/campus/AUDIT_2026-10-14.md](file:///home/unknown/Desktop/projects/learning-haven-ui/docs/campus/AUDIT_2026-10-14.md) (2026-10-14): **12 users, 0 colleges, 0 captured payments**; live catalog has **8 practice problems, 0 test series, 0 test-series questions, and 6 courses (183 quiz questions)**.
- Draft content awaiting review sits in `content/drafts/` (82 problems, 414 aptitude MCQs + 8 mocks, 2 courses per [docs/CONTEXT.md](file:///home/unknown/Desktop/projects/learning-haven-ui/docs/CONTEXT.md)).
- Do not invent SLA guarantees, customer logos, revenue figures, or operational benchmarks.

## Product Principles

1. **Real state only:** Every dashboard, user record, queue count, and risk indicator must come from live backend data — never fabricated or placeholder telemetry.
2. **Safe operational control:** High-blast-radius actions (suspending colleges, kill switches, maintenance mode, bulk user bans, role changes, publishing content) must be explicit, permission-gated, reversible where possible, and audit-logged.
3. **One control plane, clear separation:** Forge staff run platform governance, content curation, commerce, and college lifecycle here; colleges run their own academic and placement operations inside Forge Campus.
4. **Secrets stay server-side:** API keys, tokens, and sensitive credentials are never exposed in full to browser clients.
5. **Content quality gate:** Nothing enters the live catalog for learners or colleges without operator review (accuracy, rubrics/tests, and commercial rights).
6. **Integrate before rebuilding:** Prioritize unifying and hardening existing modules (courses, practice, Build Haven, test series, apprenticeships, campus assessments, commerce/entitlements) toward the shared employability goal before creating duplicate subsystems.

## Accessibility & Inclusion

- A platform-wide accessibility audit (W7 axe audit in `docs/CONTEXT.md`) is pending; no formal WCAG certification claim is established yet.
- Internal tool operates primarily on desktop browsers with responsive mobile drawer navigation already wired.
