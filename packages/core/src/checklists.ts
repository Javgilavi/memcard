import type { DbOrTx } from "@memcard/db";
import { gameStats, games, libraryEntries } from "@memcard/db/schema";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { type GameSummary, summaryColumns } from "./games.ts";
import { importRows } from "./imports.ts";
import { parse } from "./validation.ts";

const slugs = (text: string) => text.trim().split(/\s+/);

/**
 * "How many of these 100 games have you played?": lists that anyone can tick, with or without an
 * account, and share. They're made by hand from the curated games (catalogue/src/seed.ts), which
 * are always in the catalogue and come with a cover. The best known come first:
 * whoever opens one should have something to tick in the first row.
 */
export const CHECKLISTS = {
  "100-games": slugs(`
    minecraft mario-kart-8-deluxe grand-theft-auto-v poke-mon-red fortnite
    the-elder-scrolls-v-skyrim portal-2 super-mario-bros wii-sports the-witcher-3-wild-hunt
    red-dead-redemption-2 among-us grand-theft-auto-vi stardew-valley
    the-legend-of-zelda-breath-of-the-wild elden-ring the-legend-of-zelda-ocarina-of-time
    hollow-knight undertale the-last-of-us-part-i the-last-of-us-part-ii god-of-war hades
    cyberpunk-2077 baldurs-gate-3 super-mario-odyssey super-mario-64 super-smash-bros-ultimate
    animal-crossing-new-horizons terraria half-life-2 portal bioshock dark-souls marvels-spider-man
    counter-strike-2 league-of-legends world-of-warcraft overwatch left-4-dead-2 final-fantasy-vii
    chrono-trigger super-metroid shadow-of-the-colossus fallout-4 fallout-new-vegas mass-effect-2
    celeste cuphead limbo inside horizon-zero-dawn ghost-of-tsushima uncharted-4-a-thief-s-end
    bloodborne sekiro-shadows-die-twice resident-evil-4-2023 resident-evil-2-2019 doom-2016
    doom-eternal it-takes-two journey firewatch what-remains-of-edith-finch disco-elysium
    persona-5-royal nier-automata divinity-original-sin-2 sid-meiers-civilization-vi cities-skylines
    age-of-empires-ii-definitive-edition xcom-2 factorio rimworld kerbal-space-program
    slay-the-spire the-binding-of-isaac-rebirth dead-cells vampire-survivors balatro subnautica
    outer-wilds no-mans-sky valheim team-fortress-2 apex-legends halo-the-master-chief-collection
    monster-hunter-world street-fighter-6 the-legend-of-zelda-tears-of-the-kingdom astro-bot stray
    death-stranding half-life hotline-miami papers-please ori-and-the-blind-forest dota-2
    clair-obscur-expedition-33 hollow-knight-silksong`),
  "30-nintendo-games": slugs(`
    mario-kart-8-deluxe super-mario-bros poke-mon-red wii-sports
    the-legend-of-zelda-breath-of-the-wild animal-crossing-new-horizons super-mario-64
    super-smash-bros-ultimate super-mario-odyssey the-legend-of-zelda-ocarina-of-time mario-kart-wii
    super-mario-world the-legend-of-zelda-tears-of-the-kingdom poke-mon-emerald super-mario-galaxy
    splatoon-3 the-legend-of-zelda-a-link-to-the-past poke-mon-sword
    the-legend-of-zelda-twilight-princess super-mario-bros-wonder poke-mon-heartgold
    luigi-s-mansion-3 the-legend-of-zelda-majora-s-mask poke-mon-scarlet super-metroid
    the-legend-of-zelda-the-wind-waker poke-mon-legends-arceus metroid-prime
    kirby-and-the-forgotten-land fire-emblem-three-houses`),
  "40-indie-games": slugs(`
    stardew-valley undertale hollow-knight celeste hades cuphead terraria limbo inside
    vampire-survivors balatro dead-cells slay-the-spire the-binding-of-isaac-rebirth papers-please
    outer-wilds disco-elysium firewatch gris hotline-miami shovel-knight cult-of-the-lamb
    inscryption unpacking return-of-the-obra-dinn ftl-faster-than-light enter-the-gungeon tunic
    spiritfarer to-the-moon night-in-the-woods oxenfree a-short-hike into-the-breach
    hyper-light-drifter pizza-tower animal-well blue-prince hollow-knight-silksong hades-ii`),
  "30-role-playing-games": slugs(`
    the-elder-scrolls-v-skyrim the-witcher-3-wild-hunt elden-ring baldurs-gate-3 cyberpunk-2077
    final-fantasy-vii persona-5-royal undertale fallout-new-vegas mass-effect-2 chrono-trigger
    dark-souls nier-automata disco-elysium divinity-original-sin-2 fallout-4 yakuza-0
    final-fantasy-vii-remake clair-obscur-expedition-33 dragon-age-inquisition metaphor-refantazio
    persona-3-reload dragon-quest-xi-s octopath-traveler kingdom-come-deliverance-ii
    like-a-dragon-infinite-wealth final-fantasy-xvi sea-of-stars pillars-of-eternity
    chained-echoes`),
  "24-hard-games": slugs(`
    elden-ring dark-souls hollow-knight cuphead celeste bloodborne sekiro-shadows-die-twice
    dark-souls-iii hotline-miami dead-cells the-binding-of-isaac-rebirth doom-eternal
    monster-hunter-world enter-the-gungeon lies-of-p black-myth-wukong hollow-knight-silksong
    risk-of-rain-2 returnal deaths-door spelunky-2 katana-zero armored-core-vi-fires-of-rubicon
    devil-may-cry-5`),
  "20-quiet-games": slugs(`
    stardew-valley animal-crossing-new-horizons minecraft journey firewatch stray unpacking
    a-short-hike gris spiritfarer to-the-moon what-remains-of-edith-finch dave-the-diver dredge
    night-in-the-woods oxenfree ori-and-the-blind-forest the-stanley-parable-ultra-deluxe
    blue-prince pentiment`),
};

export type ChecklistId = keyof typeof CHECKLISTS;

export const CHECKLIST_IDS = Object.keys(CHECKLISTS) as ChecklistId[];

export const isChecklistId = (id: string): id is ChecklistId => Object.hasOwn(CHECKLISTS, id);

export interface Checklist {
  id: ChecklistId;
  /** In the list's own order. */
  games: GameSummary[];
}

/** Some checklists with their games, all of them if it isn't said which. */
export async function listChecklists(
  db: DbOrTx,
  ids: ChecklistId[] = CHECKLIST_IDS,
): Promise<Checklist[]> {
  const rows = await db
    .select(summaryColumns)
    .from(games)
    .leftJoin(gameStats, eq(gameStats.gameId, games.id))
    .where(
      inArray(
        games.slug,
        ids.flatMap((id) => CHECKLISTS[id]),
      ),
    );
  const bySlug = new Map(rows.map((game) => [game.slug, game]));
  return ids.map((id) => ({
    id,
    games: CHECKLISTS[id].flatMap((slug) => bySlug.get(slug) ?? []),
  }));
}

const tickedSchema = z.array(z.uuid()).max(1000);

/**
 * Puts the games a player ticked in their library, as finished: like an import, so none of it is
 * this year's news. What they've played already stays as it is; what was waiting in their queue or
 * wishlist isn't waiting any more.
 */
export async function keepTicked(db: DbOrTx, userId: string, ticked: string[]) {
  const ids = parse(tickedSchema, ticked);
  return db.transaction(async (tx) => {
    if (ids.length > 0)
      await tx
        .delete(libraryEntries)
        .where(
          and(
            eq(libraryEntries.userId, userId),
            inArray(libraryEntries.gameId, ids),
            inArray(libraryEntries.status, ["queued", "wishlist"]),
          ),
        );
    return importRows(
      tx,
      userId,
      ids.map((gameId) => ({ gameId, status: "finished" })),
    );
  });
}
