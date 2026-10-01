import type { StoreLinkView } from "@memcard/core/stores";
import { t } from "@/lib/i18n";

/** "Where to play": exact store pages as buttons, store searches as quieter links. */
export function StoreLinks({ links }: { links: StoreLinkView[] }) {
  if (links.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-2">
      {links.map((link) => (
        <li key={link.store}>
          <a
            href={link.url}
            target="_blank"
            rel="noopener noreferrer"
            className={`inline-flex items-center gap-1.5 rounded-sm border px-3 py-1.5 text-sm font-semibold transition hover:-translate-y-0.5 ${
              link.exact
                ? "border-ink bg-ink text-paper hover:bg-ink/90"
                : "border-line bg-surface text-ink hover:border-ink-muted"
            }`}
            title={link.exact ? t("store.exactHint") : t("store.searchHint")}
          >
            {link.exact ? link.label : t("store.searchOn", { store: link.label })}
            <span aria-hidden="true">↗</span>
          </a>
        </li>
      ))}
    </ul>
  );
}
