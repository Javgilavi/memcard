"use server";

import { checkNewSteamPlayer, findSteamPlayer } from "@memcard/core";
import { getDb } from "@memcard/db";
import { syncSteamAccount } from "@memcard/integrations";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { type FormState, formString, toFormState } from "@/lib/actions";
import { tellEarned } from "@/lib/badges";
import { emailAvailable } from "@/lib/email";
import { forgetFromSteam, getFromSteam } from "@/lib/from-steam";
import { t } from "@/lib/i18n";
import { syncConfig } from "@/lib/integrations";
import { safeNext } from "@/lib/safe-next";
import { loadAuth } from "@/lib/session";

/** Makes the account of someone who came from Steam, signs them in, and starts reading their games. */
export async function createSteamPlayerAction(
  _state: FormState,
  data: FormData,
): Promise<FormState> {
  const who = await getFromSteam();
  if (!who) return { ok: false, message: t("steamSignIn.expired") };
  const db = getDb();
  // They finished in another tab.
  if (await findSteamPlayer(db, who.id)) return { ok: false, message: t("steamSignIn.already") };

  let chosen: Awaited<ReturnType<typeof checkNewSteamPlayer>> | undefined;
  const problem = await toFormState(async () => {
    chosen = await checkNewSteamPlayer(db, who.id, {
      name: formString(data, "name") ?? "",
      handle: formString(data, "handle") ?? "",
      email: formString(data, "email") ?? "",
    });
  });
  if (!chosen) return problem;

  const { api } = await loadAuth();
  const made: { userId?: string; url?: string } = await api.signUpWithSteam({
    body: {
      ...chosen,
      steam: {
        id: who.id,
        name: who.name,
        picture: who.picture,
        timeZone: formString(data, "timeZone") ?? null,
      },
      ...(who.assistant && { oauth_query: who.assistant }),
    },
    headers: await headers(),
  });
  await forgetFromSteam();
  const player = await findSteamPlayer(db, who.id);
  if (emailAvailable())
    await api
      .sendVerificationEmail({ body: { email: chosen.email } })
      .catch((error) => console.error("Verification email failed:", error));
  if (player)
    after(async () => {
      await syncSteamAccount(getDb(), player.userId, syncConfig());
      await tellEarned(player.userId);
    });
  // An assistant that was waiting comes first, then wherever they were going.
  redirect(made.url ?? (who.next ? safeNext(who.next) : "/start"));
}
