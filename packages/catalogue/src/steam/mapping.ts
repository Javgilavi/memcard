/**
 * How Steam's store data maps onto our genres and label vocabulary. These are
 * the same rules used to build the curated seed, kept here as tested code so
 * automatically discovered games are labelled the same way.
 */

/** Steam user tag → our label slug (see ../tags.ts). */
export const STEAM_TAG_LABELS: Record<string, string> = {
  "First-Person": "first-person",
  FPS: "first-person",
  "Third Person": "third-person",
  "Third-Person Shooter": "third-person",
  "Top-Down": "top-down",
  "Top-Down Shooter": "top-down",
  "Side Scroller": "side-view",
  "2D Platformer": "side-view",
  Isometric: "isometric",
  VR: "virtual-reality",
  MMORPG: "mmo",
  "Massively Multiplayer": "mmo",
  "Battle Royale": "battle-royale",
  "Open World": "open-world",
  "Open World Survival Craft": "open-world",
  "Souls-like": "soulslike",
  Roguelike: "roguelike",
  Roguelite: "roguelike",
  "Action Roguelike": "roguelike",
  "Traditional Roguelike": "roguelike",
  "Roguelike Deckbuilder": "deckbuilder",
  Deckbuilding: "deckbuilder",
  "Card Battler": "deckbuilder",
  Metroidvania: "metroidvania",
  "Turn-Based Combat": "turn-based",
  "Turn-Based Strategy": "turn-based",
  "Turn-Based Tactics": "turn-based",
  "Turn-Based": "turn-based",
  Stealth: "stealth",
  Survival: "survival",
  "Survival Horror": "survival",
  Sandbox: "sandbox",
  Crafting: "crafting",
  "Base Building": "base-building",
  "City Builder": "base-building",
  "Colony Sim": "base-building",
  Automation: "base-building",
  Building: "base-building",
  "Story Rich": "story-rich",
  "Choices Matter": "choices-matter",
  "Multiple Endings": "choices-matter",
  Exploration: "exploration",
  "Bullet Hell": "bullet-hell",
  JRPG: "jrpg",
  CRPG: "crpg",
  "Immersive Sim": "immersive-sim",
  "Walking Simulator": "walking-sim",
  Difficult: "difficult",
  "Life Sim": "life-sim",
  "Farming Sim": "life-sim",
  Fantasy: "fantasy",
  "Dark Fantasy": "fantasy",
  Magic: "fantasy",
  "Sci-fi": "sci-fi",
  Space: "sci-fi",
  Futuristic: "sci-fi",
  Cyberpunk: "cyberpunk",
  "Post-apocalyptic": "post-apocalyptic",
  Horror: "horror",
  "Psychological Horror": "horror",
  Mystery: "mystery",
  Detective: "mystery",
  Historical: "historical",
  Medieval: "historical",
  Mythology: "mythology",
  Western: "western",
  Lovecraftian: "lovecraftian",
  Relaxing: "cozy",
  Cozy: "cozy",
  Wholesome: "cozy",
  Dark: "dark",
  Gothic: "dark",
  Funny: "funny",
  Comedy: "funny",
  "Dark Humor": "funny",
  Emotional: "emotional",
  Sad: "emotional",
  "Pixel Graphics": "pixel-art",
  "Hand-drawn": "hand-drawn",
  "2D": "2d",
  "3D": "3d",
  Stylized: "stylized",
  Retro: "retro",
  Anime: "anime",
  Cartoony: "cartoon",
  Cartoon: "cartoon",
  Realistic: "realistic",
  Minimalist: "minimalist",
};

/**
 * Steam tag → genre slug. A game's main genre is the one from its most
 * strongly voted tag that maps here; "Indie" only when nothing else does.
 */
const STEAM_TAG_GENRES: Record<string, string> = {
  Fighting: "fighting",
  "2D Fighter": "fighting",
  "3D Fighter": "fighting",
  Racing: "racing",
  "Card Game": "card-and-board-game",
  "Card Battler": "card-and-board-game",
  Deckbuilding: "card-and-board-game",
  "Board Game": "card-and-board-game",
  Rhythm: "music",
  Music: "music",
  Shooter: "shooter",
  FPS: "shooter",
  "Third-Person Shooter": "shooter",
  "Looter Shooter": "shooter",
  "Hero Shooter": "shooter",
  "Arena Shooter": "shooter",
  Platformer: "platform",
  "2D Platformer": "platform",
  "3D Platformer": "platform",
  "Precision Platformer": "platform",
  Metroidvania: "platform",
  Puzzle: "puzzle",
  "Puzzle Platformer": "puzzle",
  RPG: "role-playing-rpg",
  "Action RPG": "role-playing-rpg",
  JRPG: "role-playing-rpg",
  CRPG: "role-playing-rpg",
  "Party-Based RPG": "role-playing-rpg",
  "Souls-like": "role-playing-rpg",
  RTS: "real-time-strategy-rts",
  "Turn-Based Strategy": "turn-based-strategy-tbs",
  "Turn-Based Tactics": "tactical",
  Tactical: "tactical",
  Strategy: "strategy",
  "Grand Strategy": "strategy",
  "4X": "strategy",
  "Tower Defense": "strategy",
  Simulation: "simulator",
  "Life Sim": "simulator",
  "Farming Sim": "simulator",
  "City Builder": "simulator",
  Automation: "simulator",
  Management: "simulator",
  "Hack and Slash": "hack-and-slash-beat-em-up",
  "Beat 'em up": "hack-and-slash-beat-em-up",
  "Character Action Game": "hack-and-slash-beat-em-up",
  "Spectacle fighter": "hack-and-slash-beat-em-up",
  Arcade: "arcade",
  Adventure: "adventure",
  "Action-Adventure": "adventure",
  "Point & Click": "adventure",
  "Visual Novel": "adventure",
  Indie: "indie",
};

/** Human names for the genre slugs we create, matching the seed catalogue. */
export const GENRE_NAMES: Record<string, string> = {
  adventure: "Adventure",
  "role-playing-rpg": "Role-playing (RPG)",
  platform: "Platform",
  puzzle: "Puzzle",
  shooter: "Shooter",
  indie: "Indie",
  simulator: "Simulator",
  strategy: "Strategy",
  "card-and-board-game": "Card & Board Game",
  "hack-and-slash-beat-em-up": "Hack and slash/Beat 'em up",
  fighting: "Fighting",
  racing: "Racing",
  tactical: "Tactical",
  arcade: "Arcade",
  music: "Music",
  "real-time-strategy-rts": "Real Time Strategy (RTS)",
  "turn-based-strategy-tbs": "Turn-based strategy (TBS)",
};

/** Genres from tag names in vote order: main genre first, at most three, Indie last. */
export function genresFromTags(tagNames: string[]): string[] {
  const found: string[] = [];
  for (const name of tagNames) {
    const genre = STEAM_TAG_GENRES[name];
    if (genre && !found.includes(genre)) found.push(genre);
  }
  const specific = found.filter((g) => g !== "indie");
  return [...specific, ...found.filter((g) => g === "indie")].slice(0, 3);
}

/** Steam's "supported player" category ids → player labels. */
const PLAYER_CATEGORIES: Record<number, string> = {
  2: "single-player",
  9: "co-op",
  38: "co-op",
  39: "co-op",
  48: "co-op",
  49: "pvp",
  36: "pvp",
  24: "split-screen",
  20: "mmo",
};

export function playerLabels(categoryIds: number[]): string[] {
  const out = categoryIds.flatMap((id) => (PLAYER_CATEGORIES[id] ? [PLAYER_CATEGORIES[id]] : []));
  // Online play: online co-op (38), online PvP (36) or MMO (20).
  if (categoryIds.some((id) => id === 38 || id === 36 || id === 20)) out.push("online-multiplayer");
  return [...new Set(out)];
}

const VIOLENCE_ORDER = ["intense-violence", "violence", "fantasy-violence"];

/** ESRB or PEGI descriptors → content labels, keeping only the strongest violence level. */
export function contentLabels(descriptors: string[]): string[] {
  const out: string[] = [];
  for (const raw of descriptors) {
    const d = raw.trim().toLowerCase();
    if (/^intense violence/.test(d)) out.push("intense-violence");
    else if (/fantasy violence|cartoon violence/.test(d)) out.push("fantasy-violence");
    else if (/violence/.test(d)) out.push("violence");
    else if (/blood and gore/.test(d)) out.push("blood-and-gore");
    else if (/strong language|bad language/.test(d)) out.push("strong-language");
    else if (/sex|nudity/.test(d)) out.push("sexual-content");
    else if (/drug|alcohol/.test(d)) out.push("drugs-and-alcohol");
  }
  const violence = VIOLENCE_ORDER.filter((v) => out.includes(v));
  return [...new Set(out.filter((t) => !VIOLENCE_ORDER.includes(t))), ...violence.slice(0, 1)];
}

/** ESRB rating code (agency 1) → label. */
export function esrbLabel(rating: string | undefined): string | null {
  const map: Record<string, string> = {
    e: "esrb-e",
    e10: "esrb-e10",
    t: "esrb-t",
    m: "esrb-m",
    ao: "esrb-ao",
  };
  return (rating && map[rating.toLowerCase()]) || null;
}

/** PEGI age (agency 2) → label. */
export function pegiLabel(rating: string | undefined): string | null {
  return rating && ["3", "7", "12", "16", "18"].includes(rating) ? `pegi-${rating}` : null;
}

/** Drops legal suffixes and trademark signs so the same studio isn't listed twice. */
export function cleanCompany(name: string): string {
  return (
    name
      .replace(/[®™]/g, "")
      // Collapse whitespace first so the suffix match below can't backtrack over long runs of spaces.
      .replace(/\s+/g, " ")
      .trim()
      .replace(
        /,? (Inc\.?|Co\., ?Ltd\.?|Ltd\.?|LTD\.?|LLC|Corp\.?|Corporation|GmbH|S\.A\.|Limited)$/i,
        "",
      )
      .trim()
      .replace(/,$/, "")
  );
}

/** Store titles carry trademark signs and shouting; keep the name, lose the marks. */
export function cleanTitle(name: string): string {
  return name
    .replace(/[®™]/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/** Steam descriptions arrive HTML-escaped. */
export function decodeEntities(text: string): string {
  return text
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}
