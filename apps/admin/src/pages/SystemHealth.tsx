import { useQuery } from '@tanstack/react-query';
import api from '../services/api';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Activity, Server, Database, AlertCircle, RefreshCw, CheckCircle2, Loader2 } from 'lucide-react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';

export default function SystemHealth() {
    const { data: healthData, isLoading, isError, isFetching, refetch } = useQuery({
        queryKey: ['admin-health'],
        queryFn: async () => {
            const res = await api.get('/admin/health');
            return res.data;
        },
        refetchInterval: 30000, // auto refresh every 30s
    });

    const status = healthData?.status;
    const isRefreshing = isFetching;

    const handleRefresh = () => {
        void refetch();
    };

    const statusBadge = () => {
        if (isLoading && !healthData) {
            return <Badge variant="outline" className="bg-muted text-muted-foreground border-border">Checking status…</Badge>;
        }
        if (isError && !healthData) {
            return <Badge variant="outline" className="bg-destructive/15 text-red-300 border-destructive/30">Status Unavailable</Badge>;
        }
        if (status === 'operational') {
            return <Badge variant="outline" className="bg-emerald-500/15 text-emerald-300 border-emerald-500/30">All Systems Operational</Badge>;
        }
        return <Badge variant="outline" className="bg-amber-500/15 text-amber-300 border-amber-500/30">Degraded Performance</Badge>;
    };

    return (
        <div className="space-y-6 max-w-6xl">
            <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                    <h2 className="text-3xl font-bold tracking-tight">System Health Monitor</h2>
                    <p className="text-muted-foreground mt-1">Live error tracking, API response times, and service status.</p>
                </div>
                <div className="flex items-center gap-3">
                    {statusBadge()}
                    <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label="Refresh system health"
                        onClick={handleRefresh}
                        disabled={isRefreshing}
                        className="h-9 w-9"
                    >
                        <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin text-primary' : 'text-muted-foreground'}`} />
                    </Button>
                </div>
            </div>

            {isError && (
                <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-red-200">
                    <span className="flex items-center gap-2">
                        <AlertCircle className="h-4 w-4 shrink-0" />
                        {healthData ? 'Could not refresh live health metrics. Showing last known data.' : 'System health telemetry is currently unavailable.'}
                    </span>
                    <Button size="sm" variant="outline" disabled={isRefreshing} onClick={handleRefresh}>
                        {isRefreshing ? 'Retrying…' : 'Retry'}
                    </Button>
                </div>
            )}

            {/* Service Status Cards */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                {isLoading && !healthData && (
                    <Card className="md:col-span-4 border-0 shadow-sm">
                        <CardContent className="p-6 flex items-center justify-center gap-2 text-sm text-muted-foreground">
                            <Loader2 className="w-4 h-4 animate-spin" /> Loading service status…
                        </CardContent>
                    </Card>
                )}
                {(healthData?.services || []).map((service: any) => (
                    <Card key={service.name} className="border-0 shadow-sm">
                        <CardContent className="p-4 flex items-start gap-4">
                            <div className={`p-3 rounded-full ${service.status === 'operational' ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30' : 'bg-amber-500/15 text-amber-300 border border-amber-500/30'}`}>
                                {service.name.includes('Database') ? <Database className="w-5 h-5" /> : service.name.includes('Redis') ? <Activity className="w-5 h-5" /> : <Server className="w-5 h-5" />}
                            </div>
                            <div className="flex-1 min-w-0">
                                <div className="flex items-center justify-between gap-2">
                                    <p className="font-semibold text-sm truncate">{service.name}</p>
                                    {service.status === 'operational' ? (
                                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                                    ) : (
                                        <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
                                    )}
                                </div>
                                <div className="flex items-center gap-3 mt-2 text-xs text-muted-foreground tabular-nums">
                                    <span>{service.uptime} uptime</span>
                                    <span>•</span>
                                    <span>{service.ping}</span>
                                </div>
                            </div>
                        </CardContent>
                    </Card>
                ))}
            </div>

            {/* Charts & Logs */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <Card className="lg:col-span-2 border-0 shadow-md">
                    <CardHeader>
                        <CardTitle className="text-base">API Response Times (Last 24h)</CardTitle>
                        <CardDescription>Average latency across microservices</CardDescription>
                    </CardHeader>
                    <CardContent>
                        <div className="h-[300px] w-full">
                            {isLoading && !healthData ? (
                                <div className="flex items-center justify-center h-full"><Loader2 className="w-8 h-8 animate-spin text-muted-foreground" /></div>
                            ) : isError && !healthData ? (
                                <div className="flex flex-col items-center justify-center h-full gap-3 text-sm text-muted-foreground">
                                    <AlertCircle className="w-6 h-6 text-red-300" />
                                    <p>Latency metrics unavailable.</p>
                                </div>
                            ) : (
                            <ResponsiveContainer width="100%" height="100%">
                                <LineChart data={healthData?.responseTimes || []} margin={{ top: 5, right: 5, left: -20, bottom: 0 }}>
                                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(216 34% 17%)" />
                                    <XAxis dataKey="time" axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: 'hsl(218 11% 65%)' }} />
                                    <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: 'hsl(218 11% 65%)' }} />
                                    <Tooltip
                                        contentStyle={{
                                            backgroundColor: 'hsl(225 45% 8%)',
                                            border: '1px solid hsl(216 34% 17%)',
                                            borderRadius: '8px',
                                            color: 'hsl(213 31% 91%)',
                                            boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.35)',
                                        }}
                                        labelStyle={{ color: 'hsl(218 11% 65%)' }}
                                    />
                                    <Line type="monotone" dataKey="api" name="Core API" stroke="var(--color-primary)" strokeWidth={2} dot={false} />
                                    <Line type="monotone" dataKey="db" name="Database" stroke="var(--color-success)" strokeWidth={2} dot={false} />
                                    <Line type="monotone" dataKey="auth" name="Auth" stroke="var(--color-career)" strokeWidth={2} dot={false} />
                                </LineChart>
                            </ResponsiveContainer>
                            )}
                        </div>
                    </CardContent>
                </Card>

                <Card className="border-0 shadow-md">
                    <CardHeader>
                        <CardTitle className="text-base">Recent Errors</CardTitle>
                        <CardDescription>Live error tracking stream</CardDescription>
                    </CardHeader>
                    <CardContent>
                        <div className="space-y-4">
                            {isError && !healthData && (
                                <p className="text-sm text-muted-foreground text-center py-4">Error stream unavailable.</p>
                            )}
                            {!isError && !healthData?.errors?.length && !isLoading && (
                                <p className="text-sm text-muted-foreground text-center py-4">No recent errors detected.</p>
                            )}
                            {(healthData?.errors || []).map((error: any) => (
                                <div key={error.id} className="p-3 rounded-lg border bg-muted/20">
                                    <div className="flex items-center justify-between mb-1">
                                        <Badge
                                            variant={error.level === 'critical' ? 'destructive' : 'outline'}
                                            className={error.level === 'warning' ? 'bg-amber-500/15 text-amber-300 border-amber-500/30' : ''}
                                        >
                                            {error.service}
                                        </Badge>
                                        <span className="text-[10px] text-muted-foreground tabular-nums">{error.time}</span>
                                    </div>
                                    <p className="text-sm font-medium mt-2">{error.message}</p>
                                </div>
                            ))}
                        </div>
                    </CardContent>
                </Card>
            </div>
        </div>
    );
}
