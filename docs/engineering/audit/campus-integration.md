# Campus integration audit

Scope: `apps/campus`, the `/college` pages in `apps/web`, `apps/campus-api` (`/campus/v1`), `packages/assessment-core`, `packages/judge`. The working tree was audited, including uncommitted changes.

## How much to trust this

- Every defect below comes from **static reading**. None was reproduced against a running API or database.
- Ran: `packages/assessment-core` tests (158/158 pass) and `packages/judge` tests (35/35 pass).
- Not run: `apps/campus-api` integration tests, SQL suites, web tests, browser checks. The "Tests" column says which test files exist, not that they pass.
- Endpoint matching was a script over path strings (method and path). Every literal it could not match was a conditional query string or a base-path variable; no missing endpoint was confirmed. **Request and response bodies were not compared systematically.**
- The large staff routers (academic, ops, roles, questionBank, placementV2, analyticsV2, compliance, integrations) were only sampled. Absence of a finding there is not a clean bill.

Paths are relative to `apps/` unless they start with `packages/`.

## Matrix

| Feature | Frontend | API client | Backend | Business logic | Database | Admin | Tests |
|---|---|---|---|---|---|---|---|
| Start, save, submit | CampusExamPage | campus.service | student.ts, attempts.ts | Row locks and idempotent close look sound | test_attempts, snapshots | Live board | campus.integration |
| Timing, extension, pause | Fixed deadline (D1, D2) | heartbeat result ignored | assignments, security, ops | Broken (D1-D3) | paused_at not honoured by sweeper | LiveBoard, ops tabs | Client side: none found |
| Offline sync, scratchpad | yes | deliveryApi | delivery.ts | 423 mishandled (D2) | scratchpads | none | w6Delivery |
| Per-question timer, language | yes | deliveryApi | delivery.ts | Timer advisory (D10); leak (D9) | question_timers | Exam builder | w6Delivery |
| Exam builder rules | ExamBuilder tabs | campus client | examBuilder.ts | Several rules never enforced (D11) | columns exist | yes | w5ExamBuilder |
| Proctoring, integrity | events, snapshots | yes | attempts.ts | Server decides violations | proctoring_events | Integrity page | w10Security |
| Security controls (session, SEB, appeals) | No student UI found | none | security.ts, seb.ts | Not enforced (D12) | tables exist | SecurityCentre | storageSebSqlApiKey, seb |
| Coding judge and queue | CodingQuestion | yes | judgeQueue.ts, packages/judge | Depends on scheduler (D13) | coding_grade_jobs | QueuesTab | judge, w6Delivery |
| Manual marking, moderation | Marking, Evaluation | yes | assignments, evaluation | Silent no-ops (D15); regrade (D8) | adjustments | yes | w8Evaluation |
| Results, grades, publication | MyCollegeResultsPage, CampusResultPage | yes | results.ts | D4, D6, D7 | result_records | ResultsHub | w9Results |
| Roles and permissions | Roles | yes | permissions.ts, RLS | One read-permission write (D8) | RLS | yes | w2Roles |
| Tenant isolation | n/a | n/a | asUser then asSystem | No cross-tenant path found in sampled routes | RLS, composite (id, org_id) FKs | n/a | campus_isolation.sql, w0bSecurity |
| Notifications, scheduler | Bell, NotificationsHub | yes | notify.ts, notificationsV2 | Two pipelines (D17) | two preference tables | yes | w13Notifications |
| Placement, analytics, courses, community | yes | yes | routers | Only path matching checked | yes | yes | w11, w12, w14 |

## Defects

### P0: a student can lose exam time or answers

**D1. Extra time and resume never reach an open exam page.**
`web/src/pages/campus/CampusExamPage.tsx:664` fixes `expiresAt` from the first view. The heartbeat (`:1280`) reads only `status`, although the server returns `expiresAt`. At the old deadline (`:1260`) `finish('timeout')` calls submit, and `submitAttempt` (`campus-api/src/services/attempts.ts:1239`) closes the attempt as `manual` because the server deadline has not passed. An invigilator's extension (for example after a power cut) is therefore lost unless the student reloads. In timed sections the page instead refetches every second without applying the new end time (`CampusExamPage.tsx:937`).
Fix: return `expiresAt`, current section `endsAt` and `pausedAt` from the heartbeat, keep the deadline in state, and refetch the view before any automatic submit.

**D2. Pausing an attempt drops answers and does not stop the clock.**
- `assertNotPaused` returns 423 (`attempts.ts:317-319`). The client reads 423 as "section closed": it removes the pending answer (`CampusExamPage.tsx:1058-1066`) and calls `leaveSection`. `drainSaves` does the same at `:862`.
- The client timer keeps counting, and `closeIfExpired` (`attempts.ts:543`) and `sweepExpiredAttempts` (`:844`) ignore `paused_at`, so a paused attempt can be submitted during the pause.

Fix: give pause its own error code, keep the answer queued, freeze the client timer, and skip paused attempts in both expiry paths.

### P1

**D3. Pause, resume and reopen are incomplete.**
- Resume shifts `expires_at` but not `section_started_at` (`routes/security.ts:1430-1438`), so timed-section students lose the paused time.
- Reopening sets a new `expires_at` but leaves the section clock and `started_at` (`routes/ops.ts:2193`). A timed-section attempt is finalized again on its next read.
- Pausing an exam *session* updates only `campus.exam_sessions` (`ops.ts:1957`), and `extendMinutes` on resume extends only the session (`ops.ts:2009`). Students' attempts are unaffected.

Fix: one server function for pause, resume, extend and reopen that moves both clocks and is used by all three routes.

**D4. Withheld, revoked or unpublished results are still visible.**
`resultsReleased` (`attempts.ts:146`) looks only at the assignment's release mode; `getAttemptView` (`:869`) never reads `result_records.withheld` or publication status. With `immediately` or `after_close`, a withheld student sees score and per-question marks. Separately, RLS "Users read own attempts" (`api/supabase/migrations/20261009000001_campus_assessments.sql:251`) with table-wide SELECT (`20261226000001_s0_security_containment.sql:253`) lets a student read `score` and judged `answers` straight from PostgREST before release.
Fix: one release predicate that includes withheld and publication state; revoke direct SELECT (or restrict columns) and serve attempts only through the API.

**D5. Re-evaluation request returns the hidden score.**
`routes/results.ts:3068-3129` stores and returns `oldMarks = score` for any completed attempt, with no release check.
Fix: require released results and omit `oldMarks` from student responses until then.

**D6. Scheduled result publication never reaches students.**
The sweep (`services/notify.ts:169`) only flips `result_publications.status`. Unlike `publish_now` (`results.ts:2358` onward) it does not set `result_records.published_at` or `assignments.results_released_at`.
Fix: call the same publish function from both places, with history rows.

**D7. Recompute can drop internal maximum marks.**
`results.ts:1121` uses `params.internalMaxMarks ?? 0`, while each student's stored `internal_marks` is kept. A recompute or amendment rescore without the field gives a total that includes internals over a maximum that excludes them, possibly above 100 percent.
Fix: persist `internal_max_marks` and default to the stored value.

**D8. Regrade is allowed with read permission and ignores the grade lock.**
`routes/assignments.ts:400-405` accepts `reports.view` for an action that rewrites scores (including `rejudge`). `gradeCodingAnswers` (`attempts.ts:416`) and the queue merge (`judgeQueue.ts:379`) never check `grade_locked`.
Fix: require `assessments.grade` and enforce the lock in both writers.

**D9. Language switch exposes locked sections.**
`routes/delivery.ts:397` onward returns body and options for every dealt question, including timed sections not yet opened, which `getAttemptView` deliberately hides.
Fix: filter to the current section's question ids.

**D10. Per-question timers are not enforced.**
`saveAnswer` never reads `attempt_question_timers`; only `delivery.ts` does. Answers can be changed after a timer expires. The limit may also come from the client (`delivery.ts:369`).
Fix: reject expired questions in `saveAnswer` and take the limit only from server configuration.

**D11. Exam builder settings that delivery ignores.**
`late_grace_seconds`, `reject_late_submissions`, `allow_resume`, `auto_submit_on_expiry` and `timer_mode` are referenced only by `examBuilder.ts`. Special attempts widen who is targeted in SQL, but `startAttempt` (`attempts.ts:562-610`) ignores their `opens_at`, `closes_at` and `extra_attempts`; it honours only `separate_attempt_allowed`. A granted make-up attempt still fails with "closed" or "already taken".
Fix: implement each in `startAttempt` and expiry handling, or remove the control from the UI.

**D12. Exam security controls are staff-side only.**
No student client calls `session-check` (`security.ts:374`), `browser-signal`, answer `revisions`, SEB verify, or incident appeals, and `startAttempt` does not require SEB or a single session. Staff can configure protections that have no effect.
Fix: wire them into the exam page and enforce at start and save, or mark them unavailable.

**D13. Coding marks stay pending without a scheduler.**
With `JUDGE0_URL` set, submit only enqueues (`attempts.ts:385`). The only production consumer found is `runScheduler` (`notify.ts:156`), which needs `SCHEDULER_MINUTES` or an external cron; both are optional. The same applies to auto-submit of abandoned attempts. Each run handles at most 20 jobs and 50 expired attempts, sequentially.
Fix: process jobs right after submit or run a worker, require a scheduler in production, and alert on queue age. Check the deployed environment.

### P2

**D14. Results can be computed while grading is pending.** `computeAssignmentResults` (`results.ts:972`) uses `score` as is, so unjudged code or unmarked essays count as zero and can produce a fail or backlog. Fix: block, or flag as pending.

**D15. Manual marks can be accepted and have no effect.** `packages/assessment-core/src/scoring.ts:100-106` returns 0 for unattempted answers before looking at `manual_marks`, and ignores manual marks for coding. Evaluation adjust and moderation (`evaluation.ts:246`, `:1561`, `:1961`) still record the change. Fix: reject these cases or let an explicit override apply.

**D16. Receipt is stale after reopen.** `attempts.ts:378` keeps the first `receipt_code` and `receipt_hash` with `coalesce`, so they no longer match the resubmitted answers. Fix: issue a new receipt per submission and keep history.

**D17. Two notification pipelines can double-send.** In-app jobs insert into `public.notifications`; `sendPendingEmails` (`notify.ts:70`) emails every un-emailed row there. A broadcast on both channels sends two emails, and the legacy sender ignores `campus.notification_preferences`. Fix: mark job-created rows as already handled and use one preference source.

**D18. Re-evaluations and key amendments do not update the attempt.** They apply only when results are recomputed (`results.ts:3133`, `:972`); the student's attempt page keeps the old score. Fix: recompute on resolve, or show the result record as authoritative.

**D19. Evaluator and peer-review assignment do not check the attempt's assignment.** `evaluation.ts:1145` and `:2105` accept any attempt id in the same college (composite FKs keep it within the tenant). Fix: verify `assignment_id`.

### P3

- `PATCH /assignments/:id` lets `assessments.create` release results, move dates or unpublish without the approver check used for publishing (`assignments.ts:230-285`).
- The public API results endpoint filters `withheld` but not `published_at` (`app.ts`, `publicApi`).
- Rate limits and session, ban and module caches are per process; they weaken with more than one replica.

## Suggested order

1. D1, D2, D3 together (one clock service), with an integration test for extend, pause, resume and reopen on both test types.
2. D4, D5, D6, D7 (what students see and what is on the marksheet).
3. D8, D9, D13.
4. D10-D12: decide implement or hide.
