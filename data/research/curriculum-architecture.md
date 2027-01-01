# Deliverable 2: Master Unified Curriculum Architecture

Everything in this document defines the target **Learning Haven Educational Ecosystem**, designed to unify the strongest patterns from our researched repositories while eliminating duplication, filling verified content gaps, and integrating seamlessly with `learning-haven-ui` (`learning_routes`, `courses`, `chapters`, `steps`, `spellbook_cards`, `problems`, and `build_stages`).

---

## 1. Architectural Principle: Single-Spine Shared Foundations + Differentiated Academies

Rather than repeating "What is a variable?", "What is Git?", or "What is Big O?" across 12 disconnected language courses, Learning Haven separates **transferable conceptual spines** from **language-specific mechanics** and **domain specializations**:

```
                      ┌────────────────────────────────────────┐
                      │  0. STARTING TO PROGRAM (Shared Entry) │
                      │  (Taught inside learner's chosen L0    │
                      │   route: Python or JS recommended)     │
                      └───────────────────┬────────────────────┘
                                          │
          ┌───────────────────────────────┼───────────────────────────────┐
          ▼                               ▼                               ▼
┌───────────────────┐           ┌───────────────────┐           ┌───────────────────┐
│  A. LANGUAGE      │           │  SHARED DEV CORE  │           │  B. DSA ACADEMY   │
│  ACADEMY (12)     │◄─────────►│  Terminal · Git   │◄─────────►│  1 Theory/Visual  │
│  Level 0 → Level 4│           │  Debugging · HTTP │           │  Layer + Multi-   │
│  Unique Language  │           │  Testing · Clean  │           │  Language Labs    │
│  Idioms & Runtime │           │  Code · Security  │           │  (Py/JS/Java/C++/ │
└─────────┬─────────┘           └─────────┬─────────┘           │   Go/Rust)        │
          │                               │                     └─────────┬─────────┘
          └───────────────────────────────┼───────────────────────────────┘
                                          ▼
          ┌───────────────────────────────┴───────────────────────────────┐
          ▼                                                               ▼
┌────────────────────────────────────┐        ┌────────────────────────────────────┐
│  C. FULL-STACK ENGINEERING ACADEMY │        │  D. SPECIALIZED ACADEMIES (11)     │
│  Frontend → Backend → Databases →  │        │  CS Fundamentals · OS · Networks · │
│  Software Eng → Cloud/Delivery     │        │  DB Internals · Architecture ·     │
│  (Portfolio → Multi-Tenant SaaS)   │        │  DevOps/Cloud · AI/ML · GenAI ·    │
└────────────────────────────────────┘        │  Cybersecurity · Mobile · SysDes   │
                                              └────────────────────────────────────┘
```

### Anti-Duplication Rules
1. **Shared Foundations Spine (`foundations-core`):** Git & GitHub collaboration (`swcarpentry/git-novice`, `skills/*`), Unix Shell basics (`swcarpentry/shell-novice`, Boot.dev Linux), HTTP/REST fundamentals, Relational SQL core (`swcarpentry/sql-novice-survey`), Testing principles, and Clean Code/SOLID live as canonical modules linked by all upper paths rather than copy-pasted across courses.
2. **Level 0 Entry Routing:** A learner with zero programming background takes Level 0 **once** in their chosen starter language (Python or JavaScript recommended). When an experienced learner enters a second language (e.g., Python developer learning Go, TypeScript, or Rust), a **15-minute diagnostic test-out** skips generic control-flow basics and routes straight into that language's unique mental model (Go pointers/slices/interfaces, TS structural narrowing, Rust ownership/borrowing)!
3. **Language-Agnostic DSA Theory + Multi-Language Labs:** DSA concepts (Big O intuition, loop invariants, pointer/recursion traces, tree rotations, graph traversal, DP state transitions) are authored **once** in a language-independent visual/trace layer (`visualizer.frames` + mathematical intuition), while learners solve the coding lab in Python, Java, C++, JavaScript, or Go (`problems` + `CodeExecutor` / `Judge0`).

---

## 2. Academy Directory & Cross-Course Prerequisite Graph

| Academy / Track | Target Audience | Entry Prerequisites | Shared Modules Consumed | Unique Differentiated Core |
|---|---|---|---|---|
| **A1. Python** | Zero-to-Pro (Backend, Data, AI) | None (Level 0 included) | Shared Shell/Git, SQL Core, DSA | Object/dunder model, iterators/generators, `venv`/packaging, `asyncio`/GIL, CPython bytecode/GC, CLI/API services |
| **A2. JavaScript** | Zero-to-Fullstack Web | None (Level 0 included) | Shared Shell/Git, HTTP, Browser/DOM | Coercion/equality, closures/lexical scope, prototypes, Event Loop (tasks vs microtasks), DOM/a11y, XSS/CSRF, V8/Node |
| **A3. TypeScript** | JS devs -> Type-Safe Engineers | JS Level 0–1 (or diagnostic) | HTTP, Testing, Shared Backend | Type erasure vs runtime checks, structural typing, discriminated unions, `unknown` validation, generics/mapped types, branded domain invariants |
| **A4. Java** | Zero-to-Enterprise Backend / DSA | None (Level 0 included) | Shared Git/SQL, OOP, Testing | JVM bytecode/stack/heap/GC, static types, `equals`/`hashCode`, records/sealed types, interfaces, generics/wildcards, virtual threads, Maven/Gradle, JDBC/Spring |
| **A5. Go** | Coders -> Concurrent Systems/Cloud | Foundations L0–1 (or diagnostic; self-contained L0 bridge available) | Shared Shell/Git, HTTP, SQL | Value/pointer receivers, slice backing-array semantics, explicit `error` wrapping, implicit interfaces, table-driven/`-race` tests, goroutines/channels/`context`, G-M-P scheduler |
| **A6. C** | Systems / Embedded / CS Core | None (or Python/JS L0) | Shared Shell/Git | Compilation/linking/headers, memory layout & endianness, pointers & pointer arithmetic, stack vs heap `malloc`/`free`, UB & Sanitizers (`ASan`/`UBSan`), POSIX I/O/sockets |
| **A7. C++** | Systems / Game / High-Perf Eng | None (or C/Python L0) | Shared Shell/Git, DSA | Value categories (`lvalue`/`rvalue`), RAII & smart pointers, move semantics, STL containers/ranges, templates & concepts, lock-free/atomics, CMake/ABI |
| **A8. Rust** | Systems / Reliable Backend | Foundations L0–1 recommended | Shared Shell/Git, Testing | Ownership, move semantics, borrowing rules, lifetimes, `Option`/`Result`/`?`, traits/generics, `Send`/`Sync`, `async`/Pin, `unsafe`/FFI auditing |
| **A9. PHP** | Zero-to-Web Backend | None (Level 0 included) | HTML/CSS, HTTP, SQL | PHP 8.x strict types, request-per-execution lifecycle, Composer/PSR, traits/enums, PDO transactions, output escaping/CSRF, OPcache/PHP-FPM |
| **A10. Ruby** | Zero-to-Automation / Rails | None (Level 0 included) | Shared Git, HTTP, SQL | Pure object/message passing, blocks/procs/lambdas, Enumerable pipelines, modules/mixins, Minitest/RSpec, Fibers/Ractors, Rack/Rails foundations |
| **A11. Kotlin** | Android / JVM Backend | Foundations L0–1 (or Java L0) | Shared Git, OOP, Testing | Sound nullability, data/sealed classes, extension functions, builders/DSLs, structured concurrency (coroutines/Flow), Gradle, Ktor/Android |
| **A12. Dart** | Cross-platform / Flutter / Server | None (Level 0 included) | Shared Git, Async, State | Dart 3 sound null safety, records & pattern matching, sealed exhaustive switching, Futures/Streams/Isolates, `pub`, AOT/JIT, Flutter state & accessibility |
| **B. DSA Academy** | Interview & Algorithmic Rigor | Any Language L0–1 | Language CodeExecutor runtime | Cost models, Big O/Theta/Omega, 18 core structures & paradigms, visual traces, amortized analysis, real-world systems selection |
| **C. Full-Stack Academy** | Web Product Engineers | Foundations + Git + Shell | JS, TS, SQL, HTTP, Testing | Semantic HTML/a11y -> CSS -> JS/TS/DOM -> React -> Next.js -> Node/Express (+ Spring Boot elective) -> PostgreSQL/Redis/Mongo -> Docker/CI/Observability -> Multi-tenant SaaS |
| **D1–D11. Other Academies** | CS, Systems, Cloud, AI, Security, Mobile | Explicit per-academy prereq links | Core Languages, Git, Linux, SQL | Original hardware/OS/network/DB labs, MLOps/LLM evals, AppSec sandboxes, scenario-based System Design |

---

## 3. Shared Foundations Modules (Zero Duplication Layer)

Every academy links directly to these reusable shared units rather than re-authoring them:
1. **`shared-terminal-shell`** (7 episodes synthesized from `swcarpentry/shell-novice` + Boot.dev Linux): filesystem navigation, pipes/redirection, permissions, environment variables, shell scripts, `grep`/`find`.
2. **`shared-git-github`** (10 episodes synthesized from `swcarpentry/git-novice` + `skills/introduction-to-github` + `resolve-merge-conflicts`): commits, staging, branching, remotes, pull requests, merge conflict resolution, code review etiquette, basic `bisect`/history safety.
3. **`shared-http-web-protocol`** (6 episodes synthesized from `boot_dev` HTTP Clients + `seed-forge-payments-route.mjs` + MDN): DNS/TCP/TLS mental model, HTTP verbs & status semantics, headers/cookies, JSON serialization, CORS, idempotency & retries.
4. **`shared-sql-relational-core`** (10 episodes synthesized from `swcarpentry/sql-novice-survey` + `exercism/sqlite` + Boot.dev SQL): tables/keys, `SELECT`/`WHERE`/`ORDER`, `JOIN` semantics, `GROUP BY`/aggregates, NULL three-valued logic, parameterized queries (SQLi prevention), basic indexes & transactions.
5. **`shared-testing-debugging`** (6 episodes synthesized from `boot_dev` Unit Tests + `carpentries-incubator/python-intermediate-development`): reading stack traces, rubber-duck & bisection debugging, `run_cases` vs edge-case `submit_cases`, unit vs integration tests, test doubles/fakes.
6. **`shared-security-hygiene`** (5 episodes synthesized from `skills/secure-code-game` + OWASP): never trust client input, injection boundaries (SQL/Shell/XSS), password hashing & secrets hygiene, dependency/supply-chain checks.

---

## 4. Platform Compatibility & Progression Flow in `learning-haven-ui`

Learning Haven's architecture maps 1:1 onto our database schema (`20261230000100` & `20261231000200` migrations):
- **`learning_routes`** -> Top-level Academy Career Paths (`python-foundations`, `backend`, `fullstack`, `dsa-mastery`, `devops`, `data-ai`, `systems-cs`).
- **`learning_route_nodes`** -> Interactive Duolingo + `roadmap.sh` trunk-and-branch node graph linking `course`, `chapter`, `roadmap_topic`, and `project` nodes (`parent_node_id`, `layout_lane`, `resources_json`).
- **`courses`** -> Individual language tracks or domain courses (`route_id`, `track_order`, `course_prerequisites` DAG).
- **`chapters` + `steps`** -> Atomic interactive lessons (`story_hook` -> `doc` -> `visualizer` -> `practice` -> `quiz` -> `task` -> `micro_revision` -> `complete`).
- **`spellbook_cards`** -> Unlockable searchable reference cards earned **only after passing the chapter** (preventing passive cheat-sheet browsing before earning the mental model).
- **`apprenticeship_programs` + `build_stages`** -> Spiral-interleaved multi-file Build Haven projects and adversarial Break Rounds verified in isolated Docker containers or local CLI.
