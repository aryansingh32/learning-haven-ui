# DPDP Act 2023, Governance, Security & Operations Runbook (W14)

Covers checklist items: `A6.03`, `F3.03`, `F3.04`, `L1.05`, `L1.06`, `L1.08`, `L1.09`, `L2.01`–`L2.11`, `M1.01`, `M1.11`–`M1.13`, `M1.15`, `N1.07`, `N1.08`, `N1.12`, `N1.15`, `N3.07`, `N3.10`, `N3.14`, `N4.02`–`N4.05`.

## 1. Indian DPDP Act 2023 Compliance Checklist
- **Notice & Consent Ledger (`F3.04`, `L2.07`)**: Every candidate decision (`exam_rules`, `webcam_snapshots`, `screen_share_perm`, `privacy_notice`, `audio_deferred`) is appended to `campus.consent_records` with `policy_version`, `disclosure_snapshot`, and `ip_address`. Protected by `campus.block_mutation()` (`UPDATE`/`DELETE` rejected even for table owners).
- **Evidence Access Trail (`L2.08`, `N4.02`)**: Every snapshot, recording, script, or export inspection is appended to `campus.evidence_access_logs` (immutable via `campus.block_mutation()`).
- **Data Principal Export (`L2.09`)**: `POST /campus/v1/orgs/:orgId/compliance/data-requests` (`kind: 'export'`) + `POST .../process` builds a real org-scoped JSON bundle and records `logExport`.
- **Right to Erasure (`L2.10`)**: Non-destructive anonymisation only — scrubs mutable org PII (`campus.roster_entries`, nullable fields on `campus.org_memberships`, suspends membership) while preserving immutable `consent_records`, `audit_log`, `evidence_access_logs`, and aggregate attempt stats.
- **Retention & Legal Hold (`L2.06`, `N4.05`)**: Configured per college in `campus.org_plans` (`retention_days` 30–3650, `legal_hold boolean`). Purge scripts require explicit `app.allow_retention_purge = 'on'` session setting on `campus.proctoring_snapshots`.
- **Accessibility Exceptions (`L2.11`)**: Standing or per-assignment exemptions (`webcam_exempt`, `fullscreen_exempt`, `scribe_approved`, `assistive_tech`, etc.) live in `campus.accessibility_exceptions` with audit trail.
- **Privacy Incident Register (`N4.04`)**: Tracked in `campus.privacy_incidents` (`open` → `investigating` → `notified` → `closed`). High/critical incidents trigger immediate Data Protection Officer review, containment logging, affected-principal count confirmation, and statutory notification assessment (DPB/affected individuals).

## 2. API Versioning & Documentation Policy (`M1.11`, `M1.12`, `M1.13`, `M1.15`)
- **Base prefix**: Institutional APIs are mounted under `/campus/v1`.
- **Response headers**: Integrations and Compliance routes emit `X-API-Version: 1` and `X-Request-Id` on every response.
- **Deprecation policy**: Breaking schema or route changes ship under `/campus/v2`. Deprecated v1 endpoints remain active for at least **90 days** with `Deprecation: true` and `Sunset: <RFC 7231 date>` headers.
- **OpenAPI 3.1**: Served live at `GET /campus/v1/orgs/:orgId/integrations/openapi.json`.
- **API Keys (`L1.05`, `M1.13`)**: Scoped keys (`fc_live_...`) are shown once at creation; only SHA-256 hex digests (`key_hash`) and `key_prefix` are stored. Audit triggers redact `key_hash`.
- **Webhooks (`L1.06`, `M1.15`)**: Payloads are signed with HMAC-SHA256 (`X-Forge-Signature: t=<epoch>,v1=<hex>`). Endpoint signing secrets are stored encrypted with AES-256-GCM (`WEBHOOK_SECRET_KEY`). URL validation and pre-send DNS resolution block loopback, RFC1918, CGNAT, link-local (`169.254.0.0/16`), and metadata endpoints. Retries use exponential backoff (`30s * 2^(attempts-1)`, capped at `3600s`, up to `max_attempts`).

## 3. Password Policy, CORS, Upload Hardening & Branding (`N1.07`, `N1.08`, `N1.15`, `L1.09`)
- **Password handling (`N1.15`)**: Authentication is delegated to Supabase Auth (bcrypt/argon2). Recommended Supabase project settings: minimum length 12 characters, leaked-password protection enabled, MFA optional for students / required for `owner`, `admin`, and `exam_controller`, auth endpoint rate limit enabled.
- **CSRF & CORS (`N1.07`)**: Campus API authenticates strictly via `Authorization: Bearer <JWT>` (`credentials: false`), eliminating ambient cookie CSRF. Allowed origins are locked to `CORS_ORIGINS` plus validated college subdomains (`isCollegeOrigin` enforces HTTPS outside loopback).
- **File uploads (`N1.08`, `L1.08`, `M1.01`)**: `.xlsx` / `.csv` import preview enforces extension & MIME allowlists, 5 MB raw upload cap, filename path stripping, ZIP entry cap (64), and expanded uncompressed cap (16 MB) to prevent zip bombs. Generated `.xlsx` cells neutralize formula injection (`=`, `+`, `-`, `@`).
- **Branding (`L1.09`)**: `campus.organizations` stores `logo_url`, `brand_color`, and `slug` with WCAG foreground/ring contrast helpers in `CampusContext`.

## 4. Secret Management Owner Decision (`N1.12`)
- **Do NOT touch `apps/api/test-db.js` or `apps/api/test-db.ts`**: Per explicit owner policy, the legacy dev key inside those files is intentionally left untouched by automated builders. This runbook records the finding only; rotation/removal requires explicit owner action.
- **Required Campus API secrets (production)**: `WEBHOOK_SECRET_KEY` (32+ random bytes for AES-256-GCM webhook secret encryption), `BLIND_TOKEN_SECRET` (32+ bytes), `CRON_SECRET` (16+ bytes), `DATABASE_SSL_CA` for verified TLS to Postgres.

## 5. Structured Request Correlation (`N3.14`)
- `apps/campus-api/src/app.ts` assigns/propagates `X-Request-Id` (`^[a-zA-Z0-9._-]{1,128}$`, else `crypto.randomUUID()`).
- All error responses follow `{ error, code, requestId, retryable, details? }` without leaking stack traces or database secrets.
- Database audit triggers (`campus.audit_w14_redacted_row`) explicitly omit `key_hash`, `secret_hash`, `secret_ciphertext`, and `export_payload`.

## 6. Accessibility Verification Checklist (`N4.03`)
- All W14 Integrations & Compliance controls use Radix/shadcn primitives, `min-h-11` (44px) touch targets, explicit `<Label>` / `aria-label` associations, `aria-invalid` + `aria-describedby` error messages, focus-visible rings, and responsive `390px` horizontal-scroll wrappers on tab lists and data tables.
- Before production launch, run an automated axe-core scan + full keyboard navigation walkthrough (Tab/Shift+Tab/Escape inside dialogs) across Campus, Admin, and My College portals.

## 7. Local Load-Test Runbook (`N3.07`, `N3.10`)
- Live queue depths and recent failed/retrying jobs across `coding_grade_jobs`, `similarity_jobs`, `notifications`, and `webhook_deliveries` are exposed at `GET /campus/v1/orgs/:orgId/integrations/queues/health`.
- Run local disposable load testing **only against loopback**:
  ```bash
  LOAD_TEST_URL=http://127.0.0.1:5100 \
  LOAD_TEST_CONCURRENCY=25 \
  LOAD_TEST_REQUESTS=200 \
  node scripts/load/exam-load-test.mjs
  ```
- The script hard-refuses any non-loopback or hosted/Supabase URL. Production load tests require written owner approval and a staging replica.
