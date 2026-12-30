import type { DbOrTx } from "@memcard/db";
import { games, type tagCategory } from "@memcard/db/schema";
import { inArray, type SQL, sql } from "drizzle-orm";
import { listed } from "./browse.ts";
import { toCome } from "./calendar.ts";
import { family, type GameSummary, getGamesInOrder, presentable, summaryColumns } from "./games.ts";

/**
 * How alike two games are, from the labels and genres they carry. Each weighs as much as it says
 * about what playing the game is like: two deckbuilders have far more in common than two games in
 * 3D. Whatever isn't listed weighs 1, and a weight of 0 is left out.
 */
const WEIGHTS: Record<number, string> = {
  3: "soulslike roguelike metroidvania deckbuilder battle-royale jrpg crpg immersive-sim life-sim mmo moba racing sport music fighting visual-novel pinball quiz-trivia",
  2.5: "bullet-hell walking-sim base-building horror cozy puzzle",
  2: "turn-based stealth survival sandbox cyberpunk post-apocalyptic western lovecraftian virtual-reality shooter platform strategy real-time-strategy-rts turn-based-strategy-tbs tactical hack-and-slash-beat-em-up card-and-board-game point-and-click",
  1.5: "open-world choices-matter mystery historical mythology funny emotional pvp anime hand-drawn role-playing-rpg simulator arcade",
  0.5: "stylized realistic adventure indie",
  0: "single-player 3d",
};
const weightOf = new Map(
  Object.entries(WEIGHTS).flatMap(([weight, slugs]) =>
    slugs.split(" ").map((slug) => [slug, Number(weight)] as const),
  ),
);
/** What sharing a label or genre counts for: the square of its weight. */
const worth = (trait: string) => (weightOf.get(trait.replace("genre:", "")) ?? 1) ** 2;

/**
 * What a genre counts for when it's the main one of only one of two games, and genres are all we
 * know about either: Tetris is a puzzle, and Zelda only has some.
 */
const ON_THE_SIDE = 0.5;

/** The label groups that say what a game is like. Content warnings, age ratings and awards don't. */
const TELLING: (typeof tagCategory.enumValues)[number][] = [
  "perspective",
  "players",
  "style",
  "setting",
  "look",
];

/** What a game is like, as far as comparing it goes. */
export interface Likeness {
  id: string;
  /** Shared by a game and its editions. */
  family: string;
  /** The labels and genres that say something about it, by slug; genres start with "genre:". */
  traits: string[];
  /** The slug of the genre it is before any other, which colours its card. */
  mainGenre: string | null;
  /** Who made it, by slug. */
  developers: string[];
}

/** One of the best-known games. */
export interface KnownGame extends Likeness {
  /** How well known, from 0.4 to 1: of two that are as alike, the one people know goes first. */
  known: number;
}

/** Another game, and how alike the two are times how well known it is: from 0 to about 1. */
export interface Alike {
  id: string;
  match: number;
}

/** Finds the known games most like any other, best match first. */
export type FindAlike = (game: Likeness) => Alike[];

/** For callers that have the comparison prepared, or on its way. Without it, it's made here. */
export interface AlikeOption {
  findAlike?: FindAlike | Promise<FindAlike>;
}

/** How many games are the best known. From here down, few people know the names. */
const KNOWN = 5000;
/** And on one console: nobody looks through more to say which ones they've played. */
const KNOWN_ON = 600;
/** How much less a console's game counts as known when it's on PC too. */
const ON_PC_TOO = 40;
/** How many games to come are compared, the best known first. */
const TO_COME = 1000;
/** How many like a game are found: enough to suggest some the player doesn't have (suggestions.ts). */
const FOUND = 60;
/**
 * Added to the size of each game's set, as if each had something the other lacks: when "adventure"
 * is all that's known about two games, having it in common doesn't make them the same.
 */
const DOUBT = 4;
const SAME_DEVELOPER = 0.1;

async function readLikeness(db: DbOrTx, which: SQL, popularity: SQL = sql`${games.popularity}`) {
  type Row = Record<"id" | "family" | "traits" | "developers", string> & {
    popularity: number;
    main: string | null;
  };
  const rows = await db.execute<Row>(sql`
    select ${games.id}, ${family} as family, ${popularity} as popularity,
      (select g.slug from genres g where g.id = ${games.primaryGenreId}) as main,
      concat_ws(' ',
        (select string_agg(t.slug, ' ' order by t.slug) from game_tags gt join tags t on t.id = gt.tag_id
          where gt.game_id = ${games.id} and ${inArray(sql`t.category`, TELLING)}),
        (select string_agg('genre:' || g.slug, ' ' order by g.slug) from game_genres gg
           join genres g on g.id = gg.genre_id where gg.game_id = ${games.id})) as traits,
      coalesce((select string_agg(c.slug, ' ') from game_companies gc join companies c on c.id = gc.company_id
                 where gc.game_id = ${games.id} and gc.role = 'developer'), '') as developers
      from ${games} ${which}`);
  const words = (text: string) => text.split(" ").filter(Boolean);
  return rows.map(({ id, family, popularity, main, traits, developers }) => ({
    id,
    family,
    traits: words(traits).filter((trait) => worth(trait) > 0),
    mainGenre: main,
    developers: words(developers),
    known: Math.round(400 + 6 * Math.min(popularity, 100)) / 1000,
  }));
}

/** What some games are like. */
export async function getLikeness(db: DbOrTx, ids: string[]): Promise<Likeness[]> {
  return ids.length ? readLikeness(db, sql`where ${inArray(games.id, ids)}`) : [];
}

/**
 * The same for the best-known games of some platforms (their slugs): enough to page through. First
 * the ones a console is remembered by, which were never on PC: Mario before Hollow Knight.
 */
export async function listKnownGamesOn(db: DbOrTx, slugs: readonly string[]) {
  const popularity = sql`greatest(0, ${games.popularity} - case when exists (
    select 1 from game_platforms gp join platforms p on p.id = gp.platform_id
    where gp.game_id = ${games.id} and p.slug = 'win') then ${ON_PC_TOO}::int else 0 end)`;
  return readLikeness(
    db,
    sql`where ${listed} and ${presentable} and exists (
          select 1 from game_platforms gp join platforms p on p.id = gp.platform_id
          where gp.game_id = ${games.id} and ${inArray(sql`p.slug`, [...slugs])})
        order by ${popularity} desc, ${games.id} limit ${KNOWN_ON}`,
    popularity,
  );
}

/** The best-known games that can be suggested, best known first. They change rarely: keep them. */
export async function listKnownGames(db: DbOrTx): Promise<KnownGame[]> {
  return readLikeness(
    db,
    sql`where ${listed} and ${presentable} order by ${games.popularity} desc, ${games.id} limit ${KNOWN}`,
  );
}

/**
 * The games to come that can be suggested, best known first. Few people know them yet, so how well
 * known one is counts for a quarter of what it does with those that are out.
 */
export async function listGamesToCome(db: DbOrTx, today: string): Promise<KnownGame[]> {
  const coming = await readLikeness(
    db,
    sql`where ${toCome(today)} order by ${games.popularity} desc, ${games.id} limit ${TO_COME}`,
  );
  return coming.map((game) => ({ ...game, known: 1 - (1 - game.known) / 4 }));
}

/**
 * Prepares to compare games with the best-known ones, in memory: comparing two in the database
 * means reading most of the catalogue. Alike are those that share labels and genres (the cosine of
 * the two sets), a little more when the same people made them, times how well known the other is.
 * Never its own editions, and one edition of each other game.
 */
export function compareWith(known: KnownGame[]): FindAlike {
  const sizeOf = (traits: string[]) => traits.reduce((sum, trait) => sum + worth(trait), DOUBT);
  const sizes = known.map((game) => sizeOf(game.traits));
  const onlyGenres = ({ traits }: Likeness) => traits.every((trait) => trait.startsWith("genre:"));
  const vague = known.map(onlyGenres);
  /** Which of them carry each label or genre, and which each developer made, by their place. */
  const having = new Map<string, number[]>();
  const madeBy = new Map<string, number[]>();
  const add = (map: typeof having, key: string, place: number) => {
    const places = map.get(key);
    if (places) places.push(place);
    else map.set(key, [place]);
  };
  for (const [place, { traits, developers }] of known.entries()) {
    for (const trait of traits) add(having, trait, place);
    for (const developer of developers) add(madeBy, developer, place);
  }

  return (game) => {
    const shared = new Map<number, number>();
    const isVague = onlyGenres(game);
    for (const trait of game.traits) {
      const isMain = trait === `genre:${game.mainGenre}`;
      for (const place of having.get(trait) ?? []) {
        const { mainGenre } = known[place] as KnownGame;
        const onTheSide =
          (isVague || vague[place]) &&
          game.mainGenre !== null &&
          mainGenre !== null &&
          isMain !== (trait === `genre:${mainGenre}`);
        const more = worth(trait) * (onTheSide ? ON_THE_SIDE : 1);
        shared.set(place, (shared.get(place) ?? 0) + more);
      }
    }
    const bySame = new Set(game.developers.flatMap((developer) => madeBy.get(developer) ?? []));
    const size = sizeOf(game.traits);
    /** The best edition of each game. */
    const best = new Map<string, Alike>();
    for (const [place, common] of shared) {
      const other = known[place] as KnownGame;
      if (other.family === game.family) continue;
      const cosine = common / Math.sqrt(size * (sizes[place] as number));
      const match = other.known * (cosine + (bySame.has(place) ? SAME_DEVELOPER : 0));
      if (match > (best.get(other.family)?.match ?? 0))
        best.set(other.family, { id: other.id, match });
    }
    return [...best.values()]
      .sort((a, b) => b.match - a.match || a.id.localeCompare(b.id))
      .slice(0, FOUND);
  };
}

/** `compareWith` the best-known games there are now, for callers that didn't keep them. */
export const readyToCompare = async (db: DbOrTx) => compareWith(await listKnownGames(db));

/** A game like another, and why. */
export interface GameLike extends GameSummary {
  summary: string | null;
  /** The labels and genres both carry, as in `Likeness`: first the ones that say most about them. */
  shared: string[];
  /** The same people made both. */
  sameDeveloper: boolean;
}

/** What two games have in common, what says most about them first. */
const inCommon = (one: Likeness, other: Likeness) =>
  one.traits
    .filter((trait) => other.traits.includes(trait))
    .sort((a, b) => worth(b) - worth(a) || a.localeCompare(b));

/**
 * The games most like one of the best known, best match first, and what they share with it: a page
 * of its own. Null for a game that isn't among them. `without` some, say the rest of its series.
 */
export async function listGamesLike(
  db: DbOrTx,
  gameId: string,
  {
    known,
    findAlike,
    without = [],
    limit = 24,
  }: { known: KnownGame[]; findAlike: FindAlike; without?: string[]; limit?: number },
): Promise<GameLike[] | null> {
  const byId = new Map(known.map((game) => [game.id, game]));
  const game = byId.get(gameId);
  if (!game) return null;
  const ids = findAlike(game)
    .map(({ id }) => id)
    .filter((id) => !without.includes(id))
    .slice(0, limit);
  const found = await db
    .select({ ...summaryColumns, summary: games.summary })
    .from(games)
    .where(inArray(games.id, ids));
  return ids.flatMap((id) => {
    const card = found.find((row) => row.id === id);
    const other = byId.get(id);
    if (!card || !other) return [];
    const sameDeveloper = other.developers.some((maker) => game.developers.includes(maker));
    return [{ ...card, shared: inCommon(game, other), sameDeveloper }];
  });
}

/** The games most like this one, best match first, as cards. `without` some, say those shown already. */
export async function listSimilarGames(
  db: DbOrTx,
  gameId: string,
  {
    limit = 12,
    without = [],
    findAlike,
  }: { limit?: number; without?: string[] } & AlikeOption = {},
): Promise<GameSummary[]> {
  const [[game], find] = await Promise.all([
    getLikeness(db, [gameId]),
    findAlike ?? readyToCompare(db),
  ]);
  if (!game) return [];
  return getGamesInOrder(
    db,
    find(game)
      .map(({ id }) => id)
      .filter((id) => !without.includes(id))
      .slice(0, limit),
  );
}
