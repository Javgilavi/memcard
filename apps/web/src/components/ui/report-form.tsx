"use client";

import { useActionState } from "react";
import type { FormState } from "@/lib/actions";
import { t } from "@/lib/i18n";
import { FieldError, Select } from "./primitives";
import { SubmitButton } from "./submit-button";

/** Sends a comment, review, shelf or profile to the moderators, with a reason. */
export function ReportForm({
  action,
  id,
}: {
  action: (state: FormState, data: FormData) => Promise<FormState>;
  id: string;
}) {
  const [state, formAction] = useActionState(action, null);
  if (state?.ok)
    return (
      <p role="status" className="text-sm">
        {t("community.reported")}
      </p>
    );
  return (
    <form action={formAction} className="flex flex-wrap items-end gap-2">
      <div>
        <label htmlFor={id} className="block text-sm font-semibold">
          {t("community.reportReason")}
        </label>
        <Select id={id} name="reason" required defaultValue="spam" className="w-auto">
          <option value="spam">{t("community.reportSpam")}</option>
          <option value="harassment">{t("community.reportHarassment")}</option>
          <option value="spoiler">{t("community.reportSpoiler")}</option>
          <option value="other">{t("community.reportOther")}</option>
        </Select>
      </div>
      <SubmitButton variant="secondary" className="px-3 py-1.5">
        {t("community.sendReport")}
      </SubmitButton>
      <FieldError message={state?.ok ? undefined : state?.message} />
    </form>
  );
}
