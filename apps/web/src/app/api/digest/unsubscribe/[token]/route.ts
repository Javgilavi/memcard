import { setDigestPreferenceByToken } from "@memcard/core";
import { getDb } from "@memcard/db";
import { NextResponse } from "next/server";
import { digestAvailable, digestSecrets } from "@/lib/digest";

/**
 * One-click unsubscribe (RFC 8058): mail apps POST here from the List-Unsubscribe
 * header, without cookies or a page. The link in the email itself opens /unsubscribe.
 */
export async function POST(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  if (!digestAvailable()) return new NextResponse(null, { status: 503 });
  const { token } = await params;
  const done = await setDigestPreferenceByToken(getDb(), digestSecrets(), token, false);
  return new NextResponse(null, { status: done ? 200 : 404 });
}
