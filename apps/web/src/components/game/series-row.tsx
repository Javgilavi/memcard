import type { GameSummary } from "@memcard/core";
import { t } from "@/lib/i18n";
import { GameCard } from "./game-card";
import { GameRow } from "./game-row";
import { PlayedMark } from "./played";
import { ReleaseDay } from "./release-day";

/** The other games of a series, on the page of one of them, in the order they came out. */
export function SeriesRow({
  series,
  games,
  played,
  today,
}: {
  series: { slug: string; name: string };
  games: GameSummary[];
  /** What the reader has played of them, by id, with their ratings. */
  played?: Map<string, number | null>;
  today: string;
}) {
  if (games.length === 0) return null;
  return (
    <GameRow title={t("series.more", { name: series.name })} href={`/series/${series.slug}`}>
      {games.map((game) => (
        <li key={game.id} className="snap-start">
          <GameCard
            game={game}
            mark={played?.has(game.id) ? <PlayedMark rating={played.get(game.id) ?? null} /> : null}
            within={series.name}
          />
          {game.firstReleasedOn && game.firstReleasedOn > today ? (
            <ReleaseDay date={game.firstReleasedOn} />
          ) : null}
        </li>
      ))}
    </GameRow>
  );
}
