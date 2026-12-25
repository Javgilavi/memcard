import type { YearInReview, YearSummary } from "@memcard/core";
import { t } from "./i18n";

export const wrappedPath = (handle: string, year: number) =>
  `/u/${encodeURIComponent(handle)}/wrapped/${year}`;

/** Minutes as hours, with one decimal. */
export const hoursOf = (minutes: number) => Math.round(minutes / 6) / 10;

/** A year in one line: "Played 34 · Finished 21 · 412 h logged". */
export const yearNumbers = ({
  games,
  finished,
  minutes,
}: Pick<YearSummary, "games" | "finished" | "minutes">) =>
  minutes > 0
    ? t("wrapped.summary", { games, finished, hours: hoursOf(minutes) })
    : t("wrapped.summaryNoHours", { games, finished });

/** The year's games, the best rated first. */
export const yearGames = ({ tiers, unrated }: Pick<YearInReview, "tiers" | "unrated">) => [
  ...tiers.flatMap((tier) => tier.games),
  ...unrated.games,
];
