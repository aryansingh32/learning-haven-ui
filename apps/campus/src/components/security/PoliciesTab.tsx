import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api, put } from '@/api/client';
import { EmptyState, ErrorNote, Loading } from '@/components/common';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { DELIVERY_MODE_META, type DeliveryMode, type SecuritySettings } from './types';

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
    </form>
  );
}
