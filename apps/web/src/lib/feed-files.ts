import "server-only";
import {
  type CalendarDay,
  escapeMarkup,
  listAwaitedReleases,
  listDiaryNews,
  type RssItem,
  utcDay,
  writeCalendar,
  writeFeed,
} from "@memcard/core";
import { formatBlocks } from "@memcard/core/ratings";
import { getDb } from "@memcard/db";
import { loadProfile } from "@/app/u/[handle]/load";
import { CALENDAR, calendarPath, feedPath } from "./feeds";
import { formatDate } from "./format";
import { t } from "./i18n";
import { absoluteUrl } from "./site";
import { socialAvailable } from "./social-availability";
import { truncate } from "./text";
import { SHOWCASES } from "./visitor-copies";

/**
 * Programs ask again and again whether there's something new, so the CDN answers them for half a
 * day and the database can sleep. Search engines have the pages: these aren't for them. (It's said
 * here and not in robots.txt, which Google Calendar obeys too.)
 */
const headers = (type: string, file: string) => ({
  "Content-Type": `${type}; charset=utf-8`,
  "Content-Disposition": `inline; filename="${file}"`,
  "Cache-Control": "public, max-age=3600, s-maxage=43200, stale-while-revalidate=604800",
  "Vercel-Cache-Tag": SHOWCASES,
  "X-Robots-Tag": "noindex",
});

const missing = () =>
  new Response(`${t("feeds.nobody")}\n`, {
    status: 404,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });

/** The release days of the games on a player's wishlist and queue. */
export async function calendarFile(handle: string) {
  const profile = await loadProfile(handle);
  if (!profile) return missing();
  const today = utcDay();
  const games = await listAwaitedReleases(getDb(), profile.id, today, CALENDAR);
  const { host } = new URL(absoluteUrl("/"));
  const days = games.flatMap(({ id, slug, title, firstReleasedOn: day }): CalendarDay[] =>
    day
      ? [
          {
            uid: `${id}@${host}`,
            day,
            title: t("feeds.out", { title }),
            about: t("feeds.outAbout", { title, url: absoluteUrl(`/games/${slug}`) }),
            url: absoluteUrl(`/games/${slug}`),
          },
        ]
      : [],
  );
  const calendar = writeCalendar(
    { name: t("feeds.calendarName"), url: absoluteUrl(calendarPath(handle)), writtenOn: today },
    days,
  );
  return new Response(calendar, { headers: headers("text/calendar", "memcard.ics") });
}

type News = Awaited<ReturnType<typeof listDiaryNews>>[number];

/** Enough to want to read the rest. */
const REVIEW_LENGTH = 1200;

function describe({ id, game, rating, review, finishedOn, isReplay, at }: News): RssItem {
  const facts = [
    finishedOn
      ? t(isReplay ? "feeds.finishedAgain" : "feeds.finished", { date: formatDate(finishedOn) })
      : "",
    rating ? t("feeds.rated", { rating: formatBlocks(rating) }) : "",
  ].filter(Boolean);
  const words = !review
    ? ""
    : review.hasSpoilers
      ? t("share.spoilers")
      : truncate(review.body, REVIEW_LENGTH);
  return {
    url: absoluteUrl(`/saves/${id}`),
    title: rating
      ? t("feeds.itemRated", { title: game.title, rating: formatBlocks(rating) })
      : game.title,
    html: [
      game.coverUrl
        ? `<p><img src="${escapeMarkup(absoluteUrl(game.coverUrl))}" alt="" width="200"></p>`
        : "",
      facts.length > 0 ? `<p>${escapeMarkup(facts.join(" "))}</p>` : "",
      words ? `<p>${escapeMarkup(words)}</p>` : "",
    ].join(""),
    at,
  };
}

/** The last things a player added to their diary. */
export async function diaryFeed(handle: string) {
  const profile = await loadProfile(handle);
  if (!profile) return missing();
  const news = await listDiaryNews(getDb(), profile.id, { safety: socialAvailable() });
  const feed = writeFeed(
    {
      title: t("diary.title", { name: profile.name }),
      description: t("feeds.about", { name: profile.name }),
      url: absoluteUrl(`/u/${encodeURIComponent(profile.handle)}/diary`),
      self: absoluteUrl(feedPath(profile.handle)),
      language: "en",
    },
    news.map(describe),
  );
  return new Response(feed, { headers: headers("application/rss+xml", "diary.xml") });
}
