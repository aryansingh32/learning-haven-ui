# Learning Haven — Complete Assessment Platform Audit Report

**Audit Date:** 2026-12-26  
**Mode:** Strict read-only source-code audit (no source files modified during audit)  
**Repository:** `/home/unknown/Desktop/projects/learning-haven-ui` (`feat/living-ember`)  
**Evidence basis:** Actual source code, 80+ SQL migrations (including uncommitted `20261226000001_s0_security_containment.sql`, `20261226000002_s1_attempt_protection.sql`, `20261226000003_s2_module_controls.sql`), RLS policies, tests, CI workflows, `.env.example`, and env-var presence checks (no secret values printed). Documentation files (`CLAUDE.md`, `docs/`, `README.md`) were not trusted.

> [!IMPORTANT]
> **Uncommitted working-tree context:** Migrations `20261226000001..003` and S0/S1/S2 hardening edits are present in the local workspace (tested against disposable local Postgres 17 in this session) and carry explicit headers warning **NOT to apply them to any live database without owner approval**. Where an item is protected only by uncommitted S0/S1/S2 code, that caveat is flagged explicitly.

---

## 1. Executive Summary

| Scope | Total | `[x]` Full | `[~]` Partial | `[ ]` Missing | `[!]` Broken / Sec | `[?]` Needs Verify | Strict `%` (`[x]/Total`) |
|---|---:|---:|---:|---:|---:|---:|---:|
| **Parts A–N (Feature Checklist)** | **802** | **158** | **289** | **342** | **13** | **0** | **19.7%** |
| **Part P (Cross-Layer Checks)** | **65** | **35** | **26** | **0** | **1** | **3** | **53.8%** |
| **Subtotal (A–N + P)** | **867** | **193** | **315** | **342** | **14** | **3** | **22.3%** |
| **Part O (10 E2E Flow Steps)** | **154** | **78** | **40** | **32** | **4** | **0** | **0 / 10 flows complete** |
| **Grand Total Audited Entries** | **1,021** | **271** | **355** | **374** | **18** | **3** | — |

- **Overall assessment-module completion (Parts A–N, 802 items):**
  - **Strict end-to-end completion (`[x]` only):** **`19.7%`** (158 / 802)
  - **Weighted implementation footprint (`([x] + 0.5 × [~]) / Total`):** **`37.7%`** (does not treat partial UI/API/schema as complete)
  - **Campus-only MVP core (basic college onboarding → test creation → assigned proctored exam → objective/coding/written grading → CSV results):** functional end-to-end on local Postgres, but **not yet production-ready** for institutional university examinations due to gaps below.

### Breakdown by Part (A–N + P)

| Section | Total | `[x]` | `[~]` | `[ ]` | `[!]` | `[?]` | Strict `%` |
|---|---:|---:|---:|---:|---:|---:|---:|
| **A** — Institution & Academic Management | 56 | 13 | 22 | 18 | 3 | 0 | 23.2% |
| **B** — Question Bank & Question Authoring | 118 | 15 | 35 | 68 | 0 | 0 | 12.7% |
| **C** — Examination Creation & Configuration | 90 | 27 | 26 | 37 | 0 | 0 | 30.0% |
| **D** — Student Examination Experience | 51 | 19 | 19 | 12 | 1 | 0 | 37.3% |
| **E** — Examination Scheduling & Operations | 35 | 1 | 9 | 25 | 0 | 0 | 2.9% |
| **F** — Anti-Cheating & Examination Security | 128 | 14 | 42 | 69 | 3 | 0 | 10.9% |
| **G** — Automated & Manual Evaluation | 45 | 11 | 14 | 20 | 0 | 0 | 24.4% |
| **H** — Results, Academic Records & Objections | 48 | 9 | 10 | 29 | 0 | 0 | 18.8% |
| **I** — Faculty & Controller Dashboards | 45 | 13 | 23 | 9 | 0 | 0 | 28.9% |
| **J** — Analytics & Question Psychometrics | 43 | 10 | 17 | 16 | 0 | 0 | 23.3% |
| **K** — Placement & Employability Assessments | 45 | 4 | 23 | 18 | 0 | 0 | 8.9% |
| **L** — Notifications & Communication | 18 | 3 | 6 | 7 | 2 | 0 | 16.7% |
| **M** — Integrations & Extensibility | 26 | 4 | 14 | 8 | 0 | 0 | 15.4% |
| **N** — Security, Reliability & Compliance | 54 | 15 | 29 | 6 | 4 | 0 | 27.8% |
| **P** — Cross-Layer Verification (FE/API/DB/Admin/User) | 65 | 35 | 26 | 0 | 1 | 3 | 53.8% |

### Live Test Suites Executed (Read-Only Verification, Disposable Local Postgres 17)

| Suite | Result | Notes |
|---|---|---|
| SQL/RLS suites (`apps/api/scripts/test-db.sh`) | **31 / 31 PASS** (28 main incl. `s0`, `s1`, `s2` + 3 replay) | Executed against disposable local PG17 on `127.0.0.1:54329` |
| `@repo/campus-api` integration tests | **110 / 110 PASS** | Real Postgres + signed JWTs + RLS |
| `@repo/assessment-core` unit tests | **109 / 109 PASS** (12/12 suites) | Scoring, registry, CSV, similarity, analytics, pools, sections, roster |
| `@repo/judge` unit tests | **29 / 29 PASS** (2/2 suites) | Includes S0 hint/Java hardening |
| `apps/api` `testseries.service.test.ts` | **10 / 10 PASS** | Isolation, snapshots, idempotency |
| `apps/web` Vitest (`vitest run`) | **64 / 64 PASS** (11/11 files) | Includes `assignmentStatus.test.ts` |
| Playwright / Cypress Campus or Exam E2E | **Not present** | Zero browser E2E tests for `apps/campus` or `apps/web/src/pages/campus` |
| Live external integrations (`JUDGE0`, `RESEND` on Campus, `MSG91`, `WHATSAPP`) | **Unconfigured** | `RESEND_API_KEY` set only in `apps/api/.env`; all unset in `apps/campus-api/.env` |

---

## 2. Feature Status Matrix (867 Items: A–N + P)

> Layer columns (`Frontend`, `API`, `Database`, `Admin`, `Student`, `E2E`) are heuristic summaries derived from each item's full per-layer evidence in the 9 raw part reports under `scratch/audit_parts/`: [A_I.md](./A_I.md), [B.md](./B.md), [C_E.md](./C_E.md), [D.md](./D.md), [F.md](./F.md), [G_H.md](./G_H.md), [J_K_L.md](./J_K_L.md), [M_N_P.md](./M_N_P.md), [O.md](./O.md).

| Feature ID | Feature | Frontend | API | Database | Admin | Student | E2E | Status |
|---|---|---|---|---|---|---|---|---|
| `A1.01` | Multiple institution support | Yes | Yes | Yes | Yes | Yes | Yes | `[x]` |
| `A1.02` | Multi-campus management | No | No | No | No | No | No | `[ ]` |
| `A1.03` | Institution profile | Partial | Partial | Yes | Yes | — | No | `[~]` |
| `A1.04` | Institution branding | Partial | Partial | Yes | — | Yes | No | `[~]` |
| `A1.05` | Institution-level settings | Partial | Partial | Yes | — | — | Partial | `[~]` |
| `A1.06` | Institution data isolation | No | No | Yes | — | — | Partial | `[!]` |
| `A1.07` | Institution activation/deactivation | Yes | Yes | Yes | Yes | Yes | Yes | `[x]` |
| `A1.08` | Institution subscription and feature access controls | Partial | Partial | Yes | Yes | — | Partial | `[~]` |
| `A2.01` | Academic year management | No | No | No | No | No | No | `[ ]` |
| `A2.02` | Semester management | No | No | No | No | No | No | `[ ]` |
| `A2.03` | Department management | Yes | Yes | Yes | — | — | Yes | `[x]` |
| `A2.04` | Faculty/branch management | Yes | Yes | Yes | — | — | Yes | `[x]` |
| `A2.05` | Course/program management | Partial | Partial | Yes | — | — | No | `[~]` |
| `A2.06` | Subject management | No | No | No | No | No | No | `[ ]` |
| `A2.07` | Subject-to-semester mapping | No | No | No | No | No | No | `[ ]` |
| `A2.08` | Batch management | Partial | Partial | Yes | — | — | No | `[~]` |
| `A2.09` | Section management | Yes | Yes | Yes | — | — | Yes | `[x]` |
| `A2.10` | Class/group management | No | No | No | No | No | No | `[ ]` |
| `A2.11` | Subject-to-faculty assignment | No | No | No | No | No | No | `[ ]` |
| `A2.12` | Faculty-to-department assignment | Yes | Partial | Yes | — | — | No | `[~]` |
| `A2.13` | Student-to-batch assignment | Yes | Yes | Yes | — | — | Yes | `[x]` |
| `A2.14` | Student-to-section assignment | Yes | Yes | Yes | — | — | Yes | `[x]` |
| `A2.15` | Academic progression and historical records | No | No | No | No | No | No | `[ ]` |
| `A2.16` | Promotion to the next semester/year | No | No | No | No | No | No | `[ ]` |
| `A2.17` | Archived academic sessions | No | No | No | No | No | No | `[ ]` |
| `A3.01` | Bulk student import using CSV/Excel | Yes | Yes | Yes | — | — | Yes | `[x]` |
| `A3.02` | Bulk faculty import | Yes | No | No | — | — | Yes | `[x]` |
| `A3.03` | Individual student creation | No | No | No | No | No | No | `[ ]` |
| `A3.04` | Individual faculty creation | No | No | No | No | No | No | `[ ]` |
| `A3.05` | Student enrollment | Partial | Partial | Yes | — | — | No | `[~]` |
| `A3.06` | Faculty enrollment | No | No | No | — | — | No | `[~]` |
| `A3.07` | Bulk user activation/deactivation | Yes | Yes | Yes | Partial | — | Yes | `[x]` |
| `A3.08` | Student profile management | Partial | Partial | No | — | Yes | No | `[~]` |
| `A3.09` | Faculty profile management | Partial | No | No | — | — | No | `[~]` |
| `A3.10` | Student ID/roll number management | Partial | Partial | Yes | — | — | No | `[~]` |
| `A3.11` | Registration number management | No | No | No | No | No | No | `[ ]` |
| `A3.12` | User authentication | Yes | Yes | Yes | — | — | Yes | `[x]` |
| `A3.13` | Password reset | Partial | Partial | No | — | — | No | `[~]` |
| `A3.14` | Session management | Yes | Yes | Yes | — | — | Partial | `[~]` |
| `A3.15` | Single sign-on support | No | No | No | No | No | No | `[ ]` |
| `A3.16` | Custom roles | Yes | Yes | Yes | Yes | — | Partial | `[!]` |
| `A3.17` | Granular permissions | No | Yes | Yes | — | — | Partial | `[~]` |
| `A3.18` | Role inheritance where applicable | No | No | No | No | No | No | `[ ]` |
| `A3.19` | Permission audit logs | Yes | Yes | Yes | Yes | — | Partial | `[~]` |
| `A4.01` | Platform owner/super administrator | Partial | Partial | Yes | Yes | — | No | `[~]` |
| `A4.02` | Institution administrator | Partial | Yes | No | — | — | Partial | `[~]` |
| `A4.03` | Principal/director | No | No | No | No | No | No | `[ ]` |
| `A4.04` | Examination controller | No | No | No | No | No | No | `[ ]` |
| `A4.05` | Head of Department | Yes | No | Yes | — | — | No | `[~]` |
| `A4.06` | Faculty/teacher | No | No | No | — | — | Partial | `[~]` |
| `A4.07` | Invigilator | Yes | No | No | — | — | No | `[~]` |
| `A4.08` | Placement officer | Yes | No | Yes | — | — | Yes | `[x]` |
| `A4.09` | Evaluator | Yes | Yes | No | — | — | No | `[~]` |
| `A4.10` | Student | Yes | No | No | — | Yes | No | `[x]` |
| `A4.11` | Auditor/read-only user | No | No | No | No | No | No | `[ ]` |
| `A4.12` | Custom institutional roles | Yes | Yes | Yes | — | — | Partial | `[!]` |
| `B1.01` | Central question bank | Partial | Partial | Yes | Yes | — | Partial | `[~]` |
| `B1.02` | Create questions | Yes | Yes | Yes | Yes | — | Yes | `[x]` |
| `B1.03` | Edit questions | Partial | Partial | No | Yes | — | Partial | `[~]` |
| `B1.04` | Delete/archive questions | Partial | Partial | Yes | Yes | — | Partial | `[~]` |
| `B1.05` | Duplicate questions | Partial | Partial | Yes | Yes | — | Partial | `[~]` |
| `B1.06` | Bulk question import | Partial | Partial | No | Yes | — | Partial | `[~]` |
| `B1.07` | Bulk question export | No | No | No | No | No | No | `[ ]` |
| `B1.08` | Excel/CSV import | Partial | Partial | No | Partial | — | Partial | `[~]` |
| `B1.09` | Question preview | No | No | No | No | No | No | `[ ]` |
| `B1.10` | Question approval workflow | No | No | No | No | No | No | `[ ]` |
| `B1.11` | Question review workflow | No | No | No | No | No | No | `[ ]` |
| `B1.12` | Question version history | No | No | No | No | No | No | `[ ]` |
| `B1.13` | Question revision history | Yes | Yes | Yes | — | — | Partial | `[~]` |
| `B1.14` | Question ownership and authorship | No | Partial | Yes | — | — | Partial | `[~]` |
| `B1.15` | Question tagging | Partial | Partial | Yes | Yes | — | Partial | `[~]` |
| `B1.16` | Question search | Yes | Yes | Yes | Yes | — | Partial | `[~]` |
| `B1.17` | Advanced question filters | Partial | Partial | No | Yes | — | Partial | `[~]` |
| `B1.18` | Question difficulty classification | Yes | No | Yes | Yes | — | Partial | `[~]` |
| `B1.19` | Question usage history | No | No | No | No | No | No | `[ ]` |
| `B1.20` | Question performance statistics | Partial | Partial | Yes | — | — | Partial | `[~]` |
| `B1.21` | Duplicate question detection | No | No | No | No | No | No | `[ ]` |
| `B1.22` | Question translation | No | No | No | No | No | No | `[ ]` |
| `B1.23` | Multi-language question support | No | No | No | No | No | No | `[ ]` |
| `B1.24` | Question archive and retirement | No | No | No | No | No | No | `[ ]` |
| `B2.01` | Question ID | No | No | Yes | — | — | Yes | `[x]` |
| `B2.02` | Question title | No | No | No | No | No | No | `[ ]` |
| `B2.03` | Question description | Yes | No | Yes | Yes | Yes | Yes | `[x]` |
| `B2.04` | Instructions | No | No | Yes | — | — | Partial | `[~]` |
| `B2.05` | Subject | No | No | No | No | No | No | `[ ]` |
| `B2.06` | Course | No | No | No | No | No | No | `[ ]` |
| `B2.07` | Semester | No | No | No | No | No | No | `[ ]` |
| `B2.08` | Unit | No | No | No | No | No | No | `[ ]` |
| `B2.09` | Chapter | No | No | No | No | No | No | `[ ]` |
| `B2.10` | Topic | Partial | No | Yes | Yes | — | Partial | `[~]` |
| `B2.11` | Subtopic | No | No | No | No | No | No | `[ ]` |
| `B2.12` | Difficulty level: Easy, Medium, Hard, Expert | Partial | No | Yes | — | — | Partial | `[~]` |
| `B2.13` | Bloom's taxonomy classification | No | No | No | No | No | No | `[ ]` |
| `B2.14` | Question type | Yes | Yes | Yes | Yes | — | Yes | `[x]` |
| `B2.15` | Marks | Yes | No | Yes | Yes | — | Yes | `[x]` |
| `B2.16` | Negative marks | Yes | Yes | Yes | Yes | — | Partial | `[~]` |
| `B2.17` | Partial marking | Yes | No | Yes | — | — | Partial | `[~]` |
| `B2.18` | Expected time | No | No | No | No | No | No | `[ ]` |
| `B2.19` | Tags and keywords | Partial | Partial | Yes | Yes | — | Partial | `[~]` |
| `B2.20` | Answer key | No | Yes | Yes | — | — | Yes | `[x]` |
| `B2.21` | Explanation | Partial | Partial | No | Yes | Yes | Partial | `[~]` |
| `B2.22` | Solution | No | Yes | Yes | — | — | Partial | `[~]` |
| `B2.23` | Images and attachments | No | No | No | No | No | No | `[ ]` |
| `B2.24` | Question author | No | No | No | No | No | No | `[ ]` |
| `B2.25` | Reviewer | No | No | No | No | No | No | `[ ]` |
| `B2.26` | Approval status | No | No | No | No | No | No | `[ ]` |
| `B2.27` | Creation and modification timestamps | No | No | Yes | — | — | Yes | `[x]` |
| `B3.01` | Single-choice MCQ | Yes | Yes | Yes | Yes | Yes | Yes | `[x]` |
| `B3.02` | Multiple-select MCQ | Yes | Yes | Yes | Yes | Yes | Yes | `[x]` |
| `B3.03` | True/False | Yes | Yes | Yes | Yes | Yes | Yes | `[x]` |
| `B3.04` | Yes/No | No | No | No | — | — | Partial | `[~]` |
| `B3.05` | Assertion and Reason | No | No | No | No | No | No | `[ ]` |
| `B3.06` | Match the following | No | No | No | No | No | No | `[ ]` |
| `B3.07` | Sequence/Ordering | No | No | No | No | No | No | `[ ]` |
| `B3.08` | Fill in the blanks | Partial | Partial | Yes | Yes | Yes | Partial | `[~]` |
| `B3.09` | Dropdown blanks | No | No | No | No | No | No | `[ ]` |
| `B3.10` | One-word answer | No | No | No | — | — | No | `[~]` |
| `B3.11` | Numerical answer | Yes | Yes | Yes | Yes | Yes | Yes | `[x]` |
| `B3.12` | Matrix/Grid selection | No | No | No | No | No | No | `[ ]` |
| `B4.01` | Short answer | Partial | No | No | — | Yes | Partial | `[~]` |
| `B4.02` | Long answer | Partial | No | No | Yes | Yes | Partial | `[~]` |
| `B4.03` | Essay | Partial | No | Yes | — | Yes | Partial | `[~]` |
| `B4.04` | Paragraph writing | Yes | No | No | — | Yes | Partial | `[~]` |
| `B4.05` | File upload | No | No | No | No | No | No | `[ ]` |
| `B4.06` | PDF submission | No | No | No | No | No | No | `[ ]` |
| `B4.07` | Image upload | No | No | No | No | No | No | `[ ]` |
| `B4.08` | Mathematical working | No | No | No | No | No | No | `[ ]` |
| `B4.09` | Diagram drawing | No | No | No | No | No | No | `[ ]` |
| `B4.10` | Audio response | No | No | No | No | No | No | `[ ]` |
| `B4.11` | Video response | No | No | No | No | No | No | `[ ]` |
| `B4.12` | Viva/oral response | No | No | No | No | No | No | `[ ]` |
| `B4.13` | Lab report submission | No | No | No | No | No | No | `[ ]` |
| `B4.14` | Handwritten answer upload | No | No | No | No | No | No | `[ ]` |
| `B5.01` | Write code from scratch | Yes | No | Yes | Yes | Yes | Yes | `[x]` |
| `B5.02` | Debug existing code | Yes | Yes | No | — | Yes | Partial | `[~]` |
| `B5.03` | Predict program output | No | No | No | No | No | No | `[ ]` |
| `B5.04` | Complete missing code | No | No | No | No | No | No | `[ ]` |
| `B5.05` | SQL query writing | No | No | No | No | No | No | `[ ]` |
| `B5.06` | Database schema design | No | No | No | No | No | No | `[ ]` |
| `B5.07` | HTML/CSS/JavaScript exercises | No | No | No | No | No | No | `[ ]` |
| `B5.08` | API implementation | No | No | No | No | No | No | `[ ]` |
| `B5.09` | Git command exercises | No | No | No | No | No | No | `[ ]` |
| `B5.10` | Linux terminal tasks | No | No | No | No | No | No | `[ ]` |
| `B5.11` | Regex problems | No | No | No | No | No | No | `[ ]` |
| `B5.12` | Code explanation | No | No | No | No | No | No | `[ ]` |
| `B5.13` | Multiple programming languages | Yes | No | Yes | — | — | Yes | `[x]` |
| `B5.14` | Custom compiler configurations | No | Yes | No | — | — | No | `[~]` |
| `B5.15` | Hidden test cases | No | No | Yes | — | — | Yes | `[x]` |
| `B5.16` | Sample test cases | Yes | Yes | Yes | — | — | Yes | `[x]` |
| `B5.17` | Custom time limits | No | Yes | Yes | — | — | No | `[~]` |
| `B5.18` | Custom memory limits | No | Yes | Yes | — | — | No | `[~]` |
| `B6.01` | Image hotspot questions | No | No | No | No | No | No | `[ ]` |
| `B6.02` | Diagram labeling | No | No | No | No | No | No | `[ ]` |
| `B6.03` | Drag and drop | No | No | No | No | No | No | `[ ]` |
| `B6.04` | Graph plotting | No | No | No | No | No | No | `[ ]` |
| `B6.05` | Equation editor | No | No | No | No | No | No | `[ ]` |
| `B6.06` | Circuit simulation | No | No | No | No | No | No | `[ ]` |
| `B6.07` | Map marking | No | No | No | No | No | No | `[ ]` |
| `B6.08` | Audio listening tests | No | No | No | No | No | No | `[ ]` |
| `B6.09` | Reading comprehension | Partial | Partial | Yes | — | Yes | Partial | `[~]` |
| `B6.10` | Case studies | No | No | No | No | No | No | `[ ]` |
| `B6.11` | Spreadsheet tasks | No | No | No | No | No | No | `[ ]` |
| `B6.12` | Virtual lab experiments | No | No | No | No | No | No | `[ ]` |
| `B7.01` | Question variants | No | No | No | No | No | No | `[ ]` |
| `B7.02` | Randomized numerical parameters | No | No | No | No | No | No | `[ ]` |
| `B7.03` | Dynamic question generation | No | No | No | No | No | No | `[ ]` |
| `B7.04` | Equivalent difficulty variants | No | No | No | No | No | No | `[ ]` |
| `B7.05` | Randomized answer options | Partial | Partial | Yes | — | — | Partial | `[~]` |
| `B7.06` | Randomized question ordering | Partial | Partial | Yes | — | — | Partial | `[~]` |
| `B7.07` | AI-assisted question generation | No | No | No | No | No | No | `[ ]` |
| `B7.08` | AI-assisted explanation generation | No | No | No | No | No | No | `[ ]` |
| `B7.09` | AI-assisted question translation | No | No | No | No | No | No | `[ ]` |
| `B7.10` | AI-assisted duplicate detection | No | No | No | No | No | No | `[ ]` |
| `B7.11` | Faculty approval of AI-generated questions | No | No | No | No | No | No | `[ ]` |
| `C1.01` | Exam title | Yes | Yes | Yes | Yes | Yes | Yes | `[x]` |
| `C1.02` | Description | Partial | Partial | Yes | — | — | Partial | `[~]` |
| `C1.03` | Instructions | Partial | Partial | Yes | Yes | Yes | Partial | `[~]` |
| `C1.04` | Academic year | Partial | Partial | Yes | Yes | — | Partial | `[~]` |
| `C1.05` | Semester | No | No | No | No | No | No | `[ ]` |
| `C1.06` | Examination type | No | No | Yes | — | — | Partial | `[~]` |
| `C1.07` | Institution | Yes | Yes | Yes | Yes | Yes | Yes | `[x]` |
| `C1.08` | Department | Partial | Partial | Yes | — | — | Partial | `[~]` |
| `C1.09` | Branch | No | No | Yes | — | — | Partial | `[~]` |
| `C1.10` | Subject | No | No | No | No | No | No | `[ ]` |
| `C1.11` | Course | No | No | Yes | — | — | Partial | `[~]` |
| `C1.12` | Assigned faculty | No | No | Yes | — | — | Partial | `[~]` |
| `C1.13` | Total marks | Partial | No | Yes | — | — | Partial | `[~]` |
| `C1.14` | Passing marks | No | No | No | No | No | No | `[ ]` |
| `C1.15` | Examination duration | Yes | Yes | Yes | — | Yes | Yes | `[x]` |
| `C1.16` | Start date/time | Yes | Yes | Yes | — | Yes | Yes | `[x]` |
| `C1.17` | End date/time | Yes | Yes | Yes | — | Yes | Yes | `[x]` |
| `C1.18` | Exam visibility | No | No | Yes | — | — | Partial | `[~]` |
| `C1.19` | Examination language | No | No | No | No | No | No | `[ ]` |
| `C1.20` | Examination mode | No | No | No | No | No | No | `[ ]` |
| `C1.21` | Draft status | Yes | Yes | Yes | — | — | Yes | `[x]` |
| `C1.22` | Scheduled status | Yes | Yes | No | — | — | No | `[~]` |
| `C1.23` | Published status | Yes | Yes | Yes | — | — | Yes | `[x]` |
| `C1.24` | Active status | Yes | No | Yes | — | — | Partial | `[~]` |
| `C1.25` | Completed status | No | No | Yes | — | — | Partial | `[~]` |
| `C1.26` | Archived status | Partial | Partial | Yes | — | — | Partial | `[~]` |
| `C2.01` | Assign exam to all students | No | No | No | No | No | No | `[ ]` |
| `C2.02` | Assign by department | No | No | No | — | — | No | `[~]` |
| `C2.03` | Assign by branch | No | No | Yes | — | — | No | `[~]` |
| `C2.04` | Assign by semester | No | No | No | No | No | No | `[ ]` |
| `C2.05` | Assign by batch | Yes | Yes | Yes | — | — | Yes | `[x]` |
| `C2.06` | Assign by section | Yes | Yes | Yes | — | — | Yes | `[x]` |
| `C2.07` | Assign individual students | No | No | No | No | No | No | `[ ]` |
| `C2.08` | Bulk candidate upload | Partial | Partial | No | — | — | No | `[~]` |
| `C2.09` | Include/exclude students | No | No | No | No | No | No | `[ ]` |
| `C2.10` | Eligibility based on attendance | No | No | No | No | No | No | `[ ]` |
| `C2.11` | Eligibility based on previous marks | Partial | No | Yes | — | — | Partial | `[~]` |
| `C2.12` | Eligibility based on course completion | No | No | No | No | No | No | `[ ]` |
| `C2.13` | Placement eligibility rules | Yes | Yes | Yes | — | — | Yes | `[x]` |
| `C2.14` | Special candidate eligibility | No | No | No | No | No | No | `[ ]` |
| `C2.15` | Absent student retest assignment | No | No | No | No | No | No | `[ ]` |
| `C3.01` | Multiple exam sections | Yes | Yes | Yes | — | Yes | Yes | `[x]` |
| `C3.02` | Section-specific instructions | No | No | No | No | No | No | `[ ]` |
| `C3.03` | Section-specific duration | Yes | Yes | Yes | — | Yes | Yes | `[x]` |
| `C3.04` | Section-specific marks | No | No | No | No | No | No | `[ ]` |
| `C3.05` | Mandatory sections | No | No | No | No | No | No | `[ ]` |
| `C3.06` | Optional sections | No | No | No | No | No | No | `[ ]` |
| `C3.07` | Question pools | Yes | Yes | Yes | — | — | Yes | `[x]` |
| `C3.08` | Random question selection | No | Yes | Yes | — | — | Yes | `[x]` |
| `C3.09` | Different paper sets | Yes | Yes | Yes | — | — | Yes | `[x]` |
| `C3.10` | Different difficulty distributions | No | No | No | No | No | No | `[ ]` |
| `C3.11` | Section-specific negative marking | No | No | No | No | No | No | `[ ]` |
| `C3.12` | Section-specific passing marks | No | No | No | No | No | No | `[ ]` |
| `C3.13` | Question grouping | Partial | Partial | Yes | — | Yes | Partial | `[~]` |
| `C3.14` | Optional questions | No | No | No | No | No | No | `[ ]` |
| `C3.15` | Section navigation restrictions | No | No | No | — | — | No | `[~]` |
| `C3.16` | Question navigation restrictions | No | No | No | No | No | No | `[ ]` |
| `C4.01` | Configurable attempt limits | Yes | Yes | Yes | — | Yes | Yes | `[x]` |
| `C4.02` | Multiple attempts | No | Yes | Yes | — | — | Yes | `[x]` |
| `C4.03` | Whole-exam timer | Yes | Yes | Yes | — | Yes | Yes | `[x]` |
| `C4.04` | Section-wise timer | Yes | No | Yes | — | Yes | Yes | `[x]` |
| `C4.05` | Question-wise timer | No | No | No | No | No | No | `[ ]` |
| `C4.06` | Free navigation | Yes | No | No | — | Yes | Yes | `[x]` |
| `C4.07` | Sequential navigation | No | No | No | No | No | No | `[ ]` |
| `C4.08` | Allow backtracking | Yes | No | No | — | Yes | Yes | `[x]` |
| `C4.09` | Disable backtracking | No | No | No | — | — | Partial | `[~]` |
| `C4.10` | Allow answer changes | No | Yes | Yes | — | — | Yes | `[x]` |
| `C4.11` | Prevent answer changes after section submission | No | No | Yes | — | — | Yes | `[x]` |
| `C4.12` | Negative marking | Partial | No | Yes | Yes | — | Partial | `[~]` |
| `C4.13` | Partial marks | No | No | No | — | — | No | `[~]` |
| `C4.14` | Auto-submit on expiry | No | Yes | Yes | — | — | Yes | `[x]` |
| `C4.15` | Late submission handling | No | No | No | — | — | No | `[~]` |
| `C4.16` | Configurable grace period | No | No | No | No | No | No | `[ ]` |
| `C4.17` | Resume after interruption | Yes | Yes | Yes | — | Yes | Yes | `[x]` |
| `C4.18` | Result visibility configuration | Yes | Yes | Yes | — | — | Yes | `[x]` |
| `C4.19` | Delayed answer key release | No | No | No | No | No | No | `[ ]` |
| `C4.20` | Delayed solution release | No | No | No | No | No | No | `[ ]` |
| `C4.21` | Immediate feedback | Partial | No | No | — | Yes | Partial | `[~]` |
| `C4.22` | Post-exam feedback | Yes | Yes | Yes | — | Yes | Yes | `[x]` |
| `C4.23` | Configurable calculator | No | No | No | No | No | No | `[ ]` |
| `C4.24` | Configurable scratchpad | No | No | No | No | No | No | `[ ]` |
| `C5.01` | Save examination templates | No | No | No | No | No | No | `[ ]` |
| `C5.02` | Reuse templates | No | No | No | No | No | No | `[ ]` |
| `C5.03` | Duplicate examinations | Partial | Partial | Yes | — | — | Partial | `[~]` |
| `C5.04` | Subject-specific templates | No | No | No | No | No | No | `[ ]` |
| `C5.05` | Semester-specific templates | No | No | No | No | No | No | `[ ]` |
| `C5.06` | Placement assessment templates | No | No | No | No | No | No | `[ ]` |
| `C5.07` | Department-specific templates | No | No | No | No | No | No | `[ ]` |
| `C5.08` | Template permissions | No | No | No | No | No | No | `[ ]` |
| `C5.09` | Template versioning | No | No | No | No | No | No | `[ ]` |
| `D1.01` | Dedicated examination player | Yes | Yes | Yes | — | Yes | Yes | `[x]` |
| `D1.02` | Fullscreen mode | Partial | Partial | No | — | Yes | Partial | `[~]` |
| `D1.03` | Question palette | Yes | No | No | — | Yes | Yes | `[x]` |
| `D1.04` | Answered status | Yes | Yes | Yes | — | Yes | Yes | `[x]` |
| `D1.05` | Unanswered status | Yes | Yes | No | — | Yes | Yes | `[x]` |
| `D1.06` | Mark for review | Yes | Yes | No | — | Yes | Yes | `[x]` |
| `D1.07` | Clear response | Yes | Yes | Yes | — | Yes | Partial | `[!]` |
| `D1.08` | Previous question | Yes | No | Yes | — | Yes | Yes | `[x]` |
| `D1.09` | Next question | Yes | No | No | — | Yes | Yes | `[x]` |
| `D1.10` | Section navigation | Yes | Yes | Yes | — | Yes | Partial | `[~]` |
| `D1.11` | Countdown timer | Yes | Yes | Yes | — | Yes | Yes | `[x]` |
| `D1.12` | Autosave status | Partial | No | No | — | Yes | Partial | `[~]` |
| `D1.13` | Network connectivity status | Yes | No | Yes | — | Yes | Partial | `[~]` |
| `D1.14` | Submission status | Partial | No | No | — | Yes | Partial | `[~]` |
| `D1.15` | Instructions during examination | Yes | No | Yes | — | Yes | Partial | `[~]` |
| `D1.16` | Question images | No | No | No | No | No | No | `[ ]` |
| `D1.17` | Equation rendering | No | No | No | No | No | No | `[ ]` |
| `D1.18` | Code editor | Partial | Partial | No | — | Yes | Partial | `[~]` |
| `D1.19` | Keyboard navigation | Partial | No | Yes | — | Yes | No | `[~]` |
| `D1.20` | Accessibility support | Partial | No | Yes | — | Yes | No | `[~]` |
| `D1.21` | Language selection | No | No | No | No | No | No | `[ ]` |
| `D1.22` | On-screen calculator | No | No | No | No | No | No | `[ ]` |
| `D1.23` | Scientific calculator | No | No | No | No | No | No | `[ ]` |
| `D1.24` | Rough-work scratchpad | No | No | No | No | No | No | `[ ]` |
| `D1.25` | Warning before final submission | Yes | No | No | — | Yes | Yes | `[x]` |
| `D1.26` | Submission receipt | Partial | Partial | Yes | — | Yes | Partial | `[~]` |
| `D1.27` | Unique attempt ID | Yes | Yes | Yes | — | Yes | Yes | `[x]` |
| `D2.01` | Automatic answer saving | Yes | Yes | Yes | — | Yes | Yes | `[x]` |
| `D2.02` | Manual save option where applicable | Yes | No | No | — | Yes | Partial | `[~]` |
| `D2.03` | Answer persistence | No | Yes | Yes | — | — | Yes | `[x]` |
| `D2.04` | Recovery after page refresh | Yes | Yes | No | — | Yes | Yes | `[x]` |
| `D2.05` | Recovery after browser crash | Yes | Yes | Yes | — | Yes | Partial | `[~]` |
| `D2.06` | Recovery after network interruption | Partial | Partial | Yes | — | Yes | Partial | `[~]` |
| `D2.07` | Duplicate submission prevention | Yes | Yes | Yes | — | Yes | Yes | `[x]` |
| `D2.08` | Idempotent submission | No | Yes | No | — | — | Yes | `[x]` |
| `D2.09` | Server-side submission timestamp | No | Yes | Yes | — | — | Yes | `[x]` |
| `D2.10` | Submission confirmation | Partial | No | No | — | Yes | Partial | `[~]` |
| `D2.11` | Final answer locking | No | Yes | Yes | — | — | Yes | `[x]` |
| `D2.12` | Attempt status tracking | Yes | Yes | Yes | — | Yes | Yes | `[x]` |
| `D2.13` | Partial submission recovery | Partial | No | No | — | Yes | Partial | `[~]` |
| `D3.01` | Extra examination time | Yes | Yes | Yes | — | Yes | Partial | `[~]` |
| `D3.02` | Extra time by percentage | Yes | Yes | Yes | — | Yes | Yes | `[x]` |
| `D3.03` | Extra time by fixed duration | No | No | No | No | No | No | `[ ]` |
| `D3.04` | Separate examination attempt | No | No | No | No | No | No | `[ ]` |
| `D3.05` | Accessible question presentation | No | No | No | No | No | No | `[ ]` |
| `D3.06` | Screen-reader support | Partial | No | Yes | — | Yes | Partial | `[~]` |
| `D3.07` | Keyboard-only navigation | Partial | No | Yes | — | Yes | No | `[~]` |
| `D3.08` | Font-size adjustment | No | No | No | No | No | No | `[ ]` |
| `D3.09` | High-contrast mode | No | No | No | No | No | No | `[ ]` |
| `D3.10` | Alternative examination arrangements | No | No | No | No | No | No | `[ ]` |
| `D3.11` | Accommodation audit history | Yes | Partial | Yes | — | — | Partial | `[~]` |
| `E1.01` | Examination calendar | No | No | No | No | No | No | `[ ]` |
| `E1.02` | Timetable management | No | No | No | No | No | No | `[ ]` |
| `E1.03` | Multiple examination scheduling | No | No | Yes | — | — | Partial | `[~]` |
| `E1.04` | Bulk scheduling | No | No | No | No | No | No | `[ ]` |
| `E1.05` | Conflict detection | No | No | No | No | No | No | `[ ]` |
| `E1.06` | Student schedule conflict detection | No | No | No | No | No | No | `[ ]` |
| `E1.07` | Faculty schedule conflict detection | No | No | No | No | No | No | `[ ]` |
| `E1.08` | Examination rescheduling | Partial | Partial | No | — | — | No | `[~]` |
| `E1.09` | Delayed start | No | Yes | No | — | No | No | `[~]` |
| `E1.10` | Extended duration | Partial | Partial | Yes | — | — | Partial | `[~]` |
| `E1.11` | Emergency pause | No | No | No | No | No | No | `[ ]` |
| `E1.12` | Exam reopening | No | No | No | No | No | No | `[ ]` |
| `E1.13` | Authorized retest | No | No | No | No | No | No | `[ ]` |
| `E1.14` | Automatic exam activation | No | No | No | — | — | Partial | `[~]` |
| `E1.15` | Automatic exam closure | No | No | No | — | — | Partial | `[~]` |
| `E2.01` | Examination centre creation | No | No | No | No | No | No | `[ ]` |
| `E2.02` | Computer lab management | No | No | No | No | No | No | `[ ]` |
| `E2.03` | Room management | No | No | No | No | No | No | `[ ]` |
| `E2.04` | Seating capacity | No | No | No | No | No | No | `[ ]` |
| `E2.05` | Computer allocation | No | No | No | No | No | No | `[ ]` |
| `E2.06` | Student seating assignment | No | No | No | No | No | No | `[ ]` |
| `E2.07` | Invigilator allocation | No | No | No | No | No | No | `[ ]` |
| `E2.08` | Centre-wise examination attendance | No | No | No | No | No | No | `[ ]` |
| `E2.09` | Centre-wise incident reports | No | No | No | No | No | No | `[ ]` |
| `E2.10` | Centre-wise performance reports | No | No | No | No | No | No | `[ ]` |
| `E3.01` | Admit card generation | No | No | No | No | No | No | `[ ]` |
| `E3.02` | Candidate check-in | No | No | No | No | No | No | `[ ]` |
| `E3.03` | Identity verification | No | No | No | No | No | No | `[ ]` |
| `E3.04` | Attendance tracking | Yes | No | Yes | — | — | No | `[~]` |
| `E3.05` | Absent candidate tracking | No | Yes | No | — | — | Partial | `[~]` |
| `E3.06` | Late candidate handling | No | No | No | No | No | No | `[ ]` |
| `E3.07` | Candidate start authorization | No | No | No | No | No | No | `[ ]` |
| `E3.08` | Candidate-specific extra time | Yes | Yes | Yes | — | — | Yes | `[x]` |
| `E3.09` | Candidate-specific exam reopening | No | No | No | No | No | No | `[ ]` |
| `E3.10` | Candidate-specific incident reporting | Partial | No | Yes | — | No | Partial | `[~]` |
| `F1.01` | Tab-switch detection | Partial | Partial | Yes | — | Yes | Partial | `[~]` |
| `F1.02` | Visibility-change detection | No | No | No | — | — | Partial | `[~]` |
| `F1.03` | Window-focus monitoring | Partial | No | Yes | — | — | No | `[~]` |
| `F1.04` | Fullscreen exit detection | Partial | No | Yes | — | Yes | Partial | `[~]` |
| `F1.05` | Copy detection | No | No | Yes | — | — | Partial | `[~]` |
| `F1.06` | Paste detection | No | No | No | — | — | No | `[~]` |
| `F1.07` | Cut detection | No | No | Yes | — | — | Partial | `[!]` |
| `F1.08` | Right-click monitoring | Partial | No | No | — | Yes | No | `[~]` |
| `F1.09` | Restricted keyboard shortcut monitoring | No | No | No | — | — | No | `[~]` |
| `F1.10` | Print restriction | No | No | No | No | No | No | `[ ]` |
| `F1.11` | Navigation monitoring | No | No | No | No | No | No | `[ ]` |
| `F1.12` | Page-exit warnings | Yes | Yes | Yes | — | Yes | No | `[x]` |
| `F1.13` | Multiple session detection | No | Partial | Yes | — | — | Partial | `[~]` |
| `F1.14` | Device/session binding | Partial | Partial | Yes | — | Yes | Partial | `[~]` |
| `F1.15` | Browser heartbeat | Yes | Yes | Yes | — | Yes | Yes | `[x]` |
| `F1.16` | Network disconnection tracking | Partial | No | No | — | Yes | No | `[~]` |
| `F1.17` | Network reconnection tracking | Partial | No | No | — | Yes | No | `[~]` |
| `F1.18` | Suspicious event frequency analysis | No | No | No | No | No | No | `[ ]` |
| `F2.01` | Initial face verification | No | No | No | No | No | No | `[ ]` |
| `F2.02` | Continuous face presence detection | No | No | No | No | No | No | `[ ]` |
| `F2.03` | Face matching against enrolled photo | No | No | No | No | No | No | `[ ]` |
| `F2.04` | Multiple-face detection | No | No | No | No | No | No | `[ ]` |
| `F2.05` | Face absence detection | No | No | No | No | No | No | `[ ]` |
| `F2.06` | Face mismatch detection | No | No | No | No | No | No | `[ ]` |
| `F2.07` | Camera obstruction detection | No | No | No | No | No | No | `[ ]` |
| `F2.08` | Camera disabled detection | Partial | No | Yes | — | Yes | Partial | `[~]` |
| `F2.09` | Suspicious movement detection | No | No | No | No | No | No | `[ ]` |
| `F2.10` | Looking-away signals | No | No | No | No | No | No | `[ ]` |
| `F2.11` | Periodic identity verification | No | No | No | No | No | No | `[ ]` |
| `F2.12` | Webcam snapshots | Yes | Yes | Yes | — | — | Yes | `[x]` |
| `F2.13` | Video recording | No | No | No | No | No | No | `[ ]` |
| `F2.14` | Audio monitoring with consent | No | No | No | No | No | No | `[ ]` |
| `F2.15` | Background speech signals | No | No | No | No | No | No | `[ ]` |
| `F2.16` | Proctoring session status | Yes | No | Yes | — | — | No | `[~]` |
| `F2.17` | AI incident summaries | No | No | No | No | No | No | `[ ]` |
| `F2.18` | Evidence storage | No | No | Yes | — | — | Yes | `[x]` |
| `F2.19` | Evidence retention policy | No | Yes | Yes | — | — | Partial | `[!]` |
| `F3.01` | Screen-sharing permission | No | No | No | No | No | No | `[ ]` |
| `F3.02` | Screen recording | No | No | No | No | No | No | `[ ]` |
| `F3.03` | Multiple display detection where supported | Partial | No | Yes | — | Yes | Partial | `[~]` |
| `F3.04` | Screen switching detection where supported | No | No | No | No | No | No | `[ ]` |
| `F3.05` | Unauthorized application monitoring through secure client | No | No | No | No | No | No | `[ ]` |
| `F3.06` | Browser navigation monitoring | No | No | No | No | No | No | `[ ]` |
| `F3.07` | Restricted website detection | No | No | No | No | No | No | `[ ]` |
| `F3.08` | Remote desktop indicators | No | No | No | No | No | No | `[ ]` |
| `F3.09` | Screen evidence storage | No | No | No | No | No | No | `[ ]` |
| `F3.10` | Screen recording review | No | No | No | No | No | No | `[ ]` |
| `F3.11` | Live invigilator screen view | No | No | No | No | No | No | `[ ]` |
| `F4.01` | SEB compatibility | No | No | No | No | No | No | `[ ]` |
| `F4.02` | Exam-specific SEB configuration | No | No | No | No | No | No | `[ ]` |
| `F4.03` | Browser lockdown | No | No | No | No | No | No | `[ ]` |
| `F4.04` | Restricted navigation | No | No | No | No | No | No | `[ ]` |
| `F4.05` | Allowed URL configuration | No | No | No | No | No | No | `[ ]` |
| `F4.06` | Application restrictions | No | No | No | No | No | No | `[ ]` |
| `F4.07` | Restricted keyboard shortcuts | No | No | No | No | No | No | `[ ]` |
| `F4.08` | Protected configuration | No | No | No | No | No | No | `[ ]` |
| `F4.09` | Browser-to-server verification | No | No | No | No | No | No | `[ ]` |
| `F4.10` | Exam start verification | No | No | No | No | No | No | `[ ]` |
| `F4.11` | Configuration validation | No | No | No | No | No | No | `[ ]` |
| `F4.12` | Secure browser compatibility tests | No | No | No | No | No | No | `[ ]` |
| `F4.13` | Candidate instructions and installation flow | No | No | No | No | No | No | `[ ]` |
| `F5.01` | Live invigilator dashboard | Yes | Yes | Yes | — | — | Yes | `[x]` |
| `F5.02` | Multiple webcam feeds | No | No | No | No | No | No | `[ ]` |
| `F5.03` | Student-specific monitoring | Partial | No | No | — | — | No | `[~]` |
| `F5.04` | Real-time incident notifications | Partial | No | No | — | — | No | `[~]` |
| `F5.05` | Manual identity verification | No | No | No | No | No | No | `[ ]` |
| `F5.06` | Manual intervention | Yes | No | Yes | — | — | Yes | `[x]` |
| `F5.07` | Warning issuance | No | No | No | No | No | No | `[ ]` |
| `F5.08` | Pause attempt | No | No | No | No | No | No | `[ ]` |
| `F5.09` | Terminate attempt | Yes | Yes | Yes | — | Yes | Yes | `[x]` |
| `F5.10` | Request room scan | No | No | No | No | No | No | `[ ]` |
| `F5.11` | Student-invigilator communication | No | No | No | No | No | No | `[ ]` |
| `F5.12` | Invigilator assignment | No | No | No | No | No | No | `[ ]` |
| `F5.13` | Supervisor escalation | No | No | No | No | No | No | `[ ]` |
| `F5.14` | Invigilator notes | Partial | No | Yes | — | — | No | `[~]` |
| `F5.15` | Incident evidence attachment | No | No | No | No | No | No | `[ ]` |
| `F5.16` | Post-exam review | Partial | No | No | — | — | No | `[~]` |
| `F5.17` | Invigilator activity logs | Partial | No | Yes | — | — | Partial | `[~]` |
| `F6.01` | Code similarity detection | Yes | Yes | No | — | — | Yes | `[x]` |
| `F6.02` | Cross-student submission comparison | No | No | No | — | — | Yes | `[x]` |
| `F6.03` | Cross-exam comparison | No | No | No | No | No | No | `[ ]` |
| `F6.04` | AST-based comparison | No | No | No | No | No | No | `[ ]` |
| `F6.05` | Variable renaming resistance | No | No | No | — | — | Yes | `[x]` |
| `F6.06` | Code structure comparison | No | No | No | — | — | No | `[~]` |
| `F6.07` | Similarity percentage | Yes | No | No | — | — | No | `[x]` |
| `F6.08` | Unusual identical mistakes detection | No | No | No | No | No | No | `[ ]` |
| `F6.09` | Submission timing correlation | Partial | No | No | — | — | No | `[~]` |
| `F6.10` | Similarity report | Partial | No | Yes | — | — | No | `[~]` |
| `F6.11` | Faculty review | Partial | No | No | — | — | No | `[~]` |
| `F6.12` | Integration with JPlag or equivalent | No | No | No | No | No | No | `[ ]` |
| `F7.01` | Duplicate file detection | No | No | No | No | No | No | `[ ]` |
| `F7.02` | Text similarity checking | No | No | Yes | — | — | Partial | `[~]` |
| `F7.03` | Source attribution | No | No | No | No | No | No | `[ ]` |
| `F7.04` | Citation checking | No | No | No | No | No | No | `[ ]` |
| `F7.05` | Cross-student comparison | No | No | Yes | — | — | Partial | `[~]` |
| `F7.06` | Historical submission comparison | No | No | No | No | No | No | `[ ]` |
| `F7.07` | Version history | No | No | No | No | No | No | `[ ]` |
| `F7.08` | AI-writing indicators with appropriate uncertainty | No | No | No | No | No | No | `[ ]` |
| `F7.09` | Faculty review | Partial | No | No | — | — | No | `[~]` |
| `F7.10` | Plagiarism report | Partial | No | Yes | — | — | No | `[~]` |
| `F8.01` | Unique incident ID | No | No | Yes | — | — | No | `[~]` |
| `F8.02` | Candidate identification | No | No | Yes | — | — | Yes | `[x]` |
| `F8.03` | Examination identification | No | No | Yes | — | — | Partial | `[~]` |
| `F8.04` | Timestamp | No | No | No | — | — | No | `[x]` |
| `F8.05` | Duration | No | No | No | No | No | No | `[ ]` |
| `F8.06` | Incident category | No | No | Yes | — | — | No | `[~]` |
| `F8.07` | Severity | No | No | Yes | — | — | No | `[~]` |
| `F8.08` | Risk score | No | No | No | No | No | No | `[ ]` |
| `F8.09` | Confidence level | No | No | No | No | No | No | `[ ]` |
| `F8.10` | Evidence reference | No | No | No | No | No | No | `[ ]` |
| `F8.11` | Event source | No | No | Yes | — | — | No | `[~]` |
| `F8.12` | Review status | No | No | No | — | — | Partial | `[~]` |
| `F8.13` | Reviewer assignment | No | No | No | No | No | No | `[ ]` |
| `F8.14` | Reviewer notes | No | No | No | — | — | No | `[~]` |
| `F8.15` | Final decision | No | No | No | — | — | Partial | `[~]` |
| `F8.16` | Appeal history | No | No | No | No | No | No | `[ ]` |
| `F8.17` | Incident export | No | No | No | No | No | No | `[ ]` |
| `F8.18` | Incident audit history | No | No | Yes | — | — | Partial | `[~]` |
| `F9.01` | False-positive handling | Partial | No | Yes | — | — | No | `[~]` |
| `F9.02` | Human review before disciplinary decisions | No | No | No | — | — | No | `[~]` |
| `F9.03` | Accessibility exceptions | Partial | No | Yes | — | Yes | Partial | `[~]` |
| `F9.04` | Candidate consent | Yes | No | Yes | — | Yes | Partial | `[~]` |
| `F9.05` | Recording disclosure | Partial | No | No | — | Yes | Partial | `[~]` |
| `F9.06` | Evidence access controls | No | No | Yes | — | — | Yes | `[x]` |
| `F9.07` | Configurable evidence retention | No | No | No | No | No | No | `[ ]` |
| `F9.08` | Data deletion policies | No | Yes | Yes | — | — | Partial | `[!]` |
| `F9.09` | Privacy audit | No | No | No | No | No | No | `[ ]` |
| `F9.10` | Incident appeal process | No | No | No | No | No | No | `[ ]` |
| `G1.01` | MCQ automatic grading | Yes | Yes | Yes | — | Yes | Yes | `[x]` |
| `G1.02` | Multiple-answer grading | Yes | Yes | Yes | — | Yes | Yes | `[x]` |
| `G1.03` | Negative marking | Partial | Partial | Yes | Yes | — | Partial | `[~]` |
| `G1.04` | Partial marking | Partial | Partial | Yes | — | Yes | Partial | `[~]` |
| `G1.05` | Numerical tolerance | Yes | Yes | Yes | Yes | Yes | Yes | `[x]` |
| `G1.06` | Case-insensitive matching | Yes | Yes | No | — | — | Yes | `[x]` |
| `G1.07` | Keyword-based evaluation | No | No | No | No | No | No | `[ ]` |
| `G1.08` | Fill-in-the-blank grading | Yes | Yes | Yes | — | Yes | Yes | `[x]` |
| `G1.09` | SQL query evaluation | No | No | No | No | No | No | `[ ]` |
| `G1.10` | File validation | No | No | No | No | No | No | `[ ]` |
| `G1.11` | Programming evaluation | Partial | Partial | Yes | — | Yes | Partial | `[~]` |
| `G1.12` | Hidden test-case evaluation | No | Yes | Yes | — | — | Yes | `[x]` |
| `G1.13` | Time-limit evaluation | No | Partial | No | — | — | Partial | `[~]` |
| `G1.14` | Memory-limit evaluation | No | Partial | Yes | — | — | Partial | `[~]` |
| `G1.15` | Code compilation error handling | No | Yes | No | — | — | Yes | `[x]` |
| `G1.16` | Automatic regrading | Partial | Partial | Yes | — | — | Partial | `[~]` |
| `G1.17` | Score recalculation | No | Yes | Yes | — | — | Yes | `[x]` |
| `G1.18` | Graceful grading failure recovery | Partial | Partial | Yes | — | Yes | Partial | `[~]` |
| `G2.01` | Faculty evaluation dashboard | Yes | Yes | Yes | — | — | Yes | `[x]` |
| `G2.02` | Question-wise evaluation | Yes | Yes | Yes | — | — | Yes | `[x]` |
| `G2.03` | Blind evaluation | Partial | Partial | Yes | — | — | Partial | `[~]` |
| `G2.04` | Anonymous answer review | Partial | No | No | — | — | Partial | `[~]` |
| `G2.05` | Rubric-based evaluation | Partial | Partial | Yes | — | — | Partial | `[~]` |
| `G2.06` | Partial marks | Partial | Partial | Yes | — | — | Partial | `[~]` |
| `G2.07` | Written feedback | Yes | Yes | Yes | — | Yes | Yes | `[x]` |
| `G2.08` | Bulk grading | No | No | No | No | No | No | `[ ]` |
| `G2.09` | Evaluator assignment | No | No | No | No | No | No | `[ ]` |
| `G2.10` | Multiple evaluators | No | No | No | No | No | No | `[ ]` |
| `G2.11` | Second evaluation | No | No | No | No | No | No | `[ ]` |
| `G2.12` | Moderation | No | No | No | No | No | No | `[ ]` |
| `G2.13` | Approval workflow | No | No | No | No | No | No | `[ ]` |
| `G2.14` | Re-evaluation requests | No | No | No | No | No | No | `[ ]` |
| `G2.15` | Marks adjustment with reason | Partial | Partial | Yes | — | — | Partial | `[~]` |
| `G2.16` | Grade locking | No | No | No | No | No | No | `[ ]` |
| `G2.17` | Evaluation audit history | Partial | Partial | Yes | — | — | Partial | `[~]` |
| `G3.01` | AI-assisted descriptive grading | No | No | No | No | No | No | `[ ]` |
| `G3.02` | AI-generated grading rubrics | No | No | No | No | No | No | `[ ]` |
| `G3.03` | AI-generated feedback | No | No | No | No | No | No | `[ ]` |
| `G3.04` | Human moderation of AI grading | No | No | No | No | No | No | `[ ]` |
| `G3.05` | Code quality assessment | Partial | Partial | No | Yes | — | No | `[~]` |
| `G3.06` | Complexity analysis | No | No | No | No | No | No | `[ ]` |
| `G3.07` | Rubric-based project evaluation | No | No | No | No | No | No | `[ ]` |
| `G3.08` | Viva evaluation | No | No | No | No | No | No | `[ ]` |
| `G3.09` | Practical examination evaluation | No | No | No | No | No | No | `[ ]` |
| `G3.10` | Multiple evaluator reconciliation | No | No | No | No | No | No | `[ ]` |
| `H1.01` | Individual results | Yes | Yes | Yes | — | Yes | Yes | `[x]` |
| `H1.02` | Subject-wise results | No | No | No | No | No | No | `[ ]` |
| `H1.03` | Class-wise results | Yes | Yes | Yes | — | — | Yes | `[x]` |
| `H1.04` | Batch-wise results | Yes | Yes | Yes | — | — | No | `[x]` |
| `H1.05` | Department-wise results | Yes | Yes | Yes | — | — | Yes | `[x]` |
| `H1.06` | Semester results | No | No | No | No | No | No | `[ ]` |
| `H1.07` | Internal assessment totals | No | No | No | No | No | No | `[ ]` |
| `H1.08` | Final examination totals | No | No | No | No | No | No | `[ ]` |
| `H1.09` | Grade calculation | No | No | No | No | No | No | `[ ]` |
| `H1.10` | Passing/failing status | No | No | No | No | No | No | `[ ]` |
| `H1.11` | Rank calculation | Yes | Yes | Yes | — | Yes | Yes | `[x]` |
| `H1.12` | Percentile calculation | No | No | No | No | No | No | `[ ]` |
| `H1.13` | Topper lists | No | No | No | No | No | No | `[ ]` |
| `H1.14` | Backlog identification | Partial | No | Yes | — | — | Partial | `[~]` |
| `H1.15` | Absent candidate identification | Yes | Yes | Yes | — | — | Yes | `[x]` |
| `H1.16` | Withheld results | No | No | No | No | No | No | `[ ]` |
| `H1.17` | Result history | Yes | Yes | Yes | — | Yes | Yes | `[x]` |
| `H1.18` | Result publication scheduling | No | Partial | Yes | — | — | Partial | `[~]` |
| `H1.19` | Result visibility controls | Yes | Yes | No | — | Yes | No | `[x]` |
| `H1.20` | Downloadable marksheets | Partial | Partial | Yes | — | Yes | No | `[~]` |
| `H1.21` | Excel export | Partial | No | No | — | — | No | `[~]` |
| `H1.22` | CSV export | Yes | Yes | No | — | — | No | `[x]` |
| `H1.23` | PDF export | No | No | No | No | No | No | `[ ]` |
| `H2.01` | Grade scale configuration | No | No | No | No | No | No | `[ ]` |
| `H2.02` | Grade point calculation | No | No | No | No | No | No | `[ ]` |
| `H2.03` | GPA calculation | No | No | No | No | No | No | `[ ]` |
| `H2.04` | SGPA calculation | No | No | No | No | No | No | `[ ]` |
| `H2.05` | CGPA calculation | No | No | No | No | No | No | `[ ]` |
| `H2.06` | Credit-based grading | No | No | No | No | No | No | `[ ]` |
| `H2.07` | Course outcome mapping | No | No | No | No | No | No | `[ ]` |
| `H2.08` | Semester aggregation | No | No | No | No | No | No | `[ ]` |
| `H2.09` | Historical grade records | No | No | Yes | — | — | Partial | `[~]` |
| `H2.10` | Grade recalculation | No | No | No | No | No | No | `[ ]` |
| `H2.11` | Result correction audit | No | Partial | Yes | — | — | Partial | `[~]` |
| `H3.01` | Provisional answer key | No | No | Yes | — | — | Partial | `[~]` |
| `H3.02` | Recorded response access | Partial | Partial | Yes | — | Yes | Partial | `[~]` |
| `H3.03` | Question-wise answer comparison | Partial | Partial | No | — | Yes | Partial | `[~]` |
| `H3.04` | Student objection submission | No | No | No | No | No | No | `[ ]` |
| `H3.05` | Supporting evidence upload | No | No | No | No | No | No | `[ ]` |
| `H3.06` | Objection fee configuration | No | No | No | No | No | No | `[ ]` |
| `H3.07` | Objection tracking | No | No | No | No | No | No | `[ ]` |
| `H3.08` | Faculty objection review | No | No | No | No | No | No | `[ ]` |
| `H3.09` | Examination committee review | No | No | No | No | No | No | `[ ]` |
| `H3.10` | Final answer key | No | No | No | No | No | No | `[ ]` |
| `H3.11` | Revised scoring | No | No | No | No | No | No | `[ ]` |
| `H3.12` | Withdrawn question handling | No | No | No | No | No | No | `[ ]` |
| `H3.13` | Student notification | No | Partial | No | — | — | Partial | `[~]` |
| `H3.14` | Objection audit history | No | No | No | No | No | No | `[ ]` |
| `I1.01` | Question creation | Yes | Yes | Yes | — | — | Yes | `[x]` |
| `I1.02` | Question editing | No | No | No | No | No | No | `[ ]` |
| `I1.03` | Question bank access | Yes | Yes | Yes | Yes | — | Partial | `[~]` |
| `I1.04` | Question approval | No | No | No | No | No | No | `[ ]` |
| `I1.05` | Exam creation | Yes | Yes | Yes | — | — | Yes | `[x]` |
| `I1.06` | Exam preview | No | No | No | No | No | No | `[ ]` |
| `I1.07` | Test assignment | Yes | Yes | Yes | — | — | Yes | `[x]` |
| `I1.08` | Student attempt monitoring | Yes | Yes | Yes | — | — | Yes | `[x]` |
| `I1.09` | Live attendance | Partial | No | No | — | — | No | `[~]` |
| `I1.10` | Descriptive answer evaluation | Yes | Yes | Yes | — | — | Yes | `[x]` |
| `I1.11` | Incident review | Yes | Yes | Yes | — | — | Yes | `[x]` |
| `I1.12` | Re-evaluation | Partial | Partial | No | — | — | No | `[~]` |
| `I1.13` | Result publication | Yes | Yes | Yes | — | Yes | Yes | `[x]` |
| `I1.14` | Report downloads | No | Yes | Yes | — | — | No | `[x]` |
| `I1.15` | Weak-student identification | Yes | Yes | Yes | — | — | Yes | `[x]` |
| `I1.16` | Remedial test creation | No | No | No | No | No | No | `[ ]` |
| `I1.17` | Class performance analytics | Yes | Yes | Yes | — | — | Yes | `[x]` |
| `I2.01` | Examination calendar | No | No | No | No | No | No | `[ ]` |
| `I2.02` | Scheduled exams | Yes | Yes | Yes | — | — | No | `[~]` |
| `I2.03` | Active exams | Yes | No | No | — | — | No | `[~]` |
| `I2.04` | Completed exams | Yes | Yes | No | — | — | No | `[~]` |
| `I2.05` | Live examination status | Yes | Yes | No | — | — | No | `[~]` |
| `I2.06` | Candidate attendance | Yes | No | No | — | — | No | `[~]` |
| `I2.07` | Absent candidates | Yes | No | No | — | — | No | `[~]` |
| `I2.08` | Invigilator allocation | No | No | No | No | No | No | `[ ]` |
| `I2.09` | Examination centre management | No | No | No | No | No | No | `[ ]` |
| `I2.10` | Technical issue monitoring | Yes | No | Yes | — | — | No | `[~]` |
| `I2.11` | Examination interruption handling | No | Partial | No | — | — | No | `[~]` |
| `I2.12` | Suspicious incident monitoring | Partial | No | No | — | — | No | `[~]` |
| `I2.13` | Submission monitoring | Partial | No | Yes | — | Yes | No | `[~]` |
| `I2.14` | Pending evaluation tracking | Partial | No | No | — | — | No | `[~]` |
| `I2.15` | Result publication | Partial | Partial | No | — | — | No | `[~]` |
| `I2.16` | Examination audit reports | Partial | Partial | No | — | — | No | `[~]` |
| `I3.01` | Institution overview | Partial | No | No | — | — | Partial | `[~]` |
| `I3.02` | Department performance | Yes | Yes | Yes | — | — | Yes | `[x]` |
| `I3.03` | Student participation | Yes | Yes | Yes | — | — | Yes | `[x]` |
| `I3.04` | Faculty activity | No | No | No | No | No | No | `[ ]` |
| `I3.05` | Examination statistics | Partial | No | No | — | — | Partial | `[~]` |
| `I3.06` | Active assessments | Yes | No | No | — | — | Partial | `[~]` |
| `I3.07` | Pending evaluations | No | No | No | No | No | No | `[ ]` |
| `I3.08` | Results overview | Partial | No | Yes | — | — | No | `[~]` |
| `I3.09` | Placement readiness | Partial | Partial | Yes | — | — | Partial | `[~]` |
| `I3.10` | Academic risk indicators | Yes | Yes | Yes | — | — | Yes | `[x]` |
| `I3.11` | Historical performance | Partial | Partial | No | — | — | Partial | `[~]` |
| `I3.12` | Institution-wide reports | No | Partial | No | — | — | No | `[~]` |
| `J1.01` | Total assessments attempted | Partial | Partial | Yes | — | Yes | Partial | `[~]` |
| `J1.02` | Average score | Partial | Partial | No | — | Yes | Partial | `[~]` |
| `J1.03` | Subject-wise performance | No | No | No | No | No | No | `[ ]` |
| `J1.04` | Topic-wise performance | Partial | Partial | Yes | — | Yes | Partial | `[~]` |
| `J1.05` | Accuracy percentage | No | No | No | No | No | No | `[ ]` |
| `J1.06` | Completion time | Partial | No | No | — | Yes | Partial | `[~]` |
| `J1.07` | Improvement over time | Partial | Partial | Yes | — | — | Partial | `[~]` |
| `J1.08` | Coding success rate | No | No | No | No | No | No | `[ ]` |
| `J1.09` | Strength identification | Partial | No | No | — | — | No | `[~]` |
| `J1.10` | Weakness identification | Partial | Partial | No | — | — | Partial | `[~]` |
| `J1.11` | Academic risk indicators | Partial | No | Yes | — | — | Partial | `[~]` |
| `J1.12` | Attendance-performance correlation | No | No | No | No | No | No | `[ ]` |
| `J1.13` | Placement readiness score | Partial | Partial | Yes | — | — | Partial | `[~]` |
| `J2.01` | Class average | Yes | Yes | Yes | — | — | Yes | `[x]` |
| `J2.02` | Highest marks | Yes | No | No | — | — | No | `[x]` |
| `J2.03` | Lowest marks | Yes | No | No | — | — | No | `[x]` |
| `J2.04` | Student participation | Yes | No | Yes | — | — | Yes | `[x]` |
| `J2.05` | Question difficulty | Yes | No | Yes | — | — | Yes | `[x]` |
| `J2.06` | Question accuracy | Partial | No | No | — | — | No | `[~]` |
| `J2.07` | Weak student identification | Yes | Yes | Yes | — | — | Yes | `[x]` |
| `J2.08` | Evaluation turnaround time | No | No | No | No | No | No | `[ ]` |
| `J2.09` | Assessment completion rate | Yes | No | No | — | — | No | `[x]` |
| `J3.01` | Department comparisons | Partial | Partial | Yes | — | — | Partial | `[~]` |
| `J3.02` | Branch comparisons | No | No | No | No | No | No | `[ ]` |
| `J3.03` | Semester comparisons | No | No | No | No | No | No | `[ ]` |
| `J3.04` | Course outcome attainment | No | No | No | No | No | No | `[ ]` |
| `J3.05` | Examination participation | Yes | Yes | Yes | — | — | Yes | `[x]` |
| `J3.06` | Pass percentage | No | No | No | No | No | No | `[ ]` |
| `J3.07` | Grade distribution | Partial | No | Yes | — | — | No | `[~]` |
| `J3.08` | Placement readiness | No | No | No | No | No | No | `[ ]` |
| `J3.09` | Backlog statistics | No | No | No | No | No | No | `[ ]` |
| `J3.10` | Student progression | No | No | No | No | No | No | `[ ]` |
| `J3.11` | Academic performance trends | Partial | Partial | Yes | — | — | No | `[~]` |
| `J4.01` | Difficulty index | Yes | No | Yes | — | — | Yes | `[x]` |
| `J4.02` | Discrimination index | Yes | No | Yes | — | — | Yes | `[x]` |
| `J4.03` | Facility index | No | No | Yes | — | — | No | `[~]` |
| `J4.04` | Distractor analysis | Partial | No | No | — | — | No | `[~]` |
| `J4.05` | Average response time | No | No | No | No | No | No | `[ ]` |
| `J4.06` | Omission rate | Partial | No | No | — | — | No | `[~]` |
| `J4.07` | Question reliability | No | No | No | No | No | No | `[ ]` |
| `J4.08` | Exam reliability | No | No | No | No | No | No | `[ ]` |
| `J4.09` | Question performance history | No | No | No | No | No | No | `[ ]` |
| `J4.10` | Poor-quality question identification | Partial | No | No | — | — | No | `[~]` |
| `K1.01` | Quantitative aptitude | Partial | Partial | Yes | — | — | Partial | `[~]` |
| `K1.02` | Logical reasoning | No | No | Yes | — | — | Partial | `[~]` |
| `K1.03` | Verbal ability | Partial | No | Yes | — | — | Partial | `[~]` |
| `K1.04` | English communication | No | No | No | No | No | No | `[ ]` |
| `K1.05` | Data interpretation | No | No | No | No | No | No | `[ ]` |
| `K1.06` | Programming fundamentals | Partial | Partial | No | — | — | Partial | `[~]` |
| `K1.07` | Technical MCQs | Partial | No | No | — | — | Partial | `[~]` |
| `K1.08` | DSA assessments | No | Partial | No | — | — | Partial | `[~]` |
| `K1.09` | SQL assessments | No | No | No | No | No | No | `[ ]` |
| `K1.10` | Computer science fundamentals | Partial | No | No | — | — | Partial | `[~]` |
| `K1.11` | Essay writing | Partial | No | Yes | — | Yes | Partial | `[~]` |
| `K1.12` | Communication assessments | No | No | No | No | No | No | `[ ]` |
| `K1.13` | Technical interviews | No | No | No | No | No | No | `[ ]` |
| `K2.01` | TCS NQT-style mock tests | No | No | No | No | No | No | `[ ]` |
| `K2.02` | Infosys-style mock tests | No | No | No | No | No | No | `[ ]` |
| `K2.03` | Wipro-style mock tests | No | No | No | No | No | No | `[ ]` |
| `K2.04` | Cognizant-style mock tests | No | No | No | No | No | No | `[ ]` |
| `K2.05` | Accenture-style mock tests | No | No | No | No | No | No | `[ ]` |
| `K2.06` | Product-company mock assessments | No | No | No | No | No | No | `[ ]` |
| `K2.07` | Service-company mock assessments | No | No | No | No | No | No | `[ ]` |
| `K2.08` | Custom employer assessments | Partial | Partial | No | — | — | Partial | `[~]` |
| `K3.01` | Create placement drive | Yes | Yes | Yes | — | — | Yes | `[x]` |
| `K3.02` | Employer information | No | No | No | — | — | No | `[~]` |
| `K3.03` | Eligibility criteria | No | No | Yes | — | — | Partial | `[~]` |
| `K3.04` | Batch selection | Yes | No | Yes | — | — | Yes | `[x]` |
| `K3.05` | Student registration | Yes | Yes | Yes | — | Yes | Yes | `[x]` |
| `K3.06` | Pre-screening assessments | Partial | No | Yes | — | Yes | Partial | `[~]` |
| `K3.07` | Coding rounds | No | Partial | No | — | — | Partial | `[~]` |
| `K3.08` | Technical rounds | No | No | No | — | — | No | `[~]` |
| `K3.09` | Shortlisting | Yes | Yes | Yes | — | — | Yes | `[x]` |
| `K3.10` | Interview scheduling | No | No | Yes | — | — | No | `[~]` |
| `K3.11` | Round-wise scores | No | No | No | No | No | No | `[ ]` |
| `K3.12` | Interview outcomes | No | No | Yes | — | — | No | `[~]` |
| `K3.13` | Placement history | Partial | Partial | No | — | No | No | `[~]` |
| `K3.14` | Employer reports | No | No | No | No | No | No | `[ ]` |
| `K3.15` | Shortlisted candidate exports | Partial | Partial | No | — | — | Partial | `[~]` |
| `K4.01` | Aptitude score | No | No | No | No | No | No | `[ ]` |
| `K4.02` | Coding proficiency | Partial | Partial | No | — | — | No | `[~]` |
| `K4.03` | DSA proficiency | No | Yes | No | — | — | No | `[~]` |
| `K4.04` | Technical knowledge | No | Yes | No | — | — | No | `[~]` |
| `K4.05` | Communication score | No | No | No | No | No | No | `[ ]` |
| `K4.06` | Subject proficiency | No | No | No | No | No | No | `[ ]` |
| `K4.07` | Company-specific readiness | No | No | No | No | No | No | `[ ]` |
| `K4.08` | Historical improvement | Partial | Partial | Yes | — | — | No | `[~]` |
| `K4.09` | Student readiness reports | Partial | No | Yes | — | — | No | `[~]` |
| `L1.01` | In-app notifications | Yes | Yes | Yes | — | Yes | Yes | `[x]` |
| `L1.02` | Email notifications | No | Partial | Yes | — | — | Partial | `[~]` |
| `L1.03` | SMS notifications | No | No | No | No | No | No | `[ ]` |
| `L1.04` | WhatsApp notifications | No | Yes | Yes | — | — | Partial | `[!]` |
| `L1.05` | Examination announcements | Partial | Partial | Yes | — | — | No | `[~]` |
| `L1.06` | Exam reminders | No | Partial | No | — | — | Partial | `[~]` |
| `L1.07` | Faculty reminders | No | No | No | No | No | No | `[ ]` |
| `L1.08` | Schedule change notifications | No | No | No | No | No | No | `[ ]` |
| `L1.09` | Admit card notifications | No | No | No | No | No | No | `[ ]` |
| `L1.10` | Examination start notifications | No | No | No | No | No | No | `[ ]` |
| `L1.11` | Submission confirmation | No | No | No | No | No | No | `[ ]` |
| `L1.12` | Result publication notification | No | Partial | No | — | — | Partial | `[~]` |
| `L1.13` | Re-evaluation deadline reminders | No | No | No | No | No | No | `[ ]` |
| `L1.14` | Placement drive announcements | No | Yes | Yes | — | — | Yes | `[x]` |
| `L1.15` | Notification preferences | Yes | Yes | Yes | — | Yes | Yes | `[x]` |
| `L1.16` | Notification history | Partial | Partial | No | — | Yes | Partial | `[~]` |
| `L1.17` | Bulk notifications | Yes | Yes | No | Yes | — | No | `[!]` |
| `L1.18` | Scheduled notifications | No | Partial | No | Yes | — | Partial | `[~]` |
| `M1.01` | LMS integration | No | No | No | No | No | No | `[ ]` |
| `M1.02` | ERP integration | No | No | No | No | No | No | `[ ]` |
| `M1.03` | Student information system integration | No | No | No | No | No | No | `[ ]` |
| `M1.04` | Single sign-on | No | Yes | No | — | — | No | `[~]` |
| `M1.05` | REST API | No | Yes | Yes | — | — | Yes | `[x]` |
| `M1.06` | Webhooks | No | Partial | Yes | — | — | Partial | `[~]` |
| `M1.07` | LTI integration | No | No | No | No | No | No | `[ ]` |
| `M1.08` | CSV import/export | No | Yes | No | — | — | Yes | `[x]` |
| `M1.09` | Excel import/export | Partial | No | No | — | — | No | `[~]` |
| `M1.10` | PDF reports | Partial | Partial | No | — | — | Partial | `[~]` |
| `M1.11` | Judge0 integration | No | Partial | No | — | — | Partial | `[~]` |
| `M1.12` | Monaco Editor integration | Yes | No | No | — | Yes | Yes | `[x]` |
| `M1.13` | Safe Exam Browser integration | No | No | No | No | No | No | `[ ]` |
| `M1.14` | JPlag integration | No | No | No | No | No | No | `[ ]` |
| `M1.15` | Email provider integration | No | Partial | Yes | — | — | Partial | `[~]` |
| `M1.16` | SMS provider integration | No | Partial | No | — | — | Partial | `[~]` |
| `M1.17` | WhatsApp provider integration | No | Partial | Yes | Partial | — | Partial | `[~]` |
| `M1.18` | Object storage integration | No | Partial | No | — | — | No | `[~]` |
| `M1.19` | External identity verification | No | No | No | No | No | No | `[ ]` |
| `M1.20` | AI model integration | No | Partial | No | — | — | Partial | `[~]` |
| `M1.21` | API documentation | No | No | No | No | No | No | `[ ]` |
| `M1.22` | API versioning | No | Yes | Yes | — | — | No | `[~]` |
| `M1.23` | API authentication | No | Yes | No | — | — | Yes | `[x]` |
| `M1.24` | API rate limiting | No | Yes | No | — | — | No | `[~]` |
| `M1.25` | Webhook retry handling | No | Yes | Yes | — | — | No | `[~]` |
| `M1.26` | Integration health monitoring | No | Yes | No | — | — | No | `[~]` |
| `N1.01` | Authentication security | No | Yes | No | — | — | No | `[!]` |
| `N1.02` | Authorization security | No | Yes | Yes | Partial | — | No | `[x]` |
| `N1.03` | Tenant isolation | No | Yes | Yes | — | — | Yes | `[x]` |
| `N1.04` | API input validation | No | Partial | Yes | Partial | — | Partial | `[~]` |
| `N1.05` | SQL injection protection | No | Yes | No | — | — | No | `[x]` |
| `N1.06` | XSS protection | Yes | Yes | No | Yes | Yes | No | `[~]` |
| `N1.07` | CSRF protection where applicable | No | Yes | No | — | — | No | `[~]` |
| `N1.08` | Secure file uploads | No | Yes | Yes | Partial | — | No | `[~]` |
| `N1.09` | Rate limiting | No | Yes | No | — | — | No | `[~]` |
| `N1.10` | Session security | No | Partial | No | — | — | No | `[~]` |
| `N1.11` | Token expiration | No | Yes | No | — | — | No | `[x]` |
| `N1.12` | Secure password handling | No | Yes | No | — | — | No | `[~]` |
| `N1.13` | Sensitive information protection | No | Yes | Yes | Partial | — | No | `[!]` |
| `N1.14` | Secret management | No | Yes | No | — | — | Partial | `[!]` |
| `N1.15` | Audit logs | No | Yes | Yes | Partial | — | Partial | `[~]` |
| `N2.01` | Server-authoritative timer | No | Yes | No | — | — | Yes | `[x]` |
| `N2.02` | Server-authoritative scoring | No | Yes | No | — | — | Yes | `[x]` |
| `N2.03` | Server-authoritative submission | No | No | No | — | — | No | `[x]` |
| `N2.04` | Attempt state machine | No | Partial | Yes | — | — | Partial | `[~]` |
| `N2.05` | Immutable event history | No | No | Yes | — | — | Partial | `[~]` |
| `N2.06` | Submission idempotency | No | Yes | No | — | — | Yes | `[x]` |
| `N2.07` | Duplicate attempt prevention | No | No | No | — | — | Yes | `[x]` |
| `N2.08` | Hidden answer protection | No | Yes | Yes | — | — | Yes | `[x]` |
| `N2.09` | Hidden test-case protection | No | No | No | — | — | Yes | `[x]` |
| `N2.10` | Unauthorized result modification prevention | No | No | Yes | — | — | Yes | `[x]` |
| `N2.11` | Marks-change audit | No | No | Yes | — | — | Partial | `[~]` |
| `N2.12` | Exam configuration versioning | No | Partial | Yes | — | — | Partial | `[~]` |
| `N3.01` | Network failure recovery | Partial | No | No | — | Yes | Partial | `[~]` |
| `N3.02` | Browser crash recovery | Yes | No | No | — | Yes | No | `[~]` |
| `N3.03` | Autosave reliability | No | Yes | No | — | — | Partial | `[~]` |
| `N3.04` | Database transaction integrity | No | Yes | No | — | — | Partial | `[~]` |
| `N3.05` | Background job retry | No | Yes | No | — | — | No | `[~]` |
| `N3.06` | Failed grading recovery | No | Partial | Yes | — | — | No | `[~]` |
| `N3.07` | Redis failure handling | No | Yes | No | — | — | No | `[~]` |
| `N3.08` | Queue monitoring | No | Partial | No | — | — | No | `[~]` |
| `N3.09` | Video processing recovery | No | No | No | No | No | No | `[ ]` |
| `N3.10` | Concurrent candidate handling | No | No | Yes | Yes | — | No | `[~]` |
| `N3.11` | High-load examination testing | No | No | No | — | — | Partial | `[~]` |
| `N3.12` | Database backup | No | No | No | No | No | No | `[ ]` |
| `N3.13` | Disaster recovery | No | No | No | No | No | No | `[ ]` |
| `N3.14` | System health monitoring | No | Yes | No | — | — | No | `[~]` |
| `N3.15` | Error logging | No | Yes | No | — | — | No | `[~]` |
| `N4.01` | Candidate consent | Yes | No | Yes | — | Yes | Yes | `[x]` |
| `N4.02` | Webcam recording disclosure | Yes | No | No | — | Yes | No | `[x]` |
| `N4.03` | Screen recording disclosure | No | No | No | No | No | No | `[ ]` |
| `N4.04` | Data retention policies | Yes | Yes | Yes | — | Yes | Partial | `[!]` |
| `N4.05` | Data deletion | No | No | No | No | No | No | `[ ]` |
| `N4.06` | Role-based evidence access | No | Yes | Yes | — | — | No | `[x]` |
| `N4.07` | Sensitive data encryption | No | Partial | Yes | — | — | No | `[~]` |
| `N4.08` | Audit access history | No | Partial | No | — | — | No | `[~]` |
| `N4.09` | Accessibility support | Yes | No | No | Yes | Yes | Partial | `[~]` |
| `N4.10` | Privacy incident handling | No | No | No | No | No | No | `[ ]` |
| `N4.11` | Institutional data export | No | Partial | No | — | — | No | `[~]` |
| `N4.12` | Applicable Indian data protection requirements review | No | Yes | No | — | — | No | `[~]` |
| `P1.01` | Page exists | Yes | No | No | Yes | Yes | No | `[x]` |
| `P1.02` | Component exists | Yes | No | No | Yes | Yes | No | `[x]` |
| `P1.03` | Navigation exists | Yes | No | No | — | — | No | `[x]` |
| `P1.04` | Forms work | Yes | Yes | No | Partial | — | No | `[~]` |
| `P1.05` | Validation works | No | No | No | — | — | No | `[~]` |
| `P1.06` | Loading states work | Yes | No | No | — | Yes | No | `[x]` |
| `P1.07` | Empty states work | Yes | No | No | — | Yes | No | `[x]` |
| `P1.08` | Error states work | Yes | No | No | Yes | — | No | `[x]` |
| `P1.09` | API integration works | No | Yes | No | — | — | No | `[~]` |
| `P1.10` | Data persists after refresh | Yes | No | No | — | Yes | No | `[x]` |
| `P1.11` | Role-specific visibility works | Yes | No | No | — | — | No | `[x]` |
| `P1.12` | Unauthorized actions are hidden or disabled | No | No | No | Yes | — | No | `[~]` |
| `P1.13` | Mobile responsiveness works | No | No | No | — | — | No | `[?]` |
| `P1.14` | Accessibility is acceptable | Yes | No | Yes | — | — | No | `[?]` |
| `P1.15` | No critical console errors | No | No | No | — | — | No | `[?]` |
| `P1.16` | No mock data presented as real data | Yes | Yes | No | — | — | No | `[!]` |
| `P2.01` | Route exists | No | Yes | Yes | Partial | — | No | `[x]` |
| `P2.02` | HTTP method is correct | No | Yes | No | — | — | No | `[x]` |
| `P2.03` | Authentication middleware exists | No | Yes | No | — | — | No | `[x]` |
| `P2.04` | Authorization middleware exists | No | Yes | No | — | — | No | `[x]` |
| `P2.05` | Tenant isolation is enforced | No | No | Yes | — | — | No | `[x]` |
| `P2.06` | Request validation exists | No | Partial | No | Partial | — | Partial | `[~]` |
| `P2.07` | Response schema is consistent | No | Yes | No | — | — | No | `[~]` |
| `P2.08` | Database persistence works | No | No | Yes | — | — | No | `[~]` |
| `P2.09` | Error handling exists | No | Yes | Yes | — | — | No | `[~]` |
| `P2.10` | Pagination works | No | Partial | No | — | — | Partial | `[~]` |
| `P2.11` | Filtering works | No | No | No | — | — | No | `[~]` |
| `P2.12` | Sorting works | No | No | No | — | — | No | `[~]` |
| `P2.13` | Rate limiting exists where needed | No | Yes | No | — | — | No | `[~]` |
| `P2.14` | Audit logging exists where required | No | No | Yes | — | — | Partial | `[~]` |
| `P2.15` | API tests exist | No | Yes | Yes | Yes | — | Yes | `[x]` |
| `P2.16` | Invalid requests are rejected | No | Yes | No | — | — | Partial | `[~]` |
| `P2.17` | Unauthorized requests are rejected | No | No | Yes | — | — | Yes | `[x]` |
| `P3.01` | Tables exist | No | No | Yes | — | — | Yes | `[x]` |
| `P3.02` | Columns are correct | No | No | Yes | — | — | Partial | `[~]` |
| `P3.03` | Foreign keys exist | No | No | No | — | — | No | `[x]` |
| `P3.04` | Relationships are correct | No | Yes | No | — | — | Yes | `[x]` |
| `P3.05` | Unique constraints exist | No | No | No | — | — | Yes | `[x]` |
| `P3.06` | Required indexes exist | No | No | Yes | — | — | Yes | `[x]` |
| `P3.07` | Tenant isolation is enforced | No | No | Yes | — | — | Yes | `[x]` |
| `P3.08` | Data integrity is maintained | No | No | No | — | — | Partial | `[~]` |
| `P3.09` | Cascading behavior is safe | No | No | No | — | — | No | `[~]` |
| `P3.10` | Migrations are present | No | Yes | Yes | — | — | No | `[x]` |
| `P3.11` | Migration rollback is considered | No | No | Yes | — | — | No | `[~]` |
| `P3.12` | Historical data is preserved | No | No | Yes | — | — | Partial | `[~]` |
| `P3.13` | Sensitive information is protected | No | No | Yes | — | — | Partial | `[~]` |
| `P3.14` | Database policies are verified | No | Yes | Yes | — | — | Partial | `[~]` |
| `P4.01` | Is there an admin page? | Yes | No | No | Yes | — | No | `[x]` |
| `P4.02` | Is there an actual configuration interface? | Yes | No | No | Yes | — | No | `[x]` |
| `P4.03` | Can administrators create records? | No | No | No | — | — | Yes | `[x]` |
| `P4.04` | Can administrators edit records? | No | No | Yes | — | — | No | `[x]` |
| `P4.05` | Can administrators delete/archive records? | No | No | Yes | — | — | Partial | `[~]` |
| `P4.06` | Are permissions respected? | No | No | Yes | — | — | No | `[x]` |
| `P4.07` | Are actions persisted? | No | No | No | Yes | — | No | `[x]` |
| `P4.08` | Is there a confirmation workflow? | Yes | No | No | Yes | — | No | `[x]` |
| `P4.09` | Is there an audit trail? | No | Yes | Yes | — | — | No | `[~]` |
| `P4.10` | Are relevant reports available? | Yes | No | No | — | — | No | `[~]` |
| `P5.01` | Correct dashboard visibility | Yes | No | Yes | — | Yes | No | `[x]` |
| `P5.02` | Correct examination visibility | No | Yes | Yes | — | — | Yes | `[x]` |
| `P5.03` | Correct data access | No | No | Yes | — | — | No | `[x]` |
| `P5.04` | Correct action permissions | No | No | No | — | — | No | `[x]` |
| `P5.05` | Correct status transitions | No | No | Yes | — | — | No | `[x]` |
| `P5.06` | Correct notifications | No | Yes | No | — | — | Partial | `[~]` |
| `P5.07` | Correct result visibility | No | No | No | — | — | No | `[x]` |
| `P5.08` | Correct error handling | Partial | Yes | No | — | Yes | Partial | `[~]` |

---

## 3. Existing Architecture

- **Frontend architecture (3 React/Vite SPAs):**
  - `apps/web` (learners): hosts **three separate exam players** — `CampusExamPage.tsx` (1,416 lines, `/college/tests/:assignmentId`), `CBTTestPage.tsx` (376 lines, `/test-series/tests/:testId`), and `MockTestPage.tsx` (238 lines, `/course/:courseId/mock-test`). Also `MyCollegePage.tsx`, `CampusResultPage.tsx`, `CollegeDrivesPage.tsx`, `NotificationBell.tsx`, `useLockdown.ts`, `useWebcamSnapshots.ts`, `CodingQuestion.tsx` (Monaco loaded from `unpkg.com` CDN `0.44.0` despite local `0.55.1` dep).
  - `apps/campus` (college staff): `Overview`, `People`, `Batches`, `Tests`, `TestEditor`, `Assignments`, `AssignmentResults`, `LiveBoard` (5s poll), `Marking`, `Analysis`, `Integrity` (30s poll), `Insights`, `StudentReport`, `Placements`, `Courses`, `CourseProgress`, `Content`, `CourseEditor`, `ProblemEditor`, `Community`, `Activity`, `Settings`. **Zero unit/E2E tests.**
  - `apps/admin` (platform staff): `CollegesPage`, `CollegeDetailPage` (create/seats/suspend/licences), `QuestionBankPage` (mcq/msq/nat only), `SeriesTestsPage`, `TestBuilderPage`, `ContentImport`, `ControlCentre` (6 original global kill switches), `AuditLogs` (currently 404s!), `Permissions` (disconnected from `requireAdmin`), `SystemHealth` (mocked telemetry!), `CommunicationCenter` (501 on send). **No UI yet for S2 per-college module toggles.**
- **Backend architecture (2 Express APIs):**
  - `apps/campus-api` (`/campus/v1`): clean `asUser` (RLS in `BEGIN ... SET LOCAL ROLE authenticated ... COMMIT`) + `asSystem` (after access proof). Handles orgs, rosters, departments, batches, sections, tests, assignments, attempts, invigilation, snapshots, analytics, drives, courses, content, community, notifications, modules (`orgModulesRouter` & `platformModulesRouter`). **No Redis / BullMQ** — uses in-memory rate limiter, cooldown maps, and optional `setInterval` scheduler.
  - `apps/api` (`/api`): Supabase Auth + `supabaseJwt`, Redis-backed rate limiting, BullMQ queues, Test Series (`testseries.service.ts`), Course Mock Tests (`mock-test.service.ts`), coding practice + legacy Java/Judge0 executors, AI coach (`ai-provider.service.ts`), payments/referrals, apprenticeship/build-haven, WhatsApp/MSG91/Resend, cron endpoints.
- **Database architecture (`apps/api/supabase/`):**
  - 80+ timestamped Postgres migrations + `campus` and `public` schemas with RLS. PostgREST does not expose `campus`.
  - Uncommitted S0 (`20261226000001`): `ON DELETE RESTRICT` + `guard_test_structure_delete()` + audit-log answer-key/hidden-test redaction + Forge-only public tests + server-only `proctoring_events`/`test_attempts`.
  - Uncommitted S1 (`20261226000002`): immutable server-only `public.test_attempt_questions` snapshot table + `trg_immutable` on audit/evidence/snapshot tables + split `uq_test_attempts_in_progress_*` + `receipt_code`/`receipt_hash` + `trg_guard_attempt_state` + composite `(attempt_id, org_id)` FKs + `FORCE RLS` + helper fixes.
  - Uncommitted S2 (`20261226000003`): 11 `module.*` kill switches + `campus.org_module_settings` + `campus.module_usage_events` + `effective_module_enabled()`.
- **`@repo/assessment-core`:** pure, dependency-free library (`scoring.ts`, `shuffle.ts`, `pools.ts`, `sections.ts`, `proctoring.ts`, `device.ts`, `similarity.ts`, `analytics.ts`, `roster.ts`, `questionSheet.ts`, `judging.ts`, plus S2 `modules.ts`, `registry.ts`, `csv.ts`). *Gap: `registry.ts` is not yet imported by `apps/campus-api` or `apps/api`, and `modules.ts` is duplicated in `packages/contracts`.*
- **Question bank architecture:** 3 disconnected stores: (1) `public.testseries_questions` (exams + test series; no standalone Campus UI/API), (2) `public.problems` (coding practice), (3) `public.steps.content.quiz_questions` JSONB (chapter quizzes + mock tests).
- **Exam & attempt lifecycle:** `campus.assignments` (`draft|published|archived`; `scheduled`/`active`/`closed` derived on read) → `public.test_attempts` (`in_progress|completed` only; no `paused`/`voided`/`reopened`). Attempt start freezes questions/keys/cases into `test_attempt_questions` (S1), deals seeded pools/paper sets A–D, computes `expires_at = least(now() + duration, closesBy)`. Submit atomically transitions `status`, computes `receipt_code`/`receipt_hash` (S1, unrendered in web), scores objective Qs, sets coding/descriptive to `pending`, then calls Judge0 inline.
- **Grading pipeline:** Objective (`mcq`, `msq`, `tf`, `nat`, `fib`) via `scoreAttempt()`. Coding via `@repo/judge` (`javascript`, `python`, `java`, `cpp`; hardcoded 5s/10s/256MB; single process per question; synchronous inside HTTP submit with fallback to `pending` + manual `/regrade`). Descriptive via `Marking.tsx` (single evaluator, optional `?blind=1`, free-text rubric).
- **Proctoring architecture:** Browser telemetry only (`useLockdown.ts` + `useWebcamSnapshots.ts` 320×240 JPEG ≤45KB stored inline as `bytea` in `campus.proctoring_snapshots`, max 40/attempt) + `X-Device-Id` hash + 30s heartbeat + 5s `LiveBoard` polling + O(n²) winnowing similarity computed live on `GET /integrity`. Zero WebRTC, screen capture, SEB, face/audio ML, or native client.
- **Judge0 integration:** `@repo/judge/src/runner.ts` POSTs base64 code + polls every 300ms (20s timeout); dev falls back to **unsandboxed local `child_process`**; prod throws `JudgeUnavailableError`. `JUDGE0_URL` unset in both `.env` files; `infra/judge0/` contains only `README.md`.
- **Redis / BullMQ integration:** Active in `apps/api` ONLY (`apprenticeship-verification` + DLQ, `build-verification` + DLQ, `monetization` with NO DLQ/defaultJobOptions; `email.worker.ts` is an empty stub). **Not used at all in `apps/campus-api`.**
- **Auth & authz:** Supabase JWT verified locally via JWKS ES256 / HS256 (`apps/api` + `apps/campus-api`). Campus RBAC uses 7 built-in roles + `custom_roles` (14 permissions, org-wide only — no dept/batch scoping). Platform admin checks `public.users.role` (`admin_roles`/`admin_permissions` disconnected).

---

## 4. Part O — End-to-End Workflow Trace Summary (10 Flows, 154 Steps)

| Flow | Overall Status | Steps | First Breakpoint |
|---|---|---:|---|
| **FLOW 1** Institution onboarding | PARTIAL | 12 | Step 3 (no `academic_years` table / UI input), Step 5 (no degree courses/semesters/subjects), Step 9 (`batch_faculty` unused) |
| **FLOW 2** Question creation | PARTIAL | 13 | Step 1 (no standalone Campus Q bank UI/API), Step 4 (no attachments), Steps 9–11 (no preview/review/approval), Step 13 (no version history) |
| **FLOW 3** Examination creation | PARTIAL | 19 | Step 3 (no academic session), Step 9 (only binary `section_time_locked`), Steps 14/16/17 (no preview or controller approval) |
| **FLOW 4** Student examination | **MOSTLY COMPLETE** | 18 | Step 5 (no identity verification; consent checkbox + device hash only); Step 18 (S1 `receipt` unrendered in `CampusResultPage.tsx`) |
| **FLOW 5** Proctoring | PARTIAL | 16 | Step 3 (no `getDisplayMedia`/audio), Step 9 (no face absence ML), Step 11 (no invigilator push alert), Step 14 (no pause/resume) |
| **FLOW 6** Coding examination | PARTIAL | 17 | Step 5 (hardcoded global time/memory limits), Step 13 (no background queue), Step 17 (faculty cannot inspect submitted code/verdicts) |
| **FLOW 7** Manual evaluation | PARTIAL | 14 | Step 10 (no second evaluator), Steps 11–13 (no moderation/approval/grade lock) |
| **FLOW 8** Result publication | PARTIAL | 13 | Steps 5–7 (no faculty/controller sign-off/approval), Step 11 (no marksheet PDF), Step 13 (no answer-key/solution release) |
| **FLOW 9** Answer objection & re-eval | **NOT IMPLEMENTED** | 12 | Step 2 (no recorded responses on `CampusResultPage`); Steps 3–12 completely absent |
| **FLOW 10** Placement examination | PARTIAL | 15 | Steps 4–6 (no typed templates), Step 11 (no scoring/ranking engine), Step 14 (no interview scorecard), Step 15 (no employer report w/ scores) |

*(Exact total from [O.md](./O.md): **154 steps — 78 `[x]`, 40 `[~]`, 32 `[ ]`, 4 `[!]`**, **0 / 10 flows 100% complete**.)*

---

## 5. Existing vs Missing Features (All 867 Audited Items: A–N + P)

### A. Fully Implemented & Verified (`[x]` — 193 items)
- **Part A (13):** `A1.01` Multiple institution support; `A1.07` Institution activation/deactivation; `A2.03` Department management; `A2.04` Faculty/branch management; `A2.09` Section management; `A2.13` Student-to-batch assignment; `A2.14` Student-to-section assignment; `A3.01` Bulk student import using CSV/Excel; `A3.02` Bulk faculty import; `A3.07` Bulk user activation/deactivation; `A3.12` User authentication; `A4.08` Placement officer; `A4.10` Student
- **Part B (15):** `B1.02` Create questions; `B2.01` Question ID; `B2.03` Question description; `B2.14` Question type; `B2.15` Marks; `B2.20` Answer key; `B2.27` Creation and modification timestamps; `B3.01` Single-choice MCQ; `B3.02` Multiple-select MCQ; `B3.03` True/False; `B3.11` Numerical answer; `B5.01` Write code from scratch; `B5.13` Multiple programming languages; `B5.15` Hidden test cases; `B5.16` Sample test cases
- **Part C (27):** `C1.01` Exam title; `C1.07` Institution; `C1.15` Examination duration; `C1.16` Start date/time; `C1.17` End date/time; `C1.21` Draft status; `C1.23` Published status; `C2.05` Assign by batch; `C2.06` Assign by section; `C2.13` Placement eligibility rules; `C3.01` Multiple exam sections; `C3.03` Section-specific duration; `C3.07` Question pools; `C3.08` Random question selection; `C3.09` Different paper sets; `C4.01` Configurable attempt limits; `C4.02` Multiple attempts; `C4.03` Whole-exam timer; `C4.04` Section-wise timer; `C4.06` Free navigation; `C4.08` Allow backtracking; `C4.10` Allow answer changes; `C4.11` Prevent answer changes after section submission; `C4.14` Auto-submit on expiry; `C4.17` Resume after interruption; `C4.18` Result visibility configuration; `C4.22` Post-exam feedback
- **Part D (19):** `D1.01` Dedicated examination player; `D1.03` Question palette; `D1.04` Answered status; `D1.05` Unanswered status; `D1.06` Mark for review; `D1.08` Previous question; `D1.09` Next question; `D1.11` Countdown timer; `D1.25` Warning before final submission; `D1.27` Unique attempt ID; `D2.01` Automatic answer saving; `D2.03` Answer persistence; `D2.04` Recovery after page refresh; `D2.07` Duplicate submission prevention; `D2.08` Idempotent submission; `D2.09` Server-side submission timestamp; `D2.11` Final answer locking; `D2.12` Attempt status tracking; `D3.02` Extra time by percentage
- **Part E (1):** `E3.08` Candidate-specific extra time
- **Part F (14):** `F1.12` Page-exit warnings; `F1.15` Browser heartbeat; `F2.12` Webcam snapshots; `F2.18` Evidence storage; `F5.01` Live invigilator dashboard; `F5.06` Manual intervention; `F5.09` Terminate attempt; `F6.01` Code similarity detection; `F6.02` Cross-student submission comparison; `F6.05` Variable renaming resistance; `F6.07` Similarity percentage; `F8.02` Candidate identification; `F8.04` Timestamp; `F9.06` Evidence access controls
- **Part G (11):** `G1.01` MCQ automatic grading; `G1.02` Multiple-answer grading; `G1.05` Numerical tolerance; `G1.06` Case-insensitive matching; `G1.08` Fill-in-the-blank grading; `G1.12` Hidden test-case evaluation; `G1.15` Code compilation error handling; `G1.17` Score recalculation; `G2.01` Faculty evaluation dashboard; `G2.02` Question-wise evaluation; `G2.07` Written feedback
- **Part H (9):** `H1.01` Individual results; `H1.03` Class-wise results; `H1.04` Batch-wise results; `H1.05` Department-wise results; `H1.11` Rank calculation; `H1.15` Absent candidate identification; `H1.17` Result history; `H1.19` Result visibility controls; `H1.22` CSV export
- **Part I (13):** `I1.01` Question creation; `I1.05` Exam creation; `I1.07` Test assignment; `I1.08` Student attempt monitoring; `I1.10` Descriptive answer evaluation; `I1.11` Incident review; `I1.13` Result publication; `I1.14` Report downloads; `I1.15` Weak-student identification; `I1.17` Class performance analytics; `I3.02` Department performance; `I3.03` Student participation; `I3.10` Academic risk indicators
- **Part J (10):** `J2.01` Class average; `J2.02` Highest marks; `J2.03` Lowest marks; `J2.04` Student participation; `J2.05` Question difficulty; `J2.07` Weak student identification; `J2.09` Assessment completion rate; `J3.05` Examination participation; `J4.01` Difficulty index; `J4.02` Discrimination index
- **Part K (4):** `K3.01` Create placement drive; `K3.04` Batch selection; `K3.05` Student registration; `K3.09` Shortlisting
- **Part L (3):** `L1.01` In-app notifications; `L1.14` Placement drive announcements; `L1.15` Notification preferences
- **Part M (4):** `M1.05` REST API; `M1.08` CSV import/export; `M1.12` Monaco Editor integration; `M1.23` API authentication
- **Part N (15):** `N1.02` Authorization security; `N1.03` Tenant isolation; `N1.05` SQL injection protection; `N1.11` Token expiration; `N2.01` Server-authoritative timer; `N2.02` Server-authoritative scoring; `N2.03` Server-authoritative submission; `N2.06` Submission idempotency; `N2.07` Duplicate attempt prevention; `N2.08` Hidden answer protection; `N2.09` Hidden test-case protection; `N2.10` Unauthorized result modification prevention; `N4.01` Candidate consent; `N4.02` Webcam recording disclosure; `N4.06` Role-based evidence access
- **Part P (35):** `P1.01` Page exists; `P1.02` Component exists; `P1.03` Navigation exists; `P1.06` Loading states work; `P1.07` Empty states work; `P1.08` Error states work; `P1.10` Data persists after refresh; `P1.11` Role-specific visibility works; `P2.01` Route exists; `P2.02` HTTP method is correct; `P2.03` Authentication middleware exists; `P2.04` Authorization middleware exists; `P2.05` Tenant isolation is enforced; `P2.15` API tests exist; `P2.17` Unauthorized requests are rejected; `P3.01` Tables exist; `P3.03` Foreign keys exist; `P3.04` Relationships are correct; `P3.05` Unique constraints exist; `P3.06` Required indexes exist; `P3.07` Tenant isolation is enforced; `P3.10` Migrations are present; `P4.01` Is there an admin page?; `P4.02` Is there an actual configuration interface?; `P4.03` Can administrators create records?; `P4.04` Can administrators edit records?; `P4.06` Are permissions respected?; `P4.07` Are actions persisted?; `P4.08` Is there a confirmation workflow?; `P5.01` Correct dashboard visibility; `P5.02` Correct examination visibility; `P5.03` Correct data access; `P5.04` Correct action permissions; `P5.05` Correct status transitions; `P5.07` Correct result visibility

### B. Partially Implemented & Requiring Completion (`[~]` — 315 items)
- **Part A (22):** `A1.03` Institution profile; `A1.04` Institution branding; `A1.05` Institution-level settings; `A1.08` Institution subscription and feature access controls; `A2.05` Course/program management; `A2.08` Batch management; `A2.12` Faculty-to-department assignment; `A3.05` Student enrollment; `A3.06` Faculty enrollment; `A3.08` Student profile management; `A3.09` Faculty profile management; `A3.10` Student ID/roll number management; `A3.13` Password reset; `A3.14` Session management; `A3.17` Granular permissions; `A3.19` Permission audit logs; `A4.01` Platform owner/super administrator; `A4.02` Institution administrator; `A4.05` Head of Department; `A4.06` Faculty/teacher; `A4.07` Invigilator; `A4.09` Evaluator
- **Part B (35):** `B1.01` Central question bank; `B1.03` Edit questions; `B1.04` Delete/archive questions; `B1.05` Duplicate questions; `B1.06` Bulk question import; `B1.08` Excel/CSV import; `B1.13` Question revision history; `B1.14` Question ownership and authorship; `B1.15` Question tagging; `B1.16` Question search; `B1.17` Advanced question filters; `B1.18` Question difficulty classification; `B1.20` Question performance statistics; `B2.04` Instructions; `B2.10` Topic; `B2.12` Difficulty level: Easy, Medium, Hard, Expert; `B2.16` Negative marks; `B2.17` Partial marking; `B2.19` Tags and keywords; `B2.21` Explanation; `B2.22` Solution; `B3.04` Yes/No; `B3.08` Fill in the blanks; `B3.10` One-word answer; `B4.01` Short answer; `B4.02` Long answer; `B4.03` Essay; `B4.04` Paragraph writing; `B5.02` Debug existing code; `B5.14` Custom compiler configurations; `B5.17` Custom time limits; `B5.18` Custom memory limits; `B6.09` Reading comprehension; `B7.05` Randomized answer options; `B7.06` Randomized question ordering
- **Part C (26):** `C1.02` Description; `C1.03` Instructions; `C1.04` Academic year; `C1.06` Examination type; `C1.08` Department; `C1.09` Branch; `C1.11` Course; `C1.12` Assigned faculty; `C1.13` Total marks; `C1.18` Exam visibility; `C1.22` Scheduled status; `C1.24` Active status; `C1.25` Completed status; `C1.26` Archived status; `C2.02` Assign by department; `C2.03` Assign by branch; `C2.08` Bulk candidate upload; `C2.11` Eligibility based on previous marks; `C3.13` Question grouping; `C3.15` Section navigation restrictions; `C4.09` Disable backtracking; `C4.12` Negative marking; `C4.13` Partial marks; `C4.15` Late submission handling; `C4.21` Immediate feedback; `C5.03` Duplicate examinations
- **Part D (19):** `D1.02` Fullscreen mode; `D1.10` Section navigation; `D1.12` Autosave status; `D1.13` Network connectivity status; `D1.14` Submission status; `D1.15` Instructions during examination; `D1.18` Code editor; `D1.19` Keyboard navigation; `D1.20` Accessibility support; `D1.26` Submission receipt; `D2.02` Manual save option where applicable; `D2.05` Recovery after browser crash; `D2.06` Recovery after network interruption; `D2.10` Submission confirmation; `D2.13` Partial submission recovery; `D3.01` Extra examination time; `D3.06` Screen-reader support; `D3.07` Keyboard-only navigation; `D3.11` Accommodation audit history
- **Part E (9):** `E1.03` Multiple examination scheduling; `E1.08` Examination rescheduling; `E1.09` Delayed start; `E1.10` Extended duration; `E1.14` Automatic exam activation; `E1.15` Automatic exam closure; `E3.04` Attendance tracking; `E3.05` Absent candidate tracking; `E3.10` Candidate-specific incident reporting
- **Part F (42):** `F1.01` Tab-switch detection; `F1.02` Visibility-change detection; `F1.03` Window-focus monitoring; `F1.04` Fullscreen exit detection; `F1.05` Copy detection; `F1.06` Paste detection; `F1.08` Right-click monitoring; `F1.09` Restricted keyboard shortcut monitoring; `F1.13` Multiple session detection; `F1.14` Device/session binding; `F1.16` Network disconnection tracking; `F1.17` Network reconnection tracking; `F2.08` Camera disabled detection; `F2.16` Proctoring session status; `F3.03` Multiple display detection where supported; `F5.03` Student-specific monitoring; `F5.04` Real-time incident notifications; `F5.14` Invigilator notes; `F5.16` Post-exam review; `F5.17` Invigilator activity logs; `F6.06` Code structure comparison; `F6.09` Submission timing correlation; `F6.10` Similarity report; `F6.11` Faculty review; `F7.02` Text similarity checking; `F7.05` Cross-student comparison; `F7.09` Faculty review; `F7.10` Plagiarism report; `F8.01` Unique incident ID; `F8.03` Examination identification; `F8.06` Incident category; `F8.07` Severity; `F8.11` Event source; `F8.12` Review status; `F8.14` Reviewer notes; `F8.15` Final decision; `F8.18` Incident audit history; `F9.01` False-positive handling; `F9.02` Human review before disciplinary decisions; `F9.03` Accessibility exceptions; `F9.04` Candidate consent; `F9.05` Recording disclosure
- **Part G (14):** `G1.03` Negative marking; `G1.04` Partial marking; `G1.11` Programming evaluation; `G1.13` Time-limit evaluation; `G1.14` Memory-limit evaluation; `G1.16` Automatic regrading; `G1.18` Graceful grading failure recovery; `G2.03` Blind evaluation; `G2.04` Anonymous answer review; `G2.05` Rubric-based evaluation; `G2.06` Partial marks; `G2.15` Marks adjustment with reason; `G2.17` Evaluation audit history; `G3.05` Code quality assessment
- **Part H (10):** `H1.14` Backlog identification; `H1.18` Result publication scheduling; `H1.20` Downloadable marksheets; `H1.21` Excel export; `H2.09` Historical grade records; `H2.11` Result correction audit; `H3.01` Provisional answer key; `H3.02` Recorded response access; `H3.03` Question-wise answer comparison; `H3.13` Student notification
- **Part I (23):** `I1.03` Question bank access; `I1.09` Live attendance; `I1.12` Re-evaluation; `I2.02` Scheduled exams; `I2.03` Active exams; `I2.04` Completed exams; `I2.05` Live examination status; `I2.06` Candidate attendance; `I2.07` Absent candidates; `I2.10` Technical issue monitoring; `I2.11` Examination interruption handling; `I2.12` Suspicious incident monitoring; `I2.13` Submission monitoring; `I2.14` Pending evaluation tracking; `I2.15` Result publication; `I2.16` Examination audit reports; `I3.01` Institution overview; `I3.05` Examination statistics; `I3.06` Active assessments; `I3.08` Results overview; `I3.09` Placement readiness; `I3.11` Historical performance; `I3.12` Institution-wide reports
- **Part J (17):** `J1.01` Total assessments attempted; `J1.02` Average score; `J1.04` Topic-wise performance; `J1.06` Completion time; `J1.07` Improvement over time; `J1.09` Strength identification; `J1.10` Weakness identification; `J1.11` Academic risk indicators; `J1.13` Placement readiness score; `J2.06` Question accuracy; `J3.01` Department comparisons; `J3.07` Grade distribution; `J3.11` Academic performance trends; `J4.03` Facility index; `J4.04` Distractor analysis; `J4.06` Omission rate; `J4.10` Poor-quality question identification
- **Part K (23):** `K1.01` Quantitative aptitude; `K1.02` Logical reasoning; `K1.03` Verbal ability; `K1.06` Programming fundamentals; `K1.07` Technical MCQs; `K1.08` DSA assessments; `K1.10` Computer science fundamentals; `K1.11` Essay writing; `K2.08` Custom employer assessments; `K3.02` Employer information; `K3.03` Eligibility criteria; `K3.06` Pre-screening assessments; `K3.07` Coding rounds; `K3.08` Technical rounds; `K3.10` Interview scheduling; `K3.12` Interview outcomes; `K3.13` Placement history; `K3.15` Shortlisted candidate exports; `K4.02` Coding proficiency; `K4.03` DSA proficiency; `K4.04` Technical knowledge; `K4.08` Historical improvement; `K4.09` Student readiness reports
- **Part L (6):** `L1.02` Email notifications; `L1.05` Examination announcements; `L1.06` Exam reminders; `L1.12` Result publication notification; `L1.16` Notification history; `L1.18` Scheduled notifications
- **Part M (14):** `M1.04` Single sign-on; `M1.06` Webhooks; `M1.09` Excel import/export; `M1.10` PDF reports; `M1.11` Judge0 integration; `M1.15` Email provider integration; `M1.16` SMS provider integration; `M1.17` WhatsApp provider integration; `M1.18` Object storage integration; `M1.20` AI model integration; `M1.22` API versioning; `M1.24` API rate limiting; `M1.25` Webhook retry handling; `M1.26` Integration health monitoring
- **Part N (29):** `N1.04` API input validation; `N1.06` XSS protection; `N1.07` CSRF protection where applicable; `N1.08` Secure file uploads; `N1.09` Rate limiting; `N1.10` Session security; `N1.12` Secure password handling; `N1.15` Audit logs; `N2.04` Attempt state machine; `N2.05` Immutable event history; `N2.11` Marks-change audit; `N2.12` Exam configuration versioning; `N3.01` Network failure recovery; `N3.02` Browser crash recovery; `N3.03` Autosave reliability; `N3.04` Database transaction integrity; `N3.05` Background job retry; `N3.06` Failed grading recovery; `N3.07` Redis failure handling; `N3.08` Queue monitoring; `N3.10` Concurrent candidate handling; `N3.11` High-load examination testing; `N3.14` System health monitoring; `N3.15` Error logging; `N4.07` Sensitive data encryption; `N4.08` Audit access history; `N4.09` Accessibility support; `N4.11` Institutional data export; `N4.12` Applicable Indian data protection requirements review
- **Part P (26):** `P1.04` Forms work; `P1.05` Validation works; `P1.09` API integration works; `P1.12` Unauthorized actions are hidden or disabled; `P2.06` Request validation exists; `P2.07` Response schema is consistent; `P2.08` Database persistence works; `P2.09` Error handling exists; `P2.10` Pagination works; `P2.11` Filtering works; `P2.12` Sorting works; `P2.13` Rate limiting exists where needed; `P2.14` Audit logging exists where required; `P2.16` Invalid requests are rejected; `P3.02` Columns are correct; `P3.08` Data integrity is maintained; `P3.09` Cascading behavior is safe; `P3.11` Migration rollback is considered; `P3.12` Historical data is preserved; `P3.13` Sensitive information is protected; `P3.14` Database policies are verified; `P4.05` Can administrators delete/archive records?; `P4.09` Is there an audit trail?; `P4.10` Are relevant reports available?; `P5.06` Correct notifications; `P5.08` Correct error handling

### C. Completely Missing (`[ ]` — 342 items)
- **Part A (18):** `A1.02` Multi-campus management; `A2.01` Academic year management; `A2.02` Semester management; `A2.06` Subject management; `A2.07` Subject-to-semester mapping; `A2.10` Class/group management; `A2.11` Subject-to-faculty assignment; `A2.15` Academic progression and historical records; `A2.16` Promotion to the next semester/year; `A2.17` Archived academic sessions; `A3.03` Individual student creation; `A3.04` Individual faculty creation; `A3.11` Registration number management; `A3.15` Single sign-on support; `A3.18` Role inheritance where applicable; `A4.03` Principal/director; `A4.04` Examination controller; `A4.11` Auditor/read-only user
- **Part B (68):** `B1.07` Bulk question export; `B1.09` Question preview; `B1.10` Question approval workflow; `B1.11` Question review workflow; `B1.12` Question version history; `B1.19` Question usage history; `B1.21` Duplicate question detection; `B1.22` Question translation; `B1.23` Multi-language question support; `B1.24` Question archive and retirement; `B2.02` Question title; `B2.05` Subject; `B2.06` Course; `B2.07` Semester; `B2.08` Unit; `B2.09` Chapter; `B2.11` Subtopic; `B2.13` Bloom's taxonomy classification; `B2.18` Expected time; `B2.23` Images and attachments; `B2.24` Question author; `B2.25` Reviewer; `B2.26` Approval status; `B3.05` Assertion and Reason; `B3.06` Match the following; `B3.07` Sequence/Ordering; `B3.09` Dropdown blanks; `B3.12` Matrix/Grid selection; `B4.05` File upload; `B4.06` PDF submission; `B4.07` Image upload; `B4.08` Mathematical working; `B4.09` Diagram drawing; `B4.10` Audio response; `B4.11` Video response; `B4.12` Viva/oral response; `B4.13` Lab report submission; `B4.14` Handwritten answer upload; `B5.03` Predict program output; `B5.04` Complete missing code; `B5.05` SQL query writing; `B5.06` Database schema design; `B5.07` HTML/CSS/JavaScript exercises; `B5.08` API implementation; `B5.09` Git command exercises; `B5.10` Linux terminal tasks; `B5.11` Regex problems; `B5.12` Code explanation; `B6.01` Image hotspot questions; `B6.02` Diagram labeling; `B6.03` Drag and drop; `B6.04` Graph plotting; `B6.05` Equation editor; `B6.06` Circuit simulation; `B6.07` Map marking; `B6.08` Audio listening tests; `B6.10` Case studies; `B6.11` Spreadsheet tasks; `B6.12` Virtual lab experiments; `B7.01` Question variants; `B7.02` Randomized numerical parameters; `B7.03` Dynamic question generation; `B7.04` Equivalent difficulty variants; `B7.07` AI-assisted question generation; `B7.08` AI-assisted explanation generation; `B7.09` AI-assisted question translation; `B7.10` AI-assisted duplicate detection; `B7.11` Faculty approval of AI-generated questions
- **Part C (37):** `C1.05` Semester; `C1.10` Subject; `C1.14` Passing marks; `C1.19` Examination language; `C1.20` Examination mode; `C2.01` Assign exam to all students; `C2.04` Assign by semester; `C2.07` Assign individual students; `C2.09` Include/exclude students; `C2.10` Eligibility based on attendance; `C2.12` Eligibility based on course completion; `C2.14` Special candidate eligibility; `C2.15` Absent student retest assignment; `C3.02` Section-specific instructions; `C3.04` Section-specific marks; `C3.05` Mandatory sections; `C3.06` Optional sections; `C3.10` Different difficulty distributions; `C3.11` Section-specific negative marking; `C3.12` Section-specific passing marks; `C3.14` Optional questions; `C3.16` Question navigation restrictions; `C4.05` Question-wise timer; `C4.07` Sequential navigation; `C4.16` Configurable grace period; `C4.19` Delayed answer key release; `C4.20` Delayed solution release; `C4.23` Configurable calculator; `C4.24` Configurable scratchpad; `C5.01` Save examination templates; `C5.02` Reuse templates; `C5.04` Subject-specific templates; `C5.05` Semester-specific templates; `C5.06` Placement assessment templates; `C5.07` Department-specific templates; `C5.08` Template permissions; `C5.09` Template versioning
- **Part D (12):** `D1.16` Question images; `D1.17` Equation rendering; `D1.21` Language selection; `D1.22` On-screen calculator; `D1.23` Scientific calculator; `D1.24` Rough-work scratchpad; `D3.03` Extra time by fixed duration; `D3.04` Separate examination attempt; `D3.05` Accessible question presentation; `D3.08` Font-size adjustment; `D3.09` High-contrast mode; `D3.10` Alternative examination arrangements
- **Part E (25):** `E1.01` Examination calendar; `E1.02` Timetable management; `E1.04` Bulk scheduling; `E1.05` Conflict detection; `E1.06` Student schedule conflict detection; `E1.07` Faculty schedule conflict detection; `E1.11` Emergency pause; `E1.12` Exam reopening; `E1.13` Authorized retest; `E2.01` Examination centre creation; `E2.02` Computer lab management; `E2.03` Room management; `E2.04` Seating capacity; `E2.05` Computer allocation; `E2.06` Student seating assignment; `E2.07` Invigilator allocation; `E2.08` Centre-wise examination attendance; `E2.09` Centre-wise incident reports; `E2.10` Centre-wise performance reports; `E3.01` Admit card generation; `E3.02` Candidate check-in; `E3.03` Identity verification; `E3.06` Late candidate handling; `E3.07` Candidate start authorization; `E3.09` Candidate-specific exam reopening
- **Part F (69):** `F1.10` Print restriction; `F1.11` Navigation monitoring; `F1.18` Suspicious event frequency analysis; `F2.01` Initial face verification; `F2.02` Continuous face presence detection; `F2.03` Face matching against enrolled photo; `F2.04` Multiple-face detection; `F2.05` Face absence detection; `F2.06` Face mismatch detection; `F2.07` Camera obstruction detection; `F2.09` Suspicious movement detection; `F2.10` Looking-away signals; `F2.11` Periodic identity verification; `F2.13` Video recording; `F2.14` Audio monitoring with consent; `F2.15` Background speech signals; `F2.17` AI incident summaries; `F3.01` Screen-sharing permission; `F3.02` Screen recording; `F3.04` Screen switching detection where supported; `F3.05` Unauthorized application monitoring through secure client; `F3.06` Browser navigation monitoring; `F3.07` Restricted website detection; `F3.08` Remote desktop indicators; `F3.09` Screen evidence storage; `F3.10` Screen recording review; `F3.11` Live invigilator screen view; `F4.01` SEB compatibility; `F4.02` Exam-specific SEB configuration; `F4.03` Browser lockdown; `F4.04` Restricted navigation; `F4.05` Allowed URL configuration; `F4.06` Application restrictions; `F4.07` Restricted keyboard shortcuts; `F4.08` Protected configuration; `F4.09` Browser-to-server verification; `F4.10` Exam start verification; `F4.11` Configuration validation; `F4.12` Secure browser compatibility tests; `F4.13` Candidate instructions and installation flow; `F5.02` Multiple webcam feeds; `F5.05` Manual identity verification; `F5.07` Warning issuance; `F5.08` Pause attempt; `F5.10` Request room scan; `F5.11` Student-invigilator communication; `F5.12` Invigilator assignment; `F5.13` Supervisor escalation; `F5.15` Incident evidence attachment; `F6.03` Cross-exam comparison; `F6.04` AST-based comparison; `F6.08` Unusual identical mistakes detection; `F6.12` Integration with JPlag or equivalent; `F7.01` Duplicate file detection; `F7.03` Source attribution; `F7.04` Citation checking; `F7.06` Historical submission comparison; `F7.07` Version history; `F7.08` AI-writing indicators with appropriate uncertainty; `F8.05` Duration; `F8.08` Risk score; `F8.09` Confidence level; `F8.10` Evidence reference; `F8.13` Reviewer assignment; `F8.16` Appeal history; `F8.17` Incident export; `F9.07` Configurable evidence retention; `F9.09` Privacy audit; `F9.10` Incident appeal process
- **Part G (20):** `G1.07` Keyword-based evaluation; `G1.09` SQL query evaluation; `G1.10` File validation; `G2.08` Bulk grading; `G2.09` Evaluator assignment; `G2.10` Multiple evaluators; `G2.11` Second evaluation; `G2.12` Moderation; `G2.13` Approval workflow; `G2.14` Re-evaluation requests; `G2.16` Grade locking; `G3.01` AI-assisted descriptive grading; `G3.02` AI-generated grading rubrics; `G3.03` AI-generated feedback; `G3.04` Human moderation of AI grading; `G3.06` Complexity analysis; `G3.07` Rubric-based project evaluation; `G3.08` Viva evaluation; `G3.09` Practical examination evaluation; `G3.10` Multiple evaluator reconciliation
- **Part H (29):** `H1.02` Subject-wise results; `H1.06` Semester results; `H1.07` Internal assessment totals; `H1.08` Final examination totals; `H1.09` Grade calculation; `H1.10` Passing/failing status; `H1.12` Percentile calculation; `H1.13` Topper lists; `H1.16` Withheld results; `H1.23` PDF export; `H2.01` Grade scale configuration; `H2.02` Grade point calculation; `H2.03` GPA calculation; `H2.04` SGPA calculation; `H2.05` CGPA calculation; `H2.06` Credit-based grading; `H2.07` Course outcome mapping; `H2.08` Semester aggregation; `H2.10` Grade recalculation; `H3.04` Student objection submission; `H3.05` Supporting evidence upload; `H3.06` Objection fee configuration; `H3.07` Objection tracking; `H3.08` Faculty objection review; `H3.09` Examination committee review; `H3.10` Final answer key; `H3.11` Revised scoring; `H3.12` Withdrawn question handling; `H3.14` Objection audit history
- **Part I (9):** `I1.02` Question editing; `I1.04` Question approval; `I1.06` Exam preview; `I1.16` Remedial test creation; `I2.01` Examination calendar; `I2.08` Invigilator allocation; `I2.09` Examination centre management; `I3.04` Faculty activity; `I3.07` Pending evaluations
- **Part J (16):** `J1.03` Subject-wise performance; `J1.05` Accuracy percentage; `J1.08` Coding success rate; `J1.12` Attendance-performance correlation; `J2.08` Evaluation turnaround time; `J3.02` Branch comparisons; `J3.03` Semester comparisons; `J3.04` Course outcome attainment; `J3.06` Pass percentage; `J3.08` Placement readiness; `J3.09` Backlog statistics; `J3.10` Student progression; `J4.05` Average response time; `J4.07` Question reliability; `J4.08` Exam reliability; `J4.09` Question performance history
- **Part K (18):** `K1.04` English communication; `K1.05` Data interpretation; `K1.09` SQL assessments; `K1.12` Communication assessments; `K1.13` Technical interviews; `K2.01` TCS NQT-style mock tests; `K2.02` Infosys-style mock tests; `K2.03` Wipro-style mock tests; `K2.04` Cognizant-style mock tests; `K2.05` Accenture-style mock tests; `K2.06` Product-company mock assessments; `K2.07` Service-company mock assessments; `K3.11` Round-wise scores; `K3.14` Employer reports; `K4.01` Aptitude score; `K4.05` Communication score; `K4.06` Subject proficiency; `K4.07` Company-specific readiness
- **Part L (7):** `L1.03` SMS notifications; `L1.07` Faculty reminders; `L1.08` Schedule change notifications; `L1.09` Admit card notifications; `L1.10` Examination start notifications; `L1.11` Submission confirmation; `L1.13` Re-evaluation deadline reminders
- **Part M (8):** `M1.01` LMS integration; `M1.02` ERP integration; `M1.03` Student information system integration; `M1.07` LTI integration; `M1.13` Safe Exam Browser integration; `M1.14` JPlag integration; `M1.19` External identity verification; `M1.21` API documentation
- **Part N (6):** `N3.09` Video processing recovery; `N3.12` Database backup; `N3.13` Disaster recovery; `N4.03` Screen recording disclosure; `N4.05` Data deletion; `N4.10` Privacy incident handling

### D. Broken / Security Issues (`[!]` — 14 items) & Unverified Runtime (`[?]` — 3 items)
- **Part A (3):** `A1.06` Institution data isolation; `A3.16` Custom roles; `A4.12` Custom institutional roles
- **Part D (1):** `D1.07` Clear response
- **Part F (3):** `F1.07` Cut detection; `F2.19` Evidence retention policy; `F9.08` Data deletion policies
- **Part L (2):** `L1.04` WhatsApp notifications; `L1.17` Bulk notifications
- **Part N (4):** `N1.01` Authentication security; `N1.13` Sensitive information protection; `N1.14` Secret management; `N4.04` Data retention policies
- **Part P (1):** `P1.16` No mock data presented as real data
- **Part P (3):** `P1.13` Mobile responsiveness works; `P1.14` Accessibility is acceptable; `P1.15` No critical console errors

---

## 6. Broken Features & Security Problems (Consolidated, Ranked by Severity)

| # | Severity | Issue | Affected Files / API | Root Cause | Reproduction | Suggested Fix |
|---:|---|---|---|---|---|---|
| 1 | **CRITICAL** | Uncommitted S0/S1/S2 migrations unapplied on live DB (`proctoring_insert`, cascade deletes, `audit_log` answer keys, `Public read published tests`, composite FKs, snapshots) | `apps/api/supabase/migrations/20261226000001..003.sql` | Local workspace contains fixes not yet approved/applied to live DB | Query live DB policies before running migrations | Owner reviews & schedules approved rollout (after fixing #4 below) |
| 2 | **HIGH** | Hardcoded OpenRouter API key in git-tracked files (values NOT printed) | `apps/api/test-db.js:10`, `apps/api/test-db.ts:11` | Ad-hoc test script committed with literal key | Read tracked file | Revoke/rotate key on OpenRouter, replace with `process.env`, remove from git history |
| 3 | **HIGH** | Plaintext secret leakage into `public.admin_logs` | `apps/api/src/middleware/adminLogging.ts:52`, `apps/api/src/modules/admin/routes/admin.ts:161,209` | Logs raw `req.body` on `PUT /admin/settings` and `PUT /admin/ai/config` | Update AI key as admin; inspect `admin_logs.new_value` | Pass `req.body` through `maskSettings()` / secret-key scrubber before logging |
| 4 | **HIGH** | S1 immutability trigger breaks 90-day webcam snapshot retention purge (and no scheduler calls purge cron) | `apps/api/src/modules/core/routes/cron.ts:154-156` vs `20261226000002_s1_attempt_protection.sql:61-82` | `trg_immutable` blocks `DELETE` on `proctoring_snapshots` unless `app.allow_retention_purge='on'`, which `cron.ts` never sets | Apply S1 + call `POST /api/cron/purge-personal-data` | Wrap purge delete in `BEGIN; SET LOCAL app.allow_retention_purge='on'; DELETE...; COMMIT;` and wire scheduled caller |
| 5 | **HIGH** | Custom role privilege escalation in Campus API | `apps/campus-api/src/routes/org.ts:318,541-574` | `PATCH /members/:memberId` skips self-check on `customRoleId`; `members.manage` holders can edit/create roles granting all 12 permissions | Staff with `members.manage` calls `PATCH /roles/:id` or self-assigns `customRoleId` | Block self `customRoleId` changes and disallow granting permissions caller lacks |
| 6 | **HIGH** | Revoked sessions still accepted by `campus-api` | `apps/campus-api/src/auth.ts` | Never checks `isSessionRevoked()` / `sessionGuard` (only `apps/api` does) | Sign out/revoke session; call `/campus/v1/me` with same JWT | Share Redis revocation check with `campus-api` auth middleware |
| 7 | **HIGH** | Cross-tenant admin exposure & missing Zod in `admin-testseries` | `apps/api/src/modules/testseries/admin/admin-testseries.service.ts:169-290,403-556` | Never filters by `owner_org_id` and accepts raw unvalidated `req.body` | Admin calls `GET/PATCH/DELETE /api/admin/test-series/questions` | Scope to `FORGE_ORG` (unless explicit cross-org audit action) + add Zod schemas |
| 8 | **HIGH** | Phone OTP auth broken in prod & unrevocable | `apps/api/src/modules/auth/controllers/auth-phone.controller.ts:158,255` vs `middleware/auth.ts:75` | Mints JWT signed with `JWT_SECRET` (rejected in prod) without Supabase session ID | Verify OTP with `NODE_ENV=production`; call `/api/users/me` | Issue real Supabase session or migrate to Supabase Phone Auth |
| 9 | **HIGH** | Blind marking identity leaks | `apps/campus-api/src/routes/assignments.ts:655-692` | Client-toggled `?blind=1` returns real `attemptId` UUID and chronological `submitted_at` ordering | Call `GET /assignments/:id/marking?blind=1` and cross-ref `/live` | Add server-enforced blind setting, opaque script tokens, deterministic shuffle |
| 10 | **HIGH** | `gradeCodingAnswers` lost-update race on `answers` JSONB | `apps/campus-api/src/services/attempts.ts:327-373` | Reads without `FOR UPDATE`, awaits Judge0, overwrites entire `answers` array | Run `markAnswer` while `gradeCodingAnswers` executes | Re-read & merge only coding fields under `FOR UPDATE` after Judge0 returns |
| 11 | **HIGH** | Legacy Java endpoints still leak expected outputs on stdin & swallow Judge0 errors | `apps/api/src/modules/execution/services/javaExecutor.ts:343`, `judge0.service.ts:144,171-174` | Uses pre-`@repo/judge` stdin format `${input}||${output}` | Submit Java code inspecting stdin on `/api/execute/java` | Route all Java execution through `@repo/judge` |
| 12 | **HIGH** | `guardDevice` fails open when `X-Device-Id` omitted | `apps/campus-api/src/services/attempts.ts:250` | Early return when `!client?.deviceId` | Strip `X-Device-Id` header during proctored exam | Reject missing device ID on device-bound exams (or record explicit warning) |
| 13 | **HIGH** | `CBTTestPage` clear-response bug (`D1.07`) | `apps/web/src/pages/testseries/CBTTestPage.tsx:255-263` vs `testseries.service.ts:392-393` | Sends `{}` while server preserves omitted fields (`!== undefined`) | Select option, click Save & Next, click Clear, refresh page | Send `{ selectedOptions: null, natValue: null, markedForReview }` |
| 14 | **MEDIUM** | `Admin AuditLogs` 404, `CommunicationCenter` 501, `broadcastNotification` fake success, `SystemHealth` mocked data | `AuditLogs.tsx:51` vs `admin.ts:214`; `admin.ts:675-683`; `admin.service.ts:221-240`; `admin-health.service.ts:55-76` | Route mismatch (`/audit-logs` vs `/logs`), unimplemented bulk send, fake `{ recipients: 0 }`, `Math.random()` response times | Open `/audit-logs`, send bulk msg, view `/system-health` | Fix URL, implement or hide bulk send, remove mock telemetry |
| 15 | **MEDIUM** | `whatsapp.service.ts` broken queries & `email.worker.ts` empty stub | `apps/api/src/modules/communication/services/whatsapp.service.ts`, `workers/email.worker.ts` | Queries nonexistent `phone_number`, `whatsapp_notifications`, `current_streak`, `completed`; `{ head: true }` then `.length` | Trigger WhatsApp cron | Align column names & count query or retire dead service |
| 16 | **MEDIUM** | S2 module gating incomplete & receipt unrendered in web | `apps/campus-api/src/app.ts:131-136`, `campus.service.ts:169-187`, `CampusResultPage.tsx` | `requireOrgModule` only on `/analytics` & `/drives`; `AttemptView` omits `receipt` | Disable `question-bank` / `proctoring` and hit API; complete exam in `apps/web` | Mount `requireOrgModule` on remaining routers + wire `receipt` UI in web |
| 17 | **MEDIUM** | `testseries` autosave race + non-transactional start + `AdminTestsService.update` `COALESCE` bug | `testseries.service.ts:289-302,351-399`, `admin-testseries.service.ts:264` | Missing `FOR UPDATE`, missing option validation, missing txn, `COALESCE` blocks clearing `release_at` | Fire parallel autosaves / pass `releaseAt: null` | Wrap in `BEGIN ... FOR UPDATE ... COMMIT`, validate options |
| 18 | **MEDIUM** | `RedisStore` outage breaks all rate-limited `apps/api` routes; PG TLS defaults `rejectUnauthorized: false` | `apps/api/src/middleware/rateLimit.ts:11-36`, `config/database.ts:85-89` | No `passOnStoreError`/fallback; `Boolean(ca)` false when no CA | Stop Redis; hit `/api/auth/signin` | Add fallback store / safe error handling; default TLS verify true |
| 19 | **MEDIUM** | `CampusExamPage` submit deadlock on 400/422 + `cut` logged as `copy` + `consent.webcam` stripped | `CampusExamPage.tsx:714,765,1203`, `useLockdown.ts:116`, `student.ts:128-131` | `saveState` stays `'error'` when `pending` empties; `cut` bound to `block('copy')`; Zod drops `webcam` | Trigger 400 autosave; press Ctrl+X; decline webcam | Reset `saveState` when `pending` empty; add `'cut'` event; persist `webcam` boolean |
| 20 | **MEDIUM** | Live-table reads instead of S1 snapshots in `marking`, `integrity`, `analytics` + `regrade` contradictions | `assignments.ts:253-279,447,664`, `analytics.ts:71,249`, `attempts.ts:1138-1158` | Calls `analysisQuestions`/`markingQuestions` on live tables; `/regrade` blocks `evaluator` role, writes no audit log, and says "after fixing test cases" despite frozen S1 snapshot | Edit question post-attempt; call `/regrade` as evaluator | Read `test_attempt_questions`, allow `assessments.grade` on `/regrade`, log audit, clarify key-amendment flow |
| 21 | **MEDIUM** | Campus permission/UX bugs: `Question setter` 403 on `/tests`, `admin` empty `Settings.tsx`, `drives.ts` skips `withSubUnits`, HTML injection in `email.service.ts`, `csv.ts` mangles negative numbers (`'-0.5`) | `tests.ts:19`, `Settings.tsx:66,139`, `drives.ts`, `email.service.ts:55-115`, `csv.ts:4-8` | Inconsistent permission gates & regex | Test as each role; export negative score CSV | Align role gates, call `withSubUnits`, add `escapeHtml`, skip numeric negatives in `csvCell` |
| 22 | **MEDIUM** | `POST /tests/:testId/copy` skips `is_published=true`; `paper_versions` shifts mid-exam; `notifyFeedback` fires pre-release; `extendAttempt` audit non-atomic | `tests.ts:539`, `attempts.ts:539,646`, `assignments.ts:563,720,734` | Inconsistent guards & separate txn | Copy draft shared test; add student mid-exam; extend time | Add `is_published` guard, persist seed/version snapshot, wrap `extendAttempt` audit atomically |

---

## 7. Duplicate Functionality Inventory (Extend, Don't Recreate)

1. **Three exam/test engines:** Campus (`apps/campus-api/src/services/attempts.ts` + `CampusExamPage.tsx`), Test Series (`testseries.service.ts` + `CBTTestPage.tsx`), Course Mock Tests (`mock-test.service.ts` + `MockTestPage.tsx`).
2. **Three question stores:** `public.testseries_questions`, `public.problems`, `public.steps.content.quiz_questions`.
3. **Dual/drifted type lists:** `registry.ts` (7 types, **unused by apps**) vs `questionSheet.ts` (6 types) vs `admin-testseries`/`contentImport`/`CBTTestPage` (3 types).
4. **Dual module manifests:** `packages/assessment-core/src/modules.ts` vs `packages/contracts/src/modules/manifest.ts`.
5. **Dual CSV templates & parsers:** `QUESTION_SHEET_TEMPLATE` (`assessment-core`) vs `QUESTION_TEMPLATE` (`apps/campus/src/lib/sheets.ts`); `questionSheet.ts` vs `contentImport.service.ts` + `csv.util.ts` vs `adminUsers.service.ts:121`.
6. **Dual Judge0 layers:** `@repo/judge` vs legacy `apps/api/src/modules/execution/services/{judge0.service,javaExecutor}.ts`.
7. **Dual email senders:** Resend SDK (`apps/api`) vs raw `fetch` (`apps/campus-api/src/services/notify.ts`).
8. **Triple audit tables:** `campus.audit_log`, `public.admin_audit_logs`, `public.admin_logs`.
9. **Dual payment/referral/resume routes & API entrypoints:** `/api/payments` (v1) vs `/api/v2/payments`; `/api/referrals` vs `/api/v2/referrals`; `/api/user-resume` vs `/api/resume`; `server.ts` vs stale `index.ts`.
10. **Dead schema/placeholders:** `campus.batch_faculty`, `campus.module_usage_events` (read-only), `org.billing`, `public.admin_roles`/`admin_permissions` (disconnected), `workers/email.worker.ts`, `app.allow_reopen`.

---

## 8. Integration Recommendations

| Component | Recommendation | Rationale |
|---|---|---|
| **Judge0** | **Keep & configure** (pin compose/k8s manifests, eliminate legacy `judge0.service.ts`/`javaExecutor.ts`) | Shared `@repo/judge` client already works and passed 29/29 tests; just needs deployment config, per-question limits, MLE/OLE verdicts, and BullMQ queue wrapping. |
| **Safe Exam Browser (SEB)** | **Integrate externally (do not build custom native browser)** | Standard browsers cannot block OS apps/shortcuts/remote desktop (F3.05–F3.08, F4.01–F4.13). Integrate `.seb` config generation + `X-SafeExamBrowser-ConfigKeyHash` / `RequestHash` validation. |
| **JPlag / Dolos** | **Integrate via background worker (keep winnowing for fast pre-screen)** | Current `similarity.ts` regex winnowing works well as a lightweight check (4/12 `[x]`), but lacks AST/CFG, cross-exam comparison, and async execution. |
| **PrairieLearn question model** | **Adopt concepts in schema (do not import framework)** | Adopt versioned question packages, parameterized variant seeds, and explicit `test_attempt_questions` amendment records (extending S1). |
| **Moodle question-bank concepts** | **Adopt concepts** | Standalone org bank, categories/hierarchy, approval state machine (`draft → review → approved → retired`), usage stats, GIFT/QTI/CSV export. |
| **S3 / R2 / GCS Object Storage** | **Integrate for media, uploads & proctoring** | Required before file-upload questions, audio/video responses, PDF marksheets, or scaling webcam snapshots beyond Postgres `bytea`. |
| **Resend / MSG91 / WhatsApp / AI / Payment** | **Configure existing stubs/SDKs behind owner approval & env validation** | Unify email via Resend + BullMQ; fix `whatsapp.service.ts` schema bugs before turning on; keep AI strictly for drafts/evidence for human review. |

---

## 9. Development Roadmap (Prioritized — No Invented Timelines)

- **P0 — Critical for a working, safe college examination system** *(Complexity: Medium)*
  1. Fix security defects #2–#13 above (revoke OpenRouter key, scrub `admin_logs`, set `app.allow_retention_purge='on'` in `cron.ts`, fix custom-role privilege escalation, enforce `isSessionRevoked` in `campus-api`, scope `admin-testseries` to `FORGE_ORG` + Zod, fix phone OTP prod JWT, fix blind-marking `attemptId`/order leak, fix `gradeCodingAnswers` `FOR UPDATE` race, remove legacy `javaExecutor`/`judge0.service` stdin leak, fail-closed `guardDevice`, fix `CBTTestPage` clear-response).
  2. Approve & apply S0/S1/S2 migrations (`20261226000001..003`) once #4 is patched; mount `requireOrgModule` across all Campus routes; read `test_attempt_questions` in `marking`, `integrity`, `analytics`.
  3. Wire `receipt` display in `apps/web` (`CampusResultPage.tsx` / `campus.service.ts`), fix `CampusExamPage` submit deadlock + `cut` event + `consent.webcam` + offline banner + Monaco local bundling, fix evaluator/Question-setter/Settings 403/UX bugs, fix `AuditLogs` 404.
  4. Configure & queue Judge0 in `apps/campus-api` (per-question time/memory limits, MLE/OLE verdicts, BullMQ retry worker, faculty code inspection view) + configure `RESEND_API_KEY` + scheduler cron.
- **P1 — Important for institutional adoption** *(Complexity: High)*
  - Academic hierarchy (`academic_years`, `semesters`, `subjects`, `batch_faculty` UI/API, promotion), built-in roles (`principal`, `controller`, `hod`, `auditor`) with dept/batch scoping, `Settings` / `TestEditor` missing edit forms (edit existing Qs, `topic`/`difficulty`/`explanation`, `academicYear`).
  - Standalone Campus question bank + version history + draft/review/approval workflow + duplicate detection + bulk export + `question_groups` authoring UI + images/KaTeX equations + `registry.ts` single-source adoption + consolidate 3 exam players.
  - Exam builder completion (passing marks, exam templates, fixed-duration & proctoring accommodations, clone own test, reschedule notifications, `attempt_adjustments` old→new + reason, grade locking, second evaluator & moderation, recorded answers + answer-key/solution release + objection/re-evaluation workflow via key-amendment table).
  - Results & ops (letter grades, GPA/SGPA/CGPA, rank/percentile/toppers, withheld, scheduled publish, marksheet PDFs, exam calendar, rooms/labs, invigilator allocation, attendance register, admit cards, pause/reopen, unified incident table + appeals + push alerts).
- **P2 — Advanced capabilities** *(Complexity: High)*
  - Remaining B3/B4 objective types (`yes_no`, `assertion_reason`, `matching`, `ordering`, `dropdown_blanks`, `matrix`, `one_word` — kept `publishable: false` until `apps/web` supports them), opt-in MSQ partial/negative marks, keyword scoring, AST plagiarism background jobs (JPlag/Dolos), analytics expansion (CO/PO attainment, attendance correlation, KR-20/alpha, faculty turnaround, readiness rollup for TPO), original placement templates (TCS/Infosys/Wipro/Cognizant/Accenture style — original content only) + drive round scores/interview scorecards/employer PDF reports.
  - Outbound webhooks, API keys, OpenAPI docs, Redis-backed rate limiting in `campus-api`, structured logging + Sentry init, Playwright E2E suite for Campus + student exam, real `SystemHealth` telemetry, DPDP self-service export/erasure.
- **P3 — External / native / optional enhancements** *(Complexity: Very High; owner approval + vendor accounts required)*
  - SEB / native desktop client (F3.05–F3.08, F4), WebRTC live webcam/screen feeds & room scan, face/head/audio ML proctoring, S3/R2 object storage for AV/file questions & recordings, SQL/Git/Linux/API judge sandboxes, enterprise SSO (SAML/OIDC/SCIM), LMS/ERP/SIS/LTI, SMS/WhatsApp exam alerts, Razorpay objection fees, AI question/rubric/grading drafts (strictly human-reviewed).

---

## 10. Final Recommendation (Answers to Part Q.9)

1. **Is the existing assessment engine production-ready?**  
   **No.** While `@repo/assessment-core` and the Campus attempt flow are solid and well-tested against local Postgres (110/110 integration, 31/31 SQL/RLS, 109/109 core), critical security defects remain open (#2–#12 above), S0/S1/S2 migrations are uncommitted/unapplied, Judge0/Resend/scheduler are unconfigured in `apps/campus-api/.env`, coding grading runs synchronously without a queue, `CBTTestPage` clear-response is broken, and there are zero browser E2E tests.
2. **Can a college conduct a complete examination using the current system?**  
   **Only a basic online quiz/exam (MCQ/MSQ/TF/NAT/FIB/descriptive + dev-only coding)** with email-verified roster onboarding, timed sections, pools, basic browser lockdown, optional webcam snapshots, manual marking, and CSV results. It **cannot** conduct a full university semester exam lifecycle (no academic year/semester/subject, no controller approval, no calendar/rooms/admit cards/attendance, no pause/reopen, no grade lock/moderation/second evaluation, no GPA/marksheets/PDFs, no answer-key release/objections).
3. **What prevents institutional deployment?**  
   Open High/Critical security findings (#1–#12), unconfigured Judge0/Resend/scheduler/object storage, lack of academic structure/roles/controller approvals, no question editing/standalone bank/attachments/equations, no grade locking/moderation/objections/marksheets, and S1's conflict with `cron.ts` retention purge.
4. **What are the most serious security weaknesses?**  
   (1) Hardcoded OpenRouter API key in tracked `apps/api/test-db.{js,ts}`; (2) plaintext secrets logged into `public.admin_logs`; (3) Campus `custom_roles` self-assignment & `members.manage` privilege escalation; (4) `campus-api` ignoring revoked sessions; (5) `admin-testseries` cross-tenant access + missing Zod; (6) pre-S0 live DB allowing direct `proctoring_events` inserts, cascade deletes, and leaked answer keys in `audit_log`; (7) blind-marking `attemptId` leak; (8) fail-open `guardDevice`; (9) legacy Java stdin expected-output leak; (10) `phone` OTP prod JWT mismatch.
5. **What is missing compared with established assessment platforms (Moodle / PrairieLearn / SEB / JPlag / NeoPAT)?**  
   Standalone versioned/approved bank & rich/interactive/math/media items (Moodle/PrairieLearn), parameterized variants (PrairieLearn), SEB/OS lockdown & screen/ML proctoring (SEB), AST cross-exam background plagiarism (JPlag), and typed placement blueprints + round scorecards + employer packs (NeoPAT).
6. **Which existing modules should be extended?**  
   Extend `apps/campus-api` (`tests`, `assignments`, `attempts`, `analytics`, `drives`, `org`, `notify`, `modules`), `@repo/assessment-core` (`registry`, `scoring`, `csv`, `similarity`, `analytics`), `@repo/judge`, and `public.test_attempt_questions` (adding an immutable key-amendment layer rather than disabling S1 immutability).
7. **Which features should be built from scratch?**  
   Academic structure (`academic_years`/`semesters`/`subjects`/promotion), standalone Campus question bank + review/versioning, exam templates & operations (calendar/centres/rooms/admit cards/check-in/pause/reopen), structured rubrics/multi-eval/moderation/grade-lock, academic grading (GPA/SGPA/CGPA/PDF marksheets), answer-key release & objections/re-eval, unified incident/risk/appeal subsystem, and placement round scorecards/employer reports.
8. **What should be developed first?**  
   Execute **P0 immediately**: rotate/remove the tracked OpenRouter key, patch `adminLogging`, patch `cron.ts` for `app.allow_retention_purge`, fix Campus custom-role escalation + session revocation + `gradeCodingAnswers` race + blind-marking leak + `CBTTestPage` clear bug + `admin-testseries` tenant scoping + legacy Java stdin leak, verify/apply approved S0/S1/S2 migrations, wire `requireOrgModule` on all Campus routers and `receipt` in `apps/web`, and stand up BullMQ-backed Judge0 + Resend/scheduler cron.
