import type { Recommender } from "@memcard/core";
import Link from "@/components/ui/link";
import { t } from "@/lib/i18n";
import { Avatar } from "../profile/avatar";

const quoted = (person: Recommender) => `“${t(`recommend.reason.${person.reason}`)}”`;

/** On a game's page: who recommended it to the reader, and why. */
export function RecommendedBy({ people }: { people: Recommender[] }) {
  return (
    <ul className="space-y-2">
      {people.map((person) => (
        <li
          key={person.id}
          className="flex items-center gap-3 border-l-4 border-signal bg-surface/80 px-3 py-2"
        >
          <Link
            href={`/u/${encodeURIComponent(person.handle)}`}
            aria-label={t("people.profileOf", { name: person.name })}
            className="shrink-0"
          >
            <Avatar user={person} size={36} />
          </Link>
          <p className="min-w-0 text-sm break-words">
            <span className="block font-semibold">{t("recommend.by", { name: person.name })}</span>
            <span className="block text-ink-muted">{quoted(person)}</span>
          </p>
        </li>
      ))}
    </ul>
  );
}

/** The same under a game's card: the latest one's words, and how many more there are. */
export function RecommendedUnderCard({ people }: { people: Recommender[] }) {
  const [person] = people;
  if (!person) return null;
  return (
    <div className="mt-2 flex items-start gap-1.5 text-xs">
      <Link
        href={`/u/${encodeURIComponent(person.handle)}`}
        aria-label={t("people.profileOf", { name: person.name })}
        className="shrink-0"
      >
        <Avatar user={person} size={24} />
      </Link>
      <p className="min-w-0 flex-1">
        <span className="block truncate font-semibold">
          {people.length === 1
            ? person.name
            : t("people.playingMany", { a: person.name, count: people.length - 1 })}
        </span>
        <span className="block text-ink-muted">{quoted(person)}</span>
      </p>
    </div>
  );
}
