import { Link, useParams } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Database,
  FileSpreadsheet,
  KeyRound,
  Layers,
  Lock,
  ShieldAlert,
  Users,
  Workflow,
} from 'lucide-react';
import { PageHeader, StatStrip } from '@/components/common';
import { NAV_GROUPS } from '@/components/Layout';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useOrg } from '@/context/CampusContext';

const ROLE_MATRIX: Array<{ role: string; key: string; focus: string; defaultAccess: string }> = [
  {
    role: 'Owner',
    key: 'owner',
    focus: 'Institution founding account & full governance',
    defaultAccess: 'All permissions including college profile, domains, settings, and role administration',
  },
  {
    role: 'Principal / Director',
    key: 'principal',
    focus: 'Executive oversight & academic approvals',
    defaultAccess: 'View members, batches, reports, analytics exports, academic records, and audit logs',
  },
  {
    role: 'College Admin',
    key: 'admin',
    focus: 'Operational administration & roster management',
    defaultAccess: 'Manage members, batches, tests, assignments, placements, evaluation, and compliance',
  },
  {
    role: 'Examination Controller',
    key: 'exam_controller',
    focus: 'Exam scheduling, live control, grade locks & publication',
    defaultAccess: 'Operations, controller desk, grade locks, result publishing, answer-key amendments, audit',
  },
  {
    role: 'Head of Department (HOD)',
    key: 'hod',
    focus: 'Department-scoped faculty coordination & monitoring',
    defaultAccess: 'Create content/tests, view department reports & records, manage department batches',
  },
  {
    role: 'Faculty',
    key: 'faculty',
    focus: 'Authoring questions, building exams, evaluating submissions',
    defaultAccess: 'Question Bank, Type Studio, Tests, Courses, Content, Evaluation, and insights',
  },
  {
    role: 'Evaluator',
    key: 'evaluator',
    focus: 'Rubric & blind script marking',
    defaultAccess: 'Evaluation queues, scorecards, feedback, and batch/department-scoped grading',
  },
  {
    role: 'Invigilator',
    key: 'invigilator',
    focus: 'Hall/online supervision & attendance check-in',
    defaultAccess: 'Live Board, Operations attendance, extra time, incident flagging, room monitoring',
  },
  {
    role: 'Placement Officer',
    key: 'placement_officer',
    focus: 'Campus drives, shortlisting & employer reports',
    defaultAccess: 'Placement Hub blueprints, company drives, student eligibility records, and exports',
  },
  {
    role: 'Auditor (Read-only)',
    key: 'auditor',
    focus: 'Accreditation & integrity verification',
    defaultAccess: 'Read-only access to reports, results, incidents, compliance logs, and immutable histories',
  },
  {
    role: 'Student',
    key: 'student',
    focus: 'Exam taking, results & placements on Forge Web (/college)',
    defaultAccess: 'No Campus staff console access; directed to My College on the student app',
  },
];

const QUESTION_TYPE_SUMMARY: Array<{
  type: string;
  label: string;
  surface: string;
  grading: string;
  publishable: string;
}> = [
  {
    type: 'mcq / tf',
    label: 'Single choice & True/False',
    surface: 'Tests & Question Bank',
    grading: 'Automatic, supports negative marks',
    publishable: 'Yes (Student web + API)',
  },
  {
    type: 'msq',
    label: 'Multiple select',
    surface: 'Tests & Question Bank',
    grading: 'Automatic all-or-nothing or opt-in partial/negative scoring',
    publishable: 'Yes (Student web + API)',
  },
  {
    type: 'nat',
    label: 'Numerical (NAT)',
    surface: 'Tests & Question Bank',
    grading: 'Automatic numeric comparison with configurable tolerance',
    publishable: 'Yes (Student web + API)',
  },
  {
    type: 'fib',
    label: 'Fill in the blank',
    surface: 'Tests & Question Bank',
    grading: 'Case-insensitive / case-sensitive match + manual override',
    publishable: 'Yes (Student web + API)',
  },
  {
    type: 'descriptive',
    label: 'Descriptive / Essay',
    surface: 'Tests & Question Bank',
    grading: 'Rubric & evaluator marking with optional blind tokens',
    publishable: 'Yes (Student web + API)',
  },
  {
    type: 'coding',
    label: 'Multi-language coding',
    surface: 'Tests, Question Bank & Practice',
    grading: 'Piston / containerized runner against visible & hidden tests',
    publishable: 'Yes (Student web + API)',
  },
  {
    type: 'extended',
    label: 'Extended & Type Studio (Assertion-Reason, Matching, SQL, Matrix, etc.)',
    surface: 'Type Studio & Question Bank Specs',
    grading: 'Sandbox SQL validation, schema/dry-run evaluation in studio',
    publishable: 'Controlled (held unpublished in student exam delivery until enabled)',
  },
];

const TOC = [
  { id: 'lifecycle', label: '1. Exam lifecycle' },
  { id: 'navigation-map', label: '2. Module directory' },
  { id: 'quick-vs-full', label: '3. Quick vs Full workflows' },
  { id: 'roles', label: '4. Roles & scoping' },
  { id: 'question-types', label: '5. Question types & snapshots' },
  { id: 'security', label: '6. Proctoring, SEB & similarity' },
  { id: 'integrations-compliance', label: '7. Integrations & DPDP compliance' },
  { id: 'demo-guide', label: '8. Testing with demo data' },
];

export default function Guide() {
  const { orgId } = useParams();
  const { can } = useOrg(orgId);

  return (
    <div className="min-w-0 space-y-8">
      <PageHeader
        title="Forge Campus Guide & Documentation"
        description="Operational reference for institutional admins, faculty, exam controllers, evaluators, invigilators, and placement officers."
        actions={
          <Button asChild variant="outline">
            <Link to={`/o/${orgId}/overview`}>Back to overview</Link>
          </Button>
        }
      />

      <StatStrip
        items={[
          { label: 'Built-in roles', value: '11', hint: 'Plus custom inherited roles & scopes' },
          { label: 'Core publishable types', value: '7', hint: 'MCQ, MSQ, T/F, NAT, FIB, Essay, Coding' },
          { label: 'Attempt snapshots', value: 'Immutable', hint: 'Live edits never corrupt submitted scripts' },
          { label: 'Compliance standard', value: 'DPDP 2023', hint: 'Consent, export, erasure & audit ledgers' },
        ]}
      />

      {/* Quick anchor navigation */}
      <nav aria-label="Guide sections" className="rounded-lg border bg-card p-4">
        <p className="mb-2.5 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          <BookOpen className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
          Jump to section
        </p>
        <div className="flex flex-wrap gap-2">
          {TOC.map((entry) => (
            <a
              key={entry.id}
              href={`#${entry.id}`}
              className="inline-flex min-h-9 items-center rounded-md border bg-background px-3 text-xs font-medium text-foreground hover:border-primary/40 hover:bg-accent"
            >
              {entry.label}
            </a>
          ))}
        </div>
      </nav>

      {/* 1. Lifecycle */}
      <section id="lifecycle" className="scroll-mt-20 space-y-4 rounded-lg border bg-card p-6">
        <div className="flex items-center gap-2.5">
          <Workflow className="h-5 w-5 text-primary" aria-hidden="true" />
          <h2 className="text-lg font-semibold">1. End-to-End Examination Lifecycle</h2>
        </div>
        <p className="max-w-[75ch] text-sm leading-relaxed text-muted-foreground">
          Forge Campus separates authoring, scheduling, delivery, evaluation, and publication into immutable stages so
          editing a question bank item or adjusting a key never alters historical student answers.
        </p>

        <ol className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
          {[
            {
              step: 'Step 1 · Structure',
              title: 'Configure college & rosters',
              body: 'Create campuses, departments, academic years, semesters, programs, subjects, batches, and upload CSV/XLSX rosters.',
              to: `../academic`,
              show: can('members.view') || can('org.manage'),
            },
            {
              step: 'Step 2 · Author',
              title: 'Build question bank & tests',
              body: 'Draft questions with Bloom tags, review/approve revisions, group comprehension passages, or author structured specs.',
              to: `../question-bank`,
              show: can('content.create') || can('assessments.create'),
            },
            {
              step: 'Step 3 · Schedule',
              title: 'Configure exam & operations',
              body: 'Set audiences, section pools, grace windows, centres, seating allocations, invigilators, and issue admit cards.',
              to: `../exam-builder`,
              show: can('assessments.create'),
            },
            {
              step: 'Step 4 · Deliver',
              title: 'Students sit exams on Forge Web',
              body: 'Eligible learners open /college, acknowledge proctoring consent, autosave answers, and receive attempt receipts.',
              to: `../controller`,
              show: can('assessments.invigilate') || can('assessments.create'),
            },
            {
              step: 'Step 5 · Monitor',
              title: 'Live board & security triage',
              body: 'Track online check-ins, extend individual time, review browser telemetry or internal similarity, and log interventions.',
              to: `../security`,
              show: can('assessments.invigilate') || can('reports.view'),
            },
            {
              step: 'Step 6 · Evaluate',
              title: 'Blind marking & moderation',
              body: 'Grade subjective or rubric tasks anonymously, reconcile multi-evaluator variances, and apply grade locks.',
              to: `../evaluation`,
              show: can('assessments.grade') || can('reports.view'),
            },
            {
              step: 'Step 7 · Publish',
              title: 'Results, keys & objections',
              body: 'Compute cohort ranks and SGPA/CGPA, release provisional/final keys, record key amendments, and export marksheets.',
              to: `../results`,
              show: can('reports.view') || can('assessments.grade'),
            },
            {
              step: 'Step 8 · Outcomes',
              title: 'Analytics & placements',
              body: 'Review CO/PO attainment, KR-20 psychometrics, weak-student remedial plans, and run multi-round placement drives.',
              to: `../analytics-hub`,
              show: can('reports.view') || can('placements.manage'),
            },
          ].map((card) => (
            <li key={card.step} className="flex flex-col justify-between rounded-md border bg-background p-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-primary">{card.step}</p>
                <h3 className="mt-1 font-medium text-foreground">{card.title}</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">{card.body}</p>
              </div>
              {card.show && (
                <Link
                  to={card.to}
                  className="mt-3 inline-flex min-h-8 items-center gap-1 text-xs font-medium text-primary hover:underline"
                >
                  Open screen <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              )}
            </li>
          ))}
        </ol>
      </section>

      {/* 2. Module directory matching navigation */}
      <section id="navigation-map" className="scroll-mt-20 space-y-4 rounded-lg border bg-card p-6">
        <div className="flex items-center gap-2.5">
          <Layers className="h-5 w-5 text-primary" aria-hidden="true" />
          <h2 className="text-lg font-semibold">2. Complete Workspace Navigation Directory</h2>
        </div>
        <p className="max-w-[75ch] text-sm leading-relaxed text-muted-foreground">
          Sidebar links automatically adapt to your institutional role, scoped permissions, and enabled platform modules.
        </p>
        <div className="grid gap-4 md:grid-cols-2">
          {NAV_GROUPS.map((group) => (
            <div key={group.id} className="rounded-md border bg-background p-4">
              <h3 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                {group.label}
              </h3>
              <ul className="divide-y">
                {group.items.map((item) => (
                  <li key={item.to} className="py-2 first:pt-0 last:pb-0">
                    <div className="flex items-center justify-between gap-2">
                      <Link
                        to={`/o/${orgId}/${item.to}`}
                        className="inline-flex min-h-7 items-center gap-1.5 text-sm font-medium text-foreground hover:text-primary hover:underline"
                      >
                        <item.icon className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                        {item.label}
                      </Link>
                      {item.moduleId && (
                        <Badge variant="outline" className="text-xs font-normal">
                          {item.moduleId}
                        </Badge>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-muted-foreground">{item.description}</p>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      {/* 3. Quick vs Full Workflows */}
      <section id="quick-vs-full" className="scroll-mt-20 space-y-4 rounded-lg border bg-card p-6">
        <div className="flex items-center gap-2.5">
          <CheckCircle2 className="h-5 w-5 text-primary" aria-hidden="true" />
          <h2 className="text-lg font-semibold">3. Understanding Quick Views vs Enterprise Hubs</h2>
        </div>
        <div className="overflow-x-auto rounded-md border">
          <table className="w-full text-sm">
            <thead className="border-b bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-2.5 font-medium">Pair in sidebar</th>
                <th className="px-4 py-2.5 font-medium">Fast / Day-to-Day Screen</th>
                <th className="px-4 py-2.5 font-medium">Full Institutional Console</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              <tr>
                <td className="px-4 py-3 font-medium">Tests &amp; Assignments vs Exam Builder</td>
                <td className="px-4 py-3 text-muted-foreground">
                  <strong>Tests + Assignments:</strong> Quickly write a quiz and assign it to one batch in two steps.
                </td>
                <td className="px-4 py-3 text-muted-foreground">
                  <strong>Exam Builder + Templates:</strong> Presets (mid-sem, homework, lab), multi-department audiences, CGPA/attendance gates, pools, and approval sign-off.
                </td>
              </tr>
              <tr>
                <td className="px-4 py-3 font-medium">Insights vs Analytics Hub</td>
                <td className="px-4 py-3 text-muted-foreground">
                  <strong>Insights:</strong> Monthly cohort trends, batch averages, and individual student risk reports.
                </td>
                <td className="px-4 py-3 text-muted-foreground">
                  <strong>Analytics Hub:</strong> CO/PO outcome attainment, CIA weighting, KR-20 reliability, remedial scheduling, and accreditation exports.
                </td>
              </tr>
              <tr>
                <td className="px-4 py-3 font-medium">Placements vs Placement Hub</td>
                <td className="px-4 py-3 text-muted-foreground">
                  <strong>Placements:</strong> Create a company drive, filter eligible students, and manage final applications.
                </td>
                <td className="px-4 py-3 text-muted-foreground">
                  <strong>Placement Hub:</strong> Original assessment blueprints, multi-round cutoff shortlists, interviews, and readiness profiles.
                </td>
              </tr>
              <tr>
                <td className="px-4 py-3 font-medium">Controller vs Operations</td>
                <td className="px-4 py-3 text-muted-foreground">
                  <strong>Controller:</strong> Live executive view of currently active exam sessions with immediate pause, delay, and scheduler-tick controls.
                </td>
                <td className="px-4 py-3 text-muted-foreground">
                  <strong>Operations:</strong> Full timetable calendar, room/lab allocation, workstation status, seating plans, attendance, admit cards, and accommodations.
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* 4. Roles & Scoping */}
      <section id="roles" className="scroll-mt-20 space-y-4 rounded-lg border bg-card p-6">
        <div className="flex items-center gap-2.5">
          <Users className="h-5 w-5 text-primary" aria-hidden="true" />
          <h2 className="text-lg font-semibold">4. Roles, Custom Inheritance &amp; Access Scopes</h2>
        </div>
        <p className="max-w-[75ch] text-sm leading-relaxed text-muted-foreground">
          All staff requests run under database row-level security scoped to your college ID. In{' '}
          <Link to={`../roles`} className="inline-flex min-h-7 items-center font-medium text-primary hover:underline">Roles &amp; Access</Link>,
          administrators can derive custom roles and restrict HODs or evaluators to specific departments or batches.
        </p>
        <div className="overflow-x-auto rounded-md border">
          <table className="w-full text-sm">
            <thead className="border-b bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-2.5 font-medium">Role</th>
                <th className="px-4 py-2.5 font-medium">Primary responsibility</th>
                <th className="px-4 py-2.5 font-medium">Scope &amp; capabilities</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {ROLE_MATRIX.map((r) => (
                <tr key={r.key}>
                  <td className="whitespace-nowrap px-4 py-2.5 font-medium">
                    {r.role} <span className="ml-1 font-mono text-xs text-muted-foreground">({r.key})</span>
                  </td>
                  <td className="px-4 py-2.5 text-foreground/90">{r.focus}</td>
                  <td className="px-4 py-2.5 text-muted-foreground">{r.defaultAccess}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 5. Question Types & Snapshots */}
      <section id="question-types" className="scroll-mt-20 space-y-4 rounded-lg border bg-card p-6">
        <div className="flex items-center gap-2.5">
          <Database className="h-5 w-5 text-primary" aria-hidden="true" />
          <h2 className="text-lg font-semibold">5. Question Types, Versions &amp; Attempt Snapshots</h2>
        </div>
        <p className="max-w-[75ch] text-sm leading-relaxed text-muted-foreground">
          When a student starts an exam, Campus snapshots the test configuration and question payloads into immutable
          attempt records. Removing or editing a live question is blocked while attempts exist, and post-exam key updates
          record explicit amendments in Results instead of silently mutating historical papers.
        </p>
        <div className="overflow-x-auto rounded-md border">
          <table className="w-full text-sm">
            <thead className="border-b bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-2.5 font-medium">Question Type</th>
                <th className="px-4 py-2.5 font-medium">Authoring Surface</th>
                <th className="px-4 py-2.5 font-medium">Scoring &amp; Verification</th>
                <th className="px-4 py-2.5 font-medium">Live Exam Delivery</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {QUESTION_TYPE_SUMMARY.map((q) => (
                <tr key={q.type}>
                  <td className="px-4 py-2.5 font-medium">{q.label}</td>
                  <td className="px-4 py-2.5 text-muted-foreground">{q.surface}</td>
                  <td className="px-4 py-2.5 text-muted-foreground">{q.grading}</td>
                  <td className="px-4 py-2.5 text-muted-foreground">{q.publishable}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 6. Proctoring, SEB & Similarity */}
      <section id="security" className="scroll-mt-20 space-y-4 rounded-lg border bg-card p-6">
        <div className="flex items-center gap-2.5">
          <ShieldAlert className="h-5 w-5 text-primary" aria-hidden="true" />
          <h2 className="text-lg font-semibold">6. Security, Safe Exam Browser &amp; Human-Reviewed Integrity</h2>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-md border bg-background p-4">
            <h3 className="font-medium text-foreground">Signal-to-Appeal Workflow</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
              Browser telemetry (tab switches, fullscreen exits, clipboard blocks, devtools detection), session/device
              binding checks, and internal AST/text similarity scans raise incidents for <strong>human review</strong>.
              Automated signals never issue a permanent disciplinary verdict alone; students can appeal decisions in{' '}
              <Link to={`../security`} className="inline-flex min-h-7 items-center font-medium text-primary hover:underline">Security &amp; Integrity</Link>.
            </p>
          </div>
          <div className="rounded-md border bg-background p-4">
            <h3 className="font-medium text-foreground">Safe Exam Browser (SEB) &amp; Storage</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
              Each assignment supports optional SEB browser-exam-key verification and allowed URL rules under{' '}
              <Link to={`../security`} className="inline-flex min-h-7 items-center font-medium text-primary hover:underline">Security Policies</Link>.
              Evidence uploads and attachments use private, signed object storage paths.
            </p>
          </div>
        </div>
      </section>

      {/* 7. Integrations & Compliance */}
      <section id="integrations-compliance" className="scroll-mt-20 space-y-4 rounded-lg border bg-card p-6">
        <div className="flex items-center gap-2.5">
          <Lock className="h-5 w-5 text-primary" aria-hidden="true" />
          <h2 className="text-lg font-semibold">7. Integrations, Imports &amp; DPDP Governance</h2>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          <div className="rounded-md border bg-background p-4">
            <p className="flex items-center gap-1.5 text-sm font-medium">
              <KeyRound className="h-4 w-4 text-primary" aria-hidden="true" /> API Keys &amp; Webhooks
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
              Generate scoped institutional keys, subscribe HMAC-SHA256 webhook endpoints to result/placement events,
              and browse the OpenAPI 3.1 schema in{' '}
              <Link to={`../integrations`} className="inline-flex min-h-7 items-center font-medium text-primary hover:underline">Integrations</Link>.
            </p>
          </div>
          <div className="rounded-md border bg-background p-4">
            <p className="flex items-center gap-1.5 text-sm font-medium">
              <FileSpreadsheet className="h-4 w-4 text-primary" aria-hidden="true" /> Roster &amp; .xlsx Pipelines
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
              Preview CSV/Excel uploads line-by-line before committing roster rows in{' '}
              <Link to={`../people`} className="inline-flex min-h-7 items-center font-medium text-primary hover:underline">People</Link>, and use
              server-side spreadsheet templates in Question Bank &amp; Integrations.
            </p>
          </div>
          <div className="rounded-md border bg-background p-4">
            <p className="flex items-center gap-1.5 text-sm font-medium">
              <Lock className="h-4 w-4 text-primary" aria-hidden="true" /> DPDP Governance
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
              Track student proctoring consents, log every snapshot/evidence view, process data export/erasure requests,
              and register accessibility accommodations in{' '}
              <Link to={`../compliance`} className="inline-flex min-h-7 items-center font-medium text-primary hover:underline">Compliance</Link>.
            </p>
          </div>
        </div>
      </section>

      {/* 8. Demo Seeding & Verification */}
      <section id="demo-guide" className="scroll-mt-20 space-y-3 rounded-lg border bg-card p-6">
        <h2 className="text-lg font-semibold">8. Testing With Full Demo Data</h2>
        <p className="max-w-[75ch] text-sm leading-relaxed text-muted-foreground">
          Run the idempotent full-stack demo seeder to populate academic structure, custom roles, versioned questions,
          live &amp; completed exams, rubrics, computed results, SGPA/CGPA, CO/PO attainment, proctoring incidents,
          placement rounds, announcements, webhooks, and community discussions:
        </p>
        <pre className="overflow-x-auto rounded-md border bg-muted/50 px-4 py-3 font-mono text-xs text-foreground">
          node scripts/demo/seed-campus-full.mjs --org-slug demo
        </pre>
        <p className="text-xs leading-relaxed text-muted-foreground">
          See <code className="rounded bg-muted px-1 py-0.5 font-mono">docs/campus/DEMO_DATA.md</code> for the full list
          of generated personas (Principal, Controller, HOD, Faculty, Evaluator, Invigilator, TPO, Auditor, and 8 Students)
          and test scenarios across both Campus and Student Forge Web (<code className="font-mono">/college</code>).
        </p>
      </section>
    </div>
  );
}
