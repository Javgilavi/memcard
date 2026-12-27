import { randomBytes } from "node:crypto";
import { steamLoginUrl } from "@memcard/integrations";
import { NextResponse } from "next/server";
import { getViewer } from "@/lib/session";
import { siteUrl } from "@/lib/site";
import { rememberTrip } from "@/lib/steam-trip";

/**
 * Off to Steam's own sign-in page: to connect the account of whoever is signed in, or, with
 * `?for=sign-in`, to sign in or sign up with it. `next` is where they go afterwards.
 */
export async function GET(request: Request) {
  const base = siteUrl(request);
  const asked = new URL(request.url).searchParams;
  const signingIn = asked.get("for") === "sign-in";
  if (!signingIn && !(await getViewer()))
    return NextResponse.redirect(`${base}/sign-in?next=/settings/connections`);
  const state = randomBytes(16).toString("hex");
  await rememberTrip(
    { state, signingIn, next: asked.get("next"), assistant: asked.get("assistant") },
    base,
  );
  return NextResponse.redirect(
    steamLoginUrl(`${base}/api/connect/steam/callback?state=${state}`, base),
  );
}
