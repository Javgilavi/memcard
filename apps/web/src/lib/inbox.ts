import type { BadgeId, InboxItem } from "@memcard/core";
import { describeAnswer, describeDecision } from "./decisions";
import { t, tn } from "./i18n";
import { monthName, playedMonthPath } from "./months";
import { describePrice } from "./sale-text";
import { wrappedPath } from "./wrapped";

const shelfPath = (shelf: { id: string; owner: string }) =>
  `/u/${encodeURIComponent(shelf.owner)}/shelves/${shelf.id}`;

function describeBadges(badges: BadgeId[]) {
  const names = badges.map((id) => t(`badges.${id}.name`)).join(", ");
  const [first] = badges;
  return badges.length === 1 && first
    ? { text: t("inbox.badge", { badge: names }), about: t(`badges.${first}.description`) }
    : { text: t("inbox.badges", { count: badges.length }), about: names };
}

/** Where a notification leads, what it says, and what it's about if that needs a line of its own. */
export function describeNews(item: InboxItem): { href: string; text: string; about?: string } {
  if (item.kind === "report")
    return { href: `/notifications/reports/${item.id}`, text: describeAnswer(item) };
  if (item.kind === "moderation") {
    const href = `/notifications/${item.id}`;
    const decision = describeDecision(item);
    if (item.state === "decided") return { href, text: decision };
    // The one that replaced it has its own notification: that's the news.
    if (item.state === "replaced")
      return { href, text: decision, about: t("inbox.moderationReplaced") };
    return {
      href,
      text: t(item.state === "kept" ? "inbox.moderationKept" : "inbox.moderationUndone"),
      about: decision,
    };
  }
  if (item.kind === "release")
    return {
      href: `/games/${item.game.slug}`,
      text: t("inbox.release", { title: item.game.title }),
      about: t("inbox.releaseAbout"),
    };
  if (item.kind === "year")
    return {
      href: wrappedPath(item.owner, item.year),
      text: t("inbox.year", { year: item.year }),
      about: t("inbox.yearAbout"),
    };
  if (item.kind === "month")
    return {
      href: playedMonthPath(item.owner, item.month),
      text: t("inbox.month", { month: monthName(item.month) }),
      about: t("inbox.monthAbout"),
    };
  if (item.kind === "badge")
    return {
      href: `/u/${encodeURIComponent(item.owner)}/badges`,
      ...describeBadges(item.badges),
    };
  if (item.kind === "sale") {
    const { games, total, owner } = item;
    const [game] = games;
    if (!game) return { href: "/notifications", text: "" }; // There's always one.
    const { title, slug, sale } = game;
    if (total > 1)
      return {
        href: `/u/${encodeURIComponent(owner)}/queue?status=wishlist&sale=1`,
        text: tn("inbox.sales", total - 1, { title }),
        about: t("inbox.salesAbout", {
          games: games
            .map(({ title, sale: { discount } }) => (discount ? `${title} −${discount}%` : title))
            .join(", "),
        }),
      };
    const { discount } = sale;
    return {
      href: `/games/${slug}`,
      text:
        discount === 100
          ? t("inbox.saleFree", { title })
          : discount
            ? t("inbox.sale", { title, discount })
            : t("inbox.saleAny", { title }),
      about: describePrice(sale),
    };
  }
  const name = item.actor.name;
  switch (item.kind) {
    case "review_like":
      return {
        href: `/saves/${item.saveId}`,
        text: t("inbox.reviewLike", { name, title: item.game.title }),
      };
    case "review_comment":
      return {
        href: `/saves/${item.saveId}#comments`,
        text: t("inbox.reviewComment", { name, title: item.game.title }),
      };
    case "comment_reply":
      return {
        href: `/saves/${item.saveId}#comments`,
        text: t("inbox.commentReply", { name, title: item.game.title }),
      };
    case "shelf_like":
      return {
        href: shelfPath(item.shelf),
        text: t("inbox.shelfLike", { name, title: item.shelf.title }),
      };
    case "shelf_comment":
      return {
        href: `${shelfPath(item.shelf)}#comments`,
        text: t("inbox.shelfComment", { name, title: item.shelf.title }),
      };
    case "shelf_comment_reply":
      return {
        href: `${shelfPath(item.shelf)}#comments`,
        text: t("inbox.shelfCommentReply", { name, title: item.shelf.title }),
      };
    case "follow":
      return {
        href: `/u/${encodeURIComponent(item.actor.handle)}`,
        text: t("inbox.follow", { name }),
      };
    case "steam_friend":
      return {
        href: `/u/${encodeURIComponent(item.actor.handle)}`,
        text: t("inbox.steamFriend", { name }),
      };
    case "recommendation":
      return {
        href: `/games/${item.game.slug}`,
        text: t("inbox.recommendation", { name, title: item.game.title }),
        about: `“${t(`recommend.reason.${item.reason}`)}”`,
      };
    case "recommendation_played":
      return {
        href: `/games/${item.game.slug}`,
        text: t("inbox.recommendationPlayed", { name, title: item.game.title }),
      };
    case "played_with":
      return {
        href: `/saves/${item.saveId}`,
        text: t("inbox.playedWith", { name, title: item.game.title }),
        about: t("inbox.playedWithAbout"),
      };
    case "community_reply":
      return {
        href: `/community/${item.threadId}`,
        text: item.threadTitle
          ? t("inbox.communityReply", { name, title: item.threadTitle })
          : t("inbox.communityReplySpoiler", { name }),
      };
    case "community_accepted":
      return {
        href: `/community/${item.threadId}`,
        text: t("inbox.communityAccepted", { name }),
      };
  }
}
