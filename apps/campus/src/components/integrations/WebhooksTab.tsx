import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Copy, Loader2, Play, Plus, Send, Trash2, Webhook } from 'lucide-react';
import { toast } from 'sonner';
import { api, del, patch, post } from '@/api/client';
import { EmptyState, ErrorNote, formatDateTime } from '@/components/common';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import type { WebhookDeliveryRow, WebhookRow } from './types';

interface WebhooksPayload {
  webhooks: WebhookRow[];
  availableEvents: string[];
}

export function WebhooksTab({ orgId, canManage }: { orgId: string; canManage: boolean }) {
  const qc = useQueryClient();
  const [openCreate, setOpenCreate] = useState(false);
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [events, setEvents] = useState<string[]>(['webhook.test', 'result.published']);
  const [formError, setFormError] = useState<string | null>(null);
  const [createdSecret, setCreatedSecret] = useState<{ name: string; secret: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [selectedEndpoint, setSelectedEndpoint] = useState<WebhookRow | null>(null);

  const query = useQuery({
    queryKey: ['integrations-webhooks', orgId],
    queryFn: () => api<WebhooksPayload>(`/orgs/${orgId}/integrations/webhooks`),
  });

  const deliveriesQuery = useQuery({
    queryKey: ['integrations-webhook-deliveries', orgId, selectedEndpoint?.id],
    queryFn: () => api<{ deliveries: WebhookDeliveryRow[] }>(`/orgs/${orgId}/integrations/webhooks/${selectedEndpoint!.id}/deliveries`),
    enabled: Boolean(selectedEndpoint?.id),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      post<{ webhook: WebhookRow; signingSecret: string }>(`/orgs/${orgId}/integrations/webhooks`, {
        name: name.trim(),
        url: url.trim(),
        events,
      }),
    onSuccess: (res) => {
      setOpenCreate(false);
      setName('');
      setUrl('');
      setEvents(['webhook.test', 'result.published']);
      setFormError(null);
      setCreatedSecret({ name: res.webhook.name, secret: res.signingSecret });
      setCopied(false);
      void qc.invalidateQueries({ queryKey: ['integrations-webhooks', orgId] });
      toast.success('Webhook endpoint created.');
    },
    onError: (err) => setFormError(err instanceof Error ? err.message : 'Could not create webhook.'),
  });

  const toggleMutation = useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) =>
      patch(`/orgs/${orgId}/integrations/webhooks/${id}`, { active }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['integrations-webhooks', orgId] }),
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Could not update webhook.'),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => del(`/orgs/${orgId}/integrations/webhooks/${id}`),
    onSuccess: (_res, id) => {
      if (selectedEndpoint?.id === id) setSelectedEndpoint(null);
      void qc.invalidateQueries({ queryKey: ['integrations-webhooks', orgId] });
      toast.success('Webhook endpoint removed.');
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Could not delete webhook.'),
  });

  const testMutation = useMutation({
    mutationFn: (id: string) => post(`/orgs/${orgId}/integrations/webhooks/${id}/test`, {}),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['integrations-webhooks', orgId] });
      void qc.invalidateQueries({ queryKey: ['integrations-webhook-deliveries', orgId] });
      toast.success('Test delivery queued. Click Dispatch due to send signed payloads.');
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Could not queue test webhook.'),
  });

  const dispatchMutation = useMutation({
    mutationFn: () => post<{ processed: number }>(`/orgs/${orgId}/integrations/webhooks/dispatch-due`, { limit: 15 }),
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: ['integrations-webhooks', orgId] });
      void qc.invalidateQueries({ queryKey: ['integrations-webhook-deliveries', orgId] });
      toast.success(`Processed ${res.processed} queued webhook delivery job(s).`);
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Could not dispatch webhooks.'),
  });

  const toggleEvent = (ev: string) =>
    setEvents((prev) => (prev.includes(ev) ? prev.filter((x) => x !== ev) : [...prev, ev]));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) {
      setFormError('Enter an endpoint name (at least 2 characters).');
      return;
    }
    if (!/^https?:\/\//i.test(url.trim())) {
      setFormError('URL must start with https:// or http:// (private/loopback hosts are blocked).');
      return;
    }
    if (events.length === 0) {
      setFormError('Choose at least one event subscription.');
      return;
    }
    setFormError(null);
    createMutation.mutate();
  };

  if (query.isLoading) {
    return (
      <div className="space-y-3" aria-busy="true" aria-label="Loading webhooks">
        <div className="h-11 w-56 animate-pulse rounded-md bg-muted" />
        <div className="h-36 w-full animate-pulse rounded-lg bg-muted" />
      </div>
    );
  }
  if (query.error) return <ErrorNote error={query.error} onRetry={() => void query.refetch()} />;

  const webhooks = query.data?.webhooks ?? [];
  const availableEvents = query.data?.availableEvents ?? [];

  return (
    <div className="min-w-0 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Outbound Webhooks &amp; Retry Queue</h2>
          <p className="text-sm text-muted-foreground">
            Deliveries are signed with HMAC-SHA256 (<code className="font-mono text-xs">X-Forge-Signature</code>),
            SSRF-checked before send, and retried with exponential backoff.
          </p>
        </div>
        {canManage && (
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              disabled={dispatchMutation.isPending}
              onClick={() => dispatchMutation.mutate()}
            >
              {dispatchMutation.isPending ? (
                <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden />
              ) : (
                <Play className="mr-1.5 h-4 w-4" aria-hidden />
              )}
              Dispatch due
            </Button>
            <Button type="button" className="min-h-11" onClick={() => setOpenCreate(true)}>
              <Plus className="mr-1.5 h-4 w-4" aria-hidden /> Add endpoint
            </Button>
          </div>
        )}
      </div>

      {webhooks.length === 0 ? (
        <EmptyState
          title="No webhook endpoints configured"
          action={
            canManage ? (
              <Button type="button" variant="outline" className="min-h-11" onClick={() => setOpenCreate(true)}>
                <Webhook className="mr-1.5 h-4 w-4" aria-hidden /> Add first endpoint
              </Button>
            ) : undefined
          }
        >
          Subscribe an external HTTPS endpoint to receive signed assessment, result, and incident notifications.
        </EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Endpoint</TableHead>
                <TableHead>Events</TableHead>
                <TableHead>Queue</TableHead>
                <TableHead>Active</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {webhooks.map((w) => (
                <TableRow key={w.id}>
                  <TableCell className="min-w-[200px]">
                    <p className="font-medium">{w.name}</p>
                    <p className="break-all font-mono text-xs text-muted-foreground">{w.url}</p>
                    <p className="text-[11px] text-muted-foreground">Secret: {w.secretPrefix}…</p>
                  </TableCell>
                  <TableCell>
                    <div className="flex max-w-xs flex-wrap gap-1">
                      {w.events.map((ev) => (
                        <Badge key={ev} variant="secondary" className="font-mono text-[11px]">
                          {ev}
                        </Badge>
                      ))}
                    </div>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-xs">
                    <span className="tabular">{w.pendingCount} pending</span>
                    {w.failedCount > 0 && (
                      <Badge variant="destructive" className="ml-1.5">
                        {w.failedCount} failed
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell>
                    <Switch
                      checked={w.active}
                      disabled={!canManage || toggleMutation.isPending}
                      aria-label={`Toggle webhook ${w.name}`}
                      onCheckedChange={(checked) => toggleMutation.mutate({ id: w.id, active: checked })}
                    />
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right">
                    <div className="inline-flex flex-wrap justify-end gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="min-h-11"
                        onClick={() => setSelectedEndpoint(w)}
                      >
                        History
                      </Button>
                      {canManage && (
                        <>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="min-h-11"
                            aria-label={`Queue test event for ${w.name}`}
                            disabled={testMutation.isPending}
                            onClick={() => testMutation.mutate(w.id)}
                          >
                            <Send className="mr-1 h-3.5 w-3.5" aria-hidden /> Test
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="min-h-11 text-destructive hover:text-destructive"
                            aria-label={`Delete webhook ${w.name}`}
                            disabled={deleteMutation.isPending}
                            onClick={() => deleteMutation.mutate(w.id)}
                          >
                            <Trash2 className="h-4 w-4" aria-hidden />
                          </Button>
                        </>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <Dialog open={openCreate} onOpenChange={setOpenCreate}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Add Outbound Webhook</DialogTitle>
            <DialogDescription>
              Private, loopback, and link-local addresses are automatically rejected.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="wh-name">Name</Label>
              <Input
                id="wh-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Examination ERP Receiver"
                className="min-h-11"
                aria-invalid={Boolean(formError && name.trim().length < 2)}
                aria-describedby={formError ? 'wh-form-error' : undefined}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="wh-url">Endpoint URL</Label>
              <Input
                id="wh-url"
                type="url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://erp.college.edu/hooks/forge"
                className="min-h-11"
                aria-invalid={Boolean(formError && !/^https?:\/\//i.test(url.trim()))}
                aria-describedby={formError ? 'wh-form-error' : undefined}
              />
            </div>
            <div className="space-y-2">
              <p className="text-sm font-medium">Events</p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {availableEvents.map((ev) => (
                  <label key={ev} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-md border px-2.5 text-xs">
                    <Checkbox
                      checked={events.includes(ev)}
                      onCheckedChange={() => toggleEvent(ev)}
                      aria-label={`Event ${ev}`}
                    />
                    <span className="font-mono">{ev}</span>
                  </label>
                ))}
              </div>
            </div>
            {formError && (
              <p id="wh-form-error" role="alert" className="text-sm text-destructive">
                {formError}
              </p>
            )}
            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" className="min-h-11" onClick={() => setOpenCreate(false)}>
                Cancel
              </Button>
              <Button type="submit" className="min-h-11" disabled={createMutation.isPending}>
                {createMutation.isPending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden />}
                Create endpoint
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(createdSecret)} onOpenChange={(o) => !o && setCreatedSecret(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Save your HMAC signing secret</DialogTitle>
            <DialogDescription>
              Verify incoming <code className="font-mono text-xs">X-Forge-Signature</code> headers for{' '}
              <strong>{createdSecret?.name}</strong> with this secret. Shown once only.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input
              readOnly
              value={createdSecret?.secret ?? ''}
              aria-label="Webhook HMAC signing secret"
              className="min-h-11 font-mono text-xs"
            />
            <Button
              type="button"
              className="min-h-11 shrink-0"
              onClick={async () => {
                if (!createdSecret) return;
                await navigator.clipboard.writeText(createdSecret.secret);
                setCopied(true);
                toast.success('Signing secret copied.');
              }}
            >
              {copied ? <Check className="mr-1.5 h-4 w-4" aria-hidden /> : <Copy className="mr-1.5 h-4 w-4" aria-hidden />}
              {copied ? 'Copied' : 'Copy'}
            </Button>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" className="min-h-11" onClick={() => setCreatedSecret(null)}>
              Done
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(selectedEndpoint)} onOpenChange={(o) => !o && setSelectedEndpoint(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Delivery History · {selectedEndpoint?.name}</DialogTitle>
            <DialogDescription className="break-all font-mono text-xs">{selectedEndpoint?.url}</DialogDescription>
          </DialogHeader>
          {deliveriesQuery.isLoading ? (
            <div className="h-32 animate-pulse rounded-md bg-muted" />
          ) : deliveriesQuery.error ? (
            <ErrorNote error={deliveriesQuery.error} />
          ) : (deliveriesQuery.data?.deliveries ?? []).length === 0 ? (
            <EmptyState title="No deliveries yet">Queue a test event to verify signing and delivery.</EmptyState>
          ) : (
            <div className="max-h-80 overflow-auto rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Event</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Attempts</TableHead>
                    <TableHead>HTTP</TableHead>
                    <TableHead>Time</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(deliveriesQuery.data?.deliveries ?? []).map((d) => (
                    <TableRow key={d.id}>
                      <TableCell className="font-mono text-xs">{d.eventType}</TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            d.status === 'delivered' ? 'success' : d.status === 'failed' ? 'destructive' : 'warning'
                          }
                        >
                          {d.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="tabular text-xs">
                        {d.attempts}/{d.maxAttempts}
                      </TableCell>
                      <TableCell className="text-xs">
                        {d.httpStatus ?? '—'}
                        {d.lastError && <p className="max-w-[200px] truncate text-[11px] text-destructive">{d.lastError}</p>}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                        {formatDateTime(d.deliveredAt ?? d.createdAt)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
