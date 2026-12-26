import "server-only";
import { getGameCard, listRestOfSeries, listSeriesOf } from "@memcard/core";
import { getDb } from "@memcard/db";
import { cache } from "react";
import { gamesLike } from "@/lib/catalogue-cache";

/** A list shorter than this isn't worth a page. */
const AT_LEAST = 3;
/** Of its series, more games than anyone would take for something else. */
const SERIES_GAMES = 100;

/**
 * The game in the address, its closest series and the games like it that aren't in that one, once
 * per request. Only the best-known games have such a list: `alike` is null for the others.
 */
export const loadGamesLike = cache(async (slug: string) => {
  const db = getDb();
  const game = await getGameCard(db, slug);
  if (!game) return null;
  const [series] = await listSeriesOf(db, game.id);
  const rest = series ? await listRestOfSeries(db, series.id, game.id, SERIES_GAMES) : [];
  const alike = await gamesLike(
    game.id,
    rest.map(({ id }) => id),
  );
  return { game, series, alike: alike && alike.length >= AT_LEAST ? alike : null };
});
