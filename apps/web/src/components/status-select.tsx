"use client";

import { t } from "@/lib/i18n";
import { Select } from "./ui";

const STATUSES = ["queued", "wishlist", "playing", "paused", "finished", "dropped"] as const;

/** Changes the viewer's status for a game as soon as a new one is chosen. */
export function StatusSelect({
  current,
  action,
}: {
  current: string | null;
  action: (data: FormData) => Promise<void>;
}) {
  return (
    <form action={action}>
      <label htmlFor="status" className="text-sm font-semibold">
        {t("game.status")}
      </label>
      <Select
        id="status"
        name="status"
        defaultValue={current ?? ""}
        key={current ?? "none"}
        onChange={(e) => e.currentTarget.form?.requestSubmit()}
      >
        <option value="">{t("game.noStatus")}</option>
        {STATUSES.map((s) => (
          <option key={s} value={s}>
            {t(`status.${s}`)}
          </option>
        ))}
      </Select>
      <noscript>
        <button type="submit">OK</button>
      </noscript>
    </form>
  );
}
