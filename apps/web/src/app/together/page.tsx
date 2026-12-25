import { countGamesToPlay, listCompanions } from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import { Avatar } from "@/components/profile/avatar";
import { AddYourGames } from "@/components/together/add-your-games";
import { EmptyState } from "@/components/ui/empty-state";
import Link from "@/components/ui/link";
import { buttonClass } from "@/components/ui/primitives";
import { ShareButton } from "@/components/ui/share-button";
import { PageTransition } from "@/components/ui/transitions";
import { t, tn } from "@/lib/i18n";
import { requireViewer } from "@/lib/session";
import { socialAvailable } from "@/lib/social-availability";
import { togetherPath } from "@/lib/together";

export const metadata: Metadata = {
  title: t("together.title"),
  description: t("together.description"),
  robots: { index: false },
};

/** Who to play with: the people the player follows, by how many games they could play together. */
export default async function PickCompanionsPage() {
  const viewer = await requireViewer("/together");
  const db = getDb();
  const [people, counts] = await Promise.all([
    listCompanions(db, viewer.id, { limit: 60, safety: socialAvailable() }),
    countGamesToPlay(db, [viewer.id]),
  ]);
  return (
    <PageTransition>
      <div className="space-y-8 sm:space-y-10">
        <header>
          <h1 className="text-3xl font-bold sm:text-4xl">{t("together.title")}</h1>
          <p className="mt-2 max-w-2xl text-ink-muted">{t("together.lead")}</p>
        </header>

        {counts.get(viewer.id) ? null : <AddYourGames />}

        {people.length === 0 ? (
          <EmptyState
            title={t("together.chooserEmptyTitle")}
            body={t("together.chooserEmptyBody")}
            action={
              <Link href="/people" className={buttonClass("primary")}>
                {t("people.homeLink")}
              </Link>
            }
          />
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {people.map((person) => (
              <li key={person.id}>
                <Link
                  href={togetherPath([person.handle])}
                  className="flex h-full items-center gap-3 border border-line bg-surface/80 p-3 transition hover:-translate-y-0.5 hover:border-ink-muted/50"
                >
                  <Avatar user={person} size={48} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-display font-bold">{person.name}</span>
                    <span className="block text-sm text-ink-muted">
                      {person.games > 0
                        ? tn("together.inCommon", person.games)
                        : t("together.inCommonNone")}
                    </span>
                  </span>
                  <span aria-hidden="true" className="text-lg text-signal-text">
                    →
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}

        <section className="notch flex flex-col gap-4 border border-line bg-surface/90 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div>
            <h2 className="text-xl font-bold">{t("together.linkTitle")}</h2>
            <p className="mt-1 max-w-xl text-ink-muted">{t("together.linkBody")}</p>
          </div>
          <div className="shrink-0">
            <ShareButton
              path={togetherPath([viewer.handle])}
              text={t("together.shareText")}
              label={t("together.share")}
            />
          </div>
        </section>
      </div>
    </PageTransition>
  );
}
