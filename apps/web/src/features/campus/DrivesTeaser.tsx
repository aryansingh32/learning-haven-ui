import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Briefcase, ChevronRight } from 'lucide-react';
import { useCampusMe } from '@/hooks/useCampus';
import { fetchMyDrives, type MyDrive } from '@/services/campus.service';

/** Open hairline row linking to placement drives; hidden when none exist or endpoint is unavailable. */
export function DrivesTeaser({ drives: externalDrives }: { drives?: MyDrive[] }) {
  const { isStudent } = useCampusMe();
  const query = useQuery({
    queryKey: ['my-drives'],
    queryFn: fetchMyDrives,
    enabled: isStudent && externalDrives === undefined,
    retry: false,
    staleTime: 60_000,
  });
  const list = externalDrives ?? query.data ?? [];
  if (list.length === 0) return null;

  const open = list.filter((d) => d.status === 'open' && d.canApply && !d.myStatus);
  const active = list.filter((d) => d.myStatus && d.myStatus !== 'withdrawn');

  return (
    <Link
      to="/college/placements"
      className="flex min-h-14 items-center gap-4 border-y border-border py-4 transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-career/25 text-primary dark:bg-career/15">
        <Briefcase className="h-5 w-5" aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-sans text-base leading-6 font-semibold text-foreground">
          Placement drives
        </span>
        <span className="block text-sm text-muted-foreground tabular-nums">
          {open.length
            ? `${open.length} open for you: ${open.slice(0, 3).map((d) => d.company).join(', ')}`
            : 'No new drives to apply to'}
          {active.length ? ` · ${active.length} application${active.length === 1 ? '' : 's'}` : ''}
        </span>
      </span>
      <ChevronRight className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
    </Link>
  );
}
