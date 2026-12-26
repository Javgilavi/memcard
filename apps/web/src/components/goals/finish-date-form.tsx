"use client";

import { setFinishDateAction } from "@/app/goals/actions";
import { t } from "@/lib/i18n";
import { FieldError } from "../ui/primitives";
import { SubmitButton } from "../ui/submit-button";
import { useForm } from "../ui/use-form";

/** The day a game was finished. Starts on the day it was marked as finished. */
export function FinishDateForm({
  game,
  today,
}: {
  game: { id: string; title: string; markedOn: string };
  today: string;
}) {
  const { form, errors, problem } = useForm(setFinishDateAction.bind(null, game.id));
  const error = errors.finishedOn ?? problem;
  return (
    <form {...form} className="flex flex-wrap items-center gap-2">
      <input
        type="date"
        name="finishedOn"
        aria-label={t("goals.finishedOn", { title: game.title })}
        defaultValue={game.markedOn}
        max={today > game.markedOn ? today : game.markedOn}
        required
        aria-invalid={error ? true : undefined}
        className="rounded-sm border border-line bg-surface px-2 py-1.5 text-sm text-ink"
      />
      <SubmitButton variant="secondary" className="px-3 py-1.5">
        {t("goals.count")}
      </SubmitButton>
      <FieldError message={error} />
    </form>
  );
}
