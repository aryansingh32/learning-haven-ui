# CodeCrafters Platform Deep-Dive & Architecture Reference

> **Purpose**: End-to-end engineering, backend, network, CLI/Git/log-streaming, UI/design-system, and learner-psychology analysis of [app.codecrafters.io](https://app.codecrafters.io/catalog), compiled from live authenticated browser inspection (Chrome DevTools MCP), Embroider/Webpack runtime module extraction, `justforrefrence/` historical captures (June 2026 vs. December 2026 redesign), and CodeCrafters' public open-source Go subsystems (`cli`, `logstream`, `tester-utils`, `claude-code-tester`).

---

## System Architecture Overview

```mermaid
flowchart LR
    subgraph Local["Developer Local Machine"]
        IDE["Editor / Terminal"]
        Git["Git CLI\n(git push / master & cli-test-*)"]
        CLI["CodeCrafters CLI (Go)\nping | test | submit"]
        IDE --> Git
        IDE --> CLI
    end

    subgraph Edge["Browser & Edge (Cloudflare + Render)"]
        SPA["Ember.js + FastBoot SSR\n(app.codecrafters.io)"]
        CDN["Version Poller (/version.txt)\nShiki WASM · CodeMirror · Rive · Confetti Worker"]
        SPA --> CDN
    end

    subgraph Core["Rails Control Plane (backend.codecrafters.io)"]
        API["JSON:API REST (/api/v1/*)\n& CLI Services (/services/cli/*)"]
        WS["ActionCable (/cable)\nRepositoryChannel · LogstreamChannel\nCourseLeaderboardChannel · CourseTesterVersionChannel"]
        GitSrv["Git Server (git.codecrafters.io/<16_hex>)\n-> Private Mirror: codecrafters-bot/assignment-*"]
        PG[(PostgreSQL)]
        Redis[(Redis Streams\nXADD / XREAD / BLOCK)]
        S3[(AWS S3 / ActiveStorage\nlogs.txt · evaluator prompts)]
    end

    subgraph Workers["BuildKit & Test Runner Sandbox (Linux)"]
        BK["BuildKit Layer Cache\nCODECRAFTERS_DEPENDENCY_FILE_PATHS"]
        TU["tester-utils (Go)\nSetpgid · PTY/Pipe · 100ms /proc RSS OOM (2GB)"]
        CCT["claude-code-tester\nProxy localhost:10000/api/v1 -> OpenRouter"]
        LW["LimitedWriter -> RedisWriter"]
        BK --> TU --> LW --> Redis
        CCT --> TU
    end

    Git -->|push + post-receive| GitSrv
    CLI -->|push cli-test-* & POST /services/cli/*| API
    SPA <-->|JSON:API + x-session-token| API
    SPA <-->|Signal Wakeup| WS
    SPA -->|Cursor Poll GET /api/v1/logstreams/:id/poll?cursor=| API
    CLI -->|XREAD BLOCK 5000| Redis
    API <--> PG
    API <--> Redis
    API <--> S3
    GitSrv -->|Sync App| GH["User GitHub Repo (Optional Publish)"]
```

---

## Document Index

| Guide | Focus Areas | File |
| :--- | :--- | :--- |
| **01 — Frontend & Design System** | Ember + Embroider + FastBoot SSR (`shoebox`), 48 routes, `ApplicationAdapter` telemetry headers, 4 ActionCable channels, `/version.txt` force-update gate, Tailwind v4 tokens, Shiki Oniguruma WASM, CodeMirror collapsed diffs, June -> Dec 2026 UI comparison (`justforrefrence`) | [01-frontend-and-design-system.md](file:///home/unknown/Desktop/projects/learning-haven-ui/codecrafter/01-frontend-and-design-system.md) |
| **02 — Backend API & Data Model** | Cloudflare -> Render -> Rails JSON:API, complete 92-model ER schema across Curriculum, Repositories/Submissions, AI Evaluators & Autofix, Concepts, Leaderboards/Badges/Contests, and Commerce/PPP/Gifts/Teams/Institutions, full REST & RPC endpoint map | [02-backend-api-and-data-model.md](file:///home/unknown/Desktop/projects/learning-haven-ui/codecrafter/02-backend-api-and-data-model.md) |
| **03 — CLI, Git, GitHub, Logs & Runner** | `codecrafters ping` / `test` / `submit`, server-driven Dynamic Actions protocol, internal `codecrafters-bot/assignment-*` storage, GitHub App one-way sync, Hybrid WebSocket + Cursor-Poll log streaming over Redis Streams + S3 archival, BuildKit caching, `tester-utils` `/proc` RSS OOM monitor, and `claude-code-tester` local OpenRouter MITM proxy | [03-cli-git-github-logs-and-runner.md](file:///home/unknown/Desktop/projects/learning-haven-ui/codecrafter/03-cli-git-github-logs-and-runner.md) |
| **04 — UX, Mindset & Psychology** | Pre-challenge Commitment & Consistency contract, frictionless Git/CLI onboarding, Zeigarnik & Goal-Gradient Leaderboard CTA, focus-aware confetti rewards, verified AI Autofix trust loop, rotating Free-Month funnel, Stage-2 dopamine discount, PPP localization, corporate expense hooks, and `justforrefrence` + `uirefrence` synthesis | [04-user-experience-mindset-and-psychology.md](file:///home/unknown/Desktop/projects/learning-haven-ui/codecrafter/04-user-experience-mindset-and-psychology.md) |
| **05 — Learning Haven Blueprint** | Concrete architectural & UX upgrade plan tailored directly to our repo's existing `build-haven`, `build-verification.worker.ts`, GitHub webhooks, Supabase Realtime, and Judge0/Docker runner — adopting CodeCrafters' best mechanics while fixing CodeCrafters' gaps | [05-engineering-blueprint-for-learning-haven.md](file:///home/unknown/Desktop/projects/learning-haven-ui/codecrafter/05-engineering-blueprint-for-learning-haven.md) |

---

## Captured Evidence Artifacts in `codecrafter/`

### Screenshots
- Catalog (19 courses, 22 tracks): [01-catalog.png](file:///home/unknown/Desktop/projects/learning-haven-ui/codecrafter/screenshots/01-catalog.png)
- Claude Code overview page: [02-claude-code-course.png](file:///home/unknown/Desktop/projects/learning-haven-ui/codecrafter/screenshots/02-claude-code-course.png)
- Claude Code Stage `#AQ1` workspace: [03-claude-code-stage.png](file:///home/unknown/Desktop/projects/learning-haven-ui/codecrafter/screenshots/03-claude-code-stage.png)
- Live Test Runner ANSI Logs drawer: [04-claude-code-logs-panel.png](file:///home/unknown/Desktop/projects/learning-haven-ui/codecrafter/screenshots/04-claude-code-logs-panel.png)
- Community Code Examples diff view: [05-claude-code-examples.png](file:///home/unknown/Desktop/projects/learning-haven-ui/codecrafter/screenshots/05-claude-code-examples.png)

### Runtime & DOM Captures (`dom/` & `network/`)
- Complete 92 Ember Data models: [all-92-models-summary.md](file:///home/unknown/Desktop/projects/learning-haven-ui/codecrafter/dom/all-92-models-summary.md)
- Module map (routes, services, adapters, utils): [02-ember-module-map.json](file:///home/unknown/Desktop/projects/learning-haven-ui/codecrafter/dom/02-ember-module-map.json)
- WebSocket ActionCable frame trace: [03-claude-code-recorder.json](file:///home/unknown/Desktop/projects/learning-haven-ui/codecrafter/dom/03-claude-code-recorder.json)
- Endpoint & channel inventory: [06-frontend-api-endpoints-and-channels.json](file:///home/unknown/Desktop/projects/learning-haven-ui/codecrafter/dom/06-frontend-api-endpoints-and-channels.json)
- Tailwind v4 & CSS tokens: [09-design-system-tokens.json](file:///home/unknown/Desktop/projects/learning-haven-ui/codecrafter/dom/09-design-system-tokens.json)
- Sanitized API schema summaries: [courses-schema-summary.json](file:///home/unknown/Desktop/projects/learning-haven-ui/codecrafter/network/courses-schema-summary.json), [languages-schema-summary.json](file:///home/unknown/Desktop/projects/learning-haven-ui/codecrafter/network/languages-schema-summary.json), [repositories-schema-summary.json](file:///home/unknown/Desktop/projects/learning-haven-ui/codecrafter/network/repositories-schema-summary.json), [shell-repository-sanitized.json](file:///home/unknown/Desktop/projects/learning-haven-ui/codecrafter/network/shell-repository-sanitized.json)

### Reference Open-Source Subsystems (`reference-sources/`)
- Course definition YAML: [claude-code-course-definition.yml](file:///home/unknown/Desktop/projects/learning-haven-ui/codecrafter/reference-sources/claude-code-course-definition.yml)
- Go CLI installer & source: [install.sh](file:///home/unknown/Desktop/projects/learning-haven-ui/codecrafter/network/install.sh), [test.go](file:///home/unknown/Desktop/projects/learning-haven-ui/codecrafter/reference-sources/cli/test.go), [submit.go](file:///home/unknown/Desktop/projects/learning-haven-ui/codecrafter/reference-sources/cli/submit.go), [action.go](file:///home/unknown/Desktop/projects/learning-haven-ui/codecrafter/reference-sources/cli/action.go)
- Redis Streams log engine: [consumer.go](file:///home/unknown/Desktop/projects/learning-haven-ui/codecrafter/reference-sources/logstream/consumer.go), [redis_writer.go](file:///home/unknown/Desktop/projects/learning-haven-ui/codecrafter/reference-sources/logstream/redis_writer.go), [limited_writer.go](file:///home/unknown/Desktop/projects/learning-haven-ui/codecrafter/reference-sources/logstream/limited_writer.go)
- Process sandbox & OOM monitor: [executable.go](file:///home/unknown/Desktop/projects/learning-haven-ui/codecrafter/reference-sources/tester-utils/executable.go), [memory_limit_linux.go](file:///home/unknown/Desktop/projects/learning-haven-ui/codecrafter/reference-sources/tester-utils/memory_limit_linux.go), [test_runner.go](file:///home/unknown/Desktop/projects/learning-haven-ui/codecrafter/reference-sources/tester-utils/test_runner.go)
- AI Agent LLM proxy tester: [proxy_server.go](file:///home/unknown/Desktop/projects/learning-haven-ui/codecrafter/reference-sources/claude-code-tester/proxy_server.go), [request_recorder.go](file:///home/unknown/Desktop/projects/learning-haven-ui/codecrafter/reference-sources/claude-code-tester/request_recorder.go), [response_recorder.go](file:///home/unknown/Desktop/projects/learning-haven-ui/codecrafter/reference-sources/claude-code-tester/response_recorder.go), [stage_test_skills_advertise.go](file:///home/unknown/Desktop/projects/learning-haven-ui/codecrafter/reference-sources/claude-code-tester/stage_test_skills_advertise.go)
