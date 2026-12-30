import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Check, Copy, Eye, EyeOff, Loader2, Mail, RefreshCw, Save, ShieldAlert, ShieldCheck, Archive, Trash2, KeyRound } from 'lucide-react';
import { toast } from 'sonner';
import { collegePortalUrl, collegesService, type CollegeStatus } from '../../services/colleges.service';
import { STATUS_STYLE, SeatBar, generateStrongPassword } from './CollegesPage';
import { CollegeModulesTab } from './CollegeModulesTab';
import { useConfirm } from '@/components/ConfirmDialog';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

const when = (d: string | null) => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');

const STATUS_ACTIONS: Record<CollegeStatus, { to: CollegeStatus; label: string; icon: typeof ShieldAlert; danger?: boolean; explain: string }[]> = {
    active: [
        { to: 'suspended', label: 'Suspend', icon: ShieldAlert, danger: true, explain: 'Its staff and students lose access straight away (tests, courses, drives, licences). Nothing is deleted; reactivate to restore everything.' },
        { to: 'archived', label: 'Archive', icon: Archive, danger: true, explain: 'For a college that has left. It stops working like a suspension and drops out of the active list.' },
    ],
    suspended: [{ to: 'active', label: 'Reactivate', icon: ShieldCheck, explain: 'Its staff and students get their access back, with all their data.' }],
    archived: [{ to: 'active', label: 'Reactivate', icon: ShieldCheck, explain: 'Brings the college back with all its data.' }],
};

function Licences({ id }: { id: string }) {
    const qc = useQueryClient();
    const { confirm, dialog: confirmDialog } = useConfirm();
    const licences = useQuery({ queryKey: ['college-licences', id], queryFn: () => collegesService.licences(id) });
    const courses = useQuery({ queryKey: ['premium-courses'], queryFn: collegesService.premiumCourses });
    const [courseId, setCourseId] = useState('all');
    const [endsAt, setEndsAt] = useState('');
    const grant = useMutation({
        mutationFn: () => collegesService.grantLicence(id, { courseId: courseId === 'all' ? null : courseId, endsAt: endsAt ? new Date(endsAt).toISOString() : null, note: null }),
        onSuccess: () => { toast.success('Licence granted'); setEndsAt(''); void qc.invalidateQueries({ queryKey: ['college-licences', id] }); },
        onError: (e: Error) => toast.error(e.message),
    });
    const revoke = useMutation({
        mutationFn: (licenceId: string) => collegesService.revokeLicence(id, licenceId),
        onSuccess: () => { toast.success('Licence removed'); void qc.invalidateQueries({ queryKey: ['college-licences', id] }); },
        onError: (e: Error) => toast.error(e.message),
    });
    return (
        <Card>
            <CardHeader>
                <CardTitle className="flex items-center gap-2"><KeyRound className="h-4 w-4" /> Course licences</CardTitle>
                <CardDescription>Premium Forge courses this college's students get for free.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
                <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); grant.mutate(); }}>
                    <div className="space-y-1">
                        <Label htmlFor="lic-course">Course</Label>
                        <select id="lic-course" value={courseId} onChange={(e) => setCourseId(e.target.value)} className="h-10 rounded-md border border-input bg-background px-3 text-sm max-w-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                            <option value="all">Every premium Forge course</option>
                            {courses.data?.map((c) => <option key={c.id} value={c.id}>{c.title}{c.isPremium ? '' : ' (free)'}</option>)}
                        </select>
                    </div>
                    <div className="space-y-1">
                        <Label htmlFor="lic-end">Ends</Label>
                        <Input id="lic-end" type="date" value={endsAt} onChange={(e) => setEndsAt(e.target.value)} className="w-44" />
                    </div>
                    <Button type="submit" disabled={grant.isPending}>{grant.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Grant</Button>
                </form>
                {licences.isLoading ? (
                    <div className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
                        <Loader2 className="h-4 w-4 animate-spin" /> Loading licences…
                    </div>
                ) : licences.isError ? (
                    <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-red-200">
                        <span>Could not load course licences.</span>
                        <Button size="sm" variant="outline" disabled={licences.isFetching} onClick={() => void licences.refetch()}>
                            {licences.isFetching ? 'Retrying…' : 'Retry'}
                        </Button>
                    </div>
                ) : licences.data?.length ? (
                    <ul className="divide-y rounded-md border">
                        {licences.data.map((l) => (
                            <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
                                <div>
                                    <span className="font-medium">{l.courseTitle ?? 'Every premium Forge course'}</span>
                                    <span className="ml-2 text-muted-foreground tabular-nums">{when(l.startsAt)} → {l.endsAt ? when(l.endsAt) : 'no end'}</span>
                                    {!l.active && <Badge variant="outline" className="ml-2">not active</Badge>}
                                </div>
                                <Button size="sm" variant="ghost" className="text-destructive" aria-label={`Remove licence ${l.courseTitle ?? 'all courses'}`}
                                    onClick={async () => {
                                        if (await confirm({
                                            title: 'Remove course licence?',
                                            description: `Revoke access to "${l.courseTitle ?? 'Every premium Forge course'}" for this college?`,
                                            confirmLabel: 'Remove licence',
                                            variant: 'destructive',
                                        })) revoke.mutate(l.id);
                                    }} disabled={revoke.isPending}><Trash2 className="h-4 w-4" /></Button>
                            </li>
                        ))}
                    </ul>
                ) : <p className="text-sm text-muted-foreground">No licences. Students pay for premium courses themselves.</p>}
                {confirmDialog}
            </CardContent>
        </Card>
    );
}

const CollegeDetailPage = () => {
    const { id = '' } = useParams();
    const qc = useQueryClient();
    const { data: c, isLoading, isError, isFetching, error, refetch } = useQuery({ queryKey: ['college', id], queryFn: () => collegesService.get(id), enabled: Boolean(id) });
    const [name, setName] = useState('');
    const [seats, setSeats] = useState('');
    const [confirm, setConfirm] = useState<(typeof STATUS_ACTIONS)['active'][number] | null>(null);
    const [resetTarget, setResetTarget] = useState<{ userId?: string; email: string; name: string | null; role: string } | null>(null);
    const [resetMode, setResetMode] = useState<'set_password' | 'send_recovery'>('set_password');
    const [resetPassword, setResetPassword] = useState('');
    const [showResetPw, setShowResetPw] = useState(false);
    const [resetResult, setResetResult] = useState<{ email: string; password?: string; mode: 'set_password' | 'send_recovery' } | null>(null);
    const [copiedReset, setCopiedReset] = useState(false);

    useEffect(() => { if (c) { setName(c.name); setSeats(c.seatLimit ? String(c.seatLimit) : ''); } }, [c]);

    const openResetDialog = (target: { userId?: string; email: string; name: string | null; role: string }) => {
        setResetTarget(target);
        setResetMode('set_password');
        setResetPassword('');
        setShowResetPw(false);
        setResetResult(null);
        setCopiedReset(false);
    };

    const closeResetDialog = () => {
        setResetTarget(null);
        setResetPassword('');
        setShowResetPw(false);
        setResetResult(null);
        setCopiedReset(false);
    };

    const resetCreds = useMutation({
        mutationFn: () => {
            if (!resetTarget) throw new Error('No staff target selected.');
            return collegesService.resetCredentials(id, {
                ...(resetTarget.userId ? { userId: resetTarget.userId } : {}),
                mode: resetMode,
                ...(resetMode === 'set_password' ? { password: resetPassword.trim() } : {}),
            });
        },
        onSuccess: (res) => {
            toast.success(
                res.mode === 'set_password'
                    ? `Updated password for ${res.email}`
                    : `Password reset email sent to ${res.email}`
            );
            setResetResult({
                email: res.email,
                mode: res.mode,
                password: res.mode === 'set_password' ? resetPassword.trim() : undefined,
            });
        },
        onError: (e: Error) => toast.error(e.message),
    });

    const update = useMutation({
        mutationFn: (data: { name?: string; seatLimit?: number | null; status?: CollegeStatus }) => collegesService.update(id, data),
        onSuccess: (_d, vars) => {
            toast.success(vars.status ? `College is now ${vars.status}` : 'Saved');
            setConfirm(null);
            void qc.invalidateQueries({ queryKey: ['college', id] });
            void qc.invalidateQueries({ queryKey: ['colleges'] });
        },
        onError: (e: Error) => toast.error(e.message),
    });

    if (isLoading) return <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;
    if (isError || !c) {
        return (
            <div role="alert" className="max-w-lg mx-auto my-16 rounded-lg border border-destructive/40 bg-destructive/10 p-6 text-center space-y-3">
                <p className="text-sm text-red-200">Could not load this college: {(error as Error)?.message ?? 'Not found'}</p>
                <div className="flex justify-center gap-2">
                    <Button variant="outline" asChild><Link to="/colleges">Back to Colleges</Link></Button>
                    <Button disabled={isFetching} onClick={() => void refetch()}>{isFetching ? 'Retrying…' : 'Retry'}</Button>
                </div>
            </div>
        );
    }

    const seatNumber = seats.trim() === '' ? null : Number(seats);
    const seatsBad = seatNumber !== null && (!Number.isInteger(seatNumber) || seatNumber < Math.max(1, c.students));
    const changed = name.trim() !== c.name || seatNumber !== c.seatLimit;

    return (
        <div className="space-y-6">
            <Link to="/colleges" className="inline-flex min-h-9 items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
                <ArrowLeft className="h-4 w-4" /> All colleges
            </Link>
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                    <h2 className="font-display text-3xl font-bold tracking-tight">{c.name}</h2>
                    <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                        <a
                            href={collegePortalUrl(c.slug)}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex min-h-9 items-center font-medium text-foreground underline underline-offset-2 hover:text-primary"
                        >
                            {collegePortalUrl(c.slug).replace(/^https?:\/\//, '')}
                        </a>
                        <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="h-8 px-2 text-xs text-muted-foreground hover:text-foreground"
                            onClick={() => {
                                void navigator.clipboard?.writeText(collegePortalUrl(c.slug));
                                toast.success('Portal address copied.');
                            }}
                        >
                            <Copy className="mr-1 h-3.5 w-3.5" /> Copy URL
                        </Button>
                        <span>· owner {c.ownerEmail ?? '—'} · since {when(c.createdAt)}</span>
                    </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline" className={STATUS_STYLE[c.status]}>{c.status}</Badge>
                    {c.ownerEmail && (
                        <Button
                            variant="outline"
                            onClick={() => openResetDialog({ email: c.ownerEmail!, name: null, role: 'owner' })}
                        >
                            <KeyRound className="mr-2 h-4 w-4" /> Reset owner credentials
                        </Button>
                    )}
                    {STATUS_ACTIONS[c.status].map((a) => (
                        <Button key={a.to} variant={a.danger ? 'outline' : 'default'} className={a.danger ? 'text-destructive' : ''} onClick={() => setConfirm(a)}>
                            <a.icon className="mr-2 h-4 w-4" /> {a.label}
                        </Button>
                    ))}
                </div>
            </div>

            {c.status !== 'active' && (
                <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
                    This college is {c.status}. Its staff see "This college is suspended" in the Campus portal and its students no longer see its tests or courses.
                </div>
            )}

            <Tabs defaultValue="overview" className="space-y-6">
                <TabsList>
                    <TabsTrigger value="overview">Overview</TabsTrigger>
                    <TabsTrigger value="modules">Modules</TabsTrigger>
                </TabsList>

                <TabsContent value="overview" className="space-y-6 mt-0">
                    <div className="rounded-xl border border-border bg-card overflow-hidden grid grid-cols-2 lg:grid-cols-5 divide-y sm:divide-y-0 lg:divide-x divide-border">
                        {[['Students', <SeatBar key="s" used={c.students} limit={c.seatLimit} />], ['Staff', c.staff], ['Waiting on roster', c.pendingRoster],
                          ['Published tests', c.assignments], ['Attempts (30 days)', c.attempts30d]].map(([label, v]) => (
                            <div key={label as string} className="p-4 sm:p-5 space-y-1">
                                <p className="text-xs font-medium text-muted-foreground">{label}</p>
                                <div className="text-2xl font-bold tabular-nums">{v}</div>
                            </div>
                        ))}
                    </div>

                    <Card>
                        <CardHeader><CardTitle>Plan</CardTitle><CardDescription>Only Forge can change these; the college's own admins cannot.</CardDescription></CardHeader>
                        <CardContent>
                            <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => {
                                e.preventDefault();
                                update.mutate({ ...(name.trim() !== c.name ? { name: name.trim() } : {}), ...(seatNumber !== c.seatLimit ? { seatLimit: seatNumber } : {}) });
                            }}>
                                <div className="space-y-1">
                                    <Label htmlFor="cd-name">Name</Label>
                                    <Input id="cd-name" value={name} onChange={(e) => setName(e.target.value)} className="w-full sm:w-72" />
                                </div>
                                <div className="space-y-1">
                                    <Label htmlFor="cd-seats">Student seats</Label>
                                    <Input id="cd-seats" type="number" min={Math.max(1, c.students)} placeholder="No limit" value={seats}
                                        onChange={(e) => setSeats(e.target.value)} aria-invalid={seatsBad} className="w-40" />
                                </div>
                                <Button type="submit" disabled={!changed || seatsBad || update.isPending}>
                                    {update.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />} Save
                                </Button>
                                {seatsBad && <p className="w-full text-xs text-destructive">At least {Math.max(1, c.students)}: the college already has {c.students} active students.</p>}
                                {c.pendingRoster > 0 && c.seatLimit !== null && c.students >= c.seatLimit &&
                                    <p className="w-full text-xs text-amber-300">All seats are used; {c.pendingRoster} roster entries are waiting. Raising the limit lets them in the next time they sign in.</p>}
                            </form>
                        </CardContent>
                    </Card>

                    <div className="grid gap-6 lg:grid-cols-2">
                        <Card>
                            <CardHeader><CardTitle>Staff</CardTitle><CardDescription>People who run this college in the Campus portal.</CardDescription></CardHeader>
                            <CardContent className="overflow-x-auto">
                                <Table>
                                    <TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Role</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Credentials</TableHead></TableRow></TableHeader>
                                    <TableBody>
                                        {c.staffMembers.map((s) => (
                                            <TableRow key={s.userId}>
                                                <TableCell><div className="font-medium">{s.name ?? '—'}</div><div className="text-xs text-muted-foreground">{s.email}</div></TableCell>
                                                <TableCell className="capitalize">{s.role.replace('_', ' ')}</TableCell>
                                                <TableCell>{s.status}</TableCell>
                                                <TableCell className="text-right">
                                                    {s.status === 'active' ? (
                                                        <Button
                                                            type="button"
                                                            size="sm"
                                                            variant="ghost"
                                                            onClick={() => openResetDialog({ userId: s.userId, email: s.email, name: s.name, role: s.role })}
                                                        >
                                                            <KeyRound className="mr-1.5 h-3.5 w-3.5" /> Reset
                                                        </Button>
                                                    ) : '—'}
                                                </TableCell>
                                            </TableRow>
                                        ))}
                                    </TableBody>
                                </Table>
                            </CardContent>
                        </Card>
                        <Card>
                            <CardHeader><CardTitle>Batches</CardTitle></CardHeader>
                            <CardContent>
                                {c.batches.length ? (
                                    <ul className="divide-y divide-border">
                                        {c.batches.map((b) => <li key={b.id} className="flex justify-between py-3 text-sm first:pt-0 last:pb-0"><span>{b.name}</span><span className="text-muted-foreground tabular-nums">{b.students} students</span></li>)}
                                    </ul>
                                ) : <p className="text-sm text-muted-foreground">No batches yet.</p>}
                            </CardContent>
                        </Card>
                    </div>

                    <Licences id={id} />
                </TabsContent>

                <TabsContent value="modules" className="mt-0">
                    <CollegeModulesTab id={id} />
                </TabsContent>
            </Tabs>

            <Dialog open={Boolean(resetTarget)} onOpenChange={(o) => { if (!o) closeResetDialog(); }}>
                <DialogContent className="max-w-md">
                    {resetResult ? (
                        <>
                            <DialogHeader>
                                <DialogTitle>Credentials updated</DialogTitle>
                                <DialogDescription>
                                    {resetResult.mode === 'set_password'
                                        ? `Share the new temporary password with ${resetResult.email} for signing in at ${collegePortalUrl(c.slug).replace(/^https?:\/\//, '')}.`
                                        : `A password reset link has been sent to ${resetResult.email}.`}
                                </DialogDescription>
                            </DialogHeader>
                            <div className="space-y-3 rounded-lg border bg-muted/40 p-4 text-sm">
                                <div>
                                    <p className="text-xs text-muted-foreground">Portal address</p>
                                    <p className="font-medium break-all">{collegePortalUrl(c.slug)}</p>
                                </div>
                                <div>
                                    <p className="text-xs text-muted-foreground">Email</p>
                                    <p className="font-mono text-xs sm:text-sm break-all">{resetResult.email}</p>
                                </div>
                                {resetResult.password && (
                                    <div>
                                        <p className="text-xs text-muted-foreground">New temporary password (shown once)</p>
                                        <p className="font-mono text-xs sm:text-sm break-all">{resetResult.password}</p>
                                    </div>
                                )}
                            </div>
                            <DialogFooter className="gap-2">
                                {resetResult.password && (
                                    <Button
                                        type="button"
                                        variant="outline"
                                        onClick={() => {
                                            void navigator.clipboard?.writeText(
                                                `Portal URL: ${collegePortalUrl(c.slug)}\nEmail: ${resetResult.email}\nTemporary password: ${resetResult.password}`
                                            );
                                            setCopiedReset(true);
                                            toast.success('Updated credentials copied.');
                                        }}
                                    >
                                        {copiedReset ? <Check className="mr-2 h-4 w-4" /> : <Copy className="mr-2 h-4 w-4" />}
                                        {copiedReset ? 'Copied' : 'Copy details'}
                                    </Button>
                                )}
                                <Button type="button" onClick={closeResetDialog}>Done</Button>
                            </DialogFooter>
                        </>
                    ) : (
                        <>
                            <DialogHeader>
                                <DialogTitle>Reset credentials</DialogTitle>
                                <DialogDescription>
                                    {resetTarget?.name ? `${resetTarget.name} · ` : ''}{resetTarget?.email} ({resetTarget?.role.replace('_', ' ')})
                                </DialogDescription>
                            </DialogHeader>
                            <div className="grid grid-cols-2 gap-2">
                                <Button
                                    type="button"
                                    variant={resetMode === 'set_password' ? 'default' : 'outline'}
                                    onClick={() => setResetMode('set_password')}
                                >
                                    <KeyRound className="mr-1.5 h-4 w-4" /> Set password
                                </Button>
                                <Button
                                    type="button"
                                    variant={resetMode === 'send_recovery' ? 'default' : 'outline'}
                                    onClick={() => setResetMode('send_recovery')}
                                >
                                    <Mail className="mr-1.5 h-4 w-4" /> Send email link
                                </Button>
                            </div>
                            <form
                                className="space-y-4"
                                onSubmit={(e) => {
                                    e.preventDefault();
                                    resetCreds.mutate();
                                }}
                            >
                                {resetMode === 'set_password' ? (
                                    <div className="space-y-1.5">
                                        <div className="flex items-center justify-between gap-2">
                                            <Label htmlFor="rc-pw">New password</Label>
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="sm"
                                                className="h-7 px-2 text-xs"
                                                onClick={() => {
                                                    setResetPassword(generateStrongPassword());
                                                    setShowResetPw(true);
                                                }}
                                            >
                                                <RefreshCw className="mr-1 h-3 w-3" /> Generate
                                            </Button>
                                        </div>
                                        <div className="relative flex items-center">
                                            <Input
                                                id="rc-pw"
                                                required
                                                minLength={8}
                                                maxLength={128}
                                                type={showResetPw ? 'text' : 'password'}
                                                autoComplete="new-password"
                                                placeholder="Minimum 8 characters"
                                                value={resetPassword}
                                                onChange={(e) => setResetPassword(e.target.value)}
                                                className="pr-10"
                                            />
                                            <button
                                                type="button"
                                                aria-label={showResetPw ? 'Hide password' : 'Show password'}
                                                aria-pressed={showResetPw}
                                                onClick={() => setShowResetPw((v) => !v)}
                                                className="absolute right-0.5 inline-flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                            >
                                                {showResetPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                                            </button>
                                        </div>
                                        <p className="text-xs text-muted-foreground">
                                            Replaces their login password immediately and logs this reset in the college audit log.
                                        </p>
                                    </div>
                                ) : (
                                    <p className="text-sm text-muted-foreground">
                                        Sends a Supabase password recovery email to <span className="font-medium text-foreground">{resetTarget?.email}</span>. Requires email delivery configured on Auth.
                                    </p>
                                )}
                                <DialogFooter>
                                    <Button type="button" variant="outline" onClick={closeResetDialog}>Cancel</Button>
                                    <Button
                                        type="submit"
                                        disabled={resetCreds.isPending || (resetMode === 'set_password' && resetPassword.trim().length < 8)}
                                    >
                                        {resetCreds.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                                        {resetMode === 'set_password' ? 'Update password' : 'Send reset email'}
                                    </Button>
                                </DialogFooter>
                            </form>
                        </>
                    )}
                </DialogContent>
            </Dialog>

            <Dialog open={Boolean(confirm)} onOpenChange={(o) => { if (!o) setConfirm(null); }}>
                <DialogContent className="max-w-md">
                    <DialogHeader>
                        <DialogTitle>{confirm?.label} {c.name}?</DialogTitle>
                        <DialogDescription>{confirm?.explain}</DialogDescription>
                    </DialogHeader>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setConfirm(null)}>Cancel</Button>
                        <Button variant={confirm?.danger ? 'destructive' : 'default'} disabled={update.isPending}
                            onClick={() => confirm && update.mutate({ status: confirm.to })}>
                            {update.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{confirm?.label}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
};

export default CollegeDetailPage;
