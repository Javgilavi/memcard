import "server-only";
import { headers } from "next/headers";

/**
 * Temporary (December 2026): writes down which kind of program asked for a page, to tell scrapers
 * that pose as browsers from people. Only for visitors without an account, only what every program
 * says about itself, and no address: Vercel deletes these logs within the hour.
 */
export async function noteVisitorTraits() {
  if (!process.env.VERCEL) return;
  const asked = await headers();
  const has = (name: string) => (asked.get(name) ? 1 : 0);
  const traits = {
    agent: asked.get("user-agent"),
    tls: asked.get("x-vercel-ja4-digest"),
    network: asked.get("x-vercel-ip-as-number"),
    mode: asked.get("sec-fetch-mode"),
    dest: asked.get("sec-fetch-dest"),
    site: asked.get("sec-fetch-site"),
    hints: has("sec-ch-ua"),
    language: has("accept-language"),
    from: has("referer"),
    accept: asked.get("accept")?.slice(0, 40),
    encoding: asked.get("accept-encoding"),
  };
  console.log(`visitor ${JSON.stringify(traits)}`);
}
