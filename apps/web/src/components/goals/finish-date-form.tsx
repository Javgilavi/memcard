"use client";

import { useActionState } from "react";
import { setFinishDateAction } from "@/app/goals/actions";
import { t } from "@/lib/i18n";
import { FieldError } from "../ui/primitives";
import { SubmitButton } from "../ui/submit-button";

/** The day a game was finished. Starts on the day it was marked as finished. */
export function FinishDateForm({
  game,
  today,
}: {
  game: { id: string; title: string; markedOn: string };
  today: string;
}) {
  const [state, action] = useActionState(setFinishDateAction.bind(null, game.id), null);
  const error = state && !state.ok ? state.message : undefined;
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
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
