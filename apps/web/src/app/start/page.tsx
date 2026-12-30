import { consolesWithGames, isConsole, listConnectedAccounts, listStarters } from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import { SteamLink } from "@/components/auth/steam-link";
import { PickPlayed } from "@/components/start/pick-played";
import { SteamArrival } from "@/components/start/steam-arrival";
import { PageTransition } from "@/components/ui/transitions";
import { cachedBrowseFilters, knownGames } from "@/lib/catalogue-cache";
import { t } from "@/lib/i18n";
import { firstValues } from "@/lib/search-params";
import { requireViewer } from "@/lib/session";
import { countViewerToRate } from "@/lib/to-rate";

export const metadata: Metadata = { title: t("start.title"), robots: { index: false } };

/**
 * Where a new player lands: well-known games, to tap the ones they've played. `?on=n64` starts with
 * the ones for a console.
 */
export default async function StartPage({
  searchParams,
}: {
  searchParams: Promise<Record<"on", string | string[] | undefined>>;
}) {
  const { on: asked } = firstValues(await searchParams);
  const on = isConsole(asked) ? asked : undefined;
  const viewer = await requireViewer(on ? `/start?on=${on}` : "/start");
  const { known, findAlike } = knownGames();
  const [games, accounts, { platforms }] = await Promise.all([
    listStarters(getDb(), viewer.id, { known, findAlike, on }),
    listConnectedAccounts(getDb(), viewer.id),
    cachedBrowseFilters(),
  ]);
  const steam = accounts.find((account) => account.provider === "steam");

  return (
    <PageTransition>
      <header className="max-w-2xl">
        <h1 className="text-3xl font-bold text-balance sm:text-4xl">{t("start.title")}</h1>
        <p className="mt-2 text-ink-muted">{t("start.lead")}</p>
        {steam ? null : (
          <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
            {t("start.steam")}
            <SteamLink next="/start" look="secondary" className="px-3 py-1.5">
              {t("connections.steamConnect")}
            </SteamLink>
          </p>
        )}
      </header>
      {steam ? (
        <SteamArrival
          state={steam.lastSyncedAt ? steam.status : "reading"}
          problem={steam.lastError}
          toRate={await countViewerToRate(viewer.id)}
        />
      ) : null}
      <PickPlayed first={games} on={on} consoles={consolesWithGames(platforms)} />
    </PageTransition>
  );
}
