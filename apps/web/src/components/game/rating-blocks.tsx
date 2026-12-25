import { formatBlocks } from "@memcard/core/ratings";

/** Read-only rating: five square blocks, filled in halves. `rating` is 1–10. */
export function RatingBlocks({
  rating,
  size = "md",
}: {
  rating: number | null;
  size?: "xs" | "sm" | "md";
}) {
  if (!rating) return null;
  const px = { xs: 7, sm: 10, md: 14 }[size];
  return (
    <span
      className={`inline-flex items-center align-middle ${size === "xs" ? "gap-[2px]" : "gap-[3px]"}`}
      role="img"
      aria-label={`${formatBlocks(rating)} out of 5 blocks`}
    >
      {[1, 2, 3, 4, 5].map((block) => {
        const fill = rating >= block * 2 ? 1 : rating === block * 2 - 1 ? 0.5 : 0;
        return (
          <span
            key={block}
            className="relative inline-block border border-signal"
            style={{ width: px, height: px }}
          >
            <span
              className="absolute inset-y-0 left-0 bg-signal"
              style={{ width: `${fill * 100}%` }}
            />
          </span>
        );
      })}
    </span>
  );
}

/** Ten-bucket rating distribution for a game page. */
export function RatingHistogram({ histogram }: { histogram: number[] }) {
  const max = Math.max(1, ...histogram);
  return (
    <div className="flex h-12 items-end gap-[2px]" aria-hidden="true">
      {histogram.map((count, i) => (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: fixed ten buckets
          key={i}
          className="w-3 bg-ink-muted/40 forced-colors:bg-[CanvasText]"
          style={{ height: `${Math.max(4, (count / max) * 100)}%` }}
          title={`${formatBlocks(i + 1)}: ${count}`}
        />
      ))}
    </div>
  );
}
