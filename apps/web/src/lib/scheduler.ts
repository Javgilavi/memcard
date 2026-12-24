import "server-only";
import { timingSafeEqual } from "node:crypto";

/**
 * Whether a call to a scheduled job comes from whoever may start it: Vercel (`schedules` in
 * vercel.json) or our own server (deploy/cron.sh). Both send `Authorization: Bearer <CRON_SECRET>`.
 */
export function fromScheduler(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}
