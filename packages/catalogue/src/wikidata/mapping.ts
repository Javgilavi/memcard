/**
 * Wikidata → memcard vocabulary. Wikidata identifies platforms and genres by
 * item id (Q-number); these tables turn the common ones into the slugs the
 * rest of the catalogue already uses (IGDB-style). Anything not listed is
 * ignored rather than guessed. Counts in comments are video games using the
 * item (October 2026), to show what matters most.
 */

export interface PlatformRef {
  slug: string;
  name: string;
  abbreviation: string;
}

const p = (slug: string, name: string, abbreviation: string): PlatformRef => ({
  slug,
  name,
  abbreviation,
});

export const WIKIDATA_PLATFORMS: Record<string, PlatformRef> = {
  Q1406: p("win", "PC (Microsoft Windows)", "PC"), // 134k
  Q14116: p("mac", "Mac", "Mac"), // 25k
  Q13522376: p("mac", "Mac", "Mac"), // classic Mac OS
  Q388: p("linux", "Linux", "Linux"), // 18k
  Q19610114: p("switch", "Nintendo Switch", "Switch"), // 7k
  Q122761124: p("switch-2", "Nintendo Switch 2", "Switch 2"),
  Q48493: p("ios", "iOS", "iOS"), // 6k
  Q64350339: p("ios", "iOS", "iOS"), // iPadOS
  Q94: p("android", "Android", "Android"), // 5k
  Q5014725: p("ps4--1", "PlayStation 4", "PS4"), // 6k
  Q63184502: p("ps5", "PlayStation 5", "PS5"),
  Q10683: p("ps3", "PlayStation 3", "PS3"),
  Q10680: p("ps2", "PlayStation 2", "PS2"),
  Q10677: p("ps", "PlayStation", "PS1"),
  Q170325: p("psp", "PlayStation Portable", "PSP"),
  Q188808: p("psvita", "PlayStation Vita", "Vita"),
  Q132020: p("xbox", "Xbox", "Xbox"),
  Q48263: p("xbox360", "Xbox 360", "X360"),
  Q13361286: p("xboxone", "Xbox One", "XONE"),
  Q98973368: p("series-x-s", "Xbox Series X|S", "Series X|S"),
  Q8079: p("wii", "Wii", "Wii"),
  Q56942: p("wiiu", "Wii U", "Wii U"),
  Q182172: p("ngc", "Nintendo GameCube", "NGC"),
  Q184839: p("n64", "Nintendo 64", "N64"),
  Q172742: p("nes", "Nintendo Entertainment System", "NES"),
  Q183259: p("snes", "Super Nintendo Entertainment System", "SNES"),
  Q186437: p("gb", "Game Boy", "GB"),
  Q203992: p("gbc", "Game Boy Color", "GBC"),
  Q188642: p("gba", "Game Boy Advance", "GBA"),
  Q170323: p("nds", "Nintendo DS", "NDS"),
  Q203597: p("3ds", "Nintendo 3DS", "3DS"),
  Q10676: p("genesis-slash-megadrive", "Sega Mega Drive/Genesis", "Genesis"),
  Q200912: p("saturn", "Sega Saturn", "Saturn"),
  Q184198: p("dc", "Dreamcast", "DC"),
  Q99775: p("c64", "Commodore 64", "C64"),
  Q100047: p("amiga", "Amiga", "Amiga"),
  Q170434: p("dos", "DOS", "DOS"),
  Q192851: p("arcade", "Arcade", "Arcade"),
  Q6368: p("browser", "Web browser", "Web"),
  Q23882: p("zxs", "ZX Spectrum", "ZX"),
  Q478829: p("acpc", "Amstrad CPC", "CPC"),
  Q627302: p("atari-st", "Atari ST/STE", "ST"),
  Q206261: p("atari2600", "Atari 2600", "2600"),
  Q853547: p("msx", "MSX", "MSX"),
  Q249075: p("atari8bit", "Atari 8-bit", "A8"),
};

/** A Wikidata genre as a memcard genre (card colour, filter) and/or labels. */
interface GenreMapping {
  genre?: string;
  tags?: string[];
}

export const WIKIDATA_GENRES: Record<string, GenreMapping> = {
  Q23916: { genre: "adventure" }, // adventure, 42k
  Q343568: { genre: "adventure" }, // action-adventure, 22k
  Q1610017: { genre: "simulator" }, // simulation, 21k
  Q744038: { genre: "role-playing-rpg" }, // RPG, 20k
  Q472055: { genre: "strategy" }, // strategy, 20k
  Q860750: { genre: "racing" },
  Q868217: { genre: "sport" },
  Q1478420: { genre: "sport" }, // association football
  Q689445: { genre: "visual-novel" },
  Q54767: { genre: "puzzle" },
  Q25377002: { genre: "puzzle" }, // hidden object
  Q828322: { genre: "platform" },
  Q19643088: { genre: "platform", tags: ["metroidvania"] },
  Q862490: { tags: ["mmo", "online-multiplayer"] },
  Q175173: { genre: "role-playing-rpg", tags: ["mmo", "online-multiplayer"] },
  Q185029: { genre: "shooter", tags: ["first-person"] },
  Q380266: { genre: "shooter", tags: ["third-person"] },
  Q4282636: { genre: "shooter" },
  Q1044478: { genre: "shooter" }, // shoot 'em up
  Q1422746: { genre: "role-playing-rpg" }, // action RPG
  Q1529437: { genre: "tactical" }, // tactical RPG
  Q846224: { genre: "fighting" },
  Q208189: { genre: "real-time-strategy-rts" },
  Q2176159: { genre: "turn-based-strategy-tbs", tags: ["turn-based"] },
  Q584105: { genre: "music" },
  Q2632782: { genre: "music" }, // rhythm
  Q15613992: { genre: "arcade" },
  Q13717398: { genre: "arcade" }, // maze
  Q401831: { genre: "hack-and-slash-beat-em-up" },
  Q1163960: { genre: "hack-and-slash-beat-em-up" },
  Q333967: { genre: "adventure", tags: ["horror", "survival"] }, // survival horror
  Q11338014: { tags: ["horror"] },
  Q11590806: { genre: "point-and-click" },
  Q1143118: { genre: "adventure" }, // interactive fiction
  Q1143132: { tags: ["roguelike"] },
  Q1198141: { genre: "simulator" }, // business simulation
  Q1199309: { genre: "simulator", tags: ["life-sim"] },
  Q588289: { genre: "simulator", tags: ["base-building"] }, // city-building
  Q1339223: { genre: "visual-novel" }, // dating sim
  Q27670585: { tags: ["sci-fi"] },
  Q54323360: { tags: ["cyberpunk"] },
  Q115101598: { tags: ["post-apocalyptic"] },
  Q18759108: { genre: "racing" }, // kart racing
  Q30607131: { genre: "shooter", tags: ["battle-royale", "online-multiplayer", "pvp"] },
  Q1189206: { genre: "moba", tags: ["online-multiplayer", "pvp"] }, // multiplayer online battle arena
  Q1137896: { genre: "strategy" }, // tower defense
  Q105475134: { genre: "role-playing-rpg", tags: ["soulslike", "difficult"] },
  Q105098453: { tags: ["roguelike"] }, // roguelite
  Q85797695: { genre: "card-and-board-game", tags: ["roguelike", "deckbuilder"] },
  Q122766381: { genre: "card-and-board-game", tags: ["deckbuilder"] },
  Q142714: { genre: "card-and-board-game" }, // card game
  Q21030988: { tags: ["survival"] },
  Q116278106: { tags: ["survival", "sandbox"] },
  Q25397095: { tags: ["sandbox"] },
  Q858523: { tags: ["stealth"] },
  Q111149309: { genre: "simulator", tags: ["life-sim"] }, // farming simulation
  // From the list the import prints: genres that were all we'd have known of some games.
  Q63915391: { genre: "sport" }, // American football
  Q63915027: { genre: "sport" }, // basketball
  Q62019045: { genre: "sport" }, // baseball
  Q71474750: { genre: "sport" }, // ice hockey
  Q60256879: { genre: "sport" }, // golf
  Q61793886: { genre: "sport" }, // tennis
  Q3177953: { genre: "sport" }, // boxing
  Q105221690: { genre: "sport" }, // wrestling
  Q16935625: { genre: "sport" }, // fishing
  Q71474253: { genre: "sport" }, // hunting
  Q48997688: { genre: "card-and-board-game" }, // collectible cards
  Q67016067: { genre: "card-and-board-game" }, // card battles
  Q29471320: { genre: "card-and-board-game" }, // cards
  Q19272838: { genre: "card-and-board-game" }, // board game
  Q71679871: { genre: "card-and-board-game" }, // chess
  Q9318902: { genre: "card-and-board-game" }, // mahjong
  Q4740553: { genre: "simulator" }, // flight
  Q603481: { genre: "simulator" }, // combat flight
  Q1892535: { genre: "simulator" }, // space flight
  Q61507686: { genre: "simulator" }, // space trading
  Q3775539: { genre: "simulator" }, // government
  Q1036289: { genre: "simulator", tags: ["base-building"] }, // construction and management
  Q2313710: { genre: "tactical" }, // real-time tactics
  Q4375640: { genre: "tactical", tags: ["turn-based"] }, // turn-based tactics
  Q2454898: { genre: "strategy" }, // wargame
  Q105906396: { genre: "role-playing-rpg", tags: ["turn-based"] }, // turn-based RPG
  Q5923834: { genre: "role-playing-rpg", tags: ["jrpg"] }, // JRPG
  Q62591185: { genre: "platform" }, // puzzle-platformer
  Q116790414: { genre: "platform", tags: ["2d"] }, // 2D platform game
  Q116790461: { genre: "platform", tags: ["3d"] }, // 3D platform game
  Q127602751: { genre: "fighting", tags: ["2d"] }, // 2D fighting game
  Q130270628: { genre: "fighting", tags: ["3d"] }, // 3D fighting game
  Q2070892: { genre: "racing" }, // vehicular combat
  Q1417032: { genre: "racing" }, // sim racing
  Q60480500: { genre: "shooter" }, // run and gun
  Q96146141: { genre: "shooter" }, // horizontally scrolling
  Q96146237: { genre: "shooter" }, // vertically scrolling
  Q96146284: { genre: "shooter" }, // fixed shooter
  Q3965952: { genre: "shooter" }, // light gun
  Q2127647: { genre: "shooter" }, // rail shooter
  Q821157: { genre: "shooter", tags: ["bullet-hell"] }, // bullet hell
  Q7802107: { genre: "puzzle" }, // tile-matching
  Q3177954: { genre: "arcade" }, // pinball
  Q2941225: { genre: "arcade" }, // Breakout clone
  Q57775833: { genre: "arcade" }, // endless runner
  Q2628513: { genre: "point-and-click" }, // graphic adventure
  Q1635956: { genre: "adventure" }, // interactive film
  Q1049203: { genre: "visual-novel" }, // otome game
  Q125693245: { tags: ["roguelike"] }, // action roguelike
  Q42409239: { tags: ["fantasy"] }, // fantasy
  Q1223895: { tags: ["side-view"] }, // side-scrolling
};

/** Adult-only genres: games carrying them are left out, as with Steam discovery. */
export const ADULT_GENRES = new Set(["Q1046788", "Q3362070"]); // eroge, erotic video game

/** When a game has several genres, the most specific one colours its card. */
const GENRE_PRIORITY = [
  "fighting",
  "racing",
  "sport",
  "music",
  "puzzle",
  "platform",
  "card-and-board-game",
  "moba",
  "role-playing-rpg",
  "tactical",
  "real-time-strategy-rts",
  "turn-based-strategy-tbs",
  "hack-and-slash-beat-em-up",
  "visual-novel",
  "point-and-click",
  // Below the story genres: open-world and horror games tagged "shooter"
  // (GTA V, Resident Evil) read as adventures; pure shooters still get it.
  "adventure",
  "shooter",
  "strategy",
  "simulator",
  "arcade",
];

export function primaryGenreOf(genres: string[]): string | null {
  return GENRE_PRIORITY.find((g) => genres.includes(g)) ?? null;
}

/** Display names for genre slugs Wikidata adds beyond Steam's set (IGDB naming). */
export const EXTRA_GENRE_NAMES: Record<string, string> = {
  moba: "MOBA",
  sport: "Sport",
  "visual-novel": "Visual Novel",
  "point-and-click": "Point-and-click",
};
