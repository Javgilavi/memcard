import { getSave } from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { z } from "zod";
import { ConfirmButton } from "@/components/confirm-button";
import { Cover } from "@/components/cover";
import { RatingBlocks } from "@/components/rating-blocks";
import { SessionForm } from "@/components/session-form";
import { Spoiler } from "@/components/spoiler";
import { buttonClass, Mono, SectionTitle } from "@/components/ui";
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
    <article className="space-y-8">
      <header className="flex gap-5">
        <Cover game={save.game} />
        <div className="min-w-0 space-y-2">
          <p className="text-sm text-ink-muted">
            <Link
              href={`/u/${save.author.handle}`}
              className="font-semibold text-ink hover:text-signal-text"
            >
              {save.author.name}
            </Link>{" "}
            {t("save.on")}
          </p>
          <h1 className="text-3xl font-bold sm:text-4xl">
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
          <p className="text-ink-muted">{t("save.noSessions")}</p>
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
  );
}
