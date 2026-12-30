// Isolated, zero-trust SQL query & schema evaluation sandbox using a dedicated
// Python sqlite3 in-memory (:memory:) subprocess.
//
// Security properties:
//   - Never connects to Postgres or DATABASE_URL — students cannot read or mutate
//     platform/Campus tables.
//   - Runs in a fresh OS subprocess with `PRAGMA trusted_schema = OFF`,
//     sqlite3.set_authorizer denying ATTACH/DETACH/LOAD_EXTENSION/PRAGMA writes,
//     and a bytecode progress handler preventing infinite recursive CTEs.
//   - Hard wall-clock timeout, stdout byte limit, and deterministic result
//     comparison (with optional column/row ordering).

import { execFile } from 'node:child_process';

export interface SqlTestCase {
  id?: string;
  label?: string;
  seedSql?: string;
  expectedRows?: unknown[][];
  expectedColumns?: string[];
  orderSensitive?: boolean;
  /** Optional verification SELECT run after student DDL + seed DML (for schema design tasks). */
  verifySql?: string;
}

export interface SqlSandboxInput {
  mode: 'sql_query' | 'sql_schema';
  setupSql: string;
  studentSql: string;
  testCases: SqlTestCase[];
  timeoutMs?: number;
  maxOps?: number;
  maxOutputBytes?: number;
  maxRows?: number;
}

export interface SqlCaseResult {
  id: string;
  label: string;
  passed: boolean;
  error?: string;
  actualColumns?: string[];
  actualRowCount?: number;
  expectedRowCount?: number;
  /** Truncated preview of actual rows (safe for feedback; caller decides visibility for hidden cases). */
  actualPreview?: unknown[][];
}

export interface SqlSandboxResult {
  ok: boolean;
  passed: number;
  total: number;
  timeMs: number;
  error?: string;
  cases: SqlCaseResult[];
}

const MAX_SQL_LENGTH = 50_000;

const PYTHON_RUNNER = String.raw`
import json, sqlite3, sys

ALLOWED_PRAGMAS = {"table_info", "foreign_key_list", "index_list", "index_info"}

def make_authorizer(mode):
    def auth(action, arg1, arg2, db_name, trigger):
        # Always deny attaching external files, loading extensions, or touching non-main DBs.
        if action in (
            sqlite3.SQLITE_ATTACH,
            sqlite3.SQLITE_DETACH,
            sqlite3.SQLITE_FUNCTION,
        ):
            if action == sqlite3.SQLITE_FUNCTION:
                fn = (arg2 or "").lower()
                if fn in ("load_extension", "fts3_tokenizer"):
                    return sqlite3.SQLITE_DENY
                return sqlite3.SQLITE_OK
            return sqlite3.SQLITE_DENY
        if action == sqlite3.SQLITE_PRAGMA:
            pname = (arg1 or "").lower()
            # Only allow read-only schema inspection pragmas with no value assignment.
            if pname in ALLOWED_PRAGMAS and arg2 is None:
                return sqlite3.SQLITE_OK
            return sqlite3.SQLITE_DENY
        # Prevent recursive/trigger abuse in query mode.
        if mode == "sql_query" and action in (
            sqlite3.SQLITE_INSERT,
            sqlite3.SQLITE_UPDATE,
            sqlite3.SQLITE_DELETE,
            sqlite3.SQLITE_DROP_TABLE,
            sqlite3.SQLITE_DROP_INDEX,
            sqlite3.SQLITE_DROP_VIEW,
            sqlite3.SQLITE_DROP_TRIGGER,
            sqlite3.SQLITE_CREATE_TABLE,
            sqlite3.SQLITE_CREATE_INDEX,
            sqlite3.SQLITE_CREATE_VIEW,
            sqlite3.SQLITE_CREATE_TRIGGER,
            sqlite3.SQLITE_CREATE_TEMP_TABLE,
            sqlite3.SQLITE_ALTER_TABLE,
            sqlite3.SQLITE_REINDEX,
        ):
            return sqlite3.SQLITE_DENY
        return sqlite3.SQLITE_OK
    return auth

def norm_cell(v):
    if v is None:
        return None
    if isinstance(v, float):
        return round(v, 6)
    if isinstance(v, bytes):
        return v.hex()
    return v

def norm_rows(rows, order_sensitive):
    converted = [[norm_cell(c) for c in row] for row in rows]
    if not order_sensitive:
        converted.sort(key=lambda r: json.dumps(r, sort_keys=True, default=str))
    return converted

def run_single(stmt, con, max_rows):
    cur = con.execute(stmt)
    cols = [d[0] for d in (cur.description or [])]
    rows = cur.fetchmany(max_rows + 1)
    truncated = len(rows) > max_rows
    if truncated:
        rows = rows[:max_rows]
    return cols, rows, truncated

def main():
    payload = json.loads(sys.stdin.read())
    mode = payload["mode"]
    setup_sql = payload.get("setupSql") or ""
    student_sql = (payload.get("studentSql") or "").strip()
    max_ops = int(payload.get("maxOps") or 200000)
    max_rows = int(payload.get("maxRows") or 500)
    cases = payload.get("testCases") or []

    out_cases = []
    passed = 0

    for idx, tc in enumerate(cases):
        cid = str(tc.get("id") or f"case-{idx+1}")
        label = str(tc.get("label") or f"Test case {idx+1}")
        con = sqlite3.connect(":memory:")
        ops = [0]
        try:
            con.execute("PRAGMA trusted_schema = OFF")
            con.execute("PRAGMA foreign_keys = ON")

            # Setup SQL runs before student authorizer so DDL/seed works.
            if mode == "sql_query":
                if setup_sql.strip():
                    con.executescript(setup_sql)
                seed = (tc.get("seedSql") or "").strip()
                if seed:
                    con.executescript(seed)

            def progress():
                ops[0] += 1000
                return 1 if ops[0] > max_ops else 0

            con.set_progress_handler(progress, 1000)
            con.set_authorizer(make_authorizer(mode))

            if not student_sql:
                out_cases.append({"id": cid, "label": label, "passed": False, "error": "Empty SQL submission."})
                continue

            if mode == "sql_query":
                # Execute single SELECT/WITH query cleanly (sqlite3.execute rejects multi-statement SQL natively).
                clean = student_sql.strip()
                if clean.endswith(";"):
                    clean = clean[:-1].strip()
                if not clean:
                    out_cases.append({"id": cid, "label": label, "passed": False, "error": "Empty SQL submission."})
                    continue
                if not sqlite3.complete_statement(clean + ";"):
                    out_cases.append({"id": cid, "label": label, "passed": False, "error": "Incomplete SQL statement."})
                    continue
                cols, rows, truncated = run_single(clean, con, max_rows)
                if truncated:
                    out_cases.append({"id": cid, "label": label, "passed": False, "error": f"Query returned more than {max_rows} rows."})
                    continue
            else:
                # Schema design mode: student supplies DDL, then optional seed + verification query run.
                con.executescript(student_sql)
                con.set_authorizer(None)
                if setup_sql.strip():
                    con.executescript(setup_sql)
                seed = (tc.get("seedSql") or "").strip()
                if seed:
                    con.executescript(seed)
                verify = (tc.get("verifySql") or "").strip()
                if not verify:
                    out_cases.append({"id": cid, "label": label, "passed": True, "actualColumns": [], "actualRowCount": 0})
                    passed += 1
                    continue
                cols, rows, truncated = run_single(verify, con, max_rows)
                if truncated:
                    out_cases.append({"id": cid, "label": label, "passed": False, "error": f"Verification query returned more than {max_rows} rows."})
                    continue

            order_sensitive = bool(tc.get("orderSensitive", False))
            actual_norm = norm_rows(rows, order_sensitive)
            expected_norm = norm_rows(tc.get("expectedRows") or [], order_sensitive)
            expected_cols = tc.get("expectedColumns")

            cols_ok = True
            if expected_cols is not None:
                cols_ok = [c.lower() for c in cols] == [str(c).lower() for c in expected_cols]

            rows_ok = actual_norm == expected_norm
            ok = cols_ok and rows_ok
            if ok:
                passed += 1
            err = None
            if not cols_ok:
                err = f"Expected columns {expected_cols}, got {cols}."
            elif not rows_ok:
                err = f"Result rows did not match expected output ({len(actual_norm)} vs {len(expected_norm)} rows)."
            out_cases.append({
                "id": cid,
                "label": label,
                "passed": ok,
                "error": err,
                "actualColumns": cols,
                "actualRowCount": len(actual_norm),
                "expectedRowCount": len(expected_norm),
                "actualPreview": actual_norm[:10],
            })
        except (sqlite3.OperationalError, sqlite3.DatabaseError) as e:
            msg = str(e)
            if "interrupted" in msg.lower():
                msg = "Query exceeded execution step limit (possible infinite recursion or Cartesian product)."
            elif "not authorized" in msg.lower():
                msg = "Disallowed SQL operation in sandbox."
            elif "one statement at a time" in msg.lower():
                msg = "Only a single SELECT/WITH query is allowed."
            out_cases.append({"id": cid, "label": label, "passed": False, "error": msg[:300]})
        except Exception as e:
            out_cases.append({"id": cid, "label": label, "passed": False, "error": str(e)[:300]})
        finally:
            try:
                con.close()
            except Exception:
                pass

    print(json.dumps({
        "ok": True,
        "passed": passed,
        "total": len(cases),
        "cases": out_cases,
    }))

if __name__ == "__main__":
    main()
`;

export function validateSqlInput(input: SqlSandboxInput): string | null {
  if (input.mode !== 'sql_query' && input.mode !== 'sql_schema') {
    return 'SQL mode must be sql_query or sql_schema.';
  }
  if (typeof input.studentSql !== 'string' || !input.studentSql.trim()) {
    return 'SQL submission is empty.';
  }
  if (input.studentSql.length > MAX_SQL_LENGTH) {
    return `SQL submission exceeds ${MAX_SQL_LENGTH} characters.`;
  }
  if ((input.setupSql ?? '').length > MAX_SQL_LENGTH) {
    return `Setup SQL exceeds ${MAX_SQL_LENGTH} characters.`;
  }
  if (!Array.isArray(input.testCases) || input.testCases.length === 0) {
    return 'At least one SQL test case is required.';
  }
  if (input.testCases.length > 50) {
    return 'A maximum of 50 SQL test cases are allowed per evaluation.';
  }
  return null;
}

export async function evaluateSqlSubmission(input: SqlSandboxInput): Promise<SqlSandboxResult> {
  const start = Date.now();
  const validationError = validateSqlInput(input);
  if (validationError) {
    return { ok: false, passed: 0, total: input.testCases?.length ?? 0, timeMs: 0, error: validationError, cases: [] };
  }

  const timeoutMs = Math.min(10_000, Math.max(500, input.timeoutMs ?? 3_000));
  const maxOutputBytes = Math.min(2_000_000, Math.max(64_000, input.maxOutputBytes ?? 512_000));
  const payload = JSON.stringify({
    mode: input.mode,
    setupSql: input.setupSql ?? '',
    studentSql: input.studentSql,
    testCases: input.testCases,
    maxOps: Math.min(2_000_000, Math.max(10_000, input.maxOps ?? 200_000)),
    maxRows: Math.min(2_000, Math.max(1, input.maxRows ?? 500)),
  });

  return new Promise((resolve) => {
    const child = execFile(
      process.env.PYTHON_BIN || 'python3',
      ['-I', '-S', '-c', PYTHON_RUNNER],
      {
        timeout: timeoutMs,
        maxBuffer: maxOutputBytes,
        env: { PATH: process.env.PATH || '/usr/bin:/bin', PYTHONDONTWRITEBYTECODE: '1' },
      },
      (err, stdout, stderr) => {
        const timeMs = Date.now() - start;
        if (err) {
          const killed = (err as NodeJS.ErrnoException & { killed?: boolean }).killed;
          return resolve({
            ok: false,
            passed: 0,
            total: input.testCases.length,
            timeMs,
            error: killed ? `SQL evaluation timed out after ${timeoutMs}ms.` : (stderr || err.message).slice(0, 300),
            cases: [],
          });
        }
        try {
          const parsed = JSON.parse(stdout) as { ok: boolean; passed: number; total: number; cases: SqlCaseResult[] };
          resolve({ ...parsed, timeMs });
        } catch {
          resolve({
            ok: false,
            passed: 0,
            total: input.testCases.length,
            timeMs,
            error: 'SQL sandbox returned malformed output.',
            cases: [],
          });
        }
      }
    );
    child.stdin?.on('error', () => {});
    child.stdin?.write(payload);
    child.stdin?.end();
  });
}
