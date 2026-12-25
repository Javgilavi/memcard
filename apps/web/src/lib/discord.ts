import "server-only";
import {
  connectDiscord,
  type DiaryNews,
  getDiscordAddress,
  getSave,
  markDiscordGone,
  type SaveDetail,
} from "@memcard/core";
import { genreStyle } from "@memcard/core/genres";
import { formatBlocks } from "@memcard/core/ratings";
import { getDb } from "@memcard/db";
import { decryptSecret, encryptSecret, serverSecrets } from "@memcard/integrations/crypto";
import {
  type DiscordPost,
  type DiscordWebhook,
  discordAddress,
  getDiscordWebhookName,
  parseDiscordWebhook,
  postToDiscord,
} from "@memcard/integrations/discord";
import { after } from "next/server";
import { t } from "./i18n";
import { absoluteUrl } from "./site";
import { socialAvailable } from "./social-availability";
import { truncate } from "./text";

/**
 * What a player finishes and reviews, posted in a channel of their Discord server. core/saves.ts
 * says what's news, integrations/discord.ts how to post it; this puts it into words. Whatever
 * writes in the diary for a player calls `tellDiscordAfter()`.
 */
export const discordAvailable = () => socialAvailable() && serverSecrets().length > 0;

const post = (webhook: DiscordWebhook, what: DiscordPost) =>
  postToDiscord(
    webhook,
    { name: t("brand.name"), picture: absoluteUrl("/icons/icon-512.png") },
    what,
  );

/**
 * Says hello in the channel, which shows the player where it is, and posts there from now on.
 * False if Discord knows no such webhook. Throws when it doesn't take the message.
 */
export async function connectChannel(
  player: { id: string; handle: string; name: string },
  webhook: DiscordWebhook,
) {
  const name = await getDiscordWebhookName(webhook);
  if (name === null) return false;
  const hello = {
    title: t("discord.helloTitle", { name: player.name }),
    text: t("discord.helloText", { name: player.name }),
    url: absoluteUrl(`/u/${player.handle}`),
  };
  if ((await post(webhook, hello)) === "gone") return false;
  const sealedAddress = encryptSecret(discordAddress(webhook), serverSecrets()[0] ?? "");
  await connectDiscord(getDb(), player.id, { sealedAddress, name });
  return true;
}

/** Enough to want to read the rest. */
const REVIEW_LENGTH = 300;

function describe(save: SaveDetail, { finished }: DiaryNews): DiscordPost {
  const { author, game, rating, review } = save;
  const what = finished
    ? save.isReplay
      ? "discord.finishedAgain"
      : "discord.finished"
    : "discord.reviewed";
  return {
    title: t(what, { name: author.name, title: game.title }),
    url: absoluteUrl(`/saves/${save.id}`),
    text: [
      rating ? `${formatBlocks(rating)}/5` : "",
      review?.hasSpoilers ? t("share.spoilers") : "",
      review && !review.hasSpoilers ? `“${truncate(review.body, REVIEW_LENGTH)}”` : "",
    ]
      .filter(Boolean)
      .join("\n"),
    picture: game.coverUrl ? absoluteUrl(game.coverUrl) : undefined,
    color: genreStyle(game.primaryGenre).frame,
  };
}

async function tellDiscord(userId: string, news: DiaryNews) {
  const db = getDb();
  const sealed = await getDiscordAddress(db, userId);
  if (!sealed) return;
  const save = await getSave(db, news.saveId);
  const webhook = parseDiscordWebhook(decryptSecret(sealed, serverSecrets()));
  if (!save || !webhook) return;
  if ((await post(webhook, describe(save, news))) === "gone")
    await markDiscordGone(db, userId, sealed);
}

/** Once the answer is sent, so that nobody waits for Discord. */
export function tellDiscordAfter(userId: string, news: DiaryNews) {
  if (!discordAvailable() || !(news.finished || news.reviewed)) return;
  after(async () => {
    try {
      await tellDiscord(userId, news);
    } catch (error) {
      console.error("[discord]", error);
    }
  });
}
