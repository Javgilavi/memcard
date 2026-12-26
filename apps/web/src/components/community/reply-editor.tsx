"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { DraftNotice } from "@/components/ui/draft-notice";
import { useForm } from "@/components/ui/use-form";
import type { FormState } from "@/lib/actions";
import { t } from "@/lib/i18n";

export function ReplyEditor({
  action,
  draftName,
  initial,
  compact = false,
}: {
  action: (state: FormState, data: FormData) => Promise<FormState>;
  /** What a reply that's left half written is kept as. */
  draftName: string;
  initial?: { body: string; hasSpoilers: boolean };
  compact?: boolean;
}) {
  const { form, state, pending, draft } = useForm(action, draftName);
  const router = useRouter();
  useEffect(() => {
    if (state?.ok) router.refresh();
  }, [state, router]);
  return (
    <form
      {...form}
      className={compact ? "community-reply-form is-compact" : "community-reply-form"}
    >
      <label htmlFor={compact ? "community-edit-reply" : "community-new-reply"} className="sr-only">
        {initial ? t("community.editReply") : t("community.replyTitle")}
      </label>
      <DraftNotice draft={draft} />
      <textarea
        key={`body-${draft.key}`}
        id={compact ? "community-edit-reply" : "community-new-reply"}
        name="body"
        required
        minLength={2}
        maxLength={10000}
        rows={compact ? 4 : 5}
        defaultValue={draft.typed("body", initial?.body)}
        placeholder={t("community.replyPlaceholder")}
      />
      <div className="community-reply-controls">
        <label>
          <input
            key={draft.key}
            type="checkbox"
            name="hasSpoilers"
            defaultChecked={draft.ticked("hasSpoilers", initial?.hasSpoilers)}
          />{" "}
          {t("community.spoilerLabel")}
        </label>
        <button type="submit" disabled={pending} className="community-primary-button">
          {initial ? t("community.saveChanges") : t("community.reply")}{" "}
          <span aria-hidden="true">↗</span>
        </button>
      </div>
      {state && !state.ok ? (
        <p className="community-form-error" role="alert">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}
