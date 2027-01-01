# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Self-taught beginners and transitioning developers:** Learners aiming to become backend, DevOps, or data engineers without getting stuck in passive video playlists ("tutorial hell").
- **Students & international learners:** Campus learners and global builders (including India PPP cohorts observed at 78% localized discount) using interactive browser workspaces first before transitioning onto local editors, Git, and CLI tools.
- **Practicing engineers:** Developers revisiting CS fundamentals (algorithms, memory management, cryptography, SQL, Docker, Pub/Sub) via structured courses and targeted drills in Training Grounds.

## Product Purpose

**Boot.dev** is an interactive backend, DevOps, and computer science learning platform structured around opinionated linear career paths and active hands-on coding.

Success means taking a learner from writing their first two-line script in a zero-setup WebAssembly browser workspace through multi-file unit tests, interactive shells, SQL databases, and local CLI-verified portfolio projects (`BookBot`, `Asteroids`, `AI Agent`, `Static Site Generator`, `Pokedex`, `Blog Aggregator`).

## Positioning

Unlike passive video MOOCs or isolated algorithm puzzle boards, Boot.dev pairs text-first concept prompts, a searchable unlocked personal reference (`Spellbook`), a game-framed RPG progression loop, and a graduated execution model (browser Pyodide/Go/Rust/C/SQLite WebAssembly in early chapters -> local terminal + Git + open-source `bootdev` CLI in real engineering projects).

## Operating Context

- Primary desktop and laptop browser experience built on Nuxt 4 + Vue + Pinia + CodeMirror 6, paired with mobile fallback variants (`mobileVariant` `code_blanks`) for tap-to-fill practice without cramped mobile typing.
- Edge-cached Cloudflare + Google Cloud Load Balancer delivery (`api.boot.dev`), real-time WebSocket push events (`wss://api.boot.dev/v1/ws/pushevents`), client-side Web Workers (`py_worker.js`, `go_worker.js`, `js_worker.js`, `ts_worker.js`, `c_worker.js`, `tf_worker.js`, `go_types_worker.js`, `ty_wasm` LSP), and a Go backend + Cloud SQL + Redis origin.
- Graduated transition from in-browser execution (`Chapters 1–3` free interactive across courses, `Ch 4+` read-only funnel with Training Grounds free trial quota) to local workstation tooling via `github.com/bootdotdev/bootdev` (`bootdev login` localhost callback race + `bootdev run -s <uuid>` OS subprocess & stateful HTTP assertions).

## Capabilities and Constraints

### Observed in live platform & captured payloads
- **Career paths & courses:** Linear career tracks (Backend Python & Go / Python & TypeScript, DevOps, Data Analyst) interleaving courses with multi-lesson guided portfolio projects.
- **9 schema-typed lesson modes:** `type_code` (stdout check), `type_code_tests` (`Run` vs `@pytest.mark.submit` `Submit` + locked test file tab), `type_code_sql` (read-only schema migration + query preview), `type_choice` (1-4 keyboard quiz), `type_shell` (browser WorldBanc emulator), `type_cli` (OS-conditional checklists + `noPenaltyOnFail` safety flag + `bootdev` CLI), `type_github_checks`, `type_interview_chat`, and `type_text_input`.
- **Knowledge dock & review:** Side-by-side red/green reference solution diff, contextual output edit-distance hints, `Spellbook` (strictly unlocked per completed lesson), `Notes`, and `Boots` Socratic AI mentor.
- **Gamification & economy:** XP/levels, daily streaks + `Streak Embers` + `Frozen Flame`, `Sharpshooter` streaks + `Armor`, `Gems` + Shop items (`Potion`, `Armor`, `Baked Salmon`, `Seer Stone`, `Frozen Flame`), Daily Quests, Leagues (`Level 10 + 5 lessons in 3 days` anti-smurf gate), Boss Raids, Guilds, and Discord Karma.

### Constraints & Observed Trade-offs
- **Client memory pressure:** Running Pyodide + Pytest + Python `ty_wasm` LSP alongside CodeMirror in one browser tab creates non-trivial Wasm linear memory load on 8GB laptops.
- **Onboarding & penalty anxiety:** The `"can assist... for a price"` warning on Boots/Solution before lesson completion can deter novices from asking legitimate conceptual questions early on.
- **Reference boundary inside Forge (`learning-haven-ui`):** `boot_dev/` is a comparative UX/architecture reference; Forge must **never** copy Boot.dev's text, fantasy branding, item names (`Baked Salmon`, `Seer Stone`, `Boots`), tests, or third-party learner metrics/testimonials.

## Brand Commitments

- Fantasy/arcane backend identity ("Wisdom Stone, Arcane Gold & Starlight") expressed through dark slate stone surfaces, glowing gold primary actions, jewel progress beads, and whimsical mentor titles (`Arcuata-Bold` serif + `DMSans` body).
- Reference note for Forge: study the structural clarity, workspace ergonomics, Spellbook progression, and graduated CLI mechanics while strictly keeping Forge's own *"Calm Open Workshop"* visual system.

## Evidence on Hand

- **Live visual captures:** 25 authenticated browser screenshots (`boot_dev/screenshots/01-projects-collection.png` through `25-lesson-solution-or-completed.png`).
- **DOM & API evidence:** `boot_dev/dom/runtime-and-routes.json` (319 Nuxt routes, 18 Pinia store shapes, 226 live CSS variables) and 11 captured network JSON payloads (`boot_dev/network/`).
- **Architectural synthesis:** `boot_dev/01` through `06` markdown reports grounded in observed runtime files and cloned public CLI/curriculum repositories (`boot_dev/reference-sources/`).

## Product Principles

1. **Practice over passive watching:** Every concept immediately triggers a code edit, terminal action, query, or keyboard-indexed check.
2. **Progressive reveal of complexity:** Hide Git, Docker, and local shell friction until core syntax habits stick; unlock reference Spellbook entries only as concepts are earned.
3. **Inspectable failure without premature spoiling:** Give `Run` vs `Submit` separation, edit-distance nudges, read-only unit test inspection, and deliberate friction before viewing solutions.
4. **Visible momentum everywhere:** Keep progress orbs, streak flame, and chapter counts persistently legible so the next click is unmistakable.
