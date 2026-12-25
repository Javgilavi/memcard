import type { DbOrTx } from "@memcard/db";
import { companies, gameCompanies, gameStats, games } from "@memcard/db/schema";
import { and, asc, desc, eq, inArray, or, sql } from "drizzle-orm";
import { browseOrder, listed } from "./browse.ts";
import { type GameSummary, normalizeSearchText, summaryColumns } from "./games.ts";
import { countPlayed, playedGames } from "./played.ts";

/**
 * A studio is anyone credited on a game: who made it (developer) or brought it out (publisher).
 * Their pages show every game we know of, cover art or not: whoever counts how many they've played
 * needs them all. DLC and expansions are part of their game, like everywhere else.
 */

export const STUDIO_ROLES = ["developer", "publisher"] as const;
export type StudioRole = (typeof STUDIO_ROLES)[number];

export const STUDIO_SORTS = ["popular", "newest", "oldest"] as const;
export type StudioSort = (typeof STUDIO_SORTS)[number];

export interface StudioBrief {
  slug: string;
  name: string;
  /** Games they're credited on. One they both made and brought out counts once. */
  games: number;
}

export interface Studio extends StudioBrief {
  id: string;
  /** Of those, the ones they made and the ones they brought out. */
  made: number;
  published: number;
  /** The years their first and last games came out, when we know any date. */
  from: number | null;
  to: number | null;
}

const countGames = sql<number>`(count(distinct ${games.id}))::int`;
const countAs = (role: StudioRole) =>
  sql<number>`(count(distinct ${games.id}) filter (where ${gameCompanies.role} = ${role}))::int`;
const yearOut = (of: "min" | "max") => sql<number | null>`extract(year from ${sql.raw(of)}(
  ${games.firstReleasedOn}) filter (where ${games.firstReleasedOn} <= current_date))::int`;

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
      from: yearOut("min"),
      to: yearOut("max"),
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
export async function listStudioGames(
  db: DbOrTx,
  studioId: string,
  {
    role,
    sort = "popular",
    limit = 60,
    offset = 0,
  }: { role?: StudioRole; sort?: StudioSort; limit?: number; offset?: number } = {},
): Promise<GameSummary[]> {
  return db
    .select(summaryColumns)
    .from(games)
    .leftJoin(gameStats, eq(gameStats.gameId, games.id))
    .where(sql`${games.id} in (${gamesOf(studioId, role)})`)
    .orderBy(...browseOrder(sort), asc(games.id))
    .limit(limit)
    .offset(offset);
}

/** How many of a studio's games a player has played, and what they think of them. */
export const countPlayedOfStudio = (
  db: DbOrTx,
  userId: string,
  studioId: string,
  role?: StudioRole,
) => countPlayed(db, userId, gamesOf(studioId, role));

/**
 * Studios by name, the closest first. Any word of it will do ("software" finds FromSoftware's
 * neighbours id Software and Bethesda Softworks), and spaces don't matter: "from software" is
 * FromSoftware.
 */
export async function searchStudios(db: DbOrTx, query: string, limit = 4): Promise<StudioBrief[]> {
  // As in the end of an address, where names are plain letters and dashes.
  const text = normalizeSearchText(query.slice(0, 100))
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  if (text.length < 2) return [];
  const joined = text.replaceAll("-", "");
  const name = sql`replace(${companies.slug}, '-', '')`;
  const exact = desc(sql`${name} = ${joined}`);
  // Thousands are called something with "studio" or "games": counting is for the closest few.
  const close = db
    .select({ id: companies.id })
    .from(companies)
    .where(or(sql`${name} like ${`${joined}%`}`, sql`${companies.slug} like ${`%-${text}%`}`))
    .orderBy(exact, sql`length(${companies.slug})`, companies.slug)
    .limit(200);
  return db
    .select({ slug: companies.slug, name: companies.name, games: countGames })
    .from(companies)
    .innerJoin(gameCompanies, eq(gameCompanies.companyId, companies.id))
    .innerJoin(games, and(eq(games.id, gameCompanies.gameId), listed))
    .where(inArray(companies.id, close))
    .groupBy(companies.id)
    .orderBy(exact, desc(countGames), asc(companies.name))
    .limit(limit);
}

/** Who made most of the games a player has played. One game alone says nothing. */
export async function listTopStudios(
  db: DbOrTx,
  userId: string,
  limit = 8,
): Promise<StudioBrief[]> {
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
