import "server-only";
import { join } from "node:path";
import {
  type DailyNudge,
  dailyAsks,
  type InboxItem,
  listPushDevices,
  type PushDevice,
  type PushNews,
  pushNews,
  remindDaily,
  removePushDevice,
} from "@memcard/core";
import { getDb } from "@memcard/db";
import { serverSecrets } from "@memcard/integrations/crypto";
import { outboxDir } from "@memcard/integrations/email";
import { pushKeys } from "@memcard/integrations/push-keys";
import { type PushConfig, type PushKeys, sendPush } from "@memcard/integrations/web-push";
import { cookies } from "next/headers";
import { after } from "next/server";
import { z } from "zod";
import { communityAvailable } from "./community-availability";
import { dailyAvailable } from "./daily-availability";
import { type MessageKey, t, tn } from "./i18n";
import { describeNews } from "./inbox";
import { siteOrigin } from "./site";
import { socialAvailable } from "./social-availability";

/**
 * Notifications on players' phones and computers with memcard closed. core/push.ts knows whom to
 * tell and what's new, integrations/web-push.ts how to reach a browser; this puts it into words.
 * Anything that notifies a player calls `pushNewsAfter()`.
 */
export const pushAvailable = () => socialAvailable() && serverSecrets().length > 0;

/** The device this browser is (core's `push_devices`), once its player turned notifications on in it. */
export const PUSH_COOKIE = "memcard-push";

let keys: Promise<PushKeys> | undefined;
/** The site's own keys, read once per server. */
function siteKeys() {
  keys ??= pushKeys(getDb(), serverSecrets()).catch((error) => {
    keys = undefined;
    throw error;
  });
  return keys;
}

async function pushConfig(): Promise<PushConfig> {
  const outbox = outboxDir();
  return outbox
    ? { outbox: join(outbox, "push") }
    : { keys: await siteKeys(), contact: siteOrigin() };
}

/** What public/sw.js shows. */
interface Message {
  title: string;
  body: string;
  /** Where touching it leads. */
  url: string;
  /** One replaces the other, without a sound, if it has the same. */
  tag: string;
  /** For the number on the app's icon. */
  unread: number;
}

const TITLES: Record<InboxItem["kind"], MessageKey> = {
  review_like: "push.like",
  shelf_like: "push.like",
  review_comment: "push.comment",
  shelf_comment: "push.comment",
  comment_reply: "push.reply",
  shelf_comment_reply: "push.reply",
  community_reply: "push.reply",
  community_accepted: "push.accepted",
  follow: "push.follow",
  steam_friend: "push.steamFriend",
  recommendation: "push.recommendation",
  recommendation_played: "push.recommendationPlayed",
  played_with: "push.playedWith",
  release: "push.release",
  sale: "push.sale",
  year: "push.year",
  month: "push.month",
  badge: "push.badge",
  moderation: "inbox.moderationFrom",
  report: "inbox.moderationFrom",
};

/**
 * Likes on one thing, new followers, and the games someone says they played with the player take a
 * single place on the screen however many come.
 */
function tagOf(item: InboxItem) {
  if (item.kind === "review_like") return `like-${item.saveId}`;
  if (item.kind === "played_with") return `played-with-${item.actor.handle}`;
  if (item.kind === "shelf_like") return `like-${item.shelf.id}`;
  return item.kind === "follow" ? "follow" : item.id;
}

/** More than these at once go as a single one that says how many. */
const MOST_AT_ONCE = 3;

function messagesFor({ items, unread }: PushNews): Message[] {
  if (items.length > MOST_AT_ONCE)
    return [
      {
        title: t("brand.name"),
        body: tn("push.many", unread),
        url: "/notifications",
        tag: "many",
        unread,
      },
    ];
  return items
    .map((item) => {
      const { href, text, about } = describeNews(item);
      return {
        title: t(TITLES[item.kind]),
        body: about ? `${text} ${about}` : text,
        url: `/notifications/open?${new URLSearchParams({ id: item.id, to: href })}`,
        tag: tagOf(item),
        unread,
      };
    })
    .reverse(); // The last one sent is on top.
}

async function send(device: PushDevice, messages: Message[]) {
  try {
    const config = await pushConfig();
    for (const message of messages)
      if ((await sendPush(config, device, JSON.stringify(message))) === "gone") return "gone";
    return "sent";
  } catch (error) {
    console.error("[push]", error);
    return "failed";
  }
}

/** The first one, at once: it shows the player what to expect, and that they arrive. */
export const sendWelcome = (device: PushDevice) =>
  send(device, [
    {
      title: t("push.welcomeTitle"),
      body: t("push.welcomeBody"),
      url: "/settings/notifications",
      tag: "welcome",
      unread: 0,
    },
  ]);

/** Tells every device what's new for its player. */
export const tellDevices = () =>
  pushNews(getDb(), {
    community: communityAvailable(),
    send: (device, news) => send(device, messagesFor(news)),
  });

/** The same once the answer is sent, for whatever may have notified someone. */
export function pushNewsAfter() {
  if (!pushAvailable()) return;
  after(async () => {
    try {
      await tellDevices();
    } catch (error) {
      console.error("[push]", error);
    }
  });
}

/** Whether players can be reminded of the daily puzzle. */
export const dailyReminderAvailable = () => dailyAvailable() && pushAvailable();

function dailyMessage({ day, streak, unread }: DailyNudge): Message {
  const asks = t(`home.dailyAsks.${dailyAsks(day)}`);
  return {
    ...(streak > 1
      ? {
          title: t("daily.streak", { count: streak }),
          body: t("daily.reminder.keepGoing", { asks }),
        }
      : { title: t("daily.reminder.waiting"), body: `${asks}.` }),
    url: "/daily",
    tag: "daily",
    unread,
  };
}

/** Reminds those who asked for it, and haven't played yet, if it's their evening. Every hour. */
export async function remindOfDaily() {
  if (!dailyReminderAvailable()) return;
  const { sent, gone, failed } = await remindDaily(getDb(), {
    community: communityAvailable(),
    send: (device, nudge) => send(device, [dailyMessage(nudge)]),
  });
  if (sent + gone + failed > 0)
    console.log(`[daily] ${sent} reminded, ${gone} gone, ${failed} failed`);
}

/** This browser's device, as its cookie says (it may be gone by now, or another player's). */
export async function deviceHere() {
  const id = z.uuid().safeParse((await cookies()).get(PUSH_COOKIE)?.value);
  return id.success ? id.data : undefined;
}

/** Whether this browser gets them already, for the pages that offer it. Null where it can't be. */
export const pushOnHere = async () => (pushAvailable() ? (await deviceHere()) !== undefined : null);

/** Signing out: this browser stops getting the player's notifications. */
export async function stopPushHere(userId: string) {
  const id = await deviceHere();
  if (!id || !pushAvailable()) return;
  (await cookies()).delete(PUSH_COOKIE);
  await removePushDevice(getDb(), userId, id);
}

/** What Settings needs: the key browsers ask for, and where the player has them on. Null where they can't be. */
export async function pushSettings(userId: string) {
  if (!pushAvailable()) return null;
  try {
    const [{ publicKey }, devices, id] = await Promise.all([
      siteKeys(),
      listPushDevices(getDb(), userId),
      deviceHere(),
    ]);
    return {
      publicKey,
      here: devices.some((device) => device.id === id) ? id : undefined,
      others: devices.filter((device) => device.id !== id),
    };
  } catch (error) {
    // Settings has much more to offer.
    console.error("[push]", error);
    return null;
  }
}

const BROWSERS: [RegExp, string][] = [
  [/Edg/, "Edge"],
  [/OPR/, "Opera"],
  [/SamsungBrowser/, "Samsung Internet"],
  [/Firefox|FxiOS/, "Firefox"],
  [/Chrome|CriOS/, "Chrome"],
  [/Safari/, "Safari"],
];
const SYSTEMS: [RegExp, string][] = [
  [/iPhone/, "iPhone"],
  [/iPad/, "iPad"],
  [/Android/, "Android"],
  [/Windows/, "Windows"],
  [/CrOS/, "ChromeOS"],
  [/Mac OS/, "Mac"],
  [/Linux/, "Linux"],
];

/** "Chrome on Android", by what the browser says it is, for the player to know which is which. */
export function deviceName(userAgent: string) {
  const find = (names: [RegExp, string][]) => names.find(([sign]) => sign.test(userAgent))?.[1];
  const [browser, system] = [find(BROWSERS), find(SYSTEMS)];
  if (browser && system) return t("push.deviceName", { browser, system });
  // Apps on an iPhone's Home Screen don't name the browser.
  return browser ?? system ?? t("push.unknownDevice");
}
