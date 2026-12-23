/**
 * Built-in avatars: 16×16 pixel sprites, outlined and shaded like a 16-bit
 * game's, so everyone can have a picture without uploading one. Stored on the
 * user as `preset:<id>` and drawn by /avatars/<id>.svg (presetSvg below).
 * Pure data: safe to import from client code via `@memcard/core/avatars`.
 */

export interface AvatarPreset {
  id: string;
  label: string;
  /** Behind the sprite: the wall and the floor it stands on. */
  background: [string, string];
  /** A colour for each letter in `rows`. */
  colors: Record<string, string>;
  /** 16 rows, `.` is transparent. Rows of 8 are the left half of a symmetrical sprite. */
  rows: string[];
}

export const AVATAR_PRESETS: AvatarPreset[] = [
  {
    id: "slime",
    label: "Slime",
    background: ["#f2b632", "#d9921a"],
    colors: { o: "#1b1a17", g: "#4fbf72", l: "#a5eab0", d: "#2f8f55", w: "#fffbf4", p: "#f08a8a" },
    rows: [
      "........",
      "........",
      "......oo",
      "....oogg",
      "...oglgg",
      "..ogllgg",
      "..oglggg",
      ".oglgggg",
      ".ogggwog",
      ".ogggoog",
      "ogpggggg",
      "ogppgggo",
      "oggggggg",
      "odgggggg",
      "oddddddd",
      ".ooooooo",
    ],
  },
  {
    id: "ghost",
    label: "Ghost",
    background: ["#2a8f88", "#17605b"],
    colors: { o: "#1b1a17", w: "#fffbf4", s: "#cfdcdc", p: "#f4a7a0", b: "#2b2a3a" },
    rows: [
      "........",
      ".....ooo",
      "....owww",
      "...owwww",
      "..owwwww",
      "..owwwww",
      "..owwbbw",
      "..owwbbw",
      "..owwbbw",
      "..owpwww",
      "..owwwwb",
      "..owwwww",
      "..owwwww",
      "..oswwsw",
      "..ososos",
      "...o.o.o",
    ],
  },
  {
    id: "cat",
    label: "Cat",
    background: ["#ef6547", "#c23a20"],
    colors: { o: "#1b1a17", k: "#3a3742", l: "#58535f", y: "#ffd24a", n: "#f4a7a0", w: "#fffbf4" },
    rows: [
      "........",
      "..o.....",
      ".oko....",
      ".oknoooo",
      ".oknkkkk",
      ".okkklkk",
      ".okkkkkk",
      "okkkkkkk",
      "okkyykkk",
      "okkyokkk",
      "okkkkkkn",
      "owkkkkok",
      ".okkkkko",
      ".ookkkkk",
      "...ooooo",
      "........",
    ],
  },
  {
    id: "robot",
    label: "Robot",
    background: ["#4a4f7c", "#2a2d4d"],
    colors: {
      o: "#1b1a17",
      m: "#c4ced6",
      l: "#eef3f6",
      d: "#8a97a3",
      r: "#ff5a3c",
      c: "#5fe3ff",
      k: "#26313a",
    },
    rows: [
      ".......r",
      ".......o",
      "....oooo",
      "...ollll",
      "..olmmmm",
      ".oolmmmm",
      "odomkkkk",
      "odomkcck",
      "odomkcck",
      ".oomkkkk",
      "..ommmmm",
      "..omkdkd",
      "..omdkdk",
      "..oddddd",
      "...ooooo",
      "........",
    ],
  },
  {
    id: "invader",
    label: "Invader",
    background: ["#2b2147", "#150f28"],
    colors: { g: "#7bf09a", l: "#d3ffdc", d: "#3aa863", e: "#150f28" },
    rows: [
      "........",
      "........",
      "...g....",
      "....g...",
      "...ggggg",
      "..gglggg",
      "..geeggg",
      ".ggeeggg",
      ".ggggggg",
      ".g.ggggg",
      ".g.ddddd",
      ".g.d....",
      "...dd...",
      "....dd..",
      "........",
      "........",
    ],
  },
  {
    id: "mushroom",
    label: "Mushroom",
    background: ["#38a29a", "#1f6d67"],
    colors: { o: "#1b1a17", r: "#ef4b32", l: "#ff8a70", w: "#fffbf4", c: "#f6e2c0", p: "#f4a7a0" },
    rows: [
      "........",
      ".....ooo",
      "...oorrr",
      "..orlrww",
      ".orlrrww",
      ".orrrrww",
      "orrrrrrr",
      "orwwrrrr",
      "orwwrrrr",
      "orrrrrrr",
      ".ooooooo",
      "...occoc",
      "...occoc",
      "...opccc",
      "....occc",
      ".....ooo",
    ],
  },
  {
    id: "potion",
    label: "Potion",
    background: ["#f2b632", "#cf8414"],
    colors: { o: "#1b1a17", k: "#a3683a", g: "#e6f4f4", p: "#9a5cf0", l: "#c9a2ff", d: "#6a34b8" },
    rows: [
      "........",
      ".....ooo",
      ".....okk",
      ".....okk",
      "....oooo",
      ".....ogg",
      ".....ogg",
      "....oggg",
      "...ogggg",
      "..olpppp",
      ".olppppp",
      ".opplppp",
      ".opppppp",
      ".odppppp",
      "..oddddd",
      "...ooooo",
    ],
  },
  {
    id: "heart",
    label: "Heart",
    background: ["#3a2a4d", "#201430"],
    colors: { o: "#1b1a17", r: "#ff4d5e", l: "#ff9aa4", w: "#fffbf4", d: "#c02440" },
    rows: [
      "................",
      "..oooo....oooo..",
      ".orrrro..orrrro.",
      "orwwrrroorrrrrro",
      "orwlrrrrrrrrrrdo",
      "orlrrrrrrrrrrrdo",
      "orrrrrrrrrrrrrdo",
      "orrrrrrrrrrrrrdo",
      ".orrrrrrrrrrrdo.",
      "..orrrrrrrrrdo..",
      "...orrrrrrrdo...",
      "....orrrrrdo....",
      ".....orrrdo.....",
      "......ordo......",
      ".......oo.......",
      "................",
    ],
  },
  {
    id: "star",
    label: "Star",
    background: ["#4b6be0", "#2b3f9a"],
    colors: { o: "#1b1a17", y: "#ffd24a", l: "#fff1b0", d: "#e29a1c" },
    rows: [
      ".......o",
      ".......o",
      "......oy",
      "......oy",
      ".....oyl",
      "oooooyyl",
      "oyyyyyyy",
      ".oyyylyy",
      "..oyyyoy",
      "...oyyoy",
      "...oyyyy",
      "..oyyyyy",
      "..oyyydo",
      ".oyydoo.",
      ".oddo...",
      ".ooo....",
    ],
  },
  {
    id: "controller",
    label: "Controller",
    background: ["#ef6547", "#c23a20"],
    colors: {
      o: "#1b1a17",
      b: "#4a4657",
      l: "#6c677c",
      d: "#312e3c",
      w: "#fffbf4",
      r: "#ff5a5a",
      y: "#ffd24a",
      g: "#5fd38a",
      c: "#5fc3ff",
    },
    rows: [
      "................",
      "................",
      "................",
      "...ooo....ooo...",
      "..ollloooolllo..",
      ".ollbbbbbbbbblo.",
      ".obbwbbbbbbybbo.",
      "obbwwwbbbbrbgbbo",
      "obbbwbbwwbbcbbbo",
      "obbbbbbbbbbbbbbo",
      "obbbwwbbbbwwbbbo",
      "obbbwwoooowwbbdo",
      "obbdoo....oobbdo",
      "obdo........obdo",
      ".oo..........oo.",
      "................",
    ],
  },
  {
    id: "frog",
    label: "Frog",
    background: ["#f29ab0", "#d4657f"],
    colors: {
      o: "#1b1a17",
      g: "#57c06a",
      l: "#a4e6a0",
      d: "#36904d",
      w: "#fffbf4",
      p: "#ef6d7c",
      c: "#e8f4c2",
    },
    rows: [
      "........",
      "..ooo...",
      ".ogggo..",
      "oglwwgoo",
      "ogwwoggg",
      "ogwwoggg",
      "oggggggg",
      "oggggggg",
      "opgggggg",
      "oogggggg",
      ".oggoooo",
      ".odccccc",
      "..odcccc",
      ".oggoccc",
      ".ooooooo",
      "........",
    ],
  },
  {
    id: "skull",
    label: "Skull",
    background: ["#2a8f88", "#17605b"],
    colors: { o: "#1b1a17", w: "#fffbf4", s: "#d8cfc0", k: "#2b2a3a", r: "#ff5a3c" },
    rows: [
      "........",
      "....oooo",
      "..oowwww",
      ".owwwwww",
      ".owwwwww",
      "owwwwwww",
      "owwkkkww",
      "owwkrkww",
      "owwkkkww",
      ".owwwwwk",
      ".osswwww",
      "..oossww",
      "...owkwk",
      "...owkwk",
      "...ossss",
      "....oooo",
    ],
  },
  {
    id: "dragon",
    label: "Dragon",
    background: ["#7a3fd0", "#43207c"],
    colors: {
      o: "#1b1a17",
      r: "#e8573f",
      l: "#ff9a78",
      d: "#a82f1b",
      y: "#ffd24a",
      w: "#fffbf4",
      k: "#5a1510",
    },
    rows: [
      ".oo....o",
      "oyo...oy",
      "oyyo..oy",
      ".oyyoooy",
      "..oyorrr",
      "o..orrlr",
      "ddoorrrr",
      ".dorrrrr",
      "ddorooor",
      ".doryyoo",
      "..orryyr",
      "..ordrrr",
      "...orrrr",
      "...orkrr",
      "...owrrr",
      "....oooo",
    ],
  },
  {
    id: "knight",
    label: "Knight",
    background: ["#3c6fb8", "#1f3f73"],
    colors: {
      o: "#1b1a17",
      m: "#c4ced6",
      l: "#f2f6f8",
      d: "#8795a3",
      r: "#ef4b32",
      k: "#22252e",
      y: "#ffd24a",
    },
    rows: [
      "......or",
      ".....orr",
      ".....orr",
      "....ooor",
      "...ollmm",
      "..olmmmm",
      "..olmmmm",
      "..ommmmy",
      "..oyyyyy",
      "..okkkky",
      "..oklkky",
      "..omkkmy",
      "..odmkmm",
      "..odmmkm",
      "...oddmm",
      "....oooo",
    ],
  },
  {
    id: "wizard",
    label: "Wizard",
    background: ["#1f7a74", "#0f4844"],
    colors: {
      o: "#1b1a17",
      b: "#5a55e0",
      l: "#8f8bff",
      d: "#3a36a8",
      y: "#ffd24a",
      s: "#f6cfa8",
      w: "#fffbf4",
    },
    rows: [
      ".......o",
      "......ob",
      ".....obl",
      ".....obb",
      "....obyb",
      "....obbb",
      "...obbbb",
      "..oyyyyy",
      "oobbbbbb",
      "oddddddd",
      ".oosssss",
      "..ossoss",
      "..owwwws",
      "..owwwww",
      "...owwww",
      "....ooww",
    ],
  },
  {
    id: "fox",
    label: "Fox",
    background: ["#58b06a", "#2f7a42"],
    colors: { o: "#1b1a17", f: "#f5853f", l: "#ffb27a", w: "#fffbf4", k: "#3a2a24" },
    rows: [
      "........",
      ".oo.....",
      ".oko....",
      ".okfo...",
      ".ofwfooo",
      ".offfflf",
      ".offffff",
      "offfffff",
      "offoffff",
      "offoffff",
      "owwfffff",
      "owwwwfff",
      ".owwwwwo",
      "..owwwwo",
      "...oowww",
      ".....ooo",
    ],
  },
  {
    id: "astronaut",
    label: "Astronaut",
    background: ["#23264d", "#0d0f24"],
    colors: { o: "#0b0c18", w: "#f7f5f0", s: "#c5cad3", v: "#2f7fd0", l: "#a9e2ff", r: "#ef4b32" },
    rows: [
      "........",
      "....oooo",
      "...owwww",
      "..owwwww",
      ".owwoooo",
      ".owovvvv",
      "oowovlvv",
      "osoovvvv",
      "osoovvvv",
      "oowovvvv",
      ".owwoooo",
      "..owwwww",
      "...ossss",
      "..owwwrw",
      ".owwwwww",
      ".osooooo",
    ],
  },
  {
    id: "octopus",
    label: "Octopus",
    background: ["#3aa0d8", "#1c628f"],
    colors: { o: "#1b1a17", p: "#c86be0", l: "#eaa8f5", d: "#8f3da8", w: "#fffbf4", b: "#f08a8a" },
    rows: [
      "........",
      ".....ooo",
      "...ooppp",
      "..oplppp",
      "..olpppp",
      "..oppppp",
      "..oppwwp",
      "..oppwop",
      "..opbppp",
      "..oppppo",
      "..oppppp",
      ".oppdppd",
      "oppoppop",
      "opo.opo.",
      "odo.odo.",
      ".o...o..",
    ],
  },
];

const PRESET_PREFIX = "preset:";

export function presetImage(id: string): string {
  return `${PRESET_PREFIX}${id}`;
}

export function findPreset(image: string | null | undefined): AvatarPreset | null {
  if (!image?.startsWith(PRESET_PREFIX)) return null;
  const id = image.slice(PRESET_PREFIX.length);
  return AVATAR_PRESETS.find((p) => p.id === id) ?? null;
}

/** Drawn for an account without a picture (one a moderator took down). */
export const DEFAULT_AVATAR_ID = "invader";

/** The avatar a new account starts with: picked from its handle, so people don't all look alike. */
export function startingAvatar(handle: string) {
  let hash = 0;
  for (const char of handle) hash = (hash * 31 + (char.codePointAt(0) ?? 0)) >>> 0;
  return presetImage((AVATAR_PRESETS[hash % AVATAR_PRESETS.length] as AvatarPreset).id);
}

/** Moves on when a sprite is redrawn, since browsers keep the drawings for a year. */
const ART_VERSION = 1;

/** Where a preset's drawing lives. */
export const presetUrl = (preset: AvatarPreset) => `/avatars/${preset.id}.svg?v=${ART_VERSION}`;

/** A preset as an SVG: one path per colour, made of runs of equal pixels. */
export function presetSvg({ background: [wall, floor], colors, rows }: AvatarPreset) {
  const paths: Record<string, string> = {};
  rows.forEach((half, y) => {
    const row = half.length === 8 ? half + [...half].reverse().join("") : half;
    for (const { 0: run, index: x } of row.matchAll(/([^.])\1*/g)) {
      const letter = run.charAt(0);
      paths[letter] = `${paths[letter] ?? ""}M${x} ${y}h${run.length}v1h-${run.length}z`;
    }
  });
  const sprite = Object.entries(paths).map(([c, d]) => `<path fill="${colors[c]}" d="${d}"/>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1 -1 18 18" shape-rendering="crispEdges"><path fill="${wall}" d="M-1-1h18v18h-18z"/><path fill="${floor}" d="M-1 9h18v8h-18z"/>${sprite.join("")}</svg>`;
}

/** The preset to draw for a user: their chosen one, or the default when they have no picture. */
export function avatarPresetFor(image: string | null | undefined): AvatarPreset | null {
  if (image && !image.startsWith(PRESET_PREFIX)) return null; // an uploaded picture
  return (
    findPreset(image) ?? (AVATAR_PRESETS.find((p) => p.id === DEFAULT_AVATAR_ID) as AvatarPreset)
  );
}

/**
 * Uploaded avatars are stored as `/media/avatars/<owner>-<12 hex>.webp`, where
 * `<owner>` comes from the user's id. The owner part is what stops one user
 * pointing their picture at someone else's upload (and later deleting it).
 */
export function avatarKeyPrefix(userId: string) {
  return userId.replace(/[^a-z0-9_-]/gi, "").slice(0, 40);
}

/** Whether `image` is a picture this user uploaded (not someone else's). */
export function isOwnUploadedAvatar(image: string, userId: string) {
  const owner = avatarKeyPrefix(userId);
  return owner !== "" && new RegExp(`^/media/avatars/${owner}-[0-9a-f]{12}\\.webp$`).test(image);
}

/** Profile pictures Google and Discord sign-in may set on a new account. */
const SOCIAL_AVATAR_HOSTS = new Set(["lh3.googleusercontent.com", "cdn.discordapp.com"]);

export function isSocialAvatar(image: string) {
  try {
    const url = new URL(image);
    return url.protocol === "https:" && SOCIAL_AVATAR_HOSTS.has(url.hostname);
  } catch {
    return false;
  }
}
