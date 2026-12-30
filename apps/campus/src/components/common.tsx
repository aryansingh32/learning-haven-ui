import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, BookOpen, ChevronDown, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export function PageHeader({
  title,
  description,
  actions,
  docsSection,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  docsSection?: string;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
      <div className="min-w-0 max-w-3xl flex-1 basis-[18rem]">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">{title}</h1>
        {description && <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{description}</p>}
      </div>
      {(actions || docsSection) && (
        <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
          {docsSection && (
            <Button asChild variant="outline" size="sm" className="min-h-10 gap-1.5 text-muted-foreground hover:text-foreground">
              <Link to={`../guide#${docsSection}`}>
                <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                Guide
              </Link>
            </Button>
          )}
          {actions}
        </div>
      )}
    </div>
  );
}

/** Compact ledger strip for cohesive metrics without repetitive boxed cards. */
export function StatStrip({
  items,
  columns = 4,
}: {
  items: Array<{ label: string; value: ReactNode; hint?: string; tone?: 'warning' }>;
  columns?: 2 | 3 | 4;
}) {
  const colClass =
    columns === 2
      ? 'sm:grid-cols-2'
      : columns === 3
        ? 'sm:grid-cols-3'
        : 'sm:grid-cols-2 lg:grid-cols-4';
  return (
    <div className={cn('grid divide-y rounded-lg border bg-card sm:divide-x sm:divide-y-0', colClass)}>
      {items.map((item) => (
        <div key={item.label} className="px-4 py-3.5">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{item.label}</p>
          <p className={cn('mt-1 text-2xl font-semibold tabular-nums', item.tone === 'warning' && 'text-warning')}>
            {item.value}
          </p>
          {item.hint && <p className="mt-0.5 text-xs text-muted-foreground">{item.hint}</p>}
        </div>
      ))}
    </div>
  );
}

/** Collapsible contextual workflow note inside any Campus console page. */
export function WorkflowGuide({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="group rounded-lg border bg-card/80 text-sm">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-4 py-2.5 font-medium text-foreground select-none hover:bg-accent/40 [&::-webkit-details-marker]:hidden">
        <span className="flex items-center gap-2">
          <BookOpen className="h-4 w-4 text-primary" aria-hidden="true" />
          {title}
        </span>
        <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>
      <div className="border-t px-4 py-3 text-sm leading-relaxed text-muted-foreground">{children}</div>
    </details>
  );
}

export function Loading({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="flex items-center gap-2 py-12 text-sm text-muted-foreground" role="status">
      <Loader2 className="h-4 w-4 animate-spin" /> {label}
    </div>
  );
}

export function ErrorNote({ error, onRetry, retrying }: { error: unknown; onRetry?: () => void; retrying?: boolean }) {
  const message = error instanceof Error ? error.message : 'Something went wrong.';
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive" role="alert">
      <span className="flex items-start gap-2">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
        <span>{message}</span>
      </span>
      {onRetry && (
        <Button type="button" size="sm" variant="outline" onClick={onRetry} disabled={retrying} className="shrink-0 text-foreground">
          {retrying && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
          Try again
        </Button>
      )}
    </div>
  );
}

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="rounded-lg border border-dashed bg-card px-6 py-12 text-center">
      <p className="font-medium">{title}</p>
      {children && <div className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">{children}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Stat({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: string; tone?: 'warning' }) {
  return (
    <div className="rounded-lg border bg-card p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className={cn('mt-1 text-2xl font-semibold tabular', tone === 'warning' && 'text-warning')}>{value}</p>
      {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

const dateTime = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
export const formatDateTime = (iso: string | null | undefined) => (iso ? dateTime.format(new Date(iso)) : '—');

/** Value for <input type="datetime-local"> in the user's own time zone. */
export function toLocalInput(date: Date) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function Field({ label, htmlFor, hint, children }: { label: string; htmlFor: string; hint?: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="text-sm font-medium">{label}</label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}
