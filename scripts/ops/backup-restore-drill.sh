#!/usr/bin/env bash
# Disposable Postgres backup & restore drill (pg_dump -Fc -> pg_restore -> parity check).
# Usage:
#   SOURCE_DATABASE_URL="postgresql://postgres@127.0.0.1:54329/forge_db_test" \
#   RESTORE_ADMIN_URL="postgresql://postgres@127.0.0.1:54329/postgres" \
#   bash scripts/ops/backup-restore-drill.sh
#
# Safety: refuses supabase.co / supabase.com URLs unless --confirm-production is passed.
set -euo pipefail

CONFIRM_PROD=0
KEEP_BACKUP=0
for arg in "$@"; do
  case "$arg" in
    --confirm-production) CONFIRM_PROD=1 ;;
    --keep-backup) KEEP_BACKUP=1 ;;
  esac
done

: "${SOURCE_DATABASE_URL:?Set SOURCE_DATABASE_URL to the Postgres database to back up}"
: "${RESTORE_ADMIN_URL:?Set RESTORE_ADMIN_URL to a disposable Postgres admin database}"

for u in "$SOURCE_DATABASE_URL" "$RESTORE_ADMIN_URL"; do
  case "$u" in
    *supabase.co*|*supabase.com*)
      if [[ "$CONFIRM_PROD" -ne 1 ]]; then
        echo "Refusing to touch a Supabase URL without --confirm-production." >&2
        exit 1
      fi
      ;;
  esac
done

if [[ "$RESTORE_ADMIN_URL" == *supabase.co* || "$RESTORE_ADMIN_URL" == *supabase.com* ]]; then
  echo "Refusing to create/drop drill databases on a Supabase URL." >&2
  exit 1
fi

STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
BACKUP_DIR="${BACKUP_DIR:-/tmp/forge_dr_drill_${STAMP}}"
DUMP_FILE="${BACKUP_DIR}/campus_backup.dump"
SHA_FILE="${BACKUP_DIR}/campus_backup.dump.sha256"
RESTORE_DB="${RESTORE_DB:-lh_dr_restore_${STAMP,,}}"
RESTORE_DB="${RESTORE_DB//[^a-z0-9_]/_}"
RESTORE_URL="${RESTORE_ADMIN_URL%/*}/${RESTORE_DB}"

mkdir -p "$BACKUP_DIR"

cleanup() {
  psql -X -q -v ON_ERROR_STOP=0 "$RESTORE_ADMIN_URL" \
    -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${RESTORE_DB}' AND pid <> pg_backend_pid();" >/dev/null 2>&1 || true
  psql -X -q -v ON_ERROR_STOP=0 "$RESTORE_ADMIN_URL" -c "DROP DATABASE IF EXISTS ${RESTORE_DB};" >/dev/null 2>&1 || true
  if [[ "$KEEP_BACKUP" -ne 1 ]]; then
    rm -rf "$BACKUP_DIR"
  fi
}
trap cleanup EXIT

START_MS="$(date +%s%3N)"
echo "→ Dumping source database (custom format, compressed)..."
pg_dump -Fc --no-owner --no-acl -f "$DUMP_FILE" "$SOURCE_DATABASE_URL"
sha256sum "$DUMP_FILE" > "$SHA_FILE"
DUMP_BYTES="$(wc -c < "$DUMP_FILE")"
echo "  dump bytes: ${DUMP_BYTES}"

echo "→ Verifying archive checksum and TOC..."
sha256sum -c "$SHA_FILE" >/dev/null
TOC_COUNT="$(pg_restore -l "$DUMP_FILE" | grep -vc '^;' || true)"
echo "  archive entries: ${TOC_COUNT}"

echo "→ Creating disposable restore DB (${RESTORE_DB}) and restoring..."
psql -X -q -v ON_ERROR_STOP=1 "$RESTORE_ADMIN_URL" -c "DROP DATABASE IF EXISTS ${RESTORE_DB};" -c "CREATE DATABASE ${RESTORE_DB};"
pg_restore --no-owner --no-acl --exit-on-error -d "$RESTORE_URL" "$DUMP_FILE"

echo "→ Comparing schema table counts and key row counts..."
QUERY="
SELECT table_schema || '.' || table_name AS tbl,
       (xpath('/row/cnt/text()', query_to_xml(format('SELECT count(*) AS cnt FROM %I.%I', table_schema, table_name), false, true, '')))[1]::text::int AS row_count
  FROM information_schema.tables
 WHERE table_schema IN ('campus', 'public')
   AND table_type = 'BASE TABLE'
 ORDER BY 1;
"
SRC_COUNTS="${BACKUP_DIR}/src_counts.txt"
DST_COUNTS="${BACKUP_DIR}/dst_counts.txt"
psql -X -t -A -F',' -v ON_ERROR_STOP=1 "$SOURCE_DATABASE_URL" -c "$QUERY" > "$SRC_COUNTS"
psql -X -t -A -F',' -v ON_ERROR_STOP=1 "$RESTORE_URL" -c "$QUERY" > "$DST_COUNTS"

if ! diff -u "$SRC_COUNTS" "$DST_COUNTS"; then
  echo "DR DRILL FAILED: Table/row count mismatch between source and restored DB." >&2
  exit 1
fi

TABLE_TOTAL="$(wc -l < "$SRC_COUNTS")"
END_MS="$(date +%s%3N)"
ELAPSED_MS=$((END_MS - START_MS))
echo "DR DRILL PASSED: ${TABLE_TOTAL} tables verified identical in ${ELAPSED_MS}ms (archive ${DUMP_BYTES} bytes, ${TOC_COUNT} TOC entries)."
