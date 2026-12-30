// Draws the labels of the games we have no official art of (labels.mjs) into public/covers, and a
// scene for each genre (scenes.mjs) into public/covers/scenes, for all the other games without art.
// Run it after changing one: `pnpm covers:labels`, and then `pnpm covers:sizes`.
import { mkdir, readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { canvas, HEIGHT, WIDTH } from "./canvas.mjs";
import { LABELS } from "./labels.mjs";
import { HOURS, SCENES } from "./scenes.mjs";

const { ImageResponse } = createRequire(import.meta.url)("next/og");
const SCALE = 8;
const [width, height] = [WIDTH * SCALE, HEIGHT * SCALE];
const here = (path) => fileURLToPath(new URL(path, import.meta.url));
const fonts = await Promise.all(
  ["latin", "latin-ext"].map(async (part) => ({
    name: `Jersey 10 ${part}`,
    data: await readFile(here(`font/jersey-10-${part}.woff`)),
  })),
);

/** A line of lettering, cut out: white with a hard dark edge, so that it reads on any picture. */
async function lettering(text, size, edge) {
  const [w, h] = [1700, Math.ceil(size * 1.3)];
  const around = [-1, 0, 1].flatMap((x) => [-1, 0, 1].map((y) => [x * edge, y * edge]));
  const textShadow = [...around, [0, edge * 2], [0, edge * 3]]
    .map(([x, y]) => `${x}px ${y}px 0 #17121f`)
    .join(", ");
  const response = new ImageResponse(
    {
      type: "div",
      props: {
        style: {
          display: "flex",
          padding: "0 40px",
          fontFamily: fonts.map((font) => font.name).join(", "),
          fontSize: size,
          color: edge ? "#fffaf0" : "#000",
          whiteSpace: "nowrap",
          ...(edge ? { textShadow } : {}),
        },
        children: text,
      },
    },
    { width: w, height: h, fonts },
  );
  const { data, info } = await sharp(Buffer.from(await response.arrayBuffer()))
    .trim({ background: "#00000000" })
    .toBuffer({ resolveWithObject: true });
  return { input: data, width: info.width, above: -(info.trimOffsetTop ?? 0) };
}

/** The title's lines, each as wide as it may be, under one another. */
async function title({ title, at }) {
  const lines = [];
  for (const [text, room] of title) {
    const plain = await lettering(text, 100, 0);
    const size = Math.min((room * SCALE * 100) / plain.width, 27 * SCALE);
    lines.push({ ...(await lettering(text, size, 5)), tall: Math.round(size * 0.72) });
  }
  const tall = lines.reduce((sum, line) => sum + line.tall, 0);
  let y = at === "top" ? 6 : height - tall - 58;
  return lines.map((line) => {
    const left = Math.round((width - line.width) / 2);
    const placed = { input: line.input, left, top: Math.max(Math.round(y + line.above), 0) };
    y += line.tall;
    return placed;
  });
}

const blownUp = (c, scale) =>
  sharp(c.pixels, { raw: { width: WIDTH, height: HEIGHT, channels: 3 } }).resize(
    WIDTH * scale,
    HEIGHT * scale,
    { kernel: "nearest" },
  );

const only = process.argv.slice(2);
for (const [slug, label] of Object.entries(LABELS)) {
  if (only.length && !only.includes(slug)) continue;
  const c = canvas();
  label.draw(c);
  await sharp(await blownUp(c, SCALE).png().toBuffer())
    .composite(await title(label))
    .webp({ quality: 88, effort: 6 })
    .toFile(here(`../../public/covers/label-${slug}.webp`));
}
await mkdir(here("../../public/covers/scenes"), { recursive: true });
for (const [genre, draw] of Object.entries(SCENES)) {
  if (only.length && !only.includes(genre)) continue;
  for (let hour = 0; hour < HOURS; hour++) {
    const c = canvas();
    draw(c, hour);
    await blownUp(c, 4)
      .webp({ lossless: true, effort: 6 })
      .toFile(here(`../../public/covers/scenes/${genre}-${hour}.webp`));
  }
}
console.log(`${only.length || Object.keys({ ...LABELS, ...SCENES }).length} drawn.`);
