"use client";

import { useRouter } from "next/navigation";
import { TAB_TRANSITION } from "../ui/transitions";

export interface FilterOption {
  value: string;
  label: string;
}

/**
 * A browse filter as a dropdown. Each option has its own URL (built on the
 * server) so a filtered view is shareable; choosing one navigates there.
 */
export function FilterSelect({
  label,
  allLabel,
  current,
  groups,
  hrefs,
}: {
  label: string;
  allLabel: string;
  current: string;
  groups: { label?: string; options: FilterOption[] }[];
  hrefs: Record<string, string>;
}) {
  const router = useRouter();
  const options = (items: FilterOption[]) =>
    items.map((o) => (
      <option key={o.value} value={o.value}>
        {o.label}
      </option>
    ));
  return (
    <label className="flex items-center gap-2 text-sm">
      {/* On a phone two of these share a line, and "All platforms" says enough. */}
      <span className="font-semibold max-sm:sr-only">{label}</span>
      <select
        value={current}
        onChange={(e) =>
          router.push(hrefs[e.target.value] ?? "/games", {
            scroll: false,
            transitionTypes: TAB_TRANSITION,
          })
        }
        className="w-full min-w-0 rounded-sm border border-line bg-surface px-2 py-1.5 text-ink sm:max-w-48"
      >
        <option value="">{allLabel}</option>
        {groups.map((g) =>
          g.label ? (
            <optgroup key={g.label} label={g.label}>
              {options(g.options)}
            </optgroup>
          ) : (
            options(g.options)
          ),
        )}
      </select>
    </label>
  );
}
