import { isCoreError } from "@memcard/core";
import type { NextRequest } from "next/server";
import { cachedBrowsePage } from "@/lib/catalogue-cache";

/** GET /api/v1/games?sort=popular&genre=indie&platform=switch&tag=open-world&offset=30&limit=30 */
export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams;
  const number = (key: string) => (q.has(key) ? Number(q.get(key)) : undefined);
  try {
    const page = await cachedBrowsePage({
      sort: (q.get("sort") ?? undefined) as never,
      genre: q.get("genre") ?? undefined,
      platform: q.get("platform") ?? undefined,
      tag: q.get("tag") ?? undefined,
      offset: number("offset"),
      limit: number("limit"),
    });
    return Response.json(page, { headers: { "Cache-Control": "public, max-age=60" } });
  } catch (error) {
    if (isCoreError(error))
      return Response.json({ error: error.message, fields: error.fields }, { status: 400 });
    throw error;
  }
}
