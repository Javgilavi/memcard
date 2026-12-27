"use server";

import {
  type AccountProvider,
  assertWithinLimit,
  connectAccount,
  disconnectAccount,
  disconnectDiscord,
  isCoreError,
  isRateLimited,
  setAccountApiKey,
  setAccountTimeZone,
  stopSteamWishlist,
} from "@memcard/core";
import { getDb } from "@memcard/db";
import {
  bringSteamWishlist,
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
import { parseDiscordWebhook } from "@memcard/integrations/discord";
import { refresh, revalidatePath } from "next/cache";
import { type FormState, formString, toFormState } from "@/lib/actions";
import { earnBadges } from "@/lib/badges";
import { connectChannel, discordAvailable } from "@/lib/discord";
import { t, tn } from "@/lib/i18n";
import { syncConfig } from "@/lib/integrations";
import { requireViewer } from "@/lib/session";

function describe(outcome: SyncOutcome): FormState {
  if (outcome.status === "ok") {
    const { games, minutes, wished } = outcome;
    const synced = t("connections.synced", { games, minutes });
    return {
      ok: true,
      message: wished ? `${synced} ${tn("connections.wishlistAdded", wished)}` : synced,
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
      ? await syncSteamAccount(getDb(), userId, config, { wishlist: true })
      : await syncRiotAccount(getDb(), userId, config);
  if (outcome.status === "ok") await earnBadges(userId);
  revalidatePath("/", "layout");
  return describe(outcome);
}

export async function syncAccountAction(provider: AccountProvider): Promise<FormState> {
  const viewer = await requireViewer("/settings/connections");
  return (await syncLimitReached(viewer.id)) ?? sync(viewer.id, provider);
}

export async function disconnectAccountAction(
  provider: AccountProvider,
  removeImported: boolean,
): Promise<FormState> {
  const viewer = await requireViewer("/settings/connections");
  const refused = await toFormState(() =>
    disconnectAccount(getDb(), viewer.id, provider, { removeImported: removeImported === true }),
  );
  if (!refused?.ok) return refused;
  revalidatePath("/", "layout");
  return {
    ok: true,
    message: t(removeImported ? "connections.disconnectedRemoved" : "connections.disconnected"),
  };
}

/** Their Steam wishlist, now and from now on (core/steam-wishlist.ts). */
export async function bringWishlistAction(): Promise<FormState> {
  const viewer = await requireViewer("/settings/connections");
  const limited = await syncLimitReached(viewer.id);
  if (limited) return limited;
  const outcome = await bringSteamWishlist(getDb(), viewer.id, syncConfig());
  if (outcome.status === "error") return { ok: false, message: outcome.error };
  if (outcome.status === "hidden") return { ok: false, message: t("connections.wishlistHidden") };
  revalidatePath("/", "layout");
  const { added, missing } = outcome;
  return {
    ok: true,
    message: [
      added > 0 || missing > 0
        ? tn("connections.wishlistAdded", added)
        : t("connections.wishlistNone"),
      missing > 0 ? tn("connections.wishlistMissing", missing) : "",
    ]
      .filter(Boolean)
      .join(" "),
  };
}

export async function stopWishlistAction(): Promise<FormState> {
  const viewer = await requireViewer("/settings/connections");
  await stopSteamWishlist(getDb(), viewer.id);
  revalidatePath("/settings/connections");
  return { ok: true, message: t("connections.wishlistStopped") };
}

/** The browser's time zone, so a late night's play lands on the right day. */
export async function rememberTimeZoneAction(timeZone: string) {
  const viewer = await requireViewer("/settings/connections");
  if (typeof timeZone === "string") await setAccountTimeZone(getDb(), viewer.id, timeZone);
}

/** A personal Steam Web API key: 32 hexadecimal characters. Lets us read a private library. */
export async function saveSteamKeyAction(_state: FormState, data: FormData): Promise<FormState> {
  const viewer = await requireViewer("/settings/connections");
  const key = formString(data, "apiKey")?.toUpperCase() ?? "";
  if (!/^[0-9A-F]{32}$/.test(key)) return { ok: false, message: t("connections.badKey") };
  const limited = await syncLimitReached(viewer.id);
  if (limited) return limited;
  await setAccountApiKey(getDb(), viewer.id, "steam", encryptSecret(key, serverSecrets()[0] ?? ""));
  return sync(viewer.id, "steam");
}

export async function removeSteamKeyAction(): Promise<FormState> {
  const viewer = await requireViewer("/settings/connections");
  await setAccountApiKey(getDb(), viewer.id, "steam", null);
  revalidatePath("/settings/connections");
  return { ok: true, message: t("connections.keyRemoved") };
}

/** A channel of their Discord server, for what they finish and review. */
export async function connectDiscordAction(_state: FormState, data: FormData): Promise<FormState> {
  const viewer = await requireViewer("/settings/connections");
  if (!discordAvailable()) return { ok: false, message: t("errors.generic") };
  const webhook = parseDiscordWebhook(formString(data, "address") ?? "");
  if (!webhook) return { ok: false, message: t("discord.badAddress") };
  const limited = await syncLimitReached(viewer.id);
  if (limited) return limited;
  try {
    if (!(await connectChannel(viewer, webhook)))
      return { ok: false, message: t("discord.unknown") };
  } catch (error) {
    console.error("[discord]", error);
    return { ok: false, message: t("discord.refused") };
  }
  refresh();
  return { ok: true, message: t("discord.connected") };
}

export async function disconnectDiscordAction(): Promise<FormState> {
  const viewer = await requireViewer("/settings/connections");
  if (discordAvailable()) await disconnectDiscord(getDb(), viewer.id);
  refresh();
  return { ok: true, message: t("discord.stopped") };
}

export async function connectRiotAction(_state: FormState, data: FormData): Promise<FormState> {
  const viewer = await requireViewer("/settings/connections");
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
