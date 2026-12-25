# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Individual learners (Forge Academy — B2C):** Indian college students, graduates, and aspiring developers moving from foundational programming to placement readiness. They need structured paths, hands-on practice, real-world projects, assessment, and career evidence rather than isolated video tutorials.
- **Partner college students (Forge Campus — B2B):** Enrolled students whose institution runs Forge Campus. They enter through the same learner app to access college-assigned courses, proctored college tests (`/college`), college-scoped learning materials, placement drives, and their college's community (`/community`).

## Product Purpose

**Learning Haven / Forge** is a skill development, assessment, and employability platform that takes students from learning their first programming language to becoming placement-ready.

Success for learners means acquiring demonstrable, verified engineering skills — supported by assessments, real projects, interview preparation, and a verifiable portfolio — rather than merely watching educational videos. Success for institutional students also means completing coursework, proctored assessments, and placement preparation seamlessly inside their college's isolated program.

## Positioning

YouTube provides information and generic course platforms sell video access; Forge turns theoretical knowledge into demonstrable, verified engineering skills through one unified system linking structured learning, coding practice, real software-building challenges (Build Haven), assessments, AI mentorship, and career readiness/evidence.

The product direction prioritizes **outcome-driven employability** over content volume:
- **B2B wedge (primary commercial priority):** unified college workspace combining skill development, coding labs, proctored assessments, readiness measurement, and placement drives for private tier-2, tier-3, and tier-4 engineering colleges.
- **B2C:** structured, personalized, measurable journey from beginner to employable developer (including proposed 30-day software-engineering simulations built on Build Haven and apprenticeships, e.g., assigned existing repo → bug fixes → auth API → migrations/tests → security review → deployment → acceptance tests → architectural explanation).

Competitors mapped in strategy docs include FACE Prep, iamneo / NeoPAT, CodeTantra, HackerRank, Superset, Coursera for Campus, LeetCode, CodeCrafters, and freeCodeCamp. Any competitor figures remain third-party company-reported claims, not Forge benchmarks.

### Strategic integration priority (top 12, confirmed direction)
Integrate and improve existing modules rather than rebuilding them unnecessarily. Priority order recorded for future product work:
1. Placement Readiness Index (B2B + B2C)
2. Personalized Skill Gap Analysis (B2B + B2C)
3. Company-specific placement preparation (B2B + B2C)
4. Adaptive learning and remediation (B2B + B2C)
5. AI technical and HR interviews (B2B + B2C)
6. Digital programming labs (B2B)
7. Real-world software projects / Build Haven (B2B + B2C)
8. Automated practical evaluation (B2B + B2C)
9. Institutional employability reports (B2B)
10. Verified Skill Passport (B2B + B2C)
11. Off-campus opportunities via JobPilot (B2B + B2C, proposed integration)
12. Faculty AI assistant (B2B)

## Operating Context

- Learners access Forge on desktop and mobile browsers (with a compact shell on phone/tablet and a full desktop workspace).
- High-focus surfaces run full-screen without app navigation chrome: coding problem workspace (`/problems/:slug`), Build Haven workspace (`/projects/:slug/workspace`), CBT test-series exam (`/test-series/tests/:testId`), proctored college exam (`/college/tests/:assignmentId`), and printable GST invoices (`/billing/invoices/:paymentId`).
- College exams operate under browser lockdown with device binding, tab/window/full-screen exit tracking, copy/paste/right-click blocking, and anomaly signals (second screen, dev tools, screenshot keys, large inserts).
- Commerce runs via in-app checkout (Razorpay) for plans, individual courses, and bundles, with GST invoices.
- Shared backend and domain packages: `apps/api` (`/api`), `apps/campus-api` (`/campus/v1`), shared Supabase Postgres with RLS tenancy isolation, `packages/assessment-core` (scoring/analytics/rosters), and `packages/judge` (code execution and test harnesses).

## Capabilities and Constraints

### Implemented in repository
- **Learning & Practice:** Structured courses and chapters (chapter 1 free preview on paid courses), smart notebook, quizzes graded server-side (best score kept), course mock tests, DSA practice problems with an in-app multi-language coding workspace (JS, Python, Java, C++ via server judge + client fallbacks, diffs, custom input, run history, formatters), highlights, discussions, and placement readiness score computed on the server.
- **Projects & Experience:** Build Haven / build challenges with multi-stage workspaces, apprenticeship programs, and certificates with QR verification (`/certificates/verify/:code`).
- **Assessments & College:** Standalone CBT test series; Forge Campus student views (`/college`), proctored exams, results, placement drives, and per-college community (doubts, opt-in people directory, project teams).
- **Career & Account:** AI Coach / Mentor (with browser voice input where supported), resume builder, jobs, referrals, achievements/XP/leaderboards, public developer portfolios (`/u/:handle`), active sessions/devices, email verification, billing/subscriptions/GST invoices.

### Strategic roadmap (proposed, not yet built)
- Unified **Placement Readiness Index / Career Readiness Score** extending current readiness and risk indicators across aptitude, coding, SQL, CS fundamentals, communication, projects, and interview performance.
- **Company-specific preparation tracks** (e.g., TCS NQT, Infosys, Wipro, Accenture, Cognizant, Capgemini, HCLTech, Tech Mahindra, AMCAT, startup hiring).
- **AI mock interviews** (technical, HR, behavioral, coding simulator), adaptive learning and remediation plans, spaced-repetition revision, AI code reviewer, AI resume evaluation, and multilingual explanations (English, Hindi, Hinglish).
- **Software engineering simulations** (30-day realistic role simulations built on Build Haven and apprenticeships), bug-fixing/codebase-understanding challenges, system design/DevOps/security labs, open-source contribution roadmaps, expert project reviews, 1:1 mentorship, collaborative learning groups, weekly skill challenges, and a portable **Verified Skill Passport**.
- Potential ecosystem integrations with sister projects (`Testwise` reviewed question banks/test series, `JobPilot` off-campus opportunities and application tracker without depending on unfinished auto-apply, and `SchoolOS` / ERPs) remain undecided/proposed.

### Constraints & Open Decisions
- **Measurement honesty:** Placement/career readiness scores must reflect **measured competencies**, not unsupported predictions that a learner will secure a job.
- **Privacy & legal (India DPDP Act 2023):** Device fingerprints and IP addresses (plus any future consented webcam proctoring) are personal data; a privacy notice, retention policy (e.g., 180-day retention proposed in audit), and college data processing agreements are required before scaling institutional sales.
- **Commercial content rights:** Third-party tutorials and transcripts present in the repo require licensing/rights review before monetization.
- **Pricing undecided:** Landing page pulls live plan prices from `/plans`; experimental strategy ranges (₹199–399/mo B2C, ₹30–100/student/mo B2B) are hypotheses for customer testing, not locked prices.
- **Public copy discrepancy:** `apps/web/src/pages/LandingPage.tsx` still states "First 3 chapters per course" while `docs/campus/AUDIT_2026-10-14.md` states chapter 1 is the free preview; resolve before publishing commercial claims.
- **Technical baseline:** Web runs React 18 + Vite 5 + Tailwind 3 with ~1,200 pre-existing TypeScript errors (React 19 types mismatch noted in audit). `packages/ui` exists (`packages/ui/PRODUCT.md`) but is not yet consumed by this app. Production deployment of Resend email, Judge0, WAF/CDN, and exam-day load testing remain open.

## Brand Commitments

- Product umbrella is **Learning Haven / Forge**; the learner-facing app brand is **Forge** (with **Forge Academy** used in strategy framing for the B2C track) and college experiences appear as **Forge Campus** / **My College**.
- Current tagline in app metadata/shell: *"From zero to hired"*.
- Do not fabricate metrics, learner counts, ratings, salaries, placement guarantees, or testimonials.

## Evidence on Hand

- Live database snapshot documented in [docs/campus/AUDIT_2026-10-14.md](file:///home/unknown/Desktop/projects/learning-haven-ui/docs/campus/AUDIT_2026-10-14.md) (2026-10-14): **12 users, 0 colleges, 0 captured payments**; live catalog holds **8 practice problems, 0 test series, 0 test-series questions, and 6 courses (183 quiz questions)**.
- First-tranche content drafts exist in `content/drafts/` (82 problems, 414 aptitude MCQs + 8 mocks, 2 courses), awaiting team review and not applied to live (per [docs/CONTEXT.md](file:///home/unknown/Desktop/projects/learning-haven-ui/docs/CONTEXT.md)).
- **Absences — do not fabricate:**
  - The testimonials currently in `apps/web/src/pages/LandingPage.tsx` ("Rahul K.", "Priya S.", "Aarav M." with ₹18/14/12 LPA outcomes) are **unverified** against the live usage audit and must not be treated as confirmed customer proof.
  - No verified placement outcome rates, partner college counts, or paying subscriber counts exist yet.
  - Illustrative readiness scores (e.g., 61/100) and revenue calculators in strategy memos are concept demonstrations only.

## Product Principles

1. **Outcome over video hours:** Every flow connects learning to practice, evaluation, and demonstrable career evidence.
2. **Measured readiness, never false guarantees:** Scores, reports, and badges represent observed competencies and verified work — not job predictions or fabricated proof.
3. **One unified journey:** Courses, practice, Build Haven projects, test series, mentorship, career tools, and college programs share one identity and progress record instead of feeling like separate tools.
4. **Honest proctoring & privacy:** Academic integrity flags anomalies for human review while respecting student privacy, consent, and clear disclosure under DPDP obligations.
5. **Accessible to tier-2/3/4 India:** Workflows must work cleanly on phone/tablet and modest devices, not only desktop developer setups.

## Accessibility & Inclusion

- A full accessibility audit (axe audit, wave W7 in `docs/CONTEXT.md`) is planned and not yet completed; no formal WCAG compliance claim is established yet.
- Multilingual learning explanations (English, Hindi, Hinglish) are a proposed B2C roadmap item, not yet implemented.
