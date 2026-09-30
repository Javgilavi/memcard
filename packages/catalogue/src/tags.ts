import type { TagCategory, TagRef } from "./types.ts";

/**
 * The labels a game can carry, beyond genre. Every provider maps onto this
 * list, so filters stay consistent whichever source a game came from.
 * To add one: add it here, then use its slug in seed/games.json or a mapping.
 */
const VOCABULARY: Record<TagCategory, Record<string, string>> = {
  perspective: {
    "first-person": "First-person",
    "third-person": "Third-person",
    "top-down": "Top-down",
    "side-view": "Side view",
    isometric: "Isometric",
    "virtual-reality": "Virtual reality",
  },
  players: {
    "single-player": "Single-player",
    "co-op": "Co-op",
    "online-multiplayer": "Online multiplayer",
    pvp: "PvP",
    "split-screen": "Split screen",
    mmo: "MMO",
  },
  style: {
    "open-world": "Open world",
    soulslike: "Soulslike",
    roguelike: "Roguelike",
    metroidvania: "Metroidvania",
    deckbuilder: "Deckbuilder",
    "turn-based": "Turn-based",
    stealth: "Stealth",
    survival: "Survival",
    sandbox: "Sandbox",
    crafting: "Crafting",
    "base-building": "Base building",
    "story-rich": "Story-rich",
    "choices-matter": "Choices matter",
    exploration: "Exploration",
    "bullet-hell": "Bullet hell",
    "battle-royale": "Battle royale",
    jrpg: "JRPG",
    crpg: "CRPG",
    "immersive-sim": "Immersive sim",
    "walking-sim": "Walking sim",
    difficult: "Difficult",
    "life-sim": "Life sim",
  },
  setting: {
    fantasy: "Fantasy",
    "sci-fi": "Sci-fi",
    cyberpunk: "Cyberpunk",
    "post-apocalyptic": "Post-apocalyptic",
    horror: "Horror",
    mystery: "Mystery",
    historical: "Historical",
    mythology: "Mythology",
    western: "Western",
    lovecraftian: "Lovecraftian",
    cozy: "Cozy",
    dark: "Dark",
    funny: "Funny",
    emotional: "Emotional",
  },
  look: {
    "pixel-art": "Pixel art",
    "hand-drawn": "Hand-drawn",
    "2d": "2D",
    "3d": "3D",
    stylized: "Stylized",
    retro: "Retro",
    anime: "Anime",
    cartoon: "Cartoon",
    realistic: "Realistic",
    minimalist: "Minimalist",
  },
  content: {
    "intense-violence": "Intense violence",
    violence: "Violence",
    "fantasy-violence": "Fantasy violence",
    "blood-and-gore": "Blood and gore",
    "no-violence": "No violence",
    "strong-language": "Strong language",
    "sexual-content": "Sexual content",
    "drugs-and-alcohol": "Drugs and alcohol",
  },
  rating: {
    "esrb-e": "ESRB Everyone",
    "esrb-e10": "ESRB Everyone 10+",
    "esrb-t": "ESRB Teen",
    "esrb-m": "ESRB Mature 17+",
    "esrb-ao": "ESRB Adults Only",
    "pegi-3": "PEGI 3",
    "pegi-7": "PEGI 7",
    "pegi-12": "PEGI 12",
    "pegi-16": "PEGI 16",
    "pegi-18": "PEGI 18",
  },
  award: {},
};

const BY_SLUG = new Map<string, TagRef>(
  Object.entries(VOCABULARY).flatMap(([category, entries]) =>
    Object.entries(entries).map(([slug, name]) => [
      slug,
      { slug, name, category: category as TagCategory },
    ]),
  ),
);

/** "goty-2017" → The Game Awards Game of the Year 2017. */
const GOTY = /^goty-(\d{4})$/;

/** Resolves a label slug, or null when it isn't in the vocabulary. */
export function tagRef(slug: string): TagRef | null {
  const known = BY_SLUG.get(slug);
  if (known) return known;
  const goty = GOTY.exec(slug);
  if (goty) return { slug, name: `Game of the Year ${goty[1]}`, category: "award" };
  return null;
}

export const TAG_CATEGORIES = Object.keys(VOCABULARY) as TagCategory[];
