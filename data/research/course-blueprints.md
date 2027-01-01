# Deliverable 3: Complete Topic-by-Topic Course Blueprints & Project Specifications

All blueprints follow the **10-Point Authoring Standard** ([authoring-standard.md](file:///home/unknown/Desktop/projects/learning-haven-ui/data/research/authoring-standard.md)) and map onto `learning-haven-ui` (`courses`, `chapters`, `steps`, `spellbook_cards`, `problems`, `build_stages`). Full runnable V1 interactive implementations for the top 5 languages live in `data/courses/{python,javascript,typescript,java,go}/`.

---

## 1. Shared Foundations & Project Spec Template

### Shared Foundations Spine (Reused Across Tracks, Zero Duplication)
- **Shared Module S1 — Unix Shell & Workspace (`shared-terminal-shell`, 5h):** Navigation (`pwd`/`ls`/`cd`), file manipulation & permissions (`chmod`), pipes & redirection (`|`/`>`/`grep`/`find`), environment variables & `PATH`, shell scripts & exit codes. *(Adapted from `swcarpentry/shell-novice` + `Boot.dev` Linux).*
- **Shared Module S2 — Git & Collaboration (`shared-git-github`, 6h):** Snapshots & staging (`init`/`status`/`add`/`commit`), diffs & history (`log`/`diff`), branching & merging, remote sync & pull requests, merge conflict resolution, `bisect` debugging. *(Adapted from `swcarpentry/git-novice` + `skills/introduction-to-github` + `skills/resolve-merge-conflicts`).*
- **Shared Module S3 — Relational SQL Core (`shared-sql-relational-core`, 10h):** Tables/schemas/primary & foreign keys, filtering/sorting (`SELECT`/`WHERE`/`ORDER BY`), aggregation & `GROUP BY`/`HAVING`, `NULL` three-valued logic, `INNER`/`LEFT` joins, parameterized queries (SQL injection defense), transactions & indexes intro. *(Adapted from `swcarpentry/sql-novice-survey` + `exercism/sqlite` + `Boot.dev` SQL).*

### Standard Project Specification Schema (Applied to Every Project Below)
Every project stage across all academies ships with:
1. **Problem Statement & Story** · 2. **Explicit Requirements & Non-Goals** · 3. **Prerequisites** · 4. **Starter Scaffold (optional)** · 5. **Sequential Milestones** · 6. **Automated Test Cases (`run_cases` + `submit_cases`)** · 7. **Acceptance Criteria** · 8. **Graduated Hints** · 9. **Optional Reference Implementation** · 10. **Extension Challenges**

---

## 2. Programming Language Academy (All 12 Languages — Levels 0 to 4)

### 2.1 Python (`python-zero-to-production` · 130–170h · Zero Prereqs)
**Audience:** Complete beginners through backend/data engineers. **Outcomes:** Write clean, typed, tested Python; explain object/iterator/async mechanics and CPython runtime; build and deploy CLI tools and production APIs. **Live V1 Course:** [data/courses/python/](file:///home/unknown/Desktop/projects/learning-haven-ui/data/courses/python/).

- **Level 0 — Absolute Beginner (22h)**
  - *M0.1 How Python Runs Code:* Interpreter vs script execution, `print()`, syntax vs runtime errors, tracebacks. *Obj:* Predict output of multi-line prints and diagnose `SyntaxError`.
  - *M0.2 Variables, Objects & Types:* Name-to-object binding, `int`/`float`/`str`/`bool`, dynamic typing vs strong typing, f-strings, `input()`. *Obj:* Trace variable rebinding without confusing names for boxes.
  - *M0.3 Functions & Scope Intuition:* `def`, parameters vs arguments, `return` vs `print`, local vs global lookup, docstrings. *Obj:* Refactor duplicate expressions into pure returning functions.
  - *M0.4 Boolean Logic & Branching:* Comparisons, `and`/`or`/`not`, truthiness traps (`""`, `0`, `[]`, `None`), `if`/`elif`/`else`, guard clauses. *Obj:* Implement multi-rule validation using flat early returns.
  - *M0.5 Loops & Accumulators:* `for` over `range`/sequences, `while` termination invariants, `enumerate`, nested loop tracing. *Obj:* Trace loop state frame-by-frame and eliminate infinite loops.
- **Level 1 — Programming Foundations (32h)**
  - *M1.1 Strings & Slicing:* Immutability, indexing/negative indices, slicing `[start:stop:step]`, `.strip()`/`.split()`/`.join()`, UTF-8 text vs bytes. *Obj:* Parse structured log lines without regex fragility.
  - *M1.2 Lists, Tuples & Aliasing Traps:* Mutability, aliasing (`b = a` vs `a.copy()`), shallow vs deep copies, comprehensions, tuple unpacking. *Obj:* Diagnose and prevent shared-reference mutation bugs.
  - *M1.3 Dictionaries & Sets:* Hash lookups (`O(1)` intuition), `.get()`/`.setdefault()`, frequency counting, set algebra (`&`, `|`, `-`), unhashable key errors. *Obj:* Deduplicate and aggregate dataset records in linear time.
  - *M1.4 Testing, Debugging & Exceptions:* `pytest` (`run_cases` vs edge `submit_cases`), stack traces, `try`/`except`/`else`/`finally`, `raise ValueError`. *Obj:* Write regression tests before patching boundary failures.
  - *M1.5 Files, Modules & `venv`:* `pathlib.Path`, `with open(...)`, JSON/CSV parsing, package imports, `venv` & `pip`/`pyproject.toml`. *Obj:* Build a repeatable local environment and parse malformed CSV safely.
- **Level 2 — Intermediate Python Mastery (38h)**
  - *M2.1 Python Data Model & OOP:* `__init__`, `__repr__`, `__eq__`, `@dataclass`, properties, composition over inheritance, invariants. *Obj:* Model domain entities with validated state transitions.
  - *M2.2 Iterators, Generators & Decorators:* `__iter__`/`__next__`, `yield` lazy pipelines, closures, `functools.wraps`, `contextlib`. *Obj:* Stream multi-GB logs in constant memory using generators.
  - *M2.3 Type Hints & Protocols:* `typing` generics, `Optional`/`Union`, `Protocol` structural subtyping, `mypy`/`pyright` checks. *Obj:* Enforce static contracts across module boundaries.
  - *M2.4 Async Concurrency & Parallelism:* Event loop, `async`/`await`, `asyncio.gather`, `Semaphore` bounded concurrency, cancellation, threads vs processes, GIL scope (3.13+ free-threaded notes). *Obj:* Build a rate-limited async fetcher with deterministic tests.
- **Level 3 — Advanced Mastery (22h)**
  - *M3.1 CPython Internals:* Bytecode (`dis`), frame stack, reference counting + cyclic GC, `__slots__` memory layout. *Obj:* Explain object memory overhead and GC cycles.
  - *M3.2 Profiling, Optimization & Security:* `timeit`, `cProfile`, algorithmic vs constant-factor wins, path traversal, `pickle` RCE hazard, parameterized SQL. *Obj:* Profile a slow pipeline and verify 5x speedup with benchmarks.
- **Level 4 — Professional Application (25h)**
  - *M4.1 CLI & Packaging:* `argparse`/subcommands, exit codes, structured JSON logging, wheel building, CI matrix (`pytest` + `ruff`). *Obj:* Publish a documented CLI package.
  - *M4.2 Production HTTP & SQL Services:* FastAPI/HTTP handlers, Pydantic boundary validation, SQLite/PostgreSQL migrations, health checks, containerization. *Obj:* Ship a tested, observable service.

**Python Project Ladder (Full Specs):**
1. *L0 — Tip & Tax Ledger Calculator:* Requirements: handle integer paise/cents, reject negative totals, format receipt. Tests: 6 boundary inputs. Hints: integer arithmetic, early return. Ext: currency split across N diners.
2. *L0 — Number Guessing Game with Attempt Budget:* Requirements: bounded binary range, invalid non-numeric input loop, deterministic RNG seed for testing. Tests: mocked input stream. Ext: adaptive hints ("warmer/colder").
3. *L1 — To-Do CLI (`todo.py`):* Milestones: add/list/done/delete -> JSON persistence via `pathlib` -> corrupted JSON recovery -> CLI flags. Tests: `tmp_path` pytest fixtures. Ext: priority tags & due-date filter.
4. *L1 — Smart File Organizer:* Requirements: scan directory safely without following dangerous symlinks, classify by extension, dry-run mode, collision-safe renaming, undo log. Tests: nested temp trees. Ext: SHA-256 duplicate detector.
5. *L2 — Expense Tracker & Analytics Engine:* Requirements: CSV/JSON import, category rollups, malformed row quarantine report, generator streaming, type-checked models. Ext: monthly anomaly alert.
6. *L2–3 — Bounded Async Webhook/Job Worker:* Requirements: `asyncio.Queue`, configurable concurrency `Semaphore`, exponential backoff retries, graceful `SIGTERM` drain, dead-letter file. Tests: fake transport fault injection.
7. *L4 — Production HTTP Ledger Service:* Requirements: REST API + SQLite/Postgres persistence, idempotency key validation, structured logs, `/health`, Dockerfile, CI workflow, runbook.

---

### 2.2 C (`c-systems-and-memory` · 140–200h · Zero Prereqs)
**Audience:** Beginners wanting deep machine understanding & systems engineers. **Outcomes:** Reason precisely about bytes, addresses, pointers, manual heap lifetimes, undefined behavior, sanitizers, and POSIX systems programming.

- **Level 0 — First Compiled Code (24h)**
  - *M0.1 Compilation Pipeline:* Preprocessing -> Compiling -> Assembling -> Linking (`gcc`/`clang -Wall -Wextra -Werror`), `main()`, `printf`, compiler diagnostics. *Obj:* Interpret compiler warnings and trace build stages.
  - *M0.2 Types, Representation & Overflow:* `int`, `size_t`, `char`, signed/unsigned representation, two's complement, integer overflow UB. *Obj:* Predict byte widths with `sizeof` and prevent sign-conversion bugs.
  - *M0.3 Control Flow & Functions:* `if`/`switch` fallthrough hazards, `for`/`while`, declarations vs definitions, pass-by-value semantics. *Obj:* Trace call frames and spot missing `break` defects.
- **Level 1 — Arrays, Strings & Structs (32h)**
  - *M1.1 Arrays & C-Strings:* Contiguous layout, NUL-terminated `char[]`, buffer overflow risks, `snprintf`/`fgets` vs banned `gets`/`strcpy`. *Obj:* Write bounds-checked string parsing.
  - *M1.2 Structs, Enums & Headers:* `struct` memory layout, `typedef`, `enum`, `.h` include guards vs `.c` translation units, `static` internal linkage. *Obj:* Split a multi-file C program cleanly with `Makefile`.
  - *M1.3 File I/O & Error Codes:* `FILE*`, `fopen`/`fread`/`fwrite`/`fclose`, `errno`, `perror`, checking every return value. *Obj:* Handle partial reads and resource cleanup on error paths.
- **Level 2 — Pointers, Memory & Correctness (45h)**
  - *M2.1 Addresses & Pointer Mechanics:* `&` address-of, `*` dereference, `NULL`, array-to-pointer decay, pointer arithmetic scaled by `sizeof(*p)`. *Obj:* Draw stack memory diagrams showing multi-level pointers.
  - *M2.2 Stack, Static & Heap Lifetimes:* `malloc`/`calloc`/`realloc`/`free`, dangling pointers, double-free, leaks, ownership conventions in C APIs. *Obj:* Implement a growable dynamic vector (`vec_push`, `vec_free`) safely.
  - *M2.3 `const`, Aliasing & Sanitizers:* `const T*` vs `T* const`, strict aliasing, `AddressSanitizer` (`-fsanitize=address,undefined`), `Valgrind`, unit testing (`Unity` / `assert`). *Obj:* Hunt and repair 5 seeded memory/UB defects using ASan output.
- **Level 3 — Systems Internals & Performance (30h)**
  - *M3.1 Bitwise Ops, Alignment & Endianness:* Masks/shifts, struct padding/alignment, `offsetof`, network byte order (`htonl`). *Obj:* Pack/unpack binary packet headers deterministically.
  - *M3.2 Function Pointers & Void* Generic APIs:* `qsort`-style callbacks, opaque `struct` handles, jump tables. *Obj:* Implement a generic dynamic hash map using `void*` callbacks.
  - *M3.3 POSIX Processes, Signals & Sockets:* `fork`/`exec`/`waitpid`, pipes, signal-safe handling, TCP sockets, `libFuzzer` fuzzing malformed inputs. *Obj:* Fuzz-test a binary parser until zero crashes across 1M inputs.
- **Level 4 — Professional C Engineering (25h)**
  - *M4.1 Libraries, ABI & Release:* Header-only vs shared `.so` API contracts, `pkg-config`, CMake/Meson, defensive bounds invariants, CI sanitizer matrix. *Obj:* Deliver a documented, sanitizer-clean C library + CLI.

**C Project Ladder:** (1) Unit Converter CLI -> (2) Bounded Hangman / Guessing Game -> (3) Safe CSV Record Analyzer (using `fgets` + `strtol`) -> (4) Dynamic Vector & String Arena Library (ASan-verified) -> (5) Binary File Indexer & Hex Inspector -> (6) Multi-Client POSIX TCP Echo/KV Protocol Client & Server (fuzz-tested).

---

### 2.3 C++ (`cpp-modern-systems` · 160–230h · Zero Prereqs)
**Audience:** Beginners through systems/engine/quant engineers. **Outcomes:** Write modern C++20/23 using value semantics, RAII, smart pointers, STL algorithms/ranges, templates/concepts, and thread-safe concurrency without C-with-classes antipatterns.

- **Level 0 — Toolchain & Core Syntax (24h):** `g++`/`clang++ -std=c++20 -Wall -Wextra`, `std::cout`/`std::string`, functions, references (`&`) vs copies, loops/branches.
- **Level 1 — Standard Containers & Value Semantics (34h):** `std::vector`, `std::string_view`, `std::array`, `std::unordered_map`, `std::optional`/`std::expected`, structured bindings, `const` correctness, header/source separation & CMake basics.
- **Level 2 — Object Model, RAII & Abstraction (52h):**
  - *Classes & Invariants:* Constructors, member initializer lists, `explicit`, `class` invariants, composition vs inheritance.
  - *RAII & Resource Lifetimes:* Deterministic destructors, Rule of Zero / Rule of Five, `std::unique_ptr`, `std::shared_ptr`/`weak_ptr` cycle traps.
  - *Move Semantics & Value Categories:* `lvalue` vs `rvalue`, `std::move`, move constructors/`noexcept` reallocation optimization.
  - *Templates, Concepts & Ranges:* Function/class templates, C++20 `concept`/`requires`, iterators, `<algorithm>` & `std::ranges` pipelines, lambdas & captures, Catch2/GoogleTest.
- **Level 3 — Systems Internals & Concurrency (34h):** Memory layout/vtable cost, undefined behavior & `ASan`/`TSan`/`UBSan`, custom arena allocators, `std::jthread`, `std::mutex`/`scoped_lock`, `std::atomic` memory ordering basics, microbenchmarking.
- **Level 4 — Professional C++ Delivery (26h):** CMake packaging (`find_package`), ABI & header hygiene, fuzzing (`libFuzzer`), CI sanitizer matrix, building a concurrent log analyzer + reusable library.

**C++ Project Ladder:** (1) Console Quiz Engine -> (2) Inventory CLI (`std::map` + file persistence) -> (3) RAII File & Config Parser (`unique_ptr` + `string_view`) -> (4) Generic Templated Ring Buffer & LRU Cache (concept-constrained, Catch2 tests) -> (5) Multi-threaded Log Search Indexer (TSan clean) -> (6) Packaged CMake Library + Consumer App.

---

### 2.4 Java (`java-oop-jvm-engineering` · 140–200h · Zero Prereqs)
**Audience:** Beginners through enterprise/backend/Android-adjacent JVM developers. **Outcomes:** Master static OOP design, `equals`/`hashCode`, records/sealed hierarchies, generics/PECS, streams, JUnit 5, JVM GC/memory tuning, virtual threads, and HTTP/SQL services. **Live V1 Course:** [data/courses/java/](file:///home/unknown/Desktop/projects/learning-haven-ui/data/courses/java/).

- **Level 0 (22h):** Ch 1 Bytecode & JVM (`javac`/`java`, `Main.main`, compile vs runtime errors); Ch 2 Primitives, overflow, `String` pool & `.equals` vs `==`; Ch 3 Control flow, methods, call-stack frames.
- **Level 1 (34h):** Ch 4 Arrays vs `ArrayList`, bounds safety; Ch 5 `HashMap`/`HashSet` & `equals`/`hashCode` contract; Ch 6 Classes, encapsulation, `this`, protecting domain invariants; Ch 7 Modern `record`, rich `enum`, sealed types, `Optional`.
- **Level 2 (44h):** Ch 8 Interfaces, composition vs inheritance, `Comparable`; Ch 9 Checked vs unchecked exceptions, `try-with-resources`, `nio.file.Path`; Ch 10 Generics, type erasure, bounded wildcards (PECS); Ch 11 Lambdas, Streams, JUnit 5 testing & fakes.
- **Level 3 (28h):** Ch 12 JVM stack vs heap, classloading, escape analysis, G1/ZGC & JFR profiling; Ch 13 Threads, `ExecutorService`, synchronization, `ConcurrentHashMap`, Java 21+ Virtual Threads.
- **Level 4 (32h):** Ch 14 Maven/Gradle, JDBC `PreparedStatement` transactions & pooling, dependency security; Ch 15 HTTP/Spring Boot architecture, validation, structured logging, health checks, JAR containerization.

**Java Project Ladder:** (1) Precision Unit Converter CLI -> (2) GuildVault Contact/Account Manager -> (3) Immutable Domain Ledger (records + sealed outcomes + JUnit 5) -> (4) File-Backed Inverted Text Index (`Path` + Streams) -> (5) Concurrent Task Processor (Virtual Threads + `ConcurrentHashMap`) -> (6) JDBC + HTTP REST Service packaged as Dockerized JAR.

---

### 2.5 JavaScript (`javascript-browser-and-async` · 130–180h · Zero Prereqs)
**Audience:** Complete beginners through web/Node engineers. **Outcomes:** Understand coercion, lexical closures, prototype chains, Event Loop task/microtask ordering, accessible DOM manipulation, browser security (XSS/CSRF), and Node APIs. **Live V1 Course:** [data/courses/javascript/](file:///home/unknown/Desktop/projects/learning-haven-ui/data/courses/javascript/).

- **Level 0 (22h):** Ch 1 Browser/Node execution & expressions; Ch 2 `let`/`const`, primitives & coercion traps (`===` vs `==`, `NaN`); Ch 3 Functions, arrows & pure returns; Ch 4 Control flow, `??`, truthiness, loops.
- **Level 1 (36h):** Ch 5 Arrays, objects & reference aliasing, `Map`/`Set`; Ch 6 Higher-order pipelines (`map`/`filter`/`reduce`); Ch 7 Lexical scope & closures (factory state, loop closure trap); Ch 8 DOM, event delegation, `textContent` vs XSS, keyboard/ARIA accessibility; Ch 9 Errors, ES modules, unit testing.
- **Level 2 (36h):** Ch 10 Prototypes, `this` binding rules & `class`; Ch 11 Event Loop (call stack, macrotask queue vs microtask queue visual trace); Ch 12 Promises, `async`/`await`, `fetch`, `Promise.allSettled`, `AbortController` cancellation & UI states.
- **Level 3–4 (38h):** Ch 13 V8 hidden classes/JIT, GC, memory leaks (detached DOM/listeners), Web Workers; Ch 14 Browser & API security (XSS, CSRF, CSP, URL validation, cookies vs `localStorage`); Ch 15 Node.js runtime, HTTP/Express API, structured logging & integration tests.

**JS Project Ladder:** (1) Interactive Tip/Ledger Calculator -> (2) Keyboard-Accessible Kanban Board (DOM delegation + ARIA + `localStorage`) -> (3) Debounced Search UI (`AbortController` + loading/error/empty states) -> (4) XSS-Hardened Markdown Note App -> (5) Chrome/Browser Tab Clipper Extension -> (6) Tested Node.js REST API.

---

### 2.6 TypeScript (`typescript-type-systems-to-backend` · 75–115h · Prereq: JS Basics or Diagnostic)
**Audience:** JS developers scaling into large codebases & backend APIs. **Outcomes:** Model domains via discriminated unions & exhaustiveness, enforce zero-trust runtime validation at I/O boundaries, author clean generics/mapped types, prevent type-erasure bugs, and ship typed Node/PostgreSQL services. **Live V1 Course:** [data/courses/typescript/](file:///home/unknown/Desktop/projects/learning-haven-ui/data/courses/typescript/).

- **Level 0 (12h):** Ch 1 Compile-time proof vs runtime erasure (`tsc --strict`); Ch 2 Primitives, tuples, `interface` vs `type`, `readonly`; Ch 3 Function signatures, structural typing, excess property checks.
- **Level 1 (24h):** Ch 4 Unions & control-flow narrowing (`typeof`, `in`, `is`); Ch 5 Discriminated unions & `never` exhaustiveness; Ch 6 `unknown` vs `any` & runtime JSON boundary parsing; Ch 7 `tsconfig.json`, `noUncheckedIndexedAccess`, typed `Result` error modeling, ESM modules.
- **Level 2 (28h):** Ch 8 Generics & `<T extends ...>` constraints; Ch 9 `keyof`, indexed access & utility types (`Pick`/`Omit`/`Record`/`Awaited`); Ch 10 Mapped, conditional (`infer`) & template literal types; Ch 11 Classes, variance, async types & Vitest typed mocks.
- **Level 3–4 (30h):** Ch 12 Type erasure traps & branded nominal types (`Paise`, `UserId`); Ch 13 Compiler internals, `satisfies`, type-check perf & `.d.ts` authoring; Ch 14 Typed HTTP/Postgres row mapping (`BIGINT` -> safe int) & idempotency conflicts; Ch 15 `package.json` `exports`, semver compatibility, Docker Node-TS service & CI.

**TS Project Ladder:** (1) Strict Payment Input Validator -> (2) Discriminated State Machine Engine -> (3) Branded-Type Ledger Mapper -> (4) Concurrent Idempotent REST + PG Backend -> (5) Published Typed API Client Package (`npm` exports + `.d.ts`).

---

### 2.7 Go (`go-systems-and-concurrency` · 115–160h · Foundations L0 or Self-Contained L0 Bridge)
**Audience:** Programmers and aspiring backend/infrastructure engineers. **Outcomes:** Write idiomatic Go with explicit error wrapping, safe slice/pointer handling, implicit interfaces, table-driven & `-race` tests, goroutines/channels/`context`, and graceful HTTP/SQL services. **Live V1 Course:** [data/courses/go/](file:///home/unknown/Desktop/projects/learning-haven-ui/data/courses/go/).

- **Level 0 (16h):** Ch 1 Packages, `main()`, `go run`/`build`, `gofmt`; Ch 2 Static types, `:=`, zero values, UTF-8 strings vs bytes vs runes; Ch 3 Functions, multiple return values, guard clauses.
- **Level 1 (30h):** Ch 4 Structs, methods, pointers (`*T` vs `&x`), value vs pointer receivers; Ch 5 Arrays vs slices, `len`/`cap`, `append` backing-array aliasing bug; Ch 6 Maps, `range`, comma-ok idiom, nil-map trap; Ch 7 Explicit `error` values, `errors.Is`/`As`, `%w` wrapping, `defer`.
- **Level 2 (30h):** Ch 8 Implicit interfaces (`io.Reader`/`Writer`), small interfaces, type switches; Ch 9 `go.mod`, visibility, table-driven tests (`t.Run`), `httptest`, fuzzing & benchmarks; Ch 10 Generics (`comparable`/`any`), `encoding/json`, HTTP clients with timeouts.
- **Level 3–4 (45h):** Ch 11 Goroutines, buffered/unbuffered channels, `select`; Ch 12 `sync.Mutex`, `WaitGroup`, `-race` detector, `context.Context` cancellation; Ch 13 G-M-P scheduler, stack vs heap escape analysis, `pprof`; Ch 14 `http.ServeMux`, graceful `Shutdown`, `database/sql` transactions, `slog`; Ch 15 Bounded worker pool CLI & production service.

**Go Project Ladder:** (1) Textio SMS Cost CLI -> (2) Caching Pokédex HTTP CLI -> (3) Concurrent Worker-Pool Web Crawler (`-race` verified) -> (4) PostgreSQL RSS Feed Aggregator (`Gator`) -> (5) Graceful Production HTTP API with `pprof`/Prometheus metrics.

---

### 2.8 Rust (`rust-ownership-and-systems` · 150–220h · Foundations L0 or Self-Contained L0)
**Outcomes:** Reason soundly about ownership, moves, borrows, lifetimes, algebraic enums, traits, `async` pinning, and `unsafe`/FFI safety boundaries.
- **Level 0 (20h):** `rustc`/`cargo` toolchain, `let` vs `mut`, shadowing, scalar/compound types, expressions vs statements, functions, `loop`/`while`/`for`, decoding compiler diagnostics.
- **Level 1 (40h):**
  - *Ownership & Move Semantics:* Stack vs heap (`String` vs `&str`), move vs `Copy` trait, double-free prevention.
  - *Borrowing & Slices:* Immutable `&T` vs exclusive `&mut T` aliasing invariant, string/array slices, dangling reference prevention.
  - *Structs, Enums & Pattern Matching:* Methods (`&self`, `&mut self`), algebraic data types, exhaustive `match`, `if let`/`let...else`.
  - *Errors & Modules:* `Option<T>`, `Result<T, E>`, `?` propagation, crates/modules/visibility (`pub`), `Vec`/`HashMap`/`String` UTF-8 indexing rules.
- **Level 2 (45h):** Generics & trait bounds (`impl Trait`, `where`), trait objects (`dyn Trait`) vs static dispatch, explicit lifetime annotations (`'a`, elision rules), closures (`Fn`/`FnMut`/`FnOnce`), iterators (zero-cost chains), smart pointers (`Box`, `Rc`, `Arc`, `RefCell`/`Mutex` interior mutability), unit/integration/doc tests (`cargo test`).
- **Level 3 (28h):** Concurrency (`Send`/`Sync` compiler proofs, channels, shared state), `async`/`await` futures (`tokio` runtime, cancellation safety, `Pin` intuition), `unsafe` Rust invariants & C FFI wrappers, `cargo flamegraph`/profiling, declarative macros.
- **Level 4 (25h):** `clap` CLI design, `serde` + `thiserror`/`anyhow`, HTTP/SQL service (`axum` + `sqlx`), `cargo-audit`, semver crate publishing.

**Rust Project Ladder:** (1) Guessing Game -> (2) `minigrep` File Search CLI -> (3) Markdown/CSV Parser Crate (`Result` + Iterators + Benchmarks) -> (4) Multithreaded Thread-Pool HTTP Server (inspired by Rust Book Ch 20) -> (5) Async Job Queue + PostgreSQL Service (`axum` + `sqlx`).

---

### 2.9 PHP (`php-modern-web` · 100–150h · Zero Prereqs)
**Outcomes:** Write strict PHP 8.3+ applications with Composer, OOP/enums, PDO parameterized SQL, CSRF/XSS-hardened HTTP handlers, PHPUnit tests, and PHP-FPM deployment.
- **Level 0 (18h):** PHP CLI vs web SAPI lifecycle, `declare(strict_types=1)`, scalars/strings, conditionals, loops, functions.
- **Level 1 (24h):** Indexed & associative arrays, string/array stdlib, scope, namespaces/PSR-4 autoloading, Composer, files & exceptions.
- **Level 2 (32h):** Classes, interfaces, traits, backed `enum`s, readonly properties, closures/generators, PHPUnit + PHPStan static analysis, HTTP superglobals vs PSR-7 request/response.
- **Level 3 (20h):** PDO prepared statements & transactions, output escaping (`htmlspecialchars`), password hashing (`password_hash`), CSRF tokens, path-traversal/upload safety, PHP-FPM & OPcache profiling.
- **Level 4 (22h):** Dependency injection, queues/migrations, framework architecture (Laravel/Symfony mental model as elective), Composer package, Docker Nginx + PHP-FPM deployment.

**PHP Project Ladder:** (1) CLI Currency/Tax Tool -> (2) JSON Expense CLI -> (3) PSR-4 Composer Utility Library (PHPStan Level 8 + PHPUnit) -> (4) Secure Auth + CRUD Service (PDO + CSRF + escaping tests) -> (5) Dockerized PHP-FPM API with migrations & CI.

---

### 2.10 Ruby (`ruby-objects-and-services` · 110–160h · Zero Prereqs)
**Outcomes:** Master Ruby's pure object/message-passing model, blocks/`Enumerable`, mixins, Minitest/RSpec testing, concurrency tradeoffs (MRI GIL/Fibers/Ractors), and Rack/HTTP services.
- **Level 0 (18h):** `irb` & scripts, truthiness (only `nil` & `false` are falsy!), symbols vs strings, control flow, methods & implicit returns.
- **Level 1 (26h):** Arrays, hashes, ranges, blocks (`do...end`/`{}`), `yield`, `Enumerable` (`map`/`select`/`reduce`/`tally`), files, exceptions, `Bundler` & Gems.
- **Level 2 (32h):** Pure object model (`everything is an object`), classes, `module` mixins (`include`/`prepend`/`extend`), composition, `Struct`/`Data.define`, Minitest/RSpec test doubles, RBS/Sorbet typing overview, disciplined metaprogramming boundaries.
- **Level 3 (18h):** Method lookup chain & singleton classes, MRI YJIT & GC tuning, Threads vs Fibers vs Ractors tradeoffs, Rack security & SQL/XSS guards.
- **Level 4 (22h):** Rack HTTP middleware, SQLite/PostgreSQL persistence, background jobs, publishing a RubyGem with CI, deploying a web service (Rails path as elective).

**Ruby Project Ladder:** (1) Word-Score CLI Game -> (2) Enumerable Log Summarizer -> (3) Published Validation RubyGem (RSpec + RBS) -> (4) Rack Micro-Framework REST API -> (5) Background Job & DB Service.

---

### 2.11 Kotlin (`kotlin-nullsafety-coroutines` · 120–170h · Zero Prereqs or Java L0 Diagnostic)
**Outcomes:** Leverage Kotlin's null-safe type system, data/sealed domain modeling, collection/DSL builders, structured concurrency with coroutines/`Flow`, and JVM/Android or Ktor services.
- **Level 0 (18h):** `kotlinc`/Gradle/IDE setup, `val` vs `var`, type inference, string templates, `if`/`when` as expressions, functions & default/named args.
- **Level 1 (28h):** Sound null safety (`?`, `?.`, `?:`, avoiding `!!`), collections (`List`/`Set`/`Map`, immutable vs mutable interfaces), `data class`, `enum`/`sealed class` exhaustive `when`, file I/O & `Result`/`runCatching`.
- **Level 2 (38h):** Extension functions & properties, scope functions (`let`/`apply`/`run`/`also` without overuse), generics & declaration-site variance (`in`/`out`), lambdas with receivers & type-safe builders (`kotlin-koans-edu` synthesis), Java interop (`@PlatformType` traps), JUnit 5/Kotest.
- **Level 3 (22h):** Structured concurrency (`CoroutineScope`, `suspend`, `launch`/`async`, cancellation cooperation, `Dispatchers`), cold `Flow` vs `StateFlow`, JVM bytecode desugaring of `suspend`/inline classes (`value class`), allocation profiling.
- **Level 4 (24h):** Gradle multi-module build, Ktor REST API + Exposed/JDBC persistence (or Jetpack Compose Android UI + ViewModel state elective), CI & containerization.

**Kotlin Project Ladder:** (1) CLI Quiz Runner -> (2) Sealed-State API Client Model -> (3) Type-Safe HTML/Config DSL Builder -> (4) Concurrent Coroutine & Flow Pipeline (tested with `runTest`) -> (5) Ktor + Postgres REST Service (or Android Offline-First Notes App).

---

### 2.12 Dart (`dart-sound-types-isolates` · 110–160h · Zero Prereqs)
**Outcomes:** Author Dart 3 sound-null-safe code, records/pattern matching, asynchronous Streams, multi-core Isolates, CLI/server tools, and optional Flutter apps (built on solid data/state foundations). *(Note: Original creation priority due to near-zero open-source exercises in corpus.)*
- **Level 0 (18h):** DartPad & `dart` CLI, `final`/`const`/`var`, sound types, expressions, control flow, positional/named functions.
- **Level 1 (26h):** `List`/`Set`/`Map` collection-`if`/`for`, sound null safety (`?`, `!`, `late` hazards), Dart 3 records & destructuring patterns, classes, constructors (`factory`), `sealed` classes + exhaustive `switch`, `pubspec.yaml`.
- **Level 2 (30h):** Closures & higher-order collections, generics & extension methods/types, `package:test` unit testing & mocks, `dart analyze` strict lints.
- **Level 3 (20h):** Single-threaded event loop (`Future`, `async`/`await`, microtask vs event queue), `Stream` transformations & error handling, `Isolate.run` CPU offloading (true memory-isolated parallelism!), AOT vs JIT compilation & DevTools memory profiling.
- **Level 4 (24h):** CLI packaging (`dart compile exe`), HTTP/JSON/SQLite backend utility (`shelf`/Shelf server), **Flutter Elective** (widget tree, state lifting, semantic accessibility, golden/widget tests — unlocked *after* async/state mastery).

**Dart Project Ladder:** (1) Interactive CLI Trivia -> (2) Sealed JSON Schema Validator -> (3) Streaming CSV/Log Aggregator (`Stream` + `Isolate`) -> (4) Published `pub` Utility Package -> (5) Shelf REST API or Accessible Flutter Expense Tracker.

---

## 3. Data Structures & Algorithms Academy (100–150h · Prereq: Any Language L0–L1)

**Design:** One unified language-independent conceptual + visual layer (`visualizer.frames` + invariants + complexity proofs), paired with selectable multi-language labs (`Python`, `Java`, `C++`, `JavaScript`, `Go`).

| Module | Topic-by-Topic Lessons & Objectives | Interactive Lab / Visualization | Applied Mini-Project |
|---|---|---|---|
| **D1. Cost Models & Asymptotics** | Operation counting; RAM cost model; Best/Average/Worst cases; Big O, $\Theta$, $\Omega$ intuition then formal limits; Space & call-stack space; Amortized intuition (dynamic array doubling). | Compare operation counter traces ($n$ vs $n\log n$ vs $n^2$) on real inputs; show why wall-clock benchmarks alone mislead. | **Workload Structure Advisor:** Pick & justify container under given read/write ratios. |
| **D2. Arrays, Strings & Linear Patterns** | Contiguous memory & resizing; Two Pointers (converging & fast/slow); Sliding Window (fixed & variable); Prefix Sums & Difference Arrays; Binary Search (loop invariants, lower/upper bound on predicates). | Step-by-step pointer-label animations (`left`, `right`, `mid`) verifying termination & invariant preservation. | **Instant Prefix Contact Searcher:** Sub-millisecond autocomplete & range filter. |
| **D3. Sorting & Divide-and-Conquer** | Insertion sort (adaptive on nearly sorted); Merge sort (recurrence tree, stability); Quicksort (Lomuto/Hoare partition, worst-case randomization); Counting/Radix linear sorts; Timsort hybrid overview. | Animated partition & merge frames highlighting swaps & inversions. | **Custom Multi-Key Table Sorter:** Stable comparator & benchmark report. |
| **D4. Recursion & Backtracking** | Call stack frames & stack overflow; Base cases & structural induction; Divide & conquer; Subsets/permutations/combinations state trees; Constraint pruning (N-Queens, Word Search). | Call-tree explorer tracking stack depth & pruned branches. | **Constraint Maze & Sudoku Solver:** Pruning instrumentation counting visited states. |
| **D5. Linked Lists, Stacks, Queues & Deques** | Pointer/node wiring; Singly/doubly linked invariants & sentinel nodes; Stack LIFO (expression parsing, monotonic stack); Queue FIFO & circular ring buffers; Deque sliding-window max. | Node-link mutation visualizer; monotonic stack bar trace. | **Undo/Redo Editor & Task Scheduler:** O(1) bounded history deque. |
| **D6. Hash Tables & Sets** | Hash functions & determinism; `equals`/`hashCode` coupling; Open addressing vs chaining; Load factor & rehashing; Adversarial hash collision DoS defense. | Bucket collision & probe-sequence trace frames. | **Streaming Deduplicator & LRU Cache:** HashMap + Doubly Linked List (`O(1)` get/put). |
| **D7. Trees, Heaps & Tries** | Tree terminology; DFS (pre/in/post) & BFS level-order; BST invariant & deletion cases; Balanced trees (AVL/Red-Black/B-Tree intuition); Binary Heap (`heapify` $O(n)$, Priority Queue); Trie prefix trees. | Interactive BST insertion, heap sift-up/down, and trie traversal frames. | **Priority Task Dispatcher & Trie Autocomplete.** |
| **D8. Graphs & Network Algorithms** | Adjacency list vs matrix; BFS shortest unweighted path & state grids; DFS cycles, connected components & topological sort (Kahn + DFS); Dijkstra (`non-negative` precondition!); Bellman-Ford negative cycles; Kruskal/Prim MST; Flow/Bipartite overview. | Frontier priority queue & distance-relaxation animation frames. | **Package Dependency Resolver & Route Finder:** Cycle detection + weighted shortest path. |
| **D9. Greedy, DP & Advanced Patterns** | Greedy choice & exchange argument (intervals); DP state, recurrence, overlapping subproblems; Memoization vs tabulation; 1D/2D Knapsack, LCS/Edit distance & path reconstruction; Union-Find (path compression + rank); Segment Tree / Fenwick BIT overview. | DP table fill trace highlighting transition dependencies & backtracking reconstruction. | **Optimal Cloud Job & Resource Planner (Capstone).** |

---

## 4. Full-Stack Development Academy (240–320h · Prereq: Foundations, Git, Shell)

**Core Stack:** HTML/CSS/JS -> TypeScript + React -> Node.js/Express -> PostgreSQL -> Linux/Docker/CI/Cloud. *(Electives: Next.js SSR, Spring Boot, MongoDB, MySQL).*

1. **Module F1 — Semantic Web, Accessibility & Browser Pipeline (35h):** Semantic HTML5 & landmarks; CSS Box Model, Flexbox, Grid, responsive fluid layout; Browser Critical Rendering Path (DOM/CSSOM/Layout/Paint); Event delegation & form validation; WCAG keyboard navigation, ARIA states & contrast auditing.
2. **Module F2 — Modern Frontend Engineering & TypeScript (35h):** ES Modules & bundlers (Vite); Async `fetch` with loading/error/empty/retry state machines; TypeScript strict domain modeling & runtime validation; Client storage & XSS/CSRF protection.
3. **Module F3 — React Architecture & Testing (40h):** Components & unidirectional data flow; State ownership & lifting; Controlled forms; Effects lifecycle & avoiding stale closures/race conditions; Client routing; Server-state caching (React Query mental model); Render performance & React Testing Library / Playwright tests.
4. **Module F4 — HTTP Contracts & Backend APIs (40h):** DNS/TCP/TLS/HTTP lifecycle; REST resource & status design; Validation boundaries; Cursor vs offset pagination; Node.js event loop & Express middleware; Authn vs Authz, password hashing (`argon2`/`bcrypt`), `HttpOnly` sessions vs JWT tradeoffs, rate limiting, structured logging.
5. **Module F5 — Databases & Caching (35h):** Relational normalization & constraints; PostgreSQL DDL, joins, CTEs, B-tree/composite indexes, `EXPLAIN ANALYZE`; ACID transactions & isolation anomalies (dirty/phantom/lost update, `ON CONFLICT`); Migrations; Redis caching & invalidation hazards; MongoDB & MySQL comparison elective.
6. **Module F6 — Software Engineering & Quality (25h):** Clean module boundaries, dependency inversion, design patterns as tradeoffs (not checklists), unit/integration/contract/E2E testing pyramid, code reviews, API documentation (OpenAPI).
7. **Module F7 — Deployment, Containers & Observability (35h):** Linux process/systemd/permissions; Nginx reverse proxy & TLS; Multi-stage Dockerfiles & Docker Compose; GitHub Actions CI/CD; Secrets management; Structured logs, Prometheus metrics, OpenTelemetry traces, backups, rollback & incident runbooks.
8. **Module F8 — Electives (25h):** Next.js App Router SSR/RSC & caching tradeoffs; Java Spring Boot service parity; Multi-cloud deploy notes.

**Full-Stack 8-Stage Progressive Project Ladder:**
1. *Accessible Portfolio:* Semantic HTML/CSS, zero JS required, 100 Lighthouse accessibility score, responsive layout.
2. *Interactive API Telemetry Dashboard:* Fetch + `AbortController`, loading/error/empty states, client filter/sort, unit tests.
3. *Authentication & Session Lab:* Signup/login, password hashing, `HttpOnly` cookies, CSRF protection, negative security tests.
4. *Relational CRUD App (PostgreSQL + React):* Migrations, parameterized SQL, keyset pagination, optimistic UI + Playwright E2E.
5. *Real-Time Collaborative Chat:* WebSockets/SSE, presence, reconnection backoff, message persistence, rate limits.
6. *E-Commerce Checkout Slice:* Inventory reservation transactions, integer currency, idempotent payment retries (`409` conflict guard).
7. *Multi-Tenant SaaS Subsystem:* Org RBAC isolation, background job queue (emails/webhooks), Redis cache invalidation.
8. *Production Capstone & Break Audit:* Containerized app + Postgres + Nginx + CI/CD + Prometheus/logs + written incident runbook passing simulated `SIGKILL`, concurrent race, and load benchmarks.

---

## 5. Other Academies (Evaluated, Prioritized & Outlined)

| Academy | Priority | Evidence Base vs Original Work | Prerequisites | Detailed Topic-by-Topic Modules & Capstone |
|---|---|---|---|---|
| **Computer Science Fundamentals** | **High** | Reuse `nand2tetris/projects`; Adapt `ossu/cs` & `cs50`; **Create** cohesive labs | Foundations L0–1 | M1 Binary/Two's Complement/UTF-8 -> M2 Boolean Gates & ALU (`Nand2Tetris 01–03`) -> M3 CPU, Hack Assembly & Assembler (`04–06`) -> M4 Stack VM & Compiler Parsing (`07–11`) -> M5 Intro OS/Networks/Theory -> *Capstone:* Assembler + VM Translator. |
| **Database Systems (Internals)** | **High** | Adapt `swcarpentry`/`exercism/sqlite`; **Create** engine labs | SQL Core + DSA | M1 Slotted-Page Heap Storage -> M2 Buffer Pool & Eviction -> M3 B+Tree Indexes -> M4 Relational Operators & Join Algorithms -> M5 Query Planner & Cost Model -> M6 Lock Manager, MVCC & WAL Crash Recovery -> *Capstone:* Mini B+Tree & WAL KV Store. |
| **AI & Machine Learning** | **Medium-High** | Adapt `ML-For-Beginners`, `AI-For-Beginners`, `ml-basics`; **Create** leakage/eval rigor | Python L0–2 + SQL | M1 Data Cleaning & Leakage Prevention -> M2 Linear/Logistic Regression & Regularization -> M3 Trees, Ensembles & XGBoost -> M4 Evaluation Metrics, Calibration & Cross-Validation -> M5 Neural Nets & Backprop from Scratch -> M6 Vision/NLP Fine-Tuning -> M7 MLOps & Drift Monitoring -> *Capstone:* Evaluated Tabular Predictor API. |
| **Generative AI Engineering** | **Medium-High** | Adapt `generative-ai-for-beginners` + `bedrock-workshop`; **Create** evals, cost & security | Python/TS + HTTP | M1 Tokens, Embeddings & Context Limits -> M2 Structured Outputs & Prompt Contracts -> M3 RAG Architecture (Chunking, Hybrid Search, Reranking) -> M4 Tool Use & Bounded Agent Loops -> M5 Automated Evals (Faithfulness, Golden Sets) -> M6 Prompt-Injection Defense, Privacy & Cost Budgets -> *Capstone:* Evaluated RAG Assistant. |
| **DevOps & Cloud Engineering** | **Medium** | Adapt `shell-novice`, `docker-introduction`, `skills/*`, `AZ-104`; **Create** vendor-neutral core | Shell + Git + HTTP | M1 Linux Processes, Signals, Systemd & Filesystems -> M2 TCP/DNS/TLS & Packet Debugging -> M3 Docker & Multi-Container Networks -> M4 CI/CD Pipelines & Artifact Signing -> M5 IaC (Terraform concepts) -> M6 Logs/Metrics/Traces & Alerting -> M7 Cloud IAM, Cost & Rollback Drills -> *Capstone:* Zero-Downtime Pipeline + Chaos Recovery. |
| **Operating Systems** | **Medium** | Original labs (no full source in corpus) | C or Rust L2 + CS Arch | M1 Syscalls & User/Kernel Boundary -> M2 Processes, Scheduling & Context Switch -> M3 Threads, Mutexes, Semaphores & Deadlocks -> M4 Virtual Memory, Page Tables & TLB -> M5 Filesystems & Journaling -> *Capstone:* User-Space Shell + Cooperative Thread Scheduler. |
| **Computer Networks** | **Medium** | Adapt `Beej` sockets + `Boot.dev` HTTP; **Create** packet labs | Python/Go/C L1 | M1 Frames, IP & Routing -> M2 UDP Reliability -> M3 TCP Handshake, Sliding Window & Congestion -> M4 DNS, TLS 1.3 & Certificates -> M5 HTTP/1.1, HTTP/2, WebSockets & gRPC -> *Capstone:* Raw TCP Framing Protocol & HTTP Proxy. |
| **Cybersecurity** | **Medium** | Reuse/Adapt `skills/secure-code-game` + `codeql`; **Create** safe threat labs | Web/HTTP + SQL + Git | M1 Threat Modeling (STRIDE) -> M2 Injection (SQLi, Command, Path) -> M3 Web Auth & XSS/CSRF/SSRF -> M4 Applied Cryptography Pitfalls -> M5 Supply-Chain & Secrets Scanning -> M6 Incident Triage -> *Capstone:* Harden & Patch Vulnerable App. |
| **Software Architecture** | **Medium** | Adapt `aws-serverless-airline-booking` + `Boot.dev`; **Create** decision labs | Full-Stack Capstone | M1 Coupling, Cohesion & Modular Monoliths -> M2 Domain Boundaries & Ports/Adapters -> M3 Event-Driven Messaging, Outbox & Idempotency -> M4 Caching, Sharding & Consistency Tradeoffs -> M5 Resilience (Timeouts, Circuit Breakers, Backpressure) -> *Capstone:* Architecture Decision Records (ADRs) & Refactoring Lab. |
| **Mobile Development** | **Later** | Adapt `dart-lang/site-www` + `kotlin-koans-edu`; **Create** UI/lifecycle | Kotlin or Dart L2 | M1 Mobile Lifecycle & Navigation -> M2 Declarative UI & Accessibility -> M3 Reactive State & Offline SQLite Sync -> M4 Background Tasks, Permissions & Deep Links -> M5 UI/Integration Testing & Store Release -> *Capstone:* Offline-First Sync App. |
| **System Design** | **Later** | Original scenario labs (gap in corpus) | Full-Stack + DB + Networks | M1 Requirements, Back-of-Envelope & SLAs -> M2 Rate Limiters & Distributed Caching -> M3 Feeds, Search & Notification Fan-out -> M4 Payments, Booking & Consistency -> M5 Video/Chat & Multi-Region Failure Modes -> *Capstone:* Timed Tradeoff Defense Reviews. |
