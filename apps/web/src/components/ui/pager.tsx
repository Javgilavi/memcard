import { t } from "@/lib/i18n";
import Link from "./link";
import { buttonClass } from "./primitives";

/** Previous and next page of a long list, and which part of it is on screen. */
export function Pager({
  page,
  more,
  href,
  shown,
}: {
  page: number;
  /** There's another page after this one. */
  more: boolean;
  href: (page: number) => string;
  /** Left out when the total isn't known. */
  shown?: { from: number; to: number; total: number };
}) {
  if (page <= 1 && !more) return null;
  return (
    <nav aria-label={t("queue.pages")} className="flex items-center gap-3">
      {page > 1 ? (
        <Link href={href(page - 1)} className={buttonClass("secondary")}>
          ← {t("queue.previous")}
        </Link>
      ) : null}
      {shown ? (
        <span className="font-mono text-xs text-ink-muted">{t("queue.pageOf", shown)}</span>
      ) : null}
      {more ? (
        <Link href={href(page + 1)} className={buttonClass("secondary")}>
          {t("queue.next")} →
        </Link>
      ) : null}
    </nav>
  );
}
