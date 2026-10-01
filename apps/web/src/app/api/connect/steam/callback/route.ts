import { connectAccount, isCoreError } from "@memcard/core";
import { getDb } from "@memcard/db";
import { SteamWebApi, syncSteamAccount, verifySteamLogin } from "@memcard/integrations";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { siteUrl, syncConfig } from "@/lib/integrations";
import { getViewer } from "@/lib/session";

/** Steam sends the user back here. Verify with Steam, link the account, run a first sync. */
export async function GET(request: Request) {
  const base = siteUrl(request);
  const back = (result: string) =>
    NextResponse.redirect(`${base}/settings?steam=${result}#connections`);
  const viewer = await getViewer();
  if (!viewer) return NextResponse.redirect(`${base}/sign-in?next=/settings`);

  const url = new URL(request.url);
  const jar = await cookies();
  const expected = jar.get("steam_connect_state")?.value;
  jar.delete({ name: "steam_connect_state", path: "/api/connect/steam" });
  if (!expected || url.searchParams.get("state") !== expected) return back("expired");

  const steamId = await verifySteamLogin(url.searchParams, `${base}/api/connect/steam/callback`);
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
  const outcome = await syncSteamAccount(getDb(), viewer.id, config);
  return back(outcome.status === "ok" ? "connected" : outcome.status);
}
