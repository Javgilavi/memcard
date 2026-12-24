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

/** Today's games for a player, in a row for each reason. */
export const pickedInRows = (userId: string) =>
  suggestInRows(getDb(), userId, { ...today(), each: 8 });

/** Why a game is suggested: "Because you loved Hades". */
export const becauseOf = ({ why, title }: Reason) => t(`forYou.because.${why}`, { title });
