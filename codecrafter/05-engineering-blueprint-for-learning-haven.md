# 05 — Concrete Engineering Blueprint for `learning-haven-ui`

This blueprint maps our verified CodeCrafters findings directly onto the existing codebase in `/home/unknown/Desktop/projects/learning-haven-ui` (`apps/api`, `apps/web`, `packages/judge`)—identifying what we already have, what creates friction or fragility today, and exact high-leverage upgrades to engineer a **superior** Build Haven platform.

---

## 1. Current Baseline Audit (`learning-haven-ui`)

Inspecting our existing workspace files shows a strong foundation already built:
- **Backend API & Orchestration**:
  - [routes.ts](file:///home/unknown/Desktop/projects/learning-haven-ui/apps/api/src/modules/build-haven/routes.ts): Full DB-driven challenge/stage/language CRUD, `/challenges/:slug/workspace`, `/start`, `/celebrate`, `/progress/:username/:slug/badge.svg`, `/vibe-submit`, and GitHub webhooks.
  - [github.controller.ts](file:///home/unknown/Desktop/projects/learning-haven-ui/apps/api/src/modules/github/github.controller.ts): HMAC-SHA256 verified webhook routing into BullMQ `build-verification`.
  - [build-verification.worker.ts](file:///home/unknown/Desktop/projects/learning-haven-ui/apps/api/src/workers/build-verification.worker.ts): Rate limiting (20 runs/hr), per-stage Docker verification, **ordered Stage 1..N regression testing** before enrollment advancement, proactive silent `runNextStageCheck`, and BullMQ DLQ (`build-verification-dlq`).
  - [service.ts](file:///home/unknown/Desktop/projects/learning-haven-ui/apps/api/src/modules/build-haven/service.ts): Strong Docker hardening (`--network none`, `--memory 512m`, `--cpus 0.5`, `--pids-limit 128`, `--cap-drop ALL`, `--security-opt no-new-privileges:true`, `--read-only`, `--tmpfs /tmp:rw,noexec,nosuid,size=64m`), randomized `BH_RAND_*` env variables, `output_contains`/`output_regex` assertions, secret redaction, and `vibeVerifier`.
- **Frontend Workspace**:
  - [BuildWorkspacePage.tsx](file:///home/unknown/Desktop/projects/learning-haven-ui/apps/web/src/pages/BuildWorkspacePage.tsx), [BuildRepoSetup.tsx](file:///home/unknown/Desktop/projects/learning-haven-ui/apps/web/src/features/build-haven/components/BuildRepoSetup.tsx), [BuildTestRunner.tsx](file:///home/unknown/Desktop/projects/learning-haven-ui/apps/web/src/features/build-haven/components/BuildTestRunner.tsx), `BuildStageSidebar`, `BuildLeaderboardPanel`, `BuildExampleGate`, `StagePassModal`.

### Critical Gaps vs. CodeCrafters Today
1. **High Git/GitHub Onboarding Friction**: [BuildRepoSetup.tsx](file:///home/unknown/Desktop/projects/learning-haven-ui/apps/web/src/features/build-haven/components/BuildRepoSetup.tsx) forces GitHub OAuth + manual clone/push to `main` (`git add . && git commit ... && git push`) before the learner experiences any feedback—causing huge Day-1 drop-off for students.
2. **Fire-and-Forget Live Logs (Drop & Lossy Replay)**: `broadcastLogLine()` in [build-verification.worker.ts](file:///home/unknown/Desktop/projects/learning-haven-ui/apps/api/src/workers/build-verification.worker.ts) pushes individual un-indexed lines over Supabase Broadcast (`try { ... } catch {}`), capped at `200` lines in React state ([BuildWorkspacePage.tsx](file:///home/unknown/Desktop/projects/learning-haven-ui/apps/web/src/pages/BuildWorkspacePage.tsx)); page refresh or tab sleep loses in-flight output.
3. **Slow Cold Clones & Serial Container Restarts**: `runStageVerification` + `runRegressionTests` runs `git clone` -> `fetch` -> `checkout` -> `docker run` **separately for every prior stage** (`1..N`), without BuildKit dependency caching or single-container multi-stage execution! On Stage 15, this clones the repo ~16 times and boots 16 containers serially.
4. **No LLM Proxy Sidecar for AI-Agent Challenges**: Strict `--network none` blocks challenges like *Build your own Claude Code* or *AI Agents*, whereas enabling raw `--network bridge` risks SSRF/abuse.
5. **No Local Non-Mutating CLI Runner**: Learners have no fast `haven test` command (ephemeral branch testing without dirtying `main` commit history) and no `haven ping` instant connection check.

---

## 2. Prioritized Architecture & UX Upgrades (Surpassing CodeCrafters)

### Priority 1 — Hybrid Lossless Log Streaming (Redis Streams + Cursor Poll)
Replace fire-and-forget `log_line` broadcasts using the `redis` (`ioredis`) client already initialized in `apps/api/src/config/redis.ts`:
- **Backend Worker**: Stream container stdout/stderr chunks through a byte-capped `LimitedWriter` (e.g. `1 MB` cap matching `MAX_OUTPUT_BYTES`) into Redis Streams (`XADD bh:logs:<attemptId> * type chunk data <ansiText>`, closing with `type eof`). Publish only a lightweight `"log_available"` wakeup event over Supabase channel `build:${enrollmentId}` (or native `ws`), and upload the final compressed log to object storage when done.
- **API Endpoint**: Add `GET /api/v1/build/attempts/:attemptId/logs?cursor=0-0` reading cleanly from Redis (`XRANGE` / `XREAD`) -> `{ chunks, nextCursor, done }`.
- **Frontend ([BuildTestRunner.tsx](file:///home/unknown/Desktop/projects/learning-haven-ui/apps/web/src/features/build-haven/components/BuildTestRunner.tsx))**: Coalesce wakeup signals (debounced / single in-flight fetch just like Ember's `{ keepLatest: true }`) and support full ANSI color rendering + zero-loss replay across page reloads!

### Priority 2 — Single-Clone, Single-Container Multi-Stage Runner + `/proc` OOM Diagnostics
Fix the `O(N)` git-clone & container startup overhead in [build-verification.worker.ts](file:///home/unknown/Desktop/projects/learning-haven-ui/apps/api/src/workers/build-verification.worker.ts):
- Clone/checkout **once** into `workdir` per submission, pre-compile once if the stage uses a build step (leveraging persistent volume / BuildKit dependency cache keyed by hash of `package-lock.json` / `requirements.txt` / `pom.xml` / `go.mod`), and mount `/workspace` into **one** runner supervisor executing `[currentStage, stage1, stage2, ...]` in **descending order** (fail current stage in 2s instead of wasting time running Stage 1 regression first!).
- Adopt `tester-utils`'s `/proc/<pid>` process-tree RSS polling (`100ms`) or explicit Docker cgroup `OOMKilled` inspection (`docker inspect --format '{{.State.OOMKilled}}'`) so memory explosions report an actionable **"Memory limit exceeded (512 MB)"** instead of raw exit code `137`.

### Priority 3 — Scoped `haven` CLI + Dual-Mode Zero-Friction Onboarding
Combine **both** CodeCrafters' speed and zero-install fallback:
1. **`haven` CLI (`ping` / `test` / `submit`) — fixing CodeCrafters' Security Gap**:
   - Where CodeCrafters relies solely on `repository_id` in `create_submission`, Learning Haven should issue a short-lived, repo-scoped CLI token (`~/.config/learning-haven/credentials.json` or device-code browser auth) validated alongside `repository_id`.
   - `haven ping` immediately verifies git/CLI setup before code edits (`SetupStep` complete -> unlock Stage 1).
   - `haven test` copies uncommitted local edits to `/tmp`, pushes an ephemeral `cli-test-<ts>` ref (not `main`), and streams Redis logs cleanly without cluttering `git log`.
2. **Instant Browser Workspace + Vibe Bridge (Our Advantage Over CodeCrafters!)**:
   - Unlike CodeCrafters, which offers zero browser IDE for students on restricted college lab PCs or mobile/Chromebooks, keep our [CodeWorkspace.tsx](file:///home/unknown/Desktop/projects/learning-haven-ui/apps/web/src/modules/CodeExecutor/CodeWorkspace.tsx) Monaco editor + Vibe/sandbox runner seamlessly synchronized as a **"Cloud Sandbox"** tab alongside **"Local CLI"** & **"Git Push"** inside [BuildRepoSetup.tsx](file:///home/unknown/Desktop/projects/learning-haven-ui/apps/web/src/features/build-haven/components/BuildRepoSetup.tsx).

### Priority 4 — Sandboxed LLM Reverse-Proxy Sidecar for AI Challenges
Enable *"Build your own Claude Code"*, *"AI Agent"*, and *"RAG Pipeline"* challenges securely inside [service.ts](file:///home/unknown/Desktop/projects/learning-haven-ui/apps/api/src/modules/build-haven/service.ts):
- Keep `--network none` on the user container! Instead, mount a Unix domain socket (or isolated internal Docker network pointing **only** to an ephemeral Node/Go LLM Proxy container on `127.0.0.1` / `unix:///tmp/lh-llm.sock`).
- Mirror `claude-code-tester`'s exact pattern: inject `OPENROUTER_BASE_URL` + `dummy-key`, whitelist model slugs + token budgets per stage, record every request JSON body (`RequestRecorder`) and chunked SSE response (`responseRecordingTransport`), apply deterministic stage transforms (`tool_choice: "none"` for tool-advertisement checks), and verify tool-calling / RAG grounding with randomized workspace files.

### Priority 5 — Verified AI Autofix + Concept Gates + Psychology Loops
Upgrade `apps/web` (`BuildWorkspacePage`, `BuildLeaderboardPanel`, `StagePassModal`) using CodeCrafters' proven behavioral hooks paired with Learning Haven's student-first pedagogy:
1. **Verified AI Autofix in `BuildTestRunner`**: When a stage fails, don't just dump static text (`suggested_hint`). Enqueue an agentic hint generator in `apps/api/src/modules/apprenticeship/ai-help.controller.ts` that proposes a diff + conceptual hints, **runs the failing stage Docker test against that diff**, and displays a teal **`Verified`** pill only when the fix actually passes tests—keeping `"Show fixed code"` blurred behind collapsible conceptual hints.
2. **Pre-Stage Concept Cards (Interactive Blocks)**: Inject 2-minute interactive `Concept` checks (`markdown` -> `click_to_continue` -> `concept_question` with per-option explanations) directly inside Stage tabs ("Prerequisite Concepts") so beginners grasp *why* before coding.
3. **Focus-Aware Confetti + Dynamic Rank-Target CTA**: Upgrade [BuildLeaderboardPanel.tsx](file:///home/unknown/Desktop/projects/learning-haven-ui/apps/web/src/features/build-haven/components/BuildLeaderboardPanel.tsx) to include `nextRanksWithScores` thresholds -> rendering `"Complete this stage to hit #7 in LNCT Bhopal"` (combining CodeCrafters' Goal-Gradient CTA with our college-cohort social graph from `uirefrence/image copy.png`), and update `StagePassModal` confetti to use a `document.visibilityState` focus listener when learners switch back from VS Code!
4. **4-Step Commitment Micro-Contract + Pre-Attempt Pedagogy Metrics**: Add `proficiency_level`, `target_cadence`, and `reminders_enabled` during challenge enrollment, and track `hint_expanded` / `median_attempts_to_pass` in our Admin panel so instructors immediately see which stage instructions or test error messages need rewriting.
5. **Reversible "Publish to GitHub" Portfolio Sync**: Let students build frictionlessly on Learning Haven's internal Git/Sandbox first, then unlock a crisp 1-click **"Publish to GitHub"** portfolio showcase export when they finish Stage 1+!
