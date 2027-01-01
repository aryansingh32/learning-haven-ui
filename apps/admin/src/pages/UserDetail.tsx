import { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { usersService } from '../services/users.service';
import api from '../services/api';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { UserDevices } from '../features/security/UserDevices';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
    Loader2, ArrowLeft, ShieldAlert, Activity, CreditCard, Laptop, AlertCircle,
    Bot, Clock, AlertTriangle, ShieldCheck, Mail, Calendar, Zap, Crown, Award
} from 'lucide-react';
import { toast } from 'sonner';

function relativeTime(ts?: string | null): string {
    if (!ts || ts.startsWith('1970') || new Date(ts).getFullYear() < 2000) return 'Never';
    const diff = Date.now() - new Date(ts).getTime();
    if (diff < 60_000) return 'Just now';
    if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
    if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`;
    const days = Math.floor(diff / 86_400_000);
    if (days < 30) return `${days}d ago`;
    return new Date(ts).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: '2-digit' });
}

const PLAN_COLORS: Record<string, string> = {
    free: 'bg-muted text-muted-foreground border-border',
    basic: 'bg-blue-500/15 text-blue-300 border-blue-500/30',
    pro: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    ultra: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
};

const UserDetail = () => {
    const { id } = useParams<{ id: string }>();
    const navigate = useNavigate();
    const queryClient = useQueryClient();

    // Admin override form state
    const [xpDelta, setXpDelta] = useState('');
    const [xpReason, setXpReason] = useState('');
    const [newPlan, setNewPlan] = useState('');
    const [planReason, setPlanReason] = useState('');
    const [certTopic, setCertTopic] = useState('');
    const [confirmBanOpen, setConfirmBanOpen] = useState(false);

    const { data: user, isLoading, isError: userError, error: userErrorObj, refetch: refetchUser, isFetching: userFetching } = useQuery({
        queryKey: ['user', id],
        queryFn: () => usersService.getUser(id!),
        enabled: !!id
    });

    const { data: intel, isLoading: intelLoading, isError: intelError, refetch: refetchIntel, isFetching: intelFetching } = useQuery({
        queryKey: ['user-intel', id],
        queryFn: () => usersService.getUserIntelligence(id!),
        enabled: !!id
    });

    const banMut = useMutation({
        mutationFn: () => usersService.setBanned(id!, !(user as any)?.is_banned),
        onSuccess: (res: any) => {
            setConfirmBanOpen(false);
            queryClient.invalidateQueries({ queryKey: ['user', id] });
            toast.success(res.banned ? 'Account suspended' : 'Account restored');
        },
        onError: (e: any) => toast.error(e.response?.data?.error || e.message),
    });

    const xpMut = useMutation({
        mutationFn: () => api.put(`/admin/users/${id}/xp`, { delta: Number(xpDelta), reason: xpReason }),
        onSuccess: (res: any) => {
            queryClient.invalidateQueries({ queryKey: ['user', id] });
            toast.success(`XP updated. New balance: ${res.data.user?.xp ?? '?'} XP`);
            setXpDelta(''); setXpReason('');
        },
        onError: (e: any) => toast.error(e.response?.data?.error || e.message),
    });

    const planMut = useMutation({
        mutationFn: () => api.put(`/admin/users/${id}/plan`, { plan: newPlan, reason: planReason }),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['user', id] });
            toast.success(`Plan overridden to ${newPlan}`);
            setNewPlan(''); setPlanReason('');
        },
        onError: (e: any) => toast.error(e.response?.data?.error || e.message),
    });

    const certMut = useMutation({
        mutationFn: () => api.post(`/admin/users/${id}/grant-certificate`, { topic_name: certTopic }),
        onSuccess: () => {
            toast.success(`Certificate granted for "${certTopic}"`);
            setCertTopic('');
        },
        onError: (e: any) => toast.error(e.response?.data?.error || e.message),
    });

    if (isLoading) {
        return (
            <div className="flex flex-col items-center justify-center py-20 space-y-4">
                <Loader2 className="w-8 h-8 animate-spin text-primary" />
                <p className="text-muted-foreground">Loading user profile...</p>
            </div>
        );
    }

    if (userError || !user) {
        const statusCode = (userErrorObj as any)?.response?.status;
        return (
            <div className="flex flex-col items-center justify-center py-20 space-y-4 text-center">
                <AlertCircle className="w-8 h-8 text-red-300" />
                <div className="space-y-1">
                    <h2 className="text-xl font-semibold">
                        {statusCode === 404 ? 'User not found' : 'Could not load user profile'}
                    </h2>
                    <p className="text-sm text-muted-foreground">
                        {statusCode === 404
                            ? 'This account may have been removed or the URL is incorrect.'
                            : 'Check your connection and try loading this account again.'}
                    </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2">
                    <Button variant="outline" onClick={() => navigate('/users')}>
                        <ArrowLeft className="w-4 h-4 mr-2" /> Back to Users
                    </Button>
                    {statusCode !== 404 && (
                        <Button onClick={() => void refetchUser()} disabled={userFetching}>
                            {userFetching ? 'Retrying…' : 'Retry'}
                        </Button>
                    )}
                </div>
            </div>
        );
    }

    const hasIntel = Boolean(intel) && !intelError;
    const isHighRisk = hasIntel && intel.fraudScore > 75;
    const isMediumRisk = hasIntel && intel.fraudScore > 40 && intel.fraudScore <= 75;
    const ltv = hasIntel
        ? (intel.ltv ?? intel.purchases?.reduce((acc: number, p: any) => acc + (p.amount || 0), 0) ?? 0)
        : null;
    const currentPlan = (user as any).current_plan ?? 'free';
    const isBanned = Boolean((user as any).is_banned);

    return (
        <div className="space-y-6 max-w-6xl pb-10">
            {/* Header */}
            <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex items-start gap-4 min-w-0">
                    <Button variant="outline" size="icon" aria-label="Back to users" onClick={() => navigate('/users')} className="shrink-0">
                        <ArrowLeft className="w-4 h-4" />
                    </Button>
                    <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight break-words">{(user as any).full_name || 'Unknown User'}</h2>
                            <Badge variant={(user as any).role === 'admin' || (user as any).role === 'super_admin' ? 'default' : 'secondary'}>{(user as any).role}</Badge>
                            <Badge variant="outline" className={PLAN_COLORS[currentPlan] ?? PLAN_COLORS.free}>
                                {currentPlan.toUpperCase()}
                            </Badge>
                            {isBanned
                                ? <Badge variant="outline" className="bg-destructive/15 text-red-300 border-destructive/30">Banned</Badge>
                                : <Badge variant="outline" className="bg-emerald-500/15 text-emerald-300 border-emerald-500/30">Active</Badge>
                            }
                        </div>
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-1 text-muted-foreground text-sm">
                            <span className="flex items-center gap-1.5 break-all"><Mail className="w-3.5 h-3.5 shrink-0" /> {(user as any).email}</span>
                            <span className="flex items-center gap-1.5"><Calendar className="w-3.5 h-3.5 shrink-0" /> Joined {(user as any).created_at ? new Date((user as any).created_at).toLocaleDateString('en-IN') : '—'}</span>
                        </div>
                    </div>
                </div>
                <Button variant={isBanned ? 'outline' : 'destructive'} onClick={() => setConfirmBanOpen(true)} disabled={banMut.isPending}>
                    {banMut.isPending ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <ShieldAlert className="w-4 h-4 mr-2" />}
                    {isBanned ? 'Unban User' : 'Ban User'}
                </Button>
            </div>

            {intelError && (
                <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-red-200">
                    <span className="flex items-center gap-2">
                        <AlertCircle className="h-4 w-4 shrink-0" />
                        Could not load risk score, LTV, purchases, or activity intelligence.
                    </span>
                    <Button size="sm" variant="outline" disabled={intelFetching} onClick={() => void refetchIntel()}>
                        {intelFetching ? 'Retrying…' : 'Retry'}
                    </Button>
                </div>
            )}

            {/* Quick Stats Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
                <Card>
                    <CardContent className="p-4 flex items-center gap-4">
                        <div className={`p-3 rounded-full border ${
                            !hasIntel
                                ? 'bg-muted text-muted-foreground border-border'
                                : isHighRisk
                                    ? 'bg-destructive/15 text-red-300 border-destructive/30'
                                    : isMediumRisk
                                        ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                                        : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                        }`}>
                            {isHighRisk ? <AlertTriangle className="w-5 h-5" /> : <ShieldCheck className="w-5 h-5" />}
                        </div>
                        <div>
                            <p className="text-sm text-muted-foreground font-medium">Risk score</p>
                            <h3 className="text-2xl font-bold tabular-nums">
                                {intelLoading ? '—' : !hasIntel ? 'Unavailable' : `${intel.fraudScore}/100`}
                            </h3>
                            {hasIntel && intel?.riskReasons?.length > 0 && <p className="text-xs text-muted-foreground">{intel.riskReasons.join(' · ')}</p>}
                        </div>
                    </CardContent>
                </Card>
                <Card>
                    <CardContent className="p-4 flex items-center gap-4">
                        <div className="p-3 rounded-full bg-blue-500/15 text-blue-300 border border-blue-500/30"><CreditCard className="w-5 h-5" /></div>
                        <div>
                            <p className="text-sm text-muted-foreground font-medium">LTV</p>
                            <h3 className="text-2xl font-bold tabular-nums">
                                {intelLoading ? '—' : ltv === null ? 'Unavailable' : `₹${ltv.toLocaleString('en-IN')}`}
                            </h3>
                        </div>
                    </CardContent>
                </Card>
                <Card>
                    <CardContent className="p-4 flex items-center gap-4">
                        <div className="p-3 rounded-full bg-sky-500/15 text-sky-300 border border-sky-500/30"><Bot className="w-5 h-5" /></div>
                        <div>
                            <p className="text-sm text-muted-foreground font-medium">AI Interactions</p>
                            <h3 className="text-2xl font-bold tabular-nums">
                                {intelLoading ? '—' : !hasIntel ? 'Unavailable' : (intel.aiUsage?.interactions ?? 0)}
                            </h3>
                        </div>
                    </CardContent>
                </Card>
                <Card>
                    <CardContent className="p-4 flex items-center gap-4">
                        <div className="p-3 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30"><Activity className="w-5 h-5" /></div>
                        <div>
                            <p className="text-sm text-muted-foreground font-medium">Last Active</p>
                            <h3 className="text-lg font-bold mt-1">
                                {intelLoading ? '—' : !hasIntel ? 'Unavailable' : relativeTime(intel.lastActive)}
                            </h3>
                        </div>
                    </CardContent>
                </Card>
            </div>

            {/* Tabs */}
            <Tabs defaultValue="timeline" className="w-full">
                <TabsList className="w-full justify-start overflow-x-auto">
                    <TabsTrigger value="timeline" className="flex gap-2 shrink-0"><Clock className="w-4 h-4" /> Activity</TabsTrigger>
                    <TabsTrigger value="purchases" className="flex gap-2 shrink-0"><CreditCard className="w-4 h-4" /> Purchases</TabsTrigger>
                    <TabsTrigger value="ai" className="flex gap-2 shrink-0"><Bot className="w-4 h-4" /> AI Usage</TabsTrigger>
                    <TabsTrigger value="devices" className="flex gap-2 shrink-0"><Laptop className="w-4 h-4" /> Devices &amp; sign-ins</TabsTrigger>
                    <TabsTrigger value="controls" className="flex gap-2 shrink-0"><ShieldCheck className="w-4 h-4" /> Admin Controls</TabsTrigger>
                </TabsList>

                {/* Activity Timeline */}
                <TabsContent value="timeline" className="mt-4">
                    <Card>
                        <CardHeader>
                            <CardTitle className="text-lg">User Journey</CardTitle>
                            <CardDescription>Chronological timeline of critical user events.</CardDescription>
                        </CardHeader>
                        <CardContent>
                            {intelLoading ? (
                                <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin" /></div>
                            ) : !hasIntel ? (
                                <p className="text-sm text-muted-foreground">Activity timeline is unavailable right now.</p>
                            ) : (intel.timeline ?? []).length === 0 ? (
                                <p className="text-sm text-muted-foreground">No recent activity recorded.</p>
                            ) : (
                                <div className="space-y-4">
                                    {intel.timeline.map((event: any, i: number) => (
                                        <div key={i} className="flex gap-4">
                                            <div className="flex flex-col items-center">
                                                <div className="w-2 h-2 rounded-full bg-primary mt-1.5" />
                                                {i !== intel.timeline.length - 1 && <div className="w-0.5 h-full bg-border my-1" />}
                                            </div>
                                            <div className="pb-4">
                                                <p className="text-sm font-medium">{event.action}</p>
                                                <p className="text-xs text-muted-foreground tabular-nums">{new Date(event.timestamp).toLocaleString()}</p>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </CardContent>
                    </Card>
                </TabsContent>

                {/* Purchases */}
                <TabsContent value="purchases" className="mt-4">
                    <Card>
                        <CardHeader>
                            <CardTitle className="text-lg">Purchase History</CardTitle>
                            <CardDescription>All transactions and subscriptions.</CardDescription>
                        </CardHeader>
                        <CardContent>
                            {intelLoading ? (
                                <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin" /></div>
                            ) : !hasIntel ? (
                                <p className="text-sm text-muted-foreground">Purchase history is unavailable right now.</p>
                            ) : (intel.purchases ?? []).length === 0 ? (
                                <p className="text-sm text-muted-foreground">No purchases found.</p>
                            ) : (
                                <div className="space-y-3">
                                    {intel.purchases.map((p: any, i: number) => (
                                        <div key={i} className="flex items-center justify-between p-3 rounded-lg border bg-muted/20">
                                            <div>
                                                <p className="font-medium text-sm">{p.plan_name}</p>
                                                <p className="text-xs text-muted-foreground tabular-nums">{new Date(p.date).toLocaleDateString()}</p>
                                            </div>
                                            <div className="text-right">
                                                <p className="font-bold text-sm tabular-nums">₹{(p.amount || 0).toLocaleString('en-IN')}</p>
                                                <Badge variant="outline" className="mt-1 bg-emerald-500/15 text-emerald-300 border-emerald-500/30">Paid</Badge>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </CardContent>
                    </Card>
                </TabsContent>

                {/* AI Usage */}
                <TabsContent value="ai" className="mt-4">
                    <Card>
                        <CardHeader>
                            <CardTitle className="text-lg">AI & Learning Analytics</CardTitle>
                            <CardDescription>Real usage data from this user's AI interactions.</CardDescription>
                        </CardHeader>
                        <CardContent>
                            {intelLoading ? (
                                <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin" /></div>
                            ) : !hasIntel ? (
                                <p className="text-sm text-muted-foreground">AI usage metrics are unavailable right now.</p>
                            ) : (
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    <div className="p-4 border rounded-lg">
                                        <p className="text-xs text-muted-foreground font-medium uppercase tracking-wider mb-1">Total AI Queries</p>
                                        <p className="text-3xl font-bold tabular-nums">{intel.aiUsage?.interactions ?? 0}</p>
                                    </div>
                                    <div className="p-4 border rounded-lg">
                                        <p className="text-xs text-muted-foreground font-medium uppercase tracking-wider mb-1">Tokens Used</p>
                                        <p className="text-3xl font-bold tabular-nums">{(intel.aiUsage?.totalTokens ?? 0).toLocaleString()}</p>
                                    </div>
                                </div>
                            )}
                        </CardContent>
                    </Card>
                </TabsContent>

                {/* Admin Controls */}
                <TabsContent value="devices" className="mt-4">
                    <UserDevices userId={id!} />
                </TabsContent>

                <TabsContent value="controls" className="mt-4">
                    <div className="grid gap-4 md:grid-cols-3">
                        {/* XP Adjustment */}
                        <Card className="border-amber-500/30">
                            <CardHeader className="pb-3">
                                <CardTitle className="text-base flex items-center gap-2">
                                    <Zap className="w-4 h-4 text-amber-400" /> XP Adjustment
                                </CardTitle>
                                <CardDescription>
                                    Current XP: <strong className="tabular-nums">{(user as any).xp ?? 0}</strong>
                                </CardDescription>
                            </CardHeader>
                            <CardContent className="space-y-3">
                                <div className="space-y-1.5">
                                    <Label className="text-xs">Delta (use negative to deduct)</Label>
                                    <Input
                                        type="number"
                                        placeholder="+100 or -50"
                                        value={xpDelta}
                                        onChange={(e) => setXpDelta(e.target.value)}
                                    />
                                </div>
                                <div className="space-y-1.5">
                                    <Label className="text-xs">Reason</Label>
                                    <Input
                                        placeholder="e.g. Bug compensation"
                                        value={xpReason}
                                        onChange={(e) => setXpReason(e.target.value)}
                                    />
                                </div>
                                <Button
                                    size="sm" className="w-full"
                                    disabled={xpMut.isPending || !xpDelta}
                                    onClick={() => xpMut.mutate()}
                                >
                                    {xpMut.isPending ? <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" /> : <Zap className="mr-2 h-3.5 w-3.5" />}
                                    Apply XP Change
                                </Button>
                            </CardContent>
                        </Card>

                        {/* Plan Override */}
                        <Card className="border-amber-500/30">
                            <CardHeader className="pb-3">
                                <CardTitle className="text-base flex items-center gap-2">
                                    <Crown className="w-4 h-4 text-amber-400" /> Plan Override
                                </CardTitle>
                                <CardDescription>
                                    Current plan: <strong className="capitalize">{currentPlan}</strong>
                                </CardDescription>
                            </CardHeader>
                            <CardContent className="space-y-3">
                                <div className="space-y-1.5">
                                    <Label className="text-xs">New Plan</Label>
                                    <Select value={newPlan} onValueChange={setNewPlan}>
                                        <SelectTrigger><SelectValue placeholder="Select plan..." /></SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="free">Free</SelectItem>
                                            <SelectItem value="path_pack">Path Pack</SelectItem>
                                            <SelectItem value="pro">Pro</SelectItem>
                                            <SelectItem value="super">Super</SelectItem>
                                            <SelectItem value="career_accelerator">Career Accelerator</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>
                                <div className="space-y-1.5">
                                    <Label className="text-xs">Reason</Label>
                                    <Input
                                        placeholder="e.g. Support ticket #123"
                                        value={planReason}
                                        onChange={(e) => setPlanReason(e.target.value)}
                                    />
                                </div>
                                <Button
                                    size="sm" className="w-full"
                                    disabled={planMut.isPending || !newPlan}
                                    onClick={() => planMut.mutate()}
                                >
                                    {planMut.isPending ? <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" /> : <Crown className="mr-2 h-3.5 w-3.5" />}
                                    Override Plan
                                </Button>
                            </CardContent>
                        </Card>

                        {/* Grant Certificate */}
                        <Card className="border-emerald-500/30">
                            <CardHeader className="pb-3">
                                <CardTitle className="text-base flex items-center gap-2">
                                    <Award className="w-4 h-4 text-emerald-400" /> Grant Certificate
                                </CardTitle>
                                <CardDescription>Manually award a certificate to this user</CardDescription>
                            </CardHeader>
                            <CardContent className="space-y-3">
                                <div className="space-y-1.5">
                                    <Label className="text-xs">Topic Name</Label>
                                    <Input
                                        placeholder="e.g. Arrays & Hashing"
                                        value={certTopic}
                                        onChange={(e) => setCertTopic(e.target.value)}
                                    />
                                </div>
                                <Button
                                    size="sm" className="w-full bg-emerald-600 hover:bg-emerald-700 text-white mt-auto"
                                    disabled={certMut.isPending || !certTopic}
                                    onClick={() => certMut.mutate()}
                                >
                                    {certMut.isPending ? <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" /> : <Award className="mr-2 h-3.5 w-3.5" />}
                                    Grant Certificate
                                </Button>
                            </CardContent>
                        </Card>
                    </div>
                </TabsContent>
            </Tabs>

            <ConfirmDialog
                open={confirmBanOpen}
                onOpenChange={setConfirmBanOpen}
                title={isBanned ? 'Restore user account?' : 'Suspend user account?'}
                description={isBanned
                    ? `Restore sign-in and platform access for ${(user as any).email}?`
                    : `Suspend ${(user as any).email}? They will lose access until restored.`}
                confirmLabel={isBanned ? 'Restore account' : 'Ban User'}
                variant={isBanned ? 'default' : 'destructive'}
                loading={banMut.isPending}
                onConfirm={() => banMut.mutate()}
            />
        </div>
    );
};

export default UserDetail;
