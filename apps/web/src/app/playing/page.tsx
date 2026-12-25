import { listConnectedAccounts, listGamesToLog } from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PlayingNow } from "@/components/playing/playing-now";
import { StartList } from "@/components/playing/start-list";
import { PageTransition } from "@/components/ui/transitions";
import { t } from "@/lib/i18n";
import { timerAvailable, viewerTimer } from "@/lib/play-timer";
import { requireViewer } from "@/lib/session";

export const metadata: Metadata = { title: t("playing.title"), robots: { index: false } };

/** "I'm playing now": the clock of the game they started, or which one to start it on. */
export default async function PlayingPage() {
  const viewer = await requireViewer("/playing");
  if (!timerAvailable()) notFound();
  const timer = await viewerTimer();
  const [games, accounts] = timer
    ? [[], []]
    : await Promise.all([
        listGamesToLog(getDb(), viewer.id, 24),
        listConnectedAccounts(getDb(), viewer.id),
      ]);
  return (
    <PageTransition>
      <PlayingNow
        timer={
          timer && {
            game: timer.game,
            since: timer.startedAt.getTime(),
            forgotten: timer.forgotten,
            shared: timer.shared,
          }
        }
        now={Date.now()}
      >
        <div className="mx-auto max-w-3xl">
          <p className="font-mono text-xs tracking-widest text-signal-text uppercase">
            {t("playing.title")}
          </p>
          <h1 className="mt-1 text-3xl font-bold sm:text-4xl">{t("playing.emptyTitle")}</h1>
          <p className="mt-2 text-ink-muted">{t("playing.lead")}</p>
          {accounts.length > 0 ? (
            <p className="mt-2 text-sm text-ink-muted">{t("playing.tracked")}</p>
          ) : null}
          <StartList games={games.filter((game) => !game.tracked).slice(0, 12)} />
        </div>
      </PlayingNow>
    </PageTransition>
  );
}
