# 04 — User Experience, Mentality & Learner Psychology

CodeCrafters achieves unusually high retention among intermediate and senior engineers (~$30/mo pricing tier, teams of 5+, low-drop-off multi-week builds) because every screen reduces **setup friction**, creates **micro-commitments**, delivers **variable dopamine rewards in the engineer's natural habitat (terminal/IDE)**, and calibrates **ego-safe struggle**.

---

## 1. Psychological Onboarding Architecture (`/welcome` -> `/introduction` -> `/setup`)

### A. Identity Priming & Adaptive Social Proof (`onboarding-survey-wizard`)
Immediately after GitHub OAuth, `/welcome` (*"Welcome to CodeCrafters — Two quick questions, then pick your first challenge"*) asks:
1. **Usage Purpose** (`Pick pick up a new language`, `Master a language`, `Build portfolio projects`, `Interview prep`, `Not sure yet` + free-form).
   - **Live Hover/Focus Social Proof Matching**: Hovering or keyboard-focusing any pill (`handleOptionPointerEnter` / `handleOptionFocus`) dynamically swaps the testimonial slot underneath to show an engineer matching *that exact goal* (with role, avatar, and company logo from Big Tech/startups), creating instant *"people like me succeed here"* mirroring.
2. **Referral Source** (attribution before catalog exposure).

### B. The 4-Step Micro-Commitment Contract (`PreChallengeAssessmentSectionList`)
Inside `/courses/:slug/introduction`, CodeCrafters **hides `Local Setup`** (`SetupStep.isHidden` while `locked`) until the user completes four tiny 1-click accordions stored directly on `Repository`:
1. **Language** ("Pick your language") -> provisions the private Git repo immediately in the background.
2. **Your level** (`languageProficiencyLevel`: beginner / intermediate / etc.) -> calibrates expectations.
3. **Your pace** (`expectedActivityFrequency`: `every_day`, `few_times_a_week`, `once_a_week`, ...) -> invokes **Implementation Intentions** (*"When I open CodeCrafters few times a week..."*).
4. **Reminders** (`remindersAreEnabled`: `"Yes please"` vs `"I'll pass"`) -> opt-in permission right after committing to a cadence, removing guilt from follow-up lifecycle emails.

### C. Immediate Activation via `codecrafters ping`
Rather than throwing a wall of Docker/webhook instructions at a learner, `Local Setup` boils down to two copyable terminal blocks (`Linux/macOS` vs auto-detected `PowerShell` via `userAgent.isWindows`):
1. `git clone https://git.codecrafters.io/<id> codecrafters-... && cd ...`
2. `curl -fsSL https://codecrafters.io/install.sh | bash && codecrafters ping`
- While the user switches to their terminal, the browser displays a live blinking amber indicator (`"Listening for ping..."`) subscribed over `RepositoryChannel`.
- The instant `ping` runs, both terminal and browser erupt into green confirmation (`🎉 The first stage is now activated`), giving a **"Hello World" dopamine hit in under 90 seconds** without requiring the user to write a line of code first.

---

## 2. Three-Pane IDE-Companion Workspace (No Browser-IDE Tax)

Experienced developers resent cramped web editors. CodeCrafters embraces a **local-first IDE-companion** layout ([03-claude-code-stage.png](file:///home/unknown/Desktop/projects/learning-haven-ui/codecrafter/screenshots/03-claude-code-stage.png)):
- **Left Step Sidebar** (`⌘B` / `Ctrl+B`):
  - Visual progress narrative: `Welcome` -> `Local Setup` -> `Core Stages` -> `Extensions Completed?` switches (users can toggle advanced extensions like *Skills* or *LSP* or *Background Jobs* on/off anytime, creating **autonomy & scope control** instead of a daunting 76-stage monolith).
- **Center Action Canvas**:
  - Top bar shows clean stage slug (`#AQ1`), status pill, light/dark toggle, and 4 focused tabs (`Instructions`, `Code Examples`, `Concepts`, `Forum`).
  - Instructions lead with mental model -> exact protocol/JSON spec -> terminal execution example (`$ ./your_program.sh ...`) -> **"How to pass this stage"** numbered steps (`1. Write code`, `2. Submit code`).
- **Right Live Leaderboard Sidebar**:
  - Anchors social status permanently in peripheral vision (`Top 5` + `"other users"` ellipsis + `2 users above me / you / 2 users below me`).
- **Bottom Sticky Test Runner Bar**:
  - Collapsed cleanly as `"Ready to run tests · Show logs"` when idle; **auto-expands** (`handleDidUpdateTestsStatus`) ONLY on user-triggered evaluation (`!clientTypeIsSystem`), and **auto-collapses + smoothly scrolls to top** on pass so the celebration/next step takes center stage.

---

## 3. Gamification, Zeigarnik Effect & Dopamine Timing

1. **Dynamic Rank-Target CTA (`compute-leaderboard-cta`)**:
   - At the bottom of the right leaderboard, instead of static score numbers, CodeCrafters calculates the exact stage-difficulty math (`very_easy: 5`, `easy: 15`, `medium: 30`, `hard: 50`) against server-supplied `nextRanksWithScores`:
     `"Complete this stage to hit #15120"` (or `"Complete 2 stages to hit #14627"`).
   - This weaponizes the **Goal-Gradient Effect** (effort increases as a concrete rank milestone feels 1 push away) and **Zeigarnik Effect** (an unclosed jump of +7,424 ranks sits visibly next to Stage `#AQ1`).
2. **Focus-Aware Confetti (`confetti.fireOnFocus`)**:
   - Because CodeCrafters runs in VS Code + Terminal, the browser tab is usually in the background when tests pass.
   - Calling `fireOnFocus({ particleCount: 200, spread: 120 })` queues an OffscreenCanvas Web Worker burst that **fires the exact millisecond the developer Cmd-Tabs back to Chrome**—associating CodeCrafters directly with the reward rush!
3. **`codecrafters test` vs `codecrafters submit` Psychology**:
   - `codecrafters test` runs fast on an ephemeral `cli-test-*` branch (descending order: test newest stage first so failures fail fast!). Passing pops `"Tests passed!"` with animated Rive checkmark (`/assets/animations/checkmark_icon.riv`) and waits with a yellow dot (`"Waiting for command... codecrafters submit"`) — encouraging experimentation without polluting `master` history, then giving a clean commit ritual on `submit`.
4. **Habit Badges**:
   - `right-the-first-time` (precision pride), `persistent` (grit after failures), `quick-to-start`, `three-in-a-day` (session momentum), `five-in-a-week` (weekly streak habit).
5. **Proactive "Next Stage Already Implemented" Detection**:
   - System submits check the next stage automatically if passed early, avoiding wasted manual runs.

---

## 4. Struggle Management, Trustworthy AI & Peer Validation

If a learner hits a wall and abandons a challenge, lifetime value drops to zero. CodeCrafters layers **5 graduated safety nets** before frustration causes churn:

1. **Collapsible Hints + Collapsed Official Diff + Blurred Complete Solution**:
   - Each hint expands individually (tracked via `expanded_stage_solution_hint` analytics).
   - The reference patch shows **only the changed hunk** (`Expand 22 lines` via CodeMirror) with a deliberate **"Reveal complete solution"** friction gate (`blurred-overlay`) so learners earn mastery instead of passively skimming spoilers.
2. **Sandboxed & Verified AI Autofix (`autofix-request-card`)**:
   - Generic AI debugging tools hallucinate fixes that don't compile. CodeCrafters streams Autofix agent tool calls with text shimmer (`"Reading..."` -> `"Identifying potential bugs"` -> `"Running tests"` -> `"Finalizing hints"`), **actually runs stage tests against its candidate patch**, and only marks the hint card teal **`Verified`** (*"Tests passed after this hint was applied"*) when the sandbox passes!
   - Even then, the fixed code diff stays behind a blurred **"Show fixed code"** veil while conceptual hints sit collapsed above it (`collapsed_autofix_hint` / `revealed_autofix_diff` events) — prioritizing understanding over copy-paste.
3. **LLM-Curated Community Code Examples (`/code-examples`)**:
   - Paid/unlocked users see 20+ real GitHub submissions curated by **4 automated LLM evaluators** (`community-solution-evaluators`), badged with quality signals (`Concise`, `Editor's choice`, `Helpful / Not helpful` voting) and paired with idiomatic diffs (`file-comparisons`) + `"Publish to GitHub"` / `"View on GitHub"`.
4. **Language-Filtered Inline Comments (`Hints`)**:
   - Stage-bottom comment feed defaults to `Filter by Python` toggle ON, keeping signal high without cross-language noise.
5. **Data-Driven Curriculum Self-Healing**:
   - `course-stage-participation-analysis` monitors `medianAttemptsToCompletion` and `droppedOffAfterAttemptParticipationsCount`, alerting course authors whenever error logs or instructions produce high median retry counts.
   - Stage-2+ completion prompts ask lightweight sentiment + explanation feedback (`course-stage-feedback-submission`) right while context is fresh.

---

## 5. Monetization Psychology (`justforrefrence` Evolution -> Live Dec 2026)

1. **Taste Before Gate + Rotating Monthly Free Challenge (`Free this month`)**:
   - Every paid challenge (`Shell`, etc.) shows full stage specs, instructions, historical logs, and stage structure even when gated (`Paywall Overlay` in `#PN5`), proving quality rather than hiding behind empty sales pages.
   - One flagship paid challenge rotates free every month (`Shell` in May 2026 per `justforrefrence`, `Redis` in Dec 2026 per live catalog `is-free-until: 2026-12-31`), plus Beta challenges (`Claude Code`) are free — acquiring users into deep 3+ stage sunk cost before billing gates apply.
2. **Stage-2 Completion Promotional Discount (`stage_2_completion`)**:
   - `User#activeDiscountForYearlyPlan` prioritizes `affiliate_referral || signup || stage_2_completion` — automatically rewarding learners at the exact dopamine peak of clearing early stages.
3. **Intrinsic Identity Copy Shift (`justforrefrence` -> Dec 2026)**:
   - Evolved from extrinsic salary claims (*"unlock promotions and 5-figure salary jumps"* in `justforrefrence/pages/pay.html`) to senior-craft ethos (*"All great engineers share a pattern. They start with curiosity. Invest in depth."* on live `/pay`).
4. **Friction Removal on Price Page**:
   - Automatic **Purchasing Power Parity** (`50% off` for India via `/api/v1/regional-discounts/current`), **non-recurring framing** (*"One-time payment, no recurring charge"* across `$120 / 3mo`, `$360 / 1yr` -> `$180 PPP`, `$1490 / Lifetime`), built-in **tax ID / employer invoice toggle**, **L&D Expense email template link** (`codecrafters.io/expense`), **$1,000+ Partner Perks**, **Anonymous Mode** (privacy for senior devs building in public), and **Teams 5+** swappable seats + Slack app.

---

## 6. Synthesis for Learning Haven (`uirefrence/` & `cursor_build_haven_platform_requirement.md`)

Looking at `uirefrence/` ([image.png](file:///home/unknown/Desktop/projects/learning-haven-ui/uirefrence/image.png), [image copy.png](<file:///home/unknown/Desktop/projects/learning-haven-ui/uirefrence/image copy.png>)) alongside CodeCrafters reveals a major strategic opportunity for Indian students and college builders:
- **CodeCrafters excels** for self-motivated seasoned devs via local IDE/CLI speed, zero-handholding protocol specs, Rank-target CTAs, Verified Autofix, and BuildKit layer caching—**but** beginners/students often stall on local CLI install errors, Git branching confusion, or reading dense RFCs cold.
- **Learning Haven's edge** combines CodeCrafters' rigorous local/Git build mechanics with **structured pre-stage scaffolding** (`Story Hook` -> `Concept Micro-Quiz` -> `Cheatsheet`, college-cohort rank e.g. `Rank #7 in LNCT`, streaks, Skip Tokens, Pomodoro focus loop, and Vibe/Live-URL verification). Blending both removes beginner drop-off *before* they hit the terminal while preserving real engineering rigor!
