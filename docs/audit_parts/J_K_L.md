# READ-ONLY CODE AUDIT: PARTS J, K, L (106 items)

Inspected actual source code, migrations (incl. uncommitted `20261226000001`..`003`), RLS policies, tests, and env var presence (no values printed) across `apps/web`, `apps/campus`, `apps/admin`, `apps/api`, `apps/campus-api`, `packages/*`, and `content/drafts/`.

## Summary Counts (106 items total)
| Status | Count | Meaning |
|---|---:|---|
| `[x]` | 17 | Working end-to-end (minor caveats noted) |
| `[~]` | 46 | Partial (missing layers, UI, scope, or config) |
| `[ ]` | 41 | Not implemented |
| `[!]` | 2 | Broken / stubbed / fake-success |
| `[?]` | 0 | Unverified |
| `[N/A]` | 0 | Not applicable |

Per-section:
- **J1** (13): `[x]` 0 · `[~]` 9 · `[ ]` 4
- **J2** (9): `[x]` 7 · `[~]` 1 · `[ ]` 1
- **J3** (11): `[x]` 1 · `[~]` 3 · `[ ]` 7
- **J4** (10): `[x]` 2 · `[~]` 4 · `[ ]` 4
- **K1** (13): `[x]` 0 · `[~]` 8 · `[ ]` 5
- **K2** (8): `[x]` 0 · `[~]` 1 · `[ ]` 7
- **K3** (15): `[x]` 4 · `[~]` 9 · `[ ]` 2
- **K4** (9): `[x]` 0 · `[~]` 5 · `[ ]` 4
- **L1** (18): `[x]` 3 · `[~]` 6 · `[!]` 2 · `[ ]` 7

## Key Cross-Cutting Findings (Env, Workers, Uncommitted S0–S2)
- **External providers / schedulers (env presence check only):**
  - `apps/api/.env`: `RESEND_API_KEY` = **SET**; `RESEND_FROM_EMAIL` (defaults `noreply@learninghaven.com`), `WHATSAPP_*`, `MSG91_*`, `CRON_SECRET`, `SCHEDULER_MINUTES`, `JUDGE0_*` = **UNSET**.
  - `apps/campus-api/.env`: `RESEND_API_KEY`, `RESEND_FROM_EMAIL` (defaults `noreply@forge.dev`), `CRON_SECRET`, `SCHEDULER_MINUTES`, `WHATSAPP_*`, `MSG91_*`, `JUDGE0_*` = **ALL UNSET**.
  - No GitHub Actions / infra cron calls `/campus/internal/scheduler` or `/api/cron/*`.
- **Empty / fake notification handlers:** `apps/api/src/workers/email.worker.ts` is literally `export {};`. `POST /api/admin/communication/send` returns `501 NOT_IMPLEMENTED`. `ApprenticeshipAdminService.broadcastNotification` only inserts into `apprenticeship_events` and returns `{ recipients: 0 }`.
- **Uncommitted migrations (`20261226000001..003`):**
  - S0: blocks destructive deletes on `test_attempts`/evidence/`test_questions`, stops leaking answer keys in `campus.audit_log`, revokes direct writes on `test_attempts` & `proctoring_events`.
  - S1: adds immutable `public.test_attempt_questions` snapshot table, `receipt_code`/`receipt_hash`, composite `(attempt_id, org_id)` FKs, `FORCE RLS`, fixes `campus.is_drive_eligible` (`org_is_active` + `bm.org_id = d.org_id`) and `campus.is_assignment_target` (`m.role = 'student'`).
  - S2: adds `module.analytics`, `module.placement`, `module.notifications` kill switches + `campus.org_module_settings`. `requireOrgModule('analytics')` & `requireOrgModule('placement')` enforced in `apps/campus-api/src/app.ts` and nav-gated in `apps/campus/src/components/Layout.tsx`. `module.notifications` is NOT wired into `me.ts` or `notify.ts`.
- **Snapshot mismatch bug in analytics:** `apps/campus-api/src/routes/analytics.ts` uses live `analysisQuestions(data.a.test_id)` instead of immutable `public.test_attempt_questions` snapshot (added in S1).

---

## PART J — ANALYTICS AND PERFORMANCE INTELLIGENCE

### J1. Student analytics
- **J1.01 Total assessments attempted** — `[~]`
  - Evidence: Staff: `campus-api/src/routes/analytics.ts` (`GET /orgs/:orgId/analytics/students` `taken`, `/students/:studentId` `tests`), UI `apps/campus/src/pages/StudentReport.tsx`. Learner: `apps/api/src/modules/auth/services/readiness.service.ts` (`GET /users/me/readiness` counts `test_attempts` w/ `assignment_id is null` + `mock_test_attempts` over 180d), UI `apps/web/src/features/dashboard/ReadinessCard.tsx` (on `ProfilePage.tsx:406`). `MyCollegePage.tsx` counts loaded completed college tests locally. Perm: `reports.view` / RLS. Tests: `campus.integration.test.ts` (C2b), `readiness.test.ts` (pure unit).
  - Missing: No unified total across college + test-series + mock tests (`ReadinessService` intentionally excludes college tests).
- **J1.02 Average score** — `[~]`
  - Evidence: Staff: `analytics.ts` (`averagePercent` of closed tests in window `days`, or up to 100 tests on student detail), `StudentReport.tsx`, `Insights.tsx`. Learner: `ReadinessService` (180d non-campus avg), `AssessmentPerformance.tsx` (avg of last 6 items only, mixing campus+series+mock), `MyCollegePage.tsx` (released college tests only).
  - Missing/Bugs: Unweighted percent avg only; `readiness.service.ts:172` coerces null `pct` to `0` if `n > 0`; no unified learner average across all assessments.
- **J1.03 Subject-wise performance** — `[ ]`
  - Evidence: No `subject` column/entity on `tests`, `testseries_questions`, or analytics endpoints.
  - Missing: Entire feature (only free-text `tags` & `topic`).
- **J1.04 Topic-wise performance** — `[~]`
  - Evidence: Staff: `packages/assessment-core/src/analytics.ts` (`tags`, `studentTags`), `analytics.ts` (`topics` on student report + `?format=csv` topic-wise marks on `/analytics/assignments/:id`), `StudentReport.tsx` (`BarList`). Learner: `users.service.ts` `getProgress`/`getSkillRadar` (`GET /users/me/progress`, `/users/analytics/radar`) cover **coding problems** (`problems.topic`), not exams. Perm: `reports.view` / `reports.export`. Tests: `analytics.test.ts`, `campus.integration.test.ts`.
  - Missing/Bugs: No learner-facing exam topic breakdown in `CampusResultPage.tsx` or `CBTTestPage.tsx`; `analytics.ts` reads live questions instead of S1 snapshot; merges `tags` and lowercased `topic` into one bucket.
- **J1.05 Accuracy percentage** — `[ ]`
  - Evidence: Neither `analytics.ts`, `readiness.service.ts`, `insights.service.ts`, `CampusResultPage.tsx`, nor `CBTTestPage.tsx` computes `correct / attempted`. UI shows raw `Correct`/`Wrong`/`Skipped` counts only.
  - Missing: Per-student accuracy % metric in API and UI.
- **J1.06 Completion time** — `[~]`
  - Evidence: `test_attempts` & `mock_test_attempts` store `started_at`/`submitted_at`; `submissions.time_spent_seconds` stored (practice problems, client-supplied). Only used in `assignments.ts` `/integrity` (`fastFinishers` outlier check).
  - Missing/Bugs: Not surfaced in `StudentReport.tsx`, `Insights.tsx`, `CampusResultPage.tsx`, `CBTTestPage.tsx`, `AssignmentResults.tsx`, or `Analysis.tsx`; no per-question timing; `validators.ts` allows arbitrary client `time_spent_seconds >= 0`.
- **J1.07 Improvement over time** — `[~]`
  - Evidence: `public.readiness_snapshots` (`20261102000001_readiness_snapshots.sql`, RLS test `readiness.sql`), `ReadinessService.get()` returns 84d history, `ReadinessCard.tsx` renders weekly SVG sparkline + delta. `UsersService.getWeeklyProgress` compares this week vs last week solved coding problems. `assessRisk()` flags falling scores (`last[2] < last[0] - 15`).
  - Missing: No assessment score trend chart per student in `StudentReport.tsx` or web dashboard; snapshots only written on GET `/users/me/readiness` (no background job).
- **J1.08 Coding success rate** — `[ ]`
  - Evidence: Only static `problems.acceptance_rate` (`problems.service.ts`) and per-question `testsPassed/testsTotal` (`CampusResultPage.tsx`) exist. `problem_submissions` stores verdicts without aggregating user pass rate.
  - Missing: Per-student coding success/acceptance rate API & UI.
- **J1.09 Strength identification** — `[~]`
  - Evidence: `StudentReport.tsx` renders "Strengths and gaps by topic" `BarList` (weakest first). `TopicsPage.tsx:703` uses `useRoadmap().strongAreas` (coding practice knowledgeGraph).
  - Missing: Explicit assessment strength thresholds/labels from backend analytics.
- **J1.10 Weakness identification** — `[~]`
  - Evidence: `ReadinessService` computes `weakTopics` (up to 5 public coding topics w/ `solved/total < 0.3`), shown in `ReadinessCard.tsx`. `StudentReport.tsx` & `Analysis.tsx` sort topics weakest first. `TopicsPage.tsx` shows `weakAreas`.
  - Missing: Learner-facing weak-topic identification from exams/tests.
- **J1.11 Academic risk indicators** — `[~]`
  - Evidence: `packages/assessment-core/src/analytics.ts` `assessRisk()` (avg <40/+3 or <55/+1, missed >=2/+2 or 1/+1, falling last 3/+1, overdue courses/+1, malpractice/+2 -> high/medium/low + reasons). API: `analytics.ts` `/students` & `/students/:id`. UI: `Insights.tsx` (risk filter pills), `StudentReport.tsx`. Perm: `reports.view`. Tests: `analytics.test.ts`, `campus.integration.test.ts`.
  - Missing/Bugs: Excludes CGPA/backlogs and attendance; no automated alert/notification on risk transition; `StudentReport` limits history to 100 latest tests.
- **J1.12 Attendance-performance correlation** — `[ ]`
  - Evidence: Zero attendance tables, columns, APIs, or UI in codebase.
  - Missing: Entire feature.
- **J1.13 Placement readiness score** — `[~]`
  - Evidence: `apps/api/src/modules/auth/services/readiness.service.ts` (`GET /users/me/readiness`), DB `public.readiness_snapshots` (`20261102000001_readiness_snapshots.sql`), UI `ReadinessCard.tsx` (`ProfilePage.tsx:406`; NOT mounted on `Index.tsx`). Weights: practice 30 / assessments 20 / learning 15 / projects 15 / profile 10 / consistency 10. Tests: `readiness.test.ts`, `readiness.sql`.
  - Missing/Bugs: Excludes college tests; unavailable to college staff in `apps/campus` (`Insights`/`StudentReport`/`Placements`); no aptitude/communication sub-scores; null `pct` coerced to `0` bug at line 172.

### J2. Faculty analytics
- **J2.01 Class average** — `[x]`
  - Evidence: `assignments.ts` (`GET /:id/results` `summary.averagePercent`), `analytics.ts` (`GET /assignments/:id` `summary.average` & `median`, `GET /overview`). UI: `AssignmentResults.tsx`, `Analysis.tsx`, `Insights.tsx`. Perm: `reports.view` + RLS. Tests: `campus.integration.test.ts`.
  - Caveat: Best submitted attempt only; excludes non-attempters; live questions read on analysis route.
- **J2.02 Highest marks** — `[x]`
  - Evidence: `assignments.ts` (`summary.highestPercent`), `analytics.ts` (`summary.highest`). UI: `AssignmentResults.tsx`, `Analysis.tsx`. Perm: `reports.view`. Caveat: Percentage only, not raw marks.
- **J2.03 Lowest marks** — `[x]`
  - Evidence: `assignments.ts` (`summary.lowestPercent`), `analytics.ts` (`summary.lowest`). UI: `AssignmentResults.tsx`, `Analysis.tsx`. Perm: `reports.view`. Caveat: Percentage only, not raw marks.
- **J2.04 Student participation** — `[x]`
  - Evidence: `assignments.ts` (`assigned`/`submitted`/`notAttempted`), `analytics.ts` (`participation` % on assignment & overview rollups). UI: `AssignmentResults.tsx`, `Analysis.tsx`, `Insights.tsx`, `Overview.tsx`. Perm: `reports.view`. Tests: `campus.integration.test.ts`.
- **J2.05 Question difficulty** — `[x]`
  - Evidence: `packages/assessment-core/src/analytics.ts` (`difficulty = correct / dealt`, pool-aware), `analytics.ts` flags (`<0.2`, `>0.9`), UI `Analysis.tsx` ("Correct %"). Tests: `analytics.test.ts`, `campus.integration.test.ts`.
  - Caveat: Uses live `analysisQuestions` instead of S1 snapshot; pending descriptive/coding count against difficulty.
- **J2.06 Question accuracy** — `[~]`
  - Evidence: `analytics.ts` returns `dealt`, `attempted`, `correct`, `difficulty` (`correct/dealt`), and `averageMarks`. `Analysis.tsx` displays `Correct` (`correct/dealt`) and `Answered` (`attempted/dealt`).
  - Missing: Conditional accuracy `correct / attempted` (excluding omissions) not calculated; `averageMarks` returned by API is not rendered in UI.
- **J2.07 Weak student identification** — `[x]`
  - Evidence: `analytics.ts` (`GET /students` + `assessRisk()`), UI `Insights.tsx` (risk filter, sorted high-risk first, explainable reasons), `StudentReport.tsx`, CSV export (`reports.export`). Tests: `analytics.test.ts`, `campus.integration.test.ts`.
- **J2.08 Evaluation turnaround time** — `[ ]`
  - Evidence: No `graded_at` / turnaround calculation or display anywhere (`campus.attempt_adjustments` logs `grade` timestamps only).
  - Missing: Entire feature.
- **J2.09 Assessment completion rate** — `[x]`
  - Evidence: `assignments.ts` (`submitted/assigned`), `analytics.ts` (`participation`), `Overview.tsx` progress bar, `AssignmentResults.tsx`, `Analysis.tsx`, `Insights.tsx`. Perm: `reports.view`.

### J3. Institutional analytics
- **J3.01 Department comparisons** — `[~]`
  - Evidence: `analytics.ts` `GET /overview` returns `byDepartment` (`students`, `averagePercent`, `participation`, `atRisk`, `coursesCompleted/Assigned`), rendered in `Insights.tsx` `RollupTable`. Perm: `reports.view` + `requireOrgModule('analytics')`. Tests: `campus.integration.test.ts`.
  - Missing: Flat `m.department_id` grouping (no hierarchy rollup from child branches to parent department/school), no comparison chart, no CSV export.
- **J3.02 Branch comparisons** — `[ ]`
  - Evidence: `campus.departments` supports `kind = 'branch'` (`20261018000001_campus_structure.sql`), but `analytics.ts` never separates, filters, or compares branches vs schools/departments.
  - Missing: Branch-specific comparison & rollup.
- **J3.03 Semester comparisons** — `[ ]`
  - Evidence: No `semester` column on `batches`, `sections`, `org_memberships`, or `assignments`; `analytics.ts` has monthly trends only.
  - Missing: Entire feature.
- **J3.04 Course outcome attainment** — `[ ]`
  - Evidence: Zero CO/PO tables, mappings, APIs, or UI (only mentioned in `packages/assessment-core/src/modules.ts` description).
  - Missing: Entire feature.
- **J3.05 Examination participation** — `[x]`
  - Evidence: `analytics.ts` `GET /overview?months=3|6|12` (1–24 allowed) computes monthly/batch/dept `assigned`, `submitted`, `participation` % across closed published tests. UI: `Insights.tsx` `ColumnChart` + `RollupTable`. Tests: `campus.integration.test.ts`.
- **J3.06 Pass percentage** — `[ ]`
  - Evidence: No passing-marks column on `public.tests` or `campus.assignments`; no pass % in `analytics.ts` or `Insights.tsx`. (Only `chapterQuiz.ts` has `QUIZ_PASS_PERCENT = 66` and `build-haven` has stage `pass_rate`.)
  - Missing: Institutional exam pass percentage.
- **J3.07 Grade distribution** — `[~]`
  - Evidence: 10-point score histogram (`0–10`..`90–100`) per assignment in `assessment-core/analytics.ts` (`distribution`) & `Analysis.tsx` `ColumnChart`.
  - Missing: Letter-grade bands (A+/A/B/C/F) and college-wide grade distribution.
- **J3.08 Placement readiness** — `[ ]`
  - Evidence: `campus-api` (`analytics.ts`, `drives.ts`) and `apps/campus` (`Insights.tsx`, `Placements.tsx`) have zero readiness scores/distributions. (`apps/api` `ReadinessService` is learner-only.)
  - Missing: Institutional placement readiness analytics.
- **J3.09 Backlog statistics** — `[ ]`
  - Evidence: `campus.org_memberships.active_backlogs` is stored for eligibility/CSV export only; no aggregation/counts/stats in `analytics.ts`, `Insights.tsx`, or `Overview.tsx`.
  - Missing: Entire feature.
- **J3.10 Student progression** — `[ ]`
  - Evidence: No SGPA/CGPA history, semester progression, or cohort promotion tracking (`batches.graduation_year` static only).
  - Missing: Entire feature.
- **J3.11 Academic performance trends** — `[~]`
  - Evidence: `analytics.ts` `GET /overview` monthly series (`averagePercent`, `participation`), rendered in `Insights.tsx` (`ColumnChart`, 3/6/12 months).
  - Missing: No per-batch/per-department time trends, no CGPA/semester/pass-rate trends, no CSV export.

### J4. Question psychometrics
- **J4.01 Difficulty index** — `[x]`
  - Evidence: `packages/assessment-core/src/analytics.ts:86` (`correct / dealt`, rounded 2 dp, pool-aware), `analytics.ts`, `Analysis.tsx`. Tests: `analytics.test.ts`, `campus.integration.test.ts`.
  - Caveat: Reads live `analysisQuestions` instead of S1 snapshot.
- **J4.02 Discrimination index** — `[x]`
  - Evidence: `packages/assessment-core/src/analytics.ts:87` (top 27% − bottom 27%, requires ≥4 attempts), plain-language flag in `analytics.ts`, UI "Separation" in `Analysis.tsx`. Tests: `analytics.test.ts`.
  - Caveat: No tie-breaking rule on the 27% cutoff; includes pending manually-graded questions in ranking.
- **J4.03 Facility index** — `[~]`
  - Evidence: Classic `p = correct / dealt` matches difficulty index in `assessment-core/analytics.ts:86`, and `averageMarks` is returned.
  - Missing: Not labeled as facility index or computed as `averageMarks / marks` (0–100% partial-credit facility) for coding/descriptive items.
- **J4.04 Distractor analysis** — `[~]`
  - Evidence: `assessment-core/analytics.ts:71,81` computes `optionPicks` for mcq/msq/tf; `Analysis.tsx` shows counts per option + correct marker.
  - Missing: Pick percentages, distractor discrimination/point-biserial, and non-functioning distractor flags.
- **J4.05 Average response time** — `[ ]`
  - Evidence: No per-question timing recorded in `test_attempts.answers` or DB; not computed in `analytics.ts`.
  - Missing: Entire feature.
- **J4.06 Omission rate** — `[~]`
  - Evidence: Raw `attempted` and `dealt` returned (`analytics.ts`) and rendered as `attempted/dealt` (`Analysis.tsx`).
  - Missing: Omission rate percentage `(dealt - attempted) / dealt` not computed, returned, or flagged.
- **J4.07 Question reliability** — `[ ]`
  - Evidence: No point-biserial / item-total correlation / alpha-if-deleted / IRT calculation anywhere.
  - Missing: Entire feature.
- **J4.08 Exam reliability** — `[ ]`
  - Evidence: No Cronbach's alpha, KR-20/KR-21, split-half, or SEM anywhere in code (only manifest description in `modules.ts`).
  - Missing: Entire feature.
- **J4.09 Question performance history** — `[ ]`
  - Evidence: Analytics runs per single assignment only; no cross-assignment/cohort aggregation per `question_id`.
  - Missing: Entire feature.
- **J4.10 Poor-quality question identification** — `[~]`
  - Evidence: `analytics.ts:106-111` flags `discrimination < 0`, `difficulty < 0.2`, `difficulty > 0.9`, `discrimination < 0.1` with plain-language warnings; rendered in `Analysis.tsx`.
  - Missing: No summary/filter of flagged items, no distractor/omission/reliability flags, no quarantine/review workflow.

---

## PART K — PLACEMENT AND EMPLOYABILITY ASSESSMENTS

### K1. Placement test builder
- **K1.01 Quantitative aptitude** — `[~]`
  - Evidence: Generic test builder (`apps/campus-api/src/routes/tests.ts`, `apps/campus/src/pages/TestEditor.tsx`) supports MCQ/MSQ/TF/NAT/FIB + sections + pools + CSV import. `content/drafts/build_aptitude.py` generates **unpublished draft SQL** (`import_aptitude.sql`, NOT a migration) with 221 Quantitative MCQs across 14 topics.
  - Missing: Not migrated/seeded into DB; no quantitative builder/generator UI.
- **K1.02 Logical reasoning** — `[~]`
  - Evidence: Generic builder + 150 unpublished draft Logical Reasoning MCQs across 9 topics in `content/drafts/build_aptitude.py` / `import_aptitude.sql` (not migrated/seeded).
  - Missing: Not seeded via migrations; no reasoning preset/UI.
- **K1.03 Verbal ability** — `[~]`
  - Evidence: Generic builder + 43 unpublished draft Verbal Ability MCQs in `content/drafts/aptitude_verbal.py` / `import_aptitude.sql` (not migrated/seeded). DB has `question_groups` for passages (`20260906000001_testseries_core.sql`).
  - Missing: No reading-comprehension passage creation UI in `TestEditor.tsx`; drafts not seeded.
- **K1.04 English communication** — `[ ]`
  - Evidence: No audio/speaking/listening/pronunciation/grammar evaluation engine anywhere.
  - Missing: Entire feature.
- **K1.05 Data interpretation** — `[ ]`
  - Evidence: No chart/table/image DI builder or upload in `TestEditor.tsx`, no `question_groups` UI, and zero DI questions in `content/drafts/aptitude.json`.
  - Missing: Entire feature.
- **K1.06 Programming fundamentals** — `[~]`
  - Evidence: `coding` question type (Python/Java/C++/JS, starter code, sample/hidden tests) & MCQs in `tests.ts`/`TestEditor.tsx`; `apps/api/data/chapters/phase1_ch_001..008`.
  - Missing: `JUDGE0_URL` unset in `apps/campus-api/.env` (prod marks coding answers pending); no pre-built placement test templates.
- **K1.07 Technical MCQs** — `[~]`
  - Evidence: Buildable via `mcq`/`msq`/`tf` + negative marks + tags + CSV import in `TestEditor.tsx`/`tests.ts`.
  - Missing: No pre-seeded technical MCQ bank/categories.
- **K1.08 DSA assessments** — `[~]`
  - Evidence: `coding` type works end-to-end with Judge0/local-dev runner, partial marks, sample run (`attempts.ts`, `packages/judge`), plus practice problems & `content/drafts/build_problems.py`.
  - Missing: `JUDGE0_URL` unset in `apps/campus-api/.env`; no complexity/memory scoring; no pre-built DSA placement test; coding disallowed in practice `test_series`.
- **K1.09 SQL assessments** — `[ ]`
  - Evidence: `JUDGED_LANGUAGES` / `TestEditor.tsx` only support `python`, `java`, `cpp`, `javascript`. No SQL sandbox (explicitly deferred in `modules.ts`).
  - Missing: Entire feature.
- **K1.10 Computer science fundamentals** — `[~]`
  - Evidence: Manually authorable via MCQ/MSQ/TF/FIB/descriptive in `TestEditor.tsx`.
  - Missing: Zero pre-built OS/DBMS/CN/OOP question banks, categories, or templates.
- **K1.11 Essay writing** — `[~]`
  - Evidence: `descriptive` question type in `tests.ts`, `TestEditor.tsx`, `attempts.ts`, `Marking.tsx`, `CampusExamPage.tsx`: supports `max_words` (enforced server-side), evaluator `rubric`, blind marking, manual marks + comments. Tests: `campus.integration.test.ts` (lines 1014–1077).
  - Missing: No automated grammar/essay scoring or prompt templates; disallowed in practice `test_series`.
- **K1.12 Communication assessments** — `[ ]`
  - Evidence: No audio/video recording, STT, fluency scoring, or role-play module anywhere.
  - Missing: Entire feature.
- **K1.13 Technical interviews** — `[ ]`
  - Evidence: No interview room, live coding pair view, or interviewer scorecard (`campus.drive_rounds.kind = 'interview'` is a schedule label only).
  - Missing: Entire feature.

### K2. Placement templates
- **K2.01 TCS NQT-style mock tests** — `[ ]`
  - Evidence: Zero templates/seeds in code or migrations. Only UI placeholder hints (`TestEditor.tsx:547` `tcs-2025`, `Content.tsx:172` `"TCS NQT mocks"`, comment in `sections.ts:1`).
- **K2.02 Infosys-style mock tests** — `[ ]` — Zero occurrences in `apps/`, `packages/`, `content/`.
- **K2.03 Wipro-style mock tests** — `[ ]` — Zero occurrences in `apps/`, `packages/`, `content/`.
- **K2.04 Cognizant-style mock tests** — `[ ]` — Zero occurrences in `apps/`, `packages/`, `content/`.
- **K2.05 Accenture-style mock tests** — `[ ]` — Zero occurrences in `apps/`, `packages/`, `content/`.
- **K2.06 Product-company mock assessments** — `[ ]` — Zero templates (only copy strings in `Onboarding.tsx`, `GoalsAndStudy.tsx`, roadmap JSON).
- **K2.07 Service-company mock assessments** — `[ ]` — Zero templates (`content/drafts/build_aptitude.py` builds 8 generic unpublished `Placement Aptitude Mock 1..8` drafts only).
- **K2.08 Custom employer assessments** — `[~]`
  - Evidence: Colleges can author custom tests (`tests.ts`, `TestEditor.tsx`) with timed sections/pools/paper versions/eligibility and link them to drive rounds; `test_shares` lets other colleges assign/copy shared tests.
  - Missing: No reusable template library or clone-own-test endpoint (`POST /:testId/copy` rejects own tests, allows shared only); `/placement-templates` endpoint listed in `modules.ts` does not exist.

### K3. Placement drives
- **K3.01 Create placement drive** — `[x]`
  - Evidence: `campus.placement_drives` (`20261022000001_campus_drives.sql`) w/ RLS (`placements.manage`) + audit trigger. API: `POST/GET/PATCH /orgs/:orgId/drives` (`drives.ts`, gated by `requireOrgModule('placement')`). UI: `Placements.tsx` (`NewDrive`). Tests: `campus_drives.sql`, `campus.integration.test.ts`.
  - Caveat: No hard delete endpoint (archive via status only).
- **K3.02 Employer information** — `[~]`
  - Evidence: Inline fields on `placement_drives`: `company`, `role_title`, `description`, `job_type`, `ctc`, `location`, `apply_by`.
  - Missing: No reusable employer/company entity, logo, recruiter contacts, or employer portal.
- **K3.03 Eligibility criteria** — `[~]`
  - Evidence: `eligibility` JSONB (`minCgpa`, `maxBacklogs`, `minTenth`, `minTwelfth`, `departmentIds`) enforced in `campus.meets_eligibility`/`is_drive_eligible`/`drive_students` (S1 migration `20261226000002` fixes `org_is_active` & `bm.org_id = d.org_id`). Tests: `campus_drives.sql`, `campus.integration.test.ts`.
  - **Bug:** Unlike `assignments.ts` (which calls `withSubUnits`), `drives.ts` does NOT expand parent school/department IDs into child departments/branches, so choosing a parent unit excludes students assigned to child branches. Also `DriveDetail` UI has no edit-eligibility form post-creation.
- **K3.04 Batch selection** — `[x]`
  - Evidence: `batch_ids uuid[]` on `placement_drives` (empty = all), checkboxes in `NewDrive` (`Placements.tsx`), enforced by `is_drive_eligible`/`drive_students` (cross-org `batch_members` join bug fixed in uncommitted S1). Tests: `campus_drives.sql`, `campus.integration.test.ts`.
  - Caveat: No UI to edit `batchIds` after creation.
- **K3.05 Student registration** — `[x]`
  - Evidence: `campus.drive_registrations` w/ RLS (`can_register_drive`), API `GET /my/drives`, `POST /my/drives/:id/apply|withdraw` (`student.ts`/`drives.ts`), UI `CollegeDrivesPage.tsx` + `DrivesTeaser.tsx`. Tests: `campus_drives.sql`, `campus.integration.test.ts`.
- **K3.06 Pre-screening assessments** — `[~]`
  - Evidence: `campus.drive_rounds` links `assignment_id` when `kind = 'test'`; `CollegeDrivesPage.tsx` shows "Open test" button for registered/shortlisted students; `Placements.tsx` links to assignment results.
  - Missing: No auto-sync of drive eligibility/registrants to linked assignment, no cutoff-based auto-shortlisting, no validation that assignment matches drive batch/eligibility.
- **K3.07 Coding rounds** — `[~]`
  - Evidence: Linkable indirectly as a `test` round containing coding questions.
  - Missing: No `coding` round kind enum (`test|interview|group_discussion|other`), no coding submission/leaderboard view inside drive, `JUDGE0_URL` unset in `apps/campus-api/.env`.
- **K3.08 Technical rounds** — `[~]`
  - Evidence: `drive_rounds.kind` supports `'interview'`, `'group_discussion'`, `'other'` with `name` & `scheduled_at`.
  - Missing: No panel assignment, rubric, notes, or technical round scorecard.
- **K3.09 Shortlisting** — `[x]`
  - Evidence: `POST /orgs/:orgId/drives/:driveId/decisions` updates `registered|shortlisted|selected|rejected`, sends `drive_update` notification, audit-logged. Bulk checkbox toolbar in `Placements.tsx`. Tests: `campus_drives.sql`, `campus.integration.test.ts`.
  - **Bug/Caveat:** `dedupeKey: drive:${driveId}:${b.status}` suppresses re-notification if an applicant is reverted and moved to that same status again; no UI field for optional `note`; drive-wide only (not per-round).
- **K3.10 Interview scheduling** — `[~]`
  - Evidence: Only single `drive_rounds.scheduled_at` timestamp per round.
  - Missing: No per-candidate interview slots, panelists, room/meeting URLs, conflict checks, calendar invites, or interview-slot notifications.
- **K3.11 Round-wise scores** — `[ ]`
  - Evidence: No `round_scores` table, API, or UI; `drive_registrations` has only single drive-level `status`/`note`; doesn't pull scores from linked `assignment_id`.
  - Missing: Entire feature.
- **K3.12 Interview outcomes** — `[~]`
  - Evidence: Drive-level status (`selected`/`rejected`/`shortlisted`) + DB `note` column on `drive_registrations`.
  - Missing: No UI to write/read `note`, no per-round outcomes/ratings/feedback, no offer details.
- **K3.13 Placement history** — `[~]`
  - Evidence: Past/closed drives remain queryable in `placement_drives` (audit log keeps status changes).
  - Missing: `GET /drives` hides `archived` drives (no archive UI); no student placement history view on `StudentReport.tsx`; no placement-year summary report.
- **K3.14 Employer reports** — `[ ]`
  - Evidence: Only raw applicants CSV (`GET /drives/:id/students?format=csv`) exists.
  - Missing: No employer dashboard/funnel/PDF/department-selection report or shareable employer pack.
- **K3.15 Shortlisted candidate exports** — `[~]`
  - Evidence: `GET /orgs/:orgId/drives/:driveId/students?format=csv` (perm `reports.export`, logged via `logExport`, includes CGPA/Backlogs for `records.view`). UI: "Applicants CSV" in `Placements.tsx`.
  - Missing: No `?status=shortlisted` filter (exports all non-withdrawn applicants), no test scores/resume links in CSV, no XLSX/PDF export.

### K4. Placement readiness
- **K4.01 Aptitude score** — `[ ]`
  - Evidence: `ReadinessService` bundles all non-campus `test_attempts` + `mock_test_attempts` into one `assessments` bucket; no aptitude-specific score exists.
  - Missing: Entire feature.
- **K4.02 Coding proficiency** — `[~]`
  - Evidence: `ReadinessService` `practice` part (30% weight: `easy*1 + medium*2.5 + hard*4` / 120 × 80 + topic coverage × 20), shown in `ReadinessCard.tsx`.
  - Missing: Excludes Campus coding exam scores and submission accuracy/efficiency metrics.
- **K4.03 DSA proficiency** — `[~]`
  - Evidence: Proxied via `practice` (Forge public library) & `users.service.ts` `getProgress`/`getSkillRadar`, not separated from non-DSA problems as a dedicated DSA proficiency score.
- **K4.04 Technical knowledge** — `[~]`
  - Evidence: Proxied across `assessments` (20%), `learning` (15% chapters), `projects` (15% builds) in `ReadinessService`; no dedicated technical-knowledge / CS-fundamentals score.
- **K4.05 Communication score** — `[ ]`
  - Evidence: Zero communication score/inputs anywhere in `ReadinessService` or `campus-api`.
- **K4.06 Subject proficiency** — `[ ]`
  - Evidence: No subject taxonomy or per-subject proficiency score (only problem `topic` / exam `tags`).
- **K4.07 Company-specific readiness** — `[ ]`
  - Evidence: Zero company benchmarks/readiness profiles anywhere in code.
- **K4.08 Historical improvement** — `[~]`
  - Evidence: `public.readiness_snapshots` stores daily `score` + `parts` JSONB; `ReadinessService.get()` returns 84d history; `ReadinessCard.tsx` draws overall weekly sparkline + delta.
  - Missing: Snapshots written only on GET (no cron job); per-part history stored in JSONB is not returned or charted.
- **K4.09 Student readiness reports** — `[~]`
  - Evidence: Learner `ReadinessCard.tsx` (on `ProfilePage.tsx:406` only; not on `Index.tsx`).
  - Missing: No downloadable/printable report; zero faculty/TPO access to learner readiness reports in `apps/campus` / `campus-api`.

---

## PART L — NOTIFICATIONS AND COMMUNICATION

- **L1.01 In-app notifications** — `[x]`
  - Evidence: `public.notifications` (`20261021000001_notifications.sql`, expanded to 13 kinds in `20261101000001_college_community.sql`) w/ RLS + column-level `grant update (read_at)`. API: `campus-api/src/routes/me.ts` (`GET /me/notifications`, `POST /me/notifications/read`), `notify.ts`. UI: `apps/web/src/features/campus/NotificationBell.tsx` mounted in `AppLayout.tsx:977,1341` (60s polling). Tests: `notifications.sql`, `campus.integration.test.ts`.
  - Caveat: `apps/campus` staff portal has no `NotificationBell`; `apps/api` has no inbox routes; capped at 50 rows w/ no pagination.
- **L1.02 Email notifications** — `[~]`
  - Evidence: (1) `campus-api/src/services/notify.ts` `sendPendingEmails()` (Resend REST API, instant or daily digest, honors `email_enabled`, tested w/ mocked `fetch` in `campus.integration.test.ts`). **Unconfigured** in `apps/campus-api/.env` (`RESEND_API_KEY`, `CRON_SECRET`, `SCHEDULER_MINUTES` unset; default From `noreply@forge.dev`). (2) `apps/api/src/modules/communication/services/email.service.ts` (Resend SDK; `RESEND_API_KEY` **SET** in `apps/api/.env`, default From `noreply@learninghaven.com`), called by apprenticeship welcome, project passed (`verification.worker.ts`), certificate email, and admin test email (`operations.ts`). `apps/api/src/workers/email.worker.ts` is an empty stub (`export {};`).
  - Missing/Bugs: Campus email delivery & scheduler unconfigured; no retry/backoff, fetch timeout, or `List-Unsubscribe` header; no live delivery tests.
- **L1.03 SMS notifications** — `[ ]`
  - Evidence: Only login **phone OTP** via MSG91 exists (`apps/api/src/modules/auth/controllers/auth-phone.controller.ts`); `MSG91_API_KEY`/`MSG91_TEMPLATE_ID` unset in `.env` and omitted from `.env.example`.
  - Missing: Zero general SMS notification system (exams/placements/reminders).
- **L1.04 WhatsApp notifications** — `[!]`
  - Evidence: `apps/api/src/modules/communication/{routes/whatsapp.ts, controllers/whatsapp.controller.ts, services/whatsapp.service.ts}` + cron endpoints `/api/cron/whatsapp-morning|jobs|checkin`, mounted at `/api/whatsapp`. Webhook HMAC `X-Hub-Signature-256` & verify token fail closed (good security hardening in uncommitted diff).
  - **Bugs / Blockers:**
    1. All `WHATSAPP_*` and `CRON_SECRET` env vars are **UNSET** in `apps/api/.env` (`WA_API_URL` defaults to `''`).
    2. Schema mismatch bugs in `whatsapp.service.ts`: queries nonexistent `users.phone_number`, `users.whatsapp_notifications`, `users.current_streak` (actual columns in `public_schema_2026-10-08.sql`: `phone`, `streak`; no `whatsapp_notifications`).
    3. Queries nonexistent `user_chapter_progress.completed` (actual: `status = 'COMPLETED'`), and `/progress` uses `{ count: 'exact', head: true }` then reads `progress?.length || 0` (always `0`!).
    4. Hardcodes legacy `https://dsaos.app` / `"DSA OS"` branding.
    5. `cron.ts` returns `200` before `await WhatsAppService.send*()` completes; zero Campus exam/placement support; zero tests.
- **L1.05 Examination announcements** — `[~]`
  - Evidence: `notifyAssignmentPublished` notifies students on assignment publish (`assignments.ts`). Global banner announcements exist via `public.announcements` (`admin/routes/control.ts`, `SystemStatus.tsx`) but don't write to `public.notifications`.
  - Missing: No college-level freeform announcement composer/route (`/orgs/:orgId/announcements` in `modules.ts` manifest only); nothing ever sends `kind = 'announcement'`.
- **L1.06 Exam reminders** — `[~]`
  - Evidence: `runScheduler()` (`campus-api/src/services/notify.ts:100-113`) sends `test_closing` once (deduped) for open tests closing within 24h to students without a completed attempt. Integration-tested.
  - Missing: No "exam starts soon" reminder, no configurable cadence, and scheduler is **not configured** in `apps/campus-api/.env` (`SCHEDULER_MINUTES` & `CRON_SECRET` unset; no cron config in repo).
- **L1.07 Faculty reminders** — `[ ]`
  - Evidence: Zero reminders sent to faculty, evaluators, or invigilators (no pending-marking, exam-start, or duty reminders).
- **L1.08 Schedule change notifications** — `[ ]`
  - Evidence: `PATCH /orgs/:orgId/assignments/:id` (`assignments.ts:116-148`) changes `opensAt`/`closesAt`/`eligibility` with **zero notifications** sent; `PATCH /drives/:id` (`applyBy`) and `drive_rounds` mutations also send none.
- **L1.09 Admit card notifications** — `[ ]`
  - Evidence: No admit card / hall ticket feature or notification exists anywhere.
- **L1.10 Examination start notifications** — `[ ]`
  - Evidence: Only publish-time (`test_assigned`) and 24h-before-close (`test_closing`) fire; nothing fires when `opens_at` arrives.
- **L1.11 Submission confirmation** — `[ ]`
  - Evidence: S1 adds `receipt_code`/`receipt_hash` returned in HTTP response (`attempts.ts`), but no in-app notification or confirmation email is created/sent on submit.
- **L1.12 Result publication notification** — `[~]`
  - Evidence: `notifyResultsReleased` fires immediately on manual release (`PATCH /assignments/:id` `releaseResults: true`), and `runScheduler()` creates `result_released` for `after_close` & `manual` within 7 days. Integration-tested.
  - Missing/Bugs: `result_release = 'immediately'` is NOT handled in `finalize()` or `runScheduler()`; `after_close` & email depend on unconfigured scheduler/`RESEND_API_KEY` in `apps/campus-api/.env`.
- **L1.13 Re-evaluation deadline reminders** — `[ ]`
  - Evidence: No re-evaluation/objection workflow, deadline, or reminder exists anywhere (only evaluator feedback notifications exist on manual re-marking).
- **L1.14 Placement drive announcements** — `[x]`
  - Evidence: `drives.ts` `announce()` sends `drive_announced` to eligible students on open; `decisions` sends `drive_update`; `runScheduler()` sends 24h `apply_by` reminder (`drive_update`) to eligible unregistered students. Tests: `campus.integration.test.ts`.
  - Caveats: `dedupeKey: drive:${driveId}:${b.status}` blocks re-notify after status revert; re-opening won't re-notify; email requires configuring `RESEND_API_KEY` + scheduler in `apps/campus-api/.env`.
- **L1.15 Notification preferences** — `[x]`
  - Evidence: `public.notification_preferences` (RLS owner-only, all 13 kinds allowed post-`20261101000001`). API: `GET/PUT /campus/v1/me/notification-preferences` (`me.ts`). UI: `apps/web/src/pages/settings/NotificationSettingsPage.tsx`. Tests: `notifications.sql`, `campus.integration.test.ts`.
  - Caveat/Doc drift: Migration comment says "In-app notifications always appear", but actual `notify.ts:30` suppresses **in-app insert too** for muted kinds (matching UI copy). No SMS/WhatsApp toggles.
- **L1.16 Notification history** — `[~]`
  - Evidence: `GET /campus/v1/me/notifications` returns latest 50 notifications in `NotificationBell.tsx` popover.
  - Missing: No full history page, pagination, filtering, search, or staff/admin delivery-status log (`emailed_at` DB-only).
- **L1.17 Bulk notifications** — `[!]`
  - Evidence: `CommunicationCenter.tsx` (template CRUD persists to `system_settings`, sandboxed iframe preview) calls `POST /api/admin/communication/send` → **returns `501 NOT_IMPLEMENTED`** (`apps/api/src/modules/admin/routes/admin.ts:675-683`). `apps/admin/src/pages/apprenticeship/NotificationsPage.tsx` calls `POST /api/v1/apprenticeship/admin/notifications/broadcast` → `ApprenticeshipAdminService.broadcastNotification` (`admin.service.ts:221-240`) **fakes success by logging to `apprenticeship_events` and returning `{ recipients: 0 }`** without sending anything.
  - Missing: Real manual bulk dispatch for platform admins and college staff.
- **L1.18 Scheduled notifications** — `[~]`
  - Evidence: `runScheduler()` (`notify.ts`) + `POST /campus/internal/scheduler` (timing-safe `x-cron-secret`) + optional `SCHEDULER_MINUTES` interval (`server.ts:15-20`) runs automated reminders/emails/expired-attempt sweep. Integration-tested.
  - Missing: No staff/admin UI or API to schedule custom notifications for a future timestamp; `SCHEDULER_MINUTES` & `CRON_SECRET` unset in `apps/campus-api/.env`; no repo cron config; `apps/api` WhatsApp cron routes are broken (see L1.04).