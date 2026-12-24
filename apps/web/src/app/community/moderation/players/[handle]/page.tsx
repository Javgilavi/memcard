import { getPlayerRecord, isCommunityModerator, type PlayerRecord } from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DecisionFacts, lasts } from "@/components/moderation/decision-facts";
import { about } from "@/components/moderation/labels";
import { SuspendForm, TakeBackForm } from "@/components/moderation/moderator-forms";
import { Row, RowSection, Words } from "@/components/moderation/row";
import { Avatar } from "@/components/profile/avatar";
import Link from "@/components/ui/link";
import { SectionTitle } from "@/components/ui/primitives";
import { PageTransition } from "@/components/ui/transitions";
import { communityAvailable } from "@/lib/community-availability";
import { formatDate } from "@/lib/format";
import { t } from "@/lib/i18n";
import { requireViewer } from "@/lib/session";
import { suspendAction, undoDecisionAction } from "../../actions";

type Props = { params: Promise<{ handle: string }> };

export const metadata: Metadata = { title: t("moderation.record") };

function stateOf(decision: PlayerRecord["decisions"][number]) {
  if (decision.state === "undone") return t("moderation.state.undone");
  if (decision.state === "replaced") return t("moderation.state.replaced");
  if (decision.over) return t("moderation.state.over");
  if (decision.appealedAt && !decision.answeredAt) return t("moderation.state.waiting");
  if (!decision.inForce) return t("moderation.state.gone");
  return t(decision.state === "kept" ? "moderation.state.kept" : "moderation.state.decided");
}

/** What moderators decided about a player so far, and where they suspend the account or lift it. */
export default async function PlayerRecordPage({ params }: Props) {
  if (!communityAvailable()) notFound();
  const handle = decodeURIComponent((await params).handle);
  const viewer = await requireViewer(`/community/moderation/players/${encodeURIComponent(handle)}`);
  const db = getDb();
  if (!(await isCommunityModerator(db, viewer.id))) notFound();
  const record = await getPlayerRecord(db, viewer.id, handle);
  if (!record) notFound();
  const { player, decisions } = record;
  const suspension = decisions.find((d) => d.subject === "account" && d.inForce);
  const mine = player.id === viewer.id;

  return (
    <PageTransition>
      <div className="mx-auto max-w-3xl space-y-10">
        <header className="space-y-4">
          <p>
            <Link href="/community/moderation" className="text-sm font-semibold text-signal-text">
              ← {t("community.moderation")}
            </Link>
          </p>
          <div className="flex items-center gap-4">
            <Avatar user={player} size={56} />
            <div className="min-w-0">
              <h1 className="font-display text-3xl font-bold break-words">
                {t("moderation.recordOf", { handle: player.handle })}
              </h1>
              <p className="text-sm break-words text-ink-muted">
                {t("moderation.joined", {
                  name: player.name,
                  date: formatDate(player.createdAt, "short"),
                })}
                {" · "}
                <Link
                  href={`/u/${encodeURIComponent(player.handle)}`}
                  className="font-semibold text-signal-text underline hover:no-underline"
                >
                  {t("moderation.profileLink")}
                </Link>
              </p>
            </div>
          </div>
        </header>

        <section>
          <SectionTitle>
            {t(suspension ? "moderation.suspendAgain" : "moderation.suspendTitle")}
          </SectionTitle>
          {mine || player.isModerator ? (
            <p className="text-ink-muted">
              {t(mine ? "moderation.isYou" : "moderation.isModerator")}
            </p>
          ) : (
            <div className="space-y-4">
              {suspension ? (
                <p className="border-l-4 border-signal pl-4">
                  {t("moderation.suspendedNow", { until: lasts(suspension.until) })}
                </p>
              ) : null}
              <p className="text-sm text-ink-muted">{t("moderation.suspendHint")}</p>
              <SuspendForm action={suspendAction.bind(null, player.id)} handle={player.handle} />
            </div>
          )}
        </section>

        {decisions.length === 0 ? (
          <section>
            <SectionTitle>{t("moderation.recordTitle")}</SectionTitle>
            <p className="text-ink-muted">{t("moderation.recordEmpty")}</p>
          </section>
        ) : (
          <RowSection title={t("moderation.recordTitle")}>
            {decisions.map((decision) => (
              <Row
                key={decision.id}
                reason={decision.reason}
                what={about(decision.subject, player.handle, decision.title)}
                state={stateOf(decision)}
                actions={
                  decision.inForce && !mine ? (
                    <TakeBackForm action={undoDecisionAction.bind(null, decision.id)}>
                      {t(decision.subject === "account" ? "moderation.lift" : "moderation.undo")}
                    </TakeBackForm>
                  ) : null
                }
              >
                <DecisionFacts decision={decision} />
                {decision.appeal ? (
                  <Words label={t("moderation.theirSide")}>{decision.appeal}</Words>
                ) : null}
                {decision.answer ? (
                  <Words label={t("moderation.answered")}>{decision.answer}</Words>
                ) : null}
              </Row>
            ))}
          </RowSection>
        )}
      </div>
    </PageTransition>
  );
}
