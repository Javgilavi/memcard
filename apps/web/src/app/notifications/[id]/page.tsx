import { type Decision, getDecision } from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MarkInboxRead } from "@/components/layout/mark-inbox-read";
import { AppealForm } from "@/components/moderation/appeal-form";
import { Words } from "@/components/moderation/row";
import Link from "@/components/ui/link";
import { PageTransition } from "@/components/ui/transitions";
import { describeDecision } from "@/lib/decisions";
import { formatDate, formatRelative } from "@/lib/format";
import { t } from "@/lib/i18n";
import { getViewerSuspension, requireViewer } from "@/lib/session";
import { socialAvailable } from "@/lib/social-availability";
import { appealAction, markInboxReadAction } from "../actions";

export const metadata: Metadata = { title: t("decision.title"), robots: { index: false } };

const linkClass = "font-semibold text-signal-text underline hover:no-underline";

/** What a decision changes for the player. */
function meaning({ subject }: Decision) {
  if (subject === "account") return t("decision.meansAccount");
  return t(subject === "profile" ? "decision.meansProfile" : "decision.meansHidden");
}

/** What taking it back changed. */
function undone({ subject, undoneAt }: Decision) {
  const date = formatDate(undoneAt);
  if (subject === "account") return t("decision.undoneAccount", { date });
  return t(subject === "profile" ? "decision.undoneProfile" : "decision.undoneHidden", { date });
}

/** How it stands, in a title and a sentence. */
function howItStands(decision: Decision): [title: string, body: string] {
  const { state, over, canAppeal, appealedAt, answeredAt } = decision;
  if (state === "undone") return [t("decision.undoneTitle"), undone(decision)];
  if (state === "replaced") return [t("decision.replacedTitle"), t("decision.replacedBody")];
  if (over)
    return [t("decision.overTitle"), t("decision.overBody", { date: formatDate(decision.until) })];
  if (state === "kept")
    return [t("decision.keptTitle"), t("decision.keptBody", { date: formatDate(answeredAt) })];
  if (appealedAt)
    return [
      t("decision.waitingTitle"),
      t("decision.waitingBody", { time: formatRelative(appealedAt) }),
    ];
  return [t("decision.appealTitle"), t(canAppeal ? "decision.appealHint" : "decision.goneBody")];
}

/** How it stands, with the appeal and its answer, and the form while it can still be appealed. */
function Standing({ decision, newer }: { decision: Decision; newer: string | null }) {
  const [title, body] = howItStands(decision);
  const { canAppeal } = decision;
  return (
    <section aria-labelledby="standing-title" className="space-y-4">
      <div>
        <h2 id="standing-title" className="font-display text-xl font-bold">
          {title}
        </h2>
        <p className="text-ink-muted">{body}</p>
      </div>
      {newer ? (
        <p>
          <Link href={`/notifications/${newer}`} className={linkClass}>
            {t("decision.newer")}
          </Link>
        </p>
      ) : null}
      {decision.answer ? <Words label={t("decision.answer")}>{decision.answer}</Words> : null}
      {decision.appeal ? <Words label={t("decision.yourAppeal")}>{decision.appeal}</Words> : null}
      {canAppeal ? <AppealForm action={appealAction.bind(null, decision.id)} /> : null}
    </section>
  );
}

/** One decision by the moderators about the player: what, why, what it changes, and their appeal. */
export default async function DecisionPage({ params }: { params: Promise<{ id: string }> }) {
  if (!socialAvailable()) notFound();
  const { id } = await params;
  const viewer = await requireViewer(`/notifications/${id}`);
  const decision = await getDecision(getDb(), viewer.id, id);
  if (!decision) notFound();
  const { subject, until, note, path } = decision;
  const stopped = decision.over || decision.state === "undone" || decision.state === "replaced";
  // A suspension that doesn't count any more, while another does.
  const current = stopped && subject === "account" ? await getViewerSuspension() : null;

  return (
    <PageTransition>
      <article className="mx-auto max-w-2xl space-y-8">
        <header className="space-y-3">
          <p>
            <Link href="/notifications" className="text-sm font-semibold text-signal-text">
              ← {t("inbox.title")}
            </Link>
          </p>
          <h1 className="font-display text-3xl font-bold">{t("decision.title")}</h1>
          <p className="text-lg break-words">{describeDecision(decision)}</p>
        </header>
        <dl className="grid gap-x-6 gap-y-2 border border-line bg-surface px-4 py-3 text-sm grid-cols-[auto_1fr]">
          <dt className="text-ink-muted">{t("decision.decided")}</dt>
          <dd>{formatDate(decision.createdAt)}</dd>
          {subject === "account" ? (
            <>
              <dt className="text-ink-muted">{t("decision.until")}</dt>
              <dd>{until ? formatDate(until) : t("decision.untilLifted")}</dd>
            </>
          ) : null}
          {note ? (
            <>
              <dt className="text-ink-muted">{t("decision.note")}</dt>
              <dd className="break-words whitespace-pre-line">{note}</dd>
            </>
          ) : null}
        </dl>
        {stopped ? null : <p>{meaning(decision)}</p>}
        <p className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
          {path ? (
            <Link href={path} className={linkClass}>
              {t("decision.seeIt")}
            </Link>
          ) : null}
          <Link href="/guidelines" className={linkClass}>
            {t("decision.rules")}
          </Link>
        </p>
        <Standing decision={decision} newer={current?.noticeId ?? null} />
      </article>
      <MarkInboxRead
        shown={{ own: [], community: [], notices: [decision.id] }}
        action={markInboxReadAction}
      />
    </PageTransition>
  );
}
