import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import {
    LayoutDashboard,
    Power,
    ShieldAlert,
    Server,
    Users,
    Code,
    BookOpen,
    FileText,
    GitBranch,
    Settings,
    LogOut,
    Shield,
    DollarSign,
    MessageSquare,
    Trophy,
    ChevronLeft,
    ChevronRight,
    BarChart3,
    CreditCard,
    ListTodo,
    Bot,
    Share2,
    Zap,
    Target,
    GraduationCap,
    LayoutTemplate,
    Activity,
    Ticket,
    TrendingUp,
    Wallet,
    Mail,
    ShieldCheck,
    FlaskConical,
    Map,
    Hammer,
    Briefcase,
    FileUp,
    ClipboardList,
    Layers,
    HelpCircle,
    X,
    Building2,
    Package,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { Button } from './ui/button';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from './ui/tooltip';

const categories = [
    {
        id: 'dashboard',
        label: 'Dashboard',
        icon: LayoutDashboard,
        basePaths: ['/analytics'],
        exactPaths: ['/'],
        items: [
            { name: 'Mission Control', href: '/', icon: Activity },
            { name: 'Analytics', href: '/analytics', icon: BarChart3 },
        ]
    },
    {
        id: 'learn',
        label: 'Learn',
        icon: BookOpen,
        basePaths: ['/courses', '/chapters', '/categories', '/roadmap-builder', '/catalog-builder', '/content-import'],
        exactPaths: [],
        items: [
            { name: 'Courses', href: '/courses', icon: GitBranch },
            { name: 'Chapters', href: '/chapters', icon: BookOpen },
            { name: 'Categories', href: '/categories', icon: FileText },
            { name: 'Visual Roadmap', href: '/roadmap-builder', icon: Map },
            { name: 'Landing Page CMS', href: '/catalog-builder', icon: LayoutTemplate },
            { name: 'Content Import', href: '/content-import', icon: FileUp },
        ]
    },
    {
        id: 'practice',
        label: 'Practice',
        icon: Code,
        basePaths: ['/problems', '/patterns', '/tasks'],
        exactPaths: [],
        items: [
            { name: 'Problems', href: '/problems', icon: Code },
            { name: 'Patterns', href: '/patterns', icon: Share2 },
            { name: 'Tasks', href: '/tasks', icon: ListTodo },
        ]
    },
    {
        id: 'build',
        label: 'Build',
        icon: Hammer,
        basePaths: ['/build-challenges'],
        exactPaths: [],
        items: [
            { name: 'Build Projects', href: '/build-challenges', icon: Code },
            { name: 'Challenge Users', href: '/build-challenges/users', icon: Users },
        ]
    },
    {
        id: 'test-series',
        label: 'Test Series',
        icon: ClipboardList,
        basePaths: ['/test-series'],
        exactPaths: [],
        items: [
            { name: 'Exam Categories', href: '/test-series/categories', icon: Layers },
            { name: 'Test Series', href: '/test-series', icon: ClipboardList },
            { name: 'Question Bank', href: '/test-series/questions', icon: HelpCircle },
        ]
    },
    {
        id: 'careers',
        label: 'Careers',
        icon: Briefcase,
        basePaths: ['/apprenticeship'],
        exactPaths: [],
        items: [
            { name: 'Overview', href: '/apprenticeship', icon: GraduationCap },
            { name: 'Programs', href: '/apprenticeship/programs', icon: FileText },
            { name: 'Submissions', href: '/apprenticeship/submissions', icon: Code },
            { name: 'Students', href: '/apprenticeship/students', icon: Users },
            { name: 'Analytics', href: '/apprenticeship/analytics', icon: BarChart3 },
            { name: 'Coupons', href: '/apprenticeship/coupons', icon: CreditCard },
            { name: 'Notifications', href: '/apprenticeship/notifications', icon: MessageSquare },
        ]
    },
    {
        id: 'colleges',
        label: 'Colleges',
        icon: Building2,
        basePaths: ['/colleges'],
        exactPaths: [],
        items: [
            { name: 'All colleges', href: '/colleges', icon: Building2 },
        ]
    },
    {
        id: 'people',
        label: 'Users',
        icon: Users,
        basePaths: ['/users', '/security', '/permissions', '/communications', '/referrals', '/feedback', '/certificates'],
        exactPaths: [],
        items: [
            { name: 'Users', href: '/users', icon: Users },
            { name: 'Security', href: '/security', icon: ShieldAlert },
            { name: 'Permissions', href: '/permissions', icon: ShieldCheck },
            { name: 'Communications', href: '/communications', icon: Mail },
            { name: 'Referrals', href: '/referrals', icon: Zap },
            { name: 'Feedback', href: '/feedback', icon: MessageSquare },
            { name: 'Certificates', href: '/certificates', icon: FileText },
        ]
    },
    {
        id: 'commerce',
        label: 'Commerce',
        icon: DollarSign,
        basePaths: ['/revenue', '/plans', '/bundles', '/coupons', '/withdrawals'],
        exactPaths: [],
        items: [
            { name: 'Revenue', href: '/revenue', icon: TrendingUp },
            { name: 'Plans', href: '/plans', icon: CreditCard },
            { name: 'Bundles', href: '/bundles', icon: Package },
            { name: 'Coupons', href: '/coupons', icon: Ticket },
            { name: 'Withdrawals', href: '/withdrawals', icon: Wallet },
        ]
    },
    {
        id: 'platform',
        label: 'Platform',
        icon: Settings,
        basePaths: ['/control-centre', '/operations', '/system-health', '/cms', '/page-cms', '/experiments', '/network', '/gamification', '/ai-config', '/leaderboard', '/settings', '/logs'],
        exactPaths: [],
        items: [
            { name: 'Control Centre', href: '/control-centre', icon: Power },
            { name: 'Operations', href: '/operations', icon: Server },
            { name: 'System Health', href: '/system-health', icon: Activity },
            { name: 'CMS & Appearance', href: '/cms', icon: LayoutTemplate },
            { name: 'Page CMS Studio', href: '/page-cms', icon: FileText },
            { name: 'Experiments', href: '/experiments', icon: FlaskConical },
            { name: 'Network Monitor', href: '/network', icon: Activity },
            { name: 'Gamification', href: '/gamification', icon: Target },
            { name: 'AI Config', href: '/ai-config', icon: Bot },
            { name: 'Leaderboard', href: '/leaderboard', icon: Trophy },
            { name: 'Settings', href: '/settings', icon: Settings },
            { name: 'Audit Logs', href: '/logs', icon: Shield },
        ]
    }
];

const STAGE_DOT_BY_CATEGORY: Record<string, string | null> = {
    dashboard: '#8FB4F5',
    learn: '#F2C14E',
    practice: '#E8954A',
    build: '#6B3FA0',
    'test-series': '#2A63BC',
    colleges: '#2A63BC',
    careers: '#A9D3EF',
    people: null,
    commerce: null,
    platform: null,
};

type SidebarProps = {
    mobileOpen?: boolean;
    onMobileClose?: () => void;
};

const Sidebar = ({ mobileOpen = false, onMobileClose }: SidebarProps) => {
    const location = useLocation();
    const { user, logout } = useAuth();
    const [collapsed, setCollapsed] = useState(true);
    const [hoverAutoMode, setHoverAutoMode] = useState(() => {
        try { return localStorage.getItem('forge_admin_nav_hover_auto') !== '0'; } catch { return true; }
    });
    const [hoverOpen, setHoverOpen] = useState(false);
    const [hoverCategoryId, setHoverCategoryId] = useState<string | null>(null);
    const hoverCloseTimerRef = useRef<number | null>(null);
    const longPressRef = useRef<number | null>(null);
    const longPressFiredRef = useRef(false);

    useEffect(() => {
        if (!mobileOpen || !onMobileClose) return;
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onMobileClose();
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [mobileOpen, onMobileClose]);

    // Auto-close hover drawer cleanly on route change
    useEffect(() => {
        setHoverOpen(false);
        setHoverCategoryId(null);
        if (onMobileClose) onMobileClose();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [location.pathname]);

    useEffect(() => {
        return () => {
            if (hoverCloseTimerRef.current) window.clearTimeout(hoverCloseTimerRef.current);
            if (longPressRef.current) window.clearTimeout(longPressRef.current);
        };
    }, []);

    const toggleHoverAutoMode = useCallback(() => {
        setHoverAutoMode((prev) => {
            const next = !prev;
            try { localStorage.setItem('forge_admin_nav_hover_auto', next ? '1' : '0'); } catch { /* ignore */ }
            if (!next) {
                setHoverOpen(false);
                toast.info('Hover-open & auto-close turned off for Admin sidebar.');
            } else {
                toast.info('Hover-open & auto-close turned on. Hold button to turn off.');
            }
            return next;
        });
    }, []);

    const startHoldToggle = () => {
        longPressFiredRef.current = false;
        if (longPressRef.current) window.clearTimeout(longPressRef.current);
        longPressRef.current = window.setTimeout(() => {
            longPressFiredRef.current = true;
            longPressRef.current = null;
            toggleHoverAutoMode();
        }, 500);
    };

    const cancelHoldToggle = () => {
        if (longPressRef.current) {
            window.clearTimeout(longPressRef.current);
            longPressRef.current = null;
        }
    };

    const handleToggleButtonClick = (nextCollapsed: boolean) => {
        if (longPressFiredRef.current) {
            longPressFiredRef.current = false;
            return;
        }
        setHoverOpen(false);
        setCollapsed(nextCollapsed);
    };

    // Determine active category based on URL
    const activeCategory = categories.find(cat =>
        cat.exactPaths.includes(location.pathname) ||
        cat.basePaths.some(path => location.pathname.startsWith(path))
    ) || categories[0];

    const displayedCategory = (hoverOpen && hoverCategoryId && categories.find((c) => c.id === hoverCategoryId)) || activeCategory;
    const isSecondaryOpen = !collapsed || hoverOpen || mobileOpen;

    const handleAsideEnter = () => {
        if (!hoverAutoMode) return;
        if (hoverCloseTimerRef.current) {
            window.clearTimeout(hoverCloseTimerRef.current);
            hoverCloseTimerRef.current = null;
        }
        setHoverOpen(true);
    };

    const handleAsideLeave = () => {
        if (!hoverAutoMode) return;
        if (hoverCloseTimerRef.current) window.clearTimeout(hoverCloseTimerRef.current);
        hoverCloseTimerRef.current = window.setTimeout(() => {
            setHoverOpen(false);
            setHoverCategoryId(null);
        }, 180);
    };

    return (
        <TooltipProvider delayDuration={0}>
            {/* Mobile backdrop */}
            {mobileOpen && (
                <div
                    className="fixed inset-0 z-30 bg-black/50 md:hidden"
                    onClick={onMobileClose}
                    aria-hidden
                />
            )}
            <aside
                onPointerEnter={handleAsideEnter}
                onPointerLeave={handleAsideLeave}
                className={cn(
                    "flex h-full transition-all duration-300 ease-in-out z-40",
                    "fixed inset-y-0 left-0 md:relative md:z-30",
                    mobileOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0",
                    collapsed ? "md:w-[84px]" : "md:w-[324px]",
                    "w-[324px]"
                )}
            >
                {/* Primary Sidebar (Icons only) */}
                <div className="w-[84px] shrink-0 h-full border-r border-border bg-card/90 backdrop-blur-xl flex flex-col items-center py-4 z-20 relative">
                    {/* Forge F Monogram Brand */}
                    <Link
                        to="/"
                        onClick={onMobileClose}
                        aria-label="Forge Admin home"
                        className="relative w-11 h-11 rounded-xl bg-test text-white border border-white/15 flex items-center justify-center mb-5 shadow-sm hover:opacity-95 overflow-hidden"
                    >
                        <span className="font-display font-extrabold text-lg leading-none">F</span>
                        <span aria-hidden className="forge-spectrum-hairline absolute bottom-0 inset-x-0" />
                    </Link>

                    {/* Primary Categories */}
                    <div className="flex-1 flex flex-col gap-2 w-full px-2 overflow-y-auto hide-scrollbar">
                        {categories.map((cat) => {
                            const Icon = cat.icon;
                            const isActive = activeCategory.id === cat.id;
                            const stageColor = STAGE_DOT_BY_CATEGORY[cat.id];

                            return (
                                <Tooltip key={cat.id}>
                                    <TooltipTrigger asChild>
                                        <Link
                                            to={cat.items[0].href}
                                            onPointerEnter={() => setHoverCategoryId(cat.id)}
                                            onClick={() => {
                                                setHoverOpen(false);
                                                if (onMobileClose) onMobileClose();
                                            }}
                                            className={cn(
                                                "relative w-full aspect-square flex flex-col items-center justify-center gap-1 rounded-xl transition-colors duration-150",
                                                isActive
                                                    ? "bg-primary text-primary-foreground shadow-sm"
                                                    : "text-muted-foreground hover:bg-accent hover:text-foreground"
                                            )}
                                        >
                                            {stageColor && !isActive && (
                                                <span
                                                    aria-hidden="true"
                                                    className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full"
                                                    style={{ backgroundColor: stageColor }}
                                                />
                                            )}
                                            <Icon className={cn("w-4.5 h-4.5", isActive ? "text-primary-foreground" : "")} />
                                            <span className={cn("text-[12px] font-medium leading-none truncate max-w-full px-1", isActive ? "text-primary-foreground font-semibold" : "text-muted-foreground")}>
                                                {cat.label}
                                            </span>
                                        </Link>
                                    </TooltipTrigger>
                                    <TooltipContent side="right" className="font-medium">
                                        {cat.label}
                                    </TooltipContent>
                                </Tooltip>
                            );
                        })}
                    </div>

                    {/* User Profile & Logout (Primary Sidebar) */}
                    <div className="mt-4 flex flex-col gap-2 w-full px-2 items-center">
                        <Tooltip>
                            <TooltipTrigger asChild>
                                <button
                                    type="button"
                                    aria-label={`${user?.full_name || 'Admin'} (${user?.role || 'admin'})`}
                                    className="w-11 h-11 rounded-xl bg-secondary border border-border flex items-center justify-center text-foreground text-sm font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                >
                                    {user?.full_name?.charAt(0)?.toUpperCase() || 'A'}
                                </button>
                            </TooltipTrigger>
                            <TooltipContent side="right">
                                <p className="font-medium">{user?.full_name || 'Admin'}</p>
                                <p className="text-xs text-muted-foreground">{user?.role}</p>
                            </TooltipContent>
                        </Tooltip>

                        <Tooltip>
                            <TooltipTrigger asChild>
                                <Button
                                    variant="ghost"
                                    size="icon"
                                    aria-label="Log out"
                                    className="w-11 h-11 rounded-xl text-destructive hover:bg-destructive/10 hover:text-destructive"
                                    onClick={logout}
                                >
                                    <LogOut className="w-4 h-4" />
                                </Button>
                            </TooltipTrigger>
                            <TooltipContent side="right" className="font-medium text-destructive">
                                Logout
                            </TooltipContent>
                        </Tooltip>
                    </div>
                </div>

                {/* Secondary Sidebar (Links for active or hovered category) */}
                <div
                    className={cn(
                        "h-full border-r border-border bg-card/95 backdrop-blur-md flex flex-col transition-all duration-200 absolute left-[84px] top-0 bottom-0 overflow-hidden shadow-xl",
                        isSecondaryOpen ? "w-[240px] opacity-100 pointer-events-auto" : "w-0 opacity-0 pointer-events-none"
                    )}
                >
                    <div className="h-16 border-b border-border flex items-center justify-between px-4 shrink-0">
                        <div className="flex items-center gap-2">
                            {STAGE_DOT_BY_CATEGORY[displayedCategory.id] ? (
                                <span
                                    aria-hidden="true"
                                    className="h-2.5 w-2.5 rounded-full shrink-0"
                                    style={{ backgroundColor: STAGE_DOT_BY_CATEGORY[displayedCategory.id]! }}
                                />
                            ) : (
                                <displayedCategory.icon className="w-4 h-4 text-primary" />
                            )}
                            <span className="font-display font-semibold tracking-tight text-sm text-foreground">{displayedCategory.label}</span>
                        </div>
                        <div className="flex items-center gap-1">
                            <Button
                                variant="ghost"
                                size="icon"
                                aria-label="Close navigation menu"
                                className="h-11 w-11 text-muted-foreground hover:text-foreground md:hidden"
                                onClick={onMobileClose}
                            >
                                <X className="w-4 h-4" />
                            </Button>
                            <Button
                                variant="ghost"
                                size="icon"
                                aria-label="Collapse sidebar (hold to toggle hover-open)"
                                title={`Click to collapse · Hold to turn hover-open & auto-close ${hoverAutoMode ? 'off' : 'on'}`}
                                className="hidden md:inline-flex relative h-7 w-7 text-muted-foreground hover:text-foreground"
                                onClick={() => handleToggleButtonClick(true)}
                                onPointerDown={startHoldToggle}
                                onPointerUp={cancelHoldToggle}
                                onPointerLeave={cancelHoldToggle}
                                onPointerCancel={cancelHoldToggle}
                            >
                                <ChevronLeft className="w-4 h-4" />
                                {hoverAutoMode && <span aria-hidden className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-primary" />}
                            </Button>
                        </div>
                    </div>

                    <nav className="flex-1 overflow-y-auto py-3 px-3 space-y-1">
                        {displayedCategory.items.map((item) => {
                            const Icon = item.icon;
                            const isActive = item.href === '/' 
                                ? location.pathname === '/' 
                                : location.pathname.startsWith(item.href);

                            return (
                                <Link
                                    key={item.href}
                                    to={item.href}
                                    onClick={() => {
                                        setHoverOpen(false);
                                        if (onMobileClose) onMobileClose();
                                    }}
                                    className={cn(
                                        "flex min-h-11 items-center gap-3 px-3 py-2 rounded-lg text-[13px] font-medium transition-all duration-200 group relative",
                                        isActive
                                            ? "text-primary bg-primary/10"
                                            : "text-muted-foreground hover:bg-accent/80 hover:text-foreground"
                                    )}
                                >
                                    {isActive && (
                                        <div className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-4 bg-primary rounded-r-full" />
                                    )}
                                    <Icon className={cn("w-4 h-4 shrink-0 transition-transform group-hover:scale-110", isActive && "text-primary")} />
                                    <span className="truncate">{item.name}</span>
                                </Link>
                            );
                        })}
                    </nav>
                </div>
                
                {/* Overlay Toggle Button (when collapsed and not hovered) */}
                {collapsed && !hoverOpen && (
                    <Button
                        variant="outline"
                        size="icon"
                        aria-label="Expand sidebar (hold to toggle hover-open)"
                        title={`Click to expand · Hold to turn hover-open & auto-close ${hoverAutoMode ? 'off' : 'on'}`}
                        className="hidden md:inline-flex absolute left-[72px] top-4 w-6 h-6 rounded-full bg-background shadow-md border-border/50 z-30"
                        onClick={() => handleToggleButtonClick(false)}
                        onPointerDown={startHoldToggle}
                        onPointerUp={cancelHoldToggle}
                        onPointerLeave={cancelHoldToggle}
                        onPointerCancel={cancelHoldToggle}
                    >
                        <ChevronRight className="w-3 h-3" />
                    </Button>
                )}
            </aside>
        </TooltipProvider>
    );
};

export default Sidebar;
