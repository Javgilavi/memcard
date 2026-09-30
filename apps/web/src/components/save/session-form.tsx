"use client";

import { useActionState, useEffect, useRef } from "react";
import type { FormState } from "@/lib/actions";
import { todayIso } from "@/lib/format";
import { t } from "@/lib/i18n";
import { FieldError, Input, Label } from "../ui/primitives";
import { SubmitButton } from "../ui/submit-button";

/** Adds a dated entry to a save's play diary. Clears itself after each success. */
export function SessionForm({
  action,
}: {
  action: (state: FormState, data: FormData) => Promise<FormState>;
}) {
  const [state, formAction] = useActionState(action, null);
  const form = useRef<HTMLFormElement>(null);
  const errors = state?.fields ?? {};
  useEffect(() => {
    if (state?.ok) form.current?.reset();
  }, [state]);
  return (
    <form
      ref={form}
      action={formAction}
      className="grid gap-3 border border-line bg-surface p-4 sm:grid-cols-[10rem_7rem_1fr_auto] sm:items-end"
    >
      <div>
        <Label htmlFor="playedOn">{t("save.playedOn")}</Label>
        <Input
          type="date"
          id="playedOn"
          name="playedOn"
          defaultValue={todayIso()}
          max={todayIso()}
          required
        />
        <FieldError message={errors.playedOn} />
      </div>
      <div>
        <Label htmlFor="hours">{t("save.hours")}</Label>
        <Input
          type="number"
          id="hours"
          name="hours"
          min={0.25}
          max={24}
          step={0.25}
          inputMode="decimal"
        />
        <FieldError message={errors.minutes} />
      </div>
      <div>
        <Label htmlFor="note">{t("save.note")}</Label>
        <Input
          type="text"
          id="note"
          name="note"
          maxLength={2000}
          placeholder={t("save.notePlaceholder")}
        />
      </div>
      <SubmitButton variant="secondary">{t("save.addSession")}</SubmitButton>
    </form>
  );
}
