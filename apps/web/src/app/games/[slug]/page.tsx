import {
  formatAverage,
  getGameBySlug,
  getStatus,
  listGameReviews,
  listUserSavesForGame,
} from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { Cover } from "@/components/cover";
import { LogSaveDialog } from "@/components/log-save-dialog";
import { RatingBlocks, RatingHistogram } from "@/components/rating-blocks";
import { ReviewCard } from "@/components/review-card";
import { StatusSelect } from "@/components/status-select";
import { buttonClass, Mono, SectionTitle } from "@/components/ui";
import { formatDate, formatYear } from "@/lib/format";
import { t } from "@/lib/i18n";
import { getViewer } from "@/lib/session";
import { logSaveAction, setStatusAction } from "./actions";

type Props = { params: Promise<{ slug: string }> };

const loadGame = cache((slug: string) => getGameBySlug(getDb(), slug));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const game = await loadGame((await params).slug);
  if (!game) return {};
  return {
    title: `${game.title} (${formatYear(game.firstReleasedOn)})`,
    description: game.summary.slice(0, 200),
    openGraph: game.coverUrl ? { images: [game.coverUrl] } : undefined,
  };
}

export default async function GamePage({ params }: Props) {
  const { slug } = await params;
  const game = await loadGame(slug);
  if (!game) notFound();

  const db = getDb();
  const viewer = await getViewer();
  const [reviews, mySaves, myStatus] = await Promise.all([
    listGameReviews(db, game.id, 10),
    viewer ? listUserSavesForGame(db, viewer.id, game.id) : Promise.resolve([]),
    viewer ? getStatus(db, viewer.id, game.id) : Promise.resolve(null),
  ]);
  const stats = game.stats;
  const average = formatAverage(stats?.ratingAvg ?? null);

  return (
    <div className="grid gap-8 md:grid-cols-[12rem_1fr]">
      <aside className="space-y-4">
        <div className="mx-auto w-36 sm:w-44 md:w-full">
          <Cover game={game} size="fill" link={false} native />
        </div>
        {viewer ? (
          <div className="space-y-4 border border-line bg-surface p-4">
            <LogSaveDialog
              gameTitle={game.title}
              platforms={game.platforms}
              action={logSaveAction.bind(null, game.id)}
            />
            <StatusSelect
              current={myStatus}
              action={setStatusAction.bind(null, game.id, game.slug)}
            />
          </div>
        ) : (
          <Link
            href={`/sign-in?next=/games/${game.slug}`}
            className={buttonClass("secondary", "w-full")}
          >
            {t("game.signInToLog")}
          </Link>
        )}
      </aside>

      <div className="min-w-0 space-y-8">
        <header>
          <h1 className="text-4xl font-bold sm:text-5xl">{game.title}</h1>
          <p className="mt-2 text-ink-muted">
            {formatYear(game.firstReleasedOn)}
            {game.developers.length > 0 ? ` · ${game.developers.join(", ")}` : ""}
          </p>
        </header>

        <section className="flex flex-wrap items-end gap-6 border-y border-line py-4">
          <div>
            <div className="font-display text-4xl font-bold">{average ?? "–"}</div>
            <Mono>
              {stats?.ratingCount
                ? t("game.ratings", { count: stats.ratingCount })
                : t("game.noRatings")}
            </Mono>
          </div>
          {stats?.ratingCount ? <RatingHistogram histogram={stats.histogram} /> : null}
          <Mono className="ml-auto">{t("game.saves", { count: stats?.saveCount ?? 0 })}</Mono>
        </section>

        {game.summary ? <p className="prose-review">{game.summary}</p> : null}

        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
          {game.firstReleasedOn ? (
            <>
              <dt className="font-semibold">{t("game.released")}</dt>
              <dd>{formatDate(game.firstReleasedOn)}</dd>
            </>
          ) : null}
          {game.platforms.length > 0 ? (
            <>
              <dt className="font-semibold">{t("game.platforms")}</dt>
              <dd>{game.platforms.map((p) => p.name).join(", ")}</dd>
            </>
          ) : null}
          {game.genres.length > 0 ? (
            <>
              <dt className="font-semibold">{t("game.genres")}</dt>
              <dd>{game.genres.map((g) => g.name).join(", ")}</dd>
            </>
          ) : null}
          {game.publishers.length > 0 ? (
            <>
              <dt className="font-semibold">{t("game.publisher")}</dt>
              <dd>{game.publishers.join(", ")}</dd>
            </>
          ) : null}
        </dl>

        {mySaves.length > 0 ? (
          <section>
            <SectionTitle>{t("game.yourSaves")}</SectionTitle>
            <ul className="divide-y divide-line">
              {mySaves.map((s) => (
                <li key={s.id}>
                  <Link
                    href={`/saves/${s.id}`}
                    className="flex items-center gap-4 py-2 hover:bg-surface"
                  >
                    <Mono>{formatDate(s.finishedOn ?? s.startedOn, "short") || "—"}</Mono>
                    <RatingBlocks rating={s.rating} size="sm" />
                    {s.platform ? (
                      <span className="text-sm text-ink-muted">{s.platform}</span>
                    ) : null}
                    {s.isReplay ? <Mono>{t("save.replayBadge")}</Mono> : null}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <section>
          <SectionTitle>{t("game.reviews")}</SectionTitle>
          {reviews.length === 0 ? (
            <p className="text-ink-muted">{t("game.noReviews")}</p>
          ) : (
            <ul className="space-y-4">
              {reviews.map((r) => (
                <li key={r.saveId}>
                  <ReviewCard review={r} />
                </li>
              ))}
            </ul>
          )}
        </section>

        {game.related.length > 0 ? (
          <section>
            <SectionTitle>{t("game.related")}</SectionTitle>
            <ul className="flex gap-3">
              {game.related.map((g) => (
                <li key={g.id}>
                  <Cover game={g} />
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </div>
  );
}
