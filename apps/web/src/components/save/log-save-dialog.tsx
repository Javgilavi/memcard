"use client";

import type { PersonBrief } from "@memcard/core";
import { useRef } from "react";
import type { FormState } from "@/lib/actions";
import { useDraftLeft } from "@/lib/drafts";
import { t } from "@/lib/i18n";
import { buttonClass } from "../ui/primitives";
import { SaveForm, type SaveFormValues } from "./save-form";

/** "Save a play" button that opens the log form as a bottom sheet on phones and a dialog on desktop. */
export function LogSaveDialog({
  gameId,
  gameTitle,
  platforms,
  action,
  initial,
  playedWith,
  reviewLocked,
  label = t("game.logIt"),
  className = "w-full",
}: {
  gameId: string;
  gameTitle: string;
  reviewLocked?: "unverified" | "suspended" | null;
  platforms: { id: string; name: string }[];
  action: (state: FormState, data: FormData) => Promise<FormState>;
  /** What the form starts with, if it isn't a game finished today. */
  initial?: SaveFormValues;
  /** For which game people can be named, and who is from the start. */
  playedWith?: { gameId: string; named?: PersonBrief[] };
  label?: string;
  className?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const draftName = `play:${gameId}`;
  const draftLeft = useDraftLeft(draftName);
  return (
    <>
      <button
        type="button"
        onClick={() => dialog.current?.showModal()}
        className={buttonClass("primary", className)}
      >
        {draftLeft ? t("game.finishReview") : label}
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="log-title"
        className="m-0 mt-auto max-h-[92dvh] w-full max-w-none overflow-y-auto rounded-t-md bg-surface p-5 text-ink sm:m-auto sm:max-w-lg sm:rounded-md"
      >
        <h2 id="log-title" className="text-2xl font-bold">
          {t("save.title")}
        </h2>
        <p className="mb-5 text-sm text-ink-muted">{gameTitle}</p>
        <SaveForm
          action={action}
          draftName={draftName}
          platforms={platforms}
          initial={initial}
          playedWith={playedWith}
          reviewLocked={reviewLocked}
          onCancel={() => dialog.current?.close()}
        />
      </dialog>
    </>
  );
}
