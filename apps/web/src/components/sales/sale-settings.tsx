"use client";

import { ActionForm } from "@/components/ui/action-form";
import type { FormState } from "@/lib/actions";
import { t } from "@/lib/i18n";
import { buttonClass, Label, Select } from "../ui/primitives";
import { useForm } from "../ui/use-form";

interface Country {
  code: string;
  name: string;
}

/** Settings → Sales on Steam: on with a country's prices, or off. */
export function SaleSettings({
  country,
  suggested,
  countries,
  turnOn,
  turnOff,
}: {
  /** The one they chose, while it's on. */
  country?: string;
  /** Where they probably are, to start with. */
  suggested: string;
  countries: Country[];
  turnOn: (state: FormState, data: FormData) => Promise<FormState>;
  turnOff: () => Promise<void>;
}) {
  const { form, state, pending } = useForm(turnOn);
  const chosen = countries.find(({ code }) => code === country)?.name;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <p className="font-semibold">
          {chosen ? t("sales.stateOn", { country: chosen }) : t("sales.stateOff")}
        </p>
        {country ? (
          <ActionForm action={turnOff}>
            <button type="submit" className={buttonClass("secondary")}>
              {t("sales.turnOff")}
            </button>
          </ActionForm>
        ) : null}
      </div>
      <form {...form} className="flex flex-wrap items-end gap-3">
        <div className="min-w-56 flex-1">
          <Label htmlFor="sales-country">{t("sales.country")}</Label>
          <Select
            // Submitting puts back the one it started with.
            key={country}
            id="sales-country"
            name="country"
            defaultValue={country ?? suggested}
            aria-describedby="sales-country-hint"
          >
            {countries.map(({ code, name }) => (
              <option key={code} value={code}>
                {name}
              </option>
            ))}
          </Select>
        </div>
        <button
          type="submit"
          disabled={pending}
          className={buttonClass(country ? "secondary" : "primary")}
        >
          {pending ? t("sales.looking") : t(country ? "sales.changeCountry" : "sales.turnOn")}
        </button>
        <p id="sales-country-hint" className="w-full text-sm text-ink-muted">
          {t("sales.countryHint")}
        </p>
      </form>
      <p role="status" className={state?.ok === false ? "text-sm text-signal-text" : "text-sm"}>
        {state?.message}
      </p>
    </div>
  );
}
