// Loaded into the e2e server (playwright.config.ts) to answer for Steam's API, which tests never
// call. The friends of a made-up account are those whose SteamID differs only in its last digit,
// and the ones that end in 9 keep their list private. Those that end in 4 or 5 have a library, with
// nothing played, and a 5 wishes for Hades, for Celeste since later, and for something that isn't a
// game. Everyone else's games are private. Every game came out an hour ago and costs 20 of
// whatever they pay with there, but Hades and Celeste are on sale for ten days more. Its sign-in page
// is played by steamSays() (helpers.ts), and vouches here for what's signed "by-steam".
const realFetch = globalThis.fetch;

const WISHLIST = [
  { appid: 1145360, priority: 1, date_added: 1_600_000_000 },
  { appid: 504230, priority: 2, date_added: 1_700_000_000 },
  { appid: 999_999_999, priority: 0, date_added: 1_650_000_000 },
];

const DISCOUNTS = { 1145360: 75, 504230: 80 };

function priceOf(appid, country) {
  const written = (amount) =>
    country === "ES"
      ? `${amount.toFixed(2).replace(".", ",")}€`
      : `${country === "JP" ? "¥ " : "$"}${amount.toFixed(2)}`;
  const off = DISCOUNTS[appid];
  if (!off) return { formatted_final_price: written(20), active_discounts: [] };
  return {
    formatted_final_price: written(20 - off / 5),
    formatted_original_price: written(20),
    discount_pct: off,
    active_discounts: [{ discount_end_date: Math.floor(Date.now() / 1000) + 10 * 86_400 }],
  };
}

globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (url.hostname === "store.steampowered.com") return Response.json([]);
  if (url.hostname === "steamcommunity.com" && url.pathname === "/openid/login") {
    const vouched = new URLSearchParams(init.body).get("openid.sig") === "by-steam";
    return new Response(`ns:http://specs.openid.net/auth/2.0\nis_valid:${vouched}\n`);
  }
  if (url.hostname !== "api.steampowered.com") return realFetch(input, init);
  if (url.pathname.startsWith("/IStoreBrowseService/GetItems/")) {
    const { ids, context } = JSON.parse(url.searchParams.get("input_json"));
    const release = { steam_release_date: Math.floor(Date.now() / 1000) - 3600 };
    const items = ids.map(({ appid }) => ({
      appid,
      success: 1,
      release,
      best_purchase_option: priceOf(appid, context.country_code),
    }));
    return Response.json({ response: { store_items: items } });
  }
  const steamId = url.searchParams.get("steamid") ?? "";
  if (url.pathname.startsWith("/IWishlistService/GetWishlist/"))
    return Response.json({ response: steamId.endsWith("5") ? { items: WISHLIST } : {} });
  if (url.pathname.startsWith("/IPlayerService/GetOwnedGames/") && /[45]$/.test(steamId))
    return Response.json({ response: { game_count: 0, games: [] } });
  if (!url.pathname.startsWith("/ISteamUser/GetFriendList/"))
    return Response.json({ response: {} });
  if (steamId.endsWith("9")) return new Response("Unauthorized", { status: 401 });
  const friends = Array.from({ length: 10 }, (_, i) => `${steamId.slice(0, -1)}${i}`)
    .filter((id) => id !== steamId)
    .map((id) => ({ steamid: id, relationship: "friend", friend_since: 0 }));
  return Response.json({ friendslist: { friends } });
};
