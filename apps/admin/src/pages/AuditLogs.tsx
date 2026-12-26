import { useState, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { adminService } from '../services/admin.service';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { AlertCircle, Eye, Loader2, Shield, X } from 'lucide-react';

interface AuditLogEntry {
    id?: string;
    admin_id?: string | null;
    admin?: { full_name?: string | null; email?: string | null } | null;
    admin_email?: string | null;
    user_email?: string | null;
    action: string;
    resource_type?: string | null;
    resource_id?: string | null;
    target_type?: string | null;
    target_id?: string | null;
    old_value?: unknown;
    new_value?: unknown;
    details?: unknown;
    ip_address?: string | null;
    created_at: string;
}

interface AuditLogsResponse {
    logs: AuditLogEntry[];
    total?: number;
    page?: number;
    total_pages?: number;
}

const SENSITIVE_KEY_PATTERN = /(secret|token|password|passwd|api[_-]?key|authorization|cookie|credential|private[_-]?key|service[_-]?role|access[_-]?key|webhook|jwt|bearer|openai|gemini|anthropic|razorpay|stripe|resend|whatsapp|smtp|client[_-]?secret|signing[_-]?key|anon[_-]?key)/i;
const SENSITIVE_VALUE_PATTERN = /^(bearer\s+.+|sk-[a-z0-9_-]{12,}|AIza[0-9A-Za-z_-]{20,}|ghp_[a-zA-Z0-9]{20,}|whsec_[a-zA-Z0-9_-]{12,}|rzp_(test|live)_[a-zA-Z0-9]{8,}|re_[a-zA-Z0-9_]{12,}|eyJ[A-Za-z0-9_-]+\.eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i;

function redactValue(value: unknown, depth = 0): unknown {
    if (depth > 8) return '[truncated]';
    if (value === null || value === undefined) return value;
    if (typeof value === 'string') {
        const trimmed = value.trim();
        if (SENSITIVE_VALUE_PATTERN.test(trimmed)) return '[redacted]';
        return value;
    }
    if (Array.isArray(value)) {
        return value.map((item) => redactValue(item, depth + 1));
    }
    if (typeof value === 'object') {
        const out: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
            if (SENSITIVE_KEY_PATTERN.test(k)) {
                out[k] = '[redacted]';
            } else {
                out[k] = redactValue(v, depth + 1);
            }
        }
        return out;
    }
    return value;
}

function summarizeDetails(log: AuditLogEntry): string {
    const raw = log.details ?? log.new_value ?? log.old_value;
    if (raw === null || raw === undefined || raw === '') return '—';
    const safe = redactValue(raw);
    if (typeof safe === 'string') return safe;
    const text = JSON.stringify(safe);
    return text === '{}' ? '—' : text;
}

const formatActor = (log: AuditLogEntry) =>
    log.admin?.email ?? log.admin?.full_name ?? log.admin_email ?? log.user_email ?? (log.admin_id ? log.admin_id.slice(0, 8) : 'System');

const formatTarget = (log: AuditLogEntry) => {
    const type = log.resource_type ?? log.target_type ?? '—';
    const id = log.resource_id ?? log.target_id;
    return `${type}${id ? ` #${id.slice(0, 8)}` : ''}`;
};

const AuditLogs = () => {
    const [page, setPage] = useState(1);
    const [selected, setSelected] = useState<AuditLogEntry | null>(null);

    // Filters state
    const [actionFilter, setActionFilter] = useState('');
    const [adminIdFilter, setAdminIdFilter] = useState('');
    const [fromDate, setFromDate] = useState('');
    const [toDate, setToDate] = useState('');

    // Debounced values for API
    const [debouncedFilters, setDebouncedFilters] = useState({
        action: '', admin_id: '', from_date: '', to_date: ''
    });

    useEffect(() => {
        const timer = setTimeout(() => {
            setDebouncedFilters({
                action: actionFilter.trim(),
                admin_id: adminIdFilter.trim(),
                from_date: fromDate,
                to_date: toDate
            });
            setPage(1);
        }, 300);
        return () => clearTimeout(timer);
    }, [actionFilter, adminIdFilter, fromDate, toDate]);

    const { data, isLoading, isError, isFetching, error, refetch } = useQuery<AuditLogsResponse>({
        queryKey: ['admin-logs', page, debouncedFilters],
        queryFn: async () => {
            const params = new URLSearchParams();
            if (debouncedFilters.action) params.append('action', debouncedFilters.action);
            if (debouncedFilters.admin_id) params.append('admin_id', debouncedFilters.admin_id);
            if (debouncedFilters.from_date) params.append('from_date', debouncedFilters.from_date);
            if (debouncedFilters.to_date) params.append('to_date', debouncedFilters.to_date);
            params.append('page', page.toString());
            params.append('limit', '25');

            const res = await adminService.api.get<AuditLogsResponse | AuditLogEntry[]>(`/admin/logs?${params.toString()}`);
            if (Array.isArray(res.data)) return { logs: res.data };
            return res.data;
        },
    });

    const logs = data?.logs ?? [];
    const totalPages = data?.total_pages ?? 0;
    const totalCount = data?.total;
    const hasActiveFilters = Boolean(actionFilter || adminIdFilter || fromDate || toDate);

    const getActionColor = (action: string) => {
        const lower = action?.toLowerCase() ?? '';
        if (lower.includes('delete') || lower.includes('ban')) return 'bg-destructive/15 text-red-300 border-destructive/30';
        if (lower.includes('create') || lower.includes('add')) return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
        if (lower.includes('update') || lower.includes('edit')) return 'bg-blue-500/15 text-blue-300 border-blue-500/30';
        return 'bg-muted text-muted-foreground border-border';
    };

    const clearFilters = () => {
        setActionFilter('');
        setAdminIdFilter('');
        setFromDate('');
        setToDate('');
    };

    return (
        <div className="space-y-6">
            <div>
                <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">Audit Logs</h2>
                <p className="text-muted-foreground mt-1">Track administrative actions and system events. Sensitive keys and tokens are redacted.</p>
            </div>

            <Card className="p-4 border-0 shadow-md">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 items-end">
                    <div className="space-y-2">
                        <Label htmlFor="audit-action">Action</Label>
                        <Input
                            id="audit-action"
                            placeholder="Filter by action..."
                            value={actionFilter}
                            onChange={(e) => setActionFilter(e.target.value)}
                        />
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="audit-admin-id">Admin ID</Label>
                        <Input
                            id="audit-admin-id"
                            placeholder="Filter by Admin UUID..."
                            value={adminIdFilter}
                            onChange={(e) => setAdminIdFilter(e.target.value)}
                        />
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="audit-from">From Date</Label>
                        <Input
                            id="audit-from"
                            type="date"
                            value={fromDate}
                            onChange={(e) => setFromDate(e.target.value)}
                        />
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="audit-to">To Date</Label>
                        <Input
                            id="audit-to"
                            type="date"
                            value={toDate}
                            onChange={(e) => setToDate(e.target.value)}
                        />
                    </div>
                    <Button variant="outline" onClick={clearFilters} disabled={!hasActiveFilters} className="w-full">
                        <X className="mr-2 h-4 w-4" /> Clear Filters
                    </Button>
                </div>
            </Card>

            <Card className="border-0 shadow-md">
                <CardContent className="p-0 overflow-x-auto">
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Action</TableHead>
                                <TableHead>Admin</TableHead>
                                <TableHead>Target</TableHead>
                                <TableHead>Details</TableHead>
                                <TableHead>Timestamp</TableHead>
                                <TableHead className="w-12"><span className="sr-only">Inspect</span></TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {isLoading ? (
                                <TableRow>
                                    <TableCell colSpan={6} className="h-28 text-center">
                                        <Loader2 className="h-6 w-6 animate-spin mx-auto text-muted-foreground" />
                                        <p className="text-xs text-muted-foreground mt-2">Loading audit logs…</p>
                                    </TableCell>
                                </TableRow>
                            ) : isError ? (
                                <TableRow>
                                    <TableCell colSpan={6} className="h-28 text-center">
                                        <div role="alert" className="space-y-2 py-2">
                                            <AlertCircle className="h-5 w-5 text-red-300 mx-auto" />
                                            <p className="text-sm text-red-200">
                                                Could not load audit logs{(error as any)?.response?.data?.error ? `: ${(error as any).response.data.error}` : '.'}
                                            </p>
                                            <Button size="sm" variant="outline" disabled={isFetching} onClick={() => void refetch()}>
                                                {isFetching ? 'Retrying…' : 'Retry'}
                                            </Button>
                                        </div>
                                    </TableCell>
                                </TableRow>
                            ) : !logs.length ? (
                                <TableRow>
                                    <TableCell colSpan={6} className="h-28 text-center text-muted-foreground">
                                        <Shield className="mx-auto h-8 w-8 mb-2 opacity-30" />
                                        <p>{hasActiveFilters ? 'No audit logs match your current filters.' : 'No audit logs found.'}</p>
                                    </TableCell>
                                </TableRow>
                            ) : (
                                logs.map((log, i) => (
                                    <TableRow key={log.id ?? `${log.created_at}-${i}`}>
                                        <TableCell>
                                            <Badge variant="outline" className={getActionColor(log.action)}>
                                                {log.action}
                                            </Badge>
                                        </TableCell>
                                        <TableCell className="text-sm whitespace-nowrap">{formatActor(log)}</TableCell>
                                        <TableCell className="text-sm text-muted-foreground whitespace-nowrap">{formatTarget(log)}</TableCell>
                                        <TableCell className="text-xs font-mono text-muted-foreground max-w-[240px] truncate">
                                            {summarizeDetails(log)}
                                        </TableCell>
                                        <TableCell className="text-xs text-muted-foreground whitespace-nowrap tabular-nums">
                                            {new Date(log.created_at).toLocaleString()}
                                        </TableCell>
                                        <TableCell>
                                            <Button
                                                size="icon"
                                                variant="ghost"
                                                aria-label={`Inspect ${log.action} log entry`}
                                                onClick={() => setSelected(log)}
                                            >
                                                <Eye className="h-4 w-4" />
                                            </Button>
                                        </TableCell>
                                    </TableRow>
                                ))
                            )}
                        </TableBody>
                    </Table>
                </CardContent>
            </Card>

            <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-muted-foreground tabular-nums">
                    {typeof totalCount === 'number' ? `${totalCount} ${totalCount === 1 ? 'event' : 'events'}` : ''}
                </p>
                <div className="flex items-center space-x-2">
                    <Button variant="outline" size="sm" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page === 1 || isLoading}>
                        Previous
                    </Button>
                    <div className="text-sm font-medium tabular-nums">
                        Page {page}{totalPages > 0 ? ` of ${totalPages}` : ''}
                    </div>
                    <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setPage((p) => p + 1)}
                        disabled={isLoading || (totalPages > 0 ? page >= totalPages : logs.length < 25)}
                    >
                        Next
                    </Button>
                </div>
            </div>

            <Dialog open={Boolean(selected)} onOpenChange={(o) => { if (!o) setSelected(null); }}>
                <DialogContent className="max-w-xl max-h-[85vh] overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle>{selected?.action}</DialogTitle>
                        <DialogDescription>
                            {selected ? `${formatActor(selected)} · ${formatTarget(selected)} · ${new Date(selected.created_at).toLocaleString()}` : ''}
                        </DialogDescription>
                    </DialogHeader>
                    {selected && (
                        <div className="space-y-4 text-xs">
                            {selected.ip_address && (
                                <p className="text-muted-foreground">IP address: <span className="font-mono text-foreground">{selected.ip_address}</span></p>
                            )}
                            {selected.old_value != null && (
                                <div className="space-y-1">
                                    <p className="font-medium text-foreground">Previous value (redacted)</p>
                                    <pre className="rounded-md border bg-muted/40 p-3 overflow-x-auto">{JSON.stringify(redactValue(selected.old_value), null, 2)}</pre>
                                </div>
                            )}
                            {(selected.new_value != null || selected.details != null) && (
                                <div className="space-y-1">
                                    <p className="font-medium text-foreground">Payload / details (redacted)</p>
                                    <pre className="rounded-md border bg-muted/40 p-3 overflow-x-auto">{JSON.stringify(redactValue(selected.new_value ?? selected.details), null, 2)}</pre>
                                </div>
                            )}
                            {selected.old_value == null && selected.new_value == null && selected.details == null && (
                                <p className="text-muted-foreground">No additional payload recorded for this event.</p>
                            )}
                        </div>
                    )}
                </DialogContent>
            </Dialog>
        </div>
    );
};

export default AuditLogs;
