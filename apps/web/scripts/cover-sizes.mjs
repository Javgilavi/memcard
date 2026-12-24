// Makes the small copies of the curated covers (public/covers/w160, w320) that cards use
// (src/lib/cover-image.ts). Run it after adding or replacing a cover: `pnpm covers:sizes`.
import { mkdir, readdir, rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const covers = fileURLToPath(new URL("../public/covers/", import.meta.url));
const files = (await readdir(covers)).filter((name) => name.endsWith(".webp"));

for (const width of [160, 320]) {
  const folder = `${covers}w${width}/`;
  await rm(folder, { recursive: true, force: true });
  await mkdir(folder);
  await Promise.all(
    files.map((name) =>
      sharp(`${covers}${name}`)
        .resize({ width, withoutEnlargement: true })
        .webp({ quality: 78, effort: 6 })
        .toFile(`${folder}${name}`),
    ),
  );
}
console.log(`${files.length} covers, in 160 and 320 pixels.`);
