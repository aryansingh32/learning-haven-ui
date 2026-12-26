import { useEffect, useState } from 'react';
import { NavLink, Outlet, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Award, BarChart3, Bell, BookOpenCheck, Briefcase, Building2, CalendarClock, ClipboardCheck, ClipboardList, Database, FileCheck2, FileStack, FlaskConical, GraduationCap, History, LayoutDashboard, LogOut, Menu, Plug, Radio, Settings, Shield, ShieldAlert, SlidersHorizontal, Users, UsersRound, X, Library, MessagesSquare } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { api } from '@/api/client';
import type { Permission } from '@/api/types';
import { ROLE_LABEL } from '@/api/types';
import { useBrandColor, useCampus, useOrg } from '@/context/CampusContext';
import { cn } from '@/lib/utils';

const NAV: Array<{ to: string; label: string; icon: LucideIcon; needs?: Permission | Permission[]; moduleId?: string }> = [
  { to: 'overview', label: 'Overview', icon: LayoutDashboard },
  // Authors, invigilators and report viewers all work from the assignment list.
  { to: 'assignments', label: 'Assignments', icon: ClipboardList, needs: ['assessments.create', 'assessments.invigilate', 'reports.view', 'assessments.grade'], moduleId: 'exam-builder' },
  { to: 'exam-builder', label: 'Exam Builder', icon: SlidersHorizontal, needs: ['assessments.create', 'assessments.invigilate', 'reports.view'], moduleId: 'exam-builder' },
  { to: 'exam-templates', label: 'Templates', icon: FileStack, needs: ['assessments.create', 'content.create', 'reports.view'], moduleId: 'exam-builder' },
  { to: 'controller', label: 'Controller', icon: Radio, needs: ['assessments.create', 'assessments.invigilate', 'reports.view', 'audit.view'], moduleId: 'exam-ops' },
  { to: 'operations', label: 'Operations', icon: CalendarClock, needs: ['assessments.create', 'assessments.invigilate', 'reports.view', 'audit.view'], moduleId: 'exam-ops' },
  { to: 'evaluation', label: 'Evaluation', icon: ClipboardCheck, needs: ['assessments.grade', 'assessments.create', 'reports.view', 'audit.view'], moduleId: 'evaluation' },
  { to: 'results', label: 'Results', icon: Award, needs: ['reports.view', 'assessments.grade', 'assessments.create', 'audit.view', 'org.manage'], moduleId: 'results' },
  { to: 'security', label: 'Security', icon: ShieldAlert, needs: ['assessments.invigilate', 'reports.view', 'assessments.create', 'audit.view'], moduleId: 'proctoring' },
  { to: 'insights', label: 'Insights', icon: BarChart3, needs: 'reports.view', moduleId: 'analytics' },
  { to: 'analytics-hub', label: 'Analytics Hub', icon: BarChart3, needs: 'reports.view', moduleId: 'analytics' },
  { to: 'placements', label: 'Placements', icon: Briefcase, needs: ['placements.manage', 'reports.view'], moduleId: 'placement' },
  { to: 'placement-hub', label: 'Placement Hub', icon: Briefcase, needs: ['placements.manage', 'reports.view', 'assessments.grade', 'assessments.create', 'audit.view'], moduleId: 'placement' },
  { to: 'notifications', label: 'Notifications', icon: Bell },
  { to: 'integrations', label: 'Integrations', icon: Plug, needs: ['org.manage', 'audit.view', 'assessments.create', 'reports.view'], moduleId: 'integrations' },
  { to: 'compliance', label: 'Compliance', icon: FileCheck2, needs: ['org.manage', 'audit.view', 'reports.view', 'assessments.invigilate', 'assessments.create'], moduleId: 'compliance' },
  { to: 'courses', label: 'Courses', icon: GraduationCap, needs: ['assessments.create', 'reports.view'] },
  { to: 'content', label: 'Content', icon: Library, needs: 'content.create' },
  { to: 'question-bank', label: 'Question Bank', icon: Database, needs: ['content.create', 'assessments.create', 'reports.view'], moduleId: 'question-bank' },
  { to: 'question-types', label: 'Type Studio', icon: FlaskConical, needs: ['content.create', 'assessments.create', 'assessments.grade', 'reports.view'], moduleId: 'question-bank' },
  { to: 'tests', label: 'Tests', icon: BookOpenCheck, needs: ['content.create', 'assessments.create'], moduleId: 'question-bank' },
  { to: 'community', label: 'Community', icon: MessagesSquare, needs: 'community.moderate' },
  { to: 'batches', label: 'Batches', icon: UsersRound, needs: 'members.view' },
  { to: 'academic', label: 'Academic', icon: Building2, needs: ['members.view', 'batches.manage', 'members.manage', 'org.manage'] },
  { to: 'roles', label: 'Roles & access', icon: Shield, needs: ['org.manage', 'members.manage', 'members.view', 'audit.view'] },
  { to: 'people', label: 'People', icon: Users, needs: 'members.view' },
  { to: 'activity', label: 'Activity', icon: History, needs: ['org.manage', 'members.manage'] },
  { to: 'settings', label: 'Settings', icon: Settings, needs: ['org.manage', 'members.manage'] },
];

export default function Layout() {
  const { orgId } = useParams();
  const { staffOrgs, session, signOut } = useCampus();
  const { membership, can } = useOrg(orgId);
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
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
  useEffect(() => {
    document.title = membership ? `${membership.orgName} · Forge Campus` : 'Forge Campus';
  }, [membership]);
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  if (!membership) return null;

  const nav = (
    <nav className="flex flex-1 flex-col gap-1 p-3" aria-label="Main">
      {NAV.filter((n) => moduleEnabled(n.moduleId) && (!n.needs || (Array.isArray(n.needs) ? n.needs.some((p) => can(p)) : can(n.needs)))).map(({ to, label, icon: Icon }) => (
        <NavLink
          key={to}
          to={`/o/${orgId}/${to}`}
          onClick={() => setOpen(false)}
          className={({ isActive }) => cn(
            'flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium transition-colors',
            isActive ? 'bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-accent hover:text-foreground'
          )}
        >
          <Icon className="h-4 w-4" /> {label}
        </NavLink>
      ))}
    </nav>
  );

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="border-b p-4">
        <div className="flex items-center gap-3">
          {membership.logoUrl
            ? <img src={membership.logoUrl} alt="" className="h-9 w-9 rounded-md object-contain" />
            : <div className="flex h-9 w-9 items-center justify-center rounded-md bg-primary text-sm font-semibold text-primary-foreground">{membership.orgName.slice(0, 2).toUpperCase()}</div>}
          <div className="min-w-0">
            <p className="line-clamp-2 text-sm font-semibold leading-snug">{membership.orgName}</p>
            <p className="text-xs text-muted-foreground">{membership.customRoleName ?? ROLE_LABEL[membership.role]}</p>
          </div>
        </div>
        {staffOrgs.length > 1 && (
          <select
            aria-label="Switch college"
            className="mt-3 w-full rounded-md border bg-background px-2 py-1.5 text-sm"
            value={orgId}
            onChange={(e) => navigate(`/o/${e.target.value}/overview`)}
          >
            {staffOrgs.map((o) => <option key={o.orgId} value={o.orgId}>{o.orgName}</option>)}
          </select>
        )}
      </div>
      {nav}
      <div className="border-t p-3">
        <p className="truncate px-3 text-xs text-muted-foreground">{session?.email}</p>
        <button onClick={signOut} className="mt-1 flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-sm text-muted-foreground hover:bg-accent hover:text-foreground">
          <LogOut className="h-4 w-4" /> Sign out
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 border-r bg-card md:block">{sidebar}</aside>

      {open && (
        <div className="fixed inset-0 z-40 md:hidden">
          <div className="absolute inset-0 bg-black/30" aria-hidden="true" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-64 bg-card shadow-xl">{sidebar}</aside>
        </div>
      )}

      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-30 flex items-center gap-3 border-b bg-card px-4 py-3 md:hidden">
          <button onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-label={open ? 'Close menu' : 'Open menu'} className="rounded-md p-1.5 hover:bg-accent">
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
          <p className="truncate text-sm font-semibold">{membership.orgName}</p>
        </header>
        <main className="mx-auto w-full max-w-6xl px-4 py-6 md:px-8 md:py-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
