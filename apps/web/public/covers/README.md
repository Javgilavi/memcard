# Seed catalogue covers

Official cover art for 168 of the games in `packages/catalogue/seed/games.json`, used so the prototype
looks real before the IGDB import is set up. Converted to WebP, at most 600 × 900.

The `label-*.webp` files are different: we drew them ourselves (`apps/web/scripts/labels`, run
`pnpm covers:labels`), for well-known games that aren't on Steam and that we have no official art of.
They show what a game is about, never its logo or its characters. Their lettering is
[Jersey 10](https://github.com/scfried/soft-type-jersey), under the SIL Open Font License.

**The official images are copyrighted by their publishers.** Showing a game's cover to identify it is
normal practice for catalogue sites, but it is not a licence (see `docs/10-risks-legal.md`). Keep
this repo private while it contains them, and switch to IGDB-provided covers
(`pnpm catalogue:import` with IGDB credentials) before a public launch.

| Source | Games |
|--------|-------|
| Steam store library art (600 × 900), fetched through Steam's public store API | 157 games — every seed game on Steam |
| Microsoft Store poster | Minecraft |
| RPGFan box scans, platform banner cropped off | Breath of the Wild, Tears of the Kingdom, Bloodborne |
| Wikipedia infobox cover (lower resolution, ~270–380 px) | Super Mario Odyssey, Metroid Dread, Super Metroid, Animal Crossing: New Horizons, Astro Bot, Shadow of the Colossus (2005 and 2018) |

New Steam covers come from `IStoreBrowseService/GetItems` (`library_capsule_2x`), resized to 600 × 900.
