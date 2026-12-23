"use server";

import {
  type AccountProvider,
  assertWithinLimit,
  connectAccount,
  disconnectAccount,
  isCoreError,
  isRateLimited,
  setAccountApiKey,
  setAccountTimeZone,
} from "@memcard/core";
import { getDb } from "@memcard/db";
import {
  encryptSecret,
  parseRiotId,
  playerMessage,
  RIOT_REGIONS,
  RiotApi,
  type RiotRegion,
  type SyncOutcome,
  serverSecrets,
  syncRiotAccount,
  syncSteamAccount,
} from "@memcard/integrations";
import { revalidatePath } from "next/cache";
import { type FormState, formString } from "@/lib/actions";
import { t } from "@/lib/i18n";
import { syncConfig } from "@/lib/integrations";
import { requireViewer } from "@/lib/session";

function describe(outcome: SyncOutcome): FormState {
  if (outcome.status === "ok") {
    return {
      ok: true,
      message: t("connections.synced", { games: outcome.games, minutes: outcome.minutes }),
    };
  }
  if (outcome.status === "private") return { ok: false, message: t("connections.private") };
  return { ok: false, message: outcome.error };
}

/** Syncs share the site's Steam and Riot quotas, so each account gets a number of them an hour. */
async function syncLimitReached(userId: string): Promise<FormState> {
  try {
    await assertWithinLimit(getDb(), userId, "sync");
    return null;
  } catch (error) {
    if (isRateLimited(error)) return { ok: false, message: t("errors.rateLimited") };
    throw error;
  }
}

async function sync(userId: string, provider: AccountProvider) {
  const config = syncConfig();
  const outcome =
    provider === "steam"
      ? await syncSteamAccount(getDb(), userId, config)
      : await syncRiotAccount(getDb(), userId, config);
  revalidatePath("/", "layout");
  return describe(outcome);
}

export async function syncAccountAction(provider: AccountProvider): Promise<FormState> {
  const viewer = await requireViewer("/settings");
  return (await syncLimitReached(viewer.id)) ?? sync(viewer.id, provider);
}

export async function disconnectAccountAction(
  provider: AccountProvider,
  removeImported: boolean,
): Promise<FormState> {
  const viewer = await requireViewer("/settings");
  await disconnectAccount(getDb(), viewer.id, provider, {
    removeImported: removeImported === true,
  });
  revalidatePath("/", "layout");
  return {
    ok: true,
    message: t(removeImported ? "connections.disconnectedRemoved" : "connections.disconnected"),
  };
}

/** The browser's time zone, so a late night's play lands on the right day. */
export async function rememberTimeZoneAction(timeZone: string) {
  const viewer = await requireViewer("/settings");
  if (typeof timeZone === "string") await setAccountTimeZone(getDb(), viewer.id, timeZone);
}

/** A personal Steam Web API key: 32 hexadecimal characters. Lets us read a private library. */
export async function saveSteamKeyAction(_state: FormState, data: FormData): Promise<FormState> {
  const viewer = await requireViewer("/settings");
  const key = formString(data, "apiKey")?.toUpperCase() ?? "";
  if (!/^[0-9A-F]{32}$/.test(key)) return { ok: false, message: t("connections.badKey") };
  const limited = await syncLimitReached(viewer.id);
  if (limited) return limited;
  await setAccountApiKey(getDb(), viewer.id, "steam", encryptSecret(key, serverSecrets()[0] ?? ""));
  return sync(viewer.id, "steam");
}

export async function removeSteamKeyAction(): Promise<FormState> {
  const viewer = await requireViewer("/settings");
  await setAccountApiKey(getDb(), viewer.id, "steam", null);
  revalidatePath("/settings");
  return { ok: true, message: t("connections.keyRemoved") };
}

export async function connectRiotAction(_state: FormState, data: FormData): Promise<FormState> {
  const viewer = await requireViewer("/settings");
  const config = syncConfig();
  if (!config.riotApiKey) return { ok: false, message: t("connections.riotUnavailable") };
  const riotId = parseRiotId(formString(data, "riotId") ?? "");
  const region = formString(data, "region") as RiotRegion | undefined;
  if (!riotId) return { ok: false, message: t("connections.badRiotId") };
  if (!region || !RIOT_REGIONS.includes(region))
    return { ok: false, message: t("connections.badRegion") };
  const limited = await syncLimitReached(viewer.id);
  if (limited) return limited;
  try {
    const account = await new RiotApi(config.riotApiKey).accountByRiotId(
      region,
      riotId.gameName,
      riotId.tagLine,
    );
    await connectAccount(getDb(), viewer.id, {
      provider: "riot",
      externalId: account.puuid,
      displayName: `${account.gameName}#${account.tagLine}`,
      region,
      timeZone: formString(data, "timeZone"),
    });
  } catch (error) {
    if (isCoreError(error)) return { ok: false, message: error.message };
    return { ok: false, message: playerMessage(error) };
  }
  return sync(viewer.id, "riot");
}
