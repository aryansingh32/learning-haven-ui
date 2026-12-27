import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Copy, KeyRound, Loader2, Plus, ShieldOff } from 'lucide-react';
import { toast } from 'sonner';
import { api, post } from '@/api/client';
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
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import type { ApiKeyRow } from './types';

interface ApiKeysPayload {
  keys: ApiKeyRow[];
  availableScopes: string[];
}

export function ApiKeysTab({ orgId, canManage }: { orgId: string; canManage: boolean }) {
  const qc = useQueryClient();
  const [openCreate, setOpenCreate] = useState(false);
  const [name, setName] = useState('');
  const [scopes, setScopes] = useState<string[]>(['roster:read', 'results:read']);
  const [formError, setFormError] = useState<string | null>(null);
  const [createdSecret, setCreatedSecret] = useState<{ name: string; secret: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const query = useQuery({
    queryKey: ['integrations-api-keys', orgId],
    queryFn: () => api<ApiKeysPayload>(`/orgs/${orgId}/integrations/api-keys`),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      post<{ key: ApiKeyRow; secret: string }>(`/orgs/${orgId}/integrations/api-keys`, {
        name: name.trim(),
        scopes,
      }),
    onSuccess: (res) => {
      setOpenCreate(false);
      setName('');
      setScopes(['roster:read', 'results:read']);
      setFormError(null);
      setCreatedSecret({ name: res.key.name, secret: res.secret });
      setCopied(false);
      void qc.invalidateQueries({ queryKey: ['integrations-api-keys', orgId] });
      toast.success('API key created. Copy the secret now.');
    },
    onError: (err) => setFormError(err instanceof Error ? err.message : 'Could not create API key.'),
  });

  const revokeMutation = useMutation({
    mutationFn: (keyId: string) => post(`/orgs/${orgId}/integrations/api-keys/${keyId}/revoke`, {}),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['integrations-api-keys', orgId] });
      toast.success('API key revoked.');
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Could not revoke API key.'),
  });

  const toggleScope = (scope: string) => {
    setScopes((prev) => (prev.includes(scope) ? prev.filter((s) => s !== scope) : [...prev, scope]));
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) {
      setFormError('Enter a descriptive key name (at least 2 characters).');
      return;
    }
    if (scopes.length === 0) {
      setFormError('Select at least one permission scope.');
      return;
    }
    setFormError(null);
    createMutation.mutate();
  };

  const copySecret = async () => {
    if (!createdSecret) return;
    await navigator.clipboard.writeText(createdSecret.secret);
    setCopied(true);
    toast.success('API key copied to clipboard.');
  };

  if (query.isLoading) {
    return (
      <div className="space-y-3" aria-busy="true" aria-label="Loading API keys">
        <div className="h-11 w-48 animate-pulse rounded-md bg-muted" />
        <div className="h-36 w-full animate-pulse rounded-lg bg-muted" />
      </div>
    );
  }
  if (query.error) return <ErrorNote error={query.error} onRetry={() => void query.refetch()} />;

  const keys = query.data?.keys ?? [];
  const availableScopes = query.data?.availableScopes ?? [];

  return (
    <div className="min-w-0 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Scoped College API Keys</h2>
          <p className="text-sm text-muted-foreground">
            Only SHA-256 key hashes are stored. Raw tokens are shown once on creation for ERP or SIS integration. Pass keys via <code className="font-mono text-xs">X-API-Key</code> on <code className="font-mono text-xs">/campus/v1/public-api/orgs/:orgId/&#123;assignments,results&#125;</code>.
          </p>
        </div>
        {canManage && (
          <Button type="button" className="min-h-11" onClick={() => setOpenCreate(true)}>
            <Plus className="mr-1.5 h-4 w-4" aria-hidden /> New API key
          </Button>
        )}
      </div>

      {keys.length === 0 ? (
        <EmptyState
          title="No API keys yet"
          action={
            canManage ? (
              <Button type="button" variant="outline" className="min-h-11" onClick={() => setOpenCreate(true)}>
                <KeyRound className="mr-1.5 h-4 w-4" aria-hidden /> Issue first key
              </Button>
            ) : undefined
          }
        >
          Issue a scoped key to authenticate institutional scripts against versioned Campus REST endpoints.
        </EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Prefix</TableHead>
                <TableHead>Scopes</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Created</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {keys.map((k) => {
                const revoked = Boolean(k.revokedAt);
                return (
                  <TableRow key={k.id}>
                    <TableCell className="font-medium">{k.name}</TableCell>
                    <TableCell className="font-mono text-xs">{k.keyPrefix}…</TableCell>
                    <TableCell>
                      <div className="flex max-w-xs flex-wrap gap-1">
                        {k.scopes.map((s) => (
                          <Badge key={s} variant="secondary" className="font-mono text-[11px]">
                            {s}
                          </Badge>
                        ))}
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant={revoked ? 'destructive' : 'success'}>
                        {revoked ? 'Revoked' : 'Active'}
                      </Badge>
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                      {formatDateTime(k.createdAt)}
                    </TableCell>
                    <TableCell className="text-right">
                      {canManage && !revoked ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="min-h-11"
                          disabled={revokeMutation.isPending}
                          aria-label={`Revoke API key ${k.name}`}
                          onClick={() => revokeMutation.mutate(k.id)}
                        >
                          <ShieldOff className="mr-1.5 h-3.5 w-3.5" aria-hidden /> Revoke
                        </Button>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}

      <Dialog open={openCreate} onOpenChange={setOpenCreate}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Create Scoped API Key</DialogTitle>
            <DialogDescription>
              Grant only the minimum scopes required. The full key will be displayed once after creation.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreate} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="api-key-name">Key label</Label>
              <Input
                id="api-key-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Campus ERP Nightly Sync"
                className="min-h-11"
                aria-invalid={Boolean(formError && name.trim().length < 2)}
                aria-describedby={formError ? 'api-key-form-error' : undefined}
              />
            </div>

            <div className="space-y-2">
              <p className="text-sm font-medium">Scopes</p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {availableScopes.map((scope) => (
                  <label key={scope} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-md border px-3 text-xs">
                    <Checkbox
                      checked={scopes.includes(scope)}
                      onCheckedChange={() => toggleScope(scope)}
                      aria-label={`Scope ${scope}`}
                    />
                    <span className="font-mono">{scope}</span>
                  </label>
                ))}
              </div>
            </div>

            {formError && (
              <p id="api-key-form-error" role="alert" className="text-sm text-destructive">
                {formError}
              </p>
            )}

            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" className="min-h-11" onClick={() => setOpenCreate(false)}>
                Cancel
              </Button>
              <Button type="submit" className="min-h-11" disabled={createMutation.isPending}>
                {createMutation.isPending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden />}
                Generate key
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(createdSecret)} onOpenChange={(o) => !o && setCreatedSecret(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Copy your API key now</DialogTitle>
            <DialogDescription>
              This secret for <strong>{createdSecret?.name}</strong> is stored only as a SHA-256 hash and cannot be retrieved again.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input
              readOnly
              value={createdSecret?.secret ?? ''}
              aria-label="Generated API key secret"
              className="min-h-11 font-mono text-xs"
            />
            <Button type="button" className="min-h-11 shrink-0" onClick={() => void copySecret()}>
              {copied ? <Check className="mr-1.5 h-4 w-4" aria-hidden /> : <Copy className="mr-1.5 h-4 w-4" aria-hidden />}
              {copied ? 'Copied' : 'Copy'}
            </Button>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" className="min-h-11" onClick={() => setCreatedSecret(null)}>
              I have stored it securely
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
