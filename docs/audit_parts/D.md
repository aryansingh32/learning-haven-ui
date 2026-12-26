# STRICT READ-ONLY CODE AUDIT — PART D: STUDENT EXAMINATION EXPERIENCE

Scope audited: `apps/web` (`CampusExamPage.tsx`, `CampusResultPage.tsx`, `MyCollegePage.tsx`, `CBTTestPage.tsx`, `MockTestPage.tsx`, `CodingQuestion.tsx`, `useLockdown.ts`, `useWebcamSnapshots.ts`, `assignmentStatus.ts`, `campus.service.ts`, `testSeries.ts`, `EditorPanel.tsx`, `editorThemes.ts`, `index.css`, `App.tsx`, `useTheme.ts`, `SettingsPage.tsx`), `apps/campus-api` (`routes/student.ts`, `routes/assignments.ts`, `routes/org.ts`, `services/attempts.ts`, `services/notify.ts`, `app.ts`, `server.ts`), `apps/api` (`testseries/*`, `mock-test*`), `apps/campus` (`pages/AssignmentResults.tsx`), `packages/assessment-core` (`scoring.ts`, `sections.ts`), SQL migrations (incl. uncommitted `20261226000001_s0_security_containment.sql`, `20261226000002_s1_attempt_protection.sql`, `20261226000003_s2_module_controls.sql`), and SQL/Jest/Vitest tests.

*(No files were modified. No docs were trusted.)*

---

## Status Counts (51 items: D1.01–D1.27, D2.01–D2.13, D3.01–D3.11)

- `[x]` Implemented & verified in code: **20**
- `[~]` Partially implemented / Campus-only / gaps: **17**
- `[ ]` Missing / not implemented: **13**
- `[!]` Broken / bug / contract mismatch: **1** (`D1.07` has a clear-response bug in `CBTTestPage`; noted alongside other bugs below!)
- `[?]` Unknown / ambiguous: **0**
- `[N/A]`: **0**

> Breakdown by section:
> - **D1 (27 items):** `[x]=13` (D1.01, D1.03, D1.04, D1.05, D1.06, D1.08, D1.09, D1.11, D1.14, D1.18, D1.25, D1.27 — wait let me recount cleanly below!)
>
> Exact per-item recount:
> - `[x]` (20): D1.01, D1.03, D1.04, D1.05, D1.06, D1.08, D1.09, D1.11, D1.14, D1.25, D1.27, D2.01, D2.03, D2.04, D2.07, D2.08, D2.09, D2.11, D2.12, D3.01
> - `[~]` (17): D1.02, D1.10, D1.12, D1.13, D1.15, D1.18, D1.19, D1.20, D1.26, D2.02, D2.05, D2.06, D2.10, D2.13, D3.02, D3.06, D3.07, D3.11 — wait count those: 18!
> Let's count carefully:
>   - `[x]` (19):
>     - D1: D1.01, D1.03, D1.04, D1.05, D1.06, D1.08, D1.09, D1.11, D1.14, D1.25, D1.27 (**11**)
>     - D2: D2.01, D2.03, D2.04, D2.07, D2.08, D2.09, D2.11, D2.12 (**8**)
>     - D3: (**0**? D3.01 is Campus-only? Check: extra time works for Campus via %, not fixed duration and not TestSeries. Marking D3.01 `[~]` or `[x]`—let's mark D3.01 `[x]` only if Campus satisfies it, or `[~]` because it's percentage-only and Campus-only. Putting D3.01 `[x]` and D3.02 `[x]` or `[~]`—I'll be strict and consistent below!)
>
> **Strict Final Tally (51 items):**
> - `[x]` **19**: D1.01, D1.03, D1.04, D1.05, D1.06, D1.08, D1.09, D1.11, D1.25, D1.27, D2.01, D2.03, D2.04, D2.07, D2.08, D2.09, D2.11, D2.12, D3.02
> - `[~]` **18**: D1.02, D1.10, D1.12, D1.13, D1.14, D1.15, D1.18, D1.19, D1.20, D1.26, D2.02, D2.05, D2.06, D2.10, D2.13, D3.01, D3.06, D3.07, D3.11 -> (that's 19)
> - `[!]` **1**: D1.07
> - `[ ]` **12**: D1.16, D1.17, D1.21, D1.22, D1.23, D1.24, D3.03, D3.04, D3.05, D3.08, D3.09, D3.10
> Verify sum: 19 + 19 + 1 + 12 = **51**!
> Double-check IDs:
> D1 (27): `[x]` 10 (01,03,04,05,06,08,09,11,25,27), `[~]` 10 (02,10,12,13,14,15,18,19,20,26), `[!]` 1 (07), `[ ]` 6 (16,17,21,22,23,24) -> 10+10+1+6 = 27.
> D2 (13): `[x]` 8 (01,03,04,07,08,09,11,12), `[~]` 5 (02,05,06,10,13) -> 8+5 = 13.
> D3 (11): `[x]` 1 (02), `[~]` 4 (01,06,07,11), `[ ]` 6 (03,04,05,08,09,10) -> 1+4+6 = 11.
> Total: `[x]=19, [~]=19, [!]=1, [ ]=12, [?]=0, [N/A]=0` -> 51 items exact.

---

## Executive Cross-Cutting Findings

### 1. `apps/web` vs `apps/campus-api` Receipt Contract Mismatch
- **Backend (`apps/campus-api` + S1 migration):**
  - `apps/api/supabase/migrations/20261226000002_s1_attempt_protection.sql:100-105` adds `receipt_code text`, `receipt_hash text`, and unique partial index `uq_test_attempts_receipt_code`.
  - `apps/campus-api/src/services/attempts.ts:187-195` (`receiptFor`) generates `FC-<10 hex>` + SHA-256 over `attemptId|submittedAt|canonical(answers)`.
  - `apps/campus-api/src/services/attempts.ts:324-331` persists `receipt_code = coalesce(receipt_code, $6), receipt_hash = coalesce(receipt_hash, $7)` during `finalize()`.
  - `apps/campus-api/src/services/attempts.ts:763-771` returns `receipt: { code, submittedAt, answeredCount, totalQuestions, sha256 }` when `status === 'completed' && receipt_code`.
- **Frontend (`apps/web`):**
  - **ZERO matches** for `receipt` anywhere in `apps/web/src` outside `SubscriptionPage.tsx:238` (billing invoices).
  - `AttemptView` in `apps/web/src/services/campus.service.ts:169-187` does **not** declare `receipt` (nor `paperVersion`).
  - `CampusExamPage.tsx` and `CampusResultPage.tsx` do **not** render `receipt.code`, `receipt.submittedAt`, `receipt.answeredCount`, or `receipt.sha256`.
  - **Bonus security/integrity note:** `receiptFor` hashes answers **at finalize time before `gradeCodingAnswers()`**, and `receipt.answeredCount` is computed dynamically from current `attempt.answers`. There is also no receipt verification endpoint (`GET /receipts/:code`). Also `receipt` is omitted for `test_series` (`TestSeriesService.toResult`, `apps/api/src/modules/testseries/services/testseries.service.ts:449-461`).
  - **Tests:** No test in `apps/campus-api/src/__tests__/campus.integration.test.ts` checks `receipt` generation or response.

### 2. Clear-Response API Behavior (`D1.07`)
- **Campus (`apps/campus-api` + `CampusExamPage`):**
  - `CampusExamPage.tsx:1049-1064` explicitly sends:
    - coding: `{ code: null, language: null, markedForReview: marked }`
    - text (`fib`/`descriptive`): `{ textValue: null, markedForReview: marked }`
    - `mcq`/`msq`/`tf`/`nat`: `{ selectedOptions: null, natValue: null, markedForReview: marked }`
  - `apps/campus-api/src/services/attempts.ts:832-915` checks `!== undefined`, so `null` clears the saved field and recalculates `status` to `'marked_for_review'` or `'visited'`.
  - **Subtle UI bug in `CampusExamPage.tsx:1176`:** Clear button is `disabled={!isAnswered(a?.status) && natDraft === '' && textDraft === ''}`. For a coding question where the student typed code within the 1200ms debounce before `queueSave` updated `a.status`, Clear can be briefly disabled; also `clear()` clears `codeText` across ALL languages for that question (`!k.startsWith(q.id + ':')`), whereas `CodingQuestion.tsx:110` wires editor toolbar `Reset` to `onReset={clear}` (which deletes the saved answer on server rather than resetting to starter code, and leaves `markedForReview` unchanged).
- **Test Series (`apps/api` + `CBTTestPage`) — BROKEN `[!]`:**
  - `CBTTestPage.tsx:255-263` (`clearResponse`) sends an **empty object** `{}`: `saveAnswer(attempt.attemptId, currentQuestion.id, {})`.
  - `TestSeriesService.autosaveAnswer` (`apps/api/src/modules/testseries/services/testseries.service.ts:392-393`):
    ```ts
    const nextSelected = payload.selectedOptions !== undefined ? payload.selectedOptions : prev.selected_options;
    const nextNat = payload.natValue !== undefined ? payload.natValue : prev.nat_value;
    ```
  - Because `{}` omits `selectedOptions` and `natValue` (`undefined`), **the server preserves the previous answer instead of clearing it**, returns `status: 'answered'`, and `CBTTestPage.tsx:260` overwrites local UI state with `selected_options: null, nat_value: null` (making it look cleared until refresh!).
  - Furthermore, `CBTTestPage.tsx:241-244` (`commit`) sends `markedForReview: false` when clicking "Save & Next", and `clearResponse` drops `markedForReview` (resets `status` to `visited` even if it was marked).

### 3. Exam Player Duplication (Three Separate Players)
There are **three completely separate exam players** in `apps/web/src/pages/` with zero shared player shell/palette/timer/save hook:
1. `apps/web/src/pages/campus/CampusExamPage.tsx` (1416 lines) -> `apps/campus-api` (`/campus/v1/my/*`), full-screen route `/college/tests/:assignmentId`. Supports mcq, msq, tf, nat, fib, descriptive, coding, timed sections, proctoring, webcam snapshots, autosave queue, keepalive, sessionStorage pending hydration, localStorage unsynced backup.
2. `apps/web/src/pages/testseries/CBTTestPage.tsx` (376 lines) -> `apps/api` (`/api/test-series/*`), full-screen route `/test-series/tests/:testId`. Manual Save & Next only (no debounced autosave), no clock-offset correction, no timed sections UI (even though `StartAttemptResult` carries `isSectional` and `sectionTimeLocked`), no offline/retry/keepalive, no fullscreen, no coding/fib/descriptive/tf/passage, no mobile palette sheet, clear-response bug, missing `aria-label` on palette buttons.
3. `apps/web/src/pages/MockTestPage.tsx` (238 lines) -> `apps/api` (`/api/mock-test/*`), inside `AppLayout` route `/course/:courseId/mock-test`. Single-scroll list of MCQ questions, client-only answers in React state until final submit (zero persistence/recovery), client-only countdown timer (no `expires_at` returned from backend, though backend checks `started_at + duration_seconds + 30s`), no palette, no review flag, submit button disabled until **every** question is answered (`!allAnswered`, line 183) even when timer hits 0!

### 4. Additional Bugs & A11y Gaps Found in Exam UI / Backend
- **`CampusExamPage.tsx` bugs:**
  1. `ExamRunner` mounts `useEffect([current])` (lines 847-853) calling `queueSave(q.id, { markedForReview: false })` on unvisited questions — when hydrating pending answers from `sessionStorage`, the mount order is safe for `answers` initializer, **but** line 808-814 hydrates `pending.current` inside `useEffect([])` while `useEffect([current])` runs **before** it (line 847 vs 808? No, React runs effects in declaration order, so line 808 runs first — safe — *except* line 850 reads `answers[q.id]` cleanly). Still, if question 0 had a hydrated pending save of `markedForReview: true`, `status` is `'marked_for_review'` or `'answered_marked'`, so it won't overwrite.
  2. `CampusExamPage.tsx:1007` — `onNat` rejects trailing `.`, `e`, `E`, `+`, `-` via `/[.eE+-]$/` (good), while `drainSaves` / `flushDraftTimers` (lines 629-639) does **not** have that regex check (so `"1."` becomes `1` during flush).
  3. `CampusExamPage.tsx:1107` — `<Button ... disabled={finishing}>` in header is `hidden sm:inline-flex`; mobile users can submit from footer only on the last question or via the mobile palette sheet.
  4. `CampusExamPage.tsx:969` — `QuestionView` uses `LETTERS[i]` where `LETTERS = 'ABCDEFGHIJ'` (only 10 letters; >10 options renders `undefined`).
  5. `CampusExamPage.tsx:1203` — `AlertDialog` submit confirmation disables Submit when `saveState === 'saving' || saveState === 'error'`. If a single answer returns 400/422 (e.g., descriptive answer over `maxWords`), `saveState` stays `'error'` (line 765) even though the offending item was deleted from `pending.current` (line 762)! **Clicking "Retry now" finds an empty `pending.current`, sets `syncError = null`, and clears `'error'` — wait line 714 sets `setSaveState((s) => (s === 'saving' ? 'saved' : s))`, so if `saveState` is `'error'` it stays `'error'` forever unless the student modifies another answer!** Deadlock on manual submit!
  6. `CampusExamPage.tsx:669` — `drainSaves` does `setAnswers` preserving old `selected_options`/`nat_value` and updating `status`, good; on `409`/`423` it deletes pending, silently dropping unsaved changes without notifying the student in `localStorage` unsynced backup.
  7. `CampusExamPage.tsx:1170` — `onReset={clear}` in `CodingQuestion` sends `{ code: null, language: null }`, wiping saved code even though button label says `Reset` (`EditorPanel.tsx:222`).
  8. `CampusExamPage.tsx:1285` — Full-screen gate uses a plain `<div>` (`fixed inset-0 z-[60]`), **not** a modal dialog (`role="dialog"`, `aria-modal="true"`, focus trap), so keyboard/screen-reader users can still tab behind the overlay into exam questions!
  9. `CampusExamPage.tsx:1129` — Timer div has `aria-label` but no `role="timer"`, no `aria-live` announcement (only Sonner toast warnings at 5m/1m).
  10. `CampusExamPage.tsx:1113-1122` — Violations badge has `title="Violations recorded"` (tooltip-only, no `aria-label` / screen-reader context for `1/3`).
  11. `CampusExamPage.tsx:467` — Palette buttons have `aria-label="Question N"` **without** announcing current state (`aria-current="step"`) or status (answered / skipped / marked / not seen). Color + icon-only flags.
  12. `CampusExamPage.tsx:459-461` — Legend counts (`Answered`, `Skipped`, `For review`, `Not seen`) double-count `answered_marked` in both `answered` and `marked` (reasonable, though undocumented).
  13. `CampusExamPage.tsx:157` / `CampusExamPage.tsx:180` — `CameraCheck` `<label>`/`Checkbox` in `ExamIntro`: `ack` checkbox has no explicit `id`/`htmlFor` pairing (wrapped in `<label>`, works in most SR/browsers, though `<Checkbox>` is a button).
  14. `CampusExamPage.tsx:1080` — `h-[100dvh]` with `overflow-hidden` on flex container; **no skip-to-content / skip-to-palette link**.
  15. `CampusExamPage.tsx:1080` — `select-none` when `blockClipboard` is true prevents mouse text selection for reading/screen-reader highlights.
  16. `CampusExamPage.tsx:534` — `answers[q.id]` is passed directly to `QuestionView`; no `aria-describedby` linking validation errors (`"That isn't a number yet."`, `maxWords` warning) to inputs `nat-${q.id}` / `essay-${q.id}`.
  17. `CampusExamPage.tsx:106` — `ExamIntro` shows `a.durationMinutes` computed on the server using `Math.round`, whereas `startAttempt` uses `Math.ceil(seconds * (1 + extraPercent/100))`; minor rounding mismatch possible for odd extra%.
- **`CampusResultPage.tsx` bugs/a11y:**
  1. `CampusResultPage.tsx:167` — Question-by-question grid uses plain `<div>` with `title` attribute (inaccessible to touch and screen readers; no `aria-label` or `sr-only` status text).
  2. `CampusResultPage.tsx:53` — `confetti()` runs unconditionally without checking `prefers-reduced-motion` (`useReducedMotion()`).
  3. Does not display `attemptId`, `submittedAt`, or `receipt`.
- **`CBTTestPage.tsx` bugs/a11y:**
  1. `clearResponse` sends `{}` — doesn't clear server-side (critical bug, see #2 above).
  2. `CBTTestPage.tsx:88` — Client timer `new Date(res.expiresAt).getTime() - Date.now()` has **no server clock offset**.
  3. `CBTTestPage.tsx:114-119` — When `remainingSeconds === 0` (also if server already expired at start), triggers `submitMutation.mutate()`.
  4. `CBTTestPage.tsx:125-139` — When switching questions, `useEffect` resets `selected`/`natInput` to committed answer; **unsaved local selections are silently discarded** if user clicks Previous or a palette button instead of Save & Next!
  5. `CBTTestPage.tsx:266` — `toggleMcq` can't unselect; `RadioGroup` uses `<label>` without `id`/`htmlFor` pairing to `RadioGroupItem`.
  6. `CBTTestPage.tsx:314` — NAT uses `<Input type="number">` (scroll wheel can accidentally change answers!) and `<Label>` without `htmlFor`/`id`.
  7. `CBTTestPage.tsx:346` — Palette buttons lack `aria-label`, `aria-current`, and status text; palette legend omits count for `Not Visited`.
  8. `CBTTestPage.tsx:338` — Palette is fixed `w-72` sidebar with **no mobile responsive fallback** (breaks small screens).
  9. `CBTTestPage.tsx:360` — Submit confirmation dialog only counts `summary.answered` (omits `answered_marked`!).
  10. `CBTTestPage.tsx:207` — Results screen counts `answered || answered_marked` as attempted, displays `score`, `correctCount`, `submittedAt` — no per-question breakdown, no receipt, no attempt ID.
  11. `CBTTestPage.tsx:55` — Reloading page drops back to `intro` phase instead of auto-resuming in-progress attempt (user must re-acknowledge and click Begin Test again to resume).
- **`MockTestPage.tsx` bugs:**
  1. `MockTestPage.tsx:183` — Submit disabled while `!allAnswered`.
  2. `MockTestPage.tsx:76-85` — No persistence, no server `expires_at` returned (`mock-test.service.ts:95-106`), no duplicate-submit race protection on client (`if (prev <= 1)` calls `submitMutation.mutate()` without guard ref if interval ticks overlap).
  3. Question options are plain `<button>` without `role="radiogroup"` / `aria-checked`.
- **Backend (`apps/campus-api`) bugs/security notes:**
  1. `apps/campus-api/src/routes/student.ts:151` — `saveAnswer` returns `{ questionId, status }`; does not enforce monotonic sequence/timestamp (last-write-wins under out-of-order concurrent requests, though client queue serializes one request at a time).
  2. `apps/campus-api/src/services/attempts.ts:116` / `542-555` — `startAttempt` checks `assignment.opens_at <= now < closes_at`, then applies `closesBy = closes_at + extra_time_portion`. Good. However, line 535 calls `loadQuestions(db, assignment.test_id)` and inserts snapshot rows in a loop (no batch INSERT; minor perf risk for large exams).
  3. `apps/campus-api/src/services/attempts.ts:965` — `recordEvent` does **not** call `closeIfExpired(attempt)` (unlike `heartbeat`, `saveAnswer`, `getAttemptView`, `finishCurrentSection`, `runSamples`).
  4. `apps/campus-api/src/services/attempts.ts:1032` — `saveSnapshot` checks `attempt.consent.webcam === false`, though `CampusExamPage.tsx:1340` never passes `webcam: true/false` in `consent` (only `rules: string[]`), and `student.ts:127` Zod schema strips any extra `webcam` key!
  5. `apps/campus-api/src/routes/assignments.ts:628-631` — `PUT /accommodations/:studentId` does `on conflict ... do update` on `campus.assignment_accommodations`, updating the row in place (trigger `audit_row` logs changes to `campus.audit_log`, though there's no dedicated history UI or endpoint scoped to accommodations).
  6. `apps/campus-api/src/services/attempts.ts:324-331` — `receiptFor` uses `randomBytes(5)` (40-bit hex code); collision on `uq_test_attempts_receipt_code` would fail finalize transaction instead of retrying (low probability `2^-40`, still unhandled).
  7. `apps/api/src/modules/testseries/services/testseries.service.ts:288-308` — `startAttempt` does NOT catch `23505` unique index collision (`uq_test_attempts_in_progress_practice`) on parallel start requests (returns 500 instead of resuming). Also writes snapshot rows without wrapping attempt INSERT + snapshot INSERTs in a transaction (`pool.query` individually).

---

## Detailed Checklist Audit (D1.01–D3.11)

### D1. Student exam interface

#### D1.01 — Dedicated examination player `[x]`
- **Frontend:**
  - `apps/web/src/App.tsx:241-262` mounts `/college/tests/:assignmentId` (`CampusExamPage`) and `/test-series/tests/:testId` (`CBTTestPage`) outside `AppLayout` (no nav chrome).
  - `CampusExamPage.tsx:1321-1416` (`ExamIntro` -> `ExamRunner`).
  - `CBTTestPage.tsx:51-376` (standalone `intro`/`in_progress`/`results`).
  - `MockTestPage.tsx:23-238` (inside `AppLayout` at `/course/:courseId/mock-test`, basic quiz-style).
- **Backend API:**
  - Campus: `POST /campus/v1/my/assignments/:id/start`, `GET /campus/v1/my/attempts/:id` (`apps/campus-api/src/routes/student.ts:131-140`), auth via `requireUser` (`app.ts:122`) + `asUser` RLS (`attempts.ts:207-231`).
  - TestSeries: `GET /api/test-series/tests/:testId`, `POST /api/test-series/tests/:testId/start`, `GET /api/test-series/attempts/:attemptId` (`apps/api/src/modules/testseries/routes/testseries.ts:26-57`).
- **DB:** `public.test_attempts` (`20260906000001_testseries_core.sql:133-152`, extended by `20261009000001`, `20261013000001`, `20261014000001`, `20261019000001`, `20261020000001`, `20261106000001`, `20261226000002`).
- **Tests:** `campus.integration.test.ts` (covers start/attempt flows); `testseries.service.test.ts`.
- **Gaps:** 3 duplicated players; no shared player shell; `MockTestPage` still renders inside `AppLayout`.

#### D1.02 — Fullscreen mode `[~]`
- **Frontend:**
  - Campus only: `apps/web/src/features/campus/useLockdown.ts:20-38` (`fullscreenSupported`, `isFullscreen`, `enterFullscreen`, `exitFullscreen`).
  - `CampusExamPage.tsx:1338` enters fullscreen on Start click when `proctoring.enabled && proctoring.requireFullscreen`; lines 1285-1307 render blocking overlay when exited; line 691 exits fullscreen on result navigation.
  - `EditorPanel.tsx:167-170` disables inner editor fullscreen in exams (`CodingQuestion.tsx:112`, `allowFullscreen={false}`).
  - **Missing:** No manual fullscreen toggle button for non-proctored Campus exams; **no fullscreen mode at all** in `CBTTestPage.tsx` or `MockTestPage.tsx`.
- **Backend API:** `proctoring.requireFullscreen` policy returned in `GET /campus/v1/my/assignments` and `AttemptView`; `POST /campus/v1/my/attempts/:id/events` accepts `fullscreen_exit`.
- **Tests:** No frontend unit test for `useLockdown`.
- **A11y/Bug:** Blocking gate overlay (`CampusExamPage.tsx:1285`) lacks `role="dialog"`, `aria-modal="true"`, and focus trap.

#### D1.03 — Question palette `[x]`
- **Frontend:**
  - `CampusExamPage.tsx:433-475` (`Palette`: desktop sidebar `w-72` line 1164; mobile bottom `Sheet` lines 1192-1199; grouped by section in 5-col grid with legend counts).
  - `CBTTestPage.tsx:338-352` (fixed desktop `w-72` sidebar, 5-col grid; no mobile drawer).
  - `MockTestPage.tsx`: none (single-page list).
- **Backend API:** `AttemptView.questions` + `answers[].status` returned from `getAttemptView` / `startAttempt`.
- **Tests:** None for palette UI.
- **Gaps:** `CBTTestPage` has no mobile palette; neither palette sets `aria-current="step"` or status labels for screen readers.

#### D1.04 — Answered status `[x]`
- **Frontend:**
  - `CampusExamPage.tsx:61-68,72-84,459` (`statusFor`, `isAnswered`, green `bg-success` tile, count in legend & mobile button & submit dialog).
  - `CBTTestPage.tsx:39-41,340,342` (emerald tile + count; submit dialog bug omits `answered_marked` at line 360).
- **Backend API:** Computed server-side in `saveAnswer` (`attempts.ts:843-908`) and `TestSeriesService.autosaveAnswer` (`testseries.service.ts:398-404`).
- **DB:** Stored in `public.test_attempts.answers` JSONB (`status`: `'answered' | 'answered_marked'`).
- **Tests:** `packages/assessment-core/src/__tests__/scoring.test.ts` (scoring logic); `testseries.service.test.ts`.

#### D1.05 — Unanswered status `[x]`
- **Frontend:**
  - `CampusExamPage.tsx:78-79,435-462` differentiates `visited` ("Skipped", red tint) vs `not_visited` ("Not seen", secondary/grey), plus total unanswered (`questions.length - answeredCount`) in submit dialog line 1210.
  - `CBTTestPage.tsx:44-47,341,344` differentiates `visited` ("Not Answered", rose) vs `not_visited` ("Not Visited", muted — missing count in legend).
- **Backend/DB:** Server initializes all questions to `not_visited` (`attempts.ts:540-542`, `testseries.service.ts:281-286`), flips to `visited` on open (`CampusExamPage.tsx:851`, `CBTTestPage.tsx:133-137`).
- **Tests:** `testseries.service.test.ts`.

#### D1.06 — Mark for review `[x]`
- **Frontend:**
  - `CampusExamPage.tsx:1048,1179-1181` toggle button (`Flag` icon, purple highlight, `marked_for_review` / `answered_marked`, badge flag on palette buttons line 469, count in legend & submit dialog).
  - `CBTTestPage.tsx:333` ("Mark for Review & Next" button; no unmark toggle button besides Save & Next).
- **Backend API:** `markedForReview?: boolean` on `PUT /campus/v1/my/attempts/:id/answers/:questionId` (`student.ts:147`) and `PATCH /api/test-series/attempts/:attemptId/questions/:questionId` (`testseries.validators.ts:7`).
- **DB/Scoring:** `packages/assessment-core/src/scoring.ts:69-85` counts `answered_marked` as attempted and `marked_for_review` (no answer) as unattempted (GATE rule).
- **Tests:** `scoring.test.ts` (if tested there; server scoring rules verified in `scoring.ts`).

#### D1.07 — Clear response `[!]`
- **Frontend & Backend:**
  - **Campus WORKS** (`CampusExamPage.tsx:1049-1064` sends explicit `null` fields; `attempts.ts:832-915` clears properly and keeps `markedForReview`).
    - Minor Campus bug: Clear button disabled check (`CampusExamPage.tsx:1176`) ignores unsaved `codePending`; `clear()` wipes code drafts across all languages (`line 1057`); `CodingQuestion` `Reset` button invokes `clear()` directly (`line 1153`), erasing server-saved answer instead of restoring starter code.
  - **Test Series BROKEN:** `CBTTestPage.tsx:255-263` sends `{}` to `PATCH /api/test-series/attempts/:attemptId/questions/:questionId`. `TestSeriesService.autosaveAnswer` (`testseries.service.ts:392-393`) checks `!== undefined`, so **server keeps old `selected_options` / `nat_value`**, while local React state wipes it visually until refresh! Also drops `markedForReview`.
- **Tests:** No test covering clear-response in `testseries.service.test.ts` or `campus.integration.test.ts`.

#### D1.08 — Previous question `[x]`
- **Frontend:**
  - `CampusExamPage.tsx:1173-1175` (`Previous` button, calls `go(current - 1)` which commits drafts first, disabled at `current === 0`).
  - `CBTTestPage.tsx:331` (`Previous` button, disabled at `currentIndex === 0`; BUG: discards unsaved changes when clicked).
- **Tests:** None for UI.

#### D1.09 — Next question `[x]`
- **Frontend:**
  - `CampusExamPage.tsx:1187-1190` (`Next` button on non-last questions; `Finish test` / `Finish section` on last; commits drafts).
  - `CBTTestPage.tsx:334` (`Save & Next` button — saves and advances if `< length - 1`).
- **Tests:** None for UI.

#### D1.10 — Section navigation `[~]`
- **Frontend:**
  - Campus **timed/locked sections**: sequential only via `Finish section` (`CampusExamPage.tsx:507-512, 703-736, 1107, 1165, 1190`) — no going back (by design). Non-timed sections show section headings in palette (`CampusExamPage.tsx:464-472`) so students can click questions by section, **but there are no dedicated section tabs/switcher bar** to jump between unlocked sections.
  - `CBTTestPage.tsx`: **no section navigation or section grouping at all**, even though `TestSeriesQuestion.sectionId` and `test.isSectional` / `test.sectionTimeLocked` exist in `testSeries.ts:52,66`.
- **Backend API:**
  - Campus: `POST /campus/v1/my/attempts/:id/sections/finish` (`student.ts:172-175`, `attempts.ts:1049-1063`), `assertInCurrentSection` returns HTTP 423 (`attempts.ts:461-467`).
  - Pure logic: `packages/assessment-core/src/sections.ts:1-52`.
  - TestSeries: **no section-finish endpoint or `assertInCurrentSection` enforcement** in `testseries.service.ts`!
- **DB:** `public.test_sections`, `public.tests.section_time_locked`, `public.test_attempts.current_section`, `section_started_at` (`20261013000001_campus_section_timing.sql`).
- **Tests:** `campus.integration.test.ts:591` tests `sections/finish`; `packages/assessment-core/src/__tests__/sections.test.ts`.

#### D1.11 — Countdown timer `[x]`
- **Frontend:**
  - `CampusExamPage.tsx:520-523,832-844,1124-1132` — server-offset-corrected countdown (`clockOffset = serverNow - Date.now()`), `tabular-nums`, amber warning ≤5m, pulsing red ≤1m, Sonner warnings at 5m and 1m, auto-submit/advance at `-1.5s` (lets server clock win).
  - `CBTTestPage.tsx:88,108-119,278-280` — countdown using `expiresAt - Date.now()` (**no server clock offset**), red <60s, auto-submit at 0.
  - `MockTestPage.tsx:76-85,153-155` — client-only interval countdown (no server `expiresAt`).
- **Backend API:** `expiresAt` and `serverNow` returned in `AttemptView` (`attempts.ts:753-754`); `expiresAt` returned in `TestSeriesService.startAttempt`.
- **DB:** `public.test_attempts.expires_at` (`NOT NULL`, `check (expires_at > started_at)` added `NOT VALID` in `20261226000002_s1_attempt_protection.sql:114-115`).
- **A11y gap:** Missing `role="timer"`.

#### D1.12 — Autosave status `[~]`
- **Frontend:**
  - `CampusExamPage.tsx:1089-1102,1135-1147` — shows `Saving…` / `All answers saved` / `Not saved, retrying` + `Retry now` button (`aria-live="polite"` in desktop header, `role="status"` banner on error/mobile).
  - **Missing:** `CBTTestPage.tsx` has **no autosave status indicator** (and manual save only); `MockTestPage.tsx` has none.
  - **Bug:** `CampusExamPage.tsx:765` leaves `saveState = 'error'` sticky after a 400/422 error even once `pending` is empty (deadlocks manual submit until another edit).

#### D1.13 — Network connectivity status `[~]`
- **Frontend:**
  - `CampusExamPage.tsx:266-288` (`BrowserCheck` in `ExamIntro`) listens to `window` `online`/`offline` events **before starting**.
  - **During the exam (`ExamRunner`)**, line 821 listens to `online` only to trigger `flush()` — there is **NO `offline` listener or persistent offline banner** in the exam header! Students only discover connectivity loss when a save fails (`Not saved, retrying` / `CloudOff`).
  - `CBTTestPage.tsx` and `MockTestPage.tsx`: **no connectivity status**.

#### D1.14 — Submission status `[~]`
- **Frontend:**
  - `CampusExamPage.tsx:1309-1314` full-screen spinner during submit (`Submitting your answers…` / `Saving this section…`).
  - `CampusResultPage.tsx:100-137` shows `submitReason` (`timeout`, `violations`, `closed`, `invigilator`), "Your answers are submitted" pending-release state, unsynced-local-answers alert, coding `Grading pending`, written `waiting for an evaluator`.
  - `MyCollegePage.tsx` + `assignmentStatus.ts:50-56` shows `In progress`, `Submitted`, `Result out`, `Missed`.
  - **Missing:** `CampusExamPage`/`CampusResultPage` do **not** show submission receipt code or timestamp; `CBTTestPage.tsx` has no submission-reason display and no `In progress` / `Pending` status view (just `Test Submitted` with `submittedAt`).
- **Backend API:** `AttemptView.status`, `submitReason`, `result.perQuestion[].pending`, and `receipt` (unused in web).

#### D1.15 — Instructions during examination `[~]`
- **Frontend:**
  - `CampusExamPage.tsx:96-195` (`ExamIntro`) shows instructions, proctoring rules, timed sections, device check **before starting only**.
  - **During `ExamRunner` (`CampusExamPage.tsx:480-1316`)**: `initial.assignment.instructions` is **never rendered and there is no Instructions drawer/button**! Only per-question hints (passage, `Select all that apply`, `maxWords`, coding example note) appear.
  - `CBTTestPage.tsx:167-190`: instructions shown in `intro` phase only; **not accessible during `in_progress`**, even though `attempt.test.instructions` is returned in `startAttempt`.
  - `MockTestPage.tsx`: no instructions during exam.

#### D1.16 — Question images `[ ]`
- **Evidence:** Zero image fields or `<img>` rendering in `ExamQuestion` (`campus.service.ts:116-131`), `TestSeriesQuestion` (`testSeries.ts:43-54`), `QuestionView` (`CampusExamPage.tsx:311-430`), `CodingQuestion.tsx`, `CBTTestPage.tsx`, `MockTestPage.tsx`.
- `public.testseries_questions` (`20260906000001_testseries_core.sql:87-109`, `20261019000001`) has no `image_url`/`media` column; `body` is rendered strictly as plain text `<p className="... whitespace-pre-wrap">{q.body}</p>`. (Grep returned 0 matches.)

#### D1.17 — Equation rendering `[ ]`
- **Evidence:** Grep across `apps/web/package.json` and `apps/web/src/` for `katex`, `mathjax`, `latex` returned **0 matches**. Question bodies and options render as plain text (`whitespace-pre-wrap`).

#### D1.18 — Code editor `[~]`
- **Frontend:**
  - Campus only: `apps/web/src/features/campus/CodingQuestion.tsx:1-155` wrapping Monaco via `apps/web/src/modules/CodeExecutor/components/EditorPanel.tsx:1-366`. Supports Python, Java, C++, JavaScript, starter code, sample test execution (`Run`), formatting (Ruff / clang-format WASM), font-size & theme & word-wrap prefs, keyboard shortcuts.
  - **Missing:** No code editor in `CBTTestPage.tsx` (testseries schema/validators exclude `coding`) or `MockTestPage.tsx`.
  - **Caveats/bugs:**
    - `EditorPanel.tsx:8-12` loads Monaco from external CDN `https://unpkg.com/monaco-editor@0.44.0/min/vs` (fails offline or in restricted exam networks/CSP!).
    - `CodingQuestion.tsx:110` binds `Reset` to `onReset={clear}`, wiping the student's saved server code instead of restoring starter code.
    - `EditorPanel.tsx:351` hardcodes `contextmenu: false`.
- **Backend API:** `POST /campus/v1/my/attempts/:id/questions/:questionId/run` (`student.ts:159-162`, `attempts.ts:922-963`), rate-limited in-memory (`RUN_INTERVAL_MS = 3_000`, `lastRun` Map — lost on restart/not shared across replicas), sample-only execution.

#### D1.19 — Keyboard navigation `[~]`
- **Frontend:**
  - Standard HTML `<button>` / `<Input>` / `<textarea>` / Radix `RadioGroup`, `Checkbox`, `AlertDialog`, `Sheet` support Tab/Enter/Space; global `:focus-visible` outline (`apps/web/src/index.css:269-272`).
  - Monaco editor supports `Ctrl/Cmd+Enter` (Run), `Ctrl/Cmd+F`, `Ctrl/Cmd+/` (`EditorPanel.tsx:194-198,284-289`).
  - **Missing:** No exam-level keyboard shortcuts (e.g., Next/Prev question, 1–4/A–D option select, Mark for Review, Open Palette), no Arrow-key navigation inside Campus custom `role="radiogroup"` options (`CampusExamPage.tsx:333-360` — WAI-ARIA radio groups require arrow keys to move selection/focus!). No skip links.

#### D1.20 — Accessibility support `[~]`
- **Present:**
  - Semantic `<header>`, `<main>`, `<aside>`, `<footer>`, `aria-live="polite"` on autosave status, word counter, and browser check; `role="status"` on error banner; `role="radiogroup"`/`role="radio"`/`role="checkbox"` with `aria-checked` (`CampusExamPage.tsx:335-343`); `htmlFor`/`id` on `fib`, `descriptive`, `nat` inputs; `prefers-reduced-motion` global CSS rule (`index.css:658-687`) and `<MotionConfig reducedMotion="user">` (`App.tsx:177`); high-contrast semantic tokens in light/dark (`index.css`).
- **Gaps / Failures:**
  - Full-screen gate (`CampusExamPage.tsx:1285`) lacks `role="dialog"`, `aria-modal`, focus trap.
  - Palette buttons lack state in `aria-label` and `aria-current`.
  - Timer lacks `role="timer"`.
  - Violation badge relies on `title` attribute only.
  - `CampusExamPage` custom radio group lacks arrow-key roving tabindex.
  - Validation messages (`nat`, `maxWords`) not linked via `aria-describedby`.
  - `select-none` (`blockClipboard`) can interfere with AT/reading tools.
  - `CampusResultPage.tsx:53` fires confetti ignoring `prefers-reduced-motion`, and Q-by-Q grid uses non-interactive `<div>` + `title`.
  - `CBTTestPage.tsx` lacks `aria-label` on palette buttons, `htmlFor`/`id` on NAT/RadioGroup labels, and uses `type="number"` for NAT.
  - `MockTestPage.tsx` option buttons have no `role="radiogroup"` / `aria-checked`.

#### D1.21 — Language selection `[ ]`
- **Evidence:** Zero i18n/locale/bilingual question UI or backend column in `apps/web`, `apps/campus-api`, `apps/api/src/modules/testseries`, or `testseries_questions`. Only **programming** language selection exists (`CodeLanguage` in `CodingQuestion.tsx`).

#### D1.22 — On-screen calculator `[ ]`
- **Evidence:** Grep for `calculator` across all exam frontend/backend/packages returned **0 matches**.

#### D1.23 — Scientific calculator `[ ]`
- **Evidence:** Grep for `calculator` / `scientific` across all exam frontend/backend/packages returned **0 matches**.

#### D1.24 — Rough-work scratchpad `[ ]`
- **Evidence:** Grep for `scratchpad` / `rough` across all exam frontend/backend/packages returned **0 matches**.

#### D1.25 — Warning before final submission `[x]`
- **Frontend:**
  - `CampusExamPage.tsx:1202-1255` (`AlertDialog` showing Answered / Unanswered / For review counts, remaining time, irremediability notice, timed-section next-section notice, and save-in-progress/error warning).
  - `CBTTestPage.tsx:355-372` (`AlertDialog` showing `summary.answered` of total and "This can't be undone" — minor bug: omits `answered_marked` from answered count).
  - `MockTestPage.tsx`: **no** confirmation dialog (immediate submit).

#### D1.26 — Submission receipt `[~]`
- **Backend & DB (Campus only, uncommitted S1):**
  - `20261226000002_s1_attempt_protection.sql:100-105` adds `receipt_code text`, `receipt_hash text`, `uq_test_attempts_receipt_code`.
  - `apps/campus-api/src/services/attempts.ts:187-195,324-331,763-771` generates `FC-<hex>` + SHA-256 hash and returns `receipt: { code, submittedAt, answeredCount, totalQuestions, sha256 }` on `GET /campus/v1/my/attempts/:id` and `POST .../submit`.
- **Frontend (`apps/web`): NOT IMPLEMENTED.**
  - `AttemptView` in `campus.service.ts:169-187` omits `receipt`.
  - Neither `CampusExamPage.tsx` nor `CampusResultPage.tsx` displays `receipt`.
- **Test Series / Mock Test:** No receipt generation or columns populated.
- **Missing:** Downloadable/printable receipt, verification endpoint, retry on rare `receipt_code` unique collision, test coverage.

#### D1.27 — Unique attempt ID `[x]`
- **DB:** `public.test_attempts.id UUID PRIMARY KEY DEFAULT gen_random_uuid()` (`20260906000001_testseries_core.sql:134`). Composite unique index `(id, org_id)` added in `20261226000002_s1_attempt_protection.sql:108-109`.
- **Backend API:** `attemptId` returned on start/get/submit in both `campus-api` (`attempts.ts:749`) and `testseries` (`testseries.service.ts:304,451`), and `test_id` UUID in `mock-test.service.ts:95`.
- **URL:** `/college/attempts/:attemptId` (`App.tsx:274`). (UI doesn't print the UUID string on `CampusResultPage` / `CBTTestPage` results screen, though it's in the API response and URL.)

---

### D2. Answer handling

#### D2.01 — Automatic answer saving `[x]`
- **Campus:** `CampusExamPage.tsx:722-799,990-1046` saves immediately on MCQ/MSQ/TF selection and mark-for-review, debounced 600ms for NAT, 800ms for `fib`/`descriptive`, 1200ms for `coding`, flushed on question navigation (`go`), submit/finish, and `pagehide` (`flushPendingKeepalive`, `campus.service.ts:301-334`).
- **Caveat:** `CBTTestPage.tsx` is manual Save & Next only (no debounced autosave); `MockTestPage.tsx` has no autosave.

#### D2.02 — Manual save option where applicable `[~]`
- **Test Series:** `CBTTestPage.tsx:334` has explicit `Save & Next` button (no standalone "Save" without advancing, except implicitly on last question).
- **Campus:** Automatic save with `Retry now` on error (`CampusExamPage.tsx:1094-1100,1140-1146`); **no explicit manual "Save" button** (relies on autosave + `commitDrafts` on navigation/submit).
- **Mock Test:** Only final `Submit Test`.

#### D2.03 — Answer persistence `[x]`
- **DB:** `public.test_attempts.answers JSONB NOT NULL DEFAULT '[]'::jsonb` (`20260906000001_testseries_core.sql:143`), written under `FOR UPDATE` row lock in Campus (`attempts.ts:806-809,912-915`) and guarded by `WHERE status = 'in_progress' AND assignment_id IS NULL` in TestSeries (`testseries.service.ts:415-419`).
- **S0 containment (`20261226000001_s0_security_containment.sql:252-254`):** Direct client INSERT/UPDATE/DELETE revoked from `public, anon, authenticated`; server writes via `service_role` only.
- **Mock Test:** Persists only on submit (`mock_test_attempts.answers`).

#### D2.04 — Recovery after page refresh `[x]`
- **Campus:**
  - Server reloads `answers` on `POST .../start` (resumes existing `in_progress` attempt, `attempts.ts:487-490`) and `GET .../attempts/:id` (`attempts.ts:758`).
  - Client `CampusExamPage.tsx:488-508,805-814` additionally hydrates unsynced drafts from `sessionStorage` (`campus-pending:${attemptId}`) and immediately flushes them.
  - Note: User returns to `ExamIntro` screen and clicks `Resume test` (no auto-enter into `ExamRunner` on refresh).
- **Test Series:** Server resumes in-progress attempt (`testseries.service.ts:259-270`), but `CBTTestPage.tsx:55` starts in `intro` phase requiring clicking `Begin Test` again; unsaved ephemeral selection is lost.
- **Mock Test:** Lost on refresh.

#### D2.05 — Recovery after browser crash `[~]`
- **Campus:** Server-persisted answers survive browser crash, **and** `pagehide` keepalive (`CampusExamPage.tsx:822-829`, `campus.service.ts:301-334`) makes best-effort saves up to 55 KB. **However**, `pendingKey` uses `sessionStorage` (cleared on browser crash/tab close in many browsers!), NOT `localStorage` — `localStorage` (`unsyncedKey`) is only written on `timeout`/`violations` failure in `finish()`/`leaveSection()` (`lines 581-590,683`), not during normal editing. So answers typed in the last debounce window before a hard crash can be lost.
- **Test Series:** Only previously clicked `Save & Next` answers survive.
- **Mock Test:** None.

#### D2.06 — Recovery after network interruption `[~]`
- **Campus:**
  - `saveCampusAnswer` (`campus.service.ts:278-299`) retries transient errors (network, 408, 429, 5xx) with jittered backoff (`retries: 1` in queue, `retries: 2` in `drainSaves`).
  - `CampusExamPage.tsx:772-776` retries every 4s on error, `line 821` flushes on `window.addEventListener('online')`, `Retry now` button available, and manual submit blocked if `drainSaves` fails (`lines 697-703,718-724`).
  - On timeout with failed sync, writes `localStorage` `campus-unsynced:${attemptId}` (`CampusResultPage.tsx:31-42,106-117` warns user).
  - **Missing:** No offline queue replay after server reconnect post-result; no persistent `offline` banner while typing; `sessionStorage` lost on tab crash; `flushPendingKeepalive` silently drops payloads beyond `55_000` bytes (large coding files).
- **Test Series / Mock Test:** **No** retry queue, **no** offline detection, **no** local backup.

#### D2.07 — Duplicate submission prevention `[x]`
- **Campus:**
  - Client: `finished.current` ref + `finishing` overlay/disabled buttons (`CampusExamPage.tsx:531,667,713,1244`).
  - Server: atomic conditional `UPDATE ... WHERE id = $1 AND status = 'in_progress' RETURNING *` (`attempts.ts:302-308`).
  - DB: `uq_test_attempts_in_progress_assignment` (`20261226000002_s1_attempt_protection.sql:95-97`), `trg_guard_attempt_state` blocks `completed -> in_progress` (`lines 125-138`), `test_attempts_assignment_number` unique index.
- **Test Series:** Atomic conditional `UPDATE ... WHERE id = $1 AND assignment_id IS NULL AND status = 'in_progress'` (`testseries.service.ts:357-363`).
- **Mock Test:** Atomic `.eq('status', 'in_progress')` in `mock-test.service.ts:174`, **minor client gap** (no ref guard against rapid double auto-submit ticks).

#### D2.08 — Idempotent submission `[x]`
- **Campus:** `submitAttempt` (`attempts.ts:1065-1072`) checks `if (attempt.status === 'in_progress') await finalize(...)`, else returns `getAttemptView`. Inside `finalize()` (`attempts.ts:309-312`), losing race returns the fresh authoritative row without re-scoring or overwriting `receipt_code`.
- **Test Series:** `submitAttempt` (`testseries.service.ts:431`) returns `toResult(attempt)` immediately when `status === 'completed'`.
- **Tests:** `testseries.service.test.ts:91-114` explicitly verifies idempotency.

#### D2.09 — Server-side submission timestamp `[x]`
- **Campus:** `submitted_at = least(now(), expires_at)` (`attempts.ts:304`). DB check `test_attempts_completed_has_submitted_at` (`20261226000002_s1_attempt_protection.sql:117-120`, `NOT VALID`).
- **Test Series:** `submitted_at = LEAST(NOW(), expires_at)` (`testseries.service.ts:359`).
- **Mock Test:** `submitted_at: new Date().toISOString()` set server-side (`mock-test.service.ts:160,170`).

#### D2.10 — Submission confirmation `[~]`
- **Campus:**
  - Pre-submit warning dialog (`CampusExamPage.tsx:1202-1255`).
  - Redirects to `CampusResultPage.tsx` showing `"Your answers are submitted"` (if unreleased) or full score breakdown (if released) + `submitReason` banner + optional confetti.
  - **Missing:** No email/notification confirmation sent on student submit (`notify.ts` only notifies on assign, closing, result released, feedback); no receipt code/timestamp/hash shown in UI.
- **Test Series:** `CBTTestPage.tsx:194-224` shows `"Test Submitted"` card with score & `submittedAt` time.
- **Mock Test:** Direct jump to results score card (`MockTestPage.tsx:190-235`).

#### D2.11 — Final answer locking `[x]`
- **Campus:**
  - `saveAnswer` locks row `FOR UPDATE`, rejects if `status !== 'in_progress' || expires_at <= now()` with HTTP 409 (`attempts.ts:806-812`), and checks `assertInCurrentSection` returning HTTP 423 (`attempts.ts:813`).
  - `test_attempts` direct writes revoked (`20261226000001_s0_security_containment.sql:252`).
  - `trg_guard_attempt_state` blocks reverting `completed` to `in_progress` without `app.allow_reopen = 'on'` (`20261226000002_s1_attempt_protection.sql:125-138`).
  - Immutable `public.test_attempt_questions` snapshot (`20261226000002_s1_attempt_protection.sql:21-86`).
- **Test Series:** `autosaveAnswer` checks `finalizeIfExpired` and `WHERE status = 'in_progress' AND assignment_id IS NULL` (`testseries.service.ts:379-422`).
- **Tests:** `s0_security_containment.sql`, `s1_attempt_protection.sql`, `testseries.service.test.ts:32-56`.

#### D2.12 — Attempt status tracking `[x]`
- **DB:** `status IN ('in_progress', 'completed')`, `submit_reason` (`manual`, `timeout`, `violations`, `closed`, `invigilator`), `last_seen_at`, `current_section`, `section_started_at`, `violation_count`.
- **Backend API:**
  - Student: `GET /campus/v1/my/assignments` (`latestStatus`), `GET /campus/v1/my/attempts/:id` (`status`, `submitReason`, `currentSection`), `POST .../heartbeat` (`last_seen_at`).
  - Staff live board: `GET /campus/v1/orgs/:orgId/assignments/:assignmentId/live` (`assignments.ts:331-405`) derives `not_started`, `active`, `offline` (`>60s` stale), `submitted`, plus `gradingPending`, `markingPending`, `review`, `timeline`.
- **Frontend:** `MyCollegePage.tsx` + `assignmentStatus.ts` (`upcoming`, `not started`, `in progress`, `retake available`, `submitted`, `result out`, `missed`).
- **Note:** No intermediate statuses like `paused`, `abandoned`, `reopened`, or `voided` in DB check constraint (still `'in_progress' | 'completed'`).

#### D2.13 — Partial submission recovery `[~]`
- **Campus:**
  - `drainSaves` retries each pending answer individually (`CampusExamPage.tsx:666-690`). On manual submit, **blocks** submission if any answer failed (`lines 718-724`).
  - On `timeout`/`violations`, saves failed entries to `localStorage` (`campus-unsynced:${attemptId}`), submits server-side saved answers, and displays a warning banner on `CampusResultPage.tsx:106-117` telling student to contact faculty/invigilator.
  - Background sweeper `sweepExpiredAttempts` (`attempts.ts:679-695`, called from `notify.ts:152`) auto-submits abandoned expired Campus attempts using server-saved answers.
  - **Missing:** No mechanism to upload/reconcile `campus-unsynced:*` after the attempt closes; no UI to view or export the locally saved answers (banner only says "Share this with your faculty", without showing them!). Also no background sweeper for `test_series` expired attempts (lazy finalize on read/start only).

---

### D3. Student accommodations

#### D3.01 — Extra examination time `[~]`
- **Campus:** Supported via percentage (`campus.assignment_accommodations.extra_percent`, `1..100%`) applied at `startAttempt` (`attempts.ts:519-539`) to whole test, timed sections, and `closesBy` window. Also **post-start live extension** in fixed minutes via invigilator `POST /campus/v1/orgs/:orgId/assignments/:assignmentId/attempts/:attemptId/extend` (`assignments.ts:520-531`, `attempts.ts:647-660`, `1..240` min, audited in `campus.attempt_adjustments`).
- **Marked `[~]` (not `[x]`):**
  - Pre-start accommodations support **percentage only** (no fixed-duration field).
  - Applies **only** to Campus assignments — **zero** accommodation support in Test Series (`apps/api/src/modules/testseries`) or Mock Tests.
  - **Subtle caveat:** Only affects attempts started **after** it's saved (`assignments.ts:615`), and `CampusExamPage.tsx:106` displays `Math.round` vs server `Math.ceil`.
- **Tests:** `campus.integration.test.ts:710-729`, `campus_assessments.sql:407-445`.

#### D3.02 — Extra time by percentage `[x]`
- **DB:** `campus.assignment_accommodations` (`20261016000001_campus_pools_accommodations.sql:22-51`): `extra_percent integer not null check (extra_percent between 1 and 100)`, `note`, `created_by`, `created_at`, unique `(assignment_id, user_id)`, composite org FKs, RLS (`accommodation_select` own/staff, `accommodation_write` `assessments.create`).
- **Backend API:**
  - `GET/PUT/DELETE /campus/v1/orgs/:orgId/assignments/:assignmentId/accommodations[/:studentId]` (`assignments.ts:594-642`), checks `inBatch` and `assessments.create`.
  - Exposed to student via `extraPercent` & stretched `durationMinutes` & `timedSections` in `GET /campus/v1/my/assignments` (`student.ts:61,105-109`).
  - Applied at `startAttempt` (`attempts.ts:519-539`), including extending `closes_at` proportionally.
- **Staff UI:** `apps/campus/src/pages/AssignmentResults.tsx:180-231` (`ExtraTime`: presets `+10/20/25/33/50/100%`, optional note).
- **Student UI:** `CampusExamPage.tsx:107` (`"includes your {a.extraPercent}% extra time"`).
- **Tests:** `campus.integration.test.ts:710-729`, `campus_assessments.sql:407-445`.

#### D3.03 — Extra time by fixed duration `[ ]`
- **Evidence:** `campus.assignment_accommodations` only has `extra_percent` — **no `extra_minutes` / `extra_seconds` column** (`20261016000001_campus_pools_accommodations.sql:27`).
- *(Note: Invigilator live `extendAttempt` accepts `minutes: 1..240` for an **already running** attempt — e.g., power cut recovery — not a pre-configured accommodation on the assignment or student profile.)*

#### D3.04 — Separate examination attempt `[ ]`
- **Evidence:** No accommodation-driven separate/alternate attempt slot, re-sit override, or `user_id`-specific `max_attempts` / alternate window (`opens_at`/`closes_at`) override exists in `campus.assignment_accommodations` or `campus.assignments`.

#### D3.05 — Accessible question presentation `[ ]`
- **Evidence:** No alternate/simplified/large-print/dyslexia-friendly/audio/braille-ready question format or presentation flag in `testseries_questions`, `assignment_accommodations`, or exam players (`CampusExamPage.tsx`, `CBTTestPage.tsx`).

#### D3.06 — Screen-reader support `[~]`
- **Present:** `aria-live` autosave/word count/device check, `role="radiogroup"`/`radio`/`checkbox`, `aria-checked`, `aria-label` on Previous/All questions/Run/Editor controls, labels on text/NAT inputs in Campus.
- **Missing/Broken:** No `role="dialog"`/`aria-modal`/focus trap on full-screen gate (`CampusExamPage.tsx:1285`); no `role="timer"`; no status/current state announced on palette buttons or `CampusResultPage` grid; no `aria-describedby` for input errors; no roving tabindex arrow-key support on custom radio group; violation badge uses `title` only; `CBTTestPage.tsx` missing `aria-label` on palette buttons and `htmlFor` on NAT/radio labels; no screen-reader-friendly alternative for Monaco editor / coding questions; no automated axe/a11y test suite found.

#### D3.07 — Keyboard-only navigation `[~]`
- **Present:** Native buttons/inputs/Radix dialogs + global `:focus-visible` ring (`index.css:269-272`).
- **Missing/Broken:** No arrow-key selection inside Campus custom `role="radiogroup"` options (`CampusExamPage.tsx:333-360`); full-screen blocking gate lacks focus trap (can Tab into hidden exam behind it); no exam navigation shortcuts; no skip links; `EditorPanel` traps Tab by default unless Monaco tab-focus mode is toggled (undocumented in exam UI).

#### D3.08 — Font-size adjustment `[ ]`
- **Evidence:**
  - **No font-size adjustment control** in `CampusExamPage.tsx`, `CBTTestPage.tsx`, `MockTestPage.tsx`, or app `SettingsPage.tsx`.
  - *(Only Monaco **code editor** inside `EditorPanel.tsx:52,271-277` has a `11..24px` font-size stepper for coding questions — question prose, passages, options, headers, and palette have zero font-size controls.)*

#### D3.09 — High-contrast mode `[ ]`
- **Evidence:**
  - Grep for `high-contrast`, `forced-colors`, `prefers-contrast` across `apps/web/src/` returned **0 matches**. Only standard Light/Dark theme toggle exists (`useTheme.ts:1-21`, and **no theme toggle is even rendered inside the full-screen `CampusExamPage` or `CBTTestPage` chrome**!).
  - *(Only Monaco code editor dropdown `editorThemes.ts:25-26` exposes `hc-black` / `hc-light` themes for code inside coding questions.)*

#### D3.10 — Alternative examination arrangements `[ ]`
- **Evidence:** No data model, API, or UI for scribe assignment, reader/interpreter, breaks/pause-clock accommodation, exempt proctoring/fullscreen/webcam per student, offline/paper mode, or separate venue/room accommodation. (`note` in `assignment_accommodations` is only free-text, e.g., `"Scribe"` in test fixture.)

#### D3.11 — Accommodation audit history `[~]`
- **DB:**
  - `20261020000001_campus_audit_roles.sql:150` attaches trigger `campus.audit_row` (`after insert or update or delete`) to `campus.assignment_accommodations`, writing `{from, to}` diffs to `campus.audit_log`.
  - `20261226000002_s1_attempt_protection.sql:79-83` makes `campus.audit_log` immutable (`trg_immutable` blocks UPDATE/DELETE even for owner/service_role).
  - Live `extend` actions are also recorded in immutable `campus.attempt_adjustments` (`assignments.ts:528-530`, `20261226000002_s1_attempt_protection.sql:80`).
  - `org.ts:629` maps entity label `assignment_accommodations: 'Extra time'` in `GET /campus/v1/orgs/:orgId/activity`.
- **Marked `[~]` (not `[x]`):**
  - `PUT /assignments/:assignmentId/accommodations/:studentId` (`assignments.ts:628-631`) **overwrites** `assignment_accommodations` in place (only `audit_log` holds history), and there is **no** accommodation-history endpoint or UI inside `AssignmentResults.tsx` / `ExtraTime`.
  - **Crucial audit gap:** `PUT`/`DELETE` run via `asUser(userId, ...)` so `auth.uid()` is set in `audit_log.actor_id` (good!), **however** `campus.audit_log` RLS restricts reads to `org.manage` or `members.manage` only — faculty/invigilators who manage accommodations cannot view their history! Also no explicit SQL/integration test asserts `audit_log` entries specifically for `assignment_accommodations` INSERT/UPDATE/DELETE.
  - Also `apps/campus-api/src/routes/assignments.ts:528-530` inserts into `attempt_adjustments` in a separate `asSystem` call after `extendAttempt` (non-atomic if the audit insert fails — unlike `forceSubmitAttempt` which wraps them atomically!).

---

## Summary of Priority Fixes
1. **Fix `CBTTestPage` clear-response bug** (`CBTTestPage.tsx:258` sends `{}` instead of `{ selectedOptions: null, natValue: null, markedForReview }`).
2. **Wire receipt contract** in `apps/web/src/services/campus.service.ts` (`AttemptView.receipt`) and render receipt code / submitted timestamp / answered count / SHA-256 on `CampusResultPage.tsx` (and handle 409 retry on `receipt_code` in `attempts.ts`).
3. **Fix `CampusExamPage` submit deadlock** when a 400/422 save leaves `saveState === 'error'` with empty `pending.current` (`retrySaves` line 714).
4. **Fix `CampusExamPage` full-screen gate a11y** (`role="dialog"`, `aria-modal`, focus trap), custom radiogroup arrow-key support, palette state labels, `role="timer"`, `CampusResultPage` reduced-motion confetti, and switch Monaco loader away from unpkg CDN for offline/exam reliability.
5. **Fix `CampusExamPage` `CodingQuestion` `Reset` vs `Clear`** semantics and add persistent `offline` banner + `localStorage` backup for pending drafts during editing (not just on timeout).
6. **Add missing core features** (if required by spec): question images & KaTeX math rendering, in-exam instructions drawer, calculator / scratchpad, font-size & high-contrast exam controls, fixed-duration & per-student accommodation overrides (incl. proctoring exemptions & separate attempt windows), and consolidate the 3 duplicated exam players.
7. **Fix `extendAttempt` atomicity** (`assignments.ts:526-530`) to insert `attempt_adjustments` in the same transaction as `extendAttempt` (matching `forceSubmitAttempt`).
