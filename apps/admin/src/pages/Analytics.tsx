import { useQuery } from '@tanstack/react-query';
import { adminService } from '../services/admin.service';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Loader2, TrendingUp, Users, Code, BarChart3, AlertCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';

const Analytics = () => {
    const { data, isLoading, isError, refetch, isFetching } = useQuery({
        queryKey: ['analytics'],
        queryFn: adminService.getAnalytics,
    });

    if (isLoading) {
        return (
            <div className="space-y-6">
                <div>
                    <h2 className="text-3xl font-bold tracking-tight">Analytics</h2>
                    <p className="text-muted-foreground mt-1">Detailed platform reports and insights</p>
                </div>
                <div className="flex justify-center py-20">
                    <Loader2 className="h-8 w-8 animate-spin text-primary" />
                </div>
            </div>
        );
    }

    if (isError && !data) {
        return (
            <div className="space-y-6">
                <div>
                    <h2 className="text-3xl font-bold tracking-tight">Analytics</h2>
                    <p className="text-muted-foreground mt-1">Detailed platform reports and insights</p>
                </div>
                <Card className="border-destructive/30 bg-destructive/5">
                    <CardContent className="p-8 text-center space-y-3" role="alert">
                        <AlertCircle className="h-7 w-7 text-destructive mx-auto" />
                        <p className="text-sm font-medium">We couldn&apos;t load platform analytics.</p>
                        <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
                            Try again
                        </Button>
                    </CardContent>
                </Card>
            </div>
        );
    }

    const report = data || {};

    return (
        <div className="space-y-6">
            <div>
                <h2 className="text-3xl font-bold tracking-tight">Analytics</h2>
                <p className="text-muted-foreground mt-1">Detailed platform reports and insights</p>
            </div>

            {/* Summary Cards */}
            <div className="grid gap-4 md:grid-cols-3">
                <Card className="border-0 shadow-md animate-fade-in">
                    <CardContent className="p-6">
                        <div className="flex items-center gap-4">
                            <div className="w-10 h-10 rounded-lg gradient-primary flex items-center justify-center">
                                <Users className="w-5 h-5 text-white" />
                            </div>
                            <div>
                                <p className="text-sm text-muted-foreground">New users (7 days)</p>
                                <p className="text-2xl font-bold">{report.growth?.new_users_7d ?? 0}</p>
                            </div>
                        </div>
                    </CardContent>
                </Card>
                <Card className="border-0 shadow-md animate-fade-in" style={{ animationDelay: '100ms' }}>
                    <CardContent className="p-6">
                        <div className="flex items-center gap-4">
                            <div className="w-10 h-10 rounded-lg gradient-success flex items-center justify-center">
                                <Code className="w-5 h-5 text-white" />
                            </div>
                            <div>
                                <p className="text-sm text-muted-foreground">Total Submissions</p>
                                <p className="text-2xl font-bold">{report.engagement?.total_submissions ?? 0}</p>
                            </div>
                        </div>
                    </CardContent>
                </Card>
                <Card className="border-0 shadow-md animate-fade-in" style={{ animationDelay: '200ms' }}>
                    <CardContent className="p-6">
                        <div className="flex items-center gap-4">
                            <div className="w-10 h-10 rounded-lg gradient-warning flex items-center justify-center">
                                <TrendingUp className="w-5 h-5 text-white" />
                            </div>
                            <div>
                                <p className="text-sm text-muted-foreground">Monthly active solvers</p>
                                <p className="text-2xl font-bold">{report.active_users?.mau ?? 0}</p>
                            </div>
                        </div>
                    </CardContent>
                </Card>
            </div>

            {/* Detailed Report */}
            <div className="grid gap-4 md:grid-cols-2">
                <Card className="border-0 shadow-md animate-fade-in" style={{ animationDelay: '300ms' }}>
                    <CardHeader>
                        <CardTitle className="text-base flex items-center gap-2">
                            <BarChart3 className="w-4 h-4 text-primary" />
                            Difficulty Breakdown
                        </CardTitle>
                    </CardHeader>
                    <CardContent>
                        <div className="space-y-4">
                            {[
                                { label: 'Easy', value: report.problems?.easy ?? 0, color: 'bg-emerald-500' },
                                { label: 'Medium', value: report.problems?.medium ?? 0, color: 'bg-amber-500' },
                                { label: 'Hard', value: report.problems?.hard ?? 0, color: 'bg-destructive' },
                            ].map((d, _, all) => {
                                const total = all.reduce((sum, x) => sum + x.value, 0);
                                return { ...d, pct: total ? Math.round((d.value / total) * 100) : 0 };
                            }).map((d) => (
                                <div key={d.label} className="space-y-1.5">
                                    <div className="flex justify-between text-sm">
                                        <span className="text-muted-foreground">{d.label}</span>
                                        <span className="font-medium">{d.value} ({d.pct}%)</span>
                                    </div>
                                    <div className="h-2 bg-muted rounded-full overflow-hidden">
                                        <div className={`h-full ${d.color} rounded-full transition-all duration-700`}
                                            style={{ width: `${d.pct}%` }}
                                        />
                                    </div>
                                </div>
                            ))}
                        </div>
                    </CardContent>
                </Card>

                <Card className="border-0 shadow-md animate-fade-in" style={{ animationDelay: '400ms' }}>
                    <CardHeader>
                        <CardTitle className="text-base flex items-center gap-2">
                            <TrendingUp className="w-4 h-4 text-primary" />
                            Problems by category
                        </CardTitle>
                    </CardHeader>
                    <CardContent>
                        <div className="space-y-3">
                            {(report.categories ?? []).length > 0 ? (
                                (report.categories ?? []).slice(0, 6).map((cat: any, i: number) => (
                                    <div key={i} className="flex items-center justify-between p-2 rounded-lg hover:bg-accent/50 transition-colors">
                                        <span className="text-sm">{cat.name ?? cat.category_name ?? `Category ${i + 1}`}</span>
                                        <span className="text-sm font-semibold">{cat.count ?? cat.problems_count ?? 0}</span>
                                    </div>
                                ))
                            ) : (
                                <p className="text-sm text-muted-foreground text-center py-4">No category data available</p>
                            )}
                        </div>
                    </CardContent>
                </Card>
            </div>
        </div>
    );
};

export default Analytics;
