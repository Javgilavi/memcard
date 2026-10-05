/**
 * Built-in avatars: small pixel sprites in the brand palette, so everyone can
 * have a picture without uploading one. Stored on the user as `preset:<id>`.
 * Pure data: safe to import from client code via `@memcard/core/avatars`.
 *
 * Each sprite is a 10×10 grid. `.` is transparent; digits index `colors`.
 */

export interface AvatarPreset {
  id: string;
  label: string;
  background: string;
  colors: string[];
  pixels: string[];
}

const INK = "#1b1a17";
const PAPER = "#fffbf4";
const SIGNAL = "#e5482d";
const TEAL = "#1f7a74";
const AMBER = "#e0a100";

export const AVATAR_PRESETS: AvatarPreset[] = [
  {
    id: "slime",
    label: "Slime",
    background: AMBER,
    colors: ["", "#3fa56b", INK],
    pixels: [
      "..........",
      "...1111...",
      "..111111..",
      ".11211211.",
      ".11211211.",
      ".11111111.",
      "1111111111",
      "1111111111",
      "..........",
      "..........",
    ],
  },
  {
    id: "ghost",
    label: "Ghost",
    background: TEAL,
    colors: ["", PAPER, INK],
    pixels: [
      "..........",
      "...1111...",
      "..111111..",
      ".11111111.",
      ".12211221.",
      ".12211221.",
      ".11111111.",
      ".11111111.",
      ".11.11.11.",
      "..........",
    ],
  },
  {
    id: "cat",
    label: "Cat",
    background: SIGNAL,
    colors: ["", INK, AMBER, "#f4a7a0"],
    pixels: [
      "..........",
      ".1......1.",
      ".11....11.",
      ".11111111.",
      ".12111121.",
      ".11111111.",
      ".11133111.",
      "..111111..",
      ".11.11.11.",
      "..........",
    ],
  },
  {
    id: "robot",
    label: "Robot",
    background: INK,
    colors: ["", "#b9c2c9", "#6b665d", SIGNAL],
    pixels: [
      "....3.....",
      "....1.....",
      ".11111111.",
      ".13311331.",
      ".13311331.",
      ".11111111.",
      ".12222221.",
      ".11111111.",
      "..1....1..",
      "..........",
    ],
  },
  {
    id: "invader",
    label: "Invader",
    background: INK,
    colors: ["", "#7bd88f"],
    pixels: [
      "..........",
      "..1....1..",
      "...1..1...",
      "..111111..",
      ".11.11.11.",
      "1111111111",
      "1.111111.1",
      "1.1....1.1",
      "...11.11..",
      "..........",
    ],
  },
  {
    id: "mushroom",
    label: "Mushroom",
    background: TEAL,
    colors: ["", SIGNAL, PAPER, "#f1e3c8", INK],
    pixels: [
      "..........",
      "...1111...",
      "..121121..",
      ".11111111.",
      ".12111121.",
      "..........",
      "...3333...",
      "...3443...",
      "...3333...",
      "..........",
    ],
  },
  {
    id: "potion",
    label: "Potion",
    background: AMBER,
    colors: ["", "#8e5bd8", "#8a5a2b", INK],
    pixels: [
      "....22....",
      "....33....",
      "...3..3...",
      "..3....3..",
      ".31111113.",
      ".31111113.",
      ".31111113.",
      "..311113..",
      "...3333...",
      "..........",
    ],
  },
  {
    id: "heart",
    label: "Heart",
    background: INK,
    colors: ["", SIGNAL, PAPER],
    pixels: [
      "..........",
      ".11....11.",
      "1211..1111",
      "1111111111",
      "1111111111",
      ".11111111.",
      "..111111..",
      "...1111...",
      "....11....",
      "..........",
    ],
  },
  {
    id: "star",
    label: "Star",
    background: SIGNAL,
    colors: ["", AMBER, INK],
    pixels: [
      "....11....",
      "....11....",
      "...1111...",
      "1111111111",
      ".11211211.",
      "..111111..",
      "..11..11..",
      ".11....11.",
      ".1......1.",
      "..........",
    ],
  },
  {
    id: "controller",
    label: "Controller",
    background: AMBER,
    colors: ["", INK, PAPER, SIGNAL],
    pixels: [
      "..........",
      "..........",
      ".11111111.",
      "1121111311",
      "1222111131",
      "1121111311",
      "1111111111",
      ".111..111.",
      "..........",
      "..........",
    ],
  },
  {
    id: "frog",
    label: "Frog",
    background: SIGNAL,
    colors: ["", "#3fa56b", PAPER, INK],
    pixels: [
      "..........",
      "..11..11..",
      ".12311231.",
      ".11111111.",
      "1111111111",
      "1133333311",
      ".11111111.",
      "..1....1..",
      ".11....11.",
      "..........",
    ],
  },
  {
    id: "skull",
    label: "Skull",
    background: TEAL,
    colors: ["", PAPER, INK],
    pixels: [
      "..111111..",
      ".11111111.",
      "1111111111",
      "1122112211",
      "1122112211",
      "1111221111",
      ".11111111.",
      "..1.11.1..",
      "..111111..",
      "..........",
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

/** Everyone starts as the invader until they choose something else. */
export const DEFAULT_AVATAR_ID = "invader";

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
