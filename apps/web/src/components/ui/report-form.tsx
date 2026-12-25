"use client";

import { useActionState } from "react";
import type { ReportState } from "@/lib/actions";
import { t } from "@/lib/i18n";
import { ReasonOptions } from "../moderation/reason-options";
import { FieldError, Label, Select, Textarea } from "./primitives";
import { SubmitButton } from "./submit-button";

/**
 * Sends something people wrote to the moderators, with a reason and what the player adds. When it's
 * illegal they have to say why; which of the two labels shows is up to CSS, so it always matches the
 * reason (React empties forms once they're sent).
 */
export function ReportForm({
  action,
  id,
}: {
  action: (state: ReportState, data: FormData) => Promise<ReportState>;
  id: string;
}) {
  const [state, formAction] = useActionState(action, null);
  if (state?.ok)
    return (
      <p role="status" className="max-w-md text-sm">
        {t("community.reported")}
      </p>
    );
  return (
    <form action={formAction} className="group max-w-md space-y-3 text-sm">
      <div>
        <Label htmlFor={id}>{t("community.reportReason")}</Label>
        {/* Keyed, so that the reason they chose stays after a failure. */}
        <Select
          key={state?.reason}
          id={id}
          name="reason"
          required
          defaultValue={state?.reason ?? "spam"}
        >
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
          defaultValue={state?.draft}
          aria-invalid={state?.fields?.details ? true : undefined}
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
