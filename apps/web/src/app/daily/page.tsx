import {
  dailyLeaderboards,
  getDailyRecord,
  getDailyReminder,
  getDailyState,
  listDailyFriends,
  utcDay,
} from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BringGuesses } from "@/components/daily/bring-guesses";
import { DailyFriends } from "@/components/daily/daily-friends";
import { DailyPitch } from "@/components/daily/daily-pitch";
import { PlayerDaily } from "@/components/daily/player-daily";
import { VisitorDaily } from "@/components/daily/visitor-daily";
import { TimeZoneSync } from "@/components/profile/time-zone-sync";
import { ActionForm } from "@/components/ui/action-form";
import Link from "@/components/ui/link";
import { PageTransition } from "@/components/ui/transitions";
import { dailyAvailable } from "@/lib/daily-availability";
import { formatMonth } from "@/lib/format";
import { t } from "@/lib/i18n";
import { dailyReminderAvailable } from "@/lib/push";
import { getViewer } from "@/lib/session";
import { socialAvailable } from "@/lib/social-availability";
import { moveDailyReminderAction } from "../settings/daily-actions";
import { resetDailyProgressAction } from "./actions";
import "./daily.css";

export const metadata: Metadata = {
  title: t("daily.title"),
  description: t("daily.description"),
  alternates: { canonical: "/daily" },
};
export const dynamic = "force-dynamic";

/** The way to the puzzles of the days before. */
function PastPuzzles() {
  return (
    <p className="text-center text-sm text-ink-muted">
      {t("daily.past.missed")}{" "}
      <Link href="/daily/past" className="font-semibold text-signal-text hover:underline">
        {t("daily.past.all")} →
      </Link>
    </p>
  );
}

/**
 * What anyone without an account gets: a copy that all visitors share for a day (VISITOR_PAGES in
 * next.config.ts), so the puzzle isn't in it: the browser asks for the one of its day.
 */
function VisitorPage() {
  return (
    <PageTransition>
      <div className="mx-auto max-w-2xl space-y-8">
        <header className="space-y-2">
          <h1 className="text-4xl font-bold">{t("daily.title")}</h1>
          <p className="text-ink-muted">{t("daily.visitorIntro")}</p>
        </header>
        <VisitorDaily />
        <PastPuzzles />
        <DailyPitch />
      </div>
    </PageTransition>
  );
}

export default async function DailyPage() {
  if (!dailyAvailable()) notFound();
  const viewer = await getViewer();
  if (!viewer) return <VisitorPage />;
  const day = utcDay();
  const db = getDb();
  const [puzzle, record, boards, reminder] = await Promise.all([
    getDailyState(db, viewer.id, day),
    getDailyRecord(db, viewer.id, day),
    dailyLeaderboards(db, viewer.id, day, { safety: socialAvailable() }),
    dailyReminderAvailable() ? getDailyReminder(db, viewer.id) : null,
  ]);
  // After the puzzle: the first visit of the day is what creates it.
  const friends = await listDailyFriends(db, viewer.id, day, { safety: socialAvailable() });

  return (
    <PageTransition>
      <div className="mx-auto max-w-2xl space-y-8">
        <header className="space-y-2">
          <p className="font-mono text-xs uppercase tracking-widest text-signal-text">
            {day} · UTC
          </p>
          <h1 className="text-4xl font-bold">{t("daily.title")}</h1>
          <p className="text-ink-muted">{t("daily.intro")}</p>
          {process.env.NODE_ENV === "development" ? (
            <ActionForm action={resetDailyProgressAction}>
              <button type="submit" className="text-sm text-signal-text underline">
                {t("daily.resetProgress")}
              </button>
            </ActionForm>
          ) : null}
        </header>

        <BringGuesses />
        <PlayerDaily key={day} puzzle={puzzle} streak={record.streak} me={viewer.handle} />
        <PastPuzzles />

        {record.played > 0 ? (
          <section
            className="rounded-xl border border-line bg-surface p-5"
            aria-labelledby="daily-record"
          >
            <h2 id="daily-record" className="mb-4 text-xl font-bold">
              {t("daily.record")}
            </h2>
            <dl className="grid grid-cols-4 gap-px overflow-hidden rounded-sm border border-line bg-line">
              {(["played", "solved", "streak", "best"] as const).map((key) => (
                <div key={key} className="flex flex-col bg-surface px-1 py-2 text-center sm:px-3">
                  <dd className="font-display text-2xl font-bold">{record[key]}</dd>
                  <dt className="order-last text-[11px] leading-tight text-ink-muted sm:text-xs">
                    {t(`daily.recordOf.${key}`)}
                  </dt>
                </div>
              ))}
            </dl>
          </section>
        ) : null}

        {/* For those who come back, once they've finished: whatever of it they don't have yet. */}
        {puzzle.finished && record.played > 1 ? (
          <p
            className={`flex flex-wrap justify-center gap-x-5 gap-y-2 text-sm text-ink-muted ${reminder ? "in-app:hidden" : ""}`}
          >
            {t("daily.forTomorrow")}
            {reminder || !dailyReminderAvailable() ? null : (
              <Link
                href="/settings/notifications#daily"
                className="font-semibold text-signal-text hover:underline"
              >
                {t("daily.reminder.offer")}
              </Link>
            )}
            <Link
              href="/install"
              className="font-semibold text-signal-text hover:underline in-app:hidden"
            >
              {t("install.title")}
            </Link>
          </p>
        ) : null}
        {reminder ? (
          <TimeZoneSync known={[reminder.timeZone]} remember={moveDailyReminderAction} />
        ) : null}

        <DailyFriends friends={friends} finished={puzzle.finished} />

        <section className="grid gap-6 sm:grid-cols-2">
          {(
            [
              [t("daily.followingBoard"), boards.following],
              [t("daily.globalBoard"), boards.global],
            ] as const
          ).map(([title, rows]) => (
            <div key={title} className="rounded-xl border border-line bg-surface p-5">
              <h2 className="mb-1 text-xl font-bold">{title}</h2>
              <p className="mb-4 text-xs text-ink-muted">{formatMonth(boards.month)}</p>
              {rows.length === 0 ? (
                <p className="text-sm text-ink-muted">{t("daily.emptyBoard")}</p>
              ) : (
                <ol className="space-y-2">
                  {rows.map((row, index) => (
                    <li key={row.id} className="flex items-center justify-between gap-2 text-sm">
                      <Link href={`/u/${row.handle}`} className="truncate hover:underline">
                        {index + 1}. {row.name}
                        {row.id === viewer.id ? ` (${t("daily.you")})` : ""}
                      </Link>
                      <strong className="shrink-0">
                        {row.points} {t("daily.pointsShort")}
                      </strong>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          ))}
        </section>
      </div>
    </PageTransition>
  );
}
