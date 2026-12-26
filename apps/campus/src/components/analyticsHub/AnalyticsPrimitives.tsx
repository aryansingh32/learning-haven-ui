import { Badge } from '@/components/ui/badge';

export const fmtNum = (v: number | null | undefined, digits = 2): string =>
  v === null || v === undefined || !Number.isFinite(v) ? '—' : v.toFixed(digits).replace(/\.00$/, '');

export const fmtPct = (v: number | null | undefined, digits = 1): string =>
  v === null || v === undefined || !Number.isFinite(v) ? '—' : `${v.toFixed(digits).replace(/\.0$/, '')}%`;

export function LevelBadge({ level }: { level: number | null }) {
  if (level === null) return <Badge variant="outline">Pending</Badge>;
  if (level >= 2.5) return <Badge variant="success">Level {level}</Badge>;
  if (level >= 1.5) return <Badge variant="default">Level {level}</Badge>;
  if (level >= 1) return <Badge variant="warning">Level {level}</Badge>;
  return <Badge variant="destructive">Level {level}</Badge>;
}

export function RiskBadge({ level }: { level: 'high' | 'medium' | 'low' }) {
  if (level === 'high') return <Badge variant="destructive">High Risk</Badge>;
  if (level === 'medium') return <Badge variant="warning">Medium Risk</Badge>;
  return <Badge variant="success">Low Risk</Badge>;
}

export function RemedialStatusBadge({ status }: { status: 'draft' | 'scheduled' | 'completed' | 'cancelled' }) {
  if (status === 'completed') return <Badge variant="success">Completed</Badge>;
  if (status === 'scheduled') return <Badge variant="default">Scheduled</Badge>;
  if (status === 'cancelled') return <Badge variant="outline">Cancelled</Badge>;
  return <Badge variant="secondary">Draft</Badge>;
}

export function AnalyticsSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading analytics data">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-24 animate-pulse rounded-lg border bg-muted/40" />
        ))}
      </div>
      <div className="space-y-2 rounded-lg border bg-card p-4">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="h-10 animate-pulse rounded bg-muted/50" />
        ))}
      </div>
    </div>
  );
}
