#!/bin/sh
set -eu

export NODE_PATH="/opt/sandbox/node_modules"
export PATH="/opt/sandbox/node_modules/.bin:${PATH}"
export HOME="/tmp"
export TMPDIR="/tmp"
export NODE_OPTIONS="${NODE_OPTIONS:---max-old-space-size=256}"

# Locate workspace directory (supports /workspace, /app, or APP_DIR override)
SRC_DIR=""
for candidate in "${APP_DIR:-}" "${WORKSPACE_DIR:-}" "/workspace" "/app" "$(pwd)"; do
  if [ -n "$candidate" ] && [ -d "$candidate" ]; then
    if [ -n "$(ls -A "$candidate" 2>/dev/null || true)" ]; then
      SRC_DIR="$candidate"
      break
    fi
  fi
done

if [ -z "$SRC_DIR" ]; then
  echo "[sandbox:compile_error] No source files found in workspace (/workspace or /app)" >&2
  exit 42
fi

WORK_DIR="/tmp/work"
BUILD_DIR="/tmp/build"

rm -rf "$WORK_DIR" "$BUILD_DIR"
mkdir -p "$WORK_DIR" "$BUILD_DIR"

# Safely copy workspace into writable /tmp/work, skipping symlinks, node_modules, .git, and build outputs
node -e '
const fs = require("node:fs");
const path = require("node:path");

const srcRoot = process.argv[1];
const dstRoot = process.argv[2];
const skipNames = new Set(["node_modules", ".git", "dist", "build", ".next", ".turbo"]);

function copyTree(src, dst) {
  const entries = fs.readdirSync(src, { withFileTypes: true });
  fs.mkdirSync(dst, { recursive: true });
  for (const entry of entries) {
    if (skipNames.has(entry.name)) continue;
    const srcPath = path.join(src, entry.name);
    const dstPath = path.join(dst, entry.name);
    const stat = fs.lstatSync(srcPath);
    if (stat.isSymbolicLink()) continue;
    if (stat.isDirectory()) {
      copyTree(srcPath, dstPath);
    } else if (stat.isFile()) {
      fs.copyFileSync(srcPath, dstPath);
    }
  }
}

copyTree(srcRoot, dstRoot);
' "$SRC_DIR" "$WORK_DIR"

ln -sfn /opt/sandbox/node_modules /tmp/node_modules
ln -sfn /opt/sandbox/node_modules "$WORK_DIR/node_modules"
ln -sfn /opt/sandbox/node_modules "$BUILD_DIR/node_modules"

# Prepare tsconfig, detect entrypoint, and check module mode
META_OUTPUT="$(node -e '
const fs = require("node:fs");
const path = require("node:path");
const ts = require("/opt/sandbox/node_modules/typescript");

const workDir = process.argv[1];
const buildDir = process.argv[2];
const explicitEntry = process.env.ENTRY_FILE || "";

function walkFiles(dir, relBase = "") {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === ".git") continue;
    const rel = relBase ? path.join(relBase, entry.name) : entry.name;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkFiles(full, rel));
    } else if (entry.isFile()) {
      out.push(rel.replace(/\\/g, "/"));
    }
  }
  return out;
}

const files = walkFiles(workDir);
const tsFiles = files.filter((f) => (f.endsWith(".ts") || f.endsWith(".tsx")) && !f.endsWith(".d.ts"));
const jsFiles = files.filter((f) => f.endsWith(".js") || f.endsWith(".mjs") || f.endsWith(".cjs"));

let pkgJson = null;
const pkgPath = path.join(workDir, "package.json");
if (fs.existsSync(pkgPath)) {
  try {
    pkgJson = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
  } catch (err) {
    console.error("[sandbox:compile_error] Invalid package.json:", err.message);
    process.exit(42);
  }
}

function findEntry(candidates, fallbackList) {
  if (explicitEntry && files.includes(explicitEntry)) return explicitEntry;
  if (pkgJson && typeof pkgJson.main === "string") {
    const cleaned = pkgJson.main.replace(/^\.\//, "");
    if (files.includes(cleaned)) return cleaned;
    const asTs = cleaned.replace(/^dist\//, "src/").replace(/\.js$/, ".ts");
    if (files.includes(asTs)) return asTs;
  }
  for (const c of candidates) {
    if (files.includes(c)) return c;
  }
  const nonTest = fallbackList.find((f) => !f.endsWith(".test.ts") && !f.endsWith(".spec.ts"));
  return nonTest || fallbackList[0] || "";
}

const tsCandidates = [
  "src/index.ts",
  "src/server.ts",
  "src/app.ts",
  "src/main.ts",
  "index.ts",
  "server.ts",
  "app.ts",
  "main.ts"
];
const jsCandidates = [
  "src/index.js",
  "src/server.js",
  "src/app.js",
  "index.js",
  "server.js",
  "app.js",
  "index.mjs",
  "server.mjs"
];

if (tsFiles.length === 0) {
  const jsEntry = findEntry(jsCandidates, jsFiles);
  if (!jsEntry) {
    console.error("[sandbox:compile_error] No TypeScript or JavaScript entrypoint found");
    process.exit(42);
  }
  console.log(["js", jsEntry, pkgJson?.type === "module" ? "1" : "0", "0"].join("|"));
  process.exit(0);
}

const tsEntry = findEntry(tsCandidates, tsFiles);
if (!tsEntry) {
  console.error("[sandbox:compile_error] No TypeScript entrypoint found");
  process.exit(42);
}

const userTsconfigPath = path.join(workDir, "tsconfig.json");
const sandboxTsconfigPath = path.join(workDir, ".tsconfig.sandbox.json");
let isEsm = false;
let useTsx = false;

if (fs.existsSync(userTsconfigPath)) {
  const parsed = ts.readConfigFile(userTsconfigPath, (p) => fs.readFileSync(p, "utf8"));
  if (parsed.error) {
    const msg = ts.flattenDiagnosticMessageText(parsed.error.messageText, "\n");
    console.error("[sandbox:compile_error] Invalid tsconfig.json:", msg);
    process.exit(42);
  }
  const userMod = String(parsed.config?.compilerOptions?.module || "").toLowerCase();
  const userRes = String(parsed.config?.compilerOptions?.moduleResolution || "").toLowerCase();
  isEsm = ["es2015", "es2020", "es2022", "esnext", "node16", "nodenext"].includes(userMod) && pkgJson?.type === "module";
  useTsx = userRes === "bundler";

  const wrapperConfig = {
    extends: "./tsconfig.json",
    compilerOptions: {
      outDir: buildDir,
      noEmit: false,
      typeRoots: ["/opt/sandbox/node_modules/@types"]
    }
  };
  fs.writeFileSync(sandboxTsconfigPath, JSON.stringify(wrapperConfig, null, 2));
} else {
  const defaultConfig = {
    compilerOptions: {
      target: "ES2022",
      module: "CommonJS",
      moduleResolution: "Node",
      esModuleInterop: true,
      allowSyntheticDefaultImports: true,
      resolveJsonModule: true,
      strict: true,
      skipLibCheck: true,
      forceConsistentCasingInFileNames: true,
      rootDir: workDir,
      outDir: buildDir,
      typeRoots: ["/opt/sandbox/node_modules/@types"]
    },
    include: ["**/*.ts"],
    exclude: ["node_modules", "**/*.test.ts", "**/*.spec.ts"]
  };
  fs.writeFileSync(sandboxTsconfigPath, JSON.stringify(defaultConfig, null, 2));
}

console.log(["ts", tsEntry, isEsm ? "1" : "0", useTsx ? "1" : "0"].join("|"));
' "$WORK_DIR" "$BUILD_DIR")" || exit $?

IFS='|' read -r MODE ENTRY_REL IS_ESM USE_TSX <<EOF
$META_OUTPUT
EOF

cd "$WORK_DIR"

if [ "$MODE" = "ts" ]; then
  if ! tsc -p "$WORK_DIR/.tsconfig.sandbox.json" --noEmit false --noEmitOnError true --outDir "$BUILD_DIR" --incremental false; then
    echo "[sandbox:compile_error] TypeScript check/compilation failed" >&2
    exit 42
  fi
fi

# Copy runtime non-TS assets (e.g., .sql, .json) and resolve compiled entrypoint path
COMPILED_ENTRY="$(node -e '
const fs = require("node:fs");
const path = require("node:path");

const workDir = process.argv[1];
const buildDir = process.argv[2];
const mode = process.argv[3];
const entryRel = process.argv[4];
const isEsm = process.argv[5] === "1";

function copyAssets(src, dst, relBase = "") {
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === ".git") continue;
    const rel = relBase ? path.join(relBase, entry.name) : entry.name;
    const srcPath = path.join(src, entry.name);
    const dstPath = path.join(dst, entry.name);
    if (entry.isDirectory()) {
      copyAssets(srcPath, dstPath, rel);
    } else if (entry.isFile()) {
      if (mode === "ts") {
        if (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx") || entry.name === "tsconfig.json" || entry.name === ".tsconfig.sandbox.json" || entry.name === "package.json" || entry.name === "package-lock.json") {
          continue;
        }
      } else if (entry.name === "package.json" || entry.name === "package-lock.json") {
        continue;
      }
      fs.mkdirSync(path.dirname(dstPath), { recursive: true });
      if (!fs.existsSync(dstPath)) {
        fs.copyFileSync(srcPath, dstPath);
      }
    }
  }
}

copyAssets(workDir, buildDir);
fs.writeFileSync(path.join(buildDir, "package.json"), JSON.stringify({ type: isEsm ? "module" : "commonjs" }));

if (mode === "js") {
  const target = path.join(buildDir, entryRel);
  if (!fs.existsSync(target)) process.exit(42);
  console.log(target);
  process.exit(0);
}

const jsRel = entryRel.replace(/\.tsx?$/, ".js");
const strippedSrc = jsRel.replace(/^src\//, "");
const baseName = path.basename(jsRel);

const candidates = [
  path.join(buildDir, jsRel),
  path.join(buildDir, strippedSrc),
  path.join(buildDir, baseName),
  path.join(buildDir, "src/index.js"),
  path.join(buildDir, "index.js"),
  path.join(buildDir, "src/server.js"),
  path.join(buildDir, "server.js"),
  path.join(buildDir, "src/app.js"),
  path.join(buildDir, "app.js"),
  path.join(buildDir, "main.js")
];

for (const c of candidates) {
  if (fs.existsSync(c)) {
    console.log(c);
    process.exit(0);
  }
}

console.error("[sandbox:compile_error] Compiled entrypoint not found in /tmp/build for:", entryRel);
process.exit(42);
' "$WORK_DIR" "$BUILD_DIR" "$MODE" "$ENTRY_REL" "$IS_ESM")" || exit $?

cd "$BUILD_DIR"

if [ "$USE_TSX" = "1" ]; then
  exec /opt/sandbox/node_modules/.bin/tsx "$COMPILED_ENTRY"
fi

exec node "$COMPILED_ENTRY"
