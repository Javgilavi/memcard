import { cachedDailyPuzzle } from "@/lib/catalogue-cache";
import { dailyAvailable } from "@/lib/daily-availability";
import { dailySecondsLeft, selectedDailyDay } from "../day";

export const runtime = "nodejs";

/** The picture of a cover puzzle, at an address that doesn't say which game it is. */
export async function GET(request: Request) {
  if (!dailyAvailable()) return new Response(null, { status: 404 });
  const url = new URL(request.url);
  const requested = url.searchParams.get("day") ?? "";
  if (requested !== selectedDailyDay(requested)) return new Response(null, { status: 404 });
  const puzzle = await cachedDailyPuzzle(requested);
  if (puzzle.kind !== "cover" || !puzzle.coverUrl) return new Response(null, { status: 404 });
  if (!/^\/covers\/[a-z0-9-]+\.webp$/.test(puzzle.coverUrl)) {
    return new Response(null, { status: 404 });
  }
  const response = await fetch(new URL(puzzle.coverUrl, request.url), { cache: "no-store" });
  if (!response.ok) {
    return new Response(null, { status: 404 });
  }
  return new Response(response.body, {
    headers: {
      "Content-Type": "image/webp",
      "Cache-Control": "public, max-age=3600",
      "Vercel-CDN-Cache-Control": `max-age=${dailySecondsLeft()}`,
    },
  });
}
