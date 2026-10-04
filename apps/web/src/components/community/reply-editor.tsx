"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef } from "react";
import type { FormState } from "@/lib/actions";
import { t } from "@/lib/i18n";

export function ReplyEditor({
  action,
  initial,
  compact = false,
}: {
  action: (state: FormState, data: FormData) => Promise<FormState>;
  initial?: { body: string; hasSpoilers: boolean };
  compact?: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, null);
  const form = useRef<HTMLFormElement>(null);
  const router = useRouter();
  useEffect(() => {
    if (state?.ok) {
      if (!initial) form.current?.reset();
      router.refresh();
    }
  }, [state, initial, router]);
  return (
    <form
      action={formAction}
      ref={form}
      className={compact ? "community-reply-form is-compact" : "community-reply-form"}
    >
      <label htmlFor={compact ? "community-edit-reply" : "community-new-reply"} className="sr-only">
        {initial ? t("community.editReply") : t("community.replyTitle")}
      </label>
      <textarea
        id={compact ? "community-edit-reply" : "community-new-reply"}
        name="body"
        required
        minLength={2}
        maxLength={10000}
        rows={compact ? 4 : 5}
        defaultValue={initial?.body}
        placeholder={t("community.replyPlaceholder")}
      />
      <div className="community-reply-controls">
        <label>
          <input type="checkbox" name="hasSpoilers" defaultChecked={initial?.hasSpoilers} />{" "}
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
