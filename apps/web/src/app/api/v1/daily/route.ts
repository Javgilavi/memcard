import { isCoreError, playAsVisitor } from "@memcard/core";
import type { NextRequest } from "next/server";
import { dailySecondsLeft, selectedDailyDay } from "@/app/daily/day";
import { cachedDailyPuzzle } from "@/lib/catalogue-cache";
import { dailyAvailable } from "@/lib/daily-availability";
import { t } from "@/lib/i18n";

const refuse = (error: string, status: number) => Response.json({ error }, { status });

/** GET /api/v1/daily: today's puzzle before any guess, the same for everyone until midnight UTC. */
export async function GET(request: NextRequest) {
  if (!dailyAvailable()) return refuse("Not found", 404);
  const day = selectedDailyDay(request.nextUrl.searchParams.get("date") ?? undefined);
  return Response.json(playAsVisitor(await cachedDailyPuzzle(day), []), {
    headers: {
      "Cache-Control": "public, max-age=0, must-revalidate",
      "Vercel-CDN-Cache-Control": `max-age=${dailySecondsLeft()}`,
    },
  });
}

/**
 * POST /api/v1/daily with { day, guesses }: what those guesses show, for someone without an
 * account. They stay in the browser; nothing is saved here.
 */
export async function POST(request: Request) {
  if (!dailyAvailable()) return refuse("Not found", 404);
  const { day, guesses } = await request
    .json()
    .then((body) => Object(body) as { day?: unknown; guesses?: unknown })
    .catch(() => ({ day: undefined, guesses: undefined }));
  if (
    typeof day !== "string" ||
    !Array.isArray(guesses) ||
    !guesses.every((guess) => typeof guess === "string")
  ) {
    return refuse('Send { "day": "YYYY-MM-DD", "guesses": ["…"] }', 400);
  }
  if (day !== selectedDailyDay(day)) return refuse(t("daily.over"), 409);
  try {
    return Response.json(playAsVisitor(await cachedDailyPuzzle(day), guesses));
  } catch (error) {
    if (isCoreError(error)) return refuse(error.message, 422);
    throw error;
  }
}
