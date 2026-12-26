export function RolesGridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div className="grid gap-4 md:grid-cols-2" role="status" aria-busy="true" aria-label="Loading roles">
      {Array.from({ length: count }).map((_, idx) => (
        <div key={idx} className="space-y-3 rounded-lg border bg-card p-4">
          <div className="flex items-center justify-between gap-3">
            <div className="h-5 w-32 animate-pulse rounded bg-muted motion-reduce:animate-none" />
            <div className="h-5 w-20 animate-pulse rounded-full bg-muted motion-reduce:animate-none" />
          </div>
          <div className="h-4 w-full animate-pulse rounded bg-muted motion-reduce:animate-none" />
          <div className="flex flex-wrap gap-1.5">
            <div className="h-6 w-24 animate-pulse rounded bg-muted motion-reduce:animate-none" />
            <div className="h-6 w-20 animate-pulse rounded bg-muted motion-reduce:animate-none" />
            <div className="h-6 w-28 animate-pulse rounded bg-muted motion-reduce:animate-none" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function RolesListSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="divide-y rounded-lg border bg-card" role="status" aria-busy="true" aria-label="Loading records">
      {Array.from({ length: rows }).map((_, idx) => (
        <div key={idx} className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="min-w-0 flex-1 space-y-2">
            <div className="h-4 w-48 max-w-full animate-pulse rounded bg-muted motion-reduce:animate-none" />
            <div className="h-3 w-72 max-w-full animate-pulse rounded bg-muted motion-reduce:animate-none" />
          </div>
          <div className="h-9 w-20 animate-pulse rounded bg-muted motion-reduce:animate-none" />
        </div>
      ))}
    </div>
  );
}
