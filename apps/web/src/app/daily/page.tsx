import {
  dailyFriendsToday,
  dailyLeaderboards,
  getDailyRecord,
  getDailyReminder,
  getDailyState,
} from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DailyFriends } from "@/components/daily/daily-friends";
import { PlayerDaily } from "@/components/daily/player-daily";
import { VisitorDaily } from "@/components/daily/visitor-daily";
import { TimeZoneSync } from "@/components/profile/time-zone-sync";
import Link from "@/components/ui/link";
import { buttonClass } from "@/components/ui/primitives";
import { PageTransition } from "@/components/ui/transitions";
import { dailyAvailable } from "@/lib/daily-availability";
import { formatMonth } from "@/lib/format";
import { t } from "@/lib/i18n";
import { dailyReminderAvailable } from "@/lib/push";
import { firstValues } from "@/lib/search-params";
import { getViewer } from "@/lib/session";
import { socialAvailable } from "@/lib/social-availability";
import { moveDailyReminderAction } from "../settings/daily-actions";
import { resetDailyProgressAction } from "./actions";
import { selectedDailyDay } from "./day";
import "./daily.css";

export const metadata: Metadata = {
  title: t("daily.title"),
  description: t("daily.description"),
  alternates: { canonical: "/daily" },
};
export const dynamic = "force-dynamic";

function dateHref(day: string, delta: number) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + delta);
  return `/daily?date=${date.toISOString().slice(0, 10)}`;
}

/**
 * What anyone without an account gets: a copy that all visitors share for a day (VISITOR_PAGES in
 * next.config.ts), so the puzzle isn't in it: the browser asks for the one of its day.
 */
function VisitorPage({ date }: { date?: string }) {
  return (
    <PageTransition>
      <div className="mx-auto max-w-2xl space-y-8">
        <header className="space-y-2">
          <h1 className="text-4xl font-bold">{t("daily.title")}</h1>
          <p className="text-ink-muted">{t("daily.visitorIntro")}</p>
        </header>
        <VisitorDaily date={date} />
        <section
          aria-labelledby="daily-pitch"
          className="notch border border-line bg-surface px-6 py-8 sm:px-10"
        >
          <h2 id="daily-pitch" className="text-2xl font-bold">
            {t("daily.pitchTitle")}
          </h2>
          <p className="mt-2 text-ink-muted">{t("daily.pitchBody")}</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link href="/sign-up?next=/daily" className={buttonClass("primary")}>
              {t("home.pitchCta")}
            </Link>
            <Link href="/sign-in?next=/daily" className={buttonClass("secondary")}>
              {t("home.pitchSignIn")}
            </Link>
          </div>
        </section>
      </div>
    </PageTransition>
  );
}

export default async function DailyPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string }>;
}) {
  if (!dailyAvailable()) notFound();
  const { date } = firstValues(await searchParams);
  const day = selectedDailyDay(date);
  const viewer = await getViewer();
  if (!viewer) return <VisitorPage date={date && day === date ? date : undefined} />;
  const db = getDb();
  const [puzzle, record, boards, reminder] = await Promise.all([
    getDailyState(db, viewer.id, day),
    getDailyRecord(db, viewer.id, day),
    dailyLeaderboards(db, viewer.id, day, { safety: socialAvailable() }),
    dailyReminderAvailable() ? getDailyReminder(db, viewer.id) : null,
  ]);
  // After the puzzle: the first visit of the day is what creates it.
  const friends = await dailyFriendsToday(db, viewer.id, day, { safety: socialAvailable() });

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
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <span className="font-semibold">{t("daily.devDate")}</span>
              <Link className="text-signal-text underline" href={dateHref(day, -1)}>
                {t("daily.previous")}
              </Link>
              <Link className="text-signal-text underline" href={dateHref(day, 1)}>
                {t("daily.next")}
              </Link>
              <Link className="text-signal-text underline" href="/daily">
                {t("daily.today")}
              </Link>
              <form action={resetDailyProgressAction}>
                <button type="submit" className="text-signal-text underline">
                  {t("daily.resetProgress")}
                </button>
              </form>
            </div>
          ) : null}
        </header>

        <PlayerDaily key={day} puzzle={puzzle} streak={record.streak} me={viewer.handle} />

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
