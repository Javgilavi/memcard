/**
 * "Sign in through Steam" (OpenID 2.0). The user signs in on Steam's own site;
 * we only learn their public SteamID64, never their password. Verification
 * asks Steam to confirm the signed response, so it can't be forged.
 */

const OPENID_NS = "http://specs.openid.net/auth/2.0";
const STEAM_LOGIN = "https://steamcommunity.com/openid/login";
const CLAIMED_ID = /^https:\/\/steamcommunity\.com\/openid\/id\/(\d{17})$/;
/** What Steam's signature must cover for the reply to say who signed in, here and now. */
const SIGNED_FIELDS = ["op_endpoint", "claimed_id", "identity", "return_to", "response_nonce"];

export function steamLoginUrl(returnTo: string, realm: string) {
  const params = new URLSearchParams({
    "openid.ns": OPENID_NS,
    "openid.mode": "checkid_setup",
    "openid.return_to": returnTo,
    "openid.realm": realm,
    "openid.identity": `${OPENID_NS}/identifier_select`,
    "openid.claimed_id": `${OPENID_NS}/identifier_select`,
  });
  return `${STEAM_LOGIN}?${params}`;
}

/**
 * Checks Steam's response and returns the SteamID64, or null if it isn't a
 * genuine, matching sign-in. `expectedReturnTo` must be the URL we sent,
 * one-time state included.
 *
 * What we read must be exactly what Steam confirms: a repeated parameter could
 * show us one account and Steam another, and Steam only vouches for the fields
 * its signature covers. Either way the reply is refused.
 */
export async function verifySteamLogin(
  query: URLSearchParams,
  expectedReturnTo: string,
  fetchFn: typeof fetch = fetch,
): Promise<string | null> {
  const keys = [...query.keys()].filter((key) => key.startsWith("openid."));
  if (new Set(keys).size !== keys.length) return null;
  const signed = new Set((query.get("openid.signed") ?? "").split(","));
  if (!SIGNED_FIELDS.every((field) => signed.has(field))) return null;
  if (query.get("openid.mode") !== "id_res") return null;
  if (query.get("openid.op_endpoint") !== STEAM_LOGIN) return null;
  if (query.get("openid.return_to") !== expectedReturnTo) return null;
  const match = CLAIMED_ID.exec(query.get("openid.claimed_id") ?? "");
  if (!match || query.get("openid.identity") !== query.get("openid.claimed_id")) return null;

  const body = new URLSearchParams();
  for (const [key, value] of query) if (key.startsWith("openid.")) body.set(key, value);
  body.set("openid.mode", "check_authentication");
  // Steam can be slow to answer: give up after 10 seconds rather than leave the player on a page
  // that never loads. They're sent back to Settings with "couldn't link" and can try again.
  try {
    const response = await fetchFn(STEAM_LOGIN, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
      signal: AbortSignal.timeout(10_000),
    });
    const text = await response.text();
    return /^is_valid\s*:\s*true$/m.test(text) ? (match[1] ?? null) : null;
  } catch {
    return null;
  }
}
