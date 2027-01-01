import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Award,
  BarChart3,
  Bell,
  BookOpen,
  BookOpenCheck,
  Briefcase,
  Building2,
  CalendarClock,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  Database,
  ExternalLink,
  FileCheck2,
  FileStack,
  FlaskConical,
  GraduationCap,
  History,
  LayoutDashboard,
  Library,
  LogOut,
  Menu,
  MessagesSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Plug,
  Radio,
  Search,
  Settings,
  Shield,
  ShieldAlert,
  SlidersHorizontal,
  Users,
  UsersRound,
  X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { api, studentAppUrl } from '@/api/client';
import type { Permission } from '@/api/types';
import { ROLE_LABEL } from '@/api/types';
import { useBrandColor, useCampus, useOrg } from '@/context/CampusContext';
import { cn } from '@/lib/utils';

export interface NavItemDef {
  to: string;
  label: string;
  description: string;
  keywords?: string;
  icon: LucideIcon;
  needs?: Permission | Permission[];
  moduleId?: string;
}

export interface NavGroupDef {
  id: string;
  label: string;
  items: NavItemDef[];
}

export const NAV_GROUPS: NavGroupDef[] = [
  {
    id: 'workspace',
    label: 'Workspace',
    items: [
      {
        to: 'overview',
        label: 'Overview',
        description: 'College pulse, open tests, and setup checklist.',
        keywords: 'home dashboard summary setup',
        icon: LayoutDashboard,
      },
      {
        to: 'guide',
        label: 'Guide & Docs',
        description: 'End-to-end workflows, permissions, and testing handbook.',
        keywords: 'help documentation manual roles walkthrough demo',
        icon: BookOpen,
      },
      {
        to: 'activity',
        label: 'Activity',
        description: 'Immutable audit trail of changes and exports.',
        keywords: 'logs history audit exports',
        icon: History,
        needs: ['org.manage', 'members.manage', 'audit.view'],
      },
    ],
  },
  {
    id: 'academic',
    label: 'Academic & People',
    items: [
      {
        to: 'academic',
        label: 'Academic',
        description: 'Profile, campuses, years, programs, subjects, and promotions.',
        keywords: 'campus school department semester course curriculum faculty',
        icon: Building2,
        needs: ['members.view', 'batches.manage', 'members.manage', 'org.manage'],
      },
      {
        to: 'people',
        label: 'People',
        description: 'Staff and student directory, bulk roster CSV, and pending invites.',
        keywords: 'students staff csv excel roster invite members',
        icon: Users,
        needs: 'members.view',
      },
      {
        to: 'batches',
        label: 'Batches',
        description: 'Student cohorts, sections, and batch transfers.',
        keywords: 'sections class cohort graduation year',
        icon: UsersRound,
        needs: 'members.view',
      },
      {
        to: 'roles',
        label: 'Roles & access',
        description: 'Built-in roles, custom inheritance, and department/batch scopes.',
        keywords: 'permissions principal controller hod auditor password reset',
        icon: Shield,
        needs: ['org.manage', 'members.manage', 'members.view', 'audit.view'],
      },
    ],
  },
  {
    id: 'authoring',
    label: 'Question Bank & Content',
    items: [
      {
        to: 'question-bank',
        label: 'Question Bank',
        description: 'Versioned questions, review queue, passages, duplicates, and import/export.',
        keywords: 'mcq msq nat coding bloom versions duplicates qti csv',
        icon: Database,
        needs: ['content.create', 'assessments.create', 'reports.view'],
        moduleId: 'question-bank',
      },
      {
        to: 'question-types',
        label: 'Type Studio',
        description: 'Structured objective, SQL sandbox, parametric, and technical specs.',
        keywords: 'sql matrix assertion reason parametric coding import',
        icon: FlaskConical,
        needs: ['content.create', 'assessments.create', 'assessments.grade', 'reports.view'],
        moduleId: 'question-bank',
      },
      {
        to: 'tests',
        label: 'Tests',
        description: 'Author college tests, configure sections, or copy Forge papers.',
        keywords: 'paper sections pool questions library share',
        icon: BookOpenCheck,
        needs: ['content.create', 'assessments.create'],
        moduleId: 'question-bank',
      },
      {
        to: 'courses',
        label: 'Courses',
        description: 'Assign Learn courses and chapters to batches and track progress.',
        keywords: 'curriculum learn modules due date completion',
        icon: GraduationCap,
        needs: ['assessments.create', 'reports.view'],
      },
      {
        to: 'content',
        label: 'Content',
        description: 'College courses, coding practice problems, series, and study material.',
        keywords: 'notes pdf links series coding practice chapters',
        icon: Library,
        needs: 'content.create',
      },
    ],
  },
  {
    id: 'exams',
    label: 'Exams & Invigilation',
    items: [
      {
        to: 'exam-builder',
        label: 'Exam Builder',
        description: 'Multi-target audiences, eligibility gates, section rules, and approvals.',
        keywords: 'presets rules eligibility approval pool negative marking',
        icon: SlidersHorizontal,
        needs: ['assessments.create', 'assessments.invigilate', 'reports.view'],
        moduleId: 'exam-builder',
      },
      {
        to: 'exam-templates',
        label: 'Templates',
        description: 'Versioned reusable exam blueprints across departments.',
        keywords: 'blueprints reuse templates versions',
        icon: FileStack,
        needs: ['assessments.create', 'content.create', 'reports.view'],
        moduleId: 'exam-builder',
      },
      {
        to: 'assignments',
        label: 'Assignments',
        description: 'Batch-assigned exams, windows, live monitoring, and results links.',
        keywords: 'assigned windows close publish live board',
        icon: ClipboardList,
        needs: ['assessments.create', 'assessments.invigilate', 'reports.view', 'assessments.grade'],
        moduleId: 'exam-builder',
      },
      {
        to: 'controller',
        label: 'Controller',
        description: 'Examination Controller desk for active sessions, delays, and pauses.',
        keywords: 'pause delay resume scheduler tick live overview',
        icon: Radio,
        needs: ['assessments.create', 'assessments.invigilate', 'reports.view', 'audit.view'],
        moduleId: 'exam-ops',
      },
      {
        to: 'operations',
        label: 'Operations',
        description: 'Calendar, conflict checks, centres, seating, attendance, and admit cards.',
        keywords: 'rooms labs workstations hall ticket interruptions accommodations',
        icon: CalendarClock,
        needs: ['assessments.create', 'assessments.invigilate', 'reports.view', 'audit.view'],
        moduleId: 'exam-ops',
      },
    ],
  },
  {
    id: 'evaluation',
    label: 'Evaluation & Integrity',
    items: [
      {
        to: 'evaluation',
        label: 'Evaluation',
        description: 'SLA queues, rubrics, blind multi-pass grading, moderation, and grade locks.',
        keywords: 'marking grading rubric blind double evaluation moderation lock',
        icon: ClipboardCheck,
        needs: ['assessments.grade', 'assessments.create', 'reports.view', 'audit.view'],
        moduleId: 'evaluation',
      },
      {
        to: 'results',
        label: 'Results',
        description: 'Grade scales, SGPA/CGPA, key amendments, objections, and marksheets.',
        keywords: 'gpa cgpa sgpa toppers answer key grievance reevaluation transcript',
        icon: Award,
        needs: ['reports.view', 'assessments.grade', 'assessments.create', 'audit.view', 'org.manage'],
        moduleId: 'results',
      },
      {
        to: 'security',
        label: 'Security',
        description: 'Incidents, appeals, invigilator interventions, SEB configs, and similarity.',
        keywords: 'proctoring seb plagiarism integrity webcam telemetry appeals',
        icon: ShieldAlert,
        needs: ['assessments.invigilate', 'reports.view', 'assessments.create', 'audit.view'],
        moduleId: 'proctoring',
      },
    ],
  },
  {
    id: 'insights',
    label: 'Insights & Placements',
    items: [
      {
        to: 'analytics-hub',
        label: 'Analytics Hub',
        description: 'CO/PO attainment, CIA totals, KR-20 psychometrics, and remedial plans.',
        keywords: 'outcomes nba naac accreditation kr20 weak students cia',
        icon: BarChart3,
        needs: 'reports.view',
        moduleId: 'analytics',
      },
      {
        to: 'insights',
        label: 'Insights',
        description: 'Batch participation trends, score charts, and student risk profiles.',
        keywords: 'risk backlog cohort monthly trend report',
        icon: BarChart3,
        needs: 'reports.view',
        moduleId: 'analytics',
      },
      {
        to: 'placement-hub',
        label: 'Placement Hub',
        description: 'Original assessment blueprints, cutoff shortlists, interviews, and readiness.',
        keywords: 'tpo readiness shortlist interview rounds mock blueprints',
        icon: Briefcase,
        needs: ['placements.manage', 'reports.view', 'assessments.grade', 'assessments.create', 'audit.view'],
        moduleId: 'placement',
      },
      {
        to: 'placements',
        label: 'Placements',
        description: 'Company drives, CGPA/backlog criteria, applications, and offers.',
        keywords: 'company drive jobs offers eligibility shortlist',
        icon: Briefcase,
        needs: ['placements.manage', 'reports.view'],
        moduleId: 'placement',
      },
    ],
  },
  {
    id: 'governance',
    label: 'Governance & Platform',
    items: [
      {
        to: 'notifications',
        label: 'Notifications',
        description: 'Announcements, scheduled broadcasts, retries, and user preferences.',
        keywords: 'announcements email broadcast alerts',
        icon: Bell,
      },
      {
        to: 'community',
        label: 'Community',
        description: 'Pin helpful student doubts and resolve moderation reports.',
        keywords: 'doubts discussion moderation reports teams',
        icon: MessagesSquare,
        needs: 'community.moderate',
      },
      {
        to: 'integrations',
        label: 'Integrations',
        description: 'API keys, HMAC webhooks, .xlsx tools, queues, and OpenAPI 3.1.',
        keywords: 'api webhooks erp sis excel openapi queues plan',
        icon: Plug,
        needs: ['org.manage', 'audit.view', 'assessments.create', 'reports.view'],
        moduleId: 'integrations',
      },
      {
        to: 'compliance',
        label: 'Compliance',
        description: 'DPDP audit trails, consent ledger, data requests, and exceptions.',
        keywords: 'dpdp privacy consent erasure export accessibility',
        icon: FileCheck2,
        needs: ['org.manage', 'audit.view', 'reports.view', 'assessments.invigilate', 'assessments.create'],
        moduleId: 'compliance',
      },
      {
        to: 'settings',
        label: 'Settings',
        description: 'College branding, domain allowlist, defaults, and role permissions.',
        keywords: 'logo brand color email domains defaults lockdown',
        icon: Settings,
        needs: ['org.manage', 'members.manage'],
      },
    ],
  },
];

const COMPACT_STORAGE_KEY = 'campus-nav-compact';
const COLLAPSED_GROUPS_KEY = 'campus-nav-collapsed-groups';

function readBool(key: string): boolean {
  try {
    return localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}

function readGroupSet(key: string): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
  } catch {
    return {};
  }
}

export default function Layout() {
  const { orgId } = useParams();
  const location = useLocation();
  const { staffOrgs, session, signOut } = useCampus();
  const { membership, can } = useOrg(orgId);
  const navigate = useNavigate();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [compact, setCompact] = useState(() => readBool(COMPACT_STORAGE_KEY));
  const [navFilter, setNavFilter] = useState('');
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>(() =>
    readGroupSet(COLLAPSED_GROUPS_KEY),
  );

  const orgModules = useQuery({
    queryKey: ['org-modules', orgId],
    queryFn: () => api<{ modules: Array<{ id: string; enabled: boolean }> }>(`/orgs/${orgId}/modules`),
    enabled: Boolean(orgId),
    staleTime: 60_000,
  });

  const moduleEnabled = (id?: string) => {
    if (!id || !orgModules.data) return true;
    const hit = orgModules.data.modules.find((m) => m.id === id);
    return hit ? hit.enabled : true;
  };

  useBrandColor(membership?.brandColor);

  const visibleGroups = useMemo(() => {
    const q = navFilter.trim().toLowerCase();
    return NAV_GROUPS.map((g) => ({
      ...g,
      items: g.items.filter((item) => {
        if (!moduleEnabled(item.moduleId)) return false;
        if (item.needs) {
          const allowed = Array.isArray(item.needs) ? item.needs.some((p) => can(p)) : can(item.needs);
          if (!allowed) return false;
        }
        if (!q) return true;
        return (
          item.label.toLowerCase().includes(q) ||
          item.description.toLowerCase().includes(q) ||
          (item.keywords?.toLowerCase().includes(q) ?? false) ||
          g.label.toLowerCase().includes(q)
        );
      }),
    })).filter((g) => g.items.length > 0);
  }, [navFilter, orgModules.data, membership?.permissions]);

  // Identify current section + group for header breadcrumb and auto-expanding the active group.
  const activeMatch = useMemo(() => {
    const rel = location.pathname.replace(new RegExp(`^/o/${orgId}/?`), '');
    const seg = rel.split('/')[0] || 'overview';
    for (const g of NAV_GROUPS) {
      const hit = g.items.find((i) => i.to === seg);
      if (hit) return { group: g, item: hit };
    }
    return null;
  }, [location.pathname, orgId]);

  useEffect(() => {
    const titlePrefix = activeMatch ? `${activeMatch.item.label} · ` : '';
    document.title = membership ? `${titlePrefix}${membership.orgName} · Forge Campus` : 'Forge Campus';
  }, [membership, activeMatch]);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen]);

  const toggleCompact = () => {
    setCompact((prev) => {
      const next = !prev;
      try { localStorage.setItem(COMPACT_STORAGE_KEY, next ? '1' : '0'); } catch { /* ignore */ }
      return next;
    });
  };

  const toggleGroup = (id: string) => {
    setCollapsedGroups((prev) => {
      const next = { ...prev, [id]: !prev[id] };
      try { localStorage.setItem(COLLAPSED_GROUPS_KEY, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  };

  const [hoverExpanded, setHoverExpanded] = useState(false);
  const [hoverAutoMode, setHoverAutoMode] = useState(() => {
    try { return localStorage.getItem('forge_campus_nav_hover_auto') !== '0'; } catch { return true; }
  });
  const hoverCloseRef = useRef<number | null>(null);
  const longPressRef = useRef<number | null>(null);
  const longPressFiredRef = useRef(false);

  useEffect(() => {
    setHoverExpanded(false);
    setMobileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    return () => {
      if (hoverCloseRef.current) window.clearTimeout(hoverCloseRef.current);
      if (longPressRef.current) window.clearTimeout(longPressRef.current);
    };
  }, []);

  const toggleCampusHoverAuto = () => {
    setHoverAutoMode((prev) => {
      const next = !prev;
      try { localStorage.setItem('forge_campus_nav_hover_auto', next ? '1' : '0'); } catch { /* ignore */ }
      if (!next) setHoverExpanded(false);
      return next;
    });
  };

  if (!membership) return null;

  const isFiltering = navFilter.trim().length > 0;
  const studentPortalHref = `${studentAppUrl.replace(/\/+$/, '')}/college`;
  const roleDisplay = membership.customRoleName ?? ROLE_LABEL[membership.role];

  const renderSidebar = (isMobileDrawer: boolean) => {
    const collapsed = !isMobileDrawer && compact && !hoverExpanded;
    return (
      <div className="flex h-full min-h-0 flex-col bg-card">
        {/* College branding + switcher + rail toggle */}
        <div className={cn('shrink-0 border-b', collapsed ? 'px-2 py-3' : 'px-3.5 py-3.5')}>
          <div className={cn('flex items-center gap-2.5', collapsed && 'flex-col gap-2')}>
            {membership.logoUrl ? (
              <img src={membership.logoUrl} alt="" className="h-9 w-9 shrink-0 rounded-md object-contain" />
            ) : (
              <div
                aria-hidden="true"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-primary text-sm font-semibold text-primary-foreground"
              >
                {membership.orgName.slice(0, 2).toUpperCase()}
              </div>
            )}
            {!collapsed && (
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold leading-tight text-foreground">{membership.orgName}</p>
                <p className="truncate text-xs text-muted-foreground">{roleDisplay}</p>
              </div>
            )}
            {!isMobileDrawer && (
              <button
                type="button"
                onClick={() => {
                  if (longPressFiredRef.current) {
                    longPressFiredRef.current = false;
                    return;
                  }
                  toggleCompact();
                }}
                onPointerDown={() => {
                  longPressFiredRef.current = false;
                  if (longPressRef.current) window.clearTimeout(longPressRef.current);
                  longPressRef.current = window.setTimeout(() => {
                    longPressFiredRef.current = true;
                    longPressRef.current = null;
                    toggleCampusHoverAuto();
                  }, 500);
                }}
                onPointerUp={() => {
                  if (longPressRef.current) { window.clearTimeout(longPressRef.current); longPressRef.current = null; }
                }}
                onPointerLeave={() => {
                  if (longPressRef.current) { window.clearTimeout(longPressRef.current); longPressRef.current = null; }
                }}
                onPointerCancel={() => {
                  if (longPressRef.current) { window.clearTimeout(longPressRef.current); longPressRef.current = null; }
                }}
                aria-label={collapsed ? 'Expand sidebar navigation' : 'Collapse sidebar navigation'}
                title={`Click to ${collapsed ? 'expand' : 'collapse'} · Hold to turn hover-open & auto-close ${hoverAutoMode ? 'off' : 'on'}`}
                className="relative inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
              >
                {collapsed ? <PanelLeftOpen className="h-4 w-4" aria-hidden="true" /> : <PanelLeftClose className="h-4 w-4" aria-hidden="true" />}
                {hoverAutoMode && <span aria-hidden="true" className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-primary" />}
              </button>
            )}
          </div>

          {!collapsed && staffOrgs.length > 1 && (
            <select
              aria-label="Switch college"
              className="mt-2.5 min-h-9 w-full rounded-md border bg-background px-2.5 py-1.5 text-xs font-medium"
              value={orgId}
              onChange={(e) => {
                setMobileOpen(false);
                navigate(`/o/${e.target.value}/overview`);
              }}
            >
              {staffOrgs.map((o) => (
                <option key={o.orgId} value={o.orgId}>
                  {o.orgName}
                </option>
              ))}
            </select>
          )}

          {!collapsed && (
            <div className="relative mt-2.5">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <input
                type="search"
                value={navFilter}
                onChange={(e) => setNavFilter(e.target.value)}
                placeholder="Find a module…"
                aria-label="Filter navigation modules"
                className="h-9 w-full rounded-md border border-border bg-background pl-8 pr-7 text-xs text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
              {navFilter && (
                <button
                  type="button"
                  onClick={() => setNavFilter('')}
                  aria-label="Clear navigation filter"
                  className="absolute right-1 top-1/2 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded text-muted-foreground hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          )}
        </div>

        {/* Scrollable grouped navigation */}
        <nav className="fc-nav-scroll flex-1 min-h-0 overflow-y-auto px-2.5 py-3" aria-label="Main">
          {visibleGroups.length === 0 ? (
            <div className="px-2 py-4 text-center text-xs text-muted-foreground">
              No modules match "{navFilter}".
            </div>
          ) : (
            <div className="space-y-3.5">
              {visibleGroups.map((group) => {
                const hasActiveItem = group.items.some((i) => i.to === activeMatch?.item.to);
                const isOpen = isFiltering || hasActiveItem || !collapsedGroups[group.id];
                return (
                  <div key={group.id} className="space-y-1">
                    {!collapsed ? (
                      <button
                        type="button"
                        onClick={() => toggleGroup(group.id)}
                        aria-expanded={isOpen}
                        className="flex min-h-7 w-full items-center justify-between rounded px-2 text-left text-xs font-semibold uppercase tracking-[0.05em] text-muted-foreground hover:text-foreground"
                      >
                        <span>{group.label}</span>
                        {isOpen ? (
                          <ChevronDown className="h-3.5 w-3.5 opacity-70" aria-hidden="true" />
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5 opacity-70" aria-hidden="true" />
                        )}
                      </button>
                    ) : (
                      <div className="mx-2 my-1 border-t border-border/70" aria-hidden="true" />
                    )}

                    {(collapsed || isOpen) && (
                      <ul className="space-y-0.5">
                        {group.items.map(({ to, label, description, icon: Icon }) => (
                          <li key={to}>
                            <NavLink
                              to={`/o/${orgId}/${to}`}
                              title={collapsed ? `${label} — ${description}` : description}
                              aria-label={label}
                              onClick={() => {
                                setMobileOpen(false);
                                setHoverExpanded(false);
                              }}
                              className={({ isActive }) =>
                                cn(
                                  'group flex min-h-9 items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm font-medium transition-colors',
                                  collapsed && 'justify-center px-0 min-h-10',
                                  isActive
                                    ? 'bg-primary/10 text-primary'
                                    : 'text-foreground/80 hover:bg-accent hover:text-foreground',
                                )
                              }
                            >
                              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                              {!collapsed && <span className="truncate">{label}</span>}
                            </NavLink>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </nav>

        {/* Pinned footer — always visible regardless of scroll height */}
        <div className={cn('shrink-0 border-t bg-card', collapsed ? 'p-2' : 'px-3 py-2.5')}>
          {!collapsed && (
            <div className="mb-1.5 flex items-center justify-between gap-2 px-1">
              <p className="truncate text-xs font-medium text-foreground" title={session?.email ?? undefined}>
                {session?.email}
              </p>
              <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-xs font-medium text-muted-foreground">
                {membership.slug}
              </span>
            </div>
          )}
          <button
            type="button"
            onClick={signOut}
            title={collapsed ? `Sign out (${session?.email ?? ''})` : undefined}
            aria-label="Sign out"
            className={cn(
              'flex min-h-9 w-full items-center gap-2.5 rounded-md px-2.5 text-sm font-medium text-muted-foreground hover:bg-accent hover:text-foreground',
              collapsed && 'justify-center px-0',
            )}
          >
            <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
            {!collapsed && <span>Sign out</span>}
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="flex min-h-screen bg-background">
      <aside
        onPointerEnter={() => {
          if (!hoverAutoMode) return;
          if (hoverCloseRef.current) {
            window.clearTimeout(hoverCloseRef.current);
            hoverCloseRef.current = null;
          }
          if (compact) setHoverExpanded(true);
        }}
        onPointerLeave={() => {
          if (!hoverAutoMode) return;
          if (hoverCloseRef.current) window.clearTimeout(hoverCloseRef.current);
          hoverCloseRef.current = window.setTimeout(() => setHoverExpanded(false), 180);
        }}
        className={cn(
          'sticky top-0 hidden h-screen shrink-0 border-r bg-card md:block transition-[width] duration-150 z-40',
          compact && !hoverExpanded ? 'w-[72px]' : 'w-64',
        )}
      >
        {renderSidebar(false)}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 md:hidden">
          <div className="absolute inset-0 bg-black/35" aria-hidden="true" onClick={() => setMobileOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 max-w-[85vw] bg-card shadow-xl">
            {renderSidebar(true)}
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Unified top utility bar (mobile menu toggle + desktop section breadcrumb & quick tools) */}
        <header className="sticky top-0 z-30 flex min-h-14 items-center justify-between gap-3 border-b bg-card/95 px-4 py-2 backdrop-blur-sm md:px-8">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileOpen((v) => !v)}
              aria-expanded={mobileOpen}
              aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-border bg-background hover:bg-accent md:hidden"
            >
              {mobileOpen ? <X className="h-5 w-5" aria-hidden="true" /> : <Menu className="h-5 w-5" aria-hidden="true" />}
            </button>

            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground md:hidden">
                <span className="truncate font-semibold text-foreground">{membership.orgName}</span>
                <span>·</span>
                <span className="truncate">{activeMatch?.item.label ?? 'Campus'}</span>
              </div>
              <div className="hidden items-center gap-2 text-sm md:flex">
                <span className="text-muted-foreground">{activeMatch?.group.label ?? 'Workspace'}</span>
                <span className="text-muted-foreground/60" aria-hidden="true">/</span>
                <span className="font-semibold text-foreground">{activeMatch?.item.label ?? 'Campus'}</span>
                {activeMatch?.item.description && (
                  <span className="hidden max-w-md truncate text-xs text-muted-foreground xl:inline">
                    — {activeMatch.item.description}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <Link
              to={`/o/${orgId}/guide`}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-border bg-background px-3 text-xs font-medium text-foreground hover:bg-accent"
            >
              <BookOpen className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              <span>Docs</span>
            </Link>
            <a
              href={studentPortalHref}
              target="_blank"
              rel="noreferrer"
              className="hidden min-h-9 items-center gap-1.5 rounded-md border border-border bg-background px-3 text-xs font-medium text-foreground hover:bg-accent sm:inline-flex"
            >
              <span>Student portal</span>
              <ExternalLink className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
            </a>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 md:px-8 md:py-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
