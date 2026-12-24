import { getOAuthClient } from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import { ConsentButtons } from "@/components/assistants/consent-buttons";
import Link from "@/components/ui/link";
import { t } from "@/lib/i18n";
import { firstValues } from "@/lib/search-params";
import { getViewer } from "@/lib/session";

export const metadata: Metadata = { title: t("connect.title"), robots: { index: false } };

/** What each scope lets an assistant do, in the player's terms (lib/assistants.ts). */
const SCOPE_TEXT: Record<string, string> = {
  "diary:read": t("connect.scopeRead"),
  "diary:write": t("connect.scopeWrite"),
  profile: t("connect.scopeProfile"),
  offline_access: t("connect.scopeStay"),
};

/**
 * The consent page for AI assistants: Better Auth's OAuth provider sends a signed-in player
 * here (with the signed request in the address) when an assistant asks to connect.
 */
export default async function ConnectPage({
  searchParams,
}: {
  searchParams: Promise<{ client_id?: string; scope?: string }>;
}) {
  const [viewer, { client_id: clientId, scope }] = await Promise.all([
    getViewer(),
    searchParams.then(firstValues),
  ]);
  const client = clientId ? await getOAuthClient(getDb(), clientId) : null;

  if (!viewer || !client || client.disabled) {
    return (
      <section className="mx-auto max-w-md space-y-4">
        <h1 className="text-3xl font-bold">{t("connect.title")}</h1>
        <p className="text-ink-muted">{t("connect.invalid")}</p>
        <Link href="/" className="font-semibold text-signal-text underline">
          {t("connect.home")}
        </Link>
      </section>
    );
  }

  const name = client.name?.trim() || t("connect.unnamed");
  // Assistants register themselves, so the name is only what this one calls itself. Where the
  // access is sent is the part it can't make up: Better Auth only sends it to these addresses.
  const destinations = [...new Set(client.redirectUris.map(safeHost).filter((h) => h !== null))];
  const abilities = (scope ?? "")
    .split(" ")
    .map((s) => SCOPE_TEXT[s])
    .filter((text): text is string => Boolean(text));

  return (
    <section className="mx-auto max-w-md space-y-6">
      <div className="space-y-2">
        <h1 className="text-3xl font-bold text-balance">{t("connect.heading", { name })}</h1>
        {destinations.length > 0 ? (
          <p className="font-semibold">{t("connect.sendsTo", { site: destinations.join(", ") })}</p>
        ) : null}
        <p className="text-sm text-ink-muted">{t("connect.unverified")}</p>
        <p className="text-sm text-ink-muted">
          {t("connect.signedInAs", { handle: viewer.handle })}
        </p>
      </div>
      <div className="space-y-2">
        <h2 className="font-semibold">{t("connect.canDo")}</h2>
        <ul className="list-disc space-y-1 pl-5">
          {abilities.map((text) => (
            <li key={text}>{text}</li>
          ))}
        </ul>
        <p className="text-sm text-ink-muted">{t("connect.never")}</p>
      </div>
      <ConsentButtons />
      <p className="text-xs text-ink-muted">{t("connect.disconnectLater")}</p>
    </section>
  );
}

function safeHost(uri: string) {
  try {
    return new URL(uri).host;
  } catch {
    return null;
  }
}
