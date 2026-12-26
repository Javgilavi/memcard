import { FIRST_DAILY, listDailyResults, utcDay } from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BringGuesses } from "@/components/daily/bring-guesses";
import { DailyMonths } from "@/components/daily/daily-months";
import { VisitorMonths } from "@/components/daily/visitor-months";
import Link from "@/components/ui/link";
import { PageTransition } from "@/components/ui/transitions";
import { cachedDailies } from "@/lib/catalogue-cache";
import { dailyAvailable } from "@/lib/daily-availability";
import { formatDate } from "@/lib/format";
import { t } from "@/lib/i18n";
import { getViewer } from "@/lib/session";
import "../daily.css";

export const metadata: Metadata = {
  title: t("daily.past.title"),
  description: t("daily.past.description"),
  alternates: { canonical: "/daily/past" },
};

/** Every daily puzzle there has been, to play the ones that were missed. */
export default async function PastDailiesPage() {
  if (!dailyAvailable()) notFound();
  const viewer = await getViewer();
  const [days, results] = await Promise.all([
    cachedDailies(utcDay()),
    viewer ? listDailyResults(getDb(), viewer.id) : null,
  ]);
  const date = formatDate(FIRST_DAILY);
  return (
    <PageTransition>
      <div className="mx-auto max-w-2xl space-y-8">
        <header className="space-y-2">
          <p className="font-mono text-xs uppercase tracking-widest">
            <Link href="/daily" className="text-signal-text hover:underline">
              ← {t("daily.title")}
            </Link>
          </p>
          <h1 className="text-4xl font-bold">{t("daily.past.title")}</h1>
          <p className="text-ink-muted">
            {t(viewer ? "daily.past.intro" : "daily.past.visitorIntro", { date })}
          </p>
        </header>
        {results ? (
          <>
            <BringGuesses />
            <DailyMonths days={days} results={results} />
          </>
        ) : (
          <VisitorMonths days={days} />
        )}
      </div>
    </PageTransition>
  );
}
