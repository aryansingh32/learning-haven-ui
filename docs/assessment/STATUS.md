# Forge Campus Assessment Platform — Single Canonical Status Tracker

**Last updated:** 2026-12-26 (Step 0 consolidation — S0/S1/S2 committed on local branch `feat/assessment-platform` at `070f67d`)
**Base branch:** `feat/living-ember` (`fe96783`) · **Integration branch:** `feat/assessment-platform`
**Companion plan:** [PLAN.md](file:///home/unknown/Desktop/projects/learning-haven-ui/docs/assessment/PLAN.md) · **Audit archive:** [docs/audit_parts/](file:///home/unknown/Desktop/projects/learning-haven-ui/docs/audit_parts/)

> **Single source of truth:** This file replaces all separate audit checklists as the sole tracker. Every unique item from `docs/audit_parts/FULL_AUDIT_REPORT.md` (802 A–N items) is either mapped to an existing ID or added under a new ID (`A6.*`, `B5.*`, `C3.*`, `D5.*`, `E4.*`, `F3.*`, `G9.*`, `H5.*`, `I6.*`, `L3.*`, `M1.*`, `N1.*`–`N4.*`). Zero duplicates.
> **Status rules:** `Built` = database + API + UI (where a user needs one) + executed passing test + zero open Wave 0 bugs. `Partial` = incomplete, broken, missing UI test, or pending a Wave 0/later fix. `Missing` = nothing functional built yet. `Blocked` = requires native client, paid vendor, external account, or owner infra decision (never faked).
> **Verified baseline tests (2026-12-26):** `apps/api/scripts/test-db.sh` **31/31 PASS** · `@repo/campus-api` **110/110 PASS** · `@repo/assessment-core` **109/109 PASS** · `@repo/judge` **29/29 PASS** · `@repo/web` vitest **64/64 PASS** · `tsc` **0 errors** across `api`, `campus-api`, `campus`, `admin` · `@repo/api` Jest **31/35 suites PASS** (4 pre-existing mock-token failures: `entitlements.test.ts`, `banGuard.test.ts`, `referrals.v2.test.ts`, `payments.v2.test.ts` — 294 passed, 7 failed, 8 skipped).

## Summary Counts

| Group | Total | Built | Partial | Missing | Blocked |
|---|---:|---:|---:|---:|---:|
| A. Assessment kinds & institution extensions | 63 | 0 | 36 | 22 | 5 |
| B. Question types & authoring extensions | 54 | 0 | 13 | 26 | 15 |
| C. Question bank & builder extensions | 35 | 1 | 14 | 17 | 3 |
| D. Exam builder & delivery extensions | 60 | 4 | 29 | 27 | 0 |
| E. Exam delivery & operations extensions | 37 | 0 | 14 | 23 | 0 |
| F. Exam operations & fairness extensions | 24 | 0 | 8 | 16 | 0 |
| G. Exam security & grading extensions | 104 | 2 | 38 | 22 | 42 |
| H. Evaluation, results, objections & grading scale | 61 | 0 | 29 | 27 | 5 |
| I. Administration, roles, dashboards & communication | 64 | 1 | 42 | 19 | 2 |
| J. Analytics & psychometrics | 35 | 0 | 25 | 10 | 0 |
| K. Placement & employability | 40 | 1 | 20 | 19 | 0 |
| L. Integrations, compliance & notification extensions | 26 | 0 | 13 | 8 | 5 |
| M. Platform integrations & API engineering (from FULL_AUDIT) | 16 | 0 | 8 | 2 | 6 |
| N. Security, integrity, reliability & privacy (from FULL_AUDIT) | 43 | 7 | 31 | 2 | 3 |
| **Total** | **662** | **16** | **320** | **240** | **86** |

*Web pending markers:* **43** non-blocked rows require student UI work in `apps/web` (`/college` My College hub — gated on owner approval of the My College layout plan).

## Work Package Counts

| Work Package | Rows |
|---|---:|
| `Done` | 16 |
| `W0` | 62 |
| `W1` | 28 |
| `W2` | 7 |
| `W3` | 29 |
| `W4` | 40 |
| `W5` | 62 |
| `W6` | 35 |
| `W7` | 48 |
| `W8` | 36 |
| `W9` | 27 |
| `W10` | 51 |
| `W11` | 44 |
| `W12` | 45 |
| `W13` | 14 |
| `W14` | 32 |
| `Blocked` | 86 |
| **Total** | **662** |

## Complete Tracker (662 Items)

| ID | Item | Status | Verified by | Database | API | UI | Tests | Evidence | Gap | Module | Dependency | Work Package |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| A1.01 | mid-semester | Partial | code reading | `campus.assignments` (no `exam_type` column) | `POST /campus/v1/orgs/:orgId/assignments` (`title` only) | `apps/campus/src/pages/Assignments.tsx` (free-text title) | `campus.integration.test.ts` (generic assignments) | `20261009000001_campus_assessments.sql:179`; `apps/campus-api/src/routes/assignments.ts:88` | No structured `exam_type` / semester / academic-year link or preset | exam-builder | S3 (core-tenancy) | W5 |
| A1.02 | end-semester | Partial | code reading | `campus.assignments` (no `exam_type` column) | `POST /campus/v1/orgs/:orgId/assignments` | `apps/campus/src/pages/Assignments.tsx` | Generic assignment tests only | `20261009000001_campus_assessments.sql:179`; `apps/campus-api/src/routes/assignments.ts:88` | No structured `exam_type`, grade lock, marksheet/SGPA workflow, or controller scheduling | exam-builder | S3, S6 | W5 |
| A1.03 | unit test | Partial | code reading | `campus.assignments` (no `exam_type`/`unit` column) | `POST /campus/v1/orgs/:orgId/assignments` | `apps/campus/src/pages/Assignments.tsx` | Generic assignment tests only | `20261009000001_campus_assessments.sql:179`; `apps/campus-api/src/routes/assignments.ts:88` | No structured `exam_type` or syllabus `unit` linkage | exam-builder | S3, S4 | W5 |
| A1.04 | class test | Partial | code reading | `campus.assignments` | `POST /campus/v1/orgs/:orgId/assignments` | `apps/campus/src/pages/Assignments.tsx` | Generic assignment tests only | `20261009000001_campus_assessments.sql:179`; `apps/campus-api/src/routes/assignments.ts:88` | No structured `exam_type` or class/period preset (homework vs exam) | exam-builder | S3, S5 | W5 |
| A1.05 | department-wide | Partial | code reading | `campus.assignments.eligibility` (`department_ids`), `campus.batches` | `POST /campus/v1/orgs/:orgId/assignments` (single `batchId` required) | `apps/campus/src/pages/Assignments.tsx` | `campus_structure.sql` | `20261018000001_campus_structure.sql:63,76`; `apps/campus-api/src/routes/assignments.ts:88` | Requires a single `batchId`; cannot assign directly to a department across batches | exam-builder | S5 | W5 |
| A1.06 | subject-wise | Missing | code reading | None | None | None | None | Searched `migrations/`, `campus-api/src/`, `campus/src/` for `subject` | No `subjects` table, FK, filter, or UI exists | core-tenancy | S3 | W1 |
| A1.07 | semester-wise | Missing | code reading | None | None | None | None | Searched `migrations/`, `campus-api/src/`, `campus/src/` for `semester` | No `semesters` table, FK, grouping, or reporting exists | core-tenancy | S3 | W1 |
| A1.08 | backlog | Partial | code reading | `campus.org_memberships.active_backlogs` (integer count only) | `eligibility.maxBacklogs` filter only | `People.tsx` (count input); `Assignments.tsx` (`maxBacklogs`) | `campus_structure.sql` | `20261018000001_campus_structure.sql:69`; `apps/campus-api/src/routes/assignments.ts` | Only stores aggregate count; no subject-level backlog tracking or backlog exam scheduling | exam-builder | S3, S5 | W5 |
| A1.09 | supplementary | Missing | code reading | None | None | None | None | Searched `migrations/`, `campus-api/src/`, `campus/src/` for `supplementary` | No supplementary exam kind, linkage to failed attempts, or registration flow | exam-builder | S3, S5 | W5 |
| A1.10 | retest | Partial | code reading | `campus.assignments.max_attempts` (1–10) | `POST /assignments` (`maxAttempts`) | `Assignments.tsx` | `campus.integration.test.ts` | `20261009000001_campus_assessments.sql:179` | Only increases attempts for whole batch; no individual absentee/retest attempt grant | exam-ops | S5 | W7 |
| A1.11 | improvement | Missing | code reading | None | None | None | None | Searched `migrations/`, `campus-api/src/`, `campus/src/` for `improvement` | No improvement exam kind, best-of/replace score policy, or linkage to prior result | exam-builder | S3, S6 | W5 |
| A2.01 | DSA/competitive programming | Partial | code reading | `public.testseries_questions` (`coding`), `question_test_cases`, `public.problems`, `problem_test_cases` | `campus-api` `tests.ts`, `student.ts/run`, `services/judge.ts`; `apps/api` `problems.ts` | `apps/campus` `TestEditor.tsx`, `ProblemEditor.tsx`; `apps/web` `CodingQuestion.tsx`, `ProblemPage.tsx` | `campus.integration.test.ts`; `judge.test.ts`; `problemJudge.test.ts` | `20261011000001_campus_coding_questions.sql`; `packages/judge/src/judge.ts`; `apps/campus/src/pages/TestEditor.tsx` | [Re-checked: pending fix/hardening] Works end-to-end for JS/Py/Java/C++ (security hardening tracked in S0/S1 & `B3.01`; no contest scoreboard/rating) | evaluation | S0, S1 | W4 |
| A2.02 | programming fundamentals | Partial | code reading | `public.testseries_questions` (`mcq`/`msq`/`tf`/`fib`/`coding`), `public.problems` | `campus-api` `tests.ts`, `student.ts`; `apps/api` `testseries.ts`, `problems.ts` | `TestEditor.tsx`, `CampusExamPage.tsx`, `ProblemPage.tsx` | `campus.integration.test.ts`; `scoring.test.ts` | `apps/campus-api/src/routes/tests.ts`; `packages/assessment-core/src/scoring.ts` | [Re-checked: pending fix/hardening] Works end-to-end; lacks subject tagging (`A1.06`) and question edit (`S4`) | question-bank | S3, S4 | W4 |
| A2.03 | SQL and database | Blocked | code reading | None | None | None | None | Searched `packages/judge`, `campus-api/src`, `api/src` for SQL execution/grading | [EXT-SANDBOXES] No SQL query execution sandbox, schema grader, or SQL question type | evaluation | S4 (`EXT`: sandbox) | Blocked |
| A2.04 | debugging | Missing | code reading | None | None | None | None | Searched `migrations/`, `scoring.ts`, `TestEditor.tsx` for `debug` question type | No dedicated debugging assessment/question mode (only generic coding questions) | question-bank | S4 | W4 |
| A2.05 | code output | Missing | code reading | None | None | None | None | Searched `migrations/`, `scoring.ts`, `TestEditor.tsx` for `predict_output` / `code_output` | No dedicated predict-output question type (could only approximate with plain text MCQ/FIB) | question-bank | S4 | W4 |
| A2.06 | web development | Partial | code reading | `public.build_stages`, `program_stages` (Build Haven only, not Campus) | `apps/api` `/api/v1/build/*` (`vibeVerifier.ts`) | `apps/web` `BuildChallengePage`, `BuildWorkspacePage`; `apps/admin` `BuildChallengesPage` | `buildHavenVibe.test.ts`, `vibeVerifier.test.ts` | `apps/api/src/modules/build-haven/routes.ts`; `vibeVerifier.ts` | No Campus web-dev (HTML/CSS/JS) assessment kind or live preview question type | question-bank | S4 | W4 |
| A2.07 | practical coding | Partial | code reading | `public.testseries_questions` (`coding`), `question_test_cases` | `campus-api` `tests.ts`, `attempts.ts` | `TestEditor.tsx`, `CampusExamPage.tsx` | `campus.integration.test.ts` | `20261011000001_campus_coding_questions.sql` | No lab-record attachment, viva pairing, or offline/lab scheduling mode | exam-builder | S4, S5 | W7 |
| A2.08 | programming lab | Missing | code reading | None | None | None | None | Searched `migrations/`, `campus-api/src/`, `campus/src/` for `lab` tables/routes | No lab session/record/room/evaluation workflow | exam-ops | S4, S5 | W7 |
| A2.09 | project evaluation | Partial | code reading | `apprenticeship_submissions` (Forge only); `campus.community_teams` (no grading) | `apps/api` `/api/v1/apprenticeship/*` | `apps/admin` `apprenticeship/*`; `apps/web` `WorkspacePage` | `verificationService.test.ts` | `apps/api/src/modules/apprenticeship/routes.ts`; `20261101000001_college_community.sql` | No Campus project-evaluation assessment kind, team grading, rubric criteria, or viva integration | evaluation | S4, S6 | W8 |
| A3.01 | quantitative aptitude | Partial | code reading | `public.testseries_questions` (`mcq`/`msq`/`nat`/`tf`/`fib`), `tags[]` | `campus-api` `tests.ts`, `assignments.ts`; `apps/api` `testseries.ts` | `TestEditor.tsx`, `CampusExamPage.tsx`, `CBTTestPage.tsx` | `scoring.test.ts` | `apps/campus-api/src/routes/tests.ts`; `content/drafts/out/import_aptitude.sql` | Engine works via tags; no structured aptitude category, equations (KaTeX), calculator, or original template bank | placement | S4, S8 | W12 |
| A3.02 | logical reasoning | Partial | code reading | `public.testseries_questions` | `campus-api` `tests.ts`, `assignments.ts` | `TestEditor.tsx`, `CampusExamPage.tsx` | `scoring.test.ts` | `apps/campus-api/src/routes/tests.ts` | No structured section/category, diagram/image support, or matching/ordering/matrix types | placement | S4, S8 | W12 |
| A3.03 | verbal and English | Partial | code reading | `public.testseries_questions`, `question_groups` (no `owner_org_id`, 0 RLS policies) | `attempts.ts:144` reads `question_groups.stimulus` (no authoring route!) | `CampusExamPage.tsx:310` renders `q.passage` | `shuffle.test.ts` (group contiguity) | `20260906000001_testseries_core.sql:78`; `apps/campus-api/src/services/attempts.ts:144` | Cannot author passages in Campus API/UI; no listening/speaking/grammar-blank/dropdown types | placement | S4, S8 | W12 |
| A3.04 | essay and communication | Partial | code reading | `public.testseries_questions` (`descriptive`, `max_words`, `rubric`) | `campus-api` `tests.ts`, `assignments.ts/marking` | `TestEditor.tsx`, `Marking.tsx`, `CampusExamPage.tsx` | `campus.integration.test.ts` | `20261019000001_campus_question_types.sql:17` | Text essay only; no audio/video communication tasks or structured rubric scoring | placement | S4, S6, S8 | W12 |
| A3.05 | technical MCQ | Partial | code reading | `public.testseries_questions` (`mcq`/`msq`/`tf`), `tags[]`, `topic` | `campus-api` `tests.ts`, `assignments.ts`; `apps/api` `testseries.ts` | `TestEditor.tsx`, `ImportQuestions.tsx`, `CampusExamPage.tsx`, `CBTTestPage.tsx` | `campus.integration.test.ts`; `scoring.test.ts` | `apps/campus-api/src/routes/tests.ts`; `apps/campus/src/pages/TestEditor.tsx` | [Re-checked: pending fix/hardening] Works end-to-end (note question edit & snapshots tracked in S1/S4) | question-bank | S1, S4 | W12 |
| A3.06 | coding challenge | Partial | code reading | `public.testseries_questions` (`coding`), `question_test_cases` | `campus-api` `tests.ts`, `student.ts/run`, `services/judge.ts` | `TestEditor.tsx`, `CampusExamPage.tsx`, `CodingQuestion.tsx` | `campus.integration.test.ts`; `judge.test.ts` | `20261011000001_campus_coding_questions.sql`; `packages/judge/src/judge.ts` | [Re-checked: pending fix/hardening] Works end-to-end (security & sandbox hardening in S0/S1) | evaluation | S0, S1 | W12 |
| A3.07 | company-style mocks | Missing | code reading | None | None | None | None | Searched `migrations/`, `campus-api/src/`, `campus/src/` for `TCS`/`Infosys`/`Wipro`/template | Only `problems` has company tags in `apps/api`; zero original company-style mock exam templates | placement | S8 | W12 |
| A3.08 | eligibility screening | Partial | code reading | `campus.assignments.eligibility`, `campus.placement_drives.eligibility`, `org_memberships` academic fields | `campus-api` `assignments.ts`, `drives.ts` | `Assignments.tsx`, `Placements.tsx` | `campus_structure.sql`; `campus_drives.sql` | `20261018000001_campus_structure.sql:81-88`; `20261022000001_campus_drives.sql` | Only checks CGPA/backlogs/10th/12th/depts; missing attendance, prior score, course completion, custom criteria | placement | S5, S8 | W12 |
| A4.01 | homework/take-home | Partial | code reading | `campus.assignments` (no preset/mode column) | `campus-api` `assignments.ts` | `Assignments.tsx` | Generic assignment tests only | `apps/campus-api/src/routes/assignments.ts:88` | No homework preset (e.g., relaxed lockdown, save-over-days, late grace, file submission) | exam-builder | S5 | W5 |
| A4.02 | file and PDF submissions | Blocked | code reading | None (`campus.study_materials.kind='file'` is URL only) | None | None | None | Searched `migrations/`, `campus-api/src/`, `campus/src/` for submission file upload | [EXT-OBJECT-STORAGE] No file/PDF upload storage, validation, or viewer for student answers | question-bank | S4 (`EXT`: object storage) | Blocked |
| A4.03 | lab records | Blocked | code reading | None | None | None | None | Searched `migrations/`, `campus-api/src/`, `campus/src/` for `lab_record` | [EXT-OBJECT-STORAGE] No lab-record submission or evaluation workflow | question-bank | S4 (`EXT`: object storage) | Blocked |
| A4.04 | viva/oral | Blocked | code reading | None | None | None | None | Searched `migrations/`, `campus-api/src/`, `campus/src/` for `viva`/`oral` | [EXT-AV-STREAM] No viva scheduling, audio/video capture, or oral scorecard | evaluation | S4, S6 (`EXT`: audio/video) | Blocked |
| A4.05 | research and project reports | Blocked | code reading | None | None | None | None | Searched `migrations/`, `campus-api/src/`, `campus/src/` for `report` submissions | [EXT-OBJECT-STORAGE] No multi-file/PDF report upload, citation checks, or rubric marking | question-bank | S4, S7 (`EXT`: object storage) | Blocked |
| A4.06 | descriptive answers | Partial | code reading | `public.testseries_questions` (`descriptive`, `rubric`, `max_words`), `test_attempts.feedback` | `campus-api` `tests.ts`, `assignments.ts/marking`, `attempts.ts/markAnswer` | `TestEditor.tsx`, `Marking.tsx`, `CampusExamPage.tsx`, `CampusResultPage.tsx` | `campus.integration.test.ts`; `scoring.test.ts` | `20261019000001_campus_question_types.sql:17`; `apps/campus/src/pages/Marking.tsx` | [Re-checked: pending fix/hardening] Works end-to-end (plain text; lacks rich text, structured rubric, grade lock, edit existing Q — tracked in S4/S6) | evaluation | S1, S6 | W5 |
| A4.07 | peer assessment | Missing | code reading | None | None | None | None | Searched `migrations/`, `campus-api/src/`, `campus/src/` for `peer` | No peer-assignment, anonymous review, or consensus scoring | evaluation | S6 | W8 |
| A4.08 | rubric marking | Partial | code reading | `public.testseries_questions.rubric` (single plain-text string, <=5000 chars) | `campus-api` `marking` returns `rubric` text | `Marking.tsx` displays `rubric` text beside score box | `campus.integration.test.ts` | `20261019000001_campus_question_types.sql:17`; `apps/campus/src/pages/Marking.tsx` | No structured criteria/levels/point-scales table, interactive scoring grid, or partial criterion sums | evaluation | S6 | W8 |
| A5.01 | continuous internal assessment | Missing | code reading | None | None | None | None | Searched `migrations/`, `campus-api/src/`, `campus/src/` for `cia`/`continuous_internal` | No CIA weighting scheme, multi-component aggregation, or internal total policy | results | S6, S8 | W11 |
| A5.02 | course outcome performance | Missing | code reading | None | None | None | None | Searched `migrations/`, `campus-api/src/`, `campus/src/` for `course_outcome`/`attainment` | No CO/PO mapping table, question-to-CO link, or attainment calculation | analytics | S8 | W11 |
| A5.03 | topic performance | Partial | code reading | `public.testseries_questions.{topic, tags}` | `campus-api` `analytics.ts` (`/assignments/:id`, `/students/:id`, CSV) | `Analysis.tsx`, `StudentReport.tsx` | `analytics.test.ts`; `campus.integration.test.ts` | `apps/campus-api/src/routes/analytics.ts:59,238`; `packages/assessment-core/src/analytics.ts` | [Re-checked: pending fix/hardening] Works end-to-end (minor bugs in `analytics.ts`: ignores negative marks in tags, lowercase drift) | analytics | S8 | W11 |
| A5.04 | weak-student identification | Partial | code reading | Computed from `test_attempts`, `course_assignments`, `incident_reviews` | `campus-api` `analytics.ts` (`/students`, `assessRisk`) | `Insights.tsx` (risk tab: high/medium/low + reasons + CSV) | `analytics.test.ts`; `campus.integration.test.ts` | `apps/campus-api/src/routes/analytics.ts:205`; `packages/assessment-core/src/analytics.ts:142` | [Re-checked: pending fix/hardening] Works end-to-end (bug: `analytics.ts:272` hardcodes `malpractice: false` on single-student report) | analytics | S2, S8 | W11 |
| A5.05 | remedial test scheduling | Missing | code reading | None | None | None | None | Searched `migrations/`, `campus-api/src/`, `campus/src/` for `remedial` | No one-click remedial group creation, scheduling from weak-student list, or follow-up tracking | analytics | S5, S8 | W11 |
| A5.06 | attendance correlation | Missing | code reading | None | None | None | None | Searched `migrations/`, `campus-api/src/`, `campus/src/` for `attendance` | No attendance table or correlation analytics | analytics | S5, S8 | W11 |
| A5.07 | progression reports | Partial | code reading | Computed from `test_attempts` over time | `campus-api` `analytics.ts` (`/overview`, `/students/:id`) | `Insights.tsx` (monthly trends), `StudentReport.tsx` | `campus.integration.test.ts` | `apps/campus-api/src/routes/analytics.ts:238,315` | Monthly college trend & student list only; no semester-over-semester or cohort progression report/export | analytics | S3, S8 | W11 |
| A5.08 | department and institution comparisons | Partial | code reading | `campus.departments`, `batches`, `organizations` | `campus-api` `analytics.ts:315` (`/overview`: `byBatch`, `byDepartment`) | `Insights.tsx` | `campus.integration.test.ts` | `apps/campus-api/src/routes/analytics.ts:315` | Single-college batch/dept rollup only; no cross-institution platform comparison or branch/semester comparison | analytics | S3, S8 | W11 |
| A6.01 | Institution profile (address, contact, academic info) | Partial | code reading | campus.organizations (basic name/slug/logo/brand_color) | PATCH /orgs/:orgId/settings | apps/campus/src/pages/Settings.tsx | campus.integration.test.ts (partial) | docs/audit_parts/A_I.md (A1.03) | Missing address, contact phone/email, accreditation/affiliation code, academic info fields | core-tenancy | W0 | W1 |
| A6.02 | Institution activation/deactivation | Partial | code reading | campus.organizations.status | PATCH /campus/v1/platform/orgs/:orgId | apps/admin CollegesPage | campus_isolation.sql | docs/audit_parts/A_I.md (A1.07) | Verify status leak fix + Admin controls; add UI test | core-tenancy | W0 | W1 |
| A6.03 | Institution subscription and feature access controls | Partial | code reading | campus.org_module_settings; seat_limit | campus-api/routes/modules.ts; platform.ts | Missing Admin module tab UI | s2_module_controls.sql | docs/audit_parts/A_I.md (A1.08) | No Admin UI for per-college module/limit overrides yet; plan tier linkage missing | core-tenancy | W0 | W0 |
| A6.04 | Subject-to-semester mapping | Missing | code reading | None | None | None | None | docs/audit_parts/A_I.md (A2.07) | No subjects/semesters tables or mapping UI | core-tenancy | W1 | W1 |
| A6.05 | Class/group management | Missing | code reading | None | None | None | None | docs/audit_parts/A_I.md (A2.10) | No class/cohort group separate from batch/section | core-tenancy | W1 | W1 |
| A6.06 | Academic progression and historical records | Missing | code reading | None | None | None | None | docs/audit_parts/A_I.md (A2.15) | No immutable term-by-term enrollment/academic history | core-tenancy | W1 | W1 |
| A6.07 | Promotion to next semester/year | Missing | code reading | None | None | None | None | docs/audit_parts/A_I.md (A2.16) | No batch/student semester promotion workflow | core-tenancy | W1 | W1 |
| A6.08 | Archived academic sessions | Missing | code reading | None | None | None | None | docs/audit_parts/A_I.md (A2.17) | No academic year archive/freeze workflow | core-tenancy | W1 | W1 |
| A6.09 | Bulk faculty import | Partial | code reading | campus.org_memberships | POST /orgs/:orgId/members/import | apps/campus/src/pages/People.tsx | campus.integration.test.ts | docs/audit_parts/A_I.md (A3.02) | Add department assignment & validation preview; UI test | core-tenancy | W0 | W1 |
| A6.10 | Individual student creation | Missing | code reading | campus.org_memberships | Import/invite only | None single-form | None | docs/audit_parts/A_I.md (A3.03) | No dedicated single-student create/invite form | core-tenancy | W1 | W1 |
| A6.11 | Individual faculty creation | Missing | code reading | campus.org_memberships | Import/invite only | None single-form | None | docs/audit_parts/A_I.md (A3.04) | No dedicated single-faculty create/invite form | core-tenancy | W1 | W1 |
| A6.12 | Bulk user activation/deactivation | Partial | code reading | campus.org_memberships.status | PATCH /orgs/:orgId/members | apps/campus/src/pages/People.tsx | campus.integration.test.ts | docs/audit_parts/A_I.md (A3.07) | Verify audit logging & UI tests for bulk suspend/restore | core-tenancy | W0 | W1 |
| A6.13 | Student profile management | Partial | code reading | campus.org_memberships | PATCH /members/:id | People.tsx (rollNumber missing edit) | campus_structure.sql | docs/audit_parts/A_I.md (A3.08) | rollNumber & registration fields missing edit UI; records.view gate gap (W0) | core-tenancy | W0 | W1 |
| A6.14 | Faculty profile management | Partial | code reading | campus.org_memberships | PATCH /members/:id | People.tsx (dept edit missing) | campus_structure.sql | docs/audit_parts/A_I.md (A3.09) | Cannot edit faculty departmentId in People.tsx | core-tenancy | W0 | W1 |
| A6.15 | Registration number management | Missing | code reading | None (only roll_number) | None | None | None | docs/audit_parts/A_I.md (A3.11) | No separate university registration number column/UI | core-tenancy | W1 | W1 |
| A6.16 | Password reset flow (campus users) | Partial | code reading | Supabase Auth managed | apps/api auth routes | apps/web reset page | None | docs/audit_parts/A_I.md (A3.13) | No campus portal self-service password reset / admin trigger; verify Supabase redirect | core-tenancy | W2 | W2 |
| A6.17 | Session management & revocation enforcement | Partial | code reading | public.user_sessions | apps/api checks isSessionRevoked; campus-api does NOT | apps/web sessions page | None for campus-api | docs/audit_parts/A_I.md (A3.14) | W0 bug: campus-api/src/auth.ts accepts revoked JWTs until expiry | core-tenancy | W0 | W0 |
| A6.18 | Role inheritance | Missing | code reading | None | None | None | None | docs/audit_parts/A_I.md (A3.18) | Flat permission lists only; no role hierarchy/inheritance | core-tenancy | W2 | W2 |
| A6.19 | Evaluator role (scoped) | Partial | code reading | campus.org_memberships.role='evaluator' | campus-api/src/permissions.ts | People.tsx | campus_audit_roles.sql | docs/audit_parts/A_I.md (A4.09) | W0 bug: /regrade requires reports.view (blocks evaluator); not scoped to assigned scripts | evaluation | W0 | W2 |
| B1.01 | single choice | Partial | code reading | `public.testseries_questions` (`mcq`) | `campus-api` `tests.ts`, `attempts.ts`; `apps/api` `testseries.ts` | `TestEditor`, `ImportQuestions`, `CampusExamPage`, `CBTTestPage`, `MockTestPage`, `QuizSection` | `scoring.test.ts`; `campus.integration.test.ts` | `packages/assessment-core/src/scoring.ts:111-120`; `apps/campus-api/src/routes/tests.ts` | Missing edit-existing-question UI/API, student post-exam answer-key review, and unified registry (note DB lacks `len(correct_options)=1` check) | question-bank | S1, S2, S4 | W4 |
| B1.02 | multiple select | Partial | code reading | `public.testseries_questions` (`msq`) | `campus-api` `tests.ts`, `attempts.ts`; `apps/api` `testseries.ts` | `TestEditor`, `ImportQuestions`, `CampusExamPage`, `CBTTestPage` | `scoring.test.ts`; `campus.integration.test.ts` | `packages/assessment-core/src/scoring.ts:122-131` | **No partial or negative marking**, no dedup on `selected_options`, no edit-existing-Q, no student key review, CSV parser splits options on whitespace | question-bank | S2, S4, S6 | W4 |
| B1.03 | true/false | Partial | code reading | `public.testseries_questions` (`tf`, `testseries_questions_tf_check`) | `campus-api` `tests.ts`, `attempts.ts`; `apps/api` maps `tf`→`mcq` | `TestEditor`, `ImportQuestions`, `CampusExamPage` (missing in `CBTTestPage`/`QuestionBankPage`) | `scoring.test.ts`; `campus.integration.test.ts` | `20261019000001_campus_question_types.sql`; `scoring.ts:111` | Not supported in `apps/admin` QuestionBankPage, `CBTTestPage`, or `contentImport`; missing edit-existing-Q & student key review | question-bank | S2, S4 | W4 |
| B1.04 | yes/no | Partial | code reading | Normalized to `tf` in CSV parser only (`questionSheet.ts:72` alias `yesno`) | None distinct | None distinct | `questionSheet.test.ts` | `packages/assessment-core/src/questionSheet.ts:72` | Alias only; UI displays `True / False` labels instead of `Yes / No`, not a distinct type/variant | question-bank | S4 | W4 |
| B1.05 | assertion-reason | Missing | code reading | None | None | None | None | Searched `migrations/`, `scoring.ts`, `TestEditor.tsx` for `assertion` | No assertion-reason authoring, validation, layout, or import | question-bank | S4 | W4 |
| B1.06 | matching | Missing | code reading | None | None | None | None | Searched `migrations/`, `scoring.ts`, `TestEditor.tsx` for `matching`/`match_pairs` | No matching pairs question type | question-bank | S4 | W4 |
| B1.07 | ordering | Missing | code reading | None | None | None | None | Searched `migrations/`, `scoring.ts`, `TestEditor.tsx` for `ordering`/`sequence` | No sequence/ranking ordering question type | question-bank | S4 | W4 |
| B1.08 | fill blanks | Partial | code reading | `public.testseries_questions` (`fib`, `text_answers`, `case_sensitive`) | `campus-api` `tests.ts`, `attempts.ts` (blocked bug on `content.ts:406`, missing on `tests.ts:470`) | `TestEditor`, `ImportQuestions`, `Marking`, `CampusExamPage` | `scoring.test.ts`; `campus.integration.test.ts` | `20261019000001_campus_question_types.sql`; `scoring.ts:106-109` | Single blank only (no multi-blank); missing `case_sensitive` CSV column, edit-existing-Q, student key review, `apps/api` support | question-bank | S0, S2, S4 | W0 |
| B1.09 | dropdown blanks | Missing | code reading | None | None | None | None | Searched `migrations/`, `scoring.ts`, `TestEditor.tsx` for `dropdown`/`cloze` | No inline dropdown/cloze blank question type | question-bank | S4 | W4 |
| B1.10 | one word | Partial | code reading | Alias to `fib` in `questionSheet.ts:73` (`oneword`) | Uses `fib` | Uses `fib` | `questionSheet.test.ts` | `packages/assessment-core/src/questionSheet.ts:73` | Alias only; no dedicated one-word constraint validation or UI label | question-bank | S4 | W4 |
| B1.11 | numerical | Partial | code reading | `public.testseries_questions` (`nat`, `nat_answer`, `nat_tolerance`) | `campus-api` `tests.ts`, `attempts.ts`; `apps/api` `testseries.ts` | `TestEditor`, `ImportQuestions`, `CampusExamPage`, `CBTTestPage` | `scoring.test.ts`; `campus.integration.test.ts` | `packages/assessment-core/src/scoring.ts:147-156` | Bugs: `nat_answer ?? 0`, FP tolerance edge, no negative/range/units option, missing edit-existing-Q & student key review | question-bank | S1, S2, S4 | W4 |
| B1.12 | matrix/grid | Missing | code reading | None | None | None | None | Searched `migrations/`, `scoring.ts`, `TestEditor.tsx` for `matrix`/`grid` | No matrix-match / grid question type | question-bank | S4 | W4 |
| B2.01 | short answer | Partial | code reading | Alias to `fib` (`shortanswer`) in `questionSheet.ts:73`; or `descriptive` | Uses `fib`/`descriptive` | Uses `fib`/`descriptive` | `questionSheet.test.ts` | `packages/assessment-core/src/questionSheet.ts:73` | No distinct keyword-graded short-answer type with partial rubric scoring | question-bank | S4, S6 | W4 |
| B2.02 | essay | Partial | code reading | `public.testseries_questions` (`descriptive`, `max_words`, `rubric`) | `campus-api` `tests.ts`, `assignments.ts/marking` | `TestEditor`, `ImportQuestions`, `Marking`, `CampusExamPage` | `campus.integration.test.ts` | `20261019000001_campus_question_types.sql` | Plain text only (no rich text/formatting); no edit-existing-Q, structured rubric, or grade lock | question-bank | S4, S6 | W4 |
| B2.03 | paragraph | Partial | code reading | Uses `descriptive` | Uses `descriptive` | Uses `descriptive` | Generic `descriptive` test | `apps/campus/src/pages/TestEditor.tsx` | Not distinct from essay; no paragraph template/edit/structured rubric | question-bank | S4 | W4 |
| B2.04 | file upload | Blocked | code reading | None | None | None | None | Searched `migrations/`, `scoring.ts`, `campus-api/src/` for `file_upload` | [EXT-OBJECT-STORAGE] No file-upload question type or object storage pipeline | question-bank | S4 (`EXT`: object storage) | Blocked |
| B2.05 | PDF | Blocked | code reading | None | None | None | None | Searched `migrations/`, `campus-api/src/` for PDF answer submission | [EXT-OBJECT-STORAGE] No PDF upload/validation/annotation viewer question type | question-bank | S4 (`EXT`: object storage) | Blocked |
| B2.06 | image upload | Blocked | code reading | None | None | None | None | Searched `migrations/`, `campus-api/src/` for image answer upload | [EXT-OBJECT-STORAGE] No image-answer question type | question-bank | S4 (`EXT`: object storage) | Blocked |
| B2.07 | maths working | Missing | code reading | None | None | None | None | Searched `migrations/`, `packages/`, `apps/` for KaTeX/MathJax/handwriting | No equation/working-steps input or grading | question-bank | S4 | W4 |
| B2.08 | diagram drawing | Missing | code reading | None | None | None | None | Searched `package.json`, `apps/` for excalidraw/tldraw/canvas drawing | No drawing canvas question type | question-bank | S4 | W4 |
| B2.09 | audio response | Blocked | code reading | None | None | None | None | Searched `package.json`, `apps/` for `MediaRecorder`/audio upload | [EXT-OBJECT-STORAGE] No audio recording question type or playback grading | question-bank | S4 (`EXT`: object storage) | Blocked |
| B2.10 | video response | Blocked | code reading | None | None | None | None | Searched `package.json`, `apps/` for video upload/recording | [EXT-OBJECT-STORAGE] No video recording question type or playback grading | question-bank | S4 (`EXT`: object storage) | Blocked |
| B2.11 | viva/oral | Blocked | code reading | None | None | None | None | Searched `migrations/`, `apps/` for `viva`/`oral` | [EXT-AV-STREAM] No viva/oral question type or live scorecard | question-bank | S4 (`EXT`: WebRTC/AV) | Blocked |
| B2.12 | lab report | Blocked | code reading | None | None | None | None | Searched `migrations/`, `apps/` for `lab_report` | [EXT-OBJECT-STORAGE] No structured lab-report question type or attachment upload | question-bank | S4 (`EXT`: object storage) | Blocked |
| B3.01 | write code | Partial | code reading | `public.testseries_questions` (`coding`), `question_test_cases` | `campus-api` `tests.ts`, `student.ts/run`, `services/judge.ts` | `TestEditor`, `CampusExamPage`, `CodingQuestion` | `campus.integration.test.ts`; `judge.test.ts` | `20261011000001_campus_coding_questions.sql`; `packages/judge/src/judge.ts` | **No import** (`questionSheet.ts` excludes coding), **no edit-existing-Q**, **only 4 languages** (JS/Py/Java/C++), security/escaping bugs in `packages/judge` (S0) | evaluation | S0, S2, S4 | W0 |
| B3.02 | debug code | Missing | code reading | None | None | None | None | Searched `migrations/`, `scoring.ts`, `judge` for `debug` | No buggy-code-diff/patch mode or debug question type | evaluation | S4 | W4 |
| B3.03 | predict output | Missing | code reading | None | None | None | None | Searched `migrations/`, `scoring.ts`, `TestEditor.tsx` for `predict_output` | No predict-output question type with code block syntax highlighting | question-bank | S4 | W4 |
| B3.04 | complete code | Missing | code reading | None | None | None | None | Searched `migrations/`, `scoring.ts`, `judge` for `complete_code`/fill-in-code | No read-only wrapper + editable region template mode | evaluation | S4 | W4 |
| B3.05 | SQL query | Blocked | code reading | None | None | None | None | Searched `packages/judge`, `migrations/` for SQLite/Postgres sandbox | [EXT-SANDBOXES] No SQL query execution/result-set grader | evaluation | S4 (`EXT`: sandbox) | Blocked |
| B3.06 | schema design | Blocked | code reading | None | None | None | None | Searched `migrations/`, `packages/judge` for schema/DDL grading | [EXT-SANDBOXES] No schema DDL/ER grading question type | evaluation | S4 (`EXT`: sandbox) | Blocked |
| B3.07 | HTML/CSS/JS | Missing | code reading | None | None | None | None | Searched `migrations/`, `campus-api/src/`, `campus/src/` for HTML/CSS sandbox | No Campus sandboxed HTML/CSS/JS preview+DOM-assertion question type | evaluation | S4 | W4 |
| B3.08 | API implementation | Blocked | code reading | None | None | None | None | Searched `migrations/`, `packages/judge`, `campus-api/src/` for API grader | [EXT-SANDBOXES] No Campus HTTP/API-endpoint grader question type | evaluation | S4 (`EXT`: sandbox) | Blocked |
| B3.09 | Git commands | Blocked | code reading | None | None | None | None | Searched `packages/judge`, `campus-api/src/` for Git command simulation | [EXT-SANDBOXES] No Git command question type or sandbox | evaluation | S4 (`EXT`: sandbox) | Blocked |
| B3.10 | Linux terminal | Blocked | code reading | None | None | None | None | Searched `packages/judge`, `campus-api/src/` for shell/terminal sandbox | [EXT-SANDBOXES] No Linux terminal question type or container sandbox | evaluation | S4 (`EXT`: sandbox) | Blocked |
| B3.11 | regex | Missing | code reading | None | None | None | None | Searched `migrations/`, `scoring.ts`, `packages/judge` for regex grading | No regex test-suite grader question type (ReDoS-safe) | question-bank | S4 | W4 |
| B3.12 | code explanation | Missing | code reading | None | None | None | None | Searched `migrations/`, `scoring.ts`, `TestEditor.tsx` for `code_explanation` | No code-snippet + rubric/annotated explanation question type | question-bank | S4 | W4 |
| B4.01 | image hotspot | Missing | code reading | None | None | None | None | Searched `migrations/`, `apps/`, `packages/` for `hotspot` | Nothing found | question-bank | S4 | W4 |
| B4.02 | label diagram | Missing | code reading | None | None | None | None | Searched `migrations/`, `apps/`, `packages/` for `label_diagram` | Nothing found | question-bank | S4 | W4 |
| B4.03 | drag and drop | Missing | code reading | None | None | None | None | Searched `apps/campus`, `apps/web` for drag-drop question type (`@dnd-kit` is admin reorder only) | Nothing found | question-bank | S4 | W4 |
| B4.04 | graph plotting | Missing | code reading | None | None | None | None | Searched `package.json`, `apps/` for graph plotting input | Nothing found | question-bank | S4 | W4 |
| B4.05 | equation editor | Missing | code reading | None | None | None | None | Searched `package.json`, `apps/` for KaTeX/MathJax/MathLive/Quill | Nothing found | question-bank | S4 | W4 |
| B4.06 | circuit simulation | Missing | code reading | None | None | None | None | Searched `migrations/`, `apps/`, `packages/` for `circuit` | Nothing found | question-bank | S4 | W4 |
| B4.07 | map marking | Missing | code reading | None | None | None | None | Searched `migrations/`, `apps/`, `packages/` for `map_marking`/Leaflet | Nothing found | question-bank | S4 | W4 |
| B4.08 | listening test | Blocked | code reading | None | None | None | None | Searched `migrations/`, `apps/`, `packages/` for `listening`/audio stimulus | [EXT-OBJECT-STORAGE] Nothing found | question-bank | S4 (`EXT`: object storage) | Blocked |
| B4.09 | reading comprehension | Partial | code reading | `public.question_groups` (`stimulus`, no `owner_org_id`, 0 RLS policies) | `attempts.ts:144` reads `stimulus`; no create/edit route in `campus-api` | `CampusExamPage.tsx:310` displays `q.passage`; no authoring UI in `TestEditor.tsx` | `shuffle.test.ts` (keeps group contiguous) | `20260906000001_testseries_core.sql:78`; `apps/campus-api/src/services/attempts.ts:144` | Cannot author/edit/delete passages in Campus API or UI; RLS blocks college staff via `asUser` | question-bank | S4 | W4 |
| B4.10 | case study | Missing | code reading | None | None | None | None | Searched `migrations/`, `apps/`, `packages/` for `case_study` | No multi-part case-study container/authoring (only unauthored `question_groups` passage) | question-bank | S4 | W4 |
| B4.11 | spreadsheet task | Missing | code reading | None | None | None | None | Searched `migrations/`, `apps/`, `packages/` for spreadsheet task/formula grader | Nothing found (`fflate` is CSV import helper only) | question-bank | S4 | W4 |
| B4.12 | virtual lab | Missing | code reading | None | None | None | None | Searched `migrations/`, `apps/`, `packages/` for `virtual_lab` | Nothing found | question-bank | S4 | W4 |
| B5.01 | Subtopic metadata field | Missing | code reading | None | None | None | None | docs/audit_parts/B.md (B2.11) | Only topic text exists; no subtopic field/filter | question-bank | W3 | W3 |
| B5.02 | Question creation & modification timestamps | Partial | code reading | testseries_questions.created_at (no updated_at) | Partial | Not shown | None | docs/audit_parts/B.md (B2.27) | Missing updated_at column/trigger and UI display | question-bank | W3 | W3 |
| B5.03 | Handwritten answer upload | Blocked | code reading | None | None | None | None | docs/audit_parts/B.md (B4.14) | [EXT-OBJECT-STORAGE] Needs private object storage bucket + image viewer/annotation | question-bank | EXT-OBJECT-STORAGE | Blocked |
| B5.04 | Custom compiler configurations | Blocked | code reading | None | None | None | None | docs/audit_parts/B.md (B5.14) | [EXT-SANDBOXES] Needs configurable Judge0 compiler flags / custom language profiles | evaluation | EXT-SANDBOXES | Blocked |
| B5.05 | Randomized numerical parameters | Missing | code reading | None | None | None | None | docs/audit_parts/B.md (B7.02) | No parametric numeric formula template engine | question-bank | W4 | W4 |
| B5.06 | Dynamic question generation | Missing | code reading | None | None | None | None | docs/audit_parts/B.md (B7.03) | No deterministic server-side question generator | question-bank | W4 | W4 |
| C1.01 | ID | Built | test run | `public.testseries_questions.id` (UUID PK) | Returned by `campus-api` `tests.ts` & `apps/api` `admin-testseries` | Used internally across `TestEditor`, `Marking`, `Analysis` | `campus.integration.test.ts` | `20260906000001_testseries_core.sql:84` | No human-friendly bank code (e.g. `Q-00123`) shown in UI | question-bank | S4 | Done |
| C1.02 | version history | Missing | code reading | None | None | None | None | Searched `migrations/` for `question_version` / `version_history` | No question versions or immutable snapshots per attempt | question-bank | S1, S4 | W3 |
| C1.03 | title | Missing | code reading | None (`testseries_questions` has `body` only, no `title`) | None | None | None | `20260906000001_testseries_core.sql:84` | Questions lack a short title separate from full body prompt | question-bank | S4 | W3 |
| C1.04 | description and instructions | Partial | code reading | `public.testseries_questions.body` (single text field) | `tests.ts` | `TestEditor.tsx` | `campus.integration.test.ts` | `20260906000001_testseries_core.sql:84` | Single `body` text; no separate `instructions` field or rich text | question-bank | S4 | W3 |
| C1.05 | subject, course, semester, unit, chapter, topic | Partial | code reading | Only `topic` text column on `testseries_questions` | `tests.ts` (topic filter on `apps/api` only) | `Topic` missing from `TestEditor.tsx` authoring form | `analytics.test.ts` | `20260906000001_testseries_core.sql:84`; `apps/campus/src/pages/TestEditor.tsx` | Missing `subject`, `course`, `semester`, `unit`, `chapter` FKs; `TestEditor.tsx` doesn't even expose `topic` input | question-bank | S3, S4 | W3 |
| C1.06 | difficulty (easy, medium, hard, expert) | Partial | code reading | `CHECK IN ('easy','medium','hard')` | `tests.ts`, `admin-testseries` | Missing from `TestEditor.tsx` form; present in `apps/admin` `QuestionBankPage` | `questionSheet.test.ts` | `20260906000001_testseries_core.sql:84` | Missing `'expert'` level and missing UI input in `apps/campus/src/pages/TestEditor.tsx` | question-bank | S4 | W3 |
| C1.07 | Bloom level | Missing | code reading | None | None | None | None | Searched `migrations/`, `apps/`, `packages/` for `bloom` | Nothing found | question-bank | S4 | W3 |
| C1.08 | type and answer key | Partial | code reading | `question_type`, `options`, `correct_options`, `nat_answer`, `text_answers`, `question_test_cases` | `campus-api` `tests.ts` (create/delete only, no edit!) | `TestEditor.tsx` (create/delete only) | `campus.integration.test.ts` | `20260906000001_testseries_core.sql`; `20261019000001_campus_question_types.sql` | No edit endpoint/UI; DB missing `mcq`/`msq`/`fib` strict checks; keys leaked in `audit_log.changes` (S0) | question-bank | S0, S1, S4 | W3 |
| C1.09 | marks | Partial | code reading | `testseries_questions.marks NUMERIC(6,2) DEFAULT 1` | `campus-api` `tests.ts`, `apps/api` `admin-testseries` | `TestEditor.tsx`, `ImportQuestions.tsx` | `scoring.test.ts`; `campus.integration.test.ts` | `20260906000001_testseries_core.sql:84` | [Re-checked: pending fix/hardening] DB lacks `marks >= 0` check; `test_questions` lacks per-test marks override | question-bank | S1, S4 | W3 |
| C1.10 | negative marks | Partial | code reading | `testseries_questions.negative_marks NUMERIC(6,2) DEFAULT 0` | `campus-api` `tests.ts`, `scoring.ts` | `TestEditor.tsx` (`WITH_NEGATIVE` = `mcq`/`tf`/`fib`) | `scoring.test.ts` | `packages/assessment-core/src/scoring.ts:106-131` | Not applied to `msq` or `nat`; DB lacks `negative_marks >= 0` check; `-0` bug | evaluation | S2, S6 | W3 |
| C1.11 | partial credit | Partial | code reading | None configurable per question (hardcoded for `coding` only) | `scoring.ts:133-145` (proportional tests passed) | Shown on `CampusResultPage` for coding | `scoring.test.ts` | `packages/assessment-core/src/scoring.ts:122-145` | Coding only; zero partial-credit config/rule for `msq`, matching, ordering, `fib`, or rubrics | evaluation | S6 | W3 |
| C1.12 | explanation and solution | Partial | code reading | `testseries_questions.explanation` | `apps/api` `admin-testseries`; `campus-api` accepts in import/schema | Missing from `TestEditor.tsx` authoring form & `CampusResultPage.tsx` review | `questionSheet.test.ts` | `20260906000001_testseries_core.sql:84`; `apps/campus/src/pages/TestEditor.tsx` | Missing authoring UI in Campus, missing solution/editorial rich text, not shown to students on result release | question-bank | S4, S5 | W3 |
| C1.13 | images | Blocked | code reading | None | None | None | None | Searched `migrations/`, `TestEditor.tsx`, `CampusExamPage.tsx` for question images | [EXT-OBJECT-STORAGE] No image upload, storage, or rendering on questions/options | question-bank | S4 (`EXT`: object storage) | Blocked |
| C1.14 | video | Blocked | code reading | None | None | None | None | Searched `migrations/`, `TestEditor.tsx` for question video | [EXT-OBJECT-STORAGE] No video embed/upload on questions | question-bank | S4 (`EXT`: object storage) | Blocked |
| C1.15 | equations | Missing | code reading | None | None | None | None | Searched `package.json`, `apps/` for KaTeX/MathJax/LaTeX | No equation rendering or authoring | question-bank | S4 | W3 |
| C1.16 | attachments | Blocked | code reading | None | None | None | None | Searched `migrations/`, `TestEditor.tsx` for question attachments | [EXT-OBJECT-STORAGE] No file attachments on questions | question-bank | S4 (`EXT`: object storage) | Blocked |
| C1.17 | expected time | Missing | code reading | None | None | None | None | Searched `migrations/`, `apps/` for `expected_time` on questions | Nothing found | question-bank | S4 | W3 |
| C1.18 | tags and keywords | Partial | code reading | `testseries_questions.tags TEXT[]` (GIN indexed) | `campus-api` `tests.ts` | `TestEditor.tsx` (tag inputs & filter) | `questionSheet.test.ts`; `campus.integration.test.ts` | `20261019000001_campus_question_types.sql:17` | Tags exist; no structured `keywords` / grading keywords list | question-bank | S4 | W3 |
| C2.01 | author | Missing | code reading | None (`testseries_questions` has `owner_org_id`, no `created_by`/`author_id`) | None | None | None | `20260906000001_testseries_core.sql:84`; `20261008000003:36` | No author user FK or author filter/display | question-bank | S4 | W3 |
| C2.02 | reviewer | Missing | code reading | None | None | None | None | Searched `migrations/`, `campus-api/src/` for question `reviewer` | Nothing found | question-bank | S4 | W3 |
| C2.03 | approval workflow | Missing | code reading | None | None | None | None | Searched `migrations/`, `campus-api/src/` for question status/approval | No draft→review→approved→retired workflow | question-bank | S4 | W3 |
| C2.04 | usage history | Missing | code reading | None | None | None | None | Searched `campus-api/src/`, `campus/src/` for question usage history | Cannot see which tests/assignments used a question or past snapshots | question-bank | S4 | W3 |
| C2.05 | correct percentage | Partial | code reading | Computed per assignment | `campus-api` `analytics.ts:59` (`analyseAssignment`) | `Analysis.tsx` | `analytics.test.ts` | `packages/assessment-core/src/analytics.ts`; `apps/campus/src/pages/Analysis.tsx` | Per-assignment only; no lifetime question-bank aggregate correct % | analytics | S4, S8 | W11 |
| C2.06 | average time | Missing | code reading | None | None | None | None | Searched `migrations/`, `analytics.ts` for per-question time spent | Attempt answers do not record per-question elapsed time | analytics | S4, S8 | W11 |
| C2.07 | discrimination | Partial | code reading | Computed per assignment | `campus-api` `analytics.ts:59` | `Analysis.tsx` | `analytics.test.ts` | `packages/assessment-core/src/analytics.ts` (top 27% − bottom 27%, >=4 students) | Per-assignment only; no bank-level aggregate discrimination index | analytics | S4, S8 | W11 |
| C2.08 | duplicate detection | Missing | code reading | None | None | None | None | Searched `campus-api/src/`, `assessment-core/src/` for question dedup | Nothing found (`similarity.ts` compares student submissions only) | question-bank | S4 | W3 |
| C2.09 | archive and retirement | Missing | code reading | None (questions hard-deleted in `tests.ts:343` & `admin-testseries`) | None | None | None | `apps/campus-api/src/routes/tests.ts:343` | No `archived`/`retired`/`deleted_at` soft-retire lifecycle | question-bank | S1, S4 | W3 |
| C2.10 | translation and multiple languages | Missing | code reading | None | None | None | None | Searched `migrations/`, `apps/`, `packages/` for question i18n/translations | Nothing found | question-bank | S4 | W3 |
| C2.11 | generated variants of equal difficulty | Missing | code reading | None | None | None | None | Searched `migrations/`, `apps/`, `packages/` for parameterized/generated variants | Nothing found | question-bank | S4 | W3 |
| C2.12 | bulk import | Partial | code reading | `content_import_batches`/`rows` (`apps/api`); direct insert (`campus-api`) | `campus-api` `tests.ts:447,470`; `apps/api` `admin.ts` | `ImportQuestions.tsx`; `apps/admin` `ContentImport.tsx` | `questionSheet.test.ts`; `campus.integration.test.ts` | `apps/campus-api/src/routes/tests.ts:447-516`; `apps/campus/src/components/ImportQuestions.tsx` | Campus excludes `coding`; Zod 5 MB vs JSON 3 MB; missing `test_series_id` check; template drifted; `apps/api` lacks `owner_org_id` filter & supports only 3 types | question-bank | S0, S2, S4 | W0 |
| C2.13 | bulk export | Missing | code reading | None | None | None | None | Searched `campus-api/src/`, `api/src/` for question bank CSV/QTI/JSON export | Only template download (`QUESTION_TEMPLATE`), no question export endpoint | question-bank | S4 | W3 |
| C2.14 | sharing between departments | Partial | code reading | `campus.test_shares` (college-to-college only, not department) | `campus-api` `tests.ts:519-614` (slug share + copy) | `TestEditor.tsx` `SharePanel` | `campus.integration.test.ts` | `20261019000001_campus_question_types.sql:76`; `apps/campus-api/src/routes/tests.ts:519` | Test-level college-to-college sharing only; no question-level or intra-college department sharing/visibility scopes | question-bank | S4 | W3 |
| C3.01 | Question grouping in exam builder | Partial | code reading | public.question_groups (no owner_org_id, 0 RLS) | attempts.ts reads stimulus only | No Campus authoring UI | shuffle.test.ts | docs/audit_parts/C_E.md (C3.13) | Add owner_org_id/RLS + Campus API/UI CRUD for passages/groups | exam-builder | W3 | W5 |
| C3.02 | Template permissions | Missing | code reading | None | None | None | None | docs/audit_parts/C_E.md (C5.08) | No exam template sharing/permission scopes | exam-builder | W5 | W5 |
| C3.03 | Template versioning | Missing | code reading | None | None | None | None | docs/audit_parts/C_E.md (C5.09) | No exam template version history | exam-builder | W5 | W5 |
| D1.01 | title and description | Partial | code reading | `tests.{title, instructions}`, `assignments.{title, instructions}` | `campus-api` `tests.ts`, `assignments.ts` | `Tests.tsx`, `Assignments.tsx` | `campus.integration.test.ts` | `20260906000001_testseries_core.sql:44`; `20261009000001:179` | Missing post-create edit UI for test title/duration/instructions and assignment title/instructions | exam-builder | S5 | W5 |
| D1.02 | academic year | Partial | code reading | `campus.batches.academic_year` (not on `tests`/`assignments`) | Indirect via batch | `Batches.tsx` | `campus_structure.sql` | `20261008000002_campus_tenancy.sql:82` | Not stored or filterable directly on exams/assignments | exam-builder | S3, S5 | W5 |
| D1.03 | semester and exam type | Missing | code reading | None | None | None | None | Searched `migrations/`, `campus-api/src/` for `semester`/`exam_type` on tests/assignments | Nothing found | exam-builder | S3, S5 | W5 |
| D1.04 | institution, department, branch, subject | Partial | code reading | `org_id`, `eligibility.department_ids` (no `subject` or branch hierarchy assignment) | `assignments.ts` | `Assignments.tsx` | `campus_structure.sql` | `20261018000001_campus_structure.sql` | `meets_eligibility` checks exact `department_id` (ignores branch descendants unless API expands); no `subject` | exam-builder | S3, S5 | W5 |
| D1.05 | course and faculty | Missing | code reading | None on `tests`/`assignments` (`batch_faculty` exists, unused by assignments) | None | None | None | `20261008000002_campus_tenancy.sql:108`; `20261009000001:179` | Exams cannot be linked to a `course` or assigned faculty owner/examiner | exam-builder | S3, S5 | W5 |
| D1.06 | instructions | Built | test run | `tests.instructions`, `assignments.instructions` | `tests.ts`, `assignments.ts`, `student.ts` | `Assignments.tsx` (create), `CampusExamPage.tsx` `ExamIntro` | `campus.integration.test.ts` | `apps/campus-api/src/routes/assignments.ts`; `apps/web/src/pages/campus/CampusExamPage.tsx:125` | Shown before start only (in-exam view tracked in `E1.11`; edit post-create in `D1.01`) | exam-builder | S5 | Done |
| D1.07 | total and passing marks | Partial | code reading | `test_attempts.total_marks` (computed); **no `passing_marks` column** | Computed from live questions | `TestEditor.tsx` (bug: pool calc uses `g.qs[0].marks`) | `scoring.test.ts` | `apps/campus/src/pages/TestEditor.tsx:68-71` | No `passing_marks` / pass percentage on tests or assignments | exam-builder | S5, S6 | W0 |
| D1.08 | duration | Partial | code reading | `tests.duration_seconds`, `assignments.duration_seconds` (60–86400s) | `tests.ts`, `assignments.ts` | `Tests.tsx`, `Assignments.tsx` | `campus.integration.test.ts` | `20260906000001:44`; `20261009000001:179` | [Downgraded from Built] Post-create duration edit missing on Assignments.tsx (PATCH excludes duration). Prior note: Post-create edit missing on `Assignments.tsx` (`PATCH` excludes `durationSeconds`) | exam-builder | S5 | W5 |
| D1.09 | start and end | Partial | code reading | `assignments.{opens_at, closes_at}` (`CHECK closes_at > opens_at`) | `POST/PATCH /assignments` | `Assignments.tsx` | `campus.integration.test.ts` | `apps/campus-api/src/routes/assignments.ts:116-140` | `PATCH /:assignmentId` does not validate `closesAt > opensAt` before DB; no edit UI for window | exam-builder | S5 | W5 |
| D1.10 | visibility | Partial | code reading | `public.content_visibility` (`public`/`org`/`batch`/`private`) on `tests` | `tests.ts` | No visibility selector in `TestEditor.tsx` | `campus_isolation.sql` | `20261008000003_content_ownership.sql` | DB bug: `public.tests` policy ignores `owner_org_id = Forge` (S0); no Campus UI control | exam-builder | S0, S5 | W5 |
| D1.11 | language | Missing | code reading | None | None | None | None | Searched `migrations/`, `campus-api/src/` for exam paper `language` | Only coding language per question exists; no exam paper language setting | exam-builder | S5 | W5 |
| D1.12 | mode (online, offline lab, hybrid) | Missing | code reading | None | None | None | None | Searched `migrations/`, `campus-api/src/` for exam `mode` | Only online browser mode exists | exam-builder | S5 | W5 |
| D1.13 | states (draft, scheduled, published, active, completed, archived) | Partial | code reading | `assignments.status IN ('draft','published','archived')` | `POST/PATCH /assignments` | `Assignments.tsx` (publish / close now only; `state` derived client-side) | `campus.integration.test.ts` | `20261009000001_campus_assessments.sql:179` | Missing explicit `scheduled`, `active`, `completed` DB states & UI transitions / archive action | exam-builder | S5 | W5 |
| D1.14 | templates | Missing | code reading | None (only org-wide `settings.defaults`) | None | None | None | `apps/campus/src/pages/Settings.tsx:138` | No reusable exam blueprints/templates | exam-builder | S5 | W5 |
| D2.01 | whole institution | Missing | code reading | None (`assignments.batch_id` NOT NULL) | None | None | None | `20261009000001_campus_assessments.sql:179` | Cannot assign an exam to the whole institution without picking one batch | exam-builder | S5 | W5 |
| D2.02 | departments | Partial | code reading | `eligibility.department_ids` (filtered within 1 batch only) | `assignments.ts` | `Assignments.tsx` | `campus_structure.sql` | `20261018000001_campus_structure.sql` | Cannot target multiple batches or whole department(s) directly | exam-builder | S5 | W5 |
| D2.03 | branches | Partial | code reading | `campus.departments` (`kind='branch'`) | Indirect via `withSubUnits` | `Assignments.tsx` | `campus_structure.sql` | `20261018000001_campus_structure.sql:20` | Still constrained to 1 `batch_id`; `meets_eligibility` DB fn ignores subtree | exam-builder | S5 | W5 |
| D2.04 | semesters | Missing | code reading | None | None | None | None | Searched `migrations/` for `semester` | No semester entity or targeting | exam-builder | S3, S5 | W5 |
| D2.05 | batches and sections | Built | test run | `assignments.{batch_id, section_id}` | `campus-api` `assignments.ts` | `Assignments.tsx` (batch + optional section) | `campus_structure.sql`; `campus.integration.test.ts` | `20261018000001_campus_structure.sql:63`; `apps/campus/src/pages/Assignments.tsx` | Single batch/section per assignment (multi-batch/multi-section tracked in S5) | exam-builder | S5 | Done |
| D2.06 | individuals | Missing | code reading | None | None | None | None | Searched `migrations/`, `assignments.ts` for individual student target list | Cannot assign directly to selected individual students | exam-builder | S5 | W5 |
| D2.07 | Excel/CSV upload | Missing | code reading | None (roster CSV exists for college membership only) | None for assignment audience | None | None | `apps/campus-api/src/routes/org.ts:397` (org roster, not exam audience) | Cannot upload Excel/CSV candidate list per exam | exam-builder | S5 | W5 |
| D2.08 | include/exclude | Missing | code reading | None | None | None | None | Searched `migrations/`, `assignments.ts` for include/exclude lists | Nothing found | exam-builder | S5 | W5 |
| D2.09 | eligibility by attendance, previous score, course completion, placement criteria | Partial | code reading | `eligibility` (`minCgpa`, `maxBacklogs`, `minTenth`, `minTwelfth`, `departmentIds`) | `campus-api` `assignments.ts`, `drives.ts` | `Assignments.tsx`, `Placements.tsx` | `campus_structure.sql` | `20261018000001_campus_structure.sql:81-88` | Missing attendance, previous exam score, course completion, and custom placement criteria | exam-builder | S5, S8 | W5 |
| D2.10 | special attempts for absentees | Missing | code reading | None | None | None | None | Searched `migrations/`, `assignments.ts` for absentee/makeup grant | Only whole-batch `max_attempts` exists; no per-absentee grant | exam-ops | S5 | W5 |
| D3.01 | sections | Partial | code reading | `public.test_sections` | `campus-api` `tests.ts:363-419`; `apps/api` `admin-testseries` | `TestEditor.tsx`; `TestBuilderPage.tsx` (bug: can't assign Qs to sections!) | `campus.integration.test.ts` | `20260906000001:63`; `apps/campus-api/src/routes/tests.ts:363` | [Re-checked: pending fix/hardening] Campus works end-to-end; fix `apps/admin` `TestBuilderPage` section attach bug (S2) & add attempt-edit guard (S1) | exam-builder | S1, S2 | W5 |
| D3.02 | section time limits | Partial | code reading | `test_sections.duration_seconds`, `tests.section_time_locked` | `campus-api` `tests.ts`, `attempts.ts` (`sectionClock`); `sections.ts` | `TestEditor.tsx`, `CampusExamPage.tsx` | `sections.test.ts`; `campus.integration.test.ts` | `20261013000001_campus_section_timing.sql`; `packages/assessment-core/src/sections.ts` | [Re-checked: pending fix/hardening] Works in Campus (DB check is `NOT VALID`; ignored by `apps/web` `CBTTestPage.tsx`!) | exam-builder | S1, S2 | W5 |
| D3.03 | section marks | Missing | code reading | None | None | None | None | Searched `test_sections` schema (`20260906000001:63`, `20261013000001`, `20261016000001`) | No configured section total/cap marks (computed implicitly from questions) | exam-builder | S5 | W5 |
| D3.04 | mandatory and optional sections | Missing | code reading | None | None | None | None | Searched `test_sections` schema for `optional`/`mandatory` | All sections mandatory | exam-builder | S5 | W5 |
| D3.05 | section navigation limits | Partial | code reading | `tests.section_time_locked` (boolean: sequential locked vs free) | `attempts.ts` | `CampusExamPage.tsx` | `sections.test.ts` | `20261013000001_campus_section_timing.sql` | Binary locked sequential or unrestricted only; no per-section nav rules or free section tabs | exam-builder | S5 | W5 |
| D3.06 | pools | Partial | code reading | `test_sections.draw_count`, `tests.draw_count` | `campus-api` `tests.ts`, `attempts.ts` (`drawFromPools`) | `TestEditor.tsx` | `pools.test.ts`; `campus.integration.test.ts` | `20261016000001_campus_pools_accommodations.sql`; `packages/assessment-core/src/pools.ts` | [Re-checked: pending fix/hardening] Works end-to-end (bug: `drawCount=0` keeps all; `TestEditor.tsx:68` pool marks bug; equal-marks enforced) | exam-builder | S2, S5 | W5 |
| D3.07 | random questions | Built | test run | `draw_count`, `question_order` | `pools.ts`, `shuffle.ts`, `attempts.ts` | `TestEditor.tsx` | `pools.test.ts`; `shuffle.test.ts`; `campus.integration.test.ts` | `packages/assessment-core/src/pools.ts`; `shuffle.ts` | Pool draw + seeded shuffle works; no topic/difficulty stratified draw | exam-builder | S5 | Done |
| D3.08 | random question order | Partial | code reading | `assignments.shuffle_questions` | `campus-api` `assignments.ts`, `shuffle.ts` | `Assignments.tsx` (single coupled toggle!) | `shuffle.test.ts`; `campus.integration.test.ts` | `apps/campus/src/pages/Assignments.tsx`; `packages/assessment-core/src/shuffle.ts` | UI couples `shuffleQuestions` and `shuffleOptions` into one toggle | exam-builder | S5 | W5 |
| D3.09 | random option order | Partial | code reading | `assignments.shuffle_options` | `campus-api` `assignments.ts`, `shuffle.ts` | `Assignments.tsx` (coupled toggle!) | `shuffle.test.ts`; `campus.integration.test.ts` | `apps/campus/src/pages/Assignments.tsx`; `packages/assessment-core/src/shuffle.ts` | UI couples `shuffleOptions` with `shuffleQuestions`; cannot shuffle independently | exam-builder | S5 | W5 |
| D3.10 | paper sets | Partial | code reading | `assignments.paper_versions` (1–4, A–D) | `campus-api` `assignments.ts`, `attempts.ts` (dealt by roll order) | `Assignments.tsx` | `campus.integration.test.ts` | `20261019000001_campus_question_types.sql:49` | [Downgraded from Built] W0 bug: paper_versions shifts mid-exam if roster changes (attempts.ts:539). Prior note: Shuffle-based sets A–D work; no distinct authored question sets per paper code | exam-builder | S5 | W0 |
| D3.11 | difficulty distribution | Missing | code reading | None | None | None | None | Searched `migrations/`, `pools.ts`, `TestEditor.tsx` for difficulty quota/blueprints | Cannot draw e.g. 5 easy / 10 medium / 5 hard from a pool | exam-builder | S5 | W5 |
| D3.12 | section pass marks | Missing | code reading | None | None | None | None | Searched `test_sections` schema for `pass_marks` | Nothing found | exam-builder | S5, S6 | W5 |
| D3.13 | section negative marking | Missing | code reading | None | None | None | None | Searched `test_sections` schema for `negative_marks` | Nothing found | exam-builder | S5, S6 | W5 |
| D3.14 | optional questions | Missing | code reading | None | None | None | None | Searched `migrations/`, `scoring.ts` for "attempt best K of N" | Nothing found | exam-builder | S5, S6 | W5 |
| D3.15 | group exams | Missing | code reading | None | None | None | None | Searched `migrations/`, `campus-api/src/` for `group_exam` | Nothing found | exam-builder | S5 | W5 |
| D4.01 | attempt limits | Built | test run | `assignments.max_attempts` (1–10) | `campus-api` `assignments.ts`, `attempts.ts` | `Assignments.tsx`, `CampusExamPage.tsx` | `campus.integration.test.ts` | `20261009000001_campus_assessments.sql:179` | Works end-to-end | exam-builder | S1 | Done |
| D4.02 | whole or section timer | Partial | code reading | `tests.duration_seconds`, `test_sections.duration_seconds`, `section_time_locked` | `campus-api` `attempts.ts`, `sections.ts` | `TestEditor.tsx`, `CampusExamPage.tsx` | `sections.test.ts`; `campus.integration.test.ts` | `20261013000001_campus_section_timing.sql` | [Re-checked: pending fix/hardening] Works in Campus (not in `CBTTestPage`) | exam-builder | S2 | W5 |
| D4.03 | free or sequential navigation | Partial | code reading | `tests.section_time_locked` (section level only) | `attempts.ts` | `CampusExamPage.tsx` | `sections.test.ts` | `20261013000001_campus_section_timing.sql` | Section-level sequential only; no per-question sequential mode | exam-builder | S5 | W5 |
| D4.04 | review control | Missing | code reading | None | None | None | None | Searched `assignments` schema for disabling mark-for-review or post-submit review | Mark-for-review always on; no toggle to control review | exam-builder | S5 | W5 |
| D4.05 | backtracking control | Partial | code reading | `tests.section_time_locked` (blocks backtracking between sections) | `attempts.ts` | `CampusExamPage.tsx` | `sections.test.ts` | `20261013000001_campus_section_timing.sql` | No per-question backtracking disable (cannot lock prior answered question) | exam-builder | S5 | W5 |
| D4.06 | answer changes until submit or section lock | Partial | code reading | `test_attempts.status`, `section_time_locked` | `campus-api` `attempts.ts` (`423` on locked section, `409` after submit) | `CampusExamPage.tsx` | `campus.integration.test.ts` | `apps/campus-api/src/services/attempts.ts:690-770` | [Re-checked: pending fix/hardening] Works in Campus (note `apps/api` bypass bug `C2` fixed in S0!) | exam-delivery | S0 | W5 |
| D4.07 | negative marking per question or section | Partial | code reading | `testseries_questions.negative_marks` (per question only) | `scoring.ts` (`mcq`/`tf`/`fib` only) | `TestEditor.tsx` | `scoring.test.ts` | `packages/assessment-core/src/scoring.ts:106-131` | Missing section-level negative marking override & `msq`/`nat` negative marking | evaluation | S6 | W5 |
| D4.08 | auto-submit | Partial | code reading | `test_attempts.submit_reason IN ('manual','timeout','violations','closed','invigilator')` | `attempts.ts` (lazy close on touch + violation cap) | `CampusExamPage.tsx` (client timer fires submit) | `campus.integration.test.ts` | `apps/campus-api/src/services/attempts.ts:248-295`; `CampusExamPage.tsx:838` | No background sweeper auto-submits abandoned expired attempts | exam-delivery | S1 | W5 |
| D4.09 | late grace period or rejection | Missing | code reading | None (hard cutoff `least(now(), expires_at)`) | None | None | None | Searched `migrations/`, `attempts.ts` for `grace` | No configurable late grace period vs hard rejection | exam-builder | S5 | W5 |
| D4.10 | resume control | Partial | code reading | `test_attempts.status='in_progress'` (always resumable) | `POST /my/assignments/:id/start` resumes existing | `CampusExamPage.tsx` (`Resume test`) | `campus.integration.test.ts` | `apps/campus-api/src/services/attempts.ts` | Always allows resume; no policy toggle to disallow resume or require invigilator approval to resume | exam-builder | S5 | W5 |
| D4.11 | result release (immediate, scheduled, manual) | Partial | code reading | `campus.assignments.result_release IN ('immediately','after_close','manual')`, `results_released_at` | `campus-api` `assignments.ts` | `Assignments.tsx` (manual release button) | `campus.integration.test.ts` | `20261009000001_campus_assessments.sql:179` | Missing arbitrary future `scheduled` release timestamp independent of `closes_at` | results | S6 | W5 |
| D4.12 | answer key release | Missing | code reading | None (`resultView` never exposes correct answers/keys) | None | None | None | `apps/campus-api/src/services/attempts.ts:645-663` | No policy or endpoint to release answer keys to students | results | S6 | W5 |
| D4.13 | question feedback timing | Missing | code reading | None | None | None | None | Searched `assignments` schema for `feedback_timing` | No immediate / after-section / after-submit / after-close feedback timing config | exam-builder | S5 | W5 |
| D4.14 | homework versus exam presets | Missing | code reading | None | None | None | None | Searched `assignments.ts`, `Assignments.tsx` for `preset` | Only org-wide defaults exist (`Settings.tsx`); no Homework vs Exam preset selector | exam-builder | S5 | W5 |
| D5.01 | Manual save option | Partial | code reading | test_attempts.answers | PUT /my/attempts/:id/answers | CampusExamPage autosave only (web pending) | campus.integration.test.ts | docs/audit_parts/D.md (D2.02) | Add explicit Save button + feedback in My College exam player [web pending] | exam-delivery | W6 | W6 |
| D5.02 | Partial submission recovery | Partial | code reading | test_attempts | campus-api attempts.ts | CampusExamPage (web pending) | None | docs/audit_parts/D.md (D2.13) | Add offline queue / idempotent batch replay + tests [web pending] | exam-delivery | W6 | W6 |
| D5.03 | Extra time by percentage (UI + audit) | Partial | code reading | campus.attempt_accommodations | campus-api assignments.ts | People/Assignments | campus.integration.test.ts | docs/audit_parts/D.md (D3.02) | Verify atomic audit + UI test for percentage extra time | exam-ops | W0 | W7 |
| D5.04 | Extra time by fixed duration | Missing | code reading | Only percent pre-start / mid-exam minutes | None pre-start fixed | None | None | docs/audit_parts/D.md (D3.03) | Add pre-start fixed-minutes accommodation option | exam-ops | W7 | W7 |
| D5.05 | Separate examination attempt (accommodation) | Missing | code reading | None | None | None | None | docs/audit_parts/D.md (D3.04) | No accommodation-linked alternate/separate attempt grant | exam-ops | W7 | W7 |
| D5.06 | Font-size adjustment in exam player | Missing | code reading | None | None | None (web pending) | None | docs/audit_parts/D.md (D3.08) | Add accessible font-size toggle persisted locally [web pending] | exam-delivery | W6 | W6 |
| D5.07 | High-contrast mode in exam player | Missing | code reading | None | None | None (web pending) | None | docs/audit_parts/D.md (D3.09) | Add high-contrast theme toggle meeting WCAG AAA [web pending] | exam-delivery | W6 | W6 |
| E1.01 | Full screen | Partial | code reading | `assignments.proctoring.requireFullscreen` | `campus-api` `student.ts`, `attempts.ts` | `apps/web` `CampusExamPage.tsx`, `useLockdown.ts` [web pending] | None (no UI test) | `apps/web/src/features/campus/useLockdown.ts:19-34,179` | [Downgraded from Built] No automated UI test; web pending verification. Prior note: Works end-to-end with browser fallback if `!fullscreenSupported()` (hold: no new `apps/web` UI without owner naming page) | exam-delivery | S5 | W6 |
| E1.02 | question palette | Partial | code reading | N/A | N/A | `apps/web` `CampusExamPage.tsx:383-420` (desktop aside + mobile `Sheet`) [web pending] | None (no UI test) | `apps/web/src/pages/campus/CampusExamPage.tsx:383-420` | [Downgraded from Built] No automated UI test; web pending verification. Prior note: Works in `CampusExamPage` (`CBTTestPage` lacks mobile sheet; S2/S5) | exam-delivery | S5 | W6 |
| E1.03 | answered status | Partial | code reading | `test_attempts.answers` (`status` field) | `campus-api` `attempts.ts` | `CampusExamPage.tsx:58-78,383-420` [web pending] | `scoring.test.ts` (status rules) | `apps/web/src/pages/campus/CampusExamPage.tsx:58-78` | [Downgraded from Built] Unit test only (scoring.test.ts); no UI test; web pending verification. Prior note: Works in `CampusExamPage` (answered/skipped/marked/not_visited) | exam-delivery | S5 | W6 |
| E1.04 | mark for review | Partial | code reading | `test_attempts.answers` (`marked_for_review`/`answered_marked`) | `campus-api` `attempts.ts:747-761` | `CampusExamPage.tsx` [web pending] | `scoring.test.ts` | `apps/campus-api/src/services/attempts.ts:747-761`; `CampusExamPage.tsx:948` | Backend bug: omitting `selectedOptions`/`natValue` wipes saved answer (triggered when `natDraft` ends in `.`/`e`/`+`/`-`!) | exam-delivery | S1 | W6 |
| E1.05 | clear response | Partial | code reading | `test_attempts.answers` | `campus-api` `attempts.ts` | `CampusExamPage.tsx:1056-1063` [web pending] | `campus.integration.test.ts` | `apps/web/src/pages/campus/CampusExamPage.tsx:1056-1063` | [Downgraded from Built] CBTTestPage clearResponse sends {} bug (D1.07, asks owner before web edit). Prior note: Works in `CampusExamPage` (`CBTTestPage` sends `{}` bug) | exam-delivery | S2 | W0 |
| E1.06 | previous/next | Partial | code reading | N/A | N/A | `CampusExamPage.tsx:1182-1197` [web pending] | None (no UI test) | `apps/web/src/pages/campus/CampusExamPage.tsx:1182-1197` | [Downgraded from Built] No automated UI test; web pending verification. Prior note: Works in `CampusExamPage` | exam-delivery | S5 | W6 |
| E1.07 | section switching | Partial | code reading | `test_sections`, `test_attempts.current_section` | `POST /my/attempts/:id/sections/finish` | `CampusExamPage.tsx` (sequential timed sections only) [web pending] | `sections.test.ts`; `campus.integration.test.ts` | `apps/web/src/pages/campus/CampusExamPage.tsx:399,645` | Timed locked advance works; no free clickable section tabs for unlocked multi-section tests [Partial: web pending] | exam-delivery | S5 (wait `apps/web` page) | W6 |
| E1.08 | countdown | Partial | code reading | `test_attempts.expires_at`, `section_started_at` | `campus-api` returns `serverNow` + `expiresAt` | `CampusExamPage.tsx:515-518,830-841` [web pending] | `sections.test.ts` | `apps/web/src/pages/campus/CampusExamPage.tsx:515-518` | [Downgraded from Built] Unit test only (sections.test.ts); no UI test; web pending verification. Prior note: Server-offset countdown works in `CampusExamPage` (`CBTTestPage` lacks `serverNow`) | exam-delivery | S2 | W6 |
| E1.09 | autosave indicator | Partial | code reading | `test_attempts.answers` | `PUT /my/attempts/:id/answers/:questionId` | `CampusExamPage.tsx:1084-1097,1118-1131` + `sessionStorage`/`localStorage`/`keepalive` [web pending] | `campus.integration.test.ts` | `apps/web/src/pages/campus/CampusExamPage.tsx:1084-1131` | [Downgraded from Built] No automated UI test; missing in CBTTestPage/MockTestPage; web pending. Prior note: Works in `CampusExamPage` (missing in `CBTTestPage`/`MockTestPage`) | exam-delivery | S2 | W6 |
| E1.10 | connection status | Partial | code reading | `test_attempts.last_seen_at` | `POST /my/attempts/:id/heartbeat` | `CampusExamPage.tsx` (`BrowserCheck` pre-start + save error banner) [web pending] | None (no UI test) | `apps/web/src/pages/campus/CampusExamPage.tsx:249-277,1118` | No live persistent online/offline indicator pill inside `ExamRunner` [Partial: web pending] | exam-delivery | S5 (wait `apps/web` page) | W6 |
| E1.11 | instructions during exam | Missing | code reading | `assignments.instructions` | Already returned in `AttemptView`? (needs check) | Only rendered in `ExamIntro` pre-start (`CampusExamPage.tsx:125`) [web pending] | None | `apps/web/src/pages/campus/CampusExamPage.tsx:125,1071-1200` | No instructions drawer/modal button while taking the exam [Partial: web pending] | exam-delivery | S5 (wait `apps/web` page) | W6 |
| E2.01 | Keyboard navigation | Partial | code reading | N/A | N/A | `CampusExamPage.tsx` (`role="radiogroup"`, buttons, focusable controls) [web pending] | None (no UI test) | `apps/web/src/pages/campus/CampusExamPage.tsx:314-345` | Basic tab/enter focus only; no exam keyboard shortcuts (e.g., arrow Next/Prev, option A–D, M for mark) [Partial: web pending] | exam-delivery | S5 (wait `apps/web` page) | W6 |
| E2.02 | equations and images | Missing | code reading | None | None | Plain text `whitespace-pre-wrap` only [web pending] | None | Searched `package.json`, `CampusExamPage.tsx` for KaTeX/MathJax/`<img` | No equation rendering or question images [Partial: web pending] | exam-delivery | S4, S5 (wait `apps/web` page) | W6 |
| E2.03 | permitted calculator | Missing | code reading | None | None | None [web pending] | None | Searched `apps/web/src/`, `campus-api/src/` for `calculator` | Nothing found [Partial: web pending] | exam-delivery | S5 (wait `apps/web` page) | W6 |
| E2.04 | scientific calculator | Missing | code reading | None | None | None [web pending] | None | Searched `apps/web/src/`, `campus-api/src/` for `calculator` | Nothing found [Partial: web pending] | exam-delivery | S5 (wait `apps/web` page) | W6 |
| E2.05 | scratchpad | Missing | code reading | None | None | None [web pending] | None | Searched `apps/web/src/`, `campus-api/src/` for `scratchpad` | Nothing found [Partial: web pending] | exam-delivery | S5 (wait `apps/web` page) | W6 |
| E2.06 | language selector | Partial | code reading | `starter_code` languages (`js`/`py`/`java`/`cpp`) | `campus-api` `student.ts/run` | `CodingQuestion.tsx` (coding lang only) [web pending] | None | `apps/web/src/pages/campus/CampusExamPage.tsx:1032-1039` | Coding language only; no exam paper/UI language selector [Partial: web pending] | exam-delivery | S5 (wait `apps/web` page) | W6 |
| E2.07 | accessibility controls | Missing | code reading | None | None | Standard ARIA attributes only [web pending] | None | Searched `CampusExamPage.tsx` for font-size/contrast/zoom/dyslexia controls | No in-exam accessibility control panel (font scaling, high contrast, reduced motion toggle) [Partial: web pending] | exam-delivery | S5 (wait `apps/web` page) | W6 |
| E2.08 | auto-submit | Partial | code reading | `test_attempts.submit_reason` | `attempts.ts` (timeout on touch + violation cap) | `CampusExamPage.tsx:838` [web pending] | `campus.integration.test.ts` | `apps/campus-api/src/services/attempts.ts:248-295` | No server background sweeper to close abandoned expired attempts | exam-delivery | S1 | W6 |
| E2.09 | receipt and attempt ID | Missing | code reading | `test_attempts.id`, `attempt_number`, `submitted_at` | `GET /my/attempts/:id` | `CampusResultPage.tsx` shows `Attempt N` + URL has ID [web pending] | None | `apps/web/src/pages/campus/CampusResultPage.tsx:96-129` | No explicit printable/downloadable submission receipt displaying attempt ID, timestamp, answered counts, and integrity hash [Partial: web pending] | exam-delivery | S1, S5 (wait `apps/web` page) | W6 |
| E3.01 | Question time limits | Missing | code reading | None | None | None [web pending] | None | Searched `testseries_questions`, `attempts.ts` for per-question time limit | Only whole-test and section-level time limits exist [Partial: web pending] | exam-delivery | S5 | W6 |
| E3.02 | adaptive exams | Missing | code reading | None | None | None [web pending] | None | Searched `migrations/`, `apps/`, `packages/` for `adaptive`/`IRT`/`CAT` | Nothing found [Partial: web pending] | exam-delivery | S5 | W6 |
| E3.03 | multi-language papers | Missing | code reading | None | None | None [web pending] | None | Searched `migrations/`, `apps/` for multi-language/bilingual exam papers | Nothing found [Partial: web pending] | exam-delivery | S4, S5 | W6 |
| E3.04 | offline exam centre | Missing | code reading | None | None | None (`sessionStorage`/`localStorage` hold unsynced edits only) [web pending] | None | Searched `apps/`, `packages/` for service worker/IndexedDB/offline sync | No offline exam package, local centre server, or deferred sync [Partial: web pending] | exam-delivery | S5 (`EXT`: optional local pkg) | W6 |
| E3.05 | low-bandwidth mode | Missing | code reading | None | None | None [web pending] | None | Searched `apps/`, `packages/` for `low_bandwidth`/`data_saver` | Nothing found [Partial: web pending] | exam-delivery | S5 | W6 |
| E4.01 | Schedule conflict detection (general) | Missing | code reading | None | None | None | None | docs/audit_parts/C_E.md (E1.05) | No room/batch/window overlap detection | exam-ops | W7 | W7 |
| E4.02 | Student schedule conflict detection | Missing | code reading | None | None | None | None | docs/audit_parts/C_E.md (E1.06) | No overlapping-exam check per student | exam-ops | W7 | W7 |
| E4.03 | Faculty schedule conflict detection | Missing | code reading | None | None | None | None | docs/audit_parts/C_E.md (E1.07) | No overlapping-invigilation check per faculty | exam-ops | W7 | W7 |
| E4.04 | Automatic exam activation | Missing | code reading | None | None | None | None | docs/audit_parts/C_E.md (E1.14) | No scheduler job flipping scheduled->active | exam-ops | W7 | W7 |
| E4.05 | Automatic exam closure & force-submit | Partial | code reading | test_attempts | campus-api internal/scheduler (no caller!) | None | None | docs/audit_parts/C_E.md (E1.15) | No active cron caller for /campus/internal/scheduler | exam-ops | W0 | W7 |
| E4.06 | Examination centre creation | Missing | code reading | None | None | None | None | docs/audit_parts/C_E.md (E2.01) | No exam centres table/API/UI | exam-ops | W7 | W7 |
| E4.07 | Computer lab management | Missing | code reading | None | None | None | None | docs/audit_parts/C_E.md (E2.02) | No lab inventory/workstations CRUD | exam-ops | W7 | W7 |
| E4.08 | Room seating capacity | Missing | code reading | None | None | None | None | docs/audit_parts/C_E.md (E2.04) | No room capacity enforcement | exam-ops | W7 | W7 |
| E4.09 | Computer/seat allocation | Missing | code reading | None | None | None | None | docs/audit_parts/C_E.md (E2.05) | No workstation/seat mapping | exam-ops | W7 | W7 |
| E4.10 | Student seating assignment | Missing | code reading | None | None | None | None | docs/audit_parts/C_E.md (E2.06) | No roll-number seating plan generator | exam-ops | W7 | W7 |
| E4.11 | Centre-wise attendance & incident reports | Missing | code reading | None | None | None | None | docs/audit_parts/C_E.md (E2.08-E2.09) | No centre-scoped attendance or incident rollup | exam-ops | W7 | W7 |
| E4.12 | Centre-wise performance reports | Missing | code reading | None | None | None | None | docs/audit_parts/C_E.md (E2.10) | No centre-scoped score comparison report | analytics | W7 | W11 |
| F1.01 | Calendar | Missing | code reading | None | None | None | None | Searched `apps/campus/src/`, `campus-api/src/` for `calendar` | List view only (`Assignments.tsx`), no calendar view | exam-ops | S5 | W7 |
| F1.02 | timetable | Missing | code reading | None | None | None | None | Searched `migrations/`, `apps/campus/src/` for `timetable` | Nothing found | exam-ops | S5 | W7 |
| F1.03 | bulk scheduling | Missing | code reading | None | None | None | None | Searched `campus-api/src/`, `apps/campus/src/` for bulk assignment scheduling | Single assignment create only | exam-ops | S5 | W7 |
| F1.04 | simultaneous exams | Partial | code reading | `campus.assignments` (`opens_at`/`closes_at` overlap allowed) | `campus-api` `assignments.ts` | `Assignments.tsx` | `campus.integration.test.ts` | `20260906000001:155` (`uq_test_attempts_in_progress` omits `assignment_id`!) | DB bug blocks concurrent attempts across same `test_id`; no conflict/clash detector for overlapping student exams | exam-ops | S1, S5 | W7 |
| F1.05 | rooms and labs | Missing | code reading | None | None | None | None | Searched `migrations/`, `campus-api/src/` for `rooms`/`venues`/`seating` | Nothing found | exam-ops | S5 | W7 |
| F1.06 | invigilator assignment | Missing | code reading | None (`invigilator` role is org-wide) | None | None | None | `20261008000002_campus_tenancy.sql`; `assignments.ts` | No per-exam/per-room/per-candidate invigilator assignment | exam-ops | S5 | W7 |
| F1.07 | attendance | Missing | code reading | None | None | None | None | Searched `migrations/`, `campus-api/src/` for `attendance` | Live board infers started vs not-started only; no attendance sheet/status | exam-ops | S5 | W7 |
| F1.08 | check-in | Missing | code reading | None | None | None | None | Searched `migrations/`, `campus-api/src/` for `check_in`/`checkin` | Nothing found | exam-ops | S5 | W7 |
| F1.09 | admit cards | Missing | code reading | None | None | None | None | Searched `migrations/`, `campus-api/src/` for `admit_card`/`hall_ticket` | Nothing found | exam-ops | S5 | W7 |
| F1.10 | identity verification | Missing | code reading | None | None | None | None | Searched `migrations/`, `campus-api/src/` for `enrolment_photo`/`id_verify` | Nothing found | exam-ops | S5, S7 | W7 |
| F1.11 | start authorisation | Missing | code reading | None | None | None | None | Searched `migrations/`, `attempts.ts` for `access_code`/`authorise`/`approve_start` | No exam password, invigilator gate, or room-IP start authorisation | exam-ops | S5 | W7 |
| F2.01 | Delayed start | Missing | code reading | None (no shift-window helper) | `PATCH /assignments/:id` (manual only, no UI edit) | None | None | `apps/campus-api/src/routes/assignments.ts:116` | No delayed-start action shifting window for affected candidates/batch | exam-ops | S5 | W7 |
| F2.02 | extra time | Partial | code reading | `campus.assignment_accommodations` (`extra_percent`), `attempt_adjustments` (`extend`) | `PUT/DELETE .../accommodations/:studentId`, `POST .../attempts/:id/extend` | `AssignmentResults.tsx` (`ExtraTime`), `LiveBoard.tsx` (`+Time`) | `campus.integration.test.ts` | `20261016000001:22`; `20261014000001:39`; `LiveBoard.tsx`; `AssignmentResults.tsx` | [Downgraded from Built] W0 bug: extendAttempt audit log is non-atomic. Prior note: Pre-start % & mid-attempt minutes work (note: pre-start applies only to attempts started after setting; no edit UI for existing accommodation) | exam-ops | S5 | W0 |
| F2.03 | emergency pause | Missing | code reading | None (`test_attempts.status` has only `in_progress`/`completed`) | None | None | None | `20260906000001_testseries_core.sql:132` | Cannot pause/resume an individual attempt or whole active exam | exam-ops | S1, S5 | W7 |
| F2.04 | interruption handling | Missing | code reading | None | None | None | None | Searched `migrations/`, `campus-api/src/` for `interruption` | No structured interruption log, clock freeze, or compensation flow | exam-ops | S5 | W7 |
| F2.05 | rescheduling | Missing | code reading | None | None | None | None | Searched `assignments.ts`, `Assignments.tsx` for `reschedule` | Cannot reschedule with history + automatic candidate notifications | exam-ops | S5 | W7 |
| F2.06 | authorised reopening | Missing | code reading | None (no `completed -> in_progress` path) | None | None | None | `20260906000001_testseries_core.sql:132` | Cannot reopen an accidentally submitted/terminated attempt with audit approval | exam-ops | S1, S5 | W7 |
| F2.07 | network recovery | Partial | code reading | `test_attempts.answers` + `sessionStorage`/`localStorage` fallback | `PUT /my/attempts/:id/answers/:qId` (`keepalive`, retry) | `CampusExamPage.tsx` (`online` listener + `Retry now` + `Resume`) [web pending] | `campus.integration.test.ts` (server resume) | `apps/web/src/pages/campus/CampusExamPage.tsx:766-815` | [Downgraded from Built] No automated disconnect/reconnect UI test; web pending. Prior note: Works for single-attempt disconnect recovery (no automated disconnect count/offline-centre sync) | exam-delivery | S1 | W6 |
| F2.08 | incident reporting | Partial | code reading | `campus.incident_reviews` (`no_issue`/`warning`/`malpractice`) | `POST .../attempts/:id/reviews` | `LiveBoard.tsx` (`Review`) | `campus.integration.test.ts` | `20261014000001_campus_invigilation.sql:55`; `LiveBoard.tsx` | Staff review note on attempt only; no student/proctor technical-issue reporting or ticket workflow | exam-ops | S5, S7 | W7 |
| F2.09 | accessibility accommodations | Partial | code reading | `campus.assignment_accommodations` (`extra_percent` 1–100, `note`) | `GET/PUT/DELETE .../accommodations` | `AssignmentResults.tsx` (`ExtraTime`) | `campus.integration.test.ts` | `20261016000001_campus_pools_accommodations.sql:22` | Extra time only; missing scribe, large-font/contrast, breaks, exemption from webcam/fullscreen, standing profile-level accommodations | exam-ops | S5, S9 | W7 |
| F3.01 | False-positive handling workflow | Partial | code reading | campus.incident_reviews | campus-api incidents routes | Integrity.tsx | campus.integration.test.ts | docs/audit_parts/F.md (F9.01) | Add dismiss-as-false-positive reason codes & rate tracking | proctoring | W10 | W10 |
| F3.02 | Webcam & screen recording disclosure | Partial | code reading | consent flags | student.ts:128 strips consent.webcam (W0 bug!) | CampusExamPage | None | docs/audit_parts/F.md (F9.05) | W0 bug: student.ts strips consent.webcam; screen recording disclosure missing | compliance | W0 | W10 |
| F3.03 | Privacy audit report | Missing | code reading | None | None | None | None | docs/audit_parts/F.md (F9.09) | No DPDP/privacy compliance audit view or export | compliance | W14 | W14 |
| F3.04 | Candidate consent record history | Partial | code reading | test_attempts.consent | student.ts | CampusExamPage | None | docs/audit_parts/F.md (F9.04) | No immutable consent ledger across versions/exams | compliance | W14 | W14 |
| G1.01 | tab switch | Partial | code reading | `campus.proctoring_events` (`tab_switch`) | `POST /my/attempts/:id/events` | `useLockdown.ts:81` (`visibilitychange`), `LiveBoard.tsx` | `proctoring.test.ts`; `campus.integration.test.ts` | `apps/web/src/features/campus/useLockdown.ts:81`; `packages/assessment-core/src/proctoring.ts` | [Re-checked: pending fix/hardening] Works end-to-end (note S0 RLS lock & S1 race fix on warn-first) | proctoring | S0, S1 | W10 |
| G1.02 | focus loss | Partial | code reading | `campus.proctoring_events` (`window_blur`) | `POST /my/attempts/:id/events` | `useLockdown.ts:85` (`blur`), `LiveBoard.tsx` | `proctoring.test.ts`; `campus.integration.test.ts` | `apps/web/src/features/campus/useLockdown.ts:85` | [Re-checked: pending fix/hardening] Works end-to-end (note S0 RLS lock & S1 race fix) | proctoring | S0, S1 | W10 |
| G1.03 | full-screen exit | Partial | code reading | `campus.proctoring_events` (`fullscreen_exit`) | `POST /my/attempts/:id/events` | `useLockdown.ts:69-75`, `CampusExamPage.tsx`, `LiveBoard.tsx` | `proctoring.test.ts`; `campus.integration.test.ts` | `apps/web/src/features/campus/useLockdown.ts:69-75` | [Re-checked: pending fix/hardening] Works end-to-end where browser supports Fullscreen API (S0/S1 hardening) | proctoring | S0, S1 | W10 |
| G1.04 | copy/paste | Partial | code reading | `campus.proctoring_events` (`copy`, `paste`, `large_paste`) | `POST /my/attempts/:id/events` | `useLockdown.ts:104-122` (capture-phase block + drop) | `proctoring.test.ts`; `campus.integration.test.ts` | `apps/web/src/features/campus/useLockdown.ts:104-122` | [Re-checked: pending fix/hardening] Works end-to-end (S0 RLS lock) | proctoring | S0 | W10 |
| G1.05 | cut prevention | Partial | code reading | `campus.proctoring_events` (logs `copy`) | `POST /my/attempts/:id/events` | `useLockdown.ts:116` (`cut` capture-phase block) | `proctoring.test.ts` | `apps/web/src/features/campus/useLockdown.ts:116` | [Re-checked: pending fix/hardening] Blocked end-to-end; minor: logs under `'copy'` rather than distinct `'cut'` event | proctoring | S7 | W0 |
| G1.06 | right-click | Partial | code reading | `campus.proctoring_events` (`context_menu`) | `POST /my/attempts/:id/events` | `useLockdown.ts:117` | `proctoring.test.ts` | `apps/web/src/features/campus/useLockdown.ts:117` | [Re-checked: pending fix/hardening] Works end-to-end (S0 RLS lock) | proctoring | S0 | W10 |
| G1.07 | shortcuts | Partial | code reading | `campus.proctoring_events` (`devtools_open`, `screenshot_key`) | `POST /my/attempts/:id/events` | `useLockdown.ts:147-159` | `proctoring.test.ts` | `apps/web/src/features/campus/useLockdown.ts:147-159` | Blocks F12, Ctrl/Cmd+Shift+I/J/C, Ctrl/Cmd+U; detects PrintScreen/Win+Shift+S/Cmd+Shift+3/4/5; misses Ctrl+P/S/F/T/W/N | proctoring | S7 | W10 |
| G1.08 | print prevention | Missing | code reading | None | None | None | None | Searched `useLockdown.ts`, `CampusExamPage.tsx`, `index.css` for `beforeprint`/`@media print` | No print shortcut block, `beforeprint` event, or `@media print` hide rule | proctoring | S7 | W10 |
| G1.09 | dev-tools signals | Partial | code reading | `campus.proctoring_events` (`devtools_open`) | `POST /my/attempts/:id/events` | `useLockdown.ts:140-154`, `LiveBoard.tsx` | `proctoring.test.ts` | `apps/web/src/features/campus/useLockdown.ts:140-154` | [Re-checked: pending fix/hardening] Works end-to-end (heuristic window-gap can false-positive on sidebars) | proctoring | S7 | W10 |
| G1.10 | leave-page warning | Partial | code reading | N/A | `keepalive` flush on `pagehide` | `CampusExamPage.tsx:786-800,869-873` (`beforeunload`) [web pending] | None (no UI test) | `apps/web/src/pages/campus/CampusExamPage.tsx:869-873` | [Downgraded from Built] No automated UI test; web pending. Prior note: Works end-to-end | proctoring | S5 | W6 |
| G1.11 | multiple login | Missing | code reading | None (no concurrent session lock) | None (`campus-api` lacks `sessionGuard` too!) | None | None | Searched `campus-api/src/`, `apps/api/src/` for concurrent login blocking | Only detects `device_change` on active attempt (partially); does not block multiple logins | proctoring | S2, S7 | W10 |
| G1.12 | session/device binding | Partial | code reading | `test_attempts.{device_id, start_ip, device_info}`, `public.user_devices` | `campus-api` `guardDevice` (missing on 4 endpoints!) | `apps/campus` `device.ts`; `apps/web` `deviceHeaders` | `device.test.ts`; `campus.integration.test.ts` | `apps/campus-api/src/routes/student.ts:135,160,172,194`; `device.ts` | **Bypassed** on `GET /attempts/:id`, `POST /run`, `POST /sections/finish`, `POST /submit` | proctoring | S1 | W0 |
| G1.13 | heartbeat | Built | code reading | `test_attempts.last_seen_at` | `POST /my/attempts/:id/heartbeat` | `CampusExamPage.tsx:853-866` (30s interval), `LiveBoard.tsx` | `campus.integration.test.ts` | `apps/web/src/pages/campus/CampusExamPage.tsx:853-866` | Works end-to-end (flags offline >60s on LiveBoard) | proctoring | S1 | Done |
| G1.14 | network anomalies | Partial | code reading | `test_attempts.start_ip` | `Integrity.tsx` (`sharedIps`), `LiveBoard` (offline >60s) | `Integrity.tsx`, `LiveBoard.tsx` | `campus.integration.test.ts` | `apps/campus-api/src/routes/assignments.ts:409` | Tracks shared IPs & offline >60s only; no disconnect-count, IP-change event, latency, or VPN/proxy signals | proctoring | S7 | W10 |
| G2.01 | initial face check | Blocked | code reading | None | None | None | None | Searched `package.json`, `apps/`, `packages/` for MediaPipe/face-api/TFJS/ONNX | [EXT-FACE-AUDIO-ML] Nothing found (`CameraCheck` is plain preview only) | proctoring | S7 (`EXT`: ML) | Blocked |
| G2.02 | match to enrolment photo | Blocked | code reading | None | None | None | None | Searched `migrations/`, `apps/` for `enrolment_photo`/face match | [EXT-FACE-AUDIO-ML] Nothing found | proctoring | S7 (`EXT`: ML) | Blocked |
| G2.03 | face presence | Blocked | code reading | None | None | None | None | Searched `apps/`, `packages/` for face detection | [EXT-FACE-AUDIO-ML] Nothing found | proctoring | S7 (`EXT`: ML) | Blocked |
| G2.04 | multiple faces | Blocked | code reading | None | None | None | None | Searched `apps/`, `packages/` for face detection | [EXT-FACE-AUDIO-ML] Nothing found | proctoring | S7 (`EXT`: ML) | Blocked |
| G2.05 | face not visible | Blocked | code reading | None | None | None | None | Searched `apps/`, `packages/` for face detection | [EXT-FACE-AUDIO-ML] Nothing found | proctoring | S7 (`EXT`: ML) | Blocked |
| G2.06 | face out of frame | Blocked | code reading | None | None | None | None | Searched `apps/`, `packages/` for face detection | [EXT-FACE-AUDIO-ML] Nothing found | proctoring | S7 (`EXT`: ML) | Blocked |
| G2.07 | head movements | Blocked | code reading | None | None | None | None | Searched `apps/`, `packages/` for head-pose/gaze | [EXT-FACE-AUDIO-ML] Nothing found | proctoring | S7 (`EXT`: ML) | Blocked |
| G2.08 | prolonged looking away | Blocked | code reading | None | None | None | None | Searched `apps/`, `packages/` for gaze/looking-away | [EXT-FACE-AUDIO-ML] Nothing found | proctoring | S7 (`EXT`: ML) | Blocked |
| G2.09 | substitution | Blocked | code reading | None | None | None | None | Searched `apps/`, `packages/` for face substitution/identity drift | [EXT-FACE-AUDIO-ML] Nothing found | proctoring | S7 (`EXT`: ML) | Blocked |
| G2.10 | extra person | Blocked | code reading | None | None | None | None | Searched `apps/`, `packages/` for person detection | [EXT-FACE-AUDIO-ML] Nothing found | proctoring | S7 (`EXT`: ML) | Blocked |
| G2.11 | obstruction | Blocked | code reading | None | None | None | None | Searched `useWebcamSnapshots.ts` for black/covered frame check | [EXT-FACE-AUDIO-ML] Not checked (captures dark/covered frames as JPEGs) | proctoring | S7 (`EXT`: ML/CV) | Blocked |
| G2.12 | camera disabled | Partial | code reading | `campus.proctoring_events` (`camera_off`) | `POST /my/attempts/:id/events` | `useWebcamSnapshots.ts:74-86` | `proctoring.test.ts`; `campus.integration.test.ts` | `apps/web/src/features/campus/useWebcamSnapshots.ts:74-86` | Fires once when camera missing/refused/ended; does not track repeated toggles or recovery | proctoring | S7 | W10 |
| G2.13 | microphone monitoring | Blocked | code reading | None (`getUserMedia` sets `audio: false`) | None | None | None | `apps/web/src/features/campus/useWebcamSnapshots.ts:19` | [EXT-FACE-AUDIO-ML] Explicitly disabled (`audio: false`) | proctoring | S7 (`EXT`: audio/ML) | Blocked |
| G2.14 | suspicious audio | Blocked | code reading | None | None | None | None | Searched `apps/`, `packages/` for Web Audio / VAD | [EXT-FACE-AUDIO-ML] Nothing found | proctoring | S7 (`EXT`: audio/ML) | Blocked |
| G2.15 | background speech | Blocked | code reading | None | None | None | None | Searched `apps/`, `packages/` for speech detection | [EXT-FACE-AUDIO-ML] Nothing found | proctoring | S7 (`EXT`: audio/ML) | Blocked |
| G2.16 | periodic identity check | Blocked | code reading | None | None | None | None | Searched `apps/`, `packages/` for identity match | [EXT-FACE-AUDIO-ML] Random JPEG snapshots only; no automated periodic identity comparison | proctoring | S7 (`EXT`: ML) | Blocked |
| G2.17 | mismatch alert | Blocked | code reading | None | None | None | None | Searched `apps/`, `packages/` for `mismatch` alert | [EXT-FACE-AUDIO-ML] Nothing found | proctoring | S7 (`EXT`: ML) | Blocked |
| G2.18 | snapshots | Partial | code reading | `campus.proctoring_snapshots` (`bytea` <=45KB, max 40, trigger) | `POST /my/attempts/:id/snapshots`, `GET .../snapshots` | `useWebcamSnapshots.ts`; `Integrity.tsx` (`SnapshotsDialog`) | `proctoring_snapshots.sql`; `campus.integration.test.ts` | `20261107000001_proctoring_snapshots.sql`; `attempts.ts:857-876` | Server doesn't check `attempt.consent`, TOCTOU on count/gap, stored in DB `bytea` not object storage, retention UI absent (hardcoded "90 days") | proctoring | S1, S7 (`EXT`: object storage) | W10 |
| G2.19 | recorded video review | Blocked | code reading | None | None | None | None | Searched `package.json`, `apps/` for `MediaRecorder`/video storage | [EXT-OBJECT-STORAGE] Snapshots only; no video recording or playback | proctoring | S7 (`EXT`: storage/WebRTC) | Blocked |
| G2.20 | AI incident summaries | Blocked | code reading | None | None | None | None | Searched `campus-api/src/`, `apps/api/src/` for AI proctoring summary | [EXT-AI-PROVIDER] Nothing found (human-review-only evidence rule applies) | ai-assist | S10 (`EXT`: AI) | Blocked |
| G3.01 | share permission | Missing | code reading | None | None | None | None | Searched `apps/` for `getDisplayMedia` | Nothing found | proctoring | S7 | W10 |
| G3.02 | recording | Blocked | code reading | None | None | None | None | Searched `apps/` for screen `MediaRecorder` | [EXT-AV-STREAM] Nothing found | proctoring | S7 (`EXT`: object storage) | Blocked |
| G3.03 | multiple displays | Partial | code reading | `campus.proctoring_events` (`multiple_screens`) | `POST /my/attempts/:id/events` | `useLockdown.ts:135-138` (`screen.isExtended`) | `proctoring.test.ts` | `apps/web/src/features/campus/useLockdown.ts:135-138` | Chromium `screen.isExtended` heuristic only (unsupported in Firefox/Safari; not OS-level) | proctoring | S7 (`EXT`: native client) | W10 |
| G3.04 | screen switching | Blocked | code reading | None | None | None | None | Searched `apps/`, `packages/` for OS screen-switch detection | [EXT-NATIVE-SEB] Browser blur/tab only, not native screen switching | proctoring | S7 (`EXT`: native client) | Blocked |
| G3.05 | unauthorised applications (native client) | Blocked | code reading | None | None | None | None | Searched repo for Electron/Tauri/native client | [EXT-NATIVE-SEB] Zero native client code exists | proctoring | S7 (`EXT`: native client) | Blocked |
| G3.06 | navigation monitoring | Blocked | code reading | `campus.proctoring_events` (`tab_switch`/`window_blur`) | `POST /my/attempts/:id/events` | `useLockdown.ts` | `proctoring.test.ts` | `apps/web/src/features/campus/useLockdown.ts` | [EXT-NATIVE-SEB] Detects leaving exam tab only; cannot see destination URLs or other tabs | proctoring | S7 | Blocked |
| G3.07 | external site alerts | Blocked | code reading | None | None | None | None | Searched `apps/`, `packages/` for external URL monitoring | [EXT-NATIVE-SEB] Nothing found (requires browser extension/SEB/native) | proctoring | S7 (`EXT`: native/SEB) | Blocked |
| G3.08 | prohibited resources | Blocked | code reading | None | None | None | None | Searched `apps/`, `packages/` for prohibited-resource rules | [EXT-NATIVE-SEB] Nothing found | proctoring | S7 (`EXT`: native/SEB) | Blocked |
| G3.09 | remote desktop signals | Blocked | code reading | None | None | None | None | Searched `apps/`, `packages/` for RDP/AnyDesk/VNC detection | [EXT-NATIVE-SEB] Nothing found (requires native client) | proctoring | S7 (`EXT`: native client) | Blocked |
| G3.10 | recording review | Blocked | code reading | None | None | None | None | Searched `apps/campus` for screen recording player | [EXT-OBJECT-STORAGE] Nothing found | proctoring | S7 (`EXT`: object storage) | Blocked |
| G3.11 | live screen view | Blocked | code reading | None | None | None | None | Searched `package.json`, `apps/` for WebRTC/LiveKit/Agora | [EXT-AV-STREAM] Nothing found | proctoring | S7 (`EXT`: WebRTC) | Blocked |
| G4.01 | restricted environment | Blocked | code reading | None | None | None | None | Searched repo for `SafeExamBrowser`/`SEB`/`BEK`/`ConfigKey` | [EXT-NATIVE-SEB] Nothing found | proctoring | S7 (`EXT`: SEB/native) | Blocked |
| G4.02 | disabled navigation | Blocked | code reading | None | None | None | None | Searched repo for SEB config | [EXT-NATIVE-SEB] Nothing found | proctoring | S7 (`EXT`: SEB) | Blocked |
| G4.03 | allowed URLs | Blocked | code reading | None | None | None | None | Searched repo for SEB URL filter | [EXT-NATIVE-SEB] Nothing found | proctoring | S7 (`EXT`: SEB) | Blocked |
| G4.04 | application restrictions | Blocked | code reading | None | None | None | None | Searched repo for SEB app restrictions | [EXT-NATIVE-SEB] Nothing found | proctoring | S7 (`EXT`: SEB/native) | Blocked |
| G4.05 | shortcut restrictions | Blocked | code reading | None | None | None | None | Searched repo for SEB OS-level shortcut lock | [EXT-NATIVE-SEB] Nothing found | proctoring | S7 (`EXT`: SEB/native) | Blocked |
| G4.06 | protected configuration | Blocked | code reading | None | None | None | None | Searched repo for `.seb` encrypted config | [EXT-NATIVE-SEB] Nothing found | proctoring | S7 (`EXT`: SEB) | Blocked |
| G4.07 | VM detection | Blocked | code reading | None | None | None | None | Searched repo for VM detection | [EXT-NATIVE-SEB] Nothing found | proctoring | S7 (`EXT`: SEB/native) | Blocked |
| G4.08 | certificate pinning | Blocked | code reading | None | None | None | None | Searched repo for certificate pinning | [EXT-NATIVE-SEB] Nothing found | proctoring | S7 (`EXT`: SEB/native) | Blocked |
| G4.09 | per-exam configuration | Blocked | code reading | None | None | None | None | Searched `assignments` schema for SEB config | [EXT-NATIVE-SEB] Nothing found | proctoring | S7 (`EXT`: SEB) | Blocked |
| G4.10 | LMS integration | Blocked | code reading | None | None | None | None | Searched repo for Moodle/Canvas/LTI/SEB LMS hooks | [EXT-LMS-ERP] Nothing found | integrations | S7, S9 (`EXT`: LMS) | Blocked |
| G4.11 | Delivery modes: standard, monitored, SEB, computer lab | Partial | code reading | `assignments.proctoring` (`enabled`, `webcamSnapshots`) | `campus-api` `assignments.ts` | `Assignments.tsx` (on/off lockdown + webcam toggles) | `proctoring.test.ts` | `packages/assessment-core/src/proctoring.ts` | Trailing requirement sentence in G4. Covers standard & monitored-browser only; missing explicit `mode` enum, `SEB`, and `computer_lab` modes | proctoring | S5, S7 (`EXT`: SEB) | W10 |
| G5.01 | live dashboard | Partial | code reading | `test_attempts.last_seen_at`, `proctoring_events` | `GET /orgs/:orgId/assignments/:id/live` (5s poll) | `apps/campus/src/pages/LiveBoard.tsx` | `campus.integration.test.ts` | `apps/campus-api/src/routes/assignments.ts:325`; `apps/campus/src/pages/LiveBoard.tsx` | [Downgraded from Built] W0: requireOrgModule('proctoring') not mounted on live endpoints; no UI test. Prior note: Polling only (no WebSocket push; 5s `aria-live="polite"` minor a11y note) | proctoring | S7 | W0 |
| G5.02 | multiple webcam feeds | Blocked | code reading | None | None | None (still snapshots dialog in `Integrity.tsx` only) | None | Searched `package.json`, `apps/campus` for WebRTC/live video | [EXT-AV-STREAM] No live multi-feed webcam wall | proctoring | S7 (`EXT`: WebRTC) | Blocked |
| G5.03 | student alerts | Partial | code reading | `campus.proctoring_events` | `GET /live`, `GET .../attempts/:id/timeline` | `LiveBoard.tsx` (violations/offline badges + timeline) | `campus.integration.test.ts` | `apps/campus/src/pages/LiveBoard.tsx`; `assignments.ts:325,567` | [Downgraded from Built] W0: requireOrgModule('proctoring') not mounted; polling only, no UI test. Prior note: Works via polling (no push alerts or severity/risk filter) | proctoring | S7 | W0 |
| G5.04 | manual identity check | Missing | code reading | None | None | None | None | Searched `LiveBoard.tsx`, `Integrity.tsx` for ID verify action | Nothing found | exam-ops | S5, S7 | W10 |
| G5.05 | intervention | Partial | code reading | `campus.attempt_adjustments` (`extend`, `force_submit`) | `POST .../extend`, `POST .../force-submit`, `POST .../reviews` | `LiveBoard.tsx` | `campus.integration.test.ts` | `apps/campus-api/src/routes/assignments.ts:517-566` | Extend, force-submit & review exist; missing warn-student message, pause, room scan, reopen | proctoring | S7 | W10 |
| G5.06 | warnings | Partial | code reading | `campus.incident_reviews` (`outcome='warning'`) | `POST .../attempts/:id/reviews` (post-hoc DB record only) | `LiveBoard.tsx` [web pending] | `campus.integration.test.ts` | `20261014000001_campus_invigilation.sql:55` | Recorded for staff only; no live warning pushed to candidate screen during exam [Partial: web pending] | proctoring | S7 | W10 |
| G5.07 | pause | Missing | code reading | None | None | None | None | `20260906000001:132` (`in_progress`/`completed` only) | Cannot pause an active candidate attempt from LiveBoard | proctoring | S1, S5, S7 | W10 |
| G5.08 | terminate | Partial | code reading | `test_attempts.submit_reason='invigilator'`, `attempt_adjustments` | `POST .../attempts/:id/force-submit` | `LiveBoard.tsx` | `campus.integration.test.ts` | `apps/campus-api/src/routes/assignments.ts:530`; `LiveBoard.tsx` | [Re-checked: pending fix/hardening] Works end-to-end (fix 3-separate-txns race in S1!) | proctoring | S1 | W10 |
| G5.09 | room scan request | Blocked | code reading | None | None | None | None | Searched `apps/`, `migrations/` for `room_scan` | [EXT-AV-STREAM] Nothing found [Partial: web pending] | proctoring | S7 (`EXT`: WebRTC) | Blocked |
| G5.10 | candidate chat | Missing | code reading | None | None | None [web pending] | None | Searched `apps/`, `migrations/` for invigilator-candidate chat | Nothing found [Partial: web pending] | proctoring | S7 | W10 |
| G5.11 | candidate allocation | Missing | code reading | None | None | None | None | Searched `migrations/`, `LiveBoard.tsx` for candidate-to-invigilator allocation | Nothing found | exam-ops | S5, S7 | W10 |
| G5.12 | notes | Partial | code reading | `campus.incident_reviews.note`, `attempt_adjustments.reason` | `POST .../reviews`, `POST .../extend`, `POST .../force-submit` | `LiveBoard.tsx` (timeline displays notes) | `campus.integration.test.ts` | `20261014000001_campus_invigilation.sql:55` | [Downgraded from Built] W0: requireOrgModule('proctoring') not mounted; cannot add note outside review. Prior note: Works end-to-end (cannot add free-form note outside review/adjust action) | proctoring | S7 | W0 |
| G5.13 | evidence attachment | Missing | code reading | None | None | None | None | Searched `incident_reviews` schema for attachments | Cannot attach screenshots/files/links to incident review | proctoring | S7 (`EXT`: object storage) | W10 |
| G5.14 | post-exam review | Partial | code reading | `campus.incident_reviews`, `proctoring_events`, `proctoring_snapshots` | `GET /integrity`, `GET /attempts/:id/snapshots`, `GET .../timeline` | `Integrity.tsx`, `LiveBoard.tsx` | `campus.integration.test.ts` | `apps/campus/src/pages/Integrity.tsx` | Can view signals/snapshots; cannot submit/manage review decisions from `Integrity.tsx`, no diff viewer, silent row truncation (`slice(0,50)`) | proctoring | S2, S7 | W10 |
| G5.15 | supervisor escalation | Missing | code reading | None | None | None | None | Searched `incident_reviews` schema for `escalate`/`supervisor` | Nothing found | proctoring | S7 | W10 |
| G6.01 | between submissions | Partial | code reading | Computed on the fly from `test_attempts.answers` | `GET /orgs/:orgId/assignments/:id/integrity` (sync O(n²)) | `Integrity.tsx` (`similarAnswers`, truncates at 50) | `similarity.test.ts`; `campus.integration.test.ts` | `packages/assessment-core/src/similarity.ts`; `assignments.ts:464` | Sync in request handler (should be background job); no side-by-side code diff; starter subtraction joins all languages | integrity | S7 | W10 |
| G6.02 | syntax-tree comparison | Missing | code reading | None | None | None | None | Searched `package.json`, `similarity.ts` for tree-sitter/acorn/babel/AST | Regex token normalization only (`normalizeCode`), not AST parsing | integrity | S7 | W10 |
| G6.03 | rename resistance | Built | test run | N/A | `codeFingerprint` (`normalizeCode` maps identifiers→`V`, numbers→`N`) | `Integrity.tsx` | `similarity.test.ts` | `packages/assessment-core/src/similarity.ts` | Basic regex identifier/literal normalization works (upgrade to AST in `G6.02`) | integrity | S7 | Done |
| G6.04 | structure similarity | Partial | code reading | N/A | `similarity.ts` (Winnowing k=5, w=4, containment) | `Integrity.tsx` | `similarity.test.ts` | `packages/assessment-core/src/similarity.ts` | Token Winnowing works; regex bugs (`http://`, `#comment`), no AST/JPlag Greedy String Tiling | integrity | S7 | W10 |
| G6.05 | submission timing | Partial | code reading | `test_attempts.{started_at, submitted_at}` | `fastAndHighScoring` in `GET /integrity` | `Integrity.tsx` (`fastFinishers`) | `similarity.test.ts`; `campus.integration.test.ts` | `packages/assessment-core/src/similarity.ts` | Flags fast+high-scoring attempts only; no pairwise synchronized-submission timing correlation | integrity | S7 | W10 |
| G6.06 | identical unusual mistakes | Missing | code reading | None | None | None | None | Searched `similarity.ts`, `assignments.ts` for shared-wrong-answer analysis | Nothing found | integrity | S7 | W10 |
| G6.07 | shared fragments | Missing | code reading | None | None | None | None | Searched `similarity.ts`, `Integrity.tsx` for matched fragment spans | Returns scalar containment % only; does not return/highlight matching fragments | integrity | S7 | W10 |
| G6.08 | cross-batch comparison | Missing | code reading | None | None | None | None | `assignments.ts:409` (scoped to single `assignmentId` only) | Cannot compare code across batches/semesters/historical assignments | integrity | S7 | W10 |
| G7.01 | similarity | Partial | code reading | Computed on fly from `test_attempts.answers` | `textFingerprint` in `GET /integrity` | `Integrity.tsx` (`text` rows) | `similarity.test.ts` | `packages/assessment-core/src/similarity.ts` | Unwinnowed 5-word shingles, single assignment only, sync O(n²), no diff highlight | integrity | S7 | W10 |
| G7.02 | duplicate files | Missing | code reading | None | None | None | None | No file submission storage exists | Nothing found | integrity | S4, S7 (`EXT`: object storage) | W10 |
| G7.03 | source attribution | Blocked | code reading | None | None | None | None | Searched repo for plagiarism/source-attribution corpus | [EXT-PLAG-CORPUS] Nothing found | integrity | S7 (`EXT`: external corpus) | Blocked |
| G7.04 | citation checks | Blocked | code reading | None | None | None | None | Searched repo for citation checker | [EXT-PLAG-CORPUS] Nothing found | integrity | S7 (`EXT`: external corpus) | Blocked |
| G7.05 | AI-writing indicators (never conclusive) | Blocked | code reading | None | None | None | None | Searched repo for AI-writing detector | [EXT-PLAG-CORPUS] Nothing found (strictly human-review-only evidence if added) | ai-assist | S10 (`EXT`: AI) | Blocked |
| G7.06 | cross-student comparison | Partial | code reading | Same as `G7.01` | `GET /integrity` (single assignment) | `Integrity.tsx` | `similarity.test.ts` | `apps/campus-api/src/routes/assignments.ts:409` | Single assignment only; no cross-batch/cross-assignment comparison or diff view | integrity | S7 | W10 |
| G7.07 | version and edit history | Missing | code reading | None (`test_attempts.answers` overwrites in place) | None | None | None | `apps/campus-api/src/services/attempts.ts:690` | No answer revision/keystroke/edit-history timeline | integrity | S7 | W10 |
| G8.01 | event ID | Partial | code reading | `campus.proctoring_events.id`, `incident_reviews.id` | Returned on timeline/reviews (no unified incident ID) | `LiveBoard.tsx` | `campus.integration.test.ts` | `20261009000001:261`; `20261014000001:55` | Separate tables (`proctoring_events`, `incident_reviews`, `attempt_adjustments`), no unified incident record/ID | proctoring | S7 | W10 |
| G8.02 | candidate and exam | Partial | code reading | `proctoring_events.{user_id, attempt_id, org_id}`, `incident_reviews` | `campus-api` `assignments.ts` | `LiveBoard.tsx`, `Integrity.tsx` | `campus.integration.test.ts` | `20261009000001:261`; `20261014000001:55` | [Re-checked: pending fix/hardening] Missing composite `(attempt_id, org_id)` FK (S1) | proctoring | S1 | W10 |
| G8.03 | time and duration | Partial | code reading | `proctoring_events.occurred_at` (no `duration`) | `GET .../timeline` | `LiveBoard.tsx` | `campus.integration.test.ts` | `20261009000001:261` | Timestamp only; no incident duration (e.g., time away from tab/fullscreen) | proctoring | S7 | W10 |
| G8.04 | category | Partial | code reading | `proctoring_events.event_type` (12 event types) | `GET .../timeline`, `GET /integrity` | `LiveBoard.tsx`, `Integrity.tsx` | `proctoring.test.ts` | `20261106000001:83`; `20261107000001:57` | [Re-checked: pending fix/hardening] Works for 12 browser/device/camera types; expand for audio/screen/SEB/AI in S7 | proctoring | S7 | W10 |
| G8.05 | severity (low, medium, high, critical, review required) | Partial | code reading | `proctoring_events.severity IN ('warning','violation')` | `POST /events`, `GET /timeline` | `LiveBoard.tsx` | `proctoring.test.ts` | `20261009000001:261` | Only 2 levels (`warning`/`violation`); missing `low`/`medium`/`high`/`critical`/`review_required` | proctoring | S7 | W10 |
| G8.06 | risk score | Missing | code reading | None (`assessRisk` is academic student risk, not incident risk!) | None | None | None | `packages/assessment-core/src/analytics.ts:142` | No per-attempt/per-incident composite integrity risk score | proctoring | S7 | W10 |
| G8.07 | evidence | Partial | code reading | `proctoring_events.details`, `proctoring_snapshots.image` | `GET .../snapshots`, `GET .../timeline` | `Integrity.tsx` (`SnapshotsDialog`), `LiveBoard.tsx` | `proctoring_snapshots.sql` | `20261107000001_proctoring_snapshots.sql` | No unified evidence attachment table linking snapshots, diffs, audio/video, logs | proctoring | S7 | W10 |
| G8.08 | source (browser, AI, invigilator, secure client) | Missing | code reading | None (`proctoring_events` has no `source` column) | None | None | None | `20261009000001:261` | Does not tag event source (`browser`/`AI`/`invigilator`/`secure_client`) | proctoring | S7 | W10 |
| G8.09 | review status | Partial | code reading | `campus.incident_reviews` append-only rows (no status workflow) | `POST .../reviews` | `LiveBoard.tsx` | `campus.integration.test.ts` | `20261014000001_campus_invigilation.sql:55` | No open→in_review→resolved→appealed status machine | proctoring | S7 | W10 |
| G8.10 | notes | Partial | code reading | `campus.incident_reviews.note` | `POST .../reviews`, `GET .../timeline` | `LiveBoard.tsx` | `campus.integration.test.ts` | `20261014000001_campus_invigilation.sql:55` | [Re-checked: pending fix/hardening] Works (note immutability triggers missing — S1) | proctoring | S1 | W10 |
| G8.11 | decision | Partial | code reading | `campus.incident_reviews.outcome IN ('no_issue','warning','malpractice')` | `POST .../reviews` | `LiveBoard.tsx` | `campus.integration.test.ts` | `20261014000001_campus_invigilation.sql:55` | [Re-checked: pending fix/hardening] Works end-to-end (no disqualify/re-test/withhold-result enforcement hook) | proctoring | S7 | W10 |
| G8.12 | appeals and appeal history | Missing | code reading | None | None | None [web pending] | None | Searched `migrations/`, `campus-api/src/`, `apps/` for `appeal` | Nothing found [Partial: web pending] | proctoring | S7 | W10 |
| G8.13 | flow from signal to evidence, risk, human review, decision, appeal | Partial | code reading | Fragmented across `proctoring_events`, `proctoring_snapshots`, `incident_reviews` | Fragmented endpoints | `LiveBoard.tsx` + `Integrity.tsx` | Partial integration tests | `20261009000001`, `20261014000001`, `20261107000001` | Signal→snapshot→review→decision exists piecemeal; missing unified incident entity, risk score, evidence links, enforcement, and appeal stage | proctoring | S7 | W10 |
| G9.01 | Code compilation error handling | Partial | code reading | judge verdicts | judge0.service.ts swallows errors into Runtime Error (W0 bug!) | CodingQuestion.tsx | judge.test.ts | docs/audit_parts/G_H.md (G1.15) | W0 bug: distinguish compile error vs Judge0 unavailable | evaluation | W0 | W0 |
| G9.02 | Code complexity analysis | Missing | code reading | None | None | None | None | docs/audit_parts/G_H.md (G3.06) | No static time/space/cyclomatic complexity estimator | evaluation | W8 | W8 |
| G9.03 | Rubric-based project evaluation | Missing | code reading | None | None | None | None | docs/audit_parts/G_H.md (G3.07) | No Campus project rubric evaluation workflow | evaluation | W8 | W8 |
| G9.04 | Practical/viva evaluation scorecard | Missing | code reading | None | None | None | None | docs/audit_parts/G_H.md (G3.09) | No structured practical/viva rubric scorecard (no AV needed) | evaluation | W8 | W8 |
| G9.05 | Multiple evaluator reconciliation | Missing | code reading | None | None | None | None | docs/audit_parts/G_H.md (G3.10) | No variance threshold / reconciliation workflow between evaluators | evaluation | W8 | W8 |
| H1.01 | objective scoring | Partial | code reading | `test_attempts.{score, correct_count, total_marks}` | `scoreAttempt` in `campus-api` & `apps/api` | `AssignmentResults.tsx`, `CampusResultPage.tsx` | `scoring.test.ts`; `testseries.service.test.ts` | `packages/assessment-core/src/scoring.ts` | [Re-checked: pending fix/hardening] Fix S0 `apps/api` bypass, S1 live-reload, S2 FP/rounding/unknown-type bugs | evaluation | S0, S1, S2 | W8 |
| H1.02 | negative marks | Partial | code reading | `testseries_questions.negative_marks` | `scoring.ts` (`mcq`/`tf`/`fib` only) | `TestEditor.tsx` | `scoring.test.ts` | `packages/assessment-core/src/scoring.ts:106-131` | Missing for `msq` & `nat`; DB lacks `>= 0` check; `-0` return bug | evaluation | S2, S6 | W8 |
| H1.03 | partial marks | Partial | code reading | None configurable (coding proportional only) | `scoring.ts:133-145` | `CampusResultPage.tsx` | `scoring.test.ts` | `packages/assessment-core/src/scoring.ts:122-145` | Coding only; missing for `msq`, matching, ordering, `fib`, rubrics | evaluation | S6 | W8 |
| H1.04 | multiple correct | Partial | code reading | `testseries_questions` (`msq`) | `scoring.ts:122-131` | `TestEditor.tsx`, `CampusExamPage.tsx`, `CBTTestPage.tsx` | `scoring.test.ts` | `packages/assessment-core/src/scoring.ts:122-131` | Exact set match only — **no partial or negative marking**, no dedup on `selected_options` | evaluation | S2, S6 | W8 |
| H1.05 | numerical tolerance | Partial | code reading | `testseries_questions.{nat_answer, nat_tolerance}` | `scoring.ts:147-156` | `TestEditor.tsx`, `CampusExamPage.tsx`, `CBTTestPage.tsx` | `scoring.test.ts` | `packages/assessment-core/src/scoring.ts:147-156` | [Re-checked: pending fix/hardening] Fix `nat_answer ?? 0`, FP precision (`1.3-1.1 <= 0.2`), `>= 0` DB check | evaluation | S2 | W8 |
| H1.06 | case-insensitive match | Partial | code reading | `testseries_questions.{text_answers, case_sensitive}` | `scoring.ts:76-79,106-109` | `TestEditor.tsx`, `CampusExamPage.tsx` | `scoring.test.ts` | `packages/assessment-core/src/scoring.ts:76-79` | [Re-checked: pending fix/hardening] Works (note `normalizeTextAnswer` comment drift + missing `case_sensitive` CSV col) | evaluation | S2 | W8 |
| H1.07 | keyword scoring | Missing | code reading | None | None | None | None | Searched `scoring.ts`, `migrations/` for `keyword` scoring | Nothing found (`fib` exact match only; `descriptive` manual only) | evaluation | S6 | W8 |
| H1.08 | code tests | Partial | code reading | `public.question_test_cases` | `packages/judge`, `campus-api/src/services/judge.ts`, `apps/api/problemJudge.service.ts` | `TestEditor.tsx`, `CodingQuestion.tsx` | `judge.test.ts`; `campus.integration.test.ts` | `packages/judge/src/judge.ts` | [Re-checked: pending fix/hardening] Fix S0 Python `hint` injection, Java escaping/delimiter, non-prod local sandbox isolation | evaluation | S0, S6 | W8 |
| H1.09 | hidden tests | Partial | code reading | `question_test_cases.is_sample = false` (RLS denies students) | `judge.ts:28-32` redacts `actual`/errors; `attempts.ts:786` samples only | `TestEditor.tsx` | `judge.test.ts`; `campus.integration.test.ts` | `packages/judge/src/judge.ts:28-32`; `20261011000001_campus_coding_questions.sql` | [Re-checked: pending fix/hardening] Fix Java source leaking hidden inputs into `testCasesJson` & same-process JS/Py/C++ reads (S0) | evaluation | S0 | W8 |
| H1.10 | time and memory limits | Partial | code reading | None per question (hardcoded in `runner.ts:53`) | `runner.ts:53` (Judge0: 5s CPU, 10s wall, 256MB) | None | `memory.test.ts` | `packages/judge/src/runner.ts:53,155-179` | Not configurable per question/test; local runner has no memory cap outside Java; missing Judge0 `max_processes`/network/file limits | evaluation | S6 | W8 |
| H1.11 | SQL validation | Missing | code reading | None | None | None | None | Searched `packages/judge`, `apps/` for SQL grader | Nothing found | evaluation | S4, S6 (`EXT`: sandbox) | W8 |
| H1.12 | file validation | Missing | code reading | None | None | None | None | Only CSV/JPEG snapshot checks exist | No answer-file upload MIME/size/virus/content validation | evaluation | S4, S6 (`EXT`: object storage) | W8 |
| H1.13 | rubric assistance | Partial | code reading | `testseries_questions.rubric` (plain text) | `GET /marking` | `Marking.tsx` (shows text beside input) | `campus.integration.test.ts` | `apps/campus/src/pages/Marking.tsx` | Plain text display only; no interactive criterion calculator or auto-suggestions | evaluation | S6 | W8 |
| H1.14 | recalculation | Partial | code reading | `test_attempts` | `POST /orgs/:orgId/assignments/:id/regrade` (`rejudge`) | `AssignmentResults.tsx` (`Grade now`) | `campus.integration.test.ts` | `apps/campus-api/src/routes/assignments.ts:257-281` | **Reloads live questions** (risk of losing marks!) + no dry-run diff preview + no grade lock | evaluation | S1, S6 | W8 |
| H1.15 | safe handling of invalid submissions | Partial | code reading | `test_attempts` | `attempts.ts:710-762`; `scoring.ts`; `judge.ts` | `CampusExamPage.tsx` | `scoring.test.ts`; `judge.test.ts` | `packages/assessment-core/src/scoring.ts`; `apps/campus-api/src/services/attempts.ts:747` | Bugs: `NaN` marks/clamp, unknown type→`nat`, `msq` duplicates, `natValue` on MCQ, `apps/api` unvalidated autosave & `mock-test` | evaluation | S0, S1, S2 | W8 |
| H2.01 | marking dashboard | Partial | code reading | `test_attempts`, `attempt_adjustments` (`grade`/`feedback`) | `GET /orgs/:orgId/assignments/:id/marking` | `apps/campus/src/pages/Marking.tsx` | `campus.integration.test.ts` | `apps/campus-api/src/routes/assignments.ts:652`; `apps/campus/src/pages/Marking.tsx` | [Re-checked: pending fix/hardening] Works end-to-end (note `ScriptFeedback` sync bug, missing page-level `can('assessments.grade')` check, `markingQuestions` sort drift) | evaluation | S2 | W8 |
| H2.02 | question-wise grading | Partial | code reading | `test_attempts.answers` (`manual_marks`, `manual_feedback`) | `PUT .../attempts/:id/marks` | `Marking.tsx` | `campus.integration.test.ts` | `apps/campus-api/src/routes/assignments.ts:712`; `Marking.tsx` | [Downgraded from Built] W0 bugs: blind marking UUID/order leak, gradeCodingAnswers race, live table reads. Prior note: Works end-to-end (`coding` blocked from manual marks; no cross-student question-by-question queue filter beyond picker) | evaluation | S6 | W0 |
| H2.03 | blind/anonymous marking | Partial | code reading | N/A (query param `?blind=1`, `localStorage` in UI) | `GET /marking?blind=1` (omits name/roll) | `Marking.tsx` (`Switch` toggle) | `campus.integration.test.ts` | `apps/campus-api/src/routes/assignments.ts:652-710` | Client-controlled toggle (not server-enforced policy!) + **still leaks `attemptId`** (de-anonymizable) | evaluation | S6 | W0 |
| H2.04 | rubrics | Partial | code reading | `testseries_questions.rubric` (plain text) | `marking` returns text | `Marking.tsx` | `campus.integration.test.ts` | `20261019000001_campus_question_types.sql:17` | Plain text only; no reusable structured rubric criteria/levels table | evaluation | S6 | W8 |
| H2.05 | partial marks | Partial | code reading | `manual_marks` (`0..question.marks`) | `PUT .../marks` (`clampMarks`) | `Marking.tsx` | `scoring.test.ts` | `packages/assessment-core/src/scoring.ts:86,95-99` | Works for attempted manual-graded questions (cannot manually award marks on unattempted questions!) | evaluation | S6 | W8 |
| H2.06 | per-question feedback | Partial | code reading | `answers[].feedback`, `test_attempts.feedback` | `PUT .../marks`, `PUT .../feedback` | `Marking.tsx`, `CampusResultPage.tsx` | `campus.integration.test.ts` | `apps/campus-api/src/routes/assignments.ts:712,732` | [Re-checked: pending fix/hardening] Works end-to-end (fix `notifyFeedback` dedupe key so re-edits notify!) | evaluation | S1, S2 | W8 |
| H2.07 | bulk and CSV grading | Missing | code reading | None | None | None | None | Searched `campus-api/src/`, `Marking.tsx` for CSV grade upload | Nothing found | evaluation | S6 | W8 |
| H2.08 | multiple evaluators | Missing | code reading | None | None | None | None | Searched `migrations/`, `assignments.ts` for evaluator assignment/allocation | Nothing found | evaluation | S6 | W8 |
| H2.09 | second evaluation | Missing | code reading | None | None | None | None | Searched `migrations/`, `assignments.ts` for double-marking/discrepancy | Nothing found | evaluation | S6 | W8 |
| H2.10 | moderation and approval | Missing | code reading | None | None | None | None | Searched `migrations/`, `assignments.ts` for moderation/scaling/approval | Nothing found | evaluation | S6 | W8 |
| H2.11 | re-evaluation requests | Missing | code reading | None | None | None [web pending] | None | Searched `migrations/`, `campus-api/src/`, `apps/web` for `reeval`/`re_eval` | Nothing found [Partial: web pending] | results | S6 | W0 |
| H2.12 | adjustments with reasons | Partial | code reading | `campus.attempt_adjustments` (`kind`, `reason` 3–500) | `PUT /marks`, `PUT /feedback`, `POST /extend`, `POST /force-submit` | `LiveBoard.tsx` (timeline) | `campus.integration.test.ts` | `20261014000001:39`; `20261019000001:55` | `extend`/`force_submit` require reason; `grade`/`feedback` written outside txn & lack UI reason input in `Marking.tsx` | evaluation | S1, S6 | W8 |
| H2.13 | grade lock | Missing | code reading | None | None | None | None | `attempts.ts:908-936`; `assignments.ts:257-281` | Marks & regrades can be modified indefinitely even after release | evaluation | S6 | W8 |
| H2.14 | audit trail | Partial | code reading | `campus.audit_log`, `campus.attempt_adjustments` | `GET /orgs/:orgId/activity` | `Activity.tsx`, `LiveBoard.tsx` timeline | `campus_audit_roles.sql` | `20261020000001_campus_audit_roles.sql:88` | **No immutability triggers**, leaks answer keys (S0), `asSystem` logs `actor_id=NULL`, `test_attempts` unaudited, CSV export missing `logExport` | compliance | S0, S1, S9 | W8 |
| H2.15 | code quality evaluation | Blocked | code reading | None | None | None | None | Searched `packages/judge`, `campus-api/src/` for lint/complexity/style scoring | [EXT-AI-PROVIDER] Functional test verdicts + memory/time only; no style/complexity/quality rubric | evaluation | S6 | Blocked |
| H2.16 | AI-assisted grading | Blocked | code reading | None | None | None | None | Searched `campus-api/src/`, `apps/api/src/` for AI grading | [EXT-AI-PROVIDER] Nothing found (human review required) | ai-assist | S10 (`EXT`: AI) | Blocked |
| H2.17 | AI question drafts | Blocked | code reading | None | None | None | None | Searched `campus-api/src/`, `apps/api/src/` for AI question generation | [EXT-AI-PROVIDER] Nothing found (human review required) | ai-assist | S10 (`EXT`: AI) | Blocked |
| H2.18 | rubric generation | Missing | code reading | None | None | None | None | Searched `campus-api/src/`, `apps/api/src/` for AI rubric generation | Nothing found (human review required) | ai-assist | S10 (`EXT`: AI) | W8 |
| H3.01 | individual, subject, class, batch, department and semester results | Partial | code reading | `test_attempts`, `batches`, `departments` (no `subject`/`semester`) | `GET /assignments/:id/results`, `GET /analytics/students/:id`, `GET /analytics/overview` | `AssignmentResults.tsx`, `StudentReport.tsx`, `Insights.tsx`, `CampusResultPage.tsx` | `campus.integration.test.ts` | `apps/campus-api/src/routes/assignments.ts:149`; `analytics.ts:238,315` | Individual/batch/dept assignment results exist; missing `subject`, `class`, and `semester` consolidated result views | results | S3, S6 | W9 |
| H3.02 | internal and final totals | Missing | code reading | None | None | None | None | Searched `migrations/`, `analytics.ts` for internal/external/final totals | Single-assignment scores only; no weighted CIA + end-sem total | results | S6 | W9 |
| H3.03 | grades | Missing | code reading | None | None | None | None | Searched `migrations/`, `analytics.ts` for letter-grade/grade-point scales | Raw marks & % only; no configurable letter-grade scale (O/A+/A/B...) | results | S6 | W9 |
| H3.04 | GPA/SGPA/CGPA | Partial | code reading | `campus.org_memberships.cgpa` (imported static number only!) | `org.ts` roster import | `People.tsx` (manual/CSV field) | `roster.test.ts` | `20261018000001_campus_structure.sql:69` | Manually imported CGPA only; zero GPA/SGPA/CGPA computation from credits & exam grades | results | S6 | W9 |
| H3.05 | pass/fail | Missing | code reading | None (no `passing_marks` column) | None | None | None | Searched `migrations/`, `assignments.ts` for `pass_fail`/`passing_marks` | Nothing found | results | S5, S6 | W9 |
| H3.06 | rank | Partial | code reading | Computed per assignment in `analytics.ts:238` | `GET /analytics/students/:id` (rank vs batch) | `StudentReport.tsx` | `campus.integration.test.ts` | `apps/campus-api/src/routes/analytics.ts:238` | Single-student assignment rank only; not shown in `AssignmentResults.tsx` table or semester rank list | results | S6 | W9 |
| H3.07 | percentile | Partial | code reading | `test_attempts.percentile` column exists | **Never computed or populated in `campus-api`!** | None | None | `20260906000001_testseries_core.sql:132` | DB column exists, unused in Campus results UI/API | results | S6 | W9 |
| H3.08 | toppers | Missing | code reading | None | None | None | None | Searched `analytics.ts`, `AssignmentResults.tsx` for toppers list | Nothing found (manual sort by score only) | results | S6 | W9 |
| H3.09 | backlogs | Partial | code reading | `campus.org_memberships.active_backlogs` (imported integer count) | `org.ts` roster | `People.tsx` | `roster.test.ts` | `20261018000001_campus_structure.sql:69` | Static imported count only; not derived from failed subjects/exams | results | S3, S6 | W9 |
| H3.10 | absentees | Partial | code reading | Inferred (`batch` target − `attempts`) | `GET /live` (`not_started`) | `LiveBoard.tsx` | `campus.integration.test.ts` | `apps/campus-api/src/routes/assignments.ts:325` | No official finalized absentee roster/status on results or exports | results | S5, S6 | W9 |
| H3.11 | withheld | Missing | code reading | None | None | None | None | Searched `migrations/`, `assignments.ts` for `withheld` | Malpractice reviews do not withhold/hold individual results | results | S6, S7 | W9 |
| H3.12 | scheduled and automatic publishing | Partial | code reading | `assignments.result_release IN ('immediately','after_close','manual')` | `campus-api` `assignments.ts` | `Assignments.tsx` | `campus.integration.test.ts` | `20261009000001_campus_assessments.sql:179` | Supports `immediately` and `after_close`, no arbitrary scheduled publish datetime or notification dispatch on `after_close` auto-publish | results | S6 | W9 |
| H3.13 | rechecking | Missing | code reading | None | None | None | None | Searched `migrations/`, `campus-api/src/` for `recheck` | Nothing found | results | S6 | W9 |
| H3.14 | grade history | Partial | code reading | `campus.attempt_adjustments` (`kind='grade'`) | `GET .../timeline` | `LiveBoard.tsx` | `campus.integration.test.ts` | `20261019000001:55` | Logs adjustment rows without storing old-score→new-score delta snapshot | results | S6 | W9 |
| H3.15 | marksheets | Missing | code reading | None (`certificates` table is Forge course completion only) | None | None | None | Searched `migrations/`, `campus-api/src/` for `marksheet`/`transcript` | Nothing found | results | S6 | W9 |
| H3.16 | CSV, Excel, PDF export | Partial | code reading | N/A | CSV export only (`?format=csv` on results, analysis, students, progress, drives, activity) | `AssignmentResults`, `Analysis`, `Insights`, `CourseProgress`, `Placements`, `Activity` | `campus.integration.test.ts` | `apps/campus-api/src/routes/assignments.ts:149` | CSV works (formula-neutralised; duplicate helper ×5); **NO Excel (`.xlsx`) or PDF export** in Campus | results | S2, S6 | W9 |
| H4.01 | view own answers | Missing | code reading | None returned in `resultView` | `attempts.ts:645-663` omits student answer text/choices | `CampusResultPage.tsx` shows icons/marks/feedback only [web pending] | None | `apps/campus-api/src/services/attempts.ts:645-663`; `CampusResultPage.tsx` | Students cannot review their own submitted answers post-exam (wait `apps/web` page name) [Partial: web pending] | results | S6 (wait `apps/web` page) | W9 |
| H4.02 | provisional key | Missing | code reading | None | None | None [web pending] | None | Searched `migrations/`, `campus-api/src/` for `provisional_key` | Nothing found | results | S6 | W9 |
| H4.03 | question objection | Missing | code reading | None | None | None [web pending] | None | Searched `migrations/`, `campus-api/src/` for `objection`/`challenge_key` | Nothing found [Partial: web pending] | results | S6 | W9 |
| H4.04 | evidence upload | Blocked | code reading | None | None | None | None | No objection/evidence upload storage | [EXT-OBJECT-STORAGE] Nothing found [Partial: web pending] | results | S6 (`EXT`: object storage) | Blocked |
| H4.05 | configurable fee | Blocked | code reading | None (`Razorpay` exists in `apps/api` for consumer plans only) | None in `campus-api` | None | None | `apps/api/src/config/razorpay.ts` (consumer only) | [EXT-PAYMENTS] Nothing found for exam/objection fees | results | S6 (`EXT`: payment gateway) | Blocked |
| H4.06 | status tracking | Missing | code reading | None | None | None [web pending] | None | Searched `migrations/`, `campus-api/src/` for objection status | Nothing found [Partial: web pending] | results | S6 | W9 |
| H4.07 | final key | Missing | code reading | None | None | None | None | Searched `migrations/`, `campus-api/src/` for `final_key` | Nothing found | results | S6 | W9 |
| H4.08 | rescoring after correction or withdrawal | Missing | code reading | None (`POST /regrade` reloads live Qs blindly) | None | None | None | `apps/campus-api/src/routes/assignments.ts:257` | No key-correction/withdrawn-question (bonus/drop) rescoring workflow backed by snapshots | results | S1, S6 | W9 |
| H5.01 | Grade scale configuration | Missing | code reading | None | None | None | None | docs/audit_parts/G_H.md (H2.01) | No college-configurable letter-grade/point boundaries | results | W9 | W9 |
| H5.02 | Grade point calculation | Missing | code reading | None | None | None | None | docs/audit_parts/G_H.md (H2.02) | No grade-point calculation per subject/exam | results | W9 | W9 |
| H5.03 | Credit-based grading | Missing | code reading | None | None | None | None | docs/audit_parts/G_H.md (H2.06) | No subject credit weights for SGPA/CGPA | results | W1 | W9 |
| H5.04 | Semester aggregation | Missing | code reading | None | None | None | None | docs/audit_parts/G_H.md (H2.08) | No semester-level result aggregation ledger | results | W9 | W9 |
| I1.01 | multiple institutions | Partial | code reading | `campus.organizations` (`type='college'`, fixed Forge row) | `campus-api` `platform.ts`, `public.ts` | `apps/admin` `CollegesPage.tsx`, `CollegeDetailPage.tsx`; `apps/campus` subdomain + switcher | `campus_isolation.sql`; `college_lifecycle.sql`; `campus.integration.test.ts` | `20261008000002_campus_tenancy.sql:27`; `apps/campus-api/src/routes/platform.ts` | [Re-checked: pending fix/hardening] Works end-to-end (note S2 per-college module controls/limits/audit; `slug` lacks reserved blocklist) | core-tenancy | S2 | W1 |
| I1.02 | multiple campuses | Missing | code reading | None | None | None | None | Searched `migrations/`, `campus-api/src/` for `campuses`/`sites` | Single organization entity only; no multi-campus sub-entity under an institution | core-tenancy | S3 | W1 |
| I1.03 | departments | Partial | code reading | `campus.departments` (`kind='department'`, tree depth <=4) | `campus-api` `org.ts:71-130` | `apps/campus` `Batches.tsx` | `campus_structure.sql`; `campus.integration.test.ts` | `20261018000001_campus_structure.sql:20`; `apps/campus/src/pages/Batches.tsx` | [Re-checked: pending fix/hardening] Works end-to-end (missing UI edit name/code; `check_department_parent` subtree depth check) | core-tenancy | S3 | W1 |
| I1.04 | faculties | Partial | code reading | `campus.departments` (`kind='school'`) | `org.ts:71-130` | `Batches.tsx` | `campus_structure.sql` | `20261018000001_campus_structure.sql:20` | Uses `'school'` unit kind; no distinct academic faculty/dean entity | core-tenancy | S3 | W1 |
| I1.05 | branches | Partial | code reading | `campus.departments` (`kind='branch'`) | `org.ts:71-130` | `Batches.tsx` | `campus_structure.sql` | `20261018000001_campus_structure.sql:20` | [Re-checked: pending fix/hardening] Works end-to-end (same note as `I1.03`) | core-tenancy | S3 | W1 |
| I1.06 | courses | Partial | code reading | `public.courses`, `campus.course_licences`, `campus.course_assignments` | `campus-api` `courses.ts`, `content.ts` | `Courses.tsx`, `CourseEditor.tsx`, `CourseProgress.tsx` | `campus_courses.sql`; `college_content.sql` | `20261017000001_campus_courses.sql`; `apps/campus-api/src/routes/courses.ts` | Online Forge/college courses exist; no academic degree/curriculum course-credit model linked to subjects/semesters/exams | core-tenancy | S3 | W1 |
| I1.07 | academic years | Partial | code reading | `campus.batches.academic_year` (free-text string on batch) | `org.ts` | `Batches.tsx` | `campus_structure.sql` | `20261008000002_campus_tenancy.sql:82` | Free-text field on batches only; no standalone `academic_years` table | core-tenancy | S3 | W1 |
| I1.08 | semesters | Missing | code reading | None | None | None | None | Searched `migrations/`, `campus-api/src/` for `semester` | Nothing found | core-tenancy | S3 | W1 |
| I1.09 | batches | Partial | code reading | `campus.batches` | `campus-api` `org.ts:133-265` | `apps/campus` `Batches.tsx` | `campus_structure.sql`; `campus.integration.test.ts` | `20261008000002_campus_tenancy.sql:82` | [Re-checked: pending fix/hardening] Works end-to-end (missing UI edit/archive/delete; S1 replace `ON DELETE CASCADE`!) | core-tenancy | S1, S3 | W1 |
| I1.10 | sections | Built | test run | `campus.sections` | `campus-api` `org.ts:215-254` | `apps/campus` `Batches.tsx` | `campus_structure.sql`; `campus.integration.test.ts` | `20261018000001_campus_structure.sql:44` | Works end-to-end | core-tenancy | S3 | Done |
| I1.11 | subjects | Missing | code reading | None | None | None | None | Searched `migrations/`, `campus-api/src/` for `subjects` | Nothing found | core-tenancy | S3 | W1 |
| I1.12 | enrolment | Partial | code reading | `campus.org_memberships`, `campus.batch_members`, `campus.roster_entries` | `org.ts` (CSV/XLSX roster import + auto-claim on login) | `People.tsx`, `Batches.tsx` | `roster.test.ts`; `campus.integration.test.ts` | `apps/campus-api/src/routes/org.ts:397-475` | College/batch enrolment works; no single-user manual invite, pending revoke/edit, or subject/semester enrolment | core-tenancy | S3 | W1 |
| I1.13 | faculty assignment | Partial | code reading | `campus.batch_faculty` table exists | **No API routes use `campus.batch_faculty`!** | **No UI uses `batch_faculty`!** | None | `20261008000002_campus_tenancy.sql:108` | Table exists in DB only; zero API/UI assignment to batches, subjects, or exams | core-tenancy | S3 | W1 |
| I1.14 | custom roles | Partial | code reading | `campus.custom_roles` | `campus-api` `org.ts:540-583` | `apps/campus` `People.tsx` (Roles tab, 5 presets) | `campus_audit_roles.sql`; `campus.integration.test.ts` | `20261020000001_campus_audit_roles.sql:20`; `org.ts:540` | [Re-checked: pending fix/hardening] Works end-to-end (fix bulk assign allowing students in `People.tsx:119`; `community.moderate` missing from `permissions.ts`) | core-tenancy | S2 | W0 |
| I1.15 | permissions | Partial | code reading | `campus.role_permissions`, `user_permissions()`, `has_org_permission()` | `campus-api` `permissions.ts` (`requirePermission`/`requireAnyPermission`) | `Layout.tsx` + partial page gates | `campus_audit_roles.sql`; `campus.integration.test.ts` | `apps/campus-api/src/permissions.ts:4-8`; `20261008000002:118` | [Re-checked: pending fix/hardening] Works end-to-end (add `'community.moderate'` to TS union; add route/page guards in `apps/campus` & `Settings.tsx` `DefaultsForm` — S2) | core-tenancy | S2 | W0 |
| I2.01 | platform owner | Partial | code reading | `public.users.role IN ('admin','super_admin')`, `campus.is_platform_admin()` | `campus-api` `platform.ts`; `apps/api` `requireSuperAdmin` | `apps/admin` (`CollegesPage`, `ControlCentre`, etc.) | `campus_isolation.sql`; `requireAdmin.test.ts` | `apps/campus-api/src/routes/platform.ts`; `apps/admin/src/App.tsx` | [Downgraded from Built] W0 bugs: admin_logs secrets, admin-testseries cross-tenant, missing Admin module UI. Prior note: Works end-to-end (add per-college module/limit/audit controls in S2) | core-tenancy | S2 | W0 |
| I2.02 | college administrator | Partial | code reading | `campus.org_role` (`owner`, `admin`) | `campus-api` `org.ts` | `apps/campus` (`Overview`, `People`, `Batches`, `Settings`, `Activity`) | `campus_audit_roles.sql`; `campus.integration.test.ts` | `20261008000002_campus_tenancy.sql:118` | [Downgraded from Built] W0 bugs: custom role self-escalation, Settings.tsx empty for org.manage. Prior note: Works end-to-end (`org.billing` perm unused) | core-tenancy | S2 | W0 |
| I2.03 | principal/director | Missing | code reading | None (not in `campus.org_role` enum; custom role workaround only) | None | None (no executive dashboard) | None | `20261008000002_campus_tenancy.sql` (`org_role` enum) | No built-in role or executive/accreditation dashboard | core-tenancy | S3 | W2 |
| I2.04 | examination controller | Missing | code reading | None (not in `campus.org_role` enum; custom role workaround only) | None | None (no controller dashboard) | None | `20261008000002_campus_tenancy.sql` | No built-in role or dedicated controller dashboard | core-tenancy | S3 | W2 |
| I2.05 | HOD | Missing | code reading | None (not in `campus.org_role` enum or dept-scoped perms) | None | None | None | `20261008000002_campus_tenancy.sql` | No built-in HOD role or department-scoped permissions | core-tenancy | S3 | W2 |
| I2.06 | faculty | Partial | code reading | `campus.org_role` (`faculty`) | `campus-api` (`tests`, `assignments`, `analytics`, `courses`, `content`) | `apps/campus` (`Overview`, `Tests`, `Assignments`, `Marking`, `Insights`) | `campus.integration.test.ts` | `20261008000002_campus_tenancy.sql` | [Downgraded from Built] W0 bug: Question setter 403 on GET /tests; not scoped to assigned batches. Prior note: Base role works (not scoped to assigned batches/subjects; no dedicated faculty dashboard) | core-tenancy | S3 | W0 |
| I2.07 | invigilator | Partial | code reading | `campus.org_role` (`invigilator`) | `campus-api` (`assessments.invigilate`) | `apps/campus` (`Assignments`, `LiveBoard`, `Integrity`) | `campus.integration.test.ts` | `20261014000001_campus_invigilation.sql` | [Downgraded from Built] W0: requireOrgModule('proctoring') not mounted; org-wide only. Prior note: Base role works (org-wide, not room/candidate scoped yet) | core-tenancy | S5 | W0 |
| I2.08 | placement officer | Partial | code reading | `campus.org_role` (`placement_officer`) | `campus-api` `drives.ts` (`placements.manage`) | `apps/campus` `Placements.tsx`, `Insights.tsx` | `campus_drives.sql`; `campus.integration.test.ts` | `20261022000001_campus_drives.sql` | [Downgraded from Built] W0 bug: drives.ts skips withSubUnits(). Prior note: Works end-to-end | core-tenancy | S8 | W0 |
| I2.09 | student | Partial | code reading | `campus.org_role` (`student`) | `campus-api` `student.ts` (`/my/*`) | `apps/web` `/college*` (`apps/campus` redirects students there) [web pending] | `campus.integration.test.ts` | `apps/campus-api/src/routes/student.ts`; `apps/web/src/pages/campus/MyCollegePage.tsx` | [Re-checked: pending fix/hardening] Works end-to-end (fix `ProtectedRoute.tsx:24-26` missing `/college/attempts/` & `/college/drives`) [Partial: web pending] | core-tenancy | S2 | W2 |
| I2.10 | auditor | Missing | code reading | None (not in `campus.org_role` enum; no read-only-audit preset) | None | None | None | `20261008000002_campus_tenancy.sql` | No built-in read-only auditor role covering audit logs, compliance, and reports | core-tenancy | S3 | W0 |
| I3.01 | create questions | Partial | code reading | `public.testseries_questions` | `POST /orgs/:orgId/tests/:testId/questions` | `TestEditor.tsx`, `ImportQuestions.tsx` | `campus.integration.test.ts` | `apps/campus/src/pages/TestEditor.tsx` | [Downgraded from Built] No edit-existing-question API/UI or standalone bank. Prior note: Create/import work; **no edit-existing-question** or standalone bank (S4) | question-bank | S4 | W3 |
| I3.02 | question banks | Missing | code reading | `public.testseries_questions` exists (no Campus bank routes) | None in `campus-api` (only `apps/api` `/api/admin/test-series/questions`) | None in `apps/campus` | None | `apps/campus-api/src/routes/tests.ts` (test-scoped only) | No standalone Campus question bank browser/manager UI or API | question-bank | S4 | W3 |
| I3.03 | paper preview | Missing | code reading | None | None | None | None | Searched `apps/campus/src/` for student paper preview | No "preview as student" screen or printable paper preview in `TestEditor.tsx` | exam-builder | S5 | W3 |
| I3.04 | assign tests | Partial | code reading | `campus.assignments` | `POST /orgs/:orgId/assignments` | `Assignments.tsx` | `campus.integration.test.ts` | `apps/campus/src/pages/Assignments.tsx` | [Re-checked: pending fix/hardening] Works (note stale modal state bug, no post-create edit UI) | exam-builder | S2, S5 | W5 |
| I3.05 | monitor attempts | Partial | code reading | `test_attempts`, `proctoring_events` | `GET .../live` | `LiveBoard.tsx` | `campus.integration.test.ts` | `apps/campus/src/pages/LiveBoard.tsx` | [Downgraded from Built] W0: requireOrgModule('proctoring') not mounted on live monitor route. Prior note: Works end-to-end | exam-ops | S7 | W0 |
| I3.06 | live attendance | Partial | code reading | Inferred from `test_attempts` vs batch target | `GET .../live` (`not_started`/`active`/`offline`/`submitted`) | `LiveBoard.tsx` | `campus.integration.test.ts` | `apps/campus/src/pages/LiveBoard.tsx` | Online attempt presence only; no physical check-in/absentee attendance roll | exam-ops | S5 | W7 |
| I3.07 | evaluate | Partial | code reading | `test_attempts.answers`, `attempt_adjustments` | `GET .../marking`, `PUT .../marks`, `PUT .../feedback` | `Marking.tsx` | `campus.integration.test.ts` | `apps/campus/src/pages/Marking.tsx` | [Downgraded from Built] W0 bugs: blind leak, gradeCodingAnswers race, live reads. Prior note: Works (add structured rubrics, grade lock, blind enforcement in S6) | evaluation | S6 | W0 |
| I3.08 | review incidents | Partial | code reading | `campus.incident_reviews` | `POST .../reviews`, `GET .../integrity`, `GET .../snapshots` | `LiveBoard.tsx`, `Integrity.tsx` | `campus.integration.test.ts` | `apps/campus/src/pages/LiveBoard.tsx`; `Integrity.tsx` | [Downgraded from Built] W0: requireOrgModule('proctoring') not mounted on incidents routes. Prior note: Works (add review action directly on `Integrity.tsx`, escalation, appeals in S7) | proctoring | S7 | W0 |
| I3.09 | re-evaluate | Partial | code reading | `test_attempts` | `POST .../regrade` (no student re-eval request flow) | `AssignmentResults.tsx` (`Grade now`) | `campus.integration.test.ts` | `apps/campus-api/src/routes/assignments.ts:257` | Staff regrade works (unsafe live reload — S1); no student re-eval request queue | results | S1, S6 | W8 |
| I3.10 | publish | Partial | code reading | `assignments.status`, `results_released_at` | `PATCH /orgs/:orgId/assignments/:id` | `Assignments.tsx` | `campus.integration.test.ts` | `apps/campus/src/pages/Assignments.tsx` | [Downgraded from Built] W0 bug: notifyFeedback fires before result release. Prior note: Publish exam & manual release results work (no scheduled release or controller sign-off) | results | S6 | W0 |
| I3.11 | reports | Partial | code reading | Computed from `test_attempts`, `departments`, `batches` | `analytics.ts` (`/assignments/:id`, `/students`, `/overview`, CSV) | `Analysis.tsx`, `Insights.tsx`, `StudentReport.tsx`, `AssignmentResults.tsx` | `campus.integration.test.ts` | `apps/campus/src/pages/Insights.tsx`; `Analysis.tsx` | [Downgraded from Built] W0 bug: analytics.ts reads live testseries_questions instead of S1 snapshots. Prior note: CSV + in-app charts work (no PDF/Excel, CO attainment, or accreditation reports) | analytics | S6, S8 | W0 |
| I3.12 | weak students | Partial | code reading | Computed via `assessRisk` | `GET /analytics/students` | `Insights.tsx` (students tab) | `analytics.test.ts` | `apps/campus/src/pages/Insights.tsx`; `analytics.ts:205` | [Re-checked: pending fix/hardening] Works end-to-end (fix `analytics.ts:272` hardcoded `malpractice: false`) | analytics | S2, S8 | W11 |
| I3.13 | remedial tests | Missing | code reading | None | None | None | None | Searched `campus-api/src/`, `apps/campus/src/` for `remedial` | Nothing found | analytics | S8 | W11 |
| I4.01 | calendar | Missing | code reading | None | None | None | None | Searched `apps/campus/src/` for controller calendar | Nothing found | exam-ops | S3, S5 | W7 |
| I4.02 | active and scheduled exams | Partial | code reading | `campus.assignments` (`opens_at`/`closes_at`, `status`) | `GET /orgs/:orgId/assignments` | `Assignments.tsx`, `Overview.tsx` | `campus.integration.test.ts` | `apps/campus/src/pages/Assignments.tsx` | Flat assignment list only; no controller command-center view with explicit `scheduled`/`active` states | exam-ops | S3, S5 | W7 |
| I4.03 | attendance and absentees | Partial | code reading | Inferred per assignment on `LiveBoard` | `GET .../live` | `LiveBoard.tsx` | `campus.integration.test.ts` | `apps/campus-api/src/routes/assignments.ts:325` | Per-assignment only; no cross-exam controller attendance/absentee dashboard | exam-ops | S3, S5 | W7 |
| I4.04 | live status | Partial | code reading | `test_attempts.last_seen_at` | `GET .../live` (per assignment) | `LiveBoard.tsx` | `campus.integration.test.ts` | `apps/campus/src/pages/LiveBoard.tsx` | Per-assignment only; no college-wide multi-exam live board | exam-ops | S3, S5 | W7 |
| I4.05 | invigilator allocation | Missing | code reading | None | None | None | None | Searched `migrations/`, `apps/campus/src/` for invigilator allocation | Nothing found | exam-ops | S3, S5 | W7 |
| I4.06 | technical issues | Missing | code reading | None | None | None | None | Searched `migrations/`, `campus-api/src/` for technical issue tickets | Nothing found | exam-ops | S3, S5 | W7 |
| I4.07 | interruptions | Missing | code reading | None | None | None | None | Searched `migrations/`, `campus-api/src/` for `interruption` | Nothing found | exam-ops | S3, S5 | W7 |
| I4.08 | incidents | Partial | code reading | `proctoring_events`, `incident_reviews` (per assignment) | `GET /live`, `GET /integrity` | `LiveBoard.tsx`, `Integrity.tsx` | `campus.integration.test.ts` | `apps/campus/src/pages/Integrity.tsx` | Per-assignment only; no cross-exam controller incidents queue | proctoring | S3, S7 | W7 |
| I4.09 | submissions | Partial | code reading | `test_attempts` | `GET .../results` (per assignment) | `AssignmentResults.tsx` | `campus.integration.test.ts` | `apps/campus/src/pages/AssignmentResults.tsx` | Per-assignment only; no college-wide submission tracker | exam-ops | S3, S5 | W7 |
| I4.10 | pending evaluations | Partial | code reading | `answers` pending marking/coding | `GET /assignments` counts, `GET /marking` | `Assignments.tsx`, `Marking.tsx` | `campus.integration.test.ts` | `apps/campus-api/src/routes/assignments.ts:17,652` | Per-assignment; no controller queue of pending evaluations across all exams | evaluation | S3, S6 | W7 |
| I4.11 | publication | Partial | code reading | `assignments.results_released_at` | `PATCH /assignments/:id` | `Assignments.tsx` | `campus.integration.test.ts` | `apps/campus/src/pages/Assignments.tsx` | Per-assignment manual release; no controller publication approval/history workflow | results | S3, S6 | W7 |
| I4.12 | audit history | Partial | code reading | `campus.audit_log` | `GET /orgs/:orgId/activity` (+ CSV) | `Activity.tsx` | `campus_audit_roles.sql`; `campus.integration.test.ts` | `apps/campus/src/pages/Activity.tsx`; `org.ts:640` | [Re-checked: pending fix/hardening] Works (fix S0 key leak, S1 immutability triggers, CSV `logExport`, `asSystem` actor_id) | compliance | S0, S1, S9 | W7 |
| I5.01 | announcements | Partial | code reading | `public.announcements` (`apps/api` platform-wide only); `notify.ts` has `'announcement'` kind | `apps/api` `/admin/control/announcements`; **none in `campus-api`!** | `apps/admin` `ControlCentre.tsx`; `apps/web` `AnnouncementBar`; **none in `apps/campus`!** | `controlCentre.test.ts` | `20261105000001_control_centre.sql`; `apps/campus-api/src/services/notify.ts:10` | Platform-wide banner exists; zero college-level announcement composer or API | notifications | S9 | W13 |
| I5.02 | student and faculty reminders | Partial | code reading | `public.notifications` | `campus-api` `runScheduler` (`app.ts:106`, `notify.ts`) | `apps/web` `NotificationBell` (no faculty reminder UI) | `notifications.sql`; `campus.integration.test.ts` | `apps/campus-api/src/services/notify.ts`; `apps/campus-api/src/app.ts:106` | Test/course reminders exist in scheduler (no faculty reminders, no custom reminder UI) | notifications | S9 | W13 |
| I5.03 | schedule changes | Missing | code reading | None | None | None | None | Searched `notify.ts`, `assignments.ts` for schedule-change alert | Nothing found | notifications | S5, S9 | W13 |
| I5.04 | admit cards | Missing | code reading | None | None | None | None | Searched `notify.ts`, `migrations/` for `admit_card` | Nothing found | notifications | S5, S9 | W13 |
| I5.05 | results | Partial | code reading | `public.notifications` | `notify.ts` on assignment release & feedback | `apps/web` `NotificationBell`, `NotificationSettingsPage` | `campus.integration.test.ts` | `apps/campus-api/src/services/notify.ts:192`; `assignments.ts:116` | [Re-checked: pending fix/hardening] Works (fix `notifyFeedback` dedupe key so re-edits re-notify — S2) | notifications | S2 | W13 |
| I5.06 | re-evaluation deadlines | Missing | code reading | None | None | None | None | Searched `notify.ts`, `migrations/` for re-eval deadline | Nothing found | notifications | S6, S9 | W13 |
| I5.07 | email | Partial | code reading | `notification_preferences.{email_enabled, daily_digest}` | Resend raw `fetch` (`campus-api/notify.ts:38`) + SDK (`apps/api/email.service.ts`) | `apps/web` `NotificationSettingsPage`; `apps/admin` `Operations` | `campus.integration.test.ts` (mocked Resend) | `apps/campus-api/src/services/notify.ts:38-46`; `apps/api/src/modules/communication/services/email.service.ts` | [Downgraded from Built] W0 bug: email.service.ts lacks escapeHtml; RESEND_API_KEY unset in campus-api. Prior note: Works (consolidate helpers, add timeout + BullMQ retry queue — S2/S9; `EXT`: Resend account) | notifications | S2, S9 (`EXT`: Resend) | W0 |
| I5.08 | in-app | Partial | code reading | `public.notifications`, `notification_preferences` | `campus-api` `me.ts:44-96` (`/me/notifications*`) | `apps/web` `NotificationBell`, `NotificationSettingsPage` (missing inbox in `apps/campus`!) [web pending] | `notifications.sql`; `campus.integration.test.ts` | `apps/campus-api/src/routes/me.ts:44-96` | [Downgraded from Built] In-app inbox exists in apps/web only; missing in Campus portal. Prior note: Works for students in `apps/web`; no in-app notification bell/inbox in `apps/campus` staff portal | notifications | S9 | W13 |
| I5.09 | WhatsApp | Blocked | code reading | None in Campus (`apps/api` legacy `whatsapp.service.ts` only) | `apps/api` `/api/whatsapp/webhook` + cron morning/jobs/checkin | None | None | `apps/api/src/modules/communication/services/whatsapp.service.ts`; `whatsapp.controller.ts` | [EXT-WHATSAPP] Legacy consumer `DSA OS` strings, `WHATSAPP_ACCESS_TOKEN` env mismatch, **POST webhook missing HMAC (S0)**, zero Campus notification integration | notifications | S0, S9 (`EXT`: Meta WA) | Blocked |
| I5.10 | SMS | Blocked | code reading | `otp_verifications` (`apps/api` auth OTP only) | `apps/api` `auth-phone.controller.ts:71` (MSG91 OTP only) | None | None | `apps/api/src/modules/auth/controllers/auth-phone.controller.ts:71` | [EXT-SMS] OTP-only in `apps/api`; zero SMS notification channel for Campus exams/results | notifications | S9 (`EXT`: MSG91/SMS) | Blocked |
| I6.01 | Institution overview dashboard (Campus/Admin) | Partial | code reading | analytics aggregates | analytics.ts (live read bug W0) | Overview.tsx / Admin CollegesPage | campus.integration.test.ts | docs/audit_parts/A_I.md (I3.01) | Add cross-department summary, pending evals, active exams & Admin rollup | analytics | W0 | W11 |
| I6.02 | Faculty activity metrics | Missing | code reading | None | None | None | None | docs/audit_parts/A_I.md (I3.04) | No questions-authored/scripts-graded/turnaround faculty activity view | analytics | W11 | W11 |
| I6.03 | Pending evaluations tracker (Controller/Admin) | Missing | code reading | Partial via test_attempts | None dedicated | None | None | docs/audit_parts/A_I.md (I3.07) | No college-wide pending-evaluation queue & SLA tracker | evaluation | W8 | W8 |
| I6.04 | Institution-wide examination statistics | Partial | code reading | analytics rollups | analytics.ts | Insights.tsx | campus.integration.test.ts | docs/audit_parts/A_I.md (I3.12) | Missing term/semester/exam-type filters & accreditation export | analytics | W11 | W11 |
| J1.01 | attempts | Partial | code reading | `test_attempts` | `GET /analytics/students/:id`, `GET /my/assignments` | `StudentReport.tsx`, `MyCollegePage.tsx` | `campus.integration.test.ts` | `apps/campus-api/src/routes/analytics.ts:238` | [Downgraded from Built] W0 bug: analytics.ts reads live testseries_questions instead of S1 snapshots. Prior note: Works end-to-end | analytics | S8 | W0 |
| J1.02 | average | Partial | code reading | Computed from `test_attempts` | `GET /analytics/students`, `GET /analytics/students/:id` | `Insights.tsx`, `StudentReport.tsx` | `analytics.test.ts` | `apps/campus-api/src/routes/analytics.ts:205,238` | [Downgraded from Built] W0 bug: analytics.ts reads live testseries_questions instead of S1 snapshots. Prior note: Works end-to-end | analytics | S8 | W0 |
| J1.03 | subject and topic performance | Partial | code reading | `testseries_questions.{topic, tags}` (no `subject`) | `GET /analytics/students/:id` (topics/tags) | `StudentReport.tsx` | `analytics.test.ts` | `apps/campus-api/src/routes/analytics.ts:238` | Topic performance works; no `subject` hierarchy performance | analytics | S3, S8 | W11 |
| J1.04 | accuracy | Partial | code reading | Computed per topic/assignment | `analytics.ts` (`analyseAssignment`) | `Analysis.tsx` | `analytics.test.ts` | `packages/assessment-core/src/analytics.ts` | Not shown as dedicated student-level accuracy metric (attempted correct / attempted) on `StudentReport.tsx` | analytics | S8 | W11 |
| J1.05 | completion time | Partial | code reading | `test_attempts.{started_at, submitted_at}` | `GET /integrity` (`fastFinishers`) | `Integrity.tsx` | `similarity.test.ts` | `packages/assessment-core/src/similarity.ts` | Used in integrity fast-finisher detection; not shown on `StudentReport.tsx` | analytics | S8 | W11 |
| J1.06 | improvement | Partial | code reading | Computed inside `assessRisk` (last 3 taken trend) | `GET /analytics/students` | `Insights.tsx` (risk reason text only) | `analytics.test.ts` | `packages/assessment-core/src/analytics.ts:142` | Heuristic risk flag only (ignores `last[1]`); no explicit improvement chart/delta | analytics | S8 | W11 |
| J1.07 | coding success | Partial | code reading | `problem_submissions` (Forge), `test_attempts` (`testsPassed`) | `apps/api` `readiness.service.ts`; `campus-api` `analytics.ts` | `ReadinessCard` (`apps/web`); `AssignmentResults.tsx` | `readiness.test.ts` | `apps/api/src/modules/auth/services/readiness.service.ts` | Forge practice stats exist; no combined Campus coding-success rate on `StudentReport.tsx` | analytics | S8 | W11 |
| J1.08 | strengths and weaknesses | Partial | code reading | Computed from `studentTags` in `analytics.ts` | `GET /analytics/students/:id` | `StudentReport.tsx` (`BarList`) | `analytics.test.ts`; `campus.integration.test.ts` | `apps/campus/src/pages/StudentReport.tsx`; `analytics.ts:238` | [Re-checked: pending fix/hardening] Works end-to-end (fix negative-marks clamping in `analytics.ts`) | analytics | S2, S8 | W11 |
| J1.09 | attendance correlation | Missing | code reading | None | None | None | None | Searched `migrations/`, `analytics.ts` for `attendance` | Nothing found | analytics | S5, S8 | W11 |
| J1.10 | risk indicators | Partial | code reading | Computed from attempts, courses, malpractice | `GET /analytics/students`, `GET /analytics/students/:id` | `Insights.tsx`, `StudentReport.tsx` | `analytics.test.ts`; `campus.integration.test.ts` | `packages/assessment-core/src/analytics.ts:142`; `analytics.ts:205` | [Re-checked: pending fix/hardening] Works (fix `analytics.ts:272` hardcoded `malpractice: false`) | analytics | S2, S8 | W11 |
| J1.11 | placement readiness | Partial | code reading | `public.readiness_snapshots` (Forge self-paced only; excludes `assignment_id IS NOT NULL`!) | `apps/api` `GET /users/me/readiness` | `apps/web` `ProfilePage` (`ReadinessCard`); **none in `apps/campus`!** | `readiness.test.ts` | `apps/api/src/modules/auth/services/readiness.service.ts:154` | Forge-only readiness excludes Campus tests; no Campus placement readiness score on `StudentReport.tsx` or `Placements.tsx` | placement | S8 | W11 |
| J2.01 | class average | Partial | code reading | Computed from `test_attempts` | `GET /assignments/:id/results`, `GET /analytics/assignments/:id` | `AssignmentResults.tsx`, `Analysis.tsx` | `campus.integration.test.ts` | `apps/campus-api/src/routes/assignments.ts:149`; `analytics.ts:59` | [Downgraded from Built] W0 bug: analytics.ts reads live testseries_questions instead of S1 snapshots. Prior note: Works end-to-end | analytics | S8 | W0 |
| J2.02 | highest and lowest | Partial | code reading | Computed from `test_attempts` | `GET /assignments/:id/results` (sortable table) | `AssignmentResults.tsx` (summary stats show avg/high? check) | `campus.integration.test.ts` | `apps/campus/src/pages/AssignmentResults.tsx` | No dedicated highest/lowest summary cards on `Analysis.tsx` | analytics | S8 | W11 |
| J2.03 | participation | Partial | code reading | Computed from target vs attempts | `GET /analytics/overview`, `GET /assignments/:id/results` | `Insights.tsx`, `AssignmentResults.tsx` | `campus.integration.test.ts` | `apps/campus-api/src/routes/analytics.ts:315` | [Downgraded from Built] W0 bug: analytics.ts reads live testseries_questions instead of S1 snapshots. Prior note: Works end-to-end | analytics | S8 | W0 |
| J2.04 | question difficulty and accuracy | Partial | code reading | Computed from `test_attempts` | `GET /analytics/assignments/:id` | `Analysis.tsx` | `analytics.test.ts`; `campus.integration.test.ts` | `packages/assessment-core/src/analytics.ts`; `Analysis.tsx` | [Re-checked: pending fix/hardening] Works (note pending Qs stay in `dealt` denominator — S2) | analytics | S2, S8 | W11 |
| J2.05 | students needing help | Partial | code reading | Computed via `assessRisk` | `GET /analytics/students` | `Insights.tsx` | `analytics.test.ts` | `apps/campus/src/pages/Insights.tsx` | [Downgraded from Built] W0 bug: analytics.ts reads live testseries_questions instead of S1 snapshots. Prior note: Works end-to-end | analytics | S8 | W0 |
| J2.06 | evaluation turnaround | Missing | code reading | None | None | None | None | Searched `analytics.ts`, `attempts.ts` for marking turnaround duration | `attempt_adjustments` has timestamps, no turnaround metric or chart | analytics | S8 | W11 |
| J2.07 | completion rate | Partial | code reading | Computed from attempts & `course_assignments` | `GET /assignments/:id/results`, `GET /course-assignments/:id/progress` | `AssignmentResults.tsx`, `CourseProgress.tsx`, `Insights.tsx` | `campus.integration.test.ts` | `apps/campus-api/src/routes/courses.ts:246` | [Downgraded from Built] W0 bug: analytics.ts reads live testseries_questions instead of S1 snapshots. Prior note: Works end-to-end | analytics | S8 | W0 |
| J3.01 | department, branch and semester comparison | Partial | code reading | `campus.departments` (`department`/`branch`), `batches` (no `semester`) | `GET /analytics/overview` (`byBatch`, `byDepartment`) | `Insights.tsx` | `campus.integration.test.ts` | `apps/campus-api/src/routes/analytics.ts:315` | Dept & batch rollups only; missing dedicated branch comparison & semester comparison | analytics | S3, S8 | W11 |
| J3.02 | course outcome attainment | Missing | code reading | None | None | None | None | Searched migrations/code for `course_outcome`/`CO`/`PO` | Nothing found | analytics | S8 | W11 |
| J3.03 | participation | Partial | code reading | `test_attempts`, `org_memberships` | `GET /analytics/overview` | `Insights.tsx` | `campus.integration.test.ts` | `apps/campus-api/src/routes/analytics.ts:315` | [Downgraded from Built] W0 bug: analytics.ts reads live testseries_questions instead of S1 snapshots. Prior note: Works end-to-end | analytics | S8 | W0 |
| J3.04 | pass percentage | Missing | code reading | None (no `passing_marks`) | None | None | None | Searched `analytics.ts`, `assignments.ts` for pass percentage | Nothing found | analytics | S5, S8 | W11 |
| J3.05 | grade distribution | Partial | code reading | Score histogram (10 equal buckets) in `analyseAssignment` | `GET /analytics/assignments/:id` | `Analysis.tsx` (`ColumnChart`) | `analytics.test.ts` | `packages/assessment-core/src/analytics.ts:60` | Score % buckets per assignment only; no letter-grade distribution or college-wide grade rollup (negative score clamps into bucket 0) | analytics | S6, S8 | W11 |
| J3.06 | placement readiness | Missing | code reading | None in Campus (`readiness_snapshots` is Forge individual only) | None in `campus-api` | None in `apps/campus` | None | `apps/api/src/modules/auth/services/readiness.service.ts` | No institutional/batch placement readiness dashboard | analytics | S8 | W11 |
| J3.07 | backlogs | Missing | code reading | Static `org_memberships.active_backlogs` only | None aggregated in `analytics.ts` | None | None | `20261018000001_campus_structure.sql:69` | No institutional backlog analytics or trend | analytics | S3, S8 | W11 |
| J3.08 | progression | Partial | code reading | Monthly series in `GET /analytics/overview` | `analytics.ts:315` (`months`) | `Insights.tsx` | `campus.integration.test.ts` | `apps/campus-api/src/routes/analytics.ts:315` | Monthly avg/participation only; no cohort/semester progression | analytics | S3, S8 | W11 |
| J3.09 | trends | Partial | code reading | Monthly rollup (`3`/`6`/`12` months) | `GET /analytics/overview?months=` | `Insights.tsx` | `campus.integration.test.ts` | `apps/campus-api/src/routes/analytics.ts:315` | [Downgraded from Built] W0 bug: analytics.ts reads live testseries_questions instead of S1 snapshots. Prior note: Works end-to-end | analytics | S8 | W0 |
| J3.10 | accreditation reports | Missing | code reading | None | None | None | None | Searched repo for `NAAC`/`NBA`/`NIRF`/`accreditation` | Nothing found | analytics | S8 | W11 |
| J4.01 | difficulty index | Partial | code reading | Computed in `analyseAssignment` (`correct / dealt`) | `GET /analytics/assignments/:id` | `Analysis.tsx` | `analytics.test.ts` | `packages/assessment-core/src/analytics.ts` | [Re-checked: pending fix/hardening] Works (fix pending Qs in `dealt` denominator — S2) | analytics | S2, S8 | W11 |
| J4.02 | discrimination index | Partial | code reading | Computed in `analyseAssignment` (`p(top 27%) - p(bottom 27%)`, >=4 students) | `GET /analytics/assignments/:id` | `Analysis.tsx` | `analytics.test.ts` | `packages/assessment-core/src/analytics.ts` | [Re-checked: pending fix/hardening] Works (fix tie-break & duplicate `userId` overlap in S2) | analytics | S2, S8 | W11 |
| J4.03 | facility index | Partial | code reading | Same formula as `difficulty index` (`p = correct/dealt`) | `GET /analytics/assignments/:id` | `Analysis.tsx` (labeled difficulty only) | `analytics.test.ts` | `packages/assessment-core/src/analytics.ts` | Mathematically equivalent to `p`; clarify facility vs difficulty label & add point-biserial | analytics | S8 | W11 |
| J4.04 | distractor analysis | Partial | code reading | `optionPicks` counts per option | `GET /analytics/assignments/:id` | `Analysis.tsx` | `analytics.test.ts` | `packages/assessment-core/src/analytics.ts:82` | Raw pick counts only (bug: counts unattempted picks!); missing upper/lower distractor efficiency & non-functioning distractor flags | analytics | S2, S8 | W11 |
| J4.05 | response time | Missing | code reading | None | None | None | None | No per-question timing recorded on answers | Nothing found | analytics | S4, S8 | W11 |
| J4.06 | omission rate | Missing | code reading | None | None | None | None | Searched `analytics.ts` for omission/skip rate per question | Only `optionPicks`/`correct`/`dealt`, no explicit omission % metric | analytics | S8 | W11 |
| J4.07 | test reliability | Missing | code reading | None | None | None | None | Searched `analytics.ts` for Cronbach/KR-20/KR-21/alpha/SEM | Nothing found | analytics | S8 | W11 |
| K1.01 | TCS NQT-style | Missing | code reading | None | None | None | None | Searched `migrations/`, `campus-api/src/`, `campus/src/` for `TCS`/`NQT` | Nothing found (original content only rule) | placement | S8 | W12 |
| K1.02 | Infosys-style | Missing | code reading | None | None | None | None | Searched repo for Infosys template | Nothing found (original content only rule) | placement | S8 | W12 |
| K1.03 | Wipro-style | Missing | code reading | None | None | None | None | Searched repo for Wipro template | Nothing found (original content only rule) | placement | S8 | W12 |
| K1.04 | Cognizant-style | Missing | code reading | None | None | None | None | Searched repo for Cognizant template | Nothing found (original content only rule) | placement | S8 | W12 |
| K1.05 | Accenture-style | Missing | code reading | None | None | None | None | Searched repo for Accenture template | Nothing found (original content only rule) | placement | S8 | W12 |
| K1.06 | product company | Missing | code reading | None | None | None | None | Searched `drives.ts`, `Placements.tsx` for placement test templates | Nothing found (original content only rule) | placement | S8 | W12 |
| K1.07 | service company | Missing | code reading | None | None | None | None | Searched `drives.ts`, `Placements.tsx` for placement test templates | Nothing found (original content only rule) | placement | S8 | W12 |
| K1.08 | custom employer | Missing | code reading | None | None | None | None | Searched `drives.ts`, `Placements.tsx` for reusable employer template | Drives take free-text company name only, no reusable exam/blueprint template | placement | S8 | W12 |
| K2.01 | quantitative | Partial | code reading | Generic `test_sections` + `tags` | `tests.ts` | `TestEditor.tsx` | None specific | `apps/campus-api/src/routes/tests.ts` | Can assemble manually; no reusable original placement section library | placement | S8 | W12 |
| K2.02 | logical | Partial | code reading | Generic `test_sections` + `tags` | `tests.ts` | `TestEditor.tsx` | None specific | `apps/campus-api/src/routes/tests.ts` | Can assemble manually; no reusable original placement section library | placement | S8 | W12 |
| K2.03 | verbal | Partial | code reading | Generic `test_sections`, unauthored `question_groups` | `attempts.ts:144` (read-only passage) | `CampusExamPage.tsx` | None specific | `20260906000001:78` | Cannot author passages in Campus; no reusable verbal section library | placement | S4, S8 | W12 |
| K2.04 | data interpretation | Missing | code reading | None | None | None | None | No images/charts/tables stimulus authoring in `TestEditor.tsx` | Cannot author DI chart/table/image sets | placement | S4, S8 | W12 |
| K2.05 | programming fundamentals | Partial | code reading | `testseries_questions` (`mcq`/`coding`) | `tests.ts` | `TestEditor.tsx` | `campus.integration.test.ts` | `apps/campus-api/src/routes/tests.ts` | Works manually; no reusable placement section template | placement | S8 | W12 |
| K2.06 | technical MCQ | Partial | code reading | `testseries_questions` (`mcq`/`msq`/`tf`) | `tests.ts` | `TestEditor.tsx` | `campus.integration.test.ts` | `apps/campus-api/src/routes/tests.ts` | [Downgraded from Built] W0: depends on live-read analytics/attempts fixes; template bank in W12. Prior note: Works end-to-end (template bank tracked in `K1`) | placement | S8 | W0 |
| K2.07 | DSA coding | Partial | code reading | `testseries_questions` (`coding`), `question_test_cases` | `tests.ts`, `services/judge.ts` | `TestEditor.tsx`, `CodingQuestion.tsx` | `judge.test.ts`; `campus.integration.test.ts` | `packages/judge/src/judge.ts` | [Re-checked: pending fix/hardening] Works end-to-end (S0 security hardening) | placement | S0, S8 | W12 |
| K2.08 | SQL | Missing | code reading | None | None | None | None | No SQL grader in `packages/judge` | Nothing found | placement | S4 (`EXT`: sandbox) | W12 |
| K2.09 | CS fundamentals | Partial | code reading | Generic `testseries_questions` (`mcq`/`tags`) | `tests.ts` | `TestEditor.tsx` | None specific | `apps/campus-api/src/routes/tests.ts` | Can author manually; no structured OS/DBMS/CN/OOP placement section bank | placement | S8 | W12 |
| K2.10 | essay | Partial | code reading | `testseries_questions` (`descriptive`) | `tests.ts`, `assignments.ts/marking` | `TestEditor.tsx`, `Marking.tsx`, `CampusExamPage.tsx` | `campus.integration.test.ts` | `20261019000001_campus_question_types.sql` | [Downgraded from Built] W0: depends on blind-marking/live-read evaluation fixes; rubrics in W8. Prior note: Plain-text essay works end-to-end (no structured rubric/AI-assist yet) | placement | S6 | W0 |
| K2.11 | communication | Missing | code reading | None | None | None | None | No audio/video speaking/listening test support | Nothing found | placement | S4, S8 (`EXT`: audio/video) | W12 |
| K2.12 | technical interview | Partial | code reading | `campus.drive_rounds` (`kind='interview'`) | `POST /drives/:id/rounds` | `Placements.tsx` | `campus_drives.sql` | `20261022000001_campus_drives.sql:46` | Round schedule label only; no interview panel, rubric scorecard, questions, or feedback | placement | S8 | W12 |
| K3.01 | drives | Partial | code reading | `campus.placement_drives` | `campus-api` `drives.ts`, `student.ts/my/drives` | `Placements.tsx`; `apps/web` `CollegeDrivesPage.tsx` [web pending] | `campus_drives.sql`; `campus.integration.test.ts` | `20261022000001_campus_drives.sql`; `apps/campus/src/pages/Placements.tsx` | [Re-checked: pending fix/hardening] Works (missing edit/archive/reopen UI; `ProtectedRoute.tsx` omits `/college/drives`) [Partial: web pending] | placement | S2, S8 | W12 |
| K3.02 | eligibility | Partial | code reading | `placement_drives.eligibility` (`is_drive_eligible()`) | `drives.ts` | `Placements.tsx` | `campus_drives.sql` | `20261030000002_college_lifecycle.sql:75` | DB bug: `is_drive_eligible` omits `bm.org_id=d.org_id`; misses attendance/course/prior-score criteria | placement | S1, S8 | W12 |
| K3.03 | batches | Partial | code reading | `placement_drives.batch_ids uuid[]` | `drives.ts` | `Placements.tsx` | `campus_drives.sql` | `20261022000001_campus_drives.sql:26` | [Re-checked: pending fix/hardening] Works (no FK on `batch_ids` array elements — S1) | placement | S1, S8 | W12 |
| K3.04 | pre-screen tests | Partial | code reading | `drive_rounds` (`kind='test'`, `assignment_id`) | `drives.ts:100` | `Placements.tsx` (bug: stale `assignmentId` on kind change!) | `campus_drives.sql` | `apps/campus/src/pages/Placements.tsx:175-177` | Links round to assignment; no automated eligibility cutoff progression | placement | S2, S8 | W12 |
| K3.05 | coding rounds | Partial | code reading | `drive_rounds` (`kind='test'`, linked coding assignment) | `drives.ts:100` | `Placements.tsx` | `campus_drives.sql` | `20261022000001_campus_drives.sql:46` | Manual link only; no automatic round advance by coding score | placement | S8 | W12 |
| K3.06 | shortlisting | Partial | code reading | `campus.drive_registrations` (`shortlisted`/`selected`/`rejected`) | `POST /drives/:id/decisions` (bulk) | `Placements.tsx` | `campus_drives.sql`; `campus.integration.test.ts` | `apps/campus-api/src/routes/drives.ts:172` | Manual bulk decisions only (drive-level, not per-round automated shortlisting; dedupe key skips re-notify on toggle) | placement | S8 | W12 |
| K3.07 | round scores | Missing | code reading | None (`drive_registrations` is drive-level only, no per-round score table) | None | None | None | `20261022000001_campus_drives.sql:59` | Nothing found | placement | S8 | W12 |
| K3.08 | interview outcomes | Missing | code reading | None (no interview feedback/scorecard/per-round outcome) | None | None | None | `20261022000001_campus_drives.sql:46` | Only overall drive decision (`selected`/`rejected`), not per-interview outcome/notes | placement | S8 | W12 |
| K3.09 | placement history | Partial | code reading | `campus.drive_registrations` (persisted per drive) | `GET /my/drives`, `GET /drives/:id/students` | `Placements.tsx`, `CollegeDrivesPage.tsx` | `campus_drives.sql` | `20261022000001_campus_drives.sql:59` | Drive-by-drive list only; no cross-drive student offer/placement history timeline or CTC stats | placement | S8 | W12 |
| K3.10 | shortlist export | Built | test run | N/A | `GET /drives/:id/students?format=csv` (+ `logExport`) | `Placements.tsx` | `campus.integration.test.ts` | `apps/campus-api/src/routes/drives.ts:122` | CSV export works (Excel/PDF missing — S6/S8) | placement | S8 | Done |
| K3.11 | employer reports | Missing | code reading | None | None | None | None | Searched `drives.ts`, `Placements.tsx` for shareable employer report | Nothing found | placement | S8 | W12 |
| K4.01 | aptitude | Missing | code reading | `readiness_snapshots` (Forge only, excludes Campus tests!) | `apps/api` `readiness.service.ts` | `apps/web` `ReadinessCard` | `readiness.test.ts` | `apps/api/src/modules/auth/services/readiness.service.ts:154` | No Campus aptitude readiness dimension | placement | S8 | W12 |
| K4.02 | coding | Partial | code reading | `readiness_snapshots` (Forge practice coding only) | `apps/api` `readiness.service.ts` | `apps/web` `ReadinessCard` | `readiness.test.ts` | `apps/api/src/modules/auth/services/readiness.service.ts` | Excludes Campus coding tests (`assignment_id IS NOT NULL`) | placement | S8 | W12 |
| K4.03 | DSA | Partial | code reading | `readiness_snapshots` (Forge problem topics) | `apps/api` `readiness.service.ts` | `apps/web` `ReadinessCard` | `readiness.test.ts` | `apps/api/src/modules/auth/services/readiness.service.ts` | Forge-only; not integrated with Campus portal or tests | placement | S8 | W12 |
| K4.04 | technical knowledge | Missing | code reading | None | None | None | None | Searched `readiness.service.ts`, `analytics.ts` for Campus technical readiness score | Nothing found | placement | S8 | W12 |
| K4.05 | communication | Missing | code reading | None | None | None | None | Searched `readiness.service.ts`, `analytics.ts` for communication score | Nothing found | placement | S8 | W12 |
| K4.06 | subject proficiency | Missing | code reading | None (no `subjects` table) | None | None | None | Searched `migrations/`, `analytics.ts` | Nothing found | placement | S3, S8 | W12 |
| K4.07 | company-specific readiness | Missing | code reading | None | None | None | None | Searched `readiness.service.ts`, `drives.ts` | Nothing found | placement | S8 | W12 |
| K4.08 | history | Partial | code reading | `public.readiness_snapshots` (Forge self-paced history only) | `apps/api` `readiness.service.ts` | `apps/web` `ReadinessCard` | `readiness.test.ts` | `20261102000001_readiness_snapshots.sql` | No Campus student readiness history | placement | S8 | W12 |
| K4.09 | Connect to courses and coding practice | Partial | code reading | `campus.course_assignments`, `public.problems` (`owner_org_id`) | `campus-api` `courses.ts`, `content.ts`; `apps/web` links `/topics` | `Courses.tsx`, `CampusResultPage.tsx` links `/topics` & `/ai-coach` [web pending] | `campus_courses.sql` | `apps/web/src/pages/campus/CampusResultPage.tsx:235-244`; `20261017000001` | Trailing requirement sentence in K4. Generic `/topics` link exists; no topic-targeted course/problem recommendation from weak exam tags or readiness profile | placement | S8 | W12 |
| L1.01 | LMS | Blocked | code reading | None | None | None | None | Searched repo for Moodle/Canvas/Blackboard/LMS API | [EXT-LMS-ERP] Nothing found | integrations | S9 (`EXT`: LMS) | Blocked |
| L1.02 | ERP | Blocked | code reading | None | None | None | None | Searched repo for ERP integration | [EXT-LMS-ERP] Nothing found | integrations | S9 (`EXT`: ERP) | Blocked |
| L1.03 | student information system | Blocked | code reading | None | None | None | None | Searched repo for SIS integration | [EXT-LMS-ERP] Nothing found | integrations | S9 (`EXT`: SIS) | Blocked |
| L1.04 | single sign-on | Blocked | code reading | `organizations.email_domains` column only (unused for SSO!) | None (Google/GitHub consumer OAuth only) | `Settings.tsx:125` says "future single sign-on" | None | `apps/campus/src/pages/Settings.tsx:125` | [EXT-SSO] No SAML/OIDC/Keycloak/Okta/Google-Workspace SSO | integrations | S9 (`EXT`: IdP/SSO) | Blocked |
| L1.05 | API access | Missing | code reading | None | None (JWT user auth only, no tenant API keys/OAuth clients) | None | None | Searched `campus-api/src/`, `apps/api/src/` for `api_key`/`apiKey` | No institutional API key management, scopes, or public developer API | integrations | S9 | W14 |
| L1.06 | webhooks | Missing | code reading | None (only inbound Razorpay/GitHub/WhatsApp + `N8N_WEBHOOK_URL` in `apps/api`) | None in `campus-api` | None | None | `apps/api/src/modules/learning/services/chapters.service.ts:659` | No per-college outbound webhook subscriptions, signing secrets, or delivery logs | integrations | S9 | W14 |
| L1.07 | LTI | Blocked | code reading | None | None | None | None | Searched repo for `LTI`/`lti` | [EXT-LMS-ERP] Nothing found | integrations | S9 (`EXT`: LMS/LTI) | Blocked |
| L1.08 | CSV/Excel import | Partial | code reading | `campus.roster_entries`, `content_import_batches` | `campus-api` CSV only (`org.ts:397`, `tests.ts:447,470`) | `apps/campus` `sheets.ts` parses `.xlsx`→CSV client-side (`fflate`, rejects `.xls`) | `roster.test.ts`; `questionSheet.test.ts` | `apps/campus/src/lib/sheets.ts`; `apps/campus-api/src/routes/tests.ts:470` | Works for roster & non-coding questions; no server-side `.xlsx`/`.xls` parse, no coding/audience/grade imports, Zod 5 MB vs JSON 3 MB | integrations | S2, S4, S5, S6 | W14 |
| L1.09 | college branding | Partial | code reading | `campus.organizations.{logo_url, brand_color, slug}` | `public.ts:9`, `org.ts:48` | `Settings.tsx` (WCAG contrast check), `Login.tsx`, `Layout.tsx`, subdomain routing | `campus.integration.test.ts` | `apps/campus/src/pages/Settings.tsx`; `apps/campus-api/src/routes/org.ts:48` | [Re-checked: pending fix/hardening] Works (fix `javascript:` URL validation on `logoUrl` — S0; no custom domain/email branding) | integrations | S0, S9 | W14 |
| L2.01 | Immutable exam event history | Partial | code reading | `campus.proctoring_events`, `campus.audit_log`, `attempt_adjustments` | Append-only endpoints in `campus-api` | `Activity.tsx`, `LiveBoard.tsx` timeline | `campus_audit_roles.sql` | `20261020000001_campus_audit_roles.sql:88` | **No `BEFORE UPDATE/DELETE` immutability triggers** (owner/`service_role` can mutate/delete!), no hash chain, `proctoring_events` student INSERT unrestricted (S0) | compliance | S0, S1, S9 | W14 |
| L2.02 | marks history | Partial | code reading | `campus.attempt_adjustments` (`kind='grade'`) | `GET .../timeline` | `LiveBoard.tsx` | `campus.integration.test.ts` | `20261019000001:55` | No old→new marks delta, no immutability trigger, not shown as grade history on `AssignmentResults.tsx` | compliance | S1, S6, S9 | W14 |
| L2.03 | question version history | Missing | code reading | None | None | None | None | Searched `migrations/` for `question_version` | Nothing found | compliance | S1, S4 | W14 |
| L2.04 | permission audit | Partial | code reading | `campus.audit_log` triggers on `custom_roles`, `org_memberships` | `GET /orgs/:orgId/activity` | `Activity.tsx` | `campus_audit_roles.sql` | `20261020000001_campus_audit_roles.sql:114` | Changes logged, but no immutability trigger, `asSystem` writes `actor_id=NULL`, no diff viewer, no role-permission change alert | compliance | S1, S9 | W14 |
| L2.05 | publication history | Partial | code reading | `campus.audit_log` trigger on `assignments` | `GET /orgs/:orgId/activity` | `Activity.tsx` | `campus_audit_roles.sql` | `20261020000001_campus_audit_roles.sql` | Generic row diff only; no explicit publication sign-off/unpublish record | compliance | S6, S9 | W14 |
| L2.06 | evidence retention | Partial | code reading | `proctoring_snapshots` comment says 90d; `apps/api/src/modules/core/routes/cron.ts:156` purges >90d | `POST /api/cron/purge-personal-data` (`apps/api` only, not `campus-api`) | Hardcoded copy `"Kept 90 days"` (`Assignments.tsx:270`) | None | `apps/api/src/modules/core/routes/cron.ts:156`; `proctoring.ts:105` | No per-college configurable retention policy, legal hold, or automated purge for `proctoring_events`/`audit_log`/other evidence | compliance | S7, S9 | W14 |
| L2.07 | consent | Partial | code reading | `test_attempts.consent` JSONB | `POST /my/assignments/:id/start` stores `consent.rules` | `CampusExamPage.tsx` checkbox | `campus.integration.test.ts` | `20261020000001:174`; `apps/campus-api/src/services/attempts.ts:857` | Stored on start, **never checked by `saveSnapshot`!** No versioned consent policy table or consent withdrawal log | compliance | S1, S9 | W14 |
| L2.08 | evidence access control | Partial | code reading | RLS on `proctoring_snapshots` (`SELECT` only for `invigilate`/`reports.view`), `proctoring_events` | `campus-api` `assignments.ts:503` (`private, no-store`) | `Integrity.tsx`, `LiveBoard.tsx` | `proctoring_snapshots.sql` | `20261107000001_proctoring_snapshots.sql` | Good SELECT scoping; missing view/download audit logging (who viewed which snapshot), S0 open student INSERT on `proctoring_events` | compliance | S0, S9 | W14 |
| L2.09 | data export | Partial | code reading | N/A | CSV exports for operational views; **no DPDP/GDPR user/college data-export bundle!** | Individual CSV buttons | `campus.integration.test.ts` | `apps/campus-api/src/routes/org.ts:640` | No student subject-access export or full institution archive export (and `GET /activity?format=csv` missing `logExport`) | compliance | S9 | W14 |
| L2.10 | data deletion | Missing | code reading | None (`ON DELETE CASCADE` on `users`/`orgs` is destructive, not DPDP erasure workflow!) | None | None | None | Searched `campus-api/src/`, `apps/api/src/` for erasure/anonymise workflow | No right-to-erasure anonymisation workflow preserving immutable exam stats/audit records | compliance | S9 | W14 |
| L2.11 | accessibility exceptions | Missing | code reading | None (`assignment_accommodations` is `extra_percent` only) | None | None | None | `20261016000001_campus_pools_accommodations.sql:22` | No standing accessibility exception registry (e.g., proctoring/fullscreen/webcam exemption, scribe approval, audit) | compliance | S5, S9 | W14 |
| L3.01 | Examination start notifications | Missing | code reading | None | None | None | None | docs/audit_parts/J_K_L.md (L1.10) | No automatic exam-open notification trigger | notifications | W13 | W13 |
| L3.02 | Submission confirmation notification | Missing | code reading | None | None | None | None | docs/audit_parts/J_K_L.md (L1.11) | No in-app/email receipt sent on attempt submit | notifications | W13 | W13 |
| L3.03 | Notification preferences (Campus/College) | Partial | code reading | user notification prefs (apps/api) | apps/api settings routes | apps/web NotificationSettingsPage | None | docs/audit_parts/J_K_L.md (L1.15) | Not integrated into Campus notification categories/portal | notifications | W13 | W13 |
| L3.04 | Notification history | Partial | code reading | public.notifications | GET /me/notifications | NotificationBell (web only) | notifications.sql | docs/audit_parts/J_K_L.md (L1.16) | No delivery-log / Campus sent-history view | notifications | W13 | W13 |
| L3.05 | Bulk notifications / broadcast | Partial | code reading | None | POST /admin/communication/send returns 501; broadcastNotification fakes 0 | Admin CommunicationCenter | None | docs/audit_parts/J_K_L.md (L1.17) | W0 honesty fix (remove fake 0); implement real in-app/email batch fanout in W13 | notifications | W0 | W13 |
| L3.06 | Scheduled notifications | Missing | code reading | None | None | None | None | docs/audit_parts/J_K_L.md (L1.18) | No scheduled notification queue/cron dispatcher | notifications | W13 | W13 |
| M1.01 | Excel import/export (.xlsx) | Partial | code reading | N/A | CSV only (fflate helper in UI) | ImportQuestions.tsx | questionSheet.test.ts | docs/audit_parts/M_N_P.md (M1.09) | No real server-side .xlsx import/export | integrations | W3 | W14 |
| M1.02 | PDF reports generation | Partial | code reading | N/A | None server-side | Print views only | None | docs/audit_parts/M_N_P.md (M1.10) | No server-side PDF marksheet/report generator | results | W9 | W9 |
| M1.03 | Judge0 production integration | Blocked | code reading | N/A | packages/judge + judge0.service.ts | CodingQuestion.tsx | judge.test.ts (mocked) | docs/audit_parts/M_N_P.md (M1.11) | [EXT-SANDBOXES] JUDGE0_* unset in .env; legacy Java path leaks outputs (W0 fix) | evaluation | EXT-SANDBOXES | Blocked |
| M1.04 | Monaco Editor integration | Partial | code reading | N/A | N/A | apps/web CodingQuestion.tsx | None (no browser test) | docs/audit_parts/M_N_P.md (M1.12) | Works in CodingQuestion.tsx; add browser test [web pending] | exam-delivery | W6 | W6 |
| M1.05 | Email provider integration (Resend) | Partial | code reading | N/A | email.service.ts (escapeHtml missing W0) | N/A | None live | docs/audit_parts/M_N_P.md (M1.15) | W0 escapeHtml fix; RESEND_API_KEY unset in campus-api/.env; add retry worker | notifications | W0 | W13 |
| M1.06 | SMS provider integration (MSG91) | Blocked | code reading | N/A | Stub/unset env | None | None | docs/audit_parts/M_N_P.md (M1.16) | [EXT-SMS] MSG91_* unset; DLT registration required | notifications | EXT-SMS | Blocked |
| M1.07 | WhatsApp provider integration (Meta) | Blocked | code reading | N/A | whatsapp.service.ts broken queries (W0) | None | None | docs/audit_parts/M_N_P.md (M1.17) | [EXT-WHATSAPP] WHATSAPP_* unset; W0 fixes broken columns/signature | notifications | EXT-WHATSAPP | Blocked |
| M1.08 | Object storage integration | Blocked | code reading | N/A | notebooks only | None for assessments | None | docs/audit_parts/M_N_P.md (M1.18) | [EXT-OBJECT-STORAGE] Needs bucket decision & signed-URL pipeline | integrations | EXT-OBJECT-STORAGE | Blocked |
| M1.09 | External identity verification | Blocked | code reading | None | None | None | None | docs/audit_parts/M_N_P.md (M1.19) | [EXT-IDV] Requires licensed KYC/IDV vendor & DPDP legal review | proctoring | EXT-IDV | Blocked |
| M1.10 | AI model integration | Blocked | code reading | public.admin_ai_config | apps/api AI routes (admin_logs secret leak W0) | Admin AI settings | None | docs/audit_parts/M_N_P.md (M1.20) | [EXT-AI-PROVIDER] W0 redacts admin_logs; owner sets provider/budget/DPA | ai-assist | EXT-AI-PROVIDER | Blocked |
| M1.11 | API documentation (OpenAPI/Swagger) | Missing | code reading | N/A | None | None | None | docs/audit_parts/M_N_P.md (M1.21) | No OpenAPI spec generated or served for /api or /campus/v1 | integrations | W14 | W14 |
| M1.12 | API versioning | Partial | code reading | N/A | /campus/v1 versioned; /api mostly unversioned | N/A | None | docs/audit_parts/M_N_P.md (M1.22) | Document versioning policy & deprecation headers | integrations | W14 | W14 |
| M1.13 | API authentication (external API keys) | Partial | code reading | None for college API keys | JWT bearer auth only | None | campus.integration.test.ts | docs/audit_parts/M_N_P.md (M1.23) | No scoped revocable college API keys for ERP/integrations | integrations | W14 | W14 |
| M1.14 | API rate limiting (resilient) | Partial | code reading | N/A | apps/api RedisStore lacks fallback; campus-api in-memory | N/A | None | docs/audit_parts/M_N_P.md (M1.24) | W0 bug: Redis outage breaks rate-limited apps/api routes | integrations | W0 | W0 |
| M1.15 | Webhook retry handling | Missing | code reading | None | None | None | None | docs/audit_parts/M_N_P.md (M1.25) | No outbound webhook delivery log/exponential backoff queue | integrations | W14 | W14 |
| M1.16 | Integration health monitoring | Partial | code reading | N/A | admin-health.service.ts uses Math.random() mock! | Admin SystemHealth | None | docs/audit_parts/M_N_P.md (M1.26) | W0 bug: remove Math.random() mock metrics; report real DB/Redis/Judge0/email checks | integrations | W0 | W0 |
| N1.01 | Authentication security (phone OTP prod JWT) | Partial | code reading | user_sessions | auth-phone.controller.ts signs JWT_SECRET (W0 bug) | Auth pages | s0Security.test.ts | docs/audit_parts/M_N_P.md (N1.01) | W0 bug: phone OTP uses JWT_SECRET (rejected in prod), unrevocable, OTP_SALT fallback | core-tenancy | W0 | W0 |
| N1.02 | Authorization security (custom role escalation) | Partial | code reading | campus.custom_roles | campus-api org.ts:318,541-574 (W0 bug) | People.tsx | campus_audit_roles.sql | docs/audit_parts/M_N_P.md (N1.02) | W0 bug: self-check missing on customRoleId + members.manage can grant all 12 perms | core-tenancy | W0 | W0 |
| N1.03 | Tenant isolation (admin-testseries & org scoping) | Partial | code reading | RLS policies | admin-testseries lacks owner_org_id filter (W0 bug) | Admin QuestionBank | campus_isolation.sql | docs/audit_parts/M_N_P.md (N1.03) | W0 bug: admin-testseries leaks college private Qs/tests across tenants | core-tenancy | W0 | W0 |
| N1.04 | API input validation (Zod everywhere) | Partial | code reading | N/A | admin-testseries lacks Zod; ILIKE unescaped (W0) | N/A | None | docs/audit_parts/M_N_P.md (N1.04) | W0: add strict Zod schemas + escape ILIKE wildcards | core-tenancy | W0 | W0 |
| N1.05 | SQL injection protection | Built | test run | Parameterized SQL | pg pool $1 params; Supabase query builder | N/A | s0Security.test.ts + campus.integration.test.ts | docs/audit_parts/M_N_P.md (N1.05) | Parameterized queries across repos (ILIKE escaping tracked in N1.04) | core-tenancy | None | Done |
| N1.06 | XSS protection (HTML emails & user content) | Partial | code reading | N/A | email.service.ts lacks escapeHtml (W0 bug) | React JSX escaping | None | docs/audit_parts/M_N_P.md (N1.06) | W0: escape user-supplied fields in email HTML templates | notifications | W0 | W0 |
| N1.07 | CSRF protection / origin checks | Partial | code reading | N/A | Bearer JWT (immune to cookie CSRF); verify CORS origins | N/A | None | docs/audit_parts/M_N_P.md (N1.07) | Add automated CORS/origin allowlist check test | core-tenancy | W14 | W14 |
| N1.08 | Secure file uploads | Partial | code reading | notebooks bucket | CSV/import caps; file answers blocked | ImportQuestions.tsx | None | docs/audit_parts/M_N_P.md (N1.08) | Verify MIME/size/path sanitization tests for notebooks & future uploads | integrations | W14 | W14 |
| N1.09 | Rate limiting consistency | Partial | code reading | N/A | community reports capped; RedisStore fallback missing (W0) | N/A | None | docs/audit_parts/M_N_P.md (N1.09) | W0: add Redis error fallback & cover campus-api limits | integrations | W0 | W0 |
| N1.10 | Session security (revocation + DB TLS) | Partial | code reading | user_sessions | campus-api ignores revocation; database.ts TLS rejectUnauthorized:false | N/A | None | docs/audit_parts/M_N_P.md (N1.10) | W0: enforce isSessionRevoked in campus-api & strict TLS default | core-tenancy | W0 | W0 |
| N1.11 | Sensitive info protection (admin_logs secret leak) | Partial | code reading | public.admin_logs | adminLogging.ts logs raw req.body (W0 bug) | Admin AuditLogs (404!) | None | docs/audit_parts/M_N_P.md (N1.11) | W0: redact sensitive keys in adminLogging + fix AuditLogs.tsx /admin/logs path | compliance | W0 | W0 |
| N1.12 | Secret management (dev test-db key owner decision) | Partial | code reading | N/A | 10 scripts moved to .env; test-db.{js,ts} left untouched per owner rule | N/A | None | docs/audit_parts/M_N_P.md (N1.12) | Owner explicitly forbids touching OpenRouter key in test-db.{js,ts}; report only on scan | compliance | Owner rule | W0 |
| N1.13 | Audit logs (actor attribution & triggers) | Partial | code reading | campus.audit_log; public.admin_logs | org.ts PATCH /settings uses asSystem; no audit_row on organizations | AuditLogs.tsx 404 | campus_audit_roles.sql | docs/audit_parts/M_N_P.md (N1.13) | W0: actor-attribute settings, add organizations trigger, fix Admin AuditLogs 404 | compliance | W0 | W0 |
| N1.14 | Token expiration verification | Built | test run | N/A | supabaseJwt.ts checks exp + HS256/ES256 pin + kid | N/A | s0Security.test.ts | apps/api/src/utils/supabaseJwt.ts | Verified via s0Security.test.ts (phone OTP tracked in N1.01) | core-tenancy | None | Done |
| N1.15 | Secure password handling | Partial | code reading | Supabase Auth bcrypt/argon2 | Delegated to Supabase Auth | Auth pages | None | docs/audit_parts/M_N_P.md (N1.12) | Verify min password policy & rate limits in docs/config | core-tenancy | W14 | W14 |
| N2.01 | Server-authoritative timer | Built | test run | test_attempts.deadline_at | attempts.ts + guard_test_attempt_state | CampusExamPage | campus.integration.test.ts + s1_attempt_protection.sql | docs/audit_parts/M_N_P.md (N2.01) | Deadline enforced server-side (UI countdown test in E1.08) | exam-delivery | None | Done |
| N2.02 | Server-authoritative scoring | Built | test run | test_attempts.score | packages/assessment-core/src/scoring.ts | N/A | scoring.test.ts + campus.integration.test.ts | docs/audit_parts/M_N_P.md (N2.02) | All scores computed server-side (msq/nat partial/neg options in W8) | evaluation | None | Done |
| N2.03 | Server-authoritative submission | Built | test run | test_attempts.status | attempts.ts submitAttempt | CampusExamPage | campus.integration.test.ts + s1_attempt_protection.sql | docs/audit_parts/M_N_P.md (N2.03) | Server locks submitted attempt; CampusExamPage 400/422 deadlock in W6 | exam-delivery | None | Done |
| N2.04 | Attempt state machine (immutable S1 guard) | Partial | test run | guard_test_attempt_state trigger | attempts.ts + mock-test.service.ts | N/A | s1_attempt_protection.sql | docs/audit_parts/M_N_P.md (N2.04) | Verify W0 race fix on gradeCodingAnswers & retention purge flag | exam-delivery | W0 | W0 |
| N2.05 | Submission idempotency | Built | test run | test_attempts unique/status | attempts.ts submitAttempt | N/A | campus.integration.test.ts | docs/audit_parts/M_N_P.md (N2.06) | Repeated submit returns existing result safely | exam-delivery | None | Done |
| N2.06 | Duplicate attempt prevention | Built | test run | test_attempts unique index | attempts.ts startAttempt | N/A | campus.integration.test.ts | docs/audit_parts/M_N_P.md (N2.07) | Atomic max_attempts guard on Campus attempts | exam-delivery | None | Done |
| N2.07 | Hidden answer & test-case protection | Partial | test run | S0/S1 RLS + test_attempt_questions | stripQuestionForStudent; legacy javaExecutor stdin leak (W0) | N/A | s0Security.test.ts + s0_security_containment.sql + judge.test.ts | docs/audit_parts/M_N_P.md (N2.08-N2.09) | W0 bug: legacy javaExecutor.ts still sends expected output on stdin | evaluation | W0 | W0 |
| N2.08 | Exam configuration versioning | Partial | code reading | test_attempt_questions snapshot (no test config snapshot) | attempts.ts | None | s1_attempt_protection.sql | docs/audit_parts/M_N_P.md (N2.12) | Snapshot full assignment rules/scoring config per attempt (W5) | exam-builder | W5 | W5 |
| N3.01 | Browser crash recovery test & guarantee | Partial | code reading | test_attempts.answers | attempts.ts | CampusExamPage | None automated | docs/audit_parts/M_N_P.md (N3.02) | Add crash/reload Playwright test + local draft backup [web pending] | exam-delivery | W6 | W6 |
| N3.02 | Autosave reliability (FOR UPDATE + txn) | Partial | code reading | test_attempts.answers | testseries.service.ts lacks FOR UPDATE & txn (W0) | N/A | testseries.service.test.ts | docs/audit_parts/M_N_P.md (N3.03) | W0: wrap testseries startAttempt & autosave in txn with FOR UPDATE | exam-delivery | W0 | W0 |
| N3.03 | Database transaction integrity | Partial | code reading | PG17 | Several multi-write paths non-transactional (W0) | N/A | campus_assessments.sql | docs/audit_parts/M_N_P.md (N3.04) | W0: extendAttempt audit, gradeCodingAnswers, testseries startAttempt txns | core-tenancy | W0 | W0 |
| N3.04 | Background job retry (BullMQ coding & email) | Partial | code reading | None | email.worker.ts is empty stub; coding judge inline | None | None | docs/audit_parts/M_N_P.md (N3.05) | Implement BullMQ coding judge queue (W6) & email worker retry (W13) | evaluation | W6 | W6 |
| N3.05 | Failed grading recovery | Partial | code reading | test_attempts | rejudge exists; coding judge error swallowed (W0) | None | None | docs/audit_parts/M_N_P.md (N3.06) | Add grading_status='pending'/'failed' retry queue & admin retry button | evaluation | W6 | W6 |
| N3.06 | Redis failure handling | Partial | code reading | N/A | rateLimit.ts RedisStore lacks fallback (W0) | N/A | None | docs/audit_parts/M_N_P.md (N3.07) | W0: degrade gracefully when Redis is unavailable | integrations | W0 | W0 |
| N3.07 | Queue monitoring | Missing | code reading | None | None | None | None | docs/audit_parts/M_N_P.md (N3.08) | No BullMQ queue depth/failed-job endpoint or Admin panel card | integrations | W6 | W14 |
| N3.08 | Video processing recovery | Blocked | code reading | None | None | None | None | docs/audit_parts/M_N_P.md (N3.09) | [EXT-AV-STREAM] Deferred with video recording/streaming | proctoring | EXT-AV-STREAM | Blocked |
| N3.09 | Concurrent candidate handling | Partial | code reading | PG pool | race in gradeCodingAnswers & autosave (W0) | N/A | None load-tested | docs/audit_parts/M_N_P.md (N3.10) | Fix W0 races + verify concurrent submits in integration test | exam-delivery | W0 | W6 |
| N3.10 | High-load examination testing | Partial | code reading | N/A | k6/load scripts partial | N/A | Not executed | docs/audit_parts/M_N_P.md (N3.11) | Add local disposable load-test script & doc (prod run needs owner approval) | integrations | W14 | W14 |
| N3.11 | Database backup | Blocked | code reading | Managed Supabase | N/A | N/A | None | docs/audit_parts/M_N_P.md (N3.12) | [EXT-INFRA-OPS] Managed backup/PITR config on live Supabase requires owner | compliance | EXT-INFRA-OPS | Blocked |
| N3.12 | Disaster recovery | Blocked | code reading | Managed Supabase | N/A | N/A | None | docs/audit_parts/M_N_P.md (N3.13) | [EXT-INFRA-OPS] RPO/RTO & restore drill require owner staging env | compliance | EXT-INFRA-OPS | Blocked |
| N3.13 | System health monitoring | Partial | code reading | N/A | admin-health.service.ts uses Math.random()! | Admin SystemHealth | None | docs/audit_parts/M_N_P.md (N3.14) | W0: replace Math.random() with real health probes | integrations | W0 | W0 |
| N3.14 | Error logging & structured correlation | Partial | code reading | N/A | logger exists; inconsistent request IDs in campus-api | N/A | None | docs/audit_parts/M_N_P.md (N3.15) | Add request-ID correlation & redacted error logging | integrations | W14 | W14 |
| N4.01 | Sensitive data encryption review | Partial | code reading | PG at-rest (managed) | TLS rejectUnauthorized:false in database.ts (W0) | N/A | None | docs/audit_parts/M_N_P.md (N4.07) | W0: strict TLS verification default in database.ts | compliance | W0 | W0 |
| N4.02 | Audit evidence access history | Partial | code reading | campus.audit_log | Exports logged; snapshot reads incomplete | Activity.tsx | campus_audit_roles.sql | docs/audit_parts/M_N_P.md (N4.08) | Log every proctoring snapshot/evidence view with actor & reason | compliance | W14 | W14 |
| N4.03 | Accessibility compliance across portals | Partial | code reading | N/A | N/A | Campus + web partial | None axe run | docs/audit_parts/M_N_P.md (N4.09) | Run keyboard/contrast/axe pass across Campus, Admin & My College | core-tenancy | W6 | W14 |
| N4.04 | Privacy incident handling workflow | Missing | code reading | None | None | None | None | docs/audit_parts/M_N_P.md (N4.10) | No breach/privacy-incident register or notification runbook | compliance | W14 | W14 |
| N4.05 | Indian DPDP Act 2023 requirements review | Partial | code reading | Retention purge broken by S1 trigger (W0) | cron.ts + purge routes | Settings | None | docs/audit_parts/M_N_P.md (N4.12) | W0: fix cron.ts purge flag + add DPDP notice/export/erasure checklist in W14 | compliance | W0 | W14 |
| N4.06 | Retention purge scheduler wiring | Partial | code reading | proctoring_snapshots 90d | cron.ts deletes without app.allow_retention_purge='on' (W0 bug!) | None | None | docs/audit_parts/M_N_P.md (N4.04) | W0 bug: wrap purge in tx with SET LOCAL app.allow_retention_purge='on' & expose scheduler trigger | compliance | W0 | W0 |

## Old → New ID Map (`FULL_AUDIT_REPORT.md` 802 A–N Items)

Cross-reference for all 802 items from `docs/audit_parts/FULL_AUDIT_REPORT.md` Section 2. Part P (65 layer verification checks) applies as the Definition of Done for every work package rather than standalone feature rows. Part O (154 steps across 10 end-to-end flows) serves as acceptance tests across `W1`–`W14`.

| Audit ID | Canonical STATUS ID | Audit Item |
|---|---|---|
| `A1.01` | `I1.01` | Multiple institution support |
| `A1.02` | `I1.02` | Multi-campus management |
| `A1.03` | `A6.01` | Institution profile |
| `A1.04` | `L1.09` | Institution branding |
| `A1.05` | `A6.01` | Institution-level settings |
| `A1.06` | `I1.01` | Institution data isolation |
| `A1.07` | `A6.02` | Institution activation/deactivation |
| `A1.08` | `A6.03` | Institution subscription and feature access controls |
| `A2.01` | `I1.07` | Academic year management |
| `A2.02` | `I1.08` | Semester management |
| `A2.03` | `I1.03` | Department management |
| `A2.04` | `I1.05` | Faculty/branch management |
| `A2.05` | `I1.06` | Course/program management |
| `A2.06` | `I1.11` | Subject management |
| `A2.07` | `A6.04` | Subject-to-semester mapping |
| `A2.08` | `I1.09` | Batch management |
| `A2.09` | `I1.10` | Section management |
| `A2.10` | `A6.05` | Class/group management |
| `A2.11` | `I1.13` | Subject-to-faculty assignment |
| `A2.12` | `I1.13` | Faculty-to-department assignment |
| `A2.13` | `I1.12` | Student-to-batch assignment |
| `A2.14` | `I1.10` | Student-to-section assignment |
| `A2.15` | `A6.06` | Academic progression and historical records |
| `A2.16` | `A6.07` | Promotion to the next semester/year |
| `A2.17` | `A6.08` | Archived academic sessions |
| `A3.01` | `L1.08` | Bulk student import using CSV/Excel |
| `A3.02` | `A6.09` | Bulk faculty import |
| `A3.03` | `A6.10` | Individual student creation |
| `A3.04` | `A6.11` | Individual faculty creation |
| `A3.05` | `I1.12` | Student enrollment |
| `A3.06` | `I1.13` | Faculty enrollment |
| `A3.07` | `A6.12` | Bulk user activation/deactivation |
| `A3.08` | `A6.13` | Student profile management |
| `A3.09` | `A6.14` | Faculty profile management |
| `A3.10` | `A6.13` | Student ID/roll number management |
| `A3.11` | `A6.15` | Registration number management |
| `A3.12` | `I2.09` | User authentication |
| `A3.13` | `A6.16` | Password reset |
| `A3.14` | `A6.17` | Session management |
| `A3.15` | `L1.04` | Single sign-on support |
| `A3.16` | `I1.14` | Custom roles |
| `A3.17` | `I1.15` | Granular permissions |
| `A3.18` | `A6.18` | Role inheritance where applicable |
| `A3.19` | `L2.04` | Permission audit logs |
| `A4.01` | `I2.01` | Platform owner/super administrator |
| `A4.02` | `I2.02` | Institution administrator |
| `A4.03` | `I2.03` | Principal/director |
| `A4.04` | `I2.04` | Examination controller |
| `A4.05` | `I2.05` | Head of Department |
| `A4.06` | `I2.06` | Faculty/teacher |
| `A4.07` | `I2.07` | Invigilator |
| `A4.08` | `I2.08` | Placement officer |
| `A4.09` | `A6.19` | Evaluator |
| `A4.10` | `I2.09` | Student |
| `A4.11` | `I2.10` | Auditor/read-only user |
| `A4.12` | `I1.14` | Custom institutional roles |
| `B1.01` | `C1.01` | Central question bank |
| `B1.02` | `I3.01` | Create questions |
| `B1.03` | `I3.01` | Edit questions |
| `B1.04` | `C2.09` | Delete/archive questions |
| `B1.05` | `I3.02` | Duplicate questions |
| `B1.06` | `C2.12` | Bulk question import |
| `B1.07` | `C2.13` | Bulk question export |
| `B1.08` | `C2.12` | Excel/CSV import |
| `B1.09` | `I3.03` | Question preview |
| `B1.10` | `C2.03` | Question approval workflow |
| `B1.11` | `C2.02` | Question review workflow |
| `B1.12` | `C1.02` | Question version history |
| `B1.13` | `C1.02` | Question revision history |
| `B1.14` | `C2.01` | Question ownership and authorship |
| `B1.15` | `C1.18` | Question tagging |
| `B1.16` | `I3.02` | Question search |
| `B1.17` | `I3.02` | Advanced question filters |
| `B1.18` | `C1.06` | Question difficulty classification |
| `B1.19` | `C2.04` | Question usage history |
| `B1.20` | `C2.05` | Question performance statistics |
| `B1.21` | `C2.08` | Duplicate question detection |
| `B1.22` | `C2.10` | Question translation |
| `B1.23` | `C2.10` | Multi-language question support |
| `B1.24` | `C2.09` | Question archive and retirement |
| `B2.01` | `C1.01` | Question ID |
| `B2.02` | `C1.03` | Question title |
| `B2.03` | `C1.04` | Question description |
| `B2.04` | `C1.04` | Instructions |
| `B2.05` | `C1.05` | Subject |
| `B2.06` | `C1.05` | Course |
| `B2.07` | `C1.05` | Semester |
| `B2.08` | `C1.05` | Unit |
| `B2.09` | `C1.05` | Chapter |
| `B2.10` | `C1.05` | Topic |
| `B2.11` | `B5.01` | Subtopic |
| `B2.12` | `C1.06` | Difficulty level: Easy, Medium, Hard, Expert |
| `B2.13` | `C1.07` | Bloom's taxonomy classification |
| `B2.14` | `C1.08` | Question type |
| `B2.15` | `C1.09` | Marks |
| `B2.16` | `C1.10` | Negative marks |
| `B2.17` | `C1.11` | Partial marking |
| `B2.18` | `C1.17` | Expected time |
| `B2.19` | `C1.18` | Tags and keywords |
| `B2.20` | `C1.08` | Answer key |
| `B2.21` | `C1.12` | Explanation |
| `B2.22` | `C1.12` | Solution |
| `B2.23` | `C1.13` | Images and attachments |
| `B2.24` | `C2.01` | Question author |
| `B2.25` | `C2.02` | Reviewer |
| `B2.26` | `C2.03` | Approval status |
| `B2.27` | `B5.02` | Creation and modification timestamps |
| `B3.01` | `B1.01` | Single-choice MCQ |
| `B3.02` | `B1.02` | Multiple-select MCQ |
| `B3.03` | `B1.03` | True/False |
| `B3.04` | `B1.04` | Yes/No |
| `B3.05` | `B1.05` | Assertion and Reason |
| `B3.06` | `B1.06` | Match the following |
| `B3.07` | `B1.07` | Sequence/Ordering |
| `B3.08` | `B1.08` | Fill in the blanks |
| `B3.09` | `B1.09` | Dropdown blanks |
| `B3.10` | `B1.10` | One-word answer |
| `B3.11` | `B1.11` | Numerical answer |
| `B3.12` | `B1.12` | Matrix/Grid selection |
| `B4.01` | `B2.01` | Short answer |
| `B4.02` | `B2.02` | Long answer |
| `B4.03` | `B2.02` | Essay |
| `B4.04` | `B2.03` | Paragraph writing |
| `B4.05` | `B2.04` | File upload |
| `B4.06` | `B2.05` | PDF submission |
| `B4.07` | `B2.06` | Image upload |
| `B4.08` | `B2.07` | Mathematical working |
| `B4.09` | `B2.08` | Diagram drawing |
| `B4.10` | `B2.09` | Audio response |
| `B4.11` | `B2.10` | Video response |
| `B4.12` | `B2.11` | Viva/oral response |
| `B4.13` | `B2.12` | Lab report submission |
| `B4.14` | `B5.03` | Handwritten answer upload |
| `B5.01` | `B3.01` | Write code from scratch |
| `B5.02` | `B3.02` | Debug existing code |
| `B5.03` | `B3.03` | Predict program output |
| `B5.04` | `B3.04` | Complete missing code |
| `B5.05` | `B3.05` | SQL query writing |
| `B5.06` | `B3.06` | Database schema design |
| `B5.07` | `B3.07` | HTML/CSS/JavaScript exercises |
| `B5.08` | `B3.08` | API implementation |
| `B5.09` | `B3.09` | Git command exercises |
| `B5.10` | `B3.10` | Linux terminal tasks |
| `B5.11` | `B3.11` | Regex problems |
| `B5.12` | `B3.12` | Code explanation |
| `B5.13` | `B3.01` | Multiple programming languages |
| `B5.14` | `B5.04` | Custom compiler configurations |
| `B5.15` | `H1.09` | Hidden test cases |
| `B5.16` | `H1.08` | Sample test cases |
| `B5.17` | `H1.10` | Custom time limits |
| `B5.18` | `H1.10` | Custom memory limits |
| `B6.01` | `B4.01` | Image hotspot questions |
| `B6.02` | `B4.02` | Diagram labeling |
| `B6.03` | `B4.03` | Drag and drop |
| `B6.04` | `B4.04` | Graph plotting |
| `B6.05` | `B4.05` | Equation editor |
| `B6.06` | `B4.06` | Circuit simulation |
| `B6.07` | `B4.07` | Map marking |
| `B6.08` | `B4.08` | Audio listening tests |
| `B6.09` | `B4.09` | Reading comprehension |
| `B6.10` | `B4.10` | Case studies |
| `B6.11` | `B4.11` | Spreadsheet tasks |
| `B6.12` | `B4.12` | Virtual lab experiments |
| `B7.01` | `C2.11` | Question variants |
| `B7.02` | `B5.05` | Randomized numerical parameters |
| `B7.03` | `B5.06` | Dynamic question generation |
| `B7.04` | `C2.11` | Equivalent difficulty variants |
| `B7.05` | `D3.09` | Randomized answer options |
| `B7.06` | `D3.08` | Randomized question ordering |
| `B7.07` | `H2.16` | AI-assisted question generation |
| `B7.08` | `H2.15` | AI-assisted explanation generation |
| `B7.09` | `C2.10` | AI-assisted question translation |
| `B7.10` | `C2.08` | AI-assisted duplicate detection |
| `B7.11` | `H2.16` | Faculty approval of AI-generated questions |
| `C1.01` | `D1.01` | Exam title |
| `C1.02` | `D1.01` | Description |
| `C1.03` | `D1.06` | Instructions |
| `C1.04` | `D1.02` | Academic year |
| `C1.05` | `D1.03` | Semester |
| `C1.06` | `D1.03` | Examination type |
| `C1.07` | `D1.04` | Institution |
| `C1.08` | `D1.04` | Department |
| `C1.09` | `D1.04` | Branch |
| `C1.10` | `D1.04` | Subject |
| `C1.11` | `D1.05` | Course |
| `C1.12` | `D1.05` | Assigned faculty |
| `C1.13` | `D1.07` | Total marks |
| `C1.14` | `D1.07` | Passing marks |
| `C1.15` | `D1.08` | Examination duration |
| `C1.16` | `D1.09` | Start date/time |
| `C1.17` | `D1.09` | End date/time |
| `C1.18` | `D1.10` | Exam visibility |
| `C1.19` | `D1.11` | Examination language |
| `C1.20` | `D1.12` | Examination mode |
| `C1.21` | `D1.13` | Draft status |
| `C1.22` | `D1.13` | Scheduled status |
| `C1.23` | `D1.13` | Published status |
| `C1.24` | `D1.13` | Active status |
| `C1.25` | `D1.13` | Completed status |
| `C1.26` | `D1.13` | Archived status |
| `C2.01` | `D2.01` | Assign exam to all students |
| `C2.02` | `D2.02` | Assign by department |
| `C2.03` | `D2.03` | Assign by branch |
| `C2.04` | `D2.04` | Assign by semester |
| `C2.05` | `D2.05` | Assign by batch |
| `C2.06` | `D2.05` | Assign by section |
| `C2.07` | `D2.06` | Assign individual students |
| `C2.08` | `D2.07` | Bulk candidate upload |
| `C2.09` | `D2.08` | Include/exclude students |
| `C2.10` | `D2.09` | Eligibility based on attendance |
| `C2.11` | `D2.09` | Eligibility based on previous marks |
| `C2.12` | `D2.09` | Eligibility based on course completion |
| `C2.13` | `D2.09` | Placement eligibility rules |
| `C2.14` | `D2.10` | Special candidate eligibility |
| `C2.15` | `D2.10` | Absent student retest assignment |
| `C3.01` | `D3.01` | Multiple exam sections |
| `C3.02` | `D3.01` | Section-specific instructions |
| `C3.03` | `D3.02` | Section-specific duration |
| `C3.04` | `D3.03` | Section-specific marks |
| `C3.05` | `D3.04` | Mandatory sections |
| `C3.06` | `D3.04` | Optional sections |
| `C3.07` | `D3.06` | Question pools |
| `C3.08` | `D3.07` | Random question selection |
| `C3.09` | `D3.10` | Different paper sets |
| `C3.10` | `D3.11` | Different difficulty distributions |
| `C3.11` | `D3.13` | Section-specific negative marking |
| `C3.12` | `D3.12` | Section-specific passing marks |
| `C3.13` | `C3.01` | Question grouping |
| `C3.14` | `D3.14` | Optional questions |
| `C3.15` | `D3.05` | Section navigation restrictions |
| `C3.16` | `D4.03` | Question navigation restrictions |
| `C4.01` | `D4.01` | Configurable attempt limits |
| `C4.02` | `D4.01` | Multiple attempts |
| `C4.03` | `D4.02` | Whole-exam timer |
| `C4.04` | `D4.02` | Section-wise timer |
| `C4.05` | `E3.01` | Question-wise timer |
| `C4.06` | `D4.03` | Free navigation |
| `C4.07` | `D4.03` | Sequential navigation |
| `C4.08` | `D4.05` | Allow backtracking |
| `C4.09` | `D4.05` | Disable backtracking |
| `C4.10` | `D4.06` | Allow answer changes |
| `C4.11` | `D4.06` | Prevent answer changes after section submission |
| `C4.12` | `D4.07` | Negative marking |
| `C4.13` | `C1.11` | Partial marks |
| `C4.14` | `D4.08` | Auto-submit on expiry |
| `C4.15` | `D4.09` | Late submission handling |
| `C4.16` | `D4.09` | Configurable grace period |
| `C4.17` | `D4.10` | Resume after interruption |
| `C4.18` | `D4.11` | Result visibility configuration |
| `C4.19` | `D4.12` | Delayed answer key release |
| `C4.20` | `D4.12` | Delayed solution release |
| `C4.21` | `D4.13` | Immediate feedback |
| `C4.22` | `D4.13` | Post-exam feedback |
| `C4.23` | `E2.03` | Configurable calculator |
| `C4.24` | `E2.05` | Configurable scratchpad |
| `C5.01` | `D1.14` | Save examination templates |
| `C5.02` | `D1.14` | Reuse templates |
| `C5.03` | `D1.14` | Duplicate examinations |
| `C5.04` | `D1.14` | Subject-specific templates |
| `C5.05` | `D1.14` | Semester-specific templates |
| `C5.06` | `K1.07` | Placement assessment templates |
| `C5.07` | `D1.14` | Department-specific templates |
| `C5.08` | `C3.02` | Template permissions |
| `C5.09` | `C3.03` | Template versioning |
| `D1.01` | `E1.01` | Dedicated examination player |
| `D1.02` | `E1.01` | Fullscreen mode |
| `D1.03` | `E1.02` | Question palette |
| `D1.04` | `E1.03` | Answered status |
| `D1.05` | `E1.02` | Unanswered status |
| `D1.06` | `E1.04` | Mark for review |
| `D1.07` | `E1.05` | Clear response |
| `D1.08` | `E1.06` | Previous question |
| `D1.09` | `E1.06` | Next question |
| `D1.10` | `E1.07` | Section navigation |
| `D1.11` | `E1.08` | Countdown timer |
| `D1.12` | `E1.09` | Autosave status |
| `D1.13` | `E1.10` | Network connectivity status |
| `D1.14` | `E1.09` | Submission status |
| `D1.15` | `E1.11` | Instructions during examination |
| `D1.16` | `E2.02` | Question images |
| `D1.17` | `E2.02` | Equation rendering |
| `D1.18` | `B3.01` | Code editor |
| `D1.19` | `E2.01` | Keyboard navigation |
| `D1.20` | `E2.07` | Accessibility support |
| `D1.21` | `E2.06` | Language selection |
| `D1.22` | `E2.03` | On-screen calculator |
| `D1.23` | `E2.04` | Scientific calculator |
| `D1.24` | `E2.05` | Rough-work scratchpad |
| `D1.25` | `E2.08` | Warning before final submission |
| `D1.26` | `E2.09` | Submission receipt |
| `D1.27` | `E2.09` | Unique attempt ID |
| `D2.01` | `E1.09` | Automatic answer saving |
| `D2.02` | `D5.01` | Manual save option where applicable |
| `D2.03` | `E1.09` | Answer persistence |
| `D2.04` | `F2.07` | Recovery after page refresh |
| `D2.05` | `N3.01` | Recovery after browser crash |
| `D2.06` | `F2.07` | Recovery after network interruption |
| `D2.07` | `N2.05` | Duplicate submission prevention |
| `D2.08` | `N2.05` | Idempotent submission |
| `D2.09` | `N2.03` | Server-side submission timestamp |
| `D2.10` | `E2.09` | Submission confirmation |
| `D2.11` | `N2.03` | Final answer locking |
| `D2.12` | `N2.04` | Attempt status tracking |
| `D2.13` | `D5.02` | Partial submission recovery |
| `D3.01` | `F2.02` | Extra examination time |
| `D3.02` | `D5.03` | Extra time by percentage |
| `D3.03` | `D5.04` | Extra time by fixed duration |
| `D3.04` | `D5.05` | Separate examination attempt |
| `D3.05` | `E2.07` | Accessible question presentation |
| `D3.06` | `E2.07` | Screen-reader support |
| `D3.07` | `E2.01` | Keyboard-only navigation |
| `D3.08` | `D5.06` | Font-size adjustment |
| `D3.09` | `D5.07` | High-contrast mode |
| `D3.10` | `F2.09` | Alternative examination arrangements |
| `D3.11` | `F2.09` | Accommodation audit history |
| `E1.01` | `F1.01` | Examination calendar |
| `E1.02` | `F1.02` | Timetable management |
| `E1.03` | `F1.04` | Multiple examination scheduling |
| `E1.04` | `F1.03` | Bulk scheduling |
| `E1.05` | `E4.01` | Conflict detection |
| `E1.06` | `E4.02` | Student schedule conflict detection |
| `E1.07` | `E4.03` | Faculty schedule conflict detection |
| `E1.08` | `F2.05` | Examination rescheduling |
| `E1.09` | `F2.01` | Delayed start |
| `E1.10` | `F2.02` | Extended duration |
| `E1.11` | `F2.03` | Emergency pause |
| `E1.12` | `F2.06` | Exam reopening |
| `E1.13` | `F2.06` | Authorized retest |
| `E1.14` | `E4.04` | Automatic exam activation |
| `E1.15` | `E4.05` | Automatic exam closure |
| `E2.01` | `E4.06` | Examination centre creation |
| `E2.02` | `E4.07` | Computer lab management |
| `E2.03` | `F1.05` | Room management |
| `E2.04` | `E4.08` | Seating capacity |
| `E2.05` | `E4.09` | Computer allocation |
| `E2.06` | `E4.10` | Student seating assignment |
| `E2.07` | `F1.06` | Invigilator allocation |
| `E2.08` | `E4.11` | Centre-wise examination attendance |
| `E2.09` | `E4.11` | Centre-wise incident reports |
| `E2.10` | `E4.12` | Centre-wise performance reports |
| `E3.01` | `F1.09` | Admit card generation |
| `E3.02` | `F1.08` | Candidate check-in |
| `E3.03` | `F1.10` | Identity verification |
| `E3.04` | `F1.07` | Attendance tracking |
| `E3.05` | `F1.07` | Absent candidate tracking |
| `E3.06` | `F1.08` | Late candidate handling |
| `E3.07` | `F1.11` | Candidate start authorization |
| `E3.08` | `F2.02` | Candidate-specific extra time |
| `E3.09` | `F2.06` | Candidate-specific exam reopening |
| `E3.10` | `F2.08` | Candidate-specific incident reporting |
| `F1.01` | `G1.01` | Tab-switch detection |
| `F1.02` | `G1.01` | Visibility-change detection |
| `F1.03` | `G1.02` | Window-focus monitoring |
| `F1.04` | `G1.03` | Fullscreen exit detection |
| `F1.05` | `G1.04` | Copy detection |
| `F1.06` | `G1.04` | Paste detection |
| `F1.07` | `G1.05` | Cut detection |
| `F1.08` | `G1.06` | Right-click monitoring |
| `F1.09` | `G1.07` | Restricted keyboard shortcut monitoring |
| `F1.10` | `G1.08` | Print restriction |
| `F1.11` | `G1.09` | Navigation monitoring |
| `F1.12` | `G1.10` | Page-exit warnings |
| `F1.13` | `G1.11` | Multiple session detection |
| `F1.14` | `G1.12` | Device/session binding |
| `F1.15` | `G1.13` | Browser heartbeat |
| `F1.16` | `G1.14` | Network disconnection tracking |
| `F1.17` | `G1.14` | Network reconnection tracking |
| `F1.18` | `G8.05` | Suspicious event frequency analysis |
| `F2.01` | `G2.01` | Initial face verification |
| `F2.02` | `G2.03` | Continuous face presence detection |
| `F2.03` | `G2.02` | Face matching against enrolled photo |
| `F2.04` | `G2.04` | Multiple-face detection |
| `F2.05` | `G2.05` | Face absence detection |
| `F2.06` | `G2.17` | Face mismatch detection |
| `F2.07` | `G2.12` | Camera obstruction detection |
| `F2.08` | `G2.12` | Camera disabled detection |
| `F2.09` | `G2.07` | Suspicious movement detection |
| `F2.10` | `G2.08` | Looking-away signals |
| `F2.11` | `G2.16` | Periodic identity verification |
| `F2.12` | `G2.18` | Webcam snapshots |
| `F2.13` | `G2.19` | Video recording |
| `F2.14` | `G2.13` | Audio monitoring with consent |
| `F2.15` | `G2.15` | Background speech signals |
| `F2.16` | `G2.18` | Proctoring session status |
| `F2.17` | `G2.20` | AI incident summaries |
| `F2.18` | `G2.18` | Evidence storage |
| `F2.19` | `L2.06` | Evidence retention policy |
| `F3.01` | `G3.01` | Screen-sharing permission |
| `F3.02` | `G3.02` | Screen recording |
| `F3.03` | `G3.03` | Multiple display detection where supported |
| `F3.04` | `G3.04` | Screen switching detection where supported |
| `F3.05` | `G3.05` | Unauthorized application monitoring through secure client |
| `F3.06` | `G3.06` | Browser navigation monitoring |
| `F3.07` | `G3.07` | Restricted website detection |
| `F3.08` | `G3.09` | Remote desktop indicators |
| `F3.09` | `G3.10` | Screen evidence storage |
| `F3.10` | `G3.10` | Screen recording review |
| `F3.11` | `G3.11` | Live invigilator screen view |
| `F4.01` | `G4.01` | SEB compatibility |
| `F4.02` | `G4.09` | Exam-specific SEB configuration |
| `F4.03` | `G4.01` | Browser lockdown |
| `F4.04` | `G4.02` | Restricted navigation |
| `F4.05` | `G4.03` | Allowed URL configuration |
| `F4.06` | `G4.04` | Application restrictions |
| `F4.07` | `G4.05` | Restricted keyboard shortcuts |
| `F4.08` | `G4.06` | Protected configuration |
| `F4.09` | `G4.06` | Browser-to-server verification |
| `F4.10` | `G4.01` | Exam start verification |
| `F4.11` | `G4.06` | Configuration validation |
| `F4.12` | `G4.01` | Secure browser compatibility tests |
| `F4.13` | `G4.01` | Candidate instructions and installation flow |
| `F5.01` | `G5.01` | Live invigilator dashboard |
| `F5.02` | `G5.02` | Multiple webcam feeds |
| `F5.03` | `G5.03` | Student-specific monitoring |
| `F5.04` | `G5.03` | Real-time incident notifications |
| `F5.05` | `G5.04` | Manual identity verification |
| `F5.06` | `G5.05` | Manual intervention |
| `F5.07` | `G5.06` | Warning issuance |
| `F5.08` | `G5.07` | Pause attempt |
| `F5.09` | `G5.08` | Terminate attempt |
| `F5.10` | `G5.09` | Request room scan |
| `F5.11` | `G5.10` | Student-invigilator communication |
| `F5.12` | `G5.11` | Invigilator assignment |
| `F5.13` | `G5.15` | Supervisor escalation |
| `F5.14` | `G5.12` | Invigilator notes |
| `F5.15` | `G5.13` | Incident evidence attachment |
| `F5.16` | `G5.14` | Post-exam review |
| `F5.17` | `L2.01` | Invigilator activity logs |
| `F6.01` | `G6.01` | Code similarity detection |
| `F6.02` | `G6.01` | Cross-student submission comparison |
| `F6.03` | `G6.08` | Cross-exam comparison |
| `F6.04` | `G6.02` | AST-based comparison |
| `F6.05` | `G6.03` | Variable renaming resistance |
| `F6.06` | `G6.04` | Code structure comparison |
| `F6.07` | `G6.01` | Similarity percentage |
| `F6.08` | `G6.06` | Unusual identical mistakes detection |
| `F6.09` | `G6.05` | Submission timing correlation |
| `F6.10` | `G6.01` | Similarity report |
| `F6.11` | `G6.01` | Faculty review |
| `F6.12` | `G6.02` | Integration with JPlag or equivalent |
| `F7.01` | `G7.02` | Duplicate file detection |
| `F7.02` | `G7.01` | Text similarity checking |
| `F7.03` | `G7.03` | Source attribution |
| `F7.04` | `G7.04` | Citation checking |
| `F7.05` | `G7.06` | Cross-student comparison |
| `F7.06` | `G7.06` | Historical submission comparison |
| `F7.07` | `G7.07` | Version history |
| `F7.08` | `G7.05` | AI-writing indicators with appropriate uncertainty |
| `F7.09` | `G7.01` | Faculty review |
| `F7.10` | `G7.01` | Plagiarism report |
| `F8.01` | `G8.01` | Unique incident ID |
| `F8.02` | `G8.02` | Candidate identification |
| `F8.03` | `G8.02` | Examination identification |
| `F8.04` | `G8.03` | Timestamp |
| `F8.05` | `G8.03` | Duration |
| `F8.06` | `G8.04` | Incident category |
| `F8.07` | `G8.05` | Severity |
| `F8.08` | `G8.06` | Risk score |
| `F8.09` | `G8.06` | Confidence level |
| `F8.10` | `G8.07` | Evidence reference |
| `F8.11` | `G8.08` | Event source |
| `F8.12` | `G8.09` | Review status |
| `F8.13` | `G8.09` | Reviewer assignment |
| `F8.14` | `G8.10` | Reviewer notes |
| `F8.15` | `G8.11` | Final decision |
| `F8.16` | `G8.12` | Appeal history |
| `F8.17` | `G8.12` | Incident export |
| `F8.18` | `G8.13` | Incident audit history |
| `F9.01` | `F3.01` | False-positive handling |
| `F9.02` | `G8.13` | Human review before disciplinary decisions |
| `F9.03` | `L2.11` | Accessibility exceptions |
| `F9.04` | `F3.04` | Candidate consent |
| `F9.05` | `F3.02` | Recording disclosure |
| `F9.06` | `L2.08` | Evidence access controls |
| `F9.07` | `L2.06` | Configurable evidence retention |
| `F9.08` | `L2.10` | Data deletion policies |
| `F9.09` | `F3.03` | Privacy audit |
| `F9.10` | `G8.12` | Incident appeal process |
| `G1.01` | `H1.01` | MCQ automatic grading |
| `G1.02` | `H1.04` | Multiple-answer grading |
| `G1.03` | `H1.02` | Negative marking |
| `G1.04` | `H1.03` | Partial marking |
| `G1.05` | `H1.05` | Numerical tolerance |
| `G1.06` | `H1.06` | Case-insensitive matching |
| `G1.07` | `H1.07` | Keyword-based evaluation |
| `G1.08` | `B1.08` | Fill-in-the-blank grading |
| `G1.09` | `H1.11` | SQL query evaluation |
| `G1.10` | `H1.12` | File validation |
| `G1.11` | `H1.08` | Programming evaluation |
| `G1.12` | `H1.09` | Hidden test-case evaluation |
| `G1.13` | `H1.10` | Time-limit evaluation |
| `G1.14` | `H1.10` | Memory-limit evaluation |
| `G1.15` | `G9.01` | Code compilation error handling |
| `G1.16` | `H1.14` | Automatic regrading |
| `G1.17` | `H1.14` | Score recalculation |
| `G1.18` | `H1.15` | Graceful grading failure recovery |
| `G2.01` | `H2.01` | Faculty evaluation dashboard |
| `G2.02` | `H2.02` | Question-wise evaluation |
| `G2.03` | `H2.03` | Blind evaluation |
| `G2.04` | `H2.03` | Anonymous answer review |
| `G2.05` | `H2.04` | Rubric-based evaluation |
| `G2.06` | `H2.05` | Partial marks |
| `G2.07` | `H2.06` | Written feedback |
| `G2.08` | `H2.07` | Bulk grading |
| `G2.09` | `H2.08` | Evaluator assignment |
| `G2.10` | `H2.08` | Multiple evaluators |
| `G2.11` | `H2.09` | Second evaluation |
| `G2.12` | `H2.10` | Moderation |
| `G2.13` | `H2.10` | Approval workflow |
| `G2.14` | `H2.11` | Re-evaluation requests |
| `G2.15` | `H2.12` | Marks adjustment with reason |
| `G2.16` | `H2.13` | Grade locking |
| `G2.17` | `H2.14` | Evaluation audit history |
| `G3.01` | `H2.15` | AI-assisted descriptive grading |
| `G3.02` | `H2.17` | AI-generated grading rubrics |
| `G3.03` | `H2.15` | AI-generated feedback |
| `G3.04` | `H2.15` | Human moderation of AI grading |
| `G3.05` | `H2.15` | Code quality assessment |
| `G3.06` | `G9.02` | Complexity analysis |
| `G3.07` | `G9.03` | Rubric-based project evaluation |
| `G3.08` | `A4.04` | Viva evaluation |
| `G3.09` | `G9.04` | Practical examination evaluation |
| `G3.10` | `G9.05` | Multiple evaluator reconciliation |
| `H1.01` | `H3.01` | Individual results |
| `H1.02` | `H3.01` | Subject-wise results |
| `H1.03` | `H3.01` | Class-wise results |
| `H1.04` | `H3.01` | Batch-wise results |
| `H1.05` | `H3.01` | Department-wise results |
| `H1.06` | `H3.01` | Semester results |
| `H1.07` | `H3.02` | Internal assessment totals |
| `H1.08` | `H3.02` | Final examination totals |
| `H1.09` | `H3.03` | Grade calculation |
| `H1.10` | `H3.05` | Passing/failing status |
| `H1.11` | `H3.06` | Rank calculation |
| `H1.12` | `H3.07` | Percentile calculation |
| `H1.13` | `H3.08` | Topper lists |
| `H1.14` | `H3.09` | Backlog identification |
| `H1.15` | `H3.10` | Absent candidate identification |
| `H1.16` | `H3.11` | Withheld results |
| `H1.17` | `H3.14` | Result history |
| `H1.18` | `H3.12` | Result publication scheduling |
| `H1.19` | `H3.12` | Result visibility controls |
| `H1.20` | `H3.15` | Downloadable marksheets |
| `H1.21` | `H3.16` | Excel export |
| `H1.22` | `H3.16` | CSV export |
| `H1.23` | `H3.16` | PDF export |
| `H2.01` | `H5.01` | Grade scale configuration |
| `H2.02` | `H5.02` | Grade point calculation |
| `H2.03` | `H3.04` | GPA calculation |
| `H2.04` | `H3.04` | SGPA calculation |
| `H2.05` | `H3.04` | CGPA calculation |
| `H2.06` | `H5.03` | Credit-based grading |
| `H2.07` | `J3.02` | Course outcome mapping |
| `H2.08` | `H5.04` | Semester aggregation |
| `H2.09` | `H3.14` | Historical grade records |
| `H2.10` | `H1.14` | Grade recalculation |
| `H2.11` | `L2.02` | Result correction audit |
| `H3.01` | `H4.02` | Provisional answer key |
| `H3.02` | `H4.01` | Recorded response access |
| `H3.03` | `H4.01` | Question-wise answer comparison |
| `H3.04` | `H4.03` | Student objection submission |
| `H3.05` | `H4.04` | Supporting evidence upload |
| `H3.06` | `H4.05` | Objection fee configuration |
| `H3.07` | `H4.06` | Objection tracking |
| `H3.08` | `H4.03` | Faculty objection review |
| `H3.09` | `H4.03` | Examination committee review |
| `H3.10` | `H4.07` | Final answer key |
| `H3.11` | `H4.08` | Revised scoring |
| `H3.12` | `H4.08` | Withdrawn question handling |
| `H3.13` | `I5.05` | Student notification |
| `H3.14` | `L2.02` | Objection audit history |
| `I1.01` | `I3.01` | Question creation |
| `I1.02` | `I3.01` | Question editing |
| `I1.03` | `I3.02` | Question bank access |
| `I1.04` | `C2.03` | Question approval |
| `I1.05` | `I3.04` | Exam creation |
| `I1.06` | `I3.03` | Exam preview |
| `I1.07` | `I3.04` | Test assignment |
| `I1.08` | `I3.05` | Student attempt monitoring |
| `I1.09` | `I3.06` | Live attendance |
| `I1.10` | `I3.07` | Descriptive answer evaluation |
| `I1.11` | `I3.08` | Incident review |
| `I1.12` | `I3.09` | Re-evaluation |
| `I1.13` | `I3.10` | Result publication |
| `I1.14` | `I3.11` | Report downloads |
| `I1.15` | `I3.12` | Weak-student identification |
| `I1.16` | `I3.13` | Remedial test creation |
| `I1.17` | `J2.01` | Class performance analytics |
| `I2.01` | `I4.01` | Examination calendar |
| `I2.02` | `I4.02` | Scheduled exams |
| `I2.03` | `I4.02` | Active exams |
| `I2.04` | `I4.02` | Completed exams |
| `I2.05` | `I4.04` | Live examination status |
| `I2.06` | `I4.03` | Candidate attendance |
| `I2.07` | `I4.03` | Absent candidates |
| `I2.08` | `I4.05` | Invigilator allocation |
| `I2.09` | `F1.05` | Examination centre management |
| `I2.10` | `I4.06` | Technical issue monitoring |
| `I2.11` | `I4.07` | Examination interruption handling |
| `I2.12` | `I4.08` | Suspicious incident monitoring |
| `I2.13` | `I4.09` | Submission monitoring |
| `I2.14` | `I4.10` | Pending evaluation tracking |
| `I2.15` | `I4.11` | Result publication |
| `I2.16` | `I4.12` | Examination audit reports |
| `I3.01` | `I6.01` | Institution overview |
| `I3.02` | `J3.01` | Department performance |
| `I3.03` | `J3.03` | Student participation |
| `I3.04` | `I6.02` | Faculty activity |
| `I3.05` | `I6.04` | Examination statistics |
| `I3.06` | `I4.02` | Active assessments |
| `I3.07` | `I6.03` | Pending evaluations |
| `I3.08` | `H3.01` | Results overview |
| `I3.09` | `J3.06` | Placement readiness |
| `I3.10` | `J1.10` | Academic risk indicators |
| `I3.11` | `J3.09` | Historical performance |
| `I3.12` | `I6.04` | Institution-wide reports |
| `J1.01` | `J1.01` | Total assessments attempted |
| `J1.02` | `J1.02` | Average score |
| `J1.03` | `J1.03` | Subject-wise performance |
| `J1.04` | `J1.03` | Topic-wise performance |
| `J1.05` | `J1.04` | Accuracy percentage |
| `J1.06` | `J1.05` | Completion time |
| `J1.07` | `J1.06` | Improvement over time |
| `J1.08` | `J1.07` | Coding success rate |
| `J1.09` | `J1.08` | Strength identification |
| `J1.10` | `J1.08` | Weakness identification |
| `J1.11` | `J1.10` | Academic risk indicators |
| `J1.12` | `J1.09` | Attendance-performance correlation |
| `J1.13` | `J1.11` | Placement readiness score |
| `J2.01` | `J2.01` | Class average |
| `J2.02` | `J2.02` | Highest marks |
| `J2.03` | `J2.02` | Lowest marks |
| `J2.04` | `J2.03` | Student participation |
| `J2.05` | `J2.04` | Question difficulty |
| `J2.06` | `J2.04` | Question accuracy |
| `J2.07` | `J2.05` | Weak student identification |
| `J2.08` | `J2.06` | Evaluation turnaround time |
| `J2.09` | `J2.07` | Assessment completion rate |
| `J3.01` | `J3.01` | Department comparisons |
| `J3.02` | `J3.01` | Branch comparisons |
| `J3.03` | `J3.01` | Semester comparisons |
| `J3.04` | `J3.02` | Course outcome attainment |
| `J3.05` | `J3.03` | Examination participation |
| `J3.06` | `J3.04` | Pass percentage |
| `J3.07` | `J3.05` | Grade distribution |
| `J3.08` | `J3.06` | Placement readiness |
| `J3.09` | `J3.07` | Backlog statistics |
| `J3.10` | `J3.08` | Student progression |
| `J3.11` | `J3.09` | Academic performance trends |
| `J4.01` | `J4.01` | Difficulty index |
| `J4.02` | `J4.02` | Discrimination index |
| `J4.03` | `J4.03` | Facility index |
| `J4.04` | `J4.04` | Distractor analysis |
| `J4.05` | `J4.05` | Average response time |
| `J4.06` | `J4.06` | Omission rate |
| `J4.07` | `J4.07` | Question reliability |
| `J4.08` | `J4.07` | Exam reliability |
| `J4.09` | `C2.04` | Question performance history |
| `J4.10` | `J4.01` | Poor-quality question identification |
| `K1.01` | `K2.01` | Quantitative aptitude |
| `K1.02` | `K2.02` | Logical reasoning |
| `K1.03` | `K2.03` | Verbal ability |
| `K1.04` | `K2.11` | English communication |
| `K1.05` | `K2.04` | Data interpretation |
| `K1.06` | `K2.05` | Programming fundamentals |
| `K1.07` | `K2.06` | Technical MCQs |
| `K1.08` | `K2.07` | DSA assessments |
| `K1.09` | `K2.08` | SQL assessments |
| `K1.10` | `K2.09` | Computer science fundamentals |
| `K1.11` | `K2.10` | Essay writing |
| `K1.12` | `K2.11` | Communication assessments |
| `K1.13` | `K2.12` | Technical interviews |
| `K2.01` | `K1.01` | TCS NQT-style mock tests |
| `K2.02` | `K1.02` | Infosys-style mock tests |
| `K2.03` | `K1.03` | Wipro-style mock tests |
| `K2.04` | `K1.04` | Cognizant-style mock tests |
| `K2.05` | `K1.05` | Accenture-style mock tests |
| `K2.06` | `K1.06` | Product-company mock assessments |
| `K2.07` | `K1.07` | Service-company mock assessments |
| `K2.08` | `K1.08` | Custom employer assessments |
| `K3.01` | `K3.01` | Create placement drive |
| `K3.02` | `K3.01` | Employer information |
| `K3.03` | `K3.02` | Eligibility criteria |
| `K3.04` | `K3.03` | Batch selection |
| `K3.05` | `K3.01` | Student registration |
| `K3.06` | `K3.04` | Pre-screening assessments |
| `K3.07` | `K3.05` | Coding rounds |
| `K3.08` | `K3.05` | Technical rounds |
| `K3.09` | `K3.06` | Shortlisting |
| `K3.10` | `K3.08` | Interview scheduling |
| `K3.11` | `K3.07` | Round-wise scores |
| `K3.12` | `K3.08` | Interview outcomes |
| `K3.13` | `K3.09` | Placement history |
| `K3.14` | `K3.11` | Employer reports |
| `K3.15` | `K3.10` | Shortlisted candidate exports |
| `K4.01` | `K4.01` | Aptitude score |
| `K4.02` | `K4.02` | Coding proficiency |
| `K4.03` | `K4.03` | DSA proficiency |
| `K4.04` | `K4.04` | Technical knowledge |
| `K4.05` | `K4.05` | Communication score |
| `K4.06` | `K4.06` | Subject proficiency |
| `K4.07` | `K4.07` | Company-specific readiness |
| `K4.08` | `K4.08` | Historical improvement |
| `K4.09` | `K4.09` | Student readiness reports |
| `L1.01` | `I5.08` | In-app notifications |
| `L1.02` | `I5.07` | Email notifications |
| `L1.03` | `I5.10` | SMS notifications |
| `L1.04` | `I5.09` | WhatsApp notifications |
| `L1.05` | `I5.01` | Examination announcements |
| `L1.06` | `I5.02` | Exam reminders |
| `L1.07` | `I5.02` | Faculty reminders |
| `L1.08` | `I5.03` | Schedule change notifications |
| `L1.09` | `I5.04` | Admit card notifications |
| `L1.10` | `L3.01` | Examination start notifications |
| `L1.11` | `L3.02` | Submission confirmation |
| `L1.12` | `I5.05` | Result publication notification |
| `L1.13` | `I5.06` | Re-evaluation deadline reminders |
| `L1.14` | `I5.01` | Placement drive announcements |
| `L1.15` | `L3.03` | Notification preferences |
| `L1.16` | `L3.04` | Notification history |
| `L1.17` | `L3.05` | Bulk notifications |
| `L1.18` | `L3.06` | Scheduled notifications |
| `M1.01` | `L1.01` | LMS integration |
| `M1.02` | `L1.02` | ERP integration |
| `M1.03` | `L1.03` | Student information system integration |
| `M1.04` | `L1.04` | Single sign-on |
| `M1.05` | `L1.05` | REST API |
| `M1.06` | `L1.06` | Webhooks |
| `M1.07` | `L1.07` | LTI integration |
| `M1.08` | `L1.08` | CSV import/export |
| `M1.09` | `M1.01` | Excel import/export |
| `M1.10` | `M1.02` | PDF reports |
| `M1.11` | `M1.03` | Judge0 integration |
| `M1.12` | `M1.04` | Monaco Editor integration |
| `M1.13` | `G4.01` | Safe Exam Browser integration |
| `M1.14` | `G6.01` | JPlag integration |
| `M1.15` | `M1.05` | Email provider integration |
| `M1.16` | `M1.06` | SMS provider integration |
| `M1.17` | `M1.07` | WhatsApp provider integration |
| `M1.18` | `M1.08` | Object storage integration |
| `M1.19` | `M1.09` | External identity verification |
| `M1.20` | `M1.10` | AI model integration |
| `M1.21` | `M1.11` | API documentation |
| `M1.22` | `M1.12` | API versioning |
| `M1.23` | `M1.13` | API authentication |
| `M1.24` | `M1.14` | API rate limiting |
| `M1.25` | `M1.15` | Webhook retry handling |
| `M1.26` | `M1.16` | Integration health monitoring |
| `N1.01` | `N1.01` | Authentication security |
| `N1.02` | `N1.02` | Authorization security |
| `N1.03` | `N1.03` | Tenant isolation |
| `N1.04` | `N1.04` | API input validation |
| `N1.05` | `N1.05` | SQL injection protection |
| `N1.06` | `N1.06` | XSS protection |
| `N1.07` | `N1.07` | CSRF protection where applicable |
| `N1.08` | `N1.08` | Secure file uploads |
| `N1.09` | `N1.09` | Rate limiting |
| `N1.10` | `N1.10` | Session security |
| `N1.11` | `N1.14` | Token expiration |
| `N1.12` | `N1.15` | Secure password handling |
| `N1.13` | `N1.11` | Sensitive information protection |
| `N1.14` | `N1.12` | Secret management |
| `N1.15` | `N1.13` | Audit logs |
| `N2.01` | `N2.01` | Server-authoritative timer |
| `N2.02` | `N2.02` | Server-authoritative scoring |
| `N2.03` | `N2.03` | Server-authoritative submission |
| `N2.04` | `N2.04` | Attempt state machine |
| `N2.05` | `L2.01` | Immutable event history |
| `N2.06` | `N2.05` | Submission idempotency |
| `N2.07` | `N2.06` | Duplicate attempt prevention |
| `N2.08` | `N2.07` | Hidden answer protection |
| `N2.09` | `N2.07` | Hidden test-case protection |
| `N2.10` | `L2.02` | Unauthorized result modification prevention |
| `N2.11` | `L2.02` | Marks-change audit |
| `N2.12` | `N2.08` | Exam configuration versioning |
| `N3.01` | `F2.07` | Network failure recovery |
| `N3.02` | `N3.01` | Browser crash recovery |
| `N3.03` | `N3.02` | Autosave reliability |
| `N3.04` | `N3.03` | Database transaction integrity |
| `N3.05` | `N3.04` | Background job retry |
| `N3.06` | `N3.05` | Failed grading recovery |
| `N3.07` | `N3.06` | Redis failure handling |
| `N3.08` | `N3.07` | Queue monitoring |
| `N3.09` | `N3.08` | Video processing recovery |
| `N3.10` | `N3.09` | Concurrent candidate handling |
| `N3.11` | `N3.10` | High-load examination testing |
| `N3.12` | `N3.11` | Database backup |
| `N3.13` | `N3.12` | Disaster recovery |
| `N3.14` | `N3.13` | System health monitoring |
| `N3.15` | `N3.14` | Error logging |
| `N4.01` | `L2.07` | Candidate consent |
| `N4.02` | `F3.02` | Webcam recording disclosure |
| `N4.03` | `F3.02` | Screen recording disclosure |
| `N4.04` | `N4.06` | Data retention policies |
| `N4.05` | `L2.10` | Data deletion |
| `N4.06` | `L2.08` | Role-based evidence access |
| `N4.07` | `N4.01` | Sensitive data encryption |
| `N4.08` | `N4.02` | Audit access history |
| `N4.09` | `N4.03` | Accessibility support |
| `N4.10` | `N4.04` | Privacy incident handling |
| `N4.11` | `L2.09` | Institutional data export |
| `N4.12` | `N4.05` | Applicable Indian data protection requirements review |
