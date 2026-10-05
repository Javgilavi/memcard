import { ensureDailyChallenge } from "@memcard/core";
import { getDb } from "@memcard/db";
import { dailyAvailable } from "@/lib/daily-availability";
import { getViewer } from "@/lib/session";
import { selectedDailyDay } from "../day";

export const runtime = "nodejs";

export async function GET(request: Request) {
  if (!dailyAvailable()) return new Response(null, { status: 404 });
  const viewer = await getViewer();
  if (!viewer) return new Response(null, { status: 401 });
  const url = new URL(request.url);
  const requested = url.searchParams.get("day") ?? "";
  if (requested !== selectedDailyDay(requested)) return new Response(null, { status: 404 });
  const puzzle = await ensureDailyChallenge(getDb(), requested);
  if (puzzle.kind !== "cover" || !puzzle.coverUrl) return new Response(null, { status: 404 });
  if (!/^\/covers\/[a-z0-9-]+\.webp$/.test(puzzle.coverUrl)) {
    return new Response(null, { status: 404 });
  }
  const source = new URL(puzzle.coverUrl, request.url);
  const authorization = request.headers.get("authorization");
  const response = await fetch(source, {
    headers: authorization ? { authorization } : undefined,
    cache: "no-store",
  });
  if (!response.ok) {
    return new Response(null, { status: 404 });
  }
  return new Response(response.body, {
    headers: { "Content-Type": "image/webp", "Cache-Control": "private, no-store" },
  });
}
