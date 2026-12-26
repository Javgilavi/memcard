"use client";

import type { FormState } from "@/lib/actions";
import { t } from "@/lib/i18n";
import { ReasonOptions } from "../moderation/reason-options";
import { FieldError, Label, Select, Textarea } from "./primitives";
import { SubmitButton } from "./submit-button";
import { useForm } from "./use-form";

/**
 * Sends something people wrote to the moderators, with a reason and what the player adds. When it's
 * illegal they have to say why; which of the two labels shows is up to CSS, so it always matches the
 * reason (React empties forms once they're sent).
 */
export function ReportForm({
  action,
  id,
}: {
  action: (state: FormState, data: FormData) => Promise<FormState>;
  id: string;
}) {
  const { form, state, errors } = useForm(action);
  if (state?.ok)
    return (
      <p role="status" className="max-w-md text-sm">
        {t("community.reported")}
      </p>
    );
  return (
    <form {...form} className="group max-w-md space-y-3 text-sm">
      <div>
        <Label htmlFor={id}>{t("community.reportReason")}</Label>
        <Select id={id} name="reason" required defaultValue="spam">
          <ReasonOptions />
        </Select>
      </div>
      <div>
        <Label htmlFor={`${id}-details`}>
          <span className="group-has-[option[value=illegal]:checked]:hidden">
            {t("community.reportDetails")}
          </span>
          <span className="hidden group-has-[option[value=illegal]:checked]:inline">
            {t("community.reportWhyIllegal")}
          </span>
        </Label>
        <p className="hidden text-ink-muted group-has-[option[value=illegal]:checked]:block">
          {t("community.reportIllegalHint")}
        </p>
        <Textarea
          id={`${id}-details`}
          name="details"
          rows={2}
          maxLength={1000}
          aria-invalid={errors.details ? true : undefined}
          aria-describedby={state?.message ? `${id}-error` : undefined}
        />
        <FieldError id={`${id}-error`} message={state?.message} />
      </div>
      <SubmitButton variant="secondary" className="px-3 py-1.5">
        {t("community.sendReport")}
      </SubmitButton>
    </form>
  );
}
