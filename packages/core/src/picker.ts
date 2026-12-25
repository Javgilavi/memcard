import type { DbOrTx } from "@memcard/db";
import { gameGenres, games, gameTags, genres, libraryEntries, tags } from "@memcard/db/schema";
import { and, count, eq, exists, inArray, notInArray, or, type SQL, sql } from "drizzle-orm";
import { z } from "zod";
import { type GameSummary, summaryColumns } from "./games.ts";
import { parse } from "./validation.ts";

/**
 * "What should I play next?": a game from the player's queue (or one they
 * paused), at random, optionally in a mood. Not one they're still waiting
 * for. Moods are made of the catalogue's own tags and genres, so they need no
 * extra data.
 */
export const PICKER_MOODS = {
  cozy: { tags: ["cozy", "life-sim", "no-violence", "walking-sim"], genres: [] },
  story: { tags: ["story-rich", "choices-matter", "emotional", "mystery"], genres: [] },
  challenge: { tags: ["difficult", "soulslike", "roguelike", "bullet-hell"], genres: [] },
  explore: { tags: ["open-world", "exploration", "metroidvania", "sandbox"], genres: [] },
  spooky: { tags: ["horror", "dark", "lovecraftian"], genres: [] },
  friends: { tags: ["co-op", "online-multiplayer", "split-screen"], genres: [] },
  short: { tags: ["roguelike", "deckbuilder"], genres: ["puzzle", "arcade"] },
} as const satisfies Record<string, { tags: readonly string[]; genres: readonly string[] }>;

export type PickerMood = keyof typeof PICKER_MOODS;
export const PICKER_MOOD_NAMES = Object.keys(PICKER_MOODS) as PickerMood[];

export function isPickerMood(value: unknown): value is PickerMood {
  // Own keys only: `in` would also accept "toString" and friends.
  return typeof value === "string" && Object.hasOwn(PICKER_MOODS, value);
}

/** Most games a reroll remembers: the URL carries them. */
export const MAX_SKIPPED = 30;

export interface PickedGame {
  game: (GameSummary & { status: "queued" | "paused" }) | null;
  /** Games that fit (mood included), counting the one picked but not those skipped. */
  left: number;
  /** Everything in the queue and paused that can be played, whatever the mood. */
  total: number;
}

/** Games carrying one of the mood's tags (or, for some moods, genres). */
function moodFilter(db: DbOrTx, mood: PickerMood): SQL {
  const { tags: tagSlugs, genres: genreSlugs } = PICKER_MOODS[mood];
  const byTag = exists(
    db
      .select({ one: gameTags.tagId })
      .from(gameTags)
      .innerJoin(tags, eq(tags.id, gameTags.tagId))
      .where(and(eq(gameTags.gameId, games.id), inArray(tags.slug, [...tagSlugs]))),
  );
  if (genreSlugs.length === 0) return byTag;
  const byGenre = exists(
    db
      .select({ one: gameGenres.genreId })
      .from(gameGenres)
      .innerJoin(genres, eq(genres.id, gameGenres.genreId))
      .where(and(eq(gameGenres.gameId, games.id), inArray(genres.slug, [...genreSlugs]))),
  );
  return or(byTag, byGenre) as SQL;
}

/**
 * Picks one game. `skip` holds games already offered (a reroll); `random`
 * is injectable for tests. Two queries: how many fit, then the one at a
 * random position.
 */
export async function pickNextGame(
  db: DbOrTx,
  userId: string,
  options: { mood?: PickerMood; skip?: string[]; random?: () => number } = {},
): Promise<PickedGame> {
  const inBacklog = and(
    eq(libraryEntries.userId, userId),
    inArray(libraryEntries.status, ["queued", "paused"]),
    // What they paused they've played, whatever its date says.
    sql`(${libraryEntries.status} = 'paused' or ${games.firstReleasedOn} > current_date is not true)`,
  );
  const fits = options.mood ? moodFilter(db, options.mood) : undefined;
  const skip = parse(z.array(z.uuid()).max(MAX_SKIPPED), (options.skip ?? []).slice(-MAX_SKIPPED));
  const where = and(inBacklog, fits, skip.length ? notInArray(games.id, skip) : undefined);

  const [[all], [matching]] = await Promise.all([
    db
      .select({ n: count() })
      .from(libraryEntries)
      .innerJoin(games, eq(games.id, libraryEntries.gameId))
      .where(inBacklog),
    db
      .select({ n: count() })
      .from(libraryEntries)
      .innerJoin(games, eq(games.id, libraryEntries.gameId))
      .where(where),
  ]);
  const total = all?.n ?? 0;
  const left = matching?.n ?? 0;
  if (left === 0) return { game: null, left, total };

  const position = Math.min(left - 1, Math.floor((options.random ?? Math.random)() * left));
  const at = (offset: number) =>
    db
      .select({ ...summaryColumns, status: libraryEntries.status })
      .from(libraryEntries)
      .innerJoin(games, eq(games.id, libraryEntries.gameId))
      .where(where)
      .orderBy(games.id)
      .offset(offset)
      .limit(1);
  // A game can leave the queue between the count and the pick (played in another tab):
  // then take the first that's still there rather than say nothing fits.
  let [game] = await at(position);
  if (!game && position > 0) [game] = await at(0);
  return {
    game: game ? { ...game, status: game.status as "queued" | "paused" } : null,
    left,
    total,
  };
}
