/** The brand's colours in the pictures we draw to share: the light ones (DARK is for other sites). */
export const PAPER = "#f4efe6";
export const SURFACE = "#fffbf4";
export const INK = "#1b1a17";
export const MUTED = "#6b665d";
export const LINE = "#ddd5c7";
export const SIGNAL = "#cf3c22";

export interface CardColors {
  paper: string;
  surface: string;
  ink: string;
  muted: string;
  line: string;
  signal: string;
}

export const LIGHT: CardColors = {
  paper: PAPER,
  surface: SURFACE,
  ink: INK,
  muted: MUTED,
  line: LINE,
  signal: SIGNAL,
};

/** As in the dark theme (globals.css). */
export const DARK: CardColors = {
  paper: "#151412",
  surface: "#1f1d1a",
  ink: "#f1ece2",
  muted: "#a39d92",
  line: "#34312c",
  signal: "#ff6a4d",
};
