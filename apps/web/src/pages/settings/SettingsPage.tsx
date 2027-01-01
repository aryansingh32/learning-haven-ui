import { NavLink, useLocation, useOutlet } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Bell, Globe, GraduationCap, Settings, ShieldCheck } from 'lucide-react';
import { PageHeader } from '@/components/shared';
import { usePageCms } from '@/hooks/usePageCms';
import { MOTION_DURATION, MOTION_EASE } from '@/lib/motion';
import { cn } from '@/lib/utils';

const SETTINGS_TABS = [
  { to: '/settings/account', label: 'Account & security', icon: ShieldCheck },
  { to: '/settings/college', label: 'College access', icon: GraduationCap },
  { to: '/settings/portfolio', label: 'Public portfolio', icon: Globe },
  { to: '/settings/notifications', label: 'Notifications', icon: Bell },
] as const;

export default function SettingsPage() {
  const location = useLocation();
  const outlet = useOutlet();
  const reduce = useReducedMotion();
  const { content: campusCms } = usePageCms('campus_and_settings', {
    settingsTitle: 'Settings',
  });

  return (
    <div className="mx-auto max-w-4xl space-y-6 pb-20 md:pb-10">
      <PageHeader
        tone="career"
        icon={<Settings className="h-5 w-5 text-primary" aria-hidden="true" />}
        title={campusCms.settingsTitle}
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
                'forge-press relative inline-flex min-h-11 shrink-0 items-center gap-2 px-4 text-sm font-semibold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-t-lg',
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
                  <motion.span
                    aria-hidden="true"
                    initial={reduce ? false : { opacity: 0, scaleX: 0.85 }}
                    animate={{ opacity: 1, scaleX: 1 }}
                    transition={{ duration: reduce ? 0 : MOTION_DURATION.micro, ease: MOTION_EASE.out }}
                    className="absolute inset-x-0 bottom-0 h-[2px] origin-center bg-primary rounded-full"
                  />
                )}
              </>
            )}
          </NavLink>
        ))}
      </nav>

      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={location.pathname}
          initial={reduce ? false : { opacity: 0, y: 5 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduce ? undefined : { opacity: 0, y: -3 }}
          transition={{ duration: reduce ? 0 : MOTION_DURATION.ui, ease: MOTION_EASE.out }}
          className="pt-1"
        >
          {outlet}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
