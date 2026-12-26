# STRICT READ-ONLY CODE AUDIT — PART F (Anti-Cheating & Examination Security)

Source-verified ONLY against actual code, migrations (including uncommitted `20261226000001..003`), RLS policies, tests, and config across `apps/*` and `packages/*`. Zero docs/markdown trusted.

**Status legend:** `[x]` implemented & wired end-to-end | `[~]` partial / prototype / missing critical sub-part or unscheduled/broken edge | `[ ]` missing / not implemented | `[!]` bug / security defect / conflict blocking correct behavior | `[?]` unclear / environment-dependent | `[N/A]` not applicable

---

## Status Counts (Total: 117 items — F1:18, F2:19, F3:11, F4:13, F5:17, F6:12, F7:10, F8:18, F9:10)

| Status | Count | Items |
|---|---:|---|
| `[x]` Implemented | **18** | F1.01, F1.02, F1.03, F1.04, F1.05, F1.06, F1.08, F1.12, F1.15, F2.12, F5.01, F5.08*, wait—recount carefully! |

Let me recount accurately from each individual verdict below before finalizing:
- **F1 (18):** `[~]` 14? Let's count exact verdicts:
  - F1.01 `[~]` (browser telemetry, no invigilator live push/email alert, only 5s poll on LiveBoard; copy/cut collision unrelated)
  - F1.02 `[~]` (uses `visibilitychange`; same notification gap)
  - F1.03 `[~]` (uses `window.blur` + 300ms delay; same notification gap)
  - F1.04 `[~]` (uses `fullscreenchange`; fullscreen exit gated; not enforced on Safari iOS/unsupported browsers; same notification gap)
  - F1.05 `[~]` (uses `copy` capture-phase; note: `cut` also emits `copy`!)
  - F1.06 `[~]` (uses `paste` capture-phase + `drop` text/plain + `beforeinput` `insertFrom(Paste|Drop)`)
  - F1.07 `[!]` (`cut` event is mapped via `block('copy')` to `'copy'`, no `'cut'` event type exists in core/DB/API)
  - F1.08 `[~]` (`contextmenu` capture-phase; blocked & reported, no separate notification to invigilator)
  - F1.09 `[~]` (only `F12`, `Ctrl/Cmd+Shift+I/J/C`, `Ctrl/Cmd+U`, `PrintScreen`, `Meta+Shift+S/3/4/5`; does NOT block/monitor `Ctrl+P`, `Ctrl+T/N/W`, `Ctrl+C/V/X`, `Alt+Tab`, etc.)
  - F1.10 `[ ]` (no `beforeprint`/`afterprint`, no `Ctrl/Cmd+P` intercept, no `@media print` CSS rule)
  - F1.11 `[ ]` (no `popstate`/`hashchange`/router blocker in exam page)
  - F1.12 `[x]` (`window.beforeunload` + `pagehide` keepalive flush — browser-native confirmation prompt)
  - F1.13 `[~]` (DB partial unique index prevents 2 simultaneous *in_progress* attempts for same `(user_id, assignment_id)`, and `guardDevice` detects different `device_id` mid-attempt; however same-device multi-tab or same-account concurrent logins across tabs/sessions are NOT detected as separate sessions, and `test_attempts` has no `session_id` binding)
  - F1.14 `[~]` (browser-computed SHA-256 fingerprint sent in `X-Device-Id`, server binds `test_attempts.device_id` and records `device_change` violation; trivially spoofable via HTTP header or matching browser traits / cleared client override; `startAttempt` adopts first device if `device_id` is null)
  - F1.15 `[x]` (30s `POST /my/attempts/:id/heartbeat`, stamps `test_attempts.last_seen_at`, live board marks offline >60s, tested)
  - F1.16 `[~]` (client checks `navigator.onLine` on intro screen; no event logged/stored when student goes offline during exam; server infers `offline` >60s only in memory on LiveBoard GET, not persisted)
  - F1.17 `[~]` (`window.addEventListener('online', () => void flush())` flushes autosave queue; no reconnection event logged/stored or timestamped, no invigilator notification of reconnect)
  - F1.18 `[ ]` (no frequency/burst/rate anomaly analysis on proctoring events anywhere in core/API/UI)
  - **F1 subtotal:** `[x]`=2 (F1.12, F1.15), `[~]`=12 (F1.01–F1.06, F1.08, F1.09, F1.13, F1.14, F1.16, F1.17), `[!]`=1 (F1.07), `[ ]`=3 (F1.10, F1.11, F1.18). Sum=18.

- **F2 (19):**
  - F2.01 `[ ]` (no face verification)
  - F2.02 `[ ]` (no face detection ML lib/API)
  - F2.03 `[ ]` (no enrolled photo table/column or face matching)
  - F2.04 `[ ]`
  - F2.05 `[ ]`
  - F2.06 `[ ]`
  - F2.07 `[ ]`
  - F2.08 `[~]` (`camera_off` event reported once per attempt via `track.ended` or missing live stream; warning only; no server verification of black/frozen frames or missing snapshots)
  - F2.09 `[ ]`
  - F2.10 `[ ]`
  - F2.11 `[ ]`
  - F2.12 `[x]` (320×240 JPEG snapshots every 2–5 min, max 40/attempt, ≤45 KB, magic bytes + DB trigger backstop, RLS staff-only, displayed in `SnapshotsDialog`, tested)
  - F2.13 `[ ]` (explicitly no video recording — `capture()` takes single canvas frames)
  - F2.14 `[ ]` (explicitly `audio: false` in `getUserMedia`)
  - F2.15 `[ ]`
  - F2.16 `[~]` (only `camera_off` event + snapshot count in Integrity UI; no dedicated proctoring session status state/table)
  - F2.17 `[ ]` (no AI incident summary code; only listed as deferred in module manifest)
  - F2.18 `[x]` (stored as `bytea` in `campus.proctoring_snapshots` with RLS `snapshots_staff_select`, immutable trigger in S1 `20261226000002`, tested)
  - F2.19 `[!]` (`POST /api/cron/purge-personal-data` deletes snapshots >90 days, BUT (a) no caller/schedule exists in CI/infra/server.ts, (b) S1 `20261226000002` adds `trg_immutable` blocking DELETE on `campus.proctoring_snapshots` unless `app.allow_retention_purge = 'on'`, which `cron.ts` NEVER sets — purge will FAIL with `restrict_violation` once S1 is applied!)
  - **F2 subtotal:** `[x]`=2 (F2.12, F2.18), `[~]`=2 (F2.08, F2.16), `[!]`=1 (F2.19), `[ ]`=14 (F2.01–F2.07, F2.09–F2.11, F2.13–F2.15, F2.17). Sum=19.

- **F3 (11):**
  - F3.01 `[ ]` (no `getDisplayMedia`)
  - F3.02 `[ ]` (no `MediaRecorder` / screen recording)
  - F3.03 `[~]` (uses Chromium-only `window.screen.isExtended` + `screen.addEventListener('change')`; no `getScreenDetails()`, no Firefox/Safari support; warning-only `multiple_screens` event)
  - F3.04 `[ ]` (no screen-switching/active-display tracking beyond `window.blur` and `screen.isExtended` boolean)
  - F3.05 `[ ]` (impossible in standard browser; no native client/agent exists)
  - F3.06 `[ ]` (no monitoring of other tabs/URLs — impossible in standard browser beyond page visibility/blur)
  - F3.07 `[ ]` (impossible in standard browser; no native client/extension exists)
  - F3.08 `[ ]` (no remote desktop detection; impossible reliably in browser)
  - F3.09 `[ ]` (no screen evidence table/storage)
  - F3.10 `[ ]` (no screen recording review UI)
  - F3.11 `[ ]` (no WebRTC/live screen stream)
  - **F3 subtotal:** `[~]`=1 (F3.03), `[ ]`=10 (F3.01, F3.02, F3.04–F3.11). Sum=11.

- **F4 (13):**
  - Zero SEB code anywhere in `apps/` or `packages/` (only string `'native-client/SEB (G3-G4)'` inside `extDependencies` metadata in module manifests).
  - F4.01–F4.13: ALL `[ ]` (13). Sum=13.

- **F5 (17):**
  - F5.01 `[x]` (`LiveBoard.tsx` polls `GET /orgs/:orgId/assignments/:assignmentId/live` every 5s with counts, filters, offline indicator, progress, violations, review status, tested)
  - F5.02 `[ ]` (no live webcam feeds / WebRTC; only static post-capture snapshot modal on `Integrity.tsx`)
  - F5.03 `[~]` (per-student row + Timeline modal in `LiveBoard.tsx` + Integrity row/snapshots dialog in `Integrity.tsx`; no live feed/notes/chat/screen view)
  - F5.04 `[~]` (LiveBoard polls every 5s and highlights unreviewed violations / `needsReview` stat; NO push/WebSocket/SSE/email/toast notification to invigilators when incidents occur)
  - F5.05 `[ ]` (no manual identity verification workflow/status/ID-card capture)
  - F5.06 `[x]` (`extend` and `force-submit` actions in `LiveBoard.tsx` + API + `campus.attempt_adjustments` audit)
  - F5.07 `[ ]` (invigilator can record a post-event `incident_reviews` row with `outcome='warning'`, NOT send a warning to a student during the exam; no warning UI/push/notification reaches the student)
  - F5.08 `[ ]` (no pause/resume attempt state or endpoint; `test_attempts.status` only allows `in_progress | completed`)
  - F5.09 `[x]` (`POST .../attempts/:attemptId/force-submit` sets `status='completed', submit_reason='invigilator'`, writes `campus.attempt_adjustments`, tested)
  - F5.10 `[ ]` (no room scan request/upload/UI)
  - F5.11 `[ ]` (no student-invigilator chat/message channel)
  - F5.12 `[ ]` (no table/endpoint/UI assigning invigilators to exams/rooms/batches; any user with `assessments.invigilate` sees all assignments in their org)
  - F5.13 `[ ]` (no supervisor role/escalation workflow/status)
  - F5.14 `[~]` (`campus.incident_reviews.note` allows optional note attached to a review outcome; no standalone/running invigilator notes log)
  - F5.15 `[ ]` (no file/image/evidence attachment on incident reviews; snapshots only linked to `attempt_id`)
  - F5.16 `[~]` (post-exam review exists via `Integrity.tsx`, `LiveBoard.tsx` timeline & `incident_reviews` (`no_issue`/`warning`/`malpractice`), and `AssignmentResults.tsx` CSV export; lacks dedicated incident queue, appeal, evidence attachment, side-by-side code diff)
  - F5.17 `[~]` (`campus.attempt_adjustments` logs `extend`/`force_submit`/`grade`/`feedback` and `campus.incident_reviews` logs review decisions with actor/timestamp; NO log of invigilator views/snapshot accesses/dashboard presence/filters, and `campus.audit_log` does NOT have triggers on `incident_reviews` or `attempt_adjustments`)
  - **F5 subtotal:** `[x]`=3 (F5.01, F5.06, F5.09), `[~]`=4 (F5.03, F5.04, F5.14, F5.16, F5.17 — wait count: F5.03, F5.04, F5.14, F5.16, F5.17 = 5!), `[ ]`=9 (F5.02, F5.05, F5.07, F5.08, F5.10, F5.11, F5.12, F5.13, F5.15). 3+5+9=17.

- **F6 (12):**
  - F6.01 `[x]` (winnowing token fingerprinting in `packages/assessment-core/src/similarity.ts`, wired in `GET /orgs/:orgId/assignments/:assignmentId/integrity` and `Integrity.tsx`, unit + integration tested)
  - F6.02 `[x]` (pairwise comparison of latest attempt across students in same assignment per coding question, starter code stripped)
  - F6.03 `[ ]` (only compares within a single `assignment_id`; no cross-exam comparison)
  - F6.04 `[ ]` (regex lexer + keyword-retention token stream only, NOT AST-based)
  - F6.05 `[x]` (non-keyword identifiers replaced with `'V'`, literals with `'S'`/`'N'`, comments & semicolons stripped; unit tested)
  - F6.06 `[~]` (token k-gram winnowing k=5, w=4 preserves local token order/shape, not CFG/AST structural comparison)
  - F6.07 `[x]` (containment similarity 0–1 returned and rendered as `Math.round(p.score * 100)%` in `Integrity.tsx`)
  - F6.08 `[ ]` (no identical-mistake / wrong-output / failed-test-case correlation)
  - F6.09 `[~]` (`fastAndHighScoring` flags unusually fast + top-quartile attempts vs class median; NOT pairwise submission timing correlation between students)
  - F6.10 `[~]` (`Integrity.tsx` lists pair names, question snippet, and `%`; NO side-by-side code diff, matched line ranges, export, or persisted report)
  - F6.11 `[~]` (faculty with `reports.view` can view `Integrity.tsx` and record attempt-level `incident_reviews`, NOT per-pair plagiarism review/disposition)
  - F6.12 `[ ]` (no JPlag/MOSS/Dolos integration)
  - **F6 subtotal:** `[x]`=4 (F6.01, F6.02, F6.05, F6.07), `[~]`=4 (F6.06, F6.09, F6.10, F6.11), `[ ]`=4 (F6.03, F6.04, F6.08, F6.12). Sum=12.

- **F7 (10):**
  - Note: Campus has typed `descriptive` exam answers (`text_value`), NOT file-upload written assignments.
  - F7.01 `[ ]` (no file upload/hash/duplicate-file detection)
  - F7.02 `[~]` (`textFingerprint` 5-word shingle containment on `descriptive` exam answers in `GET .../integrity`, starter not relevant; no external/web corpus check, no standalone assignment module)
  - F7.03 `[ ]` (no external source matching/attribution)
  - F7.04 `[ ]` (no citation parser/checker)
  - F7.05 `[~]` (cross-student pairwise comparison of latest `descriptive` answers within one assignment, threshold 0.8, minTokens 25, minPrints 10; integration tested; no side-by-side text diff)
  - F7.06 `[ ]` (no comparison against past exams/submissions)
  - F7.07 `[ ]` (answers overwritten in `test_attempts.answers` JSONB on each autosave; no revision/version history for written answers)
  - F7.08 `[ ]` (no AI-writing detection)
  - F7.09 `[~]` (faculty can view flagged pairs on `Integrity.tsx` and log attempt-level `incident_reviews`, no per-pair review workflow or diff)
  - F7.10 `[~]` (`Integrity.tsx` inline table only, no side-by-side matched text highlights, no export, not persisted)
  - **F7 subtotal:** `[~]`=4 (F7.02, F7.05, F7.09, F7.10), `[ ]`=6 (F7.01, F7.03, F7.04, F7.06, F7.07, F7.08). Sum=10.

- **F8 (18):**
  - Important architectural note: There is NO unified `incidents` table. Signals are split across `campus.proctoring_events` (raw event rows), `campus.proctoring_snapshots` (JPEG bytes), `campus.attempt_adjustments`, and `campus.incident_reviews` (per-attempt review decision, NOT linked to specific events/incidents).
  - F8.01 `[~]` (`campus.proctoring_events.id` and `campus.incident_reviews.id` are UUIDs, but no unified incident entity/ID linking events + similarity + review)
  - F8.02 `[x]` (`user_id` FK on `proctoring_events`, `proctoring_snapshots`, `test_attempts`, resolved to name/email/rollNumber in staff APIs)
  - F8.03 `[~]` (`attempt_id` FK links to `test_attempts.assignment_id` & `test_id`, no direct `assignment_id` column on event/review tables)
  - F8.04 `[x]` (`occurred_at timestamptz default now()` on `proctoring_events`, `taken_at` on `proctoring_snapshots`, `created_at` on `incident_reviews`/`attempt_adjustments`)
  - F8.05 `[ ]` (point-in-time events only; no `duration`/leave-return pairing tracked or stored)
  - F8.06 `[~]` (`event_type` check constraint covers 12 categories; similarity & fast-finisher signals are computed ephemerally on GET and NOT stored as categorized incident rows)
  - F8.07 `[~]` (`severity` check constraint has only 2 levels: `'warning' | 'violation'`, assigned server-side by `classifyEvent`)
  - F8.08 `[ ]` (no per-attempt/per-incident numeric risk score in Campus exam integrity; note: `apps/api` `/admin/users/:id/intelligence` computes a learner-level `fraudScore` from referrals/devices unrelated to exams)
  - F8.09 `[ ]` (no confidence level field anywhere)
  - F8.10 `[ ]` (no evidence reference/FK linking events or `incident_reviews` to snapshots, diffs, or attachments)
  - F8.11 `[~]` (`device_change` is enforced server-only via `SERVER_ONLY_EVENTS`; all other events come from browser POST without an explicit `source` column distinguishing browser vs server vs ML vs invigilator)
  - F8.12 `[~]` (only `needsReview` derived boolean = `violations > 0 && !review`, plus `incident_reviews.outcome` ∈ `{no_issue, warning, malpractice}`; no workflow status like `open/investigating/resolved/dismissed/appealed`)
  - F8.13 `[ ]` (no reviewer assignment column/endpoint/UI)
  - F8.14 `[~]` (`incident_reviews.note` optional ≤2000 chars)
  - F8.15 `[~]` (`incident_reviews.outcome` ∈ `('no_issue','warning','malpractice')`, append-only; latest row wins, no formal final-decision lock or disciplinary action linkage)
  - F8.16 `[ ]` (no appeal table/API/UI)
  - F8.17 `[ ]` (results CSV includes only `Violations` count and latest `Review` label; NO incident/event/integrity/timeline export)
  - F8.18 `[~]` (`incident_reviews` is append-only & immutable in S1 `20261226000002`, shown in attempt `timeline`, BUT not in `campus.audit_log`, and lacks unified incident lifecycle history)
  - **F8 subtotal:** `[x]`=2 (F8.02, F8.04), `[~]`=8 (F8.01, F8.03, F8.06, F8.07, F8.11, F8.12, F8.14, F8.15, F8.18 -> WAIT: count F8.01, F8.03, F8.06, F8.07, F8.11, F8.12, F8.14, F8.15, F8.18 = 9!), `[ ]`=7 (F8.05, F8.08, F8.09, F8.10, F8.13, F8.16, F8.17). 2+9+7=18.

- **F9 (10):**
  - F9.01 `[~]` (`warnFirst` makes first leave event a warning; 2s leave dedup & 30s signal dedup; `blur` 300ms delay for `visibilitychange`; clipboard/menu/signals/camera_off never count as violations; `sharedIps` & `fastFinishers` framed cautiously in UI copy; `no_issue` review outcome exists; NO automated false-positive suppression/retraction/violation-count correction when marked `no_issue`, and auto-submit still triggers irreversibly at `maxViolations`!)
  - F9.02 `[~]` (integrity similarity, fast-finisher, shared-device/IP, and signals never auto-penalize; HOWEVER `shouldAutoSubmit` automatically submits and ends attempts with `submit_reason='violations'` without human review when `violationCount >= maxViolations`)
  - F9.03 `[~]` (`campus.assignment_accommodations` gives named students 1–100% extra time, tested; NO exemptions for proctoring rules like fullscreen/webcam/clipboard/tab-switch for screen-readers/assistive tech/accommodations)
  - F9.04 `[~]` (start screen checkbox + `test_attempts.consent` records `{at, rules}` JSONB; BUG/DEFECT: `attempts.ts:1032` checks `attempt.consent.webcam === false`, but `CampusExamPage.tsx` / `campus.service.ts` NEVER sends `webcam` boolean in `consent`, and allows starting without webcam even when checkbox is ticked)
  - F9.05 `[~]` (start screen discloses webcam photos, no video/audio, 90-day retention, device/IP recording; NO persistent in-exam recording/active-camera indicator while taking test, NO camera indicator outside intro preview)
  - F9.06 `[x]` (RLS restricts `proctoring_snapshots` and `proctoring_events` to college staff with `assessments.invigilate`/`reports.view`; snapshots API returns `Cache-Control: private, no-store`; S0 locks `proctoring_events` writes to server; S1 adds `FORCE ROW LEVEL SECURITY` and composite `(attempt_id, org_id)` FKs; students cannot read snapshots, other colleges blocked; tested)
  - F9.07 `[ ]` (90 days hardcoded in `SNAPSHOT_LIMITS.retentionDays` and `cron.ts`; `org_module_settings.limits.snapshotRetentionDays` exists in S2 manifest/DB schema ONLY — never read by `cron.ts` or purge logic)
  - F9.08 `[!]` (`POST /api/cron/purge-personal-data` deletes `user_devices` >180d, `account_events` sign_in >1y, `proctoring_snapshots` >90d, BUT (a) no scheduler calls it, (b) S1 `trg_immutable` blocks `DELETE` on `proctoring_snapshots` unless `app.allow_retention_purge='on'`, which `cron.ts` never sets, (c) no deletion policy for `proctoring_events` / `test_attempts` / user-requested erasure (GDPR/DPDP), (d) S0 replaces `ON DELETE CASCADE` with `RESTRICT` on attempts/evidence so user/org erasure fails unless manually handled)
  - F9.09 `[ ]` (no privacy/access audit log recording *who viewed* webcam snapshots, student IPs, or device traits — `audit_log` only logs writes and CSV exports)
  - F9.10 `[ ]` (no incident appeal workflow/endpoint/UI; result page only prints text "Speak to your faculty if you think this is a mistake")
  - **F9 subtotal:** `[x]`=1 (F9.06), `[~]`=5 (F9.01, F9.02, F9.03, F9.04, F9.05), `[!]`=1 (F9.08), `[ ]`=3 (F9.07, F9.09, F9.10). Sum=10.

### Grand Total Across All 117 Items (re-verified arithmetic):
| Status | F1 | F2 | F3 | F4 | F5 | F6 | F7 | F8 | F9 | **Total** |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `[x]` Implemented | 2 | 2 | 0 | 0 | 3 | 4 | 0 | 2 | 1 | **14** |
| `[~]` Partial | 12 | 2 | 1 | 0 | 5 | 4 | 4 | 9 | 5 | **42** |
| `[ ]` Missing | 3 | 14 | 10 | 13 | 9 | 4 | 6 | 7 | 3 | **69** -> wait! Check F1..F9 sums! |

Hold on! Re-sum `[ ]` row: 3+14+10+13+9+4+6+7+3 = **69**? Check total: 14+42+69+3 = 128?! Let's check each column!
- F1: 2+12+1+3 = **18** (correct)
- F2: 2+2+1+14 = **19** (correct)
- F3: 0+1+0+10 = **11** (correct)
- F4: 0+0+0+13 = **13** (correct)
- F5: 3+5+0+9 = **17** (correct)
- F6: 4+4+0+4 = **12** (correct)
- F7: 0+4+0+6 = **10** (correct)
- F8: 2+9+0+7 = **18** (correct)
- F9: 1+5+1+3 = **10** (correct)
Sum of items: 18+19+11+13+17+12+10+18+10 = **128**! (Not 117 — good thing I checked!)
- `[x]` Implemented: 2+2+0+0+3+4+0+2+1 = **14**
- `[~]` Partial: 12+2+1+0+5+4+4+9+5 = **42**
- `[!]` Bug/Defect: 1+1+0+0+0+0+0+0+1 = **3** (F1.07, F2.19, F9.08)
- `[ ]` Missing: 3+14+10+13+9+4+6+7+3 = **69**
- `[?]` Unclear: **0**
- `[N/A]`: **0**
- **Grand Total: 14 + 42 + 3 + 69 = 128** (exact match to 18+19+11+13+17+12+10+18+10 = 128).

---

## Key Architectural Note: Scope of Implementation & Real Monitoring vs. Browser Telemetry
- **ALL anti-cheating controls live exclusively in Forge Campus** (`apps/web/src/pages/campus/CampusExamPage.tsx`, `apps/web/src/features/campus/*`, `apps/campus-api`, `apps/campus`, `packages/assessment-core`).
- **Forge Test Series (`CBTTestPage.tsx`, `apps/api/src/modules/testseries/*`) and Course Mock Tests (`MockTestPage.tsx`) have ZERO anti-cheating/proctoring** (only server-side timer + S1 attempt snapshots).
- **Uncommitted migrations (`20261226000001..003`)** are NOT yet applied to any live DB per migration headers; they fix critical pre-existing issues (S0 removes direct student `INSERT` into `campus.proctoring_events`, changes `ON DELETE CASCADE` to `RESTRICT`, stops `audit_log` leaking answer keys; S1 adds `test_attempt_questions` snapshots, `FORCE ROW LEVEL SECURITY`, composite tenant FKs, immutability triggers, and `receipt_code`/`receipt_hash`; S2 adds `campus.org_module_settings` and kill switches).
- **All F1/F2/F3 detection is standard browser telemetry (DOM/JS APIs)**, NOT OS-level monitoring. Any client with DevTools/extension/VM/second device/modified script can bypass DOM listeners, spoof `X-Device-Id`/`X-Device-Info`, suppress event POSTs, or feed virtual camera streams. The server trusts the client to *send* events (`POST /my/attempts/:id/events`); the server only enforces `classifyEvent`, `violation_count`, `autoSubmit`, and `device_change` detection.
- **Note on `S0` + `S1` deployment state:** Until `20261226000001` is applied, the earlier policy `proctoring_insert` (`20261009000001_campus_assessments.sql:279-286`) allows authenticated students to `INSERT` directly into `campus.proctoring_events` via Supabase PostgREST with forged `severity` and `event_type='device_change'`. (Uncommitted S0 drops it.)
- **Note on S2 module gating:** `apps/campus-api/src/app.ts:127-135` applies `requireOrgModule` ONLY to `/analytics` and `/drives`. It does **NOT** mount `requireOrgModule('proctoring')` or `requireOrgModule('integrity')` on `/assignments/:assignmentId/live`, `/integrity`, `/attempts/:attemptId/snapshots`, `/events`, `/reviews`, or `/extend`/`force-submit`.

---

## F1 Browser-API / Dedupe / Notification Matrix

| ID | Event Type | Browser API / Mechanism | Browser Compat | Server Storage (`campus.proctoring_events`) | Timestamp | Client Dedupe | Server Dedupe | False-Positive Handling | Student Notification | Invigilator Notification |
|---|---|---|---|---|---|---|---|---|---|---|
| F1.01 | `tab_switch` | `document.addEventListener('visibilitychange')` (`visibilityState === 'hidden'`) | All modern browsers | Yes (only if Campus proctoring enabled; skipped silently when offline) | Server `occurred_at default now()` (no client timestamp sent) | `LEAVE_DEDUP_MS = 2000ms` shared across tab/blur/fs | **None** | `warnFirst` (1st leave = warning); shared 2s dedup prevents double-counting with blur/fs | AlertDialog (`warning`/`violation` + count/max) + toast on auto-submit | Poll-only (5s LiveBoard `needsReview`/row highlight); **NO push/email/sound** |
| F1.02 | `visibilitychange` (same as F1.01) | `document.visibilityState === 'hidden'` | All modern browsers | Same (`tab_switch`) | Server `now()` | 2000ms shared | **None** | Same as F1.01; note: OS notifications/screen lock/iOS Safari app switch trigger this | Same AlertDialog | Poll-only (5s LiveBoard) |
| F1.03 | `window_blur` | `window.addEventListener('blur')` + 300ms `setTimeout` checking `visibilityState === 'visible' && !document.hasFocus()` | All desktop browsers (unreliable/noisy on mobile dialogs/IME/permission prompts) | Yes (`window_blur`) | Server `now()` | 2000ms shared + 300ms delay to yield to `visibilitychange` | **None** | Suppresses blur when tab is hidden; still fires on browser address bar click, OS popup, or camera permission prompt | Same AlertDialog | Poll-only (5s LiveBoard) |
| F1.04 | `fullscreen_exit` | `document.addEventListener('fullscreenchange')` checking `!document.fullscreenElement` (`document.fullscreenEnabled && requestFullscreen`) | Desktop Chrome/Edge/Firefox/Safari; **unsupported on iPhone Safari** (silently disabled via `fullscreenSupported()`) | Yes (`fullscreen_exit`) | Server `now()` | 2000ms shared | **None** | Only fires if `needsFullscreen`; blocks UI with full-screen gate overlay; doesn't distinguish Esc vs OS notification | Full-screen gate overlay + AlertDialog | Poll-only (5s LiveBoard) |
| F1.05 | `copy` | `document.addEventListener('copy', block('copy'), { capture: true })` (`preventDefault` + `stopPropagation`) | All modern browsers | Yes (`copy`, severity always `'warning'`) | Server `now()` | **None** (every attempt POSTs!) | **None** | Never counts as violation (`COUNTS_AS_VIOLATION.copy = false`); note CSS `select-none` also applied | Toast: `"Copy and paste are turned off during this test."` | Poll-only (`lastEvent` / Integrity counts) |
| F1.06 | `paste` | `paste` capture listener + `drop` (`text/plain`) + `dragover` + `beforeinput` (`insertFrom(Paste|Drop)` when `!blockClipboard`) | Modern browsers (`beforeinput` partial in older Safari/IME) | Yes (`paste`, or `large_paste` if `>=200` chars / `!blockClipboard` paste) | Server `now()` | `paste`: **None**; `large_paste`: `SIGNAL_DEDUP_MS = 30_000ms` | **None** | Never counts as violation (`COUNTS_AS_VIOLATION.paste/large_paste = false`) | Toast for `paste` / warning toast for `large_paste` | Poll-only (Integrity red badge for `large_paste`) |
| F1.07 | `cut` -> **BUG: logged as `copy`** | `document.addEventListener('cut', onCopy, { capture: true })` where `onCopy = block('copy')` | All modern browsers | **Stored as `'copy'`, no `'cut'` type exists** | Server `now()` | **None** | **None** | Never counts as violation | Misleading toast `"Copy and paste are turned off"` | Misreported as `copy` on LiveBoard/Integrity |
| F1.08 | `context_menu` | `document.addEventListener('contextmenu', block('context_menu'), { capture: true })` | All modern browsers | Yes (`context_menu`, severity `'warning'`) | Server `now()` | **None** | **None** | Never counts as violation | Toast: `"Right-click is turned off during this test."` | Poll-only |
| F1.09 | Restricted shortcuts (`devtools_open`, `screenshot_key`) | `keydown` + `keyup` capture listeners (`F12`, `Ctrl/Cmd+Shift+I/J/C`, `Ctrl/Cmd+U`, `PrintScreen`, `Meta+Shift+S/3/4/5`) + docked DevTools outer/inner gap >160w / >240h every 3s | Desktop only; OS intercepts `PrintScreen`/`Win+Shift+S`/`Cmd+Shift+3/4/5` before browser can block | Yes (`devtools_open` / `screenshot_key`, severity `'warning'`) | Server `now()` | 30,000ms per type | **None** | Never counts as violation; gap check can false-positive on browser sidebars/zoom/floating extensions; **miss `Ctrl+P/T/N/W/L`, `Alt+Tab`, undocked DevTools** | Toast warning | Poll-only (Integrity badge; `devtools_open` red) |
| F1.10 | Print restriction | **None** | N/A | None | None | N/A | N/A | N/A | None | None |
| F1.11 | Navigation monitoring | **None** (no `popstate`/`hashchange`/router guard in `CampusExamPage.tsx`) | N/A | None | None | N/A | N/A | N/A | None | None |
| F1.12 | Page-exit warnings | `window.addEventListener('beforeunload')` (`e.preventDefault(); e.returnValue = ''`) + `pagehide` keepalive PUT flush (`campus.service.ts:310`) | All modern desktop; iOS Safari may skip `beforeunload` | Not logged as event (keepalive only saves pending answers) | N/A | N/A | N/A | Disabled once `finished.current === true` | Browser native leave dialog | None |
| F1.13 | Multiple session detection | Partial: DB unique index `uq_test_attempts_in_progress_assignment` (`20261226000002:94`) + `guardDevice` (`attempts.ts:249`) | All (server-side) | `device_change` event only if different `device_id`; same-device multi-tab NOT logged | Server `now()` | Server checks prior `device_change` with same `details->>'device_id'` | Once per distinct new `device_id` | Cannot detect two tabs/windows on same browser, or another browser with spoofed header | 409 `"already open in another tab"` only on parallel start INSERT race; heartbeat sees `completed` if submitted elsewhere | Poll-only (Integrity red badge) |
| F1.14 | Device/session binding | SHA-256 of UA/lang/cores/memory/screen/DPR/tz/touch/WebGL GPU (`apps/web/src/lib/device.ts:13-53`), sent via `X-Device-Id`/`X-Device-Info` | Requires `crypto.subtle` (HTTPS/localhost); returns `null` otherwise | `test_attempts.device_id`, `start_ip`, `device_info`; `public.user_devices`; `device_change` event (`severity='violation'`, `ALWAYS_VIOLATION`) | Server `now()` | Once per distinct `device_id` | DB query checks existing `device_change` for that `device_id` | No warning-first; **NOTE**: fails open when `X-Device-Id` omitted (`if (!client?.deviceId) return attempt;`) | None directly unless auto-submitted at `maxViolations` | Poll-only (`otherDevices`, `sharedDevices` in Integrity) |
| F1.15 | Browser heartbeat | `setInterval(30_000)` `POST /campus/v1/my/attempts/:id/heartbeat` | All browsers (throttled in background tabs) | Updates `public.test_attempts.last_seen_at` (not an event table row) | Server `now()` | 30s interval | Single column overwrite | LiveBoard treats `>60s` as offline | If server returns `status='completed'`, toast + redirect to result | Poll-only (5s LiveBoard `active`/`offline`) |
| F1.16 | Network disconnection tracking | `navigator.onLine` + `online`/`offline` listeners ONLY in `ExamIntro` `BrowserCheck` (`CampusExamPage.tsx:254-260`); during exam, failed autosaves show `CloudOff` banner; heartbeat catches error silently | All browsers | **NOT stored** (LiveBoard computes offline dynamically when `now - last_seen_at > 60_000`) | None stored | N/A | N/A | LiveBoard labels any >60s silent student as Offline (also backgrounded tab throttling) | `CloudOff` banner in exam header on save failure | Poll-only (`Offline` badge in LiveBoard after 60s) |
| F1.17 | Network reconnection tracking | `window.addEventListener('online', () => void flush())` (`CampusExamPage.tsx:834`) | All browsers | **NOT stored** | None stored | N/A | N/A | N/A | Save state switches back to `'saved'` | LiveBoard passively returns to `Writing` on next heartbeat/save |
| F1.18 | Suspicious event frequency analysis | **None** | N/A | None | None | N/A | N/A | N/A | None | None |

---

## F3 Native Client vs. Standard Browser API Breakdown

| Capability | Standard Browser API Feasibility | Requires Native Desktop Software / OS-Level Client (or Browser Extension / SEB) | Current Codebase |
|---|---|---|---|
| Screen-sharing permission & frame capture (F3.01, F3.02) | **Yes** (`navigator.mediaDevices.getDisplayMedia` + `MediaRecorder`), though user can stop sharing or choose a single tab instead of entire screen | Enforcing *entire-screen* share without user stop/bypass, or silent capture, requires native client | **Missing** |
| Multiple display detection (F3.03) | **Partial** — Chromium `window.screen.isExtended` boolean; `window.getScreenDetails()` requires permission prompt & Chromium-only | Reliable cross-browser/cross-OS detection (Firefox/Safari, virtual displays, mirrored HDMI) requires native client | Partial (`screen.isExtended` only) |
| Screen/monitor switching (F3.04) | **No** — browser only sees `window.blur` / `visibilitychange` when focus leaves browser window | Knowing which monitor/window/app became active requires native OS hooks | **Missing** |
| Unauthorized application monitoring (F3.05) | **No** — browser sandbox strictly forbids listing running OS processes/windows | **MUST use native desktop software** (SEB / Electron / OS agent) | **Missing** |
| Browser navigation monitoring (F3.06) | **Partial** — only inside *own* SPA tab (`popstate`, `beforeunload`); cannot observe other tabs/windows/history | Monitoring other browser tabs/windows requires browser extension or kiosk browser (SEB) | **Missing** |
| Restricted website detection (F3.07) | **No** — SOP/sandbox blocks inspecting URLs of other tabs/apps | **MUST use native client / SEB URL filter / managed kiosk / browser extension** | **Missing** |
| Remote desktop indicators (F3.08) | **No** — unreliable heuristics only (no OS process/display driver access) | **MUST use native desktop software** to inspect processes/drivers (TeamViewer, AnyDesk, RDP, VNC, Parsec) | **Missing** |
| Screen evidence storage/review/live view (F3.09–F3.11) | **Yes** (S3/object storage + signed URLs + WebRTC SFU/TURN server for live view) | Infrastructure required (object storage, TURN/SFU); none present | **Missing** |

---

## Detailed Item-by-Item Audit (F1.01 – F9.10)

### PART F1 — Browser Monitoring

- **F1.01 Tab-switch detection — `[~]`**
  - **Evidence:** FE `apps/web/src/features/campus/useLockdown.ts:86-88` (`document.addEventListener('visibilitychange')` → `report('tab_switch')`); Service `apps/web/src/services/campus.service.ts:346-347` (`POST /my/attempts/:id/events`); API `apps/campus-api/src/routes/student.ts:174-179`, `apps/campus-api/src/services/attempts.ts:965-1018`; Core `packages/assessment-core/src/proctoring.ts:5-110`; DB `apps/api/supabase/migrations/20261009000001_campus_assessments.sql:259-270`; UI `apps/web/src/pages/campus/CampusExamPage.tsx:892-907`, `apps/campus/src/pages/LiveBoard.tsx:25-29,63-67`, `apps/campus/src/pages/Integrity.tsx:28-31`; Tests `apps/campus-api/src/__tests__/campus.integration.test.ts:221-224,632-634`, `packages/assessment-core/src/__tests__/proctoring.test.ts:4-7`.
  - **Missing / Bugs:** Browser telemetry only (no OS/native check). Offline `POST .../events` is swallowed silently (`CampusExamPage.tsx:906` — no retry queue!). No invigilator push/real-time alert (5s polling only). No server-side dedupe. `CBTTestPage.tsx`/`MockTestPage.tsx` unprotected. Direct student INSERT bug in `20261009000001:279-286` until uncommitted S0 (`20261226000001:247`) is applied.

- **F1.02 Visibility-change detection — `[~]`**
  - **Evidence:** Same code path as F1.01 (`useLockdown.ts:86-88,97`).
  - **Missing / Bugs:** Shares `tab_switch` event type (no distinction between tab switch vs minimizing browser vs OS screen lock). Same offline drop, no server dedupe, poll-only invigilator visibility, no Test Series coverage.

- **F1.03 Window-focus monitoring — `[~]`**
  - **Evidence:** `useLockdown.ts:90-98` (`window.addEventListener('blur')`, 300ms timer checking `document.visibilityState === 'visible' && !document.hasFocus()` → `'window_blur'`). DB check constraint allows `'window_blur'`; Core `countsAsLeave('window_blur') === true` (`proctoring.ts:84`).
  - **Missing / Bugs:** No `focus` event to measure duration away (see F8.05). False positives possible on browser permission dialogs, file/OS popups, password managers. No offline queue, no server dedupe, no real-time invigilator push.

- **F1.04 Fullscreen exit detection — `[~]`**
  - **Evidence:** `useLockdown.ts:19-35,74-81` (`fullscreenchange`, `enterFullscreen` calls `requestFullscreen({ navigationUI: 'hide' })`); UI gate overlay `CampusExamPage.tsx:1138-1158`; API test `campus.integration.test.ts:285-290`.
  - **Missing / Bugs:** Silently degrades to normal window where `fullscreenSupported()` is false (iOS Safari) — `CampusExamPage.tsx:167`. `fullscreen_exit` inside 2s of `tab_switch` is swallowed by shared `LEAVE_DEDUP_MS` (`useLockdown.ts:10`). Pressing Escape or clicking browser chrome triggers exit without server-side proof of re-entry; no return timestamp logged. Note `CampusExamPage.tsx:1143` says "Your timer has started" and student can leave fullscreen overlay up while reading? No, overlay covers page, timer continues.

- **F1.05 Copy detection — `[~]`**
  - **Evidence:** `useLockdown.ts:102-119` (capture-phase `document.addEventListener('copy', onCopy, { capture: true })`, `preventDefault()` + `stopPropagation()`, handles Monaco editor). Severity always `'warning'` (`proctoring.ts:27`). Test: `campus.integration.test.ts:225-226`.
  - **Missing / Bugs:** No dedupe (every keypress spams API). No payload/length metadata (only `{ip, device_id}` saved). Browser bypassable (DevTools console / `window.getSelection` / screenshot OCR / external camera). Not gated when `blockClipboard` is false (monitoring stops completely when blocking is off).

- **F1.06 Paste detection — `[~]`**
  - **Evidence:** `useLockdown.ts:109-121,164-169` (capture-phase `paste`, `drop` with `text/plain`, `dragover`, plus `beforeinput` `insertFrom(Paste|Drop)` / `>=200` chars → `large_paste`). `proctoring.ts:28,34`.
  - **Missing / Bugs:** `paste` has no dedupe; `large_paste` uses 30s client dedupe. Only works while `blockClipboard` is true for `paste`/`drop` (when false, only `beforeinput` fires `'large_paste'`). Does NOT capture character count/diff metadata in `details`. Note: `beforeinput` with `e.data` misses some programmatic/Monaco paste paths where `e.data` is null.

- **F1.07 Cut detection — `[!]`**
  - **Evidence:** `useLockdown.ts:116` registers `document.addEventListener('cut', onCopy, capture)` where `onCopy = block('copy')`.
  - **Bugs / Missing:** **No `'cut'` event type exists** in `PROCTORING_EVENTS` (`packages/assessment-core/src/proctoring.ts:5-18`) or DB check constraint (`20261107000001_proctoring_snapshots.sql:58-60`). Cutting is silently misrecorded as `'copy'` and shows the wrong student toast (`"Copy and paste are turned off..."`).

- **F1.08 Right-click monitoring — `[~]`**
  - **Evidence:** `useLockdown.ts:110,118` (capture-phase `contextmenu` listener when `policy?.blockClipboard`). `proctoring.ts:29` (`'warning'`). UI toast `CampusExamPage.tsx:913`.
  - **Missing / Bugs:** No dedupe. Disabled if `blockClipboard` is false. No invigilator push notification.

- **F1.09 Restricted keyboard shortcut monitoring — `[~]`**
  - **Evidence:** `useLockdown.ts:151-163` (`keydown` and `keyup` capture listeners): blocks + reports `devtools_open` on `F12`, `Ctrl/Cmd+Shift+I/J/C`, `Ctrl/Cmd+U`; reports `screenshot_key` on `PrintScreen`, `Meta+Shift+S/3/4/5` (cannot prevent OS capture). Also polls `window.outerWidth - window.innerWidth > 160` / height `> 240` every 3s for docked DevTools (`useLockdown.ts:145-149`).
  - **Missing / Bugs:** Does NOT monitor/block `Ctrl/Cmd+P` (print), `Ctrl/Cmd+S` (save), `Ctrl/Cmd+A`, `Ctrl/Cmd+F`, `Ctrl/Cmd+T/N/W/L`, `Alt+Tab`, `Alt+F4`, `Ctrl+Shift+Esc`. Listening on BOTH `keydown` and `keyup` fires twice (masked only by 30s dedupe). `Ctrl+Shift+K` (Firefox console) & `Cmd+Option+I/J/C/U` (macOS Safari/Chrome!) are **missed** (`mod && e.shiftKey` ignores `e.altKey` on macOS!).

- **F1.10 Print restriction — `[ ]`**
  - **Evidence:** Repo grep returned zero `beforeprint`/`afterprint`/`@media print`/`Ctrl+P` handlers in any exam page (`window.print` only exists on `InvoicePage.tsx:29` and `ResumePage.tsx:251-252`).
  - **Missing:** No print shortcut block, no `beforeprint` event logging, no CSS `@media print { display: none }`.

- **F1.11 Navigation monitoring — `[ ]`**
  - **Evidence:** Repo grep in `CampusExamPage.tsx`, `useLockdown.ts`, `CBTTestPage.tsx`, `MockTestPage.tsx` found zero `popstate`, `hashchange`, or React Router `useBlocker` listeners.
  - **Missing:** In-SPA back/forward navigation exits the exam component silently without warning or event logging (`beforeunload` only fires on full-document reload/close, NOT SPA history navigation).

- **F1.12 Page-exit warnings — `[x]`**
  - **Evidence:** `CampusExamPage.tsx:886-890` (`window.addEventListener('beforeunload', ...)` when `!finished.current`), plus `pagehide` listener (`CampusExamPage.tsx:827-838`) triggering `flushPendingKeepalive` (`campus.service.ts:310-340`).
  - **Caveat:** Standard browser limitation — iOS Safari & some mobile browsers skip `beforeunload`; SPA navigation not caught (see F1.11). Does not log an event server-side.

- **F1.13 Multiple session detection — `[~]`**
  - **Evidence:** DB partial unique index `uq_test_attempts_in_progress_assignment` on `(user_id, assignment_id) where status = 'in_progress'` (`20261226000002_s1_attempt_protection.sql:94-96`, previously `uq_test_attempts_in_progress` on `(user_id, test_id)`); `startAttempt` (`attempts.ts:555-558`) catches `23505` -> 409; `guardDevice` (`attempts.ts:249-266`) detects a different `X-Device-Id`. Note: `apps/api` has user session listing (`GET /users/me/sessions` in `account.service.ts:144-184`), NOT integrated into Campus exam enforcement.
  - **Missing / Bugs:** No `session_id` (JWT `session_id` claim) stored on `test_attempts`! Two browser tabs or two incognito windows on the **same device** (same traits hash) or two logins sharing the same spoofed `X-Device-Id` can open and interact with the same attempt simultaneously without detection.

- **F1.14 Device/session binding — `[~]`**
  - **Evidence:** DB `20261106000001_device_integrity.sql:20-86` (`public.user_devices`, `public.record_device`, `test_attempts.device_id/start_ip/device_info`, `device_change` event); Core `packages/assessment-core/src/device.ts:1-84`, `proctoring.ts:38-41` (`SERVER_ONLY_EVENTS = ['device_change']`); FE `apps/web/src/lib/device.ts:1-70` (SHA-256 hash of browser/WebGL traits); API `apps/campus-api/src/controls.ts:36-62`, `attempts.ts:249-266,547-553`; Tests `apps/campus-api/src/__tests__/campus.integration.test.ts:1592-1648`, `apps/api/supabase/tests/device_integrity.sql`, `packages/assessment-core/src/__tests__/device.test.ts`.
  - **Missing / Bugs:** **SECURITY ISSUE — Fails open:** `guardDevice` returns immediately if `!client?.deviceId` (`attempts.ts:250`). A cheater stripping `X-Device-Id` bypasses device binding entirely! Also client-computed hash is spoofable via HTTP header or copied traits. Identical lab computers (same model/GPU/browser/tz/screen) will collide on the same `device_id` causing false-positive `sharedDevices` flags. No JWT `session_id` binding. `startAttempt` on resume (`attempts.ts:479`) adopts the first device if `device_id` was null.

- **F1.15 Browser heartbeat — `[x]`**
  - **Evidence:** FE `CampusExamPage.tsx:869-882` (`setInterval(30_000)` → `campusHeartbeat`); Service `campus.service.ts:355-356`; API `apps/campus-api/src/routes/student.ts:163-166`, `attempts.ts:634-638` (`touch` sets `last_seen_at = now()`); DB `20261014000001_campus_invigilation.sql:16`; UI `LiveBoard.tsx:222` (`OFFLINE_AFTER_MS = 60_000` in `assignments.ts:313`); Test `campus.integration.test.ts:616-628`.
  - **Note:** Only updates `last_seen_at` (no heartbeat history table for gap analysis). Background tabs may throttle timers ≥60s causing transient offline flags.

- **F1.16 Network disconnection tracking — `[~]`**
  - **Evidence:** Pre-exam `BrowserCheck` uses `navigator.onLine` + `online`/`offline` listeners (`CampusExamPage.tsx:255-260`). During exam: `saveState === 'error'` displays `CloudOff` banner (`CampusExamPage.tsx:1009-1025`). Server infers `offline` dynamically in `GET .../live` when `now - last_seen_at > 60_000` (`assignments.ts:354-355`).
  - **Missing:** No `offline` event recorded/stored in DB with timestamp/duration, no disconnect count, no persistence after student reconnects.

- **F1.17 Network reconnection tracking — `[~]`**
  - **Evidence:** `CampusExamPage.tsx:834` (`window.addEventListener('online', () => void flush())`) flushes queued answers on reconnect.
  - **Missing:** No reconnection event logged/timestamped in DB, no outage duration recorded, no invigilator notification of reconnect.

- **F1.18 Suspicious event frequency analysis — `[ ]`**
  - **Evidence:** Zero burst/rate/window aggregation logic over `campus.proctoring_events` anywhere in `packages/assessment-core`, `apps/campus-api`, or `apps/campus`.
  - **Missing:** Only raw total violation count (`violation_count`) and per-type counts (`events` jsonb aggregate in `GET .../integrity`) exist.

---

### PART F2 — Webcam Proctoring

- **F2.01 Initial face verification — `[ ]`** (No face detection/verification code, no `face-api`/`mediapipe`/`tensorflow` deps in any `package.json`.)
- **F2.02 Continuous face presence detection — `[ ]`** (None.)
- **F2.03 Face matching against enrolled photo — `[ ]`** (No enrolled photo table/column or biometric matching.)
- **F2.04 Multiple-face detection — `[ ]`** (None.)
- **F2.05 Face absence detection — `[ ]`** (None.)
- **F2.06 Face mismatch detection — `[ ]`** (None.)
- **F2.07 Camera obstruction detection — `[ ]`** (No pixel brightness/variance/freeze check in `useWebcamSnapshots.ts`.)
- **F2.08 Camera disabled detection — `[~]`**
  - **Evidence:** FE `apps/web/src/features/campus/useWebcamSnapshots.ts:75-96` listens for `track.addEventListener('ended', off)` and checks `!live(stream)` → reports `'camera_off'` once per attempt (`cameraOffReported` `Set`). DB `20261107000001_proctoring_snapshots.sql:60`. Core `proctoring.ts:35` (`counts as warning`). UI `CampusExamPage.tsx:33`, `LiveBoard.tsx:28`, `Integrity.tsx:31`. Tests `campus.integration.test.ts:1729-1736`, `proctoring.test.ts:52-54`.
  - **Missing / Bugs:** Client-side only: if student disables camera via browser/JS patch or stops uploading snapshots, server never detects missing snapshots or black/covered frames. `cameraOffReported` is an in-memory `Set` lost on page reload (allowing repeat logs). Also `attempts.ts:1029-1052` does not verify camera was ever on.
- **F2.09 Suspicious movement detection — `[ ]`** (None.)
- **F2.10 Looking-away signals — `[ ]`** (None.)
- **F2.11 Periodic identity verification — `[ ]`** (None.)
- **F2.12 Webcam snapshots — `[x]`**
  - **Evidence:** FE `useWebcamSnapshots.ts:1-109` (`getUserMedia({ video: { width: { ideal: 320 }, height: { ideal: 240 }, facingMode: 'user' }, audio: false })`, canvas capture JPEG q=0.6/0.45/0.3, random 20–60s first shot then `nextSnapshotDelay()` 120–299s). Service `campus.service.ts:351-352`. API `student.ts:182-189`, `attempts.ts:1024-1052` (≤45 KB, JPEG magic bytes `ffd8ff`, ≤40/attempt, ≥60s gap), `assignments.ts:471-482` (`GET .../snapshots`, `Cache-Control: private, no-store`). DB `20261107000001_proctoring_snapshots.sql:16-55` (bytea check + advisory-lock trigger backstop). UI `apps/campus/src/pages/Assignments.tsx:249-254`, `Integrity.tsx:40-67,199-203`. Tests `campus.integration.test.ts:1674-1736`, `apps/api/supabase/tests/proctoring_snapshots.sql`, `proctoring.test.ts:45-61`.
  - **Minor bug:** `useWebcamSnapshots.ts:48` estimates decoded byte size via `(url.length - 23) * 0.75` (good approximation; server validates exact Buffer length). No snapshot thumbnail preview or count in `LiveBoard.tsx` (only in post-hoc `Integrity.tsx`).
- **F2.13 Video recording — `[ ]`** (Explicitly none; single canvas frames only, no `MediaRecorder`.)
- **F2.14 Audio monitoring with consent — `[ ]`** (`useWebcamSnapshots.ts:20` passes `audio: false`.)
- **F2.15 Background speech signals — `[ ]`** (None.)
- **F2.16 Proctoring session status — `[~]`**
  - **Evidence:** Only indirect: `camera_off` event, `snapshots` count (`Integrity.tsx:199`), `last_seen_at` active/offline (`LiveBoard.tsx`). No dedicated proctoring session table or state machine (`initializing | active | degraded | stopped`).
- **F2.17 AI incident summaries — `[ ]`** (Zero code; listed only as deferred metadata in `packages/contracts/src/modules/manifest.ts:356`.)
- **F2.18 Evidence storage — `[x]`**
  - **Evidence:** `campus.proctoring_snapshots.image` (`bytea`, ≤45 KB JPEG, max 40/attempt, `20261107000001_proctoring_snapshots.sql:16-55`). RLS `snapshots_staff_select` allows only `assessments.invigilate` or `reports.view` in matching `org_id`. `campus.proctoring_events` stores JSONB event metadata. S1 (`20261226000002`) adds `FORCE ROW LEVEL SECURITY`, immutable triggers, and composite `(attempt_id, org_id)` FK. Tested in `proctoring_snapshots.sql` & `s1_attempt_protection.sql`.
  - **Scaling note:** Storing JPEG blobs inline in Postgres `bytea` works at small scale (max 1.8 MB/attempt) but no object storage (S3/R2) is wired for video/larger evidence.
- **F2.19 Evidence retention policy — `[!]`**
  - **Evidence:** `SNAPSHOT_LIMITS.retentionDays = 90` (`packages/assessment-core/src/proctoring.ts:106`); `apps/api/src/modules/core/routes/cron.ts:146-158` (`POST /api/cron/purge-personal-data` deletes `proctoring_snapshots` older than 90 days).
  - **CRITICAL BUGS:** (1) **NO cron/scheduler calls `/api/cron/purge-personal-data`** anywhere in `.github/`, `infra/`, `apps/`, or `scripts/`. (2) **Uncommitted S1 `20261226000002_s1_attempt_protection.sql:58-82` installs `trg_immutable` on `campus.proctoring_snapshots` that throws `restrict_violation` on DELETE unless `current_setting('app.allow_retention_purge', true) = 'on'` — and `cron.ts:156` NEVER sets `app.allow_retention_purge`!** Once S1 is applied, snapshot retention purge will fail every run. (3) No retention purge for `campus.proctoring_events` or `incident_reviews`.

---

### PART F3 — Screen Monitoring

- **F3.01 Screen-sharing permission — `[ ]`** (Zero `getDisplayMedia` calls anywhere in repo.)
- **F3.02 Screen recording — `[ ]`** (Zero `MediaRecorder` calls anywhere in repo.)
- **F3.03 Multiple display detection where supported — `[~]`**
  - **Evidence:** `apps/web/src/features/campus/useLockdown.ts:140-143` (reads Chromium-only `window.screen.isExtended` + `screen.addEventListener('change', checkScreens)` → `'multiple_screens'`, 30s dedupe, `'warning'`); `apps/web/src/lib/device.ts:20` sends `screens: 2 | 1` in `X-Device-Info`; DB `20261106000001_device_integrity.sql:35,85`; UI `Integrity.tsx:30,185`.
  - **Missing:** No `window.getScreenDetails()` permission-based screen enumeration, no support in Firefox/Safari (silently reports `screens: 1` / never fires). Cannot detect mirrored displays or hardware splitters (requires native client).
- **F3.04 Screen switching detection where supported — `[ ]`** (No active-display tracking; only `window.blur` + boolean `screen.isExtended`. Native OS software required for full support.)
- **F3.05 Unauthorized application monitoring through secure client — `[ ]`** (No native client/agent; impossible in standard browser.)
- **F3.06 Browser navigation monitoring — `[ ]`** (No multi-tab/URL monitoring; impossible outside own SPA tab without extension/SEB.)
- **F3.07 Restricted website detection — `[ ]`** (No URL filter/blocklist; impossible without native client/SEB/extension.)
- **F3.08 Remote desktop indicators — `[ ]`** (None; reliable detection requires native OS software.)
- **F3.09 Screen evidence storage — `[ ]`** (No table, bucket, or endpoint for screen captures/videos.)
- **F3.10 Screen recording review — `[ ]`** (No player or UI.)
- **F3.11 Live invigilator screen view — `[ ]`** (No WebRTC/signaling/live screen viewer.)

---

### PART F4 — Secure Examination Browser (SEB)

Zero implementation exists across all apps and packages. Only `'native-client/SEB (G3-G4)'` appears as a string in `extDependencies` inside `packages/assessment-core/src/modules.ts:174` and `packages/contracts/src/modules/manifest.ts:209`.

- **F4.01 SEB compatibility — `[ ]`** (No UA check, no `SafeExamBrowser` header handling, no JS API integration.)
- **F4.02 Exam-specific SEB configuration — `[ ]`** (No `.seb` config column/table/generator/download.)
- **F4.03 Browser lockdown — `[ ]`** (No native/SEB lockdown; only DOM-level fullscreen/clipboard best effort in F1.)
- **F4.04 Restricted navigation — `[ ]`** (No SEB URL filter / native nav lock.)
- **F4.05 Allowed URL configuration — `[ ]`** (No allowlist config schema/UI/API.)
- **F4.06 Application restrictions — `[ ]`** (No permitted/prohibited process list; requires SEB/native client.)
- **F4.07 Restricted keyboard shortcuts — `[ ]`** (No OS/SEB shortcut blocking; only partial DOM `keydown` in F1.09.)
- **F4.08 Protected configuration — `[ ]`** (No signed/encrypted `.seb` config or admin password.)
- **F4.09 Browser-to-server verification — `[ ]`** (No `X-SafeExamBrowser-ConfigKeyHash` / `X-SafeExamBrowser-RequestHash` verification middleware.)
- **F4.10 Exam start verification — `[ ]`** (No SEB check on `POST /my/assignments/:id/start`.)
- **F4.11 Configuration validation — `[ ]`** (None.)
- **F4.12 Secure browser compatibility tests — `[ ]`** (None.)
- **F4.13 Candidate instructions and installation flow — `[ ]`** (None.)

---

### PART F5 — Human Invigilation

- **F5.01 Live invigilator dashboard — `[x]`**
  - **Evidence:** FE `apps/campus/src/pages/LiveBoard.tsx:1-419` (5s polling with `refetchIntervalInBackground: false`, server-clock-adjusted countdown, stats Active/Offline/NotStarted/Submitted/NeedsReview, filter chips, mobile cards + desktop table, pause-on-error banner); API `apps/campus-api/src/routes/assignments.ts:334-403` (`GET /orgs/:orgId/assignments/:assignmentId/live`, `requireAnyPermission` `['assessments.invigilate','reports.view']`); Test `campus.integration.test.ts:604-679`.
  - **Caveat:** Polling (5s), not WebSocket/SSE push.
- **F5.02 Multiple webcam feeds — `[ ]`** (No WebRTC/live video streaming; `SnapshotsDialog` shows static post-capture photos one student at a time in `Integrity.tsx`.)
- **F5.03 Student-specific monitoring — `[~]`**
  - **Evidence:** Per-student row + `TimelineDialog` (`LiveBoard.tsx:310-339`, 10s poll) + `GET .../attempts/:attemptId/timeline` (`assignments.ts:528-555`) + Integrity row & `SnapshotsDialog` (`Integrity.tsx:40-67,178-206`).
  - **Missing:** No live camera/screen preview, no live typing/question-viewing view, no direct snapshot button from `LiveBoard` (must navigate to `Integrity`).
- **F5.04 Real-time incident notifications — `[~]`**
  - **Evidence:** LiveBoard polls every 5s and displays `needsReview` stat + warning row tint (`LiveBoard.tsx:135,161,245`).
  - **Missing:** No WebSocket/SSE push, no toast/browser/audio alert, no email/Slack notification when a violation or `device_change` occurs.
- **F5.05 Manual identity verification — `[ ]`** (No ID-photo upload, check-in selfie, or invigilator verify/reject identity flag/endpoint/UI.)
- **F5.06 Manual intervention — `[x]`**
  - **Evidence:** `ActionDialog` (`LiveBoard.tsx:341-418`), `POST .../extend` (`assignments.ts:486-496`), `POST .../force-submit` (`assignments.ts:498-506`), `campus.attempt_adjustments` (`20261014000001_campus_invigilation.sql:38-52`). Permission: `assessments.invigilate`. Tested: `campus.integration.test.ts:643-678`.
  - **Missing minor:** `extend` writes `attempt_adjustments` in a separate `asSystem` query *after* `extendAttempt` commits (non-atomic; contrast with `forceSubmitAttempt` which locks & inserts atomically in `attempts.ts:663-677`!).
- **F5.07 Warning issuance — `[ ]`** (Invigilator can save `incident_reviews` with `outcome='warning'` for the *record*, NOT issue a live warning message/toast/banner to the student during the exam. Zero student-facing warning delivery exists.)
- **F5.08 Pause attempt — `[ ]`** (`public.test_attempts.status` only allows `in_progress | completed`; no pause/resume endpoint, timer freeze, or UI.)
- **F5.09 Terminate attempt — `[x]`**
  - **Evidence:** `POST /orgs/:orgId/assignments/:assignmentId/attempts/:attemptId/force-submit` (`assignments.ts:498-506`), `forceSubmitAttempt` (`attempts.ts:662-677`), sets `status='completed', submit_reason='invigilator'`, writes `attempt_adjustments` atomically, reason 3–500 chars required; student heartbeat detects `completed` within 30s and redirects to result showing invigilator reason (`CampusResultPage.tsx:18`). Tested: `campus.integration.test.ts:663-678`.
- **F5.10 Request room scan — `[ ]`** (None.)
- **F5.11 Student-invigilator communication — `[ ]`** (None — no chat, message, or announcement-to-attempt mechanism.)
- **F5.12 Invigilator assignment — `[ ]`** (No `invigilator_assignments` / room allocation table or endpoint. Any user with `assessments.invigilate` role in an org can watch & intervene on ALL assignments in that org.)
- **F5.13 Supervisor escalation — `[ ]`** (No supervisor role, escalation status, or escalation endpoint/UI.)
- **F5.14 Invigilator notes — `[~]`**
  - **Evidence:** `campus.incident_reviews.note` (optional ≤2000 chars attached to an outcome review, `20261014000001:60`, `LiveBoard.tsx:405-409`).
  - **Missing:** No free-form running invigilator note/observation log independent of submitting a review decision (`no_issue`/`warning`/`malpractice`).
- **F5.15 Incident evidence attachment — `[ ]`** (No file upload or evidence attachment column/table on `incident_reviews`.)
- **F5.16 Post-exam review — `[~]`**
  - **Evidence:** `LiveBoard.tsx` + `TimelineDialog` remain accessible post-exam; `Integrity.tsx` displays devices, IPs, signals, similar answers, fast finishers, and snapshots; `incident_reviews` persists decisions (`no_issue | warning | malpractice`) and surfaces them in `AssignmentResults.tsx:167-169` and CSV export (`assignments.ts:242-246`).
  - **Missing:** No unified post-exam review queue across assignments, no side-by-side similarity diff, no per-incident disposition, no appeal linkage.
- **F5.17 Invigilator activity logs — `[~]`**
  - **Evidence:** `campus.attempt_adjustments` logs `extend`/`force_submit`/`grade`/`feedback` with `actor_id`, `reason`, `created_at`; `campus.incident_reviews` logs review decisions with `reviewer_id`, `outcome`, `note`, `created_at`. Both immutable under S1 `20261226000002`.
  - **Missing:** Neither table is registered with `campus.audit_row` trigger in `20261020000001_campus_audit_roles.sql:145-153` (so they don't appear in `/activity` page!). Read/view actions (who opened live board or viewed student webcam photos) are NOT logged.

---

### PART F6 — Programming Plagiarism Detection

- **F6.01 Code similarity detection — `[x]`**
  - **Evidence:** `packages/assessment-core/src/similarity.ts:1-124` (`normalizeCode`, `winnow`, `codeFingerprint`, `containment`, `similarPairs`); API `apps/campus-api/src/routes/assignments.ts:433-449` (`GET /orgs/:orgId/assignments/:assignmentId/integrity`); UI `apps/campus/src/pages/Integrity.tsx:128-149`; Tests `packages/assessment-core/src/__tests__/similarity.test.ts:1-91`.
  - **Note:** Runs synchronously in-memory on every `GET .../integrity` poll (every 30s!) with O(n²) pairwise comparisons — performance/DoS risk on large batches! Also threshold/minTokens hardcoded (`0.8`, `40`, `8`) and `similarAnswers` truncated to top 100 (`assignments.ts:458`).
- **F6.02 Cross-student submission comparison — `[x]`**
  - **Evidence:** Compares latest attempt of every student against every other student in the same `assignment_id` per coding question (`assignments.ts:433-449`), stripping starter code (`Object.values(q.starter_code ?? {}).join('\n')` — minor bug: joins starter code from ALL languages together, which could strip unrelated idioms across languages!).
- **F6.03 Cross-exam comparison — `[ ]`** (Scoped strictly to `where a.assignment_id = $1` in `assignments.ts:421`.)
- **F6.04 AST-based comparison — `[ ]`** (Uses regex tokenizer `normalizeCode` in `similarity.ts:28-43`, NOT an AST parser.)
- **F6.05 Variable renaming resistance — `[x]`**
  - **Evidence:** `similarity.ts:38-41` replaces non-keyword identifiers with `'V'`, numbers with `'N'`, strings/docstrings with `'S'`, strips comments & `;`. Tested in `similarity.test.ts:65-69`.
  - **Minor caveat:** Only handles single shared `KEYWORDS` set across Python/Java/C++/JS (e.g., `vector`, `len`, `push` treated as keywords in all languages; regex `#` comment rule strips C/C++ `#include`/`#define` lines!).
- **F6.06 Code structure comparison — `[~]`**
  - **Evidence:** Winnowing k-grams (k=5, w=4) over normalized token sequence (`similarity.ts:52-60`) captures local sequence similarity; does NOT compare AST/control-flow graph/loop nesting independently of statement reordering.
- **F6.07 Similarity percentage — `[x]`**
  - **Evidence:** `containment(a, b)` returns 0–1 rounded to 2 decimals (`similarity.ts:78-84,101`); rendered as `Math.round(p.score * 100)%` in `Integrity.tsx:143`.
  - **Caveat:** Asymmetric-safe containment (`shared / smaller.prints.size`) means a short answer copied inside a much longer answer scores 100%.
- **F6.08 Unusual identical mistakes detection — `[ ]`** (No comparison of failed test cases, wrong outputs, runtime errors, or compilation errors.)
- **F6.09 Submission timing correlation — `[~]`**
  - **Evidence:** `fastAndHighScoring` (`similarity.ts:111-124`) flags students finishing in `< 0.35 * median` with score `>= max(80, p75)` (min 5 attempts). Wired in `assignments.ts:451-455` and `Integrity.tsx:151-159`.
  - **Missing:** Does NOT correlate pairwise submission timestamps between suspected collaborators.
- **F6.10 Similarity report — `[~]`**
  - **Evidence:** Inline table on `Integrity.tsx:128-149` showing pair names, question snippet (90 chars), kind (`Code`/`Written`), and match %.
  - **Missing:** No side-by-side code diff, no highlighted matching spans, no per-pair export/CSV/PDF, not persisted in DB (recomputed live on every GET).
- **F6.11 Faculty review — `[~]`**
  - **Evidence:** Staff with `reports.view` or `assessments.invigilate` see `Integrity.tsx`; `assessments.invigilate` can log attempt-level `incident_reviews` from `LiveBoard.tsx`.
  - **Missing:** No review button/disposition on the similarity pair row itself in `Integrity.tsx`; no link from `Integrity.tsx` to `LiveBoard.tsx` review modal or to the actual submitted code!
- **F6.12 Integration with JPlag or equivalent — `[ ]`** (None — custom in-repo winnowing only.)

---

### PART F7 — Written Assignment Plagiarism

*Note: Campus supports `descriptive` typed exam answers in `test_attempts.answers`. There is no file-upload written assignment subsystem.*

- **F7.01 Duplicate file detection — `[ ]`** (No file upload or SHA-256/MD5 duplicate file checking.)
- **F7.02 Text similarity checking — `[~]`**
  - **Evidence:** `textFingerprint` (`packages/assessment-core/src/similarity.ts:69-75`, lower-cased 5-word shingles) wired for `question_type === 'descriptive'` in `assignments.ts:440-449` (threshold `0.8`, `minTokens = 25`, `minPrints = 10`). Test: `similarity.test.ts:92-99`, `campus.integration.test.ts:1650-1672`.
  - **Missing:** In-memory only on GET; no external corpus/web check; threshold high (0.8) & no fuzzy/synonym/sentence-embedding matching.
- **F7.03 Source attribution — `[ ]`** (No external corpus/web sources.)
- **F7.04 Citation checking — `[ ]`** (None.)
- **F7.05 Cross-student comparison — `[~]`**
  - **Evidence:** Compares latest `descriptive` answer pairs within the same `assignment_id` (`assignments.ts:433-449`). Integration tested (`campus.integration.test.ts:1650-1672`).
  - **Missing:** Same limitations as F6.02/F6.10 (no diff, recomputed live, truncated at 100 pairs, O(n²)).
- **F7.06 Historical submission comparison — `[ ]`** (Single assignment only.)
- **F7.07 Version history — `[ ]`** (`saveAnswer` overwrites `test_attempts.answers[idx].text_value` in place in `attempts.ts:865-872`; no edit/revision log.)
- **F7.08 AI-writing indicators with appropriate uncertainty — `[ ]`** (None.)
- **F7.09 Faculty review — `[~]`**
  - **Evidence:** Faculty view pair list in `Integrity.tsx`; can record attempt-level `incident_reviews` from `LiveBoard.tsx`.
  - **Missing:** Cannot inspect both written answers side-by-side from `Integrity.tsx` or record a pair-specific disposition.
- **F7.10 Plagiarism report — `[~]`**
  - **Evidence:** Inline table on `Integrity.tsx:128-149`.
  - **Missing:** No highlighted matching passages, no export, not persisted.

---

### PART F8 — Incident Management

*No unified `incidents` table exists. Data is scattered across `campus.proctoring_events`, `campus.proctoring_snapshots`, `campus.attempt_adjustments`, and `campus.incident_reviews` (per attempt).*

- **F8.01 Unique incident ID — `[~]`**
  - **Evidence:** Individual tables have UUID PKs (`proctoring_events.id`, `incident_reviews.id`, `attempt_adjustments.id`, `proctoring_snapshots.id`), NOT a unified incident ID combining event + similarity + snapshots + review.
- **F8.02 Candidate identification — `[x]`**
  - **Evidence:** `user_id` FK on `proctoring_events`, `proctoring_snapshots`, `test_attempts`; joined to `public.users` + `campus.org_memberships.roll_number` in `live`, `integrity`, `results`.
- **F8.03 Examination identification — `[~]`**
  - **Evidence:** Indirect via `attempt_id` → `test_attempts.assignment_id` / `test_id`; no `assignment_id` column on event/review/snapshot tables.
- **F8.04 Timestamp — `[x]`**
  - **Evidence:** Server-assigned `occurred_at timestamptz not null default now()` (`proctoring_events`), `taken_at` (`proctoring_snapshots`), `created_at` (`incident_reviews`, `attempt_adjustments`).
- **F8.05 Duration — `[ ]`** (Events are instantaneous; no paired return-focus/exit-duration column.)
- **F8.06 Incident category — `[~]`**
  - **Evidence:** `event_type` check constraint on `proctoring_events` lists 12 values (`tab_switch`, `window_blur`, `fullscreen_exit`, `copy`, `paste`, `context_menu`, `device_change`, `multiple_screens`, `devtools_open`, `screenshot_key`, `large_paste`, `camera_off`). Similarity/shared-device/fast-finisher signals are computed on read and NOT categorized/stored as incident rows.
- **F8.07 Severity — `[~]`**
  - **Evidence:** `proctoring_events.severity` check constraint has only `'warning' | 'violation'` (binary — no `low/medium/high/critical` scale). Computed server-side via `classifyEvent`.
- **F8.08 Risk score — `[ ]`** (No exam/attempt/incident numeric risk score. Note: `apps/api/src/modules/admin/routes/admin.ts:448-455` computes an unrelated account-level `fraudScore` from referrals/shared devices.)
- **F8.09 Confidence level — `[ ]`** (None.)
- **F8.10 Evidence reference — `[ ]`** (No FK/array linking events or `incident_reviews` to snapshot IDs, code diffs, or attachments.)
- **F8.11 Event source — `[~]`**
  - **Evidence:** `SERVER_ONLY_EVENTS = ['device_change']` enforced in `attempts.ts:966` (`proctoring.ts:41`). However, `proctoring_events` has NO `source` column (`browser | server | webcam | ml | invigilator | similarity`).
- **F8.12 Review status — `[~]`**
  - **Evidence:** `needsReview` derived boolean (`violations > 0 && !review` in `assignments.ts:398`) + latest `incident_reviews.outcome` ∈ `{no_issue, warning, malpractice}`. No multi-state workflow (`open | triaged | investigating | escalated | appealed | closed`).
- **F8.13 Reviewer assignment — `[ ]`** (None.)
- **F8.14 Reviewer notes — `[~]`**
  - **Evidence:** `incident_reviews.note` (`<= 2000` chars, optional).
- **F8.15 Final decision — `[~]`**
  - **Evidence:** `incident_reviews.outcome` ∈ `('no_issue', 'warning', 'malpractice')`, append-only (latest row wins). Does NOT automatically withhold results, invalidate scores, or lock further overwrites (any invigilator can append a new conflicting `incident_reviews` row later!).
- **F8.16 Appeal history — `[ ]`** (None.)
- **F8.17 Incident export — `[ ]`** (Only `GET .../results?format=csv` exports aggregate `Violations` count and latest `Review` label, `assignments.ts:238-246`. No endpoint exports `proctoring_events`, `integrity` signals, or `timeline`.)
- **F8.18 Incident audit history — `[~]`**
  - **Evidence:** `incident_reviews`, `attempt_adjustments`, and `proctoring_events` are append-only and immutable via S1 `trg_immutable` (`20261226000002_s1_attempt_protection.sql:69-82`), surfaced in `GET .../timeline`.
  - **Missing:** Not mirrored into `campus.audit_log`, no unified incident state-change history, no read-access audit.

---

### PART F9 — Fairness and Privacy

- **F9.01 False-positive handling — `[~]`**
  - **Evidence:** `warnFirst` makes 1st leave event a warning (`proctoring.ts:75`); 2s leave dedup & 30s signal dedup (`useLockdown.ts:10-12`); 300ms blur delay (`useLockdown.ts:90-94`); clipboard/menu/signals/`camera_off` never count as violations (`proctoring.ts:23-36`); UI copy explicitly cautions about shared IPs (`Integrity.tsx:163`), fast finishers (`Integrity.tsx:154`), and similar answers (`Integrity.tsx:131`); `no_issue` outcome exists in `incident_reviews`.
  - **Missing / Bugs:** Marking an attempt `no_issue` does NOT decrement `violation_count` or reverse an auto-submit caused by violations. `devtools_open` outer/inner window gap can false-positive on sidebars/extensions. Shared lab PCs collide on `device_id` (triggering false `sharedDevices` and potential `device_change`!).
- **F9.02 Human review before disciplinary decisions — `[~]`**
  - **Evidence:** Similarity, fast-finishers, shared devices/IPs, and integrity signals never auto-penalize or withhold marks. `malpractice` is strictly human-entered.
  - **Gap:** `shouldAutoSubmit` (`proctoring.ts:87-89`, `attempts.ts:1012-1015`) automatically ends the student's exam (`submit_reason='violations'`) with zero human review once `violationCount >= maxViolations` (default 3), and there is no reopen/appeal endpoint.
- **F9.03 Accessibility exceptions — `[~]`**
  - **Evidence:** `campus.assignment_accommodations` (`20261016000001_campus_pools_accommodations.sql:22-50`) lets staff grant 1–100% extra time per student per assignment, applied at start to total duration & timed sections (`attempts.ts:515-531`), shown on student intro (`CampusExamPage.tsx:104`). API: `assignments.ts:558-597`; UI: `AssignmentResults.tsx:180-231`.
  - **Missing:** No accessibility exemptions for proctoring rules (disable fullscreen requirement, disable tab/blur/copy/paste blocking for screen readers/assistive devices/scribe use, disable webcam requirement).
- **F9.04 Candidate consent — `[~]`**
  - **Evidence:** Start screen checkbox (`CampusExamPage.tsx:174-180`) + `startAttempt` saves `test_attempts.consent = { at: ISO, rules: string[] }` (`20261020000001:175`, `attempts.ts:549`). Tested in `campus.integration.test.ts:1221-1227`.
  - **BUG / SECURITY:** `attempts.ts:1032` checks `if (attempt.consent && attempt.consent.webcam === false)`, **BUT `student.ts:128-131` zod schema strips `webcam` (`consent: z.object({ rules: ... })`) AND `CampusExamPage.tsx:194-205` never sends a `webcam` boolean or stores consent rejection!** Also `consent.rules` is client-supplied free text rather than a server-versioned consent policy ID.
- **F9.05 Recording disclosure — `[~]`**
  - **Evidence:** `ExamIntro` discloses webcam photos (no video, no audio, 90-day retention, invigilator-only visibility), device/IP recording, and lockdown rules (`CampusExamPage.tsx:157-166`).
  - **Missing:** **No persistent in-exam recording/camera-active indicator** inside `ExamRunner` once the test begins (camera preview only appears in `ExamIntro` `CameraCheck`).
- **F9.06 Evidence access controls — `[x]`**
  - **Evidence:**
    - `campus.proctoring_snapshots`: `revoke all from public, anon, authenticated; grant select to authenticated;`, RLS `snapshots_staff_select` checks `assessments.invigilate` or `reports.view` in matching `org_id` (`20261107000001:44-54`); API returns `Cache-Control: private, no-store` (`assignments.ts:480`). Students cannot read or write snapshots.
    - `campus.proctoring_events`: RLS `proctoring_select` allows own `user_id` or `assessments.invigilate`/`reports.view` in org (`20261009000001:271-277`). Uncommitted S0 (`20261226000001:247-250`) drops direct student `INSERT` (`proctoring_insert`).
    - `public.user_devices`: `revoke all from anon, authenticated` (`20261106000001:42-44`), server-only.
    - Uncommitted S1 (`20261226000002:137-155,235-252`): composite `(attempt_id, org_id)` FKs + `FORCE ROW LEVEL SECURITY` on evidence/audit tables.
    - Tested in `proctoring_snapshots.sql`, `device_integrity.sql`, `s0_security_containment.sql`, `s1_attempt_protection.sql`, `campus.integration.test.ts:1718-1727`.
  - **Note:** S0 & S1 are uncommitted / unapplied to prod — before S0 is applied, `proctoring_insert` allows forged student inserts directly via Supabase REST. Also `GET .../attempts/:attemptId/events` uses `reports.view` only (not `assessments.invigilate`), slightly inconsistent with `live`/`timeline`/`snapshots`.
- **F9.07 Configurable evidence retention — `[ ]`**
  - **Evidence:** Hardcoded `90` in `SNAPSHOT_LIMITS.retentionDays` (`proctoring.ts:106`) and `interval '90 days'` in `cron.ts:156`. `org_module_settings.limits.snapshotRetentionDays` is defined in module manifest (`manifest.ts:197`, `modules.ts:171`) and writable via platform API (`modules.ts:132-177`), **but NEVER read by `cron.ts` or any service**.
- **F9.08 Data deletion policies — `[!]`**
  - **Evidence:** `apps/api/src/modules/core/routes/cron.ts:146-158` deletes `user_devices` >180d, `account_events` `sign_in` >1y, `proctoring_snapshots` >90d.
  - **BUGS / MISSING:** (1) No cron/caller invokes `/api/cron/purge-personal-data`. (2) S1 `20261226000002:58-82` blocks `DELETE` on `campus.proctoring_snapshots` unless `app.allow_retention_purge = 'on'`, which `cron.ts` does NOT set — purge breaks when S1 is applied! (3) No deletion policy or endpoint for `proctoring_events`, `incident_reviews`, or user-requested account erasure/GDPR/DPDP deletion. (4) S0 replaces `ON DELETE CASCADE` with `RESTRICT` on `test_attempts`/evidence tables, blocking automatic user/org cleanup without an explicit erasure workflow.
- **F9.09 Privacy audit — `[ ]`**
  - **Evidence:** `campus.audit_log` (`20261020000001:84-172`, `campus-api/src/services/audit.ts:1-11`) records table writes and CSV exports ONLY. Zero audit entries when staff view webcam snapshots, student IPs, device lists, or attempt timelines.
- **F9.10 Incident appeal process — `[ ]`**
  - **Evidence:** Zero appeal table, API endpoint, or UI anywhere. Only static copy in `CampusResultPage.tsx:18` says *"Speak to your faculty if you think this is a mistake."*

---

## Top Bugs & Security Issues Found

1. **[CRITICAL — Pre-S0]** `20261009000001_campus_assessments.sql:279-286` allows students to `INSERT` directly into `campus.proctoring_events` with arbitrary `event_type`/`severity`/`occurred_at`. Fixed in uncommitted S0 (`20261226000001:247-250`), not yet applied.
2. **[HIGH — S1 vs. Purge Conflict]** Uncommitted S1 (`20261226000002:58-82`) blocks `DELETE` on `campus.proctoring_snapshots` unless `app.allow_retention_purge = 'on'`, but `apps/api/src/modules/core/routes/cron.ts:156` never sets that GUC — and nothing in repo/infra actually schedules `/api/cron/purge-personal-data`.
3. **[HIGH — Bypassable Device Binding]** `guardDevice` (`apps/campus-api/src/services/attempts.ts:250`) returns early when `X-Device-Id` is omitted/empty, completely bypassing `device_change` enforcement. Client-generated hash is also trivially spoofable.
4. **[MEDIUM — `cut` mislogged as `copy`]** `apps/web/src/features/campus/useLockdown.ts:116` binds `cut` to `block('copy')`; no `'cut'` event exists in core/DB.
5. **[MEDIUM — Broken webcam consent decline field]** `attempts.ts:1032` checks `attempt.consent.webcam === false`, but `student.ts:128-131` zod schema strips any `webcam` field and `CampusExamPage.tsx` never sends it; `consent.rules` is client-supplied free text rather than server-versioned policy text.
6. **[MEDIUM — S2 module switches unmounted on proctoring/integrity]** `apps/campus-api/src/app.ts:127-135` does not wrap `/assignments/:assignmentId/live`, `/integrity`, `/snapshots`, `/events`, or `/reviews` with `requireOrgModule('proctoring')` or `requireOrgModule('integrity')`.
7. **[MEDIUM — Non-atomic `extend` audit + missing `audit_log` triggers]** `POST .../extend` (`assignments.ts:492-495`) writes `attempt_adjustments` outside `extendAttempt`'s transaction. `incident_reviews` and `attempt_adjustments` have no `audit_row` trigger.
8. **[MEDIUM — Missing offline event retry & DoSable similarity]** Failed `reportProctoringEvent` POSTs are silently dropped (`CampusExamPage.tsx:906`). `GET .../integrity` runs O(n²) winnowing synchronously on every 30s poll (`assignments.ts:433-449`).
9. **[LOW — Keyboard & UX gaps]** `useLockdown.ts:154` ignores macOS `Cmd+Option+I/J/C/U` and Firefox `Ctrl+Shift+K`; `startAttempt`/`getAttemptView` starter code stripping (`assignments.ts:442`) concatenates all languages' starter code; `GET .../events` checks `reports.view` only (not `assessments.invigilate`); `cameraOffReported` `Set` resets on reload; no in-exam camera-active indicator.
