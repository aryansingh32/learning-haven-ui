#!/usr/bin/env bash
set -Eeuo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

LOG_DIR="$ROOT_DIR/logs"
mkdir -p "$LOG_DIR"
RUN_LOG="$LOG_DIR/run-project.log"
DEV_LOG="$LOG_DIR/dev.log"
: > "$RUN_LOG"

FORCE_SEED=0
SKIP_SEED=0
SKIP_MIGRATE=0
REPLACE_PROCS=0

for arg in "$@"; do
  case "$arg" in
    --seed) FORCE_SEED=1 ;;
    --no-seed) SKIP_SEED=1 ;;
    --skip-migrate) SKIP_MIGRATE=1 ;;
    --replace) REPLACE_PROCS=1 ;;
    -h|--help)
      cat <<'EOF'
Usage: ./run-project.sh [options]

Starts Docker services, applies pending Supabase migrations, ensures full demo
data for Forge Campus, and launches all 5 workspace apps via Turborepo with
localhost and Tailscale network support.

Options:
  --seed          Force full idempotent demo workspace sync (demo.forge.edu)
  --no-seed       Skip automatic demo workspace seeding check
  --skip-migrate  Skip pending Supabase migration check/apply
  --replace       Stop existing dev listeners on ports 5000/5100/5173-5175 first
  -h, --help      Show this help message
EOF
      exit 0
      ;;
    *)
      echo "Unknown option: $arg (use --help for usage)" >&2
      exit 1
      ;;
  esac
done

# ── ANSI Palette (respects NO_COLOR and non-TTY streams) ─────────────────────
if [[ -t 1 && -z "${NO_COLOR:-}" ]]; then
  C_RESET=$'\033[0m'
  C_BOLD=$'\033[1m'
  C_DIM=$'\033[2m'
  C_BLUE=$'\033[38;5;39m'
  C_INDIGO=$'\033[38;5;69m'
  C_GREEN=$'\033[38;5;42m'
  C_AMBER=$'\033[38;5;214m'
  C_RED=$'\033[38;5;203m'
  C_CYAN=$'\033[38;5;45m'
else
  C_RESET=""; C_BOLD=""; C_DIM=""; C_BLUE=""; C_INDIGO=""; C_GREEN=""; C_AMBER=""; C_RED=""; C_CYAN=""
fi

log_file() {
  printf '[%s] %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$*" >> "$RUN_LOG"
}

step() {
  local idx="$1" total="$2" title="$3"
  printf '\n%s[%s/%s]%s %s%s%s\n' "$C_BLUE$C_BOLD" "$idx" "$total" "$C_RESET" "$C_BOLD" "$title" "$C_RESET"
  log_file "STEP [$idx/$total] $title"
}

ok()   { printf '  %s✔%s %s\n' "$C_GREEN" "$C_RESET" "$*"; log_file "OK: $*"; }
info() { printf '  %s•%s %s\n' "$C_DIM" "$C_RESET" "$*"; log_file "INFO: $*"; }
warn() { printf '  %s▲%s %s\n' "$C_AMBER" "$C_RESET" "$*"; log_file "WARN: $*"; }
fail() { printf '  %s✖%s %s\n' "$C_RED" "$C_RESET" "$*" >&2; log_file "FAIL: $*"; }

run_logged() {
  local label="$1"
  shift
  local tmp_out
  tmp_out="$(mktemp)"
  if "$@" >"$tmp_out" 2>&1; then
    while IFS= read -r line; do
      printf '    %s%s%s\n' "$C_DIM" "$line" "$C_RESET"
      log_file "$label | $line"
    done < "$tmp_out"
    rm -f "$tmp_out"
    return 0
  else
    local rc=$?
    while IFS= read -r line; do
      printf '    %s%s%s\n' "$C_RED" "$line" "$C_RESET" >&2
      log_file "$label ERR | $line"
    done < "$tmp_out"
    rm -f "$tmp_out"
    return $rc
  fi
}

cleanup() {
  local rc=$?
  if [[ $rc -ne 0 ]]; then
    printf '\n%s✖ Startup interrupted or failed (exit %s). Check %s for details.%s\n' \
      "$C_RED" "$rc" "$RUN_LOG" "$C_RESET" >&2
  fi
}
trap cleanup EXIT

on_signal() {
  printf '\n%sShutting down development stack cleanly...%s\n' "$C_AMBER" "$C_RESET"
  log_file "Received shutdown signal"
  exit 0
}
trap on_signal INT TERM

is_port_in_use() {
  local p="$1"
  if command -v ss >/dev/null 2>&1; then
    ss -ltnH "( sport = :$p )" 2>/dev/null | grep -q .
    return $?
  fi
  node -e "
    const net = require('node:net');
    const s = net.connect({ host: '127.0.0.1', port: Number(process.argv[1]), timeout: 300 });
    s.on('connect', () => { s.destroy(); process.exit(0); });
    s.on('error', () => process.exit(1));
    s.on('timeout', () => { s.destroy(); process.exit(1); });
  " "$p"
}

# ── Header ───────────────────────────────────────────────────────────────────
clear_rule="━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
printf '%s%s\n' "$C_INDIGO" "$clear_rule"
printf '  %sFORGE & FORGE CAMPUS%s  %s— Local Development Orchestrator%s\n' "$C_BOLD" "$C_RESET" "$C_DIM" "$C_RESET"
printf '%s%s%s\n' "$C_INDIGO" "$clear_rule" "$C_RESET"
info "Startup log : $RUN_LOG"
info "Service log : $DEV_LOG"

TOTAL_STEPS=6

# ── Step 1: Toolchain & Workspace Dependencies ───────────────────────────────
step 1 "$TOTAL_STEPS" "Checking toolchain & workspace packages"

for bin in node pnpm docker; do
  if ! command -v "$bin" >/dev/null 2>&1; then
    fail "Required tool '$bin' is missing from PATH."
    exit 1
  fi
done
ok "Node $(node -v) · pnpm $(pnpm -v) · Docker ready"

if [[ ! -d "$ROOT_DIR/node_modules" ]]; then
  info "Installing workspace dependencies with pnpm..."
  run_logged "pnpm-install" pnpm install
fi

if [[ ! -f "$ROOT_DIR/packages/assessment-core/dist/index.js" || ! -f "$ROOT_DIR/packages/judge/dist/index.js" || ! -f "$ROOT_DIR/apps/campus-api/dist/app.js" ]]; then
  info "Building shared workspace packages (@repo/assessment-core, @repo/judge, @repo/campus-api)..."
  run_logged "pkg-build" pnpm --filter @repo/assessment-core build
  run_logged "judge-build" pnpm --filter @repo/judge build
  run_logged "campus-api-build" pnpm --filter @repo/campus-api build
fi
ok "Workspace dependencies & shared packages verified"

# ── Step 2: Docker Containers ────────────────────────────────────────────────
step 2 "$TOTAL_STEPS" "Starting required Docker containers"

if ! docker info >/dev/null 2>&1; then
  fail "Docker daemon is not running or current user lacks socket permissions."
  info "Start Docker (sudo systemctl start docker) and re-run ./run-project.sh."
  exit 1
fi

run_logged "docker-compose" docker compose up -d --wait
redis_state="$(docker compose ps --format '{{.Name}}: {{.Status}}' 2>/dev/null || echo 'redis running')"
ok "Compose containers healthy ($redis_state)"

local_supa_stopped="$(docker ps -a --filter 'name=supabase_.*_forge-demo' --filter 'status=exited' --format '{{.Names}}' 2>/dev/null || true)"
if [[ -n "$local_supa_stopped" ]]; then
  info "Starting existing stopped local Supabase containers..."
  run_logged "supa-docker" xargs -r docker start <<< "$local_supa_stopped" || true
fi

# ── Step 3: Environment Sanity & Port Check ──────────────────────────────────
step 3 "$TOTAL_STEPS" "Verifying environment files & port availability"

missing_required_envs=0
for env_file in apps/api/.env apps/campus-api/.env; do
  if [[ -f "$ROOT_DIR/$env_file" ]]; then
    ok "Found $env_file"
  else
    warn "Missing required $env_file (copy from ${env_file}.example)"
    missing_required_envs=$((missing_required_envs + 1))
  fi
done
for env_file in apps/web/.env apps/admin/.env apps/campus/.env; do
  if [[ -f "$ROOT_DIR/$env_file" || -f "$ROOT_DIR/${env_file}.local" ]]; then
    ok "Found $env_file"
  else
    info "$env_file not set (using Vite same-origin /api & /campus/v1 proxy defaults for localhost & Tailscale)"
  fi
done
if [[ $missing_required_envs -gt 0 ]]; then
  warn "$missing_required_envs backend env file(s) missing; API servers may fail to start"
fi

if [[ "$REPLACE_PROCS" -eq 1 ]]; then
  info "Stopping any existing dev supervisors or listeners for this workspace..."
  # Walk port listeners and their immediate shell/tsx/vite supervisors, plus any workspace turbo/tsx/tsc-watch procs.
  target_pids="$(
    {
      ps -eo pid=,args= | grep -F "$ROOT_DIR" | grep -E 'turbo|tsx|tsc -p tsconfig\.build\.json --watch|vite' | grep -v "$$" | awk '{print $1}' || true
      for p in 5000 5100 5173 5174 5175; do
        lpid=""
        if command -v lsof >/dev/null 2>&1; then
          lpid="$(lsof -tiTCP:"$p" -sTCP:LISTEN 2>/dev/null || true)"
        elif command -v ss >/dev/null 2>&1; then
          lpid="$(ss -ltnp "( sport = :$p )" 2>/dev/null | grep -oE 'pid=[0-9]+' | cut -d= -f2 || true)"
        fi
        for pid in $lpid; do
          echo "$pid"
          ppid="$(ps -o ppid= -p "$pid" 2>/dev/null | tr -d ' ' || true)"
          while [[ -n "$ppid" && "$ppid" -gt 1 ]]; do
            pcmd="$(ps -o args= -p "$ppid" 2>/dev/null || true)"
            if [[ "$pcmd" == *"tsx"* || "$pcmd" == *"pnpm run dev"* || "$pcmd" == *"turbo"* || "$pcmd" == *"vite"* ]]; then
              echo "$ppid"
              ppid="$(ps -o ppid= -p "$ppid" 2>/dev/null | tr -d ' ' || true)"
            else
              break
            fi
          done
        done
      done
    } | grep -E '^[0-9]+$' | grep -vx "$$" | sort -u | tr '\n' ' ' || true
  )"
  if [[ -n "${target_pids// }" ]]; then
    info "Stopping workspace dev processes (PIDs: $target_pids)"
    kill -TERM $target_pids 2>/dev/null || true
    for _ in 1 2 3 4 5 6; do
      still_alive="$(ps -o pid= -p $target_pids 2>/dev/null | tr '\n' ' ' || true)"
      [[ -z "${still_alive// }" ]] && break
      sleep 0.5
    done
    still_alive="$(ps -o pid= -p $target_pids 2>/dev/null | tr '\n' ' ' || true)"
    if [[ -n "${still_alive// }" ]]; then
      kill -KILL $still_alive 2>/dev/null || true
      sleep 0.5
    fi
  fi
fi

port_conflicts=0
for port_spec in "5000:Forge API" "5100:Campus API" "5173:Forge Web" "5174:Forge Admin" "5175:Forge Campus"; do
  p="${port_spec%%:*}"
  label="${port_spec#*:}"
  if is_port_in_use "$p"; then
    warn "Port $p ($label) is already in use"
    port_conflicts=$((port_conflicts + 1))
  fi
done
if [[ $port_conflicts -gt 0 ]]; then
  fail "Stop occupied port(s) or re-run with: ./run-project.sh --replace"
  exit 1
fi
ok "All service ports (5000, 5100, 5173, 5174, 5175) are free"

# ── Step 4: Supabase Migrations ──────────────────────────────────────────────
step 4 "$TOTAL_STEPS" "Syncing Supabase database migrations"

if [[ "$SKIP_MIGRATE" -eq 1 ]]; then
  warn "Skipped Supabase migrations (--skip-migrate)"
else
  run_logged "migrations" node "$ROOT_DIR/scripts/db/apply-supabase-migrations.mjs"
  ok "Supabase schema up to date"
fi

# ── Step 5: Seed Campus Demo Workspace ───────────────────────────────────────
step 5 "$TOTAL_STEPS" "Checking Forge Campus demo workspace"

if [[ "$SKIP_SEED" -eq 1 ]]; then
  warn "Skipped demo data check (--no-seed)"
elif [[ "$FORCE_SEED" -eq 1 ]]; then
  info "Running full idempotent demo sync for college slug 'demo'..."
  run_logged "seed" node "$ROOT_DIR/scripts/demo/seed-campus-full.mjs" --org-slug demo
  ok "Full demo workspace synced"
else
  run_logged "seed" node "$ROOT_DIR/scripts/demo/seed-campus-full.mjs" --org-slug demo --if-empty
  ok "Demo workspace ready"
fi

# ── Step 6: Launch Stack & Print Access Dashboard ────────────────────────────
step 6 "$TOTAL_STEPS" "Launching Turborepo services"

TAILSCALE_IP=""
TAILSCALE_DNS=""
if command -v tailscale >/dev/null 2>&1; then
  TAILSCALE_IP="$(tailscale ip -4 2>/dev/null | head -n 1 || true)"
  TAILSCALE_DNS="$(tailscale status --json 2>/dev/null | node -e "
    let d=''; process.stdin.on('data',c=>d+=c); process.stdin.on('end',()=>{
      try{ const j=JSON.parse(d); console.log((j.Self?.DNSName||'').replace(/\.$/,'')); }catch{}
    });
  " 2>/dev/null || true)"
fi

printf '\n%s%s\n' "$C_CYAN" "$clear_rule"
printf '  %sLOCALHOST ACCESS%s\n' "$C_BOLD" "$C_RESET"
printf '   • Forge Web         : %shttp://localhost:5173%s\n' "$C_GREEN" "$C_RESET"
printf '   • Forge Admin       : %shttp://localhost:5174%s\n' "$C_GREEN" "$C_RESET"
printf '   • Forge Campus Home : %shttp://localhost:5175%s\n' "$C_GREEN" "$C_RESET"
printf '   • Demo Portal       : %shttp://demo.localhost:5175%s\n' "$C_GREEN" "$C_RESET"
printf '   • Forge API         : %shttp://localhost:5000%s\n' "$C_DIM" "$C_RESET"
printf '   • Campus API        : %shttp://localhost:5100%s\n' "$C_DIM" "$C_RESET"

if [[ -n "$TAILSCALE_IP" ]]; then
  printf '\n  %sTAILSCALE NETWORK (%s)%s\n' "$C_BOLD" "$TAILSCALE_IP" "$C_RESET"
  printf '   • Forge Web         : %shttp://%s:5173%s\n' "$C_CYAN" "$TAILSCALE_IP" "$C_RESET"
  printf '   • Forge Admin       : %shttp://%s:5174%s\n' "$C_CYAN" "$TAILSCALE_IP" "$C_RESET"
  printf '   • Forge Campus Home : %shttp://%s:5175%s\n' "$C_CYAN" "$TAILSCALE_IP" "$C_RESET"
  printf '   • Demo Portal       : %shttp://demo.%s.nip.io:5175%s\n' "$C_CYAN" "$TAILSCALE_IP" "$C_RESET"
  if [[ -n "$TAILSCALE_DNS" ]]; then
    printf '   • Tailscale DNS     : %shttp://%s:5173%s\n' "$C_DIM" "$TAILSCALE_DNS" "$C_RESET"
  fi
else
  printf '\n  %sTAILSCALE%s          : Not connected locally (run tailscale up to expose LAN URLs)\n' "$C_DIM" "$C_RESET"
fi

printf '\n  %sDEMO CREDENTIALS (slug: demo | email domain: demo.forge.edu)%s\n' "$C_BOLD" "$C_RESET"
printf '   • Owner / Admin     : %sowner@demo.forge.edu%s · %sDemo@12345%s\n' "$C_AMBER" "$C_RESET" "$C_DIM" "$C_RESET"
printf '   • Controller / TPO  : %scontroller@demo.forge.edu%s · %stpo@demo.forge.edu%s\n' "$C_AMBER" "$C_RESET" "$C_AMBER" "$C_RESET"
printf '   • Faculty           : %sfaculty.dsa@demo.forge.edu%s · %sDemo@12345%s\n' "$C_AMBER" "$C_RESET" "$C_DIM" "$C_RESET"
printf '   • Student           : %saarav.sharma@demo.forge.edu%s · %sDemo@12345%s\n' "$C_AMBER" "$C_RESET" "$C_DIM" "$C_RESET"
printf '%s%s%s\n\n' "$C_CYAN" "$clear_rule" "$C_RESET"

log_file "Starting pnpm run dev"
: > "$DEV_LOG"
set -o pipefail
pnpm run dev 2>&1 | tee -a "$DEV_LOG"
