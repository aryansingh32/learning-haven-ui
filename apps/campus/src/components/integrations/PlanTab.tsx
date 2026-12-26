import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Save } from 'lucide-react';
import { toast } from 'sonner';
import { api, put } from '@/api/client';
import { ErrorNote, formatDateTime, Stat } from '@/components/common';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import type { PlanResponse } from './types';

export function PlanTab({ orgId }: { orgId: string }) {
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: ['integrations-plan', orgId],
    queryFn: () => api<PlanResponse>(`/orgs/${orgId}/integrations/plan`),
  });

  const [planCode, setPlanCode] = useState<'pilot' | 'standard' | 'pro' | 'enterprise'>('standard');
  const [seatLimit, setSeatLimit] = useState<string>('');
  const [retentionDays, setRetentionDays] = useState<string>('90');
  const [legalHold, setLegalHold] = useState(false);

  useEffect(() => {
    if (!query.data) return;
    setPlanCode(query.data.plan.planCode);
    setSeatLimit(query.data.plan.seatLimit ? String(query.data.plan.seatLimit) : '');
    setRetentionDays(String(query.data.plan.retentionDays));
    setLegalHold(query.data.plan.legalHold);
  }, [query.data]);

  const saveMutation = useMutation({
    mutationFn: () =>
      put(`/orgs/${orgId}/integrations/plan`, {
        planCode,
        seatLimit: seatLimit.trim() ? Number(seatLimit) : null,
        retentionDays: Number(retentionDays) || 90,
        legalHold,
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['integrations-plan', orgId] });
      toast.success('Plan entitlements saved.');
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Could not update plan.'),
  });

  if (query.isLoading) return <div className="h-56 animate-pulse rounded-lg bg-muted" aria-busy="true" />;
  if (query.error) return <ErrorNote error={query.error} onRetry={() => void query.refetch()} />;

  const data = query.data!;

  return (
    <div className="min-w-0 space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Plan Tier" value={data.plan.planCode.toUpperCase()} hint={data.plan.configured ? 'Explicitly assigned' : 'Default fallback'} />
        <Stat label="Seat Limit" value={data.plan.seatLimit ?? 'Unlimited'} />
        <Stat label="Evidence Retention" value={`${data.plan.retentionDays}d`} hint={data.plan.legalHold ? 'Legal hold active' : 'Auto-purge eligible'} tone={data.plan.legalHold ? 'warning' : undefined} />
        <Stat label="Updated" value={data.plan.updatedAt ? formatDateTime(data.plan.updatedAt) : '—'} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Module Bundle &amp; Subscription Controls</CardTitle>
          <CardDescription>
            {data.canEditPlan
              ? 'Platform admin access verified. Adjust tier, seats, and evidence retention below.'
              : 'Read-only view. Only Forge platform administrators can modify subscription entitlements.'}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {data.plan.moduleBundle.map((m) => (
              <Badge key={m} variant="secondary" className="font-mono text-xs">
                {m}
              </Badge>
            ))}
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="plan-code">Plan tier</Label>
              <select
                id="plan-code"
                disabled={!data.canEditPlan}
                value={planCode}
                onChange={(e) => setPlanCode(e.target.value as typeof planCode)}
                className="min-h-11 w-full rounded-md border bg-background px-3 text-sm disabled:opacity-60"
              >
                <option value="pilot">Pilot</option>
                <option value="standard">Standard</option>
                <option value="pro">Pro</option>
                <option value="enterprise">Enterprise</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="plan-seats">Seat limit</Label>
              <Input
                id="plan-seats"
                type="number"
                min={1}
                disabled={!data.canEditPlan}
                value={seatLimit}
                onChange={(e) => setSeatLimit(e.target.value)}
                placeholder="Unlimited"
                className="min-h-11"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="plan-retention">Retention (days)</Label>
              <Input
                id="plan-retention"
                type="number"
                min={30}
                max={3650}
                disabled={!data.canEditPlan}
                value={retentionDays}
                onChange={(e) => setRetentionDays(e.target.value)}
                className="min-h-11"
              />
            </div>
          </div>

          <label className="flex min-h-11 items-center gap-3">
            <Switch
              checked={legalHold}
              disabled={!data.canEditPlan}
              onCheckedChange={setLegalHold}
              aria-label="Enable evidence legal hold"
            />
            <span className="text-sm">Legal hold (blocks retention purges until released)</span>
          </label>

          {data.canEditPlan && (
            <Button type="button" className="min-h-11" disabled={saveMutation.isPending} onClick={() => saveMutation.mutate()}>
              {saveMutation.isPending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden /> : <Save className="mr-1.5 h-4 w-4" aria-hidden />}
              Save entitlements
            </Button>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
