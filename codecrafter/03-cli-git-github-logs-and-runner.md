# 03 — CLI, Git, GitHub Sync, Log Streaming & Test Runner Pipeline

## 1. Zero-Friction Git & Private Mirror Storage

Unlike platforms that require a GitHub repo up front, CodeCrafters hosts an internal Git server (`https://git.codecrafters.io/<16_hex>`):
- On language selection during `/courses/:slug/introduction`, Rails creates a `Repository` record backed privately by an internal bot mirror (`https://github.com/codecrafters-bot/assignment-<16_hex>`), observed in `submission.attributes["github-storage-html-url"]`.
- `cloneUrl`: `https://git.codecrafters.io/34702c95307ec36e`, cloned locally as `codecrafters-<course>-<language>` (`codecrafters-claude-code-python`).
- **Tree-SHA Deduplication & Completion Safety**:
  - `repository` tracks `default-branch-commit-sha` and `default-branch-tree-sha`.
  - Every submission records `commit-sha`, `tree-sha`, `commit-is-empty`, and `has-changes`.
  - The frontend checks `lastSubmissionCanBeUsedForStageCompletion = statusIsSuccess && lastSubmission.treeSha === repository.defaultBranchTreeSha && lastSubmission.courseStage === currentStage` — preventing accidental stage unlock if `codecrafters test` passes on an ephemeral branch without pushing to `master`!

---

## 2. Optional One-Way GitHub Publish & Sync Flow

Verified in `configure-github-integration-modal` (`codecrafters-frontend` Webpack module `55011`):
1. **Step 1 — Create GitHub Repo**: Prompts user to visit `https://github.com/new?name=codecrafters-<course>-<language>`.
2. **Step 2 — Install GitHub App**: Redirects to `${backendUrl}/github_app_installations/start?repository_id=<id>`, then polls `GET /api/v1/github-app-installations/:id/accessible-repositories` and groups repos into **"Recently created"** (`createdAt < 1h`) and **"All repositories"**.
3. **One-Way Sync Guardrail**: Creating a `github-repository-sync-configuration` binds `github-repository-id` -> CodeCrafters `repository`. The modal explicitly warns: *"Don't push changes to your GitHub repository directly. Push to your CodeCrafters Git repository instead, and we'll sync changes to GitHub. Any changes pushed to your GitHub repository directly will be overridden."*
   - Wait time >1h old repo check triggers a `window.confirm` before overwriting existing repo contents.

---

## 3. CodeCrafters CLI & Server-Driven Dynamic Actions Protocol

Installed via `curl -fsSL https://codecrafters.io/install.sh | bash` (currently `v54` in [install.sh](file:///home/unknown/Desktop/projects/learning-haven-ui/codecrafter/network/install.sh)) or `irm https://codecrafters.io/install.ps1 | iex` on Windows.

### Remote Discovery ([git_remote.go](file:///home/unknown/Desktop/projects/learning-haven-ui/codecrafter/reference-sources/cli/git_remote.go))
- Executes `git -C <dir> remote -v` matching `git.codecrafters.io` / `git2.codecrafters.io` -> sets server URL to `https://backend.codecrafters.io` and extracts `<16_hex>` via `CodecraftersRepositoryId()`.

### Commands
1. **`codecrafters ping`** ([ping.go](file:///home/unknown/Desktop/projects/learning-haven-ui/codecrafter/reference-sources/cli/ping.go)):
   - Calls `POST /services/cli/ping` with `{ "repository_id": "<16_hex>" }`.
   - Executes returned `actions[]`, unlocking Local Setup -> Stage 1 in real time via `RepositoryChannel`.
2. **`codecrafters test [--previous]`** ([test.go](file:///home/unknown/Desktop/projects/learning-haven-ui/codecrafter/reference-sources/cli/test.go)):
   - Copies working dir to `/tmp/codecrafters*` using `otiai10/copy` while honoring `.gitignore` (`utils.NewGitIgnore`).
   - Checks out a throwaway branch `cli-test-<unix_ms>`, stages/commits uncommitted local edits inside `/tmp` (**never mutating the learner's working branch!**), pushes `HEAD` to CodeCrafters remote, and prints `"Initiating test run..."` *before* push finishes for perceived speed.
   - Calls `POST /services/cli/create_submission` with `command: "test"` and `stage_selection_strategy: "current_and_previous_descending"` (default: test current stage first!) or `"current_and_previous_ascending"` (`--previous`: test from Stage 1 upward).
3. **`codecrafters submit`** ([submit.go](file:///home/unknown/Desktop/projects/learning-haven-ui/codecrafter/reference-sources/cli/submit.go)):
   - Enforces `master` branch (`getCurrentBranch`), commits changes locally (`--allow-empty`), pushes `master`, and calls `POST /services/cli/create_submission` with `command: "submit"`.

> **Security Observation**: In [client.go](file:///home/unknown/Desktop/projects/learning-haven-ui/codecrafter/reference-sources/cli/client.go), [ping.go](file:///home/unknown/Desktop/projects/learning-haven-ui/codecrafter/reference-sources/cli/ping.go), and [create_submission.go](file:///home/unknown/Desktop/projects/learning-haven-ui/codecrafter/reference-sources/cli/create_submission.go), the CLI sends ONLY `X-Codecrafters-CLI-Version` and `repository_id` in JSON — without a per-user Bearer/PAT header (relying on the 64-bit hex `repository_id` secret in Git remote URL + `git push` auth). Any leaked `.git/config` remote URL effectively grants `create_submission` & `ping` capability for that repo. Scoped CLI auth tokens are a recommended improvement in Document 05.

### Dynamic Actions Protocol ([action.go](file:///home/unknown/Desktop/projects/learning-haven-ui/codecrafter/reference-sources/cli/action.go))
Instead of hardcoding post-push messaging in the CLI binary (which users rarely update), the Rails backend returns declarative `actions[]` JSON executed sequentially:
- `stream_logs` — opens Redis Streams consumer (`XREAD BLOCK 5000`) to print colored ANSI test logs.
- `await_terminal_submission_status` — polls `GET /services/cli/fetch_submission` until non-evaluating (`success` / `failure` / `error`).
- `await_terminal_autofix_request_status` — runs interruptible `in_progress_actions` (`print_progress_bar` goroutine) while polling `GET /services/cli/fetch_autofix_request` every `1s` up to `60` attempts ([await_terminal_autofix_request_status.go](file:///home/unknown/Desktop/projects/learning-haven-ui/codecrafter/reference-sources/cli/await_terminal_autofix_request_status.go)).
- `await_terminal_build_status` — polls `GET /services/cli/fetch_test_runner_build` when rebuilding user Docker buildpack dependencies.
- `execute_dynamic_actions` — server-triggered callback fetching follow-up actions via `GET /services/cli/fetch_dynamic_actions?event_name=...` ([execute_dynamic_actions.go](file:///home/unknown/Desktop/projects/learning-haven-ui/codecrafter/reference-sources/cli/execute_dynamic_actions.go)).
- UI primitives: `print_message`, `print_file_diff`, `print_terminal_commands_box` (styled with Charm `lipgloss` capped at **70 chars** width = `80 - len("remote: ")`, matching Git hook terminal widths in [print_terminal_commands_box.go](file:///home/unknown/Desktop/projects/learning-haven-ui/codecrafter/reference-sources/cli/print_terminal_commands_box.go)), `sleep`, `terminate`.

---

## 4. Hybrid Log Streaming, Backpressure & S3 Archival

### Worker -> Redis Streams (`reference-sources/logstream/`)
1. **Byte Capping ([limited_writer.go](file:///home/unknown/Desktop/projects/learning-haven-ui/codecrafter/reference-sources/logstream/limited_writer.go))**: Wraps output streams (`io.Writer`); once consumed bytes exceed `Limit` (MB limit), writes `"\n---\nLogs exceeded limit of %.1f MB.\n"`, discards further bytes while counting them, and on `Close()` appends `"%.1f MB truncated\n"`.
2. **Redis Stream Producer ([redis_writer.go](file:///home/unknown/Desktop/projects/learning-haven-ui/codecrafter/reference-sources/logstream/redis_writer.go))**: Publishes `{ event_type: "log", bytes: <chunk> }` via `XADD` and closes with `{ event_type: "disconnect" }`.
3. **CLI Direct Consumer ([consumer.go](file:///home/unknown/Desktop/projects/learning-haven-ui/codecrafter/reference-sources/logstream/consumer.go))**: Reads directly using `XREAD` (`lastMessageID: "0"`, `Block: 5 * time.Second`) until `event_type == "disconnect"`.
4. **Browser Hybrid Pull ([utils/logstream](file:///home/unknown/Desktop/projects/learning-haven-ui/codecrafter/dom/05-ember-internals-methods.json))**: Browser **never** receives raw log chunks over WebSocket frames. Instead, `LogstreamChannel` (`{ logstream_id }`) fires lightweight ping notifications -> Ember Concurrency `pollTask` (`{ keepLatest: true }`) pulls `GET /api/v1/logstreams/:id/poll?cursor=<nextCursor>` until `next_cursor === null`.
5. **Immutable S3 Archival**: Completed evaluations save raw ANSI text (`[compile] ...`, `[tester::#PN5] ...`, `[your-program] ...`) to AWS S3 (`cc-attachments-production.s3.amazonaws.com`), served lazily to Ember via `SubmissionEvaluation#fetchLogsFileContentsIfNeeded()`.

---

## 5. BuildKit Caching, Sandbox (`tester-utils`) & AI Proxy (`claude-code-tester`)

### Container Buildpacks & Test Runner Lifecycle
- Language Dockerfiles define `ENV CODECRAFTERS_DEPENDENCY_FILE_PATHS="..."` so BuildKit separates slow dependency installs (Maven `pom.xml`, Python `uv.lock`, Go stdlib `GODEBUG="installgoroot=all" go install std`) into cached base image layers; user code edits hit cache instantaneously via `.codecrafters/compile.sh`.
- At runtime, `tester-utils` ([tester_context.go](file:///home/unknown/Desktop/projects/learning-haven-ui/codecrafter/reference-sources/tester-utils/tester_context.go) & [test_runner.go](file:///home/unknown/Desktop/projects/learning-haven-ui/codecrafter/reference-sources/tester-utils/test_runner.go)) reads:
  - `CODECRAFTERS_REPOSITORY_DIR` & `codecrafters.yml` (`debug: boolean`)
  - `CODECRAFTERS_TEST_CASES_JSON` (array of `{ slug, tester_log_prefix, title }`)
  - `CODECRAFTERS_SKIP_ANTI_CHEAT` (supports quiet anti-cheat test runner passes)

### Linux Process & Memory Sandbox ([executable.go](file:///home/unknown/Desktop/projects/learning-haven-ui/codecrafter/reference-sources/tester-utils/executable.go) & [memory_limit_linux.go](file:///home/unknown/Desktop/projects/learning-haven-ui/codecrafter/reference-sources/tester-utils/memory_limit_linux.go))
- Spawns `./your_program.sh` in its own process group (`Setpgid: true`) so `Kill()` terminates the entire child tree (`syscall.Kill(-pid, SIGTERM)` -> `2s` grace -> `SIGKILL`).
- Filters environment via `getSafeEnvironmentVariables()`, stripping all variables prefixed with `CODECRAFTERS_SECRET`.
- Supports both piped streams and PTY output (`ShouldUsePtyOutputStreams`) while handling Linux slave-PTY `EIO` on child exit.
- **Process-Tree RSS OOM Monitor**: Every **100ms**, recursively walks `/proc/<pid>/task/*/children` + `/proc/<pid>/statm` to sum full descendant RSS against `MemoryLimitInBytes` (default **2 GB**), setting `wasOOMKilled()` with a clear user error instead of cryptic exit `137`.
- Caps captured stdout/stderr relay per stream at `30,000` bytes with explicit truncation warning.

### AI Agent Evaluation via Local Reverse Proxy ([claude-code-tester](file:///home/unknown/Desktop/projects/learning-haven-ui/codecrafter/reference-sources/claude-code-tester/proxy_server.go))
Testing an autonomous coding agent ("Build your own Claude Code") without exposing OpenRouter API keys or allowing trivial mocking works via an in-process HTTP reverse proxy:
1. `cli.go` injects `OPENROUTER_BASE_URL=http://localhost:10000/api/v1` and `OPENROUTER_API_KEY=dummy-openrouter-key` (or `StartIsolatedProxyServer` on ephemeral `127.0.0.1:0` between stages to drop stale connections).
2. `validationMiddleware` restricts paths strictly to `/api/v1/chat/completions`, `/api/v1/responses`, `/api/v1/messages`, and `modelValidator` enforces allowed Haiku models (`anthropic/claude-haiku*`, returning `400` otherwise).
3. `RequestRecorder` wraps the outer HTTP handler *before* validation so malformed requests are still captured for actionable error diagnostics (`ReadToolSchemaAssertion`).
4. `requestTransformTransport` intercepts outgoing JSON payloads (e.g., `readToolChoice(false)` in Stage `#AQ1` forces `tool_choice: "none"` upstream even if the user didn't pass it, verifying tool schema advertisement separately from execution).
5. `reverseProxy.Rewrite` swaps in the real secret OpenRouter Bearer token; `responseRecordingTransport` tees response bytes chunk-by-chunk as the client reads (crucial when SSE clients close immediately on completion events), and `emptyResponseRetryTransport` retries empty upstream LLM responses.
6. Randomized workspaces (`workspace-apple-123`, `random.RandomInt(6, 36)` in [stage_test_agent_loop.go](file:///home/unknown/Desktop/projects/learning-haven-ui/codecrafter/reference-sources/claude-code-tester/stage_test_agent_loop.go), randomized SKILL.md catalogs in [stage_test_skills_advertise.go](file:///home/unknown/Desktop/projects/learning-haven-ui/codecrafter/reference-sources/claude-code-tester/stage_test_skills_advertise.go)) make hardcoded answers impossible and detect cheating (e.g., catching agents that grep `SKILL.md` lazily instead of advertising metadata up front).
