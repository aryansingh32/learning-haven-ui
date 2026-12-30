import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { AlertCircle, Blocks, Loader2, Lock, Save, Settings2 } from 'lucide-react';
import { collegesService, type CollegeModuleState } from '../../services/colleges.service';
import { useConfirm } from '@/components/ConfirmDialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';

function parsePlainObject(raw: string, fieldName: string): { ok: true; value: Record<string, unknown> } | { ok: false; error: string } {
    const trimmed = raw.trim();
    if (!trimmed) return { ok: true, value: {} };
    try {
        const parsed = JSON.parse(trimmed);
        if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
            return { ok: false, error: `${fieldName} must be a JSON object (e.g. {"maxQuestions": 5000}).` };
        }
        return { ok: true, value: parsed as Record<string, unknown> };
    } catch {
        return { ok: false, error: `${fieldName} contains invalid JSON.` };
    }
}

function ModuleConfigDialog({
    orgId,
    module,
    onClose,
    onSaved,
}: {
    orgId: string;
    module: CollegeModuleState | null;
    onClose: () => void;
    onSaved: () => void;
}) {
    const [limitsText, setLimitsText] = useState('{}');
    const [defaultsText, setDefaultsText] = useState('{}');
    const [validationError, setValidationError] = useState<string | null>(null);
    const [loadedId, setLoadedId] = useState<string | null>(null);

    if (module && module.id !== loadedId) {
        setLoadedId(module.id);
        setLimitsText(JSON.stringify(module.limits ?? {}, null, 2));
        setDefaultsText(JSON.stringify(module.defaults ?? {}, null, 2));
        setValidationError(null);
    }
    if (!module && loadedId !== null) {
        setLoadedId(null);
    }

    const save = useMutation({
        mutationFn: (payload: { limits: Record<string, unknown>; defaults: Record<string, unknown> }) =>
            collegesService.updateModule(orgId, module!.id, payload),
        onSuccess: () => {
            toast.success(`Saved limits and defaults for ${module?.name}`);
            onSaved();
            onClose();
        },
        onError: (e: Error) => toast.error(e.message),
    });

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        if (!module || module.alwaysOn) return;
        const limits = parsePlainObject(limitsText, 'Limits');
        if (!limits.ok) {
            setValidationError(limits.error);
            return;
        }
        const defaults = parsePlainObject(defaultsText, 'Defaults');
        if (!defaults.ok) {
            setValidationError(defaults.error);
            return;
        }
        setValidationError(null);
        save.mutate({ limits: limits.value, defaults: defaults.value });
    };

    return (
        <Dialog open={Boolean(module)} onOpenChange={(open) => { if (!open && !save.isPending) onClose(); }}>
            <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>{module?.name} configuration</DialogTitle>
                    <DialogDescription>
                        {module?.alwaysOn
                            ? 'Core modules use manifest defaults and cannot be overridden per college.'
                            : 'Configure per-college JSON limits and default settings. Keys omitted keep their existing values.'}
                    </DialogDescription>
                </DialogHeader>
                {module && (
                    <form onSubmit={handleSubmit} className="space-y-4">
                        <div className="space-y-1.5">
                            <Label htmlFor="mod-limits">Limits (JSON object)</Label>
                            <Textarea
                                id="mod-limits"
                                rows={6}
                                spellCheck={false}
                                readOnly={module.alwaysOn}
                                value={limitsText}
                                onChange={(e) => { setLimitsText(e.target.value); setValidationError(null); }}
                                className="font-mono text-xs"
                            />
                        </div>
                        <div className="space-y-1.5">
                            <Label htmlFor="mod-defaults">Defaults (JSON object)</Label>
                            <Textarea
                                id="mod-defaults"
                                rows={6}
                                spellCheck={false}
                                readOnly={module.alwaysOn}
                                value={defaultsText}
                                onChange={(e) => { setDefaultsText(e.target.value); setValidationError(null); }}
                                className="font-mono text-xs"
                            />
                        </div>
                        {validationError && (
                            <p role="alert" className="text-xs text-destructive">{validationError}</p>
                        )}
                        <DialogFooter className="gap-2 sm:gap-0">
                            <Button type="button" variant="outline" onClick={onClose} disabled={save.isPending}>
                                {module.alwaysOn ? 'Close' : 'Cancel'}
                            </Button>
                            {!module.alwaysOn && (
                                <Button type="submit" disabled={save.isPending}>
                                    {save.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                                    Save configuration
                                </Button>
                            )}
                        </DialogFooter>
                    </form>
                )}
            </DialogContent>
        </Dialog>
    );
}

export function CollegeModulesTab({ id }: { id: string }) {
    const qc = useQueryClient();
    const { confirm, dialog: confirmDialog } = useConfirm();
    const [configuring, setConfiguring] = useState<CollegeModuleState | null>(null);
    const [togglingIds, setTogglingIds] = useState<Set<string>>(() => new Set());

    const query = useQuery({
        queryKey: ['college-modules', id],
        queryFn: () => collegesService.modules(id),
    });

    const toggle = useMutation({
        mutationFn: ({ moduleId, enabled }: { moduleId: string; enabled: boolean }) =>
            collegesService.updateModule(id, moduleId, { enabled }),
        onMutate: ({ moduleId }) => {
            setTogglingIds((prev) => new Set(prev).add(moduleId));
        },
        onSuccess: (_data, vars) => {
            const label = query.data?.modules.find((m) => m.id === vars.moduleId)?.name ?? vars.moduleId;
            toast.success(`${label} ${vars.enabled ? 'enabled' : 'disabled'} for this college`);
            void qc.invalidateQueries({ queryKey: ['college-modules', id] });
        },
        onError: (e: Error) => toast.error(e.message),
        onSettled: (_data, _error, vars) => {
            setTogglingIds((prev) => {
                const next = new Set(prev);
                next.delete(vars.moduleId);
                return next;
            });
        },
    });

    if (query.isLoading) {
        return (
            <Card>
                <CardContent className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
                    <Loader2 className="h-5 w-5 animate-spin" /> Loading modules…
                </CardContent>
            </Card>
        );
    }

    if (query.isError) {
        return (
            <Card>
                <CardContent className="py-10 text-center space-y-3" role="alert">
                    <AlertCircle className="h-6 w-6 text-red-300 mx-auto" />
                    <p className="text-sm text-red-200">Could not load module controls: {(query.error as Error)?.message ?? 'Request failed'}</p>
                    <Button size="sm" variant="outline" disabled={query.isFetching} onClick={() => void query.refetch()}>
                        {query.isFetching ? 'Retrying…' : 'Retry'}
                    </Button>
                </CardContent>
            </Card>
        );
    }

    const controlsAvailable = query.data?.controlsAvailable !== false;
    const modules = query.data?.modules ?? [];
    if (modules.length === 0) {
        return (
            <Card>
                <CardContent className="py-10 text-center text-sm text-muted-foreground">
                    <Blocks className="h-8 w-8 mx-auto mb-2 opacity-40" />
                    No modules returned for this college.
                </CardContent>
            </Card>
        );
    }

    const enabledCount = modules.filter((m) => m.enabled).length;
    const alwaysOnCount = modules.filter((m) => m.alwaysOn).length;
    const globalOffCount = modules.filter((m) => !m.globalEnabled).length;

    return (
        <Card>
            <CardHeader>
                <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                        <CardTitle className="flex items-center gap-2"><Blocks className="h-4 w-4" /> Module controls</CardTitle>
                        <CardDescription>
                            Attach or detach modules and override per-college limits and defaults. Disabling a module never deletes data, and running exams always finish.
                        </CardDescription>
                    </div>
                    <div className="flex flex-wrap gap-2 text-xs">
                        <Badge variant="secondary">{enabledCount}/{modules.length} active</Badge>
                        <Badge variant="outline">{alwaysOnCount} core always-on</Badge>
                        {globalOffCount > 0 && <Badge variant="destructive">{globalOffCount} globally off</Badge>}
                    </div>
                </div>
            </CardHeader>
            <CardContent className="space-y-3">
                {!controlsAvailable && (
                    <div role="status" className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-200">
                        Per-college module overrides and 30-day usage counters require database migration <code className="font-mono text-xs">20261226000003_s2_module_controls.sql</code>. Showing default module state (read-only until migrated).
                    </div>
                )}
                {modules.map((m) => {
                    const orgEnabled = m.alwaysOn ? true : (m.orgOverride ?? true);
                    const usageEntries = Object.entries(m.usage30d ?? {});
                    const hasLimits = Object.keys(m.limits ?? {}).length > 0;
                    const hasDefaults = Object.keys(m.defaults ?? {}).length > 0;
                    return (
                        <div
                            key={m.id}
                            className={`rounded-lg border p-4 space-y-3 ${!m.enabled ? 'border-amber-500/40 bg-amber-500/5' : 'bg-card'}`}
                        >
                            <div className="flex flex-wrap items-start justify-between gap-3">
                                <div className="min-w-0 flex-1 space-y-1">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <span className="font-medium">{m.name}</span>
                                        <code className="rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">{m.id}</code>
                                        {m.alwaysOn && (
                                            <Badge variant="outline" className="bg-blue-500/10 text-blue-300 border-blue-500/30">
                                                <Lock className="mr-1 h-3 w-3" /> Always on
                                            </Badge>
                                        )}
                                        {!m.globalEnabled && (
                                            <Badge variant="destructive">Globally disabled</Badge>
                                        )}
                                        {!m.alwaysOn && m.globalEnabled && !m.enabled && (
                                            <Badge variant="outline" className="border-amber-500/40 text-amber-300">Disabled for college</Badge>
                                        )}
                                    </div>
                                    {m.featureFlag && (
                                        <p className="text-xs text-muted-foreground">
                                            Kill switch: <code className="font-mono">{m.featureFlag}</code>
                                            {!m.globalEnabled && ' (turned off globally in Control Centre)'}
                                        </p>
                                    )}
                                    {m.alwaysOn && (
                                        <p className="text-xs text-muted-foreground">Core module required for tenancy, exams in progress, or audit logs.</p>
                                    )}
                                </div>
                                <div className="flex items-center gap-3 shrink-0">
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        disabled={!controlsAvailable && !m.alwaysOn}
                                        onClick={() => setConfiguring(m)}
                                    >
                                        <Settings2 className="mr-1.5 h-3.5 w-3.5" />
                                        {m.alwaysOn ? 'View config' : 'Limits & defaults'}
                                    </Button>
                                    <Switch
                                        checked={orgEnabled}
                                        disabled={m.alwaysOn || !controlsAvailable || togglingIds.has(m.id)}
                                        aria-label={`${m.name} enabled for this college`}
                                        onCheckedChange={async (nextEnabled) => {
                                            if (nextEnabled || await confirm({
                                                title: `Disable ${m.name}?`,
                                                description: 'New writes and starts for this module will stop for this college. Existing data stays intact and running exams continue to completion.',
                                                confirmLabel: 'Disable module',
                                                variant: 'destructive',
                                            })) {
                                                toggle.mutate({ moduleId: m.id, enabled: nextEnabled });
                                            }
                                        }}
                                    />
                                </div>
                            </div>

                            {(usageEntries.length > 0 || hasLimits || hasDefaults || m.extDependencies.length > 0) && (
                                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t pt-2.5 text-xs text-muted-foreground">
                                    {usageEntries.length > 0 && (
                                        <span className="tabular-nums">
                                            30d usage: {usageEntries.map(([metric, total]) => `${metric} (${total})`).join(', ')}
                                        </span>
                                    )}
                                    {hasLimits && (
                                        <span className="font-mono truncate max-w-full">
                                            limits: {JSON.stringify(m.limits)}
                                        </span>
                                    )}
                                    {hasDefaults && (
                                        <span className="font-mono truncate max-w-full">
                                            defaults: {JSON.stringify(m.defaults)}
                                        </span>
                                    )}
                                    {m.extDependencies.length > 0 && (
                                        <span>Dependencies: {m.extDependencies.join(', ')}</span>
                                    )}
                                </div>
                            )}
                        </div>
                    );
                })}
                <ModuleConfigDialog
                    orgId={id}
                    module={configuring}
                    onClose={() => setConfiguring(null)}
                    onSaved={() => void qc.invalidateQueries({ queryKey: ['college-modules', id] })}
                />
                {confirmDialog}
            </CardContent>
        </Card>
    );
}
