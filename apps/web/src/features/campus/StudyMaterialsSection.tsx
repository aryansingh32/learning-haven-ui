import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, BookMarked, ChevronDown, ExternalLink, FileText } from 'lucide-react';
import { MarkdownContent } from '@/features/build-haven/components/MarkdownContent';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, SectionCard } from '@/components/shared';
import type { StudyMaterial } from '@/services/campus.service';
import { cn } from '@/lib/utils';

interface StudyMaterialsSectionProps {
  materials: StudyMaterial[] | undefined;
  isLoading: boolean;
  isError: boolean;
  errorMessage?: string;
  onRetry: () => void;
  limit?: number;
  viewAllTo?: string;
  hideWhenEmpty?: boolean;
  title?: string;
}

/** Open hairline list of study notes, links, and files published by the college. */
export function StudyMaterialsSection({
  materials,
  isLoading,
  isError,
  errorMessage,
  onRetry,
  limit,
  viewAllTo,
  hideWhenEmpty = false,
  title = 'Study material',
}: StudyMaterialsSectionProps) {
  const [openId, setOpenId] = useState<string | null>(null);
  const rows = materials ?? [];
  const visible = limit ? rows.slice(0, limit) : rows;

  if (!isLoading && !isError && hideWhenEmpty && rows.length === 0) {
    return null;
  }

  return (
    <SectionCard
      title={title}
      tone="learn"
      variant="open"
      actions={
        viewAllTo && rows.length > 0 ? (
          <Link
            to={viewAllTo}
            className="inline-flex min-h-11 items-center text-sm font-semibold text-primary hover:underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-lg"
          >
            View all
          </Link>
        ) : undefined
      }
    >
      {isLoading ? (
        <div className="divide-y divide-border" aria-busy="true" aria-label="Loading study material">
          {[1, 2, 3].map((i) => (
            <div key={i} className="space-y-2 py-4">
              <Skeleton className="h-5 w-52 max-w-full rounded" />
              <Skeleton className="h-4 w-36 max-w-full rounded" />
            </div>
          ))}
        </div>
      ) : isError ? (
        <div className="flex flex-col items-start gap-3 border-y border-border py-5 text-sm sm:flex-row sm:items-center sm:justify-between">
          <p className="flex items-center gap-2 text-foreground">
            <AlertTriangle className="h-4 w-4 shrink-0 text-reward-text" aria-hidden="true" />
            {errorMessage || 'Could not load study material right now.'}
          </p>
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex min-h-11 items-center rounded-full border border-border bg-card px-5 text-sm font-semibold text-foreground hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Try again
          </button>
        </div>
      ) : visible.length === 0 ? (
        <EmptyState
          icon={<BookMarked className="h-5 w-5" aria-hidden="true" />}
          title="No study material yet"
          description="Notes, reading links, and files posted by your faculty will appear here."
        />
      ) : (
        <ul className="divide-y divide-border">
          {visible.map((m) => {
            const expanded = openId === m.id;
            return (
              <li key={m.id} className="py-3">
                {m.kind === 'note' ? (
                  <button
                    type="button"
                    aria-expanded={expanded}
                    onClick={() => setOpenId(expanded ? null : m.id)}
                    className="flex min-h-11 w-full items-center justify-between gap-3 rounded-lg text-left transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <FileText className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                      <span className="font-sans text-base font-semibold text-foreground">{m.title}</span>
                    </span>
                    <ChevronDown
                      className={cn(
                        'h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-150 motion-reduce:transition-none',
                        expanded && 'rotate-180',
                      )}
                      aria-hidden="true"
                    />
                  </button>
                ) : m.url ? (
                  <a
                    href={m.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex min-h-11 items-center gap-2.5 rounded-lg font-sans text-base font-semibold text-foreground transition-colors hover:text-primary hover:underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <ExternalLink className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                    <span>{m.title}</span>
                  </a>
                ) : (
                  <div className="flex min-h-11 items-center gap-2.5 text-muted-foreground">
                    <FileText className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="font-sans text-base font-semibold">{m.title}</span>
                    <span className="text-[13px] font-normal">(Link unavailable)</span>
                  </div>
                )}

                <p className="mt-0.5 pl-6 text-[13px] text-muted-foreground">
                  {m.batchName ? `For ${m.batchName}` : 'For the whole college'}
                  {m.tags.length > 0 ? ` · ${m.tags.join(', ')}` : ''}
                </p>

                {m.kind === 'note' && expanded && m.body && (
                  <div className="mt-3 rounded-xl bg-secondary/60 p-4 text-sm text-foreground">
                    <MarkdownContent content={m.body} />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </SectionCard>
  );
}
