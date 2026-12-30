# 02 — Frontend Stack, Edge Networking (L4/L7), APIs, Auth & WebSockets

> **Evidence Base**: Every route, Pinia store, API path, HTTP header, CDN cache policy, and WebSocket reconnect parameter in this document was **directly captured** from the live `https://www.boot.dev` Nuxt 4 SPA chunks (`ClnjVa6Y.js`, etc.) and live Chrome DevTools network traces ([nuxt-full-api-and-workers.json](file:///home/unknown/Desktop/projects/learning-haven-ui/boot_dev/dom/nuxt-full-api-and-workers.json), [live-workers-and-ws-protocol.json](file:///home/unknown/Desktop/projects/learning-haven-ui/boot_dev/dom/live-workers-and-ws-protocol.json), [runtime-and-routes.json](file:///home/unknown/Desktop/projects/learning-haven-ui/boot_dev/dom/runtime-and-routes.json)). Origin-internal proxy topologies are marked where inferred.

---

## 1. Frontend Architecture (Nuxt 4 / Vue 3 / Pinia / CodeMirror 6)

- **SPA / SSR Hybrid Topology**: Boot.dev renders a Nuxt/Vue 3 frontend (`id="__nuxt"`, `html.dark`) featuring **319 registered client routes**, role/entitlement route middlewares (`auth`, `admin`, `try-guest`, `playground-access`, `github-sync`), and **18 Pinia reactive stores**.
- **Core Pinia State Domains** ([runtime-and-routes.json](file:///home/unknown/Desktop/projects/learning-haven-ui/boot_dev/dom/runtime-and-routes.json)):
  - `user`: Identity, RPG inventory (`numArmor`, `numFrozenFlames`, `numBakedSalmon`, `numSeerStones`, `numLesserXPPotions`, `numGreaterXPPotions`, `activeXPPotions`), `userEmbers`, `achievementsProgress`, `bookmarks`.
  - `courses`: `paths`, `courses`, `lessons`, `courseProgress`, `courseLessonUUIDs`, `submissionEvent`, `submissionLoading`, `nextCLILesson`, `lastGitHubChecksURLMap`, `challenges`, `challengeQueue`, `cacheBootsMessages`.
  - `spellbook`, `quest`, `bosses`, `leaderboard`, `guilds`, `organizations`, `checkout`, `resizers`, `notes`, `boots`, `cheat`, `websocket`, `keymap`, `rewards`, `notification`.
- **Perceived-Zero-Latency Navigation & Local Draft Resilience**:
  - **Adjacent Lesson Prefetching**: Observed in live DevTools when loading Lesson 4 (`45328d3f`): Nuxt automatically prefetches Lesson 3, Lesson 5, and Lesson 6 (`GET /v1/static/lessons/:uuid` + `GET /v1/users/lessons/:uuid`) in the background so `Next ->` switches instantaneously.
  - **LocalStorage Code Cache**: Unsubmitted editor buffers are persisted locally keyed by `(lessonUUID, userUUID)` alongside `codeLastModAt` ([boots-and-solution-frontend-api.json](file:///home/unknown/Desktop/projects/learning-haven-ui/boot_dev/dom/boots-and-solution-frontend-api.json)), automatically invalidating stale local drafts if curriculum files were edited upstream (`contentLastMod`).
  - **First-Party Experimentation & Telemetry**: Every route change fires `POST /v1/a/pageview` and `POST /v1/a/viewContent` bundling GA4 IDs + **7 evaluated feature flags** (`dashboard-faq`, `demo-learning-goals`, `homepage-ai-copy`, `homepage-benefits`, `homepage-logos`, `lesson-more-practice`, `lesson-star-rating`) alongside PostHog (`phc_...`) for ad-blocker-resilient funnel attribution.

---

## 2. Edge Networking, Routing & L4/L7 Protocol Layer

Observed live HTTP response headers on `https://api.boot.dev`:
```http
:scheme: https
server: cloudflare
cf-ray: a72200012d6ca6dd-DEL
content-encoding: br
via: 1.1 google
```

### Packet Journey (Client -> Cloudflare -> GCLB -> GKE Autopilot)
1. **DNS & Anycast L4/L7 Edge Termination**:
   - Browser resolves `www.boot.dev` and `api.boot.dev` via Anycast DNS to the geographically nearest Cloudflare PoP (`DEL` = Delhi observed).
   - **TLS 1.3** handshake + **ALPN negotiation (`h3` / `h2`)** terminates directly at Cloudflare edge, saving TCP+TLS RTTs compared to origin handshakes. Multiplexed HTTP/2/HTTP/3 streams carry parallel Nuxt `/_nuxt/*.js` ES module preloads, `ty_wasm_bg.wasm`, and `/v1/*` JSON calls without head-of-line blocking (and HTTP/3 QUIC eliminates TCP-level HoL loss across parallel chunk fetches).
2. **Brotli Edge/Origin Compression (`content-encoding: br`)**:
   - Even **binary WebAssembly payloads (`POST /v1/compile/go` -> `content-type: application/wasm`)** are delivered Brotli-compressed over the wire before browser `WebAssembly.instantiate`, shrinking Go's multi-megabyte Wasm binary significantly over mobile/international links.
3. **Aggressive Split CDN Caching (`static` vs `users`)**:
   Notice Boot.dev cleanly splits **public curriculum reads** from **authenticated user mutations** at the URL level so Cloudflare caches curriculum responses globally without leaking per-user data:
   - `GET /v1/static/paths`: `cache-control: public, max-age=0, s-maxage=604800, stale-while-revalidate=60, no-store` -> **`cf-cache-status: HIT` (`age: 43540`, 7-day edge TTL)**!
   - `GET /v1/static/lessons/:uuid`: `s-maxage=1800, stale-while-revalidate=60` (30-min CDN TTL; **`solutionFiles: null`** ensures CDN-cached payloads never contain solutions!).
   - `GET /v1/static/courses/:uuid`: `s-maxage=300, stale-while-revalidate=60` (5-min CDN TTL).
   - Dynamic routes (`/v1/users/*`, `/v1/lessons/:uuid/`, `/v1/compile/go`, `/v1/courses_sql_api`, `/v1/boots_chats`): **`cf-cache-status: DYNAMIC`** bypassing CDN cache straight to origin.
4. **Origin Ingress (`via: 1.1 google`) & Reverse Proxy Routing** *(inferred origin topology from `via: 1.1 google` + public GCP architecture)*:
   - Cloudflare forwards origin-bound HTTPS traffic to **Google Cloud External Application Load Balancer (Envoy-based GCLB / GKE Gateway)** inside GCP.
   - Path/service routing dispatches:
     - `/v1/*` & `/v1/ws/pushevents` -> Core Go REST / WebSocket deployment pods on GKE Autopilot
     - `/v1/compile/{go,rust,c}`, `/v1/courses_sql_api`, `/v1/run/bash` -> Isolated compiler & execution worker pools
     - `/v1/boots_chats*`, `/v1/audio/*` -> Boots AI streaming & audio proxy handlers
     - Static media (`qvault-webapp-dynamic-assets`, `qvault-webapp-dynamic-assets/course_assets/*`) -> Google Cloud Storage + CDN buckets (`storage.googleapis.com`).

---

## 3. Authentication, Authorization & API Surface (~150+ Endpoints)

### Dual-Token Auth Mechanics (Directly Observed)
- **Short-Lived Access JWT (`Authorization: Bearer <HS256 JWT>`)**:
  - Claims observed in live headers: `{ "UserUUID": "...", "iss": "boot.dev", "iat": ..., "exp": iat + 3600 }` (exact **60-minute lifetime**).
- **HttpOnly Refresh & Identity Cookies**:
  - Requests like `POST /v1/a/pageview` carry `cookie: refresh_token=...; useruuid=...` with `access-control-allow-credentials: true` and explicit CORS allowlist (`Origin: https://www.boot.dev`, headers `Authorization, Content-Type, Content-Encoding, X-API-Key, X-Session-Token, Origin, X-Refresh-Token`).
- **Silent Rotation**: Both the Nuxt WebSocket client (`ds(e) < 60 && await refresh()`) and `bootdev` Go CLI (`55 min` threshold) proactively exchange `X-Refresh-Token` via `POST /v1/auth/refresh` before JWT expiry.

### RBAC & Tier Enforcement Middleware
Boot.dev enforces entitlements cleanly at the API middleware layer:
- **Public (`static/*`)**: Unauthenticated & free read-only access to curriculum text, videos, starter files, and search.
- **Freemium (`isFree` chapters `1–3` & `25` Training Grounds challenges)**: Authorized to call `POST /v1/lessons/:uuid/` & `GET /v1/lessons/:uuid/solution`.
- **Paid / Subscription Gate (`HTTP 402 Payment Required`)**: Observed explicitly in `bootdev-cli/client/auth.go` and `lessons.go` (`if code == 402 -> "active Boot.dev membership required"`), plus frontend Pinia gates locking `main_test.py` and execution UI on `isFree: false` lessons ([12-lesson-unittests-readonly.png](file:///home/unknown/Desktop/projects/learning-haven-ui/boot_dev/screenshots/12-lesson-unittests-readonly.png)).
- **Admin Middleware**: Protects `/lesson-difficulty/*`, `/challenges-debug/*`, `/affiliates/management`, `/review-videos/*`, `/v1/lessons_difficulty`.

### Complete Domain API Surface (Observed in `ClnjVa6Y.js`)
- **Curriculum & Submissions**: `/v1/static/{paths,courses,lessons,teachers}`, `/v1/course_progress_by_lesson/:id`, `/v1/users/lessons/:id`, `/v1/users/lessons/:id/code_history`, `POST /v1/lessons/:id/`, `/v1/lessons/:id/{solution,solution_views,code_blanks_solution,checks,shell-checks,shell-state,reset,rating,share-link,similar_challenges}`, `/v1/lessons/next_cli`.
- **Compilers & Execution**: `POST /v1/compile/{go,rust,c}`, `POST /v1/courses_sql_api`, `POST /v1/run/bash`, `GET /v1/static/terraform/tf.wasm`.
- **Boots AI & Speech**: `POST/PUT /v1/boots_chats`, `/v1/boots_chats_by_{lesson,challenge}/:id`, `PUT /v1/boots_chat_reactions/:id`, `/v1/audio/{signature,transcriptions}`, `/v1/audio/boots_{chats,interviews}/.../stream`.
- **RPG Economy & Quests**: `/v1/all_items`, `/v1/buy_{armor,baked_salmon,frozen_flame,seer_stones,xp_potion}`, `/v1/sell_*`, `/v1/activate_xp_potion`, `/v1/ember`, `/v1/daily_quests_{board,accept}`, `/v1/boss_{events_progress,feed}`, `/v1/rewards/pending`.
- **Social, Guilds, Orgs & Billing**: `/v1/leaderboard_{xp/day,karma/alltime,archmage,stats}`, `/v1/league_{entry_status,leaderboard_xp/:id}`, `/v1/guilds/*`, `/v1/orgs/*`, `/v1/subscription_plans`, `/v1/checkout/:id`, `/v1/discount`, `/v1/claim_student_discount`, `/v1/redeem_github_education`.

---

## 4. Real-Time Push & Connection Lifecycle (`wss://api.boot.dev/v1/ws/pushevents`)

Extracted directly from production `ClnjVa6Y.js` ([live-workers-and-ws-protocol.json](file:///home/unknown/Desktop/projects/learning-haven-ui/boot_dev/dom/live-workers-and-ws-protocol.json)):

### Connection, Auth Refresh & Exponential Backoff
- **Dialer**: Uses `reconnecting-websocket` with a dynamic URL builder callback that checks JWT remaining TTL (`ds(e) < 60`), silently refreshes the token via `POST /v1/auth/refresh` *before* opening the TCP/TLS WebSocket upgrade, and connects to:
  `wss://api.boot.dev/v1/ws/pushevents?token=<JWT>`.
- **Jittered Backoff & Drain Parameters (exact production constants)**:
  - `minReconnectionDelay`: `100ms + Math.random() * 400ms` (prevents thundering-herd reconnect storms after GKE rolling pod deployments!)
  - `maxReconnectionDelay`: `3000ms + Math.random() * 2000ms`
  - `reconnectionDelayGrowFactor`: `1.5`
  - `connectionTimeout`: `4000ms`
  - `minUptime`: `5000ms`
  - `maxEnqueuedMessages`: `0` (does not buffer stale outgoing client messages while disconnected)
- **Close-Code State Machine & Telemetry**:
  - `code === 4001` (unauthorized / invalid token): closes permanently & forces auth invalidation (`r3()`).
  - `code === 3000` (clean server logout / fatal): stops retrying.
  - Other abnormal closures sample **2% of sessions** (`ns = 0.02`, capped at `30` reports per session) to `POST /v1/logs/error` with `code`, `reason`, `wasClean`, `msOpen`, `messagesReceived`, `retryCount`, `visibility`, and `navigator.onLine`.

### 7 Server-Push WebSocket Message Handlers
1. `notificationCreated` -> Updates top-right bell badge & tray.
2. `bossFeedEvent` -> Real-time guild/boss attack & loot ticker.
3. `lessonFeedEvent` -> Live `/leaderboard` stream (`@user completed a lesson on Learn Go`).
4. **`lessonSubmissionEvent`** -> Crucial for **`bootdev submit` CLI & GitHub Checks**: when a student runs `bootdev run -s <uuid>` in their local terminal, the Go backend grades it, commits XP, and pushes `lessonSubmissionEvent` down the open WebSocket so the browser UI marks the lesson complete, turns the orb & `Next ->` arrow gold, and fires rewards **without refreshing the page**!
5. `challengeJobCompleted` -> Wakes the Training Grounds UI once an async 45-second custom LLM challenge finishes generating.
6. `appStatsUpdatedEvent` -> Increments live daily learner telemetry (`63,741` lessons / `12.3M` XP).
7. `resourceUpdate` -> Synchronizes Gem/Item/XP balance mutations across open tabs.

### Architectural Inference: Multi-Pod GKE Pub/Sub Fanout & Graceful Draining
Because GKE Autopilot autoscales Core Go pods horizontally, stateful WebSockets require:
- **Stateless Pub/Sub Fanout**: An HTTP `POST /v1/lessons/:id/` submission or DiscordGo Karma event might hit Pod B while User X's WebSocket lives on Pod A. Pods publish events keyed by `userUUID` (or `global_feed` channel) to an in-memory cluster bus (**Redis Pub/Sub or GCP Pub/Sub / NATS**), so the pod holding User X's socket pushes the JSON frame immediately—requiring zero L7 sticky-session fragility across pod autoscaling!
- **Graceful Pod Draining (`SIGTERM` + `preStop`)**: During rolling deploys, GKE removes pod endpoints from GCLB NEG (Network Endpoint Group) while Envoy drains active HTTP requests and the Go hub sends WebSocket Close (`1001 Going Away` or reconnectable close), causing clients to stagger reconnects via the observed `100–500ms + 1.5x` jitter formula.
