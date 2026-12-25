# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

College and university staff working inside their institution's isolated **Forge Campus** workspace (primarily private tier-2, tier-3, and tier-4 engineering colleges, starting with CSE, IT, and related departments):
- **College Owners & Admins:** Institutional setup, branding, settings, roles, departments/batches, rosters, activity logs, and overall readiness/outcomes visibility.
- **Training & Placement Officers (TPOs):** Placement drives, company eligibility rules, student readiness monitoring, company-specific prep, and placement outcomes.
- **Faculty & Evaluators:** Course assignment, college-authored content (courses, problems, test series, study materials), test authoring, grading/marking subjective and coding work, and identifying students needing support.
- **Invigilators:** Live examination monitoring, incident review, time extensions, and integrity review.

Platform super-admins manage college lifecycle from Forge Admin (`apps/admin`), and students take tests and access college content/community inside Forge Web (`apps/web`). Neither logs into Forge Campus for those workflows.

## Product Purpose

**Forge Campus** helps colleges measure and improve their students' career readiness — replacing fragmented spreadsheets, WhatsApp coordination, separate lab tools, and generic video libraries with one institutional system to prepare, evaluate, and place students.

It exists to solve the institutional problems buyers care about: students graduating without industry-relevant skills, weak aptitude and coding round performance, heavy faculty workload running practical assessments, poor visibility into struggling students, lack of evidence of skill growth, and manual placement drive management.

## Positioning

Where competitors specialize in separate slices — CodeTantra (coding labs and exams), FACE Prep (placement training), iamneo / NeoPAT (coding training and assessments), HackerRank (technical assessments), Superset (placement management), and Coursera for Campus (courses and credentials) — **Forge Campus** combines **skill development (courses, coding practice, college-authored content), proctored assessments with integrity reporting, placement readiness analytics, placement drives, and a college-scoped community** into one accessible, affordable workspace under the college's own subdomain (`<slug>.<CAMPUS_BASE_DOMAIN>`).

All competitor institution counts referenced in strategy notes are company-reported external figures, not Forge benchmarks.

### Strategic direction & priority order
Integrate and improve existing modules first rather than rebuilding them. Top-12 priority sequence affecting Campus:
1. Placement Readiness Index (baseline across aptitude, logical reasoning, verbal, programming, DSA, SQL, OS, CN, communication, projects, interview preparedness)
2. Personalized Skill Gap Analysis
3. Company-specific placement preparation (TCS NQT, Infosys, Wipro, Accenture, Cognizant, Capgemini, HCLTech, Tech Mahindra, AMCAT, startup hiring)
4. Adaptive learning and individualized remediation plans
5. AI technical, HR, and behavioral mock interviews
6. Digital programming labs (C, C++, Java, Python, web dev, SQL)
7. Real-world software projects (Build Haven / virtual engineering simulations)
8. Automated practical evaluation (test cases, correctness, rubrics, feedback)
9. Institutional employability and outcome reports
10. Verified Skill Passport / portfolios
11. Off-campus opportunities via JobPilot (proposed integration)
12. Faculty AI assistant (human-reviewed paper, lab, and lesson drafting)

## Operating Context

- Each active college operates inside an isolated workspace (shared Supabase Postgres with strict RLS tenancy, not a database per college), optionally reachable at its own branded address (`<slug>.<CAMPUS_BASE_DOMAIN>`) displaying the college's logo and brand color on sign-in and shell.
- Portal talks to Forge API (`/api`, sign-in) and Campus API (`/campus/v1`, port 5100), enforcing `asUser` RLS tenancy and fine-grained permissions (`org.manage`, `org.billing`, `members.manage`, `members.view`, `batches.manage`, `content.create`, `assessments.create`, `assessments.grade`, `assessments.invigilate`, `reports.view`, `reports.export`, `records.view`, `placements.manage`, `community.moderate`).
- Typical academic/placement cycle: import student rosters via Excel/CSV → organize schools/departments/branches, batches, sections, and academic records (CGPA, backlogs, 10th/12th %) → assign Forge courses or author college content → create and schedule timed tests (MCQ, MSQ, NAT, coding, TF, FIB, descriptive) with pools/sections/paper versions → monitor live exams and review integrity/violation signals → mark subjective answers → review analytics, item analysis, and at-risk indicators → run eligible placement drives and export reports.
- Staff work primarily on desktop browsers during administration, marking, and live invigilation, with responsive tablet/mobile layouts supported for quick checks.

## Capabilities and Constraints

### Implemented in repository
- **Institutional structure & access:** Overview, departments/units, batches, sections, bulk roster import (CSV/Excel), academic records, role-based access control + custom roles, activity audit log, college settings/branding/subdomain display, and multi-college switching for staff who belong to more than one college.
- **Assessments & integrity:** Test authoring/editor (MCQ, MSQ, NAT, coding, true/false, fill-in-the-blank, descriptive), question pools, timed sections, extra time, Excel import, paper versions, sharing tests across colleges, live invigilation board, manual marking/feedback, item analysis, and per-test **Integrity** reports (device binding, shared devices/networks, lockdown exit events, second screen, dev tools, screenshot keys, large inserts).
- **Learning & Content:** Assigning Forge courses with progress tracking; college-authored **Content** (courses with chapters/steps, practice problems with test cases, aptitude test series, study materials) visible strictly to that college's students.
- **Placements, Insights & Community:** Placement drives with eligibility criteria (CGPA, backlogs, 10th/12th %, departments), Insights (analytics, at-risk student indicators, student reports, CSV exports), and Community moderation (`community.moderate`).

### Strategic roadmap (proposed, not yet built)
- **College Placement Readiness Index** (validated multi-competency score across aptitude, reasoning, verbal, programming, DSA, SQL, OS, CN, communication, projects, and interview preparedness) plus individualized remediation plans and skill-gap analysis.
- **Company-specific preparation tracks** (TCS NQT, Infosys, Wipro, Accenture, Cognizant, Capgemini, HCLTech, Tech Mahindra, AMCAT, startup hiring).
- **Academic & faculty enhancements:** syllabus/learning-outcome mapping, Faculty AI Assistant (human-reviewed paper/lab/lesson drafting), academic calendar, ERP/LMS/SchoolOS/Google Classroom integration, rubric scoring per criterion, capstone/team project management, institutional hackathons, department comparisons, accreditation-ready outcome reports (e.g., NAAC/NIRF), and SSO (Google Workspace / Microsoft).
- **Assessment & proctoring additions:** optional consented webcam proctoring snapshots, code-similarity/plagiarism checks, answer-timing analysis, and richer AI mock interviews.
- **Placement & recruiter extensions:** verified **Recruiter Portal** (consenting, qualified students), **Placement Outcome Tracker** (offers, internships, conversions, verified employment outcomes), and **Off-Campus Opportunity Center** (proposed JobPilot integration).
- **Commercial / notification additions:** institutional order forms, per-student annual billing and GST invoices, notification templates, and WhatsApp delivery.

### Constraints & Open Decisions
- **Human review for integrity & AI:** Academic integrity reports surface anomalies for **human review** and must never automatically accuse students. Any future Faculty AI Assistant outputs require faculty review.
- **Measured readiness, not job guarantees:** Readiness scores must reflect measured competencies and progress, never unsupported promises of placement.
- **Anti-cheating reality:** Browser-based proctoring cannot detect a phone on the desk or another person in the room; communicate capabilities honestly.
- **Privacy & legal (India DPDP Act 2023):** Device fingerprints, IPs, academic records, and any future webcam snapshots are personal data; privacy notices, retention periods, and college DPAs are required before scaling sales.
- **Pilot / production readiness gaps (per 2026-10-14 audit):** Campus API, portal, wildcard DNS/TLS (`*.<CAMPUS_BASE_DOMAIN>`), Resend email delivery, Judge0, exam-day load testing (300–500 concurrent starts), and a TPO onboarding guide are not yet deployed/completed.
- **Pricing undecided:** B2B range in strategy notes (₹30–100/student/month) is an experimental hypothesis to test with pilot colleges, not published or locked pricing.
- **Technical note:** React 19 + Vite 7 + Tailwind 4. `packages/ui` exists (`packages/ui/PRODUCT.md`) but is not yet consumed by this app.

## Brand Commitments

- Product name is **Forge Campus** (the B2B institutional arm of **Learning Haven / Forge**).
- Supports per-college white-label identity (college name, logo, brand color, and optional subdomain `<slug>.<CAMPUS_BASE_DOMAIN>`) within the Forge Campus workspace.
- Do not fabricate college partner logos, placement rates, accreditation claims, or ROI statistics.

## Evidence on Hand

- Live status per [docs/campus/AUDIT_2026-10-14.md](file:///home/unknown/Desktop/projects/learning-haven-ui/docs/campus/AUDIT_2026-10-14.md) (2026-10-14): **0 colleges live**; software is assessed as ready for a **paid pilot with 1–2 colleges**, blocked on question-bank content, production deployment/email, commercial invoicing, and DPDP legal docs rather than core feature gaps.
- Live content inventory (2026-10-14): 8 practice problems, 0 test series, 0 test-series questions, 6 courses (183 quiz questions), plus unreviewed drafts in `content/drafts/`.
- **Absences — do not fabricate:** No active college customers, verified placement-outcome lifts, or illustrative readiness figures (e.g., 61/100) represent real customer data. The hypothetical B2B revenue calculator in strategy notes is illustrative only.

## Product Principles

1. **Outcomes over content dumps:** Every institutional workflow ties back to preparing, evaluating, identifying gaps in, and placing students.
2. **Evidence with human judgment:** Integrity anomalies, at-risk flags, and AI-assisted drafts inform faculty and TPO decisions — they never replace human accountability.
3. **Strict college isolation:** Every tenant's students, records, assessments, college-authored content, and community stay strictly isolated via RLS and permission checks.
4. **Reduce faculty and TPO friction:** Replace manual Excel, WhatsApp, and fragmented tools with fast bulk operations, clear status views, and ready-to-use reports.
5. **Affordable and pilot-ready:** Design workflows for practical adoption at tier-2/3/4 Indian engineering colleges where staff wear multiple hats and bandwidth/tooling budgets are constrained.

## Accessibility & Inclusion

- A platform-wide accessibility audit (W7 axe audit in `docs/CONTEXT.md`) is planned and not yet completed; no formal WCAG certification claim is established yet.
- Portal enforces clear semantic labels/landmarks across desktop and mobile menu navigation; formal keyboard/screen-reader testing for dense marking, roster, and live-invigilation tables remains future work.
