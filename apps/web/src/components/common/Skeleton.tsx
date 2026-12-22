interface BoxProps {
  className?: string;
}

/** Single shimmering block. Always prefer this over a bare spinner on load. */
export function Skeleton({ className = "" }: BoxProps) {
  return <div className={`skeleton ${className}`} aria-hidden="true" />;
}

export function SkeletonText({ lines = 3, className = "" }: { lines?: number; className?: string }) {
  return (
    <div className={`space-y-2 ${className}`}>
      {Array.from({ length: lines }, (_, i) => (
        <div key={i} className="skeleton h-3.5" style={{ width: `${100 - i * 12}%` }} aria-hidden="true" />
      ))}
    </div>
  );
}

export function SkeletonCards({ count = 4 }: { count?: number }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="card p-4">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="mt-4 h-7 w-16" />
          <Skeleton className="mt-3 h-3 w-32" />
        </div>
      ))}
    </div>
  );
}

export function SkeletonTable({ rows = 6, cols = 5, minWidth = 760 }: { rows?: number; cols?: number; minWidth?: number }) {
  return (
    <div className="card overflow-x-auto">
      <table className="w-full text-left text-[13px]" style={{ minWidth }}>
        <thead>
          <tr className="border-b border-line">
            {Array.from({ length: cols }, (_, c) => (
              <th key={c} className="px-4 py-3">
                <Skeleton className="h-3 w-16" />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: rows }, (_, r) => (
            <tr key={r} className="border-b border-line last:border-0">
              {Array.from({ length: cols }, (_, c) => (
                <td key={c} className="px-4 py-3.5">
                  <Skeleton className="h-3.5" />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function SkeletonPanel({ className = "" }: { className?: string }) {
  return (
    <div className={`card p-4 ${className}`}>
      <Skeleton className="h-3 w-28" />
      <Skeleton className="mt-4 h-8 w-20" />
      <Skeleton className="mt-3 h-3 w-40" />
    </div>
  );
}

/** Chart-shaped placeholder (matches ResponsiveContainer heights). */
const BAR_HEIGHTS = ["h-1/3", "h-1/2", "h-2/3", "h-1/2", "h-3/4", "h-1/3", "h-2/3", "h-1/2", "h-1/3"] as const;

export function SkeletonChart({ height = 240 }: { height?: number }) {
  return (
    <div className="card p-4">
      <Skeleton className="h-3 w-32" />
      <div className="mt-4 flex items-end gap-2" style={{ height }}>
        {BAR_HEIGHTS.map((barClass, i) => (
          <Skeleton key={i} className={`flex-1 ${barClass}`} />
        ))}
      </div>
    </div>
  );
}
