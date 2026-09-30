"use client";

import { useRouter } from "next/navigation";
import { t } from "@/lib/i18n";

/** Platform filter. Each option has its own URL (built on the server) so the choice is shareable. */
export function PlatformSelect({
  platforms,
  current,
  hrefs,
}: {
  platforms: { slug: string; name: string; count: number }[];
  current: string;
  hrefs: Record<string, string>;
}) {
  const router = useRouter();
  return (
    <label className="flex items-center gap-2 text-sm">
      <span className="font-semibold">{t("browse.platform")}</span>
      <select
        value={current}
        onChange={(e) => router.push(hrefs[e.target.value] ?? "/games", { scroll: false })}
        className="rounded-sm border border-line bg-surface px-2 py-1.5 text-ink"
      >
        <option value="">{t("browse.allPlatforms")}</option>
        {platforms.map((p) => (
          <option key={p.slug} value={p.slug}>
            {p.name} ({p.count})
          </option>
        ))}
      </select>
    </label>
  );
}
