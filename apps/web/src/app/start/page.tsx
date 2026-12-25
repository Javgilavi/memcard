import { listStarters } from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import { PickPlayed } from "@/components/start/pick-played";
import Link from "@/components/ui/link";
import { PageTransition } from "@/components/ui/transitions";
import { knownGames } from "@/lib/catalogue-cache";
import { t } from "@/lib/i18n";
import { requireViewer } from "@/lib/session";

export const metadata: Metadata = { title: t("start.title"), robots: { index: false } };

/** Where a new player lands: well-known games, to tap the ones they've played. */
export default async function StartPage() {
  const viewer = await requireViewer("/start");
  const { known, findAlike } = knownGames();
  const games = await listStarters(getDb(), viewer.id, { known, findAlike });

  return (
    <PageTransition>
      <header className="max-w-2xl">
        <h1 className="text-3xl font-bold text-balance sm:text-4xl">{t("start.title")}</h1>
        <p className="mt-2 text-ink-muted">{t("start.lead")}</p>
        <p className="mt-2 text-sm">
          {t("start.steam")}{" "}
          <Link
            href="/settings/connections"
            className="font-semibold text-signal-text underline underline-offset-2"
          >
            {t("start.steamAction")}
          </Link>
        </p>
      </header>
      <PickPlayed first={games} />
    </PageTransition>
  );
}
