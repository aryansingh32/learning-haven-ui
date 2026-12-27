# Forge Campus — Production Backup & Disaster Recovery Runbook

> **Status:** Automated local drill script verified (`scripts/ops/backup-restore-drill.sh`). **Live production backup scheduling & PITR remain owner console steps before real colleges go live.**

## 1. Recovery Objectives (Proposed Targets)

| Tier | RPO (max data loss) | RTO (max restore time) | Mechanism |
|---|---|---|---|
| Production database (Supabase Postgres) | ≤ 5 min (PITR) / ≤ 24 h (daily snapshot) | ≤ 60 min | Supabase automated daily backups + Point-in-Time Recovery (PITR) |
| Private Supabase Storage (`campus-assessment-files`) | ≤ 24 h | ≤ 2 h | Bucket object versioning / periodic off-region mirror |
| Secrets & config | 0 | ≤ 15 min | Password manager / secret vault (never committed to git) |

## 2. Pre-Launch Owner Checklist (Supabase Dashboard)

1. Enable **Daily Backups** (minimum 7–30 day retention) on the production Supabase project.
2. Enable **Point-in-Time Recovery (PITR)** before onboarding institutions running live end-semester examinations.
3. Enable **private bucket** `campus-assessment-files` in Supabase Storage with public access **disabled** (signed URLs only).
4. Record database encryption/retention contacts and verify only `owner` / DBA accounts can download backups.
5. Schedule a **monthly restore drill** onto a disposable staging instance and archive the drill output.

## 3. Running a Backup & Restore Drill Locally (Disposable DB Only)

Never point `RESTORE_ADMIN_URL` at a live Supabase database.

```bash
SOURCE_DATABASE_URL="postgresql://postgres@127.0.0.1:54329/forge_db_test" \
RESTORE_ADMIN_URL="postgresql://postgres@127.0.0.1:54329/postgres" \
bash scripts/ops/backup-restore-drill.sh
```

What the drill verifies:
1. Creates a compressed custom-format dump (`pg_dump -Fc --no-owner --no-acl`).
2. Computes and checks `sha256sum` integrity.
3. Lists archive table-of-contents entries (`pg_restore -l`).
4. Restores cleanly into a brand-new disposable database (`pg_restore --exit-on-error`).
5. Compares exact row counts across every base table in `campus` and `public` between source and restored DBs.
6. Drops the disposable restore DB and deletes temporary dump files automatically (pass `--keep-backup` to retain the archive).

## 4. Incident Recovery Procedure

1. Freeze exam mutations (enable maintenance mode in Forge Admin Control Centre) and preserve incident logs.
2. Confirm blast radius (time window, affected `org_id`s, whether live attempts are in flight).
3. Restore to a **new** database instance via Supabase PITR (preferred) or verified `pg_dump` archive.
4. Re-verify `SELECT count(*) FROM campus.organizations`, `campus.assignments`, `public.test_attempts`, and `campus.audit_log` chain integrity (`GET /campus/v1/orgs/:orgId/compliance/audit-chain/verify`).
5. Switch `DATABASE_URL` only after smoke checks pass (`/ready`, login, read-only exam fetch).
6. Document root cause, actual RPO/RTO achieved, and DPDP privacy notification assessment (if personal data was affected).
