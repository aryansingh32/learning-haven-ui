# Project architecture (audit of the working tree)

Audited 2027-01-01 on `feat/assessment-platform` (99 commits ahead of `main`, plus about 150 uncommitted paths). This describes the code as it is on disk. No remote service was contacted, so nothing here says what is deployed.

Severity: **P0** exploitable or data-destroying now, **P1** must fix before release, **P2** should fix, **P3** cleanup.
**Confirmed** = read in code or reproduced locally. **Suspected** = inferred, not exercised.
`api/` = `apps/api/src/`, `campus-api/` = `apps/campus-api/src/`.

## 1. Applications and packages

| Path | What it is | Dev port |
|---|---|---|
| `apps/web` | Forge learner app and college students' pages (`/college`). React 18, Vite | 5173 |
| `apps/admin` | Forge staff panel: content, CMS, users, commerce, colleges | 5174 |
| `apps/api` | Forge API, Express, `/api`, with BullMQ workers in the same process | 5000 |
| `apps/campus` | College staff portal | 5175 |
| `apps/campus-api` | Campus API, Express, `/campus/v1` | 5100 |
| `packages/assessment-core` | Pure scoring, shuffle, roster, proctoring, analytics logic | - |
| `packages/judge` | Code harnesses, Judge0 client, non-production local runner, SQL sandbox | - |
| `packages/contracts`, `types`, `ui`, `config` | Shared types and UI | - |
| `infra/judge0`, `infra/sandbox` (untracked) | Judge0 hosting; Build Haven runner images | - |

## 2. Modules

- **Forge API** (`api/modules/`): `auth`, `learning` (courses, chapters, problems, judge, mock tests, notebook, and the new routes and Folio), `build-haven`, `apprenticeship`, `testseries`, `billing`, `plans`, `entitlements`, `admin`, `communication`, `github`, `execution`, `cms` (new, untracked), `core` (router, cron, analytics, cache).
- **Campus API** (`campus-api/routes/`): org and academic structure, roles, question bank and types, tests, exam builder, delivery, ops, evaluation, results, security, analytics (v1 and v2), placement, notifications, integrations, compliance, files, SEB, content, community, platform.
- Workers are imported by the API process (`api/app.ts:6-11`): email, verification, build-verification, monetization.

## 3. Communication

```mermaid
flowchart LR
  W[web] -->|/api, Bearer| A[Forge API]
  W -->|/campus/v1| C[Campus API]
  W -->|auth only| SA[Supabase Auth]
  AD[admin] -->|/api| A
  AD -->|/campus/v1 platform| C
  P[campus portal] -->|/campus/v1| C
  P -->|sign-in| A
  A -->|pg pool and service-role supabase-js| DB[(Supabase Postgres)]
  C -->|pg: asUser under RLS, asSystem| DB
  A --> R[(Redis / BullMQ)]
  A --> J[Judge0]
  C --> J
  A --> D[[Docker CLI on API host]]
  A --> H[[Learner code as a host process]]
  A --> X1[Razorpay, Resend, OpenAI or OpenRouter, GitHub]
  C --> X2[Resend, Supabase Storage]
```

The two APIs do not call each other. They share the database. Consequence: the Campus API cannot invalidate the Forge API cache (noted in HANDOFF, handled by not caching college lists).

## 4. Authentication and authorisation

```mermaid
sequenceDiagram
  participant B as Browser
  participant S as Supabase Auth
  participant F as Forge API
  participant C as Campus API
  participant DB as Postgres
  B->>S: sign in (web via supabase-js or the API)
  S-->>B: access and refresh token
  B->>F: Bearer token
  F->>F: local verify, session-revoked and ban checks
  F->>DB: service role / owner connection (RLS bypassed)
  B->>C: Bearer token
  C->>C: jose verify (JWKS or HS256), revocation, ban
  C->>DB: asUser: set role authenticated, RLS decides
  C->>DB: asSystem: after access is proven
```

- Forge API: `api/middleware/auth.ts` verifies locally, then falls back to `supabase.auth.getUser`. A `JWT_SECRET` fallback exists only when `NODE_ENV=development`. Admin routes are gated once at `api/modules/admin/routes/admin.ts:38`.
- Authorisation in the Forge API is entirely application code. RLS protects only direct PostgREST access with the public anon key, which ships in the web bundle.
- Campus API: `campus-api/auth.ts` and `campus-api/db.ts` (`asUser` / `asSystem`). API keys for integrations are stored as SHA-256 hashes (`campus-api/middleware/apiKeyAuth.ts`).

## 5. Data and request flow for the new work (uncommitted)

```mermaid
flowchart TD
  G[Guest or learner] --> RO[RouteOverviewPage]
  RO -->|GET /api/routes/:slug| RS[RoutesService]
  G -->|challenge run or submit| CS[ChaptersService]
  CS -->|step has evaluation spec| DS[runDeclarativeChallengeSandbox: host process]
  CS -->|challenge_id only| DK[runChapterChallengeSandbox: docker, no network]
  AD[Admin PageCMSStudio] -->|/api/admin/cms| CMS[cms_pages]
  W[web usePageCms] -->|/api/cms/pages| CMS
```

## 6. Integrations and infrastructure

- Supabase (Postgres, Auth, Storage bucket `campus-assessment-files`), Redis, Judge0, Razorpay, Resend, OpenAI/OpenRouter, GitHub OAuth and webhooks, WhatsApp.
- `compose.yaml` runs Redis only. No application Dockerfile or platform deploy config is tracked in git.
- CI: `.github/workflows/ci.yml` (package, API, web tests and builds), `db-tests.yml` (SQL suites, Campus integration), `codeql.yml`.
- Environment variable names are validated in `api/config/env.ts`; examples in each app's `.env.example`. Values were not read.

## 7. Weaknesses

### P0

1. **Learner code runs directly on the API host** (confirmed in code, not exploited).
   `api/modules/build-haven/sandboxRunner.ts:1067` (`runLocalSandboxCmd`) spawns `node`, `python3`, `java` or `go` with only a trimmed environment. No container, no user separation, no filesystem or network limits, no production guard. Call sites: `:1339`, `:1341`, `:1554`, `:1673`. Node's `vm` (`:1615`) is not a security boundary, and stdout mode does not use it.
   Reached from `POST /api/chapters/:id/challenge/run|submit` (`api/modules/learning/routes/chapters.ts:294,317` -> `services/chapters.service.ts:329`) for any signed-in learner when the step has an `evaluation` spec, and from Build Haven editor submit (`build-haven/service.ts:1101`). The process runs as the API user, so it can read the API's `.env` from disk and reach the database and Redis.
   `docs/security/SANDBOX_ISOLATION_RISKS.md` describes only the Docker runner and does not mention this path.
   Fix: run every language inside the hardened container or Judge0, and refuse in production otherwise.

### P1

2. **Four new tables are open to the anon key**, and Pattern Cards are publicly readable. See `DATABASE_AUDIT.md` D1 and D2.
3. **Docker CLI from the API process** (confirmed). The Docker runner needs daemon access on the API host, which is root-equivalent; build workers run in the same process (`api/app.ts:8`). Move runners to separate hosts.
4. **Code and schema must ship together** (confirmed). See `DATABASE_AUDIT.md` D4: saving chapter steps on a database without the new columns deletes the steps and then fails.

### P2

5. No endpoint-specific rate limit on chapter challenge run/submit (`chapters.ts:294,317`); only the global per-IP ceiling. Each call can hold a process for up to 45 s. Confirmed.
6. Reference solutions are returned on request with no attempt or pass check (`services/chapters.service.ts:229-270`, `void userId` at `:269`; route `chapters.ts:340`). Confirmed. Build Haven does gate them.
7. The Folio paywall fails open on errors (`api/modules/learning/routes/spellbook.ts:31`). Confirmed.
8. Route detail lists linked courses without a `visibility` filter (`services/routes.service.ts:176-182`), so a college-private course linked to a route would show its title and chapters. Confirmed in code; needs an admin to link one.
9. Workers, schedulers and several caches or limiters are in process (`campus-api/app.ts` `ipRateLimit`, both revocation caches), so limits and revocations are per instance. Confirmed.
10. No tracked deployment definition, so the production topology is not reproducible from the repo. Confirmed.

### P3

11. Two router entry points (`api/index.ts` and `api/app.ts`/`server.ts`); `index.ts` looks legacy. Suspected.
12. Many one-off scripts and logs at the `apps/api` root (`test-*.ts`, `scratch.js`, `migrations.sql`, `test_output.log`).
13. `docs/CONTEXT.md` and `docs/campus/HANDOFF.md` are stale: they stop around migration `20261106000001` / `20261105000001`, while the repo now has the `20261107`-`20261231` series; branch names and test counts are also old.
