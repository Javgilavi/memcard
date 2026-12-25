import type { Metadata } from "next";
import { RateDeck } from "@/components/game/rate-deck";
import { EmptyState } from "@/components/ui/empty-state";
import Link from "@/components/ui/link";
import { buttonClass } from "@/components/ui/primitives";
import { PageTransition } from "@/components/ui/transitions";
import { t } from "@/lib/i18n";
import { requireViewer } from "@/lib/session";
import { viewerToRate } from "@/lib/to-rate";

export const metadata: Metadata = { title: t("rate.title"), robots: { index: false } };

/** Games the player has played and never rated, one after another: a tap rates and moves on. */
export default async function RatePage() {
  const viewer = await requireViewer("/rate");
  const { games, total, skipped } = await viewerToRate(viewer.id);

  return (
    <PageTransition>
      <div className="mx-auto max-w-xl">
        <header className="text-center">
          <h1 className="text-2xl font-bold sm:text-4xl">{t("rate.title")}</h1>
          <p className="mt-1 text-sm text-ink-muted sm:text-base">{t("rate.lead")}</p>
        </header>
        <div className="mt-4 sm:mt-6">
          {games.length > 0 ? (
            // A new batch starts a new deck.
            <RateDeck key={games[0]?.id} games={games} total={total} handle={viewer.handle} />
          ) : (
            <EmptyState
              title={t("rate.emptyTitle")}
              body={t(skipped > 0 ? "rate.emptySkipped" : "rate.emptyBody")}
              action={
                <Link href="/games" className={buttonClass("primary")}>
                  {t("home.heroBrowse")}
                </Link>
              }
            />
          )}
        </div>
      </div>
    </PageTransition>
  );
}
