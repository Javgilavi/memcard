import { resolveNewHandle } from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SteamSignUpForm } from "@/components/auth/steam-sign-up-form";
import { getFromSteam } from "@/lib/from-steam";
import { t } from "@/lib/i18n";
import { getViewer } from "@/lib/session";
import { createSteamPlayerAction } from "./actions";

export const metadata: Metadata = { title: t("steamSignIn.title"), robots: { index: false } };

/** Room for reading their games, which starts once the account is there. */
export const maxDuration = 60;

/** Someone signed in to Steam and has no account here: a handle, an address, and it's made. */
export default async function SteamSignUpPage() {
  if (await getViewer()) redirect("/");
  const who = await getFromSteam();
  if (!who) redirect("/sign-up?steam=expired");
  return (
    <SteamSignUpForm
      name={who.name}
      picture={who.picture}
      handle={await resolveNewHandle(getDb(), undefined, who.name)}
      action={createSteamPlayerAction}
    />
  );
}
