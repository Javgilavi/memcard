import Link from "@/components/ui/link";
import { type MessageKey, t } from "@/lib/i18n";

interface Label {
  slug: string;
  name: string;
  category: string;
}

/** Display order and headings for label groups. */
const GROUPS: { category: string; title: MessageKey }[] = [
  { category: "award", title: "labels.award" },
  { category: "perspective", title: "labels.perspective" },
  { category: "players", title: "labels.players" },
  { category: "style", title: "labels.style" },
  { category: "setting", title: "labels.setting" },
  { category: "look", title: "labels.look" },
  { category: "content", title: "labels.content" },
  { category: "rating", title: "labels.rating" },
];

const CHIP: Record<string, string> = {
  award: "holo relative border-transparent font-semibold text-[#1b1a17]",
  rating: "border-ink font-mono text-[11px] font-semibold tracking-tight",
  content: "border-dashed border-ink-muted/60 text-ink-muted",
};

/**
 * A game's labels grouped by kind. Each one links to Browse filtered by it,
 * so "Soulslike" or "PEGI 12" is one tap away from similar games.
 */
export function GameLabels({ labels }: { labels: Label[] }) {
  const groups = GROUPS.map((g) => ({
    ...g,
    items: labels.filter((l) => l.category === g.category),
  })).filter((g) => g.items.length > 0);
  if (groups.length === 0) return null;
  return (
    <dl className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-3 gap-y-3 sm:grid-cols-[8rem_minmax(0,1fr)] sm:gap-x-6">
      {groups.map((group) => (
        <div key={group.category} className="contents">
          <dt className="pt-1 font-mono text-xs text-ink-muted">{t(group.title)}</dt>
          <dd className="flex flex-wrap gap-1.5">
            {group.items.map((label) => (
              <Link
                key={label.slug}
                href={`/games?tag=${label.slug}`}
                className={`rounded-full border px-2.5 py-0.5 text-xs transition hover:-translate-y-0.5 hover:border-ink ${
                  CHIP[label.category] ?? "border-line bg-surface/80"
                }`}
              >
                {label.category === "award" ? `★ ${label.name}` : label.name}
              </Link>
            ))}
          </dd>
        </div>
      ))}
    </dl>
  );
}
