import type { Db } from "@memcard/db";
import {
  gameExternalIds,
  gameGenres,
  gameLinks,
  games,
  gameTags,
  genres,
  tags,
} from "@memcard/db/schema";
import { and, desc, eq, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { SteamStoreClient } from "./steam/client.ts";
import {
  isSuitableSteamItem,
  isUnsuitableSteamItem,
  SteamProvider,
  tagNamesOf,
} from "./steam/provider.ts";
import { pruneGames, upsertRefs, upsertTags } from "./store.ts";

export interface EnrichResult {
  checked: number;
  /** Games that now have what Steam knows: art, a summary, genres and labels. */
  filled: number;
  /** Games removed because Steam shows they're software or adult-only. */
  removed: number;
}

/**
 * How a game is played, which Steam says of nearly every game and Wikidata never does. A game
 * without any of these hasn't been filled in yet, or lost what it was given.
 */
const SAID_BY_STEAM = ["single-player", "co-op", "split-screen"];

/**
 * Some games stay as they are: Steam has no art for them, or says nothing of how they're played.
 * Asked for again after this long, not every day.
 */
const ASK_AGAIN_AFTER = "6 days";

/**
 * Games Steam has a page for and hasn't filled in: without a cover (they aren't in Browse, so
 * they go first), or without labels when only Wikidata has described them. Most notable first, and
 * not the ones it was asked about these days.
 */
export async function gamesToFillIn(db: Db, limit: number) {
  const unlabelled = and(
    sql`not exists (select 1 from ${gameTags} gt join ${tags} t on t.id = gt.tag_id
                     where gt.game_id = ${games.id} and t.slug in ${SAID_BY_STEAM})`,
    sql`not exists (select 1 from ${gameExternalIds} e
                     where e.game_id = ${games.id} and e.provider <> 'wikidata')`,
  );
  const rows = await db
    .select({ gameId: games.id, url: gameLinks.url })
    .from(games)
    .innerJoin(gameLinks, and(eq(gameLinks.gameId, games.id), eq(gameLinks.kind, "steam")))
    .where(
      and(
        or(isNull(games.coverUrl), unlabelled),
        or(
          isNull(gameLinks.askedAt),
          lt(gameLinks.askedAt, sql`now() - ${ASK_AGAIN_AFTER}::interval`),
        ),
      ),
    )
    .orderBy(desc(isNull(games.coverUrl)), desc(games.popularity), games.id)
    .limit(limit);
  return rows.flatMap((r) => {
    const appid = Number(/\/app\/(\d+)/.exec(r.url)?.[1]);
    return Number.isFinite(appid) && appid > 0 ? [{ gameId: r.gameId, appid }] : [];
  });
}

/**
 * Fills in what bare catalogue entries (from Wikidata) lack, from Steam's
 * store data: cover art, a short summary, labels (perspective, players,
 * content, age ratings) and a genre for the card colour. It only adds: titles,
 * dates and platforms stay as they are, and a cover, summary or genre already
 * set is kept. Upcoming games are included, since Steam has art for them early.
 */
export async function enrichFromSteam(
  db: Db,
  options: { limit?: number; client?: SteamStoreClient; onBatch?: (r: EnrichResult) => void } = {},
): Promise<EnrichResult> {
  const client = options.client ?? new SteamStoreClient();
  const provider = new SteamProvider({ client });
  const todo = await gamesToFillIn(db, options.limit ?? 1_000_000);
  const tagNames = await client.getTagNames();
  const result: EnrichResult = { checked: 0, filled: 0, removed: 0 };

  for (let i = 0; i < todo.length; i += 100) {
    const batch = todo.slice(i, i + 100);
    const gameByApp = new Map(batch.map((b) => [b.appid, b.gameId]));
    const [us, gb] = await Promise.all([
      client.getItems(
        batch.map((b) => b.appid),
        "US",
      ),
      client.getItems(
        batch.map((b) => b.appid),
        "GB",
      ),
    ]);
    const pegiById = new Map(gb.map((it) => [it.appid, it]));
    const unsuitable = us.filter(
      (it) => gameByApp.has(it.appid) && isUnsuitableSteamItem(it, tagNamesOf(it, tagNames)),
    );
    if (unsuitable.length > 0) {
      result.removed += await pruneGames(
        db,
        unsuitable.map((it) => gameByApp.get(it.appid) as string),
        "steam",
        "software or adult-only",
      );
    }
    const found = us
      .filter((it) => gameByApp.has(it.appid) && isSuitableSteamItem(it, tagNamesOf(it, tagNames)))
      .map((it) => ({
        gameId: gameByApp.get(it.appid) as string,
        game: provider.toCatalogueGame(it, tagNames, pegiById.get(it.appid)),
      }))
      .filter((f) => f.game.coverUrl);

    if (found.length > 0) {
      await db.transaction(async (tx) => {
        const genreIds = await upsertRefs(
          tx,
          genres,
          found.flatMap((f) => f.game.genres),
        );
        const tagIds = await upsertTags(
          tx,
          found.flatMap((f) => f.game.tags),
        );
        const values = sql.join(
          found.map(
            (f) =>
              sql`(${f.gameId}::uuid, ${f.game.coverUrl}, ${f.game.summary},
                   ${(f.game.primaryGenre && genreIds.get(f.game.primaryGenre)) || null}::uuid)`,
          ),
          sql`, `,
        );
        await tx.execute(sql`
          update ${games} set
            cover_url = coalesce(${games.coverUrl}, v.cover_url),
            summary = case when ${games.summary} = '' then v.summary else ${games.summary} end,
            primary_genre_id = coalesce(${games.primaryGenreId}, v.genre_id)
          from (values ${values}) as v(id, cover_url, summary, genre_id)
          where ${games.id} = v.id
            and (${games.coverUrl} is null
              or (${games.summary} = '' and v.summary <> '')
              or (${games.primaryGenreId} is null and v.genre_id is not null))`);
        const genreRows = found.flatMap((f) =>
          f.game.genres.flatMap((g) => {
            const genreId = genreIds.get(g.slug);
            return genreId ? [{ gameId: f.gameId, genreId }] : [];
          }),
        );
        const tagRows = found.flatMap((f) =>
          f.game.tags.flatMap((t) => {
            const tagId = tagIds.get(t.slug);
            return tagId ? [{ gameId: f.gameId, tagId }] : [];
          }),
        );
        if (genreRows.length) await tx.insert(gameGenres).values(genreRows).onConflictDoNothing();
        if (tagRows.length) await tx.insert(gameTags).values(tagRows).onConflictDoNothing();
      });
    }
    await db
      .update(gameLinks)
      .set({ askedAt: sql`now()` })
      .where(
        and(
          eq(gameLinks.kind, "steam"),
          inArray(
            gameLinks.gameId,
            batch.map((b) => b.gameId),
          ),
        ),
      );
    result.checked += batch.length;
    result.filled += found.length;
    options.onBatch?.(result);
  }
  return result;
}
