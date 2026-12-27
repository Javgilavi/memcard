import type { Badge } from "@memcard/core";
import { t } from "@/lib/i18n";
import { BadgeArt } from "./badge-art";

/** One badge: its picture in a memory-card frame, its name, and progress until it's earned. */
export function BadgeTile({ badge, compact = false }: { badge: Badge; compact?: boolean }) {
  const name = t(`badges.${badge.id}.name`);
  const description = t(`badges.${badge.id}.description`);
  return (
    <div
      className={`badge-tile notch flex items-center gap-3 border p-3 ${badge.earned ? "border-line bg-surface" : "border-dashed border-line"}`}
    >
      <span
        aria-hidden="true"
        className={`grid size-10 shrink-0 place-items-center rounded-sm ${badge.earned ? "bg-signal text-on-signal" : "bg-ink/5 text-ink-muted"}`}
      >
        <BadgeArt id={badge.id} className="size-6" />
      </span>
      <div className="min-w-0">
        <p className="font-semibold leading-tight">{name}</p>
        {compact ? (
          <span className="sr-only">{description}</span>
        ) : (
          <p className="text-sm text-ink-muted">{description}</p>
        )}
        {badge.earned ? null : (
          <div className="mt-1 flex items-center gap-2">
            <span aria-hidden="true" className="h-1.5 w-24 overflow-hidden rounded-full bg-ink/10">
              <span
                className="badge-progress block h-full rounded-full bg-signal"
                style={{ width: `${Math.min(100, (badge.value / badge.target) * 100)}%` }}
              />
            </span>
            <span className="font-mono text-xs text-ink-muted">
              {t("badges.progress", { value: badge.value, target: badge.target })}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
