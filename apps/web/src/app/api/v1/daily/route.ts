import { playAsVisitor, utcDay } from "@memcard/core";
import { dailySecondsLeft } from "@/app/daily/day";
import { cachedDailyPuzzle } from "@/lib/catalogue-cache";
import { dailyAvailable } from "@/lib/daily-availability";
import { t } from "@/lib/i18n";
import { play, readBody, refuse } from "./play";

export const dynamic = "force-dynamic";

/** GET /api/v1/daily: today's puzzle before any guess, the same for everyone until midnight UTC. */
export async function GET() {
  if (!dailyAvailable()) return refuse("Not found", 404);
  return Response.json(playAsVisitor(await cachedDailyPuzzle(utcDay()), []), {
    headers: {
      "Cache-Control": "public, max-age=0, must-revalidate",
      "Vercel-CDN-Cache-Control": `max-age=${dailySecondsLeft()}`,
    },
  });
}

/** POST /api/v1/daily with { day, guesses }: what those guesses show, while it's still that day. */
export async function POST(request: Request) {
  if (!dailyAvailable()) return refuse("Not found", 404);
  const { day, guesses } = await readBody(request);
  return day === utcDay() ? play(day, guesses) : refuse(t("daily.over"), 409);
}
