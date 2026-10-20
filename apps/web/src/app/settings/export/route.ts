import { exportAccountData } from "@memcard/core";
import { getDb } from "@memcard/db";
import { getViewer } from "@/lib/session";
import { socialAvailable } from "@/lib/social-availability";

/** "Download my data": the player's whole account as a JSON file. */
export async function GET() {
  const viewer = await getViewer();
  if (!viewer) return new Response("Sign in to download your data.", { status: 401 });
  const data = await exportAccountData(getDb(), viewer.id, new Date(), {
    social: socialAvailable(),
  });
  const day = data.exportedAt.slice(0, 10);
  // Compact: a big Steam library stays well under the host's 4.5 MB response limit.
  return new Response(JSON.stringify(data), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="memcard-${viewer.handle}-${day}.json"`,
      "cache-control": "private, no-store",
    },
  });
}
