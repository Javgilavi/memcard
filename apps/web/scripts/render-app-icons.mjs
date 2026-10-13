// Renders the home-screen icons from src/app/icon.svg: the card mark centred
// on paper. Run from apps/web after changing the mark:
//   node scripts/render-app-icons.mjs
// (set CHROMIUM_PATH to use a browser other than Playwright's own).
// `scale` is the mark's height as a share of the icon; the maskable icon keeps
// it inside the central circle (80%) that Android launchers may crop to.
import { readFileSync } from "node:fs";
import { chromium } from "@playwright/test";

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
await browser.close();
