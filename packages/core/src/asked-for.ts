import { normalizeSearchText } from "./games.ts";

/**
 * What someone types in the search when it isn't a title: "nintendo 64", "open world rpg",
 * "games like hades".
 */

/** What Browse can be filtered by, as `listBrowseFilters` gives it. */
interface Filters {
  platforms: { slug: string; name: string }[];
  genres: { slug: string; name: string }[];
  tags: { slug: string; name: string }[];
}

/** A Browse list, and what its filters are called. */
export interface AskedList {
  genre?: string;
  tag?: string;
  platform?: string;
  names: string[];
}

/** What else people call them. A name with another in brackets, "Role-playing (RPG)", has both already. */
const ALSO_CALLED = {
  genre: {
    "card-and-board-game": ["card", "card game", "board game"],
    "hack-and-slash-beat-em-up": ["beat em up", "hack n slash", "brawler"],
    platform: ["platformer", "platforming"],
    racing: ["driving", "race"],
    "role-playing-rpg": ["role playing game"],
    shooter: ["shooting", "fps", "first person shooter"],
    simulator: ["simulation", "sim"],
    sport: ["sports"],
    "turn-based-strategy-tbs": ["turn based strategies"],
  },
  tag: {
    "battle-royale": ["battle royal"],
    "co-op": ["coop", "cooperative"],
    cozy: ["cosy", "relaxing", "wholesome"],
    horror: ["scary"],
    "life-sim": ["life simulator"],
    mmo: ["mmorpg", "massively multiplayer"],
    "online-multiplayer": ["multiplayer", "online"],
    "pixel-art": ["pixel", "pixelated"],
    roguelike: ["roguelite", "rogue like", "rogue lite"],
    "sci-fi": ["scifi", "science fiction", "space"],
    "single-player": ["singleplayer", "solo"],
    soulslike: ["souls like", "soulsborne"],
    "split-screen": ["splitscreen", "couch co op", "local co op", "local multiplayer"],
    "story-rich": ["story", "narrative", "story driven"],
    "virtual-reality": ["vr"],
  },
  platform: {
    "3ds": ["3ds"],
    dc: ["dreamcast"],
    gba: ["gba"],
    gbc: ["gbc", "gameboy color"],
    gb: ["gameboy"],
    "genesis-slash-megadrive": ["mega drive", "megadrive", "genesis", "sega genesis"],
    ios: ["iphone", "ipad"],
    mac: ["macos"],
    n64: ["n64"],
    nds: ["ds", "nds"],
    nes: ["nes"],
    ngc: ["gamecube"],
    ps: ["ps1", "psx", "playstation 1"],
    ps2: ["ps2"],
    ps3: ["ps3"],
    "ps4--1": ["ps4"],
    ps5: ["ps5"],
    psp: ["psp"],
    psvita: ["vita", "ps vita"],
    "series-x-s": ["xbox series", "xbox series x", "xbox series s", "series x"],
    snes: ["snes", "super nintendo", "super nes"],
    switch: ["switch"],
    "switch-2": ["switch 2"],
    win: ["windows"],
  },
} as const satisfies Record<string, Record<string, readonly string[]>>;

/** Said around what's asked for. */
const FILLERS = new Set(
  "a action an and best for game good great in of on some the to top with".split(" "),
);

/** "Shooters" is what "shooter" is. */
const plain = (words: string) =>
  words
    .split(" ")
    .map((word) => (word.length > 3 ? word.replace(/s$/, "") : word))
    .join(" ");

/** Every way to say a name: "Hack and slash/Beat 'em up" is two, and so is "Real Time Strategy (RTS)". */
const waysToSay = (name: string) => [
  name,
  ...name.split(/[/()]/).filter((part) => part.trim().length > 1),
];

type Kind = keyof typeof ALSO_CALLED;

function phrases({ genres, tags, platforms }: Filters) {
  const all = new Map<string, { kind: Kind; slug: string; name: string }>();
  // "Arcade" and "Strategy" are a genre first.
  for (const [kind, list] of [
    ["genre", genres],
    ["tag", tags],
    ["platform", platforms],
  ] as const)
    for (const { slug, name } of list) {
      const also: Partial<Record<string, readonly string[]>> = ALSO_CALLED[kind];
      for (const said of [...waysToSay(name.replaceAll("&", "and")), ...(also[slug] ?? [])]) {
        const words = plain(normalizeSearchText(said));
        if (words && !all.has(words)) all.set(words, { kind, slug, name });
      }
    }
  return all;
}

/**
 * The Browse list that's asked for, when every word says something about it: "horror games for ps2",
 * and not "Silent Hill 2" or "Puzzle Quest". One of each kind at most, as in Browse.
 */
export function readAskedList(query: string, filters: Filters): AskedList | null {
  const words = plain(normalizeSearchText(query.slice(0, 100))).split(" ");
  const known = phrases(filters);
  const list: AskedList = { names: [] };
  for (let at = 0; at < words.length; ) {
    let length = Math.min(5, words.length - at);
    while (length > 0 && !known.has(words.slice(at, at + length).join(" "))) length--;
    const found = known.get(words.slice(at, at + length).join(" "));
    if (found) {
      if (list[found.kind]) return null;
      list[found.kind] = found.slug;
      list.names.push(found.name);
    } else if (!FILLERS.has(words[at] as string)) return null;
    at += Math.max(length, 1);
  }
  return list.names.length > 0 ? list : null;
}

/** "Hades", when it's games like it that are asked for. "Like a Dragon" is a game. */
export const readGamesLike = (query: string) =>
  /^\s*(?:(?:best|other|more|some)\s+)?(?:games?|something|anything)\s+(?:like|similar\s+to)\s+(\S.*?)\s*$/i.exec(
    query.slice(0, 100),
  )?.[1] ?? null;
