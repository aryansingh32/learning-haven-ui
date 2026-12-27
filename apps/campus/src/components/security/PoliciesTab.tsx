import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, Download, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { api, download, put } from '@/api/client';
import { EmptyState, ErrorNote, Loading } from '@/components/common';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { DELIVERY_MODE_META, type DeliveryMode, type SecuritySettings } from './types';

interface SebConfig {
  assignmentId: string;
  enabled: boolean;
  startUrl: string;
  allowedUrlPatterns: string[];
  prohibitedProcesses: string[];
  allowQuit: boolean;
  hasQuitPassword: boolean;
  allowScreenCapture: boolean;
  allowVirtualMachine: boolean;
  enablePrintScreen: boolean;
  browserViewMode: 'fullscreen' | 'window';
  configKey: string;
}

export function PoliciesTab({
  orgId,
  assignmentId,
  canManage,
}: {
  orgId: string;
  assignmentId: string;
  canManage: boolean;
}) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ['security-settings', orgId, assignmentId],
    queryFn: () =>
      api<SecuritySettings>(`/orgs/${orgId}/security/assignments/${assignmentId}/security-settings`),
    enabled: Boolean(assignmentId),
  });

  const [form, setForm] = useState<SecuritySettings | null>(null);
  useEffect(() => {
    if (q.data) setForm(q.data);
  }, [q.data]);

  const saveMut = useMutation({
    mutationFn: (s: SecuritySettings) =>
      put<SecuritySettings>(`/orgs/${orgId}/security/assignments/${assignmentId}/security-settings`, {
        deliveryMode: s.deliveryMode,
        blockPrint: s.blockPrint,
        detectDevtools: s.detectDevtools,
        detectMultiScreen: s.detectMultiScreen,
        requireScreenSharePerm: s.requireScreenSharePerm,
        singleActiveSession: s.singleActiveSession,
        webcamDisclosureText: s.webcamDisclosureText ?? '',
        screenDisclosureText: s.screenDisclosureText ?? '',
      }),
    onSuccess: (updated) => {
      setForm(updated);
      toast.success('Security policy saved.');
      void qc.invalidateQueries({ queryKey: ['security-settings', orgId, assignmentId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!assignmentId) {
    return <EmptyState title="Select an assignment">Pick an assignment to configure delivery mode and disclosures.</EmptyState>;
  }
  if (q.isLoading || !form) return <Loading label="Loading security policy…" />;
  if (q.error) return <ErrorNote error={q.error} onRetry={() => void q.refetch()} />;

  return (
    <form
      className="space-y-5 rounded-lg border bg-card p-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (!canManage) return;
        saveMut.mutate(form);
      }}
    >
      <div className="space-y-2">
        <Label>Delivery mode</Label>
        <div className="grid gap-3 sm:grid-cols-2">
          {(Object.keys(DELIVERY_MODE_META) as DeliveryMode[]).map((mode) => {
            const active = form.deliveryMode === mode;
            return (
              <button
                key={mode}
                type="button"
                disabled={!canManage}
                onClick={() => setForm({ ...form, deliveryMode: mode })}
                className={`min-h-11 rounded-lg border p-3 text-left text-sm transition-colors ${
                  active ? 'border-primary bg-primary/5' : 'hover:bg-muted/40'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">{DELIVERY_MODE_META[mode].label}</span>
                  {mode === 'seb_pending_ext' && <Badge variant="warning">Pending extension</Badge>}
                </div>
                <p className="mt-1 text-xs text-muted-foreground">{DELIVERY_MODE_META[mode].description}</p>
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {([
          ['blockPrint', 'Block print & print shortcut'],
          ['detectDevtools', 'Log browser devtools signal'],
          ['detectMultiScreen', 'Log multiple-screen signal'],
          ['requireScreenSharePerm', 'Request browser screen-share permission signal'],
          ['singleActiveSession', 'Single active session guard (flag concurrent logins)'],
        ] as const).map(([key, label]) => (
          <div key={key} className="flex min-h-11 items-center justify-between gap-3 rounded-md border p-3">
            <Label htmlFor={`sec-sw-${key}`} className="cursor-pointer">{label}</Label>
            <Switch
              id={`sec-sw-${key}`}
              disabled={!canManage}
              checked={form[key]}
              onCheckedChange={(checked) => setForm({ ...form, [key]: checked })}
            />
          </div>
        ))}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="sec-webcam-disc">Webcam disclosure text (shown to candidates)</Label>
          <Textarea
            id="sec-webcam-disc"
            disabled={!canManage}
            value={form.webcamDisclosureText ?? ''}
            onChange={(e) => setForm({ ...form, webcamDisclosureText: e.target.value })}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="sec-screen-disc">Screen-share disclosure text (shown to candidates)</Label>
          <Textarea
            id="sec-screen-disc"
            disabled={!canManage}
            value={form.screenDisclosureText ?? ''}
            onChange={(e) => setForm({ ...form, screenDisclosureText: e.target.value })}
          />
        </div>
      </div>

      {canManage && (
        <Button type="submit" className="min-h-11" disabled={saveMut.isPending}>
          {saveMut.isPending ? 'Saving…' : 'Save policy'}
        </Button>
      )}
      <SebConfigSection orgId={orgId} assignmentId={assignmentId} canManage={canManage} />
    </form>
  );
}

function SebConfigSection({ orgId, assignmentId, canManage }: { orgId: string; assignmentId: string; canManage: boolean }) {
  const qc = useQueryClient();
  const sebQuery = useQuery({
    queryKey: ['seb-config', orgId, assignmentId],
    queryFn: () => api<{ config: SebConfig | null; clientNotice: string }>(`/orgs/${orgId}/security/assignments/${assignmentId}/seb`),
    enabled: Boolean(assignmentId),
  });
  const [startUrl, setStartUrl] = useState('');
  const [allowedUrls, setAllowedUrls] = useState('');
  const [quitPassword, setQuitPassword] = useState('');
  const [allowVm, setAllowVm] = useState(false);
  const [allowCapture, setAllowCapture] = useState(false);

  useEffect(() => {
    const c = sebQuery.data?.config;
    if (!c) return;
    setStartUrl(c.startUrl);
    setAllowedUrls(c.allowedUrlPatterns.join('\n'));
    setAllowVm(c.allowVirtualMachine);
    setAllowCapture(c.allowScreenCapture);
  }, [sebQuery.data?.config]);

  const saveSeb = useMutation({
    mutationFn: () =>
      put<{ config: SebConfig }>(`/orgs/${orgId}/security/assignments/${assignmentId}/seb`, {
        enabled: true,
        ...(startUrl.trim() ? { startUrl: startUrl.trim() } : {}),
        allowedUrlPatterns: allowedUrls.split('\n').map((s) => s.trim()).filter(Boolean),
        ...(quitPassword.trim() ? { quitPassword: quitPassword.trim() } : {}),
        allowVirtualMachine: allowVm,
        allowScreenCapture: allowCapture,
      }),
    onSuccess: () => {
      setQuitPassword('');
      toast.success('Safe Exam Browser (.seb) configuration saved.');
      void qc.invalidateQueries({ queryKey: ['seb-config', orgId, assignmentId] });
      void qc.invalidateQueries({ queryKey: ['security-settings', orgId, assignmentId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const cfg = sebQuery.data?.config;

  return (
    <div className="space-y-4 border-t pt-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-primary" aria-hidden />
          <h3 className="text-sm font-semibold">Safe Exam Browser (.seb) configuration</h3>
        </div>
        {cfg && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="min-h-11"
            onClick={() => void download(`/orgs/${orgId}/security/assignments/${assignmentId}/seb/download`, `exam-${assignmentId.slice(0, 8)}.seb`).catch((e: Error) => toast.error(e.message))}
          >
            <Download className="mr-1.5 h-4 w-4" aria-hidden /> Download .seb
          </Button>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        {sebQuery.data?.clientNotice ?? 'OS-level lockdown executes inside the official Safe Exam Browser desktop client once installed on student devices.'}
      </p>
      {cfg?.configKey && (
        <div className="flex flex-wrap items-center gap-2 rounded-md border bg-muted/40 px-3 py-2 text-xs">
          <span className="font-medium text-muted-foreground">ConfigKey:</span>
          <code className="break-all font-mono text-foreground">{cfg.configKey}</code>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="min-h-9"
            aria-label="Copy SEB ConfigKey"
            onClick={() => {
              void navigator.clipboard?.writeText(cfg.configKey);
              toast.success('ConfigKey copied.');
            }}
          >
            <Copy className="h-3.5 w-3.5" />
          </Button>
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="seb-start-url">Start URL (optional)</Label>
          <Input id="seb-start-url" disabled={!canManage} value={startUrl} onChange={(e) => setStartUrl(e.target.value)} placeholder="Defaults to exam URL" />
        </div>
        <div className="space-y-1">
          <Label htmlFor="seb-quit-pw">Quit password {cfg?.hasQuitPassword ? '(leave blank to keep)' : '(optional)'}</Label>
          <Input id="seb-quit-pw" type="password" disabled={!canManage} value={quitPassword} onChange={(e) => setQuitPassword(e.target.value)} placeholder="Minimum 4 characters" />
        </div>
      </div>
      <div className="space-y-1">
        <Label htmlFor="seb-allowed-urls">Allowed URL patterns (one per line)</Label>
        <Textarea id="seb-allowed-urls" disabled={!canManage} rows={2} value={allowedUrls} onChange={(e) => setAllowedUrls(e.target.value)} placeholder="https://campus.example.edu/*" />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex min-h-11 items-center justify-between gap-3 rounded-md border p-3">
          <Label htmlFor="seb-vm">Allow virtual machines</Label>
          <Switch id="seb-vm" disabled={!canManage} checked={allowVm} onCheckedChange={setAllowVm} />
        </div>
        <div className="flex min-h-11 items-center justify-between gap-3 rounded-md border p-3">
          <Label htmlFor="seb-cap">Allow screen capture</Label>
          <Switch id="seb-cap" disabled={!canManage} checked={allowCapture} onCheckedChange={setAllowCapture} />
        </div>
      </div>
      {canManage && (
        <Button type="button" variant="outline" className="min-h-11" disabled={saveSeb.isPending} onClick={() => saveSeb.mutate()}>
          {saveSeb.isPending ? 'Generating .seb…' : cfg ? 'Update .seb configuration' : 'Generate .seb configuration'}
        </Button>
      )}
    </div>
  );
}
