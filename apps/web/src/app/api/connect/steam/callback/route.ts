import { connectAccount, findSteamPlayer, isCoreError } from "@memcard/core";
import { getDb } from "@memcard/db";
import { SteamWebApi, syncSteamAccount, verifySteamLogin } from "@memcard/integrations";
import { headers } from "next/headers";
import { after, NextResponse } from "next/server";
import { tellEarned } from "@/lib/badges";
import { rememberFromSteam } from "@/lib/from-steam";
import { syncConfig } from "@/lib/integrations";
import { safeNext } from "@/lib/safe-next";
import { getViewer, loadAuth } from "@/lib/session";
import { siteUrl } from "@/lib/site";
import { endTrip } from "@/lib/steam-trip";

/** Room for the first library import, which runs after the redirect (below). */
export const maxDuration = 60;

/** What they're called there and their picture. Steam says neither without the site's key. */
async function steamProfile(steamId: string) {
  const { steamApiKey } = syncConfig();
  const profile = steamApiKey
    ? await new SteamWebApi(steamApiKey).playerSummary(steamId).catch(() => null)
    : null;
  return {
    name: profile?.personaname ?? `Steam ${steamId.slice(-4)}`,
    picture: profile?.avatarfull ?? null,
  };
}

/**
 * Steam sends them back here (`../start` says why they went). Verify with Steam, then sign them in,
 * have them finish a new account on /sign-up/steam, or connect Steam to the account they're in.
 */
export async function GET(request: Request) {
  const base = siteUrl(request);
  const goTo = (path: string) => NextResponse.redirect(new URL(path, base));
  const url = new URL(request.url);
  const trip = await endTrip(url.searchParams.get("state"));
  const viewer = await getViewer();
  // A reply that isn't to anything we asked in this browser.
  if (!trip) return goTo(`${viewer ? "/settings/connections" : "/sign-in"}?steam=expired`);

  const steamId = await verifySteamLogin(
    url.searchParams,
    `${base}/api/connect/steam/callback?state=${trip.state}`,
  );
  if (trip.signingIn) return goTo(await signIn(steamId, trip, base));

  if (!viewer) return goTo("/sign-in?next=/settings/connections");
  // Whoever is taking the first steps goes on with them; everyone else comes from Settings.
  const from = trip.next === "/start" ? "/start" : "/settings/connections";
  if (!steamId) return goTo("/settings/connections?steam=failed");
  const { name, picture } = await steamProfile(steamId);
  try {
    await connectAccount(getDb(), viewer.id, {
      provider: "steam",
      externalId: steamId,
      displayName: name,
      avatarUrl: picture,
    });
  } catch (error) {
    if (!isCoreError(error)) throw error;
    return goTo(
      `/settings/connections?steam=${error.code === "conflict" ? "taken" : "anotherSignsIn"}`,
    );
  }
  // After the response: a big library means many new games to look up in Steam's store, which can
  // take a minute, and the page used to sit blank for all of it. Whatever this run doesn't reach,
  // the next sync (hourly, or "Sync now") picks up.
  after(async () => {
    await syncSteamAccount(getDb(), viewer.id, syncConfig());
    await tellEarned(viewer.id);
  });
  return goTo(from === "/start" ? from : `${from}?steam=connected`);
}

/** Where to, once Steam has said who they are. */
async function signIn(
  steamId: string | null,
  { next, assistant }: { next: string | null; assistant: string | null },
  base: string,
) {
  // Whatever goes wrong, they're back where they were, with a word about it.
  const back = (steam: string) =>
    `/sign-in?${new URLSearchParams({ ...(next && { next }), steam })}`;
  if (!steamId) return back("failed");
  const player = await findSteamPlayer(getDb(), steamId);
  if (!player) {
    await rememberFromSteam(
      { id: steamId, ...(await steamProfile(steamId)), next, assistant },
      base,
    );
    return "/sign-up/steam";
  }
  if (!player.signsIn) return back("off");
  const answer: { ok?: boolean; url?: string } = await (await loadAuth()).api.signInWithSteam({
    body: { userId: player.userId, ...(assistant && { oauth_query: assistant }) },
    headers: await headers(),
  });
  // An assistant was waiting: on to approving it, or back to it if they already had.
  return answer.url ?? safeNext(next ?? undefined);
}
