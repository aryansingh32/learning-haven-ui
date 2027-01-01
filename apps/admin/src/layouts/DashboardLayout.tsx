import { useState } from 'react';
import { Outlet, matchPath, useLocation } from 'react-router-dom';
import Sidebar from '@/components/Sidebar';
import { useAuth } from '@/context/AuthContext';
import { Menu } from 'lucide-react';
import { Button } from '@/components/ui/button';

const pageNames: Record<string, string> = {
    '/': 'Dashboard',
    '/analytics': 'Analytics',
    '/users': 'User Management',
    '/users/:id': 'User Detail',
    '/colleges': 'Colleges',
    '/colleges/:id': 'College Detail',
    '/problems': 'Problem Management',
    '/problems/new': 'New Problem',
    '/problems/:id': 'Edit Problem',
    '/categories': 'Categories',
    '/patterns': 'Patterns',
    '/courses': 'Courses',
    '/roadmap-builder': 'Visual Roadmap Builder',
    '/catalog-builder': 'Landing Page CMS',
    '/chapters': 'Learn Chapters',
    '/tasks': 'Task Assignment',
    '/content-import': 'Content Import',
    '/build-challenges': 'Build Challenges',
    '/build-challenges/users': 'Challenge Users',
    '/feedback': 'Feedback',
    '/referrals': 'Referrals',
    '/certificates': 'Certificates',
    '/permissions': 'Permissions',
    '/communications': 'Communications',
    '/plans': 'Subscription Plans',
    '/bundles': 'Bundles',
    '/coupons': 'Coupons',
    '/revenue': 'Revenue',
    '/withdrawals': 'Withdrawals',
    '/apprenticeship': 'Apprenticeship Platform',
    '/apprenticeship/programs': 'Programs',
    '/apprenticeship/programs/new': 'Create Program',
    '/apprenticeship/programs/:id/edit': 'Edit Program',
    '/apprenticeship/programs/:id/projects/new': 'Create Project',
    '/apprenticeship/programs/:id/projects/:projectId/edit': 'Edit Project',
    '/apprenticeship/submissions': 'Submissions',
    '/apprenticeship/students': 'Students',
    '/apprenticeship/students/:userId': 'Student Detail',
    '/apprenticeship/analytics': 'Apprenticeship Analytics',
    '/apprenticeship/coupons': 'Apprenticeship Coupons',
    '/apprenticeship/notifications': 'Apprenticeship Notifications',
    '/leaderboard': 'Leaderboard Config',
    '/gamification': 'Gamification Settings',
    '/ai-config': 'AI Configuration',
    '/control-centre': 'Control Centre',
    '/operations': 'Operations',
    '/system-health': 'System Health',
    '/experiments': 'Experiments',
    '/security': 'Security',
    '/settings': 'System Settings',
    '/logs': 'Audit Logs',
    '/cms': 'CMS & Appearance',
    '/page-cms': 'Per-Page CMS Studio',
    '/network': 'Network Monitoring',
    '/test-series/categories': 'Exam Categories',
    '/test-series': 'Test Series',
    '/test-series/questions': 'Question Bank',
    '/test-series/:seriesId/tests': 'Series Tests',
    '/test-series/tests/:testId/builder': 'Test Builder',
};

const dynamicPagePatterns = Object.entries(pageNames).filter(([path]) => path.includes(':'));

const DashboardLayout = () => {
    const { user } = useAuth();
    const location = useLocation();
    const [mobileNavOpen, setMobileNavOpen] = useState(false);

    const getPageName = () => {
        const exact = pageNames[location.pathname];
        if (exact) return exact;
        for (const [pattern, name] of dynamicPagePatterns) {
            if (matchPath({ path: pattern, end: true }, location.pathname)) return name;
        }
        return 'Forge Admin';
    };

    return (
        <div className="flex h-screen bg-background">
            <Sidebar mobileOpen={mobileNavOpen} onMobileClose={() => setMobileNavOpen(false)} />
            <div className="flex-1 flex flex-col overflow-hidden min-w-0">
                <div aria-hidden="true" className="forge-spectrum-hairline w-full shrink-0" />
                {/* Header */}
                <header className="h-[62px] border-b border-border bg-card/60 backdrop-blur-xl flex items-center justify-between px-4 md:px-6 shrink-0 z-10">
                    <div className="flex items-center gap-3 md:gap-4 min-w-0">
                        <Button
                            variant="ghost"
                            size="icon"
                            className="h-10 w-10 shrink-0 md:hidden"
                            aria-label="Open navigation menu"
                            onClick={() => setMobileNavOpen(true)}
                        >
                            <Menu className="h-5 w-5" />
                        </Button>
                        <div className="min-w-0 flex items-center gap-2.5">
                            <span className="hidden sm:inline-block text-xs font-medium text-muted-foreground">Forge Admin</span>
                            <span className="hidden sm:inline-block text-muted-foreground/50">/</span>
                            <h1 className="font-display text-base font-semibold tracking-tight truncate text-foreground">{getPageName()}</h1>
                        </div>
                    </div>
                    <div className="flex items-center gap-3">
                        <span className="hidden sm:inline text-xs text-muted-foreground truncate max-w-[200px]">
                            {user?.full_name || 'Admin'}
                        </span>
                        <div
                            className="w-8 h-8 rounded-full bg-secondary border border-border flex items-center justify-center text-foreground text-xs font-bold"
                            aria-label={user?.full_name || 'Admin'}
                            title={user?.full_name || 'Admin'}
                        >
                            {user?.full_name?.charAt(0)?.toUpperCase() || 'A'}
                        </div>
                    </div>
                </header>

                {/* Main content */}
                <main className="flex-1 overflow-y-auto overflow-x-hidden p-4 md:p-6">
                    <div className="page-enter">
                        <Outlet />
                    </div>
                </main>
            </div>
        </div>
    );
};

export default DashboardLayout;
