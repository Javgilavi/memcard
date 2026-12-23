"use client";

import { useActionState, useEffect, useState } from "react";
import type { FormState } from "@/lib/actions";
import { t } from "@/lib/i18n";
import { FieldError, Input } from "../ui/primitives";
import { SubmitButton } from "../ui/submit-button";

/** A session's note as its own player sees it: with a way to write or change it. */
export function SessionNote({
  note,
  day,
  save,
}: {
  note: string;
  /** Names the session for screen readers. */
  day: string;
  save: (state: FormState, data: FormData) => Promise<FormState>;
}) {
  const [editing, setEditing] = useState(false);
  const [state, action] = useActionState(save, null);
  useEffect(() => {
    if (state?.ok) setEditing(false);
  }, [state]);
  if (editing)
    return (
      <form action={action} className="reveal mt-2 flex flex-wrap items-start gap-2">
        <div className="min-w-0 flex-1 basis-56">
          <Input
            name="note"
            defaultValue={note}
            maxLength={2000}
            aria-label={t("save.noteFor", { day })}
            placeholder={t("save.notePlaceholder")}
            autoFocus
          />
          <FieldError message={state?.fields?.note ?? (state?.ok ? undefined : state?.message)} />
        </div>
        <SubmitButton variant="secondary">{t("save.noteSave")}</SubmitButton>
        <button
          type="button"
          onClick={() => setEditing(false)}
          className="min-h-9 px-2 text-sm text-ink-muted hover:text-ink"
        >
          {t("save.noteCancel")}
        </button>
      </form>
    );
  return (
    <p className="mt-1">
      {note}{" "}
      <button
        type="button"
        onClick={() => setEditing(true)}
        aria-label={t(note ? "save.noteEditFor" : "save.noteAddFor", { day })}
        className="min-h-6 text-xs text-ink-muted underline hover:text-signal-text"
      >
        {t(note ? "save.noteEdit" : "save.noteAdd")}
      </button>
    </p>
  );
}
