import { searchGames } from "@memcard/core";
import { getDb } from "@memcard/db";
import type { NextRequest } from "next/server";
import { queryValue } from "@/lib/search-params";

/** GET /api/v1/games/search?q=zelda&limit=10 */
export async function GET(request: NextRequest) {
  const q = queryValue(request.nextUrl.searchParams, "q") ?? "";
  const limit = Number(request.nextUrl.searchParams.get("limit") ?? 10);
  const games = await searchGames(getDb(), q, Number.isFinite(limit) ? limit : 10);
  return Response.json({ games }, { headers: { "Cache-Control": "public, max-age=60" } });
}
