import { Badge } from '@/components/ui/badge';
import type { InterviewOutcome, RoundKind, ScoreOutcome } from './types';

export const ROUND_KIND_LABEL: Record<RoundKind, string> = {
  pre_screen: 'Pre-screen',
  aptitude: 'Aptitude',
  coding: 'Coding',
  technical: 'Technical',
  communication: 'Communication',
  hr: 'HR',
  interview: 'Interview',
};

export const CATEGORY_LABEL: Record<string, string> = {
  quantitative: 'Quantitative',
  logical: 'Logical',
  verbal: 'Verbal',
  data_interpretation: 'Data interpretation',
  programming_fundamentals: 'Programming basics',
  technical_mcq: 'Technical MCQ',
  dsa_coding: 'DSA coding',
  sql_theory: 'SQL theory',
  cs_fundamentals: 'CS fundamentals',
  essay: 'Essay',
  communication: 'Communication',
  technical_interview: 'Technical interview',
};

export function ScoreOutcomeBadge({ outcome }: { outcome: ScoreOutcome }) {
  if (outcome === 'selected') return <Badge variant="success">Selected</Badge>;
  if (outcome === 'shortlisted' || outcome === 'passed') {
    return <Badge variant="success">{outcome === 'shortlisted' ? 'Shortlisted' : 'Passed'}</Badge>;
  }
  if (outcome === 'rejected') return <Badge variant="destructive">Rejected</Badge>;
  if (outcome === 'absent') return <Badge variant="outline">Absent</Badge>;
  return <Badge variant="secondary">Pending</Badge>;
}

export function InterviewOutcomeBadge({ outcome }: { outcome: InterviewOutcome }) {
  if (outcome === 'selected') return <Badge variant="success">Selected</Badge>;
  if (outcome === 'completed') return <Badge variant="default">Completed</Badge>;
  if (outcome === 'hold') return <Badge variant="warning">On hold</Badge>;
  if (outcome === 'rejected' || outcome === 'no_show') {
    return <Badge variant="destructive">{outcome === 'no_show' ? 'No show' : 'Rejected'}</Badge>;
  }
  return <Badge variant="outline">Scheduled</Badge>;
}

export function DriveSelector({
  drives,
  value,
  onChange,
  label = 'Drive',
}: {
  drives: Array<{ id: string; company: string; roleTitle: string; status: string }>;
  value: string;
  onChange: (id: string) => void;
  label?: string;
}) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <span className="font-medium text-muted-foreground">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-10 min-w-[220px] rounded-md border border-input bg-card px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {drives.length === 0 && <option value="">No active drives</option>}
        {drives.map((d) => (
          <option key={d.id} value={d.id}>
            {d.company} — {d.roleTitle} ({d.status})
          </option>
        ))}
      </select>
    </label>
  );
}

export function formatScore(val: number | null | undefined): string {
  if (val === null || val === undefined) return 'Not yet measured';
  return `${val}%`;
}

export function PlacementSkeleton() {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading placement console">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-24 animate-pulse rounded-lg border bg-muted/40" />
        ))}
      </div>
      <div className="space-y-2 rounded-lg border bg-card p-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-10 animate-pulse rounded bg-muted/50" />
        ))}
      </div>
    </div>
  );
}
