# Admin panel audit (apps/admin against apps/api)

Date: 2027-01-01. Audited the working tree on `feat/assessment-platform`, including uncommitted changes.

**Method: static reading only.** Nothing was run, no test was executed and no service or database was contacted.
No item here is "verified". Schema claims come from `apps/api/supabase/migrations` and the dump
`tests/fixtures/public_schema_2026-10-08.sql`. Newer migrations or live drift could change them.
Reproduce each P0 and P1 on a disposable database before closing it.

Paths are relative to `apps/` (`api/` means `apps/api/src/`, `admin/` means `apps/admin/src/`).

## 1. Summary

The largest risks are money handling (withdrawal approval), a SQL injection, and problem authoring that
cannot match the database schema. Several screens save settings that learners never see, or see wrongly encoded.
Granular roles in the Permissions screen are not enforced anywhere.

Counts: 3 P0, 16 P1, 14 P2, 4 P3.

## 2. Capability table

Status: **OK** = the chain reads as complete; **Broken**; **Partial**; **Unchecked** = routes matched, deeper contract not read.

| Page | API | Server role | Validation | Reaches learner | Audit | Status |
|---|---|---|---|---|---|---|
| Mission Control | `/admin/dashboard`, `/admin/health` | admin; health super | n/a | n/a | n/a | Partial (P2-1, P2-2) |
| Analytics | `/admin/analytics` | admin | n/a | n/a | n/a | Broken (P1-5) |
| Users, User detail | `/admin/users*` | admin; role, XP, plan, cert grant super | zod mostly | ban/role yes; plan partial | two tables | Partial (P1-9, P1-10) |
| Security | `/admin/security/devices`, `/users/:id/devices` | admin | uuid | n/a (read) | n/a | OK |
| Permissions | `/admin/roles*` | super | none | not enforced | generic | Broken (P1-1) |
| Problems, editor | `/problems`, `/admin/problems*` | admin | none | cache partly cleared | yes | Broken (P0-3) |
| Categories, Patterns | `/categories`, `/admin/categories*`, `/patterns*` | admin | none | cache cleared | generic | OK (P2-8) |
| Courses, Roadmap builder | `/admin/courses*`, `/routes*`, `/spellbook*`, `/folio/access` | admin | partial | cache cleared | generic | OK (P2-8) |
| Chapters | `/admin/chapters*` | admin | field allow-list on update only | stale course cache | generic | Partial (P1-7, P2-3) |
| Tasks | `/admin/tasks/assign*` | admin | none | yes (`tasks` table) | generic | Unchecked |
| Content import | `/admin/content/*` | admin | in service | Unchecked | generic | Unchecked |
| Test series (4 pages) | `/admin/test-series/*` | admin | zod, strict | Unchecked | generic | Routes match |
| Apprenticeship (9 pages) | `/v1/apprenticeship/admin/*` | admin | partial | Unchecked | **none** | Partial (P0-2, P1-11, P2-4) |
| Build challenges (2 pages) | `/v1/build/admin/*` | admin | none on admin routes | Unchecked | **none** | Partial (P1-11) |
| Colleges | campus API `/platform/*` | `campus.is_platform_admin()` | not read | Unchecked | reset and modules only seen | Unchecked |
| Referrals | `/admin/referrals/*` | admin | custom codes and config validated | config yes | generic | Broken stats (P1-6) |
| Feedback | `/admin/feedback*` | admin | none | n/a | generic | Broken (P1-4) |
| Communications | `/admin/communication/*` | admin read, super write | array check only | templates unused | generic | Broken (P2-5) |
| Certificates and templates | `/admin/certificates*`, `/certificate-templates*` | list/templates admin; revoke super | zod | revoke yes | gaps | Partial (P2-6) |
| Plans | `/admin/commerce/v2/plans*` | write super | none | yes (`public.plans`) | generic | Partial (P2-9) |
| Coupons | `/admin/coupons*` | write super | zod | yes | generic | OK (bypass: P1-2) |
| Bundles | `/admin/bundles*` | **admin** | zod | Unchecked | delete not logged | Partial (P1-2, P2-6) |
| Revenue | `/admin/analytics/revenue` | admin | n/a | n/a | n/a | Partial (P2-2) |
| Withdrawals | `/admin/withdrawals*` | **admin** | action only | broken | partial | Broken (P0-1) |
| Control centre | `/admin/control/*` | system super; flags and announcements admin | zod | yes (cache invalidated) | generic | OK (P1-2) |
| Operations | `/admin/ops/*` | read admin, actions super | partial | n/a | generic | OK |
| System health | `/admin/health` | super | n/a | n/a | n/a | OK for super |
| CMS and appearance, Landing CMS, Gamification, Settings | `/admin/settings` | write super | none | mis-encoded | generic | Broken (P1-3) |
| Page CMS Studio | `/admin/cms/pages*` | admin | minimal | yes, about 60 s (server 180 s cache is cleared) | generic | Partial (P2-7) |
| AI config | `/admin/ai/config` | admin; keys super | partial | yes (`ai.service`) | generic, redacted | OK (P1-2) |
| Leaderboard config | `/admin/leaderboard/config` | admin | none | **no** | generic | Broken (P1-12) |
| Experiments | `/admin/experiments` | none | none | none | none | Missing (P2-5) |
| Network monitor | `/analytics/network`, `/retention` | admin | none | none | none | Broken (P1-13) |
| Audit logs | `/admin/logs` | admin | none | n/a | n/a | Partial (P1-10) |
| Login | `/auth/signin`, `/users/me` | role checked client and server | yes | n/a | n/a | OK |

## 3. Role matrix

Roles are `users.role`: `user`, `admin`, `super_admin`. `/api/admin/*` runs `authenticateUser, requireAdmin, adminLogging`
(`api/modules/admin/routes/admin.ts:38`). No `user` can reach an admin route that I read.

| Action | admin | super_admin | Note |
|---|---|---|---|
| Read all admin data, including learner PII and payout details | yes | yes | |
| Suspend/restore learners, CSV export | yes | yes | staff accounts are protected |
| Change roles, adjust XP, override plan, grant certificate | no | yes | |
| Content CRUD (problems, courses, chapters, tests, CMS pages, apprenticeship, build) | yes | yes | |
| Bundles (including price), certificate templates | yes | yes | P1-2 |
| Legacy plans and coupons, v2 plan writes | no | yes | |
| v2 coupon create/toggle, influencer codes, referral review | **yes** | yes | P1-2 |
| Custom referral codes and reward config, referral verify/reject | **yes** | yes | money, P1-2 |
| Approve/reject withdrawal (legacy route, used by UI) | **yes** | yes | v2 route requires super |
| Settings write, communication templates, revoke certificate, roles | no | yes | |
| AI config (model, prompt, limits) / API keys | yes / no | yes / yes | |
| Feature flags, module kill switches, announcements | **yes** | yes | P1-2 |
| Maintenance, sign-ups, queue actions, test email | no | yes | |

The UI does not hide super-only actions from `admin` (only `admin/pages/Users.tsx:42` checks the role), so admins
get 403 errors on Plans, Coupons, Settings, CMS, Gamification, the dashboard health card and others (P2-10).

## 4. Defects

### P0

**P0-1. Withdrawal approval reports success but changes nothing; a later reject can refund money already paid.**
`api/modules/admin/services/admin.service.ts:490` writes `status: 'approved'`. The `withdrawal_status` enum is
`pending, processing, completed, failed, rejected` (migration `20260606100004`, line 10). The Supabase `error` is ignored,
so the API returns "approved successfully" and writes an audit entry while the row stays `pending`. An admin who has
paid over UPI can then reject it, and `:496-503` credits the wallet again.
Reject is also not atomic: the read of status, the wallet read-add-write and the status update are separate calls, so two
concurrent rejects can refund twice. The UI's notes are discarded (`admin/pages/Withdrawals.tsx:26`).
Fix: one transaction with `SELECT ... FOR UPDATE` (as in `admin-commerce.v2.service.ts:241-258`), status
`completed`/`rejected`, require a UPI transaction id on approval, store the note, require super_admin, and delete the
duplicate v2 route or make the UI use it. Check live data for paid-but-pending rows.

**P0-2. SQL injection in apprenticeship analytics.**
`api/modules/apprenticeship/admin.service.ts:133,152,168` interpolate `programId` into SQL. It is the raw query string
(`programs.controller.ts:487`). The queries run through `pool.query` without parameters, which permits stacked statements
on the server's database connection. Needs an admin token. Fix: validate as UUID and bind `$1`.

**P0-3. The problem editor cannot create or save problems, and cannot load one for editing.**
- `admin/pages/ProblemEditor.tsx:64-65` sends `test_cases` and `code_templates`. `public.problems` has neither column
  (test cases live in `problem_test_cases`), and `admin.service.ts:249,255` passes the body straight to insert/update.
- `ProblemEditor.tsx:143-145` sends `Easy/Medium/Hard`. The check constraint allows only `easy/medium/hard`.
- Edit mode calls `getProblem(id)` with a UUID (`:40`, from `Problems.tsx:155`), but `/problems/:slug` filters by slug only
  (`api/modules/learning/services/problems.service.ts:225`). The response also omits `category_id` and test cases.

Fix: add `GET /admin/problems/:id`, a zod schema with a column allow-list, and write test cases to `problem_test_cases`
in one transaction. Lower-case difficulty.

### P1

**P1-1. Permissions are decorative.** `admin_permissions` and `admin_roles` are never read by any middleware, and nothing
assigns `users.admin_role_id`. Every `admin` keeps full access whatever the screen shows.
`api/modules/admin/services/admin-permissions.service.ts:59` also upserts unvalidated input.
Fix: enforce a `requirePermission(resource, action)` middleware and add role assignment, or remove the page.

**P1-2. Money and platform controls are open to any admin.** `admin.ts:240, 257-264, 362, 460-478`,
`admin-commerce.v2.ts` (coupon create/toggle, referral review, influencer code), and `control.ts` flag and
announcement routes lack `requireSuperAdmin`. v2 coupon creation bypasses the super-only rule on `/admin/coupons` and
skips its validation. Fix: add `requireSuperAdmin` or P1-1 permissions; remove unused v2 routes.

**P1-3. Settings are stored as JSON strings, so learner-facing configuration is misread.**
`admin.controller.ts:555` (also `:605`, `:937`) calls `JSON.stringify(value)` on a value going into a `jsonb` column
through supabase-js, which encodes it again. The admin screens decode it (`:526`), but
`auth/controllers/settings.controller.ts:48` returns the raw value. Expected effects:
- `catalog_layout` arrives as a string, so Landing Page CMS edits do not show in the catalogue.
- `gamification_config`: `achievements.service.ts:39` ignores it and `gamification.service.ts:27` spreads characters.
- `hero_title` and similar strings carry literal quotes; `trending_categories` fails the array check in `SiteConfigContext`.

Fix: pass the value unstringified, migrate existing double-encoded rows, and add a round-trip test
(admin PUT, then public GET).

**P1-4. Feedback status changes mostly fail.** `admin/pages/Feedback.tsx:100-101` offers `pending` and `reviewed`.
The constraint allows `new, read, in_progress, resolved, dismissed`. The body also goes unvalidated into `update`
(`feedback.service.ts:99`). Fix: align the options and validate with zod.

**P1-5. The Analytics page shows zeros.** `admin/pages/Analytics.tsx:66-141` reads `user_growth`, `total_submissions`,
`avg_completion`, `easy_count`, `categories`. The API returns `active_users, revenue, growth, engagement`
(`admin.controller.ts:715-760`). DAU/MAU there also count submission rows, not distinct users.
Fix: agree one response type and use `count(distinct user_id)`.

**P1-6. Referral statistics query a column that no longer exists.** `admin.controller.ts:630` selects `paid_amount`;
the rebuilt `referrals` table lacks it, so the request should return 500 and the cards show 0. `paid` is not a value of
`referral_status` either. Fix: compute from `earned_amount`, `credited_at` and `withdrawals`.

**P1-7. Saving chapter steps can destroy them.** `admin-chapters.service.ts:143-146` deletes all steps, then inserts
through a separate client with no transaction or input validation. A bad step leaves the chapter empty.
`delete` at `:110-111` has the same pattern, and `upsertContent` (`:122`) accepts any column from the body.
Fix: zod schemas and one `pg` transaction.

**P1-8. Legacy plan endpoints target a dropped table.** `plans_config` is dropped by migration `20260606100001:14`.
`/admin/plans*` (`admin.controller.ts:456-510`), `admin-commerce.service.ts:53-86` and the public `/payments/plans`
all use it. The admin UI uses v2; `apps/web/src/services/commerce.service.ts:112` still defines a hook on the dead
endpoint (no caller found). Fix: delete the legacy routes, `plans.service.ts` and the hook.

**P1-9. Plan override only half applies.** `admin.ts:606-652` updates `users.current_plan`. Course access reads that
column (`courseAccess.service.ts:34`), but entitlements derive the plan from `subscriptions`
(`entitlements/access.service.ts:172`). The learner gets courses but not the plan's other limits, and no expiry is set.
Fix: create or cancel an admin-granted subscription and derive `current_plan` from it.

**P1-10. The audit trail is split and partly invisible.** The Audit Logs page reads `admin_logs`. Ban, bulk role,
export, XP and plan override detail goes to `admin_audit_logs`, which no screen reads. `createAuditLog`
(`admin.service.ts:322-335`) keeps only `resource_type/resource_id/old_value/new_value`, so role change, withdrawal and
problem entries lose their target and detail. `ip_address` is null there. Fix: one table, one helper, actor, target,
before and after.

**P1-11. No audit logging for apprenticeship and build admin.** `apprenticeship/routes.ts:63` and
`build-haven/routes.ts:93` apply auth and role only. Manual stage passes, submission reviews with XP bonus, hard
deletes, coupons and program changes leave no admin record. Fix: add `adminLogging` (it assumes `/api/admin/...` path
positions, so adjust resource parsing).

**P1-12. Leaderboard configuration has no effect.** `leaderboard_visible_count` is read only by its own admin endpoint.
Fix: apply it in the leaderboard services or remove the page.

**P1-13. Retention policy is a fake success.** `core/controllers/analytics.controller.ts:103-107` returns
`success: true` and stores nothing (`admin/pages/NetworkMonitoring.tsx:19`). Admins will believe data is being purged.
Fix: persist it and run a job, or remove the control.

**P1-14. Mass assignment on content writes.** Problems (`admin.service.ts:249`), categories and patterns
(`categories.service.ts:106,130,173`), courses (`courses.service.ts:260`), apprenticeship coupons
(`programs.controller.ts:507,517`), build challenges (`build-haven/controller.ts:121,131`) pass the request body into
the write with no or little filtering. Fix: strict zod schemas per route.

**P1-15. No protection for the last super admin.** `admin.ts:89` with `admin.service.ts` `updateUserRole` allows
self-demotion, including of the only super admin. The single-role route also has no uuid check. Fix: refuse self-change
and last-super removal, as the bulk action already refuses self-change.

**P1-16. Certificate grant replaces the existing verification code.** `admin.ts:673-690` overwrites
`verification_code` for a learner and topic that already have a certificate, so previously shared verification links
stop working. The grant also has only the generic log entry. Fix: keep the code when re-validating and record the reason.

### P2

1. Dashboard health card calls a super-only route (`admin/pages/Dashboard.tsx:74`), so admins always see an error.
2. Totals summed from unpaginated supabase selects are capped by PostgREST (1,000 rows by default): dashboard revenue
   (`admin.service.ts:20`), 30-day revenue, referral stats, role user counts. Dashboard sums `amount` while Revenue sums
   `final_amount`, so the two can disagree. MRR, ARR, churn, LTV and others are constants (`admin-commerce.service.ts:218`).
   Apprenticeship revenue is hard-coded 0 (`apprenticeship/admin.service.ts:49`).
3. Chapter changes delete `courses:list:true/false` (`admin-chapters.service.ts:66` and others), but the live key is
   `courses:list:v2:*`. Use `delPattern('courses:*')`. Problem edits likewise clear `problems:*` but not `problem:<slug>:*`.
4. Apprenticeship student search filters only the newest 100 enrolments (`apprenticeship/admin.service.ts:67`); no pagination.
5. Dead features presented as working: Experiments has no route and swallows the 404 (`Experiments.tsx:27`);
   communication send returns 501 (`admin.ts:754`) and saved templates are used by nothing; apprenticeship broadcast
   returns 501.
6. `adminLogging` hooks `res.send`; `204 .end()` responses (bundle and template deletes, `admin.ts:427,476`) are not logged.
   Hook `res.on('finish')`.
7. Page CMS: `is_enabled` is returned by the hook but no web page uses it; custom pages have no learner renderer;
   content has no schema.
8. Delete flows for courses and categories are multi-call with no dependency check or soft delete
   (`courses.service.ts:291-313`); a mistake is unrecoverable.
9. Plans: removing an entitlement in the editor does not delete it (upsert only); slug edits are silently ignored.
10. UI does not reflect roles (section 3).
11. Settings page: removing a key is a no-op on the server (`Settings.tsx:98`); `allow_signups` is not the key the server
    reads (`signup_enabled`); several listed keys have no consumer I found.
12. Withdrawals list always requests `pending` with no filter or search, so processed history is not visible.
13. Flagged referrals have endpoints and a service (`referrals.service.ts`) but no screen; there is no refund or order
    screen or route although `commerce.admin.service.ts:142-146` calls `/admin/orders*` (unused by any page).
14. Bulk "assign to all" creates a task for every user with no confirmation on the server, batching or idempotency
    (`tasks.service.ts:237`). The select is also subject to the 1,000-row cap.

Related learner-side risk seen while tracing: `billing/services/referrals.service.ts:362-400` requests a withdrawal and
debits the wallet without a transaction (the v2 service does it correctly). Treat as P1 in the billing workstream.

### P3

1. `/admin/commerce/v2/referrals/suspicious` selects `users.first_name`, which does not exist. No UI calls it.
2. `getWithdrawals` relies on two failing queries before the fallback (`admin.service.ts:397-455`).
3. Duplicate controllers and routes (`AdminController.listUsers`, `toggleUserBan`, legacy plan handlers) are unreachable or redundant.
4. Problems pager infers the last page from `length < 10` (`Problems.tsx:198`) although the API returns pagination totals.

## 5. Suggested order

1. P0-1 (then reconcile live withdrawals), P0-2, P0-3.
2. P1-3 with data migration, P1-2, P1-15, P1-7.
3. P1-10 and P1-11 (one audit path), then P1-1.
4. Contract fixes (P1-4, P1-5, P1-6) with a shared response type or API contract tests.

## 6. Not covered

- Runtime behaviour, live schema and live data.
- Field-level contracts for apprenticeship, build challenges, test series, content import, colleges and tasks.
- Campus API platform validation and database audit triggers.
- Whether changes from those unchecked pages reach the learner app.
