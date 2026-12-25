import type { StoreLinkView } from "@memcard/core/stores";
import { t } from "@/lib/i18n";

/** "Where to play": exact store pages as buttons, store searches as quieter links after them. */
export function StoreLinks({ links }: { links: StoreLinkView[] }) {
  if (links.length === 0) return null;
  const searches = links.filter((link) => !link.exact);
  return (
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
      {links
        .filter((link) => link.exact)
        .map((link) => (
          <li key={link.store}>
            <a
              href={link.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-sm border border-ink bg-ink px-3 py-1.5 font-semibold text-paper transition hover:-translate-y-0.5 hover:bg-ink/90"
              title={t("store.exactHint")}
            >
              {link.label}
              <span aria-hidden="true">↗</span>
            </a>
          </li>
        ))}
      {searches.length > 0 ? (
        <li aria-hidden="true" className="text-ink-muted">
          {t("store.searches")}
        </li>
      ) : null}
      {searches.map((link) => (
        <li key={link.store}>
          <a
            href={link.url}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={t("store.searchOn", { store: link.label })}
            className="inline-flex min-h-8 items-center gap-1 font-semibold hover:text-signal-text hover:underline"
            title={t("store.searchHint")}
          >
            {link.label}
            <span aria-hidden="true" className="font-normal text-ink-muted">
              ↗
            </span>
          </a>
        </li>
      ))}
    </ul>
  );
}
