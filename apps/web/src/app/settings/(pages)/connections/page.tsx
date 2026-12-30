import {
  getDiscordChannel,
  getSteamSignIn,
  hasPassword,
  listConnectedAccounts,
  listConnectedApps,
} from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import { ConnectedAccounts } from "@/components/profile/connected-accounts";
import { DiscordChannel } from "@/components/profile/discord-channel";
import { ActionForm } from "@/components/ui/action-form";
import Link from "@/components/ui/link";
import { buttonClass, SectionTitle } from "@/components/ui/primitives";
import { PageTransition } from "@/components/ui/transitions";
import { discordAvailable } from "@/lib/discord";
import { formatDate } from "@/lib/format";
import { t } from "@/lib/i18n";
import { integrationsAvailable } from "@/lib/integrations";
import { firstValues } from "@/lib/search-params";
import { requireViewer } from "@/lib/session";
import { countViewerToRate } from "@/lib/to-rate";
import { allowSteamSignInAction, stopSteamSignInAction } from "../../actions";
import { disconnectAssistantAction } from "../../assistant-actions";
import {
  bringWishlistAction,
  connectDiscordAction,
  connectRiotAction,
  disconnectAccountAction,
  disconnectDiscordAction,
  rememberTimeZoneAction,
  removeSteamKeyAction,
  saveSteamKeyAction,
  stopWishlistAction,
  syncAccountAction,
} from "../../connections-actions";

export const metadata: Metadata = {
  title: `${t("settings.tabs.connections")} · ${t("settings.title")}`,
};

/** What fills the diary, and where it goes: accounts, consoles, a file, Discord, assistants. */
export default async function ConnectionsPage({
  searchParams,
}: {
  searchParams: Promise<{ steam?: string }>;
}) {
  const viewer = await requireViewer("/settings/connections");
  const [accounts, assistants, toRate, { steam }, discord, now, needsPassword] = await Promise.all([
    listConnectedAccounts(getDb(), viewer.id),
    listConnectedApps(getDb(), viewer.id),
    countViewerToRate(viewer.id),
    searchParams.then(firstValues),
    discordAvailable() ? getDiscordChannel(getDb(), viewer.id) : null,
    getSteamSignIn(getDb(), viewer.id),
    hasPassword(getDb(), viewer.id),
  ]);
  return (
    <PageTransition>
      <div className="space-y-12">
        <section id="connections">
          <SectionTitle>{t("connections.title")}</SectionTitle>
          <ConnectedAccounts
            accounts={accounts}
            available={integrationsAvailable()}
            steamResult={steam ?? null}
            toRate={toRate}
            steamSignIn={{
              now,
              needsPassword,
              allow: allowSteamSignInAction,
              stop: stopSteamSignInAction,
            }}
            actions={{
              sync: syncAccountAction,
              disconnect: disconnectAccountAction,
              rememberTimeZone: rememberTimeZoneAction,
              saveSteamKey: saveSteamKeyAction,
              removeSteamKey: removeSteamKeyAction,
              connectRiot: connectRiotAction,
              bringWishlist: bringWishlistAction,
              stopWishlist: stopWishlistAction,
            }}
          />
        </section>
        <section id="consoles" className="space-y-4">
          <SectionTitle>{t("start.consolesTitle")}</SectionTitle>
          <p className="text-sm text-ink-muted">{t("start.consolesHint")}</p>
          <Link href="/start" className={buttonClass("secondary")}>
            {t("start.consolesOpen")}
          </Link>
        </section>
        <section id="import" className="space-y-4">
          <SectionTitle>{t("import.title")}</SectionTitle>
          <p className="text-sm text-ink-muted">{t("import.settingsHint")}</p>
          <Link href="/settings/import" className={buttonClass("secondary")}>
            {t("import.open")}
          </Link>
        </section>
        {discordAvailable() ? (
          <section id="discord" className="space-y-4">
            <SectionTitle>{t("discord.title")}</SectionTitle>
            <DiscordChannel
              channel={discord}
              connect={connectDiscordAction}
              disconnect={disconnectDiscordAction}
            />
          </section>
        ) : null}
        <section id="assistants" className="space-y-4">
          <SectionTitle>{t("settings.assistantsTitle")}</SectionTitle>
          <p className="text-sm text-ink-muted">{t("settings.assistantsHint")}</p>
          {assistants.length === 0 ? (
            <p className="text-sm text-ink-muted">{t("settings.assistantsEmpty")}</p>
          ) : (
            <ul className="divide-y divide-line border border-line bg-surface">
              {assistants.map((app) => {
                const name = app.name?.trim() || t("connect.unnamed");
                return (
                  <li key={app.clientId} className="flex items-center gap-3 px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold break-words">{name}</p>
                      <p className="font-mono text-xs text-ink-muted">
                        {[
                          app.scopes.includes("diary:write")
                            ? t("settings.assistantsCanWrite")
                            : t("settings.assistantsReadOnly"),
                          app.connectedAt
                            ? t("settings.assistantsSince", {
                                date: formatDate(app.connectedAt, "short"),
                              })
                            : null,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    </div>
                    <ActionForm action={disconnectAssistantAction.bind(null, app.clientId)}>
                      <button
                        type="submit"
                        className={buttonClass("secondary", "px-3 py-1.5")}
                        aria-label={t("settings.assistantsDisconnectName", { name })}
                      >
                        {t("settings.assistantsDisconnect")}
                      </button>
                    </ActionForm>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </PageTransition>
  );
}
