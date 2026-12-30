# 03 — Hybrid Execution Pipeline: Wasm Runtimes, In-Browser LSP, Cloud Compilers & RCE Isolation

> **Evidence Base**: Every worker filename, Pyodide URL, `ty_wasm` call, `wasm_exec.js` hijack, `acorn` / `zod` bundling rule, and compiler API payload (`POST /v1/compile/{go,rust,c}`, `/v1/courses_sql_api`, `/v1/run/bash`) below was **extracted directly from Boot.dev's live production workers and network traffic** ([live-workers-and-ws-protocol.json](file:///home/unknown/Desktop/projects/learning-haven-ui/boot_dev/dom/live-workers-and-ws-protocol.json), [nuxt-workers-and-ws-details.json](file:///home/unknown/Desktop/projects/learning-haven-ui/boot_dev/dom/nuxt-workers-and-ws-details.json)). Compiler pod sandboxing and kernel isolation internals are explicitly marked as security architecture designs/inferences.

---

## 1. Execution Routing Matrix (Browser Wasm vs. Cloud-Compile vs. Server RCE)

Boot.dev minimizes server compute costs and eliminates sub-second code-edit latency by pushing **runtime execution** to the user's CPU wherever possible:

| Language / Runtime | Compilation Step | Execution Environment | Key Live Evidence |
| :--- | :--- | :--- | :--- |
| **Python (`py`)** | Client (Pyodide CPython WASM) | Browser Web Worker (`/py_worker.js`) | `pyodide v314.0.2`, `pytest-9.0.2.whl`, `pytest-asyncio` |
| **JavaScript (`js`)** | Client AST check (`acorn@8.12.1`) | Browser Web Worker (`/js_worker.js`) | Blob-URL module rewriting + `withSubmit` rewrite |
| **TypeScript (`ts`)** | Client stripped/ESM + `zod` CDN | Browser Web Worker (`/ts_worker.js`) | Blob-URL imports + `zod@4.0.15/+esm` |
| **Go (`go`)** | **Server** `POST /v1/compile/go` -> Brotli `.wasm` | Browser Web Worker (`/go_worker.js` + `/wasm_exec.js?v=go1.27.1`) | Observed `reqid=3502` returning `application/wasm` |
| **Rust (`rs`)** | **Server** `POST /v1/compile/rust` -> `.wasm` | Browser Web Worker (`rustWorker-*.js`) | Observed custom JS WASI (`_start`, fd_rights) shim |
| **C (`c`)** | **Server** `POST /v1/compile/c` -> Emscripten `{ js, wasm }` | Browser Web Worker (`/c_worker.js`) | Base64 `.wasm` + JS glue Blob URLs (`locateFile`) |
| **Terraform (`tf`)** | Pre-compiled Go simulator `tf.wasm` | Browser Web Worker (`/tf_worker.js`) | Downloads `/v1/static/terraform/tf.wasm`, invokes `tfRun()` |
| **SQL (`sql`)** | None (SQL query sent directly) | **Server** `POST /v1/courses_sql_api` | Observed `reqid=4261` returning `Headings` + `Rows` JSON |
| **Bash (`bash`)** | Interactive terminal emulator | **Server / State API** `POST /v1/run/bash`, `/shell-checks`, `/shell-state` | Observed in `ClnjVa6Y.js` & `Learn Linux` |
| **HTTP/Docker/K8s/Git (`type_cli`)** | Local OS toolchain + `bootdev` Go CLI | **Student Local Machine** -> results posted to `/v1/lessons/:id/` | Verified in `bootdev-cli/checks/` & BookBot L1 |

---

## 2. Client-Side Wasm Workers: Exact Production Mechanics

### A. Python Pyodide Worker (`/py_worker.js` + `MKlij0i7.js`)
Captured verbatim in [live-workers-and-ws-protocol.json](file:///home/unknown/Desktop/projects/learning-haven-ui/boot_dev/dom/live-workers-and-ws-protocol.json):
1. **Bootstrap & Pre-fetching**:
   - Imports `loadPyodide` from `https://cdn.jsdelivr.net/pyodide/v314.0.2/full/pyodide.mjs` (preloading `pyodide-lock.json`, `python_stdlib.zip`, `pyodide.asm.wasm` — comment notes `pandas version must match backend/cmd/courses-py-api/Dockerfile`!).
   - Also loads `GET /pyodide_stubs.json` for editor typing/stubs.
2. **In-Memory VFS (`FS.writeFile`) & Module Cache Busting**:
   - Writes every lesson file (`main.py`, `main_test.py`) into Emscripten `MEMFS`.
   - Builds `modPop += sys.modules.pop("<mod>", None)` so repeated edits cleanly reload changed modules inside the persistent worker rather than serving stale `sys.modules` imports!
3. **Stream Interception Without Full-Run Buffering**:
   - Binds custom JS functions `self.writeStdOut` / `self.writeStdErr` (splitting strictly on `\n` before posting `{ message }` / `{ stderr }` to the main thread, plus noise filtering via `blockNoise`) into Python globals via a custom `StdoutFile` / `StderrFile` class assigning `sys.stdout` and `sys.stderr`.
4. **Dual `Run` vs `Submit` Pytest Orchestration**:
   - Detects `main_test.py` importing `pytest` and `async def` functions.
   - Compiles files upfront (`compile(source_code, ..., "exec")`) to print clean caret syntax diagnostics before running pytest.
   - Invokes `pytest.main(...)` with `-q -x -s --continue-on-collection-errors --color=yes --tb=line -rN -p no:cacheprovider`.
   - When `Run` is clicked (`!withSubmit`), injects **`-m "not submit"`**; when `Submit` is clicked (`withSubmit: true`), runs **all** cases including `@pytest.mark.submit` edge cases and emits `============= PASS ==============` or `FAIL`.
5. **Runaway Infinite Loop (`while True:`) Termination (`MKlij0i7.js`)**:
   - Because standard Web Workers do not require COOP/COEP headers if `SharedArrayBuffer` / `Atomics.wait` isn't enabled globally, Pyodide loops are broken safely at the UX timeout boundary via **`u(e) -> e.webWorker.terminate()`** in `MKlij0i7.js`, instantly killing the OS thread backing the Web Worker and spawning a clean worker without hanging the Vue UI thread!

### B. Go `wasm_exec.js` Worker Shim & Concurrency Hazard (`/go_worker.js`)
Look at the verbatim `go_worker.js` code observed live:
```js
importScripts("/wasm_exec.js?v=go1.27.1");
// ... inside EXEC_CODE handler:
const oldLog = console.log;
try {
  // Flush persistent stdout buffer in wasm_exec.js!
  globalThis.fs.writeSync(null, new TextEncoder("utf-8").encode("\n"));
  const result = await WebAssembly.instantiate(e.data.wasm, go.importObject);
  console.log = (line) => postMessage({ message: line });
  await go.run(result.instance);
} finally {
  console.log = oldLog;
  postMessage({ done: true });
}
```
- **Why Boot.dev Explicitly Writes `"\n"` Before Running**: Go's `wasm_exec.js` `globalThis.fs.writeSync` buffers output internally until a newline (`0x0a`) flushes to `console.log`. If a previous program printed without a trailing newline (`fmt.Printf("hi")`), leftover buffer bytes leak into the *next* run unless flushed with `writeSync(null, "\n")`!
- **Concurrency Bug If Runs Overlap Without Termination**: Note that inside a shared `go_worker.js`, `console.log` is a single global property AND `globalThis.fs` outputBuf is global state. If two `EXEC_CODE` messages overlap concurrently in the same worker (without `terminate()` + fresh `new Worker()` in `MKlij0i7.js`), `Run 2` overwrites `console.log` / interleaves `outputBuf` while `Run 1`'s `finally { console.log = oldLog }` prematurely restores `oldLog` mid-flight for `Run 2`! Always either serialize runs via a per-worker promise mutex or enforce one-worker-per-execution (`terminate()` + respawn).

### C. In-Browser Python LSP Architecture & Memory Exhaustion (`ty_wasm` vs. Emscripten)
Boot.dev's changelog noted recurring client RAM spikes from running an in-browser Python LSP alongside CodeMirror, leading to their evolution visible live in `reqid=1743` (`_nuxt/ty_wasm_bg.BgKVbc-z.wasm` + `Cao2RuCJ.js`):
- **How `Cao2RuCJ.js` Integrates `ty_wasm` (Astral's Rust Python Type Checker)**:
  - Creates a `Workspace('/', PositionEncoding.Utf16, {})`, hydrates `/pyodide_stubs.json`, hooks CodeMirror `update(e)` -> `s5.updateFile(fileHandle, content)`, registers `completions()`, `hover()` (syntax-highlighted Markdown tooltip), and linter diagnostics (`s5.checkFile(fileHandle)`).
- **Root-Cause of Client-Side Wasm LSP Memory Bloat**:
  1. **Monotonic Linear Memory (`WebAssembly.Memory.grow`)**: Wasm linear memory in V8 can **only grow, never shrink** back to the OS (`munmap` doesn't happen inside `WebAssembly.Memory`) until the entire `WebAssembly.Instance` / Worker is garbage-collected or `terminate()`d!
  2. **AST / Symbol-Table Heap Fragmentation**: Every keystroke (`docChanged`) re-parses ASTs and type environments in linear memory. Across 150+ Python lessons in one long SPA session, old Salsa/AST caches and Emscripten heap fragmentation push Wasm linear memory pages toward gigabytes if `closeFile()` is missed or incremental state accumulates.
  3. **Bridge Copy Overhead**: Passing full document strings and diagnostic arrays across `postMessage` forces structured-clone allocations on both V8 main-thread heap and worker heap.
- **Architectural Mitigations**:
  - Migrating from JS/Pyodide-hosted LSPs to Rust/Salsa `ty_wasm` (drastically smaller footprint & incremental query memoization).
  - Debounced updates (`300ms` visible in `Cao2RuCJ.js`! ), strict `destroy() { closeFile(fileHandle) }` hooks on lesson navigation, worker recycling (`terminate()` every $N$ MB / lesson hops), or `SharedArrayBuffer` ring buffers if running LSP out-of-thread cleanly.

---

## 3. Cloud-Compile Pipeline (`/v1/compile/{go,rust,c}`) & Hardening

Boot.dev does **not** run student-compiled Go/Rust/C binaries on its servers—it compiles untrusted code to Wasm on GKE pods (`POST /v1/compile/go` -> `application/wasm` with `content-encoding: br`) and streams the binary back to the browser.

### Threat Model of Compiling Untrusted Code (`go build` / `rustc` / `emcc`)
Running compilers against untrusted source still poses critical **compile-time** exploits on GKE pods:
1. **Arbitrary Host File Exfiltration via Compiler Directives**:
   - **Go**: `//go:embed ../../../../../var/run/secrets/kubernetes.io/serviceaccount/token` or `//go:embed /etc/passwd` bakes pod secrets directly into the returned `.wasm` binary!
   - **Rust**: `include_str!("/etc/passwd")`, `include_bytes!(...)`, OR **proc-macros / `build.rs`** executing arbitrary shell code on the build pod at compile time!
   - **C (`emcc`)**: `#include "/etc/passwd"` leaking sensitive files inside preprocessor error diagnostics!
2. **Compiler Bombs & CPU/RAM Exhaustion**:
   - Exponential C++ template instantiation, Rust recursive macro expansion (`macro_rules!`), massive constant arrays, or Go generics depth bombs exhausting pod RAM and causing kubelet OOM evictions across neighbor tenants.

### Hardening & Caching Architecture *(inferred best-practice defense for GKE Autopilot)*
- **Zero Secrets & Egress Isolation**: Disable pod ServiceAccount token automounting (`automountServiceAccountToken: false`), drop all capabilities, mount read-only rootfs with ephemeral per-request `tmpfs` (`nosuid,nodev,noexec`), run `GOOS=js GOARCH=wasm CGO_ENABLED=0` (disabling arbitrary C compiler forks in Go) and prohibit `//go:embed` outside temp workspace (`-trimpath`, chroot/gVisor `runsc`, reject `..` paths or `embed` / `build.rs` in pre-compile AST sanitizer).
- **Resource Caps (`cgroups v2` + `context.WithTimeout`)**: Strict compile timeout (e.g., `10–15s`), `pids.max` caps, memory limits (`GOMEMLIMIT` / `RLIMIT_AS`), and `no-new-privileges`.
- **Content-Addressable Build Cache**: Key Redis/GCS compile cache by **`SHA-256(compiler_version + GOOS + GOARCH + sorted(path:content))`**! Because starter code (`main.go` `"edit me"`) and instructor solutions are identical across tens of thousands of learners, cache hit rates bypass `go build` / `rustc` completely and stream pre-built `.wasm` in `<15ms`!

---

## 4. Server-Side RCE & Kernel Security (`courses_sql_api` & `run/bash`)

When browser Wasm is either too heavy or misses server semantics—such as **`POST /v1/courses_sql_api`** (observed returning SQLite `Headings`/`Rows` tables) and **`POST /v1/run/bash`**—execution routes to dedicated hardened runner services:

- **Kernel Isolation Primitives (`runc` vs. `gVisor` vs. Firecracker MicroVMs)**:
  - *Standard `runc` container*: Shares host Linux kernel; hardened via **Namespaces** (`pid`, `mnt`, `net`, `ipc`, `uts`, `user` rootless UID mapping), **`cgroups v2`** (`cpu.max` CFS quota, `memory.max` + swap disabled, `pids.max = 32` to defeat `:(){ :|:& };:` fork bombs), **AppArmor/SELinux** MAC profiles, and **custom `seccomp-bpf` allowlist** blocking `ptrace`, `mount`, `umount2`, `kexec_load`, `init_module`, `bpf`, `keyctl`, and `AF_PACKET` raw sockets.
  - *`gVisor` (`runsc`) / AWS Firecracker microVMs*: Preferred on multi-tenant GKE Autopilot when executing untrusted shell binaries (`bash`), interposing all Linux syscalls in a user-space Sentry Go kernel (`gVisor`) or a dedicated KVM guest kernel (`Firecracker`), closing kernel-CVE container-escape classes cleanly.
- **Network Egress & SSRF Prevention**:
  - Ephemeral sandboxes attach either to **zero network (`--network=none`)** or an isolated `veth` bridge with `nftables`/`iptables`/eBPF egress filters that unconditionally `DROP`:
    - `169.254.169.254/32` (`metadata.google.internal`, blocking GCP IAM service token theft!)
    - All RFC 1918 (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`) & link-local CIDRs protecting Cloud SQL and Redis.
    - Non-whitelisted outbound ports/IPs cleanly preventing crypto-mining or outbound spam relays.
