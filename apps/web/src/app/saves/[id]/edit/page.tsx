import { getSave, getStatus, listPlatformsForGame } from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { SaveForm } from "@/components/save/save-form";
import { t } from "@/lib/i18n";
import { requireViewer, reviewLock } from "@/lib/session";
import { socialAvailable } from "@/lib/social-availability";
import { updateSaveAction } from "../actions";

export const metadata: Metadata = { title: t("save.editTitle") };

export default async function EditSavePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const viewer = await requireViewer(`/saves/${id}/edit`);
  const db = getDb();
  const save = z.uuid().safeParse(id).success
    ? await getSave(db, id, { safety: socialAvailable() })
    : null;
  if (!save || save.author.id !== viewer.id) notFound();
  const [platforms, status, reviewLocked] = await Promise.all([
    listPlatformsForGame(db, save.game.id),
    getStatus(db, viewer.id, save.game.id),
    reviewLock(),
  ]);
  const saveStatus =
    status === "playing" || status === "paused" || status === "dropped" ? status : "finished";

  return (
    <div className="mx-auto max-w-lg">
      <h1 className="text-3xl font-bold">{t("save.editTitle")}</h1>
      <p className="mb-6 text-ink-muted">{save.game.title}</p>
      {save.reviewHidden ? (
        <p role="note" className="mb-6 border-l-4 border-signal pl-4 text-sm">
          {t("safety.reviewHidden")}
        </p>
      ) : null}
      <SaveForm
        action={updateSaveAction.bind(null, save.id)}
        draftName={`save:${save.id}`}
        platforms={platforms}
        playedWith={
          socialAvailable() ? { gameId: save.game.id, named: save.playedWith } : undefined
        }
        reviewLocked={reviewLocked}
        initial={{
          status: saveStatus,
          platformId: save.platformId,
          startedOn: save.startedOn,
          finishedOn: save.finishedOn,
          rating: save.rating,
          isReplay: save.isReplay,
          review: save.review ?? save.hiddenReview,
        }}
      />
    </div>
  );
}
