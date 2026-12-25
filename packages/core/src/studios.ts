import type { DbOrTx } from "@memcard/db";
import { companies, gameCompanies, games } from "@memcard/db/schema";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { listed } from "./browse.ts";
import {
  countGames,
  type GroupBrief,
  type GroupSort,
  type GroupYears,
  groupYears,
  listGroupGames,
  searchGroups,
} from "./game-groups.ts";
import { countPlayed, playedGames } from "./played.ts";

/** A studio is anyone credited on a game: who made it (developer) or brought it out (publisher). */

export const STUDIO_ROLES = ["developer", "publisher"] as const;
export type StudioRole = (typeof STUDIO_ROLES)[number];

/** `games` are those they're credited on. One they both made and brought out counts once. */
export interface Studio extends GroupBrief, GroupYears {
  id: string;
  /** Of those, the ones they made and the ones they brought out. */
  made: number;
  published: number;
}

const countAs = (role: StudioRole) =>
  sql<number>`(count(distinct ${games.id}) filter (where ${gameCompanies.role} = ${role}))::int`;

/** A studio by the last part of its address, or null when there's none with a game to show. */
export async function getStudio(db: DbOrTx, slug: string): Promise<Studio | null> {
  const [studio] = await db
    .select({
      id: companies.id,
      slug: companies.slug,
      name: companies.name,
      games: countGames,
      made: countAs("developer"),
      published: countAs("publisher"),
      ...groupYears,
    })
    .from(companies)
    .innerJoin(gameCompanies, eq(gameCompanies.companyId, companies.id))
    .innerJoin(games, and(eq(games.id, gameCompanies.gameId), listed))
    .where(eq(companies.slug, slug))
    .groupBy(companies.id);
  return studio ?? null;
}

/** The ids of a studio's games: all of them, or only the ones they made or brought out. */
const gamesOf = (studioId: string, role?: StudioRole) => sql`
  select ${games.id} from ${gameCompanies} join ${games} on ${games.id} = ${gameCompanies.gameId}
   where ${and(
     eq(gameCompanies.companyId, studioId),
     role ? eq(gameCompanies.role, role) : undefined,
     listed,
   )}`;

/** A studio's games, a page at a time. */
export const listStudioGames = (
  db: DbOrTx,
  studioId: string,
  {
    role,
    sort = "popular",
    ...page
  }: { role?: StudioRole; sort?: GroupSort; limit?: number; offset?: number } = {},
) => listGroupGames(db, gamesOf(studioId, role), { sort, ...page });

/** How many of a studio's games a player has played, and what they think of them. */
export const countPlayedOfStudio = (
  db: DbOrTx,
  userId: string,
  studioId: string,
  role?: StudioRole,
) => countPlayed(db, userId, gamesOf(studioId, role));

/** Studios by any word of their name, the closest first. */
export const searchStudios = (db: DbOrTx, query: string, limit = 4) =>
  searchGroups(
    db,
    {
      groups: sql`${companies}`,
      members: sql`select game_id, company_id as group_id from ${gameCompanies}`,
    },
    query,
    limit,
  );

/** Who made most of the games a player has played. One game alone says nothing. */
export async function listTopStudios(db: DbOrTx, userId: string, limit = 8): Promise<GroupBrief[]> {
  return db
    .select({ slug: companies.slug, name: companies.name, games: countGames })
    .from(sql`${playedGames(userId)} mine`)
    .innerJoin(games, sql`${games.id} = mine.game_id`)
    .innerJoin(
      gameCompanies,
      and(eq(gameCompanies.gameId, games.id), eq(gameCompanies.role, "developer")),
    )
    .innerJoin(companies, eq(companies.id, gameCompanies.companyId))
    .groupBy(companies.id)
    .having(sql`${countGames} > 1`)
    .orderBy(desc(countGames), asc(companies.name))
    .limit(limit);
}
