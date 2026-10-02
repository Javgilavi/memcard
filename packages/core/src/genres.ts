/**
 * Each game's card is framed in the colour of its main genre, so the shelf
 * reads by genre at a glance. Every frame/text pair meets WCAG AA (4.5:1)
 * for the title set on it. The short name is shown next to the year, so the
 * genre is never carried by colour alone.
 * Pure: safe to import from client code via `@memcard/core/genres`.
 */

export interface GenreStyle {
  /** Short label for cards, e.g. "RPG". */
  short: string;
  frame: string;
  onFrame: string;
}

const PAPER = "#fffbf4";
const INK = "#1b1a17";

/** Keyed by IGDB-style genre slug. */
export const GENRE_STYLES: Record<string, GenreStyle> = {
  adventure: { short: "Adventure", frame: "#2f7a4f", onFrame: PAPER },
  "role-playing-rpg": { short: "RPG", frame: "#6a3fa0", onFrame: PAPER },
  shooter: { short: "Shooter", frame: "#3a3f47", onFrame: PAPER },
  platform: { short: "Platformer", frame: "#1a6fb0", onFrame: PAPER },
  strategy: { short: "Strategy", frame: "#23395d", onFrame: PAPER },
  "real-time-strategy-rts": { short: "RTS", frame: "#23395d", onFrame: PAPER },
  "turn-based-strategy-tbs": { short: "Turn-based", frame: "#23395d", onFrame: PAPER },
  tactical: { short: "Tactics", frame: "#5f6b2e", onFrame: PAPER },
  simulator: { short: "Simulation", frame: "#c98a2e", onFrame: INK },
  puzzle: { short: "Puzzle", frame: "#0f766e", onFrame: PAPER },
  "hack-and-slash-beat-em-up": { short: "Action", frame: "#b3262e", onFrame: PAPER },
  "card-and-board-game": { short: "Cards", frame: "#8a5a2b", onFrame: PAPER },
  fighting: { short: "Fighting", frame: "#c2410c", onFrame: PAPER },
  racing: { short: "Racing", frame: "#e0a100", onFrame: INK },
  arcade: { short: "Arcade", frame: "#c2327a", onFrame: PAPER },
  music: { short: "Music", frame: "#8a4fd8", onFrame: PAPER },
  indie: { short: "Indie", frame: "#e9767a", onFrame: INK },
  sport: { short: "Sport", frame: "#2b6a8e", onFrame: PAPER },
  "visual-novel": { short: "Visual novel", frame: "#a2416f", onFrame: PAPER },
  "point-and-click": { short: "Point & click", frame: "#6e5a2c", onFrame: PAPER },
  moba: { short: "MOBA", frame: "#3b4a8c", onFrame: PAPER },
};

/** For games with no known genre. */
const UNKNOWN: GenreStyle = { short: "", frame: INK, onFrame: PAPER };

export function genreStyle(slug: string | null | undefined): GenreStyle {
  return (slug && GENRE_STYLES[slug]) || UNKNOWN;
}
