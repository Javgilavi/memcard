import "server-only";
import { type Reason, suggestGames, suggestInRows, utcDay } from "@memcard/core";
import { getDb } from "@memcard/db";
import { alikeFinder } from "./catalogue-cache";
import { t } from "./i18n";
import { socialAvailable } from "./social-availability";

const today = () => ({ day: utcDay(), findAlike: alikeFinder(), safety: socialAvailable() });

/** Today's best few games for a player, each with the reason. */
export const pickedFor = (userId: string, limit = 12) =>
  suggestGames(getDb(), userId, { ...today(), limit });

/** How long the front page waits for them, in ms. */
const PATIENCE = 1_500;

/**
 * `pickedFor` the front page, which is fine without them: none when finding them fails or takes
 * long, as it does while the games to compare with are read for the first time.
 */
export function pickedForHome(userId: string) {
  const picked = pickedFor(userId).catch((error) => {
    console.error("Picking games for a player failed:", error);
    return [];
  });
  return Promise.race([picked, new Promise<[]>((resolve) => setTimeout(resolve, PATIENCE, []))]);
}

/** Today's games for a player, in a row for each reason. */
export const pickedInRows = (userId: string) =>
  suggestInRows(getDb(), userId, { ...today(), each: 8 });

/** Why a game is suggested: "Because you loved Hades". */
export const becauseOf = ({ why, title }: Reason) => t(`forYou.because.${why}`, { title });
