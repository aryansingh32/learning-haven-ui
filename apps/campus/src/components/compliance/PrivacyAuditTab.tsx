import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, Download } from 'lucide-react';
import { api } from '@/api/client';
import { ErrorNote, formatDateTime, Stat } from '@/components/common';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import type { PrivacyAuditResponse } from './types';

export function PrivacyAuditTab({ orgId }: { orgId: string }) {
  const query = useQuery({
    queryKey: ['compliance-privacy-audit', orgId],
    queryFn: () => api<PrivacyAuditResponse>(`/orgs/${orgId}/compliance/privacy-audit`),
  });

  if (query.isLoading) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Loading DPDP audit report">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((n) => <div key={n} className="h-24 animate-pulse rounded-lg bg-muted" />)}
        </div>
        <div className="h-48 animate-pulse rounded-lg bg-muted" />
      </div>
    );
  }
  if (query.error) return <ErrorNote error={query.error} onRetry={() => void query.refetch()} />;

  const r = query.data!;

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(r, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = Object.assign(document.createElement('a'), { href: url, download: 'dpdp-privacy-audit.json' });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="min-w-0 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold">DPDP Act 2023 Privacy Audit Summary</h2>
          <p className="text-xs text-muted-foreground">Generated {formatDateTime(r.generatedAt)}</p>
        </div>
        <Button type="button" variant="outline" className="min-h-11" onClick={exportJson}>
          <Download className="mr-1.5 h-4 w-4" aria-hidden /> Export JSON report
        </Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          label="Consent Coverage"
          value={`${r.consents.coveragePercent}%`}
          hint={`${r.consents.uniqueUsers}/${r.consents.activeStudents} active students`}
        />
        <Stat
          label="Snapshots Past Retention"
          value={r.retention.snapshotsPastRetention}
          hint={`${r.retention.retentionDays}d window${r.retention.legalHold ? ' · LEGAL HOLD' : ''}`}
          tone={r.retention.snapshotsPastRetention > 0 ? 'warning' : undefined}
        />
        <Stat
          label="Open Data Requests"
          value={r.dataRequests.open_count}
          hint={`${r.dataRequests.pending_erasures} erasure · ${r.dataRequests.pending_exports} export`}
          tone={r.dataRequests.open_count > 0 ? 'warning' : undefined}
        />
        <Stat
          label="Evidence Views (30d)"
          value={r.evidenceAccess.views_30d}
          hint={`${r.evidenceAccess.total_views} total immutable logs`}
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Governance Control Checklist</CardTitle>
          <CardDescription>
            Live status computed from college retention policy, consent ledger, requests, and open privacy incidents.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {r.checklist.map((item) => (
            <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3">
              <div className="flex items-center gap-2 text-sm">
                {item.status === 'met' ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-success" aria-hidden />
                ) : (
                  <AlertTriangle className="h-4 w-4 shrink-0 text-warning" aria-hidden />
                )}
                <span>{item.label}</span>
              </div>
              <Badge variant={item.status === 'met' ? 'success' : 'warning'}>
                {item.status === 'met' ? 'Met' : 'Needs attention'}
              </Badge>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
