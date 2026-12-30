# 02 — Backend Architecture, Domain Schema (92 Models) & API Surface

## 1. Infrastructure & API Protocol

- **Edge & Origin Stack** (observed in HTTP response headers):
  - **CDN / Proxy**: Cloudflare (`server: cloudflare`, HTTP/3 `alt-svc: h3=":443"`, `cf-cache-status: DYNAMIC`)
  - **Origin Compute**: Render (`x-render-origin-server: Render`, `rndr-id`)
  - **Application Framework**: Ruby on Rails (`application/vnd.api+json`, `x-runtime` typically `20ms–90ms`, `x-request-id`, Rails ActiveStorage signed URLs)
  - **Binary / Log Storage**: AWS S3 (`cc-attachments-production.s3.amazonaws.com` via time-limited presigned URLs)
  - **Realtime & Log Queuing**: ActionCable WebSockets + Redis Streams

---

## 2. Complete Domain Data Model (92 Ember Data / Rails Resources)

Derived from `window.requirejs` model definitions ([all-92-models-summary.md](file:///home/unknown/Desktop/projects/learning-haven-ui/codecrafter/dom/all-92-models-summary.md)):

### A. Curriculum, Courses, Buildpacks & Tester Versions (15 models)
- `course`: `slug`, `name`, `short-name`, `difficulty`, `release-status` (`alpha`, `beta`, `early_access`, `live`, `deprecated`), `is-free-until`, `completion-percentage` (typically `15`), `definition-repository-full-name` (`codecrafters-io/build-your-own-*`), `tester-repository-full-name`, `buildpacks-last-synced-at`, `forum-url`, `frequently-asked-questions`, `testimonials`.
- `course-extension`: `slug`, `name`, `description-markdown`, `position` (e.g., Shell's Quoting, Redirection, Pipelines, History, Background Jobs; Claude Code's `skills`, `lsp`).
- `course-stage`: `slug` (3-char opaque IDs like `yy2`, `aq1`, `pn5`), `name`, `short-name`, `difficulty` (`very_easy` = 5 pts, `easy` = 15 pts, `medium` = 30 pts, `hard` = 50 pts), `is-paid`, `position`, `position-within-course`, `position-within-extension`, `primary-extension-slug`, `secondary-extension-slugs`, `description-markdown-template` (Mustache-rendered client-side with `lang_is_<slug>` & `language_name`!), `concept-slugs`, `community-solution-counts` JSON map by language, `tester-source-code-url`.
- `course-stage-solution`: Official reference solution per stage & language: `changed-files`, `hints-json`, `author-details`, `reviewers-details`.
- `course-stage-screencast`: Community video walkthrough metadata (`author-name`, `canonical-url`, `duration-in-seconds`, `embed-html`, `thumbnail-url`).
- `language`: `slug`, `name`, `track-status` (`live` for `go`, `python`, `rust`; `beta` for 28 others including `c`, `cpp`, `csharp`, `java`, `javascript`, `typescript`, `zig`, etc.), belongsTo `leaderboard` & `primer-concept-group`.
- `course-language-configuration`: `release-status`, `alpha-tester-usernames`.
- `course-language-request`: Tracks learner demand for unsupported language/course pairs.
- `buildpack`: `slug`, `language-version`, `dockerfile-contents`, `is-latest`, `created-at`, `updated-at`.
- `course-tester-version`: `commit-sha`, `tag-name`, `is-latest`, `is-active`, `provisioned-test-runners-count`, `last-activated-at`.
- `course-definition-update`: GitOps CI sync model tracking `old-commit-sha` -> `new-commit-sha`, `definition-file-contents-diff`, `status`, `summary`, `last-error-message`.
- `course-idea` & `course-idea-vote` / `course-extension-idea` & `course-extension-idea-vote`: Public roadmap upvote models sorted by dynamic decay/new threshold (`isNewlyCreated` or `< 100` votes).

### B. Repositories, Submissions, Evaluations & Autofix (9 models)
- `repository`: `clone-url` (`https://git.codecrafters.io/<16_hex>`), `name` (language name), `default-branch-commit-sha`, `default-branch-tree-sha`, `language-proficiency-level`, `expected-activity-frequency`, `reminders-are-enabled`, `submissions-count`, `progress-banner-url`.
- `repository-stage-list` & `repository-stage-list-item`: Materializes per-repo ordered stage progression (`is-current`, `completed-at`, `position`). Note that activating/deactivating extensions mutates this list dynamically!
- `submission`: `client-type` (`cli`, `git`, `system`), `commit-sha`, `tree-sha`, `changed-files`, `commit-is-empty`, `has-changes`, `flakiness-check-status`, `status` (`evaluating`, `success`, `failure`, `error`), `github-storage-html-url` (`https://github.com/codecrafters-bot/assignment-<hex>/commit/<sha>`).
- `submission-evaluation`: `created-at`, `logs-file-url` (presigned S3 URL serving raw ANSI stdout/stderr bytes).
- `autofix-request`: `creator-type`, `changed-files`, `hints-json`, `logstream-id`, `logs-base64`, `result-delay-in-milliseconds`, `status` (`in_progress`, `success`, `failure`, `error`).
- `course-extension-activation`: Records which optional extension tracks a repository enabled (`activated-at`).
- `course-stage-completion`: Explicit completion record linking `(courseStage, repository, submission)` -> triggers badge evaluation & user sync.
- `course-stage-feedback-submission`: `selected-answer`, `explanation`, `status` (`open`, `closed`, `reopened`), `is-acknowledged-by-staff`.
- `course-stage-participation` & `course-stage-participation-analysis`: Funnel health metrics per stage/language (`attempts-count`, `participations-count`, `attempt-percentage`, `attempt-to-completion-percentage`, `dropped-off-before-attempt-participations-count`, `dropped-off-after-attempt-participations-count`, `median-attempts-to-completion`).

### C. Community Code Examples, LLM Evaluators & GitHub Sync (11 models)
- `community-course-stage-solution`: `changed-files`, `highlighted-files`, `added-lines-count`, `removed-lines-count`, `highlighted-lines-count`, `score` (e.g. `900`), `score-reason` (e.g. `"concise"`), `rating-mean`, `rating-standard-deviation`, `is-pinned` ("Editor's choice"), `is-restricted-to-team`, `flakiness-check-status`, `upvotes-count`, `downvotes-count`, `github-repository-name`, `github-repository-is-private`.
- `community-course-stage-solution-comment` & `course-stage-comment`: `approval-status` (`approved`, `rejected`, ...), `subtarget-locator` (line-level anchors), `score`, `upvotes-count`, `downvotes-count`, `parent-comment`.
- `community-solution-evaluator`: Staff-managed LLM judges (observed on stage `#AQ1`: 4 evaluators per solution) with `prompt-template`, `context`, `passed-evaluations-count`, `failed-evaluations-count`, `unsure-evaluations-count`, `status`.
- `community-solution-evaluation` & `trusted-community-solution-evaluation`: Links solutions to evaluator verdicts (`pass`/`fail`/`unsure`), storing both `prompt-file-url` and `logs-file-url` in S3 plus human ground-truth overrides (`trusted-community-solution-evaluation`).
- `community-solution-verification`: Re-verifies older community solutions against new `course-tester-version` releases.
- `community-solution-export`: Temporary GitHub repo export of a community solution (`github-repository-url`, `expires-at`, `status`).
- `community-solutions-analysis`: Aggregate stats (`changed-lines-count-distribution`, upvotes/downvotes per stage/language).
- `solution-comparison`: Pairwise ranking comparisons (`first-solution`, `second-solution`, `result`, `explanation`).
- `github-app-installation` (`status`, `github-configure-url`) & `github-repository-sync-configuration` (`github-repository-id`, `github-repository-name`, `last-sync-status`, `last-synced-at`).

### D. Concepts, Leaderboards, Contests & Badges (12 models)
- `concept`: `slug`, `title`, `description-markdown`, `status`, `blocks` JSON array (`markdown`, `click_to_continue`, `concept_question`).
- `concept-question`: `slug`, `query-markdown`, `options` (`text_markdown`, `is_correct`, `explanation_markdown`).
- `concept-group`: Ordered track primer modules (`concept-slugs`, `concepts`).
- `concept-engagement`: Tracks `current-progress-percentage`, `started-at`, `last-activity-at`, `completed-at`.
- `code-walkthrough`: Guided multi-section interactive code breakdowns (`sections`, `hacker-news-url`).
- `leaderboard` (`highest-possible-score`, e.g., `12210` for Python/Go), `leaderboard-entry` (`score`, `score-updates-count`, `related-course-slugs`, `is-banned`, `latest-score-update`), `leaderboard-score-update` (`delta`, `description`, `triggered-at`), `leaderboard-rank-calculation` (`rank`, `next-ranks-with-scores`: precomputed score->rank curve for next ~50 thresholds), `course-leaderboard-entry` (`completed-stage-slugs`, `status`, `current-course-stage`).
- `contest`: Time-boxed coding competitions (`starts-at`, `ends-at`, 24-hour delayed leaderboard reveal `leaderboardEntriesRevealedAt`, `prize-details-markdown`).
- `badge` & `badge-award`: Behavioral achievement badges (`right-the-first-time`, `persistent`, `quick-to-start`, `three-in-a-day`, `five-in-a-week`).

### E. Users, Telemetry, Growth, Billing, Gifts, Teams & Institutions (31+ models)
- `user`: Identity (`username`, `github-username`, `primary-email-address`, `avatar-url`), roles (`is-admin`, `is-staff`, `is-vip`, `is-affiliate`, `is-codecrafters-partner`, `is-concept-author`), entitlements (`vip-status-expires-at`, `codecrafters-partner-status-expires-at`, `has-active-free-usage-grants`, `has-anonymous-mode-enabled`), A/B feature flags (`feature-flags`), `user-profile-event` (activity timeline feed).
- `session`, `email-address`, `feature-suggestion`, `onboarding-survey`, `site-feedback-submission`, `analytics-event`, `view`, `upvote`, `downvote`.
- `regional-discount` (`country-name`, `percent-off`, e.g. `50%` for India), `promotional-discount` (`type`: `affiliate_referral`, `signup`, `stage_2_completion`, `membership_expiry`, `percentage-off`, `expires-at`, `used-at`), `free-usage-grant` (`source-type`, `activates-at`, `expires-at`).
- `individual-checkout-session`, `individual-payment-method-update-request`, `subscription`, `membership-purchase`, `legacy-membership-purchase`, `charge`, `invoice`, `gift-payment-flow`, `membership-gift`, `perk`.
- `referral-link`, `referral-activation`, `affiliate-link`, `affiliate-referral`, `affiliate-earnings-payout`.
- `team`, `team-membership`, `team-payment-flow` (`stripe-setup-intent-client-secret`, `committed-seats`, `number-of-seats`), `team-payment-method`, `team-payment-method-update-request`, `team-pilot`, `team-subscription`, `slack-integration`.
- `institution`, `institution-membership-grant-application`, `institution-membership-grant`.

---

## 3. REST, Custom RPC & CLI Service Endpoints

### JSON:API Standard Resources + Custom Actions (`/api/v1/*`)
- `GET /users/current?include=...`
- `POST /users/:id/sync-feature-flags` · `POST /users/:id/sync-username-from-github` · `GET /users/:id/top-language-leaderboard-slugs` · `GET /users/:id/next-invoice-preview`
- `POST /analytics-events` *(first-party analytics endpoint returning `{ id: "dummy-id" }` in ~24ms)*
- `GET /courses?include=extensions,stages.solutions.language,language-configurations.language,...`
- `POST /courses/:id/sync-course-definition-updates` · `sync-course-tester-versions` · `sync-buildpacks`
- `POST /course-tester-versions/:id/activate` · `deprovision`
- `POST /course-definition-updates/:id/apply`
- `GET /repositories?course_id=...&include=...` · `POST /repositories/:id/update-buildpack` · `update-tester-version` · `fork`
- `GET /logstreams/:logstream_id/poll?cursor=...` *(hybrid cursor poll)*
- `GET /community-course-stage-solutions?course_stage_id=...` · `GET /community-course-stage-solutions/for-admin`
- `GET /community-course-stage-solutions/:id/file-comparisons` · `POST .../unvote`
- `POST /community-solution-evaluations/generate_for_evaluator` · `generate_for_solutions` · `POST .../regenerate`
- `POST /community-solution-evaluators/:id/deploy` · `regenerate_all_evaluations`
- `POST /community-solution-exports/:id/mark-as-accessed`
- `GET /github-app-installations/:id/accessible-repositories` · Browser OAuth launch `/github_app_installations/start?repository_id=...`
- `GET /leaderboard-entries?leaderboard_id=...&filter_type=top|around_me` · `GET/POST /leaderboard-rank-calculations`
- `GET /regional-discounts/current` *(IP geolocation PPP lookup)*
- `POST /gift-payment-flows/:id/generate-checkout-session` · `PATCH /membership-gifts/:id?management_token=...` · `POST .../redeem`
- `POST /team-payment-flows/:id/attempt-payment` · `first-invoice-preview` · `reset-payment-details`
- `POST /perks/:id/claim` · `POST /concepts/:id/update-blocks` · `POST /sessions/logout`

### CLI Service Endpoints (`/services/cli/*`)
Called directly by the Go CLI (`https://backend.codecrafters.io`):
- `POST /services/cli/ping` -> `{ actions: [...] }`
- `POST /services/cli/create_submission` (`repository_id`, `commit_sha`, `command`: `"test"|"submit"`, `stage_selection_strategy`: `"current_and_previous_descending"|"current_and_previous_ascending"`) -> `{ id, commit_sha, actions, is_error, error_message }`
- `GET /services/cli/fetch_submission?submission_id=...`
- `GET /services/cli/fetch_autofix_request?submission_id=...`
- `GET /services/cli/fetch_test_runner_build?build_id=...`
- `GET /services/cli/fetch_dynamic_actions?event_name=...&event_params=...`

---

## 4. Key Architectural Design Choices & Tradeoffs

1. **First-Party Analytics + Dual Attribution**: Routing behavioral clicks (`expanded_stage_solution_hint`, `revealed_autofix_diff`, `plan_selected`) through `/api/v1/analytics-events` ensures stage funnel analytics and ad attribution survive client-side ad blockers while still enriching Rails DB records.
2. **Server-Computed Rank Thresholds**: Returning `next-ranks-with-scores` (top ~50 rank thresholds above user score) lets the Ember client compute dynamic rank projections (`"Complete this stage to hit #15120"`) offline without extra API roundtrips after every UI hover or stage click.
3. **Immutable Evaluation Logs in S3 + Transient Redis Streams**: Live streams are ephemeral in Redis; once completed, `SubmissionEvaluation#logsFileUrl` points directly to S3 pre-signed URLs so Rails never proxies static MBs of historical test logs.
4. **JSON Schema / Mustache Templates in Stage Definitions**: Stage Markdown (`description-markdown-template`) and Course Definitions live in GitHub repos (`codecrafters-io/build-your-own-*`) and sync via GitOps (`course-definition-update`), giving full PR review, versioning, and instant rollback for curriculum authors.
