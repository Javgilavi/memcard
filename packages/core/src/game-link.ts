/**
 * Links to a game, pasted in the search or shared from another app: which game is it? Steam's pages
 * have its number, and most others its name in the address.
 */
export interface GameLink {
  steamId?: string;
  /** The game's name, as far as the link says it, for pages we don't know. */
  words: string;
}

/** A game's page on Steam, written the way the catalogue keeps it. */
export const steamPage = (id: string | number) => `https://store.steampowered.com/app/${id}/`;

const LINK = /(?:https?|steam):\/\/\S+|\b(?:store\.steampowered|steamcommunity)\.com\/\S+/i;
const STEAM_ID =
  /(?:(?:store\.steampowered|steamcommunity)\.com|steamdb\.info)\/(?:agecheck\/)?(?:app|games)\/(\d{1,10})|\bs\.team\/a\/(\d{1,10})|^steam:\/\/\w+\/(\d{1,10})/i;
/** Parts of an address that name something else: the shop's sections and languages… */
const SECTION =
  /^(?:agecheck|apps?|browse|concept|(?:critic-|user-)?reviews|directory|discussions|games?|guides|home|news|products?|search|store|titles?|watch|wiki|workshop|[a-z]{2}-[a-z]{2,4})$/i;
/** …and Xbox's and PlayStation's numbers for a game. */
const CODE = /^(?:[9BC](?=[A-Z]*\d)[A-Z\d]{11}|[A-Z]{2}\d{4}-\w+-\w+)$/;

/** The link in a text, or null without one. `title` is what the page it's from was called, if known. */
export function readLink(text: string, title = ""): GameLink | null {
  const [link] = LINK.exec(text.slice(0, 2000)) ?? [];
  if (!link) return null;
  const name = link
    .replace(/^\w+:\/\//, "")
    .split(/[?#]/)[0]
    ?.split("/")
    .slice(1)
    .filter((part) => /\p{L}{3}|%\w\w/u.test(part) && !SECTION.test(part) && !CODE.test(part))
    .at(-1);
  return {
    steamId: STEAM_ID.exec(link)?.slice(1).find(Boolean),
    words: nameInAddress(name ?? "") || nameInTitle(title.slice(0, 200)),
  };
}

/** "Hades_(video_game)", "hades--1", "hades-4b2f1c", "hades-switch" and "Hades-1828137.html". */
const nameInAddress = (part: string) =>
  decode(part)
    .replace(/\.html?$/i, "")
    .replace(/--\d+$|-\d{6,}$|-(?=[a-f]*\d)[\da-f]{6}$|-switch(?:-2)?$/i, "")
    .replace(/\([^()]*\)/g, "")
    .replace(/[-_+\s]+/g, " ")
    .trim();

/** "Save 50% on Hades on Steam", "Buy Hades | Xbox" and "Hades (video game) - Wikipedia". */
const nameInTitle = (title: string) =>
  (title.split(/ [|–—:•-]+ /)[0] ?? "")
    .replace(/^(?:save \d+% on|buy) /i, "")
    .replace(/ (?:on steam|for nintendo switch(?: 2)?)$/i, "")
    .replace(/\([^()]*\)/g, "")
    .trim();

function decode(part: string) {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
}
