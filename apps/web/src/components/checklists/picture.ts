import type { GameSummary } from "@memcard/core";
import { CARD_PATH, WORDMARK_PATH, WORDMARK_VIEWBOX } from "@/components/layout/logo";
import { INK, LINE, MUTED, PAPER, SIGNAL } from "@/lib/card-colors";
import { smallCover } from "@/lib/cover-image";
import { t } from "@/lib/i18n";

/** Fills a phone's screen, like the pictures the server draws (lib/share-card.tsx). */
const WIDTH = 1080;
const HEIGHT = 1920;
const SIDE = 60;
/** Apps put their own buttons over the top and the bottom of a story: nothing to read goes there. */
const GRID_TOP = 600;
const GRID_BOTTOM = 1650;
const GAP = 8;

/** The fewest columns with which all the covers fit, so that they're as big as they can be. */
function gridFor(count: number) {
  for (let columns = 3; ; columns++) {
    const width = (WIDTH - 2 * SIDE - (columns - 1) * GAP) / columns;
    const height = width * 1.5;
    const rows = Math.ceil(count / columns);
    if (rows * (height + GAP) - GAP <= GRID_BOTTOM - GRID_TOP) return { columns, width, height };
  }
}

/** Null for a cover that doesn't arrive: its place stays empty, and the rest is drawn. */
function load(url: string | null) {
  if (!url) return null;
  return new Promise<HTMLImageElement | null>((resolve) => {
    const image = new Image();
    // Without it, a cover from another site would forbid the page to read its own drawing.
    image.crossOrigin = "anonymous";
    image.referrerPolicy = "no-referrer";
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = smallCover(url);
  });
}

/** The name the site gave one of its fonts (app/layout.tsx), ready to draw with. */
async function font(variable: string, weight: number) {
  const name = getComputedStyle(document.documentElement).getPropertyValue(variable);
  const at = (size: number) => `${weight} ${size}px ${name || "sans-serif"}`;
  // It's only a font: the browser's own does if it doesn't arrive.
  await document.fonts.load(at(40)).catch(() => {});
  return at;
}

/**
 * A picture for stories of what someone ticked: their number and all the covers, the ones they've
 * played in colour. It's drawn here because the server doesn't know: a visitor's ticks never leave
 * their browser.
 */
export async function drawChecklist({
  games,
  played,
  noun,
  shelf,
}: {
  games: GameSummary[];
  played: (gameId: string) => boolean;
  noun: string;
  /** The name of the player's shelf they're on. */
  shelf?: string;
}): Promise<Blob> {
  const [covers, display, mono] = await Promise.all([
    Promise.all(games.map((game) => load(game.coverUrl))),
    font("--font-bricolage", 700),
    font("--font-jetbrains", 600),
  ]);
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const pen = canvas.getContext("2d");
  if (!pen) throw new Error("This browser can't draw");
  pen.fillStyle = PAPER;
  pen.fillRect(0, 0, WIDTH, HEIGHT);

  const drawPath = (path: string, color: string, x: number, y: number, scale: number) => {
    pen.save();
    pen.translate(x, y);
    pen.scale(scale, scale);
    pen.fillStyle = color;
    pen.fill(new Path2D(path));
    pen.restore();
  };
  drawPath(CARD_PATH, SIGNAL, SIDE, 190, 0.62);
  pen.fillStyle = PAPER;
  pen.fillRect(SIDE + 11, 190 + 41, 37, 9);
  const [left = 0, top = 0] = WORDMARK_VIEWBOX.split(" ").map(Number);
  drawPath(WORDMARK_PATH, INK, SIDE + 80 - left * 0.058, 200 - top * 0.058, 0.058);

  /** Writes a line, smaller if it wouldn't fit. Returns where it ends. */
  const write = (
    text: string,
    {
      x = SIDE,
      y,
      size,
      face,
      color,
    }: Record<"y" | "size", number> & {
      x?: number;
      face: (size: number) => string;
      color: string;
    },
  ) => {
    pen.font = face(size);
    const room = WIDTH - SIDE - x;
    const wide = pen.measureText(text).width;
    if (wide > room) pen.font = face(Math.floor((size * room) / wide));
    pen.fillStyle = color;
    pen.fillText(text, x, y);
    return x + pen.measureText(text).width;
  };
  const count = games.filter((game) => played(game.id)).length;
  const end = write(String(count), { y: 510, size: 250, face: display, color: SIGNAL });
  write(t("checklists.pictureOf", { total: games.length, noun }), {
    x: end + 28,
    y: 510,
    size: 72,
    face: display,
    color: INK,
  });

  if (shelf) write(shelf, { y: 572, size: 44, face: display, color: MUTED });

  const { columns, width, height } = gridFor(games.length);
  const rows = Math.ceil(games.length / columns);
  games.forEach((game, i) => {
    const row = Math.floor(i / columns);
    // A last row that isn't full goes in the middle.
    const missing = row === rows - 1 ? rows * columns - games.length : 0;
    const x = SIDE + ((i % columns) + missing / 2) * (width + GAP);
    const y = GRID_TOP + row * (height + GAP);
    const cover = covers[i];
    pen.fillStyle = LINE;
    pen.fillRect(x, y, width, height);
    pen.globalAlpha = played(game.id) ? 1 : 0.14;
    if (cover) pen.drawImage(cover, x, y, width, height);
    else {
      pen.fillStyle = INK;
      pen.fillRect(x, y, width, height);
    }
    pen.globalAlpha = 1;
  });

  const below = GRID_TOP + rows * (height + GAP) + 80;
  write(t("checklists.pictureAsk"), { y: below, size: 58, face: display, color: INK });
  write(`${window.location.host}${shelf ? "" : "/checklists"}`, {
    y: below + 62,
    size: 34,
    face: mono,
    color: MUTED,
  });

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("The picture is empty"))),
      "image/png",
    );
  });
}
