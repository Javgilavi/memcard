import { connectAccount, isCoreError } from "@memcard/core";
import { getDb } from "@memcard/db";
import { SteamWebApi, syncSteamAccount, verifySteamLogin } from "@memcard/integrations";
import { cookies } from "next/headers";
import { after, NextResponse } from "next/server";
import { syncConfig } from "@/lib/integrations";
import { getViewer } from "@/lib/session";
import { siteUrl } from "@/lib/site";

/** Room for the first library import, which runs after the redirect (below). */
export const maxDuration = 60;

/**
 * Steam sends the user back here. Verify with Steam, link the account, and
 * send them straight back to Settings; the first sync runs after the response.
 * A big library means many new games to look up in Steam's store, which can
 * take a minute, and the page used to sit blank for all of it. Whatever this
 * run doesn't reach, the next sync (daily, or "Sync now") picks up.
 */
export async function GET(request: Request) {
  const base = siteUrl(request);
  const back = (result: string) =>
    NextResponse.redirect(`${base}/settings/connections?steam=${result}`);
  const viewer = await getViewer();
  if (!viewer) return NextResponse.redirect(`${base}/sign-in?next=/settings/connections`);

  const url = new URL(request.url);
  const jar = await cookies();
  const expected = jar.get("steam_connect_state")?.value;
  jar.delete({ name: "steam_connect_state", path: "/api/connect/steam" });
  if (!expected || url.searchParams.get("state") !== expected) return back("expired");

  const steamId = await verifySteamLogin(
    url.searchParams,
    `${base}/api/connect/steam/callback?state=${expected}`,
  );
  if (!steamId) return back("failed");

  const config = syncConfig();
  let displayName = `Steam ${steamId.slice(-4)}`;
  let avatarUrl: string | null = null;
  if (config.steamApiKey) {
    const profile = await new SteamWebApi(config.steamApiKey)
      .playerSummary(steamId)
      .catch(() => null);
    if (profile) {
      displayName = profile.personaname;
      avatarUrl = profile.avatarfull ?? null;
    }
  }
  try {
    await connectAccount(getDb(), viewer.id, {
      provider: "steam",
      externalId: steamId,
      displayName,
      avatarUrl,
    });
  } catch (error) {
    if (isCoreError(error)) return back("taken");
    throw error;
  }
  after(async () => {
    await syncSteamAccount(getDb(), viewer.id, config);
  });
  return back("connected");
}
