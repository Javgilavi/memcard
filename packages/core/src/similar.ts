import type { DbOrTx } from "@memcard/db";
import { games, type tagCategory } from "@memcard/db/schema";
import { inArray, sql } from "drizzle-orm";
import { listed } from "./browse.ts";
import { family, type GameSummary, getGamesInOrder, hasCover } from "./games.ts";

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
/** The label groups that say what a game is like. Content warnings, age ratings and awards don't. */
const TELLING: (typeof tagCategory.enumValues)[number][] = [
  "perspective",
  "players",
  "style",
  "setting",
  "look",
];

const weightRows = sql.join(
  Object.entries(WEIGHTS).flatMap(([weight, slugs]) =>
    slugs.split(" ").map((slug) => sql`(${slug}, ${Number(weight)}::real)`),
  ),
  sql`, `,
);

/** Every label and genre that counts, with its weight. */
const weights = sql`
  with listed(slug, w) as (values ${weightRows}),
  weighed as (
    select t.id, coalesce(l.w, 1) as w from tags t left join listed l on l.slug = t.slug
     where ${inArray(sql`t.category`, TELLING)}
    union all
    select g.id, coalesce(l.w, 1) from genres g left join listed l on l.slug = g.slug
  )
  select id, w from weighed where w > 0`;

/** A game's labels and genres, by id. */
const traitsOf = (gameId: ReturnType<typeof sql>) => sql`(
  select tag_id from game_tags where game_id = ${gameId}
  union all
  select genre_id from game_genres where game_id = ${gameId})`;

/** How well known a game is, as a factor: of two that are as alike, the one people know goes first. */
const known = sql`(0.4 + 0.6 * least(${games.popularity}, 100) / 100)`;

/** Another game, and how alike the two are times how well known it is: from 0 to about 1. */
export interface Alike {
  id: string;
  match: number;
}

/** How many games are looked for: enough to suggest some the player doesn't have (suggestions.ts). */
const FOUND = 36;

/**
 * Added to the size of each game's set, as if each had something the other lacks: when "adventure"
 * is all that's known about two games, having it in common doesn't make them the same.
 */
const DOUBT = 4;

/**
 * The games most like this one, best match first: by the labels and genres they share (the cosine
 * of the two sets), a little more when the same people made them, times how well known they are.
 * Not its own editions, and one edition of each other game.
 *
 * Comparing with the whole catalogue would take seconds, so the games that share its most telling
 * labels are shortlisted first (~60 ms at full size).
 */
export async function findSimilar(db: DbOrTx, gameId: string): Promise<Alike[]> {
  const rows = await db.execute<{ id: string; match: number }>(sql`
    with weights as materialized (${weights}),
    mine as materialized (
      select id, w from weights where id in ${traitsOf(sql`${gameId}`)}
    ),
    shortlist as materialized (
      select ${games.id}, ${family} as family, ${known} as known
        from (
          with telling as (select id, w from mine order by w desc, id limit 4)
          select gt.game_id, t.w from telling t join game_tags gt on gt.tag_id = t.id
          union all
          select gg.game_id, t.w from telling t join game_genres gg on gg.genre_id = t.id
        ) sharing
        join ${games} on ${games.id} = sharing.game_id
       where ${listed} and ${hasCover}
         and ${family} <> (select ${family} from ${games} where ${games.id} = ${gameId})
       group by ${games.id}
       order by sum(sharing.w * sharing.w) * ${known} desc, ${games.id}
       limit 200
    ),
    scored as (
      select s.id, s.family, s.known * (
        both_have.size / sqrt((theirs.size + ${DOUBT}) * (select sum(w * w) + ${DOUBT} from mine))
        + case when exists (
            select 1 from game_companies a join game_companies b using (company_id)
             where a.game_id = ${gameId} and b.game_id = s.id
               and a.role = 'developer' and b.role = 'developer') then 0.1 else 0 end
      ) as match
      from shortlist s
      cross join lateral (
        select sum(w * w) as size from weights where id in ${traitsOf(sql`s.id`)}) theirs
      cross join lateral (
        select sum(w * w) as size from mine where id in ${traitsOf(sql`s.id`)}) both_have
    )
    select id, match::float8 as match
      from (select distinct on (family) * from scored order by family, match desc, id) best
     order by match desc, id
     limit ${FOUND}`);
  return rows.map(({ id, match }) => ({ id, match }));
}

/** The first `limit` of them, as cards. `alike` is what findSimilar said, if it's already known. */
export async function listSimilarGames(
  db: DbOrTx,
  gameId: string,
  limit = 12,
  alike?: Alike[],
): Promise<GameSummary[]> {
  const best = (alike ?? (await findSimilar(db, gameId))).slice(0, limit);
  return getGamesInOrder(
    db,
    best.map((game) => game.id),
  );
}
