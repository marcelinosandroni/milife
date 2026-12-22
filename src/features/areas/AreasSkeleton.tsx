const SKELETON_CARDS = ["c1", "c2", "c3", "c4", "c5", "c6"] as const;

/** Loading fallback for `/areas`: header bar plus the 6-card grid shape. */
export function AreasSkeleton() {
  return (
    <div
      data-areas-skeleton=""
      aria-hidden="true"
      className="flex flex-col gap-4 md:gap-6"
    >
      <div className="flex flex-col gap-2">
        <div className="h-4 w-56 rounded bg-surface-raised" />
        <div className="h-8 w-48 rounded bg-surface-raised" />
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:gap-6">
        {SKELETON_CARDS.map((id) => (
          <div
            key={id}
            className="h-44 rounded-lg border border-border-subtle bg-surface-raised"
          />
        ))}
      </div>
    </div>
  );
}
