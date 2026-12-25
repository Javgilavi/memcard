import type { TasteMatch } from "@memcard/core";
import Link from "@/components/ui/link";
import { MatchChip } from "../compare/match-link";
import { EmptyState } from "../ui/empty-state";
import { Avatar } from "./avatar";

interface Person {
  id: string;
  handle: string;
  name: string;
  image: string | null;
  bio: string;
}

/** A list of people with their avatar and bio, each linking to their profile. */
export function PeopleList({
  people,
  emptyTitle,
  matches,
}: {
  people: Person[];
  emptyTitle: string;
  /** How well the viewer's taste matches theirs, by id. */
  matches?: Map<string, TasteMatch>;
}) {
  if (people.length === 0) return <EmptyState title={emptyTitle} />;
  return (
    <ul className="grid gap-3 sm:grid-cols-2">
      {people.map((person) => (
        <li key={person.id}>
          <Link
            href={`/u/${person.handle}`}
            className="flex items-center gap-3 border border-line bg-surface/80 p-3 transition hover:-translate-y-0.5 hover:border-ink-muted/50"
          >
            <Avatar user={person} size={44} />
            <span className="min-w-0 flex-1">
              <span className="block font-display font-bold">{person.name}</span>
              <span className="block truncate text-sm text-ink-muted">
                {person.bio || `@${person.handle}`}
              </span>
            </span>
            <span className="shrink-0">
              <MatchChip match={matches?.get(person.id)} />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
