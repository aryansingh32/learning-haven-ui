import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/api/client';
import { EmptyState, ErrorNote, formatDateTime } from '@/components/common';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import type { HistoryItem } from './types';

const KINDS = [
  { id: 'exam_events', label: 'Exam & Proctoring Events' },
  { id: 'marks', label: 'Marks & Evaluation Scores' },
  { id: 'question_versions', label: 'Question Version History' },
  { id: 'permissions', label: 'Permissions & Secret Changes' },
  { id: 'publications', label: 'Result Publications' },
  { id: 'evidence_access', label: 'Evidence Access Log' },
] as const;

export function HistoriesTab({ orgId }: { orgId: string }) {
  const [kind, setKind] = useState<(typeof KINDS)[number]['id']>('exam_events');

  const query = useQuery({
    queryKey: ['compliance-histories', orgId, kind],
    queryFn: () => api<{ kind: string; immutableBacked: boolean; items: HistoryItem[] }>(`/orgs/${orgId}/compliance/histories/${kind}`),
  });

  return (
    <div className="min-w-0 space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3 rounded-lg border bg-card p-3">
        <div className="min-w-[240px] flex-1 space-y-1">
          <Label htmlFor="history-kind-select">Immutable ledger source</Label>
          <select
            id="history-kind-select"
            value={kind}
            onChange={(e) => setKind(e.target.value as typeof kind)}
            className="min-h-11 w-full rounded-md border bg-background px-3 text-sm"
          >
            {KINDS.map((k) => (
              <option key={k.id} value={k.id}>
                {k.label}
              </option>
            ))}
          </select>
        </div>
        <Badge variant="outline" className="min-h-8">
          Append-only · RLS enforced
        </Badge>
      </div>

      {query.isLoading ? (
        <div className="h-44 animate-pulse rounded-lg bg-muted" aria-busy="true" />
      ) : query.error ? (
        <ErrorNote error={query.error} onRetry={() => void query.refetch()} />
      ) : (query.data?.items ?? []).length === 0 ? (
        <EmptyState title="No ledger entries yet">Activity for this immutable history stream will appear here.</EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Timestamp</TableHead>
                <TableHead>Action</TableHead>
                <TableHead>Summary</TableHead>
                <TableHead>Actor</TableHead>
                <TableHead>Subject</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(query.data?.items ?? []).map((item) => (
                <TableRow key={item.id}>
                  <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                    {formatDateTime(item.timestamp)}
                  </TableCell>
                  <TableCell>
                    <Badge variant="secondary" className="font-mono text-[11px]">
                      {item.action}
                    </Badge>
                  </TableCell>
                  <TableCell className="max-w-md text-xs">{item.summary}</TableCell>
                  <TableCell className="font-mono text-[11px] text-muted-foreground">
                    {item.actorId ? `${item.actorId.slice(0, 8)}…` : 'system'}
                  </TableCell>
                  <TableCell className="font-mono text-[11px] text-muted-foreground">
                    {item.subject ? `${String(item.subject).slice(0, 12)}` : '—'}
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
