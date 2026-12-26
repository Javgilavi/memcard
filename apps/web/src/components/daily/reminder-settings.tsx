"use client";

import type { FormState } from "@/lib/actions";
import { t } from "@/lib/i18n";
import { buttonClass } from "../ui/primitives";
import { useForm } from "../ui/use-form";

/** Settings → Notifications: the evening reminder of the daily puzzle, on or off. */
export function ReminderSettings({
  on,
  turnOn,
  turnOff,
}: {
  on: boolean;
  turnOn: (timeZone: string) => Promise<FormState>;
  turnOff: () => Promise<FormState>;
}) {
  const { form, state, pending } = useForm(() =>
    on ? turnOff() : turnOn(Intl.DateTimeFormat().resolvedOptions().timeZone),
  );
  return (
    <form {...form} className="flex flex-wrap items-center gap-3">
      <p role="status" className="font-semibold">
        {t(on ? "daily.reminder.on" : "daily.reminder.off")}
      </p>
      <button
        type="submit"
        disabled={pending}
        className={buttonClass(on ? "secondary" : "primary")}
      >
        {t(on ? "daily.reminder.turnOff" : "daily.reminder.turnOn")}
      </button>
      {state?.ok === false ? (
        <p role="alert" className="w-full text-sm text-signal-text">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}
