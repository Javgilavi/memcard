/**
 * Placeholder cards shown while more games load. Pages themselves don't use
 * loading.tsx skeletons on purpose: a Suspense fallback on the destination
 * would stop the cover morph from pairing (see the view-transitions guide).
 */
export function CardGridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div
      className="grid grid-cols-2 gap-4 min-[420px]:grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6"
      aria-hidden="true"
    >
      {Array.from({ length: count }, (_, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: static placeholders
        <div key={i} className="skeleton notch aspect-[3/4.4]" />
      ))}
    </div>
  );
}
