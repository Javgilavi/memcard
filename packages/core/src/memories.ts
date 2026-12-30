import type { DbOrTx } from "@memcard/db";
import { games, saves } from "@memcard/db/schema";
import { and, desc, eq, lt, sql } from "drizzle-orm";
import { summaryColumns } from "./games.ts";

/** When all that's known is the year, players and other sites write its first day or its last. */
const ONLY_A_YEAR = ["01-01", "12-31"];

/**
 * A game the player finished on this very day of another year, to remember it by: the one they
 * liked most, if there are several. Most days there's none.
 */
export async function finishedOnThisDay(db: DbOrTx, userId: string, today: string) {
  const day = today.slice(5);
  if (ONLY_A_YEAR.includes(day)) return null;
  const [memory] = await db
    .select({
      saveId: saves.id,
      rating: saves.rating,
      yearsAgo: sql<number>`(extract(year from ${today}::date) - extract(year from ${saves.finishedOn}))::int`,
      game: summaryColumns,
    })
    .from(saves)
    .innerJoin(games, eq(games.id, saves.gameId))
    .where(
      and(
        eq(saves.userId, userId),
        sql`to_char(${saves.finishedOn}, 'MM-DD') = ${day}`,
        lt(saves.finishedOn, `${today.slice(0, 4)}-01-01`),
      ),
    )
    .orderBy(sql`${saves.rating} desc nulls last`, desc(saves.finishedOn), saves.id)
    .limit(1);
  return memory ?? null;
}

export type Memory = NonNullable<Awaited<ReturnType<typeof finishedOnThisDay>>>;
