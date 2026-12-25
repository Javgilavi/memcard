"use client";

import { useRouter } from "next/navigation";
import { t } from "@/lib/i18n";
import { buttonClass, Label, Select } from "../ui/primitives";

/**
 * What came out in any month of the past, the one the reader was born in to begin with. Without
 * scripts /releases sends them to the month (what they choose isn't kept anywhere).
 */
export function TimeMachine({
  months,
  years,
  current,
}: {
  /** Their names, January first. */
  months: string[];
  /** The latest first. */
  years: number[];
  /** The month on the page (YYYY-MM), if it's one of the past. */
  current?: string;
}) {
  const router = useRouter();
  const [year, month] = current?.split("-") ?? ["1998", "11"];
  return (
    <form
      // With another month on the page it starts from there.
      key={current}
      action="/releases"
      onSubmit={(event) => {
        event.preventDefault();
        const chosen = new FormData(event.currentTarget);
        router.push(`/releases/${chosen.get("year")}-${chosen.get("month")}`);
      }}
      className="notch flex flex-wrap items-end gap-x-3 gap-y-4 border border-line bg-surface p-5"
    >
      <div className="grow basis-64">
        <h2 className="text-lg font-bold">{t("calendar.pastTitle")}</h2>
        <p className="mt-1 text-sm text-ink-muted">{t("calendar.pastBody")}</p>
      </div>
      <div>
        <Label htmlFor="past-month">{t("calendar.pastMonth")}</Label>
        <Select id="past-month" name="month" defaultValue={month}>
          {months.map((name, i) => (
            <option key={name} value={String(i + 1).padStart(2, "0")}>
              {name}
            </option>
          ))}
        </Select>
      </div>
      <div>
        <Label htmlFor="past-year">{t("calendar.pastYear")}</Label>
        <Select id="past-year" name="year" defaultValue={year}>
          {years.map((option) => (
            <option key={option}>{option}</option>
          ))}
        </Select>
      </div>
      <button type="submit" className={buttonClass("primary")}>
        {t("calendar.pastShow")}
      </button>
    </form>
  );
}
