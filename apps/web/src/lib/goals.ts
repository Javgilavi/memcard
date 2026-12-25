import { type GoalProgress, goalPace } from "@memcard/core";
import { t, tn } from "./i18n";

export const goalPath = (handle: string, year: number) =>
  `/u/${encodeURIComponent(handle)}/goals/${year}`;

/** From this day of December, the goal people think about is next year's. */
const NEXT_YEAR_FROM = "12-15";
const SEASON_ENDS = "01-31";

/** The year whose goal makes sense to set on `today` (YYYY-MM-DD). */
export function goalYearToSet(today: string) {
  return Number(today.slice(0, 4)) + (today.slice(5) >= NEXT_YEAR_FROM ? 1 : 0);
}

/** Whether it's the time of year when people set goals, for Home to invite them to. */
export const inGoalSeason = (today: string) =>
  today.slice(5) >= NEXT_YEAR_FROM || today.slice(5) <= SEASON_ENDS;

/** How a goal is going, in a line for its owner: "2 ahead of an even pace." */
export function goalPaceText(goal: GoalProgress, today: string) {
  const { state, by, everyDays } = goalPace(goal, today);
  if (state === "reached") return by > 0 ? tn("goals.paceReachedMore", by) : t("goals.paceReached");
  if (state === "over") return tn("goals.paceOver", by);
  const every = everyDays ? tn("goals.every", everyDays) : t("goals.everyNone");
  if (state === "upcoming") return `${t("goals.paceUpcoming")} ${every}`;
  if (state === "ahead") return t("goals.paceAhead", { count: by });
  if (state === "even") return `${t("goals.paceEven")} ${every}`;
  return `${t("goals.paceBehind", { count: by })} ${every}`;
}
