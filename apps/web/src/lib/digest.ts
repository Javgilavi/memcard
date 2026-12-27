import "server-only";
import type { DigestRecipient, WeeklyDigest } from "@memcard/core";
import { digestUnsubscribeToken } from "@memcard/core";
import { formatBlocks } from "@memcard/core/ratings";
import { serverSecrets } from "@memcard/integrations/crypto";
import type { EmailMessage } from "@memcard/integrations/email";
import type { MessageKey } from "./i18n";
import { t } from "./i18n";
import { absoluteUrl, emailBrandHtml } from "./site";

/**
 * The weekly email (migration 0017). Previews share the production database
 * and don't migrate it, so it's off there, like the social tables.
 */
export function digestAvailable() {
  // Unsubscribe links are signed with the auth secret: without it they could be forged.
  return process.env.VERCEL_ENV !== "preview" && serverSecrets().length > 0;
}

/** The free Brevo plan sends 300 a day; password resets may use up to 250 of them. */
export function digestDailyLimit() {
  const value = Number(process.env.DIGEST_DAILY_LIMIT);
  return Number.isInteger(value) && value >= 0 ? value : 50;
}

const secret = () => serverSecrets()[0] ?? "";

export const unsubscribePath = (token: string) => `/unsubscribe/${encodeURIComponent(token)}`;

const escapeHtml = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const counted = (n: number, one: MessageKey, other: MessageKey) =>
  n === 1 ? t(one) : t(other, { count: n });

/** Plain text and a small HTML version in the brand's colours, plus one-click unsubscribe headers. */
export function digestEmail(recipient: DigestRecipient, digest: WeeklyDigest): EmailMessage {
  const token = digestUnsubscribeToken(secret(), recipient.userId);
  const unsubscribe = absoluteUrl(unsubscribePath(token));
  const oneClick = absoluteUrl(`/api/digest/unsubscribe/${encodeURIComponent(token)}`);
  const { unread } = digest;

  const inbox = [
    unread.likes ? counted(unread.likes, "digest.likesOne", "digest.likesOther") : null,
    unread.comments ? counted(unread.comments, "digest.commentsOne", "digest.commentsOther") : null,
    unread.follows ? counted(unread.follows, "digest.followsOne", "digest.followsOther") : null,
    unread.steamFriends
      ? counted(unread.steamFriends, "digest.steamFriendsOne", "digest.steamFriendsOther")
      : null,
    unread.recommendations
      ? counted(unread.recommendations, "digest.recommendationsOne", "digest.recommendationsOther")
      : null,
    unread.recommendationsPlayed
      ? counted(
          unread.recommendationsPlayed,
          "digest.recommendationsPlayedOne",
          "digest.recommendationsPlayedOther",
        )
      : null,
    unread.playedWith
      ? counted(unread.playedWith, "digest.playedWithOne", "digest.playedWithOther")
      : null,
    unread.releases ? counted(unread.releases, "digest.releasesOne", "digest.releasesOther") : null,
    unread.sales ? counted(unread.sales, "digest.salesOne", "digest.salesOther") : null,
    unread.years ? t("digest.year") : null,
    unread.months ? t("digest.month") : null,
    unread.badges ? counted(unread.badges, "digest.badgesOne", "digest.badgesOther") : null,
    unread.community
      ? counted(unread.community, "digest.communityOne", "digest.communityOther")
      : null,
    unread.notices ? counted(unread.notices, "digest.noticesOne", "digest.noticesOther") : null,
    unread.answers ? counted(unread.answers, "digest.answersOne", "digest.answersOther") : null,
  ].filter((line) => line !== null);

  const activity = digest.activity.map((item) => ({
    text: t(`digest.${item.kind}`, { name: item.author.name, title: item.game.title }),
    rating: item.rating ? t("digest.rated", { blocks: formatBlocks(item.rating) }) : null,
    url: absoluteUrl(`/saves/${item.saveId}`),
  }));
  const more = digest.activityTotal - digest.activity.length;
  const moreLine = more > 0 ? counted(more, "digest.moreOne", "digest.moreOther") : null;

  const greeting = t("digest.greeting", { handle: recipient.handle });
  const inboxUrl = absoluteUrl("/notifications");
  const feedUrl = absoluteUrl("/");

  const text = [
    greeting,
    ...(inbox.length
      ? [
          "",
          t("digest.inboxTitle"),
          ...inbox.map((l) => `- ${l}`),
          `${t("digest.openInbox")}: ${inboxUrl}`,
        ]
      : []),
    ...(activity.length
      ? [
          "",
          t("digest.friendsTitle"),
          ...activity.map((a) => `- ${a.text}${a.rating ? ` (${a.rating})` : ""}: ${a.url}`),
          ...(moreLine ? [moreLine] : []),
          `${t("digest.openFeed")}: ${feedUrl}`,
        ]
      : []),
    "",
    "--",
    t("digest.footer"),
    `${t("digest.unsubscribe")}: ${unsubscribe}`,
  ].join("\n");

  const muted = "color:#6b665d";
  const heading = (title: string) =>
    `<h2 style="margin:28px 0 8px;font-size:17px">${escapeHtml(title)}</h2>`;
  const button = (url: string, label: string) =>
    `<p style="margin:16px 0"><a href="${escapeHtml(url)}" style="display:inline-block;background:#cf3c22;color:#fffbf4;font-weight:600;text-decoration:none;padding:10px 18px;border-radius:4px">${escapeHtml(label)}</a></p>`;
  const html = `<!doctype html><html lang="en"><body style="margin:0;padding:32px 16px;background:#f4efe6;color:#1b1a17;font:16px/1.5 system-ui,-apple-system,'Segoe UI',sans-serif">
<div style="max-width:32rem;margin:0 auto">
${emailBrandHtml()}
<p>${escapeHtml(greeting)}</p>
${
  inbox.length
    ? `${heading(t("digest.inboxTitle"))}<ul style="margin:0;padding-left:20px">${inbox.map((l) => `<li>${escapeHtml(l)}</li>`).join("")}</ul>${button(inboxUrl, t("digest.openInbox"))}`
    : ""
}${
  activity.length
    ? `${heading(t("digest.friendsTitle"))}<ul style="margin:0;padding-left:20px">${activity
        .map(
          (a) =>
            `<li style="margin:4px 0"><a href="${escapeHtml(a.url)}" style="color:#1b1a17">${escapeHtml(a.text)}</a>${a.rating ? ` <span style="${muted}">· ${escapeHtml(a.rating)}</span>` : ""}</li>`,
        )
        .join(
          "",
        )}</ul>${moreLine ? `<p style="${muted}">${escapeHtml(moreLine)}</p>` : ""}${button(feedUrl, t("digest.openFeed"))}`
    : ""
}
<p style="margin-top:32px;${muted};font-size:13px">${escapeHtml(t("digest.footer"))} <a href="${escapeHtml(unsubscribe)}" style="${muted}">${escapeHtml(t("digest.unsubscribe"))}</a></p>
</div></body></html>`;

  return {
    to: recipient.email,
    subject: t("digest.subject"),
    text,
    html,
    headers: {
      // RFC 8058: mail apps show their own unsubscribe button and POST to this address.
      "List-Unsubscribe": `<${oneClick}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
  };
}

/** Every secret a link may have been signed with. */
export const digestSecrets = serverSecrets;
