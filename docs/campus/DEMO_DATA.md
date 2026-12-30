# Forge Campus Demo Data Guide

This guide documents the idempotent full-stack demo seeder at `scripts/demo/seed-campus-full.mjs`, which populates a complete college workspace across every Campus module so staff and reviewers can test every screen and student flow end-to-end.

## Safety rules

- **Local & dev databases only:** The script checks `DATABASE_URL` and prints the host/database before running. Pass `--org-slug <slug>` to target a college workspace (default: `demo`).
- **Existing credentials are preserved:** When a demo user already exists in Supabase Auth (`auth.users`) or `public.users`, its password is **not** overwritten. Only newly created `*@demo.forge.edu` accounts receive the documented demo password (`Demo@12345`).
- **Idempotent:** Re-running the script updates/upserts safely via deterministic IDs or lookup checks (`ON CONFLICT DO NOTHING`) without duplicating departments, batches, tests, drives, or incidents.

## Demo accounts created (`@demo.forge.edu`)

Every newly provisioned demo account uses password **`Demo@12345`** (for local/dev testing only):

| Email | Role | Department / Scope | Focus in Demo |
|---|---|---|---|
| `principal@demo.forge.edu` | `principal` | Institution-wide | Executive dashboard, reports, exports, audit logs |
| `controller@demo.forge.edu` | `exam_controller` | Institution-wide | Controller desk, sessions, pauses, grade locks, publication |
| `hod.cse@demo.forge.edu` | `hod` | Scoped to CSE department | Department analytics, batches, remedial plans |
| `faculty.dsa@demo.forge.edu` | `faculty` | CSE (CS301) | Question bank authoring, tests, exam builder, marking |
| `faculty.dbms@demo.forge.edu` | `faculty` | CSE (CS302) | Question type studio, SQL specs, practical exams |
| `evaluator@demo.forge.edu` | `evaluator` | Scoped to CSE-2027 | Blind rubric marking, reconciliation, moderation |
| `invigilator@demo.forge.edu` | `invigilator` | Central Complex | Live board monitoring, attendance, incident review |
| `tpo@demo.forge.edu` | `placement_officer` | Institution-wide | Placement drives, cutoff shortlisting, interviews, readiness |
| `auditor@demo.forge.edu` | `auditor` | Read-only | Compliance ledgers, DPDP logs, immutable histories |

Existing owners on the targeted org (for example `admin@forge.demo` on `demo`) keep their ownership membership and password untouched.

### Demo Students (`CSE 2027` — Sections A & B)

| Email | Roll Number | Section | CGPA | Backlogs | Scenario Covered |
|---|---|---|---|---|---|
| `aarav.sharma@demo.forge.edu` | `23CS001` | A | `9.2` | `0` | Cohort topper, shortlisted in drives, ready for `/college` |
| `diya.patel@demo.forge.edu` | `23CS002` | A | `8.6` | `0` | High performer, submitted re-evaluation / objection flow |
| `rohan.verma@demo.forge.edu` | `23CS003` | A | `8.1` | `0` | Mid-tier score, active attempt & placement applicant |
| `ananya.iyer@demo.forge.edu` | `23CS004` | A | `7.5` | `0` | Question objection submitted on released key |
| `kabir.nair@demo.forge.edu` | `23CS005` | B | `6.1` | `2` | At-risk student enrolled in active Remedial Plan |
| `meera.joshi@demo.forge.edu` | `23CS006` | B | `7.8` | `0` | Granted +25% extra time accessibility accommodation |
| `vikram.rao@demo.forge.edu` | `23CS007` | B | `6.9` | `1` | Flagged telemetry incident with pending student appeal |
| `sana.khan@demo.forge.edu` | `23CS008` | B | `5.8` | `2` | Absent in completed mid-sem; eligible for remedial & special attempt |

## Running the seeder

### Option 1: Against local dev Supabase / `apps/campus-api/.env`

```bash
node scripts/demo/seed-campus-full.mjs --org-slug demo
```

Then sign in at `http://demo.localhost:5175` (Staff Portal) or `http://localhost:5174/college` (Student Web for any `@demo.forge.edu` student).

### Option 2: Against disposable local Postgres 17 (no Supabase required)

```bash
DATABASE_URL="postgresql://postgres@127.0.0.1:54329/lh_demo_test" node scripts/demo/seed-campus-full.mjs --local-pg --org-slug demo
```

## Module Coverage Map

1. **Academic (`/academic`, `/batches`, `/people`)**: 2 campuses, School of Computing + CSE/IT departments, 2025-26 (archived) & 2026-27 (active) academic years, Semesters 5 & 6, B.Tech CSE program, CS301/CS302/CS303 subjects, Batches `CSE 2027` (Sections A & B) & `CSE 2026`, Class group (`Honors Track A`), faculty subject allocations, and previewed roster entries.
2. **Roles & Access (`/roles`)**: Built-in permissions plus custom `Lab Coordinator` role inheriting `faculty` + invigilation, scoped HOD & Evaluator assignments, and audit log history.
3. **Question Bank & Studio (`/question-bank`, `/question-types`)**: 12+ versioned questions across `mcq`, `msq`, `tf`, `nat`, `fib`, `descriptive`, and `coding` (draft, in-review, approved), 1 comprehension passage group, 1 near-duplicate pair, 4 extended specs (`assertion_reason`, `matching`, `sql_query`, `matrix_grid`), and 1 parametric template.
4. **Tests, Exam Builder & Templates (`/tests`, `/exam-builder`, `/exam-templates`, `/assignments`)**: 2 versioned exam templates, Exam Builder configurations (Published Mid-Sem, Active SQL Practical, Upcoming Placement Mock) with sections, pools, eligibility gates, and snapshot rules.
5. **Operations & Controller (`/operations`, `/controller`)**: Main Exam Complex, Hall 101 + Computer Lab A (20 workstations), scheduled & active sessions, seating chart, attendance logs, admit cards, and 1 delayed-start interruption log.
6. **Evaluation (`/evaluation`)**: 2 marking rubrics, blind multi-pass evaluation policy, evaluator assignments, graded scorecards, 1 moderation adjustment with audit reason, and peer reviews.
7. **Results & Objections (`/results`)**: CBCS 10-point grade scale, computed rank/percentile ledger for `CS301 Mid-Sem`, Semester 5 SGPA/CGPA summaries, provisional & final answer key releases, 1 answer key amendment, 1 resolved objection, 1 re-evaluation request, and downloadable marksheets.
8. **Security (`/security`)**: Proctoring delivery policy, SEB config, telemetry events, 2 incidents (one under appeal, one warning issued), and an internal similarity scan job & pair.
9. **Analytics (`/analytics-hub`, `/insights`)**: 4 Course Outcomes (`CO1..CO4`) mapped to questions, CIA scheme, KR-20 psychometrics over immutable snapshots, and 2 active remedial plans.
10. **Placements (`/placement-hub`, `/placements`)**: 2 drives (`Acme Cloud Systems — 12 LPA` & `Veritas Data Labs — 8.5 LPA`) with Aptitude/Coding/Technical interview rounds, cutoff shortlist decisions, scheduled interviews, placement history, and readiness scores.
11. **Content, Courses, Community, Notifications, Integrations & Compliance**: Published college course (`CS301 Interview Prep`), 2 coding practice problems, 3 study materials, batch course assignment, community doubt + moderation log, 3 college announcements, scoped API key record, webhook endpoint subscription, DPDP consents, and accessibility accommodation exception.
