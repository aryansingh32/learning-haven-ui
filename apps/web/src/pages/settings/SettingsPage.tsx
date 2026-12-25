import { NavLink, Outlet } from 'react-router-dom';
import { Bell, Globe, Settings, ShieldCheck } from 'lucide-react';
import { PageHeader } from '@/components/shared';
import { cn } from '@/lib/utils';

const SETTINGS_TABS = [
  { to: '/settings/account', label: 'Account & security', icon: ShieldCheck },
  { to: '/settings/portfolio', label: 'Public portfolio', icon: Globe },
  { to: '/settings/notifications', label: 'Notifications', icon: Bell },
] as const;

export default function SettingsPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-6 pb-20 md:pb-10">
      <PageHeader
        tone="career"
        icon={<Settings className="h-5 w-5 text-primary" aria-hidden="true" />}
        title="Settings"
        description="Manage your account security, public portfolio, and notification preferences in one place."
      />

      <nav
        aria-label="Settings sections"
        className="flex items-center gap-1 overflow-x-auto hide-scrollbar border-b border-border"
      >
        {SETTINGS_TABS.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              cn(
                'relative inline-flex min-h-11 shrink-0 items-center gap-2 px-4 text-sm font-semibold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-t-lg',
                isActive
                  ? 'text-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              )
            }
          >
            {({ isActive }) => (
              <>
                <Icon className={cn('h-4 w-4 shrink-0', isActive ? 'text-primary' : 'text-muted-foreground')} aria-hidden="true" />
                <span>{label}</span>
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-[2px] bg-primary rounded-full"
                  />
                )}
              </>
            )}
          </NavLink>
        ))}
      </nav>

      <div className="pt-1">
        <Outlet />
      </div>
    </div>
  );
}
