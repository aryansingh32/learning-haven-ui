# Forge Campus Assessment Platform — Phase 0 Deep Audit

**Audit date:** 2026-12-26 (Phase 0 — strictly read-only)
**Source of truth:** Source code, SQL migrations, RLS policies, tests, and config files only. Markdown docs (`CLAUDE.md`, `docs/`, READMEs, audit reports) and `.env*` secret files were ignored.
**Repository baseline:**
- Branch: `feat/living-ember`
- Last commit: `fe96783636306f144b5ba27810e11275d2438516` (`endpoint 1.2`, Sat Dec 26 02:37:19 2026 +0530)
- Uncommitted changes: none (`git status --short` empty)
- No packages installed, no tests/builds/servers executed, no migrations applied.

Companion checklist tracker: [STATUS.md](file:///home/unknown/Desktop/projects/learning-haven-ui/docs/assessment/STATUS.md).

---

## 1. Monorepo Architecture Map

### Apps (`apps/*`)
| App | Package | Role & Scope | Routes / Endpoints | Tests |
|---|---|---|---|---|
| `apps/campus` | `@repo/campus` | College staff portal (React 19, Vite, port 5175). Proxies `/api`→5000, `/campus`→5100. | 26 routes across 23 page files (54 code/config files total). No student exam delivery UI. No feature flags. | **0** |
| `apps/campus-api` | `@repo/campus-api` | College backend (Express, Postgres `pg` via `asUser`/`asSystem`). | **162 HTTP endpoints** across 12 route files (`public`, `me`, `student`, `platform`, `org`, `tests`, `assignments`, `courses`, `analytics`, `drives`, `content`, `community`) + `/health`, `/ready`, `/campus/internal/scheduler`. | 1 integration suite (`campus.integration.test.ts`, 1,738 lines) |
| `apps/api` | `@repo/api` | Core Forge backend (Express, Supabase `service_role` + raw `pg.Pool`, BullMQ workers in-process). | 14 modules incl. `testseries`, `learning` (`mock-test`, `chapters`, `problems`, `certificates`), `execution` (`judge0`, `javaExecutor`, `ai`), `build-haven`, `apprenticeship`, `admin` (`control`, `security`, `operations`, `contentImport`), `communication`, `core` (`cron`). | 34 Jest unit files |
| `apps/admin` | `@repo/admin` | Forge platform admin portal (React 19, Vite). Calls both `apps/api` and `apps/campus-api` (`/platform/*`). | ~35+ routes incl. `/colleges`, `/colleges/:id`, `/control-centre`, `/operations`, `/test-series/*`, `/build-challenges/*`, `/apprenticeship/*`, `/security`, `/logs`. | **0** |
| `apps/web` | `@repo/web` | Learner portal (React, Vite) — **also serves as the student-facing Forge Campus client** (`/college`, `/college/tests/:assignmentId`, `/college/attempts/:attemptId`, `/college/drives`, `/community`). **Hold rule: do NOT add UI to `apps/web` until owner names the page.** | 4 separate quiz/exam UIs (`CampusExamPage`, `CBTTestPage`, `MockTestPage`, `QuizSection`) + dead `MiniQuiz`. | 7 Vitest files (+ 4 in `tests/frontend/`) |

*(Top-level `admin/` directory contains only an empty `.vite/deps` cache — legacy/stale, not live.)*

### Packages (`packages/*`)
| Package | Contents | Consumers |
|---|---|---|
| `@repo/assessment-core` | 11 dep-free modules: `scoring.ts`, `judging.ts`, `analytics.ts`, `device.ts`, `pools.ts`, `proctoring.ts`, `questionSheet.ts`, `roster.ts`, `sections.ts`, `shuffle.ts`, `similarity.ts` + 11 matching test files. | `apps/api`, `apps/campus-api`, `packages/judge`, `apps/web` (via tsconfig/vite alias, NOT declared in `apps/web/package.json`!) |
| `@repo/judge` | 5 modules (`harness.ts`, `java.ts`, `cpp.ts`, `runner.ts`, `judge.ts`) + 2 test files (`judge.test.ts`, `memory.test.ts`). Supports `javascript`, `python`, `java`, `cpp` via Judge0 CE (prod) or unisolated local `child_process` (non-prod). | `apps/api`, `apps/campus-api` |
| `@repo/contracts` | `src/auth/index.ts` only (`UserSchema`, `LoginRequestSchema`). `billing/` and `learning/` empty. | **0** |
| `@repo/types` | `package.json` only — `index.ts` does not exist. | **0** |
| `@repo/ui` | `package.json` only (pins React 18 while apps use React 19) — no source files. | **0** |
| `@repo/config` | `package.json` only — no config files. | **0** |

### Database & Migrations
- Plain Postgres/Supabase SQL (no Drizzle/Prisma/Knex).
- `apps/api/supabase/migrations/`: **80 migrations** (2026-02-15 → 2026-12-23).
- `apprenticeship-platform/supabase/migrations/`: **2 migrations**.
- `apps/api/supabase/tests/`: **25 SQL tests + 3 replay tests + 3 fixtures** (`missing_on_live.txt` notes 15 pre-2026-10-08 migrations absent on live DB as of 2026-10-08).
- Disposable local Postgres harness: `apps/api/scripts/test-db.sh` (refuses `*supabase.co*`/`*supabase.com*`).
- **Zero tables anywhere use `FORCE ROW LEVEL SECURITY`.**
- Assessment tables span `public.{exam_categories, test_series, tests, test_sections, question_groups, testseries_questions, question_test_cases, test_questions, test_attempts, mock_test_attempts, problems, problem_test_cases, problem_submissions, problem_runs, notifications, notification_preferences, feature_flags, announcements, user_devices, readiness_snapshots, certificates, certificate_templates}` and `campus.{organizations, departments, org_memberships, batches, sections, batch_members, batch_faculty, role_permissions, custom_roles, roster_entries, assignments, assignment_accommodations, test_shares, proctoring_events, proctoring_snapshots, attempt_adjustments, incident_reviews, audit_log, course_licences, course_assignments, placement_drives, drive_rounds, drive_registrations, study_materials, community_profiles, community_teams, community_team_members, community_threads, community_posts, community_reports}`.

### CI/CD & Tests
- `.github/workflows/ci.yml`: runs `@repo/assessment-core` tests, `apps/api` tsc+jest, `apps/campus-api` tsc, `apps/web` vitest+build, `apps/admin` tsc+build, `apps/campus` tsc+build, `pnpm audit --prod --audit-level=critical`, `gitleaks`. **Does NOT run**: `@repo/judge` tests, `apps/campus-api` tests, `pnpm depcruise`, lint, `tests/backend/*`.
- `.github/workflows/db-tests.yml`: path-filtered Postgres 17 service running `test-db.sh`, `@repo/assessment-core`, `@repo/judge`, `@repo/campus-api`.
- `.github/workflows/codeql.yml`: `javascript-typescript`, `security-extended`.
- **No E2E/browser test suite** exists (Playwright is only runtime code inside `build-haven/vibeVerifier.ts`).
- `apps/campus` and `apps/admin` have **zero tests** and no `test` script.

---

## 2. Verification of Prompt Leads

| Prompt Lead | Verdict | Verified Detail |
|---|---|---|
| Apps: `web`, `campus`, `admin`, `api`, `campus-api`; packages `assessment-core`, `judge`; Postgres w/ RLS | **Verified** | Also `packages/contracts` (auth only); `types`/`ui`/`config` are empty; root `admin/` is an empty `.vite` cache. Zero tables use `FORCE ROW LEVEL SECURITY`; `apps/api` bypasses RLS via `service_role`/raw pool. |
| Seen: college structure/rosters; 7 types; sections/timers/pools; assignments; scoring/autosave; marking/regrade; proctoring/snapshots/live/similarity; analytics; drives; flags/kill switches | **Verified (with gaps)** | Structure lacks multi-campus/semesters/subjects; 7 types exist in Campus only (4 in `api` testseries, 3 in `admin`/CBT); `apps/campus-api` enforces only `module.community` kill switch; `apps/admin` has no per-college module toggles/limits/usage/audit beyond `seatLimit` & course licences; `apps/web`'s `useFeatureFlag` has 0 callers; `apps/campus` has 0 flag checks. |
| `campus-api` rule: user requests go through `asUser`; `asSystem` only after access proven | **Mostly verified (3 caveats)** | All `asSystem` calls checked; caveats: `collegeStatus.ts:15` reads org status before `is_platform_admin()` (existence leak); `community.ts:518` missing `and org_id = $3` on team accept; `asSystem` writes record `actor_id = NULL` in `campus.audit_log`. |
| Urgent: `tests.ts` deletes question with no attempt check; scoring reloads questions live | **Verified (+ worse)** | `apps/campus-api/src/routes/tests.ts:334-349` has no attempt/assignment check. `services/attempts.ts:135-149,255,305,589,650,914,950,963` all reload live. Same live-reload bug exists in `apps/api/src/modules/testseries/services/testseries.service.ts:258,297`. Deleting `batches` cascades through `assignments` → `test_attempts` → all proctoring evidence. |
| No question snapshots/versions; no standalone question bank in Campus API | **Verified** | Only `mock_test_attempts.questions_snapshot` stores snapshots (for course mock tests). `public.testseries_questions` is exposed as a standalone bank only in `apps/api` (`/api/admin/test-series/questions`), not in `campus-api` or `apps/campus`. |
| Question-type logic scattered; `msq` has no partial/negative marking | **Verified** | Scattered across 20+ files with 4 incompatible sets (7 / 6 / 4 / 3 types). `packages/assessment-core/src/scoring.ts:122-131` scores `msq` by exact set match only (`marks` or `0`). |
| `apps/api` also has a test engine using shared scoring | **Verified (+ CRITICAL bypass)** | `apps/api/src/modules/testseries/services/testseries.service.ts:2,300` calls `scoreAttempt`. Worse: `apps/api` never filters `AND assignment_id IS NULL`, allowing students to bypass Campus proctoring/locks/release rules via `/api/test-series/attempts/:attemptId*`. |

---

## 3. Bugs & Security Gaps by Risk

### Critical
| # | Issue | Evidence (`file:line`) | Impact |
|---|---|---|---|
| C1 | **Hardcoded Supabase Postgres dev credentials in 10 tracked files** (passwords omitted here; **do NOT rotate or rewrite git history** per owner decision — move to gitignored `.env` files, fail clearly when unset, update `.env.example`) | `apps/api/{run_course_enrollments_migration.js:5, run_migration.js:5, scripts/fix-rls.ts:5, scripts/run_chapters_and_referrals_test.js:8}`; `tests/backend/{run_business_logic_tests.ts:10, run_chapters_and_referrals_test.js:8, run_chapters_and_referrals_test.ts:11, run_load_and_security_tests.js:9, run_production_prelaunch_test_suite.js:7, run_tests_fast.js:7}` | Dev DB credential exposure in tracked scripts. *(Fixed in S0.5.)* |
| C2 | **Cross-API bypass of proctored Campus exams** | `apps/api/src/modules/testseries/services/testseries.service.ts:238,322,370,384` (missing `AND assignment_id IS NULL`) | Student with a live Campus `attemptId` can bypass device lock, section lock (`423`), option validation, and `FOR UPDATE` locking via `PATCH`; force-close/rescore without coding/descriptive/tf/fib logic via `POST`; and leak withheld scores/answers via `GET`. |
| C3 | **Chapter quiz answer & explanation oracle** | `apps/api/src/modules/learning/routes/chapters.ts:57-73` (`POST /:chapterId/quiz/check`), `:214` (`GET /:chapterId/celebration`) | Any signed-in user can extract `correctOption` + `explanation` from private college or paid courses. |
| C4 | **Apprenticeship submission stages IDOR** | `apps/api/src/modules/apprenticeship/submissions.controller.ts:25-33`, `submissions.service.ts:21-34` | Any user can read another user's test stage errors & console output tails. |
| C5 | **Test-command leak on `public.program_stages`** | `apps/api/supabase/migrations/20260606000001_unify_programs.sql:165` | Public `SELECT` still exposes `test_command`, `docker_test_image`, `content` (only `build_stages` was locked in `20261223000001`). |
| C6 *(re-rated → High H20)* | **Over-permissive own-attempt INSERT on `campus.proctoring_events`** *(re-rated from Critical to High per owner review: RLS already restricted inserts to the student's own `attempt_id` + `org_id`, blocking cross-user forgery; remaining risk was forging `severity`, `event_type` incl. `device_change`, `occurred_at`, unbounded `details`, and post-completion inserts on own attempt)* | `apps/api/supabase/migrations/20261009000001_campus_assessments.sql:278-285` | Student could pollute/forge events on own attempt. *(Fixed in S0.4: policy dropped, writes server-only via `asSystem`.)* |
| C7 | **Answer keys leaked via `campus.audit_log.changes`** | `apps/api/supabase/migrations/20261020000001_campus_audit_roles.sql:114-136` | `correct_options`, `nat_answer`, `text_answers`, `rubric` logged and readable by `members.manage`/`org.manage` without `content.create`. |
| C8 | **Question deletion & destructive `ON DELETE CASCADE` + live scoring reload** | `apps/campus-api/src/routes/tests.ts:334-349`; `services/attempts.ts:135-149,255,305,589,650,914,950,963`; `20260906000001:114,135`; `20261009000001:203,238-239`; `testseries.service.ts:258,297` | Deleting a question drops marks/answers on regrade; deleting a batch cascades `assignments`→`test_attempts`→all proctoring evidence. |
| C9 | **WhatsApp webhook unauthenticated POST + hardcoded fallback secret** | `apps/api/src/modules/communication/controllers/whatsapp.controller.ts:5,28-56` | Anyone can spoof inbound WhatsApp webhooks; fallback `'dsaos_webhook_secret'`. |
| C10 | **Judge harness code injection & escaping flaws** | `packages/judge/src/harness.ts:126` (unescaped Python `hint`), `packages/judge/src/java.ts:43-54,90,93,198-206` (unescaped `\`/`\n`, static `__RESULT__:` delimiter, no dup check), `apps/api/src/modules/execution/services/javaExecutor.ts:93,103,318-375` (same + unsandboxed dev exec) | Source breakout / forged verdicts / hidden test input exposure in Java source. |

### High
| # | Issue | Evidence (`file:line`) |
|---|---|---|
| H1 | **Standalone paid test paywall bypass** (`COALESCE(s.is_free, true)` when `test_series_id IS NULL`) | `apps/api/src/modules/testseries/services/testseries.service.ts:217,233` |
| H2 | **Cross-org team accept missing `and org_id = $3`** | `apps/campus-api/src/routes/community.ts:518` |
| H3 | **Cross-org `public.tests` public policy** (omits `owner_org_id = Forge` and `org_is_active`) | `20261009000001_campus_assessments.sql:170-174` |
| H4 | **Cross-tenant CSV import** (`_loadTestSlugs` / `_upsertTestseriesQuestion` omit `owner_org_id` & `deleted_at`) | `apps/api/src/modules/admin/services/contentImport.service.ts:714,772` |
| H5 | **Device-binding bypass on 4 active Campus attempt endpoints** (`GET /attempts/:id`, `POST /run`, `POST /sections/finish`, `POST /submit`) | `apps/campus-api/src/routes/student.ts:135,160,172,194` |
| H6 | **No immutability triggers on audit/evidence tables** (`audit_log`, `incident_reviews`, `attempt_adjustments`, `proctoring_events`, `proctoring_snapshots`, `admin_logs`, `admin_audit_logs`) & zero `FORCE ROW LEVEL SECURITY` | Repo-wide migrations |
| H7 | **Stored XSS risk: `javascript:`/`data:` URLs allowed** in `coverImage`, `materialBody.url`, `logoUrl` | `apps/campus-api/src/routes/content.ts:60,435`; `org.ts:43` |
| H8 | **Importing `fib`/`descriptive` into practice test series** (import omits `test_series_id is not null` check) | `apps/campus-api/src/routes/tests.ts:470-516` |
| H9 | **Concurrent autosave lost update + arbitrary `questionId` injection + missing validation** in `apps/api` | `apps/api/src/modules/testseries/services/testseries.service.ts:322-359` |
| H10 | **Mock test missing premium gate, expiry enforcement, Zod validation, `status='in_progress'` guard, idempotency** | `apps/api/src/modules/learning/services/mock-test.service.ts:31-45,115-169`; `routes/mock-test.ts:37` |
| H11 | **Double XP / race conditions** on problem submit (`submissions.service.ts:28-70,133`, missing `is_premium`/rate limit/404 guard) and apprenticeship pass cascade (`verification.worker.ts:449-478`) | Cited files |
| H12 | **AI double quota consumption & private problem leak into LLM context** | `apps/api/src/modules/execution/routes/ai.ts:19`; `services/ai.service.ts:52,109-119`; `apprenticeship/routes.ts:55` |
| H13 | **Local code runner has zero OS isolation** (no sandbox/process-group kill/memory cap outside Java; same-process monkey-patch/marker read in JS/Py/C++) + Judge0 missing `AbortController`, misclassifies status 13/14 | `packages/judge/src/runner.ts:61-99,155-179`; `harness.ts:62-139`; `cpp.ts:227` |
| H14 | **Fail-open security gates + no `sessionGuard` in `campus-api` + weak JWT check in `apps/api`** (`supabaseJwt.ts` ignores `kid`, `iss`, `aud`) | `apps/campus-api/src/controls.ts:29-31,75-77`; `auth.ts`; `apps/api/src/middleware/controlGates.ts`; `entitlements.middleware.ts:39,75`; `utils/supabaseJwt.ts:24-76` |
| H15 | **No grade lock** (marks & regrades modifiable indefinitely post-release) | `apps/campus-api/src/services/attempts.ts:908-936`; `routes/assignments.ts:257-281` |
| H16 | **Blind marking leaks `attemptId`** (de-anonymizable by staff with `reports.view`/`invigilate`) | `apps/campus-api/src/routes/assignments.ts:652-710` |
| H17 | **Overly permissive non-campus policies**: `content_import_batches`/`rows` (no admin check), `program_certificates` (all issued exposed), `coupons` (all active listed) | `20260807000001:75-89`; `20260606000001:174`; `20260606100005:73` |
| H18 | **User notebooks stored in public `certificates` bucket** | `apps/api/src/modules/learning/services/notebook.service.ts:220-229` |
| H19 | **Docker worker omits `--user`; Playwright Vibe disables Chromium sandbox by default + DNS rebinding window** | `apps/api/src/workers/verification.worker.ts:354-356`; `build-haven/vibeVerifier.ts:320,505` |

### Medium
- **`saveAnswer` wipes MCQ/MSQ/TF/NAT answers** when `{ markedForReview: true }` omits them (`apps/campus-api/src/services/attempts.ts:747-761`) — triggers from UI when `natDraft` ends in `.`/`e`/`+`/`-`! Also doesn't dedup `selectedOptions` (`['a','a']`) or reject `natValue` on MCQ/MSQ/TF.
- **Race conditions in `campus-api`**: `recordEventInternal` leave count (`attempts.ts:817-845`), `saveSnapshot` 40-cap/60s-gap + never checks `attempt.consent` (`:863-875`), `force-submit` 3 separate txns (`assignments.ts:537-544`), `PUT /marks` & `/feedback` outside txn + dedupe key skips re-notify (`assignments.ts:720-745`, `notify.ts:192-201`), `seatLimit` check separate txn (`platform.ts:69-82`), `community.ts:112,209,418` `underLimit` unlocked.
- **Missing DB constraints & helper bugs**: `uq_test_attempts_in_progress` omits `assignment_id` (`20260906000001:155`); `test_attempts` lacks composite `(assignment_id, org_id)` FK, `test_id` match, `expires_at > started_at`, completed-to-in_progress guard; `proctoring_*`/`attempt_adjustments`/`incident_reviews` lack `(attempt_id, org_id)` FK; `test_usable_by_org()` ignores `org_is_active` for shared tests; `is_assignment_target()` omits `m.role='student'`; `is_drive_eligible()` omits `bm.org_id=d.org_id`; `claim_roster_entries()` adds `batch_members` even if membership conflicted; `question_groups` has RLS ON with 0 policies; `testseries_questions` lacks `marks>=0`/`negative_marks>=0`/`nat_tolerance>=0`; `NOT VALID` checks on `test_sections.duration_seconds` and `users.daily_time_minutes`; `check_department_parent` ignores subtree depth.
- **Scoring/core bugs (`packages/assessment-core`)**: `nat_answer ?? 0` grades null as 0; FP precision (`Math.abs(1.3 - 1.1) <= 0.2 === false`); implicit `else` treats unknown types as `nat`; `-0` returned; no dedup in `msq`; `scoreAttempt` `totalScore` unrounded; `clampMarks(NaN)` returns `NaN`; `normalizeTextAnswer` strips only `.`/`。`; `judging.ts` `parseLoose` accepts unclosed delimiters & asymmetric `equal`; `pools.ts` `drawCount=0` keeps all; `questionSheet.ts` shifts line numbers on blank lines & splits MSQ options on whitespace; `similarity.ts` regex order bug & unwinnowed `textFingerprint`; `analytics.ts` clamps negative scores into bucket 0, ignores negative marks in tags, counts unattempted `optionPicks`.
- **API/service bugs**: `analytics.ts:272` hardcodes `malpractice: false`; `assignments.ts:116-140` missing `closesAt > opensAt`; `courses.ts:220-243` missing future `dueAt`; `tests.ts:436` Zod 5 MB vs `express.json` 3 MB; `tests.ts:278,363,447,470` omit `deleted_at is null`; `org.ts:640` CSV export missing `logExport`; `community.ts:264` no rate limit on reports; `content.ts:192,266` delete/reinsert steps & problem tests (loses IDs); `attempts.ts:950` `markingQuestions` sort differs from `loadQuestions`; `assignments.ts:464` similarity joins starter code across all languages + sync O(n²); `campus-api` has no background auto-submit sweeper and uses in-memory per-process rate limits; `apps/api` `admin-testseries` lacks Zod & `owner_org_id` filter & `COALESCE` prevents clearing nulls; `apps/api` `skipUnlockChapter` TOCTOU & overwrites `COMPLETED` chapters; `notebook.service.ts` lacks course visibility/premium check; `certificates.service.ts` returns revoked certs as already issued; `admin-health.service.ts:55-64` returns mock `Math.random()` metrics; `Sentry` installed but `Sentry.init` never called; `apps/api` `WHATSAPP_ACCESS_TOKEN` vs `WHATSAPP_TOKEN` env mismatch; `apps/api` `email.worker.ts` empty stub & `POST /communication/send` returns 501; `apps/api` `submissionRateLimit` shares 1 bucket; `cache.service.ts` uses blocking `redis.keys`; `DB TLS` defaults `rejectUnauthorized: false` if CA unset.
- **UI bugs**:
  - `apps/campus`: `Courses.tsx:220` skips validation on draft save; `Courses.tsx:139` overwrites edited `dueAt`; `CourseEditor.tsx:194` radio `name` collision; `Settings.tsx:138` `DefaultsForm` missing `org.manage` gate; `Assignments.tsx:63` misroutes `assessments.create`-only staff + `Tests` hidden from sidebar (`Layout.tsx:18`); `Assignments.tsx:122` & `Content.tsx:58,148` stale dialog state; `Marking.tsx:169` `ScriptFeedback` unsynced; `Placements.tsx:175` stale `assignmentId`; `TestEditor.tsx:508,68` silent empty `correct` & pool `totalMarks` bug; `People.tsx:119` bulk custom role allows students; `Integrity.tsx:153,172,174` silent truncation; `ImportQuestions.tsx:108` unguarded `correct[0]`.
  - `apps/admin`: `CMSControl.tsx:78-100` shows error banner while loading; `AuthContext.tsx:62-66` logout race; `colleges.service.ts` misses `deviceHeaders`/401 redirect/error unwrap; `CollegeDetailPage.tsx:37` licence end-of-day UTC bug; `TestBuilderPage.tsx` can't assign questions to sections or edit durations; `Experiments.tsx` stub; `ContentImport.tsx:444` omits `testseries_questions` filter; `NetworkMonitoring.tsx:19,31` missing `/admin` prefix; `Settings.tsx` vs `ControlCentre.tsx` duplicate switches; `admin.service.ts:29` `/admin/logs` mismatch vs `/admin/audit-logs`.
  - `apps/web`: `CommandSpotlight.tsx:287-291` expects `{ series }` instead of `CatalogCategory[]`; `TestSeriesCatalogPage.tsx:125` ignores entitlements (Pro users locked out!); `CBTTestPage.tsx:85,236,339` no `serverNow`, NaN→null clears NAT, omits `answered_marked`, `{}` clear; `ProtectedRoute.tsx:24-26` omits `/college/attempts/` & `/college/drives`; `MockTestPage.tsx:175` manual submit disabled until all answered; dead `MiniQuiz.tsx` with client-side `correctIndex`.

### Low / Hygiene
- `apps/campus-api/src/permissions.ts:4-8` omits `'community.moderate'`.
- `apps/campus-api/src/collegeStatus.ts:15` leaks existence/status of non-active college UUID before platform-admin check.
- `apps/campus` has 7 unused `ui/*` primitives (`card`, `checkbox`, `dropdown-menu`, `label`, `progress`, `select`, `tooltip`) + unused Radix deps; missing retry on `ErrorNote` (`TestEditor`, `Analysis`, `StudentReport`); missing `ConfirmDialog` on deletes (`TestEditor`, `Placements`, `Content`); `LiveBoard` 5s `aria-live="polite"`; `People` `TabsList` overflow at 390px; mobile drawer lacks focus trap; stale copy (`ImportQuestions`, `Content`, `Assignments` hardcoded "Kept 90 days").
- `apps/api/supabase/migrations/20261105000001`: stale RLS write policies remain after `REVOKE`; `test_attempts` GRANTs not revoked; `increment_xp`/`update_streak` use `search_path=public`; unaudited campus tables (`organizations`, `batch_faculty`, `roster_entries`, `drive_rounds`, `test_attempts`, `community_threads/posts`); `15` pre-snapshot migrations missing on live DB.
- `apps/api/src/index.ts` legacy stub; `apps/admin/src/services/plans.service.ts` unused; `apps/web` `useFeatureFlag` 0 callers; `apps/api/.env.example` unused `FIREBASE_*`; `@openrouter/sdk` installed but bypassed; root `admin/` empty cache.
- **No custom CSP** in `helmet()`, `/metrics` non-timing-safe & open outside prod if token unset.

---

## 4. Duplication & Drift Inventory

1. **Question-type logic (4 incompatible sets across 20+ files):**
   - 7 types (`mcq|msq|nat|coding|tf|fib|descriptive`): `assessment-core/scoring.ts`, `campus-api/{routes/tests.ts, services/attempts.ts, routes/assignments.ts}`, `campus/{api/types.ts, pages/TestEditor.tsx, pages/Marking.tsx}`, `web/pages/campus/CampusExamPage.tsx`.
   - 6 types (no `coding`): `assessment-core/questionSheet.ts`, `campus/components/ImportQuestions.tsx`.
   - 4 types (`mcq|msq|nat|tf`, `tf`→`mcq`): `api/testseries/services/testseries.service.ts`, `campus-api/routes/content.ts:406`.
   - 3 types (`mcq|msq|nat`): `api/{admin-testseries.service.ts, contentImport.schemas.ts, contentImport.service.ts}`, `admin/{testseriesAdmin.service.ts, QuestionBankPage.tsx}`, `web/{data/testSeries.ts, pages/testseries/CBTTestPage.tsx}`.
2. **4 separate exam/quiz UIs in `apps/web`** (`CampusExamPage`, `CBTTestPage`, `MockTestPage`, `QuizSection` + dead `MiniQuiz`) with duplicated `formatClock`/`paletteClass`.
3. **Dual test engines** (`apps/api/testseries.service.ts` vs `apps/campus-api/services/attempts.ts`) both hitting `public.test_attempts` with divergent logic.
4. **Dual Judge0/Java runners** (`@repo/judge` vs `apps/api/execution/services/{judge0,javaExecutor}.service.ts`).
5. **Cross-app backend helpers duplicated & diverged**: `isCollegeOrigin` vs `isCollegePortalOrigin`, `verifyAccessToken` (`jose`) vs `verifySupabaseAccessToken` (`jsonwebtoken`), `moduleSwitch` vs `moduleGate`, `recordDevice` ×2, Resend raw `fetch` vs SDK, `ipRateLimit` (in-memory) vs Redis `rateLimit`.
6. **Intra-app duplication**: CSV formula-escape duplicated 5× in `campus-api`; `QUESTION_SHEET_TEMPLATE` duplicated & drifted in `apps/campus/src/lib/sheets.ts:68-74`; coding `LANGUAGES`/`STARTER`/`COMPARE_LABEL` duplicated in `TestEditor.tsx` vs `ProblemEditor.tsx` (drifted JS starter); `EVENT`/`ENDED`/`LETTERS` labels duplicated across `LiveBoard`/`Integrity`/`AssignmentResults`/`ImportQuestions`/`Analysis`; `People.tsx` CSV download missing BOM; `seed-chapters.ts` duplicated in `scripts/` and `apps/api/scripts/`; `jest.mock('bullmq')` duplicated in `apps/api/src/__tests__/setup.ts`; `input-stripping` regex duplicated 4× in `packages/judge`.
7. **Package version drift**: `zod` (`contracts` 3.23 vs `types` 3.25); `react` (`ui` 18 vs `campus`/`admin` 19). `apps/web` aliases `assessment-core` directly without declaring it in `package.json`.

---

## 5. Modular Monorepo Plan

Target: one manifest per module (`id`, `featureFlag`, `permissions`, `routes`, `nav`, `limitsSchema`, `defaultsSchema`), readable by `apps/api`, `apps/campus-api`, `apps/campus`, `apps/admin`, and `apps/web` from `@repo/contracts` (or `@repo/assessment-modules`). Core tenancy, permissions, and attempts stay locked ON; all other modules attach/detach globally and per college without deleting data or aborting running exams.

| Module ID | Owns | Flag Key | Can Detach? |
|---|---|---|---|
| `core-tenancy` | Orgs, campuses, academic hierarchy, enrolments, roles, perms, flags, limits | (always on) | No |
| `question-bank` | Standalone bank, versions, snapshots, metadata, approval, variants, i18n, import/export, sharing, **question-type registry** | `module.question_bank` | Yes (running attempts use snapshots) |
| `exam-builder` | Exam details, templates, states, modes, audience, eligibility, sections, pools, sets, rules, presets | `module.exams` (core attempt finish stays on) | Yes (blocks new creates/starts) |
| `exam-delivery` | Attempt state machine, autosave, timers, calculator, scratchpad, a11y, offline/low-bandwidth, adaptive | (finish/submit stays on) | Partial (new starts gated; running finish!) |
| `exam-ops` | Calendar, timetable, bulk schedule, rooms/labs, invigilators, attendance, check-in, admit cards, ID verify, accommodations, pause/reopen | `module.exam_ops` | Yes |
| `proctoring` | Browser lockdown, device binding, webcam/audio, screen, SEB, live board, chat, incidents, appeals, consent | `module.proctoring` (+ sub-flags `webcam`, `audio`, `screen`, `seb`) | Yes |
| `integrity` | Code similarity (AST/Winnowing), written similarity, citations, duplicate files, AI-writing indicators, edit history | `module.integrity` | Yes |
| `evaluation` | Scoring engine (`assessment-core`), judge (`judge`), SQL/file validation, manual/blind/multi-eval, rubrics, moderation, regrade, grade lock | `module.evaluation` (auto-submit scoring stays on) | Partial |
| `results` | Rollups, grades, GPA/SGPA/CGPA, ranks, percentiles, backlogs, marksheets, publishing, exports, provisional/final keys, objections/fees | `module.results`, `module.objections` | Yes |
| `analytics` | Student, faculty, institution, question psychometrics, CO/PO attainment, weak students, remedial, attendance corr, accreditation | `module.analytics` | Yes |
| `placement` | Original company-style templates, sections, drives, eligibility, rounds, shortlisting, interviews, readiness, employer reports | `module.placement` | Yes |
| `notifications` | Announcements, reminders, schedule/admit/result/deadline alerts, email, in-app, WhatsApp, SMS | `module.notifications` (+ channel flags) | Yes |
| `integrations` | LMS, ERP, SIS, SSO, API keys, webhooks, LTI, CSV/Excel import, college branding | `module.integrations` | Yes |
| `compliance` | Immutable logs, marks/version/permission/pub history, retention, consent, evidence access, data export/deletion, accessibility exceptions | (audit core always on) | No (core audit) |
| `ai-assist` | AI question drafts, rubric generation, AI-assisted grading, AI incident summaries (human review always required) | `module.ai` | Yes |

*Existing sibling kill switches to align in manifest:* `module.community`, `module.code_execution`, `module.test_series`, `module.discussions`, `module.payments`.

### Unified Question-Type Registry Contract
Each entry in `packages/assessment-core/src/registry/<type>.ts` owns: `type`, `aliases`, `category`, `contentSchema` (Zod), `answerSchema` (Zod), `studentViewStripper` (guarantees keys/hidden tests/rubrics never leave server), `validateAuthoring`, `validateAnswer`, `isAttempted`, `score` (deterministic, supports negative + partial rules), `importParser` / `exportFormatter`, and UI descriptors (`Editor`, `StudentView`, `ReviewView` exported from `@repo/ui` once React 19 aligned).

---

## 6. Refined Build Order (Sub-Slices, Each ≤ ~25 Open Items & Independently Testable)

**Scope rule:** `apps/api`, `apps/campus-api`, `apps/campus`, `packages/*`, and DB migrations. **No edits to `apps/web`** (keep `/college` APIs backward compatible; mark learner-UI rows `Partial: web pending`). **No UI screens in `apps/admin`** (build module flags/limits APIs only). **All `EXT` items deferred** (never faked). **New question types stay unpublished (`publishable: false`)** until `apps/web` can answer them.

- **S0 — Urgent Security Containment**: S0.1 `/api/test-series` `AND assignment_id IS NULL` + standalone paywall + question membership; S0.2 block destructive deletes/cascades (`RESTRICT` FKs + triggers + API 409 guards); S0.3 seal answer keys (`audit_log`, `program_stages`, `quiz/check`, `celebration`, `public.tests`, `notebooks`, `content_import_*`, `program_certificates`, `coupons`); S0.4 IDOR (`apprenticeship`), WhatsApp HMAC, `proctoring_events` server-only, judge Python/Java injection, `community.ts:518`, `httpUrl` XSS, `tests.ts:470` import check; S0.5 move all 10 hardcoded DB password files (+ `seed.mjs`, `whatsapp.controller.ts`) to gitignored `.env`.
- **S1 — Protect Existing Attempts & Immutable History**: Question/key/marks/test-case snapshots per attempt; `uq_test_attempts_in_progress` + `assignment_id`; composite `(attempt_id, org_id)` FKs; `saveAnswer` MCQ/NAT wipe fix + dedup; device-binding on 4 bypassed endpoints; lock `recordEventInternal`/`saveSnapshot`/`force-submit`/marks txns + consent check; background expired-attempt sweeper; immutable triggers + `FORCE ROW LEVEL SECURITY` + state machine; submission receipt API.
- **S2 — Module Manifest, Flags, Per-College Controls & Question-Type Registry**: Shared `@repo/contracts` manifest; global + per-college module flag/limit/default/usage/audit DB + API (for future `apps/admin` screens); enforce `module.code_execution`/`module.test_series`/`maintenanceGate`/`sessionGuard` in `campus-api`; fail-closed gates; Redis rate limit; unify `collegeOrigin`/JWT/CSV/email/`permissions.ts`; question-type registry (existing 7 types; new types `publishable: false`); fix `apps/campus` bugs; CI runs `judge`/`campus-api`/`depcruise`.
- **S3 — Academic Hierarchy, Roles & Dashboards**: Multi-campus, faculties, academic years, semesters, subjects, `batch_faculty` API/UI, enrolment lifecycle, exam-type tags, built-in Principal/Controller/HOD/Auditor roles & dashboards.
- **S4 — Question Bank & Question Types (split by module)**:
  - `S4a` Bank Core (`C1.01–C1.09, C1.12–C1.18, I3.02, L2.03` — standalone bank, edit-existing-Q, versions, metadata, passages `question_groups`, archive, export, dept sharing)
  - `S4b` Bank Workflow (`C2.01–C2.04, C2.08–C2.14` — author/reviewer/approval, usage, dedup, translations, variants, coding import)
  - `S4c` Objective B1 Types (`B1.01–B1.12`, registry-gated `publishable: false` for new types)
  - `S4d` Descriptive B2 Types (`B2.01–B2.12`, `A4.02–A4.03`, `EXT` uploads/AV deferred)
  - `S4e` Technical B3 Types (`B3.01–B3.12`, `A2.03–A2.06`, `K2.08`; SQL/schema/API/Git/Linux `EXT` sandboxes deferred)
  - `S4f` Interactive B4 Types (`B4.01–B4.12`; listening `EXT` deferred)
- **S5 — Exam Builder, Delivery & Operations (split by module)**:
  - `S5a` Builder Details & Templates (`D1.01–D1.14`, `A1.03–A1.05`, `A4.01`)
  - `S5b` Builder Audience & Eligibility (`D2.01–D2.10`, `A1.08–A1.10`)
  - `S5c` Builder Structure (`D3.01–D3.15`)
  - `S5d` Builder Rules (`D4.01–D4.14`)
  - `S5e` Student Delivery APIs (`E1.01–E3.05` — **API contracts only; `apps/web` marked `Partial: web pending`**)
  - `S5f` Exam Operations (`F1.01–F2.09`, `A2.07–A2.08`, `I3.03`, `I3.06`, `I4.01–I4.07`, `I4.09`)
- **S6 — Evaluation, Results & Objections (split by module)**:
  - `S6a` Automated Evaluation (`H1.01–H1.15`, `C1.10–C1.11`, `B1.02` `msq` partial/negative; SQL/file `EXT` deferred)
  - `S6b` Manual Evaluation (`H2.01–H2.15`, `A2.09`, `A4.04`, `A4.07–A4.08`, `B2.01–B2.02`, `I4.10`)
  - `S6c` Results & Exports (`H3.01–H3.16`, `A1.02`, `A1.11`, `I3.09`, `I4.11`, `L1.08`)
  - `S6d` Objections & Keys (`H4.01–H4.08`; fee `EXT` Razorpay deferred)
- **S7 — Exam Security, Proctoring, Integrity & Incidents (split by module)**:
  - `S7a` Browser & Live Invigilation (`G1.05–G1.14`, `G5.02–G5.15`, `F1.10`, `F2.08`)
  - `S7b` Code & Written Integrity (`G6.01–G6.08`, `G7.01–G7.07`, `A4.05` — background AST/Winnowing)
  - `S7c` Unified Incidents & Appeals (`G8.01–G8.13`, `H3.11`, `I4.08`)
  - `S7d` Webcam & Audio ML (`G2.01–G2.19` — **deferred `EXT`**)
  - `S7e` Screen Control & SEB (`G3.01–G3.11`, `G4.01–G4.11` — **deferred `EXT`**)
- **S8 — Analytics & Placement (split by module)**:
  - `S8a` Student & Faculty Analytics (`A5.01–A5.08`, `J1.03–J1.11`, `J2.02`, `J2.06`, `C2.05–C2.07`, `I3.13`)
  - `S8b` Institution & Psychometrics (`J3.01–J3.10`, `J4.03–J4.07`)
  - `S8c` Placement Templates & Sections (`K1.01–K1.08`, `K2.01–K2.12`, `A3.01–A3.04`, `A3.07`)
  - `S8d` Placement Drives & Readiness (`K3.01–K3.11`, `K4.01–K4.09`, `A3.08`, `D2.09`)
- **S9 — Notifications, Integrations & Compliance**:
  - `S9a` Notifications (`I5.01–I5.10`; SMS/WhatsApp `EXT` deferred)
  - `S9b` Integrations & Compliance (`L1.01–L1.09`, `L2.01–L2.11`, `F2.09`, `G4.10`, `H2.14`; LMS/ERP/SIS/SSO/LTI `EXT` deferred)
- **S10 — AI Assistance (`EXT` — deferred)**: `G2.20`, `G7.05`, `H2.16–H2.18` (strictly drafts/evidence requiring human review).

---

## 7. Items Requiring Native Client, Paid Service, or External Account (Owner Decisions)

| Category | Checklist IDs | Needed | Current Repo State |
|---|---|---|---|
| **Native desktop client / OS control** | `G3.03–G3.05, G3.09, G4.01–G4.11` | Native locked-down client (Electron/Tauri/custom) and/or Safe Exam Browser (SEB) licence/config/signing certs for unauthorised apps, VM detection, cert pinning, OS shortcuts, remote desktop signals | **Absent** (no Electron/Tauri/SEB code or certs) |
| **Dedicated object storage (S3/R2/GCS)** | `B2.04–B2.12, B4.08, C1.13–C1.14, C1.16, G2.18–G2.19, G3.02, G3.10, H4.04, L2.06` | S3/R2/GCS bucket + signed URLs for uploads, video/audio, screen recordings, webcam snapshots, evidence | **Absent** (only Supabase public `certificates` bucket; snapshots in DB `bytea`) |
| **Video/Audio streaming & WebRTC** | `G2.19, G3.11, G5.02, G5.09, B2.09–B2.11` | LiveKit / Agora / mediasoup / Twilio Video or TURN server for live multiple webcam feeds, live screen view, room scan, viva recording | **Absent** |
| **Face/Vision/Audio ML models** | `G2.01–G2.17` | Client/server ML (MediaPipe/ONNX/AWS Rekognition/Azure Face) — note privacy/consent & human-review-only rule | **Absent** |
| **AI / LLM provider(s) & budget** | `G2.20, G7.05, H2.16–H2.18` | OpenRouter / OpenAI / Anthropic / Grok API keys + data-processing agreement (student submissions!) | **Wired in `apps/api`** (`ai-provider.service.ts`), absent in `campus-api` |
| **SMS gateway** | `I5.10` | MSG91 account + DLT-approved templates (or Twilio/SNS) | **Partial in `apps/api`** (OTP only via MSG91, not general notifications) |
| **WhatsApp Business API** | `I5.09` | Meta WhatsApp Cloud API business account, verified templates, webhook secret | **Partial in `apps/api`** (legacy strings; POST webhook lacks HMAC!) |
| **Email provider** | `I5.07` | Resend sending domain + API key | **Wired** in both APIs (needs consolidation + retry queue) |
| **Payment gateway (objection fees)** | `H4.05` | Razorpay merchant account + GST/refund flow for exam objection fees | **Wired in `apps/api`** for consumer plans only; absent in `campus-api` |
| **Judge0 CE (code & multi-lang sandbox)** | `B3.01–B3.04, B3.05–B3.11, H1.08–H1.12` | Hosted/self-hosted Judge0 CE (plus SQL/Linux/Git/headless browser sandbox containers for B3.05–B3.11) | **Wired** for JS/Py/Java/C++ only; no `Dockerfile`/Compose in `infra/` |
| **Enterprise SSO / IdP** | `L1.04` | SAML 2.0 / OIDC (WorkOS, Keycloak, Okta, Entra ID, Google Workspace, Supabase Enterprise SSO) | **Absent** (only Google/GitHub consumer OAuth in Supabase Auth) |
| **LMS / ERP / SIS / LTI partners** | `L1.01–L1.03, L1.07` | Target platforms/sandbox accounts (Moodle, Canvas, Blackboard, ERP/SIS) & LTI 1.3 keys | **Absent** |
| **Anti-plagiarism / citation external corpus** | `G7.03–G7.04` | Optional external web/paper corpus API (Crossref/Semantic Scholar/Turnitin-style) for source attribution & citation checks | **Absent** |
| **Redis + Worker host + Cron + Wildcard DNS/TLS + Sentry** | Infrastructure | Managed Redis, Docker host for workers, external cron caller, `*.<CAMPUS_BASE_DOMAIN>` TLS, Sentry DSN activation | Partially wired (`ci.yml` uses Redis 7; Sentry never initialized) |

---

## 8. Reference Behaviour to Study (Mapped to Slices)

- **PrairieLearn** → S1/S4/S6: immutable question variants/versioning, per-attempt snapshot grading, parameterized/equal-difficulty generation, deterministic server scoring, rubric assistance.
- **Moodle Quiz** → S4/S5/S6: question bank categories/approval/usage/discrimination stats (facility index, discriminative efficiency, KR-20/Cronbach's α), deferred/immediate feedback modes, sequential/free navigation, attempt overrides/extra time, regrade dry-run previews.
- **Safe Exam Browser (SEB)** → S7 (`G4`): `.seb` config keys, Browser Exam Key / Config Key header verification, allowed URL filter, per-exam encrypted config.
- **JPlag** → S7 (`G6`): AST/tokenized structural comparison with identifier/literal normalization, tiling/Greedy String Tiling or Winnowing, cross-batch clusters, false-positive suppression.
- **NeoPAT** → S8 (`K1–K4`): original company-style mock templates, multi-section timed aptitude+DSA+SQL placement pipelines, readiness profiles tied to courses/practice, drive shortlisting.
- **NTA Candidate Charter** → S5/S6 (`E1–E2, H3–H4`): question palette colors/legends, explicit instructions & bilingual selector, receipt/attempt ID, provisional answer key window, evidence-backed question objection + configurable fee + final key rescoring, PwD extra-time accommodations.

---

## 9. Next Step
**STOP and wait for owner approval.** Do not run migrations, rotate credentials, modify product code, or start S0 until the owner approves the audit, confirms priorities/deferrals, decides on external/native items, and (for any student UI changes) names the exact `apps/web` page(s).
