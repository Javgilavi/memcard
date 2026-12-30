import type { LeftInSeries } from "@memcard/core";
import Link from "@/components/ui/link";
import { t } from "@/lib/i18n";

/** Under a game's card: the series it's missing from, and how far they've got with it. */
export function SeriesUnderCard({ series }: { series: LeftInSeries["series"] }) {
  return (
    <div className="mt-2 text-xs">
      <Link
        href={`/series/${series.slug}`}
        className="block truncate font-semibold hover:underline"
      >
        {series.name}
      </Link>
      <span className="block text-ink-muted">
        {t("forYou.playedOf", { played: series.played, total: series.games })}
      </span>
    </div>
  );
}
