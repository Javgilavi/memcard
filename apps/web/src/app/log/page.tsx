import { getGamesByIds, listGamesToLog, playRhythm, utcDay } from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import { z } from "zod";
import { QuickLog } from "@/components/save/quick-log";
import { PageTransition } from "@/components/ui/transitions";
import { formatMinutes } from "@/lib/format";
import { t } from "@/lib/i18n";
import { timerAvailable, viewerTimer } from "@/lib/play-timer";
import { firstValues } from "@/lib/search-params";
import { requireViewer } from "@/lib/session";

export const metadata: Metadata = { title: t("log.metaTitle"), robots: { index: false } };

/** Log a play session in two taps: pick the game, say how long. */
export default async function LogPage({
  searchParams,
}: {
  searchParams: Promise<{ game?: string }>;
}) {
  const viewer = await requireViewer("/log");
  // ?game=<id> (the "+ Session" buttons) opens with that game picked.
  const { game } = firstValues(await searchParams);
  const wanted = z.uuid().safeParse(game).success ? (game as string) : null;
  const [games, [initial], rhythm, timer] = await Promise.all([
    listGamesToLog(getDb(), viewer.id),
    wanted ? getGamesByIds(getDb(), [wanted]) : Promise.resolve([]),
    playRhythm(getDb(), viewer.id, utcDay()),
    viewerTimer(),
  ]);
  return (
    <PageTransition>
      <div className="mx-auto max-w-3xl">
        <p className="font-mono text-xs tracking-widest text-signal-text uppercase">
          {t("log.eyebrow")}
        </p>
        <h1 className="mt-1 text-3xl font-bold sm:text-4xl">{t("log.title")}</h1>
        <p className="mt-2 text-ink-muted">{t("log.body")}</p>
        {rhythm.weekSessions > 0 ? (
          <dl className="mt-4 flex flex-wrap gap-2 font-mono text-sm">
            <div className="flex items-baseline gap-1.5 border border-line bg-surface px-3 py-1.5">
              <dt className="sr-only">{t("log.streakLabel")}</dt>
              <dd className={rhythm.streak > 1 ? "streak-on text-signal-text" : ""}>
                {rhythm.streak === 0
                  ? t("log.streakNone")
                  : rhythm.streak === 1
                    ? t("log.streakOne")
                    : t("log.streak", { days: rhythm.streak })}
              </dd>
            </div>
            <div className="flex items-baseline gap-1.5 border border-line bg-surface px-3 py-1.5">
              <dt className="sr-only">{t("log.weekLabel")}</dt>
              <dd>
                {t(rhythm.weekSessions === 1 ? "log.weekOne" : "log.week", {
                  time: formatMinutes(rhythm.weekMinutes) || "0h",
                  sessions: rhythm.weekSessions,
                })}
              </dd>
            </div>
          </dl>
        ) : null}
        <QuickLog
          games={games}
          initial={initial ?? null}
          handle={viewer.handle}
          canStart={timerAvailable() && !timer}
        />
      </div>
    </PageTransition>
  );
}
