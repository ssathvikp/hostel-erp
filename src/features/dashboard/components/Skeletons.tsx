/**
 * Placeholders shaped like the sections they stand in for, so nothing jumps
 * when the data arrives on a slow connection (E8-T1). These sit in in-page
 * Suspense boundaries; there is deliberately no route-level loading.tsx.
 */

function Block({ className }: { className: string }) {
  return <div className={`animate-pulse rounded bg-slate-200 ${className}`} />;
}

export function FiguresSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading figures"
      className="grid grid-cols-2 gap-px overflow-hidden rounded-lg bg-slate-100 lg:grid-cols-4"
    >
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="bg-white p-3 md:p-4">
          <Block className="h-4 w-20" />
          <Block className="mt-2 h-7 w-24" />
        </div>
      ))}
    </div>
  );
}

export function BedSkeleton() {
  return (
    <div className="space-y-3">
      <Block className="h-6 w-28" />
      <FiguresSkeleton />
      <PanelSkeleton />
    </div>
  );
}

export function AttentionSkeleton() {
  return (
    <div role="status" aria-label="Loading what needs you today">
      <Block className="mb-2 h-4 w-32" />
      <Block className="h-14 w-full" />
    </div>
  );
}

export function PanelSkeleton({ height = "h-56" }: { height?: string }) {
  return (
    <div className="panel p-5" role="status" aria-label="Loading">
      <Block className="h-5 w-40" />
      <Block className={`mt-4 w-full ${height}`} />
    </div>
  );
}
