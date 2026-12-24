"use client";

import { useRef } from "react";
import type { FormState } from "@/lib/actions";
import { t } from "@/lib/i18n";
import { buttonClass } from "../ui/primitives";
import { SaveForm } from "./save-form";

/** "Save a play" button that opens the log form as a bottom sheet on phones and a dialog on desktop. */
export function LogSaveDialog({
  gameTitle,
  platforms,
  action,
  reviewLocked,
}: {
  gameTitle: string;
  reviewLocked?: "unverified" | "suspended" | null;
  platforms: { id: string; name: string }[];
  action: (state: FormState, data: FormData) => Promise<FormState>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button
        type="button"
        onClick={() => dialog.current?.showModal()}
        className={buttonClass("primary", "w-full")}
      >
        {t("game.logIt")}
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
          platforms={platforms}
          reviewLocked={reviewLocked}
          onCancel={() => dialog.current?.close()}
        />
      </dialog>
    </>
  );
}
