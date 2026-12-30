import "server-only";
import type { DigestRecipient, WeeklyDigest } from "@memcard/core";
import { digestUnsubscribeToken } from "@memcard/core";
import { formatBlocks } from "@memcard/core/ratings";
import { serverSecrets } from "@memcard/integrations/crypto";
import type { EmailMessage } from "@memcard/integrations/email";
import { formatMinutes, formatRelease } from "./format";
import { goalPaceText, goalPath } from "./goals";
import type { MessageKey } from "./i18n";
import { t } from "./i18n";
import { namesOf } from "./names";
import { absoluteUrl, emailBrandHtml } from "./site";
import { becauseOf } from "./suggestions";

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

/** A list under a heading, and where it leads. */
interface Section {
  title: string;
  lines: { text: string /** What's said about it. */; note?: string | null; url?: string }[];
  /** What didn't fit. */
  more?: string | null;
  action: { label: string; url: string };
}

/** What the player did themselves, and how their goal for the year goes. */
function ownSection(handle: string, { own, goal, day }: WeeklyDigest): Section | null {
  const { played, finished, minutes } = own;
  const names = (list: { title: string }[]) => namesOf(list.map(({ title }) => ({ name: title })));
  const lines: Section["lines"] = [];
  if (played.length)
    lines.push({
      text: minutes
        ? t("digest.ownPlayed", { time: formatMinutes(minutes), games: names(played) })
        : t("digest.ownPlayedSome", { games: names(played) }),
    });
  if (finished.length) lines.push({ text: t("digest.ownFinished", { games: names(finished) }) });
  if (goal)
    lines.push({
      text: t("digest.ownGoal", {
        year: goal.year,
        finished: goal.finished,
        target: goal.target,
      }),
      note: goalPaceText(goal, day),
      url: absoluteUrl(goalPath(handle, goal.year)),
    });
  if (lines.length === 0) return null;
  return {
    title: t("digest.ownTitle"),
    lines,
    action: {
      label: t("digest.openDiary"),
      url: absoluteUrl(`/u/${encodeURIComponent(handle)}/diary`),
    },
  };
}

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

  const more = digest.activityTotal - digest.activity.length;
  const gameUrl = (slug: string) => absoluteUrl(`/games/${slug}`);
  const sections = [
    ownSection(recipient.handle, digest),
    digest.coming.length
      ? {
          title: t("digest.comingTitle"),
          lines: digest.coming.map((game) => ({
            text: game.title,
            note: game.firstReleasedOn && formatRelease(game.firstReleasedOn),
            url: gameUrl(game.slug),
          })),
          action: { label: t("digest.openReleases"), url: absoluteUrl("/releases") },
        }
      : null,
    inbox.length
      ? {
          title: t("digest.inboxTitle"),
          lines: inbox.map((text) => ({ text })),
          action: { label: t("digest.openInbox"), url: absoluteUrl("/notifications") },
        }
      : null,
    digest.activity.length
      ? {
          title: t("digest.friendsTitle"),
          lines: digest.activity.map((item) => ({
            text: t(`digest.${item.kind}`, { name: item.author.name, title: item.game.title }),
            note: item.rating ? t("digest.rated", { blocks: formatBlocks(item.rating) }) : null,
            url: absoluteUrl(`/saves/${item.saveId}`),
          })),
          more: more > 0 ? counted(more, "digest.moreOne", "digest.moreOther") : null,
          action: { label: t("digest.openFeed"), url: absoluteUrl("/feed") },
        }
      : null,
    digest.picks.length
      ? {
          title: t("digest.picksTitle"),
          lines: digest.picks.map(({ game, because }) => ({
            text: game.title,
            note: becauseOf(because),
            url: gameUrl(game.slug),
          })),
          action: { label: t("digest.openPicks"), url: absoluteUrl("/for-you") },
        }
      : null,
  ].filter((section): section is Section => section !== null);

  const greeting = t("digest.greeting", { handle: recipient.handle });
  const text = [
    greeting,
    ...sections.flatMap(({ title, lines, more, action }) => [
      "",
      title,
      ...lines.map(
        ({ text, note, url }) => `- ${text}${note ? ` (${note})` : ""}${url ? `: ${url}` : ""}`,
      ),
      ...(more ? [more] : []),
      `${action.label}: ${action.url}`,
    ]),
    "",
    "--",
    t("digest.footer"),
    `${t("digest.unsubscribe")}: ${unsubscribe}`,
  ].join("\n");

  const muted = "color:#6b665d";
  const lineHtml = ({ text, note, url }: Section["lines"][number]) => {
    const words = escapeHtml(text);
    const linked = url ? `<a href="${escapeHtml(url)}" style="color:#1b1a17">${words}</a>` : words;
    const about = note ? ` <span style="${muted}">· ${escapeHtml(note)}</span>` : "";
    return `<li style="margin:4px 0">${linked}${about}</li>`;
  };
  const button =
    "display:inline-block;background:#cf3c22;color:#fffbf4;font-weight:600;text-decoration:none;padding:10px 18px;border-radius:4px";
  const link = "color:#b8361f;font-weight:600";
  // One button an email: the first thing it says.
  const sectionHtml = ({ title, lines, more, action }: Section, index: number) =>
    `<h2 style="margin:28px 0 8px;font-size:17px">${escapeHtml(title)}</h2>
<ul style="margin:0;padding-left:20px">${lines.map(lineHtml).join("")}</ul>${more ? `<p style="${muted}">${escapeHtml(more)}</p>` : ""}
<p style="margin:16px 0"><a href="${escapeHtml(action.url)}" style="${index === 0 ? button : link}">${escapeHtml(action.label)}</a></p>`;
  const html = `<!doctype html><html lang="en"><body style="margin:0;padding:32px 16px;background:#f4efe6;color:#1b1a17;font:16px/1.5 system-ui,-apple-system,'Segoe UI',sans-serif">
<div style="max-width:32rem;margin:0 auto">
${emailBrandHtml()}
<p>${escapeHtml(greeting)}</p>
${sections.map(sectionHtml).join("\n")}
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
