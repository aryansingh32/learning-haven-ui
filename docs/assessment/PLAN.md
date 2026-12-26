# Forge Campus Assessment Platform — Execution Plan

**Last updated:** 2026-12-27 (Waves 0–4 built, independently reviewed across all W1–W14 diffs, hardened via `20261227001600_review_hardening.sql`, and verified green on `feat/assessment-platform`)
**Integration branch:** `feat/assessment-platform` (local only; never push/deploy/apply live migrations)

## Orchestration Rules
- Max **4 parallel builders** at once, strictly on disjoint files, each on its own local git branch/worktree and its own disposable Postgres database (`127.0.0.1:54329`).
- **Orchestrator exclusively owns shared files:** module manifest, question-type registry, router mounting (`app.ts`), permissions, navigation, shared types, `package.json`, lockfile, CI, `STATUS.md`, `PLAN.md`.
- Every builder branch merges into `feat/assessment-platform` **only after** an independent **Reviewer subagent** + **Tester subagent** pass.
- **Web (`apps/web`):** My College (`/college`) new screens wait for explicit owner layout approval. Other `apps/web` pages are untouched unless owner approves (e.g., `CBTTestPage.tsx` `D1.07` clear-response bug).
- **Credentials:** Do NOT touch, move, rotate, or edit `apps/api/test-db.{js,ts}` or existing credentials.

## Work Packages & Assigned Counts

| WP | Wave | Scope | Depends On | Test DB | Migration Range | Assigned Open Rows |
|---|---|---|---|---|---|---:|
| `W0` | Wave 0 | Blockers, Security Hardening & Shared Plumbing | None | `lh_w0a, lh_w0b` | `20261227000100..20261227000199` | 0 |
| `W1` | Wave 1 | Academic Structure & Institution Hierarchy | W0 | `forge_db_test` | `20261227000200..20261227000299` | 0 |
| `W2` | Wave 1 | Roles, Permissions, Scoping & Custom Roles | W0, W1 | `forge_db_test` | `20261227000300..20261227000399` | 1 |
| `W3` | Wave 1 | Standalone Question Bank & Workflows | W0, W1 | `forge_db_test` | `20261227000400..20261227000499` | 0 |
| `W4` | Wave 2 | Question Types (Objective, Written, Technical, Interactive — `publishable:false`) | W0, W3 | `forge_db_test` | `20261227000500..20261227000599` | 42 |
| `W5` | Wave 2 | Exam Builder, Eligibility, Rules & Templates | W1, W2, W3 | `forge_db_test` | `20261227000600..20261227000699` | 0 |
| `W6` | Wave 2 | Exam Delivery, Queueing & Student UX (API + My College Exam) | W0, W5 | `forge_db_test` | `20261227000700..20261227000799` | 5 |
| `W7` | Wave 2 | Exam Operations, Scheduling, Rooms & Accommodations | W1, W2, W5 | `forge_db_test` | `20261227000800..20261227000899` | 2 |
| `W8` | Wave 3 | Evaluation, Rubrics, Multi-Evaluator, Moderation & Grade Lock | W0, W5, W6 | `forge_db_test` | `20261227000900..20261227000999` | 3 |
| `W9` | Wave 3 | Results, Academic Grading Scale, Marksheets & Objections | W0, W1, W8 | `forge_db_test` | `20261227001000..20261227001099` | 0 |
| `W10` | Wave 3 | Security, Incidents, Appeals & Internal Similarity Jobs | W0, W6, W7 | `forge_db_test` | `20261227001100..20261227001199` | 4 |
| `W11` | Wave 4 | Analytics, CO/PO Attainment, Psychometrics & Dashboards | W0, W1, W8, W9 | `forge_db_test` | `20261227001200..20261227001299` | 0 |
| `W12` | Wave 4 | Placement Templates, Drives, Interviews & Readiness | W0, W3, W5, W11 | `forge_db_test` | `20261227001300..20261227001399` | 0 |
| `W13` | Wave 4 | Notifications, Announcements, Reminders & Email Worker | W0, W7, W9 | `forge_db_test` | `20261227001400..20261227001499` | 2 |
| `W14` | Wave 4 | Compliance, Governance, Integrations & API Platform | W0, W10, W13 | `forge_db_test` | `20261227001500..20261227001600` | 6 |
| `Blocked` | Deferred | External / Native / Paid Service Items (Owner Decision Required) | Owner decision | `N/A` | `N/A` | 86 |
| **Total Open** | — | — | — | — | — | **151** |
| `Done` (`Built`) | — | Built, hardened & passing DB+API+UI+automated tests (live Playwright E2E pending) | — | — | — | **511** |
| **Grand Total** | — | Matches `STATUS.md` 1:1 (`0` unassigned, `0` duplicates, `0` Missing) | — | — | — | **662** |

## File Ownership & Dependencies per Package

### `W0` — Blockers, Security Hardening & Shared Plumbing (Wave 0, 62 rows)
- **Depends on:** None · **Test DB:** `lh_w0a, lh_w0b` · **Migrations:** `20261227000100..20261227000199`
- **File ownership:** W0-A: `apps/api/src/middleware/{adminLogging,rateLimit}.ts`, `apps/api/src/modules/core/routes/cron.ts`, `apps/api/src/modules/testseries/**`, `apps/api/src/modules/execution/**`, `apps/api/src/modules/auth/controllers/auth-phone.controller.ts`, `apps/api/src/modules/communication/services/whatsapp.service.ts`, `apps/api/src/modules/admin/**`, `apps/api/src/config/database.ts`; W0-B: `apps/campus-api/src/{auth.ts,services/attempts.ts,routes/{org,assignments,tests,drives,analytics}.ts}`; W0-C: `apps/admin/src/pages/{AuditLogs,Colleges,ControlCentre}.tsx`, `apps/campus/src/pages/{Settings,TestEditor,Integrity,Marking,Batches,People}.tsx`, `apps/campus/src/components/ImportQuestions.tsx`; Orchestrator: `packages/assessment-core/src/{modules,registry,csv}.ts`, `packages/contracts/src/modules/**`, `apps/campus-api/src/app.ts` (mount `requireOrgModule` on ALL routes).
- **IDs (62):** `A6.03`, `A6.17`, `B1.08`, `B3.01`, `C2.12`, `D1.07`, `D3.10`, `E1.05`, `F2.02`, `G1.05`, `G1.12`, `G5.01`, `G5.03`, `G5.12`, `G9.01`, `H2.02`, `H2.03`, `H2.11`, `I1.14`, `I1.15`, `I2.01`, `I2.02`, `I2.06`, `I2.07`, `I2.08`, `I2.10`, `I3.05`, `I3.07`, `I3.08`, `I3.10`, `I3.11`, `I5.07`, `J1.01`, `J1.02`, `J2.01`, `J2.03`, `J2.05`, `J2.07`, `J3.03`, `J3.09`, `K2.06`, `K2.10`, `M1.14`, `M1.16`, `N1.01`, `N1.02`, `N1.03`, `N1.04`, `N1.06`, `N1.09`, `N1.10`, `N1.11`, `N1.12`, `N1.13`, `N2.04`, `N2.07`, `N3.02`, `N3.03`, `N3.06`, `N3.13`, `N4.01`, `N4.06`

### `W1` — Academic Structure & Institution Hierarchy (Wave 1, 28 rows)
- **Depends on:** W0 · **Test DB:** `lh_w1` · **Migrations:** `20261227000200..20261227000299`
- **File ownership:** New Campus module `academic-structure` (`campus_campuses`, `academic_years`, `semesters`, `programs`, `subjects`, `subject_semesters`, `academic_history`, `class_groups`), `apps/campus-api/src/routes/academic.ts`, `apps/campus/src/pages/Academic*.tsx`, `apps/api/supabase/tests/w1_academic.sql`.
- **IDs (28):** `A1.06`, `A1.07`, `A6.01`, `A6.02`, `A6.04`, `A6.05`, `A6.06`, `A6.07`, `A6.08`, `A6.09`, `A6.10`, `A6.11`, `A6.12`, `A6.13`, `A6.14`, `A6.15`, `I1.01`, `I1.02`, `I1.03`, `I1.04`, `I1.05`, `I1.06`, `I1.07`, `I1.08`, `I1.09`, `I1.11`, `I1.12`, `I1.13`

### `W2` — Roles, Permissions, Scoping & Custom Roles (Wave 1, 7 rows)
- **Depends on:** W0, W1 · **Test DB:** `lh_w2` · **Migrations:** `20261227000300..20261227000399`
- **File ownership:** Principal, Exam Controller, HOD, Auditor, Scoped Faculty/Evaluator/Invigilator, dept/batch/subject scoping, role inheritance, `apps/campus-api/src/routes/roles.ts`, `apps/campus/src/pages/Roles.tsx`, `apps/api/supabase/tests/w2_roles.sql`.
- **IDs (7):** `A6.16`, `A6.18`, `A6.19`, `I2.03`, `I2.04`, `I2.05`, `I2.09`

### `W3` — Standalone Question Bank & Workflows (Wave 1, 29 rows)
- **Depends on:** W0, W1 · **Test DB:** `lh_w3` · **Migrations:** `20261227000400..20261227000499`
- **File ownership:** Standalone bank, edit/version history, human bank code, metadata (unit/chapter/topic/subtopic/Bloom/expert/expected_time), passages (`question_groups` + `owner_org_id` + RLS), review/approval, duplicate detection, bulk import/export, dept sharing, usage history. `apps/campus-api/src/routes/questionBank.ts`, `apps/campus/src/pages/QuestionBank*.tsx`, `apps/api/supabase/tests/w3_question_bank.sql`.
- **IDs (29):** `B5.01`, `B5.02`, `C1.02`, `C1.03`, `C1.04`, `C1.05`, `C1.06`, `C1.07`, `C1.08`, `C1.09`, `C1.10`, `C1.11`, `C1.12`, `C1.15`, `C1.17`, `C1.18`, `C2.01`, `C2.02`, `C2.03`, `C2.04`, `C2.08`, `C2.09`, `C2.10`, `C2.11`, `C2.13`, `C2.14`, `I3.01`, `I3.02`, `I3.03`

### `W4` — Question Types (Objective, Written, Technical, Interactive) (Wave 2, 40 rows)
- **Depends on:** W0, W3 · **Test DB:** `lh_w4` · **Migrations:** `20261227000500..20261227000599`
- **File ownership:** Extend question types via canonical registry (`publishable: false` until authoring + student web answering + grading + review ALL work): yes/no, assertion-reason, matching, ordering, dropdown blanks, one word, matrix/grid, short/long answer, paragraph, maths working (KaTeX), diagram drawing (local SVG/canvas), predict/debug/complete code, HTML/CSS/JS sandboxed iframe, regex (ReDoS-safe), code explanation, hotspot, label diagram, drag-drop, graph plotting, equation editor, case study, spreadsheet task, parametric variants. `packages/assessment-core/src/questionTypes/**`, `apps/campus/src/components/questions/**`.
- **IDs (40):** `A2.01`, `A2.02`, `A2.04`, `A2.05`, `A2.06`, `B1.01`, `B1.02`, `B1.03`, `B1.04`, `B1.05`, `B1.06`, `B1.07`, `B1.09`, `B1.10`, `B1.11`, `B1.12`, `B2.01`, `B2.02`, `B2.03`, `B2.07`, `B2.08`, `B3.02`, `B3.03`, `B3.04`, `B3.07`, `B3.11`, `B3.12`, `B4.01`, `B4.02`, `B4.03`, `B4.04`, `B4.05`, `B4.06`, `B4.07`, `B4.09`, `B4.10`, `B4.11`, `B4.12`, `B5.05`, `B5.06`

### `W5` — Exam Builder, Eligibility, Rules & Templates (Wave 2, 62 rows)
- **Depends on:** W1, W2, W3 · **Test DB:** `lh_w5` · **Migrations:** `20261227000600..20261227000699`
- **File ownership:** Structured `exam_type`, academic year/semester/subject/course/faculty links, passing marks, homework vs exam presets, multi-batch/dept/branch/semester/include-exclude audience, attendance/prev-score/course eligibility, section rules/nav/pass/negative/optional questions, difficulty distribution, group exams, exam templates + versioning + permissions, exam approval state machine, config snapshot per attempt. `apps/campus-api/src/routes/examBuilder.ts`, `apps/campus/src/pages/{ExamBuilder,ExamTemplates}.tsx`.
- **IDs (62):** `A1.01`, `A1.02`, `A1.03`, `A1.04`, `A1.05`, `A1.08`, `A1.09`, `A1.11`, `A4.01`, `A4.06`, `C3.01`, `C3.02`, `C3.03`, `D1.01`, `D1.02`, `D1.03`, `D1.04`, `D1.05`, `D1.08`, `D1.09`, `D1.10`, `D1.11`, `D1.12`, `D1.13`, `D1.14`, `D2.01`, `D2.02`, `D2.03`, `D2.04`, `D2.06`, `D2.07`, `D2.08`, `D2.09`, `D2.10`, `D3.01`, `D3.02`, `D3.03`, `D3.04`, `D3.05`, `D3.06`, `D3.08`, `D3.09`, `D3.11`, `D3.12`, `D3.13`, `D3.14`, `D3.15`, `D4.02`, `D4.03`, `D4.04`, `D4.05`, `D4.06`, `D4.07`, `D4.08`, `D4.09`, `D4.10`, `D4.11`, `D4.12`, `D4.13`, `D4.14`, `I3.04`, `N2.08`

### `W6` — Exam Delivery, Queueing & Student UX (API + My College Exam) (Wave 2, 35 rows)
- **Depends on:** W0, W5 (web gated on layout approval) · **Test DB:** `lh_w6` · **Migrations:** `20261227000700..20261227000799`
- **File ownership:** BullMQ Judge0 coding queue, MLE/OLE/grading_status retry, `CampusExamPage` 400/422 deadlock fix, offline queue/partial recovery, question timer, adaptive rule engine, multi-language paper API, low-bandwidth payload mode, calculator/scratchpad/equations/accessibility/font-size/high-contrast (UI in My College gated on owner approval), automated UI/Playwright tests. `apps/campus-api/src/services/judgeQueue.ts`, `apps/campus-api/src/routes/delivery.ts`.
- **IDs (35):** `D5.01`, `D5.02`, `D5.06`, `D5.07`, `E1.01`, `E1.02`, `E1.03`, `E1.04`, `E1.06`, `E1.07`, `E1.08`, `E1.09`, `E1.10`, `E1.11`, `E2.01`, `E2.02`, `E2.03`, `E2.04`, `E2.05`, `E2.06`, `E2.07`, `E2.08`, `E2.09`, `E3.01`, `E3.02`, `E3.03`, `E3.04`, `E3.05`, `F2.07`, `G1.10`, `M1.04`, `N3.01`, `N3.04`, `N3.05`, `N3.09`

### `W7` — Exam Operations, Scheduling, Rooms & Accommodations (Wave 2, 48 rows)
- **Depends on:** W1, W2, W5 · **Test DB:** `lh_w7` · **Migrations:** `20261227000800..20261227000899`
- **File ownership:** Exam calendar, timetable, bulk scheduling, conflict detection (room/student/faculty), centres/rooms/labs/seating/computers, invigilator allocation, attendance, check-in, admit cards, identity check, start authorization, delayed start, fixed/% extra time, emergency pause, interruption, reschedule, reopen, auto-activate/close scheduler. `apps/campus-api/src/routes/ops.ts`, `apps/campus/src/pages/Operations*.tsx`.
- **IDs (48):** `A1.10`, `A2.07`, `A2.08`, `D5.03`, `D5.04`, `D5.05`, `E4.01`, `E4.02`, `E4.03`, `E4.04`, `E4.05`, `E4.06`, `E4.07`, `E4.08`, `E4.09`, `E4.10`, `E4.11`, `F1.01`, `F1.02`, `F1.03`, `F1.04`, `F1.05`, `F1.06`, `F1.07`, `F1.08`, `F1.09`, `F1.10`, `F1.11`, `F2.01`, `F2.03`, `F2.04`, `F2.05`, `F2.06`, `F2.08`, `F2.09`, `I3.06`, `I4.01`, `I4.02`, `I4.03`, `I4.04`, `I4.05`, `I4.06`, `I4.07`, `I4.08`, `I4.09`, `I4.10`, `I4.11`, `I4.12`

### `W8` — Evaluation, Rubrics, Multi-Evaluator, Moderation & Grade Lock (Wave 3, 36 rows)
- **Depends on:** W0, W5, W6 · **Test DB:** `lh_w8` · **Migrations:** `20261227000900..20261227000999`
- **File ownership:** Opt-in partial/negative for `msq`/`nat`, keyword scoring, structured rubric criteria/levels, evaluator assignment, blind server-enforced tokens, second eval, reconciliation, moderation/approval, re-eval requests, adjustments w/ reason, grade lock, code complexity estimator, project/practical/viva scorecards, pending-eval SLA queue. `apps/campus-api/src/routes/evaluation.ts`, `apps/campus/src/pages/Evaluation*.tsx`.
- **IDs (36):** `A2.09`, `A4.07`, `A4.08`, `G9.02`, `G9.03`, `G9.04`, `G9.05`, `H1.01`, `H1.02`, `H1.03`, `H1.04`, `H1.05`, `H1.06`, `H1.07`, `H1.08`, `H1.09`, `H1.10`, `H1.11`, `H1.12`, `H1.13`, `H1.14`, `H1.15`, `H2.01`, `H2.04`, `H2.05`, `H2.06`, `H2.07`, `H2.08`, `H2.09`, `H2.10`, `H2.12`, `H2.13`, `H2.14`, `H2.18`, `I3.09`, `I6.03`

### `W9` — Results, Academic Grading Scale, Marksheets & Objections (Wave 3, 27 rows)
- **Depends on:** W0, W1, W8 · **Test DB:** `lh_w9` · **Migrations:** `20261227001000..20261227001099`
- **File ownership:** Grade scales, grade points, credits, SGPA/CGPA/GPA, semester aggregation, subject/class/batch/dept/semester results, CIA totals, rank/percentile/toppers/backlogs/absentees/withheld, scheduled auto-publish, marksheets (PDF/Excel/CSV), provisional/final answer keys, key amendments table (preserving S1 immutability), student objections & committee review, rescoring. `apps/campus-api/src/routes/results.ts`, `apps/campus/src/pages/Results*.tsx`.
- **IDs (27):** `H3.01`, `H3.02`, `H3.03`, `H3.04`, `H3.05`, `H3.06`, `H3.07`, `H3.08`, `H3.09`, `H3.10`, `H3.11`, `H3.12`, `H3.13`, `H3.14`, `H3.15`, `H3.16`, `H4.01`, `H4.02`, `H4.03`, `H4.06`, `H4.07`, `H4.08`, `H5.01`, `H5.02`, `H5.03`, `H5.04`, `M1.02`

### `W10` — Security, Incidents, Appeals & Internal Similarity Jobs (Wave 3, 51 rows)
- **Depends on:** W0, W6, W7 · **Test DB:** `lh_w10` · **Migrations:** `20261227001100..20261227001199`
- **File ownership:** Browser signal expansions (multi-display heuristics, dev-tools, session binding), unified incidents ledger (`risk_score`, `confidence`, `source`, appeals + history), false-positive workflow, invigilator interventions/room-scan-request/chat/escalation, consent disclosure fix, BullMQ internal AST code similarity + cross-batch/timing correlation + written text/duplicate similarity (NO external corpus). `apps/campus-api/src/routes/security.ts`, `apps/campus/src/pages/Security*.tsx`.
- **IDs (51):** `F3.01`, `F3.02`, `G1.01`, `G1.02`, `G1.03`, `G1.04`, `G1.06`, `G1.07`, `G1.08`, `G1.09`, `G1.11`, `G1.14`, `G2.12`, `G2.18`, `G3.01`, `G3.03`, `G4.11`, `G5.04`, `G5.05`, `G5.06`, `G5.07`, `G5.08`, `G5.10`, `G5.11`, `G5.13`, `G5.14`, `G5.15`, `G6.01`, `G6.02`, `G6.04`, `G6.05`, `G6.06`, `G6.07`, `G6.08`, `G7.01`, `G7.02`, `G7.06`, `G7.07`, `G8.01`, `G8.02`, `G8.03`, `G8.04`, `G8.05`, `G8.06`, `G8.07`, `G8.08`, `G8.09`, `G8.10`, `G8.11`, `G8.12`, `G8.13`

### `W11` — Analytics, CO/PO Attainment, Psychometrics & Dashboards (Wave 4, 44 rows)
- **Depends on:** W0, W1, W8, W9 · **Test DB:** `lh_w11` · **Migrations:** `20261227001200..20261227001299`
- **File ownership:** Lifetime question stats & psychometrics (difficulty, discrimination, facility, distractor, response time, omission, KR-20/alpha), CO/PO attainment, remedial test scheduling, attendance correlation, progression & accreditation reports, faculty activity metrics, cross-dept/semester/institution comparisons, Campus/Admin dashboards. `apps/campus-api/src/routes/analyticsV2.ts`, `apps/campus/src/pages/Analytics*.tsx`.
- **IDs (44):** `A5.01`, `A5.02`, `A5.03`, `A5.04`, `A5.05`, `A5.06`, `A5.07`, `A5.08`, `C2.05`, `C2.06`, `C2.07`, `E4.12`, `I3.12`, `I3.13`, `I6.01`, `I6.02`, `I6.04`, `J1.03`, `J1.04`, `J1.05`, `J1.06`, `J1.07`, `J1.08`, `J1.09`, `J1.10`, `J1.11`, `J2.02`, `J2.04`, `J2.06`, `J3.01`, `J3.02`, `J3.04`, `J3.05`, `J3.06`, `J3.07`, `J3.08`, `J3.10`, `J4.01`, `J4.02`, `J4.03`, `J4.04`, `J4.05`, `J4.06`, `J4.07`

### `W12` — Placement Templates, Drives, Interviews & Readiness (Wave 4, 45 rows)
- **Depends on:** W0, W3, W5, W11 · **Test DB:** `lh_w12` · **Migrations:** `20261227001300..20261227001399`
- **File ownership:** Original company-style templates (never presented as official!), aptitude/reasoning/verbal/DI/CS/coding/SQL-theory/communication/interview sections, multi-round drives, registration, shortlisting, interview scheduling/outcomes, placement history, employer reports, Excel/PDF exports, student readiness profile linked to courses/practice. `apps/campus-api/src/routes/placementV2.ts`, `apps/campus/src/pages/Placement*.tsx`.
- **IDs (45):** `A3.01`, `A3.02`, `A3.03`, `A3.04`, `A3.05`, `A3.06`, `A3.07`, `A3.08`, `K1.01`, `K1.02`, `K1.03`, `K1.04`, `K1.05`, `K1.06`, `K1.07`, `K1.08`, `K2.01`, `K2.02`, `K2.03`, `K2.04`, `K2.05`, `K2.07`, `K2.08`, `K2.09`, `K2.11`, `K2.12`, `K3.01`, `K3.02`, `K3.03`, `K3.04`, `K3.05`, `K3.06`, `K3.07`, `K3.08`, `K3.09`, `K3.11`, `K4.01`, `K4.02`, `K4.03`, `K4.04`, `K4.05`, `K4.06`, `K4.07`, `K4.08`, `K4.09`

### `W13` — Notifications, Announcements, Reminders & Email Worker (Wave 4, 14 rows)
- **Depends on:** W0, W7, W9 · **Test DB:** `lh_w13` · **Migrations:** `20261227001400..20261227001499`
- **File ownership:** Campus in-app inbox bell, college announcements, reminders (exam/start/schedule/admit/submit/result/reeval), preferences, history, real bulk fanout (replacing 501/fake 0), scheduled queue, BullMQ Resend email worker retry. `apps/campus-api/src/routes/notificationsV2.ts`, `apps/campus/src/pages/Notifications.tsx`, `apps/api/src/workers/email.worker.ts`.
- **IDs (14):** `I5.01`, `I5.02`, `I5.03`, `I5.04`, `I5.05`, `I5.06`, `I5.08`, `L3.01`, `L3.02`, `L3.03`, `L3.04`, `L3.05`, `L3.06`, `M1.05`

### `W14` — Compliance, Governance, Integrations & API Platform (Wave 4, 32 rows)
- **Depends on:** W0, W10, W13 · **Test DB:** `lh_w14` · **Migrations:** `20261227001500..20261227001599`
- **File ownership:** College API keys, outbound webhooks + retry queue, Excel `.xlsx` import/export, branding, OpenAPI docs, versioning policy, evidence-access logging, immutable consent ledger, institutional data export/deletion, privacy incident register, DPDP Act 2023 checklist, structured logging, queue monitor, load-test script & a11y audit. `apps/campus-api/src/routes/{integrations,compliance}.ts`, `apps/campus/src/pages/{Integrations,Compliance}.tsx`.
- **IDs (32):** `F3.03`, `F3.04`, `L1.05`, `L1.06`, `L1.08`, `L1.09`, `L2.01`, `L2.02`, `L2.03`, `L2.04`, `L2.05`, `L2.06`, `L2.07`, `L2.08`, `L2.09`, `L2.10`, `L2.11`, `M1.01`, `M1.11`, `M1.12`, `M1.13`, `M1.15`, `N1.07`, `N1.08`, `N1.15`, `N3.07`, `N3.10`, `N3.14`, `N4.02`, `N4.03`, `N4.04`, `N4.05`

### `Blocked` — External / Native / Paid Service Items (Owner Decision Required) (Deferred, 86 rows)
- **Depends on:** Owner decision · **Test DB:** `N/A` · **Migrations:** `N/A`
- **File ownership:** No code fakes or stub claims. See Owner Decisions table below.
- **IDs (86):** `A2.03`, `A4.02`, `A4.03`, `A4.04`, `A4.05`, `B2.04`, `B2.05`, `B2.06`, `B2.09`, `B2.10`, `B2.11`, `B2.12`, `B3.05`, `B3.06`, `B3.08`, `B3.09`, `B3.10`, `B4.08`, `B5.03`, `B5.04`, `C1.13`, `C1.14`, `C1.16`, `G2.01`, `G2.02`, `G2.03`, `G2.04`, `G2.05`, `G2.06`, `G2.07`, `G2.08`, `G2.09`, `G2.10`, `G2.11`, `G2.13`, `G2.14`, `G2.15`, `G2.16`, `G2.17`, `G2.19`, `G2.20`, `G3.02`, `G3.04`, `G3.05`, `G3.06`, `G3.07`, `G3.08`, `G3.09`, `G3.10`, `G3.11`, `G4.01`, `G4.02`, `G4.03`, `G4.04`, `G4.05`, `G4.06`, `G4.07`, `G4.08`, `G4.09`, `G4.10`, `G5.02`, `G5.09`, `G7.03`, `G7.04`, `G7.05`, `H2.15`, `H2.16`, `H2.17`, `H4.04`, `H4.05`, `I5.09`, `I5.10`, `L1.01`, `L1.02`, `L1.03`, `L1.04`, `L1.07`, `M1.03`, `M1.06`, `M1.07`, `M1.08`, `M1.09`, `M1.10`, `N3.08`, `N3.11`, `N3.12`

## Blocked Items — Owner Decisions Required (Do Not Fake)

| Group | Rows | What We Need From You | Cost / Account Implications | Recommendation |
|---|---:|---|---|---|
| `EXT-NATIVE-SEB` (Native/locked-down client & Safe Exam Browser) | 15 (`G3.04`, `G3.05`, `G3.06`, `G3.07`, `G3.08`, `G3.09`, `G4.01`, `G4.02`, `G4.03`, `G4.04` (+5 more)) | Decision to adopt Safe Exam Browser (SEB) vs build a signed Electron/Tauri desktop client; Windows/macOS code-signing certs. | SEB is open-source (free; ops/support cost). Custom signed client: ~$300–600/yr code signing + high maintenance. | Adopt SEB config export + Browser Exam Key verification first; defer custom desktop client. |
| `EXT-AV-STREAM` (Live webcam/screen streaming & room scan (WebRTC)) | 7 (`A4.04`, `B2.11`, `G3.02`, `G3.11`, `G5.02`, `G5.09`, `N3.08`) | Choice of SFU/relay provider (LiveKit Cloud, Agora, Daily, or self-hosted LiveKit/coturn) + DPA + bandwidth budget. | Metered per participant-minute (~$0.002–0.004/min) or VPS hosting + TURN egress. | Keep consent + periodic snapshot capture as default; defer live WebRTC until a college signs up for live invigilation. |
| `EXT-FACE-AUDIO-ML` (Face verification, gaze/head-pose & audio/speech ML) | 16 (`G2.01`, `G2.02`, `G2.03`, `G2.04`, `G2.05`, `G2.06`, `G2.07`, `G2.08`, `G2.09`, `G2.10` (+6 more)) | Vendor approval (AWS Rekognition, Azure Face, or local open-weight models) + DPDP biometric consent/legal sign-off + human-review policy. | Cloud ML ~$1/1,000 face comparisons; client-side ML has accuracy/low-end-device trade-offs. | Defer automated biometrics; build human-review queue & photo-verification workflow without claiming automated verdicts. |
| `EXT-OBJECT-STORAGE` (Object storage for question media, PDF/file/audio/video submissions & recordings) | 18 (`A4.02`, `A4.03`, `A4.05`, `B2.04`, `B2.05`, `B2.06`, `B2.09`, `B2.10`, `B2.12`, `B4.08` (+8 more)) | Bucket choice (Supabase Storage, Cloudflare R2, or S3), size limits, signed-URL TTL, retention policy, and credentials. | R2/S3 ~$0.015–0.023/GB-month + egress (R2 zero egress). Supabase Storage billed by plan quota. | Use Supabase Storage private buckets behind signed URLs for MVP (matches notebooks pattern) or R2 for video recordings. |
| `EXT-AI-PROVIDER` (AI provider usage & budget (question drafts, rubrics, grading/incident summaries)) | 5 (`G2.20`, `H2.15`, `H2.16`, `H2.17`, `M1.10`) | Approved provider/model, monthly token cap, DPA/no-training guarantee, and policy keeping AI strictly advisory for humans. | Usage-based LLM API spend; rate-limited per college. | Defer live AI calls behind module.ai; keep existing OpenRouter dev test scripts untouched. |
| `EXT-SMS` (SMS gateway (MSG91)) | 2 (`I5.10`, `M1.06`) | MSG91 account, DLT entity/template registration (India TRAI), sender ID, and budget. | ~₹0.15–0.25/SMS + DLT registration fee. | Defer SMS; use in-app + Resend email notifications first. |
| `EXT-WHATSAPP` (WhatsApp Business Cloud API (Meta)) | 2 (`I5.09`, `M1.07`) | Meta Business verification, approved message templates, production phone number, and webhook secrets. | Meta per-conversation pricing. | Keep webhook fail-closed & fix broken DB queries in W0; defer live sending until templates are approved. |
| `EXT-PAYMENTS` (Payments for objection fees (Razorpay)) | 1 (`H4.05`) | Decision on whether objection fees are enabled, fee/refund policy, GST invoicing rules, and college payout handling. | ~2% + GST Razorpay fee per transaction. | Keep objection workflow free/manual-fee-flag first; wire Razorpay only if colleges request paid objections. |
| `EXT-SSO` (Enterprise SSO (SAML / OIDC / Google Workspace)) | 1 (`L1.04`) | Target college IdP (Azure AD, Google, Okta), Supabase Auth Pro SSO enablement, and domain verification. | Supabase Auth SSO add-on / plan cost per SAML provider. | Defer until an enterprise college mandates SSO. |
| `EXT-LMS-ERP` (External LMS / ERP / SIS / LTI 1.3 integrations) | 5 (`G4.10`, `L1.01`, `L1.02`, `L1.03`, `L1.07`) | Partner system specs (Moodle, Canvas, SAP, custom ERP), sandbox accounts, and LTI tool registration keys. | Partner licensing/integration effort; per-college adapter work. | Ship generic REST API keys, CSV/Excel import/export, and signed outbound webhooks first (W14). |
| `EXT-PLAG-CORPUS` (External web/academic plagiarism corpus & AI-writing detector) | 3 (`G7.03`, `G7.04`, `G7.05`) | Vendor decision (Turnitin, Copyleaks, iThenticate) + privacy/DPA sign-off. Note: AI-writing scores are never conclusive. | Per-document/per-seat annual licensing (typically high). | Build internal cross-student/historical code (AST) and text similarity (W10) with zero external corpus; defer Turnitin/Copyleaks. |
| `EXT-SANDBOXES` (Extra execution sandboxes (SQL, schema DDL, API/HTTP, Git, Linux terminal, Judge0 prod cluster)) | 8 (`A2.03`, `B3.05`, `B3.06`, `B3.08`, `B3.09`, `B3.10`, `B5.04`, `M1.03`) | Provisioned Judge0 CE host (prod credentials/VPC) + decision on isolated container/WASM runners for SQL/Git/Linux/API grading. | Self-hosted VPS/K8s cluster (~$40–200+/mo depending on concurrency) or managed runner API. | Keep local/Judge0 adapter + queue ready (W6); defer SQL/API/Git/Linux container sandboxes until infra is provisioned. |
| `EXT-IDV` (External identity verification (Aadhaar/PAN/DigiLocker/ID-card OCR)) | 1 (`M1.09`) | Licensed KYC/IDV vendor + legal review under DPDP Act 2023. | Per-verification fee + compliance overhead. | Use manual invigilator ID check against enrolled profile/roll number. |
| `EXT-INFRA-OPS` (Managed production backup/DR & external load-testing environment) | 2 (`N3.11`, `N3.12`) | Supabase plan backup/PITR settings, RPO/RTO targets, and staging load-test approval (never run load tests on prod). | Supabase Pro/PITR add-on + temporary load-gen runner. | Document runbooks & local k6/autocannon scripts in W14; owner verifies prod PITR/DR. |
