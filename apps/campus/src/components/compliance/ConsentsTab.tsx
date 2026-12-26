import { useQuery } from '@tanstack/react-query';
import { api } from '@/api/client';
import { EmptyState, ErrorNote, formatDateTime } from '@/components/common';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import type { ConsentRow } from './types';

export function ConsentsTab({ orgId }: { orgId: string }) {
  const query = useQuery({
    queryKey: ['compliance-consents', orgId],
    queryFn: () => api<{ consents: ConsentRow[] }>(`/orgs/${orgId}/compliance/consents`),
  });

  if (query.isLoading) return <div className="h-44 animate-pulse rounded-lg bg-muted" aria-busy="true" />;
  if (query.error) return <ErrorNote error={query.error} onRetry={() => void query.refetch()} />;

  const consents = query.data?.consents ?? [];

  return (
    <div className="min-w-0 space-y-4">
      <div>
        <h2 className="text-lg font-semibold">Immutable Consent Ledger</h2>
        <p className="text-sm text-muted-foreground">
          Append-only consent history protected by database triggers against update or deletion.
        </p>
      </div>

      {consents.length === 0 ? (
        <EmptyState title="No consent records recorded yet">
          Candidate exam rules, privacy notices, and camera/screen-share disclosures will appear here once captured.
        </EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Recorded</TableHead>
                <TableHead>User</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Version</TableHead>
                <TableHead>Decision</TableHead>
                <TableHead>Disclosure Snapshot</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {consents.map((c) => (
                <TableRow key={c.id}>
                  <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                    {formatDateTime(c.createdAt)}
                  </TableCell>
                  <TableCell className="text-xs">
                    <p className="font-medium">{c.userName ?? c.userId.slice(0, 8)}</p>
                    {c.userEmail && <p className="text-muted-foreground">{c.userEmail}</p>}
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline" className="font-mono text-[11px]">
                      {c.consentType}
                    </Badge>
                  </TableCell>
                  <TableCell className="font-mono text-xs">{c.policyVersion}</TableCell>
                  <TableCell>
                    <Badge variant={c.granted ? 'success' : 'destructive'}>
                      {c.granted ? 'Granted' : 'Declined'}
                    </Badge>
                  </TableCell>
                  <TableCell className="max-w-xs truncate text-xs text-muted-foreground">
                    {c.disclosureSnapshot}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
