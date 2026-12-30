# Boot.dev Platform Deep-Dive & Engineering Reference

> **Purpose**: Comprehensive UI/UX, curriculum architecture, L4/L7 edge networking, hybrid Wasm/cloud execution, open-source Go CLI (`bootdev`), Go backend + Cloud SQL, multi-model "Boots" Socratic AI, and physical-layer semiconductor/photonic analysis of [www.boot.dev](https://www.boot.dev), built from **live authenticated Chrome inspection**, **production Nuxt 4 bundle extraction**, **live HTTP/Wasm captures**, **Boot.dev open-source Go CLI & curriculum repositories**, and first-principles systems/physics modeling.
>
> **Evidence Discipline**: Every UI layout, API endpoint, response header, Web Worker script, Wasm filename, CLI check engine behavior, and route listed here was **directly observed** in live browser sessions or cloned official repositories under `boot_dev/reference-sources/`. Server-side closed-source internals (internal Go backend handlers, PostgreSQL schemas, DiscordGo sync, multi-model router weights, and sub-atomic physical models) are explicitly labeled as **architectural/physical models inferred from observed contracts and public engineering disclosures**.

---

## System Topology (Directly Observed Endpoints + Inferred Origin Stack)

```mermaid
flowchart LR
    subgraph Client["Browser Client (Nuxt 4 + Vue + Pinia + CodeMirror 6)"]
        UI["Lesson Workspace / Spellbook / Notes / RPG HUD"]
        WasmPy["Pyodide v314.0.2 + pytest Worker\n(/py_worker.js) + ty_wasm LSP"]
        WasmGo["Go wasm_exec.js (go1.27.1)\n+ go_types_worker.js (go_types.wasm)"]
        WasmOther["JS (acorn) · TS (zod) · C (Emscripten)\nRust (WASI) · Terraform (tf.wasm)"]
        UI --> WasmPy
        UI --> WasmGo
        UI --> WasmOther
    end

    subgraph Edge["Edge & Ingress (Cloudflare + Google Cloud)"]
        CF["Cloudflare Anycast PoP\nTLS 1.3 · HTTP/2/3 · Brotli\ns-maxage CDN for /v1/static/*"]
        GCLB["Google Cloud LB (via: 1.1 google)\nGKE Autopilot Ingress"]
        CF --> GCLB
    end

    subgraph Origin["Boot.dev Go Backend (api.boot.dev · GCP)"]
        CoreAPI["Core Go REST API\nAuth JWT (1h) + httpOnly Refresh\nGrading · XP/Armor/Quests · Stripe"]
        WS["WebSocket Hub\nwss://api.boot.dev/v1/ws/pushevents"]
        Compiler["Compiler & Ephemeral RCE APIs\nPOST /v1/compile/{go,rust,c}\nPOST /v1/courses_sql_api · /v1/run/bash"]
        BootsGW["Boots Socratic AI & Audio Gateway\n/v1/boots_chats · /v1/audio/*"]
        DiscordBot["Community Bot (DiscordGo)\nKarma · BOOT Tag · Roles"]
        PG[(Google Cloud SQL\nPostgreSQL)]
        Redis[(Redis / PubSub Cache)]
        GCS[(Google Cloud Storage\nqvault-webapp-dynamic-assets)]
    end

    subgraph LocalDev["Developer Machine"]
        CLI["bootdev Go CLI (v1.33.1)\nlocalhost:9417 login race\nos/exec + stateful HTTP checks"]
        LocalApp["Student Local Server / Docker / K8s"]
        CLI <--> LocalApp
    end

    UI <-->|HTTPS JSON / Stream| CF
    UI <-->|WebSocket Push| WS
    UI -->|Compile to .wasm| Compiler
    CLI -->|GET lesson + POST /v1/lessons/:id/| CoreAPI
    GCLB --> CoreAPI
    GCLB --> Compiler
    GCLB --> BootsGW
    GCLB --> WS
    CoreAPI <--> PG
    CoreAPI <--> Redis
    DiscordBot <--> PG
    UI -->|Assets & Audio/Video| GCS
```

---

## Report Index (`boot_dev/`)

| Document | Scope | Link |
| :--- | :--- | :--- |
| **01 — UI/UX, Curriculum & Gamification** | Career paths vs standalone courses, tutorial-hell prevention, all 9 lesson types, split-screen workspace anatomy, Spellbook unlocked wiki, dark fantasy RPG visual system (`Arcuata-Bold` + `DMSans`), Free-Mode Ch1–3 -> Read-Only Ch4+ funnel, India 78% PPP pricing, Shop economy, and UX friction audit | [01-ui-ux-curriculum-and-gamification.md](file:///home/unknown/Desktop/projects/learning-haven-ui/boot_dev/01-ui-ux-curriculum-and-gamification.md) |
| **02 — Frontend, Edge Networking, API & WebSockets** | Nuxt 4 (319 routes, 18 Pinia stores, ~150 endpoints), Cloudflare + GCLB packet trace (`cf-ray`, `s-maxage`, Brotli), JWT + cookie auth & RBAC, and `wss://api.boot.dev/v1/ws/pushevents` backoff/jitter/close-code state machine | [02-frontend-edge-api-and-websocket-architecture.md](file:///home/unknown/Desktop/projects/learning-haven-ui/boot_dev/02-frontend-edge-api-and-websocket-architecture.md) |
| **03 — Wasm Runtimes, LSP & Compiler/RCE Sandbox** | Live `py_worker.js`, `go_worker.js`, `js_worker.js`, `ts_worker.js`, `c_worker.js`, `tf_worker.js`, `rustWorker`, `go_types.wasm`, Astral `ty_wasm` LSP linear-memory leak forensics, `/v1/compile/{go,rust,c}` hardening, SQL & Bash APIs, Linux kernel isolation & eBPF/nftables SSRF defense | [03-wasm-runtimes-lsp-and-compiler-sandbox.md](file:///home/unknown/Desktop/projects/learning-haven-ui/boot_dev/03-wasm-runtimes-lsp-and-compiler-sandbox.md) |
| **04 — CLI, Go Backend, Boots AI & Cloud SQL** | Forensic teardown of `github.com/bootdotdev/bootdev` (`version/`, `cmd/login.go`, `checks/`, `render/`), GKE Autopilot Go split & `os.ReadFile` heap spike forensics, DiscordGo Karma sync, Cloud SQL transactional schema + Redis Outbox, Curriculum-as-Code CI/CD, and multi-model Boots Socratic gateway | [04-cli-go-backend-boots-ai-and-data-model.md](file:///home/unknown/Desktop/projects/learning-haven-ui/boot_dev/04-cli-go-backend-boots-ai-and-data-model.md) |
| **05 — Sub-Atomic, Electrodynamic & Thermodynamic Teardown** | Condensed-matter and physical-layer modeling of one Boot.dev lesson cycle: 3nm GAAFET ballistic transport & PDN `di/dt` droop, PCIe Gen5/DDR5 RLGC eye diagrams, 1550nm SMF coherent EDFAs & LDPC, 1T1C DRAM charge decay + cosmic-ray ECC, Fowler-Nordheim 3D NAND tunneling & Landauer thermal dissipation | [05-subatomic-electrodynamic-and-thermodynamic-teardown.md](file:///home/unknown/Desktop/projects/learning-haven-ui/boot_dev/05-subatomic-electrodynamic-and-thermodynamic-teardown.md) |
| **06 — Synthesis for Learning Haven** | Comparison matrix (CodeCrafters vs Boot.dev vs `learning-haven-ui`) & concrete adoption roadmap combining Wasm Ch1–3 instant onboarding + Spellbook + CLI testing with Learning Haven's Docker/Git/Cohort foundation | [06-synthesis-and-architecture-comparison-for-learning-haven.md](file:///home/unknown/Desktop/projects/learning-haven-ui/boot_dev/06-synthesis-and-architecture-comparison-for-learning-haven.md) |

---

## Captured Visual Evidence (`boot_dev/screenshots/` — 25 Screenshots)

| Surface | Screenshots |
| :--- | :--- |
| **Discovery & Paths** | [01-projects-collection.png](file:///home/unknown/Desktop/projects/learning-haven-ui/boot_dev/screenshots/01-projects-collection.png), [02-dashboard.png](file:///home/unknown/Desktop/projects/learning-haven-ui/boot_dev/screenshots/02-dashboard.png), [03-courses-catalog.png](file:///home/unknown/Desktop/projects/learning-haven-ui/boot_dev/screenshots/03-courses-catalog.png), [04-track-backend.png](file:///home/unknown/Desktop/projects/learning-haven-ui/boot_dev/screenshots/04-track-backend.png), [05-course-overview-python.png](file:///home/unknown/Desktop/projects/learning-haven-ui/boot_dev/screenshots/05-course-overview-python.png), [22-project-bookbot-overview.png](file:///home/unknown/Desktop/projects/learning-haven-ui/boot_dev/screenshots/22-project-bookbot-overview.png) |
| **Python Workspace & Flows** | [06-lesson-workspace-python.png](file:///home/unknown/Desktop/projects/learning-haven-ui/boot_dev/screenshots/06-lesson-workspace-python.png), [07-lesson-run-output.png](file:///home/unknown/Desktop/projects/learning-haven-ui/boot_dev/screenshots/07-lesson-run-output.png), [08-lesson-submit-fail-and-spellbook.png](file:///home/unknown/Desktop/projects/learning-haven-ui/boot_dev/screenshots/08-lesson-submit-fail-and-spellbook.png), [09-lesson-chapter-dropdown.png](file:///home/unknown/Desktop/projects/learning-haven-ui/boot_dev/screenshots/09-lesson-chapter-dropdown.png), [10-lesson-mcq-quiz.png](file:///home/unknown/Desktop/projects/learning-haven-ui/boot_dev/screenshots/10-lesson-mcq-quiz.png), [24-lesson-completed.png](file:///home/unknown/Desktop/projects/learning-haven-ui/boot_dev/screenshots/24-lesson-completed.png), [25-lesson-solution-or-completed.png](file:///home/unknown/Desktop/projects/learning-haven-ui/boot_dev/screenshots/25-lesson-solution-or-completed.png) |
| **Paywall, Go, SQL, Linux & CLI** | [11-lesson-unittests-and-paywall.png](file:///home/unknown/Desktop/projects/learning-haven-ui/boot_dev/screenshots/11-lesson-unittests-and-paywall.png), [12-lesson-unittests-readonly.png](file:///home/unknown/Desktop/projects/learning-haven-ui/boot_dev/screenshots/12-lesson-unittests-readonly.png), [13-lesson-golang-wasm.png](file:///home/unknown/Desktop/projects/learning-haven-ui/boot_dev/screenshots/13-lesson-golang-wasm.png), [14-lesson-golang-wasm-compiled.png](file:///home/unknown/Desktop/projects/learning-haven-ui/boot_dev/screenshots/14-lesson-golang-wasm-compiled.png), [15-lesson-sql-sqlite.png](file:///home/unknown/Desktop/projects/learning-haven-ui/boot_dev/screenshots/15-lesson-sql-sqlite.png), [20-lesson-linux-shell.png](file:///home/unknown/Desktop/projects/learning-haven-ui/boot_dev/screenshots/20-lesson-linux-shell.png), [23-lesson-project-cli-workspace.png](file:///home/unknown/Desktop/projects/learning-haven-ui/boot_dev/screenshots/23-lesson-project-cli-workspace.png) |
| **Retention, Community & Economy** | [16-leaderboard.png](file:///home/unknown/Desktop/projects/learning-haven-ui/boot_dev/screenshots/16-leaderboard.png), [17-practice-training-grounds.png](file:///home/unknown/Desktop/projects/learning-haven-ui/boot_dev/screenshots/17-practice-training-grounds.png), [18-pricing.png](file:///home/unknown/Desktop/projects/learning-haven-ui/boot_dev/screenshots/18-pricing.png), [19-community.png](file:///home/unknown/Desktop/projects/learning-haven-ui/boot_dev/screenshots/19-community.png), [21-shop-modal.png](file:///home/unknown/Desktop/projects/learning-haven-ui/boot_dev/screenshots/21-shop-modal.png) |

---

## Captured Runtime & Open-Source Evidence

- **Nuxt Runtime, Workers & Full API Catalog**: [runtime-and-routes.json](file:///home/unknown/Desktop/projects/learning-haven-ui/boot_dev/dom/runtime-and-routes.json), [nuxt-full-api-and-workers.json](file:///home/unknown/Desktop/projects/learning-haven-ui/boot_dev/dom/nuxt-full-api-and-workers.json), [live-workers-and-ws-protocol.json](file:///home/unknown/Desktop/projects/learning-haven-ui/boot_dev/dom/live-workers-and-ws-protocol.json), [nuxt-workers-and-ws-details.json](file:///home/unknown/Desktop/projects/learning-haven-ui/boot_dev/dom/nuxt-workers-and-ws-details.json), [boots-and-solution-frontend-api.json](file:///home/unknown/Desktop/projects/learning-haven-ui/boot_dev/dom/boots-and-solution-frontend-api.json)
- **Live Curriculum & Lesson Payloads (`boot_dev/network/`)**: [static-paths.network-response](file:///home/unknown/Desktop/projects/learning-haven-ui/boot_dev/network/static-paths.network-response), [static-course-python.network-response](file:///home/unknown/Desktop/projects/learning-haven-ui/boot_dev/network/static-course-python.network-response), [static-lesson-45328d3f.network-response](file:///home/unknown/Desktop/projects/learning-haven-ui/boot_dev/network/static-lesson-45328d3f.network-response), [static-lesson-mcq.network-response](file:///home/unknown/Desktop/projects/learning-haven-ui/boot_dev/network/static-lesson-mcq.network-response), [static-lesson-unittests.network-response](file:///home/unknown/Desktop/projects/learning-haven-ui/boot_dev/network/static-lesson-unittests.network-response), [static-lesson-golang.network-response](file:///home/unknown/Desktop/projects/learning-haven-ui/boot_dev/network/static-lesson-golang.network-response), [static-lesson-sql.network-response](file:///home/unknown/Desktop/projects/learning-haven-ui/boot_dev/network/static-lesson-sql.network-response), [courses-sql-api.network-response](file:///home/unknown/Desktop/projects/learning-haven-ui/boot_dev/network/courses-sql-api.network-response), [static-lesson-linux-1.network-response](file:///home/unknown/Desktop/projects/learning-haven-ui/boot_dev/network/static-lesson-linux-1.network-response), [static-lesson-bookbot-1.network-response](file:///home/unknown/Desktop/projects/learning-haven-ui/boot_dev/network/static-lesson-bookbot-1.network-response), [achievements-progress.network-response](file:///home/unknown/Desktop/projects/learning-haven-ui/boot_dev/network/achievements-progress.network-response)
- **Official Cloned Repositories**: `boot_dev/reference-sources/bootdev-cli/` (`v1.33.1`), `boot_dev/reference-sources/curriculum/` ([all-curriculum-paths.md](file:///home/unknown/Desktop/projects/learning-haven-ui/boot_dev/reference-sources/all-curriculum-paths.md), [bootdotdev-github-repos.txt](file:///home/unknown/Desktop/projects/learning-haven-ui/boot_dev/reference-sources/bootdotdev-github-repos.txt)).
