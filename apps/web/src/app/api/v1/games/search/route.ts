import { searchGames, searchSeries } from "@memcard/core";
import { getDb } from "@memcard/db";
import type { NextRequest } from "next/server";
import { queryValue } from "@/lib/search-params";

/** GET /api/v1/games/search?q=zelda&limit=10, and &series=1 for a series called that too. */
export async function GET(request: NextRequest) {
  const q = queryValue(request.nextUrl.searchParams, "q") ?? "";
  const limit = Number(request.nextUrl.searchParams.get("limit") ?? 10);
  const [games, series] = await Promise.all([
    searchGames(getDb(), q, Number.isFinite(limit) ? limit : 10),
    request.nextUrl.searchParams.get("series") === "1" ? searchSeries(getDb(), q, 1) : undefined,
  ]);
  return Response.json({ games, series }, { headers: { "Cache-Control": "public, max-age=60" } });
}
