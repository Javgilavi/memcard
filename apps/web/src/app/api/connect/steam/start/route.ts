import { randomBytes } from "node:crypto";
import { steamLoginUrl } from "@memcard/integrations";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getViewer } from "@/lib/session";
import { siteUrl } from "@/lib/site";

/** Starts "Link account" (Steam OpenID sign-in). A one-time state ties Steam's reply to this browser. */
export async function GET(request: Request) {
  const base = siteUrl(request);
  if (!(await getViewer()))
    return NextResponse.redirect(`${base}/sign-in?next=/settings/connections`);
  const state = randomBytes(16).toString("hex");
  (await cookies()).set("steam_connect_state", state, {
    httpOnly: true,
    sameSite: "lax",
    secure: base.startsWith("https"),
    maxAge: 600,
    path: "/api/connect/steam",
  });
  return NextResponse.redirect(
    steamLoginUrl(`${base}/api/connect/steam/callback?state=${state}`, base),
  );
}
