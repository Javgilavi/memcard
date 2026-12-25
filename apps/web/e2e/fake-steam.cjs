// Loaded into the e2e server (playwright.config.ts) to answer for Steam's API, which tests never
// call. The friends of a made-up account are those whose SteamID differs only in its last digit,
// and the ones that end in 9 keep their list private. Nobody has any games.
const realFetch = globalThis.fetch;

globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (url.hostname !== "api.steampowered.com") return realFetch(input, init);
  const steamId = url.searchParams.get("steamid") ?? "";
  if (!url.pathname.startsWith("/ISteamUser/GetFriendList/"))
    return Response.json({ response: {} });
  if (steamId.endsWith("9")) return new Response("Unauthorized", { status: 401 });
  const friends = Array.from({ length: 10 }, (_, i) => `${steamId.slice(0, -1)}${i}`)
    .filter((id) => id !== steamId)
    .map((id) => ({ steamid: id, relationship: "friend", friend_since: 0 }));
  return Response.json({ friendslist: { friends } });
};
