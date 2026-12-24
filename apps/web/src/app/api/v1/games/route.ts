import { isCoreError } from "@memcard/core";
import type { NextRequest } from "next/server";
import { browsePage } from "@/lib/catalogue-cache";
import { queryValue } from "@/lib/search-params";

/** Vercel's CDN answers repeats for ten minutes, so scrolling through Browse rarely runs anything. */
const SAME_FOR_EVERYONE = "public, max-age=60, s-maxage=600, stale-while-revalidate=86400";

/** GET /api/v1/games?sort=popular&genre=indie&platform=switch&tag=open-world&offset=30&limit=30 */
export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams;
  const number = (key: string) => (q.has(key) ? Number(q.get(key)) : undefined);
  try {
    const page = await browsePage({
      sort: queryValue(q, "sort") as never,
      genre: queryValue(q, "genre"),
      platform: queryValue(q, "platform"),
      tag: queryValue(q, "tag"),
      offset: number("offset"),
      limit: number("limit"),
    });
    return Response.json(page, { headers: { "Cache-Control": SAME_FOR_EVERYONE } });
  } catch (error) {
    if (isCoreError(error))
      return Response.json({ error: error.message, fields: error.fields }, { status: 400 });
    throw error;
  }
}
