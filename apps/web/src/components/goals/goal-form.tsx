"use client";

import { useActionState } from "react";
import { setGoalAction } from "@/app/goals/actions";
import { t } from "@/lib/i18n";
import { FieldError, Input, Label } from "../ui/primitives";
import { SubmitButton } from "../ui/submit-button";

/** Paces people think in, one tap each. */
const PRESETS = [
  { target: 6, label: "goals.everyTwoMonths" },
  { target: 12, label: "goals.everyMonth" },
  { target: 24, label: "goals.twiceAMonth" },
  { target: 52, label: "goals.everyWeek" },
] as const;

/** Sets or changes a year's goal: a suggestion in one tap, or any number. */
export function GoalForm({
  year,
  current,
}: {
  year: number;
  current?: { target: number; finished: number };
}) {
  const [state, action, pending] = useActionState(setGoalAction.bind(null, year), null);
  // Nothing already reached, nor the goal they have.
  const presets = PRESETS.filter(
    ({ target }) => target > (current?.finished ?? 0) && target !== current?.target,
  );
  const error = state && !state.ok ? (state.fields?.target ?? state.message) : undefined;

  return (
    <form action={action} className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {presets.map(({ target, label }) => (
          <button
            key={target}
            type="submit"
            name="preset"
            value={target}
            disabled={pending}
            // The number typed below doesn't matter for these.
            formNoValidate
            className="notch group flex flex-col items-start border border-line bg-surface px-4 py-3 text-left transition hover:border-signal disabled:opacity-60"
          >
            <span className="font-display text-3xl font-bold group-hover:text-signal-text">
              {target}
            </span>
            <span className="text-sm text-ink-muted">{t(label)}</span>
          </button>
        ))}
      </div>
      <div>
        <Label htmlFor={`goal-${year}`}>{t("goals.otherNumber")}</Label>
        <div className="mt-1 flex items-start gap-2">
          <Input
            type="number"
            id={`goal-${year}`}
            name="target"
            inputMode="numeric"
            min={1}
            max={999}
            required
            defaultValue={state?.draft ?? current?.target ?? ""}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `goal-${year}-error` : undefined}
            className="mt-0! w-28!"
          />
          <SubmitButton className="py-2.5">
            {current ? t("goals.save") : t("goals.set")}
          </SubmitButton>
        </div>
        <FieldError id={`goal-${year}-error`} message={error} />
      </div>
    </form>
  );
}
