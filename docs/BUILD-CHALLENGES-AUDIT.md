# Build Challenges (Build Haven) — Code, Security, UX & AI-Era Strategy Audit

**Date:** 2026-12-23
**Scope:** `apps/web` (catalog, overview, workspace, vibe submit), `apps/admin` (challenge builder, vibe config, enrolled users), `apps/api` (`build-haven`, `execution/verification.service`, `build-verification.worker`, `github.controller`, `entitlements`, `readiness`, `gamification`, `profile`), Supabase migrations/RLS, and `apps/campus` / `apps/campus-api` (integration check).
**Method:** Source-code audit, RLS/migration review, unit-test check (`VibeSubmitPanel.test.tsx`: 7/7 passing), cross-module dependency trace, and alignment review against `apps/web/PRODUCT.md`, `apps/web/DESIGN.md`, `apps/admin/PRODUCT.md`, `apps/admin/DESIGN.md`, and `apps/campus/PRODUCT.md`.
**Changes made in this pass:** Documentation only — no application source code modified.

---

## 1. Executive Summary

Build Haven already has a surprisingly solid foundation for a **CodeCrafters-style dual-mode project platform**:
- **Traditional mode:** GitHub OAuth provisioning, HMAC-verified push webhooks, BullMQ verification worker, Docker-isolated test runner, live streamed stdout/stderr logs, randomized template variables, short stage IDs, regression test loop, proactive next-stage detection, two-step pass/refactor modal, leaderboard, and SVG progress badge.
- **Vibe-coded mode:** Mode picker (`traditional` / `vibe`), Product Contract journeys, real headless Chromium (`playwright-core`) verification against live URLs with per-gate results and failure screenshots, and shared realtime broadcast events.
- **Ecosystem hooks:** Already wired into `readiness.service.ts` (Placement Readiness score), `profile.service.ts` (public portfolio `/u/:handle`), `gamification.service.ts` (daily quests), and `entitlements.service.ts` (`challenge_limit`).

**Verdict:** Do **not** rebuild Build Haven. Harden and integrate it first. Before scaling to paid learners or pilot colleges, it has **5 critical security/cheating vulnerabilities**, **7 high-severity correctness/data bugs**, **6 scalability/dead-feature gaps**, **zero Forge Campus (B2B) integration**, and **no AI-era verification of understanding** (an AI tool can build a passing app without the learner understanding, testing, securing, or being able to defend it).

---

## 2. Current Footprint Map

| Layer | Files | Role |
|---|---|---|
| **DB / RLS** | `apps/api/supabase/migrations/20260520000001_build_haven_complete.sql`, `20260523110001_build_stages_rls_admin.sql`, `20260820000001_dual_mode_challenges.sql` (+ `short_id`/`randomization`, `concepts`, `monitoring`, `stage_columns`) | Schema for `build_stages`, `build_enrollments`, `build_stage_results`, `build_challenge_languages`, extensions on `apprenticeship_programs` |
| **API** | `apps/api/src/modules/build-haven/{routes,controller,service,types,validation}.ts`, `vibeVerifier.ts` | Catalog, workspace, start/provisioning, vibe submission, admin CRUD/analytics/manual pass, SVG badge |
| **Worker / Events** | `apps/api/src/modules/github/github.controller.ts`, `apps/api/src/modules/execution/services/verification.service.ts`, `apps/api/src/workers/build-verification.worker.ts` | Webhook HMAC check → `EventBus` → BullMQ → Docker runner + regression + next-stage check |
| **Cross-module** | `entitlements/entitlements.service.ts`, `auth/services/readiness.service.ts`, `auth/services/profile.service.ts`, `auth/services/gamification.service.ts` | Plan limits, readiness input, public portfolio list, daily quest auto-complete |
| **Web UI** | `apps/web/src/pages/{ProjectsPage,BuildChallengePage,BuildWorkspacePage}.tsx`, `apps/web/src/features/build-haven/{api/build-haven.service.ts,components/*}` | Catalog, overview, mode picker, 3-column workspace, Docker test bar, Vibe submit panel, modals |
| **Admin UI** | `apps/admin/src/pages/apprenticeship/BuildChallengesPage.tsx`, `apps/admin/src/pages/build-haven/BuildChallengeUsersPage.tsx`, `apps/admin/src/components/build-haven/MarkdownPreview.tsx` | Challenge/stage/language/vibe config CRUD, analytics, enrolled users & manual pass |
| **Campus B2B** | **None (0 references in `apps/campus` or `apps/campus-api`)** | Gap: colleges cannot assign, track, rubric-grade, or report on Build Haven projects |
| **Tests observed** | `apps/web/src/features/build-haven/components/VibeSubmitPanel.test.tsx` (7/7 passing); `apps/api/src/__tests__/{buildHavenVibe,verificationService,vibeVerifier}.test.ts` (not re-run in this pass) | `BuildChallengePage` / `BuildWorkspacePage` / RLS isolation tests missing |

---

## 3. Verified Findings Register

### A. Critical — Security, Cheating & Isolation

| ID | Issue | Evidence | Impact | Fix Direction |
|---|---|---|---|---|
| **BH-S1** | **Public leak of hidden grading specs, solutions, tests & hints** | `service.ts:109-128` (`select('*')` on `build_stages` in public unauthenticated `getChallengeBySlug` & `getWorkspace`) AND `20260520000001_build_haven_complete.sql:232-235` (`build stages public read` RLS allows `SELECT *` on active stages directly via Supabase REST). | Any learner can read `public: false` vibe journeys, `admin_only: true` steps, `test_command`, `success_criteria`, `randomization_config`, unrevealed `hints`, and `code_example` (full solution) in DevTools or via REST. | Restrict RLS on `build_stages` to admin/service_role (or expose a safe public view/projection). Return only public learner fields from API; filter `public !== false` journeys and strip `admin_only` steps server-side; gate `code_example` and `hints` through explicit authenticated reveal endpoints (and log reveals for readiness integrity). |
| **BH-S2** | **SSRF bypass & synchronous Chromium DoS in Vibe verifier** | `vibeVerifier.ts:36-74` (literal host/IPv4 regex only — no DNS resolution, misses IPv6-mapped IPv4 `::ffff:127.0.0.1`, decimal/hex IPs, and **HTTP 3xx redirects** followed by `page.goto`); `vibeVerifier.ts:233` (`--no-sandbox`); `service.ts:1079` runs Playwright **synchronously inside the Express HTTP handler** (up to 60s, no queue or concurrency cap). | Attackers can probe internal/cloud metadata services via DNS rebinding or redirects, or exhaust API RAM by firing concurrent `vibe-submit` requests spawning parallel Chromium instances. | Move vibe verification onto a dedicated BullMQ queue with bounded concurrency (`2–4`) and live realtime progress (reusing the existing `build:<id>` channel). Enforce DNS resolution + private-IP check in a Chromium request interceptor / proxy on **every request and redirect** (block `localhost`, RFC1918, `169.254.0.0/16`, IPv6 loopback/ULA/mapped v4). Run Chromium in an isolated container/user with seccomp instead of raw `--no-sandbox` on the API host. |
| **BH-S3** | **GitHub token exposed in `git` argv & failure logs** | `service.ts:535` (`https://${authPrefix}github.com/...` passed in process args); `service.ts:1534` (`logger.warn('Process failed', { command, args, code, stderr })`). | On any clone failure, `GITHUB_BOT_TOKEN` or the learner's OAuth token can be written to logs and visible in `/proc/*/cmdline`. | Use `GIT_ASKPASS` or `http.extraHeader` via environment / ephemeral credential helper (never URL argv), and redact URL credentials before logging `args` or `stderr`. |
| **BH-S4** | **Stored/Reflected SVG XSS on progress badge endpoint** | `service.ts:1388-1404` interpolates `program.title` and `username` raw into XML returned with `Content-Type: image/svg+xml` (`controller.ts:362`). | Script injection via malicious username or challenge title executes in visitors' browsers when viewing `/api/v1/build/progress/:username/:slug/badge.svg`. | XML-escape every interpolated string, validate `username` strictly, and add `Content-Security-Policy: default-src 'none'; sandbox` + `X-Content-Type-Options: nosniff` headers. |
| **BH-S5** | **Docker runner hardening & output-cap gaps** | `service.ts:1410-1434` sets `--network none --memory 512m --cpus 0.5 -v workdir:/workspace:ro`, but omits `--pids-limit`, `--cap-drop=ALL`, `--security-opt=no-new-privileges`, `--read-only` (+ `--tmpfs /tmp`), non-root `--user`, and stdout/stderr byte cap. Line 1445 uses `execSync(\`docker kill ${params.containerName}...\`)`. Line 540 interpolates randomized values directly into `sh -lc` command strings. | Fork bombs, unbounded stdout OOMing the Node worker, root container escape surface, or shell-metacharacter injection if randomization values contain quotes/operators. | Add full container isolation flags, cap buffered stdout/stderr (e.g., 1 MB), use `execFileSync('docker', ['kill', containerName])`, and pass randomized values via environment variables (`-e VAR=val`) rather than raw string substitution. Validate `docker_test_image` against an admin allowlist. |

### B. High — Correctness, Data Integrity & Entitlements

| ID | Issue | Evidence | Impact | Fix Direction |
|---|---|---|---|---|
| **BH-C1** | **Enrollment advances before regression tests pass** | `build-verification.worker.ts:169-240`: `completeStage` calls `advanceEnrollmentOnStagePass` **before** `runRegressionTests` runs. If Stage 1..N-1 regresses, the worker logs failure on the *old* stage but never rolls back `current_stage` / `completed_stages` / `status = 'completed'`. | Learners can advance (or finish a challenge) with broken earlier stages. | Separate *stage run recording* from *advancement*: record current stage run first, run regression suite, and advance enrollment inside one atomic transaction only when current + all prior stages pass. |
| **BH-C2** | **`pending_review` vibe repo submissions saved as `failed`** | `service.ts:1143`: `const dbStatus = result.verdict === 'passed' ? 'passed' : 'failed'`. | GitHub repo submissions waiting for manual review pollute analytics pass rates and appear as failed in Admin and DB queries. | Add `'pending_review'` (or `'needs_review'`) to `build_stage_results.status` check constraint (additive migration) and surface a dedicated Review Queue in Admin. |
| **BH-C3** | **`celebrateStage` breaks for multi-language enrollments** | `service.ts:806-812`: queries `.eq('user_id', userId).eq('program_id', challenge.id).maybeSingle()` without filtering by `language`. | Throws a PostgREST multi-row error if a learner starts the same challenge in two languages (e.g., Python and Go). | Require and filter by `language` (or `enrollmentId`) and update `celebrated_stages` atomically with `array_append` / `array_agg(DISTINCT ...)`. |
| **BH-C4** | **Entitlement enforcement bugs & stale UI comments** | `routes.ts:19` enforces `requireEntitlement('challenge_limit')`, contradicting stale TODO comments in `ProjectsPage.tsx:36` and `BuildChallengePage.tsx:365`. In `entitlements.service.ts:91-106`, the count omits `deleted_at IS NULL`, blocks resuming/switching language on an already-enrolled challenge once at limit, ignores `is_free = true`, and returns `"Daily limit of X reached..."` for a lifetime distinct-program count. | Free challenges become locked, soft-deleted enrollments consume quota, returning users get blocked, and error copy misleads learners. | Move entitlement check inside `startChallenge` (only when creating a **new** enrollment for a **non-free** program), filter `deleted_at IS NULL`, and return accurate copy (e.g., *"Free tier includes X projects. Upgrade or unlock this challenge."*). Remove stale TODO comments. |
| **BH-C5** | **Daily quest `complete_challenge` auto-completes without passing a stage** | `gamification.service.ts:253-256` checks `build_enrollments.updated_at::date = today`. | Merely starting a project or celebrating triggers the daily quest. | Query `build_stage_results` for `status = 'passed'` on `today` (in IST timezone, consistent with readiness/streak logic). |
| **BH-C6** | **`adminManualPassStage` corrupts attempt count & skips stages** | `service.ts:956-983` hardcodes `attempt_number: 1` and computes `nextStage = Math.max(enrollment.current_stage, stage.stage_number) + 1`. | Duplicate attempt numbers and skipped uncompleted intermediate stages if an admin passes a later stage first. | Compute `attempt_number = count + 1`, set `current_stage` to the lowest incomplete stage number, and mark `completed` only when all active stages are in `completed_stages`. |
| **BH-C7** | **Progress badge queries wrong table/formula** | `service.ts:1357-1380` queries `profiles.username` (rest of module uses `users`) and calculates `current_stage - 1` instead of `completed_stages.length`; also lacks `language` handling. | Broken 404s or inaccurate percentages for multi-stage / vibe / skipped enrollments. | Verify canonical handle source (`learner_portfolios.handle` or `users`), compute progress from `completed_stages.length`, and filter by `program_type = 'build_challenge'` + optional `?language=`. |

### C. Medium — Scalability, Dead Features & Unbuilt Promises

| ID | Issue | Evidence | Impact |
|---|---|---|---|
| **BH-M1** | **O(N) full `git clone` + `docker run` per push** | `build-verification.worker.ts:358-485`: Stage 10 runs 1 current + 9 sequential regression + 1 proactive next-stage check = **11 clones & 11 container launches** per push. | Massive latency (minutes per push) and GitHub rate-limit exhaustion at college exam/cohort scale (300–500 students). Clone **once** per job into a shared read-only workdir and run stage test suites inside a single container lifecycle (or cached runner). Make `runNextStageCheck` opt-in. |
| **BH-M2** | **Base64 screenshots stored inside Postgres JSONB** | `vibeVerifier.ts:141` embeds `data:image/jpeg;base64,...` into `structured_feedback`; `service.ts:415` returns `limit(50)` `select('*')` on workspace load. | Rapid DB bloat and multi-MB workspace API payloads on slow mobile networks. Upload failure screenshots to object storage (Supabase Storage / S3-compatible bucket) with signed URLs and a retention policy (e.g., 30–90 days). |
| **BH-M3** | **Dead admin fields (`product_contract`, `reference_demo_url`)** | Saved in `BuildChallengesPage.tsx:1150-1170` (`vibe_config` tab) and `service.ts:171-172`, **never rendered** in `BuildChallengePage`, `BuildWorkspacePage`, or `VibeSubmitPanel`. | Admins write full Product Contracts and Golden Demo URLs that learners never see. Render both cleanly inside the Vibe overview & workspace Brief tab. |
| **BH-M4** | **Dead schema (`api_checks`, `visual_checks`, `ai_judge`, `zip_upload`, `sandbox_build`)** | Declared in `types.ts:91-110, 229` and shown in Admin placeholder (`BuildChallengesPage.tsx:983-984`), **never implemented** in `vibeVerifier.ts` or API. | Full-stack backend API verification, responsive/console-error checks, and safe repo sandbox builds remain unbuilt. Implement `api_checks` and deterministic `visual_checks` (`no_horizontal_scroll`, `no_console_errors`) before promising AI visual judging. |
| **BH-M5** | **Unbuilt `"Fix with AI"` claim** | `BuildChallengesPage.tsx:1179` states *"Premium: 'Fix with AI' available to paid users only"*. No endpoint or UI exists. | Misleading product spec inside Admin. Either remove the claim until built or ship the Socratic AI Debugger (Section 4.3). |
| **BH-M6** | **Unpaginated analytics, truncated search & unauthenticated GitHub check** | `service.ts:880-905` (`limit(50)` before in-memory `search` filter); `service.ts:1270` loads all enrollments/results into Node RAM; `service.ts:1018` calls unauthenticated GitHub REST API (60 req/hr per server IP). | Admin cannot find learners past row 50, analytics degrades at scale, and repo checks fail under cohort bursts. Push filtering/pagination/aggregation into SQL and use authenticated GitHub App/token with caching. |
| **BH-M7** | **Mode-switch mismatch on existing enrollment** | `service.ts:445-449` returns `existingEnrollment` without switching mode; `submitVibeStage` rejects `build_mode !== 'vibe'`. | Users enrolled in `traditional` cannot smoothly switch to `vibe` (and vice versa). Support explicit per-`(user, program, language, build_mode)` enrollment key or safe mode-switching UI. |

### D. UI, Accessibility & Design-System Drift (per `apps/web/DESIGN.md` & `apps/admin/DESIGN.md`)

| ID | Issue | Evidence | Fix Direction |
|---|---|---|---|
| **BH-U1** | **Broken dynamic Tailwind class in `BuildModePicker`** | `BuildModePicker.tsx:53`: ``selected ? `bg-${accentClass}/10` : 'bg-muted/50'`` where `accentClass` is `"text-primary"` / `"text-violet-500"` → generates invalid `bg-text-primary/10`. | Replace with explicit static lookup map (`bg-primary/10`, etc.). |
| **BH-U2** | **Violations of *The No New Hue Families Rule* & *The Ember Scarcity Rule*** | `violet-500`/`violet-600` across `BuildModePicker`, `BuildChallengePage`, `VibeSubmitPanel`, `BuildChallengeCard`, `BuildChallengesPage`; `#6366f1` in `BuildChallengePage.tsx:183`; `#8b5cf6` in `BuildWorkspacePage.tsx:714` confetti; `gradient-golden` on non-reward CTAs (`Start Building`, `Reveal complete solution`, `Next stage`). | Use `primary` (Signal Blue) for primary/traditional actions and distinct border/icon/badge semantics (not a rogue violet hue family) for AI-assisted/contract modes; reserve `reward` (Molten Ember) strictly for XP/streaks/PRO/completion milestones. |
| **BH-U3** | **Brand, privacy & copy inconsistencies** | `ProjectsPage.tsx:68` still says `"Learning Haven"`; `BuildChallengePage.tsx:183` fetches external avatars from `ui-avatars.com` (leaks visitor IP, breaks offline); `TestimonialsArea` randomizes unverified testimonials (`PRODUCT.md` forbids unverified proof). | Align copy to **Forge**; replace `ui-avatars.com` with local initials avatar component; render testimonials only when verified or hide section when empty. |
| **BH-U4** | **Unenrolled stage-click bypass & responsive/a11y gaps** | `BuildChallengePage.tsx:473` navigates directly to `/workspace?stage=N` even if user hasn't started; `BuildStageSidebar.tsx:60,127` uses `title` without `aria-label` on icon buttons; 3-column workspace (`280px + main + 280px`) needs mobile tab/drawer access to leaderboard and logs; bottom `BuildTestRunner` overlaps content if scroll padding is short (`pb-16` vs expanded `max-h-64` logs). | Gate stage preview cleanly (read-only preview badge or prompt to start); add `aria-label`s and keyboard focus traps; reserve dynamic bottom padding matching expanded log drawer; add `aria-live="polite"` on live verification status. |
| **BH-U5** | **Admin authoring & review UX debt** | `BuildChallengesPage.tsx:1081` uses native `confirm()`; raw JSON `<Textarea>` for `acceptance_contract` with no schema validator, step builder, or dry-run tester; `BuildChallengeUsersPage.tsx` lacks submission diffs, screenshots, and a `pending_review` approval queue. | Replace `confirm()` with Radix `AlertDialog`; add guided Journey/Check builder + dry-run validator + `pending_review` queue with screenshot/log preview and rubric scoring. |
| **BH-U6** | **Forge Campus B2B absence** | 0 references in `apps/campus` or `apps/campus-api`. | Expose Build Haven tracks/simulations inside Campus (Section 4.5). |

---

## 4. AI-Era CodeCrafters Enhancement Blueprint

> **Core Thesis (aligned with `PRODUCT.md`):**
> Traditional CodeCrafters proves *"your code passed hidden tests."*
> **AI-era Forge Build Haven** proves *"you built working software — by hand or with AI assistance — and you understand, tested, secured, and can defend every engineering decision you shipped."*

### 4.1 Four Complementary Build Tracks (Extending `available_modes`, Retaining Existing Two)

Preserve existing `traditional` and `vibe` enrollments intact; evolve `available_modes` into four clearly defined employability tracks:

| Track Key | Purpose | Verification Strategy | Best For |
|---|---|---|---|
| `traditional` *(existing, harden)* | Build systems from scratch (Redis, Git, Shell, HTTP server) to master internals | Single-clone Docker suite + regression + **short diff-aware understanding check** | Fundamentals, systems interviews, DSA-to-engineering bridge |
| `vibe` *(existing, upgrade)* | **AI-Assisted Product Building**: build with Cursor/Claude/Bolt/Lovable against a real Product Contract | Playwright journeys + **`api_checks`** + **`visual_checks`** (no horizontal scroll, zero console errors, 390px + 1280px viewports) + **mandatory AI-output audit & viva** | Full-stack shipping, product thinking, teaching students *not* to blindly trust AI code |
| `simulation` *(new — strategic flagship)* | **30-Day Virtual Software Engineering Workplace** (e.g., *Junior Backend Developer — Java/Spring Boot, Node/Express, or Python/FastAPI*): start inside a realistic existing codebase with tickets, PRs, migrations, broken tests, auth, security flaws, deployment, and review | Ticket-by-ticket CI suite + git diff inspection + security/migration checks + live deploy check + **architectural defense viva** | Turning Build Haven + Apprenticeships into real job-simulation proof |
| `debug_lab` *(new — fast remediation)* | **Focused 30–90 min Labs**: bug fixing, codebase navigation/understanding, SQL/API/Docker/CI debugging, and authorized secure-coding remediation | Targeted test + root-cause explanation + regression safety | Skill-gap remediation, college practical labs, company-specific hiring prep |

### 4.2 The 7-Dimension Evaluation Engine (Honest, Measured Competencies)

Extend `build_stage_results` / add `build_evaluations` so **every verified project** produces a structured, evidence-backed competency profile rather than a binary pass/fail:

1. **Functionality (Automated):** Docker unit/integration tests, Playwright journeys, `api_checks`.
2. **Reliability & Edge Cases (Automated):** Full regression suite + randomized inputs (via env vars) + `no_console_errors` + `no_horizontal_scroll` checks.
3. **Code Quality & Maintainability (Automated + AI-assisted, advisory):** Language linter, complexity/duplication metrics, dead-code/AI-bloat indicators.
4. **Testing Rigor (Automated):** Runs learner-authored tests against reference **mutant/broken** builds to prove their tests actually catch bugs.
5. **Security Hygiene (Automated):** Secret scanning (e.g., gitleaks rules), dependency checks, basic OWASP/auth/SSRF/SQLi assertions.
6. **Documentation & Deployment (Automated):** Live URL health & HTTPS check, README completeness, env-example hygiene, CI workflow presence.
7. **Ownership & Understanding — "Prove You Own It" Viva (AI-generated from learner's diff, human-reviewable):**
   - 3–5 concise questions anchored to the *actual* lines changed (e.g., *"Why did you validate ownership before mutating X?"*, *"What happens if two requests hit this route concurrently?"*, *"Identify the bottleneck in your loop at `file:line`"*).
   - Evaluates conceptual clarity & trade-offs. On B2B Forge Campus exams/capstones, faculty can review/override scores — **never automatic cheating accusations**.

### 4.3 Socratic `"Fix with AI"` Debugger (Replacing the Ghost Promise)

Replace the unbuilt claim in `BuildChallengesPage.tsx:1179` with a real, entitlement-gated assistant wired into existing Admin `AI Config` (keys stay server-side, never sent to browser):
- Reads the failing stage output, current error diff, and learner's attempt number.
- **Refuses to dump complete stage solutions**; follows a 3-step ladder: *(1) explain the failure symptom in plain English/Hindi/Hinglish (roadmap), (2) point to the violated assumption/test, (3) suggest one targeted debugging command or question.*
- Logs hint/AI-assist tier alongside the attempt so portfolios honestly distinguish independent completion vs. guided completion.

### 4.4 Tight Integration with Existing Forge Modules (No Rebuilds)

- **Placement Readiness Index (`readiness.service.ts`):** Upgrade the `projects` component from simple `progress_percentage` to weighted competency inputs (functionality, debugging/bug-fix labs, security/testing checks, completed simulations, ownership viva) while keeping scores strictly **measured competencies**, never job guarantees.
- **Verified Skill Passport & Public Portfolio (`/u/:handle` via `profile.service.ts`):** Enrich project cards with verified badge, track (`traditional` / `vibe` / `simulation` / `debug_lab`), commit/repo link, live demo link, 7-dimension competency radar/bars, completed-with-defense timestamp, and QR/public verification code (reusing existing certificate verification infra).
- **Apprenticeships (`apprenticeship_programs`):** Reuse the shared table cleanly — link 30-day `simulation` cohorts directly to apprenticeship tracks without creating a duplicate schema.
- **AI Coach & Learning Chapters:** Link failed stage concepts directly back to the matching Forge chapter / practice problem for **adaptive remediation** (e.g., failed HTTP framing stage → recommend networking chapter + 2 targeted problems).
- **Design System (`apps/web/DESIGN.md`, `apps/admin/DESIGN.md`):**
  - Keep **Signal Blue (`primary`)** as the workspace/traditional/action color.
  - Give **AI-assisted / Simulation** badges subtle tonal treatment using semantic tokens (no rogue `violet-*` / `#6366f1` / `#8b5cf6`).
  - Keep **Molten Ember (`reward`)** strictly for XP, streaks, missions, PRO badges, and completion celebrations.
  - Keep full-screen chrome-free workspace layout (and ensure mobile/tablet drawers + `390px` zero horizontal overflow).

### 4.5 Forge Campus B2B Integration (`apps/campus` & `apps/campus-api`)

Unlock Build Haven as a **high-willingness-to-pay institutional wedge** (digital programming labs + capstone management + employability evidence):
- **Assign Projects / Labs / Simulations to Batches:** Faculty assign a Build Haven track (with due date, mode restriction, and rubric weights) alongside existing courses and tests, isolated by RLS (`org_id`).
- **Faculty & Evaluator Review Workspace:** View cohort progress, run-failure bottlenecks, `pending_review` GitHub submissions, diff snapshots, screenshots, and ownership-viva transcripts with rubric scoring per criterion + human override.
- **Digital Programming Labs (Practical Exams):** Time-boxed `debug_lab` and traditional stages for C, C++, Java, Python, Web Dev, and SQL practicals.
- **Capstone & Team Projects:** Multi-student enrollment linking to existing **College Community project teams** (`/community`), role assignments, milestone gates, supervisor sign-off, and GitHub PR evidence.
- **Institutional Hackathons:** Department/inter-college leaderboard windows over a shared `vibe` / `simulation` contract.
- **Accreditation & Employability Reports:** Export verified cohort project outcomes (completion, tested skills, rubric distribution) for HOD/TPO/NAAC/NIRF reviews — real evidence only.
- **DPDP Act 2023 Compliance:** Clear consent for repo access, retention schedule for failure screenshots & AI-review transcripts, and strict tenant RLS isolation.

---

## 5. Phased Implementation Plan

### Phase 0 — Security, Cheating & Correctness Blockers (Do First)
1. **BH-S1:** Lock down `build_stages` RLS + server-side projection stripping hidden journeys, `admin_only` steps, `test_command`, `success_criteria`, `randomization_config`, `hints`, and `code_example`.
2. **BH-S2:** Move `vibeVerifier` onto a BullMQ queue (`concurrency: 2–4`) with DNS-resolving SSRF guard on **every** request/redirect and isolated browser sandbox.
3. **BH-S3:** Move GitHub clone token out of argv (`GIT_ASKPASS` / `extraHeader`) and redact credentials in `runProcess` logs.
4. **BH-S4:** XML-escape SVG badge output + add CSP/nosniff headers.
5. **BH-S5:** Harden `docker run` (`--pids-limit`, `--cap-drop=ALL`, `--security-opt=no-new-privileges`, `--read-only`, `--tmpfs /tmp`, non-root user, 1 MB output cap, `execFileSync` kill, env-var randomization).
6. **BH-C1..C7:** Fix regression-before-advance transaction, add `pending_review` status, fix `celebrateStage` multi-language query, fix `entitlements.service.ts` (`is_free`, `deleted_at IS NULL`, existing enrollment check, copy), fix `gamification.service.ts` quest check, fix `adminManualPassStage`, fix badge username/count formula.
7. **BH-U1:** Fix broken `bg-${accentClass}/10` class in `BuildModePicker.tsx`.

### Phase 1 — Unblock Existing Value & Authoring Quality
1. **BH-M3:** Render `product_contract` and `reference_demo_url` inside learner overview and workspace Brief tab.
2. **BH-M4 (deterministic slice):** Implement `api_checks` and `visual_checks` (`no_horizontal_scroll`, `no_console_errors`) in `vibeVerifier.ts`.
3. **BH-M2:** Move failure screenshots to object storage with signed URLs and retention cleanup.
4. **BH-M1:** Single-clone-per-job verification runner + make `runNextStageCheck` opt-in.
5. **BH-M6 & BH-U5:** SQL pagination/search for Admin enrollments & analytics, authenticated GitHub API client, `pending_review` review queue, guided Contract Builder + dry-run validator, replace `confirm()` with `AlertDialog`.
6. **BH-U2..U4:** Align colors to `DESIGN.md` tokens (remove `violet-*` / `#6366f1` / non-reward `gradient-golden`), replace `"Learning Haven"` → `"Forge"`, remove `ui-avatars.com` and unverified testimonials, add enrollment gate on stage clicks, fix `aria-label`s, dynamic log scroll padding, and `aria-live`.
7. Add automated tests for `build_stages` RLS leak protection, SSRF DNS/redirect blocking, SVG XSS escaping, regression-rollback behavior, entitlements, and `BuildWorkspacePage` mobile layout (`390px`).

### Phase 2 — AI-Era Differentiators (Portfolio + Employability Wedge)
1. **Diff-Aware Ownership Viva** (`build_viva_sessions`): 3–5 targeted questions generated from the learner's git diff, evaluated with human-reviewable rubric notes.
2. **7-Dimension Evaluation Engine** (`build_evaluations`): functionality, reliability, code quality, mutation-checked tests, security scan, docs/deployment, understanding.
3. **Socratic `"Fix with AI"` Debugger** (wired to Admin `AI Config`, entitlement-gated, never leaks full solution).
4. **Isolated Repo Sandbox** for `github_push` vibe submissions (ephemeral container, resource/egress caps, automated build+serve+Playwright).
5. **Readiness Index + Verified Skill Passport enrichment:** push competency breakdown and verification QR links into `/u/:handle` and `readiness.service.ts`.

### Phase 3 — Virtual Workplace & Forge Campus B2B
1. **`simulation` track:** Ship flagship 30-day *Junior Backend Developer* simulation (assigned repo → bug fixes → auth API → migrations/tests → security patch → deploy → acceptance suite → viva).
2. **`debug_lab` track:** Short bug-fixing, codebase-understanding, SQL, DevOps, and secure-coding labs linked to adaptive remediation plans.
3. **Forge Campus integration:** Batch assignments, faculty rubric grading, capstone milestones tied to `/community` teams, institutional hackathons, and accreditation-ready cohort exports — strictly isolated by RLS and DPDP-documented.

---

## 6. Verification Checklist (For Implementation Passes)

- [ ] Anonymous Supabase REST query against `build_stages` returns **no** `code_example`, `test_command`, `success_criteria`, `randomization_config`, `hints`, or `public: false` / `admin_only: true` contract data.
- [ ] `vibe-submit` rejects DNS-rebound private IPs, `::ffff:127.0.0.1`, and `302` redirects to `169.254.169.254` / `127.0.0.1`; executes asynchronously via BullMQ with bounded concurrency.
- [ ] Forced `git clone` failure logs contain **zero** GitHub token characters.
- [ ] Progress badge SVG escapes `<script>`/`<img onerror>` payloads and sends `Content-Security-Policy: default-src 'none'; sandbox`.
- [ ] Regression failure on Stage 1 when submitting Stage 3 keeps `current_stage = 3` and does **not** mark Stage 3 passed or completed.
- [ ] Free-tier user at `challenge_limit` can still resume existing enrollments, start `is_free = true` challenges, and receives accurate limit copy on paid new challenges.
- [ ] `github_push` vibe submissions persist as `pending_review` (not `failed`) and appear in the Admin Review Queue.
- [ ] `BuildChallengePage` and `BuildWorkspacePage` render `product_contract` and `reference_demo_url`, pass `390px` zero horizontal overflow in light & dark modes, and use `DESIGN.md` tokens only.
- [ ] All existing `traditional` and `vibe` enrollments migrate cleanly with zero data loss and existing `VibeSubmitPanel.test.tsx` + API `buildHavenVibe` / `vibeVerifier` / `verificationService` tests remain green.
