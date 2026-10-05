/** Small, reviewed launch pool. Add entries here before the pool wraps around. */
export type DailyDraft =
  | { kind: "wordle"; subject: "word"; answer: string; aliases: string[]; clues: string[] }
  | {
      kind: "clues";
      subject: "game" | "character";
      answer: string;
      aliases: string[];
      clues: string[];
      gameSlug: string;
    }
  | { kind: "cover"; subject: "game"; gameSlug: string; aliases: string[]; clues: string[] };

const words = [
  "PIXEL",
  "QUEST",
  "LEVEL",
  "BONUS",
  "SCORE",
  "ITEMS",
  "COMBO",
  "ARENA",
  "ARMOR",
  "MAGIC",
  "SWORD",
  "STEAM",
  "BLOCK",
  "COINS",
  "MARIO",
  "POWER",
  "RETRO",
  "RACER",
  "GAMER",
  "MOUSE",
  "SPEED",
  "LASER",
  "ROBOT",
  "SKILL",
];

const clueGames: Extract<DailyDraft, { kind: "clues" }>[] = [
  {
    kind: "clues",
    subject: "game",
    gameSlug: "hades",
    answer: "Hades",
    aliases: [],
    clues: [
      "You try to escape a realm ruled by your father.",
      "Each attempt changes the help you receive.",
      "Gods of Olympus lend you powers.",
      "Its hero is Zagreus.",
      "It is a roguelike by Supergiant Games.",
      "Its title is the name of the Greek god of the underworld.",
    ],
  },
  {
    kind: "clues",
    subject: "character",
    gameSlug: "god-of-war",
    answer: "Kratos",
    aliases: [],
    clues: [
      "This character has fought gods in two mythologies.",
      "He travels with his son.",
      "His signature weapons include chained blades.",
      "His son's name is Atreus.",
      "He is the protagonist of God of War.",
      "His name starts with K.",
    ],
  },
  {
    kind: "clues",
    subject: "game",
    gameSlug: "minecraft",
    answer: "Minecraft",
    aliases: [],
    clues: [
      "This game's world is built from blocks.",
      "You can craft tools and shelter.",
      "Its hostile creatures include creepers.",
      "Its default character is Steve.",
      "Mojang created it.",
      "Its name joins a word for mining with one for making.",
    ],
  },
  {
    kind: "clues",
    subject: "character",
    gameSlug: "the-legend-of-zelda-breath-of-the-wild",
    answer: "Link",
    aliases: [],
    clues: [
      "This hero often carries a sword and shield.",
      "He explores Hyrule.",
      "He often wears green, though not always.",
      "He rescues Princess Zelda.",
      "He wields the Master Sword.",
      "His name is four letters long.",
    ],
  },
  {
    kind: "clues",
    subject: "game",
    gameSlug: "portal-2",
    answer: "Portal 2",
    aliases: ["Portal Two"],
    clues: [
      "A puzzle game set in a test facility.",
      "You solve rooms by connecting two points.",
      "A talkative robot accompanies you.",
      "GLaDOS returns as a central character.",
      "Valve released this sequel in 2011.",
      "The title contains the word Portal and the number 2.",
    ],
  },
  {
    kind: "clues",
    subject: "character",
    gameSlug: "super-mario-odyssey",
    answer: "Mario",
    aliases: ["Super Mario"],
    clues: [
      "This character has starred in platform games for decades.",
      "He often collects coins.",
      "He has a brother named Luigi.",
      "He wears a red cap.",
      "He tries to stop Bowser.",
      "His first name begins with M.",
    ],
  },
  {
    kind: "clues",
    subject: "game",
    gameSlug: "stardew-valley",
    answer: "Stardew Valley",
    aliases: [],
    clues: [
      "You inherit a place in a small town.",
      "Days pass as you farm, fish and meet neighbours.",
      "Pelican Town is nearby.",
      "Its creator is ConcernedApe.",
      "Its name ends in Valley.",
      "Its name begins with Stardew.",
    ],
  },
  {
    kind: "clues",
    subject: "character",
    gameSlug: "hollow-knight",
    answer: "The Knight",
    aliases: ["Knight"],
    clues: [
      "This silent figure explores a ruined kingdom.",
      "It wears a pale mask with two horns.",
      "It fights with a nail.",
      "The kingdom is Hallownest.",
      "It is the playable character of Hollow Knight.",
      "Its name is a common title for a warrior.",
    ],
  },
  {
    kind: "clues",
    subject: "game",
    gameSlug: "celeste",
    answer: "Celeste",
    aliases: [],
    clues: [
      "The goal is to reach a mountain summit.",
      "Precision jumps and dashes are central.",
      "Its heroine is Madeline.",
      "It is known for its difficult platforming.",
      "Its soundtrack was composed by Lena Raine.",
      "Its title is also the mountain's name.",
    ],
  },
  {
    kind: "clues",
    subject: "character",
    gameSlug: "red-dead-redemption-2",
    answer: "Arthur Morgan",
    aliases: ["Arthur"],
    clues: [
      "This character belongs to an outlaw gang.",
      "He rides across the American frontier.",
      "Dutch van der Linde leads his gang.",
      "He is the protagonist of Red Dead Redemption 2.",
      "His first name is Arthur.",
      "His surname is Morgan.",
    ],
  },
  {
    kind: "clues",
    subject: "game",
    gameSlug: "undertale",
    answer: "Undertale",
    aliases: [],
    clues: [
      "You fall into an underground world.",
      "You can spare rather than fight enemies.",
      "Its characters include Sans and Papyrus.",
      "Toby Fox created it.",
      "Its name contains the word tale.",
      "Its name begins with Under.",
    ],
  },
  {
    kind: "clues",
    subject: "character",
    gameSlug: "the-witcher-3-wild-hunt",
    answer: "Geralt of Rivia",
    aliases: ["Geralt"],
    clues: [
      "This character hunts monsters for a living.",
      "He travels with a horse named Roach.",
      "He uses two swords and magical signs.",
      "He searches for Ciri.",
      "He is the main witcher in The Witcher 3.",
      "His name begins with Geralt.",
    ],
  },
];

const coverSlugs = [
  "elden-ring",
  "hades-ii",
  "hollow-knight-silksong",
  "outer-wilds",
  "disco-elysium",
  "baldurs-gate-3",
  "half-life-2",
  "bloodborne",
  "persona-5-royal",
  "chrono-trigger",
  "metroid-dread",
  "return-of-the-obra-dinn",
  "cyberpunk-2077",
  "animal-crossing-new-horizons",
  "mass-effect-2",
  "balatro",
  "astro-bot",
  "clair-obscur-expedition-33",
  "tunic",
  "death-stranding",
  "it-takes-two",
  "sekiro-shadows-die-twice",
  "shadow-of-the-colossus",
  "terraria",
  "slay-the-spire",
  "dead-cells",
  "cuphead",
  "subnautica",
];

function pick<T>(items: T[], index: number): T {
  const item = items[index % items.length];
  if (item === undefined) throw new Error("Daily puzzle pool is empty");
  return item;
}

/** Stable sequence shared by all users, with two image days in each four-day block. */
export function draftForDay(day: string): DailyDraft {
  const ordinal = Math.floor(Date.parse(`${day}T00:00:00Z`) / 86_400_000);
  const block = Math.floor(ordinal / 4);
  switch (ordinal % 4) {
    case 0:
      return {
        kind: "wordle",
        subject: "word",
        answer: pick(words, block),
        aliases: [],
        clues: [],
      };
    case 2:
      return pick(clueGames, block);
    default:
      return {
        kind: "cover",
        subject: "game",
        gameSlug: pick(coverSlugs, Math.floor(ordinal / 2)),
        aliases: [],
        clues: [],
      };
  }
}
