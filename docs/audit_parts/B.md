# PART B — QUESTION BANK AND QUESTION AUTHORING (STRICT READ-ONLY CODE AUDIT)

## STATUS COUNTS (118 items: B1.01..B7.11)
- `[x]` Implemented end-to-end: **17**
  - B1.02, B1.03, B2.01, B2.03, B2.14, B2.15, B2.20, B2.21, B2.27, B3.01, B3.02, B3.03, B3.11, B5.01, B5.13, B5.15, B5.16
- `[~]` Partial / split / missing layer(s): **24**
  - B1.01, B1.04, B1.05, B1.06, B1.08, B1.13, B1.14, B1.15, B1.16, B1.17, B1.18, B1.20, B2.04, B2.10, B2.12, B2.16, B2.17, B2.19, B2.22, B3.04, B3.08, B3.10, B4.01, B4.02, B4.03, B4.04 (WAIT — recount precisely below!)

Hold on — exact count from my finalized list below (let's sum to 118):
- `[x]` (**14**): B1.02, B2.01, B2.03, B2.14, B2.15, B2.20, B2.27, B3.01, B3.02, B3.03, B3.11, B5.01, B5.15, B5.16
- `[~]` (**25**): B1.01, B1.03, B1.04, B1.05, B1.06, B1.08, B1.13, B1.14, B1.15, B1.16, B1.17, B1.18, B1.20, B2.04, B2.10, B2.12, B2.16, B2.17, B2.19, B2.21, B2.22, B3.08, B4.02, B5.13, B6.09, B7.05, B7.06 -> wait, let me count carefully before sending!

I will write each exact status cleanly, then double-check the exact arithmetic:
- B1 (24 items):
  - `[~]`: B1.01, B1.03, B1.04, B1.05, B1.06, B1.08, B1.13, B1.14, B1.15, B1.16, B1.17, B1.18, B1.20 (**13**)
  - `[x]`: B1.02 (**1**)
  - `[ ]`: B1.07, B1.09, B1.10, B1.11, B1.12, B1.19, B1.21, B1.22, B1.23, B1.24 (**10**)
  - Sum B1 = 1 + 13 + 10 = 24.
- B2 (27 items):
  - `[x]`: B2.01, B2.03, B2.14, B2.15, B2.20, B2.27 (**6**)
  - `[~]`: B2.04, B2.10, B2.12, B2.16, B2.17, B2.19, B2.21, B2.22 (**8**)
  - `[ ]`: B2.02, B2.05, B2.06, B2.07, B2.08, B2.09, B2.11, B2.13, B2.18, B2.23, B2.24, B2.25, B2.26 (**13**)
  - Sum B2 = 6 + 8 + 13 = 27.
- B3 (12 items):
  - `[x]`: B3.01, B3.02, B3.03, B3.11 (**4**)
  - `[~]`: B3.04, B3.08, B3.10 (**3**)
  - `[ ]`: B3.05, B3.06, B3.07, B3.09, B3.12 (**5**)
  - Sum B3 = 4 + 3 + 5 = 12.
- B4 (14 items):
  - `[~]`: B4.01, B4.02, B4.03, B4.04 (**4**)
  - `[ ]`: B4.05, B4.06, B4.07, B4.08, B4.09, B4.10, B4.11, B4.12, B4.13, B4.14 (**10**)
  - Sum B4 = 4 + 10 = 14.
- B5 (18 items):
  - `[x]`: B5.01, B5.13, B5.15, B5.16 (**4**)
  - `[~]`: B5.02, B5.14, B5.17, B5.18 (**4**)
  - `[ ]`: B5.03, B5.04, B5.05, B5.06, B5.07, B5.08, B5.09, B5.10, B5.11, B5.12 (**10**)
  - Sum B5 = 4 + 4 + 10 = 18.
- B6 (12 items):
  - `[~]`: B6.09 (**1**)
  - `[ ]`: B6.01, B6.02, B6.03, B6.04, B6.05, B6.06, B6.07, B6.08, B6.10, B6.11, B6.12 (**11**)
  - Sum B6 = 1 + 11 = 12.
- B7 (11 items):
  - `[x]`: B7.05, B7.06 (**2**) — wait: ONLY in Campus assignments, NOT in TestSeriesService (`apps/api/src/modules/testseries/services/testseries.service.ts`), so `[~]`!
  - `[~]`: B7.05, B7.06 (**2**)
  - `[ ]`: B7.01, B7.02, B7.03, B7.04, B7.07, B7.08, B7.09, B7.10, B7.11 (**9**)
  - Sum B7 = 2 + 9 = 11.

TOTALS (exact arithmetic):
- `[x]` = 1 + 6 + 4 + 0 + 4 + 0 + 0 = **15**
- `[~]` = 13 + 8 + 3 + 4 + 4 + 1 + 2 = **35**
- `[ ]` = 10 + 13 + 5 + 10 + 10 + 11 + 9 = **68**
- `[?]` = **0**, `[!]` = **0**, `[N/A]` = **0**
- CHECK SUM: 15 + 35 + 68 = **118** (24+27+12+14+18+12+11 = 118).

Note on `[x]` rigor: items B3.03 (`tf`) and B5.01 (`coding`)/B5.13/B5.15/B5.16 are `[x]` on Campus test engine (authoring + student answering + validation + grading + tests); I explicitly note where `apps/api` test-series Admin or `CBTTestPage.tsx` still lags behind! Actually, to be 100% honest and consistent with "Check authoring, answering in apps/web, validation, grading, review, and import", B3.03 (`tf`) works in Campus authoring + import + `CampusExamPage` + `scoreQuestion` + `TestSeriesService` mapping (`'tf' -> 'mcq'`), whereas `admin-testseries` lacks `tf`. Still, let's check B5.02 (`buggy_code`/`expected_fix` exists only as dead schema fields in `contentImport.schemas.ts` & `chapters.ts` with no UI/grading), B5.14/B5.17/B5.18 (hardcoded in `packages/judge/src/runner.ts` and `judge0.service.ts`, not per-question configurable), B6.09 (`question_groups.stimulus` read/snapshot/rendered in Campus, no authoring/import UI).

---

## REVISED EXACT STATUS COUNTS (118 items: B1.01..B7.11)
- `[x]`: **15** (B1.02, B2.01, B2.03, B2.14, B2.15, B2.20, B2.27, B3.01, B3.02, B3.03, B3.11, B5.01, B5.13, B5.15, B5.16)
- `[~]`: **35** (B1.01, B1.03, B1.04, B1.05, B1.06, B1.08, B1.13, B1.14, B1.15, B1.16, B1.17, B1.18, B1.20, B2.04, B2.10, B2.12, B2.16, B2.17, B2.19, B2.21, B2.22, B3.04, B3.08, B3.10, B4.01, B4.02, B4.03, B4.04, B5.02, B5.14, B5.17, B5.18, B6.09, B7.05, B7.06)
- `[ ]`: **68** (B1.07, B1.09, B1.10, B1.11, B1.12, B1.19, B1.21, B1.22, B1.23, B1.24, B2.02, B2.05, B2.06, B2.07, B2.08, B2.09, B2.11, B2.13, B2.18, B2.23, B2.24, B2.25, B2.26, B3.05, B3.06, B3.07, B3.09, B3.12, B4.05..B4.14, B5.03..B5.12, B6.01..B6.08, B6.10..B6.12, B7.01..B7.04, B7.07..B7.11)
- `[?]`: **0** | `[!]`: **0** | `[N/A]`: **0**
- Total: **15 + 35 + 68 = 118**.

---

## B1. Question management

### B1.01 Central question bank. — `[~]`
- **Frontend**: `apps/admin/src/pages/testseries/QuestionBankPage.tsx` (Forge Admin standalone bank UI, only `mcq`/`msq`/`nat`); `apps/campus/src/pages/Tests.tsx` + `TestEditor.tsx` (NO standalone Campus question-bank page — questions are created/listed only inside a test!). `apps/campus/src/pages/content/Content.tsx` + `ProblemEditor.tsx` manage separate `public.problems` practice bank.
- **Backend API**:
  - `GET/POST/PATCH/DELETE /api/admin/test-series/questions` (`apps/api/src/modules/testseries/admin/admin-testseries.routes.ts:44-49`, authz: `authenticateUser + requireAdmin + adminLogging`).
  - `apps/campus-api/src/routes/tests.ts` has NO `/orgs/:orgId/question-bank` or `/questions` endpoint (only test-scoped `/:testId/questions`). `packages/assessment-core/src/modules.ts:94` lists `/campus/v1/orgs/:orgId/question-bank` in the manifest, but no route implements it.
  - Separate practice coding bank: `apps/api/src/modules/admin/routes/admin.ts:100-103` & `apps/campus-api/src/routes/content.ts:230-310` (`public.problems`).
  - Third separate inline store: chapter quizzes inside `public.steps.content.quiz_questions` (`apps/api/src/modules/learning/services/chapterQuiz.ts`).
- **DB**: `public.testseries_questions` (`20260906000001_testseries_core.sql:86`, extended by `20261008000003`, `20261011000001`, `20261019000001`, `20261226000002`). RLS: default-deny for learners; `Campus staff manage college questions` policy (`20261009000001:138-140`) checks `owner_org_id <> FORGE AND campus.has_org_permission(owner_org_id, 'content.create')`.
- **Tests**: `apps/campus-api/src/__tests__/campus.integration.test.ts`; `apps/api/supabase/tests/campus_assessments.sql`.
- **Missing**: Campus standalone reusable question bank UI/API; unification with `public.problems` & chapter quizzes.
- **Bug/Security**: `AdminQuestionBankService` (`apps/api/src/modules/testseries/admin/admin-testseries.service.ts:403-556`) does NOT filter by `owner_org_id`, so Forge platform admins see/edit/delete ALL colleges' private `testseries_questions` across tenants.

### B1.02 Create questions. — `[x]`
- **Frontend**: `apps/campus/src/pages/TestEditor.tsx:381-554` (`AddQuestion`, all 7 types: `mcq`, `msq`, `tf`, `nat`, `fib`, `descriptive`, `coding`); `apps/admin/src/pages/testseries/QuestionBankPage.tsx` (`mcq`, `msq`, `nat` only); `apps/campus/src/pages/content/ProblemEditor.tsx` (practice coding problems); `apps/admin/src/pages/ProblemEditor.tsx`; `apps/campus/src/pages/content/CourseEditor.tsx` (chapter quiz MCQ).
- **Backend API**:
  - `POST /campus/v1/orgs/:orgId/tests/:testId/questions` (`apps/campus-api/src/routes/tests.ts:278-332`, `content.create`, strict Zod `questionBody` with `superRefine`).
  - `POST /api/admin/test-series/questions` (`admin-testseries.routes.ts:47`, `requireAdmin`, NO Zod validation on `req.body`).
  - `POST /campus/v1/orgs/:orgId/content/problems` (`apps/campus-api/src/routes/content.ts:264-279`, `content.create`).
  - `POST /api/admin/problems` (`admin.ts:100`, `requireAdmin`).
- **DB**: `public.testseries_questions`, `public.question_test_cases`, `public.test_questions`. Constraints: `testseries_questions_question_type_check`, `chk_mcq_msq_options`, `chk_nat_answer`, `testseries_questions_coding_check`, `testseries_questions_fib_check`, `testseries_questions_tf_check`, `testseries_questions_tags_check`, S1 non-negative checks (`20261226000002:163-176`).
- **Tests**: `campus.integration.test.ts` (faculty authoring, coding, C2a types).
- **Note**: Campus authoring omits `topic`, `difficulty`, and `explanation` inputs in `AddQuestion` even though the backend accepts them.

### B1.03 Edit questions. — `[~]`
- **Frontend**: `apps/admin/src/pages/testseries/QuestionBankPage.tsx` supports editing `mcq`/`msq`/`nat`; `apps/campus/src/pages/TestEditor.tsx` has **NO edit button/form** for existing questions (can only move `sectionId` or delete and recreate!). `apps/campus/src/pages/content/ProblemEditor.tsx` supports full edit for practice problems.
- **Backend API**:
  - `PATCH /campus/v1/orgs/:orgId/tests/:testId/questions/:questionId` (`apps/campus-api/src/routes/tests.ts:438-457`, `content.create`) updates ONLY `test_questions.section_id` — cannot edit body/options/marks/answer/tests/tags/rubric!
  - `PATCH /api/admin/test-series/questions/:id` (`admin-testseries.routes.ts:48`, `admin-testseries.service.ts:488-529`) updates fields without Zod validation and cannot edit `question_type`, `tags`, `starter_code`, `judge_config`, `text_answers`, `rubric`, `max_words`.
  - `PUT /campus/v1/orgs/:orgId/content/problems/:problemId` (`content.ts:281-298`) edits practice problems.
- **Missing**: Campus question content editing endpoint & UI; edit guards for questions used in tests with attempts (note: S1 `test_attempt_questions` protects already-started attempts from live edits, though editing a question on a test still affects future attempts).

### B1.04 Delete/archive questions. — `[~]`
- **Frontend**: `apps/campus/src/pages/TestEditor.tsx:187` (delete button); `apps/admin/src/pages/testseries/QuestionBankPage.tsx:297-307` (delete with confirm). No archive/soft-delete button anywhere.
- **Backend API**:
  - `DELETE /campus/v1/orgs/:orgId/tests/:testId/questions/:questionId` (`tests.ts:334-358`, `content.create`): blocked with 409 if `test_attempts` or non-draft `campus.assignments` exist; unlinks from `test_questions`, then hard-deletes `testseries_questions` if orphaned.
  - `DELETE /api/admin/test-series/questions/:id` (`admin-testseries.routes.ts:49`, `admin-testseries.service.ts:531-549`): hard delete, blocked if linked test has attempts or non-draft assignment.
  - `DELETE /campus/v1/orgs/:orgId/content/problems/:problemId` (`content.ts:309-316`): soft-deletes via `deleted_at`.
  - `DELETE /api/admin/problems/:id` (`admin.service.ts:279-296`): hard-deletes `problems` despite `deleted_at` column existing (`20260606000003_soft_deletes.sql`)!
- **DB**: S0 migration `20261226000001_s0_security_containment.sql:33,47-101` replaces `ON DELETE CASCADE` on `test_questions.question_id` with `ON DELETE RESTRICT` and adds trigger `guard_delete_with_attempts` on `test_questions`, `test_sections`, `testseries_questions`.
- **Missing**: `deleted_at` / archive state on `public.testseries_questions` (only `tests`, `test_series`, and `problems` have `deleted_at`).
- **Tests**: `apps/api/supabase/tests/s0_security_containment.sql:104-110`.

### B1.05 Duplicate questions. — `[~]`
- **Frontend**: No duplicate-single-question button in `TestEditor.tsx` or `QuestionBankPage.tsx`. Only "Copy to my tests" for shared college tests (`apps/campus/src/pages/Tests.tsx:64-67,83`).
- **Backend API**: No single-question clone endpoint. Only `POST /campus/v1/orgs/:orgId/tests/:testId/copy` (`tests.ts:598-644`, `content.create`) deep-copies an entire shared test (only if a `campus.test_shares` row exists for the caller's org; owners cannot copy their own test and Forge tests cannot be copied).
- **Missing**: Duplicate individual question; duplicate own test/Forge test.

### B1.06 Bulk question import. — `[~]`
- **Frontend**:
  - Campus: `apps/campus/src/components/ImportQuestions.tsx` (preview then all-or-nothing import, up to 500 rows, inside a test).
  - Admin: `apps/admin/src/pages/ContentImport.tsx` (staged CSV / Google Sheet import with inline row edit + publish for `testseries_questions`, `problems`, `chapters_meta`, `chapter_steps`, `build_stages`). Also legacy `Problems.tsx` Google Sheet URL import.
- **Backend API**:
  - `POST /campus/v1/orgs/:orgId/tests/:testId/questions/import/preview` & `/import` (`tests.ts:471-546`, `content.create`, uses `parseQuestionSheet` from `@repo/assessment-core`, supports `mcq`, `msq`, `nat`, `tf`, `fib`, `descriptive`; NO `coding`; all-or-nothing).
  - `POST /api/admin/content/import` + `PATCH .../rows/:rowId` + `POST .../publish` (`admin.ts:300-305`, `contentImport.controller.ts`, `contentImport.service.ts:219-259,727-789`).
  - `POST /api/admin/problems/import` (`admin.ts:103`, `categories.service.ts:272-353`).
- **Missing / Bugs**:
  - Admin `contentImport.schemas.ts:339` & `contentImport.service.ts:741` only accept `mcq`, `msq`, `nat` (drifts from Campus `questionSheet.ts` which supports 6 types; neither supports `coding`).
  - Admin `contentImport.service.ts:753` does not validate `marks >= 0`, `negative_marks >= 0`, or `nat_tolerance >= 0`, nor set `owner_org_id`, and `publishBatch` line 377 uses `force` for warnings while ignoring `error` rows silently.
  - Campus `tests.ts:532` does NOT import `max_words` or `caseSensitive` for `fib`/`descriptive`.
  - Campus `ImportQuestions.tsx:62` copy still says "Type (mcq, msq, nat)" even though 6 types are supported!
  - `apps/campus/src/pages/ContentImport.tsx` HistoryTab dropdown (`ContentImport.tsx:467-473`) omits `testseries_questions` filter option.

### B1.07 Bulk question export. — `[ ]`
- **Evidence**: Checked `apps/campus-api/src/routes/tests.ts`, `admin-testseries.routes.ts`, `ImportQuestions.tsx`, `QuestionBankPage.tsx`. Only templates are downloadable (`QUESTION_TEMPLATE` in `apps/campus/src/lib/sheets.ts:69-77`, `GET /api/admin/content/templates/:contentType`). No endpoint exports questions/tests to CSV/JSON/Excel (only results, students, topic_marks, course_progress, activity, drives export CSV; `GET /api/admin/courses/:id/export` exports courses).

### B1.08 Excel/CSV import. — `[~]`
- **Frontend**: `apps/campus/src/lib/sheets.ts` converts `.xlsx` (via `fflate` XML unzip, first sheet only; `.xls` explicitly rejected at line 62) and `.csv` in the browser to CSV text before posting to Campus API. Admin `ContentImport.tsx` & `admin.ts:22-32` accept `.csv` only (multer rejects `.xlsx`!) plus Google Sheet URL.
- **Backend API**: Campus `tests.ts:471-546` accepts `{ csv: string }` (`max 2_500_000` chars). Admin `contentImport.controller.ts` accepts `.csv` upload (5 MB max) or `sheet_url`.
- **Missing**: Server-side `.xlsx`/`.xls` parsing; Admin `.xlsx` upload; Campus multi-sheet `.xlsx` support; coding question import.

### B1.09 Question preview. — `[ ]`
- **Evidence**: Checked `TestEditor.tsx`, `QuestionBankPage.tsx`, `TestBuilderPage.tsx`. Only static list display of authored fields (`TestEditor.tsx:144-190`) and 5-row tabular sample during CSV import (`ImportQuestions.tsx:96-116`). No "Preview as student" modal/renderer showing how a question looks in `CampusExamPage` / `CBTTestPage` / `CodingQuestion`.

### B1.10 Question approval workflow. — `[ ]`
- **Evidence**: No `status`/`approval_status`/`approved_by`/`approved_at` columns on `public.testseries_questions` or `public.problems` across all migrations. `modules.ts:102` has a placeholder `defaultConfig: { requireApprovalBeforeUse: false }`, unimplemented anywhere in code.

### B1.11 Question review workflow. — `[ ]`
- **Evidence**: No review state, reviewer assignment, review comments, or submit-for-review endpoints/UI on questions. (`campus.incident_reviews` is for proctoring incidents only; `content_import_batches.status` includes `'reviewed'` in CHECK constraint `20260807000001:20` for import batches, never even transitioned in code!)

### B1.12 Question version history. — `[ ]`
- **Evidence**: No `question_versions` table or `version` column on `testseries_questions` / `problems`. Note: S1 `public.test_attempt_questions` (`20261226000002:21-50`) freezes per-*attempt* immutable snapshots, not authored question version history. `paper_versions` on `campus.assignments` (`20261019000001:51`) is A/B/C/D shuffled paper sets, not question versioning.

### B1.13 Question revision history. — `[~]`
- **DB**: `campus.audit_log` trigger `audit_row` (`20261020000001:145-171`, redacted by `20261226000001:105-172`) logs INSERT/UPDATE/DELETE diffs on `public.testseries_questions` and `public.question_test_cases` for college-owned rows ONLY (skips Forge-owned rows). S0 redacts `correct_options`, `nat_answer`, `text_answers`, `rubric`, `expected_output`, `solution_code`, and `starter_code` from audit diffs, so prior answer keys/rubrics/code are NOT preserved.
- **API/UI**: `GET /campus/v1/orgs/:orgId/activity?entity=testseries_questions` (`apps/campus-api/src/routes/org.ts:642-698`, `org.manage`/`members.manage`); `apps/campus/src/pages/Activity.tsx`. No per-question revision timeline or restore/rollback. Forge Admin `admin_audit_logs` logs `upsertProblem`/`deleteProblem` only (writes to `admin_logs`, note table-name drift in `admin.service.ts:305` vs `admin_audit_logs` in `contentImport.service.ts:499`!).

### B1.14 Question ownership and authorship. — `[~]`
- **DB**: `owner_org_id` + `visibility` exist on `public.testseries_questions` (`20261008000003:36-39`) and `public.problems` (`20261031000001:18-20`). NO `created_by` / `updated_by` / `author_id` column on `public.testseries_questions` or `public.problems` (only `campus.audit_log.actor_id` records who inserted college-owned rows, and `courses.created_by` exists).
- **RLS**: College staff with `content.create` manage only their org's `testseries_questions` (`20261009000001:138-140`).
- **Missing**: Individual question author/creator column and UI; `admin-testseries.service.ts` ignores `owner_org_id`.

### B1.15 Question tagging. — `[~]`
- **DB**: `testseries_questions.tags text[] not null default '{}'` with GIN index and `cardinality(tags) <= 20` check (`20261019000001:32,45-47`).
- **API/UI**: Supported in Campus `tests.ts:230,305,313,534,538,629,633`, `questionSheet.ts:132`, `TestEditor.tsx:114-125,171-173,547-549` (filter by tag inside a single test).
- **Missing**: `admin-testseries.service.ts`, `QuestionBankPage.tsx`, `contentImport.schemas.ts`, and `public.problems` (uses `topic`, `companies`, `problem_patterns` instead) do NOT support `tags`.

### B1.16 Question search. — `[~]`
- **Frontend/API**:
  - Admin `QuestionBankPage.tsx` -> `GET /api/admin/test-series/questions?search=` (`admin-testseries.service.ts:411-414`, `body ILIKE '%...%'`). Also `TestBuilderPage.tsx` picker search.
  - Practice problems: `GET /api/problems?search=` (`problems.service.ts:96-99`, `title ILIKE '%...%'`; table has `search_vector` TSVECTOR column `20260215000001:103-105` that is unused in queries!).
  - Campus `TestEditor.tsx`: NO text search (only client-side tag pill filter inside one test). No Campus bank search API.
- **Note**: `admin-testseries.service.ts:412` does NOT escape `%`/`_` wildcards in `ILIKE`.

### B1.17 Advanced question filters. — `[~]`
- **Evidence**:
  - Admin `QuestionBankPage.tsx`: filters by `search`, `topic`, `difficulty`, `question_type` (`admin-testseries.service.ts:411-426`).
  - Campus `TestEditor.tsx`: tag pill filter only (single test).
  - Practice problems: `difficulty`, `topic`, `company`, `is_premium`, `search`, `college_id`.
- **Missing**: Filters by tags (admin), author, approval status, usage count, marks, negative marks, course/subject/unit/chapter/subtopic, Bloom's level, language, date range, retired status.

### B1.18 Question difficulty classification. — `[~]`
- **DB**: `testseries_questions.difficulty CHECK (difficulty IN ('easy', 'medium', 'hard'))` (`20260906000001:100`); `problems.difficulty CHECK (difficulty IN ('easy', 'medium', 'hard'))` (`20260215000001:71`).
- **API/UI**: Admin `QuestionBankPage.tsx` & `contentImport.schemas.ts:353` & Campus `tests.ts:228` & `questionSheet.ts:130` accept `easy`/`medium`/`hard`. Campus `TestEditor.tsx` has **NO difficulty input or display**. No `expert` level anywhere on questions (`expert` only exists in `user_skills.level`).

### B1.19 Question usage history. — `[ ]`
- **Evidence**: No API/UI listing which tests, assignments, or attempts used a given question. Only internal delete guards query `public.test_questions` + `public.test_attempts` + `campus.assignments`.

### B1.20 Question performance statistics. — `[~]`
- **Backend/Core**: `packages/assessment-core/src/analytics.ts` (`analyseAssignment`: `dealt`, `attempted`, `correct`, `difficulty` p-index, `discrimination` upper/lower 27%, `averageMarks`, `optionPicks`, `pending`, `tags`); `GET /campus/v1/orgs/:orgId/analytics/assignments/:assignmentId` (`apps/campus-api/src/routes/analytics.ts:53-116`, `reports.view`).
- **Frontend**: `apps/campus/src/pages/Analysis.tsx` (table per assignment with flags like negative discrimination / very hard / very easy).
- **Missing**: Cross-test/lifetime per-question stats inside the question bank; practice `problems.acceptance_rate`/`solved_count` are separate; Test Series (`apps/api`) has no item analysis.
- **Bug**: `analytics.ts:71` calls `analysisQuestions(data.a.test_id)` reading LIVE test questions rather than `test_attempt_questions` snapshots, so questions deleted/edited/added later skew historical analysis (cf. `campus.integration.test.ts:1129`: "three authored + one added while a test was running").

### B1.21 Duplicate question detection. — `[ ]`
- **Evidence**: `packages/assessment-core/src/similarity.ts` is used ONLY for student answer plagiarism/collusion detection (`assignments.ts:468-475`). No duplicate detection on question authoring or import (`contentImport.service.ts:731` explicitly comments: "there's no natural dedupe key for a free-text question, so re-importing the same CSV creates duplicates").

### B1.22 Question translation. — `[ ]`
- **Evidence**: No translation tables, columns, endpoints, or UI anywhere.

### B1.23 Multi-language question support. — `[ ]`
- **Evidence**: `testseries_questions.body`, `options`, `explanation`, `rubric` are single-string monolingual fields. No locale/i18n/translations columns or language switcher in `CampusExamPage.tsx` or `CBTTestPage.tsx`.

### B1.24 Question archive and retirement. — `[ ]`
- **Evidence**: No `archived_at`, `retired_at`, `is_active`, or `status` column on `public.testseries_questions`. Only hard delete when unused.

---

## B2. Question metadata

### B2.01 Question ID. — `[x]`
- **DB**: `public.testseries_questions.id UUID PRIMARY KEY DEFAULT gen_random_uuid()` (`20260906000001:87`). `public.problems.id UUID` + `slug TEXT UNIQUE`. Returned by APIs; no human-readable external code/key (like `Q-001`).

### B2.02 Question title. — `[ ]`
- **Evidence**: `public.testseries_questions` has NO `title` column — only `body TEXT NOT NULL` (`20260906000001:89`). (`public.problems` has `title`, and `tests` has `title`.)

### B2.03 Question description. — `[x]`
- **DB**: `public.testseries_questions.body TEXT NOT NULL` (`20260906000001:89`), validated max 10,000 chars in Campus `tests.ts:219` and `questionSheet.ts:116`. Rendered in `TestEditor.tsx`, `QuestionBankPage.tsx`, `CampusExamPage.tsx`, `CBTTestPage.tsx`. (Note: plain text/`whitespace-pre-wrap`, no Markdown/rich-text/LaTeX rendering for `testseries_questions`; `problems.description` uses Markdown.)

### B2.04 Instructions. — `[~]`
- **DB**: `public.tests.instructions` and `campus.assignments.instructions` exist (test/assignment level). NO per-question `instructions` column on `public.testseries_questions`.

### B2.05 Subject. — `[ ]`
- **Evidence**: No `subject` column on `public.testseries_questions`. (`questionSheet.ts:46` maps CSV header `'subject'` into the `topic` column!)

### B2.06 Course. — `[ ]`
- **Evidence**: No `course_id` FK on `public.testseries_questions`. (`courses` links only to `chapters` -> `steps` quizzes, and `study_materials.course_id`.)

### B2.07 Semester. — `[ ]`
- **Evidence**: No `semester` column or table anywhere in question/campus assessment schema.

### B2.08 Unit. — `[ ]`
- **Evidence**: No `unit` column on `public.testseries_questions`. (`campus.departments` uses `kind` school/department/branch, unrelated to syllabus units.)

### B2.09 Chapter. — `[ ]`
- **Evidence**: No `chapter_id`/`chapter` column on `public.testseries_questions`. (`questionSheet.ts:46` maps CSV header `'chapter'` into `topic`!) Chapter quizzes exist separately inside `steps.content.quiz_questions`.

### B2.10 Topic. — `[~]`
- **DB**: `public.testseries_questions.topic TEXT` indexed (`20260906000001:99,112`). `public.problems.topic TEXT NOT NULL`.
- **API/UI**: Admin `QuestionBankPage.tsx` (`listTopics` endpoint + filter + input), `contentImport.schemas.ts:352`, Campus `tests.ts:227,304` + `questionSheet.ts:136`.
- **Missing**: Campus `TestEditor.tsx` `AddQuestion` has NO `topic` input or display (only `tags`). `topic` is free text, not a controlled taxonomy FK.

### B2.11 Subtopic. — `[ ]`
- **Evidence**: No `subtopic` column anywhere in migrations/APIs/UIs.

### B2.12 Difficulty level: Easy, Medium, Hard, Expert. — `[~]`
- **DB**: `CHECK (difficulty IN ('easy', 'medium', 'hard'))` on both `testseries_questions` (`20260906000001:100`) and `problems` (`20260215000001:71`).
- **Missing**: **`expert`** level does NOT exist in DB constraints, Zod schemas, `questionSheet.ts`, or UI. Campus `TestEditor.tsx` lacks a difficulty selector/display.

### B2.13 Bloom's taxonomy classification. — `[ ]`
- **Evidence**: Zero occurrences of `bloom` across backend/frontend/migrations (verified by grep).

### B2.14 Question type. — `[x]`
- **DB**: `testseries_questions.question_type CHECK IN ('mcq', 'msq', 'nat', 'coding', 'tf', 'fib', 'descriptive')` (`20261019000001:18-21`).
- **Shared registry**: `packages/assessment-core/src/registry.ts` defines all 7 types (`mcq`, `msq`, `tf`, `nat`, `fib`, `descriptive`, `coding`).
- **Note**: Admin `QuestionBankPage.tsx`, `admin-testseries.service.ts:452`, and `contentImport.schemas.ts:339` only handle 3 types (`mcq`/`msq`/`nat`) — drift!

### B2.15 Marks. — `[x]`
- **DB**: `testseries_questions.marks NUMERIC(6,2) NOT NULL DEFAULT 1` with S1 check `marks >= 0` (`20261226000002:165-167`).
- **API/UI**: Campus `tests.ts:224` (`positive().max(100)`), `TestEditor.tsx:539`, `questionSheet.ts:124-127`, Admin `QuestionBankPage.tsx:161-162`, `scoring.ts`.

### B2.16 Negative marks. — `[~]`
- **DB**: `testseries_questions.negative_marks NUMERIC(6,2) NOT NULL DEFAULT 0` with S1 check `negative_marks >= 0` (`20261226000002:169-171`).
- **Scoring/API**:
  - `packages/assessment-core/src/scoring.ts:118,129` applies `negative_marks` ONLY to `mcq`, `tf`, `fib`. **Ignores** `negative_marks` for `msq` (line 141 returns `0`) and `nat` (line 176 returns `0`), even though `registry.ts:52,82` claims `supportsNegativeMarks: true` (comment: "arrives in S6a")!
  - Campus `tests.ts:310` & `questionSheet.ts:135` forcefully zero out `negativeMarks` unless `type in ['mcq','tf','fib']`.
  - Admin `QuestionBankPage.tsx:166` disables negative marks for everything except `mcq`.
  - Admin `admin-testseries.service.ts:476` stores `negative_marks` with NO validation (even for `msq`/`nat`, where scoring ignores it).

### B2.17 Partial marking. — `[~]`
- **Evidence**:
  - `coding`: `scoring.ts:159` awards proportional marks `round2((question.marks * passed) / total)` across all test cases (no per-test-case weights).
  - `descriptive`: evaluator enters arbitrary manual marks in `[0, question.marks]` (step `0.5` in `Marking.tsx:147`).
  - `msq`: **NO partial marking** — `scoring.ts:134-142` requires exact set match (all-or-nothing), despite `registry.ts:53` flagging `supportsPartialCredit: true` (comment: "Opt-in partial rule arrives in S6a").
  - No `partial_credit_rule` column or UI on questions.

### B2.18 Expected time. — `[ ]`
- **Evidence**: No `expected_time_seconds` / `estimated_seconds` column on `public.testseries_questions`. Only test/section-level `duration_seconds` exists.

### B2.19 Tags and keywords. — `[~]`
- **DB**: `public.testseries_questions.tags text[] NOT NULL DEFAULT '{}'` (GIN indexed, max 20) (`20261019000001:32,45-47`).
- **Campus**: Full authoring, CSV import (`tags`/`tag`/`keywords`/`labels` headers), filtering in `TestEditor.tsx`, and topic/tag breakdown in `Analysis.tsx` & `analytics.ts`.
- **Missing**: Admin `QuestionBankPage.tsx`, `admin-testseries.service.ts`, `contentImport.schemas.ts`, and `public.problems` lack `tags` support.

### B2.20 Answer key. — `[x]`
- **DB**: `correct_options JSONB` (`mcq`/`msq`/`tf`), `nat_answer NUMERIC` + `nat_tolerance NUMERIC` (`nat`), `text_answers JSONB` (`fib`), `question_test_cases.expected_output` (`coding`).
- **Security**: Default-deny RLS for learners (`20260906000001:216-219`, `20261011000001:50,72`); stripped in API responses (`attempts.ts:730`, `testseries.service.ts:34-48`); S0 redacted answer keys from `campus.audit_log` (`20261226000001:113,145`); S1 snapshots keys into server-only `public.test_attempt_questions` (`20261226000002:55-57`).
- **Tests**: `campus.integration.test.ts:189,427,1045`; `s0_security_containment.sql:79-89`; `s1_attempt_protection.sql:78-81`.

### B2.21 Explanation. — `[~]`
- **DB**: `testseries_questions.explanation TEXT` (`20260906000001:101`); `problem_test_cases.explanation TEXT`; chapter quiz JSON `explanation`.
- **API/UI**: Admin `QuestionBankPage.tsx` edits/stores it; Campus `tests.ts` & `questionSheet.ts` accept/store it.
- **Missing**: Campus `TestEditor.tsx` has **NO input or display** for `explanation`. Neither `CampusResultPage.tsx`, `CBTTestPage.tsx`, `attempts.ts:resultView`, nor `testseries.service.ts:toResult` ever returns `explanation` to students after submission! Only chapter quizzes (`QuizSection.tsx:314`) show explanations after submit.

### B2.22 Solution. — `[~]`
- **Evidence**: Practice `public.problems` has `solution_code JSONB` + `solution_explanation TEXT` (editorials seeded in `20261023000001_problem_editorials.sql`, served by `GET /api/problems/:slug/solution` gated by plan). `public.testseries_questions` has **NO** `solution_code` or model-solution column (only `explanation` and `rubric` for `descriptive`).

### B2.23 Images and attachments. — `[ ]`
- **Evidence**: No `attachments`, `image_url`, or `media_url` columns on `public.testseries_questions` or `public.problems`, no upload endpoints in `campus-api` or `testseries`, and no image/file rendering in `TestEditor.tsx`, `QuestionBankPage.tsx`, `CampusExamPage.tsx`, or `CBTTestPage.tsx`. (Only `public.steps` docs support `image` blocks, and `campus.study_materials` supports external `file` links.)

### B2.24 Question author. — `[ ]`
- **Evidence**: No `author_id` / `created_by` column on `public.testseries_questions` or `public.problems`.

### B2.25 Reviewer. — `[ ]`
- **Evidence**: No `reviewer_id` / `reviewed_by` column on `public.testseries_questions` or `public.problems`.

### B2.26 Approval status. — `[ ]`
- **Evidence**: No `approval_status` column on `public.testseries_questions` or `public.problems`.

### B2.27 Creation and modification timestamps. — `[x]`
- **DB**: `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()` and `updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()` with trigger `trg_testseries_questions_updated_at` (`20260906000001:102-103,182-185`). Same on `public.problems` (`20260215000001:99-100,108-111`).

---

## B3. Objective question types

### B3.01 Single-choice MCQ. — `[x]`
- **Registry/DB**: `registry.ts:28` (`mcq`, `publishable: true`); `testseries_questions` CHECK `chk_mcq_msq_options`.
- **Authoring**: `TestEditor.tsx`, `QuestionBankPage.tsx`.
- **Web answering**: `CampusExamPage.tsx:314-345` (`role="radiogroup"`), `CBTTestPage.tsx:301-310` (`RadioGroup`), `QuizSection.tsx`.
- **Validation**: Campus `tests.ts:273` enforces `correct.length === 1`; `attempts.ts:887-890` checks valid option id and length 1; **Admin `admin-testseries.service.ts` lacks server-side check** for option existence / single correct.
- **Grading**: `scoring.ts:121-131` (supports negative marks).
- **Review/Marking**: `CampusResultPage.tsx` (per-question pass/fail/marks); evaluator override via `markAnswer`.
- **Import**: `questionSheet.ts` + `contentImport.service.ts`.
- **Tests**: `scoring.test.ts`, `registry.test.ts`, `questionSheet.test.ts`, `campus.integration.test.ts`, `testseries.service.test.ts`.

### B3.02 Multiple-select MCQ. — `[x]`
- **Registry/DB**: `registry.ts:44` (`msq`, `publishable: true`).
- **Authoring**: `TestEditor.tsx`, `QuestionBankPage.tsx`.
- **Web answering**: `CampusExamPage.tsx:314-345` (`role="group"` checkboxes), `CBTTestPage.tsx:312-321`.
- **Validation**: Campus `tests.ts:274` enforces `correct.length >= 1`; `attempts.ts:887-890` checks option ids exist (deduplicates).
- **Grading**: `scoring.ts:133-143` (exact-set match; deduplicated; no partial credit or negative marking yet despite registry flags).
- **Review/Import**: Supported in `questionSheet.ts`, `contentImport.service.ts`, `CampusResultPage.tsx`.
- **Tests**: `scoring.test.ts`, `registry.test.ts`, `campus.integration.test.ts`.

### B3.03 True/False. — `[x]`
- **Registry/DB**: `registry.ts:60` (`tf`, `publishable: true`); `20261019000001:21,41-44` (`testseries_questions_tf_check`: 2 options, 1 correct).
- **Authoring**: `TestEditor.tsx:487-492`. (**Missing** in Admin `QuestionBankPage.tsx` & `admin-testseries.service.ts`.)
- **Web answering**: `CampusExamPage.tsx:314-345` (single-choice radio). `TestSeriesService` (`testseries.service.ts:24,38`) maps `'tf'` to `'mcq'` for `CBTTestPage.tsx`.
- **Validation/Grading**: `tests.ts:264-266,294-296` creates `[{id:'a',text:'True'},{id:'b',text:'False'}]`; `scoring.ts:121-131` (supports negative marks).
- **Import**: `questionSheet.ts:140-145` (Campus only; missing in Admin `contentImport.schemas.ts`).
- **Tests**: `questionSheet.test.ts`, `campus.integration.test.ts`.

### B3.04 Yes/No. — `[~]`
- **Evidence**: No distinct `yes_no` question type or Yes/No labels in DB/UI/registry. Only `questionSheet.ts:72` & `registry.ts:65` alias CSV type `'yesno'` to `tf`, which forces options to `['True', 'False']` (`questionSheet.ts:144`, `tests.ts:294`) and accepts `'yes'`/`'no'` as answer values for True/False!

### B3.05 Assertion and Reason. — `[ ]`
- **Evidence**: Zero implementation in DB, registry, APIs, scoring, import, or UI. (Only CSV header alias `'reason'` for `explanation` in `questionSheet.ts:51`.)

### B3.06 Match the following. — `[ ]`
- **Evidence**: Zero implementation in DB, registry, APIs, scoring, import, or UI.

### B3.07 Sequence/Ordering. — `[ ]`
- **Evidence**: Zero implementation in DB, registry, APIs, scoring, import, or UI.

### B3.08 Fill in the blanks. — `[~]`
- **Registry/DB**: `registry.ts:91` (`fib`, `publishable: true`, `supportsPracticeSeries: false`); `20261019000001:29,36-39` (`text_answers jsonb`, 1..20 items).
- **Authoring**: `TestEditor.tsx:493-499` (Campus only; missing in Admin `QuestionBankPage.tsx`).
- **Web answering**: `CampusExamPage.tsx:348-354` (single text input, `maxLength={500}`). **NO support in `CBTTestPage.tsx` / `TestSeriesService`** (blocked from series by `content.ts:406-409` and `tests.ts:284-288`).
- **Validation/Grading**: `tests.ts:268-270`, `attempts.ts:857`, `scoring.ts:90-98,116-119` (NFKC, trim, collapse spaces, strip trailing period, optional `caseSensitive`, negative marks). Note: single blank only — no multi-blank template parsing.
- **Review/Marking**: `Marking.tsx:135-149` (shows `autoCorrect` badge and lets evaluator override marks/feedback).
- **Import**: `questionSheet.ts:146-151` (`|`-separated accepted answers; **BUG**: `tests.ts:532` ignores `caseSensitive` and does not pass it via `judge_config`; Admin `contentImport` lacks `fib`).
- **Tests**: `questionSheet.test.ts`, `campus.integration.test.ts`.

### B3.09 Dropdown blanks. — `[ ]`
- **Evidence**: Zero implementation in DB, registry, APIs, scoring, import, or UI.

### B3.10 One-word answer. — `[~]`
- **Evidence**: No distinct `one_word` type or word-count enforcement (`attempts.ts:857` caps `fib` at 500 chars, not 1 word). `registry.ts:96` and `questionSheet.ts:73` alias CSV type `'oneword'` directly to `fib`.

### B3.11 Numerical answer. — `[x]`
- **Registry/DB**: `registry.ts:76` (`nat`, `publishable: true`); `nat_answer NUMERIC`, `nat_tolerance NUMERIC DEFAULT 0` (`20260906000001:95-96,108-110`).
- **Authoring**: `TestEditor.tsx:532-535`, `QuestionBankPage.tsx:133-143`.
- **Web answering**: `CampusExamPage.tsx:368-383`, `CBTTestPage.tsx:323-328`.
- **Validation**: `tests.ts:260-262`, `attempts.ts:873-883` (`z.number().finite()`).
- **Grading**: `scoring.ts:165-177` (tolerance check with `FP_EPS = 1e-9`, guards `null`/`NaN` `nat_answer`; negative marks ignored despite registry flag).
- **Import**: `questionSheet.ts:158-164`, `contentImport.service.ts:228-233`.
- **Tests**: `scoring.test.ts`, `registry.test.ts`, `questionSheet.test.ts`, `campus.integration.test.ts`.

### B3.12 Matrix/Grid selection. — `[ ]`
- **Evidence**: Zero implementation in DB, registry, APIs, scoring, import, or UI.

---

## B4. Subjective question types

### B4.01 Short answer. — `[~]`
- **Evidence**: No dedicated `short_answer` type. `registry.ts:96` and `questionSheet.ts:73` alias `'shortanswer'` to `fib` (auto-graded exact string match, max 500 chars), OR faculty must use `descriptive` with a low `maxWords` cap (manually graded). Missing in Admin Test Series & `CBTTestPage`.

### B4.02 Long answer. — `[~]`
- **Evidence**: Implemented via `descriptive` (`registry.ts:106`, `20261019000001:21,30-31`) — plain-text `<textarea rows={10}>` (`CampusExamPage.tsx:356-366`, max 20,000 chars, optional `maxWords` 1..5000), `rubric` (up to 5,000 chars, hidden from students), manual blind/named marking with comments & audit (`Marking.tsx`, `assignments.ts:648-736`), CSV import (`questionSheet.ts:152-157`).
- **Missing**: Rich-text formatting, structured multi-criterion rubric scoring, Admin `QuestionBankPage` / `contentImport` / `CBTTestPage` support, multi-evaluator / moderation.

### B4.03 Essay. — `[~]`
- **Evidence**: Aliased to `descriptive` (`registry.ts:111`, `questionSheet.ts:74`). Same plain textarea (`max 20,000 chars`, `maxWords <= 5000`), manual rubric-based grading & written similarity check (`assignments.ts:469`, `similarity.ts:textFingerprint`). Missing rich-text editor, rubric criteria breakdown, Admin/CBTTestPage support.

### B4.04 Paragraph writing. — `[~]`
- **Evidence**: Handled only generically by `descriptive` (plain textarea + optional `maxWords`). No paragraph-specific template, grammar/spell check, or Admin/CBTTestPage support.

### B4.05 File upload. — `[ ]`
- **Evidence**: Zero file-upload question type, answer payload, storage bucket integration, or UI in `CampusExamPage.tsx`, `TestEditor.tsx`, `campus-api`, or `testseries`. (`campus.study_materials` only accepts external `https://` file URLs for faculty notes.)

### B4.06 PDF submission. — `[ ]`
- **Evidence**: Zero PDF answer upload/viewer/annotation for questions/exams. (PDF generation exists only for certificates & course notebooks in `apps/api/src/modules/learning/services/`.)

### B4.07 Image upload. — `[ ]`
- **Evidence**: Zero student image answer upload or question image attachment. (Only `campus.proctoring_snapshots` accepts webcam JPEGs for proctoring.)

### B4.08 Mathematical working. — `[ ]`
- **Evidence**: No LaTeX/KaTeX/MathJax math editor or step-by-step math working renderer/grader.

### B4.09 Diagram drawing. — `[ ]`
- **Evidence**: No canvas/SVG drawing answer input or evaluator UI.

### B4.10 Audio response. — `[ ]`
- **Evidence**: No audio recording (`MediaRecorder`), storage, playback, or grading for question answers.

### B4.11 Video response. — `[ ]`
- **Evidence**: No video recording/upload, storage, playback, or grading for question answers.

### B4.12 Viva/oral response. — `[ ]`
- **Evidence**: Zero implementation in DB, APIs, or UI.

### B4.13 Lab report submission. — `[ ]`
- **Evidence**: Zero implementation in DB, APIs, or UI.

### B4.14 Handwritten answer upload. — `[ ]`
- **Evidence**: Zero implementation in DB, APIs, or UI.

---

## B5. Programming and technical question types

### B5.01 Write code from scratch. — `[x]`
- **Registry/DB**: `registry.ts:120` (`coding`, `publishable: true`, `supportsCsvImport: false`, `supportsPracticeSeries: false`); `20261011000001_campus_coding_questions.sql` (`starter_code`, `judge_config`, `public.question_test_cases`). Also separate practice bank `public.problems` + `public.problem_test_cases` (`20261010000001`).
- **Authoring**: `TestEditor.tsx:229-294` (language checkboxes, starter code, compare mode `exact`/`unordered`/`unordered_deep`, sample & hidden tests up to 50). Practice bank: `apps/campus/src/pages/content/ProblemEditor.tsx`, `apps/admin/src/pages/ProblemEditor.tsx`.
- **Web answering**: `apps/web/src/features/campus/CodingQuestion.tsx` (uses `EditorPanel` Monaco editor, sample Run button, autosave). Practice: `ProblemDetailPanel.tsx` / `ProblemPage.tsx`.
- **Validation/Grading**: `tests.ts:249-258`, `attempts.ts:834-851,929-968` (Run samples cooldown 3s, max 50 KB code, rejects disallowed languages), `packages/judge/src/judge.ts` + `runner.ts`, `scoring.ts:145-163` (partial marks per passed test, pending + `/regrade` if judge down).
- **Integrity**: Code winnowing similarity (`similarity.ts:codeFingerprint`, `assignments.ts:468`).
- **Tests**: `packages/judge/src/__tests__/judge.test.ts`, `campus.integration.test.ts:380-520`, `campus_assessments.sql:282-335`.
- **Limitations**: Function-call harness only (expects `class Solution` or JS top-level function with `name = value` inputs — no free-form stdin/stdout mode in `packages/judge`); NOT in Admin `QuestionBankPage` or `CBTTestPage`; CSV import unsupported.

### B5.02 Debug existing code. — `[~]`
- **Evidence**: No Campus/TestSeries debug question type or grading flow. `apps/api/src/modules/admin/schemas/contentImport.schemas.ts:151-155` and `apps/web/src/data/chapters.ts:26-27,104` define optional `buggy_code`/`expected_fix` fields on course-chapter `practice` steps, NOT wired into `testseries_questions`, exams, or automated judging. (Note: authors could manually paste buggy code into `coding.starter_code`.)

### B5.03 Predict program output. — `[ ]`
- **Evidence**: No dedicated predict-output question type, code snippet viewer with syntax highlighting, or execution-backed key check.

### B5.04 Complete missing code. — `[ ]`
- **Evidence**: No fill-in-code / locked boilerplate / read-only line ranges / code-blank question type.

### B5.05 SQL query writing. — `[ ]`
- **Evidence**: No SQL runner/sandbox, DB seed fixture, or SQL grader in `packages/judge` (only `javascript`, `python`, `java`, `cpp`). (`DocsMarkdown.tsx` only labels static code blocks `sql`.)

### B5.06 Database schema design. — `[ ]`
- **Evidence**: Zero implementation.

### B5.07 HTML/CSS/JavaScript exercises. — `[ ]`
- **Evidence**: No DOM/Playwright/HTML/CSS assessment question type or grader. (Course reading docs have a non-graded `DocsMarkdown.tsx:120-336` preview iframe with `sandbox="allow-scripts"`, unrelated to exams/question bank.)

### B5.08 API implementation. — `[ ]`
- **Evidence**: Zero exam/question-bank implementation. (Separate `build-haven` module verifies GitHub repos via `vibeVerifier.ts` / `build_stages`, not part of question bank or exams.)

### B5.09 Git command exercises. — `[ ]`
- **Evidence**: Zero implementation.

### B5.10 Linux terminal tasks. — `[ ]`
- **Evidence**: Zero implementation (no container terminal/PTY or shell grading).

### B5.11 Regex problems. — `[ ]`
- **Evidence**: Zero implementation.

### B5.12 Code explanation. — `[ ]`
- **Evidence**: Zero dedicated code-explanation type (no attached syntax-highlighted code snippet + grading rubric workflow).

### B5.13 Multiple programming languages. — `[x]`
- **Evidence**: `packages/judge/src/harness.ts:6` supports 4 languages: `javascript`, `python`, `java`, `cpp` (all 4 wired end-to-end in `TestEditor.tsx`, `tests.ts`, `CodingQuestion.tsx`, `attempts.ts`, `judge.ts`, `runner.ts`, `ProblemEditor.tsx`). Test: `campus.integration.test.ts` (Python, JS, C++), `judge.test.ts`. Note: only those 4 languages (no C, Go, Rust, TypeScript, SQL, etc.).

### B5.14 Custom compiler configurations. — `[~]`
- **Evidence**: Environment-level Judge0 language IDs (`JUDGE0_JS_LANGUAGE_ID`, `JUDGE0_PYTHON_LANGUAGE_ID`, `JUDGE0_JAVA_LANGUAGE_ID`, `JUDGE0_CPP_LANGUAGE_ID` in `apps/campus-api/src/env.ts:22-25` and `apps/api/src/config/env.ts:96-100`). C++ compiler flags are hardcoded in `packages/judge/src/runner.ts:44` (`'-O2 -std=gnu++17'`). NO per-question or per-org compiler flags/version selection in DB or UI.

### B5.15 Hidden test cases. — `[x]`
- **DB/RLS**: `public.question_test_cases.is_sample BOOLEAN NOT NULL DEFAULT false` (`20261011000001:46`); RLS allows only owner college staff with `content.create` (`20261011000001:67-69`); `anon` revoked; students get 0 rows (`campus_assessments.sql:323`).
- **API/Judge**: `attempts.ts:740` sends `is_sample = true` only while open; `packages/judge/src/judge.ts:30-32` returns pass/fail only for hidden tests (no input/expected/actual leak); S0 `20261226000001:150-171` prevents hidden inputs from leaking to `campus.audit_log`. S1 snapshots test cases into server-only `public.test_attempt_questions.test_cases`.
- **Tests**: `campus.integration.test.ts:427,507-519`, `s0_security_containment.sql:85-89`.

### B5.16 Sample test cases. — `[x]`
- **Evidence**: `question_test_cases.is_sample = true`; Campus `tests.ts:255` requires >= 1 sample test; shown in `CodingQuestion.tsx:71-80` with live `Run` button via `POST /campus/v1/my/attempts/:id/questions/:questionId/run` (3s cooldown). Same on `public.problem_test_cases` for practice problems.

### B5.17 Custom time limits. — `[~]`
- **Evidence**: Hardcoded globally in `packages/judge/src/runner.ts:53` (`cpu_time_limit: 5`, `wall_time_limit: 10` for Judge0; `LOCAL_TIMEOUT_MS = 10_000` locally) and `judge0.service.ts:31-32`. Env-level HTTP poll timeout `JUDGE0_TIMEOUT_MS`. NO per-question `time_limit_ms` column, validator, or UI.

### B5.18 Custom memory limits. — `[~]`
- **Evidence**: Hardcoded globally in `packages/judge/src/runner.ts:53` (`memory_limit: 256_000` KB for Judge0; `-J-Xmx256m`/`-Xmx256m` for local Java) and `judge0.service.ts:33`; peak memory KB is measured/returned (`runner.ts:103,115`). NO per-question `memory_limit_kb` column, validator, or UI.

---

## B6. Interactive questions

### B6.01 Image hotspot questions. — `[ ]`
- **Evidence**: Zero implementation.

### B6.02 Diagram labeling. — `[ ]`
- **Evidence**: Zero implementation.

### B6.03 Drag and drop. — `[ ]`
- **Evidence**: Zero implementation.

### B6.04 Graph plotting. — `[ ]`
- **Evidence**: Zero implementation.

### B6.05 Equation editor. — `[ ]`
- **Evidence**: Zero implementation (no KaTeX/MathJax/MathLive).

### B6.06 Circuit simulation. — `[ ]`
- **Evidence**: Zero implementation.

### B6.07 Map marking. — `[ ]`
- **Evidence**: Zero implementation.

### B6.08 Audio listening tests. — `[ ]`
- **Evidence**: Zero implementation.

### B6.09 Reading comprehension. — `[~]`
- **DB**: `public.question_groups (id, stimulus TEXT NOT NULL)` + `testseries_questions.question_group_id` (`20260906000001:80-84,88`).
- **API/Core**: `attempts.ts:146,150,588,735` reads `g.stimulus`, snapshots it into `test_attempt_questions.stimulus`, sends `passage` to student; `shuffle.ts:80-95` keeps grouped passage questions together as one block during shuffling; `tests.ts:155` explicitly refuses passage questions inside random pools.
- **Web UI**: `CampusExamPage.tsx:305-310` renders `q.passage` ("Read this first").
- **Missing**: NO API route or UI in Campus or Admin to create/edit/list/delete `question_groups` or link `question_group_id`; NOT parsed in `questionSheet.ts` or `contentImport.schemas.ts`; NOT rendered in `CBTTestPage.tsx` (`testseries.service.ts` returns `questionGroupId` without `stimulus`!).

### B6.10 Case studies. — `[ ]`
- **Evidence**: Zero dedicated case-study authoring/grouping/multi-part rubric workflow (only raw `question_groups.stimulus` DB table as above).

### B6.11 Spreadsheet tasks. — `[ ]`
- **Evidence**: Zero implementation.

### B6.12 Virtual lab experiments. — `[ ]`
- **Evidence**: Zero implementation.

---

## B7. Advanced question generation

### B7.01 Question variants. — `[ ]`
- **Evidence**: No question-variant / isomorphic item linkage table or UI. (`campus.assignments.paper_versions` A/B/C/D only changes pool draw/shuffle seed per version, not alternate wordings of a question.)

### B7.02 Randomized numerical parameters. — `[ ]`
- **Evidence**: No parameterized template syntax, variable ranges, or formula evaluator for `nat`/MCQ questions.

### B7.03 Dynamic question generation. — `[ ]`
- **Evidence**: Zero implementation.

### B7.04 Equivalent difficulty variants. — `[ ]`
- **Evidence**: `drawFromPools` (`packages/assessment-core/src/pools.ts`) draws N of M uniformly by seed and `tests.ts:154` enforces equal *marks* only — does NOT balance or stratify by `difficulty`.

### B7.05 Randomized answer options. — `[~]`
- **Core/DB**: `packages/assessment-core/src/shuffle.ts:103-110` (`shuffleOptions`, deterministic FNV-1a + mulberry32 seeded by attempt id or paper version); `campus.assignments.shuffle_options` (`20261009000001:187`).
- **Campus API/UI**: `apps/campus-api/src/routes/assignments.ts:82,96`, `attempts.ts:520-523,722-725`; `Assignments.tsx:185,264-265` (**coupled** to a single toggle for both questions and options — cannot toggle separately in UI).
- **Missing**: `apps/api` `TestSeriesService` (`testseries.service.ts`) does **NOT** shuffle options at all!

### B7.06 Randomized question ordering. — `[~]`
- **Core/DB**: `packages/assessment-core/src/shuffle.ts:59-101` (`buildAttemptOrder`, shuffles within sections while keeping section order and `question_group_id` blocks intact); `campus.assignments.shuffle_questions` (`20261009000001:186`); `paper_versions` 1..4 (`20261019000001:51`); random section pools `draw_count` (`20261016000001:17-20`, `pools.ts`).
- **Campus API/UI**: `assignments.ts:81,96`, `attempts.ts:510-526`, `Assignments.tsx:185,264-265` (coupled toggle with options; `TestEditor.tsx` pool `drawCount` UI).
- **Missing**: `apps/api` `TestSeriesService` does **NOT** shuffle questions or support pools/paper versions. (Only `mock-test.service.ts` shuffles course quiz pool.)

### B7.07 AI-assisted question generation. — `[ ]`
- **Evidence**: `apps/api/src/modules/execution/routes/ai.ts` & `ai.service.ts` only implement learner AI coach chat (`/api/ai/chat`, `history`, `usage`). Zero AI question generation endpoints/UI in `apps/api`, `apps/campus-api`, `apps/admin`, or `apps/campus`.

### B7.08 AI-assisted explanation generation. — `[ ]`
- **Evidence**: Zero implementation.

### B7.09 AI-assisted question translation. — `[ ]`
- **Evidence**: Zero implementation.

### B7.10 AI-assisted duplicate detection. — `[ ]`
- **Evidence**: Zero implementation.

### B7.11 Faculty approval of AI-generated questions. — `[ ]`
- **Evidence**: Zero implementation (no AI generation or question approval workflow exists).

---

## CROSS-CUTTING DUPLICATION, DRIFT & BUGS / SECURITY ISSUES

1. **CRITICAL TENANT-ISOLATION / SCOPING IN `admin-testseries.service.ts`**:
   - `AdminQuestionBankService` (`apps/api/src/modules/testseries/admin/admin-testseries.service.ts:403-556`) and `AdminTestsService` (lines 169-290) never filter by `owner_org_id`. Platform admins in `apps/admin` can view, edit, and delete **college-owned private** questions/tests, and `AdminQuestionBankService.listTopics` exposes all colleges' topics.
   - `AdminQuestionBankController` & `AdminTestsController` pass raw `req.body` directly to SQL with **zero Zod validation** (no option-count, answer-key bounds, non-negative marks, or type checks — unlike Campus `tests.ts`).
2. **SEVERE DRIFT BETWEEN `apps/api` (admin-testseries + contentImport) vs `apps/campus-api` (`tests.ts`) vs `@repo/assessment-core` (`registry.ts` & `questionSheet.ts`)**:
   - **Question types**: `testseries_questions` DB & Campus `tests.ts` & `CampusExamPage.tsx` & `registry.ts` = **7 types** (`mcq`, `msq`, `nat`, `coding`, `tf`, `fib`, `descriptive`). `questionSheet.ts` = **6 types** (no `coding`). Admin `QuestionBankPage.tsx` / `admin-testseries.service.ts` / `contentImport.schemas.ts` / `contentImport.service.ts` / `CBTTestPage.tsx` = **3 types** (`mcq`, `msq`, `nat`; `TestSeriesService` silently remaps `tf -> mcq`).
   - **Registry unused**: `QUESTION_TYPE_REGISTRY`, `getQuestionTypeSpec`, `isPublishableQuestionType`, `stripQuestionForStudent`, `PRACTICE_SERIES_TYPES`, `CSV_IMPORT_TYPES`, `MANUAL_MARKING_TYPES` in `packages/assessment-core/src/registry.ts` are **NOT imported by any app yet** (`apps/campus-api` and `apps/api` still hardcode their own lists).
   - **Duplicated module manifests**: `packages/assessment-core/src/modules.ts` AND `packages/contracts/src/modules/manifest.ts` both define `MODULE_MANIFESTS` (`campus-api` imports only `@repo/assessment-core`).
   - **Duplicated CSV template**: `QUESTION_SHEET_TEMPLATE` in `packages/assessment-core/src/questionSheet.ts:177-187` is duplicated verbatim as `QUESTION_TEMPLATE` in `apps/campus/src/lib/sheets.ts:69-77`.
   - **Duplicated Judge0 integration**: `apps/api/src/modules/execution/services/judge0.service.ts` & `javaExecutor.ts` duplicate functionality now in `packages/judge/src/`.
   - **Duplicated question stores**: 3 separate question backends exist: (a) `public.testseries_questions` (exams + test series), (b) `public.problems` (coding practice), (c) inline `public.steps.content.quiz_questions` JSONB (course chapter quizzes + `mock_test_attempts`).
3. **REGISTRY vs SCORING MISMATCH (`scoring.ts` vs `registry.ts`)**:
   - `registry.ts:52-53,82` declares `msq.supportsNegativeMarks: true`, `msq.supportsPartialCredit: true`, and `nat.supportsNegativeMarks: true`, but `scoring.ts:133-143,165-177` implements neither (exact-set MSQ, 0 on wrong MSQ/NAT), and `tests.ts:310` / `questionSheet.ts:135` drop negative marks on `msq`/`nat`.
4. **BUGS IN CAMPUS QUESTION IMPORT / AUTHORING / ANALYTICS / ADMIN**:
   - `apps/campus-api/src/routes/tests.ts:532`: bulk import omits `caseSensitive` for `fib` and `max_words` for `descriptive`.
   - `apps/campus/src/components/ImportQuestions.tsx:62`: help text says only `(mcq, msq, nat)` though 6 types are parsed.
   - `apps/admin/src/pages/ContentImport.tsx:467-473`: History filter dropdown omits `testseries_questions`.
   - `apps/api/src/modules/admin/services/admin.service.ts:305`: writes to `admin_logs`, whereas `contentImport.service.ts:499` and `admin.ts` write to `admin_audit_logs`.
   - `apps/api/src/modules/admin/services/admin.service.ts:279-296`: `deleteProblem` hard-deletes despite `deleted_at` column existing.
   - `apps/api/src/modules/testseries/admin/admin-testseries.service.ts:412`: unescaped `ILIKE` search pattern.
   - `apps/campus-api/src/routes/analytics.ts:71`: `analysisQuestions(data.a.test_id)` reads live `test_questions` instead of `test_attempt_questions` snapshots (skewing historical item analysis after edits/additions).
   - `apps/campus/src/pages/TestEditor.tsx`: cannot edit existing questions and lacks `topic`, `difficulty`, and `explanation` form inputs despite DB/API support.
   - `apps/web/src/pages/campus/CampusResultPage.tsx` & `apps/campus-api/src/services/attempts.ts:resultView`: never return `explanation` or question text/correct option review after result release.
   - `apps/campus-api/src/routes/tests.ts`: no standalone org question-bank endpoint; questions deleted on removal from a test if unlinked elsewhere.
   - `apps/api/src/modules/learning/services/problems.service.ts:98`: ignores generated `search_vector` column and uses `ilike('%...%')` on `title` only.
   - `apps/api/src/modules/admin/services/contentImport.service.ts`: comment on line 731 confirms re-importing creates duplicate questions; `stageBatch` creates batches with `'pending'` and `'reviewed'` status is never written anywhere.
   - `apps/api/supabase/migrations/20261226000002_s1_attempt_protection.sql:113-119,154,165-175`: new `CHECK` and composite FK constraints are added `NOT VALID` (unvalidated against pre-existing rows).
