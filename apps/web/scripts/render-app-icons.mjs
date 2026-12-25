// Renders the home-screen icons from src/app/icon.svg: the card mark centred
// on paper. Run from apps/web after changing the mark:
//   node scripts/render-app-icons.mjs
// (set CHROMIUM_PATH to use a browser other than Playwright's own).
// `scale` is the mark's height as a share of the icon; the maskable icon keeps
// it inside the central circle (80%) that Android launchers may crop to.
import { readFileSync, writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";
import sharp from "sharp";

const svg = readFileSync("src/app/icon.svg", "utf8").replace(
  "<svg ",
  '<svg style="height:100%;width:auto;display:block" ',
);
const icons = [
  { out: "public/icons/icon-192.png", size: 192, scale: 0.7 },
  { out: "public/icons/icon-512.png", size: 512, scale: 0.7 },
  { out: "public/icons/icon-maskable-512.png", size: 512, scale: 0.5 },
  { out: "src/app/apple-icon.png", size: 180, scale: 0.66 },
];

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
for (const { out, size, scale } of icons) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(
    `<body style="margin:0;height:${size}px;background:#f4efe6;display:grid;place-items:center">` +
      `<div style="height:${Math.round(size * scale)}px">${svg}</div></body>`,
  );
  await page.screenshot({ path: out });
  await page.close();
  console.log(out);
}

// Android's status bar only keeps the shape of a notification's icon and paints it itself: the
// mark filled in, with its label cut out, on nothing.
const badge = await browser.newPage({ viewport: { width: 96, height: 96 } });
const shape = svg
  .replace(/<rect[^>]*>/, "")
  .replace(
    /d="([^"]+)" fill="[^"]+"/,
    'd="$1 M21 66H57a3 3 0 0 1 3 3V77a3 3 0 0 1-3 3H21a3 3 0 0 1-3-3V69a3 3 0 0 1 3-3Z" fill="#fff" fill-rule="evenodd"',
  );
await badge.setContent(
  `<body style="margin:0;height:96px;display:grid;place-items:center"><div style="height:88px">${shape}</div></body>`,
);
await badge.screenshot({ path: "public/icons/badge-96.png", omitBackground: true });
console.log("public/icons/badge-96.png");
await browser.close();

// The old favicon.ico, for programs that ask for it without reading the page (which names the
// SVG): a list of sizes, then a PNG for each.
const sizes = [16, 32, 48];
const pictures = await Promise.all(
  sizes.map((size) =>
    sharp("src/app/icon.svg", { density: 300 }).resize(size, size).ensureAlpha().png().toBuffer(),
  ),
);
const list = Buffer.alloc(6 + 16 * sizes.length);
list.writeUInt16LE(1, 2); // an icon, not a cursor
list.writeUInt16LE(sizes.length, 4);
let start = list.length;
for (const [i, picture] of pictures.entries()) {
  const entry = 6 + 16 * i;
  list.writeUInt8(sizes[i], entry);
  list.writeUInt8(sizes[i], entry + 1);
  list.writeUInt16LE(1, entry + 4);
  list.writeUInt16LE(32, entry + 6);
  list.writeUInt32LE(picture.length, entry + 8);
  list.writeUInt32LE(start, entry + 12);
  start += picture.length;
}
writeFileSync("public/favicon.ico", Buffer.concat([list, ...pictures]));
console.log("public/favicon.ico");
