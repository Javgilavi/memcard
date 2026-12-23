"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import type { DraftState } from "@/lib/actions";
import { t } from "@/lib/i18n";
import { FieldError, Input } from "../ui/primitives";
import { SubmitButton } from "../ui/submit-button";
import { useToast } from "../ui/toast";

type Save = (state: DraftState, data: FormData) => Promise<DraftState>;

/** A session's note as its own player sees it: with a way to write or change it. */
export function SessionNote({
  note,
  day,
  save,
}: {
  note: string;
  /** Names the session for screen readers. */
  day: string;
  save: Save;
}) {
  const [editing, setEditing] = useState(false);
  const edit = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(false);
  // Back to where they were, not to the top of the page.
  useEffect(() => {
    if (wasEditing.current && !editing) edit.current?.focus();
    wasEditing.current = editing;
  }, [editing]);
  if (editing)
    return <NoteForm note={note} day={day} save={save} close={() => setEditing(false)} />;
  return (
    <p className="mt-1">
      {note}{" "}
      <button
        ref={edit}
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

/** Mounted only while writing, so each time starts without the last one's error. */
function NoteForm({
  note,
  day,
  save,
  close,
}: {
  note: string;
  day: string;
  save: Save;
  close: () => void;
}) {
  const toast = useToast();
  const [state, action] = useActionState<DraftState, FormData>(async (previous, data) => {
    const next = await save(previous, data);
    if (next?.ok) {
      toast(t("save.noteSaved"));
      close();
    }
    return next;
  }, null);
  return (
    <form action={action} className="reveal mt-2 flex flex-wrap items-start gap-2">
      <div className="min-w-0 flex-1 basis-56">
        <Input
          name="note"
          // React resets the form to this after each send: a failed one keeps what was typed.
          defaultValue={state?.draft ?? note}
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
        onClick={close}
        className="min-h-9 px-2 text-sm text-ink-muted hover:text-ink"
      >
        {t("save.noteCancel")}
      </button>
    </form>
  );
}
