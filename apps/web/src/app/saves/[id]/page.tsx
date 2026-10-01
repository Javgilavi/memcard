import { getSave } from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { z } from "zod";
import { GameCard } from "@/components/game/game-card";
import { RatingBlocks } from "@/components/game/rating-blocks";
import { Avatar } from "@/components/profile/avatar";
import { SessionForm } from "@/components/save/session-form";
import { Spoiler } from "@/components/save/spoiler";
import { ConfirmButton } from "@/components/ui/confirm-button";
import { EmptyState } from "@/components/ui/empty-state";
import { buttonClass, Mono, SectionTitle } from "@/components/ui/primitives";
import { PageTransition } from "@/components/ui/transitions";
import { formatDate, formatMinutes } from "@/lib/format";
import { t } from "@/lib/i18n";
import { getViewer } from "@/lib/session";
import { addSessionAction, deleteSaveAction, deleteSessionAction } from "./actions";

type Props = { params: Promise<{ id: string }> };

const loadSave = cache(async (id: string) =>
  z.uuid().safeParse(id).success ? getSave(getDb(), id) : null,
);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const save = await loadSave((await params).id);
  return save ? { title: `${save.author.name} on ${save.game.title}` } : {};
}

export default async function SavePage({ params }: Props) {
  const { id } = await params;
  const save = await loadSave(id);
  if (!save) notFound();
  const viewer = await getViewer();
  const isOwner = viewer?.id === save.author.id;

  return (
    <PageTransition>
      <article className="space-y-8">
        <header className="flex gap-5">
          <GameCard game={save.game} eager />
          <div className="min-w-0 space-y-2">
            <p className="text-sm text-ink-muted">
              <Link
                href={`/u/${save.author.handle}`}
                className="inline-flex items-center gap-2 font-semibold text-ink hover:text-signal-text"
              >
                <Avatar user={save.author} size={24} />
                {save.author.name}
              </Link>{" "}
              {t("save.on")}
            </p>
            <h1 className="font-game text-3xl font-semibold sm:text-4xl">
              <Link href={`/games/${save.game.slug}`} className="hover:text-signal-text">
                {save.game.title}
              </Link>
            </h1>
            <RatingBlocks rating={save.rating} />
            <p className="flex flex-wrap gap-x-4 gap-y-1">
              {save.startedOn ? (
                <Mono>{`${t("save.startedOn")} ${formatDate(save.startedOn, "short")}`}</Mono>
              ) : null}
              {save.finishedOn ? (
                <Mono>{`${t("save.finishedOn")} ${formatDate(save.finishedOn, "short")}`}</Mono>
              ) : null}
              {save.platform ? <Mono>{save.platform}</Mono> : null}
              {save.isReplay ? <Mono>{t("save.replayBadge")}</Mono> : null}
            </p>
            {isOwner ? (
              <div className="flex gap-2 pt-2">
                <Link
                  href={`/saves/${save.id}/edit`}
                  className={buttonClass("secondary", "px-3 py-1.5")}
                >
                  {t("save.edit")}
                </Link>
                <form action={deleteSaveAction.bind(null, save.id)}>
                  <ConfirmButton
                    message={t("save.deleteConfirm")}
                    className={buttonClass("danger", "px-3 py-1.5")}
                  >
                    {t("save.delete")}
                  </ConfirmButton>
                </form>
              </div>
            ) : null}
          </div>
        </header>

        {save.review ? (
          <section className="prose-review border-l-4 border-signal pl-4">
            <Spoiler hidden={save.review.hasSpoilers && !isOwner}>{save.review.body}</Spoiler>
          </section>
        ) : null}

        <section>
          <SectionTitle>{t("save.sessions")}</SectionTitle>
          {isOwner ? (
            <div className="mb-4">
              <SessionForm action={addSessionAction.bind(null, save.id)} />
            </div>
          ) : null}
          {save.sessions.length === 0 ? (
            <EmptyState title={t("save.noSessionsTitle")} body={t("save.noSessions")} />
          ) : (
            <ol className="relative space-y-4 border-l border-line pl-6">
              {save.sessions.map((s) => (
                <li key={s.id} className="relative">
                  <span
                    className="absolute top-1.5 -left-[1.9rem] size-3 bg-signal"
                    aria-hidden="true"
                  />
                  <div className="flex items-baseline gap-3">
                    <Mono>{formatDate(s.playedOn, "short")}</Mono>
                    {s.minutes ? <Mono>{formatMinutes(s.minutes)}</Mono> : null}
                    {s.source !== "manual" ? (
                      <span className="rounded-full border border-line px-2 font-mono text-[11px] text-ink-muted">
                        {s.source === "steam" ? t("save.sourceSteam") : t("save.sourceRiot")}
                      </span>
                    ) : null}
                    {isOwner ? (
                      <form
                        action={deleteSessionAction.bind(null, s.id, save.id)}
                        className="ml-auto"
                      >
                        <button
                          type="submit"
                          className="text-xs text-ink-muted underline hover:text-signal-text"
                        >
                          {t("save.deleteSession")}
                        </button>
                      </form>
                    ) : null}
                  </div>
                  {s.note ? <p className="mt-1">{s.note}</p> : null}
                </li>
              ))}
            </ol>
          )}
        </section>
      </article>
    </PageTransition>
  );
}
