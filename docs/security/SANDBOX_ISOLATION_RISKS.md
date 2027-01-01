# Sandbox Isolation Risks & Hardening Checklist (Docker Runner)

> **Status**: Required pre-launch security review document covering Forge's Build Haven & Simulated Payments Backend container runner (`apps/api/src/modules/build-haven/sandboxRunner.ts`).

## 1. Architecture Summary

Untrusted learner code (`student-app`) runs in isolated Docker containers connected to a dedicated **per-run internal Docker network** (`docker network create --internal bh-net-<runId>`) alongside a fresh `throwaway-postgres` container and an external `payments-tester` container:

1. **Test isolation**: Hidden test suites, randomized inputs (`BH_RAND_*`, random `Idempotency-Key`s, amounts), attack generators, and reference solutions live strictly inside the external `payments-tester` container / server DB—**never** mounted into or readable by `student-app`.
2. **Zero external internet egress**: `--internal` removes default gateway routing from `bh-net-<runId>`, blocking arbitrary outbound internet HTTP calls, reverse shells, package exfiltration, and crypto-mining.
3. **Hostile container hardening flags**:
   - `--cap-drop ALL`
   - `--security-opt no-new-privileges:true`
   - `--read-only` root filesystem with bounded `--tmpfs /tmp:rw,nosuid,nodev,size=128m` (separate compile/tmp space; student code workspace mounted read-only or copied into tmpfs)
   - `--memory 384m --memory-swap 384m` (no swap escape; explicit OOM exit-code 137 classification)
   - `--cpus 0.5 --pids-limit 96 --ulimit nofile=256:256` (defeats fork bombs & FD exhaustion)
   - Non-root execution (`--user` Sandbox UID), **zero** host filesystem binds (besides ephemeral temp snapshot), **zero** `/var/run/docker.sock` mount inside student or tester containers, and **zero** platform secrets/DB credentials passed via environment.
4. **Fresh state & strict quotas**:
   - Ephemeral `postgres:17-alpine` uses container-local `--tmpfs /var/lib/postgresql/data`; all containers (`app`, `app2`, `postgres`, `tester`) and networks (`bh-net-<runId>`) are destroyed in `finally` plus swept by a periodic orphan reaper.
   - Server-side rate limiting (`20` runs/hr/enrollment), BullMQ worker concurrency caps, and **strict denial of server execution for unauthenticated guests (`401`)**.

---

## 2. Residual Plain-Docker Risks (Must Review Before Public Launch)

Even with hardened flags, plain Linux `runc` containers **share the host Linux kernel**. Before opening Forge to untrusted public sign-ups at scale, the engineering/security team must review and mitigate these known residual vectors:

| Risk Area | Attack Vector in Plain Docker (`runc`) | Current Mitigation | Required Production Control Before Public Launch |
| :--- | :--- | :--- | :--- |
| **1. Shared Host Linux Kernel** | Kernel zero-day / privilege escalation syscall exploits (`io_uring`, `userfaultfd`, unpatched netfilter/overlayfs bugs) escaping container to host or adjacent tenant containers. | `--cap-drop ALL`, `no-new-privileges`, non-root user, default Docker seccomp profile. | Run untrusted student containers under **gVisor (`--runtime=runsc`)** or **Firecracker microVMs** (dedicated guest kernel per run) on dedicated worker VMs separate from Core API / Postgres hosts. |
| **2. Intra-Network / Postgres Abuse** | Inside `bh-net-<runId>`, `student-app` has TCP access to `throwaway-postgres:5432` and might attempt `COPY ... FROM PROGRAM` inside Postgres or fill `--tmpfs` disk until Postgres crashes. | Fresh disposable Postgres per run (zero shared tenant data); non-superuser DB role or isolated `tmpfs` cap (`256m`); host kills everything after timeout. | Create a least-privilege non-superuser Postgres role (`NOINHERIT NOCREATEDB NOCREATEROLE`) for `DATABASE_URL` so Postgres extensions / `COPY FROM PROGRAM` are unavailable. |
| **3. Host Cloud Metadata / Same-Host SSRF** | Although `--internal` blocks internet egress, misconfigured Docker daemon bridges or IPv6/raw-socket bugs must not reach cloud metadata (`169.254.169.254`) or loopback DB ports (`5432`, `54322`, `6379`). | `docker network create --internal` omits external gateway; `--cap-drop ALL` removes `CAP_NET_RAW`. | Enforce host-level `nftables` / `iptables` `DOCKER-USER` rules dropping traffic from sandbox subnets to `169.254.169.254/32` and RFC 1918 host services; run runners in an isolated VPC subnet. |
| **4. Noisy-Neighbor CPU & I/O Skew (Round 3 Benchmarks)** | Concurrent student builds or CPU throttling (`cfs_quota`) on a shared host skew `p95` latency measurements in Slow List benchmarks. | Dedicated benchmark concurrency cap / low-concurrency worker semaphore and warmup phase before measurement. | Isolate Round 3 benchmark jobs onto fixed-CPU/dedicated worker nodes or pin `cpuset-cpus` per benchmark run, and periodically recalibrate SLA thresholds against the target runner SKU. |
| **5. Resource Exhaustion & Orphan Leaks** | Killed Node.js API/worker process leaves running `bh-net-*` / `bh-*` containers or filled `/tmp` snapshots. | `finally` cleanup + bounded `--tmpfs` + hard timeout `docker kill`. | Startup & cron orphan container/network reaper (`label=forge.sandbox=true`, age > 10m) and separate sandbox disk partition / nodepool. |
| **6. Build / Compile DoS** | Infinite TypeScript type recursion, huge AST/macro expansion, or huge zip/file-map payloads (`>512 KiB`) hitting API heap. | Strict Zod payload caps (`<=512 KiB`, file count cap `<=30`), `--memory 384m` OOM containment, hard timeout. | Move TS typechecking / `tsc` completely inside the bounded sandbox container rather than on the API server process. |

---

## 3. Sign-Off Gate
- [ ] Security review completed for VPC metadata blocking (`DOCKER-USER` rules) and non-superuser Postgres role inside `throwaway-postgres`.
- [ ] Verified runtime migration decision: Dedicated isolated runner VMs (`gVisor` `runsc` or Firecracker) enabled before public launch.
- [ ] Round 3 pagination latency threshold calibrated cleanly on production runner hardware.
