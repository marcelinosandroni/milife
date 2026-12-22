function Bone({ className }: { className: string }) {
  return (
    <div
      aria-hidden="true"
      className={`animate-pulse rounded-md bg-surface-container motion-reduce:animate-none ${className}`}
    />
  );
}

/**
 * Suspense fallback for the Hoje screen: mirrors the Stitch grid (diagnosis,
 * priorities, consistency/habits, panorama/momentum) so the swap is silent.
 */
export function TodaySkeleton() {
  return (
    <div
      data-testid="today-skeleton"
      aria-busy="true"
      className="flex flex-col gap-4 md:gap-6"
    >
      <div className="flex items-center justify-between gap-3">
        <Bone className="h-8 w-64 max-w-[60%]" />
        <Bone className="hidden h-11 w-36 md:block" />
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-12 md:gap-5">
        <div className="flex flex-col gap-4 md:col-span-8 md:gap-5">
          <Bone className="h-44" />
          <Bone className="h-64" />
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Bone className="h-48" />
            <Bone className="h-48" />
          </div>
        </div>
        <div className="flex flex-col gap-4 md:col-span-4 md:gap-5">
          <Bone className="h-72" />
          <Bone className="h-64" />
        </div>
      </div>
    </div>
  );
}
