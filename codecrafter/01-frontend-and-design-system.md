# 01 — Frontend Architecture, Runtime Internals & Design System

## 1. Framework, Build & Hydration Pipeline

CodeCrafters' web application (`https://app.codecrafters.io`) is built on **Ember.js** compiled with **Embroider + Webpack** (`window.webpackChunkcodecrafters_frontend`, 1,415 Webpack modules observed in live session, 335 non-component Ember modules) and rendered with **FastBoot SSR**.

### Build & Environment Configuration
Extracted from `<meta name="codecrafters-frontend/config/environment">`:
- `modulePrefix`: `"codecrafters-frontend"`
- `environment`: `"production"`, `locationType`: `"history"`
- `APP.version`: `"0.0.3+d1b5b49a"`, `x.version`: `"48.0.d1b5b49"`
- `x.backendUrl`: `"https://backend.codecrafters.io"`
- `x.canonicalBaseUrl`: `"https://app.codecrafters.io"`
- Integrations wired in config: Sentry (`@sentry/ember` `10.38.0`), PostHog (`1.336.4`, project token `phc_jCl1mm3XbnvyIUr4h54oORqWEqj37gxhZIOebREBwxb`, dead-click autocapture enabled, heatmaps enabled, DOM session recording disabled in `config.js`), HelpScout Beacon (`bb089ae9-a4ae-4114-8f7a-b660f6310158`), Vercel Analytics (`ehX1OJPdpDnKuVh8DcafZnNfEDz`), Stripe (`pk_live_*`), and Lobbyside (`lobbyside.com/widget.js`).

### FastBoot Shoebox SSR Hydration
- Server-rendered HTML responses (also visible in archived captures in `justforrefrence/`) embed a JSON:API payload inside `<script id="shoebox-application-serializer-data">` containing up to ~726–793 preloaded JSON:API records (`courses`, `course-extensions`, `course-stages`, `languages`, `leaderboards`, `course-language-configurations`).
- On boot in the browser (`routes/application`), Ember checks `!this.fastboot.isFastBoot`, pulls `SERIALIZER_SHOEBOX_IDENTIFIER`, and hydrates Ember Data (`this.store.pushPayload({ data })`) instantaneously before fetching user-specific state.

### Forced Version Skew Protection (`services/version-tracker` + `services/force-update`)
- Every **30 seconds** (`VERSION_CHECK_INTERVAL_SECONDS = 30`), `version-tracker` fetches `/version.txt` (`text/plain`).
- `currentVersionIsIncompatible` compares `major` version integers (`48` vs latest `major`); when incompatible, `services/force-update` redirects the user to `/update-required` so stale clients never send incompatible JSON:API payloads during a schema rollout.

---

## 2. Routing Architecture (48 Routes + Lazy Bundles)

The router (`codecrafters-frontend/router`) uses Embroider lazy route/engine loading (`_embroiderRouteBundles_`):

| Domain | Observed Route Paths |
| :--- | :--- |
| **Core Learning** | `/catalog`, `/tracks/:track_slug`, `/courses/:course_slug/overview`, `/courses/:course_slug` (`introduction`, `setup`, `stages/:stage_slug` -> `instructions` / `code-examples` / `concepts` / `screencasts`, `base-stages-completed`, `extension-completed/:extension_slug`, `completed`) |
| **Concepts & Practice** | `/concepts`, `/concepts/:concept_slug`, `/concepts/:concept_slug/admin`, `/collections/:concept_group_slug`, `/questions/:question_slug`, `/walkthroughs/:code_walkthrough_slug` |
| **Roadmap & Voting** | `/roadmap`, `/roadmap/course-ideas`, `/roadmap/course-extension-ideas`, `/challenges`, `/challenge-extensions`, `/vote` |
| **Social, Contests & Identity** | `/leaderboards/:language_slug`, `/users/:username`, `/contests`, `/contests/:contest_slug` |
| **Growth, Referrals & Affiliates** | `/join/:course_slug`, `/join-track/:track_slug`, `/r/:referral_link_slug`, `/refer`, `/partner`, `/welcome` |
| **Commerce, Teams, Gifts, Campus** | `/pay`, `/gifts/buy`, `/gifts/manage/:management_token`, `/gifts/redeem/:secret_token`, `/gifts/redeemed`, `/teams/create`, `/teams/pay`, `/teams/:team_id`, `/campus/:institution_slug`, `/perks/:slug` |
| **Settings, Ops & Future Tracks** | `/settings` (`profile`, `account`, `billing`), `/updates/:update_id`, `/stage-insights/:stage_slug`, `/buildpacks/:buildpack_id`, `/tester-versions/:tester_version_id`, `/code-examples/:code_example_id`, `/code-example-evaluators/:evaluator_slug`, `/tracks/ai-engineering` & `/tracks/production-engineering` *(staging-gated via `isStaging`)* |

---

## 3. Data Layer: JSON:API Adapters, Headers & Auth State

### `adapters/application`
- Speaks `application/vnd.api+json` over HTTPS (`fetch`).
- **Standard headers injected automatically**:
  - `x-session-token` (from `localStorage["cc-frontend:session_token_v1"]`)
  - `x-codecrafters-client-version` (`48.0.d1b5b49`)
  - `x-browser-url` (exact SPA URL for backend attribution/debugging)
  - `x-posthog-distinct-id` & `x-posthog-session-id`
  - `_fbp` (`x-meta-browser-id`), `_fbc` (`x-meta-click-id`), `_gcl_aw` (`x-google-click-id`)
- Normalized HTTP error mapping: `401 -> UnauthorizedError`, `403 -> ForbiddenError`, `404 -> NotFoundError`, `409 -> ConflictError`, `422 -> InvalidError`, `5xx -> ServerError`.

### LocalStorage State Keys & Auth
- OAuth initiation: `https://backend.codecrafters.io/login?next=<encodedUrl>` -> GitHub OAuth -> callback to `https://app.codecrafters.io/logged-in?session_token=<token>&next=<url>`.
- Token persistence: `localStorage["cc-frontend:session_token_v1"]`, paired with `current_user_cache_v1` (`{ user_id, username }`), `preferred-language-leaderboard-v1` (top 3 cached slugs refreshed every 6 hours), and `leaderboard-team-selection-v1`.
- Notice `serializers/repository` explicitly strips `attributes["clone-url"]` before `PATCH`/`POST` mutations (`delete e.data.attributes["clone-url"]`).

---

## 4. Realtime Synchronization & Asynchronous State Machine

CodeCrafters separates **lightweight WebSocket signaling** from **reliable HTTP state/cursor fetches**:

### WebSocket ActionCable (`wss://backend.codecrafters.io/cable?session_token=<token>`)
Subprotocols: `["actioncable-v1-json", "actioncable-unsupported"]`.  
Includes `ConnectionMonitor` (`staleThreshold = 6s`, backoff rate `0.15`, auto-reopen on `document.visibilitychange === "visible"`).

1. **`RepositoryChannel` (`{ repository_id }`)**
   - Subscribed on `/courses/:course_slug` by controller `pollRepositoryTask` (Ember Concurrency `{ keepLatest: true }`).
   - Triggers full repository state refresh (`RepositoryPoller.doPoll()` -> `GET /api/v1/repositories?course_id=...&include=...21 relations...`) whenever `ping`, Git push, submission status change, or GitHub sync completes.
2. **`LogstreamChannel` (`{ logstream_id }`) — Signal + Cursor Pull Pattern**
   - Implemented in [utils/logstream](file:///home/unknown/Desktop/projects/learning-haven-ui/codecrafter/dom/05-ember-internals-methods.json): ActionCable does **not** carry raw terminal bytes over WebSocket frames!
   - Instead, `onConnect` and `onData` trigger `pollTask.perform()` (`{ keepLatest: true }`), calling:
     `GET /api/v1/logstreams/:logstream_id/poll?cursor=<nextCursor>`
   - Each response appends `{ content, next_cursor }`. When `next_cursor === null`, `isTerminated = true` and the socket unsubscribes cleanly.
3. **`CourseLeaderboardChannel` (`{ course_id }`)**
   - Drives live updates to rank/completions in the right-hand course leaderboard sidebar.
4. **`CourseTesterVersionChannel` (`{ course_tester_version_id }`)**
   - Pushes live provisioning updates for test runner Docker image builds (`provisioned-test-runners-count`).

### Step State Machine (`utils/course-page-step-list`)
Computes sidebar visibility, step locks, and progress dots from `Repository`:
1. `IntroductionStep`: `not_started` -> `in_progress` -> `complete` once `preChallengeAssessmentSectionList.isComplete` (all 4 onboarding selections filled) OR `firstSubmissionCreated`.
2. `SetupStep`: `locked` (hidden!) until `preChallengeAssessment` finishes; `in_progress` ("Listening for ping...") until `firstSubmissionCreated`; `complete` ("Ping received.").
3. `BaseStagesStepGroup` -> `BaseStagesCompletedStep` -> `ExtensionStepGroup`s (toggleable per course extension) -> `CourseCompletedStep`.

---

## 5. Design System, Tokens & Evolution (`justforrefrence` -> Dec 2026)

### Visual Identity & Tokens ([09-design-system-tokens.json](file:///home/unknown/Desktop/projects/learning-haven-ui/codecrafter/dom/09-design-system-tokens.json) & `justforrefrence/styles/`)
- **Typography**:
  - `--font-sans`: `'Geist', system-ui, sans-serif` (live 2026 redesign; migrated from `Montserrat` in early 2026 CSS `codecrafters-frontend.8f8e7c09c87b05d7aa54463c995909e9.css`)
  - `--font-serif`: `'Source Serif 4', georgia, serif` (used on hero headings & paywall framing)
  - `--font-cursive`: `'Indie Flower', cursive`
  - Monospace code/terminal panes use tabular monospace with `white-space: pre` and optional line-number counters (`.syntax-highlighted-code pre`).
- **Color Palette & Dark Mode Architecture**:
  - Dark-first surfaces: deep obsidian/slate `rgb(9, 10, 12)` (`bg-gray-950`), elevated cards `bg-gray-925` (`rgb(8, 15, 29)` dark mask) / `#191b24` (`--foreground`), teal accent (`teal-200`, `teal-500`, `teal-600`, `teal-950`, translucent ice borders `rgba(147,232,255,0.12)` to `rgba(147,232,255,0.4)`), muted slate `#6c6e7f` (`--cc-gray-500`), green success pills, amber `hard` difficulty & pending dots.
  - Supports per-route `RouteColorScheme` (`Dark`, `Light`, `Both`) with runtime toggle pill (`system | light | dark`).
- **Micro-Animations & Rendering**:
  - `@keyframes progress-donut` (`400ms ease-out` SVG stroke offset animation for course progress rings).
  - `@keyframes rotate-in` + spring `linear(...)` curve on gift cards and modals.
  - `@keyframes text-shimmer` (`[background-size:250%_100%]`) on active AI Autofix streaming tool calls (`"Reading app/main.py"`, `"Analyzing codebase"`).
  - **Shiki Oniguruma WASM**: Asynchronous syntax highlighter initialized via `preload-highlighter` supporting `github-dark`, `github-dark-default`, `github-dark-dimmed`, and `github-light`.
  - **CodeMirror Unified Diffs**: `code-mirror-collapse-unchanged` + `code-mirror-collapse-ranges-gutter` collapse boilerplate unchanged code ("Expand 22 lines") while spotlighting `+`/`-` stage diffs.
  - **Rive WASM (`@rive-app/canvas`) + Canvas Confetti Web Worker**: Checkmark micro-animations (`checkmark_icon.riv`) and offscreen-canvas `confetti.fireOnFocus({ particleCount: 200, spread: 120 })`.

### Verified UI Evolution (`justforrefrence/` June 2026 vs. Dec 2026 Live)
Comparing archived HTML captures in `justforrefrence/` against live `app.codecrafters.io` reveals concrete iteration behind feature flag `redesign-2026`:
- **Typography & Paywall Tone**: Shifted from `Montserrat` + extrinsic ROI headline (*"The highest ROI investment you can make — unlock promotions and 5-figure salary jumps"* in `justforrefrence/pages/pay.html`) to `Geist` + `Source Serif 4` and intrinsic mastery framing (*"All great engineers share a pattern. They start with curiosity. Invest in depth."* in live `/pay`).
- **Rotating Free Month Banner**: `justforrefrence` shows **Shell** marked *"Free this May"* in mid-2026 (`app.codecrafters.io-courses-shell-stages-qp2-1779438737716.html`); by Dec 2026 Shell is member-gated and **Redis** carries `Free this month` (`is-free-until: 2026-12-31`).
- **Challenge Depth Expansion**: User profile archive `justforrefrence/pages/aryansingh32.html` shows Claude Code had **6 stages** at launch (`1/6 stages`), whereas live Dec 2026 expanded to **18 stages** (`Skills` + `Language Server Protocol` extensions).
