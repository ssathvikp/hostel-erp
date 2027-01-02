/**
 * Placeholders shaped like the sections they stand in for, so nothing jumps
 * when the data arrives on a slow connection (E8-T1). These sit in in-page
 * Suspense boundaries; there is deliberately no route-level loading.tsx.
 */

function Block({ className }: { className: string }) {
  return <div className={`animate-pulse rounded bg-slate-200 ${className}`} />;
}

export function FiguresSkeleton({ count = 4 }: { count?: 2 | 4 }) {
  return (
    <div
      role="status"
      aria-label="Loading figures"
      className={`grid grid-cols-2 gap-px overflow-hidden rounded-lg bg-slate-100 ${count === 4 ? "md:grid-cols-4" : ""}`}
    >
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="bg-white p-3 md:p-4">
          <Block className="h-4 w-20" />
          <Block className="mt-2 h-7 w-24" />
          {count === 2 && <Block className="mt-1 h-4 w-full max-w-44" />}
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

export function TodoSkeleton() {
  return (
    <div role="status" aria-label="Loading what there is to do">
      <Block className="mb-3 h-7 w-52" />
      <Block className="h-[4.5rem] w-full" />
    </div>
  );
}

/** Weekly complaints, then recent activity and pending payments. */
export function WorkQueueSkeleton() {
  return (
    <div className="space-y-6">
      <PanelSkeleton height="h-20" />
      <div className="grid gap-6 lg:grid-cols-2">
        <PanelSkeleton />
        <PanelSkeleton />
      </div>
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
