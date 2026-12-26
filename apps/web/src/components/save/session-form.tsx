"use client";

import type { FormState } from "@/lib/actions";
import { todayIso } from "@/lib/format";
import { t } from "@/lib/i18n";
import { FieldError, Input, Label } from "../ui/primitives";
import { SubmitButton } from "../ui/submit-button";
import { useForm } from "../ui/use-form";

/** Adds a dated entry to a save's play diary. */
export function SessionForm({
  action,
}: {
  action: (state: FormState, data: FormData) => Promise<FormState>;
}) {
  const { form, errors, problem } = useForm(action);
  return (
    <form
      {...form}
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
        <FieldError message={errors.note} />
      </div>
      <SubmitButton variant="secondary">{t("save.addSession")}</SubmitButton>
      {problem ? (
        <div className="sm:col-span-full">
          <FieldError message={problem} />
        </div>
      ) : null}
    </form>
  );
}
