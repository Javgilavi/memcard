import { isPickerMood, MAX_SKIPPED, PICKER_MOOD_NAMES, pickNextGame } from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import { z } from "zod";
import { GameCard } from "@/components/game/game-card";
import { EmptyState } from "@/components/ui/empty-state";
import Link from "@/components/ui/link";
import { buttonClass } from "@/components/ui/primitives";
import { TabNav } from "@/components/ui/tab-nav";
import { PageTransition } from "@/components/ui/transitions";
import { t } from "@/lib/i18n";
import { firstValues } from "@/lib/search-params";
import { requireViewer } from "@/lib/session";
import { startPlayingAction } from "./actions";
import { PlayItForm } from "./play-it-form";

export const metadata: Metadata = { title: t("picker.title"), robots: { index: false } };

type Props = { searchParams: Promise<{ mood?: string; skip?: string }> };

const uuid = z.uuid();

/** "What should I play next?": one game from the queue, picked for the player, with a reroll. */
export default async function PlayNextPage({ searchParams }: Props) {
  const viewer = await requireViewer("/next");
  const query = firstValues(await searchParams);
  const mood = isPickerMood(query.mood) ? query.mood : undefined;
  const skip = (query.skip ?? "")
    .split(",")
    .filter((id) => uuid.safeParse(id).success)
    .slice(-MAX_SKIPPED);
  const { game, left, total } = await pickNextGame(getDb(), viewer.id, { mood, skip });

  const href = (next: { mood?: string; skip?: string[] }) => {
    const params = new URLSearchParams();
    const m = "mood" in next ? next.mood : mood;
    if (m) params.set("mood", m);
    if (next.skip?.length) params.set("skip", next.skip.join(","));
    const qs = params.toString();
    return qs ? `/next?${qs}` : "/next";
  };

  return (
    <PageTransition>
      <div className="mx-auto max-w-2xl space-y-6">
        <div>
          <h1 className="font-display text-3xl font-bold">{t("picker.title")}</h1>
          <p className="mt-1 text-ink-muted">{t("picker.intro")}</p>
        </div>
        <TabNav
          label={t("picker.moods")}
          variant="pill"
          items={[
            { href: href({ mood: undefined }), label: t("picker.anyMood"), active: !mood },
            ...PICKER_MOOD_NAMES.map((m) => ({
              href: href({ mood: m }),
              label: t(`picker.mood.${m}`),
              active: m === mood,
            })),
          ]}
        />

        {total === 0 ? (
          <EmptyState
            title={t("picker.emptyTitle")}
            body={t("picker.emptyBody")}
            action={
              <Link href="/games" className={buttonClass("secondary")}>
                {t("home.heroBrowse")}
              </Link>
            }
          />
        ) : !game ? (
          <EmptyState
            title={skip.length ? t("picker.seenAllTitle") : t("picker.noneInMoodTitle")}
            body={skip.length ? t("picker.seenAllBody") : t("picker.noneInMoodBody")}
            action={
              <Link
                href={skip.length ? href({ skip: [] }) : href({ mood: undefined })}
                className={buttonClass("secondary")}
              >
                {skip.length ? t("picker.startOver") : t("picker.anyMood")}
              </Link>
            }
          />
        ) : (
          <section
            aria-labelledby="picked-title"
            className="notch flex flex-col items-center gap-6 border border-line bg-surface p-6 sm:flex-row sm:items-start"
          >
            <GameCard game={game} eager />
            <div className="min-w-0 flex-1 space-y-3 text-center sm:text-left">
              <p className="font-mono text-xs tracking-widest text-signal-text uppercase">
                {game.status === "paused" ? t("picker.pickUpAgain") : t("picker.fromYourQueue")}
              </p>
              {/* Announced on a reroll: only the search params change, so there's no new page title. */}
              <div aria-live="polite" className="space-y-3">
                <h2 id="picked-title" className="font-game text-3xl font-semibold break-words">
                  {game.title}
                </h2>
                <p className="text-sm text-ink-muted">
                  {left === 1 ? t("picker.lastOne") : t("picker.outOf", { count: left })}
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-2 pt-2 sm:justify-start">
                <PlayItForm action={startPlayingAction.bind(null, game.id)} />
                {left > 1 ? (
                  <Link
                    href={href({ skip: [...skip, game.id] })}
                    scroll={false}
                    className={buttonClass("secondary")}
                  >
                    {t("picker.another")}
                  </Link>
                ) : null}
              </div>
            </div>
          </section>
        )}

        <p className="text-center text-sm text-ink-muted">
          {t("picker.withFriends")}{" "}
          <Link
            href="/together"
            className="inline-flex min-h-6 items-center font-semibold text-signal-text hover:underline"
          >
            {t("picker.withFriendsLink")} →
          </Link>
        </p>
      </div>
    </PageTransition>
  );
}
