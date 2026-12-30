import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, Check, Copy, ExternalLink, Eye, EyeOff, Loader2, Plus, RefreshCw, Search } from 'lucide-react';
import { toast } from 'sonner';
import { collegePortalUrl, collegesService, type CollegeStatus, type CollegeSummary } from '../../services/colleges.service';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';

export const STATUS_STYLE: Record<CollegeStatus, string> = {
    active: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    suspended: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    archived: 'bg-muted text-muted-foreground border-border',
};

export function SeatBar({ used, limit }: { used: number; limit: number | null }) {
    if (!limit) return <span className="text-sm">{used} <span className="text-muted-foreground">/ no limit</span></span>;
    const pct = Math.min(100, Math.round((used / limit) * 100));
    return (
        <div className="min-w-[120px] space-y-1">
            <div className="text-sm">{used} <span className="text-muted-foreground">/ {limit}</span></div>
            <div className="h-1.5 rounded-full bg-muted" aria-hidden>
                <div className={`h-1.5 rounded-full ${pct >= 100 ? 'bg-destructive' : pct >= 85 ? 'bg-amber-500' : 'bg-primary'}`} style={{ width: `${pct}%` }} />
            </div>
        </div>
    );
}

const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 63);
const when = (d: string | null) => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');

export function generateStrongPassword(length = 14): string {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*';
    const bytes = new Uint32Array(length);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
}

function NewCollegeDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
    const qc = useQueryClient();
    const [form, setForm] = useState({ name: '', slug: '', ownerName: '', ownerEmail: '', ownerPassword: '', seats: '' });
    const [slugTouched, setSlugTouched] = useState(false);
    const [showPassword, setShowPassword] = useState(false);
    const [createdInfo, setCreatedInfo] = useState<{ name: string; slug: string; ownerEmail: string; password?: string } | null>(null);
    const [copied, setCopied] = useState(false);

    const seats = form.seats.trim() === '' ? null : Number(form.seats);
    const seatsBad = seats !== null && (!Number.isInteger(seats) || seats < 1);
    const pwTrimmed = form.ownerPassword.trim();
    const pwTooShort = pwTrimmed.length > 0 && pwTrimmed.length < 8;

    const resetAndClose = () => {
        setForm({ name: '', slug: '', ownerName: '', ownerEmail: '', ownerPassword: '', seats: '' });
        setSlugTouched(false);
        setShowPassword(false);
        setCreatedInfo(null);
        setCopied(false);
        onClose();
    };

    const create = useMutation({
        mutationFn: () =>
            collegesService.create({
                name: form.name.trim(),
                slug: form.slug,
                ownerEmail: form.ownerEmail.trim(),
                ...(form.ownerName.trim() ? { ownerName: form.ownerName.trim() } : {}),
                ...(pwTrimmed ? { ownerPassword: pwTrimmed } : {}),
                seatLimit: seats,
            }),
        onSuccess: (res) => {
            toast.success('College created. The owner can sign in on the college subdomain now.');
            void qc.invalidateQueries({ queryKey: ['colleges'] });
            setCreatedInfo({
                name: res.name || form.name.trim(),
                slug: res.slug || form.slug,
                ownerEmail: form.ownerEmail.trim(),
                password: res.ownerAccountCreated && pwTrimmed ? pwTrimmed : undefined,
            });
        },
        onError: (e: Error) => toast.error(e.message),
    });

    const portalUrl = createdInfo ? collegePortalUrl(createdInfo.slug) : '';

    return (
        <Dialog open={open} onOpenChange={(o) => { if (!o) resetAndClose(); }}>
            <DialogContent className="max-w-md">
                {createdInfo ? (
                    <>
                        <DialogHeader>
                            <DialogTitle>College portal ready</DialogTitle>
                            <DialogDescription>
                                Share the dedicated subdomain portal address{createdInfo.password ? ' and initial credentials' : ''} with the college owner.
                            </DialogDescription>
                        </DialogHeader>
                        <div className="space-y-3 rounded-lg border bg-muted/40 p-4 text-sm">
                            <div>
                                <p className="text-xs text-muted-foreground">Portal address</p>
                                <a href={portalUrl} target="_blank" rel="noreferrer" className="font-medium text-foreground underline underline-offset-2 break-all">
                                    {portalUrl}
                                </a>
                            </div>
                            <div>
                                <p className="text-xs text-muted-foreground">Owner email</p>
                                <p className="font-mono text-xs sm:text-sm break-all">{createdInfo.ownerEmail}</p>
                            </div>
                            {createdInfo.password && (
                                <div>
                                    <p className="text-xs text-muted-foreground">Initial password (shown once)</p>
                                    <p className="font-mono text-xs sm:text-sm break-all">{createdInfo.password}</p>
                                </div>
                            )}
                        </div>
                        <DialogFooter className="gap-2">
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => {
                                    const text = [
                                        `College: ${createdInfo.name}`,
                                        `Portal URL: ${portalUrl}`,
                                        `Owner email: ${createdInfo.ownerEmail}`,
                                        createdInfo.password ? `Initial password: ${createdInfo.password}` : 'Sign in with your existing Forge password',
                                    ].join('\n');
                                    void navigator.clipboard?.writeText(text);
                                    setCopied(true);
                                    toast.success('Portal details copied.');
                                }}
                            >
                                {copied ? <Check className="mr-2 h-4 w-4" /> : <Copy className="mr-2 h-4 w-4" />}
                                {copied ? 'Copied' : 'Copy details'}
                            </Button>
                            <Button type="button" onClick={resetAndClose}>Done</Button>
                        </DialogFooter>
                    </>
                ) : (
                    <>
                        <DialogHeader>
                            <DialogTitle>New college</DialogTitle>
                            <DialogDescription>
                                Enter an initial password to create login credentials now, or leave password blank if the owner already has a Forge account.
                            </DialogDescription>
                        </DialogHeader>
                        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
                            <div className="space-y-1.5">
                                <Label htmlFor="c-name">College name</Label>
                                <Input id="c-name" required value={form.name}
                                    onChange={(e) => setForm((f) => ({ ...f, name: e.target.value, slug: slugTouched ? f.slug : slugify(e.target.value) }))} />
                            </div>
                            <div className="space-y-1.5">
                                <Label htmlFor="c-slug">Subdomain address</Label>
                                <Input id="c-slug" required pattern="[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])" value={form.slug}
                                    onChange={(e) => { setSlugTouched(true); setForm((f) => ({ ...f, slug: slugify(e.target.value) })); }} />
                                <p className="text-xs text-muted-foreground">
                                    Staff sign in at <span className="font-medium text-foreground">{collegePortalUrl(form.slug || 'college').replace(/^https?:\/\//, '')}</span>. Lowercase letters, numbers and hyphens; can't be changed later.
                                </p>
                            </div>
                            <div className="grid gap-3 sm:grid-cols-2">
                                <div className="space-y-1.5">
                                    <Label htmlFor="c-owner-name">Owner full name</Label>
                                    <Input id="c-owner-name" placeholder="Optional" value={form.ownerName}
                                        onChange={(e) => setForm((f) => ({ ...f, ownerName: e.target.value }))} />
                                </div>
                                <div className="space-y-1.5">
                                    <Label htmlFor="c-owner">Owner's email</Label>
                                    <Input id="c-owner" type="email" required value={form.ownerEmail}
                                        onChange={(e) => setForm((f) => ({ ...f, ownerEmail: e.target.value }))} />
                                </div>
                            </div>
                            <div className="space-y-1.5">
                                <div className="flex items-center justify-between gap-2">
                                    <Label htmlFor="c-owner-pw">Owner initial password</Label>
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        className="h-7 px-2 text-xs"
                                        onClick={() => {
                                            setForm((f) => ({ ...f, ownerPassword: generateStrongPassword() }));
                                            setShowPassword(true);
                                        }}
                                    >
                                        <RefreshCw className="mr-1 h-3 w-3" /> Generate password
                                    </Button>
                                </div>
                                <div className="relative flex items-center">
                                    <Input
                                        id="c-owner-pw"
                                        type={showPassword ? 'text' : 'password'}
                                        autoComplete="new-password"
                                        placeholder="Min 8 chars (leave blank if account exists)"
                                        value={form.ownerPassword}
                                        aria-invalid={pwTooShort}
                                        aria-describedby="c-owner-pw-hint"
                                        onChange={(e) => setForm((f) => ({ ...f, ownerPassword: e.target.value }))}
                                        className="pr-10"
                                    />
                                    <button
                                        type="button"
                                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                                        aria-pressed={showPassword}
                                        onClick={() => setShowPassword((v) => !v)}
                                        className="absolute right-0.5 inline-flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                    >
                                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                                    </button>
                                </div>
                                <p id="c-owner-pw-hint" className={`text-xs ${pwTooShort ? 'text-destructive' : 'text-muted-foreground'}`}>
                                    {pwTooShort
                                        ? 'Password must be at least 8 characters.'
                                        : 'Creates a confirmed login so the owner can sign in immediately on their college subdomain.'}
                                </p>
                            </div>
                            <div className="space-y-1.5">
                                <Label htmlFor="c-seats">Student seats</Label>
                                <Input id="c-seats" type="number" min={1} placeholder="No limit" value={form.seats} aria-invalid={seatsBad}
                                    onChange={(e) => setForm((f) => ({ ...f, seats: e.target.value }))} className="w-40" />
                            </div>
                            <DialogFooter>
                                <Button type="button" variant="outline" onClick={resetAndClose}>Cancel</Button>
                                <Button type="submit" disabled={create.isPending || seatsBad || pwTooShort}>
                                    {create.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Create college
                                </Button>
                            </DialogFooter>
                        </form>
                    </>
                )}
            </DialogContent>
        </Dialog>
    );
}

const CollegesPage = () => {
    const [q, setQ] = useState('');
    const [status, setStatus] = useState<'all' | CollegeStatus>('all');
    const [creating, setCreating] = useState(false);
    const { data, isLoading, isError, isFetching, error, refetch } = useQuery({ queryKey: ['colleges'], queryFn: collegesService.list });

    const rows = useMemo(() => (data ?? []).filter((c: CollegeSummary) =>
        (status === 'all' || c.status === status)
        && (!q.trim() || `${c.name} ${c.slug} ${c.ownerEmail ?? ''}`.toLowerCase().includes(q.trim().toLowerCase()))), [data, q, status]);
    const totals = useMemo(() => ({
        colleges: data?.length ?? 0,
        active: data?.filter((c) => c.status === 'active').length ?? 0,
        students: data?.reduce((n, c) => n + c.students, 0) ?? 0,
        attempts: data?.reduce((n, c) => n + c.attempts30d, 0) ?? 0,
    }), [data]);

    return (
        <div className="space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                    <h2 className="font-display text-3xl font-bold tracking-tight">Colleges</h2>
                    <p className="text-muted-foreground mt-1">Isolated subdomain portals, owner credentials, seat limits, and institutional usage.</p>
                </div>
                <Button onClick={() => setCreating(true)}><Plus className="mr-2 h-4 w-4" /> New college</Button>
            </div>

            <div className="rounded-xl border border-border bg-card overflow-hidden grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 lg:divide-x divide-border">
                {[
                    ['Colleges', totals.colleges, '#2A63BC'],
                    ['Active', totals.active, '#6FD3A8'],
                    ['Students', totals.students, '#F2C14E'],
                    ['Test attempts (30 days)', totals.attempts, '#A9D3EF'],
                ].map(([label, n, dot]) => (
                    <div key={label as string} className="p-4 sm:p-5 space-y-1">
                        <div className="flex items-center gap-2">
                            <span aria-hidden className="h-2 w-2 rounded-full" style={{ backgroundColor: dot as string }} />
                            <p className="text-xs font-medium text-muted-foreground">{label}</p>
                        </div>
                        <p className="text-2xl font-bold tabular-nums">{isError && !data ? '—' : n}</p>
                    </div>
                ))}
            </div>

            <Card>
                <CardHeader className="gap-3 border-b border-border/70 pb-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                        <CardTitle>All colleges</CardTitle>
                        <CardDescription>Open a college to manage seats, reset owner or staff credentials, suspend access, or configure modules.</CardDescription>
                    </div>
                    <div className="flex flex-wrap gap-2">
                        <div className="relative">
                            <Search className="absolute left-2.5 top-3 h-4 w-4 text-muted-foreground" />
                            <Input placeholder="Name, address or owner" value={q} onChange={(e) => setQ(e.target.value)} className="pl-8 w-56" aria-label="Search colleges" />
                        </div>
                        <select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value as typeof status)}
                            className="h-10 rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                            <option value="all">All statuses</option><option value="active">Active</option>
                            <option value="suspended">Suspended</option><option value="archived">Archived</option>
                        </select>
                    </div>
                </CardHeader>
                <CardContent className="pt-2">
                    {isLoading ? (
                        <div className="flex justify-center py-10"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
                    ) : isError ? (
                        <div role="alert" className="py-8 text-center space-y-3">
                            <p className="text-sm text-red-200">Could not load colleges: {(error as Error).message}</p>
                            <Button size="sm" variant="outline" disabled={isFetching} onClick={() => void refetch()}>
                                {isFetching ? 'Retrying…' : 'Retry'}
                            </Button>
                        </div>
                    ) : rows.length === 0 ? (
                        <div className="py-10 text-center text-sm text-muted-foreground">
                            <Building2 className="mx-auto mb-2 h-6 w-6" />{data?.length ? 'No college matches.' : 'No colleges yet. Create the first one.'}
                        </div>
                    ) : (
                        <div className="overflow-x-auto">
                            <Table>
                                <TableHeader><TableRow>
                                    <TableHead>College</TableHead><TableHead>Owner</TableHead><TableHead>Students / seats</TableHead>
                                    <TableHead className="text-right">Staff</TableHead><TableHead className="text-right">Waiting</TableHead>
                                    <TableHead className="text-right">Attempts 30d</TableHead><TableHead>Last activity</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Portal</TableHead>
                                </TableRow></TableHeader>
                                <TableBody>
                                    {rows.map((c) => (
                                        <TableRow key={c.id}>
                                            <TableCell>
                                                <Link
                                                    to={`/colleges/${c.id}`}
                                                    className="inline-flex min-h-9 flex-col justify-center font-medium text-foreground hover:text-primary hover:underline underline-offset-2"
                                                >
                                                    <span>{c.name}</span>
                                                    <span className="text-xs font-normal text-muted-foreground">{c.slug} · since {when(c.createdAt)}</span>
                                                </Link>
                                            </TableCell>
                                            <TableCell className="text-sm">{c.ownerEmail ?? '—'}</TableCell>
                                            <TableCell><SeatBar used={c.students} limit={c.seatLimit} /></TableCell>
                                            <TableCell className="text-right tabular-nums">{c.staff}</TableCell>
                                            <TableCell className="text-right tabular-nums" title="Roster entries not yet claimed (including students waiting for a seat)">{c.pendingRoster}</TableCell>
                                            <TableCell className="text-right tabular-nums">{c.attempts30d}</TableCell>
                                            <TableCell className="text-sm">{when(c.lastActivityAt)}</TableCell>
                                            <TableCell><Badge variant="outline" className={STATUS_STYLE[c.status]}>{c.status}</Badge></TableCell>
                                            <TableCell className="text-right">
                                                <Button variant="ghost" size="sm" asChild>
                                                    <a href={collegePortalUrl(c.slug)} target="_blank" rel="noreferrer" aria-label={`Open ${c.name} portal`}>
                                                        Open <ExternalLink className="ml-1.5 h-3.5 w-3.5" />
                                                    </a>
                                                </Button>
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        </div>
                    )}
                </CardContent>
            </Card>
            <NewCollegeDialog open={creating} onClose={() => setCreating(false)} />
        </div>
    );
};

export default CollegesPage;
