import { getReportAnswer } from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MarkInboxRead } from "@/components/layout/mark-inbox-read";
import Link from "@/components/ui/link";
import { PageTransition } from "@/components/ui/transitions";
import { describeAnswer } from "@/lib/decisions";
import { formatDate } from "@/lib/format";
import { t } from "@/lib/i18n";
import { requireViewer } from "@/lib/session";
import { socialAvailable } from "@/lib/social-availability";
import { markInboxReadAction } from "../../actions";

export const metadata: Metadata = { title: t("reportAnswer.title"), robots: { index: false } };

const linkClass = "font-semibold text-signal-text underline hover:no-underline";

/** What moderators decided about something the player reported, and what to do if they disagree. */
export default async function ReportAnswerPage({ params }: { params: Promise<{ id: string }> }) {
  if (!socialAvailable()) notFound();
  const { id } = await params;
  const viewer = await requireViewer(`/notifications/reports/${id}`);
  const answer = await getReportAnswer(getDb(), viewer.id, id);
  if (!answer) notFound();
  const { outcome, subject, path } = answer;
  const gone = outcome === "hidden";
  const means = gone && subject === "profile" ? "meansReset" : (`means.${outcome}` as const);

  return (
    <PageTransition>
      <article className="mx-auto max-w-2xl space-y-8">
        <header className="space-y-3">
          <p>
            <Link href="/notifications" className="text-sm font-semibold text-signal-text">
              ← {t("inbox.title")}
            </Link>
          </p>
          <h1 className="font-display text-3xl font-bold">{t("reportAnswer.title")}</h1>
          <p className="text-lg break-words">{describeAnswer(answer)}</p>
          <p className="font-mono text-xs text-ink-muted">{formatDate(answer.createdAt)}</p>
        </header>
        <p>{t(`reportAnswer.${means}`)}</p>
        <p className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
          {gone && subject !== "profile" ? null : (
            <Link href={path} className={linkClass}>
              {t("reportAnswer.seeIt")}
            </Link>
          )}
          <Link href="/guidelines" className={linkClass}>
            {t("decision.rules")}
          </Link>
        </p>
        {gone ? null : (
          <section aria-labelledby="disagree-title">
            <h2 id="disagree-title" className="font-display text-xl font-bold">
              {t("decision.appealTitle")}
            </h2>
            <p className="text-ink-muted">{t("reportAnswer.disagree")}</p>
          </section>
        )}
      </article>
      <MarkInboxRead shown={{ answers: [answer.id] }} action={markInboxReadAction} />
    </PageTransition>
  );
}
