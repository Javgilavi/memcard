import { listByStatus, listPopularGames, listRecentReviews } from "@memcard/core";
import { getDb } from "@memcard/db";
import Link from "next/link";
import { Cover, CoverGrid } from "@/components/cover";
import { ReviewCard } from "@/components/review-card";
import { buttonClass, SectionTitle } from "@/components/ui";
import { t } from "@/lib/i18n";
import { getViewer } from "@/lib/session";

export default async function HomePage() {
  const db = getDb();
  const viewer = await getViewer();
  const [popular, reviews, playing] = await Promise.all([
    listPopularGames(db, 12),
    listRecentReviews(db, 6),
    viewer ? listByStatus(db, viewer.id, "playing", { limit: 6 }) : Promise.resolve([]),
  ]);

  return (
    <div className="space-y-12">
      {viewer ? (
        <section>
          <SectionTitle>{t("home.nowPlaying")}</SectionTitle>
          {playing.length === 0 ? (
            <p className="text-ink-muted">{t("home.nowPlayingEmpty")}</p>
          ) : (
            <ul className="flex gap-3 overflow-x-auto pb-2">
              {playing.map((g) => (
                <li key={g.id}>
                  <Cover game={g} />
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : (
        <section className="notch border border-line bg-surface px-6 py-10 sm:px-10">
          <h1 className="max-w-xl text-4xl font-bold sm:text-5xl">{t("home.heroTitle")}</h1>
          <p className="mt-4 max-w-xl text-lg text-ink-muted">{t("home.heroBody")}</p>
          <Link href="/sign-up" className={buttonClass("primary", "mt-6")}>
            {t("home.heroCta")}
          </Link>
        </section>
      )}

      <section>
        <SectionTitle>{t("home.popular")}</SectionTitle>
        <CoverGrid games={popular} />
      </section>

      {reviews.length > 0 ? (
        <section>
          <SectionTitle>{t("home.recentReviews")}</SectionTitle>
          <ul className="grid gap-4 md:grid-cols-2">
            {reviews.map((r) => (
              <li key={r.saveId}>
                <ReviewCard review={r} showGame />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
