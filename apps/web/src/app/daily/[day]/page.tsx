import {
  FIRST_DAILY,
  getDailyState,
  isValidDay,
  listDailyFriends,
  listDailyResults,
  utcDay,
} from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import type { ReactNode } from "react";
import { BringGuesses } from "@/components/daily/bring-guesses";
import { DailyFriends } from "@/components/daily/daily-friends";
import { DailyPitch } from "@/components/daily/daily-pitch";
import { PlayerDaily } from "@/components/daily/player-daily";
import { VisitorDaily } from "@/components/daily/visitor-daily";
import Link from "@/components/ui/link";
import { PageTransition } from "@/components/ui/transitions";
import { dailyAvailable } from "@/lib/daily-availability";
import { earlierDaily } from "@/lib/earlier-daily";
import { formatDate } from "@/lib/format";
import { t } from "@/lib/i18n";
import { MISSING } from "@/lib/missing";
import { getViewer } from "@/lib/session";
import { socialAvailable } from "@/lib/social-availability";
import { playableDay } from "../day";
import "../daily.css";

type Props = { params: Promise<{ day: string }> };

/** A day that could have a puzzle: whether it's out is another matter. */
const couldBe = (day: string) => isValidDay(day) && day >= FIRST_DAILY;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { day } = await params;
  if (!couldBe(day)) return MISSING;
  return {
    title: t("daily.past.dayTitle", { date: formatDate(day) }),
    description: t("daily.description"),
    alternates: { canonical: `/daily/${day}` },
    // The puzzle isn't in the page, so there's nothing to find in it.
    robots: { index: false },
  };
}

function DayPage({ day, rules, children }: { day: string; rules: string; children: ReactNode }) {
  return (
    <PageTransition>
      <div className="mx-auto max-w-2xl space-y-8">
        <header className="space-y-2">
          <p className="font-mono text-xs uppercase tracking-widest">
            <Link href="/daily/past" className="text-signal-text hover:underline">
              ← {t("daily.past.title")}
            </Link>
          </p>
          <h1 className="text-4xl font-bold [text-wrap:balance]">
            {t("daily.past.dayTitle", { date: formatDate(day) })}
          </h1>
          <p className="text-ink-muted">{rules}</p>
        </header>
        {children}
      </div>
    </PageTransition>
  );
}

/** The puzzle of an earlier day, to play it for the fun of it. */
export default async function PastDailyPage({ params }: Props) {
  const { day } = await params;
  if (!dailyAvailable() || !couldBe(day)) notFound();
  const viewer = await getViewer();
  if (!viewer) {
    // All visitors share a copy of this page (VISITOR_PAGES in next.config.ts), so it's the same
    // whenever it's made: before the day, on it, or after. The browser finds out which.
    return (
      <DayPage day={day} rules={t("daily.past.visitorRules")}>
        <VisitorDaily past={{ day, first: FIRST_DAILY }} />
        <DailyPitch />
      </DayPage>
    );
  }
  if (day === utcDay()) redirect("/daily");
  if (!playableDay(day)) notFound();
  const db = getDb();
  const [puzzle, results] = await Promise.all([
    getDailyState(db, viewer.id, day),
    listDailyResults(db, viewer.id),
  ]);
  const friends = await listDailyFriends(db, viewer.id, day, { safety: socialAvailable() });
  return (
    <DayPage
      day={day}
      rules={
        puzzle.points > 0
          ? t("daily.past.onItsDay", { points: puzzle.points })
          : t("daily.past.rules")
      }
    >
      <BringGuesses />
      <PlayerDaily
        key={day}
        puzzle={puzzle}
        me={viewer.handle}
        past={{ another: earlierDaily(day, FIRST_DAILY, results) }}
      />
      {friends.length > 0 ? (
        <DailyFriends friends={friends} finished={puzzle.finished} past />
      ) : null}
    </DayPage>
  );
}
