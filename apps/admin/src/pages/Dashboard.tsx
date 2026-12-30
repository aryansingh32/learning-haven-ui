import { useQuery } from '@tanstack/react-query';
import { adminService } from '../services/admin.service';
import api from '../services/api';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Users, CreditCard, Zap, ArrowUpRight, ArrowDownRight,
  Crown, DollarSign, RefreshCw, AlertTriangle, Bot, Rocket, Target,
  Eye, BookOpen, Shield, Wallet
} from 'lucide-react';
import { Link } from 'react-router-dom';

const KpiCell = ({ title, value, icon: Icon, trend, trendUp, toneColor, link }: {
    title: string;
    value: string | number;
    icon: any;
    trend?: string;
    trendUp?: boolean;
    toneColor: string;
    link?: string;
}) => {
    const body = (
        <div className="p-5 flex items-start justify-between gap-3 h-full">
            <div className="space-y-1.5 min-w-0">
                <div className="flex items-center gap-2">
                    <span aria-hidden className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: toneColor }} />
                    <p className="text-xs font-medium text-muted-foreground">{title}</p>
                </div>
                <p className="text-2xl font-bold tracking-tight tabular-nums text-foreground">{value}</p>
                {trend && (
                    <div className={`flex items-center gap-1 text-xs font-medium ${trendUp ? 'text-emerald-400' : 'text-red-400'}`}>
                        {trendUp ? <ArrowUpRight className="w-3 h-3" /> : <ArrowDownRight className="w-3 h-3" />}
                        {trend}
                    </div>
                )}
            </div>
            <div className="w-9 h-9 rounded-lg bg-secondary border border-border flex items-center justify-center shrink-0 text-muted-foreground">
                <Icon className="w-4 h-4" />
            </div>
        </div>
    );
    return link ? (
        <Link to={link} className="block hover:bg-accent/35 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            {body}
        </Link>
    ) : body;
};

const SkeletonStrip = () => (
    <div className="rounded-xl border border-border bg-card grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 lg:divide-x divide-border">
        {[...Array(4)].map((_, i) => (
            <div key={i} className="p-5 flex items-start justify-between">
                <div className="space-y-3">
                    <div className="skeleton h-3 w-20" />
                    <div className="skeleton h-7 w-16" />
                    <div className="skeleton h-3 w-24" />
                </div>
                <div className="skeleton w-9 h-9 rounded-lg" />
            </div>
        ))}
    </div>
);

const Dashboard = () => {
    const { data, isLoading, error, refetch, isRefetching } = useQuery({
        queryKey: ['dashboard'],
        queryFn: adminService.getDashboard,
        refetchInterval: 30_000,
    });

    const { data: healthData, isLoading: healthLoading, isError: healthError } = useQuery({
        queryKey: ['admin-health'],
        queryFn: async () => (await api.get('/admin/health')).data,
        refetchInterval: 30_000,
    });

    if (isLoading) {
        return (
            <div className="space-y-6">
                <div>
                    <h2 className="font-display text-3xl font-bold tracking-tight">Mission Control</h2>
                    <p className="text-muted-foreground mt-1">Platform overview and real-time metrics</p>
                </div>
                <SkeletonStrip />
                <SkeletonStrip />
            </div>
        );
    }

    const s = data || {} as any;
    const totalUsers = s.total_users ?? s.totalUsers ?? 0;
    const activeToday = s.active_today ?? s.activeToday ?? 0;
    const userGrowthPct: number | null = s.user_growth_pct ?? null;
    const revenueGrowthPct: number | null = s.revenue_growth_pct ?? null;
    const newUsersToday: number = s.new_users_today ?? 0;

    const growthTrend = userGrowthPct !== null
        ? `${userGrowthPct >= 0 ? '+' : ''}${userGrowthPct.toFixed(1)}% vs last month`
        : undefined;
    const revenueTrend = revenueGrowthPct !== null
        ? `${revenueGrowthPct >= 0 ? '+' : ''}${revenueGrowthPct.toFixed(1)}% vs last month`
        : undefined;

    const apiStatus = healthLoading && !healthData
        ? { label: 'Checking…', className: 'bg-muted text-muted-foreground border-border' }
        : healthError || !healthData?.status
            ? { label: 'Unavailable', className: 'bg-destructive/15 text-red-300 border-destructive/30' }
            : healthData.status === 'operational'
                ? { label: 'Operational', className: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' }
                : { label: 'Degraded', className: 'bg-amber-500/15 text-amber-300 border-amber-500/30' };

    return (
        <div className="space-y-6">
            {/* Header */}
            <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                    <h2 className="font-display text-3xl font-bold tracking-tight">Mission Control</h2>
                    <p className="text-muted-foreground mt-1">Platform overview and real-time metrics</p>
                </div>
                <Button
                    type="button"
                    variant="outline"
                    onClick={() => refetch()}
                    disabled={isRefetching}
                >
                    <RefreshCw className={`mr-2 w-4 h-4 ${isRefetching ? 'animate-spin' : ''}`} />
                    Refresh
                </Button>
            </div>

            {/* Primary KPI Telemetry Band */}
            <div className="rounded-xl border border-border bg-card overflow-hidden grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 lg:divide-x divide-border">
                <KpiCell title="Total users" value={totalUsers} icon={Users} trend={growthTrend} trendUp={(userGrowthPct ?? 0) >= 0} toneColor="#8FB4F5" link="/users" />
                <KpiCell title="Active today" value={activeToday} icon={Zap} trend={newUsersToday > 0 ? `+${newUsersToday} new today` : undefined} trendUp toneColor="#E8954A" />
                <KpiCell title="Revenue (month)" value={`₹${s.monthly_revenue ?? 0}`} icon={DollarSign} trend={revenueTrend} trendUp={(revenueGrowthPct ?? 0) >= 0} toneColor="#6FD3A8" link="/revenue" />
                <KpiCell title="Premium users" value={s.premium_users ?? 0} icon={Crown} toneColor="#F2C14E" link="/plans" />
            </div>

            {/* Secondary KPI Strip */}
            <div className="rounded-xl border border-border bg-card/60 overflow-hidden grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 lg:divide-x divide-border">
                <KpiCell title="Active subscriptions" value={s.active_subscriptions ?? 0} icon={CreditCard} toneColor="#6B3FA0" link="/plans" />
                <KpiCell title="Retention rate" value={`${s.retention_rate ?? s.completion_rate ?? 0}%`} icon={Target} toneColor="#2A63BC" link="/analytics" />
                <KpiCell title="Course completion" value={`${s.course_completion_rate ?? s.completion_rate ?? 0}%`} icon={BookOpen} toneColor="#F2C14E" />
                <KpiCell title="AI queries today" value={s.ai_queries_today ?? 0} icon={Bot} toneColor="#A9D3EF" link="/ai-config" />
            </div>

            {/* Detail Cards Row */}
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {/* Revenue Overview */}
                <Card>
                    <CardHeader className="pb-3 border-b border-border/70">
                        <CardTitle className="text-base flex items-center gap-2">
                            <span aria-hidden className="h-2 w-2 rounded-full bg-success" />
                            Revenue Overview
                        </CardTitle>
                    </CardHeader>
                    <CardContent className="pt-4">
                        <div className="divide-y divide-border/60">
                            {[
                                { label: 'Monthly revenue', value: `₹${s.monthly_revenue ?? 0}`, color: 'bg-emerald-500' },
                                { label: 'Active subscriptions', value: s.active_subscriptions ?? 0, color: 'bg-primary' },
                                { label: 'Avg. XP per user', value: s.avg_xp ?? 0, color: 'bg-learn' },
                                { label: 'Referral payouts', value: `₹${s.referral_payouts ?? 0}`, color: 'bg-practise' },
                            ].map((metric) => (
                                <div key={metric.label} className="flex items-center justify-between py-2.5 first:pt-0 last:pb-0">
                                    <div className="flex items-center gap-3">
                                        <div className={`w-2 h-2 rounded-full ${metric.color}`} />
                                        <span className="text-sm text-muted-foreground">{metric.label}</span>
                                    </div>
                                    <span className="text-sm font-semibold tabular-nums">{metric.value}</span>
                                </div>
                            ))}
                        </div>
                    </CardContent>
                </Card>

                {/* System Health */}
                <Card>
                    <CardHeader className="pb-3 border-b border-border/70">
                        <CardTitle className="text-base flex items-center gap-2">
                            <Shield className="w-4 h-4 text-primary" />
                            System Health
                        </CardTitle>
                    </CardHeader>
                    <CardContent className="pt-4">
                        <div className="divide-y divide-border/60">
                            <div className="flex items-center justify-between py-2.5 pt-0">
                                <span className="text-sm text-muted-foreground">API status</span>
                                <Badge variant="outline" className={`text-xs ${apiStatus.className}`}>{apiStatus.label}</Badge>
                            </div>
                            {[
                                {
                                    label: 'Payment gateway',
                                    value: (s.failed_payments ?? 0) > 0 ? `${s.failed_payments} failures` : 'Healthy',
                                    className: (s.failed_payments ?? 0) > 0
                                        ? 'bg-destructive/15 text-red-300 border-destructive/30'
                                        : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
                                },
                                {
                                    label: 'Flagged referrals',
                                    value: s.flagged_referrals ?? 0,
                                    className: (s.flagged_referrals ?? 0) > 0
                                        ? 'bg-destructive/15 text-red-300 border-destructive/30'
                                        : 'bg-muted text-muted-foreground border-border',
                                },
                                {
                                    label: 'Pending feedback',
                                    value: s.pending_feedback ?? 0,
                                    className: 'bg-muted text-muted-foreground border-border',
                                },
                            ].map((item) => (
                                <div key={item.label} className="flex items-center justify-between py-2.5 last:pb-0">
                                    <span className="text-sm text-muted-foreground">{item.label}</span>
                                    <Badge variant="outline" className={`text-xs tabular-nums ${item.className}`}>{item.value}</Badge>
                                </div>
                            ))}
                        </div>
                    </CardContent>
                </Card>

                {/* Quick Actions */}
                <Card>
                    <CardHeader className="pb-3 border-b border-border/70">
                        <CardTitle className="text-base flex items-center gap-2">
                            <Rocket className="w-4 h-4 text-primary" />
                            Quick Actions
                        </CardTitle>
                    </CardHeader>
                    <CardContent className="pt-3">
                        <div className="space-y-1">
                            {[
                                { label: 'Pending Withdrawals', value: s.pending_withdrawals ?? 0, href: '/withdrawals', icon: Wallet },
                                { label: 'New Users (Today)', value: s.new_users_today ?? activeToday, href: '/users', icon: Users },
                                { label: 'Flagged Referrals', value: s.flagged_referrals ?? 0, href: '/referrals', icon: AlertTriangle },
                                { label: 'Pending Feedback', value: s.pending_feedback ?? 0, href: '/feedback', icon: Eye },
                            ].map((item) => {
                                const Icon = item.icon;
                                return (
                                    <Link key={item.label} to={item.href} className="flex items-center justify-between p-2.5 rounded-lg hover:bg-accent/50 transition-colors group">
                                        <div className="flex items-center gap-2.5">
                                            <Icon className="w-3.5 h-3.5 text-muted-foreground" />
                                            <span className="text-sm text-muted-foreground group-hover:text-foreground transition-colors">{item.label}</span>
                                        </div>
                                        <div className="flex items-center gap-1.5">
                                            <span className="text-sm font-semibold tabular-nums">{item.value}</span>
                                            <ArrowUpRight className="w-3 h-3 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity" />
                                        </div>
                                    </Link>
                                );
                            })}
                        </div>
                    </CardContent>
                </Card>
            </div>

            {error && (
                <Card className="border-destructive/50 bg-destructive/10">
                    <CardContent className="p-4 flex flex-wrap items-center justify-between gap-3">
                        <p role="alert" className="text-sm text-red-200 flex items-center gap-2">
                            <AlertTriangle className="w-4 h-4 shrink-0" />
                            Failed to load dashboard data. The backend may be unavailable.
                        </p>
                        <Button size="sm" variant="outline" onClick={() => void refetch()} disabled={isRefetching}>
                            {isRefetching ? 'Retrying…' : 'Retry'}
                        </Button>
                    </CardContent>
                </Card>
            )}
        </div>
    );
};

export default Dashboard;
