# STRICT READ-ONLY CODE AUDIT: Part C (C1.01–C5.09) & Part E (E1.01–E3.10)

## Status Counts (Total: 125 items)
- `[x]` Implemented end-to-end: **28**
- `[~]` Partial / limited / derived-only: **35**
- `[ ]` Not implemented: **62**
- `[?]` Unclear: **0**
- `[!]` Broken: **0** (bugs/security issues are noted directly on affected items and summarized at the end)
- `[N/A]`: **0**

Breakdown:
- C1 (26): `[x]` 7 · `[~]` 14 · `[ ]` 5
- C2 (15): `[x]` 3 · `[~]` 4 · `[ ]` 8
- C3 (16): `[x]` 5 · `[~]` 2 · `[ ]` 9
- C4 (24): `[x]` 12 · `[~]` 5 · `[ ]` 7
- C5 (9):  `[x]` 0 · `[~]` 1 · `[ ]` 8
- E1 (15): `[x]` 0 · `[~]` 6 · `[ ]` 9
- E2 (10): `[x]` 0 · `[~]` 0 · `[ ]` 10
- E3 (10): `[x]` 1 · `[~]` 3 · `[ ]` 6

*(Note: Uncommitted migrations `20261226000001_s0_security_containment.sql`, `20261226000002_s1_attempt_protection.sql`, and `20261226000003_s2_module_controls.sql` are included as source evidence below and noted as uncommitted/pending live DB approval. `docs/`, `CLAUDE.md`, `README.md`, `STATUS.md`, and `AUDIT.md` were NOT trusted.)*

---

## PART C — EXAMINATION CREATION AND CONFIGURATION

### C1. Examination information

- **C1.01 Exam title** — `[x]`
  - FE: `apps/campus/src/pages/Tests.tsx` (`NewTest`), `apps/campus/src/pages/TestEditor.tsx`, `apps/campus/src/pages/Assignments.tsx` (`NewAssignment`), `apps/web/src/pages/campus/CampusExamPage.tsx`, `apps/web/src/pages/campus/MyCollegePage.tsx`, `apps/web/src/pages/testseries/CBTTestPage.tsx`, `apps/admin/src/pages/testseries/SeriesTestsPage.tsx`, `TestBuilderPage.tsx`.
  - API: Campus `POST /campus/v1/orgs/:orgId/tests`, `PATCH /campus/v1/orgs/:orgId/tests/:testId` (`content.create`, `{title, instructions?, durationMinutes}`), `POST /campus/v1/orgs/:orgId/assignments` (`assessments.create`), `GET /campus/v1/my/assignments`; Forge Admin `POST/PATCH /api/admin/test-series/tests`.
  - Service: `apps/campus-api/src/routes/tests.ts`, `assignments.ts`, `student.ts`; `apps/api/src/modules/testseries/admin/admin-testseries.service.ts`.
  - DB/RLS: `public.tests.title` (text NOT NULL), `campus.assignments.title` (text NOT NULL `check length(trim(title)) > 0`); RLS `"Campus staff manage college tests"` (`content.create`), `assignment_write` (`assessments.create`), `assignment_student_select` (`status='published' AND is_assignment_target(id)`).
  - Tests: `apps/campus-api/src/__tests__/campus.integration.test.ts` (`faculty authoring`, `a student sits the test`).
  - Missing/Bugs: `PATCH /orgs/:orgId/assignments/:assignmentId` cannot update `title` after creation (`assignmentPatch` omits `title`). `TestEditor.tsx` has no UI input to rename a test after creation.

- **C1.02 Description** — `[~]`
  - FE: Only `test_series.description` exists in admin Test Series pages; `Tests.tsx`, `TestEditor.tsx`, `Assignments.tsx`, `SeriesTestsPage.tsx` have no exam description field.
  - API: None on `tests` or `assignments` (only `test_series`).
  - Service: `apps/campus-api/src/routes/tests.ts`, `assignments.ts`; `admin-testseries.service.ts`.
  - DB/RLS: `public.test_series.description`, `public.exam_categories.description` exist; `public.tests` and `campus.assignments` have NO `description` column (only `instructions`).
  - Missing: Exam-level `description` column/API/UI distinct from student `instructions`.

- **C1.03 Instructions** — `[~]`
  - FE: `apps/campus/src/pages/Assignments.tsx` (`as-instr` textarea on create), `apps/web/src/pages/campus/CampusExamPage.tsx` (`ExamIntro`), `apps/web/src/pages/testseries/CBTTestPage.tsx` (`intro`), `apps/admin/src/pages/testseries/SeriesTestsPage.tsx`.
  - API: Campus `POST/PATCH /orgs/:orgId/tests` (`content.create`), `POST /orgs/:orgId/assignments` (`assessments.create`), `GET /my/assignments`, `GET /my/attempts/:id`; Admin `POST/PATCH /api/admin/test-series/tests`.
  - Service: `tests.ts`, `assignments.ts`, `student.ts`, `attempts.ts`, `admin-testseries.service.ts`.
  - DB/RLS: `public.tests.instructions` (text), `campus.assignments.instructions` (text).
  - Tests: Covered in `campus.integration.test.ts` payloads; no dedicated assertion for editing instructions.
  - Missing: `Tests.tsx` (`NewTest`) and `TestEditor.tsx` expose NO input to write/edit `tests.instructions`; `PATCH /assignments/:assignmentId` cannot edit `instructions` after creation; `CampusExamPage.tsx` only shows `assignment.instructions`, never falls back to `tests.instructions`.

- **C1.04 Academic year** — `[~]`
  - FE: `apps/campus/src/pages/Batches.tsx:52` displays `b.academicYear` only; `NewBatch` dialog has NO input for `academicYear`. `public.test_series.year` exists in admin UI.
  - API: `POST /orgs/:orgId/batches` accepts `academicYear` (`batches.manage`), `GET /orgs/:orgId/batches` returns it. None on `tests` or `assignments`.
  - DB/RLS: `campus.batches.academic_year` (text, `20261008000002_campus_tenancy.sql:87`), `public.test_series.year` (integer). NO `academic_year` on `public.tests` or `campus.assignments`.
  - Missing: Academic year field on exams/assignments + UI input on `NewBatch`.

- **C1.05 Semester** — `[ ]`
  - No column, API field, UI, or test anywhere across `apps/*` and `packages/*`.

- **C1.06 Examination type** — `[~]`
  - FE/API/DB: Only `public.exam_categories` (for Test Series catalog), `public.tests.is_sectional`, and `campus.drive_rounds.kind` (`test|interview|group_discussion|other`).
  - Missing: No `exam_type` column/enum (e.g. midterm, final, quiz, lab, placement, practice) on `public.tests` or `campus.assignments`.

- **C1.07 Institution** — `[x]`
  - FE: `apps/campus/src/context/CampusContext.tsx`, `Layout.tsx`, `Settings.tsx`, `apps/admin/src/pages/colleges/*`, `apps/web/src/pages/campus/MyCollegePage.tsx`.
  - API: `GET/PATCH /orgs/:orgId` (`org.manage` for branding), `GET/POST/PATCH /platform/colleges` (`campus.is_platform_admin()`).
  - Service: `apps/campus-api/src/routes/org.ts`, `platform.ts`, `collegeStatus.ts`.
  - DB/RLS: `campus.organizations` (`type IN ('platform','college')`, fixed Forge UUID `00000000-0000-0000-0000-00000000f0f0`), `owner_org_id` on `public.tests`/`test_series`/`testseries_questions`, `org_id` on `campus.assignments`/`test_attempts`; S1 adds composite `(attempt_id, org_id)` FKs on evidence tables and `FORCE ROW LEVEL SECURITY`.
  - Tests: `campus.integration.test.ts` (`faculty authoring`, `platform: onboarding a college`), `campus_isolation.sql`, `college_lifecycle.sql`, `s1_attempt_protection.sql`.

- **C1.08 Department** — `[~]`
  - FE: `apps/campus/src/pages/Batches.tsx` (`Departments` tree), `Assignments.tsx` (`eligibility.departmentIds`).
  - API: `GET/POST/PATCH/DELETE /orgs/:orgId/departments` (`batches.manage`), `assignments.ts` (`withSubUnits` recursive expansion).
  - DB/RLS: `campus.departments` (`kind='department'`, `parent_id`, max 4 levels via `check_department_parent()`), referenced by `org_memberships.department_id`, `batches.department_id`, and `assignments.eligibility.departmentIds`.
  - Missing: No `department_id` ownership/classification column directly on `public.tests` or `campus.assignments`.

- **C1.09 Branch** — `[~]`
  - Same model as C1.08: `campus.departments.kind` CHECK `('school','department','branch')`, nested via `parent_id`.
  - Missing: No `branch_id` column directly on `public.tests` or `campus.assignments`.

- **C1.10 Subject** — `[ ]`
  - No `subjects` table or `subject` column on `public.tests` or `campus.assignments`. Only free-text `topic` and `tags[]` on `testseries_questions` (`packages/assessment-core/src/questionSheet.ts:48` aliases CSV header `subject` → `topic`).

- **C1.11 Course** — `[~]`
  - `campus.course_assignments.course_id`, `campus.study_materials.course_id`, and `public.mock_test_attempts.course_id` exist.
  - Missing: `public.tests` and `campus.assignments` have NO `course_id` FK linking exams to a course.

- **C1.12 Assigned faculty** — `[~]`
  - DB/RLS: `campus.batch_faculty` (`20261008000002_campus_tenancy.sql:110`, RLS `batch_faculty_select`/`batch_faculty_write`) and `created_by` on `campus.assignments`.
  - Missing: ZERO API routes or UI read/write `campus.batch_faculty`; no `assigned_faculty_id` table/column on `public.tests` or `campus.assignments`.

- **C1.13 Total marks** — `[~]`
  - Derived dynamically as sum of question `marks` (or pool draw average) in `TestEditor.tsx:62`, `TestBuilderPage.tsx:73`, `attempts.ts:558`, `scoring.ts:189`, persisted on `public.test_attempts.total_marks`.
  - Missing: No configurable target `total_marks` column on `public.tests` or `campus.assignments` to validate paper totals against a blueprint.

- **C1.14 Passing marks** — `[ ]`
  - No `passing_marks` / pass threshold column, API field, UI, or pass/fail status anywhere.

- **C1.15 Examination duration** — `[x]`
  - FE: `Tests.tsx` (`durationMinutes`), `Assignments.tsx` (`durationMinutes` override), `SeriesTestsPage.tsx`, `CampusExamPage.tsx`, `CBTTestPage.tsx`, `MockTestPage.tsx`.
  - API: `POST/PATCH /orgs/:orgId/tests` (`1..600` min), `POST /orgs/:orgId/assignments` (`1..1440` min nullable override), `GET /my/assignments`, `POST/PATCH /api/admin/test-series/tests`.
  - DB/RLS: `public.tests.duration_seconds` (int NOT NULL `>0`), `campus.assignments.duration_seconds` (int nullable `between 60 and 86400`); timed sections override total with sum of `test_sections.duration_seconds`.
  - Tests: `campus.integration.test.ts` (`faculty authoring`, `timed sections`, `question pools and accommodations`).
  - Missing/Bugs: `TestEditor.tsx` has no input to edit `durationMinutes` after creation; `PATCH /assignments/:assignmentId` cannot change `durationMinutes`.

- **C1.16 Start date/time** — `[x]`
  - FE: `Assignments.tsx` (`as-open` datetime-local), `MyCollegePage.tsx`, `SeriesTestsPage.tsx` (`releaseAt`).
  - API: `POST/PATCH /orgs/:orgId/assignments` (`opensAt`, `assessments.create`), `startAttempt` enforces `now >= opens_at`. Admin `POST/PATCH /api/admin/test-series/tests` (`releaseAt`).
  - DB/RLS: `campus.assignments.opens_at` (timestamptz NOT NULL), `public.tests.release_at` (timestamptz).
  - Tests: `campus.integration.test.ts`.
  - Bugs: `AdminTestsService.update` (`apps/api/src/modules/testseries/admin/admin-testseries.service.ts:264`) uses `COALESCE($8, release_at)` so passing `releaseAt: null` cannot clear a scheduled release date. `PATCH /assignments` does not notify students or warn if attempts already exist.

- **C1.17 End date/time** — `[x]`
  - FE: `Assignments.tsx` (`as-close` datetime-local + "Close now" ConfirmDialog), `MyCollegePage.tsx`.
  - API: `POST/PATCH /orgs/:orgId/assignments` (`closesAt`, `assessments.create`), `startAttempt` enforces `now < closes_at` and caps `expires_at = least(now() + duration, closesBy)`.
  - DB/RLS: `campus.assignments.closes_at` (timestamptz NOT NULL, `CHECK (closes_at > opens_at)`).
  - Tests: `campus.integration.test.ts`.
  - Missing/Bugs: `public.tests` (Test Series) has no `closes_at`. Shortening/extending `closes_at` via `PATCH /assignments` does not adjust running attempts' `expires_at` or notify students.

- **C1.18 Exam visibility** — `[~]`
  - DB/RLS: `public.content_visibility` enum `('public','org','batch','private')` on `public.tests` and `test_series` (`20261008000003`); S0 (`20261226000001`) restricts `"Public read published tests"` to Forge-owned `public` tests only.
  - Missing: Campus `tests.ts:68` and `tests.ts:547` hardcode `'org'`; no API or UI selector to configure visibility.

- **C1.19 Examination language** — `[ ]`
  - No exam UI/paper language column or selector on `tests` or `assignments`. Only coding-question programming languages (`starter_code` keys) and browser trait `user_devices.language` exist.

- **C1.20 Examination mode** — `[ ]`
  - No `mode` field (online/offline/hybrid/open-book/lab/remote) on `public.tests` or `campus.assignments`.

- **C1.21 Draft status** — `[x]`
  - FE: `Tests.tsx`, `TestEditor.tsx`, `Assignments.tsx`, `SeriesTestsPage.tsx`.
  - API: `POST /tests` creates `is_published=false`; `POST /assignments` defaults `status='draft'`; `PATCH` toggles publish.
  - DB/RLS: `campus.assignments.status` CHECK `('draft','published','archived')` default `'draft'`; `assignment_student_select` hides drafts from students.
  - Tests: `campus.integration.test.ts`.

- **C1.22 Scheduled status** — `[~]`
  - No stored `'scheduled'` status in DB. Derived at read time in `apps/campus/src/pages/Overview.tsx:13` (`now < opensAt` → "Scheduled") and `apps/campus-api/src/routes/student.ts:106` (`state: 'upcoming'`).

- **C1.23 Published status** — `[x]`
  - FE: `TestEditor.tsx` (Publish/Unpublish), `Assignments.tsx` (Publish button), `SeriesTestsPage.tsx` (switch).
  - API: `PATCH /tests/:testId` (`published`), `PATCH /assignments/:assignmentId` (`status: 'published'`), calls `notifyAssignmentPublished()`.
  - DB/RLS: `campus.assignments.status='published'`, `public.tests.is_published=true`; `timedSectionProblem()` & `poolProblem()` enforced on publish in `tests.ts:192`.
  - Tests: `campus.integration.test.ts`.

- **C1.24 Active status** — `[~]`
  - No stored `'active'`/`'live'` status on `campus.assignments` or `public.tests`. Derived at read time (`Overview.tsx:15` "Open now", `student.ts:106` `state: 'open'`). Attempts have stored `status='in_progress'`.

- **C1.25 Completed status** — `[~]`
  - No stored `'completed'`/`'closed'` status on `campus.assignments` or `public.tests`. Derived at read time (`now >= closesAt` → "Closed" / `state: 'closed'`). Attempts have stored `status='completed'`.

- **C1.26 Archived status** — `[~]`
  - DB/API: `campus.assignments.status='archived'` allowed by CHECK and `PATCH /assignments/:assignmentId`; filtered out of `GET /assignments` (`status <> 'archived'`).
  - Missing: `Assignments.tsx` has NO Archive button and NO view for archived assignments; `public.tests` has soft-delete `deleted_at` only (no `archived` state).

---

### C2. Candidate selection

- **C2.01 Assign exam to all students** — `[ ]`
  - `campus.assignments.batch_id` is NOT NULL and `assignmentBody` (`assignments.ts:71`) requires `batchId: uuid`. Unlike `placement_drives.batch_ids` (where `{}` = all students), you cannot assign directly to the whole college.

- **C2.02 Assign by department** — `[~]`
  - Requires `batchId`, then narrows within that batch using `eligibility.departmentIds` (`withSubUnits()` expands schools/departments recursively in `assignments.ts:47`). Cannot target a department across batches in one assignment.

- **C2.03 Assign by branch** — `[~]`
  - Same as C2.02: branches (`campus.departments.kind='branch'`) work inside `eligibility.departmentIds`, scoped to a required `batchId`.

- **C2.04 Assign by semester** — `[ ]`
  - No `semester` concept anywhere in DB/API/UI.

- **C2.05 Assign by batch** — `[x]`
  - FE: `Assignments.tsx` batch selector. API: `POST /orgs/:orgId/assignments` (`assessments.create`).
  - DB/RLS: `campus.assignments.batch_id` FK `(batch_id, org_id)`; `campus.assignment_students(id)` and `campus.is_assignment_target(id)` (S1 updated `is_assignment_target` to require `m.role = 'student'`, `bm.org_id = a.org_id`, and `campus.org_is_active(m.org_id)`).
  - Tests: `campus.integration.test.ts`, `campus_structure.sql`, `s1_attempt_protection.sql`.

- **C2.06 Assign by section** — `[x]`
  - FE: `Assignments.tsx` section selector (when batch has sections). API: `POST /orgs/:orgId/assignments` (`sectionId`).
  - DB/RLS: `campus.assignments.section_id` nullable FK `(section_id, batch_id)`; enforced in `assignment_students()` and `is_assignment_target()`.
  - Tests: `campus.integration.test.ts` (`college structure (C1)`), `campus_structure.sql`.

- **C2.07 Assign individual students** — `[ ]`
  - No per-student assignment table or student picker on `campus.assignments`.

- **C2.08 Bulk candidate upload** — `[~]`
  - Org-wide roster CSV/XLSX import exists (`POST /orgs/:orgId/roster/preview`, `POST /orgs/:orgId/roster/import`, `People.tsx`, `packages/assessment-core/src/roster.ts`, max 5,000 rows, verified-email claim).
  - Missing: No per-exam candidate list upload endpoint or UI.

- **C2.09 Include/exclude students** — `[ ]`
  - No manual include/exclude override list on `campus.assignments`.

- **C2.10 Eligibility based on attendance** — `[ ]`
  - No attendance table/column and no attendance field in `campus.meets_eligibility()`.

- **C2.11 Eligibility based on previous marks** — `[~]`
  - `campus.meets_eligibility()` checks static profile fields (`minCgpa`, `maxBacklogs`, `minTenth`, `minTwelfth`) on `campus.org_memberships` (`People.tsx` `RecordDialog`, `Assignments.tsx`).
  - Missing: No rule referencing prior Forge/Campus exam scores (`public.test_attempts`).

- **C2.12 Eligibility based on course completion** — `[ ]`
  - No course-completion prerequisite check on `campus.assignments` or `startAttempt()`.

- **C2.13 Placement eligibility rules** — `[x]`
  - FE: `Assignments.tsx`, `Placements.tsx`, `People.tsx` (`RecordDialog`).
  - API: `eligibilityBody` in `assignments.ts:57` (shared with `drives.ts`); `POST/PATCH /assignments`, `POST/PATCH /drives`.
  - DB/RLS: `campus.meets_eligibility()` (`20261018000001`), `assignment_students()`, `is_assignment_target()`, `drive_students()`, `is_drive_eligible()`, `can_register_drive()`; S1 tightened `is_drive_eligible()` to check `bm.org_id = d.org_id`.
  - Tests: `campus.integration.test.ts` (`college structure (C1)`, `notifications and placement drives (C3)`), `campus_structure.sql`, `campus_drives.sql`.
  - Minor gap: Missing academic-record values always evaluate to `false` (strict, no opt-out); `drives.ts` does NOT call `withSubUnits()` on `departmentIds` unlike `assignments.ts`!

- **C2.14 Special candidate eligibility** — `[ ]`
  - No manual override/waiver for ineligible students (only extra-time accommodations exist in `campus.assignment_accommodations`).

- **C2.15 Absent student retest assignment** — `[ ]`
  - No absent-student retest workflow, cohort filter, or retest-assignment link.

---

### C3. Exam structure

- **C3.01 Multiple exam sections** — `[x]`
  - FE: `TestEditor.tsx` (`SectionsPanel`), `TestBuilderPage.tsx` (admin, shown only when `is_sectional=true`).
  - API: `POST/PATCH/DELETE /orgs/:orgId/tests/:testId/sections` (`content.create`), `PATCH /orgs/:orgId/tests/:testId/questions/:questionId` (`sectionId`), Admin `/api/admin/test-series/tests/:id/sections`.
  - DB/RLS: `public.test_sections`, `public.test_questions.section_id`, trigger `test_questions_section_matches()` (`20261013000001`), S0 trigger `guard_delete_with_attempts`.
  - Tests: `campus.integration.test.ts` (`timed sections`), `campus_assessments.sql`.
  - Missing: Test Series `CBTTestPage.tsx` ignores sections completely.

- **C3.02 Section-specific instructions** — `[ ]`
  - No `instructions` column on `public.test_sections`.

- **C3.03 Section-specific duration** — `[x]`
  - FE: `TestEditor.tsx` (`SectionsPanel`), `CampusExamPage.tsx` (`ExamIntro` & runner header).
  - API: `sections` routes (`durationMinutes: 1..1440`), `PATCH /tests/:testId` (`sectionTimeLocked`), `POST /my/attempts/:id/sections/finish`.
  - Service: `packages/assessment-core/src/sections.ts` (`sectionClock`, `finishSection`), `apps/campus-api/src/services/attempts.ts`, `tests.ts` (`timedSectionProblem`).
  - DB/RLS: `public.test_sections.duration_seconds` CHECK `60..86400` (`NOT VALID` in `20261013000001`), `public.test_attempts.current_section`, `section_started_at`.
  - Tests: `campus.integration.test.ts` (`timed sections`), `packages/assessment-core/src/__tests__/sections.test.ts`.
  - Missing: Test Series `testseries.service.ts` / `CBTTestPage.tsx` completely ignore `section_time_locked` and section durations.

- **C3.04 Section-specific marks** — `[ ]`
  - No section-level marks column or uniform mark override on `public.test_sections`.

- **C3.05 Mandatory sections** — `[ ]`
  - No `is_mandatory` flag on `public.test_sections`.

- **C3.06 Optional sections** — `[ ]`
  - No `is_optional` or choose-K-sections rule on `public.test_sections`/`public.tests`.

- **C3.07 Question pools** — `[x]`
  - FE: `TestEditor.tsx` (`SectionsPanel`).
  - API: `PATCH /tests/:testId` (`drawCount`), `POST/PATCH /tests/:testId/sections` (`drawCount`); `poolProblem()` in `tests.ts:137` validates size, equal marks, and no passage-grouped questions on publish.
  - Service: `packages/assessment-core/src/pools.ts` (`drawFromPools`), `attempts.ts:551`.
  - DB/RLS: `public.test_sections.draw_count`, `public.tests.draw_count` (`20261016000001`, CHECK `>= 1`).
  - Tests: `campus.integration.test.ts` (`question pools and accommodations`), `pools.test.ts`.
  - Missing/Bugs: UI hides unsectioned pool input whenever `test.sections.length > 0` (`TestEditor.tsx:318`). `startAttempt` does not re-check `poolProblem()` if a published test's questions/marks were edited afterwards. Ignored by Test Series.

- **C3.08 Random question selection** — `[x]`
  - Service: `drawFromPools()` + `buildAttemptOrder()` using seeded PRNG (`mulberry32` + FNV-1a) in `packages/assessment-core/src/shuffle.ts`.
  - DB: `public.test_attempts.question_order` jsonb stores dealt `questionIds` and `optionOrder`; S1 snapshots dealt questions in `public.test_attempt_questions`.
  - Tests: `shuffle.test.ts`, `pools.test.ts`, `campus.integration.test.ts`.
  - Missing: Campus only; Test Series `testseries.service.ts` does not shuffle or draw randomly.

- **C3.09 Different paper sets** — `[x]`
  - FE: `Assignments.tsx` (`as-versions`: 1–4 sets A–D), `AssignmentResults.tsx` displays `Paper ${r.paperVersion}`.
  - API/Service: `POST /orgs/:orgId/assignments` (`paperVersions: 1..4`); `attempts.ts:539` assigns `version = i % assignment.paper_versions` with seed `${assignment.id}:paper:${version}`.
  - DB: `campus.assignments.paper_versions` (int NOT NULL default 1 CHECK `1..4`, `20261019000001`).
  - Tests: `campus.integration.test.ts` (`question types, marking and sharing (C2a)`).
  - Bugs: Index `i` is calculated live from `campus.assignment_students($1) order by roll_number nulls last, user_id` at start time, so adding/removing students or changing eligibility mid-exam shifts paper versions for later starters. `Assignment` TS type in `apps/campus/src/api/types.ts` omits `paperVersions`.

- **C3.10 Different difficulty distributions** — `[ ]`
  - Questions have `difficulty IN ('easy','medium','hard')`, but `drawFromPools()` has no difficulty-quota or blueprint distribution rules.

- **C3.11 Section-specific negative marking** — `[ ]`
  - No `negative_marks` override on `public.test_sections`; only per-question `testseries_questions.negative_marks`.

- **C3.12 Section-specific passing marks** — `[ ]`
  - No sectional cutoff / `passing_marks` column anywhere.

- **C3.13 Question grouping** — `[~]`
  - DB/RLS: `public.question_groups` (`id`, `stimulus`) + `public.testseries_questions.question_group_id` (`20260906000001`); RLS enabled, default-deny.
  - Service/FE: Joined in `attempts.ts:150`, kept together during shuffling in `shuffle.ts:87`, excluded from pools in `tests.ts:147`, rendered in `CampusExamPage.tsx:318`.
  - Missing: NO API endpoint or UI in Campus or Admin to create, edit, or link `question_groups`; not rendered in `CBTTestPage.tsx`.

- **C3.14 Optional questions** — `[ ]`
  - No student-selectable "attempt any K of N" or optional/bonus question configuration.

- **C3.15 Section navigation restrictions** — `[~]`
  - Forward-only section lock is strictly enforced when `section_time_locked=true` (`attempts.ts:505` returns HTTP `423`, sends only current section's questions, `finishCurrentSection` cannot go back).
  - Missing: Cannot lock section navigation independently of per-section timers, nor permit free switching across timed sections.

- **C3.16 Question navigation restrictions** — `[ ]`
  - No per-question linear/sequential lock or disabled jump/previous rule in DB, API, or FE.

---

### C4. Examination rules

- **C4.01 Configurable attempt limits** — `[x]`
  - FE: `Assignments.tsx` (`as-att`), `Settings.tsx` (`d-att` default), `MyCollegePage.tsx`.
  - API: `POST /orgs/:orgId/assignments` (`maxAttempts: 1..10`), `PATCH /orgs/:orgId/settings`; enforced in `attempts.ts:528` (`409`).
  - DB: `campus.assignments.max_attempts` CHECK `1..10`.
  - Tests: `campus.integration.test.ts`.
  - Missing: Capped at 10 (no unlimited); `PATCH /assignments` cannot edit `maxAttempts`; Test Series has no attempt limit.

- **C4.02 Multiple attempts** — `[x]`
  - DB: `uq_test_attempts_assignment_number` (`assignment_id, user_id, attempt_number`); S1 split `uq_test_attempts_in_progress` by `assignment_id`.
  - Service: Best completed score selected in `assignments.ts:206`, `analytics.ts:34`, `student.ts:62`. (No configurable scoring policy such as latest/average.)
  - Tests: `campus.integration.test.ts`, `s1_attempt_protection.sql`.

- **C4.03 Whole-exam timer** — `[x]`
  - DB: `public.test_attempts.expires_at` server-set once at creation; S1 adds `CHECK (expires_at > started_at) NOT VALID`.
  - Service/FE: `attempts.ts`, `CampusExamPage.tsx` (uses `serverNow` clock offset, 5m/1m toast warnings); `testseries.service.ts`, `CBTTestPage.tsx`.
  - Tests: `campus.integration.test.ts`, `testseries.service.test.ts`.
  - Bugs: `CBTTestPage.tsx:88` uses client `Date.now()` without `serverNow` clock offset. `MockTestPage.tsx` timer is client-side only (`setInterval`).

- **C4.04 Section-wise timer** — `[x]`
  - Same evidence as C3.03 (`sections.ts`, `attempts.ts`, `CampusExamPage.tsx`, `sections.test.ts`, `campus.integration.test.ts`). Campus only; not wired into Test Series.

- **C4.05 Question-wise timer** — `[ ]`
  - No per-question timer column, enforcement, or UI anywhere.

- **C4.06 Free navigation** — `[x]`
  - Default in `CampusExamPage.tsx` and `CBTTestPage.tsx`: Previous/Next + clickable question palette (scoped to active section when `section_time_locked=true`).

- **C4.07 Sequential navigation** — `[ ]`
  - No configurable sequential-only question navigation mode.

- **C4.08 Allow backtracking** — `[x]`
  - Default in `CampusExamPage.tsx` and `CBTTestPage.tsx`: revisiting earlier questions and modifying answers is permitted within the test / active section.

- **C4.09 Disable backtracking** — `[~]`
  - Enforced only across **sections** when `section_time_locked=true` (`attempts.ts:505` returns `423`). Not supported between **questions** inside a section/test.

- **C4.10 Allow answer changes** — `[x]`
  - API: `PUT /my/attempts/:id/answers/:questionId` (Campus) and `PATCH /api/test-series/attempts/:attemptId/questions/:questionId` (Test Series) allow overwriting/clearing answers while `in_progress`.
  - Tests: `campus.integration.test.ts`, `testseries.service.test.ts`.

- **C4.11 Prevent answer changes after section submission** — `[x]`
  - `assertInCurrentSection()` in `attempts.ts:505` rejects writes and `runSamples` outside current section with HTTP `423`; `finishCurrentSection()` advances `current_section`.
  - Tests: `campus.integration.test.ts:568,580`.

- **C4.12 Negative marking** — `[~]`
  - DB/Core: `public.testseries_questions.negative_marks` (S1 adds `CHECK >= 0 NOT VALID`), `packages/assessment-core/src/scoring.ts` (`safeNeg()`).
  - FE: `TestEditor.tsx` (`WITH_NEGATIVE = ['mcq','tf','fib']`), `QuestionBankPage.tsx`.
  - Missing: `msq`, `nat`, `coding`, and `descriptive` silently drop/force negative marks to `0` (`tests.ts:302`, `questionSheet.ts:138`, `scoring.ts:144,180`).

- **C4.13 Partial marks** — `[~]`
  - `coding`: `(question.marks * passed) / total` in `scoring.ts:161`; `descriptive`: manual evaluator marks `0..marks`.
  - Missing: `msq` is exact-set match only (no configurable partial credit yet — comments in `scoring.ts:138` and `registry.ts:52` note deferred `S6a`).

- **C4.14 Auto-submit on expiry** — `[x]`
  - Campus: `closeIfExpired()` on every student endpoint + `sweepExpiredAttempts()` in `apps/campus-api/src/services/notify.ts:144` (called by `runScheduler()`) + client timer at `-1.5s`; pins `submitted_at = least(now(), expires_at)` and `submit_reason='timeout'`.
  - Test Series: `finalizeIfExpired()` on access + client timer at `0s`.
  - Tests: `campus.integration.test.ts`, `testseries.service.test.ts`.
  - Gaps: `server.ts:15` only schedules `runScheduler()` if `env.SCHEDULER_MINUTES` is set (else relies on external cron calling `/campus/internal/scheduler`). Test Series has no background sweeper.

- **C4.15 Late submission handling** — `[~]`
  - Server strictly refuses late answer writes (`409`) and closes attempts pinning `submitted_at = least(now(), expires_at)`.
  - Missing: No configurable late-submission mode (allow-with-penalty, accept-and-flag).

- **C4.16 Configurable grace period** — `[ ]`
  - No DB column, API field, or server grace logic (only hardcoded `-1.5s` client buffer in `CampusExamPage.tsx:833` and placeholder `gracePeriodSeconds: 0` in `packages/assessment-core/src/modules.ts:138` / `packages/contracts/src/modules/manifest.ts:154`).

- **C4.17 Resume after interruption** — `[x]`
  - Campus: `startAttempt()` resumes `in_progress`; `CampusExamPage.tsx` persists pending unsaved payloads in `sessionStorage`, flushes on mount/online, sends `pagehide` keepalive, stores unsynced answers in `localStorage` on timeout; server timer keeps ticking.
  - Test Series: `startAttempt()` resumes `in_progress` (no client offline pending queue).
  - Tests: `campus.integration.test.ts`, `testseries.service.test.ts`.
  - Missing: `MockTestPage.tsx` loses all in-progress state on reload.

- **C4.18 Result visibility configuration** — `[x]`
  - FE: `Assignments.tsx` selector + "Release results" button, `Settings.tsx` default.
  - API: `POST/PATCH /orgs/:orgId/assignments` (`resultRelease`, `releaseResults: true`), `notifyResultsReleased()`, enforced by `resultsReleased()` in `attempts.ts:135` and `student.ts`.
  - DB: `campus.result_release` enum `('immediately','after_close','manual')`, `results_released_at`.
  - Tests: `campus.integration.test.ts`.
  - Missing: No scheduled/custom release datetime; Test Series always reveals results immediately.

- **C4.19 Delayed answer key release** — `[ ]`
  - `resultView()` (`attempts.ts:753`) and `TestSeriesService.toResult()` (`testseries.service.ts:448`) NEVER return `correct_options`, `nat_answer`, or `text_answers` — only `isCorrect` and `marksAwarded`. No answer-key release setting or endpoint exists.

- **C4.20 Delayed solution release** — `[ ]`
  - `testseries_questions.explanation` is stored by authors/imports, but NEVER returned by Campus `resultView()` or Test Series `toResult()` and never rendered on `CampusResultPage.tsx` or `CBTTestPage.tsx`. (Only `MockTestPage.tsx` shows explanations immediately.)

- **C4.21 Immediate feedback** — `[~]`
  - `result_release='immediately'` shows score, counts, and per-question right/wrong/marks right after submitting (`CampusResultPage.tsx`). `CBTTestPage.tsx` / `MockTestPage.tsx` also show results right after submit.
  - Missing: No per-question immediate feedback during an attempt; no correct answer or explanation display on Campus/CBT result pages.

- **C4.22 Post-exam feedback** — `[x]`
  - FE: `apps/campus/src/pages/Marking.tsx` (per-question comment + overall feedback, blind toggle), `apps/web/src/pages/campus/CampusResultPage.tsx` ("Feedback from your faculty").
  - API: `GET /assignments/:assignmentId/marking`, `PUT /assignments/:assignmentId/attempts/:attemptId/marks`, `PUT .../feedback` (`assessments.grade`), calls `notifyFeedback()`.
  - DB: `public.test_attempts.feedback`, `answers[].feedback`, audited in `campus.attempt_adjustments` (`kind IN ('grade','feedback')`).
  - Tests: `campus.integration.test.ts` (`question types, marking and sharing (C2a)`).

- **C4.23 Configurable calculator** — `[ ]`
  - No calculator component, setting, or toggle anywhere in `tests`, `assignments`, `CampusExamPage.tsx`, or `CBTTestPage.tsx`.

- **C4.24 Configurable scratchpad** — `[ ]`
  - No scratchpad component, setting, or toggle anywhere in `tests`, `assignments`, `CampusExamPage.tsx`, or `CBTTestPage.tsx`.

---

### C5. Examination templates

- **C5.01 Save examination templates** — `[ ]` (No table, API, or UI; `/exam-templates` appears only as a planned prefix in `modules.ts:118`.)
- **C5.02 Reuse templates** — `[ ]`
- **C5.03 Duplicate examinations** — `[~]`
  - FE/API: `Tests.tsx` ("Copy to my tests") calls `POST /orgs/:orgId/tests/:testId/copy` (`content.create`).
  - Missing: Only works for *cross-college shared* tests (`campus.test_shares where test_id=$1 and org_id=$2`); refuses duplicating a college's own tests (`404`) and has no assignment duplication.
  - **Bug/security issue**: `tests.ts:539` copies the shared test via `asSystem` without checking `t.is_published = true` (unlike `campus.test_usable_by_org()`), letting a recipient copy a draft/unpublished shared test.
- **C5.04 Subject-specific templates** — `[ ]`
- **C5.05 Semester-specific templates** — `[ ]`
- **C5.06 Placement assessment templates** — `[ ]` (Only described in `modules.ts` / `manifest.ts`.)
- **C5.07 Department-specific templates** — `[ ]`
- **C5.08 Template permissions** — `[ ]` (Only `content.create` / `campus.test_shares` on tests.)
- **C5.09 Template versioning** — `[ ]`

---

## PART E — EXAMINATION SCHEDULING AND OPERATIONS

### E1. Scheduling

- **E1.01 Examination calendar** — `[ ]` (No exam calendar route, API, or view; `apps/web/src/components/ui/calendar.tsx` is a generic UI date picker.)
- **E1.02 Timetable management** — `[ ]`
- **E1.03 Multiple examination scheduling** — `[~]`
  - Multiple `campus.assignments` can be created for overlapping or separate windows; S1 (`20261226000002`) replaced `uq_test_attempts_in_progress` with `uq_test_attempts_in_progress_assignment` so a student can hold concurrent attempts for two assignments sharing the same `test_id`.
  - Missing: No multi-exam session scheduler or timetable UI.
- **E1.04 Bulk scheduling** — `[ ]` (Single assignment creation only.)
- **E1.05 Conflict detection** — `[ ]` (No overlap validation in `assignments.ts` or `drives.ts`.)
- **E1.06 Student schedule conflict detection** — `[ ]`
- **E1.07 Faculty schedule conflict detection** — `[ ]`
- **E1.08 Examination rescheduling** — `[~]`
  - API: `PATCH /orgs/:orgId/assignments/:assignmentId` accepts `opensAt` and `closesAt` (`closesAt > opensAt`).
  - Missing/Bugs: `Assignments.tsx` has NO UI to edit `opensAt`/`closesAt` (only "Close now"). `PATCH` sends NO notification to students, does NOT update running attempts' `expires_at`, and allows moving `closesAt` into the past or `opensAt` after attempts started.
- **E1.09 Delayed start** — `[~]`
  - Backend `PATCH /assignments/:assignmentId` can move `opensAt` later, but there is no delayed-start action/UI, no automatic shift of `closesAt`, and no student notification.
- **E1.10 Extended duration** — `[~]`
  - Per-attempt live extension works: `POST /orgs/:orgId/assignments/:assignmentId/attempts/:attemptId/extend` (`1..240` min, `assessments.invigilate`), UI `+Time` on `LiveBoard.tsx`, tested in `campus.integration.test.ts`.
  - Missing/Bugs: No exam-wide duration extension (`PATCH /assignments` omits `durationMinutes`). Audit insert in `assignments.ts:563` is in a SEPARATE transaction from `extendAttempt()` (non-atomic; compare atomic `forceSubmitAttempt`). `extendAttempt()` rejects with `409` if `expires_at <= now()` (cannot extend an attempt that just timed out before sweeper runs). `extendAttempt()` shifts `section_started_at` forward (`+ interval`), which can put `section_started_at` in the future.
- **E1.11 Emergency pause** — `[ ]` (No pause state or timer freeze for exams/attempts. Only whole-college suspension `organizations.status='suspended'` exists.)
- **E1.12 Exam reopening** — `[ ]` (No API or UI to reopen closed assignments or completed attempts. S1 trigger `campus.guard_test_attempt_state()` blocks `completed -> in_progress` unless `app.allow_reopen = 'on'`, which no application code sets.)
- **E1.13 Authorized retest** — `[ ]` (No retest authorization workflow; `max_attempts` cannot even be raised via `PATCH /assignments`.)
- **E1.14 Automatic exam activation** — `[~]`
  - `opens_at` automatically gates `Start test` and `student.ts` returns `state: 'open'`.
  - Missing: No persisted status transition or scheduler notification when `opens_at` is reached.
- **E1.15 Automatic exam closure** — `[~]`
  - `closes_at` automatically blocks new starts and caps `expires_at`; `sweepExpiredAttempts()` in `notify.ts:144` auto-submits expired Campus attempts during `runScheduler()`.
  - Missing: No persisted `closed` status transition; `server.ts:15` only runs scheduler in-process if `SCHEDULER_MINUTES` is configured (otherwise requires external cron calling `/campus/internal/scheduler`); Test Series has no sweeper.

---

### E2. Examination centre management

- **E2.01 Examination centre creation** — `[ ]` (Referenced only in `20261226000003` flag description & `modules.ts` manifest.)
- **E2.02 Computer lab management** — `[ ]`
- **E2.03 Room management** — `[ ]`
- **E2.04 Seating capacity** — `[ ]`
- **E2.05 Computer allocation** — `[ ]`
- **E2.06 Student seating assignment** — `[ ]`
- **E2.07 Invigilator allocation** — `[ ]` (Org-wide `invigilator` role / `assessments.invigilate` permission grants access to ALL college assignments; no per-exam/centre/room invigilator allocation table/API/UI.)
- **E2.08 Centre-wise examination attendance** — `[ ]`
- **E2.09 Centre-wise incident reports** — `[ ]`
- **E2.10 Centre-wise performance reports** — `[ ]`

---

### E3. Candidate operations

- **E3.01 Admit card generation** — `[ ]` (Referenced only in `20261226000003` / `modules.ts` description.)
- **E3.02 Candidate check-in** — `[ ]` (Placeholder `requireCheckIn: false` in `modules.ts:155` / `manifest.ts:171` only.)
- **E3.03 Identity verification** — `[ ]` (Only email verification for roster claiming and optional webcam snapshots for post-hoc staff review; no ID check/face verification workflow.)
- **E3.04 Attendance tracking** — `[~]`
  - Derived solely from attempt presence (`submitted`/`in_progress`/`not_attempted` in `AssignmentResults.tsx`, `active`/`offline`/`not_started`/`submitted` + `last_seen_at` heartbeat in `LiveBoard.tsx`). No explicit attendance table/check-in register.
- **E3.05 Absent candidate tracking** — `[~]`
  - `GET /assignments/:assignmentId/results` (and CSV export) includes every target student without an attempt as `not_attempted`, summarized in `summary.notAttempted`; `assessRisk()` counts missed closed tests. No explicit absent/excused marking.
- **E3.06 Late candidate handling** — `[ ]` (No late-entry cutoff, flag, or policy; students may start anytime while `opens_at <= now < closes_at`.)
- **E3.07 Candidate start authorization** — `[ ]` (No invigilator release/access code/PIN gate per student.)
- **E3.08 Candidate-specific extra time** — `[x]`
  - Pre-start percentage accommodation: `PUT/DELETE /orgs/:orgId/assignments/:assignmentId/accommodations/:studentId` (`assessments.create`, `1–100%`), `campus.assignment_accommodations` (`20261016000001`), UI in `AssignmentResults.tsx`, stretches test + timed sections + `closesBy` proportionally.
  - Live per-attempt extension: `POST .../attempts/:attemptId/extend` (`assessments.invigilate`, `1–240` min), UI in `LiveBoard.tsx`.
  - Tests: `campus.integration.test.ts` (`question pools and accommodations`, `live invigilation`).
  - Minor gaps/bugs: Pre-start accommodation does not update already-running attempts; no fixed-minutes option pre-start; live extend audit write is non-atomic (see E1.10).
- **E3.09 Candidate-specific exam reopening** — `[ ]` (No endpoint/UI; S1 trigger blocks `completed -> in_progress` without `app.allow_reopen = 'on'`.)
- **E3.10 Candidate-specific incident reporting** — `[~]`
  - Per-attempt proctoring events (`campus.proctoring_events`, locked to server-side insert in S0, immutable in S1) + invigilator reviews (`campus.incident_reviews`: `no_issue|warning|malpractice` + note, append-only) + timeline (`GET .../timeline`) + UI in `LiveBoard.tsx` and `Integrity.tsx`; tested in `campus.integration.test.ts`.
  - Missing: No manual incident filing for non-proctoring incidents (e.g. hardware failure, medical emergency, student who hasn't started) and no student appeal flow.

---

## Key Cross-Cutting Bugs, Security Issues & Duplication Found

1. **S2 module enforcement gap (`apps/campus-api/src/app.ts:127-134`)**: `requireOrgModule(...)` is only mounted on `/analytics` and `/drives`. It is NOT mounted on `/tests` (`question-bank`), `/assignments` (`exam-builder`), `/content`, or `/courses`, so disabling `question-bank` or `exam-builder` only hides sidebar links in `apps/campus/src/components/Layout.tsx` — API endpoints stay open.
2. **Non-atomic audit log on live time extension (`apps/campus-api/src/routes/assignments.ts:563`)**: `extendAttempt()` runs before inserting into `campus.attempt_adjustments` in a separate `asSystem` transaction (unlike `forceSubmitAttempt()` which is atomic).
3. **Webcam consent refusal not persisted (`apps/campus-api/src/routes/student.ts:126` vs `services/attempts.ts:1049`)**: `startBody` validates only `{ consent: { rules } }` and drops `webcam`, even though `saveSnapshot()` checks `attempt.consent.webcam === false`.
4. **Live-table reads instead of S1 snapshot (`apps/campus-api/src/routes/assignments.ts:447,664`, `analytics.ts:67`)**: `GET .../marking`, `GET .../integrity`, and `GET /analytics/assignments/:assignmentId` call `markingQuestions()`, direct `testseries_questions`, and `analysisQuestions()` instead of `public.test_attempt_questions`.
5. **Test mutation guards inconsistent (`apps/campus-api/src/routes/tests.ts`)**: `DELETE`/`PATCH` question and `DELETE` section block when attempts or non-draft assignments exist, but `POST /:testId/questions`, `POST /:testId/questions/import`, `PATCH /:testId/sections/:sectionId`, and `PATCH /:testId` do NOT.
6. **Copy unpublished shared test (`apps/campus-api/src/routes/tests.ts:539`)**: `POST /tests/:testId/copy` uses `asSystem` without checking `t.is_published = true` (inconsistent with `campus.test_usable_by_org()`).
7. **Paper-version drift (`apps/campus-api/src/services/attempts.ts:539`)**: Paper version A–D index is computed live from `campus.assignment_students()` ordering at start time; adding/removing students mid-exam shifts versions for later starters.
8. **Silent drop of negative marks (`tests.ts:302`, `questionSheet.ts:138`, `scoring.ts:144,180`)**: Negative marks are silently coerced to `0` for `msq`, `nat`, `coding`, and `descriptive`.
9. **Test Series gaps (`apps/api/src/modules/testseries/`)**:
   - `AdminTestsService.update` (`admin-testseries.service.ts:264`): `COALESCE($8, release_at)` prevents clearing `releaseAt` back to `null`.
   - `TestSeriesService.autosaveAnswer` (`testseries.service.ts:360`): does not validate `selectedOptions` against `question.options` or `question_type` (MCQ single-choice, NAT `selectedOptions`).
   - `testseries.validators.ts`: `z.number()` lacks `.finite()`.
   - `CBTTestPage.tsx:88`: timer initializes against client `Date.now()` without `serverNow` correction; ignores `is_sectional`, `section_time_locked`, `draw_count`, shuffling, and `question_groups`.
   - No background expiry sweeper for Test Series attempts (`sweepExpiredAttempts` filters `assignment_id is not null`).
10. **Duplicate/divergent eligibility logic (`drives.ts` vs `assignments.ts`)**: `assignments.ts` expands `eligibility.departmentIds` recursively via `withSubUnits()`, whereas `drives.ts` stores `b.eligibility` raw without sub-unit expansion.
11. **Duplicate/fragmented exam engines**: Three separate assessment paths exist — Campus assignments (`campus-api` + `CampusExamPage.tsx`), Test Series (`apps/api/src/modules/testseries` + `CBTTestPage.tsx`), and Course Mock Tests (`apps/api/src/modules/learning/services/mock-test.service.ts` + `MockTestPage.tsx`, purely client-side timer, no resume).
12. **Dead/unused DB schema**: `campus.batch_faculty` (no API/UI), `public.question_groups` (no authoring API/UI), `campus.org_memberships` / `campus.assignments.status='archived'` (no archive UI/view), `app.allow_reopen` GUC (nothing sets it), `apps/campus-api/src/routes/assignments.ts:623` unused `assignment` variable.
13. **Duplicate `module` manifest files**: `packages/assessment-core/src/modules.ts` and `packages/contracts/src/modules/manifest.ts` duplicate the full `MODULE_MANIFESTS` array (potential drift).
14. **Pre-existing unused/incomplete `PATCH /assignments` (`assignments.ts:119`)**: Cannot edit `title`, `instructions`, `durationMinutes`, `maxAttempts`, `shuffleQuestions`, `shuffleOptions`, `resultRelease`, `proctoring`, `paperVersions`, or `sectionId`; `closesAt`/`opensAt` updates don't adjust running attempts or notify students.
15. **Live test `extendAttempt` quirk (`attempts.ts:646`)**: Extending an attempt shifts `section_started_at` forward (`+ interval`), potentially into the future.
16. **Minor bug in `tests.ts:183`**: `PATCH /:testId` with `published: true` queries `count(*) from test_questions` before confirming test ownership, returning `400` instead of `404` for a missing/foreign test ID.
17. **Minor bug in `assignments.ts:255`**: `POST /:assignmentId/regrade` SQL check `x->>'grading' = 'pending'` matches pending `descriptive` answers too (harmlessly skipped in `gradeCodingAnswers`, though `attempts` count returned is inflated).
18. **Live deployment caveat**: Uncommitted migrations `20261226000001..003` are tested in SQL test scripts (`s0_security_containment.sql`, `s1_attempt_protection.sql`, `s2_module_controls.sql`) but header comments explicitly state they must not be applied to a live DB without owner approval.