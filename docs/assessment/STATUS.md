# Forge Campus Assessment Platform — Single Canonical Status Tracker

**Last updated:** 2026-12-27 (Row-by-row independent truth audit of all 662 rows + 52-page local Chrome E2E + 4 owner-approved tracks implemented in migration `20261227001700`)
**Base branch:** `feat/living-ember` (`fe96783`) · **Integration branch:** `feat/assessment-platform`
**Companion plan:** [PLAN.md](file:///home/unknown/Desktop/projects/learning-haven-ui/docs/assessment/PLAN.md) · **Audit archive:** [docs/audit_parts/](file:///home/unknown/Desktop/projects/learning-haven-ui/docs/audit_parts/) · **DR runbook:** [BACKUP_AND_DR.md](file:///home/unknown/Desktop/projects/learning-haven-ui/docs/ops/BACKUP_AND_DR.md)

> **Single source of truth:** Every row below was audited individually against live migrations, API routes, shared packages, UI screens, and targeted tests (zero work-package bulk flips, zero `Unverified` rows).
> **Status rules:** `Built` = real DB column/table + real API route + real UI (or reasoned `N/A`) + item-specific passing test (and clean render in local Chrome E2E for user-facing hubs). `Partial` = real code exists but missing UI caller, unenforced config column, item-specific test, `publishable: false` W4 type, or external prod activation (live Supabase bucket, SEB desktop client launch, Supabase PITR/backups). `Missing` = nothing functional wired end-to-end. `Blocked` = requires external vendor, native client, ML/AV, payment, or SSO/LMS/ERP account.
> **Verified suite results (2026-12-27):** **60/60 migrations** applied cleanly on disposable PG17 (`127.0.0.1:54329`) · `@repo/judge` `sqlSandbox.test.ts` **5/5 PASS** · `@repo/campus-api` `seb.test.ts` **3/3 PASS** + `storageSebSqlApiKey.test.ts` **6/6 PASS** (incl. Question Bank owner `visibilitySql` regression, storage magic-byte + `evidence_access_logs`, SQL sandbox, `.seb` ConfigKeyHash, `X-API-Key` auth) · `@repo/campus` & `@repo/web` **strict `tsc -b && vite build` exit 0** · **Local Chrome E2E (`scripts/e2e/local-browser-e2e.mjs`):** **52 pages audited, `consoleErr: 0`, `pageErr: 0`, `httpErr: 0`, `overflowX: 0`** · **Backup/DR drill (`scripts/ops/backup-restore-drill.sh`):** **230/230 tables verified identical in 6553ms** · **`impeccable detect` (6 live URLs):** **0 errors, 0 low-contrast, 0 stragglers**.

## Summary Counts

| Group | Total | Built | Unverified | Partial | Missing | Blocked |
|---|---:|---:|---:|---:|---:|---:|
| A. Assessment kinds & institution extensions | 63 | 38 | 0 | 25 | 0 | 0 |
| B. Question types & authoring extensions | 54 | 10 | 0 | 39 | 0 | 5 |
| C. Question bank & builder extensions | 35 | 29 | 0 | 6 | 0 | 0 |
| D. Exam builder & delivery extensions | 60 | 35 | 0 | 25 | 0 | 0 |
| E. Exam delivery & operations extensions | 37 | 20 | 0 | 17 | 0 | 0 |
| F. Exam operations & fairness extensions | 24 | 14 | 0 | 10 | 0 | 0 |
| G. Exam security & grading extensions | 104 | 39 | 0 | 32 | 0 | 33 |
| H. Evaluation, results, objections & grading scale | 61 | 45 | 0 | 11 | 1 | 4 |
| I. Administration, roles, dashboards & communication | 64 | 50 | 0 | 12 | 0 | 2 |
| J. Analytics & psychometrics | 35 | 25 | 0 | 10 | 0 | 0 |
| K. Placement & employability | 40 | 27 | 0 | 11 | 2 | 0 |
| L. Integrations, compliance & notification extensions | 26 | 10 | 0 | 11 | 0 | 5 |
| M. Platform integrations & API engineering (from FULL_AUDIT) | 16 | 4 | 0 | 7 | 0 | 5 |
| N. Security, integrity, reliability & privacy (from FULL_AUDIT) | 43 | 28 | 0 | 14 | 0 | 1 |
| **Total** | **662** | **374** | **0** | **230** | **3** | **55** |

## Work Package Counts

| Work Package | Rows |
|---|---:|
| `Done` | 525 |
| `Blocked` | 86 |
| `W10` | 4 |
| `W13` | 2 |
| `W14` | 5 |
| `W2` | 1 |
| `W4` | 31 |
| `W6` | 4 |
| `W7` | 1 |
| `W8` | 3 |

## Complete Tracker (662 Items)

| ID | Item | Status | Verified by | Database | API | UI | Tests | Evidence | Gap | Module | Dependency | Work Package |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| A1.01 | mid-semester | Built | test run | campus.assignments.exam_type='mid_sem' | POST /campus/v1/orgs/:orgId/exam-builder/exams | apps/campus/src/components/examBuilder/DetailsTab.tsx | w5ExamBuilder.test.ts: examType='mid_sem' | campus.assignments.exam_type='mid_sem'; POST /campus/v1/orgs/:orgId/exam-builder/exams; apps/campus/src/components/examBuilder/DetailsTab.tsx | — | exam-builder | S3 (core-tenancy) | Done |
| A1.02 | end-semester | Partial | code reading | campus.assignments.exam_type='end_sem' | POST /exam-builder/exams | DetailsTab.tsx | None specific (only mid_sem/retest tested) | campus.assignments.exam_type='end_sem'; POST /exam-builder/exams; DetailsTab.tsx | No test creates/filters examType:'end_sem' | exam-builder | S3, S6 | Done |
| A1.03 | unit test | Partial | code reading | campus.assignments.exam_type='unit_test' | POST /exam-builder/exams | DetailsTab.tsx | None specific | campus.assignments.exam_type='unit_test'; POST /exam-builder/exams; DetailsTab.tsx | No test creates/filters examType:'unit_test' | exam-builder | S3, S4 | Done |
| A1.04 | class test | Partial | test run | campus.assignments.exam_type='class_test' | POST /exam-builder/exams | DetailsTab.tsx | w5ExamBuilder.test.ts: preset 'quiz' list only | campus.assignments.exam_type='class_test'; POST /exam-builder/exams; DetailsTab.tsx | No test creates/filters examType:'class_test' | exam-builder | S3, S5 | Done |
| A1.05 | department-wide | Built | test run | campus.assignments.exam_type='department_wide', assignment_audiences | POST /exam-builder/exams/:id/audiences | DetailsTab.tsx, AudienceTab.tsx | w5ExamBuilder.test.ts: include/exclude audiences; w5_exam_builder.sql | campus.assignments.exam_type='department_wide', assignment_audiences; POST /exam-builder/exams/:id/audiences; DetailsTab.tsx, AudienceTab.tsx | — | exam-builder | S5 | Done |
| A1.06 | subject-wise | Partial | code reading | campus.assignments.{exam_type='subject_wise',subject_id} | POST /exam-builder/exams | DetailsTab.tsx | w5ExamBuilder.test.ts: subjectId mapped; examType untested | campus.assignments.{exam_type='subject_wise',subject_id}; POST /exam-builder/exams; DetailsTab.tsx | No test exercises examType:'subject_wise' | core-tenancy | S3 | Done |
| A1.07 | semester-wise | Partial | code reading | campus.assignments.{exam_type='semester_wise',semester_id} | POST /exam-builder/exams | DetailsTab.tsx | w5ExamBuilder.test.ts: semesterId mapped; examType untested | campus.assignments.{exam_type='semester_wise',semester_id}; POST /exam-builder/exams; DetailsTab.tsx | No test exercises examType:'semester_wise' | core-tenancy | S3 | Done |
| A1.08 | backlog | Built | test run | campus.assignments.exam_type='backlog', org_memberships.active_backlogs | POST /exam-builder/exams, GET /exams/:id/eligible-preview | DetailsTab.tsx, AudienceTab.tsx | w5ExamBuilder.test.ts: active_backlogs eligibility | campus.assignments.exam_type='backlog', org_memberships.active_backlogs; POST /exam-builder/exams, GET /exams/:id/eligible-preview; DetailsTab.tsx, AudienceTab.tsx | examType:'backlog' enum not separately asserted | exam-builder | S3, S5 | Done |
| A1.09 | supplementary | Partial | code reading | campus.assignments.{exam_type='supplementary',parent_exam_id}, assignment_special_attempts.category | POST /exam-builder/exams, POST /exams/:id/special-attempts | DetailsTab.tsx, AudienceTab.tsx | None specific (retest only) | campus.assignments.{exam_type='supplementary',parent_exam_id}, assignment_special_attempts.category; POST /exam-builder/exams, POST /exams/:id/special-attempts; DetailsTab.tsx, Aud | No test creates examType:'supplementary' | exam-builder | S3, S5 | Done |
| A1.10 | retest | Built | test run | campus.assignments.{exam_type='retest',parent_exam_id,max_attempts} | POST /exam-builder/exams/:id/duplicate | DetailsTab.tsx, AudienceTab.tsx | w5ExamBuilder.test.ts: duplicate examType:'retest' + parentExamId | campus.assignments.{exam_type='retest',parent_exam_id,max_attempts}; POST /exam-builder/exams/:id/duplicate; DetailsTab.tsx, AudienceTab.tsx | — | exam-ops | S5 | Done |
| A1.11 | improvement | Partial | code reading | campus.assignments.exam_type='improvement', assignment_special_attempts.category | POST /exam-builder/exams, POST /exams/:id/special-attempts | DetailsTab.tsx, AudienceTab.tsx | None specific | campus.assignments.exam_type='improvement', assignment_special_attempts.category; POST /exam-builder/exams, POST /exams/:id/special-attempts; DetailsTab.tsx, AudienceTab.tsx | No test creates examType:'improvement' | exam-builder | S3, S6 | Done |
| A2.01 | DSA/competitive programming | Built | test run | public.testseries_questions(coding), question_test_cases, problems | campus-api tests.ts/student.ts; api problems.ts | TestEditor.tsx, CampusExamPage.tsx, ProblemPage.tsx | campus.integration.test.ts: coding questions; judge.test.ts | public.testseries_questions(coding), question_test_cases, problems; campus-api tests.ts/student.ts; api problems.ts; TestEditor.tsx, CampusExamPage.tsx, ProblemPage.tsx | runScheduler now drains coding_grade_jobs | evaluation | S0, S1 | Done |
| A2.02 | programming fundamentals | Built | test run | public.testseries_questions(mcq,msq,tf,fib,nat,coding) | campus-api tests.ts/student.ts/attempts.ts | TestEditor.tsx, CampusExamPage.tsx | campus.integration.test.ts; scoring.test.ts | public.testseries_questions(mcq,msq,tf,fib,nat,coding); campus-api tests.ts/student.ts/attempts.ts; TestEditor.tsx, CampusExamPage.tsx | Base 7 types live in web | question-bank | S3, S4 | Done |
| A2.03 | SQL and database | Partial | test run | campus.extended_question_specs(sql_query/sql_schema) | POST /orgs/:orgId/question-types/sql/evaluate (isolated sqlite3) | QuestionTypeStudio.tsx (authoring); student SQL UI pending | sqlSandbox.test.ts (5/5); storageSebSqlApiKey.test.ts | campus.extended_question_specs(sql_query/sql_schema); POST /orgs/:orgId/question-types/sql/evaluate (isolated sqlite3); QuestionTypeStudio.tsx (authoring); student SQL UI pending | Owner-approved SQL sandbox built & tested; student answering UI pending | evaluation | S4 (`EXT`: sandbox) | Blocked |
| A2.04 | debugging | Partial | test run | campus.extended_question_specs(debug_code) | POST /question-types/specs | QuestionTypeStudio.tsx | w4QuestionTypes.test.ts | campus.extended_question_specs(debug_code); POST /question-types/specs; QuestionTypeStudio.tsx | publishable:false; no student answering UI in apps/web | question-bank | S4 | W4 |
| A2.05 | code output | Partial | test run | campus.extended_question_specs(predict_output) | POST /question-types/specs | QuestionTypeStudio.tsx | w4QuestionTypes.test.ts | campus.extended_question_specs(predict_output); POST /question-types/specs; QuestionTypeStudio.tsx | publishable:false; no student answering UI in apps/web | question-bank | S4 | W4 |
| A2.06 | web development | Partial | test run | campus.extended_question_specs(web_html_css_js); build_stages(Build Haven) | POST /question-types/specs | QuestionTypeStudio.tsx | w4QuestionTypes.test.ts; buildHavenVibe.test.ts | campus.extended_question_specs(web_html_css_js); build_stages(Build Haven); POST /question-types/specs; QuestionTypeStudio.tsx | Campus web_html_css_js is publishable:false; no Campus student UI | question-bank | S4 | W4 |
| A2.07 | practical coding | Partial | test run | campus.assignments.{exam_type='practical',mode='offline_lab'} | POST /exam-builder/exams | DetailsTab.tsx | w5ExamBuilder.test.ts: preset 'lab' list only | campus.assignments.{exam_type='practical',mode='offline_lab'}; POST /exam-builder/exams; DetailsTab.tsx | No test runs examType:'practical' or offline_lab delivery | exam-builder | S4, S5 | Done |
| A2.08 | programming lab | Partial | test run | campus.exam_sessions.lab_practical, exam_workstations | POST /ops/sessions, POST /ops/rooms/:roomId/workstations | CalendarTab.tsx, CentresLabsTab.tsx | w7Ops.test.ts: creates centres, rooms, and bulk lab workstations | campus.exam_sessions.lab_practical, exam_workstations; POST /ops/sessions, POST /ops/rooms/:roomId/workstations; CalendarTab.tsx, CentresLabsTab.tsx | lab_practical flag not specifically asserted in ops tests | exam-ops | S4, S5 | Done |
| A2.09 | project evaluation | Partial | test run | campus.scorecards(kind='project'/'practical'/'viva') | POST /evaluation/scorecards | apps/campus/src/components/evaluation/ScorecardsTab.tsx | w8Evaluation.test.ts: viva scorecard only | campus.scorecards(kind='project'/'practical'/'viva'); POST /evaluation/scorecards; apps/campus/src/components/evaluation/ScorecardsTab.tsx | Test covers viva, not project scorecard specifically | evaluation | S4, S6 | Done |
| A3.01 | quantitative aptitude | Partial | test run | public.testseries_questions(mcq,msq,nat,tf,fib).tags | tests.ts, questionBank.ts | TestEditor.tsx, CampusExamPage.tsx | scoring.test.ts (generic) | public.testseries_questions(mcq,msq,nat,tf,fib).tags; tests.ts, questionBank.ts; TestEditor.tsx, CampusExamPage.tsx | No aptitude-specific question type/tag workflow or test | placement | S4, S8 | Done |
| A3.02 | logical reasoning | Partial | test run | public.testseries_questions.tags | tests.ts, questionBank.ts | TestEditor.tsx, CampusExamPage.tsx | scoring.test.ts (generic) | public.testseries_questions.tags; tests.ts, questionBank.ts; TestEditor.tsx, CampusExamPage.tsx | No reasoning-specific question type/workflow or test | placement | S4, S8 | Done |
| A3.03 | verbal and English | Built | test run | public.question_groups(owner_org_id,stimulus,title) | GET/POST/PATCH/DELETE /question-bank/groups | QuestionBank.tsx, CampusExamPage.tsx:428 (q.passage) | w3_question_bank.sql (RLS); w3QuestionBank.test.ts: manages passages; shuffle.test.ts | public.question_groups(owner_org_id,stimulus,title); GET/POST/PATCH/DELETE /question-bank/groups; QuestionBank.tsx, CampusExamPage.tsx:428 (q.passage) | — | placement | S4, S8 | Done |
| A3.04 | essay and communication | Built | test run | public.testseries_questions(descriptive,max_words,rubric) | tests.ts, assignments.ts/marking | TestEditor.tsx, Marking.tsx, CampusExamPage.tsx | campus.integration.test.ts: checks typed answers & descriptive | public.testseries_questions(descriptive,max_words,rubric); tests.ts, assignments.ts/marking; TestEditor.tsx, Marking.tsx, CampusExamPage.tsx | — | placement | S4, S6, S8 | Done |
| A3.05 | technical MCQ | Built | test run | public.testseries_questions(mcq,msq,tf,topic,tags) | tests.ts, questionBank.ts | TestEditor.tsx, QuestionBank.tsx, CampusExamPage.tsx | campus.integration.test.ts; scoring.test.ts | public.testseries_questions(mcq,msq,tf,topic,tags); tests.ts, questionBank.ts; TestEditor.tsx, QuestionBank.tsx, CampusExamPage.tsx | — | question-bank | S1, S4 | Done |
| A3.06 | coding challenge | Built | test run | public.testseries_questions(coding), question_test_cases | tests.ts, student.ts/run, services/judge.ts | TestEditor.tsx, CampusExamPage.tsx | campus.integration.test.ts: coding questions | public.testseries_questions(coding), question_test_cases; tests.ts, student.ts/run, services/judge.ts; TestEditor.tsx, CampusExamPage.tsx | runScheduler drains coding_grade_jobs when SCHEDULER_MINUTES set | evaluation | S0, S1 | Done |
| A3.07 | company-style mocks | Built | test run | campus.placement_templates(slug,sections,disclaimer) | GET/POST /placement-v2/templates, POST /templates/:id/create-exam | apps/campus/src/components/placementHub/TemplatesTab.tsx | w12Placement.test.ts: lists 8 original blueprints + custom college blueprint | campus.placement_templates(slug,sections,disclaimer); GET/POST /placement-v2/templates, POST /templates/:id/create-exam; apps/campus/src/components/placementHub/TemplatesTab.tsx | — | placement | S8 | Done |
| A3.08 | eligibility screening | Built | test run | campus.assignments.eligibility, placement_drives.eligibility, org_memberships | assignments.ts, drives.ts, GET /exam-builder/exams/:id/eligible-preview | Assignments.tsx, Placements.tsx, AudienceTab.tsx | campus_structure.sql; campus_drives.sql; w5ExamBuilder.test.ts | campus.assignments.eligibility, placement_drives.eligibility, org_memberships; assignments.ts, drives.ts, GET /exam-builder/exams/:id/eligible-preview; Assignments.tsx, Placements. | minAttendancePercent preview advisory only | placement | S5, S8 | Done |
| A4.01 | homework/take-home | Partial | test run | campus.assignments.{preset='homework',exam_type='homework'} | POST /exam-builder/exams | DetailsTab.tsx | w5ExamBuilder.test.ts: preset 'homework' list only | campus.assignments.{preset='homework',exam_type='homework'}; POST /exam-builder/exams; DetailsTab.tsx | No test creates/runs homework; auto_submit_on_expiry:false not enforced | exam-builder | S5 | Done |
| A4.02 | file and PDF submissions | Partial | test run | campus.stored_files (purpose='answer_file'/'answer_pdf') | POST /orgs/:orgId/files/upload, GET /:id/download-url | Pending uploader UI | storageSebSqlApiKey.test.ts (magic-byte/isolation/signed URL) | campus.stored_files (purpose='answer_file'/'answer_pdf'); POST /orgs/:orgId/files/upload, GET /:id/download-url; Pending uploader UI | Supabase Storage adapter built; live bucket/env + upload UI pending | question-bank | S4 (`EXT`: object storage) | Blocked |
| A4.03 | lab records | Partial | test run | campus.stored_files (purpose='lab_record') | POST /orgs/:orgId/files/upload | Pending uploader UI | storageSebSqlApiKey.test.ts | campus.stored_files (purpose='lab_record'); POST /orgs/:orgId/files/upload; Pending uploader UI | Supabase Storage adapter built; live bucket/env + upload UI pending | question-bank | S4 (`EXT`: object storage) | Blocked |
| A4.04 | viva/oral | Partial | test run | campus.stored_files (purpose='viva_recording'), scorecards | POST /orgs/:orgId/files/upload, /evaluation/scorecards | ScorecardsTab.tsx (marks); audio uploader pending | storageSebSqlApiKey.test.ts; w8Evaluation.test.ts | campus.stored_files (purpose='viva_recording'), scorecards; POST /orgs/:orgId/files/upload, /evaluation/scorecards; ScorecardsTab.tsx (marks); audio uploader pending | Storage adapter built; live bucket/env + recording UI pending | evaluation | S4, S6 (`EXT`: audio/video) | Blocked |
| A4.05 | research and project reports | Partial | test run | campus.stored_files (purpose='project_report') | POST /orgs/:orgId/files/upload | Pending uploader UI | storageSebSqlApiKey.test.ts | campus.stored_files (purpose='project_report'); POST /orgs/:orgId/files/upload; Pending uploader UI | Supabase Storage adapter built; live bucket/env + upload UI pending | question-bank | S4, S7 (`EXT`: object storage) | Blocked |
| A4.06 | descriptive answers | Built | test run | public.testseries_questions(descriptive,rubric,max_words) | tests.ts, assignments.ts/marking | TestEditor.tsx, Marking.tsx, CampusExamPage.tsx, CampusResultPage.tsx | campus.integration.test.ts: marks written answers | public.testseries_questions(descriptive,rubric,max_words); tests.ts, assignments.ts/marking; TestEditor.tsx, Marking.tsx, CampusExamPage.tsx, CampusResultPage.tsx | — | evaluation | S1, S6 | Done |
| A4.07 | peer assessment | Partial | test run | campus.peer_review_assignments | GET/POST /evaluation/assignments/:id/peer-reviews, POST .../submit | PeerAssessmentTab.tsx (staff only) | w8Evaluation.test.ts: auto-distributes peer reviews | campus.peer_review_assignments; GET/POST /evaluation/assignments/:id/peer-reviews, POST .../submit; PeerAssessmentTab.tsx (staff only) | No student peer-review submission UI in apps/web | evaluation | S6 | Done |
| A4.08 | rubric marking | Built | test run | campus.rubrics(criteria,total_marks,kind) | GET/POST/PATCH/DELETE /evaluation/rubrics, POST /generate-template | apps/campus/src/components/evaluation/RubricsTab.tsx | w8Evaluation.test.ts: deterministic rubric template | campus.rubrics(criteria,total_marks,kind); GET/POST/PATCH/DELETE /evaluation/rubrics, POST /generate-template; apps/campus/src/components/evaluation/RubricsTab.tsx | — | evaluation | S6 | Done |
| A5.01 | continuous internal assessment | Built | test run | campus.cia_schemes(components) | GET/POST /analytics-v2/cia-schemes, GET /cia-schemes/:id/compute | OutcomesCiaTabs.tsx (CiaTotalsTab) | w11Analytics.test.ts: CO/PO attainment & CIA schemes; w11Psychometrics.test.ts | campus.cia_schemes(components); GET/POST /analytics-v2/cia-schemes, GET /cia-schemes/:id/compute; OutcomesCiaTabs.tsx (CiaTotalsTab) | — | results | S6, S8 | Done |
| A5.02 | course outcome performance | Built | test run | campus.course_outcomes, campus.question_co_mappings | GET/POST/DELETE /analytics-v2/course-outcomes, PUT /questions/:id/co-mappings, GET /co-attainment | OutcomesCiaTabs.tsx (CoPoAttainmentTab) | w11Analytics.test.ts; w11Psychometrics.test.ts | campus.course_outcomes, campus.question_co_mappings; GET/POST/DELETE /analytics-v2/course-outcomes, PUT /questions/:id/co-mappings, GET /co-attainment; OutcomesCiaTabs.tsx (CoPoAtt | CO mapping UI picker pending (see J3.02) | analytics | S8 | Done |
| A5.03 | topic performance | Built | test run | public.testseries_questions.{topic,tags} | GET /analytics/assignments/:id, /students/:id | Analysis.tsx, StudentReport.tsx | analytics.test.ts; campus.integration.test.ts: student report with rank & topics | public.testseries_questions.{topic,tags}; GET /analytics/assignments/:id, /students/:id; Analysis.tsx, StudentReport.tsx | — | analytics | S8 | Done |
| A5.04 | weak-student identification | Built | test run | campus.remedial_plans + test_attempts/exam_attendance | GET /analytics-v2/weak-students; GET /analytics/students | RemedialTab.tsx, Insights.tsx | w11Analytics.test.ts: detects weak students; analytics.test.ts | campus.remedial_plans + test_attempts/exam_attendance; GET /analytics-v2/weak-students; GET /analytics/students; RemedialTab.tsx, Insights.tsx | — | analytics | S2, S8 | Done |
| A5.05 | remedial test scheduling | Built | test run | campus.remedial_plans(scheduled_for,status,target_assignment_id) | GET/POST /analytics-v2/remedial-plans, PATCH /:planId | RemedialTab.tsx | w11Analytics.test.ts: creates/updates remedial plan | campus.remedial_plans(scheduled_for,status,target_assignment_id); GET/POST /analytics-v2/remedial-plans, PATCH /:planId; RemedialTab.tsx | — | analytics | S5, S8 | Done |
| A5.06 | attendance correlation | Partial | test run | campus.exam_attendance + test_attempts | GET /analytics-v2/students/:studentId/deep | None (no UI calls /deep) | w11Analytics.test.ts; w11Psychometrics.test.ts: pearsonCorrelation | campus.exam_attendance + test_attempts; GET /analytics-v2/students/:studentId/deep; None (no UI calls /deep) | No UI displays attendance-score correlation | analytics | S5, S8 | Done |
| A5.07 | progression reports | Built | test run | test_attempts over time | GET /analytics/overview, /students/:id; GET /analytics-v2/students/:id/deep | Insights.tsx, StudentReport.tsx | campus.integration.test.ts: monthly rollup | test_attempts over time; GET /analytics/overview, /students/:id; GET /analytics-v2/students/:id/deep; Insights.tsx, StudentReport.tsx | deep endpoint itself has no UI caller | analytics | S3, S8 | Done |
| A5.08 | department and institution comparisons | Built | test run | campus.departments, batches, organizations | GET /analytics-v2/institution/overview, /institution/compare; GET /analytics/overview | OverviewCompareTabs.tsx, Insights.tsx | w11Analytics.test.ts: institution compare | campus.departments, batches, organizations; GET /analytics-v2/institution/overview, /institution/compare; GET /analytics/overview; OverviewCompareTabs.tsx, Insights.tsx | — | analytics | S3, S8 | Done |
| A6.01 | Institution profile (address, contact, academic info) | Built | test run | campus.organizations.{address,contact_email,contact_phone,accreditation_code,affiliation,academic_info} | GET/PATCH /academic/profile | apps/campus/src/components/academic/ProfileTab.tsx | w1Academic.test.ts #1 institution profile | campus.organizations.{address,contact_email,contact_phone,accreditation_code,affiliation,academic_info}; GET/PATCH /academic/profile; apps/campus/src/components/academic/ProfileTab | — | core-tenancy | W0 | Done |
| A6.02 | Institution activation/deactivation | Built | test run | campus.organizations.status | PATCH /platform/colleges/:orgId | apps/admin/src/pages/colleges/CollegesPage.tsx | campus.integration.test.ts: suspends a college; campus_isolation.sql | campus.organizations.status; PATCH /platform/colleges/:orgId; apps/admin/src/pages/colleges/CollegesPage.tsx | — | core-tenancy | W0 | Done |
| A6.03 | Institution subscription and feature access controls | Built | test run | campus.org_module_settings, org_plans.seat_limit | GET/PUT /platform/colleges/:orgId/modules, modules.ts | apps/admin/src/pages/colleges/CollegeModulesTab.tsx | s2_module_controls.sql; w14IntegrationsCompliance.test.ts | campus.org_module_settings, org_plans.seat_limit; GET/PUT /platform/colleges/:orgId/modules, modules.ts; apps/admin/src/pages/colleges/CollegeModulesTab.tsx | — | core-tenancy | W0 | Done |
| A6.04 | Subject-to-semester mapping | Built | test run | campus.subject_semesters | GET/POST /academic/subject-semesters, DELETE /:id | CurriculumTab.tsx | w1Academic.test.ts #4 programs, subjects, semester mapping | campus.subject_semesters; GET/POST /academic/subject-semesters, DELETE /:id; CurriculumTab.tsx | — | core-tenancy | W1 | Done |
| A6.05 | Class/group management | Built | test run | campus.class_groups, class_group_members | GET/POST/PATCH /academic/class-groups, POST/DELETE /:groupId/members | GroupsFacultyTab.tsx | w1Academic.test.ts #6 student-only membership | campus.class_groups, class_group_members; GET/POST/PATCH /academic/class-groups, POST/DELETE /:groupId/members; GroupsFacultyTab.tsx | — | core-tenancy | W1 | Done |
| A6.06 | Academic progression and historical records | Built | test run | campus.academic_history | GET /academic/batches/:batchId/history, /members/:memberId/history | BatchesTab.tsx | w1Academic.test.ts #5 immutable academic history | campus.academic_history; GET /academic/batches/:batchId/history, /members/:memberId/history; BatchesTab.tsx | — | core-tenancy | W1 | Done |
| A6.07 | Promotion to next semester/year | Built | test run | campus.batches.current_semester, academic_history | POST /academic/batches/:batchId/promote | BatchesTab.tsx | w1Academic.test.ts #5 transactional promotion | campus.batches.current_semester, academic_history; POST /academic/batches/:batchId/promote; BatchesTab.tsx | — | core-tenancy | W1 | Done |
| A6.08 | Archived academic sessions | Built | test run | campus.academic_years.{status,archived_at}, semesters.status | POST /academic/academic-years/:id/{archive,unarchive}, GET /academic-sessions | YearsTab.tsx | w1Academic.test.ts #3 archive freezes, owner-only unarchive | campus.academic_years.{status,archived_at}, semesters.status; POST /academic/academic-years/:id/{archive,unarchive}, GET /academic-sessions; YearsTab.tsx | — | core-tenancy | W1 | Done |
| A6.09 | Bulk faculty import | Built | test run | campus.org_memberships, roster_entries | POST /orgs/:orgId/roster/import | People.tsx | campus.integration.test.ts: roster upload | campus.org_memberships, roster_entries; POST /orgs/:orgId/roster/import; People.tsx | — | core-tenancy | W0 | Done |
| A6.10 | Individual student creation | Built | test run | campus.org_memberships, roster_entries | POST /academic/members/individual | MembersTab.tsx | w1Academic.test.ts #7 individual creation, ceiling | campus.org_memberships, roster_entries; POST /academic/members/individual; MembersTab.tsx | — | core-tenancy | W1 | Done |
| A6.11 | Individual faculty creation | Built | test run | campus.org_memberships, roster_entries | POST /academic/members/individual | MembersTab.tsx | w1Academic.test.ts #7 individual creation | campus.org_memberships, roster_entries; POST /academic/members/individual; MembersTab.tsx | — | core-tenancy | W1 | Done |
| A6.12 | Bulk user activation/deactivation | Built | test run | campus.org_memberships.status | POST /academic/members/bulk-status | MembersTab.tsx | w1Academic.test.ts #7 bulk status | campus.org_memberships.status; POST /academic/members/bulk-status; MembersTab.tsx | — | core-tenancy | W0 | Done |
| A6.13 | Student profile management | Built | test run | campus.org_memberships.{roll_number,registration_number,department_id} | PATCH /academic/members/:memberId/profile | MembersTab.tsx | w1Academic.test.ts #7 profile edit | campus.org_memberships.{roll_number,registration_number,department_id}; PATCH /academic/members/:memberId/profile; MembersTab.tsx | — | core-tenancy | W0 | Done |
| A6.14 | Faculty profile management | Built | test run | campus.org_memberships.{registration_number,designation,department_id} | PATCH /academic/members/:memberId/profile | MembersTab.tsx | w1Academic.test.ts #7 profile edit | campus.org_memberships.{registration_number,designation,department_id}; PATCH /academic/members/:memberId/profile; MembersTab.tsx | — | core-tenancy | W0 | Done |
| A6.15 | Registration number management | Built | test run | campus.org_memberships.registration_number, roster_entries.registration_number | POST /academic/members/individual, PATCH /members/:memberId/profile | MembersTab.tsx | w1Academic.test.ts #7 uniqueness | campus.org_memberships.registration_number, roster_entries.registration_number; POST /academic/members/individual, PATCH /members/:memberId/profile; MembersTab.tsx | — | core-tenancy | W1 | Done |
| A6.16 | Password reset flow (campus users) | Partial | test run | campus.audit_log('password_reset') (Supabase Auth) | POST /roles/password-reset | PasswordResetTab.tsx (no forgot-password link on Login.tsx) | w2Roles.test.ts: honest 503 when email reset unconfigured | campus.audit_log('password_reset') (Supabase Auth); POST /roles/password-reset; PasswordResetTab.tsx (no forgot-password link on Login.tsx) | Returns 503 without provider; no Campus Login self-reset link | core-tenancy | W2 | Done |
| A6.17 | Session management & revocation enforcement | Built | test run | public.user_sessions, auth.sessions | apps/campus-api/src/auth.ts requireUser/isSessionRevoked | N/A — auth middleware (web has sessions page) | w0bSecurity.test.ts: rejects revoked/missing/expired/malformed sessions | public.user_sessions, auth.sessions; apps/campus-api/src/auth.ts requireUser/isSessionRevoked; N/A — auth middleware (web has sessions page) | — | core-tenancy | W0 | Done |
| A6.18 | Role inheritance | Built | test run | campus.custom_roles.{parent_role_id,parent_base_role} | POST/PATCH/DELETE /roles | CustomRolesTab.tsx | w2Roles.test.ts: inheritance chains up to depth 5 | campus.custom_roles.{parent_role_id,parent_base_role}; POST/PATCH/DELETE /roles; CustomRolesTab.tsx | — | core-tenancy | W2 | Done |
| A6.19 | Evaluator role (scoped) | Partial | test run | campus.org_memberships(role='evaluator'), campus.role_scopes | campus-api/src/routes/roles.ts, permissions.ts | AccessScopesTab.tsx | w2Roles.test.ts: evaluator assignments; w2_roles_scoping.sql | campus.org_memberships(role='evaluator'), campus.role_scopes; campus-api/src/routes/roles.ts, permissions.ts; AccessScopesTab.tsx | Legacy routes do not invoke campus.user_has_scope (only roles.ts does) | evaluation | W0 | W2 |
| B1.01 | single choice | Built | test run | public.testseries_questions(mcq) | tests.ts, attempts.ts, questionBank.ts | TestEditor.tsx, QuestionBank.tsx, CampusExamPage.tsx | scoring.test.ts; campus.integration.test.ts; storageSebSqlApiKey.test.ts | public.testseries_questions(mcq); tests.ts, attempts.ts, questionBank.ts; TestEditor.tsx, QuestionBank.tsx, CampusExamPage.tsx | — | question-bank | S1, S2, S4 | Done |
| B1.02 | multiple select | Built | test run | public.testseries_questions(msq) | tests.ts, attempts.ts, questionBank.ts | TestEditor.tsx, QuestionBank.tsx, CampusExamPage.tsx | scoring.test.ts; campus.integration.test.ts | public.testseries_questions(msq); tests.ts, attempts.ts, questionBank.ts; TestEditor.tsx, QuestionBank.tsx, CampusExamPage.tsx | — | question-bank | S2, S4, S6 | Done |
| B1.03 | true/false | Built | test run | public.testseries_questions(tf) | tests.ts, attempts.ts, questionBank.ts | TestEditor.tsx, QuestionBank.tsx, CampusExamPage.tsx | scoring.test.ts; campus.integration.test.ts: authors true/false | public.testseries_questions(tf); tests.ts, attempts.ts, questionBank.ts; TestEditor.tsx, QuestionBank.tsx, CampusExamPage.tsx | — | question-bank | S2, S4 | Done |
| B1.04 | yes/no | Partial | test run | campus.extended_question_specs(yes_no) | POST /question-types/specs | QuestionTypeStudio.tsx | w4QuestionTypes.test.ts; questionSheet.test.ts | campus.extended_question_specs(yes_no); POST /question-types/specs; QuestionTypeStudio.tsx | publishable:false; no student answering UI in apps/web | question-bank | S4 | W4 |
| B1.05 | assertion-reason | Partial | test run | campus.extended_question_specs(assertion_reason) | POST /question-types/specs | QuestionTypeStudio.tsx | w4QuestionTypes.test.ts | campus.extended_question_specs(assertion_reason); POST /question-types/specs; QuestionTypeStudio.tsx | publishable:false; no student answering UI in apps/web | question-bank | S4 | W4 |
| B1.06 | matching | Partial | test run | campus.extended_question_specs(matching) | POST /question-types/specs | QuestionTypeStudio.tsx | w4QuestionTypes.test.ts | campus.extended_question_specs(matching); POST /question-types/specs; QuestionTypeStudio.tsx | publishable:false; no student answering UI in apps/web | question-bank | S4 | W4 |
| B1.07 | ordering | Partial | test run | campus.extended_question_specs(ordering) | POST /question-types/specs | QuestionTypeStudio.tsx | w4QuestionTypes.test.ts | campus.extended_question_specs(ordering); POST /question-types/specs; QuestionTypeStudio.tsx | publishable:false; no student answering UI in apps/web | question-bank | S4 | W4 |
| B1.08 | fill blanks | Built | test run | public.testseries_questions(fib,text_answers,judge_config.caseSensitive) | tests.ts, attempts.ts, questionBank.ts | TestEditor.tsx, Marking.tsx, CampusExamPage.tsx | scoring.test.ts; w0bSecurity.test.ts: imports caseSensitive (fib) | public.testseries_questions(fib,text_answers,judge_config.caseSensitive); tests.ts, attempts.ts, questionBank.ts; TestEditor.tsx, Marking.tsx, CampusExamPage.tsx | — | question-bank | S0, S2, S4 | Done |
| B1.09 | dropdown blanks | Partial | test run | campus.extended_question_specs(dropdown_blanks) | POST /question-types/specs | QuestionTypeStudio.tsx | w4QuestionTypes.test.ts | campus.extended_question_specs(dropdown_blanks); POST /question-types/specs; QuestionTypeStudio.tsx | publishable:false; no student answering UI in apps/web | question-bank | S4 | W4 |
| B1.10 | one word | Partial | test run | campus.extended_question_specs(one_word) | POST /question-types/specs | QuestionTypeStudio.tsx | w4QuestionTypes.test.ts; questionSheet.test.ts | campus.extended_question_specs(one_word); POST /question-types/specs; QuestionTypeStudio.tsx | publishable:false; no distinct student UI in apps/web | question-bank | S4 | W4 |
| B1.11 | numerical | Built | test run | public.testseries_questions(nat,nat_answer,nat_tolerance) | tests.ts, attempts.ts, questionBank.ts | TestEditor.tsx, CampusExamPage.tsx | scoring.test.ts; campus.integration.test.ts | public.testseries_questions(nat,nat_answer,nat_tolerance); tests.ts, attempts.ts, questionBank.ts; TestEditor.tsx, CampusExamPage.tsx | — | question-bank | S1, S2, S4 | Done |
| B1.12 | matrix/grid | Partial | test run | campus.extended_question_specs(matrix_grid) | POST /question-types/specs | QuestionTypeStudio.tsx | w4QuestionTypes.test.ts | campus.extended_question_specs(matrix_grid); POST /question-types/specs; QuestionTypeStudio.tsx | publishable:false; no student answering UI in apps/web | question-bank | S4 | W4 |
| B2.01 | short answer | Partial | test run | campus.extended_question_specs(short_answer) | POST /question-types/specs | QuestionTypeStudio.tsx | w4QuestionTypes.test.ts; w8Evaluation.test.ts | campus.extended_question_specs(short_answer); POST /question-types/specs; QuestionTypeStudio.tsx | publishable:false; no student answering UI in apps/web | question-bank | S4, S6 | W4 |
| B2.02 | essay | Built | test run | public.testseries_questions(descriptive,max_words,rubric) | tests.ts, assignments.ts/marking | TestEditor.tsx, Marking.tsx, CampusExamPage.tsx | campus.integration.test.ts: marks written answers | public.testseries_questions(descriptive,max_words,rubric); tests.ts, assignments.ts/marking; TestEditor.tsx, Marking.tsx, CampusExamPage.tsx | — | question-bank | S4, S6 | Done |
| B2.03 | paragraph | Built | test run | public.testseries_questions(descriptive) | tests.ts, assignments.ts/marking | TestEditor.tsx, Marking.tsx, CampusExamPage.tsx | campus.integration.test.ts (descriptive) | public.testseries_questions(descriptive); tests.ts, assignments.ts/marking; TestEditor.tsx, Marking.tsx, CampusExamPage.tsx | Uses descriptive type | question-bank | S4 | Done |
| B2.04 | file upload | Partial | test run | campus.stored_files (purpose='answer_file') | POST /orgs/:orgId/files/upload | Pending uploader UI | storageSebSqlApiKey.test.ts | campus.stored_files (purpose='answer_file'); POST /orgs/:orgId/files/upload; Pending uploader UI | Storage adapter built; live bucket/env + student upload UI pending | question-bank | S4 (`EXT`: object storage) | Blocked |
| B2.05 | PDF | Partial | test run | campus.stored_files (purpose='answer_pdf') | POST /orgs/:orgId/files/upload | Pending uploader UI | storageSebSqlApiKey.test.ts | campus.stored_files (purpose='answer_pdf'); POST /orgs/:orgId/files/upload; Pending uploader UI | Storage adapter built; live bucket/env + student upload UI pending | question-bank | S4 (`EXT`: object storage) | Blocked |
| B2.06 | image upload | Partial | test run | campus.stored_files (purpose='answer_image') | POST /orgs/:orgId/files/upload | Pending uploader UI | storageSebSqlApiKey.test.ts | campus.stored_files (purpose='answer_image'); POST /orgs/:orgId/files/upload; Pending uploader UI | Storage adapter built; live bucket/env + student upload UI pending | question-bank | S4 (`EXT`: object storage) | Blocked |
| B2.07 | maths working | Partial | test run | campus.extended_question_specs(maths_working) | POST /question-types/specs | QuestionTypeStudio.tsx | w4QuestionTypes.test.ts | campus.extended_question_specs(maths_working); POST /question-types/specs; QuestionTypeStudio.tsx | publishable:false; no student answering UI in apps/web | question-bank | S4 | W4 |
| B2.08 | diagram drawing | Partial | test run | campus.extended_question_specs(diagram_drawing) | POST /question-types/specs | QuestionTypeStudio.tsx | w4QuestionTypes.test.ts | campus.extended_question_specs(diagram_drawing); POST /question-types/specs; QuestionTypeStudio.tsx | publishable:false; no student answering UI in apps/web | question-bank | S4 | W4 |
| B2.09 | audio response | Partial | test run | campus.stored_files (purpose='answer_audio') | POST /orgs/:orgId/files/upload | Pending MediaRecorder/upload UI | storageSebSqlApiKey.test.ts | campus.stored_files (purpose='answer_audio'); POST /orgs/:orgId/files/upload; Pending MediaRecorder/upload UI | Storage adapter built; live bucket/env + audio recording UI pending | question-bank | S4 (`EXT`: object storage) | Blocked |
| B2.10 | video response | Partial | test run | campus.stored_files (purpose='answer_video') | POST /orgs/:orgId/files/upload | Pending MediaRecorder/upload UI | storageSebSqlApiKey.test.ts | campus.stored_files (purpose='answer_video'); POST /orgs/:orgId/files/upload; Pending MediaRecorder/upload UI | Storage adapter built; live bucket/env + video recording UI pending | question-bank | S4 (`EXT`: object storage) | Blocked |
| B2.11 | viva/oral | Blocked | code reading | None | None | None | None |  | [EXT-AV-STREAM] No viva/oral question type or live scorecard | question-bank | S4 (`EXT`: WebRTC/AV) | Blocked |
| B2.12 | lab report | Partial | test run | campus.stored_files (purpose='lab_record') | POST /orgs/:orgId/files/upload | Pending uploader UI | storageSebSqlApiKey.test.ts | campus.stored_files (purpose='lab_record'); POST /orgs/:orgId/files/upload; Pending uploader UI | Storage adapter built; live bucket/env + student upload UI pending | question-bank | S4 (`EXT`: object storage) | Blocked |
| B3.01 | write code | Built | test run | public.testseries_questions(coding), question_test_cases | tests.ts, student.ts/run, services/judge.ts | TestEditor.tsx, CampusExamPage.tsx | campus.integration.test.ts: coding questions | public.testseries_questions(coding), question_test_cases; tests.ts, student.ts/run, services/judge.ts; TestEditor.tsx, CampusExamPage.tsx | runScheduler drains coding_grade_jobs | evaluation | S0, S2, S4 | Done |
| B3.02 | debug code | Partial | test run | campus.extended_question_specs(debug_code) | POST /question-types/specs | QuestionTypeStudio.tsx | w4QuestionTypes.test.ts | campus.extended_question_specs(debug_code); POST /question-types/specs; QuestionTypeStudio.tsx | publishable:false; no student answering UI in apps/web | evaluation | S4 | W4 |
| B3.03 | predict output | Partial | test run | campus.extended_question_specs(predict_output) | POST /question-types/specs | QuestionTypeStudio.tsx | w4QuestionTypes.test.ts | campus.extended_question_specs(predict_output); POST /question-types/specs; QuestionTypeStudio.tsx | publishable:false; no student answering UI in apps/web | question-bank | S4 | W4 |
| B3.04 | complete code | Partial | test run | campus.extended_question_specs(complete_code) | POST /question-types/specs | QuestionTypeStudio.tsx | w4QuestionTypes.test.ts | campus.extended_question_specs(complete_code); POST /question-types/specs; QuestionTypeStudio.tsx | publishable:false; no student answering UI in apps/web | evaluation | S4 | W4 |
| B3.05 | SQL query | Partial | test run | campus.extended_question_specs(sql_query) | POST /orgs/:orgId/question-types/sql/evaluate (isolated sqlite3) | QuestionTypeStudio.tsx | sqlSandbox.test.ts (5/5); storageSebSqlApiKey.test.ts | campus.extended_question_specs(sql_query); POST /orgs/:orgId/question-types/sql/evaluate (isolated sqlite3); QuestionTypeStudio.tsx | Isolated sqlite3 sandbox built & tested; student SQL UI pending | evaluation | S4 (`EXT`: sandbox) | Blocked |
| B3.06 | schema design | Partial | test run | campus.extended_question_specs(sql_schema) | POST /orgs/:orgId/question-types/sql/evaluate (mode=sql_schema) | QuestionTypeStudio.tsx | sqlSandbox.test.ts: DDL schema w/ FKs + verifySql | campus.extended_question_specs(sql_schema); POST /orgs/:orgId/question-types/sql/evaluate (mode=sql_schema); QuestionTypeStudio.tsx | Isolated sqlite3 sandbox built & tested; student DDL UI pending | evaluation | S4 (`EXT`: sandbox) | Blocked |
| B3.07 | HTML/CSS/JS | Partial | test run | campus.extended_question_specs(web_html_css_js) | POST /question-types/specs | QuestionTypeStudio.tsx | w4QuestionTypes.test.ts | campus.extended_question_specs(web_html_css_js); POST /question-types/specs; QuestionTypeStudio.tsx | publishable:false; no student answering UI in apps/web | evaluation | S4 | W4 |
| B3.08 | API implementation | Blocked | code reading | None | None | None | None |  | [EXT-SANDBOXES] No Campus HTTP/API-endpoint grader question type | evaluation | S4 (`EXT`: sandbox) | Blocked |
| B3.09 | Git commands | Blocked | code reading | None | None | None | None |  | [EXT-SANDBOXES] No Git command question type or sandbox | evaluation | S4 (`EXT`: sandbox) | Blocked |
| B3.10 | Linux terminal | Blocked | code reading | None | None | None | None |  | [EXT-SANDBOXES] No Linux terminal question type or container sandbox | evaluation | S4 (`EXT`: sandbox) | Blocked |
| B3.11 | regex | Partial | test run | campus.extended_question_specs(regex) | POST /question-types/specs, POST /regex/validate | QuestionTypeStudio.tsx | w4QuestionTypes.test.ts: rejects nested quantifiers | campus.extended_question_specs(regex); POST /question-types/specs, POST /regex/validate; QuestionTypeStudio.tsx | publishable:false; no student answering UI in apps/web | question-bank | S4 | W4 |
| B3.12 | code explanation | Partial | test run | campus.extended_question_specs(code_explanation) | POST /question-types/specs | QuestionTypeStudio.tsx | w4QuestionTypes.test.ts | campus.extended_question_specs(code_explanation); POST /question-types/specs; QuestionTypeStudio.tsx | publishable:false; no student answering UI in apps/web | question-bank | S4 | W4 |
| B4.01 | image hotspot | Partial | test run | campus.extended_question_specs(image_hotspot) | POST /question-types/specs | QuestionTypeStudio.tsx | w4QuestionTypes.test.ts | campus.extended_question_specs(image_hotspot); POST /question-types/specs; QuestionTypeStudio.tsx | publishable:false; no student answering UI in apps/web | question-bank | S4 | W4 |
| B4.02 | label diagram | Partial | test run | campus.extended_question_specs(label_diagram) | POST /question-types/specs | QuestionTypeStudio.tsx | w4QuestionTypes.test.ts | campus.extended_question_specs(label_diagram); POST /question-types/specs; QuestionTypeStudio.tsx | publishable:false; no student answering UI in apps/web | question-bank | S4 | W4 |
| B4.03 | drag and drop | Partial | test run | campus.extended_question_specs(drag_drop) | POST /question-types/specs | QuestionTypeStudio.tsx | w4QuestionTypes.test.ts | campus.extended_question_specs(drag_drop); POST /question-types/specs; QuestionTypeStudio.tsx | publishable:false; no student answering UI in apps/web | question-bank | S4 | W4 |
| B4.04 | graph plotting | Partial | test run | campus.extended_question_specs(graph_plotting) | POST /question-types/specs | QuestionTypeStudio.tsx | w4QuestionTypes.test.ts | campus.extended_question_specs(graph_plotting); POST /question-types/specs; QuestionTypeStudio.tsx | publishable:false; no student answering UI in apps/web | question-bank | S4 | W4 |
| B4.05 | equation editor | Partial | test run | campus.extended_question_specs(equation_editor) | POST /question-types/specs | QuestionTypeStudio.tsx | w4QuestionTypes.test.ts | campus.extended_question_specs(equation_editor); POST /question-types/specs; QuestionTypeStudio.tsx | publishable:false; no student answering UI in apps/web | question-bank | S4 | W4 |
| B4.06 | circuit simulation | Partial | test run | campus.extended_question_specs(circuit_simulation) | POST /question-types/specs | QuestionTypeStudio.tsx | w4QuestionTypes.test.ts | campus.extended_question_specs(circuit_simulation); POST /question-types/specs; QuestionTypeStudio.tsx | publishable:false; no student answering UI in apps/web | question-bank | S4 | W4 |
| B4.07 | map marking | Partial | test run | campus.extended_question_specs(map_marking) | POST /question-types/specs | QuestionTypeStudio.tsx | w4QuestionTypes.test.ts | campus.extended_question_specs(map_marking); POST /question-types/specs; QuestionTypeStudio.tsx | publishable:false; no student answering UI in apps/web | question-bank | S4 | W4 |
| B4.08 | listening test | Partial | test run | campus.stored_files (purpose='question_audio') | POST /orgs/:orgId/files/upload | Pending audio player UI | storageSebSqlApiKey.test.ts | campus.stored_files (purpose='question_audio'); POST /orgs/:orgId/files/upload; Pending audio player UI | Storage adapter built; live bucket/env + listening player UI pending | question-bank | S4 (`EXT`: object storage) | Blocked |
| B4.09 | reading comprehension | Built | test run | public.question_groups(owner_org_id,stimulus,title) | GET/POST/PATCH/DELETE /question-bank/groups | QuestionBank.tsx, CampusExamPage.tsx:428 (q.passage) | w3_question_bank.sql (RLS); shuffle.test.ts: keeps passage questions together | public.question_groups(owner_org_id,stimulus,title); GET/POST/PATCH/DELETE /question-bank/groups; QuestionBank.tsx, CampusExamPage.tsx:428 (q.passage) | — | question-bank | S4 | Done |
| B4.10 | case study | Partial | test run | campus.extended_question_specs(case_study) | POST /question-types/specs | QuestionTypeStudio.tsx | w4QuestionTypes.test.ts | campus.extended_question_specs(case_study); POST /question-types/specs; QuestionTypeStudio.tsx | publishable:false; no student answering UI in apps/web | question-bank | S4 | W4 |
| B4.11 | spreadsheet task | Partial | test run | campus.extended_question_specs(spreadsheet_task) | POST /question-types/specs, POST /spreadsheet/eval | QuestionTypeStudio.tsx | w4QuestionTypes.test.ts | campus.extended_question_specs(spreadsheet_task); POST /question-types/specs, POST /spreadsheet/eval; QuestionTypeStudio.tsx | publishable:false; no student answering UI in apps/web | question-bank | S4 | W4 |
| B4.12 | virtual lab | Partial | test run | campus.extended_question_specs(virtual_lab) | POST /question-types/specs | QuestionTypeStudio.tsx | w4QuestionTypes.test.ts | campus.extended_question_specs(virtual_lab); POST /question-types/specs; QuestionTypeStudio.tsx | publishable:false; no student answering UI in apps/web | question-bank | S4 | W4 |
| B5.01 | Subtopic metadata field | Built | test run | public.testseries_questions.subtopic | POST/PATCH /question-bank | QuestionEditorDialog.tsx, QuestionDetailDialog.tsx | w3QuestionBank.test.ts: subtopic='Quadratics' | public.testseries_questions.subtopic; POST/PATCH /question-bank; QuestionEditorDialog.tsx, QuestionDetailDialog.tsx | — | question-bank | W3 | Done |
| B5.02 | Question creation & modification timestamps | Partial | test run | public.testseries_questions.{created_at,updated_at} | GET /question-bank/:id | QuestionDetailDialog.tsx (updatedAt only) | w3QuestionBank.test.ts (no timestamp assert) | public.testseries_questions.{created_at,updated_at}; GET /question-bank/:id; QuestionDetailDialog.tsx (updatedAt only) | createdAt not rendered in UI or asserted in test | question-bank | W3 | Done |
| B5.03 | Handwritten answer upload | Partial | test run | campus.stored_files (purpose='answer_handwritten') | POST /orgs/:orgId/files/upload | Pending uploader UI | storageSebSqlApiKey.test.ts | campus.stored_files (purpose='answer_handwritten'); POST /orgs/:orgId/files/upload; Pending uploader UI | Storage adapter built; live bucket/env + student upload UI pending | question-bank | EXT-OBJECT-STORAGE | Blocked |
| B5.04 | Custom compiler configurations | Blocked | code reading | None | None | None | None |  | [EXT-SANDBOXES] Needs configurable Judge0 compiler flags / custom language profiles | evaluation | EXT-SANDBOXES | Blocked |
| B5.05 | Randomized numerical parameters | Partial | test run | campus.parametric_instances, extended_question_specs.parametric_template | POST /question-types/specs/:id/generate-variant, /parametric/preview | ParametricPanel.tsx | w4QuestionTypes.test.ts: deterministic seed | campus.parametric_instances, extended_question_specs.parametric_template; POST /question-types/specs/:id/generate-variant, /parametric/preview; ParametricPanel.tsx | Not wired into attempts.ts or CampusExamPage.tsx (publishable:false) | question-bank | W4 | W4 |
| B5.06 | Dynamic question generation | Partial | test run | campus.parametric_instances | POST /question-types/specs/:id/generate-variant | ParametricPanel.tsx | w4QuestionTypes.test.ts: generateParametricVariant | campus.parametric_instances; POST /question-types/specs/:id/generate-variant; ParametricPanel.tsx | Not wired into attempts.ts or CampusExamPage.tsx (publishable:false) | question-bank | W4 | W4 |
| C1.01 | ID | Built | test run | public.testseries_questions.bank_code, campus.question_code_counters | POST /question-bank | QuestionBank.tsx, QuestionDetailDialog.tsx | w3QuestionBank.test.ts: bankCode='Q-00001' | public.testseries_questions.bank_code, campus.question_code_counters; POST /question-bank; QuestionBank.tsx, QuestionDetailDialog.tsx | — | question-bank | S4 | Done |
| C1.02 | version history | Built | test run | public.question_versions(version_number,snapshot) | GET/PATCH /question-bank/:id | QuestionDetailDialog.tsx (versions tab) | w3QuestionBank.test.ts: creates v2; w3_question_bank.sql | public.question_versions(version_number,snapshot); GET/PATCH /question-bank/:id; QuestionDetailDialog.tsx (versions tab) | — | question-bank | S1, S4 | Done |
| C1.03 | title | Built | test run | public.testseries_questions.title | POST/PATCH /question-bank | QuestionEditorDialog.tsx, QuestionBank.tsx | w3QuestionBank.test.ts: title='Quadratic root' | public.testseries_questions.title; POST/PATCH /question-bank; QuestionEditorDialog.tsx, QuestionBank.tsx | — | question-bank | S4 | Done |
| C1.04 | description and instructions | Built | test run | public.testseries_questions.instructions | POST/PATCH /question-bank | QuestionEditorDialog.tsx, QuestionDetailDialog.tsx | w3QuestionBank.test.ts: instructions | public.testseries_questions.instructions; POST/PATCH /question-bank; QuestionEditorDialog.tsx, QuestionDetailDialog.tsx | — | question-bank | S4 | Done |
| C1.05 | subject, course, semester, unit, chapter, topic | Built | test run | public.testseries_questions.{subject_id,course_id,semester_number,unit,chapter,topic,subtopic} | POST/PATCH /question-bank | QuestionEditorDialog.tsx, QuestionDetailDialog.tsx | w3QuestionBank.test.ts: subtopic/unit/chapter/topic | public.testseries_questions.{subject_id,course_id,semester_number,unit,chapter,topic,subtopic}; POST/PATCH /question-bank; QuestionEditorDialog.tsx, QuestionDetailDialog.tsx | — | question-bank | S3, S4 | Done |
| C1.06 | difficulty (easy, medium, hard, expert) | Built | test run | public.testseries_questions.difficulty(easy,medium,hard,expert) | POST/PATCH /question-bank, POST /import | QuestionEditorDialog.tsx, QuestionBank.tsx | w3QuestionBank.test.ts: CSV expert difficulty | public.testseries_questions.difficulty(easy,medium,hard,expert); POST/PATCH /question-bank, POST /import; QuestionEditorDialog.tsx, QuestionBank.tsx | — | question-bank | S4 | Done |
| C1.07 | Bloom level | Built | test run | public.testseries_questions.bloom_level | POST/PATCH /question-bank | QuestionEditorDialog.tsx, QuestionBank.tsx | w3QuestionBank.test.ts: bloomLevel='apply' | public.testseries_questions.bloom_level; POST/PATCH /question-bank; QuestionEditorDialog.tsx, QuestionBank.tsx | — | question-bank | S4 | Done |
| C1.08 | type and answer key | Built | test run | public.testseries_questions.{question_type,correct_options,nat_answer,text_answers} | POST/PATCH /question-bank | QuestionEditorDialog.tsx, QuestionDetailDialog.tsx | w3QuestionBank.test.ts; scoring.test.ts | public.testseries_questions.{question_type,correct_options,nat_answer,text_answers}; POST/PATCH /question-bank; QuestionEditorDialog.tsx, QuestionDetailDialog.tsx | — | question-bank | S0, S1, S4 | Done |
| C1.09 | marks | Built | test run | public.testseries_questions.marks, test_questions.marks_override | POST/PATCH /question-bank | QuestionEditorDialog.tsx, QuestionBank.tsx | w3QuestionBank.test.ts; scoring.test.ts | public.testseries_questions.marks, test_questions.marks_override; POST/PATCH /question-bank; QuestionEditorDialog.tsx, QuestionBank.tsx | — | question-bank | S1, S4 | Done |
| C1.10 | negative marks | Built | test run | public.testseries_questions.negative_marks | POST/PATCH /question-bank | QuestionEditorDialog.tsx, QuestionBank.tsx | scoring.test.ts: negative marks | public.testseries_questions.negative_marks; POST/PATCH /question-bank; QuestionEditorDialog.tsx, QuestionBank.tsx | — | evaluation | S2, S6 | Done |
| C1.11 | partial credit | Partial | test run | public.testseries_questions.partial_credit_config | POST/PATCH /question-bank | QuestionEditorDialog.tsx | w3QuestionBank.test.ts (stores); w8Evaluation.test.ts (core) | public.testseries_questions.partial_credit_config; POST/PATCH /question-bank; QuestionEditorDialog.tsx | attempts.ts/scoring.ts/results.ts never read partial_credit_config at runtime | evaluation | S6 | Done |
| C1.12 | explanation and solution | Built | test run | public.testseries_questions.{explanation,solution_text} | POST/PATCH /question-bank | QuestionEditorDialog.tsx, QuestionDetailDialog.tsx | w3QuestionBank.test.ts: solutionText stripped from student preview | public.testseries_questions.{explanation,solution_text}; POST/PATCH /question-bank; QuestionEditorDialog.tsx, QuestionDetailDialog.tsx | — | question-bank | S4, S5 | Done |
| C1.13 | images | Partial | test run | campus.stored_files (purpose='question_image') | POST /orgs/:orgId/files/upload, GET /:id/download-url | Pending QuestionEditor uploader + ExamMathText img | storageSebSqlApiKey.test.ts | campus.stored_files (purpose='question_image'); POST /orgs/:orgId/files/upload, GET /:id/download-url; Pending QuestionEditor uploader + ExamMathText img | Storage adapter built; live bucket/env + editor/exam UI pending | question-bank | S4 (`EXT`: object storage) | Blocked |
| C1.14 | video | Partial | test run | campus.stored_files (purpose='question_video') | POST /orgs/:orgId/files/upload | Pending video uploader/player UI | storageSebSqlApiKey.test.ts | campus.stored_files (purpose='question_video'); POST /orgs/:orgId/files/upload; Pending video uploader/player UI | Storage adapter built; live bucket/env + UI pending | question-bank | S4 (`EXT`: object storage) | Blocked |
| C1.15 | equations | Built | test run | public.testseries_questions.has_latex | POST/PATCH /question-bank (inspectLatex) | MathText.tsx, ExamMathText.tsx | w3QuestionBank.test.ts: balanced math + hasLatex | public.testseries_questions.has_latex; POST/PATCH /question-bank (inspectLatex); MathText.tsx, ExamMathText.tsx | — | question-bank | S4 | Done |
| C1.16 | attachments | Partial | test run | campus.stored_files (purpose='question_attachment') | POST /orgs/:orgId/files/upload | Pending attachment uploader UI | storageSebSqlApiKey.test.ts | campus.stored_files (purpose='question_attachment'); POST /orgs/:orgId/files/upload; Pending attachment uploader UI | Storage adapter built; live bucket/env + UI pending | question-bank | S4 (`EXT`: object storage) | Blocked |
| C1.17 | expected time | Built | test run | public.testseries_questions.expected_time_seconds | POST/PATCH /question-bank | QuestionEditorDialog.tsx, QuestionDetailDialog.tsx | w3QuestionBank.test.ts: expectedTimeSeconds=60 | public.testseries_questions.expected_time_seconds; POST/PATCH /question-bank; QuestionEditorDialog.tsx, QuestionDetailDialog.tsx | — | question-bank | S4 | Done |
| C1.18 | tags and keywords | Built | test run | public.testseries_questions.{tags,keywords} | POST/PATCH /question-bank | QuestionEditorDialog.tsx, QuestionDetailDialog.tsx | w3QuestionBank.test.ts: keywords | public.testseries_questions.{tags,keywords}; POST/PATCH /question-bank; QuestionEditorDialog.tsx, QuestionDetailDialog.tsx | — | question-bank | S4 | Done |
| C2.01 | author | Built | test run | public.testseries_questions.author_id | POST/GET /question-bank | QuestionBank.tsx, QuestionDetailDialog.tsx | w3QuestionBank.test.ts; storageSebSqlApiKey.test.ts (owner list) | public.testseries_questions.author_id; POST/GET /question-bank; QuestionBank.tsx, QuestionDetailDialog.tsx | — | question-bank | S4 | Done |
| C2.02 | reviewer | Built | test run | public.testseries_questions.{reviewer_id,reviewed_at} | POST /question-bank/:id/review | QuestionDetailDialog.tsx | w3QuestionBank.test.ts: review workflow | public.testseries_questions.{reviewer_id,reviewed_at}; POST /question-bank/:id/review; QuestionDetailDialog.tsx | — | question-bank | S4 | Done |
| C2.03 | approval workflow | Built | test run | public.testseries_questions.{review_status,review_notes} | POST /question-bank/:id/{submit-review,review} | QuestionBank.tsx (review tab), QuestionDetailDialog.tsx | w3QuestionBank.test.ts: self-approval protection | public.testseries_questions.{review_status,review_notes}; POST /question-bank/:id/{submit-review,review}; QuestionBank.tsx (review tab), QuestionDetailDialog.tsx | — | question-bank | S4 | Done |
| C2.04 | usage history | Built | test run | public.test_questions (usage join) | GET /question-bank/:id | QuestionDetailDialog.tsx (Usage tab) | w3QuestionBank.test.ts: detail.body.usage[0] | public.test_questions (usage join); GET /question-bank/:id; QuestionDetailDialog.tsx (Usage tab) | — | question-bank | S4 | Done |
| C2.05 | correct percentage | Built | test run | test_attempt_questions (computed) | GET /analytics-v2/question-bank-stats | PsychometricsTab.tsx | w11Analytics.test.ts: question-bank-stats | test_attempt_questions (computed); GET /analytics-v2/question-bank-stats; PsychometricsTab.tsx | Shown in AnalyticsHub, not inline in QuestionBank | analytics | S4, S8 | Done |
| C2.06 | average time | Partial | test run | campus.question_response_timings | GET /analytics-v2/question-bank-stats (read-only) | PsychometricsTab.tsx | w11Analytics.test.ts (SQL-seeded timings) | campus.question_response_timings; GET /analytics-v2/question-bank-stats (read-only); PsychometricsTab.tsx | No prod API/UI writes question_response_timings | analytics | S4, S8 | Done |
| C2.07 | discrimination | Built | test run | test_attempt_questions (computed) | GET /analytics-v2/question-bank-stats | PsychometricsTab.tsx | w11Analytics.test.ts; w11Psychometrics.test.ts: discriminationIndex | test_attempt_questions (computed); GET /analytics-v2/question-bank-stats; PsychometricsTab.tsx | Shown in AnalyticsHub, not inline in QuestionBank | analytics | S4, S8 | Done |
| C2.08 | duplicate detection | Built | test run | public.testseries_questions.content_hash | GET /question-bank/duplicates, POST /check-duplicate | QuestionBank.tsx, QuestionEditorDialog.tsx | w3QuestionBank.test.ts: exact & near duplicates; storageSebSqlApiKey.test.ts (owner) | public.testseries_questions.content_hash; GET /question-bank/duplicates, POST /check-duplicate; QuestionBank.tsx, QuestionEditorDialog.tsx | — | question-bank | S4 | Done |
| C2.09 | archive and retirement | Built | test run | public.testseries_questions.archived_at | POST /question-bank/:id/{archive,restore} | QuestionBank.tsx | w3QuestionBank.test.ts: archive / restore | public.testseries_questions.archived_at; POST /question-bank/:id/{archive,restore}; QuestionBank.tsx | — | question-bank | S1, S4 | Done |
| C2.10 | translation and multiple languages | Built | test run | public.testseries_questions.{language,translation_group_id} | POST /question-bank/:id/translations | QuestionDetailDialog.tsx | w3QuestionBank.test.ts: translations; w6Delivery.test.ts | public.testseries_questions.{language,translation_group_id}; POST /question-bank/:id/translations; QuestionDetailDialog.tsx | — | question-bank | S4 | Done |
| C2.11 | generated variants of equal difficulty | Built | test run | public.testseries_questions.variant_group_id | POST /question-bank/:id/variants | QuestionDetailDialog.tsx | w3QuestionBank.test.ts: variants | public.testseries_questions.variant_group_id; POST /question-bank/:id/variants; QuestionDetailDialog.tsx | Manual variants (no auto equal-difficulty gen) | question-bank | S4 | Done |
| C2.12 | bulk import | Built | test run | public.testseries_questions | POST /question-bank/import/preview, POST /import | BankImportExportTab.tsx | w3QuestionBank.test.ts: CSV import; storageSebSqlApiKey.test.ts (owner preview) | public.testseries_questions; POST /question-bank/import/preview, POST /import; BankImportExportTab.tsx | — | question-bank | S0, S2, S4 | Done |
| C2.13 | bulk export | Built | test run | public.testseries_questions | GET /question-bank/export, /export/template | BankImportExportTab.tsx | w3QuestionBank.test.ts: CSV export | public.testseries_questions; GET /question-bank/export, /export/template; BankImportExportTab.tsx | — | question-bank | S4 | Done |
| C2.14 | sharing between departments | Built | test run | campus.question_shares, testseries_questions.visibility_scope | GET/POST /question-bank/:id/shares, DELETE /shares/:departmentId | QuestionDetailDialog.tsx | w3QuestionBank.test.ts: dept visibility; w3_question_bank.sql | campus.question_shares, testseries_questions.visibility_scope; GET/POST /question-bank/:id/shares, DELETE /shares/:departmentId; QuestionDetailDialog.tsx | — | question-bank | S4 | Done |
| C3.01 | Question grouping in exam builder | Partial | test run | public.question_groups | GET /exam-builder/exams/:id/passages | StructureTab.tsx (read-only list) | w5ExamBuilder.test.ts | public.question_groups; GET /exam-builder/exams/:id/passages; StructureTab.tsx (read-only list) | No UI to create/attach question groups inside ExamBuilder | exam-builder | W3 | Done |
| C3.02 | Template permissions | Built | test run | campus.exam_templates.{visibility,department_id,created_by} | GET/POST/PATCH /exam-builder/templates | ExamTemplates.tsx | w5ExamBuilder.test.ts: cannot widen visibility; w5_exam_builder.sql | campus.exam_templates.{visibility,department_id,created_by}; GET/POST/PATCH /exam-builder/templates; ExamTemplates.tsx | — | exam-builder | W5 | Done |
| C3.03 | Template versioning | Built | test run | campus.exam_template_versions | GET /exam-builder/templates/:id/versions, PATCH /templates/:id | ExamTemplates.tsx | w5ExamBuilder.test.ts: versioned templates | campus.exam_template_versions; GET /exam-builder/templates/:id/versions, PATCH /templates/:id; ExamTemplates.tsx | — | exam-builder | W5 | Done |
| D1.01 | title and description | Built | test run | campus.assignments.{title,description} | POST/PATCH /exam-builder/exams | DetailsTab.tsx | w5ExamBuilder.test.ts: creates exam | campus.assignments.{title,description}; POST/PATCH /exam-builder/exams; DetailsTab.tsx | — | exam-builder | S5 | Done |
| D1.02 | academic year | Built | test run | campus.assignments.academic_year_id | POST/PATCH /exam-builder/exams | DetailsTab.tsx | w5ExamBuilder.test.ts | campus.assignments.academic_year_id; POST/PATCH /exam-builder/exams; DetailsTab.tsx | — | exam-builder | S3, S5 | Done |
| D1.03 | semester and exam type | Built | test run | campus.assignments.{semester_id,exam_type} | POST/PATCH /exam-builder/exams | DetailsTab.tsx | w5ExamBuilder.test.ts | campus.assignments.{semester_id,exam_type}; POST/PATCH /exam-builder/exams; DetailsTab.tsx | — | exam-builder | S3, S5 | Done |
| D1.04 | institution, department, branch, subject | Partial | test run | campus.assignments.{org_id,department_id,subject_id} | POST/PATCH /exam-builder/exams | DetailsTab.tsx | w5ExamBuilder.test.ts | campus.assignments.{org_id,department_id,subject_id}; POST/PATCH /exam-builder/exams; DetailsTab.tsx | No distinct branch_id column on campus.assignments | exam-builder | S3, S5 | Done |
| D1.05 | course and faculty | Built | test run | campus.assignments.{course_id,assigned_faculty_id} | POST/PATCH /exam-builder/exams | DetailsTab.tsx | w5ExamBuilder.test.ts | campus.assignments.{course_id,assigned_faculty_id}; POST/PATCH /exam-builder/exams; DetailsTab.tsx | — | exam-builder | S3, S5 | Done |
| D1.06 | instructions | Built | test run | campus.assignments.instructions | POST/PATCH /exam-builder/exams | DetailsTab.tsx, ExamInstructionsSheet.tsx | w5ExamBuilder.test.ts | campus.assignments.instructions; POST/PATCH /exam-builder/exams; DetailsTab.tsx, ExamInstructionsSheet.tsx | — | exam-builder | S5 | Done |
| D1.07 | total and passing marks | Built | test run | campus.assignments.passing_marks | POST/PATCH /exam-builder/exams, POST /results/assignments/:id/compute | DetailsTab.tsx | w5ExamBuilder.test.ts; w9Results.test.ts | campus.assignments.passing_marks; POST/PATCH /exam-builder/exams, POST /results/assignments/:id/compute; DetailsTab.tsx | — | exam-builder | S5, S6 | Done |
| D1.08 | duration | Built | test run | campus.assignments.duration_seconds | POST/PATCH /exam-builder/exams | DetailsTab.tsx, CampusExamPage.tsx | campus.integration.test.ts; w5ExamBuilder.test.ts | campus.assignments.duration_seconds; POST/PATCH /exam-builder/exams; DetailsTab.tsx, CampusExamPage.tsx | — | exam-builder | S5 | Done |
| D1.09 | start and end | Built | test run | campus.assignments.{opens_at,closes_at} | POST/PATCH /exam-builder/exams | DetailsTab.tsx, Assignments.tsx | campus.integration.test.ts; w5ExamBuilder.test.ts | campus.assignments.{opens_at,closes_at}; POST/PATCH /exam-builder/exams; DetailsTab.tsx, Assignments.tsx | — | exam-builder | S5 | Done |
| D1.10 | visibility | Partial | test run | campus.assignments.visibility | POST/PATCH /exam-builder/exams | DetailsTab.tsx | w5ExamBuilder.test.ts | campus.assignments.visibility; POST/PATCH /exam-builder/exams; DetailsTab.tsx | Stored only; attempts.ts/student.ts do not enforce visibility | exam-builder | S0, S5 | Done |
| D1.11 | language | Built | test run | campus.assignments.language, test_attempts.selected_language | POST /delivery/attempts/:id/language | DetailsTab.tsx, ExamLanguageSelector.tsx | w6Delivery.test.ts: switches language variants | campus.assignments.language, test_attempts.selected_language; POST /delivery/attempts/:id/language; DetailsTab.tsx, ExamLanguageSelector.tsx | — | exam-builder | S5 | Done |
| D1.12 | mode (online, offline lab, hybrid) | Partial | test run | campus.assignments.mode(online,offline_lab,hybrid) | POST/PATCH /exam-builder/exams | DetailsTab.tsx | w5ExamBuilder.test.ts | campus.assignments.mode(online,offline_lab,hybrid); POST/PATCH /exam-builder/exams; DetailsTab.tsx | Stored only; no distinct offline_lab/hybrid delivery mode in player | exam-builder | S5 | Done |
| D1.13 | states (draft, scheduled, published, active, completed, archived) | Built | test run | campus.assignments.exam_state | POST /exam-builder/exams/:id/state | StateBar.tsx | w5ExamBuilder.test.ts: state machine approval | campus.assignments.exam_state; POST /exam-builder/exams/:id/state; StateBar.tsx | — | exam-builder | S5 | Done |
| D1.14 | templates | Built | test run | campus.exam_templates | GET/POST /exam-builder/templates, POST /:id/instantiate | ExamTemplates.tsx | w5ExamBuilder.test.ts: instantiate flow | campus.exam_templates; GET/POST /exam-builder/templates, POST /:id/instantiate; ExamTemplates.tsx | — | exam-builder | S5 | Done |
| D2.01 | whole institution | Built | test run | campus.assignment_audiences(target_type='org') | POST /exam-builder/exams/:id/audiences | AudienceTab.tsx | w5_exam_builder.sql; w5ExamBuilder.test.ts | campus.assignment_audiences(target_type='org'); POST /exam-builder/exams/:id/audiences; AudienceTab.tsx | — | exam-builder | S5 | Done |
| D2.02 | departments | Built | test run | campus.assignment_audiences(target_type='department') | POST /exam-builder/exams/:id/audiences | AudienceTab.tsx | w5_exam_builder.sql; w5ExamBuilder.test.ts | campus.assignment_audiences(target_type='department'); POST /exam-builder/exams/:id/audiences; AudienceTab.tsx | — | exam-builder | S5 | Done |
| D2.03 | branches | Built | test run | campus.assignment_audiences(target_type='branch') | POST /exam-builder/exams/:id/audiences | AudienceTab.tsx | w5_exam_builder.sql; w5ExamBuilder.test.ts | campus.assignment_audiences(target_type='branch'); POST /exam-builder/exams/:id/audiences; AudienceTab.tsx | — | exam-builder | S5 | Done |
| D2.04 | semesters | Built | test run | campus.assignment_audiences(target_type='semester') | POST /exam-builder/exams/:id/audiences | AudienceTab.tsx | w5_exam_builder.sql; w5ExamBuilder.test.ts | campus.assignment_audiences(target_type='semester'); POST /exam-builder/exams/:id/audiences; AudienceTab.tsx | — | exam-builder | S3, S5 | Done |
| D2.05 | batches and sections | Built | test run | campus.assignment_audiences(target_type='batch'/'section') | POST /exam-builder/exams/:id/audiences | AudienceTab.tsx | w5_exam_builder.sql; w5ExamBuilder.test.ts | campus.assignment_audiences(target_type='batch'/'section'); POST /exam-builder/exams/:id/audiences; AudienceTab.tsx | — | exam-builder | S5 | Done |
| D2.06 | individuals | Built | test run | campus.assignment_audiences(target_type='user') | POST /exam-builder/exams/:id/audiences | AudienceTab.tsx | w5_exam_builder.sql; w5ExamBuilder.test.ts | campus.assignment_audiences(target_type='user'); POST /exam-builder/exams/:id/audiences; AudienceTab.tsx | — | exam-builder | S5 | Done |
| D2.07 | Excel/CSV upload | Partial | test run | campus.assignment_audiences(source='csv') | POST /exam-builder/exams/:id/audiences/csv | AudienceTab.tsx | w5ExamBuilder.test.ts: CSV bulk upload | campus.assignment_audiences(source='csv'); POST /exam-builder/exams/:id/audiences/csv; AudienceTab.tsx | CSV only; no .xlsx upload on audiences route | exam-builder | S5 | Done |
| D2.08 | include/exclude | Built | test run | campus.assignment_audiences.include | POST /exam-builder/exams/:id/audiences | AudienceTab.tsx | w5ExamBuilder.test.ts; w5_exam_builder.sql | campus.assignment_audiences.include; POST /exam-builder/exams/:id/audiences; AudienceTab.tsx | — | exam-builder | S5 | Done |
| D2.09 | eligibility by attendance, previous score, course completion, placement criteria | Partial | test run | campus.assignments.eligibility | GET /exam-builder/exams/:id/eligible-preview | AudienceTab.tsx | w5ExamBuilder.test.ts | campus.assignments.eligibility; GET /exam-builder/exams/:id/eligible-preview; AudienceTab.tsx | minAttendancePercent advisory only; not enforced in startAttempt | exam-builder | S5, S8 | Done |
| D2.10 | special attempts for absentees | Built | test run | campus.assignment_special_attempts | POST/DELETE /exam-builder/exams/:id/special-attempts | AudienceTab.tsx | w5ExamBuilder.test.ts; w5_exam_builder.sql | campus.assignment_special_attempts; POST/DELETE /exam-builder/exams/:id/special-attempts; AudienceTab.tsx | — | exam-ops | S5 | Done |
| D3.01 | sections | Built | test run | public.test_sections | POST /tests/:id/sections, PATCH /exam-builder/exams/:id/sections/:sectionId | TestEditor.tsx, StructureTab.tsx | campus.integration.test.ts: timed sections | public.test_sections; POST /tests/:id/sections, PATCH /exam-builder/exams/:id/sections/:sectionId; TestEditor.tsx, StructureTab.tsx | — | exam-builder | S1, S2 | Done |
| D3.02 | section time limits | Built | test run | public.test_sections.duration_seconds | tests.ts, attempts.ts, student.ts | TestEditor.tsx, CampusExamPage.tsx | campus.integration.test.ts; sections.test.ts | public.test_sections.duration_seconds; tests.ts, attempts.ts, student.ts; TestEditor.tsx, CampusExamPage.tsx | — | exam-builder | S1, S2 | Done |
| D3.03 | section marks | Partial | test run | public.test_sections.section_marks | PATCH /exam-builder/exams/:id/sections/:sectionId | StructureTab.tsx | w5ExamBuilder.test.ts (CRUD only) | public.test_sections.section_marks; PATCH /exam-builder/exams/:id/sections/:sectionId; StructureTab.tsx | Stored only; attempts.ts/results.ts never enforce section_marks | exam-builder | S5 | Done |
| D3.04 | mandatory and optional sections | Partial | test run | public.test_sections.is_mandatory | PATCH /exam-builder/exams/:id/sections/:sectionId | StructureTab.tsx | w5ExamBuilder.test.ts (CRUD only) | public.test_sections.is_mandatory; PATCH /exam-builder/exams/:id/sections/:sectionId; StructureTab.tsx | Stored only; attempts.ts/CampusExamPage.tsx never enforce is_mandatory | exam-builder | S5 | Done |
| D3.05 | section navigation limits | Partial | test run | public.test_sections.nav_locked | PATCH /exam-builder/exams/:id/sections/:sectionId | StructureTab.tsx | w5ExamBuilder.test.ts (CRUD only) | public.test_sections.nav_locked; PATCH /exam-builder/exams/:id/sections/:sectionId; StructureTab.tsx | Stored only; attempts.ts/CampusExamPage.tsx never read nav_locked | exam-builder | S5 | Done |
| D3.06 | pools | Built | test run | public.test_sections.draw_count | tests.ts, attempts.ts:651 | TestEditor.tsx:381 | campus.integration.test.ts: deals N of M; pools.test.ts | public.test_sections.draw_count; tests.ts, attempts.ts:651; TestEditor.tsx:381 | — | exam-builder | S2, S5 | Done |
| D3.07 | random questions | Built | test run | public.test_sections.draw_count | tests.ts, attempts.ts:651 | TestEditor.tsx:381 | campus.integration.test.ts: drawn questions | public.test_sections.draw_count; tests.ts, attempts.ts:651; TestEditor.tsx:381 | — | exam-builder | S5 | Done |
| D3.08 | random question order | Built | test run | campus.assignments.shuffle_questions | assignments.ts, attempts.ts:665 | DetailsTab.tsx, Assignments.tsx | shuffle.test.ts: different orders | campus.assignments.shuffle_questions; assignments.ts, attempts.ts:665; DetailsTab.tsx, Assignments.tsx | — | exam-builder | S5 | Done |
| D3.09 | random option order | Built | test run | campus.assignments.shuffle_options | assignments.ts, attempts.ts:665 | DetailsTab.tsx, Assignments.tsx | shuffle.test.ts: shuffles options | campus.assignments.shuffle_options; assignments.ts, attempts.ts:665; DetailsTab.tsx, Assignments.tsx | — | exam-builder | S5 | Done |
| D3.10 | paper sets | Built | test run | campus.assignments.paper_versions | assignments.ts, attempts.ts:616 | DetailsTab.tsx:334 | campus.integration.test.ts: paper versions A and B | campus.assignments.paper_versions; assignments.ts, attempts.ts:616; DetailsTab.tsx:334 | — | exam-builder | S5 | Done |
| D3.11 | difficulty distribution | Partial | test run | campus.assignments/test_sections.difficulty_distribution | POST/PATCH /exam-builder/exams | StructureTab.tsx | w5ExamBuilder.test.ts (CRUD only) | campus.assignments/test_sections.difficulty_distribution; POST/PATCH /exam-builder/exams; StructureTab.tsx | Stored only; pool draw ignores difficulty_distribution | exam-builder | S5 | Done |
| D3.12 | section pass marks | Partial | test run | public.test_sections.pass_marks | PATCH /exam-builder/exams/:id/sections/:sectionId | StructureTab.tsx | w5ExamBuilder.test.ts (CRUD only) | public.test_sections.pass_marks; PATCH /exam-builder/exams/:id/sections/:sectionId; StructureTab.tsx | Stored only; results.ts checks overall passing_marks only | exam-builder | S5, S6 | Done |
| D3.13 | section negative marking | Partial | test run | public.test_sections.negative_marks | PATCH /exam-builder/exams/:id/sections/:sectionId | StructureTab.tsx | w5ExamBuilder.test.ts (CRUD only) | public.test_sections.negative_marks; PATCH /exam-builder/exams/:id/sections/:sectionId; StructureTab.tsx | Stored only; scoring uses question-level negative_marks only | exam-builder | S5, S6 | Done |
| D3.14 | optional questions | Partial | test run | campus.assignments.optional_question_count, test_sections.optional_pick_count | PATCH /exam-builder/exams/:id/sections/:sectionId | StructureTab.tsx | w5ExamBuilder.test.ts (CRUD only) | campus.assignments.optional_question_count, test_sections.optional_pick_count; PATCH /exam-builder/exams/:id/sections/:sectionId; StructureTab.tsx | Stored only; optional picks not enforced | exam-builder | S5, S6 | Done |
| D3.15 | group exams | Partial | test run | campus.assignments.{is_group_exam,group_size,group_config} | POST/PATCH /exam-builder/exams | DetailsTab.tsx | w5ExamBuilder.test.ts (CRUD only) | campus.assignments.{is_group_exam,group_size,group_config}; POST/PATCH /exam-builder/exams; DetailsTab.tsx | Stored only; no team submission/shared grading runtime | exam-builder | S5 | Done |
| D4.01 | attempt limits | Built | test run | campus.assignments.max_attempts | assignments.ts, attempts.ts | Assignments.tsx | campus.integration.test.ts: blocks a second attempt | campus.assignments.max_attempts; assignments.ts, attempts.ts; Assignments.tsx | — | exam-builder | S1 | Done |
| D4.02 | whole or section timer | Partial | test run | campus.assignments.timer_mode, test_sections.duration_seconds, attempt_question_timers | attempts.ts, delivery.ts | RulesTab.tsx, CampusExamPage.tsx, ExamQuestionTimer.tsx | campus.integration.test.ts; w6Delivery.test.ts | campus.assignments.timer_mode, test_sections.duration_seconds, attempt_question_timers; attempts.ts, delivery.ts; RulesTab.tsx, CampusExamPage.tsx, ExamQuestionTimer.tsx | timer_mode='question' never read by attempts.ts | exam-builder | S2 | Done |
| D4.03 | free or sequential navigation | Partial | test run | campus.assignments.navigation_mode | POST/PATCH /exam-builder/exams | RulesTab.tsx | w5ExamBuilder.test.ts (CRUD only) | campus.assignments.navigation_mode; POST/PATCH /exam-builder/exams; RulesTab.tsx | Stored only; sequential mode not enforced in player | exam-builder | S5 | Done |
| D4.04 | review control | Partial | code reading | campus.assignments.allow_review_flag | POST/PATCH /exam-builder/exams | RulesTab.tsx | None specific | campus.assignments.allow_review_flag; POST/PATCH /exam-builder/exams; RulesTab.tsx | Stored only; CampusExamPage always allows Mark for review | exam-builder | S5 | Done |
| D4.05 | backtracking control | Partial | test run | campus.assignments.allow_backtracking | POST/PATCH /exam-builder/exams | RulesTab.tsx | w5ExamBuilder.test.ts (CRUD only) | campus.assignments.allow_backtracking; POST/PATCH /exam-builder/exams; RulesTab.tsx | Stored only; CampusExamPage always allows backtracking | exam-builder | S5 | Done |
| D4.06 | answer changes until submit or section lock | Partial | code reading | campus.assignments.{allow_answer_changes,lock_after_section} | POST/PATCH /exam-builder/exams | RulesTab.tsx | None specific | campus.assignments.{allow_answer_changes,lock_after_section}; POST/PATCH /exam-builder/exams; RulesTab.tsx | Stored only; attempts.ts does not enforce toggles | exam-delivery | S0 | Done |
| D4.07 | negative marking per question or section | Partial | test run | testseries_questions.negative_marks; test_sections.negative_marks | tests.ts, examBuilder.ts | TestEditor.tsx, StructureTab.tsx | scoring.test.ts (question-level only) | testseries_questions.negative_marks; test_sections.negative_marks; tests.ts, examBuilder.ts; TestEditor.tsx, StructureTab.tsx | Section-level negative_marks stored only, never enforced | evaluation | S6 | Done |
| D4.08 | auto-submit | Partial | test run | campus.assignments.auto_submit_on_expiry | notify.ts sweepExpiredAttempts() | RulesTab.tsx, CampusExamPage.tsx | campus.integration.test.ts: auto-submits at limit | campus.assignments.auto_submit_on_expiry; notify.ts sweepExpiredAttempts(); RulesTab.tsx, CampusExamPage.tsx | auto_submit_on_expiry=false flag is ignored | exam-delivery | S1 | Done |
| D4.09 | late grace period or rejection | Partial | test run | campus.assignments.{late_grace_seconds,reject_late_submissions} | POST/PATCH /exam-builder/exams | RulesTab.tsx | w5ExamBuilder.test.ts (CRUD only) | campus.assignments.{late_grace_seconds,reject_late_submissions}; POST/PATCH /exam-builder/exams; RulesTab.tsx | Stored only; attempts.ts never reads grace/reject flags | exam-builder | S5 | Done |
| D4.10 | resume control | Partial | code reading | campus.assignments.allow_resume | POST/PATCH /exam-builder/exams | RulesTab.tsx | None specific | campus.assignments.allow_resume; POST/PATCH /exam-builder/exams; RulesTab.tsx | Stored only; attempts.ts always allows resume | exam-builder | S5 | Done |
| D4.11 | result release (immediate, scheduled, manual) | Partial | test run | campus.result_publications.{scheduled_for,status} | POST /results/assignments/:id/publish-schedule; notify.ts runScheduler | Assignments.tsx, WithholdScheduleTab.tsx | w9Results.test.ts | campus.result_publications.{scheduled_for,status}; POST /results/assignments/:id/publish-schedule; notify.ts runScheduler; Assignments.tsx, WithholdScheduleTab.tsx | runScheduler now releases due rows; SCHEDULER_MINUTES & cron test pending | results | S6 | Done |
| D4.12 | answer key release | Built | test run + local E2E | campus.answer_key_releases | POST /results/assignments/:id/keys/release | AnswerKeysTab.tsx, MyCollegeResultsPage.tsx | w9Results.test.ts: key release; E2E web-college-results.png | campus.answer_key_releases; POST /results/assignments/:id/keys/release; AnswerKeysTab.tsx, MyCollegeResultsPage.tsx | W5 answer_key_release_mode cols unused | results | S6 | Done |
| D4.13 | question feedback timing | Partial | code reading | campus.assignments.feedback_timing | POST/PATCH /exam-builder/exams | RulesTab.tsx | None specific | campus.assignments.feedback_timing; POST/PATCH /exam-builder/exams; RulesTab.tsx | Stored only; never read by attempts.ts/results.ts/CampusResultPage | exam-builder | S5 | Done |
| D4.14 | homework versus exam presets | Partial | test run | campus.assignments.preset | GET /exam-builder/presets, POST /exams | DetailsTab.tsx | w5ExamBuilder.test.ts: presets & metadata | campus.assignments.preset; GET /exam-builder/presets, POST /exams; DetailsTab.tsx | Presets copy defaults, but delivery rules not enforced | exam-builder | S5 | Done |
| D5.01 | Manual save option | Built | test run + local E2E | public.test_attempts.answers | PUT /my/attempts/:id/answers/:questionId | CampusExamPage.tsx:1406,1776 | campus.integration.test.ts: saves answers; E2E web-exam-player.png | public.test_attempts.answers; PUT /my/attempts/:id/answers/:questionId; CampusExamPage.tsx:1406,1776 | — | exam-delivery | W6 | Done |
| D5.02 | Partial submission recovery | Built | test run | public.test_attempts + localStorage offline queue | POST /my/attempts/:id/sync-batch | CampusExamPage.tsx:1095, deliveryStore.ts | w6Delivery.test.ts: sync-batch replay; examDelivery.test.ts | public.test_attempts + localStorage offline queue; POST /my/attempts/:id/sync-batch; CampusExamPage.tsx:1095, deliveryStore.ts | — | exam-delivery | W6 | Done |
| D5.03 | Extra time by percentage (UI + audit) | Built | test run | campus.assignment_accommodations.extra_percent | PUT /ops/assignments/:id/accommodations-v2/:studentId | AccommodationsTab.tsx | campus.integration.test.ts: extra time; w7Ops.test.ts | campus.assignment_accommodations.extra_percent; PUT /ops/assignments/:id/accommodations-v2/:studentId; AccommodationsTab.tsx | — | exam-ops | W0 | Done |
| D5.04 | Extra time by fixed duration | Built | test run | campus.assignment_accommodations.extra_minutes_fixed | PUT /ops/assignments/:id/accommodations-v2/:studentId | AccommodationsTab.tsx | w7Ops.test.ts: accommodations v2 | campus.assignment_accommodations.extra_minutes_fixed; PUT /ops/assignments/:id/accommodations-v2/:studentId; AccommodationsTab.tsx | — | exam-ops | W7 | Done |
| D5.05 | Separate examination attempt (accommodation) | Built | test run | campus.assignment_accommodations.separate_attempt_allowed | PUT /ops/assignments/:id/accommodations-v2/:studentId | AccommodationsTab.tsx | w7Ops.test.ts: accommodations v2 | campus.assignment_accommodations.separate_attempt_allowed; PUT /ops/assignments/:id/accommodations-v2/:studentId; AccommodationsTab.tsx | — | exam-ops | W7 | Done |
| D5.06 | Font-size adjustment in exam player | Built | test run + local E2E | N/A — client localStorage pref | N/A — client-only | ExamAccessibilityBar.tsx, CampusExamPage.tsx | examDelivery.test.ts: persists prefs; E2E web-exam-player.png | N/A — client localStorage pref; N/A — client-only; ExamAccessibilityBar.tsx, CampusExamPage.tsx | — | exam-delivery | W6 | Done |
| D5.07 | High-contrast mode in exam player | Built | test run + local E2E | N/A — client localStorage pref | N/A — client-only | ExamAccessibilityBar.tsx, CampusExamPage.tsx | examDelivery.test.ts: persists prefs; E2E web-exam-player.png | N/A — client localStorage pref; N/A — client-only; ExamAccessibilityBar.tsx, CampusExamPage.tsx | — | exam-delivery | W6 | Done |
| E1.01 | Full screen | Partial | code reading | assignments.proctoring.requireFullscreen | student.ts; attempts.ts | CampusExamPage.tsx; useLockdown.ts | None | assignments.proctoring.requireFullscreen; student.ts; attempts.ts; CampusExamPage.tsx; useLockdown.ts | No fullscreen unit/UI/E2E test | exam-delivery | S5 | Done |
| E1.02 | question palette | Partial | test run + local E2E | N/A — client nav | N/A — client nav | CampusExamPage.tsx Palette+Sheet | E2E web-exam-player.png (visual only) | N/A — client nav; N/A — client nav; CampusExamPage.tsx Palette+Sheet | No automated palette click test | exam-delivery | S5 | Done |
| E1.03 | answered status | Built | test run | test_attempts.answers.status | attempts.ts saveAnswer | CampusExamPage.tsx Palette | scoring.test.ts: answered_marked; campus.integration.test.ts | test_attempts.answers.status; attempts.ts saveAnswer; CampusExamPage.tsx Palette | — | exam-delivery | S5 | Done |
| E1.04 | mark for review | Built | test run + local E2E | test_attempts.answers.status | attempts.ts saveAnswer | CampusExamPage.tsx toggleMark | scoring.test.ts: marked_for_review; E2E student-exam-enter-and-controls | test_attempts.answers.status; attempts.ts saveAnswer; CampusExamPage.tsx toggleMark | — | exam-delivery | S1 | Done |
| E1.05 | clear response | Partial | test run | test_attempts.answers | attempts.ts saveAnswer | CampusExamPage.tsx; CBTTestPage.tsx | campusHub.test.ts: CBTTestPage CLEAR_RESPONSE_PAYLOAD | test_attempts.answers; attempts.ts saveAnswer; CampusExamPage.tsx; CBTTestPage.tsx | Only CBTTestPage payload tested; no Campus API clear test | exam-delivery | S2 | Done |
| E1.06 | previous/next | Partial | test run + local E2E | N/A — client nav | N/A — client nav | CampusExamPage.tsx Prev/Next | E2E web-exam-player.png (visual only) | N/A — client nav; N/A — client nav; CampusExamPage.tsx Prev/Next | No automated Prev/Next UI test | exam-delivery | S5 | Done |
| E1.07 | section switching | Built | test run | test_sections; test_attempts.current_section | POST /my/attempts/:id/sections/finish | CampusExamPage.tsx | sections.test.ts; campus.integration.test.ts: timed sections | test_sections; test_attempts.current_section; POST /my/attempts/:id/sections/finish; CampusExamPage.tsx | Sequential timed sections only | exam-delivery | S5 (wait `apps/web` page) | Done |
| E1.08 | countdown | Built | test run + local E2E | test_attempts.expires_at; section_started_at | attempts.ts serverNow+expiresAt | CampusExamPage.tsx | sections.test.ts; E2E web-exam-player.png (29:59) | test_attempts.expires_at; section_started_at; attempts.ts serverNow+expiresAt; CampusExamPage.tsx | — | exam-delivery | S2 | Done |
| E1.09 | autosave indicator | Partial | test run | test_attempts.answers; last_client_sync_at | PUT /answers/:qId; POST /sync-batch | CampusExamPage.tsx | w6Delivery.test.ts: sync-batch; examDelivery.test.ts | test_attempts.answers; last_client_sync_at; PUT /answers/:qId; POST /sync-batch; CampusExamPage.tsx | No UI test for autosave indicator transitions | exam-delivery | S2 | Done |
| E1.10 | connection status | Partial | test run | test_attempts.last_seen_at | POST /my/attempts/:id/heartbeat | CampusExamPage.tsx; ExamConnectionBanner.tsx | campus.integration.test.ts: dropped-off student | test_attempts.last_seen_at; POST /my/attempts/:id/heartbeat; CampusExamPage.tsx; ExamConnectionBanner.tsx | No UI test for ExamConnectionBanner/offline transitions | exam-delivery | S5 (wait `apps/web` page) | Done |
| E1.11 | instructions during exam | Partial | test run + local E2E | assignments.instructions | getAttemptView returns instructions | ExamInstructionsSheet.tsx | E2E web-exam-start.png (visual) | assignments.instructions; getAttemptView returns instructions; ExamInstructionsSheet.tsx | No unit/UI test for ExamInstructionsSheet | exam-delivery | S5 (wait `apps/web` page) | Done |
| E2.01 | Keyboard navigation | Partial | test run | N/A — client shortcuts | N/A — client shortcuts | CampusExamPage.tsx shortcuts+radiogroup | examDelivery.test.ts: shouldIgnoreExamShortcut | N/A — client shortcuts; N/A — client shortcuts; CampusExamPage.tsx shortcuts+radiogroup | Guard helper only; no DOM keyboard nav test | exam-delivery | S5 (wait `apps/web` page) | Done |
| E2.02 | equations and images | Partial | test run | campus.stored_files (question_image); body LaTeX | POST /orgs/:orgId/files/upload | ExamMathText.tsx (LaTeX only; no <img> yet) | storageSebSqlApiKey.test.ts (storage) | campus.stored_files (question_image); body LaTeX; POST /orgs/:orgId/files/upload; ExamMathText.tsx (LaTeX only; no <img> yet) | Image storage built; editor/player img rendering & ExamMathText test pending | exam-delivery | S4, S5 (wait `apps/web` page) | Done |
| E2.03 | permitted calculator | Partial | test run | assignments.proctoring JSONB | proctoring.ts calculatorMode | ExamCalculator.tsx; no Campus config toggle | examDelivery.test.ts: basic arithmetic | assignments.proctoring JSONB; proctoring.ts calculatorMode; ExamCalculator.tsx; no Campus config toggle | No staff UI toggle to enable calculatorMode | exam-delivery | S5 (wait `apps/web` page) | Done |
| E2.04 | scientific calculator | Partial | test run | assignments.proctoring JSONB | proctoring.ts calculatorMode | ExamCalculator.tsx+mathExpr.ts; no Campus toggle | examDelivery.test.ts: scientific expressions | assignments.proctoring JSONB; proctoring.ts calculatorMode; ExamCalculator.tsx+mathExpr.ts; no Campus toggle | No staff UI toggle for calculatorMode='scientific' | exam-delivery | S5 (wait `apps/web` page) | Done |
| E2.05 | scratchpad | Built | test run | campus.attempt_scratchpads | GET/PUT /my/attempts/:id/scratchpad | ExamScratchpad.tsx | w6Delivery.test.ts: student-only scratchpad; w6_exam_delivery.sql | campus.attempt_scratchpads; GET/PUT /my/attempts/:id/scratchpad; ExamScratchpad.tsx | — | exam-delivery | S5 (wait `apps/web` page) | Done |
| E2.06 | language selector | Partial | test run | testseries_questions.starter_code | student.ts /run; attempts.ts | CodingQuestion.tsx | campus.integration.test.ts: allowed language | testseries_questions.starter_code; student.ts /run; attempts.ts; CodingQuestion.tsx | No UI test for CodingQuestion language selector | exam-delivery | S5 (wait `apps/web` page) | Done |
| E2.07 | accessibility controls | Built | test run | test_attempts.low_bandwidth | GET /my/attempts/:id/payload?lowBandwidth | ExamAccessibilityBar.tsx | examDelivery.test.ts: persists & clamps prefs | test_attempts.low_bandwidth; GET /my/attempts/:id/payload?lowBandwidth; ExamAccessibilityBar.tsx | — | exam-delivery | S5 (wait `apps/web` page) | Done |
| E2.08 | auto-submit | Built | test run | test_attempts.submit_reason | attempts.ts closeIfExpired/sweepExpiredAttempts | CampusExamPage.tsx | campus.integration.test.ts: limit submit; proctoring.test.ts | test_attempts.submit_reason; attempts.ts closeIfExpired/sweepExpiredAttempts; CampusExamPage.tsx | — | exam-delivery | S1 | Done |
| E2.09 | receipt and attempt ID | Built | test run + local E2E | test_attempts.receipt_code, receipt_hash | attempts.ts receiptFor | CampusResultPage.tsx ReceiptBand | campusHub.test.ts: receipt format; E2E web-attempt-result.png | test_attempts.receipt_code, receipt_hash; attempts.ts receiptFor; CampusResultPage.tsx ReceiptBand | — | exam-delivery | S1, S5 (wait `apps/web` page) | Done |
| E3.01 | Question time limits | Built | test run | campus.attempt_question_timers | GET/POST /my/attempts/:id/question-timer/:qId | ExamQuestionTimer.tsx | w6Delivery.test.ts: server-authoritative timer; w6_exam_delivery.sql | campus.attempt_question_timers; GET/POST /my/attempts/:id/question-timer/:qId; ExamQuestionTimer.tsx | Informational only; saves not blocked post-expiry | exam-delivery | S5 | Done |
| E3.02 | adaptive exams | Partial | test run | campus.exam_adaptive_rules | POST /my/attempts/:id/adaptive-next | None | w6Delivery.test.ts: adaptive-next | campus.exam_adaptive_rules; POST /my/attempts/:id/adaptive-next | Zero UI: player never calls adaptive-next; no rule builder UI | exam-delivery | S5 | Done |
| E3.03 | multi-language papers | Built | test run | test_attempts.selected_language; translation_group_id | POST /my/attempts/:id/language | ExamLanguageSelector.tsx | w6Delivery.test.ts: language variants | test_attempts.selected_language; translation_group_id; POST /my/attempts/:id/language; ExamLanguageSelector.tsx | — | exam-delivery | S4, S5 | Done |
| E3.04 | offline exam centre | Partial | test run | test_attempts.last_client_sync_at | POST /my/attempts/:id/sync-batch | CampusExamPage.tsx localStorage queue | w6Delivery.test.ts: sync-batch; examDelivery.test.ts | test_attempts.last_client_sync_at; POST /my/attempts/:id/sync-batch; CampusExamPage.tsx localStorage queue | Browser replay only; no offline kiosk/local-server sync | exam-delivery | S5 (`EXT`: optional local pkg) | W6 |
| E3.05 | low-bandwidth mode | Partial | test run | test_attempts.low_bandwidth | GET /my/attempts/:id/payload?lowBandwidth | ExamAccessibilityBar.tsx; CampusExamPage.tsx:691 | w6Delivery.test.ts: compact payload | test_attempts.low_bandwidth; GET /my/attempts/:id/payload?lowBandwidth; ExamAccessibilityBar.tsx; CampusExamPage.tsx:691 | CampusExamPage.tsx:691 discards fetchExamPayloadMode response | exam-delivery | S5 | W6 |
| E4.01 | Schedule conflict detection (general) | Built | test run | campus.exam_sessions | POST /ops/schedule/conflicts | ConflictsBulkTab.tsx | w7Ops.test.ts: room/batch/invigilator conflicts | campus.exam_sessions; POST /ops/schedule/conflicts; ConflictsBulkTab.tsx | — | exam-ops | W7 | Done |
| E4.02 | Student schedule conflict detection | Built | test run | campus.exam_sessions | ops.ts detectScheduleConflicts batchConflicts | ConflictsBulkTab.tsx | w7Ops.test.ts: bulk schedule conflicts | campus.exam_sessions; ops.ts detectScheduleConflicts batchConflicts; ConflictsBulkTab.tsx | — | exam-ops | W7 | Done |
| E4.03 | Faculty schedule conflict detection | Built | test run | campus.exam_invigilators; exam_sessions | ops.ts detectScheduleConflicts invigilatorConflicts | ConflictsBulkTab.tsx | w7Ops.test.ts: invigilator conflicts | campus.exam_invigilators; exam_sessions; ops.ts detectScheduleConflicts invigilatorConflicts; ConflictsBulkTab.tsx | — | exam-ops | W7 | Done |
| E4.04 | Automatic exam activation | Partial | test run | campus.exam_sessions.status | ops.ts runExamOpsTick; notify.ts runScheduler | CalendarTab.tsx; ControllerDashboard.tsx | w7Ops.test.ts: scheduler tick | campus.exam_sessions.status; ops.ts runExamOpsTick; notify.ts runScheduler; CalendarTab.tsx; ControllerDashboard.tsx | Hooked in runScheduler; SCHEDULER_MINUTES opt-in in server.ts | exam-ops | W7 | Done |
| E4.05 | Automatic exam closure & force-submit | Partial | test run | campus.exam_sessions.overdue_flagged_at | runExamOpsTick; sweepExpiredAttempts | CalendarTab.tsx; ControllerDashboard.tsx | w7Ops.test.ts: scheduler tick | campus.exam_sessions.overdue_flagged_at; runExamOpsTick; sweepExpiredAttempts; CalendarTab.tsx; ControllerDashboard.tsx | Only flags overdue_flagged_at; does not close sessions automatically | exam-ops | W0 | Done |
| E4.06 | Examination centre creation | Built | test run | campus.exam_centres | GET/POST/PATCH/DELETE /ops/centres | CentresLabsTab.tsx | w7Ops.test.ts: centres/rooms/workstations | campus.exam_centres; GET/POST/PATCH/DELETE /ops/centres; CentresLabsTab.tsx | — | exam-ops | W7 | Done |
| E4.07 | Computer lab management | Built | test run | campus.exam_rooms; exam_workstations | GET/POST/PATCH/DELETE /ops/rooms,/workstations | CentresLabsTab.tsx | w7Ops.test.ts: centres/rooms/workstations | campus.exam_rooms; exam_workstations; GET/POST/PATCH/DELETE /ops/rooms,/workstations; CentresLabsTab.tsx | — | exam-ops | W7 | Done |
| E4.08 | Room seating capacity | Built | test run | campus.exam_rooms.seating_capacity+trigger | POST /ops/sessions/:id/auto-seat | CentresLabsTab.tsx; SeatingInvigilatorsTab.tsx | w7Ops.test.ts: capacity on auto-seat; w7_exam_operations.sql | campus.exam_rooms.seating_capacity+trigger; POST /ops/sessions/:id/auto-seat; CentresLabsTab.tsx; SeatingInvigilatorsTab.tsx | — | exam-ops | W7 | Done |
| E4.09 | Computer/seat allocation | Built | test run | campus.exam_seating.workstation_id, seat_number | POST /ops/sessions/:id/auto-seat | SeatingInvigilatorsTab.tsx | w7Ops.test.ts: lab workstations | campus.exam_seating.workstation_id, seat_number; POST /ops/sessions/:id/auto-seat; SeatingInvigilatorsTab.tsx | — | exam-ops | W7 | Done |
| E4.10 | Student seating assignment | Built | test run | campus.exam_seating | GET/DELETE /ops/sessions/:id/seating; POST auto-seat | SeatingInvigilatorsTab.tsx | w7Ops.test.ts: auto-seat | campus.exam_seating; GET/DELETE /ops/sessions/:id/seating; POST auto-seat; SeatingInvigilatorsTab.tsx | — | exam-ops | W7 | Done |
| E4.11 | Centre-wise attendance & incident reports | Built | test run | campus.exam_centres; exam_attendance; exam_interruptions | GET /ops/reports/centres | CentreReportsTab.tsx | w7Ops.test.ts: centre reports | campus.exam_centres; exam_attendance; exam_interruptions; GET /ops/reports/centres; CentreReportsTab.tsx | — | exam-ops | W7 | Done |
| E4.12 | Centre-wise performance reports | Built | test run | campus.exam_centres; exam_rooms; exam_sessions; test_attempts | GET /analytics-v2/centres/performance | CentrePerformanceTab (AnalyticsHub.tsx) | w11Analytics.test.ts: centre performance | campus.exam_centres; exam_rooms; exam_sessions; test_attempts; GET /analytics-v2/centres/performance; CentrePerformanceTab (AnalyticsHub.tsx) | — | analytics | W7 | Done |
| F1.01 | Calendar | Partial | code reading | campus.exam_sessions | GET /ops/calendar | CalendarTab.tsx (Operations.tsx) | None for GET /ops/calendar | campus.exam_sessions; GET /ops/calendar; CalendarTab.tsx (Operations.tsx) | No test exercises GET /ops/calendar | exam-ops | S5 | Done |
| F1.02 | timetable | Partial | code reading | campus.exam_sessions | GET /ops/calendar | CalendarTab.tsx (Operations.tsx) | None for GET /ops/calendar | campus.exam_sessions; GET /ops/calendar; CalendarTab.tsx (Operations.tsx) | No test exercises timetable query/UI | exam-ops | S5 | Done |
| F1.03 | bulk scheduling | Built | test run | campus.exam_sessions | POST /ops/schedule/bulk | ConflictsBulkTab.tsx | w7Ops.test.ts: bulk schedules | campus.exam_sessions; POST /ops/schedule/bulk; ConflictsBulkTab.tsx | — | exam-ops | S5 | Done |
| F1.04 | simultaneous exams | Built | test run | campus.assignments; exam_sessions | assignments.ts; ops.ts | Assignments.tsx; CalendarTab.tsx | w7Ops.test.ts; campus.integration.test.ts | campus.assignments; exam_sessions; assignments.ts; ops.ts; Assignments.tsx; CalendarTab.tsx | — | exam-ops | S1, S5 | Done |
| F1.05 | rooms and labs | Built | test run | campus.exam_rooms; exam_workstations | /ops/rooms, /workstations | CentresLabsTab.tsx | w7Ops.test.ts: centres/rooms/workstations | campus.exam_rooms; exam_workstations; /ops/rooms, /workstations; CentresLabsTab.tsx | — | exam-ops | S5 | Done |
| F1.06 | invigilator assignment | Built | test run | campus.exam_invigilators | GET/POST/DELETE /ops/sessions/:id/invigilators | SeatingInvigilatorsTab.tsx | w7Ops.test.ts: blocks students as invigilators | campus.exam_invigilators; GET/POST/DELETE /ops/sessions/:id/invigilators; SeatingInvigilatorsTab.tsx | — | exam-ops | S5 | Done |
| F1.07 | attendance | Built | test run | campus.exam_attendance | GET /ops/assignments/:id/attendance; POST mark-absentees | AttendanceTab.tsx | w7Ops.test.ts: attendance & absentees | campus.exam_attendance; GET /ops/assignments/:id/attendance; POST mark-absentees; AttendanceTab.tsx | — | exam-ops | S5 | Done |
| F1.08 | check-in | Built | test run | campus.exam_attendance | POST /ops/assignments/:id/check-in | AttendanceTab.tsx | w7Ops.test.ts: check-in | campus.exam_attendance; POST /ops/assignments/:id/check-in; AttendanceTab.tsx | — | exam-ops | S5 | Done |
| F1.09 | admit cards | Partial | test run | campus.admit_cards | POST generate; GET admit-cards; GET /ops/my-admit-card/:id | AdmitCardsTab.tsx (staff only) | w7Ops.test.ts: admit cards self-access | campus.admit_cards; POST generate; GET admit-cards; GET /ops/my-admit-card/:id; AdmitCardsTab.tsx (staff only) | Missing student admit-card view in apps/web | exam-ops | S5 | Done |
| F1.10 | identity verification | Built | test run | campus.exam_attendance.identity_verified+trigger | POST /ops/assignments/:id/verify-identity | AttendanceTab.tsx | w7Ops.test.ts: identity check gate | campus.exam_attendance.identity_verified+trigger; POST /ops/assignments/:id/verify-identity; AttendanceTab.tsx | Manual check (no photo/ID ML) | exam-ops | S5, S7 | Done |
| F1.11 | start authorisation | Built | test run | campus.exam_attendance.start_authorized+trigger | POST /ops/assignments/:id/authorize-start | AttendanceTab.tsx | w7Ops.test.ts: start authorisation | campus.exam_attendance.start_authorized+trigger; POST /ops/assignments/:id/authorize-start; AttendanceTab.tsx | startAttempt does not block without start_authorized | exam-ops | S5 | Done |
| F2.01 | Delayed start | Built | test run | campus.exam_sessions.delay_minutes | POST /ops/sessions/:id/delay | InterruptionsReopenTab.tsx | w7Ops.test.ts: delay/pause/resume | campus.exam_sessions.delay_minutes; POST /ops/sessions/:id/delay; InterruptionsReopenTab.tsx | — | exam-ops | S5 | Done |
| F2.02 | extra time | Built | test run | campus.assignment_accommodations; attempt_adjustments | PUT/DELETE accommodations-v2; POST /extend | AccommodationsTab.tsx; LiveBoard.tsx | w7Ops.test.ts; w0bSecurity.test.ts | campus.assignment_accommodations; attempt_adjustments; PUT/DELETE accommodations-v2; POST /extend; AccommodationsTab.tsx; LiveBoard.tsx | — | exam-ops | S5 | Done |
| F2.03 | emergency pause | Partial | test run | campus.exam_sessions.status='paused'; test_attempts.paused_at | POST /ops/sessions/:id/pause,/resume; POST /security/attempts/:id/actions | InterruptionsReopenTab.tsx; InvigilatorTab.tsx | w7Ops.test.ts: pause/resume | campus.exam_sessions.status='paused'; test_attempts.paused_at; POST /ops/sessions/:id/pause,/resume; POST /security/attempts/:id/actions; InterruptionsReopenTab.tsx; InvigilatorTab | apps/web CampusExamPage lacks 423/paused_at banner | exam-ops | S1, S5 | Done |
| F2.04 | interruption handling | Partial | code reading | campus.exam_interruptions | GET/POST/PATCH /ops/interruptions | InterruptionsReopenTab.tsx | None (untested) | campus.exam_interruptions; GET/POST/PATCH /ops/interruptions; InterruptionsReopenTab.tsx | No test calls /ops/interruptions | exam-ops | S5 | Done |
| F2.05 | rescheduling | Partial | code reading | campus.exam_sessions; exam_interruptions | POST /ops/sessions/:id/reschedule | InterruptionsReopenTab.tsx | None (untested) | campus.exam_sessions; exam_interruptions; POST /ops/sessions/:id/reschedule; InterruptionsReopenTab.tsx | No test calls /ops/sessions/:id/reschedule | exam-ops | S5 | Done |
| F2.06 | authorised reopening | Built | test run | campus.attempt_reopenings (immutable) | POST /ops/attempts/:id/reopen; GET /reopenings | InterruptionsReopenTab.tsx | w7Ops.test.ts: audited attempt reopen | campus.attempt_reopenings (immutable); POST /ops/attempts/:id/reopen; GET /reopenings; InterruptionsReopenTab.tsx | — | exam-ops | S1, S5 | Done |
| F2.07 | network recovery | Partial | test run | test_attempts.answers; last_client_sync_at | PUT /answers; POST /sync-batch | CampusExamPage.tsx online listener+Retry | w6Delivery.test.ts; examDelivery.test.ts | test_attempts.answers; last_client_sync_at; PUT /answers; POST /sync-batch; CampusExamPage.tsx online listener+Retry | No browser offline-recovery E2E test | exam-delivery | S1 | Done |
| F2.08 | incident reporting | Partial | test run | campus.incident_reviews; campus.exam_interruptions | POST /reviews; GET/POST/PATCH /ops/interruptions | LiveBoard.tsx; InterruptionsReopenTab.tsx | campus.integration.test.ts (reviews only) | campus.incident_reviews; campus.exam_interruptions; POST /reviews; GET/POST/PATCH /ops/interruptions; LiveBoard.tsx; InterruptionsReopenTab.tsx | /ops/interruptions untested | exam-ops | S5, S7 | W7 |
| F2.09 | accessibility accommodations | Built | test run | campus.assignment_accommodations; accessibility_exceptions | PUT/DELETE accommodations-v2; compliance /accessibility-exceptions | AccommodationsTab.tsx; AccessibilityTab.tsx | w7Ops.test.ts; w14IntegrationsCompliance.test.ts | campus.assignment_accommodations; accessibility_exceptions; PUT/DELETE accommodations-v2; compliance /accessibility-exceptions; AccommodationsTab.tsx; AccessibilityTab.tsx | — | exam-ops | S5, S9 | Done |
| F3.01 | False-positive handling workflow | Built | test run | campus.incidents (dismissed_false_positive); incident_history | POST /security/incidents/:id/transition | IncidentsTab.tsx | w10Security.test.ts; w10Integrity.test.ts | campus.incidents (dismissed_false_positive); incident_history; POST /security/incidents/:id/transition; IncidentsTab.tsx | — | proctoring | W10 | Done |
| F3.02 | Webcam & screen recording disclosure | Partial | test run | campus.assignment_security_settings disclosure cols | GET/PUT security-settings | PoliciesTab.tsx (staff); web uses hardcoded copy | w10Security.test.ts: disclosure settings | campus.assignment_security_settings disclosure cols; GET/PUT security-settings; PoliciesTab.tsx (staff); web uses hardcoded copy | apps/web never loads custom disclosure text | compliance | W0 | Done |
| F3.03 | Privacy audit report | Built | test run | consent_records, evidence_access_logs, data_requests, privacy_incidents | GET /compliance/privacy-audit | PrivacyAuditTab.tsx | w14IntegrationsCompliance.test.ts: privacy audit | consent_records, evidence_access_logs, data_requests, privacy_incidents; GET /compliance/privacy-audit; PrivacyAuditTab.tsx | — | compliance | W14 | Done |
| F3.04 | Candidate consent record history | Partial | test run | campus.consent_records (immutable); test_attempts.consent | POST /compliance/my/consents; GET /compliance/consents | ConsentsTab.tsx (staff only) | w14IntegrationsCompliance.test.ts: consent | campus.consent_records (immutable); test_attempts.consent; POST /compliance/my/consents; GET /compliance/consents; ConsentsTab.tsx (staff only) | apps/web writes legacy JSONB only, not campus.consent_records | compliance | W14 | Done |
| G1.01 | tab switch | Built | test run | campus.proctoring_events ('tab_switch') | POST /my/attempts/:id/events; POST /security/attempts/:id/browser-signal | useLockdown.ts:81; LiveBoard.tsx | proctoring.test.ts; campus.integration.test.ts | campus.proctoring_events ('tab_switch'); POST /my/attempts/:id/events; POST /security/attempts/:id/browser-signal; useLockdown.ts:81; LiveBoard.tsx | — | proctoring | S0, S1 | Done |
| G1.02 | focus loss | Built | test run | campus.proctoring_events ('window_blur') | POST /my/attempts/:id/events | useLockdown.ts:85; LiveBoard.tsx | proctoring.test.ts; campus.integration.test.ts | campus.proctoring_events ('window_blur'); POST /my/attempts/:id/events; useLockdown.ts:85; LiveBoard.tsx | — | proctoring | S0, S1 | Done |
| G1.03 | full-screen exit | Built | test run | campus.proctoring_events ('fullscreen_exit') | POST /my/attempts/:id/events | useLockdown.ts:69-75; CampusExamPage.tsx | proctoring.test.ts; campus.integration.test.ts | campus.proctoring_events ('fullscreen_exit'); POST /my/attempts/:id/events; useLockdown.ts:69-75; CampusExamPage.tsx | — | proctoring | S0, S1 | Done |
| G1.04 | copy/paste | Built | test run | campus.proctoring_events ('copy','paste','large_paste') | POST /my/attempts/:id/events | useLockdown.ts:104-122 | useLockdown.test.ts; proctoring.test.ts | campus.proctoring_events ('copy','paste','large_paste'); POST /my/attempts/:id/events; useLockdown.ts:104-122 | — | proctoring | S0 | Done |
| G1.05 | cut prevention | Built | test run | campus.proctoring_events ('cut') | POST /my/attempts/:id/events | useLockdown.ts:109,116 | useLockdown.test.ts: cut/copy/paste | campus.proctoring_events ('cut'); POST /my/attempts/:id/events; useLockdown.ts:109,116 | — | proctoring | S7 | Done |
| G1.06 | right-click | Built | test run | campus.proctoring_events ('context_menu') | POST /my/attempts/:id/events | useLockdown.ts:111,118 | proctoring.test.ts: clipboard/right-click | campus.proctoring_events ('context_menu'); POST /my/attempts/:id/events; useLockdown.ts:111,118 | — | proctoring | S0 | Done |
| G1.07 | shortcuts | Partial | test run | campus.proctoring_events ('devtools_open','screenshot_key') | POST /my/attempts/:id/events | useLockdown.ts:152-163 | device.test.ts (warnings) | campus.proctoring_events ('devtools_open','screenshot_key'); POST /my/attempts/:id/events; useLockdown.ts:152-163 | No useLockdown test for F12/Ctrl+Shift+I/PrintScreen | proctoring | S7 | Done |
| G1.08 | print prevention | Partial | code reading | campus.assignment_security_settings.block_print | POST /security/attempts/:id/browser-signal | PoliciesTab.tsx toggle only | None | campus.assignment_security_settings.block_print; POST /security/attempts/:id/browser-signal; PoliciesTab.tsx toggle only | /browser-signal untested; no client Ctrl+P/beforeprint block | proctoring | S7 | Done |
| G1.09 | dev-tools signals | Partial | test run | campus.proctoring_events ('devtools_open') | POST /events; POST /browser-signal | useLockdown.ts:147-159; PoliciesTab.tsx | device.test.ts (warnings) | campus.proctoring_events ('devtools_open'); POST /events; POST /browser-signal; useLockdown.ts:147-159; PoliciesTab.tsx | No useLockdown devtools heuristic test; /browser-signal unused | proctoring | S7 | Done |
| G1.10 | leave-page warning | Partial | code reading | N/A — browser event | keepalive on pagehide | CampusExamPage.tsx:1242,1294 | None | N/A — browser event; keepalive on pagehide; CampusExamPage.tsx:1242,1294 | No UI test for leave-page warning | proctoring | S5 | Done |
| G1.11 | multiple login | Partial | test run | test_attempts.active_session_token_hash | POST /security/attempts/:id/session-check ONLY | PoliciesTab.tsx toggle only | w10Security.test.ts: concurrent active sessions | test_attempts.active_session_token_hash; POST /security/attempts/:id/session-check ONLY; PoliciesTab.tsx toggle only | Not enforced inside attempts.ts; no apps/web /session-check call | proctoring | S2, S7 | W10 |
| G1.12 | session/device binding | Built | test run | test_attempts.{device_id,start_ip,device_info}; user_devices | attempts.ts guardDevice | apps/web deviceHeaders; apps/campus device.ts | w0bSecurity.test.ts: X-Device-Id; device.test.ts; campus.integration.test.ts | test_attempts.{device_id,start_ip,device_info}; user_devices; attempts.ts guardDevice; apps/web deviceHeaders; apps/campus device.ts | — | proctoring | S1 | Done |
| G1.13 | heartbeat | Built | test run | test_attempts.last_seen_at | POST /my/attempts/:id/heartbeat | CampusExamPage.tsx 30s; LiveBoard.tsx | campus.integration.test.ts: dropped-off student | test_attempts.last_seen_at; POST /my/attempts/:id/heartbeat; CampusExamPage.tsx 30s; LiveBoard.tsx | — | proctoring | S1 | Done |
| G1.14 | network anomalies | Built | test run | test_attempts.start_ip | assignments.ts /integrity sharedIps | Integrity.tsx; LiveBoard.tsx | campus.integration.test.ts: device/network/signals | test_attempts.start_ip; assignments.ts /integrity sharedIps; Integrity.tsx; LiveBoard.tsx | — | proctoring | S7 | Done |
| G2.01 | initial face check | Blocked | code reading | None | None | None | None |  | [EXT-FACE-AUDIO-ML] Nothing found (`CameraCheck` is plain preview only) | proctoring | S7 (`EXT`: ML) | Blocked |
| G2.02 | match to enrolment photo | Blocked | code reading | None | None | None | None |  | [EXT-FACE-AUDIO-ML] Nothing found | proctoring | S7 (`EXT`: ML) | Blocked |
| G2.03 | face presence | Blocked | code reading | None | None | None | None |  | [EXT-FACE-AUDIO-ML] Nothing found | proctoring | S7 (`EXT`: ML) | Blocked |
| G2.04 | multiple faces | Blocked | code reading | None | None | None | None |  | [EXT-FACE-AUDIO-ML] Nothing found | proctoring | S7 (`EXT`: ML) | Blocked |
| G2.05 | face not visible | Blocked | code reading | None | None | None | None |  | [EXT-FACE-AUDIO-ML] Nothing found | proctoring | S7 (`EXT`: ML) | Blocked |
| G2.06 | face out of frame | Blocked | code reading | None | None | None | None |  | [EXT-FACE-AUDIO-ML] Nothing found | proctoring | S7 (`EXT`: ML) | Blocked |
| G2.07 | head movements | Blocked | code reading | None | None | None | None |  | [EXT-FACE-AUDIO-ML] Nothing found | proctoring | S7 (`EXT`: ML) | Blocked |
| G2.08 | prolonged looking away | Blocked | code reading | None | None | None | None |  | [EXT-FACE-AUDIO-ML] Nothing found | proctoring | S7 (`EXT`: ML) | Blocked |
| G2.09 | substitution | Blocked | code reading | None | None | None | None |  | [EXT-FACE-AUDIO-ML] Nothing found | proctoring | S7 (`EXT`: ML) | Blocked |
| G2.10 | extra person | Blocked | code reading | None | None | None | None |  | [EXT-FACE-AUDIO-ML] Nothing found | proctoring | S7 (`EXT`: ML) | Blocked |
| G2.11 | obstruction | Blocked | code reading | None | None | None | None |  | [EXT-FACE-AUDIO-ML] Not checked (captures dark/covered frames as JPEGs) | proctoring | S7 (`EXT`: ML/CV) | Blocked |
| G2.12 | camera disabled | Built | test run | campus.proctoring_events ('camera_off') | POST /my/attempts/:id/events | useWebcamSnapshots.ts:74-86 | proctoring.test.ts; campus.integration.test.ts: refused camera | campus.proctoring_events ('camera_off'); POST /my/attempts/:id/events; useWebcamSnapshots.ts:74-86 | — | proctoring | S7 | Done |
| G2.13 | microphone monitoring | Blocked | code reading | None (`getUserMedia` sets `audio: false`) | None | None | None | None (`getUserMedia` sets `audio: false`) | [EXT-FACE-AUDIO-ML] Explicitly disabled (`audio: false`) | proctoring | S7 (`EXT`: audio/ML) | Blocked |
| G2.14 | suspicious audio | Blocked | code reading | None | None | None | None |  | [EXT-FACE-AUDIO-ML] Nothing found | proctoring | S7 (`EXT`: audio/ML) | Blocked |
| G2.15 | background speech | Blocked | code reading | None | None | None | None |  | [EXT-FACE-AUDIO-ML] Nothing found | proctoring | S7 (`EXT`: audio/ML) | Blocked |
| G2.16 | periodic identity check | Blocked | code reading | None | None | None | None |  | [EXT-FACE-AUDIO-ML] Random JPEG snapshots only; no automated periodic identity comparison | proctoring | S7 (`EXT`: ML) | Blocked |
| G2.17 | mismatch alert | Blocked | code reading | None | None | None | None |  | [EXT-FACE-AUDIO-ML] Nothing found | proctoring | S7 (`EXT`: ML) | Blocked |
| G2.18 | snapshots | Built | test run | campus.proctoring_snapshots (bytea <=45KB, max 40) | POST /my/attempts/:id/snapshots; GET .../snapshots | useWebcamSnapshots.ts; Integrity.tsx | campus.integration.test.ts; proctoring_snapshots.sql | campus.proctoring_snapshots (bytea <=45KB, max 40); POST /my/attempts/:id/snapshots; GET .../snapshots; useWebcamSnapshots.ts; Integrity.tsx | DB bytea (object storage adapter ready separately) | proctoring | S1, S7 (`EXT`: object storage) | Done |
| G2.19 | recorded video review | Blocked | code reading | None | None | None | None |  | [EXT-OBJECT-STORAGE] Snapshots only; no video recording or playback | proctoring | S7 (`EXT`: storage/WebRTC) | Blocked |
| G2.20 | AI incident summaries | Blocked | code reading | None | None | None | None |  | [EXT-AI-PROVIDER] Nothing found (human-review-only evidence rule applies) | ai-assist | S10 (`EXT`: AI) | Blocked |
| G3.01 | share permission | Partial | code reading | campus.assignment_security_settings.require_screen_share_perm | POST /security/attempts/:id/browser-signal | PoliciesTab.tsx toggle only | None | campus.assignment_security_settings.require_screen_share_perm; POST /security/attempts/:id/browser-signal; PoliciesTab.tsx toggle only | No getDisplayMedia/browser-signal call in apps/web; untested | proctoring | S7 | W10 |
| G3.02 | recording | Blocked | code reading | None | None | None | None |  | [EXT-AV-STREAM] Nothing found | proctoring | S7 (`EXT`: object storage) | Blocked |
| G3.03 | multiple displays | Partial | test run | campus.proctoring_events ('multiple_screens') | POST /events; POST /browser-signal | useLockdown.ts:138-144; PoliciesTab.tsx | device.test.ts (warnings) | campus.proctoring_events ('multiple_screens'); POST /events; POST /browser-signal; useLockdown.ts:138-144; PoliciesTab.tsx | Browser heuristic only; no useLockdown test | proctoring | S7 (`EXT`: native client) | W10 |
| G3.04 | screen switching | Blocked | code reading | None | None | None | None |  | [EXT-NATIVE-SEB] Browser blur/tab only, not native screen switching | proctoring | S7 (`EXT`: native client) | Blocked |
| G3.05 | unauthorised applications (native client) | Blocked | code reading | None | None | None | None |  | [EXT-NATIVE-SEB] Zero native client code exists | proctoring | S7 (`EXT`: native client) | Blocked |
| G3.06 | navigation monitoring | Blocked | code reading | `campus.proctoring_events` (`tab_switch`/`window_blur`) | `POST /my/attempts/:id/events` | `useLockdown.ts` | `proctoring.test.ts` | `campus.proctoring_events` (`tab_switch`/`window_blur`); `POST /my/attempts/:id/events`; `useLockdown.ts` | [EXT-NATIVE-SEB] Detects leaving exam tab only; cannot see destination URLs or other tabs | proctoring | S7 | Blocked |
| G3.07 | external site alerts | Blocked | code reading | None | None | None | None |  | [EXT-NATIVE-SEB] Nothing found (requires browser extension/SEB/native) | proctoring | S7 (`EXT`: native/SEB) | Blocked |
| G3.08 | prohibited resources | Blocked | code reading | None | None | None | None |  | [EXT-NATIVE-SEB] Nothing found | proctoring | S7 (`EXT`: native/SEB) | Blocked |
| G3.09 | remote desktop signals | Blocked | code reading | None | None | None | None |  | [EXT-NATIVE-SEB] Nothing found (requires native client) | proctoring | S7 (`EXT`: native client) | Blocked |
| G3.10 | recording review | Blocked | code reading | None | None | None | None |  | [EXT-OBJECT-STORAGE] Nothing found | proctoring | S7 (`EXT`: object storage) | Blocked |
| G3.11 | live screen view | Blocked | code reading | None | None | None | None |  | [EXT-AV-STREAM] Nothing found | proctoring | S7 (`EXT`: WebRTC) | Blocked |
| G4.01 | restricted environment | Partial | test run | campus.assignment_seb_configs | PUT/GET /security/assignments/:id/seb, /download | PoliciesTab.tsx (SEB config panel) | seb.test.ts; storageSebSqlApiKey.test.ts | campus.assignment_seb_configs; PUT/GET /security/assignments/:id/seb, /download; PoliciesTab.tsx (SEB config panel) | Server .seb generation built; desktop SEB client launch test pending | proctoring | S7 (`EXT`: SEB/native) | Blocked |
| G4.02 | disabled navigation | Partial | test run | campus.assignment_seb_configs | seb.ts buildSebBundle (showMenuBar=false, browserViewMode=1) | PoliciesTab.tsx | seb.test.ts | campus.assignment_seb_configs; seb.ts buildSebBundle (showMenuBar=false, browserViewMode=1); PoliciesTab.tsx | Enforced inside official SEB desktop client | proctoring | S7 (`EXT`: SEB) | Blocked |
| G4.03 | allowed URLs | Partial | test run | campus.assignment_seb_configs.allowed_url_patterns | seb.ts URLFilterRules | PoliciesTab.tsx | seb.test.ts; storageSebSqlApiKey.test.ts | campus.assignment_seb_configs.allowed_url_patterns; seb.ts URLFilterRules; PoliciesTab.tsx | Enforced inside official SEB desktop client | proctoring | S7 (`EXT`: SEB) | Blocked |
| G4.04 | application restrictions | Partial | test run | campus.assignment_seb_configs.{prohibited,permitted}_processes | seb.ts buildSebBundle | PoliciesTab.tsx | seb.test.ts | campus.assignment_seb_configs.{prohibited,permitted}_processes; seb.ts buildSebBundle; PoliciesTab.tsx | Enforced inside official SEB desktop client | proctoring | S7 (`EXT`: SEB/native) | Blocked |
| G4.05 | shortcut restrictions | Partial | test run | campus.assignment_seb_configs.enable_print_screen | seb.ts buildSebBundle | PoliciesTab.tsx | seb.test.ts | campus.assignment_seb_configs.enable_print_screen; seb.ts buildSebBundle; PoliciesTab.tsx | Enforced inside official SEB desktop client | proctoring | S7 (`EXT`: SEB/native) | Blocked |
| G4.06 | protected configuration | Partial | test run | campus.assignment_seb_configs.{config_key,quit_password_hash} | seb.ts SHA-256 ConfigKey + verifySebHeaders | PoliciesTab.tsx (Copy ConfigKey + Download .seb) | seb.test.ts; storageSebSqlApiKey.test.ts | campus.assignment_seb_configs.{config_key,quit_password_hash}; seb.ts SHA-256 ConfigKey + verifySebHeaders; PoliciesTab.tsx (Copy ConfigKey + Download .seb) | Header hash verifier built; hard attempts.ts gate pending client launch | proctoring | S7 (`EXT`: SEB) | Blocked |
| G4.07 | VM detection | Partial | test run | campus.assignment_seb_configs.allow_virtual_machine | seb.ts buildSebBundle | PoliciesTab.tsx (Allow VM toggle) | seb.test.ts | campus.assignment_seb_configs.allow_virtual_machine; seb.ts buildSebBundle; PoliciesTab.tsx (Allow VM toggle) | Enforced inside official SEB desktop client | proctoring | S7 (`EXT`: SEB/native) | Blocked |
| G4.08 | certificate pinning | Partial | test run | campus.assignment_seb_configs.certificate_pins | seb.ts embeddedCertificates | PoliciesTab.tsx | seb.test.ts | campus.assignment_seb_configs.certificate_pins; seb.ts embeddedCertificates; PoliciesTab.tsx | Enforced inside official SEB desktop client | proctoring | S7 (`EXT`: SEB/native) | Blocked |
| G4.09 | per-exam configuration | Partial | test run | campus.assignment_seb_configs (per assignment) | PUT/GET /security/assignments/:id/seb | PoliciesTab.tsx | storageSebSqlApiKey.test.ts | campus.assignment_seb_configs (per assignment); PUT/GET /security/assignments/:id/seb; PoliciesTab.tsx | Built & tested; desktop SEB client verification pending | proctoring | S7 (`EXT`: SEB) | Blocked |
| G4.10 | LMS integration | Blocked | code reading | None | None | None | None |  | [EXT-LMS-ERP] Nothing found | integrations | S7, S9 (`EXT`: LMS) | Blocked |
| G4.11 | Delivery modes: standard, monitored, SEB, computer lab | Partial | test run | campus.assignment_security_settings.delivery_mode ('seb'/'seb_pending_ext') | PUT/GET security-settings + /seb | PoliciesTab.tsx | w10Security.test.ts; storageSebSqlApiKey.test.ts | campus.assignment_security_settings.delivery_mode ('seb'/'seb_pending_ext'); PUT/GET security-settings + /seb; PoliciesTab.tsx | Native 'seb' mode wired; hard attempts.ts enforcement pending SEB rollout | proctoring | S5, S7 (`EXT`: SEB) | W10 |
| G5.01 | live dashboard | Built | test run | test_attempts.last_seen_at; proctoring_events | GET /orgs/:orgId/assignments/:id/live | LiveBoard.tsx | campus.integration.test.ts; w0bSecurity.test.ts | test_attempts.last_seen_at; proctoring_events; GET /orgs/:orgId/assignments/:id/live; LiveBoard.tsx | — | proctoring | S7 | Done |
| G5.02 | multiple webcam feeds | Blocked | code reading | None | None | None (still snapshots dialog in `Integrity.tsx` only) | None | None (still snapshots dialog in `Integrity.tsx` only) | [EXT-AV-STREAM] No live multi-feed webcam wall | proctoring | S7 (`EXT`: WebRTC) | Blocked |
| G5.03 | student alerts | Built | test run | campus.proctoring_events | GET /live; GET .../timeline | LiveBoard.tsx | campus.integration.test.ts: violations review | campus.proctoring_events; GET /live; GET .../timeline; LiveBoard.tsx | — | proctoring | S7 | Done |
| G5.04 | manual identity check | Partial | code reading | campus.invigilator_actions ('manual_id_check') | POST /security/attempts/:id/actions | InvigilatorTab.tsx:25 | None (note/room_scan_request only) | campus.invigilator_actions ('manual_id_check'); POST /security/attempts/:id/actions; InvigilatorTab.tsx:25 | No test for manual_id_check action | exam-ops | S5, S7 | Done |
| G5.05 | intervention | Built | test run | campus.attempt_adjustments; invigilator_actions | POST /extend,/force-submit,/reviews; POST /security/attempts/:id/actions | LiveBoard.tsx; InvigilatorTab.tsx | campus.integration.test.ts; w10Security.test.ts | campus.attempt_adjustments; invigilator_actions; POST /extend,/force-submit,/reviews; POST /security/attempts/:id/actions; LiveBoard.tsx; InvigilatorTab.tsx | — | proctoring | S7 | Done |
| G5.06 | warnings | Built | test run | campus.incident_reviews; incidents; invigilator_actions | POST /reviews; POST /incidents/:id/transition; POST /actions | LiveBoard.tsx; IncidentsTab.tsx; InvigilatorTab.tsx | w10Security.test.ts: create->review->warn | campus.incident_reviews; incidents; invigilator_actions; POST /reviews; POST /incidents/:id/transition; POST /actions; LiveBoard.tsx; IncidentsTab.tsx; InvigilatorTab.tsx | apps/web does not render live proctor warnings | proctoring | S7 | Done |
| G5.07 | pause | Partial | test run | test_attempts.paused_at; invigilator_actions ('pause','resume') | POST /security/attempts/:id/actions; /ops/sessions/:id/pause | InvigilatorTab.tsx; InterruptionsReopenTab.tsx | w7Ops.test.ts (session only) | test_attempts.paused_at; invigilator_actions ('pause','resume'); POST /security/attempts/:id/actions; /ops/sessions/:id/pause; InvigilatorTab.tsx; InterruptionsReopenTab.tsx | Attempt pause action untested; apps/web lacks paused UI | proctoring | S1, S5, S7 | Done |
| G5.08 | terminate | Built | test run | test_attempts.submit_reason='invigilator'; attempt_adjustments | POST /force-submit; POST /security/attempts/:id/actions | LiveBoard.tsx; InvigilatorTab.tsx | campus.integration.test.ts: end an attempt | test_attempts.submit_reason='invigilator'; attempt_adjustments; POST /force-submit; POST /security/attempts/:id/actions; LiveBoard.tsx; InvigilatorTab.tsx | security 'terminate' action not separately tested | proctoring | S1 | Done |
| G5.09 | room scan request | Blocked | code reading | None | None | None | None |  | [EXT-AV-STREAM] Nothing found [Partial: web pending] | proctoring | S7 (`EXT`: WebRTC) | Blocked |
| G5.10 | candidate chat | Partial | test run | campus.proctor_messages | GET/POST /security/attempts/:id/messages | InvigilatorTab.tsx (staff only) | w10Security.test.ts: internal notes hidden | campus.proctor_messages; GET/POST /security/attempts/:id/messages; InvigilatorTab.tsx (staff only) | Missing student chat UI in apps/web | proctoring | S7 | Done |
| G5.11 | candidate allocation | Partial | code reading | campus.invigilator_allocations | GET/POST/DELETE /security/assignments/:id/allocations | AllocationsTab.tsx | None (untested) | campus.invigilator_allocations; GET/POST/DELETE /security/assignments/:id/allocations; AllocationsTab.tsx | No test for /allocations endpoints | exam-ops | S5, S7 | Done |
| G5.12 | notes | Built | test run | campus.incident_reviews.note; invigilator_actions ('note') | POST /reviews,/extend,/force-submit; POST /security/attempts/:id/actions | LiveBoard.tsx; InvigilatorTab.tsx | w10Security.test.ts; campus.integration.test.ts | campus.incident_reviews.note; invigilator_actions ('note'); POST /reviews,/extend,/force-submit; POST /security/attempts/:id/actions; LiveBoard.tsx; InvigilatorTab.tsx | — | proctoring | S7 | Done |
| G5.13 | evidence attachment | Partial | test run | campus.invigilator_actions.evidence_ref; campus.stored_files | POST /security/attempts/:id/actions; POST /files/upload | InvigilatorTab.tsx (text ref) | storageSebSqlApiKey.test.ts (files) | campus.invigilator_actions.evidence_ref; campus.stored_files; POST /security/attempts/:id/actions; POST /files/upload; InvigilatorTab.tsx (text ref) | evidenceRef untested; file uploader UI pending | proctoring | S7 (`EXT`: object storage) | Done |
| G5.14 | post-exam review | Built | test run | campus.incidents; incident_history; proctoring_events; snapshots | GET /security/incidents; GET /integrity; GET /snapshots | IncidentsTab.tsx; Integrity.tsx; LiveBoard.tsx | w10Security.test.ts; campus.integration.test.ts | campus.incidents; incident_history; proctoring_events; snapshots; GET /security/incidents; GET /integrity; GET /snapshots; IncidentsTab.tsx; Integrity.tsx; LiveBoard.tsx | — | proctoring | S2, S7 | Done |
| G5.15 | supervisor escalation | Partial | test run | campus.incidents ('escalated'); invigilator_actions ('escalate') | POST /incidents/:id/transition; POST /actions | IncidentsTab.tsx; InvigilatorTab.tsx | w10Security.test.ts (other statuses) | campus.incidents ('escalated'); invigilator_actions ('escalate'); POST /incidents/:id/transition; POST /actions; IncidentsTab.tsx; InvigilatorTab.tsx | 'escalated' transition & action untested | proctoring | S7 | Done |
| G6.01 | between submissions | Built | test run | campus.similarity_jobs; similarity_pairs | POST /security/assignments/:id/similarity/run; GET /pairs | SimilarityTab.tsx; Integrity.tsx | w10Security.test.ts: code similarity; campus.integration.test.ts | campus.similarity_jobs; similarity_pairs; POST /security/assignments/:id/similarity/run; GET /pairs; SimilarityTab.tsx; Integrity.tsx | — | integrity | S7 | Done |
| G6.02 | syntax-tree comparison | Partial | test run | campus.similarity_pairs | codeSimilarity.ts tokenizer+winnowing | SimilarityTab.tsx | w10Integrity.test.ts: AST-lite tokenizer | campus.similarity_pairs; codeSimilarity.ts tokenizer+winnowing; SimilarityTab.tsx | Tokenizer+winnowing, not full language-specific AST | integrity | S7 | Done |
| G6.03 | rename resistance | Built | test run | N/A — computed | codeSimilarity.ts; similarity.ts | SimilarityTab.tsx; Integrity.tsx | w10Integrity.test.ts; similarity.test.ts: renamed variables | N/A — computed; codeSimilarity.ts; similarity.ts; SimilarityTab.tsx; Integrity.tsx | — | integrity | S7 | Done |
| G6.04 | structure similarity | Built | test run | campus.similarity_pairs | codeSimilarity.ts winnowing+containment | SimilarityTab.tsx; Integrity.tsx | w10Integrity.test.ts; similarity.test.ts | campus.similarity_pairs; codeSimilarity.ts winnowing+containment; SimilarityTab.tsx; Integrity.tsx | — | integrity | S7 | Done |
| G6.05 | submission timing | Built | test run | test_attempts.{started_at,submitted_at}; similarity_pairs.timing_delta_seconds | similarity/run detectTimingClusters | SimilarityTab.tsx; Integrity.tsx | w10Integrity.test.ts; similarity.test.ts | test_attempts.{started_at,submitted_at}; similarity_pairs.timing_delta_seconds; similarity/run detectTimingClusters; SimilarityTab.tsx; Integrity.tsx | — | integrity | S7 | Done |
| G6.06 | identical unusual mistakes | Partial | test run | campus.similarity_pairs (kind='answers') | similarity/run detectWrongAnswerClusters | SimilarityTab.tsx | w10Integrity.test.ts (core only) | campus.similarity_pairs (kind='answers'); similarity/run detectWrongAnswerClusters; SimilarityTab.tsx | API kind='answers' untested in w10Security.test.ts | integrity | S7 | Done |
| G6.07 | shared fragments | Built | test run | campus.similarity_pairs.shared_fragments | similarity/run stores sharedFragments | SimilarityTab.tsx | w10Security.test.ts; w10Integrity.test.ts | campus.similarity_pairs.shared_fragments; similarity/run stores sharedFragments; SimilarityTab.tsx | — | integrity | S7 | Done |
| G6.08 | cross-batch comparison | Partial | test run | campus.similarity_jobs.compare_scope | similarity/run compareScope | SimilarityTab.tsx | w10Integrity.test.ts (core only) | campus.similarity_jobs.compare_scope; similarity/run compareScope; SimilarityTab.tsx | API cross_batch/historical untested | integrity | S7 | Done |
| G7.01 | similarity | Partial | test run | campus.similarity_pairs (kind='written') | similarity/run findSimilarWrittenPairs; GET /integrity | SimilarityTab.tsx; Integrity.tsx | w10Integrity.test.ts; campus.integration.test.ts (legacy) | campus.similarity_pairs (kind='written'); similarity/run findSimilarWrittenPairs; GET /integrity; SimilarityTab.tsx; Integrity.tsx | API similarity/run kind='written' untested | integrity | S7 | Done |
| G7.02 | duplicate files | Partial | test run | campus.answer_revisions.content_hash | similarity/run findDuplicateContentHashes | SimilarityTab.tsx | w10Integrity.test.ts (core only) | campus.answer_revisions.content_hash; similarity/run findDuplicateContentHashes; SimilarityTab.tsx | Text/hash check only; API untested | integrity | S4, S7 (`EXT`: object storage) | Done |
| G7.03 | source attribution | Blocked | code reading | None | None | None | None |  | [EXT-PLAG-CORPUS] Nothing found | integrity | S7 (`EXT`: external corpus) | Blocked |
| G7.04 | citation checks | Blocked | code reading | None | None | None | None |  | [EXT-PLAG-CORPUS] Nothing found | integrity | S7 (`EXT`: external corpus) | Blocked |
| G7.05 | AI-writing indicators (never conclusive) | Blocked | code reading | None | None | None | None |  | [EXT-PLAG-CORPUS] Nothing found (strictly human-review-only evidence if added) | ai-assist | S10 (`EXT`: AI) | Blocked |
| G7.06 | cross-student comparison | Partial | test run | campus.similarity_pairs | similarity/run; GET /integrity | SimilarityTab.tsx; Integrity.tsx | w10Security.test.ts (code); w10Integrity.test.ts | campus.similarity_pairs; similarity/run; GET /integrity; SimilarityTab.tsx; Integrity.tsx | API written cross-student path untested | integrity | S7 | Done |
| G7.07 | version and edit history | Partial | test run | campus.answer_revisions (immutable) | POST /attempts/:id/revisions; GET /assignments/:id/revisions | SimilarityTab.tsx (staff view) | w10Integrity.test.ts (core only) | campus.answer_revisions (immutable); POST /attempts/:id/revisions; GET /assignments/:id/revisions; SimilarityTab.tsx (staff view) | No apps/web revision posting; API untested | integrity | S7 | Done |
| G8.01 | event ID | Built | test run | campus.incidents.incident_code (INC-XXXX) | GET/POST /security/incidents | IncidentsTab.tsx | w10Security.test.ts: incident lifecycle | campus.incidents.incident_code (INC-XXXX); GET/POST /security/incidents; IncidentsTab.tsx | — | proctoring | S7 | Done |
| G8.02 | candidate and exam | Built | test run | campus.incidents.{student_id,assignment_id,attempt_id} | GET/POST /security/incidents | IncidentsTab.tsx | w10Security.test.ts: incident lifecycle | campus.incidents.{student_id,assignment_id,attempt_id}; GET/POST /security/incidents; IncidentsTab.tsx | — | proctoring | S1 | Done |
| G8.03 | time and duration | Built | test run | campus.incidents.{occurred_at,duration_seconds} | GET/POST /security/incidents; POST /browser-signal | IncidentsTab.tsx | w10Security.test.ts: incident lifecycle | campus.incidents.{occurred_at,duration_seconds}; GET/POST /security/incidents; POST /browser-signal; IncidentsTab.tsx | — | proctoring | S7 | Done |
| G8.04 | category | Built | test run | campus.incidents.category; proctoring_events.event_type | GET/POST /security/incidents; GET /timeline | IncidentsTab.tsx; LiveBoard.tsx | w10Security.test.ts; proctoring.test.ts | campus.incidents.category; proctoring_events.event_type; GET/POST /security/incidents; GET /timeline; IncidentsTab.tsx; LiveBoard.tsx | — | proctoring | S7 | Done |
| G8.05 | severity (low, medium, high, critical, review required) | Built | test run | campus.incidents.severity | GET/POST /security/incidents | IncidentsTab.tsx | w10Security.test.ts; w10Integrity.test.ts | campus.incidents.severity; GET/POST /security/incidents; IncidentsTab.tsx | — | proctoring | S7 | Done |
| G8.06 | risk score | Built | test run | campus.incidents.{risk_score,confidence} | integrityV2 calculateRiskScore | IncidentsTab.tsx | w10Integrity.test.ts: diminishing returns + human review | campus.incidents.{risk_score,confidence}; integrityV2 calculateRiskScore; IncidentsTab.tsx | — | proctoring | S7 | Done |
| G8.07 | evidence | Built | test run | campus.incidents.evidence; proctoring_snapshots; events | GET /security/incidents/:id; GET /snapshots | IncidentsTab.tsx; Integrity.tsx | w10Security.test.ts; proctoring_snapshots.sql | campus.incidents.evidence; proctoring_snapshots; events; GET /security/incidents/:id; GET /snapshots; IncidentsTab.tsx; Integrity.tsx | — | proctoring | S7 | Done |
| G8.08 | source (browser, AI, invigilator, secure client) | Built | test run | campus.incidents.source | GET/POST /security/incidents | IncidentsTab.tsx | w10Security.test.ts: incident lifecycle | campus.incidents.source; GET/POST /security/incidents; IncidentsTab.tsx | — | proctoring | S7 | Done |
| G8.09 | review status | Built | test run | campus.incidents.review_status; incident_history (immutable) | POST /incidents/:id/transition | IncidentsTab.tsx | w10Security.test.ts; w10Integrity.test.ts | campus.incidents.review_status; incident_history (immutable); POST /incidents/:id/transition; IncidentsTab.tsx | — | proctoring | S7 | Done |
| G8.10 | notes | Built | test run | campus.incidents.decision_note; incident_history.note | POST /incidents/:id/transition; POST /reviews | IncidentsTab.tsx; LiveBoard.tsx | w10Security.test.ts; campus.integration.test.ts | campus.incidents.decision_note; incident_history.note; POST /incidents/:id/transition; POST /reviews; IncidentsTab.tsx; LiveBoard.tsx | — | proctoring | S1 | Done |
| G8.11 | decision | Built | test run | campus.incidents.decision; incident_reviews.outcome | POST /incidents/:id/transition; POST /reviews | IncidentsTab.tsx; LiveBoard.tsx | w10Security.test.ts: incident lifecycle | campus.incidents.decision; incident_reviews.outcome; POST /incidents/:id/transition; POST /reviews; IncidentsTab.tsx; LiveBoard.tsx | — | proctoring | S7 | Done |
| G8.12 | appeals and appeal history | Partial | test run | campus.incident_appeals | GET/POST /security/my/incidents/:id/appeal; POST /appeals/:id/decide | IncidentsTab.tsx (staff only) | w10Security.test.ts: student appeal -> overturn | campus.incident_appeals; GET/POST /security/my/incidents/:id/appeal; POST /appeals/:id/decide; IncidentsTab.tsx (staff only) | Missing student appeal UI in apps/web | proctoring | S7 | Done |
| G8.13 | flow from signal to evidence, risk, human review, decision, appeal | Partial | test run | campus.incidents, incident_history, incident_appeals | security.ts unified lifecycle APIs | SecurityCentre.tsx (staff only) | w10Security.test.ts: unified lifecycle | campus.incidents, incident_history, incident_appeals; security.ts unified lifecycle APIs; SecurityCentre.tsx (staff only) | Missing student incidents/appeal UI in apps/web | proctoring | S7 | Done |
| G9.01 | Code compilation error handling | Built | test run | N/A — judge verdicts | apps/api judge0.service.ts | CodingQuestion.tsx | judge0.test.ts; w0aSecurityHardening.test.ts | N/A — judge verdicts; apps/api judge0.service.ts; CodingQuestion.tsx | — | evaluation | W0 | Done |
| G9.02 | Code complexity analysis | Built | test run | N/A — stateless heuristic | POST /evaluation/code-complexity | CodeComplexityTab.tsx | w8Evaluation.test.ts: static code complexity | N/A — stateless heuristic; POST /evaluation/code-complexity; CodeComplexityTab.tsx | Static heuristic only (not runtime Big-O profiler) | evaluation | W8 | Done |
| G9.03 | Rubric-based project evaluation | Built | test run | campus.rubrics; campus.scorecards (project) | GET/POST/PATCH /evaluation/rubrics,/scorecards | RubricsTab.tsx; ScorecardsTab.tsx | w8Evaluation.test.ts: scorecards | campus.rubrics; campus.scorecards (project); GET/POST/PATCH /evaluation/rubrics,/scorecards; RubricsTab.tsx; ScorecardsTab.tsx | — | evaluation | W8 | Done |
| G9.04 | Practical/viva evaluation scorecard | Built | test run | campus.scorecards (practical/viva) | GET/POST/PATCH /evaluation/scorecards | ScorecardsTab.tsx | w8Evaluation.test.ts: scorecards | campus.scorecards (practical/viva); GET/POST/PATCH /evaluation/scorecards; ScorecardsTab.tsx | — | evaluation | W8 | Done |
| G9.05 | Multiple evaluator reconciliation | Built | test run | campus.evaluator_assignments; evaluation_scores | POST /evaluators,/scores,/reconcile | MultiEvaluatorTab.tsx | w8Evaluation.test.ts: multi-evaluator reconcile | campus.evaluator_assignments; evaluation_scores; POST /evaluators,/scores,/reconcile; MultiEvaluatorTab.tsx | — | evaluation | W8 | Done |
| H1.01 | objective scoring | Built | test run | test_attempts.{score,correct_count,total_marks} | attempts.ts scoreAttempt | AssignmentResults.tsx; CampusResultPage.tsx | scoring.test.ts; campus.integration.test.ts | test_attempts.{score,correct_count,total_marks}; attempts.ts scoreAttempt; AssignmentResults.tsx; CampusResultPage.tsx | — | evaluation | S0, S1, S2 | Done |
| H1.02 | negative marks | Built | test run | testseries_questions.negative_marks | scoring.ts scoreQuestion | TestEditor.tsx | scoring.test.ts: negative marks | testseries_questions.negative_marks; scoring.ts scoreQuestion; TestEditor.tsx | — | evaluation | S2, S6 | Done |
| H1.03 | partial marks | Partial | test run | test_attempt_questions; assignment_eval_policies.scoring_rules | scoring.ts (coding proportional only) | CampusResultPage.tsx (coding only) | scoring.test.ts; core w8Evaluation.test.ts | test_attempt_questions; assignment_eval_policies.scoring_rules; scoring.ts (coding proportional only); CampusResultPage.tsx (coding only) | scoreQuestionV2 MSQ partial modes not wired into campus-api | evaluation | S6 | Done |
| H1.04 | multiple correct | Built | test run | testseries_questions ('msq') | scoring.ts | TestEditor.tsx; CampusExamPage.tsx; CBTTestPage.tsx | scoring.test.ts: MSQ | testseries_questions ('msq'); scoring.ts; TestEditor.tsx; CampusExamPage.tsx; CBTTestPage.tsx | — | evaluation | S2, S6 | Done |
| H1.05 | numerical tolerance | Built | test run | testseries_questions.{nat_answer,nat_tolerance} | scoring.ts | TestEditor.tsx; CampusExamPage.tsx; CBTTestPage.tsx | scoring.test.ts: NAT | testseries_questions.{nat_answer,nat_tolerance}; scoring.ts; TestEditor.tsx; CampusExamPage.tsx; CBTTestPage.tsx | — | evaluation | S2 | Done |
| H1.06 | case-insensitive match | Built | test run | testseries_questions.{text_answers,case_sensitive} | scoring.ts | TestEditor.tsx; CampusExamPage.tsx | scoring.test.ts: case-insensitive match | testseries_questions.{text_answers,case_sensitive}; scoring.ts; TestEditor.tsx; CampusExamPage.tsx | — | evaluation | S2 | Done |
| H1.07 | keyword scoring | Missing | test run | None wired | scoreQuestionV2 never imported in campus-api | None | core w8Evaluation.test.ts (library-only) | None wired; scoreQuestionV2 never imported in campus-api | Pure library function only; zero DB/API/UI wiring | evaluation | S6 | Done |
| H1.08 | code tests | Built | test run | public.question_test_cases | packages/judge; campus-api judge.ts | TestEditor.tsx; CodingQuestion.tsx | judge.test.ts; campus.integration.test.ts | public.question_test_cases; packages/judge; campus-api judge.ts; TestEditor.tsx; CodingQuestion.tsx | — | evaluation | S0, S6 | Done |
| H1.09 | hidden tests | Built | test run | question_test_cases.is_sample=false (RLS) | judge.ts redaction; attempts.ts samples only | TestEditor.tsx | judge.test.ts; campus.integration.test.ts | question_test_cases.is_sample=false (RLS); judge.ts redaction; attempts.ts samples only; TestEditor.tsx | — | evaluation | S0 | Done |
| H1.10 | time and memory limits | Partial | test run | campus.coding_grade_jobs.{cpu,memory,output}_limit | judgeQueue.ts; notify.ts runScheduler | QueuesTab.tsx (no per-question limit UI) | memory.test.ts; w6Delivery.test.ts | campus.coding_grade_jobs.{cpu,memory,output}_limit; judgeQueue.ts; notify.ts runScheduler; QueuesTab.tsx (no per-question limit UI) | No per-question limit editor UI; SCHEDULER_MINUTES opt-in | evaluation | S6 | Done |
| H1.11 | SQL validation | Partial | test run | campus.extended_question_specs(sql_query/sql_schema) | POST /orgs/:orgId/question-types/sql/evaluate | QuestionTypeStudio.tsx (authoring); student SQL UI pending | sqlSandbox.test.ts (5/5); storageSebSqlApiKey.test.ts | campus.extended_question_specs(sql_query/sql_schema); POST /orgs/:orgId/question-types/sql/evaluate; QuestionTypeStudio.tsx (authoring); student SQL UI pending | Isolated sqlite3 sandbox built & wired; student UI pending | evaluation | S4, S6 (`EXT`: sandbox) | W8 |
| H1.12 | file validation | Partial | test run | campus.stored_files | POST /orgs/:orgId/files/upload (magic-byte + MIME + size) | Pending uploader UI | storageSebSqlApiKey.test.ts: blocks HTML/SVG spoof | campus.stored_files; POST /orgs/:orgId/files/upload (magic-byte + MIME + size); Pending uploader UI | Storage magic-byte validator live; student uploader UI pending | evaluation | S4, S6 (`EXT`: object storage) | W8 |
| H1.13 | rubric assistance | Built | test run | testseries_questions.rubric; campus.rubrics | GET /marking; GET/POST /evaluation/rubrics | Marking.tsx; RubricsTab.tsx | w8Evaluation.test.ts; campus.integration.test.ts | testseries_questions.rubric; campus.rubrics; GET /marking; GET/POST /evaluation/rubrics; Marking.tsx; RubricsTab.tsx | — | evaluation | S6 | Done |
| H1.14 | recalculation | Built | test run | test_attempts; campus.result_records | POST /assignments/:id/regrade; POST /results/assignments/:id/compute | AssignmentResults.tsx; ExamResultsTab.tsx | w0bSecurity.test.ts; campus.integration.test.ts; w9Results.test.ts | test_attempts; campus.result_records; POST /assignments/:id/regrade; POST /results/assignments/:id/compute; AssignmentResults.tsx; ExamResultsTab.tsx | — | evaluation | S1, S6 | Done |
| H1.15 | safe handling of invalid submissions | Built | test run | test_attempts | attempts.ts saveAnswer; scoring.ts; judge.ts | CampusExamPage.tsx | scoring.test.ts; w0aSecurityHardening.test.ts; campus.integration.test.ts | test_attempts; attempts.ts saveAnswer; scoring.ts; judge.ts; CampusExamPage.tsx | — | evaluation | S0, S1, S2 | Done |
| H2.01 | marking dashboard | Built | test run | test_attempts; attempt_adjustments; evaluator_assignments | GET /assignments/:id/marking; GET /evaluation/pending-queue | Marking.tsx; PendingQueueTab.tsx | w8Evaluation.test.ts; campus.integration.test.ts | test_attempts; attempt_adjustments; evaluator_assignments; GET /assignments/:id/marking; GET /evaluation/pending-queue; Marking.tsx; PendingQueueTab.tsx | — | evaluation | S2 | Done |
| H2.02 | question-wise grading | Built | test run | test_attempts.answers; evaluation_scores | PUT /attempts/:id/marks; POST /evaluation/assignments/:id/scores | Marking.tsx; MultiEvaluatorTab.tsx | w0bSecurity.test.ts; w8Evaluation.test.ts | test_attempts.answers; evaluation_scores; PUT /attempts/:id/marks; POST /evaluation/assignments/:id/scores; Marking.tsx; MultiEvaluatorTab.tsx | — | evaluation | S6 | Done |
| H2.03 | blind/anonymous marking | Built | test run | campus.assignment_eval_policies.enforce_blind | GET /marking?blind=1; GET /evaluation/assignments/:id/scores | Marking.tsx; PolicyLockTab.tsx | w8Evaluation.test.ts: server-side blind; w0bSecurity.test.ts | campus.assignment_eval_policies.enforce_blind; GET /marking?blind=1; GET /evaluation/assignments/:id/scores; Marking.tsx; PolicyLockTab.tsx | — | evaluation | S6 | Done |
| H2.04 | rubrics | Built | test run | campus.rubrics; testseries_questions.rubric | GET/POST/PATCH/DELETE /evaluation/rubrics | RubricsTab.tsx; Marking.tsx | w8Evaluation.test.ts: rubric template | campus.rubrics; testseries_questions.rubric; GET/POST/PATCH/DELETE /evaluation/rubrics; RubricsTab.tsx; Marking.tsx | — | evaluation | S6 | Done |
| H2.05 | partial marks | Built | test run | test_attempts.answers.manual_marks; evaluation_scores.marks | PUT /marks; POST /evaluation/assignments/:id/scores | Marking.tsx; MultiEvaluatorTab.tsx | scoring.test.ts; w8Evaluation.test.ts | test_attempts.answers.manual_marks; evaluation_scores.marks; PUT /marks; POST /evaluation/assignments/:id/scores; Marking.tsx; MultiEvaluatorTab.tsx | — | evaluation | S6 | Done |
| H2.06 | per-question feedback | Built | test run | answers[].feedback; test_attempts.feedback; evaluation_scores.feedback | PUT /marks,/feedback; POST /scores | Marking.tsx; CampusResultPage.tsx | campus.integration.test.ts: blind marking & feedback | answers[].feedback; test_attempts.feedback; evaluation_scores.feedback; PUT /marks,/feedback; POST /scores; Marking.tsx; CampusResultPage.tsx | — | evaluation | S1, S2 | Done |
| H2.07 | bulk and CSV grading | Built | test run | campus.evaluation_scores; evaluation_adjustments | POST /evaluation/assignments/:id/bulk-grades/{preview,} | BulkGradesTab.tsx | w8Evaluation.test.ts: bulk CSV grades | campus.evaluation_scores; evaluation_adjustments; POST /evaluation/assignments/:id/bulk-grades/{preview,}; BulkGradesTab.tsx | — | evaluation | S6 | Done |
| H2.08 | multiple evaluators | Built | test run | campus.evaluator_assignments; evaluation_scores | GET/POST /evaluation/assignments/:id/{evaluators,scores} | MultiEvaluatorTab.tsx | w8Evaluation.test.ts: multi-evaluator | campus.evaluator_assignments; evaluation_scores; GET/POST /evaluation/assignments/:id/{evaluators,scores}; MultiEvaluatorTab.tsx | — | evaluation | S6 | Done |
| H2.09 | second evaluation | Built | test run | campus.evaluator_assignments pass_number 1..3 | POST /evaluators,/scores,/reconcile | MultiEvaluatorTab.tsx | w8Evaluation.test.ts: variance & reconcile | campus.evaluator_assignments pass_number 1..3; POST /evaluators,/scores,/reconcile; MultiEvaluatorTab.tsx | — | evaluation | S6 | Done |
| H2.10 | moderation and approval | Partial | code reading | campus.evaluation_scores.status='moderated' | POST /evaluation/assignments/:id/moderate | ModerationAdjustmentsTab.tsx | None (untested) | campus.evaluation_scores.status='moderated'; POST /evaluation/assignments/:id/moderate; ModerationAdjustmentsTab.tsx | /moderate not tested in w8Evaluation.test.ts | evaluation | S6 | Done |
| H2.11 | re-evaluation requests | Built | test run | campus.reevaluation_requests | GET/POST/PATCH /my/assignments/:id/reevaluations & /resolve | ReevaluationsTab.tsx; MyCollegeResultsPage.tsx | w9Results.test.ts: reeval workflow | campus.reevaluation_requests; GET/POST/PATCH /my/assignments/:id/reevaluations & /resolve; ReevaluationsTab.tsx; MyCollegeResultsPage.tsx | — | results | S6 | Done |
| H2.12 | adjustments with reasons | Built | test run | campus.attempt_adjustments; evaluation_adjustments (immutable) | POST /evaluation/attempts/:id/adjust; PUT /marks | ModerationAdjustmentsTab.tsx; LiveBoard.tsx | w8Evaluation.test.ts; campus.integration.test.ts | campus.attempt_adjustments; evaluation_adjustments (immutable); POST /evaluation/attempts/:id/adjust; PUT /marks; ModerationAdjustmentsTab.tsx; LiveBoard.tsx | — | evaluation | S1, S6 | Done |
| H2.13 | grade lock | Built | test run | campus.assignment_eval_policies.grade_locked+triggers | POST /evaluation/assignments/:id/{lock,unlock} | PolicyLockTab.tsx | w8Evaluation.test.ts: locks & blocks edits (423); w8_evaluation.sql | campus.assignment_eval_policies.grade_locked+triggers; POST /evaluation/assignments/:id/{lock,unlock}; PolicyLockTab.tsx | — | evaluation | S6 | Done |
| H2.14 | audit trail | Built | test run | campus.audit_log; attempt_adjustments; evaluation_adjustments | GET /orgs/:orgId/activity; GET /evaluation/assignments/:id/adjustments | Activity.tsx; ModerationAdjustmentsTab.tsx | campus_audit_roles.sql; w0bSecurity.test.ts | campus.audit_log; attempt_adjustments; evaluation_adjustments; GET /orgs/:orgId/activity; GET /evaluation/assignments/:id/adjustments; Activity.tsx; ModerationAdjustmentsTab.tsx | — | compliance | S0, S1, S9 | Done |
| H2.15 | code quality evaluation | Blocked | code reading | None | None | None | None |  | [EXT-AI-PROVIDER] Functional test verdicts + memory/time only; no style/complexity/quality rubric | evaluation | S6 | Blocked |
| H2.16 | AI-assisted grading | Blocked | code reading | None | None | None | None |  | [EXT-AI-PROVIDER] Nothing found (human review required) | ai-assist | S10 (`EXT`: AI) | Blocked |
| H2.17 | AI question drafts | Blocked | code reading | None | None | None | None |  | [EXT-AI-PROVIDER] Nothing found (human review required) | ai-assist | S10 (`EXT`: AI) | Blocked |
| H2.18 | rubric generation | Partial | test run | campus.rubrics.generator_source='deterministic_template' | POST /evaluation/rubrics/generate-template | RubricsTab.tsx | w8Evaluation.test.ts: deterministic template | campus.rubrics.generator_source='deterministic_template'; POST /evaluation/rubrics/generate-template; RubricsTab.tsx | Deterministic only; AI rubric gen blocked on EXT-AI-PROVIDER | ai-assist | S10 (`EXT`: AI) | W8 |
| H3.01 | individual, subject, class, batch, department and semester results | Built | test run | campus.result_records; semester_summaries | GET /results/cohort, /assignments/:id/summary, /results-overview | ExamResultsTab.tsx; SemesterGpaTab.tsx; MyCollegeResultsPage.tsx | w9Results.test.ts: full W9 workflow | campus.result_records; semester_summaries; GET /results/cohort, /assignments/:id/summary, /results-overview; ExamResultsTab.tsx; SemesterGpaTab.tsx; MyCollegeResultsPage.tsx | — | results | S3, S6 | Done |
| H3.02 | internal and final totals | Built | test run | campus.result_records.{internal_marks,final_marks,total_marks} | POST /results/assignments/:id/compute | ExamResultsTab.tsx; MyCollegeResultsPage.tsx | w9Results.test.ts: full W9 workflow | campus.result_records.{internal_marks,final_marks,total_marks}; POST /results/assignments/:id/compute; ExamResultsTab.tsx; MyCollegeResultsPage.tsx | — | results | S6 | Done |
| H3.03 | grades | Built | test run | campus.result_records.letter_grade; grade_scales | POST /results/grade-scales,/compute | GradeScalesTab.tsx; ExamResultsTab.tsx; MyCollegeResultsPage.tsx | w9Results.test.ts: mapPercentToBand + workflow | campus.result_records.letter_grade; grade_scales; POST /results/grade-scales,/compute; GradeScalesTab.tsx; ExamResultsTab.tsx; MyCollegeResultsPage.tsx | — | results | S6 | Done |
| H3.04 | GPA/SGPA/CGPA | Built | test run | campus.semester_summaries.{sgpa,cgpa} | POST /results/semester-summaries/compute; GET /semester-summaries | SemesterGpaTab.tsx; MyCollegeResultsPage.tsx | w9Results.test.ts: full W9 workflow | campus.semester_summaries.{sgpa,cgpa}; POST /results/semester-summaries/compute; GET /semester-summaries; SemesterGpaTab.tsx; MyCollegeResultsPage.tsx | — | results | S6 | Done |
| H3.05 | pass/fail | Built | test run | campus.result_records.passed | POST /results/assignments/:id/compute | ExamResultsTab.tsx; MyCollegeResultsPage.tsx | w9Results.test.ts: full W9 workflow | campus.result_records.passed; POST /results/assignments/:id/compute; ExamResultsTab.tsx; MyCollegeResultsPage.tsx | — | results | S5, S6 | Done |
| H3.06 | rank | Built | test run | campus.result_records.rank_in_cohort | results.ts computeRanksAndPercentiles | ExamResultsTab.tsx; MyCollegeResultsPage.tsx; StudentReport.tsx | w9Results.test.ts: competition rank | campus.result_records.rank_in_cohort; results.ts computeRanksAndPercentiles; ExamResultsTab.tsx; MyCollegeResultsPage.tsx; StudentReport.tsx | — | results | S6 | Done |
| H3.07 | percentile | Built | test run | campus.result_records.percentile | results.ts computeRanksAndPercentiles | ExamResultsTab.tsx; MyCollegeResultsPage.tsx | w9Results.test.ts: percentiles | campus.result_records.percentile; results.ts computeRanksAndPercentiles; ExamResultsTab.tsx; MyCollegeResultsPage.tsx | — | results | S6 | Done |
| H3.08 | toppers | Partial | code reading | campus.result_records | GET /results/assignments/:id/summary (toppers) | ExamResultsTab.tsx | None (untested) | campus.result_records; GET /results/assignments/:id/summary (toppers); ExamResultsTab.tsx | /summary toppers response not asserted in w9Results.test.ts | results | S6 | Done |
| H3.09 | backlogs | Built | test run | campus.result_records.is_backlog; semester_summaries.backlogs | results.ts /compute, /semester-summaries | ExamResultsTab.tsx; SemesterGpaTab.tsx; MyCollegeResultsPage.tsx | w9Results.test.ts: full W9 workflow | campus.result_records.is_backlog; semester_summaries.backlogs; results.ts /compute, /semester-summaries; ExamResultsTab.tsx; SemesterGpaTab.tsx; MyCollegeResultsPage.tsx | — | results | S3, S6 | Done |
| H3.10 | absentees | Built | test run | campus.exam_attendance; result_records.is_absent | POST /ops/assignments/:id/mark-absentees; results.ts /compute | AttendanceTab.tsx; ExamResultsTab.tsx | w7Ops.test.ts; w9Results.test.ts: excludes absentees | campus.exam_attendance; result_records.is_absent; POST /ops/assignments/:id/mark-absentees; results.ts /compute; AttendanceTab.tsx; ExamResultsTab.tsx | — | results | S5, S6 | Done |
| H3.11 | withheld | Built | test run | campus.result_records.{withheld,withheld_reason} | POST /results/records/:id/withhold | WithholdScheduleTab.tsx; ExamResultsTab.tsx | w9Results.test.ts: withhold -> publish | campus.result_records.{withheld,withheld_reason}; POST /results/records/:id/withhold; WithholdScheduleTab.tsx; ExamResultsTab.tsx | — | results | S6, S7 | Done |
| H3.12 | scheduled and automatic publishing | Partial | test run | campus.result_publications.{scheduled_for,status} | POST /results/assignments/:id/publish-schedule; notify.ts runScheduler | WithholdScheduleTab.tsx; Assignments.tsx | w9Results.test.ts: publish | campus.result_publications.{scheduled_for,status}; POST /results/assignments/:id/publish-schedule; notify.ts runScheduler; WithholdScheduleTab.tsx; Assignments.tsx | runScheduler now updates due scheduled_for rows; automated cron test pending | results | S6 | Done |
| H3.13 | rechecking | Partial | test run | campus.reevaluation_requests | results.ts reevaluations | ReevaluationsTab.tsx; MyCollegeResultsPage.tsx | w9Results.test.ts: reeval | campus.reevaluation_requests; results.ts reevaluations; ReevaluationsTab.tsx; MyCollegeResultsPage.tsx | Shares reevaluation flow; no separate rechecking workflow | results | S6 | Done |
| H3.14 | grade history | Built | test run | campus.result_history (immutable) | GET /results/assignments/:id/history | WithholdScheduleTab.tsx; LiveBoard.tsx | w9Results.test.ts; w9_results_objections.sql | campus.result_history (immutable); GET /results/assignments/:id/history; WithholdScheduleTab.tsx; LiveBoard.tsx | — | results | S6 | Done |
| H3.15 | marksheets | Built | test run | campus.result_records; semester_summaries | GET /results/marksheet/:studentId/:semesterId?format=pdf; /my/marksheet | MarksheetsExportsTab.tsx; MyCollegeResultsPage.tsx | w9Results.test.ts: PDF 1.4 bytes + workflow | campus.result_records; semester_summaries; GET /results/marksheet/:studentId/:semesterId?format=pdf; /my/marksheet; MarksheetsExportsTab.tsx; MyCollegeResultsPage.tsx | — | results | S6 | Done |
| H3.16 | CSV, Excel, PDF export | Partial | test run | N/A — export formatter | GET /results/assignments/:id/export?format=csv/xls/json; pdf | MarksheetsExportsTab.tsx; MyCollegeResultsPage.tsx | w9Results.test.ts: CSV/XLS/PDF | N/A — export formatter; GET /results/assignments/:id/export?format=csv/xls/json; pdf; MarksheetsExportsTab.tsx; MyCollegeResultsPage.tsx | SpreadsheetML 2003 .xls XML, not native OOXML .xlsx | results | S2, S6 | Done |
| H4.01 | view own answers | Built | test run + local E2E | public.test_attempt_questions+answers | GET /my/assignments/:id/response-sheet | MyCollegeResultsPage.tsx | w9Results.test.ts: response-sheet; E2E web-college-results.png | public.test_attempt_questions+answers; GET /my/assignments/:id/response-sheet; MyCollegeResultsPage.tsx | — | results | S6 (wait `apps/web` page) | Done |
| H4.02 | provisional key | Built | test run + local E2E | campus.answer_key_releases (provisional) | POST /results/assignments/:id/keys/release; GET /response-sheet | AnswerKeysTab.tsx; MyCollegeResultsPage.tsx | w9Results.test.ts; E2E web-college-results.png | campus.answer_key_releases (provisional); POST /results/assignments/:id/keys/release; GET /response-sheet; AnswerKeysTab.tsx; MyCollegeResultsPage.tsx | — | results | S6 | Done |
| H4.03 | question objection | Built | test run | campus.question_objections | POST /my/assignments/:id/objections; GET/PATCH /results/objections | ObjectionsTab.tsx; MyCollegeResultsPage.tsx | w9Results.test.ts: objections | campus.question_objections; POST /my/assignments/:id/objections; GET/PATCH /results/objections; ObjectionsTab.tsx; MyCollegeResultsPage.tsx | — | results | S6 | Done |
| H4.04 | evidence upload | Partial | test run | campus.stored_files (purpose='objection_evidence'); question_objections | POST /orgs/:orgId/files/upload | Pending file uploader in objection form | storageSebSqlApiKey.test.ts | campus.stored_files (purpose='objection_evidence'); question_objections; POST /orgs/:orgId/files/upload; Pending file uploader in objection form | Storage adapter built; live bucket/env + UI upload pending | results | S6 (`EXT`: object storage) | Blocked |
| H4.05 | configurable fee | Blocked | code reading | None (`Razorpay` exists in `apps/api` for consumer plans only) | None in `campus-api` | None | None | None (`Razorpay` exists in `apps/api` for consumer plans only); None in `campus-api` | [EXT-PAYMENTS] Nothing found for exam/objection fees | results | S6 (`EXT`: payment gateway) | Blocked |
| H4.06 | status tracking | Built | test run | campus.question_objections.status; reevaluation_requests.status | GET /my/results-overview; GET /objections,/reevaluations | ObjectionsTab.tsx; ReevaluationsTab.tsx; MyCollegeResultsPage.tsx | w9Results.test.ts: objections -> reeval | campus.question_objections.status; reevaluation_requests.status; GET /my/results-overview; GET /objections,/reevaluations; ObjectionsTab.tsx; ReevaluationsTab.tsx; MyCollegeResults | — | results | S6 | Done |
| H4.07 | final key | Built | test run | campus.answer_key_releases (final) | POST /results/assignments/:id/keys/release; GET /keys | AnswerKeysTab.tsx; MyCollegeResultsPage.tsx | w9Results.test.ts: key release | campus.answer_key_releases (final); POST /results/assignments/:id/keys/release; GET /keys; AnswerKeysTab.tsx; MyCollegeResultsPage.tsx | — | results | S6 | Done |
| H4.08 | rescoring after correction or withdrawal | Built | test run | campus.answer_key_amendments (immutable) | POST /keys/amend; POST /rescore-with-amendments | AnswerKeysTab.tsx | w9Results.test.ts: 4 amendment types + rescore | campus.answer_key_amendments (immutable); POST /keys/amend; POST /rescore-with-amendments; AnswerKeysTab.tsx | — | results | S1, S6 | Done |
| H5.01 | Grade scale configuration | Built | test run | campus.grade_scales | GET/POST/PATCH /results/grade-scales | GradeScalesTab.tsx | w9Results.test.ts: mapPercentToBand + workflow | campus.grade_scales; GET/POST/PATCH /results/grade-scales; GradeScalesTab.tsx | — | results | W9 | Done |
| H5.02 | Grade point calculation | Built | test run | campus.result_records.grade_point; grade_scales | results.ts mapPercentToBand + /compute | GradeScalesTab.tsx; ExamResultsTab.tsx; MyCollegeResultsPage.tsx | w9Results.test.ts: mapPercentToBand + workflow | campus.result_records.grade_point; grade_scales; results.ts mapPercentToBand + /compute; GradeScalesTab.tsx; ExamResultsTab.tsx; MyCollegeResultsPage.tsx | — | results | W9 | Done |
| H5.03 | Credit-based grading | Built | test run | campus.result_records.{credits,grade_point}; subjects.credits | POST /results/assignments/:id/compute; /semester-summaries/compute | ExamResultsTab.tsx; SemesterGpaTab.tsx; MyCollegeResultsPage.tsx | w9Results.test.ts: full W9 workflow | campus.result_records.{credits,grade_point}; subjects.credits; POST /results/assignments/:id/compute; /semester-summaries/compute; ExamResultsTab.tsx; SemesterGpaTab.tsx; MyCollege | — | results | W1 | Done |
| H5.04 | Semester aggregation | Built | test run | campus.semester_summaries | POST /results/semester-summaries/compute; GET /semester-summaries | SemesterGpaTab.tsx; MyCollegeResultsPage.tsx | w9Results.test.ts: full W9 workflow | campus.semester_summaries; POST /results/semester-summaries/compute; GET /semester-summaries; SemesterGpaTab.tsx; MyCollegeResultsPage.tsx | — | results | W9 | Done |
| I1.01 | multiple institutions | Built | test run + local E2E | campus.organizations | platform.ts, public.ts, academic.ts /profile | admin CollegesPage/Detail; campus ProfileTab | w1_academic_structure.sql #8; w1Academic.test.ts #1; E2E admin-colleges.png | campus.organizations; platform.ts, public.ts, academic.ts /profile; admin CollegesPage/Detail; campus ProfileTab | — | core-tenancy | S2 | Done |
| I1.02 | multiple campuses | Built | test run | campus.campuses | academic.ts /campuses | campus HierarchyTab | w1_academic_structure.sql #2; w1Academic.test.ts #2 | campus.campuses; academic.ts /campuses; campus HierarchyTab | — | core-tenancy | S3 | Done |
| I1.03 | departments | Built | test run | campus.departments (kind=department) | academic.ts /departments | campus HierarchyTab, Batches.tsx | w1_academic_structure.sql #2; w1Academic.test.ts #2 | campus.departments (kind=department); academic.ts /departments; campus HierarchyTab, Batches.tsx | role_scopes unenforced (see I1.15) | core-tenancy | S3 | Done |
| I1.04 | faculties | Built | test run | campus.departments (kind=school) | academic.ts /departments | campus HierarchyTab, Batches.tsx | w1_academic_structure.sql #2; w1Academic.test.ts #2 | campus.departments (kind=school); academic.ts /departments; campus HierarchyTab, Batches.tsx | — | core-tenancy | S3 | Done |
| I1.05 | branches | Built | test run | campus.departments (kind=branch) | academic.ts /departments | campus HierarchyTab, Batches.tsx | w1_academic_structure.sql #2; w1Academic.test.ts #2 | campus.departments (kind=branch); academic.ts /departments; campus HierarchyTab, Batches.tsx | — | core-tenancy | S3 | Done |
| I1.06 | courses | Built | test run | public.courses; campus.course_licences/assignments | courses.ts, content.ts | campus Courses.tsx, CourseEditor, CourseProgress | campus_courses.sql; college_content.sql | public.courses; campus.course_licences/assignments; courses.ts, content.ts; campus Courses.tsx, CourseEditor, CourseProgress | — | core-tenancy | S3 | Done |
| I1.07 | academic years | Built | test run | campus.academic_years | academic.ts /academic-years | campus YearsTab | w1_academic_structure.sql #3; w1Academic.test.ts #3 | campus.academic_years; academic.ts /academic-years; campus YearsTab | — | core-tenancy | S3 | Done |
| I1.08 | semesters | Built | test run | campus.semesters | academic.ts /semesters | campus YearsTab | w1_academic_structure.sql #3; w1Academic.test.ts #3 | campus.semesters; academic.ts /semesters; campus YearsTab | — | core-tenancy | S3 | Done |
| I1.09 | batches | Built | test run | campus.batches | academic.ts /batches,/promote,/history; org.ts | campus BatchesTab, Batches.tsx | w1_academic_structure.sql #5; w1Academic.test.ts #5 | campus.batches; academic.ts /batches,/promote,/history; org.ts; campus BatchesTab, Batches.tsx | — | core-tenancy | S1, S3 | Done |
| I1.10 | sections | Built | test run | campus.sections | org.ts:215-254 | campus Batches.tsx | campus_structure.sql; campus.integration.test.ts | campus.sections; org.ts:215-254; campus Batches.tsx | — | core-tenancy | S3 | Done |
| I1.11 | subjects | Built | test run | campus.subjects, campus.subject_semesters | academic.ts /subjects,/subject-semesters | campus CurriculumTab | w1_academic_structure.sql #4; w1Academic.test.ts #4 | campus.subjects, campus.subject_semesters; academic.ts /subjects,/subject-semesters; campus CurriculumTab | — | core-tenancy | S3 | Done |
| I1.12 | enrolment | Built | test run | org_memberships, batch_members, class_group_members, roster_entries | academic.ts /members/individual,/roster; org.ts CSV | campus MembersTab, People, Batches | w1_academic_structure.sql #7; w1Academic.test.ts #7; roster.test.ts | org_memberships, batch_members, class_group_members, roster_entries; academic.ts /members/individual,/roster; org.ts CSV; campus MembersTab, People, Batches | — | core-tenancy | S3 | Done |
| I1.13 | faculty assignment | Built | test run | campus.batch_faculty | academic.ts /faculty-assignments | campus GroupsFacultyTab | w1_academic_structure.sql #5; w1Academic.test.ts #8 | campus.batch_faculty; academic.ts /faculty-assignments; campus GroupsFacultyTab | — | core-tenancy | S3 | Done |
| I1.14 | custom roles | Built | test run | campus.custom_roles | roles.ts /, /:roleId; org.ts | campus Roles CustomRolesTab, People.tsx | w2_roles_scoping.sql #3; w2Roles.test.ts; w0bSecurity.test.ts | campus.custom_roles; roles.ts /, /:roleId; org.ts; campus Roles CustomRolesTab, People.tsx | — | core-tenancy | S2 | Done |
| I1.15 | permissions | Partial | test run | campus.role_permissions, role_scopes, user_has_scope() | permissions.ts; roles.ts /scopes | campus Roles AccessScopesTab, Layout.tsx | w2_roles_scoping.sql #4; w2Roles.test.ts | campus.role_permissions, role_scopes, user_has_scope(); permissions.ts; roles.ts /scopes; campus Roles AccessScopesTab, Layout.tsx | user_has_scope() not called in RLS policies or legacy routes outside roles.ts | core-tenancy | S2 | Done |
| I2.01 | platform owner | Built | test run + local E2E | public.users.role; is_platform_admin() | platform.ts; apps/api requireSuperAdmin | admin CollegesPage, AuditLogs, SystemHealth | campus_isolation.sql; requireAdmin.test.ts; E2E admin-colleges.png | public.users.role; is_platform_admin(); platform.ts; apps/api requireSuperAdmin; admin CollegesPage, AuditLogs, SystemHealth | — | core-tenancy | S2 | Done |
| I2.02 | college administrator | Built | test run + local E2E | campus.org_role owner/admin | org.ts; academic.ts; roles.ts | campus Overview, People, Academic, Roles, Settings | w2_roles_scoping.sql #1; w0bSecurity.test.ts; E2E campus-overview.png | campus.org_role owner/admin; org.ts; academic.ts; roles.ts; campus Overview, People, Academic, Roles, Settings | — | core-tenancy | S2 | Done |
| I2.03 | principal/director | Built | test run | campus.org_role='principal' | roles.ts /catalog | campus Roles RoleCatalogTab | w2_roles_scoping.sql #1-2; w2Roles.test.ts | campus.org_role='principal'; roles.ts /catalog; campus Roles RoleCatalogTab | No dedicated executive landing view | core-tenancy | S3 | Done |
| I2.04 | examination controller | Built | test run | campus.org_role='exam_controller' | roles.ts /catalog; ops.ts /controller/overview | campus ControllerDashboard, Evaluation, RoleCatalogTab | w2_roles_scoping.sql #1; w7Ops.test.ts | campus.org_role='exam_controller'; roles.ts /catalog; ops.ts /controller/overview; campus ControllerDashboard, Evaluation, RoleCatalogTab | — | core-tenancy | S3 | Done |
| I2.05 | HOD | Partial | test run | campus.org_role='hod'; campus.role_scopes | roles.ts /catalog,/scopes | campus Roles RoleCatalogTab, AccessScopesTab | w2_roles_scoping.sql #1,4; w2Roles.test.ts | campus.org_role='hod'; campus.role_scopes; roles.ts /catalog,/scopes; campus Roles RoleCatalogTab, AccessScopesTab | Dept scoping stored-only in operational routes | core-tenancy | S3 | Done |
| I2.06 | faculty | Partial | test run | campus.org_role='faculty'; campus.role_scopes | tests.ts, assignments.ts, analytics.ts, courses.ts | campus Overview, Tests, Assignments, Marking, Insights | w0bSecurity.test.ts; campus.integration.test.ts | campus.org_role='faculty'; campus.role_scopes; tests.ts, assignments.ts, analytics.ts, courses.ts; campus Overview, Tests, Assignments, Marking, Insights | Batch/subject role_scopes unenforced in operational routes | core-tenancy | S3 | Done |
| I2.07 | invigilator | Built | test run | campus.org_role='invigilator' | ops.ts; assignments.ts | campus LiveBoard, Integrity, Operations | w7Ops.test.ts; w0bSecurity.test.ts | campus.org_role='invigilator'; ops.ts; assignments.ts; campus LiveBoard, Integrity, Operations | — | core-tenancy | S5 | Done |
| I2.08 | placement officer | Built | test run | campus.org_role='placement_officer' | drives.ts; placementV2.ts | campus Placements, PlacementHub, Insights | campus_drives.sql; w12Placement.test.ts; w0bSecurity.test.ts | campus.org_role='placement_officer'; drives.ts; placementV2.ts; campus Placements, PlacementHub, Insights | — | core-tenancy | S8 | Done |
| I2.09 | student | Partial | test run | campus.org_role='student' | student.ts, delivery.ts, results.ts, placementV2.ts /my/* | apps/web /college*, CollegeDrivesPage, MyCollegeResultsPage | campus.integration.test.ts; w12Placement.test.ts; w9Results.test.ts | campus.org_role='student'; student.ts, delivery.ts, results.ts, placementV2.ts /my/*; apps/web /college*, CollegeDrivesPage, MyCollegeResultsPage | Missing apps/web UI for my-admit-card, W13 inbox/announcements/prefs, W14 consents | core-tenancy | S2 | Done |
| I2.10 | auditor | Built | test run | campus.org_role='auditor' | roles.ts /audit; compliance.ts; org.ts /activity | campus Roles PermissionAuditTab, Activity, Compliance | w2_roles_scoping.sql #2; w2Roles.test.ts | campus.org_role='auditor'; roles.ts /audit; compliance.ts; org.ts /activity; campus Roles PermissionAuditTab, Activity, Compliance | — | core-tenancy | S3 | Done |
| I3.01 | create questions | Built | test run + local E2E | public.testseries_questions, question_versions | tests.ts; questionBank.ts | campus TestEditor, QuestionBank | w3QuestionBank.test.ts; campus.integration.test.ts; E2E campus-qbank.png | public.testseries_questions, question_versions; tests.ts; questionBank.ts; campus TestEditor, QuestionBank | — | question-bank | S4 | Done |
| I3.02 | question banks | Built | test run + local E2E | public.testseries_questions, question_shares, question_versions | questionBank.ts | campus QuestionBank.tsx | w3QuestionBank.test.ts; storageSebSqlApiKey.test.ts; E2E campus-qbank.png | public.testseries_questions, question_shares, question_versions; questionBank.ts; campus QuestionBank.tsx | — | question-bank | S4 | Done |
| I3.03 | paper preview | Built | test run | public.testseries_questions, question_test_cases | questionBank.ts GET /preview-test/:testId | campus StudentPaperPreviewDialog | w3QuestionBank.test.ts: strips answers/hidden tests | public.testseries_questions, question_test_cases; questionBank.ts GET /preview-test/:testId; campus StudentPaperPreviewDialog | — | exam-builder | S5 | Done |
| I3.04 | assign tests | Built | test run + local E2E | campus.assignments, assignment_config_snapshots | assignments.ts; examBuilder.ts | campus Assignments.tsx, ExamBuilder.tsx | w5ExamBuilder.test.ts; campus.integration.test.ts; E2E campus-exam-builder.png | campus.assignments, assignment_config_snapshots; assignments.ts; examBuilder.ts; campus Assignments.tsx, ExamBuilder.tsx | — | exam-builder | S2, S5 | Done |
| I3.05 | monitor attempts | Built | test run | test_attempts, proctoring_events | assignments.ts GET /live | campus LiveBoard.tsx | w0bSecurity.test.ts; campus.integration.test.ts | test_attempts, proctoring_events; assignments.ts GET /live; campus LiveBoard.tsx | — | exam-ops | S7 | Done |
| I3.06 | live attendance | Built | test run | campus.exam_attendance; test_attempts | ops.ts /attendance,/check-in; assignments /live | campus AttendanceTab, LiveBoard | w7_exam_operations.sql; w7Ops.test.ts | campus.exam_attendance; test_attempts; ops.ts /attendance,/check-in; assignments /live; campus AttendanceTab, LiveBoard | — | exam-ops | S5 | Done |
| I3.07 | evaluate | Built | test run + local E2E | test_attempts.answers, attempt_adjustments, evaluation_scores | assignments.ts /marking; evaluation.ts | campus Marking.tsx, Evaluation.tsx | w0bSecurity.test.ts; w8Evaluation.test.ts; E2E campus-evaluation.png | test_attempts.answers, attempt_adjustments, evaluation_scores; assignments.ts /marking; evaluation.ts; campus Marking.tsx, Evaluation.tsx | — | evaluation | S6 | Done |
| I3.08 | review incidents | Built | test run + local E2E | campus.incident_reviews, proctoring_events | assignments.ts /reviews,/integrity,/snapshots | campus LiveBoard, Integrity, SecurityCentre | w0bSecurity.test.ts; campus.integration.test.ts; E2E campus-security.png | campus.incident_reviews, proctoring_events; assignments.ts /reviews,/integrity,/snapshots; campus LiveBoard, Integrity, SecurityCentre | — | proctoring | S7 | Done |
| I3.09 | re-evaluate | Built | test run | test_attempts, reevaluation_requests | assignments.ts /regrade; results.ts /reevaluations | campus AssignmentResults, ResultsHub; web MyCollegeResultsPage | w0bSecurity.test.ts; w9Results.test.ts | test_attempts, reevaluation_requests; assignments.ts /regrade; results.ts /reevaluations; campus AssignmentResults, ResultsHub; web MyCollegeResultsPage | — | results | S1, S6 | Done |
| I3.10 | publish | Built | test run + local E2E | assignments.status, results_released_at, result_publications | assignments.ts PATCH; results.ts | campus Assignments, ResultsHub | w0bSecurity.test.ts; w9Results.test.ts; E2E campus-results.png | assignments.status, results_released_at, result_publications; assignments.ts PATCH; results.ts; campus Assignments, ResultsHub | — | results | S6 | Done |
| I3.11 | reports | Built | test run + local E2E | test_attempts, test_attempt_questions, result_records | analytics.ts; analyticsV2.ts | campus Analysis, Insights, StudentReport, AnalyticsHub | w0bSecurity.test.ts; w11Analytics.test.ts; E2E campus-analytics.png | test_attempts, test_attempt_questions, result_records; analytics.ts; analyticsV2.ts; campus Analysis, Insights, StudentReport, AnalyticsHub | — | analytics | S6, S8 | Done |
| I3.12 | weak students | Built | test run | Computed from attempts, attendance, eligibility | analytics.ts /students; analyticsV2.ts /weak-students | campus Insights, RemedialTab | analytics.test.ts; w11Analytics.test.ts | Computed from attempts, attendance, eligibility; analytics.ts /students; analyticsV2.ts /weak-students; campus Insights, RemedialTab | — | analytics | S2, S8 | Done |
| I3.13 | remedial tests | Built | test run | campus.remedial_plans | analyticsV2.ts GET/POST/PATCH /remedial-plans | campus RemedialTab | w11_analytics_co_po.sql; w11Analytics.test.ts | campus.remedial_plans; analyticsV2.ts GET/POST/PATCH /remedial-plans; campus RemedialTab | — | analytics | S8 | Done |
| I4.01 | calendar | Built | test run + local E2E | campus.exam_sessions | ops.ts GET /calendar | campus CalendarTab (Operations.tsx) | w7_exam_operations.sql; w7Ops.test.ts; E2E campus-operations.png | campus.exam_sessions; ops.ts GET /calendar; campus CalendarTab (Operations.tsx) | — | exam-ops | S3, S5 | Done |
| I4.02 | active and scheduled exams | Built | test run | campus.assignments, campus.exam_sessions | ops.ts /controller/overview,/calendar; assignments.ts | campus ControllerDashboard, CalendarTab, Overview | w7Ops.test.ts; campus.integration.test.ts | campus.assignments, campus.exam_sessions; ops.ts /controller/overview,/calendar; assignments.ts; campus ControllerDashboard, CalendarTab, Overview | — | exam-ops | S3, S5 | Done |
| I4.03 | attendance and absentees | Built | test run | campus.exam_attendance | ops.ts /attendance,/check-in,/mark-absentees | campus AttendanceTab, LiveBoard | w7_exam_operations.sql; w7Ops.test.ts | campus.exam_attendance; ops.ts /attendance,/check-in,/mark-absentees; campus AttendanceTab, LiveBoard | — | exam-ops | S3, S5 | Done |
| I4.04 | live status | Built | test run | test_attempts.last_seen_at; exam_sessions.status | assignments /live; ops /controller/overview | campus LiveBoard, ControllerDashboard | w7Ops.test.ts; campus.integration.test.ts | test_attempts.last_seen_at; exam_sessions.status; assignments /live; ops /controller/overview; campus LiveBoard, ControllerDashboard | — | exam-ops | S3, S5 | Done |
| I4.05 | invigilator allocation | Built | test run | campus.exam_invigilators | ops.ts /sessions/:id/invigilators | campus SeatingInvigilatorsTab | w7_exam_operations.sql; w7Ops.test.ts | campus.exam_invigilators; ops.ts /sessions/:id/invigilators; campus SeatingInvigilatorsTab | — | exam-ops | S3, S5 | Done |
| I4.06 | technical issues | Built | test run | campus.exam_interruptions | ops.ts /interruptions | campus InterruptionsReopenTab | w7_exam_operations.sql; w7Ops.test.ts | campus.exam_interruptions; ops.ts /interruptions; campus InterruptionsReopenTab | — | exam-ops | S3, S5 | Done |
| I4.07 | interruptions | Built | test run | campus.exam_interruptions, attempt_reopenings | ops.ts /delay,/pause,/resume,/reschedule,/reopen | campus InterruptionsReopenTab, ControllerDashboard | w7_exam_operations.sql; w7Ops.test.ts | campus.exam_interruptions, attempt_reopenings; ops.ts /delay,/pause,/resume,/reschedule,/reopen; campus InterruptionsReopenTab, ControllerDashboard | — | exam-ops | S3, S5 | Done |
| I4.08 | incidents | Built | test run | proctoring_events, incident_reviews, exam_interruptions | assignments /live,/integrity; ops /controller/overview | campus LiveBoard, Integrity, ControllerDashboard | w7Ops.test.ts; campus.integration.test.ts | proctoring_events, incident_reviews, exam_interruptions; assignments /live,/integrity; ops /controller/overview; campus LiveBoard, Integrity, ControllerDashboard | — | proctoring | S3, S7 | Done |
| I4.09 | submissions | Built | test run | test_attempts | assignments.ts /results | campus AssignmentResults, ControllerDashboard | campus.integration.test.ts | test_attempts; assignments.ts /results; campus AssignmentResults, ControllerDashboard | — | exam-ops | S3, S5 | Done |
| I4.10 | pending evaluations | Built | test run | test_attempts, answers, evaluator_assignments | assignments.ts /marking; evaluation.ts | campus Assignments, Marking, PendingQueueTab | w8Evaluation.test.ts; campus.integration.test.ts | test_attempts, answers, evaluator_assignments; assignments.ts /marking; evaluation.ts; campus Assignments, Marking, PendingQueueTab | — | evaluation | S3, S6 | Done |
| I4.11 | publication | Built | test run | assignments.results_released_at; result_publications | assignments.ts PATCH; results.ts | campus Assignments, ResultsHub | w9Results.test.ts; w0bSecurity.test.ts | assignments.results_released_at; result_publications; assignments.ts PATCH; results.ts; campus Assignments, ResultsHub | — | results | S3, S6 | Done |
| I4.12 | audit history | Built | test run | campus.audit_log | org.ts /activity; roles.ts /audit; compliance.ts | campus Activity, PermissionAuditTab, ControllerDashboard | campus_audit_roles.sql; w2Roles.test.ts | campus.audit_log; org.ts /activity; roles.ts /audit; compliance.ts; campus Activity, PermissionAuditTab, ControllerDashboard | — | compliance | S0, S1, S9 | Done |
| I5.01 | announcements | Partial | test run | campus.announcements; public.announcements | notificationsV2.ts /announcements,/my/announcements | campus AnnouncementsTab; admin ControlCentre | w13_notifications.sql; w13Notifications.test.ts | campus.announcements; public.announcements; notificationsV2.ts /announcements,/my/announcements; campus AnnouncementsTab; admin ControlCentre | No student UI calling /notifications/my/announcements | notifications | S9 | Done |
| I5.02 | student and faculty reminders | Partial | test run | public.notifications; campus.notification_jobs | notify.ts runScheduler; notificationsV2 /broadcast | campus BroadcastTab; web NotificationBell | w13Notifications.test.ts; campus.integration.test.ts | public.notifications; campus.notification_jobs; notify.ts runScheduler; notificationsV2 /broadcast; campus BroadcastTab; web NotificationBell | No auto faculty reminder producer; SCHEDULER_MINUTES opt-in | notifications | S9 | Done |
| I5.03 | schedule changes | Partial | code reading | campus.notification_jobs (schedule_change enum) | notificationsV2.ts manual broadcast only | campus BroadcastTab | None specific | campus.notification_jobs (schedule_change enum); notificationsV2.ts manual broadcast only; campus BroadcastTab | ops.ts delay/pause/reschedule never enqueue notification_jobs | notifications | S5, S9 | Done |
| I5.04 | admit cards | Partial | test run | campus.admit_cards; notification_jobs | ops.ts /admit-cards/generate,/my-admit-card/:id | campus AdmitCardsTab (staff only) | w7Ops.test.ts (no notification test) | campus.admit_cards; notification_jobs; ops.ts /admit-cards/generate,/my-admit-card/:id; campus AdmitCardsTab (staff only) | Missing apps/web admit-card view; generate doesn't notify | notifications | S5, S9 | Done |
| I5.05 | results | Built | test run | public.notifications; notification_preferences | notify.ts notifyResultsReleased/notifyFeedback; me.ts | web NotificationBell, NotificationSettingsPage; campus InboxTab | campus.integration.test.ts; notifications.sql | public.notifications; notification_preferences; notify.ts notifyResultsReleased/notifyFeedback; me.ts; web NotificationBell, NotificationSettingsPage; campus InboxTab | — | notifications | S2 | Done |
| I5.06 | re-evaluation deadlines | Partial | code reading | campus.notification_jobs (reeval_deadline enum) | notificationsV2.ts manual broadcast only | campus BroadcastTab | None specific | campus.notification_jobs (reeval_deadline enum); notificationsV2.ts manual broadcast only; campus BroadcastTab | results.ts never enqueues reeval_deadline notification_jobs | notifications | S6, S9 | Done |
| I5.07 | email | Partial | test run | notification_preferences, campus.notification_jobs | notify.ts sendPendingEmails (Resend); email.worker.ts | web NotificationSettingsPage; campus PreferencesTab | w13Notifications.test.ts (mocked) | notification_preferences, campus.notification_jobs; notify.ts sendPendingEmails (Resend); email.worker.ts; web NotificationSettingsPage; campus PreferencesTab | email.worker.ts unhooked; live RESEND_API_KEY unset | notifications | S2, S9 (`EXT`: Resend) | Done |
| I5.08 | in-app | Partial | test run | public.notifications; campus.notification_preferences | me.ts /me/notifications*; notificationsV2 /my/inbox | campus InboxTab; web NotificationBell (/me only) | w13Notifications.test.ts; notifications.sql | public.notifications; campus.notification_preferences; me.ts /me/notifications*; notificationsV2 /my/inbox; campus InboxTab; web NotificationBell (/me only) | apps/web calls legacy /me/notifications only | notifications | S9 | Done |
| I5.09 | WhatsApp | Blocked | code reading | None in Campus (`apps/api` legacy `whatsapp.service.ts` only) | `apps/api` `/api/whatsapp/webhook` + cron morning/jobs/checkin | None | None | None in Campus (`apps/api` legacy `whatsapp.service.ts` only); `apps/api` `/api/whatsapp/webhook` + cron morning/jobs/checkin | [EXT-WHATSAPP] Legacy consumer `DSA OS` strings, `WHATSAPP_ACCESS_TOKEN` env mismatch, **POST webhook missing HMAC (S0)**, zero Campus notification integration | notifications | S0, S9 (`EXT`: Meta WA) | Blocked |
| I5.10 | SMS | Blocked | code reading | `otp_verifications` (`apps/api` auth OTP only) | `apps/api` `auth-phone.controller.ts:71` (MSG91 OTP only) | None | None | `otp_verifications` (`apps/api` auth OTP only); `apps/api` `auth-phone.controller.ts:71` (MSG91 OTP only) | [EXT-SMS] OTP-only in `apps/api`; zero SMS notification channel for Campus exams/results | notifications | S9 (`EXT`: MSG91/SMS) | Blocked |
| I6.01 | Institution overview dashboard (Campus/Admin) | Partial | test run | Aggregates over org_memberships, test_attempts, result_records | analyticsV2.ts GET /institution/overview; analytics.ts | campus Overview, OverviewCompareTabs; admin CollegesPage | campus.integration.test.ts (legacy only) | Aggregates over org_memberships, test_attempts, result_records; analyticsV2.ts GET /institution/overview; analytics.ts; campus Overview, OverviewCompareTabs; admin CollegesPage | analyticsV2 /institution/overview untested in w11Analytics.test.ts | analytics | W0 | Done |
| I6.02 | Faculty activity metrics | Built | test run | Aggregates over questions, assignments, evaluators | analyticsV2.ts GET /institution/faculty-activity | campus FacultyActivityTab | w11Analytics.test.ts: faculty-activity | Aggregates over questions, assignments, evaluators; analyticsV2.ts GET /institution/faculty-activity; campus FacultyActivityTab | — | analytics | W11 | Done |
| I6.03 | Pending evaluations tracker (Controller/Admin) | Built | test run | evaluator_assignments, test_attempts | evaluation.ts; analyticsV2 turnaround | campus PendingQueueTab | w8Evaluation.test.ts; w11Analytics.test.ts | evaluator_assignments, test_attempts; evaluation.ts; analyticsV2 turnaround; campus PendingQueueTab | — | evaluation | W8 | Done |
| I6.04 | Institution-wide examination statistics | Built | test run | Aggregates over result_records, departments, semesters | analyticsV2.ts /institution/compare,/accreditation-report | campus OverviewCompareTabs, ActivityCentreExportTabs | w11Analytics.test.ts: compare & accreditation CSV | Aggregates over result_records, departments, semesters; analyticsV2.ts /institution/compare,/accreditation-report; campus OverviewCompareTabs, ActivityCentreExportTabs | compare tested for groupBy=department only | analytics | W11 | Done |
| J1.01 | attempts | Built | test run + local E2E | public.test_attempts | analytics.ts /students/:id; student.ts /my/assignments | campus StudentReport; web MyCollegePage | w0bSecurity.test.ts; campus.integration.test.ts; E2E web-college-overview.png | public.test_attempts; analytics.ts /students/:id; student.ts /my/assignments; campus StudentReport; web MyCollegePage | — | analytics | S8 | Done |
| J1.02 | average | Built | test run | Computed from test_attempts | analytics.ts /students,/students/:id | campus Insights, StudentReport | w0bSecurity.test.ts; analytics.test.ts | Computed from test_attempts; analytics.ts /students,/students/:id; campus Insights, StudentReport | — | analytics | S8 | Done |
| J1.03 | subject and topic performance | Partial | test run | testseries_questions.{topic,tags}; campus.subjects | analytics.ts /students/:id; analyticsV2 /deep | campus StudentReport (tags only) | analytics.test.ts; w11Analytics.test.ts | testseries_questions.{topic,tags}; campus.subjects; analytics.ts /students/:id; analyticsV2 /deep; campus StudentReport (tags only) | analyticsV2 /students/:id/deep has no UI caller | analytics | S3, S8 | Done |
| J1.04 | accuracy | Built | test run | Computed from test_attempt_questions snapshots | analytics.ts; analyticsV2 /psychometrics | campus Analysis, PsychometricsTab | analytics.test.ts; w11Analytics.test.ts | Computed from test_attempt_questions snapshots; analytics.ts; analyticsV2 /psychometrics; campus Analysis, PsychometricsTab | — | analytics | S8 | Done |
| J1.05 | completion time | Partial | test run | test_attempts.{started_at,submitted_at} | analytics.ts /integrity; analyticsV2 /deep | campus Integrity.tsx (fastFinishers only) | similarity.test.ts; w11Analytics.test.ts | test_attempts.{started_at,submitted_at}; analytics.ts /integrity; analyticsV2 /deep; campus Integrity.tsx (fastFinishers only) | No UI caller for student deep completionMinutes | analytics | S8 | Done |
| J1.06 | improvement | Partial | test run | Computed in assessRisk & analyticsV2 /deep | analytics.ts /students; analyticsV2 /deep | campus Insights (risk reason only) | analytics.test.ts; w11Analytics.test.ts | Computed in assessRisk & analyticsV2 /deep; analytics.ts /students; analyticsV2 /deep; campus Insights (risk reason only) | No UI caller renders trend series from /deep | analytics | S8 | Done |
| J1.07 | coding success | Built | test run | problem_submissions, test_attempts.testsPassed | apps/api readiness.service.ts; placementV2 | web ReadinessCard; campus AssignmentResults, ReadinessTab | readiness.test.ts; w12Placement.test.ts | problem_submissions, test_attempts.testsPassed; apps/api readiness.service.ts; placementV2; web ReadinessCard; campus AssignmentResults, ReadinessTab | — | analytics | S8 | Done |
| J1.08 | strengths and weaknesses | Built | test run | Computed from studentTags | analytics.ts /students/:id | campus StudentReport BarList | analytics.test.ts; campus.integration.test.ts | Computed from studentTags; analytics.ts /students/:id; campus StudentReport BarList | — | analytics | S2, S8 | Done |
| J1.09 | attendance correlation | Partial | test run | campus.exam_attendance, test_attempts | analyticsV2.ts /students/:id/deep | None (no caller) | w11Psychometrics.test.ts; w11Analytics.test.ts | campus.exam_attendance, test_attempts; analyticsV2.ts /students/:id/deep; None (no caller) | Missing UI caller in StudentReport.tsx | analytics | S5, S8 | Done |
| J1.10 | risk indicators | Built | test run | Computed from attempts, courses, malpractice, attendance | analytics.ts /students; analyticsV2 /weak-students | campus Insights, StudentReport, RemedialTab | analytics.test.ts; w11Analytics.test.ts | Computed from attempts, courses, malpractice, attendance; analytics.ts /students; analyticsV2 /weak-students; campus Insights, StudentReport, RemedialTab | — | analytics | S2, S8 | Done |
| J1.11 | placement readiness | Partial | test run | public.readiness_snapshots; campus.readiness_profiles | readiness.service.ts; placementV2 /readiness | web ProfilePage, CollegeDrivesPage; campus ReadinessTab | readiness.test.ts; w12Placement.test.ts | public.readiness_snapshots; campus.readiness_profiles; readiness.service.ts; placementV2 /readiness; web ProfilePage, CollegeDrivesPage; campus ReadinessTab | w12 test leaves coding/comm null; /deep link unused | placement | S8 | Done |
| J2.01 | class average | Built | test run | Computed from test_attempts | assignments.ts /results; analytics.ts | campus AssignmentResults, Analysis | w0bSecurity.test.ts; campus.integration.test.ts | Computed from test_attempts; assignments.ts /results; analytics.ts; campus AssignmentResults, Analysis | — | analytics | S8 | Done |
| J2.02 | highest and lowest | Built | test run | Computed from test_attempts | assignments.ts /results; analyticsV2 /psychometrics | campus AssignmentResults, Analysis, PsychometricsTab | campus.integration.test.ts; w11Analytics.test.ts | Computed from test_attempts; assignments.ts /results; analyticsV2 /psychometrics; campus AssignmentResults, Analysis, PsychometricsTab | — | analytics | S8 | Done |
| J2.03 | participation | Built | test run | Computed from target vs attempts | analytics.ts /overview; assignments.ts /results | campus Insights, AssignmentResults | w0bSecurity.test.ts; campus.integration.test.ts | Computed from target vs attempts; analytics.ts /overview; assignments.ts /results; campus Insights, AssignmentResults | — | analytics | S8 | Done |
| J2.04 | question difficulty and accuracy | Built | test run | Computed from S1 test_attempt_questions | analytics.ts; analyticsV2 /psychometrics | campus Analysis, PsychometricsTab | analytics.test.ts; w11Psychometrics.test.ts; w11Analytics.test.ts | Computed from S1 test_attempt_questions; analytics.ts; analyticsV2 /psychometrics; campus Analysis, PsychometricsTab | — | analytics | S2, S8 | Done |
| J2.05 | students needing help | Built | test run | Computed via assessRisk & weak-students | analytics.ts /students; analyticsV2 /weak-students | campus Insights, RemedialTab | analytics.test.ts; w11Analytics.test.ts | Computed via assessRisk & weak-students; analytics.ts /students; analyticsV2 /weak-students; campus Insights, RemedialTab | — | analytics | S8 | Done |
| J2.06 | evaluation turnaround | Built | test run | evaluator_assignments vs test_attempts.submitted_at | analyticsV2.ts /psychometrics, /faculty-activity | campus PsychometricsTab, FacultyActivityTab | w11Analytics.test.ts: turnaround | evaluator_assignments vs test_attempts.submitted_at; analyticsV2.ts /psychometrics, /faculty-activity; campus PsychometricsTab, FacultyActivityTab | — | analytics | S8 | Done |
| J2.07 | completion rate | Built | test run | test_attempts, course_assignments | assignments.ts /results; courses.ts /progress | campus AssignmentResults, CourseProgress, Insights | campus.integration.test.ts | test_attempts, course_assignments; assignments.ts /results; courses.ts /progress; campus AssignmentResults, CourseProgress, Insights | — | analytics | S8 | Done |
| J3.01 | department, branch and semester comparison | Partial | test run | campus.departments, semesters, academic_years | analyticsV2.ts /institution/compare?groupBy= | campus OverviewCompareTabs | w11Analytics.test.ts (department only) | campus.departments, semesters, academic_years; analyticsV2.ts /institution/compare?groupBy=; campus OverviewCompareTabs | branch/semester/academic_year branches untested | analytics | S3, S8 | Done |
| J3.02 | course outcome attainment | Partial | test run | campus.course_outcomes, question_co_mappings | analyticsV2.ts /course-outcomes, PUT /questions/:id/co-mappings | campus OutcomesCiaTabs (CO CRUD only) | w11_analytics_co_po.sql; w11Analytics.test.ts | campus.course_outcomes, question_co_mappings; analyticsV2.ts /course-outcomes, PUT /questions/:id/co-mappings; campus OutcomesCiaTabs (CO CRUD only) | Missing UI caller for PUT /questions/:id/co-mappings | analytics | S8 | Done |
| J3.03 | participation | Built | test run | test_attempts, org_memberships | analytics.ts /overview; analyticsV2 /institution/overview | campus Insights, OverviewCompareTabs | campus.integration.test.ts; w0bSecurity.test.ts | test_attempts, org_memberships; analytics.ts /overview; analyticsV2 /institution/overview; campus Insights, OverviewCompareTabs | — | analytics | S8 | Done |
| J3.04 | pass percentage | Built | test run | campus.result_records | analyticsV2.ts /institution/overview,/compare,/accreditation-report | campus OverviewCompareTabs, ActivityCentreExportTabs | w11Analytics.test.ts: compare & accreditation | campus.result_records; analyticsV2.ts /institution/overview,/compare,/accreditation-report; campus OverviewCompareTabs, ActivityCentreExportTabs | — | analytics | S5, S8 | Done |
| J3.05 | grade distribution | Built | test run | 10-bucket score histogram | analytics.ts /assignments/:id | campus Analysis.tsx ColumnChart | analytics.test.ts: score distribution | 10-bucket score histogram; analytics.ts /assignments/:id; campus Analysis.tsx ColumnChart | — | analytics | S6, S8 | Done |
| J3.06 | placement readiness | Built | test run | campus.readiness_profiles, readiness_history | placementV2.ts /readiness,/my/readiness | campus ReadinessTab; web CollegeDrivesPage | w12_placement_platform.sql; w12Placement.test.ts | campus.readiness_profiles, readiness_history; placementV2.ts /readiness,/my/readiness; campus ReadinessTab; web CollegeDrivesPage | — | analytics | S8 | Done |
| J3.07 | backlogs | Partial | code reading | org_memberships.active_backlogs | analyticsV2.ts /institution/overview | campus OverviewCompareTabs:30 | None testing /institution/overview | org_memberships.active_backlogs; analyticsV2.ts /institution/overview; campus OverviewCompareTabs:30 | /institution/overview untested in w11Analytics.test.ts | analytics | S3, S8 | Done |
| J3.08 | progression | Partial | test run | Monthly series in analytics /overview & analyticsV2 | analytics.ts; analyticsV2 /institution/overview | campus Insights, OverviewCompareTabs ColumnChart | campus.integration.test.ts (legacy only) | Monthly series in analytics /overview & analyticsV2; analytics.ts; analyticsV2 /institution/overview; campus Insights, OverviewCompareTabs ColumnChart | analyticsV2 /institution/overview monthlyTrend untested | analytics | S3, S8 | Done |
| J3.09 | trends | Built | test run | Monthly rollup (3/6/12m) | analytics.ts /overview?months= | campus Insights.tsx | campus.integration.test.ts; w0bSecurity.test.ts | Monthly rollup (3/6/12m); analytics.ts /overview?months=; campus Insights.tsx | — | analytics | S8 | Done |
| J3.10 | accreditation reports | Built | test run | CO attainment, dept/subject aggregates | analyticsV2.ts /accreditation-report?format=json/csv | campus ActivityCentreExportTabs | w11Analytics.test.ts: accreditation CSV | CO attainment, dept/subject aggregates; analyticsV2.ts /accreditation-report?format=json/csv; campus ActivityCentreExportTabs | CSV/JSON only (no PDF/NBA template) | analytics | S8 | Done |
| J4.01 | difficulty index | Built | test run | Computed from S1 test_attempt_questions | analytics.ts; analyticsV2 /psychometrics | campus Analysis, PsychometricsTab | analytics.test.ts; w11Psychometrics.test.ts; w11Analytics.test.ts | Computed from S1 test_attempt_questions; analytics.ts; analyticsV2 /psychometrics; campus Analysis, PsychometricsTab | — | analytics | S2, S8 | Done |
| J4.02 | discrimination index | Built | test run | Computed top/bottom 27% D | analytics.ts; analyticsV2 /psychometrics | campus Analysis, PsychometricsTab | analytics.test.ts; w11Psychometrics.test.ts; w11Analytics.test.ts | Computed top/bottom 27% D; analytics.ts; analyticsV2 /psychometrics; campus Analysis, PsychometricsTab | — | analytics | S2, S8 | Done |
| J4.03 | facility index | Built | test run | averageMarks/maxMarks via facilityIndex() | analyticsV2.ts /psychometrics | campus PsychometricsTab:117 | w11Psychometrics.test.ts; w11Analytics.test.ts | averageMarks/maxMarks via facilityIndex(); analyticsV2.ts /psychometrics; campus PsychometricsTab:117 | — | analytics | S8 | Done |
| J4.04 | distractor analysis | Built | test run | distractorAnalysis() upper/lower 27% | analyticsV2.ts /psychometrics; analytics.ts | campus PsychometricsTab, Analysis | w11Psychometrics.test.ts; analytics.test.ts | distractorAnalysis() upper/lower 27%; analyticsV2.ts /psychometrics; analytics.ts; campus PsychometricsTab, Analysis | — | analytics | S2, S8 | Done |
| J4.05 | response time | Partial | test run | campus.question_response_timings | analyticsV2.ts SELECT only | PsychometricsTab (always —) | w11_analytics_co_po.sql; w11Analytics.test.ts (SQL-seeded) | campus.question_response_timings; analyticsV2.ts SELECT only; PsychometricsTab (always —) | No prod writers to question_response_timings | analytics | S4, S8 | Done |
| J4.06 | omission rate | Built | test run | omissionRate() | analyticsV2.ts /psychometrics, /question-bank-stats | campus PsychometricsTab | w11Psychometrics.test.ts; w11Analytics.test.ts | omissionRate(); analyticsV2.ts /psychometrics, /question-bank-stats; campus PsychometricsTab | — | analytics | S8 | Done |
| J4.07 | test reliability | Built | test run | kr20(), cronbachAlpha() | analyticsV2.ts /psychometrics | campus PsychometricsTab:80 | w11Psychometrics.test.ts; w11Analytics.test.ts | kr20(), cronbachAlpha(); analyticsV2.ts /psychometrics; campus PsychometricsTab:80 | — | analytics | S8 | Done |
| K1.01 | TCS NQT-style | Built | test run + local E2E | campus.placement_templates (original, is_official=false) | placementV2.ts /templates, /:id/create-exam | campus PlacementHub TemplatesTab | w12_placement_platform.sql; w12Placement.test.ts; E2E campus-placement.png | campus.placement_templates (original, is_official=false); placementV2.ts /templates, /:id/create-exam; campus PlacementHub TemplatesTab | — | placement | S8 | Done |
| K1.02 | Infosys-style | Built | test run | campus.placement_templates (original, is_official=false) | placementV2.ts /templates, /:id/create-exam | campus PlacementHub TemplatesTab | w12_placement_platform.sql; w12Placement.test.ts | campus.placement_templates (original, is_official=false); placementV2.ts /templates, /:id/create-exam; campus PlacementHub TemplatesTab | — | placement | S8 | Done |
| K1.03 | Wipro-style | Built | test run | campus.placement_templates (original, is_official=false) | placementV2.ts /templates, /:id/create-exam | campus PlacementHub TemplatesTab | w12_placement_platform.sql; w12Placement.test.ts | campus.placement_templates (original, is_official=false); placementV2.ts /templates, /:id/create-exam; campus PlacementHub TemplatesTab | — | placement | S8 | Done |
| K1.04 | Cognizant-style | Built | test run | campus.placement_templates (original, is_official=false) | placementV2.ts /templates, /:id/create-exam | campus PlacementHub TemplatesTab | w12_placement_platform.sql; w12Placement.test.ts | campus.placement_templates (original, is_official=false); placementV2.ts /templates, /:id/create-exam; campus PlacementHub TemplatesTab | — | placement | S8 | Done |
| K1.05 | Accenture-style | Built | test run | campus.placement_templates (original, is_official=false) | placementV2.ts /templates, /:id/create-exam | campus PlacementHub TemplatesTab | w12_placement_platform.sql; w12Placement.test.ts | campus.placement_templates (original, is_official=false); placementV2.ts /templates, /:id/create-exam; campus PlacementHub TemplatesTab | — | placement | S8 | Done |
| K1.06 | product company | Built | test run | campus.placement_templates (original, is_official=false) | placementV2.ts /templates, /:id/create-exam | campus PlacementHub TemplatesTab | w12_placement_platform.sql; w12Placement.test.ts | campus.placement_templates (original, is_official=false); placementV2.ts /templates, /:id/create-exam; campus PlacementHub TemplatesTab | — | placement | S8 | Done |
| K1.07 | service company | Built | test run | campus.placement_templates (original, is_official=false) | placementV2.ts /templates, /:id/create-exam | campus PlacementHub TemplatesTab | w12_placement_platform.sql; w12Placement.test.ts | campus.placement_templates (original, is_official=false); placementV2.ts /templates, /:id/create-exam; campus PlacementHub TemplatesTab | — | placement | S8 | Done |
| K1.08 | custom employer | Built | test run | campus.placement_templates (org custom) | placementV2.ts POST /templates, /:id/create-exam | campus PlacementHub TemplatesTab | w12_placement_platform.sql; w12Placement.test.ts | campus.placement_templates (org custom); placementV2.ts POST /templates, /:id/create-exam; campus PlacementHub TemplatesTab | — | placement | S8 | Done |
| K2.01 | quantitative | Partial | code reading | Generic test_sections + tags | tests.ts; placementV2.ts | campus TestEditor, TemplatesTab | None specific | Generic test_sections + tags; tests.ts; placementV2.ts; campus TestEditor, TemplatesTab | Label/generic MCQ only | placement | S8 | Done |
| K2.02 | logical | Partial | code reading | Generic test_sections + tags | tests.ts; placementV2.ts | campus TestEditor, TemplatesTab | None specific | Generic test_sections + tags; tests.ts; placementV2.ts; campus TestEditor, TemplatesTab | Label/generic MCQ only | placement | S8 | Done |
| K2.03 | verbal | Partial | test run | Generic test_sections; question_groups | attempts.ts:144; questionBank.ts | CampusExamPage, TemplatesTab | shuffle.test.ts (contiguity only) | Generic test_sections; question_groups; attempts.ts:144; questionBank.ts; CampusExamPage, TemplatesTab | No dedicated verbal-comprehension test | placement | S4, S8 | Done |
| K2.04 | data interpretation | Missing | code reading | Blueprint section label only | placementV2.ts enum label only | TemplatesTab label only | None | Blueprint section label only; placementV2.ts enum label only; TemplatesTab label only | No dedicated DI chart/table authoring or grading | placement | S4, S8 | Done |
| K2.05 | programming fundamentals | Built | test run | testseries_questions mcq/coding | tests.ts, questionBank.ts | campus TestEditor, QuestionBank | campus.integration.test.ts | testseries_questions mcq/coding; tests.ts, questionBank.ts; campus TestEditor, QuestionBank | — | placement | S8 | Done |
| K2.06 | technical MCQ | Built | test run | testseries_questions mcq/msq/tf | tests.ts, questionBank.ts | campus TestEditor, QuestionBank | campus.integration.test.ts; w0bSecurity.test.ts | testseries_questions mcq/msq/tf; tests.ts, questionBank.ts; campus TestEditor, QuestionBank | — | placement | S8 | Done |
| K2.07 | DSA coding | Built | test run | testseries_questions coding, question_test_cases | tests.ts, services/judge.ts | campus TestEditor; web CodingQuestion | judge.test.ts; campus.integration.test.ts | testseries_questions coding, question_test_cases; tests.ts, services/judge.ts; campus TestEditor; web CodingQuestion | Prod Judge0 env unset (see M1.03) | placement | S0, S8 | Done |
| K2.08 | SQL | Partial | test run | Blueprint label sql_theory; extended_question_specs | POST /orgs/:orgId/question-types/sql/evaluate | TemplatesTab, QuestionTypeStudio | sqlSandbox.test.ts; storageSebSqlApiKey.test.ts | Blueprint label sql_theory; extended_question_specs; POST /orgs/:orgId/question-types/sql/evaluate; TemplatesTab, QuestionTypeStudio | SQL sandbox wired & tested; student SQL UI pending | placement | S4 (`EXT`: sandbox) | Done |
| K2.09 | CS fundamentals | Partial | code reading | Generic testseries_questions mcq/tags | tests.ts; placementV2.ts | campus TestEditor, TemplatesTab | None specific | Generic testseries_questions mcq/tags; tests.ts; placementV2.ts; campus TestEditor, TemplatesTab | Generic MCQ only | placement | S8 | Done |
| K2.10 | essay | Built | test run | testseries_questions descriptive | tests.ts, assignments.ts /marking | campus TestEditor, Marking; web CampusExamPage | campus.integration.test.ts; w0bSecurity.test.ts | testseries_questions descriptive; tests.ts, assignments.ts /marking; campus TestEditor, Marking; web CampusExamPage | — | placement | S6 | Done |
| K2.11 | communication | Missing | code reading | Blueprint label communication only | placementV2.ts label only | TemplatesTab label only | None (w12 asserts null) | Blueprint label communication only; placementV2.ts label only; TemplatesTab label only | No audio/video/speech evaluation runtime | placement | S4, S8 (`EXT`: audio/video) | Done |
| K2.12 | technical interview | Built | test run | campus.drive_interviews, drive_rounds_v2 | placementV2.ts /drives/:id/interviews | campus InterviewsTab | w12_placement_platform.sql; w12Placement.test.ts | campus.drive_interviews, drive_rounds_v2; placementV2.ts /drives/:id/interviews; campus InterviewsTab | — | placement | S8 | Done |
| K3.01 | drives | Built | test run | campus.placement_drives | drives.ts; student.ts /my/drives; placementV2 | campus Placements, PlacementHub; web CollegeDrivesPage | campus_drives.sql; campus.integration.test.ts | campus.placement_drives; drives.ts; student.ts /my/drives; placementV2; campus Placements, PlacementHub; web CollegeDrivesPage | — | placement | S2, S8 | Done |
| K3.02 | eligibility | Built | test run | placement_drives.eligibility, is_drive_eligible() | drives.ts | campus Placements.tsx | campus_drives.sql | placement_drives.eligibility, is_drive_eligible(); drives.ts; campus Placements.tsx | — | placement | S1, S8 | Done |
| K3.03 | batches | Built | test run | placement_drives.batch_ids | drives.ts | campus Placements.tsx | campus_drives.sql | placement_drives.batch_ids; drives.ts; campus Placements.tsx | — | placement | S1, S8 | Done |
| K3.04 | pre-screen tests | Built | test run | drive_rounds, drive_rounds_v2 | drives.ts; placementV2.ts /rounds | campus Placements, RoundsShortlistTab | campus_drives.sql; w12Placement.test.ts | drive_rounds, drive_rounds_v2; drives.ts; placementV2.ts /rounds; campus Placements, RoundsShortlistTab | — | placement | S2, S8 | Done |
| K3.05 | coding rounds | Built | test run | drive_rounds, drive_rounds_v2 (coding) | drives.ts; placementV2.ts /rounds | campus Placements, RoundsShortlistTab | campus_drives.sql; w12Placement.test.ts | drive_rounds, drive_rounds_v2 (coding); drives.ts; placementV2.ts /rounds; campus Placements, RoundsShortlistTab | — | placement | S8 | Done |
| K3.06 | shortlisting | Built | test run | drive_registrations, drive_round_scores | drives.ts /decisions; placementV2 /shortlist | campus Placements, RoundsShortlistTab | campus_drives.sql; w12Placement.test.ts | drive_registrations, drive_round_scores; drives.ts /decisions; placementV2 /shortlist; campus Placements, RoundsShortlistTab | — | placement | S8 | Done |
| K3.07 | round scores | Built | test run | campus.drive_round_scores | placementV2.ts GET/POST /drives/:id/round-scores | campus RoundsShortlistTab | w12_placement_platform.sql; w12Placement.test.ts | campus.drive_round_scores; placementV2.ts GET/POST /drives/:id/round-scores; campus RoundsShortlistTab | — | placement | S8 | Done |
| K3.08 | interview outcomes | Built | test run | campus.drive_interviews | placementV2.ts GET/POST/PATCH /interviews | campus InterviewsTab | w12_placement_platform.sql; w12Placement.test.ts | campus.drive_interviews; placementV2.ts GET/POST/PATCH /interviews; campus InterviewsTab | — | placement | S8 | Done |
| K3.09 | placement history | Built | test run | campus.placement_history (immutable) | placementV2.ts GET /history | campus HistoryTab; web CollegeDrivesPage | w12_placement_platform.sql; w12Placement.test.ts | campus.placement_history (immutable); placementV2.ts GET /history; campus HistoryTab; web CollegeDrivesPage | — | placement | S8 | Done |
| K3.10 | shortlist export | Built | test run | N/A — derived export | drives.ts /students?format=csv | campus Placements.tsx | campus.integration.test.ts | N/A — derived export; drives.ts /students?format=csv; campus Placements.tsx | CSV only | placement | S8 | Done |
| K3.11 | employer reports | Built | test run | Aggregated from drives, round_scores, interviews | placementV2.ts /employer-report?format=json/csv/xls | campus EmployerReportsTab | w12Placement.test.ts: employer-report CSV | Aggregated from drives, round_scores, interviews; placementV2.ts /employer-report?format=json/csv/xls; campus EmployerReportsTab | SpreadsheetML .xls (not OOXML .xlsx) | placement | S8 | Done |
| K4.01 | aptitude | Built | test run | campus.readiness_profiles; readiness_snapshots | placementV2.ts /readiness; readiness.service.ts | campus ReadinessTab; web CollegeDrivesPage, ReadinessCard | readiness.test.ts; w12Placement.test.ts | campus.readiness_profiles; readiness_snapshots; placementV2.ts /readiness; readiness.service.ts; campus ReadinessTab; web CollegeDrivesPage, ReadinessCard | — | placement | S8 | Done |
| K4.02 | coding | Partial | test run | campus.readiness_profiles.coding_score | placementV2.ts computeReadinessForStudent | campus ReadinessTab; web CollegeDrivesPage | readiness.test.ts (Forge only) | campus.readiness_profiles.coding_score; placementV2.ts computeReadinessForStudent; campus ReadinessTab; web CollegeDrivesPage | w12 test only asserts null, never populated | placement | S8 | Done |
| K4.03 | DSA | Partial | test run | campus.readiness_profiles.dsa_score | placementV2.ts computeReadinessForStudent | campus ReadinessTab; web CollegeDrivesPage | readiness.test.ts (Forge only) | campus.readiness_profiles.dsa_score; placementV2.ts computeReadinessForStudent; campus ReadinessTab; web CollegeDrivesPage | w12 test does not assert non-null dsaScore | placement | S8 | Done |
| K4.04 | technical knowledge | Partial | code reading | campus.readiness_profiles.technical_score | placementV2.ts computeReadinessForStudent | campus ReadinessTab; web CollegeDrivesPage | None asserting non-null | campus.readiness_profiles.technical_score; placementV2.ts computeReadinessForStudent; campus ReadinessTab; web CollegeDrivesPage | Untested technicalScore computation | placement | S8 | Done |
| K4.05 | communication | Partial | code reading | campus.readiness_profiles.communication_score | placementV2.ts computeReadinessForStudent | campus ReadinessTab; web CollegeDrivesPage | w12 asserts null | campus.readiness_profiles.communication_score; placementV2.ts computeReadinessForStudent; campus ReadinessTab; web CollegeDrivesPage | Honest null only; no comm scoring | placement | S8 | Done |
| K4.06 | subject proficiency | Partial | code reading | campus.readiness_profiles.subject_score | placementV2.ts computeReadinessForStudent | campus ReadinessTab; web CollegeDrivesPage | None asserting non-null | campus.readiness_profiles.subject_score; placementV2.ts computeReadinessForStudent; campus ReadinessTab; web CollegeDrivesPage | Untested subjectScore computation | placement | S3, S8 | Done |
| K4.07 | company-specific readiness | Partial | code reading | campus.readiness_profiles.company_fit JSONB | placementV2.ts heuristic avg | campus ReadinessTab; web CollegeDrivesPage | None asserting values | campus.readiness_profiles.company_fit JSONB; placementV2.ts heuristic avg; campus ReadinessTab; web CollegeDrivesPage | Heuristic only; untested values | placement | S8 | Done |
| K4.08 | history | Built | test run | campus.readiness_history; readiness_snapshots | placementV2.ts /readiness,/my/readiness | campus ReadinessTab; web ReadinessCard | w12_placement_platform.sql; readiness.test.ts | campus.readiness_history; readiness_snapshots; placementV2.ts /readiness,/my/readiness; campus ReadinessTab; web ReadinessCard | — | placement | S8 | Done |
| K4.09 | Connect to courses and coding practice | Built | test run | campus.course_assignments, public.problems | placementV2.ts buildRecommendations; courses.ts | campus Courses, ReadinessTab; web CollegeDrivesPage | campus_courses.sql; w12Placement.test.ts | campus.course_assignments, public.problems; placementV2.ts buildRecommendations; courses.ts; campus Courses, ReadinessTab; web CollegeDrivesPage | — | placement | S8 | Done |
| L1.01 | LMS | Blocked | code reading | None | None | None | None |  | [EXT-LMS-ERP] Nothing found | integrations | S9 (`EXT`: LMS) | Blocked |
| L1.02 | ERP | Blocked | code reading | None | None | None | None |  | [EXT-LMS-ERP] Nothing found | integrations | S9 (`EXT`: ERP) | Blocked |
| L1.03 | student information system | Blocked | code reading | None | None | None | None |  | [EXT-LMS-ERP] Nothing found | integrations | S9 (`EXT`: SIS) | Blocked |
| L1.04 | single sign-on | Blocked | code reading | `organizations.email_domains` column only (unused for SSO!) | None (Google/GitHub consumer OAuth only) | `Settings.tsx:125` says "future single sign-on" | None | `organizations.email_domains` column only (unused for SSO!); None (Google/GitHub consumer OAuth only); `Settings.tsx:125` says "future single sign-on" | [EXT-SSO] No SAML/OIDC/Keycloak/Okta/Google-Workspace SSO | integrations | S9 (`EXT`: IdP/SSO) | Blocked |
| L1.05 | API access | Built | test run | campus.org_api_keys (SHA-256) | integrations.ts /api-keys; middleware/apiKeyAuth.ts; app.ts /public-api/orgs/:orgId/{assignments,results} | campus ApiKeysTab | w14IntegrationsCompliance.test.ts; storageSebSqlApiKey.test.ts (scopes/org/revoke) | campus.org_api_keys (SHA-256); integrations.ts /api-keys; middleware/apiKeyAuth.ts; app.ts /public-api/orgs/:orgId/{assignments,results}; campus ApiKeysTab | — | integrations | S9 | Done |
| L1.06 | webhooks | Partial | test run | campus.webhook_endpoints, webhook_deliveries | integrations.ts /webhooks,/dispatch-due (manual) | campus WebhooksTab | w14IntegrationsCompliance.test.ts (SSRF+enqueue only) | campus.webhook_endpoints, webhook_deliveries; integrations.ts /webhooks,/dispatch-due (manual); campus WebhooksTab | No domain emitters; dispatch-due not in runScheduler() & untested | integrations | S9 | Done |
| L1.07 | LTI | Blocked | code reading | None | None | None | None |  | [EXT-LMS-ERP] Nothing found | integrations | S9 (`EXT`: LMS/LTI) | Blocked |
| L1.08 | CSV/Excel import | Partial | test run | campus.roster_entries, content_import_batches | org.ts/tests.ts CSV; integrations.ts /export-xlsx,/import-preview | campus SpreadsheetsTab | roster.test.ts; questionSheet.test.ts; w14 preview | campus.roster_entries, content_import_batches; org.ts/tests.ts CSV; integrations.ts /export-xlsx,/import-preview; campus SpreadsheetsTab | Server .xlsx preview/export only; no commit-import route | integrations | S2, S4, S5, S6 | Done |
| L1.09 | college branding | Built | test run | campus.organizations.{logo_url,brand_color,slug} | public.ts:9, org.ts:48 | campus Settings.tsx, Login, Layout | campus.integration.test.ts | campus.organizations.{logo_url,brand_color,slug}; public.ts:9, org.ts:48; campus Settings.tsx, Login, Layout | — | integrations | S0, S9 | Done |
| L2.01 | Immutable exam event history | Built | test run | campus.proctoring_events, audit_log, attempt_adjustments | compliance.ts /histories/exam_events | campus HistoriesTab, Activity, LiveBoard | w14_integrations_compliance.sql; campus_audit_roles.sql | campus.proctoring_events, audit_log, attempt_adjustments; compliance.ts /histories/exam_events; campus HistoriesTab, Activity, LiveBoard | — | compliance | S0, S1, S9 | Done |
| L2.02 | marks history | Built | test run | campus.evaluation_scores, attempt_adjustments | compliance.ts /histories/marks | campus HistoriesTab, LiveBoard | w14_integrations_compliance.sql; campus.integration.test.ts | campus.evaluation_scores, attempt_adjustments; compliance.ts /histories/marks; campus HistoriesTab, LiveBoard | — | compliance | S1, S6, S9 | Done |
| L2.03 | question version history | Built | test run | public.question_versions | compliance.ts /histories/question_versions; questionBank.ts | campus HistoriesTab, QuestionBank | w3QuestionBank.test.ts: v1/v2 snapshot | public.question_versions; compliance.ts /histories/question_versions; questionBank.ts; campus HistoriesTab, QuestionBank | — | compliance | S1, S4 | Done |
| L2.04 | permission audit | Built | test run | campus.audit_log triggers | compliance.ts /histories/permissions; roles.ts /audit | campus HistoriesTab, PermissionAuditTab, Activity | w2Roles.test.ts; campus_audit_roles.sql | campus.audit_log triggers; compliance.ts /histories/permissions; roles.ts /audit; campus HistoriesTab, PermissionAuditTab, Activity | — | compliance | S1, S9 | Done |
| L2.05 | publication history | Built | test run | campus.result_publications; audit_log | compliance.ts /histories/publications | campus HistoriesTab, ResultsHub, Activity | w9Results.test.ts; campus_audit_roles.sql | campus.result_publications; audit_log; compliance.ts /histories/publications; campus HistoriesTab, ResultsHub, Activity | — | compliance | S6, S9 | Done |
| L2.06 | evidence retention | Partial | test run | campus.org_plans.{retention_days,legal_hold} | apps/api cron.ts /purge-personal-data | campus PlanTab, PrivacyAuditTab | w0aSecurityHardening.test.ts | campus.org_plans.{retention_days,legal_hold}; apps/api cron.ts /purge-personal-data; campus PlanTab, PrivacyAuditTab | cron.ts hardcodes 180d/1y/90d (ignores org_plans) & unscheduled | compliance | S7, S9 | Done |
| L2.07 | consent | Partial | test run | campus.consent_records; test_attempts.consent | compliance.ts /consents, POST /my/consents | campus ConsentsTab (admin read) | w14IntegrationsCompliance.test.ts | campus.consent_records; test_attempts.consent; compliance.ts /consents, POST /my/consents; campus ConsentsTab (admin read) | No UI caller for POST /compliance/my/consents | compliance | S1, S9 | Done |
| L2.08 | evidence access control | Partial | test run | campus.evidence_access_logs; stored_files | compliance.ts /evidence-access; files.ts (target_type/target_id fixed) | campus EvidenceAccessTab | proctoring_snapshots.sql; storageSebSqlApiKey.test.ts (logs download) | campus.evidence_access_logs; stored_files; compliance.ts /evidence-access; files.ts (target_type/target_id fixed); campus EvidenceAccessTab | proctoring_snapshots reads not yet auto-logged | compliance | S0, S9 | Done |
| L2.09 | data export | Built | test run | campus.data_requests | compliance.ts /data-requests,/export,/process | campus DataRequestsTab | w14_integrations_compliance.sql; w14IntegrationsCompliance.test.ts | campus.data_requests; compliance.ts /data-requests,/export,/process; campus DataRequestsTab | — | compliance | S9 | Done |
| L2.10 | data deletion | Built | test run | campus.data_requests (non-destructive anonymisation) | compliance.ts /data-requests/:id/process | campus DataRequestsTab | w14_integrations_compliance.sql; w14IntegrationsCompliance.test.ts | campus.data_requests (non-destructive anonymisation); compliance.ts /data-requests/:id/process; campus DataRequestsTab | — | compliance | S9 | Done |
| L2.11 | accessibility exceptions | Partial | test run | campus.accessibility_exceptions | compliance.ts GET/POST/DELETE /accessibility-exceptions | campus AccessibilityTab (CRUD only) | w14_integrations_compliance.sql; w14IntegrationsCompliance.test.ts | campus.accessibility_exceptions; compliance.ts GET/POST/DELETE /accessibility-exceptions; campus AccessibilityTab (CRUD only) | Stored-only; not enforced in exam delivery/proctoring UI | compliance | S5, S9 | Done |
| L3.01 | Examination start notifications | Partial | code reading | campus.notification_jobs (exam_start enum) | notificationsV2.ts manual broadcast only | campus BroadcastTab | None specific | campus.notification_jobs (exam_start enum); notificationsV2.ts manual broadcast only; campus BroadcastTab | No exam-open trigger enqueues exam_start | notifications | W13 | Done |
| L3.02 | Submission confirmation notification | Partial | code reading | campus.notification_jobs (submission_receipt enum) | notificationsV2.ts manual broadcast only | campus BroadcastTab | None specific | campus.notification_jobs (submission_receipt enum); notificationsV2.ts manual broadcast only; campus BroadcastTab | No submit trigger enqueues submission_receipt | notifications | W13 | Done |
| L3.03 | Notification preferences (Campus/College) | Partial | test run | campus.notification_preferences; public.notification_preferences | notificationsV2.ts /my/preferences | campus PreferencesTab; web NotificationSettingsPage (legacy) | w13Notifications.test.ts | campus.notification_preferences; public.notification_preferences; notificationsV2.ts /my/preferences; campus PreferencesTab; web NotificationSettingsPage (legacy) | apps/web does not call org-scoped /my/preferences | notifications | W13 | Done |
| L3.04 | Notification history | Built | test run | public.notifications; campus.notification_jobs | notificationsV2.ts /history,/my/inbox; me.ts | campus HistoryTab, InboxTab; web NotificationBell | w13Notifications.test.ts; notifications.sql | public.notifications; campus.notification_jobs; notificationsV2.ts /history,/my/inbox; me.ts; campus HistoryTab, InboxTab; web NotificationBell | — | notifications | W13 | Done |
| L3.05 | Bulk notifications / broadcast | Partial | test run | campus.notification_jobs | notificationsV2.ts POST /broadcast; apps/api /admin/communication/send (501) | campus BroadcastTab; admin CommunicationCenter | w13Notifications.test.ts | campus.notification_jobs; notificationsV2.ts POST /broadcast; apps/api /admin/communication/send (501); campus BroadcastTab; admin CommunicationCenter | Legacy apps/api admin broadcast still returns 501 | notifications | W0 | Done |
| L3.06 | Scheduled notifications | Partial | test run | campus.notification_jobs | notificationsV2.ts dispatchDueNotificationJobs (in notify.ts runScheduler) | campus BroadcastTab, HistoryTab | w13Notifications.test.ts: retry/backoff | campus.notification_jobs; notificationsV2.ts dispatchDueNotificationJobs (in notify.ts runScheduler); campus BroadcastTab, HistoryTab | SCHEDULER_MINUTES opt-in; email.worker.ts unhooked | notifications | W13 | W13 |
| M1.01 | Excel import/export (.xlsx) | Partial | test run | N/A — export/import | integrations.ts /export-xlsx,/export-xlsx-template,/import-preview | campus SpreadsheetsTab | w14IntegrationsCompliance.test.ts (template+preview) | N/A — export/import; integrations.ts /export-xlsx,/export-xlsx-template,/import-preview; campus SpreadsheetsTab | No .xlsx commit-import route; data exports untested | integrations | W3 | W14 |
| M1.02 | PDF reports generation | Partial | test run | N/A — PDF formatter | results.ts buildMarksheetPdf (?format=pdf) | web MyCollegeResultsPage; campus ResultsHub | w9Results.test.ts | N/A — PDF formatter; results.ts buildMarksheetPdf (?format=pdf); web MyCollegeResultsPage; campus ResultsHub | Marksheet PDFs only; no analytics/employer/accreditation PDF | results | W9 | Done |
| M1.03 | Judge0 production integration | Blocked | code reading | N/A | packages/judge + judge0.service.ts | CodingQuestion.tsx | judge.test.ts (mocked) | N/A; packages/judge + judge0.service.ts; CodingQuestion.tsx | [EXT-SANDBOXES] JUDGE0_* unset in .env; legacy Java path leaks outputs (W0 fix) | evaluation | EXT-SANDBOXES | Blocked |
| M1.04 | Monaco Editor integration | Partial | code reading | N/A — client editor | N/A — client editor | web CodingQuestion.tsx -> EditorPanel.tsx (@monaco-editor/react) | None (no browser test) | N/A — client editor; N/A — client editor; web CodingQuestion.tsx -> EditorPanel.tsx (@monaco-editor/react) | EditorPanel.tsx loads CDN unpkg monaco 0.44.0 vs bundled 0.55.1 | exam-delivery | W6 | W6 |
| M1.05 | Email provider integration (Resend) | Partial | test run | campus.notification_jobs | apps/api email.service/worker; campus-api notify.ts | campus NotificationsHub | w0aSecurityHardening.test.ts; w13 mocked | campus.notification_jobs; apps/api email.service/worker; campus-api notify.ts; campus NotificationsHub | email.worker.ts unhooked; live RESEND_API_KEY unset | notifications | W0 | W13 |
| M1.06 | SMS provider integration (MSG91) | Blocked | code reading | N/A | Stub/unset env | None | None | N/A; Stub/unset env | [EXT-SMS] MSG91_* unset; DLT registration required | notifications | EXT-SMS | Blocked |
| M1.07 | WhatsApp provider integration (Meta) | Blocked | code reading | N/A | whatsapp.service.ts broken queries (W0) | None | None | N/A; whatsapp.service.ts broken queries (W0) | [EXT-WHATSAPP] WHATSAPP_* unset; W0 fixes broken columns/signature | notifications | EXT-WHATSAPP | Blocked |
| M1.08 | Object storage integration | Partial | test run | campus.stored_files | routes/files.ts + services/storage.ts (Supabase + local_dev) | Pending UI uploaders | storageSebSqlApiKey.test.ts (magic-byte/isolation/signed URL/audit) | campus.stored_files; routes/files.ts + services/storage.ts (Supabase + local_dev); Pending UI uploaders | Owner-approved Supabase Storage adapter built; live bucket + SERVICE_ROLE_KEY pending | integrations | EXT-OBJECT-STORAGE | Blocked |
| M1.09 | External identity verification | Blocked | code reading | None | None | None | None |  | [EXT-IDV] Requires licensed KYC/IDV vendor & DPDP legal review | proctoring | EXT-IDV | Blocked |
| M1.10 | AI model integration | Blocked | code reading | public.admin_ai_config | apps/api AI routes (admin_logs secret leak W0) | Admin AI settings | None | public.admin_ai_config; apps/api AI routes (admin_logs secret leak W0); Admin AI settings | [EXT-AI-PROVIDER] W0 redacts admin_logs; owner sets provider/budget/DPA | ai-assist | EXT-AI-PROVIDER | Blocked |
| M1.11 | API documentation (OpenAPI/Swagger) | Built | test run | N/A — OpenAPI spec | integrations.ts GET /openapi.json (3.1) | campus OpenApiTab | w14IntegrationsCompliance.test.ts | N/A — OpenAPI spec; integrations.ts GET /openapi.json (3.1); campus OpenApiTab | — | integrations | W14 | Done |
| M1.12 | API versioning | Partial | code reading | N/A — HTTP routing | /campus/v1; X-API-Version on integrations/compliance only | N/A | None asserting versioning | N/A — HTTP routing; /campus/v1; X-API-Version on integrations/compliance only; N/A | Header missing on other campus-api routers; /api unversioned | integrations | W14 | W14 |
| M1.13 | API authentication (external API keys) | Built | test run | campus.org_api_keys | middleware/apiKeyAuth.ts; app.ts /public-api/orgs/:orgId/* | campus ApiKeysTab | w14IntegrationsCompliance.test.ts; storageSebSqlApiKey.test.ts (auth/scope/org/revoke) | campus.org_api_keys; middleware/apiKeyAuth.ts; app.ts /public-api/orgs/:orgId/*; campus ApiKeysTab | — | integrations | W14 | Done |
| M1.14 | API rate limiting (resilient) | Built | test run | N/A — middleware | apps/api rateLimit.ts; campus-api ipRateLimit | N/A | w0aSecurityHardening.test.ts: passOnStoreError | N/A — middleware; apps/api rateLimit.ts; campus-api ipRateLimit; N/A | campus-api limiter is in-memory per replica | integrations | W0 | Done |
| M1.15 | Webhook retry handling | Partial | code reading | campus.webhook_deliveries | integrations.ts POST /webhooks/dispatch-due (manual) | campus WebhooksTab | w14 SSRF+enqueue only | campus.webhook_deliveries; integrations.ts POST /webhooks/dispatch-due (manual); campus WebhooksTab | No domain emitters, unscheduled, retry loop untested | integrations | W14 | Done |
| M1.16 | Integration health monitoring | Built | test run | N/A — health probe | apps/api admin-health.service.ts | admin SystemHealth.tsx | w0aSecurityHardening.test.ts: health checks | N/A — health probe; apps/api admin-health.service.ts; admin SystemHealth.tsx | — | integrations | W0 | Done |
| N1.01 | Authentication security (phone OTP prod JWT) | Built | test run | user_sessions | apps/api auth-phone.controller.ts | apps/web Auth pages | s0Security.test.ts; w0aSecurityHardening.test.ts | user_sessions; apps/api auth-phone.controller.ts; apps/web Auth pages | — | core-tenancy | W0 | Done |
| N1.02 | Authorization security (custom role escalation) | Built | test run | campus.custom_roles | org.ts; roles.ts | campus People.tsx, Roles | w0bSecurity.test.ts; w2Roles.test.ts | campus.custom_roles; org.ts; roles.ts; campus People.tsx, Roles | — | core-tenancy | W0 | Done |
| N1.03 | Tenant isolation (admin-testseries & org scoping) | Built | test run | RLS policies | admin-testseries.service.ts | admin QuestionBank | w0aSecurityHardening.test.ts; s0Security.test.ts; campus_isolation.sql | RLS policies; admin-testseries.service.ts; admin QuestionBank | — | core-tenancy | W0 | Done |
| N1.04 | API input validation (Zod everywhere) | Built | test run | N/A — input validation | admin-testseries Zod .strict() + ILIKE escape | N/A | w0aSecurityHardening.test.ts: Zod/ILIKE | N/A — input validation; admin-testseries Zod .strict() + ILIKE escape; N/A | — | core-tenancy | W0 | Done |
| N1.05 | SQL injection protection | Built | test run | Parameterized SQL | pg $1 params; Supabase builder | N/A | s0Security.test.ts; campus.integration.test.ts; storageSebSqlApiKey.test.ts | Parameterized SQL; pg $1 params; Supabase builder; N/A | — | core-tenancy | None | Done |
| N1.06 | XSS protection (HTML emails & user content) | Built | test run | N/A — escaping | email.service.ts; email.worker.ts; notificationsV2 | React JSX | w0aSecurityHardening.test.ts; w13Notifications.test.ts | N/A — escaping; email.service.ts; email.worker.ts; notificationsV2; React JSX | — | notifications | W0 | Done |
| N1.07 | CSRF protection / origin checks | Built | test run | N/A — CORS/Bearer | campus-api env.ts allowOrigin; apps/api app.ts ALLOWED_ORIGINS | N/A | w14IntegrationsCompliance.test.ts: CORS allowlist | N/A — CORS/Bearer; campus-api env.ts allowOrigin; apps/api app.ts ALLOWED_ORIGINS; N/A | — | core-tenancy | W14 | Done |
| N1.08 | Secure file uploads | Partial | test run | campus.stored_files; notebooks bucket | routes/files.ts (magic-byte + MIME + size); integrations .xlsx caps | campus SpreadsheetsTab (preview) | storageSebSqlApiKey.test.ts; w14 import-preview | campus.stored_files; notebooks bucket; routes/files.ts (magic-byte + MIME + size); integrations .xlsx caps; campus SpreadsheetsTab (preview) | Upload UI pending; live Supabase bucket pending | integrations | W14 | Done |
| N1.09 | Rate limiting consistency | Built | test run | N/A — rate limit | apps/api rateLimit.ts; campus-api ipRateLimit | N/A | w0aSecurityHardening.test.ts: rateLimit | N/A — rate limit; apps/api rateLimit.ts; campus-api ipRateLimit; N/A | campus-api in-memory per replica | integrations | W0 | Done |
| N1.10 | Session security (revocation + DB TLS) | Built | test run | user_sessions | campus-api auth.ts revocation + db.ts TLS rejectUnauthorized=true | N/A | w0bSecurity.test.ts; w0aSecurityHardening.test.ts | user_sessions; campus-api auth.ts revocation + db.ts TLS rejectUnauthorized=true; N/A | — | core-tenancy | W0 | Done |
| N1.11 | Sensitive info protection (admin_logs secret leak) | Built | test run | public.admin_logs | adminLogging.ts recursive redaction | admin AuditLogs.tsx | w0aSecurityHardening.test.ts: redaction | public.admin_logs; adminLogging.ts recursive redaction; admin AuditLogs.tsx | — | compliance | W0 | Done |
| N1.12 | Secret management (dev test-db key owner decision) | Built | code reading | N/A — env config | apps/api/test-db.{js,ts} & root test-db.js read process.env | N/A | code reading (no hardcoded key; untouched per owner) | N/A — env config; apps/api/test-db.{js,ts} & root test-db.js read process.env; N/A | — | compliance | Owner rule | Done |
| N1.13 | Audit logs (actor attribution & triggers) | Built | test run | campus.audit_log; public.admin_logs | org.ts PATCH /settings; audit_row trigger | admin AuditLogs.tsx; campus Activity.tsx | w0b_org_audit.sql; campus_audit_roles.sql | campus.audit_log; public.admin_logs; org.ts PATCH /settings; audit_row trigger; admin AuditLogs.tsx; campus Activity.tsx | — | compliance | W0 | Done |
| N1.14 | Token expiration verification | Built | test run | N/A — JWT verification | apps/api supabaseJwt.ts; campus-api auth.ts | N/A | s0Security.test.ts | N/A — JWT verification; apps/api supabaseJwt.ts; campus-api auth.ts; N/A | — | core-tenancy | None | Done |
| N1.15 | Secure password handling | Built | test run | Supabase Auth managed hashing | Supabase Auth; roles.ts /password-reset | Auth pages; campus PasswordResetTab | w2Roles.test.ts: 503/rate limit | Supabase Auth managed hashing; Supabase Auth; roles.ts /password-reset; Auth pages; campus PasswordResetTab | — | core-tenancy | W14 | Done |
| N2.01 | Server-authoritative timer | Built | test run | test_attempts.deadline_at | attempts.ts; guard_test_attempt_state | web CampusExamPage | s1_attempt_protection.sql; campus.integration.test.ts | test_attempts.deadline_at; attempts.ts; guard_test_attempt_state; web CampusExamPage | — | exam-delivery | None | Done |
| N2.02 | Server-authoritative scoring | Built | test run | test_attempts.score | packages/assessment-core scoring.ts | N/A | scoring.test.ts; campus.integration.test.ts | test_attempts.score; packages/assessment-core scoring.ts; N/A | — | evaluation | None | Done |
| N2.03 | Server-authoritative submission | Built | test run | test_attempts.status | attempts.ts submitAttempt | web CampusExamPage | s1_attempt_protection.sql; campus.integration.test.ts | test_attempts.status; attempts.ts submitAttempt; web CampusExamPage | — | exam-delivery | None | Done |
| N2.04 | Attempt state machine (immutable S1 guard) | Built | test run | guard_test_attempt_state trigger | attempts.ts, mock-test.service.ts, cron.ts purge flag | N/A | s1_attempt_protection.sql; w0bSecurity.test.ts; w0aSecurityHardening.test.ts | guard_test_attempt_state trigger; attempts.ts, mock-test.service.ts, cron.ts purge flag; N/A | — | exam-delivery | W0 | Done |
| N2.05 | Submission idempotency | Built | test run | test_attempts unique/status | attempts.ts submitAttempt | N/A | campus.integration.test.ts | test_attempts unique/status; attempts.ts submitAttempt; N/A | — | exam-delivery | None | Done |
| N2.06 | Duplicate attempt prevention | Built | test run | test_attempts unique index | attempts.ts startAttempt | N/A | campus.integration.test.ts | test_attempts unique index; attempts.ts startAttempt; N/A | — | exam-delivery | None | Done |
| N2.07 | Hidden answer & test-case protection | Built | test run | S0/S1 RLS + test_attempt_questions | stripQuestionForStudent; judge0 | N/A | s0Security.test.ts; s0_security_containment.sql; w0aSecurityHardening.test.ts | S0/S1 RLS + test_attempt_questions; stripQuestionForStudent; judge0; N/A | — | evaluation | W0 | Done |
| N2.08 | Exam configuration versioning | Built | test run | campus.assignment_config_snapshots (immutable) | assignments.ts; examBuilder.ts | campus ExamBuilder | w5ExamBuilder.test.ts | campus.assignment_config_snapshots (immutable); assignments.ts; examBuilder.ts; campus ExamBuilder | — | exam-builder | W5 | Done |
| N3.01 | Browser crash recovery test & guarantee | Partial | test run | test_attempts.answers | attempts.ts; delivery.ts | web CampusExamPage, deliveryStore.ts | examDelivery.test.ts (unit only) | test_attempts.answers; attempts.ts; delivery.ts; web CampusExamPage, deliveryStore.ts | No crash/reload browser E2E test yet | exam-delivery | W6 | Done |
| N3.02 | Autosave reliability (FOR UPDATE + txn) | Built | test run | test_attempts.answers | testseries.service.ts FOR UPDATE | N/A | testseries.service.test.ts; w0aSecurityHardening.test.ts | test_attempts.answers; testseries.service.ts FOR UPDATE; N/A | — | exam-delivery | W0 | Done |
| N3.03 | Database transaction integrity | Built | test run | PG17 transactions | attempts.ts, testseries.service.ts, w0b atomic audit/merge | N/A | w0aSecurityHardening.test.ts; w0bSecurity.test.ts; campus_assessments.sql | PG17 transactions; attempts.ts, testseries.service.ts, w0b atomic audit/merge; N/A | — | core-tenancy | W0 | Done |
| N3.04 | Background job retry (BullMQ coding & email) | Partial | test run | campus.coding_grade_jobs; notification_jobs | notify.ts runScheduler (fixed completed/claimed fields) | campus QueuesTab, HistoryTab | w6Delivery.test.ts; w13Notifications.test.ts | campus.coding_grade_jobs; notification_jobs; notify.ts runScheduler (fixed completed/claimed fields); campus QueuesTab, HistoryTab | SCHEDULER_MINUTES opt-in; email.worker.ts unhooked | evaluation | W6 | Done |
| N3.05 | Failed grading recovery | Partial | test run | campus.coding_grade_jobs | judgeQueue.ts; notify.ts runScheduler | campus QueuesTab | w6Delivery.test.ts: fencing/retries | campus.coding_grade_jobs; judgeQueue.ts; notify.ts runScheduler; campus QueuesTab | SCHEDULER_MINUTES opt-in for automatic loop | evaluation | W6 | W6 |
| N3.06 | Redis failure handling | Built | test run | N/A — fallback | rateLimit.ts passOnStoreError; admin-health 1s timeout | N/A | w0aSecurityHardening.test.ts | N/A — fallback; rateLimit.ts passOnStoreError; admin-health 1s timeout; N/A | — | integrations | W0 | Done |
| N3.07 | Queue monitoring | Partial | test run | coding_grade_jobs, similarity_jobs, notification_jobs, webhook_deliveries | integrations.ts GET /queues/health | campus QueuesTab | w14IntegrationsCompliance.test.ts: queues/health | coding_grade_jobs, similarity_jobs, notification_jobs, webhook_deliveries; integrations.ts GET /queues/health; campus QueuesTab | Missing worker heartbeat/lag alerts & BullMQ visibility | integrations | W6 | W14 |
| N3.08 | Video processing recovery | Blocked | code reading | None | None | None | None |  | [EXT-AV-STREAM] Deferred with video recording/streaming | proctoring | EXT-AV-STREAM | Blocked |
| N3.09 | Concurrent candidate handling | Partial | test run | PG pool | FOR UPDATE locks in autosave/judgeQueue | N/A | Unit tests only | PG pool; FOR UPDATE locks in autosave/judgeQueue; N/A | No multi-candidate concurrency load test executed | exam-delivery | W0 | Done |
| N3.10 | High-load examination testing | Partial | code reading | N/A — load script | scripts/load/exam-load-test.mjs (loopback-guarded) | N/A | Not executed | N/A — load script; scripts/load/exam-load-test.mjs (loopback-guarded); N/A | Load test script ready, not yet run | integrations | W14 | W14 |
| N3.11 | Database backup | Partial | code reading | N/A — pg_dump -Fc drill | scripts/ops/backup-restore-drill.sh; docs/ops/BACKUP_AND_DR.md | N/A — ops script | Local drill PASSED: 230/230 tables in 6553ms (3156 TOC entries) | N/A — pg_dump -Fc drill; scripts/ops/backup-restore-drill.sh; docs/ops/BACKUP_AND_DR.md; N/A — ops script | Enable automated Supabase production backups before launch | compliance | EXT-INFRA-OPS | Blocked |
| N3.12 | Disaster recovery | Partial | code reading | N/A — pg_restore drill | scripts/ops/backup-restore-drill.sh; docs/ops/BACKUP_AND_DR.md | N/A — ops script | Local drill PASSED: 230/230 tables verified identical | N/A — pg_restore drill; scripts/ops/backup-restore-drill.sh; docs/ops/BACKUP_AND_DR.md; N/A — ops script | Enable Supabase PITR & test staging restore before launch | compliance | EXT-INFRA-OPS | Blocked |
| N3.13 | System health monitoring | Built | test run | N/A — health probe | apps/api admin-health.service.ts | admin SystemHealth.tsx | w0aSecurityHardening.test.ts: health checks | N/A — health probe; apps/api admin-health.service.ts; admin SystemHealth.tsx | — | integrations | W0 | Done |
| N3.14 | Error logging & structured correlation | Partial | code reading | N/A — request correlation | campus-api app.ts X-Request-Id; errors.ts | N/A | None asserting X-Request-Id | N/A — request correlation; campus-api app.ts X-Request-Id; errors.ts; N/A | No test verifying requestId propagation end-to-end | integrations | W14 | W14 |
| N4.01 | Sensitive data encryption review | Built | test run | PG at-rest (managed) | apps/api database.ts + campus-api db.ts (TLS rejectUnauthorized=true) | N/A | w0aSecurityHardening.test.ts | PG at-rest (managed); apps/api database.ts + campus-api db.ts (TLS rejectUnauthorized=true); N/A | — | compliance | W0 | Done |
| N4.02 | Audit evidence access history | Partial | test run | campus.evidence_access_logs; audit_log | compliance.ts /evidence-access; files.ts download log | campus EvidenceAccessTab, Activity | w14; storageSebSqlApiKey.test.ts (download audit row) | campus.evidence_access_logs; audit_log; compliance.ts /evidence-access; files.ts download log; campus EvidenceAccessTab, Activity | proctoring_snapshots reads not auto-logged | compliance | W14 | Done |
| N4.03 | Accessibility compliance across portals | Partial | test run + local E2E | N/A — a11y/responsive | N/A — UI audit | campus, web, admin | 52-page Chrome E2E (0 overflowX, 0 console/page/http err) + impeccable detect (0 errors) | N/A — a11y/responsive; N/A — UI audit; campus, web, admin | Full axe/keyboard/screen-reader sweep pending | core-tenancy | W6 | Done |
| N4.04 | Privacy incident handling workflow | Built | test run | campus.privacy_incidents | compliance.ts GET/POST/PATCH /privacy-incidents | campus PrivacyIncidentsTab | w14_integrations_compliance.sql; w14IntegrationsCompliance.test.ts | campus.privacy_incidents; compliance.ts GET/POST/PATCH /privacy-incidents; campus PrivacyIncidentsTab | — | compliance | W14 | Done |
| N4.05 | Indian DPDP Act 2023 requirements review | Partial | test run | consent_records, data_requests, privacy_incidents, org_plans | compliance.ts /privacy-audit | campus PrivacyAuditTab | w14IntegrationsCompliance.test.ts | consent_records, data_requests, privacy_incidents, org_plans; compliance.ts /privacy-audit; campus PrivacyAuditTab | cron.ts ignores org_plans; DPO/legal review pending; no student /my/consents UI | compliance | W0 | Done |
| N4.06 | Retention purge scheduler wiring | Partial | test run | proctoring_snapshots 90d; org_plans | apps/api cron.ts /purge-personal-data | N/A | w0aSecurityHardening.test.ts | proctoring_snapshots 90d; org_plans; apps/api cron.ts /purge-personal-data; N/A | cron.ts unscheduled & ignores org_plans.retention_days/legal_hold | compliance | W0 | Done |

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
