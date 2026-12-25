import type { PlayedCount } from "@memcard/core";
import { formatAverage, formatBlocks } from "@memcard/core/ratings";
import { ProgressBar } from "@/components/ui/progress-bar";
import { t } from "@/lib/i18n";

/** On a game the reader has played, with their rating of it if they gave one. */
export function PlayedMark({ rating }: { rating: number | null }) {
  return (
    <span className="inline-block rounded-sm bg-ink/90 px-1.5 py-0.5 font-mono text-[11px] leading-none font-semibold text-paper">
      <span aria-hidden="true">{rating ? `✓ ${formatBlocks(rating)}` : "✓"}</span>
      <span className="sr-only">
        {rating ? t("played.markRated", { blocks: formatBlocks(rating) }) : t("played.mark")}
      </span>
    </span>
  );
}

/** How many of a group of games (a studio's, a shelf's) the reader has played. */
export function PlayedBar({
  count: { played, average },
  total,
}: {
  count: PlayedCount;
  total: number;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border border-line bg-surface px-4 py-3">
      <p className="shrink-0 text-sm font-semibold">
        {played >= total ? t("played.all", { total }) : t("played.some", { played, total })}
      </p>
      <ProgressBar done={played} total={total} className="min-w-28 flex-1" />
      {average ? (
        <p className="shrink-0 font-mono text-xs text-ink-muted">
          {t("played.average", { average: formatAverage(average) ?? "" })}
        </p>
      ) : null}
    </div>
  );
}
