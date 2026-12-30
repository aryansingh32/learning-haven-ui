import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ArrowRight,
  BarChart3,
  Briefcase,
  Building2,
  CheckCircle2,
  ChevronRight,
  ClipboardCheck,
  Code2,
  Database,
  Globe,
  Layers,
  Loader2,
  Lock,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { fetchPublicCollege, forgeAdminUrl } from '@/api/client';
import { useCampus } from '@/context/CampusContext';
import { CAMPUS_BASE_DOMAIN, collegePortalUrl } from '@/lib/collegeHost';
import './CampusLanding.css';

const INSTITUTION_GOALS = [
  'run a proctored mid-sem',
  'grade 400 SQL & coding scripts',
  'isolate every college by subdomain',
  'run placement drives with clear rules',
] as const;

const GOAL_COLORS = ['#F2C14E', '#E8954A', '#6B3FA0', '#2A63BC'] as const;

const ECOSYSTEM_MODULES = [
  { icon: Building2, label: 'Subdomain Tenancy' },
  { icon: Layers, label: 'Question Bank' },
  { icon: ClipboardCheck, label: 'Exam Builder' },
  { icon: Code2, label: 'Coding & SQL Labs' },
  { icon: ShieldCheck, label: 'SEB & Invigilation' },
  { icon: BarChart3, label: 'CO-PO Analytics' },
  { icon: Briefcase, label: 'Placement Drives' },
  { icon: Users, label: 'Roles & Audit' },
] as const;

const STRUCTURE_UNITS = ['School of Computing', 'B.Tech CSE · Sem 5', 'Section CSE-A (Bulk CSV)', 'Controller & HOD Roles'] as const;
const MARKING_NUMS = [1, 2, 3, 4, 5] as const;

const WORKFLOW_STEPS = [
  { stage: 'Onboarding', color: '#F2C14E', title: 'Provision', body: 'Forge Admin creates each college portal and initial owner credentials.' },
  { stage: 'Campus Setup', color: '#E8954A', title: 'Structure', body: 'Owners configure departments, semesters, roles, and bulk CSV rosters.' },
  { stage: 'Authoring', color: '#6B3FA0', title: 'Author', body: 'Faculty curate versioned question banks across objective, SQL, and coding sets.' },
  { stage: 'Exam Day', color: '#2A63BC', title: 'Conduct', body: 'Controllers schedule exams with .seb lockdown, live board, and autosave.' },
  { stage: 'Outcomes', color: '#A9D3EF', title: 'Evaluate & Place', body: 'Automated sandbox scoring, blind rubrics, marksheets, and drive shortlists.' },
] as const;

type ShowcaseTab = 'tenancy' | 'labs' | 'invigilation';

const SHOWCASE_PANELS: Record<ShowcaseTab, {
  label: string;
  heading: string;
  description: string;
  lines: { tag: string; text: string; tone?: 'ok' | 'info' }[];
}> = {
  tenancy: {
    label: 'Subdomain Isolation',
    heading: 'Every institution stays fenced to its own address.',
    description:
      'Staff sign in on their college subdomain. Browser storage stays separate per origin, and Postgres Row-Level Security scopes every query through asUser(userId).',
    lines: [
      { tag: 'HOST', text: '<slug>.' + CAMPUS_BASE_DOMAIN + ' -> resolves active org branding & slug lock', tone: 'info' },
      { tag: 'RLS', text: 'set local role authenticated + request.jwt.claims per transaction', tone: 'ok' },
      { tag: 'APEX', text: CAMPUS_BASE_DOMAIN + ' hosts only the public Forge Campus portal & finder', tone: 'info' },
      { tag: 'AUDIT', text: 'Admin credential resets & role changes recorded in campus.audit_log', tone: 'ok' },
    ],
  },
  labs: {
    label: 'SQL & Coding Sandbox',
    heading: 'Server-side scoring for code, SQL, and schema tasks.',
    description:
      'Hidden test cases stay off the client. Code runs in isolated execution queues, and SQL queries run in an in-memory sandbox blocking DDL mutations or multi-statement injection.',
    lines: [
      { tag: 'SQL', text: 'sqlite3 in-memory + set_authorizer + bytecode op cap', tone: 'ok' },
      { tag: 'KEYS', text: 'Answer keys and hidden cases stripped before student payload', tone: 'ok' },
      { tag: 'SNAP', text: 'Question edits never alter active or graded attempt snapshots', tone: 'info' },
      { tag: 'FILES', text: 'Magic-byte sniffing + private signed URLs for written scripts', tone: 'ok' },
    ],
  },
  invigilation: {
    label: 'SEB & Human Review',
    heading: 'Browser signals and .seb verification—with human judgment.',
    description:
      'Generate signed .seb configuration files with ConfigKey SHA-256 verification and log live telemetry for human invigilators—never automatic cheating verdicts.',
    lines: [
      { tag: 'SEB', text: 'Standards-compliant .seb XML plist + X-SafeExamBrowser-ConfigKeyHash', tone: 'ok' },
      { tag: 'SESS', text: 'Single active session guard + idempotent attempt submission', tone: 'ok' },
      { tag: 'FLOW', text: 'Telemetry -> incident risk score -> human review -> decision -> appeal', tone: 'info' },
      { tag: 'FAIR', text: 'Evidence for human review only; accessibility accommodations supported', tone: 'info' },
    ],
  },
};

const cleanSlug = (value: string) =>
  value.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 63);

export default function CampusLanding() {
  const { allStaffOrgs } = useCampus();
  const pageRef = useRef<HTMLDivElement | null>(null);
  const glowRef = useRef<HTMLDivElement | null>(null);
  const slugInputRef = useRef<HTMLInputElement | null>(null);

  const [goalIdx, setGoalIdx] = useState(0);
  const [slugInput, setSlugInput] = useState('');
  const [lookupBusy, setLookupBusy] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);

  const [activeUnit, setActiveUnit] = useState(1);
  const [sqlChecked, setSqlChecked] = useState(false);
  const [sebLocked, setSebLocked] = useState(true);
  const [activeMarkQ, setActiveMarkQ] = useState(3);
  const [showcaseTab, setShowcaseTab] = useState<ShowcaseTab>('tenancy');
  const [scrollPct, setScrollPct] = useState(0);

  useEffect(() => {
    document.title = 'Forge Campus · Institutional Portal';
  }, []);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (mq.matches) return;
    const id = window.setInterval(() => {
      setGoalIdx((i) => (i + 1) % INSTITUTION_GOALS.length);
    }, 3200);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const onScroll = () => {
      const doc = document.documentElement;
      const max = Math.max(1, doc.scrollHeight - window.innerHeight);
      setScrollPct(Math.min(1, Math.max(0, window.scrollY / max)));
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    const page = pageRef.current;
    const glow = glowRef.current;
    if (!page || !glow || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const onMove = (e: PointerEvent) => {
      glow.style.opacity = '1';
      glow.style.transform = `translate3d(${e.clientX}px, ${e.clientY}px, 0)`;
    };
    const onLeave = () => {
      glow.style.opacity = '0';
    };
    page.addEventListener('pointermove', onMove, { passive: true });
    page.addEventListener('pointerleave', onLeave);
    return () => {
      page.removeEventListener('pointermove', onMove);
      page.removeEventListener('pointerleave', onLeave);
    };
  }, []);

  async function handleOpenPortal(e: FormEvent) {
    e.preventDefault();
    const slug = cleanSlug(slugInput.trim());
    if (!slug || slug.length < 2) {
      setLookupError('Enter your college subdomain code (at least 2 lowercase letters or digits).');
      return;
    }
    setLookupBusy(true);
    setLookupError(null);
    try {
      const college = await fetchPublicCollege(slug);
      if (!college) {
        setLookupError(`No active college portal found for "${slug}". Confirm your college address with your administrator.`);
        return;
      }
      window.location.assign(collegePortalUrl(college.slug));
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : 'Could not verify that college address right now.');
    } finally {
      setLookupBusy(false);
    }
  }

  const focusPortalLookup = () => {
    slugInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    slugInputRef.current?.focus();
  };

  const portSuffix = window.location.port ? `:${window.location.port}` : '';
  const activePanel = SHOWCASE_PANELS[showcaseTab];

  return (
    <div ref={pageRef} className="fc-landing-root">
      <div
        aria-hidden="true"
        className="fc-scroll-rail"
        style={{ transform: `scaleX(${scrollPct})` }}
      />
      <div ref={glowRef} aria-hidden="true" className="fc-glow" />

      {/* Band 1: Frosted Hero + Subdomain Portal Launcher */}
      <div className="fc-hero-wash">
        <header className="fc-nav">
          <a href="#top" className="fc-brand">
            <span className="fc-monogram" aria-hidden="true">F</span>
            <span>Forge Campus</span>
          </a>

          <nav aria-label="Primary" className="fc-nav-links">
            <a href="#modules">Capabilities</a>
            <a href="#security-architecture">Architecture</a>
            <a href="#workflow">Workflow</a>
          </nav>

          <div className="fc-nav-actions">
            <a href={`${forgeAdminUrl}/colleges`} className="fc-nav-signin">
              Forge Admin
            </a>
            <button type="button" className="fc-nav-cta" onClick={focusPortalLookup}>
              <span>Open portal</span>
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </header>

        <main id="top">
          <div className="fc-hero-grid">
            <div>
              <h1 className="fc-hero-title">
                Your college’s workspace.
                <br />
                Built for outcomes.
              </h1>

              <p className="fc-goal-line">
                <span>Today our campus wants to </span>
                <span
                  className="fc-goal-slot"
                  style={{ borderBottomColor: GOAL_COLORS[goalIdx] }}
                >
                  {INSTITUTION_GOALS[goalIdx]}
                </span>
              </p>

              <p style={{ marginTop: 18, fontSize: 17, lineHeight: 1.55, color: '#393E59', maxWidth: '52ch' }}>
                One isolated subdomain portal per college for academic structure, proctored assessments,
                SQL and coding labs, evaluation, placement drives, and student outcomes.
              </p>
            </div>

            {/* Working College Subdomain Gateway */}
            <section aria-label="Open college workspace" className="fc-portal-card">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#171A35]">
                <Globe className="h-4 w-4 text-[#2A63BC]" aria-hidden="true" />
                <span>Enter your college portal</span>
              </div>
              <p className="text-xs leading-relaxed text-[#4A506D]">
                Colleges and their institutional data stay strictly separated by subdomain. Enter your
                college code to open your dedicated sign-in portal.
              </p>

              <form onSubmit={handleOpenPortal} className="space-y-3">
                <div>
                  <label htmlFor="college-slug-input" className="sr-only">
                    College subdomain address
                  </label>
                  <div className="fc-portal-input-wrap">
                    <input
                      ref={slugInputRef}
                      id="college-slug-input"
                      type="text"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      placeholder="your-college"
                      value={slugInput}
                      aria-invalid={Boolean(lookupError)}
                      aria-describedby={lookupError ? 'college-slug-error' : undefined}
                      onChange={(e) => {
                        setSlugInput(e.target.value);
                        if (lookupError) setLookupError(null);
                      }}
                      className="fc-portal-input"
                    />
                    <span className="fc-portal-suffix">
                      .{CAMPUS_BASE_DOMAIN}{portSuffix}
                    </span>
                  </div>
                </div>

                {lookupError && (
                  <p id="college-slug-error" role="alert" className="text-xs font-medium text-[#B3362F]">
                    {lookupError}
                  </p>
                )}

                <div className="flex flex-wrap gap-2">
                  <button type="submit" disabled={lookupBusy} className="fc-btn-ink flex-1">
                    {lookupBusy
                      ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      : <Lock className="h-4 w-4" aria-hidden="true" />}
                    <span>{lookupBusy ? 'Checking portal…' : 'Open college portal'}</span>
                    {!lookupBusy && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
                  </button>
                </div>
              </form>

              {allStaffOrgs.length > 0 && (
                <div className="border-t border-[#DCE0EC] pt-3">
                  <p className="mb-2 text-xs font-semibold text-[#393E59]">Quick open from your session</p>
                  <div className="flex flex-wrap gap-2">
                    {allStaffOrgs.map((org) => (
                      <a
                        key={org.orgId}
                        href={collegePortalUrl(org.slug)}
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-[#C5CADB] bg-[#F6F7FB] px-3 text-xs font-semibold text-[#171A35] hover:border-[#2A63BC]"
                      >
                        <span>{org.orgName}</span>
                        <span className="font-mono text-[11px] text-[#4A506D]">({org.slug})</span>
                      </a>
                    ))}
                  </div>
                </div>
              )}

              <p className="text-[13px] leading-relaxed text-[#4A506D]">
                New institution? Create the college and owner credentials inside{' '}
                <a href={`${forgeAdminUrl}/colleges`} className="font-semibold text-[#2A63BC] underline underline-offset-2">
                  Forge Admin
                </a>{' '}
                first.
              </p>
            </section>
          </div>

          <div className="fc-ecosystem-strip">
            <span className="fc-ecosystem-label">
              <CheckCircle2 className="h-4 w-4 text-[#1F7A55]" aria-hidden="true" />
              Everything inside your college subdomain
            </span>
            <div className="fc-ecosystem-row">
              {ECOSYSTEM_MODULES.map(({ icon: Icon, label }) => (
                <span key={label} className="fc-ecosystem-item">
                  <Icon className="h-3.5 w-3.5 opacity-80" aria-hidden="true" />
                  <span>{label}</span>
                </span>
              ))}
            </div>
          </div>
        </main>
      </div>

      {/* Band 2: Spectrum Bar + Five Interactive Campus Workpieces */}
      <div className="fc-heat" aria-hidden="true" />

      <section id="modules" aria-label="Forge Campus modules" style={{ paddingTop: 28 }}>
        <p style={{ textAlign: 'center', padding: '0 20px 18px', fontSize: 15, color: '#4A506D' }}>
          Explore the five pillars every college gets on its own subdomain.
        </p>

        <div className="fc-pieces-grid">
          {/* 1. Structure */}
          <div className="fc-drop fc-drop-1">
            <div className="fc-cord" style={{ background: '#F2C14E', color: '#B37E0D' }} />
            <div className="fc-piece" style={{ background: '#F2C14E', color: '#171A35' }}>
              <div>
                <h2 style={{ fontSize: 24, fontWeight: 700 }}>Structure</h2>
                <p style={{ fontSize: 14, lineHeight: 1.45, marginTop: 4 }}>
                  Departments, semesters, batches &amp; staff roles.
                </p>
              </div>
              <div className="fc-piece-inset">
                {STRUCTURE_UNITS.map((unit, idx) => {
                  const active = idx === activeUnit;
                  return (
                    <button
                      key={unit}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setActiveUnit(idx)}
                      className={`fc-piece-row-btn${active ? ' is-active' : ''}`}
                    >
                      <span aria-hidden="true">{active ? '●' : '✓'}</span>
                      <span>{unit}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* 2. Assess */}
          <div className="fc-drop fc-drop-2">
            <div className="fc-cord" style={{ background: '#E8954A', color: '#B25E18' }} />
            <div className="fc-piece" style={{ background: '#E8954A', color: '#171A35' }}>
              <div>
                <h2 style={{ fontSize: 24, fontWeight: 700 }}>Assess</h2>
                <p style={{ fontSize: 14, lineHeight: 1.45, marginTop: 4 }}>
                  SQL sandbox, code runner &amp; versioned question bank.
                </p>
              </div>
              <div className="fc-piece-inset">
                <div className="flex items-center gap-1.5 font-mono text-[13px] font-semibold">
                  <Database className="h-3.5 w-3.5 text-[#2A63BC]" aria-hidden="true" />
                  <span>SELECT dept, count(*)</span>
                </div>
                <p className="mt-1 text-[13px]">✓ Authorizer blocks DDL writes</p>
                <p className="text-[13px]">✓ Snapshot frozen per attempt</p>
                <p className={`text-[13px] ${sqlChecked ? 'font-bold text-[#155C40]' : ''}`}>
                  {sqlChecked ? '✓ 3/3 hidden cases passed' : '○ Hidden assertions queued'}
                </p>
                <button
                  type="button"
                  onClick={() => setSqlChecked((v) => !v)}
                  className="mt-2.5 w-full rounded-full bg-[#171A35] px-3 py-2 text-[13px] font-semibold text-white"
                >
                  {sqlChecked ? 'Reset preview' : 'Run sample check'}
                </button>
              </div>
            </div>
          </div>

          {/* 3. Lockdown */}
          <div className="fc-drop fc-drop-3">
            <div className="fc-cord" style={{ background: '#6B3FA0', color: '#4B2A73' }} />
            <div className="fc-piece" style={{ background: '#6B3FA0', color: '#FFFFFF' }}>
              <div>
                <h2 style={{ fontSize: 24, fontWeight: 700 }}>Lockdown</h2>
                <p style={{ fontSize: 14, lineHeight: 1.45, marginTop: 4, color: '#F1EBFA' }}>
                  Subdomain isolation, SEB ConfigKey &amp; live board.
                </p>
              </div>
              <div className="fc-piece-inset">
                <b className="block text-[13px]">Exam Integrity Controls</b>
                <span className="mt-1 block text-[13px]">✓ X-Device-Id session binding</span>
                <span className="block text-[13px]">✓ Signed .seb plist generator</span>
                <button
                  type="button"
                  aria-pressed={sebLocked}
                  onClick={() => setSebLocked((v) => !v)}
                  className="mt-2 w-full rounded-md px-2.5 py-2 text-left text-[13px] font-semibold"
                  style={{
                    background: sebLocked ? 'rgba(21, 92, 64, 0.14)' : 'rgba(23, 26, 53, 0.06)',
                    color: sebLocked ? '#155C40' : '#171A35',
                  }}
                >
                  {sebLocked ? '✓ Delivery: Safe Exam Browser (.seb)' : '○ Delivery: Standard Browser'}
                </button>
              </div>
            </div>
          </div>

          {/* 4. Evaluate */}
          <div className="fc-drop fc-drop-4">
            <div className="fc-cord" style={{ background: '#2A63BC', color: '#1E4686' }} />
            <div className="fc-piece" style={{ background: '#2A63BC', color: '#FFFFFF' }}>
              <div>
                <h2 style={{ fontSize: 24, fontWeight: 700 }}>Evaluate</h2>
                <p style={{ fontSize: 14, lineHeight: 1.45, marginTop: 4, color: '#E8F0FD' }}>
                  Blind marking, rubrics, key amendments &amp; SGPA.
                </p>
              </div>
              <div className="fc-piece-inset">
                <b className="mb-1.5 block text-[13px]">Question evaluation queue</b>
                <div className="grid grid-cols-5 gap-1">
                  {MARKING_NUMS.map((n) => (
                    <button
                      key={n}
                      type="button"
                      aria-label={`Select question ${n}`}
                      aria-pressed={n === activeMarkQ}
                      onClick={() => setActiveMarkQ(n)}
                      className="fc-palette-btn"
                      style={{
                        background: n === activeMarkQ ? '#F2C14E' : n < activeMarkQ ? '#BDE8D0' : '#E6E9F0',
                      }}
                    >
                      {n}
                    </button>
                  ))}
                </div>
                <span className="mt-2 block text-[13px] text-[#4A506D]">
                  Script #{activeMarkQ} · Anonymous token
                </span>
              </div>
            </div>
          </div>

          {/* 5. Place */}
          <div className="fc-drop fc-drop-5">
            <div className="fc-cord" style={{ background: '#A9D3EF', color: '#427EA5' }} />
            <div className="fc-piece" style={{ background: '#A9D3EF', color: '#171A35' }}>
              <div>
                <h2 style={{ fontSize: 24, fontWeight: 700 }}>Place</h2>
                <p style={{ fontSize: 14, lineHeight: 1.45, marginTop: 4 }}>
                  Placement drives, eligibility &amp; CO-PO transcripts.
                </p>
              </div>
              <div className="fc-piece-inset">
                <b className="block text-[13px]">Campus Placement Desk</b>
                <span className="mt-1 block text-[13px]">✓ CGPA &amp; backlog eligibility</span>
                <span className="block text-[13px]">✓ Company-pattern mocks</span>
                <span className="block text-[13px]">✓ Shortlist &amp; PDF marksheets</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Band 3: Dark Institutional Control Showcase */}
      <section id="security-architecture" className="fc-dark-band" aria-labelledby="arch-heading">
        <div className="fc-container grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:items-center">
          <div>
            <h2 id="arch-heading" style={{ fontSize: 'clamp(30px, 4.2vw, 46px)', lineHeight: 1.06, fontWeight: 800 }}>
              Built for multi-college tenancy from day one.
            </h2>
            <p style={{ marginTop: 14, fontSize: 16, lineHeight: 1.6, color: '#C9CDE4', maxWidth: '48ch' }}>
              Each institution operates inside its own portal URL and Postgres security boundary, with
              controller oversight and immutable audit trails.
            </p>
            <div className="mt-6 flex flex-wrap gap-2">
              {(['tenancy', 'labs', 'invigilation'] as ShowcaseTab[]).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  aria-pressed={showcaseTab === tab}
                  onClick={() => setShowcaseTab(tab)}
                  className={`fc-dark-tab${showcaseTab === tab ? ' is-active' : ''}`}
                >
                  {SHOWCASE_PANELS[tab].label}
                </button>
              ))}
            </div>
          </div>

          <div className="fc-dark-panel">
            <h3 style={{ fontSize: 20, fontWeight: 700, color: '#FFFFFF' }}>{activePanel.heading}</h3>
            <p style={{ marginTop: 8, fontSize: 14, lineHeight: 1.55, color: '#C9CDE4' }}>
              {activePanel.description}
            </p>
            <ul className="mt-5 space-y-2.5">
              {activePanel.lines.map((item) => (
                <li
                  key={item.tag}
                  className="flex flex-wrap items-center gap-2.5 rounded-lg border border-white/10 bg-[#171A35] px-3 py-2.5 text-xs"
                >
                  <span
                    className="rounded px-2 py-0.5 font-mono text-[11px] font-bold"
                    style={{
                      background: item.tone === 'ok' ? 'rgba(111, 211, 168, 0.16)' : 'rgba(169, 211, 239, 0.18)',
                      color: item.tone === 'ok' ? '#6FD3A8' : '#A9D3EF',
                    }}
                  >
                    {item.tag}
                  </span>
                  <span className="font-mono text-[#EEF0F6]">{item.text}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* Band 4: 5-Stage Institutional Workflow */}
      <section id="workflow" className="fc-journey-section" aria-labelledby="workflow-heading">
        <div className="fc-container">
          <h2 id="workflow-heading" style={{ fontSize: 'clamp(28px, 4vw, 42px)', lineHeight: 1.08, fontWeight: 800 }}>
            One lifecycle from onboarding to placements.
          </h2>
          <p style={{ marginTop: 10, fontSize: 16, color: '#4A506D' }}>
            Admin creates the institution and credentials; college teams run everything else inside their subdomain.
          </p>
          <div className="mt-9">
            <div className="fc-journey-track" aria-hidden="true" />
            <div className="fc-journey-grid">
              {WORKFLOW_STEPS.map((s) => (
                <div
                  key={s.title}
                  className="fc-journey-step"
                  style={{ '--j-color': s.color } as React.CSSProperties}
                >
                  <span className="inline-flex items-center gap-2 text-[13px] font-semibold text-[#4A506D]">
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: s.color }} aria-hidden="true" />
                    {s.stage}
                  </span>
                  <h3 style={{ fontSize: 19, fontWeight: 700, color: '#171A35' }}>{s.title}</h3>
                  <p style={{ fontSize: 14, lineHeight: 1.5, color: '#4A506D' }}>{s.body}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Band 5: Closing Frosted Wash */}
      <section className="fc-close-band">
        <div style={{ maxWidth: 660, margin: '0 auto' }}>
          <h2 style={{ fontSize: 'clamp(32px, 5vw, 52px)', lineHeight: 1.04, fontWeight: 800, color: '#171A35' }}>
            Ready to enter your campus portal?
          </h2>
          <p style={{ marginTop: 14, fontSize: 16, lineHeight: 1.6, color: '#4A506D' }}>
            Use your college’s subdomain address to sign in as staff, or onboard a new institution with initial owner credentials in Forge Admin.
          </p>
          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <button type="button" className="fc-btn-ink" onClick={focusPortalLookup}>
              <span>Find your college subdomain</span>
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
            <a href={`${forgeAdminUrl}/colleges`} className="fc-btn-outline">
              Open Forge Admin
            </a>
          </div>
        </div>
      </section>

      <footer className="fc-footer">
        <div className="fc-container flex flex-wrap items-center justify-between gap-4 text-[13px] text-[#4A506D]">
          <div className="flex items-center gap-2.5">
            <span className="fc-monogram" style={{ width: 26, height: 26, fontSize: 13 }} aria-hidden="true">F</span>
            <span>© {new Date().getFullYear()} Forge Campus</span>
          </div>
          <div className="flex flex-wrap gap-3 font-semibold">
            <a href="#modules" className="inline-flex min-h-9 items-center px-1">Capabilities</a>
            <a href="#security-architecture" className="inline-flex min-h-9 items-center px-1">Architecture</a>
            <a href="#workflow" className="inline-flex min-h-9 items-center px-1">Workflow</a>
            <a href={`${forgeAdminUrl}/colleges`} className="inline-flex min-h-9 items-center px-1">Forge Admin</a>
          </div>
        </div>
      </footer>
    </div>
  );
}
