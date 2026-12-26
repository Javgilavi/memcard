import { playAsVisitor } from "@memcard/core";
import { DAY_FOR_GOOD, playableDay } from "@/app/daily/day";
import { cachedDailyPuzzle } from "@/lib/catalogue-cache";
import { dailyAvailable } from "@/lib/daily-availability";
import { t } from "@/lib/i18n";
import { play, readBody, refuse } from "../play";

type Props = { params: Promise<{ day: string }> };

/** The day, unless its puzzle can't be played. */
async function dayOf({ params }: Props) {
  const { day } = await params;
  return dailyAvailable() && playableDay(day) ? day : null;
}
const notYet = () => refuse(t("daily.past.notYet"), 404);

/** GET /api/v1/daily/2026-12-25: that day's puzzle before any guess. */
export async function GET(_: Request, props: Props) {
  const day = await dayOf(props);
  if (!day) return notYet();
  return Response.json(playAsVisitor(await cachedDailyPuzzle(day), []), {
    headers: { "Cache-Control": "public, max-age=0, must-revalidate", ...DAY_FOR_GOOD },
  });
}

/** POST /api/v1/daily/2026-12-25 with { guesses }: what those guesses show. */
export async function POST(request: Request, props: Props) {
  const day = await dayOf(props);
  return day ? play(day, (await readBody(request)).guesses) : notYet();
}
