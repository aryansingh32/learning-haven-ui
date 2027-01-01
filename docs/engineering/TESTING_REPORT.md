# Testing report: baseline of the uncommitted working tree

Date: 2027-01-01. Branch `feat/assessment-platform`, HEAD `28a6638`, plus about 150 uncommitted or untracked files.
No source was changed. Node 20.20.2, pnpm 9.0.0, each package's own `tsc`.

## How it was run (isolation)

- Everything ran in a **copy** of `apps/`, `packages/`, `tests/` and `node_modules` under
  `/tmp/claude-1000/s/236560073403/scratchpad/tree`, with every `.env*` file left out. `apps/api/.env` and
  `apps/campus-api/.env` hold real-looking service keys and would otherwise be loaded by `dotenv`.
- Each command ran in a network namespace with loopback only (`unshare -n`), so nothing could reach Supabase, Redis,
  Razorpay, Resend, OpenAI or GitHub.
- Database work used a new local Postgres 17 cluster on `127.0.0.1:54329`, stopped afterwards.
- Build output went to `.../scratchpad/build`. Logs are in `.../scratchpad/logs`.
- HEAD comparison: `git archive HEAD` extracted into `.../scratchpad/tree/head` (no checkout).

## Summary

| Check | Result |
|---|---|
| Type check: api, campus-api, admin, campus, assessment-core, judge, web `tsconfig.node` | pass, 0 errors |
| Type check: web `tsconfig.app.json` | **fail** (TS2786/TS2322 noise, plus 120 other errors) |
| Build: assessment-core, judge, contracts, api, campus-api, web, admin, campus | 8/8 pass |
| Lint: admin | **fail**, 414 errors, 4 warnings (77 of 116 files have errors) |
| Lint: web | **fail**, 341 errors, 57 warnings (71 of 334 files have errors) |
| Lint: contracts | **cannot run** (no `eslint.config.js`) |
| Lint: api, campus-api, campus, assessment-core, judge | no lint script |
| depcruise | **fail**, 12 errors (all `no-circular`), 95 warnings |
| Tests: assessment-core | 158/158 pass (16 suites) |
| Tests: judge | 35/35 pass (3 suites) |
| Tests: api | **352 pass, 6 fail, 8 skipped** of 366 (34/38 suites) |
| Tests: campus-api (real local Postgres) | 255/255 pass (19 suites) |
| Tests: web (includes `tests/frontend`) | **92 pass, 3 fail** of 95 (14/16 files), 2 uncaught exceptions |
| SQL suites + replay (`scripts/test-db.sh`) | pass: 43 suites and 3 replay suites |

HEAD for comparison: web tests 79/79 pass (14 files). The four failing api suites, run alone at HEAD: 33 pass, 5 fail
(the auth failures below). Web non-noise type errors at HEAD: 133.

CI (`.github/workflows/ci.yml`) would fail on this tree at the api and web test steps. CI does not type check the web
app or run any lint, which is why the crashes below are not caught by a type or lint gate.

## Failures and root causes

### A. Runtime crashes introduced by uncommitted changes (highest priority)

Line numbers are in the working tree.

1. `apps/web/src/pages/BuildWorkspacePage.tsx:519`: `useMemo` runs after the early returns at lines 299 and 312.
   React throws "Rendered more hooks than during the previous render" once the workspace loads. This causes both
   failures in `tests/frontend/BuildWorkspacePage.test.tsx` (lines 99 and 122), which passed at HEAD.
2. `apps/web/src/pages/testseries/CBTTestPage.tsx:287`: `useState(paletteOpen)` comes after the early returns at lines
   151, 154, 203 and 237. By the same rule, moving from intro to the running exam should crash the page. Found by lint
   and reading the code; no test covers this page, and it was not reproduced in a browser.
3. `apps/web/src/pages/campus/MyCollegeLayout.tsx:193`: `usePageCms` is called after the early returns at lines
   150-174. It should crash when `me` goes from loading to a non-student result. Found the same way; not reproduced.
4. `apps/web/src/features/learning/components/SpellbookDrawer.tsx:134` and `:337`: `navigate` is used but never
   declared (`useNavigate` is imported at line 2 and not called). Clicking either control throws `ReferenceError`
   (TS2552).

### B. api tests

- 5 failures, **present at HEAD as well**: `payments.v2.test.ts:163,180,195`, `referrals.v2.test.ts:217`,
  `entitlements.test.ts:265`. All expect 2xx/403 and get 401. The helper `authHeaders`
  (`apps/api/src/__tests__/setup.ts`) sends `test-token-<id>`, but `authenticateUser` now rejects anything that is not
  JWT-shaped (`apps/api/src/middleware/auth.ts:61`) before reaching the mocked `supabase.auth.getUser`. The tests are
  stale; the payment, referral and entitlement endpoint assertions are therefore not being checked at all.
- 1 flaky: `problemJudge.test.ts:99` (Java harness) returned "Compilation Error" in the full parallel run and passed
  11/11 run alone. Likely a local `javac` timeout or resource limit under load; not confirmed.
- 8 skipped: the "real browser" cases in `vibeVerifier.test.ts`.
- Jest also reports a worker that did not exit cleanly (leaked handle or timer).

### C. web tests

- 2 deterministic failures: item A1.
- 1 flaky: `apps/web/src/pages/RouteAndWorkspace.test.tsx:190` exceeded the 5 s timeout in the full run and passed when
  rerun with only the two affected files.

### D. web type errors (`tsc --noEmit -p tsconfig.app.json`)

- Totals: 1586 TS2786 and 67 TS2322 are mostly the known noise (two `@types/react` majors, 18 and 19, in one
  workspace). 120 other errors remain.
- New compared with HEAD: `SpellbookDrawer.tsx` (A4); `BuildWorkspacePage.tsx` (`solution_files`, `test_command`,
  `success_criteria`, `acceptance_contract` missing from the declared types); `BuildStageSidebar.tsx` (`build_mode`);
  `useCatalogSettings.ts:9` (`catalog_layout`); two type errors inside the new test files. The working tree also
  removes more errors than it adds (`SiteConfigContext.tsx`, parts of the Build pages).
- Real defects that predate the changes:
  - `pages/ReferralsPage.tsx:43`: `useApiMutation` takes a function (`hooks/useApi*.ts:16`) but is given
    `'/referrals/withdraw', 'post'`. Withdrawal cannot work.
  - `pages/WorkspacePage.tsx:155,159`: Supabase `channel.on('broadcast', ...)` is called with two arguments; the
    callback sits where the filter belongs, so live verification updates are not handled.
- Many of the rest are "property does not exist on `unknown` / `AxiosResponse`" typing gaps around the API client.
  They were not checked one by one.

### E. Lint

- admin: 351 `no-explicit-any`, 26 `set-state-in-effect`, 26 `no-unused-vars`, 7 `only-export-components`, 4 other.
- web: 331 `no-explicit-any`, 3 `rules-of-hooks` (A1-A3), the rest minor.
- contracts: the `lint` script exists but there is no ESLint 9 config, so `pnpm lint` fails there.

### F. depcruise

12 `no-circular` errors, mostly around `apps/api/src/middleware/auth.ts`, `config/redis.ts` -> `config/logger.ts` ->
`middleware/adminLogging.ts`, and `apps/campus-api/src/controls.ts` <-> `services/attempts.ts`. Not a CI gate.

### Build notes

- All builds pass. The web build prints Tailwind "ambiguous class" warnings for `data-[state=...]:duration-[...]`.
- `packages/assessment-core/dist` in the working tree contains `seb.js` / `seb.d.ts` with no matching source. It is
  stale output; a clean install would not produce it.
- `vite build` does not type check, so a passing web build says nothing about section D.

## Coverage gaps

- **No tests at all:** `apps/admin`, `apps/campus`, `packages/contracts`, `packages/ui`.
- **New files that no test imports:** `apps/api/src/modules/cms/cms.routes.ts` (HTTP and auth layer of the CMS),
  `modules/learning/routes/routes.ts`, `apps/admin/src/pages/PageCMSStudio.tsx`,
  `apps/admin/src/components/challenges/ModularSplitChallengeBuilder.tsx`, `apps/web/src/components/GuestAwareLayout.tsx`,
  `features/learning/components/ProgressOrbsRail.tsx`, `RouteSteppingPath.tsx` (about 1750 lines).
- **Thinly covered** (imported by one or two test files; no percentage measured): `build-haven/sandboxRunner.ts`
  (about 2000 lines, runs untrusted code), `learning/services/routes.service.ts` (about 1100 lines),
  `ChallengeSplitWorkspace.tsx` (about 2260 lines).
- **Database:** none of the SQL suites mentions the new `20261230*` / `20261231*` tables by route-node or page-CMS
  names (text search). The migrations apply cleanly on the disposable database, but their RLS policies have no
  dedicated checks.
- No coverage percentages were collected. `jest.config.ts` in api sets thresholds that CI never runs.

## Not run

- `pnpm audit` and the gitleaks scan: need network access.
- `tests/backend/*`, `apps/api/load-tests`, and the ad-hoc `apps/api/test-*.ts` scripts: they are written to talk to
  running or remote services.
- Browser end-to-end checks (`docs/campus/LOCAL_E2E.md`).
- The migrations were not compared with or applied to the live database.

## Reproduce

```bash
pnpm --filter @repo/assessment-core test && pnpm --filter @repo/judge test
(cd apps/api && ./node_modules/.bin/jest --ci)          # with .env moved aside or overridden
(cd apps/web && ./node_modules/.bin/vitest run)
(cd apps/web && ./node_modules/.bin/tsc --noEmit -p tsconfig.app.json)
(cd apps/web && ./node_modules/.bin/eslint .)           # same in apps/admin
TEST_DATABASE_URL=postgresql://postgres@127.0.0.1:54329/postgres bash apps/api/scripts/test-db.sh
(cd apps/campus-api && TEST_DATABASE_URL=... ./node_modules/.bin/jest --runInBand)
```

## After fixes

Re-run of the whole baseline on the working tree after the seven fix agents finished. Same isolation: a fresh copy with
no `.env*` files, loopback-only network, a new disposable Postgres 17, each package's own tools. No source changed, and
no source file was modified during the run. Logs: `/tmp/claude-1000/s/236560073403/scratchpad/run2/logs`.

| Check | Before | After |
|---|---|---|
| Builds | 8/8 pass | 8/8 pass |
| Type checks other than web app | all pass | all pass |
| Web type errors, total | 1773 lines | 1761 lines |
| Web type errors excluding TS2786/TS2322 | 120 | 105 |
| Tests: assessment-core | 158/158 | 158/158 |
| Tests: judge | 35/35 | 37/37 |
| Tests: api | 352 pass, 6 fail, 8 skipped (366) | 397 pass, 5 fail, 15 skipped (417) |
| Tests: admin panel with database (`ADMIN_TEST_DB_URL`) | did not exist | 26/26 |
| Tests: campus-api | 255/255 | 267/267 |
| Tests: web | 92 pass, 3 fail (95) | 109/109 (19 files) |
| SQL suites + replay | 43 + 3 pass | 47 + 3 pass |
| Lint: admin (errors / warnings) | 414 / 4 | 411 / 4 |
| Lint: web (errors / warnings) | 341 / 57 | 337 / 57 |
| `react-hooks/rules-of-hooks` errors | 3 | 0 |
| Lint: contracts | no config | no config |
| depcruise (errors / warnings) | 12 / 95 | 12 / 96 |

The 15 skipped api tests are 8 "real browser" cases in `vibeVerifier.test.ts` and the 7 admin database cases, which
pass in the separate `ADMIN_TEST_DB_URL` run.

### Remaining failures

**Pre-existing (same in the first run, and at HEAD):**

- 5 api tests: `payments.v2.test.ts` (3), `referrals.v2.test.ts` (1), `entitlements.test.ts` (1). All receive 401
  because `authHeaders` in `src/__tests__/setup.ts` sends a non-JWT token that `middleware/auth.ts` rejects. CI's api
  test step still fails.
- Web type errors: every remaining non-noise error was present before (set comparison by file, code and message).
  `pages/ReferralsPage.tsx:43` (withdrawal passes a URL where a function is expected) is **still broken**.
- Lint, depcruise `no-circular` errors, and the missing ESLint config in contracts.
- Jest still reports a worker that did not exit cleanly.

**Introduced by the fixes (minor, no failing test or build):**

- 4 new TS2786 lines, all in the new `apps/web/src/test/draftSafety.test.tsx` (the known duplicate React types noise).
- 1 new `no-explicit-any` in `apps/web/src/pages/ResumePage.tsx` (the total still fell).
- 1 more depcruise warning (no new error).

**Resolved:** the four crash findings in section A, the two deterministic web test failures, and the Supabase realtime
type errors in `WorkspacePage.tsx`. The two flaky tests passed in this run; one pass does not show they are fixed.
The section A fixes are confirmed by lint, type check and (for the build workspace) tests; the exam and college pages
were still not exercised in a browser.

### Change sanity check against `refs/backup/pre-audit-2027-01-01`

Compared through a temporary index, because a plain `git diff <ref>` wrongly lists untracked files as deleted.

- One file deleted: `apps/admin/src/services/plans.service.ts` (nothing imports it; admin builds).
- Test edits are additive: an opt-in `FORGE_ALLOW_LOCAL_CODE_EXEC=true` in five test files and the campus setup, a
  `program_id` added to two mock enrollments, and one `set_config` line in `w9_results_objections.sql`. No deleted or
  skipped tests and no weakened assertions.
- `20261231000200_forge_route_nodes_and_banners.sql` lost about 214 lines of seed data, which now lives in
  `20270101000100_forge_routes_security_and_seed.sql`. This assumes the former was never applied to a real database.
- `apps/api/test-db.js` and `test-db.ts` had a hardcoded OpenRouter API key, now removed from the working
  tree. It is still committed at HEAD (`git grep` finds it in both files), so it should be revoked and rotated.
- No sign of damage from the scratchpad collision: everything builds and type checks as above.
