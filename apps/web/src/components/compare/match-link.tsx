import type { TasteMatch } from "@memcard/core";
import Link from "@/components/ui/link";
import { t } from "@/lib/i18n";

/** "82% match" on someone else's profile, or an invitation to find out. Leads to the comparison. */
export function MatchLink({ handle, match }: { handle: string; match?: TasteMatch }) {
  const href = `/u/${encodeURIComponent(handle)}/compare`;
  return match?.percent == null ? (
    <Link href={href} className="font-semibold text-signal-text hover:underline">
      {t("compare.link")}
    </Link>
  ) : (
    <Link href={href} className="hover:text-signal-text">
      <strong className="font-display">{t("compare.percent", { percent: match.percent })}</strong>{" "}
      <span className="text-ink-muted">{t("compare.match")}</span>
    </Link>
  );
}

/** The same, small, for lists of people. Nothing while there's no telling. */
export function MatchChip({ match }: { match?: TasteMatch }) {
  if (match?.percent == null) return null;
  return (
    <span className="inline-block border border-line bg-surface px-1.5 py-0.5 font-mono text-[11px] text-ink-muted">
      {t("compare.chip", { percent: match.percent })}
    </span>
  );
}
